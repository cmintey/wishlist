import { randomInt } from "node:crypto";
import { error } from "@sveltejs/kit";
import { client } from "$lib/server/prisma";
import { getConfig } from "$lib/server/config";
import { getFormatter, getLocale } from "$lib/server/i18n";
import { sendSecretSantaNotification } from "$lib/server/email";
import { getClosestAvailablePreferredLanguage } from "$lib/i18n";
import { MAX_AVOID_PREVIOUS_DRAWS } from "$lib/secret-santa";
import { logger } from "$lib/server/logger";
import { drawAssignments, MIN_PARTICIPANTS, NoValidDrawError } from "./draw";

export { MIN_PARTICIPANTS };

const cryptoRandomInt = (maxExclusive: number) => randomInt(maxExclusive);

const drawNotFound = async (): Promise<never> => {
    const $t = await getFormatter();
    error(404, $t("errors.secret-santa-draw-not-found"));
};

export const isSecretSantaEnabled = async () => {
    const config = await getConfig();
    return config.secretSanta.enable;
};

/**
 * Responds with 404 when the feature is disabled, so its routes behave as if they did not exist.
 * Returns the global configuration for callers that need more of it.
 */
export const requireSecretSantaEnabled = async () => {
    const config = await getConfig();
    if (!config.secretSanta.enable) {
        await drawNotFound();
    }
    return config;
};

const requireDraw = async (drawId: string) => {
    const draw = await client.secretSantaDraw.findUnique({ where: { id: drawId }, select: { id: true } });
    if (!draw) {
        await drawNotFound();
    }
};

export interface Exclusion {
    giverId: string;
    recipientId: string;
}

export interface CreateDrawInput {
    name: string;
    groupId: string;
    exchangeDate: Date | null;
    budgetValue: number | null;
    budgetCurrency: string | null;
    userIds: string[];
    /** Matches the administrator ruled out for this draw */
    exclusions: Exclusion[];
    /** How many of the group's earlier draws to avoid repeating matches from */
    avoidPreviousDraws: number;
}

const pairKey = (giverId: string, recipientId: string) => `${giverId}:${recipientId}`;

/**
 * Matches from the most recent draws of a group, optionally only those created before a date.
 */
const getPreviousMatches = async (groupId: string, count: number, createdBefore?: Date): Promise<Exclusion[]> => {
    if (count <= 0) {
        return [];
    }
    const draws = await client.secretSantaDraw.findMany({
        where: { groupId, createdAt: createdBefore ? { lt: createdBefore } : undefined },
        select: {
            participants: {
                select: { userId: true, recipientId: true }
            }
        },
        orderBy: { createdAt: "desc" },
        take: count
    });
    return draws.flatMap(({ participants }) =>
        participants.flatMap(({ userId, recipientId }) => (recipientId ? [{ giverId: userId, recipientId }] : []))
    );
};

/**
 * Draws assignments that avoid the given exclusions, responding with 422 when none is possible.
 */
const drawWithExclusions = async (userIds: string[], exclusions: Exclusion[]) => {
    const excluded = new Set(exclusions.map(({ giverId, recipientId }) => pairKey(giverId, recipientId)));
    try {
        return drawAssignments(userIds, cryptoRandomInt, {
            isExcluded: (giver, recipient) => excluded.has(pairKey(giver, recipient))
        });
    } catch (err) {
        if (err instanceof NoValidDrawError) {
            const $t = await getFormatter();
            error(422, $t("errors.secret-santa-no-valid-draw"));
        }
        throw err;
    }
};

/**
 * Groups in which a draw can be held, with their members. Registry mode groups are excluded
 * because other users' lists cannot be browsed in them.
 */
export const getEligibleGroups = async () => {
    const groups = await client.group.findMany({
        select: {
            id: true,
            name: true,
            UserGroupMembership: {
                select: {
                    user: {
                        select: {
                            id: true,
                            name: true,
                            username: true
                        }
                    }
                }
            }
        },
        orderBy: {
            name: "asc"
        }
    });

    // Read every group's list mode at once; a group setting overrides the global one
    const listModes = await client.systemConfig.findMany({
        where: { key: "listMode", groupId: { in: ["global", ...groups.map(({ id }) => id)] } },
        select: { groupId: true, value: true }
    });
    const modeByGroup = new Map(listModes.map(({ groupId, value }) => [groupId, value]));
    const listModeOf = (groupId: string) => modeByGroup.get(groupId) ?? modeByGroup.get("global") ?? "standard";

    return groups
        .filter(({ id }) => listModeOf(id) !== "registry")
        .map((group) => ({
            id: group.id,
            name: group.name,
            members: group.UserGroupMembership.map(({ user }) => user).toSorted((a, b) => a.name.localeCompare(b.name))
        }));
};

export const createDraw = async (input: CreateDrawInput) => {
    const $t = await getFormatter();
    const userIds = [...new Set(input.userIds)];

    if (userIds.length < MIN_PARTICIPANTS) {
        error(422, $t("errors.secret-santa-not-enough-participants", { values: { min: MIN_PARTICIPANTS } }));
    }

    const config = await getConfig(input.groupId);
    if (config.listMode === "registry") {
        error(422, $t("errors.secret-santa-registry-mode"));
    }

    const memberCount = await client.userGroupMembership.count({
        where: {
            groupId: input.groupId,
            userId: {
                in: userIds
            }
        }
    });
    if (memberCount !== userIds.length) {
        error(422, $t("errors.secret-santa-participants-not-in-group"));
    }

    // Exclusions only matter between participants; duplicates and self-exclusions are dropped
    const participantIds = new Set(userIds);
    const exclusions = [
        ...new Map(
            input.exclusions
                .filter(
                    ({ giverId, recipientId }) =>
                        giverId !== recipientId && participantIds.has(giverId) && participantIds.has(recipientId)
                )
                .map((exclusion) => [pairKey(exclusion.giverId, exclusion.recipientId), exclusion])
        ).values()
    ];
    const avoidPreviousDraws = Math.min(Math.max(input.avoidPreviousDraws, 0), MAX_AVOID_PREVIOUS_DRAWS);
    const previousMatches = await getPreviousMatches(input.groupId, avoidPreviousDraws);

    const assignments = await drawWithExclusions(userIds, [...exclusions, ...previousMatches]);

    return client.secretSantaDraw.create({
        data: {
            name: input.name,
            groupId: input.groupId,
            exchangeDate: input.exchangeDate,
            budgetValue: input.budgetValue,
            budgetCurrency: input.budgetCurrency,
            avoidPreviousDraws,
            participants: {
                create: assignments.map(({ giver, recipient }) => ({ userId: giver, recipientId: recipient }))
            },
            exclusions: {
                create: exclusions
            }
        },
        select: {
            id: true
        }
    });
};

/**
 * Draws new matches for the current participants of a draw, keeping its exclusions and avoiding
 * matches from the same number of the group's earlier draws. Previous results, the record of
 * who opened them and of notification emails are discarded.
 */
export const redraw = async (drawId: string) => {
    const draw = await client.secretSantaDraw.findUnique({
        where: { id: drawId },
        select: {
            groupId: true,
            createdAt: true,
            avoidPreviousDraws: true,
            participants: { select: { userId: true } },
            exclusions: { select: { giverId: true, recipientId: true } }
        }
    });
    if (!draw) {
        return drawNotFound();
    }

    const { participants } = draw;
    if (participants.length < MIN_PARTICIPANTS) {
        const $t = await getFormatter();
        error(422, $t("errors.secret-santa-not-enough-participants", { values: { min: MIN_PARTICIPANTS } }));
    }

    const previousMatches = await getPreviousMatches(draw.groupId, draw.avoidPreviousDraws, draw.createdAt);
    const assignments = await drawWithExclusions(
        participants.map(({ userId }) => userId),
        [...draw.exclusions, ...previousMatches]
    );
    await client.$transaction([
        ...assignments.map(({ giver, recipient }) =>
            client.secretSantaParticipant.update({
                where: { drawId_userId: { drawId, userId: giver } },
                data: { recipientId: recipient, viewedAt: null, emailSentAt: null }
            })
        ),
        client.secretSantaDraw.update({
            where: { id: drawId },
            data: { drawnAt: new Date() }
        })
    ]);
};

export const deleteDraw = async (drawId: string) => {
    await requireDraw(drawId);
    await client.secretSantaDraw.delete({ where: { id: drawId } });
};

export const getDraws = async () => {
    return client.secretSantaDraw.findMany({
        select: {
            id: true,
            name: true,
            exchangeDate: true,
            group: {
                select: {
                    name: true
                }
            },
            participants: {
                select: {
                    viewedAt: true
                }
            }
        },
        orderBy: {
            createdAt: "desc"
        }
    });
};

/**
 * Status of a draw for administrators. Deliberately does not select who drew whom;
 * see {@link revealResults}.
 */
export const getDrawStatus = async (drawId: string) => {
    const draw = await client.secretSantaDraw.findUnique({
        where: { id: drawId },
        select: {
            id: true,
            name: true,
            exchangeDate: true,
            budgetValue: true,
            budgetCurrency: true,
            createdAt: true,
            drawnAt: true,
            avoidPreviousDraws: true,
            group: {
                select: {
                    id: true,
                    name: true
                }
            },
            exclusions: {
                select: {
                    id: true,
                    giver: {
                        select: { name: true, username: true }
                    },
                    recipient: {
                        select: { name: true, username: true }
                    }
                },
                orderBy: [{ giver: { name: "asc" } }, { recipient: { name: "asc" } }]
            },
            participants: {
                select: {
                    id: true,
                    recipientId: true,
                    viewedAt: true,
                    emailSentAt: true,
                    user: {
                        select: {
                            id: true,
                            name: true,
                            username: true
                        }
                    }
                },
                orderBy: {
                    user: {
                        name: "asc"
                    }
                }
            },
            resultViews: {
                select: {
                    id: true,
                    viewedAt: true,
                    viewedBy: {
                        select: {
                            name: true
                        }
                    }
                },
                orderBy: {
                    viewedAt: "desc"
                }
            }
        }
    });

    if (!draw) {
        return drawNotFound();
    }

    // recipientId is only used to detect a deleted recipient (fixed by drawing again);
    // it is dropped so the status never says who drew whom
    return {
        ...draw,
        participants: draw.participants.map(({ recipientId: _recipientId, ...participant }) => participant),
        incomplete: draw.participants.some(({ recipientId }) => recipientId === null)
    };
};

/**
 * Returns every match in a draw and records which administrator looked at them and when.
 */
export const revealResults = async (drawId: string, viewedById: string) => {
    await requireDraw(drawId);
    const [, participants] = await client.$transaction([
        client.secretSantaResultView.create({
            data: { drawId, viewedById }
        }),
        client.secretSantaParticipant.findMany({
            where: { drawId },
            select: {
                user: {
                    select: { id: true, name: true, username: true }
                },
                recipient: {
                    select: { id: true, name: true, username: true }
                }
            },
            orderBy: {
                user: {
                    name: "asc"
                }
            }
        })
    ]);
    return participants.map(({ user, recipient }) => ({ giver: user, recipient }));
};

/**
 * Sends the notification email to every participant of a draw. Returns how many were sent.
 */
export const sendNotifications = async (drawId: string, origin: string) => {
    const draw = await client.secretSantaDraw.findUnique({
        where: { id: drawId },
        select: {
            name: true,
            participants: {
                select: {
                    id: true,
                    user: {
                        select: { email: true, preferredLanguage: true }
                    }
                }
            }
        }
    });
    if (!draw) {
        return drawNotFound();
    }

    const url = new URL("/secret-santa", origin).href;
    const sentIds: string[] = [];
    for (const participant of draw.participants) {
        // Participants without a preferred language get the language of the administrator's request
        const locale = getClosestAvailablePreferredLanguage(participant.user.preferredLanguage)?.code ?? getLocale();
        const result = await sendSecretSantaNotification(participant.user.email, draw.name, url, locale);
        if (result.success) {
            sentIds.push(participant.id);
        } else {
            logger.warn({ participantId: participant.id }, "Unable to send Secret Santa notification");
        }
    }
    await client.secretSantaParticipant.updateMany({
        where: { id: { in: sentIds } },
        data: { emailSentAt: new Date() }
    });
    return { sent: sentIds.length, total: draw.participants.length };
};

/**
 * Start of the current day in UTC. Exchange dates are stored as UTC midnight of the chosen
 * calendar day, so a draw stays active through its exchange date.
 */
const startOfTodayUtc = () => {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
};

/**
 * Draws the given user takes part in. The match is only included once the user has opened it.
 *
 * With `activeInGroupId`, only draws of that group whose exchange date has not passed are returned.
 */
export const getParticipations = async (userId: string, options: { activeInGroupId?: string } = {}) => {
    const participations = await client.secretSantaParticipant.findMany({
        where: {
            userId,
            draw: options.activeInGroupId
                ? {
                      groupId: options.activeInGroupId,
                      OR: [{ exchangeDate: null }, { exchangeDate: { gte: startOfTodayUtc() } }]
                  }
                : undefined
        },
        select: {
            viewedAt: true,
            recipient: {
                select: { id: true, name: true, username: true, picture: true }
            },
            draw: {
                select: {
                    id: true,
                    name: true,
                    exchangeDate: true,
                    budgetValue: true,
                    budgetCurrency: true,
                    group: {
                        select: { id: true, name: true }
                    }
                }
            }
        },
        orderBy: {
            draw: {
                createdAt: "desc"
            }
        }
    });

    // One query for whether each opened match is still a member of the draw's group
    const opened = participations.filter(({ viewedAt, recipient }) => viewedAt && recipient);
    const memberships =
        opened.length > 0
            ? await client.userGroupMembership.findMany({
                  where: {
                      OR: opened.map(({ recipient, draw }) => ({ userId: recipient!.id, groupId: draw.group.id }))
                  },
                  select: { userId: true, groupId: true }
              })
            : [];
    const isMember = new Set(memberships.map(({ userId, groupId }) => `${userId}:${groupId}`));

    return participations.map(({ viewedAt, recipient, draw }) => {
        if (!viewedAt) {
            return { draw, opened: false as const, recipient: null };
        }
        const recipientInGroup = recipient !== null && isMember.has(`${recipient.id}:${draw.group.id}`);
        return { draw, opened: true as const, recipient, recipientInGroup };
    });
};

export const hasParticipations = async (userId: string) => {
    const participation = await client.secretSantaParticipant.findFirst({
        where: { userId },
        select: { id: true }
    });
    return participation !== null;
};

/**
 * Marks the user's match in a draw as opened.
 */
export const openMatch = async (drawId: string, userId: string) => {
    const participant = await findParticipation(drawId, userId);
    if (!participant.viewedAt) {
        await client.secretSantaParticipant.update({
            where: { id: participant.id },
            data: { viewedAt: new Date() }
        });
    }
};

/**
 * Returns where the user's match can be found: the draw's group and the recipient.
 * Only available after the match has been opened.
 */
export const getMatchLocation = async (drawId: string, userId: string) => {
    const participant = await findParticipation(drawId, userId);
    if (!participant.viewedAt || !participant.recipientId) {
        return drawNotFound();
    }
    return { groupId: participant.draw.groupId, recipientId: participant.recipientId };
};

const findParticipation = async (drawId: string, userId: string) => {
    const participant = await client.secretSantaParticipant.findUnique({
        where: { drawId_userId: { drawId, userId } },
        select: {
            id: true,
            viewedAt: true,
            recipientId: true,
            draw: {
                select: { groupId: true }
            }
        }
    });
    if (!participant) {
        // Same response whether the draw does not exist or the user is not part of it
        return drawNotFound();
    }
    return participant;
};
