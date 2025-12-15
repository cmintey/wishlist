import { groupRepository } from "$lib/server/db/group.repository";
import type { LayoutServerLoad } from "./$types";

export const load: LayoutServerLoad = async ({ params }) => {
    const group = await groupRepository.getById(params.groupId);

    return {
        group
    };
};
