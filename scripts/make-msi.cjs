const path = require('path');
const { MSICreator } = require('electron-wix-msi');

async function main() {
  const root = path.resolve(__dirname, '..');
  const appDirectory = path.join(root, 'release', 'kampunglaguponco-win32-x64');
  const outputDirectory = path.join(root, 'release', 'msi');

  const msiCreator = new MSICreator({
    appDirectory,
    outputDirectory,
    description: 'kampunglaguponco - AI music studio',
    exe: 'kampunglaguponco.exe',
    name: 'kampunglaguponco',
    manufacturer: 'kampunglaguponco',
    version: '1.5.0',
    arch: 'x64',
    language: 1033,
    icon: path.join(root, 'icon.ico'),
    // Agar muncul di Apps & features dan bisa di-uninstall
    upgradeCode: 'A1B2C3D4-E5F6-7890-ABCD-EF1234567890',
    ui: {
      chooseDirectory: true
    },
    // Shortcut di Start Menu & Desktop
    shortcutFolderName: 'kampunglaguponco',
    shortcutName: 'kampunglaguponco'
  });

  await msiCreator.create();
  await msiCreator.compile();
  console.log(`MSI created in: ${outputDirectory}`);
}
main().catch(err => { console.error(err); process.exit(1); });
