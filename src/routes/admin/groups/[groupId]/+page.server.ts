import { redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";
import { requireAdminOrManager } from "$lib/server/auth";
import { resolve } from "$app/paths";

export const load: PageServerLoad = async ({ params }) => {
    await requireAdminOrManager(params.groupId);

    redirect(302, resolve("/admin/groups/[groupId]/members", { groupId: params.groupId }));
};
