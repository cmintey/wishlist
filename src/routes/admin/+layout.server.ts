import { isSecretSantaEnabled } from "$lib/server/secret-santa";
import type { LayoutServerLoad } from "./$types";

export const load: LayoutServerLoad = async ({ locals }) => {
    // Pages under /admin check the role themselves; nothing here is sensitive
    return {
        secretSantaEnabled: locals.user ? await isSecretSantaEnabled() : false
    };
};
