<script lang="ts">
  import { kieStudio as kie } from './kieStudio.svelte';
  import { MODEL_SHORT, fmtTime } from './kieApi';
  import KieIcon from './KieIcon.svelte';
  import KieCover from './KieCover.svelte';

  const t = $derived(kie.playing);
  const pct = $derived(kie.durTime ? Math.min(100, (kie.curTime / kie.durTime) * 100) : 0);

  let seeking = $state(false);
  let seekVal = $state(0);
  const shown = $derived(seeking ? seekVal / 10 : pct);
</script>

{#if t}
  <footer class="player">
    <div class="p-info">
      <KieCover track={t} class="p-cover" eq={false} />
      <div class="p-text">
        <b>{t.title}</b>
        <small>{MODEL_SHORT[t.model] || t.model} · {t.instrumental ? 'Instrumental' : 'Vokal'}</small>
      </div>
    </div>

    <div class="p-center">
      <div class="p-btns">
        <button class="p-btn" onclick={() => kie.step(-1)} title="Sebelumnya"><KieIcon name="prev" /></button>
        <button class="p-btn main" onclick={() => kie.toggle()} title={kie.isPlaying ? 'Jeda' : 'Putar'}>
          <KieIcon name={kie.isPlaying ? 'pause' : 'play'} />
        </button>
        <button class="p-btn" onclick={() => kie.step(1)} title="Berikutnya"><KieIcon name="next" /></button>
      </div>
      <div class="p-seek">
        <span>{fmtTime(seeking ? (seekVal / 1000) * kie.durTime : kie.curTime)}</span>
        <input
          type="range"
          class="seek"
          min="0"
          max="1000"
          value={shown * 10}
          style:--p="{shown}%"
          oninput={(e) => {
            seeking = true;
            seekVal = Number(e.currentTarget.value);
          }}
          onchange={(e) => {
            kie.seek(Number(e.currentTarget.value) / 1000);
            seeking = false;
          }}
        />
        <span>{fmtTime(kie.durTime)}</span>
      </div>
    </div>

    <div class="p-right">
      <KieIcon name="volume" size="sm" />
      <input
        type="range"
        class="seek vol"
        min="0"
        max="100"
        value={kie.volume * 100}
        style:--p="{kie.volume * 100}%"
        oninput={(e) => kie.setVolume(Number(e.currentTarget.value) / 100)}
      />
      <button class="small-btn" onclick={() => kie.downloadTrack(t)} title="Unduh"><KieIcon name="download" size="xs" /></button>
      <button class="small-btn" onclick={() => kie.stop()} title="Tutup pemutar"><KieIcon name="close" size="xs" /></button>
    </div>
  </footer>
{/if}
