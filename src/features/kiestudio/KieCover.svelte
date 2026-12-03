<script lang="ts">
  import { kieStudio as kie, type KieTrack } from './kieStudio.svelte';
  import { coverStyle } from './kieApi';
  import KieIcon from './KieIcon.svelte';

  interface Props {
    track: KieTrack;
    class?: string;
    /** tampilkan equalizer saat lagu ini sedang diputar */
    eq?: boolean;
  }

  let { track, class: extra = '', eq = true }: Props = $props();

  const now = $derived(eq && kie.playingId === track.id && kie.isPlaying);
</script>

<div class={`cover ${extra}`.trim()} style={track.image ? undefined : coverStyle(track.title || track.id)}>
  {#if track.image}
    <img src={track.image} alt="" referrerpolicy="no-referrer" loading="lazy" />
  {:else}
    <KieIcon name="note" />
  {/if}
  {#if track.ver}<span class="ver">{track.ver}</span>{/if}
  {#if now}<span class="eq"><i></i><i></i><i></i><i></i></span>{/if}
</div>
