// Menjalankan ffmpeg dengan pengaman supaya render SELALU selesai (tidak menggantung di 99%).
//  1) Setelah progress mencapai ujung durasi, beri waktu `endGraceMs` untuk menutup file.
//  2) Kalau belum selesai: kirim "q" (ffmpeg berhenti dengan rapi & menulis akhir file) lalu tunggu `quitGraceMs`.
//  3) Kalau tetap menggantung: proses dimatikan dan promise ditolak dengan err.hang = true (pemanggil bisa ulang dengan CPU).
//  4) Kalau progress tidak bergerak sama sekali selama `stallMs` (di tengah jalan): dianggap menggantung juga.
const { spawn } = require('child_process');
const parseProgress = (chunk) => { let last = null; for (const m of String(chunk).matchAll(/out_time_(?:us|ms)=(\d+)/g)) last = Number(m[1]) / 1e6; return last; };

function runFfmpeg({ bin, args, total, onPct, priority, onSpawn, isCanceled = () => false, endGraceMs = 25000, quitGraceMs = 15000, stallMs = 240000, tickMs = 1000 }) {
  return new Promise((resolve, reject) => {
    let errText = '', settled = false, endAt = 0, quitAt = 0, lastMove = Date.now(), lastT = -1;
    const t0 = Date.now();
    const p = spawn(bin, args, { windowsHide: true });
    if (onSpawn) onSpawn(p);
    try { if (priority != null) require('os').setPriority(p.pid, priority); } catch { /* tidak didukung */ }
    const done = (fn, v) => { if (settled) return; settled = true; clearInterval(timer); fn(v); };
    const hang = (why) => { try { p.kill('SIGKILL'); } catch { /* sudah mati */ } const e = new Error(why); e.hang = true; done(reject, e); };
    p.stdin.on('error', () => { /* ffmpeg sudah keluar */ });
    p.stdout.on('data', (d) => {
      const t = parseProgress(d); if (t == null) return;
      if (t !== lastT) { lastT = t; lastMove = Date.now(); }
      if (!endAt && t >= total - 0.6) endAt = Date.now();
      const el = (Date.now() - t0) / 1000, speed = el > 2 && t > 0 ? t / el : 0;
      onPct(Math.min(0.99, t / total), speed ? { speed, eta: Math.max(0, (total - t) / speed) } : null);
    });
    p.stderr.on('data', (d) => { errText = (errText + d).slice(-1500); });
    p.on('error', (err) => done(reject, new Error(err.code === 'ENOENT' ? 'ffmpeg tidak ditemukan. Jalankan "npm install" (paket ffmpeg-static) atau pasang ffmpeg.' : err.message)));
    p.on('close', (code) => {
      if (isCanceled()) return done(reject, new Error('Dibatalkan'));
      // keluar setelah "q" pada ujung durasi = file lengkap (sisa < 1 detik)
      if (code === 0 || (quitAt && endAt)) return done(resolve);
      done(reject, new Error(errText.trim() || `ffmpeg berhenti dengan kode ${code}`));
    });
    const timer = setInterval(() => {
      if (settled || isCanceled()) return;
      const now = Date.now();
      if (endAt && !quitAt && now - endAt > endGraceMs) { quitAt = now; try { p.stdin.write('q'); } catch { /* abaikan */ } }
      else if (quitAt && now - quitAt > quitGraceMs) hang('ffmpeg menggantung saat menutup file');
      else if (!endAt && now - lastMove > stallMs) hang('ffmpeg tidak ada kemajuan');
    }, tickMs);
  });
}
module.exports = { runFfmpeg, parseProgress };
