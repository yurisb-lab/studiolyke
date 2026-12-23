// Etapa 3.3a — cor lida direto da imagem original ao transformar em filamentos: no modelo
// simplificado, o olho e a boca do rosto ficam do tamanho que têm na imagem, mesmo depois de
// mover, girar, mudar o tamanho, espelhar, cortar, copiar ou adicionar a outro modelo. Se a
// peça mudou demais, vale o jeito de antes, com aviso.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import earcut from 'earcut';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { lerGltf } from '../../js/base/io/gltf.js';
import { lerObjColorido } from '../../js/base/io/obj.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { garantirEstrutura, filamentoDaParte, todasAsPartes } from '../../js/base/projeto.js';
import { simplificarMalha } from '../../js/base/simplificar.js';
import { pedacos } from '../../js/base/io/pintura-bambu.js';
import { labDe } from '../../js/base/cor-suave.js';
import { rotacao, escala, espelho, compor, translacao } from '../../js/base/pecas.js';
import { marcarImagem, temImagem } from '../../js/base/lugar-da-imagem.js';
import { coresParaFilamentos, paramsDasCores } from '../../js/oficina/ops/cores-filamentos.js';
import { Superficie } from '../../js/oficina/ops/cores-da-imagem.js';
import { aplicarReceitas, carregarTodas, operacao } from '../../js/oficina/operacoes.js';
import { lerPng } from '../png.mjs';
import * as M from '../modelos-cor.mjs';

await carregarTodas();
await MeshoptSimplifier.ready;
registrarBiblioteca('earcut', earcut);
registrarBiblioteca('meshopt', MeshoptSimplifier);

const PROJETO = JSON.parse(readFileSync(new URL('../../assets/presets/projeto-a1.json', import.meta.url), 'utf8'));
const L = 30;
const ler = { decodificarImagem: lerPng };
const glb = M.glbRosto(L);
const bruta = await lerGltf(glb, { ...ler, soImagem: true });
const imagens = { modelo: bruta };
const FR = M.fracoesRosto();
const RECEITA = { tipo: 'cores-filamentos', params: { imagem: true } };

/** O cubo com o rosto, aberto e simplificado (a imagem só sobra nos cantos dos triângulos). */
async function cubo(alvo = 5000, fonte = 'modelo') {
  let m = garantirEstrutura(await lerGltf(glb, { ...ler, orcamentoTextura: 200000 }));
  assert.equal(m.temImagem, true);
  marcarImagem(m, fonte);
  if (alvo) m = simplificarMalha(MeshoptSimplifier, m, alvo);
  return m;
}

/** Fração da área de cada cor do rosto (fundo, olho, boca), contando a pintura por dentro. */
function fracoes(m, so = null) {
  const alvos = { fundo: M.COR_FUNDO, olho: M.COR_OLHO, boca: M.COR_BOCA };
  const nomeDe = m.filamentos.map((f) => {
    const x = labDe(...[1, 3, 5].map((i) => parseInt(f.cor.slice(i, i + 2), 16)));
    return Object.entries(alvos).map(([n, c]) => { const y = labDe(...c); return [Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]), n]; }).sort((a, b) => a[0] - b[0])[0][1];
  });
  const area = { fundo: 0, olho: 0, boca: 0 };
  let total = 0;
  const P = m.posicoes, I = m.indices, pint = m.pinturaCor;
  const somar = (fil, ax, ay, az, bx, by, bz, cx, cy, cz) => {
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    const a = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    area[nomeDe[fil - 1]] += a; total += a;
  };
  for (const { objeto, parte } of todasAsPartes(m)) {
    if (so && !so.includes(objeto)) continue;
    const corpo = filamentoDaParte(parte, objeto);
    for (let t = parte.primeiroTriangulo; t < parte.primeiroTriangulo + parte.numTriangulos; t++) {
      const v = [0, 1, 2].map((k) => Array.from(P.subarray(I[t * 3 + k] * 3, I[t * 3 + k] * 3 + 3)));
      if (!pint || pint.inicio[t + 1] === pint.inicio[t]) somar(corpo, ...v[0], ...v[1], ...v[2]);
      else assert.ok(pedacos(pint.codigos, pint.inicio[t], pint.inicio[t + 1], v[0], v[1], v[2], (e, ...q) => somar(e || corpo, ...q)) > 0, 'árvore quebrada');
    }
  }
  for (const k in area) area[k] /= total;
  return area;
}

function areaDaMalha(m) {
  const P = m.posicoes, I = m.indices;
  let s = 0;
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3];
    const u = [0, 1, 2].map((e) => P[b + e] - P[a + e]), v = [0, 1, 2].map((e) => P[c + e] - P[a + e]);
    s += 0.5 * Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
  }
  return s;
}

function confere(f, tol = 0.1) {
  assert.ok(Math.abs(f.olho / FR.olho - 1) < tol, `olhos: ${(f.olho * 100).toFixed(2)} % (imagem ${(FR.olho * 100).toFixed(2)} %)`);
  assert.ok(Math.abs(f.boca / FR.boca - 1) < tol, `boca: ${(f.boca * 100).toFixed(2)} % (imagem ${(FR.boca * 100).toFixed(2)} %)`);
}

const com = (m, params = {}, imgs = imagens) => coresParaFilamentos(m, { imagem: true, ...params }, { imagens: imgs });

for (const alvo of [5000, 2000, 300]) {
  test(`cubo com o rosto em ~${alvo} triângulos: olhos e boca do tamanho da imagem`, async (ctx) => {
    const m = await cubo(alvo), antes = m.indices.slice();
    const velho = await cubo(alvo);
    coresParaFilamentos(velho, {});
    const t0 = performance.now();
    const r = com(m);
    ctx.diagnostic(`${antes.length / 3} triângulos: olhos ${(fracoes(m).olho * 100).toFixed(2)} % (antes ${(fracoes(velho).olho * 100).toFixed(2)} %), boca ${(fracoes(m).boca * 100).toFixed(2)} % (antes ${(fracoes(velho).boca * 100).toFixed(2)} %); imagem ${(FR.olho * 100).toFixed(2)} e ${(FR.boca * 100).toFixed(2)} %; ${Math.round(performance.now() - t0)} ms; ${m.pinturaCor.codigos.length} nibbles`);
    assert.equal(r.imagem, true);
    assert.equal(r.cores.length, 3, r.frase);
    assert.deepEqual(r.avisos, []);
    assert.deepEqual(m.indices, antes, 'a malha da peça não muda');
    confere(fracoes(m), alvo === 5000 ? 0.05 : 0.1);
  });
}

test('modelo com os 12 triângulos do arquivo e sem detalhe fino', async () => {
  const m = garantirEstrutura(await lerGltf(glb, { ...ler, orcamentoTextura: 12 }));
  marcarImagem(m);
  com(m);
  confere(fracoes(m), 0.05);
  const n = await cubo(5000);
  com(n, { fino: false });
  const c = n.pinturaCor;
  for (let t = 0; t < n.indices.length / 3; t++) if (c.inicio[t + 1] > c.inicio[t]) assert.equal(c.codigos[c.inicio[t]] & 3, 0, 'sem detalhe fino, o triângulo fica inteiro');
});

test('girar, mudar o tamanho, espelhar, mover (e desfazer) e reabrir dão o mesmo desenho', async () => {
  const c = [15, 15, 15];
  const T = compor(compor(rotacao(0, 37, c), escala([1.5, 0.8, 1.2], c)), translacao([20, -7, 3]));
  const passos = [
    { tipo: 'transformar', params: { objetos: [0], matriz: T } },
    { tipo: 'transformar', params: { objetos: [0], matriz: espelho(0, [100, 0, 0]) } },
  ];
  const m = await cubo(), n = await cubo();
  for (const x of [m, n]) {
    const r = aplicarReceitas(x, [...passos, RECEITA], { imagens });
    assert.deepEqual(r.falhas, []);
  }
  assert.deepEqual(m.pinturaCor.codigos, n.pinturaCor.codigos, 'a mesma receita dá o mesmo resultado');
  assert.ok(m.filamentos.length === 3);
  // desfazer o movimento volta ao lugar de antes
  const d = await cubo();
  const op = operacao('transformar');
  const volta = op.aplicar(d, passos[0].params, { guardarVolta: true }).volta;
  op.desfazer(d, passos[0].params, volta);
  assert.equal(com(d).imagem, true);
  confere(fracoes(d), 0.05);
  // e a peça girada sem esticar guarda a proporção certa
  const g = await cubo();
  aplicarReceitas(g, [{ tipo: 'transformar', params: { objetos: [0], matriz: rotacao(1, 65, c) } }, RECEITA], { imagens });
  confere(fracoes(g), 0.05);
});

test('peça de pé (girada antes de ter lugar na placa) e cortada', async () => {
  // os olhos e a boca não passam pelo corte (z = 14): a área deles é a mesma da peça inteira
  for (const posicao of ['no-lugar', 'deitada']) {
    const m = await cubo();
    const inteira = 6 * L * L;
    const r = aplicarReceitas(m, [
      { tipo: 'por-de-pe', params: { objeto: 0, normal: [0, 1, 0] } },
    ]);
    assert.deepEqual(r.falhas, []);
    const p = m.objetos[0].partes[0].imagem;
    assert.equal(m.objetos[0].matriz, null);
    assert.ok(p.giro, 'o giro ficou guardado');
    const c = aplicarReceitas(m, [{ tipo: 'cortar', params: { planos: [{ origem: [0, 0, 14], normal: [0, 0, 1] }], posicao } }, RECEITA], { imagens });
    assert.deepEqual(c.falhas, []);
    assert.equal(m.objetos.length, 2);
    const f = fracoes(m), total = areaDaMalha(m);
    confere({ olho: (f.olho * total) / inteira, boca: (f.boca * total) / inteira });
  }
});

test('cópias e peças juntas acham a imagem', async () => {
  const m = await cubo();
  const r = aplicarReceitas(m, [
    { tipo: 'pecas', params: { acao: 'duplicar', objetos: [0], copias: 1 } },
    { tipo: 'transformar', params: { objetos: [0], matriz: translacao([-5, 4, 0]) } },
    { tipo: 'organizar', params: { acao: 'juntar', objetos: [0, 1] } },
    RECEITA,
  ], { imagens });
  assert.deepEqual(r.falhas, []);
  assert.equal(m.objetos[0].partes.length, 2);
  confere(fracoes(m), 0.05);
});

test('modelo adicionado usa a imagem do arquivo dele', async () => {
  const m = await cubo(5000), b = await cubo(5000, 'arq-2');
  const r = aplicarReceitas(m, [{ tipo: 'adicionar', params: { chave: 'arq-2', nome: 'b.glb' } }], { anexos: { 'arq-2': b } });
  assert.deepEqual(r.falhas, []);
  assert.deepEqual(m.objetos.map((o) => o.partes[0].imagem.fonte), ['modelo', 'arq-2']);
  // só a imagem de um deles: o outro avisa
  const i = com(m, {}, { modelo: bruta, 'arq-2': null });
  assert.equal(i.avisos.length, 1);
  assert.match(i.avisos[0], /Não achei a imagem original/);
  const n = await cubo(5000);
  aplicarReceitas(n, [{ tipo: 'adicionar', params: { chave: 'arq-2', nome: 'b.glb' } }], { anexos: { 'arq-2': await cubo(5000, 'arq-2') } });
  assert.deepEqual(com(n, {}, { modelo: bruta, 'arq-2': bruta }).avisos, []);
  confere(fracoes(n, [n.objetos[0]]), 0.05);
  confere(fracoes(n, [n.objetos[1]]), 0.05);
});

test('peça que mudou demais: jeito de antes, com aviso', async () => {
  const m = await cubo(), velho = await cubo();
  for (const x of [m, velho]) for (let v = 0; v < x.posicoes.length; v += 3) { x.posicoes[v] += 9 * Math.sin(x.posicoes[v + 2] / 5); x.posicoes[v + 1] *= 1.3; }
  const r = com(m);
  assert.equal(r.imagem, false);
  assert.match(r.avisos[0], /Mudou demais desde o arquivo original/);
  coresParaFilamentos(velho, {});
  assert.deepEqual(m.pinturaCor.codigos, velho.pinturaCor.codigos);
});

test('receita antiga (sem o campo) refaz como antes, mesmo com a imagem à mão', async () => {
  assert.equal(paramsDasCores({}).imagem, false);
  const a = await cubo(), b = await cubo();
  coresParaFilamentos(a, {});
  coresParaFilamentos(b, {}, { imagens });
  assert.deepEqual(a.pinturaCor.codigos, b.pinturaCor.codigos);
});

test('OBJ com imagem no .zip, e o 3MF vai e volta com a mesma pintura', async () => {
  const zip = await JSZip.loadAsync(await M.zipObjRosto(L));
  const arquivos = new Map();
  for (const n of Object.keys(zip.files)) if (!zip.files[n].dir) arquivos.set(n, await zip.file(n).async('uint8array'));
  const obj = arquivos.get('modelo/rosto.obj');
  const b = await lerObjColorido(obj, { ...ler, arquivos, soImagem: true });
  let m = garantirEstrutura(await lerObjColorido(obj, { ...ler, arquivos, orcamentoTextura: 200000 }));
  marcarImagem(m);
  m = simplificarMalha(MeshoptSimplifier, m, 5000);
  assert.ok(temImagem(m));
  assert.equal(com(m, {}, { modelo: b }).imagem, true);
  confere(fracoes(m), 0.05);
  const g = await gravar3mf(m, { modeloProjeto: PROJETO });
  const v = await ler3mf(new Blob(g.pedacos), JSZip);
  assert.ok(!temImagem(v));
  confere(fracoes(v), 0.05);
});

test('a prévia (cópia rasa) não mexe no lugar da peça de verdade', async () => {
  const m = await cubo();
  const copia = { ...m, posicoes: m.posicoes.slice(), objetos: m.objetos.map((o) => ({ ...o, partes: o.partes.map((p) => ({ ...p })) })) };
  aplicarReceitas(copia, [{ tipo: 'transformar', params: { objetos: [0], matriz: translacao([5, 0, 0]) } }]);
  assert.equal(m.objetos[0].partes[0].imagem.c0, null);
  assert.ok(copia.objetos[0].partes[0].imagem.c0);
});

test('a busca acha o mesmo ponto que a força bruta', () => {
  const S = new Superficie(bruta);
  const P = bruta.posicoes, I = bruta.indices;
  let s = 5;
  const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  for (let i = 0; i < 300; i++) {
    // um ponto perto de uma face, com a normal dela
    const f = Math.floor(rnd() * 6), t = f * 2;
    const [a, b, c] = [0, 1, 2].map((k) => I[t * 3 + k] * 3);
    const u = [0, 1, 2].map((e) => P[b + e] - P[a + e]), v = [0, 1, 2].map((e) => P[c + e] - P[a + e]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n), k = rnd(), q = rnd() * (1 - k), h = (rnd() - 0.5) * 2;
    const p = [0, 1, 2].map((e) => P[a + e] + u[e] * k + v[e] * q + (n[e] / l) * h);
    const d = S.achar(...p, n.map((x) => x / l), 3);
    assert.ok(Math.abs(d - Math.abs(h)) < 1e-4, `${d} ≠ ${Math.abs(h)}`);
  }
});
