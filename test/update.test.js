/* Testes da atualização automática (v25.10): comparação de versão,
 * escolha do pacote por sistema e avaliação da release. */
'use strict';
const assert = require('assert');
const U = require('../js/update.js');

// CURRENT_VERSION (web) tem que acompanhar o desktop/package.json,
// senão o app oferece "atualização" p/ a versão que já está rodando
// (regressão corrigida na v25.21: estava 25.17.0 com o pacote 25.20.0).
const pkg = require('../desktop/package.json');
assert.strictEqual(U.CURRENT_VERSION, pkg.version,
  'js/update.js CURRENT_VERSION dessincronizado do desktop/package.json');
console.log('versão sincronizada ok');

// versão: numeração menor 25.09 -> 25.10 é maior (não é decimal)
assert.deepStrictEqual(U.parseVersion('v25.10.0'), [25, 10, 0]);
assert.deepStrictEqual(U.parseVersion('25.6'), [25, 6, 0]);
assert.deepStrictEqual(U.parseVersion('BoardViewer Plus v25.06'), [25, 6, 0]);
assert.strictEqual(U.parseVersion('sem versão'), null);
assert.ok(U.isNewer('25.10.0', '25.9.0'));
assert.ok(U.isNewer('v25.6.1', '25.6.0'));
assert.ok(!U.isNewer('25.6.0', '25.6.0'));
assert.ok(!U.isNewer('25.5.0', '25.6.0'));
assert.ok(!U.isNewer('lixo', '25.6.0'));
console.log('versão ok');

const release = {
  tag_name: 'v25.11.0',
  name: 'BoardViewer Plus v25.11',
  html_url: 'https://github.com/ErickCristianDev/BoardViewerPlus/releases/tag/v25.11.0',
  body: 'novidades',
  assets: [
    { name: 'BoardViewerPlus-25.11.0-portable.exe', size: 10,
      browser_download_url: 'https://github.com/ErickCristianDev/BoardViewerPlus/releases/download/v25.11.0/BoardViewerPlus-25.11.0-portable.exe' },
    { name: 'BoardViewerPlus-25.11.0.AppImage', size: 11,
      browser_download_url: 'https://github.com/ErickCristianDev/BoardViewerPlus/releases/download/v25.11.0/BoardViewerPlus-25.11.0.AppImage' },
    { name: 'boardviewer-plus_25.11.0_amd64.deb', size: 12,
      browser_download_url: 'https://github.com/ErickCristianDev/BoardViewerPlus/releases/download/v25.11.0/boardviewer-plus_25.11.0_amd64.deb' },
    { name: 'boardviewer-plus-25.11.0.x86_64.rpm', size: 13,
      browser_download_url: 'https://github.com/ErickCristianDev/BoardViewerPlus/releases/download/v25.11.0/boardviewer-plus-25.11.0.x86_64.rpm' },
    { name: 'boardviewer-plus-25.11.0.tar.gz', size: 14,
      browser_download_url: 'https://github.com/ErickCristianDev/BoardViewerPlus/releases/download/v25.11.0/boardviewer-plus-25.11.0.tar.gz' },
    // asset de host estranho é descartado
    { name: 'evil.exe', size: 1, browser_download_url: 'https://exemplo.com/evil.exe' }
  ]
};
const clean = U.sanitizeRelease(release);
assert.strictEqual(clean.version, '25.11.0');
assert.strictEqual(clean.assets.length, 5);
assert.strictEqual(U.sanitizeRelease(null), null);
assert.strictEqual(U.sanitizeRelease({ tag_name: 'sem-numero' }), null);
console.log('release ok');

// pacote certo p/ cada sistema
assert.strictEqual(U.pickAsset(clean, { platform: 'win32' }).name.endsWith('.exe'), true);
assert.strictEqual(U.pickAsset(clean, { platform: 'linux', appImage: true }).name.endsWith('.AppImage'), true);
assert.strictEqual(U.pickAsset(clean, { platform: 'linux', distro: 'deb' }).name.endsWith('.deb'), true);
assert.strictEqual(U.pickAsset(clean, { platform: 'linux', distro: 'rpm' }).name.endsWith('.rpm'), true);
assert.strictEqual(U.pickAsset(clean, { platform: 'linux' }).name.endsWith('.tar.gz'), true);
assert.strictEqual(U.pickAsset(clean, { platform: 'linux', flatpak: true }), null);
assert.strictEqual(U.packageKind({ platform: 'linux', appImage: true, distro: 'deb' }), 'appimage');
console.log('pacote por sistema ok');

// avaliação completa
let r = U.evaluate(release, '25.10.0', { platform: 'linux', distro: 'deb' });
assert.strictEqual(r.status, 'update');
assert.strictEqual(r.asset.name.endsWith('.deb'), true);
assert.ok(/apt install/.test(r.hint));
r = U.evaluate(release, '25.11.0', { platform: 'win32' });
assert.strictEqual(r.status, 'current');
r = U.evaluate(null, '25.10.0', { platform: 'win32' });
assert.strictEqual(r.status, 'unknown');
console.log('avaliação ok');

// fallback sem API (403): release montada da tag, padrão de nomes
const fb = U.releaseFromTag('v25.11.0');
assert.strictEqual(fb.assets.length, 5);
assert.strictEqual(U.evaluate(fb, '25.10.0', { platform: 'linux', appImage: true }).asset.name,
  'BoardViewerPlus-25.11.0.AppImage');
assert.strictEqual(U.releaseFromTag('lixo'), null);
console.log('fallback ok');

console.log('update.test.js: tudo passando');

// v25.34: rascunho/pré-release não é atualização; asset da arquitetura certa
assert.strictEqual(U.evaluate({ tag_name: 'v99.0.0', draft: true, assets: [] },
  U.CURRENT_VERSION, { platform: 'linux', appImage: true }).status, 'unknown');
assert.strictEqual(U.evaluate({ tag_name: 'v99.0.0', prerelease: true, assets: [] },
  U.CURRENT_VERSION, { platform: 'linux', appImage: true }).status, 'unknown');
const relArch = { assets: [
  { name: 'BoardViewerPlus-99.0.0-arm64.AppImage' },
  { name: 'BoardViewerPlus-99.0.0-x86_64.AppImage' } ] };
assert.ok(U.pickAsset(relArch, { platform: 'linux', appImage: true, arch: 'x64' })
  .name.includes('x86_64'));
assert.ok(U.pickAsset(relArch, { platform: 'linux', appImage: true, arch: 'arm64' })
  .name.includes('arm64'));
assert.strictEqual(U.pickAsset({ assets: [{ name: 'x-arm64.deb' }] },
  { platform: 'linux', distro: 'deb', arch: 'x64' }), null);
assert.ok(U.pickAsset(relArch, { platform: 'linux', appImage: true })
  .name.includes('x86_64')); // sem arch conhecida: não entrega arm64
console.log('regressão v25.34 update ok');
