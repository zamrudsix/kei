const path = require('path');
const fs = require('fs');
const { MSICreator } = require('electron-wix-msi');
const VERSION = require('../package.json').version;   // satu sumber versi: package.json

async function main() {
  const root = path.resolve(__dirname, '..');
  const appDirectory = path.join(root, 'release', 'poncomodslagu-win32-x64');
  const outputDirectory = path.join(root, 'release', 'msi');

  // file uninstaller ikut terpasang di folder aplikasi (di samping poncomodslagu.exe)
  const uninstallCmd = '@echo off\r\ntitle Uninstall poncomodslagu\r\necho Menghapus poncomodslagu...\r\ntaskkill /im poncomodslagu.exe /f >nul 2>&1\r\npowershell -NoProfile -ExecutionPolicy Bypass -Command "$k = Get-ItemProperty \'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*\',\'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*\',\'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*\' -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -eq \'poncomodslagu\' } | Select-Object -First 1; if ($k) { Start-Process msiexec.exe -ArgumentList \'/x\',$k.PSChildName -Wait } else { Write-Host \'Paket tidak ditemukan, membuka Apps dan fitur...\'; Start-Process \'ms-settings:appsfeatures\' }"\r\n';
  fs.writeFileSync(path.join(appDirectory, 'Uninstall poncomodslagu.cmd'), uninstallCmd);

  const msiCreator = new MSICreator({
    appDirectory,
    outputDirectory,
    description: 'poncomodslagu - AI music studio',
    exe: 'poncomodslagu.exe',
    name: 'poncomodslagu',
    manufacturer: 'poncomodslagu',
    version: VERSION,
    arch: 'x64',
    language: 1033,
    icon: path.join(root, 'icon.ico'),
    // Agar muncul di Apps & features dan bisa di-uninstall
    upgradeCode: 'A1B2C3D4-E5F6-7890-ABCD-EF1234567890',
    ui: {
      chooseDirectory: true
    },
    // Shortcut di Start Menu & Desktop
    shortcutFolderName: 'poncomodslagu',
    shortcutName: 'poncomodslagu'
  });

  await msiCreator.create();
  await msiCreator.compile();
  // nama file ikut versi: poncomodslagu-v1.11.1.msi
  for (const f of fs.readdirSync(outputDirectory)) {
    if (f.toLowerCase().endsWith('.msi')) fs.renameSync(path.join(outputDirectory, f), path.join(outputDirectory, `poncomodslagu-v${VERSION}.msi`));
  }
  console.log(`MSI created in: ${outputDirectory}`);
}
main().catch(err => { console.error(err); process.exit(1); });
