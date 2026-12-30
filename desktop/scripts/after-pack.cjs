// Hook afterPack do electron-builder: no Windows, embute o ícone
// multi-tamanho no exe interno antes de gerar portable/instalador
// (sem wine; ver set-exe-icon.mjs).
const fs = require('fs');
const path = require('path');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const exeName = context.packager.appInfo.productFilename + '.exe';
  const exePath = path.join(context.appOutDir, exeName);
  if (!fs.existsSync(exePath)) {
    console.warn(`afterPack: ${exePath} não encontrado, ícone não embutido`);
    return;
  }
  const { setExeIcon } = await import('./set-exe-icon.mjs');
  setExeIcon(exePath);
};
