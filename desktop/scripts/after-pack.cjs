// Hook afterPack do electron-builder:
// - Windows: embute o ícone multi-tamanho no exe interno antes de gerar
//   portable/instalador (sem wine; ver set-exe-icon.mjs).
// - Linux: normaliza permissões para 755 (pastas/executáveis) e 644
//   (arquivos). Sem isso, build feito com umask restritivo (ex.: 0007)
//   gera .deb/.rpm/tar.gz com /opt/BoardViewerPlus drwxrwx--- e usuário
//   comum recebe "permissão negada" ao rodar boardviewer-plus.
const fs = require('fs');
const path = require('path');

function fixPermissions(dir) {
  fs.chmodSync(dir, 0o755);
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      fixPermissions(full);
    } else if (entry.isFile()) {
      const mode = fs.statSync(full).mode;
      const executable = (mode & 0o100) !== 0;
      fs.chmodSync(full, executable ? 0o755 : 0o644);
    }
  }
}

exports.default = async function afterPack(context) {
  if (context.electronPlatformName === 'linux') {
    fixPermissions(context.appOutDir);
    return;
  }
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
