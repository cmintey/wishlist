<script lang="ts">
    import { page } from "$app/state";
    import ClaimButtons from "$lib/components/wishlists/ItemCard/ClaimButtons.svelte";
    import ItemAttributes from "$lib/components/wishlists/ItemCard/components/ItemAttributes.svelte";
    import ItemImage from "$lib/components/wishlists/ItemCard/components/ItemImage.svelte";
    import { getFormatter } from "$lib/i18n";
    import { rememberPublicClaim } from "$lib/publicClaimer";
    import type { PageProps } from "./$types";

    const { data }: PageProps = $props();
    const t = getFormatter();
    let released = $state(false);

    $effect(() => {
        const token = page.url.searchParams.get("token");
        if (token) rememberPublicClaim(data.claimId, token);
    });

    const itemProps = $derived({
        item: data.item,
        groupId: data.groupId,
        user: undefined,
        showClaimedName: false,
        showNameAcrossGroups: false,
        showClaimForOwner: false,
        showPublicClaimName: false,
        requireClaimEmail: data.requireClaimEmail,
        onPublicList: true,
        isSelfClaimable: false
    });
</script>

<div class="flex justify-center">
    <div class="sm:max-w-2/3">
        <h1 class="h1 pb-2 md:pb-4">{$t("wishes.manage-claim")}</h1>
        <div class="bg-surface-100-900 rounded-container border-surface-200-800 flex flex-col space-y-4 border p-4">
            <span class="truncate text-xl font-bold text-wrap wrap-break-word md:text-2xl">{data.item.name}</span>
            <div class="flex max-h-[40dvh] justify-center">
                <ItemImage class="max-h-full object-scale-down" item={data.item}>
                    {#snippet defaultImage(t)}
                        <div
                            class={[
                                "bg-surface-300-700 grid aspect-square w-40 flex-none place-items-center rounded md:w-48"
                            ]}
                            aria-label={t("a11y.default-item-image")}
                            data-testid="image"
                            role="img"
                        >
                            <iconify-icon class="size-8 md:size-16" height="none" icon="ion:gift"></iconify-icon>
                        </div>
                    {/snippet}
                </ItemImage>
            </div>

            {#if data.item.url}
                <a class="anchor dark:text-primary-200!" href={data.item.url} rel="noreferrer" target="_blank">
                    {$t("wishes.view-item")}
                </a>
            {/if}

            {#if data.listPublic}
                <a class="anchor dark:text-primary-200!" href="/lists/{data.item.list.id}">
                    {$t("email.claim-view-list", { values: { listName: data.listName } })}
                </a>
            {/if}

            {#if released}
                <span>{$t("wishes.claim-released", { values: { itemName: data.item.name } })}</span>
            {:else}
                <span class="subtext">
                    {$t("wishes.manage-claim-description", {
                        values: { quantity: data.quantity, listName: data.listName }
                    })}
                </span>
                <ItemAttributes {...itemProps} fullNotes />
                <ClaimButtons {...itemProps} onPublicUnclaim={() => (released = true)} />
            {/if}
        </div>
    </div>
</div>

<svelte:head>
    <title>{$t("wishes.manage-claim")}</title>
</svelte:head>
