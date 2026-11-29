// Modelos coloridos de teste (etapa 1.9 "Cor suave"): GLB com cor por vértice,
// GLB com textura, GLB comprimido (Draco e meshopt), OBJ com cor, OBJ + MTL + imagem
// num .zip e PLY (texto e binário). Tudo gerado aqui, sem arquivos de fora.

import JSZip from 'jszip';
import { esfera } from './gerar-modelos.mjs';
import { gravarPng } from './png.mjs';

// ---------------------------------------------------------------------------
// cores

const BRANCO = [245, 245, 245];
const AZUL = [30, 90, 216];
const CIANO = [40, 200, 230];
const VERMELHO = [230, 60, 60];
const mistura = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));

/**
 * Cor do "boneco degradê" num ponto (mm, Z para cima) da esfera de raio 20 centrada em (0, 0, 20):
 * faixa no equador (|z - 20| < 6) que vai do azul ao ciano em volta, com borda suave de
 * 2 mm até o branco, e uma mancha vermelha suave (bochecha) em cima, na frente.
 */
export function corDegrade(x, y, z) {
  const dz = Math.abs(z - 20);
  const fi = Math.atan2(y, x);
  const faixa = mistura(AZUL, CIANO, (1 + Math.cos(fi)) / 2);
  let c = dz <= 6 ? faixa : dz >= 8 ? BRANCO : mistura(faixa, BRANCO, (dz - 6) / 2);
  // bochecha: em volta de (0, -12, 35), some em ~4 mm
  const d = Math.hypot(x, y + 12, z - 35);
  const peso = Math.exp(-(d * d) / (2 * 2.5 * 2.5));
  if (peso > 0.01) c = mistura(c, VERMELHO, peso);
  return c;
}

/** Esfera (mm, Z para cima) com a cor do degradê em cada vértice. */
export function esferaDegrade(aneis = 48, segmentos = 96) {
  const e = esfera(20, aneis, segmentos);
  const nV = e.posicoes.length / 3;
  const cores = new Uint8Array(nV * 3);
  for (let v = 0; v < nV; v++) {
    const c = corDegrade(e.posicoes[v * 3], e.posicoes[v * 3 + 1], e.posicoes[v * 3 + 2]);
    cores.set(c, v * 3);
  }
  return { ...e, cores };
}

const linear = (c) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };

// ---------------------------------------------------------------------------
// GLB

/** Z para cima em mm -> Y para cima em metros (o contrário do leitor). */
function paraGltf(p) {
  const out = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3) {
    out[i] = p[i] / 1000; out[i + 1] = p[i + 2] / 1000; out[i + 2] = -p[i + 1] / 1000;
  }
  return out;
}

/**
 * Monta um GLB. malhas = [{ posicoes (mm, Z para cima), indices, cores (bytes sRGB, 3/vértice)?,
 * corComo: 'float' | 'byte', uv (2/vértice)?, material }]
 * materiais = [{ fator: [r,g,b,a], textura (índice da imagem) }], imagens = [bytes PNG]
 * nos (opcional) = [{ malha, translation, rotation, scale, children }]
 */
export function montarGlb({ malhas, materiais = [], imagens = [], nos = null, extensoesUsadas = [] }) {
  const pedacos = [];
  let tamanho = 0;
  const views = [], accessors = [];
  const adicionar = (bytes, alvo) => {
    while (tamanho % 4) { pedacos.push(new Uint8Array(1)); tamanho++; }
    const v = { buffer: 0, byteOffset: tamanho, byteLength: bytes.byteLength };
    if (alvo) v.target = alvo;
    views.push(v);
    pedacos.push(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    tamanho += bytes.byteLength;
    return views.length - 1;
  };
  const acessor = (arr, tipo, componente, extra = {}) => {
    const view = adicionar(arr, extra.alvo);
    const comp = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[tipo];
    const a = { bufferView: view, componentType: componente, count: arr.length / comp, type: tipo, ...extra.campos };
    if (tipo === 'VEC3' && extra.minmax) {
      const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < arr.length; i += 3) for (let e = 0; e < 3; e++) { mn[e] = Math.min(mn[e], arr[i + e]); mx[e] = Math.max(mx[e], arr[i + e]); }
      a.min = mn; a.max = mx;
    }
    accessors.push(a);
    return accessors.length - 1;
  };
  const meshes = malhas.map((m) => {
    const attributes = { POSITION: acessor(paraGltf(m.posicoes), 'VEC3', 5126, { alvo: 34962, minmax: true }) };
    if (m.cores) {
      const nV = m.cores.length / 3;
      if (m.corComo === 'byte') {
        const c = new Uint8Array(nV * 4);
        // glTF: cor por vértice em linear; em bytes normalizados
        for (let v = 0; v < nV; v++) { for (let e = 0; e < 3; e++) c[v * 4 + e] = Math.round(linear(m.cores[v * 3 + e]) * 255); c[v * 4 + 3] = 255; }
        attributes.COLOR_0 = acessor(c, 'VEC4', 5121, { alvo: 34962, campos: { normalized: true } });
      } else {
        const c = new Float32Array(nV * 3);
        for (let i = 0; i < c.length; i++) c[i] = linear(m.cores[i]);
        attributes.COLOR_0 = acessor(c, 'VEC3', 5126, { alvo: 34962 });
      }
    }
    if (m.uv) attributes.TEXCOORD_0 = acessor(new Float32Array(m.uv), 'VEC2', 5126, { alvo: 34962 });
    const prim = { attributes, indices: acessor(new Uint32Array(m.indices), 'SCALAR', 5125, { alvo: 34963 }), mode: 4 };
    if (m.material != null) prim.material = m.material;
    return { name: m.nome || 'malha', primitives: [prim] };
  });
  const json = {
    asset: { version: '2.0', generator: 'testes do Fatiador L.Y.K.E' },
    scene: 0,
    scenes: [{ nodes: [] }],
    nodes: [],
    meshes,
    accessors,
    bufferViews: views,
    buffers: [{ byteLength: 0 }],
  };
  if (extensoesUsadas.length) json.extensionsUsed = extensoesUsadas;
  if (nos) {
    json.nodes = nos;
    json.scenes[0].nodes = nos.map((_, i) => i).filter((i) => !nos.some((n) => (n.children || []).includes(i)));
  } else {
    json.nodes = malhas.map((m, i) => ({ mesh: i, name: m.nome || `no${i}` }));
    json.scenes[0].nodes = json.nodes.map((_, i) => i);
  }
  if (materiais.length) {
    json.materials = materiais.map((m) => {
      const pbr = { baseColorFactor: m.fator || [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 };
      if (m.textura != null) pbr.baseColorTexture = { index: m.textura };
      return { name: m.nome || 'material', pbrMetallicRoughness: pbr };
    });
  }
  if (imagens.length) {
    json.images = imagens.map((b) => ({ bufferView: adicionar(b), mimeType: 'image/png' }));
    json.textures = imagens.map((_, i) => ({ source: i, sampler: 0 }));
    json.samplers = [{ wrapS: 33071, wrapT: 33071 }];
  }
  json.buffers[0].byteLength = tamanho;
  return empacotarGlb(json, pedacos, tamanho);
}

export function empacotarGlb(json, pedacos, tamanho) {
  while (tamanho % 4) { pedacos.push(new Uint8Array(1)); tamanho++; }
  let texto = new TextEncoder().encode(JSON.stringify(json));
  const pad = (4 - (texto.length % 4)) % 4;
  if (pad) { const t = new Uint8Array(texto.length + pad).fill(32); t.set(texto); texto = t; }
  const total = 12 + 8 + texto.length + 8 + tamanho;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, texto.length, true); dv.setUint32(16, 0x4e4f534a, true);
  out.set(texto, 20);
  let o = 20 + texto.length;
  dv.setUint32(o, tamanho, true); dv.setUint32(o + 4, 0x004e4942, true);
  o += 8;
  for (const p of pedacos) { out.set(p, o); o += p.length; }
  return out;
}

/** Esfera degradê em GLB com cor por vértice (em float ou em bytes). */
export function glbDegrade({ corComo = 'float' } = {}) {
  const e = esferaDegrade();
  return montarGlb({ malhas: [{ nome: 'boneco', posicoes: e.posicoes, indices: e.indices, cores: e.cores, corComo }] });
}

// ---------------------------------------------------------------------------
// textura: rosto de smile numa imagem 256 × 256

export const COR_FUNDO = [250, 205, 40];
export const COR_OLHO = [20, 20, 20];
export const COR_BOCA = [200, 30, 40];

/** Imagem RGBA do rosto: fundo amarelo, dois olhos pretos e uma boca vermelha. */
export function imagemRosto(L = 256) {
  const px = new Uint8Array(L * L * 4);
  for (let y = 0; y < L; y++) {
    for (let x = 0; x < L; x++) {
      const u = (x + 0.5) / L, v = (y + 0.5) / L; // v = 0 em cima
      let c = COR_FUNDO;
      if (Math.hypot(u - 0.33, v - 0.36) < 0.08 || Math.hypot(u - 0.67, v - 0.36) < 0.08) c = COR_OLHO;
      const r = Math.hypot(u - 0.5, v - 0.5);
      if (v > 0.58 && r > 0.25 && r < 0.32) c = COR_BOCA;
      px.set([...c, 255], (y * L + x) * 4);
    }
  }
  return px;
}

/** Área (fração da imagem) dos olhos e da boca, contada pelos pixels. */
export function fracoesRosto(L = 256) {
  const px = imagemRosto(L);
  let olho = 0, boca = 0;
  for (let i = 0; i < L * L; i++) {
    if (px[i * 4] === COR_OLHO[0]) olho++;
    else if (px[i * 4] === COR_BOCA[0]) boca++;
  }
  return { olho: olho / (L * L), boca: boca / (L * L) };
}

/**
 * Cubo de lado L (mm) com 12 triângulos, cada face com a imagem inteira (u, v de 0 a 1).
 * Vértices separados por face (como os exportadores fazem nas emendas da textura).
 */
export function cuboTexturizado(L = 30) {
  const faces = [
    // [canto, eixo u, eixo v] — v desce na imagem (de cima para baixo da face)
    [[0, L, L], [1, 0, 0], [0, -1, 0]], // cima (z = L): olhando de cima, a imagem fica em pé
    [[0, 0, L], [1, 0, 0], [0, 0, -1]], // frente (y = 0)
    [[L, L, L], [-1, 0, 0], [0, 0, -1]], // trás (y = L)
    [[0, L, L], [0, -1, 0], [0, 0, -1]], // esquerda (x = 0)
    [[L, 0, L], [0, 1, 0], [0, 0, -1]], // direita (x = L)
    [[0, L, 0], [1, 0, 0], [0, -1, 0]], // baixo (z = 0)
  ];
  const pos = [], uv = [], idx = [];
  for (const [o, a, b] of faces) {
    const base = pos.length / 3;
    for (const [s, t] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      pos.push(o[0] + (a[0] * s + b[0] * t) * L, o[1] + (a[1] * s + b[1] * t) * L, o[2] + (a[2] * s + b[2] * t) * L);
      uv.push(s, t);
    }
    // normal para fora: a × b aponta para dentro nestas faces? confere pela ordem
    const nx = a[1] * b[2] - a[2] * b[1], ny = a[2] * b[0] - a[0] * b[2], nz = a[0] * b[1] - a[1] * b[0];
    const cx = o[0] + (a[0] + b[0]) * L / 2 - L / 2, cy = o[1] + (a[1] + b[1]) * L / 2 - L / 2, cz = o[2] + (a[2] + b[2]) * L / 2 - L / 2;
    if (nx * cx + ny * cy + nz * cz > 0) idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    else idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  return { posicoes: new Float32Array(pos), indices: new Uint32Array(idx), uv: new Float32Array(uv) };
}

/** GLB do cubo com a textura do rosto (a imagem é PNG dentro do arquivo). */
export function glbRosto(L = 30) {
  const c = cuboTexturizado(L);
  const png = gravarPng(256, 256, imagemRosto(256));
  return montarGlb({ malhas: [{ nome: 'cubo', posicoes: c.posicoes, indices: c.indices, uv: c.uv, material: 0 }], materiais: [{ fator: [1, 1, 1, 1], textura: 0 }], imagens: [png] });
}

/** Dois objetos (nós) com cores fixas de material, um deles girado e espelhado. */
export function glbDoisMateriais() {
  const e = esfera(10, 12, 24, [0, 0, 10]);
  return montarGlb({
    malhas: [
      { nome: 'vermelha', posicoes: e.posicoes, indices: e.indices, material: 0 },
      { nome: 'verde', posicoes: e.posicoes, indices: e.indices, material: 1 },
    ],
    materiais: [{ fator: [linear(220), linear(40), linear(40), 1] }, { fator: [linear(40), linear(180), linear(60), 1] }],
    nos: [
      { mesh: 0, name: 'Vermelha' },
      { name: 'grupo', translation: [0.03, 0, 0], children: [2] },
      { mesh: 1, name: 'Verde', scale: [-1, 1, 1] },
    ],
  });
}

// ---------------------------------------------------------------------------
// GLB comprimido

/** Esfera degradê comprimida com Draco (usa o codificador do pacote draco3d, só nos testes). */
export async function glbDegradeDraco() {
  const draco3d = (await import('draco3d')).default;
  const enc = await draco3d.createEncoderModule({});
  const e = esferaDegrade();
  const nV = e.posicoes.length / 3;
  const builder = new enc.MeshBuilder();
  const mesh = new enc.Mesh();
  builder.AddFacesToMesh(mesh, e.indices.length / 3, e.indices);
  const pos = paraGltf(e.posicoes);
  const idPos = builder.AddFloatAttributeToMesh(mesh, enc.POSITION, nV, 3, pos);
  const cor = new Float32Array(nV * 3);
  for (let i = 0; i < cor.length; i++) cor[i] = linear(e.cores[i]);
  const idCor = builder.AddFloatAttributeToMesh(mesh, enc.COLOR, nV, 3, cor);
  const encoder = new enc.Encoder();
  encoder.SetAttributeQuantization(enc.POSITION, 16);
  encoder.SetAttributeQuantization(enc.COLOR, 12);
  const saida = new enc.DracoInt8Array();
  const n = encoder.EncodeMeshToDracoBuffer(mesh, saida);
  const dados = new Uint8Array(n);
  for (let i = 0; i < n; i++) dados[i] = saida.GetValue(i) & 255;
  enc.destroy(saida); enc.destroy(encoder); enc.destroy(mesh); enc.destroy(builder);
  const json = {
    asset: { version: '2.0' },
    extensionsUsed: ['KHR_draco_mesh_compression'],
    extensionsRequired: ['KHR_draco_mesh_compression'],
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'boneco' }],
    meshes: [{ primitives: [{
      attributes: { POSITION: 0, COLOR_0: 1 }, indices: 2, mode: 4,
      extensions: { KHR_draco_mesh_compression: { bufferView: 0, attributes: { POSITION: idPos, COLOR_0: idCor } } },
    }] }],
    accessors: [
      { componentType: 5126, count: nV, type: 'VEC3', min: [-0.02, 0, -0.02], max: [0.02, 0.04, 0.02] },
      { componentType: 5126, count: nV, type: 'VEC3' },
      { componentType: 5125, count: e.indices.length, type: 'SCALAR' },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: n }],
    buffers: [{ byteLength: n }],
  };
  return empacotarGlb(json, [dados], n);
}

/** Esfera degradê com os buffers comprimidos pelo meshopt (EXT_meshopt_compression). */
export async function glbDegradeMeshopt() {
  const { MeshoptEncoder } = await import('meshoptimizer');
  await MeshoptEncoder.ready;
  const e = esferaDegrade();
  const nV = e.posicoes.length / 3;
  const pos = paraGltf(e.posicoes);
  const cor = new Uint8Array(nV * 4);
  for (let v = 0; v < nV; v++) { for (let k = 0; k < 3; k++) cor[v * 4 + k] = Math.round(linear(e.cores[v * 3 + k]) * 255); cor[v * 4 + 3] = 255; }
  const idx = new Uint32Array(e.indices);
  const pedacos = [];
  let tam = 0;
  const comprimido = (bytes, count, stride, modo) => {
    const c = MeshoptEncoder.encodeGltfBuffer(bytes, count, stride, modo);
    while (tam % 4) { pedacos.push(new Uint8Array(1)); tam++; }
    const off = tam;
    pedacos.push(c); tam += c.length;
    return { buffer: 0, byteOffset: off, byteLength: c.length };
  };
  const vPos = comprimido(new Uint8Array(pos.buffer), nV, 12, 'ATTRIBUTES');
  const vCor = comprimido(cor, nV, 4, 'ATTRIBUTES');
  const vIdx = comprimido(new Uint8Array(idx.buffer), idx.length, 4, 'TRIANGLES');
  const view = (v, count, stride, mode, extra = {}) => ({ buffer: 1, byteOffset: 0, byteLength: count * stride, ...extra, extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: v.byteOffset, byteLength: v.byteLength, byteStride: stride, mode, count } } });
  const json = {
    asset: { version: '2.0' },
    extensionsUsed: ['EXT_meshopt_compression'],
    extensionsRequired: ['EXT_meshopt_compression'],
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, COLOR_0: 1 }, indices: 2, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: nV, type: 'VEC3', min: [-0.02, 0, -0.02], max: [0.02, 0.04, 0.02] },
      { bufferView: 1, componentType: 5121, normalized: true, count: nV, type: 'VEC4' },
      { bufferView: 2, componentType: 5125, count: idx.length, type: 'SCALAR' },
    ],
    bufferViews: [view(vPos, nV, 12, 'ATTRIBUTES', { byteStride: 12 }), view(vCor, nV, 4, 'ATTRIBUTES', { byteStride: 4 }), view(vIdx, idx.length, 4, 'TRIANGLES')],
    buffers: [{ byteLength: 0 }, { byteLength: nV * 16 + idx.length * 4, extensions: { EXT_meshopt_compression: { fallback: true } } }],
  };
  while (tam % 4) { pedacos.push(new Uint8Array(1)); tam++; }
  json.buffers[0].byteLength = tam;
  return empacotarGlb(json, pedacos, tam);
}

// ---------------------------------------------------------------------------
// OBJ e PLY

/** OBJ da esfera degradê com a cor nos vértices ("v x y z r g b", de 0 a 1). */
export function objDegrade() {
  const e = esferaDegrade(24, 48);
  const l = ['# esfera degradê (teste)', 'o boneco'];
  for (let v = 0; v < e.posicoes.length / 3; v++) {
    l.push(`v ${e.posicoes[v * 3].toFixed(5)} ${e.posicoes[v * 3 + 1].toFixed(5)} ${e.posicoes[v * 3 + 2].toFixed(5)} ${(e.cores[v * 3] / 255).toFixed(5)} ${(e.cores[v * 3 + 1] / 255).toFixed(5)} ${(e.cores[v * 3 + 2] / 255).toFixed(5)}`);
  }
  for (let t = 0; t < e.indices.length; t += 3) l.push(`f ${e.indices[t] + 1} ${e.indices[t + 1] + 1} ${e.indices[t + 2] + 1}`);
  return new TextEncoder().encode(l.join('\n') + '\n');
}

/** Cubo do rosto em OBJ + MTL + PNG, num .zip (como os geradores de IA entregam). */
export async function zipObjRosto(L = 30) {
  const c = cuboTexturizado(L);
  const l = ['mtllib rosto.mtl', 'o cubo'];
  for (let v = 0; v < c.posicoes.length / 3; v++) l.push(`v ${c.posicoes[v * 3]} ${c.posicoes[v * 3 + 1]} ${c.posicoes[v * 3 + 2]}`);
  // OBJ: v = 0 embaixo da imagem
  for (let v = 0; v < c.uv.length / 2; v++) l.push(`vt ${c.uv[v * 2]} ${1 - c.uv[v * 2 + 1]}`);
  l.push('usemtl rosto');
  for (let t = 0; t < c.indices.length; t += 3) {
    const a = c.indices[t] + 1, b = c.indices[t + 1] + 1, d = c.indices[t + 2] + 1;
    l.push(`f ${a}/${a} ${b}/${b} ${d}/${d}`);
  }
  const zip = new JSZip();
  zip.file('modelo/rosto.obj', l.join('\n') + '\n');
  zip.file('modelo/rosto.mtl', 'newmtl rosto\nKd 1.000 1.000 1.000\nmap_Kd -s 1 1 1 textura_rosto.png\n');
  zip.file('modelo/textura_rosto.png', gravarPng(256, 256, imagemRosto(256)));
  return zip.generateAsync({ type: 'uint8array' });
}

/** OBJ com dois materiais de cor fixa (Kd), sem imagem. */
export function objMateriais() {
  return {
    obj: new TextEncoder().encode([
      'mtllib cores.mtl',
      'v 0 0 0', 'v 10 0 0', 'v 10 10 0', 'v 0 10 0', 'v 5 5 8',
      'usemtl base', 'f 1 3 2', 'f 1 4 3',
      'usemtl topo', 'f 1 2 5', 'f 2 3 5', 'f 3 4 5', 'f 4 1 5', '',
    ].join('\n')),
    mtl: new TextEncoder().encode('newmtl base\nKd 0.1 0.1 0.8\nnewmtl topo\nKd 0.9 0.8 0.1\n'),
  };
}

/** PLY da esfera degradê (texto ou binário), com a cor nos vértices. */
export function plyDegrade(formato = 'binary_little_endian') {
  const e = esferaDegrade(24, 48);
  const nV = e.posicoes.length / 3, nF = e.indices.length / 3;
  const cab = `ply\nformat ${formato} 1.0\ncomment teste\nelement vertex ${nV}\nproperty float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nelement face ${nF}\nproperty list uchar int vertex_indices\nend_header\n`;
  if (formato === 'ascii') {
    const l = [];
    for (let v = 0; v < nV; v++) l.push(`${e.posicoes[v * 3]} ${e.posicoes[v * 3 + 1]} ${e.posicoes[v * 3 + 2]} ${e.cores[v * 3]} ${e.cores[v * 3 + 1]} ${e.cores[v * 3 + 2]}`);
    for (let f = 0; f < nF; f++) l.push(`3 ${e.indices[f * 3]} ${e.indices[f * 3 + 1]} ${e.indices[f * 3 + 2]}`);
    return new TextEncoder().encode(cab + l.join('\n') + '\n');
  }
  const le = formato === 'binary_little_endian';
  const c = new TextEncoder().encode(cab);
  const out = new Uint8Array(c.length + nV * 15 + nF * 13);
  out.set(c);
  const dv = new DataView(out.buffer);
  let o = c.length;
  for (let v = 0; v < nV; v++) {
    for (let k = 0; k < 3; k++) { dv.setFloat32(o, e.posicoes[v * 3 + k], le); o += 4; }
    for (let k = 0; k < 3; k++) out[o++] = e.cores[v * 3 + k];
  }
  for (let f = 0; f < nF; f++) {
    out[o++] = 3;
    for (let k = 0; k < 3; k++) { dv.setInt32(o, e.indices[f * 3 + k], le); o += 4; }
  }
  return out;
}

/** Esfera degradê com 1,8 m (como um GLB de IA, que vem sem a medida real). */
export function glbGrande() {
  const e = esferaDegrade(24, 48);
  const p = e.posicoes.map((x) => x * 45);
  return montarGlb({ malhas: [{ nome: 'gigante', posicoes: p, indices: e.indices, cores: e.cores }] });
}

/** Gera os arquivos coloridos (para o teste do navegador e para conferir à mão). */
export async function gerarColoridos() {
  return {
    'degrade.glb': glbDegrade(),
    'degrade-bytes.glb': glbDegrade({ corComo: 'byte' }),
    'rosto.glb': glbRosto(),
    'dois-materiais.glb': glbDoisMateriais(),
    'degrade-draco.glb': await glbDegradeDraco(),
    'degrade-meshopt.glb': await glbDegradeMeshopt(),
    'degrade.obj': objDegrade(),
    'rosto-obj.zip': await zipObjRosto(),
    'degrade.ply': plyDegrade(),
    'grande.glb': glbGrande(),
  };
}
