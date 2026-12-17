// Etapa 1.8 — separar por cor (incrustação): camada e corpo fechados, volume que
// soma o original, contorno exato da pintura fina, borda, suavizar, juntar cores,
// direção por eixo, peça fina, casca solta, receita, 3MF ida e volta e o smile.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import earcut from 'earcut';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { incrustar, incrustarMalha, opcoesDaReceita, ErroIncrustacao } from '../../js/oficina/ops/incrustar.js';
import { aplicarReceitas } from '../../js/oficina/operacoes.js';
import { criarMalha } from '../../js/base/malha.js';
import { atualizarResumo, corSimples } from '../../js/base/pintura.js';
import { analisar } from '../../js/base/io/pintura-bambu.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import * as S from '../../js/oficina/nucleo/selecao.js';
import { cilindro, esferaFechada as esfera, pintada, corDoRosto } from '../modelos-recorte.mjs';
import { carregarTodas } from '../../js/oficina/operacoes.js';

// o código das operações da Oficina vem só quando é usado (etapa 1.12d): aqui, todas
await carregarTodas();

registrarBiblioteca('earcut', earcut);
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SMILE = join(RAIZ, 'testes', 'modelos', 'boneco_smile_conectores.3mf');

// ---------- conferências ----------

const partesDe = (m) => m.objetos.flatMap((o) => o.partes);

/** Cada parte é fechada: cada lado aparece uma vez em cada sentido. */
function conferirFechada(m, partes = partesDe(m)) {
  for (const p of partes) {
    const lados = new Map();
    for (let t = p.primeiroTriangulo; t < p.primeiroTriangulo + p.numTriangulos; t++) {
      for (let e = 0; e < 3; e++) {
        const k = `${m.indices[t * 3 + e]},${m.indices[t * 3 + (e + 1) % 3]}`;
        lados.set(k, (lados.get(k) || 0) + 1);
      }
    }
    for (const [k, n] of lados) {
      const [a, b] = k.split(',');
      assert.equal(n, 1, `"${p.nome}": lado ${k} aparece ${n} vezes no mesmo sentido`);
      assert.equal(lados.get(`${b},${a}`), 1, `"${p.nome}": lado ${k} sem o par (a malha tem furo)`);
    }
  }
}

function volume(m, p) {
  const P = m.posicoes, idx = m.indices;
  let v = 0;
  for (let t = p.primeiroTriangulo; t < p.primeiroTriangulo + p.numTriangulos; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    v += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]);
  }
  return v / 6;
}
const volumeTotal = (m) => partesDe(m).reduce((s, p) => s + volume(m, p), 0);

/** Área de cada filamento na superfície de uma parte (pintura fina incluída). */
function areasDaParte(m, p) {
  const fil = p.extrusora;
  const P = m.posicoes, idx = m.indices, cor = m.pinturaCor;
  const areas = {};
  for (let t = p.primeiroTriangulo; t < p.primeiroTriangulo + p.numTriangulos; t++) {
    const Q = [0, 1, 2].map((q) => [P[idx[t * 3 + q] * 3], P[idx[t * 3 + q] * 3 + 1], P[idx[t * 3 + q] * 3 + 2]]);
    const u = [Q[1][0] - Q[0][0], Q[1][1] - Q[0][1], Q[1][2] - Q[0][2]], v = [Q[2][0] - Q[0][0], Q[2][1] - Q[0][1], Q[2][2] - Q[0][2]];
    const a = 0.5 * Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
    const e = cor ? corSimples(cor, t) : 0;
    if (e === -1) {
      const an = analisar(cor.codigos, cor.inicio[t], cor.inicio[t + 1]);
      for (let s = 0; s < an.areas.length; s++) if (an.areas[s] > 0) { const f = s || fil; areas[f] = (areas[f] || 0) + a * an.areas[s]; }
    } else { const f = e || fil; areas[f] = (areas[f] || 0) + a; }
  }
  return areas;
}

function selecionarCor(m, F, perto = null) {
  const ctx = S.criarContexto(m);
  let semente = -1, melhor = Infinity;
  for (let t = 0; t < m.indices.length / 3; t++) {
    const e = corSimples(m.pinturaCor, t);
    const tem = e === F || (e === -1 && analisar(m.pinturaCor.codigos, m.pinturaCor.inicio[t], m.pinturaCor.inicio[t + 1]).areas[F] > 0);
    if (!tem) continue;
    if (!perto) { semente = t; break; }
    const c = [0, 1, 2].map((e2) => (m.posicoes[m.indices[t * 3] * 3 + e2] + m.posicoes[m.indices[t * 3 + 1] * 3 + e2] + m.posicoes[m.indices[t * 3 + 2] * 3 + e2]) / 3);
    const d = Math.hypot(c[0] - perto[0], c[1] - perto[1], c[2] - perto[2]);
    if (d < melhor) { melhor = d; semente = t; }
  }
  return S.varinha(m, ctx, semente, { modo: 'cor', cor: F, contiguo: true });
}

const rosto = () => pintada(esfera(20, 160, 110), corDoRosto, 4, 4);
const olhoEmCima = (geo = cilindro(6, 40, 48, 40)) => pintada(geo, (x, y, z) => (z > 39.9 && Math.hypot(x - 2, y) < 2.5 ? 2 : 0), 5);

// ---------- básico ----------

test('olho pintado em cima: camada de 1 mm, corpo com rebaixo, tudo fechado e o volume soma', () => {
  const m = olhoEmCima();
  const v0 = volumeTotal(m);
  const area0 = m.pinturaCor.resumo.partes[0].areas[2];
  const r = incrustarMalha(m, selecionarCor(m, 2), {});
  assert.equal(m.objetos.length, 1, 'continua um objeto só');
  const [corpo, camada] = m.objetos[0].partes;
  assert.equal(m.objetos[0].partes.length, 2);
  assert.equal(camada.extrusora, 2);
  assert.equal(corpo.extrusora == null ? m.objetos[0].extrusora : corpo.extrusora, 1);
  conferirFechada(m);
  assert.ok(Math.abs(volumeTotal(m) - v0) < v0 * 1e-9, 'corpo + camada = original');
  // face plana: volume da camada = área × profundidade
  assert.ok(Math.abs(volume(m, camada) - area0 * 1) < 1e-6 * area0, `volume da camada ${volume(m, camada)} vs ${area0}`);
  assert.ok(Math.abs(r.camadas[0].area - area0) < 1e-6 * area0, 'a camada tem exatamente a área pintada');
  // o corpo ficou sem a cor 2 (só o rebaixo); a camada sai lisa, sem pintura
  const ac = areasDaParte(m, { ...corpo, extrusora: 1 });
  assert.ok(!ac[2], 'o corpo não tem mais a cor 2');
  for (let t = camada.primeiroTriangulo; t < camada.primeiroTriangulo + camada.numTriangulos; t++) {
    assert.equal(m.pinturaCor.inicio[t + 1] - m.pinturaCor.inicio[t], 0, 'a camada não leva pintura');
  }
  assert.deepEqual(r.avisos, []);
});

test('faixa pintada na lateral curva (pela peça): camada fechada, profundidade cheia, volume soma', () => {
  const m = pintada(cilindro(6, 40, 48, 40), (x, y, z) => (z > 15 && z < 20 + 2 * Math.sin(Math.atan2(y, x) * 2) ? 2 : 0), 4);
  const v0 = volumeTotal(m);
  const r = incrustarMalha(m, selecionarCor(m, 2), { profundidade: 1.2 });
  conferirFechada(m);
  assert.ok(Math.abs(volumeTotal(m) - v0) < v0 * 1e-9);
  assert.ok(Math.abs(r.camadas[0].profundidadeMinima - 1.2) < 1e-9);
  assert.deepEqual(r.avisos, []);
  // a camada tem a espessura certa: volume ≈ área × 1,2 (um pouco menos, a curva fecha para dentro)
  const v = r.camadas[0].volume, a = r.camadas[0].area;
  assert.ok(v < a * 1.2 && v > a * 1.2 * 0.85, `volume ${v} para área ${a}`);
});

// ---------- o teste do smile (rosto pintado) ----------

test('rosto do smile: cada olho vira camada sozinho, o sorriso sai com o contorno exato e o branco fica só com o rebaixo', () => {
  const m = rosto();
  const v0 = volumeTotal(m);
  const a0 = m.pinturaCor.resumo.partes[0].areas;
  const t0 = performance.now();
  const r = incrustarMalha(m, null, {});
  const s = (performance.now() - t0) / 1000;
  console.log(`  rosto (${m.indices.length / 3} triângulos): ${s.toFixed(2)} s`);
  conferirFechada(m);
  assert.ok(Math.abs(volumeTotal(m) - v0) < v0 * 1e-9);
  const partes = m.objetos[0].partes;
  assert.deepEqual(partes.map((p) => p.extrusora), [4, 2, 3], 'corpo branco, olhos (2) e sorriso (3)');
  // contorno exato: a área de cima de cada camada é a área pintada, até a última casa
  const olhos = r.camadas.find((c) => c.filamento === 2), sorriso = r.camadas.find((c) => c.filamento === 3);
  assert.ok(Math.abs(olhos.area - a0[2]) < a0[2] * 1e-9, `olhos ${olhos.area} vs ${a0[2]}`);
  assert.ok(Math.abs(sorriso.area - a0[3]) < a0[3] * 1e-9, `sorriso ${sorriso.area} vs ${a0[3]}`);
  // o branco ficou sem nenhuma pintura (só o rebaixo)
  const ab = areasDaParte(m, partes[0]);
  assert.deepEqual(Object.keys(ab), ['4']);
  // cada olho é um pedaço separado da camada 2
  const camadaOlhos = partes[1];
  const sub = criarMalha({ posicoes: m.posicoes, indices: m.indices.slice(camadaOlhos.primeiroTriangulo * 3, (camadaOlhos.primeiroTriangulo + camadaOlhos.numTriangulos) * 3), objetos: [{ nome: 'x', primeiroTriangulo: 0, numTriangulos: camadaOlhos.numTriangulos }] });
  const casca = S.varinha(sub, S.criarContexto(sub), 0, { modo: 'casca' });
  const n = casca.reduce((k, v) => k + (v ? 1 : 0), 0);
  assert.ok(n > 0 && n < camadaOlhos.numTriangulos, 'os dois olhos são cascas separadas');
  assert.deepEqual(r.avisos, []);
});

test('só um olho selecionado: só ele vira camada', () => {
  const m = rosto();
  const sel = selecionarCor(m, 2, [6, -18, 25]);
  const r = incrustarMalha(m, sel, {});
  conferirFechada(m);
  assert.equal(r.camadas.length, 1);
  const a0 = rosto().pinturaCor.resumo.partes[0].areas[2];
  assert.ok(Math.abs(r.camadas[0].area - a0 / 2) < a0 * 0.02, 'metade da área dos olhos');
  // o outro olho continua pintado no corpo
  const ab = areasDaParte(m, m.objetos[0].partes[0]);
  assert.ok(ab[2] > 0 && Math.abs(ab[2] - a0 / 2) < a0 * 0.02);
});

test('juntar cores: olhos e sorriso viram UMA camada, no filamento da cor selecionada', () => {
  const m = rosto();
  const a0 = m.pinturaCor.resumo.partes[0].areas;
  const r = incrustarMalha(m, null, { juntar: [2, 3] });
  conferirFechada(m);
  assert.equal(r.camadas.length, 1);
  assert.ok(Math.abs(r.camadas[0].area - (a0[2] + a0[3])) < 1e-6 * (a0[2] + a0[3]));
  // com seleção: a cor principal da seleção leva a outra junto (completando pela cor)
  const m2 = rosto();
  const r2 = incrustarMalha(m2, selecionarCor(m2, 3), { juntar: [2] });
  assert.equal(r2.camadas.length, 1);
  assert.equal(r2.camadas[0].filamento, 3);
  conferirFechada(m2);
});

// ---------- borda, suavizar e direção ----------

test('borda: + engorda, − afina; suavizar alisa sem abrir a malha', () => {
  const base = incrustarMalha(olhoEmCima(), null, {}).camadas[0].area; // π·2,5² ≈ 19,6
  const mais = olhoEmCima(), menos = olhoEmCima(), liso = olhoEmCima();
  const vMais = volumeTotal(mais);
  const aMais = incrustarMalha(mais, null, { borda: 0.5 }).camadas[0].area;
  const aMenos = incrustarMalha(menos, null, { borda: -0.5 }).camadas[0].area;
  const aLiso = incrustarMalha(liso, null, { suavizar: 2 }).camadas[0].area;
  // raio 3 e raio 2 (a distância pela malha é um pouco maior que a reta)
  assert.ok(aMais > base * 1.25 && aMais < Math.PI * 9 * 1.05, `borda +0,5: ${aMais}`);
  assert.ok(aMenos < base * 0.8 && aMenos > Math.PI * 4 * 0.85, `borda −0,5: ${aMenos}`);
  assert.ok(Math.abs(aLiso - base) < base * 0.15, `suavizada: ${aLiso}`);
  for (const m of [mais, menos, liso]) conferirFechada(m);
  assert.ok(Math.abs(volumeTotal(mais) - vMais) < vMais * 1e-9);
  // afinar demais: a camada some e o app explica
  assert.throws(() => incrustarMalha(olhoEmCima(), null, { borda: -1, suavizar: 2 }), /sumiu|fino demais/);
});

test('direção por eixo Z na face de cima; eixo X numa face que não olha para ele explica', () => {
  const m = olhoEmCima();
  incrustarMalha(m, null, { direcao: 'z' });
  conferirFechada(m);
  assert.throws(() => incrustarMalha(olhoEmCima(), null, { direcao: 'x' }), (e) => e instanceof ErroIncrustacao && /eixo X/.test(e.message));
});

test('peça fina (placa de 2 mm): a camada não passa do fundo mínimo de 0,8 mm e avisa', () => {
  const m = pintada(cilindro(15, 2, 64, 2), (x, y, z) => (z > 1.9 && Math.hypot(x, y) < 6 ? 2 : 0), 4);
  const v0 = volumeTotal(m);
  const r = incrustarMalha(m, null, { profundidade: 1.5 });
  conferirFechada(m);
  assert.ok(Math.abs(volumeTotal(m) - v0) < v0 * 1e-9);
  assert.ok(r.camadas[0].profundidadeMinima <= 1.2 + 1e-9, `profundidade ${r.camadas[0].profundidadeMinima}`);
  // o fundo fica a 0,8 mm (ou mais) da mesa
  const camada = m.objetos[0].partes[1];
  let zMin = Infinity;
  for (let t = camada.primeiroTriangulo * 3; t < (camada.primeiroTriangulo + camada.numTriangulos) * 3; t++) zMin = Math.min(zMin, m.posicoes[m.indices[t] * 3 + 2]);
  assert.ok(zMin >= 0.8 - 1e-9, `fundo da camada em z = ${zMin}`);
  assert.ok(r.avisos.some((a) => /mais rasa/.test(a)), 'avisa que ficou mais rasa');
});

// ---------- casca solta e seleção na cor do corpo ----------

test('olho que já é uma casca solta (toda de uma cor) vira a parte daquela cor sem afundar nada', () => {
  const cabeca = esfera(20, 64, 40), olho = esfera(2, 24, 12, null, [0, -25, 20]);
  const nv = cabeca.posicoes.length / 3;
  const pos = new Float64Array(cabeca.posicoes.length + olho.posicoes.length);
  pos.set(cabeca.posicoes); pos.set(olho.posicoes, cabeca.posicoes.length);
  const idx = new Uint32Array(cabeca.indices.length + olho.indices.length);
  idx.set(cabeca.indices);
  for (let i = 0; i < olho.indices.length; i++) idx[cabeca.indices.length + i] = olho.indices[i] + nv;
  const m = pintada({ posicoes: pos, indices: idx }, (x, y, z) => (Math.hypot(x, y + 25, z - 20) < 2.01 ? 2 : 0), 0, 4);
  const v0 = volumeTotal(m);
  const r = incrustarMalha(m, null, {});
  conferirFechada(m);
  const [corpo, camada] = m.objetos[0].partes;
  assert.equal(camada.numTriangulos, olho.indices.length / 3, 'o olho vai inteiro, sem fundo nem paredes');
  assert.equal(corpo.numTriangulos, cabeca.indices.length / 3, 'a cabeça não muda');
  assert.ok(Math.abs(volumeTotal(m) - v0) < 1e-9 * v0);
  assert.equal(r.camadas[0].filamento, 2);
});

test('seleção na cor do próprio corpo (peça sem pintura): a camada vai para o filamento escolhido', () => {
  const m = pintada(cilindro(10, 4, 48, 4), () => 0, 0, 1);
  m.pinturaCor = null;
  const sel = new Uint8Array(m.indices.length / 3);
  for (let t = 0; t < sel.length; t++) {
    let z = 0;
    for (let q = 0; q < 3; q++) z += m.posicoes[m.indices[t * 3 + q] * 3 + 2];
    if (z / 3 > 3.99) sel[t] = 255;
  }
  const r = incrustarMalha(m, sel, { filamento: 3, direcao: 'z' });
  conferirFechada(m);
  assert.equal(r.camadas[0].filamento, 3);
  assert.equal(m.objetos[0].partes[1].extrusora, 3);
  assert.ok(Math.abs(r.camadas[0].volume - 0.5 * 48 * 100 * Math.sin((2 * Math.PI) / 48)) < 1e-6, "disco de 1 mm");
});

test('seleção na cor da peça (o sorriso branco no corpo branco): o app sabe que precisa perguntar o filamento, e o rótulo diz qual foi', () => {
  // peça branca (filamento 1), sem pintura, num projeto de 3 filamentos
  const m = pintada(cilindro(10, 4, 48, 4), (x, y, z) => (z > 3.99 && x > 0 ? 2 : 0), 0, 1);
  const ctx = S.criarContexto(m);
  const nTri = m.indices.length / 3;
  const zMedio = (t) => [0, 1, 2].reduce((z, q) => z + m.posicoes[m.indices[t * 3 + q] * 3 + 2], 0) / 3;
  const xMedio = (t) => [0, 1, 2].reduce((x, q) => x + m.posicoes[m.indices[t * 3 + q] * 3], 0) / 3;
  // só o lado de baixo (branco, como a peça): precisa de outro filamento
  const branca = new Uint8Array(nTri);
  for (let t = 0; t < nTri; t++) if (zMedio(t) < 0.01) branca[t] = 255;
  const corpo = S.soCorDoCorpo(m, ctx, branca);
  assert.deepEqual([...corpo], [1]);
  assert.deepEqual(S.filamentosParaCamada(m, corpo).map((f) => [f.n, f.cor]), [[2, '#1B2A6B'], [3, '#1A1A1A']]);
  // a parte pintada de azul (cor 2) por cima: já tem a cor dela, não pergunta
  const azul = new Uint8Array(nTri);
  for (let t = 0; t < nTri; t++) if (zMedio(t) > 3.99 && xMedio(t) > 1) azul[t] = 255;
  assert.equal(S.soCorDoCorpo(m, ctx, azul), null);
  // modelo sem lista de filamentos (STL): os 4 da A1, menos o da peça
  const stl = pintada(cilindro(10, 4, 48, 4), () => 0, 0, 1);
  stl.filamentos = null;
  assert.deepEqual(S.filamentosParaCamada(stl, new Set([1])).map((f) => f.n), [2, 3, 4]);
  // a receita guarda o filamento escolhido e o histórico mostra
  assert.match(incrustar.rotulo({ nome: 'a cor 4 de Boneco Smile › BRANCO', filamento: 2 }), /a cor 4 de Boneco Smile › BRANCO, 1 mm \(camada no filamento 2\)/);
  assert.doesNotMatch(incrustar.rotulo({ nome: 'o olho' }), /camada no filamento/);
});

test('mensagens claras: sem cor para separar, peça toda da cor', () => {
  const lisa = pintada(cilindro(), () => 0);
  assert.throws(() => incrustarMalha(lisa, null, {}), /não tem pintura/);
  const toda = pintada(cilindro(), () => 2);
  assert.throws(() => incrustarMalha(toda, null, {}), /todo dessa cor/);
});

// ---------- receita, histórico e 3MF ----------

test('a receita refaz igual, tem rótulo e passa pelo histórico', () => {
  const a = rosto(), b = rosto();
  const params = { selecao: S.compactar(selecionarCor(a, 3)), profundidade: 1.2, borda: 0.2, suavizar: 1, nome: 'o sorriso' };
  incrustar.aplicar(a, params);
  const r = aplicarReceitas(b, [{ tipo: 'incrustar', params }]);
  assert.deepEqual(r.falhas, []);
  assert.deepEqual([...a.indices], [...b.indices]);
  assert.deepEqual([...a.posicoes], [...b.posicoes]);
  assert.match(incrustar.rotulo(params), /Separar por cor: o sorriso, 1,2 mm \(borda \+0,2 mm, suavizada leve\)/);
  assert.match(incrustar.rotulo({ todas: true }), /todas as cores, 1 mm/);
  assert.deepEqual(opcoesDaReceita({ profundidade: 9, borda: -5, suavizar: 7, juntar: ['2', 40] }), {
    todas: false, profundidade: 3, direcao: 'normais', borda: -1, suavizar: 0, juntar: [2], completar: true, filamento: 0,
  });
});

test('3MF: exporta, reabre com as partes e os filamentos, cada parte fechada e o volume igual', async () => {
  const m = rosto();
  incrustarMalha(m, null, {});
  const { pedacos: zip } = await gravar3mf(m);
  const bytes = new Uint8Array(zip.reduce((s, p) => s + p.length, 0));
  let o = 0; for (const p of zip) { bytes.set(p, o); o += p.length; }
  const v = await ler3mf(bytes, JSZip);
  assert.equal(v.objetos.length, 1);
  assert.deepEqual(v.objetos[0].partes.map((p) => p.extrusora), [4, 2, 3]);
  assert.deepEqual(v.objetos[0].partes.map((p) => p.nome), ['Perna', 'Perna · cor 2', 'Perna · cor 3']);
  conferirFechada(v);
  partesDe(m).forEach((p, i) => assert.ok(Math.abs(volume(m, p) - volume(v, partesDe(v)[i])) < 1e-2, `parte ${i}`));
});

// ---------- o smile de verdade ----------

test('smile: "separar todas as cores" nos tênis (malha com cascas que se cruzam e textura miúda)', { skip: !existsSync(SMILE) }, async () => {
  const m = await ler3mf(readFileSync(SMILE), JSZip);
  atualizarResumo(m);
  const antes = m.objetos.map((o) => o.partes.map((p) => volume(m, p)));
  const n0 = m.objetos.length;
  const t0 = performance.now();
  const r = incrustarMalha(m, null, {});
  const s = (performance.now() - t0) / 1000;
  console.log(`  smile, tênis: ${s.toFixed(1)} s, ${r.camadas.map((c) => `${c.nome} (${Math.round(c.area)} mm², ${Math.round(c.volume)} mm³)`).join(', ')}; ${r.avisos.length} aviso(s)`);
  assert.ok(s < 60, 'não demora demais');
  assert.equal(m.objetos.length, n0, 'nenhum objeto novo: as camadas são partes');
  assert.deepEqual(r.camadas.map((c) => c.nome), ['Tênis esquerdo · cor 2', 'Tênis direito · cor 2']);
  for (const i of [2, 3]) {
    const o = m.objetos[i];
    assert.equal(o.partes.length, 2);
    assert.equal(o.partes[1].extrusora, 2);
    conferirFechada(m, o.partes);
    const soma = o.partes.reduce((k, p) => k + volume(m, p), 0);
    assert.ok(Math.abs(soma - antes[i][0]) < antes[i][0] * 1e-6, `volume do ${o.nome}`);
    assert.ok(!areasDaParte(m, o.partes[0])[2], 'o tênis branco ficou sem o azul');
  }
  // os outros objetos não mudaram
  antes.forEach((vs, i) => { if (i !== 2 && i !== 3) assert.ok(Math.abs(volume(m, m.objetos[i].partes[0]) - vs[0]) < 1e-6); });
});
