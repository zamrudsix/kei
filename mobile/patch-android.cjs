// Dijalankan setelah `npx cap add android`: izin penyimpanan, versi, ikon, dan memori Gradle.
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, 'android');
const app = path.join(dir, 'app');
const pkg = require('../package.json');
const read = (f) => fs.readFileSync(f, 'utf8');
const write = (f, s) => fs.writeFileSync(f, s);

// 1) AndroidManifest: izin tulis Documents (Android ≤ 12), tetap menyala saat render, penyimpanan lama
{
  const f = path.join(app, 'src/main/AndroidManifest.xml'); let s = read(f);
  const perms = [
    '<uses-permission android:name="android.permission.WAKE_LOCK" />',
    '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
    '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />'
  ].filter((p) => !s.includes(p.match(/android:name="([^"]+)"/)[1]));
  if (perms.length) s = s.replace(/<\/manifest>/, `    ${perms.join('\n    ')}\n</manifest>`);
  if (!s.includes('requestLegacyExternalStorage')) s = s.replace(/<application/, '<application\n        android:requestLegacyExternalStorage="true"');
  write(f, s);
}

// 2) versi (versionName = versi package.json, versionCode = nomor run GitHub)
{
  const f = path.join(app, 'build.gradle'); let s = read(f);
  const code = Math.max(1, parseInt(process.env.GITHUB_RUN_NUMBER || '1', 10));
  s = s.replace(/versionCode\s+\d+/, `versionCode ${code}`).replace(/versionName\s+"[^"]*"/, `versionName "${pkg.version}"`);
  write(f, s);
}

// 3) memori Gradle
{
  const f = path.join(dir, 'gradle.properties'); let s = read(f);
  if (/org\.gradle\.jvmargs/.test(s)) s = s.replace(/org\.gradle\.jvmargs=.*/, 'org.gradle.jvmargs=-Xmx3g -Dfile.encoding=UTF-8'); else s += '\norg.gradle.jvmargs=-Xmx3g -Dfile.encoding=UTF-8\n';
  write(f, s);
}

// 4) ikon (opsional; gagal tidak menghentikan build)
(async () => {
  try {
    const sharp = require('sharp');
    const icon = path.join(__dirname, '..', 'icon.png');
    const res = path.join(app, 'src/main/res');
    const legacy = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
    const fgSize = { mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 };
    for (const d of Object.keys(legacy)) {
      const out = path.join(res, `mipmap-${d}`); if (!fs.existsSync(out)) continue;
      const n = legacy[d], f = fgSize[d], inner = Math.round(f * 0.6);
      const sq = await sharp(icon).resize(n, n, { fit: 'cover' }).png().toBuffer();
      fs.writeFileSync(path.join(out, 'ic_launcher.png'), sq);
      const mask = Buffer.from(`<svg width="${n}" height="${n}"><circle cx="${n / 2}" cy="${n / 2}" r="${n / 2}"/></svg>`);
      fs.writeFileSync(path.join(out, 'ic_launcher_round.png'), await sharp(sq).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer());
      const fg = await sharp(icon).resize(inner, inner, { fit: 'cover' }).png().toBuffer();
      fs.writeFileSync(path.join(out, 'ic_launcher_foreground.png'), await sharp({ create: { width: f, height: f, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: fg, gravity: 'center' }]).png().toBuffer());
    }
    const bg = path.join(res, 'values/ic_launcher_background.xml');
    if (fs.existsSync(bg)) write(bg, read(bg).replace(/#[0-9a-fA-F]{6,8}/, '#0A0A0B'));
    console.log('Ikon diganti.');
  } catch (e) { console.warn('Ikon dilewati:', e.message); }
  console.log('Android dipatch.');
})();
