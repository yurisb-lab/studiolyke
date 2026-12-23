// Etapa 7.1c — pinos de boneco: em D (não gira), lados que não se trocam, letra E/d na
// emenda, pino de filamento, e a bola do pescoço da placa de teste.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { receita, volume, tudoFechado, conferirFatias, idaEVolta } from '../cortar-boneco-comum.mjs';
import { bonecoSimples } from '../modelos-boneco.mjs';
import { caixa, cano, modelo } from '../modelos-encontros.mjs';
import { biblioteca } from '../../js/base/bibliotecas.js';
import { cortarComPlanos } from '../../js/oficina/ops/cortar.js';
import { aneisDoFuro, criarSolto } from '../../js/oficina/ops/conectores.js';
import { novoTrabalho } from '../../js/oficina/ops/recortar.js';
import { bordasDaGrade, gradesDoTexto } from '../../js/oficina/ops/numeros-emenda.js';
import { criarFatiaDeTeste } from '../../js/oficina/ops/fatia-teste.js';
import { dentro, medidasDaBola, normalizarConector, nomeDoConector, paraReceita } from '../../js/oficina/nucleo/encaixes.js';
import { direcaoDoChato } from '../../js/oficina/nucleo/boneco-cortes.js';
import { celulasDoAlgarismo } from '../../js/oficina/nucleo/algarismos.js';
import { baseDoPlano } from '../../js/oficina/nucleo/membrana.js';
import { gruposDeMontagem } from '../../js/oficina/nucleo/montagem.js';

const pontosDoSolto = (c) => {
  const trab = novoTrabalho({ posicoes: new Float32Array(0) }), lado = criarSolto(trab, c);
  return { p: trab.novos.final(), idx: lado.T.final() };
};
const doBoneco = (m) => m.objetos.filter((o) => !/^(Pino|Biscoito)/.test(o.nome));
const maior = (m, f) => { for (let i = 0; i < m.posicoes.length; i++) m.posicoes[i] *= f; return m; };

test('pino em D: entra no furo com a folga e trava antes de 10 graus; o redondo gira', () => {
  for (const D of [3, 4, 5]) for (const chato of [true, false]) {
    const c = normalizarConector({ tipo: 'pino', D, L: 10, chato, ang: 0 }, 0.15);
    const furo = aneisDoFuro(c)[1].flatMap(([a, w]) => [a, w]);
    // o contorno do pino no meio dele: deitado, o lado chato olha para -z (aqui, +a)
    const { p } = pontosDoSolto(c), pts = [], alto = Math.max(...Array.from(p).filter((_, i) => i % 3 === 2)) - D / 2;
    for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i] - 0.4) < 0.05) pts.push([alto - p[i + 2], p[i + 1]]);
    assert.ok(pts.length >= 32);
    const cabe = (graus) => { const t = (graus * Math.PI) / 180; return pts.every(([a, w]) => dentro(furo, a * Math.cos(t) - w * Math.sin(t), a * Math.sin(t) + w * Math.cos(t))); };
    assert.ok(cabe(0) && cabe(3) && cabe(-3), `Ø${D} entra`);
    for (const g of [10, -10, 45, 90, 180]) assert.equal(cabe(g), !chato, `Ø${D} ${chato ? 'em D' : 'redondo'} girado ${g}°`);
  }
});

test('os dois furos em D batem: o mesmo pino entra nas duas partes, e girado não entra', () => {
  const m = modelo([['bloco', caixa([0, 0, 0], [20, 20, 30])]]), ang = 0.7, c = { plano: 0, tipo: 'pino', x: 0, y: 0, D: 5, L: 12, chato: true, ang };
  const n = [0, 0, 1], { u, v } = baseDoPlano(n);
  c.x = 10 * u[0] + 10 * u[1]; c.y = 10 * v[0] + 10 * v[1];
  const r = cortarComPlanos(m, { planos: [{ origem: [0, 0, 15], normal: n }], posicao: 'no-lugar', pino: { folga: 0.15 }, conectores: [c] });
  tudoFechado(m);
  assert.deepEqual([r.pinos, r.painel.conectores[0].chato, r.painel.conectores[0].ang], [1, true, ang]);
  const W = biblioteca('manifold'), solido = (p, idx) => new W.Manifold(new W.Mesh({ numProp: 3, vertProperties: Float32Array.from(p), triVerts: Uint32Array.from(idx) }));
  const parte = (o) => { const I = m.indices.slice(o.primeiroTriangulo * 3, (o.primeiroTriangulo + o.numTriangulos) * 3), de = new Map(), p = []; for (const x of I) if (!de.has(x)) { de.set(x, p.length / 3); p.push(...m.posicoes.slice(x * 3, x * 3 + 3)); } return solido(p, I.map((x) => de.get(x))); };
  // o pino em pé no furo: o comprimento (x) na normal, o lado chato (-z) para "ang"
  const { p, idx } = pontosDoSolto(normalizarConector(c, 0.15)), alto = 2.5 * 0.6;
  const noFuro = (giro) => {
    const t = ang + giro, d = [0, 1, 2].map((e) => Math.cos(t) * u[e] + Math.sin(t) * v[e]), w = [n[1] * d[2] - n[2] * d[1], n[2] * d[0] - n[0] * d[2], n[0] * d[1] - n[1] * d[0]], q = [];
    for (let i = 0; i < p.length; i += 3) for (let e = 0; e < 3; e++) q.push([10, 10, 15][e] + (p[i] - 6) * n[e] + (alto - p[i + 2]) * d[e] + p[i + 1] * w[e]);
    const s = solido(q, idx);
    assert.ok(s.volume() > 150, `pino do lado certo: ${s.volume()}`);
    return s;
  };
  const blocos = m.objetos.filter((o) => !/^Pino/.test(o.nome));
  assert.equal(blocos.length, 2);
  for (const o of blocos) {
    assert.ok(parte(o).intersect(noFuro(0)).volume() < 1e-3, `${o.nome}: o pino entra`);
    assert.ok(parte(o).intersect(noFuro(Math.PI / 6)).volume() > 0.5, `${o.nome}: girado não entra`);
  }
});

test('lados que não se trocam: a parte do outro lado fica um quarto de volta fora', () => {
  const dot = (a, b) => a.reduce((s, x, e) => s + x * b[e], 0);
  // perna: a mesma normal, só muda de lugar; braço: meia volta em pé leva um ombro no outro
  const baixo = [0, 0, -1];
  assert.ok(Math.abs(dot(direcaoDoChato(baixo, 1, baixo), direcaoDoChato(baixo, -1, baixo))) < 1e-9);
  for (const z of [0, 0.3, -0.5, 0.69, 0.72]) {
    const k = Math.sqrt(1 - z * z), e = [k, 0, z], d = [-k, 0, z - 0.03 * Math.sign(z)], l = Math.hypot(...d).toFixed(9), dn = d.map((x) => x / l);
    const te = direcaoDoChato(e, 1, dn), td = direcaoDoChato(dn, -1, e), virado = [-te[0], -te[1], te[2]];
    assert.ok(Math.abs(dot(te, e)) < 1e-9 && Math.abs(dot(td, dn)) < 1e-9, 'no plano do corte');
    assert.ok(Math.abs(dot(virado, td)) < 0.1, `normal z ${z}: ${dot(virado, td)}`);
  }
});

test('E e d em sete traços: nenhum é igual a um número, e as bordas fecham', () => {
  const desenho = (ch) => { const f = celulasDoAlgarismo(ch); return Array.from({ length: 15 }, (_, i) => (f(Math.floor(i / 3), i % 3) ? 1 : 0)).join(''); };
  const todos = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 'E', 'D'].map(desenho);
  assert.equal(new Set(todos).size, 12);
  for (const g of gradesDoTexto('2-3E', 8).concat(gradesDoTexto('10-3D', 8))) assert.ok(bordasDaGrade(g).some((l) => l.area > 0));
});

test('boneco maior: número com a letra do lado, certo nas duas pernas do mesmo plano; fatia e 3MF', async () => {
  const m = maior(bonecoSimples(), 2.5), p = await receita(m);
  assert.deepEqual(Object.fromEntries(p.planos.map((q) => [q.nome, q.lado])), { Cabeça: undefined, 'Perna esquerda': 'E', 'Perna direita': 'D', 'Braço esquerdo': 'E', 'Braço direito': 'D' });
  const r = cortarComPlanos(m, p);
  tudoFechado(m);
  assert.ok(r.conectores.every((c) => c.tipo !== 'pino' || c.chato) && r.pinos > 4);
  assert.ok(!r.avisos.some((a) => /ainda gira/.test(a)), r.avisos.join('\n'));
  const g = conferirFatias(m), nome = (n) => g.partes.find((x) => x.numero === n).parte;
  for (const e of g.emendas) {
    const parte = nome(e.a) === 'Tronco' ? nome(e.b) : nome(e.a), letra = /esquerd/.test(parte) ? 'E' : /direit/.test(parte) ? 'D' : '';
    assert.ok(e.gravado, parte);
    assert.equal(e.texto, `${e.a}-${e.b}${letra}`, parte);
  }
  await idaEVolta(m);
});

test('pino de filamento: onde o de 3 mm não cabe; furo sem peça solta, com aviso do pedaço', async () => {
  // o braço com 4,8 mm de grossura: só o furinho de 1,75 mm cabe com parede
  const feito = () => modelo([['corpo', caixa([0, 0, 0], [30, 30, 40])], ['braco', cano([15, 15], 2.4, 40, 70)]]);
  const corte = (extra = {}, conector = 'auto') => ({ planos: [{ origem: [15, 15, 50], normal: [0, 0, 1], ponto: [15, 15, 50], nome: 'Braço', conector, chato: [0, 1, 0] }], objetos: [1], posicao: 'deitada', biscoito: { folga: 0.15 }, pino: { diametro: 5, comprimento: 12, folga: 0.15 }, boneco: { corpo: 'Corpo', reserva: 1, fio: true, ...extra }, caber: { deitadas: false, numeros: true, jeitos: [] } });
  for (const conector of ['auto', 'fio', 'pino']) {
    const m = feito(), r = cortarComPlanos(m, corte({}, conector));
    tudoFechado(m);
    assert.deepEqual([r.fios, r.pinos, r.biscoitos], [1, 0, 0], conector);
    assert.equal(m.objetos.length, 3, 'nada solto, nem de reserva');
    assert.ok(r.avisos.some((a) => /Pino de filamento em: Braço \(1 pedaço de 12 mm\)/.test(a)), r.avisos.join('\n'));
    assert.ok(r.avisos.some((a) => /ainda gira/.test(a)), 'um só é redondo: gira');
    const c = r.conectores[0];
    assert.ok(Math.abs(c.rh - 1.025) < 1e-9 && nomeDoConector(c) === 'Pino de filamento de 12 mm');
    const [g] = gruposDeMontagem(m);
    assert.deepEqual([g.emendas[0].fios, g.emendas[0].biscoitos], [1, 0]);
    const f = criarFatiaDeTeste(m, { grupo: g.id, a: 1, b: 2 });
    tudoFechado(f.malha);
    assert.equal(f.malha.objetos.length, 2);
    assert.ok(f.avisos.some((a) => /um pedaço de 12 mm do próprio filamento/.test(a)));
    // pelo painel de conectores, a mesma coisa
    const n = feito(), s = cortarComPlanos(n, { ...corte(), conectores: r.painel.conectores.map((x) => ({ ...paraReceita(x) })) });
    tudoFechado(n);
    assert.equal(s.fios, 1);
  }
  const antigo = feito(), r = cortarComPlanos(antigo, corte({ fio: false }));
  assert.deepEqual([r.fios, r.conectores.length], [0, 0], 'receita antiga: só cola');
});

test('pino que cabe 1 mm ao lado ganha do de filamento', () => {
  // um cone: em z = 12 só cabe o filamento; 1 mm abaixo é grosso para o pino de 3
  const cone = () => {
    const m = modelo([['peca', cano([15, 15], 5.8, 0, 20)]]), p = m.posicoes;
    for (let i = 0; i < p.length; i += 3) { const f = 1 - (0.2 * p[i + 2]) / 5.8; for (const k of [i, i + 1]) p[k] = 15 + (p[k] - 15) * f; }
    return m;
  };
  const corte = (conector) => cortarComPlanos(cone(), { planos: [{ origem: [15, 15, 12], normal: [0, 0, 1], ponto: [15, 15, 12], nome: 'Braço', conector, chato: [0, 1, 0] }], objetos: [0], pino: { folga: 0.15 }, boneco: { corpo: 'Corpo', reserva: 0, fio: true }, caber: { jeitos: [] } });
  const fio = corte('fio'), auto = corte('auto');
  assert.deepEqual([fio.fios, fio.receita], [1, undefined], 'no lugar pedido cabe o filamento');
  assert.deepEqual([auto.fios, auto.pinos, auto.receita.planos[0].origem[2]], [0, 1, 11], 'o corte anda 1 mm e leva o pino impresso');
});

test('projeto antigo (receita da 7.1b) refaz igual: pino redondo, sem letra', async () => {
  const m = maior(bonecoSimples(), 2.5), p = await receita(m);
  const antiga = { ...p, planos: p.planos.map(({ chato, lado, ...q }) => q), boneco: { corpo: p.boneco.corpo, reserva: 1 } };
  const r = cortarComPlanos(m, antiga);
  assert.ok(r.conectores.every((c) => !c.chato && c.tipo !== 'fio'));
  assert.ok(m.objetos.every((o) => !/em D/.test(o.nome)));
  const [g] = gruposDeMontagem(m);
  assert.ok(g.emendas.every((e) => !e.gravado || e.texto === `${e.a}-${e.b}`));
  assert.equal(doBoneco(m).length, 6);
});

test('bola do pescoço: a boca do encaixe é 0,1 mm menor que a bola em toda folga, e a bola cabe dentro', () => {
  for (const f of [0.1, 0.15, 0.2, 0.25, 0.3]) {
    const md = medidasDaBola(8, f), aneis = aneisDoFuro(normalizarConector({ tipo: 'bola', D: 8 }, f));
    const raios = aneis.map((a) => Math.hypot(a[0][0], a[0][1])), fundos = aneis.map((a) => a[0][2]);
    assert.ok(Math.abs(raios[1] - 3.9) < 1e-9 && Math.abs(fundos[1] - 0.4) < 1e-9, 'a boca, depois do chanfro');
    assert.ok(Math.abs(Math.max(...raios.slice(1)) - (4 + f)) < 0.03);
    assert.ok(fundos.every((d, i) => !i || d > fundos[i - 1]) && 8 - md.fundo >= 1.2, `fundo ${md.fundo}`);
  }
  const m = { posicoes: new Float32Array(0) }, trab = novoTrabalho(m), lado = criarSolto(trab, { tipo: 'bola', D: 8 });
  const s = { posicoes: trab.novos.final(), indices: lado.T.final() };
  assert.ok(volume(s, { primeiroTriangulo: 0, numTriangulos: s.indices.length / 3 }) > 268);
});
