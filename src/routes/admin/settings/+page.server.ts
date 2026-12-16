import { Role } from "$lib/schema";
import { client } from "$lib/server/prisma";
import { getConfig, getEnvManagedKeys, writeConfig } from "$lib/server/config";
import { fail } from "@sveltejs/kit";
import type { Action, Actions, PageServerLoad } from "./$types";
import { sendTest } from "$lib/server/email";
import { settingSchema } from "$lib/server/validations";
import { z } from "zod";
import { requireRole } from "$lib/server/auth";

export const load: PageServerLoad = async () => {
    await requireRole(Role.ADMIN);

    const config = await getConfig(undefined, true);

    const groups = await client.group.findMany({
        select: {
            id: true,
            name: true
        }
    });

    return {
        config,
        groups,
        envManagedKeys: getEnvManagedKeys()
    };
};

const saveSettings: Action = async ({ request }) => {
    await requireRole(Role.ADMIN);

    const formData = Object.fromEntries(await request.formData());
    const configData = settingSchema.safeParse(formData);

    if (!configData.success) {
        return fail(400, { action: "settings", error: z.prettifyError(configData.error) });
    }

    const newConfig = generateConfig(configData.data);
    await writeConfig(newConfig);

    return { action: "settings", success: true };
};

export const actions: Actions = {
    "send-test": async (event) => {
        const user = await requireRole(Role.ADMIN);

        await saveSettings(event);

        const resp = await sendTest(user.email);
        return { action: "send-test", ...resp };
    },
    settings: saveSettings
};

const generateConfig = (configData: z.infer<typeof settingSchema>) => {
    const smtpConfig: SMTPConfig = configData.enableSMTP
        ? {
              enable: true,
              host: configData.smtpHost!,
              port: configData.smtpPort!,
              user: configData.smtpUser,
              pass: configData.smtpPass,
              from: configData.smtpFrom!,
              fromName: configData.smtpFromName!,
              useTls: configData.smtpUseTls,
              ignoreCertCheck: configData.smtpIgnoreCertCheck
          }
        : {
              enable: false,
              host: configData.smtpHost,
              port: configData.smtpPort,
              user: configData.smtpUser,
              pass: configData.smtpPass,
              from: configData.smtpFrom,
              fromName: configData.smtpFromName,
              useTls: configData.smtpUseTls,
              ignoreCertCheck: configData.smtpIgnoreCertCheck
          };

    const oidcConfig: OIDCConfig = configData.enableOIDC
        ? {
              enable: true,
              discoveryUrl: configData.oidcDiscoveryUrl!,
              clientId: configData.oidcClientId!,
              clientSecret: configData.oidcClientSecret!,
              providerName: configData.oidcProviderName,
              autoRedirect: configData.oidcAutoRedirect,
              autoRegister: configData.oidcAutoRegister,
              enableSync: configData.oidcEnableSync,
              disableEmailVerification: configData.oidcDisableEmailVerification,
              nameClaim: configData.oidcNameClaim,
              usernameClaim: configData.oidcUsernameClaim,
              groupsClaim: configData.oidcGroupsClaim,
              adminGroup: configData.oidcAdminGroup
          }
        : {
              enable: false,
              discoveryUrl: configData.oidcDiscoveryUrl,
              clientId: configData.oidcClientId,
              clientSecret: configData.oidcClientSecret,
              providerName: configData.oidcProviderName,
              autoRedirect: configData.oidcAutoRedirect,
              autoRegister: configData.oidcAutoRegister,
              enableSync: configData.oidcEnableSync,
              disableEmailVerification: configData.oidcDisableEmailVerification,
              nameClaim: configData.oidcNameClaim,
              usernameClaim: configData.oidcUsernameClaim,
              groupsClaim: configData.oidcGroupsClaim,
              adminGroup: configData.oidcAdminGroup
          };

    const newConfig: Config = {
        enableSignup: configData.enableSignup,
        suggestions: {
            enable: configData.enableSuggestions,
            method: configData.suggestionMethod
        },
        smtp: smtpConfig,
        claims: {
            showName: configData.claimsShowName,
            showNameAcrossGroups: configData.claimsShowNameAcrossGroups,
            showForOwner: configData.claimsShowForOwner,
            showNamePublic: configData.claimsShowNamePublic,
            requireEmail: configData.claimsRequireEmail
        },
        listMode: "standard",
        security: {
            passwordStrength: configData.passwordStrength,
            disablePasswordLogin: configData.disablePasswordLogin
        },
        defaultGroup: configData.defaultGroup,
        enableDefaultListCreation: configData.enableDefaultListCreation,
        allowPublicLists: configData.allowPublicLists,
        secretSanta: {
            enable: configData.enableSecretSanta
        },
        oidc: oidcConfig
    };

    return newConfig;
};
