<script lang="ts">
  import { kieStudio as kie } from './kieStudio.svelte';
  import { KIE_MODELS, TASK_COST, VARIETY_LABELS, fmtTime, type LabKey } from './kieApi';
  import { BOOST, LYRIC_TAGS, NEG_FRESH, PRESETS, PRESET_CATS, ROLL } from './kiePresets';
  import KieIcon from './KieIcon.svelte';
  import { COVER_CUT_SEC, fmtDur } from './coverAudio';
  import { COVER_LANG_LABEL, type CoverLang } from './coverSource.svelte';

  const LYRICS_MAX = 5000;
  const STYLE_MAX = 1000;

  let presetCat = $state('Viral');
  let sending = $state(false);
  let lyricsEl = $state<HTMLTextAreaElement | null>(null);
  let copiedLyrics = $state(false);
  let copiedStyle = $state(false);

  const f = $derived(kie.form);
  const vocal = $derived(f.type === 'vocal');
  const cover = $derived(f.mode === 'cover');
  const src = kie.cover;
  const coverBlocked = $derived(cover && (src.overLimit || src.busy === 'potong'));

  let dragOver = $state(false);
  let fileEl = $state<HTMLInputElement | null>(null);
  const LANGS: CoverLang[] = ['id', 'en', 'auto'];
  function cycleLang() {
    kie.form.lang = LANGS[(LANGS.indexOf(f.lang) + 1) % LANGS.length];
  }
  async function onFiles(files: FileList | null | undefined) {
    const file = files?.[0];
    if (file) await kie.pickCover(file);
  }
  function onDrop(e: DragEvent) {
    e.preventDefault();
    dragOver = false;
    void onFiles(e.dataTransfer?.files);
  }
  function setMode(m: 'new' | 'cover') {
    if (kie.form.mode === m) return;
    kie.form.mode = m;
    kie.clearErrors();
  }
  function pickGender(g: 'm' | 'f') {
    kie.form.gender = f.gender === g ? '' : g; // klik lagi = kembali ke default API
  }
  const nextKey = $derived(kie.nextKey());
  const presetList = $derived(
    PRESETS.map((p, i) => ({ p, i })).filter(({ p }) => presetCat === 'Semua' || p[2] === presetCat)
  );

  const LAB_ROWS: Array<{ key: LabKey; name: string; icon: string; hint: string; min: number; max: number; step: number; def: number; coverOnly?: boolean }> = [
    { key: 'audio_weight', name: 'Kekuatan Audio Sumber', icon: 'wave', hint: 'Tinggi = hasil lebih setia ke melodi & aransemen audio yang diunggah.', min: 0, max: 100, step: 1, def: 65, coverOnly: true },
    { key: 'style_weight', name: 'Kekuatan Style', icon: 'palette', hint: 'Tinggi = patuh ke style yang kamu tulis.', min: 0, max: 100, step: 1, def: 65 },
    { key: 'weirdness_constraint', name: 'Keanehan / Eksperimen', icon: 'flask', hint: 'Tinggi = hasil lebih nyeleneh & tak terduga.', min: 0, max: 100, step: 1, def: 50 },
    { key: 'duration', name: 'Durasi Target', icon: 'clock', hint: '10 dtk – 6 menit. Auto = AI yang menentukan.', min: 10, max: 360, step: 5, def: 180 },
  ];

  const labRows = $derived(LAB_ROWS.filter((r) => !r.coverOnly || cover));

  function labRaw(row: (typeof LAB_ROWS)[number]): number {
    const v = f.lab[row.key];
    if (v == null) return row.def;
    return row.key === 'duration' ? v : Math.round(v * 100);
  }
  function labText(row: (typeof LAB_ROWS)[number]): string {
    const v = f.lab[row.key];
    if (v == null) return 'Auto';
    return row.key === 'duration' ? fmtTime(v) : v.toFixed(2);
  }
  function setLabFromRange(row: (typeof LAB_ROWS)[number], raw: number) {
    kie.setLab(row.key, row.key === 'duration' ? raw : Math.round(raw) / 100);
  }

  // simpan draft otomatis (tertunda supaya tidak menulis tiap ketikan)
  $effect(() => {
    JSON.stringify(kie.form);
    const t = setTimeout(() => kie.saveDraft(), 400);
    return () => clearTimeout(t);
  });

  async function onGenerate() {
    if (sending) return;
    sending = true;
    try {
      const err = await kie.generate();
      if (err) kie.showError(err);
    } finally {
      sending = false;
    }
  }

  function insertTag(tag: string) {
    const ta = lyricsEl;
    const cur = f.lyrics;
    const s = ta?.selectionStart ?? cur.length;
    const e = ta?.selectionEnd ?? s;
    const before = cur.slice(0, s);
    const after = cur.slice(e);
    const gap = !before ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
    const ins = `${gap}${tag}\n`;
    if (cur.length - (e - s) + ins.length > LYRICS_MAX) return kie.toast('Lirik sudah mencapai 5000 karakter');
    kie.form.lyrics = before + ins + after;
    const pos = (before + ins).length;
    queueMicrotask(() => {
      ta?.focus();
      ta?.setSelectionRange(pos, pos);
    });
  }

  function toggleStyle(text: string) {
    const cur = f.style.trim();
    if (cur.includes(text)) {
      kie.form.style = cur.replace(text, '').replace(/^[,\s]+|[,\s]+$/g, '').replace(/,\s*,/g, ',');
    } else {
      const next = cur ? `${cur}, ${text}` : text;
      if (next.length > STYLE_MAX) return kie.toast('Style melebihi 1000 karakter');
      kie.form.style = next;
    }
  }

  const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
  function rollStyle() {
    const i1 = pick(ROLL.inst);
    let i2 = pick(ROLL.inst);
    while (i2 === i1) i2 = pick(ROLL.inst);
    let s = `${pick(ROLL.genre)}, ${pick(ROLL.mood)}, ${i1} and ${i2}, ${pick(ROLL.tempo)} BPM`;
    if (vocal) s += `, ${pick(ROLL.voc)}`;
    kie.form.style = s;
    kie.toast('Ramuan baru diacak');
  }

  function antiCliche() {
    const cur = f.negative.trim();
    if (cur.includes(NEG_FRESH)) return;
    kie.form.negative = cur ? `${cur}, ${NEG_FRESH}` : NEG_FRESH;
    kie.toast('Negative tags anti-klise ditambahkan');
  }

  async function copy(text: string, which: 'lyrics' | 'style') {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      return kie.toast('Tidak bisa menyalin ke clipboard');
    }
    if (which === 'lyrics') {
      copiedLyrics = true;
      setTimeout(() => (copiedLyrics = false), 1200);
    } else {
      copiedStyle = true;
      setTimeout(() => (copiedStyle = false), 1200);
    }
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.ctrlKey && e.key === 'Enter') {
      e.preventDefault();
      void onGenerate();
    }
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<section class="pane composer" onkeydown={onKeydown}>
  <div class="pane-head">
    <div class="head-title">
      <span class="head-ic"><KieIcon name="note" /></span>
      <div>
        <div class="eyebrow">Kie Studio › Komposer</div>
        <h1>Buat Lagu</h1>
      </div>
    </div>
    <button class="pill gold" title="Key yang dipakai untuk generate — klik untuk kelola" onclick={() => (kie.keysOpen = true)}>
      <KieIcon name="key" size="xs" />
      <span>
        {#if !kie.keys.length}
          Belum ada API key
        {:else if nextKey}
          API #{kie.keyNo(nextKey.id)}{#if kie.creditOf(nextKey.id) !== null} · {kie.creditOf(nextKey.id)?.toLocaleString('id-ID')} kredit{/if}
        {:else}
          Kredit tidak cukup
        {/if}
      </span>
    </button>
  </div>

  <div class="pane-scroll">
    <!-- Mode -->
    <div class="group mode-group">
      <div class="field">
        <label for="ks-mode"><KieIcon name="disc" size="xs" />Mode</label>
        <div class="segmented" id="ks-mode">
          <button class:selected={!cover} onclick={() => setMode('new')}><KieIcon name="spark" size="sm" />Buat Baru</button>
          <button class:selected={cover} onclick={() => setMode('cover')}><KieIcon name="upload" size="sm" />Unggah Cover</button>
        </div>
      </div>
    </div>

    <!-- Dasar -->
    <div class="group">
      <div class="row2">
        <div class="field grow">
          <label for="ks-type"><KieIcon name="layers" size="xs" />Jenis</label>
          <div class="segmented" id="ks-type">
            <button class:selected={!vocal} onclick={() => (kie.form.type = 'instrumental')}>
              <KieIcon name="wave" size="sm" />Instrumental
            </button>
            <button class:selected={vocal} onclick={() => (kie.form.type = 'vocal')}>
              <KieIcon name="mic" size="sm" />Vokal
            </button>
          </div>
        </div>
        <div class="field model-field">
          <label for="ks-model"><KieIcon name="zap" size="xs" />Model</label>
          <select id="ks-model" bind:value={kie.form.model}>
            {#each Object.entries(KIE_MODELS) as [id, label]}
              <option value={id}>{label}</option>
            {/each}
          </select>
        </div>
      </div>

      {#if vocal}
        <div class="field">
          <label for="ks-gender"><KieIcon name="user" size="xs" />Gender Vokal</label>
          <div class="gender-row">
            <div class="segmented compact" id="ks-gender">
              <button class:selected={f.gender === 'm'} onclick={() => pickGender('m')}>Pria</button>
              <button class:selected={f.gender === 'f'} onclick={() => pickGender('f')}>Wanita</button>
            </div>
            {#if !f.gender}<small class="muted">Gunakan default API</small>{:else}<small class="muted">Klik lagi untuk kembali ke default API</small>{/if}
          </div>
        </div>
      {/if}

      <div class="field">
        <label for="ks-title"><KieIcon name="type" size="xs" />Judul</label>
        <input id="ks-title" type="text" maxlength="72" spellcheck="false" placeholder={cover ? 'Judul versi cover' : 'Contoh: Meet Me Where the River Turns'} bind:value={kie.form.title} />
      </div>
    </div>

    <!-- Audio sumber (Unggah Cover) -->
    {#if cover}
      <div class="group cover-src">
        <div class="group-head">
          <label class="inline" for="ks-cover-file">
            <span class="sec-ic sm"><KieIcon name="upload" size="xs" /></span>Audio sumber <span class="optional">(Upload Cover)</span>
          </label>
          <div class="tools">
            {#if src.has}
              <button class="small-btn danger" onclick={() => src.clear()}><KieIcon name="trash" size="xs" /><span>Hapus</span></button>
            {/if}
          </div>
        </div>
        <div class="cover-rule">
          Maksimal durasi audio referensi: 4 menit.
          {#if src.has && src.overLimit}Durasi file: {fmtDur(src.duration)}. Potong ke {fmtDur(COVER_CUT_SEC)} dulu (di perangkat Anda).{/if}
        </div>
        <input
          id="ks-cover-file"
          class="hidden"
          type="file"
          accept="audio/*,.mp3,.wav,.m4a,.aac,.flac,.ogg,.opus"
          bind:this={fileEl}
          onchange={(e) => {
            void onFiles(e.currentTarget.files);
            e.currentTarget.value = '';
          }}
        />
        {#if !src.has}
          <button
            type="button"
            class="dropzone"
            class:over={dragOver}
            disabled={src.busy === 'baca'}
            onclick={() => fileEl?.click()}
            ondragover={(e) => {
              e.preventDefault();
              dragOver = true;
            }}
            ondragleave={() => (dragOver = false)}
            ondrop={onDrop}
          >
            <KieIcon name="upload" size="lg" />
            <b>{src.busy === 'baca' ? 'Membaca audio…' : 'Klik atau tarik file audio ke sini'}</b>
            <small>mp3, wav, m4a, flac, ogg · audio asli yang ingin diubah gayanya</small>
          </button>
        {:else}
          <div class="cover-card">
            <div class="cover-card-head">
              <span class="cc-ic"><KieIcon name="note" size="sm" /></span>
              <div>
                <b>Pratinjau audio</b>
                <small title={src.name}>{src.name}</small>
              </div>
            </div>
            {#if src.overLimit}
              <button type="button" class="cut-btn" disabled={src.busy === 'potong'} onclick={() => src.trim()}>
                {src.busy === 'potong' ? 'Memotong di perangkat…' : `Potong ke ${fmtDur(COVER_CUT_SEC)} (buang bagian belakang)`}
              </button>
            {/if}
            <!-- svelte-ignore a11y_media_has_caption -->
            <audio controls preload="metadata" src={src.previewUrl}></audio>
            {#if src.overLimit}
              <div class="hint warn">Durasi melebihi batas — gunakan tombol potong di atas.</div>
            {:else if src.trimmedFrom}
              <div class="hint ok">Dipotong dari {fmtDur(src.trimmedFrom)} menjadi {fmtDur(src.duration)}. File asli tidak berubah.</div>
            {:else}
              <div class="hint">Durasi {fmtDur(src.duration)} — siap dijadikan cover.</div>
            {/if}
          </div>
        {/if}
      </div>
    {/if}

    <!-- Lirik -->
    {#if vocal}
      <div class="group">
        <div class="group-head">
          <div class="tabs">
            <span class="tab active">
              <KieIcon name="text" size="xs" /><span>{cover ? 'Lirik' : 'Lirik Lagu'}</span><i class="tab-dot" class:on={!!f.lyrics.trim()}></i>
            </span>
          </div>
          <div class="tools">
            <span class="counter">{f.lyrics.length}/{LYRICS_MAX}</span>
            <button class="small-btn" onclick={() => copy(f.lyrics, 'lyrics')}>
              <KieIcon name="copy" size="xs" /><span>{copiedLyrics ? 'Tersalin' : 'Salin'}</span>
            </button>
            {#if cover}
              <button class="small-btn" type="button" title="Bahasa lirik untuk Auto Lyric — klik untuk ganti" onclick={cycleLang}>
                {COVER_LANG_LABEL[f.lang]}
              </button>
              <button
                class="small-btn gold"
                type="button"
                title="Dengarkan audio sumber dan tulis liriknya otomatis (Groq Whisper)"
                disabled={!src.has || !!src.busy}
                onclick={() => kie.autoLyrics()}
              >
                <KieIcon name="spark" size="xs" /><span>{src.busy === 'lirik' ? 'Mendengarkan…' : 'Auto Lyric'}</span>
              </button>
            {/if}
            <button class="small-btn danger" onclick={() => (kie.form.lyrics = '')}>
              <KieIcon name="trash" size="xs" /><span>Hapus</span>
            </button>
          </div>
        </div>
        {#if cover && src.busy === 'lirik'}<div class="hint warn" style="margin:0 0 8px">{src.progress || 'Memproses…'}</div>{/if}
        {#if !cover}
          <div class="tagbar" title="Klik untuk menyisipkan tag di posisi kursor">
            {#each LYRIC_TAGS as tag}
              <button type="button" class="tag-btn" onclick={() => insertTag(tag)}>{tag}</button>
            {/each}
          </div>
        {/if}
        <textarea
          class="lyrics"
          maxlength={LYRICS_MAX}
          spellcheck="false"
          placeholder={cover ? 'Tulis lirik di sini...' : '[Verse 1]\n\nTulis lirik di sini...'}
          bind:this={lyricsEl}
          bind:value={kie.form.lyrics}
        ></textarea>
      </div>
    {/if}

    <!-- Style -->
    <div class="group">
      <div class="group-head">
        <label for="ks-style" class="inline">
          <span class="sec-ic sm"><KieIcon name="palette" size="xs" /></span>Style Utama <span class="req">wajib</span>
        </label>
        <div class="tools">
          <span class="counter">{f.style.length}/{STYLE_MAX}</span>
          <button class="small-btn" onclick={() => copy(f.style, 'style')}>
            <KieIcon name="copy" size="xs" /><span>{copiedStyle ? 'Tersalin' : 'Salin'}</span>
          </button>
          <button class="small-btn danger" onclick={() => (kie.form.style = '')}>
            <KieIcon name="trash" size="xs" /><span>Hapus</span>
          </button>
        </div>
      </div>

      {#snippet presetPicker()}
      <div class="preset-head">
        <span>Style viral &amp; populer <small>— klik untuk meramu, bisa campur</small></span>
        <button class="small-btn gold" type="button" onclick={rollStyle}>
          <KieIcon name="dice" size="xs" /><span>Acak Ramuan</span>
        </button>
      </div>
      <div class="cats">
        {#each PRESET_CATS as c}
          <button type="button" class="cat" class:on={c === presetCat} onclick={() => (presetCat = c)}>{c}</button>
        {/each}
      </div>
      <div class="chips scroll">
        {#each presetList as { p, i } (i)}
          <button type="button" class="chip" class:on={f.style.includes(p[1])} onclick={() => toggleStyle(p[1])}>{p[0]}</button>
        {/each}
      </div>

      <div class="boost-head">Booster fresh &amp; enak <small>— tambahan kualitas, bisa dicampur</small></div>
      <div class="chips">
        {#each BOOST as b}
          <button type="button" class="chip boost" class:on={f.style.includes(b[1])} onclick={() => toggleStyle(b[1])}>{b[0]}</button>
        {/each}
      </div>
      {/snippet}
      {#if cover}
        <details class="preset-fold">
          <summary><KieIcon name="palette" size="xs" />Preset &amp; booster style <small>(opsional)</small></summary>
          {@render presetPicker()}
        </details>
      {:else}
        {@render presetPicker()}
      {/if}
      <textarea
        id="ks-style"
        class="style"
        maxlength={STYLE_MAX}
        spellcheck="false"
        placeholder={cover
          ? 'Contoh: lebih warm, live drum, clean vocal — jangan minta lagu/melodi baru'
          : 'Emotional contemporary worship ballad, 70 BPM, warm male vocal, piano and strings...'}
        bind:value={kie.form.style}
      ></textarea>
      <div class="hint">
        {cover
          ? 'Jangan cantumkan nama artis/band — API sering gagal jika ada referensi artis. Fokus ke genre, mood, tempo, dan instrumen.'
          : 'Genre, mood, tempo, dan instrumen. Hindari nama artis/band — API sering menolaknya.'}
      </div>

      <div class="field" style="margin-top:14px">
        <label for="ks-neg">
          <KieIcon name="ban" size="xs" />Negative Tags <span class="optional">opsional</span>
          <button type="button" class="small-btn gold" style="margin-left:auto" onclick={antiCliche}>Anti-klise</button>
        </label>
        <input id="ks-neg" type="text" spellcheck="false" placeholder="heavy metal, distorted vocals" bind:value={kie.form.negative} />
      </div>
    </div>

    <!-- Studio Lab -->
    <details class="group lab">
      <summary>
        <span class="sec-ic"><KieIcon name="flask" size="sm" /></span>
        <span class="sec-title"><b>{cover ? 'Lanjutan' : 'Studio Lab'}</b><small>{cover ? 'Kekuatan audio sumber, style, dan eksperimen' : 'Parameter unik biar lagumu beda dari yang lain'}</small></span>
        <KieIcon name="chev" size="sm" class="chev" />
      </summary>

      <div class="lab-note">Geser slider untuk mengatur manual. Tombol <b>Auto</b>/<b>Reset</b> mengembalikan ke otomatis.</div>
      <div class="lab-grid">
        <div class="lab-row">
          <div class="lab-top">
            <span class="lab-name"><KieIcon name="spark" size="xs" />Variasi</span>
            <b class="lab-val">{VARIETY_LABELS[f.variety] ?? f.variety}</b>
          </div>
          <input type="range" min="0" max="4" step="1" value={f.variety} oninput={(e) => (kie.form.variety = Number(e.currentTarget.value))} />
          <div class="hint">Seberapa berani AI menjelajah gaya. 0 = persis style, 4 = liar.</div>
        </div>

        {#each labRows as row (row.key)}
          {@const auto = f.lab[row.key] == null}
          <div class="lab-row" class:is-auto={auto}>
            <div class="lab-top">
              <span class="lab-name"><KieIcon name={row.icon} size="xs" />{row.name}</span>
              <b class="lab-val">{labText(row)}</b>
              <button type="button" class="auto-chip" class:on={auto} onclick={() => kie.setLab(row.key, null)}>{auto ? 'Auto' : 'Reset'}</button>
            </div>
            <input
              type="range"
              min={row.min}
              max={row.max}
              step={row.step}
              value={labRaw(row)}
              oninput={(e) => setLabFromRange(row, Number(e.currentTarget.value))}
            />
            <div class="hint">{row.hint}</div>
          </div>
        {/each}
      </div>

      <div class="persona">
        <div class="lab-top">
          <span class="lab-name"><KieIcon name="user" size="xs" />Suara Khas <span class="optional">opsional</span></span>
        </div>
        <div class="row2">
          <input type="text" spellcheck="false" placeholder="Persona ID / Voice ID" bind:value={kie.form.persona} />
          <select class="persona-sel" bind:value={kie.form.personaModel}>
            <option value="style_persona">Style Persona</option>
            <option value="voice_persona">Voice Persona</option>
          </select>
        </div>
        <div class="hint">Tempel ID Persona/Voice dari Kie.ai supaya semua lagumu memakai karakter suara yang sama.</div>
      </div>
    </details>

    {#if kie.errors.length}
      <div class="error" role="alert">
        {#each kie.errors as msg}
          <div class="err-line"><KieIcon name="alert" size="sm" /><span>{msg}</span></div>
        {/each}
      </div>
    {/if}

    {#if kie.tasks.length}
      <div class="taskbox" role="status">
        <div class="task-row">
          <span class="spinner"></span><b>{kie.tasks.length} task berjalan</b><small>Boleh generate lagi tanpa menunggu</small>
        </div>
        {#each kie.tasks as row (row.id)}
          <div class="task-line">
            <span title={row.label}>{row.label}</span><code>{row.taskId || '—'}</code><em>{row.state}</em>
          </div>
        {/each}
        <div class="bar"><i></i></div>
      </div>
    {/if}
  </div>

  <div class="composer-foot">
    <button class="generate-btn" onclick={onGenerate} disabled={sending || coverBlocked}>
      <KieIcon name="spark" />
      <span>{sending ? 'MENGIRIM…' : cover ? 'BUAT COVER' : 'BUAT 2 LAGU'}</span>
      <small>{TASK_COST} kredit{nextKey ? ` · API #${kie.keyNo(nextKey.id)}` : ''}</small>
    </button>
    <button class="clear-btn" onclick={() => kie.resetForm()}><KieIcon name="reset" size="sm" />Bersihkan</button>
  </div>
</section>
