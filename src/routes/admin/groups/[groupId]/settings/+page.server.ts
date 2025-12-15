import { getConfig, writeConfig } from "$lib/server/config";
import { fail } from "@sveltejs/kit";
import type { PageServerLoad, Actions } from "./$types";
import { settingSchema } from "$lib/server/validations";
import { requireAdminOrManager } from "$lib/server/auth";
import z from "zod";
import { groupRepository } from "$lib/server/db/group.repository";
import { userGroupRepository } from "$lib/server/db/userGroup.repository";
import { listRepository } from "$lib/server/db/list.repository";

export const load = (async ({ params }) => {
    await requireAdminOrManager(params.groupId);

    const group = await groupRepository.getById(params.groupId);

    const [membershipCount, listCount, config] = await Promise.all([
        userGroupRepository.getMembershipCount(group.id),
        listRepository.getCountForGroup(group.id),
        getConfig(group.id)
    ]);

    return {
        config,
        membershipCount,
        listCount
    };
}) satisfies PageServerLoad;

export const actions: Actions = {
    default: async ({ request, params }) => {
        await requireAdminOrManager(params.groupId);

        const formData = Object.fromEntries(await request.formData());
        const groupSettingSchema = settingSchema.pick({
            suggestionMethod: true,
            enableSuggestions: true,
            claimsShowName: true,
            claimsShowForOwner: true,
            claimsRequireEmail: true,
            listMode: true,
            enableDefaultListCreation: true,
            allowPublicLists: true
        });

        const configData = groupSettingSchema.safeParse(formData);

        if (!configData.success) {
            return fail(400, { action: "settings", error: z.prettifyError(configData.error) });
        }

        const existingConfig = await getConfig(params.groupId);
        const newConfig: Pick<
            Config,
            "suggestions" | "claims" | "listMode" | "enableDefaultListCreation" | "allowPublicLists"
        > = {
            suggestions: {
                enable: configData.data.enableSuggestions,
                method: configData.data.suggestionMethod
            },
            claims: {
                showName: configData.data.claimsShowName,
                showForOwner: configData.data.claimsShowForOwner,
                requireEmail: configData.data.claimsRequireEmail
            },
            listMode: configData.data.listMode,
            enableDefaultListCreation: configData.data.enableDefaultListCreation,
            allowPublicLists: configData.data.allowPublicLists
        };

        let changingToRegistry = false;
        if (existingConfig.listMode !== newConfig.listMode && newConfig.listMode === "registry") {
            changingToRegistry = true;
            const [membershipCount, listCount] = await Promise.all([
                userGroupRepository.getMembershipCount(params.groupId),
                listRepository.getCountForGroup(params.groupId)
            ]);
            if (membershipCount > 1 || listCount > 1) {
                fail(422, {
                    action: "settings",
                    error: "Unable to switch list mode",
                    errors: [{ field: "listMode", message: "" }]
                });
            }
        }

        await writeConfig(newConfig, params.groupId);

        if (changingToRegistry) {
            // make all lists public in the group (should only be one)
            await listRepository.updateAllInGroup(params.groupId, { public: true });
        }

        return { success: true };
    }
};
