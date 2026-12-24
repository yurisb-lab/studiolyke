// Etapa 7.5 — boneco articulado: bola no ombro, dobradiça no cotovelo, no joelho e no quadril.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { receita, volume, tudoFechado, conferirFatias, idaEVolta } from '../cortar-boneco-comum.mjs';
import { bonecoSimples, pintarBoneco } from '../modelos-boneco.mjs';
import { biblioteca } from '../../js/base/bibliotecas.js';
import { corSimples } from '../../js/base/pintura.js';
import { acharBoneco } from '../../js/oficina/nucleo/boneco.js';
import { baseDoPlano } from '../../js/oficina/nucleo/membrana.js';
import { gruposDeMontagem, voltaParaMontagem } from '../../js/oficina/nucleo/montagem.js';
import { pescocosDeBola } from '../../js/oficina/nucleo/cabecas.js';
import { normalizarConector, paraReceita } from '../../js/oficina/nucleo/encaixes.js';
import { cortarComPlanos } from '../../js/oficina/ops/cortar.js';
import { filamentoDaDobradica, furoDoEixo } from '../../js/oficina/ops/dobradica.js';
import { criarDobradicasDeTeste } from '../../js/oficina/ops/placa-folga.js';
import { criarFatiaDeTeste } from '../../js/oficina/ops/fatia-teste.js';

const maior = (m, f) => { for (let i = 0; i < m.posicoes.length; i++) m.posicoes[i] *= f; return m; };
const JUNTAS = { cabeca: 'bola', braco: 'ombro', perna: 'dobradica' };
/** A receita do boneco articulado, como o painel monta. */
async function articulado(m, mudar = () => {}) {
  const { dobras } = await acharBoneco(m, 0);
  return receita(m, {}, (cortes) => {
    for (const c of cortes) if (JUNTAS[c.tipo]) c.conector = JUNTAS[c.tipo];
    dobras.forEach((d) => cortes.push({ ...d, id: cortes.length + 1, conector: 'dobradica' }));
    mudar(cortes);
  });
}

/** Um objeto no lugar da montagem, no manifold. */
function solido(m, io) {
  const W = biblioteca('manifold'), o = m.objetos[io], { R, t } = voltaParaMontagem(m, o), P = m.posicoes, I = m.indices, ids = new Map(), V = [], T = [];
  for (let i = o.primeiroTriangulo * 3; i < (o.primeiroTriangulo + o.numTriangulos) * 3; i++) {
    const v = I[i];
    if (!ids.has(v)) { ids.set(v, V.length / 3); for (let e = 0; e < 3; e++) V.push(R[e][0] * P[v * 3] + R[e][1] * P[v * 3 + 1] + R[e][2] * P[v * 3 + 2] + t[e]); }
    T.push(ids.get(v));
  }
  const mesh = new W.Mesh({ numProp: 3, vertProperties: Float32Array.from(V), triVerts: Uint32Array.from(T) });
  mesh.merge();
  return new W.Manifold(mesh);
}

/** Gira o sólido "graus" em volta da reta (ponto, eixo unitário). */
function girar(s, ponto, eixo, graus) {
  const a = (graus * Math.PI) / 180, c = Math.cos(a), k = 1 - c, q = Math.sin(a), [x, y, z] = eixo;
  const R = [[c + x * x * k, x * y * k - z * q, x * z * k + y * q], [y * x * k + z * q, c + y * y * k, y * z * k - x * q], [z * x * k - y * q, z * y * k + x * q, c + z * z * k]];
  const t = ponto.map((p, e) => p - (R[e][0] * ponto[0] + R[e][1] * ponto[1] + R[e][2] * ponto[2]));
  return s.transform([R[0][0], R[1][0], R[2][0], 0, R[0][1], R[1][1], R[2][1], 0, R[0][2], R[1][2], R[2][2], 0, ...t, 1]);
}

/** As duas partes de uma dobradiça e o quadro dela na montagem. */
function dobradica(m, r, ip) {
  const c = normalizarConector(r.painel.conectores.find((x) => x.plano === ip && x.tipo === 'dobradica')), pl = r.painel.planos[ip], b = baseDoPlano(pl.normal);
  const [g] = gruposDeMontagem(m), e = g.emendas.find((x) => x.conectores.some((k) => k.tipo === 'dobradica' && Math.abs(k.x - c.x) + Math.abs(k.y - c.y) < 0.02) && Math.abs(Math.abs(x.plano.off) - Math.abs(pl.origem.reduce((t, q, i) => t + q * pl.normal[i], 0))) < 0.5);
  assert.ok(e, `emenda da dobradiça ${ip}`);
  const nome = `Boneco · ${pl.nome}`, partes = [e.a, e.b].map((n) => g.partes.find((p) => p.numero === n).io), fora = partes.find((io) => m.objetos[io].nome === nome), dentro = partes.find((io) => io !== fora);
  const off = pl.origem.reduce((s, x, i) => s + x * pl.normal[i], 0), ponto = [0, 1, 2].map((i) => pl.normal[i] * off + b.u[i] * c.x + b.v[i] * c.y);
  return { c, fora: solido(m, fora), dentro: solido(m, dentro), ponto, eixo: [0, 1, 2].map((i) => b.u[i] * Math.cos(c.ang) + b.v[i] * Math.sin(c.ang)) };
}

const pedacos = (s) => s.decompose().length;

test('acha os cotovelos e os joelhos no meio dos braços e das pernas', async () => {
  const { dobras, cortes } = await acharBoneco(bonecoSimples(), 0);
  assert.deepEqual(dobras.map((d) => d.nome).sort(), ['Antebraço direito', 'Antebraço esquerdo', 'Canela direita', 'Canela esquerda']);
  for (const d of dobras) {
    const x = Math.abs(d.origem[0] - 128);
    if (d.tipo === 'canela') assert.ok(d.origem[2] > 12 && d.origem[2] < 28 && d.normal[2] < -0.9, `joelho em z ${d.origem[2]}`);
    else assert.ok(x > 24 && x < 42 && Math.abs(d.normal[0]) > 0.9, `cotovelo em x ${x}`);
    assert.equal(cortes.find((c) => c.id === d.dentroDe).lado, d.lado);
  }
});

test('articulado: tudo fechado, em 10 partes, e só a cabeça é pescoço de trocar', async () => {
  const m = maior(bonecoSimples(), 1.3), antes = volume(m, m.objetos[0]), p = await articulado(m), r = cortarComPlanos(m, p);
  assert.deepEqual([r.dobradicas, r.bolas, r.pinos, r.biscoitos], [6, 3, 0, 0], JSON.stringify(r.avisos));
  tudoFechado(m);
  assert.equal(m.objetos.filter((o) => o.montada).length, 10);
  assert.equal(pescocosDeBola(m).length, 1);
  assert.ok(m.objetos.some((o) => /^Bola da junta Ø/.test(o.nome)));
  assert.ok(antes > 0 && r.avisos.some((a) => /Dobradiça em: .*Canela/.test(a)) && !r.avisos.some((a) => /não coube|Não deu/.test(a)), JSON.stringify(r.avisos));
  conferirFatias(m);
  await idaEVolta(m);
  // a receita guardada refaz igual
  for (const c of r.painel.conectores.filter((x) => x.tipo === 'dobradica')) assert.deepEqual(paraReceita(normalizarConector(c)), paraReceita(c));
});

test('as dobradiças dobram sem bater, param retas e não soltam', async () => {
  const m = maior(bonecoSimples(), 1.3), p = await articulado(m), r = cortarComPlanos(m, p);
  for (const [ip, pl] of p.planos.entries()) {
    if (pl.conector !== 'dobradica') continue;
    const { c, fora, dentro, ponto, eixo } = dobradica(m, r, ip), bate = (s) => s.intersect(dentro).volume();
    assert.equal(pedacos(fora), 1, `${pl.nome}: inteira`);
    assert.equal(pedacos(dentro), 1, `${pl.nome}: a de dentro inteira`);
    assert.ok(bate(fora) < 0.02, `${pl.nome}: reta, bate ${bate(fora)}`);
    // para onde dobra: x = eixo, y = dobra; a parte de fora (z+) vai para y+ girando ao contrário
    const max = c.dois ? 40 : 75;
    for (const g of c.dois ? [15, 40, -15, -40] : [20, 50, max]) assert.ok(bate(girar(fora, ponto, eixo, -g)) < 0.05, `${pl.nome}: bate a ${g} graus: ${bate(girar(fora, ponto, eixo, -g))}`);
    if (!c.dois) assert.ok(bate(girar(fora, ponto, eixo, 12)) > 1, `${pl.nome}: para reta`);
    // puxada para longe, o eixo segura: o furo dela e o da outra só coincidem no lugar
    const W = biblioteca('manifold'), [de, ate] = furoDoEixo(c), L = filamentoDaDobradica(c);
    assert.ok(L >= 5 && L <= ate - de, `${pl.nome}: filamento de ${L} mm`);
    const b = [0, 1, 2].map((i) => eixo[i]), z = p.planos[ip].normal, y = [z[1] * b[2] - z[2] * b[1], z[2] * b[0] - z[0] * b[2], z[0] * b[1] - z[1] * b[0]];
    const pino = W.Manifold.cylinder(ate - de, 0.875, 0.875, 32).transform([...y, 0, ...z, 0, ...b, 0, ...ponto.map((x, i) => x + b[i] * de), 1]);
    assert.ok(pino.intersect(fora).volume() < 0.02 && pino.intersect(dentro).volume() < 0.02, `${pl.nome}: o filamento entra`);
    for (const v of [z, y, z.map((x) => -x)]) {
      const q = pino.translate(v.map((x) => x * 1.2));
      assert.ok(q.intersect(fora).volume() > 0.3 && q.intersect(dentro).volume() > 0.3, `${pl.nome}: o furo prende o filamento`);
    }
  }
});

test('a pintura passa pela dobradiça: a manga de cada lado continua na cor', async () => {
  const m = maior(pintarBoneco(bonecoSimples(), ([x]) => (Math.abs(x - 128) > 18 ? 2 : 0)), 1.3), p = await articulado(m);
  cortarComPlanos(m, p);
  tudoFechado(m);
  for (const lado of ['esquerdo', 'direito']) {
    const o = m.objetos.find((x) => x.nome === `Boneco · Antebraço ${lado}`);
    let pintada = 0;
    for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) if (corSimples(m.pinturaCor, t) === 2) pintada++;
    assert.ok(pintada > 100, `${o.nome}: ${pintada}`);
  }
  await idaEVolta(m);
});

test('braço fino demais: avisa e usa pino', async () => {
  const m = maior(bonecoSimples(), 0.6), p = await articulado(m), r = cortarComPlanos(m, p);
  tudoFechado(m);
  assert.ok(r.avisos.some((a) => /dobradiça não coube/.test(a)), JSON.stringify(r.avisos));
});

test('dobradiças de teste: três folgas, seis metades em pé, com o número', async () => {
  const { malha: m, filamento } = criarDobradicasDeTeste({ nome: 'Multifila' });
  assert.equal(m.objetos.length, 6);
  tudoFechado(m);
  assert.ok(filamento >= 9 && filamento <= 13, String(filamento));
  let baixo = Infinity;
  for (let i = 2; i < m.posicoes.length; i += 3) baixo = Math.min(baixo, m.posicoes[i]);
  assert.ok(Math.abs(baixo) < 1e-4, `na mesa: ${baixo}`);
  assert.deepEqual(m.objetos.map((o) => o.nome.slice(0, 12)).filter((x, i) => i % 2 === 0), ['Dobradiça 10', 'Dobradiça 20', 'Dobradiça 30']);
  await idaEVolta(m);
});

test('fatia de teste da junta, para o outro lado e arrastada: continua fechada', async () => {
  const m = maior(bonecoSimples(), 1.3), p = await articulado(m), r = cortarComPlanos(m, p), [g] = gruposDeMontagem(m);
  const es = g.emendas.filter((e) => e.dobradicas);
  assert.equal(es.length, 6);
  for (const e of es) {
    const f = criarFatiaDeTeste(m, { grupo: g.id, a: e.a, b: e.b, tamanho: 'conector' });
    tudoFechado(f.malha);
    assert.equal(f.malha.objetos.length, 2, JSON.stringify(f.info));
    assert.ok(f.avisos.some((a) => /eixo da dobradiça é de filamento/.test(a)));
  }
  // a mesma receita com os conectores à mão: um virado, outro arrastado
  const lista = r.painel.conectores.map((c) => paraReceita(c)), d = lista.filter((c) => c.tipo === 'dobradica' && !c.dois);
  d[0].ang += Math.PI; d[1].x += 0.8; d[1].y -= 0.6;
  const m2 = maior(bonecoSimples(), 1.3), r2 = cortarComPlanos(m2, { ...p, conectores: lista });
  tudoFechado(m2);
  assert.ok(r2.painel.conectores.every((c) => c.cabe), JSON.stringify(r2.painel.conectores.filter((c) => !c.cabe)));
  assert.equal(r2.dobradicas, 6);
  assert.ok(!r2.avisos.some((a) => /Não deu/.test(a)), JSON.stringify(r2.avisos));
});
