// Penyusun perintah ffmpeg untuk Video Grid (16:9 dibagi 4). Dipakai main.js dan bisa dites terpisah.
const LAYOUTS = {
  grid: { label: '2×2', cols: 2, rows: 2 },
  cols: { label: '4 kolom', cols: 4, rows: 1 },
  rows: { label: '4 baris', cols: 1, rows: 4 }
};
const SIZES = { '1280x720': [1280, 720], '1920x1080': [1920, 1080] };

function cellSize(layout, size) {
  const L = LAYOUTS[layout] || LAYOUTS.grid, [w, h] = SIZES[size] || SIZES['1920x1080'];
  return { w: w / L.cols, h: h / L.rows, W: w, H: h, L };
}
function xstackLayout(layout, size) {
  const { w, h, L } = cellSize(layout, size), parts = [];
  for (let i = 0; i < 4; i++) parts.push(`${(i % L.cols) * w}_${Math.floor(i / L.cols) * h}`);
  return parts.join('|');
}

/**
 * @param {object} o
 * @param {(string|null)[]} o.videos  4 path video (null = slot hitam)
 * @param {string[]} o.audios         path file lagu berurutan
 * @param {number} o.total            total durasi detik
 * @param {string} o.layout           grid | cols | rows
 * @param {string} o.size             '1280x720' | '1920x1080'
 * @param {string} o.out              path mp4 keluaran
 */
function buildArgs({ videos, audios, total, layout, size, out }) {
  const { w, h, W, H } = cellSize(layout, size);
  const args = ['-y', '-hide_banner', '-loglevel', 'error', '-progress', 'pipe:1', '-nostats'];
  for (let i = 0; i < 4; i++) {
    if (videos[i]) args.push('-stream_loop', '-1', '-i', videos[i]);
    else args.push('-f', 'lavfi', '-i', `color=c=black:s=${w}x${h}:r=30`);
  }
  audios.forEach(a => args.push('-i', a));
  const f = [];
  for (let i = 0; i < 4; i++) f.push(`[${i}:v]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1,fps=30,format=yuv420p[v${i}]`);
  f.push(`[v0][v1][v2][v3]xstack=inputs=4:layout=${xstackLayout(layout, size)}[vout]`);
  audios.forEach((_, i) => f.push(`[${4 + i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a${i}]`));
  f.push(`${audios.map((_, i) => `[a${i}]`).join('')}concat=n=${audios.length}:v=0:a=1[aout]`);
  args.push('-filter_complex', f.join(';'), '-map', '[vout]', '-map', '[aout]',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p', '-r', '30',
    '-c:a', 'aac', '-b:a', '192k', '-t', total.toFixed(3), '-movflags', '+faststart', out);
  return { args, W, H };
}

const CELL_NAMES = ['Kiri atas', 'Kanan atas', 'Kiri bawah', 'Kanan bawah'];
/**
 * Satu video sumber 16:9 berisi grid 2×2 → ambil 1 kotak (cell 0..3: KA, KN, KB, KNB),
 * perbesar ke 16:9 penuh, loop sampai total durasi lagu.
 */
function buildSplitArgs({ source, cell, audios, total, size, out }) {
  const [W, H] = SIZES[size] || SIZES['1920x1080'], col = cell % 2, row = Math.floor(cell / 2);
  const args = ['-y', '-hide_banner', '-loglevel', 'error', '-progress', 'pipe:1', '-nostats', '-stream_loop', '-1', '-i', source];
  audios.forEach(a => args.push('-i', a));
  const f = [`[0:v]crop=w=trunc(iw/4)*2:h=trunc(ih/4)*2:x=${col}*trunc(iw/4)*2:y=${row}*trunc(ih/4)*2,scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H},setsar=1,fps=30,format=yuv420p[vout]`];
  audios.forEach((_, i) => f.push(`[${1 + i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a${i}]`));
  f.push(`${audios.map((_, i) => `[a${i}]`).join('')}concat=n=${audios.length}:v=0:a=1[aout]`);
  args.push('-filter_complex', f.join(';'), '-map', '[vout]', '-map', '[aout]',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', '-r', '30',
    '-c:a', 'aac', '-b:a', '192k', '-t', total.toFixed(3), '-movflags', '+faststart', out);
  return { args };
}

// "Duration: 00:03:12.45" dari keluaran `ffmpeg -i file`
function parseDuration(text) {
  const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(text || '');
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0;
}
// "out_time_us=1234567" dari -progress
function parseProgress(chunk) {
  let last = null;
  for (const m of String(chunk).matchAll(/out_time_(?:us|ms)=(\d+)/g)) last = Number(m[1]) / 1e6;
  return last;
}

module.exports = { LAYOUTS, SIZES, CELL_NAMES, buildArgs, buildSplitArgs, parseDuration, parseProgress };
