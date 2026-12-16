import { Role } from "$lib/schema";
import { requireRole } from "$lib/server/auth";
import { getLocale } from "$lib/server/i18n";
import { getMinorUnits } from "$lib/price-formatter";
import {
    createDraw,
    getDraws,
    getEligibleGroups,
    MIN_PARTICIPANTS,
    requireSecretSantaEnabled
} from "$lib/server/secret-santa";
import { extractFormData, getSecretSantaDrawSchema } from "$lib/server/validations";
import { fail, redirect } from "@sveltejs/kit";
import { z } from "zod";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async () => {
    await requireRole(Role.ADMIN);
    const config = await requireSecretSantaEnabled();

    const [draws, groups] = await Promise.all([getDraws(), getEligibleGroups()]);

    return {
        draws: draws.map(({ participants, ...draw }) => ({
            ...draw,
            participantCount: participants.length,
            openedCount: participants.filter(({ viewedAt }) => viewedAt !== null).length
        })),
        groups,
        defaultGroupId: config.defaultGroup ?? null,
        minParticipants: MIN_PARTICIPANTS
    };
};

export const actions: Actions = {
    create: async ({ request }) => {
        await requireRole(Role.ADMIN);
        await requireSecretSantaEnabled();

        const schema = await getSecretSantaDrawSchema();
        const result = schema.safeParse(extractFormData(await request.formData()));
        if (!result.success) {
            return fail(400, { error: z.prettifyError(result.error) });
        }

        const { name, groupId, exchangeDate, budget, currency, participants, exclusions, avoidPreviousDraws } =
            result.data;
        const budgetCurrency = budget !== undefined && currency ? currency.toUpperCase() : null;
        const draw = await createDraw({
            name,
            groupId,
            exchangeDate: exchangeDate ? new Date(exchangeDate) : null,
            budgetValue:
                budgetCurrency && budget !== undefined ? getMinorUnits(budget, budgetCurrency, getLocale()) : null,
            budgetCurrency,
            userIds: participants,
            exclusions,
            avoidPreviousDraws
        });

        redirect(303, `/admin/secret-santa/${draw.id}`);
    }
};
