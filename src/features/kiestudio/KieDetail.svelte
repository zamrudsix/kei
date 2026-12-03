<script lang="ts">
  import { kieStudio as kie } from './kieStudio.svelte';
  import { MODEL_SHORT, fmtTime } from './kieApi';
  import KieIcon from './KieIcon.svelte';
  import KieCover from './KieCover.svelte';

  const t = $derived(kie.selected);
  const ok = $derived(!!t && kie.isReady(t));
  const now = $derived(!!t && kie.playingId === t.id && kie.isPlaying);
  const inPl = $derived(!!t && ok && kie.isInPlaylist(t));
  const busy = $derived(!!t && kie.busyIds.includes(t.id));

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text || '');
      kie.toast('Tersalin');
    } catch {
      kie.toast('Tidak bisa menyalin ke clipboard');
    }
  }
</script>

<section class="pane detail" class:open={kie.detailOpen}>
  <button class="detail-close" aria-label="Tutup detail" onclick={() => (kie.detailOpen = false)}><KieIcon name="close" size="sm" /></button>

  {#if !t}
    <div class="empty">
      <div class="empty-ic"><KieIcon name="note" size="lg" /></div>
      <b>Pilih sebuah lagu</b>
      <p>Detail style dan lirik akan tampil di sini.</p>
    </div>
  {:else}
    <div class="detail-body">
      <div class="d-head">
        <KieCover track={t} />
        <div style="min-width:0">
          <div class="d-title">{t.title}</div>
          <div class="d-meta">
            {#if t.status === 'success'}
              <span class="badge ok"><KieIcon name="check" size="xs" />Success</span>
            {:else if t.status === 'fail'}
              <span class="badge fail">Gagal</span>
            {:else}
              <span class="badge wait"><span class="spinner"></span>{t.stateText || 'Proses'}</span>
            {/if}
            {#if t.kind === 'cover'}<span class="badge cov">Cover</span>{/if}
            <span class="badge">{t.instrumental ? 'Instrumental' : 'Vokal'}</span>
            <span class="badge">{MODEL_SHORT[t.model] || t.model}</span>
            <button class="like" class:on={t.liked} style="position:static;width:auto;height:auto;padding:2px 6px" onclick={() => kie.toggleLike(t)} title="Sukai">
              <KieIcon name="heart" size="sm" />
            </button>
          </div>
        </div>
      </div>

      {#if t.status === 'fail'}
        <div class="error" role="alert"><div class="err-line"><KieIcon name="alert" size="sm" /><span>{t.error || 'Gagal'}</span></div></div>
      {/if}

      <div class="d-actions">
        <button class="play" disabled={!ok} onclick={() => kie.play(t.id)}>
          <KieIcon name={now ? 'pause' : 'play'} size="sm" />{now ? 'Jeda' : 'Putar'}
        </button>
        <button disabled={!ok} onclick={() => kie.downloadTrack(t)}><KieIcon name="download" size="sm" />Unduh</button>
        <button class="pl" disabled={!ok || inPl || busy} onclick={() => kie.addToPlaylist([t.id])}>
          {#if busy}<span class="spinner"></span>Mengunduh…{:else}<KieIcon name="library" size="sm" />{inPl ? 'Di Playlist' : 'Ke Playlist'}{/if}
        </button>
        <button onclick={() => kie.loadIntoForm(t)}><KieIcon name="repeat" size="sm" />Ulang</button>
      </div>

      <div class="d-sec">
        <div class="d-sec-head">
          <span><KieIcon name="palette" size="xs" />Style</span>
          <button class="small-btn" onclick={() => copy(t.style)}><KieIcon name="copy" size="xs" /><span>Salin</span></button>
        </div>
        <div class="d-text style-text">{t.style || '—'}</div>
      </div>

      {#if !t.instrumental}
        <div class="d-sec">
          <div class="d-sec-head">
            <span><KieIcon name="text" size="xs" />Lirik</span>
            <button class="small-btn" onclick={() => copy(t.lyrics)}><KieIcon name="copy" size="xs" /><span>Salin</span></button>
          </div>
          <div class="d-text">{t.lyrics || '—'}</div>
        </div>
      {/if}

      <div class="d-sec">
        <div class="d-sec-head"><span><KieIcon name="info" size="xs" />Info</span></div>
        <div class="d-kv">
          <span>Dibuat</span><b>{new Date(t.createdAt).toLocaleString('id-ID')}</b>
          <span>Versi</span><b>{t.ver ? `Versi ${t.ver}` : '—'}</b>
          <span>Durasi</span><b>{t.duration ? fmtTime(t.duration) : '—'}</b>
          <span>API key</span><b>{t.keyNo ? '#' + t.keyNo : '—'}</b>
          <span>Kredit task</span><b>{t.spent != null ? t.spent.toLocaleString('id-ID') : '—'}</b>
          <span>Task ID</span><code>{t.taskId || '—'}</code>
        </div>
        {#if ok}
          <div class="hint">File di server Kie hanya disimpan 14 hari. Masukkan ke Playlist proyek agar tersimpan di proyek.</div>
        {/if}
      </div>
    </div>
  {/if}
</section>
