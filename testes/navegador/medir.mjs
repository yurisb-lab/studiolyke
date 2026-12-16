// Mede o peso da Oficina no perfil do PC de 4 GB (etapa 1.12d): tempo para abrir o app,
// código baixado (página e worker), memória do JS e tempo/memória para abrir o smile e o arco.
// Uso: node testes/navegador/medir.mjs [vezes]   (padrão: 3; mostra a mediana)
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const VEZES = Number(process.argv[2]) || 3;
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm' };
const MODELOS = ['boneco_smile_conectores.3mf', 'arco_rendilhado_A.3mf'].map((n) => join(RAIZ, 'testes', 'modelos', n)).filter(existsSync);

function servidor() {
  const srv = createServer(async (req, res) => {
    try {
      let c = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (c.endsWith('/')) c += 'index.html';
      const arq = join(RAIZ, c);
      if (!arq.startsWith(RAIZ)) throw new Error('fora');
      const dados = await readFile(arq);
      res.writeHead(200, { 'content-type': TIPOS[extname(arq)] || 'application/octet-stream' });
      res.end(dados);
    } catch { res.writeHead(404); res.end(); }
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv)));
}

async function rotaCdn(route) {
  const url = new URL(route.request().url());
  const m = /^\/npm\/((?:@[^/]+\/)?[^@/]+)@([^/]+)\/(.*)$/.exec(url.pathname);
  if (!m) return route.abort();
  const arq = join(RAIZ, 'node_modules', m[1], m[3]);
  if (!existsSync(arq)) return route.fulfill({ status: 404 });
  return route.fulfill({ status: 200, body: readFileSync(arq), headers: { 'content-type': arq.endsWith('.wasm') ? 'application/wasm' : 'text/javascript', 'access-control-allow-origin': '*' } });
}

const APARELHO = `(() => {
  Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: () => 4, configurable: true });
  for (const C of [self.WebGLRenderingContext, self.WebGL2RenderingContext]) {
    if (!C) continue;
    const orig = C.prototype.getParameter;
    C.prototype.getParameter = function (p) {
      if (p === 0x9246) return 'ANGLE (Intel, Intel(R) HD Graphics 520 Direct3D11 vs_5_0 ps_5_0, D3D11)';
      if (p === 0x9245) return 'Teste';
      return orig.call(this, p);
    };
  }
})();`;

const tamanho = (c) => { try { return readFileSync(join(RAIZ, c)).length; } catch { return 0; } };
const mediana = (l) => { const o = [...l].sort((a, b) => a - b); return o[Math.floor(o.length / 2)]; };

async function umaVez(navegador, base) {
  const contexto = await navegador.newContext({ viewport: { width: 1366, height: 768 }, serviceWorkers: 'block' });
  await contexto.route('https://cdn.jsdelivr.net/**', rotaCdn);
  await contexto.addInitScript(APARELHO);
  // cada pedido de .js (a página e cada worker pedem os módulos deles)
  const pedidos = [];
  contexto.on('request', (req) => {
    const u = new URL(req.url());
    if (u.origin + '/' === base && u.pathname.endsWith('.js')) pedidos.push(u.pathname);
  });
  const pagina = await contexto.newPage();
  const heap = async () => pagina.evaluate(() => { if (window.gc) window.gc(); return performance.memory.usedJSHeapSize / 1048576; });
  const t0 = Date.now();
  await pagina.goto(base + 'oficina.html');
  await pagina.waitForFunction(() => document.documentElement.dataset.pronto === 'sim', null, { timeout: 60000 });
  const r = { abrirApp: Date.now() - t0 };
  await pagina.waitForTimeout(300);
  r.heapInicio = await heap();
  const daPagina = async () => pagina.evaluate(() => performance.getEntriesByType('resource')
    .map((e) => new URL(e.name)).filter((u) => u.origin === location.origin && u.pathname.endsWith('.js')).map((u) => u.pathname));
  const paginaInicio = new Set(await daPagina());
  r.modulosPagina = paginaInicio.size;
  r.kbPagina = [...paginaInicio].reduce((t, c) => t + tamanho(c), 0) / 1024;
  const pedidosAntes = pedidos.length;
  for (const caminho of MODELOS) {
    const nome = caminho.split(/[\\/]/).pop();
    const t = Date.now();
    await pagina.setInputFiles('#entrada-arquivo', caminho);
    await pagina.waitForFunction((n) => {
      const e = window.__fatiador.estado;
      return !e.ocupado && e.malha && e.malha.nome === n;
    }, nome, { timeout: 120000 });
    r[nome] = { ms: Date.now() - t, heap: await heap() };
  }
  // o que o worker carregou ao abrir um modelo: os pedidos da última abertura, sem os da página
  const paginaFim = new Set(await daPagina());
  const doWorker = new Set(pedidos.slice(pedidosAntes).filter((c) => c.includes('/js/')));
  for (const c of paginaFim) if (!paginaInicio.has(c)) doWorker.delete(c);
  r.modulosPaginaFim = paginaFim.size;
  r.modulosWorker = doWorker.size;
  r.kbWorker = [...doWorker].reduce((t, c) => t + tamanho(c), 0) / 1024;
  await contexto.close();
  return r;
}

const srv = await servidor();
const base = `http://127.0.0.1:${srv.address().port}/`;
const navegador = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const rodadas = [];
try {
  for (let i = 0; i < VEZES; i++) rodadas.push(await umaVez(navegador, base));
} finally {
  await navegador.close();
  srv.close();
}
const m = (f) => mediana(rodadas.map(f));
console.log(`Oficina no perfil do PC de 4 GB (mediana de ${VEZES}):`);
console.log(`  abrir o app: ${m((r) => r.abrirApp)} ms; memória do JS ${m((r) => r.heapInicio).toFixed(1)} MB; página com ${m((r) => r.modulosPagina)} módulos (${m((r) => r.kbPagina).toFixed(0)} KB de código)`);
for (const caminho of MODELOS) {
  const nome = caminho.split(/[\\/]/).pop();
  console.log(`  ${nome}: ${m((r) => r[nome].ms)} ms; memória do JS ${m((r) => r[nome].heap).toFixed(1)} MB`);
}
console.log(`  depois de abrir os modelos: página com ${m((r) => r.modulosPaginaFim)} módulos; worker com ${m((r) => r.modulosWorker)} módulos (${m((r) => r.kbWorker).toFixed(0)} KB de código)`);
