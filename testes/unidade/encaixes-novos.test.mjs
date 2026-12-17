// Bloco 2.5 — mais tipos de encaixe.
// 2.5a ímã: furo do ímã nas duas faces (diâmetro + folga, altura + cola, chanfro), sem
// peça solta, tamanho menor quando o pedido não cabe, nada numa peça fina, à mão no
// painel, receita, rótulo, aviso dos polos, mapa de montagem e 3MF ida e volta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import earcut from 'earcut';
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
import { cilindro, cubinhos } from '../modelos-recorte.mjs';

await carregarTodas();
registrarBiblioteca('earcut', earcut);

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
