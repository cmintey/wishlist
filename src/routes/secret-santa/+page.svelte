<script lang="ts">
    import SecretSantaCard from "$lib/components/secret-santa/SecretSantaCard.svelte";
    import { getFormatter } from "$lib/i18n";
    import type { PageProps } from "./$types";

    const { data }: PageProps = $props();
    const t = getFormatter();
</script>

<svelte:head>
    <title>{$t("secret-santa.secret-santa")}</title>
</svelte:head>

<div class="flex flex-col gap-4">
    {#each data.participations as participation (participation.draw.id)}
        <SecretSantaCard {participation} />
    {:else}
        <p>{$t("secret-santa.no-participations")}</p>
    {/each}
</div>
