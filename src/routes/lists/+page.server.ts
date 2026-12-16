import { redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";
import { client } from "$lib/server/prisma";
import { getActiveMembership } from "$lib/server/group-membership";
import { getConfig } from "$lib/server/config";
import { decodeMultiValueFilter } from "$lib/server/sort-filter-util";
import { requireLogin } from "$lib/server/auth";
import { getParticipations } from "$lib/server/secret-santa";

export const load = (async ({ url }) => {
    const user = requireLogin();

    const activeMembership = await getActiveMembership(user);
    const config = await getConfig(activeMembership.groupId);
    if (config.listMode === "registry") {
        const list = await client.list.findFirst({
            select: {
                id: true
            },
            where: {
                ownerId: user.id,
                groupId: activeMembership.groupId
            }
        });
        if (list) {
            redirect(302, `/lists/${list.id}`);
        }
        return {
            myLists: [],
            otherLists: [],
            users: [
                {
                    id: user.id,
                    name: user.name,
                    picture: user.picture || null
                }
            ],
            secretSanta: []
        };
    }

    const userIdFilter = decodeMultiValueFilter(url.searchParams.get("users"));

    // While the user takes part in an active Secret Santa draw, the unfiltered home page shows
    // their match instead of everybody's lists. Filtering by user still shows lists as usual.
    const secretSantaQuery =
        userIdFilter.length === 0 && config.secretSanta.enable
            ? getParticipations(user.id, { activeInGroupId: activeMembership.groupId })
            : Promise.resolve([]);

    const userListsQuery = client.list.findMany({
        where: {
            ownerId: user.id,
            groupId: activeMembership.groupId
        },
        orderBy: {
            name: "asc"
        },
        select: {
            id: true,
            name: true,
            icon: true,
            iconColor: true,
            hideOwner: true,
            owner: {
                select: {
                    id: true,
                    name: true,
                    username: true,
                    picture: true
                }
            },
            items: {
                select: {
                    id: true,
                    item: {
                        select: {
                            quantity: true
                        }
                    }
                },
                where: {
                    addedBy:
                        config.suggestions.enable && config.suggestions.method === "surprise"
                            ? { username: user.username }
                            : undefined
                }
            },
            _count: {
                select: {
                    items: {
                        where: {
                            approved: false
                        }
                    }
                }
            }
        }
    });

    const otherListsQuery = client.list.findMany({
        where: {
            ownerId: {
                not: user.id
            },
            groupId: activeMembership.groupId
        },
        orderBy: [
            {
                owner: {
                    name: "asc"
                }
            },
            {
                name: "asc"
            }
        ],
        select: {
            id: true,
            name: true,
            icon: true,
            iconColor: true,
            hideOwner: true,
            owner: {
                select: {
                    id: true,
                    name: true,
                    username: true,
                    picture: true
                }
            },
            items: {
                select: {
                    id: true,
                    approved: true,
                    item: {
                        select: {
                            id: true,
                            quantity: true,
                            claims: {
                                select: {
                                    id: true,
                                    quantity: true
                                }
                            }
                        }
                    }
                }
            }
        }
    });

    const [myLists, otherLists, secretSanta] = await Promise.all([userListsQuery, otherListsQuery, secretSantaQuery]);
    const showOtherLists = secretSanta.length === 0;

    const users = [
        {
            id: user.id,
            name: user.name,
            picture: user.picture || null
        },
        ...new Set(
            otherLists.map((list) => ({
                id: list.owner.id,
                name: list.owner.name,
                picture: list.owner.picture || null
            }))
        )
    ];

    return {
        myLists: myLists
            .filter((list) => userIdFilter.length === 0 || userIdFilter.includes(list.owner.id))
            .map((list) => {
                return {
                    id: list.id,
                    name: list.name,
                    icon: list.icon,
                    iconColor: list.iconColor,
                    hideOwner: list.hideOwner,
                    owner: list.owner,
                    claimedCount: undefined,
                    itemCount: list.items.reduce((accum, { item }) => accum + (item.quantity || 1), 0),
                    unapprovedCount: list._count.items
                };
            }),
        otherLists: (showOtherLists ? otherLists : [])
            .filter((list) => userIdFilter.length === 0 || userIdFilter.includes(list.owner.id))
            .map((list) => {
                const claimedCount = list.items
                    .filter((it) => it.approved)
                    .reduce((accum, { item }) => {
                        if (item.quantity === null) return accum;
                        const itemClaimed = item.claims.reduce((a, { quantity }) => a + quantity, 0);
                        return accum + Math.min(itemClaimed, item.quantity);
                    }, 0);
                const itemCount = list.items
                    .filter((it) => it.approved)
                    .reduce((accum, { item }) => accum + (item.quantity || 1), 0);
                const items = list.items.map((it) => ({ id: it.item.id }));
                return {
                    id: list.id,
                    name: list.name,
                    icon: list.icon,
                    iconColor: list.iconColor,
                    hideOwner: list.hideOwner,
                    owner: list.owner,
                    claimedCount,
                    itemCount,
                    items
                };
            }),
        users,
        secretSanta
    };
}) satisfies PageServerLoad;
