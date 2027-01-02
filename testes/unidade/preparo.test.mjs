// Bloco 2.13: "Preparar boneco". A lista do que dá para fazer, a ordem dos passos e a corrente
// inteira (cada passo com a receita que a lista montou), com a malha fechada no fim.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import earcut from 'earcut';
import JSZip from 'jszip';
import { fechado, volume } from '../cortar-boneco-comum.mjs'; // (liga o manifold e o earcut)
import { bonecoSimples, bonecoListrado, bonecoDoArquivo } from '../modelos-boneco.mjs';
import { caixa, modelo } from '../modelos-encontros.mjs';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { filamentoDaParte } from '../../js/base/projeto.js';
import { corPrincipal } from '../../js/oficina/nucleo/selecao.js';
import { diagnosticar } from '../../js/oficina/nucleo/diagnostico.js';
import { planejarPasso, formaDoBoneco, filamentosUsados, CORTE_SOZINHO, GIRO_SOZINHO } from '../../js/oficina/nucleo/preparo.js';
import { passosDoPreparo } from '../../js/oficina/nucleo/preparo-passos.js';
import { carregarOperacoes, operacaoPronta } from '../../js/oficina/operacoes.js';
import { conferirPronto } from '../../js/oficina/nucleo/preparo-conferencia.js';
import { juntarEscolhas } from '../../js/oficina/nucleo/preparo-escolhas.js';
import { linhasDaConferencia, passoLigado } from '../../js/oficina/ui/painel-preparar.js';

const diagnostico = (m) => diagnosticar(m, { earcut });
const planejar = (m, passo, mais = {}) => planejarPasso(m, passo, { diagnostico, ...mais });
const ENCAIXES = { biscoito: { comprimento: 'auto', quantos: 'auto', folga: 0.15 }, pino: { diametro: 5, comprimento: 12, quantos: 'auto', folga: 0.15 } };

/** Faz o que a página faz em "Fazer tudo": planeja cada passo no modelo de agora e aplica. */
async function fazerTudo(m, fora = []) {
  const feitos = [];
  for (const { id, conta } of passosDoPreparo(formaDoBoneco(m).emPecas)) {
    if (!conta || fora.includes(id)) continue;
    const r = await planejar(m, id);
    if (r.estado !== 'fazer') continue;
    for (const op of r.ops) {
      await carregarOperacoes([op.tipo]);
      const params = { ...op.params, ...(op.folga ? { folga: 0.15, perfil: 'multifila' } : {}), ...(op.encaixes ? ENCAIXES : {}) };
      feitos.push({ id, tipo: op.tipo, info: (await operacaoPronta(op.tipo).aplicar(m, params)).info });
    }
  }
  return feitos;
}
const cores = (m) => { const r = {}; for (const o of m.objetos) for (const p of o.partes) { const f = filamentoDaParte(p, o); r[f] = (r[f] || 0) + volume(m, p); } return r; };
const tudoFechado = (m) => m.objetos.filter((o) => !fechado(m, o)).map((o) => o.nome);

test('a ordem: inteiro faz as faixas antes de dividir; em peças, encaixa antes das faixas', () => {
  const ids = (x) => passosDoPreparo(x).map((p) => p.id).join();
  assert.equal(ids(false), 'malha,cores,pe,prop,base,faixas,dividir,detalhes,placas');
  assert.equal(ids(true), 'malha,cores,pe,prop,base,dividir,faixas,detalhes,placas');
  assert.equal(passosDoPreparo(true).find((p) => p.id === 'dividir').nome, 'Encaixar as peças');
});

test('boneco inteiro: a lista diz o que achou e não muda a malha', async () => {
  const m = bonecoListrado(), antes = [m.posicoes.slice(), m.indices.slice(), m.objetos.length];
  const r = {};
  for (const id of ['malha', 'cores', 'pe', 'faixas', 'dividir', 'detalhes']) r[id] = await planejar(m, id);
  assert.equal(r.dividir.forma.emPecas, false);
  assert.equal(r.faixas.estado, 'fazer');
  assert.ok(r.faixas.previa.trocas[0].cortes.length >= 2, 'as trocas de cor para desenhar na peça');
  assert.equal(r.dividir.estado, 'fazer');
  assert.match(r.dividir.texto, /^6 partes: .*Cabeça/);
  assert.equal(r.dividir.previa.planos.length, 5);
  assert.equal(r.detalhes.estado, 'fazer');
  assert.equal(r.cores.estado, 'nada');
  assert.deepEqual(filamentosUsados(m), [1, 2, 3, 4]);
  assert.deepEqual([m.posicoes, m.indices, m.objetos.length], antes);
});

test('faixas maciças: a mão ao lado da camisa, na cor da pele, não ganha a cor da listra', async () => {
  const m = bonecoListrado();
  await carregarOperacoes(['faixas-macicas']);
  const { ops } = await planejar(m, 'faixas');
  await operacaoPronta('faixas-macicas').aplicar(m, ops[0].params);
  let certa = 0, errada = 0;
  for (const p of m.objetos[0].partes) {
    for (let t = p.primeiroTriangulo; t < p.primeiroTriangulo + p.numTriangulos; t++) {
      const v = [0, 1, 2].map((e) => m.indices[t * 3 + e] * 3), meio = [0, 1, 2].map((e) => v.reduce((s, x) => s + m.posicoes[x + e], 0) / 3);
      const tampa = v.every((x) => Math.abs(m.posicoes[x + 2] - m.posicoes[v[0] + 2]) < 1e-3);
      if (Math.abs(meio[0] - 128) < 30 || meio[2] > 63 || tampa) continue; // só a ponta de baixo das mãos
      if (corPrincipal(m.pinturaCor, t, filamentoDaParte(p, m.objetos[0])) === 1) certa++; else errada++;
    }
  }
  assert.ok(certa > 20, `${certa} triângulos na cor da mão`);
  assert.equal(errada, 0);
});

test('fazer tudo no boneco inteiro: faixas, 5 juntas com pino e olhos; tudo fechado e o 3MF volta igual', async () => {
  const m = bonecoListrado(), feitos = await fazerTudo(m);
  const de = (id) => feitos.filter((x) => x.id === id);
  assert.deepEqual(feitos.map((x) => x.id).filter((x, i, l) => l.indexOf(x) === i).filter((x) => ['faixas', 'dividir', 'detalhes'].includes(x)), ['faixas', 'dividir', 'detalhes']);
  assert.ok(de('dividir')[0].info.juntas.every((j) => j.cortou) && de('dividir')[0].info.juntas.length === 5);
  assert.ok(de('dividir')[0].info.pinos >= 5, `${de('dividir')[0].info.pinos} pinos`);
  assert.equal(de('detalhes')[0].info.pecas.length, 2, 'os dois olhos');
  assert.deepEqual(tudoFechado(m), []);
  const c = cores(m);
  assert.ok(c[2] > 1000 && c[3] > 1000 && c[4] > 50, JSON.stringify(c));
  const g = await gravar3mf(m), v = await ler3mf(Buffer.concat(g.pedacos.map((x) => Buffer.from(x.buffer, x.byteOffset, x.length))), JSZip);
  assert.equal(v.objetos.length, m.objetos.length);
  // de novo: o boneco já dividido conta como em peças, e não há mais o que encaixar
  assert.equal(formaDoBoneco(m).emPecas, true);
  assert.equal((await planejar(m, 'dividir')).estado, 'nada');
  assert.equal((await planejar(m, 'detalhes')).estado, 'nada');
});

test('base para os pés: vem desligada; ligada, entra antes de dividir e conta como acessório, não como peça', async () => {
  const m = bonecoListrado(), r = await planejar(m, 'base');
  assert.equal(r.estado, 'pode');
  assert.match(r.texto, /base redonda de \d+ mm/);
  assert.equal(passoLigado({ planos: { base: r }, escolhas: {}, desligados: new Set() }, 'base'), false);
  await carregarOperacoes(['base-pes', 'cortar']);
  await operacaoPronta('base-pes').aplicar(m, { ...r.ops[0].params, folga: 0.15 });
  assert.equal(formaDoBoneco(m).emPecas, false, 'continua sendo um boneco inteiro');
  assert.equal((await planejar(m, 'base')).estado, 'nada');
  const d = await planejar(m, 'dividir');
  assert.equal(d.estado, 'fazer');
  await operacaoPronta('cortar').aplicar(m, { ...d.ops[0].params, ...ENCAIXES });
  assert.deepEqual(tudoFechado(m), []);
  assert.ok(m.objetos.some((o) => o.pino && o.pino.base), 'a base continua lá');
  const c = await conferirPronto(m);
  assert.equal(c.pecas, 7, 'seis partes e a base');
});

test('boneco que já vem em peças: encaixa, e o Pôr de pé fica de fora', async () => {
  const m = modelo([['corpo', caixa([108, 118, 0], [148, 138, 50])], ['cabeca', caixa([118, 120, 44], [138, 136, 80])]]);
  assert.equal(formaDoBoneco(m).emPecas, true);
  assert.equal((await planejar(m, 'pe')).estado, 'nada');
  const r = await planejar(m, 'dividir');
  assert.equal(r.estado, 'fazer', r.texto);
  assert.deepEqual(r.ops.map((o) => o.tipo), ['encaixar-pecas']);
  await fazerTudo(m);
  assert.deepEqual(tudoFechado(m), []);
  assert.equal((await planejar(m, 'dividir')).estado, 'nada', 'já encaixado');
});

test('Pôr de pé: sozinho só até o limite; mais que isso vem desligado', async () => {
  const medir = async (m) => { const r = await planejar(m, 'pe'), p = r.ops[0].params; return { r, corte: p.corte, giro: (Math.acos(Math.min(1, -p.normal[2])) * 180) / Math.PI }; };
  const muito = await medir(bonecoSimples());
  assert.ok(muito.corte > CORTE_SOZINHO);
  assert.equal(muito.r.estado, 'pode', muito.r.texto);
  assert.match(muito.r.avisos[0], /desligado/);
  const pouco = await medir(await bonecoDoArquivo('cartoon boy 3d model(1).3mf'));
  assert.ok(pouco.corte <= CORTE_SOZINHO && pouco.giro <= GIRO_SOZINHO);
  assert.equal(pouco.r.estado, 'fazer', pouco.r.texto);
});

test('cor de textura: as cores vêm primeiro, até 4, e faixas e detalhes ficam para depois', async () => {
  const m = bonecoSimples();
  m.corSuave = { cores: new Uint8Array(m.indices.length) };
  const r = await planejar(m, 'cores');
  assert.equal(r.ops[0].params.maximo, 4);
  assert.equal((await planejar(m, 'faixas')).estado, 'depois');
  assert.equal((await planejar(m, 'detalhes')).estado, 'depois');
});

test('mais cores que o AMS: avisa, e não junta sozinho', async () => {
  const m = bonecoListrado();
  m.objetos[0].partes[0].extrusora = 5; m.objetos[0].partes[1].extrusora = 6;
  const r = await planejar(m, 'cores');
  assert.equal(r.estado, 'nada');
  assert.match(r.avisos[0], /4 cores/);
});

test('cancelar no meio da procura para mesmo', async () => {
  await assert.rejects(planejar(bonecoSimples(), 'dividir', { respirar: async () => { throw new Error('cancelado'); } }), /cancelado/);
});

test('boneco com cor de textura (Tripo, Meshy): as cores viram filamento e o resto segue a partir delas', async () => {
  const m = bonecoListrado(), RGB = { 1: [225, 226, 228], 2: [200, 40, 40], 3: [30, 70, 190], 4: [235, 190, 40] };
  // a mesma camisa listrada, mas pintada na textura (sem filamento nenhum)
  m.corSuave = new Uint8Array(m.indices.length * 3);
  for (let t = 0; t < m.indices.length / 3; t++) for (let e = 0; e < 3; e++) m.corSuave.set(RGB[corPrincipal(m.pinturaCor, t, 1)], t * 9 + e * 3);
  m.pinturaCor = null;
  m.filamentos = [];
  assert.equal((await planejar(m, 'faixas')).estado, 'depois');
  const feitos = await fazerTudo(m), ids = feitos.map((x) => x.id);
  assert.equal(ids[0], 'cores');
  assert.ok(feitos[0].info.cores.length <= 4);
  for (const id of ['faixas', 'dividir', 'detalhes']) assert.ok(ids.includes(id), `${id}: ${ids.join()}`);
  assert.deepEqual(tudoFechado(m), []);
  assert.ok(filamentosUsados(m).length <= 4);
});

test('conferência do fim: conta peças e pinos, acha malha aberta, peça grande demais e o que nasce no ar', async () => {
  const m = bonecoListrado();
  await fazerTudo(m);
  const r = await conferirPronto(m);
  assert.equal(r.pecas + r.pinos, m.objetos.length);
  assert.ok(r.pinos >= 5 && r.pecas === 8, `${r.pecas} ${r.pinos}`);
  assert.deepEqual([r.abertas, r.grandes, r.noAr], [[], [], []]);
  assert.deepEqual(r.filamentos, [1, 2, 3, 4]);
  assert.ok(r.purga.trocas > 0 && r.semApoio.length > 0);
  assert.ok(linhasDaConferencia(r).filter((x) => x.id !== 'ar').every((x) => x.certo));
  // uma peça sem um triângulo é aberta; esticada, não cabe
  const alvo = m.objetos[0];
  m.indices[alvo.primeiroTriangulo * 3 + 1] = m.indices[alvo.primeiroTriangulo * 3];
  const usados = new Set(m.indices.subarray(alvo.primeiroTriangulo * 3, (alvo.primeiroTriangulo + alvo.numTriangulos) * 3));
  for (const v of usados) m.posicoes[v * 3] *= 12;
  const ruim = await conferirPronto(m), linhas = linhasDaConferencia(ruim);
  assert.deepEqual([ruim.abertas, ruim.grandes], [[alvo.nome], [alvo.nome]]);
  assert.deepEqual(linhas.filter((x) => !x.certo).map((x) => x.id), ['fechadas', 'cabe', 'ar']);
});

const junta = (gs) => { let n = 0; const I = [], P = []; for (const g of gs) { I.push(...Array.from(g.indices, (i) => i + n)); P.push(...g.posicoes); n = P.length / 3; } return { posicoes: Float64Array.from(P), indices: Uint32Array.from(I) }; };

test('conferência do fim: um T de braço caído nasce no ar', async () => {
  // poste com uma viga em cima e uma ponta pendurada nela, longe da mesa
  const m = modelo([['Poste', junta([caixa([0, 0, 0], [10, 10, 40]), caixa([5, 0, 35], [40, 10, 45]), caixa([30, 0, 15], [40, 10, 40])])]]);
  const r = await conferirPronto(m);
  assert.equal(r.noAr.length, 1);
  assert.ok(Math.abs(r.noAr[0].soltas[0].altura - 15) < 2, JSON.stringify(r.noAr));
  assert.match(linhasDaConferencia(r).find((x) => x.id === 'ar').texto, /Um lugar nasce no ar/);
});

test('escolhas guardadas: só o que foi desligado fica para o próximo boneco', () => {
  let d = juntarEscolhas(new Set(), [{ id: 'faixas', ligado: false }, { id: 'dividir', ligado: true }]);
  assert.deepEqual([...d], ['faixas']);
  d = juntarEscolhas(d, [{ id: 'dividir', ligado: true }]); // este boneco não tinha listra: continua como estava
  assert.deepEqual([...d], ['faixas']);
  const s = { escolhas: {}, desligados: d, planos: { faixas: { estado: 'fazer' }, pe: { estado: 'pode' }, dividir: { estado: 'fazer' } } };
  assert.deepEqual(['faixas', 'pe', 'dividir'].map((id) => passoLigado(s, id)), [false, false, true]);
  assert.ok(passoLigado({ ...s, escolhas: { faixas: true } }, 'faixas'));
  assert.deepEqual([...juntarEscolhas(d, [{ id: 'faixas', ligado: true }])], []);
});
