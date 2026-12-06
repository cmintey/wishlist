<script lang="ts">
    import { sanitize } from "isomorphic-dompurify";

    const { html: dirtyContent } = $props();

    const cleanContent = $derived(sanitize(dirtyContent, { USE_PROFILES: { html: true } }));
</script>

{@html cleanContent}
