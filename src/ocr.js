// Membaca daftar judul lagu dari screenshot / foto (OCR offline dengan tesseract.js + data bahasa yang ikut terpasang).
// Dipakai fitur "Dari gambar" di menu YouTube MP3. Dimuat malas (lazy) supaya aplikasi tetap cepat dibuka.
const path = require('path');
const os = require('os');
const fs = require('fs');
const { execFile } = require('child_process');

const UI_WORDS = /^(play|pause|shuffle|download(ed)?|premium|sort|search|search in playlist|find in playlist|custom order|recently added|add to playlist|add songs?|followers?|likes?|share|more|home|your library|library|explore|create|now playing|queue|repeat|mix|playlist|songs?|artists?|albums?|made for you|lyrics|sponsored|cari|putar|acak|unduh|beranda|koleksi|buat|lagu|artis|album|daftar putar|terbaru|urutan kustom|mulai|selesai|edit|tambah|simpan|kembali|batal|ok)$/i;

// Bersihkan hasil OCR: buang nomor urut, durasi, ikon/noise, kata UI; sisakan baris yang tampak seperti judul lagu.
function cleanLines(text) {
  const out = [], seen = new Set();
  for (const raw of String(text || '').split(/\r?\n/)) {
    let s = raw.replace(/[​-‏﻿]/g, '').replace(/[|¦_~=«»]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!s) continue;
    s = s.replace(/^[\s•·▪●○◦*#>\-–—]+/, '')               // bullet
      .replace(/^\(?\d{1,3}[.)]\s+/, '')                     // "1. " / "01) "
      .replace(/\s+\d{1,2}\s?[:;.\-–]\s?\d{2}(?:[:.]\d{2})?\s*$/, '')   // durasi di ujung baris (':' sering terbaca '-' atau '.')
      .replace(/^E\s+(?=\p{L})/u, '')                        // lencana "E" (explicit) di depan nama artis
      .replace(/[\s·•\-–—:;,|/\\]+$/, '').trim();
    if (s.length < 3) continue;
    const letters = (s.match(/\p{L}/gu) || []).length;
    if (letters < 3 || letters / s.length < 0.5) continue;    // bukan teks judul (angka / simbol / ikon)
    if (UI_WORDS.test(s) || s.split(' ').every(w => UI_WORDS.test(w))) continue;   // kata tombol / menu aplikasi
    const key = s.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key); out.push(s);
    if (out.length >= 200) break;
  }
  return out;
}

const run = (bin, args) => new Promise((res, rej) => execFile(bin, args, { windowsHide: true }, (e, _o, se) => (e ? rej(new Error(String(se || e.message).slice(-300))) : res())));
let workerP = null;
function getWorker() {
  if (!workerP) {
    workerP = (async () => {
      const { createWorker } = require('tesseract.js');
      const langPath = path.join(path.dirname(require.resolve('@tesseract.js-data/eng')), '4.0.0_best_int');
      return createWorker('eng', 1, { langPath, gzip: true, cacheMethod: 'none' });
    })().catch((e) => { workerP = null; throw e; });
  }
  return workerP;
}
async function recognize(worker, file) { const { data } = await worker.recognize(file); return { text: data.text || '', conf: data.confidence || 0 }; }

// Gambar -> baris-baris judul. Layar gelap (teks putih) otomatis dicoba versi negatifnya; dipakai yang lebih yakin.
async function ocrImage(imagePath, { ffmpeg = 'ffmpeg' } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ponco-ocr-'));
  try {
    const prep = async (invert) => {
      const out = path.join(tmp, invert ? 'neg.png' : 'pos.png');
      await run(ffmpeg, ['-y', '-loglevel', 'error', '-i', imagePath, '-vf', `scale=w='if(lt(iw\\,1600)\\,iw*2\\,iw)':h=-1:flags=lanczos,format=gray${invert ? ',negate' : ''}`, '-frames:v', '1', out]);
      return out;
    };
    const worker = await getWorker();
    let best = await recognize(worker, await prep(false));
    if (best.conf < 80) {
      const alt = await recognize(worker, await prep(true));
      if (alt.conf > best.conf) best = alt;
    }
    return { lines: cleanLines(best.text), confidence: Math.round(best.conf), raw: best.text };
  } finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* sudah hilang */ } }
}
async function ocrShutdown() { if (workerP) { try { await (await workerP).terminate(); } catch { /* sudah mati */ } workerP = null; } }
module.exports = { ocrImage, cleanLines, ocrShutdown };
