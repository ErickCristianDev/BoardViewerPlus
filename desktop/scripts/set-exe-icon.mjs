// Embute build/icon.ico (multi-tamanho) num .exe do Windows sem wine,
// usando resedit/pe-library (JS puro). O electron-builder no Linux
// precisaria de wine/rcedit p/ isso (signAndEditExecutable), então o
// build roda com signAndEditExecutable=false e este script troca o
// ícone depois: no exe interno (hook afterPack) e no portable final.
//
// Uso: node scripts/set-exe-icon.mjs <arquivo.exe> [mais.exe...]
import * as PELibrary from 'pe-library';
import * as ResEdit from 'resedit';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const icoPath = path.join(here, '..', 'build', 'icon.ico');
const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));

export function setExeIcon(exePath) {
  const exe = PELibrary.NtExecutable.from(fs.readFileSync(exePath), {
    ignoreCert: true,
  });
  const res = PELibrary.NtExecutableResource.from(exe);
  const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
  if (groups.length === 0) {
    throw new Error(`nenhum grupo de ícone em ${exePath}`);
  }
  for (const g of groups) {
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
      res.entries,
      g.id,
      g.lang,
      iconFile.icons.map((i) => i.data)
    );
  }
  res.outputResource(exe);
  const tmp = exePath + '.icon-tmp';
  fs.writeFileSync(tmp, Buffer.from(exe.generate()));
  fs.renameSync(tmp, exePath);
  const sizes = iconFile.icons
    .map((i) => i.width || 256)
    .join('/');
  console.log(`ícone embutido (${sizes}) em ${path.basename(exePath)}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const targets = process.argv.slice(2);
  if (targets.length === 0) {
    console.error('uso: node scripts/set-exe-icon.mjs <arquivo.exe> [...]');
    process.exit(1);
  }
  for (const t of targets) setExeIcon(t);
}
