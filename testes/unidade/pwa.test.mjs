// Confere o app instalável (PWA) e as versões fixas das bibliotecas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VERSAO, VERSAO_BALCAO, VERSAO_MAPAS, VERSAO_ECONOMIZAR, VERSAO_PERSONALIZACAO, CDN } from '../../js/config.js';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ler = (c) => readFileSync(join(RAIZ, c), 'utf8');
/** As páginas do site: a tela inicial e um arquivo por app (cada app com a sua versão). */
const VERSOES = { 'index.html': VERSAO, 'oficina.html': VERSAO, 'balcao.html': VERSAO_BALCAO, 'mapas.html': VERSAO_MAPAS, 'economizar.html': VERSAO_ECONOMIZAR, 'personalizacao.html': VERSAO_PERSONALIZACAO };
const PAGINAS = Object.keys(VERSOES);

function arquivosJs(pasta) {
  const lista = [];
  for (const nome of readdirSync(join(RAIZ, pasta))) {
    const c = join(pasta, nome);
    if (statSync(join(RAIZ, c)).isDirectory()) lista.push(...arquivosJs(c));
    else if (nome.endsWith('.js')) lista.push(c.replaceAll('\\', '/'));
  }
  return lista;
}

test('versão igual no config, no service worker e nas páginas', () => {
  const sw = ler('sw.js');
  assert.match(sw, new RegExp(`const VERSAO = '${VERSAO.replaceAll('.', '\\.')}'`));
  assert.match(sw, new RegExp(`const VERSAO_BALCAO = '${VERSAO_BALCAO.replaceAll('.', '\\.')}'`));
  assert.match(sw, new RegExp(`const VERSAO_MAPAS = '${VERSAO_MAPAS.replaceAll('.', '\\.')}'`));
  assert.match(sw, new RegExp(`const VERSAO_ECONOMIZAR = '${VERSAO_ECONOMIZAR.replaceAll('.', '\\.')}'`));
  assert.match(sw, new RegExp(`const VERSAO_PERSONALIZACAO = '${VERSAO_PERSONALIZACAO.replaceAll('.', '\\.')}'`));
  for (const p of PAGINAS) assert.ok(ler(p).includes(`>${VERSOES[p]}<`), `${p} sem a versão ${VERSOES[p]}`);
  assert.ok(ler('index.html').includes(`>${VERSAO_BALCAO}<`), 'cartão do Balcão sem a versão');
  assert.ok(ler('index.html').includes(`>${VERSAO_MAPAS}<`), 'cartão dos Mapas sem a versão');
  assert.ok(ler('index.html').includes(`data-versao-economizar>${VERSAO_ECONOMIZAR}<`), 'cartão do Economizar sem a versão');
  assert.ok(ler('index.html').includes(`data-versao-personalizacao>${VERSAO_PERSONALIZACAO}<`), 'cartão da Personalização sem a versão');
});

test('tela inicial, Oficina, Balcão, Personalização, Mapas e Economizar: páginas certas no service worker e no manifest', () => {
  const sw = ler('sw.js');
  for (const p of PAGINAS) assert.ok(sw.includes(`'${p}'`), `${p} falta no sw.js`);
  for (const css of readdirSync(join(RAIZ, 'css'))) assert.ok(sw.includes(`'css/${css}'`), `css/${css} falta no sw.js`);
  const m = JSON.parse(ler('manifest.webmanifest'));
  assert.ok(m.shortcuts.some((a) => a.url === 'oficina.html'), 'atalho da Oficina no manifest');
  assert.ok(m.shortcuts.some((a) => a.url === 'balcao.html'), 'atalho do Balcão no manifest');
  assert.ok(m.shortcuts.some((a) => a.url === 'mapas.html'), 'atalho dos Mapas no manifest');
  assert.ok(m.shortcuts.some((a) => a.url === 'economizar.html'), 'atalho do Economizar no manifest');
  assert.ok(m.shortcuts.some((a) => a.url === 'personalizacao.html'), 'atalho da Personalização no manifest');
  for (const a of m.shortcuts) assert.ok(existsSync(join(RAIZ, a.url)), a.url);
  // a tela inicial leva à Oficina e a Oficina volta à tela inicial
  assert.match(ler('index.html'), /href="oficina\.html"/);
  assert.match(ler('index.html'), /href="balcao\.html"/);
  assert.match(ler('index.html'), /href="mapas\.html"/);
  assert.match(ler('index.html'), /href="economizar\.html"/);
  assert.match(ler('index.html'), /href="personalizacao\.html"/);
  for (const p of ['oficina.html', 'balcao.html', 'mapas.html', 'economizar.html', 'personalizacao.html']) assert.match(ler(p), /<a [^>]*href="\.\/"[^>]*id="botao-apps"/, `${p} sem o botão Apps`);
  // a tela inicial é leve: não carrega o 3D nem a Oficina
  const inicio = ler('js/inicio.js');
  assert.ok(!/three|app\.js|historico|ops\//.test(inicio.replace(/^\s*\/\/.*$/gm, '')), 'inicio.js não importa coisas da Oficina');
  assert.ok(!/importmap|three/.test(ler('index.html')), 'a tela inicial não carrega o three.js');
  // a tela inicial e a Oficina escolhem o trabalho para continuar pela mesma função
  assert.match(inicio, /import \{ rascunhoParaContinuar \} from '\.\/base\/rascunhos\.js'/);
  assert.match(ler('js/oficina/secoes/projetos.js'), /projetos\.rascunhoParaContinuar\(\)/);
  assert.ok(!/projetos\.js|historico/.test(ler('js/base/rascunhos.js').match(/^import .*$/gm).join()), 'rascunhos.js é leve');
});

test('service worker guarda todos os arquivos do app (para funcionar offline)', () => {
  const sw = ler('sw.js');
  const lista = [...sw.matchAll(/^\s+'([^']+)',$/gm)].map((m) => m[1]).filter((c) => !c.startsWith('http'));
  for (const c of lista) if (c !== './') assert.ok(existsSync(join(RAIZ, c)), `${c} não existe`);
  for (const js of arquivosJs('js')) assert.ok(lista.includes(js), `${js} falta no sw.js`);
  // as fontes do Balcão também (o chaveiro sai sem internet)
  for (const f of readdirSync(join(RAIZ, 'assets', 'fontes')).filter((n) => n.endsWith('.ttf'))) {
    assert.ok(lista.includes(`assets/fontes/${f}`), `assets/fontes/${f} falta no sw.js`);
  }
});

test('service worker: uma versão inteira por vez, e tudo o que o app busca no CDN guardado', () => {
  const sw = ler('sw.js');
  assert.match(sw, /cache: 'reload'/, 'instala direto do site, sem a cópia velha do navegador');
  assert.ok(!/cache\.put\(req/.test(sw.slice(sw.indexOf('async function doApp'), sw.indexOf('async function guardadoPrimeiro'))), 'não troca arquivos soltos na cópia guardada');
  assert.equal((sw.match(/skipWaiting\(\)/g) || []).length, 1, 'só assume quando a página manda');
  for (const [nome, url] of Object.entries(CDN)) if (nome !== 'threeAddons') assert.ok(sw.includes(`'${url}'`), `${nome} não fica guardado para usar sem internet`);
  for (const js of ['js/inicio.js', 'js/oficina/app.js', 'js/balcao/app.js', 'js/mapas/app.js', 'js/economizar/app.js', 'js/personalizacao/app.js']) assert.match(ler(js), /ligarAtualizacao\(/, js);
});

test('manifest válido com ícones que existem', () => {
  const m = JSON.parse(ler('manifest.webmanifest'));
  assert.equal(m.display, 'standalone');
  assert.equal(m.start_url, './');
  const tamanhos = m.icons.map((i) => i.sizes);
  assert.ok(tamanhos.includes('192x192') && tamanhos.includes('512x512'));
  for (const i of m.icons) assert.ok(existsSync(join(RAIZ, i.src)), i.src);
});

test('bibliotecas do CDN com versão fixa e iguais ao package.json dos testes', () => {
  const pkg = JSON.parse(ler('package.json'));
  const html = PAGINAS.map(ler).join('\n');
  const sw = ler('sw.js');
  const todos = [...Object.values(CDN), ...html.matchAll(/https:\/\/cdn\.jsdelivr\.net\/[^"']+/g), ...sw.matchAll(/https:\/\/cdn\.jsdelivr\.net\/[^"']+/g)].map(String);
  for (const url of todos) {
    const m = /\/npm\/((?:@[^/]+\/)?[^@/]+)@([^/]+)\//.exec(url);
    assert.ok(m, `sem versão: ${url}`);
    assert.match(m[2], /^\d+\.\d+\.\d+$/, `versão não fixa: ${url}`);
    assert.equal(pkg.devDependencies[m[1]], m[2], `${m[1]} difere do package.json`);
  }
});

test('só caminhos relativos (o app pode mudar de endereço)', () => {
  const html = PAGINAS.map(ler).join('\n');
  for (const m of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    const c = m[1];
    if (c.startsWith('#') || c.startsWith('https://cdn.jsdelivr.net/')) continue;
    if (/^https:\/\/www\.openstreetmap\.org\/copyright$/.test(c)) continue; // crédito obrigatório do mapa (link para fora)
    assert.ok(!c.startsWith('/') && !/^https?:/.test(c), `caminho absoluto: ${c}`);
  }
  for (const js of arquivosJs('js')) {
    assert.ok(!/github\.io/.test(ler(js)), `${js} depende do endereço do GitHub Pages`);
  }
});

test('nenhuma "senha" ou segredo no código', () => {
  for (const js of [...arquivosJs('js'), 'sw.js']) {
    // A apiKey do Firebase no config.js só diz qual é o projeto: é pública por natureza, e quem
    // fecha a porta é a regra de acesso (docs/firebase-regras.txt). Só ela passa, e só ali.
    const t = js === 'js/config.js' ? ler(js).replace(/^  apiKey: 'AIza[\w-]{35}',$/m, '') : ler(js);
    assert.ok(!/(api[_-]?key|client_secret|password|senha\s*[:=])/i.test(t), `${js} parece ter segredo`);
  }
  assert.match(ler('js/config.js'), /GOOGLE_CLIENT_ID = '';/);
});
