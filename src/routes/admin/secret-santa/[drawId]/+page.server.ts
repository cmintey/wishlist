import { Role } from "$lib/schema";
import { requireRole } from "$lib/server/auth";
import {
    deleteDraw,
    getDrawStatus,
    redraw,
    requireSecretSantaEnabled,
    revealResults,
    sendNotifications
} from "$lib/server/secret-santa";
import { env } from "$env/dynamic/private";
import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

const requireAdmin = async () => {
    const user = await requireRole(Role.ADMIN);
    const config = await requireSecretSantaEnabled();
    return { user, config };
};

export const load: PageServerLoad = async ({ params }) => {
    const { config } = await requireAdmin();

    return {
        draw: await getDrawStatus(params.drawId),
        smtpEnabled: config.smtp.enable
    };
};

export const actions: Actions = {
    redraw: async ({ params }) => {
        await requireAdmin();
        await redraw(params.drawId);
        return { action: "redraw" as const };
    },
    delete: async ({ params }) => {
        await requireAdmin();
        await deleteDraw(params.drawId);
        redirect(303, "/admin/secret-santa");
    },
    // Results are only ever sent to the client in the response to this action, never in page data
    reveal: async ({ params }) => {
        const { user } = await requireAdmin();
        const results = await revealResults(params.drawId, user.id);
        return { action: "reveal" as const, results };
    },
    "send-emails": async ({ params, url }) => {
        const { config } = await requireAdmin();
        if (!config.smtp.enable) {
            return fail(400);
        }

        const { sent, total } = await sendNotifications(params.drawId, env.ORIGIN || url.origin);
        return { action: "send-emails" as const, sent, total };
    }
};
