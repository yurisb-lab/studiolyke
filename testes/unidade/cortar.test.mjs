// Etapa 1.7 — corte básico: corte por plano (peças fechadas, volumes, pintura),
// tampa com furo, pinos (folga, parede, profundidade), vários planos, comandos
// ("Z = 40", "3 partes", "caber na A1"), prévia da seção, plano perto da cor,
// pôr de pé, receita, 3MF ida e volta, smile e arco.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import earcut from 'earcut';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { cortar, cortarComPlanos, medidasDoBiscoito, CHANFRO, COLA, FOLGA } from '../../js/oficina/ops/cortar.js';
import { baseDoPlano } from '../../js/oficina/nucleo/membrana.js';
import * as E from '../../js/oficina/nucleo/encaixes.js';
import { porDePe } from '../../js/oficina/ops/por-de-pe.js';
import { operacao, aplicarReceitas } from '../../js/oficina/operacoes.js';
import * as C from '../../js/oficina/nucleo/corte.js';
import { criarMalha } from '../../js/base/malha.js';
import { atualizarResumo, corSimples } from '../../js/base/pintura.js';
import { analisar } from '../../js/base/io/pintura-bambu.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { vizinhanca } from '../../js/oficina/nucleo/selecao.js';
import { IMPRESSORA } from '../../js/config.js';
import { cilindro, pintada, bonecoInclinado } from '../modelos-recorte.mjs';
import { carregarTodas } from '../../js/oficina/operacoes.js';

// o código das operações da Oficina vem só quando é usado (etapa 1.12d): aqui, todas
await carregarTodas();

registrarBiblioteca('earcut', earcut);
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SMILE = join(RAIZ, 'testes', 'modelos', 'boneco_smile_conectores.3mf');
const ARCO = join(RAIZ, 'testes', 'modelos', 'arco_rendilhado_A.3mf');

// ---------- modelos ----------

const malhaDe = (geo, nome = 'Peça', extrusora = 1) => criarMalha({ ...geo, objetos: [{ nome, primeiroTriangulo: 0, numTriangulos: geo.indices.length / 3, extrusora }] });

/** Caixa fechada (sx × sy × sz), com o canto em "canto". */
function caixa(sx, sy, sz, canto = [0, 0, 0]) {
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

/** Junta geometrias numa só (inverte = do avesso: vira uma cavidade). */
function juntar(...lista) {
  const pos = [], idx = [];
  for (const [g, inverte] of lista) {
    const base = pos.length / 3;
    pos.push(...g.posicoes);
    for (let i = 0; i < g.indices.length; i += 3) {
      const a = g.indices[i] + base, b = g.indices[i + 1] + base, c = g.indices[i + 2] + base;
      if (inverte) idx.push(a, c, b); else idx.push(a, b, c);
    }
  }
  return { posicoes: new Float64Array(pos), indices: new Uint32Array(idx) };
}

const boneco = (inc = 6) => malhaDe(bonecoInclinado(inc), 'Boneco');

// ---------- conferências ----------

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

const somaVolumes = (m, objetos = m.objetos) => objetos.reduce((s, o) => s + volumeObjeto(m, o), 0);

function caixaDoObjeto(m, o) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let t = o.primeiroTriangulo * 3; t < (o.primeiroTriangulo + o.numTriangulos) * 3; t++) {
    const v = m.indices[t] * 3;
    for (let e = 0; e < 3; e++) { lo[e] = Math.min(lo[e], m.posicoes[v + e]); hi[e] = Math.max(hi[e], m.posicoes[v + e]); }
  }
  return { min: lo, max: hi, tamanho: [0, 1, 2].map((e) => hi[e] - lo[e]) };
}

/** Área de cada filamento num objeto (pintura fina incluída). */
function areasDoObjeto(m, o) {
  const fil = o.partes[0].extrusora || o.extrusora;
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

function somarAreas(m, objetos) {
  const r = {};
  for (const o of objetos) for (const [k, a] of Object.entries(areasDoObjeto(m, o))) r[k] = (r[k] || 0) + a;
  return r;
}

/** Área dos triângulos com a normal "n" que estão no plano z = z0 (a face de apoio). */
function areaApoiada(m, o, z0) {
  const p = m.posicoes, idx = m.indices;
  let area = 0;
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    if ([a, b, c].some((v) => Math.abs(p[v + 2] - z0) > 1e-6)) continue;
    const nz = (p[b] - p[a]) * (p[c + 1] - p[a + 1]) - (p[b + 1] - p[a + 1]) * (p[c] - p[a]);
    if (nz < 0) area += -nz / 2;
  }
  return area;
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

// ---------- corte por plano ----------

test('cilindro cortado num anel de vértices e fora dele: peças fechadas, volumes somam, deitadas pela face cortada', () => {
  for (const z of [20, 20.37]) {
    const m = malhaDe(cilindro(6, 40));
    const v0 = volumeObjeto(m, m.objetos[0]);
    const r = cortarComPlanos(m, { planos: [{ origem: [0, 0, z], normal: [0, 0, 1] }], posicao: 'deitada' });
    assert.equal(m.objetos.length, 2);
    assert.equal(r.pecas.length, 2);
    assert.deepEqual(m.objetos.map((o) => o.nome), ['Peça · parte 1', 'Peça · parte 2']);
    conferirFechada(m);
    const v = m.objetos.map((o) => volumeObjeto(m, o));
    assert.ok(v.every((x) => x > 0));
    assert.ok(Math.abs(v[0] + v[1] - v0) < v0 * 1e-9, `z = ${z}: ${v[0]} + ${v[1]} = ${v0}`);
    assert.ok(Math.abs(v[0] - v0 * (z / 40)) < 1e-6 * v0, 'a parte de baixo tem o volume certo');
    // deitadas: apoiadas na mesa pela face cortada, uma ao lado da outra
    const cx = m.objetos.map((o) => caixaDoObjeto(m, o));
    for (const [i, o] of m.objetos.entries()) {
      assert.ok(Math.abs(cx[i].min[2]) < 1e-9, `${o.nome} na mesa`);
      assert.ok(Math.abs(areaApoiada(m, o, 0) - poligono(6, 48) * 2) < 1e-6 || Math.abs(areaApoiada(m, o, 0) - poligono(6, 48)) < 1e-6, `${o.nome}: apoiada na face cortada`);
    }
    assert.ok(cx[1].min[0] >= cx[0].max[0] + 5.9 || cx[0].min[0] >= cx[1].max[0] + 5.9, 'lado a lado, sem encostar');
    assert.deepEqual(m.placas[0].objetos, [0, 1]);
  }
});

test('plano inclinado e corte "no lugar": fechadas, volumes somam, nada sai do lugar', () => {
  const m = malhaDe(cilindro(6, 40));
  const v0 = volumeObjeto(m, m.objetos[0]);
  cortarComPlanos(m, { planos: [{ origem: [0, 0, 20], normal: [0.3, -0.2, 1] }], posicao: 'no-lugar' });
  conferirFechada(m);
  assert.ok(Math.abs(somaVolumes(m) - v0) < v0 * 1e-9);
  const n = C.normalizar([0.3, -0.2, 1]);
  const lado = (o) => {
    let mn = Infinity, mx = -Infinity;
    for (let t = o.primeiroTriangulo * 3; t < (o.primeiroTriangulo + o.numTriangulos) * 3; t++) {
      const v = m.indices[t] * 3;
      const d = m.posicoes[v] * n[0] + m.posicoes[v + 1] * n[1] + (m.posicoes[v + 2] - 20) * n[2];
      mn = Math.min(mn, d); mx = Math.max(mx, d);
    }
    return [mn, mx];
  };
  const [a, b] = m.objetos.map(lado);
  assert.ok(a[1] < 1e-9 && b[0] > -1e-9, 'cada parte fica do seu lado do plano');
});

test('pintura fina cortada: o corte segue o desenho e a área de cada cor não muda (só entra a tampa)', () => {
  const corDe = (x, y, z) => (z < 20 + 2 * Math.sin(Math.atan2(y, x) * 3) ? 2 : 0);
  const m = pintada(cilindro(6, 40, 32, 20), corDe, 4);
  assert.ok(m.pinturaCor.resumo.subdivididos > 0);
  const a0 = areasDoObjeto(m, m.objetos[0]);
  const plano = { origem: [0, 0, 20.4], normal: [0, 0, 1] };
  const s = C.secao(m, plano);
  cortarComPlanos(m, { planos: [plano], posicao: 'deitada' });
  conferirFechada(m);
  const a1 = somarAreas(m, m.objetos);
  assert.ok(Math.abs(a1[2] - a0[2]) < 1e-6 * a0[2], `azul ${a1[2]} = ${a0[2]}`);
  assert.ok(Math.abs(a1[1] - (a0[1] + 2 * s.area)) < 1e-6 * a0[1], `branco ${a1[1]} = ${a0[1]} + 2 tampas (${s.area})`);
  // as duas partes têm azul e branco (a linha da cor foi cortada no meio)
  for (const o of m.objetos) {
    const a = areasDoObjeto(m, o);
    assert.ok(a[1] > 1 && a[2] > 1, `${o.nome} tem as duas cores`);
  }
});

test('peça com um vazio por dentro: a tampa sai em anel (com furo) e as peças fecham', () => {
  const m = malhaDe(juntar([cilindro(8, 40, 48, 40)], [cilindro(4, 30, 32, 30, [0, 0]), true]));
  // vazio de z = 0 a 30 encostado no fundo? sobe 5 mm para ficar por dentro
  const p = m.posicoes;
  const nOuter = 48 * 41 + 2;
  for (let v = nOuter; v < p.length / 3; v++) p[v * 3 + 2] += 5;
  const v0 = volumeObjeto(m, m.objetos[0]);
  assert.ok(Math.abs(v0 - (Math.PI * 64 * 40 * 0.997 - Math.PI * 16 * 30 * 0.994)) < 25);
  const s = C.secao(m, { origem: [0, 0, 20.5], normal: [0, 0, 1] });
  assert.equal(s.contornos, 1);
  assert.ok(Math.abs(s.area - (poligono(8, 48) - poligono(4, 32))) < 1e-6, `seção em anel: ${s.area}`);
  cortarComPlanos(m, { planos: [{ origem: [0, 0, 20.5], normal: [0, 0, 1] }], posicao: 'no-lugar' });
  conferirFechada(m);
  assert.ok(Math.abs(somaVolumes(m) - v0) < v0 * 1e-9);
});

test('pino: furos com folga, chanfro e cola nas duas faces; dois pinos numa seção comprida; pinos soltos fechados', () => {
  const m = malhaDe(caixa(60, 14, 30, [-30, -7, 0]));
  const v0 = volumeObjeto(m, m.objetos[0]);
  const r = cortarComPlanos(m, { planos: [{ origem: [0, 0, 15], normal: [0, 0, 1] }], posicao: 'no-lugar', pino: { diametro: 5, comprimento: 12, quantos: 'auto' } });
  assert.equal(r.pinos, 2, 'seção comprida: dois pinos');
  assert.equal(m.objetos.length, 4);
  conferirFechada(m);
  const [baixo, cima, p1, p2] = m.objetos;
  assert.match(p1.nome, /Pino Ø5 × 12 mm/);
  // cada pino: 12 mm deitado em X, Ø5 com o lado achatado na mesa
  for (const p of [p1, p2]) {
    const cx = caixaDoObjeto(m, p);
    assert.ok(Math.abs(cx.tamanho[0] - 12) < 1e-9 && Math.abs(cx.tamanho[1] - 5) < 1e-9, `pino ${cx.tamanho}`);
    assert.ok(cx.tamanho[2] < 5 && cx.tamanho[2] > 4.4, 'achatado embaixo');
    assert.ok(Math.abs(cx.min[2]) < 1e-9, 'na mesa');
    assert.ok(cx.min[0] > 30, 'ao lado da peça');
  }
  // furo: raio = 2,5 + folga, profundidade = metade do pino + cola, chanfro na entrada
  const rh = 2.5 + FOLGA, h = 6 + COLA;
  const furo = Math.PI * rh * rh * (h - CHANFRO) + (Math.PI * CHANFRO / 3) * (rh * rh + rh * (rh + CHANFRO) + (rh + CHANFRO) ** 2);
  const S = Math.max(24, Math.min(64, Math.round((2 * Math.PI * rh) / 0.5)));
  const fator = poligono(1, S) / Math.PI; // o furo é um polígono de S lados
  for (const o of [baixo, cima]) {
    const v = volumeObjeto(m, o);
    assert.ok(Math.abs(v - (v0 / 2 - 2 * furo * fator)) < 0.05, `${o.nome}: ${v} = metade − 2 furos (${v0 / 2 - 2 * furo * fator})`);
  }
  // os anéis do furo: fim do chanfro a rh do eixo, fundo a h da face
  const p = m.posicoes;
  const anel = [[], []];
  let fundo = 0;
  for (let t = baixo.primeiroTriangulo * 3; t < (baixo.primeiroTriangulo + baixo.numTriangulos) * 3; t++) {
    const v = m.indices[t] * 3, x = p[v], y = p[v + 1], z = p[v + 2];
    if (Math.abs(z - (15 - CHANFRO)) < 1e-9) anel[x < 0 ? 0 : 1].push([x, y]);
    if (Math.abs(z - (15 - h)) < 1e-9) fundo++;
  }
  assert.ok(fundo > 0, 'fundo na profundidade certa (metade do pino + cola)');
  for (const pts of anel) {
    assert.ok(pts.length > 0, 'fim do chanfro na profundidade certa');
    const cx = pts.reduce((a, q) => a + q[0], 0) / pts.length, cy = pts.reduce((a, q) => a + q[1], 0) / pts.length;
    for (const [x, y] of pts) assert.ok(Math.abs(Math.hypot(x - cx, y - cy) - rh) < 1e-6, `raio do furo = 2,5 + folga (${Math.hypot(x - cx, y - cy)})`);
    assert.ok(7 - Math.abs(cy) - rh >= 1.2 - 1e-6, 'parede de 1,2 mm até a borda');
  }
});

test('pino que não cabe (peça fina): corta sem pino e avisa', () => {
  const m = malhaDe(cilindro(3, 40));
  const r = cortarComPlanos(m, { planos: [{ origem: [0, 0, 20.2], normal: [0, 0, 1] }], posicao: 'deitada', pino: { diametro: 5, comprimento: 12 } });
  assert.equal(r.pinos, 0);
  assert.ok(r.avisos.some((a) => /Não coube nenhum pino/.test(a)));
  assert.equal(m.objetos.length, 2);
  conferirFechada(m);
});

test('pino menor quando o pedido não cabe: tenta Ø4, Ø3 e avisa', () => {
  const m = malhaDe(cilindro(3.6, 40));
  const r = cortarComPlanos(m, { planos: [{ origem: [0, 0, 20.2], normal: [0, 0, 1] }], posicao: 'no-lugar', pino: { diametro: 5, comprimento: 12 } });
  assert.equal(r.pinos, 1);
  assert.ok(r.avisos.some((a) => /não cabia: ficou Ø4 × 12 mm/.test(a)), r.avisos.join(' | '));
  conferirFechada(m);
});

// ---------- biscoito em arco (etapa 2.1a) ----------

/** Área de um segmento de círculo (raio R, altura h). */
const segmentoCirculo = (R, h) => R * R * Math.acos((R - h) / R) - (R - h) * Math.sqrt(Math.max(0, 2 * R * h - h * h));

/** Distância do ponto (x, y) à linha (lista de pontos [x, y]). */
function distanciaALinha(pts, x, y) {
  let menor = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const ex = bx - ax, ey = by - ay, ll = ex * ex + ey * ey;
    const t = ll > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / ll)) : 0;
    menor = Math.min(menor, Math.hypot(x - ax - ex * t, y - ay - ey * t));
  }
  return menor;
}

test('biscoito: rasgo em arco com folga, chanfro e cola nas duas faces, na direção comprida; biscoito solto deitado; tudo fechado', () => {
  const m = malhaDe(caixa(60, 14, 40, [-30, -7, 0]));
  const v0 = volumeObjeto(m, m.objetos[0]);
  const r = cortarComPlanos(m, { planos: [{ origem: [0, 0, 20], normal: [0, 0, 1] }], posicao: 'no-lugar', biscoito: { comprimento: 'auto' } });
  assert.equal(r.biscoitos, 1);
  assert.equal(r.pinos, 0);
  assert.deepEqual(r.avisos, []);
  assert.equal(m.objetos.length, 3);
  conferirFechada(m);
  const [baixo, cima, bisc] = m.objetos;
  assert.equal(bisc.nome, 'Biscoito 40 × 3 mm');
  const md = medidasDoBiscoito(40, 3, FOLGA);
  assert.equal(md.H, 10);
  // o biscoito: lente de 40 mm × 2H, 3 mm de espessura, deitado na mesa, ao lado da peça
  const cb = caixaDoObjeto(m, bisc);
  assert.ok(Math.abs(cb.tamanho[0] - 40) < 1e-9 && Math.abs(cb.tamanho[1] - 2 * md.H) < 1e-9 && Math.abs(cb.tamanho[2] - 3) < 1e-9, `biscoito ${cb.tamanho}`);
  assert.ok(Math.abs(cb.min[2]) < 1e-9 && cb.min[0] > 30, 'na mesa, ao lado');
  const lente = 2 * segmentoCirculo(md.Rb, md.H);
  const vb = volumeObjeto(m, bisc);
  assert.ok(vb < lente * 3 && vb > lente * 3 * 0.93, `volume do biscoito ${vb} (lente ${lente * 3})`);
  // o rasgo em cada lado
  const p = m.posicoes;
  for (const [o, s] of [[baixo, -1], [cima, 1]]) {
    const pts = [];
    for (let t = o.primeiroTriangulo * 3; t < (o.primeiroTriangulo + o.numTriangulos) * 3; t++) {
      const v = m.indices[t] * 3, d = (20 - p[v + 2]) * -s; // profundidade para dentro da peça
      if (d > 1e-9 && Math.abs(p[v + 2]) > 1e-9 && Math.abs(p[v + 2] - 40) > 1e-9) pts.push([p[v], p[v + 1], d]);
    }
    assert.ok(pts.length > 20, 'vértices do rasgo');
    const cy = r.conectores[0];
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
    const meioY = (Math.max(...ys) + Math.min(...ys)) / 2, meioX = (Math.max(...xs) + Math.min(...xs)) / 2;
    // comprido em X (a direção comprida da face), estreito em Y (espessura + folga)
    for (const q of pts) assert.ok(Math.abs(q[0] - meioX) < md.meia(0) + 1e-6, 'comprimento do rasgo');
    for (const q of pts) {
      if (q[2] >= CHANFRO - 1e-9) assert.ok(Math.abs(Math.abs(q[1] - meioY) - (1.5 + FOLGA)) < 1e-6, `largura do rasgo = espessura + 2 folgas (${q[1] - meioY})`);
    }
    // fundo: metade da lente + folga + cola (o arco é um tiquinho maior que o círculo)
    const fundo = Math.max(...pts.map((q) => q[2]));
    assert.ok(fundo >= md.H + FOLGA + COLA - 1e-9 && fundo < md.H + FOLGA + COLA + 0.05, `fundo ${fundo}`);
    // parede: 1,2 mm até as bordas e até a outra face
    assert.ok(7 - Math.abs(meioY) - md.b0 >= 1.2 - 1e-9 && 30 - Math.abs(meioX) - md.a0 >= 1.2, 'parede em volta');
    assert.ok(20 - fundo >= 1.2, 'parede no fundo');
    // folga: a lente encaixada fica a pelo menos "folga" do arco do rasgo; no meio sobra a cola
    const perfil = pts.filter((q) => q[1] - meioY > 0 && q[2] >= CHANFRO - 1e-9).map((q) => [q[0] - meioX, q[2]]).sort((a, b) => a[0] - b[0]);
    let menor = Infinity;
    for (let k = -50; k <= 50; k++) {
      const th = (k / 50) * Math.asin(20 / md.Rb);
      const a = md.Rb * Math.sin(th), d = md.H - md.Rb + md.Rb * Math.cos(th);
      if (d < CHANFRO) continue;
      menor = Math.min(menor, distanciaALinha(perfil, a, d));
    }
    assert.ok(menor >= FOLGA - 1e-6 && menor < FOLGA + 0.02, `folga mínima em volta do biscoito: ${menor}`);
    // pelas pontas a folga é a mesma (o biscoito não joga); no meio sobra a cola
    const ponta = md.Rb * Math.sin(Math.acos((md.Rb - md.H + CHANFRO) / md.Rb));
    assert.ok(distanciaALinha(perfil, ponta, CHANFRO) < FOLGA + 0.02, 'folga na ponta');
    assert.ok(Math.abs(distanciaALinha(perfil, 0, md.H) - (FOLGA + COLA)) < 0.02, 'cola no meio');
    assert.ok(Math.abs(cy.ang) > 0, 'ângulo guardado');
  }
  // volume: cada metade perde o rasgo (meia-lente com folga e cola, × largura, + chanfro)
  const rasgo = segmentoCirculo(md.Rp, md.Rp + md.zc) * 2 * md.b + (4 / 3) * COLA * (md.C / 4) * 2 * md.b;
  for (const o of [baixo, cima]) {
    const perdeu = v0 / 2 - volumeObjeto(m, o);
    assert.ok(perdeu > rasgo * 0.98 && perdeu < rasgo * 1.1, `${o.nome}: rasgo de ${perdeu} mm³ (≈ ${rasgo})`);
  }
});

test('biscoito: dois numa face comprida; menor quando não cabe; pino quando nem o menor cabe; nada numa peça fina', () => {
  let m = malhaDe(caixa(160, 20, 40, [-80, -10, 0]));
  let r = cortarComPlanos(m, { planos: [{ origem: [0, 0, 20], normal: [0, 0, 1] }], posicao: 'deitada', biscoito: {} });
  assert.equal(r.biscoitos, 2);
  conferirFechada(m);
  assert.ok(Math.abs(Math.sin(r.conectores[0].ang - r.conectores[1].ang)) < 1e-9, 'na mesma direção');
  // um só, quando pedido
  m = malhaDe(caixa(160, 20, 40, [-80, -10, 0]));
  r = cortarComPlanos(m, { planos: [{ origem: [0, 0, 20], normal: [0, 0, 1] }], posicao: 'deitada', biscoito: { quantos: 1 } });
  assert.equal(r.biscoitos, 1);
  // comprimento pedido
  m = malhaDe(caixa(160, 20, 40, [-80, -10, 0]));
  r = cortarComPlanos(m, { planos: [{ origem: [0, 0, 20], normal: [0, 0, 1] }], posicao: 'deitada', biscoito: { comprimento: 25, quantos: 1 } });
  assert.equal(m.objetos[2].nome, 'Biscoito 25 × 3 mm');
  // seção de Ø24: o biscoito fica menor e avisa
  m = malhaDe(cilindro(12, 40));
  r = cortarComPlanos(m, { planos: [{ origem: [0, 0, 20.2], normal: [0, 0, 1] }], posicao: 'deitada', biscoito: {} });
  assert.equal(r.biscoitos, 1);
  assert.ok(r.avisos.some((a) => /o biscoito ficou menor: 1\d mm/.test(a)), r.avisos.join(' | '));
  conferirFechada(m);
  // Ø12: não cabe biscoito, vai pino
  m = malhaDe(cilindro(6, 40));
  r = cortarComPlanos(m, { planos: [{ origem: [0, 0, 20.2], normal: [0, 0, 1] }], posicao: 'deitada', biscoito: {} });
  assert.equal(r.biscoitos, 0);
  assert.equal(r.pinos, 1);
  assert.ok(r.avisos.some((a) => /biscoito não coube: usei pino/.test(a)));
  assert.match(m.objetos[2].nome, /Pino Ø5/);
  conferirFechada(m);
  // Ø6: nada cabe
  m = malhaDe(cilindro(3, 40));
  r = cortarComPlanos(m, { planos: [{ origem: [0, 0, 20.2], normal: [0, 0, 1] }], posicao: 'deitada', biscoito: {} });
  assert.equal(r.conectores.length, 0);
  assert.ok(r.avisos.some((a) => /Não coube nenhum biscoito nem pino/.test(a)));
  assert.equal(m.objetos.length, 2);
  conferirFechada(m);
});

test('biscoito: plano inclinado e peça com furo no meio (o rasgo desvia do furo, com parede)', () => {
  let m = malhaDe(caixa(80, 30, 40, [-40, -15, 0]));
  const v0 = volumeObjeto(m, m.objetos[0]);
  let r = cortarComPlanos(m, { planos: [{ origem: [0, 0, 20], normal: [0.25, -0.2, 1] }], posicao: 'deitada', biscoito: {} });
  assert.ok(r.biscoitos >= 1);
  conferirFechada(m);
  const pecas = m.objetos.filter((o) => !/Biscoito/.test(o.nome));
  const soma = somaVolumes(m, pecas);
  assert.ok(soma < v0 && soma > v0 - 2 * r.biscoitos * 1500, `volume ${soma} de ${v0}`);
  // tubo quadrado: furo de 20 × 20 no meio de 60 × 60 — o biscoito vai numa das paredes
  m = malhaDe(juntar([caixa(60, 60, 40, [-30, -30, 0])], [caixa(20, 20, 40, [-10, -10, 0]), true]));
  r = cortarComPlanos(m, { planos: [{ origem: [0, 0, 20], normal: [0, 0, 1] }], posicao: 'no-lugar', biscoito: {} });
  assert.ok(r.biscoitos >= 1, r.avisos.join(' | '));
  conferirFechada(m);
  const b = medidasDoBiscoito(r.conectores[0].C, 3, FOLGA);
  const { u, v } = baseDoPlano([0, 0, 1]);
  for (const c of r.conectores) {
    // a boca do rasgo inteira fica a 1,2 mm do furo e da borda
    const ex = Math.cos(c.ang), ey = Math.sin(c.ang);
    for (const [sa, sw] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const X = c.x + sa * b.a0 * ex - sw * b.b0 * ey, Y = c.y + sa * b.a0 * ey + sw * b.b0 * ex;
      const x = u[0] * X + v[0] * Y, y = u[1] * X + v[1] * Y;
      const dentroDoFuro = Math.max(Math.abs(x), Math.abs(y)) - 10;
      assert.ok(dentroDoFuro >= 1.2 - 0.05 || 30 - Math.max(Math.abs(x), Math.abs(y)) < 0, `canto ${x},${y} longe do furo`);
      assert.ok(30 - Math.max(Math.abs(x), Math.abs(y)) >= 1.2 - 0.05, `canto ${x},${y} longe da borda`);
    }
  }
});

test('biscoito: receita refaz igual, rótulo, deitado e 3MF ida e volta', async () => {
  const params = { planos: [{ origem: [0, 0, 20.4], normal: [0, 0, 1] }], objetos: null, posicao: 'deitada', biscoito: { comprimento: 'auto', espessura: 3, quantos: 'auto', folga: FOLGA }, pino: null, nome: 'Z = 20,4 mm' };
  const corDe = (x, y, z) => (z < 20 + 2 * Math.sin(Math.atan2(y, x) * 3) ? 2 : 0);
  const a = pintada(cilindro(16, 40, 48, 20), corDe, 4), b = pintada(cilindro(16, 40, 48, 20), corDe, 4);
  const ra = operacao('cortar').aplicar(a, params);
  const { falhas } = aplicarReceitas(b, [{ tipo: 'cortar', params }]);
  assert.deepEqual(falhas, []);
  assert.equal(ra.info.biscoitos, 1);
  assert.deepEqual([...a.indices], [...b.indices]);
  assert.deepEqual([...a.posicoes], [...b.posicoes]);
  assert.match(cortar.rotulo(params), /, com biscoito/);
  assert.match(cortar.rotulo({ ...params, biscoito: null, pino: { diametro: 5 } }), /, com pino/);
  // partes deitadas pela face cortada: o rasgo fica para cima, o biscoito deitado
  const bisc = a.objetos.find((o) => /Biscoito/.test(o.nome));
  const cb = caixaDoObjeto(a, bisc);
  assert.ok(Math.abs(cb.tamanho[2] - 3) < 1e-9 && Math.abs(cb.min[2]) < 1e-9);
  conferirFechada(a);
  const v = await idaEVolta(a);
  assert.deepEqual(v.objetos.map((o) => o.nome), a.objetos.map((o) => o.nome));
  conferirFechada(v);
  for (let i = 0; i < a.objetos.length; i++) {
    assert.ok(Math.abs(volumeObjeto(a, a.objetos[i]) - volumeObjeto(v, v.objetos[i])) < 1e-3);
    const x = areasDoObjeto(a, a.objetos[i]), y = areasDoObjeto(v, v.objetos[i]);
    for (const k of Object.keys(x)) assert.ok(Math.abs(x[k] - y[k]) < 1e-3 * x[k] + 1e-6, `objeto ${i}, cor ${k}`);
  }
});

// ---------- painel de conectores (etapa 2.1b): conectores postos à mão ----------

test('conectores à mão: a receita leva a lista; cada um vai onde está, girado, trocado, tirado ou acrescentado', () => {
  const plano = { origem: [0, 0, 20], normal: [0, 0, 1] };
  let m = malhaDe(caixa(160, 20, 40, [-80, -10, 0]));
  let r = cortarComPlanos(m, { planos: [plano], posicao: 'no-lugar', biscoito: {} });
  assert.equal(r.painel.manual, false);
  assert.equal(r.painel.conectores.length, 2);
  assert.deepEqual(r.painel.conectores.map((c) => c.n), [1, 2]);
  assert.ok(r.painel.conectores.every((c) => c.cabe && c.tipo === 'biscoito' && c.C === 40 && c.plano === 0));
  // a seção para desenhar: um retângulo de 160 × 20
  const reg = r.painel.planos[0].regioes;
  assert.equal(reg.length, 1);
  const xs = reg[0].fora.xy.filter((_, i) => i % 2 === 0), ys = reg[0].fora.xy.filter((_, i) => i % 2 === 1);
  const larg = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)].sort((a, b) => a - b);
  assert.ok(Math.abs(larg[0] - 20) < 1e-6 && Math.abs(larg[1] - 160) < 1e-6, `seção ${larg}`);
  // muda: o 1 vai 10 mm para o lado e fica com 30 mm; o 2 vira pino; entra um biscoito girado no meio
  const { u, v } = baseDoPlano([0, 0, 1]);
  const noPlano = (x, y) => [u[0] * x + u[1] * y, v[0] * x + v[1] * y];
  const [a, b] = r.painel.conectores;
  const [mx, my] = noPlano(0, 0);
  const lista = [
    { ...a, x: a.x + 3, C: 30 },
    { plano: 0, tipo: 'pino', x: b.x, y: b.y, D: 6, L: 14 },
    { plano: 0, tipo: 'biscoito', x: mx, y: my, ang: a.ang + Math.PI / 2, C: 12, t: 3 },
  ].map(({ n, cabe, motivo, parte, ...c }) => c);
  m = malhaDe(caixa(160, 20, 40, [-80, -10, 0]));
  r = cortarComPlanos(m, { planos: [plano], posicao: 'no-lugar', biscoito: {}, conectores: lista });
  assert.equal(r.painel.manual, true);
  assert.deepEqual(r.painel.conectores.map((c) => [c.n, c.tipo, c.cabe]), [[1, 'biscoito', true], [2, 'pino', true], [3, 'biscoito', true]]);
  assert.deepEqual(r.avisos, []);
  assert.deepEqual(m.objetos.map((o) => o.nome).slice(2), ['Biscoito 30 × 3 mm', 'Pino Ø6 × 14 mm', 'Biscoito 12 × 3 mm']);
  conferirFechada(m);
  // cada um ficou exatamente onde a lista diz
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(r.painel.conectores[i].x - lista[i].x) < 0.006 && Math.abs(r.painel.conectores[i].y - lista[i].y) < 0.006);
  }
  // o rasgo do biscoito girado: estreito em X, comprido em Y (perto do centro)
  const p = m.posicoes, baixo = m.objetos[0];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let t = baixo.primeiroTriangulo * 3; t < (baixo.primeiroTriangulo + baixo.numTriangulos) * 3; t++) {
    const k = m.indices[t] * 3;
    if (p[k + 2] > 20 + 1e-6 || p[k + 2] < 1e-6 || Math.abs(p[k]) > 5 || Math.abs(p[k + 1]) > 9.9) continue;
    x0 = Math.min(x0, p[k]); x1 = Math.max(x1, p[k]); y0 = Math.min(y0, p[k + 1]); y1 = Math.max(y1, p[k + 1]);
  }
  const md = medidasDoBiscoito(12, 3, FOLGA);
  assert.ok(Math.abs(x1 - x0 - 2 * md.b0) < 2e-3 && Math.abs(y1 - y0 - 2 * md.a0) < 2e-3, `rasgo girado ${x1 - x0} × ${y1 - y0}`);
  // lista vazia: nenhum conector (e sem aviso)
  m = malhaDe(caixa(160, 20, 40, [-80, -10, 0]));
  r = cortarComPlanos(m, { planos: [plano], posicao: 'deitada', biscoito: {}, conectores: [] });
  assert.equal(m.objetos.length, 2);
  assert.deepEqual(r.avisos, []);
  conferirFechada(m);
});

test('conectores à mão que não cabem ficam de fora, com o motivo: fora, parede, raso, encostado', () => {
  const plano = { origem: [0, 0, 5], normal: [0, 0, 1] };
  const { u, v } = baseDoPlano([0, 0, 1]);
  const noPlano = (x, y) => [u[0] * x + u[1] * y, v[0] * x + v[1] * y];
  const [cx, cy] = noPlano(0, 0), [bx, by] = noPlano(28.5, 0), [fx, fy] = noPlano(200, 0), [ox, oy] = noPlano(4, 0);
  const lista = [
    { plano: 0, tipo: 'pino', x: cx, y: cy, D: 3, L: 6 }, // cabe (peça de 10 mm)
    { plano: 0, tipo: 'pino', x: fx, y: fy, D: 5, L: 12 }, // fora da peça
    { plano: 0, tipo: 'pino', x: bx, y: by, D: 3, L: 6 }, // a 1,5 mm da borda: parede fina
    { plano: 0, tipo: 'biscoito', x: noPlano(0, 15)[0], y: noPlano(0, 15)[1], ang: Math.PI / 2, C: 40, t: 3 }, // 10 mm de fundo em 5 mm de peça
    { plano: 0, tipo: 'pino', x: ox, y: oy, D: 3, L: 6 }, // a 4 mm do primeiro: encosta
  ];
  const m = malhaDe(caixa(60, 60, 10, [-30, -30, 0]));
  const r = cortarComPlanos(m, { planos: [plano], posicao: 'no-lugar', conectores: lista });
  assert.deepEqual(r.painel.conectores.map((c) => c.motivo), [null, 'fora', 'parede', 'raso', 'encosta']);
  assert.equal(r.pinos, 1);
  assert.ok(r.avisos.some((a) => /Os conectores 2, 3, 4, 5 não couberam/.test(a)), r.avisos.join(' | '));
  assert.equal(m.objetos.length, 3);
  conferirFechada(m);
  // as mesmas contas sem a malha (a tela usa enquanto arrasta)
  const regs = r.painel.planos[0].regioes;
  assert.equal(E.problemaNoPlano(regs.slice(0, 1), E.normalizarConector(lista[0])), null);
  assert.equal(E.problemaNoPlano(regs.slice(0, 1), E.normalizarConector(lista[1])), 'fora');
  assert.equal(E.problemaNoPlano(regs.slice(0, 1), E.normalizarConector(lista[2])), 'parede');
  assert.ok(E.encostam(E.normalizarConector(lista[0]), E.normalizarConector(lista[4])));
  assert.ok(!E.encostam(E.normalizarConector(lista[0]), E.normalizarConector({ ...lista[4], x: noPlano(9, 0)[0], y: noPlano(9, 0)[1] })));
});

test('conectores à mão: receita refaz igual (com dois planos) e o rótulo diz "conectores à mão"', () => {
  const geo = () => malhaDe(caixa(60, 30, 90, [-30, -15, 0]));
  const auto = cortarComPlanos(geo(), { planos: [{ origem: [0, 0, 30], normal: [0, 0, 1] }, { origem: [0, 0, 60], normal: [0, 0, 1] }], posicao: 'deitada', biscoito: {} });
  assert.deepEqual(auto.painel.conectores.map((c) => c.plano), [0, 1]);
  assert.equal(auto.painel.planos.length, 2);
  const params = { planos: [{ origem: [0, 0, 30], normal: [0, 0, 1] }, { origem: [0, 0, 60], normal: [0, 0, 1] }], objetos: null, posicao: 'deitada', biscoito: { comprimento: 'auto' }, pino: null, nome: '3 partes', conectores: auto.painel.conectores.map(E.paraReceita) };
  const a = geo(), b = geo();
  operacao('cortar').aplicar(a, params);
  const { falhas } = aplicarReceitas(b, [{ tipo: 'cortar', params }]);
  assert.deepEqual(falhas, []);
  assert.deepEqual([...a.indices], [...b.indices]);
  assert.deepEqual([...a.posicoes], [...b.posicoes]);
  assert.equal(a.objetos.length, 5);
  conferirFechada(a);
  assert.match(cortar.rotulo(params), /, 2 conectores à mão/);
  assert.match(cortar.rotulo({ ...params, conectores: [] }), /, sem conectores/);
});

test('vários planos ("3 partes") pela receita: três peças fechadas, e a receita refaz igual', () => {
  const geo = cilindro(6, 40);
  const caixaC = C.caixaDeObjetos(malhaDe(geo), null);
  const cmd = C.interpretarComando('3 partes em z', caixaC);
  assert.equal(cmd.planos.length, 2);
  const params = { planos: cmd.planos, objetos: null, posicao: 'deitada', pino: null, nome: cmd.texto };
  const a = malhaDe(cilindro(6, 40)), b = malhaDe(cilindro(6, 40));
  const v0 = volumeObjeto(a, a.objetos[0]);
  const ra = operacao('cortar').aplicar(a, params);
  const { falhas } = aplicarReceitas(b, [{ tipo: 'cortar', params }]);
  assert.deepEqual(falhas, []);
  assert.equal(a.objetos.length, 3);
  assert.equal(ra.info.pecas.length, 3);
  conferirFechada(a);
  assert.ok(Math.abs(somaVolumes(a) - v0) < v0 * 1e-9);
  for (const o of a.objetos) assert.ok(Math.abs(volumeObjeto(a, o) - v0 / 3) < v0 * 1e-6, `${o.nome}: um terço`);
  assert.deepEqual([...a.indices], [...b.indices]);
  assert.deepEqual([...a.posicoes], [...b.posicoes]);
  assert.match(cortar.rotulo(params), /Cortar 3 partes iguais em Z/);
});

test('"caber na A1": peça de 600 mm vira partes que cabem na mesa (256 × 256 mm)', () => {
  const m = malhaDe(caixa(600, 40, 30));
  const cmd = C.interpretarComando('caber na A1', C.caixaDeObjetos(m, null));
  assert.equal(cmd.planos.length, 2, cmd.texto);
  assert.match(cmd.texto, /3 × 1 × 1/);
  const v0 = volumeObjeto(m, m.objetos[0]);
  cortarComPlanos(m, { planos: cmd.planos, posicao: 'deitada' });
  assert.equal(m.objetos.length, 3);
  conferirFechada(m);
  assert.ok(Math.abs(somaVolumes(m) - v0) < v0 * 1e-9);
  for (const o of m.objetos) {
    const t = caixaDoObjeto(m, o).tamanho;
    assert.ok(t[0] <= IMPRESSORA.mesaX && t[1] <= IMPRESSORA.mesaY && t[2] <= IMPRESSORA.alturaMax, `${o.nome} cabe (${t.map((x) => x.toFixed(1))})`);
  }
  // já cabe: não corta
  assert.match(C.interpretarComando('caber na A1', C.caixaDeObjetos(malhaDe(caixa(100, 40, 30)), null)).erro, /já cabe/);
});

test('comandos em português', () => {
  const cx = { min: [0, 0, 0], max: [80, 40, 60], tamanho: [80, 40, 60], centro: [40, 20, 30] };
  const z = C.interpretarComando('Z = 40', cx);
  assert.deepEqual(z.planos, [{ origem: [40, 20, 40], normal: [0, 0, 1] }]);
  assert.equal(C.interpretarComando('z 12,5 mm', cx).planos[0].origem[2], 12.5);
  assert.equal(C.interpretarComando('altura 10', cx).planos[0].origem[2], 10);
  assert.equal(C.interpretarComando('x=20', cx).planos[0].origem[0], 20);
  assert.equal(C.interpretarComando('4 partes', cx).planos.length, 3);
  assert.deepEqual(C.interpretarComando('4 partes', cx).planos[0].normal, [1, 0, 0], 'no eixo maior');
  assert.deepEqual(C.interpretarComando('2 partes iguais no y', cx).planos[0].normal, [0, 1, 0]);
  assert.deepEqual(C.interpretarComando('metade', cx).planos[0].origem, [40, 20, 30]);
  assert.deepEqual(C.interpretarComando('frente e trás', cx).planos[0].normal, [0, 1, 0]);
  assert.deepEqual(C.interpretarComando('Esquerda e direita', cx).planos[0].normal, [1, 0, 0]);
  assert.deepEqual(C.interpretarComando('cima e baixo', cx).planos[0].normal, [0, 0, 1]);
  assert.match(C.interpretarComando('z = 90', cx).erro, /fora da peça/);
  assert.match(C.interpretarComando('faz um corte bonito', cx).erro, /Não entendi/);
  assert.match(C.interpretarComando('', cx).erro, /Escreva/);
});

test('prévia da seção: área, contornos, lascas, ilhas e "não atravessa"', () => {
  const m = malhaDe(cilindro(6, 40));
  const s = C.secao(m, { origem: [0, 0, 20.5], normal: [0, 0, 1] });
  assert.equal(s.contornos, 1);
  assert.equal(s.ilhas, 0);
  assert.equal(s.abertos, 0);
  assert.ok(Math.abs(s.area - poligono(6, 48)) < 1e-6);
  assert.equal(s.segmentos.length, 96 * 6, 'dois triângulos por faixa da parede');
  assert.ok(Math.abs(s.acima - 19.5) < 1e-9 && Math.abs(s.abaixo - 20.5) < 1e-9);
  assert.deepEqual(C.avisosDaSecao(s), []);
  const fina = C.secao(m, { origem: [0, 0, 39.3], normal: [0, 0, 1] });
  assert.match(C.avisosDaSecao(fina).join(' '), /parte de cima vai sair muito fina \(0,7 mm\)/);
  const fora = C.secao(m, { origem: [0, 0, 50], normal: [0, 0, 1] });
  assert.deepEqual(fora.cruzados, []);
  assert.match(C.avisosDaSecao(fora)[0], /não atravessa/);
  // duas pernas finas cortadas na ponta: pedacinhos soltos
  const dedos = malhaDe(juntar([cilindro(0.5, 10, 16, 10, [0, 0])], [cilindro(0.5, 10, 16, 10, [5, 0])], [cilindro(6, 5, 32, 5, [20, 0])]));
  const sd = C.secao(dedos, { origem: [0, 0, 2.5], normal: [0, 0, 1] });
  assert.equal(sd.contornos, 3);
  assert.equal(sd.ilhas, 2);
  assert.match(C.avisosDaSecao(sd).join(' '), /2 pedacinhos pequenos/);
  assert.throws(() => cortarComPlanos(malhaDe(cilindro(6, 40)), { planos: [{ origem: [0, 0, 50], normal: [0, 0, 1] }] }), /não atravessa/);
});

test('plano perto da linha da cor: acompanha a borda da seleção', () => {
  const m = malhaDe(cilindro(6, 40, 48, 40));
  const n = m.indices.length / 3;
  const sel = new Uint8Array(n);
  for (let t = 0; t < n; t++) {
    let z = 0;
    for (let q = 0; q < 3; q++) z += m.posicoes[m.indices[t * 3 + q] * 3 + 2];
    if (z / 3 > 20) sel[t] = 255;
  }
  const pl = C.planoDaSelecao(m, vizinhanca(m), sel);
  assert.ok(Math.abs(Math.abs(pl.normal[2]) - 1) < 1e-9, `normal ${pl.normal}`);
  assert.ok(Math.abs(pl.origem[2] - 20) < 1e-9 && Math.hypot(pl.origem[0], pl.origem[1]) < 1e-9);
});

// ---------- pôr de pé ----------

test('pôr de pé: boneco inclinado é nivelado pelas duas solas e cortado só o mínimo', () => {
  const m = boneco(6);
  const v0 = volumeObjeto(m, m.objetos[0]);
  const a = C.analisarApoio(m, 0, { anguloAlvo: 10 });
  assert.ok(Math.abs(a.inclinacao - 6) < 0.05, `inclinação ${a.inclinacao}`);
  assert.ok(!a.jaFirme && a.firme, 'precisa de um corte e fica firme');
  assert.ok(a.corte > 0 && a.corte <= 0.5, `corte mínimo (${a.corte} mm)`);
  assert.ok(a.angulo >= 10, `aguenta ${a.angulo}°`);
  // a face da mesa (esbranquiçada na tela): no plano de apoio e do tamanho do que encosta
  assert.ok(a.face.length >= 9 && a.face.length % 3 === 0);
  const noPlano = (p, k) => p[k] * a.normal[0] + p[k + 1] * a.normal[1] + p[k + 2] * a.normal[2];
  const nivel = a.origem.reduce((t, x, e) => t + x * a.normal[e], 0);
  for (let k = 0; k < a.face.length; k += 3) assert.ok(Math.abs(noPlano(a.face, k) - nivel) < 1e-4, 'ponto da face fora do plano');
  const lim = (p, e) => { let lo = Infinity, hi = -Infinity; for (let k = e; k < p.length; k += 3) { lo = Math.min(lo, p[k]); hi = Math.max(hi, p[k]); } return [lo, hi]; };
  for (let e = 0; e < 3; e++) lim(a.face, e).forEach((x, i) => assert.ok(Math.abs(x - lim(a.contorno, e)[i]) < 1e-4, 'a face cobre as duas solas'));
  const params = { objeto: 0, normal: a.normal, corte: a.corte, nome: 'Boneco' };
  assert.match(porDePe.rotulo(params), /Pôr de pé Boneco, corte de 0,\d mm embaixo/);
  const r = porDePe.aplicar(m, params);
  assert.ok(Math.abs(r.info.inclinacao - 6) < 0.05);
  assert.equal(m.objetos.length, 1, 'a fatia de baixo foi descartada');
  conferirFechada(m);
  const v1 = volumeObjeto(m, m.objetos[0]);
  assert.ok(v1 < v0 && v1 > v0 * 0.98, `perdeu só a fatia (${v1} de ${v0})`);
  const cx = caixaDoObjeto(m, m.objetos[0]);
  assert.ok(Math.abs(cx.min[2]) < 1e-9, 'apoiado na mesa');
  // as duas solas no chão: a área apoiada é a das duas pernas
  const apoio = areaApoiada(m, m.objetos[0], cx.min[2]);
  assert.ok(apoio > 0.95 * 2 * poligono(4, 32), `área apoiada ${apoio}`);
  const depois = C.analisarApoio(m, 0, { anguloAlvo: 10 });
  assert.ok(depois.jaFirme && depois.inclinacao < 0.01 && depois.corte === 0);
  assert.throws(() => porDePe.aplicar(m, { objeto: 0, normal: [0, 0, -1], corte: 0 }), /já está de pé/);
});

test('pôr de pé: pede mais estabilidade do que dá e escolhe o mais firme dentro do limite', () => {
  const m = boneco(0);
  const a = C.analisarApoio(m, 0, { anguloAlvo: 80, corteMax: 1 });
  assert.ok(!a.firme);
  assert.ok(a.corte <= 1);
  assert.ok(a.angulo > 0);
});

// ---------- 3MF ----------

test('3MF: depois do corte com pino exporta, reabre igual, partes fechadas e cores', async () => {
  const corDe = (x, y, z) => (z < 20 + 2 * Math.sin(Math.atan2(y, x) * 3) ? 2 : 0);
  const m = pintada(cilindro(8, 40, 32, 20), corDe, 4);
  cortarComPlanos(m, { planos: [{ origem: [0, 0, 20.4], normal: [0, 0, 1] }], posicao: 'deitada', pino: { diametro: 5, comprimento: 12 } });
  assert.equal(m.objetos.length, 3);
  const v = await idaEVolta(m);
  assert.equal(v.objetos.length, 3);
  assert.deepEqual(v.objetos.map((o) => o.nome), m.objetos.map((o) => o.nome));
  conferirFechada(v);
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(volumeObjeto(m, m.objetos[i]) - volumeObjeto(v, v.objetos[i])) < 1e-3);
    const a = areasDoObjeto(m, m.objetos[i]), b = areasDoObjeto(v, v.objetos[i]);
    for (const k of Object.keys(a)) assert.ok(Math.abs(a[k] - b[k]) < 1e-3 * a[k] + 1e-6, `objeto ${i}, cor ${k}`);
  }
  assert.deepEqual(v.placas[0].objetos, [0, 1, 2]);
});

// ---------- modelos de referência ----------

test('smile: tênis com pintura fina cortado ao meio (cascas que se cruzam), pernas com pino; tudo fecha e as cores ficam', { skip: !existsSync(SMILE) }, async () => {
  const m = await ler3mf(readFileSync(SMILE), JSZip);
  atualizarResumo(m);
  const n0 = m.objetos.length;
  const antes = m.objetos.map((o) => ({ n: o.numTriangulos, v: volumeObjeto(m, o) }));
  // tênis esquerdo: o plano passa pela pintura azul
  const tenis = m.objetos[2];
  const a0 = areasDoObjeto(m, tenis);
  const cx = C.caixaDeObjetos(m, [2]);
  const plano = { origem: [...cx.centro], normal: [0, 0, 1] };
  plano.origem[2] = cx.min[2] + cx.tamanho[2] / 2;
  let t0 = performance.now();
  cortarComPlanos(m, { planos: [plano], objetos: [2], posicao: 'deitada' });
  const s1 = (performance.now() - t0) / 1000;
  assert.equal(m.objetos.length, n0 + 1);
  const pecas = [m.objetos[2], m.objetos[n0]];
  conferirFechada(m, pecas);
  const a1 = somarAreas(m, pecas);
  assert.ok(Math.abs(a1[2] - a0[2]) < 1e-6 * a0[2], `azul do tênis ${a1[2]} = ${a0[2]}`);
  assert.ok(a1[4] > a0[4], 'a tampa entra na cor do tênis');
  assert.ok(Math.abs(somaVolumes(m, pecas) - antes[2].v) < antes[2].v * 1e-4, 'volume do tênis');
  // pernas: corte em Z = 12 mm com pino (pela receita)
  const cp = C.caixaDeObjetos(m, [1]);
  t0 = performance.now();
  const r = operacao('cortar').aplicar(m, { planos: [{ origem: [cp.centro[0], cp.centro[1], cp.min[2] + 12], normal: [0, 0, 1] }], objetos: [1], posicao: 'deitada', pino: { diametro: 5, comprimento: 12 } });
  const s2 = (performance.now() - t0) / 1000;
  console.log(`  smile: tênis cortado em ${s1.toFixed(2)} s; pernas em ${s2.toFixed(2)} s (${r.info.pinos} pino${r.info.pinos === 1 ? '' : 's'}; ${r.info.avisos.join(' ') || 'sem avisos'})`);
  conferirFechada(m);
  // os outros objetos não mudaram
  antes.forEach((o, i) => {
    if (i === 1 || i === 2) return;
    assert.equal(m.objetos[i].numTriangulos, o.n);
    assert.ok(Math.abs(volumeObjeto(m, m.objetos[i]) - o.v) < 1e-6);
  });
  assert.ok(s1 < 10 && s2 < 10);
  const v = await idaEVolta(m);
  assert.equal(v.objetos.length, m.objetos.length);
  assert.ok(Math.abs(somarAreas(v, [v.objetos[2], v.objetos[n0]])[2] - a0[2]) < 1e-3 * a0[2], 'o azul volta igual do 3MF');
});

test('arco: peça rendilhada (muitos furos na seção) cortada ao meio com pinos, em menos de alguns segundos', { skip: !existsSync(ARCO) }, async () => {
  const m = await ler3mf(readFileSync(ARCO), JSZip);
  const io = 8; // A3 arco
  const cx = C.caixaDeObjetos(m, [io]);
  const v0 = volumeObjeto(m, m.objetos[io]);
  // plano em pé atravessando o rendilhado: a seção tem vários contornos separados
  const s = C.secao(m, { origem: cx.centro, normal: [0, 1, 0] }, { objetos: [io] });
  assert.ok(s.contornos > 5, `seção com ${s.contornos} contornos`);
  const t0 = performance.now();
  const r = cortarComPlanos(m, { planos: [{ origem: cx.centro, normal: [0, 1, 0] }], objetos: [io], posicao: 'deitada', pino: { diametro: 5, comprimento: 12 } });
  const seg = (performance.now() - t0) / 1000;
  console.log(`  arco: A3 cortado em ${seg.toFixed(2)} s (seção com ${s.contornos} contornos, ${r.pinos} pinos)`);
  assert.ok(r.pinos >= s.contornos - s.ilhas - 2, 'um pino em cada ponte de material que cabe');
  const n = m.objetos.length;
  conferirFechada(m, [m.objetos[io], ...m.objetos.slice(14)]);
  assert.equal(n, 14 + 1 + r.pinos);
  const furos = r.pinos * 2;
  const soma = volumeObjeto(m, m.objetos[io]) + volumeObjeto(m, m.objetos[14]);
  assert.ok(soma < v0 && soma > v0 - furos * 200, `volume: ${soma} de ${v0} (menos ${furos} furos)`);
  assert.ok(seg < 15);
});

test('smile e arco com biscoito: pernas, tronco e o rendilhado fecham; onde não cabe biscoito vai pino', { skip: !existsSync(SMILE) || !existsSync(ARCO) }, async () => {
  const m = await ler3mf(readFileSync(SMILE), JSZip);
  atualizarResumo(m);
  const n0 = m.objetos.length;
  const linhas = [];
  for (const [io, frac] of [[1, 0.35], [0, 0.5]]) {
    const cp = C.caixaDeObjetos(m, [io]);
    const v0 = volumeObjeto(m, m.objetos[io]);
    const t0 = performance.now();
    const r = cortarComPlanos(m, { planos: [{ origem: [cp.centro[0], cp.centro[1], cp.min[2] + cp.tamanho[2] * frac], normal: [0, 0, 1] }], objetos: [io], posicao: 'deitada', biscoito: {} });
    const s = (performance.now() - t0) / 1000;
    linhas.push(`${m.objetos[io].nome}: ${r.biscoitos} biscoito(s), ${r.pinos} pino(s) em ${s.toFixed(2)} s${r.avisos.length ? ` (${r.avisos.join(' ')})` : ''}`);
    assert.ok(r.conectores.length >= 1, r.avisos.join(' | '));
    assert.ok(s < 10);
    const novos = m.objetos.slice(n0);
    conferirFechada(m, [m.objetos[io], ...novos]);
    const pecas = [m.objetos[io], ...novos.filter((o) => !/Biscoito|Pino/.test(o.nome))];
    assert.ok(somaVolumes(m, pecas) < v0, 'tirou o rasgo');
    m.objetos.splice(n0); // (só para a próxima conta; a malha não é usada depois)
  }
  const a = await ler3mf(readFileSync(ARCO), JSZip);
  const io = 8;
  const cx = C.caixaDeObjetos(a, [io]);
  const t0 = performance.now();
  const r = cortarComPlanos(a, { planos: [{ origem: cx.centro, normal: [0, 1, 0] }], objetos: [io], posicao: 'deitada', biscoito: {} });
  const s = (performance.now() - t0) / 1000;
  linhas.push(`arco A3: ${r.biscoitos} biscoito(s), ${r.pinos} pino(s) em ${s.toFixed(2)} s`);
  console.log(`  ${linhas.join('\n  ')}`);
  assert.ok(r.conectores.length >= 3);
  conferirFechada(a, [a.objetos[io], ...a.objetos.slice(14)]);
  assert.ok(s < 15);
});

// ---------- tamanho mudado depois do corte (etapa 2.1c) ----------

test('tamanho depois do corte: o corte é refeito no tamanho novo; conectores e folga não escalam', () => {
  const plano = { origem: [0, 0, 20], normal: [0, 0, 1] };
  const nova = () => malhaDe(caixa(160, 20, 40, [-80, -10, 0]));
  const receita = { planos: [plano], posicao: 'deitada', biscoito: {} };
  const m0 = nova();
  const r0 = cortarComPlanos(m0, receita);
  // o painel diz o que o app precisa: objetos cortados, centro de baixo e o que saiu
  assert.deepEqual(r0.painel.objetos, [0]);
  assert.deepEqual(r0.painel.centro, [0, 0, 0]);
  assert.deepEqual(r0.painel.saida, [0, 1, 2, 3]);
  assert.equal(r0.painel.escala, 1);
  assert.ok(E.corteTemConector(receita));
  assert.ok(!E.corteTemConector({ ...receita, biscoito: null }));
  assert.ok(!E.corteTemConector({ ...receita, conectores: [] }));
  // 150 %: a receita guarda o tamanho; o corte refeito dá peças 1,5× maiores
  const p1 = E.receitaNoTamanho(receita, r0.painel, 1.5, baseDoPlano);
  assert.deepEqual(p1.escala, { fator: 1.5, objetos: [0] });
  assert.ok(!('conectores' in p1));
  const m1 = nova();
  const r1 = cortarComPlanos(m1, { ...receita, ...p1 });
  conferirFechada(m1);
  const pecas = (m, r) => m.objetos.slice(0, 2);
  const vol0 = somaVolumes(m0, pecas(m0)), vol1 = somaVolumes(m1, pecas(m1));
  // (o rasgo tira um pouco de volume, igual nos dois tamanhos)
  const cheio0 = 160 * 20 * 40, cheio1 = cheio0 * 1.5 ** 3;
  assert.ok(Math.abs((cheio1 - vol1) - (cheio0 - vol0) * (r1.biscoitos / r0.biscoitos)) < 1, `volumes ${vol0} ${vol1}`);
  assert.ok(r1.painel.conectores.every((c) => c.tipo === 'biscoito' && c.C === 40 && c.t === 3), 'biscoito no tamanho certo, sem escalar');
  assert.equal(r1.painel.escala, 1.5);
  // o plano foi junto: corta na metade da peça maior (z = 30)
  assert.ok(Math.abs(r1.painel.planos[0].origem[2] - 30) < 1e-9);
  // o biscoito solto tem as mesmas medidas do de antes (folga igual, não escalada)
  const solto0 = caixaDoObjeto(m0, m0.objetos.find((o) => /Biscoito/.test(o.nome)));
  const solto1 = caixaDoObjeto(m1, m1.objetos.find((o) => /Biscoito/.test(o.nome)));
  for (let e = 0; e < 3; e++) assert.ok(Math.abs(solto0.tamanho[e] - solto1.tamanho[e]) < 1e-6);
  // é igual a cortar a peça já no tamanho novo
  const m2 = malhaDe(caixa(240, 30, 60, [-120, -15, 0]));
  const r2 = cortarComPlanos(m2, { ...receita, planos: [{ origem: [0, 0, 30], normal: [0, 0, 1] }] });
  assert.equal(m1.indices.length, m2.indices.length);
  assert.ok(Math.abs(somaVolumes(m1) - somaVolumes(m2)) < 1e-6);
  assert.deepEqual(r1.painel.conectores.map((c) => [c.x, c.y].map((x) => x.toFixed(3))), r2.painel.conectores.map((c) => [c.x, c.y].map((x) => x.toFixed(3))));
  // muito menor: o conector é escolhido de novo no tamanho final (biscoito menor ou pino)
  const p3 = E.receitaNoTamanho({ ...receita, ...p1 }, r1.painel, 0.2, baseDoPlano);
  assert.ok(Math.abs(p3.escala.fator - 0.3) < 1e-9, 'o tamanho acumula (150 % × 20 % = 30 %)');
  const m3 = nova();
  const r3 = cortarComPlanos(m3, { ...receita, ...p3 });
  conferirFechada(m3);
  assert.ok(r3.painel.conectores.length >= 1 && r3.painel.conectores.every((c) => (c.tipo === 'biscoito' ? c.C < 40 : c.D < 6)), JSON.stringify(r3.painel.conectores));
  // voltar a 100 % tira a escala da receita
  assert.equal(E.receitaNoTamanho({ ...receita, escala: { fator: 2, objetos: [0] } }, r1.painel, 0.5, baseDoPlano).escala, undefined);
  // o rótulo do histórico mostra o tamanho
  assert.match(operacao('cortar').rotulo({ ...receita, ...p1 }), /tamanho 150 %/);
});

test('tamanho depois do corte: conectores postos à mão acompanham a face; peça fora do centro', () => {
  const plano = { origem: [0, 0, 20], normal: [1, 0, 0] };
  const nova = () => malhaDe(caixa(40, 160, 30, [30, 40, 0]));
  const planoX = { origem: [50, 0, 0], normal: [1, 0, 0] };
  let m = nova();
  const r0 = cortarComPlanos(m, { planos: [planoX], posicao: 'no-lugar', biscoito: {} });
  const lista = r0.painel.conectores.map(({ n, cabe, motivo, parte, ...c }) => c);
  // o 1 vai um pouco para o lado e vira 20 mm
  lista[0] = { ...lista[0], C: 20 };
  const receita = { planos: [planoX], posicao: 'no-lugar', biscoito: {}, conectores: lista };
  m = nova();
  const r1 = cortarComPlanos(m, receita);
  assert.ok(r1.painel.conectores.every((c) => c.cabe));
  assert.deepEqual(r1.painel.centro, [50, 120, 0]);
  const p2 = E.receitaNoTamanho(receita, r1.painel, 2, baseDoPlano);
  assert.equal(p2.conectores.length, lista.length);
  // a posição na face cresce em volta do centro; o tamanho do conector fica
  const { u, v } = baseDoPlano([1, 0, 0]);
  const c0 = r1.painel.centro;
  const cu = c0[0] * u[0] + c0[1] * u[1] + c0[2] * u[2], cv = c0[0] * v[0] + c0[1] * v[1] + c0[2] * v[2];
  p2.conectores.forEach((c, i) => {
    assert.ok(Math.abs(c.x - (cu + 2 * (lista[i].x - cu))) < 1e-3 && Math.abs(c.y - (cv + 2 * (lista[i].y - cv))) < 1e-3);
    assert.equal(c.C, lista[i].C);
  });
  m = nova();
  const r2 = cortarComPlanos(m, { ...receita, ...p2 });
  conferirFechada(m);
  assert.ok(r2.painel.conectores.every((c) => c.cabe), JSON.stringify(r2.painel.conectores));
  assert.deepEqual(r2.painel.conectores.map((c) => c.C), lista.map((c) => c.C));
  // a peça dobrou em volta do centro de baixo: 80 × 320 × 60 e o corte no meio dela
  const cx = [0, 1].map((k) => caixaDoObjeto(m, m.objetos[k]));
  assert.ok(Math.abs(cx[0].tamanho[1] - 320) < 1e-6 && Math.abs(cx[0].tamanho[2] - 60) < 1e-6);
  assert.ok(Math.abs(cx[0].tamanho[0] + cx[1].tamanho[0] - 80) < 1e-6);
  assert.ok(Math.abs(r2.painel.planos[0].origem[0] - 50) < 1e-9, 'o plano passa pelo centro, então fica no lugar');
});

test('tamanho depois do corte: pelo histórico, a receita com escala refaz no tamanho novo', async () => {
  const plano = { origem: [0, 0, 20], normal: [0, 0, 1] };
  const m = malhaDe(caixa(160, 20, 40, [-80, -10, 0]));
  const receita = { planos: [plano], posicao: 'deitada', biscoito: {}, escala: { fator: 0.5, objetos: [0] } };
  const r = await aplicarReceitas(m, [{ tipo: 'cortar', params: receita }]);
  assert.ok(r.paineis && r.paineis[0] && r.paineis[0].escala === 0.5);
  conferirFechada(m);
  const pecas = m.objetos.filter((o) => !/Biscoito|Pino/.test(o.nome));
  const alturas = pecas.map((o) => caixaDoObjeto(m, o));
  const vol = somaVolumes(m, pecas), cheio = 160 * 20 * 40 / 8;
  assert.ok(vol < cheio && vol > cheio * 0.9, `volume ${vol} de ${cheio}`);
  assert.ok(alturas.every((c) => c.tamanho.every((t) => t <= 80 + 1e-6)));
});
