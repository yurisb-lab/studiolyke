// Etapa 1.9a: abrir modelos coloridos (GLB/glTF, OBJ, PLY) com a cor por canto de triângulo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { MeshoptDecoder } from 'meshoptimizer';
import { lerGltf, carregarDraco } from '../../js/base/io/gltf.js';
import { lerObj, lerObjColorido, lerMtl } from '../../js/base/io/obj.js';
import { lerPly } from '../../js/base/io/ply.js';
import { caixaDaMalha } from '../../js/base/malha.js';
import { aplicarTextura, amostrar } from '../../js/base/textura.js';
import { lerPng, gravarPng } from '../png.mjs';
import * as M from '../modelos-cor.mjs';

const pastaDraco = new URL('../../node_modules/three/examples/jsm/libs/draco/gltf/', import.meta.url);
let draco = null;
const opcoes = {
  decodificarImagem: lerPng,
  obterDraco: async () => draco || (draco = await carregarDraco(readFileSync(new URL('draco_wasm_wrapper.js', pastaDraco), 'utf8'), readFileSync(new URL('draco_decoder.wasm', pastaDraco)))),
  obterMeshopt: async () => { await MeshoptDecoder.ready; return MeshoptDecoder; },
};

const perto = (a, b, tol, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} ≠ ${b} (±${tol})`);

/** Toda aresta aparece exatamente 2 vezes (malha fechada, sem frestas). */
function fechada(m) {
  const arestas = new Map();
  const idx = m.indices;
  const K = 2 ** 26;
  for (let t = 0; t < idx.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = idx[t + k], b = idx[t + ((k + 1) % 3)];
      const c = a < b ? a * K + b : b * K + a;
      arestas.set(c, (arestas.get(c) || 0) + 1);
    }
  }
  for (const n of arestas.values()) if (n !== 2) return false;
  return true;
}

/** Confere a cor de cada canto contra a função de cor do degradê. */
function conferirDegrade(m, tol) {
  const p = m.posicoes, idx = m.indices, c = m.corSuave;
  let pior = 0;
  for (let t = 0; t < idx.length / 3; t++) {
    for (let k = 0; k < 3; k++) {
      const v = idx[t * 3 + k];
      const esperado = M.corDegrade(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]);
      for (let e = 0; e < 3; e++) pior = Math.max(pior, Math.abs(c[t * 9 + k * 3 + e] - esperado[e]));
    }
  }
  assert.ok(pior <= tol, `cor diferente do degradê: ${pior}`);
}

test('GLB com cor por vértice (float): mm, Z para cima, cor de cada canto', async () => {
  const m = await lerGltf(M.glbDegrade(), opcoes);
  const c = caixaDaMalha(m);
  perto(c.tamanho[0], 40, 0.01, 'largura'); perto(c.tamanho[2], 40, 0.01, 'altura');
  perto(c.min[2], 0, 1e-3, 'apoiada');
  assert.equal(m.corSuave.length, m.indices.length * 3);
  assert.ok(fechada(m), 'a esfera deve sair fechada (vértices soldados)');
  conferirDegrade(m, 1);
  assert.equal(m.objetos.length, 1);
  assert.equal(m.objetos[0].nome, 'boneco');
});

test('GLB com cor em bytes normalizados dá a mesma cor', async () => {
  const m = await lerGltf(M.glbDegrade({ corComo: 'byte' }), opcoes);
  conferirDegrade(m, 8); // 8 bits em linear perde um pouco nos escuros
});

test('GLB comprimido com Draco abre com a cor', async () => {
  const m = await lerGltf(await M.glbDegradeDraco(), opcoes);
  const c = caixaDaMalha(m);
  perto(c.tamanho[2], 40, 0.05);
  assert.ok(fechada(m));
  conferirDegrade(m, 6);
});

test('GLB comprimido com meshopt abre com a cor', async () => {
  const m = await lerGltf(await M.glbDegradeMeshopt(), opcoes);
  assert.equal(m.indices.length, M.esferaDegrade().indices.length);
  conferirDegrade(m, 8);
});

test('GLB com dois nós: material de cor fixa, nó filho deslocado e espelhado', async () => {
  const m = await lerGltf(M.glbDoisMateriais(), opcoes);
  assert.deepEqual(m.objetos.map((o) => o.nome), ['Vermelha', 'Verde']);
  const cor = (o) => [...m.corSuave.subarray(o.primeiroTriangulo * 9, o.primeiroTriangulo * 9 + 3)];
  assert.deepEqual(cor(m.objetos[0]), [220, 40, 40]);
  assert.deepEqual(cor(m.objetos[1]), [40, 180, 60]);
  // a verde foi para x = +30 mm
  const p = m.posicoes, o = m.objetos[1];
  let sx = 0;
  for (let t = o.primeiroTriangulo * 3; t < (o.primeiroTriangulo + o.numTriangulos) * 3; t++) sx += p[m.indices[t] * 3];
  perto(sx / (o.numTriangulos * 3), 30, 0.5);
  // espelhada: os triângulos continuam virados para fora (volume positivo)
  let vol = 0;
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => m.indices[t * 3 + k] * 3);
    vol += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  assert.ok(vol > 0, 'o espelhamento deve inverter a ordem dos vértices');
});

test('GLB sem cor nenhuma não cria corSuave', async () => {
  const e = M.esferaDegrade(8, 16);
  const m = await lerGltf(M.montarGlb({ malhas: [{ posicoes: e.posicoes, indices: e.indices }] }), opcoes);
  assert.equal(m.corSuave, null);
});

test('GLB com textura: a superfície é dividida onde a imagem muda e os olhos aparecem', async () => {
  const t0 = performance.now();
  const m = await lerGltf(M.glbRosto(30), opcoes);
  const ms = performance.now() - t0;
  const n = m.indices.length / 3;
  assert.ok(n > 2000, `o cubo de 12 triângulos deveria ser dividido (${n})`);
  assert.ok(fechada(m), 'a divisão não pode abrir frestas');
  // área de cada cor na face de cima ≈ área na imagem
  const fr = M.fracoesRosto();
  const p = m.posicoes, idx = m.indices, c = m.corSuave;
  let areaTotal = 0, olho = 0, boca = 0;
  for (let t = 0; t < n; t++) {
    const [a, b, d] = [0, 1, 2].map((k) => idx[t * 3 + k] * 3);
    if (!(p[a + 2] > 29.99 && p[b + 2] > 29.99 && p[d + 2] > 29.99)) continue; // só a face de cima
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], vx = p[d] - p[a], vy = p[d + 1] - p[a + 1];
    const area = Math.abs(ux * vy - uy * vx) / 2;
    areaTotal += area;
    const media = (e) => (c[t * 9 + e] + c[t * 9 + 3 + e] + c[t * 9 + 6 + e]) / 3;
    if (media(0) < 80 && media(1) < 80) olho += area;
    else if (media(0) > 150 && media(1) < 100) boca += area;
  }
  perto(areaTotal, 900, 0.01, 'face de cima');
  perto(olho / areaTotal, fr.olho, fr.olho * 0.12, 'área dos olhos');
  perto(boca / areaTotal, fr.boca, fr.boca * 0.2, 'área da boca');
  assert.ok(ms < 8000, `demorou ${ms} ms`);
});

test('textura com orçamento pequeno: para no limite e avisa', async () => {
  const m = await lerGltf(M.glbRosto(30), { ...opcoes, orcamentoTextura: 600 });
  assert.ok(m.indices.length / 3 <= 600, `${m.indices.length / 3} triângulos`);
  assert.ok(fechada(m));
  assert.ok(m.avisos.some((a) => /mais detalhe do que cabe/.test(a)));
});

test('amostrar a imagem: bilinear e modos de repetição', () => {
  const px = new Uint8ClampedArray([0, 0, 0, 255, 200, 100, 50, 255]); // 2 × 1
  const tx = { largura: 2, altura: 1, dados: px, repetirS: 'esticar', repetirT: 'esticar' };
  const q = [0, 0, 0];
  amostrar(tx, 0.5, 0.5, q);
  assert.deepEqual(q.map(Math.round), [100, 50, 25]);
  amostrar(tx, -3, 0.5, q);
  assert.deepEqual(q, [0, 0, 0]);
  amostrar({ ...tx, repetirS: 'repetir' }, 1.25, 0.5, q); // = 0,25: primeiro pixel
  assert.deepEqual(q, [0, 0, 0]);
});

test('aplicarTextura mantém as faixas dos objetos em ordem', () => {
  // dois quadrados (objetos), só o segundo com textura que muda
  const pos = new Float32Array([0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0, 20, 0, 0, 30, 0, 0, 30, 10, 0, 20, 10, 0]);
  const idx = new Uint32Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  const uv = new Float32Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]);
  const img = M.imagemRosto(64);
  const r = aplicarTextura({
    posicoes: pos, indices: idx,
    objetos: [{ nome: 'a', primeiroTriangulo: 0, numTriangulos: 2 }, { nome: 'b', primeiroTriangulo: 2, numTriangulos: 2 }],
    cores: new Uint8Array(36).fill(255), tex: new Uint16Array([0, 0, 1, 1]), uv,
    texturas: [{ largura: 64, altura: 64, dados: img, repetirS: 'esticar', repetirT: 'esticar' }],
  });
  assert.equal(r.objetos[0].primeiroTriangulo, 0);
  assert.equal(r.objetos[0].numTriangulos, 2, 'o quadrado sem textura não muda');
  assert.equal(r.objetos[1].primeiroTriangulo, 2);
  assert.equal(r.objetos[1].numTriangulos, r.indices.length / 3 - 2);
  assert.ok(r.objetos[1].numTriangulos > 50);
});

test('OBJ com cor nos vértices', async () => {
  const bytes = M.objDegrade();
  const m = await lerObjColorido(bytes, opcoes);
  assert.ok(m.corSuave);
  conferirDegrade(m, 1);
  // o leitor sem cor continua igual
  const s = lerObj(bytes);
  assert.equal(s.indices.length, m.indices.length);
  assert.ok(!s.corSuave);
});

test('OBJ + MTL + imagem (num .zip): a textura aparece', async () => {
  const zip = await JSZip.loadAsync(await M.zipObjRosto(30));
  const arquivos = new Map();
  for (const nome of Object.keys(zip.files)) if (!zip.files[nome].dir) arquivos.set(nome, await zip.file(nome).async('uint8array'));
  const m = await lerObjColorido(arquivos.get('modelo/rosto.obj'), { ...opcoes, arquivos });
  assert.ok(m.indices.length / 3 > 2000);
  // centro do olho esquerdo na face de cima: u 0,33, v 0,36 -> x 9,9, y 30 - 10,8 (v desce para -y)
  const p = m.posicoes, idx = m.indices, c = m.corSuave;
  let achou = 0;
  for (let t = 0; t < idx.length / 3; t++) {
    for (let k = 0; k < 3; k++) {
      const v = idx[t * 3 + k] * 3;
      if (p[v + 2] > 29.99 && Math.hypot(p[v] - 9.9, p[v + 1] - 19.2) < 1) {
        assert.ok(c[t * 9 + k * 3] < 60, `olho deveria ser preto: ${c[t * 9 + k * 3]}`);
        achou++;
      }
    }
  }
  assert.ok(achou > 0);
});

test('OBJ sem os arquivos do material: abre sem cor e avisa', async () => {
  const zip = await JSZip.loadAsync(await M.zipObjRosto(30));
  const m = await lerObjColorido(await zip.file('modelo/rosto.obj').async('uint8array'), opcoes);
  assert.ok(!m.corSuave);
  assert.ok(m.avisos.some((a) => /não veio junto/.test(a)));
});

test('OBJ com cores de material (Kd), sem imagem', async () => {
  const { obj, mtl } = M.objMateriais();
  const m = await lerObjColorido(obj, { ...opcoes, arquivos: new Map([['cores.mtl', mtl]]) });
  assert.ok(m.corSuave);
  assert.deepEqual([...m.corSuave.subarray(0, 3)], [26, 26, 204]);
  assert.deepEqual([...m.corSuave.subarray(2 * 9, 2 * 9 + 3)], [230, 204, 26]);
  const mats = lerMtl('newmtl a\nKd 0.5 0.5 0.5\nmap_Kd -o 0 0 0 -s 2 2 1 pasta/minha textura.png\n');
  assert.equal(mats.get('a').mapa, 'pasta/minha textura.png');
});

test('PLY binário e em texto, com cor nos vértices', async () => {
  for (const formato of ['binary_little_endian', 'binary_big_endian', 'ascii']) {
    const m = await lerPly(M.plyDegrade(formato), opcoes);
    assert.ok(m.corSuave, formato);
    assert.ok(fechada(m), formato);
    conferirDegrade(m, 1);
  }
});

test('PLY com textura (TextureFile) e coordenadas por canto', async () => {
  const c = M.cuboTexturizado(30);
  const nV = c.posicoes.length / 3, nF = c.indices.length / 3;
  const l = ['ply', 'format ascii 1.0', 'comment TextureFile rosto.png', `element vertex ${nV}`, 'property float x', 'property float y', 'property float z', `element face ${nF}`, 'property list uchar int vertex_indices', 'property list uchar float texcoord', 'end_header'];
  for (let v = 0; v < nV; v++) l.push(`${c.posicoes[v * 3]} ${c.posicoes[v * 3 + 1]} ${c.posicoes[v * 3 + 2]}`);
  for (let f = 0; f < nF; f++) {
    const vs = [0, 1, 2].map((k) => c.indices[f * 3 + k]);
    l.push(`3 ${vs.join(' ')} 6 ${vs.map((v) => `${c.uv[v * 2]} ${1 - c.uv[v * 2 + 1]}`).join(' ')}`);
  }
  const arquivos = new Map([['rosto.png', gravarPng(256, 256, M.imagemRosto(256))]]);
  const m = await lerPly(new TextEncoder().encode(l.join('\n') + '\n'), { ...opcoes, arquivos });
  assert.ok(m.corSuave);
  assert.ok(m.indices.length / 3 > 2000);
});

test('PLY nuvem de pontos explica o problema', async () => {
  const b = new TextEncoder().encode('ply\nformat ascii 1.0\nelement vertex 1\nproperty float x\nproperty float y\nproperty float z\nend_header\n0 0 0\n');
  await assert.rejects(lerPly(b, opcoes), /nuvem de pontos/);
});

test('.gltf (texto) com o .bin e a imagem em arquivos separados', async () => {
  const glb = M.glbRosto(30);
  // desmonta o GLB em .gltf + .bin
  const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  const tj = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + tj)));
  const bin = glb.subarray(20 + tj + 8);
  json.buffers[0].uri = 'dados%20do%20modelo.bin';
  const texto = new TextEncoder().encode(JSON.stringify(json));
  const arquivos = new Map([['pasta/dados do modelo.bin', bin]]);
  const m = await lerGltf(texto, { ...opcoes, arquivos });
  assert.ok(m.indices.length / 3 > 2000 && m.corSuave);
  await assert.rejects(lerGltf(texto, opcoes), /Falta o arquivo "dados do modelo.bin"/);
});
