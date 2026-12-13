import { requireLogin } from "$lib/server/auth";
import { setActiveMembership } from "$lib/server/group-membership";
import { getMatchLocation, getParticipations, openMatch, requireSecretSantaEnabled } from "$lib/server/secret-santa";
import { error, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async () => {
    const user = requireLogin();
    await requireSecretSantaEnabled();

    // Only the logged in user's own participations are loaded, never anybody else's match
    return {
        participations: await getParticipations(user.id)
    };
};

const getDrawId = async (request: Request) => {
    const drawId = (await request.formData()).get("drawId");
    if (typeof drawId !== "string" || !drawId) {
        error(400);
    }
    return drawId;
};

export const actions: Actions = {
    open: async ({ request }) => {
        const user = requireLogin();
        await requireSecretSantaEnabled();

        await openMatch(await getDrawId(request), user.id);
    },
    // Lists are only visible within the active group, so switch to the draw's group first
    "view-lists": async ({ request }) => {
        const user = requireLogin();
        await requireSecretSantaEnabled();

        const { groupId, recipientId } = await getMatchLocation(await getDrawId(request), user.id);
        await setActiveMembership(user.id, groupId);

        redirect(303, `/lists?${new URLSearchParams({ users: recipientId })}`);
    }
};
