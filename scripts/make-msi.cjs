const path = require('path');
const { MSICreator } = require('electron-wix-msi');

async function main() {
  const root = path.resolve(__dirname, '..');
  const appDirectory = path.join(root, 'release', 'AI Music Composer-win32-x64');
  const outputDirectory = path.join(root, 'release', 'msi');
  const msiCreator = new MSICreator({
    appDirectory,
    outputDirectory,
    description: 'AI Music Composer desktop application',
    exe: 'AI Music Composer.exe',
    name: 'AI Music Composer',
    manufacturer: 'AI Music Composer',
    version: '1.1.0',
    arch: 'x64',
    language: 1033,
    ui: { chooseDirectory: true, images: { background: null, banner: null } }
  });
  await msiCreator.create();
  await msiCreator.compile();
  console.log(`MSI created in: ${outputDirectory}`);
}
main().catch(err => { console.error(err); process.exit(1); });
