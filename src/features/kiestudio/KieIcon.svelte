<script lang="ts">
  import { KIE_ICONS } from './kieIcons';

  interface Props {
    name: string;
    /** '' | 'xs' | 'sm' | 'lg' — ukuran dari kie.css */
    size?: '' | 'xs' | 'sm' | 'lg';
    class?: string;
  }

  let { name, size = '', class: extra = '' }: Props = $props();

  // Markup berasal dari tabel ikon statis di kieIcons.ts (bukan input pengguna).
  const markup = $derived(KIE_ICONS[name] ?? '');
</script>

<svg class={`ic ${size} ${extra}`.trim()} viewBox="0 0 24 24" aria-hidden="true">{@html markup}</svg>
