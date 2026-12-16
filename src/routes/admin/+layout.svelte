<script lang="ts">
    import { goto } from "$app/navigation";
    import { Tabs } from "@skeletonlabs/skeleton-svelte";
    import type { LayoutProps, Snapshot } from "./$types";
    import { getFormatter } from "$lib/i18n";
    import { resolve } from "$app/paths";

    const { children, data }: LayoutProps = $props();
    const t = getFormatter();

    const tabs = $derived({
        users: { href: resolve("/admin/users"), label: $t("admin.users"), visible: true },
        groups: { href: resolve("/admin/groups"), label: $t("admin.groups"), visible: true },
        settings: { href: resolve("/admin/settings"), label: $t("admin.settings"), visible: true },
        actions: { href: resolve("/admin/actions"), label: $t("admin.actions"), visible: true },
        "secret-santa": {
            href: resolve("/admin/secret-santa"),
            label: $t("secret-santa.secret-santa"),
            visible: data.secretSantaEnabled
        },
        about: { href: resolve("/admin/about"), label: $t("admin.about"), visible: true }
    });

    type TabOption = keyof typeof tabs;

    let selectedTab: TabOption = $state("users");

    async function onValueChange(value: TabOption) {
        selectedTab = value;
        return goto(tabs[value].href, { replaceState: true });
    }

    export const snapshot: Snapshot = {
        capture: () => selectedTab,
        restore: (value) => (selectedTab = value)
    };
</script>

<Tabs onValueChange={({ value }) => onValueChange(value as TabOption)} value={selectedTab}>
    <Tabs.List class="flex overflow-auto">
        {#each Object.entries(tabs).filter(([, { visible }]) => visible) as [value, { label }]}
            <Tabs.Trigger {value}>
                {label}
            </Tabs.Trigger>
        {/each}
        <Tabs.Indicator />
    </Tabs.List>
    <Tabs.Content value={selectedTab}>
        {@render children?.()}
    </Tabs.Content>
</Tabs>

<svelte:head>
    <title>{$t("admin.administration")}</title>
</svelte:head>
