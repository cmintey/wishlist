import { Role } from "$lib/schema";
import type { PageServerLoad } from "./$types";
import { requireRole } from "$lib/server/auth";
import { groupRepository } from "$lib/server/db/group.repository";

export const load: PageServerLoad = async () => {
    await requireRole(Role.ADMIN);

    const groups = await groupRepository.findAllWithMembershipCounts();

    return {
        groups
    };
};
