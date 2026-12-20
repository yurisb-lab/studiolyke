// Etapa 2.9b — cores do modelo para filamentos: a cor própria do modelo (textura) vira
// poucos filamentos por peça, as cores parecidas de peças diferentes se juntam, o total
// respeita o máximo, as manchinhas somem, a parte de dentro das aberturas fica com a cor
// da borda, a receita refaz igual e o 3MF vai e volta. No modelo do Tripo, a "textura" é
// a pintura dele com ruído, e as aberturas recebem cores sujas (como no arquivo do Yuri).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { criarMalha } from '../../js/base/malha.js';
import { atualizarResumo, corSimples } from '../../js/base/pintura.js';
import { labDe } from '../../js/base/cor-suave.js';
import { todasAsPartes, filamentoDaParte } from '../../js/base/projeto.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { partePorTriangulo, areaTriangulo } from '../../js/oficina/nucleo/selecao.js';
import { acharAberturas } from '../../js/oficina/nucleo/aberturas.js';
import { coresParaFilamentos, paramsDasCores, ErroCores, hexDeLab } from '../../js/oficina/ops/cores-filamentos.js';
import { aplicarReceitas, operacao, carregarTodas } from '../../js/oficina/operacoes.js';
import { esfera } from '../gerar-modelos.mjs';

await carregarTodas();

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TRIPO = join(RAIZ, 'testes', 'modelos', 'tripo_convert_22b41b5c_fatiador.3mf');
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const deltaE = (a, b) => { const x = labDe(...hex(a)), y = labDe(...hex(b)); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };

/** Gerador de números de sempre (o teste dá sempre o mesmo resultado). */
function sorteio(semente = 1) {
  let s = semente;
  return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
}

/** Filamento de cada triângulo (pintura, ou o da parte). */
function filamentoDe(m) {
  const partes = todasAsPartes(m), de = partePorTriangulo(m);
  return (t) => {
    const e = m.pinturaCor ? corSimples(m.pinturaCor, t) : 0;
    return e > 0 ? e : filamentoDaParte(partes[de[t]].parte, partes[de[t]].objeto);
  };
}

/**
 * O Tripo da pasta de modelos como se viesse com textura: a cor de cada triângulo é a do
 * filamento dele, com ruído; 1 % de pintinhas de qualquer cor; as aberturas com cor suja.
 * Devolve { m, original (filamento de antes por triângulo), cores (as 6 de antes), aberturas }.
 */
async function tripoComTextura() {
  const m = await ler3mf(new Blob([readFileSync(TRIPO)]), JSZip);
  const nT = m.indices.length / 3;
  const fil = filamentoDe(m);
  const ab = acharAberturas(m);
  const rnd = sorteio(7);
  const cs = new Uint8Array(nT * 9);
  const original = new Uint8Array(nT);
  for (let t = 0; t < nT; t++) {
    original[t] = fil(t);
    let c = hex(m.filamentos[original[t] - 1].cor);
    if (ab.regiao[t] >= 0) c = [rnd() * 120, rnd() * 80, rnd() * 80];
    else if (rnd() < 0.01) c = [rnd() * 255, rnd() * 255, rnd() * 255];
    for (let k = 0; k < 3; k++) for (let e = 0; e < 3; e++) cs[t * 9 + k * 3 + e] = Math.max(0, Math.min(255, c[e] + (rnd() - 0.5) * 30));
  }
  const cores = m.filamentos.map((f) => f.cor);
  m.corSuave = cs;
  m.pinturaCor = null;
  m.filamentos = [];
  for (const o of m.objetos) { o.extrusora = 1; for (const p of o.partes) p.extrusora = 1; }
  return { m, original, cores, aberturas: ab };
}

/** Uma esfera com cor por ponto: metade de cima vermelha, de baixo azul, com ruído. */
function esferaColorida(rnd = sorteio(3)) {
  const e = esfera(15, 40, 80, [0, 0, 15]);
  const m = criarMalha({ posicoes: e.posicoes, indices: e.indices, objetos: [{ nome: 'Bola', primeiroTriangulo: 0, numTriangulos: e.indices.length / 3 }] });
  const nT = e.indices.length / 3;
  const cs = new Uint8Array(nT * 9);
  for (let t = 0; t < nT; t++) {
    let z = 0;
    for (let k = 0; k < 3; k++) z += e.posicoes[e.indices[t * 3 + k] * 3 + 2] / 3;
    const c = z > 15 ? [200, 30, 40] : [30, 90, 200];
    for (let k = 0; k < 3; k++) for (let q = 0; q < 3; q++) cs[t * 9 + k * 3 + q] = Math.max(0, Math.min(255, c[q] + (rnd() - 0.5) * 24));
  }
  m.corSuave = cs;
  return m;
}

test('esfera de duas cores: automático acha as duas, metade cada', () => {
  const m = esferaColorida();
  const info = coresParaFilamentos(m, {});
  assert.equal(info.cores.length, 2);
  assert.ok(info.cores.some((c) => deltaE(c.cor, '#C81E28') < 10), info.cores.map((c) => c.cor).join(' '));
  assert.ok(info.cores.some((c) => deltaE(c.cor, '#1E5AC8') < 10), info.cores.map((c) => c.cor).join(' '));
  for (const c of info.cores) assert.ok(Math.abs(c.fracao - 0.5) < 0.05, `fração ${c.fracao}`);
  assert.equal(m.filamentos.length, 2);
  assert.ok(m.filamentos.every((f) => f.definido && f.tipo === 'PLA'));
  assert.ok(m.pinturaCor && m.pinturaCor.resumo.estados.length === 1);
  assert.ok(m.corSuave, 'a cor do modelo continua guardada');
});

test('uma cor por peça e "no máximo" juntam as cores', () => {
  const um = coresParaFilamentos(esferaColorida(), { cores: 1 });
  assert.equal(um.cores.length, 1);
  assert.equal(um.pecas[0].cores, 1);
  const max = coresParaFilamentos(esferaColorida(), { maximo: 1 });
  assert.equal(max.cores.length, 1);
  assert.ok(max.avisos.some((a) => a.includes('juntadas')));
});

test('receita: limites e valores padrão', () => {
  const p = paramsDasCores({ cores: 99, maximo: 0, manchas: -1, porPeca: { 2: 9, x: 1 }, fora: [3, 1, 3, 'a'] });
  assert.equal(p.cores, 6);
  assert.equal(p.maximo, 1);
  assert.equal(p.manchas, 0);
  assert.deepEqual(p.porPeca, { 2: 6 });
  assert.deepEqual(p.fora, [1, 3]);
  assert.equal(p.aberturas, true);
  const padrao = paramsDasCores({});
  assert.equal(padrao.maximo, 8);
  assert.equal(padrao.manchas, 3);
  assert.equal(hexDeLab(labDe(200, 30, 40)), '#C81E28');
});

test('sem cor própria: erro com explicação', () => {
  const e = esfera(10, 8, 16);
  const m = criarMalha({ posicoes: e.posicoes, indices: e.indices });
  assert.throws(() => coresParaFilamentos(m, {}), ErroCores);
});

test('Tripo com textura: as 6 cores voltam, aberturas com a cor da borda, sem manchinhas', async () => {
  const { m, original, cores, aberturas } = await tripoComTextura();
  const t0 = performance.now();
  const info = coresParaFilamentos(m, {});
  const s = (performance.now() - t0) / 1000;
  assert.ok(s < 30, `levou ${s} s`);
  // cada cor de antes tem um filamento parecido; nenhuma cor sobrando grande
  for (const c of cores) assert.ok(info.cores.some((x) => deltaE(x.cor, c) < 10), `${c} sumiu: ${info.cores.map((x) => x.cor).join(' ')}`);
  assert.ok(info.cores.length >= 6 && info.cores.length <= 8, `${info.cores.length} cores`);
  for (const x of info.cores) if (!cores.some((c) => deltaE(x.cor, c) < 10)) assert.ok(x.fracao < 0.005, `cor a mais ${x.cor} ${x.fracao}`);
  assert.ok(info.avisos.some((a) => a.includes('AMS')));
  // as aberturas: as 4 achadas, cada uma de uma cor só
  assert.equal(info.aberturas.length, 4);
  assert.deepEqual(info.aberturas.map((a) => a.objeto), [4, 4, 5, 8]);
  const fil = filamentoDe(m);
  const corDaAbertura = new Map();
  for (let t = 0; t < original.length; t++) {
    const r = aberturas.regiao[t];
    if (r < 0) continue;
    const c = m.filamentos[fil(t) - 1].cor;
    if (!corDaAbertura.has(r)) corDaAbertura.set(r, new Set());
    corDaAbertura.get(r).add(c);
  }
  for (const [r, s2] of corDaAbertura) assert.equal(s2.size, 1, `abertura ${r}: ${[...s2].join(' ')}`);
  // fora das aberturas: quase toda a área na cor de antes (as pintinhas de 1 % sumiram;
  // detalhes bem pequenos, como a língua, podem ir para a cor vizinha no automático)
  let errados = 0, total = 0;
  for (let t = 0; t < original.length; t++) {
    if (aberturas.regiao[t] >= 0) continue;
    const a = areaTriangulo(m.posicoes, m.indices, t);
    total += a;
    if (deltaE(m.filamentos[fil(t) - 1].cor, cores[original[t] - 1]) > 10) errados += a;
  }
  assert.ok(errados / total < 0.01, `${errados.toFixed(0)} de ${total.toFixed(0)} mm² com cor trocada`);
});

test('Tripo: desmarcar uma abertura (fora) deixa a cor dela como estava', async () => {
  const { m, aberturas } = await tripoComTextura();
  const info = coresParaFilamentos(m, { fora: [2], maximo: 12 });
  assert.equal(info.aberturas.find((a) => a.numero === 2).fora, true);
  assert.ok(info.frase.includes('3 aberturas pintadas'), info.frase);
  // a abertura 2 (cor suja) não ficou toda de uma cor
  const fil = filamentoDe(m);
  const s = new Set();
  for (let t = 0; t < aberturas.regiao.length; t++) if (aberturas.regiao[t] === 2) s.add(fil(t));
  assert.ok(s.size > 1);
});

test('receita refaz igual, rótulo e 3MF ida e volta', async () => {
  const receita = { tipo: 'cores-filamentos', params: { cores: 0, maximo: 8 } };
  const a = esferaColorida(), b = esferaColorida();
  const r1 = aplicarReceitas(a, [receita]);
  const r2 = aplicarReceitas(b, [receita]);
  assert.equal(r1.falhas.length + r2.falhas.length, 0);
  assert.deepEqual(Array.from(a.pinturaCor.codigos), Array.from(b.pinturaCor.codigos));
  assert.equal(operacao('cores-filamentos').rotulo(receita.params), 'Cores do modelo para filamentos (até 8)');
  assert.equal(operacao('cores-filamentos').rotulo({ cores: 2, maximo: 4 }), 'Cores do modelo para filamentos (2 por peça, até 4)');
  const modeloProjeto = JSON.parse(readFileSync(join(RAIZ, 'assets', 'presets', 'projeto-a1.json'), 'utf8'));
  const g = await gravar3mf(a, { modeloProjeto });
  const volta = await ler3mf(new Blob(g.pedacos), JSZip);
  assert.equal(volta.filamentos.length, 2);
  const ra = atualizarResumo(a), rv = atualizarResumo(volta);
  assert.deepEqual(rv.estados, ra.estados);
  const area = (r, e) => r.partes.reduce((s, p) => s + p.areas[e], 0);
  for (const e of ra.estados) assert.ok(Math.abs(area(ra, e) - area(rv, e)) < 0.01);
});
