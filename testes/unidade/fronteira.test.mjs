// Fronteira entre a base comum e os apps (etapa 1.12b).
// A base (js/base/) serve a todos os apps: nunca importa nada de um app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const APPS = ['oficina', 'mapas', 'balcao', 'estudio'];

function arquivos(pasta) {
  const lista = [];
  for (const nome of readdirSync(join(RAIZ, pasta))) {
    const c = join(pasta, nome);
    if (statSync(join(RAIZ, c)).isDirectory()) lista.push(...arquivos(c));
    else if (nome.endsWith('.js')) lista.push(c.replaceAll('\\', '/'));
  }
  return lista;
}

/** Caminhos que um arquivo usa: import estático, import() e new URL(…, import.meta.url). */
function dependencias(arquivo) {
  const texto = readFileSync(join(RAIZ, arquivo), 'utf8');
  const deps = [];
  for (const m of texto.matchAll(/(?:from\s+|import\(\s*|new URL\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g)) {
    deps.push(relative(RAIZ, normalize(join(RAIZ, dirname(arquivo), m[1]))).replaceAll('\\', '/'));
  }
  return deps;
}

test('a base nunca importa de um app', () => {
  const base = arquivos('js/base');
  assert.ok(base.length > 30, 'a base tem os arquivos comuns');
  for (const arq of base) {
    for (const dep of dependencias(arq)) {
      assert.ok(dep.startsWith('js/base/') || dep === 'js/config.js' || dep.startsWith('assets/'),
        `${arq} importa ${dep} (a base só pode usar a base e o config)`);
    }
  }
});

test('um app não importa de outro app; a tela inicial só usa a base', () => {
  for (const app of APPS) {
    let lista;
    try { lista = arquivos(`js/${app}`); } catch { continue; }
    for (const arq of lista) {
      for (const dep of dependencias(arq)) {
        const outro = APPS.find((a) => a !== app && dep.startsWith(`js/${a}/`));
        assert.ok(!outro, `${arq} importa ${dep} (de outro app)`);
      }
    }
  }
  for (const dep of dependencias('js/inicio.js')) {
    assert.ok(dep.startsWith('js/base/') || dep === 'js/config.js', `inicio.js importa ${dep}`);
  }
});

test('não sobrou nada nas pastas antigas', () => {
  for (const velha of ['core', 'io', 'ops', 'ui', 'workers']) {
    let sobra = [];
    try { sobra = arquivos(`js/${velha}`); } catch { /* pasta não existe: certo */ }
    assert.deepEqual(sobra, [], `js/${velha}/ ainda tem arquivos`);
  }
});

test('registro: a base conhece só a mesa; a Oficina registra as dela', async () => {
  const base = await import('../../js/base/operacoes.js');
  const mesa = Object.keys(base.OPERACOES).sort();
  assert.deepEqual(mesa, base.DA_MESA.map((o) => o.tipo).sort());
  assert.equal(mesa.length, 9);
  assert.throws(() => base.operacao('recortar'), /desconhecida/, 'sem a Oficina, recortar não existe');
  const oficina = await import('../../js/oficina/operacoes.js');
  assert.equal(Object.keys(oficina.OPERACOES).length, 17, 'mesa + Oficina = as 17 operações de antes');
  for (const t of ['recortar', 'cortar', 'por-de-pe', 'incrustar', 'pintar', 'consertar', 'fundir', 'alisar']) {
    assert.equal(base.operacao(t), oficina.operacao(t), `${t} no mesmo registro`);
  }
  // cada operação da pasta ops da Oficina está registrada
  for (const arq of readdirSync(join(RAIZ, 'js/oficina/ops'))) {
    const mod = await import(`../../js/oficina/ops/${arq}`);
    for (const v of Object.values(mod)) {
      if (v && typeof v === 'object' && typeof v.tipo === 'string' && typeof v.aplicar === 'function') {
        assert.equal(oficina.OPERACOES[v.tipo], v, `${arq}: ${v.tipo} não registrada`);
      }
    }
  }
  assert.throws(() => base.registrar({ tipo: 'recortar', aplicar() {} }), /repetida/);
  assert.throws(() => base.registrar({ tipo: 'x' }), /sem aplicar/);
});

test('Oficina dividida: app.js curto e uma seção por arquivo (etapa 1.12c)', () => {
  const linhas = (c) => readFileSync(join(RAIZ, c), 'utf8').split('\n').length;
  assert.ok(linhas('js/oficina/app.js') < 500, `js/oficina/app.js tem ${linhas('js/oficina/app.js')} linhas`);
  const secoes = readdirSync(join(RAIZ, 'js/oficina/secoes'));
  assert.ok(secoes.length >= 10, 'as seções da tela em js/oficina/secoes/');
  for (const s of secoes) assert.ok(linhas(`js/oficina/secoes/${s}`) < 800, `${s} grande demais`);
  // a página da Oficina carrega o app novo; o antigo não existe mais
  assert.match(readFileSync(join(RAIZ, 'oficina.html'), 'utf8'), /src="js\/oficina\/app\.js"/);
  assert.throws(() => statSync(join(RAIZ, 'js/app.js')));
  // nenhuma seção importa o app.js (ele só liga as partes)
  for (const s of secoes) {
    for (const dep of dependencias(`js/oficina/secoes/${s}`)) assert.notEqual(dep, 'js/oficina/app.js', `${s} importa o app.js`);
  }
});
