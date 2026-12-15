<script lang="ts">
    import { enhance } from "$app/forms";
    import { invalidateAll } from "$app/navigation";
    import Alert from "$lib/components/Alert.svelte";
    import ConfirmModal from "$lib/components/modals/ConfirmModal.svelte";
    import Popup from "$lib/components/Popup.svelte";
    import SMTPAlert from "$lib/components/admin/SMTPAlert.svelte";
    import { toaster } from "$lib/components/toaster";
    import { getFormatter, getLocale } from "$lib/i18n";
    import { formatBudget, formatExchangeDate } from "$lib/secret-santa";
    import type { revealResults } from "$lib/server/secret-santa";
    import type { PageProps } from "./$types";

    // Action results arrive untyped through enhance, so the shape comes from the server function
    type Result = Awaited<ReturnType<typeof revealResults>>[number];

    const { data }: PageProps = $props();
    const t = getFormatter();
    const locale = getLocale();

    let formEl: HTMLFormElement | undefined = $state();
    let menuOpen = $state(false);
    let submitting = $state(false);
    // Revealed results live only in component state and disappear on navigation
    let results: Result[] | null = $state(null);

    const draw = $derived(data.draw);
    const budget = $derived(formatBudget(draw, locale));
    const openedCount = $derived(draw.participants.filter(({ viewedAt }) => viewedAt !== null).length);

    const formatDateTime = (date: Date) => date.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });

    const submit = (action: string) => {
        if (!formEl) return;
        formEl.action = `?/${action}`;
        formEl.requestSubmit();
    };
</script>

<svelte:head>
    <title>{draw.name}</title>
</svelte:head>

<form
    bind:this={formEl}
    method="POST"
    use:enhance={() => {
        submitting = true;
        return async ({ result, update }) => {
            submitting = false;
            if (result.type === "success" && result.data?.action === "reveal") {
                results = result.data.results as Result[];
                await invalidateAll();
                return;
            }
            if (result.type === "success" && result.data?.action === "redraw") {
                results = null;
                toaster.info({ description: $t("secret-santa.redraw-success") });
            } else if (result.type === "success" && result.data?.action === "send-emails") {
                const { sent, total } = result.data as { sent: number; total: number };
                if (sent === total) {
                    toaster.info({ description: $t("secret-santa.emails-sent", { values: { count: sent } }) });
                } else {
                    toaster.error({
                        description: $t("secret-santa.emails-partially-sent", { values: { sent, total } })
                    });
                }
            } else if (result.type === "error") {
                toaster.error({ description: result.error?.message ?? $t("general.oops") });
            } else if (result.type === "failure") {
                toaster.error({ description: $t("general.oops") });
            }
            await update();
        };
    }}
></form>

<div class="flex flex-col gap-4">
    <div class="flex flex-wrap items-start justify-between gap-4">
        <div class="flex flex-col gap-1">
            <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                <dt class="font-bold">{$t("general.group")}</dt>
                <dd>{draw.group.name}</dd>
                {#if draw.exchangeDate}
                    <dt class="font-bold">{$t("secret-santa.exchange-date")}</dt>
                    <dd>{formatExchangeDate(draw.exchangeDate, locale)}</dd>
                {/if}
                {#if budget}
                    <dt class="font-bold">{$t("secret-santa.budget")}</dt>
                    <dd>{budget}</dd>
                {/if}
                <dt class="font-bold">{$t("secret-santa.drawn-at")}</dt>
                <dd>{formatDateTime(draw.drawnAt)}</dd>
                {#if draw.avoidPreviousDraws > 0}
                    <dt class="font-bold">{$t("secret-santa.avoid-previous-draws")}</dt>
                    <dd>{draw.avoidPreviousDraws}</dd>
                {/if}
            </dl>
        </div>

        <Popup bind:open={menuOpen}>
            {#snippet trigger(props)}
                <button
                    class="preset-tonal-surface btn-icon"
                    aria-label={$t("secret-santa.more-options")}
                    {...props}
                    type="button"
                >
                    <iconify-icon icon="ion:ellipsis-vertical"></iconify-icon>
                </button>
            {/snippet}
            {#snippet content(props)}
                <div {...props}>
                    <nav class="card preset-filled-surface-100-900 list-nav p-2 shadow-xl">
                        <ul>
                            <li>
                                <ConfirmModal
                                    confirmButtonProps={{ class: "preset-filled-error-500 btn btn-sm md:btn-base" }}
                                    confirmText={$t("secret-santa.reveal-results")}
                                    description={$t("secret-santa.reveal-results-warning")}
                                    onConfirm={() => submit("reveal")}
                                    title={$t("secret-santa.reveal-results")}
                                >
                                    {#snippet trigger(props)}
                                        <button
                                            {...props}
                                            class="list-option w-full"
                                            onclick={(e) => {
                                                menuOpen = false;
                                                props.onclick?.(e);
                                            }}
                                            type="button"
                                        >
                                            <iconify-icon icon="ion:eye"></iconify-icon>
                                            <p>{$t("secret-santa.reveal-results")}</p>
                                        </button>
                                    {/snippet}
                                </ConfirmModal>
                            </li>
                        </ul>
                    </nav>
                </div>
            {/snippet}
        </Popup>
    </div>

    {#if draw.incomplete}
        <Alert title={$t("secret-santa.incomplete-title")} type="warning">
            {$t("secret-santa.incomplete-description")}
        </Alert>
    {/if}

    {#if results}
        <Alert title={$t("secret-santa.results")} type="error">
            {$t("secret-santa.results-description")}
            {#snippet actions(buttonVariant)}
                <button class="btn {buttonVariant}" onclick={() => (results = null)} type="button">
                    {$t("secret-santa.hide-results")}
                </button>
            {/snippet}
        </Alert>
        <div class="table-wrap preset-outlined-error-500 rounded-container">
            <table class="table table-auto">
                <thead>
                    <tr>
                        <th>{$t("secret-santa.giver")}</th>
                        <th>{$t("secret-santa.recipient")}</th>
                    </tr>
                </thead>
                <tbody>
                    {#each results as { giver, recipient } (giver.id)}
                        <tr>
                            <td>{giver.name}</td>
                            <td>{recipient?.name ?? "—"}</td>
                        </tr>
                    {/each}
                </tbody>
            </table>
        </div>
    {/if}

    <section class="flex flex-col gap-2">
        <h2 class="h3">
            {$t("secret-santa.participants")}
            <span class="subtext">
                ({$t("secret-santa.opened-count", {
                    values: { opened: openedCount, total: draw.participants.length }
                })})
            </span>
        </h2>
        <div class="table-wrap preset-outlined-surface-200-800 rounded-container">
            <table class="table table-auto">
                <thead>
                    <tr>
                        <th>{$t("auth.name")}</th>
                        <th>{$t("secret-santa.opened")}</th>
                        <th>{$t("secret-santa.email-sent")}</th>
                    </tr>
                </thead>
                <tbody>
                    {#each draw.participants as participant (participant.id)}
                        <tr>
                            <td>
                                {participant.user.name}
                                <span class="subtext">@{participant.user.username}</span>
                            </td>
                            <td>
                                {#if participant.viewedAt}
                                    <span class="flex items-center gap-1">
                                        <iconify-icon
                                            class="text-success-500"
                                            icon="ion:checkmark-circle"
                                        ></iconify-icon>
                                        {formatDateTime(participant.viewedAt)}
                                    </span>
                                {:else}
                                    <span class="flex items-center gap-1">
                                        <iconify-icon class="text-surface-500" icon="ion:time-outline"></iconify-icon>
                                        {$t("secret-santa.not-opened")}
                                    </span>
                                {/if}
                            </td>
                            <td>{participant.emailSentAt ? formatDateTime(participant.emailSentAt) : "—"}</td>
                        </tr>
                    {/each}
                </tbody>
            </table>
        </div>
    </section>

    {#if draw.exclusions.length > 0}
        <section class="flex flex-col gap-2">
            <h2 class="h3">{$t("secret-santa.exclusions")}</h2>
            <ul class="flex flex-col gap-1">
                {#each draw.exclusions as exclusion (exclusion.id)}
                    <li class="flex items-center gap-2">
                        <span>{exclusion.giver.name}</span>
                        <iconify-icon icon="ion:arrow-forward"></iconify-icon>
                        <span>{exclusion.recipient.name}</span>
                    </li>
                {/each}
            </ul>
        </section>
    {/if}

    <section class="flex flex-col gap-2">
        <SMTPAlert smtpEnable={data.smtpEnabled} />
        <div class="flex flex-wrap gap-4">
            <button
                class="preset-filled-primary-500 btn w-full sm:w-fit"
                disabled={!data.smtpEnabled || submitting}
                onclick={() => submit("send-emails")}
                title={data.smtpEnabled ? undefined : $t("general.smtp-is-not-enabled")}
                type="button"
            >
                <iconify-icon icon="ion:mail"></iconify-icon>
                <span>{$t("secret-santa.send-emails")}</span>
            </button>

            <ConfirmModal
                description={$t("secret-santa.redraw-confirmation")}
                onConfirm={() => submit("redraw")}
                title={$t("general.please-confirm")}
            >
                {#snippet trigger(props)}
                    <button
                        class="preset-tonal-error inset-ring-error-500 btn w-full inset-ring sm:w-fit"
                        disabled={submitting}
                        {...props}
                        type="button"
                    >
                        <iconify-icon icon="ion:shuffle"></iconify-icon>
                        <span>{$t("secret-santa.redraw")}</span>
                    </button>
                {/snippet}
            </ConfirmModal>

            <ConfirmModal
                description={$t("secret-santa.delete-confirmation", { values: { name: draw.name } })}
                onConfirm={() => submit("delete")}
                title={$t("general.please-confirm")}
            >
                {#snippet trigger(props)}
                    <button
                        class="preset-filled-error-400-600 btn w-full sm:w-fit"
                        disabled={submitting}
                        {...props}
                        type="button"
                    >
                        <iconify-icon icon="ion:trash"></iconify-icon>
                        <span>{$t("secret-santa.delete-draw")}</span>
                    </button>
                {/snippet}
            </ConfirmModal>
        </div>
    </section>

    {#if draw.resultViews.length > 0}
        <section class="flex flex-col gap-2">
            <h2 class="h3">{$t("secret-santa.results-viewed-log")}</h2>
            <ul class="list-inside list-disc">
                {#each draw.resultViews as view (view.id)}
                    <li>
                        {$t("secret-santa.results-viewed-entry", {
                            values: {
                                name: view.viewedBy?.name ?? $t("secret-santa.deleted-user"),
                                date: formatDateTime(view.viewedAt)
                            }
                        })}
                    </li>
                {/each}
            </ul>
        </section>
    {/if}
</div>
