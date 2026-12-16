import { toGroupInformation } from "$lib/dtos/group-mapper";
import { client } from "$lib/server/prisma";
import { hasParticipations, isSecretSantaEnabled } from "$lib/server/secret-santa";
import type { LayoutServerLoad } from "./$types";

export const load = (async ({ locals }) => {
    let groups: GroupInformation[] | null = null;
    let hasSecretSanta = false;
    if (locals.user) {
        const userId = locals.user.id;
        const [secretSanta, membership] = await Promise.all([
            isSecretSantaEnabled().then((enabled) => enabled && hasParticipations(userId)),
            client.userGroupMembership.findMany({
                where: {
                    userId
                },
                select: {
                    group: true,
                    active: true,
                    role: true
                }
            })
        ]);
        hasSecretSanta = secretSanta;

        groups = membership.map(toGroupInformation).toSorted((a, b) => a.name.localeCompare(b.name, locals.locale));
    }

    return { user: locals.user, groups, isProxyUser: locals.isProxyUser, locale: locals.locale, hasSecretSanta };
}) satisfies LayoutServerLoad;
