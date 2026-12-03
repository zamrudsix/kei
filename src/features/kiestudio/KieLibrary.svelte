<script lang="ts">
  import { kieStudio as kie, type KieTrack } from './kieStudio.svelte';
  import { MODEL_SHORT, ago, fmtTime } from './kieApi';
  import KieIcon from './KieIcon.svelte';
  import KieCover from './KieCover.svelte';

  const items = $derived(kie.visible());
  const selectable = $derived(kie.selectableIds);
  const checkedCount = $derived(kie.checked.filter((id) => selectable.includes(id)).length);
  const allChecked = $derived(selectable.length > 0 && checkedCount === selectable.length);
  const adding = $derived(kie.busyIds.length > 0);

  let confirmClear = $state(false);
  let clearTimer: ReturnType<typeof setTimeout> | null = null;

  function clearAll() {
    if (!kie.library.length) return;
    if (!confirmClear) {
      confirmClear = true;
      if (clearTimer) clearTimeout(clearTimer);
      clearTimer = setTimeout(() => (confirmClear = false), 4000);
      return;
    }
    confirmClear = false;
    kie.clearAll();
  }

  function toggleAll() {
    kie.checked = allChecked ? [] : [...selectable];
  }

  function stop(e: Event, fn: () => void) {
    e.stopPropagation();
    fn();
  }

  function onKey(e: KeyboardEvent, t: KieTrack) {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      kie.select(t.id);
    }
  }
</script>

<section class="pane library">
  <div class="pane-head">
    <div class="head-title">
      <span class="head-ic"><KieIcon name="library" /></span>
      <div>
        <div class="eyebrow">Kie Studio</div>
        <h1>Library</h1>
      </div>
    </div>
    <button class="small-btn danger" onclick={clearAll} disabled={!kie.library.length}>
      <KieIcon name="trash" size="xs" /><span>{confirmClear ? 'Yakin? Klik lagi' : 'Hapus semua'}</span>
    </button>
  </div>

  <div class="lib-tools">
    <div class="search">
      <KieIcon name="search" size="sm" />
      <input type="text" spellcheck="false" placeholder="Cari judul atau style…" bind:value={kie.query} />
      <span class="count-badge">{kie.library.length}</span>
    </div>
    <div class="segmented filters">
      <button class:selected={kie.filter === 'all'} onclick={() => (kie.filter = 'all')}><KieIcon name="library" size="xs" />Semua</button>
      <button class:selected={kie.filter === 'liked'} onclick={() => (kie.filter = 'liked')}><KieIcon name="heart" size="xs" />Disukai</button>
    </div>
  </div>

  <div class="pane-scroll lib-scroll">
    {#each items as t (t.id)}
      {@const ok = kie.isReady(t)}
      {@const now = kie.playingId === t.id && kie.isPlaying}
      {@const inPl = ok && kie.isInPlaylist(t)}
      {@const busy = kie.busyIds.includes(t.id)}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <article
        class="item"
        class:selected={t.id === kie.selectedId}
        class:playing={t.id === kie.playingId}
        role="button"
        tabindex="0"
        onclick={() => kie.select(t.id)}
        onkeydown={(e) => onKey(e, t)}
      >
        {#if ok}
          <input
            type="checkbox"
            class="item-check"
            disabled={inPl}
            checked={kie.checked.includes(t.id)}
            onclick={(e) => e.stopPropagation()}
            onchange={() => kie.toggleChecked(t.id)}
            title={inPl ? 'Sudah ada di Playlist proyek' : 'Pilih untuk dimasukkan ke Playlist proyek'}
          />
        {/if}
        <KieCover track={t} />
        <div class="item-body">
          <div class="item-title" title={t.title}>{t.title}</div>
          <div class="item-sub">
            {ago(t.createdAt)}{t.duration ? ' · ' + fmtTime(t.duration) : ''}{t.keyNo ? ' · API #' + t.keyNo : ''}
          </div>
          <div class="badges">
            {#if t.status === 'success'}
              <span class="badge ok"><KieIcon name="check" size="xs" />Success</span>
            {:else if t.status === 'fail'}
              <span class="badge fail">Gagal</span>
            {:else}
              <span class="badge wait"><span class="spinner"></span>{t.stateText || 'Proses'}</span>
            {/if}
            {#if t.kind === 'cover'}<span class="badge cov" title={t.source ? `Sumber: ${t.source}` : 'Hasil Unggah Cover'}>Cover</span>{/if}
            <span class="badge">{t.instrumental ? 'Instrumental' : 'Vokal'}</span>
            <span class="badge">{MODEL_SHORT[t.model] || t.model}</span>
            {#if inPl}<span class="badge inpl"><KieIcon name="check" size="xs" />Di playlist</span>{/if}
            {#if kie.isExpired(t)}<span class="badge fail" title="File di server Kie hanya disimpan 14 hari">Mungkin kedaluwarsa</span>{/if}
          </div>
          {#if t.status === 'fail'}<div class="item-err">{t.error || 'Gagal'}</div>{/if}
          <div class="item-actions">
            <button class="play" disabled={!ok} onclick={(e) => stop(e, () => kie.play(t.id))}>
              <KieIcon name={now ? 'pause' : 'play'} size="xs" /><span>{now ? 'Jeda' : 'Putar'}</span>
            </button>
            <button disabled={!ok} onclick={(e) => stop(e, () => kie.downloadTrack(t))}>
              <KieIcon name="download" size="xs" /><span>Unduh</span>
            </button>
            <button class="pl" disabled={!ok || inPl || busy} onclick={(e) => stop(e, () => kie.addToPlaylist([t.id]))} title="Masukkan ke Playlist proyek (untuk visualizer)">
              {#if busy}<span class="spinner"></span>{:else}<KieIcon name="library" size="xs" />{/if}<span>Playlist</span>
            </button>
            <button class="ico" onclick={(e) => stop(e, () => kie.loadIntoForm(t))} title="Ulang — muat parameter ke Komposer">
              <KieIcon name="repeat" size="xs" />
            </button>
            <button class="ico del" onclick={(e) => stop(e, () => kie.remove(t.id))} title="Hapus">
              <KieIcon name="trash" size="xs" />
            </button>
          </div>
        </div>
        <button
          class="like"
          class:on={t.liked}
          title="Sukai"
          onclick={(e) => stop(e, () => kie.toggleLike(t))}
        >
          <KieIcon name="heart" size="sm" />
        </button>
      </article>
    {:else}
      <div class="empty">
        <div class="empty-ic"><KieIcon name="note" size="lg" /></div>
        <b>{kie.library.length ? 'Tidak ada yang cocok' : 'Library masih kosong'}</b>
        <p>
          {kie.library.length
            ? 'Coba kata kunci atau filter lain.'
            : 'Lagu yang kamu buat tersimpan di sini dan tetap ada saat aplikasi dibuka lagi.'}
        </p>
      </div>
    {/each}
  </div>

  <div class="lib-footer">
    <button class="small-btn" onclick={toggleAll} disabled={selectable.length === 0}>{allChecked ? 'Batal pilih' : 'Pilih semua'}</button>
    <span>{checkedCount ? `${checkedCount} dipilih` : 'Centang lagu untuk dimasukkan ke Playlist proyek'}</span>
    <button class="small-btn gold" disabled={checkedCount === 0 || adding} onclick={() => kie.addToPlaylist([...kie.checked])}>
      {#if adding}<span class="spinner"></span> Memproses…{:else}<KieIcon name="library" size="xs" /> Tambah ke Playlist{/if}
    </button>
  </div>
</section>
