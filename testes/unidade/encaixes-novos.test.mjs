// Bloco 2.5 — mais tipos de encaixe.
// 2.5a ímã: furo do ímã nas duas faces (diâmetro + folga, altura + cola, chanfro), sem
// peça solta, tamanho menor quando o pedido não cabe, nada numa peça fina, à mão no
// painel, receita, rótulo, aviso dos polos, mapa de montagem e 3MF ida e volta.
// 2.5b degrau e rabo de andorinha: o corte com perfil (manifold-3d) fecha, os volumes
// batem com o perfil e a folga, a pintura continua, as partes deitam sem o encaixe
// pendurado, peça estreita corta reto (avisa), receita, rótulo e 3MF ida e volta.
// 2.5c tala: rebaixo nas duas partes (lado de trás, folga, cola), peça solta deitada,
// por cima quando a parede é fina (avisa), longe dos conectores, sem lado reto (avisa),
// pintura, receita, rótulo, tamanho depois do corte e 3MF ida e volta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import earcut from 'earcut';
import Manifold from 'manifold-3d';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { cortar, cortarComPlanos, CHANFRO, FOLGA, AVISO_POLOS } from '../../js/oficina/ops/cortar.js';
import { operacao, aplicarReceitas, carregarTodas } from '../../js/oficina/operacoes.js';
import * as E from '../../js/oficina/nucleo/encaixes.js';
import { COLA_IMA } from '../../js/oficina/padroes.js';
import { baseDoPlano } from '../../js/oficina/nucleo/membrana.js';
import { planejarDivisao } from '../../js/oficina/nucleo/divisao.js';
import { criarMalha } from '../../js/base/malha.js';
import { atualizarResumo } from '../../js/base/pintura.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { corSimples } from '../../js/base/pintura.js';
import { analisar } from '../../js/base/io/pintura-bambu.js';
import { ANGULO_ANDORINHA } from '../../js/oficina/ops/emenda-perfil.js';
import { cilindro, cubinhos, pintada, esferaFechada } from '../modelos-recorte.mjs';

await carregarTodas();
registrarBiblioteca('earcut', earcut);
const wasm = await Manifold();
wasm.setup();
registrarBiblioteca('manifold', wasm);

// ---------- modelos e conferências ----------

const malhaDe = (geo, nome = 'Peça', extrusora = 1) => criarMalha({ ...geo, objetos: [{ nome, primeiroTriangulo: 0, numTriangulos: geo.indices.length / 3, extrusora }] });

/** Caixa fechada (sx × sy × sz), com o canto em "canto". */
export function caixa(sx, sy, sz, canto = [0, 0, 0]) {
  const pos = [], idx = [], mapa = new Map();
  const v = (x, y, z) => {
    const k = `${x},${y},${z}`;
    if (!mapa.has(k)) { mapa.set(k, pos.length / 3); pos.push(canto[0] + x, canto[1] + y, canto[2] + z); }
    return mapa.get(k);
  };
  const quad = (a, b, c, d) => idx.push(a, b, c, a, c, d);
  quad(v(0, 0, 0), v(0, sy, 0), v(sx, sy, 0), v(sx, 0, 0));
  quad(v(0, 0, sz), v(sx, 0, sz), v(sx, sy, sz), v(0, sy, sz));
  quad(v(0, 0, 0), v(sx, 0, 0), v(sx, 0, sz), v(0, 0, sz));
  quad(v(0, sy, 0), v(0, sy, sz), v(sx, sy, sz), v(sx, sy, 0));
  quad(v(0, 0, 0), v(0, 0, sz), v(0, sy, sz), v(0, sy, 0));
  quad(v(sx, 0, 0), v(sx, sy, 0), v(sx, sy, sz), v(sx, 0, sz));
  return { posicoes: new Float64Array(pos), indices: new Uint32Array(idx) };
}

function conferirFechada(m, objetos = m.objetos) {
  for (const o of objetos) {
    const lados = new Map();
    for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
      for (let e = 0; e < 3; e++) {
        const k = m.indices[t * 3 + e] * 4194304 + m.indices[t * 3 + (e + 1) % 3];
        lados.set(k, (lados.get(k) || 0) + 1);
      }
    }
    for (const [k, n] of lados) {
      const a = Math.floor(k / 4194304), b = k - a * 4194304;
      assert.equal(n, 1, `"${o.nome}": lado ${a},${b} aparece ${n} vezes no mesmo sentido`);
      assert.equal(lados.get(b * 4194304 + a), 1, `"${o.nome}": lado ${a},${b} sem o par (furo)`);
    }
  }
}

function volumeObjeto(m, o) {
  const p = m.posicoes, idx = m.indices;
  let v = 0;
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return v / 6;
}

async function idaEVolta(m) {
  const { pedacos } = await gravar3mf(m);
  const bytes = new Uint8Array(pedacos.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of pedacos) { bytes.set(p, o); o += p.length; }
  const v = await ler3mf(bytes, JSZip);
  if (v.pinturaCor) atualizarResumo(v);
  return v;
}

const poligono = (r, n) => 0.5 * n * r * r * Math.sin((2 * Math.PI) / n);

/** Volume do furo (polígono de S lados, chanfro na boca) de raio rh e fundo h. */
function volumeDoFuro(rh, h) {
  const furo = Math.PI * rh * rh * (h - CHANFRO) + (Math.PI * CHANFRO / 3) * (rh * rh + rh * (rh + CHANFRO) + (rh + CHANFRO) ** 2);
  const S = Math.max(24, Math.min(64, Math.round((2 * Math.PI * rh) / 0.5)));
  return furo * poligono(1, S) / Math.PI;
}

// ---------- 2.5a ímã ----------

const IMA = { diametro: 8, altura: 3, quantos: 'auto', folga: FOLGA };

test('ímã: furo Ø8 + folga com 3 + 0,2 mm de fundo nas duas faces, chanfro, parede; sem peça solta; aviso dos polos', () => {
  const m = malhaDe(caixa(70, 16, 30, [-35, -8, 0]));
  const v0 = volumeObjeto(m, m.objetos[0]);
  const r = cortarComPlanos(m, { planos: [{ origem: [0, 0, 15], normal: [0, 0, 1] }], posicao: 'no-lugar', ima: IMA });
  assert.equal(r.imas, 2, 'seção comprida: dois pares de ímãs');
  assert.equal(r.pinos, 0);
  assert.equal(r.biscoitos, 0);
  assert.equal(m.objetos.length, 2, 'só as duas partes: o ímã não é impresso');
  assert.ok(r.avisos.includes(AVISO_POLOS), 'explica como colar sem errar o polo');
  assert.ok(r.conectores.every((c) => c.tipo === 'ima' && c.D === 8 && c.H === 3));
  conferirFechada(m);
  const rh = 4 + FOLGA, h = 3 + COLA_IMA;
  for (const o of m.objetos) {
    const v = volumeObjeto(m, o);
    const esperado = v0 / 2 - 2 * volumeDoFuro(rh, h);
    assert.ok(Math.abs(v - esperado) < 0.05, `${o.nome}: ${v} = metade − 2 furos (${esperado})`);
  }
  // o fundo do furo de baixo a 3,2 mm da face; raio do furo depois do chanfro
  const p = m.posicoes, baixo = m.objetos[0];
  const anel = [];
  let fundo = 0;
  for (let t = baixo.primeiroTriangulo * 3; t < (baixo.primeiroTriangulo + baixo.numTriangulos) * 3; t++) {
    const k = m.indices[t] * 3, x = p[k], y = p[k + 1], z = p[k + 2];
    if (Math.abs(z - (15 - CHANFRO)) < 1e-9 && x < 0) anel.push([x, y]);
    if (Math.abs(z - (15 - h)) < 1e-9) fundo++;
  }
  assert.ok(fundo > 0, 'fundo na altura do ímã + cola');
  const cx = anel.reduce((a, q) => a + q[0], 0) / anel.length, cy = anel.reduce((a, q) => a + q[1], 0) / anel.length;
  for (const [x, y] of anel) assert.ok(Math.abs(Math.hypot(x - cx, y - cy) - rh) < 1e-6, 'raio = 4 + folga');
  assert.ok(8 - Math.abs(cy) - rh >= 1.2 - 1e-6, 'parede de 1,2 mm até a borda');
  // a contagem da peça solta, o nome e as medidas
  assert.equal(E.nomeDoConector(r.conectores[0]), 'Ímã Ø8 × 3 mm');
  assert.deepEqual(E.boca(E.normalizarConector({ tipo: 'ima', D: 8, H: 3 })), { a: rh + CHANFRO, b: rh + CHANFRO });
});

test('ímã: 8 × 2 quando o 8 × 3 não cabe na fundura (avisa); nada numa peça fina (avisa, corta assim mesmo)', () => {
  // cada lado tem 4 mm: o 8 × 3 precisa de 3,2 + 1,2 = 4,4; o 8 × 2, de 3,4
  let m = malhaDe(caixa(40, 14, 8, [-20, -7, 0]));
  let r = cortarComPlanos(m, { planos: [{ origem: [0, 0, 4], normal: [0, 0, 1] }], posicao: 'no-lugar', ima: { ...IMA, quantos: 1 } });
  assert.equal(r.imas, 1);
  assert.equal(r.conectores[0].H, 2);
  assert.ok(r.avisos.some((a) => /ímã de 8 × 3 mm não cabia: o furo ficou para ímã de 8 × 2 mm/.test(a)), r.avisos.join(' | '));
  conferirFechada(m);
  // cilindro de raio 4: nem o furo Ø8 cabe com parede
  m = malhaDe(cilindro(4, 40));
  r = cortarComPlanos(m, { planos: [{ origem: [0, 0, 20.2], normal: [0, 0, 1] }], posicao: 'deitada', ima: IMA });
  assert.equal(r.imas, 0);
  assert.ok(r.avisos.some((a) => /Não coube nenhum ímã/.test(a)));
  assert.ok(!r.avisos.includes(AVISO_POLOS));
  assert.equal(m.objetos.length, 2);
  conferirFechada(m);
});

test('ímã à mão (painel): troca de tipo, outra altura e o que não cabe fica de fora com o motivo', () => {
  const plano = { origem: [0, 0, 20], normal: [0, 0, 1] };
  let m = malhaDe(caixa(120, 20, 40, [-60, -10, 0]));
  let r = cortarComPlanos(m, { planos: [plano], posicao: 'no-lugar', biscoito: {} });
  const [a, b] = r.painel.conectores;
  const { u, v } = baseDoPlano([0, 0, 1]);
  const noPlano = (x, y) => ({ x: u[0] * x + u[1] * y, y: v[0] * x + v[1] * y });
  const lista = [
    { plano: 0, tipo: 'ima', x: a.x, y: a.y, D: 8, H: 2 },
    { ...E.paraReceita(E.normalizarConector(b)) },
    { plano: 0, tipo: 'ima', ...noPlano(0, 9), D: 8, H: 3 }, // na beirada: parede
  ];
  m = malhaDe(caixa(120, 20, 40, [-60, -10, 0]));
  r = cortarComPlanos(m, { planos: [plano], posicao: 'no-lugar', biscoito: {}, conectores: lista });
  assert.deepEqual(r.painel.conectores.map((c) => [c.n, c.tipo, c.cabe, c.motivo]), [[1, 'ima', true, null], [2, 'biscoito', true, null], [3, 'ima', false, 'parede']]);
  assert.deepEqual(r.painel.conectores[0].H, 2, 'a receita guarda a altura do ímã');
  assert.deepEqual(m.objetos.map((o) => o.nome).slice(2), [`Biscoito ${b.C} × 3 mm`], 'só o biscoito sai como peça');
  assert.ok(r.avisos.includes(AVISO_POLOS));
  conferirFechada(m);
});

test('ímã: receita refaz igual, rótulo, folga do perfil, tamanho depois do corte e 3MF ida e volta', async () => {
  const params = { planos: [{ origem: [0, 0, 20.4], normal: [0, 0, 1] }], objetos: null, posicao: 'deitada', biscoito: null, pino: null, ima: { ...IMA, folga: 0.2 }, nome: 'Z = 20,4 mm' };
  const a = malhaDe(cilindro(16, 40, 48)), b = malhaDe(cilindro(16, 40, 48));
  const ra = operacao('cortar').aplicar(a, params);
  const { falhas } = aplicarReceitas(b, [{ tipo: 'cortar', params }]);
  assert.deepEqual(falhas, []);
  assert.ok(ra.info.imas >= 1);
  assert.deepEqual([...a.indices], [...b.indices]);
  assert.deepEqual([...a.posicoes], [...b.posicoes]);
  assert.match(cortar.rotulo(params), /, com ímã, folga 0,20 mm/);
  assert.equal(E.folgaDaReceita(params), 0.2);
  assert.deepEqual(E.receitaComFolga(params, 0.1).ima.folga, 0.1);
  assert.equal(E.corteTemConector(params), true);
  assert.ok(ra.info.conectores.every((c) => Math.abs(c.rh - (4 + 0.2)) < 1e-9), 'furo com a folga do perfil');
  conferirFechada(a);
  const v = await idaEVolta(a);
  assert.deepEqual(v.objetos.map((o) => o.nome), a.objetos.map((o) => o.nome));
  conferirFechada(v);
  for (let i = 0; i < a.objetos.length; i++) assert.ok(Math.abs(volumeObjeto(a, a.objetos[i]) - volumeObjeto(v, v.objetos[i])) < 1e-3);
  // tamanho depois do corte (2.1c): o furo continua para o ímã de 8 × 3
  const c = malhaDe(cilindro(16, 40, 48));
  const r2 = cortarComPlanos(c, { ...params, escala: { fator: 1.5, objetos: [0] } });
  assert.ok(r2.imas >= 1 && r2.conectores.every((x) => x.D === 8 && x.H === 3 && Math.abs(x.h - 3.2) < 1e-9));
});

test('ímã no "Caber na A1": o mapa de montagem conta os pares de ímãs de cada emenda', () => {
  const geo = cubinhos(() => true, [400 / 20, 1, 1], 20);
  const m = criarMalha({ ...geo, objetos: [{ nome: 'Barra', primeiroTriangulo: 0, numTriangulos: geo.indices.length / 3, extrusora: 1 }] });
  const plano = planejarDivisao(m, 0);
  const r = cortarComPlanos(m, {
    planos: plano.planos.map((p) => ({ origem: p.origem, normal: p.normal, ponto: p.ponto })),
    objetos: [0], posicao: 'deitada', ima: IMA,
    caber: { deitadas: false, jeitos: plano.partes.map((p) => ({ ponto: p.ponto, baixo: p.baixo })) },
    nome: 'teste',
  });
  assert.ok(r.emendas && r.emendas.length === 1);
  const emendas = r.emendas[0].emendas;
  assert.ok(emendas.length >= 1);
  assert.ok(emendas.every((e) => e.imas >= 1 && e.biscoitos === 0 && e.pinos === 0), JSON.stringify(emendas));
  assert.ok(m.objetos.every((o) => !/Ímã/.test(o.nome)), 'nenhum ímã vira peça');
  conferirFechada(m);
});

// ---------- 2.5b degrau e rabo de andorinha ----------

const TAN = Math.tan((ANGULO_ANDORINHA * Math.PI) / 180);

/** Área de cada filamento num objeto (pintura fina incluída). */
function areasDoObjeto(m, o) {
  const fil = o.extrusora || 1;
  const p = m.posicoes, idx = m.indices, cor = m.pinturaCor;
  const areas = {};
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
    const P = [0, 1, 2].map((q) => [p[idx[t * 3 + q] * 3], p[idx[t * 3 + q] * 3 + 1], p[idx[t * 3 + q] * 3 + 2]]);
    const u = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], v = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]];
    const a = 0.5 * Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
    const e = cor ? corSimples(cor, t) : 0;
    if (e === -1) {
      const an = analisar(cor.codigos, cor.inicio[t], cor.inicio[t + 1]);
      for (let s = 0; s < an.areas.length; s++) if (an.areas[s] > 0) { const f = s || fil; areas[f] = (areas[f] || 0) + a * an.areas[s]; }
    } else { const f = e || fil; areas[f] = (areas[f] || 0) + a; }
  }
  return areas;
}

const zDe = (m, o) => {
  let lo = Infinity, hi = -Infinity;
  for (let t = o.primeiroTriangulo * 3; t < (o.primeiroTriangulo + o.numTriangulos) * 3; t++) { const z = m.posicoes[m.indices[t] * 3 + 2]; lo = Math.min(lo, z); hi = Math.max(hi, z); }
  return [lo, hi];
};

test('rabo de andorinha: dente na parte de baixo, encaixe na de cima com a folga; fecha; volumes batem; sem conectores', () => {
  const m = malhaDe(caixa(60, 24, 30, [-30, -12, 0]), 'Bloco');
  const folga = 0.15;
  const r = cortarComPlanos(m, { planos: [{ origem: [0, 0, 15], normal: [0, 0, 1] }], posicao: 'no-lugar', emenda: { tipo: 'andorinha', altura: 'auto', folga } });
  assert.deepEqual(r.avisos, []);
  assert.equal(r.perfis, 1);
  assert.equal(r.biscoitos + r.pinos + r.imas, 0, 'o formato já trava: sem conectores');
  assert.equal(m.objetos.length, 2);
  conferirFechada(m);
  const [pf] = r.painel.perfis;
  assert.equal(pf.tipo, 'andorinha');
  assert.ok(Math.abs(Math.abs(pf.ang) - Math.PI / 2) < 1e-3 || Math.abs(pf.ang) < 1e-3, 'corre na direção comprida da face');
  assert.ok(Math.abs(pf.ponta - (pf.w + 2 * pf.h * TAN)) < 0.01, '15° de cada lado');
  assert.ok((24 - pf.ponta) / 2 - folga >= 1.2 - 1e-9, 'parede dos dois lados do encaixe');
  const [baixo, cima] = m.objetos;
  const dente = (pf.w + pf.h * TAN) * pf.h * 60; // trapézio: (w + ponta) / 2 × h
  assert.ok(Math.abs(volumeObjeto(m, baixo) - (60 * 24 * 15 + dente)) < 1e-3, `baixo: ${volumeObjeto(m, baixo)} = metade + dente (${dente})`);
  assert.ok(Math.abs(zDe(m, baixo)[1] - (15 + pf.h)) < 1e-6, 'o dente sobe "h"');
  // a de cima perde o dente com a folga nos lados e no topo; a face no plano encosta
  const cos = Math.cos((ANGULO_ANDORINHA * Math.PI) / 180);
  const raiz = pf.w / 2 + folga / cos, hf = pf.h + folga;
  const encaixe = (2 * raiz + hf * TAN) * hf * 60;
  const vCima = volumeObjeto(m, cima);
  assert.ok(Math.abs(vCima - (60 * 24 * 15 - encaixe)) < 1e-3, `cima: ${vCima} = metade − encaixe (${encaixe})`);
  assert.ok(Math.abs(zDe(m, cima)[0] - 15) < 1e-6, 'a face de cima encosta no plano (rente por fora)');
});

test('degrau: metade da face no plano, metade acima; fecha; volumes batem; peça estreita corta reto e avisa', () => {
  let m = malhaDe(caixa(60, 24, 30, [-30, -12, 0]), 'Bloco');
  const folga = 0.15;
  let r = cortarComPlanos(m, { planos: [{ origem: [0, 0, 15], normal: [0, 0, 1] }], posicao: 'no-lugar', emenda: { tipo: 'degrau', altura: 4, folga } });
  assert.deepEqual(r.avisos, []);
  const [pf] = r.painel.perfis;
  assert.equal(pf.tipo, 'degrau');
  assert.equal(pf.h, 4, 'a altura pedida');
  conferirFechada(m);
  const [baixo, cima] = m.objetos;
  const alta = Math.abs(volumeObjeto(m, baixo) - (60 * 24 * 15 + 60 * 12 * 4)) < 1e-3;
  assert.ok(alta, `baixo: ${volumeObjeto(m, baixo)} = metade + meia face × 4 mm`);
  assert.deepEqual(zDe(m, baixo).map((z) => +z.toFixed(6)), [0, 19]);
  assert.ok(Math.abs(volumeObjeto(m, cima) - (60 * 24 * 15 - 60 * (12 + folga) * 4)) < 1e-3, 'cima: perde a metade alta e a folga na parede do degrau');
  assert.deepEqual(zDe(m, cima).map((z) => +z.toFixed(6)), [15, 30]);
  // peça estreita (cilindro de raio 4): não cabe com parede; corta reto
  m = malhaDe(cilindro(4, 40));
  r = cortarComPlanos(m, { planos: [{ origem: [0, 0, 20.2], normal: [0, 0, 1] }], posicao: 'deitada', emenda: { tipo: 'andorinha', altura: 'auto', folga } });
  assert.equal(r.perfis, 0);
  assert.ok(r.avisos.some((a) => /estreita demais para o rabo de andorinha/.test(a)), r.avisos.join(' | '));
  assert.equal(m.objetos.length, 2);
  conferirFechada(m);
});

test('emenda com perfil: a pintura continua (cada cor fica, só sai a faixa da folga; faces novas na cor da peça)', () => {
  // azul em cima de z = 20 (pintura fina, a linha corta os triângulos), corte em z = 15
  const corDe = (x, y, z) => (z > 20 + 1.5 * Math.sin(x / 4) ? 2 : 0);
  const m = pintada(cilindro(14, 40, 48, 20), corDe, 4);
  assert.ok(m.pinturaCor.resumo.subdivididos > 0);
  const a0 = areasDoObjeto(m, m.objetos[0]);
  const r = cortarComPlanos(m, { planos: [{ origem: [0, 0, 15.3], normal: [0, 0, 1] }], posicao: 'no-lugar', emenda: { tipo: 'andorinha', altura: 'auto', folga: 0.15 } });
  assert.equal(r.perfis, 1, r.avisos.join(' | '));
  conferirFechada(m);
  const a1 = {};
  for (const o of m.objetos) for (const [k, a] of Object.entries(areasDoObjeto(m, o))) a1[k] = (a1[k] || 0) + a;
  // só some a faixa da folga (0,15 mm em volta do perfil) onde ela passa pela parede azul
  const [pf] = r.painel.perfis;
  const faixa = 0.15 * 2 * (pf.largura + 2 * pf.h + pf.ponta);
  assert.ok(a1[2] <= a0[2] + 1e-6 && a0[2] - a1[2] < faixa, `azul ${a1[2]} ≈ ${a0[2]} (menos a faixa da folga, até ${faixa})`);
  assert.ok(a1[1] > a0[1], 'as faces da emenda entram na cor da peça');
  assert.ok(areasDoObjeto(m, m.objetos[1])[2] > 1, 'o azul fica na parte de cima');
  // (as pontas do dente da parte de baixo aparecem na parede: ganham o azul que estava ali)
});

test('emenda com perfil: deitada, nenhuma face do encaixe fica pendurada (fora da mesa)', () => {
  const m = malhaDe(caixa(60, 24, 30, [-30, -12, 0]), 'Bloco');
  const r = cortarComPlanos(m, { planos: [{ origem: [0, 0, 15], normal: [0, 0, 1] }], posicao: 'deitada', emenda: { tipo: 'andorinha', altura: 'auto', folga: 0.15 } });
  assert.equal(r.perfis, 1);
  conferirFechada(m);
  for (const o of m.objetos) {
    const [z0] = zDe(m, o);
    assert.ok(Math.abs(z0) < 1e-6, `${o.nome} na mesa`);
    // face virada para baixo (mais de 45°) só pode estar na mesa
    const p = m.posicoes, idx = m.indices;
    for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
      const P = [0, 1, 2].map((q) => [p[idx[t * 3 + q] * 3], p[idx[t * 3 + q] * 3 + 1], p[idx[t * 3 + q] * 3 + 2]]);
      const u = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], v = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const l = Math.hypot(...n);
      if (l < 1e-9 || n[2] / l > -0.7072) continue;
      assert.ok(Math.max(P[0][2], P[1][2], P[2][2]) < 1e-6, `${o.nome}: face pendurada em z = ${P[0][2].toFixed(2)}`);
    }
  }
});

test('emenda com perfil: receita refaz igual, rótulo, folga, tem "conector", 3MF ida e volta', async () => {
  const params = { planos: [{ origem: [0, 0, 20.4], normal: [0, 0, 1] }], objetos: null, posicao: 'deitada', biscoito: null, pino: null, emenda: { tipo: 'degrau', altura: 'auto', giro: 90, folga: 0.2 }, nome: 'Z = 20,4 mm' };
  const a = malhaDe(cilindro(16, 40, 48)), b = malhaDe(cilindro(16, 40, 48));
  const ra = operacao('cortar').aplicar(a, params);
  const { falhas } = aplicarReceitas(b, [{ tipo: 'cortar', params }]);
  assert.deepEqual(falhas, []);
  assert.equal(ra.info.perfis, 1);
  assert.deepEqual([...a.indices], [...b.indices]);
  assert.deepEqual([...a.posicoes], [...b.posicoes]);
  assert.match(cortar.rotulo(params), /, com degrau, folga 0,20 mm/);
  assert.match(cortar.rotulo({ ...params, emenda: { tipo: 'andorinha' } }), /, com rabo de andorinha/);
  assert.equal(E.folgaDaReceita(params), 0.2);
  assert.equal(E.receitaComFolga(params, 0.1).emenda.folga, 0.1);
  assert.equal(E.corteTemConector(params), true);
  assert.equal(E.corteTemConector({ ...params, emenda: { tipo: 'reta' } }), false);
  conferirFechada(a);
  const v = await idaEVolta(a);
  assert.deepEqual(v.objetos.map((o) => o.nome), a.objetos.map((o) => o.nome));
  conferirFechada(v);
  for (let i = 0; i < a.objetos.length; i++) assert.ok(Math.abs(volumeObjeto(a, a.objetos[i]) - volumeObjeto(v, v.objetos[i])) < 1e-3);
});

test('emenda com perfil no "Caber na A1" e no tamanho depois do corte: perfil em cada emenda, número gravado, partes fechadas', () => {
  const geo = cubinhos(() => true, [400 / 20, 2, 2], 20);
  const m = criarMalha({ ...geo, objetos: [{ nome: 'Barra', primeiroTriangulo: 0, numTriangulos: geo.indices.length / 3, extrusora: 1 }] });
  const plano = planejarDivisao(m, 0);
  const r = cortarComPlanos(m, {
    planos: plano.planos.map((p) => ({ origem: p.origem, normal: p.normal, ponto: p.ponto })),
    objetos: [0], posicao: 'deitada', emenda: { tipo: 'andorinha', altura: 'auto', folga: FOLGA },
    caber: { deitadas: false, jeitos: plano.partes.map((p) => ({ ponto: p.ponto, baixo: p.baixo })) },
    nome: 'teste',
  });
  assert.equal(r.perfis, plano.planos.length, r.avisos.join(' | '));
  const emendas = r.emendas[0].emendas;
  assert.equal(emendas.length, plano.planos.length);
  assert.ok(emendas.every((e) => e.gravado && e.biscoitos + e.pinos + e.imas === 0), JSON.stringify(emendas.map((e) => [e.a, e.b, e.gravado])));
  conferirFechada(m);
  // tamanho depois do corte (2.1c): o perfil "auto" é medido de novo no tamanho final
  const a = malhaDe(caixa(60, 24, 30, [-30, -12, 0]));
  const p = { planos: [{ origem: [0, 0, 15], normal: [0, 0, 1] }], posicao: 'no-lugar', emenda: { tipo: 'andorinha', altura: 'auto', folga: FOLGA } };
  const r1 = cortarComPlanos(a, p);
  const b = malhaDe(caixa(60, 24, 30, [-30, -12, 0]));
  const r2 = cortarComPlanos(b, { ...p, escala: { fator: 2, objetos: [0] } });
  assert.equal(r2.perfis, 1);
  assert.ok(r2.painel.perfis[0].w > r1.painel.perfis[0].w, 'dente maior na peça maior');
  conferirFechada(b);
});

test('rabo de andorinha numa esfera: a parte do encaixe deita pela face cortada (o teto do encaixe é ponte); só a do dente pede suporte', () => {
  const m = malhaDe(esferaFechada(20, 48, 32), 'Bola');
  const r = cortarComPlanos(m, { planos: [{ origem: [0, 0, 20.3], normal: [0, 0, 1] }], posicao: 'deitada', emenda: { tipo: 'andorinha', altura: 'auto', folga: FOLGA } });
  assert.equal(r.perfis, 1, r.avisos.join(' | '));
  conferirFechada(m);
  const aviso = r.avisos.find((a) => /pendurado/.test(a)) || '';
  assert.match(aviso, /"Bola · parte 1" o encaixe fica pendurado/, 'a do dente (parte 1) não tem jeito sem suporte');
  assert.doesNotMatch(aviso, /parte 2/, 'a do encaixe deita pela face cortada');
  // a parte 2 deitou pela face cortada: a face plana mais larga está na mesa
  const o = m.objetos[1];
  const p = m.posicoes, idx = m.indices;
  let naMesa = 0;
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
    if ([0, 1, 2].every((q) => Math.abs(p[idx[t * 3 + q] * 3 + 2]) < 1e-6)) naMesa++;
  }
  assert.ok(naMesa > 2, 'face cortada na mesa');
});

// ---------- 2.5c tala ----------

const TALA = { espessura: 2, folga: FOLGA };
const caixaDe = (m, o) => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let t = o.primeiroTriangulo * 3; t < (o.primeiroTriangulo + o.numTriangulos) * 3; t++) {
    const v = m.indices[t] * 3;
    for (let e = 0; e < 3; e++) { lo[e] = Math.min(lo[e], m.posicoes[v + e]); hi[e] = Math.max(hi[e], m.posicoes[v + e]); }
  }
  return { lo, hi, tam: [0, 1, 2].map((e) => hi[e] - lo[e]) };
};

test('tala: placa fina sem lugar para biscoito ganha tala rebaixada no lado de trás; volumes; peça solta deitada', () => {
  const m = malhaDe(caixa(80, 4, 40, [-40, -2, 0]), 'Placa');
  const r = cortarComPlanos(m, { planos: [{ origem: [0, 0, 20], normal: [0, 0, 1] }], posicao: 'no-lugar', biscoito: {}, tala: TALA });
  assert.equal(r.biscoitos, 0);
  assert.equal(r.talas, 1);
  assert.ok(r.avisos.some((a) => /Não coube nenhum biscoito.*A emenda fica com a tala/.test(a)), r.avisos.join(' | '));
  assert.deepEqual(m.objetos.map((o) => o.nome), ['Placa · parte 1', 'Placa · parte 2', 'Tala 30 × 30 × 2 mm']);
  const [t] = r.painel.talas;
  assert.ok(t.rebaixada);
  conferirFechada(m);
  // rebaixo: (30 + 2 folgas) × (15 + folga) × (2 + 0,1 de cola) em cada parte, no lado +Y
  const rebaixo = (30 + 2 * FOLGA) * (15 + FOLGA) * 2.1;
  for (const o of m.objetos.slice(0, 2)) {
    const v = volumeObjeto(m, o);
    assert.ok(Math.abs(v - (80 * 4 * 20 - rebaixo)) < 1e-3, `${o.nome}: ${v} = metade − rebaixo`);
    const c = caixaDe(m, o);
    assert.ok(Math.abs(c.lo[1] + 2) < 1e-9 && Math.abs(c.hi[1] - 2) < 1e-9, 'a frente (−Y) fica inteira');
  }
  // fundo do rebaixo a 2,1 mm da face de trás
  let fundo = 0;
  for (let i = 0; i < m.posicoes.length; i += 3) if (Math.abs(m.posicoes[i + 1] - (2 - 2.1)) < 1e-6) fundo++;
  assert.ok(fundo >= 8, 'fundo do rebaixo em y = −0,1');
  const tala = m.objetos[2];
  assert.ok(Math.abs(volumeObjeto(m, tala) - 30 * 30 * 2) < 1e-6);
  assert.deepEqual(caixaDe(m, tala).tam.map((x) => +x.toFixed(6)), [30, 30, 2], 'deitada (2 mm de altura)');
});

test('tala: por cima (sem rebaixo) quando a parede ficaria fina; nada quando não há lado reto; longe dos conectores', () => {
  let m = malhaDe(caixa(80, 2.5, 40, [-40, -1.25, 0]), 'Fina');
  let r = cortarComPlanos(m, { planos: [{ origem: [0, 0, 20], normal: [0, 0, 1] }], posicao: 'deitada', tala: TALA });
  assert.equal(r.talas, 1);
  assert.equal(r.painel.talas[0].rebaixada, false);
  assert.ok(r.avisos.some((a) => /"Fina" a tala fica por cima \(sem rebaixo\)/.test(a)), r.avisos.join(' | '));
  for (const o of m.objetos.slice(0, 2)) assert.ok(Math.abs(volumeObjeto(m, o) - 80 * 2.5 * 20) < 1e-6, 'sem rebaixo');
  conferirFechada(m);
  // cilindro fino: sem lado reto
  m = malhaDe(cilindro(6, 40));
  r = cortarComPlanos(m, { planos: [{ origem: [0, 0, 20.2], normal: [0, 0, 1] }], posicao: 'deitada', tala: TALA });
  assert.equal(r.talas, 0);
  assert.ok(r.avisos.some((a) => /não achei um lado reto e plano para a tala/.test(a)), r.avisos.join(' | '));
  conferirFechada(m);
  // bloco com biscoito: a tala não encosta no rasgo (o volume tirado a mais é só o rebaixo)
  const a = malhaDe(caixa(60, 24, 30, [-30, -12, 0])), b = malhaDe(caixa(60, 24, 30, [-30, -12, 0]));
  const p = { planos: [{ origem: [0, 0, 15], normal: [0, 0, 1] }], posicao: 'no-lugar', biscoito: {} };
  cortarComPlanos(a, p);
  r = cortarComPlanos(b, { ...p, tala: TALA });
  assert.equal(r.biscoitos, 1);
  assert.ok(r.painel.talas[0].rebaixada);
  conferirFechada(b);
  assert.equal(r.painel.talas[0].C, 24, 'cada parte tem 15 mm: a tala vai até 1,5 mm da ponta (12 de cada lado)');
  const rebaixo = (30 + 2 * FOLGA) * (12 + FOLGA) * 2.1;
  for (let i = 0; i < 2; i++) assert.ok(Math.abs(volumeObjeto(a, a.objetos[i]) - volumeObjeto(b, b.objetos[i]) - rebaixo) < 1e-3, `parte ${i + 1}: só o rebaixo a mais (${volumeObjeto(a, a.objetos[i])} − ${volumeObjeto(b, b.objetos[i])} = ${volumeObjeto(a, a.objetos[i]) - volumeObjeto(b, b.objetos[i])}, rebaixo ${rebaixo}) ${JSON.stringify(r.painel.talas)}`);
});

test('tala: a pintura continua (o rebaixo tira só a faixa da boca; o fundo fica na cor da peça)', () => {
  // atrás (+Y) pintado de azul acima de z = 22 (pintura fina)
  const corDe = (x, y, z) => (y > 1.9 && z > 22 + Math.sin(x / 3) ? 2 : 0);
  const m = pintada(caixa(80, 4, 40, [-40, -2, 0]), corDe, 4);
  const a0 = areasDoObjeto(m, m.objetos[0]);
  const r = cortarComPlanos(m, { planos: [{ origem: [0, 0, 20], normal: [0, 0, 1] }], posicao: 'no-lugar', tala: TALA });
  assert.ok(r.painel.talas[0].rebaixada);
  conferirFechada(m);
  const a1 = {};
  for (const o of m.objetos.slice(0, 2)) for (const [k, a] of Object.entries(areasDoObjeto(m, o))) a1[k] = (a1[k] || 0) + a;
  const boca = (30 + 2 * FOLGA) * (15 + FOLGA);
  assert.ok(a1[2] < a0[2] && a0[2] - a1[2] <= boca + 1e-6, `azul ${a1[2]} de ${a0[2]} (some no máximo a boca de cima, ${boca})`);
  assert.ok(a1[2] > a0[2] - boca - 1e-6 && a1[2] > 1, 'o resto do azul continua');
});

test('tala: receita refaz igual, rótulo, folga, "tem conector", tamanho depois do corte, 3MF ida e volta', async () => {
  const params = { planos: [{ origem: [0, 0, 20], normal: [0, 0, 1] }], objetos: null, posicao: 'deitada', biscoito: { folga: 0.2 }, pino: null, tala: { espessura: 2, folga: 0.2 }, nome: 'Z = 20 mm' };
  const nova = () => malhaDe(caixa(80, 4, 40, [-40, -2, 0]), 'Placa');
  const a = nova(), b = nova();
  const ra = operacao('cortar').aplicar(a, params);
  const { falhas } = aplicarReceitas(b, [{ tipo: 'cortar', params }]);
  assert.deepEqual(falhas, []);
  assert.equal(ra.info.talas, 1);
  assert.deepEqual([...a.indices], [...b.indices]);
  assert.deepEqual([...a.posicoes], [...b.posicoes]);
  assert.match(cortar.rotulo(params), /, com biscoito e tala, folga 0,20 mm/);
  assert.match(cortar.rotulo({ planos: params.planos, nome: 'x', tala: TALA }), /^Cortar x, com tala$/);
  assert.equal(E.folgaDaReceita({ tala: { folga: 0.25 } }), 0.25);
  assert.equal(E.receitaComFolga(params, 0.1).tala.folga, 0.1);
  assert.equal(E.corteTemConector({ planos: params.planos, tala: TALA }), true);
  conferirFechada(a);
  const v = await idaEVolta(a);
  assert.deepEqual(v.objetos.map((o) => o.nome), a.objetos.map((o) => o.nome));
  conferirFechada(v);
  // tamanho depois do corte: a tala é medida de novo (espessura igual)
  const c = nova();
  const rc = cortarComPlanos(c, { ...params, escala: { fator: 0.5, objetos: [0] } });
  assert.equal(rc.talas, 1);
  const tc = rc.painel.talas[0];
  assert.ok(tc.C === 16 && tc.T === 2 && !tc.rebaixada, `10 mm de cada lado: 8 mm de tala (1,5 de margem); 2 mm de espessura; parede de 2 mm, por cima: ${JSON.stringify(tc)}`);
  conferirFechada(c);
});
