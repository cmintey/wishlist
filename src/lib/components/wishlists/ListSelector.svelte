<script lang="ts">
    import { page } from "$app/state";
    import type { Group, List, User } from "$lib/generated/prisma/client";
    import { getFormatter } from "$lib/i18n";
    import ItemTypeahead from "./ItemTypeahead.svelte";

    interface ListPermissions {
        canAdd: boolean;
        canDelete: boolean;
        canReorder: boolean;
    }

    interface ListProps extends Pick<List, "id" | "name" | "public"> {
        owner: Pick<User, "name">;
        group: Pick<Group, "name">;
        permissions: ListPermissions;
    }

    interface ExistingListProps extends Pick<List, "id"> {
        canModify: boolean;
    }

    interface Props {
        item: {
            id?: number;
            createdById?: string | undefined;
            lists?: ExistingListProps[];
            userId?: string;
        };
        currentList: string | undefined;
        userId: string;
        lists?: {
            usersLists: ListProps[];
            managedLists: ListProps[];
        };
    }

    let { item, currentList, userId, lists }: Props = $props();
    const t = getFormatter();

    const listsHavingItem = $derived.by(() => {
        return item.lists
            ? item.lists.reduce(
                  (accum, list) => {
                      accum[list.id] = list.canModify;
                      return accum;
                  },
                  {} as Record<string, boolean>
              )
            : { [currentList || ""]: true };
    });

    const sortedLists = $derived.by(() => {
        function nameAndSortLists(lists: ListProps[] | undefined) {
            if (!lists) return [];
            return lists
                .map((l) => ({
                    ...l,
                    name: l.name || $t("wishes.wishes-for", { values: { listOwner: l.owner.name } })
                }))
                .toSorted((a, b) =>
                    listsHavingItem[a.id] !== undefined
                        ? -Infinity
                        : listsHavingItem[b.id] !== undefined
                          ? Infinity
                          : a.name?.localeCompare(b.name)
                );
        }
        return {
            usersLists: nameAndSortLists(lists?.usersLists),
            managedLists: nameAndSortLists(lists?.managedLists)
        };
    });

    let form = $derived(page.form);
    let isItemNewOrOwnedByUser = $derived(!item.createdById || item.createdById === userId || item.userId === userId);

    let showCount = $state(3);
    let totalCount = $derived(sortedLists.managedLists.length + sortedLists.usersLists.length);
    let remainingCount = $derived(totalCount - showCount);

    $inspect(listsHavingItem);

    const isItemAlreadyOnList = (listId: string) => {
        return listsHavingItem[listId] !== undefined;
    };

    const getOptions = (listId: string) => {
        const isExistingOnList = item.id && isItemAlreadyOnList(listId);
        return Object.entries({
            ...(isExistingOnList ? { none: $t("wishes.order-option-no-change") } : {}),
            top: $t("wishes.order-option-top"),
            bottom: $t("wishes.order-option-bottom"),
            before: $t("wishes.order-option-before-item")
        });
    };

    const getDefaultOption = (listId: string) => {
        const isExistingOnList = item.id && isItemAlreadyOnList(listId);
        return isExistingOnList ? "none" : "top";
    };

    const getLabel = (listId: string) => {
        const isExistingOnList = item.id && isItemAlreadyOnList(listId);
        return isExistingOnList ? $t("wishes.move-to") : $t("wishes.add-to");
    };

    const showMore = () => {
        showCount += 3;
    };

    const selectAll = () => {
        document.getElementsByName("lists").forEach((el) => ((el as HTMLInputElement).checked = true));
    };

    $inspect(form?.errors);
</script>

{#snippet displayList(list: ListProps, i: number)}
    {let name = "lists." + i}
    {let isItemExistingOnList = isItemAlreadyOnList(list.id)}
    {let checked = $state(isItemExistingOnList)}
    <div
        class="card preset-filled-surface-100-900 inset-ring-surface-200-800 grid grid-cols-[auto_1fr] gap-2 p-2 inset-ring"
    >
        <input
            id={list.id}
            name="{name}.id"
            class={["checkbox mt-0.5"]}
            disabled={isItemExistingOnList && !list.permissions.canDelete && false}
            type="checkbox"
            value={list.id}
            bind:checked
        />

        <div>
            <label class="flex flex-row items-baseline gap-2" for={list.id}>
                <span>
                    {list.name}
                </span>
                <span class="text-subtle text-xs">{list.group.name}</span>
            </label>
            {#if checked && list.permissions.canReorder}
                {let option = $state(getDefaultOption(list.id))}

                <div class="flex flex-col gap-2 md:flex-row">
                    <label class="label w-full md:w-fit">
                        <span class="text-sm">{getLabel(list.id)}</span>
                        <select name="{name}.addTo" class="select" bind:value={option}>
                            {#each getOptions(list.id) as [value, displayText]}
                                <option {value}>{displayText}</option>
                            {/each}
                        </select>
                    </label>

                    {#if option === "before"}
                        <label class="label w-full">
                            <span class="text-sm">{$t("wishes.choose-item")}</span>
                            <ItemTypeahead name="{name}.item" listId={list.id} />
                        </label>
                    {/if}
                </div>
            {/if}
            {#if form?.errors?.list?.[list.id]}
                <p class="text-invalid">{form.errors.list[list.id]}</p>
            {/if}
        </div>
    </div>
{/snippet}

<fieldset class="col-span-full flex flex-col space-y-2" aria-labelledby="lists-label">
    <div class="flex items-end justify-between">
        <legend id="lists-label">{$t("wishes.lists")}</legend>
        <span class="subtext">Showing {showCount > totalCount ? totalCount : showCount}/{totalCount}</span>
        {#if isItemNewOrOwnedByUser}
            <button class="preset-tonal-primary border-primary-500 btn btn-sm border" onclick={selectAll} type="button">
                {$t("general.select-all")}
            </button>
        {/if}
    </div>

    {#if !isItemNewOrOwnedByUser}
        <p class="text-warning-800-200 text-sm">{$t("wishes.cannot-update-lists-of-item")}</p>
    {/if}

    <div
        class={[
            "border-surface-300-700 rounded-container flex flex-col space-y-2 border p-2",
            form?.errors?.lists && "input-invalid",
            !isItemNewOrOwnedByUser && "disabled"
        ]}
    >
        {#each sortedLists.usersLists as list, i (list.id)}
            {#if i < showCount}
                {@render displayList(list, i)}
            {/if}
        {/each}

        {#each sortedLists.managedLists as list, i (list.id)}
            {#if sortedLists.usersLists.length + i < showCount}
                {#if i === 0}
                    <span class="text-subtle">Managed lists</span>
                {/if}
                {@render displayList(list, sortedLists.usersLists.length + i)}
            {/if}
        {/each}

        {#if remainingCount > 0}
            <button onclick={showMore} type="button">{$t("general.show-more")}</button>
        {/if}
    </div>

    {#if form?.errors?.lists}
        <p class="text-invalid">{form.errors.lists[0]}</p>
    {/if}
</fieldset>
