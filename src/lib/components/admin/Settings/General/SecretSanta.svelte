<script lang="ts">
    import SettingsGroup from "../SettingsGroup.svelte";
    import Setting from "../Setting.svelte";
    import { getFormatter } from "$lib/i18n";

    interface Props {
        config: Pick<Config, "secretSanta">;
    }

    const { config }: Props = $props();
    const t = getFormatter();
</script>

<SettingsGroup title={$t("secret-santa.secret-santa")}>
    <Setting>
        <label class="checkbox-label">
            <input
                id="enableSecretSanta"
                name="enableSecretSanta"
                class="checkbox"
                checked={config.secretSanta.enable}
                type="checkbox"
            />
            <span>{$t("general.enable")}</span>
        </label>

        {#snippet description()}
            {$t("secret-santa.enable-tooltip")}
        {/snippet}
    </Setting>
</SettingsGroup>
