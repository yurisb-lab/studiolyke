// Etapa 2.7 — fatia de teste da emenda: depois de dividir, a emenda a-b vira duas
// fatias fechadas (com o rasgo do conector, o número gravado e a face da emenda para
// cima), mais o conector solto, numa malha nova; a malha da peça não muda.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import earcut from 'earcut';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { criarMalha } from '../../js/base/malha.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { atualizarResumo, corSimples } from '../../js/base/pintura.js';
import { planejarDivisao } from '../../js/oficina/nucleo/divisao.js';
import { gruposDeMontagem } from '../../js/oficina/nucleo/montagem.js';
import { cortarComPlanos } from '../../js/oficina/ops/cortar.js';
import { PROFUNDIDADE_NUMERO } from '../../js/oficina/ops/numeros-emenda.js';
import {
  criarFatiaDeTeste, espessuraDaFatia, fundoDaEmenda, retanguloDoConector, sugerirSoConector, tamanhoDaEmenda,
  ErroFatia, ESPESSURA_FATIA,
} from '../../js/oficina/ops/fatia-teste.js';
import { carregarTodas } from '../../js/oficina/operacoes.js';
import { cubinhos } from '../modelos-recorte.mjs';

await carregarTodas();
registrarBiblioteca('earcut', earcut);
const BISCOITO = { comprimento: 'auto', espessura: 3, quantos: 'auto', folga: 0.15 };
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SMILE = join(RAIZ, 'testes', 'modelos', 'boneco_smile_conectores.3mf');
const ARCO = join(RAIZ, 'testes', 'modelos', 'arco_rendilhado_A.3mf');

/** Barra deitada no X (comp × lado × lado mm). */
const barra = (comp, lado, alto = lado, a = lado) => {
  const geo = cubinhos(() => true, [comp / a, lado / a, alto / a], a);
  return criarMalha({ ...geo, objetos: [{ nome: 'Barra', primeiroTriangulo: 0, numTriangulos: geo.indices.length / 3, extrusora: 1 }] });
};

function dividir(m, { biscoito = BISCOITO, pino = null, ima = null, io = 0 } = {}) {
  const plano = planejarDivisao(m, io);
  return cortarComPlanos(m, {
    planos: plano.planos.map((p) => ({ origem: p.origem, normal: p.normal, ponto: p.ponto })),
    objetos: [plano.objeto],
    posicao: 'deitada',
    biscoito, pino, ima,
    caber: { deitadas: false, jeitos: plano.partes.map((p) => ({ ponto: p.ponto, baixo: p.baixo })) },
    nome: 'teste',
  });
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
      assert.equal(n, 1, `"${o.nome}": lado ${a},${b} repetido`);
      assert.equal(lados.get(b * 4194304 + a), 1, `"${o.nome}": lado ${a},${b} sem o par (furo)`);
    }
  }
}

function volumeDe(m, o) {
  const p = m.posicoes, idx = m.indices;
  let v = 0;
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return v / 6;
}

function caixaDe(m, o) {
  const p = m.posicoes, idx = m.indices;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let k = o.primeiroTriangulo * 3; k < (o.primeiroTriangulo + o.numTriangulos) * 3; k++) {
    const v = idx[k] * 3;
    for (let e = 0; e < 3; e++) { min[e] = Math.min(min[e], p[v + e]); max[e] = Math.max(max[e], p[v + e]); }
  }
  return { min, max, tam: max.map((x, e) => x - min[e]) };
}

/** z dos vértices do objeto (para achar o rasgo e o número a partir do topo). */
function alturas(m, o) {
  const p = m.posicoes, idx = m.indices, zs = new Set();
  for (let k = o.primeiroTriangulo * 3; k < (o.primeiroTriangulo + o.numTriangulos) * 3; k++) zs.add(Math.round(p[idx[k] * 3 + 2] * 1000) / 1000);
  return [...zs].sort((a, b) => a - b);
}

async function idaEVolta(m) {
  const { pedacos } = await gravar3mf(m);
  const bytes = new Uint8Array(pedacos.reduce((s, x) => s + x.length, 0));
  let o = 0;
  for (const x of pedacos) { bytes.set(x, o); o += x.length; }
  return ler3mf(bytes, JSZip);
}

const copiaDosArrays = (m) => ({ posicoes: m.posicoes.slice(), indices: m.indices.slice(), objetos: JSON.stringify(m.objetos.map((o) => ({ ...o, montada: undefined }))) });

// ---------------------------------------------------------------------------

test('a emenda guarda o plano, o retângulo das faces, os conectores (com o fundo) e o lugar do número', () => {
  const m = barra(400, 50);
  dividir(m);
  const [g] = gruposDeMontagem(m);
  const e = g.emendas[0];
  assert.ok(e.plano && e.plano.n.length === 3 && Number.isFinite(e.plano.off));
  assert.ok(Math.abs(Math.abs(e.plano.n[0]) - 1) < 1e-6, 'barra no X: corte de frente');
  const t = tamanhoDaEmenda(e);
  assert.ok(Math.abs(t[0] - 50) < 0.01 && Math.abs(t[1] - 50) < 0.01, `face ${t}`);
  assert.equal(e.conectores.length, e.biscoitos + e.pinos);
  for (const c of e.conectores) assert.ok(c.fundo > 2 && c.fundo < 12, `fundo ${c.fundo}`);
  assert.ok(e.lugar && e.lugar.H === 8 && e.lugar.L > 8);
  assert.ok(fundoDaEmenda(e) >= Math.max(...e.conectores.map((c) => c.fundo)) + 1.2);
  assert.equal(espessuraDaFatia(e), ESPESSURA_FATIA);
  assert.equal(espessuraDaFatia(e, 3), Math.max(8, fundoDaEmenda(e)), 'nunca menos que o fundo do furo');
  assert.equal(espessuraDaFatia(e, 99), 40);
  assert.equal(sugerirSoConector(e), false, 'face de 50 mm: emenda inteira');
});

test('barra de 400 × 50 × 50 mm: duas fatias fechadas de 15 mm, a emenda em cima com o número e o rasgo, e o biscoito solto', () => {
  const m = barra(400, 50);
  dividir(m);
  const antes = copiaDosArrays(m);
  const [g] = gruposDeMontagem(m);
  const e = g.emendas[0];
  const { malha: f, info, avisos } = criarFatiaDeTeste(m, { grupo: g.id, a: 1, b: 2 });
  assert.deepEqual(copiaDosArrays(m), antes, 'a malha da peça não muda');
  assert.deepEqual(avisos, []);
  assert.equal(info.espessura, 15);
  assert.equal(info.tamanho, 'emenda');
  assert.equal(info.nome, 'Fatia_de_teste_1-2_Barra');
  assert.deepEqual(info.fatias.map((x) => x.nome), ['Barra · 1 (fatia)', 'Barra · 2 (fatia)']);
  assert.equal(info.soltos.length, e.biscoitos);
  assert.equal(f.objetos.length, 2 + e.biscoitos);
  conferirFechada(f);
  assert.equal(f.placas.length, 1);
  assert.ok(f.objetos.every((o) => o.matriz && !o.montada));
  for (const o of f.objetos.slice(0, 2)) {
    const c = caixaDe(f, o);
    // deitada pela face cortada: 15 mm de altura, 50 × 50 na mesa, apoiada em z = 0
    assert.ok(Math.abs(c.min[2]) < 1e-3, `"${o.nome}" fora da mesa`);
    assert.ok(Math.abs(c.tam[2] - 15) < 0.05, `"${o.nome}": ${c.tam[2]} mm de altura`);
    assert.ok(Math.abs(c.tam[0] - 50) < 0.05 && Math.abs(c.tam[1] - 50) < 0.05, `"${o.nome}": ${c.tam}`);
    // a emenda em cima: o fundo do número (0,4 mm) e o fundo do rasgo abaixo do topo
    const zs = alturas(f, o);
    assert.ok(zs.some((z) => Math.abs(z - (15 - PROFUNDIDADE_NUMERO)) < 0.01), `"${o.nome}" sem o número gravado em cima`);
    const fundo = Math.max(...e.conectores.map((x) => x.fundo));
    assert.ok(zs.some((z) => Math.abs(z - (15 - fundo)) < 0.05), `"${o.nome}" sem o fundo do rasgo (${fundo} mm)`);
    // volume: o bloco menos o rasgo e o número (menos que 50 × 50 × 15, bem mais que a metade)
    const v = volumeDe(f, o);
    assert.ok(v < 50 * 50 * 15 && v > 50 * 50 * 15 * 0.9, `"${o.nome}": ${v} mm³`);
  }
  // o biscoito solto, deitado na mesa, na mesma cor
  const b = f.objetos[2];
  assert.match(b.nome, /^Biscoito/);
  assert.ok(Math.abs(caixaDe(f, b).tam[2] - e.conectores[0].t) < 0.01);
  // nada se encosta na placa
  const cx = f.objetos.map((o) => caixaDe(f, o));
  for (let i = 0; i < cx.length; i++) for (let j = i + 1; j < cx.length; j++) {
    const junto = [0, 1].every((k) => cx[i].min[k] < cx[j].max[k] && cx[j].min[k] < cx[i].max[k]);
    assert.ok(!junto, `${f.objetos[i].nome} em cima de ${f.objetos[j].nome}`);
  }
});

test('espessura e "só em volta do conector": a fatia fica do tamanho pedido e menor que a emenda inteira', () => {
  const m = barra(480, 120, 80, 40);
  dividir(m);
  const [g] = gruposDeMontagem(m);
  const e = g.emendas[0];
  assert.equal(sugerirSoConector(e), true, 'face de 120 × 80: sugere só em volta');
  const inteira = criarFatiaDeTeste(m, { grupo: g.id, a: 1, b: 2, espessura: 20 });
  const ret = retanguloDoConector(e);
  const so = criarFatiaDeTeste(m, { grupo: g.id, a: 1, b: 2, espessura: 20, tamanho: 'conector' });
  assert.equal(so.info.tamanho, 'conector');
  conferirFechada(inteira.malha);
  conferirFechada(so.malha);
  assert.equal(so.info.soltos.length, 1, 'só o conector do retângulo');
  for (let k = 0; k < 2; k++) {
    const ci = caixaDe(inteira.malha, inteira.malha.objetos[k]), cs = caixaDe(so.malha, so.malha.objetos[k]);
    assert.ok(Math.abs(ci.tam[2] - 20) < 0.05 && Math.abs(cs.tam[2] - 20) < 0.05, 'espessura de 20 mm');
    const [a1, a2] = [ci.tam[0] * ci.tam[1], cs.tam[0] * cs.tam[1]];
    assert.ok(Math.abs(a1 - 120 * 80) < 2, `inteira ${ci.tam}`);
    assert.ok(a2 < a1 * 0.6, `só em volta: ${cs.tam} (inteira ${ci.tam})`);
    // o retângulo pode ficar girado (o biscoito vai na direção comprida da face): confere pelo volume
    const bloco = 2 * ret.hu * 2 * ret.hv * 20, v = volumeDe(so.malha, so.malha.objetos[k]);
    assert.ok(v < bloco && v > bloco * 0.85, `só em volta: ${v} mm³ (retângulo ${2 * ret.hu} × ${2 * ret.hv} × 20 = ${bloco})`);
  }
});

test('pino e ímã: o ímã não sai solto (avisa), o pino sai; a fatia fica funda o bastante para o furo', () => {
  const m = barra(400, 50);
  dividir(m, { biscoito: null, ima: { diametro: 8, altura: 3, quantos: 'auto', folga: 0.15 } });
  const [g] = gruposDeMontagem(m);
  const r = criarFatiaDeTeste(m, { grupo: g.id, a: 1, b: 2, espessura: 8 });
  conferirFechada(r.malha);
  assert.equal(r.info.soltos.length, 0);
  assert.ok(r.avisos.some((a) => /ímãs/.test(a)));
  const m2 = barra(400, 50);
  dividir(m2, { biscoito: null, pino: { diametro: 5, comprimento: 30, quantos: 1, folga: 0.15 } });
  const [g2] = gruposDeMontagem(m2);
  const e2 = g2.emendas[0];
  const r2 = criarFatiaDeTeste(m2, { grupo: g2.id, a: 1, b: 2, espessura: 8 });
  conferirFechada(r2.malha);
  assert.ok(r2.info.espessura > 15, `pino de 30 mm: a fatia tem ${r2.info.espessura} mm`);
  assert.ok(r2.info.espessura >= e2.conectores[0].fundo + 1.2);
  assert.ok(r2.avisos.some((a) => /furo do conector é fundo/.test(a)));
  assert.ok(r2.info.soltos.every((s) => /^Pino/.test(s)) && r2.info.soltos.length === e2.pinos);
});

test('a emenda que não existe, e a parte que mudou de tamanho, dão erro com texto', () => {
  const m = barra(400, 50);
  dividir(m);
  const [g] = gruposDeMontagem(m);
  assert.throws(() => criarFatiaDeTeste(m, { grupo: g.id, a: 1, b: 3 }), ErroFatia);
  assert.throws(() => criarFatiaDeTeste(m, { grupo: 99, a: 1, b: 2 }), ErroFatia);
  // a parte 2 aumentada 10 %
  const o = m.objetos.find((x) => x.montada && x.montada.numero === 2);
  const p = m.posicoes, vistos = new Set();
  for (let k = o.primeiroTriangulo * 3; k < (o.primeiroTriangulo + o.numTriangulos) * 3; k++) {
    const v = m.indices[k];
    if (vistos.has(v)) continue;
    vistos.add(v);
    for (let e = 0; e < 3; e++) p[v * 3 + e] *= 1.1;
  }
  assert.throws(() => criarFatiaDeTeste(m, { grupo: g.id, a: 1, b: 2 }), /mudou de tamanho/);
});

test('o 3MF da fatia vai e volta: as duas fatias e o biscoito, fechados, na placa 1', async () => {
  const m = barra(400, 50);
  dividir(m);
  const [g] = gruposDeMontagem(m);
  const { malha: f } = criarFatiaDeTeste(m, { grupo: g.id, a: 1, b: 2 });
  const lido = await idaEVolta(f);
  assert.equal(lido.objetos.length, f.objetos.length);
  assert.deepEqual(lido.objetos.map((o) => o.nome), f.objetos.map((o) => o.nome));
  conferirFechada(lido);
  for (let i = 0; i < f.objetos.length; i++) {
    const v0 = volumeDe(f, f.objetos[i]), v1 = volumeDe(lido, lido.objetos[i]);
    assert.ok(Math.abs(v0 - v1) < Math.abs(v0) * 1e-3, `"${f.objetos[i].nome}": ${v0} → ${v1}`);
  }
});

// ---------------------------------------------------------------------------
// modelos de verdade

/** Aumenta um objeto (no lugar, a partir do canto) para ele não caber na mesa. */
function aumentar(m, io, f) {
  const o = m.objetos[io];
  const c = caixaDe(m, o);
  const p = m.posicoes, visto = new Set();
  for (let k = o.primeiroTriangulo * 3; k < (o.primeiroTriangulo + o.numTriangulos) * 3; k++) {
    const v = m.indices[k];
    if (visto.has(v)) continue;
    visto.add(v);
    for (let e = 0; e < 3; e++) p[v * 3 + e] = c.min[e] + (p[v * 3 + e] - c.min[e]) * f;
  }
}

/** Cores pintadas no objeto (filamentos com alguma área). */
function coresDoObjeto(m, o) {
  const cores = new Set([o.partes[0].extrusora || o.extrusora]);
  if (!m.pinturaCor) return cores;
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
    const e = corSimples(m.pinturaCor, t);
    if (e > 0) cores.add(e);
    else if (e === -1) cores.add('fina');
  }
  return cores;
}

test('arco rendilhado A2 aumentado 2×: a fatia da emenda sai fechada, só com os pedaços que tocam a emenda, e cabe na placa', { skip: !existsSync(ARCO) }, async () => {
  const m = await ler3mf(readFileSync(ARCO), JSZip);
  aumentar(m, 7, 2);
  dividir(m, { io: 7 });
  const [g] = gruposDeMontagem(m);
  assert.ok(g && g.emendas.length >= 1);
  const e = g.emendas[0];
  // a emenda do arco é comprida (faixa de 36 × 278 mm): o app sugere "só em volta"
  assert.equal(sugerirSoConector(e), true);
  const inteira = criarFatiaDeTeste(m, { grupo: g.id, a: e.a, b: e.b });
  conferirFechada(inteira.malha);
  console.log(`  arco 2×, emenda inteira: ${inteira.info.fatias.map((x) => x.medidas.join(' × ')).join(' e ')} mm em ${inteira.malha.placas.length} placa(s); ${inteira.avisos.join(' ') || 'sem avisos'}`);
  const t0 = performance.now();
  const r = criarFatiaDeTeste(m, { grupo: g.id, a: e.a, b: e.b, tamanho: 'conector' });
  const s = (performance.now() - t0) / 1000;
  console.log(`  arco 2×: fatia ${e.a}-${e.b} em ${s.toFixed(1)} s, ${r.info.fatias.map((x) => x.medidas.join(' × ')).join(' e ')} mm; ${r.avisos.join(' ') || 'sem avisos'}`);
  conferirFechada(r.malha);
  assert.equal(r.malha.placas.length, 1);
  for (const o of r.malha.objetos.slice(0, 2)) {
    const c = caixaDe(r.malha, o);
    assert.ok(c.tam[2] <= r.info.espessura + 0.05, `"${o.nome}": ${c.tam[2]} mm de altura`);
    assert.ok(Math.abs(c.min[2]) < 1e-3);
  }
  // cada fatia é um pedaço só (os pedacinhos soltos do rendilhado ficam de fora)
  for (const o of r.malha.objetos.slice(0, 2)) {
    const pai = new Map();
    const raiz = (v) => { while (pai.get(v) !== v) v = pai.get(v); return v; };
    for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
      const vs = [0, 1, 2].map((k) => r.malha.indices[t * 3 + k]);
      for (const v of vs) if (!pai.has(v)) pai.set(v, v);
      for (const v of vs.slice(1)) { const a = raiz(vs[0]), b = raiz(v); if (a !== b) pai.set(b, a); }
    }
    const pedacos = new Set([...pai.keys()].map(raiz)).size;
    assert.ok(pedacos <= 2, `"${o.nome}": ${pedacos} pedaços`);
  }
  const v = await idaEVolta(r.malha);
  assert.equal(v.objetos.length, r.malha.objetos.length);
});

test('smile aumentado 4×: a fatia de uma emenda leva a pintura (as cores da peça continuam) e o número', { skip: !existsSync(SMILE) }, async () => {
  const m = await ler3mf(readFileSync(SMILE), JSZip);
  atualizarResumo(m);
  aumentar(m, 0, 4);
  dividir(m, { io: 0 });
  const [g] = gruposDeMontagem(m);
  // a emenda com mais cores perto (a primeira já serve: o smile é pintado por fora)
  const e = g.emendas[0];
  assert.equal(sugerirSoConector(e), true, 'a emenda do smile 4× é grande');
  const t0 = performance.now();
  const r = criarFatiaDeTeste(m, { grupo: g.id, a: e.a, b: e.b, tamanho: 'conector' });
  const s = (performance.now() - t0) / 1000;
  console.log(`  smile 4×: fatia ${e.a}-${e.b} em ${s.toFixed(1)} s, ${r.info.fatias.map((x) => x.medidas.join(' × ')).join(' e ')} mm, ${r.info.soltos.length} solto(s); ${r.avisos.join(' ') || 'sem avisos'}`);
  conferirFechada(r.malha);
  assert.equal(r.malha.placas.length, 1, 'só em volta do conector: tudo numa placa');
  assert.ok(r.malha.pinturaCor, 'a pintura foi junto');
  const parteA = m.objetos.find((o) => o.montada && o.montada.id === g.id && o.montada.numero === e.a);
  const fatiaA = r.malha.objetos[0];
  const corA = coresDoObjeto(m, parteA), corF = coresDoObjeto(r.malha, fatiaA);
  for (const c of corF) assert.ok(corA.has(c), `cor ${c} da fatia não existe na parte`);
  assert.ok(corF.size >= 1);
  const v = await idaEVolta(r.malha);
  if (v.pinturaCor) atualizarResumo(v);
  assert.equal(v.objetos.length, r.malha.objetos.length);
  conferirFechada(v);
});
