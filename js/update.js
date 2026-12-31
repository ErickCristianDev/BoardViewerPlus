/* BoardViewer Plus — atualização automática / launcher (código
 * original, v25.10). Pedido do Erick: "consegue adicionar o
 * launcher para atualizar automaticamente?"
 *
 * Lógica pura, sem DOM e sem rede: roda no navegador
 * (window.BoardUpdate), no processo principal do Electron e no
 * Node (testes). A rede/download ficam no main.js (desktop) ou no
 * app.js (web).
 *
 * Como atualiza de verdade, sem fingir:
 * - A checagem lê a Release mais recente do GitHub
 *   (ErickCristianDev/BoardViewerPlus) e compara a versão.
 * - AppImage: baixa o .AppImage novo e troca o arquivo atual
 *   (dá p/ substituir o arquivo em execução no Linux), depois
 *   oferece reiniciar já na versão nova.
 * - Windows portable/instalador, .deb e .rpm: baixa o pacote
 *   certo p/ o sistema e abre o instalador/arquivo — trocar o
 *   .exe em execução ou instalar .deb sem senha de admin não é
 *   algo que o app deva (nem consiga) fazer sozinho.
 * - electron-updater não é usado: ele exige latest.yml publicado
 *   junto da release e não cobre portable/.deb/.rpm; as releases
 *   deste projeto são manuais. Este launcher cobre todos.
 * Offline/erro de rede: silêncio na checagem automática. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports)
    module.exports = factory();
  else root.BoardUpdate = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var REPO = 'ErickCristianDev/BoardViewerPlus';
  var API_LATEST = 'https://api.github.com/repos/' + REPO +
    '/releases/latest';
  var RELEASES_URL = 'https://github.com/' + REPO + '/releases';
  // Versão da interface web; no desktop quem manda é a versão do
  // pacote (app.getVersion()). Manter em sincronia com o
  // desktop/package.json a cada release.
  var CURRENT_VERSION = '25.35.0';

  /* "v25.10.0" / "25.10" / "BoardViewer Plus v25.06" -> [25,10,0]
   * ou null quando não há número de versão reconhecível. */
  function parseVersion(s) {
    var m = String(s == null ? '' : s).match(/(\d+)\.(\d+)(?:\.(\d+))?/);
    if (!m) return null;
    return [parseInt(m[1], 10), parseInt(m[2], 10),
            parseInt(m[3] || '0', 10)];
  }
  function fmtVersion(v) {
    var p = Array.isArray(v) ? v : parseVersion(v);
    return p ? p.join('.') : String(v || '');
  }
  /* -1, 0 ou 1. Versão ilegível nunca é "mais nova". */
  function compareVersions(a, b) {
    var pa = parseVersion(a), pb = parseVersion(b);
    if (!pa || !pb) return 0;
    for (var i = 0; i < 3; i++) {
      if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
    }
    return 0;
  }
  function isNewer(candidate, current) {
    return compareVersions(candidate, current) > 0;
  }

  /* Normaliza a resposta da API do GitHub (ou um objeto parecido
   * vindo do main) p/ { version, tag, name, url, notes, assets:
   * [{name, url, size}] }. Só aceita download de github.com. */
  function sanitizeRelease(raw) {
    if (!raw || typeof raw !== 'object') return null;
    // Rascunho/pré-release não é atualização p/ o usuário (v25.34)
    if (raw.draft || raw.prerelease) return null;
    var tag = String(raw.tag_name || raw.tag || '');
    var version = parseVersion(tag) || parseVersion(raw.name);
    if (!version) return null;
    var assets = (Array.isArray(raw.assets) ? raw.assets : [])
      .map(function (a) {
        return {
          name: String((a && a.name) || ''),
          url: String((a && (a.browser_download_url || a.url)) || ''),
          size: Number(a && a.size) || 0
        };
      })
      .filter(function (a) {
        return a.name && /^https:\/\/github\.com\//.test(a.url);
      });
    var url = String(raw.html_url || raw.url || '');
    if (!/^https:\/\/github\.com\//.test(url)) url = RELEASES_URL;
    return {
      version: fmtVersion(version), tag: tag || ('v' + fmtVersion(version)),
      name: String(raw.name || tag), url: url,
      notes: String(raw.body || raw.notes || ''),
      publishedAt: String(raw.published_at || raw.publishedAt || ''),
      assets: assets
    };
  }

  /* Release montada só da tag (fallback quando a API pública do
   * GitHub limita sem login — HTTP 403): os nomes de asset seguem
   * o padrão das releases do projeto. Se um asset não existir na
   * release, o download responde 404 e a interface orienta abrir
   * a release; nada é instalado pela metade. */
  function releaseFromTag(tag) {
    var version = parseVersion(tag);
    if (!version) return null;
    var v = fmtVersion(version);
    var base = 'https://github.com/' + REPO + '/releases/download/v' + v + '/';
    var names = [
      'BoardViewerPlus-' + v + '-portable.exe',
      'BoardViewerPlus-' + v + '.AppImage',
      'boardviewer-plus_' + v + '_amd64.deb',
      'boardviewer-plus-' + v + '.x86_64.rpm',
      'boardviewer-plus-' + v + '.tar.gz'
    ];
    return sanitizeRelease({
      tag_name: 'v' + v, name: 'BoardViewer Plus v' + v,
      html_url: 'https://github.com/' + REPO + '/releases/tag/v' + v,
      assets: names.map(function (name) {
        return { name: name, browser_download_url: base + name, size: 0 };
      })
    });
  }

  /* Tipo de pacote que este sistema usa. info:
   * { platform: 'win32'|'linux'|'darwin', appImage, portable,
   *   flatpak, distro: 'deb'|'rpm'|'' } (main.js preenche; na web
   * vem do navigator). Retorna 'appimage'|'exe'|'deb'|'rpm'|
   * 'dmg'|'tar'|'flatpak'|'web'. */
  function packageKind(info) {
    info = info || {};
    if (info.flatpak) return 'flatpak';
    if (info.platform === 'win32') return 'exe';
    if (info.platform === 'darwin') return 'dmg';
    if (info.platform === 'linux') {
      if (info.appImage) return 'appimage';
      if (info.distro === 'rpm') return 'rpm';
      if (info.distro === 'deb') return 'deb';
      return 'tar';
    }
    return 'web';
  }

  var ASSET_PATTERNS = {
    appimage: [/\.appimage$/i],
    exe: [/portable.*\.exe$/i, /\.exe$/i],
    deb: [/\.deb$/i],
    rpm: [/\.rpm$/i],
    dmg: [/\.dmg$/i],
    tar: [/\.tar\.gz$/i, /\.appimage$/i]
  };
  /* Melhor asset da release p/ este sistema, ou null (aí o botão
   * vira "abrir a release" em vez de baixar o pacote errado). */
  /* Arquitetura citada no nome do asset: 'arm64' | 'x64' | '' (neutro).
   * Baixar pacote da arquitetura errada só gera erro ao abrir (v25.34). */
  function assetArch(name) {
    var n = String(name || '').toLowerCase();
    if (/arm64|aarch64/.test(n)) return 'arm64';
    if (/x86_64|amd64|x64/.test(n)) return 'x64';
    if (/ia32|i386|i686/.test(n)) return 'ia32';
    return '';
  }
  function pickAsset(release, info) {
    if (!release || !Array.isArray(release.assets)) return null;
    var kind = packageKind(info);
    var patterns = ASSET_PATTERNS[kind] || [];
    var want = String((info && info.arch) || '').toLowerCase();
    if (want === 'aarch64') want = 'arm64';
    if (want === 'amd64' || want === 'x86_64') want = 'x64';
    for (var i = 0; i < patterns.length; i++) {
      var neutral = null, fallbackX64 = null;
      for (var j = 0; j < release.assets.length; j++) {
        var asset = release.assets[j];
        if (!patterns[i].test(asset.name)) continue;
        var arch = assetArch(asset.name);
        if (want) {
          if (arch === want) return asset;
          if (!arch && !neutral) neutral = asset;
          // arquitetura explícita diferente: nunca serve
        } else if (!arch) return asset;
        else if (arch === 'x64' && !fallbackX64) fallbackX64 = asset;
      }
      if (neutral) return neutral;
      if (fallbackX64) return fallbackX64;
    }
    return null;
  }

  /* O que acontece depois do download, dito com honestidade. */
  function installHint(kind) {
    switch (kind) {
      case 'appimage':
        return 'O AppImage novo substitui o atual e o app oferece ' +
          'reiniciar já atualizado.';
      case 'exe':
        return 'Baixa o .exe novo; feche esta janela e abra o arquivo ' +
          'baixado (o Windows não deixa trocar o programa aberto).';
      case 'deb':
        return 'Baixa o .deb novo e abre o instalador; se ele não ' +
          'abrir, instale com: sudo apt install ./arquivo.deb';
      case 'rpm':
        return 'Baixa o .rpm novo e abre o instalador; se ele não ' +
          'abrir, instale com: sudo dnf install ./arquivo.rpm';
      case 'flatpak':
        return 'Instalado via Flatpak: atualize com "flatpak update" ' +
          'ou pela loja do sistema.';
      case 'dmg':
        return 'Baixa o .dmg novo p/ arrastar p/ Aplicativos.';
      default:
        return 'Baixa o pacote novo p/ o seu sistema.';
    }
  }

  /* Resultado da checagem p/ a interface:
   * { status: 'update'|'current'|'unknown', current, release,
   *   asset, kind, hint } */
  function evaluate(rawRelease, currentVersion, info) {
    var release = sanitizeRelease(rawRelease);
    var current = fmtVersion(currentVersion || CURRENT_VERSION);
    if (!release)
      return { status: 'unknown', current: current, release: null,
               asset: null, kind: packageKind(info), hint: '' };
    var kind = packageKind(info);
    if (!isNewer(release.version, current))
      return { status: 'current', current: current, release: release,
               asset: null, kind: kind, hint: '' };
    return { status: 'update', current: current, release: release,
             asset: pickAsset(release, info), kind: kind,
             hint: installHint(kind) };
  }

  return {
    REPO: REPO, API_LATEST: API_LATEST, RELEASES_URL: RELEASES_URL,
    CURRENT_VERSION: CURRENT_VERSION,
    parseVersion: parseVersion, fmtVersion: fmtVersion,
    compareVersions: compareVersions, isNewer: isNewer,
    sanitizeRelease: sanitizeRelease, releaseFromTag: releaseFromTag,
    packageKind: packageKind,
    pickAsset: pickAsset, installHint: installHint, evaluate: evaluate
  };
});
