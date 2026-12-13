<script lang="ts">
    import { enhance } from "$app/forms";
    import Alert from "$lib/components/Alert.svelte";
    import Avatar from "$lib/components/Avatar.svelte";
    import { getFormatter, getLocale } from "$lib/i18n";
    import { formatBudget, formatExchangeDate, type SecretSantaParticipation } from "$lib/secret-santa";

    interface Props {
        participation: SecretSantaParticipation;
        /** Shows a "Secret Santa" label above the draw name, for pages that are not about Secret Santa */
        showLabel?: boolean;
    }

    const { participation, showLabel = false }: Props = $props();
    const t = getFormatter();
    const locale = getLocale();

    const draw = $derived(participation.draw);
    const budget = $derived(formatBudget(draw, locale));
</script>

<section
    class="card preset-filled-surface-100-900 border-surface-200-800 flex flex-col gap-4 border p-4"
    aria-labelledby={`draw-${draw.id}`}
>
    <div class="flex flex-col gap-1">
        {#if showLabel}
            <a class="subtext flex w-fit items-center gap-1" href="/secret-santa">
                <iconify-icon icon="ion:gift"></iconify-icon>
                {$t("secret-santa.secret-santa")}
            </a>
        {/if}
        <h2 id={`draw-${draw.id}`} class="h3">{draw.name}</h2>
        <div class="flex flex-wrap gap-x-6 gap-y-1">
            <span class="flex items-center gap-1">
                <iconify-icon icon="ion:people"></iconify-icon>
                {draw.group.name}
            </span>
            {#if draw.exchangeDate}
                <span class="flex items-center gap-1">
                    <iconify-icon icon="ion:calendar"></iconify-icon>
                    {formatExchangeDate(draw.exchangeDate, locale)}
                </span>
            {/if}
            {#if budget}
                <span class="flex items-center gap-1">
                    <iconify-icon icon="ion:pricetag"></iconify-icon>
                    {$t("secret-santa.budget-value", { values: { budget } })}
                </span>
            {/if}
        </div>
    </div>

    {#if !participation.opened}
        <form action="/secret-santa?/open" method="POST" use:enhance>
            <input name="drawId" type="hidden" value={draw.id} />
            <button class="preset-filled-primary-500 btn" type="submit">
                <iconify-icon icon="ion:gift"></iconify-icon>
                <span>{$t("secret-santa.open-match")}</span>
            </button>
        </form>
        <p class="subtext">{$t("secret-santa.open-match-hint")}</p>
    {:else if participation.recipient}
        <div class="flex flex-wrap items-center gap-4">
            <Avatar class="size-14 text-lg" user={participation.recipient} />
            <div class="flex flex-col">
                <span class="subtext">{$t("secret-santa.you-are-giving-to")}</span>
                <span class="text-xl font-bold">{participation.recipient.name}</span>
            </div>
        </div>
        {#if participation.recipientInGroup}
            <form action="/secret-santa?/view-lists" method="POST" use:enhance>
                <input name="drawId" type="hidden" value={draw.id} />
                <button class="preset-filled-primary-500 btn" type="submit">
                    <iconify-icon icon="ion:list"></iconify-icon>
                    <span>
                        {$t("secret-santa.view-lists", { values: { name: participation.recipient.name } })}
                    </span>
                </button>
            </form>
        {:else}
            <Alert type="info">{$t("secret-santa.recipient-not-in-group")}</Alert>
        {/if}
    {:else}
        <Alert type="warning">{$t("secret-santa.match-unavailable")}</Alert>
    {/if}
</section>
