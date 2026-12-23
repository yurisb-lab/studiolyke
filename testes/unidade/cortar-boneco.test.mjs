// Etapa 7.1b — cortar o boneco com pinos: o boneco de formas simples. Os de verdade (smile,
// cartoon boy, Patrick) ficam em cortar-boneco-modelos.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { receita, volume, tudoFechado, conferirParede, conferirFatias, idaEVolta } from '../cortar-boneco-comum.mjs';
import { bonecoSimples, bonecoDeOlhos } from '../modelos-boneco.mjs';
import { cortarComPlanos } from '../../js/oficina/ops/cortar.js';
import { acharJunta, seAtravessam } from '../../js/oficina/nucleo/boneco-junta.js';
import { corteTemConector, folgaDaReceita, receitaComFolga, receitaNoTamanho } from '../../js/oficina/nucleo/encaixes.js';
import { baseDoPlano } from '../../js/oficina/nucleo/membrana.js';
import { gruposDeMontagem } from '../../js/oficina/nucleo/montagem.js';
import { incrustar } from '../../js/oficina/ops/incrustar.js';
import { filamentoDaParte } from '../../js/base/projeto.js';
import { FICHAS } from '../../js/oficina/fichas.js';

const PARTES = ['Tronco', 'Cabeça', 'Perna esquerda', 'Perna direita', 'Braço esquerdo', 'Braço direito'];
const doBoneco = (m) => m.objetos.filter((o) => !/^(Pino|Biscoito)/.test(o.nome));
const assinatura = (m) => m.objetos.map((o) => [o.nome, o.numTriangulos, volume(m, o).toFixed(4)].join());

test('tudo num passo: 6 partes com nome, fechadas, com pino e 1 de reserva; nada se perde', async () => {
  const m = bonecoSimples(), p = await receita(m), r = cortarComPlanos(m, p);
  assert.deepEqual(doBoneco(m).map((o) => o.nome).sort(), PARTES.map((n) => `Boneco · ${n}`).sort());
  tudoFechado(m);
  assert.equal(r.juntas.length, 5);
  assert.ok(r.juntas.every((j) => j.cortou && j.conectores.length), JSON.stringify(r.juntas));
  assert.equal(conferirParede(r), r.pinos);
  const tamanhos = new Set(r.conectores.map((c) => `${c.D}x${c.L}`));
  assert.equal(m.objetos.filter((o) => /reserva/.test(o.nome)).length, tamanhos.size);
  assert.equal(m.objetos.filter((o) => /^Pino/.test(o.nome)).length, r.pinos + tamanhos.size);
  // a união do boneco simples, menos os furos
  const inteiro = bonecoSimples(), q = await receita(inteiro, {}, (cs) => { for (const c of cs) c.conector = 'nenhum'; });
  cortarComPlanos(inteiro, { ...q, caber: { ...q.caber, numeros: false } });
  const v0 = doBoneco(inteiro).reduce((s, o) => s + volume(inteiro, o), 0), v1 = doBoneco(m).reduce((s, o) => s + volume(m, o), 0);
  assert.ok(v1 < v0 && v0 - v1 < 2 * r.pinos * Math.PI * 3 ** 2 * 7.5, `furos: ${(v0 - v1).toFixed(0)} mm³`);
  assert.equal(inteiro.objetos.length, 6, 'sem encaixe: nada solto');
  assert.ok(m.objetos.every((_, io) => m.placas.some((pl) => pl.objetos.includes(io))), 'cada objeto numa placa');
});

test('mapa de montagem com os nomes, e a fatia de teste em cada junta', async () => {
  const m = bonecoSimples();
  cortarComPlanos(m, await receita(m));
  const g = conferirFatias(m);
  assert.equal(g.total, 6);
  assert.deepEqual(g.partes.map((p) => p.parte).sort(), [...PARTES].sort());
  assert.equal(g.emendas.length, 5);
  const tronco = g.partes.find((p) => p.parte === 'Tronco').numero;
  assert.ok(g.emendas.every((e) => (e.a === tronco || e.b === tronco) && e.pinos >= 1), JSON.stringify(g.emendas.map((e) => [e.a, e.b, e.pinos])));
});

test('a mesma receita dá o mesmo resultado; 3MF de ida e volta com uma peça por parte', async () => {
  const a = bonecoSimples(), b = bonecoSimples(), p = await receita(a), r = cortarComPlanos(a, p);
  cortarComPlanos(b, JSON.parse(JSON.stringify(r.receita || p)));
  assert.deepEqual(assinatura(b), assinatura(a));
  const v = await idaEVolta(a);
  assert.equal(v.objetos.length, a.objetos.length);
  assert.equal(gruposDeMontagem(a).length, 1);
});

test('encaixe por junta e reserva: nenhum, 1 pino, biscoito que não cabe vira pino', async () => {
  const m = bonecoSimples();
  const p = await receita(m, { reserva: 2 }, (cs) => {
    const de = (n) => cs.find((c) => c.nome === n);
    de('Cabeça').conector = 'nenhum';
    de('Braço esquerdo').conector = 'pino';
    de('Perna direita').conector = 'biscoito';
  });
  const r = cortarComPlanos(m, p), j = (n) => r.juntas.find((x) => x.nome === n);
  tudoFechado(m);
  assert.deepEqual(j('Cabeça').conectores, []);
  assert.equal(j('Braço esquerdo').conectores.length, 1);
  assert.match(j('Perna direita').conectores[0], /Pino/);
  assert.ok(r.avisos.some((a) => /Perna direita.*biscoito não coube/.test(a)), r.avisos.join('\n'));
  assert.ok(!r.avisos.some((a) => /Não coube pino em:.*Cabeça/.test(a)), 'sem encaixe porque foi pedido');
  const tamanhos = new Set(r.conectores.map((c) => `${c.D}x${c.L}`));
  assert.equal(m.objetos.filter((o) => /reserva/.test(o.nome)).length, 2 * tamanhos.size);
});

test('folga do perfil, rótulo e conectores à mão', async () => {
  const m = bonecoSimples(), p = await receita(m);
  assert.ok(corteTemConector(p) && folgaDaReceita(p) === 0.15);
  const q = { ...p, ...receitaComFolga(p, 0.2, 'voolt3d') };
  assert.match(FICHAS.cortar.rotulo(q), /6 partes \(boneco\), com encaixes, folga 0,20 mm/);
  const r = cortarComPlanos(m, q);
  assert.ok(r.conectores.length && r.conectores.every((c) => c.folga === 0.2));
  // o painel de conectores: tira um e refaz com a lista
  const n = bonecoSimples(), lista = r.painel.conectores.slice(1).map(({ plano, tipo, x, y, ang, D, L, folga }) => ({ plano, tipo, x, y, ang, D, L, folga }));
  const s = cortarComPlanos(n, { ...(r.receita || q), conectores: lista });
  tudoFechado(n);
  assert.equal(s.painel.conectores.filter((c) => c.cabe).length, lista.length, JSON.stringify(s.painel.conectores.map((c) => c.motivo)));
  assert.equal(doBoneco(n).length, 6);
  assert.equal(r.painel.planos[0].nome, r.juntas[0].nome);
});

test('tamanho mudado depois: o corte é refeito, com o pino no tamanho certo', async () => {
  const m = bonecoSimples(), p = await receita(m), r = cortarComPlanos(m, p), q = r.receita || p;
  const n = bonecoSimples(), s = cortarComPlanos(n, { ...q, ...receitaNoTamanho(q, r.painel, 1.5, baseDoPlano) });
  tudoFechado(n);
  assert.equal(doBoneco(n).length, 6);
  assert.ok(s.conectores.every((c) => c.D <= 5 && c.folga === 0.15));
  const soma = (x) => doBoneco(x).reduce((a, o) => a + volume(x, o), 0);
  assert.ok(Math.abs(soma(n) / soma(m) - 1.5 ** 3) < 0.1, `${soma(n) / soma(m)} (os furos não crescem)`);
});

test('um corte que não passa pela peça fica de fora com aviso; nenhum: erro e a peça não muda', async () => {
  const m = bonecoSimples(), p = await receita(m), longe = { ...p.planos[0], origem: [500, 500, 500], ponto: [500, 500, 500], nome: 'Rabo' };
  const r = cortarComPlanos(m, { ...p, planos: [...p.planos, longe] });
  assert.equal(doBoneco(m).length, 6);
  assert.ok(r.avisos.some((a) => /"Rabo" ficou junto do corpo/.test(a)));
  const n = bonecoSimples(), antes = n.indices, k = n.objetos.length;
  assert.throws(() => cortarComPlanos(n, { ...p, planos: [longe] }), /Não deu para soltar/);
  assert.ok(n.indices === antes && n.objetos.length === k);
});

test('olhos incrustados antes: continuam partes da cabeça, na cor deles, mesmo fundindo o corpo', async () => {
  const m = bonecoDeOlhos();
  incrustar.aplicar(m, { regioes: [{ cor: 2, ponto: [121, 113, 104] }, { cor: 2, ponto: [135, 113, 104] }], profundidade: 1, direcao: 'normais', completar: true });
  const filamentos = (o) => o.partes.map((p) => filamentoDaParte(p, o));
  const olhos = filamentos(m.objetos[0]).filter((f) => f === 2).length;
  assert.equal(olhos, 1, 'os dois olhos numa parte');
  cortarComPlanos(m, await receita(m));
  tudoFechado(m);
  assert.equal(doBoneco(m).length, 6);
  for (const o of doBoneco(m)) assert.deepEqual(filamentos(o), /Cabeça/.test(o.nome) ? [1, 2] : [1], o.nome);
});

test('a junta: só o contorno que tem o ponto, e as peças que se atravessam nela', () => {
  const m = bonecoSimples(), o = m.objetos[0];
  const perna = acharJunta(m, o, { n: [0, 0, 1], off: 20 }, [137, 128, 20]);
  assert.ok(Math.abs(perna.area - Math.PI * 25) < 4, `só uma perna: ${perna.area}`);
  assert.equal(seAtravessam(perna), false);
  assert.equal(seAtravessam(acharJunta(m, o, { n: [0, 0, 1], off: 39 }, [137, 128, 39])), true, 'a perna entra no tronco');
  assert.equal(acharJunta(m, o, { n: [0, 0, 1], off: 20 }, [300, 300, 20]), null);
});
