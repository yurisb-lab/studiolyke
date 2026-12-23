// Etapa 2.4b — numeração das partes: o par "2-3" gravado nas duas faces de cada emenda
// (malha fechada, mesmo lugar nas duas faces, 0,4 mm de fundo), o mapa de montagem com
// os encaixes de cada emenda, a gravação desligada, e o giro de volta à montagem.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import earcut from 'earcut';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { criarMalha } from '../../js/base/malha.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { planejarDivisao } from '../../js/oficina/nucleo/divisao.js';
import { celulasDoAlgarismo, gradeDoAlgarismo, TRACOS } from '../../js/oficina/nucleo/algarismos.js';
import { gruposDeMontagem, voltaParaMontagem } from '../../js/oficina/nucleo/montagem.js';
import { bordasDaGrade, gradesDoTexto, larguraDoTexto, medidasDoNumero, PROFUNDIDADE_NUMERO } from '../../js/oficina/ops/numeros-emenda.js';
import { cortarComPlanos } from '../../js/oficina/ops/cortar.js';
import { carregarTodas } from '../../js/oficina/operacoes.js';
import { cubinhos } from '../modelos-recorte.mjs';

await carregarTodas();
registrarBiblioteca('earcut', earcut);
const BISCOITO = { comprimento: 'auto', espessura: 3, quantos: 'auto', folga: 0.15 };

/** Barra deitada no X (comp × lado × lado mm). */
const barra = (comp, lado) => {
  const geo = cubinhos(() => true, [comp / lado, 1, 1], lado);
  return criarMalha({ ...geo, objetos: [{ nome: 'Barra', primeiroTriangulo: 0, numTriangulos: geo.indices.length / 3, extrusora: 1 }] });
};

function receita(plano, { biscoito = BISCOITO, numeros } = {}) {
  return {
    planos: plano.planos.map((p) => ({ origem: p.origem, normal: p.normal, ponto: p.ponto })),
    objetos: [plano.objeto],
    posicao: 'deitada',
    biscoito,
    caber: { deitadas: false, ...(numeros === undefined ? {} : { numeros }), jeitos: plano.partes.map((p) => ({ ponto: p.ponto, baixo: p.baixo })) },
    nome: 'teste',
  };
}

function dividir(m, opcoes) {
  const plano = planejarDivisao(m, 0);
  const r = cortarComPlanos(m, receita(plano, opcoes));
  return { plano, r };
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

/** Os vértices do objeto levados para a montagem. */
function montados(m, o) {
  const T = voltaParaMontagem(m, o);
  assert.ok(T, `"${o.nome}" sem volta para a montagem`);
  const p = m.posicoes, idx = m.indices, r = [], visto = new Set();
  for (let k = o.primeiroTriangulo * 3; k < (o.primeiroTriangulo + o.numTriangulos) * 3; k++) {
    const v = idx[k];
    if (visto.has(v)) continue;
    visto.add(v);
    const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2];
    r.push(T.R.map((l, e) => l[0] * x + l[1] * y + l[2] * z + T.t[e]));
  }
  return r;
}

/** Área do texto gravado (as células acesas dos algarismos). */
function areaDoTexto(texto, H) {
  let a = 0;
  for (const g of gradesDoTexto(texto, H)) {
    for (let r = 0; r < g.ys.length - 1; r++) for (let c = 0; c < g.xs.length - 1; c++) if (g.cheia(r, c)) a += (g.xs[c + 1] - g.xs[c]) * (g.ys[r + 1] - g.ys[r]);
  }
  return a;
}

async function idaEVolta(m) {
  const { pedacos } = await gravar3mf(m);
  const bytes = new Uint8Array(pedacos.reduce((s, x) => s + x.length, 0));
  let o = 0;
  for (const x of pedacos) { bytes.set(x, o); o += x.length; }
  return ler3mf(bytes, JSZip);
}

// ---------------------------------------------------------------------------
// os algarismos

test('algarismos de sete traços: um contorno cada, ilhas no 0, 6, 8 e 9, área igual à das células', () => {
  const ilhas = { 0: 1, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 1, 7: 0, 8: 2, 9: 1, E: 0, D: 1, '-': 0 };
  for (const d of [...Object.keys(TRACOS), '-']) {
    const g = { ...gradeDoAlgarismo(0, 0, 4.8, 8, 1.2), cheia: celulasDoAlgarismo(d) };
    const lacos = bordasDaGrade(g);
    const fora = lacos.filter((l) => l.area > 0), dentro = lacos.filter((l) => l.area < 0);
    assert.equal(fora.length, 1, `"${d}": ${fora.length} contornos`);
    assert.equal(dentro.length, ilhas[d], `"${d}": ${dentro.length} ilhas`);
    let area = 0;
    for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) if (g.cheia(r, c)) area += (g.xs[c + 1] - g.xs[c]) * (g.ys[r + 1] - g.ys[r]);
    assert.ok(Math.abs(lacos.reduce((s, l) => s + l.area, 0) - area) < 1e-9, `"${d}": área`);
  }
  // traço de 0,8 a 1,2 mm (o bico de 0,4 faz duas linhas) e o texto centrado
  assert.equal(medidasDoNumero(4).s, 0.8);
  assert.equal(medidasDoNumero(8).s, 1.2);
  const gs = gradesDoTexto('2-3', 8);
  assert.ok(Math.abs(gs[0].xs[0] + larguraDoTexto('2-3', 8) / 2) < 1e-9);
  assert.ok(Math.abs(gs[2].xs[3] - larguraDoTexto('2-3', 8) / 2) < 1e-9);
});

// ---------------------------------------------------------------------------
// a gravação

test('barra de 400 × 50 × 50 mm: "1-2" gravado nas duas faces, 0,4 mm, no mesmo lugar, e a malha fechada', () => {
  const m = barra(400, 50);
  const { r } = dividir(m);
  const partes = m.objetos.filter((o) => o.montada);
  assert.equal(partes.length, 2);
  conferirFechada(m);
  // o mapa de montagem
  assert.equal(r.emendas.length, 1);
  const [g] = r.emendas;
  assert.equal(g.peca, 'Barra');
  assert.equal(g.partes, 2);
  assert.equal(g.emendas.length, 1);
  const e = g.emendas[0];
  assert.deepEqual([e.a, e.b, e.gravado, e.altura], [1, 2, true, 8]);
  assert.equal(e.biscoitos + e.pinos, r.biscoitos + r.pinos, 'todos os encaixes contados na emenda');
  assert.ok(e.biscoitos >= 1);
  // cada parte guarda o número, a peça e as emendas
  const grupos = gruposDeMontagem(m);
  assert.equal(grupos.length, 1);
  assert.deepEqual(grupos[0].partes.map((x) => x.numero), [1, 2]);
  assert.equal(grupos[0].emendas[0].gravado, true);
});

test('o número das duas faces: 0,4 mm de fundo, no mesmo retângulo, um o espelho do outro (cada um lê certo olhando a sua face)', () => {
  const m = barra(400, 50);
  const { r } = dividir(m, { biscoito: null });
  conferirFechada(m);
  const partes = m.objetos.filter((o) => o.montada);
  const xCorte = r.painel.planos[0].origem[0];
  // o fundo do número, levado para a montagem (y, z)
  const fundos = partes.map((o) => {
    const vs = montados(m, o).filter((q) => Math.abs(Math.abs(q[0] - xCorte) - PROFUNDIDADE_NUMERO) < 1e-3);
    assert.ok(vs.length > 20, `"${o.nome}": ${vs.length} vértices no fundo do número`);
    return { pts: vs.map((q) => [q[1], q[2]]), lado: Math.sign(vs[0][0] - xCorte) };
  });
  assert.notEqual(fundos[0].lado, fundos[1].lado, 'um fundo para cada lado do corte');
  // o retângulo do texto: a caixa dos dois juntos
  const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (const f of fundos) for (const q of f.pts) for (let e = 0; e < 2; e++) { lo[e] = Math.min(lo[e], q[e]); hi[e] = Math.max(hi[e], q[e]); }
  const medidas = [hi[0] - lo[0], hi[1] - lo[1]].sort((a, b) => b - a);
  assert.ok(Math.abs(medidas[0] - larguraDoTexto('1-2', 8)) < 1e-3 && Math.abs(medidas[1] - 8) < 1e-3, `texto ${medidas}`);
  // espelhando um pelo meio do texto (no comprimento dele), dá o outro
  const eixo = hi[0] - lo[0] > hi[1] - lo[1] ? 0 : 1;
  const meio = (lo[eixo] + hi[eixo]) / 2;
  const chave = (q) => q.map((x) => Math.round(x * 100)).join(',');
  const outro = new Set(fundos[1].pts.map(chave));
  const espelho = fundos[0].pts.map((q) => { const p = [...q]; p[eixo] = 2 * meio - p[eixo]; return p; });
  assert.ok(espelho.every((q) => outro.has(chave(q))), 'as duas faces não são espelho uma da outra');
  assert.equal(new Set(espelho.map(chave)).size, outro.size);
});

test('o volume que sai é o do número (0,4 mm × a área dos algarismos) em cada parte; desligado, nada muda', () => {
  const com = barra(400, 50), sem = barra(400, 50);
  const { r: rc } = dividir(com);
  const { r: rs } = dividir(sem, { numeros: false });
  // sem gravar: o mapa existe, nada gravado, e a malha é a do corte sem número
  assert.equal(rs.emendas[0].emendas[0].gravado, false);
  assert.equal(rs.emendas[0].emendas[0].biscoitos, rc.emendas[0].emendas[0].biscoitos);
  assert.ok(sem.objetos.filter((o) => o.montada).every((o) => o.montada.gravou === false));
  conferirFechada(sem);
  const esperado = areaDoTexto('1-2', 8) * PROFUNDIDADE_NUMERO;
  const pc = com.objetos.filter((o) => o.montada), ps = sem.objetos.filter((o) => o.montada);
  for (let i = 0; i < 2; i++) {
    const d = volumeDe(sem, ps[i]) - volumeDe(com, pc[i]);
    assert.ok(Math.abs(d - esperado) < esperado * 0.01, `parte ${i + 1}: saiu ${d.toFixed(2)} mm³, esperado ${esperado.toFixed(2)}`);
  }
});

test('a mesma receita dá a mesma malha (refazer e o histórico), e o 3MF de ida e volta continua fechado', async () => {
  const a = barra(400, 50), b = barra(400, 50);
  const { plano } = dividir(a);
  cortarComPlanos(b, receita(plano));
  assert.equal(a.indices.length, b.indices.length);
  assert.deepEqual(Array.from(a.indices), Array.from(b.indices));
  assert.deepEqual(Array.from(a.posicoes), Array.from(b.posicoes));
  const v = await idaEVolta(a);
  conferirFechada(v, v.objetos.filter((o) => o.nome.startsWith('Barra · ')));
});

test('face pequena demais: a emenda fica sem número e avisa (a peça continua fechada)', () => {
  // 8 × 8 mm de seção: "1-2" com 4 mm de altura e 1,2 mm de parede não cabe
  const m = barra(400, 8);
  const { r } = dividir(m, { biscoito: null });
  conferirFechada(m);
  assert.equal(r.emendas[0].emendas[0].gravado, false);
  assert.ok(r.avisos.some((x) => /sem o número gravado/.test(x)), r.avisos.join(' | '));
});

test('volta para a montagem: as partes nas placas voltam ao lugar da peça; espelhada ou de outro tamanho, não', () => {
  const m = barra(800, 50);
  dividir(m);
  const partes = m.objetos.filter((o) => o.montada);
  assert.equal(partes.length, 3);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const o of partes) for (const q of montados(m, o)) for (let e = 0; e < 3; e++) { lo[e] = Math.min(lo[e], q[e]); hi[e] = Math.max(hi[e], q[e]); }
  const esperado = [[0, 800], [0, 50], [0, 50]];
  for (let e = 0; e < 3; e++) assert.ok(Math.abs(lo[e] - esperado[e][0]) < 1e-3 && Math.abs(hi[e] - esperado[e][1]) < 1e-3, `eixo ${e}: ${lo[e]}..${hi[e]}`);
  // três partes em fila: duas emendas, 1-2 e 2-3
  assert.deepEqual(gruposDeMontagem(m)[0].emendas.map((e) => `${e.a}-${e.b}`), ['1-2', '2-3']);
  // espelhada: não volta
  const o = partes[0];
  const p = m.posicoes;
  const espelho = new Set();
  for (let k = o.primeiroTriangulo * 3; k < (o.primeiroTriangulo + o.numTriangulos) * 3; k++) espelho.add(m.indices[k]);
  const copia = Float32Array.from(p);
  for (const v of espelho) p[v * 3] = -p[v * 3];
  assert.equal(voltaParaMontagem(m, o), null);
  // maior: não volta
  p.set(copia);
  for (const v of espelho) for (let e = 0; e < 3; e++) p[v * 3 + e] *= 1.5;
  assert.equal(voltaParaMontagem(m, o), null);
  p.set(copia);
  assert.ok(voltaParaMontagem(m, o));
});
