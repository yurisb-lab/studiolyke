// Teste do app no navegador (Chromium automático), simulando os aparelhos de teste:
//   - "PC de 4 GB" (computador, modo leve automático)
//   - tablet (gavetas)
//   - Galaxy S23 Ultra (celular, toque, aparelho forte)
//   - aparelho fraco (aviso "melhor em outro aparelho")
// As bibliotecas do CDN são servidas do node_modules, nas MESMAS versões fixas.
//
// Uso: npm test   (ou  node testes/navegador/rodar.mjs)

import { createServer } from 'node:http';
import { readFile, readdir, mkdir, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { existsSync, readFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import JSZip from 'jszip';
import { gerarTodos, esfera } from '../gerar-modelos.mjs';
import { gerarColoridos, montarGlb, cuboTexturizado, fracoesRosto } from '../modelos-cor.mjs';
import { VERSAO, VERSAO_BALCAO, VERSAO_MAPAS, VERSAO_ECONOMIZAR, VERSAO_PERSONALIZACAO } from '../../js/config.js';
import { FONTES } from '../../js/base/fontes.js';
import { gravarPng } from '../png.mjs';
import { doMundo } from '../../js/mapas/geo.js';
import { respostaOverpassFalsa, bboxDaConsulta } from '../osm-falso.mjs';
import { ler3mf } from '../../js/base/io/3mf.js';
import { TEMPO_DUPLO } from '../../js/base/ui/gestos.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { todasAsPartes } from '../../js/base/projeto.js';
import { cubinhos } from '../modelos-recorte.mjs';
import { criarMalha } from '../../js/base/malha.js';
import { chaveiroOSS, emPartes, soldada, gravada, placa, comArgola, copiaDosModos, estojo, ponteira, nomeEm, emStl, ligarManifold } from '../ajuda/arquivos.mjs';
import { fazerCopia, lerCopia } from '../../js/personalizacao/copia.js';
import { nuvemFalsa, rotaDaNuvem, LOGIN_FALSO } from '../ajuda/nuvem.mjs';
import { solado, comSulcos, soladoPintado } from '../modelos-sola.mjs';
import { cuboPintadoEstragado, bolaEmPedacos, bonecoPicado, capa, cuboGrade, peca, juntarObjetos, bola, pote } from '../modelos-reparo.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// (rodando blocos ao mesmo tempo, dê uma pasta a cada um: regravar um modelo que outro bloco abriu tira a leitura dele)
const RESULTADOS = process.env.RESULTADOS || join(RAIZ, 'testes', 'resultados');
const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.wasm': 'application/wasm',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
};

// Rodar só algumas partes: SO="histórico" ou SO="seleção|corte" node testes/navegador/rodar.mjs
// (SO="=balcão" roda só a parte com esse nome exato, sem as "balcão: …")
const SO = (process.env.SO || '').toLowerCase();
const rodar = (nome) => !SO || SO.split('|').some((s) => (s[0] === '=' ? nome.toLowerCase() === s.slice(1) : nome.toLowerCase().includes(s)));

// ---------- mini-asserções ----------
let falhas = 0, passou = 0;
function confere(cond, texto, detalhe = '') {
  if (cond) {
    passou++;
    console.log(`  ok  ${texto}`);
  } else {
    falhas++;
    console.log(`  FALHOU  ${texto} ${detalhe}`);
  }
}

// ---------- aba Criar: ler as peças, tocar, clicar e digitar ----------
function ajudasDoCriar(pagina, celular) {
  const livreC = async () => { await pagina.waitForTimeout(150); await pagina.waitForFunction(() => !window.__fatiador.estado.ocupado && window.__fatiador.estado.malha, null, { timeout: 60000 }); await pagina.waitForTimeout(120); };
  const ler = () => pagina.evaluate(() => {
    const f = window.__fatiador, m = f.estado.malha, I = m.indices, P = m.posicoes, h = f.estado.historico;
    const pecas = m.objetos.map((o) => {
      const l = new Map(), min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      let v = 0;
      for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
        for (let k = 0; k < 3; k++) {
          const a = I[t * 3 + k], b = I[t * 3 + ((k + 1) % 3)], q = a < b ? `${a},${b}` : `${b},${a}`;
          l.set(q, (l.get(q) || 0) + (a < b ? 1 : -1));
          for (let e = 0; e < 3; e++) { min[e] = Math.min(min[e], P[a * 3 + e]); max[e] = Math.max(max[e], P[a * 3 + e]); }
        }
        const [a, b, c] = [I[t * 3] * 3, I[t * 3 + 1] * 3, I[t * 3 + 2] * 3];
        v += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6;
      }
      return { nome: o.nome, partes: o.partes.length, furo: o.partes.every((x) => x.subtipo === 'negative_part'), fechada: ![...l.values()].some(Boolean), v: Math.round(v * 10) / 10, min: min.map((x) => Math.round(x * 1000) / 1000), max: max.map((x) => Math.round(x * 1000) / 1000) };
    });
    return { pecas, escolhidas: [...f.estado.pecas.escolhidas], armada: f.estado.criar.armada, rotulo: h.posicao ? h.passos[h.posicao - 1].rotulo : '', passos: h.posicao, avisos: [...document.querySelectorAll('#avisos .aviso')].map((a) => a.textContent) };
  });
  const tocar = async (x, y) => { if (celular) await pagina.touchscreen.tap(x, y); else await pagina.mouse.click(x, y); };
  const clicar = (sel2) => pagina.evaluate((s2) => { const b = document.querySelector(s2); if (!b) throw new Error(`não achei ${s2}`); if (b.disabled) throw new Error(`apagado: ${s2}`); b.click(); }, sel2);
  const campo = async (sel2, v) => { await pagina.evaluate(() => window.__fatiador.tela.lado && document.activeElement.blur()); await pagina.evaluate(([s2, valor]) => { const i = document.querySelector(s2); if (!i) throw new Error(`não achei ${s2}`); i.value = valor; i.dispatchEvent(new Event('change', { bubbles: true })); }, [sel2, String(v)]); await livreC(); };
  const usar = async (id) => { await pagina.evaluate((x) => window.__fatiador.tela.usar(x), id); await pagina.waitForTimeout(200); };
  return { livreC, ler, tocar, clicar, campo, usar };
}

// ---------- servidor local ----------
// controle (opcional): { travado: não responde nada; mudar(caminho, texto): outro conteúdo }
function servidor(controle = {}) {
  const srv = createServer(async (req, res) => {
    if (controle.travado) return; // Wi-Fi conectado que não responde
    try {
      let caminho = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (caminho.endsWith('/')) caminho += 'index.html';
      const arquivo = join(RAIZ, caminho);
      if (!arquivo.startsWith(RAIZ)) throw new Error('fora');
      let dados = await readFile(arquivo);
      if (controle.mudar && /\.(js|html)$/.test(arquivo)) dados = controle.mudar(caminho, dados.toString('utf8'));
      // (como no GitHub Pages: o navegador guarda por 10 minutos)
      res.writeHead(200, { 'content-type': TIPOS[extname(arquivo)] || 'application/octet-stream', ...(controle.mudar ? { 'cache-control': 'max-age=600' } : {}) });
      res.end(dados);
    } catch {
      res.writeHead(404);
      res.end('não achei');
    }
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv)));
}

// ---------- CDN -> node_modules ----------
const errosCdn = [];
async function rotaCdn(route) {
  const url = new URL(route.request().url());
  const m = /^\/npm\/((?:@[^/]+\/)?[^@/]+)@([^/]+)\/(.*)$/.exec(url.pathname);
  if (!m) { errosCdn.push(url.href); return route.abort(); }
  const [, nome, versao, resto] = m;
  if (nome === 'firebase') return route.fulfill({ status: 200, body: LOGIN_FALSO[resto.split('/')[0]], headers: { 'content-type': 'text/javascript; charset=utf-8', 'access-control-allow-origin': '*' } });
  const pkg = JSON.parse(readFileSync(join(RAIZ, 'node_modules', nome, 'package.json'), 'utf8'));
  if (pkg.version !== versao) {
    errosCdn.push(`${nome}@${versao} (node_modules tem ${pkg.version})`);
    return route.fulfill({ status: 404, body: 'versão diferente' });
  }
  const arquivo = join(RAIZ, 'node_modules', nome, resto);
  if (!existsSync(arquivo)) { errosCdn.push(url.href); return route.fulfill({ status: 404 }); }
  return route.fulfill({
    status: 200,
    body: readFileSync(arquivo),
    headers: { 'content-type': arquivo.endsWith('.wasm') ? 'application/wasm' : arquivo.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8', 'access-control-allow-origin': '*' },
  });
}

// ---------- serviços de fora dos Mapas (falsos: os testes não usam a internet) ----------
// Ladrilhos do mapa: um cinza liso. Busca: respostas guardadas aqui. Relevo: uma "serra"
// de mentira (pico de 900 m no centro padrão, mar a leste), no formato terrarium.
const servicosMapa = { travarOsm: false, travarRelevo: false, ladrilhos: 0, buscas: [], relevo: 0, falharRelevo: false, osm: 0, osmFalso: false, falharOsm: false, consultas: [] };
let pngCinza = null;
const pngsRelevo = new Map();
function alturaFalsa(lat, lon) {
  if (lon > -38.69) return -20; // mar
  const dx = (lon + 38.712) * 111320 * Math.cos(lat * Math.PI / 180), dy = (lat + 3.872) * 110574;
  return 50 + 850 * Math.exp(-(dx * dx + dy * dy) / (2 * 3000 * 3000));
}
function ladrilhoRelevo(z, x, y) {
  const chave = `${z}/${x}/${y}`;
  if (pngsRelevo.has(chave)) return pngsRelevo.get(chave);
  const rgba = new Uint8Array(256 * 256 * 4);
  const n = 2 ** z;
  for (let j = 0; j < 256; j++) {
    for (let i = 0; i < 256; i++) {
      const [lat, lon] = doMundo((x + (i + 0.5) / 256) / n, (y + (j + 0.5) / 256) / n);
      const v = alturaFalsa(lat, lon) + 32768;
      const o = (j * 256 + i) * 4;
      rgba[o] = Math.floor(v / 256); rgba[o + 1] = Math.floor(v) % 256; rgba[o + 2] = Math.floor((v - Math.floor(v)) * 256); rgba[o + 3] = 255;
    }
  }
  const png = gravarPng(256, 256, rgba);
  pngsRelevo.set(chave, png);
  return png;
}
const RESPOSTAS_BUSCA = {
  maranguape: [
    { lat: '-3.8914', lon: '-38.6853', name: 'Maranguape', addresstype: 'municipality', display_name: 'Maranguape, Região Geográfica Imediata de Fortaleza, Ceará, Brasil',
      boundingbox: ['-4.0432', '-3.7458', '-38.8371', '-38.5366'],
      geojson: { type: 'Polygon', coordinates: [[[-38.80, -3.98], [-38.62, -3.99], [-38.55, -3.88], [-38.60, -3.76], [-38.74, -3.75], [-38.83, -3.85], [-38.80, -3.98]]] } },
    { lat: '-3.8740', lon: '-38.7140', name: 'Serra de Maranguape', addresstype: 'peak', display_name: 'Serra de Maranguape, Maranguape, Ceará, Brasil',
      boundingbox: ['-3.874', '-3.874', '-38.714', '-38.714'] },
  ],
  jericoacoara: [
    { lat: '-2.7975', lon: '-40.5137', name: 'Jericoacoara', addresstype: 'village', display_name: 'Jericoacoara, Jijoca de Jericoacoara, Ceará, Brasil',
      boundingbox: ['-2.8100', '-2.7850', '-40.5300', '-40.4950'] },
  ],
};
/**
 * Ladrilho do mapa de mentira, com as cores de um mapa do OpenStreetMap: fundo creme, mata,
 * plantação, açude, uma estrada, ruas brancas e um texto preto (Mapas v0.0.7: as cores
 * principais dele viram os filamentos).
 */
const CORES_LADRILHO = { creme: [242, 239, 233], mata: [173, 209, 158], plantacao: [238, 240, 213], agua: [170, 211, 223], estrada: [249, 178, 156], branco: [255, 255, 255], preto: [0, 0, 0] };
function ladrilhoMapa() {
  const rgba = new Uint8Array(256 * 256 * 4);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      let c = CORES_LADRILHO.creme;
      if (x < 100) c = CORES_LADRILHO.mata;
      else if (y > 180) c = CORES_LADRILHO.plantacao;
      if (x > 150 && x < 230 && y > 30 && y < 110) c = CORES_LADRILHO.agua;
      if (Math.abs(y - 140) < 6) c = CORES_LADRILHO.estrada;
      if (Math.abs(x - 128) < 2) c = CORES_LADRILHO.branco;
      if (y > 10 && y < 16 && x > 110 && x < 140) c = CORES_LADRILHO.preto;
      const o = (y * 256 + x) * 4;
      rgba[o] = c[0]; rgba[o + 1] = c[1]; rgba[o + 2] = c[2]; rgba[o + 3] = 255;
    }
  }
  return gravarPng(256, 256, rgba);
}
async function rotasServicosMapa(contexto) {
  await contexto.route('https://tile.openstreetmap.org/**', (route) => {
    servicosMapa.ladrilhos++;
    if (!pngCinza) pngCinza = ladrilhoMapa();
    return route.fulfill({ status: 200, body: Buffer.from(pngCinza), headers: { 'content-type': 'image/png', 'access-control-allow-origin': '*' } });
  });
  await contexto.route('https://nominatim.openstreetmap.org/**', (route) => {
    const q = (new URL(route.request().url()).searchParams.get('q') || '').toLowerCase();
    servicosMapa.buscas.push(route.request().url());
    const chave = Object.keys(RESPOSTAS_BUSCA).find((k) => q.includes(k));
    return route.fulfill({ status: 200, body: JSON.stringify(chave ? RESPOSTAS_BUSCA[chave] : []), headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } });
  });
  await contexto.route('https://s3.amazonaws.com/elevation-tiles-prod/**', (route) => {
    const m = /terrarium\/(\d+)\/(\d+)\/(\d+)\.png$/.exec(new URL(route.request().url()).pathname);
    if (!m || servicosMapa.falharRelevo) return route.abort();
    if (servicosMapa.travarRelevo) return undefined; // não responde nunca
    servicosMapa.relevo++;
    return route.fulfill({ status: 200, body: Buffer.from(ladrilhoRelevo(+m[1], +m[2], +m[3])), headers: { 'content-type': 'image/png', 'access-control-allow-origin': '*' } });
  });
  // Overpass (M2b): vazio até o teste ligar a resposta de mentira (açude, lagoa, rio, verde…)
  const overpass = (route) => {
    if (servicosMapa.falharOsm) return route.abort();
    if (servicosMapa.travarOsm) return undefined; // não responde nunca
    const corpo = route.request().postData() || '';
    const q = decodeURIComponent(corpo.replace(/^data=/, '').replace(/\+/g, ' '));
    servicosMapa.osm++;
    servicosMapa.consultas.push(q);
    const bbox = bboxDaConsulta(q);
    const json = servicosMapa.osmFalso && bbox ? respostaOverpassFalsa(bbox, { ruas: /highway/.test(q) }) : { elements: [] };
    return route.fulfill({ status: 200, body: JSON.stringify(json), headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } });
  };
  await contexto.route('https://overpass-api.de/**', overpass);
  await contexto.route('https://overpass.private.coffee/**', overpass);
}

// ---------- simulação de aparelho ----------
function scriptAparelho({ memoria, gpu }) {
  return `(() => {
    Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: () => ${JSON.stringify(memoria)}, configurable: true });
    const GPU = ${JSON.stringify(gpu)};
    for (const C of [self.WebGLRenderingContext, self.WebGL2RenderingContext]) {
      if (!C) continue;
      const orig = C.prototype.getParameter;
      C.prototype.getParameter = function (p) {
        if (p === 0x9246) return GPU;
        if (p === 0x9245) return 'Teste';
        return orig.call(this, p);
      };
    }
  })();`;
}

const APARELHOS = {
  pc4gb: {
    nome: 'PC de 4 GB',
    contexto: { viewport: { width: 1366, height: 768 } },
    sim: { memoria: 4, gpu: 'ANGLE (Intel, Intel(R) HD Graphics 520 Direct3D11 vs_5_0 ps_5_0, D3D11)' },
  },
  tablet: {
    nome: 'tablet',
    contexto: { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
    sim: { memoria: 8, gpu: 'Mali-G78' },
  },
  s23: {
    nome: 'Galaxy S23 Ultra',
    contexto: {
      viewport: { width: 384, height: 824 },
      deviceScaleFactor: 3.75,
      isMobile: true,
      hasTouch: true,
      userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    },
    sim: { memoria: 8, gpu: 'Adreno (TM) 740' },
  },
  fraco: {
    nome: 'aparelho fraco',
    contexto: { viewport: { width: 1280, height: 720 } },
    sim: { memoria: 2, gpu: 'ANGLE (Intel, Intel(R) HD Graphics Direct3D9Ex)' },
  },
};

async function abrirApp(navegador, base, aparelho, pagina0 = 'oficina.html') {
  const contexto = await navegador.newContext({ ...aparelho.contexto, serviceWorkers: 'block' });
  await contexto.route('https://cdn.jsdelivr.net/**', rotaCdn);
  await rotasServicosMapa(contexto);
  await contexto.addInitScript(scriptAparelho(aparelho.sim));
  const pagina = await contexto.newPage();
  const erros = [];
  pagina.on('pageerror', (e) => erros.push(String(e)));
  pagina.on('console', (m) => { if (m.type() === 'error') erros.push(m.text()); });
  pagina.on('worker', (w) => w.on('console', (m) => { if (m.type() === 'error') erros.push(`worker: ${m.text()}`); }));
  await pagina.goto(base + pagina0, { waitUntil: 'load' });
  await pagina.waitForFunction(() => document.documentElement.dataset.pronto === 'sim' || (document.getElementById('erro-inicio') && !document.getElementById('erro-inicio').hidden), null, { timeout: 30000 });
  return { contexto, pagina, erros };
}

/**
 * Desde o bloco 1.15 cada controle mora na ferramenta (aba de cima) ou na aba da direita
 * dele. Os testes de cada função continuam tocando no controle de verdade: se ele estiver
 * em outra aba, o app o mostra antes (o mesmo caminho dos atalhos "ver" e "simplificar").
 * Quem testa a navegação com cliques, aba por aba, é a parte "abas".
 */
const NO_CONTROLE = ['click', 'tap', 'fill', 'check', 'uncheck', 'selectOption', 'press', 'focus', 'scrollIntoViewIfNeeded'];
const mostrarEscondido = (els) => {
  const el = els[0], tela = window.__fatiador && window.__fatiador.tela;
  if (!el || !tela || el.getClientRects().length || !el.closest('#gaveta, #menu-arquivo, #fita')) return;
  tela.mostrar(el);
};
async function mostrarAntesDeTocar(navegador) {
  const contexto = await navegador.newContext();
  const pagina = await contexto.newPage();
  const daPagina = Object.getPrototypeOf(pagina), doLocator = Object.getPrototypeOf(pagina.locator('body'));
  await contexto.close();
  const revelar = (loc) => loc.evaluateAll(mostrarEscondido).catch(() => {});
  for (const nome of NO_CONTROLE) {
    const antes = daPagina[nome], antesL = doLocator[nome];
    if (antes) daPagina[nome] = async function comAba(seletor, ...resto) { await revelar(this.locator(seletor)); return antes.call(this, seletor, ...resto); };
    doLocator[nome] = async function comAba(...resto) { await revelar(this); return antesL.apply(this, resto); };
  }
}

/** Tablet e celular: abre o painel na aba Ajustes, com o dedo (se já não estiver nela). */
async function abrirAjustes(pagina) {
  if (await visivelNaTela(pagina, '#abrir-painel') && await pagina.getAttribute('#abrir-painel', 'aria-expanded') === 'false') await pagina.locator('#abrir-painel').tap();
  if (!(await visivelNaTela(pagina, '#painel-ferramentas'))) await pagina.locator('#trilho [data-lado="ajustes"]').tap();
  await pagina.waitForTimeout(350);
}

/** Abre uma aba da direita com o dedo. */
async function abrirLado(pagina, lado) {
  if (await visivelNaTela(pagina, '#abrir-painel') && await pagina.getAttribute('#abrir-painel', 'aria-expanded') === 'false') await pagina.locator('#abrir-painel').tap();
  const b = pagina.locator(`#trilho [data-lado="${lado}"]`);
  if (await b.getAttribute('aria-pressed') !== 'true') await b.tap();
}

async function abrirModelo(pagina, caminho, { esperarDialogo = false } = {}) {
  const t0 = Date.now();
  await pagina.setInputFiles('#entrada-arquivo', caminho);
  if (esperarDialogo) return;
  await esperarCarregar(pagina, caminho.split(/[\\/]/).pop());
  return Date.now() - t0;
}

async function esperarCarregar(pagina, nome = null) {
  await pagina.waitForFunction((n) => {
    const e = window.__fatiador.estado;
    const certo = e.malha && (!n || e.malha.nome === n);
    return !e.ocupado && (certo || document.querySelector('.aviso-rapido.erro'));
  }, nome, { timeout: 120000 });
  await pagina.waitForTimeout(100);
}

const estado = (pagina) => pagina.evaluate(() => {
  const e = window.__fatiador.estado;
  return {
    modoLeve: e.perfil.modoLeve,
    limiteTela: e.perfil.limiteTela,
    nivel: e.capacidade.nivel,
    triangulos: e.malha ? e.malha.indices.length / 3 : 0,
    naTela: e.tela ? e.tela.indices.length / 3 : (e.malha ? e.malha.indices.length / 3 : 0),
    temTela: !!e.tela,
    objetos: e.malha ? e.malha.objetos.map((o) => o.nome) : [],
    avisos: e.malha ? e.malha.avisos : [],
    original: e.malha ? e.malha.trianguloOriginal : 0,
    heapMB: performance.memory ? performance.memory.usedJSHeapSize / 1048576 : null,
    // heap do JS + typed arrays da malha (que ficam fora do heap)
    totalMB: (performance.memory ? performance.memory.usedJSHeapSize : 0) / 1048576
      + ((e.malha ? e.malha.posicoes.byteLength + e.malha.indices.byteLength : 0)
      + (e.tela ? (e.tela.posicoes ? e.tela.posicoes.byteLength : 0) + e.tela.indices.byteLength
        + (e.tela.detalhe ? e.tela.detalhe.posicoes.byteLength : 0) : 0)) / 1048576,
    pintura: e.malha && e.malha.pinturaCor ? e.malha.pinturaCor.resumo : null,
    pedacosNaTela: e.tela && e.tela.detalhe ? e.tela.detalhe.posicoes.length / 9 : 0,
    erroVisivel: document.querySelector('.aviso-rapido.erro')?.textContent || '',
  };
});

/** Desenha agora e conta pixels que não são o fundo (a peça apareceu?). */
const pixelsDaPeca = (pagina) => pagina.evaluate(() => {
  const v = window.__fatiador.visualizador;
  const gl = v.renderer.getContext();
  v.renderer.render(v.cena, v.camera);
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
  const px = new Uint8Array(4);
  let claros = 0;
  for (let i = 1; i < 20; i++) {
    for (let j = 1; j < 20; j++) {
      gl.readPixels(Math.floor((w * i) / 20), Math.floor((h * j) / 20), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      if (px[0] > 110 && px[1] > 110 && px[2] > 110) claros++;
    }
  }
  return claros;
});

const camera = (pagina) => pagina.evaluate(() => {
  const v = window.__fatiador.visualizador;
  const p = v.camera.position, t = v.controles.target;
  return { p: [p.x, p.y, p.z], t: [t.x, t.y, t.z], d: p.distanceTo(t) };
});

/**
 * Clique/toque rápido na peça (a varinha): o app espera um instante para saber
 * se vem um segundo toque (o toque duplo centraliza a vista).
 */
async function clicarNaPeca(pagina, x, y) {
  await pagina.mouse.click(x, y);
  await pagina.waitForTimeout(TEMPO_DUPLO + 80);
}
async function tocarNaPeca(pagina, x, y) {
  await pagina.touchscreen.tap(x, y);
  await pagina.waitForTimeout(TEMPO_DUPLO + 80);
}

/** Espera a transição da câmera (enquadrar, vistas, duplo toque) terminar. */
const esperarCamera = (pagina) => pagina.waitForFunction(() => !window.__fatiador.visualizador.animando, null, { timeout: 3000 });

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Alvos de toque visíveis menores que 44 px. */
const alvosPequenos = (pagina) => pagina.evaluate(() => {
  const ruins = [];
  for (const el of document.querySelectorAll('button, select, [role="menuitem"], input:not([hidden])')) {
    const r = el.getBoundingClientRect();
    const st = getComputedStyle(el);
    if (r.width === 0 || r.height === 0 || st.visibility === 'hidden') continue;
    if (r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) continue;
    if (r.width < 43.5 || r.height < 43.5) ruins.push(`${el.textContent.trim().slice(0, 20) || el.getAttribute('aria-label')} ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  return ruins;
});

const visivelNaTela = (pagina, seletor) => pagina.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el || el.hidden) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1 && getComputedStyle(el).display !== 'none';
}, seletor);

// ---------- exportação ----------
/** Faz a ação que exporta, espera o download e devolve o arquivo baixado. */
async function exportar(pagina, acao) {
  const [download] = await Promise.all([
    pagina.waitForEvent('download', { timeout: 300000 }),
    acao(),
  ]);
  const nome = download.suggestedFilename();
  const caminho = join(RESULTADOS, nome);
  await download.saveAs(caminho);
  await pagina.waitForFunction(() => !window.__fatiador.estado.ocupado && window.__fatiador.estado.malha, null, { timeout: 60000 });
  return { nome, buffer: readFileSync(caminho) };
}

/** O XML abre sem erro no leitor estrito do navegador? Devolve '' ou o erro. */
const erroXml = (pagina, texto) => pagina.evaluate((t) => {
  const d = new DOMParser().parseFromString(t, 'application/xml');
  const e = d.getElementsByTagName('parsererror')[0];
  return e ? e.textContent.slice(0, 200) : '';
}, texto);

async function conferirXml(pagina, buffer, rotulo) {
  const zip = await JSZip.loadAsync(buffer, { checkCRC32: true });
  const erros = [];
  for (const c of ['3D/3dmodel.model', 'Metadata/model_settings.config', '[Content_Types].xml', '_rels/.rels']) {
    const e = await erroXml(pagina, await zip.file(c).async('string'));
    if (e) erros.push(`${c}: ${e}`);
  }
  confere(erros.length === 0, `${rotulo}: XML válido no leitor estrito do navegador`, erros.join(' | '));
  return zip;
}

/** Impressão digital da pintura inteira (para conferir "igual letra por letra"). */
const assinaturaPintura = (pagina) => pagina.evaluate(() => {
  const c = window.__fatiador.estado.malha.pinturaCor;
  if (!c) return 'sem';
  let h = 2166136261;
  for (const a of [c.codigos, c.inicio]) for (let i = 0; i < a.length; i++) h = Math.imul(h ^ a[i], 16777619);
  return `${c.codigos.length}:${c.inicio.length}:${h >>> 0}`;
});

/** Espera o app terminar o que está fazendo (desfazer, refazer…). */
async function esperarLivre(pagina) {
  await pagina.waitForTimeout(50);
  await pagina.waitForFunction(() => !window.__fatiador.estado.ocupado && window.__fatiador.estado.malha, null, { timeout: 120000 });
  await pagina.waitForTimeout(50);
}

/** Ponto da tela (clientX, clientY) de um ponto do modelo (mm). */
const naTela = (pagina, ponto) => pagina.evaluate((p) => {
  const v = window.__fatiador.visualizador;
  const V = v.camera.position.constructor;
  const q = new V(p[0], p[1], p[2]).add(v.grupoModelo.position).project(v.camera);
  const r = v.renderer.domElement.getBoundingClientRect();
  return { x: r.left + (q.x + 1) / 2 * r.width, y: r.top + (1 - q.y) / 2 * r.height };
}, ponto);

/** Centro do topo de um objeto (o ponto mais alto do meio dele). */
async function pontoDoTopo(pagina, objeto) {
  const p = await pagina.evaluate((io) => {
    const m = window.__fatiador.estado.malha;
    const o = m.objetos[io];
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
      for (let k = 0; k < 3; k++) {
        const v = m.indices[t * 3 + k] * 3;
        x0 = Math.min(x0, m.posicoes[v]); x1 = Math.max(x1, m.posicoes[v]);
        y0 = Math.min(y0, m.posicoes[v + 1]); y1 = Math.max(y1, m.posicoes[v + 1]);
        z1 = Math.max(z1, m.posicoes[v + 2]);
      }
    }
    return [(x0 + x1) / 2 + (x1 - x0) * 0.3, (y0 + y1) / 2 + (y1 - y0) * 0.3, z1];
  }, objeto);
  return naTela(pagina, p);
}

/** Caixa (na tela) do topo de um objeto. */
async function caixaNaTela(pagina, objeto) {
  const cantos = await pagina.evaluate((io) => {
    const m = window.__fatiador.estado.malha;
    const o = m.objetos[io];
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
      for (let k = 0; k < 3; k++) {
        const v = m.indices[t * 3 + k] * 3;
        x0 = Math.min(x0, m.posicoes[v]); x1 = Math.max(x1, m.posicoes[v]);
        y0 = Math.min(y0, m.posicoes[v + 1]); y1 = Math.max(y1, m.posicoes[v + 1]);
        z1 = Math.max(z1, m.posicoes[v + 2]);
      }
    }
    return [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  }, objeto);
  const pts = [];
  for (const c of cantos) pts.push(await naTela(pagina, c));
  return { x0: Math.min(...pts.map((p) => p.x)), x1: Math.max(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), y1: Math.max(...pts.map((p) => p.y)) };
}

/** Um ponto da pintura de cor "estado" (pintura fina) no topo de um objeto. */
async function pontoDaCor(pagina, objeto, estadoCor) {
  const p = await pagina.evaluate(async ([io, e]) => {
    const { pedacos } = await import('./js/base/io/pintura-bambu.js');
    const { corSimples } = await import('./js/base/pintura.js');
    const m = window.__fatiador.estado.malha;
    const o = m.objetos[io];
    const cor = m.pinturaCor;
    let melhor = null;
    for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
      if (corSimples(cor, t) !== -1) continue;
      const v = (k) => { const q = m.indices[t * 3 + k] * 3; return [m.posicoes[q], m.posicoes[q + 1], m.posicoes[q + 2]]; };
      pedacos(cor.codigos, cor.inicio[t], cor.inicio[t + 1], v(0), v(1), v(2), (es, x0, y0, z0, x1, y1, z1, x2, y2, z2) => {
        const a = Math.abs((x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0));
        const z = (z0 + z1 + z2) / 3;
        if (es === e && (!melhor || z > melhor.z + 1e-6 || (Math.abs(z - melhor.z) < 1e-6 && a > melhor.a))) melhor = { p: [(x0 + x1 + x2) / 3, (y0 + y1 + y2) / 3, z], z, a };
      });
    }
    return melhor && melhor.p;
  }, [objeto, estadoCor]);
  return naTela(pagina, p);
}

/** Espera (até 3 s) a seleção ter n triângulos: com o computador ocupado a varinha pode demorar. */
const esperarTriangulosSelecionados = (pagina, n) => pagina.waitForFunction((k) => {
  const r = window.__fatiador.estado.sel.resumo;
  return !!r && r.triangulos === k;
}, n, { timeout: 3000 }).catch(() => {});

const infoSelecao = (pagina) => pagina.evaluate(() => {
  const f = window.__fatiador;
  const r = f.estado.sel.resumo;
  const m = f.estado.malha, sel = f.estado.sel.mascara;
  let fundo = false;
  const objetos = new Set();
  if (sel) {
    for (let t = 0; t < sel.length; t++) {
      if (!sel[t]) continue;
      const i = m.indices, p = m.posicoes;
      const a = i[t * 3] * 3, b = i[t * 3 + 1] * 3, c = i[t * 3 + 2] * 3;
      const nz = (p[b] - p[a]) * (p[c + 1] - p[a + 1]) - (p[b + 1] - p[a + 1]) * (p[c] - p[a]);
      if (nz < -1e-9 && Math.max(p[a + 2], p[b + 2], p[c + 2]) - Math.min(p[a + 2], p[b + 2], p[c + 2]) < 1e-6) fundo = true;
      objetos.add(m.objetos.findIndex((o) => t >= o.primeiroTriangulo && t < o.primeiroTriangulo + o.numTriangulos));
    }
  }
  return { triangulos: r ? r.triangulos : 0, pedacos: r ? r.pedacos : 0, destacados: f.visualizador.triangulosDestacados(), fundo, objetos: [...objetos].join() };
});

const coresNaTela = (pagina) => pagina.evaluate(() => window.__fatiador.visualizador.coresNaTela().map((c) => c.cor));

// ---------- toque (Chrome DevTools Protocol) ----------
async function toque(cdp, tipo, pontos) {
  await cdp.send('Input.dispatchTouchEvent', {
    type: tipo,
    touchPoints: pontos.map(([x, y], id) => ({ x, y, id, radiusX: 4, radiusY: 4, force: 1 })),
  });
}

async function arrastarDedos(cdp, inicio, fim, passos = 12) {
  await toque(cdp, 'touchStart', inicio);
  for (let k = 1; k <= passos; k++) {
    const f = k / passos;
    await toque(cdp, 'touchMove', inicio.map(([x, y], i) => [x + (fim[i][0] - x) * f, y + (fim[i][1] - y) * f]));
  }
  await toque(cdp, 'touchEnd', []);
}

// ======================================================================


// ---------- conserto da malha (1.11a) ----------
/** Grava uma malha de teste como 3MF na pasta de resultados e devolve o caminho. */
async function gravarModeloDeTeste(malha, nome) {
  const r = await gravar3mf(malha);
  const caminho = join(RESULTADOS, nome);
  await writeFile(caminho, Buffer.concat(r.pedacos.map((p) => Buffer.from(p.buffer, p.byteOffset, p.length))));
  return caminho;
}

/** Etapa 3.3c: no Pôr de pé, o desenho que o corte apagaria é pintado na face lisa. */
async function testarDesenhoDaSola(pagina, nome, arquivos, { toque = false } = {}) {
  const apertar = async (sel) => { const l = pagina.locator(sel).first(); await l.scrollIntoViewIfNeeded(); await (toque ? l.tap() : l.click()); await pagina.waitForTimeout(150); };
  const painel = () => pagina.evaluate(() => {
    const c = document.getElementById('caixa-sola'), s = window.__fatiador.estado.corte.sola;
    const ativo = (g) => { const b = c && c.querySelector(`[data-sola-${g}][aria-pressed="true"]`); return b ? b.textContent.trim() : ''; };
    const tela = document.getElementById('sola-desenho'), cores = {};
    if (tela) { const d = tela.getContext('2d').getImageData(0, 0, tela.width, tela.height).data; for (let k = 0; k < d.length; k += 4) if (d[k + 3]) { const h = [d[k], d[k + 1], d[k + 2]].join(); cores[h] = (cores[h] || 0) + 1; } }
    return { ha: !!c, tipo: ativo('tipo'), parte: ativo('parte'), filamento: ativo('filamento'), travados: c ? [...c.querySelectorAll('button:disabled')].map((b) => b.textContent.trim()) : [], cores, corte: window.__fatiador.estado.corte.apoio && window.__fatiador.estado.corte.apoio.corte, sola: s && s.achado.relevo };
  });
  // área da face da mesa por filamento e o rótulo do último passo
  const face = () => pagina.evaluate(async () => {
    const { pedacos } = await import('./js/base/io/pintura-bambu.js');
    const f = window.__fatiador, m = f.estado.malha, P = m.posicoes, I = m.indices, c = m.pinturaCor, areas = {};
    let z0 = Infinity;
    for (let k = 2; k < P.length; k += 3) z0 = Math.min(z0, P[k]);
    for (let t = 0; t < I.length / 3; t++) {
      const q = [0, 1, 2].map((e) => [P[I[t * 3 + e] * 3], P[I[t * 3 + e] * 3 + 1], P[I[t * 3 + e] * 3 + 2]]);
      if (q.some((x) => x[2] > z0 + 1e-4)) continue;
      const um = (e, ax, ay, az, bx, by, bz, cx, cy) => { areas[e] = (areas[e] || 0) + Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) / 2; };
      if (c && c.inicio[t + 1] > c.inicio[t]) pedacos(c.codigos, c.inicio[t], c.inicio[t + 1], ...q, um); else um(0, ...q[0], ...q[1], ...q[2]);
    }
    const p = f.estado.historico.passos[f.estado.historico.passos.length - 1];
    return { areas, passo: p && p.tipo, sola: p && p.params.sola };
  });
  const entrar = async (arquivo) => {
    await abrirModelo(pagina, arquivo);
    if (toque) await abrirAjustes(pagina);
    await apertar('[data-corte-modo="pe"]');
    if (toque) { await abrirAjustes(pagina); await pagina.waitForTimeout(400); }
  };
  const quase = (a, b, tol) => Math.abs((a || 0) - b) <= tol;

  // sola pintada: as cores já vêm escolhidas
  await entrar(arquivos.pintada);
  let p = await painel();
  confere(p.ha && p.corte > 0.005 && p.tipo === 'Cores' && Object.keys(p.cores).length === 3 && p.travados.join() === 'Relevo',
    `${nome}: sola pintada: "Cores" já vem escolhido, com a miniatura nas 3 cores (corte ${p.corte} mm)`, JSON.stringify(p));
  await pagina.locator('#caixa-sola').scrollIntoViewIfNeeded();
  await pagina.screenshot({ path: join(RESULTADOS, `sola-cores-${toque ? 'celular' : 'pc'}.png`) });
  if (toque) { const pequenos = await alvosPequenos(pagina); confere(pequenos.length === 0, 'S23: botões com 44 px ou mais', pequenos.join(', ')); }
  await apertar('#conteudo-corte [data-pe-aplicar]');
  await esperarLivre(pagina);
  let f = await face();
  confere(f.passo === 'por-de-pe' && f.sola && f.sola.tipo === 'cores' && quase(f.areas[2], 113, 8) && f.areas[3] > 20,
    `${nome}: aplicar: a face lisa fica com as cores da sola`, JSON.stringify(f));
  confere(/desenho da sola/.test(await pagina.textContent('#avisos')), `${nome}: o aviso conta que pintou o desenho`);
  await pagina.evaluate(() => { const v = window.__fatiador.visualizador, c = v.camera, a = v.controles.target; c.position.set(a.x + 5, a.y - 25, a.z - 75); v.controles.update(); v.desenhar(); });
  await pagina.waitForTimeout(500);
  await pagina.screenshot({ path: join(RESULTADOS, `sola-cores-pronta-${toque ? 'celular' : 'pc'}.png`) });

  // sola com sulcos, já firme: sem corte não há o que escolher; com 1 mm aparece o relevo
  await entrar(arquivos.sulcos);
  p = await painel();
  confere(!p.ha, `${nome}: sem corte não aparece "Desenho da sola"`, JSON.stringify(p));
  await pagina.fill('#corte-pe-mm', '1');
  await pagina.locator('#corte-pe-mm').blur();
  await pagina.waitForTimeout(400);
  p = await painel();
  confere(p.ha && p.tipo === 'Apagar' && p.travados.join() === 'Cores' && Object.keys(p.cores).length === 1, `${nome}: sulcos: vem "Apagar" (a face lisa de sempre)`, JSON.stringify(p));
  await apertar('[data-sola-tipo="relevo"]');
  p = await painel();
  confere(p.tipo === 'Relevo' && p.parte === 'Os sulcos' && Object.keys(p.cores).length === 2, `${nome}: "Relevo" mostra os sulcos pintados na miniatura`, JSON.stringify(p));
  await apertar('[data-sola-filamento="3"]');
  p = await painel();
  confere(p.filamento === '3' && !!p.cores['59,130,196'], `${nome}: o filamento escolhido aparece na miniatura`, JSON.stringify(p));
  await pagina.locator('#caixa-sola').scrollIntoViewIfNeeded();
  await pagina.screenshot({ path: join(RESULTADOS, `sola-relevo-${toque ? 'celular' : 'pc'}.png`) });
  if (toque) { const pequenos = await alvosPequenos(pagina); confere(pequenos.length === 0, 'S23: botões com 44 px ou mais', pequenos.join(', ')); }
  await pagina.fill('#corte-pe-mm', '0.8');
  await pagina.locator('#corte-pe-mm').blur();
  await pagina.waitForTimeout(400);
  p = await painel();
  confere(p.tipo === 'Relevo' && p.filamento === '3', `${nome}: mudar o corte não perde a escolha`, JSON.stringify(p));
  await apertar('#conteudo-corte [data-pe-aplicar]');
  await esperarLivre(pagina);
  f = await face();
  confere(f.sola && f.sola.filamento === 3 && quase(f.areas[3], 300, 30), `${nome}: a face lisa ganha os sulcos em cor`, JSON.stringify(f));
  const cod = await pagina.evaluate(() => window.__fatiador.estado.malha.pinturaCor.codigos.length);
  await pagina.keyboard.press('Escape');
  await pagina.evaluate(() => { document.activeElement && document.activeElement.blur(); });
  await pagina.keyboard.press('Control+z');
  await esperarLivre(pagina);
  confere(await pagina.evaluate(() => !window.__fatiador.estado.malha.pinturaCor), `${nome}: desfazer tira o desenho`);
  await pagina.keyboard.press('Control+y');
  await esperarLivre(pagina);
  confere(await pagina.evaluate((n) => (window.__fatiador.estado.malha.pinturaCor || { codigos: [] }).codigos.length === n, cod), `${nome}: refazer dá o mesmo desenho`);
}

/** Cada parte fechada (toda aresta em 2 triângulos, em sentidos opostos)? Devolve as arestas ruins. */
function arestasRuins(m) {
  let ruins = 0;
  for (const { parte } of todasAsPartes(m)) {
    const ar = new Map();
    for (let t = parte.primeiroTriangulo; t < parte.primeiroTriangulo + parte.numTriangulos; t++) {
      for (let k = 0; k < 3; k++) {
        const a = m.indices[t * 3 + k], b = m.indices[t * 3 + (k + 1) % 3];
        const chave = a < b ? `${a},${b}` : `${b},${a}`;
        const x = ar.get(chave) || [0, 0];
        x[0]++; x[1] += a < b ? 1 : -1;
        ar.set(chave, x);
      }
    }
    for (const [, x] of ar) if (x[0] !== 2 || x[1] !== 0) ruins++;
  }
  return ruins;
}

const estadoConserto = (pagina) => pagina.evaluate(() => {
  const f = window.__fatiador, c = f.estado.conserto;
  const aviso = document.getElementById('aviso-malha');
  return {
    temDiag: !!c.diag, valido: c.valido, previa: !!c.previa, vendo: c.vendo, ver: c.ver,
    itens: c.diag ? f.conserto.itens(c.diag).map((i) => i.chave) : [],
    bambu: c.diag ? c.diag.bambuPedeReparo : null,
    aviso: aviso.hidden ? '' : aviso.textContent.replace(/\s+/g, ' ').trim(),
    marcas: f.visualizador.contarMarcas(),
    ok: !!document.getElementById('malha-ok'),
    triangulos: f.estado.malha ? f.estado.malha.indices.length / 3 : 0,
    objetos: f.estado.malha ? f.estado.malha.objetos.length : 0,
    passos: f.estado.historico.passos.slice(0, f.estado.historico.posicao).map((p) => p.rotulo),
    selecao: !!f.estado.sel.mascara,
  };
});

/** Teste do conserto num aparelho (PC de 4 GB ou S23). */
async function testarConserto(pagina, nome, arquivos, { toque = false } = {}) {
  const clicar = (sel) => (toque ? pagina.locator(sel).first().tap() : pagina.locator(sel).first().click());
  await abrirModelo(pagina, arquivos.pintado);
  let c = await estadoConserto(pagina);
  const n0 = c.triangulos;
  const pintura0 = await assinaturaPintura(pagina);
  confere(c.temDiag && c.valido && c.itens.includes('furos') && c.itens.includes('virar'), `${nome}: ao abrir, confere a malha (${c.itens.join(', ')})`);
  confere(/furo/.test(c.aviso) && /virada/.test(c.aviso) && c.bambu === true, `${nome}: aviso sobre a peça com o resumo simples`, c.aviso);
  confere(c.marcas > 0, `${nome}: problemas marcados na tela (${c.marcas} marcas)`);
  await pagina.screenshot({ path: join(RESULTADOS, `conserto-aviso-${nome}.png`) });
  // "Ver" no aviso: abre a seção Consertar
  await clicar('#aviso-malha [data-conserto="ver-tudo"]');
  await pagina.waitForTimeout(400);
  confere(await visivelNaTela(pagina, '#lista-conserto'), `${nome}: "Ver" mostra a lista na seção Consertar`);
  // "ver" de um item: só aquelas marcas
  await clicar('[data-conserto-ver="virar"]');
  await pagina.waitForTimeout(300);
  c = await estadoConserto(pagina);
  confere(c.ver === 'virar' && c.marcas === 1, `${nome}: "ver" mostra só as faces viradas (${c.marcas} marca)`);
  // Consertar tudo: prévia, nada muda ainda
  await pagina.evaluate(() => window.__fatiador.conserto.previa());
  await esperarLivre(pagina);
  c = await estadoConserto(pagina);
  confere(c.previa && c.vendo === 'depois' && c.triangulos === n0 && /Prévia/.test(c.aviso), `${nome}: "Consertar tudo" mostra o depois sem mudar a peça`);
  confere(await assinaturaPintura(pagina) === pintura0 && c.marcas > 0, `${nome}: na prévia a pintura de verdade não muda e o que mudou aparece marcado`);
  await pagina.screenshot({ path: join(RESULTADOS, `conserto-depois-${nome}.png`) });
  await clicar('#aviso-malha [data-conserto-vendo="antes"]');
  c = await estadoConserto(pagina);
  confere(c.vendo === 'antes', `${nome}: botão Antes mostra a peça como está`);
  await clicar('#aviso-malha [data-conserto-vendo="depois"]');
  // tocar na peça na prévia não seleciona
  const r = await pagina.evaluate(() => { const q = window.__fatiador.visualizador.renderer.domElement.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; });
  if (toque) await tocarNaPeca(pagina, r.x, r.y); else await clicarNaPeca(pagina, r.x, r.y);
  c = await estadoConserto(pagina);
  confere(!c.selecao && c.previa, `${nome}: na prévia o toque não seleciona nada`);
  // Cancelar: volta como era
  await clicar('#aviso-malha [data-conserto="cancelar"]');
  c = await estadoConserto(pagina);
  confere(!c.previa && c.triangulos === n0 && c.passos.length === 0, `${nome}: Cancelar não muda nada`);
  // exportar com problema: pergunta antes
  await pagina.evaluate(() => { window.__fatiador.exportar3mf(); });
  const perguntou = await pagina.waitForFunction(() => document.getElementById('dialogo-confirmar').open, null, { timeout: 5000 }).then(() => true).catch(() => false);
  confere(perguntou, `${nome}: exportar avisa que o Bambu vai pedir conserto`);
  if (perguntou) await clicar('#confirmar-sim');
  await esperarLivre(pagina);
  c = await estadoConserto(pagina);
  confere(c.previa, `${nome}: "Consertar antes" abre a prévia`);
  // Aplicar
  const t0 = Date.now();
  await clicar('#aviso-malha [data-conserto="aplicar"]');
  await esperarLivre(pagina);
  c = await estadoConserto(pagina);
  const m = await pagina.evaluate(() => { const x = window.__fatiador.estado.malha; return { indices: Array.from(x.indices), objetos: x.objetos.map((o) => ({ ...o })) }; });
  confere(c.passos.length === 1 && /Consertar malha/.test(c.passos[0]) && c.ok && !c.aviso && arestasRuins(m) === 0,
    `${nome}: Aplicar conserta (${((Date.now() - t0) / 1000).toFixed(1)} s), entra no histórico ("${c.passos[0]}") e mostra "Malha ok"`);
  const e = await estado(pagina);
  confere(e.pintura && e.pintura.estados.join() === '2,3', `${nome}: a pintura continua (cores ${e.pintura ? e.pintura.estados.join() : '-'})`);
  // exportar: sem pergunta, e o 3MF volta fechado e pintado
  const baixado = await exportar(pagina, () => pagina.evaluate(() => window.__fatiador.exportar3mf()));
  const volta = await ler3mf(baixado.buffer, JSZip);
  confere(arestasRuins(volta) === 0 && volta.pinturaCor && volta.trianguloPintados > 0, `${nome}: 3MF consertado sai fechado e pintado (${volta.trianguloPintados} triângulos pintados)`);
  // desfazer: volta a peça de antes (e a conferência fica para refazer)
  await pagina.evaluate(() => window.__fatiador.desfazer());
  await esperarLivre(pagina);
  c = await estadoConserto(pagina);
  confere(c.triangulos === n0 && !c.valido && await assinaturaPintura(pagina) === pintura0, `${nome}: desfazer volta a peça e a pintura de antes`);
  await pagina.evaluate(() => window.__fatiador.conserto.conferir());
  await esperarLivre(pagina);
  c = await estadoConserto(pagina);
  confere(c.valido && /furo/.test(c.aviso), `${nome}: "Conferir a malha" acha os problemas de novo`);

  // pedaços cortados no lugar errado (3 objetos + olho): viram uma peça e o olho fica
  await abrirModelo(pagina, arquivos.pedacos);
  c = await estadoConserto(pagina);
  confere(/pedaços cortados/.test(c.aviso) && c.objetos === 4, `${nome}: acha os pedaços cortados no lugar errado`, c.aviso);
  await pagina.evaluate(() => window.__fatiador.conserto.previa());
  await esperarLivre(pagina);
  await pagina.evaluate(() => window.__fatiador.conserto.aplicar());
  await esperarLivre(pagina);
  c = await estadoConserto(pagina);
  confere(c.objetos === 1 && c.ok, `${nome}: costurados numa peça, com o olho como outra parte: ${c.objetos} objeto`);
}

/** 1.11b: proposta de partes (com uma peça de fora), folha com espessura e o mapa de espessura. */
async function testarPartesEEspessura(pagina, nome, arquivos, { toque = false } = {}) {
  const clicar = (sel) => (toque ? pagina.locator(sel).first().tap() : pagina.locator(sel).first().click());
  // boneco picado: cabeça, olhos, chapéu e um pedacinho em objetos soltos
  await abrirModelo(pagina, arquivos.boneco);
  let c = await estadoConserto(pagina);
  confere(c.itens.includes('partes') && c.objetos === 6, `${nome}: acha as peças que se encostam/atravessam (${c.itens.join(', ')})`);
  if (c.aviso) await clicar('#aviso-malha [data-conserto="ver-tudo"]');
  await pagina.waitForTimeout(400);
  confere(await visivelNaTela(pagina, '#grupos-partes'), `${nome}: a proposta de partes aparece com uma caixinha por peça`);
  await pagina.screenshot({ path: join(RESULTADOS, `partes-proposta-${nome}.png`) });
  // o chapéu (objeto 3) fica de fora
  await clicar('[data-conserto-peca="3"]');
  const fora = await pagina.evaluate(() => window.__fatiador.estado.conserto.fora);
  confere(fora.length === 1 && fora[0] === 3, `${nome}: desmarcar o chapéu tira ele da proposta`);
  await pagina.evaluate(() => window.__fatiador.conserto.previa());
  await esperarLivre(pagina);
  const feito = await pagina.evaluate(() => (document.getElementById('conserto-feito') || {}).textContent || '');
  confere(/6 objetos viram 3/.test(feito), `${nome}: a prévia diz o que junta ("${feito.trim()}")`);
  await clicar('#aviso-malha [data-conserto="aplicar"]');
  await esperarLivre(pagina);
  c = await estadoConserto(pagina);
  const partes = await pagina.evaluate(() => window.__fatiador.estado.malha.objetos.map((o) => o.partes.length).sort());
  confere(c.objetos === 3 && partes.join() === '1,1,3' && c.passos.length === 1, `${nome}: aplicado: boneco com 3 partes, chapéu e base soltos (${partes.join(', ')})`);

  // capa sem espessura: 2 mm centrado
  await abrirModelo(pagina, arquivos.capa);
  c = await estadoConserto(pagina);
  confere(c.itens.includes('folhas') && /sem espessura/.test(c.aviso) && c.bambu, `${nome}: acha a superfície sem espessura`, c.aviso);
  if (c.aviso) await clicar('#aviso-malha [data-conserto="ver-tudo"]');
  await pagina.waitForTimeout(400);
  confere(await visivelNaTela(pagina, '#opcoes-folhas'), `${nome}: espessura e lado da folha aparecem`);
  await pagina.locator('#conserto-espessura').fill('2');
  await pagina.locator('#conserto-espessura').dispatchEvent('change');
  await pagina.locator('#conserto-lado').selectOption('centro');
  const op = await pagina.evaluate(() => ({ e: window.__fatiador.estado.conserto.espessura, l: window.__fatiador.estado.conserto.lado }));
  confere(op.e === 2 && op.l === 'centro', `${nome}: espessura ${op.e} mm, ${op.l}`);
  await pagina.evaluate(() => window.__fatiador.conserto.previa());
  await esperarLivre(pagina);
  await pagina.evaluate(() => window.__fatiador.conserto.aplicar());
  await esperarLivre(pagina);
  c = await estadoConserto(pagina);
  const m = await pagina.evaluate(() => { const x = window.__fatiador.estado.malha; const p = window.__fatiador.estado.historico.passos[0]; return { indices: Array.from(x.indices), objetos: x.objetos.map((o) => ({ ...o })), params: p && p.params }; });
  confere(c.ok && arestasRuins(m) === 0 && m.params && m.params.espessura === 2 && m.params.lado === 'centro', `${nome}: a capa ganha 2 mm e fecha (receita com espessura e lado)`);

  // mapa de espessura numa placa de 0,3 mm
  await abrirModelo(pagina, arquivos.placa);
  // no celular o botão fica na gaveta de ferramentas
  if (toque) await abrirAjustes(pagina);
  await clicar('#conserto-mapa');
  await esperarLivre(pagina);
  await pagina.waitForTimeout(300);
  const mapa = await pagina.evaluate(() => ({
    ligado: window.__fatiador.conserto.mapaLigado(),
    nivel: (document.getElementById('mapa-resumo') || {}).dataset?.nivel,
    texto: (document.getElementById('mapa-resumo') || {}).textContent || '',
  }));
  confere(mapa.ligado && mapa.nivel === 'fino' && await visivelNaTela(pagina, '#mapa-legenda'), `${nome}: mapa de espessura com legenda e aviso de parede fina ("${mapa.texto.trim()}")`);
  await pagina.screenshot({ path: join(RESULTADOS, `mapa-espessura-${nome}.png`) });
  await clicar('#conserto-mapa');
  await pagina.waitForTimeout(200);
  confere(!(await pagina.evaluate(() => window.__fatiador.conserto.mapaLigado())), `${nome}: o mapa desliga e a peça volta às cores dela`);
}

/** 1.11c1: conserto forte — fundir num corpo só (união) e refazer por voxels. */
async function testarConsertoForte(pagina, nome, arquivos, { toque = false } = {}) {
  const clicar = (sel) => (toque ? pagina.locator(sel).first().tap() : pagina.locator(sel).first().click());
  await abrirModelo(pagina, arquivos.cubos);
  let c = await estadoConserto(pagina);
  // no celular a seção fica na gaveta de ferramentas
  const mostrarBloco = async () => {
    if (toque) await abrirAjustes(pagina);
    await pagina.waitForTimeout(400);
    await pagina.locator('#forte-previa').scrollIntoViewIfNeeded();
  };
  await mostrarBloco();
  confere(await visivelNaTela(pagina, '#forte-previa'), `${nome}: o bloco "Conserto forte" aparece na seção Consertar`);
  const modo = await pagina.evaluate(() => document.getElementById('forte-modo').value);
  confere(modo === 'auto' && !(await pagina.locator('#forte-resolucao').count()), `${nome}: começa no automático, sem resolução`);
  await clicar('#forte-previa');
  await esperarLivre(pagina);
  c = await estadoConserto(pagina);
  const feito = await pagina.evaluate(() => (document.getElementById('conserto-feito') || {}).textContent || '');
  confere(c.previa && c.vendo === 'depois' && c.objetos === 2 && /fundid|corpo/i.test(feito), `${nome}: a prévia mostra o corpo fundido sem mudar a peça ("${feito.trim()}")`);
  await pagina.screenshot({ path: join(RESULTADOS, `forte-previa-${nome}.png`) });
  await clicar('#aviso-malha [data-conserto="aplicar"]');
  await esperarLivre(pagina);
  c = await estadoConserto(pagina);
  let m = await pagina.evaluate(() => { const x = window.__fatiador.estado.malha; return { indices: Array.from(x.indices), objetos: x.objetos.map((o) => ({ ...o })) }; });
  confere(c.objetos === 1 && m.objetos[0].partes.length === 1 && arestasRuins(m) === 0 && c.passos.length === 1 && /Fundir/.test(c.passos[0]),
    `${nome}: aplicado: um corpo só, fechado, com o passo "${c.passos[0]}"`);
  // voxels: aparece a resolução e quanto tempo deve levar
  await mostrarBloco();
  await pagina.locator('#forte-modo').selectOption('voxels');
  await pagina.waitForTimeout(200);
  const est = await pagina.evaluate(() => ({ res: (document.getElementById('forte-resolucao') || {}).value, seg: (document.getElementById('forte-estimativa') || {}).dataset?.segundos }));
  confere(est.res === '0.2' && Number(est.seg) >= 0, `${nome}: refazer por voxels mostra resolução 0,2 mm e o tempo (${est.seg} s)`);
  await pagina.locator('#forte-resolucao').fill('0.3');
  await pagina.locator('#forte-resolucao').dispatchEvent('change');
  await pagina.evaluate(() => window.__fatiador.conserto.forte());
  await esperarLivre(pagina);
  await pagina.evaluate(() => window.__fatiador.conserto.aplicar());
  await esperarLivre(pagina);
  c = await estadoConserto(pagina);
  m = await pagina.evaluate(() => { const x = window.__fatiador.estado.malha; const p = window.__fatiador.estado.historico.passos[1]; return { indices: Array.from(x.indices), objetos: x.objetos.map((o) => ({ ...o })), params: p && p.params }; });
  confere(c.passos.length === 2 && /Refazer a malha/.test(c.passos[1]) && arestasRuins(m) === 0 && m.params && m.params.modo === 'voxels' && m.params.resolucao === 0.3,
    `${nome}: refeita por voxels de 0,3 mm, fechada, receita guardada ("${c.passos[1]}")`);
  // desfazer volta ao corpo fundido
  await pagina.evaluate(() => window.__fatiador.desfazer && window.__fatiador.desfazer());
  await esperarLivre(pagina);
  c = await estadoConserto(pagina);
  confere(c.passos.length === 1, `${nome}: desfazer volta um passo`);
}

/** Bola de raio 10 com ruído de ±0,05 mm na direção do raio (para o alisar). */
function bolaComRuido() {
  const g = bola(10, [0, 0, 10], 96, 64);
  const P = g.posicoes, ruido = new Map();
  let s = 7;
  for (let i = 0; i < P.length; i += 3) {
    const k = `${P[i]},${P[i + 1]},${P[i + 2]}`;
    let n = ruido.get(k);
    if (n === undefined) { s = (s * 16807) % 2147483647; n = (s / 2147483647 - 0.5) * 0.1; ruido.set(k, n); }
    const x = P[i], y = P[i + 1], z = P[i + 2] - 10, l = Math.hypot(x, y, z);
    P[i] += (x / l) * n; P[i + 1] += (y / l) * n; P[i + 2] += (z / l) * n;
  }
  return peca(g, 'Bola áspera');
}

/** 1.11c2: alisar a superfície — prévia com o mapa de quanto andou, aplicar, receita. */
async function testarAlisar(pagina, nome, arquivos, { toque = false } = {}) {
  const clicar = (sel) => (toque ? pagina.locator(sel).first().tap() : pagina.locator(sel).first().click());
  await abrirModelo(pagina, arquivos.aspera);
  if (toque) await abrirAjustes(pagina);
  await pagina.waitForTimeout(400);
  await pagina.locator('#alisar-previa').scrollIntoViewIfNeeded();
  confere(await visivelNaTela(pagina, '#alisar-previa'), `${nome}: o bloco "Alisar a superfície" aparece na seção Consertar`);
  confere(await pagina.isDisabled('#alisar-selecao'), `${nome}: "Só na seleção" desligado sem seleção`);
  const antes = await pagina.evaluate(() => Array.from(window.__fatiador.estado.malha.posicoes));
  await pagina.locator('#alisar-intensidade').fill('8');
  await pagina.locator('#alisar-limite').fill('0.1');
  await pagina.locator('#alisar-limite').dispatchEvent('change');
  const a = await pagina.evaluate(() => ({ ...window.__fatiador.estado.conserto.alisar }));
  confere(a.intensidade === 8 && a.limite === 0.1, `${nome}: intensidade 8 e no máximo 0,1 mm`, JSON.stringify(a));
  await clicar('#alisar-previa');
  await esperarLivre(pagina);
  let c = await estadoConserto(pagina);
  const feito = await pagina.evaluate(() => (document.getElementById('conserto-feito') || {}).textContent || '');
  const marcas = await pagina.evaluate(() => window.__fatiador.estado.conserto.previa.mudou.novos.length + window.__fatiador.estado.conserto.previa.mudou.virados.length);
  confere(c.previa && c.vendo === 'depois' && /pontos andaram/.test(feito) && marcas > 0, `${nome}: prévia com quanto andou ("${feito.trim()}")`);
  if (!toque) {
    await pagina.locator('#alisar-legenda').scrollIntoViewIfNeeded();
    confere(await visivelNaTela(pagina, '#alisar-legenda'), `${nome}: legenda das cores de quanto andou`);
  }
  await pagina.screenshot({ path: join(RESULTADOS, `alisar-previa-${nome}.png`) });
  confere(c.passos.length === 0, `${nome}: a prévia não muda a peça`);
  await clicar('#aviso-malha [data-conserto="aplicar"]');
  await esperarLivre(pagina);
  c = await estadoConserto(pagina);
  const depois = await pagina.evaluate(() => { const x = window.__fatiador.estado.malha; return { pos: Array.from(x.posicoes), indices: Array.from(x.indices), objetos: x.objetos.map((o) => ({ ...o })) }; });
  let max = 0;
  for (let i = 0; i < antes.length; i += 3) max = Math.max(max, Math.hypot(depois.pos[i] - antes[i], depois.pos[i + 1] - antes[i + 1], depois.pos[i + 2] - antes[i + 2]));
  confere(c.passos.length === 1 && /Alisar a superfície \(0,1 mm\)/.test(c.passos[0]) && max > 0.01 && max <= 0.1 + 1e-4 && arestasRuins(depois) === 0,
    `${nome}: aplicado ("${c.passos[0]}"), andou no máximo ${max.toFixed(3)} mm, fechada`);
}

/** 2.9a: simplificar a qualquer hora — atalho nas propriedades, prévia, aplicar, receita. */
async function testarSimplificar(pagina, nome, arquivos, { toque = false } = {}) {
  const clicar = (sel) => (toque ? pagina.locator(sel).first().tap() : pagina.locator(sel).first().click());
  await abrirModelo(pagina, arquivos.fina);
  const total = await pagina.evaluate(() => window.__fatiador.estado.malha.indices.length / 3);
  if (!toque) {
    // o atalho "simplificar" ao lado dos triângulos leva ao bloco
    await pagina.locator('#info-simplificar').click();
    await pagina.waitForTimeout(700);
    confere(await visivelNaTela(pagina, '#simplificar-previa'), `${nome}: o atalho "simplificar" das propriedades leva ao bloco Simplificar`);
  } else {
    await abrirAjustes(pagina);
    await pagina.waitForTimeout(400);
    await pagina.locator('#simplificar-previa').scrollIntoViewIfNeeded();
  }
  const agora = await pagina.getAttribute('#simplificar-agora', 'data-total');
  confere(Number(agora) === total, `${nome}: o bloco mostra quantos triângulos a peça tem (${agora})`);
  const sugerido = await pagina.inputValue('#simplificar-alvo');
  confere(Number(sugerido) > 0 && Number(sugerido) <= total / 2, `${nome}: "deixar com" sugere ${sugerido}`);
  await pagina.selectOption('#simplificar-alvo', '50000');
  await pagina.locator('#simplificar-desvio').fill('0.1');
  await pagina.locator('#simplificar-desvio').dispatchEvent('change');
  await clicar('#simplificar-previa');
  await esperarLivre(pagina);
  let c = await estadoConserto(pagina);
  const feito = await pagina.evaluate(() => (document.getElementById('conserto-feito') || {}).textContent || '');
  confere(c.previa && c.passos.length === 0 && /→/.test(feito), `${nome}: prévia do simplificar sem mudar a peça ("${feito.trim()}")`);
  await pagina.screenshot({ path: join(RESULTADOS, `simplificar-previa-${nome}.png`) });
  await clicar('#aviso-malha [data-conserto="aplicar"]');
  await esperarLivre(pagina);
  c = await estadoConserto(pagina);
  const depois = await pagina.evaluate(() => { const x = window.__fatiador.estado.malha; return { indices: Array.from(x.indices), objetos: x.objetos.map((o) => ({ ...o })) }; });
  const n = depois.indices.length / 3;
  confere(c.passos.length === 1 && /Simplificar para 50 mil triângulos/.test(c.passos[0]) && n <= 62500 && n >= 20000 && arestasRuins(depois) === 0,
    `${nome}: aplicado ("${c.passos[0]}"), ${n} triângulos, fechada`);
  await pagina.evaluate(() => window.__fatiador.desfazer && window.__fatiador.desfazer());
  await esperarLivre(pagina);
  const volta = await pagina.evaluate(() => window.__fatiador.estado.malha.indices.length / 3);
  confere(volta === total, `${nome}: desfazer volta aos ${total} triângulos`);
}

/**
 * Cores do modelo para filamentos (2.9b): o botão da seção "Cor do modelo" leva ao bloco,
 * a prévia mostra os filamentos (sem mudar a peça), Aplicar entra no histórico e
 * desfazer volta à cor do modelo.
 */
async function testarCores(pagina, nome, arquivos, { toque = false } = {}) {
  const clicar = (sel) => (toque ? pagina.locator(sel).first().tap() : pagina.locator(sel).first().click());
  await abrirModelo(pagina, arquivos.rosto);
  const antes = await pagina.evaluate(() => { const m = window.__fatiador.estado.malha; return { cor: !!m.corSuave, fil: (m.filamentos || []).length, pint: !!m.pinturaCor }; });
  if (!toque) {
    // v0.1.38: exportar com a cor do modelo que não virou filamento avisa antes
    await pagina.click('.topo .botao-exportar');
    const aviso = await pagina.waitForSelector('#dialogo-confirmar[open]', { timeout: 10000 }).then(() => pagina.textContent('#confirmar-titulo')).catch(() => '');
    confere(/cores não vão para o Bambu/.test(aviso), `${nome}: exportar sem transformar as cores avisa ("${aviso}")`);
    if (aviso) await pagina.click('#confirmar-sim');
    await pagina.waitForTimeout(700);
    confere(await visivelNaTela(pagina, '#cores-previa') && !(await pagina.evaluate(() => window.__fatiador.estado.ocupado)),
      `${nome}: "Transformar em filamentos" do aviso leva ao bloco das cores, sem exportar`);
    await pagina.locator('#ir-cores-filamentos').click();
    await pagina.waitForTimeout(700);
    confere(await visivelNaTela(pagina, '#cores-previa'), `${nome}: "Transformar em filamentos" (Cor do modelo) leva ao bloco das cores`);
  } else {
    await abrirAjustes(pagina);
    await pagina.waitForTimeout(400);
    await pagina.locator('#cores-previa').scrollIntoViewIfNeeded();
  }
  confere(await pagina.inputValue('#cores-maximo') === '8' && await pagina.isChecked('#cores-aberturas') && await pagina.isChecked('#cores-fino') && await pagina.inputValue('#cores-manchas') === '0.5',
    `${nome}: no máximo 8, aberturas e detalhe fino marcados e manchinhas de 0,5 mm² por padrão`);
  await clicar('#cores-previa');
  await esperarLivre(pagina);
  let c = await estadoConserto(pagina);
  const n = Number(await pagina.getAttribute('#cores-resultado', 'data-cores'));
  const feito = await pagina.evaluate(() => (document.getElementById('conserto-feito') || {}).textContent || '');
  confere(c.previa && c.passos.length === 0 && n >= 2 && n <= 4 && /filamento/.test(feito), `${nome}: prévia das cores sem mudar a peça (${n} cores: "${feito.trim()}")`);
  await pagina.screenshot({ path: join(RESULTADOS, `cores-previa-${nome}.png`) });
  await clicar('#aviso-malha [data-conserto="aplicar"]');
  await esperarLivre(pagina);
  c = await estadoConserto(pagina);
  const depois = await pagina.evaluate(() => { const m = window.__fatiador.estado.malha; return { cor: !!m.corSuave, fil: m.filamentos.length, def: m.filamentos.every((f) => f.definido), pint: !!m.pinturaCor }; });
  confere(c.passos.length === 1 && /Cores do modelo para filamentos/.test(c.passos[0]) && depois.fil === n && depois.def && depois.pint && depois.cor,
    `${nome}: aplicado ("${c.passos[0]}"), ${depois.fil} filamentos, pintura do Bambu`, JSON.stringify(depois));
  await pagina.screenshot({ path: join(RESULTADOS, `cores-aplicado-${nome}.png`) });
  await pagina.evaluate(() => window.__fatiador.desfazer && window.__fatiador.desfazer());
  await esperarLivre(pagina);
  const volta = await pagina.evaluate(() => { const m = window.__fatiador.estado.malha; return { cor: !!m.corSuave, fil: (m.filamentos || []).length, pint: !!m.pinturaCor }; });
  confere(JSON.stringify(volta) === JSON.stringify(antes), `${nome}: desfazer volta à cor do modelo`, JSON.stringify(volta));
}

/**
 * Menos cliques (3.3b): ao abrir um modelo com textura, o aviso leva direto à prévia (com 4
 * cores no máximo ou no automático); na prévia, juntar duas cores e separar de novo.
 */
async function testarMenosCliques(pagina, nome, arquivos, { toque = false } = {}) {
  const clicar = async (sel) => {
    const el = pagina.locator(sel).first();
    await el.scrollIntoViewIfNeeded();
    return toque ? el.tap() : el.click();
  };
  const cores = () => pagina.evaluate(() => {
    const c = window.__fatiador.estado.conserto;
    return c.previa && c.previa.info.cores ? c.previa.info.cores.map((x) => ({ cor: x.cor, fracao: x.fracao, juntou: x.juntou.length })) : null;
  });
  const temAviso = () => visivelNaTela(pagina, '#aviso-cor-transformar');
  await abrirModelo(pagina, arquivos.rosto);
  confere(await temAviso() && await visivelNaTela(pagina, '#aviso-cor-quatro'), `${nome}: ao abrir modelo com textura, o aviso oferece transformar em filamentos`);
  await pagina.screenshot({ path: join(RESULTADOS, `aviso-cor-${nome}.png`) });
  await clicar('#aviso-cor-quatro');
  await esperarLivre(pagina);
  const antes = await cores();
  const c = await estadoConserto(pagina);
  confere(c.previa && c.passos.length === 0 && antes && antes.length >= 3 && antes.length <= 4 && await pagina.evaluate(() => window.__fatiador.estado.conserto.cores.maximo) === 4,
    `${nome}: "4 cores (AMS)" vai direto à prévia, sem mudar a peça (${antes && antes.length} cores)`);
  // juntar as duas últimas
  const verCores = async () => {
    if (toque) await clicar('#aviso-malha [data-conserto="ver-cores"]');
    else confere(!(await visivelNaTela(pagina, '#aviso-malha [data-conserto="ver-cores"]')), `${nome}: com o painel aberto, o aviso não repete "Juntar cores"`);
    await pagina.waitForTimeout(500);
  };
  await verCores();
  const par = antes.slice(-2);
  confere(await visivelNaTela(pagina, `[data-cor-marcada="${par[0].cor}"]`) && !(await pagina.locator('#cores-juntar').count()), `${nome}: a lista das cores aparece para marcar`);
  for (const x of par) await clicar(`label:has([data-cor-marcada="${x.cor}"])`);
  await pagina.waitForTimeout(300);
  confere(await pagina.evaluate(() => { const b = document.getElementById('cores-juntar'), r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }), `${nome}: marcadas duas, o botão de juntar aparece sem rolar`);
  await pagina.screenshot({ path: join(RESULTADOS, `juntar-cores-${nome}.png`) });
  await clicar('#cores-juntar');
  await esperarLivre(pagina);
  const depois = await cores();
  const junta = depois && depois.find((x) => x.juntou === 2);
  confere(depois && depois.length === antes.length - 1 && junta && Math.abs(junta.fracao - par[0].fracao - par[1].fracao) < 0.01, `${nome}: as duas cores viram uma, com a área das duas`, JSON.stringify([antes, depois]));
  // separar volta ao que era; juntar de novo e aplicar
  await verCores();
  await pagina.screenshot({ path: join(RESULTADOS, `cores-juntadas-${nome}.png`) });
  await clicar(`[data-separar-cor="${junta.cor}"]`);
  await esperarLivre(pagina);
  confere(JSON.stringify(await cores()) === JSON.stringify(antes), `${nome}: "Separar" volta às cores de antes`);
  await verCores();
  for (const x of par) await clicar(`label:has([data-cor-marcada="${x.cor}"])`);
  await clicar('#cores-juntar');
  await esperarLivre(pagina);
  await clicar('#aviso-malha [data-conserto="aplicar"]');
  await esperarLivre(pagina);
  const fim = await pagina.evaluate(() => { const e = window.__fatiador.estado; return { fil: e.malha.filamentos.length, passos: e.historico.posicao, juntas: e.historico.passos[0].params.juntas }; });
  confere(fim.fil === depois.length && fim.passos === 1 && fim.juntas.length === 1 && !(await temAviso()), `${nome}: aplicado com ${fim.fil} filamentos, e o aviso some`, JSON.stringify(fim));
  await pagina.evaluate(async () => { const h = window.__fatiador.estado.historico; h.pontos.clear(); await (await import('./js/oficina/secoes/historico.js')).reabrirAte(1); });
  await esperarLivre(pagina);
  confere(await pagina.evaluate(() => window.__fatiador.estado.malha.filamentos.length) === fim.fil, `${nome}: refazer desde o arquivo mantém as cores juntas`);
  // desfazer: o aviso volta; o × fecha e não volta mais
  await pagina.evaluate(() => window.__fatiador.desfazer());
  await esperarLivre(pagina);
  confere(await temAviso(), `${nome}: desfazer traz o aviso de volta`);
  await clicar('#aviso-malha .fechar-aviso-malha');
  confere(!(await temAviso()), `${nome}: o × fecha o aviso`);
  // malha com defeito e textura: os dois avisos juntos, sem um tapar o outro
  await abrirModelo(pagina, arquivos.estragado);
  await pagina.evaluate(async () => {
    const m = window.__fatiador.estado.malha;
    m.corSuave = new Uint8Array(m.indices.length * 3).fill(120);
    for (const x of m.filamentos || []) x.novo = false;
    (await import('./js/oficina/secoes/conserto-forte.js')).renderizarPainelConsertar();
  });
  confere(await temAviso() && await visivelNaTela(pagina, '#aviso-malha [data-conserto="previa"]') && await pagina.locator('#aviso-malha .fechar-aviso-malha').count() === 1,
    `${nome}: malha com defeito e textura: os dois avisos aparecem juntos`);
  await pagina.screenshot({ path: join(RESULTADOS, `aviso-dois-${nome}.png`) });
  // modelo novo: as juntas do outro não valem, e modelo sem textura não tem o aviso
  await abrirModelo(pagina, arquivos.pote);
  confere(!(await temAviso()) && await pagina.evaluate(() => window.__fatiador.estado.conserto.cores.juntas.length) === 0, `${nome}: modelo sem textura abre sem o aviso`);
}

/**
 * Cor lida na imagem original (3.3a): o cubo com o rosto simplificado para ~5 mil triângulos,
 * movido, e com um segundo modelo adicionado (.zip com OBJ e imagem). Os olhos ficam a até
 * 10 % da imagem, a prévia e o Aplicar dão o mesmo, e refazer desde o arquivo também.
 */
async function testarCorDaImagem(pagina) {
  const pasta = join(RAIZ, 'testes', 'gerados', 'cor-da-imagem');
  await mkdir(pasta, { recursive: true });
  const col = await gerarColoridos();
  for (const n of ['rosto.glb', 'rosto-obj.zip']) await writeFile(join(pasta, n), col[n]);
  await abrirModelo(pagina, join(pasta, 'rosto.glb'));
  const fazer = async (tipo, params) => {
    const r = await pagina.evaluate(async ([t, p]) => { const x = await (await import('./js/oficina/secoes/recortar.js')).executarPesada(t, p, 'Teste…'); return { erro: x && x.erro }; }, [tipo, params]);
    await esperarLivre(pagina);
    if (r.erro) throw new Error(`${tipo}: ${r.erro}`);
  };
  // área dos olhos (o filamento escuro) sobre a do cubo de 30 mm, contando a pintura por dentro
  const olhos = () => pagina.evaluate(() => {
    const m = window.__fatiador.estado.malha, escuro = m.filamentos.findIndex((f) => [1, 3, 5].every((i) => parseInt(f.cor.slice(i, i + 2), 16) < 70)) + 1;
    return { fracoes: m.pinturaCor.resumo.partes.map((p) => p.areas[escuro] / (6 * 30 * 30)), nibbles: m.pinturaCor.codigos.length, soma: m.pinturaCor.codigos.reduce((a, b) => (a * 31 + b) % 1000003, 7), tri: m.indices.length / 3, imagem: m.objetos.map((o) => o.partes[0].imagem.fonte.slice(0, 4)) };
  });
  const daImagem = fracoesRosto().olho, bate = (f) => Math.abs(f / daImagem - 1) < 0.1;
  await fazer('simplificar', { alvo: 5000, desvio: 1 });
  await fazer('transformar', { objetos: [0], matriz: [0, 1, 0, -1, 0, 0, 0, 0, 1, 40, 5, 0] });
  await pagina.locator('#cores-previa').scrollIntoViewIfNeeded().catch(() => {});
  const previa = async () => {
    await pagina.evaluate(async () => { await (await import('./js/oficina/secoes/conserto-forte.js')).previaCores(); });
    await esperarLivre(pagina);
    return pagina.evaluate(() => (document.getElementById('conserto-feito') || {}).textContent || '');
  };
  let feito = await previa();
  confere(/3 filamentos/.test(feito) && /cores lidas na imagem original/.test(feito), `a prévia lê a cor na imagem original ("${feito.trim()}")`);
  await pagina.screenshot({ path: join(RESULTADOS, 'cor-da-imagem-previa.png') });
  await pagina.locator('#aviso-malha [data-conserto="aplicar"]').click();
  await esperarLivre(pagina);
  const a = await olhos();
  confere(a.tri <= 6500 && a.fracoes.length === 1 && bate(a.fracoes[0]), `${a.tri} triângulos: olhos com ${(a.fracoes[0] * 100).toFixed(2)} % (na imagem, ${(daImagem * 100).toFixed(2)} %)`, JSON.stringify(a));
  // desde o arquivo (sem os pontos de restauração): igual
  await pagina.evaluate(async () => { const h = window.__fatiador.estado.historico; h.pontos.clear(); await (await import('./js/oficina/secoes/historico.js')).reabrirAte(h.passos.length); });
  await esperarLivre(pagina);
  const b = await olhos();
  confere(b.nibbles === a.nibbles && b.soma === a.soma, 'refazer os passos desde o arquivo dá a mesma pintura', JSON.stringify([a, b]));
  await pagina.evaluate(() => window.__fatiador.desfazer());
  await esperarLivre(pagina);
  // um segundo modelo, com a imagem dentro do .zip
  await pagina.setInputFiles('#entrada-adicionar', join(pasta, 'rosto-obj.zip'));
  await pagina.waitForFunction(() => { const e = window.__fatiador.estado; return e.malha && e.malha.objetos.length === 2 && !e.ocupado; }, null, { timeout: 60000 });
  feito = await previa();
  const avisos = await pagina.evaluate(() => (document.getElementById('conserto-avisos') || {}).textContent || '');
  confere(/cores lidas na imagem original/.test(feito) && !/original de|Mudou demais/.test(avisos), 'o modelo adicionado também usa a imagem do arquivo dele', `${feito} ${avisos}`);
  await pagina.locator('#aviso-malha [data-conserto="aplicar"]').click();
  await esperarLivre(pagina);
  const c = await olhos();
  confere(c.fracoes.length === 2 && c.fracoes.every(bate) && /mode,arq-/.test(c.imagem.join()), `os dois rostos com os olhos do tamanho certo (${c.fracoes.map((x) => (x * 100).toFixed(2)).join(' e ')} %)`, JSON.stringify(c));
  await pagina.screenshot({ path: join(RESULTADOS, 'cor-da-imagem.png') });
  // o arquivo adicionado guardado sem nome (como vem de um .lyke): o formato vem do nome anotado na peça
  await pagina.evaluate(async () => {
    const A = await import('./js/base/armazenamento.js');
    const chave = window.__fatiador.estado.historico.passos.find((x) => x.tipo === 'adicionar').params.chave;
    await A.gravar('arquivos', chave, new Blob([await (await A.ler('arquivos', chave, null)).arrayBuffer()]));
    await window.__fatiador.desfazer();
  });
  await esperarLivre(pagina);
  feito = await previa();
  const semNome = await pagina.evaluate(() => (document.getElementById('conserto-avisos') || {}).textContent || '');
  confere(/cores lidas na imagem original/.test(feito) && !/original de|Mudou demais/.test(semNome), 'arquivo guardado sem nome também abre', `${feito} ${semNome}`);
}

/**
 * Tampar as aberturas (2.9c): num pote com uma bacia rasa em cima, a prévia acha 1
 * abertura e mostra a lista (sem mudar a peça); Aplicar tampa, a peça continua fechada
 * e desfazer volta ao pote com a bacia.
 */
async function testarTampar(pagina, nome, arquivos, { toque = false } = {}) {
  const clicar = (sel) => (toque ? pagina.locator(sel).first().tap() : pagina.locator(sel).first().click());
  await abrirModelo(pagina, arquivos.pote);
  const total = await pagina.evaluate(() => window.__fatiador.estado.malha.indices.length / 3);
  if (toque) await abrirAjustes(pagina);
  await pagina.waitForTimeout(400);
  await pagina.locator('#aberturas-previa').scrollIntoViewIfNeeded();
  await clicar('#aberturas-previa');
  await esperarLivre(pagina);
  let c = await estadoConserto(pagina);
  const n = await pagina.getAttribute('#lista-aberturas', 'data-aberturas');
  const feito = await pagina.evaluate(() => (document.getElementById('conserto-feito') || {}).textContent || '');
  confere(c.previa && c.passos.length === 0 && n === '1' && /1 abertura tampada/.test(feito), `${nome}: prévia acha 1 abertura sem mudar a peça ("${feito.trim()}")`);
  await pagina.screenshot({ path: join(RESULTADOS, `tampar-previa-${nome}.png`) });
  await clicar('#aviso-malha [data-conserto="aplicar"]');
  await esperarLivre(pagina);
  c = await estadoConserto(pagina);
  const depois = await pagina.evaluate(() => { const x = window.__fatiador.estado.malha; return { indices: Array.from(x.indices), objetos: x.objetos.map((o) => ({ ...o })) }; });
  const nd = depois.indices.length / 3;
  confere(c.passos.length === 1 && /Tampar as aberturas/.test(c.passos[0]) && nd < total && arestasRuins(depois) === 0,
    `${nome}: aplicado ("${c.passos[0]}"), ${total} → ${nd} triângulos, fechada`);
  await pagina.screenshot({ path: join(RESULTADOS, `tampar-aplicado-${nome}.png`) });
  await pagina.evaluate(() => window.__fatiador.desfazer && window.__fatiador.desfazer());
  await esperarLivre(pagina);
  const volta = await pagina.evaluate(() => window.__fatiador.estado.malha.indices.length / 3);
  confere(volta === total, `${nome}: desfazer volta à bacia (${total} triângulos)`);
}

async function principal() {
  await mkdir(RESULTADOS, { recursive: true });
  console.log('Gerando modelos de teste…');
  const arq = await gerarTodos();
  const srv = await servidor();
  const base = `http://127.0.0.1:${srv.address().port}/`;
  const ARGS_NAVEGADOR = ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--enable-precise-memory-info'];
  const navegador = await chromium.launch({ args: ARGS_NAVEGADOR });
  await mostrarAntesDeTocar(navegador);
  const triEsfera = esfera(20, 48, 96).indices.length / 3;

  try {
    // ---------------- tela inicial e caixa de entrada (etapa 1.12a) ----------------
    console.log('\n[tela inicial]');
    if (rodar('tela inicial')) {
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb, '');
      confere(await pagina.textContent('#versao') === VERSAO, `tela inicial mostra a versão ${VERSAO}`);
      confere(await pagina.locator('.cartao').count() === 6 && await pagina.locator('a.cartao').count() === 5, 'seis apps: Oficina, Mapas, Balcão, Personalização e Economizar abertos, Estúdio "em breve"');
      confere(await pagina.textContent('[data-versao-balcao]') === VERSAO_BALCAO, `cartão do Balcão mostra ${VERSAO_BALCAO}`);
      confere(await pagina.textContent('[data-versao-mapas]') === VERSAO_MAPAS, `cartão dos Mapas mostra ${VERSAO_MAPAS}`);
      confere(await pagina.textContent('[data-versao-economizar]') === VERSAO_ECONOMIZAR, `cartão do Economizar mostra ${VERSAO_ECONOMIZAR}`);
      confere(await pagina.textContent('[data-versao-personalizacao]') === VERSAO_PERSONALIZACAO, `cartão da Personalização mostra ${VERSAO_PERSONALIZACAO}`);
      confere(await pagina.isHidden('#continuar') && await pagina.isHidden('#caixa'), 'sem trabalho: sem "Continuar" e sem caixa de entrada');
      confere(await pagina.evaluate(() => !window.THREE && !document.querySelector('script[type="importmap"]')), 'tela inicial leve (sem o 3D)');
      // outro app deixa um modelo na caixa de entrada para a Oficina
      const nomeArq = arq.conferencia.split(/[\\/]/).pop();
      const b64 = readFileSync(arq.conferencia).toString('base64');
      await pagina.evaluate(async ({ nome, b64 }) => {
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        const { guardarNaCaixa } = await import('./js/base/caixa-entrada.js');
        await guardarNaCaixa({ nome, dados: new Blob([bytes]), destino: 'oficina', origem: 'mapas' });
      }, { nome: nomeArq, b64 });
      await pagina.reload();
      await pagina.waitForFunction(() => document.documentElement.dataset.pronto === 'sim');
      const textoCaixa = await pagina.textContent('#lista-caixa');
      confere(await pagina.isVisible('#caixa') && textoCaixa.includes(nomeArq) && /de Mapas para Oficina/.test(textoCaixa), `caixa de entrada mostra "${nomeArq}" de Mapas para a Oficina`);
      await pagina.click('#lista-caixa a');
      await pagina.waitForFunction(() => document.documentElement.dataset.pronto === 'sim' && window.__fatiador);
      await esperarCarregar(pagina, nomeArq);
      const urlOficina = new URL(pagina.url());
      const resto = await pagina.evaluate(async () => (await (await import('./js/base/caixa-entrada.js')).listarCaixa()).length);
      confere(urlOficina.pathname.endsWith('/oficina.html') && !urlOficina.search && resto === 0, 'o item abre na Oficina, sai da caixa e o endereço fica limpo');
      // um passo: vira rascunho; a tela inicial oferece continuar
      await pagina.selectOption('.seletor-filamento[data-objeto="0"][data-parte="0"]', '3');
      await pagina.click('#botao-arquivo');
      confere(await pagina.locator('#botao-apps').boundingBox().then((b) => b.width >= 44 && b.height >= 44), '"Voltar aos apps", no menu Arquivo da Oficina, com 44 px');
      // sai logo depois do passo (antes do salvamento automático): o botão grava antes de sair
      await pagina.click('#botao-apps');
      await pagina.waitForFunction(() => document.documentElement.dataset.pronto === 'sim' && document.querySelector('.cartoes'));
      const textoCont = await pagina.textContent('#continuar-texto');
      confere(await pagina.isVisible('#continuar') && textoCont.includes(nomeArq) && /1 passo/.test(textoCont), `botão Apps volta à tela inicial, que oferece continuar ("${textoCont}")`);
      await pagina.click('#botao-continuar');
      await pagina.waitForFunction(() => window.__fatiador && window.__fatiador.estado.malha && !window.__fatiador.estado.ocupado, null, { timeout: 60000 });
      await esperarCarregar(pagina, nomeArq);
      await pagina.waitForTimeout(300);
      const continuou = await pagina.evaluate(() => ({
        passos: document.querySelectorAll('#lista-historico .passo').length,
        extrusora: window.__fatiador.estado.malha.objetos[0].partes[0].extrusora,
        perguntou: !!document.querySelector('#dialogo-confirmar[open]'),
        busca: location.search,
      }));
      confere(continuou.passos === 2 && continuou.extrusora === 3 && !continuou.perguntou && !continuou.busca, '"Continuar na Oficina" reabre o trabalho com o passo, sem perguntar', JSON.stringify(continuou));
      // carregar só quando usa (1.12d): abrir e mudar o filamento não baixa o código das operações da Oficina
      const opsBaixadas = await pagina.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /\/js\/oficina\/(ops|nucleo\/(reparo|diagnostico|fundir|espessura))\//.test(n)));
      confere(opsBaixadas.length === 0, 'a página não baixou o código pesado das operações (só as fichas)', opsBaixadas.join(' '));
      // item que sumiu da caixa: aviso, sem erro
      await pagina.goto(base + 'oficina.html?abrir=naoexiste');
      await pagina.waitForFunction(() => document.documentElement.dataset.pronto === 'sim');
      await pagina.waitForSelector('.aviso-rapido', { timeout: 5000 });
      confere(/não está mais na caixa/.test(await pagina.textContent('.aviso-rapido')), 'item que não existe mais: aviso, sem travar');
      await pagina.screenshot({ path: join(RESULTADOS, 'tela-inicial-oficina.png') });
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();

      // celular: cartões em uma coluna, alvos de 44 px, nada sai da tela
      const cel = await abrirApp(navegador, base, APARELHOS.s23, '');
      const medidas = await cel.pagina.evaluate(() => {
        const c = [...document.querySelectorAll('.cartao')].map((e) => e.getBoundingClientRect());
        return { uma: c.every((r) => Math.abs(r.left - c[0].left) < 1), altura: Math.min(...c.map((r) => r.height)), largura: document.documentElement.scrollWidth, tela: innerWidth };
      });
      confere(medidas.uma && medidas.altura >= 44 && medidas.largura <= medidas.tela, 'S23 Ultra: apps em uma coluna, alvos grandes, sem rolar para o lado', JSON.stringify(medidas));
      await cel.pagina.screenshot({ path: join(RESULTADOS, 'tela-inicial-s23.png') });
      await cel.pagina.click('#app-oficina');
      await cel.pagina.waitForFunction(() => document.documentElement.dataset.pronto === 'sim' && window.__fatiador, null, { timeout: 30000 });
      await cel.pagina.click('#botao-arquivo');
      confere(await cel.pagina.isVisible('#botao-apps'), 'S23 Ultra: a Oficina abre pelo cartão e tem "Voltar aos apps" no menu Arquivo');
      confere(cel.erros.length === 0, 'sem erros no console (S23)', cel.erros.join(' | '));
      await cel.contexto.close();
    }

    // ---------------- Economizar: o que mudar para gastar menos ----------------
    console.log('\n[economizar]');
    if (rodar('economizar')) {
      for (const [nomeA, aparelho] of [['PC de 4 GB', APARELHOS.pc4gb], ['S23 Ultra', APARELHOS.s23]]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho, 'economizar.html');
        const curto = nomeA === 'S23 Ultra' ? 'celular' : 'pc';
        confere(await pagina.textContent('#versao') === VERSAO_ECONOMIZAR && await pagina.isVisible('#vazio'), `${nomeA}: Economizar ${VERSAO_ECONOMIZAR} abre pedindo o arquivo`);
        await pagina.screenshot({ path: join(RESULTADOS, `economizar-vazio-${curto}.png`) });
        const abrir = async (caminho) => {
          await pagina.setInputFiles('#arquivo', caminho);
          await pagina.waitForFunction((n) => window.__economizar.estado.arquivo && window.__economizar.estado.arquivo.name === n && !window.__economizar.estado.ocupado, caminho.split(/[\\/]/).pop(), { timeout: 90000 });
        };
        await abrir(join(RAIZ, 'testes', 'modelos', 'boneco_smile_azul_branco.3mf'));
        confere(await pagina.isVisible('#resultado') && /Hoje.*g.*Com as mudanças/s.test(await pagina.textContent('#resumo')), `${nomeA}: mostra o gasto de hoje e o de depois`, (await pagina.textContent('#ganho-total')).trim());
        const l = await pagina.evaluate(() => [...document.querySelectorAll('.mudanca')].map((x) => ({ id: x.dataset.id, t: x.textContent })));
        confere(l.length >= 2 && l.every((x) => ['Por que é melhor', 'O que pode acontecer', 'Qualidade', 'Resistência'].every((k) => x.t.includes(k))), `${nomeA}: cada mudança diz por que é melhor, o que pode acontecer, qualidade e resistência`, l.map((x) => x.id).join(', '));
        confere(!l.some((x) => /para\s+iluminação/i.test(x.t)), `${nomeA}: iluminação nunca é sugerida`);
        const antes = await pagina.textContent('#ganho-total');
        await pagina.locator('#usos .segmento', { hasText: 'Aguenta força' }).click();
        confere(await pagina.isVisible('.mudanca[data-id="paredes"]') && await pagina.textContent('#ganho-total') !== antes, `${nomeA}: "Aguenta força" pede mais parede e refaz a conta`);
        await pagina.locator('#usos .segmento', { hasText: 'Uso normal' }).click();
        await pagina.screenshot({ path: join(RESULTADOS, `economizar-${curto}.png`), fullPage: true });
        const pequenos = await pagina.evaluate(() => [...document.querySelectorAll('button, a, .segmento, .marcar')].filter((x) => x.getClientRects().length).map((x) => ({ t: x.textContent.trim().slice(0, 20) || x.id, r: x.getBoundingClientRect() })).filter((x) => x.r.height < 43.5 || x.r.width < 43.5).map((x) => x.t));
        if (curto === 'celular') confere(pequenos.length === 0, `${nomeA}: alvos de toque com 44 px`, pequenos.join(', '));
        confere(await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${nomeA}: nada passa da largura da tela`);
        // desmarcar e marcar refaz o total
        const camada = pagina.locator('.mudanca[data-id="camada"] input');
        await camada.uncheck();
        confere(/Nenhuma mudança/.test(await pagina.textContent('#ganho-total')) && await pagina.isDisabled('[data-acao="baixar"]'), `${nomeA}: sem nada marcado, não há o que baixar`);
        await camada.check();
        await pagina.locator('.mudanca[data-id="multiplicador"] input').check();
        confere(/^2 mudanças/.test((await pagina.textContent('#ganho-total')).trim()), `${nomeA}: marcar uma de "Você decide" entra no total`, (await pagina.textContent('#ganho-total')).trim());
        const [novo] = await Promise.all([pagina.waitForEvent('download', { timeout: 90000 }), pagina.click('[data-acao="baixar"]')]);
        const caminhoNovo = join(RESULTADOS, `${curto}-${novo.suggestedFilename()}`);
        await novo.saveAs(caminhoNovo);
        const cfgNova = JSON.parse(await (await JSZip.loadAsync(readFileSync(caminhoNovo))).file('Metadata/project_settings.config').async('string'));
        confere(/economizado\.3mf$/.test(novo.suggestedFilename()) && cfgNova.layer_height === '0.2' && [].concat(cfgNova.flush_multiplier)[0] === '0.8' && !JSON.stringify(cfgNova).includes('lightning'), `${nomeA}: baixa ${novo.suggestedFilename()} com os ajustes novos`);
        await pagina.waitForSelector('#pronto li');
        confere(await pagina.locator('#pronto li').count() === 2 && /original continua igual/.test(await pagina.textContent('#pronto')), `${nomeA}: resumo do que mudou na tela`);
        await pagina.screenshot({ path: join(RESULTADOS, `economizar-pronto-${curto}.png`) });
        // arquivo errado: explica e continua com o que estava aberto
        await pagina.setInputFiles('#arquivo', { name: 'peca.gcode.3mf', mimeType: 'model/3mf', buffer: Buffer.from('x') });
        await pagina.waitForSelector('.aviso-rapido.erro');
        confere(/já está fatiado/.test(await pagina.textContent('.aviso-rapido.erro')) && await pagina.isVisible('#resultado'), `${nomeA}: arquivo fatiado é recusado com explicação`);
        const serios = erros.filter((e) => !/já está fatiado/.test(e));
        confere(serios.length === 0, `${nomeA}: Economizar sem erros no console`, serios.join(' | '));
        if (curto === 'pc') {
          await abrir(join(RAIZ, 'testes', 'modelos', 'Minecraft_Bee_All_Parts_Bambu_Studio.3mf'));
          await pagina.locator('#usos .segmento', { hasText: 'Aguenta força' }).click();
          const [abelha] = await Promise.all([pagina.waitForEvent('download'), pagina.click('[data-acao="baixar"]')]);
          await abelha.saveAs(join(RESULTADOS, abelha.suggestedFilename()));
          await conferirXml(pagina, readFileSync(join(RESULTADOS, abelha.suggestedFilename())), 'abelha economizada');
        }
        // STL: usa o perfil da A1; depois segue para a Oficina
        if (curto === 'pc') {
          await abrir(arq.esferaStl);
          confere(/perfil da sua A1/.test(await pagina.textContent('#dicas')), 'STL: avisa que a conta usa o perfil da A1');
          await pagina.locator('#usos .segmento', { hasText: 'Aguenta força' }).click();
          await pagina.click('[data-acao="oficina"]');
          await pagina.waitForFunction(() => document.documentElement.dataset.pronto === 'sim' && window.__fatiador, null, { timeout: 60000 });
          await pagina.waitForFunction(() => /economizado/.test((window.__fatiador.estado.malha || {}).nome || '') && !window.__fatiador.estado.ocupado, null, { timeout: 60000 });
          confere(await pagina.evaluate(() => !!window.__fatiador.estado.malha), 'o arquivo novo abre na Oficina');
        }
        await contexto.close();
      }
    }

    // ---------------- Balcão: produtos planos (bloco A do plano de produtos) ----------------
    const abrirPlano = async (aparelho, id) => {
      const a = await abrirApp(navegador, base, aparelho, `balcao.html#${id}`);
      const pronto = (teste = null) => a.pagina.waitForFunction(([i, t]) => {
        const e = window.__planos && window.__planos[i];
        return e && !e.calculando && e.resultado && (!t || new Function('r', 'e', `return ${t}`)(e.resultado, e));
      }, [id, teste], { timeout: 60000 });
      await pronto().catch((e) => { throw new Error(`${id} não abriu: ${a.erros.join(' | ') || e.message}`); });
      const baixarPlano = async (botao = '.topo [data-acao="exportar"]') => {
        const [dl] = await Promise.all([a.pagina.waitForEvent('download', { timeout: 60000 }), a.pagina.locator(botao).click()]);
        const destino = join(RESULTADOS, dl.suggestedFilename());
        await dl.saveAs(destino);
        return { nome: dl.suggestedFilename(), m: await ler3mf(new Uint8Array(await readFile(destino)), JSZip) };
      };
      const f = (s) => a.pagina.locator(`#form-${id} ${s}`);
      return { ...a, pronto, baixarPlano, f };
    };
    /** No celular: nada pequeno demais para o dedo em toda a altura do formulário, e nada sai da tela. */
    const conferirNoCelular = async (id, preparar = async () => {}) => {
      const c = await abrirPlano(APARELHOS.s23, id);
      await preparar(c);
      const ruins = [];
      const alto = await c.pagina.evaluate(() => { document.querySelectorAll('#planos form:not([hidden]) details').forEach((d) => { d.open = true; }); return document.querySelector('.formulario').scrollHeight; });
      for (let y = 0; y < alto; y += 300) {
        await c.pagina.evaluate((v) => { document.querySelector('.formulario').scrollTop = v; }, y);
        ruins.push(...await alvosPequenos(c.pagina));
      }
      confere(ruins.length === 0, `S23 Ultra (${id}): alvos de toque com 44 px ou mais`, [...new Set(ruins)].join(', '));
      const sobra = await c.pagina.evaluate(() => { const q = document.querySelector('.formulario'); return q.scrollWidth - q.clientWidth; });
      confere(sobra <= 0, `S23 Ultra (${id}): nada sai da tela para o lado`, String(sobra));
      await c.pagina.evaluate(() => { document.querySelector('.formulario').scrollTop = 0; });
      await c.pagina.screenshot({ path: join(RESULTADOS, `plano-${id}-s23.png`) });
      const { nome } = await c.baixarPlano('.barra-inferior [data-acao="exportar"]');
      confere(/\.3mf$/.test(nome), `S23 Ultra (${id}): exporta pelo botão de baixo (${nome})`);
      confere(c.erros.length === 0, `sem erros no console (S23, ${id})`, c.erros.join(' | '));
      await c.contexto.close();
    };

    console.log('\n[plano: tag de mochila]');
    if (rodar('plano: tag de mochila')) {
      const { contexto, pagina, erros, pronto, baixarPlano, f } = await abrirPlano(APARELHOS.pc4gb, 'tag');
      confere(/82 × 38 × 4 mm/.test(await pagina.textContent('#medidas')), 'abre pelo endereço #tag, com 82 × 38 × 4 mm', await pagina.textContent('#medidas'));
      await f('input[name="texto"]').fill('Maria Clara');
      await f('input[name="texto3"]').fill('85 90000-0000');
      await f('input[name="letras-letras"]').fill('10');
      await f('label:has(input[name="letras-porPalavra"])').click();
      await pronto('r.receita.texto === "Maria Clara" && r.receita.grupos.letras.porPalavra');
      confere(await f('.palavra').count() === 7, 'Ajustar por palavra: uma linha por palavra das três linhas', String(await f('.palavra').count()));
      await f('[data-palavra="texto:1"] select').selectOption('pacifico');
      await f('[data-palavra="texto:1"] input').fill('0');
      await pronto('r.receita.grupos.letras.itens["texto:1"] && r.receita.grupos.letras.itens["texto:1"].letras === 0');
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-tag-pc.png') });
      const { nome, m } = await baixarPlano();
      confere(nome === 'Tag_Maria_Clara_2_ano_B.3mf' || /^Tag_Maria/.test(nome), `exporta o 3MF (${nome})`);
      confere(m.objetos.length === 1 && m.objetos[0].partes.map((p) => `${p.nome},${p.extrusora}`).join('|') === 'Base,1|Letras,4|Borda,4', '3MF com base, letras e borda nas cores do AMS');
      // guardar, voltar ao geral, reabrir
      await f('[data-plano="guardar"]').click();
      await pagina.waitForFunction(() => window.__planos.tag.guardados.length === 1);
      await f('[data-geral="letras"]').click();
      await pronto('!r.receita.grupos.letras.porPalavra && !Object.keys(r.receita.grupos.letras.itens).length && r.receita.grupos.letras.letras === 10');
      confere(true, 'Voltar ao geral desfaz só os ajustes por palavra');
      await f('.abrir-guardado').click();
      await pronto('r.receita.grupos.letras.porPalavra');
      confere(await f('[data-palavra="texto:1"] select').inputValue() === 'pacifico', 'o guardado volta com a fonte de cada palavra');
      // turma
      await f('label:has(input[name="quantos"][value="lote"])').click();
      await f('textarea[name="lista"]').fill('Ana; 1º A; 1111\nJoão; 1º A\nBia');
      await pronto('r.quantos === 3');
      const lote = await baixarPlano();
      confere(lote.m.objetos.length === 3 && lote.nome === 'Tag_lote_3_nomes.3mf', `turma num 3MF só, nas placas (${lote.nome})`);
      // reabrir a página: volta igual; e o chaveiro continua como era
      await pagina.reload();
      await pronto('r.quantos === 3');
      confere(true, 'ao reabrir, volta na tag com a mesma lista');
      await pagina.click('.seletor-produto label:has(input[value="chaveiro"])');
      await pagina.waitForFunction(() => window.__balcao.resultado && !window.__balcao.calculando && window.__balcao.produto === 'chaveiro');
      confere(await pagina.isVisible('#form-chaveiro') && !(await pagina.isVisible('#form-tag')) && await pagina.locator('#lista-guardados li').count() === 0, 'o chaveiro continua à parte (guardados separados)');
      confere(erros.length === 0, 'sem erros no console (tag)', erros.join(' | '));
      await contexto.close();
      await conferirNoCelular('tag', async (c) => { await c.f('label:has(input[name="letras-porPalavra"])').click(); await c.pronto('r.receita.grupos.letras.porPalavra'); });
    }

    console.log('\n[plano: inicial]');
    if (rodar('plano: inicial')) {
      const { contexto, pagina, erros, pronto, baixarPlano, f } = await abrirPlano(APARELHOS.pc4gb, 'inicial');
      confere(await f('[data-grupo="nome"]').isHidden() && await f('[data-grupo="letra"]').isVisible(), 'inicial com contorno: só a fonte da letra');
      // as 4 cores do AMS são livres aqui
      await f('.cores-livres [data-filamento="1"]').click();
      await f('.cor-pronta[data-cor="#F2789F"]').click();
      await pronto('r.receita.cores[0] === "#F2789F"');
      await f('.slots[data-filamento-de="filLetra"] label:nth-child(1)').click();
      await pronto('r.receita.filLetra === 1');
      confere(/rosa/.test(await pagina.textContent('#medidas')), 'a cor nova aparece nas medidas', await pagina.textContent('#medidas'));
      confere(await f('.slots[data-filamento-de="filLetra"] label:nth-child(1) .bolinha').evaluate((e) => getComputedStyle(e).backgroundColor) === 'rgb(242, 120, 159)', 'e na bolinha do filamento');
      await f('label:has(> input[name="brilho"])').click();
      await pronto('r.receita.brilho');
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-inicial-pc.png') });
      await f('label:has(input[name="jeito"][value="dentro"])').click();
      await pronto('r.receita.jeito === "dentro" && r.nome && r.furo');
      confere(await f('[data-grupo="nome"]').isVisible() && /nome com [67],\d mm/.test(await pagina.textContent('#medidas')), 'nome dentro: mostra a fonte do nome e a altura que coube', await pagina.textContent('#medidas'));
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-inicial-dentro-pc.png') });
      await f('label:has(input[name="jeito"][value="vazado"])').click();
      await pronto('r.receita.jeito === "vazado" && r.receita.grupos.nome.fonte === "keaniaone" && r.malha.objetos[0].partes.length === 1');
      confere(await f('.slots[data-filamento-de="filNome"]').isHidden() && Math.abs(await pagina.evaluate(() => window.__planos.inicial.resultado.medidas.espessura) - 2.4) < 0.01, 'nome vazado: uma cor só, com 2,4 mm');
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-inicial-vazado-pc.png') });
      await f('label:has(input[name="jeito"][value="atravessado"])').click();
      await pronto('r.receita.jeito === "atravessado" && r.receita.grupos.nome.fonte === "pacifico"');
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-inicial-atravessado-pc.png') });
      const { nome, m } = await baixarPlano();
      confere(/^Inicial_Gabriela/.test(nome) && m.objetos[0].partes.map((p) => `${p.nome},${p.extrusora}`).join('|') === 'Letra,1|Contorno,3|Nome,4', `3MF com letra, contorno e nome (${nome})`);
      confere(m.filamentos[0].cor.toUpperCase().startsWith('#F2789F') && m.filamentos[3].cor.toUpperCase().startsWith('#FFFFFF'), 'e com as cores escolhidas', JSON.stringify(m.filamentos.map((x) => x.cor)));
      await f('[data-plano="guardar"]').click();
      await pagina.waitForFunction(() => window.__planos.inicial.guardados.length === 1);
      await f('.cor-pronta[data-cor="#1E63D0"]').click();
      await pronto('r.receita.cores[0] === "#1E63D0"');
      await f('.abrir-guardado').click();
      await pronto('r.receita.cores[0] === "#F2789F"');
      confere(true, 'o guardado traz as cores dele');
      await f('label:has(input[name="quantos"][value="lote"])').click();
      await f('textarea[name="lista"]').fill('Ana\nJoão\nMaria; F');
      await pronto('r.quantos === 3');
      const lote = await baixarPlano();
      confere(lote.m.objetos.length === 3, 'lote: cada nome com a própria inicial');
      await pagina.reload();
      await pronto('r.quantos === 3 && r.receita.cores[0] === "#F2789F"');
      confere(true, 'ao reabrir, as cores continuam');
      // nos outros produtos nada muda: 1 = preto, 4 = branco
      await pagina.click('.seletor-produto label:has(input[value="tag"])');
      await pagina.waitForFunction(() => window.__planos.tag && window.__planos.tag.resultado && !window.__planos.tag.calculando);
      confere(/preto/.test(await pagina.textContent('#medidas')) && await pagina.locator('#form-tag .cores-livres').count() === 0, 'a tag continua com o preto no 1');
      confere(erros.length === 0, 'sem erros no console (inicial)', erros.join(' | '));
      await contexto.close();
      await conferirNoCelular('inicial', async (c) => { await c.f('.cores-livres [data-filamento="2"]').click(); await c.f('label:has(input[name="jeito"][value="atravessado"])').click(); await c.pronto('r.receita.jeito === "atravessado"'); });
    }

    console.log('\n[plano: flor com inicial]');
    if (rodar('plano: flor com inicial')) {
      const { contexto, pagina, erros, pronto, baixarPlano, f } = await abrirPlano(APARELHOS.pc4gb, 'flor');
      confere(await f('input[name="ver"]').first().isHidden(), 'três camadas: não pergunta como mostrar');
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-flor-pc.png') });
      await f('label:has(input[name="jeito"][value="bandeja"])').click();
      await pronto('r.receita.jeito === "bandeja" && r.previa && r.placas === 2');
      confere(/2 placas/.test(await pagina.textContent('#medidas')), 'bandeja: montada na tela, duas placas no arquivo', await pagina.textContent('#medidas'));
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-flor-bandeja-pc.png') });
      const { m } = await baixarPlano();
      confere(m.objetos.map((o) => o.nome).join('|') === 'Bandeja Marina|Flor Marina' && m.placas.length === 2, '3MF com a bandeja e a flor, uma placa para cada', JSON.stringify(m.objetos.map((o) => o.nome)));
      await f('label:has(input[name="quantos"][value="lote"])').click();
      await f('textarea[name="lista"]').fill('Ana\nJoão\nMaria');
      await pronto('r.quantos === 3');
      const lote = await baixarPlano();
      confere(lote.m.objetos.length === 6 && lote.m.placas.length === 2 && await f('input[name="ver"]').first().isHidden(), 'lote: bandejas numa placa, flores na outra', `${lote.m.objetos.length} ${lote.m.placas.length}`);
      confere(erros.length === 0, 'sem erros no console (flor)', erros.join(' | '));
      await contexto.close();
      await conferirNoCelular('flor', async (c) => { await c.f('label:has(input[name="jeito"][value="bandeja"])').click(); await c.pronto('r.receita.jeito === "bandeja"'); });
    }

    console.log('\n[plano: nome no lápis]');
    if (rodar('plano: nome no lápis')) {
      const { contexto, pagina, erros, pronto, baixarPlano, f } = await abrirPlano(APARELHOS.pc4gb, 'lapis');
      await f('label:has(input[name="quantos"][value="lote"])').click();
      await pronto('r.quantos === 4');
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-lapis-pc.png') });
      const l = await baixarPlano();
      confere(l.m.objetos.length === 4, `lista de nomes nas placas (${l.nome})`);
      await f('label:has(input[name="fazer"][value="teste"])').click();
      await pronto('!r.quantos && r.medidasDosFuros');
      confere(!(await f('textarea[name="lista"]').isVisible()), 'no teste de furo, os campos do nome somem');
      const t = await baixarPlano();
      confere(t.nome === 'Teste_furo_lapis.3mf', `teste de furo exportado (${t.nome})`);
      // a ponteira: o furo deitado, por baixo ou de ponta a ponta (carrega o manifold)
      await f('label:has(input[name="jeito"][value="baixo"])').click();
      await pronto('r.receita.jeito === "baixo" && r.medidasDosFuros && r.receita.furo === 8.4');
      confere((await baixarPlano()).m.objetos[0].partes.length === 2, 'teste do furo deitado exportado');
      await f('label:has(input[name="fazer"][value="nomes"])').click();
      await f('label:has(input[name="quantos"][value="um"])').click();
      await pronto('!r.quantos && r.furoDeitado && r.furoDeitado.eixo === "y"');
      confere(await f('input[name="fundura"]').isVisible() && await f('input[name="base"]').isHidden() && Math.abs(await pagina.evaluate(() => window.__planos.lapis.resultado.medidas.espessura) - 13.4) < 0.01, 'furo por baixo: base de 11,4 mm com as letras de 2 mm');
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-lapis-baixo-pc.png') });
      await f('label:has(input[name="jeito"][value="atravessa"])').click();
      await pronto('r.furoDeitado && r.furoDeitado.eixo === "x"');
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-lapis-atravessa-pc.png') });
      await f('label:has(input[name="quantos"][value="lote"])').click();
      await pronto('r.quantos === 4');
      const ponteiras = await baixarPlano();
      confere(ponteiras.m.objetos.length === 4 && ponteiras.m.objetos.every((o) => o.partes.length >= 2), `lista de ponteiras (${ponteiras.nome})`);
      confere(erros.length === 0, 'sem erros no console (lápis)', erros.join(' | '));
      await contexto.close();
      await conferirNoCelular('lapis', async (c) => { await c.f('label:has(input[name="jeito"][value="baixo"])').click(); await c.pronto('r.furoDeitado'); });
    }

    console.log('\n[plano: letra grande]');
    if (rodar('plano: letra grande')) {
      const { contexto, pagina, erros, pronto, baixarPlano, f } = await abrirPlano(APARELHOS.pc4gb, 'letreiro');
      const opcoes = () => f('[data-de="variacao"] .segmento:not([hidden]) span').allTextContents();
      confere((await opcoes()).join('|') === 'MARIA + Flor|FLOR + Maria|M + Maria Flor|Escrever eu mesmo', 'as variações mostram o próprio nome', (await opcoes()).join('|'));
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-letreiro-pc.png') });
      await f('[data-plano="trocar"]').click();
      await pronto('r.receita.variacao === "resto"');
      confere(/FLOR/.test((await baixarPlano()).nome), 'Trocar: FLOR grande atrás, Maria na frente');
      await f('label:has(input[name="variacao"][value="livre"])').click();
      await pronto('r.receita.variacao === "livre"');
      confere(await f('input[name="atras"]').inputValue() === 'Flor' && await f('input[name="frente"]').inputValue() === 'Maria', 'Escrever eu mesmo começa com o que estava na tela');
      await f('label:has(input[name="variacao"][value="primeira"])').click();
      await f('input[name="texto"]').fill('Alice');
      await pronto('r.receita.texto === "Alice"');
      confere((await opcoes()).join('|') === 'A + Alice|Escrever eu mesmo' && await f('.segmento.ativa:visible').first().textContent() === 'A + Alice', 'nome de uma palavra usa a inicial', (await opcoes()).join('|'));
      await f('label:has(input[name="frente-coracao"])').click();
      await pronto('r.receita.grupos.frente.coracao');
      confere(!(await f('label:has(input[name="atras-coracao"])').isVisible()), 'coração no pingo do i: liga na frente; atrás, com maiúsculas, a opção some');
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-letreiro-coracao-pc.png') });
      await f('label:has(input[name="uso"][value="mesa"])').click();
      await pronto('r.receita.uso === "mesa"');
      const mesa = await baixarPlano();
      const alturaAntes = await pagina.evaluate(() => window.__planos.letreiro.resultado.medidas);
      for (const [k, v] of [['larguraAtras', 140], ['base', 6], ['relevoContorno', 2], ['relevo', 3], ['fundoPe', 4]]) await f(`input[name="${k}"]`).fill(String(v));
      await pronto('r.receita.larguraAtras === 140 && r.receita.fundoPe === 4');
      const grossa = await pagina.evaluate(() => window.__planos.letreiro.resultado.medidas);
      confere(Math.abs(grossa.espessura - 11) < 0.01 && Math.abs(grossa.largura - alturaAntes.largura) < 1, `letra de trás a 140% e as espessuras: 6 + 2 + 3 = 11 mm, na mesma largura (${grossa.espessura.toFixed(1)} mm)`);
      await f('input[name="larguraAtras"]').scrollIntoViewIfNeeded();
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-letreiro-largura-pc.png') });
      confere(mesa.m.objetos.length === 2, `para mesa: letreiro e pé separados (${mesa.nome})`);
      confere(erros.length === 0, 'sem erros no console (letreiro)', erros.join(' | '));
      await contexto.close();
      await conferirNoCelular('letreiro');
    }

    console.log('\n[plano: letra em pé]');
    if (rodar('plano: letra em pé')) {
      const { contexto, pagina, erros, pronto, baixarPlano, f } = await abrirPlano(APARELHOS.pc4gb, 'letraempe');
      const altura = await pagina.evaluate(() => { const p = window.__planos.letraempe.resultado.previa.posicoes; let a = Infinity, b = -Infinity; for (let i = 2; i < p.length; i += 3) { a = Math.min(a, p[i]); b = Math.max(b, p[i]); } return [a, b]; });
      confere(Math.abs(altura[0]) < 0.01 && Math.abs(altura[1] - 120) < 6, 'aparece em pé, apoiada na mesa', altura.join());
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-letra-em-pe-pc.png') });
      await f('label:has(input[name="ver"][value="mesa"])').click();
      await pronto('!r.previa && r.placas === 2');
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-letra-em-pe-mesa-pc.png') });
      const { nome, m } = await baixarPlano();
      confere(m.objetos.map((o) => o.nome).join('|') === 'Letra Natália|Nome Natália' && m.placas.length === 2 && /^Letra_em_pe_Nat/.test(nome), `3MF com a letra e o nome, cada um na sua placa (${nome})`);
      await f('label:has(input[name="quantos"][value="lote"])').click();
      await f('textarea[name="lista"]').fill('Ana\nJoão');
      await pronto('r.quantos === 2');
      confere(await pagina.evaluate(() => window.__planos.letraempe.resultado.malha.objetos.length) === 4, 'lista: uma letra e um nome para cada');
      confere(erros.length === 0, 'sem erros no console (letra em pé)', erros.join(' | '));
      await contexto.close();
      await conferirNoCelular('letraempe');
    }

    console.log('\n[plano: placa de encaixar]');
    if (rodar('plano: placa de encaixar')) {
      const { contexto, pagina, erros, pronto, baixarPlano, f } = await abrirPlano(APARELHOS.pc4gb, 'placa');
      confere(await pagina.evaluate(() => { const r = window.__planos.placa.resultado; return !!r.previa && r.pecas.length === 7 && r.placas === 4; }), 'a base e seis letras, montadas na tela, em quatro placas');
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-placa-pc.png') });
      await f('label:has(input[name="pintar"][value="escolher"])').click();
      await pronto('r.receita.pintar === "escolher"');
      const antes = await pagina.evaluate(() => window.__planos.placa.resultado.letras.map((l) => l.fil).join());
      await f('.letra-cor').nth(1).click();
      await pronto('r.receita.coresLetras.length === 6');
      const depois = await pagina.evaluate(() => window.__planos.placa.resultado.letras.map((l) => l.fil).join());
      confere(antes === '1,2,3,1,2,3' && depois === '1,3,3,1,2,3', 'tocar na letra troca só a cor dela', `${antes} → ${depois}`);
      await f('label:has(input[name="ver"][value="mesa"])').click();
      await pronto('!r.previa');
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-placa-mesa-pc.png') });
      const { nome, m } = await baixarPlano();
      confere(m.objetos.length === 7 && m.placas.length === 4 && m.objetos[0].nome === 'Base Helena', `3MF com a base e as letras, uma cor por placa (${nome})`);
      await f('label:has(input[name="quantos"][value="lote"])').click();
      await f('textarea[name="lista"]').fill('Ana\nDavi');
      await pronto('r.quantos === 2');
      confere(await pagina.evaluate(() => window.__planos.placa.resultado.malha.objetos.length) === 9, 'lista: uma placa para cada nome');
      confere(await f('label:has(input[name="pintar"][value="escolher"])').isHidden() && await f('label:has(input[name="pintar"][value="variadas"])').evaluate((e) => e.classList.contains('ativa')), 'na lista não dá para escolher letra por letra: valem as coloridas');
      // o filamento 1 fica quase da cor da base (branca): as letras param de usar ele
      const usa1 = () => pagina.evaluate(() => window.__planos.placa.resultado.malha.objetos.filter((o) => o.partes[0].extrusora === 1).length);
      const antes1 = await usa1();
      await f('.cores-livres [data-filamento="1"]').click();
      await f('.cor-pronta[data-cor="#F7EBD0"]').click();
      await pronto('r.quantos === 2 && r.receita.cores[0] === "#F7EBD0"');
      confere(antes1 > 0 && await usa1() === 0, 'lista: trocar a cor do AMS refaz a escolha das letras', `${antes1} → ${await usa1()}`);
      confere(erros.length === 0, 'sem erros no console (placa)', erros.join(' | '));
      await contexto.close();
      await conferirNoCelular('placa', async (c) => { await c.f('label:has(input[name="pintar"][value="escolher"])').click(); await c.pronto('r.receita.pintar === "escolher"'); });
    }

    console.log('\n[plano: alfabeto avulso]');
    if (rodar('plano: alfabeto avulso')) {
      const { contexto, pagina, erros, pronto, baixarPlano, f } = await abrirPlano(APARELHOS.pc4gb, 'alfabeto');
      await f('[data-plano="alfabeto"]').click();
      await pronto('r.pecas.length === 26');
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-alfabeto-pc.png') });
      const t = await pagina.evaluate(() => window.__planos.alfabeto.resultado.malha.placas.map((p) => new Set(p.objetos.map((o) => window.__planos.alfabeto.resultado.malha.objetos[o].partes[0].extrusora)).size).join());
      confere(/^1(,1)*$/.test(t), 'A a Z: cada placa com uma cor só', t);
      await f('[data-plano="limpar"]').click();
      await pagina.waitForFunction(() => /Digite as letras/.test(document.querySelector('#avisos-alfabeto').textContent));
      await f('[data-plano="simbolos"]').click();
      await f('input[name="quantidade"]').fill('3');
      await pronto('r.pecas.length === 12');
      await f('label:has(input[name="pintar"][value="uma"])').click();
      await pronto('r.receita.pintar === "uma" && r.placas === 1');
      const { nome, m } = await baixarPlano();
      confere(m.objetos.length === 12 && m.objetos[0].nome === 'coração', `símbolos, três de cada, numa placa (${nome})`);
      await f('[name="texto"]').fill('JOÃO');
      await f('input[name="quantidade"]').fill('1');
      await f('label:has(> input[name="lapis"])').click();
      await pronto('r.receita.lapis && r.pecas.length === 4 && r.medidas.espessura > 11.9');
      confere(await f('input[name="grossuraLapis"]').isVisible() && await f('input[name="grossura"]').isHidden() && await f('input[name="altura"]').inputValue() === '13', 'letras para o lápis: 13 mm de altura e 12 de espessura');
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-alfabeto-lapis-pc.png') });
      const furadas = (await baixarPlano()).m.objetos.map((o) => o.nome[0]).sort().join('');
      confere(furadas === 'JOOÃ', '3MF com as letras furadas, com acento', furadas);
      confere(erros.length === 0, 'sem erros no console (alfabeto)', erros.join(' | '));
      await contexto.close();
      await conferirNoCelular('alfabeto', async (c) => { await c.f('label:has(input[name="pintar"][value="escolher"])').click(); await c.pronto('r.receita.pintar === "escolher"'); });
    }

    console.log('\n[plano: topo de bolo]');
    if (rodar('plano: topo de bolo')) {
      const { contexto, pagina, erros, pronto, baixarPlano, f } = await abrirPlano(APARELHOS.pc4gb, 'topo');
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-topo-pc.png') });
      await f('label:has(input[name="palitos"][value="3"])').click();
      await f('label:has(input[name="tamanho"][value="200"])').click();
      await pronto('r.palitos.length === 3 && r.medidas.largura > 195');
      const t = await baixarPlano();
      confere(t.m.objetos[0].partes.map((p) => p.nome).join('|') === 'Contorno|Letras|Enfeite', `topo exportado (${t.nome})`);
      await Promise.all([pagina.waitForURL(/oficina\.html/, { timeout: 30000 }), pagina.click('.topo [data-acao="oficina"]')]);
      await pagina.waitForFunction(() => window.__fatiador && window.__fatiador.estado.malha, null, { timeout: 60000 });
      confere(true, 'Abrir na Oficina leva o topo de bolo');
      confere(erros.length === 0, 'sem erros no console (topo)', erros.join(' | '));
      await contexto.close();
      await conferirNoCelular('topo');
    }

    console.log('\n[plano: caixa labirinto]');
    if (rodar('plano: caixa labirinto')) {
      const { contexto, pagina, erros, pronto, baixarPlano, f } = await abrirPlano(APARELHOS.pc4gb, 'labirinto');
      confere(/labirinto de 15 × 6/.test(await pagina.textContent('#medidas')), 'abre pelo endereço #labirinto, com a caixa montada', await pagina.textContent('#medidas'));
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-labirinto-pc.png') });
      await f('label:has(input[name="ver"][value="fechada"])').click();
      await pronto('r.receita.ver === "fechada"');
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-labirinto-fechada.png') });
      await f('label:has(input[name="ver"][value="mesa"])').click();
      await pronto('r.receita.ver === "mesa" && !r.previa');
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-labirinto-mesa.png') });
      await f('label:has(input[name="ver"][value="aberta"])').click();
      await pronto('r.receita.ver === "aberta"');
      const l = await baixarPlano();
      confere(l.m.objetos.length === 2 && l.m.placas.length === 2 && l.m.objetos[1].partes.map((p) => p.nome).join('|') === 'Capa|Nome', `pote e capa, cada cor na sua placa (${l.nome})`);
      const cfg = JSON.parse(await (await JSZip.loadAsync(await readFile(join(RESULTADOS, l.nome)))).file('Metadata/project_settings.config').async('string'));
      confere(cfg.enable_support === '0' && cfg.wall_loops === '3', '3MF sem suporte e com 3 paredes', `${cfg.enable_support}, ${cfg.wall_loops}`);
      await f('[data-plano="sortear"]').click();
      await pronto('r.receita.numero !== 1');
      const [png] = await Promise.all([pagina.waitForEvent('download', { timeout: 30000 }), f('[data-plano="solucao"]').click()]);
      await png.saveAs(join(RESULTADOS, 'plano-labirinto-solucao.png'));
      const bytes = await readFile(join(RESULTADOS, 'plano-labirinto-solucao.png'));
      confere(/^Solucao_labirinto_\d+_Maria_Clara\.png$/.test(png.suggestedFilename()) && bytes.readUInt32BE(0) === 0x89504e47 && bytes.length > 10000, `solução em PNG (${png.suggestedFilename()}, ${Math.round(bytes.length / 1024)} KB)`);
      await f('input[name="texto"]').fill('');
      await pronto('r.receita.texto === ""');
      confere(!(await f('[data-grupo="letras"]').isVisible()), 'sem nome, os ajustes de letra somem');
      await f('[data-plano="guardar"]').click();
      await pagina.waitForFunction(() => window.__planos.labirinto.guardados.length === 1);
      confere(/Sem nome · nº \d+/.test(await f('.abrir-guardado strong').textContent()), 'guarda pelo número mesmo sem nome');
      await f('label:has(input[name="fazer"][value="teste"])').click();
      await pronto('r.folgas');
      confere(!(await f('input[name="altura"]').isVisible()) && !(await f('input[name="numero"]').isVisible()), 'no anel de teste, os campos da caixa somem');
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-labirinto-teste.png') });
      const t = await baixarPlano();
      confere(t.m.objetos.length === 4 && t.nome === 'Teste_caixa_labirinto_40mm.3mf', `anel de teste exportado (${t.nome})`);
      confere(erros.length === 0, 'sem erros no console (labirinto)', erros.join(' | '));
      await contexto.close();
      await conferirNoCelular('labirinto');
    }

    console.log('\n[plano: luminária]');
    if (rodar('plano: luminária')) {
      const { contexto, pagina, erros, pronto, baixarPlano, f } = await abrirPlano(APARELHOS.pc4gb, 'luminaria');
      confere(/^150 × [\d,]+ × 200 mm.*boca de 69 mm/.test(await pagina.textContent('#medidas')), 'abre pelo endereço #luminaria, com a cúpula montada', await pagina.textContent('#medidas'));
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-luminaria-losangos.png') });
      confere(!(await f('input[name="torcao"]').isVisible()), 'a torção só aparece nas ondas');
      for (const d of ['ondas', 'canelada', 'lisa']) {
        await f(`label:has(input[name="desenho"][value="${d}"])`).click();
        await pronto(`r.receita.desenho === "${d}"`);
        await pagina.screenshot({ path: join(RESULTADOS, `plano-luminaria-${d}.png`) });
        if (d === 'ondas') confere(await f('input[name="torcao"]').isVisible() && await f('input[name="relevo"]').inputValue() === '3', 'ondas: mostra a torção e já vem com o relevo dela');
      }
      confere(!(await f('input[name="relevo"]').isVisible()), 'na lisa, o relevo some');
      await f('label:has(input[name="desenho"][value="losangos"])').click();
      await f('label:has(input[name="corpo"][value="curvas"])').click();
      await f('input[name="altura"]').fill('232');
      await pronto('r.receita.desenho === "losangos" && r.receita.corpo === "curvas" && r.receita.altura === 232');
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-luminaria-curvas.png') });
      const c = await baixarPlano();
      confere(c.nome === 'Cupula_losangos_232x150mm.3mf' && c.m.objetos.length === 1, `cúpula exportada (${c.nome})`);
      const cfg = JSON.parse(await (await JSZip.loadAsync(await readFile(join(RESULTADOS, c.nome)))).file('Metadata/project_settings.config').async('string'));
      confere(cfg.enable_support === '0', '3MF sem suporte');
      await f('[data-plano="guardar"]').click();
      await pagina.waitForFunction(() => window.__planos.luminaria.guardados.length === 1);
      confere(/Trançado 232 × 150 mm/.test(await f('.abrir-guardado strong').textContent()), 'guarda com o desenho e o tamanho');
      await f('input[name="largura"]').fill('75');
      await pagina.waitForFunction(() => !window.__planos.luminaria.calculando && !window.__planos.luminaria.resultado);
      confere(/Estreita demais/.test(await f('.avisos-chaveiro').textContent()) && await pagina.locator('.topo [data-acao="exportar"]').isDisabled(), 'estreita demais: explica e não deixa exportar');
      await f('.abrir-guardado').click();
      await pronto('r.receita.largura === 150');
      await f('label:has(input[name="fazer"][value="teste"])').click();
      await pronto('r.bocas');
      confere(!(await f('input[name="altura"]').isVisible()) && await f('input[name="boca"]').isVisible(), 'no anel de teste, só fica a boca');
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-luminaria-teste.png') });
      const t = await baixarPlano();
      confere(t.m.objetos.length === 3 && t.nome === 'Teste_boca_69mm.3mf', `anel de teste exportado (${t.nome})`);
      confere(erros.length === 0, 'sem erros no console (luminária)', erros.join(' | '));
      await contexto.close();
      await conferirNoCelular('luminaria');
    }

    // ---------------- Balcão: chaveiro com nome (etapa 4.1a) ----------------
    console.log('\n[balcão]');
    if (rodar('balcão')) {
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb, 'balcao.html');
      const lerB = () => pagina.evaluate(() => {
        const e = window.__balcao;
        const r = e.resultado;
        return {
          ocupado: e.ocupado || e.calculando,
          texto: r && r.receita.texto, medidas: r && r.medidas,
          partes: r && r.malha.objetos[0].partes.map((p) => [p.nome, p.extrusora]),
          rotulo: document.getElementById('medidas').textContent,
        };
      });
      const esperarB = (texto) => pagina.waitForFunction((t) => {
        const e = window.__balcao;
        return !e.ocupado && !e.calculando && e.resultado && (t == null || e.resultado.receita.texto === t);
      }, texto, { timeout: 30000 });
      confere(await pagina.textContent('.versao') === VERSAO_BALCAO, `Balcão mostra a versão ${VERSAO_BALCAO}`);
      await esperarB(null);
      let b = await lerB();
      confere(b.medidas && b.medidas.alturaLetra === 14 && b.partes.join('|') === 'Base,1|Letras,4', `já abre com um chaveiro de exemplo (${b.rotulo})`);
      confere(await pagina.locator('#fontes .fonte').count() === FONTES.length && await pagina.locator('#fontes .fonte:visible').count() === 11, `${FONTES.length} fontes para escolher, com amostra: começa nas cursivas`);
      await pagina.click('#fontes [data-grupo-fontes="todas"]');
      confere(await pagina.locator('#fontes .fonte:visible').count() === FONTES.length, '"Todas" mostra todas');
      await pagina.click('#fontes [data-grupo-fontes="redonda"]');
      await pagina.fill('#campo-texto', 'Lúcia');
      await esperarB('Lúcia');
      b = await lerB();
      confere(/× 4 mm/.test(b.rotulo) && b.medidas.largura > 30, `digitar o nome refaz a prévia (${b.rotulo})`);
      // comprimento total: 70 mm
      await pagina.click('label:has(input[name="medida"][value="largura"])');
      await pagina.fill('#form-chaveiro input[name="largura"]', '70');
      await pagina.waitForFunction(() => window.__balcao.resultado && Math.abs(window.__balcao.resultado.medidas.largura - 70) < 1 && !window.__balcao.calculando, null, { timeout: 30000 });
      b = await lerB();
      confere(Math.abs(b.medidas.largura - 70) < 1, `medida pelo comprimento: ${b.medidas.largura.toFixed(1)} mm (pedido 70)`);
      // outra fonte e furo em cima
      await pagina.click('#fontes .fonte:has(input[value="titanone"])');
      await pagina.click('label:has(input[name="furo"][value="cima"])');
      await pagina.click('#slots-letras label:nth-child(3)');
      await pagina.waitForFunction(() => { const r = window.__balcao.resultado; return r && r.receita.furo === 'cima' && r.receita.filLetras === 3 && !window.__balcao.calculando && !window.__balcao.ocupado; }, null, { timeout: 30000 });
      b = await lerB();
      confere(b.partes.join('|') === 'Base,1|Letras,3', 'trocar fonte, furo e cor das letras refaz o chaveiro');
      await pagina.screenshot({ path: join(RESULTADOS, 'balcao-pc.png') });
      // exportar: 3MF com 1 objeto, 2 partes (base e letras) e os 4 filamentos da A1
      const [download] = await Promise.all([pagina.waitForEvent('download', { timeout: 60000 }), pagina.click('.topo [data-acao="exportar"]')]);
      const caminho3mf = join(RESULTADOS, download.suggestedFilename());
      await download.saveAs(caminho3mf);
      const lido = await ler3mf(readFileSync(caminho3mf), JSZip);
      const arestas = arestasRuins(lido);
      confere(download.suggestedFilename() === 'Chaveiro_Lucia.3mf' && lido.objetos.length === 1 && lido.objetos[0].partes.length === 2
        && lido.objetos[0].partes.map((p) => p.extrusora).join() === '1,3' && lido.filamentos.length === 4 && arestas === 0,
      `exporta "${download.suggestedFilename()}": 1 objeto, 2 partes (filamentos 1 e 3), 4 filamentos, malha fechada`, JSON.stringify({ o: lido.objetos.length, arestas, f: lido.filamentos.length, p: lido.objetos[0].partes.map((p) => p.extrusora) }));
      // a receita fica guardada: reabrir a página volta no mesmo chaveiro
      await pagina.waitForTimeout(700);
      await pagina.reload();
      await pagina.waitForFunction(() => document.documentElement.dataset.pronto === 'sim');
      await esperarB(null);
      b = await lerB();
      confere(b.texto === 'Lúcia' && b.partes.join('|') === 'Base,1|Letras,3', 'reabrir o Balcão volta no último chaveiro');
      // abrir na Oficina (pela caixa de entrada)
      await pagina.click('.topo [data-acao="oficina"]');
      await pagina.waitForFunction(() => window.__fatiador && document.documentElement.dataset.pronto === 'sim', null, { timeout: 30000 });
      await esperarCarregar(pagina, 'Chaveiro_Lucia.3mf');
      const naOficina = await estado(pagina);
      const partesOf = await pagina.evaluate(() => window.__fatiador.estado.malha.objetos[0].partes.map((p) => p.extrusora).join());
      confere(naOficina.objetos.length === 1 && partesOf === '1,3' && !naOficina.erroVisivel, '"Abrir na Oficina" abre o chaveiro lá, com as 2 partes');
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();

      // 4.1b: estilos, traços finos e guardados
      {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb, 'balcao.html');
        const esperarR = (cond, arg) => pagina.waitForFunction(([c, a]) => {
          const e = window.__balcao;
          return !e.calculando && e.resultado && new Function('r', 'a', `return ${c}`)(e.resultado, a);
        }, [cond, arg], { timeout: 30000 });
        await esperarR('true');
        await pagina.fill('#campo-texto', 'Ágata');
        await pagina.click('label:has(input[name="estilo"][value="embutido"])');
        await esperarR('r.receita.estilo === "embutido" && r.receita.texto === "Ágata"');
        let t = await pagina.textContent('#medidas');
        confere(/× 3 mm/.test(t) && /rentes/.test(await pagina.textContent('#dica-estilo')), `letras embutidas: topo liso, 3 mm no total (${t})`);
        await pagina.click('label:has(input[name="estilo"][value="mesa"])');
        await esperarR('r.receita.estilo === "mesa"');
        t = await pagina.textContent('#medidas');
        confere(await pagina.isHidden('#secao-furo') && /× 10 × /.test(t), `nome de mesa: sem furo, base de 10 mm de fundo (${t})`);
        await pagina.screenshot({ path: join(RESULTADOS, 'balcao-mesa.png') });
        const [dlMesa] = await Promise.all([pagina.waitForEvent('download', { timeout: 60000 }), pagina.click('.topo [data-acao="exportar"]')]);
        const caminhoMesa = join(RESULTADOS, dlMesa.suggestedFilename());
        await dlMesa.saveAs(caminhoMesa);
        const lidoMesa = await ler3mf(readFileSync(caminhoMesa), JSZip);
        confere(dlMesa.suggestedFilename() === 'Nome_de_mesa_Agata.3mf' && lidoMesa.objetos[0].partes.length === 2 && arestasRuins(lidoMesa) === 0,
          `nome de mesa exporta "${dlMesa.suggestedFilename()}" com 2 partes fechadas`);
        // traço fino: avisa; "engrossar" resolve
        await pagina.click('label:has(input[name="estilo"][value="relevo"])');
        await pagina.fill('#campo-texto', 'João Lúcia Ágata');
        await pagina.click('#fontes .fonte:has(input[value="kaushan"])');
        await pagina.fill('#form-chaveiro input[name="altura"]', '8');
        await esperarR('r.receita.fonte === "kaushan" && r.receita.altura === 8 && r.receita.estilo === "relevo" && r.receita.texto === "João Lúcia Ágata"');
        const avisoFino = await pagina.textContent('#avisos-chaveiro');
        confere(await pagina.isVisible('#avisos-chaveiro') && /falhadas/.test(avisoFino), 'letra cursiva pequena: avisa do traço fino para o bico de 0,4');
        await pagina.click('#form-chaveiro label.caixa-marcar:has(input[name="engrossar"])');
        await esperarR('r.receita.engrossar === true');
        t = await pagina.textContent('#medidas');
        confere(!(/falhadas/.test(await pagina.textContent('#avisos-chaveiro'))) && /engrossado/.test(t), `"Engrossar traços finos" tira o aviso (${t.split(' · ').pop()})`);
        // guardar, mudar, abrir o guardado, reabrir a página, apagar
        await pagina.click('[data-acao="guardar"]');
        await pagina.waitForFunction(() => document.querySelectorAll('#lista-guardados li').length === 1);
        const item = await pagina.textContent('#lista-guardados li');
        await pagina.fill('#campo-texto', 'Outro');
        await pagina.click('label:has(input[name="estilo"][value="mesa"])');
        await esperarR('r.receita.texto === "Outro" && r.receita.estilo === "mesa"');
        await pagina.click('#lista-guardados .abrir-guardado');
        await esperarR('r.receita.texto === "João Lúcia Ágata" && r.receita.estilo === "relevo" && r.receita.fonte === "kaushan" && r.receita.engrossar');
        confere(await pagina.inputValue('#campo-texto') === 'João Lúcia Ágata' && /Kaushan/.test(item), `guardar e abrir o guardado volta igual (${item.trim()})`);
        await pagina.reload();
        await pagina.waitForFunction(() => document.documentElement.dataset.pronto === 'sim' && document.querySelectorAll('#lista-guardados li').length === 1, null, { timeout: 30000 });
        confere(true, 'os guardados continuam lá depois de recarregar');
        const projetosOficina = await pagina.evaluate(async () => (await (await import('./js/base/projetos.js')).listarProjetos()).length);
        confere(projetosOficina === 0, 'os guardados do Balcão não aparecem nos projetos da Oficina');
        await pagina.click('#lista-guardados .apagar-guardado');
        await pagina.waitForFunction(() => document.querySelectorAll('#lista-guardados li').length === 0 && !document.getElementById('sem-guardados').hidden);
        confere(true, 'apagar tira da lista');
        // embutido aberto na Oficina: sem aviso de malha estragada
        await pagina.click('label:has(input[name="estilo"][value="embutido"])');
        await esperarR('r.receita.estilo === "embutido"');
        await pagina.click('.topo [data-acao="oficina"]');
        await pagina.waitForFunction(() => window.__fatiador && document.documentElement.dataset.pronto === 'sim', null, { timeout: 30000 });
        await esperarCarregar(pagina, 'Chaveiro_Joao_Lucia_Agata.3mf');
        const of = await estado(pagina);
        const avisoMalha = await pagina.evaluate(() => { const a = document.getElementById('aviso-malha'); return a && !a.hidden ? a.textContent.trim().slice(0, 120) : ''; });
        confere(of.objetos.length === 1 && !of.erroVisivel && !avisoMalha, 'letras embutidas abrem na Oficina sem aviso de malha', avisoMalha);
        confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
        await contexto.close();
      }

      // 4.3a: lote de nomes (lista -> chaveiros nas placas, um 3MF só ou um ZIP por nome)
      {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb, 'balcao.html');
        const esperarL = (cond, arg) => pagina.waitForFunction(([c, a]) => {
          const e = window.__balcao;
          return !e.calculando && !e.ocupado && e.lote && new Function('l', 'a', `return ${c}`)(e.lote, a);
        }, [cond, arg], { timeout: 60000 });
        await pagina.waitForFunction(() => window.__balcao.resultado && !window.__balcao.calculando, null, { timeout: 30000 });
        await pagina.click('label:has(input[name="quantos"][value="lote"])');
        confere(await pagina.isVisible('#campo-lote') && await pagina.isHidden('#campo-texto'), 'lote: a caixa de nomes troca o campo do nome');
        await pagina.fill('#campo-lote', 'Ana\nJoão\n\n  Maria   Clara  \nPedro\nAna');
        await esperarL('l.nomes.length === 5');
        let l = await pagina.evaluate(() => { const x = window.__balcao.lote; return { nomes: x.nomes, placas: x.placas, objetos: x.malha.objetos.map((o) => o.nome) }; });
        let t = await pagina.textContent('#medidas');
        confere(l.nomes.join('|') === 'Ana|João|Maria Clara|Pedro|Ana' && /5 chaveiros/.test(t) && /1 placa/.test(t) && /≈ [\d,]+ g/.test(t)
          && /5 nomes/.test(await pagina.textContent('#dica-lote')), `lote de 5 nomes numa placa, com gramas (${t})`);
        await pagina.screenshot({ path: join(RESULTADOS, 'balcao-lote.png') });
        const [dlLote] = await Promise.all([pagina.waitForEvent('download', { timeout: 60000 }), pagina.click('.topo [data-acao="exportar"]')]);
        const caminhoLote = join(RESULTADOS, dlLote.suggestedFilename());
        await dlLote.saveAs(caminhoLote);
        const lidoLote = await ler3mf(readFileSync(caminhoLote), JSZip);
        const dentroDaMesa = lidoLote.objetos.every((o) => o.matriz && o.matriz[9] > 0 && o.matriz[9] < 256 && o.matriz[10] > 0 && o.matriz[10] < 256);
        confere(dlLote.suggestedFilename() === 'Chaveiros_lote_5_nomes.3mf' && lidoLote.objetos.length === 5 && lidoLote.placas.length === 1
          && lidoLote.objetos.every((o) => o.partes.length === 2) && lidoLote.objetos.map((o) => o.nome).join('|') === 'Chaveiro Ana|Chaveiro João|Chaveiro Maria Clara|Chaveiro Pedro|Chaveiro Ana'
          && arestasRuins(lidoLote) === 0 && dentroDaMesa,
        `exporta o lote "${dlLote.suggestedFilename()}": 5 objetos com o nome de cada um, 2 partes cada, dentro da placa 1, malha fechada`,
        JSON.stringify({ o: lidoLote.objetos.map((o) => o.nome), pl: lidoLote.placas.length, dentroDaMesa }));
        // um arquivo por nome (ZIP)
        const [dlZip] = await Promise.all([pagina.waitForEvent('download', { timeout: 60000 }), pagina.click('#linha-lote [data-acao="zip"]')]);
        const caminhoZip = join(RESULTADOS, dlZip.suggestedFilename());
        await dlZip.saveAs(caminhoZip);
        const zip = await JSZip.loadAsync(readFileSync(caminhoZip));
        const arquivos = Object.keys(zip.files).sort();
        const um = await ler3mf(await zip.file('Chaveiro_Maria_Clara.3mf').async('uint8array'), JSZip);
        confere(arquivos.join('|') === 'Chaveiro_Ana.3mf|Chaveiro_Ana_2.3mf|Chaveiro_Joao.3mf|Chaveiro_Maria_Clara.3mf|Chaveiro_Pedro.3mf' && um.objetos.length === 1 && um.objetos[0].partes.length === 2 && arestasRuins(um) === 0,
          `ZIP com um 3MF por nome (${arquivos.join(', ')})`);
        // muitos nomes grandes: vão para mais de uma placa
        const muitos = Array.from({ length: 24 }, (_, i) => `Maria Eduarda ${i + 1}`).join('\n');
        await pagina.fill('#form-chaveiro input[name="altura"]', '20');
        await pagina.fill('#campo-lote', muitos);
        await esperarL('l.nomes.length === 24 && l.receita.altura === 20');
        l = await pagina.evaluate(() => { const x = window.__balcao.lote; return { placas: x.placas, nPlacas: x.malha.placas.length, porPlaca: x.malha.placas.map((p) => p.objetos.length) }; });
        t = await pagina.textContent('#medidas');
        confere(l.placas >= 2 && l.nPlacas === l.placas && l.porPlaca.reduce((a, b) => a + b, 0) === 24, `lote que não cabe numa placa vai para ${l.placas} placas (${l.porPlaca.join(' + ')})`);
        // guardar o lote, recarregar: volta no lote, e o guardado abre igual
        await pagina.fill('#campo-lote', 'Ana\nJoão\nPedro');
        await esperarL('l.nomes.length === 3');
        await pagina.click('[data-acao="guardar"]');
        await pagina.waitForFunction(() => document.querySelectorAll('#lista-guardados li').length === 1);
        const itemLote = (await pagina.textContent('#lista-guardados li')).trim();
        await pagina.waitForTimeout(500);
        await pagina.reload();
        await pagina.waitForFunction(() => document.documentElement.dataset.pronto === 'sim', null, { timeout: 30000 });
        await esperarL('l.nomes.length === 3');
        confere(/^Lote: Ana, João, Pedro/.test(itemLote) && await pagina.isVisible('#campo-lote'), `o lote fica guardado e volta ao reabrir (${itemLote.slice(0, 40)})`);
        await pagina.click('label:has(input[name="quantos"][value="um"])');
        await pagina.waitForFunction(() => window.__balcao.resultado && !window.__balcao.lote && !window.__balcao.calculando, null, { timeout: 30000 });
        await pagina.click('#lista-guardados .abrir-guardado');
        await esperarL('l.nomes.join() === "Ana,João,Pedro"');
        confere(await pagina.isVisible('#campo-lote'), 'abrir o lote guardado volta para o modo lote');
        await pagina.click('#lista-guardados .apagar-guardado');
        await pagina.click('label:has(input[name="quantos"][value="um"])');
        await pagina.waitForFunction(() => window.__balcao.resultado && !window.__balcao.calculando, null, { timeout: 30000 });
        confere(erros.length === 0, 'sem erros no console (lote)', erros.join(' | '));
        await contexto.close();
      }

      // 4.3b: enfeites no chaveiro, pingentes junto e o produto "Pingentes"
      {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb, 'balcao.html');
        const esperarR = (cond) => pagina.waitForFunction((c) => {
          const e = window.__balcao;
          return !e.calculando && e.resultado && new Function('r', `return ${c}`)(e.resultado);
        }, cond, { timeout: 30000 });
        await esperarR('true');
        const nomesPartes = () => pagina.evaluate(() => window.__balcao.resultado.malha.objetos[0].partes.map((p) => `${p.nome}:${p.extrusora}`).join('|'));
        confere(await pagina.locator('#formas-enfeite .forma').count() === 23 && await pagina.locator('#formas-enfeite svg[data-forma="flor"] path.miolo').count() === 1,
          '23 botões de enfeite (nenhum + 22 formas), com o desenho de cada uma');
        await pagina.fill('#campo-texto', 'Lívia');
        await pagina.click('#formas-enfeite label:has(input[value="flor"])');
        await pagina.click('label:has(input[name="posEnfeite"][value="pingo"])');
        await pagina.click('#slots-miolo label:nth-child(2)');
        await esperarR('r.receita.texto === "Lívia" && r.receita.enfeite === "flor" && r.receita.posEnfeite === "pingo" && r.receita.filMiolo === 2');
        confere(await nomesPartes() === 'Base:1|Letras:4|Enfeite:4|Miolo:2' && await pagina.isVisible('#cor-miolo') && !(await pagina.isVisible('#avisos-chaveiro')),
          `flor no pingo do i, com o miolo em outra cor (${await nomesPartes()})`);
        await pagina.fill('#campo-texto', 'Ana');
        await esperarR('r.receita.texto === "Ana"');
        confere(/depois do nome/.test(await pagina.textContent('#avisos-chaveiro')), 'nome sem "i": avisa que o enfeite foi para depois do nome');
        await pagina.click('label:has(input[name="posEnfeite"][value="depois"])');
        // pingente solto junto: 2 corações
        await pagina.click('#formas-pingente label:has(input[value="coracao"])');
        await pagina.fill('#form-chaveiro input[name="qtdPingente"]', '2');
        await esperarR('r.receita.pingente === "coracao" && r.receita.qtdPingente === 2 && r.receita.posEnfeite === "depois" && !!r.mesa');
        let t = await pagina.textContent('#medidas');
        confere(/\+ 2 pingentes \(coração/.test(t), `pingentes junto do chaveiro (${t})`);
        await pagina.screenshot({ path: join(RESULTADOS, 'balcao-enfeites.png') });
        const [dlE] = await Promise.all([pagina.waitForEvent('download', { timeout: 60000 }), pagina.click('.topo [data-acao="exportar"]')]);
        const caminhoE = join(RESULTADOS, dlE.suggestedFilename());
        await dlE.saveAs(caminhoE);
        const lidoE = await ler3mf(readFileSync(caminhoE), JSZip);
        confere(lidoE.objetos.map((o) => o.nome).join('|') === 'Chaveiro Ana|Pingente coração (Ana)|Pingente coração (Ana)'
          && lidoE.objetos[0].partes.length === 4 && arestasRuins(lidoE) === 0,
        `exporta o chaveiro com o enfeite e os 2 pingentes (${lidoE.objetos.map((o) => o.nome).join(', ')})`);
        // lote com pingente: 3 nomes + 2 pingentes cada
        await pagina.click('label:has(input[name="quantos"][value="lote"])');
        await pagina.fill('#campo-lote', 'Ana\nJoão\nPedro');
        await pagina.waitForFunction(() => { const l = window.__balcao.lote; return l && !window.__balcao.calculando && l.nomes.length === 3 && l.malha.objetos.length === 9; }, null, { timeout: 60000 });
        confere(/3 chaveiros \+ 6 pingentes/.test(await pagina.textContent('#medidas')), 'lote com pingentes: 3 chaveiros + 6 pingentes nas placas');
        await pagina.click('label:has(input[name="quantos"][value="um"])');
        await pagina.click('#formas-pingente label:has(input[value="nenhum"])');
        await pagina.click('#formas-enfeite label:has(input[value="nenhum"])');
        await esperarR('r.receita.enfeite === "nenhum" && r.receita.pingente === "nenhum" && !r.mesa');
        confere(await nomesPartes() === 'Base:1|Letras:4' && await pagina.isHidden('#opcoes-enfeite') && await pagina.isHidden('#cor-pingente'), 'sem enfeite: volta a 2 partes e as opções somem');
        // produto Pingentes
        await pagina.click('label:has(input[name="produto"][value="pingentes"])');
        const esperarP = (cond) => pagina.waitForFunction((c) => {
          const e = window.__pingentes;
          return e && !e.calculando && e.resultado && new Function('r', `return ${c}`)(e.resultado);
        }, cond, { timeout: 30000 });
        await esperarP('r.malha.objetos.length === 12');
        t = await pagina.textContent('#medidas');
        confere(await pagina.isVisible('#form-pingentes') && /12 pingentes \(flor\)/.test(t) && /1 placa/.test(t), `Pingentes: 12 flores numa placa (${t})`);
        await pagina.fill('#form-pingentes input[name="tamanho"]', '40');
        await pagina.fill('#form-pingentes input[name="quantidade"]', '30');
        await pagina.click('#slots-miolo-p label:nth-child(3)');
        await esperarP('r.receita.quantidade === 30 && r.receita.tamanho === 40 && r.receita.filMiolo === 3');
        const rp = await pagina.evaluate(() => { const r = window.__pingentes.resultado; return { placas: r.placas, partes: r.malha.objetos[0].partes.map((p) => p.nome).join('|') }; });
        confere(rp.placas === 2 && rp.partes === 'Pingente|Miolo', `30 flores de 40 mm com miolo colorido: ${rp.placas} placas`);
        await pagina.screenshot({ path: join(RESULTADOS, 'balcao-pingentes.png') });
        const [dlP] = await Promise.all([pagina.waitForEvent('download', { timeout: 60000 }), pagina.click('.topo [data-acao="exportar"]')]);
        const caminhoP = join(RESULTADOS, dlP.suggestedFilename());
        await dlP.saveAs(caminhoP);
        const lidoP = await ler3mf(readFileSync(caminhoP), JSZip);
        confere(dlP.suggestedFilename() === 'Pingentes_30_Flor.3mf' && lidoP.objetos.length === 30 && lidoP.placas.length === 2 && arestasRuins(lidoP) === 0,
          `exporta "${dlP.suggestedFilename()}": 30 pingentes em 2 placas, malha fechada`);
        await pagina.click('#formas-pingentes label:has(input[value="cruz"])');
        await esperarP('r.receita.forma === "cruz"');
        confere(/aba em cima/.test(await pagina.textContent('#avisos-pingentes')), 'cruz com furo no meio: avisa que o furo foi para a aba');
        // volta ao chaveiro: a vista mostra o chaveiro de novo; reabrir volta em Pingentes
        await pagina.waitForTimeout(400);
        await pagina.reload();
        await pagina.waitForFunction(() => document.documentElement.dataset.pronto === 'sim', null, { timeout: 30000 });
        await esperarP('r.receita.forma === "cruz" && r.receita.quantidade === 30');
        confere(await pagina.isVisible('#form-pingentes'), 'reabrir o Balcão volta nos pingentes, como estavam');
        await pagina.click('label:has(input[name="produto"][value="chaveiro"])');
        await pagina.waitForFunction(() => /letras de/.test(document.getElementById('medidas').textContent), null, { timeout: 30000 });
        confere(true, 'voltar para o chaveiro mostra o chaveiro na vista');
        confere(erros.length === 0, 'sem erros no console (enfeites)', erros.join(' | '));
        await contexto.close();
      }

      // 4.3c: segunda linha, formato da base e borda em outra cor
      {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb, 'balcao.html');
        const esperarR = (cond) => pagina.waitForFunction((c) => {
          const e = window.__balcao;
          return !e.calculando && e.resultado && new Function('r', `return ${c}`)(e.resultado);
        }, cond, { timeout: 30000 });
        await esperarR('true');
        const nomesPartes = () => pagina.evaluate(() => window.__balcao.resultado.malha.objetos[0].partes.map((p) => `${p.nome}:${p.extrusora}`).join('|'));
        const altura1 = await pagina.evaluate(() => window.__balcao.resultado.medidas.altura);
        confere(await pagina.isVisible('#campo-texto2') && await pagina.isHidden('#cor-aro') && await pagina.isHidden('#dica-linha2'), 'segunda linha à vista; a cor da borda só aparece quando marca');
        await pagina.fill('#campo-texto2', '20/12/2026');
        await esperarR('r.receita.texto2 === "20/12/2026"');
        const altura2 = await pagina.evaluate(() => window.__balcao.resultado.medidas.altura);
        confere(altura2 > altura1 * 1.3, `segunda linha embaixo: o chaveiro cresce para baixo (${altura1.toFixed(1)} → ${altura2.toFixed(1)} mm)`);
        await pagina.click('label:has(input[name="formato"][value="coracao"])');
        await pagina.click('#secao-formato label.caixa-marcar');
        await esperarR('r.receita.formato === "coracao" && r.receita.aro === true');
        await pagina.click('#slots-aro label:nth-child(3)');
        await esperarR('r.receita.filAro === 3');
        let t = await pagina.textContent('#medidas');
        confere(await nomesPartes() === 'Base:1|Letras:4|Borda:3' && await pagina.isVisible('#cor-aro') && !(await pagina.evaluate(() => document.getElementById('linha-aro').hidden)) && /borda bege/.test(t),
          `coração com borda em outra cor, três cores (${await nomesPartes()}; ${t.slice(0, 90)})`);
        await pagina.screenshot({ path: join(RESULTADOS, 'balcao-extras.png') });
        const [dlX] = await Promise.all([pagina.waitForEvent('download', { timeout: 60000 }), pagina.click('.topo [data-acao="exportar"]')]);
        const caminhoX = join(RESULTADOS, dlX.suggestedFilename());
        await dlX.saveAs(caminhoX);
        const lidoX = await ler3mf(readFileSync(caminhoX), JSZip);
        confere(lidoX.objetos.length === 1 && lidoX.objetos[0].partes.map((p) => p.nome).join('|') === 'Base|Letras|Borda' && arestasRuins(lidoX) === 0,
          `exporta o chaveiro de três cores (${dlX.suggestedFilename()}), malha fechada`);
        // guardar: o guardado mostra as duas linhas e o formato
        await pagina.click('[data-acao="guardar"]');
        await pagina.waitForFunction(() => document.querySelectorAll('#lista-guardados li').length === 1);
        const item = (await pagina.textContent('#lista-guardados li')).trim();
        confere(/Ana \/ 20\/12\/2026/.test(item) && /coração/.test(item) && /borda colorida/.test(item), `guardado com as duas linhas e o formato (${item.slice(0, 80)})`);
        await pagina.click('#lista-guardados .apagar-guardado');
        // lote: "Nome; linha 2" e a segunda linha comum
        await pagina.click('label:has(input[name="quantos"][value="lote"])');
        confere(await pagina.isVisible('#dica-linha2'), 'no lote, a dica explica o "Ana; 2026"');
        await pagina.fill('#campo-lote', 'Ana; Madrinha\nJoão\nPedro; Padrinho');
        await pagina.waitForFunction(() => { const l = window.__balcao.lote; return l && !window.__balcao.calculando && l.nomes.length === 3; }, null, { timeout: 60000 });
        const l = await pagina.evaluate(() => window.__balcao.lote.itens.map((x) => `${x.nome}=${x.r.receita.texto}+${x.r.receita.texto2}`).join('|'));
        confere(l === 'Ana / Madrinha=Ana+Madrinha|João=João+20/12/2026|Pedro / Padrinho=Pedro+Padrinho', `lote com a segunda linha de cada um (${l})`);
        const [dlZ] = await Promise.all([pagina.waitForEvent('download', { timeout: 60000 }), pagina.click('#linha-lote [data-acao="zip"]')]);
        const caminhoZ = join(RESULTADOS, dlZ.suggestedFilename());
        await dlZ.saveAs(caminhoZ);
        const arquivosZ = Object.keys((await JSZip.loadAsync(readFileSync(caminhoZ))).files).sort();
        confere(arquivosZ.join('|') === 'Chaveiro_Ana_Madrinha.3mf|Chaveiro_Joao.3mf|Chaveiro_Pedro_Padrinho.3mf', `ZIP com os nomes das duas linhas (${arquivosZ.join(', ')})`);
        await pagina.click('label:has(input[name="quantos"][value="um"])');
        // nome de mesa: sem segunda linha, formato e borda
        await pagina.click('label:has(input[name="estilo"][value="mesa"])');
        await esperarR('r.receita.estilo === "mesa"');
        confere(await pagina.isHidden('#linha-2') && await pagina.isHidden('#secao-formato') && await pagina.isHidden('#cor-aro') && !/Borda/.test(await nomesPartes()),
          'nome de mesa: sem segunda linha, formato e borda colorida');
        await pagina.click('#form-chaveiro details.finos summary');
        await pagina.click('[data-acao="padrao"]');
        await esperarR('r.receita.estilo === "mesa" && r.receita.formato === "contorno" && r.receita.aro === false && r.receita.texto2 === "20/12/2026"');
        await pagina.click('label:has(input[name="estilo"][value="relevo"])');
        await pagina.fill('#campo-texto2', '');
        await esperarR('r.receita.estilo === "relevo" && r.receita.texto2 === ""');
        confere(erros.length === 0, 'sem erros no console (extras)', erros.join(' | '));
        await contexto.close();
      }

      // celular
      const cel = await abrirApp(navegador, base, APARELHOS.s23, 'balcao.html');
      await cel.pagina.waitForFunction(() => window.__balcao.resultado && !window.__balcao.calculando, null, { timeout: 30000 });
      const larg = await cel.pagina.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
      confere(larg[0] <= larg[1], 'S23 Ultra: sem rolar para o lado', JSON.stringify(larg));
      confere(await visivelNaTela(cel.pagina, '#area-3d') && await visivelNaTela(cel.pagina, '.barra-inferior [data-acao="exportar"]'), 'S23 Ultra: prévia em cima e o botão Exportar embaixo');
      await cel.pagina.locator('[data-acao="guardar"]').tap();
      await cel.pagina.waitForFunction(() => document.querySelectorAll('#lista-guardados li').length === 1);
      await cel.pagina.locator('#form-chaveiro details.finos summary').tap();
      const pequenosB = [];
      for (const sel of ['#fontes', '#form-chaveiro label.caixa-marcar:has(input[name="engrossar"])', '#secao-furo', '#secao-formato', '#secao-enfeite', '#secao-pingente', '#form-chaveiro details.finos', '.guardados:has(#lista-guardados)']) {
        await cel.pagina.locator(sel).scrollIntoViewIfNeeded();
        pequenosB.push(...await alvosPequenos(cel.pagina));
      }
      confere(pequenosB.length === 0, 'S23 Ultra: alvos de toque com 44 px ou mais (fontes, engrossar, furo, ajustes, guardados)', [...new Set(pequenosB)].join(', '));
      await cel.pagina.locator('#campo-texto').fill('Zé');
      await cel.pagina.waitForFunction(() => window.__balcao.resultado && window.__balcao.resultado.receita.texto === 'Zé' && !window.__balcao.calculando, null, { timeout: 30000 });
      await cel.pagina.screenshot({ path: join(RESULTADOS, 'balcao-s23.png') });
      const [dl] = await Promise.all([cel.pagina.waitForEvent('download', { timeout: 60000 }), cel.pagina.locator('.barra-inferior [data-acao="exportar"]').tap()]);
      confere(dl.suggestedFilename() === 'Chaveiro_Ze.3mf', `S23 Ultra: exporta pelo botão de baixo (${dl.suggestedFilename()})`);
      await cel.pagina.locator('#botao-apps').tap();
      await cel.pagina.waitForFunction(() => document.querySelector('.cartoes'), null, { timeout: 30000 });
      confere(true, 'S23 Ultra: botão Apps volta à tela inicial');
      confere(cel.erros.length === 0, 'sem erros no console (S23)', cel.erros.join(' | '));
      await cel.contexto.close();
    }

    // ---------------- Mapas: escolher o lugar (bloco M1) ----------------
    console.log('\n[mapas]');
    if (rodar('mapas')) {
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb, 'mapas.html');
      const lerM = () => pagina.evaluate(() => {
        const e = window.__mapas, r = e.receita;
        const m = document.getElementById('moldura').getBoundingClientRect();
        return { receita: r, moldura: [m.width, m.height], circulo: document.getElementById('moldura').classList.contains('circulo'), medidas: document.getElementById('medidas').textContent, lugar: document.getElementById('lugar-atual').textContent, escala: document.getElementById('escala').textContent };
      });
      confere(await pagina.textContent('.versao') === VERSAO_MAPAS, `Mapas mostra a versão ${VERSAO_MAPAS}`);
      confere(await pagina.isChecked('input[name="modoCores"][value="economico"]') && /Mar, açudes/.test(await pagina.textContent('#dica-modo')), 'cores no modo econômico por padrão');
      let m = await lerM();
      confere(m.receita.lugar === 'Serra de Maranguape' && Math.abs(m.receita.larguraArea - 12000) < 60 && m.moldura[0] > 300 && Math.abs(m.moldura[0] - m.moldura[1]) < 2,
        `abre na Serra de Maranguape com a moldura quadrada (${m.medidas})`, JSON.stringify(m));
      confere(/12 km × 12 km/.test(m.medidas) && /150 × 150 mm/.test(m.medidas) && /1 mm na peça = 80 m/.test(m.escala), `medidas e escala (${m.escala})`);
      confere(servicosMapa.ladrilhos > 0, `o mapa pediu os ladrilhos do OpenStreetMap (${servicosMapa.ladrilhos})`);
      // M1b: gerar o relevo da serra (de mentira): baixa, monta a peça fechada e mostra em 3D
      const lerR = () => pagina.evaluate(() => {
        const e = window.__mapas;
        const res = e.resultado;
        let abertas = -1;
        if (res) {
          const ind = res.malha.indices, cont = new Map();
          for (let t = 0; t < ind.length; t += 3) {
            for (let k = 0; k < 3; k++) {
              const a = ind[t + k], b = ind[t + (k + 1) % 3];
              const ch = a < b ? a + ',' + b : b + ',' + a;
              cont.set(ch, (cont.get(ch) || 0) + 1);
            }
          }
          abertas = 0;
          for (const n of cont.values()) if (n !== 2) abertas++;
        }
        return {
          medidas: res && res.medidas, info: res && res.info, abertas, vista: e.vista,
          texto: document.getElementById('medidas-relevo').textContent,
          ve3d: !document.getElementById('area-3d').hidden, veMapa: !document.getElementById('area-mapa').hidden,
          aviso: !document.getElementById('aviso-area').hidden,
          avisos: [...document.querySelectorAll('#avisos-relevo li')].map((li) => li.textContent),
        };
      });
      const esperarRelevo = () => pagina.waitForFunction(() => window.__mapas.resultado && !window.__mapas.calculando && !window.__mapas.baixando, null, { timeout: 30000 });
      confere(await pagina.isDisabled('input[name="vista"][value="relevo"]'), 'antes de gerar, a vista "Relevo 3D" fica desligada');
      await pagina.click('#form-relevo .botao-gerar');
      await esperarRelevo();
      await pagina.waitForTimeout(200);
      let rel = await lerR();
      const baixados = servicosMapa.relevo;
      // v0.0.7: as cores principais do mapa viraram os filamentos (sem preto e branco fixos)
      const pal = await pagina.evaluate(() => window.__mapas.slots.map((s) => s.cor));
      const rgbP = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
      const pertoP = (c, alvo) => Math.hypot(...rgbP(c).map((v, i) => v - alvo[i])) < 16;
      const neutraP = (c) => { const v = rgbP(c); return Math.max(...v) - Math.min(...v) < 20; };
      confere(pertoP(pal[0], CORES_LADRILHO.plantacao) && pertoP(pal[1], CORES_LADRILHO.agua) && pertoP(pal[2], CORES_LADRILHO.mata) && pertoP(pal[3], CORES_LADRILHO.estrada) && !pal.some(neutraP),
        `as cores do mapa viram os filamentos: terreno, água, verde e ruas, sem preto nem branco (${pal.join(' ')})`);
      confere(/sem preto e branco fixos/.test(await pagina.textContent('#dica-ams')), 'a dica diz que as cores vêm do mapa');
      confere(baixados > 0 && baixados <= 64, `"Gerar relevo" baixa as alturas (${baixados} ladrilhos)`);
      confere(rel.vista === 'relevo' && rel.ve3d && !rel.veMapa && await pagina.locator('#area-3d canvas').count() === 1, 'mostra a peça em 3D no lugar do mapa');
      confere(rel.abertas === 0, `a peça é fechada (${rel.info.triangulos.toLocaleString('pt-BR')} triângulos na tela, passo ${rel.info.passo.toFixed(2)} mm)`, String(rel.abertas));
      confere(Math.abs(rel.medidas.largura - 150) < 0.01 && Math.abs(rel.medidas.profundidade - 150) < 0.01 && rel.medidas.relevo > 18 && rel.medidas.relevo < 24 && rel.medidas.base === 3,
        `150 × 150 mm, base de 3 mm e relevo de ${rel.medidas.relevo.toFixed(1)} mm (serra de 850 m com exagero de 200 %)`, JSON.stringify(rel.medidas));
      confere(/150 × 150 ×/.test(rel.texto) && /relevo de/.test(rel.texto) && / g/.test(rel.texto), `medidas na tela: ${rel.texto}`);
      // exagero e nível da água: refaz sem baixar de novo
      await pagina.fill('#form-relevo input[name="exagero"]', '100');
      await esperarRelevo();
      await pagina.waitForFunction(() => window.__mapas.resultado.receita.exagero === 100 && !window.__mapas.calculando, null, { timeout: 10000 });
      const rel100 = await lerR();
      confere(Math.abs(rel100.medidas.relevo - rel.medidas.relevo / 2) < 0.6 && servicosMapa.relevo === baixados, `exagero de 100 %: relevo de ${rel100.medidas.relevo.toFixed(1)} mm, sem baixar de novo`);
      await pagina.fill('#form-relevo input[name="nivelAgua"]', '400');
      await pagina.waitForFunction(() => window.__mapas.resultado.receita.nivelAgua === 400 && !window.__mapas.calculando, null, { timeout: 10000 });
      const relAgua = await lerR();
      confere(relAgua.medidas.relevo < rel100.medidas.relevo - 3 && relAgua.abertas === 0, `nível da água em 400 m: só o alto da serra fica acima (${relAgua.medidas.relevo.toFixed(1)} mm)`);
      await pagina.fill('#form-relevo input[name="nivelAgua"]', '0');
      await pagina.fill('#form-relevo input[name="exagero"]', '200');
      await pagina.waitForFunction(() => window.__mapas.resultado.receita.exagero === 200 && window.__mapas.resultado.receita.nivelAgua === 0 && !window.__mapas.calculando, null, { timeout: 10000 });
      // reabrir: as alturas ficaram guardadas (o relevo volta sem baixar)
      await pagina.waitForTimeout(300);
      await pagina.reload();
      await pagina.waitForFunction(() => document.documentElement.dataset.pronto === 'sim');
      await esperarRelevo();
      rel = await lerR();
      confere(servicosMapa.relevo === baixados && rel.vista === 'mapa' && !(await pagina.isDisabled('input[name="vista"][value="relevo"]')),
        'reabrir: o relevo volta das alturas guardadas, sem baixar de novo');
      await pagina.click('label:has(input[name="vista"][value="relevo"])');
      await pagina.waitForTimeout(150);
      confere((await lerR()).ve3d, 'a vista "Relevo 3D" mostra a peça guardada');
      await pagina.screenshot({ path: join(RESULTADOS, 'mapas-relevo-pc.png') });
      await pagina.click('label:has(input[name="vista"][value="mapa"])');
      await pagina.waitForTimeout(150);
      confere((await lerR()).veMapa, 'volta para o mapa');
      // M2a: a serra de mentira tem mar (−20 m) na beira leste: sai em duas partes (terreno e mar)
      const lerPartes = () => pagina.evaluate(() => window.__mapas.resultado.malha.objetos[0].partes.map((p) => `${p.nome}:${p.extrusora}`).join('|'));
      confere(await lerPartes() === 'Terreno:1|Mar e lagos:2', `o mar sai azul numa parte só dele (${await lerPartes()})`);
      // M1c: cor, exportar e guardar (terreno no filamento 2 = mesma cor do mar: uma parte só)
      await pagina.click('#faixas [data-faixa="0"] label:nth-child(2)');
      await pagina.waitForFunction(() => window.__mapas.resultado.receita.faixas[0].filamento === 2 && !window.__mapas.calculando, null, { timeout: 10000 });
      const partesTela = await pagina.evaluate(() => window.__mapas.resultado.malha.objetos[0].partes.map((p) => p.extrusora).join());
      confere(partesTela === '2', 'a cor escolhida (filamento 2, o da água) vai para a peça; o mar na mesma cor não vira outra parte');
      const [dlRel] = await Promise.all([pagina.waitForEvent('download', { timeout: 60000 }), pagina.click('.topo [data-acao="exportar"]')]);
      const caminhoRel = join(RESULTADOS, dlRel.suggestedFilename());
      await dlRel.saveAs(caminhoRel);
      const lidoRel = await ler3mf(readFileSync(caminhoRel), JSZip);
      const mRel = lidoRel.objetos[0].matriz || [];
      confere(/^Relevo_Serra.*Maranguape\.3mf$/.test(dlRel.suggestedFilename()) && lidoRel.objetos.length === 1 && lidoRel.objetos[0].partes.map((p) => `${p.nome},${p.extrusora}`).join() === 'Relevo,2'
        && lidoRel.filamentos.length === 4 && arestasRuins(lidoRel) === 0 && mRel[9] > 50 && mRel[9] < 206 && mRel[10] > 50 && mRel[10] < 206,
      `exporta "${dlRel.suggestedFilename()}": 1 objeto fechado no filamento 2, na placa`, JSON.stringify({ o: lidoRel.objetos.length, m: mRel, p: lidoRel.objetos[0].partes.map((p) => p.extrusora) }));
      const trisExp = lidoRel.indices.length / 3;
      confere(trisExp > 3 * rel.info.triangulos, `o 3MF leva a malha completa (${trisExp.toLocaleString('pt-BR')} triângulos; a tela usa ${rel.info.triangulos.toLocaleString('pt-BR')})`);
      await pagina.click('[data-acao="guardar"]');
      await pagina.waitForSelector('#lista-guardados li', { timeout: 10000 });
      confere(/Serra de Maranguape/.test(await pagina.textContent('#lista-guardados')) && await pagina.isHidden('#sem-guardados'), `"Guardar este relevo" põe na lista (${(await pagina.textContent('#lista-guardados .abrir-guardado small')).trim()})`);
      // M2a: terreno em 3 faixas de altura + mar azul, estimativa de trocas e 3MF em partes
      await pagina.click('label:has(input[name="numFaixas"][value="3"])');
      await pagina.waitForFunction(() => window.__mapas.resultado.receita.faixas.length === 3 && !window.__mapas.calculando, null, { timeout: 20000 });
      let cores = await pagina.evaluate(() => {
        const e = window.__mapas;
        return { faixas: e.resultado.receita.faixas, partes: e.resultado.malha.objetos[0].partes.map((p) => `${p.nome}:${p.extrusora}`), estimativa: e.resultado.estimativa, texto: document.getElementById('estimativa').textContent, linhas: document.querySelectorAll('#faixas .faixa').length };
      });
      confere(cores.linhas === 3 && cores.faixas.map((f) => f.filamento).join() === '3,1,4' && cores.faixas[1].desde > 0 && cores.faixas[2].desde > cores.faixas[1].desde,
        `3 faixas: cores de partida 3, 1 e 4 (verde embaixo, terreno no meio) e alturas divididas por igual (${cores.faixas.slice(1).map((f) => f.desde).join(' e ')} m)`, JSON.stringify(cores.faixas));
      await pagina.click('#slots-mar label:nth-child(3)'); // mar na cor da faixa de baixo
      await pagina.waitForFunction(() => window.__mapas.resultado.receita.mar === 3 && !window.__mapas.calculando, null, { timeout: 20000 });
      cores = await pagina.evaluate(() => ({ partes: window.__mapas.resultado.malha.objetos[0].partes.map((p) => `${p.nome}:${p.extrusora}`) }));
      confere(cores.partes.length === 3 && cores.partes[0].startsWith('Terreno até') && cores.partes.at(-1).startsWith('Terreno acima') && cores.partes.every((p) => !p.startsWith('Mar')),
        `faixa de baixo engole o mar da mesma cor: ${cores.partes.join(' | ')}`);
      await pagina.click('#slots-mar label:nth-child(2)'); // mar azul de novo, para ver a parte dele
      await pagina.waitForFunction(() => window.__mapas.resultado.receita.mar === 2 && !window.__mapas.calculando, null, { timeout: 20000 });
      cores = await pagina.evaluate(() => ({ partes: window.__mapas.resultado.malha.objetos[0].partes.map((p) => `${p.nome}:${p.extrusora}`), estimativa: window.__mapas.resultado.estimativa, texto: document.getElementById('estimativa').textContent }));
      rel = await lerR();
      confere(cores.partes.length === 4 && cores.partes[3] === 'Mar e lagos:2' && rel.abertas === 0, `3 faixas + mar: 4 partes fechadas (${cores.partes.join(' | ')})`);
      confere(cores.estimativa.trocas >= 4 && cores.estimativa.trocas <= 10 && /trocas de filamento/.test(cores.texto) && /Bambu Studio/.test(cores.texto),
        `estimativa na tela: ${cores.estimativa.trocas} trocas (${cores.texto.slice(0, 80)}…)`);
      await pagina.click('label:has(input[name="vista"][value="relevo"])');
      await pagina.waitForTimeout(300);
      await pagina.screenshot({ path: join(RESULTADOS, 'mapas-cores-pc.png') });
      const [dlCor] = await Promise.all([pagina.waitForEvent('download', { timeout: 90000 }), pagina.click('.topo [data-acao="exportar"]')]);
      const caminhoCor = join(RESULTADOS, 'Relevo_cores.3mf');
      await dlCor.saveAs(caminhoCor);
      const lidoCor = await ler3mf(readFileSync(caminhoCor), JSZip);
      const zipCor = await JSZip.loadAsync(readFileSync(caminhoCor));
      const projCor = JSON.parse(await zipCor.file('Metadata/project_settings.config').async('string'));
      confere(lidoCor.objetos.length === 1 && lidoCor.objetos[0].partes.map((p) => p.extrusora).join() === '3,1,4,2' && arestasRuins(lidoCor) === 0 && projCor.flush_into_infill === '1',
        `exporta 1 objeto com 4 partes fechadas (filamentos ${lidoCor.objetos[0].partes.map((p) => p.extrusora).join(', ')}) e "purgar no enchimento" ligado`);
      // degraus
      await pagina.click('label:has(input[name="superficie"][value="degraus"])');
      await pagina.waitForFunction(() => window.__mapas.resultado.receita.superficie === 'degraus' && !window.__mapas.calculando, null, { timeout: 20000 });
      rel = await lerR();
      const deg = await pagina.evaluate(() => ({ passo: window.__mapas.resultado.medidas.passoDegrau, dica: document.getElementById('dica-superficie').textContent, ve: !document.getElementById('linha-degraus').hidden, trocas: window.__mapas.resultado.estimativa.trocas }));
      confere(rel.abertas === 0 && deg.ve && deg.passo > 0 && Math.abs(deg.passo / 0.16 - Math.round(deg.passo / 0.16)) < 1e-6 && /Cada degrau/.test(deg.dica),
        `em degraus: fechada, degrau de ${deg.passo.toFixed(2)} mm (camadas inteiras), ${rel.info.triangulos.toLocaleString('pt-BR')} triângulos; ${deg.trocas} trocas`);
      await pagina.waitForTimeout(300);
      await pagina.screenshot({ path: join(RESULTADOS, 'mapas-degraus-pc.png') });
      // filamentos: o slot 3 vira "Musgo" e aparece na peça; guardado para depois (as cores ficam "à mão")
      await pagina.click('[data-acao="editar-ams"]');
      await pagina.fill('input[name="nome-ams-3"]', 'Musgo');
      await pagina.press('input[name="nome-ams-3"]', 'Tab');
      await pagina.$eval('input[name="cor-ams-3"]', (el) => { el.value = '#2e7d32'; el.dispatchEvent(new Event('change', { bubbles: true })); });
      await pagina.waitForFunction(() => !window.__mapas.calculando && window.__mapas.resultado.malha.filamentos[2].cor === '#2E7D32', null, { timeout: 20000 });
      confere(/Musgo/.test(await pagina.textContent('#ams')) && /musgo/.test(await pagina.textContent('#estimativa')) && /à mão/.test(await pagina.textContent('#dica-ams')),
        'o slot 3 mudado para "Musgo" aparece na lista, na legenda e na cor da peça; a dica diz que as cores estão à mão');
      // os quatro slots são editáveis (nenhum preto ou branco fixo)
      confere(await pagina.locator('#editor-ams input[type="color"]').count() === 4, 'os quatro filamentos podem ser mudados');
      // volta: uma faixa no slot 1 (terreno), liso, mar azul, slot 3 verde
      await pagina.fill('input[name="nome-ams-3"]', 'Verde');
      await pagina.press('input[name="nome-ams-3"]', 'Tab');
      await pagina.$eval('input[name="cor-ams-3"]', (el) => { el.value = '#add19e'; el.dispatchEvent(new Event('change', { bubbles: true })); });
      await pagina.click('label:has(input[name="superficie"][value="liso"])');
      await pagina.click('label:has(input[name="numFaixas"][value="1"])');
      await pagina.click('#faixas [data-faixa="0"] label:nth-child(1)');
      await pagina.click('#slots-mar label:nth-child(2)');
      await pagina.waitForFunction(() => { const r = window.__mapas.resultado.receita; return r.superficie === 'liso' && r.faixas.length === 1 && r.faixas[0].filamento === 1 && r.mar === 2 && !window.__mapas.calculando; }, null, { timeout: 20000 });
      // M2b: água e verde do OpenStreetMap (Overpass de mentira): o primeiro "Gerar" já consultou (vazio)
      const lerOsm = () => pagina.evaluate(() => {
        const e = window.__mapas, res = e.resultado;
        return { partes: res.malha.objetos[0].partes.map((p) => `${p.nome}:${p.extrusora}`), camadas: res.camadas, credito: res.credito, modo: res.receita.modoCores,
          trocas: res.estimativa.trocas, contas: [...document.querySelectorAll('#camadas small')].map((x) => x.textContent), dica: document.getElementById('dica-osm').textContent,
          resumo: (document.querySelector('#estimativa .resumo-osm') || {}).textContent || '', dicaModo: document.getElementById('dica-modo').textContent,
          osm: e.dados.osm && { agua: e.dados.osm.agua.length, rios: e.dados.osm.rios.length, verde: e.dados.osm.verde.length } };
      });
      let o = await lerOsm();
      confere(servicosMapa.osm === 1 && /"natural"="water"/.test(servicosMapa.consultas[0]) && o.osm && o.osm.agua === 0 && o.contas.every((t) => /nada nesta área/.test(t)) && await pagina.isVisible('#botao-baixar-osm'),
        `"Gerar relevo" consultou o OpenStreetMap uma vez (área sem nada: ${o.contas.join(' · ')})`, JSON.stringify(o));
      confere(o.modo === 'personalizado' && /Personalizado/.test(o.dicaModo), 'as faixas mudadas à mão (acima) deixaram o modo "personalizado"');
      await pagina.click('label:has(input[name="modoCores"][value="economico"])');
      await pagina.waitForFunction(() => window.__mapas.resultado.receita.modoCores === 'economico' && !window.__mapas.calculando, null, { timeout: 20000 });
      servicosMapa.osmFalso = true;
      await pagina.click('#botao-baixar-osm');
      await pagina.waitForFunction(() => window.__mapas.dados.osm.agua.length > 0 && !window.__mapas.baixandoOsm && !window.__mapas.calculando && window.__mapas.resultado.camadas && window.__mapas.resultado.camadas.agua, null, { timeout: 30000 });
      o = await lerOsm();
      rel = await lerR();
      confere(o.osm.agua === 3 && o.osm.rios === 2 && o.osm.verde === 2 && /3 açudes e lagoas/.test(o.contas.join()) && /2 rios/.test(o.contas.join()),
        `baixar de novo: ${o.contas.join(' · ')}`, JSON.stringify(o.osm));
      confere(o.partes.join('|') === 'Terreno:1|Mar e lagos + Açudes e lagoas:2' && o.camadas.agua.modo === 'cor' && o.camadas.rios.modo === 'relevo' && !o.camadas.verde && rel.abertas === 0 && o.credito,
        `econômico: açudes coloridos com o mar, rio em sulco, crédito no fundo (${o.partes.join(' | ')})`, JSON.stringify(o));
      confere(/açudes e lagoas coloridos/.test(o.resumo) && /rios e riachos no relevo/.test(o.resumo) && /ruas e estradas no relevo/.test(o.resumo) && /OpenStreetMap" gravado/.test(o.resumo), `resumo: ${o.resumo}`);
      await pagina.click('label:has(input[name="vista"][value="relevo"])');
      await pagina.waitForTimeout(300);
      await pagina.screenshot({ path: join(RESULTADOS, 'mapas-agua-pc.png') });
      // uma cor: nenhuma troca
      await pagina.click('label:has(input[name="modoCores"][value="uma"])');
      await pagina.waitForFunction(() => window.__mapas.resultado.receita.modoCores === 'uma' && !window.__mapas.calculando, null, { timeout: 20000 });
      o = await lerOsm();
      confere(o.partes.length === 1 && o.trocas === 0 && o.camadas.agua.modo === 'relevo' && await pagina.isHidden('[data-camada="agua"] .slots'), `uma cor: 1 parte, 0 trocas, açudes no relevo (${o.partes.join()})`);
      // detalhado: verde colorido também
      await pagina.click('label:has(input[name="modoCores"][value="detalhado"])');
      await pagina.waitForFunction(() => window.__mapas.resultado.receita.modoCores === 'detalhado' && !window.__mapas.calculando, null, { timeout: 20000 });
      o = await lerOsm();
      rel = await lerR();
      confere(o.partes.includes('Parques e matas:3') && o.camadas.rios.modo === 'cor' && rel.abertas === 0 && o.trocas > 0, `detalhado: ${o.partes.join(' | ')} (${o.trocas} trocas)`);
      await pagina.screenshot({ path: join(RESULTADOS, 'mapas-detalhado-pc.png') });
      // camada mudada à mão: vira "personalizado"; desligar o verde
      await pagina.click('[data-camada="verde"] label:has(input[value="nao"])');
      await pagina.waitForFunction(() => window.__mapas.resultado.receita.modoCores === 'personalizado' && !window.__mapas.calculando, null, { timeout: 20000 });
      o = await lerOsm();
      confere(!o.partes.some((p) => /Parques/.test(p)) && /Personalizado/.test(o.dicaModo) && !(await pagina.isChecked('input[name="modoCores"][value="detalhado"]')), 'desligar o verde à mão: modo "personalizado"');
      // exportar: partes no 3MF
      const [dlOsm] = await Promise.all([pagina.waitForEvent('download', { timeout: 90000 }), pagina.click('.topo [data-acao="exportar"]')]);
      const caminhoOsm = join(RESULTADOS, 'Relevo_agua.3mf');
      await dlOsm.saveAs(caminhoOsm);
      const lidoOsm = await ler3mf(readFileSync(caminhoOsm), JSZip);
      confere(lidoOsm.objetos.length === 1 && lidoOsm.objetos[0].partes.length === 3 && arestasRuins(lidoOsm) === 0, `exporta o relevo com água, rios e ruas (${lidoOsm.objetos[0].partes.map((p) => `${p.nome}:${p.extrusora}`).join(' | ')})`);
      // M2c: ruas e estradas (as ruas coloridas no filamento 4, ainda no "personalizado")
      const lerRuas = () => pagina.evaluate(() => {
        const e = window.__mapas, res = e.resultado;
        const linhas = [];
        e.mapa.mapa.eachLayer((l) => { if (l._mm) linhas.push({ mm: l._mm, cor: l.options.color, n: l.getLatLngs().length, peso: l.options.weight }); });
        return { nivel: res.nivelRuas, densidade: res.receita.densidadeRuas, altas: res.receita.ruasAltas, partes: res.malha.objetos[0].partes.map((p) => `${p.nome}:${p.extrusora}`),
          avisos: document.getElementById('avisos-relevo').textContent, dica: (document.getElementById('dica-ruas') || {}).textContent || '', linhas,
          altura: res.medidas.altura, extrasVisiveis: !document.getElementById('extras-ruas').hidden, altaVisivel: !document.getElementById('linha-ruas-altas').hidden };
      });
      let ru = await lerRuas();
      const corRuas = (r) => (r.linhas.find((l) => l.mm === 1.6) || {}).cor;
      const corDasRuas = corRuas(ru);
      // 1 mm = 80 m: o automático fica só com as principais (a área veio com as médias também)
      confere(ru.nivel === 'principais' && ru.densidade === 'auto' && ru.partes.includes('Ruas e estradas:4') && corRuas(ru) && corRuas(ru) !== '#5b6270'
        && !ru.linhas.some((l) => l.cor === corRuas(ru) && l.mm !== 1.6) && /só as principais \(automático/.test(ru.dica),
        `ruas no automático (1 mm = 80 m): só as principais, coloridas, desenhadas no mapa (${ru.linhas.map((l) => `${l.mm} mm × ${l.n}`).join(', ')})`, JSON.stringify(ru));
      confere(ru.extrasVisiveis && ru.altaVisivel && (await pagina.locator('#linha-ruas-altas').boundingBox()).height >= 44, '"Quantas ruas" e "alto-relevo" aparecem com as ruas coloridas (alvo de 44 px)');
      const l16 = ru.linhas.find((l) => l.mm === 1.6), rio = ru.linhas.find((l) => l.mm === 1.2);
      confere(rio && Math.abs(l16.peso / rio.peso - 1.6 / 1.2) < 0.01, `no mapa, cada linha na largura que vai ter na peça (${l16.peso.toFixed(1)} px para 1,6 mm; rio de 1,2 mm em ${rio && rio.cor})`);
      await pagina.click('label:has(input[name="densidadeRuas"][value="medias"])');
      await pagina.waitForFunction(() => window.__mapas.resultado.receita.densidadeRuas === 'medias' && !window.__mapas.calculando, null, { timeout: 20000 });
      ru = await lerRuas();
      rel = await lerR();
      confere(ru.nivel === 'medias' && ru.linhas.some((l) => l.mm === 1.2 && l.cor === corRuas(ru)) && rel.abertas === 0 && /principais e médias\./.test(ru.dica),
        'escolher "Médias": a rua média entra na peça e no mapa (1,2 mm)', JSON.stringify(ru.linhas));
      await pagina.click('label:has(input[name="densidadeRuas"][value="todas"])');
      await pagina.waitForFunction(() => window.__mapas.resultado.receita.densidadeRuas === 'todas' && !window.__mapas.calculando, null, { timeout: 20000 });
      ru = await lerRuas();
      confere(ru.nivel === 'medias' && /até 8 km/.test(ru.avisos), '"Todas" numa área grande: fica nas médias e avisa', ru.avisos.slice(0, 200));
      await pagina.click('label:has(input[name="densidadeRuas"][value="auto"])');
      await pagina.waitForFunction(() => window.__mapas.resultado.receita.densidadeRuas === 'auto' && !window.__mapas.calculando, null, { timeout: 20000 });
      const alturaRente = (await lerRuas()).altura;
      await pagina.click('#linha-ruas-altas');
      await pagina.waitForFunction(() => window.__mapas.resultado.receita.ruasAltas && !window.__mapas.calculando, null, { timeout: 20000 });
      ru = await lerRuas();
      rel = await lerR();
      confere(ru.altas && ru.partes.includes('Ruas e estradas:4') && rel.abertas === 0, `ruas coloridas em alto-relevo: peça fechada (altura ${alturaRente} → ${ru.altura} mm)`, JSON.stringify(ru.partes));
      await pagina.click('#linha-ruas-altas');
      await pagina.waitForFunction(() => !window.__mapas.resultado.receita.ruasAltas && !window.__mapas.calculando, null, { timeout: 20000 });
      await pagina.click('label:has(input[name="vista"][value="mapa"])');
      await pagina.waitForTimeout(200);
      await pagina.screenshot({ path: join(RESULTADOS, 'mapas-ruas-pc.png') });
      // ruas desligadas: somem do mapa e o "Quantas ruas" se esconde
      await pagina.click('[data-camada="ruas"] label:has(input[value="nao"])');
      await pagina.waitForFunction(() => window.__mapas.resultado.receita.camadas.ruas.modo === 'nao' && !window.__mapas.calculando, null, { timeout: 20000 });
      ru = await lerRuas();
      confere(!ru.linhas.some((l) => l.cor === corDasRuas) && !ru.extrasVisiveis && !ru.partes.some((p) => /Ruas/.test(p)), 'ruas desligadas: saem da peça, do mapa e o "Quantas ruas" some');
      await pagina.click('label:has(input[name="vista"][value="relevo"])');
      await pagina.waitForTimeout(150);
      // sem internet para o OpenStreetMap: aviso, o relevo continua com os dados guardados
      servicosMapa.falharOsm = true;
      const nErrosOsm = erros.length; // os pedidos cortados de propósito aparecem como erro no console
      await pagina.click('#botao-baixar-osm');
      await pagina.waitForFunction(() => !window.__mapas.baixandoOsm, null, { timeout: 20000 });
      await pagina.waitForTimeout(200);
      confere(/Não consegui baixar a água/.test(await pagina.textContent('#avisos')) && (await lerOsm()).osm.agua === 3, 'sem internet: avisa e fica com a água já guardada');
      servicosMapa.falharOsm = false;
      erros.splice(nErrosOsm, erros.length, ...erros.slice(nErrosOsm).filter((t) => !/ERR_FAILED/.test(t)));
      await pagina.evaluate(() => document.querySelectorAll('.aviso-rapido').forEach((a) => a.remove()));
      // volta: econômico, sem nada do OpenStreetMap
      await pagina.click('label:has(input[name="modoCores"][value="economico"])');
      servicosMapa.osmFalso = false;
      await pagina.click('#botao-baixar-osm');
      await pagina.waitForFunction(() => window.__mapas.dados.osm.agua.length === 0 && !window.__mapas.baixandoOsm && !window.__mapas.calculando && window.__mapas.resultado.receita.modoCores === 'economico', null, { timeout: 30000 });
      confere(await lerPartes() === 'Terreno:1|Mar e lagos:2', 'de volta ao econômico sem dados: terreno e mar');
      await pagina.click('label:has(input[name="vista"][value="mapa"])');
      await pagina.waitForTimeout(150);
      // arrastar o mapa muda o centro (a moldura fica parada)
      const caixaMapa = await pagina.locator('#mapa').boundingBox();
      const cx = caixaMapa.x + caixaMapa.width / 2, cy = caixaMapa.y + caixaMapa.height / 2;
      await pagina.mouse.move(cx, cy);
      await pagina.mouse.down();
      await pagina.mouse.move(cx - 120, cy + 60, { steps: 8 });
      await pagina.mouse.up();
      await pagina.waitForTimeout(400);
      const m2 = await lerM();
      confere(m2.receita.centro[1] > m.receita.centro[1] + 0.005 && m2.receita.centro[0] > m.receita.centro[0] + 0.002 && Math.abs(m2.receita.larguraArea - 12000) < 60,
        'arrastar o mapa leva a área para o leste e o norte, do mesmo tamanho', JSON.stringify([m.receita.centro, m2.receita.centro]));
      await pagina.click('label:has(input[name="vista"][value="relevo"])');
      await pagina.waitForTimeout(150);
      confere((await lerR()).aviso, 'a área mudou: a vista 3D avisa para gerar de novo');
      await pagina.click('label:has(input[name="vista"][value="mapa"])');
      await pagina.waitForTimeout(150);
      // largura da área digitada: o mapa dá o zoom
      await pagina.fill('#form-relevo input[name="larguraAreaKm"]', '5');
      await pagina.press('#form-relevo input[name="larguraAreaKm"]', 'Enter');
      await pagina.waitForTimeout(200);
      m = await lerM();
      confere(Math.abs(m.receita.larguraArea - 5000) < 25 && /5 km × 5 km/.test(m.medidas), `digitar 5 km dá o zoom certo (${m.medidas})`);
      // rodinha do mouse: zoom contínuo
      await pagina.mouse.move(cx, cy);
      await pagina.mouse.wheel(0, 200);
      await pagina.waitForTimeout(700);
      m = await lerM();
      confere(m.receita.larguraArea > 6000, `a rodinha afasta o mapa e a área cresce (${Math.round(m.receita.larguraArea)} m)`);
      // formato: círculo e retângulo
      await pagina.click('label:has(input[name="formato"][value="circulo"])');
      await pagina.waitForTimeout(100);
      m = await lerM();
      confere(m.circulo && /círculo de/.test(m.medidas) && /Ø 150 mm/.test(m.medidas) && (await pagina.textContent('#rotulo-largura')) === 'Diâmetro da peça', `círculo: moldura redonda (${m.medidas})`);
      const areaAntes = m.receita.larguraArea;
      await pagina.click('label:has(input[name="formato"][value="retangulo"])');
      await pagina.fill('#form-relevo input[name="largura"]', '200');
      await pagina.press('#form-relevo input[name="largura"]', 'Tab');
      await pagina.fill('#form-relevo input[name="profundidade"]', '100');
      await pagina.press('#form-relevo input[name="profundidade"]', 'Tab');
      await pagina.waitForTimeout(150);
      m = await lerM();
      confere(!m.circulo && await pagina.isVisible('#linha-profundidade') && Math.abs(m.moldura[0] / m.moldura[1] - 2) < 0.02 && /200 × 100 mm/.test(m.medidas),
        `retângulo de 200 × 100 mm: moldura com a mesma proporção (${m.medidas})`);
      confere(Math.abs(m.receita.larguraArea - areaAntes) / areaAntes < 0.01, 'trocar o formato mantém a largura da área');
      // busca
      await pagina.fill('#campo-busca', 'Maranguape');
      await pagina.press('#campo-busca', 'Enter');
      await pagina.waitForSelector('#resultados li', { timeout: 10000 });
      const nRes = await pagina.locator('#resultados li').count();
      const urlBusca = servicosMapa.buscas.at(-1) || '';
      confere(nRes === 2 && /accept-language=pt-BR/.test(urlBusca) && /format=jsonv2/.test(urlBusca), `buscar "Maranguape" mostra ${nRes} lugares`);
      await pagina.click('#resultados li:first-child button');
      await pagina.waitForTimeout(300);
      m = await lerM();
      confere(m.receita.lugar === 'Maranguape' && /Maranguape/.test(m.lugar) && Math.abs(m.receita.centro[0] - (-3.8945)) < 0.01 && Math.abs(m.receita.centro[1] - (-38.68685)) < 0.01 && m.receita.larguraArea > 66000 && m.receita.larguraArea < 78000,
        `escolher o lugar enquadra a cidade inteira na moldura 2 : 1 (${m.medidas})`, JSON.stringify(m.receita));
      // M1c: formato "Contorno" (o município do jeito que ele é)
      confere(!(await pagina.isDisabled('input[name="formato"][value="municipio"]')) && /polygon_geojson=1/.test(servicosMapa.buscas.at(-1)), 'o lugar com contorno libera o formato "Contorno"');
      await pagina.click('label:has(input[name="formato"][value="municipio"])');
      await pagina.waitForTimeout(300);
      const lerMu = () => pagina.evaluate(() => {
        const e = window.__mapas;
        const mo = document.getElementById('moldura').getBoundingClientRect();
        return { r: e.receita, travado: !e.mapa.mapa.dragging.enabled(), contorno: document.getElementById('moldura').classList.contains('contorno'),
          caminhos: document.querySelectorAll('#mapa .leaflet-overlay-pane path').length, km: document.querySelector('input[name="larguraAreaKm"]').disabled,
          razao: mo.width / mo.height, medidas: document.getElementById('medidas').textContent };
      });
      let mu = await lerMu();
      confere(mu.r.formato === 'municipio' && mu.travado && mu.contorno && mu.caminhos === 1 && mu.km && Math.abs(mu.r.centro[1] - (-38.69)) < 0.005 && Math.abs(mu.r.centro[0] - (-3.87)) < 0.01 && mu.razao > 1.1 && mu.razao < 1.25,
        `contorno: o município desenhado, o mapa parado e a moldura na caixa dele (${mu.medidas})`, JSON.stringify({ ...mu, r: { c: mu.r.centro, l: mu.r.larguraArea } }));
      await pagina.mouse.move(cx, cy);
      await pagina.mouse.down();
      await pagina.mouse.move(cx - 150, cy, { steps: 6 });
      await pagina.mouse.up();
      await pagina.waitForTimeout(300);
      const mu2 = await lerMu();
      confere(mu2.r.centro[1] === mu.r.centro[1] && mu2.r.larguraArea === mu.r.larguraArea, 'no contorno, arrastar não muda a área');
      await pagina.click('#form-relevo .botao-gerar');
      await pagina.waitForFunction(() => window.__mapas.resultado && window.__mapas.resultado.receita.formato === 'municipio' && !window.__mapas.calculando && !window.__mapas.baixando && window.__mapas.vista === 'relevo', null, { timeout: 30000 });
      const relMu = await lerR();
      confere(relMu.abertas === 0 && Math.abs(relMu.medidas.largura - 200) < 1 && Math.abs(relMu.medidas.profundidade - 200 / mu.razao) < 4,
        `relevo do contorno: peça fechada de ${relMu.medidas.largura.toFixed(0)} × ${relMu.medidas.profundidade.toFixed(0)} mm`, JSON.stringify(relMu.medidas));
      await pagina.screenshot({ path: join(RESULTADOS, 'mapas-contorno-pc.png') });
      await pagina.click('label:has(input[name="formato"][value="retangulo"])');
      await pagina.waitForTimeout(300);
      mu = await lerMu();
      confere(mu.r.formato === 'retangulo' && !mu.travado && !mu.contorno && mu.caminhos === 0 && Math.abs(mu.razao - 2) < 0.02 && !(await lerR()).ve3d,
        'voltar ao retângulo solta o mapa, tira o contorno e mostra o mapa');
      // um só resultado: vai direto
      await pagina.fill('#campo-busca', 'Jericoacoara');
      await pagina.click('#botao-buscar');
      await pagina.waitForFunction(() => window.__mapas.receita.lugar === 'Jericoacoara', null, { timeout: 10000 });
      confere(await pagina.locator('#resultados li').count() === 0, 'um resultado só: vai direto, sem lista');
      await pagina.fill('#campo-busca', 'xyzabc');
      await pagina.press('#campo-busca', 'Enter');
      await pagina.waitForSelector('.aviso-rapido:has-text("Não achei")', { timeout: 10000 });
      confere(true, 'lugar que não existe: aviso');
      // sem internet para o relevo: aviso claro e o botão volta
      servicosMapa.falharRelevo = true;
      const nErros = erros.length; // os pedidos cortados de propósito aparecem como erro no console
      await pagina.click('#form-relevo .botao-gerar');
      await pagina.waitForSelector('.aviso-rapido:has-text("Não consegui baixar")', { timeout: 20000 });
      confere(!(await pagina.isDisabled('#form-relevo .botao-gerar')) && (await pagina.textContent('#form-relevo .botao-gerar')).trim() === 'Gerar relevo', 'relevo que não baixa: aviso e o botão volta');
      servicosMapa.falharRelevo = false;
      erros.splice(nErros, erros.length, ...erros.slice(nErros).filter((t) => !/ERR_FAILED/.test(t)));
      await pagina.screenshot({ path: join(RESULTADOS, 'mapas-pc.png') });
      // reabrir: a mesma área e o mesmo formato
      const antes = (await lerM()).receita;
      await pagina.waitForTimeout(300);
      await pagina.reload();
      await pagina.waitForFunction(() => document.documentElement.dataset.pronto === 'sim');
      m = await lerM();
      confere(m.receita.lugar === 'Jericoacoara' && m.receita.formato === 'retangulo' && Math.abs(m.receita.larguraArea - antes.larguraArea) / antes.larguraArea < 0.01
        && Math.abs(m.receita.centro[0] - antes.centro[0]) < 1e-4 && Math.abs(m.moldura[0] / m.moldura[1] - 2) < 0.02, 'reabrir os Mapas volta no mesmo lugar e formato');
      // abrir o guardado: volta a serra, com as alturas guardadas (sem baixar)
      const baixadosAntes = servicosMapa.relevo;
      await pagina.click('#lista-guardados .abrir-guardado');
      await pagina.waitForFunction(() => window.__mapas.vista === 'relevo' && window.__mapas.resultado && window.__mapas.resultado.receita.lugar === 'Serra de Maranguape' && !window.__mapas.calculando, null, { timeout: 30000 });
      m = await lerM();
      confere(servicosMapa.relevo === baixadosAntes && m.receita.formato === 'quadrado' && m.receita.faixas[0].filamento === 2 && Math.abs(m.receita.larguraArea - 12000) < 60 && Math.abs(m.moldura[0] - m.moldura[1]) < 2,
        'abrir o guardado volta a serra no mapa e em 3D, sem baixar de novo', JSON.stringify(m.receita.centro));
      // abrir na Oficina (pela caixa de entrada)
      await pagina.click('.topo [data-acao="oficina"]');
      await pagina.waitForFunction(() => window.__fatiador && document.documentElement.dataset.pronto === 'sim', null, { timeout: 30000 });
      await pagina.waitForFunction(() => window.__fatiador.estado.malha && window.__fatiador.estado.malha.objetos.length === 1, null, { timeout: 60000 });
      const relOf = await pagina.evaluate(() => { const ma = window.__fatiador.estado.malha; return { nome: ma.objetos[0].nome, partes: ma.objetos[0].partes.map((p) => p.extrusora).join() }; });
      confere(/Relevo Serra de Maranguape/.test(relOf.nome) && relOf.partes === '2', `"Abrir na Oficina" abre o relevo lá (${relOf.nome})`, JSON.stringify(relOf));
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();

      // celular: mapa em cima, campos embaixo, alvos grandes; a área é a mesma do PC
      const cel = await abrirApp(navegador, base, APARELHOS.s23, 'mapas.html');
      const larg = await cel.pagina.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
      confere(larg[0] <= larg[1], 'S23 Ultra: sem rolar para o lado', JSON.stringify(larg));
      confere(await visivelNaTela(cel.pagina, '#mapa') && await visivelNaTela(cel.pagina, '#moldura'), 'S23 Ultra: o mapa e a moldura aparecem em cima');
      const mc = await cel.pagina.evaluate(() => ({ area: window.__mapas.receita.larguraArea, w: document.getElementById('moldura').getBoundingClientRect().width }));
      confere(mc.w > 200 && mc.w < 384, `S23 Ultra: moldura de ${Math.round(mc.w)} px cabendo na tela`);
      const pequenos = [];
      for (const sel of ['#campo-busca', '#form-relevo .segmentos', '#form-relevo input[name="largura"]', '#faixas', '#slots-mar', '[data-acao="editar-ams"]', '[data-acao="guardar"]']) {
        await cel.pagina.locator(sel).first().scrollIntoViewIfNeeded();
        pequenos.push(...await alvosPequenos(cel.pagina));
      }
      confere(pequenos.length === 0, 'S23 Ultra: alvos de toque com 44 px ou mais', [...new Set(pequenos)].join(', '));
      await cel.pagina.locator('#form-relevo .segmentos').first().scrollIntoViewIfNeeded();
      await cel.pagina.screenshot({ path: join(RESULTADOS, 'mapas-s23.png') });
      // gerar o relevo no celular: o botão de baixo, a peça em 3D em cima
      await cel.pagina.locator('.barra-inferior [data-acao="gerar"]').tap();
      await cel.pagina.waitForFunction(() => window.__mapas.resultado && !window.__mapas.calculando && !window.__mapas.baixando, null, { timeout: 30000 });
      await cel.pagina.waitForTimeout(200);
      const rc = await cel.pagina.evaluate(() => ({ passo: window.__mapas.resultado.info.passo, tri: window.__mapas.resultado.info.triangulos }));
      confere(await visivelNaTela(cel.pagina, '#area-3d canvas') && await visivelNaTela(cel.pagina, '.seletor-vista'), `S23 Ultra: "Gerar relevo" mostra a peça em 3D (${rc.tri.toLocaleString('pt-BR')} triângulos, passo ${rc.passo.toFixed(2)} mm)`);
      const pequenos3d = await alvosPequenos(cel.pagina);
      confere(pequenos3d.length === 0, 'S23 Ultra: botões da vista 3D com 44 px ou mais', [...new Set(pequenos3d)].join(', '));
      await cel.pagina.screenshot({ path: join(RESULTADOS, 'mapas-relevo-s23.png') });
      await cel.pagina.locator('#botao-apps').tap();
      await cel.pagina.waitForFunction(() => document.querySelector('.cartoes'), null, { timeout: 30000 });
      await cel.pagina.locator('#app-mapas').tap();
      await cel.pagina.waitForFunction(() => document.documentElement.dataset.pronto === 'sim' && window.__mapas, null, { timeout: 30000 });
      confere(true, 'S23 Ultra: a tela inicial abre os Mapas pelo cartão');
      confere(cel.erros.length === 0, 'sem erros no console (S23)', cel.erros.join(' | '));
      await cel.contexto.close();
    }

    // ---------------- Balcão: guardados com o mesmo nome, letras e listas (etapa 1.14c) ----------------
    if (rodar('balcão: pedidos')) {
      for (const aparelho of [APARELHOS.pc4gb, APARELHOS.s23]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho, 'balcao.html');
        const tocar = (s) => (aparelho === APARELHOS.s23 ? pagina.locator(s).first().tap() : pagina.locator(s).first().click());
        const pronto = (t) => pagina.waitForFunction((c) => { const e = window.__balcao; return !e.calculando && new Function('e', `return ${c}`)(e); }, t, { timeout: 30000 });
        const itens = () => pagina.locator('#lista-guardados .abrir-guardado strong').allTextContents();
        const digitar = async (nome) => { await pagina.fill('#campo-texto', nome); await pronto(`e.resultado && e.resultado.receita.texto === ${JSON.stringify(nome)}`); };
        await pronto('e.resultado');
        await digitar('Ana');
        await tocar('[data-acao="guardar"]');
        await pagina.waitForFunction(() => document.querySelectorAll('#lista-guardados li').length === 1);
        // outra cliente Ana, com outra letra
        await pagina.click('#fontes [data-grupo-fontes="redonda"]');
        await pagina.locator('label.fonte:has(input[value="titanone"])').first().click();
        await pronto('e.resultado && e.resultado.receita.fonte === "titanone"');
        await tocar('[data-acao="guardar"]');
        await pagina.waitForSelector('#dialogo-pergunta[open]');
        const pergunta = await pagina.textContent('#dialogo-pergunta');
        await pagina.screenshot({ path: join(RESULTADOS, `balcao-mesmo-nome-${aparelho === APARELHOS.s23 ? 's23' : 'pc'}.png`) });
        await pagina.keyboard.press('Escape');
        confere(/Já existe "Ana" nos guardados: Pacifico/.test(pergunta) && (await itens()).join() === 'Ana' && !(await pagina.locator('#dialogo-pergunta').count()), `${aparelho.nome}: mesmo nome pergunta antes, e Esc não muda nada`, pergunta);
        await tocar('[data-acao="guardar"]');
        await tocar('#dialogo-pergunta [data-resposta="outro"]');
        await pagina.waitForFunction(() => document.querySelectorAll('#lista-guardados li').length === 2);
        confere((await itens()).join() === 'Ana (2),Ana', `${aparelho.nome}: "Guardar outro" fica com os dois`, (await itens()).join());
        await pagina.locator('#lista-guardados li').nth(1).locator('.abrir-guardado').click();
        await pronto('e.resultado && e.resultado.receita.fonte === "pacifico" && e.resultado.receita.texto === "Ana"');
        confere(true, `${aparelho.nome}: a primeira Ana abre com a letra dela`);
        // atualizar mexe no que está aberto, não no mais novo
        await pagina.locator('label.fonte:has(input[value="lobster"])').first().click();
        await pronto('e.resultado && e.resultado.receita.fonte === "lobster"');
        await tocar('[data-acao="guardar"]');
        await tocar('#dialogo-pergunta [data-resposta="atualizar"]');
        await pagina.waitForFunction(() => /atualizado/.test(document.getElementById('avisos').textContent));
        const fontes = await pagina.evaluate(() => window.__balcao.guardados.map((g) => `${g.copia}:${g.receita.fonte}`).sort().join());
        confere(fontes === '1:lobster,2:titanone', `${aparelho.nome}: "Atualizar" troca só o que estava aberto`, fontes);
        // apagar e desfazer
        await pagina.locator('#lista-guardados li', { hasText: 'Ana (2)' }).locator('.apagar-guardado').click();
        await pagina.waitForFunction(() => document.querySelectorAll('#lista-guardados li').length === 1);
        const alvo = await pagina.locator('.acao-aviso').last().boundingBox();
        await tocar('.acao-aviso');
        await pagina.waitForFunction(() => document.querySelectorAll('#lista-guardados li').length === 2);
        confere((await itens()).includes('Ana (2)') && alvo.height >= 44, `${aparelho.nome}: o × tem Desfazer (alvo de ${Math.round(alvo.height)} px)`);
        // coração no nome: aviso com a dica, e a amostra não promete
        await digitar('Bia ♥');
        const aviso = await pagina.textContent('#avisos-chaveiro');
        const amostras = await pagina.locator('#fontes .amostra').allTextContents();
        confere(/não tem: ♥.*Coração/.test(aviso) && amostras.length === FONTES.length && amostras.every((t) => t === 'Bia'), `${aparelho.nome}: ♥ no nome avisa e a amostra mostra só "Bia"`, `${aviso} | ${amostras[0]}`);
        // lista do WhatsApp
        await pagina.click('label:has(input[name="quantos"][value="lote"])');
        await pagina.fill('#campo-lote', '[10:32, 22/12/2026] Yuri: Bia\n- Pedro\n1. Maria');
        await pronto('e.lote && e.lote.nomes.length === 3');
        confere(await pagina.evaluate(() => window.__balcao.lote.nomes.join()) === 'Bia,Pedro,Maria', `${aparelho.nome}: a lista do WhatsApp vira só os nomes`);
        confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
        await contexto.close();
      }
      // um produto plano, com o mesmo cuidado
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb, 'balcao.html#tag');
      await pagina.waitForFunction(() => window.__planos && window.__planos.tag && !window.__planos.tag.calculando && window.__planos.tag.resultado, null, { timeout: 30000 });
      const g = (s) => pagina.locator(`#form-tag ${s}`);
      await g('[data-plano="guardar"]').click();
      await pagina.waitForFunction(() => window.__planos.tag.guardados.length === 1);
      await g('[data-plano="guardar"]').click();
      await pagina.click('#dialogo-pergunta [data-resposta="outro"]');
      await pagina.waitForFunction(() => window.__planos.tag.guardados.length === 2);
      await g('.apagar-guardado').first().click();
      await pagina.waitForFunction(() => window.__planos.tag.guardados.length === 1);
      await pagina.click('.acao-aviso');
      await pagina.waitForFunction(() => window.__planos.tag.guardados.length === 2);
      confere(/\(2\)$/.test(await g('.abrir-guardado strong').first().textContent()), 'tag: guardar outro com o mesmo nome e desfazer o apagar');
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();
    }

    // ---------------- Personalização (bloco 4.9) ----------------
    // (cada aparelho é uma parte: dá para rodar os dois ao mesmo tempo)
    // os projetos com modo próprio (4.11d a 4.11f) chegam prontos, numa cópia
    if (rodar('personalização: modos no pc') || rodar('personalização: modos no s23')) {
      await ligarManifold();
      const { itens, fontes: daCopia } = await copiaDosModos();
      const COPIA = Buffer.from(await (await fazerCopia({ itens, fontes: daCopia })).arrayBuffer());
      for (const aparelho of [APARELHOS.pc4gb, APARELHOS.s23]) {
        const sufixo = aparelho === APARELHOS.s23 ? 's23' : 'pc';
        if (!rodar(`personalização: modos no ${sufixo}`)) continue;
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho, 'personalizacao.html'), F = '#form-arquivos';
        const livre = (c) => pagina.waitForFunction((t) => { const e = window.__personalizacao; return !e.calculando && new Function('e', `return ${t}`)(e); }, c, { timeout: 12000 });
        const abrirProjeto = async (nome) => { await pagina.locator(`${F} .cartao-arquivo`, { hasText: nome }).click(); await livre('e.passo === "usar" && e.aberto.info'); };
        const escrever = async (nome) => { await pagina.fill(`${F} [name="novo"]`, nome); await livre(`e.resultado && (e.resultado.texto || "").toLowerCase() === ${JSON.stringify(nome.toLowerCase())}`); };
        const exportar = async () => { const [d] = await Promise.all([pagina.waitForEvent('download'), pagina.locator('[data-acao="exportar"]:visible').first().click()]); return { nome: d.suggestedFilename(), malha: await ler3mf(new Blob([readFileSync(await d.path())]), JSZip) }; };
        const voltar = async () => { await pagina.click(`${F} [data-passo="usar"] [data-arq="voltar"]`); await livre('e.passo === "lista"'); };
        const foto = (nome) => pagina.screenshot({ path: join(RESULTADOS, `modos-${nome}-${sufixo}.png`) });
        await pagina.setInputFiles(`${F} [name="copia"]`, { name: 'copia.zip', mimeType: 'application/zip', buffer: COPIA });
        await livre(`e.lista.length === ${itens.length}`);
        // 4.11h: o que o Balcão já faz fica recolhido no fim, com o atalho para lá
        const recolhida = pagina.locator(`${F} .no-balcao`), dela = recolhida.locator('.cartao-arquivo');
        confere(await recolhida.count() === 1 && !(await dela.isVisible()) && await pagina.locator(`${F} .cartao-arquivo:visible`).count() === itens.length - 1, `${aparelho.nome}: o modelo que já está no Balcão sai da tela principal`);
        await recolhida.locator('summary').click();
        const atalho = recolhida.locator('a'), alvo = await atalho.boundingBox();
        confere(await dela.isVisible() && await atalho.getAttribute('href') === 'balcao.html#inicial:vazado' && alvo.height >= 44, `${aparelho.nome}: e abre no fim, com "Fazer no Balcão" (${Math.round(alvo.height)} px)`);
        await atalho.scrollIntoViewIfNeeded();
        await foto('no-balcao');
        // 4.11e: alfabeto pronto
        await abrirProjeto('Letras para o lápis');
        await escrever('Anna');
        const visivel = (s) => pagina.locator(`${F} ${s}`).isVisible();
        confere(!(await visivel('[name="tamanho"]')) && !(await visivel('[data-arq="refazer"]')) && await pagina.evaluate(() => window.__personalizacao.resultado.medidas.espessura) === 12, `${aparelho.nome}: alfabeto pronto não pergunta fonte nem tamanho`);
        await pagina.locator(`${F} .segmento`, { hasText: '10 mm' }).click();
        await livre('e.resultado && e.resultado.medidas.espessura === 10');
        const letras = await exportar();
        confere(letras.nome === 'Letras_para_o_lapis_ANNA.3mf' && letras.malha.objetos.map((o) => o.nome).join() === 'A,N,N 2,A 2', `${aparelho.nome}: o 3MF leva as letras do nome, na outra grossura (${letras.nome})`);
        await foto('letras');
        await voltar();
        // 4.11d: a letra grande muda com o nome
        await abrirProjeto('Letra grande com nome');
        await escrever('Rafaela');
        const grande = await exportar();
        confere(grande.malha.objetos[0].partes.map((q) => q.extrusora).join() === '1,3,2' && await visivel('[name="tamanho"]') && !(await visivel('[data-arq="refazer"]')), `${aparelho.nome}: letra grande, contorno e nome, cada um na sua cor`);
        await foto('grande');
        await voltar();
        await abrirProjeto('Letra vazada');
        await escrever('Bruno');
        await pagina.locator(`${F} .segmento`, { hasText: 'Do meu AMS' }).click();
        confere(await visivel('[data-slots="corBase"]') && !(await visivel('[data-slots="corLetras"]')), `${aparelho.nome}: peça de uma cor só pergunta uma cor`);
        await livre('e.resultado && !e.calculando');
        await foto('vazada');
        await voltar();
        // 4.11f: a régua acompanha o tamanho do nome
        await abrirProjeto('Chaveiro escolar');
        const largura = () => pagina.evaluate(() => window.__personalizacao.resultado.medidas.largura);
        await escrever('LIA');
        const curto = await largura();
        await foto('escolar-curto');
        await escrever('MARIA CLARA');
        const longo = await largura(), chaveiro = await exportar();
        confere(longo - curto > 50 && chaveiro.malha.objetos[0].partes.map((q) => q.extrusora).join() === '1,1,1,4,2,3', `${aparelho.nome}: o chaveiro escolar cresce com o nome (${Math.round(curto)} → ${Math.round(longo)} mm), com as 4 cores`);
        await foto('escolar');
        await voltar();
        confere(erros.length === 0, `${aparelho.nome}: sem erros no console`, erros.join(' | '));
        await contexto.close();
      }
    }
    if (rodar('personalização no pc') || rodar('personalização no s23')) {
      const OSS = readFileSync(new URL('../modelos/Name_Keychain_Font_Basic(2).3mf', import.meta.url));
      await ligarManifold();
      const maria = nomeEm('Maria', 'lilitaone'), PLACA_STL = emStl(gravada(placa(maria), maria));
      const PONTEIRA = emStl(ponteira('LILY', 'y')), ESTOJO = Buffer.from(await new Blob((await gravar3mf(estojo([-14, 14], true).m, {})).pedacos).arrayBuffer());
      for (const aparelho of [APARELHOS.pc4gb, APARELHOS.s23]) {
        const sufixo = aparelho === APARELHOS.s23 ? 's23' : 'pc';
        if (!rodar(`personalização no ${sufixo}`)) continue;
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho, 'personalizacao.html');
        const livre = (c = 'true') => pagina.waitForFunction((t) => { const e = window.__personalizacao; return !e.calculando && new Function('e', `return ${t}`)(e); }, c, { timeout: 12000 }).catch(async (e) => { throw new Error(`${c}: ${await pagina.evaluate(() => { const x = window.__personalizacao; return `${x.passo} ${x.calculando} ${document.querySelector('#medidas').textContent} ${document.querySelector('#avisos-arquivos').textContent}`; })} ${erros.join(' | ')} ${e.message}`); });
        const F = '#form-arquivos', foto = (nome) => pagina.screenshot({ path: join(RESULTADOS, `arquivos-${nome}-${sufixo}.png`) });
        const enviar = (nome, buffer) => pagina.setInputFiles(`${F} input[type="file"]`, { name: nome, mimeType: 'application/octet-stream', buffer });
        // 4.9a: enviar, conferir as letras, escrever o que está lá e guardar
        confere(await pagina.textContent('#versao') === VERSAO_PERSONALIZACAO, `${aparelho.nome}: Personalização ${VERSAO_PERSONALIZACAO}`);
        confere(await pagina.locator(`${F} .cartoes-arquivos li`).count() === 0 && /Escolha um arquivo/.test(await pagina.textContent('#medidas')), `${aparelho.nome}: começa sem nenhum arquivo`);
        await foto('vazio');
        await enviar('Chaveiro_OSS.3mf', OSS);
        await livre('e.passo === "preparar"');
        const marcadas = () => pagina.locator(`${F} .pedaco[aria-checked="true"]`).count();
        confere(await marcadas() === 3 && await pagina.locator(`${F} [data-arq="guardar"]`).isDisabled(), `${aparelho.nome}: acha as 3 letras do chaveiro do arquivo, e só guarda depois de escrever o que está lá`);
        await pagina.fill(`${F} [name="atual"]`, 'OSS');
        await livre('e.aberto.fonte');
        confere(await pagina.evaluate(() => window.__personalizacao.aberto.fonte) === 'fredoka' && await pagina.locator(`${F} .parecidas .fonte`).count() === 6, `${aparelho.nome}: sugere a fonte mais parecida (Fredoka)`);
        const letra = pagina.locator(`${F} .pedaco`).nth(1);
        if (sufixo === 's23') await letra.tap(); else await letra.click();
        const depoisDoToque = await marcadas();
        if (sufixo === 's23') await letra.tap(); else await letra.click();
        await livre('e.aberto.fonte === "fredoka" && e.aberto.textoComparado === "OSS"');
        confere(depoisDoToque === 2 && await marcadas() === 3, `${aparelho.nome}: tocar tira e põe uma letra`);
        await foto('preparar');
        await pagina.locator(`${F} [data-arq="guardar"]`).click();
        // 4.9b: digitar outro nome, ver e exportar
        await livre('e.passo === "usar" && e.aberto.info');
        const exportar = async () => { const [d] = await Promise.all([pagina.waitForEvent('download'), pagina.locator('[data-acao="exportar"]:visible').first().click()]); return { nome: d.suggestedFilename(), malha: await ler3mf(new Blob([readFileSync(await d.path())]), JSZip) }; };
        confere(await pagina.locator('[data-acao="exportar"]:visible').first().isDisabled() && await pagina.isChecked(`${F} [name="maiusculas"]`, { strict: false }), `${aparelho.nome}: sem nome digitado não exporta; "OSS" já liga as maiúsculas`);
        await pagina.fill(`${F} [name="novo"]`, 'Yuri');
        await livre('e.resultado && e.resultado.texto === "YURI"');
        await foto('usar');
        const x1 = await exportar(), partes1 = x1.malha.objetos[0].partes;
        confere(x1.nome === 'Chaveiro_YURI.3mf' && partes1.map((p) => p.nome).join() === 'Parametric_Model_Maker_1,Letras' && partes1[1].extrusora === 2 && x1.malha.pinturaCor && x1.malha.filamentos[0].cor.startsWith('#FF0000'), `${aparelho.nome}: 3MF com o nome novo, a pintura da base e os filamentos do arquivo (${x1.nome})`);
        // 4.9c: a base contorna o nome; "Fica igual" volta para a base do arquivo
        const largura = () => pagina.evaluate(() => window.__personalizacao.resultado.medidas.largura), w1 = await largura();
        await pagina.locator(`${F} .segmento`, { hasText: 'Fica igual' }).click();
        await livre('e.aberto.receita.base === "fica" && e.resultado && e.resultado.medidas.largura < 47');
        confere(w1 > 50 && await pagina.locator('#avisos-arquivos li', { hasText: 'para caber' }).count() === 1, `${aparelho.nome}: a base acompanha o nome (${w1.toFixed(1)} mm) ou fica igual (${(await largura()).toFixed(1)} mm)`);
        await pagina.locator(`${F} .segmento`, { hasText: 'Acompanha' }).click();
        await livre('e.aberto.receita.base === "acompanha" && e.resultado && e.resultado.medidas.largura > 50');
        await pagina.locator(`${F} .segmento`, { hasText: 'Do meu AMS' }).click();
        await livre('e.resultado && e.resultado.slots');
        await pagina.locator(`${F} [data-slots="corLetras"] .slot`).nth(1).click();
        await livre('e.resultado && e.aberto.receita.corLetras === 2');
        const x2 = await exportar();
        confere(x2.malha.filamentos.length === 4 && x2.malha.objetos[0].partes[1].extrusora === 2 && x2.malha.pinturaCor.codigos.every((c) => c !== 4 && c !== 8), `${aparelho.nome}: com as cores do AMS, a base pintada passa para o branco e as letras para o escolhido`);
        await foto('ams');
        await pagina.click(`${F} [data-passo="usar"] [data-arq="voltar"]`);
        await livre('e.passo === "lista" && e.lista.length === 1');
        await enviar('Placa_Maria.stl', PLACA_STL);
        await livre('e.passo === "preparar"');
        await pagina.fill(`${F} [name="atual"]`, 'Maria');
        await livre('e.aberto.fonte === "lilitaone"');
        confere(await pagina.evaluate(() => window.__personalizacao.aberto.achados[0].tipo) === 'afundada' && await marcadas() === 6, `${aparelho.nome}: STL com o nome afundado, com o pingo do i`);
        await pagina.locator(`${F} [data-arq="guardar"]`).click();
        await livre('e.passo === "usar" && e.aberto.info');
        await pagina.fill(`${F} [name="novo"]`, 'João');
        await livre('e.resultado && e.resultado.texto === "João"');
        const x3 = await exportar();
        confere(x3.nome === 'Placa_Joao.3mf' && x3.malha.objetos[0].partes.length === 1 && x3.malha.filamentos.length === 4 && !x3.malha.pinturaCor, `${aparelho.nome}: STL com nome afundado sai em 3MF, inteiro numa cor (${x3.nome})`);
        confere(await pagina.locator(`${F} .segmento`, { hasText: 'Fica igual' }).isHidden(), `${aparelho.nome}: placa lisa não oferece "acompanha o nome"`);
        await foto('afundada');
        // 4.11c: ponteira de lápis; 4.11b: estojo (nome solto, várias placas)
        await pagina.click(`${F} [data-passo="usar"] [data-arq="voltar"]`);
        for (const [nome, arquivo, texto, novo] of [['Ponteira_LILY.stl', PONTEIRA, 'LILY', 'João'], ['Estojo_Sofia.3mf', ESTOJO, 'Sofia', 'Guilherme']]) {
          await livre('e.passo === "lista"');
          await enviar(nome, arquivo);
          await livre('e.passo === "preparar"');
          await pagina.fill(`${F} [name="atual"]`, texto);
          await livre('e.aberto.fonte === "titanone"');
          await pagina.locator(`${F} [data-arq="guardar"]`).click();
          await livre('e.passo === "usar" && e.aberto.info');
          await pagina.fill(`${F} [name="novo"]`, novo);
          await livre(`e.resultado && (e.resultado.texto || "").toLowerCase() === "${novo.toLowerCase()}"`);
          const x = await exportar(), v = await pagina.evaluate(() => { const { caixa: c } = window.__personalizacao.resultado.tela; return c.max.map((q, i) => q - c.min[i]); });
          if (texto === 'LILY') {
            const eu = await pagina.evaluate(() => { const { aberto, resultado } = window.__personalizacao; return { segue: aberto.info.segue, escala: resultado.escala }; });
            confere(eu.segue && eu.escala === 1 && x.nome === 'Ponteira_JOAO.3mf' && await pagina.locator(`${F} .segmento`, { hasText: 'Fica igual' }).isVisible(), `${aparelho.nome}: ponteira de lápis acompanha o nome (${v[0].toFixed(0)} mm)`);
          } else {
            confere(x.malha.placas.length === 3 && x.malha.objetos.length === 8 && /3 placas: aqui aparecem 2, e a opcional vai só/.test(await pagina.textContent(`${F} [data-resumo]`)) && /nas 3 placas/.test(await pagina.textContent('#medidas')) && v[0] > 400 && await pagina.evaluate(() => window.__personalizacao.resultado.tela.layout.placas) === 2, `${aparelho.nome}: estojo mostra a caixa e a tampa, e o 3MF leva as 3 placas`);
            confere(await pagina.locator('#avisos-arquivos li', { hasText: 'para caber' }).count() === 1, `${aparelho.nome}: no estojo, o nome comprido diminui para não bater nos enfeites`);
          }
          await foto(texto === 'LILY' ? 'ponteira' : 'estojo');
          await pagina.click(`${F} [data-arq="apagar"]`);
          await livre('e.passo === "lista"');
        }
        await pagina.reload({ waitUntil: 'load' });
        await pagina.waitForFunction(() => document.documentElement.dataset.pronto === 'sim');
        await livre('e.lista.length === 2');
        confere(await pagina.locator(`${F} .cartao-arquivo img`).count() === 2, `${aparelho.nome}: os arquivos continuam lá depois de recarregar, com foto`);
        await foto('lista');
        // arquivo que não serve: explica e não quebra
        await enviar('pacote.zip', Buffer.from('PK'));
        await pagina.waitForSelector('#avisos-arquivos li.erro');
        confere(/compactado/.test(await pagina.textContent('#avisos-arquivos')), `${aparelho.nome}: ZIP explica o que fazer`);
        const apagar = async (nome) => { await pagina.locator(`${F} .cartao-arquivo`, { hasText: nome }).click(); await livre('e.passo === "usar" && e.aberto.info'); await pagina.click(`${F} [data-arq="apagar"]`); await livre('e.passo === "lista"'); };
        await apagar('Placa');
        await livre('e.lista.length === 1');
        await pagina.locator('.avisos button', { hasText: 'Desfazer' }).click();
        await livre('e.lista.length === 2');
        confere(true, `${aparelho.nome}: apagar e desfazer`);
        // 4.9d: lista de nomes nas placas
        await pagina.locator(`${F} .cartao-arquivo`, { hasText: 'Chaveiro' }).click();
        await livre('e.passo === "usar" && e.aberto.info');
        await pagina.locator(`${F} .segmento`, { hasText: 'Lista de nomes' }).click();
        await pagina.fill(`${F} [name="lista"]`, '1. Ana\n2. João\n3. Maria Eduarda');
        await livre('e.resultado && e.resultado.quantos === 3');
        await foto('lista-nomes');
        const x4 = await exportar();
        confere(x4.nome === 'Chaveiro_lista_3_nomes.3mf' && x4.malha.objetos.length === 3 && x4.malha.placas[0].objetos.length === 3 && /3 peças.*1 placa/.test(await pagina.textContent('#medidas')), `${aparelho.nome}: lista de 3 nomes numa placa (${x4.nome})`);
        // fonte enviada
        await pagina.setInputFiles(`${F} [name="fonteNova2"]`, { name: 'carta.txt.ttf', mimeType: 'font/ttf', buffer: Buffer.from('nada') });
        await pagina.waitForSelector('#avisos-arquivos li.erro');
        confere(/TTF ou OTF/.test(await pagina.textContent('#avisos-arquivos')), `${aparelho.nome}: arquivo que não é fonte explica`);
        await pagina.setInputFiles(`${F} [name="fonteNova2"]`, { name: 'minha.ttf', mimeType: 'font/ttf', buffer: readFileSync(new URL('../../assets/fontes/Anton-Regular.ttf', import.meta.url)) });
        await livre('e.proprias.length === 1 && e.aberto.receita.fonte.startsWith("propria:") && e.resultado && e.resultado.quantos === 3');
        confere(await pagina.locator(`${F} optgroup[data-minhas] option`).count() === 1, `${aparelho.nome}: fonte enviada vale na hora`);
        await foto('fonte-enviada');
        await pagina.click(`${F} [data-passo="usar"] [data-arq="voltar"]`);
        await livre('e.passo === "lista"');
        // cópia de segurança: baixa, apaga tudo, traz de volta
        const [dc] = await Promise.all([pagina.waitForEvent('download'), pagina.locator(`${F} [data-arq="copiar"]`).click()]), copia = readFileSync(await dc.path());
        await livre('e.passo === "lista"');
        for (const nome of ['Placa', 'Chaveiro']) await apagar(nome);
        await livre('e.lista.length === 0');
        await pagina.locator(`${F} [data-apagar-fonte]`).click();
        await livre('e.proprias.length === 0');
        await pagina.setInputFiles(`${F} [name="copia"]`, { name: 'copia.zip', mimeType: 'application/zip', buffer: copia });
        await livre('e.lista.length === 2 && e.proprias.length === 1');
        await foto('copia');
        await pagina.locator(`${F} .cartao-arquivo`, { hasText: 'Chaveiro' }).click();
        await livre('e.passo === "usar" && e.aberto.info && e.resultado && e.resultado.quantos === 3');
        confere(/^Copia_Meus_Arquivos_\d{4}-\d\d-\d\d\.zip$/.test(dc.suggestedFilename()), `${aparelho.nome}: a cópia traz arquivos, fonte e a última lista de volta`);
        // 4.11a: um arquivo com três desenhos é um projeto só; o nome digitado em cima vale para todos
        await pagina.click(`${F} [data-passo="usar"] [data-arq="voltar"]`);
        await livre('e.passo === "lista"');
        const lida = await lerCopia(new Blob([copia]), JSZip), modelo = lida.itens.find((x) => x.dados.texto === 'OSS');
        const varios = await fazerCopia({ fontes: [], itens: ['Sol', 'Lua', 'Mar'].map((desenho, i) => ({ dados: modelo.dados, ficha: { ...modelo.ficha, receita: undefined, id: `t${i}`, quando: 100 - i, usado: 100 - i, nome: 'Redondo', desenho, projeto: 'red', grupo: 'Chaveiros' } })) });
        await pagina.setInputFiles(`${F} [name="copia"]`, { name: 'varios.zip', mimeType: 'application/zip', buffer: Buffer.from(await varios.arrayBuffer()) });
        await livre('e.lista.length === 5');
        const redondo = pagina.locator(`${F} .cartao-arquivo`, { hasText: 'Redondo' });
        confere(await pagina.locator(`${F} .cartao-arquivo`).count() === 3 && /3 desenhos/.test(await redondo.textContent()) && await redondo.locator('img').count() === 3 && (await pagina.locator(`${F} [data-projetos] h2`).allTextContents()).join() === 'Chaveiros,Outros' && /1 projeto veio/.test(await pagina.textContent('#avisos')), `${aparelho.nome}: três desenhos do mesmo arquivo viram um projeto, no grupo dele`);
        confere(await pagina.locator('[data-acao="exportar"]:visible').count() === 0, `${aparelho.nome}: na lista não há o que exportar`);
        await pagina.fill(`${F} [name="emTodos"]`, 'Ana');
        await livre('e.galeria.nome === "Ana" && !e.galeria.fazendo && !document.querySelector(".esperando")');
        confere(await pagina.locator(`${F} .cartao-arquivo .foto img[src^="blob:"]`).count() === 3 && await pagina.locator(`${F} .recado`).count() === 0, `${aparelho.nome}: o nome digitado em cima aparece em todos`);
        await foto('todos-com-nome');
        await redondo.click();
        await livre('e.passo === "usar" && e.aberto.desenho === "Sol" && e.resultado && e.resultado.texto === "ANA"');
        await pagina.fill(`${F} [name="tamanho"]`, '80');
        await livre('e.aberto.receita.tamanho === 80 && e.resultado && e.resultado.texto === "ANA"');
        await pagina.locator(`${F} .desenho`).nth(1).click();
        await livre('e.aberto.desenho === "Lua" && e.resultado && e.resultado.texto === "ANA" && e.aberto.receita.tamanho === 80');
        const x5 = await exportar();
        confere(x5.nome === 'Redondo_Lua_ANA.3mf' && await pagina.inputValue(`${F} [name="tamanho"]`) === '80', `${aparelho.nome}: trocar o desenho mantém o nome e os ajustes (${x5.nome})`);
        await pagina.fill(`${F} [name="nomeDoProjeto"]`, 'Bolinha');
        await pagina.locator(`${F} [name="nomeDoProjeto"]`).press('Enter');
        await livre('e.lista.filter((f) => f.nome === "Bolinha").length === 3');
        await pagina.selectOption(`${F} [name="grupo"]`, '+');
        await pagina.fill(`${F} [name="grupoNovo"]`, 'Festa');
        await pagina.locator(`${F} [name="grupoNovo"]`).press('Enter');
        await livre('e.lista.filter((f) => f.grupo === "Festa").length === 3');
        await foto('desenhos');
        await pagina.click(`${F} [data-arq="apagar"]`);
        await livre('e.passo === "lista" && e.lista.length === 2');
        await pagina.locator('.avisos button', { hasText: 'Desfazer' }).last().click();
        await livre('e.lista.length === 5');
        confere(await pagina.locator(`${F} .cartao-arquivo`, { hasText: 'Bolinha' }).count() === 1 && (await pagina.locator(`${F} [data-projetos] h2`).allTextContents()).join() === 'Festa,Outros', `${aparelho.nome}: nome e grupo valem para o projeto inteiro; apagar e desfazer também`);
        // fim da parte
        confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
        await contexto.close();
      }
    }

    // ---------------- Personalização: a nuvem (bloco 4.10) ----------------
    // Os dois aparelhos ao mesmo tempo, com o login e o banco de mentira (testes/ajuda/nuvem.mjs).
    if (rodar('personalização: nuvem')) {
      const OSS = readFileSync(new URL('../modelos/Name_Keychain_Font_Basic(2).3mf', import.meta.url)), F = '#form-arquivos';
      const nuvem = nuvemFalsa({ crachas: ['yuri@exemplo.com', 'esposa@exemplo.com'] });
      const abrirCom = async (aparelho) => {
        const a = await abrirApp(navegador, base, aparelho, 'personalizacao.html');
        await a.contexto.route('https://firestore.googleapis.com/**', rotaDaNuvem(nuvem));
        const livre = (c) => a.pagina.waitForFunction((t) => { const e = window.__personalizacao; return !e.calculando && new Function('e', `return ${t}`)(e); }, c, { timeout: 15000 }).catch(async (e) => { throw new Error(`${c}: ${await a.pagina.evaluate(() => JSON.stringify(window.__personalizacao.nuvem) + document.querySelector('[data-nuvem]').textContent + document.querySelector('#avisos-arquivos').textContent)} ${a.erros.join(' | ')}`, { cause: e }); });
        const entrar = async (conta) => { await a.pagina.evaluate((c) => { window.__contaDeTeste = c; }, conta); await a.pagina.locator(`${F} .nuvem button`, { hasText: 'Entrar com o Google' }).click(); };
        const diz = () => a.pagina.textContent('[data-nuvem]');
        const guardar = async (nome) => {
          await a.pagina.setInputFiles(`${F} [name="arquivo"]`, { name: nome, mimeType: 'application/octet-stream', buffer: OSS });
          await livre('e.passo === "preparar"');
          await a.pagina.fill(`${F} [name="atual"]`, 'OSS');
          await livre('e.aberto.fonte');
          await a.pagina.locator(`${F} [data-arq="guardar"]`).click();
          await livre('e.passo === "usar" && e.aberto.info');
        };
        const sinc = async () => { await a.pagina.locator(`${F} .nuvem button`, { hasText: 'Sincronizar agora' }).click(); await livre('!e.nuvem.sincronizando && e.nuvem.ultima && !e.nuvem.erro'); };
        const foto = (n) => a.pagina.screenshot({ path: join(RESULTADOS, `nuvem-${n}.png`) });
        return { ...a, livre, entrar, diz, guardar, sinc, foto };
      };
      const [pc, s23] = await Promise.all([abrirCom(APARELHOS.pc4gb), abrirCom(APARELHOS.s23)]);
      await pc.livre('e.nuvem.pronta');
      confere(/só neste aparelho/.test(await pc.diz()) && nuvem.pedidos.length === 0, 'nuvem: sem entrar, nada sai do aparelho');
      await pc.guardar('Chaveiro_OSS.3mf');
      await pc.pagina.click(`${F} [data-passo="usar"] [data-arq="voltar"]`);
      await pc.livre('e.passo === "lista"');
      await pc.foto('sem-entrar-pc');
      await pc.entrar(null);
      confere(await pc.pagina.locator(`${F} .nuvem button`, { hasText: 'Entrar com o Google' }).isVisible() && !await pc.pagina.locator('.nuvem .erro').count(), 'nuvem: fechar a janela do Google não vira erro');
      await pc.entrar('auth/unauthorized-domain');
      await pc.livre('e.nuvem.erro');
      confere(/Domínios autorizados/.test(await pc.diz()), 'nuvem: endereço não autorizado explica onde arrumar');
      await pc.entrar('curioso@exemplo.com');
      await pc.livre('e.nuvem.erro && e.nuvem.email');
      confere(/curioso@exemplo.com não tem acesso/.test(await pc.diz()) && nuvem.docs.size === 0, 'nuvem: conta de fora não entra, e o aviso explica');
      await pc.pagina.locator(`${F} .nuvem button`, { hasText: 'Sair' }).click();
      await pc.livre('!e.nuvem.email');
      await pc.entrar('yuri@exemplo.com');
      await pc.livre('e.nuvem.ultima && !e.nuvem.sincronizando');
      confere(nuvem.itens().length === 1 && /Tudo igual/.test(await pc.diz()), 'nuvem: entrou, e o modelo que já estava no PC subiu');
      await pc.foto('dentro-pc');
      // o celular, com a outra conta
      await s23.livre('e.nuvem.pronta');
      await s23.entrar('esposa@exemplo.com');
      await s23.livre('e.lista.length === 1 && !e.nuvem.sincronizando');
      confere(await s23.pagina.locator(`${F} .cartao-arquivo img`).count() === 1 && await s23.pagina.locator(`${F} .na-nuvem`).count() === 1, 'nuvem: aparece no celular, com foto, ainda sem baixar');
      await s23.pagina.locator(`${F} .nuvem`).scrollIntoViewIfNeeded();
      await s23.foto('lista-s23');
      const alvos = await s23.pagina.locator(`${F} .nuvem button:visible`).evaluateAll((l) => l.map((b) => b.getBoundingClientRect().height));
      confere(alvos.length === 2 && alvos.every((h) => h >= 44), `nuvem: botões de pelo menos 44 px no celular (${alvos.map(Math.round)})`);
      await s23.pagina.locator(`${F} .cartao-arquivo`).tap();
      await s23.livre('e.passo === "usar" && e.aberto.info');
      await s23.pagina.fill(`${F} [name="novo"]`, 'Yuri');
      await s23.livre('e.resultado && e.resultado.texto === "YURI"');
      confere(!(await s23.pagina.evaluate(() => window.__personalizacao.aberto.semDados)), 'nuvem: o celular baixa ao abrir e troca o nome');
      // já baixado: abre sem internet, e o que guardar agora sobe depois
      await s23.pagina.click(`${F} [data-passo="usar"] [data-arq="voltar"]`);
      await s23.livre('e.passo === "lista" && !e.nuvem.sincronizando');
      nuvem.cair = () => true;
      await s23.pagina.locator(`${F} .cartao-arquivo`).tap();
      await s23.livre('e.passo === "usar" && e.aberto.info');
      confere(true, 'nuvem: depois de baixado, abre sem internet');
      await s23.pagina.click(`${F} [data-passo="usar"] [data-arq="voltar"]`);
      await s23.guardar('Do_celular.3mf');
      await s23.pagina.click(`${F} [data-passo="usar"] [data-arq="voltar"]`);
      await s23.livre('e.passo === "lista" && e.nuvem.erro && !e.nuvem.sincronizando');
      confere(/sobe sozinho/.test(await s23.diz()) && nuvem.itens().length === 1, 'nuvem: sem internet guarda aqui e avisa que sobe depois');
      nuvem.cair = () => false;
      await s23.sinc();
      await pc.sinc();
      await pc.livre('e.lista.length === 2');
      confere(await pc.pagina.locator(`${F} .na-nuvem`).count() === 1, 'nuvem: a internet volta e o modelo do celular chega ao PC');
      // recarregar continua dentro; sair não apaga nada daqui
      await pc.pagina.reload({ waitUntil: 'load' });
      await pc.pagina.waitForFunction(() => document.documentElement.dataset.pronto === 'sim');
      await pc.livre('e.nuvem.email === "yuri@exemplo.com" && e.nuvem.ultima && !e.nuvem.sincronizando');
      await pc.pagina.locator(`${F} .nuvem button`, { hasText: 'Sair' }).click();
      await pc.livre('!e.nuvem.email && e.lista.length === 2');
      confere(/só neste aparelho/.test(await pc.diz()), 'nuvem: recarregar continua dentro; sair deixa os modelos no aparelho');
      await pc.pagina.locator(`${F} .cartao-arquivo:has(.na-nuvem)`).click();
      await pc.pagina.waitForSelector('#avisos-arquivos li.erro');
      confere(/Entre com o Google/.test(await pc.pagina.textContent('#avisos-arquivos')), 'nuvem: modelo não baixado, fora da conta, explica');
      for (const a of [pc, s23]) {
        const erros = a.erros.filter((e) => !/Failed to load resource/.test(e)); // (o 403 e a queda de propósito)
        confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
        await a.contexto.close();
      }
    }

    // ---------------- Balcão: a fonte de cada nome (etapa 4.6b) ----------------
    if (rodar('balcão: fontes dos nomes')) {
      for (const aparelho of [APARELHOS.pc4gb, APARELHOS.s23]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho, 'balcao.html');
        const pronto = (t) => pagina.waitForFunction((c) => { const e = window.__balcao; return !e.calculando && new Function('e', `return ${c}`)(e); }, t, { timeout: 30000 });
        const NOMES = '#fontes-separadas > div:not([hidden])';
        const fontesDoLote = () => pagina.evaluate(() => window.__balcao.lote.itens.map((x) => x.r.receita.fonte));
        await pronto('e.resultado');
        // um nome: fonte da segunda linha e de uma palavra
        await pagina.fill('#campo-texto', 'Maria Clara');
        await pagina.fill('#campo-texto2', '2026');
        await pagina.selectOption('[name="fonte2"]', 'anton');
        await pagina.click(`${NOMES} summary`);
        await pagina.selectOption(`${NOMES} [data-nome-fonte="texto:1"] select`, 'bungee');
        await pronto('e.resultado && e.resultado.receita.fonte2 === "anton" && e.resultado.receita.fontesPalavras["texto:1"] === "bungee"');
        const alvo = await pagina.locator(`${NOMES} select`).first().boundingBox();
        confere(alvo.height >= (aparelho === APARELHOS.s23 ? 44 : 32), `${aparelho.nome}: outra fonte na segunda linha e numa palavra (alvo de ${Math.round(alvo.height)} px)`);
        // lote: variar, trocar uma, mexer na lista
        await pagina.click('label:has(input[name="quantos"][value="lote"])');
        await pagina.fill('#campo-lote', 'Ana\nJoão\nBia');
        await pronto('e.lote && e.lote.itens.length === 3');
        confere(new Set(await fontesDoLote()).size === 1, `${aparelho.nome}: sem escolher, todos seguem a fonte geral`);
        for (const k of ['contorno', 'formato', 'furo', 'cores']) await pagina.uncheck(`[data-varia="${k}"]`);
        await pagina.click('[data-variar-tudo]');
        await pronto('e.lote && new Set(e.lote.itens.map((x) => x.r.receita.fonte)).size === 3');
        const variadas = await fontesDoLote();
        await pagina.screenshot({ path: join(RESULTADOS, `balcao-fontes-dos-nomes-${aparelho === APARELHOS.s23 ? 's23' : 'pc'}.png`) });
        await pagina.click('[data-abrir-nome="joão"]');
        await pagina.selectOption('[data-nome-fonte="joão"]', 'creepster');
        await pronto('e.lote && e.lote.itens[1].r.receita.fonte === "creepster"');
        await pagina.fill('#campo-lote', 'Zeca\nAna\nJoão\nBia');
        await pronto('e.lote && e.lote.itens.length === 4');
        const depois = await fontesDoLote();
        confere(depois.slice(1).join() === [variadas[0], 'creepster', variadas[2]].join(), `${aparelho.nome}: "Variar" dá uma fonte a cada um, e um nome novo na lista não troca a dos outros`, depois.join());
        // guardar e reabrir
        await pagina.click('[data-acao="guardar"]');
        await pagina.waitForFunction(() => document.querySelectorAll('#lista-guardados li').length === 1);
        const detalhe = await pagina.textContent('#lista-guardados small');
        await pagina.click('[data-tirar-visuais]');
        await pronto('e.lote && new Set(e.lote.itens.map((x) => x.r.receita.fonte)).size === 1');
        await pagina.locator('#lista-guardados .abrir-guardado').click();
        await pronto('e.lote && e.lote.itens[2].r.receita.fonte === "creepster"');
        confere((await fontesDoLote()).join() === depois.join() && detalhe.startsWith(`${new Set(depois).size} fontes`), `${aparelho.nome}: "Todos iguais" volta à geral, e o guardado abre com as fontes de cada um`, detalhe);
        confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
        await contexto.close();
      }
      // tag e lápis: a lista com a fonte de cada criança
      for (const id of ['tag', 'lapis']) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb, `balcao.html#${id}`);
        const feito = (c = 'true') => pagina.waitForFunction(([i, t]) => { const e = window.__planos && window.__planos[i]; return e && !e.calculando && e.resultado && new Function('e', `return ${t}`)(e); }, [id, c], { timeout: 30000 });
        await feito();
        const f = (x) => pagina.locator(`#form-${id} ${x}`).first();
        await f('label:has(input[name="quantos"][value="lote"])').click();
        await f('textarea').fill('Ana\nBia');
        await feito('e.resultado.quantos === 2');
        await f('.fontes-dos-nomes summary').click();
        const antes = await pagina.evaluate((i) => window.__planos[i].resultado.malha.indices.length, id);
        await f('[data-nome-fonte="bia"] select').selectOption('pacifico');
        await feito('e.receita.grupos[Object.keys(e.receita.grupos)[0]].nomes.bia === "pacifico"');
        const novo = await pagina.evaluate((i) => window.__planos[i].resultado.malha.indices.length, id);
        confere(novo !== antes, `${id}: uma criança da lista com outra fonte`, `${antes} -> ${novo}`);
        confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
        await contexto.close();
      }
      // árvore: a fonte de uma palavra
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb, 'balcao.html#arvore');
      const arvore = (c) => pagina.waitForFunction((t) => { const e = window.__arvore; return e && !e.calculando && e.resultado && new Function('e', `return ${t}`)(e); }, c, { timeout: 60000 });
      await arvore('true');
      const caminho = await pagina.getAttribute('#caminho-arvore', 'd');
      await pagina.click('#fontes-arvore-separadas summary');
      await pagina.locator('#fontes-arvore-separadas select').first().selectOption('pacifico');
      await arvore('Object.values(e.resultado.receita.fontes).join() === "pacifico"');
      confere(await pagina.getAttribute('#caminho-arvore', 'd') !== caminho, 'árvore: uma palavra com outra fonte');
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();
    }

    // ---------------- Balcão: acabamento das letras (etapa 4.7a) ----------------
    if (rodar('balcão: acabamento')) {
      for (const aparelho of [APARELHOS.pc4gb, APARELHOS.s23]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho, 'balcao.html');
        const pronto = (t) => pagina.waitForFunction((c) => { const e = window.__balcao; return !e.calculando && new Function('e', `return ${c}`)(e); }, t, { timeout: 30000 });
        await pronto('e.resultado');
        await pagina.fill('#campo-texto', 'Emily');
        await pagina.click('#fontes [data-grupo-fontes="todas"]');
        await pagina.click('#fontes .fonte:has(input[value="modak"])');
        await pagina.click('label:has(input[name="furo"][value="meio"])');
        for (const k of ['macia', 'mioloAberto', 'brilho']) await pagina.click(`label:has(> input[name="${k}"])`);
        await pronto('e.resultado && e.resultado.receita.texto === "Emily" && e.resultado.receita.brilho');
        confere(await pagina.isVisible('#dica-macia'), `${aparelho.nome}: letras baixas mostram a dica de 2 mm`);
        await pagina.evaluate(() => { document.querySelector('#form-chaveiro details.finos').open = true; });
        await pagina.fill('#form-chaveiro input[name="relevo"]', '2');
        await pronto('e.resultado && e.resultado.receita.relevo === 2');
        confere(await pagina.isHidden('#dica-macia'), `${aparelho.nome}: com 2 mm a dica some`);
        const furo = await pagina.evaluate(() => window.__balcao.resultado.furo);
        confere(Math.abs(furo.x) < 0.6 && furo.y > 5, `${aparelho.nome}: argola em cima, no meio (${furo.x.toFixed(1)}, ${furo.y.toFixed(1)})`);
        await pagina.evaluate(() => { document.querySelector('.formulario').scrollTop = 0; });
        await pagina.screenshot({ path: join(RESULTADOS, `balcao-acabamento-${aparelho === APARELHOS.s23 ? 's23' : 'pc'}.png`) });
        const ruins = await alvosPequenos(pagina);
        confere(ruins.length === 0 || aparelho !== APARELHOS.s23, `${aparelho.nome}: alvos de toque`, ruins.join(', '));
        const [dl] = await Promise.all([pagina.waitForEvent('download', { timeout: 60000 }), pagina.evaluate(() => document.querySelector('[data-acao="exportar"]').click())]);
        const caminho = join(RESULTADOS, `acabamento-${dl.suggestedFilename()}`);
        await dl.saveAs(caminho);
        const lido = await ler3mf(readFileSync(caminho), JSZip);
        confere(lido.objetos[0].partes.map((p) => `${p.nome}:${p.extrusora}`).join('|') === 'Base:1|Letras:4' && arestasRuins(lido) === 0, `${aparelho.nome}: 3MF fechado, sem cor a mais`);
        await pagina.click('[data-acao="guardar"]');
        await pagina.waitForFunction(() => document.querySelectorAll('#lista-guardados li').length === 1);
        const item = await pagina.textContent('#lista-guardados small');
        confere(/beirada macia · miolo aberto · brilho/.test(item), `${aparelho.nome}: guardado com o acabamento`, item);
        await pagina.click('label:has(input[name="estilo"][value="embutido"])');
        await pronto('e.resultado && e.resultado.receita.estilo === "embutido"');
        confere(await pagina.isHidden('#linha-macia') && await pagina.isVisible('#secao-acabamento'), `${aparelho.nome}: embutido não tem beirada macia`);
        await pagina.click('label:has(input[name="estilo"][value="mesa"])');
        await pronto('e.resultado && e.resultado.receita.estilo === "mesa"');
        confere(await pagina.isHidden('#secao-acabamento'), `${aparelho.nome}: nome de mesa sem acabamento`);
        confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
        await contexto.close();
      }
    }

    // ---------------- Balcão: cada nome do seu jeito e "Variar tudo" (etapas 4.12a e 4.12b) ----------------
    if (rodar('balcão: cada nome')) {
      for (const aparelho of [APARELHOS.pc4gb, APARELHOS.s23]) {
        const s23 = aparelho === APARELHOS.s23, { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho, 'balcao.html');
        const pronto = (t) => pagina.waitForFunction((c) => { const e = window.__balcao; return !e.calculando && new Function('e', `return ${c}`)(e); }, t, { timeout: 30000 });
        const foto = (n) => pagina.screenshot({ path: join(RESULTADOS, `balcao-cada-nome-${n}-${s23 ? 's23' : 'pc'}.png`) });
        await pronto('e.resultado');
        await pagina.click('label:has(input[name="quantos"][value="lote"])');
        await pagina.fill('#campo-lote', 'Ana x2\nJoão\nMaria Clara\nPedro');
        await pronto('e.lote && e.lote.quantos === 5');
        const pintada = await pagina.evaluate(() => [...document.querySelectorAll('.lista-visuais canvas')].every((c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v)));
        confere(pintada && await pagina.isVisible('.cartao-aviso.verde'), `${aparelho.nome}: miniatura de cada um, "Ana x2" são duas, e "Boa combinação"`);
        // só a base da Ana: 4 mm. O aviso amarelo diz quem, e "Igualar as alturas" resolve
        await pagina.click('[data-abrir-nome="ana"]');
        await pagina.selectOption('[data-visual="ana|formato"]', 'nuvem');
        await pronto('e.lote && e.lote.itens[0].r.receita.formato === "nuvem" && e.lote.itens[1].r.receita.formato === "contorno"');
        await pagina.fill('[data-visual="ana|base"]', '4');
        await pagina.press('[data-visual="ana|base"]', 'Tab');
        await pronto('e.lote && e.lote.itens[0].r.receita.base === 4');
        confere(/Ana tem base de 4 mm; os outros têm 3 mm/.test(await pagina.textContent('[data-aviso="alturas"]')) && await pagina.isVisible('[data-aviso="alturas"] .desenho-lado'), `${aparelho.nome}: altura diferente, com o desenho e o nome`, await pagina.textContent('#caixa-avisos-placa'));
        await pagina.locator('#secao-cada-nome .avisos-placa').scrollIntoViewIfNeeded();
        await foto('aviso');
        await pagina.click('[data-resolver="igualar"]');
        await pronto('e.lote && e.lote.itens[0].r.receita.base === 3 && e.lote.itens[0].r.receita.formato === "nuvem" && e.lote.analise.nivel === "verde"');
        confere(true, `${aparelho.nome}: "Igualar as alturas" resolve e guarda o resto`);
        // copiar o visual da Ana para outros
        await pagina.click('[data-abrir-nome="ana"]');
        if (!await pagina.isVisible('[data-copiar-de="ana"]')) await pagina.click('[data-abrir-nome="ana"]');
        await pagina.click('[data-copiar-de="ana"]');
        await pagina.click('[data-abrir-nome="pedro"]');
        await pagina.click('[data-confirmar-escolha]');
        await pronto('e.lote && e.lote.itens[3].r.receita.formato === "nuvem" && e.lote.itens[1].r.receita.formato === "contorno"');
        confere(true, `${aparelho.nome}: copiar o visual`);
        // variar tudo, com o Pedro travado; sortear só um
        await pagina.click('[data-trava="pedro"]');
        await pagina.click('[data-variar-tudo]');
        await pronto('e.lote && Object.keys(e.lote.receita.visuaisNomes).length === 4 && e.lote.itens[0].r.receita.fonte !== e.lote.receita.fonte');
        const v = await pagina.evaluate(() => { const l = window.__balcao.lote; return { pedro: l.itens[3].r.receita.formato, bases: new Set(l.itens.map((x) => x.r.receita.base)).size, nivel: l.analise.nivel, ana: JSON.stringify(l.receita.visuaisNomes.ana), joao: JSON.stringify(l.receita.visuaisNomes['joão']) }; });
        confere(v.pedro === 'nuvem' && v.bases === 1 && v.nivel !== 'vermelho', `${aparelho.nome}: "Variar tudo" respeita o cadeado e não encarece`, JSON.stringify(v));
        await pagina.locator('#secao-cada-nome').scrollIntoViewIfNeeded();
        await foto('variar');
        if (!await pagina.isVisible('[data-sortear-um="ana"]')) await pagina.click('[data-abrir-nome="ana"]');
        await pagina.click('[data-sortear-um="ana"]');
        await pagina.waitForFunction((antes) => !window.__balcao.calculando && JSON.stringify(window.__balcao.lote.receita.visuaisNomes.ana) !== antes, v.ana);
        confere(await pagina.evaluate(() => JSON.stringify(window.__balcao.lote.receita.visuaisNomes['joão'])) === v.joao, `${aparelho.nome}: sortear só um não mexe nos outros`);
        const ruins = await alvosPequenos(pagina);
        confere(ruins.length === 0 || !s23, `${aparelho.nome}: alvos de toque`, ruins.join(', '));
        confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
        await contexto.close();
      }
    }

    // ---------------- Balcão: kit por criança, verso gravado e jeitos do nome (etapas 4.12f e 4.12g) ----------------
    if (rodar('balcão: kit')) {
      for (const aparelho of [APARELHOS.pc4gb, APARELHOS.s23]) {
        const s23 = aparelho === APARELHOS.s23, { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho, 'balcao.html');
        const pronto = (t) => pagina.waitForFunction((c) => { const e = window.__balcao; return !e.calculando && new Function('e', `return ${c}`)(e); }, t, { timeout: 30000 });
        const kit = (t = 'true') => pagina.waitForFunction((c) => { const e = (window.__planos || {}).kit; return e && !e.calculando && e.resultado && new Function('r', `return ${c}`)(e.resultado); }, t, { timeout: 60000 });
        const foto = (n) => pagina.screenshot({ path: join(RESULTADOS, `balcao-kit-${n}-${s23 ? 's23' : 'pc'}.png`) });
        await pronto('e.resultado');
        // verso e jeito do nome no chaveiro
        await pagina.click('label:has(input[name="jeitoNome"][value="arco"])');
        await pagina.fill('#campo-verso', '85 90000-0000');
        await pronto('e.resultado && e.resultado.receita.jeitoNome === "arco" && e.resultado.verso && e.resultado.verso.altura >= 2.6');
        confere(true, `${aparelho.nome}: chaveiro em arco com o telefone gravado no verso`);
        await foto('arco');
        // o kit é o primeiro botão, largo e com explicação
        const [d, outro] = [await pagina.locator('.produto-destaque').boundingBox(), await pagina.locator('.seletor-produto label:has(input[value="chaveiro"])').boundingBox()];
        confere(d.y < outro.y && d.width > outro.width * 2 && /lista/.test(await pagina.textContent('.produto-destaque small')), `${aparelho.nome}: o kit vem primeiro, em destaque`);
        await pagina.click('.produto-destaque');
        await kit('r.pecas.length === 3 && r.placas === 1');
        confere(/^3 peças/.test(await pagina.textContent('#medidas')) && /chaveiro, tag e nome no lápis/.test(await pagina.textContent('#medidas')), `${aparelho.nome}: kit com três peças`, await pagina.textContent('#medidas'));
        // pacotes: escolher, mudar os itens, pôr um guardado e guardar com nome
        await pagina.click('[data-pacote="escola-completo"]');
        await kit('r.pecas.length === 9');
        await pagina.locator('[data-passo="0:-1"]').click();
        await pagina.selectOption('.mais-um-item', 't:inicial');
        await kit('r.pecas.length === 9 && /chaveiro, 2 tags/.test(r.detalhe) && /inicial/.test(r.detalhe)');
        await pagina.selectOption('[data-forma-kit="3"]', 'estrela');
        await kit('r.pecas.some((p) => /estrela/.test(p.malha.objetos[0].nome))');
        confere(await pagina.locator('[data-pacote][aria-pressed="true"]').count() === 0, `${aparelho.nome}: itens e quantidades do meu jeito`);
        await pagina.locator('.guardar-pacote button').click();
        confere(/Dê um nome/.test(await pagina.locator('.aviso-rapido').last().textContent()), `${aparelho.nome}: pacote sem nome explica`);
        await pagina.fill('.guardar-pacote input', 'Festa do João');
        await pagina.locator('.guardar-pacote button').click();
        await pagina.waitForSelector('.caixa-pacote.meu [aria-pressed="true"]');
        await foto('pacote');
        await pagina.click('[data-pacote="escola"]');
        await kit('r.pecas.length === 3');
        await pagina.locator('.caixa-pacote.meu .pacote').click();
        await kit('r.pecas.length === 9');
        await pagina.locator('[data-apagar-pacote]').click();
        confere(await pagina.locator('.caixa-pacote.meu').count() === 0, `${aparelho.nome}: apaga o pacote`);
        await pagina.locator('.aviso-rapido .acao-aviso').last().click();
        await pagina.waitForSelector('.caixa-pacote.meu');
        await pagina.reload();
        await pronto('e.resultado');
        await kit('r.pecas.length === 9');
        confere(await pagina.locator('.caixa-pacote.meu').count() === 1, `${aparelho.nome}: o pacote continua depois de fechar`);
        await pagina.click('[data-pacote="escola"]');
        await kit('r.pecas.length === 3');
        await pagina.locator('#form-kit label:has(input[name="quantos"][value="lote"])').click();
        await pagina.fill('#form-kit textarea[name="lista"]', 'Ana; 1º ano A; 85 90000-0001\nJoão x2; 1º ano A\nMaria Clara');
        await kit('r.quantos === 4 && r.pecas.length === 12');
        confere(await pagina.isVisible('#form-kit .cartao-aviso.verde') && /4 kits/.test(await pagina.textContent('#medidas')), `${aparelho.nome}: a turma inteira, com "João x2" e "Boa combinação"`, await pagina.textContent('#medidas'));
        await foto('turma');
        // um pacote diferente para uma criança só
        await pagina.fill('#form-kit textarea[name="lista"]', 'Ana; 1º ano A; 85 90000-0001\nBia; 1º ano A; ; festa do joao');
        await kit('r.quantos === 2 && r.pecas.length === 12');
        confere(true, `${aparelho.nome}: cada criança com o seu pacote`);
        await pagina.fill('#form-kit textarea[name="lista"]', 'Ana; 1º ano A; 85 90000-0001\nJoão x2; 1º ano A\nMaria Clara');
        await kit('r.quantos === 4 && r.pecas.length === 12');
        const [baixado] = await Promise.all([pagina.waitForEvent('download'), pagina.locator('[data-acao="exportar"]:visible').click()]);
        const lido = await ler3mf(new Uint8Array(await readFile(await baixado.path())), JSZip);
        confere(lido.objetos.length === 12 && lido.objetos.filter((o) => /Maria Clara/.test(o.nome)).length === 3, `${aparelho.nome}: um 3MF com as 12 peças`, lido.objetos.map((o) => o.nome).join('|'));
        const ruins = await alvosPequenos(pagina);
        confere(ruins.length === 0 || !s23, `${aparelho.nome}: alvos de toque`, ruins.join(', '));
        confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
        await contexto.close();
      }
    }

    // ---------------- Balcão: versões para o cliente, conferir, prova e refazer (etapas 4.12d e 4.12e) ----------------
    if (rodar('balcão: par e coleções')) {
      for (const aparelho of [APARELHOS.pc4gb, APARELHOS.s23]) {
        const s23 = aparelho === APARELHOS.s23, { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho, 'balcao.html');
        const pronto = (t) => pagina.waitForFunction((c) => { const e = window.__balcao; return !e.calculando && new Function('e', `return ${c}`)(e); }, t, { timeout: 30000 });
        const par = (t) => pagina.waitForFunction((c) => { const e = (window.__planos || {}).par; return e && !e.calculando && e.resultado && new Function('r', `return ${c}`)(e.resultado); }, t, { timeout: 30000 });
        const foto = (n) => pagina.screenshot({ path: join(RESULTADOS, `balcao-${n}-${s23 ? 's23' : 'pc'}.png`) });
        await pronto('e.resultado');
        // coleções: o tema abre os botões, o nome e o telefone do verso ficam
        await pagina.fill('#campo-texto', 'Rex');
        await pagina.fill('#campo-verso', '85 90000-0000');
        await pagina.click('[data-tema="pets"]');
        const alvo = await pagina.locator('.modelo-tema').first().boundingBox();
        confere(await pagina.locator('.modelo-tema svg path.corpo').count() === 4 && alvo.height >= 44, `${aparelho.nome}: a coleção Pets abre com desenho`);
        await pagina.click('[data-modelo="pets-osso"]');
        await pronto('e.modelo === "pets-osso" && e.resultado && e.resultado.receita.formato === "osso" && e.resultado.receita.texto === "Rex" && e.resultado.receita.verso === "85 90000-0000"');
        confere(await pagina.getAttribute('[data-modelo="pets-osso"]', 'aria-pressed') === 'true' && /telefone/.test(await pagina.textContent('#dica-modelo')), `${aparelho.nome}: ossinho com o nome e o telefone que já estavam`);
        // lembrancinha: a festa vai no verso, e a lista de convidados entra
        await pagina.click('[data-tema="festa"]');
        await pagina.click('[data-modelo="festa-realeza"]');
        await pagina.fill('#festa-quem', '15 anos da Bia');
        await pagina.fill('#festa-dia', '20/12/2026');
        await pronto('e.resultado && e.resultado.receita.verso === "15 anos da Bia 20/12/2026" && e.resultado.receita.enfeite === "coroa"');
        await foto('lembrancinha');
        await pagina.click('#festa-lista');
        await pagina.fill('#campo-lote', 'Ana\nJoão\nMaria Clara');
        await pronto('e.modo === "lote" && e.lote && e.lote.malha.objetos.length === 3');
        confere(await pagina.isVisible('#campo-lote') && await pagina.inputValue('#campo-verso') === '15 anos da Bia 20/12/2026', `${aparelho.nome}: lembrancinha para a lista de convidados`);
        const ruinsC = await alvosPequenos(pagina);
        confere(ruinsC.length === 0 || !s23, `${aparelho.nome}: alvos de toque nas coleções`, ruinsC.join(', '));
        // o par
        await pagina.click('label:has(input[name="produto"][value="par"])');
        await par('r.malha.objetos.length === 2');
        for (const [acao, detalhe] of [['amigas', 'círculo partido'], ['mae', 'placas com coração'], ['casal', 'coração partido']]) {
          await pagina.click(`#form-par [data-plano="${acao}"]`);
          await par(`r.detalhe === "${detalhe}"`);
          await foto(`par-${acao}`);
        }
        await pagina.fill('#form-par [name="texto"]', 'Bia');
        await pagina.fill('#form-par [name="texto2"]', 'Lu');
        await par('r.malha.nome === "Par Bia e Lu"');
        const [dl] = await Promise.all([pagina.waitForEvent('download', { timeout: 60000 }), pagina.evaluate(() => document.querySelector('[data-acao="exportar"]').click())]);
        const caminho = join(RESULTADOS, `par-${s23 ? 's23' : 'pc'}.3mf`);
        await dl.saveAs(caminho);
        const lido = await ler3mf(readFileSync(caminho), JSZip);
        confere(lido.objetos.length === 2 && arestasRuins(lido) === 0, `${aparelho.nome}: 3MF do par com as duas metades fechadas`, dl.suggestedFilename());
        // na bandeja e na lista
        await pagina.click('#form-par label:has(input[value="lote"])');
        await pagina.waitForFunction(() => { const e = window.__planos.par; return !e.calculando && e.resultado && e.resultado.malha.objetos.length === 6; }, null, { timeout: 30000 });
        confere(true, `${aparelho.nome}: lista de pares (6 metades)`);
        const ruins = await alvosPequenos(pagina);
        confere(ruins.length === 0 || !s23, `${aparelho.nome}: alvos de toque no par`, ruins.join(', '));
        confere(await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${aparelho.nome}: o par cabe na largura`);
        confere(erros.length === 0, `${aparelho.nome}: par e coleções sem erros`, erros.join(' | '));
        await contexto.close();
      }
    }
    if (rodar('balcão: redondo, escolar e lápis')) {
      for (const aparelho of [APARELHOS.pc4gb, APARELHOS.s23]) {
        const s23 = aparelho === APARELHOS.s23, { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho, 'balcao.html#lapis:ponteira');
        const plano = (id, t) => pagina.waitForFunction(([k, c]) => { const e = (window.__planos || {})[k]; return e && !e.calculando && e.resultado && new Function('r', 'e', `return ${c}`)(e.resultado, e); }, [id, t], { timeout: 30000 });
        const abrir = (id) => pagina.click(`label:has(input[name="produto"][value="${id}"])`);
        const foto = (n) => pagina.screenshot({ path: join(RESULTADOS, `balcao-${n}-${s23 ? 's23' : 'pc'}.png`) });
        const exportar = async (nome) => {
          const [dl] = await Promise.all([pagina.waitForEvent('download', { timeout: 60000 }), pagina.evaluate(() => document.querySelector('[data-acao="exportar"]').click())]), caminho = join(RESULTADOS, `${nome}-${s23 ? 's23' : 'pc'}.3mf`);
          await dl.saveAs(caminho);
          return ler3mf(readFileSync(caminho), JSZip);
        };
        const conferirTela = async (nome) => {
          const ruins = await alvosPequenos(pagina);
          confere(ruins.length === 0 || !s23, `${aparelho.nome}: alvos de toque: ${nome}`, ruins.join(', '));
          confere(await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${aparelho.nome}: ${nome} cabe na largura`);
        };
        // o atalho da Personalização abre já na ponteira, e os modelos trocam num toque
        await plano('lapis', 'r.receita.jeito === "baixo" && r.receita.furo === 8.4 && r.malha.objetos[0].partes.length === 2');
        confere(await pagina.isVisible('#form-lapis [data-plano="ponteira"]'), `${aparelho.nome}: o atalho abre a ponteira de lápis`);
        await foto('ponteira');
        await pagina.click('#form-lapis [data-plano="deitada"]');
        await plano('lapis', 'r.receita.jeito === "atravessa" && r.receita.furo === 8');
        await pagina.click('#form-lapis [data-plano="anel"]');
        await plano('lapis', 'r.receita.jeito === "anel" && r.receita.furo === 7.4');
        // os três modelos dos arquivos (v0.0.46): as medidas, o 3MF e a troca de lápis para caneta
        for (const [id, texto, furo, partes, dois] of [['escolar', 'Arthur', 7.8, 'Base,Letras'], ['tulipa', 'Luciana', 8.3, 'Base,Letras,Enfeite', true], ['fadas', 'Nicole', 7.7, 'Base,Letras']]) {
          await pagina.click(`#form-lapis [data-plano="${id}"]`);
          await pagina.fill('#form-lapis [name="texto"]', texto);
          await plano('lapis', `r.receita.modelo === "${id}" && r.receita.texto === "${texto}" && r.receita.furo === ${furo} && r.furoDeitado.eixo === "x" && !r.avisos.length`);
          confere(await pagina.isVisible('#form-lapis [name="tamanhoEnfeite"]') === !!dois, `${aparelho.nome}: ${id}: o tamanho do enfeite só aparece com enfeite`);
          await foto(`ponteira-${id}`);
          const peca = await exportar(`ponteira-${id}`);
          confere(peca.objetos.length === 1 && peca.objetos[0].partes.map((p) => p.nome).join() === partes && arestasRuins(peca) === 0, `${aparelho.nome}: ${id}: 3MF fechado, com ${partes}`, peca.objetos[0].partes.map((p) => p.nome).join());
        }
        await pagina.click('#form-lapis label:has(input[name="objeto"][value="caneta"])');
        await plano('lapis', 'r.receita.objeto === "caneta" && r.receita.furo === 8.3 && r.receita.modelo === "fadas"');
        confere(await pagina.inputValue('#form-lapis [name="furo"]') === '8.3', `${aparelho.nome}: caneta troca a medida do furo na tela`);
        // a lista com uma cor para cada nome, como no arquivo dos cinco nomes
        await pagina.click('#form-lapis label:has(input[name="quantos"][value="lote"])');
        await pagina.fill('#form-lapis [name="lista"]', 'Emma\nNicole\nJerry\nDaniel');
        await plano('lapis', 'r.quantos === 4');
        await foto('ponteira-lista');
        const quatro = await exportar('ponteira-lista');
        confere(quatro.objetos.length === 4 && arestasRuins(quatro) === 0, `${aparelho.nome}: lista de ponteiras conto de fadas`);
        await conferirTela('lápis');
        // o redondo: o desenho troca, o nome composto vai em duas linhas, uma cor só
        await abrir('redondo');
        await plano('redondo', 'r.malha.objetos.length === 1');
        await foto('redondo');
        for (const forma of ['gota', 'seta', 'losango']) {
          await pagina.locator(`#form-redondo label:has(input[name="enfeite"][value="${forma}"])`).click();
          await plano('redondo', `r.receita.enfeite === "${forma}"`);
        }
        await pagina.fill('#form-redondo [name="texto"]', 'Maria Eduarda');
        await plano('redondo', 'r.receita.texto === "Maria Eduarda"');
        await foto('redondo-composto');
        const disco = await exportar('redondo');
        confere(disco.objetos.length === 1 && disco.objetos[0].partes.length === 1 && arestasRuins(disco) === 0, `${aparelho.nome}: 3MF do redondo, uma peça de uma cor`);
        await conferirTela('redondo');
        // o escolar: a régua cresce com o nome; a lista faz um para cada
        await abrir('escolar');
        await pagina.fill('#form-escolar [name="texto"]', 'Ana');
        await plano('escolar', 'r.receita.texto === "Ana"');
        const curto = await pagina.evaluate(() => window.__planos.escolar.resultado.medidas.largura);
        await pagina.fill('#form-escolar [name="texto"]', 'Jéssica');
        await plano('escolar', 'r.receita.texto === "Jéssica" && r.malha.objetos[0].partes.length === 4');
        const comprido = await pagina.evaluate(() => window.__planos.escolar.resultado.medidas.largura);
        confere(comprido > curto + 25, `${aparelho.nome}: a régua acompanha o nome (${curto.toFixed(0)} e ${comprido.toFixed(0)} mm)`);
        await foto('escolar');
        const escolar = await exportar('escolar');
        confere(escolar.objetos[0].partes.length === 4 && arestasRuins(escolar) === 0, `${aparelho.nome}: 3MF do escolar com as quatro cores, fechado`);
        await pagina.click('#form-escolar label:has(input[value="lote"])');
        await plano('escolar', 'e.modo === "lote" && r.malha.objetos.length === 4');
        await foto('escolar-lista');
        await conferirTela('escolar');
        confere(erros.length === 0, `${aparelho.nome}: redondo, escolar e lápis sem erros`, erros.join(' | '));
        await contexto.close();
      }
    }
    if (rodar('balcão: versões')) {
      for (const aparelho of [APARELHOS.pc4gb, APARELHOS.s23]) {
        const s23 = aparelho === APARELHOS.s23, { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho, 'balcao.html');
        const pronto = (t) => pagina.waitForFunction((c) => { const e = window.__balcao; return !e.calculando && new Function('e', `return ${c}`)(e); }, t, { timeout: 30000 });
        const kit = (t) => pagina.waitForFunction((c) => { const e = (window.__planos || {}).kit; return e && !e.calculando && e.resultado && new Function('r', `return ${c}`)(e.resultado); }, t, { timeout: 60000 });
        const foto = (n) => pagina.screenshot({ path: join(RESULTADOS, `balcao-versoes-${n}-${s23 ? 's23' : 'pc'}.png`) });
        const janela = () => pagina.waitForSelector('.dialogo-versoes[data-pronto="sim"]', { timeout: 30000 });
        await pagina.fill('#campo-texto', 'Helena');
        await pronto('e.resultado && e.resultado.receita.texto === "Helena"');
        await pagina.click('[data-acao="versoes"]');
        await janela();
        confere(await pagina.locator('.versao-opcao:not([disabled])').count() === 6, `${aparelho.nome}: seis versões do nome`);
        await pagina.locator('.dialogo-versoes label:has(input[value="9"])').click();
        await pagina.waitForFunction(() => document.querySelectorAll('.versao-opcao').length === 9, null, { timeout: 30000 });
        await janela();
        const [imagem] = await Promise.all([pagina.waitForEvent('download'), pagina.click('[data-versoes="imagem"]')]);
        const png = await readFile(await imagem.path());
        confere(imagem.suggestedFilename() === 'Versoes_Helena.png' && png.readUInt32BE(16) === 1080, `${aparelho.nome}: imagem numerada para o WhatsApp`, imagem.suggestedFilename());
        await pagina.waitForSelector('.linha-antigas:not([hidden])');
        const ruinsAqui = await alvosPequenos(pagina);
        confere(ruinsAqui.length === 0 || !s23, `${aparelho.nome}: alvos de toque nas versões`, ruinsAqui.join(', '));
        await foto('janela');
        await pagina.click('[data-versoes="fechar"]');
        // dias depois: abre as mesmas, e a 4 é a 4
        await pagina.reload();
        await pronto('e.resultado');
        await pagina.click('[data-acao="versoes"]');
        await janela();
        confere(/que você mandou em/.test(await pagina.textContent('.dialogo-versoes .dica')) && await pagina.locator('.versao-opcao').count() === 9, `${aparelho.nome}: as mandadas voltam iguais`);
        const quarta = await pagina.evaluate(async () => { const { ler } = await import('./js/base/armazenamento.js'); return (await ler('preferencias', 'balcao-versoes'))[0].versoes[3].fonte; });
        await pagina.click('[data-versao-n="4"]');
        await pronto(`e.resultado && e.resultado.receita.fonte === ${JSON.stringify(quarta)}`);
        await pagina.locator('.aviso-rapido .acao-aviso', { hasText: 'Voltar' }).click();
        await pronto('e.resultado && e.resultado.receita.formato === "contorno"');
        confere(true, `${aparelho.nome}: "quero a 4" põe a 4 na tela, e dá para voltar`);
        // a lista: conferir os nomes
        await pagina.click('label:has(input[name="quantos"][value="lote"])');
        await pagina.fill('#campo-lote', 'Joao\nVitoria x3\nana\nana\nMaria Clara\nPedro');
        await pronto('e.lote && e.lote.quantos === 8');
        const caixa = pagina.locator('#ferramentas-do-lote');
        confere(await caixa.locator('[data-conferir]').count() === 3, `${aparelho.nome}: repetido, acento e minúscula apontados`, await caixa.textContent());
        await caixa.scrollIntoViewIfNeeded();
        await foto('conferir');
        await caixa.locator('[data-conserta="acento"][data-valor="Joao"]').click();
        await caixa.locator('[data-conserta="acentos-certo"]').click();
        await caixa.locator('[data-conserta="repetidos"]').click();
        await caixa.locator('[data-conserta="minusculas"]').click();
        await pronto('e.lote && e.lote.quantos === 7');
        confere(await pagina.inputValue('#campo-lote') === 'João\nVitoria x3\nAna\nMaria Clara\nPedro' && await caixa.locator('[data-conferir]').count() === 0, `${aparelho.nome}: corrige no toque, e "É assim mesmo" vale`, await pagina.inputValue('#campo-lote'));
        // prova, refazer e mapa
        await caixa.locator('[data-ferramenta="prova"]').click();
        await pronto('e.lote && e.lote.quantos === 1 && e.lote.nomes[0] === "Maria Clara"');
        const [prova] = await Promise.all([pagina.waitForEvent('download'), pagina.locator('[data-acao="exportar"]:visible').click()]);
        confere(prova.suggestedFilename() === 'Chaveiros_prova_Maria_Clara.3mf', `${aparelho.nome}: prova com o nome mais comprido`, prova.suggestedFilename());
        await caixa.locator('[data-ferramenta="todos"]').click();
        await pronto('e.lote && e.lote.quantos === 7');
        await caixa.locator('[data-ferramenta="refazer"]').click();
        await pagina.locator('.escolher-nomes li', { hasText: 'Vitoria' }).locator('label').click();
        await pagina.fill('.escolher-nomes li:has-text("Vitoria") input[type="number"]', '2');
        await pagina.locator('.escolher-nomes li', { hasText: 'Pedro' }).locator('label').click();
        await foto('refazer');
        await pagina.click('.escolher-nomes [data-resposta="sim"]');
        await pronto('e.lote && e.lote.quantos === 3');
        confere(/Mostrando só 2 dos 5: Vitoria e Pedro/.test(await caixa.locator('.so-alguns').textContent()) && /Vitoria x3/.test(await pagina.inputValue('#campo-lote')), `${aparelho.nome}: refaz só os que falharam, sem perder a lista`);
        const [mapa] = await Promise.all([pagina.waitForEvent('download'), caixa.locator('[data-ferramenta="mapa"]').click()]);
        confere(/^Mapa_2_nomes/.test(mapa.suggestedFilename()), `${aparelho.nome}: mapa da lista`, mapa.suggestedFilename());
        // no kit também
        await pagina.click('.produto-destaque');
        await pagina.locator('#form-kit label:has(input[name="quantos"][value="lote"])').click();
        await pagina.fill('#form-kit textarea[name="lista"]', 'Ana; 1º A\nMaximiliano; 1º A\nBia; 1º A');
        await kit('r.quantos === 3');
        await pagina.locator('#form-kit [data-ferramenta="prova"]').click();
        await kit('r.quantos === 1 && r.pecas.length === 3');
        await pagina.locator('#form-kit [data-ferramenta="todos"]').click();
        await kit('r.quantos === 3 && r.pecas.length === 9');
        confere(true, `${aparelho.nome}: prova do kit`);
        const ruins = await alvosPequenos(pagina);
        confere(ruins.length === 0 || !s23, `${aparelho.nome}: alvos de toque`, ruins.join(', '));
        confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
        await contexto.close();
      }
    }

    // ---------------- Balcão: bandeja do pedido (etapa 4.12c) ----------------
    if (rodar('balcão: bandeja')) {
      for (const aparelho of [APARELHOS.pc4gb, APARELHOS.s23]) {
        const s23 = aparelho === APARELHOS.s23, { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho, 'balcao.html');
        const pronto = (t) => pagina.waitForFunction((c) => { const e = window.__balcao; return !e.calculando && new Function('e', `return ${c}`)(e); }, t, { timeout: 30000 });
        const kit = () => pagina.waitForFunction(() => { const e = (window.__planos || {}).kit; return e && !e.calculando && e.resultado; }, null, { timeout: 20000 });
        // b = a bandeja; r = o resultado; i = os itens
        const bandeja = (t = 'r') => pagina.waitForFunction((c) => { const b = window.__bandeja; return b.ativa && !b.calculando && new Function('b', 'r', 'i', `return ${c}`)(b, b.resultado, b.pedido.bandejas.map((x) => x.itens)); }, t, { timeout: 20000 });
        const foto = (n) => pagina.screenshot({ path: join(RESULTADOS, `balcao-bandeja-${n}-${s23 ? 's23' : 'pc'}.png`) });
        const por = () => pagina.locator('[data-acao="bandeja"]:visible').click();
        await pronto('e.resultado');
        await pagina.click('.produto-bandeja');
        await bandeja('!r');
        confere(await pagina.isVisible('.bandeja-vazia') && await pagina.locator('[data-acao="exportar"]:visible').isDisabled() && await pagina.locator('[data-acao="bandeja"]:visible').count() === 0, `${aparelho.nome}: a bandeja vazia explica o que fazer`);
        // chaveiro com pingente, uma lista e um kit
        await pagina.click('.seletor-produto label:has(input[value="chaveiro"])');
        await pagina.fill('#campo-texto', 'Helena');
        await pronto('e.resultado && e.resultado.receita.texto === "Helena"');
        await por();
        await pagina.waitForSelector('.aviso-rapido');
        confere(/Peça posta na Bandeja 1/.test(await pagina.textContent('.aviso-rapido')) && await pagina.textContent('#conta-bandeja') === '1', `${aparelho.nome}: "Pôr na bandeja" avisa e conta`);
        await pagina.click('label:has(input[name="quantos"][value="lote"])');
        await pagina.fill('#campo-lote', 'Ana x2\nBia');
        await pronto('e.lote && e.lote.quantos === 3');
        await por();
        await pagina.click('.produto-destaque');
        await kit();
        await por();
        await pagina.locator('.aviso-rapido .acao-aviso').click();
        await bandeja('r && r.pecas.length === 7 && r.placas === 1');
        confere(/^5 itens, 7 peças/.test(await pagina.textContent('#medidas')) && await pagina.locator('.lista-itens > li').count() === 4, `${aparelho.nome}: chaveiros, lista e kit na mesma bandeja`, await pagina.textContent('#medidas'));
        await pagina.locator('.bandejas').scrollIntoViewIfNeeded();
        await foto('junta');
        // nova bandeja e arrastar pelo pegador
        await pagina.click('[data-bandeja="nova"]');
        await bandeja('i.length === 2');
        const alca = pagina.locator('.lista-itens > li', { hasText: 'Helena' }).locator('.pegador');
        await pagina.locator('.bandeja').nth(1).scrollIntoViewIfNeeded();
        await alca.scrollIntoViewIfNeeded();
        await pagina.evaluate(() => { // arrasta de verdade, mesmo com a outra bandeja fora da tela
          const centro = (e) => { const c = e.getBoundingClientRect(); return { clientX: c.left + c.width / 2, clientY: c.top + c.height / 2, bubbles: true, cancelable: true, pointerType: 'touch' }; };
          const li = [...document.querySelectorAll('.lista-itens > li')].find((x) => /Helena/.test(x.textContent)), de = li.querySelector('.pegador'), para = document.querySelectorAll('.bandeja')[1];
          para.scrollIntoView({ block: 'end' });
          const a = centro(de), b = centro(para);
          de.dispatchEvent(new PointerEvent('pointerdown', a));
          window.dispatchEvent(new PointerEvent('pointermove', b));
          window.__fantasma = !!document.querySelector('.fantasma') && para.classList.contains('recebe');
          window.dispatchEvent(new PointerEvent('pointerup', b));
        });
        await bandeja('i[0].length === 3 && i[1].length === 1 && r.placas === 2');
        confere(await pagina.evaluate(() => window.__fantasma && window.__bandeja.pedido.bandejas[1].itens[0].receita.texto === 'Helena' && !document.querySelector('.fantasma')), `${aparelho.nome}: arrastar leva a peça para a outra bandeja`);
        // quantidade, desfazer e "Mover para…"
        await pagina.locator('.lista-itens > li', { hasText: 'Bia' }).locator('[data-mais]').click();
        await bandeja('i[0][1].qtd === 2');
        await pagina.locator('.lista-itens > li', { hasText: 'Bia' }).locator('[data-abrir-item]').click();
        await pagina.locator('[data-tirar]').click();
        await bandeja('i[0].length === 2');
        await pagina.locator('.aviso-rapido', { hasText: 'Bia saiu' }).locator('.acao-aviso').click();
        await bandeja('i[0].length === 3');
        await pagina.locator('[data-mover]').selectOption({ label: 'Bandeja 2' });
        await bandeja('i[1].length === 2');
        confere(true, `${aparelho.nome}: quantidade, tirar com Desfazer e "Mover para…"`);
        // editar: abre o produto com a peça, e a tela de antes volta
        await pagina.locator('.lista-itens > li', { hasText: 'Helena' }).locator('[data-abrir-item]').click();
        await pagina.click('[data-editar]');
        await pronto('e.produto === "chaveiro" && e.resultado && e.resultado.receita.texto === "Helena"');
        confere(await pagina.isVisible('#editando') && /Atualizar na bandeja/.test(await pagina.locator('[data-acao="bandeja"]:visible').textContent()), `${aparelho.nome}: editar abre o chaveiro da bandeja`);
        await pagina.fill('#campo-texto', 'Heloísa');
        await pronto('e.resultado && e.resultado.receita.texto === "Heloísa"');
        await por();
        await bandeja('r && i[1].some((x) => x.receita.texto === "Heloísa") && i[1].length === 2');
        confere(await pagina.isHidden('#editando') && await pagina.evaluate(() => window.__balcao.modo === 'lote'), `${aparelho.nome}: "Atualizar na bandeja" troca a peça e devolve a tela`);
        // arquivo do Yuri (o STL sai na cor escolhida)
        const v = [[0, 0, 0], [30, 0, 0], [30, 20, 0], [0, 20, 0], [0, 0, 5], [30, 0, 5], [30, 20, 5], [0, 20, 5]], q = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
        const stl = `solid x\n${q.flatMap(([a, b, c, d]) => [[a, b, c], [a, c, d]]).map((t) => `facet normal 0 0 0\nouter loop\n${t.map((k) => `vertex ${v[k].join(' ')}`).join('\n')}\nendloop\nendfacet`).join('\n')}\nendsolid x`;
        await pagina.setInputFiles('#form-bandeja input[type="file"]', { name: 'caixinha.stl', mimeType: 'model/stl', buffer: Buffer.from(stl) });
        await bandeja('i[1].some((x) => x.tipo === "arquivo") && r.pecas.length === 9');
        await pagina.locator('.lista-itens > li', { hasText: 'caixinha' }).locator('[data-abrir-item]').click();
        await pagina.locator('[data-cor-item]').selectOption('4');
        await bandeja('r.pecas[r.pecas.length - 1].malha.objetos[0].partes[0].extrusora === 4');
        confere(true, `${aparelho.nome}: arquivo STL do Yuri na bandeja, na cor escolhida`);
        // completar com pingentes, sem abrir outra placa
        const placas = await pagina.evaluate(() => window.__bandeja.resultado.placas);
        await pagina.waitForFunction(() => /^Pôr mais \d+$/.test(document.querySelector('[data-bandeja="completar"]').textContent));
        await pagina.click('[data-bandeja="completar"]');
        await bandeja('i[1].some((x) => x.tipo === "pingente" && x.qtd > 5)');
        confere(await pagina.evaluate(() => window.__bandeja.resultado.placas) === placas, `${aparelho.nome}: completar enche a bandeja sem abrir outra placa`);
        await foto('completa');
        const ruins = await alvosPequenos(pagina);
        confere(ruins.length === 0 || !s23, `${aparelho.nome}: alvos de toque`, ruins.join(', '));
        // guardar, o mapa e o 3MF
        await pagina.fill('#nome-pedido', 'Festa da Helô');
        await pagina.locator('#nome-pedido').blur();
        await pagina.click('[data-bandeja="guardar"]');
        await pagina.waitForSelector('[data-pedido]');
        const [mapa] = await Promise.all([pagina.waitForEvent('download'), pagina.click('[data-bandeja="mapa"]')]);
        confere(/^Mapa_Pedido_Festa_da_Hel.*\.png$/.test(mapa.suggestedFilename()) && (await readFile(await mapa.path())).length > 20000, `${aparelho.nome}: mapa da bandeja em imagem`, mapa.suggestedFilename());
        await mapa.saveAs(join(RESULTADOS, `balcao-bandeja-mapa-${s23 ? 's23' : 'pc'}.png`));
        const baixando = pagina.waitForEvent('download');
        await pagina.locator('[data-acao="exportar"]:visible').click();
        const pergunta = pagina.locator('#dialogo-pergunta button', { hasText: 'Exportar assim mesmo' });
        if (await pergunta.waitFor({ timeout: 1500 }).then(() => true, () => false)) await pergunta.click();
        const lido = await ler3mf(new Uint8Array(await readFile(await (await baixando).path())), JSZip);
        confere(lido.placas.length === placas && lido.placas[0].nome === 'Bandeja 1' && lido.placas[1].nome === 'Bandeja 2' && lido.objetos.some((o) => /Heloísa/.test(o.nome)), `${aparelho.nome}: um 3MF com as bandejas nas placas, com o nome`, lido.placas.map((p) => `${p.nome}:${p.objetos.length}`).join());
        // o pedido guardado volta igual
        await pagina.click('[data-bandeja="limpar"]');
        await bandeja('!r && i.length === 1');
        await pagina.click('[data-pedido]');
        await bandeja('r && i.length === 2 && i[1].length === 4');
        await pagina.reload();
        await pagina.waitForFunction(() => document.documentElement.dataset.pronto === 'sim');
        await bandeja('r && i.length === 2 && i[1].length === 4');
        confere(true, `${aparelho.nome}: o pedido guardado e a página reaberta voltam iguais`);
        confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
        await contexto.close();
      }
    }

    // ---------------- Balcão: cores de cada nome (etapa 4.7d) ----------------
    if (rodar('balcão: cores dos nomes')) {
      for (const aparelho of [APARELHOS.pc4gb, APARELHOS.s23]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho, 'balcao.html');
        const pronto = (t) => pagina.waitForFunction((c) => { const e = window.__balcao; return !e.calculando && new Function('e', `return ${c}`)(e); }, t, { timeout: 30000 });
        await pronto('e.resultado');
        await pagina.click('label:has(input[name="quantos"][value="lote"])');
        await pagina.fill('#campo-lote', 'Ana\nJoão\nMaria\nPedro');
        await pronto('e.lote && e.lote.nomes.length === 4');
        const PLACAS = '#cada-nome .caixa-marcar';
        confere(await pagina.evaluate(() => window.__balcao.lote.placas) === 1 && await pagina.isHidden(PLACAS), `${aparelho.nome}: todos iguais, uma placa`);
        await pagina.click('[data-abrir-nome="joão"]');
        const bolinha = (n, k) => pagina.locator(`#form-chaveiro [data-cor-de="${n}|${k}"]`);
        await bolinha('joão', 'filBase').click();
        await bolinha('joão', 'filBase').click();
        await pronto('e.lote && e.lote.receita.coresNomes["joão"] && e.lote.receita.coresNomes["joão"].filBase === 2 && e.lote.placas === 2');
        const partes = await pagina.evaluate(() => window.__balcao.lote.malha.objetos.map((o) => o.partes[0].extrusora).join());
        confere(partes === '1,2,1,1' && /cores próprias/.test(await pagina.textContent('[data-visual-de="joão"] small')), `${aparelho.nome}: só o João na cor dele, noutra placa`, partes);
        for (const k of ['fonte', 'contorno', 'formato', 'furo']) await pagina.uncheck(`[data-varia="${k}"]`);
        await pagina.click('[data-variar-tudo]');
        await pronto('e.lote && Object.keys(e.lote.receita.coresNomes).length === 4 && e.lote.placas === 4');
        confere(await pagina.locator('#avisos-chaveiro li').count() === 0, `${aparelho.nome}: variar dá quatro combinações, sem cor sumindo`, await pagina.textContent('#avisos-chaveiro'));
        await pagina.locator('#cada-nome').scrollIntoViewIfNeeded();
        await pagina.screenshot({ path: join(RESULTADOS, `balcao-cores-nomes-${aparelho === APARELHOS.s23 ? 's23' : 'pc'}.png`) });
        const ruins = await alvosPequenos(pagina);
        confere(ruins.length === 0 || aparelho !== APARELHOS.s23, `${aparelho.nome}: alvos de toque`, ruins.join(', '));
        await pagina.click(PLACAS);
        await pronto('e.lote && !e.lote.receita.placasPorCor && e.lote.placas === 1');
        const cartao = await pagina.textContent('.cartao-aviso');
        confere(await pagina.isVisible('.cartao-aviso.vermelho[data-aviso="separar"]') && /vai demorar muito/.test(cartao) && /Demora: cerca de \d+ minutos/.test(cartao) && /Desperdício: cerca de \d+ g no lixo/.test(cartao) && /Por quê\?/.test(cartao) && /Como resolver:/.test(cartao), `${aparelho.nome}: junto numa placa, o aviso explica a demora e o desperdício`, cartao);
        // exportar no vermelho pergunta; "Separar em placas" resolve na hora
        await pagina.locator('[data-acao="exportar"]:visible').click();
        await pagina.waitForSelector('#dialogo-pergunta');
        confere(await pagina.locator('#dialogo-pergunta button').allTextContents().then((t) => t.join('|')) === 'Separar em placas|Exportar assim mesmo|Cancelar', `${aparelho.nome}: exportar pergunta antes`);
        await pagina.locator('#dialogo-pergunta button', { hasText: 'Cancelar' }).click();
        await pagina.click('[data-resolver="separar"]');
        await pronto('e.lote && e.lote.placas === 4 && e.lote.analise.nivel !== "vermelho"');
        confere(await pagina.isChecked('[data-placas-por-cor]'), `${aparelho.nome}: o botão "Separar em placas" resolve`);
        // a lista muda: cada nome continua com a cor dele; reabrir a página também
        await pagina.fill('#campo-lote', 'Bia\nAna\nJoão\nMaria\nPedro');
        await pronto('e.lote && e.lote.nomes.length === 5');
        confere(await pagina.evaluate(() => { const r = window.__balcao.lote.receita.coresNomes; return !r.bia && !!r.ana && !!r.pedro; }), `${aparelho.nome}: nome novo na lista não troca a cor dos outros`);
        await pagina.reload();
        await pronto('e.lote && Object.keys(e.lote.receita.coresNomes).length === 4');
        await pagina.click('[data-tirar-visuais]');
        await pronto('e.lote && !Object.keys(e.lote.receita.coresNomes).length');
        confere(true, `${aparelho.nome}: volta igual ao reabrir, e "Todos iguais" desfaz`);
        confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
        await contexto.close();
      }
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.s23, 'balcao.html#inicial');
      const feito = (c = 'true') => pagina.waitForFunction((t) => { const e = window.__planos && window.__planos.inicial; return e && !e.calculando && e.resultado && new Function('r', `return ${t}`)(e.resultado); }, c, { timeout: 60000 });
      await feito();
      await pagina.locator('#form-inicial label:has(input[name="quantos"][value="lote"])').tap();
      await pagina.fill('#form-inicial textarea[name="lista"]', 'Ana\nBia\nCaio\nDuda');
      await feito('r.quantos === 4');
      await pagina.locator('#form-inicial [data-variar-cores]').tap();
      await feito('r.placas === 4');
      confere(await pagina.locator('#form-inicial .linha-cores[data-nome-cor]').count() === 4, 'inicial: as cores de cada nome também, no celular');
      await pagina.locator('#form-inicial .cores-dos-nomes').scrollIntoViewIfNeeded();
      await pagina.screenshot({ path: join(RESULTADOS, 'plano-inicial-cores-s23.png') });
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();
    }

    // ---------------- Balcão: contornos e formatos da base (etapa 4.6c) ----------------
    if (rodar('balcão: modelos do chaveiro')) {
      for (const aparelho of [APARELHOS.pc4gb, APARELHOS.s23]) {
        const s23 = aparelho === APARELHOS.s23, { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho, 'balcao.html');
        const pronto = (t) => pagina.waitForFunction((c) => { const e = window.__balcao; return !e.calculando && new Function('e', `return ${c}`)(e); }, t, { timeout: 30000 });
        const partes = () => pagina.evaluate(() => window.__balcao.resultado.malha.objetos[0].partes.map((p) => `${p.nome}:${p.extrusora}`).join('|'));
        const foto = (n) => pagina.screenshot({ path: join(RESULTADOS, `balcao-modelo-${n}-${s23 ? 's23' : 'pc'}.png`) });
        await pronto('e.resultado');
        const alvo = await pagina.locator('.modelo').first().boundingBox();
        confere(await pagina.locator('.modelo svg path.corpo').count() === 4 && alvo.height >= 44 && await pagina.isHidden('#trocar-forma') && await pagina.isHidden('#linha-jeito-aro'), `${aparelho.nome}: 4 modelos prontos com desenho (${Math.round(alvo.height)} px)`);
        await pagina.fill('#campo-texto', 'Bia');
        const esperado = { etiqueta: 'Base:3|Letras:2|Enfeite:1', flores: 'Base:3|Letras:2|Enfeite:4|Borda:4', ondinhas: 'Base:4|Letras:2|Borda:2', moldura: 'Base:2|Letras:4|Borda:4' };
        for (const [id, lista] of Object.entries(esperado)) {
          await pagina.click(`[data-modelo="${id}"]`);
          await pronto(`e.modelo === "${id}" && e.resultado && e.resultado.receita.texto === "Bia" && e.resultado.receita.formato === "${{ etiqueta: 'orelha', flores: 'arredondado', ondinhas: 'ondinhas', moldura: 'retangulo' }[id]}"`);
          confere(await partes() === lista && await pagina.getAttribute(`[data-modelo="${id}"]`, 'aria-pressed') === 'true' && await pagina.isHidden('#avisos-chaveiro'), `${aparelho.nome}: modelo ${id} (${await partes()})`, await pagina.textContent('#avisos-chaveiro'));
          await foto(id);
        }
        // o coração vira outra forma, com um toque para chegar nela
        await pagina.click('[data-acao="trocar-forma"]');
        await pagina.waitForFunction(() => { const r = document.getElementById('formas-enfeite').getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight - 60; });
        await pagina.click('#formas-enfeite label:has(input[value="estrela"])');
        await pronto('e.resultado && e.resultado.receita.enfeite === "estrela"');
        await pagina.click('#slots-enfeite label:nth-child(3)');
        await pronto('e.resultado && e.resultado.receita.filEnfeite === 3');
        confere(await partes() === 'Base:2|Letras:4|Enfeite:3|Borda:4' && await pagina.evaluate(() => window.__balcao.resultado.furos.length) === 1, `${aparelho.nome}: a estrela no lugar do coração, com cor própria`);
        await foto('moldura-estrela');
        const [dl] = await Promise.all([pagina.waitForEvent('download', { timeout: 60000 }), pagina.evaluate(() => document.querySelector('[data-acao="exportar"]').click())]);
        const caminho = join(RESULTADOS, `modelo-${dl.suggestedFilename()}`);
        await dl.saveAs(caminho);
        const lido = await ler3mf(readFileSync(caminho), JSZip);
        confere(lido.objetos[0].partes.map((p) => p.nome).join('|') === 'Base|Letras|Enfeite|Borda' && arestasRuins(lido) === 0, `${aparelho.nome}: 3MF com a moldura, malha fechada`);
        // guardar e reabrir; e "Voltar ao padrão" solta o modelo
        await pagina.click('[data-acao="guardar"]');
        await pagina.waitForFunction(() => document.querySelectorAll('#lista-guardados li').length === 1);
        await pagina.evaluate(() => document.querySelector('[data-acao="padrao"]').click());
        await pronto('!e.modelo && e.resultado && !e.resultado.receita.aro && e.resultado.receita.texto === "Bia"');
        await pagina.locator('#lista-guardados .abrir-guardado').click();
        await pronto('e.resultado && e.resultado.receita.jeitoAro === "janela" && e.resultado.receita.enfeite === "estrela" && e.resultado.receita.larguraAro === 2.6');
        confere(/moldura com janela/.test(await pagina.textContent('#lista-guardados small')), `${aparelho.nome}: guardado com a moldura`);
        // lista de nomes no mesmo modelo
        await pagina.click('[data-modelo="flores"]');
        await pagina.click('label:has(input[name="quantos"][value="lote"])');
        await pagina.fill('#campo-lote', 'Ana\nJoão');
        await pronto('e.lote && e.lote.itens.length === 2 && e.lote.itens.every((i) => i.r.receita.posEnfeite === "lados" && i.r.furos.length === 4)');
        confere(true, `${aparelho.nome}: lista de nomes no modelo das flores`);
        // peça maior que a mesa avisa
        await pagina.click('label:has(input[name="quantos"][value="um"])');
        await pagina.fill('#campo-texto', 'Maria Eduarda');
        await pronto('e.resultado && !e.lote && e.resultado.receita.texto === "Maria Eduarda"');
        confere(/mesa da A1 tem 256 mm/.test(await pagina.textContent('#avisos-chaveiro')), `${aparelho.nome}: avisa quando passa da mesa`);
        // o atalho da Personalização abre direto no modelo
        await pagina.goto(`${base}index.html`);
        await pagina.goto(`${base}balcao.html#chaveiro:ondinhas`);
        await pagina.waitForFunction(() => window.__balcao);
        await pronto('e.resultado && e.modelo === "ondinhas" && e.produto === "chaveiro" && e.resultado.receita.formato === "ondinhas"');
        confere(await pagina.isVisible('#form-chaveiro'), `${aparelho.nome}: o atalho abre no modelo certo`);
        confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
        await contexto.close();
      }
    }

    if (rodar('balcão: contornos')) {
      for (const aparelho of [APARELHOS.pc4gb, APARELHOS.s23]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho, 'balcao.html');
        const pronto = (t) => pagina.waitForFunction((c) => { const e = window.__balcao; return !e.calculando && new Function('e', `return ${c}`)(e); }, t, { timeout: 30000 });
        const partes = () => pagina.evaluate(() => window.__balcao.resultado.malha.objetos[0].partes.map((p) => `${p.nome}:${p.extrusora}`).join('|'));
        await pronto('e.resultado');
        const icones = await pagina.locator('[data-contornos] svg path.corpo').count();
        const alvo = await pagina.locator('[data-contornos] .forma').first().boundingBox();
        confere(icones === 20 && alvo.height >= 44 && await pagina.isHidden('#cor-detalhe'), `${aparelho.nome}: 5 contornos e 15 formatos com desenho (${Math.round(alvo.height)} px)`, String(icones));
        const esperado = { fofo: 'Base:1|Letras:4', duplo: 'Base:1|Letras:4|Contorno do meio:3', sombra: 'Base:1|Letras:4|Sombra:3', costura: 'Base:1|Letras:4|Costura:3' };
        for (const [id, lista] of Object.entries(esperado)) {
          await pagina.click(`label:has(input[name="contorno"][value="${id}"])`);
          await pronto(`e.resultado && e.resultado.receita.contorno === "${id}"`);
          confere(await partes() === lista && await pagina.isVisible('#cor-detalhe') === /:3/.test(lista), `${aparelho.nome}: contorno ${id} (${await partes()})`);
        }
        for (const id of ['oval', 'circulo', 'osso', 'etiqueta', 'hexagono', 'faixa', 'nuvem', 'arredondado', 'orelha', 'ondinhas', 'placa']) {
          await pagina.click(`label:has(input[name="formato"][value="${id}"])`);
          await pronto(`e.resultado && e.resultado.receita.formato === "${id}"`);
        }
        await pagina.screenshot({ path: join(RESULTADOS, `balcao-contornos-${aparelho === APARELHOS.s23 ? 's23' : 'pc'}.png`) });
        // a cor do detalhe, com aviso quando some na base
        await pagina.click('#slots-detalhe label:nth-child(1)');
        await pronto('e.resultado && e.resultado.receita.filDetalhe === 1');
        confere(/Costura no mesmo filamento da base/.test(await pagina.textContent('#avisos-chaveiro')), `${aparelho.nome}: avisa quando a costura some na cor da base`);
        await pagina.click('#slots-detalhe label:nth-child(2)');
        await pronto('e.resultado && e.resultado.receita.filDetalhe === 2');
        const [dl] = await Promise.all([pagina.waitForEvent('download', { timeout: 60000 }), pagina.evaluate(() => document.querySelector('[data-acao="exportar"]').click())]);
        const caminho = join(RESULTADOS, `contornos-${dl.suggestedFilename()}`);
        await dl.saveAs(caminho);
        const lido = await ler3mf(readFileSync(caminho), JSZip);
        confere(lido.objetos[0].partes.map((p) => p.nome).join('|') === 'Base|Letras|Costura' && arestasRuins(lido) === 0, `${aparelho.nome}: 3MF com a costura como parte, malha fechada`);
        // guardar e reabrir
        await pagina.click('[data-acao="guardar"]');
        await pagina.waitForFunction(() => document.querySelectorAll('#lista-guardados li').length === 1);
        const item = await pagina.textContent('#lista-guardados small');
        await pagina.click('label:has(input[name="contorno"][value="liso"])');
        await pronto('e.resultado && e.resultado.receita.contorno === "liso"');
        await pagina.locator('#lista-guardados .abrir-guardado').click();
        await pronto('e.resultado && e.resultado.receita.contorno === "costura" && e.resultado.receita.formato === "placa"');
        confere(/placa/.test(item) && /contorno costura/.test(item), `${aparelho.nome}: guardado com o formato e o contorno`, item);
        // o nome de mesa não tem contorno
        await pagina.click('label:has(input[name="estilo"][value="mesa"])');
        await pronto('e.resultado && e.resultado.receita.estilo === "mesa"');
        confere(await pagina.isHidden('#secao-formato') && await pagina.isHidden('#cor-detalhe') && await partes() === 'Base:1|Letras:4', `${aparelho.nome}: nome de mesa continua sem contorno`);
        confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
        await contexto.close();
      }
      for (const id of ['topo', 'lapis']) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.s23, `balcao.html#${id}`);
        const feito = (c = 'true') => pagina.waitForFunction(([i, t]) => { const e = window.__planos && window.__planos[i]; return e && !e.calculando && e.resultado && new Function('e', `return ${t}`)(e); }, [id, c], { timeout: 60000 });
        await feito();
        const nomes = [];
        for (const j of ['fofo', 'duplo', 'sombra', 'costura']) {
          await pagina.locator(`#form-${id} label:has(input[name="contorno"][value="${j}"])`).tap();
          await feito(`e.resultado.receita.contorno === "${j}"`);
          nomes.push(await pagina.evaluate((i) => (window.__planos[i].resultado.malha.objetos[0].partes.find((p) => p.extrusora === 3) || { nome: '-' }).nome, id));
        }
        const medidas = await pagina.textContent('#medidas');
        confere(nomes.join() === '-,Contorno do meio,Sombra,Costura' && /^[\d,]+ × [\d,]+ × [\d,]+ mm · ≈/.test(medidas), `${id}: os quatro contornos no celular`, `${nomes.join()} ${medidas.slice(0, 80)}`);
        confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
        await contexto.close();
      }
    }

    // ---------------- Balcão: árvore de palavras (bloco 4.5) ----------------
    console.log('\n[árvore de palavras]');
    if (rodar('árvore')) {
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb, 'balcao.html');
      const esperarA = (cond = 'true', arg = null) => pagina.waitForFunction(([c, a]) => {
        const e = window.__arvore;
        return e && !e.calculando && e.resultado && new Function('r', 'a', `return ${c}`)(e.resultado, a);
      }, [cond, arg], { timeout: 60000 });
      const lerA = () => pagina.evaluate(() => {
        const e = window.__arvore, r = e.resultado;
        return { receita: r.receita, info: r.info, medidas: r.medidas, avisos: r.avisos, ms: e.ms, d: document.getElementById('caminho-arvore').getAttribute('d').length, rotulo: document.getElementById('medidas-arvore').textContent };
      });
      await pagina.click('label:has(input[name="produto"][value="arvore"])');
      await esperarA();
      let a = await lerA();
      confere(await pagina.isVisible('#previa-arvore') && await pagina.isHidden('#area-3d') && await pagina.isHidden('#form-chaveiro'), 'escolher "Árvore de palavras" troca o formulário e a prévia');
      confere(a.info.pecas === 1 && a.d > 1000 && /peça única/.test(a.rotulo), `a árvore aparece numa peça única (${a.rotulo}, ${Math.round(a.ms)} ms)`);
      confere(a.info.folhas > 60 && a.info.galhos > 200, `galhos e folhas (${a.info.galhos} galhos, ${a.info.folhas} folhas)`);
      const s0 = a.receita.semente, d0 = a.d;
      await pagina.click('[data-arvore="variacao"]');
      await esperarA('r.receita.semente === a', s0 + 1);
      a = await lerA();
      confere(a.d !== d0 && a.info.pecas === 1 && /Variação 2/.test(await pagina.textContent('#numero-variacao')), 'outra variação: outra árvore, também numa peça só');
      await pagina.click('label:has(input[name="densidade"][value="cheia"])');
      await esperarA('r.receita.densidade === "cheia"');
      const cheia = await lerA();
      await pagina.click('label:has(input[name="densidade"][value="leve"])');
      await esperarA('r.receita.densidade === "leve"');
      const leve = await lerA();
      confere(cheia.info.folhas > leve.info.folhas * 1.15, `folhagem cheia tem mais folhas que a leve (${cheia.info.folhas} e ${leve.info.folhas})`);
      // palavras (4.5b)
      confere(leve.info.palavras === 7 && leve.info.naoCouberam.length === 0 && /7 palavras/.test(leve.rotulo), `as 7 palavras do exemplo sentam nos galhos (${leve.rotulo})`);
      await pagina.click('label:has(input[name="modo"][value="familia"])');
      await esperarA('r.receita.modo === "familia"');
      a = await lerA();
      confere(/^Ana\nJoão/.test(await pagina.inputValue('#campo-palavras')) && a.info.palavras === 6 && a.info.pecas === 1, `"Família" troca o exemplo pelos nomes (${a.info.palavras} nomes)`);
      await pagina.fill('#campo-palavras', 'Yuri\nLYKE\nConceição');
      await esperarA('r.receita.palavras === a', 'Yuri\nLYKE\nConceição');
      a = await lerA();
      confere(a.info.palavras === 3 && a.info.pecas === 1 && a.avisos.length === 0, `nomes digitados entram na árvore (${a.rotulo})`);
      confere(await pagina.textContent('#fontes-arvore .fonte .amostra') === 'Yuri', 'as fontes mostram o primeiro nome');
      await pagina.click('#fontes-arvore label:has(input[value="titanone"])');
      await esperarA('r.receita.fonte === "titanone"');
      a = await lerA();
      confere(a.info.palavras === 3 && a.info.pecas === 1, 'trocar a fonte refaz as palavras');
      confere(await pagina.inputValue('#form-chaveiro input[name="texto"]') !== 'Yuri', 'o nome do chaveiro não muda com a árvore');
      await pagina.fill('#form-arvore input[name="largura"]', '150');
      await esperarA('r.receita.largura === 150');
      a = await lerA();
      confere(Math.abs(a.medidas.largura - 150) < 15, `largura de 150 mm (${a.medidas.largura.toFixed(1)} mm)`);
      await pagina.screenshot({ path: join(RESULTADOS, 'arvore-pc.png') });
      // reabrir: volta na árvore, na mesma variação
      await pagina.waitForTimeout(500);
      await pagina.reload();
      await pagina.waitForFunction(() => document.documentElement.dataset.pronto === 'sim');
      await esperarA();
      const b = await lerA();
      confere(b.receita.semente === a.receita.semente && b.receita.largura === 150 && b.receita.fonte === 'titanone' && b.d === a.d && await pagina.inputValue('#campo-palavras') === 'Yuri\nLYKE\nConceição' && await pagina.isVisible('#form-arvore'), 'reabrir o Balcão volta na mesma árvore, com as mesmas palavras');
      // o chaveiro continua lá
      await pagina.click('label:has(input[name="produto"][value="chaveiro"])');
      await pagina.waitForFunction(() => window.__balcao.resultado && !window.__balcao.calculando);
      confere(await pagina.isVisible('#area-3d') && await pagina.isHidden('#form-arvore'), 'voltar para o chaveiro');
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();

      const cel = await abrirApp(navegador, base, APARELHOS.s23, 'balcao.html#arvore');
      await cel.pagina.waitForFunction(() => window.__arvore && window.__arvore.resultado && !window.__arvore.calculando, null, { timeout: 60000 });
      const larg = await cel.pagina.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
      confere(larg[0] <= larg[1], 'S23 Ultra: sem rolar para o lado', JSON.stringify(larg));
      confere(await visivelNaTela(cel.pagina, '#previa-arvore'), 'S23 Ultra: a árvore aparece em cima');
      await cel.pagina.locator('#form-arvore details.finos summary').tap();
      const pequenos = [];
      for (const sel of ['.seletor-produto', '#form-arvore .segmentos >> nth=0', '#campo-palavras', '#fontes-arvore', '#form-arvore .linha-variacao', '#form-arvore details.finos']) {
        await cel.pagina.locator(sel).scrollIntoViewIfNeeded();
        pequenos.push(...await alvosPequenos(cel.pagina));
      }
      confere(pequenos.length === 0, 'S23 Ultra: alvos de toque com 44 px ou mais', [...new Set(pequenos)].join(', '));
      await cel.pagina.locator('[data-arvore="variacao"]').tap();
      await cel.pagina.waitForFunction(() => window.__arvore.resultado && window.__arvore.resultado.receita.semente === 2 && !window.__arvore.calculando, null, { timeout: 60000 });
      await cel.pagina.screenshot({ path: join(RESULTADOS, 'arvore-s23.png') });
      confere(cel.erros.length === 0, 'sem erros no console (S23)', cel.erros.join(' | '));
      await cel.contexto.close();
    }

    // ---------------- PC de 4 GB ----------------
    console.log('\n[PC de 4 GB]');
    if (rodar('PC de 4 GB')) {
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      confere(await pagina.textContent('#versao') === VERSAO, `mostra a versão ${VERSAO}`);
      confere(await pagina.isDisabled('.topo .botao-exportar'), 'Exportar 3MF desligado sem modelo');
      let e = await estado(pagina);
      confere(e.modoLeve === true && e.limiteTela === 300000, 'modo leve liga sozinho com 4 GB', JSON.stringify(e));
      confere(await pagina.textContent('#chip-modo-leve') === 'Modo leve', 'chip "Modo leve" à vista');
      confere(await visivelNaTela(pagina, '#abas') && await visivelNaTela(pagina, '#fita') && await visivelNaTela(pagina, '#painel-ferramentas') && await visivelNaTela(pagina, '#trilho'), 'abas em cima, painel à direita');
      confere(/MB/.test(await pagina.textContent('#medidor .texto')), 'medidor de memória mostra MB');

      await abrirModelo(pagina, arq.esferaStl);
      e = await estado(pagina);
      confere(e.triangulos === triEsfera, `STL binário abre (${e.triangulos} triângulos)`);
      confere(await pixelsDaPeca(pagina) > 20, 'a peça aparece na tela');
      confere((await pagina.textContent('#info-medidas')).includes('40 × 40 × 40'), 'medidas 40 × 40 × 40 mm', await pagina.textContent('#info-medidas'));

      await abrirModelo(pagina, arq.bambu);
      e = await estado(pagina);
      confere(e.objetos.length === 2 && e.objetos[0] === 'Boneco & olho', '3MF do Bambu abre com os objetos', JSON.stringify(e.objetos));
      confere(e.avisos.length === 0 && e.pintura && e.pintura.pintados === 6, 'pintura do Bambu lida, sem aviso', JSON.stringify(e.avisos));

      // ---- pintura do Bambu (etapa 1.3) ----
      await abrirModelo(pagina, arq.conferencia);
      e = await estado(pagina);
      const AZUL = '#1B2A6B', BEGE = '#D9C49A', BRANCO = '#FFFFFF', PRETO = '#1A1A1A';
      confere(e.pintura && e.pintura.subdivididos === 8 && e.pedacosNaTela > 500, `cubo de conferência: pintura fina na tela (${e.pedacosNaTela} pedaços)`);
      let coresP = await coresNaTela(pagina);
      confere([AZUL, BEGE, BRANCO].every((c) => coresP.includes(c)), `pintura aparece nas cores dos filamentos (${coresP.join(' ')})`);
      confere(await pagina.locator('#lista-cores-pintura li').count() === 2, 'painel lista as 2 cores da pintura com a área');
      confere(await pagina.locator('[data-apagar-pintura]').count() === 2, 'cada cubo pintado tem "Apagar pintura"');
      await pagina.evaluate(() => window.__fatiador.visualizador.enquadrar('cima'));
      await pagina.screenshot({ path: join(RESULTADOS, 'pintura-cima.png') });
      await pagina.evaluate(() => window.__fatiador.visualizador.enquadrar('frente'));
      await pagina.screenshot({ path: join(RESULTADOS, 'pintura-frente.png') });
      await pagina.uncheck('#mostrar-pintura');
      coresP = await coresNaTela(pagina);
      confere(!coresP.includes(AZUL) && !coresP.includes(BEGE) && coresP.includes(BRANCO), '"Mostrar pintura" desligado: só a cor das peças', coresP.join(' '));
      await pagina.keyboard.press('p');
      coresP = await coresNaTela(pagina);
      confere(coresP.includes(AZUL) && await pagina.isChecked('#mostrar-pintura'), 'tecla P mostra a pintura de novo');
      await pagina.selectOption('#pintura-de', '3');
      await pagina.selectOption('#pintura-para', '1');
      await pagina.selectOption('#pintura-onde', '');
      await pagina.click('#pintura-trocar');
      coresP = await coresNaTela(pagina);
      e = await estado(pagina);
      confere(coresP.includes(PRETO) && !coresP.includes(BEGE) && e.pintura.estados.join() === '1,2', 'trocar a cor bege pela preta no modelo todo', coresP.join(' '));
      await pagina.click('[data-apagar-pintura="0"]');
      await pagina.waitForSelector('#dialogo-confirmar[open]');
      await pagina.click('#confirmar-sim');
      e = await estado(pagina);
      confere(!e.pintura.partes[0].pintada && e.pintura.partes[1].pintada, 'apagar a pintura do primeiro cubo (com confirmação)');
      const baixadoP = await exportar(pagina, () => pagina.click('.topo .botao-exportar'));
      const voltaP = await ler3mf(baixadoP.buffer, JSZip);
      {
        const c = voltaP.pinturaCor;
        const p0 = voltaP.objetos[0].partes[0], p1 = voltaP.objetos[1].partes[0];
        const usados = (p) => c.inicio[p.primeiroTriangulo + p.numTriangulos] - c.inicio[p.primeiroTriangulo];
        const xml = await (await JSZip.loadAsync(baixadoP.buffer)).file('3D/3dmodel.model').async('string');
        confere(usados(p0) === 0 && usados(p1) > 0 && xml.includes('paint_color="085"') && xml.includes('paint_color="400A"') && !xml.includes('paint_color="0C00A"'),
          'exportado: primeiro cubo sem pintura, segundo com o canto trocado para o filamento 1');
      }
      await conferirXml(pagina, baixadoP.buffer, 'cubo de conferência exportado');

      // ---- 3MF ida e volta (etapa 1.2) ----
      await abrirModelo(pagina, arq.projeto);
      e = await estado(pagina);
      confere(e.objetos.length === 4, `projeto do Bambu abre com 4 objetos (${e.objetos.join(', ')})`);
      confere(await pagina.locator('#lista-filamentos li').count() === 4, 'painel mostra os 4 filamentos');
      confere(await pagina.locator('#conteudo-modelo .placa').count() === 2, 'painel mostra as 2 placas');
      confere((await pagina.textContent('#conteudo-modelo')).includes('modificador'), 'parte modificadora aparece na lista');
      // a pintura do projeto também usa essas cores: desligada aqui para olhar só as partes
      await pagina.uncheck('#mostrar-pintura');
      let cores = await coresNaTela(pagina);
      confere(['#1A1A1A', '#1B2A6B', '#D9C49A'].every((c) => cores.includes(c)) && !cores.includes('#FFFFFF'), `cada parte na cor do filamento; a que não imprime fica apagada (${cores.join(' ')})`);
      await pagina.selectOption('.seletor-filamento[data-objeto="0"][data-parte="1"]', '4');
      const trocou = await pagina.evaluate(() => window.__fatiador.estado.malha.objetos[0].partes[1].extrusora);
      cores = await coresNaTela(pagina);
      confere(trocou === 4 && !cores.includes('#D9C49A'), 'trocar o filamento do olho muda a cor na tela', cores.join(' '));
      await pagina.check('#mostrar-pintura');
      confere(!(await pagina.isDisabled('.topo .botao-exportar')), 'Exportar 3MF ligado com modelo');
      let baixado = await exportar(pagina, () => pagina.click('.topo .botao-exportar'));
      confere(baixado.nome === 'projeto-bambu_fatiador.3mf', `botão Exportar baixa "${baixado.nome}"`);
      let volta = await ler3mf(baixado.buffer, JSZip);
      confere(volta.objetos.length === 4 && volta.objetos[0].partes.length === 3 && volta.placas.length === 2, 'arquivo exportado tem os mesmos objetos, partes e placas');
      confere(volta.objetos[0].partes[1].extrusora === 4, 'filamento trocado foi para o arquivo');
      confere(volta.trianguloPintados === 19, `pintura foi junto (${volta.trianguloPintados} triângulos)`);
      await conferirXml(pagina, baixado.buffer, 'projeto exportado');
      e = await estado(pagina);
      const naTela = await pagina.evaluate(() => {
        const v = window.__fatiador.visualizador;
        return { pos: v.peca.geometry.attributes.position.array.length, tri: v.trianguloNaTela, cores: v.coresNaTela().length };
      });
      confere(e.objetos.length === 4 && naTela.pos > 0 && naTela.tri === e.naTela + e.pedacosNaTela && naTela.cores >= 3, 'depois de exportar o modelo continua aberto na tela', JSON.stringify(naTela));

      // STL pelo atalho Ctrl+E: ganha miniatura e vai para o centro da placa
      await abrirModelo(pagina, arq.cubosObj);
      e = await estado(pagina);
      confere(e.triangulos === 24 && e.objetos.length === 2, 'OBJ abre com 2 objetos');
      baixado = await exportar(pagina, () => pagina.keyboard.press('Control+e'));
      volta = await ler3mf(baixado.buffer, JSZip);
      const zipObj = await conferirXml(pagina, baixado.buffer, 'OBJ exportado');
      const png = await zipObj.file('Metadata/plate_1.png')?.async('uint8array');
      confere(png && png[0] === 0x89 && png[1] === 0x50 && png.length > 2000, `Ctrl+E exporta, com miniatura da peça (${png ? png.length : 0} bytes)`);
      confere(volta.objetos.map((o) => o.nome).join() === 'Cubo grande,Cubo pequeno', 'objetos do OBJ viram objetos no 3MF');
      const cx = volta.posicoes.reduce((a, v, i) => (i % 3 === 0 ? a + v : a), 0) / (volta.posicoes.length / 3);
      confere(cx > 100 && cx < 160, `peças no meio da placa da A1 (x médio ${cx.toFixed(1)} mm)`);

      await abrirModelo(pagina, arq.cuboTexto);
      e = await estado(pagina);
      confere(e.triangulos === 12, 'STL em texto abre');

      // modelo pesado no modo leve
      const ms = await abrirModelo(pagina, arq.pesado);
      e = await estado(pagina);
      confere(e.triangulos === 998000, `modelo de 1 milhão abre em ${(ms / 1000).toFixed(1)} s`);
      confere(e.temTela && e.naTela <= 300000 * 1.15, `malha leve na tela: ${e.naTela} triângulos`);
      confere(await pixelsDaPeca(pagina) > 20, 'a peça pesada aparece');
      console.log(`      memória do app depois de abrir: ${e.totalMB.toFixed(0)} MB (JS ${e.heapMB ? e.heapMB.toFixed(0) : '?'} MB + malhas)`);
      confere(e.totalMB < 250, 'memória dentro do previsto para o modo leve (< 250 MB)');
      const medidor = await pagina.evaluate(() => parseFloat(document.querySelector('#medidor .texto').textContent));
      confere(medidor >= e.totalMB * 0.8, `medidor conta a malha (${medidor} MB)`);
      await pagina.screenshot({ path: join(RESULTADOS, 'pc-4gb.png') });

      // desligar o modo leve: a tela passa a usar a malha completa
      await pagina.click('[data-modo-leve="desligado"]');
      await pagina.waitForFunction(() => !window.__fatiador.estado.ocupado);
      e = await estado(pagina);
      confere(!e.modoLeve && !e.temTela && e.triangulos === 998000, 'modo leve desligado: tela com a malha completa');
      // religar: a malha vai ao worker e volta (transferida) com a malha leve nova
      await pagina.click('[data-modo-leve="ligado"]');
      await pagina.waitForFunction(() => !window.__fatiador.estado.ocupado && window.__fatiador.estado.malha);
      e = await estado(pagina);
      confere(e.modoLeve && e.temTela && e.naTela <= 345000 && e.triangulos === 998000, 'modo leve religado: malha leve refeita, completa preservada', JSON.stringify(e));

      // preferência salva pela camada de armazenamento
      await pagina.click('[data-modo-leve="desligado"]');
      await pagina.waitForFunction(() => !window.__fatiador.estado.ocupado && !window.__fatiador.estado.perfil.modoLeve);
      await pagina.waitForTimeout(300);
      await pagina.reload();
      await pagina.waitForFunction(() => document.documentElement.dataset.pronto === 'sim');
      e = await estado(pagina);
      confere(!e.modoLeve && await pagina.textContent('#chip-modo-leve') === 'Completo', 'preferência do modo leve fica salva depois de recarregar');
      await pagina.click('[data-modo-leve="auto"]');
      await pagina.waitForFunction(() => !window.__fatiador.estado.ocupado);

      // modelo grande demais: sugere simplificar
      await pagina.evaluate(() => { window.__fatiador.estado.perfil.orcamentoMB = 40; });
      await abrirModelo(pagina, arq.pesado, { esperarDialogo: true });
      await pagina.waitForSelector('#dialogo-grande[open]');
      confere(true, 'modelo grande abre o aviso "simplificar ao abrir"');
      await pagina.click('#dlg-simplificar');
      await esperarCarregar(pagina);
      e = await estado(pagina);
      confere(e.original === 998000 && e.triangulos <= 600000 * 1.15, `simplificado ao abrir: ${e.triangulos} triângulos`);

      // segurar o clique abre o menu
      const caixa = await pagina.locator('#area-3d').boundingBox();
      await pagina.mouse.move(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2);
      await pagina.mouse.down();
      await pagina.waitForTimeout(750);
      await pagina.mouse.up();
      confere(await visivelNaTela(pagina, '#menu-contexto'), 'segurar abre o menu');
      confere(await pagina.getByRole('menuitem', { name: 'Exportar 3MF' }).count() === 1, 'menu tem "Exportar 3MF"');
      await pagina.getByRole('menuitem', { name: 'Vista de cima' }).click();
      await pagina.waitForTimeout(50);
      await esperarCamera(pagina);
      const cima = await camera(pagina);
      confere(!(await visivelNaTela(pagina, '#menu-contexto')) && (cima.p[2] - cima.t[2]) / cima.d > 0.99, 'menu "Vista de cima" funciona');

      // arquivo errado
      await pagina.setInputFiles('#entrada-arquivo', { name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from('x') });
      await pagina.waitForSelector('.aviso-rapido.erro');
      confere(true, 'arquivo que não é modelo mostra erro claro');

      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();
    }

    // ---------------- histórico e projetos (etapa 1.4) ----------------
    console.log('\n[histórico e projetos]');
    if (rodar('histórico e projetos (etapa 1.4)')) {
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await abrirModelo(pagina, arq.conferencia);
      const original = await assinaturaPintura(pagina);
      confere(await pagina.locator('#lista-historico .passo').count() === 1, 'histórico começa com "Modelo aberto"');
      confere(await pagina.isDisabled('.topo [data-acao="desfazer"]'), 'Desfazer desligado sem passos');
      await pagina.selectOption('#pintura-de', '3');
      await pagina.selectOption('#pintura-para', '1');
      await pagina.selectOption('#pintura-onde', '');
      await pagina.click('#pintura-trocar');
      let e = await estado(pagina);
      confere(e.pintura.estados.join() === '1,2' && await pagina.locator('#lista-historico .passo').count() === 2, 'troca de cor vira um passo do histórico');
      await pagina.selectOption('.seletor-filamento[data-objeto="0"][data-parte="0"]', '3');
      confere(await pagina.locator('#lista-historico .passo').count() === 3, 'troca de filamento vira outro passo');
      await pagina.keyboard.press('Control+z');
      await esperarLivre(pagina);
      confere(await pagina.evaluate(() => window.__fatiador.estado.malha.objetos[0].partes[0].extrusora) !== 3, 'Ctrl+Z desfaz o filamento');
      const t0 = Date.now();
      await pagina.click('.topo [data-acao="desfazer"]');
      await esperarLivre(pagina);
      const msDesfazer = Date.now() - t0;
      e = await estado(pagina);
      let cores = await coresNaTela(pagina);
      confere(e.pintura.estados.join() === '2,3' && cores.includes('#D9C49A') && await assinaturaPintura(pagina) === original,
        `botão Desfazer volta a pintura igual letra por letra e a cor na tela (${msDesfazer} ms)`);
      confere(await pagina.locator('#lista-historico .passo.futuro').count() === 2, 'passos desfeitos ficam riscados (para refazer)');
      await pagina.keyboard.press('Control+y');
      await esperarLivre(pagina);
      e = await estado(pagina);
      confere(e.pintura.estados.join() === '1,2', 'Ctrl+Y refaz');
      // editar o passo 1: a cor 3 vai para o filamento 2 em vez do 1
      await pagina.click('[data-editar-passo="0"]');
      await pagina.selectOption('.editor-passo [data-campo="para"]', '2');
      await pagina.click('[data-aplicar-edicao]');
      await esperarLivre(pagina);
      e = await estado(pagina);
      confere(e.pintura.estados.join() === '2' && /→ 2/.test(await pagina.textContent('#lista-historico')), 'editar um passo antigo refaz o modelo com a receita nova');
      // tocar no "Modelo aberto" volta ao começo; tocar no último vai até o fim
      await pagina.click('[data-ir="0"]');
      await esperarLivre(pagina);
      confere(await assinaturaPintura(pagina) === original, 'tocar em "Modelo aberto" volta ao original');
      await pagina.click('[data-ir="2"]');
      await esperarLivre(pagina);
      e = await estado(pagina);
      confere(e.pintura.estados.join() === '2' && await pagina.evaluate(() => window.__fatiador.estado.malha.objetos[0].partes[0].extrusora) === 3, 'tocar no último passo refaz tudo');
      await pagina.screenshot({ path: join(RESULTADOS, 'historico.png') });
      const exportado = await exportar(pagina, () => pagina.click('.topo .botao-exportar'));
      const volta = await ler3mf(exportado.buffer, JSZip);
      confere(volta.objetos[0].partes[0].extrusora === 3 && !volta.pinturaCor.codigos.includes(3 << 2), 'o 3MF exportado sai com os passos do histórico');
      // salvar projeto com nome
      await pagina.keyboard.press('Control+s');
      await pagina.waitForSelector('#dialogo-nome[open]');
      await pagina.fill('#nome-valor', 'Conferência de pintura');
      await pagina.press('#nome-valor', 'Enter');
      await pagina.waitForFunction(() => window.__fatiador.estado.projeto.id, null, { timeout: 10000 });
      await pagina.waitForFunction(() => document.getElementById('info-historico').textContent.includes('Conferência de pintura'), null, { timeout: 5000 }).catch(() => {});
      confere((await pagina.textContent('#info-historico')).includes('Conferência de pintura'), 'Ctrl+S salva o projeto com nome');
      // recarregar: oferece continuar de onde parou
      await pagina.reload();
      await pagina.waitForSelector('#dialogo-confirmar[open]', { timeout: 30000 });
      confere(/Continuar de onde parou/.test(await pagina.textContent('#confirmar-titulo')), 'ao reabrir o app pergunta "Continuar de onde parou?"');
      await pagina.click('#confirmar-sim');
      await esperarCarregar(pagina);
      e = await estado(pagina);
      confere(e.pintura && e.pintura.estados.join() === '2' && await pagina.locator('#lista-historico .passo').count() === 3
        && await pagina.evaluate(() => window.__fatiador.estado.projeto.id !== null), 'continuou com os mesmos passos e o mesmo projeto');
      await pagina.keyboard.press('Control+z');
      await esperarLivre(pagina);
      await pagina.keyboard.press('Control+z');
      await esperarLivre(pagina);
      confere(await assinaturaPintura(pagina) === original, 'depois de recarregar ainda dá para desfazer até o original');
      await pagina.keyboard.press('Control+y');
      await esperarLivre(pagina);
      await pagina.keyboard.press('Control+y');
      await esperarLivre(pagina);
      // lista de projetos e .lyke
      await pagina.click('#menu-arquivo [data-acao="projetos"]');
      await pagina.waitForSelector('#dialogo-projetos[open]');
      confere(await pagina.locator('.lista-projetos li').count() === 1, 'Projetos salvos lista o projeto');
      const [dl] = await Promise.all([pagina.waitForEvent('download'), pagina.click('[data-baixar-projeto]')]);
      const caminhoLyke = join(RESULTADOS, dl.suggestedFilename());
      await dl.saveAs(caminhoLyke);
      confere(/\.lyke$/.test(dl.suggestedFilename()), `baixa o projeto como ${dl.suggestedFilename()}`);
      await pagina.click('#projetos-fechar');
      // abrir outro modelo com passos não salvos: o trabalho fica guardado como "não salvo"
      await abrirModelo(pagina, arq.bambu);
      await pagina.selectOption('.seletor-filamento[data-objeto="0"][data-parte="0"]', '2');
      await pagina.waitForTimeout(900);
      await abrirModelo(pagina, arq.esferaStl);
      await pagina.click('#menu-arquivo [data-acao="projetos"]');
      await pagina.waitForSelector('#dialogo-projetos[open]');
      confere(await pagina.locator('.lista-projetos li').count() === 2 && (await pagina.textContent('#lista-projetos')).includes('não salvo'), 'trabalho sem nome não se perde ao abrir outro modelo');
      await pagina.click('[data-abrir-projeto]:first-of-type');
      // (espera o modelo do projeto: a esfera ainda está aberta enquanto o projeto é lido)
      await esperarCarregar(pagina, 'boneco-bambu.3mf');
      e = await estado(pagina);
      confere(e.objetos.length === 2 && await pagina.evaluate(() => window.__fatiador.estado.malha.objetos[0].partes[0].extrusora) === 2, 'abrir um projeto da lista volta com os passos', JSON.stringify(e.objetos));
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();

      // o .lyke no celular (outro aparelho, outro navegador)
      const cel = await abrirApp(navegador, base, APARELHOS.s23);
      await cel.pagina.setInputFiles('#entrada-arquivo', caminhoLyke);
      await esperarCarregar(cel.pagina);
      e = await estado(cel.pagina);
      confere(e.pintura && e.pintura.estados.join() === '2' && await cel.pagina.evaluate(() => window.__fatiador.estado.historico.passos.length) === 2, 'o .lyke abre no S23 com os mesmos passos');
      await cel.pagina.locator('.topo [data-acao="desfazer"]').tap();
      await esperarLivre(cel.pagina);
      await cel.pagina.locator('.topo [data-acao="desfazer"]').tap();
      await esperarLivre(cel.pagina);
      confere(await assinaturaPintura(cel.pagina) === original, 'no celular, Desfazer da barra de baixo volta ao original');
      await cel.pagina.screenshot({ path: join(RESULTADOS, 'historico-celular.png') });
      confere(cel.erros.length === 0, 'sem erros no console', cel.erros.join(' | '));
      await cel.contexto.close();
    }

    // ---------------- não perder trabalho (etapa 1.14a) ----------------
    console.log('\n[não perder trabalho]');
    // um worker de mentira que falha nas tarefas pedidas (window.__falhar = { abrir: 2 } falha duas vezes)
    const workerQueFalha = () => {
      const Original = window.Worker;
      window.Worker = class extends Original {
        postMessage(m, t) {
          const f = window.__falhar;
          if (f && m && f[m.tipo] > 0) {
            f[m.tipo]--;
            super.postMessage({ id: -1, tipo: 'nada', dados: {} }, t || []); // a malha emprestada vai junto e não volta
            setTimeout(() => this.onerror && this.onerror({ message: 'faltou memória (teste)' }), 20);
            return;
          }
          super.postMessage(m, t || []);
        }
      };
    };
    const tresCubos = (arquivo) => gravarModeloDeTeste(juntarObjetos(['A', 'B', 'C'].map((nome, i) => ({ geo: cuboGrade(20, 3, [40 * i, 0, 0]), nome }))), arquivo);
    const pecasAgora = (pg) => pg.evaluate(() => {
      const e = window.__fatiador.estado, m = e.malha;
      return { nomes: m ? m.objetos.map((o) => o.nome) : null, ocultas: [...e.ocultos].map((io) => m.objetos[io].nome), escolhidas: e.pecas.escolhidas.map((io) => m.objetos[io].nome), posicao: e.historico.posicao, passos: e.historico.passos.length, modelo: m && m.nome };
    });
    const avisosAgora = (pg) => pg.evaluate(() => [...document.querySelectorAll('.aviso-rapido')].map((x) => x.textContent).join(' | '));
    const limparAvisos = (pg) => pg.evaluate(() => document.querySelectorAll('.aviso-rapido').forEach((x) => x.remove()));
    if (rodar('não perder: abas')) {
      const { contexto, pagina: A, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await abrirModelo(A, await tresCubos('perder_tres.3mf'));
      for (const io of [2, 1]) await A.evaluate(async (i) => { window.__fatiador.pecas.escolher([i]); await window.__fatiador.pecas.excluir(); }, io);
      await esperarLivre(A);
      await A.waitForTimeout(1000); // salvamento automático
      confere(await A.evaluate(async () => { const a = await import('./js/base/armazenamento.js'); return (await a.listar('pontos-restauracao')).length; }) === 2, 'aba A: dois pontos de restauração');
      // segunda aba: outro trabalho
      const B = await contexto.newPage();
      const errosB = [];
      B.on('pageerror', (e) => errosB.push(String(e)));
      await B.goto(base + 'oficina.html');
      await B.waitForFunction(() => document.documentElement.dataset.pronto === 'sim');
      await B.waitForTimeout(500);
      confere(await B.locator('#dialogo-confirmar[open]').count() === 0, 'a segunda aba não oferece o trabalho que está aberto na primeira');
      await abrirModelo(B, arq.esferaStl);
      await B.selectOption('.seletor-filamento[data-objeto="0"][data-parte="0"]', '3');
      await B.waitForTimeout(1000);
      const guardado = await A.evaluate(async () => {
        const a = await import('./js/base/armazenamento.js');
        return { pontos: (await a.listar('pontos-restauracao')).length, original: !!(await a.ler('arquivos', window.__fatiador.estado.projeto.base.chaveArquivo, null)), rascunhos: (await a.listar('projetos')).filter((k) => k.startsWith('__rascunho:')).length };
      });
      confere(guardado.pontos === 2 && guardado.original && guardado.rascunhos === 2, 'abrir outro modelo na segunda aba não mexe nos pontos, no original nem no rascunho da primeira', JSON.stringify(guardado));
      await A.keyboard.press('Control+z');
      await esperarLivre(A);
      confere((await pecasAgora(A)).nomes.join() === 'A,B', 'desfazer na primeira aba funciona com a segunda aberta');
      // ponto de restauração que sumiu: refaz pelo original, sem reclamar
      await A.evaluate(async () => { const a = await import('./js/base/armazenamento.js'); for (const k of await a.listar('pontos-restauracao')) await a.apagar('pontos-restauracao', k); });
      await A.keyboard.press('Control+y');
      await esperarLivre(A);
      confere((await pecasAgora(A)).nomes.join() === 'A', 'sem os pontos de restauração, refaz pelo original', await avisosAgora(A));
      // as duas recarregam: cada uma oferece o próprio trabalho
      await A.waitForTimeout(1000);
      for (const [pg, nome, texto] of [[A, 'primeira', /perder_tres/], [B, 'segunda', /1 passo\)?,/]]) {
        await pg.reload();
        await pg.waitForSelector('#dialogo-confirmar[open]', { timeout: 30000 });
        const t = await pg.textContent('#dialogo-confirmar');
        confere(texto.test(t), `ao recarregar, a ${nome} aba oferece o trabalho dela`, t);
        await pg.click('#confirmar-sim');
        await esperarLivre(pg);
      }
      confere((await pecasAgora(A)).nomes.join() === 'A' && (await pecasAgora(B)).passos === 1, 'e cada uma continua de onde parou');
      // o mesmo projeto nas duas: avisa
      const id = await A.evaluate(async () => { const m = await import('./js/oficina/secoes/projetos.js'); await m.salvarProjetoAgora({ silencioso: true }); return window.__fatiador.estado.projeto.id; });
      await B.evaluate(async (i) => { const m = await import('./js/oficina/secoes/projetos.js'); await m.abrirProjetoSalvo(i); }, id);
      confere(/também está aberto em outra aba/.test(await avisosAgora(B)), 'o mesmo projeto aberto em duas abas: avisa', await avisosAgora(B));
      // a primeira fecha: o trabalho dela aparece na tela inicial
      await B.close();
      await A.evaluate(() => window.__fatiador.salvarAgora());
      await A.close();
      const C = await contexto.newPage();
      await C.goto(base);
      await C.waitForFunction(() => document.documentElement.dataset.pronto === 'sim');
      confere(await C.isVisible('#continuar') && /perder_tres/.test(await C.textContent('#continuar-texto')), 'fechadas as abas, a tela inicial oferece continuar');
      confere(erros.length === 0 && errosB.length === 0, 'sem erros no console', [...erros, ...errosB].join(' | '));
      await contexto.close();
    }
    if (rodar('não perder: arquivo ruim')) {
      const ruim = join(RESULTADOS, 'perder_ruim.stl');
      await writeFile(ruim, 'isto não é um STL');
      for (const aparelho of [APARELHOS.pc4gb, APARELHOS.s23]) {
        const contexto = await navegador.newContext({ ...aparelho.contexto, serviceWorkers: 'block' });
        await contexto.route('https://cdn.jsdelivr.net/**', rotaCdn);
        await contexto.addInitScript(scriptAparelho(aparelho.sim));
        await contexto.addInitScript(workerQueFalha);
        await contexto.addInitScript(() => { window.__pediuParaManter = 0; navigator.storage.persisted = async () => false; navigator.storage.persist = async () => { window.__pediuParaManter++; return true; }; });
        const pagina = await contexto.newPage();
        await pagina.goto(base + 'oficina.html');
        await pagina.waitForFunction(() => document.documentElement.dataset.pronto === 'sim');
        // sem nada aberto: só o erro
        await pagina.setInputFiles('#entrada-arquivo', ruim);
        await pagina.waitForSelector('.aviso-rapido.erro');
        confere(/Não consegui abrir "perder_ruim\.stl"/.test(await avisosAgora(pagina)) && !/continua aberto/.test(await avisosAgora(pagina)), `${aparelho.nome}: arquivo ruim sem nada aberto só avisa`);
        await limparAvisos(pagina);
        await abrirModelo(pagina, await tresCubos('perder_volta.3mf'));
        await pagina.waitForTimeout(400);
        confere(await pagina.evaluate(() => window.__pediuParaManter) === 1, `${aparelho.nome}: pede ao navegador para não apagar os projetos`);
        await pagina.evaluate(async () => { window.__fatiador.pecas.escolher([1]); await window.__fatiador.pecas.excluir(); window.__fatiador.pecas.escolher([0]); window.__fatiador.pecas.ocultar(1); });
        const vista = () => pagina.evaluate(() => JSON.stringify(window.__fatiador.visualizador.vista(), (k, v) => (typeof v === 'number' ? +v.toFixed(4) : v)));
        const projetosSalvos = () => pagina.evaluate(async () => (await (await import('./js/base/projetos.js')).listarProjetos()).length);
        const antes = { pecas: JSON.stringify(await pecasAgora(pagina)), vista: await vista(), passos: await pagina.textContent('#lista-historico') };
        await limparAvisos(pagina);
        await pagina.setInputFiles('#entrada-arquivo', ruim);
        await pagina.waitForSelector('.aviso-rapido.erro');
        await esperarLivre(pagina);
        const texto = await avisosAgora(pagina);
        confere(JSON.stringify(await pecasAgora(pagina)) === antes.pecas && await vista() === antes.vista && await pagina.textContent('#lista-historico') === antes.passos,
          `${aparelho.nome}: arquivo ruim com trabalho aberto: volta com os passos, a peça escondida e a câmera`, JSON.stringify(await pecasAgora(pagina)));
        confere(/perder_ruim\.stl.*"perder_volta" continua aberto/.test(texto) && await pagina.evaluate(() => !!window.__fatiador.visualizador.peca), `${aparelho.nome}: diz o que houve e que o trabalho continua ("${texto}")`);
        await pagina.screenshot({ path: join(RESULTADOS, `perder-ruim-${aparelho === APARELHOS.s23 ? 's23' : 'pc'}.png`) });
        confere(await projetosSalvos() === 0, `${aparelho.nome}: e não cria um projeto "não salvo" à toa`);
        // desfazer que falha (o worker cai): o modelo fica no passo em que estava
        await limparAvisos(pagina);
        await pagina.evaluate(() => { window.__falhar = { abrir: 1 }; return window.__fatiador.desfazer(); });
        await esperarLivre(pagina);
        let p = await pecasAgora(pagina);
        confere(p.nomes.join() === 'A,C' && p.posicao === 1 && /Não consegui refazer os passos.*voltou como estava/.test(await avisosAgora(pagina)), `${aparelho.nome}: desfazer que falha não perde o modelo`, `${JSON.stringify(p)} ${await avisosAgora(pagina)}`);
        await pagina.evaluate(() => window.__fatiador.desfazer());
        await esperarLivre(pagina);
        p = await pecasAgora(pagina);
        confere(p.nomes.join() === 'A,B,C' && p.posicao === 0 && p.ocultas.join() === 'C', `${aparelho.nome}: na segunda vez desfaz, e a escondida continua sendo a C`, JSON.stringify(p));
        // operação pesada que cai no meio (falta de memória)
        await limparAvisos(pagina);
        await pagina.evaluate(async () => { window.__falhar = { operar: 1 }; window.__fatiador.pecas.escolher([0]); await window.__fatiador.pecas.duplicar(1); });
        await esperarLivre(pagina);
        p = await pecasAgora(pagina);
        confere(p.nomes.join() === 'A,B,C' && p.passos === 1 && /O modelo voltou como estava antes/.test(await avisosAgora(pagina)), `${aparelho.nome}: operação que cai no meio devolve o modelo`, `${JSON.stringify(p)} ${await avisosAgora(pagina)}`);
        // apagar um passo que não refaz: o passo volta para a lista
        await pagina.evaluate(async () => { await window.__fatiador.refazer(); });
        await esperarLivre(pagina);
        await pagina.evaluate(() => { window.__falhar = { abrir: 1 }; import('./js/oficina/secoes/historico.js').then((m) => m.apagarPasso(0)); });
        await pagina.waitForSelector('#dialogo-confirmar[open]');
        await pagina.click('#confirmar-sim');
        await pagina.waitForTimeout(300);
        await esperarLivre(pagina);
        p = await pecasAgora(pagina);
        confere(p.nomes.join() === 'A,C' && p.passos === 1 && p.posicao === 1, `${aparelho.nome}: apagar um passo que não refaz deixa tudo como estava`, JSON.stringify(p));
        await contexto.close();
      }
    }
    if (rodar('não perder: disco')) {
      // o arquivo do disco mudou (exportado por cima) com ele aberto: o desfazer usa a cópia guardada.
      // Precisa de um perfil de verdade: na aba anônima o navegador não copia o arquivo.
      const perfil = await mkdtemp(join(tmpdir(), 'fatiador-perfil-'));
      const contexto = await chromium.launchPersistentContext(perfil, { ...APARELHOS.pc4gb.contexto, serviceWorkers: 'block', args: ARGS_NAVEGADOR });
      try {
        await contexto.route('https://cdn.jsdelivr.net/**', rotaCdn);
        const pagina = await contexto.newPage();
        await pagina.goto(base + 'oficina.html');
        await pagina.waitForFunction(() => document.documentElement.dataset.pronto === 'sim');
        await abrirModelo(pagina, await tresCubos('perder_disco.3mf'));
        await pagina.evaluate(async () => { window.__fatiador.pecas.escolher([1]); await window.__fatiador.pecas.excluir(); });
        await pagina.waitForTimeout(1100);
        await tresCubos('perder_disco.3mf');
        await pagina.evaluate(() => window.__fatiador.desfazer());
        await pagina.waitForTimeout(100);
        await pagina.waitForFunction(() => !window.__fatiador.estado.ocupado, null, { timeout: 20000 });
        confere((await pecasAgora(pagina)).posicao === 0 && (await pecasAgora(pagina)).nomes?.join() === 'A,B,C', 'arquivo do disco trocado com ele aberto: o desfazer continua funcionando', await avisosAgora(pagina));
      } finally {
        await contexto.close();
        await rm(perfil, { recursive: true, force: true });
      }
    }
    if (rodar('não perder: peças')) {
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await abrirModelo(pagina, await tresCubos('perder_pecas.3mf'));
      await pagina.evaluate(() => window.__fatiador.pecas.ligar(true));
      // exclui a A, copia a B, desfaz e cola
      await pagina.evaluate(async () => { const p = window.__fatiador.pecas; p.escolher([0]); await p.excluir(); p.escolher([0]); p.copiar(); p.ocultar(1); });
      let p = await pecasAgora(pagina);
      confere(p.nomes.join() === 'B,C' && p.ocultas.join() === 'C' && p.escolhidas.join() === 'B', 'A excluída, B copiada e C escondida', JSON.stringify(p));
      await pagina.keyboard.press('Control+z');
      await esperarLivre(pagina);
      p = await pecasAgora(pagina);
      confere(p.nomes.join() === 'A,B,C' && p.ocultas.join() === 'C' && p.escolhidas.join() === 'B', 'depois do desfazer, a escondida é a C e a escolhida é a B', JSON.stringify(p));
      await pagina.keyboard.press('Control+v');
      await pagina.waitForFunction(() => window.__fatiador.estado.malha && window.__fatiador.estado.malha.objetos.length === 4);
      await esperarLivre(pagina);
      p = await pecasAgora(pagina);
      confere(/^B/.test(p.nomes[3]), `Colar cola a B ("${p.nomes[3]}")`, p.nomes.join());
      // copiar, excluir outra e colar continua valendo; excluir a copiada, não
      await pagina.evaluate(async () => { const q = window.__fatiador.pecas; q.escolher([2]); q.copiar(); q.escolher([0]); await q.excluir(); await q.colar(); });
      await esperarLivre(pagina);
      p = await pecasAgora(pagina);
      confere(/^C/.test(p.nomes[p.nomes.length - 1]), 'excluir outra peça não troca a copiada', p.nomes.join());
      const colou = await pagina.evaluate(async () => { const q = window.__fatiador.pecas; q.escolher([0]); q.copiar(); await q.excluir(); return q.colar(); });
      confere(colou === null, 'excluir a própria peça copiada: não há o que colar');
      // outro projeto não herda nada
      await pagina.evaluate(async () => { const m = await import('./js/oficina/secoes/projetos.js'); window.__fatiador.pecas.ocultar(0); await m.salvarProjetoAgora({ silencioso: true }); await m.abrirProjetoSalvo(window.__fatiador.estado.projeto.id); });
      await esperarLivre(pagina);
      p = await pecasAgora(pagina);
      confere(p.ocultas.length === 0 && p.escolhidas.length === 0 && await pagina.evaluate(() => window.__fatiador.estado.pecas.copiadas === null), 'abrir um projeto não herda peças escondidas, escolhidas nem copiadas', JSON.stringify(p));
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();
    }
    if (rodar('não perder: textura')) {
      // um desenho fino numa face: divide a superfície até o limite do aparelho
      const L = 2048, rgba = new Uint8Array(L * L * 4);
      for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) {
        const o = (y * L + x) * 4, preto = Math.hypot(x - L / 2, y - L / 2) < 500 && ((x / 5 | 0) + (y / 5 | 0)) % 2;
        rgba.set(preto ? [20, 20, 20, 255] : [250, 205, 40, 255], o);
      }
      const glb = join(RESULTADOS, 'perder_textura.glb');
      await writeFile(glb, Buffer.from(montarGlb({ malhas: [{ nome: 'cubo', ...cuboTexturizado(30), material: 0 }], materiais: [{ fator: [1, 1, 1, 1], textura: 0 }], imagens: [gravarPng(L, L, rgba)] })));
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await abrirModelo(pagina, arq.esferaStl);
      // limites pequenos: o teste fica rápido e o limite do aparelho manda no resultado
      await pagina.evaluate(() => Object.assign(window.__fatiador.estado.perfil, { limiteTextura: 60000, ladoTextura: 1024 }));
      await pagina.setInputFiles('#entrada-adicionar', glb);
      await pagina.waitForFunction(() => window.__fatiador.estado.malha && window.__fatiador.estado.malha.objetos.length === 2, null, { timeout: 60000 });
      await esperarLivre(pagina);
      const total = () => pagina.evaluate(() => window.__fatiador.estado.malha.indices.length / 3);
      const n1 = await total();
      const receita = await pagina.evaluate(() => window.__fatiador.estado.historico.passos[0].params.textura);
      confere(receita && receita.limite === 60000 && receita.lado === 1024, 'o detalhe da textura fica anotado no passo "Adicionar"', JSON.stringify(receita));
      const erroPintar = await pagina.evaluate(async () => {
        const { executarPesada } = await import('./js/oficina/secoes/recortar.js');
        const s = await import('./js/oficina/nucleo/selecao.js');
        const m = window.__fatiador.estado.malha, o = m.objetos[1];
        const mascara = new Uint8Array(m.indices.length / 3);
        mascara.fill(s.INTEIRO, o.primeiroTriangulo, o.primeiroTriangulo + 2000);
        const r = await executarPesada('pintar', { selecao: s.compactar(mascara), filamento: 2 }, 'Pintando…');
        return r && r.erro;
      });
      await esperarLivre(pagina);
      const pintura = await assinaturaPintura(pagina), n2 = await total();
      // reabre num aparelho com outro limite
      await pagina.evaluate(async () => {
        const m = await import('./js/oficina/secoes/projetos.js');
        await m.salvarProjetoAgora({ silencioso: true });
        Object.assign(window.__fatiador.estado.perfil, { limiteTextura: 30000, ladoTextura: 512 });
        await m.abrirProjetoSalvo(window.__fatiador.estado.projeto.id);
      });
      await esperarLivre(pagina);
      const passos = await pagina.evaluate(() => window.__fatiador.estado.historico.passos.map((x) => x.erro));
      confere(!erroPintar && n1 > 20000 && await total() === n2 && await assinaturaPintura(pagina) === pintura && passos.every((x) => !x),
        `modelo com textura adicionado e pintado reabre igual (${n1} triângulos ao adicionar)`, JSON.stringify({ erroPintar, n1, n2, n3: await total(), passos }));
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();
    }

    // ---------------- seleção (etapa 1.5) ----------------
    console.log('\n[seleção]');
    if (rodar('seleção')) {
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await abrirModelo(pagina, arq.conferencia);
      await pagina.evaluate(() => window.__fatiador.visualizador.enquadrar('cima'));
      await pagina.waitForTimeout(100);
      const topo1 = await pontoDoTopo(pagina, 0);
      const topo2 = await pontoDoTopo(pagina, 1);
      const camAntes = await camera(pagina);
      // casca
      await pagina.click('[data-sel-modo="casca"]');
      await clicarNaPeca(pagina, topo1.x, topo1.y);
      let s = await infoSelecao(pagina);
      confere(s.triangulos === 12 && s.destacados > 0, `varinha (casca): clique no cubo pega o cubo inteiro (${s.triangulos} triângulos, ${s.destacados} destacados)`);
      confere(await pagina.isVisible('#info-selecao') && (await pagina.textContent('#info-selecao')).includes('12') && (await pagina.textContent('#barra-selecao')).includes('12'), 'o painel e a barrinha da seleção mostram quanto está selecionado');
      // Shift soma o outro cubo
      await pagina.keyboard.down('Shift');
      await clicarNaPeca(pagina, topo2.x, topo2.y);
      await pagina.keyboard.up('Shift');
      s = await infoSelecao(pagina);
      confere(s.triangulos === 24, 'Shift + clique soma o outro cubo');
      await pagina.keyboard.press('Control+z');
      await esperarLivre(pagina);
      s = await infoSelecao(pagina);
      confere(s.triangulos === 12, 'Ctrl+Z desfaz a seleção');
      await pagina.keyboard.press('Control+y');
      await esperarLivre(pagina);
      confere((await infoSelecao(pagina)).triangulos === 24, 'Ctrl+Y refaz a seleção');
      await pagina.keyboard.press('Control+d');
      s = await infoSelecao(pagina);
      confere(s.triangulos === 0 && s.destacados === 0, 'Ctrl+D limpa (e o destaque some)');
      // ângulo, só visível: de cima, só o topo
      await pagina.click('[data-sel-modo="angulo"]');
      await pagina.fill('#sel-angulo', '95');
      await pagina.dispatchEvent('#sel-angulo', 'change');
      await clicarNaPeca(pagina, topo1.x, topo1.y);
      s = await infoSelecao(pagina);
      confere(s.triangulos >= 2 && s.triangulos <= 6 && !s.fundo, `ângulo 95° com "só faces visíveis": de cima pega o topo e o que aparece dos lados, nunca o fundo (${s.triangulos})`);
      await pagina.uncheck('#sel-visivel');
      await clicarNaPeca(pagina, topo1.x, topo1.y);
      s = await infoSelecao(pagina);
      confere(s.triangulos === 12, `sem "só faces visíveis" passa para os lados e o fundo (${s.triangulos})`);
      await pagina.check('#sel-visivel');
      // cor: o F pintado no topo (pintura fina): guarda só os pedaços da cor
      await pagina.click('[data-sel-modo="cor"]');
      const pontoF = await pontoDaCor(pagina, 0, 2);
      await clicarNaPeca(pagina, pontoF.x, pontoF.y);
      s = await infoSelecao(pagina);
      confere(s.triangulos > 0 && s.pedacos > 0 && /borda da pintura/.test(await pagina.textContent('#info-selecao')), `varinha (cor) no F azul: ${s.triangulos} triângulos, ${s.pedacos} com só os pedaços azuis`);
      await pagina.screenshot({ path: join(RESULTADOS, 'selecao-cor.png') });
      // crescer, encolher, inverter
      await pagina.click('[data-sel-modo="casca"]');
      await clicarNaPeca(pagina, topo1.x, topo1.y);
      await pagina.keyboard.press('Control+i');
      s = await infoSelecao(pagina);
      confere(s.triangulos === 12, 'Ctrl+I inverte (o outro cubo)');
      await pagina.click('[data-sel-modo="angulo"]');
      await pagina.fill('#sel-angulo', '30');
      await pagina.dispatchEvent('#sel-angulo', 'change');
      await clicarNaPeca(pagina, topo1.x, topo1.y);
      const soTopo = (await infoSelecao(pagina)).triangulos;
      await pagina.click('[data-sel-ajuste="crescer"]');
      const crescido = (await infoSelecao(pagina)).triangulos;
      await pagina.click('[data-sel-ajuste="encolher"]');
      s = await infoSelecao(pagina);
      confere(soTopo === 2 && crescido > soTopo && s.triangulos < crescido, `crescer pega os vizinhos (${soTopo} → ${crescido}) e encolher tira a borda (${s.triangulos})`);
      await pagina.click('[data-sel-modo="casca"]');
      // seleção salva
      await clicarNaPeca(pagina, topo1.x, topo1.y);
      await pagina.fill('#sel-nome', 'cubo F');
      await pagina.press('#sel-nome', 'Enter');
      confere(await pagina.locator('#lista-salvas li').count() === 1, 'salvar a seleção com nome');
      await pagina.keyboard.press('Control+d');
      await pagina.click('[data-usar-salva="0"]');
      confere((await infoSelecao(pagina)).triangulos === 12, '"Usar" traz a seleção salva de volta');
      // laço com o mouse (não gira a vista)
      await pagina.keyboard.press('Control+d');
      await pagina.keyboard.press('l');
      const caixa1 = await caixaNaTela(pagina, 0);
      await pagina.mouse.move(caixa1.x0 - 15, caixa1.y0 - 15);
      await pagina.mouse.down();
      for (const [x, y] of [[caixa1.x1 + 15, caixa1.y0 - 15], [caixa1.x1 + 15, caixa1.y1 + 15], [caixa1.x0 - 15, caixa1.y1 + 15], [caixa1.x0 - 15, caixa1.y0 - 10]]) {
        await pagina.mouse.move(x, y, { steps: 8 });
      }
      await pagina.mouse.up();
      s = await infoSelecao(pagina);
      const camDepois = await camera(pagina);
      const doLaco = s.triangulos;
      confere(s.triangulos >= 2 && s.triangulos <= 6 && !s.fundo && s.objetos === '0' && dist(camAntes.p, camDepois.p) < 1e-6, `laço em volta do cubo, de cima: pega só o que aparece dele (${s.triangulos}) e não gira a vista`);
      await pagina.screenshot({ path: join(RESULTADOS, 'selecao-laco.png') });
      await pagina.keyboard.press('w');
      // vai junto com o projeto
      await pagina.keyboard.press('Control+s');
      await pagina.waitForSelector('#dialogo-nome[open]');
      await pagina.press('#nome-valor', 'Enter');
      await pagina.waitForFunction(() => window.__fatiador.estado.projeto.id, null, { timeout: 10000 });
      await pagina.evaluate(() => window.__fatiador.salvarAgora());
      await pagina.reload();
      await pagina.waitForSelector('#dialogo-confirmar[open]', { timeout: 30000 });
      await pagina.click('#confirmar-sim');
      await esperarCarregar(pagina);
      await pagina.waitForTimeout(200);
      s = await infoSelecao(pagina);
      confere(s.triangulos === doLaco && s.destacados > 0 && await pagina.locator('#lista-salvas li').count() === 1, 'a seleção atual e as salvas voltam com o projeto');
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();

      // ---- celular: toque = varinha, laço com o dedo ----
      const cel = await abrirApp(navegador, base, APARELHOS.s23);
      const pg = cel.pagina;
      await abrirModelo(pg, arq.conferencia);
      await pg.evaluate(() => window.__fatiador.visualizador.enquadrar('cima'));
      await pg.evaluate(() => window.__fatiador.mudarOpcaoSelecao({ modo: 'casca' }));
      const t1 = await pontoDoTopo(pg, 0);
      await tocarNaPeca(pg, t1.x, t1.y);
      await esperarTriangulosSelecionados(pg, 12);
      s = await infoSelecao(pg);
      confere(s.triangulos === 12, 'S23: toque rápido na peça = varinha');
      let pequenos = await alvosPequenos(pg);
      confere(pequenos.length === 0, 'S23: barrinha da seleção com alvos de 44 px', pequenos.join(', '));
      await pg.locator('#barra-selecao [data-sel-combinar="somar"]').tap();
      const t2 = await pontoDoTopo(pg, 1);
      await tocarNaPeca(pg, t2.x, t2.y);
      await esperarTriangulosSelecionados(pg, 24);
      confere((await infoSelecao(pg)).triangulos === 24, 'S23: botão ＋ na barrinha soma');
      await pg.locator('#barra-selecao [data-sel-ajuste="limpar"]').tap();
      await pg.locator('#fita [data-ferramenta="laco"]').tap();
      const cdp = await cel.contexto.newCDPSession(pg);
      const c1 = await caixaNaTela(pg, 0);
      const camA = await camera(pg);
      const contorno = [[c1.x0 - 12, c1.y0 - 12], [c1.x1 + 12, c1.y0 - 12], [c1.x1 + 12, c1.y1 + 12], [c1.x0 - 12, c1.y1 + 12], [c1.x0 - 12, c1.y0 - 6]];
      await toque(cdp, 'touchStart', [contorno[0]]);
      for (let k = 1; k < contorno.length; k++) {
        const [ax, ay] = contorno[k - 1], [bx, by] = contorno[k];
        for (let f = 1; f <= 6; f++) await toque(cdp, 'touchMove', [[ax + (bx - ax) * f / 6, ay + (by - ay) * f / 6]]);
      }
      await toque(cdp, 'touchEnd', []);
      await pg.waitForTimeout(100);
      s = await infoSelecao(pg);
      confere(s.triangulos >= 2 && s.triangulos <= 6 && !s.fundo && s.objetos === '0' && dist(camA.p, (await camera(pg)).p) < 1e-6, `S23: laço com o dedo pega o que aparece do cubo (${s.triangulos}) sem girar a vista`);
      await arrastarDedos(cdp, [[c1.x0, 300], [c1.x1, 300]], [[c1.x0 - 80, 300], [c1.x1 + 80, 300]]);
      confere((await camera(pg)).d < camA.d * 0.95, 'S23: com o laço ligado, a pinça ainda dá zoom');
      await pg.screenshot({ path: join(RESULTADOS, 'selecao-celular.png') });
      await abrirAjustes(pg);
      await pg.waitForTimeout(350);
      await pg.locator('#sec-selecao').scrollIntoViewIfNeeded();
      pequenos = await alvosPequenos(pg);
      confere(pequenos.length === 0, 'S23: painel da seleção com alvos de 44 px', pequenos.join(', '));
      await pg.screenshot({ path: join(RESULTADOS, 'selecao-painel-celular.png') });
      confere(cel.erros.length === 0, 'sem erros no console', cel.erros.join(' | '));
      await cel.contexto.close();
    }

    // ---------------- recortar pela cor (etapa 1.6) ----------------
    console.log('\n[recortar pela cor]');
    if (rodar('recortar')) {
      /** Um ponto da frente do sapato azul (triângulo todo azul, virado para -y). */
      const pontoAzul = async (pg) => naTela(pg, await pg.evaluate(async () => {
        const { corSimples } = await import('./js/base/pintura.js');
        const m = window.__fatiador.estado.malha;
        let melhor = null;
        for (let t = 0; t < m.indices.length / 3; t++) {
          if (corSimples(m.pinturaCor, t) !== 2) continue;
          const c = [0, 1, 2].map((e) => (m.posicoes[m.indices[t * 3] * 3 + e] + m.posicoes[m.indices[t * 3 + 1] * 3 + e] + m.posicoes[m.indices[t * 3 + 2] * 3 + e]) / 3);
          if (c[2] < 3 || c[2] > 7) continue;
          if (!melhor || c[1] < melhor[1]) melhor = c;
        }
        return melhor;
      }));
      const resumoRecorte = (pg) => pg.evaluate(() => {
        const f = window.__fatiador, m = f.estado.malha, h = f.estado.historico;
        // cada objeto fechado: cada lado uma vez em cada sentido
        const fechados = m.objetos.map((o) => {
          const lados = new Map();
          for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
            for (let e = 0; e < 3; e++) {
              const k = m.indices[t * 3 + e] * 4194304 + m.indices[t * 3 + (e + 1) % 3];
              lados.set(k, (lados.get(k) || 0) + 1);
            }
          }
          for (const [k, n] of lados) {
            const a = Math.floor(k / 4194304), b = k % 4194304;
            if (n !== 1 || lados.get(b * 4194304 + a) !== 1) return false;
          }
          return true;
        });
        return {
          objetos: m.objetos.map((o) => o.nome),
          filamentos: m.objetos.map((o) => o.extrusora),
          fechados,
          placa: m.placas[0].objetos.join(),
          passos: h.passos.map((p) => p.tipo).join(),
          posicao: h.posicao,
          selecao: f.estado.sel.mascara ? 1 : 0,
          botao: !document.querySelector('#conteudo-selecao [data-recortar]').disabled,
        };
      });
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await abrirModelo(pagina, arq.pernaSapato);
      await pagina.evaluate(() => window.__fatiador.visualizador.enquadrar('frente'));
      await pagina.waitForTimeout(100);
      let r = await resumoRecorte(pagina);
      confere(!r.botao, '"Recortar seleção" fica desligado sem seleção');
      await pagina.click('[data-sel-modo="cor"]');
      const azul = await pontoAzul(pagina);
      await clicarNaPeca(pagina, azul.x, azul.y);
      const s = await infoSelecao(pagina);
      confere(s.triangulos > 0 && s.pedacos > 0, `varinha no sapato azul (${s.triangulos} triângulos, ${s.pedacos} na borda da pintura fina)`);
      r = await resumoRecorte(pagina);
      confere(r.botao, '"Recortar seleção" liga com a seleção');
      // linha do corte (1.11c3): alisar é o padrão; "Ver a linha" mostra a vermelha e a verde
      await pagina.locator('#rec-faixa').scrollIntoViewIfNeeded();
      confere(await pagina.inputValue('#rec-linha') === 'alisar' && await visivelNaTela(pagina, '#rec-faixa'), 'linha do corte "Alisar" por padrão, com a faixa');
      await pagina.click('#conteudo-selecao [data-ver-linha]');
      await pagina.waitForFunction(() => window.__fatiador.estado.linhaDoCorte, null, { timeout: 30000 }).catch(() => {});
      await esperarLivre(pagina);
      const vl = await pagina.evaluate(() => {
        const l = window.__fatiador.estado.linhaDoCorte;
        return { linhas: l ? l.length : 0, pontos: l ? l.reduce((s, x) => s + x.depois.length / 6, 0) : 0, sel: window.__fatiador.estado.sel.mascara ? 1 : 0, passos: window.__fatiador.estado.historico.passos.map((p) => p.tipo).join() };
      });
      confere(vl.linhas >= 1 && vl.pontos > 10 && vl.sel && !vl.passos.includes('recortar'), `"Ver a linha do corte" mostra a linha sem cortar (${vl.linhas} linha, ${vl.pontos} trechos)`, JSON.stringify(vl));
      await pagina.screenshot({ path: join(RESULTADOS, 'linha-corte-pc.png') });
      await pagina.selectOption('#rec-linha', 'seguir');
      confere(!(await pagina.evaluate(() => window.__fatiador.estado.linhaDoCorte)) && await pagina.locator('#rec-faixa').count() === 0, '"Seguir a pintura" tira a linha da tela e esconde a faixa');
      await pagina.selectOption('#rec-linha', 'alisar');
      const t0 = Date.now();
      await pagina.click('#conteudo-selecao [data-recortar]');
      await esperarLivre(pagina);
      r = await resumoRecorte(pagina);
      // 1.11c5: "Com pino" é o padrão: o pino sai solto, na cor do corpo
      confere(r.objetos.length === 3 && r.filamentos.join() === '1,2,1' && r.fechados.every(Boolean) && /pino/.test(r.objetos[2]),
        `recorte (${Date.now() - t0} ms): o sapato vira um objeto azul, o corpo fica branco e sai um pino, todos fechados`, JSON.stringify(r));
      confere(r.placa === '0,1,2' && r.passos.endsWith('recortar') && !r.selecao, 'a peça vai para a mesma placa, o passo entra no histórico e a seleção limpa', JSON.stringify(r));
      const rec = await pagina.evaluate(() => { const p = window.__fatiador.estado.historico.passos.at(-1).params; return { linha: p.linha, faixa: p.faixa }; });
      confere(rec.linha === 'alisar' && rec.faixa === 1.5, 'a receita guarda a linha alisada e a faixa de 1,5 mm', JSON.stringify(rec));
      confere(/Recortado/.test(await pagina.textContent('#avisos')), 'aviso de "Recortado" na tela');
      await pagina.screenshot({ path: join(RESULTADOS, 'recorte-pc.png') });
      // desfazer reabre o original; refazer usa o ponto de restauração
      await pagina.waitForFunction(() => window.__fatiador.estado.historico.pontos.size > 0, null, { timeout: 30000 });
      await pagina.keyboard.press('Control+z');
      await esperarLivre(pagina);
      r = await resumoRecorte(pagina);
      confere(r.objetos.length === 1, 'Ctrl+Z desfaz o recorte (volta a uma peça só)', JSON.stringify(r));
      await pagina.keyboard.press('Control+y');
      await esperarLivre(pagina);
      r = await resumoRecorte(pagina);
      confere(r.objetos.length === 3 && r.fechados.every(Boolean), 'Ctrl+Y refaz o recorte (pelo ponto de restauração)', JSON.stringify(r));
      // erro: a peça inteira selecionada não recorta, e o modelo continua o mesmo
      await pagina.click('[data-sel-modo="casca"]');
      await pagina.evaluate(() => window.__fatiador.visualizador.enquadrar('iso'));
      await pagina.waitForTimeout(100);
      const topo = await pontoDoTopo(pagina, 0);
      await clicarNaPeca(pagina, topo.x, topo.y);
      await pagina.keyboard.press('Control+x');
      await esperarLivre(pagina);
      r = await resumoRecorte(pagina);
      confere(r.objetos.length === 3 && /inteir/.test(await pagina.textContent('#avisos')), 'Ctrl+X com a peça inteira selecionada explica e não muda nada', JSON.stringify(r));
      // exportar: corpo, sapato e pino com o filamento de cada um
      const baixado = await exportar(pagina, () => pagina.keyboard.press('Control+e'));
      await conferirXml(pagina, baixado.buffer, 'recorte');
      const volta = await ler3mf(baixado.buffer, JSZip);
      confere(volta.objetos.length === 3 && volta.objetos.map((o) => o.extrusora).join() === '1,2,1', `3MF exportado com o corpo, o sapato e o pino (${baixado.nome})`);
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();

      // ---- celular: toque no sapato e ✂ na barrinha ----
      const cel = await abrirApp(navegador, base, APARELHOS.s23);
      const pg = cel.pagina;
      await abrirModelo(pg, arq.pernaSapato);
      await pg.evaluate(() => { window.__fatiador.visualizador.enquadrar('frente'); window.__fatiador.mudarOpcaoSelecao({ modo: 'cor', recPosicao: 'no-lugar', recLinha: 'reto', recEncaixe: 'nenhum' }); });
      await pg.waitForTimeout(100);
      const az = await pontoAzul(pg);
      await tocarNaPeca(pg, az.x, az.y);
      await pg.waitForTimeout(150);
      const pequenos = await alvosPequenos(pg);
      confere(pequenos.length === 0, 'S23: barrinha com ✂ e alvos de 44 px', pequenos.join(', '));
      await pg.locator('#barra-selecao [data-recortar]').tap();
      await esperarLivre(pg);
      r = await resumoRecorte(pg);
      confere(r.objetos.length === 2 && r.fechados.every(Boolean), 'S23: toque no sapato + ✂ recorta (peça no lugar, sem pino)', JSON.stringify(r));
      const linhaCel = await pg.evaluate(() => window.__fatiador.estado.historico.passos.at(-1).params.linha);
      confere(linhaCel === 'reto', 'S23: recorte com a linha reta', linhaCel);
      await pg.screenshot({ path: join(RESULTADOS, 'recorte-celular.png') });
      confere(cel.erros.length === 0, 'sem erros no console', cel.erros.join(' | '));
      await cel.contexto.close();
    }

    // ---------------- separar por cor = incrustação (etapa 1.8) ----------------
    console.log('\n[separar por cor (incrustação)]');
    if (rodar('incrust')) {
      /** Um ponto do olho direito (cor 2, virado para -y). */
      const pontoOlho = async (pg) => naTela(pg, await pg.evaluate(async () => {
        const { corSimples } = await import('./js/base/pintura.js');
        const m = window.__fatiador.estado.malha;
        let melhor = null, dist = Infinity;
        for (let t = 0; t < m.indices.length / 3; t++) {
          if (corSimples(m.pinturaCor, t) !== 2) continue;
          const c = [0, 1, 2].map((e) => (m.posicoes[m.indices[t * 3] * 3 + e] + m.posicoes[m.indices[t * 3 + 1] * 3 + e] + m.posicoes[m.indices[t * 3 + 2] * 3 + e]) / 3);
          const d = Math.hypot(c[0] - 6, c[1] + 20, c[2] - 25);
          if (d < dist) { dist = d; melhor = c; }
        }
        return melhor;
      }));
      const resumo = (pg) => pg.evaluate(() => {
        const f = window.__fatiador, m = f.estado.malha, h = f.estado.historico;
        const partes = m.objetos.flatMap((o) => o.partes);
        const fechadas = partes.map((p) => {
          const lados = new Map();
          for (let t = p.primeiroTriangulo; t < p.primeiroTriangulo + p.numTriangulos; t++) {
            for (let e = 0; e < 3; e++) {
              const k = m.indices[t * 3 + e] * 4194304 + m.indices[t * 3 + (e + 1) % 3];
              lados.set(k, (lados.get(k) || 0) + 1);
            }
          }
          for (const [k, n] of lados) {
            const a = Math.floor(k / 4194304), b = k % 4194304;
            if (n !== 1 || lados.get(b * 4194304 + a) !== 1) return false;
          }
          return true;
        });
        return {
          objetos: m.objetos.length,
          partes: partes.map((p) => p.extrusora).join(),
          fechadas,
          passos: h.passos.map((p) => p.tipo).join(),
          rotulos: h.passos.map((p) => p.rotulo),
          selecao: f.estado.sel.mascara ? 1 : 0,
          botao: !document.querySelector('#conteudo-selecao [data-incrustar]').disabled,
          todas: !document.querySelector('#conteudo-selecao [data-incrustar-todas]').disabled,
        };
      });
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await abrirModelo(pagina, arq.rosto);
      await pagina.evaluate(() => window.__fatiador.visualizador.enquadrar('frente'));
      await pagina.waitForTimeout(100);
      let r = await resumo(pagina);
      confere(!r.botao && r.todas, '"Separar seleção" desligado sem seleção; "Separar todas as cores" ligado (o modelo tem pintura)');
      await pagina.click('[data-sel-modo="cor"]');
      const olho = await pontoOlho(pagina);
      await clicarNaPeca(pagina, olho.x, olho.y);
      const s = await infoSelecao(pagina);
      confere(s.triangulos > 0, `varinha no olho (${s.triangulos} triângulos)`);
      // profundidade 1,2 mm pela régua e "suave"
      await pagina.evaluate(() => { const el = document.getElementById('inc-prof'); el.value = '1.2'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
      await pagina.click('[data-inc-suavizar="1"]');
      confere((await pagina.textContent('#inc-prof-valor')) === '1,2 mm', 'a régua mostra 1,2 mm');
      const t0 = Date.now();
      await pagina.click('#conteudo-selecao [data-incrustar]');
      await esperarLivre(pagina);
      r = await resumo(pagina);
      confere(r.objetos === 1 && r.partes === '4,2' && r.fechadas.every(Boolean),
        `separado (${Date.now() - t0} ms): o rosto ganha a parte azul do olho, as duas fechadas`, JSON.stringify(r));
      confere(r.passos.endsWith('incrustar') && /1,2 mm \(suavizada leve\)/.test(r.rotulos.at(-1)) && !r.selecao, 'o passo entra no histórico com a receita e a seleção limpa', JSON.stringify(r.rotulos));
      confere(/Separado/.test(await pagina.textContent('#avisos')), 'aviso de "Separado" na tela');
      await pagina.screenshot({ path: join(RESULTADOS, 'incrustacao-pc.png') });
      await pagina.waitForFunction(() => window.__fatiador.estado.historico.pontos.size > 0, null, { timeout: 30000 });
      await pagina.keyboard.press('Control+z');
      await esperarLivre(pagina);
      r = await resumo(pagina);
      confere(r.partes === '4', 'Ctrl+Z desfaz (volta a uma parte só)', JSON.stringify(r));
      await pagina.keyboard.press('Control+y');
      await esperarLivre(pagina);
      r = await resumo(pagina);
      confere(r.partes === '4,2' && r.fechadas.every(Boolean), 'Ctrl+Y refaz (pelo ponto de restauração)', JSON.stringify(r));
      // todas as cores: o outro olho e o sorriso
      await pagina.click('#conteudo-selecao [data-incrustar-todas]');
      await esperarLivre(pagina);
      r = await resumo(pagina);
      confere(r.partes === '4,2,3,2' && r.fechadas.every(Boolean), '"Separar todas as cores": o outro olho e o sorriso viram camadas', JSON.stringify(r));
      // editar o passo no histórico: profundidade 0,8 mm
      const ultimo = r.passos.split(',').length - 1;
      await pagina.click(`[data-editar-passo="${ultimo}"]`);
      await pagina.fill('.editor-passo [data-campo="profundidade"]', '0.8');
      await pagina.click('[data-aplicar-edicao]');
      await esperarLivre(pagina);
      r = await resumo(pagina);
      confere(r.partes === '4,2,3,2' && r.fechadas.every(Boolean) && /0,8 mm/.test(r.rotulos.at(-1)), 'editar o passo (0,8 mm) refaz o modelo', JSON.stringify(r.rotulos));
      // exportar: um objeto com quatro partes, cada uma no seu filamento
      const baixado = await exportar(pagina, () => pagina.keyboard.press('Control+e'));
      await conferirXml(pagina, baixado.buffer, 'incrustacao');
      const volta = await ler3mf(baixado.buffer, JSZip);
      confere(volta.objetos.length === 1 && volta.objetos[0].partes.map((p) => p.extrusora).join() === '4,2,3,2', `3MF exportado com as partes de cada cor (${baixado.nome})`);
      // região da cor da própria peça (branca no corpo branco): pergunta o filamento da camada (v0.1.28)
      await pagina.evaluate(() => {
        const f = window.__fatiador, m = f.estado.malha, P = m.posicoes, I = m.indices;
        const corpo = m.objetos[0].partes[0];
        const centro = (t) => [0, 1, 2].map((e) => (P[I[t * 3] * 3 + e] + P[I[t * 3 + 1] * 3 + e] + P[I[t * 3 + 2] * 3 + e]) / 3);
        let topo = corpo.primeiroTriangulo;
        for (let t = corpo.primeiroTriangulo; t < corpo.primeiroTriangulo + corpo.numTriangulos; t++) if (centro(t)[2] > centro(topo)[2]) topo = t;
        const c0 = centro(topo);
        const mask = new Uint8Array(I.length / 3);
        for (let t = corpo.primeiroTriangulo; t < corpo.primeiroTriangulo + corpo.numTriangulos; t++) {
          const c = centro(t);
          if (Math.hypot(c[0] - c0[0], c[1] - c0[1], c[2] - c0[2]) < 3) mask[t] = 255;
        }
        f.estado.sel.mascara = mask;
        f.incrustarSelecao();
      });
      await pagina.waitForSelector('#dialogo-filamento[open]', { timeout: 10000 });
      const opcoesFil = await pagina.$$eval('#filamento-opcoes [data-filamento]', (bs) => bs.map((b) => b.dataset.filamento).join());
      confere(!opcoesFil.split(',').includes('4') && opcoesFil.includes('3'), `cor da própria peça: pergunta o filamento da camada (opções ${opcoesFil}, sem o 4 da peça)`);
      await pagina.click('#filamento-opcoes [data-filamento="3"]');
      await esperarLivre(pagina);
      r = await resumo(pagina);
      confere(r.partes === '4,3,2,3,2' && r.fechadas.every(Boolean) && /camada no filamento 3/.test(r.rotulos.at(-1)), 'a camada vai para o filamento escolhido (3) e o histórico diz qual', JSON.stringify([r.partes, r.rotulos.at(-1)]));
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();

      // ---- celular: toque no olho e ◧ na barrinha ----
      const cel = await abrirApp(navegador, base, APARELHOS.s23);
      const pg = cel.pagina;
      await abrirModelo(pg, arq.rosto);
      await pg.evaluate(() => { window.__fatiador.visualizador.enquadrar('frente'); window.__fatiador.mudarOpcaoSelecao({ modo: 'cor' }); });
      await pg.waitForTimeout(100);
      const ol = await pontoOlho(pg);
      await tocarNaPeca(pg, ol.x, ol.y);
      await pg.waitForTimeout(150);
      let pequenos = await alvosPequenos(pg);
      confere(pequenos.length === 0, 'S23: barrinha com ◧ e alvos de 44 px', pequenos.join(', '));
      const cabe = await pg.evaluate(() => { const r = document.getElementById('barra-selecao').getBoundingClientRect(); return { x0: r.left, x1: r.right, w: innerWidth }; });
      confere(cabe.x0 >= 0 && cabe.x1 <= cabe.w, 'S23: a barrinha da seleção cabe na largura da tela', JSON.stringify(cabe));
      await pg.locator('#barra-selecao [data-incrustar]').tap();
      await esperarLivre(pg);
      r = await resumo(pg);
      confere(r.partes === '4,2' && r.fechadas.every(Boolean), 'S23: toque no olho + ◧ separa por cor', JSON.stringify(r));
      await pg.screenshot({ path: join(RESULTADOS, 'incrustacao-celular.png') });
      await abrirAjustes(pg);
      await pg.waitForTimeout(350);
      await pg.locator('#sec-selecao [data-incrustar-todas]').scrollIntoViewIfNeeded();
      pequenos = await alvosPequenos(pg);
      confere(pequenos.length === 0, 'S23: ajustes da incrustação com alvos de 44 px', pequenos.join(', '));
      await pg.screenshot({ path: join(RESULTADOS, 'incrustacao-painel-celular.png') });
      confere(cel.erros.length === 0, 'sem erros no console', cel.erros.join(' | '));
      await cel.contexto.close();
    }

    // ---------------- corte básico (etapa 1.7) ----------------
    console.log('\n[corte básico (etapa 1.7)]');
    if (rodar('corte')) {
      const resumoCorte = (pg) => pg.evaluate(() => {
        const f = window.__fatiador, m = f.estado.malha, h = f.estado.historico, c = f.estado.corte;
        const fechados = m.objetos.map((o) => {
          const lados = new Map();
          for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
            for (let e = 0; e < 3; e++) {
              const k = m.indices[t * 3 + e] * 4194304 + m.indices[t * 3 + (e + 1) % 3];
              lados.set(k, (lados.get(k) || 0) + 1);
            }
          }
          for (const [k, n] of lados) {
            const a = Math.floor(k / 4194304), b = k % 4194304;
            if (n !== 1 || lados.get(b * 4194304 + a) !== 1) return false;
          }
          return true;
        });
        return {
          objetos: m.objetos.map((o) => o.nome),
          fechados,
          passos: h.passos.map((p) => p.tipo).join(),
          ativo: c.ativo, modo: c.modo, eixo: c.eixo,
          plano: c.plano ? { origem: c.plano.origem, normal: c.plano.normal } : null,
          planos: c.planos ? c.planos.length : 0,
          valor: c.valor,
          naTela: f.visualizador.planosNaTela(),
          segmentos: f.visualizador.segmentosNaTela(),
          barraCorte: !document.getElementById('barra-corte').hidden,
          barraSelecao: !document.getElementById('barra-selecao').hidden,
          info: document.getElementById('info-corte')?.textContent || '',
          apoio: c.apoio ? { angulo: c.apoio.angulo, corte: c.apoio.corte, inclinacao: c.apoio.inclinacao, firme: c.apoio.firme } : null,
        };
      });
      /** Ponto da frente da peça, "altura" mm acima da base (em mm da placa). */
      const frente = (pg, altura) => pg.evaluate((h) => {
        const m = window.__fatiador.estado.malha, p = m.posicoes;
        const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
        for (let v = 0; v < p.length / 3; v++) for (let e = 0; e < 3; e++) { lo[e] = Math.min(lo[e], p[v * 3 + e]); hi[e] = Math.max(hi[e], p[v * 3 + e]); }
        return [(lo[0] + hi[0]) / 2, lo[1] + 0.05, lo[2] + h];
      }, altura);
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await abrirModelo(pagina, arq.pernaSapato);
      await pagina.evaluate(() => window.__fatiador.visualizador.enquadrar('frente'));
      await pagina.waitForTimeout(100);
      // C liga o corte; clique na perna põe o plano deitado (Z) ali
      await pagina.keyboard.press('c');
      let r = await resumoCorte(pagina);
      confere(r.ativo && r.barraCorte && !r.barraSelecao, 'C liga o corte: barrinha do corte no lugar da seleção', JSON.stringify(r));
      const pontoMeio = await frente(pagina, 20.3);
      const meio = await naTela(pagina, pontoMeio);
      await pagina.mouse.click(meio.x, meio.y);
      await pagina.waitForTimeout(150);
      r = await resumoCorte(pagina);
      confere(r.plano && r.eixo === 'z' && Math.abs(r.plano.origem[2] - 20.3) < 0.5 && r.naTela === 1 && r.segmentos > 0,
        `clique na peça põe o plano em Z (${r.plano && r.plano.origem[2].toFixed(2)} mm), com o contorno do corte`, JSON.stringify(r));
      confere(/Seção: [\d,]+ cm² · 1 contorno/.test(r.info), `prévia da seção no painel ("${r.info}")`);
      // rodinha move o plano (sem dar zoom); Shift + seta = 0,1 mm
      const cam0 = await camera(pagina);
      const v0 = r.valor;
      await pagina.mouse.move(meio.x, meio.y);
      for (let k = 0; k < 3; k++) { await pagina.mouse.wheel(0, -100); await pagina.waitForTimeout(40); }
      await pagina.waitForTimeout(100);
      r = await resumoCorte(pagina);
      const cam1 = await camera(pagina);
      confere(Math.abs(r.valor - v0 - 3) < 1e-6 && Math.abs(cam1.d - cam0.d) < 1e-6, `rodinha sobe o plano 3 mm sem dar zoom (${(r.valor - v0).toFixed(2)} mm)`);
      await pagina.keyboard.press('Shift+ArrowDown');
      r = await resumoCorte(pagina);
      confere(Math.abs(r.valor - v0 - 2.9) < 1e-6, 'Shift + seta para baixo desce 0,1 mm');
      await pagina.keyboard.press('x');
      r = await resumoCorte(pagina);
      confere(r.eixo === 'x' && r.plano.normal.join() === '1,0,0', 'X deixa o plano de pé (normal em X)');
      await pagina.keyboard.press('r');
      r = await resumoCorte(pagina);
      confere(r.eixo === 'y', 'R gira 90° (X → Y)');
      await pagina.keyboard.press('z');
      // arrastar a bolinha da alça move o plano (e não gira a vista)
      const alca = await pagina.evaluate(() => { const a = window.__fatiador.visualizador.corte.userData.alca; return [a.x, a.y, a.z]; });
      const pa = await naTela(pagina, alca);
      const antes = (await resumoCorte(pagina)).valor;
      const camA = await camera(pagina);
      await pagina.mouse.move(pa.x, pa.y);
      await pagina.mouse.down();
      for (let k = 1; k <= 8; k++) await pagina.mouse.move(pa.x, pa.y - k * 6);
      await pagina.mouse.up();
      await pagina.waitForTimeout(150);
      r = await resumoCorte(pagina);
      const camB = await camera(pagina);
      confere(r.valor > antes + 1 && dist(camA.p, camB.p) < 1e-6, `arrastar a alça sobe o plano (${(r.valor - antes).toFixed(1)} mm) sem girar a vista`);
      await pagina.screenshot({ path: join(RESULTADOS, 'corte-plano-pc.png') });
      // volta para Z = 20,3 e corta com o conector padrão, o biscoito (Enter): a perna
      // (Ø12) é fina para o biscoito, então vai pino e avisa
      await pagina.evaluate(() => { const f = window.__fatiador; f.corte.mover(20.3 - f.estado.corte.valor); });
      confere(await pagina.getAttribute('#conteudo-corte [data-corte-conector="biscoito"]', 'aria-pressed') === 'true' && await pagina.locator('#corte-biscoito-comprimento').count() === 1,
        'conector padrão: biscoito (com o comprimento automático)');
      const t0 = Date.now();
      await pagina.keyboard.press('Enter');
      await esperarLivre(pagina);
      r = await resumoCorte(pagina);
      confere(r.objetos.length === 3 && r.fechados.every(Boolean) && r.passos.endsWith('cortar'),
        `Enter corta (${Date.now() - t0} ms): 2 partes + 1 pino, todos fechados, no histórico`, JSON.stringify(r));
      confere(r.objetos[2].startsWith('Pino Ø5'), `pino solto no lugar do biscoito (${r.objetos[2]})`);
      confere(/biscoito não coube: usei pino/.test(await pagina.textContent('#avisos')), 'avisa que o biscoito não coube');
      confere(/Cortado/.test(await pagina.textContent('#avisos')), 'aviso de "Cortado" na tela');
      await pagina.screenshot({ path: join(RESULTADOS, 'corte-feito-pc.png') });
      await pagina.waitForFunction(() => window.__fatiador.estado.historico.pontos.size > 0, null, { timeout: 30000 });
      await pagina.keyboard.press('Control+z');
      await esperarLivre(pagina);
      r = await resumoCorte(pagina);
      confere(r.objetos.length === 1, 'Ctrl+Z desfaz o corte', JSON.stringify(r.objetos));
      await pagina.keyboard.press('Control+y');
      await esperarLivre(pagina);
      r = await resumoCorte(pagina);
      confere(r.objetos.length === 3 && r.fechados.every(Boolean), 'Ctrl+Y refaz o corte');
      // editar o passo: mover o plano 5 mm (o app refaz)
      await pagina.click('[data-editar-passo="0"]');
      await pagina.fill('[data-campo="mover"]', '5');
      await pagina.click('[data-aplicar-edicao]');
      await esperarLivre(pagina);
      r = await resumoCorte(pagina);
      const rotulo = await pagina.evaluate(() => window.__fatiador.estado.historico.passos[0].rotulo);
      confere(r.objetos.length === 3 && r.fechados.every(Boolean) && /Z = 25,3 mm/.test(rotulo), `editar o passo move o plano 5 mm ("${rotulo}")`);
      // comando: "2 partes em x" numa peça (agora sem conector)
      await pagina.click('#conteudo-corte [data-corte-conector="nenhum"]');
      await pagina.selectOption('#corte-objeto', '0');
      await pagina.fill('#corte-comando', '2 partes em x');
      await pagina.press('#corte-comando', 'Enter');
      await pagina.waitForTimeout(150);
      r = await resumoCorte(pagina);
      confere(r.plano && r.plano.normal.join() === '1,0,0' && r.naTela === 1, 'comando "2 partes em x" mostra o plano', JSON.stringify(r));
      await pagina.click('#conteudo-corte [data-corte-aplicar]');
      await esperarLivre(pagina);
      r = await resumoCorte(pagina);
      confere(r.objetos.length === 4 && r.fechados.every(Boolean), `comando corta a parte 1 ao meio (${r.objetos.join(', ')})`);
      // exportar
      const baixado = await exportar(pagina, () => pagina.keyboard.press('Control+e'));
      await conferirXml(pagina, baixado.buffer, 'corte');
      const volta = await ler3mf(baixado.buffer, JSZip);
      confere(volta.objetos.length === 4, `3MF exportado com as partes e o pino (${volta.objetos.map((o) => o.nome).join(', ')})`);
      // biscoito em arco (2.1a): esfera de Ø40 cortada ao meio
      await abrirModelo(pagina, arq.esferaStl);
      await pagina.click('#conteudo-corte [data-corte-comando="metade"]');
      await pagina.waitForTimeout(150);
      await pagina.click('#conteudo-corte [data-corte-conector="biscoito"]');
      await pagina.click('#conteudo-corte [data-corte-aplicar]');
      await esperarLivre(pagina);
      r = await resumoCorte(pagina);
      confere(r.objetos.length === 3 && r.fechados.every(Boolean) && /^Biscoito \d+ × 3 mm$/.test(r.objetos[2]),
        `biscoito: esfera cortada ao meio, 2 partes + biscoito solto, fechados (${r.objetos.join(', ')})`, JSON.stringify(r));
      confere(/1 biscoito/.test(await pagina.textContent('#avisos')), 'aviso conta o biscoito');
      await pagina.screenshot({ path: join(RESULTADOS, 'corte-biscoito-pc.png') });
      await pagina.keyboard.press('Escape');
      r = await resumoCorte(pagina);
      confere(!r.ativo && r.naTela === 0, 'Esc sai do corte');
      // pôr de pé: boneco inclinado 6°
      await abrirModelo(pagina, arq.bonecoInclinado);
      await pagina.click('[data-corte-modo="pe"]');
      await pagina.waitForTimeout(150);
      r = await resumoCorte(pagina);
      confere(r.modo === 'pe' && r.apoio && Math.abs(r.apoio.inclinacao - 6) < 0.1 && r.apoio.firme && r.naTela === 1,
        `pôr de pé: acha as solas (inclinação ${r.apoio && r.apoio.inclinacao.toFixed(1)}°, corte ${r.apoio && r.apoio.corte} mm)`, JSON.stringify(r.apoio));
      confere(await visivelNaTela(pagina, '#medidor-pe'), 'medidor de estabilidade no painel');
      confere(await pagina.evaluate(() => window.__fatiador.visualizador.faceDaMesaNaTela()) && await pagina.locator('#dica-face-mesa').count() === 1,
        'pôr de pé: a face que vai para a mesa aparece esbranquiçada');
      await pagina.screenshot({ path: join(RESULTADOS, 'por-de-pe-pc.png') });
      await pagina.click('#conteudo-corte [data-pe-aplicar]');
      await esperarLivre(pagina);
      r = await resumoCorte(pagina);
      const pe = await pagina.evaluate(async () => {
        const { analisarApoio } = await import('./js/oficina/nucleo/corte.js');
        const a = analisarApoio(window.__fatiador.estado.malha, 0);
        return { inclinacao: a.inclinacao, jaFirme: a.jaFirme };
      });
      confere(r.passos.endsWith('por-de-pe') && r.fechados.every(Boolean) && pe.jaFirme && pe.inclinacao < 0.01 && /De pé/.test(await pagina.textContent('#avisos')),
        'aplicar: a peça fica nivelada, firme e fechada', JSON.stringify({ r, pe }));
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();

      // ---- celular: Ferram. → ✂ Plano, toque na perna, ＋ na barrinha, ✂ ----
      const cel = await abrirApp(navegador, base, APARELHOS.s23);
      const pg = cel.pagina;
      await abrirModelo(pg, arq.pernaSapato);
      await pg.evaluate(() => window.__fatiador.visualizador.enquadrar('frente'));
      await abrirAjustes(pg);
      await pg.waitForTimeout(400);
      await pg.locator('#conteudo-corte [data-corte-modo="plano"]').tap();
      await pg.waitForTimeout(400);
      confere(!(await visivelNaTela(pg, '#painel-ferramentas')), 'S23: "Pôr o plano" fecha a folha para tocar na peça');
      const m2 = await naTela(pg, await frente(pg, 20.3));
      await pg.touchscreen.tap(m2.x, m2.y);
      await pg.waitForTimeout(200);
      r = await resumoCorte(pg);
      confere(r.plano && r.barraCorte, 'S23: toque na perna põe o plano', JSON.stringify(r));
      const pequenos = await alvosPequenos(pg);
      confere(pequenos.length === 0, 'S23: barrinha do corte com alvos de 44 px', pequenos.join(', '));
      const cabe = await pg.evaluate(() => [...document.querySelectorAll('#barra-corte > *')].every((el) => { const b = el.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth; }));
      confere(cabe, 'S23: a barrinha do corte cabe inteira na largura da tela');
      const vv = r.valor;
      await pg.locator('#barra-corte [data-corte-mover="1"]').tap();
      await pg.locator('#barra-corte [data-corte-mover="1"]').tap();
      r = await resumoCorte(pg);
      confere(Math.abs(r.valor - vv - 2) < 1e-6, 'S23: ＋ na barrinha sobe 2 mm');
      // arrastar a alça com o dedo
      const cdp = await pg.context().newCDPSession(pg);
      const al = await pg.evaluate(() => { const a = window.__fatiador.visualizador.corte.userData.alca; return [a.x, a.y, a.z]; });
      const pal = await naTela(pg, al);
      const camC = await camera(pg);
      await arrastarDedos(cdp, [[pal.x, pal.y]], [[pal.x, pal.y + 50]]);
      await pg.waitForTimeout(200);
      const r2 = await resumoCorte(pg);
      const camD = await camera(pg);
      confere(r2.valor < r.valor - 1 && dist(camC.p, camD.p) < 1e-6, `S23: arrastar a alça com o dedo desce o plano (${(r2.valor - r.valor).toFixed(1)} mm) sem girar a vista`);
      await pg.screenshot({ path: join(RESULTADOS, 'corte-celular.png') });
      await pg.locator('#barra-corte [data-corte-aplicar]').tap();
      await esperarLivre(pg);
      r = await resumoCorte(pg);
      confere(r.objetos.length === 3 && r.fechados.every(Boolean) && /^Pino/.test(r.objetos[2]), 'S23: ✂ na barrinha corta (com o pino no lugar do biscoito, que não cabe na perna)', JSON.stringify(r.objetos));
      confere(cel.erros.length === 0, 'sem erros no console', cel.erros.join(' | '));
      await cel.contexto.close();
    }

    // ---------------- conectores do corte (2.1b) e tamanho depois do corte (2.1c) ----------------
    console.log('\n[conectores do corte]');
    if (rodar('conectores')) {
      const estadoEncaixes = (pg) => pg.evaluate(() => {
        const f = window.__fatiador, h = f.estado.historico, m = f.estado.malha;
        const passo = [...h.passos.slice(0, h.posicao)].reverse().find((p) => p.tipo === 'cortar');
        const lados = new Map();
        const fechados = m.objetos.map((o) => {
          lados.clear();
          for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
            for (let e = 0; e < 3; e++) { const k = m.indices[t * 3 + e] + ',' + m.indices[t * 3 + (e + 1) % 3]; lados.set(k, (lados.get(k) || 0) + 1); }
          }
          for (const [k, n] of lados) { const [a, b] = k.split(','); if (n !== 1 || lados.get(b + ',' + a) !== 1) return false; }
          return true;
        });
        return {
          objetos: m.objetos.map((o) => o.nome), fechados,
          passos: h.passos.length, rotulo: passo && passo.rotulo,
          manual: !!(passo && Array.isArray(passo.params.conectores)),
          lista: passo && passo.params.conectores, painel: passo && passo.painel && passo.painel.conectores,
          naTela: document.querySelectorAll('#desenho-encaixes [data-conector]').length,
          itens: document.querySelectorAll('#conteudo-encaixes [data-encaixe-escolher]').length,
          visivel: !document.getElementById('conteudo-encaixes').hidden,
        };
      });
      const centroDo = (pg, n) => pg.evaluate((n) => {
        const b = document.querySelector(`#desenho-encaixes [data-conector="${n}"] .forma`).getBoundingClientRect();
        return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
      }, n);
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await abrirModelo(pagina, arq.esferaStl);
      await pagina.keyboard.press('c');
      await pagina.click('#conteudo-corte [data-corte-comando="metade"]');
      await pagina.waitForTimeout(150);
      await pagina.click('#conteudo-corte [data-corte-conector="biscoito"]');
      await pagina.click('#conteudo-corte [data-corte-aplicar]');
      await esperarLivre(pagina);
      let r = await estadoEncaixes(pagina);
      confere(r.visivel && r.naTela === 1 && r.itens === 1 && !r.manual && /Biscoito/.test(r.objetos[2]),
        'depois do corte, o painel mostra a face com o biscoito número 1', JSON.stringify(r));
      await pagina.locator('#desenho-encaixes').scrollIntoViewIfNeeded();
      await pagina.screenshot({ path: join(RESULTADOS, 'conectores-painel-pc.png') });
      // arrastar o 1 com o mouse: vai para o lado (o corte é refeito com a lista)
      const x0 = r.painel[0].x, y0 = r.painel[0].y;
      let c = await centroDo(pagina, 1);
      await pagina.mouse.move(c.x, c.y);
      await pagina.mouse.down();
      for (let k = 1; k <= 6; k++) await pagina.mouse.move(c.x + k, c.y); // de través (o comprimento é em pé), uns 2 mm
      await pagina.mouse.up();
      await esperarLivre(pagina);
      r = await estadoEncaixes(pagina);
      const andou = Math.hypot(r.painel[0].x - x0, r.painel[0].y - y0);
      confere(r.manual && r.lista.length === 1 && andou > 1 && r.painel[0].cabe && r.fechados.every(Boolean) && r.passos === 1 && /1 conector à mão/.test(r.rotulo),
        `arrastar o biscoito no desenho muda o lugar (${andou.toFixed(1)} mm) e refaz o corte, no mesmo passo do histórico`, JSON.stringify(r));
      // escolher o 1, trocar para pino, girar não aparece no pino
      await pagina.click('#conteudo-encaixes [data-encaixe-escolher="1"]');
      confere(await pagina.locator('#ajustes-encaixe').count() === 1, 'tocar no item mostra os ajustes do conector');
      await pagina.click('#ajustes-encaixe [data-encaixe-girar="90"]');
      await esperarLivre(pagina);
      r = await estadoEncaixes(pagina);
      confere(Math.abs(r.lista[0].ang - Math.PI / 2) < 1e-3 && r.painel[0].ang === r.lista[0].ang && r.fechados.every(Boolean), `girar 90° o biscoito (${r.painel[0].cabe ? 'cabe' : 'agora não cabe: fica vermelho'})`, JSON.stringify(r.painel));
      await pagina.click('#ajustes-encaixe [data-encaixe-tipo="pino"]');
      await esperarLivre(pagina);
      r = await estadoEncaixes(pagina);
      confere(r.lista[0].tipo === 'pino' && r.objetos.some((o) => /^Pino Ø5/.test(o)) && r.fechados.every(Boolean), 'trocar o 1 para pino', JSON.stringify(r.objetos));
      // lado chato: o pino vira em D e pode ser girado (etapa 7.1c)
      await pagina.click('#ajustes-encaixe label.interruptor:has(#encaixe-chato)');
      await esperarLivre(pagina);
      r = await estadoEncaixes(pagina);
      confere(r.lista[0].chato === true && r.objetos.some((o) => /^Pino em D Ø5/.test(o)) && r.fechados.every(Boolean), 'lado chato: furo e pino em D, fechados', JSON.stringify(r.objetos));
      await pagina.click('#ajustes-encaixe [data-encaixe-girar="90"]');
      await esperarLivre(pagina);
      r = await estadoEncaixes(pagina);
      confere(Math.abs(r.lista[0].ang - Math.PI / 2) < 1e-3 && r.painel[0].cabe && r.fechados.every(Boolean), 'virar o lado chato 90°', JSON.stringify(r.lista));
      await pagina.locator('#ajustes-encaixe').scrollIntoViewIfNeeded();
      await pagina.screenshot({ path: join(RESULTADOS, 'encaixe-em-d-pc.png') });
      // pino de filamento: só o furo, nada para imprimir; e volta ao pino redondo
      await pagina.click('#ajustes-encaixe [data-encaixe-tipo="fio"]');
      await esperarLivre(pagina);
      r = await estadoEncaixes(pagina);
      confere(r.lista[0].tipo === 'fio' && r.lista[0].L === 12 && r.objetos.length === 2 && r.fechados.every(Boolean), 'pino de filamento: dois furos e nenhuma peça solta', JSON.stringify([r.lista, r.objetos]));
      await pagina.click('#ajustes-encaixe [data-encaixe-tipo="pino"]');
      await esperarLivre(pagina);
      r = await estadoEncaixes(pagina);
      confere(r.lista[0].tipo === 'pino' && !r.lista[0].chato && r.objetos.some((o) => /^Pino Ø5/.test(o)), 'e volta ao pino redondo', JSON.stringify(r.objetos));
      // pôr mais um e tirar
      await pagina.click('#conteudo-encaixes [data-encaixe-por]');
      await esperarLivre(pagina);
      r = await estadoEncaixes(pagina);
      confere(r.lista.length === 2 && r.naTela === 2 && r.painel.every((x) => x.cabe) && r.objetos.length === 4 && r.fechados.every(Boolean), `"＋ Pôr conector" acha um lugar livre (${r.objetos.join(', ')})`, JSON.stringify(r.painel));
      await pagina.click('#ajustes-encaixe [data-encaixe-tirar]');
      await esperarLivre(pagina);
      r = await estadoEncaixes(pagina);
      confere(r.lista.length === 1 && r.objetos.length === 3, 'tirar um conector', JSON.stringify(r.objetos));
      // arrastar para a borda: fica vermelho e de fora, com aviso
      c = await centroDo(pagina, 1);
      const caixa = await pagina.locator('#desenho-encaixes .face').boundingBox();
      await pagina.mouse.move(c.x, c.y);
      await pagina.mouse.down();
      await pagina.mouse.move((c.x + caixa.x + caixa.width) / 2, c.y, { steps: 3 });
      await pagina.mouse.move(caixa.x + caixa.width - 2, c.y, { steps: 3 });
      const vermelho = await pagina.evaluate(() => document.querySelector('#desenho-encaixes [data-conector="1"]').classList.contains('ruim'));
      await pagina.mouse.up();
      await esperarLivre(pagina);
      r = await estadoEncaixes(pagina);
      confere(vermelho && !r.painel[0].cabe && r.objetos.length === 2 && /não coube/.test(await pagina.textContent('#conteudo-encaixes')) && /não coube/.test(await pagina.textContent('#avisos')),
        'arrastado para a borda: fica vermelho, de fora, e avisa', JSON.stringify(r.painel));
      // automático de novo
      await pagina.click('#conteudo-encaixes [data-encaixe-auto]');
      await esperarLivre(pagina);
      r = await estadoEncaixes(pagina);
      confere(!r.manual && r.painel.length === 1 && r.painel[0].tipo === 'biscoito' && r.objetos.length === 3, '"Automático" volta ao biscoito escolhido sozinho', JSON.stringify(r));
      // o painel continua depois de desfazer e refazer
      await pagina.keyboard.press('Control+z');
      await esperarLivre(pagina);
      r = await estadoEncaixes(pagina);
      confere(!r.visivel, 'desfeito o corte, o painel some');
      await pagina.keyboard.press('Control+y');
      await esperarLivre(pagina);
      r = await estadoEncaixes(pagina);
      confere(r.visivel && r.naTela === 1, 'refeito, o painel volta');
      // 2.1c: mudar o tamanho das peças cortadas refaz o corte (conector no tamanho certo)
      const medidaDoSolto = () => pagina.evaluate(() => {
        const f = window.__fatiador, m = f.estado.malha;
        const io = m.objetos.findIndex((o) => /^(Biscoito|Pino)/.test(o.nome));
        const o = m.objetos[io];
        const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
        for (let t = o.primeiroTriangulo * 3; t < (o.primeiroTriangulo + o.numTriangulos) * 3; t++) {
          const v = m.indices[t] * 3;
          for (let e = 0; e < 3; e++) { lo[e] = Math.min(lo[e], m.posicoes[v + e]); hi[e] = Math.max(hi[e], m.posicoes[v + e]); }
        }
        const h = f.estado.historico;
        const passo = [...h.passos.slice(0, h.posicao)].reverse().find((p) => p.tipo === 'cortar');
        return { nome: o.nome, medidas: [0, 1, 2].map((e) => Math.round((hi[e] - lo[e]) * 1000) / 1000).sort((a, b) => a - b), escala: passo.params.escala || null, rotulo: passo.rotulo, passos: h.passos.length, objetos: m.objetos.length };
      });
      const antes = await medidaDoSolto();
      await pagina.evaluate(() => { window.__fatiador.pecas.ligar(true); window.__fatiador.pecas.todas(); });
      await pagina.waitForTimeout(150);
      await pagina.click('[data-pecas-escala="150"]');
      await esperarLivre(pagina);
      let depois = await medidaDoSolto();
      r = await estadoEncaixes(pagina);
      confere(depois.escala && depois.escala.fator === 1.5 && depois.passos === antes.passos && /tamanho 150 %/.test(depois.rotulo) && r.fechados.every(Boolean)
        && /Corte refeito no tamanho novo/.test(await pagina.textContent('#avisos')),
      'tamanho 150 % nas peças cortadas: o corte é refeito no tamanho novo, no mesmo passo', JSON.stringify(depois));
      // o biscoito é escolhido de novo no tamanho final (pode ficar maior), mas sai com as
      // medidas do próprio nome: espessura 3 mm, nada escalado
      const nominal = (d) => { const [C, t] = d.nome.match(/(\d+) × (\d+)/).slice(1).map(Number); return [t, C / 2, C]; };
      confere(/^Biscoito/.test(depois.nome) && depois.medidas.every((x, e) => Math.abs(x - nominal(depois)[e]) < 1e-3) && antes.medidas.every((x, e) => Math.abs(x - nominal(antes)[e]) < 1e-3),
        `o conector sai no tamanho certo, sem escalar (${antes.nome} → ${depois.nome})`, JSON.stringify([antes, depois]));
      await pagina.evaluate(() => window.__fatiador.pecas.todas());
      await pagina.waitForTimeout(100);
      await pagina.click('[data-pecas-escala="100"]');
      await esperarLivre(pagina);
      depois = await medidaDoSolto();
      confere(!depois.escala && !/tamanho/.test(depois.rotulo) && depois.nome === antes.nome && depois.medidas.every((x, e) => Math.abs(x - antes.medidas[e]) < 1e-3), '100 %: o corte volta ao tamanho de antes', JSON.stringify(depois));
      await pagina.evaluate(() => window.__fatiador.pecas.ligar(false));
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();

      // ---- S23: arrastar com o dedo, alvos de 44 px ----
      const cel = await abrirApp(navegador, base, APARELHOS.s23);
      const pg = cel.pagina;
      await abrirModelo(pg, arq.esferaStl);
      await abrirAjustes(pg);
      await pg.waitForTimeout(400);
      await pg.locator('#conteudo-corte [data-corte-comando="metade"]').tap();
      await pg.waitForTimeout(300);
      await abrirAjustes(pg);
      await pg.waitForTimeout(400);
      await pg.locator('#conteudo-corte [data-corte-conector="biscoito"]').tap();
      await pg.locator('#conteudo-corte [data-corte-aplicar]').tap();
      await esperarLivre(pg);
      if (!(await visivelNaTela(pg, '#painel-ferramentas'))) {
        await abrirAjustes(pg);
        await pg.waitForTimeout(400);
      }
      await pg.locator('#desenho-encaixes').scrollIntoViewIfNeeded();
      await pg.waitForTimeout(200);
      r = await estadoEncaixes(pg);
      const xa = r.painel[0].x, ya = r.painel[0].y;
      const cc = await centroDo(pg, 1);
      const cdp = await pg.context().newCDPSession(pg);
      await arrastarDedos(cdp, [[cc.x, cc.y]], [[cc.x + 8, cc.y]]);
      await esperarLivre(pg);
      r = await estadoEncaixes(pg);
      confere(r.manual && Math.hypot(r.painel[0].x - xa, r.painel[0].y - ya) > 1 && r.fechados.every(Boolean), 'S23: arrastar o biscoito com o dedo', JSON.stringify(r.painel));
      await pg.locator('#desenho-encaixes').scrollIntoViewIfNeeded();
      await pg.locator('#conteudo-encaixes [data-encaixe-escolher="1"]').tap();
      await pg.waitForTimeout(200);
      const pequenos = await pg.evaluate(() => {
        const ruins = [];
        for (const el of document.querySelectorAll('#conteudo-encaixes button, #conteudo-encaixes input')) {
          const b = el.getBoundingClientRect();
          if (b.width && b.height && (b.width < 43.5 || b.height < 43.5)) ruins.push(`${el.textContent.trim().slice(0, 20)} ${Math.round(b.width)}x${Math.round(b.height)}`);
        }
        return ruins;
      });
      confere(pequenos.length === 0, 'S23: botões do painel de conectores com 44 px', pequenos.join(', '));
      await pg.screenshot({ path: join(RESULTADOS, 'conectores-celular.png') });
      // 2.1c no S23: 80 % nas peças cortadas refaz o corte com os conectores postos à mão
      await pg.evaluate(() => { window.__fatiador.pecas.ligar(true); window.__fatiador.pecas.todas(); window.__fatiador.pecas.escalar([0.8, 0.8, 0.8]); });
      await esperarLivre(pg);
      const s23 = await pg.evaluate(() => {
        const h = window.__fatiador.estado.historico;
        const passo = [...h.passos.slice(0, h.posicao)].reverse().find((p) => p.tipo === 'cortar');
        return { escala: passo.params.escala, manual: Array.isArray(passo.params.conectores), cabe: passo.painel.conectores.map((c) => c.cabe) };
      });
      r = await estadoEncaixes(pg);
      confere(s23.escala && s23.escala.fator === 0.8 && s23.manual && r.fechados.every(Boolean), 'S23: tamanho 80 % refaz o corte com os conectores postos à mão', JSON.stringify(s23));
      confere(cel.erros.length === 0, 'sem erros no console', cel.erros.join(' | '));
      await cel.contexto.close();
    }

    // ---------------- ímã (2.5a) ----------------
    console.log('\n[ímã]');
    if (rodar('ímã')) {
      const estadoIma = (pg) => pg.evaluate(() => {
        const f = window.__fatiador, h = f.estado.historico, m = f.estado.malha;
        const passo = [...h.passos.slice(0, h.posicao)].reverse().find((p) => p.tipo === 'cortar');
        return {
          objetos: m.objetos.map((o) => o.nome), rotulo: passo && passo.rotulo, ima: passo && passo.params.ima,
          lista: passo && passo.params.conectores, painel: passo && passo.painel && passo.painel.conectores,
          imasNaTela: document.querySelectorAll('#desenho-encaixes .forma .ima').length,
        };
      });
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await abrirModelo(pagina, arq.esferaStl);
      await pagina.keyboard.press('c');
      await pagina.click('#conteudo-corte [data-corte-comando="metade"]');
      await pagina.waitForTimeout(150);
      await pagina.click('#conteudo-corte [data-corte-conector="ima"]');
      confere(await pagina.getAttribute('#conteudo-corte [data-corte-ima-tamanho="8x3"]', 'aria-pressed') === 'true' && await pagina.locator('#corte-ima-altura').count() === 1,
        'escolher "Ímã" mostra os tamanhos (8 × 3 já marcado) e os campos Ø e altura');
      await pagina.click('#conteudo-corte [data-corte-ima-tamanho="8x2"]');
      confere(await pagina.inputValue('#corte-ima-altura') === '2', 'tocar em "8 × 2" muda a altura para 2 mm');
      await pagina.click('#conteudo-corte [data-corte-aplicar]');
      await esperarLivre(pagina);
      let r = await estadoIma(pagina);
      confere(r.objetos.length === 2 && r.ima && r.ima.altura === 2 && r.painel.length >= 1 && r.painel.every((c) => c.tipo === 'ima' && c.H === 2) && /com ímã/.test(r.rotulo) && r.imasNaTela === r.painel.length,
        'cortar com ímã: só as duas partes (o ímã não é impresso), o painel mostra os ímãs e o histórico diz "com ímã"', JSON.stringify(r));
      confere(/marque com caneta/.test(await pagina.textContent('#avisos')), 'avisa como colar sem errar o polo');
      // no painel: o 1 vira biscoito e volta a ímã
      await pagina.click('#conteudo-encaixes [data-encaixe-escolher="1"]');
      await pagina.click('#ajustes-encaixe [data-encaixe-tipo="biscoito"]');
      await esperarLivre(pagina);
      r = await estadoIma(pagina);
      confere(r.lista[0].tipo === 'biscoito' && r.objetos.some((o) => /Biscoito/.test(o)), 'no painel, o ímã 1 vira biscoito', JSON.stringify(r.objetos));
      await pagina.click('#ajustes-encaixe [data-encaixe-tipo="ima"]');
      await esperarLivre(pagina);
      r = await estadoIma(pagina);
      confere(r.lista[0].tipo === 'ima' && r.lista[0].D === 8 && r.lista[0].H === 3 && await pagina.locator('#encaixe-altura').count() === 1 && r.objetos.length === 2, 'e volta a ímã (8 × 3), com o campo da altura', JSON.stringify(r.lista));
      await pagina.screenshot({ path: join(RESULTADOS, 'ima-painel-pc.png') });
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();
    }

    // ---------------- emenda com perfil (2.5b) ----------------
    console.log('\n[emenda]');
    if (rodar('emenda')) {
      const estadoEmenda = (pg) => pg.evaluate(() => {
        const f = window.__fatiador, h = f.estado.historico, m = f.estado.malha;
        const passo = [...h.passos.slice(0, h.posicao)].reverse().find((p) => p.tipo === 'cortar');
        return {
          objetos: m.objetos.map((o) => o.nome), rotulo: passo && passo.rotulo, emenda: passo && passo.params.emenda,
          biscoito: passo && passo.params.biscoito, perfis: passo && passo.painel && passo.painel.perfis,
          perfisNaTela: document.querySelectorAll('#desenho-encaixes .perfil').length,
        };
      });
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await abrirModelo(pagina, arq.esferaStl);
      await pagina.keyboard.press('c');
      await pagina.click('#conteudo-corte [data-corte-comando="metade"]');
      await pagina.waitForTimeout(150);
      confere(await pagina.getAttribute('#conteudo-corte [data-corte-emenda="reta"]', 'aria-pressed') === 'true' && await pagina.locator('#rotulo-conector').count() === 1,
        'a emenda começa "Reta", com a escolha do conector');
      await pagina.click('#conteudo-corte [data-corte-emenda="andorinha"]');
      confere(await pagina.locator('#rotulo-conector').count() === 0 && await pagina.locator('#corte-emenda-altura').count() === 1 && await pagina.locator('#conteudo-corte [data-corte-emenda-girar]').count() === 1,
        '"Andorinha" esconde o conector e mostra a altura (auto) e o "Girar 90°"');
      await pagina.click('#conteudo-corte [data-corte-aplicar]');
      await esperarLivre(pagina);
      let r = await estadoEmenda(pagina);
      confere(r.objetos.length === 2 && r.emenda && r.emenda.tipo === 'andorinha' && !r.biscoito && r.perfis && r.perfis.length === 1 && /com rabo de andorinha/.test(r.rotulo) && r.perfisNaTela === 1,
        'cortar com rabo de andorinha: duas partes, sem conector, o histórico diz "com rabo de andorinha" e o painel desenha o dente', JSON.stringify(r));
      await pagina.screenshot({ path: join(RESULTADOS, 'emenda-painel-pc.png') });
      // desfaz e corta com degrau girado, altura 4 mm
      await pagina.keyboard.press('Control+z');
      await esperarLivre(pagina);
      await pagina.keyboard.press('c');
      await pagina.click('#conteudo-corte [data-corte-comando="metade"]');
      await pagina.waitForTimeout(150);
      await pagina.click('#conteudo-corte [data-corte-emenda="degrau"]');
      await pagina.fill('#corte-emenda-altura', '4');
      await pagina.press('#corte-emenda-altura', 'Enter');
      await pagina.click('#conteudo-corte [data-corte-emenda-girar]');
      confere(await pagina.getAttribute('#conteudo-corte [data-corte-emenda-girar]', 'aria-pressed') === 'true', '"Girar 90°" fica marcado');
      await pagina.click('#conteudo-corte [data-corte-aplicar]');
      await esperarLivre(pagina);
      r = await estadoEmenda(pagina);
      confere(r.objetos.length === 2 && r.emenda && r.emenda.tipo === 'degrau' && r.emenda.altura === 4 && r.emenda.giro === 90 && r.perfis.length === 1 && r.perfis[0].h === 4 && /com degrau/.test(r.rotulo),
        'cortar com degrau de 4 mm girado 90°', JSON.stringify(r));
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();
      // S23: a escolha da emenda cabe na folha, com alvos de 44 px, e o corte sai
      const cel = await abrirApp(navegador, base, APARELHOS.s23);
      const pg = cel.pagina;
      await abrirModelo(pg, arq.esferaStl);
      await abrirAjustes(pg);
      await pg.waitForTimeout(400);
      await pg.evaluate(() => document.querySelector('#conteudo-corte [data-corte-comando="metade"]').click());
      await pg.waitForTimeout(300);
      await abrirAjustes(pg);
      await pg.locator('#conteudo-corte [data-corte-emenda="andorinha"]').tap();
      await pg.waitForTimeout(200);
      const caixas = await pg.evaluate(() => [...document.querySelectorAll('#conteudo-corte [data-corte-emenda], #conteudo-corte [data-corte-emenda-girar]')].map((el) => { const b = el.getBoundingClientRect(); return { l: b.left, r: b.right, h: b.height, w: innerWidth }; }));
      confere(caixas.length === 4 && caixas.every((b) => b.l >= 0 && b.r <= b.w && b.h >= 44), 'S23: Reta / Degrau / Andorinha e "Girar 90°" cabem na folha, com 44 px', JSON.stringify(caixas));
      await pg.locator('#conteudo-corte [data-corte-emenda="andorinha"]').scrollIntoViewIfNeeded();
      await pg.screenshot({ path: join(RESULTADOS, 'emenda-celular.png') });
      await pg.evaluate(() => document.querySelector('#conteudo-corte [data-corte-aplicar]').click());
      await esperarLivre(pg);
      r = await estadoEmenda(pg);
      confere(r.objetos.length === 2 && r.perfis && r.perfis.length === 1, 'S23: corta com rabo de andorinha', JSON.stringify(r));
      confere(cel.erros.length === 0, 'S23: sem erros no console', cel.erros.join(' | '));
      await cel.contexto.close();
    }

    // ---------------- tala (2.5c) ----------------
    console.log('\n[tala]');
    if (rodar('tala')) {
      const estadoTala = (pg) => pg.evaluate(() => {
        const f = window.__fatiador, h = f.estado.historico, m = f.estado.malha;
        const passo = [...h.passos.slice(0, h.posicao)].reverse().find((p) => p.tipo === 'cortar');
        return {
          objetos: m.objetos.map((o) => o.nome), rotulo: passo && passo.rotulo, tala: passo && passo.params.tala,
          talas: passo && passo.painel && passo.painel.talas, talasNaTela: document.querySelectorAll('#desenho-encaixes .tala').length,
        };
      });
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await abrirModelo(pagina, arq.placaFina);
      await pagina.keyboard.press('c');
      await pagina.click('#conteudo-corte [data-corte-comando="metade"]');
      await pagina.waitForTimeout(150);
      // a metade da placa (80 × 4 × 40) é em X: muda para Z (a altura)
      await pagina.click('#conteudo-corte [data-corte-eixo="z"]');
      await pagina.waitForTimeout(150);
      await pagina.check('#corte-tala');
      confere(await pagina.isChecked('#corte-tala') && /lado reto/.test(await pagina.textContent('#conteudo-corte')), 'marcar "Tala por fora" explica onde ela vai');
      await pagina.click('#conteudo-corte [data-corte-aplicar]');
      await esperarLivre(pagina);
      const r = await estadoTala(pagina);
      confere(r.tala && r.talas && r.talas.length === 1 && r.talas[0].rebaixada && r.objetos.some((o) => /^Tala \d/.test(o)) && /com biscoito e tala/.test(r.rotulo) && r.talasNaTela === 1,
        'cortar a placa fina: a tala sai rebaixada, como peça solta, o histórico diz "e tala" e o painel desenha a tala', JSON.stringify(r));
      confere(/A emenda fica com a tala/.test(await pagina.textContent('#avisos')), 'o aviso diz que o biscoito não coube e a emenda fica com a tala');
      await pagina.screenshot({ path: join(RESULTADOS, 'tala-pc.png') });
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();
      // S23: o "Tala por fora" com alvo de 44 px na folha
      const cel = await abrirApp(navegador, base, APARELHOS.s23);
      const pg = cel.pagina;
      await abrirModelo(pg, arq.placaFina);
      await abrirAjustes(pg);
      await pg.waitForTimeout(400);
      await pg.evaluate(() => document.querySelector('#conteudo-corte [data-corte-comando="metade"]').click());
      await pg.waitForTimeout(300);
      await abrirAjustes(pg);
      await pg.locator('.campo-tala').scrollIntoViewIfNeeded();
      await pg.locator('.campo-tala').tap();
      await pg.waitForTimeout(200);
      const caixa = await pg.evaluate(() => { const b = document.querySelector('.campo-tala').getBoundingClientRect(); return { h: b.height, l: b.left, r: b.right, w: innerWidth }; });
      confere(await pg.isChecked('#corte-tala') && caixa.h >= 44 && caixa.l >= 0 && caixa.r <= caixa.w, 'S23: tocar em "Tala por fora" marca (alvo de 44 px)', JSON.stringify(caixa));
      confere(cel.erros.length === 0, 'S23: sem erros no console', cel.erros.join(' | '));
      await cel.contexto.close();
    }

    // ---------------- perfis de folga (2.2a) ----------------
    console.log('\n[perfis de folga]');
    if (rodar('folga')) {
      const doCorte = (pg) => pg.evaluate(() => {
        const f = window.__fatiador, h = f.estado.historico;
        const passo = [...h.passos.slice(0, h.posicao)].reverse().find((p) => p.tipo === 'cortar');
        return passo && { folga: (passo.params.biscoito || passo.params.pino || {}).folga, perfil: passo.params.perfil, rotulo: passo.rotulo, passos: h.passos.length };
      });
      const perfis = (pg) => pg.evaluate(() => JSON.parse(JSON.stringify(window.__fatiador.estado.folgas)));
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await abrirModelo(pagina, arq.esferaStl);
      await pagina.keyboard.press('c');
      await pagina.click('#conteudo-corte [data-corte-comando="metade"]');
      await pagina.waitForTimeout(150);
      await pagina.click('#conteudo-corte [data-corte-conector="biscoito"]');
      let txt = await pagina.locator('#corte-perfil-folga option:checked').textContent();
      confere(txt === 'Pelo filamento: Multifila · 0,15 mm', 'no corte, a folga vem do perfil do filamento (Multifila, 0,15 mm)', txt);
      await pagina.click('#conteudo-corte [data-folga-perfis]');
      confere(await pagina.locator('#perfis-folga .perfil-folga').count() === 2 && /Voolt3D/.test(await pagina.textContent('#perfis-folga')), '"Perfis…" mostra Multifila e Voolt3D');
      // Voolt3D com 0,25 e ligado ao filamento 1
      await pagina.fill('#perfis-folga [data-perfil-folga="voolt3d"]', '0.25');
      await pagina.press('#perfis-folga [data-perfil-folga="voolt3d"]', 'Tab');
      await pagina.selectOption('#perfis-folga [data-filamento-perfil="1"]', 'voolt3d');
      await pagina.waitForTimeout(100);
      let d = await perfis(pagina);
      txt = await pagina.locator('#corte-perfil-folga option:checked').textContent();
      confere(d.perfis[1].folga === 0.25 && d.porFilamento[1] === 'voolt3d' && txt === 'Pelo filamento: Voolt3D · 0,25 mm', 'mudar a folga do Voolt3D e ligar o filamento 1 a ele', JSON.stringify([d, txt]));
      await pagina.click('#conteudo-corte [data-corte-aplicar]');
      await esperarLivre(pagina);
      let r = await doCorte(pagina);
      confere(r && r.folga === 0.25 && r.perfil === 'voolt3d' && /folga 0,25 mm/.test(r.rotulo), 'o corte usa a folga do Voolt3D e guarda o perfil na receita', JSON.stringify(r));
      // a folga do perfil muda: o painel oferece refazer o corte
      await pagina.keyboard.press('c');
      await pagina.waitForTimeout(150);
      if (!(await pagina.locator('#perfis-folga').count())) {
        await pagina.click('#conteudo-corte [data-corte-comando="metade"]');
        await pagina.waitForTimeout(150);
      }
      if (!(await pagina.locator('#perfis-folga').count())) await pagina.click('#conteudo-corte [data-folga-perfis]');
      await pagina.fill('#perfis-folga [data-perfil-folga="voolt3d"]', '0.2');
      await pagina.press('#perfis-folga [data-perfil-folga="voolt3d"]', 'Tab');
      await pagina.waitForTimeout(100);
      const oferta = await pagina.locator('#perfis-folga [data-folga-atualizar]').count();
      await pagina.click('#perfis-folga [data-folga-atualizar]');
      await esperarLivre(pagina);
      const r2 = await doCorte(pagina);
      confere(oferta === 1 && r2.folga === 0.2 && r2.passos === r.passos && /1 corte refeito|Corte refeito/.test(await pagina.textContent('#avisos'))
        && await pagina.locator('#perfis-folga [data-folga-atualizar]').count() === 0,
      'folga do perfil mudou: "Usar a folga dos perfis em todos os cortes" refaz o corte no mesmo passo', JSON.stringify(r2));
      // novo perfil, renomear e apagar
      await pagina.click('#perfis-folga [data-perfil-novo]');
      await pagina.waitForTimeout(100);
      await pagina.fill('#perfis-folga [data-perfil-nome="novo-filamento"]', 'Multifila PETG');
      await pagina.press('#perfis-folga [data-perfil-nome="novo-filamento"]', 'Enter');
      await pagina.waitForTimeout(100);
      d = await perfis(pagina);
      confere(d.perfis.length === 3 && d.perfis[2].nome === 'Multifila PETG', 'novo perfil e renomear', JSON.stringify(d.perfis));
      await pagina.click('#perfis-folga [data-perfil-apagar="novo-filamento"]');
      await pagina.waitForTimeout(100);
      d = await perfis(pagina);
      confere(d.perfis.length === 2, 'apagar um perfil', JSON.stringify(d.perfis));
      // escolher um perfil fixo na lista
      if (!(await pagina.locator('#conteudo-corte [data-corte-conector="biscoito"]').count())) {
        await pagina.evaluate(() => window.__fatiador.corte.ligar('plano'));
        await pagina.click('#conteudo-corte [data-corte-comando="metade"]');
        await pagina.waitForTimeout(150);
      }
      await pagina.selectOption('#corte-perfil-folga', 'multifila');
      txt = await pagina.locator('#corte-perfil-folga option:checked').textContent();
      confere(txt === 'Multifila · 0,15 mm' && /0,15 mm por lado/.test(await pagina.getAttribute('#conteudo-corte [data-corte-conector="biscoito"]', 'title')), 'escolher o perfil na linha "Folga"', txt);
      await pagina.screenshot({ path: join(RESULTADOS, 'folga-perfis-pc.png') });
      // guardados: voltam depois de recarregar
      await pagina.reload();
      await pagina.waitForFunction(() => document.documentElement.dataset.pronto === 'sim' && window.__fatiador);
      d = await perfis(pagina);
      const op = await pagina.evaluate(() => window.__fatiador.estado.corte.opcoes.perfilFolga);
      confere(d.perfis[1].folga === 0.2 && d.porFilamento[1] === 'voolt3d' && op === 'multifila', 'perfis e escolha guardados no aparelho (voltam ao recarregar)', JSON.stringify([d, op]));
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));

      // ---- 2.2b: placa de teste de folga (sem modelo aberto) ----
      await pagina.waitForSelector('#dialogo-confirmar[open]', { timeout: 30000 }); // "Continuar de onde parou?"
      await pagina.keyboard.press('Escape');
      await pagina.waitForSelector('#dialogo-confirmar[open]', { state: 'detached', timeout: 30000 });
      if (!(await pagina.locator('#conteudo-corte [data-folga-perfis]').count())) await pagina.evaluate(() => window.__fatiador.corte.sair && window.__fatiador.corte.sair());
      await pagina.waitForTimeout(150);
      await pagina.click('#aba-encaixar');
      await pagina.click('#fita [data-ferramenta="folga"]');
      confere(await pagina.isVisible('#perfis-folga'), 'os perfis de folga aparecem em Encaixar › Folgas mesmo sem peça aberta');
      await pagina.click('#fita [data-ferramenta="teste"]');
      await pagina.selectOption('#placa-de-teste #placa-perfil', 'voolt3d');
      await pagina.click('#placa-de-teste [data-placa-abrir]');
      await esperarCarregar(pagina, 'Placa_de_teste_de_folga_Voolt3D.3mf');
      await esperarLivre(pagina);
      const placa = await pagina.evaluate(() => {
        const m = window.__fatiador.estado.malha;
        const lados = new Map();
        const fechados = m.objetos.map((o) => {
          lados.clear();
          for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
            for (let e = 0; e < 3; e++) { const k = m.indices[t * 3 + e] + ',' + m.indices[t * 3 + (e + 1) % 3]; lados.set(k, (lados.get(k) || 0) + 1); }
          }
          for (const [k, n] of lados) { const [a, b] = k.split(','); if (n !== 1 || lados.get(b + ',' + a) !== 1) return false; }
          return true;
        });
        const a = document.getElementById('aviso-malha');
        return { objetos: m.objetos.map((o) => o.nome), partes: m.objetos[0].partes.map((p) => p.nome), fechados, aviso: a && !a.hidden ? a.textContent.trim().slice(0, 120) : '' };
      });
      confere(placa.objetos.length === 5 && placa.objetos[0] === 'Placa de teste de folga · Voolt3D' && /Biscoito 16/.test(placa.objetos[1]) && /^Pino Ø5/.test(placa.objetos[2]) && /^Pino em D Ø4/.test(placa.objetos[3]) && /^Bola do pescoço Ø8/.test(placa.objetos[4])
        && placa.partes.join() === 'Placa,Números' && placa.fechados.every(Boolean) && !placa.aviso,
      '"Abrir a placa": placa de teste do Voolt3D com números, biscoito, pino, pino em D e bola do pescoço soltos, malha fechada e sem aviso', JSON.stringify(placa));
      await pagina.screenshot({ path: join(RESULTADOS, 'folga-placa-pc.png') });
      // qual encaixou melhor: 0,20 vai para o perfil, com a data do teste
      if (!(await pagina.locator('#perfis-folga').count())) await pagina.click('#conteudo-corte [data-folga-perfis]');
      await pagina.click('#placa-de-teste [data-placa-resultado="0.2"]');
      await pagina.waitForTimeout(100);
      d = await perfis(pagina);
      confere(d.perfis[1].folga === 0.2 && d.perfis[1].testado > 0 && /testado na placa em/.test(await pagina.textContent('#perfis-folga')) && /Voolt3D: folga de 0,20 mm, testada na placa/.test(await pagina.textContent('#avisos')),
        '"qual encaixou melhor": a folga vai para o perfil, marcado como testado', JSON.stringify(d.perfis));
      // a placa exporta como um 3MF normal
      const arqPlaca = await exportar(pagina, () => pagina.keyboard.press('Control+e'));
      confere(/Placa_de_teste_de_folga_Voolt3D.*\.3mf$/.test(arqPlaca.nome) && arqPlaca.buffer.length > 1000, `exporta a placa (${arqPlaca.nome})`);
      // com a configuração da A1: sem ela o Bambu abre "só a geometria" e deixa as peças fora da placa (v0.1.28)
      const zipPlaca = await JSZip.loadAsync(arqPlaca.buffer);
      const cfgPlaca = zipPlaca.file('Metadata/project_settings.config') ? JSON.parse(await zipPlaca.file('Metadata/project_settings.config').async('string')) : null;
      confere(cfgPlaca && cfgPlaca.printer_model === 'Bambu Lab A1', 'a placa exportada leva a configuração da A1 (o Bambu abre o projeto inteiro, com as peças na placa)', cfgPlaca ? cfgPlaca.printer_model : 'sem configuração');
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();

      // ---- S23: alvos de 44 px nos perfis ----
      const cel = await abrirApp(navegador, base, APARELHOS.s23);
      const pg = cel.pagina;
      await abrirModelo(pg, arq.esferaStl);
      await abrirAjustes(pg);
      await pg.waitForTimeout(400);
      await pg.locator('#conteudo-corte [data-corte-comando="metade"]').tap();
      await pg.waitForTimeout(300);
      await abrirAjustes(pg);
      await pg.waitForTimeout(400);
      await pg.locator('#conteudo-corte [data-folga-perfis]').tap();
      await pg.waitForTimeout(200);
      await pg.locator('#perfis-folga').scrollIntoViewIfNeeded();
      const pequenos = await pg.evaluate(() => {
        const ruins = [];
        for (const el of document.querySelectorAll('.linha-folga button, .linha-folga select, #perfis-folga button, #perfis-folga input, #perfis-folga select')) {
          const b = el.getBoundingClientRect();
          if (b.width && b.height && (b.width < 43.5 || b.height < 43.5)) ruins.push(`${(el.textContent || el.value || '').trim().slice(0, 20)} ${Math.round(b.width)}x${Math.round(b.height)}`);
        }
        return ruins;
      });
      confere(pequenos.length === 0 && await pg.locator('#perfis-folga .perfil-folga').count() === 2, 'S23: perfis de folga com alvos de 44 px', pequenos.join(', '));
      await pg.screenshot({ path: join(RESULTADOS, 'folga-perfis-celular.png') });
      confere(cel.erros.length === 0, 'sem erros no console', cel.erros.join(' | '));
      await cel.contexto.close();
    }

    // ---------------- sugestões de corte e separar isto (etapa 2.3) ----------------
    console.log('\n[sugestões de corte e separar isto]');
    if (rodar('sugest')) {
      const estadoCorte = (pg) => pg.evaluate(() => {
        const f = window.__fatiador, m = f.estado.malha, c = f.estado.corte;
        const fechados = m.objetos.map((o) => {
          const lados = new Map();
          for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
            for (let e = 0; e < 3; e++) {
              const k = m.indices[t * 3 + e] * 4194304 + m.indices[t * 3 + (e + 1) % 3];
              lados.set(k, (lados.get(k) || 0) + 1);
            }
          }
          for (const [k, n] of lados) { const a = Math.floor(k / 4194304), b = k % 4194304; if (n !== 1 || lados.get(b * 4194304 + a) !== 1) return false; }
          return true;
        });
        const caixas = m.objetos.map((o) => {
          let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
          for (let k = o.primeiroTriangulo * 3; k < (o.primeiroTriangulo + o.numTriangulos) * 3; k++) for (let e = 0; e < 3; e++) { const x = m.posicoes[m.indices[k] * 3 + e]; lo[e] = Math.min(lo[e], x); hi[e] = Math.max(hi[e], x); }
          return { min: lo, max: hi };
        });
        return {
          objetos: m.objetos.length, fechados, caixas,
          sugestoes: c.sugestoes ? c.sugestoes.map((x) => ({ z: x.plano.origem[2], eixo: x.eixo, texto: x.texto })) : null,
          marcadas: c.marcadas, plano: c.plano, planos: c.planos ? c.planos.length : 0,
          limite: c.limite, separar: c.separar, contornos: c.secao ? c.secao.contornos : null,
          selecao: f.estado.sel.resumo ? f.estado.sel.resumo.triangulos : 0,
          ferramenta: f.estado.sel.opcoes.ferramenta, pincel: f.estado.sel.opcoes.pincel,
          passos: f.estado.historico.passos.map((p) => p.tipo + ':' + p.rotulo),
          lista: document.querySelectorAll('#lista-sugestoes li').length,
          cursor: !document.getElementById('pincel-cursor').hidden ? Number(document.querySelector('#pincel-cursor circle').getAttribute('r')) : 0,
        };
      });
      const esperarLivre = (pg) => pg.waitForFunction(() => !window.__fatiador.estado.ocupado, null, { timeout: 60000 });
      // --- PC de 4 GB: sugestões ---
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await abrirModelo(pagina, arq.bonecoRedondo);
      await pagina.keyboard.press('c');
      await pagina.click('#conteudo-corte [data-corte-sugerir]');
      await pagina.waitForTimeout(100);
      await esperarLivre(pagina);
      let r = await estadoCorte(pagina);
      confere(r.sugestoes && r.sugestoes.length >= 2 && r.lista === r.sugestoes.length, `"Sugerir cortes" lista ${r.sugestoes && r.sugestoes.length} sugestões`, JSON.stringify(r.sugestoes));
      const z0 = r.caixas[0].min[2];
      confere(r.sugestoes[0].eixo === 'z' && Math.abs(r.sugestoes[0].z - z0 - 76) < 1.5 && Math.abs(r.sugestoes[1].z - z0 - 45) < 1.5, `1ª no pescoço (${(r.sugestoes[0].z - z0).toFixed(1)} mm) e 2ª na cintura (${(r.sugestoes[1].z - z0).toFixed(1)} mm)`);
      confere(r.plano && r.marcadas.join() === '0' && r.contornos === 1, 'a 1ª já fica no plano, com a seção');
      await pagina.check('#sugestao-1');
      r = await estadoCorte(pagina);
      confere(!r.plano && r.planos === 2, 'marcar a 2ª: dois planos para cortar juntos');
      await pagina.screenshot({ path: join(RESULTADOS, 'sugestoes-pc.png') });
      await pagina.click('#conteudo-corte [data-corte-aplicar]');
      await pagina.waitForTimeout(100);
      await esperarLivre(pagina);
      r = await estadoCorte(pagina);
      confere(r.objetos >= 3 && r.fechados.every(Boolean), `cortado nas duas sugestões: ${r.objetos} objetos, todos fechados`);
      confere(/cortar/.test(r.passos[r.passos.length - 1]), 'o corte entra no histórico (receita)');
      await pagina.keyboard.press('Control+z');
      await esperarLivre(pagina);
      r = await estadoCorte(pagina);
      confere(r.objetos === 1, 'Ctrl+Z desfaz o corte');
      // "Ajustar" deixa só uma no plano
      await pagina.keyboard.press('c');
      if (!(await pagina.locator('#lista-sugestoes li').count())) { await pagina.click('#conteudo-corte [data-corte-sugerir]'); await pagina.waitForTimeout(100); await esperarLivre(pagina); }
      await pagina.click('#conteudo-corte [data-sugestao-ajustar="1"]');
      r = await estadoCorte(pagina);
      confere(r.plano && r.marcadas.join() === '1' && Math.abs(r.plano.origem[2] - z0 - 45) < 1.5, '"Ajustar" põe só a 2ª no plano');
      await pagina.keyboard.press('Escape');

      // --- PC de 4 GB: pincel e separar isto na calça ---
      await abrirModelo(pagina, arq.calca);
      await pagina.evaluate(() => window.__fatiador.visualizador.enquadrar('frente'));
      await pagina.waitForTimeout(150);
      await pagina.keyboard.press('b');
      r = await estadoCorte(pagina);
      confere(r.ferramenta === 'pincel', 'B liga o pincel de seleção');
      await pagina.keyboard.press(']');
      await pagina.keyboard.press(']');
      r = await estadoCorte(pagina);
      confere(r.pincel === 8, `] aumenta o pincel (6 → ${r.pincel} mm)`);
      // pinta a frente da perna da esquerda (x 0–10, y = 0), de baixo até z ≈ 8 mm
      const cx = await pagina.evaluate(() => { const m = window.__fatiador.estado.malha, p = m.posicoes; let lo = [Infinity, Infinity, Infinity]; for (let v = 0; v < p.length / 3; v++) for (let e = 0; e < 3; e++) lo[e] = Math.min(lo[e], p[v * 3 + e]); return lo; });
      const pt = (x, z) => naTela(pagina, [cx[0] + x, cx[1], cx[2] + z]);
      const a1 = await pt(5, 1), a2 = await pt(5, 8), a3 = await pt(2, 4), a4 = await pt(8, 4);
      await pagina.evaluate(() => document.querySelectorAll('.aviso-rapido').forEach((x) => x.remove())); // os avisos não cobrem a peça
      await pagina.mouse.move(a1.x, a1.y);
      await pagina.waitForTimeout(50);
      r = await estadoCorte(pagina);
      confere(r.cursor > 2, `o círculo do pincel aparece com o mouse em cima (${r.cursor && r.cursor.toFixed(1)} px)`);
      await pagina.mouse.down();
      for (let k = 1; k <= 8; k++) await pagina.mouse.move(a1.x + (a2.x - a1.x) * k / 8, a1.y + (a2.y - a1.y) * k / 8);
      await pagina.mouse.up();
      await pagina.mouse.move(a3.x, a3.y);
      await pagina.mouse.down();
      for (let k = 1; k <= 8; k++) await pagina.mouse.move(a3.x + (a4.x - a3.x) * k / 8, a3.y + (a4.y - a3.y) * k / 8);
      await pagina.mouse.up();
      r = await estadoCorte(pagina);
      confere(r.selecao > 0 && r.passos.filter((p) => /Pincel/.test(p)).length === 2, `dois traços do pincel: ${r.selecao} triângulos, dois passos no histórico`);
      const pegouOutra = await pagina.evaluate(() => { const f = window.__fatiador, m = f.estado.malha, s = f.estado.sel.mascara; let lo = Infinity; for (let v = 0; v < m.posicoes.length / 3; v++) lo = Math.min(lo, m.posicoes[v * 3]); for (let t = 0; t < s.length; t++) if (s[t]) { for (let e = 0; e < 3; e++) if (m.posicoes[m.indices[t * 3 + e] * 3] > lo + 12) return true; } return false; });
      confere(!pegouOutra, 'o pincel não pegou a outra perna nem atravessou a peça');
      await pagina.click('#conteudo-selecao [data-separar-isto]');
      await pagina.waitForTimeout(100);
      await esperarLivre(pagina);
      r = await estadoCorte(pagina);
      confere(r.plano && r.limite && r.separar && r.contornos === 1, `"Separar isto" põe o plano só no contorno da perna (${r.separar && Math.round(r.separar.dentro * 100)} % da parte marcada)`, JSON.stringify(r.plano));
      confere(r.plano && Math.abs(Math.abs(r.plano.normal[2]) - 1) < 0.1, 'o plano sai deitado (corta a perna na altura)');
      await pagina.screenshot({ path: join(RESULTADOS, 'separar-isto-pc.png') });
      await pagina.click('#conteudo-corte [data-corte-aplicar]');
      await pagina.waitForTimeout(100);
      await esperarLivre(pagina);
      r = await estadoCorte(pagina);
      const corpo = r.caixas.reduce((a, b) => ((b.max[2] - b.min[2]) > (a.max[2] - a.min[2]) ? b : a));
      confere(r.objetos >= 2 && r.fechados.every(Boolean), `perna separada: ${r.objetos} objetos, todos fechados`);
      confere(corpo.max[2] - corpo.min[2] > 34, 'a outra perna ficou inteira no corpo (35 mm de altura)');
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();

      // --- S23 Ultra: S Pen (pressão e prévia no ar) e toque ---
      const cel = await abrirApp(navegador, base, APARELHOS.s23);
      const pg = cel.pagina;
      await abrirModelo(pg, arq.calca);
      await pg.evaluate(() => { window.__fatiador.visualizador.enquadrar('frente'); window.__fatiador.mudarOpcaoSelecao ? 0 : 0; });
      await pg.waitForTimeout(150);
      await pg.locator('#fita [data-ferramenta="marcador"]').tap();
      r = await estadoCorte(pg);
      confere(r.ferramenta === 'pincel', 'S23: o botão da fita troca para o pincel');
      const cdp = await cel.contexto.newCDPSession(pg);
      const caneta = (type, p, force = 0, buttons = 0) => cdp.send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, pointerType: 'pen', force, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
      const lo2 = await pg.evaluate(() => { const m = window.__fatiador.estado.malha, p = m.posicoes; let lo = [Infinity, Infinity, Infinity]; for (let v = 0; v < p.length / 3; v++) for (let e = 0; e < 3; e++) lo[e] = Math.min(lo[e], p[v * 3 + e]); return lo; });
      const b1 = await naTela(pg, [lo2[0] + 5, lo2[1], lo2[2] + 4]);
      await caneta('mouseMoved', b1);
      await pg.waitForTimeout(50);
      r = await estadoCorte(pg);
      confere(r.cursor > 2, `S Pen no ar: o círculo do pincel aparece (${r.cursor && r.cursor.toFixed(1)} px)`);
      const raioCheio = r.cursor;
      await caneta('mousePressed', b1, 0.2, 1);
      await pg.waitForTimeout(30);
      r = await estadoCorte(pg);
      confere(r.cursor > 0 && r.cursor < raioCheio * 0.6, `pressão leve afina o pincel (${r.cursor.toFixed(1)} px de ${raioCheio.toFixed(1)})`);
      await caneta('mouseReleased', b1, 0, 0);
      r = await estadoCorte(pg);
      confere(r.selecao > 0, `S Pen pinta a seleção (${r.selecao} triângulos)`);
      // dedo: arrastar pinta (e não gira a vista)
      const cam = await pg.evaluate(() => window.__fatiador.visualizador.camera.position.toArray().join());
      const d1 = await naTela(pg, [lo2[0] + 5, lo2[1], lo2[2] + 2]), d2 = await naTela(pg, [lo2[0] + 5, lo2[1], lo2[2] + 9]);
      await arrastarDedos(cdp, [[d1.x, d1.y]], [[d2.x, d2.y]], 8);
      r = await estadoCorte(pg);
      const cam2 = await pg.evaluate(() => window.__fatiador.visualizador.camera.position.toArray().join());
      confere(r.passos.filter((p) => /Pincel/.test(p)).length === 2 && cam === cam2, 'dedo arrastando pinta e não gira a vista');
      await pg.evaluate(() => document.querySelector('#barra-selecao [data-separar-isto]').click());
      await pg.waitForTimeout(100);
      await esperarLivre(pg);
      r = await estadoCorte(pg);
      confere(r.plano && r.limite && r.contornos === 1, 'S23: "Separar isto" acha o corte só da perna');
      const pequenos = await pg.evaluate(() => {
        const ruins = [];
        for (const el of document.querySelectorAll('#barra-selecao .chip-sel, #barra-corte .chip-sel')) {
          const b = el.getBoundingClientRect();
          if (b.width && b.height && (b.width < 43.5 || b.height < 43.5)) ruins.push(`${el.textContent.trim()} ${Math.round(b.width)}x${Math.round(b.height)}`);
        }
        return ruins;
      });
      confere(pequenos.length === 0, 'S23: botões das barrinhas com 44 px', pequenos.join(', '));
      await pg.screenshot({ path: join(RESULTADOS, 'separar-isto-celular.png') });
      confere(cel.erros.length === 0, 'sem erros no console', cel.erros.join(' | '));
      await cel.contexto.close();
    }

    // ---------------- caber na A1: dividir (etapa 2.4a) ----------------
    console.log('\n[caber na A1]');
    if (rodar('caber')) {
      const malhaDe = (geo, nome) => criarMalha({ ...geo, objetos: [{ nome, primeiroTriangulo: 0, numTriangulos: geo.indices.length / 3, extrusora: 1 }] });
      const arcoU = await gravarModeloDeTeste(malhaDe(cubinhos((i, j, k) => i < 4 || i >= 26 || k >= 26, [30, 4, 30], 10), 'Arco U'), 'caber_arco_u.3mf');
      const barra = await gravarModeloDeTeste(malhaDe(cubinhos(() => true, [22, 1, 1], 15), 'Barra'), 'caber_barra.3mf');
      const estadoDiv = (pg) => pg.evaluate(() => {
        const f = window.__fatiador, m = f.estado.malha, c = f.estado.corte, d = c.divisao;
        const objetos = m.objetos.map((o, io) => {
          const lados = new Map();
          let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
          for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
            for (let e = 0; e < 3; e++) {
              const a = m.indices[t * 3 + e], b = m.indices[t * 3 + (e + 1) % 3];
              lados.set(a * 4194304 + b, (lados.get(a * 4194304 + b) || 0) + 1);
              for (let q = 0; q < 3; q++) { const x = m.posicoes[a * 3 + q]; lo[q] = Math.min(lo[q], x); hi[q] = Math.max(hi[q], x); }
            }
          }
          let fechado = true;
          for (const [k, n] of lados) { const a = Math.floor(k / 4194304), b = k % 4194304; if (n !== 1 || lados.get(b * 4194304 + a) !== 1) { fechado = false; break; } }
          return { nome: o.nome, fechado, medidas: hi.map((x, q) => x - lo[q]), placa: m.placas.findIndex((p) => p.objetos.includes(io)) };
        });
        return {
          objetos, placas: m.placas.length,
          divisao: d ? { cabe: d.cabe, jaCabe: d.jaCabe, partes: d.partes ? d.partes.map((p) => ({ numero: p.numero, deitada: p.deitada, cabe: p.cabe })) : null } : null,
          lista: document.querySelectorAll('#lista-partes li').length,
          numeros: f.visualizador.contarDivisao(), planosTela: f.visualizador.planosNaTela(),
          botao: (document.querySelector('#conteudo-corte [data-corte-aplicar]') || {}).textContent || '',
          passos: f.estado.historico.passos.map((p) => p.tipo + ':' + p.rotulo),
        };
      });
      const esperarLivreC = (pg) => pg.waitForFunction(() => !window.__fatiador.estado.ocupado, null, { timeout: 90000 });
      const cabemTodas = (r) => r.objetos.every((o) => o.medidas[0] <= 252 + 0.01 && o.medidas[1] <= 252 + 0.01 && o.medidas[2] <= 256 + 0.01);
      // --- PC de 4 GB ---
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await abrirModelo(pagina, arcoU);
      await pagina.keyboard.press('c');
      await pagina.click('#conteudo-corte [data-corte-comando="caber na A1"]');
      await pagina.waitForTimeout(100);
      await esperarLivreC(pagina);
      let r = await estadoDiv(pagina);
      const n = r.divisao && r.divisao.partes ? r.divisao.partes.length : 0;
      confere(r.divisao && !r.divisao.cabe && n === 2, `arco U de 300 × 300 mm: "Caber na A1" planeja ${n} partes (o mínimo)`, JSON.stringify(r.divisao));
      confere(r.lista === n && r.numeros === n && r.planosTela === n - 1, `prévia: ${r.planosTela} plano, ${r.numeros} números na peça e ${r.lista} partes na lista`);
      confere(/Dividir em 2 partes/.test(r.botao), `o botão diz o que vai fazer ("${r.botao.trim()}")`);
      await pagina.screenshot({ path: join(RESULTADOS, 'caber-a1-pc.png') });
      confere(await pagina.locator('#corte-gravar-numeros:checked').count() === 1, '"Gravar o número nas emendas" vem ligado');
      await pagina.check('#corte-so-deitadas');
      await pagina.waitForTimeout(100);
      await esperarLivreC(pagina);
      r = await estadoDiv(pagina);
      confere(r.divisao && r.divisao.partes && r.divisao.partes.every((p) => p.deitada), `"Só partes deitadas": ${r.divisao && r.divisao.partes ? r.divisao.partes.length : 0} partes, todas deitadas`);
      await pagina.uncheck('#corte-so-deitadas');
      await pagina.waitForTimeout(100);
      await esperarLivreC(pagina);
      await pagina.click('#conteudo-corte [data-corte-aplicar]');
      await pagina.waitForTimeout(100);
      await esperarLivreC(pagina);
      r = await estadoDiv(pagina);
      const partes = r.objetos.filter((o) => /^Arco U · \d$/.test(o.nome));
      confere(partes.length === 2 && partes.every((o) => o.fechado), `dividido: ${partes.map((o) => o.nome).join(', ')}, fechadas`, JSON.stringify(r.objetos.map((o) => o.nome)));
      confere(cabemTodas(r), 'todas as partes e conectores cabem na mesa da A1', JSON.stringify(r.objetos.map((o) => o.medidas.map(Math.round))));
      confere(r.objetos.every((o) => o.placa >= 0) && r.numeros === 0, `cada objeto numa placa (${r.placas} placas) e a prévia sai da tela`);
      confere(/cortar:.*2 partes para caber na A1/.test(r.passos[r.passos.length - 1]), 'a divisão entra no histórico (receita)', r.passos[r.passos.length - 1]);
      await pagina.screenshot({ path: join(RESULTADOS, 'caber-a1-dividido-pc.png') });
      // --- 2.4b: mapa de montagem, números sobre as partes e "Ver montada" ---
      const estadoMont = (pg) => pg.evaluate(() => {
        const f = window.__fatiador, m = f.estado.malha;
        let soma = 0;
        for (let i = 0; i < m.posicoes.length; i += 7) soma += m.posicoes[i] * ((i % 13) + 1);
        return {
          caixa: !!document.querySelector('#caixa-montagem'),
          emendas: [...document.querySelectorAll('.lista-emendas li')].map((li) => `${li.dataset.emenda}:${li.dataset.gravado}:${li.textContent.trim()}`),
          botao: (document.querySelector('#caixa-montagem [data-ver-montada]') || {}).textContent || '',
          tela: f.visualizador.contarMontagem(), pecaVisivel: !!(f.visualizador.peca && f.visualizador.peca.visible),
          montadas: m.objetos.filter((o) => o.montada).map((o) => o.montada.numero), soma,
        };
      });
      let mo = await estadoMont(pagina);
      confere(mo.caixa && mo.emendas.length === 1 && /^1-2:1:.*biscoito.*gravado/.test(mo.emendas[0]), `mapa de montagem: ${mo.emendas.join(' · ')}`, JSON.stringify(mo));
      confere(mo.tela.numeros === 2 && mo.tela.partes === 0 && mo.pecaVisivel, 'os números 1 e 2 por cima das partes, nas placas', JSON.stringify(mo.tela));
      const soma0 = mo.soma;
      await pagina.click('#caixa-montagem [data-ver-montada]');
      await pagina.waitForTimeout(400);
      mo = await estadoMont(pagina);
      confere(mo.tela.partes === 2 && mo.tela.numeros === 2 && !mo.pecaVisivel && /Voltar às placas/.test(mo.botao), '"Ver montada": as 2 partes juntas, no lugar (só na tela)', JSON.stringify(mo));
      confere(mo.soma === soma0, 'a malha e as placas não mudam ao ver montada');
      await pagina.screenshot({ path: join(RESULTADOS, 'montagem-ver-montada-pc.png') });
      await pagina.click('#caixa-montagem [data-ver-montada]');
      await pagina.waitForTimeout(400);
      mo = await estadoMont(pagina);
      confere(mo.tela.partes === 0 && mo.tela.numeros === 2 && mo.pecaVisivel && /Ver montada/.test(mo.botao), '"Voltar às placas": a peça de verdade volta', JSON.stringify(mo));
      await pagina.click('#conteudo-corte [data-corte-sair]');
      await pagina.waitForTimeout(100);
      mo = await estadoMont(pagina);
      confere(mo.tela.numeros === 0 && mo.caixa, 'fora do corte, os números saem da tela (o mapa fica no painel)', JSON.stringify(mo.tela));
      await pagina.keyboard.press('Control+z');
      await esperarLivreC(pagina);
      r = await estadoDiv(pagina);
      confere(r.objetos.length === 1, 'Ctrl+Z volta o arco inteiro');
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();
      // peça que cabe se girar: oferece só girar
      const pc2 = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await abrirModelo(pc2.pagina, barra);
      await pc2.pagina.evaluate(() => window.__fatiador.corte.comando('caber na A1'));
      await pc2.pagina.waitForTimeout(100);
      await esperarLivreC(pc2.pagina);
      r = await estadoDiv(pc2.pagina);
      confere(r.divisao && r.divisao.cabe && !r.divisao.jaCabe && await pc2.pagina.locator('[data-girar-caber]').count() === 1, 'barra de 330 mm: cabe se girar, e o painel oferece "Girar para caber"', JSON.stringify(r.divisao) + ' ' + JSON.stringify(r.objetos) + ' ' + pc2.erros.join(' | '));
      await pc2.pagina.click('[data-girar-caber]');
      await pc2.pagina.waitForTimeout(100);
      r = await estadoDiv(pc2.pagina);
      confere(r.objetos.length === 1 && cabemTodas(r) && /para caber na A1/.test(r.passos[r.passos.length - 1]), `girada: ${r.objetos[0].medidas.map((x) => Math.round(x)).join(' × ')} mm, cabe`, r.passos.join(' | '));
      confere(pc2.erros.length === 0, 'sem erros no console', pc2.erros.join(' | '));
      await pc2.contexto.close();

      // --- S23 Ultra: pelo toque ---
      const cel = await abrirApp(navegador, base, APARELHOS.s23);
      await abrirModelo(cel.pagina, arcoU);
      await cel.pagina.evaluate(() => window.__fatiador.corte.comando('caber na A1'));
      await cel.pagina.waitForTimeout(100);
      await esperarLivreC(cel.pagina);
      await cel.pagina.tap('#barra-corte [data-corte-aplicar]');
      await cel.pagina.waitForTimeout(100);
      await esperarLivreC(cel.pagina);
      r = await estadoDiv(cel.pagina);
      confere(r.objetos.filter((o) => /^Arco U · \d$/.test(o.nome)).length === 2 && cabemTodas(r), 'S23: dividir pela barrinha do corte');
      await cel.pagina.screenshot({ path: join(RESULTADOS, 'caber-a1-celular.png') });
      await cel.pagina.tap('#barra-corte [data-ver-montada]');
      await cel.pagina.waitForTimeout(400);
      let mc = await cel.pagina.evaluate(() => window.__fatiador.visualizador.contarMontagem());
      confere(mc.partes === 2, 'S23: "Ver montada" pela barrinha do corte', JSON.stringify(mc));
      await cel.pagina.screenshot({ path: join(RESULTADOS, 'montagem-ver-montada-celular.png') });
      await cel.pagina.tap('#barra-corte [data-ver-montada]');
      await cel.pagina.waitForTimeout(400);
      mc = await cel.pagina.evaluate(() => window.__fatiador.visualizador.contarMontagem());
      confere(mc.partes === 0 && mc.numeros === 2, 'S23: e volta às placas', JSON.stringify(mc));
      confere(cel.erros.length === 0, 'sem erros no console', cel.erros.join(' | '));
      await cel.contexto.close();
    }

    // ---------------- fatia de teste da emenda (etapa 2.7) ----------------
    console.log('\n[fatia de teste]');
    if (rodar('fatia')) {
      const malhaDe = (geo, nome) => criarMalha({ ...geo, objetos: [{ nome, primeiroTriangulo: 0, numTriangulos: geo.indices.length / 3, extrusora: 1 }] });
      const arcoU = await gravarModeloDeTeste(malhaDe(cubinhos((i, j, k) => i < 4 || i >= 26 || k >= 26, [30, 4, 30], 10), 'Arco U'), 'fatia_arco_u.3mf');
      const esperarLivreF = (pg) => pg.waitForFunction(() => !window.__fatiador.estado.ocupado, null, { timeout: 90000 });
      const estadoFatia = (pg) => pg.evaluate(() => {
        const f = window.__fatiador, m = f.estado.malha;
        const objetos = m.objetos.map((o, io) => {
          const lados = new Map();
          const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
          for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
            for (let e = 0; e < 3; e++) {
              const a = m.indices[t * 3 + e], b = m.indices[t * 3 + (e + 1) % 3];
              lados.set(a * 4194304 + b, (lados.get(a * 4194304 + b) || 0) + 1);
              for (let q = 0; q < 3; q++) { const x = m.posicoes[a * 3 + q]; lo[q] = Math.min(lo[q], x); hi[q] = Math.max(hi[q], x); }
            }
          }
          let fechado = true;
          for (const [k, n] of lados) { const a = Math.floor(k / 4194304), b = k % 4194304; if (n !== 1 || lados.get(b * 4194304 + a) !== 1) { fechado = false; break; } }
          return { nome: o.nome, fechado, medidas: hi.map((x, q) => Math.round((x - lo[q]) * 10) / 10), placa: m.placas.findIndex((p) => p.objetos.includes(io)) };
        });
        const op = document.querySelector('#opcoes-fatia');
        return {
          objetos, placas: m.placas.length, nome: f.estado.projeto && f.estado.projeto.nome,
          botoes: document.querySelectorAll('#caixa-montagem [data-fatia-emenda]').length,
          opcoes: op ? { tamanho: op.dataset.tamanho, espessura: Number(op.dataset.espessura), abrir: !!op.querySelector('[data-fatia-abrir]') } : null,
          fatia: f.estado.montagem.fatia,
          avisos: [...document.querySelectorAll('.aviso-rapido')].map((a) => a.textContent),
        };
      });
      // --- PC de 4 GB ---
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await abrirModelo(pagina, arcoU);
      await pagina.keyboard.press('c');
      await pagina.click('#conteudo-corte [data-corte-comando="caber na A1"]');
      await pagina.waitForTimeout(100);
      await esperarLivreF(pagina);
      await pagina.click('#conteudo-corte [data-corte-aplicar]');
      await pagina.waitForTimeout(100);
      await esperarLivreF(pagina);
      let r = await estadoFatia(pagina);
      confere(r.botoes === 1 && !r.opcoes, `mapa de montagem: "Fatia de teste" em ${r.botoes} emenda`, JSON.stringify(r));
      await pagina.click('#caixa-montagem [data-fatia-emenda]');
      await pagina.waitForTimeout(100);
      r = await estadoFatia(pagina);
      confere(r.opcoes && r.opcoes.tamanho === 'emenda' && r.opcoes.espessura === 15 && r.opcoes.abrir, `opções da fatia: ${JSON.stringify(r.opcoes)} (emenda de 40 mm: inteira, 15 mm)`);
      await pagina.fill('#fatia-espessura', '10');
      await pagina.locator('#fatia-espessura').dispatchEvent('change');
      await pagina.waitForTimeout(100);
      r = await estadoFatia(pagina);
      confere(r.fatia && r.fatia.espessura === 10 && r.opcoes.espessura === 13 && await pagina.locator('#opcoes-fatia .nota', { hasText: 'furo do conector é fundo' }).count() === 1, 'pediu 10 mm: fica 13 (o rasgo do biscoito de 40 mm precisa), com o aviso', JSON.stringify(r));
      await pagina.screenshot({ path: join(RESULTADOS, 'fatia-opcoes-pc.png') });
      await pagina.click('#opcoes-fatia [data-fatia-abrir]');
      await pagina.waitForTimeout(200);
      await esperarLivreF(pagina);
      await pagina.waitForFunction(() => window.__fatiador.estado.malha && window.__fatiador.estado.malha.objetos.some((o) => /\(fatia\)/.test(o.nome)), null, { timeout: 60000 });
      await esperarLivreF(pagina);
      r = await estadoFatia(pagina);
      const fatias = r.objetos.filter((o) => /^Arco U · [12] \(fatia\)$/.test(o.nome));
      confere(fatias.length === 2 && fatias.every((o) => o.fechado && Math.abs(o.medidas[2] - 13) < 0.1 && o.medidas[0] <= 40.7 && o.medidas[1] <= 40.7), `abriu a fatia como modelo novo: ${fatias.map((o) => `${o.nome} ${o.medidas.join(' × ')}`).join(', ')}`, JSON.stringify(r.objetos));
      confere(r.objetos.some((o) => /^Biscoito/.test(o.nome)) && r.placas === 1 && r.objetos.every((o) => o.placa === 0), `com o biscoito solto, tudo na placa 1 (${r.objetos.length} objetos)`);
      confere(/Fatia_de_teste_1-2/.test(r.nome || ''), `nome do projeto: ${r.nome}`);
      confere(r.avisos.some((a) => /Fatia de teste da emenda 1-2 aberta/.test(a)), 'aviso do que fazer com a fatia', JSON.stringify(r.avisos));
      await pagina.screenshot({ path: join(RESULTADOS, 'fatia-aberta-pc.png') });
      const baixado = await exportar(pagina, () => pagina.evaluate(() => { window.__fatiador.exportar3mf(); }));
      const volta = baixado && baixado.buffer ? await ler3mf(baixado.buffer, JSZip) : { objetos: [] };
      confere(volta.objetos.length === r.objetos.length, `3MF da fatia exportado: ${volta.objetos.length} objetos`);
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();

      // --- S23 Ultra: pelo toque, na folha de baixo ---
      const cel = await abrirApp(navegador, base, APARELHOS.s23);
      await abrirModelo(cel.pagina, arcoU);
      await cel.pagina.evaluate(() => window.__fatiador.corte.comando('caber na A1'));
      await cel.pagina.waitForTimeout(100);
      await esperarLivreF(cel.pagina);
      await cel.pagina.tap('#barra-corte [data-corte-aplicar]');
      await cel.pagina.waitForTimeout(100);
      await esperarLivreF(cel.pagina);
      await cel.pagina.evaluate(() => {
        const f = window.__fatiador;
        const [g] = f.estado.malha.objetos.filter((o) => o.montada).map((o) => o.montada.id);
        f.fatia.escolher(`${g}:1-2`);
        f.corte.ligar('plano');
      });
      await cel.pagina.waitForTimeout(900);
      r = await estadoFatia(cel.pagina);
      confere(r.opcoes && r.opcoes.tamanho === 'emenda', 'S23: opções da fatia no painel', JSON.stringify(r.opcoes));
      const alvo = cel.pagina.locator('#opcoes-fatia [data-fatia-abrir]');
      const caixa = await alvo.boundingBox().catch(() => null);
      confere(!caixa || caixa.height >= 44, `S23: "Abrir a fatia" com ${caixa ? Math.round(caixa.height) : '?'} px de altura (alvo de toque)`);
      await cel.pagina.evaluate(() => window.__fatiador.fatia.abrir());
      await esperarLivreF(cel.pagina);
      await cel.pagina.waitForFunction(() => window.__fatiador.estado.malha && window.__fatiador.estado.malha.objetos.some((o) => /\(fatia\)/.test(o.nome)), null, { timeout: 60000 });
      await esperarLivreF(cel.pagina);
      r = await estadoFatia(cel.pagina);
      confere(r.objetos.filter((o) => /\(fatia\)$/.test(o.nome) && o.fechado).length === 2, 'S23: a fatia abre, duas fatias fechadas', JSON.stringify(r.objetos));
      await cel.pagina.screenshot({ path: join(RESULTADOS, 'fatia-aberta-celular.png') });
      confere(cel.erros.length === 0, 'sem erros no console', cel.erros.join(' | '));
      await cel.contexto.close();
    }

    // ---------------- dividir automático (etapa 2.6) ----------------
    console.log('\n[dividir automático]');
    if (rodar('automático')) {
      const esperarLivreA = (pg) => pg.waitForFunction(() => !window.__fatiador.estado.ocupado && !window.__fatiador.estado.auto.aplicando, null, { timeout: 240000 });
      const estadoAuto = (pg) => pg.evaluate(() => {
        const f = window.__fatiador, m = f.estado.malha, a = f.estado.auto;
        const objetos = m.objetos.map((o, io) => {
          const lados = new Map();
          const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
          for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
            for (let e = 0; e < 3; e++) {
              const p = m.indices[t * 3 + e], q = m.indices[t * 3 + (e + 1) % 3];
              lados.set(p * 4194304 + q, (lados.get(p * 4194304 + q) || 0) + 1);
              for (let k = 0; k < 3; k++) { const x = m.posicoes[p * 3 + k]; lo[k] = Math.min(lo[k], x); hi[k] = Math.max(hi[k], x); }
            }
          }
          let fechado = true;
          for (const [k, n] of lados) { const p = Math.floor(k / 4194304), q = k % 4194304; if (n !== 1 || lados.get(q * 4194304 + p) !== 1) { fechado = false; break; } }
          return { nome: o.nome, partes: o.partes.length, fechado, medidas: hi.map((x, k) => x - lo[k]), placa: m.placas.findIndex((pl) => pl.objetos.includes(io)) };
        });
        return {
          ativo: a.ativo, objetos, placas: m.placas.length,
          itens: [...document.querySelectorAll('#conteudo-corte .auto-item [data-auto-acao]')].map((s) => s.value),
          tipos: a.analise ? a.analise.regioes.map((g) => g.tipo) : [],
          tamanho: a.analise ? a.analise.tamanho.map((t) => t.cabe) : [],
          aplicar: (document.querySelector('#conteudo-corte [data-auto-aplicar]') || {}).textContent || '',
          receitas: [...document.querySelectorAll('#auto-receita option')].map((o) => o.value),
          planosTela: f.visualizador.planosNaTela(),
          passos: f.estado.historico.passos.filter((p) => p.tipo !== 'selecao').map((p) => p.rotulo),
          receitaDoProjeto: f.estado.projeto && f.estado.projeto.receitaDivisao ? f.estado.projeto.receitaDivisao.nome : null,
        };
      });
      const cabemTodasA = (r) => r.objetos.every((o) => o.medidas[0] <= 252 + 0.01 && o.medidas[1] <= 252 + 0.01 && o.medidas[2] <= 256 + 0.01);

      // perna grande com o "tênis" pintado embaixo: separa o tênis e divide o resto
      const { cilindro, pintada } = await import('../modelos-recorte.mjs');
      const pernaGrande = await gravarModeloDeTeste(pintada(cilindro(30, 420, 48, 140), (x, y, z) => (z < 40 ? 2 : 0), 0, 1), 'auto_perna_grande.3mf');
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await abrirModelo(pagina, pernaGrande);
      await pagina.click('#conteudo-corte [data-auto-abrir]');
      await pagina.waitForTimeout(100);
      await esperarLivreA(pagina);
      let r = await estadoAuto(pagina);
      confere(r.ativo && r.tipos.join() === 'macica' && r.itens.join() === 'separar', `análise: o tênis é parte maciça e vai "separar com conector" (${r.tipos.join()} → ${r.itens.join()})`, JSON.stringify(r));
      confere(r.tamanho.length === 1 && r.tamanho[0] === false, 'análise: a perna não cabe na A1 e vai ser dividida');
      confere(r.planosTela >= 2, `prévia: ${r.planosTela} planos na peça (o do tênis e os do tamanho)`);
      confere(/Aplicar tudo \(3 passos\)/.test(r.aplicar), `o botão diz quantos passos ("${r.aplicar.trim()}")`);
      confere(r.receitas.join('|') === 'Boneco padrão|Só cores|Só caber na A1', 'as 3 receitas prontas na lista', r.receitas.join('|'));
      await pagina.screenshot({ path: join(RESULTADOS, 'automatico-previa-pc.png') });
      // "Ver": marca o tênis na peça
      await pagina.click('#conteudo-corte [data-auto-ver="0"]');
      await pagina.waitForTimeout(200);
      const vendo = await pagina.evaluate(() => { const s = window.__fatiador.estado.sel; return s.mascara ? s.mascara.reduce((n, x) => n + (x ? 1 : 0), 0) : 0; });
      confere(vendo > 50 && await pagina.locator('.auto-item.vendo').count() === 1, `"Ver" marca o tênis na peça (${vendo} triângulos)`);
      await pagina.click('#conteudo-corte [data-auto-aplicar]');
      await pagina.waitForTimeout(100);
      await esperarLivreA(pagina);
      r = await estadoAuto(pagina);
      const auto = r.passos.filter((p) => /automático/.test(p));
      confere(!r.ativo && auto.length === 2 && /arrumar/i.test(r.passos[r.passos.length - 1]), `3 passos no histórico: ${r.passos.slice(-3).join(' · ')}`, JSON.stringify(r.passos));
      confere(r.objetos.length >= 4 && r.objetos.every((o) => o.fechado), `${r.objetos.length} objetos (tênis, partes e conectores), todos fechados`, JSON.stringify(r.objetos.map((o) => [o.nome, o.fechado])));
      confere(cabemTodasA(r), 'tudo cabe na mesa da A1', JSON.stringify(r.objetos.map((o) => o.medidas.map(Math.round))));
      confere(r.objetos.every((o) => o.placa >= 0), `cada objeto numa placa (${r.placas} placas)`);
      confere(r.receitaDoProjeto === 'Boneco padrão', 'a receita usada vai junto no projeto', String(r.receitaDoProjeto));
      await pagina.screenshot({ path: join(RESULTADOS, 'automatico-aplicado-pc.png') });
      // desfazer passo a passo
      for (let i = 0; i < 3; i++) { await pagina.keyboard.press('Control+z'); await esperarLivreA(pagina); }
      r = await estadoAuto(pagina);
      confere(r.objetos.length === 1, 'Ctrl+Z três vezes volta a perna inteira');
      // Cancelar no meio: para depois do passo que está rodando
      await pagina.click('#conteudo-corte [data-auto-abrir]');
      await pagina.waitForTimeout(100);
      await esperarLivreA(pagina);
      await pagina.click('#conteudo-corte [data-auto-aplicar]');
      await pagina.waitForSelector('#progresso-cancelar:not([hidden])', { timeout: 20000 });
      await pagina.click('#progresso-cancelar');
      await esperarLivreA(pagina);
      r = await estadoAuto(pagina);
      confere(r.passos.filter((p) => /automático/.test(p)).length === 1 && await pagina.locator('#progresso-cancelar:not([hidden])').count() === 0, `"Cancelar" para no fim do passo (${r.passos.length} passos)`, JSON.stringify(r.passos));
      // receita com nome: muda um ajuste, salva e aparece na lista
      await pagina.keyboard.press('Control+z');
      await esperarLivreA(pagina);
      await pagina.click('#conteudo-corte [data-auto-abrir]');
      await pagina.waitForTimeout(100);
      await esperarLivreA(pagina);
      await pagina.click('#conteudo-corte .auto-ajustes summary');
      await pagina.selectOption('#auto-conector-macicas', 'ima');
      await pagina.waitForTimeout(100);
      await pagina.fill('#auto-nome-receita', 'Boneco com ímã');
      await pagina.press('#auto-nome-receita', 'Enter');
      await pagina.waitForTimeout(300);
      r = await estadoAuto(pagina);
      const guardada = await pagina.evaluate(async () => (await import('./js/oficina/nucleo/receitas-divisao.js')).lerReceitas());
      confere(r.receitas.includes('Boneco com ímã') && guardada.lista.some((x) => x.nome === 'Boneco com ímã' && x.conectorMacicas === 'ima') && guardada.escolhida === 'Boneco com ímã', 'receita "Boneco com ímã" salva (armazenamento) e escolhida', JSON.stringify(guardada));
      await pagina.selectOption('#auto-receita', 'Só caber na A1');
      await pagina.waitForTimeout(100);
      r = await estadoAuto(pagina);
      confere(r.itens.join() === 'pintada' && /2 passos/.test(r.aplicar), `"Só caber na A1": a cor fica pintada (${r.aplicar.trim()})`);
      await pagina.click('#conteudo-corte [data-auto-sair]');
      await pagina.waitForTimeout(100);
      confere(!(await estadoAuto(pagina)).ativo && await pagina.locator('#conteudo-corte [data-auto-abrir]').count() >= 1, '"Cancelar" fecha a prévia');
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();

      // o smile (3MF do Bambu): os tênis pintados por fora viram camadas incrustadas
      const smile = join(RAIZ, 'testes', 'modelos', 'boneco_smile_conectores.3mf');
      if (existsSync(smile)) {
        const cel = await abrirApp(navegador, base, APARELHOS.s23);
        await abrirModelo(cel.pagina, smile);
        const antes = await estadoAuto(cel.pagina);
        await cel.pagina.evaluate(() => window.__fatiador.automatico.abrir());
        await esperarLivreA(cel.pagina);
        r = await estadoAuto(cel.pagina);
        confere(r.ativo && r.itens.length >= 1 && r.itens.every((x) => x === 'incrustar'), `S23 · smile: ${r.itens.length} cores, todas casquinhas para incrustar`, JSON.stringify(r.tipos));
        await cel.pagina.waitForTimeout(900); // a folha rola até o painel
        await cel.pagina.screenshot({ path: join(RESULTADOS, 'automatico-smile-celular.png') });
        await cel.pagina.tap('#conteudo-corte [data-auto-aplicar]');
        await cel.pagina.waitForTimeout(100);
        await esperarLivreA(cel.pagina);
        r = await estadoAuto(cel.pagina);
        const partesAntes = antes.objetos.reduce((n, o) => n + o.partes, 0), partesDepois = r.objetos.reduce((n, o) => n + o.partes, 0);
        confere(partesDepois > partesAntes && /Separar por cor:.*automático/.test(r.passos.find((p) => /automático/.test(p)) || ''), `S23 · smile separado sem ajuste à mão: ${partesAntes} → ${partesDepois} partes`, JSON.stringify(r.passos));
        confere(cabemTodasA(r) && r.objetos.every((o) => o.placa >= 0), 'S23 · smile: tudo nas placas, cabendo na A1');
        // 3MF de ida e volta: as camadas continuam partes com o filamento delas
        const baixadoA = await exportar(cel.pagina, () => cel.pagina.evaluate(() => { window.__fatiador.exportar3mf(); }));
        const volta = baixadoA && baixadoA.buffer ? await ler3mf(baixadoA.buffer, JSZip) : { objetos: [] };
        volta.partes = volta.objetos.reduce((n, o) => n + o.partes.length, 0);
        confere(volta.partes === partesDepois, `3MF ida e volta: ${volta.partes} partes`, String(volta.partes));
        confere(cel.erros.length === 0, 'sem erros no console', cel.erros.join(' | '));
        await cel.contexto.close();
      }
    }

    // ---------------- dividir por cor em faixas (etapa 2.8) ----------------
    console.log('\n[faixas de cor]');
    if (rodar('faixas')) {
      const esperarLivreX = (pg) => pg.waitForFunction(() => !window.__fatiador.estado.ocupado, null, { timeout: 120000 });
      const estadoFaixas = (pg) => pg.evaluate(() => {
        const f = window.__fatiador, x = f.estado.faixas, m = f.estado.malha;
        return {
          ativo: x.ativo, n: x.analise ? x.analise.bordas.length : 0, marcadas: [...x.marcadas],
          itens: document.querySelectorAll('#conteudo-corte .faixa-item').length,
          botao: (document.querySelector('#conteudo-corte [data-faixas-endireitar]') || {}).textContent || '',
          fatiar: (document.querySelector('#conteudo-corte [data-faixas-fatiar]') || {}).textContent || '',
          planosTela: f.visualizador.planosNaTela(),
          ondulas: x.analise ? x.analise.bordas.map((b) => (b.alinhada || b.livre).ondula) : [],
          passos: f.estado.historico.passos.slice(0, f.estado.historico.posicao).map((p) => p.rotulo),
          objetos: m ? m.objetos.map((o) => o.nome) : [],
        };
      });
      const { cilindro, pintada } = await import('../modelos-recorte.mjs');
      // cano listrado: listra pintada (filamento 2) com as bordas onduladas
      const cano = await gravarModeloDeTeste(pintada(cilindro(15, 40, 120, 100), (x, y, z) => {
        const a = Math.atan2(y, x);
        return z > 12 + 1.5 * Math.sin(3 * a) && z < 26 + 1.2 * Math.sin(2 * a + 1) ? 2 : 0;
      }), 'faixas_cano.3mf');

      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await abrirModelo(pagina, cano);
      // botão direito na peça: "Dividir por cor (faixas)"
      const c3d = await pagina.locator('#area-3d').boundingBox();
      await pagina.mouse.click(c3d.x + c3d.width / 2, c3d.y + c3d.height / 2, { button: 'right' });
      confere(await pagina.getByRole('menuitem', { name: 'Dividir por cor (faixas)' }).count() === 1, 'botão direito na peça: menu tem "Dividir por cor (faixas)"');
      await pagina.getByRole('menuitem', { name: 'Dividir por cor (faixas)' }).click();
      await pagina.waitForTimeout(100);
      await esperarLivreX(pagina);
      let r = await estadoFaixas(pagina);
      confere(r.ativo && r.n === 2 && r.marcadas.length === 2 && r.itens === 2, `acha as 2 bordas da listra, as duas marcadas (${r.n} bordas)`, JSON.stringify(r));
      confere(r.planosTela === 2, `prévia: ${r.planosTela} planos na peça`);
      confere(r.ondulas.every((o) => o > 0.8), `antes: as bordas ondulam (${r.ondulas.join(', ')} mm)`);
      await pagina.screenshot({ path: join(RESULTADOS, 'faixas-previa-pc.png') });
      // desmarcar e marcar de novo muda o botão
      await pagina.click('#conteudo-corte [data-faixa-marcar]');
      r = await estadoFaixas(pagina);
      confere(/1 borda/.test(r.botao) && r.planosTela === 1, `desmarcar uma: "${r.botao.trim()}"`);
      await pagina.click('#conteudo-corte [data-faixa-marcar]');
      // endireitar
      await pagina.click('#conteudo-corte [data-faixas-endireitar]');
      await pagina.waitForTimeout(100);
      await esperarLivreX(pagina);
      r = await estadoFaixas(pagina);
      confere(/Endireitar 2 bordas/.test(r.passos[r.passos.length - 1] || ''), `passo no histórico: "${r.passos[r.passos.length - 1]}"`);
      confere(r.ativo && r.n === 2 && r.ondulas.every((o) => o < 0.4), `depois: bordas retas (${r.ondulas.join(', ')} mm), painel continua aberto`);
      await pagina.screenshot({ path: join(RESULTADOS, 'faixas-endireitada-pc.png') });
      await pagina.keyboard.press('Escape');
      await pagina.keyboard.press('Control+z');
      await esperarLivreX(pagina);
      r = await estadoFaixas(pagina);
      confere(!r.passos.some((p) => /Endireitar/.test(p)), 'Ctrl+Z desfaz o endireitar');
      // ✦ Dividir automático avisa das listras e leva ao painel das faixas
      await pagina.click('#conteudo-corte [data-auto-abrir]');
      await pagina.waitForTimeout(100);
      await esperarLivreX(pagina);
      const atalho = pagina.locator('#conteudo-corte [data-faixas-abrir="0"]');
      confere(await atalho.count() === 1, 'o automático mostra "≡ Fatiar nas faixas" para a peça listrada');
      await atalho.click();
      await pagina.waitForTimeout(100);
      await esperarLivreX(pagina);
      r = await estadoFaixas(pagina);
      confere(r.ativo && /2 cortes, 3 peças/.test(r.fatiar), `painel das faixas com "${r.fatiar.trim()}"`);
      // fatiar: 3 peças, cada uma no filamento da cor dela, com encaixe
      await pagina.click('#conteudo-corte [data-faixas-fatiar]');
      await pagina.waitForTimeout(100);
      await esperarLivreX(pagina);
      const fatias = await pagina.evaluate(() => {
        const m = window.__fatiador.estado.malha;
        return m.objetos.map((o) => ({ nome: o.nome, fil: o.extrusora, placa: m.placas.findIndex((pl) => pl.objetos.includes(m.objetos.indexOf(o))) }));
      });
      const pecasF = fatias.filter((o) => !/Biscoito|Pino/.test(o.nome));
      r = await estadoFaixas(pagina);
      confere(pecasF.length === 3 && pecasF.map((o) => o.fil).sort().join() === '1,1,2', `fatiado em 3 peças, filamentos ${pecasF.map((o) => o.fil).join(', ')}`, JSON.stringify(fatias));
      confere(fatias.length > 3 && fatias.every((o) => o.placa >= 0), `${fatias.length - 3} encaixes soltos, tudo nas placas`);
      confere(/faixas de cor/.test(r.passos[r.passos.length - 1] || '') && !r.ativo, `um passo no histórico: "${r.passos[r.passos.length - 1]}"`);
      await pagina.screenshot({ path: join(RESULTADOS, 'faixas-fatiada-pc.png') });
      const baixadoF = await exportar(pagina, () => pagina.evaluate(() => { window.__fatiador.exportar3mf(); }));
      const voltaF = baixadoF && baixadoF.buffer ? await ler3mf(baixadoF.buffer, JSZip) : { objetos: [] };
      const filsVolta = voltaF.objetos.filter((o) => !/Biscoito|Pino/.test(o.nome)).map((o) => o.partes[0].extrusora || o.extrusora).sort().join();
      confere(filsVolta === '1,1,2', `3MF de ida e volta: filamentos ${filsVolta}`);
      await pagina.keyboard.press('Control+z');
      await esperarLivreX(pagina);
      confere(await pagina.evaluate(() => window.__fatiador.estado.malha.objetos.length) === 1, 'Ctrl+Z volta a peça inteira');
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();

      // S23: pelo botão do painel de corte, alvos de 44 px
      const cel = await abrirApp(navegador, base, APARELHOS.s23);
      await abrirModelo(cel.pagina, cano);
      await cel.pagina.evaluate(() => window.__fatiador.faixas.abrir());
      await cel.pagina.waitForTimeout(100);
      await esperarLivreX(cel.pagina);
      r = await estadoFaixas(cel.pagina);
      confere(r.ativo && r.marcadas.length === 2, 'S23: acha as 2 bordas');
      const alvos = await cel.pagina.evaluate(() => [...document.querySelectorAll('#conteudo-corte [data-faixa-mover], #conteudo-corte .faixa-marca, #conteudo-corte [data-faixas-endireitar]')].map((b) => { const q = b.getBoundingClientRect(); return Math.min(q.width, q.height); }));
      confere(alvos.length >= 7 && alvos.every((t) => t >= 44), `S23: botões com 44 px ou mais (${alvos.map(Math.round).join(', ')})`);
      await cel.pagina.waitForTimeout(900);
      await cel.pagina.screenshot({ path: join(RESULTADOS, 'faixas-celular.png') });
      await cel.pagina.tap('#conteudo-corte [data-faixas-endireitar]');
      await cel.pagina.waitForTimeout(100);
      await esperarLivreX(cel.pagina);
      r = await estadoFaixas(cel.pagina);
      confere(r.ondulas.length === 2 && r.ondulas.every((o) => o < 0.4), `S23: endireitou (${r.ondulas.join(', ')} mm)`);
      await cel.pagina.waitForTimeout(900);
      await cel.pagina.tap('#conteudo-corte [data-faixas-fatiar]');
      await cel.pagina.waitForTimeout(100);
      await esperarLivreX(cel.pagina);
      const filsCel = await cel.pagina.evaluate(() => window.__fatiador.estado.malha.objetos.filter((o) => !/Biscoito|Pino/.test(o.nome)).map((o) => o.extrusora).sort().join());
      confere(filsCel === '1,1,2', `S23: fatiado em 3 peças (${filsCel})`);
      await cel.pagina.screenshot({ path: join(RESULTADOS, 'faixas-fatiada-celular.png') });
      confere(cel.erros.length === 0, 'sem erros no console', cel.erros.join(' | '));
      await cel.contexto.close();
    }

    // ---------------- boneco articulado: bola e dobradiças (etapa 7.5) ----------------
    console.log('\n[articulado]');
    if (rodar('articulado')) {
      const { bonecoSimples } = await import('../modelos-boneco.mjs');
      const fazer = async (f, nome) => { const m = bonecoSimples(); for (let i = 0; i < m.posicoes.length; i++) m.posicoes[i] *= f; return gravarModeloDeTeste(m, nome); };
      const grande = await fazer(1.4, 'boneco_articulado.3mf'), pequeno = await fazer(0.5, 'boneco_mini.3mf');
      for (const [nomeA, aparelho] of [['PC', APARELHOS.pc4gb], ['S23', APARELHOS.s23]]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho);
        const celular = nomeA === 'S23', livreA = async () => { await pagina.waitForTimeout(150); await pagina.waitForFunction(() => !window.__fatiador.estado.ocupado, null, { timeout: 180000 }); await pagina.waitForTimeout(200); };
        const cortes = () => pagina.evaluate(() => window.__fatiador.estado.boneco.cortes.map((c) => ({ id: c.id, nome: c.nome, tipo: c.tipo, ligado: c.ligado, conector: c.conector || 'auto', dobra: c.dobra })));
        const abrir = async (arquivo) => {
          await abrirModelo(pagina, arquivo);
          await pagina.evaluate(() => window.__fatiador.boneco.abrir(null, { forcar: true }));
          await livreA();
          if (celular) { await pagina.tap('#barra-corte [data-boneco-lista]'); await pagina.waitForTimeout(700); }
        };
        const chave = async (sim) => { const l = pagina.locator('#conteudo-corte label:has([data-boneco-articulado])'); await l.scrollIntoViewIfNeeded(); if (await l.locator('input').isChecked() !== sim) await (celular ? l.tap() : l.click()); await pagina.waitForTimeout(400); };
        await abrir(grande);
        const antes = await cortes();
        confere(antes.length === 8 && antes.every((c) => c.conector === 'auto'), `${nomeA}: sem articular, a lista é a de sempre (${antes.length} cortes)`);
        const alto = await pagina.locator('#conteudo-corte label:has([data-boneco-articulado])').evaluate((e) => e.getBoundingClientRect().height);
        if (celular) confere(alto >= 44, `S23: a chave tem 44 px (${alto})`);
        await chave(true);
        let c = await cortes();
        confere(c.length === 12 && c.filter((x) => x.tipo === 'canela' || x.tipo === 'antebraco').every((x) => x.ligado && x.conector === 'dobradica') && c.find((x) => x.tipo === 'cabeca').conector === 'bola' && c.filter((x) => x.tipo === 'braco').every((x) => x.conector === 'ombro'), `${nomeA}: articulado põe cotovelos e joelhos`, JSON.stringify(c));
        await chave(false);
        confere(JSON.stringify(await cortes()) === JSON.stringify(antes), `${nomeA}: desligar volta à lista de antes`);
        await chave(true);
        // para onde dobra
        c = await cortes();
        const canela = c.find((x) => x.tipo === 'canela');
        await pagina.evaluate((id) => document.querySelector(`#conteudo-corte [data-boneco-ver="${id}"]`).click(), canela.id);
        await pagina.waitForTimeout(300);
        confere(await pagina.inputValue(`[data-boneco-dobra="${canela.id}"]`) === 'tras', `${nomeA}: o joelho dobra para trás`);
        await pagina.locator(`[data-boneco-item="${canela.id}"]`).scrollIntoViewIfNeeded();
        await pagina.screenshot({ path: join(RESULTADOS, `articulado-painel-${celular ? 'celular' : 'pc'}.png`) });
        await pagina.evaluate((id) => document.querySelector(`#conteudo-corte [data-boneco-ver="${id}"]`).click(), canela.id);
        const sobra = await pagina.evaluate(() => { const e = document.querySelector('#conteudo-corte'), d = e.getBoundingClientRect().right; return Math.max(...[...e.querySelectorAll('*')].filter((x) => x.offsetParent && !x.closest('.pe-painel') && !x.matches('.chave, .chave *')).map((x) => x.getBoundingClientRect().right - d)); });
        confere(sobra <= 0.5, `${nomeA}: o painel não sobra para o lado (${sobra})`);
        await pagina.evaluate(() => window.__fatiador.boneco.dividir());
        await livreA();
        const r = await pagina.evaluate(() => {
          const f = window.__fatiador, m = f.estado.malha, h = f.estado.historico, p = h.passos[h.posicao - 1];
          const l = new Map();
          m.objetos.forEach((o, io) => { for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) for (let k = 0; k < 3; k++) { const a = m.indices[t * 3 + k], b = m.indices[t * 3 + (k + 1) % 3], q = `${io}|${Math.min(a, b)}|${Math.max(a, b)}`; l.set(q, (l.get(q) || 0) + (a < b ? 1 : -1)); } });
          return { nomes: m.objetos.map((o) => o.nome), fechado: [...l.values()].every((n) => !n), conectores: p.painel.conectores.map((x) => x.tipo), avisos: [...document.querySelectorAll('.aviso-flutuante, .toast, #avisos > *')].map((x) => x.textContent).join(' | '), mapa: document.querySelector('#caixa-montagem') ? document.querySelector('#caixa-montagem').textContent : '' };
        });
        confere(r.fechado && r.nomes.filter((n) => /^Boneco/.test(n)).length === 10 && r.nomes.some((n) => /^Bola da junta/.test(n)), `${nomeA}: 10 partes fechadas: ${r.nomes.join(', ')}`);
        confere(r.conectores.filter((x) => x === 'dobradica').length === 6 && r.conectores.filter((x) => x === 'bola').length === 3, `${nomeA}: 6 dobradiças e 3 bolas`, r.conectores.join());
        confere(/dobradiça/.test(r.mapa), `${nomeA}: o mapa de montagem mostra a dobradiça`, r.mapa.slice(0, 300));
        await pagina.screenshot({ path: join(RESULTADOS, `articulado-dividido-${celular ? 'celular' : 'pc'}.png`) });
        if (!celular) {
          // o desenho dos conectores e a dobradiça virada para o outro lado
          const n = await pagina.evaluate(async () => { const f = window.__fatiador, h = f.estado.historico, p = h.passos[h.posicao - 1], k = p.painel.conectores.find((x) => x.tipo === 'dobradica' && !x.dois); f.estado.encaixes.plano = k.plano; f.estado.encaixes.escolhido = k.n; (await import('./js/oficina/secoes/encaixes.js')).renderizarPainelEncaixes(); return { n: k.n, ang: k.ang }; });
          confere(await pagina.locator(`#desenho-encaixes [data-conector="${n.n}"] rect`).count() === 3, 'PC: o desenho mostra a lingueta e as bochechas');
          await pagina.evaluate(() => document.querySelector('[data-encaixe-girar="180"]').click());
          await livreA();
          const depois = await pagina.evaluate((k) => { const h = window.__fatiador.estado.historico, c = h.passos[h.posicao - 1].painel.conectores.find((x) => x.n === k); return { cabe: c.cabe, ang: c.ang, motivo: c.motivo }; }, n.n);
          confere(depois.cabe && Math.abs(Math.cos(depois.ang - n.ang) + 1) < 1e-3, 'PC: "dobrar para o outro lado" refaz o corte', JSON.stringify(depois));
        }
        // boneco pequeno: os cotovelos ficam inteiros, com aviso
        await abrir(pequeno);
        await chave(true);
        c = await cortes();
        confere(c.filter((x) => x.tipo === 'antebraco' || x.tipo === 'canela').every((x) => !x.ligado), `${nomeA}: num boneco pequeno, cotovelo e joelho ficam inteiros`, JSON.stringify(c));
        // dobradiças de teste
        await pagina.evaluate(() => { window.__fatiador.boneco.fechar && window.__fatiador.boneco.fechar(); window.__fatiador.tela.usar('teste'); });
        await pagina.waitForTimeout(600);
        await pagina.locator('[data-dobradicas-abrir]').scrollIntoViewIfNeeded();
        await (celular ? pagina.tap('[data-dobradicas-abrir]') : pagina.click('[data-dobradicas-abrir]'));
        await pagina.waitForFunction(() => window.__fatiador.estado.malha && window.__fatiador.estado.malha.objetos.some((o) => /^Dobradiça 10/.test(o.nome)), null, { timeout: 60000 }).catch(() => {});
        await livreA();
        const t = await pagina.evaluate(() => window.__fatiador.estado.malha.objetos.map((o) => o.nome));
        confere(t.length === 6 && t.every((x) => /^Dobradiça (10|20|30) · de (dentro|fora)$/.test(x)), `${nomeA}: dobradiças de teste abertas`, t.join(', '));
        await pagina.evaluate(() => { document.querySelectorAll('#avisos > * button').forEach((b) => b.click()); const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Frente' && x.offsetParent); if (b) b.click(); });
        await pagina.waitForTimeout(900);
        await pagina.screenshot({ path: join(RESULTADOS, `articulado-teste-${celular ? 'celular' : 'pc'}.png`) });
        confere(erros.length === 0, `${nomeA}: sem erros no console`, erros.join(' | '));
        await contexto.close();
      }
    }

    // ---------------- faixas maciças (bloco 2.11) ----------------
    console.log('\n[faixas maciças]');
    if (rodar('purga')) {
      const livreP = async (pg) => { await pg.waitForTimeout(150); await pg.waitForFunction(() => !window.__fatiador.estado.ocupado, null, { timeout: 120000 }); };
      const { esferaFechada, pintada, corDaCara } = await import('../modelos-recorte.mjs');
      const rostoP = await gravarModeloDeTeste(pintada(esferaFechada(20, 128, 96), corDaCara, 3), 'rosto_purga.3mf');
      const lerP = (pg) => pg.evaluate(() => {
        const f = window.__fatiador, x = f.estado.purga;
        return {
          an: x.analise && { trocas: x.analise.trocas, gramas: x.analise.gramas, doArquivo: x.analise.doArquivo, camada: x.analise.camada },
          faixa: x.faixa, planos: f.visualizador.planosNaTela(), numero: (document.querySelector('#purga-numero') || {}).textContent || '',
          barras: document.querySelectorAll('#purga-alturas li').length, caras: document.querySelectorAll('#purga-alturas .cara').length,
          cores: [...document.querySelectorAll('#purga-cores li')].map((l) => l.textContent.trim()), passos: f.estado.historico.posicao,
        };
      });
      for (const [nomeA, aparelho] of [['PC', APARELHOS.pc4gb], ['S23', APARELHOS.s23]]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho);
        const tocar = (sel) => (nomeA === 'S23' ? pagina.tap(sel) : pagina.click(sel));
        await abrirModelo(pagina, rostoP);
        await tocar('#aba-cor');
        await tocar('#fita [data-ferramenta="purga"]');
        await pagina.waitForTimeout(300);
        await tocar('[data-purga-medir]');
        await livreP(pagina);
        await pagina.waitForTimeout(500);
        let r = await lerP(pagina);
        confere(r.an && r.an.trocas > 40 && r.an.gramas > 10 && /g de purga/.test(r.numero), `${nomeA}: mediu a purga do rosto (${r.numero.trim()}, ${r.an && r.an.trocas} trocas)`, JSON.stringify(r));
        confere(r.barras >= 8 && r.caras >= 1 && r.cores.length >= 2, `${nomeA}: gráfico por altura (${r.barras} barras) e custo de cada cor (${r.cores.join(' · ')})`);
        const alvos = await pagina.evaluate(() => [...document.querySelectorAll('#conteudo-purga button, #conteudo-purga select')].filter((b) => b.offsetParent).map((b) => Math.round(b.getBoundingClientRect().height)));
        if (nomeA === 'S23') confere(alvos.every((h) => h >= 44), `S23: botões com 44 px ou mais (${alvos.join(', ')})`);
        await pagina.evaluate(() => document.querySelectorAll('.aviso button, .toast button').forEach((b) => b.click()));
        await pagina.screenshot({ path: join(RESULTADOS, `purga-${nomeA.toLowerCase()}.png`) });
        await tocar('[data-purga-faixa]');
        await pagina.waitForTimeout(600);
        r = await lerP(pagina);
        confere(r.faixa && r.planos === 2, `${nomeA}: a faixa mais cara aparece na peça entre dois planos`);
        await pagina.screenshot({ path: join(RESULTADOS, `purga-faixa-${nomeA.toLowerCase()}.png`) });
        // como gastar menos (3.4b)
        if (nomeA === 'S23') await tocar('#fita [data-ferramenta="purga"]');
        await pagina.waitForTimeout(400);
        await tocar('[data-purga-dicas]');
        await livreP(pagina);
        await pagina.waitForTimeout(300);
        const lerE = () => pagina.evaluate(() => ({
          opcoes: [...document.querySelectorAll('#purga-opcoes > li')].map((l) => `${l.dataset.tipo}: ${l.querySelector('.purga-opcao').textContent.replace(/\s+/g, ' ').trim()}`),
          alturas: [...document.querySelectorAll('#purga-opcoes button')].map((b) => Math.round(b.getBoundingClientRect().height)),
          detalhes: window.__fatiador.estado.detalhes.ativo, passos: window.__fatiador.estado.historico.posicao, gramas: window.__fatiador.estado.purga.analise && window.__fatiador.estado.purga.analise.gramas,
        }));
        let e = await lerE();
        confere(/^detalhes: .*−\d+/.test(e.opcoes[0]) && e.opcoes.some((x) => /^copias/.test(x)) && e.alturas.every((h) => h >= 40), `${nomeA}: opções para gastar menos (${e.opcoes.join(' · ')})`, JSON.stringify(e));
        await pagina.evaluate(() => document.querySelector('#purga-opcoes').scrollIntoView({ block: 'start' }));
        await pagina.screenshot({ path: join(RESULTADOS, `purga-opcoes-${nomeA.toLowerCase()}.png`) });
        await tocar('#fita [data-ferramenta="incrustar"]');
        r = await lerP(pagina);
        confere(!r.faixa && r.planos === 0 && r.passos === 0, `${nomeA}: sair da ferramenta esconde a faixa, e o modelo não mudou`);
        if (nomeA === 'PC') {
          // leva à ferramenta (Destacar detalhe) e faz na hora (juntar duas cores)
          await pagina.evaluate(() => window.__fatiador.purga.usar(0));
          await livreP(pagina);
          e = await lerE();
          confere(e.detalhes && e.passos === 0, 'PC: "Ver os detalhes" abre o Destacar detalhe, sem mudar o modelo', JSON.stringify(e));
          await pagina.evaluate(async () => { const f = window.__fatiador; f.detalhes.fechar(); f.estado.malha.filamentos = [{ cor: '#FFFFFF', tipo: 'PLA' }, { cor: '#C12E1F', tipo: 'PLA' }, { cor: '#C5301F', tipo: 'PLA' }]; await f.purga.medir(); await f.purga.dicas(); });
          const g0 = (await lerE()).gramas;
          const feito = await pagina.evaluate(() => window.__fatiador.purga.usar(window.__fatiador.estado.purga.dicas.opcoes.findIndex((o) => o.tipo === 'juntar')));
          await livreP(pagina);
          e = await lerE();
          confere(feito && e.passos === 1 && e.gramas < g0, `PC: juntar cores parecidas faz um passo e mede de novo (${Math.round(g0)} → ${Math.round(e.gramas)} g)`, JSON.stringify(e));
          await pagina.evaluate(() => window.__fatiador.desfazer());
          await livreP(pagina);
          confere((await lerE()).passos === 0, 'PC: um Desfazer volta as cores');
          await pagina.evaluate(() => { window.__fatiador.pecas.ligar(true); window.__fatiador.pecas.todas(); window.__fatiador.pecas.escalar([0.8, 0.8, 0.8]); });
          await livreP(pagina);
          r = await lerP(pagina);
          confere(!r.an && r.passos === 1, 'PC: mudou o modelo, a medida antiga sai do painel');
        }
        confere(erros.length === 0, `${nomeA}: sem erros no console`, erros.join(' | '));
        await contexto.close();
      }
    }

    if (rodar('proporcoes')) {
      const livreO = async (pg) => { await pg.waitForTimeout(150); await pg.waitForFunction(() => !window.__fatiador.estado.ocupado, null, { timeout: 120000 }); };
      const { bonecoDeOlhos } = await import('../modelos-boneco.mjs');
      const bonecoP = await gravarModeloDeTeste(bonecoDeOlhos(), 'boneco_proporcoes.3mf');
      const lerO = (pg) => pg.evaluate(() => {
        const f = window.__fatiador, m = f.estado.malha, b = f.estado.boneco, h = f.estado.historico, P = m.posicoes, T = f.visualizador.peca.geometry.attributes.position.array;
        const alto = (p) => { let lo = Infinity, hi = -Infinity, x = 0; for (let i = 0; i < p.length; i += 3) { lo = Math.min(lo, p[i + 2]); hi = Math.max(hi, p[i + 2]); x = Math.max(x, Math.abs(p[i] - p[0])); } return hi - lo; };
        return {
          ativo: b.ativo, modo: b.modo, linhas: [...document.querySelectorAll('#lista-proporcoes [data-prop-item]')].map((l) => l.querySelector('.auto-nome').textContent), abertas: document.querySelectorAll('[data-prop-chave]').length,
          alto: alto(P), altoNaTela: alto(T), aplicar: !!document.querySelector('[data-prop-aplicar]:not([disabled])'), deformada: !!f.visualizador.deformada, rotulos: f.visualizador.contarDivisao(),
          avisos: [...document.querySelectorAll('#prop-avisos p')].map((x) => x.dataset.tipo), pintura: m.pinturaCor ? m.pinturaCor.codigos.length : 0, nTri: m.indices.length / 3, passos: h.passos.slice(0, h.posicao).map((x) => x.rotulo),
        };
      });
      for (const [nomeA, aparelho] of [['PC', APARELHOS.pc4gb], ['S23', APARELHOS.s23]]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho);
        const tocar = (sel) => (nomeA === 'S23' ? pagina.tap(sel) : pagina.click(sel));
        await abrirModelo(pagina, bonecoP);
        const antes = await lerO(pagina);
        await tocar('#aba-mesa');
        await tocar('#fita [data-ferramenta="proporcoes"]');
        await pagina.waitForTimeout(300);
        await pagina.screenshot({ path: join(RESULTADOS, `proporcoes-mesa-${nomeA.toLowerCase()}.png`) });
        await tocar('[data-prop-abrir="proporcoes"]');
        await livreO(pagina);
        await pagina.waitForTimeout(500);
        let r = await lerO(pagina);
        confere(r.ativo && r.modo === 'proporcoes' && r.linhas[0] === 'Cabeça' && r.linhas.includes('Braços') && r.linhas.includes('Pernas') && r.abertas === 1 && r.rotulos >= 5, `${nomeA}: achou as partes (${r.linhas.join(', ')})`, JSON.stringify(r));
        const alvos = await pagina.evaluate(() => [...document.querySelectorAll('#conteudo-corte button, #conteudo-corte input[type="range"], #conteudo-corte input[type="number"]')].filter((b) => b.offsetParent).map((b) => Math.round(b.getBoundingClientRect().height)));
        if (nomeA === 'S23') confere(alvos.every((h) => h >= 44), `S23: alvos com 44 px ou mais (${Math.min(...alvos)})`, alvos.join());
        await tocar('[data-prop-pct="200"]');
        await pagina.waitForTimeout(500);
        r = await lerO(pagina);
        confere(r.altoNaTela > antes.alto + 25 && r.alto === antes.alto && r.deformada && r.aplicar, `${nomeA}: a prévia mostra a cabeça a 200 % (${antes.alto.toFixed(0)} → ${r.altoNaTela.toFixed(0)} mm) sem tocar na peça`, JSON.stringify(r));
        await pagina.evaluate(() => { document.querySelectorAll('.aviso button, .toast button').forEach((b) => b.click()); window.__fatiador.visualizador.enquadrar('frente'); });
        await pagina.waitForTimeout(300);
        await pagina.screenshot({ path: join(RESULTADOS, `proporcoes-${nomeA.toLowerCase()}.png`) });
        // braços pela régua e o valor digitado; depois só um lado
        await tocar('[data-prop-ver="braco"]');
        await pagina.fill('[data-prop-valor]', '150');
        await pagina.press('[data-prop-valor]', 'Enter');
        await pagina.waitForTimeout(400);
        const pcts = () => pagina.evaluate(() => { const b = window.__fatiador.estado.boneco; return b.cortes.filter((c) => c.tipo === 'braco').map((c) => b.prop.ajustes.get(c.id).pct).join(); });
        confere((await pcts()) === '150,150', `${nomeA}: valor digitado muda os dois braços`);
        if (nomeA === 'PC') {
          await pagina.evaluate(() => { const f = window.__fatiador; f.proporcoes.juntos(false); const l = f.proporcoes.linhas().find((x) => x.nome === 'Braço direito'); f.proporcoes.ajustar(l.chave, { pct: 20 }); });
          confere((await pcts()).split(',').sort().join() === '150,25', 'PC: um lado só, e o mínimo é 25 %', await pcts());
          await pagina.waitForTimeout(500);
          r = await lerO(pagina);
          confere(r.avisos.includes('fina'), `PC: avisa a parede fina (${r.avisos.join()})`);
          await pagina.evaluate(() => { const f = window.__fatiador; const l = f.proporcoes.linhas().find((x) => x.nome === 'Braço direito'); f.proporcoes.ajustar(l.chave, { pct: 150 }); });
          // trocar para Dividir boneco e voltar guarda os tamanhos
          await pagina.evaluate(() => window.__fatiador.tela.usar('boneco'));
          await pagina.waitForTimeout(400);
          r = await lerO(pagina);
          confere(r.modo === 'boneco' && !r.deformada && (await pagina.isVisible('[data-boneco-dividir]')), 'PC: em Dividir boneco a peça volta ao normal, com as mesmas partes', JSON.stringify(r));
          await pagina.evaluate(() => window.__fatiador.tela.usar('proporcoes'));
          await pagina.waitForTimeout(400);
          r = await lerO(pagina);
          confere(r.modo === 'proporcoes' && r.deformada && (await pcts()) === '150,150', 'PC: de volta às Proporções, os tamanhos continuam');
        }
        await tocar('[data-prop-aplicar]');
        await livreO(pagina);
        await pagina.waitForTimeout(500);
        r = await lerO(pagina);
        confere(!r.ativo && !r.deformada && r.alto > antes.alto + 25 && r.nTri === antes.nTri && r.pintura === antes.pintura && r.passos.length === 1 && /Cabeça 200 %, Braços 150 %/.test(r.passos[0]), `${nomeA}: aplicado num passo só, com a pintura (${r.passos.join()})`, JSON.stringify(r));
        await pagina.evaluate(() => window.__fatiador.visualizador.enquadrar('frente'));
        await pagina.screenshot({ path: join(RESULTADOS, `proporcoes-feito-${nomeA.toLowerCase()}.png`) });
        await pagina.evaluate(() => window.__fatiador.desfazer());
        await livreO(pagina);
        await pagina.waitForTimeout(400);
        r = await lerO(pagina);
        confere(Math.abs(r.alto - antes.alto) < 1e-3 && !r.passos.length, `${nomeA}: Desfazer volta a peça`, JSON.stringify(r));
        if (nomeA === 'PC') {
          // o cartoon boy vem em 9 peças montadas: juntar e achar, a cabeça a 200 %
          await abrirModelo(pagina, join(RAIZ, 'testes', 'modelos', 'cartoon boy 3d model(1).3mf'));
          await pagina.evaluate(() => window.__fatiador.proporcoes.abrir());
          await pagina.waitForSelector('[data-prop-juntar]', { timeout: 20000 });
          await tocar('[data-prop-juntar]');
          await livreO(pagina);
          await pagina.waitForFunction(() => window.__fatiador.estado.boneco.prop && !window.__fatiador.estado.ocupado, null, { timeout: 60000 });
          r = await lerO(pagina);
          confere(r.linhas[0] === 'Cabeça' && r.linhas.includes('Pernas') && r.passos.length === 1, `PC: cartoon boy em 9 peças, juntou e achou (${r.linhas.join(', ')})`, JSON.stringify(r));
          const a0 = r.alto;
          await tocar('[data-prop-pct="200"]');
          await tocar('[data-prop-aplicar]');
          await livreO(pagina);
          await pagina.waitForTimeout(400);
          r = await lerO(pagina);
          confere(r.alto > a0 + 20 && r.passos.length === 2, `PC: cartoon boy com a cabeça a 200 % (${a0.toFixed(0)} → ${r.alto.toFixed(0)} mm)`, JSON.stringify(r));
          await pagina.evaluate(() => window.__fatiador.visualizador.enquadrar('frente'));
          await pagina.screenshot({ path: join(RESULTADOS, 'proporcoes-cartoon.png') });
        }
        confere(erros.length === 0, `${nomeA}: sem erros no console`, erros.join(' | '));
        await contexto.close();
      }
    }

    if (rodar('pose')) {
      const livreJ = async (pg) => { await pg.waitForTimeout(150); await pg.waitForFunction(() => !window.__fatiador.estado.ocupado, null, { timeout: 120000 }); };
      const { bonecoDeOlhos } = await import('../modelos-boneco.mjs');
      const bonecoJ = await gravarModeloDeTeste(bonecoDeOlhos(), 'boneco_pose.3mf');
      const lerJ = (pg) => pg.evaluate(() => {
        const f = window.__fatiador, b = f.estado.boneco, h = f.estado.historico, m = f.estado.malha, p = b.prop, caixa = (P) => { let x0 = Infinity, x1 = -Infinity, z1 = -Infinity; for (let i = 0; i < P.length; i += 3) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); z1 = Math.max(z1, P[i + 2]); } return [x1 - x0, z1]; };
        return {
          modo: b.modo, ativo: b.ativo, ferramenta: f.tela.ferramentaNaTela, linhas: [...document.querySelectorAll('#lista-proporcoes .auto-nome')].map((x) => x.textContent), reguas: document.querySelectorAll('[data-prop-giro]').length,
          giros: p ? b.cortes.filter((c) => c.tipo === 'braco').map((c) => p.ajustes.get(c.id).giro.join('/')) : null, soltas: p && p.ar ? p.ar.soltas.length : null, area: p && p.ar ? p.ar.area : null, antes: p && p.arAntes ? p.arAntes.area : null,
          avisos: [...document.querySelectorAll('#prop-avisos p')].map((x) => `${x.dataset.tipo}: ${x.textContent}`), cortar: !!document.querySelector('[data-prop-dividir]'),
          tela: caixa(f.visualizador.peca.geometry.attributes.position.array), peca: caixa(m.posicoes), pintura: m.pinturaCor.codigos.length, passos: h.passos.slice(0, h.posicao).map((x) => x.rotulo),
        };
      });
      for (const [nomeA, aparelho] of [['PC', APARELHOS.pc4gb], ['S23', APARELHOS.s23]]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho);
        const tocar = (sel) => (nomeA === 'S23' ? pagina.tap(sel) : pagina.click(sel));
        const regua = (sel, v) => pagina.locator(sel).evaluate((el, x) => { el.value = x; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, v);
        await abrirModelo(pagina, bonecoJ);
        const antes = await lerJ(pagina);
        await tocar('#aba-mesa');
        await tocar('#fita [data-ferramenta="pose"]');
        await tocar('[data-prop-abrir="pose"]');
        await livreJ(pagina);
        await pagina.waitForTimeout(600);
        let r = await lerJ(pagina);
        confere(r.modo === 'pose' && r.reguas === 3 && r.linhas.includes('Braço direito') && r.soltas === 2, `${nomeA}: achou as partes, um lado por vez, as duas mãos no ar (${r.linhas.join(', ')})`, JSON.stringify(r));
        const chave = await pagina.evaluate(() => window.__fatiador.proporcoes.linhas().find((x) => x.nome === 'Braço direito').chave);
        await tocar(`[data-prop-ver="${chave}"]`);
        await regua('[data-prop-giro="1"]', '-40');
        await pagina.waitForTimeout(600);
        r = await lerJ(pagina);
        confere(r.giros.filter((x) => x === '0/-40/0').length === 1 && r.giros.includes('0/0/0') && r.tela[0] < r.peca[0] - 3 && r.soltas === 2 && r.avisos.some((x) => /solta: 2 lugares nascem no ar.*Braço direito, a 5\d mm/.test(x)), `${nomeA}: braço para baixo, a mão nasce mais baixo (${r.avisos.join(' · ')})`, JSON.stringify(r));
        const alvos = await pagina.evaluate(() => [...document.querySelectorAll('#conteudo-corte button, #conteudo-corte input[type="range"], #conteudo-corte input[type="number"]')].filter((b) => b.offsetParent).map((b) => Math.round(b.getBoundingClientRect().height)));
        if (nomeA === 'S23') confere(alvos.every((h) => h >= 44), `S23: alvos com 44 px ou mais (${Math.min(...alvos)})`, alvos.join());
        await pagina.evaluate(() => { document.querySelectorAll('.aviso-rapido button').forEach((b) => b.click()); window.__fatiador.visualizador.enquadrar('frente'); });
        await pagina.waitForTimeout(300);
        await pagina.screenshot({ path: join(RESULTADOS, `pose-${nomeA.toLowerCase()}.png`) });
        await regua('[data-prop-giro="1"]', '35');
        await pagina.waitForTimeout(600);
        r = await lerJ(pagina);
        confere(r.soltas === 1 && r.avisos.some((x) => /Um lugar nasce.*Braço esquerdo.*Antes eram 2/.test(x)), `${nomeA}: braço levantado, a mão dele já não nasce solta`, JSON.stringify(r));
        if (nomeA === 'PC') {
          await tocar('[data-prop-juntos]');
          await pagina.waitForTimeout(400);
          r = await lerJ(pagina);
          confere(new Set(r.giros).size === 1, `PC: os dois lados juntos (${r.giros.join()})`);
          await tocar('[data-prop-noar]');
          r = await lerJ(pagina);
          confere(r.soltas === null, 'PC: dá para esconder o que fica no ar', JSON.stringify(r));
          await pagina.evaluate(() => { const f = window.__fatiador; f.proporcoes.ajustar('braco', { graus: [1, 35] }); });
          // exportar sem aplicar avisa
          await pagina.evaluate(() => { window.__fatiador.exportar3mf(); });
          await pagina.waitForSelector('dialog[open]', { timeout: 5000 });
          confere(/ainda não foi aplicada/.test(await pagina.textContent('dialog[open]')), 'PC: exportar sem aplicar avisa');
          await pagina.keyboard.press('Escape');
          await pagina.waitForTimeout(300);
          await pagina.evaluate(() => { const f = window.__fatiador; if (document.querySelector('dialog[open]')) document.querySelector('dialog[open]').close(); return f.estado.ocupado; });
          await livreJ(pagina);
        }
        await tocar('[data-prop-aplicar]');
        await livreJ(pagina);
        await pagina.waitForTimeout(400);
        r = await lerJ(pagina);
        confere(!r.ativo && r.passos.length === 1 && /^Pose: Braço.* 35°/.test(r.passos[0]) && r.peca[0] < antes.peca[0] - 1 && r.pintura === antes.pintura, `${nomeA}: aplicada (${r.passos.join()})`, JSON.stringify(r));
        confere(erros.length === 0, `${nomeA}: sem erros no console`, erros.join(' | '));
        await contexto.close();
      }
    }

    if (rodar('preparar boneco')) {
      const livreP = async (pg) => { await pg.waitForTimeout(200); await pg.waitForFunction(() => { const e = window.__fatiador.estado; return !e.ocupado && !e.preparo.procurando; }, null, { timeout: 180000 }); };
      const { bonecoListrado } = await import('../modelos-boneco.mjs');
      const listrado = await gravarModeloDeTeste(bonecoListrado(), 'boneco_listrado.3mf');
      const lerP = (pg) => pg.evaluate(() => {
        const f = window.__fatiador, m = f.estado.malha, x = f.estado.preparo, h = f.estado.historico;
        return {
          ativo: x.ativo, volta: !document.querySelector('#volta-preparo').hidden, ligados: f.preparo.ligados(), planos: f.visualizador.planosNaTela(), linhas: f.visualizador.segmentosNaTela(),
          itens: Object.fromEntries([...document.querySelectorAll('#lista-preparo .preparo-passo')].map((l) => [l.dataset.passo, `${l.className} | ${l.textContent.replace(/\s+/g, ' ').trim()}`])),
          objetos: m.objetos.length, tris: m.indices.length / 3, passos: h.passos.slice(0, h.posicao).map((p) => p.rotulo), ferramenta: document.querySelector('#gaveta').dataset.ferramenta,
        };
      });
      for (const [nomeA, aparelho] of [['PC', APARELHOS.pc4gb], ['S23', APARELHOS.s23]]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho);
        const tocar = (sel) => (nomeA === 'S23' ? pagina.tap(sel) : pagina.click(sel));
        await abrirModelo(pagina, listrado);
        const antes = await lerP(pagina);
        await pagina.evaluate(() => { window.__fatiador.tela.usar('preparar'); });
        await pagina.waitForTimeout(300);
        await tocar('#conteudo-corte [data-preparo-abrir]');
        await livreP(pagina);
        await pagina.waitForTimeout(700);
        let r = await lerP(pagina);
        confere(r.ativo && r.ferramenta === 'preparar' && Object.keys(r.itens).join() === 'malha,cores,pe,prop,base,faixas,dividir,detalhes,placas', `${nomeA}: a lista vem na ordem de fazer`, JSON.stringify(r));
        confere(r.ligados.join() === 'faixas,dividir,detalhes,placas' && /desligado/.test(r.itens.pe) && /8 mm/.test(r.itens.pe), `${nomeA}: liga o que dá para fazer sozinho e deixa desligado o corte de 8 mm (${r.ligados.join()})`, JSON.stringify(r.itens));
        confere(/6 partes/.test(r.itens.dividir) && /5 faixas/.test(r.itens.faixas) && /2 detalhes/.test(r.itens.detalhes), `${nomeA}: diz o que achou em cada passo`, JSON.stringify(r.itens));
        confere(r.planos === 5 && r.linhas > 60, `${nomeA}: 5 cortes, faixas e olhos desenhados na peça`, `${r.planos} ${r.linhas}`);
        confere(r.objetos === antes.objetos && r.tris === antes.tris && r.passos.length === 0, `${nomeA}: nada mudou na peça`);
        const alvos = await pagina.evaluate(() => [...document.querySelectorAll('#conteudo-corte button, #conteudo-corte label')].filter((b) => b.offsetParent).map((b) => Math.round(b.getBoundingClientRect().height)));
        if (nomeA === 'S23') confere(alvos.every((h) => h >= 44), `S23: botões com 44 px ou mais (${alvos.join(', ')})`);
        await pagina.screenshot({ path: join(RESULTADOS, `preparar-lista-${nomeA.toLowerCase()}.png`) });
        // desligar um passo tira ele da peça; "Ver" mostra só um
        await tocar('.preparo-nome:has([data-preparo-ligar="dividir"])');
        r = await lerP(pagina);
        confere(!r.ligados.includes('dividir') && r.planos === 0 && r.linhas > 60, `${nomeA}: desligar a divisão tira os cortes da prévia`, JSON.stringify(r.ligados));
        await tocar('.preparo-nome:has([data-preparo-ligar="dividir"])');
        await tocar('[data-preparo-ver="dividir"]');
        await pagina.waitForTimeout(700);
        r = await lerP(pagina);
        confere(r.planos === 5 && r.linhas === 0, `${nomeA}: "Ver" mostra só os cortes`, `${r.planos} ${r.linhas}`);
        await pagina.screenshot({ path: join(RESULTADOS, `preparar-ver-${nomeA.toLowerCase()}.png`) });
        await pagina.evaluate(() => { window.__fatiador.preparo.ver('dividir'); window.__fatiador.tela.lado('ajustes'); });
        if (nomeA === 'S23') await pagina.evaluate(() => { const p = document.querySelector('#abrir-painel'); if (p.getAttribute('aria-expanded') !== 'true') p.click(); });
        await pagina.waitForTimeout(500);
        // "Ajustar" abre a ferramenta; "Voltar" traz a mesma lista na hora
        await tocar('[data-preparo-ajustar="detalhes"]');
        await livreP(pagina);
        await pagina.waitForTimeout(400);
        r = await lerP(pagina);
        confere(!r.ativo && r.volta && r.ferramenta === 'detalhe', `${nomeA}: Ajustar abre o Destacar detalhe, com o botão de voltar`, JSON.stringify(r));
        await pagina.screenshot({ path: join(RESULTADOS, `preparar-ajustar-${nomeA.toLowerCase()}.png`) });
        await tocar('#volta-preparo .botao');
        await pagina.waitForTimeout(300);
        r = await lerP(pagina);
        confere(r.ativo && !r.volta && r.ligados.join() === 'faixas,dividir,detalhes,placas' && r.planos === 5, `${nomeA}: Voltar traz a lista de antes, sem procurar de novo`, JSON.stringify(r));
        // cancelar no meio
        await pagina.evaluate(() => { const f = window.__fatiador; f.estado.preparo.completo = false; f.preparo.abrir(); });
        await pagina.waitForFunction(() => !document.querySelector('#progresso-cancelar').hidden, null, { timeout: 20000 });
        await pagina.evaluate(() => document.querySelector('#progresso-cancelar').click());
        await livreP(pagina);
        r = await lerP(pagina);
        confere(!r.ativo && r.tris === antes.tris, `${nomeA}: Cancelar para a procura e nada muda`);
        // "Fazer tudo": cada passo é um passo do histórico; o resumo fica no painel
        const fila = () => pagina.evaluate(() => (window.__fatiador.estado.preparo.fila || []).map((f) => `${f.id}:${f.estado} ${f.texto} ${f.avisos.join(' ')}`));
        await pagina.evaluate(() => { window.__fatiador.preparo.abrir(); });
        await livreP(pagina);
        await tocar('[data-preparo-fazer]');
        await pagina.waitForFunction(() => { const s = window.__fatiador.estado.preparo; return s.fila && !s.aplicando; }, null, { timeout: 180000 });
        await pagina.waitForTimeout(900);
        r = await lerP(pagina);
        let q = await fila();
        confere(q.length === 4 && q.every((x) => /:feito/.test(x)) && /6 partes, com \d+ pinos/.test(q[1]), `${nomeA}: fez os 4 passos (${q.join(' · ')})`, q.join(' | '));
        confere(r.passos.length === 4 && r.objetos > 12, `${nomeA}: cada um é um passo do histórico (${r.passos.join(' · ')})`, JSON.stringify(r.passos));
        const abertos = await pagina.evaluate(() => window.__fatiador.estado.malha.objetos.filter((o) => !o.partes.every((p) => { // toda aresta com o par dela?
          const { posicoes: P, indices: I } = window.__fatiador.estado.malha, n = new Map(), k = (v) => `${P[v * 3].toFixed(4)},${P[v * 3 + 1].toFixed(4)},${P[v * 3 + 2].toFixed(4)}`;
          for (let t = p.primeiroTriangulo * 3; t < (p.primeiroTriangulo + p.numTriangulos) * 3; t += 3) for (const e of [0, 1, 2]) { const a = k(I[t + e]), b = k(I[t + ((e + 1) % 3)]); if (a === b) continue; const id = a < b ? `${a}|${b}` : `${b}|${a}`; n.set(id, (n.get(id) || 0) + (a < b ? 1 : -1)); }
          return [...n.values()].every((x) => x === 0);
        })).map((o) => o.nome));
        confere(abertos.length === 0, `${nomeA}: todas as peças fechadas`, abertos.join());
        // a conferência do fim (2.13c)
        const conf = () => pagina.evaluate(() => ({ linhas: Object.fromEntries([...document.querySelectorAll('#conferencia-preparo li')].map((l) => [l.dataset.confere, `${l.className} ${l.textContent.replace(/\s+/g, ' ').trim()}`])), vendo: !!window.__fatiador.visualizador.divisao, purga: !!window.__fatiador.estado.purga.analise }));
        let c = await conf();
        confere(/8 peças e 8 pinos \(3 de reserva\)/.test(c.linhas.pecas) && /certo/.test(c.linhas.fechadas) && /certo/.test(c.linhas.cabe) && /4 filamentos/.test(c.linhas.cores) && /purga/.test(c.linhas.purga) && c.purga, `${nomeA}: conferência no fim (${Object.values(c.linhas).join(' · ')})`, JSON.stringify(c));
        await pagina.screenshot({ path: join(RESULTADOS, `preparar-pronto-${nomeA.toLowerCase()}.png`) });
        await tocar('[data-preparo-ar]');
        await pagina.waitForTimeout(1200);
        c = await conf();
        confere(c.vendo, `${nomeA}: "Ver" pinta na peça o que fica sem apoio`);
        await pagina.screenshot({ path: join(RESULTADOS, `preparar-no-ar-${nomeA.toLowerCase()}.png`) });
        await pagina.evaluate(() => { window.__fatiador.preparo.ar(); const p = document.querySelector('#abrir-painel'); if (p && p.offsetParent && p.getAttribute('aria-expanded') !== 'true') p.click(); });
        await pagina.waitForTimeout(400);
        confere(!(await conf()).vendo, `${nomeA}: de novo, tira o vermelho`);
        if (nomeA === 'PC') {
          const b = await exportar(pagina, () => pagina.evaluate(() => { window.__fatiador.exportar3mf(); }));
          const v = b && b.buffer ? await ler3mf(b.buffer, JSZip) : { objetos: [] };
          confere(v.objetos.length === r.objetos, `PC: 3MF de ida e volta com ${r.objetos} peças`, String(v.objetos.length));
        }
        await tocar('[data-preparo-desfazer]');
        await livreP(pagina);
        await pagina.waitForTimeout(500);
        r = await lerP(pagina);
        confere(r.passos.length === 0 && r.tris === antes.tris && r.objetos === antes.objetos && r.ativo && r.ligados.length === 4 && r.planos === 5, `${nomeA}: Desfazer tudo volta ao começo, com a lista pronta`, JSON.stringify(r));
        // o que foi desligado continua desligado no próximo boneco; ligar de novo esquece
        await pagina.evaluate(async () => { const f = window.__fatiador; f.preparo.ligar('detalhes', false); await f.preparo.fazer(); });
        await livreP(pagina);
        await pagina.evaluate(() => { document.querySelector('[data-preparo-desfazer]').click(); });
        await livreP(pagina);
        await pagina.reload();
        await pagina.waitForFunction(() => document.documentElement.dataset.pronto === 'sim', null, { timeout: 30000 });
        await abrirModelo(pagina, listrado);
        await pagina.evaluate(() => { window.__fatiador.preparo.abrir(); });
        await livreP(pagina);
        r = await lerP(pagina);
        confere(r.ligados.join() === 'faixas,dividir,placas' && /como da última vez/.test(r.itens.detalhes), `${nomeA}: o passo desligado continua desligado no próximo boneco`, JSON.stringify(r.itens));
        await pagina.evaluate(() => { window.__fatiador.preparo.ligar('detalhes', true); });
        // parar no meio: o que já foi feito fica, o resto espera
        await pagina.evaluate(() => { const f = window.__fatiador; f.preparo.fazer(); const t = setInterval(() => { if (f.estado.preparo.fila[0].estado === 'feito') { clearInterval(t); document.querySelector('#progresso-cancelar').click(); } }, 5); });
        await pagina.waitForFunction(() => { const s = window.__fatiador.estado.preparo; return s.fila && !s.aplicando; }, null, { timeout: 180000 });
        await livreP(pagina);
        q = await fila();
        r = await lerP(pagina);
        confere(/^faixas:feito/.test(q[0]) && /:espera/.test(q[3]) && r.passos.length >= 1 && r.passos.length < 4, `${nomeA}: Cancelar para entre um passo e outro (${r.passos.length} feito)`, q.join(' | '));
        confere(erros.length === 0, `${nomeA}: sem erros no console`, erros.join(' | '));
        await contexto.close();
      }
    }

    // os bonecos de verdade, de aberto a pronto nas placas com um toque (o "pronto quando" do bloco 2.13)
    for (const [parte, arquivo, espera] of [
      ['preparar o smile', 'boneco_smile_azul_branco.3mf', { emPecas: false, placas: 1 }],
      ['preparar o tripo', 'tripo_convert_22b41b5c_fatiador.3mf', { emPecas: true, placas: 7 }],
    ]) {
      if (!rodar(parte) || !existsSync(join(RAIZ, 'testes', 'modelos', arquivo))) continue;
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await abrirModelo(pagina, join(RAIZ, 'testes', 'modelos', arquivo));
      const t0 = Date.now();
      await pagina.evaluate(() => window.__fatiador.preparo.abrir());
      const t1 = Date.now();
      const lista = await pagina.evaluate(() => { const s = window.__fatiador.estado.preparo; return { forma: s.forma, planos: Object.entries(s.planos).map(([k, p]) => `${k}:${p.estado} ${p.texto} ${p.avisos.join(' ')}`) }; });
      confere(lista.forma && lista.forma.emPecas === espera.emPecas, `${parte}: lista em ${Math.round((t1 - t0) / 1000)} s, boneco ${lista.forma && lista.forma.emPecas ? `em ${lista.forma.n} peças` : 'inteiro'} (${lista.planos.join(' · ')})`);
      await pagina.screenshot({ path: join(RESULTADOS, `${parte.replace(/ /g, '-')}-lista.png`) });
      const fim = await pagina.evaluate(async () => {
        const f = window.__fatiador, fila = await f.preparo.fazer(), m = f.estado.malha;
        const { posicoes: P, indices: I } = m, abertos = [];
        for (const o of m.objetos) for (const p of o.partes) {
          const n = new Map(), ids = new Map(), k = (v) => { const c = `${P[v * 3]},${P[v * 3 + 1]},${P[v * 3 + 2]}`; if (!ids.has(c)) ids.set(c, ids.size); return ids.get(c); };
          for (let t = p.primeiroTriangulo * 3; t < (p.primeiroTriangulo + p.numTriangulos) * 3; t += 3) for (const e of [0, 1, 2]) { const a = k(I[t + e]), b = k(I[t + ((e + 1) % 3)]); if (a === b) continue; const id = a < b ? a * 4e6 + b : b * 4e6 + a; n.set(id, (n.get(id) || 0) + (a < b ? 1 : -1)); }
          let ruins = 0; for (const x of n.values()) if (x) ruins++;
          if (ruins) abertos.push(`${o.nome} (${ruins})`);
        }
        return { fila: fila.map((x) => `${x.id}:${x.estado} ${x.texto} ${x.avisos.join(' ')}`), falhou: fila.filter((x) => x.estado === 'falhou' || x.estado === 'espera').length, abertos, objetos: m.objetos.length, placas: m.placas.filter((p) => p.objetos.length).length, conf: [...document.querySelectorAll('#conferencia-preparo li')].map((l) => l.textContent.replace(/\s+/g, ' ').trim()) };
      });
      confere(fim.conf.length === 6 && /Todas fechadas/.test(fim.conf[1]), `${parte}: conferência (${fim.conf.join(' · ')})`);
      confere(fim.placas === espera.placas, `${parte}: peças em ${fim.placas} placa(s)`);
      confere(fim.falhou === 0, `${parte}: tudo feito em ${Math.round((Date.now() - t1) / 1000)} s (${fim.fila.join(' · ')})`);
      confere(fim.abertos.length === 0, `${parte}: ${fim.objetos} peças, todas fechadas`, fim.abertos.join());
      await pagina.waitForTimeout(900);
      await pagina.screenshot({ path: join(RESULTADOS, `${parte.replace(/ /g, '-')}-pronto.png`) });
      const b = await exportar(pagina, () => pagina.evaluate(() => { window.__fatiador.exportar3mf(); }));
      const v = b && b.buffer ? await ler3mf(b.buffer, JSZip) : { objetos: [] };
      confere(v.objetos.length === fim.objetos, `${parte}: 3MF de ida e volta com ${fim.objetos} peças`, String(v.objetos.length));
      confere(erros.length === 0, `${parte}: sem erros no console`, erros.join(' | '));
      await contexto.close();
    }

    if (rodar('destacar detalhe')) {
      const livreD = async (pg) => { await pg.waitForTimeout(150); await pg.waitForFunction(() => !window.__fatiador.estado.ocupado, null, { timeout: 120000 }); };
      const { esferaFechada, pintada, corDaCara } = await import('../modelos-recorte.mjs');
      const rosto = await gravarModeloDeTeste(pintada(esferaFechada(20, 128, 96), corDaCara, 3), 'rosto_detalhes.3mf');
      const lerD = (pg) => pg.evaluate(() => {
        const f = window.__fatiador, m = f.estado.malha, x = f.estado.detalhes, h = f.estado.historico;
        return {
          ativo: x.ativo, marcados: x.marcados.size, ver: x.ver, linhas: f.visualizador.segmentosNaTela(),
          itens: [...document.querySelectorAll('#lista-detalhes .detalhe-item')].map((l) => l.textContent.replace(/\s+/g, ' ').trim()),
          botao: (document.querySelector('[data-detalhes-destacar]') || {}).textContent || '',
          objetos: m.objetos.map((o) => ({ nome: o.nome, fil: o.partes[0].extrusora })),
          passos: h.passos.slice(0, h.posicao).map((p) => p.rotulo),
        };
      });
      for (const [nomeA, aparelho] of [['PC', APARELHOS.pc4gb], ['S23', APARELHOS.s23]]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho);
        const tocar = (sel) => (nomeA === 'S23' ? pagina.tap(sel) : pagina.click(sel));
        await abrirModelo(pagina, rosto);
        await pagina.evaluate(() => window.__fatiador.detalhes.abrir());
        await livreD(pagina);
        await pagina.waitForTimeout(700);
        let r = await lerD(pagina);
        confere(r.ativo && r.itens.length === 6 && r.marcados === 6 && r.linhas > 100, `${nomeA}: achou os 6 detalhes do rosto, com as bordas desenhadas (${r.itens.join(' · ')})`, JSON.stringify(r));
        confere(r.itens.filter((x) => /dentro do de cima/.test(x)).length === 2, `${nomeA}: a pupila aparece dentro do olho`);
        const alvos = await pagina.evaluate(() => [...document.querySelectorAll('#conteudo-corte button, #conteudo-corte select, #conteudo-corte .detalhe-marca')].filter((b) => b.offsetParent).map((b) => Math.round(b.getBoundingClientRect().height)));
        if (nomeA === 'S23') confere(alvos.every((h) => h >= 44), `S23: botões com 44 px ou mais (${alvos.join(', ')})`);
        await pagina.screenshot({ path: join(RESULTADOS, `detalhes-lista-${nomeA.toLowerCase()}.png`) });
        // sem a pupila o olho teria duas cores: desmarcar ela tira o olho; marcar o olho traz os dois
        const [olho, pupila] = await pagina.evaluate(() => { const l = window.__fatiador.estado.detalhes.analise.detalhes, o = l.find((d) => d.cor === 2); return [o.id, l.find((d) => d.dentro === o.id).id]; });
        await tocar(`[data-detalhe-marcar="${pupila}"]`);
        r = await lerD(pagina);
        confere(r.marcados === 4 && /\(4\)/.test(r.botao), `${nomeA}: desmarcar a pupila tira o olho dela também`, JSON.stringify(r));
        await tocar(`[data-detalhe-marcar="${olho}"]`);
        await tocar(`[data-detalhe-ver="${olho}"]`);
        await pagina.waitForTimeout(900);
        r = await lerD(pagina);
        confere(r.ver === olho && r.marcados === 6 && r.linhas > 20, `${nomeA}: tocar num detalhe mostra só a borda dele`);
        await pagina.screenshot({ path: join(RESULTADOS, `detalhes-ver-${nomeA.toLowerCase()}.png`) });
        await pagina.evaluate((id) => window.__fatiador.detalhes.ver(id), olho);
        await pagina.evaluate(() => window.__fatiador.detalhes.destacar());
        await livreD(pagina);
        r = await lerD(pagina);
        confere(r.objetos.length === 7 && r.objetos.map((o) => o.fil).sort().join() === '1,2,2,3,3,3,3', `${nomeA}: 6 peças soltas, cada uma no filamento da cor dela`, JSON.stringify(r.objetos));
        confere(/Destacar 6 detalhes/.test(r.passos[r.passos.length - 1] || '') && !r.ativo && r.linhas === 0, `${nomeA}: um passo no histórico: "${r.passos[r.passos.length - 1]}"`);
        await pagina.waitForTimeout(900);
        await pagina.screenshot({ path: join(RESULTADOS, `detalhes-pronto-${nomeA.toLowerCase()}.png`) });
        if (nomeA === 'PC') {
          const b = await exportar(pagina, () => pagina.evaluate(() => { window.__fatiador.exportar3mf(); }));
          const v = b && b.buffer ? await ler3mf(b.buffer, JSZip) : { objetos: [] };
          confere(v.objetos.length === 7, '3MF de ida e volta: 7 objetos');
          await pagina.keyboard.press('Control+z');
          await livreD(pagina);
          r = await lerD(pagina);
          confere(r.objetos.length === 1, 'Ctrl+Z volta o rosto pintado');
        }
        confere(erros.length === 0, `${nomeA}: sem erros no console`, erros.join(' | '));
        await contexto.close();
      }
    }

    if (rodar('marchetaria')) {
      const livreX = async (pg) => { await pg.waitForTimeout(150); await pg.waitForFunction(() => !window.__fatiador.estado.ocupado, null, { timeout: 120000 }); };
      const { bandeira } = await import('../modelos-marchetaria.mjs');
      const arquivo = await gravarModeloDeTeste(bandeira(), 'bandeira.3mf');
      const lerX = (pg) => pg.evaluate(() => {
        const f = window.__fatiador, m = f.estado.malha, x = f.estado.marchetaria, h = f.estado.historico;
        return {
          ativo: x.ativo, base: x.base, linhas: f.visualizador.segmentosNaTela(), ferramenta: document.querySelector('#conteudo-corte').dataset.f || '',
          cores: [...document.querySelectorAll('.marchetaria-cor')].map((l) => l.textContent.replace(/\s+/g, ' ').trim()),
          objetos: m.objetos.map((o) => ({ nome: o.nome, fil: o.partes[0].extrusora })), passos: h.passos.slice(0, h.posicao).map((p) => p.rotulo),
        };
      });
      for (const [nomeA, aparelho] of [['PC', APARELHOS.pc4gb], ['S23', APARELHOS.s23]]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho);
        const tocar = (sel) => (nomeA === 'S23' ? pagina.tap(sel) : pagina.click(sel));
        await abrirModelo(pagina, arquivo);
        await pagina.evaluate(() => window.__fatiador.marchetaria.abrir());
        await livreX(pagina);
        await pagina.waitForTimeout(700);
        let r = await lerX(pagina);
        confere(r.ativo && r.ferramenta === 'marchetaria' && r.cores.length === 3 && r.base === 1 && r.linhas > 100, `${nomeA}: achou a face com 3 cores e desenhou as bordas (${r.cores.join(' · ')})`, JSON.stringify(r));
        const alvos = await pagina.evaluate(() => [...document.querySelectorAll('#conteudo-corte button, #conteudo-corte select, #conteudo-corte .marchetaria-cor, #conteudo-corte .interruptor')].filter((b) => b.offsetParent).map((b) => Math.round(b.getBoundingClientRect().height)));
        if (nomeA === 'S23') confere(alvos.length >= 7 && alvos.every((h) => h >= 44), `S23: botões com 44 px ou mais (${alvos.join(', ')})`);
        await pagina.screenshot({ path: join(RESULTADOS, `marchetaria-lista-${nomeA.toLowerCase()}.png`) });
        await tocar('.marchetaria-cor:nth-child(3)');
        r = await lerX(pagina);
        confere(r.base === 3 && /fica na base/.test(r.cores[2]) && /vira peça/.test(r.cores[0]), `${nomeA}: tocar em outra cor troca a que fica na base`, JSON.stringify(r.cores));
        await tocar('.marchetaria-cor:nth-child(1)');
        await tocar('[data-marchetaria-fazer]');
        await livreX(pagina);
        r = await lerX(pagina);
        confere(r.objetos.map((o) => o.fil).join() === '1,3,2,2' && !r.ativo && r.linhas === 0, `${nomeA}: a base e 3 peças, cada uma no filamento da cor dela`, JSON.stringify(r.objetos));
        const placasX = await pagina.evaluate(() => window.__fatiador.estado.malha.placas.map((p) => p.objetos.length));
        confere(placasX.join() === '1,1,2', `${nomeA}: a base na placa dela e uma placa nova para cada cor (${placasX.join(' · ')} peças)`);
        confere(/^Marchetaria em /.test(r.passos[r.passos.length - 1] || ''), `${nomeA}: um passo no histórico: "${r.passos[r.passos.length - 1]}"`);
        await pagina.waitForTimeout(900);
        await pagina.screenshot({ path: join(RESULTADOS, `marchetaria-pronta-${nomeA.toLowerCase()}.png`) });
        if (nomeA === 'PC') {
          const b = await exportar(pagina, () => pagina.evaluate(() => { window.__fatiador.exportar3mf(); }));
          const v = b && b.buffer ? await ler3mf(b.buffer, JSZip) : { objetos: [] };
          confere(v.objetos.length === 4, '3MF de ida e volta: 4 objetos');
          await pagina.keyboard.press('Control+z');
          await livreX(pagina);
          r = await lerX(pagina);
          confere(r.objetos.length === 1, 'Ctrl+Z volta a placa pintada');
          // pela Purga: "Como gastar menos" mostra a marchetaria e leva a ela
          await pagina.evaluate(async () => { const f = window.__fatiador; await f.purga.medir(); await f.purga.dicas(); });
          await livreX(pagina);
          confere(await pagina.locator('#purga-opcoes [data-tipo="marchetaria"]').count() === 1, 'a Purga sugere a marchetaria');
          await pagina.evaluate(() => document.querySelector('#purga-opcoes [data-tipo="marchetaria"] [data-purga-usar]').click());
          await livreX(pagina);
          r = await lerX(pagina);
          confere(r.ativo && r.ferramenta === 'marchetaria', 'o botão da Purga abre a Marchetaria com as cores');
          await pagina.evaluate(() => window.__fatiador.marchetaria.fechar());
          // abrir outra análise fecha esta
          await pagina.evaluate(() => window.__fatiador.marchetaria.abrir());
          await livreX(pagina);
          await pagina.evaluate(() => window.__fatiador.detalhes.abrir());
          await livreX(pagina);
          r = await lerX(pagina);
          confere(!r.ativo && r.ferramenta === 'detalhe', 'abrir o Destacar detalhe fecha a Marchetaria', JSON.stringify(r));
        }
        confere(erros.length === 0, `${nomeA}: sem erros no console`, erros.join(' | '));
        await contexto.close();
      }
    }

// aba Criar (C1 a C3): mesa vazia, formas, somar e furar, alinhar, repetir e a outra metade
    if (rodar('criar formas')) {
      for (const [nomeA, aparelho] of [['PC', APARELHOS.pc4gb], ['S23', APARELHOS.s23]]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho);
        const celular = nomeA === 'S23';
        const { livreC, ler, tocar, clicar, campo, usar } = ajudasDoCriar(pagina, celular);

        // C1a: criar do zero
        await (celular ? pagina.tap('#vazio [data-acao="criar"]') : pagina.click('#vazio [data-acao="criar"]'));
        await livreC();
        let r = await ler();
        confere(r.pecas.length === 0 && await pagina.isVisible('[data-criar-forma="caixa"]'), `${nomeA}: "Criar do zero" abre a mesa vazia com as formas no painel`);
        const formas = await pagina.evaluate(() => [...document.querySelectorAll('[data-criar-forma]')].filter((b) => b.offsetParent).map((b) => ({ id: b.dataset.criarForma, h: b.getBoundingClientRect().height, w: b.getBoundingClientRect().width })));
        confere(formas.length === 25 && formas.every((f) => f.h >= 44 && f.w >= 44), `${nomeA}: 25 formas, todas com botão de 44 px ou mais`, JSON.stringify(formas.find((f) => f.h < 44 || f.w < 44)));
        await pagina.screenshot({ path: join(RESULTADOS, `criar-vazia-${nomeA.toLowerCase()}.png`) });

        // C1b: forma na mão, com medida e conta no campo; pôr na mesa com o toque
        await (celular ? pagina.tap('[data-criar-forma="caixa"]') : pagina.click('[data-criar-forma="caixa"]'));
        await pagina.waitForTimeout(150);
        await campo('[data-criar-medida="largura"]', '120/2');
        await campo('[data-criar-medida="fundo"]', '40');
        await campo('[data-criar-medida="altura"]', '10');
        if (celular) { await pagina.evaluate(() => window.__fatiador.estado && document.querySelector('#abrir-painel').click()); await pagina.waitForTimeout(500); }
        const chao = await pagina.evaluate(() => window.__fatiador.visualizador.pontoParaTela([128, 128, 0]));
        await tocar(chao[0], chao[1]);
        await livreC();
        r = await ler();
        const cx = r.pecas[0];
        confere(r.pecas.length === 1 && cx.fechada && Math.abs(cx.v - 24000) < 1 && Math.abs((cx.min[0] + cx.max[0]) / 2 - 128) < 1 && cx.min[2] === 0 && !r.armada, `${nomeA}: o toque põe a caixa de 60 × 40 × 10 na mesa`, JSON.stringify(r));

        // C1d: furo numa face (o toque em cima da caixa)
        await usar('formas');
        await pagina.evaluate(async () => { const c = window.__fatiador.criar; await c.forma('cilindro'); await c.medida('diametro', 10); await c.medida('altura', 20); c.papel('furo'); });
        await pagina.waitForTimeout(150);
        if (celular) { await pagina.evaluate(() => { if (document.querySelector('#abrir-painel').getAttribute('aria-expanded') === 'true') document.querySelector('#abrir-painel').click(); }); await pagina.waitForTimeout(500); }
        const topo = await pagina.evaluate(() => window.__fatiador.visualizador.pontoParaTela([128, 128, 10]));
        await tocar(topo[0], topo[1]);
        await livreC();
        r = await ler();
        confere(r.pecas.length === 2 && r.pecas[1].furo && Math.abs(r.pecas[1].max[2] - 10.5) < 0.01 && Math.abs(r.pecas[1].min[2] + 9.5) < 0.01, `${nomeA}: o furo entra na face tocada e passa 0,5 mm dela`, JSON.stringify(r.pecas[1]));

        // C2d: furo esquecido ao exportar
        if (!celular) {
          await pagina.evaluate(() => { window.__fatiador.exportar3mf(); });
          await pagina.waitForSelector('#dialogo-confirmar[open]', { timeout: 5000 });
          confere(/Furo esquecido/.test(await pagina.textContent('#confirmar-titulo')), `${nomeA}: exportar com furo solto pergunta antes`);
          const semFuro = await exportar(pagina, async () => { await pagina.click('#confirmar-nao'); });
          const volta = await ler3mf(semFuro.buffer, JSZip);
          confere(volta.objetos.length === 1 && volta.indices.length === 36, `${nomeA}: "Exportar sem o furo" grava só a caixa`);
          await livreC();
          r = await ler();
          confere(r.pecas.length === 2, `${nomeA}: o furo continua na mesa depois de exportar`);
        }

        // C2a: ver antes e juntar
        await pagina.evaluate(() => window.__fatiador.pecas.todas());
        await usar('combinar');
        await clicar('[data-criar-ver]');
        await livreC();
        const vista = await pagina.evaluate(() => window.__fatiador.visualizador.contarMontagem().partes);
        r = await ler();
        confere(vista === 1 && r.pecas.length === 2, `${nomeA}: "Ver antes" mostra o resultado sem mudar as peças`, String(vista));
        await pagina.screenshot({ path: join(RESULTADOS, `criar-previa-${nomeA.toLowerCase()}.png`) });
        if (celular) await clicar('[data-criar-juntar]'); else { await pagina.locator('#area-3d canvas').first().focus().catch(() => {}); await pagina.keyboard.press('Control+g'); }
        await livreC();
        r = await ler();
        const cheio = 24000 - Math.PI * 25 * 10;
        confere(r.pecas.length === 1 && r.pecas[0].fechada && Math.abs(r.pecas[0].v - cheio) < 6, `${nomeA}: juntar tira o furo (${r.pecas[0].v} mm³) e a malha fica fechada`, JSON.stringify(r));
        // C2b: separar devolve as duas
        await usar('combinar');
        await clicar('.pe-painel [data-criar-separar]');
        await livreC();
        r = await ler();
        confere(r.pecas.length === 2 && r.pecas[1].furo && Math.abs(r.pecas[0].v - 24000) < 1, `${nomeA}: separar devolve a caixa e o furo`);
        await pagina.evaluate(() => window.__fatiador.desfazer()); await livreC();
        r = await ler();
        confere(r.pecas.length === 1 && r.pecas[0].fechada, `${nomeA}: desfazer volta à peça junta`);

        // C1d: medida depois de pronta, e o lápis do histórico
        await pagina.evaluate(async () => { const f = window.__fatiador; await f.pecas.escolher([0]); await f.pecas.excluir(); });
        await livreC();
        r = await ler();
        confere(r.pecas.length === 0, `${nomeA}: apagar a última peça volta à mesa vazia`);
        await pagina.evaluate(async () => { const c = window.__fatiador.criar; await c.forma('placa'); await c.medida('largura', 100); await c.medida('fundo', 60); await c.medida('canto', 0); c.papel('solido'); await c.por(); });
        await livreC();
        await usar('formas');
        await campo('[data-criar-medida="altura"]', '5');
        r = await ler();
        confere(Math.abs(r.pecas[0].v - 30000) < 1 && /Medidas: Placa/.test(r.rotulo), `${nomeA}: mudar a espessura no painel muda a peça (${r.rotulo})`, JSON.stringify(r));

        // C3a e C3b, a prova: placa 100 × 60 com 4 furos Ø 5 a 8 mm das bordas
        const placa = r.pecas[0];
        await pagina.evaluate(async () => { const c = window.__fatiador.criar; await c.forma('cilindro'); await c.medida('diametro', 5); await c.medida('altura', 20); c.papel('furo'); await c.por(); });
        await livreC();
        await usar('alinhar');
        await pagina.evaluate(() => { const s = document.querySelector('[data-criar-parada]'); s.value = '0'; s.dispatchEvent(new Event('change', { bubbles: true })); });
        await pagina.waitForTimeout(150);
        await campo('[data-criar-dist="esquerda"]', '8');
        await campo('[data-criar-dist="frente"]', '16/2');
        await clicar('[data-criar-alinhar="2,meio"]');
        await livreC();
        r = await ler();
        const f0 = r.pecas[1];
        confere(Math.abs(f0.min[0] - placa.min[0] - 8) < 0.002 && Math.abs(f0.min[1] - placa.min[1] - 8) < 0.002 && Math.abs(f0.min[2] + 7.5) < 0.002, `${nomeA}: a distância digitada (e a conta 16/2) vale exata`, JSON.stringify([f0, placa]));
        if (!celular) await pagina.screenshot({ path: join(RESULTADOS, 'criar-alinhar-pc.png') });
        await usar('repetir');
        await clicar('[data-criar-repetir-jeito="grade"]');
        await campo('[data-criar-rep="colunas"]', 2); await campo('[data-criar-rep="linhas"]', 2);
        await campo('[data-criar-rep="passoX"]', '100-16-5'); await campo('[data-criar-rep="passoY"]', '60-16-5');
        await clicar('[data-criar-repetir]');
        await livreC();
        r = await ler();
        const furos = r.pecas.slice(1);
        confere(furos.length === 4 && Math.abs(Math.max(...furos.map((x) => x.max[0])) - placa.max[0] + 8) < 0.002 && Math.abs(Math.max(...furos.map((x) => x.max[1])) - placa.max[1] + 8) < 0.002, `${nomeA}: a grade põe os 4 furos a 8 mm das bordas`, JSON.stringify(furos));
        await pagina.evaluate(async () => { const f = window.__fatiador; f.pecas.todas(); await f.criar.juntar('somar'); });
        await livreC();
        r = await ler();
        confere(r.pecas.length === 1 && r.pecas[0].fechada && Math.abs(r.pecas[0].v - (30000 - 4 * Math.PI * 6.25 * 5)) < 6, `${nomeA}: a placa com 4 furos fica fechada (${r.pecas[0].v} mm³)`);
        await pagina.screenshot({ path: join(RESULTADOS, `criar-placa-${nomeA.toLowerCase()}.png`) });

        // C3d: a outra metade
        await usar('metade');
        await clicar('[data-criar-metade]');
        await livreC();
        r = await ler();
        confere(r.pecas.length === 1 && r.pecas[0].fechada && Math.abs(r.pecas[0].max[0] - r.pecas[0].min[0] - 200) < 0.01, `${nomeA}: a outra metade nasce encostada e as duas viram uma`, JSON.stringify(r.pecas));

        // travar, copiar e colar, duplicar e repetir igual, subir e baixar
        const m2 = await pagina.evaluate(async () => {
          const f = window.__fatiador, n = () => f.estado.malha.objetos.length, z = () => f.pecas.posicaoDaEscolha().z;
          const s = {};
          await f.criar.forma('esfera'); await f.criar.medida('diametro', 10); f.criar.papel('solido'); await f.criar.por();
          f.criar.travar(); const antes = f.pecas.posicaoDaEscolha().x; f.pecas.mover([5, 0, 0]); s.travou = f.pecas.posicaoDaEscolha().x === antes; await f.pecas.excluir(); s.naoExcluiu = n() === 2; f.criar.travar();
          f.pecas.mover([5, 0, 0]); s.soltou = Math.abs(f.pecas.posicaoDaEscolha().x - antes - 5) < 1e-6;
          f.criar.subir(1); s.subiu = z(); f.pecas.baixar(); s.baixou = z();
          f.pecas.copiar(); await f.pecas.colar(); s.colou = n() === 3;
          await f.pecas.excluir();
          const p0 = f.pecas.posicaoDaEscolha(); f.pecas.escolher([1]);
          const a = f.pecas.posicaoDaEscolha(); await f.criar.duplicar();
          f.pecas.posicao('x', a.x + 12); f.pecas.posicao('y', a.y);
          await f.criar.duplicar();
          s.igual = [f.pecas.posicaoDaEscolha().x - a.x, f.pecas.posicaoDaEscolha().y - a.y]; s.n = n();
          return s;
        });
        confere(m2.travou && m2.naoExcluiu && m2.soltou, `${nomeA}: peça travada não anda nem é excluída; destravada, anda`, JSON.stringify(m2));
        confere(m2.subiu > 0 && Math.abs(m2.baixou) < 1e-6 && m2.colou, `${nomeA}: subir, baixar, copiar e colar`, JSON.stringify(m2));
        confere(m2.n === 4 && Math.abs(m2.igual[0] - 24) < 1e-3 && Math.abs(m2.igual[1]) < 1e-3, `${nomeA}: duplicar de novo repete a mesma distância`, JSON.stringify(m2));

        // lápis do histórico: a primeira forma muda e o resto é refeito
        const doLapis = await pagina.evaluate(() => { const h = window.__fatiador.estado.historico; const i = h.passos.findIndex((p) => p.tipo === 'forma-por' && p.params.itens[0].forma === 'esfera'); return window.__fatiador.criar.editar(i); });
        await campo('[data-criar-medida="diametro"]', 14);
        await clicar('[data-criar-guardar]');
        await livreC();
        r = await ler();
        confere(doLapis && r.pecas.length === 4 && Math.abs(r.pecas[1].max[2] - r.pecas[1].min[2] - 14) < 0.15, `${nomeA}: o lápis muda a medida do passo e refaz o resto`, JSON.stringify(r.pecas.map((x) => [x.nome, x.min, x.max])));

        // salvar e continuar: o projeto volta com as medidas editáveis
        await pagina.evaluate(() => window.__fatiador.salvarAgora());
        await pagina.goto(`${base}oficina.html?continuar`, { waitUntil: 'load' });
        await pagina.waitForFunction(() => window.__fatiador && window.__fatiador.estado.malha && !window.__fatiador.estado.ocupado, null, { timeout: 60000 });
        const antesDe = r;
        r = await ler();
        const medida = await pagina.evaluate(() => { const f = window.__fatiador; f.tela.usar('formas'); f.pecas.escolher([1]); const i = document.querySelector('[data-criar-medida="diametro"]'); return i && i.value; });
        confere(r.pecas.length === 4 && Math.abs(r.pecas[0].v - antesDe.pecas[0].v) < 1 && medida === '14', `${nomeA}: continuar traz as peças de volta, com a medida editável`, `${medida} ${JSON.stringify(r.pecas.map((x) => x.v))}`);
        await pagina.screenshot({ path: join(RESULTADOS, `criar-formas-${nomeA.toLowerCase()}.png`) });

        if (!celular) {
          // Alt e arrastar leva uma cópia; atalhos H e S
          const antesAlt = (await ler()).pecas.length;
          await pagina.evaluate(() => { const f = window.__fatiador; f.pecas.escolher([]); f.enquadrarAgora({ peca: true }); });
          await pagina.waitForTimeout(700);
          const onde = await pagina.evaluate(() => { const f = window.__fatiador; f.pecas.escolher([1]); const p = f.estado.pecas; const c = f.pecas.posicaoDaEscolha(); f.pecas.escolher([]); void p; return f.visualizador.pontoParaTela([c.x, c.y, c.caixa.max[2] - 0.5]); });
          await pagina.keyboard.down('Alt');
          await pagina.mouse.move(onde[0], onde[1]); await pagina.mouse.down(); await pagina.mouse.move(onde[0] + 40, onde[1] + 60, { steps: 6 }); await pagina.mouse.up();
          await pagina.keyboard.up('Alt');
          await livreC();
          r = await ler();
          confere(r.pecas.length === antesAlt + 1, `${nomeA}: Alt e arrastar leva uma cópia`, `${antesAlt} → ${r.pecas.length}`);
          await pagina.keyboard.press('h');
          await pagina.waitForTimeout(200);
          r = await ler();
          const virou = r.pecas[r.escolhidas[0]].furo;
          await pagina.keyboard.press('s');
          await pagina.waitForTimeout(200);
          r = await ler();
          confere(virou && !r.pecas[r.escolhidas[0]].furo, `${nomeA}: H vira furo e S vira sólido`);

          // C2c: furo num boneco pintado, com a pintura do resto igual
          const { bonecoListrado } = await import('../modelos-boneco.mjs');
          await abrirModelo(pagina, await gravarModeloDeTeste(bonecoListrado(), 'listrado-criar.3mf'));
          const p1 = await pagina.evaluate(() => { const m = window.__fatiador.estado.malha; return { pintados: m.pinturaCor.resumo.pintados, n: m.objetos.length }; });
          await usar('formas');
          await pagina.evaluate(async () => { const f = window.__fatiador; f.pecas.ligar(true); f.pecas.escolher([0]); const c = f.pecas.posicaoDaEscolha(); await f.criar.forma('cilindro'); await f.criar.medida('diametro', 3); await f.criar.medida('altura', 6); f.criar.papel('furo'); await f.criar.por([1, 0, 0, 0, 1, 0, 0, 0, 1, c.x, c.y, c.caixa.max[2] - 4]); f.pecas.todas(); await f.criar.juntar('somar'); });
          await livreC();
          const p2 = await pagina.evaluate(() => { const m = window.__fatiador.estado.malha; return { pintados: m.pinturaCor.resumo.pintados, n: m.objetos.length }; });
          confere(p2.n === p1.n && p2.pintados > p1.pintados * 0.7, `${nomeA}: furo num boneco pintado mantém a pintura (${p1.pintados} → ${p2.pintados} triângulos)`);
        }
        confere(erros.length === 0, `${nomeA}: criar formas sem erros no console`, erros.join(' | '));
        await contexto.close();
      }
    }

// aba Criar (C9): formas livres, torcer, afinar, dobrar e treliça
    const livresNoPc = rodar('criar livres PC'), livresNoS23 = rodar('criar livres S23');
    if (livresNoPc || livresNoS23) {
      for (const [nomeA, aparelho] of [...(livresNoPc ? [['PC', APARELHOS.pc4gb]] : []), ...(livresNoS23 ? [['S23', APARELHOS.s23]] : [])]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho);
        const celular = nomeA === 'S23', foto = async (n) => { await pagina.waitForTimeout(300); await pagina.screenshot({ path: join(RESULTADOS, `livres-${n}-${nomeA.toLowerCase()}.png`) }); };
        const { livreC, ler, clicar, campo, usar } = ajudasDoCriar(pagina, celular);
        const abrirPainel = async () => { if (celular) { await pagina.evaluate(() => { if (document.querySelector('#abrir-painel').getAttribute('aria-expanded') !== 'true') document.querySelector('#abrir-painel').click(); }); await pagina.waitForTimeout(450); } };
        const passos = () => pagina.evaluate(() => { const h = window.__fatiador.estado.historico; return h.passos.slice(0, h.posicao).map((p) => p.rotulo); });
        await (celular ? pagina.tap('#vazio [data-acao="criar"]') : pagina.click('#vazio [data-acao="criar"]'));
        await livreC();
        await pagina.evaluate(async () => { const x = window.__fatiador.criar; await x.forma('luminaria'); for (const [k, v] of [['diametro', 80], ['altura', 110], ['piso', 2]]) await x.medida(k, v); await x.escolha?.('formato', 'quadrada'); await x.por(); });
        await livreC();
        const antes = (await ler()).pecas[0];
        await usar('deformar');
        await campo('[data-deformar="torcer"]', 45);
        await campo('[data-deformar="afinar"]', 70);
        await foto('painel');
        if (celular) {
          const baixos = await pagina.evaluate(() => [...document.querySelectorAll('#conteudo-criar button, #conteudo-criar input[type="text"], #conteudo-criar select')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 43.5).map((b) => b.outerHTML.slice(0, 80)));
          confere(baixos.length === 0, 'S23: campos e botões de deformar com 44 px', baixos.join(' | '));
        }
        await clicar('[data-deformar-fazer]');
        await livreC();
        let r = (await ler()).pecas[0], p = await passos();
        confere(r.fechada && Math.abs(r.max[2] - antes.max[2]) < 0.01 && /Torcer 45°, Afinar 70 %/.test(p.at(-1)), `${nomeA}: a luminária torce e afina, e continua fechada`, `${p.at(-1)} ${JSON.stringify(r)}`);
        await foto('torcida');
        // tentar outro número refaz o mesmo passo
        await usar('deformar');
        await campo('[data-deformar="torcer"]', 90);
        await clicar('[data-deformar-fazer]');
        await livreC();
        const p2 = await passos();
        confere(p2.length === p.length && /Torcer 90°/.test(p2.at(-1)) && (await ler()).pecas[0].fechada, `${nomeA}: outro número refaz a deformação, sem somar`, p2.join(' | '));
        confere(await pagina.evaluate(() => { const b = document.querySelector('[data-deformar-fazer]'), x = window.__fatiador.estado; return x.pecas.ativo && x.pecas.escolhidas.length === 1 && !b.disabled && /Refazer/.test(b.textContent); }), `${nomeA}: a peça continua escolhida para tentar de novo`);
        await foto('torcida90');
        const [baixado] = await Promise.all([pagina.waitForEvent('download', { timeout: 40000 }), pagina.evaluate(() => document.querySelector('[data-acao="exportar"]').click())]);
        confere(/\.3mf$/.test(baixado.suggestedFilename()), `${nomeA}: a luminária torcida e vazada sai em 3MF`, baixado.suggestedFilename());
        await livreC();

        // dobrar para um lado, e a treliça numa esfera
        await pagina.evaluate(async () => { const f = window.__fatiador, x = f.criar; await x.forma('placa'); for (const [k, v] of [['largura', 30], ['fundo', 12], ['altura', 60]]) await x.medida(k, v); await x.por(); });
        await livreC();
        const quantos = (await ler()).pecas.length - 1;
        await pagina.evaluate((io) => window.__fatiador.pecas.escolher([io]), quantos);
        await pagina.evaluate(() => window.__fatiador.criar.deformar({ torcer: 0, afinar: 100, dobrar: 90, lado: 'direita' }));
        await livreC();
        r = (await ler()).pecas[quantos];
        confere(r.fechada && r.max[2] - r.min[2] > 50 && r.max[2] - r.min[2] < 58, `${nomeA}: dobrar deita o topo da peça`, JSON.stringify(r));
        await pagina.evaluate(async () => { const x = window.__fatiador.criar; await x.forma('esfera'); await x.medida('diametro', 45); await x.por(); });
        await livreC();
        await usar('livres');
        await abrirPainel();
        await clicar('[data-trelica-fazer]');
        await livreC();
        const todas = (await ler()).pecas;
        confere(todas.at(-1).fechada && todas.length === quantos + 2, `${nomeA}: a treliça fica no lugar da esfera`, JSON.stringify(todas.at(-1)));
        await pagina.evaluate(() => { const v = window.__fatiador; v.pecas.todas(); });
        await foto('trelica');
        confere(erros.length === 0, `${nomeA}: formas livres sem erros no console`, erros.join(' | '));
        await contexto.close();
      }
    }

    // aba Criar (C8): medidas com nome, tamanhos P, M e G e formas guardadas
    // (um bloco por aparelho, para rodarem ao mesmo tempo)
    const medidasNoPc = rodar('criar medidas PC'), medidasNoS23 = rodar('criar medidas S23');
    if (medidasNoPc || medidasNoS23) {
      for (const [nomeA, aparelho] of [...(medidasNoPc ? [['PC', APARELHOS.pc4gb]] : []), ...(medidasNoS23 ? [['S23', APARELHOS.s23]] : [])]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho);
        const celular = nomeA === 'S23', foto = async (n) => { await pagina.waitForTimeout(300); await pagina.screenshot({ path: join(RESULTADOS, `medidas-${n}-${nomeA.toLowerCase()}.png`) }); };
        const { livreC, ler, clicar, campo, usar } = ajudasDoCriar(pagina, celular);
        const abrirPainel = async () => { if (celular) { await pagina.evaluate(() => { if (document.querySelector('#abrir-painel').getAttribute('aria-expanded') !== 'true') document.querySelector('#abrir-painel').click(); }); await pagina.waitForTimeout(450); } };
        const largura = async (io) => { const r = await ler(); return Math.round((r.pecas[io].max[0] - r.pecas[io].min[0]) * 100) / 100; };
        await (celular ? pagina.tap('#vazio [data-acao="criar"]') : pagina.click('#vazio [data-acao="criar"]'));
        await livreC();

        // C8a: a caixa ganha nomes num toque; a tampa e a conta acompanham
        await pagina.evaluate(async () => { const x = window.__fatiador.criar; await x.forma('caixa'); for (const [k, v] of [['largura', 60], ['fundo', 40], ['altura', 25], ['parede', 2]]) await x.medida(k, v); await x.por(); });
        await livreC();
        await usar('nomes');
        await clicar('[data-nome-da-peca]');
        await livreC();
        const nomes = await pagina.evaluate(() => window.__fatiador.criar.nomes());
        confere(nomes.map((n) => `${n.nome}=${n.valor}`).join() === 'largura=60,profundidade=40,altura=25,parede=2', `${nomeA}: um toque dá nome às medidas da peça`, JSON.stringify(nomes));
        await campo('[data-nome-novo]', 'vão');
        await campo('[data-nome-novo-valor]', 'largura - 2*parede');
        await clicar('[data-nome-criar]');
        await livreC();
        confere(/= 56 mm/.test(await pagina.textContent('.criar-nomes')), `${nomeA}: um nome pode ser conta de outros`);
        await usar('formas');
        await abrirPainel();
        const mostra = await pagina.evaluate(() => { const i = document.querySelector('[data-criar-medida="largura"]'); return [i.value, i.closest('label').textContent]; });
        confere(mostra[0] === 'largura' && /= 60 mm/.test(mostra[1]), `${nomeA}: o campo mostra o nome e o número`, JSON.stringify(mostra));
        await foto('campo');
        await campo('[data-criar-medida="fundo"]', 'largura / 2');
        await livreC();
        await pagina.evaluate(async () => { const f = window.__fatiador; f.pecas.escolher([0]); f.criar.mudarTampa('jeito', 'dentro'); await f.criar.tampa(); });
        await livreC();
        await usar('nomes');
        await campo('[data-nome-valor="largura"]', 80);
        await livreC();
        let r = await ler();
        confere(await largura(0) === 80 && await largura(1) === 80 && r.pecas.every((p) => p.fechada) && Math.round(r.pecas[0].max[1] - r.pecas[0].min[1]) === 40, `${nomeA}: muda um número e a caixa e a tampa acompanham`, JSON.stringify(r.pecas));
        await campo('[data-nome-valor="largura"]', 'vão + 1');
        confere(await largura(0) === 80, `${nomeA}: conta em círculo é recusada`);
        await pagina.evaluate(() => window.__fatiador.desfazer());
        await livreC();
        confere(await largura(0) === 60 && (await pagina.evaluate(() => window.__fatiador.criar.nomes()))[0].valor === 60, `${nomeA}: desfazer volta a peça e o nome`);

        // C8b: P, M e G
        await pagina.evaluate(() => window.__fatiador.pecas.todas());
        await abrirPainel();
        const tabela = await pagina.evaluate(() => [...document.querySelectorAll('[data-tamanho-valor="largura"]')].map((i) => i.value));
        confere(tabela.join() === '45,60,75', `${nomeA}: a tabela já vem com uma sugestão`, tabela.join());
        await campo('[data-tamanho-valor="largura"][data-coluna="2"]', 90);
        await foto('tabela');
        if (celular) {
          const baixos = await pagina.evaluate(() => [...document.querySelectorAll('#conteudo-criar button, #conteudo-criar input[type="text"]')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 43.5).map((b) => b.outerHTML.slice(0, 80)));
          confere(baixos.length === 0, 'S23: campos e botões das medidas com 44 px', baixos.join(' | '));
        }
        await clicar('[data-tamanho-fazer]');
        await livreC();
        r = await ler();
        const placas = await pagina.evaluate(() => window.__fatiador.estado.malha.placas.map((p) => `${p.nome || ''}:${p.objetos.length}`));
        confere(r.pecas.length === 8 && r.pecas.every((p) => p.fechada) && placas.join() === ':2,P:2,M:2,G:2', `${nomeA}: P, M e G, cada um na própria placa`, placas.join());
        confere(Math.abs(await largura(2) - 45) < 0.02 && Math.abs(await largura(6) - 90) < 0.02, `${nomeA}: cada tamanho com a medida da tabela`);
        await foto('pmg');
        await pagina.evaluate(() => window.__fatiador.desfazer());
        await livreC();

        // C8c: guardar com foto e pôr em outro projeto
        await pagina.evaluate(() => { const f = window.__fatiador; f.pecas.todas(); f.tela.usar('minhas'); });
        await pagina.waitForTimeout(300);
        await abrirPainel();
        await clicar('[data-guardada-nova]');
        await pagina.fill('#nome-valor', 'Caixinha');
        await pagina.click('#nome-ok');
        await pagina.waitForSelector('.guardada img', { timeout: 15000 });
        const ficha = await pagina.evaluate(() => { const i = document.querySelector('.guardada img'); return [document.querySelector('.guardada').textContent, i.naturalWidth, i.src.length]; });
        confere(/Caixinha/.test(ficha[0]) && ficha[1] === 128 && ficha[2] > 1500, `${nomeA}: a forma guardada tem nome e foto`, JSON.stringify(ficha));
        await clicar('[data-guardada-balcao]');
        await pagina.waitForSelector('[data-balcao-mandar]');
        await foto('guardada');
        await pagina.evaluate(() => document.querySelector('[data-balcao-nome="altura"]').click());
        await clicar('[data-balcao-mandar]');
        await pagina.waitForFunction(() => /no Balcão/.test(document.querySelector('.guardada').textContent));
        await pagina.reload();
        await pagina.waitForFunction(() => window.__fatiador && !window.__fatiador.estado.ocupado);
        await pagina.evaluate(async () => { const f = window.__fatiador; await f.criar.doZero(); f.tela.usar('minhas'); });
        await pagina.waitForSelector('[data-guardada-por]', { state: 'attached' });
        await clicar('[data-guardada-por]');
        await livreC();
        r = await ler();
        confere(r.pecas.length === 2 && r.pecas.every((p) => p.fechada) && (await pagina.evaluate(() => window.__fatiador.criar.nomes().length)) === 3, `${nomeA}: a forma guardada entra em outro projeto, com as medidas dela`, JSON.stringify(r.pecas));
        await pagina.evaluate(() => window.__fatiador.criar.mudarNome('largura', 100));
        await livreC();
        confere(await largura(0) === 100, `${nomeA}: e continua mudando pelo nome`);

        // C8d: o modelo da casa no Balcão, só com o que ficou aberto
        const id = await pagina.evaluate(() => window.__fatiador.estado.criar.guardadas[0].id);
        await pagina.goto(`${base}balcao.html#casa-${id}`);
        await pagina.waitForFunction((k) => window.__planos && window.__planos[k] && window.__planos[k].resultado && !window.__planos[k].calculando, `casa-${id}`, { timeout: 60000 });
        const casa = () => pagina.evaluate((k) => { const e = window.__planos[k], c = [Infinity, -Infinity], o = e.resultado.malha.objetos[0], I = e.resultado.malha.indices; for (let t = o.primeiroTriangulo * 3; t < (o.primeiroTriangulo + o.numTriangulos) * 3; t++) { const x = e.resultado.malha.posicoes[I[t] * 3]; c[0] = Math.min(c[0], x); c[1] = Math.max(c[1], x); } return { largura: Math.round((c[1] - c[0]) * 100) / 100, pecas: e.resultado.malha.objetos.length, avisos: e.resultado.avisos }; }, `casa-${id}`);
        const camposLa = await pagina.evaluate((k) => [...document.querySelectorAll(`#form-${k} .campo-mm > span:first-child`)].map((x) => x.textContent), `casa-${id}`);
        confere((await casa()).largura === 60 && (await casa()).pecas === 2 && camposLa.join() === 'largura,parede', `${nomeA}: o modelo da casa está no Balcão só com os campos abertos`, camposLa.join());
        await pagina.fill(`#form-casa-${id} input[name="m_largura"]`, '90');
        await pagina.waitForFunction((k) => !window.__planos[k].calculando && window.__planos[k].resultado.receita.m_largura === 90, `casa-${id}`, { timeout: 30000 });
        confere((await casa()).largura === 90 && (await casa()).avisos.length === 0, `${nomeA}: mudar a medida no Balcão refaz a caixa e a tampa`, JSON.stringify(await casa()));
        await foto('balcao');
        const [baixado] = await Promise.all([pagina.waitForEvent('download'), pagina.evaluate(() => document.querySelector('[data-acao="exportar"]').click())]);
        confere(/^Caixinha.*\.3mf$/.test(baixado.suggestedFilename()), `${nomeA}: exporta o 3MF do modelo da casa`, baixado.suggestedFilename());
        confere(erros.length === 0, `${nomeA}: medidas sem erros no console`, erros.join(' | '));
        await contexto.close();
      }
    }

    // aba Criar (C7): tampas, roscas, dobradiça, ferragem e peça de teste
    if (rodar('criar encaixar')) {
      for (const [nomeA, aparelho] of [['PC', APARELHOS.pc4gb], ['S23', APARELHOS.s23]]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho);
        const celular = nomeA === 'S23', foto = (n) => pagina.screenshot({ path: join(RESULTADOS, `encaixar-${n}-${nomeA.toLowerCase()}.png`) });
        const { livreC, ler, clicar, campo, usar } = ajudasDoCriar(pagina, celular);
        const abrirPainel = async () => { if (celular) { await pagina.evaluate(() => { if (document.querySelector('#abrir-painel').getAttribute('aria-expanded') !== 'true') document.querySelector('#abrir-painel').click(); }); await pagina.waitForTimeout(450); } };
        const escolher = async (sel, valor) => { await pagina.evaluate(([q, v]) => { const s = [...document.querySelectorAll(q)].find((x) => x.offsetParent) || document.querySelector(q); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, valor]); await livreC(); };
        await (celular ? pagina.tap('#vazio [data-acao="criar"]') : pagina.click('#vazio [data-acao="criar"]'));
        await livreC();

        // C7a: caixa oca pelo botão, e as quatro tampas
        await usar('tampas');
        await abrirPainel();
        await foto('painel');
        const alvos = await pagina.evaluate(() => [...document.querySelectorAll('#conteudo-criar button, #conteudo-criar select')].filter((b) => b.offsetParent).map((b) => Math.round(b.getBoundingClientRect().height)));
        if (celular) confere(alvos.length > 6 && alvos.every((h) => h >= 44), `S23: botões das tampas com 44 px ou mais (${alvos.join(', ')})`);
        await clicar('[data-criar-caixa-oca]');
        await livreC();
        await pagina.evaluate(() => window.__fatiador.criar.por());
        await livreC();
        let r = await ler();
        const vazia = r.pecas[0].v;
        confere(r.pecas.length === 1 && r.pecas[0].fechada, `${nomeA}: a caixa oca nasce pelo botão`, JSON.stringify(r.pecas));
        for (const jeito of ['dentro', 'capa', 'corredica', 'dobradica']) {
          await pagina.evaluate(() => window.__fatiador.pecas.escolher([0]));
          await usar('tampas');
          await abrirPainel();
          await escolher('[data-tampa="jeito"]', jeito);
          if (jeito === 'dentro') confere(/0,15 mm/.test(await pagina.textContent('#conteudo-criar')) && /Falta imprimir a placa de folgas/.test(await pagina.textContent('#conteudo-criar')), `${nomeA}: a folga é a do filamento e o app diz que falta imprimir a placa`);
          if (jeito === 'dobradica') await foto('opcoes');
          await clicar('[data-tampa-fazer]');
          await livreC();
          r = await ler();
          const muda = jeito === 'corredica' || jeito === 'dobradica';
          confere(r.pecas.length === 2 && r.pecas.every((p) => p.fechada) && (Math.abs(r.pecas[0].v - vazia) > 1) === muda, `${nomeA}: tampa ${jeito}: caixa e tampa fechadas${muda ? ', e a caixa ganha o encaixe' : ''}`, JSON.stringify(r.pecas));
          await pagina.waitForTimeout(300);
          if (muda) await foto(jeito);
          await pagina.evaluate(() => window.__fatiador.desfazer());
          await livreC();
        }
        r = await ler();
        confere(r.pecas.length === 1 && Math.abs(r.pecas[0].v - vazia) < 0.01, `${nomeA}: desfazer devolve a caixa sem o encaixe`);
        // caixa que não dá: o motivo aparece e o botão fica desligado
        await pagina.evaluate(() => window.__fatiador.pecas.escolher([0]));
        await usar('formas');
        await campo('[data-criar-medida="canto"]', 4);
        await livreC();
        await usar('tampas');
        await abrirPainel();
        await escolher('[data-tampa="jeito"]', 'corredica');
        confere(await pagina.evaluate(() => document.querySelector('[data-tampa-fazer]').disabled && /canto vivo/.test(document.querySelector('#conteudo-criar').textContent)), `${nomeA}: tampa que não cabe explica o motivo`);
        await escolher('[data-tampa="jeito"]', 'dentro');
        await clicar('[data-tampa-teste]');
        await livreC();
        r = await ler();
        confere(r.pecas.length === 3 && r.pecas.slice(1).every((p) => p.fechada && p.max[0] - p.min[0] < 31), `${nomeA}: a peça de teste da tampa é pequena`, JSON.stringify(r.pecas));

        // C7b: pote e a tampa dele, com as mesmas medidas
        await pagina.evaluate(async () => { const f = window.__fatiador; f.pecas.todas(); await f.pecas.excluir(); });
        await livreC();
        await usar('tampas');
        await pagina.evaluate(async () => { const x = window.__fatiador.criar; await x.forma('pote'); await x.medida('diametro', 40); await x.medida('altura', 35); await x.por(); });
        await livreC();
        await abrirPainel();
        await clicar('[data-criar-par]');
        await livreC();
        r = await ler();
        confere(r.pecas.length === 2 && r.pecas.every((p) => p.fechada) && /Tampa de rosca/.test(r.pecas[1].nome), `${nomeA}: o pote ganha a tampa de rosca dele`, JSON.stringify(r.pecas));
        await abrirPainel();
        await clicar('[data-criar-teste]');
        await livreC();
        r = await ler();
        confere(r.pecas.length === 4 && r.pecas.every((p) => p.fechada), `${nomeA}: peça de teste da rosca`);
        await pagina.waitForTimeout(300);
        await foto('rosca');

        // C7d: a dobradiça são duas peças; o lápis muda as duas
        await pagina.evaluate(async () => { const f = window.__fatiador; f.pecas.todas(); await f.pecas.excluir(); await f.criar.forma('dobradica'); await f.criar.por(); });
        await livreC();
        r = await ler();
        confere(r.pecas.length === 2 && r.pecas.every((p) => p.fechada), `${nomeA}: a dobradiça sai em duas metades`);
        await foto('dobradica-solta');
        await pagina.evaluate(() => { const f = window.__fatiador, h = f.estado.historico; f.criar.editar(h.posicao - 1); });
        await campo('[data-criar-medida="largura"]', 60);
        await clicar('[data-criar-guardar]');
        await livreC();
        r = await ler();
        confere(r.pecas.length === 2 && r.pecas.every((p) => Math.abs(p.max[0] - p.min[0] - 60) < 0.01), `${nomeA}: o lápis muda as duas metades juntas`, JSON.stringify(r.pecas));

        // C7c: ferragem nasce como furo e entra na face
        await pagina.evaluate(async () => { const f = window.__fatiador; f.pecas.todas(); await f.pecas.excluir(); await f.criar.forma('placa'); await f.criar.medida('altura', 8); await f.criar.medida('canto', 0); await f.criar.por(); });
        await livreC();
        await usar('ferragem');
        await clicar('[data-criar-forma="furo-ima"]');
        await clicar('[data-criar-pronta="1"]');
        await foto('ferragem');
        const ima = await pagina.evaluate(() => { const c = window.__fatiador.estado.criar; return [c.papel, c.medidas['furo-ima'].diametro, c.medidas['furo-ima'].altura]; });
        confere(ima.join() === 'furo,8,2', `${nomeA}: o furo de ímã nasce como furo, no tamanho do botão`, ima.join());
        await pagina.evaluate(async () => { const f = window.__fatiador, m = f.estado.malha.objetos[0].matriz; await f.criar.por([1, 0, 0, 0, 1, 0, 0, 0, 1, m[9], m[10], 8 - 2.2]); f.pecas.todas(); await f.criar.juntar('somar'); });
        await livreC();
        r = await ler();
        const tirou = 60 * 40 * 8 - r.pecas[0].v;
        confere(r.pecas.length === 1 && r.pecas[0].fechada && Math.abs(tirou - Math.PI * 4.15 * 4.15 * 2.2) < 3, `${nomeA}: o ímã 8 × 2 abre um furo de 8,3 × 2,2 mm`, String(tirou));
        for (const id of ['furo-ima', 'furo-parafuso', 'furo-parede', 'poste']) {
          await pagina.evaluate(async (x) => { const f = window.__fatiador; await f.criar.forma(x); await f.criar.teste(); }, id);
          await livreC();
        }
        r = await ler();
        confere(r.pecas.length === 5 && r.pecas.every((p) => p.fechada && !p.furo), `${nomeA}: peça de teste de cada ferragem`, JSON.stringify(r.pecas));
        await pagina.waitForTimeout(300);
        await foto('testes');
        confere(erros.length === 0, `${nomeA}: encaixar sem erros no console`, erros.join(' | '));
        await contexto.close();
      }
    }

// aba Criar (C4 a C6): folha de desenho, torno, SVG, texto, vazados e recipiente
    if (rodar('criar desenhar')) {
      for (const [nomeA, aparelho] of [['PC', APARELHOS.pc4gb], ['S23', APARELHOS.s23]]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho);
        const celular = nomeA === 'S23', foto = (n) => pagina.screenshot({ path: join(RESULTADOS, `desenhar-${n}-${nomeA.toLowerCase()}.png`) });
        const { livreC, ler, tocar, clicar, campo, usar } = ajudasDoCriar(pagina, celular);
        const naFolha = async (x, y) => { const [a, b] = await pagina.evaluate(([p, q]) => window.__fatiador.criar.folha.ponto(p, q), [x, y]); await tocar(a, b); await pagina.waitForTimeout(40); };
        const arrastar = async (de, ate) => {
          const [[x0, y0], [x1, y1]] = await pagina.evaluate(([a, b]) => [window.__fatiador.criar.folha.ponto(...a), window.__fatiador.criar.folha.ponto(...b)], [de, ate]);
          await pagina.mouse.move(x0, y0); await pagina.mouse.down(); await pagina.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 }); await pagina.mouse.move(x1, y1, { steps: 4 }); await pagina.mouse.up(); await pagina.waitForTimeout(60);
        };
        const folha = () => pagina.evaluate(() => window.__fatiador.criar.folha.agora());
        const abrirPainel = async () => { if (celular) { await pagina.evaluate(() => { if (document.querySelector('#abrir-painel').getAttribute('aria-expanded') !== 'true') document.querySelector('#abrir-painel').click(); }); await pagina.waitForTimeout(450); } };
        const fecharPainel = async () => { if (celular) { await pagina.evaluate(() => { if (document.querySelector('#abrir-painel').getAttribute('aria-expanded') === 'true') document.querySelector('#abrir-painel').click(); }); await pagina.waitForTimeout(450); } };
        const ultima = (r) => r.pecas[r.pecas.length - 1], tam = (p) => p.max.map((x, e) => x - p.min[e]);

        await (celular ? pagina.tap('#vazio [data-acao="criar"]') : pagina.click('#vazio [data-acao="criar"]'));
        await livreC();

        // C4a: a folha: linha ponto a ponto, fechando no primeiro
        await usar('desenhar');
        await abrirPainel();
        await foto('painel');
        const cartoes = await pagina.evaluate(() => [...document.querySelectorAll('.criar-cartao')].filter((b) => b.offsetParent).map((b) => b.getBoundingClientRect().height));
        confere(cartoes.length === 3 && cartoes.every((h) => h >= 44), `${nomeA}: Desenhar mostra os três jeitos, com botão grande`, JSON.stringify(cartoes));
        await clicar('[data-criar-folha="desenho,mesa"]');
        await pagina.waitForTimeout(celular ? 500 : 150);
        for (const p of [[-20, -10], [20, -10], [20, 0], [0, 0], [0, 10], [-20, 10], [-20, -10]]) await naFolha(...p);
        let f = await folha();
        confere(f.t.contornos.length === 1 && f.t.contornos[0].fechado && f.t.contornos[0].pts.length === 6, `${nomeA}: seis toques desenham o L, e tocar no primeiro ponto fecha`, JSON.stringify(f.t));
        await foto('folha');
        // um círculo dentro vira furo; desfazer e refazer
        await clicar('[data-folha-f="circulo"]');
        await arrastar([-10, 0], [-5, 0]);
        f = await folha();
        const raio = f.t.contornos.length === 2 ? Math.max(...f.t.contornos[1].pts.map((p) => p[0])) + 10 : 0;
        confere(Math.abs(raio - 5) < 0.01, `${nomeA}: arrastar faz o círculo de raio 5 (${raio})`);
        await clicar('[data-folha="desfazer"]');
        const d1 = (await folha()).t.contornos.length;
        await clicar('[data-folha="refazer"]');
        confere(d1 === 1 && (await folha()).t.contornos.length === 2, `${nomeA}: desfazer e refazer na folha`);
        // curvar uma linha pela bolinha do meio e mover um ponto pelo campo
        await clicar('[data-folha-f="editar"]');
        await naFolha(-19, -9);
        await arrastar([0, -10], [0, -15]);
        f = await folha();
        confere(f.t.contornos[0].pts.some((p) => Math.abs(p[2]) > 0.2), `${nomeA}: a bolinha do meio curva a linha`, JSON.stringify([f.c, f.p, f.s, f.t.contornos[0].pts]));
        await clicar('[data-folha="desfazer"]');
        await arrastar([20, 0], [30, 0]);
        await naFolha(30, 0);
        await pagina.evaluate(() => { const i = document.querySelector('[data-folha-campo="x"]'); i.value = '40/2'; i.dispatchEvent(new Event('change', { bubbles: true })); });
        f = await folha();
        confere(f.t.contornos[0].pts[2][0] === 20 && f.t.contornos[0].pts[2][1] === 0, `${nomeA}: arrastar o ponto e acertar o X com conta (40/2)`, JSON.stringify(f.t.contornos[0].pts));
        await clicar('[data-folha="pronto"]');
        await pagina.waitForTimeout(200);
        await abrirPainel();
        await campo('[data-criar-medida="altura"]', 5);
        await foto('na-mao');
        await pagina.evaluate(() => window.__fatiador.criar.por());
        await livreC();
        let r = await ler();
        confere(r.pecas.length === 1 && r.pecas[0].fechada && Math.abs(r.pecas[0].v - (600 - Math.PI * 25) * 5) < 8 && tam(r.pecas[0]).every((x, e) => Math.abs(x - [40, 20, 5][e]) < 0.02), `${nomeA}: o desenho vira peça de 40 × 20 × 5 com o furo`, JSON.stringify(r));

        // mudar o desenho de uma peça pronta: ela não sai do lugar
        await pagina.evaluate(() => { window.__fatiador.criar.mudarDesenho(); });
        await pagina.waitForTimeout(celular ? 500 : 150);
        const antesX = r.pecas[0].min[0];
        await pagina.evaluate(() => { const g = window.__fatiador.criar.folha, t = g.agora().t.contornos; return t.length; });
        await naFolha(19, -5);
        await naFolha(20, -10);
        await pagina.evaluate(() => { const i = document.querySelector('[data-folha-campo="x"]'); i.value = '30'; i.dispatchEvent(new Event('change', { bubbles: true })); });
        await clicar('[data-folha="pronto"]');
        await livreC();
        r = await ler();
        confere(r.pecas.length === 1 && r.pecas[0].fechada && Math.abs(r.pecas[0].min[0] - antesX) < 0.05 && Math.abs(tam(r.pecas[0])[0] - 50) < 0.05, `${nomeA}: mudar o desenho: um ponto anda e o resto fica parado`, JSON.stringify([antesX, r.pecas]));

        // C4c: torno, do perfil pronto
        await pagina.evaluate(() => { window.__fatiador.criar.desenhar('torno'); });
        await pagina.waitForTimeout(celular ? 500 : 150);
        await foto('torno');
        if (celular) {
          // dois dedos: a folha cresce, e o desenho não muda
          const cdp = await contexto.newCDPSession(pagina), toque = (type, l) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: l.map(([x, y], id) => ({ x, y, id })) });
          const mede = () => pagina.evaluate(() => { const g = window.__fatiador.criar.folha; return [g.ponto(10, 0)[0] - g.ponto(0, 0)[0], JSON.stringify(g.agora().t)]; });
          const a = await mede();
          await toque('touchStart', [[150, 300]]);
          await toque('touchStart', [[150, 300], [210, 300]]);
          for (const k of [10, 25, 40]) await toque('touchMove', [[150 - k, 300], [210 + k, 300]]);
          await toque('touchEnd', []);
          const b = await mede();
          confere(b[0] > a[0] * 1.8 && a[1] === b[1], `${nomeA}: a pinça dá zoom na folha sem mexer no desenho`, JSON.stringify([a[0], b[0]]));
        }
        await clicar('[data-folha-perfil="tigela"]');
        await clicar('[data-folha-perfil="vaso"]');
        await clicar('[data-folha="pronto"]');
        await pagina.waitForTimeout(150);
        await pagina.evaluate(() => window.__fatiador.criar.por());
        await livreC();
        r = await ler();
        confere(r.pecas.length === 2 && ultima(r).fechada && ultima(r).v > 5000 && ultima(r).v < 60000 && ultima(r).min[2] === 0, `${nomeA}: o vaso girado sai oco, fechado e na mesa`, JSON.stringify(r));
        await foto('vaso');

        // C4d: SVG de três cores
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 60"><rect width="100" height="60" rx="8" fill="#e02020"/><circle cx="30" cy="30" r="20" fill="#ffffff"/><path d="M55 45 L70 15 L85 45 Z" style="fill:#1040c0"/><path d="M10 55 H90" stroke="#ffffff" stroke-width="2" fill="none"/></svg>';
        await pagina.setInputFiles(celular ? '#entrada-arquivo' : '#entrada-svg', // (no celular, pelo Abrir comum)
          { name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) });
        await pagina.waitForFunction(() => window.__fatiador.estado.criar.svg, null, { timeout: 20000 });
        await pagina.waitForTimeout(200);
        await abrirPainel();
        const cores = await pagina.evaluate(() => window.__fatiador.estado.criar.svg.prontas.map((c) => [c.cor, Math.round(c.area * 10) / 10, Math.round(c.finas * 10) / 10]));
        confere(cores.length === 3, `${nomeA}: o SVG abre com 3 cores`, JSON.stringify(cores));
        await foto('svg');
        await campo('[data-svg="tamanho"]', 50);
        await clicar('[data-svg-por]');
        await livreC();
        r = await ler();
        const logo = ultima(r), fil = await pagina.evaluate(() => { const m = window.__fatiador.estado.malha, o = m.objetos[m.objetos.length - 1]; return { n: new Set(o.partes.map((p) => p.filamento || p.extrusor)).size, cores: m.filamentos.map((x) => x.cor.toLowerCase()) }; });
        confere(logo.partes === 3 && logo.nome === 'logo' && logo.fechada && Math.abs(tam(logo)[0] - 50) < 0.05 && ['#e02020', '#ffffff', '#1040c0'].every((c) => fil.cores.includes(c)), `${nomeA}: logo de 50 mm numa peça só, com 3 partes e as cores certas`, JSON.stringify([logo, fil, r.avisos]));

        // C5a: texto, que se muda depois
        await usar('escrever');
        await livreC();
        await pagina.waitForFunction(() => window.__fatiador.estado.criar.armada && window.__fatiador.estado.criar.medidas.texto, null, { timeout: 20000 });
        await abrirPainel();
        await campo('[data-criar-texto]', 'Ana\nLia');
        await campo('[data-criar-medida="letra"]', 12);
        await pagina.waitForTimeout(400);
        await foto('texto');
        await pagina.evaluate(() => window.__fatiador.criar.por());
        await livreC();
        r = await ler();
        const t1 = ultima(r);
        confere(t1.nome === 'Ana Lia' && t1.fechada && tam(t1)[1] > 25 && tam(t1)[1] < 36, `${nomeA}: texto em duas linhas vira peça`, JSON.stringify(t1));
        await pagina.evaluate(() => window.__fatiador.criar.medida('texto', 'YURI BRITO'));
        await livreC();
        const reto = ultima(await ler());
        await pagina.evaluate(() => window.__fatiador.criar.medida('arco', 120));
        await livreC();
        r = await ler();
        confere(reto.fechada && ultima(r).fechada && tam(ultima(r))[1] > tam(reto)[1] * 2, `${nomeA}: o texto muda depois, e o arco de 120° dobra ele`, JSON.stringify([tam(reto), tam(ultima(r)), r.avisos]));

        // C6 e C5b: porta-treco: caixa aberta com divisória, colmeia num lado e nome furado
        await pagina.evaluate(() => { const g = window.__fatiador; g.pecas.todas(); });
        await pagina.evaluate(() => { const m = window.__fatiador.estado; m.pecas.escolhidas.length && document.querySelector('body'); });
        await pagina.keyboard.press('Delete');
        await livreC();
        await usar('formas');
        await pagina.evaluate(async () => { const c = window.__fatiador.criar; await c.forma('caixa'); await c.medida('largura', 80); await c.medida('fundo', 50); await c.medida('altura', 40); });
        await abrirPainel();
        await pagina.evaluate(() => { const i = document.querySelector('[data-criar-oca]'); i.checked = true; i.dispatchEvent(new Event('change', { bubbles: true })); });
        await livreC();
        await campo('[data-criar-medida="parede"]', 2);
        await campo('[data-criar-medida="piso"]', 2);
        await campo('[data-criar-vaos="colunas"]', '2');
        await foto('recipiente');
        await pagina.evaluate(() => window.__fatiador.criar.por());
        await livreC();
        r = await ler();
        const cx = ultima(r), dv = await pagina.evaluate(() => window.__fatiador.criar.medida && window.__fatiador.estado.criar.medidas.caixa.divisoria);
        const conta = 80 * 50 * 40 - (80 - 4 - dv) * 46 * 38;
        confere(r.pecas.length === 1 && cx.fechada && Math.abs(cx.v - conta) < 5, `${nomeA}: caixa aberta com divisória: ${cx.v} mm³ (conta ${conta.toFixed(1)})`, JSON.stringify([cx, dv]));

        await usar('vazar');
        await fecharPainel();
        await pagina.evaluate(() => window.__fatiador.vista && 0);
        const frente = await pagina.evaluate(() => { const g = window.__fatiador; g.visualizador.verDe && g.visualizador.verDe('iso'); return g.visualizador.pontoParaTela([128 - 20, 128 - 25, 20]); });
        await tocar(frente[0], frente[1]);
        await pagina.waitForFunction(() => window.__fatiador.estado.criar.vazar.face, null, { timeout: 10000 });
        await pagina.waitForTimeout(400);
        await foto('vazar');
        const vz = await pagina.evaluate(() => { const v = window.__fatiador.estado.criar.vazar; return { q: v.quantos, f: v.fundo, l: v.face.largura, a: v.face.altura, n: v.face.E[2] }; });
        confere(vz.q > 10 && Math.abs(vz.f - 2) < 0.05 && Math.abs(vz.l - 80) < 0.01 && Math.abs(vz.a - 40) < 0.01 && Math.abs(vz.n[1] + 1) < 1e-6, `${nomeA}: a face da frente é reconhecida (80 × 40), com parede de 2 mm e ${vz.q} furos`, JSON.stringify(vz));
        await abrirPainel();
        await clicar('[data-vazar-fazer]');
        await livreC();
        r = await ler();
        const area = 8 * 8 * Math.sqrt(3) / 2, saiu = cx.v - ultima(r).v;
        confere(r.pecas.length === 1 && ultima(r).fechada && saiu > vz.q * area * 2 * 0.97 && saiu < vz.q * area * 2 * 1.1, `${nomeA}: a colmeia fura só a parede da frente (saíram ${saiu.toFixed(0)} mm³)`, JSON.stringify([r, vz]));
        await foto('colmeia');

        // desenhar numa face: um furo na lateral, no lugar exato
        await pagina.evaluate(() => { const c = window.__fatiador.criar; return c.separar(); });
        await livreC();
        r = await ler();
        confere(r.pecas.length === 2 && r.pecas.some((p) => p.furo) && r.pecas.every((p) => p.fechada), `${nomeA}: Separar formas devolve a caixa e o vazado`, JSON.stringify(r.pecas));
        await pagina.keyboard.press('Control+z');
        await livreC();
        await pagina.keyboard.press('Control+z');
        await livreC();
        await usar('formas');
        await pagina.evaluate(() => window.__fatiador.pecas.escolher([0]));
        await pagina.waitForTimeout(200);
        await campo('[data-criar-vaos="colunas"]', '30; 45');
        r = await ler();
        const d2 = 2 * 46 * 38;
        confere(Math.abs(r.pecas[0].v - (80 * 50 * 40 - (76 - 2) * 46 * 38)) < d2 + 10 && r.pecas[0].fechada && JSON.stringify(await pagina.evaluate(() => { const m = window.__fatiador.estado.historico; return m.passos[m.posicao - 1].params.medidas.colunas; })) === '[30,45]', `${nomeA}: vãos de "30; 45" na peça já posta`, JSON.stringify(r.pecas));
        await pagina.keyboard.press('Control+z');
        await livreC();
        await usar('desenhar');
        await pagina.evaluate(() => { window.__fatiador.criar.desenhar('desenho', 'face'); });
        await fecharPainel();
        await tocar(frente[0], frente[1]);
        await pagina.waitForFunction(() => window.__fatiador.criar.folha.agora(), null, { timeout: 5000 });
        await pagina.waitForTimeout(200);
        await clicar('[data-folha-f="retangulo"]');
        await arrastar([-30, 5], [-20, 15]);
        await foto('folha-face');
        await clicar('[data-folha="pronto"]');
        await pagina.waitForTimeout(150);
        await pagina.evaluate(async () => { const c = window.__fatiador.criar; c.papel('furo'); await c.medida('altura', 3); await c.por(); });
        await livreC();
        r = await ler();
        const fu = ultima(r);
        confere(fu.furo && [98, 103 - 0.5, 25].every((x, e) => Math.abs(fu.min[e] - x) < 0.05) && [108, 105.5, 35].every((x, e) => Math.abs(fu.max[e] - x) < 0.05), `${nomeA}: o que se desenha na face nasce no lugar exato, furando para dentro`, JSON.stringify(fu));
        await pagina.evaluate(async () => { const g = window.__fatiador; g.pecas.todas(); await g.criar.juntar('somar'); });
        await livreC();
        r = await ler();
        confere(r.pecas.length === 1 && r.pecas[0].fechada && Math.abs(cx.v - r.pecas[0].v - 200) < 1, `${nomeA}: e a janela de 10 × 10 sai da parede de 2 mm`, JSON.stringify([cx.v, r.pecas]));
        // o nome na frente: em pé, encostado na parede
        await usar('escrever');
        await pagina.waitForFunction(() => window.__fatiador.estado.criar.armada, null, { timeout: 10000 });
        await pagina.evaluate(async () => { const c = window.__fatiador.criar; c.papel('solido'); await c.medida('texto', 'ANA'); await c.medida('letra', 12); await c.medida('altura', 1.2); });
        await fecharPainel();
        const lado = await pagina.evaluate(() => window.__fatiador.visualizador.pontoParaTela([128 + 12, 103, 18]));
        await tocar(lado[0], lado[1]);
        await livreC();
        r = await ler();
        const nome = ultima(r);
        confere(nome.nome === 'ANA' && Math.abs(tam(nome)[1] - 1.2) < 0.01 && Math.abs(nome.max[1] - 103) < 0.05 && Math.abs(tam(nome)[2] - 12) < 0.6 && tam(nome)[0] > 20, `${nomeA}: o nome fica em pé na frente da caixa`, JSON.stringify(nome));
        await foto('nome');
        confere(erros.length === 0, `${nomeA}: criar desenhar sem erros no console`, erros.join(' | '));
        await contexto.close();
      }
    }

    if (rodar('deixar oco')) {
      const { bonecoDeOlhos } = await import('../modelos-boneco.mjs');
      const m0 = bonecoDeOlhos();
      for (let i = 0; i < m0.posicoes.length; i++) m0.posicoes[i] *= 1.4;
      const arquivo = await gravarModeloDeTeste(m0, 'para-ocar.3mf');
      for (const [nomeA, aparelho] of [['PC', APARELHOS.pc4gb], ['S23', APARELHOS.s23]]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho);
        const celular = nomeA === 'S23', livreO = async () => { await pagina.waitForTimeout(150); await pagina.waitForFunction(() => !window.__fatiador.estado.ocupado, null, { timeout: 120000 }); await pagina.waitForTimeout(150); };
        const ler = () => pagina.evaluate(() => {
          const f = window.__fatiador, m = f.estado.malha, I = m.indices, P = m.posicoes, h = f.estado.historico;
          const abertas = m.objetos.filter((o) => { const l = new Map(); for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) for (let k = 0; k < 3; k++) { const a = I[t * 3 + k], b = I[t * 3 + ((k + 1) % 3)], q = a < b ? `${a},${b}` : `${b},${a}`; l.set(q, (l.get(q) || 0) + (a < b ? 1 : -1)); } return [...l.values()].some(Boolean); }).length;
          let v = 0;
          for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3]; v += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6; }
          return { abertas, volume: Math.round(v), triangulos: I.length / 3, previa: !!f.estado.oco.previa, partes: f.visualizador.contarMontagem().partes, ativo: f.estado.oco.ativo, rotulo: h.posicao ? h.passos[h.posicao - 1].rotulo : '', passos: h.passos.length };
        });
        await abrirModelo(pagina, arquivo);
        const antes = await ler();
        await pagina.evaluate(() => window.__fatiador.tela.usar('oco'));
        await pagina.waitForTimeout(500);
        if (celular) {
          const baixo = await pagina.evaluate(() => [...document.querySelectorAll('#barra-corte button')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 44).length);
          confere(baixo === 0, 'S23: botões da barrinha com 44 px');
          await pagina.evaluate(() => document.querySelector('#barra-corte [data-oco-ver]').click());
        } else await pagina.click('#conteudo-corte [data-oco-ver]');
        await livreO();
        let r = await ler();
        confere(r.previa && r.partes === 2 && r.triangulos === antes.triangulos, `${nomeA}: "Ver por dentro" mostra o vão sem mudar a peça`, JSON.stringify(r));
        await pagina.waitForTimeout(500);
        await pagina.screenshot({ path: join(RESULTADOS, `oco-previa-${nomeA.toLowerCase()}.png`) });
        if (celular) { await pagina.tap('#barra-corte [data-oco-opcoes]'); await pagina.waitForTimeout(500); await pagina.screenshot({ path: join(RESULTADOS, 'oco-opcoes-s23.png') }); }
        const resumo = await pagina.textContent('#oco-resumo');
        confere(/Vão de [\d,]+ cm³ \(\d+ % da peça\)/.test(resumo), `${nomeA}: o painel diz o tamanho do vão ("${resumo}")`);
        // mudar a parede refaz a prévia
        const vaoAntes = await pagina.evaluate(() => window.__fatiador.estado.oco.previa.volume);
        await pagina.fill('#conteudo-corte [data-oco-parede]', '3');
        await pagina.press('#conteudo-corte [data-oco-parede]', 'Tab');
        await livreO();
        const vaoDepois = await pagina.evaluate(() => (window.__fatiador.estado.oco.previa || {}).volume);
        confere(vaoDepois > 0 && vaoDepois < vaoAntes, `${nomeA}: parede de 3 mm deixa o vão menor (${Math.round(vaoAntes)} → ${Math.round(vaoDepois)} mm³)`);
        if (celular) { await pagina.evaluate(() => window.__fatiador.paineis && window.__fatiador.paineis.abrir()); await pagina.evaluate(() => document.querySelector('#conteudo-corte [data-oco-fazer]').click()); }
        else await pagina.click('#conteudo-corte [data-oco-fazer]');
        await livreO();
        r = await ler();
        confere(r.abertas === 0 && r.volume < antes.volume - 0.8 * vaoDepois && !r.ativo && r.partes === 0, `${nomeA}: oco e fechado (${antes.volume} → ${r.volume} mm³)`, JSON.stringify(r));
        confere(/Deixar oco.*parede de 3 mm/.test(r.rotulo), `${nomeA}: histórico "${r.rotulo}"`);
        // o lápis muda a parede do passo
        const ok = await pagina.evaluate(async () => { const f = window.__fatiador, i = f.estado.historico.posicao - 1; if (!f.oco.editar(i)) return false; f.oco.mudar({ parede: 2 }); return f.oco.fazer(); });
        await livreO();
        const e = await ler();
        confere(ok && e.volume < r.volume && e.passos === r.passos && /parede de 2 mm/.test(e.rotulo), `${nomeA}: o lápis troca a parede e refaz (${r.volume} → ${e.volume} mm³)`, JSON.stringify(e));
        await pagina.evaluate(() => window.__fatiador.desfazer());
        await livreO();
        r = await ler();
        confere(r.volume === antes.volume && r.triangulos === antes.triangulos, `${nomeA}: desfazer volta a peça maciça`, JSON.stringify(r));
        // outra ferramenta fecha o painel
        await pagina.evaluate(() => { window.__fatiador.tela.usar('oco'); window.__fatiador.tela.usar('cabecas'); });
        await pagina.waitForTimeout(300);
        confere(!(await ler()).ativo, `${nomeA}: abrir outra ferramenta fecha o Deixar oco`);
        confere(erros.length === 0, `${nomeA}: sem erros no console`, erros.join(' | '));
        await contexto.close();
      }
    }

    if (rodar('base para os pés')) {
      const { bonecoDeOlhos } = await import('../modelos-boneco.mjs');
      const arquivo = await gravarModeloDeTeste(bonecoDeOlhos(), 'para-base.3mf');
      for (const [nomeA, aparelho] of [['PC', APARELHOS.pc4gb], ['S23', APARELHOS.s23]]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho);
        const celular = nomeA === 'S23', livreB = async () => { await pagina.waitForTimeout(200); await pagina.waitForFunction(() => !window.__fatiador.estado.ocupado && !window.__fatiador.estado.base.aplicando, null, { timeout: 120000 }); await pagina.waitForTimeout(200); };
        const ler = () => pagina.evaluate(() => {
          const f = window.__fatiador, m = f.estado.malha, I = m.indices, h = f.estado.historico;
          const abertas = m.objetos.filter((o) => { const l = new Map(); for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) for (let k = 0; k < 3; k++) { const a = I[t * 3 + k], b = I[t * 3 + ((k + 1) % 3)], q = a < b ? `${a},${b}` : `${b},${a}`; l.set(q, (l.get(q) || 0) + (a < b ? 1 : -1)); } return [...l.values()].some(Boolean); }).length;
          return { abertas, triangulos: I.length / 3, objetos: m.objetos.map((o) => o.nome), partes: m.objetos.map((o) => o.partes.map((p) => [p.nome, p.extrusora])), previa: f.estado.base.previa && { ...f.estado.base.previa, base: 0, letras: !!f.estado.base.previa.letras }, naTela: f.visualizador.contarMontagem().partes, ativo: f.estado.base.ativo, rotulo: h.posicao ? h.passos[h.posicao - 1].rotulo : '', passos: h.passos.length };
        });
        await abrirModelo(pagina, arquivo);
        const antes = await ler();
        await pagina.evaluate(() => window.__fatiador.tela.usar('base'));
        await pagina.waitForTimeout(500);
        if (celular) {
          const baixo = await pagina.evaluate(() => [...document.querySelectorAll('#barra-corte button')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 44).length);
          confere(baixo === 0, 'S23: botões da barrinha com 44 px');
          await pagina.evaluate(() => document.querySelector('#barra-corte [data-base-ver]').click());
        } else await pagina.click('#conteudo-corte [data-base-ver]');
        await livreB();
        let r = await ler();
        confere(r.previa && r.naTela === 2 && r.triangulos === antes.triangulos, `${nomeA}: "Ver a base" põe o boneco na base sem mudar a peça`, JSON.stringify(r));
        confere(/Base redonda de \d+.* mm\. Inclina até \d+° sem tombar/.test(await pagina.textContent('#base-resumo')), `${nomeA}: o painel diz o tamanho e a firmeza ("${await pagina.textContent('#base-resumo')}")`);
        if (celular) { await pagina.tap('#barra-corte [data-base-opcoes]'); await pagina.waitForTimeout(500); }
        // escudo com nome: a prévia se refaz
        await pagina.click('#conteudo-corte [data-base-escolha="formato"][data-valor="escudo"]');
        await livreB();
        if (celular) { await pagina.evaluate(() => document.querySelector('#barra-corte [data-base-opcoes]').click()); await pagina.waitForTimeout(400); }
        await pagina.fill('#conteudo-corte [data-base="texto"]', 'LÉO');
        await pagina.press('#conteudo-corte [data-base="texto"]', 'Tab');
        await pagina.waitForTimeout(600);
        await livreB();
        r = await ler();
        confere(r.previa && r.previa.formato === 'escudo' && r.previa.letras && r.naTela === 3, `${nomeA}: escudo com o nome na prévia`, JSON.stringify(r.previa));
        await pagina.waitForTimeout(400);
        await pagina.screenshot({ path: join(RESULTADOS, `base-previa-${nomeA.toLowerCase()}.png`) });
        if (celular) { await pagina.evaluate(() => document.querySelector('#barra-corte [data-base-opcoes]').click()); await pagina.waitForTimeout(500); await pagina.screenshot({ path: join(RESULTADOS, 'base-opcoes-s23.png') }); const baixos = await pagina.evaluate(() => [...document.querySelectorAll('#conteudo-corte button, #conteudo-corte input, #conteudo-corte select')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 43.5).map((b) => b.outerHTML.slice(0, 90))); confere(!baixos.length, 'S23: opções da base com 44 px', baixos.join(' | ')); }
        await pagina.click('#conteudo-corte [data-base-fazer]');
        await livreB();
        r = await ler();
        confere(r.abertas === 0 && r.objetos.length === 2 && /^Base de /.test(r.objetos[1]) && r.partes[1].length === 2 && r.partes[1][1][1] === 2 && !r.ativo && r.naTela === 0, `${nomeA}: a base sai como peça nova, com o nome na segunda cor`, JSON.stringify(r));
        confere(/Base para.*LÉO/.test(r.rotulo), `${nomeA}: histórico "${r.rotulo}"`);
        await pagina.waitForTimeout(700);
        await pagina.screenshot({ path: join(RESULTADOS, `base-pronta-${nomeA.toLowerCase()}.png`) });
        // o lápis muda o formato
        const ok = await pagina.evaluate(async () => { const f = window.__fatiador, i = f.estado.historico.posicao - 1; if (!f.base.editar(i)) return false; await f.base.mudar({ formato: 'octogonal', texto: '' }); return f.base.fazer(); });
        await livreB();
        const e = await ler();
        confere(ok && e.passos === r.passos && e.partes[1].length === 1, `${nomeA}: o lápis troca o formato e tira o nome`, JSON.stringify(e));
        await pagina.evaluate(() => window.__fatiador.desfazer());
        await livreB();
        r = await ler();
        confere(r.objetos.length === 1 && r.triangulos === antes.triangulos, `${nomeA}: desfazer tira a base`, JSON.stringify(r));
        await pagina.evaluate(() => { window.__fatiador.tela.usar('base'); window.__fatiador.tela.usar('oco'); });
        await pagina.waitForTimeout(300);
        confere(!(await ler()).ativo, `${nomeA}: abrir outra ferramenta fecha a Base`);
        confere(erros.length === 0, `${nomeA}: sem erros no console`, erros.join(' | '));
        await contexto.close();
      }
    }

    if (rodar('low poly')) {
      const { bonecoDeOlhos } = await import('../modelos-boneco.mjs');
      const arquivo = await gravarModeloDeTeste(bonecoDeOlhos(), 'para-low-poly.3mf');
      for (const [nomeA, aparelho] of [['PC', APARELHOS.pc4gb], ['S23', APARELHOS.s23]]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho);
        const celular = nomeA === 'S23', livreL = async () => { await pagina.waitForTimeout(200); await pagina.waitForFunction(() => !window.__fatiador.estado.ocupado && !window.__fatiador.estado.lowpoly.aplicando, null, { timeout: 120000 }); await pagina.waitForTimeout(200); };
        const ler = () => pagina.evaluate(() => {
          const f = window.__fatiador, m = f.estado.malha, I = m.indices, h = f.estado.historico, l = new Map(), pint = m.pinturaCor;
          for (let t = 0; t < I.length / 3; t++) for (let k = 0; k < 3; k++) { const a = I[t * 3 + k], b = I[t * 3 + ((k + 1) % 3)], q = a < b ? `${a},${b}` : `${b},${a}`; l.set(q, (l.get(q) || 0) + (a < b ? 1 : -1)); }
          return { abertas: [...l.values()].filter(Boolean).length, triangulos: I.length / 3, cores: pint ? pint.resumo : null, previa: f.estado.lowpoly.previa && f.estado.lowpoly.previa.facetas, naTela: f.visualizador.contarMontagem().partes, ativo: f.estado.lowpoly.ativo, marcados: f.estado.lowpoly.marcados, rotulo: h.posicao ? h.passos[h.posicao - 1].rotulo : '', passos: h.passos.length };
        });
        const opcoes = async () => { if (celular) { await pagina.evaluate(() => { const b = document.querySelector('#barra-corte [data-lowpoly-opcoes]'); if (b) b.click(); }); await pagina.waitForTimeout(450); } };
        await abrirModelo(pagina, arquivo);
        const antes = await ler();
        await pagina.evaluate(() => window.__fatiador.tela.usar('lowpoly'));
        await pagina.waitForTimeout(500);
        if (celular) {
          const baixo = await pagina.evaluate(() => [...document.querySelectorAll('#barra-corte button')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 44).length);
          confere(baixo === 0, 'S23: botões da barrinha com 44 px');
          await pagina.evaluate(() => document.querySelector('#barra-corte [data-lowpoly-ver]').click());
        } else await pagina.click('#conteudo-corte [data-lowpoly-ver]');
        await livreL();
        let r = await ler();
        confere(r.previa === 600 && r.naTela === 2 && r.triangulos === antes.triangulos, `${nomeA}: "Ver como fica" mostra 600 facetas com os olhos na cor deles, sem mudar a peça`, JSON.stringify(r));
        await opcoes();
        if (celular) { const baixos = await pagina.evaluate(() => [...document.querySelectorAll('#conteudo-corte button, #conteudo-corte input, #conteudo-corte select')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 43.5).map((b) => b.outerHTML.slice(0, 90))); confere(!baixos.length, 'S23: opções do low poly com 44 px', baixos.join(' | ')); }
        await pagina.click('#conteudo-corte [data-lowpoly-escolha="cores"][data-valor="degrade"]');
        await livreL();
        await opcoes();
        await pagina.click('#conteudo-corte [data-lowpoly-escolha="facetas"][data-valor="250"]');
        await livreL();
        r = await ler();
        confere(r.previa === 250 && r.naTela === 3, `${nomeA}: degradê de 3 cores com 250 facetas na prévia`, JSON.stringify(r));
        await pagina.waitForTimeout(300);
        await pagina.screenshot({ path: join(RESULTADOS, `low-poly-previa-${nomeA.toLowerCase()}.png`) });
        await opcoes();
        if (celular) await pagina.screenshot({ path: join(RESULTADOS, 'low-poly-opcoes-s23.png') });
        await pagina.click('#conteudo-corte [data-lowpoly-fazer]');
        await livreL();
        r = await ler();
        confere(r.abertas === 0 && r.triangulos === 250 && r.cores && !r.ativo && r.naTela === 0, `${nomeA}: a peça fica com 250 facetas, fechada e pintada`, JSON.stringify(r));
        confere(/Low poly em "Boneco": 250 facetas/.test(r.rotulo), `${nomeA}: histórico "${r.rotulo}"`);
        await pagina.waitForTimeout(500);
        await pagina.screenshot({ path: join(RESULTADOS, `low-poly-pronto-${nomeA.toLowerCase()}.png`) });
        // o lápis troca para aramado
        const ok = await pagina.evaluate(async () => { const f = window.__fatiador, i = f.estado.historico.posicao - 1; if (!f.lowpoly.editar(i)) return false; await f.lowpoly.mudar({ estilo: 'aramado' }); return f.lowpoly.fazer(); });
        await livreL();
        const e = await ler();
        confere(ok && e.passos === r.passos && e.abertas === 0 && /aramado/.test(e.rotulo) && e.triangulos > 1000, `${nomeA}: o lápis troca para aramado`, JSON.stringify(e));
        await pagina.screenshot({ path: join(RESULTADOS, `low-poly-aramado-${nomeA.toLowerCase()}.png`) });
        await pagina.evaluate(() => window.__fatiador.desfazer());
        await livreL();
        r = await ler();
        confere(r.triangulos === antes.triangulos, `${nomeA}: desfazer volta a peça`, JSON.stringify(r));
        // o que está marcado com a varinha fica
        const marcado = await pagina.evaluate(() => { const f = window.__fatiador, n = f.estado.malha.indices.length / 3, m = new Uint8Array(n); m.fill(255, 0, 300); f.estado.sel.mascara = m; f.tela.usar('lowpoly'); return f.estado.lowpoly.marcados; });
        confere(marcado === 300, `${nomeA}: o painel conta o que está marcado (${marcado})`);
        await pagina.evaluate(() => window.__fatiador.tela.usar('oco'));
        await pagina.waitForTimeout(300);
        confere(!(await ler()).ativo, `${nomeA}: abrir outra ferramenta fecha o Low poly`);
        confere(erros.length === 0, `${nomeA}: sem erros no console`, erros.join(' | '));
        await contexto.close();
      }
    }

    if (rodar('textura em relevo no PC') || rodar('textura em relevo no S23')) {
      const { bonecoDeOlhos } = await import('../modelos-boneco.mjs');
      const arquivo = await gravarModeloDeTeste(bonecoDeOlhos(), 'para-textura.3mf');
      const foto = join(RESULTADOS, 'foto-textura.png');
      await writeFile(foto, gravarPng(64, 48, Uint8Array.from({ length: 64 * 48 * 4 }, (_, i) => (i % 4 === 3 || Math.hypot(((i >> 2) % 64) - 32, ((i >> 2) >> 6) - 24) < 16 ? 255 : 0))));
      for (const [nomeA, aparelho] of [['PC', APARELHOS.pc4gb], ['S23', APARELHOS.s23]]) {
        if (!rodar(`textura em relevo no ${nomeA}`)) continue;
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho), celular = nomeA === 'S23', minusculo = nomeA.toLowerCase();
        const livreT = async () => { await pagina.waitForTimeout(200); await pagina.waitForFunction(() => !window.__fatiador.estado.ocupado && !window.__fatiador.estado.textura.aplicando, null, { timeout: 60000 }); await pagina.waitForTimeout(150); };
        const ler = () => pagina.evaluate(() => {
          const f = window.__fatiador, m = f.estado.malha, h = f.estado.historico, g = f.visualizador.relevo, t = f.estado.textura;
          return { triangulos: m.indices.length / 3, texturas: m.texturas ? Object.values(m.texturas).map((x) => x.camadas.map((c) => c.padrao).join('+')) : [], naTela: g ? g.children.length : 0, ativo: t.ativo, onde: t.onde, tamanho: t.camadas[0].tamanho, rotulo: h.posicao ? h.passos[h.posicao - 1].rotulo : '', passos: h.posicao };
        });
        const opcoes = async () => { if (celular) { await pagina.evaluate(() => { const b = document.querySelector('#barra-corte [data-textura-opcoes]'); if (b) b.click(); }); await pagina.waitForTimeout(450); } };
        const fecharFolha = async () => { if (celular) { await pagina.evaluate(() => window.__fatiador.paineis.fechar()); await pagina.waitForTimeout(400); } };
        // quanto a imagem da peça muda de um ponto para o vizinho: com relevo, muda mais
        const aspereza = () => pagina.evaluate(() => { const v = window.__fatiador.visualizador; v.renderer.render(v.cena || v.scene, v.camera); const c = v.renderer.domElement, k = document.createElement('canvas'); k.width = 300; k.height = 300; const q = k.getContext('2d'); q.drawImage(c, c.width / 2 - 150, c.height / 2 - 150, 300, 300, 0, 0, 300, 300); const d = q.getImageData(0, 0, 300, 300).data; let s = 0; for (let i = 4; i < d.length; i += 4) s += Math.abs(d[i] - d[i - 4]); return s / (d.length / 4); });
        await abrirModelo(pagina, arquivo);
        const antes = await ler(), liso = await aspereza();
        await pagina.evaluate(() => window.__fatiador.tela.usar('textura'));
        await pagina.waitForTimeout(700);
        let r = await ler();
        const comRelevo = await aspereza();
        confere(r.ativo && r.naTela >= 1 && !r.texturas.length, `${nomeA}: abrir a Textura já mostra o hexágono na peça`, JSON.stringify(r));
        confere(comRelevo > liso * 1.15, `${nomeA}: o relevo aparece na imagem (${liso.toFixed(2)} → ${comRelevo.toFixed(2)})`);
        if (celular) {
          const baixo = await pagina.evaluate(() => [...document.querySelectorAll('#barra-corte button')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 44).length);
          confere(baixo === 0, 'S23: botões da barrinha com 44 px');
        }
        await pagina.screenshot({ path: join(RESULTADOS, `textura-hexagono-${minusculo}.png`) });
        await opcoes();
        if (celular) { const baixos = await pagina.evaluate(() => [...document.querySelectorAll('#conteudo-corte button, #conteudo-corte input:not([type=checkbox]), #conteudo-corte select')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 44).map((b) => b.outerHTML.slice(0, 80))); confere(baixos.length === 0, 'S23: o painel da Textura tem alvos de 44 px', baixos.join(' | ')); }
        await pagina.screenshot({ path: join(RESULTADOS, `textura-painel-${minusculo}.png`) });
        await pagina.click('#conteudo-corte [data-textura-padrao="escamas"]');
        await livreT();
        await pagina.fill('#conteudo-corte [data-textura-camada="tamanho"]', '2.5');
        await pagina.press('#conteudo-corte [data-textura-camada="tamanho"]', 'Tab');
        await livreT();
        confere(await pagina.evaluate(() => !!document.querySelector('#conteudo-corte .textura-fina')), `${nomeA}: desenho pequeno demais para o bico avisa e diz o tamanho`);
        await pagina.fill('#conteudo-corte [data-textura-camada="tamanho"]', '7');
        await pagina.press('#conteudo-corte [data-textura-camada="tamanho"]', 'Tab');
        await livreT();
        await pagina.click('#conteudo-corte [data-textura-escolha="onde"][data-valor="angulo"]');
        await livreT();
        r = await ler();
        confere(r.onde === 'angulo' && r.tamanho === 7 && r.naTela >= 1, `${nomeA}: escamas de 7 mm só nas paredes`, JSON.stringify(r));
        await pagina.click('#conteudo-corte [data-textura-aplicar]');
        await livreT();
        r = await ler();
        confere(r.texturas.join() === 'escamas' && r.triangulos === antes.triangulos && !r.ativo && r.naTela >= 1 && r.passos === antes.passos + 1, `${nomeA}: aplicar guarda a textura sem pesar a peça`, JSON.stringify(r));
        // o arquivo sai com o relevo de verdade
        const baixou = pagina.waitForEvent('download', { timeout: 60000 });
        await pagina.evaluate(() => { window.__fatiador.exportar3mf(); });
        const caminho = await (await baixou).path(), lido = await ler3mf(new Uint8Array(await readFile(caminho)), JSZip);
        const lados = new Map(), I = lido.indices;
        for (let i = 0; i < I.length; i++) { const a = I[i], b = I[i - (i % 3) + ((i + 1) % 3)], q = a < b ? a * 2 ** 26 + b : b * 2 ** 26 + a; lados.set(q, (lados.get(q) || 0) + (a < b ? 1 : -1)); }
        confere(I.length / 3 > antes.triangulos * 5 && [...lados.values()].every((x) => !x), `${nomeA}: o 3MF sai com o relevo (${I.length / 3} triângulos) e fechado`);
        await livreT();
        // o lápis troca o desenho; desfazer volta
        const editou = await pagina.evaluate(async () => { const f = window.__fatiador, i = f.estado.historico.posicao - 1; if (!f.textura.editar(i)) return false; await f.textura.mudar({}, { padrao: 'madeira' }); return f.textura.aplicar(); });
        await livreT();
        r = await ler();
        confere(editou && r.texturas.join() === 'madeira' && r.passos === antes.passos + 1, `${nomeA}: o lápis troca para madeira`, JSON.stringify(r));
        // adesivo com foto, por cima
        await pagina.evaluate(() => window.__fatiador.tela.usar('textura'));
        await livreT();
        await opcoes();
        await pagina.setInputFiles('#entrada-foto', foto);
        await livreT();
        await pagina.click('#conteudo-corte [data-textura-escolha="projecao"][data-valor="adesivo"]');
        await livreT();
        confere(await pagina.evaluate(() => /Toque na peça/.test(document.querySelector('#textura-toque').textContent)), `${nomeA}: o adesivo pede o toque na peça`);
        await pagina.evaluate(() => window.__fatiador.textura.mudar({ largura: 14 }));
        await fecharFolha();
        const caixaTela = await pagina.evaluate(() => { const r0 = window.__fatiador.visualizador.renderer.domElement.getBoundingClientRect(); return [r0.left + r0.width / 2, r0.top + r0.height / 2]; });
        if (celular) await pagina.touchscreen.tap(...caixaTela); else await pagina.mouse.click(...caixaTela);
        await pagina.waitForTimeout(700);
        const colou = await pagina.evaluate(() => !!window.__fatiador.estado.textura.adesivo);
        confere(colou, `${nomeA}: o toque põe o adesivo no lugar`);
        await pagina.screenshot({ path: join(RESULTADOS, `textura-adesivo-${minusculo}.png`) });
        await pagina.evaluate(() => window.__fatiador.textura.aplicar());
        await livreT();
        r = await ler();
        confere(r.texturas.length === 2 && r.texturas.includes('foto') && r.texturas.includes('madeira'), `${nomeA}: a foto fica por cima e a madeira continua em volta`, JSON.stringify(r));
        // tirar e desfazer
        await pagina.evaluate(() => window.__fatiador.tela.usar('textura'));
        await livreT();
        await pagina.evaluate(() => window.__fatiador.textura.tirar());
        await livreT();
        r = await ler();
        confere(r.texturas.length === 0 && r.naTela === 0, `${nomeA}: "Tirar a textura" deixa a peça lisa`, JSON.stringify(r));
        await pagina.evaluate(() => window.__fatiador.desfazer());
        await livreT();
        r = await ler();
        confere(r.texturas.length === 2 && r.naTela >= 2, `${nomeA}: desfazer traz as texturas de volta`, JSON.stringify(r));
        // placa de amostras
        await pagina.evaluate(() => window.__fatiador.textura.amostras());
        await livreT();
        await pagina.waitForTimeout(600);
        const placa = await pagina.evaluate(() => ({ n: window.__fatiador.estado.malha.objetos.length, nome: window.__fatiador.estado.malha.objetos[0].nome }));
        confere(placa.n === 16 && /Madeira/.test(placa.nome), `${nomeA}: a placa de amostras abre com 16 plaquinhas`, JSON.stringify(placa));
        await pagina.screenshot({ path: join(RESULTADOS, `textura-amostras-${minusculo}.png`) });
        confere(erros.length === 0, `${nomeA}: sem erros no console`, erros.join(' | '));
        await contexto.close();
      }
    }

    if (rodar('cabeças trocáveis')) {
      const { bonecoSimples, bonecoDeOlhos } = await import('../modelos-boneco.mjs');
      const fazer = async (m, f, nome) => { for (let i = 0; i < m.posicoes.length; i++) m.posicoes[i] *= f; return gravarModeloDeTeste(m, nome); };
      const pequeno = await fazer(bonecoDeOlhos(), 1.3, 'olhudo.3mf'), grande = await fazer(bonecoSimples(), 1.6, 'grandao.3mf');
      for (const [nomeA, aparelho] of [['PC', APARELHOS.pc4gb], ['S23', APARELHOS.s23]]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho);
        const celular = nomeA === 'S23', livreK = async () => { await pagina.waitForTimeout(150); await pagina.waitForFunction(() => !window.__fatiador.estado.ocupado, null, { timeout: 120000 }); await pagina.waitForTimeout(150); };
        const dividir = async (arquivo) => {
          if (arquivo) await abrirModelo(pagina, arquivo);
          await pagina.evaluate(async () => { const f = window.__fatiador; await f.boneco.abrir(null, { forcar: true }); f.boneco.encaixe(f.estado.boneco.cortes.find((c) => c.tipo === 'cabeca').id, 'bola'); await f.boneco.dividir(); });
          await livreK();
        };
        const abrirFerramenta = async () => { await pagina.evaluate(() => window.__fatiador.tela.usar('cabecas')); await pagina.waitForTimeout(500); };
        // sem a bola: o painel explica
        await abrirModelo(pagina, pequeno);
        await abrirFerramenta();
        confere(await pagina.locator('#conteudo-corte [data-cabeca-dividir]').isVisible() && /Nenhuma ainda/.test(await pagina.textContent('#conteudo-corte')), `${nomeA}: sem o pescoço de bola, o painel oferece dividir`);
        // guardar
        await dividir(null);
        await abrirFerramenta();
        await pagina.click('#conteudo-corte [data-cabeca-guardar]');
        await pagina.fill('#nome-valor', 'Olhudo');
        await pagina.click('#nome-ok');
        await livreK();
        await pagina.waitForSelector('.cabeca');
        const g = await pagina.evaluate(() => { const [c] = window.__fatiador.estado.cabecas.lista; return { nome: c.nome, foto: (c.miniatura || '').length, passos: window.__fatiador.estado.historico.passos.filter((p) => p.tipo !== 'selecao').length }; });
        const lados = await pagina.evaluate(async () => { const i = new Image(); i.src = window.__fatiador.estado.cabecas.lista[0].miniatura; await i.decode(); const c = new OffscreenCanvas(128, 128).getContext('2d'); c.drawImage(i, 0, 0); const d = c.getImageData(0, 0, 128, 128).data; let n = 0; for (let y = 0; y < 128; y++) for (const x of [0, 1, 2, 3, 124, 125, 126, 127]) n += d[(y * 128 + x) * 4 + 3] > 0; return n; });
        confere(lados === 0, `${nomeA}: na foto só aparece a cabeça`, String(lados));
        confere(g.nome === 'Olhudo' && g.foto > 500 && g.passos === 1, `${nomeA}: cabeça guardada com foto, sem mexer no modelo`, JSON.stringify(g));
        // em outro boneco
        await dividir(grande);
        await abrirFerramenta();
        await pagina.click('[data-cabeca-escolher]');
        await pagina.waitForTimeout(900);
        const v = await pagina.evaluate(() => { const f = window.__fatiador; return { fator: f.estado.cabecas.fator, solidos: f.visualizador.contarMontagem() }; });
        confere(v.fator > 1.15 && v.fator < 1.3, `${nomeA}: o app sugere o tamanho pelo pescoço (${Math.round(v.fator * 100)} %)`, JSON.stringify(v));
        await pagina.screenshot({ path: join(RESULTADOS, `cabecas-previa-${nomeA.toLowerCase()}.png`) });
        if (celular) {
          await pagina.tap('#barra-corte [data-cabeca-passo="5"]');
          const baixo = await pagina.evaluate(() => [...document.querySelectorAll('#barra-corte button')].filter((b) => b.getBoundingClientRect().height < 44).length);
          confere(baixo === 0, 'S23: botões da barrinha com 44 px');
          await pagina.tap('#barra-corte [data-cabeca-opcoes]');
          await pagina.waitForTimeout(400);
          await pagina.screenshot({ path: join(RESULTADOS, 'cabecas-lista-s23.png') });
        } else {
          await pagina.fill('[data-cabeca-tamanho]', '130');
          confere(/130 %/.test(await pagina.textContent('#cabeca-medida')), 'PC: a régua muda o tamanho');
        }
        await pagina.click('#conteudo-corte [data-cabeca-por]');
        await livreK();
        const r = await pagina.evaluate(async () => {
          const f = window.__fatiador, m = f.estado.malha, I = m.indices, h = f.estado.historico;
          const fechado = (o) => { const l = new Map(); for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) for (let k = 0; k < 3; k++) { const a = I[t * 3 + k], b = I[t * 3 + ((k + 1) % 3)], q = a < b ? `${a},${b}` : `${b},${a}`; l.set(q, (l.get(q) || 0) + (a < b ? 1 : -1)); } return [...l.values()].every((n) => !n); };
          return { nomes: m.objetos.map((o) => o.nome), fechados: m.objetos.every(fechado), rotulo: h.passos[h.posicao - 1].rotulo };
        });
        confere(r.nomes.includes('Boneco · Olhudo') && !r.nomes.includes('Boneco · Cabeça') && r.fechados, `${nomeA}: a cabeça nova entrou e a antiga saiu`, JSON.stringify(r));
        confere(/Cabeça "Olhudo" em Boneco/.test(r.rotulo), `${nomeA}: histórico "${r.rotulo}"`);
        await pagina.evaluate(() => window.__fatiador.tela.usar('montada'));
        await pagina.click('[data-ver-montada]');
        await pagina.waitForTimeout(700);
        await pagina.screenshot({ path: join(RESULTADOS, `cabecas-montada-${nomeA.toLowerCase()}.png`) });
        // desfazer, refazer e reabrir o rascunho (a cabeça vai junto no projeto)
        await pagina.evaluate(() => window.__fatiador.desfazer());
        await livreK();
        confere((await pagina.evaluate(() => window.__fatiador.estado.malha.objetos.map((o) => o.nome))).includes('Boneco · Cabeça'), `${nomeA}: desfazer volta a cabeça de antes`);
        await pagina.evaluate(() => window.__fatiador.refazer());
        await livreK();
        confere((await pagina.evaluate(() => window.__fatiador.estado.malha.objetos.map((o) => o.nome))).includes('Boneco · Olhudo'), `${nomeA}: refazer traz a nova`);
        // apagar da lista não mexe no boneco
        await abrirFerramenta();
        await pagina.click('[data-cabeca-apagar]');
        await pagina.waitForTimeout(300);
        confere(await pagina.locator('.cabeca').count() === 0, `${nomeA}: apagada da lista`);
        await pagina.click('.acao-aviso');
        await pagina.waitForTimeout(300);
        confere(await pagina.locator('.cabeca').count() === 1, `${nomeA}: desfazer o apagar`);
        confere(erros.length === 0, `${nomeA}: sem erros no console`, erros.join(' | '));
        await contexto.close();
      }
    }

    if (rodar('pescoço de bola')) {
      const { bonecoSimples } = await import('../modelos-boneco.mjs');
      const m = bonecoSimples();
      for (let i = 0; i < m.posicoes.length; i++) m.posicoes[i] *= 1.3;
      const arquivo = await gravarModeloDeTeste(m, 'boneco-pescoco.3mf');
      for (const [nomeA, aparelho] of [['PC', APARELHOS.pc4gb], ['S23', APARELHOS.s23]]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho);
        const celular = nomeA === 'S23', livreB = async () => { await pagina.waitForTimeout(150); await pagina.waitForFunction(() => !window.__fatiador.estado.ocupado, null, { timeout: 120000 }); };
        await abrirModelo(pagina, arquivo);
        await pagina.evaluate(() => window.__fatiador.boneco.abrir(null, { forcar: true }));
        await livreB();
        if (celular) await pagina.tap('#barra-corte [data-boneco-lista]');
        await pagina.waitForTimeout(400);
        const cab = await pagina.evaluate(() => window.__fatiador.estado.boneco.cortes.find((c) => c.tipo === 'cabeca').id), braco = await pagina.evaluate(() => window.__fatiador.estado.boneco.cortes.find((c) => c.tipo === 'braco').id);
        await pagina.click(`[data-boneco-ver="${braco}"]`);
        confere(await pagina.locator(`[data-boneco-encaixe="${braco}"] option[value="bola"]`).count() === 0, `${nomeA}: a bola não aparece no braço`);
        await pagina.click(`[data-boneco-ver="${cab}"]`);
        await pagina.selectOption(`[data-boneco-encaixe="${cab}"]`, 'bola');
        const info = await pagina.textContent(`[data-boneco-item="${cab}"] .auto-info`);
        confere(/encaixe: bola/.test(info) && !/pescoço fino/.test(info), `${nomeA}: cabeça com a bola ("${info.trim().slice(0, 90)}")`);
        await pagina.screenshot({ path: join(RESULTADOS, `pescoco-bola-opcao-${nomeA.toLowerCase()}.png`) });
        await pagina.locator('#conteudo-corte [data-boneco-dividir]').scrollIntoViewIfNeeded();
        await pagina.click('#conteudo-corte [data-boneco-dividir]');
        await livreB();
        await pagina.waitForTimeout(500);
        const r = await pagina.evaluate(() => { const f = window.__fatiador; return { nomes: f.estado.malha.objetos.map((o) => o.nome), avisos: document.body.innerText }; });
        confere(r.nomes.includes('Bola do pescoço Ø8 mm') && r.nomes.includes('Boneco · Cabeça'), `${nomeA}: a bola saiu solta e a cabeça separada`, r.nomes.join(' | '));
        confere(/cole só a haste/.test(r.avisos), `${nomeA}: o app diz como imprimir e colar`);
        await pagina.evaluate(() => { const f = window.__fatiador, i = f.estado.malha.objetos.findIndex((o) => /^Bola/.test(o.nome)); const o = f.estado.malha.objetos[i], P = f.estado.malha.posicoes, I = f.estado.malha.indices, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let k = o.primeiroTriangulo * 3; k < (o.primeiroTriangulo + o.numTriangulos) * 3; k++) for (let e = 0; e < 3; e++) { const x = P[I[k] * 3 + e]; lo[e] = Math.min(lo[e], x); hi[e] = Math.max(hi[e], x); } f.visualizador.enquadrarCaixa(lo, hi, { animar: false }); });
        await pagina.waitForTimeout(600);
        await pagina.screenshot({ path: join(RESULTADOS, `pescoco-bola-solta-${nomeA.toLowerCase()}.png`) });
        confere(erros.length === 0, `${nomeA}: sem erros no console`, erros.join(' | '));
        await contexto.close();
      }
    }

    if (rodar('corte curvo')) {
      const livreC = async (pg) => { await pg.waitForTimeout(150); await pg.waitForFunction(() => !window.__fatiador.estado.ocupado, null, { timeout: 120000 }); };
      const lerC = (pg) => pg.evaluate(() => {
        const f = window.__fatiador, m = f.estado.malha, x = f.estado.riscar, h = f.estado.historico, b = document.querySelector('#conteudo-corte [data-riscar-fazer]');
        return { ativo: x.ativo, riscando: x.riscando, linha: x.corte ? x.corte.linha.length : 0, aviso: x.aviso, linhas: f.visualizador.segmentosNaTela(), ferramenta: document.querySelector('#conteudo-corte').dataset.f || '', pode: !!b && !b.disabled, objetos: m.objetos.map((o) => o.nome), tri: m.indices.length / 3, passos: h.passos.slice(0, h.posicao).map((p) => p.rotulo) };
      });
      for (const [nomeA, aparelho] of [['PC', APARELHOS.pc4gb], ['S23', APARELHOS.s23]]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho);
        const celular = nomeA === 'S23', tocar = (sel) => (celular ? pagina.tap(sel) : pagina.click(sel));
        await abrirModelo(pagina, join(RAIZ, 'testes', 'modelos', 'boneco_smile_azul_branco.3mf'));
        const antes = await lerC(pagina);
        await pagina.evaluate(() => window.__fatiador.visualizador.enquadrar('frente'));
        await pagina.waitForTimeout(900);
        await tocar('[data-aba="cortar"]');
        await tocar('#fita [data-ferramenta="curva"]');
        await pagina.waitForTimeout(400);
        let r = await lerC(pagina);
        confere(r.ativo && r.riscando && r.ferramenta === 'curva', `${nomeA}: Cortar › Corte curvo já deixa riscar`, JSON.stringify(r));
        // o ombro: um arco do vão de cima até embaixo do braço (em mm, a partir do canto da peça)
        const caminho = (dx) => pagina.evaluate((d) => { const f = window.__fatiador, { min } = f.estado.caixa; return Array.from({ length: 26 }, (_, i) => { const t = i / 25; return f.visualizador.pontoParaTela([min[0] + 74.5 + d + 3 * Math.sin(Math.PI * t), min[1] + 20, min[2] + 53 - 21 * t]).slice(0, 2); }); }, dx);
        const arrastar = async (pts) => {
          if (!celular) { await pagina.mouse.move(...pts[0]); await pagina.mouse.down(); for (const q of pts) await pagina.mouse.move(...q); await pagina.mouse.up(); return; }
          const cdp = await contexto.newCDPSession(pagina), t = (type, q) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: q ? [{ x: q[0], y: q[1] }] : [] });
          await t('touchStart', pts[0]); for (const q of pts.slice(1)) await t('touchMove', q); await t('touchEnd');
        };
        const pts = await caminho(0), camera = () => pagina.evaluate(() => window.__fatiador.visualizador.camera.position.toArray().map((v) => Math.round(v)).join());
        const cam0 = await camera();
        await arrastar(pts);
        await pagina.waitForTimeout(500);
        r = await lerC(pagina);
        confere(r.linha >= 3 && !r.riscando && r.linhas > 20 && cam0 === await camera(), `${nomeA}: o risco vira linha em volta da peça, sem girar a vista`, JSON.stringify(r));
        if (celular) {
          const barra = await pagina.evaluate(() => [...document.querySelectorAll('#barra-corte button')].filter((b) => b.offsetParent).map((b) => Math.round(b.getBoundingClientRect().height)));
          confere(barra.length === 4 && barra.every((h) => h >= 44), `S23: a barrinha tem De novo, Opções e Cortar (${barra.join(', ')})`);
          await pagina.screenshot({ path: join(RESULTADOS, 'corte-curvo-linha-s23.png') });
          await tocar('#barra-corte [data-riscar-opcoes]');
          await pagina.waitForTimeout(400);
          const alvos = await pagina.evaluate(() => [...document.querySelectorAll('#conteudo-corte button')].filter((b) => b.offsetParent).map((b) => Math.round(b.getBoundingClientRect().height)));
          confere(alvos.length >= 8 && alvos.every((h) => h >= 44), `S23: botões com 44 px ou mais (${alvos.join(', ')})`);
        }
        await pagina.screenshot({ path: join(RESULTADOS, `corte-curvo-previa-${nomeA.toLowerCase()}.png`) });
        await tocar('#conteudo-corte [data-riscar-posicao="no-lugar"]');
        await tocar('#conteudo-corte [data-riscar-fazer]');
        await livreC(pagina);
        r = await lerC(pagina);
        confere(r.objetos.length >= antes.objetos.length + 1 && !r.ativo && r.linhas === 0, `${nomeA}: o braço saiu numa peça só dele (${r.objetos.join(' | ')})`, JSON.stringify(r));
        confere(/^Corte curvo em /.test(r.passos[r.passos.length - 1]), `${nomeA}: um passo no histórico: "${r.passos[r.passos.length - 1]}"`);
        await pagina.waitForTimeout(500);
        await pagina.screenshot({ path: join(RESULTADOS, `corte-curvo-pronto-${nomeA.toLowerCase()}.png`) });
        // o lápis: só cola, deitadas
        await pagina.evaluate(() => { const f = window.__fatiador; f.riscar.editar(f.estado.historico.posicao - 1); f.riscar.mudar({ pinos: 'nada', posicao: 'deitada' }); });
        r = await lerC(pagina);
        confere(r.ativo && !r.riscando && r.pode, `${nomeA}: o lápis reabre o corte`, JSON.stringify(r));
        await pagina.evaluate(() => window.__fatiador.riscar.aplicar());
        await livreC(pagina);
        r = await lerC(pagina);
        confere(/\(só cola\)$/.test(r.passos[r.passos.length - 1]) && r.passos.length === antes.passos.length + 1, `${nomeA}: o mesmo passo mudou: "${r.passos[r.passos.length - 1]}"`, JSON.stringify(r));
        if (!celular) {
          await pagina.keyboard.press('Control+z');
          await livreC(pagina);
          r = await lerC(pagina);
          confere(r.tri === antes.tri, 'Ctrl+Z volta a peça como era');
          await pagina.evaluate(() => { const f = window.__fatiador; f.visualizador.enquadrar('frente'); f.riscar.abrir(); });
          await pagina.waitForTimeout(900);
          const meio = (await caminho(0)).slice(0, 8);
          await arrastar(meio);
          await pagina.waitForTimeout(300);
          await pagina.click('#conteudo-corte [data-riscar-fazer]');
          await livreC(pagina);
          r = await lerC(pagina);
          confere(r.tri === antes.tri && r.ativo && /um lado ao outro/.test(r.aviso), `risco pela metade: avisa e não corta ("${r.aviso}")`, JSON.stringify(r));
          await pagina.evaluate(() => document.activeElement && document.activeElement.blur());
          await pagina.keyboard.press('Escape');
          r = await lerC(pagina);
          confere(!r.ativo && r.linhas === 0, 'Esc sai da ferramenta e tira a linha');
        }
        confere(erros.length === 0, `${nomeA}: sem erros no console`, erros.join(' | '));
        await contexto.close();
      }
    }

    if (rodar('texto na peça')) {
      const livreT = async (pg) => { await pg.waitForTimeout(150); await pg.waitForFunction(() => !window.__fatiador.estado.ocupado, null, { timeout: 120000 }); };
      const { bandeira } = await import('../modelos-marchetaria.mjs');
      const arquivo = await gravarModeloDeTeste(bandeira(), 'bandeira-texto.3mf');
      const lerT = (pg) => pg.evaluate(() => {
        const f = window.__fatiador, m = f.estado.malha, x = f.estado.colocar, h = f.estado.historico, b = document.querySelector('#colocar-fim [data-colocar-fazer]');
        return {
          ativo: x.ativo, situacao: x.situacao, aviso: x.aviso, linhas: f.visualizador.segmentosNaTela(), ferramenta: document.querySelector('#conteudo-corte').dataset.f || '', pode: !!b && !b.disabled,
          partes: m.objetos.map((o) => o.partes.map((p) => p.extrusora)), tri: m.indices.length / 3, passos: h.passos.slice(0, h.posicao).map((p) => p.rotulo), altura: x.opcoes.texto.altura,
        };
      });
      for (const [nomeA, aparelho] of [['PC', APARELHOS.pc4gb], ['S23', APARELHOS.s23]]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho);
        const tocar = (sel) => (nomeA === 'S23' ? pagina.tap(sel) : pagina.click(sel));
        await abrirModelo(pagina, arquivo);
        const antes = await lerT(pagina);
        await pagina.evaluate(() => window.__fatiador.visualizador.enquadrar('cima'));
        await pagina.waitForTimeout(900);
        await tocar('[data-aba="encaixar"]');
        await tocar('#fita [data-ferramenta="texto"]');
        let r = await lerT(pagina);
        confere(r.ativo && r.ferramenta === 'texto', `${nomeA}: Encaixar › Texto liga a ferramenta`, JSON.stringify(r));
        const p = await pagina.evaluate(() => { const v = window.__fatiador.visualizador, c = v.pontoParaTela([128, 137, 5]); return { x: c[0], y: c[1], m: window.__fatiador.estado.caixa }; });
        if (nomeA === 'S23') await pagina.touchscreen.tap(p.x, p.y); else await pagina.mouse.click(p.x, p.y);
        await pagina.waitForTimeout(700);
        const lugar = await pagina.evaluate(() => window.__fatiador.estado.colocar.ponto);
        confere(!!lugar, `${nomeA}: o toque na peça escolhe o lugar`, JSON.stringify([p, lugar]));
        confere(await pagina.locator('[data-colocar="texto"]').isVisible(), `${nomeA}: o campo do texto está à vista`);
        await pagina.fill('[data-colocar="texto"]', 'Lia');
        await pagina.waitForFunction(() => window.__fatiador.estado.colocar.situacao === 'pronto', null, { timeout: 20000 }).catch(() => {});
        r = await lerT(pagina);
        confere(r.situacao === 'pronto' && r.linhas > 60 && r.pode, `${nomeA}: as letras aparecem desenhadas na peça enquanto escreve`, JSON.stringify(r));
        const alvos = await pagina.evaluate(() => [...document.querySelectorAll('#conteudo-corte button, #conteudo-corte select, #conteudo-corte input')].filter((b) => b.offsetParent).map((b) => Math.round(b.getBoundingClientRect().height)));
        if (nomeA === 'S23') confere(alvos.length >= 10 && alvos.every((h) => h >= 44), `S23: controles com 44 px ou mais (${alvos.join(', ')})`);
        await pagina.screenshot({ path: join(RESULTADOS, `texto-previa-${nomeA.toLowerCase()}.png`) });
        await tocar('#colocar-fim [data-colocar-fazer]');
        await livreT(pagina);
        r = await lerT(pagina);
        confere(r.partes[0].length === 2 && r.partes[0][1] !== r.partes[0][0] && !r.ativo && r.linhas === 0, `${nomeA}: o texto entrou como parte nova, noutro filamento (${JSON.stringify(r.partes)})`, JSON.stringify(r));
        confere(r.passos[r.passos.length - 1] === 'Texto "Lia" em Bandeira', `${nomeA}: um passo no histórico: "${r.passos[r.passos.length - 1]}"`);
        await pagina.waitForTimeout(500);
        await pagina.screenshot({ path: join(RESULTADOS, `texto-pronto-${nomeA.toLowerCase()}.png`) });
        // o lápis do histórico muda o texto
        await pagina.evaluate(() => { const f = window.__fatiador; f.colocar.editar(f.estado.historico.posicao - 1); });
        await pagina.waitForFunction(() => window.__fatiador.estado.colocar.situacao === 'pronto', null, { timeout: 20000 }).catch(() => {});
        await pagina.evaluate(() => window.__fatiador.colocar.mudar({ texto: 'Bia', jeito: 'gravado' }));
        await tocar('#colocar-fim [data-colocar-fazer]');
        await livreT(pagina);
        r = await lerT(pagina);
        confere(r.partes[0].length === 1 && r.passos.length === antes.passos.length + 1 && /Texto "Bia" gravado/.test(r.passos[r.passos.length - 1]), `${nomeA}: o lápis troca o texto no mesmo passo (agora gravado)`, JSON.stringify(r));
        if (nomeA === 'PC') {
          await pagina.keyboard.press('Control+z');
          await livreT(pagina);
          r = await lerT(pagina);
          confere(r.tri === antes.tri, 'Ctrl+Z volta a peça como era');
          await pagina.evaluate((l) => { const f = window.__fatiador; f.colocar.abrir('texto'); const c = f.estado.caixa; return c && l; }, lugar);
          await pagina.mouse.click(p.x, p.y);
          await pagina.waitForFunction(() => !!window.__fatiador.estado.colocar.ponto, null, { timeout: 5000 }).catch(() => {});
          await pagina.evaluate(() => window.__fatiador.colocar.mudar({ texto: 'Fortaleza Ceará', altura: 14, jeito: 'saltado' }));
          r = await lerT(pagina);
          confere(r.situacao === 'nao-cabe' && !r.pode && /fora desta face/.test(r.aviso), 'texto maior que a face: avisa e não deixa pôr', JSON.stringify(r));
          await pagina.click('[data-colocar-caber]');
          await pagina.waitForTimeout(300);
          r = await lerT(pagina);
          confere(r.situacao === 'pronto' && r.altura < 14, `"Diminuir até caber" achou ${r.altura} mm`, JSON.stringify(r));
          await pagina.locator('#area-3d canvas').first().focus().catch(() => {});
          await pagina.evaluate(() => document.activeElement && document.activeElement.blur());
          await pagina.keyboard.press('Escape');
          r = await lerT(pagina);
          confere(!r.ativo && r.linhas === 0, 'Esc sai da ferramenta e tira o desenho');
        }
        confere(erros.length === 0, `${nomeA}: sem erros no console`, erros.join(' | '));
        await contexto.close();
      }
    }

    if (rodar('argola e furo')) {
      const { esferaFechada, pintada } = await import('../modelos-recorte.mjs');
      const arquivo = await gravarModeloDeTeste(pintada(esferaFechada(20), (x, y, z) => (z > 25 ? 2 : 0)), 'bola-argola.3mf');
      const livreA = async (pg) => { await pg.waitForTimeout(150); await pg.waitForFunction(() => !window.__fatiador.estado.ocupado, null, { timeout: 60000 }); };
      const lerA = (pg) => pg.evaluate(() => { const f = window.__fatiador, m = f.estado.malha, x = f.estado.colocar, h = f.estado.historico; return { ativo: x.ativo, situacao: x.situacao, aviso: x.aviso, linhas: f.visualizador.segmentosNaTela(), partes: m.objetos[0].partes.map((p) => p.nome), passo: h.passos.slice(0, h.posicao).map((p) => p.rotulo).pop() }; });
      for (const [nomeA, aparelho] of [['PC', APARELHOS.pc4gb], ['S23', APARELHOS.s23]]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho);
        const tocar = (sel) => (nomeA === 'S23' ? pagina.tap(sel) : pagina.click(sel));
        await abrirModelo(pagina, arquivo);
        await tocar('[data-aba="encaixar"]');
        await tocar('#fita [data-ferramenta="argola"]');
        const alto = await pagina.evaluate(() => { const f = window.__fatiador, c = f.estado.caixa, v = f.visualizador.pontoParaTela([(c.min[0] + c.max[0]) / 2, (c.min[1] + c.max[1]) / 2 - 3, c.max[2] - 0.3]); return v; });
        if (nomeA === 'S23') await pagina.touchscreen.tap(alto[0], alto[1]); else await pagina.mouse.click(alto[0], alto[1]);
        await pagina.waitForFunction(() => window.__fatiador.estado.colocar.situacao === 'pronto', null, { timeout: 8000 }).catch(() => {});
        let r = await lerA(pagina);
        confere(r.situacao === 'pronto' && r.linhas > 80, `${nomeA}: o toque mostra a argola desenhada`, JSON.stringify(r));
        await pagina.screenshot({ path: join(RESULTADOS, `argola-previa-${nomeA.toLowerCase()}.png`) });
        // no celular, a barrinha basta: não precisa abrir as opções
        await tocar(nomeA === 'S23' ? '#barra-corte [data-colocar-fazer]' : '#colocar-fim [data-colocar-fazer]');
        await livreA(pagina);
        r = await lerA(pagina);
        confere(r.partes[1] === 'Argola' && !r.ativo && /^Argola em/.test(r.passo), `${nomeA}: a argola entrou na peça ("${r.passo}")`, JSON.stringify(r));
        await pagina.waitForTimeout(400);
        await pagina.screenshot({ path: join(RESULTADOS, `argola-pronta-${nomeA.toLowerCase()}.png`) });
        // o lápis troca por furo
        await pagina.evaluate(() => { const f = window.__fatiador; f.colocar.editar(f.estado.historico.posicao - 1); });
        await pagina.evaluate(() => window.__fatiador.colocar.mudar({ jeito: 'furo' }));
        await tocar('#colocar-fim [data-colocar-fazer]');
        await livreA(pagina);
        r = await lerA(pagina);
        confere(r.partes.length === 1 && /^Furo de 4 mm/.test(r.passo), `${nomeA}: o lápis troca a argola por um furo ("${r.passo}")`, JSON.stringify(r));
        confere(erros.length === 0, `${nomeA}: sem erros no console`, erros.join(' | '));
        await contexto.close();
      }
    }

    if (rodar('carimbo')) {
      const { bandeira } = await import('../modelos-marchetaria.mjs');
      const arquivo = await gravarModeloDeTeste(bandeira(), 'bandeira-carimbo.3mf');
      const livreC = async (pg) => { await pg.waitForTimeout(150); await pg.waitForFunction(() => !window.__fatiador.estado.ocupado, null, { timeout: 60000 }); };
      const pronto = (pg) => pg.waitForFunction(() => window.__fatiador.estado.colocar.situacao === 'pronto', null, { timeout: 10000 }).catch(() => {});
      const lerC = (pg) => pg.evaluate(() => { const f = window.__fatiador, x = f.estado.colocar, h = f.estado.historico; return { ativo: x.ativo, situacao: x.situacao, aviso: x.aviso, altura: x.lugar && x.lugar.altura, linhas: f.visualizador.segmentosNaTela(), partes: f.estado.malha.objetos[0].partes.length, passos: h.passos.slice(0, h.posicao).map((p) => p.rotulo), camZ: f.visualizador.camera.position.z }; });
      for (const [nomeC, aparelho] of [['PC', APARELHOS.pc4gb], ['S23', APARELHOS.s23]]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho);
        const tocar = (sel) => (nomeC === 'S23' ? pagina.tap(sel) : pagina.click(sel));
        await abrirModelo(pagina, arquivo);
        await tocar('[data-aba="encaixar"]');
        await tocar('#fita [data-ferramenta="carimbo"]');
        await pronto(pagina);
        await pagina.waitForTimeout(600);
        let r = await lerC(pagina);
        confere(r.situacao === 'pronto' && r.altura === 6 && r.linhas > 50 && r.camZ < 0, `${nomeC}: achou o lugar sozinho e mostra por baixo`, JSON.stringify(r));
        confere(await pagina.$$eval('.barra-selecao', (l) => l.filter((e) => e.offsetParent).length) <= 1, `${nomeC}: só uma barrinha sobre a peça`);
        await pagina.screenshot({ path: join(RESULTADOS, `carimbo-previa-${nomeC.toLowerCase()}.png`) });
        if (nomeC === 'S23') { await tocar('#barra-corte [data-colocar-opcoes]'); await pagina.waitForTimeout(400); }
        await pagina.fill('[data-colocar="contato"]', '(85) 90000-0000');
        await pagina.waitForTimeout(500);
        await pronto(pagina);
        r = await lerC(pagina);
        confere(r.situacao === 'pronto' && /mm/.test(r.aviso), `${nomeC}: com a 2ª linha ainda cabe (${r.aviso})`, JSON.stringify(r));
        const altos = await pagina.$$eval('#conteudo-corte button:not([hidden]), #conteudo-corte input, #conteudo-corte select', (l) => l.filter((e) => e.offsetParent).map((e) => Math.round(e.getBoundingClientRect().height)));
        if (nomeC === 'S23') confere(altos.length > 5 && altos.every((h) => h >= 44), `${nomeC}: controles com 44 px ou mais`, altos.join(', '));
        await tocar('#colocar-fim [data-colocar-fazer]');
        await livreC(pagina);
        r = await lerC(pagina);
        confere(!r.ativo && r.linhas > 50 && r.partes === 1 && /^Carimbo "L.Y.K.E 3D · \(85\)/.test(r.passos.at(-1)), `${nomeC}: carimbou ("${r.passos.at(-1)}")`, JSON.stringify(r));
        await pagina.waitForTimeout(400);
        await pagina.screenshot({ path: join(RESULTADOS, `carimbo-pronto-${nomeC.toLowerCase()}.png`) });
        // o lápis muda o nome no mesmo passo, no mesmo lugar
        const passosC = r.passos.length;
        await pagina.evaluate(() => { const f = window.__fatiador; f.colocar.editar(f.estado.historico.posicao - 1); });
        await pronto(pagina);
        await pagina.evaluate(() => window.__fatiador.colocar.mudar({ nome: 'Lyke', contato: '' }));
        await pagina.evaluate(() => window.__fatiador.colocar.aplicar());
        await livreC(pagina);
        r = await lerC(pagina);
        confere(r.passos.length === passosC && /^Carimbo "Lyke"/.test(r.passos.at(-1)), `${nomeC}: o lápis troca o nome no mesmo passo`, JSON.stringify(r));
        // o que foi escrito fica guardado
        await pagina.reload();
        await pagina.waitForFunction(() => window.__fatiador && window.__fatiador.estado.perfil, null, { timeout: 20000 });
        confere(await pagina.evaluate(() => window.__fatiador.estado.colocar.opcoes.carimbo.contato) === '(85) 90000-0000', `${nomeC}: o carimbo fica guardado para a próxima peça`);
        confere(erros.length === 0, `${nomeC}: sem erros no console`, erros.join(' | '));
        await contexto.close();
      }
    }

    if (rodar('faixas maciças')) {
      const livreM = async (pg) => { await pg.waitForTimeout(150); await pg.waitForFunction(() => !window.__fatiador.estado.ocupado, null, { timeout: 120000 }); };
      const { cilindro, pintada } = await import('../modelos-recorte.mjs');
      // camisa de mentira: duas marcas em relevo que sobem e descem, a listra entre elas e um escudo
      const marca = (k, a) => (k ? 26 : 12) + 2.5 * Math.cos(2 * a);
      const geoM = cilindro(15, 40, 200, 150);
      for (let v = 0; v < geoM.posicoes.length / 3; v++) {
        const P = geoM.posicoes, r = Math.hypot(P[v * 3], P[v * 3 + 1]), a = Math.atan2(P[v * 3 + 1], P[v * 3]);
        if (r < 1) continue;
        const d = Math.min(...[0, 1].map((k) => Math.abs(P[v * 3 + 2] - marca(k, a))));
        if (d < 0.4) for (const e of [0, 1]) P[v * 3 + e] *= (r - 0.6 * (1 - d / 0.4)) / r;
      }
      const camisa = await gravarModeloDeTeste(pintada(geoM, (x, y, z) => {
        const a = Math.atan2(y, x);
        if (y < -11 && Math.abs(x) < 4 && z > 15 && z < 21) return 3;
        return z > marca(0, a) + 0.3 && z < marca(1, a) + 0.3 ? 2 : 0;
      }), 'camisa_listrada.3mf');
      const lerM = (pg) => pg.evaluate(() => {
        const f = window.__fatiador, m = f.estado.malha, x = f.estado.faixas, h = f.estado.historico;
        return {
          ativo: x.ativo, macicas: x.macicas, planos: f.visualizador.planosNaTela(), linhas: f.visualizador.segmentosNaTela(),
          faixas: [...document.querySelectorAll('#conteudo-corte .macicas li')].map((l) => l.textContent.trim()),
          texto: (document.querySelector('#conteudo-corte') || {}).textContent || '',
          objetos: m.objetos.map((o) => ({ nome: o.nome, partes: o.partes.map((p) => `${p.nome}:${p.extrusora}`) })),
          passos: h.passos.slice(0, h.posicao).map((p) => p.rotulo),
          avisos: [...document.querySelectorAll('.aviso, .toast, #avisos > *')].map((e) => e.textContent).join(' | '),
        };
      });
      for (const [nomeA, aparelho] of [['PC', APARELHOS.pc4gb], ['S23', APARELHOS.s23]]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho);
        const tocar = (sel) => (nomeA === 'S23' ? pagina.tap(sel) : pagina.click(sel));
        await abrirModelo(pagina, camisa);
        await pagina.evaluate(() => window.__fatiador.faixas.abrir());
        await livreM(pagina);
        await pagina.waitForTimeout(700);
        let r = await lerM(pagina);
        confere(r.ativo && !r.macicas && r.linhas === 0, `${nomeA}: painel das faixas aberto, ainda sem a prévia das maciças`);
        await tocar('#conteudo-corte [data-faixas-macicas]');
        await pagina.waitForTimeout(400);
        r = await lerM(pagina);
        confere(r.macicas && r.faixas.length === 3 && r.linhas > 100 && r.planos === 0, `${nomeA}: prévia com 3 faixas e as trocas desenhadas nas marcas (${r.linhas} tracinhos)`, JSON.stringify(r.faixas));
        const alvos = await pagina.evaluate(() => [...document.querySelectorAll('#conteudo-corte button, #conteudo-corte select')].filter((b) => b.offsetParent).map((b) => Math.round(b.getBoundingClientRect().height)));
        if (nomeA === 'S23') confere(alvos.every((h) => h >= 44), `S23: botões com 44 px ou mais (${alvos.join(', ')})`);
        await pagina.screenshot({ path: join(RESULTADOS, `macicas-previa-${nomeA.toLowerCase()}.png`) });
        if (nomeA === 'PC') {
          await pagina.selectOption('#faixas-retas', '1');
          await pagina.waitForTimeout(200);
          r = await lerM(pagina);
          confere(r.planos === 2 && r.linhas === 0 && /cada camada tem uma cor só/.test(r.texto), 'PC: "Reta, deitada" mostra 2 planos');
          await pagina.selectOption('#faixas-retas', '');
          await tocar('#conteudo-corte [data-faixas-macicas-voltar]');
          r = await lerM(pagina);
          confere(!r.macicas && r.linhas === 0 && /Fatiar nas faixas/.test(r.texto), 'PC: Voltar mostra as bordas de novo');
          await tocar('#conteudo-corte [data-faixas-macicas]');
          await pagina.waitForTimeout(200);
        }
        await tocar('#conteudo-corte [data-faixas-macicas-fazer]');
        await livreM(pagina);
        r = await lerM(pagina);
        confere(r.objetos.length === 1 && r.objetos[0].partes.join() === 'Faixa 1:1,Faixa 2:2,Faixa 3:1', `${nomeA}: uma peça com 3 partes (${r.objetos[0].partes.join(', ')})`);
        confere(/Faixas maciças/.test(r.passos[r.passos.length - 1] || '') && !r.ativo, `${nomeA}: um passo no histórico: "${r.passos[r.passos.length - 1]}"`);
        await pagina.waitForTimeout(600);
        await pagina.screenshot({ path: join(RESULTADOS, `macicas-pronta-${nomeA.toLowerCase()}.png`) });
        if (nomeA === 'PC') {
          const b = await exportar(pagina, () => pagina.evaluate(() => { window.__fatiador.exportar3mf(); }));
          const v = b && b.buffer ? await ler3mf(b.buffer, JSZip) : { objetos: [] };
          confere(v.objetos.length === 1 && v.objetos[0].partes.map((q) => q.extrusora).join() === '1,2,1', '3MF de ida e volta: uma peça, partes nos filamentos 1, 2 e 1');
          confere(v.pinturaCor && v.pinturaCor.inicio[v.pinturaCor.inicio.length - 1] > 0, '3MF de ida e volta: o escudo continua pintado');
          await pagina.keyboard.press('Control+z');
          await livreM(pagina);
          r = await lerM(pagina);
          confere(r.objetos[0].partes.length === 1, 'Ctrl+Z volta a peça de antes');
        }
        confere(erros.length === 0, `${nomeA}: sem erros no console`, erros.join(' | '));
        await contexto.close();
      }
    }

    // ---------------- dividir boneco: achar as partes (etapa 7.1a) ----------------
    console.log('\n[boneco]');
    if (rodar('boneco')) {
      const { bonecoSimples } = await import('../modelos-boneco.mjs');
      const livreB = async (pg) => { await pg.waitForTimeout(150); await pg.waitForFunction(() => !window.__fatiador.estado.ocupado, null, { timeout: 120000 }); };
      const estadoB = (pg) => pg.evaluate(() => {
        const f = window.__fatiador, s = f.estado.boneco;
        return {
          ativo: s.ativo, emPecas: s.emPecas, marcando: s.marcando, ver: s.ver,
          ligadas: s.cortes.filter((c) => c.ligado).map((c) => c.nome).sort(), partes: s.rep ? s.rep.partes.length : 0,
          cortes: s.cortes.map((c) => ({ id: c.id, nome: c.nome, tipo: c.tipo, origem: c.origem, normal: c.normal, solta: s.rep.cortes.get(c.id).solta, pintura: !!c.pintura, manual: !!c.manual })),
          itens: document.querySelectorAll('#conteudo-corte [data-boneco-item]').length,
          nomesNaTela: f.visualizador.contarDivisao(), planos: f.visualizador.planosNaTela(),
          passos: f.estado.historico.passos.slice(0, f.estado.historico.posicao).filter((p) => p.tipo !== 'selecao').length,
          nTri: f.estado.malha.indices.length / 3, objetos: f.estado.malha.objetos.length,
          avisos: [...document.querySelectorAll('#conteudo-corte .aviso-corte')].map((x) => x.textContent),
        };
      });
      const simples = await gravarModeloDeTeste(bonecoSimples(), 'boneco_simples.3mf');
      const colado = await gravarModeloDeTeste(bonecoSimples({ bracos: 'colados' }), 'boneco_colado.3mf');
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await abrirModelo(pagina, simples);
      const c3 = await pagina.locator('#area-3d').boundingBox();
      await pagina.mouse.click(c3.x + c3.width / 2, c3.y + c3.height / 2, { button: 'right' });
      await pagina.getByRole('menuitem', { name: 'Dividir boneco' }).click();
      await livreB(pagina);
      let r = await estadoB(pagina);
      const antesB = r;
      confere(r.ativo && r.ligadas.join() === 'Braço direito,Braço esquerdo,Cabeça,Perna direita,Perna esquerda', `botão direito → Dividir boneco: ${r.ligadas.join(', ')}`, JSON.stringify(r));
      confere(r.partes === 6 && r.nomesNaTela === 6 && r.planos === 5, `prévia: ${r.nomesNaTela} nomes e ${r.planos} cortes desenhados`);
      confere(r.passos === 0 && r.objetos === 1, 'só mostra: a peça não muda');
      await pagina.waitForTimeout(1500); // a rolagem é animada
      const topo = await pagina.evaluate(() => document.getElementById('sec-corte').getBoundingClientRect().top);
      confere(topo > -20 && topo < 200, `o painel rola até as partes (topo em ${Math.round(topo)} px)`);
      await pagina.screenshot({ path: join(RESULTADOS, 'boneco-pc.png') });
      // desligar e ligar uma parte
      const cab = r.cortes.find((c) => c.nome === 'Cabeça').id;
      await pagina.click(`[data-boneco-ligar="${cab}"]`);
      r = await estadoB(pagina);
      confere(r.partes === 5 && r.planos === 4, 'desmarcar a cabeça: ela fica com o tronco');
      await pagina.click(`[data-boneco-ligar="${cab}"]`);
      // ajustar: mover e inclinar, voltar, nome
      await pagina.click(`[data-boneco-ver="${cab}"]`);
      await pagina.click(`[data-boneco-ajuste="mover"][data-passo="1"]`);
      await pagina.click(`[data-boneco-ajuste="mover"][data-passo="1"]`);
      await pagina.click(`[data-boneco-ajuste="lado"][data-passo="5"]`);
      r = await estadoB(pagina);
      const z0 = antesB.cortes.find((c) => c.id === cab), z1 = r.cortes.find((c) => c.id === cab);
      confere(Math.abs(z1.origem[2] - z0.origem[2] - 2) < 0.05 && Math.abs(Math.abs(z1.normal[1]) - Math.sin(Math.PI / 36)) < 0.02, 'mover 2 mm e inclinar 5°');
      await pagina.screenshot({ path: join(RESULTADOS, 'boneco-ajuste-pc.png') });
      await pagina.click('[data-boneco-voltar]');
      r = await estadoB(pagina);
      confere(Math.abs(r.cortes.find((c) => c.id === cab).origem[2] - z0.origem[2]) < 1e-6, 'voltar ao que o app achou');
      await pagina.fill('[data-boneco-nome]', 'Cabeção');
      await pagina.keyboard.press('Enter');
      await pagina.waitForTimeout(100);
      confere((await pagina.textContent(`[data-boneco-item="${cab}"] .auto-nome`)) === 'Cabeção', 'renomear a parte');
      // quadril: liga e desliga as pernas
      const quadril = r.cortes.find((c) => c.tipo === 'quadril').id;
      await pagina.click(`[data-boneco-ligar="${quadril}"]`);
      r = await estadoB(pagina);
      confere(!r.ligadas.some((n) => /Perna /.test(n)) && r.partes === 5, 'pernas juntas num corte só');
      await pagina.click(`[data-boneco-ligar="${quadril}"]`);
      for (const c of r.cortes.filter((x) => x.tipo === 'perna')) await pagina.click(`[data-boneco-ligar="${c.id}"]`);
      await pagina.click('[data-boneco-lados]');
      r = await estadoB(pagina);
      confere(r.cortes.find((c) => c.tipo === 'braco' && c.origem[0] > 128).nome === 'Braço direito', 'trocar esquerda e direita');
      // toque na peça escolhe a parte
      const pt = await pagina.evaluate(() => window.__fatiador.visualizador.pontoParaTela([128, 111, 101]));
      await pagina.click(`[data-boneco-ver="${cab}"]`);
      await pagina.mouse.click(pt.x ?? pt[0], pt.y ?? pt[1]);
      await pagina.waitForTimeout(500);
      r = await estadoB(pagina);
      confere(r.ver === cab, 'tocar na cabeça abre os ajustes dela', `ver ${r.ver}`);
      // marcar à mão: pinta metade de cima da cabeça e usa
      await pagina.click(`[data-boneco-marcar="${cab}"]`);
      r = await estadoB(pagina);
      confere(r.marcando === cab && r.nomesNaTela === 0, 'marcar à mão: a peça de verdade aparece para pintar');
      const marcar = (pg, zMin) => pg.evaluate((zm) => {
        const f = window.__fatiador, m = f.estado.malha, n = m.indices.length / 3, k = new Uint8Array(n);
        for (let t = 0; t < n; t++) if ((m.posicoes[m.indices[t * 3] * 3 + 2] + m.posicoes[m.indices[t * 3 + 1] * 3 + 2] + m.posicoes[m.indices[t * 3 + 2] * 3 + 2]) / 3 > zm) k[t] = 1;
        f.estado.sel.mascara = k;
      }, zMin);
      await marcar(pagina, 95);
      await pagina.evaluate(() => window.__fatiador.boneco.usarMarcacao());
      await livreB(pagina);
      r = await estadoB(pagina);
      const mao = r.cortes.find((c) => c.id === cab);
      confere(r.marcando === null && mao.solta && mao.manual && mao.origem[2] > 78 && mao.origem[2] < 97 && r.nomesNaTela === r.partes, `pintei a cabeça: o melhor corte reto que solta ela (z ${mao.origem[2].toFixed(1)})`, JSON.stringify(mao));
      confere(r.passos === 0 && r.nTri === antesB.nTri, 'a malha continua a mesma');
      // abrir o corte normal fecha o painel; fechar limpa a tela
      await pagina.click('[data-boneco-sair]');
      r = await estadoB(pagina);
      confere(!r.ativo && r.nomesNaTela === 0 && r.planos === 0 && await pagina.locator('[data-boneco-abrir]').count() === 1, 'fechar limpa a prévia e volta ao painel do Corte');
      // cancelar no meio: a malha volta e nada abre
      await pagina.evaluate(() => { window.__fatiador.boneco.abrir(); });
      await pagina.waitForFunction(() => !document.getElementById('progresso-cancelar').hidden, null, { timeout: 5000 });
      await pagina.evaluate(() => document.getElementById('progresso-cancelar').click());
      await livreB(pagina);
      r = await estadoB(pagina);
      confere(!r.ativo && r.nTri === antesB.nTri, 'Cancelar: para a procura e a peça continua aberta');
      // braços colados: aviso
      await abrirModelo(pagina, colado);
      await pagina.click('[data-boneco-abrir]');
      await livreB(pagina);
      r = await estadoB(pagina);
      confere(r.ligadas.length === 3 && r.avisos.some((x) => /braços/.test(x)), `braços colados: "${r.avisos[0]}"`);
      // o smile de verdade: pintura e 650 mil triângulos
      await abrirModelo(pagina, join(RAIZ, 'testes', 'modelos', 'boneco_smile_azul_branco.3mf'));
      await pagina.click('[data-boneco-abrir]');
      const t0 = Date.now();
      await livreB(pagina);
      r = await estadoB(pagina);
      confere(r.ligadas.join() === 'Braço direito,Braço esquerdo,Perna direita,Perna esquerda', `smile: ${r.ligadas.join(', ')} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
      const tempo = await pagina.evaluate(() => { const t = performance.now(); window.__fatiador.boneco.ajustar(window.__fatiador.estado.boneco.cortes[0].id, 'mover', 1); return performance.now() - t; });
      confere(tempo < 1500, `mover um corte refaz a prévia em ${Math.round(tempo)} ms`);
      await pagina.waitForTimeout(400);
      await pagina.screenshot({ path: join(RESULTADOS, 'boneco-smile-pc.png') });
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();

      const cel = await abrirApp(navegador, base, APARELHOS.s23);
      // boneco que já vem em peças: indica o Encaixar peças
      await abrirModelo(cel.pagina, join(RAIZ, 'testes', 'modelos', 'cartoon boy 3d model(1).3mf'));
      await cel.pagina.evaluate(() => window.__fatiador.boneco.abrir());
      await livreB(cel.pagina);
      r = await estadoB(cel.pagina);
      confere(r.emPecas === 9 && await cel.pagina.locator('#conteudo-corte [data-encontros-abrir]').count() === 1, 'S23: boneco em 9 peças indica o Encaixar peças', JSON.stringify(r.emPecas));
      await abrirModelo(cel.pagina, simples);
      await cel.pagina.evaluate(() => window.__fatiador.boneco.abrir());
      await livreB(cel.pagina);
      r = await estadoB(cel.pagina);
      confere(r.ligadas.length === 5, 'S23: acha as 5 partes');
      const idB = r.cortes.find((c) => c.tipo === 'braco').id;
      await cel.pagina.waitForTimeout(700);
      const naBarra = await cel.pagina.evaluate(() => ({ texto: document.getElementById('barra-corte').innerText, visivel: !document.getElementById('barra-corte').hidden, folha: !document.getElementById('app').classList.contains('fechado') }));
      confere(naBarra.visivel && !naBarra.folha && /6 partes/.test(naBarra.texto), 'S23: a peça à vista, com a barra das partes');
      // toca no braço na peça: a barra mostra os ajustes dele e a peça continua à vista
      const pb = await cel.pagina.evaluate((id) => { const f = window.__fatiador, s = f.estado.boneco; return f.visualizador.pontoParaTela(s.rep.partes.find((p) => p.corte === id).centro); }, idB);
      await cel.pagina.touchscreen.tap(pb.x ?? pb[0], pb.y ?? pb[1]);
      await cel.pagina.waitForTimeout(500);
      confere((await estadoB(cel.pagina)).ver === idB, 'S23: tocar no braço escolhe ele');
      const antesT = r.cortes.find((c) => c.id === idB).origem[0];
      await cel.pagina.tap('#barra-corte [data-boneco-ajuste="mover"][data-passo="1"]');
      const depoisT = (await estadoB(cel.pagina)).cortes.find((c) => c.id === idB).origem[0];
      confere(Math.abs(Math.abs(depoisT - antesT) - 1) < 0.2, 'S23: ＋ da barra move o corte 1 mm');
      const alvosBarra = await cel.pagina.evaluate(() => [...document.querySelectorAll('#barra-corte button')].map((b) => { const q = b.getBoundingClientRect(); return Math.round(Math.min(q.width, q.height)); }));
      confere(alvosBarra.length === 5 && alvosBarra.every((x) => x >= 44), `S23: barra com 44 px (${alvosBarra.join(', ')})`);
      await cel.pagina.screenshot({ path: join(RESULTADOS, 'boneco-peca-celular.png') });
      await cel.pagina.tap('#barra-corte [data-boneco-lista]');
      await cel.pagina.waitForTimeout(700);
      const alvosB = await cel.pagina.evaluate(() => [...document.querySelectorAll('#conteudo-corte button, #conteudo-corte .faixa-marca:has(input), #conteudo-corte input[type="text"]')].filter((b) => b.offsetParent).map((b) => { const q = b.getBoundingClientRect(); return Math.round(Math.min(q.width, q.height)); }));
      confere(alvosB.length > 15 && alvosB.every((x) => x >= 44), `S23: botões com 44 px ou mais (menor ${Math.min(...alvosB)})`);
      await cel.pagina.screenshot({ path: join(RESULTADOS, 'boneco-celular.png') });
      // pinta com o dedo de verdade e usa o ⊘ da barra
      await cel.pagina.tap(`[data-boneco-marcar="${idB}"]`);
      await cel.pagina.waitForTimeout(700);
      await marcar(cel.pagina, 95);
      await cel.pagina.evaluate(() => window.__fatiador.boneco.usarMarcacao());
      await livreB(cel.pagina);
      r = await estadoB(cel.pagina);
      confere(r.marcando === null && r.cortes.find((c) => c.id === idB).origem[2] > 90, 'S23: marcar à mão troca o corte daquela parte');
      confere(cel.erros.length === 0, 'sem erros no console', cel.erros.join(' | '));
      await cel.contexto.close();
    }

    // ---------------- dividir boneco: cortar com pinos (etapa 7.1b) ----------------
    console.log('\n[cortar boneco]');
    if (rodar('cortar-boneco')) {
      const { bonecoSimples } = await import('../modelos-boneco.mjs');
      const livreC = async (pg) => { await pg.waitForTimeout(150); await pg.waitForFunction(() => !window.__fatiador.estado.ocupado && !window.__fatiador.estado.auto.aplicando, null, { timeout: 240000 }); };
      const estadoC = (pg) => pg.evaluate(() => {
        const f = window.__fatiador, m = f.estado.malha, h = f.estado.historico;
        const fechado = (o) => {
          const l = new Map();
          for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) for (let k = 0; k < 3; k++) {
            const a = m.indices[t * 3 + k], b = m.indices[t * 3 + (k + 1) % 3], q = a < b ? a * 2 ** 26 + b : b * 2 ** 26 + a;
            l.set(q, (l.get(q) || 0) + (a < b ? 1 : -1));
          }
          return [...l.values()].every((n) => !n);
        };
        return {
          nomes: m.objetos.map((o) => o.nome), fechados: m.objetos.every(fechado), nTri: m.indices.length / 3, painel: f.estado.boneco.ativo,
          passos: h.passos.slice(0, h.posicao).filter((p) => p.tipo !== 'selecao').map((p) => p.rotulo),
          emendas: [...document.querySelectorAll('#caixa-montagem li[data-emenda]')].map((l) => [...l.querySelectorAll('.nome-da-parte')].map((x) => x.textContent).join(' + ')),
          placas: m.objetos.every((_, io) => m.placas.some((pl) => pl.objetos.includes(io))),
        };
      });
      const doBoneco = (r) => r.nomes.filter((n) => !/^(Pino|Biscoito)/.test(n)).length;
      const simples = await gravarModeloDeTeste(bonecoSimples(), 'boneco_simples.3mf');
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await abrirModelo(pagina, simples);
      const antes = await estadoC(pagina);
      await pagina.click('[data-boneco-abrir]');
      await livreC(pagina);
      // encaixe de uma parte, reserva e o botão
      const cab = await pagina.evaluate(() => window.__fatiador.estado.boneco.cortes.find((c) => c.nome === 'Cabeça').id);
      await pagina.click(`[data-boneco-ver="${cab}"]`);
      await pagina.selectOption(`[data-boneco-encaixe="${cab}"]`, 'nenhum');
      confere(/só cola/.test(await pagina.textContent(`[data-boneco-item="${cab}"] .auto-info`)), 'encaixe da cabeça: nenhum (só cola)');
      confere(await pagina.locator(`[data-boneco-encaixe="${cab}"] option[value="fio"]`).count() === 1, 'dá para escolher o pino de filamento');
      await pagina.selectOption(`[data-boneco-encaixe="${cab}"]`, 'auto');
      await pagina.click('[data-boneco-reserva="2"]');
      confere(await pagina.getAttribute('[data-boneco-reserva="2"]', 'aria-pressed') === 'true', 'pinos de reserva: 2');
      const textoBotao = await pagina.textContent('#conteudo-corte [data-boneco-dividir]');
      confere(/6 partes/.test(textoBotao), `botão "${textoBotao.trim()}"`);
      await pagina.locator('#conteudo-corte [data-boneco-dividir]').scrollIntoViewIfNeeded();
      await pagina.screenshot({ path: join(RESULTADOS, 'boneco-dividir-pc.png') });
      await pagina.click('#conteudo-corte [data-boneco-dividir]');
      await livreC(pagina);
      let r = await estadoC(pagina);
      const cortado = r;
      confere(doBoneco(r) === 6 && r.nomes.includes('Boneco · Braço esquerdo') && r.fechados && r.placas, `cortado: ${r.nomes.join(', ')}`, JSON.stringify(r));
      confere(r.nomes.filter((n) => /reserva/.test(n)).length === 2, '2 pinos de reserva');
      confere(r.passos.length === 1 && /6 partes \(boneco\), com encaixes/.test(r.passos[0]) && !r.painel, `um passo só: "${r.passos.join(' | ')}"`);
      confere(r.emendas.length === 5 && r.emendas.every((e) => /Tronco/.test(e)), `mapa: ${r.emendas.join('; ')}`);
      await pagina.click('[data-ver-montada]');
      await pagina.waitForTimeout(600);
      await pagina.locator('#caixa-montagem').scrollIntoViewIfNeeded();
      await pagina.screenshot({ path: join(RESULTADOS, 'boneco-montado-pc.png') });
      await pagina.click('[data-ver-montada]');
      const abas = await pagina.evaluate(() => [...document.querySelectorAll('[data-encaixe-plano]')].map((b) => b.textContent.trim()));
      confere(abas.length === 5 && abas.includes('Cabeça'), `painel de conectores com o nome das partes: ${abas.join(', ')}`);
      // desfazer, refazer e reabrir o projeto
      await pagina.keyboard.press('Control+z');
      await livreC(pagina);
      r = await estadoC(pagina);
      confere(r.nomes.length === 1 && r.nTri === antes.nTri, 'Ctrl+Z volta o boneco inteiro');
      await pagina.keyboard.press('Control+y');
      await livreC(pagina);
      r = await estadoC(pagina);
      confere(r.nomes.join() === cortado.nomes.join() && r.nTri === cortado.nTri, 'Ctrl+Y corta de novo, igual');
      // conector tirado à mão: o corte é refeito com a lista
      const semUm = await pagina.evaluate(async () => {
        const f = window.__fatiador, i = f.estado.historico.posicao - 1, p = f.estado.historico.passos[i];
        const { paraReceita } = await import('./js/oficina/nucleo/encaixes.js');
        const { editarPasso } = await import('./js/oficina/secoes/historico.js');
        const n = p.painel.conectores.length;
        const ok = await editarPasso(i, { conectores: p.painel.conectores.slice(1).map((c) => paraReceita(c)) });
        return { ok, n, depois: f.estado.historico.passos[i].painel.conectores.filter((c) => c.cabe).length };
      });
      await livreC(pagina);
      r = await estadoC(pagina);
      confere(semUm.ok && semUm.depois === semUm.n - 1 && doBoneco(r) === 6 && r.fechados, `tirar um pino refaz o corte (${semUm.n} → ${semUm.depois})`, JSON.stringify(semUm));
      // nada para cortar: aviso, a peça não muda
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      // guarda e abre de novo
      const guardado = r;
      await pagina.waitForTimeout(3500);
      await pagina.reload();
      await pagina.waitForFunction(() => window.__fatiador && !window.__fatiador.estado.ocupado, null, { timeout: 60000 });
      await pagina.waitForSelector('#dialogo-confirmar[open]', { timeout: 30000 });
      await pagina.click('#confirmar-sim');
      await pagina.waitForFunction(() => window.__fatiador.estado.malha, null, { timeout: 60000 }).catch(() => {});
      await livreC(pagina);
      r = await pagina.evaluate(() => !!window.__fatiador.estado.malha) ? await estadoC(pagina) : { nomes: [] };
      confere(r.nomes.join() === guardado.nomes.join() && r.nTri === guardado.nTri, 'projeto guardado abre igual', JSON.stringify(r.nomes));
      await contexto.close();

      // ✦ Dividir automático: cores, corpo e placas
      const a = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await abrirModelo(a.pagina, simples);
      await a.pagina.click('#conteudo-corte [data-auto-abrir]');
      await livreC(a.pagina);
      const corpo = await a.pagina.textContent('#conteudo-corte [data-auto-corpo]').catch(() => '');
      confere(/Tronco/.test(corpo) && /Braço esquerdo/.test(corpo), `automático acha o corpo: ${corpo.replace(/\s+/g, ' ').trim()}`);
      await a.pagina.screenshot({ path: join(RESULTADOS, 'automatico-corpo-pc.png') });
      // desligar e ligar o corpo nos ajustes
      await a.pagina.click('#conteudo-corte .auto-ajustes summary');
      const chave = a.pagina.locator('#conteudo-corte label.interruptor:has(#auto-corpo)');
      await chave.click();
      confere(await a.pagina.locator('[data-auto-corpo]').count() === 0 && await a.pagina.locator('[data-auto-aplicar][disabled]').count() === 1, 'corpo desligado: nada para fazer');
      await chave.click();
      confere(await a.pagina.locator('[data-auto-corpo]').count() === 1, 'ligado de novo: o corpo volta');
      // receita sem o corpo ao abrir: ligar procura na hora
      await a.pagina.selectOption('#auto-receita', 'Só cores');
      await a.pagina.click('#conteudo-corte [data-auto-sair]');
      await a.pagina.click('#conteudo-corte [data-auto-abrir]');
      await livreC(a.pagina);
      confere(await a.pagina.locator('[data-auto-corpo]').count() === 0, '"Só cores" não procura o corpo');
      await a.pagina.selectOption('#auto-receita', 'Boneco padrão');
      await livreC(a.pagina);
      confere(await a.pagina.locator('[data-auto-corpo]').count() === 1, 'trocar para "Boneco padrão" procura o corpo na hora');
      await a.pagina.click('#conteudo-corte [data-auto-aplicar]');
      await livreC(a.pagina);
      r = await estadoC(a.pagina);
      confere(doBoneco(r) === 6 && r.fechados && r.passos.some((p) => /boneco\), automático/.test(p)), `automático: ${r.passos.join(' · ')}`, JSON.stringify(r.nomes));
      confere(a.erros.length === 0, 'sem erros no console', a.erros.join(' | '));
      await a.contexto.close();

      const cel = await abrirApp(navegador, base, APARELHOS.s23);
      await abrirModelo(cel.pagina, simples);
      await cel.pagina.evaluate(() => window.__fatiador.boneco.abrir());
      await livreC(cel.pagina);
      await cel.pagina.waitForTimeout(700);
      const alvos = await cel.pagina.evaluate(() => [...document.querySelectorAll('#barra-corte button')].map((b) => { const q = b.getBoundingClientRect(); return [Math.round(Math.min(q.width, q.height)), q.left >= 0 && q.right <= innerWidth]; }));
      confere(alvos.length === 2 && alvos.every(([t, dentro]) => t >= 44 && dentro), `S23: "✂ Dividir" na barra, com 44 px (${alvos.map((x) => x[0]).join(', ')})`);
      await cel.pagina.tap('#barra-corte [data-boneco-lista]');
      await cel.pagina.waitForTimeout(700);
      await cel.pagina.tap('#conteudo-corte [data-boneco-ver]');
      const alvosP = await cel.pagina.evaluate(() => [...document.querySelectorAll('#conteudo-corte button, #conteudo-corte select, #conteudo-corte label.interruptor')].filter((b) => b.offsetParent).map((b) => { const q = b.getBoundingClientRect(); return [Math.round(Math.min(q.width, q.height)), (b.textContent || '').trim().slice(0, 20)]; }));
      confere(alvosP.every(([t]) => t >= 44), `S23: painel com 44 px (menor ${Math.min(...alvosP.map((x) => x[0]))})`, JSON.stringify(alvosP.filter(([t]) => t < 44)));
      await cel.pagina.locator('#conteudo-corte [data-boneco-dividir]').scrollIntoViewIfNeeded();
      await cel.pagina.screenshot({ path: join(RESULTADOS, 'boneco-dividir-celular.png') });
      await cel.pagina.tap('#conteudo-corte [data-boneco-dividir]');
      await livreC(cel.pagina);
      r = await estadoC(cel.pagina);
      confere(doBoneco(r) === 6 && r.fechados && r.nomes.some((n) => /reserva/.test(n)), `S23: cortado em ${doBoneco(r)} partes, com pino de reserva`);
      const baixado = await exportar(cel.pagina, () => cel.pagina.evaluate(() => { window.__fatiador.exportar3mf(); }));
      const volta = baixado && baixado.buffer ? await ler3mf(baixado.buffer, JSZip) : { objetos: [] };
      confere(volta.objetos.map((o) => o.nome).sort().join() === [...r.nomes].sort().join(), `S23: 3MF com uma peça por parte (${volta.objetos.length})`);
      confere(cel.erros.length === 0, 'sem erros no console', cel.erros.join(' | '));
      await cel.contexto.close();

      // o smile de verdade no "PC de 4 GB"
      const s = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await abrirModelo(s.pagina, join(RAIZ, 'testes', 'modelos', 'boneco_smile_azul_branco.3mf'));
      await s.pagina.click('[data-boneco-abrir]');
      await livreC(s.pagina);
      const t0 = Date.now();
      await s.pagina.click('#conteudo-corte [data-boneco-dividir]');
      await livreC(s.pagina);
      r = await estadoC(s.pagina);
      confere(doBoneco(r) === 5 && r.fechados, `smile: ${doBoneco(r)} partes em ${((Date.now() - t0) / 1000).toFixed(0)} s`, JSON.stringify(r.nomes));
      const avisoFio = await s.pagina.textContent('#avisos');
      confere(r.nomes.some((n) => /^Pino em D/.test(n)) && !r.nomes.some((n) => /filamento/i.test(n)) && /Pino de filamento em: Braço esquerdo \(1 pedaço de 6 mm\)/.test(avisoFio), 'smile: pinos em D, e o braço fino com um pedaço de filamento, avisado', avisoFio.slice(0, 400));
      await s.pagina.screenshot({ path: join(RESULTADOS, 'boneco-smile-cortado-pc.png') });
      confere(s.erros.length === 0, 'sem erros no console', s.erros.join(' | '));
      await s.contexto.close();
    }

    // ---------------- dividir automático num boneco pintado: as cores e depois o corpo (etapa 7.1b) ----------------
    console.log('\n[cores e corpo]');
    if (rodar('cores e corpo (boneco)')) {
      const { bonecoDeOlhos } = await import('../modelos-boneco.mjs');
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      const livre = async () => { await pagina.waitForTimeout(150); await pagina.waitForFunction(() => !window.__fatiador.estado.ocupado && !window.__fatiador.estado.auto.aplicando, null, { timeout: 400000 }); };
      await abrirModelo(pagina, await gravarModeloDeTeste(bonecoDeOlhos(), 'boneco_de_olhos.3mf'));
      await pagina.click('#conteudo-corte [data-auto-abrir]');
      await livre();
      const previa = await pagina.evaluate(() => ({ acoes: window.__fatiador.estado.auto.acoes, corpo: window.__fatiador.estado.auto.corpo && window.__fatiador.estado.auto.corpo.partes }));
      confere(previa.acoes.join() === 'incrustar,incrustar' && previa.corpo && previa.corpo.length === 5, `boneco pintado no automático: ${previa.acoes.length} cores (${[...new Set(previa.acoes)].join(', ')}) e o corpo em ${previa.corpo ? previa.corpo.length + 1 : 0} partes`);
      await pagina.click('#conteudo-corte [data-auto-aplicar]');
      await livre();
      const r = await pagina.evaluate(() => {
        const f = window.__fatiador, h = f.estado.historico;
        return { nomes: f.estado.malha.objetos.map((o) => o.nome), olhos: f.estado.malha.objetos.filter((o) => o.nome.endsWith('Cabeça')).flatMap((o) => o.partes.map((p) => p.extrusora || o.extrusora)), passos: h.passos.slice(0, h.posicao).filter((p) => p.tipo !== 'selecao').map((p) => p.rotulo), avisos: [...document.querySelectorAll('.aviso, .toast')].map((x) => x.textContent.trim()).slice(0, 8) };
      });
      confere(['Tronco', 'Cabeça', 'Perna esquerda', 'Perna direita', 'Braço esquerdo', 'Braço direito'].every((p) => r.nomes.some((n) => n.endsWith(`· ${p}`))), `cores e corpo: ${r.passos.join(' · ')}`, JSON.stringify(r));
      confere(r.passos.length === 3 && r.olhos.filter((x) => x === 2).length >= 1, `os olhos continuam na cabeça, no filamento deles (${r.olhos.join(', ')})`);
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();
    }

    // ---------------- encaixar peças: a lista de encontros e o encaixe (2.10a e 2.10b) ----------------
    console.log('\n[encaixar peças]');
    if (rodar('encaixar')) {
      const livre = async (pg) => { await pg.waitForTimeout(100); await pg.waitForFunction(() => !window.__fatiador.estado.ocupado, null, { timeout: 120000 }); };
      const ler = (pg) => pg.evaluate(() => {
        const f = window.__fatiador, x = f.estado.encontros;
        return {
          ativo: x.ativo, ver: x.ver, soma: f.estado.malha.posicoes.reduce((s, v) => s + v, 0),
          itens: [...document.querySelectorAll('#conteudo-corte .encontro-item')].map((e) => [...e.querySelectorAll('.encontro-nome')].map((q) => q.textContent.trim()).join(' ')),
          texto: document.getElementById('conteudo-corte').textContent,
          passos: f.estado.historico.posicao,
        };
      });
      const { caixa, cano: braco, modelo } = await import('../modelos-encontros.mjs');
      const aberto = caixa([0, 0, 0], [30, 30, 20]);
      aberto.indices = aberto.indices.slice(6);
      const comAbertura = await gravarModeloDeTeste(modelo([['Corpo', aberto], ['Braço', braco([15, 15], 4, 10, 40)]]), 'encaixar_aberto.3mf');
      const boneco = await gravarModeloDeTeste(modelo([
        ['Corpo', caixa([0, 0, 0], [30, 30, 20])], ['Braço', braco([5, 15], 4, 10, 40)], ['Folha', caixa([12, 12, 24], [18, 18, 27])],
      ]), 'encaixar_boneco.3mf');
      for (const [ap, nome] of [[APARELHOS.pc4gb, 'pc'], [APARELHOS.s23, 'celular']]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, ap);
        const tocar = (sel) => (nome === 'pc' ? pagina.click(sel) : pagina.tap(sel));
        await abrirModelo(pagina, boneco);
        confere(await pagina.locator('#conteudo-corte [data-encontros-abrir]').count() === 1, `${nome}: o Corte tem o botão "Encaixar peças"`);
        if (nome === 'pc') await pagina.click('#conteudo-corte [data-encontros-abrir]');
        else await pagina.evaluate(() => window.__fatiador.encontros.abrir());
        await livre(pagina);
        let r = await ler(pagina);
        const soma = r.soma;
        confere(r.ativo && r.itens.length === 1 && r.itens[0] === 'Braço em Corpo', `${nome}: um encontro, "${r.itens.join()}"`);
        confere(/Folha/.test(r.texto) && /cairia solta/.test(r.texto), `${nome}: avisa da peça que não encosta em nada`);
        confere(/parede fina/.test(r.texto), `${nome}: avisa da parede fina`);
        await pagina.waitForTimeout(700);
        await tocar('#conteudo-corte [data-encontro-ver="0"]');
        r = await ler(pagina);
        confere(r.ver === 0 && await pagina.locator('#conteudo-corte .encontro-item.vendo').count() === 1, `${nome}: tocar mostra as duas peças`);
        await pagina.waitForTimeout(700);
        await pagina.screenshot({ path: join(RESULTADOS, `encaixar-${nome}.png`) });
        if (nome === 'celular') {
          confere(!(await pagina.evaluate(() => !document.getElementById('app').classList.contains('fechado'))), 'S23: a folha fecha para mostrar as peças');
          await abrirAjustes(pagina);
          await pagina.waitForTimeout(700);
        }
        await tocar('#conteudo-corte [data-encontro-trocar="0"]');
        r = await ler(pagina);
        confere(r.itens[0] === 'Corpo em Braço', `${nome}: trocar quem entra: "${r.itens[0]}"`);
        if (nome === 'celular') {
          const alvos = await pagina.evaluate(() => [...document.querySelectorAll('#conteudo-corte button')].filter((b) => b.offsetParent).map((b) => { const q = b.getBoundingClientRect(); return Math.min(q.width, q.height); }));
          confere(alvos.length >= 3 && alvos.every((t) => t >= 44), `S23: botões com 44 px ou mais (${alvos.map(Math.round).join(', ')})`);
        }
        await tocar('#conteudo-corte [data-encontros-sair]');
        r = await ler(pagina);
        confere(!r.ativo && r.passos === 0 && r.soma === soma, `${nome}: fechar volta ao Corte e o modelo não mudou`);
        // mudar o modelo fecha a lista
        await pagina.evaluate(() => window.__fatiador.encontros.abrir());
        await livre(pagina);
        confere((await ler(pagina)).ativo, `${nome}: abre de novo`);
        await pagina.evaluate(() => window.__fatiador.automatico.abrir());
        await livre(pagina);
        confere(!(await ler(pagina)).ativo, `${nome}: abrir o Dividir automático fecha a lista`);
        // 2.10b: encaixar, ver o resultado e desfazer
        await pagina.evaluate(() => window.__fatiador.encontros.abrir());
        await livre(pagina);
        confere(await pagina.locator('#conteudo-corte [data-encontro-modo="0"]').inputValue() === 'formato', `${nome}: aconselha o encaixe no formato da peça`);
        await pagina.selectOption('#conteudo-corte [data-encontro-modo="0"]', 'nenhum');
        confere(await pagina.locator('#conteudo-corte [data-encontros-encaixar]').isDisabled(), `${nome}: sem nenhum escolhido, o botão apaga`);
        await pagina.selectOption('#conteudo-corte [data-encontro-modo="0"]', 'formato');
        await pagina.selectOption('#conteudo-corte [data-encontro-fundo="0"]', '6');
        await pagina.waitForTimeout(700);
        if (nome === 'celular') {
          const alvos = await pagina.evaluate(() => [...document.querySelectorAll('#conteudo-corte button, #conteudo-corte select')].filter((b) => b.offsetParent).map((b) => { const q = b.getBoundingClientRect(); return Math.min(q.width, q.height); }));
          confere(alvos.every((t) => t >= 44), `S23: escolhas com 44 px ou mais (${alvos.map(Math.round).join(', ')})`);
        }
        await pagina.locator('#conteudo-corte [data-encontros-encaixar]').scrollIntoViewIfNeeded();
        await pagina.screenshot({ path: join(RESULTADOS, `encaixar-escolhas-${nome}.png`) });
        await tocar('#conteudo-corte [data-encontros-encaixar]');
        await livre(pagina);
        r = await ler(pagina);
        confere(r.ativo && r.passos === 1 && r.soma !== soma, `${nome}: encaixou (um passo no histórico)`);
        confere(/folga medida: 0,1[3-7] mm/.test(r.texto), `${nome}: mostra a folga medida`, r.texto);
        await pagina.waitForTimeout(900);
        await pagina.screenshot({ path: join(RESULTADOS, `encaixar-feito-${nome}.png`) });
        await pagina.evaluate(() => window.__fatiador.encontros.fechar());
        await pagina.keyboard.press('Control+z');
        await livre(pagina);
        await pagina.waitForFunction((x) => { const m = window.__fatiador.estado.malha; return m && m.posicoes.reduce((s, v) => s + v, 0) === x; }, soma, { timeout: 30000 }).catch(() => {});
        r = await ler(pagina);
        confere(r.passos === 0 && r.soma === soma, `${nome}: Ctrl+Z volta o modelo como era`);
        // peça aberta: avisa, e "Fechar cada peça" fecha sem juntar (2.10d)
        await abrirModelo(pagina, comAbertura);
        await pagina.evaluate(() => window.__fatiador.encontros.abrir());
        await livre(pagina);
        confere(/Com abertura na malha: Corpo/.test((await ler(pagina)).texto), `${nome}: avisa da peça aberta`);
        await pagina.waitForTimeout(700);
        await tocar('#conteudo-corte [data-encontros-fechar-pecas]');
        await livre(pagina);
        r = await ler(pagina);
        confere(!r.ativo && r.passos === 0 && await pagina.locator('#aviso-malha [data-conserto="aplicar"]').isVisible(), `${nome}: "Fechar cada peça" mostra a prévia, sem mudar o modelo`);
        await tocar('#aviso-malha [data-conserto="aplicar"]');
        await pagina.waitForFunction(() => !window.__fatiador.estado.ocupado && window.__fatiador.estado.encontros.ativo, null, { timeout: 30000 }).catch(() => {});
        r = await ler(pagina);
        confere(r.ativo && r.passos === 1 && r.itens.length === 1 && !/Com abertura na malha/.test(r.texto), `${nome}: aplicar fecha as peças e volta para a lista ("${r.itens.join()}")`, r.texto);
        confere(await pagina.evaluate(() => window.__fatiador.estado.malha.objetos.length === 2 && window.__fatiador.estado.conserto.itens.costurar !== false), `${nome}: as peças continuam separadas, e as marcas do Consertar não mudam`);
        await pagina.waitForTimeout(700);
        await pagina.locator('#conteudo-corte [data-encontros-encaixar]').scrollIntoViewIfNeeded();
        await tocar('#conteudo-corte [data-encontros-encaixar]');
        await livre(pagina);
        r = await ler(pagina);
        confere(r.passos === 2 && /encaixada/.test(r.texto), `${nome}: e depois encaixa`, r.texto);
        confere(erros.length === 0, `${nome}: sem erros no console`, erros.join(' | '));
        await contexto.close();
      }
    }

    // ---------------- encaixar peças: pino, tamanho e partes soltas (2.10c) ----------------
    console.log('\n[encaixar: pino e tamanho]');
    if (rodar('encaixar pino')) {
      const livre = async (pg) => { await pg.waitForTimeout(100); await pg.waitForFunction(() => !window.__fatiador.estado.ocupado, null, { timeout: 120000 }); };
      const { caixa, cano: braco, modelo } = await import('../modelos-encontros.mjs');
      const boneco = await gravarModeloDeTeste(modelo([
        ['Corpo', caixa([0, 0, 0], [40, 40, 20])], ['Braço', braco([5, 20], 4, 10, 40)], ['Chapéu', caixa([14, 8, 20], [38, 32, 45])],
      ]), 'encaixar_pino.3mf');
      const u = modelo([['a', caixa([0, 0, 0], [30, 30, 5])], ['b', caixa([0, 0, 4], [5, 30, 40])], ['c', caixa([25, 0, 4], [30, 30, 40])], ['d', caixa([12, 12, 12], [18, 18, 18])]]);
      const nTri = u.indices.length / 3;
      u.objetos = [{ ...u.objetos[0], nome: 'Boneco', numTriangulos: nTri, partes: [{ ...u.objetos[0].partes[0], numTriangulos: nTri }] }];
      u.placas[0].objetos = [0];
      const comSolta = await gravarModeloDeTeste(u, 'encaixar_solta.3mf');
      // um OBJ em peças, com 1 metro certinho (como o GLB do Tripo)
      const obj = join(RESULTADOS, 'encaixar_metro.obj');
      let texto = '', v0 = 1;
      for (const [nome, g] of [['Corpo', caixa([0, 0, 0], [300, 300, 200])], ['Braco', braco([150, 150], 40, 100, 1000)]]) {
        texto += `o ${nome}\n`;
        // (OBJ com Y para cima)
        for (let i = 0; i < g.posicoes.length; i += 3) texto += `v ${g.posicoes[i]} ${g.posicoes[i + 2]} ${-g.posicoes[i + 1]}\n`;
        for (let i = 0; i < g.indices.length; i += 3) texto += `f ${g.indices[i] + v0} ${g.indices[i + 1] + v0} ${g.indices[i + 2] + v0}\n`;
        v0 += g.posicoes.length / 3;
      }
      await writeFile(obj, texto);
      for (const [ap, nome] of [[APARELHOS.pc4gb, 'pc'], [APARELHOS.s23, 'celular']]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, ap);
        const tocar = (sel) => (nome === 'pc' ? pagina.click(sel) : pagina.tap(sel));
        const texto2 = () => pagina.evaluate(() => document.getElementById('conteudo-corte').textContent);
        const medidas = () => pagina.evaluate(() => window.__fatiador.estado.malha.objetos.map((o) => {
          const m = window.__fatiador.estado.malha, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
          for (let k = o.primeiroTriangulo * 3; k < (o.primeiroTriangulo + o.numTriangulos) * 3; k++) for (let e = 0; e < 3; e++) { const x = m.posicoes[m.indices[k] * 3 + e]; lo[e] = Math.min(lo[e], x); hi[e] = Math.max(hi[e], x); }
          return hi.map((x, e) => Math.round((x - lo[e]) * 100) / 100);
        }));
        await abrirModelo(pagina, boneco);
        await pagina.evaluate(() => window.__fatiador.encontros.abrir());
        await livre(pagina);
        const k = await pagina.evaluate(() => { const a = window.__fatiador.estado.encontros.analise; return a.encontros.findIndex((e) => [e.a, e.b].some((i) => a.pecas[i].nome === 'Chapéu')); });
        confere(await pagina.locator(`#conteudo-corte [data-encontro-modo="${k}"]`).inputValue() === 'pino', `${nome}: onde só encosta, aconselha o pino`);
        confere(await pagina.locator(`#conteudo-corte [data-encontro-modo="${1 - k}"] option[value="pino"]`).count() === 0, `${nome}: onde entra bem, não oferece pino`);
        await pagina.waitForTimeout(700);
        await pagina.locator('#conteudo-corte [data-encontros-encaixar]').scrollIntoViewIfNeeded();
        await pagina.screenshot({ path: join(RESULTADOS, `encaixar-pino-${nome}.png`) });
        await tocar('#conteudo-corte [data-encontros-encaixar]');
        await livre(pagina);
        let t = await texto2();
        confere(/com 2 pinos soltos/.test(t) && /pinos ficam deitados ao lado/.test(t), `${nome}: encaixou com 2 pinos`, t);
        confere(/raiz mais fina/.test(t) && !/parede fina na peça/.test(t), `${nome}: parede fina corrigida`, t);
        let md = await medidas();
        confere(md.length === 5 && md[3][0] === 12, `${nome}: os pinos entraram como peças`, JSON.stringify(md));
        await pagina.evaluate((q) => { const f = window.__fatiador; if (f.estado.encontros.ver !== q) f.encontros.ver(q); }, k);
        await pagina.waitForTimeout(900);
        await pagina.screenshot({ path: join(RESULTADOS, `encaixar-pino-feito-${nome}.png`) });
        await pagina.evaluate(() => window.__fatiador.encontros.fechar());
        await pagina.waitForTimeout(600);
        await pagina.screenshot({ path: join(RESULTADOS, `encaixar-pino-placa-${nome}.png`) });
        // tamanho: o encaixe é refeito; o pino e a folga não mudam
        for (const [f, corpo] of [[0.8, 32], [1.5, 48]]) {
          await pagina.evaluate((x) => { const p = window.__fatiador.pecas; p.todas(); p.escalar([x, x, x]); }, f);
          await livre(pagina);
          md = await medidas();
          confere(md[0][0] === corpo && md[3][0] === 12, `${nome}: corpo com ${corpo} mm e o mesmo pino`, JSON.stringify(md));
        }
        const h = await pagina.evaluate(() => { const e = window.__fatiador.estado.historico; return { n: e.posicao, rotulo: e.passos[0].rotulo }; });
        confere(h.n === 1 && /tamanho 120 %/.test(h.rotulo), `${nome}: continua um passo só: "${h.rotulo}"`);
        await pagina.evaluate(() => { const p = window.__fatiador.pecas; p.todas(); p.tamanhoDoArquivo(); });
        await livre(pagina);
        confere((await medidas())[0][0] === 40, `${nome}: 100 % volta`);
        // partes soltas dentro de uma peça
        await abrirModelo(pagina, comSolta);
        await pagina.evaluate(() => window.__fatiador.encontros.abrir());
        await livre(pagina);
        confere(/1 parte solta dentro de Boneco/.test(await texto2()), `${nome}: avisa da parte solta`, await texto2());
        await pagina.waitForTimeout(700);
        await tocar('#conteudo-corte [data-encontros-partes]');
        await livre(pagina);
        await pagina.waitForFunction(() => window.__fatiador.estado.conserto.ver === 'soltas', null, { timeout: 30000 }).catch(() => {});
        confere(await pagina.evaluate(() => window.__fatiador.estado.conserto.ver === 'soltas' && window.__fatiador.estado.conserto.diag.total.soltas === 1), `${nome}: "Ver onde" marca a parte solta na peça`);
        await pagina.waitForTimeout(900);
        await pagina.screenshot({ path: join(RESULTADOS, `partes-soltas-${nome}.png`) });
        // a dica do app para tirar a parte: varinha no modo Casca e "Recortar seleção"
        await pagina.evaluate(() => { const f = window.__fatiador; f.pecas.ligar(false); f.mudarOpcaoSelecao({ modo: 'casca' }); f.visualizador.enquadrar('frente'); });
        await pagina.waitForTimeout(700);
        const alvo = await pagina.evaluate(() => {
          const f = window.__fatiador, a = f.estado.conserto.diag.marcas.soltas, q = document.querySelector('canvas').getBoundingClientRect();
          const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
          a.forEach((x, i) => { lo[i % 3] = Math.min(lo[i % 3], x); hi[i % 3] = Math.max(hi[i % 3], x); });
          for (let y = q.top + 4; y < q.bottom; y += 6) for (let x = q.left + 4; x < q.right; x += 6) {
            const p = f.visualizador.pontoNaTela(x, y), g = f.visualizador.grupoModelo.position;
            if (p && [p.x - g.x, p.y - g.y, p.z - g.z].every((c, e) => c > lo[e] - 0.1 && c < hi[e] + 0.1)) return { x: x + 4, y: y + 4 };
          }
          return null;
        });
        confere(!!alvo, `${nome}: a parte solta aparece de frente`);
        if (alvo) {
          await pagina.evaluate((q) => window.__fatiador.usarVarinha(q), alvo);
          await livre(pagina);
          await pagina.evaluate(() => window.__fatiador.recortarSelecao());
          await livre(pagina);
          // (o Recortar separa também as outras cascas do corpo: aqui, as paredes do "U")
          const objs = (await medidas()).map((d) => d.join('×'));
          confere(objs.length > 1 && objs.filter((d) => d === '6×6×6').length === 1, `${nome}: varinha (Casca) + Recortar seleção tira a parte solta (${objs.join(', ')})`);
        }
        // 1 metro certinho: pergunta o tamanho, e as peças continuam montadas
        await pagina.setInputFiles('#entrada-arquivo', obj);
        await pagina.waitForSelector('#dialogo-tamanho[open]', { timeout: 60000 });
        confere(true, `${nome}: 1000 mm exatos perguntam o tamanho`);
        await pagina.fill('#tam-medida', '100');
        await tocar('#tam-usar');
        await livre(pagina);
        await pagina.evaluate(() => window.__fatiador.encontros.abrir());
        await livre(pagina);
        const fundo = await pagina.evaluate(() => { const e = window.__fatiador.estado.encontros.analise.encontros[0]; return e ? e.medidas[e.filho].fundo : 0; });
        confere(Math.abs(fundo - 10) < 0.6, `${nome}: o boneco em peças não desmonta (entra ${fundo.toFixed(1)} mm)`);
        confere(erros.length === 0, `${nome}: sem erros no console`, erros.join(' | '));
        await contexto.close();
      }
    }

    // ---------------- navegação da câmera (v0.0.9) ----------------
    console.log('\n[navegação da câmera]');
    if (rodar('navegação')) {
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await abrirModelo(pagina, arq.esferaStl);
      const pontoEm = (x, y) => pagina.evaluate(([x, y]) => {
        const p = window.__fatiador.visualizador.pontoNaTela(x, y);
        return p && [p.x, p.y, p.z];
      }, [x, y]);
      const projetar = (p) => pagina.evaluate((p) => {
        const v = window.__fatiador.visualizador;
        const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera);
        const r = v.renderer.domElement.getBoundingClientRect();
        return { x: r.left + ((q.x + 1) / 2) * r.width, y: r.top + ((1 - q.y) / 2) * r.height };
      }, p);
      const fora = () => pagina.evaluate(() => document.getElementById('area-3d').classList.contains('peca-fora'));
      const c = await pagina.locator('#area-3d').boundingBox();
      const cx = c.x + c.width / 2, cy = c.y + c.height / 2;

      // a esfera (raio 20) está centrada em (0, 0, 20) na cena
      let p = await pontoEm(cx, cy);
      confere(p && Math.abs(Math.hypot(p[0], p[1], p[2] - 20) - 20) < 0.6, `acha o ponto da peça embaixo do mouse (${p && p.map((x) => x.toFixed(1)).join(', ')})`);
      confere(!(await pontoEm(c.x + 8, c.y + 8)), 'fora da peça não acha ponto');

      // zoom com a rodinha num canto vazio (o centro do giro antigo saía da peça) e depois gira
      await pagina.mouse.move(c.x + c.width * 0.85, c.y + c.height * 0.2);
      for (let k = 0; k < 4; k++) { await pagina.mouse.wheel(0, -120); await pagina.waitForTimeout(30); }
      await pagina.waitForTimeout(100);
      const centro = await projetar([0, 0, 20]);
      const sob = await pontoEm(centro.x, centro.y);
      await pagina.mouse.move(centro.x, centro.y);
      await pagina.mouse.down();
      for (let k = 1; k <= 6; k++) await pagina.mouse.move(centro.x + k * 25, centro.y + k * 8);
      const pivoVisivel = await visivelNaTela(pagina, '.pivo-giro');
      for (let k = 7; k <= 12; k++) await pagina.mouse.move(centro.x + k * 25, centro.y + k * 8);
      await pagina.mouse.up();
      await pagina.waitForTimeout(100);
      const depois = await projetar(sob);
      confere(sob && Math.hypot(depois.x - centro.x, depois.y - centro.y) < 2.5,
        `girar depois do zoom: gira em volta do ponto tocado, que fica parado na tela (${sob && Math.hypot(depois.x - centro.x, depois.y - centro.y).toFixed(2)} px)`);
      confere(!(await fora()) && await pixelsDaPeca(pagina) > 3, 'e a peça continua na tela');
      confere(pivoVisivel && !(await visivelNaTela(pagina, '.pivo-giro')), 'bolinha laranja no centro do giro enquanto gira');

      // duplo clique na peça: centraliza ali (sem mexer na seleção)
      await pagina.evaluate(() => window.__fatiador.visualizador.enquadrar('iso'));
      const alvoX = cx + 40, alvoY = cy - 10;
      p = await pontoEm(alvoX, alvoY);
      await pagina.mouse.dblclick(alvoX, alvoY);
      await pagina.waitForTimeout(60);
      const animou = await pagina.evaluate(() => window.__fatiador.visualizador.animando);
      await esperarCamera(pagina);
      await pagina.waitForTimeout(TEMPO_DUPLO + 60);
      let q = await projetar(p);
      let cam = await camera(pagina);
      confere(p && animou && Math.hypot(q.x - cx, q.y - cy) < 3 && dist(cam.t, p) < 0.3,
        `duplo clique centraliza no ponto, com transição (${Math.hypot(q.x - cx, q.y - cy).toFixed(1)} px do centro)`);
      confere((await infoSelecao(pagina)).triangulos === 0, 'o duplo clique não seleciona nada');

      // bem perto da superfície (0,5 mm): a peça não é cortada
      const pertinho = await pagina.evaluate(([px, py, pz]) => {
        const v = window.__fatiador.visualizador;
        const P = new (v.camera.position.constructor)(px, py, pz);
        const dir = v.camera.position.clone().sub(P).normalize();
        v.aplicarVista({ posicao: P.clone().addScaledVector(dir, 0.5).toArray(), alvo: P.toArray() });
        v.renderer.render(v.cena, v.camera);
        const gl = v.renderer.getContext();
        const px4 = new Uint8Array(4);
        gl.readPixels(Math.floor(gl.drawingBufferWidth / 2), Math.floor(gl.drawingBufferHeight / 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px4);
        return { near: v.camera.near, claro: px4[0] > 90 && px4[1] > 90 };
      }, p);
      confere(pertinho.near < 0.5 && pertinho.claro, `a 0,5 mm da superfície a peça ainda aparece (corte perto ${pertinho.near.toFixed(3)} mm)`);

      // a peça sai da tela: o botão "achar a peça" chama atenção e traz de volta
      await pagina.evaluate(() => {
        const v = window.__fatiador.visualizador;
        v.enquadrar('iso');
        const t = v.controles.target.clone().add(new (v.camera.position.constructor)(600, 0, 0));
        v.aplicarVista({ posicao: v.camera.position.clone().add(new (v.camera.position.constructor)(600, 0, 0)).toArray(), alvo: t.toArray() });
      });
      await pagina.waitForTimeout(100);
      confere(await fora() && (await pagina.textContent('#achar-peca')).includes('Achar a peça') && await visivelNaTela(pagina, '#achar-peca'),
        'peça fora da tela: botão "Achar a peça" em destaque');
      await pagina.click('#achar-peca');
      await pagina.waitForTimeout(50);
      await esperarCamera(pagina);
      await pagina.waitForTimeout(80);
      confere(!(await fora()) && await pixelsDaPeca(pagina) > 20, 'o botão traz a peça de volta para o centro');
      const btn = await pagina.locator('#achar-peca').boundingBox();
      confere(btn.width >= 44 && btn.height >= 44, `botão com ${Math.round(btn.width)} × ${Math.round(btn.height)} px`);

      // vistas com transição
      await pagina.keyboard.press('7');
      const animando = await pagina.evaluate(() => window.__fatiador.visualizador.animando);
      await esperarCamera(pagina);
      cam = await camera(pagina);
      confere(animando && (cam.p[2] - cam.t[2]) / cam.d > 0.99, 'tecla 7 vai para a vista de cima com transição');

      // F com seleção: enquadra só a seleção
      await abrirModelo(pagina, arq.conferencia);
      await pagina.evaluate(() => window.__fatiador.visualizador.enquadrar('cima'));
      await esperarCamera(pagina); // medir só com a câmera parada (com a máquina ocupada a transição demora)
      const cubo = await caixaNaTela(pagina, 0);
      await pagina.click('[data-sel-modo="casca"]');
      const topo = await pontoDoTopo(pagina, 0);
      await clicarNaPeca(pagina, topo.x, topo.y);
      confere((await infoSelecao(pagina)).triangulos === 12, 'varinha pega um cubo');
      await pagina.keyboard.press('f');
      await pagina.waitForTimeout(30);
      await esperarCamera(pagina);
      const centroSel = await pagina.evaluate(() => {
        const f = window.__fatiador, cx = f.caixaDaSelecao(), g = f.visualizador.grupoModelo.position;
        return [(cx.min[0] + cx.max[0]) / 2 + g.x, (cx.min[1] + cx.max[1]) / 2 + g.y, (cx.min[2] + cx.max[2]) / 2 + g.z];
      });
      cam = await camera(pagina);
      const cuboPerto = await caixaNaTela(pagina, 0);
      // a seleção fica no centro e ocupa boa parte da área 3D (comparar com o "antes" falhava
      // conforme onde a câmera parou: o cubo já aparecia grande na vista da peça inteira)
      const area = await pagina.locator('#area-3d').boundingBox();
      const larguraPerto = cuboPerto.x1 - cuboPerto.x0;
      confere(dist(cam.t, centroSel) < 0.05 && larguraPerto >= (cubo.x1 - cubo.x0) && larguraPerto >= 0.45 * Math.min(area.width, area.height),
        `F com seleção centraliza e aproxima a seleção (${Math.round(cubo.x1 - cubo.x0)} → ${Math.round(larguraPerto)} px, área ${Math.round(Math.min(area.width, area.height))} px)`);
      await pagina.keyboard.press('Control+d');
      await pagina.keyboard.press('f');
      await pagina.waitForTimeout(30);
      await esperarCamera(pagina);
      const centroPeca = await pagina.evaluate(() => window.__fatiador.visualizador.centroDaPeca().toArray());
      confere(dist((await camera(pagina)).t, centroPeca) < 0.05, 'F sem seleção enquadra a peça inteira');
      await pagina.screenshot({ path: join(RESULTADOS, 'navegacao-pc.png') });
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();
    }

    // ---------------- placas (v0.0.10) ----------------
    console.log('\n[placas]');
    if (rodar('placas')) {
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      const placas = () => pagina.evaluate(() => {
        const f = window.__fatiador, m = f.estado.malha;
        return { n: m.placas.length, desenhadas: f.visualizador.mesas.children.length, objetos: m.placas.map((p) => p.objetos) };
      });
      /** O ponto da peça na tela bate com a malha? (a malha da tela andou junto) */
      const telaBate = async (io, meio = false) => {
        const topo = meio
          ? await naTela(pagina, await pagina.evaluate(async (io) => {
            const { caixaDoObjeto } = await import('./js/base/placas.js');
            const c = caixaDoObjeto(window.__fatiador.estado.malha, io);
            return [0, 1, 2].map((e) => (c.min[e] + c.max[e]) / 2);
          }, io))
          : await pontoDoTopo(pagina, io);
        const r = await pagina.evaluate(([x, y, io]) => {
          const f = window.__fatiador, v = f.visualizador, m = f.estado.malha;
          const p = v.pontoNaTela(x, y);
          if (!p) return null;
          const { origem, direcao } = v.raio(x, y);
          return { tela: [p.x - v.grupoModelo.position.x, p.y - v.grupoModelo.position.y, p.z - v.grupoModelo.position.z], origem, direcao, io, n: m.objetos.length };
        }, [topo.x, topo.y, io]);
        if (!r) return Infinity;
        const malha = await pagina.evaluate(([o, d]) => {
          return import('./js/oficina/nucleo/selecao.js').then((sel) => {
            const a = sel.raioNaMalha(window.__fatiador.estado.malha, o, d);
            return a && a.ponto;
          });
        }, [r.origem, r.direcao]);
        return malha ? dist(malha, r.tela) : Infinity;
      };
      const dentro = (io, ip) => pagina.evaluate(async ([io, ip]) => {
        const { caixaDoObjeto, origemPlaca } = await import('./js/base/placas.js');
        const m = window.__fatiador.estado.malha;
        const c = caixaDoObjeto(m, io), o = origemPlaca(ip, m.placas.length);
        return c.min[0] >= o[0] - 1e-3 && c.max[0] <= o[0] + 256 + 1e-3 && c.min[1] >= o[1] - 1e-3 && c.max[1] <= o[1] + 256 + 1e-3;
      }, [io, ip]);

      await abrirModelo(pagina, arq.cubosObj);
      let pl = await placas();
      confere(pl.n === 1 && pl.desenhadas === 1, 'uma placa na tela');
      confere(await pagina.locator('.seletor-placa').count() === 2 && await pagina.locator('[data-placa-nova]').count() === 1, 'cada peça tem "Placa" e há "＋ Nova placa"');
      // Cubo pequeno → placa nova
      await pagina.selectOption('.seletor-placa[data-objeto="1"]', '1');
      await pagina.waitForTimeout(50);
      await esperarCamera(pagina);
      pl = await placas();
      confere(pl.n === 2 && pl.desenhadas === 2 && JSON.stringify(pl.objetos) === '[[0],[1]]' && await dentro(1, 1) && await dentro(0, 0),
        '"＋ Placa nova" numa peça cria a placa 2 e leva a peça para ela', JSON.stringify(pl));
      confere((await pagina.textContent('#conteudo-historico')).includes('Cubo pequeno → placa nova'), 'entra no histórico');
      let longe = await telaBate(1);
      confere(longe < 0.5, `a malha da tela andou junto (${longe.toFixed(3)} mm)`);
      const cuboNaTela = await naTela(pagina, await pagina.evaluate(async () => {
        const { caixaDoObjeto } = await import('./js/base/placas.js');
        const c = caixaDoObjeto(window.__fatiador.estado.malha, 1);
        return [0, 1, 2].map((e) => (c.min[e] + c.max[e]) / 2);
      }));
      const area = await pagina.locator('#area-3d').boundingBox();
      confere(!(await pagina.evaluate(() => document.getElementById('area-3d').classList.contains('peca-fora')))
        && cuboNaTela.x > area.x && cuboNaTela.x < area.x + area.width && cuboNaTela.y > area.y && cuboNaTela.y < area.y + area.height, 'a câmera mostra a placa 2 com o cubo');
      await pagina.screenshot({ path: join(RESULTADOS, 'placas-pc.png') });
      // desfazer e refazer
      await pagina.keyboard.press('Control+z');
      await esperarLivre(pagina);
      pl = await placas();
      confere(pl.n === 1 && pl.desenhadas === 1 && await dentro(1, 0) && await telaBate(1) < 0.5, 'Ctrl+Z volta a peça e tira a placa');
      await pagina.keyboard.press('Control+y');
      await esperarLivre(pagina);
      pl = await placas();
      confere(pl.n === 2 && await dentro(1, 1) && await telaBate(1) < 0.5, 'Ctrl+Y refaz');
      // nova placa vazia e remover
      await pagina.click('[data-placa-nova]');
      await pagina.waitForTimeout(50);
      pl = await placas();
      confere(pl.n === 3 && pl.desenhadas === 3 && (await pagina.textContent('#conteudo-modelo')).includes('Placa vazia'), '"＋ Nova placa" cria a placa 3 (vazia)');
      await pagina.click('[data-placa-remover="2"]');
      pl = await placas();
      confere(pl.n === 2, 'remover a placa vazia');
      confere(await pagina.locator('[data-placa-remover="0"]').count() === 0, 'a placa 1 não tem "Remover"');
      // "Ver" leva a câmera até a placa
      await pagina.click('[data-placa-ver="1"]');
      await pagina.waitForTimeout(50);
      await esperarCamera(pagina);
      const alvoVer = (await camera(pagina)).t;
      const centro2 = await pagina.evaluate(() => window.__fatiador.visualizador.centroDaPlaca(1).toArray());
      confere(Math.hypot(alvoVer[0] - centro2[0], alvoVer[1] - centro2[1]) < 1, '"Ver" centraliza a placa 2');
      // exportar com 2 placas e reabrir
      const baixado = await exportar(pagina, () => pagina.click('.topo .botao-exportar'));
      const relido = await ler3mf(baixado.buffer, JSZip);
      confere(relido.placas.length === 2 && relido.placas[1].objetos.map((i) => relido.objetos[i].nome).join() === 'Cubo pequeno',
        'o 3MF sai com 2 placas e o cubo pequeno na placa 2', JSON.stringify(relido.placas.map((p) => p.objetos)));
      // remover a placa 2: o cubo volta para a placa 1 sem encostar no outro
      await pagina.click('[data-placa-remover="1"]');
      pl = await placas();
      const separados = await pagina.evaluate(async () => {
        const { caixaDoObjeto } = await import('./js/base/placas.js');
        const m = window.__fatiador.estado.malha;
        const a = caixaDoObjeto(m, 0), b = caixaDoObjeto(m, 1);
        return !(a.min[0] < b.max[0] && a.max[0] > b.min[0] && a.min[1] < b.max[1] && a.max[1] > b.min[1]);
      });
      // a câmera pode estar indo para a placa: espera parar e tenta de novo
      await esperarCamera(pagina);
      let tb = await telaBate(1);
      for (let i = 0; i < 5 && !(tb < 0.5); i++) { await pagina.waitForTimeout(200); tb = await telaBate(1); }
      confere(pl.n === 1 && JSON.stringify(pl.objetos) === '[[0,1]]' && separados && tb < 0.5, 'remover a placa 2 traz o cubo para a placa 1, ao lado do outro', JSON.stringify({ pl, separados, tb }));

      // pintura fina (malha da tela com pedaços): o cubo pintado vai para outra placa
      await abrirModelo(pagina, arq.conferencia);
      await pagina.selectOption('.seletor-placa[data-objeto="1"]', '1');
      await pagina.waitForTimeout(50);
      await esperarCamera(pagina);
      const corF = await pontoDaCor(pagina, 1, 2);
      const ptF = await pagina.evaluate(([x, y]) => { const v = window.__fatiador.visualizador; const p = v.pontoNaTela(x, y); return p && [p.x, p.y, p.z]; }, [corF.x, corF.y]);
      confere(ptF && await dentro(1, 1) && await telaBate(1) < 0.5, 'cubo com pintura fina vai para a placa 2 e a pintura vai junto na tela');
      // 3MF do Bambu com 3 placas (o smile): abre com cada peça na placa dela, na tela também
      const smile = join(RAIZ, 'testes', 'modelos', 'boneco_smile_conectores.3mf');
      if (existsSync(smile)) {
        await abrirModelo(pagina, smile);
        await pagina.evaluate(() => window.__fatiador.visualizador.enquadrar('iso'));
        pl = await placas();
        let todas = pl.n === 3 && pl.desenhadas === 3;
        for (let ip = 0; ip < pl.n; ip++) for (const io of pl.objetos[ip]) todas = todas && await dentro(io, ip);
        confere(todas, 'smile: 3 placas na tela, cada peça dentro da placa dela');
        const bate = await telaBate(1, true);
        confere(bate < 1.5, `smile: a peça na tela bate com a malha (espaço da placa, ${bate.toFixed(2)} mm)`);
        await pagina.waitForTimeout(150);
        await pagina.screenshot({ path: join(RESULTADOS, 'placas-smile.png') });
      }
      // modelo pesado no modo leve (malha leve própria na tela): mudar de placa sem refazer a malha leve
      await abrirModelo(pagina, arq.pesado);
      const temLeve = await pagina.evaluate(() => !!(window.__fatiador.estado.tela && window.__fatiador.estado.tela.posicoes));
      const t0 = Date.now();
      await pagina.selectOption('.seletor-placa[data-objeto="0"]', '1');
      const ms = Date.now() - t0;
      await pagina.waitForTimeout(50);
      await esperarCamera(pagina);
      longe = await telaBate(0, true);
      confere(temLeve && await dentro(0, 1) && longe < 1, `1 milhão de triângulos: muda de placa em ${(ms / 1000).toFixed(1)} s e a malha leve anda junto (${longe.toFixed(2)} mm)`);
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();
    }

    // ---------------- peças: escolher e mover (etapa 1.10a) ----------------
    console.log('\n[peças: escolher e mover]');
    if (rodar('peças')) {
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      const caixa = (io) => pagina.evaluate(async (io) => {
        const { caixaDoObjeto } = await import('./js/base/placas.js');
        return caixaDoObjeto(window.__fatiador.estado.malha, io);
      }, io);
      const centro = (c) => [0, 1, 2].map((e) => (c.min[e] + c.max[e]) / 2);
      const info = () => pagina.evaluate(() => {
        const f = window.__fatiador, e = f.estado;
        return { ativo: e.pecas.ativo, escolhidas: [...e.pecas.escolhidas], caixas: f.visualizador.numCaixasPecas(), n: e.malha.objetos.length, nomes: e.malha.objetos.map((o) => o.nome), placas: e.malha.placas.map((p) => p.objetos) };
      });
      /** O ponto da peça na tela bate com a malha? (a malha da tela andou junto) */
      const telaBate = async (io) => {
        const c = await caixa(io);
        const alvo = await naTela(pagina, [(c.min[0] + c.max[0]) / 2, (c.min[1] + c.max[1]) / 2, c.max[2]]);
        const r = await pagina.evaluate(async ([x, y]) => {
          const v = window.__fatiador.visualizador;
          const p = v.pontoNaTela(x, y);
          if (!p) return null;
          const { origem, direcao } = v.raio(x, y);
          const sel = await import('./js/oficina/nucleo/selecao.js');
          const a = sel.raioNaMalha(window.__fatiador.estado.malha, origem, direcao);
          const t = [p.x - v.grupoModelo.position.x, p.y - v.grupoModelo.position.y, p.z - v.grupoModelo.position.z];
          return a ? Math.hypot(a.ponto[0] - t[0], a.ponto[1] - t[1], a.ponto[2] - t[2]) : null;
        }, [alvo.x, alvo.y]);
        return r == null ? Infinity : r;
      };
      const topoDe = async (io) => {
        const c = await caixa(io);
        return naTela(pagina, [(c.min[0] + c.max[0]) / 2, (c.min[1] + c.max[1]) / 2, c.max[2]]);
      };

      await abrirModelo(pagina, arq.cubosObj);
      await pagina.evaluate(() => window.__fatiador.visualizador.enquadrar('iso'));
      await pagina.keyboard.press('m');
      let i = await info();
      confere(i.ativo && await pagina.getAttribute('#fita [data-ferramenta="mover"]', 'aria-pressed') === 'true' && await pagina.getAttribute('#aba-mesa', 'aria-selected') === 'true', 'M liga o modo Peças (aba Mesa, ferramenta Mover)');
      // clicar no cubo pequeno escolhe a peça inteira (não a varinha)
      let t = await topoDe(1);
      await clicarNaPeca(pagina, t.x, t.y);
      i = await info();
      const selFaces = await pagina.evaluate(() => !!window.__fatiador.estado.sel.mascara);
      confere(JSON.stringify(i.escolhidas) === '[1]' && i.caixas === 1 && !selFaces, 'clicar escolhe a peça inteira, com a caixa laranja (e não usa a varinha)', JSON.stringify(i));
      confere((await pagina.textContent('#info-pecas')).includes('Cubo pequeno'), 'o painel mostra a peça escolhida');
      // arrastar com o mouse: a peça anda na mesa, a vista não gira
      const cam0 = await camera(pagina);
      const c0 = await caixa(1);
      t = await topoDe(1);
      await pagina.mouse.move(t.x, t.y);
      await pagina.mouse.down();
      for (let k = 1; k <= 10; k++) await pagina.mouse.move(t.x + k * 8, t.y + k * 3);
      const durante = await pagina.evaluate(() => window.__fatiador.estado.historico.passos.length);
      await pagina.mouse.up();
      await pagina.waitForTimeout(TEMPO_DUPLO + 80);
      const c1 = await caixa(1);
      const andou = Math.hypot(c1.min[0] - c0.min[0], c1.min[1] - c0.min[1]);
      const cam1 = await camera(pagina);
      confere(andou > 5 && Math.abs(c1.min[2] - c0.min[2]) < 1e-6 && dist(cam0.p, cam1.p) < 1e-6 && durante === 0,
        `arrastar move a peça na mesa (${andou.toFixed(1)} mm), sem girar a vista e só um passo no fim`);
      confere((await pagina.textContent('#conteudo-historico')).includes('Mover Cubo pequeno'), 'o movimento entra no histórico');
      let bate = await telaBate(1);
      confere(bate < 0.3, `a peça da tela anda junto com a malha (${bate.toFixed(3)} mm)`);
      const outro = await caixa(0);
      // setas: 1 mm (Shift = 0,1)
      await pagina.keyboard.press('ArrowRight');
      await pagina.keyboard.press('Shift+ArrowUp');
      const c2 = await caixa(1);
      confere(Math.abs(c2.min[0] - c1.min[0] - 1) < 1e-4 && Math.abs(c2.min[1] - c1.min[1] - 0.1) < 1e-4, 'setas movem 1 mm (Shift: 0,1 mm)');
      // campos X, Y, Z e centralizar
      await pagina.fill('#pecas-x', '200');
      await pagina.press('#pecas-x', 'Enter');
      await pagina.waitForTimeout(50);
      const p1 = await pagina.evaluate(() => window.__fatiador.pecas.posicaoDaEscolha());
      confere(Math.abs(p1.x - 200) < 1e-3, 'campo X leva o centro para X = 200 mm', JSON.stringify(p1));
      await pagina.fill('#pecas-z', '5');
      await pagina.press('#pecas-z', 'Enter');
      await pagina.waitForTimeout(50);
      confere((await pagina.textContent('#avisos-pecas')).includes('acima da mesa'), 'peça no ar: aviso "acima da mesa"');
      await pagina.click('[data-pecas-baixar]');
      confere(Math.abs((await caixa(1)).min[2]) < 1e-4, '"Baixar até a mesa" apoia a peça');
      await pagina.click('[data-pecas-centralizar]');
      const p2 = await pagina.evaluate(() => window.__fatiador.pecas.posicaoDaEscolha());
      confere(Math.abs(p2.x - 128) < 1e-3 && Math.abs(p2.y - 128) < 1e-3, '"Centralizar na placa" põe no centro (128, 128)');
      await pagina.fill('#pecas-x', String((outro.min[0] + outro.max[0]) / 2));
      await pagina.press('#pecas-x', 'Enter');
      await pagina.waitForTimeout(50);
      confere((await pagina.textContent('#avisos-pecas')).includes('podem estar encostando'), 'em cima do outro cubo: aviso de encostar');
      const o2 = await caixa(0);
      confere(dist(outro.min, o2.min) < 1e-6, 'o outro cubo não saiu do lugar');
      // fora da mesa: caixa vermelha e aviso
      await pagina.fill('#pecas-x', '300');
      await pagina.press('#pecas-x', 'Enter');
      await pagina.waitForTimeout(50);
      const av = await pagina.textContent('#avisos-pecas');
      confere(av.includes('fora das placas') || av.includes('passa da borda'), 'peça fora da mesa: aviso', av);
      // desfazer volta para cima do outro cubo, e de novo para o centro
      await pagina.keyboard.press('Control+z');
      await esperarLivre(pagina);
      await pagina.keyboard.press('Control+z');
      await esperarLivre(pagina);
      const p3 = await pagina.evaluate(() => window.__fatiador.pecas.posicaoDaEscolha());
      bate = await telaBate(1);
      confere(Math.abs(p3.x - 128) < 1e-3 && bate < 0.3, 'Ctrl+Z desfaz os movimentos (e a tela volta junto)', JSON.stringify(p3));
      // todas, copiar e colar, excluir
      await pagina.keyboard.press('Control+a');
      i = await info();
      confere(JSON.stringify(i.escolhidas) === '[0,1]' && i.caixas === 2, 'Ctrl+A escolhe todas as peças');
      await pagina.keyboard.press('Control+c');
      await pagina.keyboard.press('Control+v');
      await esperarLivre(pagina);
      i = await info();
      confere(i.n === 4 && JSON.stringify(i.escolhidas) === '[2,3]' && i.nomes[2] === 'Cubo grande (2)', 'Ctrl+C e Ctrl+V colam cópias (escolhidas, prontas para arrastar)', JSON.stringify(i));
      const sobre = await pagina.evaluate(() => window.__fatiador.pecas.avisos().filter((a) => a.tipo === 'encosta' && (a.objetos.includes(2) || a.objetos.includes(3))).length);
      confere(sobre === 0, 'as cópias vão para um lugar livre da placa');
      await pagina.keyboard.press('Delete');
      await esperarLivre(pagina);
      i = await info();
      confere(i.n === 2 && i.escolhidas.length === 0, 'Delete exclui as escolhidas');
      await pagina.keyboard.press('Control+z');
      await esperarLivre(pagina);
      confere((await info()).n === 4, 'Ctrl+Z traz as peças excluídas de volta');
      // duplicar com 3 cópias pelo painel
      await pagina.evaluate(() => window.__fatiador.pecas.escolher([1]));
      await pagina.fill('#pecas-copias', '3');
      await pagina.press('#pecas-copias', 'Tab');
      await pagina.click('[data-pecas-duplicar]');
      await esperarLivre(pagina);
      i = await info();
      confere(i.n === 7 && i.escolhidas.length === 3, '"Duplicar × 3" faz 3 cópias');
      // renomear
      await pagina.evaluate(() => window.__fatiador.pecas.escolher([0]));
      await pagina.fill('#pecas-nome', 'Base da caixa');
      await pagina.press('#pecas-nome', 'Enter');
      i = await info();
      confere(i.nomes[0] === 'Base da caixa', 'renomear a peça');
      // tocar fora da peça solta a escolha
      const area = await pagina.locator('#area-3d').boundingBox();
      await clicarNaPeca(pagina, area.x + 30, area.y + area.height - 30);
      confere((await info()).escolhidas.length === 0, 'clicar fora das peças solta a escolha');
      // exportar: posições e nomes no 3MF
      const pos = [];
      for (let k = 0; k < 7; k++) pos.push((await caixa(k)).min);
      const baixado = await exportar(pagina, () => pagina.click('.topo .botao-exportar'));
      const relido = await ler3mf(baixado.buffer, JSZip);
      let iguais = relido.objetos.length === 7 && relido.objetos[0].nome === 'Base da caixa';
      for (let k = 0; k < 7 && iguais; k++) {
        const o = relido.objetos[k];
        let x0 = Infinity, y0 = Infinity, z0 = Infinity;
        for (let tt = o.primeiroTriangulo; tt < o.primeiroTriangulo + o.numTriangulos; tt++) {
          for (let q = 0; q < 3; q++) {
            const v = relido.indices[tt * 3 + q] * 3;
            x0 = Math.min(x0, relido.posicoes[v]); y0 = Math.min(y0, relido.posicoes[v + 1]); z0 = Math.min(z0, relido.posicoes[v + 2]);
          }
        }
        iguais = dist([x0, y0, z0], pos[k]) < 1e-3;
      }
      confere(iguais, 'o 3MF sai com as 7 peças no lugar e com o nome novo');
      await pagina.screenshot({ path: join(RESULTADOS, 'pecas-pc.png') });
      // o histórico depois de reabrir o projeto: refaz igual
      await pagina.evaluate(() => window.__fatiador.irPara(0));
      await esperarLivre(pagina);
      await pagina.evaluate(() => window.__fatiador.irPara(window.__fatiador.estado.historico.passos.length));
      await esperarLivre(pagina);
      let refeito = (await info()).n === 7;
      for (let k = 0; k < 7 && refeito; k++) refeito = dist((await caixa(k)).min, pos[k]) < 1e-3;
      confere(refeito, 'voltar ao começo e refazer tudo: as peças voltam aos mesmos lugares');

      // pintura fina (pedaços na tela) e 1 milhão de triângulos (malha leve): arrastar move a tela junto
      await abrirModelo(pagina, arq.conferencia);
      await pagina.evaluate(() => { window.__fatiador.visualizador.enquadrar('iso'); window.__fatiador.pecas.ligar(true); });
      t = await topoDe(1);
      await pagina.mouse.move(t.x, t.y);
      await pagina.mouse.down();
      for (let k = 1; k <= 8; k++) await pagina.mouse.move(t.x - k * 6, t.y + k * 4);
      await pagina.mouse.up();
      await pagina.waitForTimeout(TEMPO_DUPLO + 80);
      const pedacos = await pagina.evaluate(async () => {
        // os pedaços da pintura do cubo 1 continuam em cima dele
        const { caixaDoObjeto } = await import('./js/base/placas.js');
        const f = window.__fatiador, e = f.estado, c = caixaDoObjeto(e.malha, 1);
        const d = e.tela.detalhe;
        let dentro = 0, total = 0;
        const partes = e.malha.objetos.flatMap((o, io) => o.partes.map(() => io));
        d.faixas.forEach((fx, k) => {
          if (partes[fx.parte ?? k] !== 1) return;
          for (let q = fx.primeiroTriangulo * 9; q < (fx.primeiroTriangulo + fx.numTriangulos) * 9; q += 3) {
            total++;
            const ok = [0, 1, 2].every((ax) => d.posicoes[q + ax] >= c.min[ax] - 1e-3 && d.posicoes[q + ax] <= c.max[ax] + 1e-3);
            if (ok) dentro++;
          }
        });
        return { dentro, total };
      });
      confere(pedacos.total > 0 && pedacos.dentro === pedacos.total, `peça com pintura fina: os pedaços da pintura andam junto (${pedacos.dentro}/${pedacos.total})`);
      await abrirModelo(pagina, arq.pesado);
      await pagina.evaluate(() => { window.__fatiador.visualizador.enquadrar('iso'); window.__fatiador.pecas.ligar(true); });
      const temLeve = await pagina.evaluate(() => !!(window.__fatiador.estado.tela && window.__fatiador.estado.tela.posicoes));
      t = await topoDe(0);
      const t0 = Date.now();
      await pagina.mouse.move(t.x, t.y);
      await pagina.mouse.down();
      for (let k = 1; k <= 8; k++) await pagina.mouse.move(t.x + k * 6, t.y);
      await pagina.mouse.up();
      await esperarLivre(pagina);
      const ms = Date.now() - t0;
      bate = await telaBate(0);
      const passos = await pagina.evaluate(() => window.__fatiador.estado.historico.passos.map((p) => p.rotulo));
      confere(temLeve && passos.length === 1 && bate < 1, `1 milhão de triângulos (malha leve): arrastar em ${(ms / 1000).toFixed(1)} s, a tela anda junto (${bate.toFixed(2)} mm)`, JSON.stringify(passos));
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      // ---- 1.10b: girar, tamanho, espelhar e deitar ----
      await abrirModelo(pagina, arq.cubosObj);
      await pagina.evaluate(() => { window.__fatiador.visualizador.enquadrar('iso'); window.__fatiador.pecas.ligar(true); window.__fatiador.pecas.escolher([0]); });
      const medidas = async (io) => { const c = await caixa(io); return [0, 1, 2].map((e) => +(c.max[e] - c.min[e]).toFixed(3)); };
      const volumeDe = (io) => pagina.evaluate(async (io) => {
        const { volumeEArea } = await import('./js/base/pecas.js');
        const m = window.__fatiador.estado.malha, o = m.objetos[io], p = m.posicoes, idx = m.indices;
        let v = 0;
        for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
          const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
          v += (p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])) / 6;
        }
        return { sinal: v, ...volumeEArea(m, [io]) };
      }, io);
      // altura 30 mm sem manter a proporção: bloco 10 × 10 × 30
      await pagina.click('#pecas-proporcao').catch(() => {});
      await pagina.evaluate(() => { window.__fatiador.estado.pecas.proporcao = false; });
      await pagina.fill('#pecas-mm-z', '30');
      await pagina.press('#pecas-mm-z', 'Enter');
      await pagina.waitForTimeout(50);
      let md = await medidas(0);
      confere(JSON.stringify(md) === '[10,10,30]' && Math.abs((await caixa(0)).min[2]) < 1e-4, 'altura 30 mm sem manter a proporção (continua apoiada)', JSON.stringify(md));
      confere((await pagina.textContent('#conteudo-historico')).includes('Tamanho Cubo grande 100 × 100 × 300 %'), 'entra no histórico como "Tamanho"');
      // girar 90° em X pelo painel: fica deitado (10 × 30 × 10), apoiado
      await pagina.click('[data-pecas-giro-eixo="x"]');
      await pagina.click('[data-pecas-girar="90"]');
      md = await medidas(0);
      confere(JSON.stringify(md) === '[10,30,10]' && Math.abs((await caixa(0)).min[2]) < 1e-4, 'girar 90° em X: deita e continua apoiado na mesa', JSON.stringify(md));
      bate = await telaBate(0);
      confere(bate < 0.3, `a tela gira junto (${bate.toFixed(3)} mm)`);
      // régua de giro (Z, 90): prévia e, ao soltar, o passo
      await pagina.click('[data-pecas-giro-eixo="z"]');
      await pagina.evaluate(() => {
        const r = document.getElementById('pecas-giro');
        r.value = '90';
        r.dispatchEvent(new Event('input', { bubbles: true }));
      });
      const previaOk = await pagina.evaluate(() => document.getElementById('pecas-giro-valor').textContent === '90°');
      await pagina.evaluate(() => document.getElementById('pecas-giro').dispatchEvent(new Event('change', { bubbles: true })));
      md = await medidas(0);
      confere(previaOk && JSON.stringify(md) === '[30,10,10]', 'régua de giro: mostra os graus e gira ao soltar', JSON.stringify(md));
      // tamanho 150 %: gramas aparecem e o volume vai × 3,375
      const v0 = await volumeDe(0);
      confere(/≈ [\d,]+ g/.test(await pagina.textContent('#conteudo-pecas')), 'mostra os gramas estimados da peça');
      await pagina.click('[data-pecas-escala="150"]');
      const v1 = await volumeDe(0);
      confere(Math.abs(v1.volume / v0.volume - 3.375) < 1e-3, '150 %: volume × 3,375');
      // régua de tamanho: prévia com medidas, gramas e aviso de passar da mesa
      await pagina.evaluate(() => {
        const r = document.getElementById('pecas-escala');
        r.value = '300';
        r.dispatchEvent(new Event('input', { bubbles: true }));
      });
      const txt = await pagina.textContent('#pecas-escala-gramas');
      confere(/135 × 45 × 45 mm · ≈ [\d,]+ g/.test(txt), 'régua de tamanho: medidas e gramas ao vivo', txt);
      await pagina.evaluate(() => {
        const r = document.getElementById('pecas-escala');
        r.value = '100';
        r.dispatchEvent(new Event('change', { bubbles: true }));
      });
      // grande demais: L = 300 mm → aviso e "Caber na mesa"
      await pagina.fill('#pecas-mm-x', '300');
      await pagina.press('#pecas-mm-x', 'Enter');
      await pagina.waitForTimeout(50);
      confere(await pagina.locator('#aviso-tamanho').count() === 1 && (await pagina.textContent('#aviso-tamanho')).includes('passa da mesa'), 'maior que a mesa: aviso de tamanho');
      await pagina.click('[data-pecas-caber]');
      md = await medidas(0);
      const pc = await pagina.evaluate(() => window.__fatiador.pecas.posicaoDaEscolha());
      confere(md[0] <= 252 + 1e-3 && Math.abs(md[0] - 252) < 0.01 && Math.abs(pc.x - 128) < 1e-3 && await pagina.locator('#aviso-tamanho').count() === 0, '"Caber na mesa": diminui até caber e centraliza', JSON.stringify(md));
      // 100 %: volta ao tamanho do arquivo
      await pagina.click('[data-pecas-escala="100"]');
      md = await medidas(0);
      confere(Math.abs(Math.max(...md) - 10) < 1e-3, '100 % volta ao tamanho do arquivo (10 mm)', JSON.stringify(md));
      // espelhar
      await pagina.click('[data-pecas-espelhar="x"]');
      const ve = await volumeDe(0);
      confere(ve.sinal > 0, 'espelhar em X: a peça continua fechada para fora');
      // deitar pela face: volta o bloco 10 × 10 × 30 de pé e deita pela face do lado
      await pagina.evaluate(() => window.__fatiador.pecas.escalar([1, 1, 3]));
      md = await medidas(0);
      await pagina.keyboard.press('f');
      const cd = await caixa(0);
      const lado = await naTela(pagina, [cd.max[0], (cd.min[1] + cd.max[1]) / 2, (cd.min[2] + cd.max[2]) / 2]);
      const ladoDentro = await naTela(pagina, [cd.max[0], (cd.min[1] + cd.max[1]) / 2 - 1, (cd.min[2] + cd.max[2]) / 2]);
      // ligar o "deitar" muda o painel; a área 3D se ajusta num instante (espera antes de mirar)
      await pagina.waitForTimeout(250);
      await pagina.evaluate(() => window.__fatiador.visualizador.enquadrar('frente'));
      await esperarCamera(pagina);
      await pagina.waitForTimeout(100);
      const cd2 = await caixa(0);
      const fPt = await naTela(pagina, [(cd2.min[0] + cd2.max[0]) / 2, cd2.min[1], (cd2.min[2] + cd2.max[2]) / 2]);
      // os avisos que sobem na tela podem ficar por cima do ponto: fecha antes de clicar
      await pagina.evaluate(() => document.querySelectorAll('.aviso-rapido').forEach((a) => a.remove()));
      await clicarNaPeca(pagina, fPt.x, fPt.y - 4);
      const mdd = await medidas(0);
      confere(Math.abs(mdd[2] - 10) < 1e-3 && Math.abs((await caixa(0)).min[2]) < 1e-4, `"Deitar pela face" (F): a face da frente vai para baixo (${JSON.stringify(md)} → ${JSON.stringify(mdd)})`);
      confere((await pagina.textContent('#conteudo-historico')).includes('Deitar pela face'), 'deitar entra no histórico');
      await pagina.keyboard.press('Escape');
      // argolas: arrastar a argola azul (Z) um quarto de volta
      await pagina.evaluate(() => window.__fatiador.visualizador.enquadrar('cima'));
      await esperarCamera(pagina);
      await pagina.keyboard.press('r');
      const temArgolas = await pagina.evaluate(() => !!window.__fatiador.visualizador.argolas);
      const ca = await caixa(0);
      const centroA = [0, 1, 2].map((e) => (ca.min[e] + ca.max[e]) / 2);
      const raioA = await pagina.evaluate(() => window.__fatiador.visualizador.argolas.userData.raio);
      // começa a 45° (longe das argolas X e Y, que de cima viram retas) e dá um quarto de volta
      const pa = await naTela(pagina, [centroA[0] + raioA * Math.SQRT1_2, centroA[1] + raioA * Math.SQRT1_2, centroA[2]]);
      const ct = await naTela(pagina, centroA);
      const r0 = Math.hypot(pa.x - ct.x, pa.y - ct.y);
      const a0 = Math.atan2(-(pa.y - ct.y), pa.x - ct.x);
      const md0 = await medidas(0);
      await pagina.mouse.move(pa.x, pa.y);
      await pagina.mouse.down();
      for (let k = 1; k <= 12; k++) {
        const ang = a0 + (k / 12) * (Math.PI / 2);
        await pagina.mouse.move(ct.x + r0 * Math.cos(ang), ct.y - r0 * Math.sin(ang));
      }
      await pagina.mouse.up();
      await pagina.waitForTimeout(TEMPO_DUPLO + 80);
      const md1 = await medidas(0);
      const rot = await pagina.evaluate(() => window.__fatiador.estado.historico.passos.at(-1).rotulo);
      confere(temArgolas && Math.abs(md1[0] - md0[1]) < 1e-3 && Math.abs(md1[1] - md0[0]) < 1e-3 && /Girar .* 90° em Z/.test(rot), `argolas (R): arrastar a azul gira 90° em Z (${rot})`);
      await pagina.screenshot({ path: join(RESULTADOS, 'pecas-girar-pc.png') });
      await pagina.keyboard.press('r');
      confere(erros.length === 0, 'sem erros no console (girar, tamanho, deitar)', erros.join(' | '));
      await contexto.close();

      // ---- S23 Ultra: tocar e arrastar com o dedo ----
      const s23 = await abrirApp(navegador, base, APARELHOS.s23);
      const pg = s23.pagina;
      await abrirModelo(pg, arq.cubosObj);
      await pg.evaluate(() => window.__fatiador.visualizador.enquadrar('iso'));
      await abrirAjustes(pg);
      await pg.waitForTimeout(350);
      await pg.locator('[data-pecas-modo]').first().tap();
      await pg.waitForTimeout(350);
      const naTelaS = (p) => pg.evaluate((p) => {
        const v = window.__fatiador.visualizador;
        const V = v.camera.position.constructor;
        const q = new V(p[0], p[1], p[2]).add(v.grupoModelo.position).project(v.camera);
        const r = v.renderer.domElement.getBoundingClientRect();
        return { x: r.left + (q.x + 1) / 2 * r.width, y: r.top + (1 - q.y) / 2 * r.height };
      }, p);
      const caixaS = (io) => pg.evaluate(async (io) => {
        const { caixaDoObjeto } = await import('./js/base/placas.js');
        return caixaDoObjeto(window.__fatiador.estado.malha, io);
      }, io);
      confere(await pg.evaluate(() => window.__fatiador.estado.pecas.ativo) && await visivelNaTela(pg, '#barra-pecas'), 'S23: "Mover peças" fecha a gaveta e mostra a barrinha das peças');
      let pequenos = await alvosPequenos(pg);
      confere(pequenos.length === 0, 'S23: botões da barrinha das peças com 44 px ou mais', pequenos.join(', '));
      let cg = await caixaS(0);
      let tg = await naTelaS([(cg.min[0] + cg.max[0]) / 2, (cg.min[1] + cg.max[1]) / 2, cg.max[2]]);
      await tocarNaPeca(pg, tg.x, tg.y);
      confere(JSON.stringify(await pg.evaluate(() => window.__fatiador.estado.pecas.escolhidas)) === '[0]', 'S23: tocar escolhe a peça');
      const cdp = await s23.contexto.newCDPSession(pg);
      const camA = await pg.evaluate(() => window.__fatiador.visualizador.camera.position.toArray());
      await arrastarDedos(cdp, [[tg.x, tg.y]], [[tg.x + 60, tg.y + 30]], 14);
      await pg.waitForTimeout(TEMPO_DUPLO + 80);
      await pg.waitForFunction(() => !window.__fatiador.estado.ocupado);
      const cg2 = await caixaS(0);
      const camB = await pg.evaluate(() => window.__fatiador.visualizador.camera.position.toArray());
      const andouS = Math.hypot(cg2.min[0] - cg.min[0], cg2.min[1] - cg.min[1]);
      confere(andouS > 5 && dist(camA, camB) < 1e-6, `S23: arrastar com o dedo move a peça (${andouS.toFixed(1)} mm) sem girar a vista`);
      // fora da peça, o dedo continua girando a vista
      const areaS = await pg.locator('#area-3d').boundingBox();
      await arrastarDedos(cdp, [[areaS.x + 30, areaS.y + areaS.height * 0.3]], [[areaS.x + 130, areaS.y + areaS.height * 0.3]], 10);
      await pg.waitForTimeout(TEMPO_DUPLO + 80);
      const camC = await pg.evaluate(() => window.__fatiador.visualizador.camera.position.toArray());
      confere(dist(camB, camC) > 1, 'S23: arrastar fora da peça gira a vista');
      // "＋" (somar) escolhe várias com toques
      await pg.locator('#barra-pecas [data-pecas-somar]').tap();
      cg = await caixaS(1);
      tg = await naTelaS([(cg.min[0] + cg.max[0]) / 2, (cg.min[1] + cg.max[1]) / 2, cg.max[2]]);
      await tocarNaPeca(pg, tg.x, tg.y);
      confere(JSON.stringify(await pg.evaluate(() => window.__fatiador.estado.pecas.escolhidas)) === '[0,1]', 'S23: com "＋" ligado, cada toque soma uma peça');
      await pg.locator('#barra-pecas [data-pecas-duplicar]').tap();
      await pg.waitForFunction(() => !window.__fatiador.estado.ocupado && window.__fatiador.estado.malha && window.__fatiador.estado.malha.objetos.length === 4, null, { timeout: 20000 });
      confere(true, 'S23: duplicar pela barrinha');
      // dois dedos: um na peça, o outro torcendo em volta dele gira na mesa
      await pg.evaluate(() => { window.__fatiador.estado.pecas.somar = false; window.__fatiador.pecas.escolher([1]); window.__fatiador.pecas.escalar([3, 1, 1]); window.__fatiador.visualizador.enquadrar('cima'); });
      await pg.waitForFunction(() => !window.__fatiador.visualizador.animando, null, { timeout: 3000 });
      const ct1 = await caixaS(1);
      const mdT0 = [ct1.max[0] - ct1.min[0], ct1.max[1] - ct1.min[1]];
      const q1 = await naTelaS([(ct1.min[0] + ct1.max[0]) / 2, (ct1.min[1] + ct1.max[1]) / 2, ct1.max[2]]);
      await toque(cdp, 'touchStart', [[q1.x, q1.y]]);
      await toque(cdp, 'touchStart', [[q1.x, q1.y], [q1.x + 40, q1.y]]);
      for (let k = 1; k <= 10; k++) {
        const ang = (k / 10) * (Math.PI / 2);
        await toque(cdp, 'touchMove', [[q1.x, q1.y], [q1.x + 40 * Math.cos(ang), q1.y - 40 * Math.sin(ang)]]);
      }
      await toque(cdp, 'touchEnd', []);
      await pg.waitForTimeout(TEMPO_DUPLO + 80);
      const ct2 = await caixaS(1);
      const mdT1 = [ct2.max[0] - ct2.min[0], ct2.max[1] - ct2.min[1]];
      const rotS = await pg.evaluate(() => window.__fatiador.estado.historico.passos.at(-1).rotulo);
      confere(Math.abs(mdT1[0] - mdT0[1]) < 1e-3 && Math.abs(mdT1[1] - mdT0[0]) < 1e-3 && /90° em Z/.test(rotS), `S23: dois dedos torcendo giram a peça na mesa (${rotS})`);
      await pg.screenshot({ path: join(RESULTADOS, 'pecas-s23.png') });
      confere(s23.erros.length === 0, 'S23: sem erros no console', s23.erros.join(' | '));
      await s23.contexto.close();
    }

    // ---------------- organizar: placas, adicionar, juntar, esconder, medir (etapa 1.10c) ----------------
    console.log('\n[organizar: placas, adicionar, juntar, esconder, medir]');
    if (rodar('organizar')) {
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      const info = () => pagina.evaluate(() => {
        const f = window.__fatiador, e = f.estado, m = e.malha;
        return { n: m.objetos.length, nomes: m.objetos.map((o) => o.nome), partes: m.objetos.map((o) => o.partes.length), placas: m.placas.map((p) => p.objetos), nomesPlacas: m.placas.map((p) => p.nome), escolhidas: [...e.pecas.escolhidas], ocultos: [...e.ocultos] };
      });
      const avisosSem = (tipos) => pagina.evaluate((tipos) => window.__fatiador.pecas.avisos().filter((a) => tipos.includes(a.tipo)).length, tipos);
      const caixa = (io) => pagina.evaluate(async (io) => {
        const { caixaDoObjeto } = await import('./js/base/placas.js');
        return caixaDoObjeto(window.__fatiador.estado.malha, io);
      }, io);

      await abrirModelo(pagina, arq.cubosObj);
      await pagina.setInputFiles('#entrada-adicionar', arq.conferencia);
      await pagina.waitForFunction(() => window.__fatiador.estado.malha && window.__fatiador.estado.malha.objetos.length > 2 && !window.__fatiador.estado.ocupado, null, { timeout: 60000 });
      let i = await info();
      const nConf = i.n - 2;
      confere(i.n > 2 && JSON.stringify(i.escolhidas) === JSON.stringify(Array.from({ length: nConf }, (_, k) => 2 + k)) && await avisosSem(['encosta', 'fora']) === 0,
        `"＋ Adicionar modelo": os ${nConf} objetos do 3MF entram juntos, num lugar livre, já escolhidos`, JSON.stringify(i));
      confere((await pagina.textContent('#conteudo-historico')).includes('Adicionar conferencia-pintura.3mf'), 'entra no histórico');
      let e = await estado(pagina);
      confere(e.pedacosNaTela > 0, 'a pintura fina do modelo adicionado aparece');
      await pagina.keyboard.press('Control+z');
      await esperarLivre(pagina);
      confere((await info()).n === 2, 'Ctrl+Z tira o modelo adicionado');
      await pagina.keyboard.press('Control+y');
      await esperarLivre(pagina);
      confere((await info()).n === 2 + nConf, 'Ctrl+Y põe de volta (o arquivo fica guardado no navegador)');
      // voltar ao começo e refazer tudo: reabre o original e relê o arquivo adicionado
      await pagina.evaluate(() => window.__fatiador.irPara(0));
      await esperarLivre(pagina);
      await pagina.evaluate(() => window.__fatiador.estado.historico.pontos.clear());
      await pagina.evaluate(() => window.__fatiador.irPara(window.__fatiador.estado.historico.passos.length));
      await esperarLivre(pagina);
      confere((await info()).n === 2 + nConf, 'refazer reabrindo o original relê o modelo adicionado');

      // juntar e separar
      await pagina.evaluate(() => { window.__fatiador.pecas.ligar(true); window.__fatiador.pecas.escolher([0, 1]); });
      await pagina.click('[data-pecas-juntar]');
      await esperarLivre(pagina);
      i = await info();
      confere(i.n === 1 + nConf && i.partes[0] === 2 && i.nomes[0] === 'Cubo grande', '"Juntar": os dois cubos viram um objeto com 2 partes', JSON.stringify(i));
      await pagina.click('[data-pecas-separar]');
      await esperarLivre(pagina);
      i = await info();
      confere(i.n === 2 + nConf && i.partes[0] === 1 && i.partes[1] === 1, '"Separar": cada parte volta a ser uma peça');

      // esconder e mostrar
      const topo = await pontoDoTopo(pagina, 0);
      await pagina.click('[data-ocultar="0"]');
      i = await info();
      const pego = await pagina.evaluate(([x, y]) => { const r = window.__fatiador.pecas.objetoNoPonto(x, y); return r && r.objeto; }, [topo.x, topo.y]);
      confere(JSON.stringify(i.ocultos) === '[0]' && pego !== 0 && (await pagina.textContent('#conteudo-modelo')).includes('Mostrar todas (1)'), '"Esconder" tira a peça da tela (e o toque passa por ela)');
      const baixado1 = await exportar(pagina, () => pagina.click('.topo .botao-exportar'));
      const relido1 = await ler3mf(baixado1.buffer, JSZip);
      confere(relido1.objetos.length === 2 + nConf, 'a peça escondida continua no 3MF');
      await pagina.click('[data-mostrar-todas]');
      confere((await info()).ocultos.length === 0, '"Mostrar todas" traz de volta');

      // placas: nova, ordem, nome e arrumar
      await pagina.click('[data-placa-nova]');
      await pagina.selectOption('.seletor-placa[data-objeto="0"]', '1');
      await pagina.waitForTimeout(50);
      i = await info();
      const antes = i.placas;
      await pagina.click('[data-placa-subir="1"]');
      await pagina.waitForTimeout(50);
      i = await info();
      confere(JSON.stringify(i.placas) === JSON.stringify([antes[1], antes[0]]), '↑ troca a placa 2 com a 1 (as peças vão junto)', JSON.stringify(i.placas));
      const dentro = await pagina.evaluate(async () => {
        const { caixaDoObjeto, origemPlaca } = await import('./js/base/placas.js');
        const m = window.__fatiador.estado.malha;
        return m.placas.every((pl, ip) => pl.objetos.every((io) => {
          const c = caixaDoObjeto(m, io), o = origemPlaca(ip, m.placas.length);
          return c.min[0] >= o[0] - 1e-3 && c.max[0] <= o[0] + 256 + 1e-3 && c.min[1] >= o[1] - 1e-3 && c.max[1] <= o[1] + 256 + 1e-3;
        }));
      });
      confere(dentro, 'cada peça continua dentro da placa dela');
      await pagina.click('[data-placa-nome="0"]');
      await pagina.waitForSelector('#dialogo-nome[open]');
      await pagina.fill('#nome-valor', 'Cubo sozinho');
      await pagina.click('#nome-ok');
      i = await info();
      confere(i.nomesPlacas[0] === 'Cubo sozinho' && (await pagina.textContent('#conteudo-modelo')).includes('Cubo sozinho'), '"Nome" dá nome à placa');
      // bagunça: tudo no mesmo ponto da placa 2; "Arrumar" separa
      await pagina.evaluate(async () => {
        const f = window.__fatiador, m = f.estado.malha;
        const { caixaDoObjeto, origemPlaca } = await import('./js/base/placas.js');
        const { translacao } = await import('./js/base/pecas.js');
        for (const io of m.placas[1].objetos) {
          const c = caixaDoObjeto(m, io), o = origemPlaca(1, m.placas.length);
          f.pecas.transformar('mover', { objetos: [io], T: translacao([o[0] + 128 - c.min[0], o[1] + 128 - c.min[1], 0]) });
        }
      });
      confere(await avisosSem(['encosta']) > 0, 'peças amontoadas: aviso de encostar');
      await pagina.click('[data-placa-arrumar="1"]');
      await pagina.waitForTimeout(50);
      confere(await avisosSem(['encosta', 'fora']) === 0, '"Arrumar" a placa: nenhuma peça encostando nem fora da mesa');
      const baixado2 = await exportar(pagina, () => pagina.click('.topo .botao-exportar'));
      const relido2 = await ler3mf(baixado2.buffer, JSZip);
      confere(relido2.placas.length === 2 && relido2.placas[0].nome === 'Cubo sozinho', 'o 3MF sai com o nome da placa');

      // régua de medir: dois toques no topo do cubo grande
      await pagina.click('[data-acao="medir"]');
      const cg = await caixa(0);
      await pagina.evaluate(() => window.__fatiador.visualizador.enquadrar('cima'));
      await esperarCamera(pagina);
      await pagina.evaluate(async () => {
        const f = window.__fatiador, m = f.estado.malha;
        const { caixaDoObjeto } = await import('./js/base/placas.js');
        const c = caixaDoObjeto(m, 0);
        f.visualizador.enquadrarCaixa(c.min, c.max);
      });
      await esperarCamera(pagina);
      await pagina.evaluate(() => document.querySelectorAll('.aviso-rapido').forEach((a) => a.remove()));
      const a1 = await naTela(pagina, [cg.min[0] + 1, cg.min[1] + 1, cg.max[2]]);
      const a2 = await naTela(pagina, [cg.max[0] - 1, cg.min[1] + 1, cg.max[2]]);
      await clicarNaPeca(pagina, a1.x, a1.y);
      await clicarNaPeca(pagina, a2.x, a2.y);
      const mm = await pagina.evaluate(() => Number(document.getElementById('medida-texto').dataset.mm));
      const esperado = cg.max[0] - cg.min[0] - 2;
      confere(Math.abs(mm - esperado) < 0.3 && await visivelNaTela(pagina, '#barra-medida'), `"Medir": dois toques dão a distância (${mm.toFixed(2)} mm, esperado ${esperado.toFixed(2)})`);
      await pagina.keyboard.press('Escape');
      confere(!(await visivelNaTela(pagina, '#barra-medida')), 'Esc para de medir');
      await pagina.screenshot({ path: join(RESULTADOS, 'organizar-pc.png') });

      // .lyke com o modelo adicionado: abre em outro navegador (contexto limpo) igual
      const [dl] = await Promise.all([pagina.waitForEvent('download'), pagina.click('#menu-arquivo [data-acao="baixar-projeto"]')]);
      const caminhoLyke = join(RESULTADOS, `organizar-${dl.suggestedFilename()}`);
      await dl.saveAs(caminhoLyke);
      const nFinal = (await info()).n;
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();
      const outro = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await outro.pagina.setInputFiles('#entrada-arquivo', caminhoLyke);
      await outro.pagina.waitForFunction(() => window.__fatiador.estado.malha && !window.__fatiador.estado.ocupado, null, { timeout: 60000 });
      const n2 = await outro.pagina.evaluate(() => window.__fatiador.estado.malha.objetos.length);
      confere(n2 === nFinal, `o .lyke abre em outro aparelho com o modelo adicionado (${n2} peças)`);
      await outro.pagina.evaluate(() => window.__fatiador.irPara(0));
      await outro.pagina.waitForFunction(() => !window.__fatiador.estado.ocupado);
      await outro.pagina.evaluate(() => window.__fatiador.irPara(window.__fatiador.estado.historico.passos.length));
      await outro.pagina.waitForFunction(() => !window.__fatiador.estado.ocupado);
      const n3 = await outro.pagina.evaluate(() => window.__fatiador.estado.malha.objetos.length);
      confere(n3 === nFinal, 'e lá o desfazer/refazer também acha o arquivo adicionado');
      confere(outro.erros.length === 0, 'sem erros no console (outro aparelho)', outro.erros.join(' | '));
      await outro.contexto.close();
    }

    // ---------------- tablet ----------------
    console.log('\n[tablet]');
    // ---------------- cor lida na imagem original (etapa 3.3a) ----------------
    if (rodar('cor da imagem')) {
      console.log('\n[cor da imagem]');
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await testarCorDaImagem(pagina);
      confere(erros.length === 0, 'cor da imagem: sem erros no console', erros.join(' | '));
      await contexto.close();
    }

    // ---------------- cor suave (etapa 1.9) ----------------
    console.log('\n[cor suave: modelos coloridos]');
    if (rodar('cor suave')) {
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      const pasta = join(RAIZ, 'testes', 'gerados', 'coloridos');
      await mkdir(pasta, { recursive: true });
      const coloridos = await gerarColoridos();
      for (const [n, b] of Object.entries(coloridos)) await writeFile(join(pasta, n), b);
      /** Pixels de cada tom na tela (a peça colorida aparece?). */
      const tons = () => pagina.evaluate(() => {
        const v = window.__fatiador.visualizador;
        const gl = v.renderer.getContext();
        v.renderer.render(v.cena, v.camera);
        const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
        const px = new Uint8Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
        const r = { azul: 0, vermelho: 0, amarelo: 0, preto: 0, branco: 0 };
        for (let i = 0; i < w * h; i += 7) {
          const R = px[i * 4], G = px[i * 4 + 1], B = px[i * 4 + 2];
          if (B > 120 && B > R + 50) r.azul++;
          else if (R > 120 && G < 90 && B < 90) r.vermelho++;
          else if (R > 150 && G > 110 && B < 70) r.amarelo++;
          else if (R < 90 && G < 90 && B < 90 && R > 40) r.preto++; // (o fundo da tela é mais escuro)
          else if (R > 170 && G > 170 && B > 170) r.branco++;
        }
        return r;
      });
      const info = () => pagina.evaluate(() => {
        const e = window.__fatiador.estado;
        return {
          cor: e.malha && e.malha.corSuave ? e.malha.corSuave.length : 0,
          tri: e.malha ? e.malha.indices.length / 3 : 0,
          telaCores: e.tela && e.tela.cores ? e.tela.cores.length : 0,
          secao: !!document.getElementById('info-cor-suave'),
          medidas: document.getElementById('info-medidas')?.textContent || '',
        };
      });
      let ms = await abrirModelo(pagina, join(pasta, 'degrade.glb'));
      let i = await info();
      confere(i.cor === i.tri * 9 && i.telaCores > 0, `GLB com cor por vértice abre com a cor (${(ms / 1000).toFixed(1)} s)`, JSON.stringify(i));
      confere(/40 × 40 × 40 mm/.test(i.medidas), 'GLB em metros vira mm (40 × 40 × 40 mm)', i.medidas);
      confere(i.secao, 'seção "Cor do modelo" nas propriedades');
      await pagina.evaluate(() => window.__fatiador.visualizador.enquadrar('frente'));
      await pagina.waitForTimeout(100);
      let t = await tons();
      confere(t.azul > 200 && t.vermelho > 5, 'a faixa azul e a bochecha vermelha aparecem na tela', JSON.stringify(t));
      await pagina.screenshot({ path: join(RESULTADOS, 'cor-degrade.png') });
      await pagina.click('#mostrar-pintura');
      await pagina.waitForTimeout(150);
      const sem = await tons();
      confere(sem.azul < t.azul / 10, '"Mostrar a cor do modelo" desligado: peça na cor do filamento', JSON.stringify(sem));
      await pagina.click('#mostrar-pintura');
      await pagina.waitForTimeout(150);

      // varinha com tolerância (1.9b): toque no meio do degradê da faixa, de frente
      await pagina.click('#trilho [data-lado="ajustes"]');
      confere(await pagina.isVisible('#sel-tolerancia'), 'régua de tolerância aparece no modelo colorido');
      await pagina.fill('#sel-tolerancia', '36');
      await pagina.dispatchEvent('#sel-tolerancia', 'change');
      const pt = await naTela(pagina, [0, -20, 20]);
      await clicarNaPeca(pagina, pt.x, pt.y);
      const selInfo = () => pagina.evaluate(() => {
        const f = window.__fatiador, e = f.estado;
        return {
          area: e.sel.resumo ? e.sel.resumo.area : 0,
          pedacos: e.sel.resumo ? e.sel.resumo.pedacos : 0,
          passos: e.historico.passos.length,
          rotulo: e.historico.passos.at(-1)?.rotulo || '',
          destaque: f.visualizador.bytesSelecao || 0,
          amostra: document.getElementById('sel-cor-tocada')?.textContent || '',
        };
      });
      const s1 = await selInfo();
      confere(s1.area > 700 && s1.area < 1100 && s1.pedacos > 0, `varinha com tolerância 36 % pega a frente da faixa (só faces visíveis) (${Math.round(s1.area)} mm², ${s1.pedacos} triângulos cortados na linha da cor)`, JSON.stringify(s1));
      confere(/tolerância 36 %/.test(s1.rotulo) && /Cor tocada: #/.test(s1.amostra), 'histórico e amostra mostram a cor tocada e a tolerância', JSON.stringify(s1));
      await pagina.fill('#sel-tolerancia', '8');
      await pagina.dispatchEvent('#sel-tolerancia', 'change');
      await pagina.waitForTimeout(150);
      const s2 = await selInfo();
      confere(s2.area < s1.area / 2 && s2.passos === s1.passos && /tolerância 8 %/.test(s2.rotulo), 'mexer na régua refaz a última varinha (sem passo novo)', JSON.stringify(s2));
      await pagina.screenshot({ path: join(RESULTADOS, 'cor-varinha.png') });

      // 1.9c: pintar a seleção (divide na linha da cor) e exportar
      await pagina.fill('#sel-tolerancia', '36');
      await pagina.dispatchEvent('#sel-tolerancia', 'change');
      await pagina.waitForTimeout(100);
      const areaSel = (await selInfo()).area;
      await pagina.click('[data-pintar]');
      await esperarLivre(pagina);
      const pintado = await pagina.evaluate(() => {
        const e = window.__fatiador.estado, m = e.malha;
        const r = m.pinturaCor && m.pinturaCor.resumo;
        return {
          area2: r ? r.partes.reduce((s, p) => s + p.areas[2], 0) : 0,
          filamentos: m.filamentos.map((f) => f.cor),
          passo: e.historico.passos.at(-1).rotulo,
          faixas2: e.tela && e.tela.faixas ? e.tela.faixas.filter((f) => f.estado === 2).length : 0,
        };
      });
      confere(Math.abs(pintado.area2 - areaSel) < areaSel * 0.01 && pintado.filamentos.length === 2 && /Pintar/.test(pintado.passo) && pintado.faixas2 > 0,
        `"Pintar seleção": vira pintura no filamento 2 (novo, ${pintado.filamentos[1]}) com a área da seleção`, JSON.stringify({ ...pintado, areaSel }));
      await pagina.screenshot({ path: join(RESULTADOS, 'cor-pintada.png') });
      const baixado = await exportar(pagina, () => pagina.click('.topo .botao-exportar'));
      const zip3mf = await JSZip.loadAsync(baixado.buffer);
      const cfg = JSON.parse(await zip3mf.file('Metadata/project_settings.config').async('string'));
      const xml = await zip3mf.file('3D/3dmodel.model').async('string');
      confere(cfg.filament_colour.length === 2 && cfg.filament_colour[1] === pintado.filamentos[1] && /paint_color="8"/.test(xml), '3MF exportado: 2 filamentos com a cor nova e a pintura (paint_color)', JSON.stringify(cfg.filament_colour));
      await pagina.keyboard.press('Control+z');
      await esperarLivre(pagina);
      confere(await pagina.evaluate(() => !window.__fatiador.estado.malha.pinturaCor), 'Ctrl+Z desfaz a pintura');
      // separar (incrustação) a mesma seleção: camada no filamento novo, com o contorno da cor
      await pagina.keyboard.press('Control+z'); // (volta a seleção da varinha)
      await esperarLivre(pagina);
      await pagina.keyboard.press('Control+y');
      await esperarLivre(pagina);
      await pagina.click('[data-incrustar]');
      await esperarLivre(pagina);
      const sep = await pagina.evaluate(() => {
        const m = window.__fatiador.estado.malha;
        return { partes: m.objetos[0].partes.map((p) => `${p.nome}:${p.extrusora}`), filamentos: m.filamentos.length, tela: !!window.__fatiador.estado.tela.cores };
      });
      confere(sep.partes.length === 2 && /:2$/.test(sep.partes[1]) && sep.filamentos === 2 && sep.tela, '"Separar seleção" num modelo colorido: camada no filamento novo e a cor continua na tela', JSON.stringify(sep));
      await pagina.screenshot({ path: join(RESULTADOS, 'cor-separada.png') });
      await pagina.keyboard.press('Control+z');
      await esperarLivre(pagina);
      await pagina.keyboard.press('Control+d');
      await pagina.waitForTimeout(100);

      // GLB de 1,8 m: o app pergunta a medida e escala (passo "Tamanho" do histórico)
      await pagina.setInputFiles('#entrada-arquivo', join(pasta, 'grande.glb'));
      await pagina.waitForSelector('#dialogo-tamanho[open]', { timeout: 60000 });
      confere(/1\.800 × 1\.800 × 1\.800 mm/.test(await pagina.textContent('#tam-texto')), 'GLB de 1,8 m: o app pergunta a medida', await pagina.textContent('#tam-texto'));
      await pagina.fill('#tam-medida', '120');
      await pagina.click('#tam-usar');
      await pagina.waitForFunction(() => /120 × 120 × 120 mm/.test(document.getElementById('info-medidas')?.textContent || '') && !window.__fatiador.estado.ocupado, null, { timeout: 60000 });
      const passos = await pagina.evaluate(() => window.__fatiador.estado.historico.passos.map((x) => x.rotulo));
      confere(passos.some((x) => /Tamanho: maior medida 120 mm/.test(x)), 'vira o passo "Tamanho" no histórico', JSON.stringify(passos));
      confere((await info()).telaCores > 0, 'a cor continua depois de mudar o tamanho');
      await pagina.keyboard.press('Control+z');
      await pagina.waitForFunction(() => /1\.800 ×/.test(document.getElementById('info-medidas')?.textContent || '') && !window.__fatiador.estado.ocupado, null, { timeout: 60000 });
      confere(true, 'Ctrl+Z volta ao tamanho de antes');

      ms = await abrirModelo(pagina, join(pasta, 'rosto.glb'));
      i = await info();
      confere(i.tri > 2000, `GLB com textura: a superfície é dividida onde a imagem muda (${i.tri} triângulos, ${(ms / 1000).toFixed(1)} s)`);
      await pagina.evaluate(() => window.__fatiador.visualizador.enquadrar('cima'));
      await pagina.waitForTimeout(100);
      t = await tons();
      confere(t.amarelo > 500 && t.preto > 30 && t.vermelho > 10, 'rosto: fundo amarelo, olhos pretos e boca vermelha na tela', JSON.stringify(t));
      await pagina.screenshot({ path: join(RESULTADOS, 'cor-rosto.png') });

      await abrirModelo(pagina, join(pasta, 'degrade-draco.glb'));
      i = await info();
      confere(i.cor > 0, 'GLB comprimido com Draco abre (decodificador do CDN)', JSON.stringify(i));
      await abrirModelo(pagina, join(pasta, 'degrade-meshopt.glb'));
      confere((await info()).cor > 0, 'GLB comprimido com meshopt abre');
      await abrirModelo(pagina, join(pasta, 'degrade.ply'));
      confere((await info()).cor > 0, 'PLY colorido abre');
      await abrirModelo(pagina, join(pasta, 'rosto-obj.zip'));
      confere((await info()).tri > 2000, '.zip com OBJ + MTL + imagem abre com a textura');
      // os três arquivos escolhidos juntos viram um .zip
      const zip = await JSZip.loadAsync(coloridos['rosto-obj.zip']);
      const tres = [];
      for (const n of ['modelo/rosto.obj', 'modelo/rosto.mtl', 'modelo/textura_rosto.png']) {
        tres.push({ name: n.split('/').pop(), mimeType: 'application/octet-stream', buffer: Buffer.from(await zip.file(n).async('uint8array')) });
      }
      await pagina.setInputFiles('#entrada-arquivo', tres);
      await esperarCarregar(pagina, 'rosto.zip');
      i = await info();
      confere(i.tri > 2000 && i.cor > 0, 'OBJ + MTL + imagem escolhidos juntos abrem com a textura', JSON.stringify(i));
      // o projeto guarda o .zip: desfazer/refazer reabre igual
      const base0 = await pagina.evaluate(() => window.__fatiador.estado.projeto.base);
      confere(/\.zip$/.test(base0.nome) && base0.textura && base0.textura.limite > 0, 'o projeto guarda os arquivos juntos (.zip) e o limite da textura', JSON.stringify(base0));
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();

      // S23 Ultra: o mesmo GLB com textura, com mais detalhe (aparelho forte)
      const cel = await abrirApp(navegador, base, APARELHOS.s23);
      await abrirModelo(cel.pagina, join(pasta, 'rosto.glb'));
      const ic = await cel.pagina.evaluate(() => {
        const e = window.__fatiador.estado;
        return { cor: !!e.malha.corSuave, tela: !!(e.tela && e.tela.cores), limite: e.projeto.base.textura.limite };
      });
      confere(ic.cor && ic.tela && ic.limite === 3000000, 'S23 Ultra: GLB com textura abre com a cor (limite de textura do aparelho forte)', JSON.stringify(ic));
      await cel.pagina.screenshot({ path: join(RESULTADOS, 'cor-rosto-celular.png') });
      confere(cel.erros.length === 0, 'S23: sem erros no console', cel.erros.join(' | '));
      await cel.contexto.close();
    }

    if (rodar('desenho da sola')) {
      console.log('\n[desenho da sola em cor]');
      const arquivos = { pintada: await gravarModeloDeTeste(soladoPintado(), 'sola_pintada.3mf'), sulcos: await gravarModeloDeTeste(solado(comSulcos()), 'sola_sulcos.3mf') };
      for (const [chave, toque] of [['pc4gb', false], ['s23', true]]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS[chave]);
        await testarDesenhoDaSola(pagina, APARELHOS[chave].nome, arquivos, { toque });
        confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
        await contexto.close();
      }
    }

    if (rodar('menos cliques')) {
      console.log('\n[menos cliques: do modelo com textura aos filamentos]');
      const pasta = join(RAIZ, 'testes', 'gerados', 'menos-cliques');
      await mkdir(pasta, { recursive: true });
      const rosto = join(pasta, 'rosto.glb');
      await writeFile(rosto, (await gerarColoridos())['rosto.glb']);
      const arquivos = { rosto, pote: await gravarModeloDeTeste(peca(pote(), 'Pote'), 'menos_cliques_pote.3mf'), estragado: await gravarModeloDeTeste(cuboPintadoEstragado(), 'menos_cliques_estragado.3mf') };
      for (const [chave, toque] of [['pc4gb', false], ['s23', true]]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS[chave]);
        await testarMenosCliques(pagina, APARELHOS[chave].nome, arquivos, { toque });
        if (toque) {
          const pequenos = await alvosPequenos(pagina);
          confere(pequenos.length === 0, 'S23: botões com 44 px ou mais', pequenos.join(', '));
        }
        confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
        await contexto.close();
      }
    }

    if (rodar('consertar')) {
      console.log('\n[consertar malha]');
      const arquivos = {
        pintado: await gravarModeloDeTeste(cuboPintadoEstragado(), 'reparo_pintado.3mf'),
        pedacos: await gravarModeloDeTeste(bolaEmPedacos(), 'reparo_pedacos.3mf'),
        boneco: await gravarModeloDeTeste(bonecoPicado(), 'reparo_boneco_picado.3mf'),
        cubos: await gravarModeloDeTeste(juntarObjetos([
          { geo: cuboGrade(20, 6, [0, 0, 0]), nome: 'A' }, { geo: cuboGrade(20, 6, [10, 10, 10]), nome: 'B' },
        ]), 'forte_cubos.3mf'),
        aspera: await gravarModeloDeTeste(bolaComRuido(), 'alisar_bola_aspera.3mf'),
        fina: await gravarModeloDeTeste(peca(bola(10, [0, 0, 10], 400, 300), 'Bola fina'), 'simplificar_bola_fina.3mf'),
        rosto: await (async () => {
          const pasta = join(RAIZ, 'testes', 'gerados', 'coloridos');
          await mkdir(pasta, { recursive: true });
          const caminho = join(pasta, 'rosto.glb');
          await writeFile(caminho, (await gerarColoridos())['rosto.glb']);
          return caminho;
        })(),
        capa: await gravarModeloDeTeste(peca(capa(), 'Capa'), 'reparo_capa.3mf'),
        pote: await gravarModeloDeTeste(peca(pote(), 'Pote'), 'tampar_pote.3mf'),
        placa: await gravarModeloDeTeste((() => {
          const g = cuboGrade(20, 4);
          for (let i = 2; i < g.posicoes.length; i += 3) g.posicoes[i] *= 0.3 / 20;
          return peca(g, 'Placa fina');
        })(), 'espessura_placa_fina.3mf'),
      };
      for (const [chave, toque] of [['pc4gb', false], ['s23', true]]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS[chave]);
        await testarConserto(pagina, APARELHOS[chave].nome, arquivos, { toque });
        await testarPartesEEspessura(pagina, APARELHOS[chave].nome, arquivos, { toque });
        await testarConsertoForte(pagina, APARELHOS[chave].nome, arquivos, { toque });
        await testarAlisar(pagina, APARELHOS[chave].nome, arquivos, { toque });
        await testarSimplificar(pagina, APARELHOS[chave].nome, arquivos, { toque });
        await testarCores(pagina, APARELHOS[chave].nome, arquivos, { toque });
        await testarTampar(pagina, APARELHOS[chave].nome, arquivos, { toque });
        if (toque) {
          const pequenos = await alvosPequenos(pagina);
          confere(pequenos.length === 0, 'S23: botões do conserto com 44 px ou mais', pequenos.join(', '));
        }
        confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
        await contexto.close();
      }
    }

    // --- modo Pintar (bloco 3.1) ----------------------------------------------
    if (rodar('pintar no PC') || rodar('pintar no S23') || rodar('pintar boneco')) {
      console.log('\nModo Pintar: pincel, borracha, balde e espelho');
      const estadoTinta = (pg) => pg.evaluate(async () => {
        const { analisar } = await import('./js/base/io/pintura-bambu.js');
        const f = window.__fatiador, m = f.estado.malha, c = m.pinturaCor, r = c && c.resumo;
        let finos = 0;
        if (c) for (let t = 0; t + 1 < c.inicio.length; t++) if (c.inicio[t + 1] - c.inicio[t] > 2 && analisar(c.codigos, c.inicio[t], c.inicio[t + 1])) finos++;
        const areas = {};
        if (r) for (const p of r.partes) p.areas.forEach((a, e) => { if (e > 0 && a > 0) areas[e] = (areas[e] || 0) + a; });
        return {
          ativo: f.estado.tinta.ativo, ferramenta: f.estado.tinta.ferramenta, filamento: f.estado.tinta.filamento, tamanho: f.estado.tinta.tamanho,
          areas, finos, posicao: f.estado.historico.posicao, passos: f.estado.historico.passos.map((p) => p.rotulo),
          cores: f.visualizador.coresNaTela().map((x) => x.cor), previa: f.visualizador.previaTinta ? f.visualizador.previaTinta.n : 0,
          remendo: f.estado.remendo ? f.estado.remendo.pedacos : 0, camera: f.visualizador.camera.position.toArray().join(),
          pintados: m.trianguloPintados || 0, barra: !document.getElementById('barra-tinta').hidden, barraSel: !document.getElementById('barra-selecao').hidden,
        };
      });
      const tracoMouse = async (pg, pontos, meio = null) => {
        await pg.evaluate(() => document.querySelectorAll('.aviso-rapido').forEach((x) => x.remove()));
        await pg.mouse.move(pontos[0].x, pontos[0].y);
        await pg.mouse.down();
        for (const p of pontos.slice(1)) await pg.mouse.move(p.x, p.y, { steps: 8 });
        const r = meio ? await meio() : null;
        await pg.mouse.up();
        await pg.waitForTimeout(80);
        await esperarLivre(pg);
        return r;
      };

      let r;
      if (rodar('pintar no PC')) {
      // --- PC de 4 GB: cubo de 10 mm (faces enormes) ---
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      await abrirModelo(pagina, arq.cuboTexto);
      await pagina.evaluate(() => window.__fatiador.visualizador.enquadrar('frente'));
      await pagina.waitForTimeout(200);
      await pagina.keyboard.press('t');
      await pagina.waitForTimeout(400);
      r = await estadoTinta(pagina);
      await pagina.click('#recolher-painel');
      confere(await visivelNaTela(pagina, '#barra-tinta') && await pagina.evaluate(() => document.getElementById('barra-tinta').getBoundingClientRect().height < 60), 'painel recolhido no PC: a barra do Pintar aparece e cabe numa linha');
      await pagina.click('#trilho [data-lado="ajustes"]');
      confere(r.ativo && r.barra && !r.barraSel && r.ferramenta === 'pincel', 'T liga o modo Pintar: barra do Pintar no lugar da barra da seleção');
      confere(r.filamento === 2, `já vem num filamento que não é o da peça (${r.filamento})`);
      const lo = await pagina.evaluate(() => window.__fatiador.estado.caixa.min);
      const pt = (x, z, y = 0) => naTela(pagina, [lo[0] + x, lo[1] + y, lo[2] + z]);
      await pagina.click('#conteudo-tinta [data-tinta-filamento="3"]');
      const cam0 = r.camera;
      const meio = await tracoMouse(pagina, [await pt(3, 5), await pt(7, 5)], () => estadoTinta(pagina));
      r = await estadoTinta(pagina);
      confere(meio.previa > 3 && !meio.areas[3], `durante o traço, só a prévia leve (${meio.previa} discos)`);
      confere(Math.abs(r.areas[3] - (Math.PI * 4 + 16)) < 1.2, `traço de 4 mm com pontas redondas: ${r.areas[3] && r.areas[3].toFixed(1)} mm² (esperado 28,6)`);
      confere(r.finos > 0 && r.previa === 0 && r.camera === cam0, 'borda lisa (pintura fina), prévia some ao soltar e a vista não gira');
      confere(r.posicao === 1 && /Pincel, filamento 3/.test(r.passos[0]), 'um traço = um passo no histórico');
      const cor3 = await pagina.evaluate(async () => (await import('./js/base/projeto.js')).corDoFilamento(window.__fatiador.estado.malha, 3));
      confere(r.cores.includes(cor3), `a cor do filamento 3 aparece na tela (${r.cores.join(' ')})`);
      await pagina.screenshot({ path: join(RESULTADOS, 'pintar-pc.png') });
      await tracoMouse(pagina, [await pt(3, 5), await pt(7, 5)]);
      r = await estadoTinta(pagina);
      confere(r.posicao === 1, 'passar de novo no mesmo lugar não cria passo');

      // borracha
      await pagina.keyboard.press('e');
      const antes = r.areas[3];
      await tracoMouse(pagina, [await pt(3, 5)]);
      r = await estadoTinta(pagina);
      confere(r.ferramenta === 'borracha' && r.areas[3] < antes - 6 && r.areas[3] > antes - 13, `a borracha tira só onde passa (${antes.toFixed(1)} → ${r.areas[3].toFixed(1)} mm²)`);
      await pagina.keyboard.press('Control+z');
      await esperarLivre(pagina);
      r = await estadoTinta(pagina);
      confere(Math.abs(r.areas[3] - antes) < 1e-6 && r.posicao === 1, 'Ctrl+Z desfaz a borracha');
      await pagina.keyboard.press('Control+z');
      await esperarLivre(pagina);
      r = await estadoTinta(pagina);
      confere(!r.areas[3] && !r.cores.includes(cor3), 'Ctrl+Z desfaz o traço (também na tela)');
      await pagina.keyboard.press('Control+y');
      await esperarLivre(pagina);
      r = await estadoTinta(pagina);
      confere(Math.abs(r.areas[3] - antes) < 1e-6 && r.cores.includes(cor3), 'Ctrl+Y refaz igual');

      // grudar nas quinas: vista em que aparecem a frente e o lado
      await pagina.evaluate(() => { const f = window.__fatiador; f.irPara(0); f.visualizador.enquadrar('iso'); f.tinta.opcoes({ ferramenta: 'pincel' }); });
      await esperarLivre(pagina);
      const foraDaFrente = () => pagina.evaluate(async (y0) => {
        const f = window.__fatiador, m = f.estado.malha, c = m.pinturaCor;
        let n = 0;
        for (let t = 0; t < m.indices.length / 3; t++) if (c && c.inicio[t + 1] > c.inicio[t] && [0, 1, 2].some((k) => Math.abs(m.posicoes[m.indices[t * 3 + k] * 3 + 1] - y0) > 1e-3)) n++;
        return n;
      }, lo[1]);
      await tracoMouse(pagina, [await pt(5, 9.5)]);
      confere(await foraDaFrente() > 0, 'perto da quina, sem a opção, a tinta dobra para a face de cima');
      await pagina.keyboard.press('Control+z');
      await esperarLivre(pagina);
      await pagina.evaluate(() => document.getElementById('tinta-quinas').click());
      await tracoMouse(pagina, [await pt(5, 9.5)]);
      r = await estadoTinta(pagina);
      confere(await foraDaFrente() === 0 && r.pintados > 0, '"Grudar nas quinas": a tinta para na quina');
      await pagina.evaluate(() => window.__fatiador.tinta.opcoes({ quinas: false }));

      // exportar e reabrir
      const [baixado] = await Promise.all([pagina.waitForEvent('download'), pagina.keyboard.press('Control+e')]);
      const caminho3mf = join(RESULTADOS, 'pintado.3mf');
      await baixado.saveAs(caminho3mf);
      r = await estadoTinta(pagina);
      await abrirModelo(pagina, caminho3mf);
      const r2 = await estadoTinta(pagina);
      confere(Object.keys(r2.areas).join() === Object.keys(r.areas).join() && Object.keys(r.areas).every((e) => Math.abs(r.areas[e] - r2.areas[e]) < 0.01), `3MF exportado e reaberto com a mesma pintura (${JSON.stringify(r2.areas)})`);

      // --- balde ---
      await abrirModelo(pagina, arq.cuboTexto);
      await pagina.evaluate(() => { const f = window.__fatiador; f.visualizador.enquadrar('frente'); return f.tinta.ligar(true); });
      await pagina.keyboard.press('k');
      await pagina.click('#conteudo-tinta [data-tinta-filamento="2"]');
      await pagina.click('#conteudo-tinta [data-tinta-alcance="quina"]');
      const centro = await pt(5, 5);
      await pagina.evaluate(() => document.querySelectorAll('.aviso-rapido').forEach((x) => x.remove()));
      await pagina.mouse.move(centro.x, centro.y);
      await pagina.waitForTimeout(250);
      let destaque = await pagina.evaluate(() => window.__fatiador.visualizador.triangulosDestacados());
      r = await estadoTinta(pagina);
      confere(destaque === 2 && r.posicao === 0, `balde: a face aparece destacada antes de pintar (${destaque} triângulos)`);
      await pagina.mouse.click(centro.x, centro.y);
      await pagina.waitForTimeout(150);
      await esperarLivre(pagina);
      r = await estadoTinta(pagina);
      confere(Math.abs((r.areas[2] || 0) - 100) < 0.01 && /Balde, filamento 2/.test(r.passos[0]), `balde até a quina enche a face (${r.areas[2]} mm²)`);
      destaque = await pagina.evaluate(() => window.__fatiador.visualizador.triangulosDestacados());
      confere(destaque === 0, 'o destaque some depois de pintar');
      await pagina.click('#conteudo-tinta [data-tinta-filamento="4"]');
      await pagina.click('#conteudo-tinta [data-tinta-alcance="cor"]');
      await pagina.mouse.click(centro.x, centro.y);
      await pagina.waitForTimeout(150);
      await esperarLivre(pagina);
      r = await estadoTinta(pagina);
      confere(!r.areas[2] && Math.abs(r.areas[4] - 100) < 0.01, 'balde na mesma cor troca só a região daquela cor');
      await pagina.click('#conteudo-tinta [data-tinta-alcance="solta"]');
      await pagina.mouse.click(centro.x, centro.y);
      await pagina.waitForTimeout(150);
      await esperarLivre(pagina);
      r = await estadoTinta(pagina);
      confere(Math.abs(r.areas[4] - 600) < 0.01, 'balde na peça solta pinta todos os lados');
      const camB = r.camera;
      await pagina.mouse.move(centro.x, centro.y);
      await pagina.mouse.down();
      await pagina.mouse.move(centro.x + 80, centro.y + 20, { steps: 5 });
      await pagina.mouse.up();
      r = await estadoTinta(pagina);
      confere(r.camera !== camB && r.posicao === 3, 'com o balde, arrastar gira a vista e não pinta');
      for (let k = 0; k < 3; k++) { await pagina.keyboard.press('Control+z'); await esperarLivre(pagina); }
      r = await estadoTinta(pagina);
      confere(r.posicao === 0 && r.pintados === 0, 'Ctrl+Z desfaz os três baldes');
      await pagina.screenshot({ path: join(RESULTADOS, 'pintar-balde.png') });

      // --- conta-gotas (3.2a) ---
      const tocar = async (p) => { await pagina.mouse.click(p.x, p.y); await pagina.waitForTimeout(150); await esperarLivre(pagina); };
      await pagina.keyboard.press('b');
      await pagina.click('#conteudo-tinta [data-tinta-filamento="3"]');
      await tracoMouse(pagina, [await pt(3, 5)]);
      await pagina.click('#conteudo-tinta [data-tinta-filamento="2"]');
      await pagina.keyboard.press('i');
      r = await estadoTinta(pagina);
      confere(r.ferramenta === 'gotas' && await pagina.evaluate(() => !document.querySelector('#conteudo-tinta #tinta-espelho')), 'I liga o conta-gotas (sem as opções do pincel)');
      await pagina.screenshot({ path: join(RESULTADOS, 'pintar-gotas.png') });
      await tocar(await pt(3, 5));
      r = await estadoTinta(pagina);
      confere(r.filamento === 3 && r.ferramenta === 'pincel' && r.posicao === 1, `conta-gotas na pintura pega o filamento 3 e volta para o pincel, sem criar passo (${r.filamento}, ${r.ferramenta})`);
      await pagina.keyboard.press('k');
      await pagina.click('#fita [data-ferramenta="gotas"]');
      await tocar(await pt(8, 8));
      r = await estadoTinta(pagina);
      confere(r.filamento === 1 && r.ferramenta === 'balde' && r.posicao === 1, 'conta-gotas fora da pintura pega a cor da peça e volta para o balde');
      await pagina.click('#conteudo-tinta [data-tinta-filamento="2"]');
      await pagina.keyboard.press('Control+z');
      await esperarLivre(pagina);
      await pagina.keyboard.press('b');

      // --- trocar cor (3.2b) ---
      await pagina.click('#conteudo-tinta [data-tinta-filamento="2"]');
      await tracoMouse(pagina, [await pt(3, 5)]);
      const bola = (await estadoTinta(pagina)).areas[2];
      const corpo = () => pagina.evaluate(async () => {
        const { todasAsPartes, filamentoDaParte } = await import('./js/base/projeto.js');
        return todasAsPartes(window.__fatiador.estado.malha).map(({ parte, objeto }) => filamentoDaParte(parte, objeto)).join();
      });
      await pagina.keyboard.press('r');
      await pagina.click('#conteudo-tinta [data-tinta-filamento="4"]');
      const dentro = await pt(3, 5), fora = await pt(8, 8);
      await pagina.evaluate(() => document.querySelectorAll('.aviso-rapido').forEach((x) => x.remove()));
      await pagina.mouse.move(dentro.x, dentro.y);
      await pagina.waitForTimeout(250);
      r = await estadoTinta(pagina);
      confere(r.ferramenta === 'trocar' && r.posicao === 1 && await pagina.evaluate(() => window.__fatiador.visualizador.triangulosDestacados()) > 0, 'trocar cor (R): a cor aparece destacada antes de trocar');
      await pagina.screenshot({ path: join(RESULTADOS, 'pintar-trocar.png') });
      await tocar(dentro);
      r = await estadoTinta(pagina);
      confere(!r.areas[2] && Math.abs(r.areas[4] - bola) < 1e-6 && await corpo() === '1' && /Trocar cor: filamento 2 → 4/.test(r.passos[1]), 'trocar cor: a pintura 2 vira 4 e o corpo fica');
      await pagina.click('#conteudo-tinta [data-tinta-filamento="3"]');
      await tocar(fora);
      r = await estadoTinta(pagina);
      const c3 = await pagina.evaluate(async () => { const p = await import('./js/base/projeto.js'), m = window.__fatiador.estado.malha; return [p.corDoFilamento(m, 3), p.corDoFilamento(m, 4), p.corDoFilamento(m, 1), p.corDoFilamento(m, 2)]; });
      confere(await corpo() === '3' && Math.abs(r.areas[4] - bola) < 1e-6 && r.cores.includes(c3[0]) && r.cores.includes(c3[1]) && !r.cores.includes(c3[2]), `trocar cor no corpo: a peça vai para o filamento 3 e a bolinha fica (${r.cores.join(' ')})`);
      await tocar(fora);
      confere((await estadoTinta(pagina)).posicao === 3, 'tocar na cor que já é a escolhida não cria passo');
      for (let k = 0; k < 2; k++) { await pagina.keyboard.press('Control+z'); await esperarLivre(pagina); }
      r = await estadoTinta(pagina);
      confere(await corpo() === '1' && Math.abs(r.areas[2] - bola) < 1e-6 && !r.areas[4] && r.cores.includes(c3[3]) && r.cores.includes(c3[2]) && !r.cores.includes(c3[1]), `Ctrl+Z desfaz as duas trocas, também na tela (${r.cores.join(' ')})`);
      for (let k = 0; k < 2; k++) { await pagina.keyboard.press('Control+y'); await esperarLivre(pagina); }
      r = await estadoTinta(pagina);
      confere(await corpo() === '3' && Math.abs(r.areas[4] - bola) < 1e-6 && r.cores.includes(c3[0]) && r.cores.includes(c3[1]), 'Ctrl+Y refaz as duas');
      // só na seleção: a face da frente
      confere(await pagina.evaluate(() => document.querySelector('#conteudo-tinta [data-tinta-onde="selecao"]').disabled), 'sem seleção, "Só a seleção" fica desligado');
      await pagina.evaluate(async () => { const f = window.__fatiador; await f.irPara(1); f.tinta.ligar(false); });
      await esperarLivre(pagina);
      await pagina.evaluate(async () => {
        const s = await import('./js/oficina/nucleo/selecao.js'), f = window.__fatiador, m = f.estado.malha;
        const y0 = f.estado.caixa.min[1], alvo = new Uint8Array(m.indices.length / 3);
        for (let t = 0; t < alvo.length; t++) if ([0, 1, 2].every((k) => Math.abs(m.posicoes[m.indices[t * 3 + k] * 3 + 1] - y0) < 1e-3)) alvo[t] = s.INTEIRO;
        f.estado.sel.mascara = alvo;
        await f.tinta.ligar(true);
        f.tinta.opcoes({ ferramenta: 'trocar', filamento: 4 });
      });
      await pagina.click('#conteudo-tinta [data-tinta-onde="selecao"]');
      await tocar(fora);
      r = await estadoTinta(pagina);
      confere(await corpo() === '1' && Math.abs(r.areas[4] - (100 - bola)) < 0.05 && Math.abs(r.areas[2] - bola) < 1e-6, `trocar só na seleção: a face da frente (${r.areas[4] && r.areas[4].toFixed(1)} mm²)`);
      await pagina.evaluate(async () => { const f = window.__fatiador; await f.irPara(0); f.tinta.opcoes({ trocarOnde: 'modelo', ferramenta: 'pincel', filamento: 2 }); });
      await esperarLivre(pagina);

      // --- espelho: os dois olhos de uma vez ---
      const porLado = () => pagina.evaluate(async () => {
        const { pedacos } = await import('./js/base/io/pintura-bambu.js');
        const f = window.__fatiador, m = f.estado.malha, c = m.pinturaCor, q = f.estado.caixa, meio = (q.min[0] + q.max[0]) / 2;
        const area = [0, 0];
        if (c) for (let t = 0; t + 1 < c.inicio.length; t++) {
          if (c.inicio[t] === c.inicio[t + 1]) continue;
          const v = [0, 1, 2].map((k) => [...m.posicoes.slice(m.indices[t * 3 + k] * 3, m.indices[t * 3 + k] * 3 + 3)]);
          pedacos(c.codigos, c.inicio[t], c.inicio[t + 1], ...v, (e, x0, y0, z0, x1, y1, z1, x2, y2, z2) => {
            if (!e) return;
            const u = [x1 - x0, y1 - y0, z1 - z0], w = [x2 - x0, y2 - y0, z2 - z0];
            area[(x0 + x1 + x2) / 3 < meio ? 0 : 1] += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
          });
        }
        return area;
      });
      await abrirModelo(pagina, arq.esferaStl);
      await pagina.evaluate(() => { const f = window.__fatiador; f.visualizador.enquadrar('frente'); return f.tinta.ligar(true); });
      await pagina.evaluate(() => { const f = window.__fatiador; if (f.estado.tinta.ferramenta !== 'pincel') f.tela.usar('pincel'); });
      await pagina.click('label:has(#tinta-espelho)');
      confere(await pagina.evaluate(() => !!window.__fatiador.visualizador.espelho && !!document.getElementById('tinta-desloca')), 'espelho: o plano aparece no meio da peça');
      const cE = await pagina.evaluate(() => { const q = window.__fatiador.estado.caixa; return [0, 1, 2].map((e) => (q.min[e] + q.max[e]) / 2); });
      const olho = await naTela(pagina, [cE[0] - 7, cE[1] - 17.7, cE[2] + 6]);
      await tracoMouse(pagina, [olho]);
      let lados = await porLado();
      r = await estadoTinta(pagina);
      confere(lados[0] > 11 && Math.abs(lados[0] - lados[1]) < 0.4, `espelho: um toque pinta os dois olhos (${lados.map((x) => x.toFixed(2)).join(' e ')} mm²)`);
      confere(r.posicao === 1 && /espelhado/.test(r.passos[0]), 'os dois lados são um passo só no histórico');
      await pagina.screenshot({ path: join(RESULTADOS, 'pintar-espelho.png') });
      await pagina.keyboard.press('e');
      await tracoMouse(pagina, [await naTela(pagina, [cE[0] + 7, cE[1] - 17.7, cE[2] + 6])]);
      lados = await porLado();
      confere(lados[0] < 0.4 && lados[1] < 0.4, `a borracha também espelha (sobrou ${lados.map((x) => x.toFixed(2)).join(' e ')} mm²)`);
      await pagina.keyboard.press('b');
      await pagina.evaluate(() => window.__fatiador.tinta.opcoes({ espelhoDesloca: 18 }));
      await tracoMouse(pagina, [olho], null);
      lados = await porLado();
      const aviso = await pagina.evaluate(() => [...document.querySelectorAll('.aviso-rapido')].some((x) => /superfície parecida/.test(x.textContent)));
      confere(lados[0] > 11 && lados[1] < 0.4 && aviso, 'sem superfície parecida do outro lado: avisa e pinta só o lado tocado');
      await pagina.click('#conteudo-tinta [data-tinta-meio]');
      confere(await pagina.evaluate(() => window.__fatiador.estado.tinta.espelhoDesloca === 0), '"Pôr no meio da peça" volta o plano');
      await abrirModelo(pagina, arq.cuboTexto);
      await pagina.evaluate(() => { const f = window.__fatiador; f.visualizador.enquadrar('lado'); f.tinta.opcoes({ ferramenta: 'balde', alcance: 'quina', filamento: 2, espelho: true }); return f.tinta.ligar(true); });
      await pagina.waitForTimeout(200);
      const cL = await pagina.evaluate(() => { const r4 = document.getElementById('area-3d').getBoundingClientRect(); return { x: r4.left + r4.width / 2, y: r4.top + r4.height / 2 }; });
      await pagina.mouse.click(cL.x, cL.y);
      await pagina.waitForTimeout(150);
      await esperarLivre(pagina);
      lados = await porLado();
      confere(Math.abs(lados[0] - 100) < 0.01 && Math.abs(lados[1] - 100) < 0.01, `balde com espelho enche as duas faces (${lados.join(' e ')} mm²)`);
      await pagina.keyboard.press('x');
      await pagina.keyboard.press('b');
      confere(await pagina.evaluate(() => !window.__fatiador.visualizador.espelho), 'X desliga o espelho');

      // pincel junto com o "Trocar a cor" de antes: fazer, desfazer e refazer
      await pagina.keyboard.press('Control+z');
      await esperarLivre(pagina);
      for (const [nome, arquivo] of [['malha completa', arq.cuboTexto], ['malha leve', arq.pesado]]) {
        await abrirModelo(pagina, arquivo, { esperarDialogo: arquivo === arq.pesado });
        if (arquivo === arq.pesado) {
          await pagina.click('dialog[open] [data-escolha="completo"], dialog[open] button:has-text("completo")').catch(() => {});
          await esperarLivre(pagina);
        }
        await pagina.evaluate(() => { const f = window.__fatiador; f.visualizador.enquadrar('frente'); f.tinta.opcoes({ ferramenta: 'pincel', tamanho: 5, filamento: 2, espelho: false }); return f.tinta.ligar(true); });
        await pagina.waitForTimeout(300);
        const cT = await pagina.evaluate(() => { const r5 = document.getElementById('area-3d').getBoundingClientRect(); return { x: r5.left + r5.width / 2, y: r5.top + r5.height / 2 }; });
        await tracoMouse(pagina, [cT]);
        const a2 = (await estadoTinta(pagina)).areas[2];
        await pagina.evaluate(() => window.__fatiador.trocarPintura({ de: 2, para: 3 }));
        await esperarLivre(pagina);
        const trocou = (await estadoTinta(pagina)).areas;
        await pagina.keyboard.press('Control+z');
        await esperarLivre(pagina);
        const voltou = (await estadoTinta(pagina)).areas;
        await pagina.keyboard.press('Control+y');
        await esperarLivre(pagina);
        const refez = (await estadoTinta(pagina)).areas;
        confere(a2 > 5 && !trocou[2] && Math.abs(trocou[3] - a2) < 0.01 && Math.abs(voltou[2] - a2) < 0.01 && !voltou[3] && !refez[2] && refez[3] > 5, `pincel + trocar a cor, desfazer e refazer (${nome})`, JSON.stringify([a2, trocou, voltou, refez]));
      }
      // sair do modo por outro modo e por Esc
      await pagina.evaluate(() => window.__fatiador.tinta.ligar(true));
      await pagina.keyboard.press('c');
      r = await estadoTinta(pagina);
      confere(!r.ativo && !r.barra, 'ligar o corte sai do Pintar');
      await pagina.keyboard.press('Escape');
      await pagina.keyboard.press('t');
      await pagina.keyboard.press('Escape');
      r = await estadoTinta(pagina);
      confere(!r.ativo && r.barraSel, 'Esc sai do Pintar e a barra da seleção volta');

      // modelo pesado (1 milhão de triângulos, tela com a malha leve)
      await abrirModelo(pagina, arq.pesado, { esperarDialogo: true });
      await pagina.click('dialog[open] [data-escolha="completo"], dialog[open] button:has-text("completo")').catch(() => {});
      await esperarLivre(pagina);
      await pagina.evaluate(() => { window.__fatiador.visualizador.enquadrar('frente'); return window.__fatiador.tinta.ligar(true); });
      const c = await pagina.evaluate(() => { const r3 = document.getElementById('area-3d').getBoundingClientRect(); return { x: r3.left + r3.width / 2, y: r3.top + r3.height / 2 }; });
      await tracoMouse(pagina, [c]);
      const tempo = await pagina.evaluate(async ([x, y]) => {
        const el = document.querySelector('canvas.tela-3d');
        el.setPointerCapture = el.releasePointerCapture = () => {}; // ponteiro de mentira, só para medir
        const ev = (tipo, dx) => el.dispatchEvent(new PointerEvent(tipo, { pointerId: 7, pointerType: 'mouse', button: tipo === 'pointermove' ? -1 : 0, buttons: 1, clientX: x + dx, clientY: y + 30, bubbles: true }));
        const t0 = performance.now(); ev('pointerdown', 0);
        const t1 = performance.now(); for (let k = 1; k <= 10; k++) ev('pointermove', k * 6);
        const t2 = performance.now(); ev('pointerup', 60);
        const fim = performance.now();
        delete el.setPointerCapture; delete el.releasePointerCapture;
        return { comeco: t1 - t0, mover: (t2 - t1) / 10, soltar: fim - t2 };
      }, [c.x, c.y]);
      await esperarLivre(pagina);
      r = await estadoTinta(pagina);
      confere(r.remendo > 0 && r.posicao === 2, `modelo pesado: a pintura aparece por cima da malha leve (${r.remendo} pedaços; começo ${Math.round(tempo.comeco)} ms, cada movimento ${Math.round(tempo.mover)} ms, soltar ${Math.round(tempo.soltar)} ms)`);
      confere(tempo.mover < 250 && tempo.soltar < 4000, 'modelo pesado: o traço acompanha o ponteiro');
      await pagina.screenshot({ path: join(RESULTADOS, 'pintar-pesado.png') });
      const troca = await pagina.evaluate(async ([x, y]) => {
        const f = window.__fatiador;
        f.tinta.opcoes({ ferramenta: 'trocar', filamento: 4 });
        const t0 = performance.now();
        await f.tinta.tocar({ x, y: y + 120 });
        return { ms: Math.round(performance.now() - t0), rotulo: f.estado.historico.passos.at(-1).rotulo };
      }, [c.x, c.y]);
      await esperarLivre(pagina);
      confere(/Trocar cor/.test(troca.rotulo) && troca.ms < 4000, `modelo pesado: trocar a cor do corpo em ${troca.ms} ms`);
      await pagina.click('#conteudo-tinta [data-tinta-sair]');
      await esperarLivre(pagina);
      r = await estadoTinta(pagina);
      confere(!r.ativo && r.remendo === 0 && r.cores.length > 1, 'ao parar de pintar, a malha leve é refeita com a pintura');
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();

      }
      if (rodar('pintar boneco')) {
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      // boneco de verdade: os dois olhos com o espelho, exportar e reabrir
      const boneco = join(RAIZ, 'testes', 'modelos', 'cartoon boy 3d model(1).3mf');
      if (existsSync(boneco)) {
        await abrirModelo(pagina, boneco);
        await pagina.evaluate(() => { const f = window.__fatiador; f.visualizador.enquadrar('frente'); f.tinta.opcoes({ tamanho: 3 }); return f.tinta.ligar(true); });
        await pagina.waitForTimeout(300);
        // um ponto do rosto: 85 % da altura, um pouco para o lado
        const rosto = await pagina.evaluate(() => { const q = window.__fatiador.estado.caixa, x = (q.min[0] + q.max[0]) / 2, L = q.max[0] - q.min[0]; return [x - L * 0.1, q.min[1], q.min[2] + (q.max[2] - q.min[2]) * 0.85]; });
        await pagina.evaluate(() => window.__fatiador.tinta.opcoes({ espelho: true }));
        await tracoMouse(pagina, [await naTela(pagina, rosto)]);
        r = await estadoTinta(pagina);
        const fil = r.filamento;
        confere(r.posicao === 1 && /espelhado/.test(r.passos[0]) && r.areas[fil] > 10, `boneco: os dois olhos num toque (${r.areas[fil] && r.areas[fil].toFixed(1)} mm²)`);
        await pagina.screenshot({ path: join(RESULTADOS, 'pintar-boneco.png') });
        const baixando = pagina.waitForEvent('download');
        await pagina.keyboard.press('Control+e');
        // a malha deste arquivo tem defeitos e está fora da placa: o app pergunta antes de cada um
        for (let k = 0; k < 2; k++) {
          await pagina.getByRole('button', { name: 'Exportar assim' }).click();
          await pagina.waitForTimeout(150);
        }
        const b = await baixando;
        const c3 = join(RESULTADOS, 'boneco-pintado.3mf');
        await b.saveAs(c3);
        await abrirModelo(pagina, c3);
        const r2 = await estadoTinta(pagina);
        confere(Math.abs(r2.areas[fil] - r.areas[fil]) < 0.05, 'boneco: 3MF reaberto com os olhos iguais');
      }
      // modelo colorido: pincel, borracha e balde
      const pasta = join(RAIZ, 'testes', 'gerados', 'coloridos');
      await mkdir(pasta, { recursive: true });
      const glb = join(pasta, 'degrade-pintar.glb');
      await writeFile(glb, (await gerarColoridos())['degrade.glb']);
      await abrirModelo(pagina, glb);
      await pagina.evaluate(() => { const f = window.__fatiador; f.visualizador.enquadrar('frente'); f.tinta.opcoes({ ferramenta: 'pincel', filamento: 2, tamanho: 8 }); return f.tinta.ligar(true); });
      await pagina.waitForTimeout(300);
      await pagina.evaluate(() => window.__fatiador.tinta.opcoes({ espelho: false }));
      const c = await pagina.evaluate(() => { const r3 = document.getElementById('area-3d').getBoundingClientRect(); return { x: r3.left + r3.width / 2, y: r3.top + r3.height / 2 }; });
      await tracoMouse(pagina, [c]);
      r = await estadoTinta(pagina);
      confere(r.remendo > 0 && r.areas[2] > 40, `modelo colorido: o traço aparece por cima da cor do modelo (${r.areas[2] && r.areas[2].toFixed(1)} mm²)`);
      await pagina.screenshot({ path: join(RESULTADOS, 'pintar-colorido.png') });
      await pagina.evaluate(() => window.__fatiador.tinta.opcoes({ ferramenta: 'borracha', tamanho: 20 }));
      await tracoMouse(pagina, [c]);
      r = await estadoTinta(pagina);
      confere(!r.areas[2] && r.posicao === 2, 'modelo colorido: a borracha devolve a cor do modelo');
      const parecido = await pagina.evaluate(async ([x, y]) => {
        const f = window.__fatiador;
        f.tinta.opcoes({ ferramenta: 'gotas' });
        f.tinta.tocar({ x, y });
        return { ferramenta: f.estado.tinta.ferramenta, filamento: f.estado.tinta.filamento, aviso: document.body.textContent.includes('mais parecido') };
      }, [c.x, c.y]);
      confere(parecido.aviso && parecido.filamento >= 1 && parecido.ferramenta === 'pincel', `modelo colorido: o conta-gotas avisa e escolhe o filamento mais parecido (${parecido.filamento})`);
      await pagina.evaluate(() => window.__fatiador.tinta.opcoes({ ferramenta: 'balde', alcance: 'cor', filamento: 3 }));
      await pagina.mouse.click(c.x, c.y);
      await pagina.waitForTimeout(200);
      await esperarLivre(pagina);
      r = await estadoTinta(pagina);
      confere(r.areas[3] > 40 && r.ativo, `modelo colorido: o balde enche a cor tocada (${r.areas[3] && Math.round(r.areas[3])} mm²)`);
      await pagina.evaluate(() => window.__fatiador.tinta.opcoes({ ferramenta: 'trocar', filamento: 4 }));
      const area3 = r.areas[3];
      await pagina.mouse.click(c.x, c.y);
      await pagina.waitForTimeout(200);
      await esperarLivre(pagina);
      r = await estadoTinta(pagina);
      confere(!r.areas[3] && Math.abs(r.areas[4] - area3) < 0.01, 'modelo colorido: trocar cor muda só o que está pintado');
      const po = { x: c.x, y: c.y + 140 }; // a parte de baixo, fora do que foi pintado
      await pagina.evaluate(() => window.__fatiador.tinta.opcoes({ filamento: 2 }));
      await pagina.mouse.click(po.x, po.y);
      await pagina.waitForTimeout(200);
      await esperarLivre(pagina);
      r = await estadoTinta(pagina);
      confere(r.areas[2] > 1 && r.ativo, `modelo colorido: trocar uma cor do modelo por um filamento (${r.areas[2] && Math.round(r.areas[2])} mm²)`);
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();
      }
      if (rodar('pintar no S23')) {
      // --- S23 Ultra: S Pen e dedos ---
      const cel = await abrirApp(navegador, base, APARELHOS.s23);
      const pg = cel.pagina;
      await abrirModelo(pg, arq.cuboTexto);
      await pg.evaluate(() => { window.__fatiador.visualizador.enquadrar('frente'); return window.__fatiador.tinta.ligar(true); });
      await pg.waitForTimeout(400);
      const caixas = await pg.evaluate(() => { const a = document.getElementById('barra-tinta').getBoundingClientRect(); return { dentro: a.left >= 0 && a.right <= innerWidth, menores: [...document.querySelectorAll('#barra-tinta button')].filter((b) => { const q = b.getBoundingClientRect(); return q.width < 43.5 || q.height < 43.5; }).map((b) => b.textContent) }; });
      confere(caixas.dentro && caixas.menores.length === 0, 'S23: a barra do Pintar cabe na tela, com botões de 44 px', JSON.stringify(caixas));
      await pg.evaluate(() => window.__fatiador.tinta.opcoes({ ferramenta: 'trocar' }));
      const caixaT = await pg.evaluate(() => { const a = document.getElementById('barra-tinta').getBoundingClientRect(); return { dentro: a.left >= 0 && a.right <= innerWidth, menores: [...document.querySelectorAll('#barra-tinta button')].filter((b) => { const q = b.getBoundingClientRect(); return q.width < 43.5 || q.height < 43.5; }).map((b) => b.textContent) }; });
      confere(caixaT.dentro && caixaT.menores.length === 0, 'S23: a barra do Trocar cor cabe na tela', JSON.stringify(caixaT));
      await pg.screenshot({ path: join(RESULTADOS, 'pintar-trocar-s23.png') });
      await pg.evaluate(() => window.__fatiador.tinta.opcoes({ ferramenta: 'pincel' }));
      const lo2 = await pg.evaluate(() => window.__fatiador.estado.caixa.min);
      const cdp = await cel.contexto.newCDPSession(pg);
      const caneta = (type, p, force = 0, buttons = 0) => cdp.send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, pointerType: 'pen', force, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
      const b1 = await naTela(pg, [lo2[0] + 5, lo2[1], lo2[2] + 3]);
      await caneta('mouseMoved', b1);
      await pg.waitForTimeout(50);
      confere(await pg.evaluate(() => !document.getElementById('pincel-cursor').hidden), 'S Pen no ar mostra o tamanho do pincel');
      await caneta('mousePressed', b1, 0.2, 1);
      await caneta('mouseReleased', b1, 0, 0);
      await esperarLivre(pg);
      r = await estadoTinta(pg);
      const leve = r.areas[r.filamento];
      confere(leve > 1 && leve < Math.PI * 4 * 0.5, `S Pen de leve pinta fino (${leve && leve.toFixed(1)} mm²; a ponta cheia faz 12,6)`);
      const d1 = await naTela(pg, [lo2[0] + 3, lo2[1], lo2[2] + 7]), d2 = await naTela(pg, [lo2[0] + 7, lo2[1], lo2[2] + 7]);
      let cam = r.camera;
      await arrastarDedos(cdp, [[d1.x, d1.y]], [[d2.x, d2.y]], 8);
      await esperarLivre(pg);
      r = await estadoTinta(pg);
      confere(r.posicao === 2 && r.areas[r.filamento] > leve + 20 && r.camera === cam, 'um dedo pinta e não gira a vista');
      cam = r.camera;
      await arrastarDedos(cdp, [[d1.x, d1.y], [d2.x, d2.y]], [[d1.x + 30, d1.y + 60], [d2.x + 30, d2.y + 60]], 8);
      await esperarLivre(pg);
      r = await estadoTinta(pg);
      confere(r.posicao === 2 && r.camera !== cam, 'dois dedos mexem na vista e não pintam');
      await pg.screenshot({ path: join(RESULTADOS, 'pintar-s23.png') });
      confere(cel.erros.length === 0, 'S23: sem erros no console', cel.erros.join(' | '));
      await cel.contexto.close();
      }
    }

    if (rodar('tablet')) {
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.tablet);
      const e = await estado(pagina);
      confere(!e.modoLeve, 'tablet forte não liga o modo leve');
      confere(!(await visivelNaTela(pagina, '#gaveta')) && await visivelNaTela(pagina, '#trilho'), 'painel recolhido, com as abas da direita à vista');
      await pagina.click('#trilho [data-lado="modelo"]');
      await pagina.waitForTimeout(350);
      confere(await visivelNaTela(pagina, '#conteudo-aparelho'), 'tocar na aba Modelo abre o painel');
      await pagina.click('#recolher-painel');
      confere(!(await visivelNaTela(pagina, '#gaveta')), 'as setinhas recolhem o painel');
      await pagina.click('#trilho [data-lado="ajustes"]');
      await pagina.waitForTimeout(350);
      confere(await visivelNaTela(pagina, '#painel-ferramentas'), 'a aba Ajustes abre com as opções da ferramenta');
      const pequenos = await alvosPequenos(pagina);
      confere(pequenos.length === 0, 'alvos de toque com 44 px ou mais', pequenos.join(', '));
      await pagina.screenshot({ path: join(RESULTADOS, 'tablet.png') });
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();
    }

    // ---------------- Galaxy S23 Ultra ----------------
    console.log('\n[Galaxy S23 Ultra]');
    if (rodar('Galaxy S23 Ultra')) {
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.s23);
      let e = await estado(pagina);
      confere(!e.modoLeve && e.nivel === 'forte' && e.limiteTela === 1500000, 'S23 Ultra: aparelho forte, modo leve desligado', JSON.stringify(e));
      const caixaAbas = await pagina.locator('#abas').boundingBox();
      confere(caixaAbas.y > 700 && await visivelNaTela(pagina, '#fita'), 'abas e ferramentas embaixo');
      confere(!(await visivelNaTela(pagina, '#painel-propriedades')), 'peça em tela cheia (painel fechado)');
      const largura = await pagina.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
      confere(largura[0] <= largura[1], 'sem rolagem para o lado', JSON.stringify(largura));
      let pequenos = await alvosPequenos(pagina);
      confere(pequenos.length === 0, 'alvos de toque com 44 px ou mais', pequenos.join(', '));

      await abrirModelo(pagina, arq.conferencia);
      e = await estado(pagina);
      let cores = await coresNaTela(pagina);
      confere(e.pedacosNaTela > 500 && cores.includes('#1B2A6B') && cores.includes('#D9C49A'), `S23: pintura fina na tela (${e.pedacosNaTela} pedaços)`);
      await abrirLado(pagina, 'filamentos');
      await pagina.waitForTimeout(350);
      await pagina.locator('#sec-modelo h3', { hasText: 'Pintura' }).scrollIntoViewIfNeeded();
      pequenos = await alvosPequenos(pagina);
      confere(pequenos.length === 0, 'controles da pintura com 44 px ou mais', pequenos.join(', '));
      await pagina.locator('#mostrar-pintura').tap();
      cores = await coresNaTela(pagina);
      confere(!cores.includes('#1B2A6B'), 'S23: tocar em "Mostrar pintura" esconde a pintura');
      await pagina.screenshot({ path: join(RESULTADOS, 's23-pintura.png') });
      await pagina.locator('#mostrar-pintura').tap();
      await pagina.locator('#recolher-painel').tap();
      await pagina.waitForTimeout(350);

      await abrirModelo(pagina, arq.projeto);
      const baixado = await exportar(pagina, () => pagina.locator('.topo .botao-exportar').tap());
      const volta = await ler3mf(baixado.buffer, JSZip);
      confere(volta.objetos.length === 4 && volta.trianguloPintados === 19, `"Exportar" no topo baixa o 3MF (${baixado.nome})`);
      await abrirLado(pagina, 'pecas');
      await pagina.waitForTimeout(350);
      pequenos = await alvosPequenos(pagina);
      confere(pequenos.length === 0, 'seletores de filamento com 44 px ou mais', pequenos.join(', '));
      await pagina.screenshot({ path: join(RESULTADOS, 's23-placas.png') });
      await pagina.locator('#recolher-painel').tap();
      await pagina.waitForTimeout(350);

      const ms = await abrirModelo(pagina, arq.pesado);
      e = await estado(pagina);
      confere(e.triangulos === 998000 && !e.temTela, `modelo de 1 milhão inteiro na tela (abriu em ${(ms / 1000).toFixed(1)} s)`);
      confere(await pixelsDaPeca(pagina) > 20, 'a peça aparece');

      const cdp = await contexto.newCDPSession(pagina);
      const c = await pagina.locator('#area-3d').boundingBox();
      const cx = c.x + c.width / 2, cy = c.y + c.height / 2;

      let a = await camera(pagina);
      const sobDedo = await pagina.evaluate(([x, y]) => { const p = window.__fatiador.visualizador.pontoNaTela(x, y); return p && [p.x, p.y, p.z]; }, [cx, cy]);
      await arrastarDedos(cdp, [[cx, cy]], [[cx + 120, cy + 30]]);
      let b = await camera(pagina);
      const parado = await pagina.evaluate((p) => {
        const v = window.__fatiador.visualizador;
        const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera);
        const r = v.renderer.domElement.getBoundingClientRect();
        return [r.left + ((q.x + 1) / 2) * r.width, r.top + ((1 - q.y) / 2) * r.height];
      }, sobDedo);
      confere(dist(a.p, b.p) > 1 && Math.hypot(parado[0] - cx, parado[1] - cy) < 3, `um dedo gira em volta do ponto tocado (${Math.hypot(parado[0] - cx, parado[1] - cy).toFixed(1)} px)`);

      // toque duplo com o dedo centraliza naquele ponto
      const dx = cx + 15, dy = cy + 8;
      const sobDuplo = await pagina.evaluate(([x, y]) => { const p = window.__fatiador.visualizador.pontoNaTela(x, y); return p && [p.x, p.y, p.z]; }, [dx + 3, dy]);
      await toque(cdp, 'touchStart', [[dx, dy]]); await toque(cdp, 'touchEnd', []);
      await pagina.waitForTimeout(80);
      await toque(cdp, 'touchStart', [[dx + 3, dy]]); await toque(cdp, 'touchEnd', []);
      await pagina.waitForTimeout(50);
      await esperarCamera(pagina);
      b = await camera(pagina);
      confere(sobDuplo && dist(b.t, sobDuplo) < 0.5 && (await infoSelecao(pagina)).triangulos === 0, 'toque duplo com o dedo centraliza ali (e não seleciona)', JSON.stringify({ sobDuplo, t: b.t }));

      a = b;
      await arrastarDedos(cdp, [[cx - 40, cy], [cx + 40, cy]], [[cx - 140, cy], [cx + 140, cy]]);
      b = await camera(pagina);
      confere(b.d < a.d * 0.9, `pinça dá zoom (${a.d.toFixed(0)} → ${b.d.toFixed(0)} mm)`);

      a = b;
      await arrastarDedos(cdp, [[cx - 50, cy], [cx + 50, cy]], [[cx - 50, cy - 120], [cx + 50, cy - 120]]);
      b = await camera(pagina);
      confere(dist(a.t, b.t) > 1, 'dois dedos arrastam');

      await toque(cdp, 'touchStart', [[cx, cy]]);
      await pagina.waitForTimeout(750);
      await toque(cdp, 'touchEnd', []);
      confere(await visivelNaTela(pagina, '#menu-contexto'), 'segurar o dedo abre o menu');
      pequenos = await alvosPequenos(pagina);
      confere(pequenos.length === 0, 'itens do menu com 44 px ou mais', pequenos.join(', '));
      await pagina.screenshot({ path: join(RESULTADOS, 's23-menu.png') });
      await pagina.getByRole('menuitem', { name: 'Enquadrar a peça' }).tap();
      confere(!(await visivelNaTela(pagina, '#menu-contexto')), 'menu fecha depois de escolher');

      await abrirLado(pagina, 'modelo');
      await pagina.waitForTimeout(350);
      confere(await visivelNaTela(pagina, '#painel-propriedades'), 'a aba Modelo abre na folha deslizante');
      await pagina.screenshot({ path: join(RESULTADOS, 's23-info.png') });
      const alca = await pagina.locator('#gaveta .alca').boundingBox();
      await arrastarDedos(cdp, [[alca.x + alca.width / 2, alca.y + 10]], [[alca.x + alca.width / 2, alca.y + 220]]);
      await pagina.waitForTimeout(350);
      confere(!(await visivelNaTela(pagina, '#painel-propriedades')), 'arrastar a alça para baixo fecha a folha');
      await pagina.screenshot({ path: join(RESULTADOS, 's23.png') });

      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();
    }

    // ---------------- aparelho fraco ----------------
    console.log('\n[aparelho fraco]');
    if (rodar('aparelho fraco')) {
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.fraco);
      const e = await estado(pagina);
      confere(e.nivel === 'fraco' && e.modoLeve && e.limiteTela === 150000, 'aparelho fraco: modo leve mais forte');
      confere((await pagina.textContent('#avisos')).includes('outro aparelho'), 'mostra o aviso "melhor em outro aparelho"');
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();
    }

    // ---------------- dicas, busca e frase sobre a peça (etapa 1.15b) ----------------
    if (rodar('dicas')) {
      console.log('\n[dicas, busca e frase]');
      const dica = (pagina) => pagina.evaluate(() => { const d = document.getElementById('dica'); return d.hidden ? '' : [...d.children].map((p) => p.textContent).join(' | '); });
      const frase = (pagina) => pagina.evaluate(() => { const d = document.getElementById('agora'); return d.getClientRects().length ? d.textContent : ''; });
      const usando = (pagina) => pagina.evaluate(() => window.__fatiador.estado.telaAbas.ferramenta);
      {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
        const passar = async (q) => { await pagina.hover(q, { force: true }); await pagina.waitForTimeout(600); return dica(pagina); };
        await pagina.click('#aba-mesa');
        let d = await passar('#fita [data-ferramenta="mover"]');
        confere(/^MoverM \| Arrasta a peça/.test(d) && /Abra uma peça primeiro/.test(d), 'dica: nome, atalho, o que faz e por que está apagado', d);
        confere(await pagina.getAttribute('#fita [data-ferramenta="mover"]', 'title') === '', 'com a dica na tela, o navegador não mostra a dele junto');
        d = await passar('[data-acao="desfazer"]');
        confere(/^DesfazerCtrl Z \| Nada foi feito/.test(d), 'botão apagado do topo também explica', d);
        confere(/Arrasta a peça/.test(await pagina.getAttribute('#fita [data-ferramenta="mover"]', 'title')), 'e o texto volta para o botão depois');
        confere(await frase(pagina) === '', 'sem peça aberta não há frase');
        await abrirModelo(pagina, arq.calca);
        await pagina.click('#fita [data-ferramenta="mover"]');
        confere(/Clique numa peça e arraste/.test(await frase(pagina)), 'frase: o que fazer com o Mover', await frase(pagina));
        await pagina.evaluate(() => window.__fatiador.pecas.todas());
        await pagina.waitForTimeout(100);
        confere(/Arraste a peça/.test(await frase(pagina)), 'frase muda quando há peça escolhida', await frase(pagina));
        await pagina.click('#aba-cortar');
        await pagina.keyboard.press('Escape');
        await pagina.waitForTimeout(100);
        confere(/Clique em Plano/.test(await frase(pagina)), 'depois do Esc, a frase diz como voltar', await frase(pagina));
        await pagina.click('#aba-selecionar');
        await pagina.click('#fita [data-ferramenta="recortar"]');
        d = await passar('#conteudo-selecao .pe-painel [data-recortar]');
        confere(/Ctrl X \| Marque uma parte/.test(d), 'botão apagado do painel explica o motivo', d);
        // busca
        await pagina.keyboard.press('Control+k');
        await pagina.keyboard.type('buraco');
        confere(await pagina.locator('#achados strong').first().textContent() === 'Conferir', 'busca: "buraco" acha Conferir');
        await pagina.keyboard.press('Enter');
        await pagina.waitForTimeout(150);
        confere(await usando(pagina) === 'conferir' && !(await pagina.evaluate(() => document.getElementById('busca').open)), 'Enter abre a ferramenta e fecha a busca');
        await pagina.click('#abrir-busca');
        await pagina.keyboard.type('zzzz');
        confere(/Nada com esse nome/.test(await pagina.textContent('#achados')), 'busca sem resultado diz isso');
        await pagina.keyboard.press('Escape');
        await pagina.keyboard.press('Control+k');
        await pagina.keyboard.type('plano');
        await pagina.keyboard.press('Enter');
        await pagina.waitForTimeout(150);
        confere(await pagina.evaluate(() => window.__fatiador.estado.corte.ativo), 'busca liga a ferramenta igual ao clique na fita');
        // a frase desliga na aba Ajuda, e o app volta na última aba
        await pagina.click('#trilho [data-lado="ajuda"]');
        await pagina.click('label:has(#mostrar-frase)');
        confere(await frase(pagina) === '', 'a frase desliga na aba Ajuda');
        await pagina.waitForTimeout(700);
        await pagina.reload();
        await pagina.waitForFunction(() => document.documentElement.dataset.pronto === 'sim');
        const g = await pagina.evaluate(() => ({ ...window.__fatiador.estado.telaAbas, frase: document.getElementById('mostrar-frase').checked }));
        confere(g.aba === 'cortar' && g.ferramenta === 'plano' && g.lado === 'ajuda' && g.ultimas.selecionar === 'recortar' && !g.frase, 'recarregou: mesma aba, mesma ferramenta e a frase continua desligada', JSON.stringify(g));
        confere(erros.length === 0, 'sem erros no console (PC)', erros.join(' | '));
        await contexto.close();
      }
      {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.s23);
        await abrirModelo(pagina, arq.calca);
        const cdp = await contexto.newCDPSession(pagina);
        const antes = await pagina.evaluate(() => window.__fatiador.estado.telaAbas.aba);
        const b = await pagina.locator('#aba-cor').boundingBox();
        const dedo = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
        await dedo('touchStart', [{ x: b.x + b.width / 2, y: b.y + b.height / 2 }]);
        await pagina.waitForTimeout(650);
        const d = await dica(pagina);
        await dedo('touchEnd', []);
        await pagina.waitForTimeout(200);
        confere(/^Cor \| Pintar/.test(d) && await pagina.evaluate(() => window.__fatiador.estado.telaAbas.aba) === antes, 'S23: segurar o dedo mostra a dica e não aperta o botão', d);
        await pagina.tap('#aba-cor');
        await pagina.waitForTimeout(200);
        confere(await pagina.evaluate(() => window.__fatiador.estado.telaAbas.aba) === 'cor' && /Dois dedos/.test(await frase(pagina)), 'S23: depois, o toque normal funciona e a frase fala de dedos', await frase(pagina));
        const area = await pagina.locator('#area-3d').boundingBox();
        await pagina.touchscreen.tap(area.x + area.width / 2, area.y + area.height / 2);
        await pagina.waitForTimeout(200);
        confere(await frase(pagina) === '', 'S23: a frase sai da frente quando a pessoa toca na peça', await frase(pagina));
        // vista: no celular os botões abrem num só (etapa 1.15c)
        const olhar = () => pagina.evaluate(() => { const v = window.__fatiador.visualizador, d = v.camera.position.clone().sub(v.controles.target).normalize(); return d.z; });
        confere(!(await visivelNaTela(pagina, '#vistas')), 'S23: as vistas começam guardadas');
        await pagina.tap('#botao-vistas');
        const bv = await pagina.locator('#vistas [data-acao="vista-cima"]').boundingBox();
        await pagina.tap('#vistas [data-acao="vista-cima"]');
        await pagina.waitForTimeout(700);
        confere(bv.height >= 44 && await olhar() > 0.98, 'S23: botão Vista mostra a peça de cima', String(await olhar()));
        const p0 = await pagina.locator('#area-3d').boundingBox();
        await pagina.touchscreen.tap(p0.x + 20, p0.y + p0.height * 0.6);
        confere(!(await visivelNaTela(pagina, '#vistas')), 'S23: tocar fora guarda as vistas');
        // barrinhas numa linha só, sem repetir a fita
        for (const [id, barra, max] of [['varinha', '#barra-selecao', 60], ['plano', '#barra-corte', 60], ['mover', '#barra-pecas', 60], ['pincel', '#barra-tinta', 110]]) {
          await pagina.evaluate((i) => { const t = window.__fatiador; if (t.estado.telaAbas.ferramenta !== i) t.tela.usar(i); }, id);
          await pagina.waitForTimeout(150);
          const q = await pagina.locator(barra).boundingBox();
          confere(q && q.height <= max && q.x >= 0 && q.x + q.width <= 384, `S23: ${barra} cabe em ${max} px de altura`, JSON.stringify(q));
        }
        await pagina.tap('#abrir-busca');
        await pagina.keyboard.type('girar');
        await pagina.screenshot({ path: join(RESULTADOS, 'busca-celular.png') });
        const alto = await pagina.locator('.achado').first().boundingBox();
        await pagina.tap('.achado >> nth=0');
        await pagina.waitForTimeout(200);
        confere(alto.height >= 44 && await usando(pagina) === 'girar', 'S23: busca com alvos de 44 px abre Girar');
        confere(erros.length === 0, 'sem erros no console (S23)', erros.join(' | '));
        await contexto.close();
      }
      {
        // tablet: as abas cabem em cima, e o que fica sobre a peça não vai para baixo do painel
        const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.tablet);
        await abrirModelo(pagina, arq.calca);
        await pagina.evaluate(() => window.__fatiador.tela.usar('forte'));
        await pagina.waitForTimeout(500);
        const l = await pagina.evaluate(() => {
          const q = (s) => document.querySelector(s).getBoundingClientRect(), a = document.getElementById('abas');
          return { sobra: a.scrollWidth - a.clientWidth, painel: q('#gaveta').left, vistas: q('#vistas').right, frase: q('#agora').right };
        });
        confere(!(await visivelNaTela(pagina, '#botao-vistas')) && await visivelNaTela(pagina, '#vistas'), 'tablet: vistas à mostra, sem o botão do celular');
        confere(l.sobra <= 0 && l.vistas > 0 && l.vistas <= l.painel && l.frase <= l.painel, 'tablet: abas inteiras; vistas e frase ao lado do painel aberto', JSON.stringify(l));
        confere(erros.length === 0, 'sem erros no console (tablet)', erros.join(' | '));
        await contexto.close();
      }
    }

    // ---------------- abas, fita e painel da direita (bloco 1.15) ----------------
    if (rodar('abas')) {
      console.log('\n[abas, fita e painel]');
      const tela = (pagina) => pagina.evaluate(() => {
        const e = window.__fatiador.estado, ve = (el) => !!el && el.getClientRects().length > 0;
        const corpo = document.getElementById('corpo-painel');
        return {
          aba: document.querySelector('#abas [aria-selected="true"]').dataset.aba, titulo: document.getElementById('titulo-painel').textContent, lado: e.telaAbas.lado,
          acesas: [...document.querySelectorAll('#fita [aria-pressed="true"]')].map((b) => b.dataset.ferramenta).join(), aberto: ve(document.getElementById('gaveta')),
          texto: ve(corpo) ? corpo.innerText.trim() : '', sobra: corpo.scrollWidth - corpo.clientWidth, area: document.getElementById('area-3d').clientWidth,
          principais: [...corpo.querySelectorAll('.pe-painel')].filter(ve).length,
          pecas: e.pecas.ativo, corte: e.corte.ativo ? e.corte.modo : '', tinta: e.tinta.ativo, medir: e.medida.ativo,
        };
      });
      const FERRAMENTAS = (await import('../../js/oficina/ferramentas.js')).FERRAMENTAS;
      {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
        const clicar = (q) => pagina.click(q);
        let t = await tela(pagina);
        confere(t.aberto && t.titulo === 'Varinha' && t.lado === 'ajustes', 'PC: começa com o painel aberto nos ajustes');
        await clicar('#aba-encaixar');
        await clicar('#fita [data-ferramenta="folga"]');
        confere((await tela(pagina)).texto.includes('Multifila'), 'Folgas funciona sem peça aberta');
        await abrirModelo(pagina, arq.pernaSapato);
        // cada aba e cada ferramenta, com o mouse
        const ruins = [];
        let aba = '';
        for (const x of FERRAMENTAS.filter((y) => !y.acao && y.precisa !== 'cor')) {
          if (x.aba !== aba) { aba = x.aba; await clicar(`#aba-${aba}`); }
          t = await tela(pagina);
          if (!t.acesas.split(',').includes(x.id) || !x.modo) await clicar(`#fita [data-ferramenta="${x.id}"]`);
          await esperarLivre(pagina);
          t = await tela(pagina);
          const certo = t.aba === x.aba && t.titulo === x.nome && t.lado === 'ajustes' && t.texto.length > 8 && t.sobra <= 0 && t.principais <= 1 && t.acesas === x.id;
          if (!certo) ruins.push(`${x.id}: ${JSON.stringify({ ...t, texto: t.texto.slice(0, 60) })}`);
        }
        confere(!ruins.length, `PC: as ${FERRAMENTAS.length} ferramentas abrem as opções delas, sem sobrar para o lado`, ruins.join('\n'));
        // nenhuma função da tela antiga ficou sem lugar
        await abrirModelo(pagina, arq.projeto);
        await pagina.evaluate(() => window.__fatiador.tela.usar('varinha'));
        const perdidos = await pagina.evaluate(() => {
          const f = window.__fatiador;
          const lista = ['#pecas-x', '[data-pecas-mover="0,1"]', '#pecas-giro', '#pecas-escala', '[data-pecas-todas]', '[data-placa-nova]', '[data-placa-arrumar="todas"]', '#conserto-conferir', '#conserto-mapa',
            '[data-conserto="previa-forte"]', '[data-conserto="previa-alisar"]', '#conserto-simplificar', '[data-conserto="previa-aberturas"]', '[data-sel-modo="cor"]', '#sel-visivel', '[data-pintar]', '[data-separar-isto]',
            '[data-recortar]', '[data-incrustar]', '#form-comando-corte', '[data-corte-comando="metade"]', '[data-corte-comando="caber na A1"]', '[data-corte-modo="plano"]', '[data-corte-modo="pe"]', '[data-corte-sugerir]',
            '[data-auto-abrir]', '[data-faixas-abrir]', '[data-boneco-abrir]', '[data-encontros-abrir]', '#corte-perfil-folga', '[data-perfil-novo]', '[data-placa-abrir]', '[data-tinta-ligar]', '[data-acao="medir"]',
            '#lista-filamentos', '#info-medidas', '[data-modo-leve="auto"]', '#conteudo-memoria', '#conteudo-historico', '[data-acao="projetos"]', '[data-acao="baixar-projeto"]', '[data-acao="tema"]', '#botao-apps', '#versao'];
          return lista.filter((q) => {
            const el = [...document.querySelectorAll(q)].find((x) => x.closest('#gaveta, #menu-arquivo'));
            if (!el) return true;
            f.tela.mostrar(el);
            return !el.getClientRects().length;
          });
        });
        confere(!perdidos.length, 'PC: as funções da tela antiga têm lugar na nova', perdidos.join(', '));
        await pagina.keyboard.press('Escape');
        await pagina.keyboard.press('Escape');
        // atalhos trocam a aba; Esc deixa as opções à vista
        await pagina.keyboard.press('c');
        await pagina.waitForTimeout(100);
        t = await tela(pagina);
        confere(t.aba === 'cortar' && t.titulo === 'Plano' && t.acesas === 'plano' && t.corte === 'plano', 'C liga o corte e mostra Cortar › Plano', JSON.stringify(t));
        await pagina.keyboard.press('Escape');
        await pagina.waitForTimeout(100);
        t = await tela(pagina);
        confere(!t.corte && t.titulo === 'Plano' && t.acesas === '', 'Esc sai do corte e as opções continuam à vista', JSON.stringify(t));
        await pagina.keyboard.press('t');
        await pagina.keyboard.press('k');
        await pagina.waitForTimeout(100);
        t = await tela(pagina);
        confere(t.aba === 'cor' && t.titulo === 'Balde' && t.tinta, 'T e K mostram Cor › Balde');
        await clicar('#fita [data-ferramenta="balde"]');
        await pagina.waitForTimeout(100);
        t = await tela(pagina);
        confere(!t.tinta && t.titulo === 'Balde', 'clicar de novo na ferramenta ligada desliga');
        await clicar('#aba-mesa');
        await clicar('#fita [data-ferramenta="tamanho"]');
        t = await tela(pagina);
        confere(t.pecas && t.acesas === 'tamanho', 'Tamanho liga o modo de escolher a peça');
        await clicar('#aba-cor');
        confere((await tela(pagina)).titulo === 'Balde', 'a aba volta na última ferramenta usada nela');
        // recolher e abrir
        t = await tela(pagina);
        await clicar('#recolher-painel');
        const largo = await tela(pagina);
        confere(!largo.aberto && largo.area > t.area + 250, `as setinhas recolhem o painel e a peça ganha espaço (${t.area} → ${largo.area} px)`);
        await clicar('#trilho [data-lado="pecas"]');
        confere((await tela(pagina)).titulo === 'Peças', 'clicar numa aba da direita abre o painel nela');
        await clicar('#trilho [data-lado="pecas"]');
        confere(!(await tela(pagina)).aberto, 'clicar de novo na aba aberta recolhe');
        for (const [lado, texto] of [['historico', /Modelo aberto/], ['modelo', /Medidas/], ['ajuda', /Ctrl Z/], ['filamentos', /./]]) {
          await clicar(`#trilho [data-lado="${lado}"]`);
          t = await tela(pagina);
          confere(t.lado === lado && texto.test(t.texto) && t.sobra <= 0, `aba "${t.titulo}" mostra o conteúdo dela`, t.texto.slice(0, 80));
        }
        // teclado: setas andam entre as abas e o menu Arquivo fecha com Esc
        await pagina.focus('#aba-cor');
        await pagina.keyboard.press('ArrowRight');
        await pagina.keyboard.press('Enter');
        confere((await tela(pagina)).aba === 'cortar', 'setas e Enter trocam de aba pelo teclado');
        await clicar('#botao-arquivo');
        confere(await visivelNaTela(pagina, '#menu-arquivo'), 'o menu Arquivo abre');
        await pagina.keyboard.press('Escape');
        confere(!(await visivelNaTela(pagina, '#menu-arquivo')), 'Esc fecha o menu Arquivo');
        await pagina.screenshot({ path: join(RESULTADOS, 'abas-pc.png') });
        confere(erros.length === 0, 'PC: sem erros no console', erros.join(' | '));
        await contexto.close();
      }
      for (const aparelho of [APARELHOS.tablet, APARELHOS.s23]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho);
        const nome = aparelho.nome;
        await abrirModelo(pagina, arq.pernaSapato);
        await pagina.tap('#aba-cortar');
        await pagina.waitForTimeout(300);
        let t = await tela(pagina);
        confere(t.aba === 'cortar' && t.corte === 'plano' && !t.aberto, `${nome}: tocar em Cortar liga o plano e deixa a peça à vista`, JSON.stringify(t));
        await pagina.tap('#fita [data-ferramenta="plano"]');
        await pagina.waitForTimeout(300);
        t = await tela(pagina);
        confere(t.aberto && t.titulo === 'Plano' && t.sobra <= 0, `${nome}: tocar de novo abre as opções`);
        const miudos = await alvosPequenos(pagina);
        confere(!miudos.length, `${nome}: opções com 44 px ou mais`, miudos.join(', '));
        await pagina.tap('#fita [data-ferramenta="plano"]');
        await pagina.waitForTimeout(300);
        confere(!(await tela(pagina)).aberto, `${nome}: e mais uma vez fecha`);
        const ruins = [];
        let aba = '';
        for (const x of FERRAMENTAS.filter((y) => !y.acao && y.precisa !== 'cor')) {
          if (x.aba !== aba) { aba = x.aba; await pagina.tap(`#aba-${aba}`); await esperarLivre(pagina); }
          const b = pagina.locator(`#fita [data-ferramenta="${x.id}"]`);
          if (!(await tela(pagina)).acesas.split(',').includes(x.id)) { await b.scrollIntoViewIfNeeded(); await b.tap(); }
          await esperarLivre(pagina);
          await pagina.evaluate(() => window.__fatiador.tela.lado('ajustes'));
          t = await tela(pagina);
          const peq = (await alvosPequenos(pagina)).filter((q) => !/ 18x18$/.test(q)); // a caixinha: quem recebe o toque é a linha inteira
          if (t.titulo !== x.nome || t.sobra > 0 || t.texto.length < 9 || peq.length) ruins.push(`${x.id}: ${JSON.stringify({ titulo: t.titulo, sobra: t.sobra, texto: t.texto.length, peq })}`);
        }
        confere(!ruins.length, `${nome}: todas as ferramentas cabem na folha, com alvos de 44 px`, ruins.join('\n'));
        const rolagem = await pagina.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
        confere(rolagem[0] <= rolagem[1], `${nome}: sem rolagem para o lado`);
        await pagina.screenshot({ path: join(RESULTADOS, `abas-${aparelho === APARELHOS.s23 ? 's23' : 'tablet'}.png`) });
        confere(erros.length === 0, `${nome}: sem erros no console`, erros.join(' | '));
        await contexto.close();
      }
    }

    // ---------------- atalhos com o foco num controle (etapa 1.14b) ----------------
    if (rodar('atalhos')) {
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      const foto = () => pagina.evaluate(() => {
        const f = window.__fatiador, m = f.estado.malha;
        return { objetos: m.objetos.length, passos: f.estado.historico.passos.filter((p) => !p.desfeito).length, indice: f.estado.historico.posicao, x: m.posicoes[m.indices[0] * 3], corte: f.estado.corte.ativo, foco: document.activeElement.id || document.activeElement.tagName };
      });
      await abrirModelo(pagina, arq.bambu);
      const inicio = await foto();
      await pagina.keyboard.press('m');
      await pagina.evaluate(() => window.__fatiador.pecas.escolher([1]));
      await pagina.keyboard.press('Delete');
      await esperarLivre(pagina);
      const semUma = await foto();
      const caixinha = await pagina.evaluate(() => {
        window.__fatiador.tela.mostrar('#mostrar-pintura');
        const el = [...document.querySelectorAll('input[type="checkbox"]')].find((c) => c.closest('label')?.getClientRects().length);
        el.focus();
        return document.activeElement === el ? el.id || el.name || 'sem nome' : '';
      });
      await pagina.keyboard.press('Space');
      await pagina.keyboard.press('Control+z');
      await esperarLivre(pagina);
      confere(semUma.objetos === inicio.objetos - 1 && !!caixinha && (await foto()).objetos === inicio.objetos, `Ctrl+Z funciona com o foco numa caixinha (${caixinha})`, JSON.stringify([inicio, semUma, await foto()]));
      // controle deslizante: a seta gira a peça, Ctrl+Z desfaz, Ctrl+S salva
      await pagina.evaluate(() => window.__fatiador.pecas.escolher([0]));
      await pagina.focus('#pecas-giro');
      await pagina.keyboard.press('Control+s');
      await pagina.waitForSelector('dialog[open]');
      confere(true, 'Ctrl+S salva com o foco num controle deslizante');
      await pagina.keyboard.press('Escape');
      await pagina.waitForFunction(() => !document.querySelector('dialog[open]'));
      // Ctrl+E num campo de número: exporta (e não abre a busca do navegador)
      await pagina.focus('#pecas-x');
      const baixado = await exportar(pagina, () => pagina.keyboard.press('Control+e'));
      confere(baixado.buffer.length > 500, 'Ctrl+E exporta com o foco num campo de número');
      // lista de escolha no foco: a seta troca a opção e a peça fica parada
      await pagina.evaluate(() => window.__fatiador.pecas.escolher([0]));
      const lista = pagina.locator('#conserto-forte select').first();
      await lista.focus();
      const antes = await foto(), v0 = await lista.evaluate((el) => { window.__lista = el; return el.selectedIndex; });
      await pagina.keyboard.press(v0 > 0 ? 'ArrowUp' : 'ArrowDown');
      await esperarLivre(pagina);
      const v1 = await pagina.evaluate(() => window.__lista.selectedIndex);
      confere((await foto()).x === antes.x && v1 !== v0, `seta com a lista no foco: troca a opção (${v0} → ${v1}) e a peça fica parada`, JSON.stringify([antes, await foto()]));
      // corte: Enter no botão que recebeu o foco pelo Tab aciona o botão; clicado, corta
      await pagina.keyboard.press('Escape');
      await abrirModelo(pagina, arq.pernaSapato);
      await pagina.evaluate(() => document.activeElement.blur());
      await pagina.keyboard.press('c');
      await pagina.evaluate(() => {
        const f = window.__fatiador, m = f.estado.malha, p = m.posicoes;
        const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
        for (let v = 0; v < p.length; v += 3) for (let e = 0; e < 3; e++) { lo[e] = Math.min(lo[e], p[v + e]); hi[e] = Math.max(hi[e], p[v + e]); }
        f.corte.definirPlano({ origem: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2] + 20.3], normal: [0, 0, 1] });
      });
      const inteira = await foto();
      await pagina.focus('#conteudo-corte [data-corte-conector="biscoito"]');
      await pagina.keyboard.press('Tab');
      const botao = await pagina.evaluate(() => document.activeElement.dataset.corteConector || '');
      await pagina.keyboard.press('Enter');
      await esperarLivre(pagina);
      const depois = await foto();
      confere(botao && depois.objetos === inteira.objetos && depois.corte && await pagina.evaluate((b) => window.__fatiador.estado.corte.opcoes.conector === b, botao), `corte: Enter no botão com o foco do Tab aciona o botão ("${botao}") e não corta`, JSON.stringify([inteira, depois]));
      await pagina.click('#conteudo-corte [data-corte-conector="nenhum"]');
      await pagina.keyboard.press('Enter');
      await esperarLivre(pagina);
      confere((await foto()).objetos === inteira.objetos + 1, 'corte: depois de clicar numa opção com o mouse, Enter corta', JSON.stringify([await foto(), await pagina.textContent('#avisos'), await pagina.evaluate(() => window.__fatiador.estado.corte.opcoes.conector)]));
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();
    }

    // ---------------- leitura de arquivos e detalhes (etapa 1.14e) ----------------
    if (rodar('leitura')) {
      const cubo = (x) => {
        const v = [[0, 0, 0], [20, 0, 0], [20, 20, 0], [0, 20, 0], [0, 0, 20], [20, 0, 20], [20, 20, 20], [0, 20, 20]];
        const f = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
        return `<mesh><vertices>${v.map((p) => `<vertex x="${p[0] + x}" y="${p[1]}" z="${p[2]}"/>`).join('')}</vertices><triangles>${f.map((t) => `<triangle v1="${t[0]}" v2="${t[1]}" v3="${t[2]}"/>`).join('')}</triangles></mesh>`;
      };
      const zip = new JSZip();
      zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>');
      zip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="r0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>');
      zip.file('3D/3dmodel.model', `<?xml version="1.0"?><model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><basematerials id="1"><base name="a" displaycolor="#D01020"/><base name="b" displaycolor="#1030D0"/></basematerials><object id="2" type="model" pid="1" pindex="0">${cubo(0)}</object><object id="3" type="model" pid="1" pindex="1">${cubo(30)}</object></resources><build><item objectid="2"/><item objectid="3"/></build></model>`);
      zip.file('Metadata/plate_1.png', Buffer.from(ladrilhoMapa())); // a foto do arquivo original
      await mkdir(join(RESULTADOS, 'modelos'), { recursive: true });
      const caminho3mf = join(RESULTADOS, 'modelos', 'cores-padrao.3mf');
      await writeFile(caminho3mf, await zip.generateAsync({ type: 'nodebuffer' }));
      const cortado = join(RESULTADOS, 'modelos', 'pela-metade.stl');
      const stl = Buffer.alloc(84 + 50 * 20);
      stl.writeUInt32LE(900, 80);
      await writeFile(cortado, stl);
      for (const aparelho of [APARELHOS.pc4gb, APARELHOS.s23]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho);
        confere(/GLB/.test(await pagina.textContent('#vazio')) && /PLY/.test(await pagina.textContent('#vazio')), `${aparelho.nome}: a tela vazia diz que também abre GLB e PLY`);
        await pagina.click('#botao-arquivo');
        const topo = await pagina.evaluate(() => {
          const c = (q) => { const r = document.querySelector(q).getBoundingClientRect(); return { w: r.width, h: r.height, x1: r.right, y1: r.bottom }; };
          return { apps: c('#botao-apps'), versao: c('#versao'), tema: c('#menu-arquivo .botao-tema'), w: innerWidth, h: innerHeight };
        });
        confere(topo.apps.h >= (aparelho === APARELHOS.s23 ? 44 : 38) && [topo.apps, topo.versao, topo.tema].every((c) => c.w > 0 && c.x1 <= topo.w && c.y1 <= topo.h), `${aparelho.nome}: o menu Arquivo mostra Apps, a versão e o tema, inteiros na tela`, JSON.stringify(topo));
        await pagina.keyboard.press('Escape');
        confere(!(await visivelNaTela(pagina, '#menu-arquivo')), `${aparelho.nome}: Esc fecha o menu Arquivo`);
        await abrirModelo(pagina, caminho3mf);
        await pagina.waitForTimeout(200);
        const cores = await pagina.evaluate(async () => {
          const f = window.__fatiador, c = f.estado.malha.corSuave;
          const png = await f.visualizador.capturarMiniatura(64);
          const b = await createImageBitmap(new Blob([png]));
          const t = new OffscreenCanvas(64, 64).getContext('2d');
          t.drawImage(b, 0, 0);
          const d = t.getImageData(0, 0, 64, 64).data;
          let v = 0, a = 0;
          for (let k = 0; k < d.length; k += 4) if (d[k + 3] > 200) { if (d[k] > d[k + 2] + 60) v++; else if (d[k + 2] > d[k] + 60) a++; }
          return { tem: !!c, v, a };
        });
        confere(cores.tem && cores.v > 50 && cores.a > 50, `${aparelho.nome}: 3MF de outro programa abre colorido (${cores.v} pontos vermelhos, ${cores.a} azuis na foto)`, JSON.stringify(cores));
        await pagina.screenshot({ path: join(RESULTADOS, `leitura-3mf-cores-${aparelho === APARELHOS.s23 ? 's23' : 'pc'}.png`) });
        const fotoDe = async () => {
          const b = await exportar(pagina, () => pagina.evaluate(() => { window.__fatiador.exportar3mf({ semPerguntar: true }); }));
          return Buffer.from(await (await JSZip.loadAsync(b.buffer)).file('Metadata/plate_1.png').async('uint8array'));
        };
        const original = Buffer.from(ladrilhoMapa());
        const igual = (await fotoDe()).equals(original);
        await pagina.evaluate(() => { window.__fatiador.pecas.escolher([1]); return window.__fatiador.pecas.excluir(); });
        await esperarLivre(pagina);
        confere(igual && !(await fotoDe()).equals(original), `${aparelho.nome}: foto do 3MF fica a do arquivo sem mexer, e é refeita depois de mudar a peça`);
        // arquivo pela metade: diz o motivo e o trabalho continua
        await pagina.setInputFiles('#entrada-arquivo', cortado);
        await pagina.waitForFunction(() => /pela metade/.test(document.body.textContent), null, { timeout: 15000 });
        await pagina.waitForFunction(() => window.__fatiador.estado.malha && window.__fatiador.estado.malha.objetos.length === 1);
        confere(true, `${aparelho.nome}: STL pela metade diz o motivo, e o trabalho aberto continua`);
        confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
        await contexto.close();
      }
    }

    // ---------------- Mapas: internet que não responde e guardados (etapa 1.14d) ----------------
    if (rodar('mapas: internet ruim')) {
      for (const aparelho of [APARELHOS.pc4gb, APARELHOS.s23]) {
        const { contexto, pagina, erros } = await abrirApp(navegador, base, aparelho, 'mapas.html');
        const gerar = aparelho === APARELHOS.s23 ? '.barra-inferior [data-acao="gerar"]' : '#form-relevo .botao-gerar';
        const cancelar = async (texto) => {
          await pagina.waitForFunction((t) => !document.getElementById('baixando').hidden && new RegExp(t).test(document.getElementById('texto-baixando').textContent), texto, { timeout: 15000 });
          const alvo = await pagina.locator('#baixando button').boundingBox();
          await pagina.screenshot({ path: join(RESULTADOS, `mapas-baixando-${aparelho === APARELHOS.s23 ? 's23' : 'pc'}.png`) });
          await pagina.click('#baixando button');
          return alvo.height;
        };
        servicosMapa.travarRelevo = true;
        await pagina.click(gerar);
        const alvo = await cancelar('Baixando as alturas');
        await pagina.waitForFunction(() => !window.__mapas.baixando && document.getElementById('baixando').hidden);
        confere(alvo >= 44 && await pagina.isEnabled(gerar) && /cancelado/.test(await pagina.textContent('#avisos')), `${aparelho.nome}: relevo que não responde: Cancelar devolve a tela (alvo de ${Math.round(alvo)} px)`);
        servicosMapa.travarRelevo = false;
        servicosMapa.travarOsm = true;
        await pagina.click(gerar);
        await cancelar('Baixando a água');
        await pagina.waitForFunction(() => window.__mapas.resultado && !window.__mapas.calculando && !window.__mapas.baixandoOsm, null, { timeout: 30000 });
        confere(await pagina.isEnabled('.barra-inferior [data-acao="exportar"], .topo [data-acao="exportar"]') && /sai sem a água/.test(await pagina.textContent('#avisos')), `${aparelho.nome}: água que não responde: Cancelar, e o relevo sai sem ela, pronto para exportar`);
        servicosMapa.travarOsm = false;
        // guardados: mesmo nome e Desfazer, com as alturas
        const nGuardados = (n) => pagina.waitForFunction((k) => window.__mapas.guardados.length === k, n);
        await pagina.click('[data-acao="guardar"]');
        await nGuardados(1);
        await pagina.click('[data-acao="guardar"]');
        await pagina.click('#dialogo-pergunta [data-resposta="outro"]');
        await nGuardados(2);
        await pagina.locator('#lista-guardados .apagar-guardado').first().click();
        await nGuardados(1);
        await pagina.click('.acao-aviso');
        await nGuardados(2);
        const nome = await pagina.locator('#lista-guardados strong').first().textContent();
        await pagina.locator('#lista-guardados .abrir-guardado').first().click();
        await pagina.waitForFunction(() => /aberto/.test(document.getElementById('avisos').textContent) && window.__mapas.vista === 'relevo');
        confere(/\(2\)$/.test(nome), `${aparelho.nome}: guardar outro com o mesmo nome, apagar, desfazer e abrir com as alturas (${nome})`);
        confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
        await contexto.close();
      }
    }

    // ---------------- versão nova e Wi-Fi que não responde (etapa 1.14d) ----------------
    if (rodar('versão nova')) {
      const controle = { travado: false, nova: null };
      controle.mudar = (caminho, texto) => (controle.nova ? texto.replaceAll(VERSAO, controle.nova) : texto);
      const srv2 = await servidor(controle);
      const base2 = `http://127.0.0.1:${srv2.address().port}/`;
      const contexto = await navegador.newContext({ viewport: { width: 1280, height: 720 } });
      try {
        await contexto.route('https://cdn.jsdelivr.net/**', rotaCdn);
        await rotasServicosMapa(contexto);
        const pagina = await contexto.newPage();
        const pronto = (pg) => pg.waitForFunction(() => document.documentElement.dataset.pronto === 'sim', null, { timeout: 15000 });
        const caches = () => pagina.evaluate(async () => (await window.caches.keys()).filter((c) => c.startsWith('fatiador-app-')).join());
        await pagina.goto(base2 + 'oficina.html');
        await pagina.evaluate(() => navigator.serviceWorker.ready);
        await pagina.waitForFunction(() => navigator.serviceWorker.controller);
        const glb = await pagina.evaluate(async () => (await (await window.caches.open('fatiador-cdn')).keys()).filter((r) => /draco|meshopt_decoder/.test(r.url)).length);
        confere(glb === 3, 'os descompressores de GLB ficam guardados para usar sem internet', String(glb));
        // o servidor para de responder: abre na hora, pela cópia guardada
        controle.travado = true;
        for (const [pg, nome] of [['oficina.html', 'Oficina'], ['balcao.html', 'Balcão'], ['mapas.html', 'Mapas'], ['index.html', 'tela inicial']]) {
          const t0 = Date.now();
          await pagina.goto(base2 + pg, { waitUntil: 'domcontentloaded', timeout: 10000 });
          await pronto(pagina);
          confere(Date.now() - t0 < 6000, `Wi-Fi que não responde: ${nome} abre em ${((Date.now() - t0) / 1000).toFixed(1)} s`);
        }
        controle.travado = false;
        srv2.closeAllConnections();
        // sai uma versão nova com um trabalho aberto: avisa, e só troca quando mandar
        await pagina.goto(base2 + 'oficina.html');
        await pronto(pagina);
        await abrirModelo(pagina, arq.bambu);
        await pagina.evaluate(() => { window.__fatiador.pecas.escolher([1]); return window.__fatiador.pecas.excluir(); });
        controle.nova = 'v9.9.9';
        await pagina.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
        await pagina.waitForSelector('.acao-aviso', { timeout: 30000 });
        const lido = await pagina.evaluate(async () => (await (await fetch('js/config.js')).text()).match(/VERSAO = '([^']+)'/)[1]);
        confere(lido === VERSAO && (await caches()).split(',').length === 2, `a página aberta continua lendo só a versão dela (${lido})`);
        // com outra aba aberta não troca
        const outra = await contexto.newPage();
        await outra.goto(base2 + 'balcao.html');
        await pronto(outra);
        await pagina.click('.acao-aviso');
        await pagina.waitForFunction(() => /outra aba/.test(document.getElementById('avisos').textContent));
        confere(await pagina.textContent('#versao') === VERSAO, 'com outra aba aberta: avisa e não mistura as versões');
        await outra.close();
        await pagina.reload();
        await pagina.waitForSelector('#dialogo-confirmar[open]');
        await pagina.keyboard.press('Escape');
        await pagina.waitForSelector('.acao-aviso');
        await Promise.all([pagina.waitForEvent('load'), pagina.click('.acao-aviso')]);
        await pagina.waitForSelector('#dialogo-confirmar[open]', { timeout: 15000 });
        confere(await pagina.textContent('#versao') === 'v9.9.9' && /1 passo/.test(await pagina.textContent('#confirmar-texto')) && !(await caches()).includes(VERSAO), 'Atualizar: abre na versão nova, oferece continuar o trabalho e apaga a cópia velha');
        // na tela inicial troca sozinho
        controle.nova = 'v9.9.10';
        await pagina.goto(base2 + 'index.html');
        await pagina.waitForFunction(() => { const v = document.getElementById('versao'); return v && v.textContent === 'v9.9.10'; }, null, { timeout: 30000 });
        confere(true, 'na tela inicial a versão nova entra sozinha');
      } finally {
        await contexto.close();
        srv2.closeAllConnections();
        srv2.close();
      }
    }

    // ---------------- app instalável e offline ----------------
    console.log('\n[app instalável e offline]');
    if (rodar('app instalável e offline')) {
      const contexto = await navegador.newContext({ viewport: { width: 1280, height: 720 } });
      await contexto.route('https://cdn.jsdelivr.net/**', rotaCdn);
      const pagina = await contexto.newPage();
      const erros = [];
      pagina.on('pageerror', (e) => erros.push(String(e)));
      await pagina.goto(base + 'oficina.html');
      await pagina.evaluate(() => navigator.serviceWorker.ready);
      await pagina.waitForFunction(async () => {
        const n = (await (await caches.open('fatiador-cdn')).keys()).length;
        return n >= 5;
      }, null, { timeout: 30000 });
      confere(true, 'service worker guardou o app e as bibliotecas');
      await contexto.setOffline(true);
      await pagina.reload();
      await pagina.waitForFunction(() => document.documentElement.dataset.pronto === 'sim', null, { timeout: 30000 });
      confere(await pagina.textContent('#versao') === VERSAO, 'sem internet o app abre do mesmo jeito');
      await abrirModelo(pagina, arq.bambu);
      const e = await estado(pagina);
      confere(e.objetos.length === 2, 'sem internet ainda abre 3MF (worker e JSZip guardados)');
      const baixado = await exportar(pagina, () => pagina.click('.topo .botao-exportar'));
      confere(baixado.buffer.length > 500, 'sem internet também exporta 3MF');
      // o Balcão também abre sem internet (página, fontes e bibliotecas guardadas)
      await pagina.goto(base + 'balcao.html');
      await pagina.waitForFunction(() => document.documentElement.dataset.pronto === 'sim' && window.__balcao.resultado && !window.__balcao.calculando, null, { timeout: 30000 });
      await pagina.fill('#campo-texto', 'Offline');
      await pagina.waitForFunction(() => window.__balcao.resultado.receita.texto === 'Offline' && !window.__balcao.calculando, null, { timeout: 30000 });
      await pagina.click('#fontes [data-grupo-fontes="alta"]');
      await pagina.click('#fontes .fonte:has(input[value="anton"])');
      await pagina.waitForFunction(() => window.__balcao.resultado.receita.fonte === 'anton' && !window.__balcao.calculando, null, { timeout: 30000 });
      confere(await pagina.isHidden('#erro-inicio'), 'sem internet o Balcão abre e troca de fonte');
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();
    }

    // ---------------- modelos de referência do Yuri ----------------
    const pastaModelos = join(RAIZ, 'testes', 'modelos');
    const modelos = existsSync(pastaModelos)
      ? (await readdir(pastaModelos)).filter((n) => /\.(stl|obj|3mf|glb|gltf|ply|zip)$/i.test(n))
      : [];
    console.log(`\n[modelos de referência: ${modelos.length ? modelos.join(', ') : 'nenhum em testes/modelos/'}]`);
    if (modelos.length && rodar("modelos de referência")) {
      const { contexto, pagina, erros } = await abrirApp(navegador, base, APARELHOS.pc4gb);
      for (const nome of modelos) {
        const ms = await abrirModelo(pagina, join(pastaModelos, nome));
        const e = await estado(pagina);
        confere(e.triangulos > 0 && !e.erroVisivel, `${nome}: ${e.triangulos} triângulos, ${e.naTela} na tela, ${(ms / 1000).toFixed(1)} s, ${e.totalMB.toFixed(0)} MB`, e.erroVisivel);
        const selo = await pagina.textContent('#conteudo-modelo .selo');
        console.log(`      mesa: ${selo}`);
        if (/arco|smile/i.test(nome)) confere(/^Cab|^Cada objeto cabe/.test(selo), `${nome}: cada peça cabe na mesa da A1`, selo);
        await pagina.screenshot({ path: join(RESULTADOS, `modelo-${nome}.png`) });
        if (/arco|smile/i.test(nome)) {
          // seleção no modelo grande (PC de 4 GB): varinha por ângulo e casca no ponto mais alto, e laço
          await pagina.evaluate(() => window.__fatiador.visualizador.enquadrar('cima'));
          await pagina.waitForTimeout(100);
          const alto = await pagina.evaluate(() => {
            const m = window.__fatiador.estado.malha;
            let melhor = -Infinity, tm = 0;
            for (let t = 0; t < m.indices.length / 3; t++) {
              const a = m.indices[t * 3] * 3, b = m.indices[t * 3 + 1] * 3, c = m.indices[t * 3 + 2] * 3;
              const z = (m.posicoes[a + 2] + m.posicoes[b + 2] + m.posicoes[c + 2]) / 3;
              const nz = (m.posicoes[b] - m.posicoes[a]) * (m.posicoes[c + 1] - m.posicoes[a + 1]) - (m.posicoes[b + 1] - m.posicoes[a + 1]) * (m.posicoes[c] - m.posicoes[a]);
              if (nz > 0 && z > melhor) { melhor = z; tm = t; }
            }
            const i = m.indices, p = m.posicoes;
            return [0, 1, 2].map((k) => (p[i[tm * 3] * 3 + k] + p[i[tm * 3 + 1] * 3 + k] + p[i[tm * 3 + 2] * 3 + k]) / 3);
          });
          const pt = await naTela(pagina, alto);
          const tempos = await pagina.evaluate(([x, y]) => {
            const f = window.__fatiador;
            const r = {};
            f.mudarOpcaoSelecao({ modo: 'angulo', angulo: 30, ferramenta: 'varinha' });
            let t0 = performance.now();
            r.acertou = f.usarVarinha({ x, y });
            r.angulo = performance.now() - t0;
            r.nAngulo = f.estado.sel.resumo ? f.estado.sel.resumo.triangulos : 0;
            f.mudarOpcaoSelecao({ modo: 'casca' });
            t0 = performance.now();
            f.usarVarinha({ x, y });
            r.casca = performance.now() - t0;
            r.nCasca = f.estado.sel.resumo ? f.estado.sel.resumo.triangulos : 0;
            const c = f.visualizador.renderer.domElement.getBoundingClientRect();
            t0 = performance.now();
            f.usarLaco([[c.left + c.width * 0.3, c.top + c.height * 0.3], [c.left + c.width * 0.7, c.top + c.height * 0.3], [c.left + c.width * 0.7, c.top + c.height * 0.7], [c.left + c.width * 0.3, c.top + c.height * 0.7]]);
            r.laco = performance.now() - t0;
            r.nLaco = f.estado.sel.resumo ? f.estado.sel.resumo.triangulos : 0;
            r.destacados = f.visualizador.triangulosDestacados();
            f.mudarOpcaoSelecao({ modo: 'cor' });
            return r;
          }, [pt.x, pt.y]);
          const depoisSel = await estado(pagina);
          confere(tempos.acertou && tempos.nAngulo > 0 && tempos.nCasca >= tempos.nAngulo && tempos.nLaco > 0 && tempos.destacados > 0,
            `${nome}: seleção — ângulo ${tempos.nAngulo} tri em ${tempos.angulo.toFixed(0)} ms (com a vizinhança), casca ${tempos.nCasca} em ${tempos.casca.toFixed(0)} ms, laço ${tempos.nLaco} em ${tempos.laco.toFixed(0)} ms; ${depoisSel.totalMB.toFixed(0)} MB`);
          await pagina.screenshot({ path: join(RESULTADOS, `selecao-${nome}.png`) });
          await pagina.evaluate(() => window.__fatiador.ajustarSelecao('limpar'));
        }
        if (/\.3mf$/i.test(nome)) {
          const original = await ler3mf(readFileSync(join(pastaModelos, nome)), JSZip);
          const t0 = Date.now();
          const baixado = await exportar(pagina, async () => {
            await pagina.click('.topo .botao-exportar');
            // malha com problema ou peça fora da placa (ex.: o cartoon boy): o app pergunta
            // antes (uma pergunta de cada vez); aqui é o teste de ida e volta: "Exportar assim"
            for (let k = 0; k < 3; k++) {
              const perguntou = await pagina.waitForFunction(() => document.getElementById('dialogo-confirmar').open, null, { timeout: 3000 }).then(() => true).catch(() => false);
              if (!perguntou) break;
              console.log(`      pergunta antes de exportar: ${await pagina.textContent('#confirmar-titulo')}`);
              await pagina.click('#confirmar-nao');
              await pagina.waitForTimeout(200);
            }
          });
          const seg = (Date.now() - t0) / 1000;
          const depois = await estado(pagina);
          const volta = await ler3mf(baixado.buffer, JSZip);
          let iguais = volta.indices.length === original.indices.length && volta.posicoes.length === original.posicoes.length;
          // até 0,0001 mm: peça girada (Tripo) volta com o arredondamento do texto do 3MF
          for (let i = 0; iguais && i < original.posicoes.length; i++) if (Math.abs(original.posicoes[i] - volta.posicoes[i]) > 1e-4) iguais = false;
          const mesmo = (a, b, campo) => (!a && !b) || (a && b && Buffer.compare(Buffer.from(a[campo]), Buffer.from(b[campo])) === 0
            && a.inicio.every((v, i) => v === b.inicio[i]));
          const pinturaIgual = mesmo(original.pinturaCor, volta.pinturaCor, 'codigos') && mesmo(original.pinturaOutros, volta.pinturaOutros, 'atributos');
          confere(iguais && pinturaIgual && volta.objetos.length === original.objetos.length
            && JSON.stringify(volta.placas.map((p) => p.objetos)) === JSON.stringify(original.placas.map((p) => p.objetos))
            && JSON.stringify(volta.objetos.map((o) => o.partes.map((p) => p.extrusora))) === JSON.stringify(original.objetos.map((o) => o.partes.map((p) => p.extrusora))),
          `${nome}: exportado e relido igual (${seg.toFixed(1)} s, ${(baixado.buffer.length / 1048576).toFixed(1)} MB, pintura ${volta.trianguloPintados} triângulos, ${depois.totalMB.toFixed(0)} MB em uso depois)`);
          if (/^boneco_smile_conectores/i.test(nome)) { // (o smile azul e branco, sem pintura e com 1,9 milhão de triângulos, só faz a ida e volta)
            await conferirXml(pagina, baixado.buffer, nome);
            confere(e.pintura && e.pintura.pintados === 147643 && e.pintura.estados.join() === '2', `${nome}: pintura azul dos tênis lida (${e.pintura ? e.pintura.pintados : 0} triângulos)`);
            // histórico no modelo grande: trocar a cor e desfazer (rápido e pela receita)
            const antes = await assinaturaPintura(pagina);
            let t0h = Date.now();
            await pagina.evaluate(() => window.__fatiador.trocarPintura({ de: 2, para: 1 }));
            const msTroca = Date.now() - t0h;
            t0h = Date.now();
            await pagina.evaluate(() => window.__fatiador.desfazer());
            await esperarLivre(pagina);
            const msRapido = Date.now() - t0h;
            const igualRapido = await assinaturaPintura(pagina) === antes;
            await pagina.evaluate(() => window.__fatiador.refazer());
            await esperarLivre(pagina);
            // sem a volta guardada (como acima do limite de memória): reabre e refaz
            await pagina.evaluate(() => { for (const p of window.__fatiador.estado.historico.passos) { p.volta = null; p.voltaBytes = 0; } });
            t0h = Date.now();
            await pagina.evaluate(() => window.__fatiador.desfazer());
            await esperarLivre(pagina);
            const msReabrir = Date.now() - t0h;
            const depoisH = await estado(pagina);
            confere(igualRapido && await assinaturaPintura(pagina) === antes && depoisH.pintura.estados.join() === '2',
              `${nome}: trocar cor ${msTroca} ms; desfazer rápido ${msRapido} ms; desfazer reabrindo ${(msReabrir / 1000).toFixed(1)} s, ${depoisH.totalMB.toFixed(0)} MB; pintura volta igual`);
          }
        }
      }
      confere(erros.length === 0, 'sem erros no console', erros.join(' | '));
      await contexto.close();
    }

    confere(errosCdn.length === 0, 'bibliotecas do CDN batem com as versões fixas', errosCdn.join(', '));
  } finally {
    await navegador.close();
    srv.close();
  }
  console.log(`\n${passou} ok, ${falhas} falha(s). Capturas de tela em testes/resultados/`);
  process.exit(falhas ? 1 : 0);
}

principal().catch((e) => {
  console.error(e);
  process.exit(1);
});
