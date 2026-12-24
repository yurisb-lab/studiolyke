// Aba Criar (C7): rosca, ferragem, dobradiça e tampas que encaixam de verdade.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import earcut from '../../node_modules/earcut/src/earcut.js';
import * as clipper from '../../node_modules/clipper2-ts/dist/clipper2.min.mjs';
import { registrarBiblioteca, biblioteca } from '../../js/base/bibliotecas.js';
import '../cortar-boneco-comum.mjs'; // (registra o manifold)
import { malhaFechada } from '../../js/base/camadas.js';
import { gerarForma } from '../../js/base/formas3d/gerar.js';
import { porQueNaoTampa } from '../../js/base/formas3d/encaixes.js';
import { formasDoGrupo, alturaDaForma, PARAFUSOS } from '../../js/base/formas3d/tabela.js';

registrarBiblioteca('earcut', earcut);
registrarBiblioteca('clipper', clipper);

const { Manifold, Mesh } = biblioteca('manifold');
export function solido(id, medidas, T = {}) {
  const g = gerarForma(id, medidas);
  const mesh = new Mesh({ numProp: 3, vertProperties: Float32Array.from(g.V), triVerts: g.T });
  mesh.merge();
  let m = new Manifold(mesh);
  assert.equal(m.status(), 'NoError', id);
  if (T.gira) m = m.rotate(T.gira);
  if (T.anda) m = m.translate(T.anda);
  return m;
}
const perto = (a, b, tol, texto = '') => assert.ok(Math.abs(a - b) <= tol, `${texto}: ${a} (esperado ${b})`);
const nada = (a, b, texto, tol = 0.02) => { const v = a.intersect(b).volume(); assert.ok(v < tol, `${texto}: ${v.toFixed(3)} mm³ no mesmo lugar`); };
const toca = (a, b, texto, minimo = 0.5) => { const v = a.intersect(b).volume(); assert.ok(v > minimo, `${texto}: só ${v.toFixed(3)} mm³`); };

test('encaixe e ferragem: toda forma sai fechada, com a altura certa e apoiada na mesa', () => {
  for (const f of [...formasDoGrupo('encaixe'), ...formasDoGrupo('ferragem')]) {
    const casos = [{}, ...(f.escolhas || []).flatMap((e) => e.opcoes.map(([v]) => ({ [e.id]: v }))), ...(f.par ? [{ lado: 'b' }] : [])];
    for (const c of casos) {
      const g = gerarForma(f.id, c), nome = `${f.id} ${JSON.stringify(c)}`;
      assert.ok(malhaFechada(g.T), nome);
      const m = solido(f.id, c), b = m.boundingBox();
      assert.ok(m.volume() > 1, `${nome}: de fora para dentro`);
      assert.equal(m.decompose().length, 1, `${nome}: uma peça só`);
      perto(b.min[2], 0, 1e-4, `${nome}: base`);
      perto(b.max[2], alturaDaForma(f.id, g.medidas), 0.01, `${nome}: altura`);
      if (f.id !== 'dobradica') perto(b.max[0] + b.min[0], 0, 0.05, `${nome}: no meio`);
    }
  }
});

test('rosca: a tampa entra no pote girando, segura quando puxa e não encosta', () => {
  for (const c of [{}, { diametro: 24, rosca: 6, passo: 2, parede: 1.6 }, { diametro: 90, passo: 5, rosca: 12 }]) {
    const pote = solido('pote', { altura: 40, ...c }), g = gerarForma('pote', { altura: 40, ...c }).medidas, t = gerarForma('tampa-rosca', { ...c, folga: 0.15 }).medidas;
    const alto = 40 + t.topo + 0.4; // a tampa virada, com a boca encostada no ombro
    const z = alto + 0.01, dePe = solido('tampa-rosca', { ...c, folga: 0.15 }, { gira: [180, 0, 0] }), virada = (giro, sobe = 0) => dePe.rotate([0, 0, giro]).translate([0, 0, z + sobe]);
    // um dos giros encaixa sem encostar
    let melhor = Infinity, qual = 0;
    for (let a = 0; a < 360; a += 10) { const v = pote.intersect(virada(a)).volume(); if (v < melhor) { melhor = v; qual = a; } }
    assert.ok(melhor < 0.02, `${JSON.stringify(c)}: no melhor giro ainda há ${melhor.toFixed(3)} mm³ no mesmo lugar`);
    // meia volta desatarraxando sobe meio passo e continua livre (mão direita: a tampa virada)
    nada(pote, virada(qual + 180, g.passo / 2), 'meia volta');
    // puxar sem girar bate na rosca
    toca(pote, virada(qual, g.passo / 2), 'puxar segura', 5);
  }
});

test('rosca: parafuso, porca e furo com rosca conversam', () => {
  const p = solido('parafuso', { diametro: 16, altura: 25 }), p0 = solido('porca', { diametro: 16 }), porca = (a, z) => p0.rotate([0, 0, a]).translate([0, 0, z]);
  let livre = Infinity, qual = 0;
  for (let a = 0; a < 360; a += 10) { const v = p.intersect(porca(a, 12)).volume(); if (v < livre) { livre = v; qual = a; } }
  assert.ok(livre < 0.02, `porca livre: ${livre}`);
  nada(p, porca(qual + 90, 12 + 0.75), 'um quarto de volta sobe um quarto do passo');
  toca(p, porca(qual, 13.5), 'puxar a porca segura', 5);
  // o furo com rosca aceita o parafuso de cabeça para baixo
  const bloco = Manifold.cube([30, 30, 20], true).translate([0, 0, 10]).subtract(solido('furo-rosca', { diametro: 16, altura: 15 }, { anda: [0, 0, 5] }));
  const deCabeca = solido('parafuso', { diametro: 16, altura: 12 }, { gira: [180, 0, 0], anda: [0, 0, 27.05] });
  let menor = Infinity;
  for (let a = 0; a < 360; a += 10) menor = Math.min(menor, bloco.intersect(deCabeca.rotate([0, 0, a])).volume());
  assert.ok(menor < 0.02, `parafuso no furo: ${menor}`);
});

test('ferragem: o parafuso de metal passa, a cabeça entra e a porca não gira', () => {
  for (const [nome, f] of Object.entries(PARAFUSOS)) {
    const D = Number(nome.slice(1)), haste = Manifold.cylinder(40, D / 2, D / 2, 32);
    nada(haste.subtract(solido('furo-parafuso', { tamanho: nome, altura: 39.5 })), Manifold.cube([50, 50, 39], true).translate([0, 0, 19.6]), `${nome} passa`, 0.05);
    const porca = solido('furo-parafuso', { tamanho: nome, cabeca: 'porca', altura: 10 }).slice(9);
    perto(porca.bounds().max[0] - porca.bounds().min[0], f.porca, 0.02, `${nome}: chave da porca`);
    const cone = solido('furo-parafuso', { tamanho: nome, cabeca: 'cone', altura: 20 }).slice(20.2);
    perto(cone.bounds().max[0] * 2, f.cone, 0.05, `${nome}: cabeça`);
    assert.ok(f.morde < D && f.morde > D * 0.8, `${nome}: a rosca pega no plástico`);
  }
  const ima = solido('furo-ima', { diametro: 8, altura: 3, folga: 0.1 }), b = ima.boundingBox();
  perto(b.max[0] * 2, 8.2, 0.01, 'ímã 8');
  // pendurar: a cabeça entra embaixo, corre por dentro e não sai em cima
  const f = solido('furo-parede', { cabeca: 8, haste: 4, curso: 8, altura: 5 }), cabeca = Manifold.cylinder(1.5, 4, 4, 32);
  nada(cabeca.translate([0, -4, 4]).subtract(f), Manifold.cube([40, 40, 5], true).translate([0, 0, 2.5]), 'a cabeça entra');
  nada(cabeca.translate([0, 4, 0.5]).subtract(f), Manifold.cube([40, 40, 5], true).translate([0, 0, 2.5]), 'a cabeça corre por dentro');
  toca(cabeca.translate([0, 4, 3.4]).subtract(f), Manifold.cube([40, 40, 5], true).translate([0, 0, 2.5]), 'e segura em cima', 10);
});

test('dobradiça: as duas metades giram no eixo sem encostar, e o filamento passa', () => {
  for (const c of [{}, { largura: 90, aba: 30, espessura: 4 }, { largura: 14, aba: 8, furos: '' }]) {
    const a0 = solido('dobradica', c), b0 = solido('dobradica', { ...c, lado: 'b' }), g = gerarForma('dobradica', c).medidas, R = alturaDaForma('dobradica', g) / 2;
    const meio = (g.aba - R) / 2, a = a0.translate([0, meio, -R]), b = b0.translate([0, -meio, -R]);
    for (const giro of [0, 45, 90, 135, 179]) nada(a, b.rotate([-giro, 0, 0]), `${JSON.stringify(c)}: ${giro}°`);
    const fio = Manifold.cylinder(200, 0.875, 0.875, 24, true).rotate([0, 90, 0]);
    nada(a.add(b), fio, 'filamento');
    toca(a.add(b), Manifold.cylinder(200, 1.4, 1.4, 24, true).rotate([0, 90, 0]), 'o furo é justo', 1);
  }
});

const CAIXAS = [
  ['caixa', { largura: 60, fundo: 40, altura: 25, parede: 2 }], ['caixa', { largura: 60, fundo: 40, altura: 25, parede: 2, canto: 6, onde: 'pe', colunas: 2 }],
  ['cilindro', { diametro: 40, altura: 20, parede: 1.6 }], ['coracao', { largura: 50, altura: 20, parede: 2 }], ['caixa', { largura: 60, fundo: 40, altura: 25, parede: 2, inclinacao: 8 }], ['caixa', { largura: 60, fundo: 40, altura: 25, parede: 2, inclinacao: -8 }],
];
const base = (forma, m, par) => { const c = solido(forma, m); if (!par) return c; const x = solido('par-da-tampa', par); return par.jeito === 'corredica' ? c.subtract(x) : c.add(x); };
const fechada = (p, sobe = 0.01) => { const g = gerarForma('tampa', p), alto = g.medidas.caixa.medidas.altura + g.medidas.topo; return p.jeito === 'corredica' ? solido('tampa', p, { anda: [0, 0, g.medidas.caixa.medidas.altura - g.medidas.topo] }) : solido('tampa', p, { gira: [180, 0, 0], anda: [0, 0, alto + sobe] }); };

test('tampas: cada jeito fecha a caixa sem atravessar, com a folga pedida', () => {
  for (const [forma, medidas] of CAIXAS) for (const jeito of ['capa', 'dentro']) {
    const p = { caixa: { forma, medidas }, jeito, folga: 0.15 }, t = fechada(p), c = base(forma, medidas), nome = `${jeito} em ${forma} ${JSON.stringify(medidas)}`;
    assert.ok(malhaFechada(gerarForma('tampa', p).T), nome);
    nada(c, t, nome);
    toca(c, t.translate([1.2, 0, 0]), `${nome}: segura para os lados`, 1);
    assert.ok(t.boundingBox().max[2] > c.boundingBox().max[2] + 1, `${nome}: cobre`);
  }
  const vaos = gerarForma('tampa', { caixa: { forma: 'caixa', medidas: { ...CAIXAS[1][1] } }, jeito: 'dentro' });
  assert.ok(vaos.T.length > 0);
});

test('tampa de correr: entra pela frente, não sai por cima e imprime sem suporte', () => {
  const [forma, medidas] = CAIXAS[0], p = { caixa: { forma, medidas }, jeito: 'corredica', folga: 0.15 }, c = base(forma, medidas, p), t = fechada(p);
  assert.equal(c.decompose().length, 1);
  nada(c, t, 'fechada');
  for (const x of [5, 20, 40]) nada(c, t.translate([x, 0, 0]), `correndo ${x} mm`);
  toca(c, t.translate([0, 0, 0.8]), 'não sai por cima', 1);
  toca(c, t.translate([-1, 0, 0]), 'para no fundo', 1);
  perto(t.boundingBox().max[2], 25, 0.01, 'rente em cima');
  // o rasgo deixa parede do lado de fora
  assert.ok(c.boundingBox().max[1] > 19.99);
});

test('tampa com dobradiça e trava: abre até deitar para trás, e a trava segura', () => {
  const medidas = { largura: 60, fundo: 40, altura: 25, parede: 2 }, p = { caixa: { forma: 'caixa', medidas }, jeito: 'dobradica', trava: true, folga: 0.15 }, c = base('caixa', medidas, p), t = fechada(p, 0);
  assert.equal(c.decompose().length, 1);
  assert.equal(t.decompose().length, 1);
  nada(c, t, 'fechada', 0.05);
  const { topo } = gerarForma('tampa', p).medidas, y = 20 + 3.4, z = 25 + topo - 3;
  const aberta = (g) => fechada({ ...p, trava: false }, 0).translate([0, -y, -z]).rotate([-g, 0, 0]).translate([0, y, z]);
  const semTrava = base('caixa', medidas, { ...p, trava: false });
  for (const g of [20, 60, 90, 120, 170]) nada(semTrava, aberta(g), `aberta ${g}°`, 0.05);
  toca(c, t.translate([0, 0, 0.55]), 'a trava segura', 0.6);
  // por dentro com trava dos dois lados
  const q = { ...p, jeito: 'dentro' }, c2 = base('caixa', medidas, q), t2 = fechada(q);
  nada(c2, t2, 'por dentro com trava', 0.05);
  toca(c2, t2.translate([0, 0, 0.55]), 'trava dos dois lados', 1.2);
});

test('tampas: quando não dá, o app diz por quê', () => {
  const c = (medidas, forma = 'caixa') => ({ forma, medidas: gerarForma(forma, medidas).medidas });
  assert.match(porQueNaoTampa('capa', c({ largura: 30, fundo: 30, altura: 20 })), /Oca/);
  assert.match(porQueNaoTampa('corredica', c({ parede: 2 }, 'cilindro')), /paredes retas/);
  assert.match(porQueNaoTampa('corredica', c({ parede: 2, canto: 5 })), /canto vivo/);
  assert.match(porQueNaoTampa('dobradica', c({ largura: 20, parede: 2 })), /estreita/);
  assert.match(porQueNaoTampa('dentro', c({ largura: 40, altura: 8, parede: 2 }), { trava: true }), /baixa/);
  assert.equal(porQueNaoTampa('dentro', c({ parede: 2 }, 'coracao')), '');
  assert.throws(() => gerarForma('tampa', { caixa: { forma: 'cilindro', medidas: { parede: 2 } }, jeito: 'corredica' }), /paredes retas/);
});
