<script lang="ts">
    import { ListAPI } from "$lib/api/lists";
    import type { Item } from "$lib/generated/prisma/client";
    import { getFormatter } from "$lib/i18n";
    import { debounce } from "$lib/util";
    import { Combobox, Portal, useListCollection, type ComboboxRootProps } from "@skeletonlabs/skeleton-svelte";
    import { toaster } from "../toaster";

    type SlimListItem = Pick<Item, "id" | "name"> & { displayOrder: number };

    interface Props {
        listId: string;
        name?: string;
    }

    const { listId, name }: Props = $props();
    const t = getFormatter();

    let selectedItem: string | undefined = $state();

    let listApi = $derived(new ListAPI(listId));

    let loaded = $state(false);
    let items: SlimListItem[] = $state([]);
    const collection = $derived(
        useListCollection({
            items,
            itemToString: (item) => item.displayOrder + ". " + item.name,
            itemToValue: (item) => item.id.toString()
        })
    );

    const onOpenChange: ComboboxRootProps["onOpenChange"] = (event) => {
        if (event.open) {
            doSearch(undefined).then(() => (loaded = true));
        }
    };

    const doSearch = debounce(async (value: string | undefined) => {
        const resp = await listApi.search(value);
        if (resp.ok) {
            items = (await resp.json()) as SlimListItem[];
            return;
        }
        const err = await resp.json();
        toaster.error({ description: err.message || $t("general.oops") });
        items = [];
    });
</script>

<Combobox
    {collection}
    onInputValueChange={(e) => doSearch(e.inputValue)}
    {onOpenChange}
    onSelect={(e) => (selectedItem = e.itemValue)}
    openOnClick
    placeholder={$t("wishes.search-for-an-item")}
    required
>
    <Combobox.Control>
        <Combobox.Input class="input" />
        <input {name} hidden value={selectedItem} />
        <Combobox.Trigger />
    </Combobox.Control>
    <Portal>
        <Combobox.Positioner>
            <Combobox.Content class="max-h-64 overflow-auto">
                {#each items as item (item.id)}
                    <Combobox.Item {item}>
                        <Combobox.ItemText>{item.displayOrder}. {item.name}</Combobox.ItemText>
                        <Combobox.ItemIndicator />
                    </Combobox.Item>
                {:else}
                    {#if !loaded}
                        <span class="loading"></span>
                    {:else}
                        <span>{$t("general.no-results")}</span>
                    {/if}
                {/each}
            </Combobox.Content>
        </Combobox.Positioner>
    </Portal>
</Combobox>
