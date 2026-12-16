<script lang="ts">
    import { enhance } from "$app/forms";
    import { goto } from "$app/navigation";
    import CurrencyInput from "$lib/components/CurrencyInput.svelte";
    import { toaster } from "$lib/components/toaster";
    import { getFormatter, getLocale } from "$lib/i18n";
    import { getDefaultCurrency } from "$lib/price-formatter";
    import { formatExchangeDate, MAX_AVOID_PREVIOUS_DRAWS } from "$lib/secret-santa";
    import type { PageProps } from "./$types";

    const { data, form }: PageProps = $props();
    const t = getFormatter();
    const locale = getLocale();

    // svelte-ignore state_referenced_locally
    let groupId = $state(data.groups.find(({ id }) => id === data.defaultGroupId)?.id ?? data.groups[0]?.id ?? "");
    let selected: string[] = $state([]);
    let budget: number | null = $state(null);
    let currency = $state(getDefaultCurrency());
    let submitting = $state(false);
    let exclusions: { giverId: string; recipientId: string }[] = $state([]);
    let exclusionGiver = $state("");
    let exclusionRecipient = $state("");

    const members = $derived(data.groups.find(({ id }) => id === groupId)?.members ?? []);
    const allSelected = $derived(members.length > 0 && selected.length === members.length);
    const participants = $derived(members.filter(({ id }) => selected.includes(id)));
    const memberById = $derived(new Map(members.map((member) => [member.id, member])));
    // Exclusions of deselected participants are kept so they return when the participant is selected again
    const activeExclusions = $derived(
        exclusions.filter(({ giverId, recipientId }) => selected.includes(giverId) && selected.includes(recipientId))
    );
    const canAddExclusion = $derived(
        exclusionGiver !== "" &&
            exclusionRecipient !== "" &&
            exclusionGiver !== exclusionRecipient &&
            !exclusions.some(
                ({ giverId, recipientId }) => giverId === exclusionGiver && recipientId === exclusionRecipient
            )
    );

    const onGroupChange = () => {
        selected = [];
        exclusions = [];
        exclusionGiver = "";
        exclusionRecipient = "";
    };

    const addExclusion = () => {
        if (!canAddExclusion) return;
        exclusions = [...exclusions, { giverId: exclusionGiver, recipientId: exclusionRecipient }];
        exclusionRecipient = "";
    };

    const removeExclusion = (giverId: string, recipientId: string) => {
        exclusions = exclusions.filter((e) => e.giverId !== giverId || e.recipientId !== recipientId);
    };

    const toggleAll = () => {
        selected = allSelected ? [] : members.map(({ id }) => id);
    };
</script>

<div class="flex flex-col gap-6">
    <section class="card preset-filled-surface-100-900 border-surface-200-800 flex flex-col gap-4 border p-4">
        <h2 class="h3">{$t("secret-santa.new-draw")}</h2>

        {#if data.groups.length === 0}
            <p>{$t("secret-santa.no-eligible-groups")}</p>
        {:else}
            <form
                class="flex flex-col gap-4"
                action="?/create"
                method="POST"
                use:enhance={() => {
                    submitting = true;
                    return async ({ result, update }) => {
                        submitting = false;
                        if (result.type === "error") {
                            toaster.error({ description: result.error?.message ?? $t("general.oops") });
                        }
                        await update({ reset: false });
                    };
                }}
            >
                <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <label class="label">
                        <span>{$t("secret-santa.draw-name")}</span>
                        <input
                            name="name"
                            class="input"
                            autocomplete="off"
                            maxlength="200"
                            placeholder={$t("secret-santa.draw-name-placeholder")}
                            required
                            type="text"
                        />
                    </label>

                    <label class="label">
                        <span>{$t("general.group")}</span>
                        <select name="groupId" class="select" onchange={onGroupChange} bind:value={groupId}>
                            {#each data.groups as group (group.id)}
                                <option value={group.id}>{group.name}</option>
                            {/each}
                        </select>
                    </label>

                    <label class="label">
                        <span>{$t("secret-santa.exchange-date")}</span>
                        <input name="exchangeDate" class="input" type="date" />
                    </label>

                    <label class="label" for="budget">
                        <span>{$t("secret-santa.budget")}</span>
                        <CurrencyInput id="budget" name="budget" bind:currency bind:value={budget} />
                    </label>
                </div>

                <fieldset class="flex flex-col gap-2">
                    <legend class="label pb-2">
                        <span>
                            {$t("secret-santa.participants")}
                            ({$t("secret-santa.selected-count", { values: { count: selected.length } })})
                        </span>
                    </legend>
                    {#if members.length > 0}
                        <label class="checkbox-label">
                            <input class="checkbox" checked={allSelected} onchange={toggleAll} type="checkbox" />
                            <span class="font-bold">{$t("secret-santa.select-all")}</span>
                        </label>
                    {/if}
                    <div class="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {#each members as member (member.id)}
                            <label class="checkbox-label">
                                <input
                                    name="participants"
                                    class="checkbox"
                                    type="checkbox"
                                    value={member.id}
                                    bind:group={selected}
                                />
                                <span>
                                    {member.name}
                                    <span class="subtext">@{member.username}</span>
                                </span>
                            </label>
                        {/each}
                    </div>
                    <span class="subtext">
                        {$t("secret-santa.min-participants", { values: { min: data.minParticipants } })}
                    </span>
                </fieldset>

                <label class="label">
                    <span>{$t("secret-santa.avoid-previous-draws")}</span>
                    <input
                        name="avoidPreviousDraws"
                        class="input w-32"
                        max={MAX_AVOID_PREVIOUS_DRAWS}
                        min="0"
                        type="number"
                        value="1"
                    />
                    <span class="subtext">{$t("secret-santa.avoid-previous-draws-description")}</span>
                </label>

                <fieldset class="flex flex-col gap-2">
                    <legend class="label pb-2">
                        <span>{$t("secret-santa.exclusions")}</span>
                    </legend>
                    <span class="subtext">{$t("secret-santa.exclusions-description")}</span>
                    <div class="flex flex-wrap items-end gap-2">
                        <label class="label w-auto grow sm:grow-0">
                            <span>{$t("secret-santa.exclusion-giver")}</span>
                            <select class="select" disabled={participants.length < 2} bind:value={exclusionGiver}>
                                <option value="">—</option>
                                {#each participants as participant (participant.id)}
                                    <option value={participant.id}>{participant.name}</option>
                                {/each}
                            </select>
                        </label>
                        <iconify-icon class="mb-3 hidden sm:block" icon="ion:arrow-forward"></iconify-icon>
                        <label class="label w-auto grow sm:grow-0">
                            <span>{$t("secret-santa.exclusion-recipient")}</span>
                            <select class="select" disabled={participants.length < 2} bind:value={exclusionRecipient}>
                                <option value="">—</option>
                                {#each participants as participant (participant.id)}
                                    {#if participant.id !== exclusionGiver}
                                        <option value={participant.id}>{participant.name}</option>
                                    {/if}
                                {/each}
                            </select>
                        </label>
                        <button
                            class="preset-tonal-primary btn"
                            disabled={!canAddExclusion}
                            onclick={addExclusion}
                            type="button"
                        >
                            <iconify-icon icon="ion:add"></iconify-icon>
                            <span>{$t("secret-santa.add-exclusion")}</span>
                        </button>
                    </div>
                    {#if activeExclusions.length > 0}
                        <ul class="flex flex-col gap-1">
                            {#each activeExclusions as { giverId, recipientId } (`${giverId}:${recipientId}`)}
                                <li class="flex items-center gap-2">
                                    <input name="exclusions" type="hidden" value={`${giverId}:${recipientId}`} />
                                    <span>{memberById.get(giverId)?.name}</span>
                                    <iconify-icon icon="ion:arrow-forward"></iconify-icon>
                                    <span>{memberById.get(recipientId)?.name}</span>
                                    <button
                                        class="btn-icon btn-icon-sm preset-tonal-error"
                                        aria-label={$t("secret-santa.remove-exclusion")}
                                        onclick={() => removeExclusion(giverId, recipientId)}
                                        type="button"
                                    >
                                        <iconify-icon icon="ion:close"></iconify-icon>
                                    </button>
                                </li>
                            {/each}
                        </ul>
                    {/if}
                </fieldset>

                {#if form?.error}
                    <span class="text-error-500">{form.error}</span>
                {/if}

                <div class="flex justify-end">
                    <button
                        class="preset-filled-primary-500 btn"
                        disabled={submitting || selected.length < data.minParticipants}
                        type="submit"
                    >
                        {#if submitting}
                            <span class="loading loading-spinner loading-xs"></span>
                        {/if}
                        <iconify-icon icon="ion:shuffle"></iconify-icon>
                        <span>{$t("secret-santa.create-draw")}</span>
                    </button>
                </div>
            </form>
        {/if}
    </section>

    <section class="flex flex-col gap-2">
        <h2 class="h3">{$t("secret-santa.draws")}</h2>
        {#if data.draws.length === 0}
            <p>{$t("secret-santa.no-draws")}</p>
        {:else}
            <div class="table-wrap preset-outlined-surface-200-800 rounded-container">
                <table class="table-hover table table-auto">
                    <thead>
                        <tr>
                            <th>{$t("auth.name")}</th>
                            <th>{$t("general.group")}</th>
                            <th>{$t("secret-santa.exchange-date")}</th>
                            <th>{$t("secret-santa.opened")}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {#each data.draws as draw (draw.id)}
                            <tr class="cursor-pointer" onclick={() => goto(`/admin/secret-santa/${draw.id}`)}>
                                <td>
                                    <a class="anchor" href={`/admin/secret-santa/${draw.id}`}>{draw.name}</a>
                                </td>
                                <td>{draw.group.name}</td>
                                <td>{draw.exchangeDate ? formatExchangeDate(draw.exchangeDate, locale) : "—"}</td>
                                <td>
                                    {$t("secret-santa.opened-count", {
                                        values: { opened: draw.openedCount, total: draw.participantCount }
                                    })}
                                </td>
                            </tr>
                        {/each}
                    </tbody>
                </table>
            </div>
        {/if}
    </section>
</div>
