<script lang="ts">
    import { SystemUsersAPI } from "$lib/api/users";
    import type { ItemOnListDTO } from "$lib/dtos/item-dto";
    import { ListItemAPI } from "$lib/api/lists";
    import { ClaimAPI } from "$lib/api/claims";
    import { rememberPublicClaim } from "$lib/publicClaimer";
    import { getFormatter } from "$lib/i18n";
    import { toaster } from "../toaster";
    import BaseModal, { type BaseModalProps } from "./BaseModal.svelte";
    import { Dialog } from "@skeletonlabs/skeleton-svelte";

    interface Props extends Omit<BaseModalProps, "title" | "description" | "actions" | "children" | "element"> {
        item: ItemOnListDTO;
        userId: string | undefined;
        groupId: string;
        requireClaimEmail: boolean;
        claimId?: string;
        onSuccess?: VoidFunction;
        onFailure?: VoidFunction;
        claimName?: string;
        alwaysShow?: boolean;
    }

    let {
        item,
        userId,
        groupId,
        claimId,
        requireClaimEmail,
        onSuccess,
        onFailure,
        trigger: inputTrigger,
        claimName,
        alwaysShow = false,
        ...rest
    }: Props = $props();

    const t = getFormatter();
    let open = $state(false);

    const claim = $derived(item.claims.find((claim) => claim.claimId === claimId));

    let title = $derived(
        claim
            ? claimName
                ? $t("wishes.update-claim-for-name", { values: { name: claimName } })
                : $t("wishes.update-claim")
            : $t("wishes.claim-item")
    );
    let username: string | undefined = $state();
    let name: string | undefined = $state();
    let quantity = $derived(claim?.quantity || 1);
    let error: string | undefined = $state();
    let saving: boolean = $state(false);

    // Only open the model if information is required or otherwise specified
    async function handleTrigger(e: MouseEvent) {
        e.stopPropagation();
        if (!userId || alwaysShow) {
            open = true;
            return;
        }
        if (claim && item.quantity === 1 && claim.quantity === 1) {
            return onUnclaim();
        }
        if (!claim && item.remainingQuantity === 1) {
            quantity = 1;
            return onFormSubmit();
        }
        open = true;
    }

    async function onUnclaim() {
        quantity = 0;
        return onFormSubmit();
    }

    async function onFormSubmit() {
        if (quantity > item.remainingQuantity + (claim?.quantity || 0)) {
            error = $t("errors.could-not-claim-quantity-items", {
                values: { quantity, availableQuantity: item.remainingQuantity }
            });
            return;
        }

        saving = true;
        if (userId) {
            if (claim) {
                handleUpdateClaim(claim.claimId);
            } else {
                handleUserClaim(userId);
            }
        } else {
            handlePublicClaim();
        }
    }

    async function handleUpdateClaim(claimId: string) {
        const claimAPI = new ClaimAPI(claimId);
        const resp = await claimAPI.updateQuantity(quantity);
        if (resp.ok) {
            let description;
            if (quantity === 0) {
                description = $t("wishes.claimed-item", { values: { claimed: false } });
            } else {
                description = $t("wishes.updated-claim");
            }
            closeAndToast(description);
        } else {
            const respData = await resp.json();
            errorAndToast(respData?.message);
        }
    }

    async function handleUserClaim(userId: string) {
        const listItemAPI = new ListItemAPI(item.list.id, item.id);
        const resp = await listItemAPI.claim(userId, quantity);

        if (resp.ok) {
            closeAndToast($t("wishes.claimed-item", { values: { claimed: true } }));
        } else {
            const respData = await resp.json();
            errorAndToast(respData?.message);
        }
    }

    async function handlePublicClaim() {
        const systemUsersAPI = new SystemUsersAPI(groupId);
        const userResp = await systemUsersAPI.create(username, name);
        if (!userResp.ok) {
            const responseData = await userResp.json();
            errorAndToast(responseData?.message);
            return;
        }
        const { id: publicUserId } = await userResp.json();

        const listItemAPI = new ListItemAPI(item.list.id, item.id);
        const resp = await listItemAPI.claimPublic(publicUserId, quantity);

        if (resp.ok) {
            // Lets this browser still recognise the claim as its own on the list
            const { claimId, token } = await resp.json().catch(() => ({}));
            if (claimId && token) rememberPublicClaim(claimId, token);
            closeAndToast($t("wishes.claimed-item", { values: { claimed: true } }));
        } else {
            const respData = await resp.json();
            errorAndToast(respData?.message);
        }
    }

    function errorAndToast(message?: string) {
        onFailure?.();
        toaster.error({ description: message || $t("general.oops") });
        saving = false;
    }

    function closeAndToast(description: string) {
        // wait for transition to finish before triggering toast
        setTimeout(() => toaster.info({ description }), open ? 275 : 0);
        saving = false;
        open = false;

        onSuccess?.();
    }
</script>

{#snippet description()}
    {#if !userId}
        <span>{$t("wishes.before-you-can-claim-the-item-we-just-need-one-thing-from-you")}</span>
    {/if}
{/snippet}

<BaseModal {description} onOpenChange={(e) => (open = e.open)} {open} {title} {...rest}>
    {#snippet trigger(props)}
        {@render inputTrigger({ ...props, onclick: handleTrigger })}
    {/snippet}

    {#if !userId}
        <div class="flex flex-col gap-2">
            <label class="label w-fit">
                <span>{$t("general.name-optional")}</span>
                <div class="input-group grid-cols-[auto_1fr_auto]">
                    <div class="ig-cell preset-tonal">
                        <iconify-icon class="text-lg" icon="ion:person"></iconify-icon>
                    </div>
                    <input class="ig-input" type="text" bind:value={name} />
                </div>
            </label>

            {#if requireClaimEmail}
                <label class="label w-fit">
                    <span>{$t("auth.email")}</span>
                    <div class="input-group grid-cols-[auto_1fr_auto]">
                        <div class="ig-cell preset-tonal">
                            <iconify-icon class="text-lg" icon="ion:person"></iconify-icon>
                        </div>
                        <input class="ig-input" required type="email" bind:value={username} />
                    </div>
                </label>
            {/if}
        </div>
    {/if}

    {#if item.remainingQuantity > 1 || claim}
        <div class="flex flex-col gap-1">
            <label class="label w-fit">
                <span>{$t("wishes.enter-the-quantity-to-claim")}</span>
                <input
                    class={["input", error && "input-invalid"]}
                    inputmode="numeric"
                    max={item.remainingQuantity + (claim?.quantity || 0)}
                    min={claim ? 0 : 1}
                    required
                    step="1"
                    type="number"
                    bind:value={quantity}
                />
            </label>
            {#if error}
                <span class="text-invalid">{error}</span>
            {/if}
            {#if claim}
                <span class="subtext">
                    {#if claimName}
                        {$t("wishes.claimed-info-text-for-name", {
                            values: { claimedQuantity: claim.quantity, name: claimName }
                        })}
                    {:else}
                        {$t("wishes.claimed-info-text", {
                            values: { claimedQuantity: claim.quantity }
                        })}
                    {/if}
                    {#if item.quantity}
                        {$t("wishes.additional-items-requested", {
                            values: { remainingQuantity: item.remainingQuantity }
                        })}
                    {/if}
                </span>
            {/if}
        </div>
    {/if}

    {#snippet actions({ neutralStyle, negativeStyle, positiveStyle })}
        <Dialog.CloseTrigger class={neutralStyle} disabled={saving} type="button">
            {$t("general.cancel")}
        </Dialog.CloseTrigger>

        <div class="flex flex-wrap gap-2">
            {#if claim}
                <button class={negativeStyle} onclick={onUnclaim} type="button">
                    {$t("wishes.unclaim")}
                </button>
            {/if}
            <button class={positiveStyle} disabled={saving} onclick={onFormSubmit} type="button">
                {#if saving}
                    <span class="loading loading-spinner loading-xs"></span>
                {/if}
                <span>{$t("wishes.claim")}</span>
            </button>
        </div>
    {/snippet}
</BaseModal>
