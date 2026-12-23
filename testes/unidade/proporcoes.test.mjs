// Blocos 7.2a e 7.2b: proporções e pose do boneco, sem cortar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acharBoneco } from '../../js/oficina/nucleo/boneco.js';
import { prepararGrade } from '../../js/oficina/nucleo/boneco-cortes.js';
import { prepararJuntas, criarMudanca, conferirMudanca, receitaDasProporcoes, resumoDasPartes, giroDe } from '../../js/oficina/nucleo/proporcoes.js';
import { partesNoAr, semApoio } from '../../js/oficina/nucleo/noar.js';
import { carregarOperacoes, operacaoPronta, operacao } from '../../js/oficina/operacoes.js';
import { bonecoSimples, bonecoDoArquivo, bonecoDeOlhos } from '../modelos-boneco.mjs';

await carregarOperacoes(['proporcoes']);
const op = operacaoPronta('proporcoes');

const preparar = async (m) => {
  const r = await acharBoneco(m, 0), g = prepararGrade(r.grade), juntas = prepararJuntas(g, r.tronco, r.cortes, r.lateral);
  const ids = (tipo) => r.cortes.filter((c) => c.tipo === tipo && juntas.get(c.id).solta).map((c) => c.id);
  const mudar = (tipo, a) => { const mu = criarMudanca(g, juntas, new Map(ids(tipo).map((i) => [i, { pct: 100, jeito: 'tudo', giro: [0, 0, 0], ...a }])), r.lateral); return { mu, cf: conferirMudanca(g, juntas, mu, new Map(r.cortes.map((c) => [c.id, c.nome]))) }; };
  const receita = (tipos) => receitaDasProporcoes({ objeto: 0, nome: 'Boneco', g, tronco: r.tronco, lateral: r.lateral, cortes: r.cortes, ajustes: new Map(Object.entries(tipos).flatMap(([t, a]) => ids(t).map((i) => [i, { pct: 100, jeito: 'tudo', giro: [0, 0, 0], ...a }]))) });
  return { r, g, juntas, ids, mudar, receita };
};
const caixaDe = (m, serve) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let v = 0; v < m.posicoes.length; v += 3) { const q = [m.posicoes[v], m.posicoes[v + 1], m.posicoes[v + 2]]; if (serve && !serve(v / 3, q)) continue; for (let e = 0; e < 3; e++) { lo[e] = Math.min(lo[e], q[e]); hi[e] = Math.max(hi[e], q[e]); } } return { lo, hi, tam: hi.map((x, e) => x - lo[e]) }; };
function volume({ posicoes: p, indices: I }) {
  let v = 0;
  for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3; v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]); }
  return v / 6;
}
/** Pontos no mesmo lugar antes continuam no mesmo lugar depois (nenhuma emenda abre). */
function semFrestas(antes, depois) {
  const lugar = new Map();
  for (let v = 0; v < antes.length; v += 3) {
    const k = `${antes[v]},${antes[v + 1]},${antes[v + 2]}`, d = lugar.get(k);
    if (d === undefined) lugar.set(k, v);
    else for (let e = 0; e < 3; e++) assert.equal(depois[v + e], depois[d + e], 'um ponto repetido se abriu');
  }
}

test('cabeça a 200 % e a 50 %: o tamanho certo, o corpo parado, nada aberto', async () => {
  for (const pct of [200, 50, 300, 25]) {
    const m = bonecoSimples(), antes = m.posicoes.slice(), { receita } = await preparar(m);
    const daCabeca = [...Array(antes.length / 3).keys()].filter((v) => antes[v * 3 + 2] > 92), noCorpo = [...Array(antes.length / 3).keys()].filter((v) => antes[v * 3 + 2] < 78);
    const s = new Set(daCabeca), t0 = caixaDe(m, (v) => s.has(v)).tam;
    const r = op.aplicar(m, receita({ cabeca: { pct } }));
    const t1 = caixaDe(m, (v) => s.has(v)).tam;
    for (let e = 0; e < 3; e++) assert.ok(Math.abs(t1[e] / t0[e] - pct / 100) < 0.02, `${pct} %, eixo ${e}: ${t1[e] / t0[e]}`);
    for (const v of noCorpo) for (let e = 0; e < 3; e++) assert.equal(m.posicoes[v * 3 + e], antes[v * 3 + e]);
    semFrestas(antes, m.posicoes);
    assert.equal(r.tela, 'refazer');
    assert.ok(volume(m) > 0);
  }
});

test('pernas mais compridas: o boneco cresce para cima e os pés ficam na mesa', async () => {
  const m = bonecoSimples(), a = caixaDe(m), { receita } = await preparar(m);
  const r = op.aplicar(m, receita({ perna: { pct: 200, jeito: 'comprimento' } })), b = caixaDe(m);
  assert.ok(Math.abs(b.lo[2] - a.lo[2]) < 1e-3, 'volta para a mesa');
  assert.ok(r.info.sobe > 20 && b.tam[2] > a.tam[2] + 20);
  // a sola continua lisa: os pontos que estavam na mesa continuam na mesma altura
  const m2 = bonecoSimples(), sola = [...Array(m2.posicoes.length / 3).keys()].filter((v) => m2.posicoes[v * 3 + 2] < 1e-6);
  assert.ok(sola.every((v) => Math.abs(m.posicoes[v * 3 + 2] - b.lo[2]) < 1e-3));
});

test('só grossura não muda o comprimento; a mão vai junto com o braço', async () => {
  const m = bonecoSimples(), { mudar, juntas, ids } = await preparar(m), s = [0, 0, 0];
  const { mu } = mudar('braco', { pct: 200, jeito: 'grossura' });
  mu.mover(174, 128, 70, s); // o meio da mão esquerda, no eixo do braço
  assert.ok(Math.abs(s[0] - 174) < 1.5 && Math.abs(s[2] - 70) < 1, `${s}`);
  const { mu: todo } = mudar('braco', { pct: 200 });
  todo.mover(174, 128, 70, s);
  const j = juntas.get(ids('braco').find((i) => juntas.get(i).meio[0] > 128));
  assert.ok(Math.abs(s[0] - (j.encosto[0] + 2 * (174 - j.encosto[0]))) < 0.5, `a mão anda o dobro: ${s[0]}`);
});

test('a passagem não se dobra (o volume local fica positivo; a 25 %, só uma beirada da junta)', async () => {
  const m = bonecoSimples(), { g, mudar } = await preparar(m), e = 0.02, a = [0, 0, 0], b = [0, 0, 0];
  for (const tipo of ['cabeca', 'braco', 'perna', 'pe']) for (const jeito of ['tudo', 'comprimento', 'grossura']) for (const pct of [25, 60, 200, 300]) {
    const { mu } = mudar(tipo, { pct, jeito });
    let ruim = 0, n = 0;
    for (let i = 0; i < g.N; i += 5) {
      const c = g.cel[i], x = [g.o[0] + ((c % g.nx) + 0.5) * g.h, g.o[1] + ((Math.floor(c / g.nx) % g.ny) + 0.5) * g.h, g.o[2] + (Math.floor(c / g.nxy) + 0.5) * g.h];
      if (!mu.mover(...x, a)) continue;
      const J = [[e, 0, 0], [0, e, 0], [0, 0, e]].map((d) => { mu.mover(x[0] + d[0], x[1] + d[1], x[2] + d[2], b); return b.map((y, k) => (y - a[k]) / e); });
      n++;
      if (J[0][0] * (J[1][1] * J[2][2] - J[1][2] * J[2][1]) - J[0][1] * (J[1][0] * J[2][2] - J[1][2] * J[2][0]) + J[0][2] * (J[1][0] * J[2][1] - J[1][1] * J[2][0]) <= 0) ruim++;
    }
    assert.ok(ruim <= (pct === 25 ? 0.03 : 0) * n, `${tipo} ${jeito} ${pct}: ${ruim} de ${n}`);
  }
});

test('avisos: parede fina, maior que a A1 e parte que entra no corpo', async () => {
  const { mudar } = await preparar(bonecoSimples());
  const tipos = (x) => x.cf.avisos.map((a) => a.tipo);
  assert.deepEqual(tipos(mudar('cabeca', { pct: 150 })), []);
  assert.ok(tipos(mudar('braco', { pct: 25 })).includes('fina'));
  assert.ok(tipos(mudar('perna', { pct: 300, jeito: 'comprimento' })).length === 0);
  assert.ok(tipos(mudar('braco', { pct: 100, giro: [0, -60, 0] })).every((t) => ['encosta', 'amassa'].includes(t)));
});

test('a pintura não muda, e a receita se refaz igual', async () => {
  const m = bonecoDeOlhos(), cores = m.pinturaCor.codigos.slice(), idx = m.indices.slice(), { receita } = await preparar(m);
  const p = JSON.parse(JSON.stringify(receita({ cabeca: { pct: 200 }, braco: { pct: 50 } })));
  op.aplicar(m, p);
  assert.deepEqual(m.pinturaCor.codigos, cores);
  assert.deepEqual(m.indices, idx);
  const n = bonecoDeOlhos();
  op.aplicar(n, p);
  assert.deepEqual(n.posicoes, m.posicoes);
  assert.equal(resumoDasPartes(p.partes), 'Cabeça 200 %, Braços 50 %');
  assert.equal(operacao('proporcoes').rotulo({ ...p, resumo: resumoDasPartes(p.partes) }), 'Proporções: Cabeça 200 %, Braços 50 %');
});

test('braço colado: diz que não muda sozinho', async () => {
  const { r, ids } = await preparar(bonecoSimples({ bracos: 'colados' }));
  assert.equal(ids('braco').length, 0);
  assert.ok(r.avisos.some((a) => a.tipo === 'bracos'));
});

test('cartoon boy e smile de verdade: 200 % e 50 % sem abrir nem dobrar', async () => {
  for (const [arq, tipo] of [['cartoon boy 3d model(1).3mf', 'cabeca'], ['boneco_smile_azul_branco.3mf', 'braco']]) {
    const m = await bonecoDoArquivo(arq), antes = m.posicoes.slice(), v0 = volume(m), { receita } = await preparar(m);
    for (const pct of [200, 50]) {
      m.posicoes.set(antes);
      const t = performance.now(), r = op.aplicar(m, receita({ [tipo]: { pct } })), v1 = volume(m);
      assert.ok(performance.now() - t < 15000, 'rápido');
      assert.ok(pct > 100 ? v1 > 1.2 * v0 : v1 < 0.97 * v0, `${arq} ${pct}: ${v0} → ${v1}`);
      semFrestas(antes, m.posicoes);
      assert.ok(Array.isArray(r.info.avisos));
    }
  }
});

test('giro: abrir leva o braço para cima dos dois lados; torcer não muda o comprimento', async () => {
  const { juntas, ids, r, mudar } = await preparar(bonecoSimples()), s = [0, 0, 0];
  for (const x of [174, 82]) {
    mudar('braco', { giro: [0, 30, 0] }).mu.mover(x, 128, 70, s);
    assert.ok(s[2] > 70 + 5 && Math.abs(s[1] - 128) < 1, `mão em ${s}`);
    mudar('braco', { giro: [30, 0, 0] }).mu.mover(x, 128, 70, s);
    assert.ok(s[1] < 128 - 5 && Math.abs(s[2] - 70) < 1, `mão para a frente em ${s}`);
  }
  assert.equal(giroDe(juntas.get(ids('cabeca')[0]), [0, 0, 0], r.lateral), null);
});

test('braço de verdade a 30°: não abre, a pintura fica e o comprimento quase não muda', async () => {
  const m = await bonecoDoArquivo('boneco_smile_azul_branco.3mf'), antes = m.posicoes.slice(), v0 = volume(m), idx = m.indices.slice(), { receita, r } = await preparar(m);
  const p = receita({ braco: { giro: [0, 30, 0] } });
  op.aplicar(m, p);
  semFrestas(antes, m.posicoes);
  assert.ok(m.indices.every((x, i) => x === idx[i]), 'os triângulos (e a pintura deles) são os mesmos');
  assert.ok(Math.abs(volume(m) / v0 - 1) < 0.03, `o volume quase não muda: ${volume(m) / v0}`);
  assert.ok(r.cortes.length >= 4);
  assert.match(resumoDasPartes(p.partes), /Braços 30°/);
});

test('no ar: a mão mais baixa que o braço nasce solta; com o braço levantado, não', async () => {
  const { g, mudar } = await preparar(bonecoSimples());
  const reto = partesNoAr(g); // a mão é uma bola de 16 mm num braço mais fino: a barriga dela começa antes
  assert.equal(reto.length, 2);
  assert.ok(reto.every((x) => Math.abs(x.altura - 62) < 2 && x.livre < 5));
  const baixo = partesNoAr(g, mudar('braco', { giro: [0, -45, 0] }).mu.mover);
  assert.equal(baixo.length, 2, 'as duas mãos');
  assert.ok(baixo.every((x) => x.livre > 10 && x.altura < 55 && Math.abs(x.pos[0] - 128) > 20), JSON.stringify(baixo));
  assert.equal(partesNoAr(g, mudar('braco', { giro: [0, 45, 0] }).mu.mover).length, 0, 'para cima, os braços saem do corpo');
});

test('sem apoio: um T de 10 mm tem a aba virada para baixo, a mesa não conta', () => {
  const pos = [], quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  quad([0, 0, 0], [0, 10, 0], [10, 10, 0], [10, 0, 0]); // na mesa, virado para baixo
  quad([10, 0, 20], [10, 10, 20], [20, 10, 20], [20, 0, 20]); // aba a 20 mm
  quad([0, 0, 30], [20, 0, 30], [20, 10, 30], [0, 10, 30]); // topo
  const r = semApoio([{ pos: Float32Array.from(pos), idx: null, faixas: [{ primeiroTriangulo: 0, numTriangulos: 6 }] }]);
  assert.ok(Math.abs(r.area - 100) < 1e-6);
  assert.equal(r.pos.length, 18);
});
