// Leitor de glTF 2.0 (.glb e .gltf) direto para a malha compacta, com a cor:
// cor por vértice (COLOR_0), cor do material (baseColorFactor) e textura
// (baseColorTexture). Escrito do zero, sem biblioteca, para não duplicar a malha.
//
// Também lê arquivos comprimidos: KHR_draco_mesh_compression (decodificador Draco,
// Apache 2.0, carregado só quando precisa), EXT_meshopt_compression (meshoptimizer,
// MIT) e KHR_mesh_quantization (números inteiros: é só ler).
//
// glTF é em metros, com Y para cima. A malha do app é em mm, com Z para cima:
// (x, y, z) -> (x, -z, y) × 1000. A frente do glTF (+Z) fica virada para -Y,
// a frente do Bambu Studio.

import { Soldador, ArrayCrescente, criarMalha } from '../malha.js';
import { paraSrgb } from '../cor-suave.js';
import { aplicarTextura, tipoDaImagem } from '../textura.js';

const TIPOS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const MM_POR_METRO = 1000;

/**
 * entrada: ArrayBuffer/Uint8Array do .glb ou .gltf
 * opcoes = {
 *   arquivos: Map nome -> Uint8Array (.bin e imagens de um .gltf, vindos de um .zip)
 *   decodificarImagem(bytes, tipo) -> Promise<{ largura, altura, dados }>
 *   obterDraco() -> Promise<módulo Draco>     obterMeshopt() -> Promise<MeshoptDecoder>
 *   orcamentoTextura: triângulos máximos depois de dividir pela textura
 *   aoProgresso(f)
 *   soImagem: não divide nem lê a cor; devolve o que cores-da-imagem.js usa (3.3a):
 *             { posicoes, indices, cores, tex, uv, texturas }, ou null (sem imagem)
 * }
 */
export async function lerGltf(entrada, opcoes = {}) {
  const bytes = entrada instanceof Uint8Array ? entrada : new Uint8Array(entrada);
  const avisos = [];
  const { json, bin } = separar(bytes);
  if (!json.asset || !/^2/.test(String(json.asset.version || ''))) {
    throw new Error('Este glTF não é da versão 2.0 (a única que o app lê).');
  }
  const exigidas = (json.extensionsRequired || []).filter((e) => !['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_mesh_quantization', 'KHR_texture_transform', 'KHR_materials_unlit', 'EXT_texture_webp', 'KHR_materials_pbrSpecularGlossiness'].includes(e));
  if (exigidas.length) throw new Error(`O arquivo usa recursos que o app ainda não lê: ${exigidas.join(', ')}.`);
  const progresso = opcoes.aoProgresso || (() => {});

  // buffers
  const buffers = (json.buffers || []).map((b, i) => {
    const fallback = b.extensions && b.extensions.EXT_meshopt_compression && b.extensions.EXT_meshopt_compression.fallback;
    if (b.uri == null && fallback) return null; // só a reserva do meshopt (os dados vêm comprimidos)
    if (b.uri == null) {
      if (!bin) throw new Error(`O buffer ${i} do glTF não foi encontrado.`);
      return bin;
    }
    const dados = dadosDaUri(b.uri, opcoes.arquivos);
    if (!dados) {
      if (b.extensions && b.extensions.EXT_meshopt_compression && b.extensions.EXT_meshopt_compression.fallback) return null;
      throw new Error(`Falta o arquivo "${decodeURIComponent(b.uri)}" do glTF. Abra o .zip com todos os arquivos (ou o .glb).`);
    }
    return dados;
  });

  // bufferViews (com descompressão meshopt quando houver)
  const views = [];
  const vista = async (i) => {
    if (views[i]) return views[i];
    const v = json.bufferViews[i];
    const mo = v.extensions && v.extensions.EXT_meshopt_compression;
    if (mo) {
      const dec = opcoes.obterMeshopt ? await opcoes.obterMeshopt() : null;
      if (!dec) throw new Error('Este glTF é comprimido com meshopt e o descompressor não carregou.');
      const fonte = buffers[mo.buffer].subarray(mo.byteOffset || 0, (mo.byteOffset || 0) + mo.byteLength);
      const destino = new Uint8Array(mo.count * mo.byteStride);
      dec.decodeGltfBuffer(destino, mo.count, mo.byteStride, fonte, mo.mode, mo.filter || 'NONE');
      views[i] = { bytes: destino, stride: mo.byteStride };
    } else {
      const b = buffers[v.buffer];
      if (!b) throw new Error(`O glTF aponta para um buffer que não existe (${v.buffer}).`);
      views[i] = { bytes: b.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength), stride: v.byteStride || 0 };
    }
    return views[i];
  };

  /** Lê um accessor como Float32Array (ou Uint32Array para índices). */
  const lerAcessor = async (i, { inteiro = false } = {}) => {
    const a = json.accessors[i];
    if (!a) throw new Error(`Accessor ${i} não existe.`);
    const comp = TIPOS[a.type] || 1;
    const n = a.count;
    const saida = inteiro ? new Uint32Array(n * comp) : new Float32Array(n * comp);
    if (a.bufferView != null) {
      const vw = await vista(a.bufferView);
      const tam = BYTES[a.componentType];
      const stride = vw.stride || tam * comp;
      const dv = new DataView(vw.bytes.buffer, vw.bytes.byteOffset, vw.bytes.byteLength);
      const off = a.byteOffset || 0;
      lerNumeros(dv, off, stride, n, comp, a.componentType, !inteiro && a.normalized, saida);
    }
    if (a.sparse) {
      const s = a.sparse;
      const iv = await vista(s.indices.bufferView), vv = await vista(s.values.bufferView);
      const idx = new Uint32Array(s.count);
      lerNumeros(new DataView(iv.bytes.buffer, iv.bytes.byteOffset, iv.bytes.byteLength), s.indices.byteOffset || 0, BYTES[s.indices.componentType], s.count, 1, s.indices.componentType, false, idx);
      const val = inteiro ? new Uint32Array(s.count * comp) : new Float32Array(s.count * comp);
      lerNumeros(new DataView(vv.bytes.buffer, vv.bytes.byteOffset, vv.bytes.byteLength), s.values.byteOffset || 0, BYTES[a.componentType] * comp, s.count, comp, a.componentType, !inteiro && a.normalized, val);
      for (let k = 0; k < s.count; k++) for (let e = 0; e < comp; e++) saida[idx[k] * comp + e] = val[k * comp + e];
    }
    return { dados: saida, comp, n };
  };

  // materiais e texturas
  const texturas = []; // na ordem de uso
  const texturaDe = new Map(); // índice da textura do glTF -> número (1..) em texturas
  const materiais = (json.materials || []).map((m) => {
    const pbr = m.pbrMetallicRoughness || {};
    const sg = m.extensions && m.extensions.KHR_materials_pbrSpecularGlossiness;
    const fator = (sg && sg.diffuseFactor) || pbr.baseColorFactor || [1, 1, 1, 1];
    const info = (sg && sg.diffuseTexture) || pbr.baseColorTexture || null;
    return { fator: [fator[0], fator[1], fator[2]], textura: info, nome: m.name || '' };
  });
  const prepararTextura = async (info) => {
    if (!info || info.index == null) return 0;
    if (texturaDe.has(info.index)) return texturaDe.get(info.index);
    texturaDe.set(info.index, 0);
    const t = json.textures && json.textures[info.index];
    if (!t) return 0;
    const fonte = t.extensions && t.extensions.EXT_texture_webp ? t.extensions.EXT_texture_webp.source : t.source;
    const img = json.images && json.images[fonte];
    if (!img) {
      avisos.push('Uma textura do modelo está num formato que o app não lê (ex.: KTX2); a cor dela foi ignorada.');
      return 0;
    }
    if (!opcoes.decodificarImagem) return 0;
    let dados = null, tipo = img.mimeType || '';
    try {
      if (img.bufferView != null) dados = (await vista(img.bufferView)).bytes;
      else dados = dadosDaUri(img.uri, opcoes.arquivos);
      if (!dados) throw new Error(`falta o arquivo "${decodeURIComponent(img.uri || '')}"`);
      const d = await opcoes.decodificarImagem(dados, tipo || tipoDaImagem(dados));
      const s = (json.samplers && json.samplers[t.sampler]) || {};
      texturas.push({ ...d, repetirS: modo(s.wrapS), repetirT: modo(s.wrapT) });
      texturaDe.set(info.index, texturas.length);
      if (d.reduzida) avisos.push('A textura foi reduzida para caber na memória deste aparelho.');
      return texturas.length;
    } catch (erro) {
      avisos.push(`Não consegui ler uma textura do modelo (${erro.message || erro}); a cor dela foi ignorada.`);
      return 0;
    }
  };

  // cena: nós com a transformação acumulada
  const instancias = []; // { malha, matriz, nome }
  const cena = json.scenes && json.scenes[json.scene ?? 0];
  const raizes = cena ? cena.nodes || [] : (json.nodes || []).map((_, i) => i).filter((i) => !(json.nodes || []).some((n) => (n.children || []).includes(i)));
  const visitar = (i, pai, prof) => {
    const n = json.nodes[i];
    if (!n || prof > 64) return;
    const m = multiplicar(pai, matrizDoNo(n));
    if (n.mesh != null) instancias.push({ malha: n.mesh, matriz: m, nome: n.name || (json.meshes[n.mesh] && json.meshes[n.mesh].name) || '' });
    for (const c of n.children || []) visitar(c, m, prof + 1);
  };
  for (const r of raizes) visitar(r, IDENTIDADE, 0);
  if (!instancias.length && json.meshes && json.meshes.length) json.meshes.forEach((_, i) => instancias.push({ malha: i, matriz: IDENTIDADE, nome: json.meshes[i].name || '' }));
  if (!instancias.length) throw new Error('O arquivo não tem nenhuma malha.');

  // montagem
  const estimativa = (json.accessors || []).reduce((s, a) => s + (a.type === 'SCALAR' ? a.count / 3 : 0), 0) || 1024;
  const sold = new Soldador(Math.ceil(estimativa * 0.6));
  const indices = new ArrayCrescente(Uint32Array, Math.ceil(estimativa * 3));
  const cores = new ArrayCrescente(Uint8Array, Math.ceil(estimativa * 9));
  let tex = null, uv = null;
  const objetos = [];
  let temCor = false, degenerados = 0, ignorados = 0;
  const branco = [255, 255, 255];

  for (let q = 0; q < instancias.length; q++) {
    progresso(0.6 * (q / instancias.length));
    const inst = instancias[q];
    const mesh = json.meshes[inst.malha];
    if (!mesh) continue;
    const M = inst.matriz;
    const espelhada = det3(M) < 0;
    const obj = { nome: inst.nome || `Peça ${objetos.length + 1}`, primeiroTriangulo: indices.tamanho / 3, numTriangulos: 0 };
    for (const prim of mesh.primitives || []) {
      const modoPrim = prim.mode ?? 4;
      if (modoPrim < 4) { ignorados++; continue; }
      let posicoes, idxPrim = null, cores0 = null, uv0 = null, compCor = 3;
      const mat = prim.material != null ? materiais[prim.material] : null;
      const texInfo = mat && mat.textura;
      const draco = prim.extensions && prim.extensions.KHR_draco_mesh_compression;
      if (draco) {
        const d = await decodificarDraco(draco, prim, json, vista, opcoes, texInfo);
        posicoes = d.POSITION; idxPrim = d.indices; cores0 = d.COLOR_0 || null; compCor = d.compCor || 3; uv0 = d.UV || null;
      } else {
        if (prim.attributes.POSITION == null) { ignorados++; continue; }
        posicoes = (await lerAcessor(prim.attributes.POSITION)).dados;
        if (prim.indices != null) idxPrim = (await lerAcessor(prim.indices, { inteiro: true })).dados;
        const c = prim.attributes.COLOR_0;
        if (c != null) { const r = await lerAcessor(c); cores0 = r.dados; compCor = r.comp; }
        if (texInfo) {
          const a = prim.attributes[`TEXCOORD_${texInfo.texCoord || 0}`];
          if (a != null) uv0 = (await lerAcessor(a)).dados;
        }
      }
      const nV = posicoes.length / 3;
      // vértices: transformação do nó, Y para cima -> Z para cima, metros -> mm
      const ids = new Uint32Array(nV);
      for (let v = 0; v < nV; v++) {
        const x = posicoes[v * 3], y = posicoes[v * 3 + 1], z = posicoes[v * 3 + 2];
        const wx = M[0] * x + M[4] * y + M[8] * z + M[12];
        const wy = M[1] * x + M[5] * y + M[9] * z + M[13];
        const wz = M[2] * x + M[6] * y + M[10] * z + M[14];
        ids[v] = sold.indice(wx * MM_POR_METRO, -wz * MM_POR_METRO, wy * MM_POR_METRO);
      }
      // cor-base de cada vértice (linear: fator × COLOR_0), guardada em sRGB
      const fator = mat ? mat.fator : [1, 1, 1];
      const corV = new Uint8Array(nV * 3);
      let corFixa = null;
      if (cores0) {
        for (let v = 0; v < nV; v++) {
          for (let e = 0; e < 3; e++) corV[v * 3 + e] = paraSrgb(cores0[v * compCor + e] * fator[e]);
        }
        temCor = true;
      } else {
        corFixa = [paraSrgb(fator[0]), paraSrgb(fator[1]), paraSrgb(fator[2])];
        if (corFixa.some((x) => x !== 255)) temCor = true;
      }
      const nTex = texInfo && uv0 ? await prepararTextura(texInfo) : 0;
      if (nTex) temCor = true;
      const transforma = texInfo && texInfo.extensions && texInfo.extensions.KHR_texture_transform;
      if (nTex && !tex) {
        tex = new ArrayCrescente(Uint16Array, Math.ceil(estimativa));
        uv = new ArrayCrescente(Float32Array, Math.ceil(estimativa * 6));
        // triângulos já montados: sem textura
        tex.garantir(indices.tamanho / 3); tex.tamanho = indices.tamanho / 3;
        uv.garantir(indices.tamanho * 2); uv.tamanho = indices.tamanho * 2;
      }
      // triângulos
      const nI = idxPrim ? idxPrim.length : nV;
      const verticeDe = idxPrim ? (i) => idxPrim[i] : (i) => i;
      const triangulo = (i0, i1, i2) => {
        if (espelhada) { const t = i1; i1 = i2; i2 = t; }
        if (i0 >= nV || i1 >= nV || i2 >= nV) { degenerados++; return; }
        const a = ids[i0], b = ids[i1], c = ids[i2];
        if (a === b || b === c || a === c) { degenerados++; return; }
        indices.push3(a, b, c);
        for (const v of [i0, i1, i2]) {
          const cor = corFixa || (cores0 ? null : branco);
          if (cor) cores.push3(cor[0], cor[1], cor[2]);
          else cores.push3(corV[v * 3], corV[v * 3 + 1], corV[v * 3 + 2]);
        }
        if (tex) {
          tex.push1(nTex);
          for (const v of [i0, i1, i2]) {
            let u = nTex ? uv0[v * 2] : 0, w = nTex ? uv0[v * 2 + 1] : 0;
            if (transforma) [u, w] = transformarUv(transforma, u, w);
            uv.push1(u); uv.push1(w);
          }
        }
      };
      if (modoPrim === 4) {
        for (let i = 0; i + 2 < nI; i += 3) triangulo(verticeDe(i), verticeDe(i + 1), verticeDe(i + 2));
      } else if (modoPrim === 5) {
        for (let i = 0; i + 2 < nI; i++) {
          if (i % 2 === 0) triangulo(verticeDe(i), verticeDe(i + 1), verticeDe(i + 2));
          else triangulo(verticeDe(i + 1), verticeDe(i), verticeDe(i + 2));
        }
      } else if (modoPrim === 6) {
        for (let i = 1; i + 1 < nI; i++) triangulo(verticeDe(0), verticeDe(i), verticeDe(i + 1));
      }
    }
    obj.numTriangulos = indices.tamanho / 3 - obj.primeiroTriangulo;
    if (obj.numTriangulos > 0) objetos.push(obj);
  }
  if (ignorados) avisos.push(`${ignorados} parte(s) do arquivo sem triângulos (linhas ou pontos) foram ignoradas.`);
  if (degenerados) avisos.push(`${degenerados} triângulo(s) sem área foram removidos.`);

  let posicoes = sold.final();
  let idx = indices.final();
  let corSuave = null;
  let objs = objetos;
  if (opcoes.soImagem && !temCor) return null;
  if (temCor) {
    const coresBase = cores.final();
    if (opcoes.soImagem) return tex ? { posicoes, indices: idx, cores: coresBase, tex: tex.final(), uv: uv.final(), texturas } : null;
    if (tex) {
      const r = aplicarTextura({ posicoes, indices: idx, objetos, cores: coresBase, tex: tex.final(), uv: uv.final(), texturas }, {
        orcamento: Math.max(idx.length / 3, opcoes.orcamentoTextura || 2_000_000),
        aoProgresso: (f) => progresso(0.6 + 0.4 * f),
      });
      posicoes = r.posicoes; idx = r.indices; objs = r.objetos; corSuave = r.corSuave;
      if (r.noLimite) avisos.push(`A textura tem mais detalhe do que cabe neste aparelho: a superfície foi dividida até ${(idx.length / 3).toLocaleString('pt-BR')} triângulos e os traços mais finos podem ficar borrados.`);
    } else corSuave = coresBase;
  }
  progresso(1);
  const malha = criarMalha({ posicoes, indices: idx, objetos: objs, avisos });
  malha.corSuave = corSuave;
  if (tex) malha.temImagem = true;
  return malha;
}

// ---------------------------------------------------------------------------

function separar(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length >= 12 && dv.getUint32(0, true) === 0x46546c67 /* glTF */) {
    const total = Math.min(dv.getUint32(8, true), bytes.length);
    let o = 12, json = null, bin = null;
    while (o + 8 <= total) {
      const tam = dv.getUint32(o, true), tipo = dv.getUint32(o + 4, true);
      const pedaco = bytes.subarray(o + 8, o + 8 + tam);
      if (tipo === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(pedaco));
      else if (tipo === 0x004e4942) bin = pedaco;
      o += 8 + tam;
    }
    if (!json) throw new Error('O GLB não tem a parte de descrição (JSON).');
    return { json, bin };
  }
  try {
    return { json: JSON.parse(new TextDecoder().decode(bytes)), bin: null };
  } catch {
    throw new Error('O arquivo não parece um glTF (.glb ou .gltf).');
  }
}

function dadosDaUri(uri, arquivos) {
  if (!uri) return null;
  const m = /^data:[^,]*?(;base64)?,(.*)$/s.exec(uri);
  if (m) {
    if (m[1]) {
      const s = atob(m[2]);
      const b = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
      return b;
    }
    return new TextEncoder().encode(decodeURIComponent(m[2]));
  }
  if (!arquivos) return null;
  return acharArquivo(arquivos, decodeURIComponent(uri));
}

/** Arquivo pelo nome (com ou sem pasta, sem diferenciar maiúsculas). */
export function acharArquivo(arquivos, nome) {
  if (!arquivos || !nome) return null;
  const limpo = nome.replace(/\\/g, '/').replace(/^\.\//, '');
  if (arquivos.has(limpo)) return arquivos.get(limpo);
  const base = limpo.split('/').pop().toLowerCase();
  for (const [k, v] of arquivos) if (k.split('/').pop().toLowerCase() === base) return v;
  return null;
}

function lerNumeros(dv, off, stride, n, comp, tipo, normalizar, saida) {
  const tam = BYTES[tipo];
  if (!tam) throw new Error(`Tipo de número desconhecido no glTF (${tipo}).`);
  let div = 1;
  if (normalizar) div = tipo === 5120 ? 127 : tipo === 5121 ? 255 : tipo === 5122 ? 32767 : tipo === 5123 ? 65535 : 1;
  for (let i = 0; i < n; i++) {
    const base = off + i * stride;
    for (let e = 0; e < comp; e++) {
      const p = base + e * tam;
      let v;
      switch (tipo) {
        case 5126: v = dv.getFloat32(p, true); break;
        case 5125: v = dv.getUint32(p, true); break;
        case 5123: v = dv.getUint16(p, true); break;
        case 5122: v = dv.getInt16(p, true); break;
        case 5121: v = dv.getUint8(p); break;
        default: v = dv.getInt8(p);
      }
      if (div !== 1) { v /= div; if (v < -1) v = -1; }
      saida[i * comp + e] = v;
    }
  }
}

function modo(w) {
  if (w === 33071) return 'esticar';
  if (w === 33648) return 'espelhar';
  return 'repetir';
}

function transformarUv(t, u, v) {
  const o = t.offset || [0, 0], s = t.scale || [1, 1], r = t.rotation || 0;
  const c = Math.cos(r), sn = Math.sin(r);
  const x = u * s[0], y = v * s[1];
  return [c * x + sn * y + o[0], -sn * x + c * y + o[1]];
}

const IDENTIDADE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function matrizDoNo(n) {
  if (n.matrix && n.matrix.length === 16) return n.matrix;
  const [tx, ty, tz] = n.translation || [0, 0, 0];
  const [qx, qy, qz, qw] = n.rotation || [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale || [1, 1, 1];
  const xx = qx * qx, yy = qy * qy, zz = qz * qz, xy = qx * qy, xz = qx * qz, yz = qy * qz, wx = qw * qx, wy = qw * qy, wz = qw * qz;
  return [
    (1 - 2 * (yy + zz)) * sx, 2 * (xy + wz) * sx, 2 * (xz - wy) * sx, 0,
    2 * (xy - wz) * sy, (1 - 2 * (xx + zz)) * sy, 2 * (yz + wx) * sy, 0,
    2 * (xz + wy) * sz, 2 * (yz - wx) * sz, (1 - 2 * (xx + yy)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

/** a × b, matrizes 4×4 por colunas (como no glTF). */
function multiplicar(a, b) {
  const r = new Array(16);
  for (let c = 0; c < 4; c++) {
    for (let l = 0; l < 4; l++) {
      r[c * 4 + l] = a[l] * b[c * 4] + a[4 + l] * b[c * 4 + 1] + a[8 + l] * b[c * 4 + 2] + a[12 + l] * b[c * 4 + 3];
    }
  }
  return r;
}

function det3(m) {
  return m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);
}

// ---------------------------------------------------------------------------
// Draco

/**
 * Carrega o decodificador Draco (Apache 2.0) a partir do texto do
 * draco_wasm_wrapper.js e dos bytes do draco_decoder.wasm (os do three.js).
 */
export async function carregarDraco(textoWrapper, wasm) {
  // o wrapper é um script comum (não é módulo): define DracoDecoderModule
  // (process/require/module escondidos: assim ele age como no navegador também no Node dos testes)
  const fabrica = new Function('process', 'require', 'module', 'exports', `${textoWrapper}\n;return DracoDecoderModule;`)();
  return fabrica({ wasmBinary: wasm });
}

async function decodificarDraco(ext, prim, json, vista, opcoes, texInfo) {
  if (!opcoes.obterDraco) throw new Error('Este glTF é comprimido com Draco e o descompressor não carregou.');
  const draco = await opcoes.obterDraco();
  const vw = await vista(ext.bufferView);
  const decoder = new draco.Decoder();
  const mesh = new draco.Mesh();
  const saida = {};
  try {
    const dados = new Int8Array(vw.bytes.buffer, vw.bytes.byteOffset, vw.bytes.byteLength);
    const status = decoder.DecodeArrayToMesh(dados, dados.byteLength, mesh);
    if (!status.ok() || mesh.ptr === 0) throw new Error(`Draco: ${status.error_msg()}`);
    const nF = mesh.num_faces(), nP = mesh.num_points();
    const bytesIdx = nF * 12;
    const ptrI = draco._malloc(bytesIdx);
    decoder.GetTrianglesUInt32Array(mesh, bytesIdx, ptrI);
    saida.indices = new Uint32Array(draco.HEAPU32.buffer, ptrI, nF * 3).slice();
    draco._free(ptrI);
    const ler = (nome) => {
      const id = ext.attributes[nome];
      if (id == null) return null;
      const attr = decoder.GetAttributeByUniqueId(mesh, id);
      const comp = attr.num_components();
      const bytes = nP * comp * 4;
      const ptr = draco._malloc(bytes);
      decoder.GetAttributeDataArrayForAllPoints(mesh, attr, draco.DT_FLOAT32, bytes, ptr);
      const arr = new Float32Array(draco.HEAPF32.buffer, ptr, nP * comp).slice();
      draco._free(ptr);
      // inteiros normalizados (cor em bytes): volta para 0..1
      const ac = json.accessors[prim.attributes[nome]];
      if (ac && ac.normalized) {
        const div = ac.componentType === 5121 ? 255 : ac.componentType === 5123 ? 65535 : ac.componentType === 5120 ? 127 : ac.componentType === 5122 ? 32767 : 1;
        if (div !== 1) for (let i = 0; i < arr.length; i++) arr[i] /= div;
      }
      return { arr, comp };
    };
    saida.POSITION = ler('POSITION').arr;
    const c = ler('COLOR_0');
    if (c) { saida.COLOR_0 = c.arr; saida.compCor = c.comp; }
    if (texInfo) {
      const u = ler(`TEXCOORD_${texInfo.texCoord || 0}`);
      if (u) saida.UV = u.arr;
    }
  } finally {
    draco.destroy(mesh);
    draco.destroy(decoder);
  }
  return saida;
}

