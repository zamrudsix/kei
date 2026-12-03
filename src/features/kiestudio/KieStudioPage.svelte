<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import './kie.css';
  import { kieStudio as kie } from './kieStudio.svelte';
  import { TASK_COST } from './kieApi';
  import KieIcon from './KieIcon.svelte';
  import KieComposer from './KieComposer.svelte';
  import KieLibrary from './KieLibrary.svelte';
  import KieDetail from './KieDetail.svelte';
  import KiePlayer from './KiePlayer.svelte';
  import KieKeysModal from './KieKeysModal.svelte';

  const nf = new Intl.NumberFormat('id-ID');

  onMount(() => kie.start());

  // Pemutar Kie Studio berhenti saat pindah menu; task generate tetap jalan di latar belakang.
  onDestroy(() => kie.stop());
</script>

<div class="ks ks-root" class:is-playing={kie.isPlaying}>
  <div class="topbar">
    <div class="brandmini">
      <span class="mark"><KieIcon name="logo" /></span>
      <div>
        <b>Kie <i>Studio</i></b>
        <small>AI Music · Kie.ai</small>
      </div>
    </div>

    <button class="credit-card" onclick={() => (kie.keysOpen = true)} title="Kelola API key & kredit">
      <span class="credit-ic">
        <KieIcon name="coin" size="sm" />
        <i class={`dot ${!kie.keys.length ? '' : kie.anyCreditKnown ? 'ok' : kie.allCreditsFailed ? 'err' : ''}`}></i>
      </span>
      <span class="credit-lines">
        <b>
          {#if !kie.keys.length}Belum ada API key
          {:else if kie.anyCreditKnown}{nf.format(kie.totalCredits)} kredit
          {:else}menyinkronkan…{/if}
        </b>
        <small>
          {#if !kie.keys.length}Klik untuk menambahkan
          {:else}{kie.keys.length} kunci · {Math.floor(kie.totalCredits / TASK_COST)}× task{/if}
        </small>
      </span>
    </button>
  </div>

  <div class="panes">
    <KieComposer />
    <KieLibrary />
    <KieDetail />
  </div>

  <KiePlayer />

  {#if kie.toastMsg}
    <div class="toast" role="status"><KieIcon name="check" size="xs" /><span>{kie.toastMsg}</span></div>
  {/if}

  <KieKeysModal />
</div>
