import { Role } from "$lib/schema";
import { getConfig } from "$lib/server/config";
import type { PageServerLoad } from "./$types";
import { requireAdminOrManager } from "$lib/server/auth";
import { groupRepository } from "$lib/server/db/group.repository";
import { userGroupRepository } from "$lib/server/db/userGroup.repository";

export const load = (async ({ params }) => {
    await requireAdminOrManager(params.groupId);

    const group = await Promise.all([
        groupRepository.getById(params.groupId),
        userGroupRepository.getMembersWithDetail(params.groupId)
    ]).then(([group, members]) => ({
        id: group.id,
        name: group.name,
        users: members.map((membership) => ({
            ...membership,
            isGroupManager: membership.groupRole === Role.GROUP_MANAGER
        }))
    }));

    const config = await getConfig(group.id);

    return {
        group,
        config
    };
}) satisfies PageServerLoad;
