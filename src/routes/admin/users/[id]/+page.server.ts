import { Role } from "$lib/schema";
import generateToken, { hashToken } from "$lib/server/token";
import { redirect, error } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { getFormatter } from "$lib/server/i18n";
import { requireRole } from "$lib/server/auth";
import { userRepository } from "$lib/server/db/user.repository";
import { passwordResetRepository } from "$lib/server/db/passwordReset.repository";

export const load: PageServerLoad = async ({ params }) => {
    const user = await requireRole(Role.ADMIN);
    const $t = await getFormatter();

    if (user.id === params.id) {
        redirect(303, "/account");
    }

    const editingUser = await userRepository.findById(params.id);

    if (!editingUser) error(404, $t("errors.user-not-found"));

    return { editingUser, user };
};

export const actions: Actions = {
    "reset-password": async ({ params, url }) => {
        await requireRole(Role.ADMIN);
        const $t = await getFormatter();

        const user = await userRepository.findById(params.id);

        if (user) {
            const token = await generateToken();
            await passwordResetRepository.create({
                userId: user.id,
                hashedToken: hashToken(token)
            });

            const tokenUrl = new URL(`/reset-password?token=${token}`, url);
            return { success: true, url: tokenUrl.href };
        } else {
            error(422, $t("errors.user-not-found"));
        }
    },
    "make-admin": async ({ params }) => {
        await requireRole(Role.ADMIN);

        await userRepository.update(params.id, { roleId: Role.ADMIN });

        return { success: true, url: null };
    },
    "remove-admin": async ({ params }) => {
        await requireRole(Role.ADMIN);

        await userRepository.update(params.id, { roleId: Role.USER });

        return { success: true, url: null };
    }
};
