// Etapa 1.9c: a superfície é dividida na linha da cor e a seleção vira pintura do Bambu,
// camada (incrustação) ou peça recortada, e o 3MF volta igual.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { readFileSync } from 'node:fs';
import earcut from 'earcut';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { lerGltf } from '../../js/base/io/gltf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import * as sel from '../../js/oficina/nucleo/selecao.js';
import * as S from '../../js/oficina/nucleo/selecao-suave.js';
import { criarMalha } from '../../js/base/malha.js';
import { corNoPontoDoTriangulo, labDe } from '../../js/base/cor-suave.js';
import { pintarMalha, dividirNaCor } from '../../js/oficina/ops/pintar.js';
import { operacao } from '../../js/oficina/operacoes.js';
import { lerPng } from '../png.mjs';
import * as M from '../modelos-cor.mjs';
import { carregarTodas } from '../../js/oficina/operacoes.js';

// o código das operações da Oficina vem só quando é usado (etapa 1.12d): aqui, todas
await carregarTodas();

registrarBiblioteca('earcut', earcut);
const abrir = async (glb = M.glbDegrade()) => lerGltf(glb, { decodificarImagem: lerPng });
const perto = (a, b, tol, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} ≠ ${b} (±${tol})`);

function fechada(m) {
  const arestas = new Map();
  const idx = m.indices, K = 2 ** 26;
  for (let t = 0; t < idx.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = idx[t + k], b = idx[t + ((k + 1) % 3)];
      const c = a < b ? a * K + b : b * K + a;
      arestas.set(c, (arestas.get(c) || 0) + 1);
    }
  }
  let ruins = 0;
  for (const n of arestas.values()) if (n !== 2) ruins++;
  return ruins;
}

function volume(m) {
  const p = m.posicoes, idx = m.indices;
  let v = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return v / 6;
}

/** Varinha suave no meio do degradê da faixa, sem "só visível". */
function selecaoDaFaixa(m, tolerancia = 36) {
  const ctx = sel.criarContexto(m);
  const p = m.posicoes, idx = m.indices;
  let melhor = Infinity, tm = 0;
  for (let t = 0; t < idx.length / 3; t++) {
    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < 3; k++) { const v = idx[t * 3 + k] * 3; cx += p[v]; cy += p[v + 1]; cz += p[v + 2]; }
    const d = Math.hypot(cx / 3, cy / 3 + 20, cz / 3 - 20);
    if (d < melhor) { melhor = d; tm = t; }
  }
  const cor = corNoPontoDoTriangulo(m.corSuave, p, idx, tm, 0, -20, 20, [0, 0, 0]);
  return S.varinhaSuave(m, ctx, tm, cor, { tolerancia });
}

/** Área de cada filamento da pintura (mm²). */
function areasPintura(m) {
  const r = m.pinturaCor.resumo;
  const a = new Array(r.partes[0].areas.length).fill(0);
  for (const pt of r.partes) pt.areas.forEach((x, i) => { a[i] += x; });
  return a;
}

test('pintar a seleção suave: divide na linha da cor, sem frestas, com a área exata', async () => {
  const m = await abrir();
  const s = selecaoDaFaixa(m);
  const areaSel = sel.resumir(m, sel.criarContexto(m), s).area;
  const vol0 = volume(m);
  const nAntes = m.indices.length / 3;
  const r = pintarMalha(m, s, { filamento: 0 });
  assert.equal(fechada(m), 0, 'a malha tem que continuar fechada');
  perto(volume(m), vol0, 1e-3, 'volume');
  assert.ok(m.indices.length / 3 > nAntes, 'triângulos divididos');
  assert.ok(r.divididos > 0);
  assert.equal(m.corSuave.length, m.indices.length * 3);
  assert.equal(r.filamento, 2);
  assert.ok(r.novo);
  perto(areasPintura(m)[2], areaSel, 0.01, 'área pintada = área da seleção');
  perto(r.area, areaSel, 0.01);
  // filamento novo com a cor média da faixa (azulada); o corpo (1) com a do resto (clara)
  const c2 = m.filamentos[1].cor, c1 = m.filamentos[0].cor;
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  assert.ok(rgb(c2)[2] > rgb(c2)[0] + 80, c2);
  assert.ok(rgb(c1).every((x) => x > 190), c1);
  // a faixa das partes continua certa
  const o = m.objetos[0];
  assert.equal(o.numTriangulos, m.indices.length / 3);
  assert.equal(o.partes[0].numTriangulos, m.indices.length / 3);
});

test('contorno exato num degradê linear: a pintura acaba na linha da cor', async () => {
  const posicoes = new Float32Array([0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0]);
  const indices = new Uint32Array([0, 1, 2, 0, 2, 3]);
  const m = criarMalha({ posicoes, indices, objetos: null });
  m.corSuave = new Uint8Array(18);
  [0, 1, 2, 0, 2, 3].forEach((v, i) => { const g = Math.round(25.5 * posicoes[v * 3]); m.corSuave.set([g, g, g], i * 3); });
  const ctx = sel.criarContexto(m);
  const s = S.varinhaSuave(m, ctx, 0, [0, 0, 0], { tolerancia: 25 });
  const L0 = labDe(0, 0, 0), L1 = labDe(255, 255, 255);
  const xLinha = (s.regras[0].limite / Math.hypot(L1[0] - L0[0], L1[1] - L0[1], L1[2] - L0[2])) * 10;
  pintarMalha(m, s, { filamento: 3 });
  perto(areasPintura(m)[3], xLinha * 10, 1e-4);
  // todo vértice pintado fica à esquerda da linha
  const p = m.posicoes, idx = m.indices;
  const r = m.pinturaCor;
  for (let t = 0; t < idx.length / 3; t++) {
    if (r.inicio[t + 1] === r.inicio[t]) continue;
    for (let k = 0; k < 3; k++) assert.ok(p[idx[t * 3 + k] * 3] <= xLinha + 1e-5);
  }
});

test('pintar com um filamento que já existe e com a seleção comum (laço/varinha de ângulo)', async () => {
  const m = await abrir();
  const n = m.indices.length / 3;
  const mascara = new Uint8Array(n);
  for (let t = 0; t < 50; t++) mascara[t] = 255;
  const r = pintarMalha(m, mascara, { filamento: 3 });
  assert.equal(r.filamento, 3);
  assert.equal(r.divididos, 0);
  assert.equal(m.indices.length / 3, n, 'sem linha da cor, nada é dividido');
  assert.ok(areasPintura(m)[3] > 0);
  assert.equal(m.filamentos.length, 3);
});

test('a receita "pintar" refaz igual e o 3MF volta com a pintura', async () => {
  const a = await abrir(), b = await abrir();
  const s = selecaoDaFaixa(a);
  const params = { selecao: sel.compactar(s), filamento: 0, nome: 'a faixa' };
  operacao('pintar').aplicar(a, params);
  operacao('pintar').aplicar(b, JSON.parse(JSON.stringify({ ...params, selecao: { ...params.selecao, trechos: params.selecao.trechos ? [...params.selecao.trechos] : undefined, bruto: params.selecao.bruto ? [...params.selecao.bruto] : undefined } }), (k, v) => (k === 'trechos' && v ? Uint32Array.from(v) : k === 'bruto' && v ? Uint8Array.from(v) : v)));
  assert.deepEqual([...a.indices], [...b.indices]);
  assert.deepEqual([...a.pinturaCor.codigos], [...b.pinturaCor.codigos]);
  // 3MF ida e volta
  const modeloProjeto = JSON.parse(readFileSync(new URL('../../assets/presets/projeto-a1.json', import.meta.url), 'utf8'));
  const { pedacos } = await gravar3mf(a, { modeloProjeto });
  const bytes = new Uint8Array(await new Blob(pedacos).arrayBuffer());
  const volta = await ler3mf(bytes, JSZip);
  const { atualizarResumo } = await import('../../js/base/pintura.js');
  atualizarResumo(volta);
  perto(areasPintura(volta)[2], areasPintura(a)[2], 0.01, 'área pintada no 3MF');
  assert.equal(fechada(volta), 0);
  // o 3MF leva a lista de filamentos com a cor nova
  const zip = await JSZip.loadAsync(bytes);
  const cfg = JSON.parse(await zip.file('Metadata/project_settings.config').async('string'));
  assert.equal(cfg.filament_colour.length, 2);
  assert.equal(cfg.filament_colour[1], a.filamentos[1].cor);
});

test('separar (incrustação) uma seleção de cor suave: camada com o contorno exato', async () => {
  const m = await abrir();
  const s = selecaoDaFaixa(m, 36);
  const areaSel = sel.resumir(m, sel.criarContexto(m), s).area;
  const vol0 = volume(m);
  const r = operacao('incrustar').aplicar(m, { selecao: sel.compactar(s), profundidade: 1, completar: false, pintar: { filamento: 0 } });
  const camadas = r.info.camadas;
  assert.equal(camadas.length, 1);
  assert.equal(camadas[0].filamento, 2);
  perto(camadas[0].area, areaSel, areaSel * 0.01, 'área da camada');
  assert.equal(m.objetos[0].partes.length, 2);
  perto(volume(m), vol0, Math.abs(vol0) * 1e-4, 'volume soma o original');
});

test('recortar uma seleção de cor suave: a faixa sai como peça, cortada na linha da cor', async () => {
  const m = await abrir();
  const s = selecaoDaFaixa(m, 36);
  const vol0 = volume(m);
  const r = operacao('recortar').aplicar(m, { selecao: sel.compactar(s), completar: false, posicao: 'no-lugar', pintar: { filamento: 0 } });
  assert.ok(r.info.pecas.length >= 1);
  assert.equal(fechada(m), 0);
  perto(volume(m), vol0, Math.abs(vol0) * 1e-3, 'volume');
});

test('recortar no modelo colorido: completar pela cor não engole a parte toda', async () => {
  const m = await abrir();
  // tolerância no máximo: a cor pega o modelo todo; a seleção fica só com a metade de baixo
  const s = selecaoDaFaixa(m, 100);
  const p = m.posicoes, idx = m.indices;
  for (let t = 0; t < idx.length / 3; t++) {
    let z = 0;
    for (let k = 0; k < 3; k++) z += p[idx[t * 3 + k] * 3 + 2] / 3;
    if (z > 12) s[t] = 0;
  }
  const vol0 = volume(m);
  const r = operacao('recortar').aplicar(m, { selecao: sel.compactar(s), completar: true, posicao: 'no-lugar', pintar: { filamento: 0 } });
  assert.ok(r.info.pecas.length >= 1);
  assert.equal(m.objetos.length, 2, 'corpo + a metade de baixo');
  assert.equal(fechada(m), 0);
  perto(volume(m), vol0, Math.abs(vol0) * 1e-3, 'volume');
  assert.ok(r.info.avisos.some((x) => /uma cor só/.test(x)));
});

test('pronto da etapa: GLB com degradê → seleção pela tolerância → camada no 3MF, que reabre igual', async () => {
  const m = await abrir();
  const s = selecaoDaFaixa(m, 36);
  operacao('incrustar').aplicar(m, { selecao: sel.compactar(s), profundidade: 1, completar: false, pintar: { filamento: 0 } });
  const modeloProjeto = JSON.parse(readFileSync(new URL('../../assets/presets/projeto-a1.json', import.meta.url), 'utf8'));
  const { pedacos } = await gravar3mf(m, { modeloProjeto });
  const bytes = new Uint8Array(await new Blob(pedacos).arrayBuffer());
  const volta = await ler3mf(bytes, JSZip);
  assert.equal(volta.objetos.length, 1);
  assert.deepEqual(volta.objetos[0].partes.map((p) => p.extrusora), m.objetos[0].partes.map((p) => p.extrusora));
  assert.deepEqual(volta.filamentos.map((f) => f.cor), m.filamentos.map((f) => f.cor));
  assert.equal(volta.indices.length, m.indices.length);
  // cada parte fechada e com o mesmo volume
  for (let k = 0; k < 2; k++) {
    const pa = m.objetos[0].partes[k], pb = volta.objetos[0].partes[k];
    const sub = (malha, p) => ({ posicoes: malha.posicoes, indices: malha.indices.subarray(p.primeiroTriangulo * 3, (p.primeiroTriangulo + p.numTriangulos) * 3) });
    assert.equal(fechada(sub(volta, pb)), 0, `parte ${k} fechada`);
    perto(volume(sub(volta, pb)), volume(sub(m, pa)), 1e-3, `volume da parte ${k}`);
  }
});

test('olho da textura do rosto: a varinha pega o olho e a pintura segue o contorno da imagem', async () => {
  const m = await abrir(M.glbRosto(30));
  const ctx = sel.criarContexto(m);
  // centro do olho esquerdo na face de cima: x 9,9, y 19,2, z 30
  const p = m.posicoes, idx = m.indices;
  let tm = -1, melhor = Infinity;
  for (let t = 0; t < idx.length / 3; t++) {
    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < 3; k++) { const v = idx[t * 3 + k] * 3; cx += p[v]; cy += p[v + 1]; cz += p[v + 2]; }
    const d = Math.hypot(cx / 3 - 9.9, cy / 3 - 19.2, cz / 3 - 30);
    if (d < melhor) { melhor = d; tm = t; }
  }
  const s = S.varinhaSuave(m, ctx, tm, [20, 20, 20], { tolerancia: 30 });
  const area = sel.resumir(m, ctx, s).area;
  const esperado = Math.PI * (0.08 * 30) ** 2; // olho de raio 0,08 da imagem (30 mm)
  perto(area, esperado, esperado * 0.12, 'área do olho');
  pintarMalha(m, s, { filamento: 0 });
  assert.equal(fechada(m), 0);
  perto(areasPintura(m)[2], area, 0.01);
});

test('dividir sem cor suave na seleção não muda nada', async () => {
  const m = await abrir();
  const n = m.indices.length;
  const r = dividirNaCor(m, new Uint8Array(n / 3).fill(255));
  assert.equal(m.indices.length, n);
  assert.equal(r.divididos, 0);
});

test('separar com "completar pela cor": a faixa de trás entra antes de pintar', async () => {
  const m = await abrir();
  const s = selecaoDaFaixa(m, 36);
  // só a metade da frente (como "só faces visíveis" faria)
  const p = m.posicoes, idx = m.indices;
  for (let t = 0; t < s.length; t++) if (s[t] && p[idx[t * 3] * 3 + 1] > 0) s[t] = 0;
  const meia = sel.resumir(m, sel.criarContexto(m), s).area;
  const r = operacao('incrustar').aplicar(m, { selecao: sel.compactar(s), profundidade: 1, completar: true, pintar: { filamento: 0 } });
  assert.ok(r.info.camadas[0].area > meia * 1.8, `${r.info.camadas[0].area} x ${meia}`);
});
