<script lang="ts">
  import { untrack } from 'svelte';
  import { kieStudio as kie, keyHint, openExternal } from './kieStudio.svelte';
  import { TASK_COST } from './kieApi';
  import KieIcon from './KieIcon.svelte';

  let newKey = $state('');
  let msg = $state('');
  let msgErr = $state(false);
  let adding = $state(false);
  let inputEl = $state<HTMLInputElement | null>(null);

  const nf = new Intl.NumberFormat('id-ID');

  $effect(() => {
    if (kie.keysOpen) {
      // hanya bergantung pada keysOpen; isi blok ini tidak boleh ikut dilacak
      untrack(() => {
        msg = '';
        newKey = '';
        void kie.refreshCredits();
        queueMicrotask(() => inputEl?.focus());
      });
    }
  });

  function close() {
    kie.keysOpen = false;
  }

  async function add() {
    if (adding) return;
    adding = true;
    try {
      msg = await kie.addKey(newKey);
      msgErr = false;
      newKey = '';
    } catch (e: any) {
      msg = e?.message || String(e);
      msgErr = true;
    } finally {
      adding = false;
    }
  }

  function del(id: string) {
    if (confirm(`Hapus API #${kie.keyNo(id)} dari komputer ini?`)) kie.removeKey(id);
  }

  function onKey(e: KeyboardEvent) {
    if (kie.keysOpen && e.key === 'Escape') close();
  }
</script>

<svelte:window onkeydown={onKey} />

{#if kie.keysOpen}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="modal" onclick={(e) => e.target === e.currentTarget && close()}>
    <div class="modal-card" role="dialog" aria-modal="true" aria-label="Kelola API key Kie.ai">
      <div class="modal-head">
        <div>
          <div class="eyebrow gold">Kie.ai</div>
          <b>Kelola API key &amp; kredit</b>
        </div>
        <button class="icon-btn" onclick={close} aria-label="Tutup"><KieIcon name="close" size="sm" /></button>
      </div>

      <div class="sync-bar">
        <div>
          <small>Total kredit semua key</small>
          <b>{kie.keys.length ? `${nf.format(kie.totalCredits)} kredit` : '—'}</b>
        </div>
        <span class="sync-stamp">
          {#if kie.anyCreditLoading}<span class="spinner"></span> menyinkronkan…
          {:else if kie.lastSync}Tersinkron · {new Date(kie.lastSync).toLocaleTimeString('id-ID')}{/if}
        </span>
      </div>

      <div class="key-list">
        {#each kie.keys as k, i (k.id)}
          {@const v = kie.creditOf(k.id)}
          {@const c = kie.credits[k.id]}
          {@const active = k.id === kie.activeKeyId}
          <div class="key-row" class:active>
            <div class="key-no">#{i + 1}</div>
            <div class="key-info">
              <b>API #{i + 1} {#if active}<span class="badge wait">Utama</span>{/if}</b>
              <code>{keyHint(k.key)}</code>
            </div>
            <div class="key-credit" class:err={v === null && !!c?.error} title={c?.error || ''}>
              {#if v !== null}
                {nf.format(v)} <small>kredit · {Math.floor(v / TASK_COST)}× task</small>
              {:else if c?.error}
                Gagal cek
              {:else}
                <span class="spinner"></span>
              {/if}
            </div>
            <div class="key-actions">
              {#if !active}<button class="small-btn" onclick={() => kie.activateKey(k.id)}>Jadikan utama</button>{/if}
              <button class="small-btn danger" onclick={() => del(k.id)} title="Hapus key"><KieIcon name="trash" size="xs" /></button>
            </div>
          </div>
        {:else}
          <div class="hint" style="margin:0">Belum ada key. Tambahkan API key Kie.ai di bawah.</div>
        {/each}
      </div>

      <label for="ks-newkey" class="modal-label"><KieIcon name="key" size="xs" />Tambah API key</label>
      <div class="add-row">
        <input
          id="ks-newkey"
          type="password"
          spellcheck="false"
          autocomplete="off"
          placeholder="Tempel API key Kie.ai"
          bind:this={inputEl}
          bind:value={newKey}
          onkeydown={(e) => e.key === 'Enter' && add()}
        />
        <button class="primary-btn" onclick={add} disabled={adding}>{adding ? '…' : 'Simpan'}</button>
      </div>
      <div class="settings-message" class:err={msgErr}>{msg}</div>

      <div class="hint">
        Kie.ai menagih {TASK_COST} kredit per task (1 task = 2 versi lagu). Dengan beberapa key, key utama dipakai dulu lalu key lain bila saldonya kurang.
        Dapatkan key di
        <button class="small-btn gold" onclick={() => openExternal('https://kie.ai/api-key')}>kie.ai/api-key</button>
      </div>
      <div class="hint">API key disimpan di penyimpanan lokal aplikasi ini (tidak dikirim ke mana pun selain api.kie.ai).</div>
    </div>
  </div>
{/if}
