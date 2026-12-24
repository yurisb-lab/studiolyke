// Etapa 7.1d — pescoço de bola: a haste no corpo, o encaixe na cabeça, a bola solta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { receita, volume, tudoFechado, conferirFatias, idaEVolta } from '../cortar-boneco-comum.mjs';
import { bonecoSimples } from '../modelos-boneco.mjs';
import { biblioteca } from '../../js/base/bibliotecas.js';
import { cortarComPlanos } from '../../js/oficina/ops/cortar.js';
import { aneisDoFuro, criarSolto } from '../../js/oficina/ops/conectores.js';
import { novoTrabalho } from '../../js/oficina/ops/recortar.js';
import { medidasDaBola, normalizarConector, paraReceita } from '../../js/oficina/nucleo/encaixes.js';
import { BOLA_PESCOCO, COLA } from '../../js/oficina/padroes.js';

const maior = (m, f) => { for (let i = 0; i < m.posicoes.length; i++) m.posicoes[i] *= f; return m; };
const comBola = (cortes) => { for (const c of cortes) if (c.tipo === 'cabeca') c.conector = 'bola'; };

test('as medidas: a haste encosta no fundo e a bola fica no centro do encaixe', () => {
  const c = normalizarConector({ tipo: 'bola', D: 8, pescoco: true }, 0.15), md = medidasDaBola(8, 0.15);
  const baixo = aneisDoFuro(c, -1), cima = aneisDoFuro(c, 1);
  assert.ok(Math.abs(baixo.at(-2)[0][0] - (BOLA_PESCOCO.haste / 2 + 0.15)) < 1e-9 && baixo.at(-1)[0][2] === BOLA_PESCOCO.pe + COLA && Math.abs(baixo[0][0][2]) < 1e-9);
  assert.ok(Math.abs(Math.max(...cima.slice(1).flat().map((p) => Math.hypot(p[0], p[1]))) - md.R) < 0.03);
  const boca = Math.hypot(...cima[1][0].slice(0, 2));
  assert.ok(boca < 4 && boca > BOLA_PESCOCO.haste / 2 + 1, 'a bola entra com um clique e a haste tem espaço para girar');
  const trab = novoTrabalho({ posicoes: new Float32Array(0) }), lado = criarSolto(trab, c), p = trab.novos.final();
  let topo = 0;
  for (let i = 2; i < p.length; i += 3) topo = Math.max(topo, p[i]);
  assert.ok(Math.abs(topo - (BOLA_PESCOCO.pe + md.centro + 4)) < 1e-9 && lado.n > 500);
  assert.deepEqual([paraReceita(c).pescoco, normalizarConector(paraReceita(c)).pescoco], [true, true]);
});

test('cabeça com bola: um furo de cada tipo, a bola solta (e a de reserva), tudo fechado', async () => {
  const m = maior(bonecoSimples(), 1.3), p = await receita(m, {}, comBola), r = cortarComPlanos(m, p);
  assert.equal(r.bolas, 1, JSON.stringify(r.avisos));
  tudoFechado(m);
  const soltas = m.objetos.filter((o) => /^Bola do pescoço/.test(o.nome));
  assert.deepEqual(soltas.map((o) => o.nome), ['Bola do pescoço Ø8 mm', 'Bola do pescoço Ø8 mm (reserva)']);
  assert.ok(volume(m, soltas[0]) > 300 && r.avisos.some((a) => /cole só a haste/.test(a)));
  assert.equal(r.biscoitos + r.pinos > 0, true, 'os braços e as pernas continuam com pino');
  const k = r.painel.conectores.find((c) => c.tipo === 'bola');
  assert.ok(k && k.pescoco && k.cabe);
  conferirFatias(m);
  await idaEVolta(m);
});

test('a bola entra no encaixe sem bater e a boca segura', () => {
  // no manifold: a bola montada não invade a cabeça nem o corpo; puxada 1,5 mm, bate na boca
  const W = biblioteca('manifold'), f = 0.15, c = normalizarConector({ tipo: 'bola', D: 8, pescoco: true }, f), md = medidasDaBola(8, f);
  const girar = (pts) => { const cs = new W.CrossSection([pts], 'Positive'); return W.Manifold.revolve(cs, 40); };
  const perfil = (aneis, s) => { const l = aneis.map((a) => [Math.hypot(a[0][0], a[0][1]), a[0][2] * s]); const q = [[0, 0], ...l]; return s > 0 ? q : q.reverse(); };
  const cabeca = W.Manifold.cylinder(14, 9, 9, 64).subtract(girar(perfil(aneisDoFuro(c, 1), 1))), corpo = W.Manifold.cylinder(14, 9, 9, 64).translate([0, 0, -14]).subtract(girar(perfil(aneisDoFuro(c, -1), -1)));
  assert.ok(cabeca.volume() > 1000 && corpo.volume() > 1000);
  const bola = W.Manifold.sphere(4, 64).translate([0, 0, md.centro]).add(W.Manifold.cylinder(BOLA_PESCOCO.pe + md.centro, 2.5, 2.5, 48).translate([0, 0, -BOLA_PESCOCO.pe]));
  const [a, b] = [bola.intersect(cabeca).volume(), bola.intersect(corpo).volume()];
  assert.ok(a < 0.05 && b < 0.05, `cabeça ${a}, corpo ${b}`);
  assert.ok(bola.intersect(cabeca.translate([0, 0, 1.5])).volume() > 0.1, 'a boca segura a bola');
  // a cabeça gira e inclina 10 graus no pescoço (a face encosta depois disso)
  const g = bola.translate([0, 0, -md.centro]).rotate([10, 0, 0]).translate([0, 0, md.centro]);
  assert.ok(g.intersect(cabeca).volume() < 0.05, 'a haste não prende a cabeça');
});

test('pescoço fino: avisa e usa pino', async () => {
  const m = maior(bonecoSimples(), 0.6), p = await receita(m, {}, comBola), r = cortarComPlanos(m, p);
  tudoFechado(m);
  assert.equal(r.bolas, 0);
  assert.ok(r.avisos.some((a) => /bola do pescoço não coube/.test(a)), JSON.stringify(r.avisos));
});
