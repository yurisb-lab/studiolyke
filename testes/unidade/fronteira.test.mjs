// Fronteira entre a base comum e os apps (etapa 1.12b).
// A base (js/base/) serve a todos os apps: nunca importa nada de um app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const APPS = ['oficina', 'mapas', 'balcao', 'personalizacao', 'economizar', 'estudio'];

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

test('registro: a base conhece só a mesa; a Oficina registra as fichas e carrega quando usa', async () => {
  const base = await import('../../js/base/operacoes.js');
  const mesa = Object.keys(base.OPERACOES).sort();
  assert.deepEqual(mesa, base.DA_MESA.map((o) => o.tipo).sort());
  assert.equal(mesa.length, 10);
  assert.throws(() => base.operacao('recortar'), /desconhecida/, 'sem a Oficina, recortar não existe');
  const oficina = await import('../../js/oficina/operacoes.js');
  const { FICHAS } = await import('../../js/oficina/fichas.js');
  assert.equal(Object.keys(oficina.OPERACOES).length, 45, 'mesa + Oficina = as 17 operações de antes + endireitar (2.8a) + simplificar (2.9a) + cores-filamentos (2.9b) + tampar-aberturas (2.9c) + pincel-cor (3.1a) + balde-cor (3.1b) + trocar-cor (3.2b) + encaixar-pecas (2.10b) + faixas-macicas (2.11) + destacar-detalhe (2.12) + marchetaria (3.5) + proporcoes (7.2) + texto (7.0a) + argola (7.0b) + trocar-cabeca (7.3) + oco (7.6) + base-pes (3.6) + low-poly (fase 4) + textura (fase 5) + papel, forma-por, forma-medidas, forma-juntar e forma-separar (aba Criar) + forma-nomes, forma-tamanhos e forma-guardada (C8) + forma-deformar (C9)');
  // antes de usar: só a ficha (o histórico já mostra e decide), sem o código
  for (const f of Object.values(FICHAS)) {
    assert.equal(base.operacao(f.tipo), f, `${f.tipo}: a ficha no registro`);
    assert.equal(base.carregada(f.tipo), false);
    assert.equal(typeof f.rotulo({}), 'string');
  }
  assert.throws(() => base.operacaoPronta('recortar'), /ainda não foi carregada/);
  assert.deepEqual(base.aplicarReceitas({}, [{ tipo: 'cortar', params: {} }]).falhas.map((x) => x.mensagem), ['A operação cortar ainda não foi carregada.']);
  // carregar: o código entra no lugar da ficha, com o mesmo nome, rótulo e jeito
  await base.carregarOperacoes(['recortar', 'recortar', 'filamento', 'nao-existe']);
  assert.ok(base.carregada('recortar') && !base.carregada('cortar'), 'só a pedida');
  await oficina.carregarTodas();
  const exemplos = [{}, { nome: 'Perna', posicao: 'no-lugar' }, { planos: [{}, {}], pino: true }, { corte: 2.25, nome: 'Boneco' },
    { todas: true, profundidade: 1.2, borda: -0.3, suavizar: 2, juntar: [3, 3, 9] }, { filamento: 0, cor: '#ff0000' },
    { resumo: '3 furos' }, { modo: 'voxels', resolucao: 0.25 }, { selecao: [1], limite: 0.1 }];
  for (const f of Object.values(FICHAS)) {
    const op = base.operacao(f.tipo);
    assert.ok(base.carregada(f.tipo) && op !== f && typeof op.aplicar === 'function', `${f.tipo} carregada`);
    for (const k of ['tipo', 'editavel', 'pesada', 'limpaSelecao']) assert.equal(op[k], f[k], `${f.tipo}.${k}`);
    for (const p of exemplos) assert.equal(op.rotulo(p), f.rotulo(p), `${f.tipo}: mesmo rótulo`);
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

test('carregar só quando usa: a página e o worker não importam o código pesado (etapa 1.12d)', () => {
  // tudo o que a página da Oficina carrega ao abrir (imports fixos, a partir do app.js)
  const fecho = (inicio) => {
    const vistos = new Set();
    const pilha = [inicio];
    while (pilha.length) {
      const f = pilha.pop();
      if (vistos.has(f)) continue;
      vistos.add(f);
      const texto = readFileSync(join(RAIZ, f), 'utf8');
      for (const m of texto.matchAll(/(?:^|\n)\s*(?:import|export)\s[^;]*?from\s+['"](\.{1,2}\/[^'"]+)['"]/g)) {
        pilha.push(relative(RAIZ, normalize(join(RAIZ, dirname(f), m[1]))).replaceAll('\\', '/'));
      }
    }
    return vistos;
  };
  const pagina = fecho('js/oficina/app.js');
  const worker = fecho('js/oficina/workers/carregar.js');
  for (const op of readdirSync(join(RAIZ, 'js/oficina/ops'))) {
    assert.ok(!pagina.has(`js/oficina/ops/${op}`), `a página carrega ops/${op} ao abrir`);
    assert.ok(!worker.has(`js/oficina/ops/${op}`), `o worker carrega ops/${op} sempre`);
  }
  for (const pesado of ['reparo', 'diagnostico', 'fundir', 'espessura', 'partes', 'folhas', 'alisar']) {
    assert.ok(!pagina.has(`js/oficina/nucleo/${pesado}.js`), `a página carrega nucleo/${pesado}.js ao abrir`);
    assert.ok(!worker.has(`js/oficina/nucleo/${pesado}.js`), `o worker carrega nucleo/${pesado}.js sempre`);
  }
  // (o leitor de 3MF fica: a pintura da base usa partes dele)
  for (const leitor of ['stl', 'obj', 'gltf', 'ply', '3mf-gravar']) {
    assert.ok(!worker.has(`js/base/io/${leitor}.js`), `o worker carrega io/${leitor}.js sempre`);
  }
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
