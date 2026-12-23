// Leitor de OBJ direto para a malha compacta.
// Lê "v" (com cor opcional: "v x y z r g b"), "vt", "f" (com a/b/c e índices negativos),
// "o", "g", "usemtl" e "mtllib". Polígonos viram leque de triângulos.
// OBJ não tem unidade: considera milímetros.
//
// lerObj: só a geometria (sem cor), síncrono.
// lerObjColorido: geometria + cor (por vértice, do material "Kd" ou da textura "map_Kd"
// do .mtl, quando os arquivos vêm junto num .zip). Ver js/base/cor-suave.js.

import { ArrayCrescente, criarMalha } from '../malha.js';
import { lerNumero, lerInteiro, textoDe, assentarVerticesInvalidos } from './texto.js';
import { aplicarTextura, tipoDaImagem } from '../textura.js';
import { acharArquivo } from './gltf.js';

export function lerObj(entrada, aoProgresso) {
  return lerObjBruto(entrada, aoProgresso).malha;
}

/** Lê o OBJ e guarda à parte o que serve para a cor. */
export function lerObjBruto(entrada, aoProgresso) {
  const bytes = entrada instanceof Uint8Array ? entrada : new Uint8Array(entrada);
  const n = bytes.length;
  const posicoes = new ArrayCrescente(Float32Array, Math.ceil(n / 30));
  const indices = new ArrayCrescente(Uint32Array, Math.ceil(n / 15));
  let corV = null; // ArrayCrescente Float32 (3 por vértice) — só se houver cor nos vértices
  const vt = new ArrayCrescente(Float32Array, 64);
  let cantoVt = null; // Int32 (3 por triângulo): vt de cada canto (-1 = nenhum)
  let matTri = null; // Uint16 (1 por triângulo): material (0 = nenhum; k = materiais[k-1])
  const materiais = [];
  const mtllib = [];
  let matAtual = 0;
  const objetos = [];
  const avisos = [];
  const fim = { i: 0 };
  const poligono = [];
  const poligonoVt = [];
  let atual = null;
  let invalidos = 0, degenerados = 0, semNumero = 0;
  const verticesRuins = new Set();
  const passo = Math.max(1, Math.floor(n / 50));
  let proximo = passo;

  const fecharObjeto = () => {
    if (atual) {
      atual.numTriangulos = indices.tamanho / 3 - atual.primeiroTriangulo;
      if (atual.numTriangulos > 0) objetos.push(atual);
    }
    atual = null;
  };
  const restoDaLinha = (i) => {
    let j = i;
    while (j < n && bytes[j] !== 10 && bytes[j] !== 13) j++;
    return j;
  };

  let i = 0;
  while (i < n) {
    // início de linha
    while (i < n && (bytes[i] === 32 || bytes[i] === 9)) i++;
    const c0 = bytes[i], c1 = bytes[i + 1];
    const separador = c1 === 32 || c1 === 9;
    if (c0 === 118 /* v */ && separador) {
      i += 2;
      let x = 0, y = 0, z = 0;
      for (let k = 0; k < 3; k++) {
        while (i < n && (bytes[i] === 32 || bytes[i] === 9)) i++;
        const val = lerNumero(bytes, i, fim);
        i = fim.i;
        if (k === 0) x = val; else if (k === 1) y = val; else z = val;
      }
      if (!Number.isFinite(x + y + z)) verticesRuins.add(posicoes.tamanho / 3);
      posicoes.push3(x, y, z);
      // cor opcional depois do x y z
      while (i < n && (bytes[i] === 32 || bytes[i] === 9)) i++;
      if (i < n && bytes[i] !== 10 && bytes[i] !== 13 && bytes[i] !== 35) {
        const cor = [0, 0, 0];
        let ok = true;
        for (let k = 0; k < 3; k++) {
          while (i < n && (bytes[i] === 32 || bytes[i] === 9)) i++;
          const val = lerNumero(bytes, i, fim);
          i = fim.i;
          if (Number.isNaN(val)) { ok = false; break; }
          cor[k] = val;
        }
        if (ok) {
          if (!corV) {
            corV = new ArrayCrescente(Float32Array, posicoes.dados.length);
            // vértices anteriores sem cor: branco
            corV.garantir(posicoes.tamanho - 3);
            corV.dados.fill(-1, 0, posicoes.tamanho - 3);
            corV.tamanho = posicoes.tamanho - 3;
          }
          corV.push3(cor[0], cor[1], cor[2]);
        } else if (corV) corV.push3(-1, -1, -1);
      } else if (corV) corV.push3(-1, -1, -1);
    } else if (c0 === 118 && c1 === 116 /* vt */ && (bytes[i + 2] === 32 || bytes[i + 2] === 9)) {
      i += 3;
      for (let k = 0; k < 2; k++) {
        while (i < n && (bytes[i] === 32 || bytes[i] === 9)) i++;
        const val = lerNumero(bytes, i, fim);
        i = fim.i;
        vt.push1(Number.isNaN(val) ? 0 : val);
      }
    } else if (c0 === 102 /* f */ && separador) {
      i += 2;
      poligono.length = 0;
      poligonoVt.length = 0;
      const nv = posicoes.tamanho / 3;
      const nvt = vt.tamanho / 2;
      for (;;) {
        while (i < n && (bytes[i] === 32 || bytes[i] === 9)) i++;
        if (i >= n || bytes[i] === 10 || bytes[i] === 13 || bytes[i] === 35) break;
        let idx = lerInteiro(bytes, i, fim);
        i = fim.i;
        let t = -1;
        if (bytes[i] === 47 /* / */ && bytes[i + 1] !== 47) {
          const tv = lerInteiro(bytes, i + 1, fim);
          if (!Number.isNaN(tv)) {
            i = fim.i;
            t = tv < 0 ? nvt + tv : tv - 1;
            if (t < 0 || t >= nvt) t = -1;
          }
        }
        // pula o resto ("/n")
        while (i < n && bytes[i] !== 32 && bytes[i] !== 9 && bytes[i] !== 10 && bytes[i] !== 13) i++;
        if (Number.isNaN(idx)) { invalidos++; continue; }
        idx = idx < 0 ? nv + idx : idx - 1;
        poligono.push(idx);
        poligonoVt.push(t);
      }
      let ok = poligono.length >= 3;
      for (const v of poligono) if (v < 0 || v >= nv) ok = false;
      if (!ok) {
        invalidos++;
      } else if (verticesRuins.size && poligono.some((v) => verticesRuins.has(v))) {
        semNumero++;
      } else {
        if (!atual) atual = { nome: 'Peça', primeiroTriangulo: indices.tamanho / 3, numTriangulos: 0 };
        const temVt = poligonoVt.some((t) => t >= 0);
        if (temVt && !cantoVt) {
          cantoVt = new ArrayCrescente(Int32Array, indices.dados.length);
          cantoVt.garantir(indices.tamanho);
          cantoVt.dados.fill(-1, 0, indices.tamanho);
          cantoVt.tamanho = indices.tamanho;
        }
        if (matAtual && !matTri) {
          matTri = new ArrayCrescente(Uint16Array, indices.dados.length / 3);
          matTri.garantir(indices.tamanho / 3);
          matTri.tamanho = indices.tamanho / 3;
        }
        const a = poligono[0];
        for (let k = 1; k + 1 < poligono.length; k++) {
          const b = poligono[k], c = poligono[k + 1];
          if (a === b || b === c || a === c) { degenerados++; continue; }
          indices.push3(a, b, c);
          if (cantoVt) cantoVt.push3(poligonoVt[0], poligonoVt[k], poligonoVt[k + 1]);
          if (matTri) matTri.push1(matAtual);
        }
      }
    } else if ((c0 === 111 /* o */ || c0 === 103 /* g */) && separador) {
      i += 2;
      const j = restoDaLinha(i);
      const nome = textoDe(bytes, i, j).trim();
      // "g" repetido com o mesmo nome não abre objeto novo
      if (!atual || atual.nome !== nome) {
        fecharObjeto();
        atual = { nome: nome || 'Peça', primeiroTriangulo: indices.tamanho / 3, numTriangulos: 0 };
      }
      i = j;
    } else if (c0 === 117 /* u */ && bytes[i + 1] === 115 && textoDe(bytes, i, Math.min(n, i + 7)) === 'usemtl ') {
      const j = restoDaLinha(i + 7);
      const nome = textoDe(bytes, i + 7, j).trim();
      let k = materiais.indexOf(nome);
      if (k < 0) { materiais.push(nome); k = materiais.length - 1; }
      matAtual = k + 1;
      i = j;
    } else if (c0 === 109 /* m */ && textoDe(bytes, i, Math.min(n, i + 7)) === 'mtllib ') {
      const j = restoDaLinha(i + 7);
      mtllib.push(textoDe(bytes, i + 7, j).trim());
      i = j;
    }
    // vai para a próxima linha
    while (i < n && bytes[i] !== 10) i++;
    i++;
    if (aoProgresso && i >= proximo) {
      aoProgresso(Math.min(1, i / n));
      proximo += passo;
    }
  }
  fecharObjeto();
  if (invalidos) avisos.push(`${invalidos} face(s) com índices inválidos foram ignoradas.`);
  if (degenerados) avisos.push(`${degenerados} triângulo(s) sem área foram removidos.`);
  if (semNumero) avisos.push(`${semNumero} face(s) com números inválidos foram ignoradas.`);
  const pos = posicoes.final(), idx = indices.final();
  if (verticesRuins.size) assentarVerticesInvalidos(pos, idx, verticesRuins);
  const malha = criarMalha({ posicoes: pos, indices: idx, objetos, avisos });
  return {
    malha,
    cor: {
      corV: corV ? corV.final() : null,
      vt: vt.final(),
      cantoVt: cantoVt ? cantoVt.final() : null,
      matTri: matTri ? matTri.final() : null,
      materiais,
      mtllib,
    },
  };
}

/**
 * OBJ com cor. opcoes = { arquivos (Map nome -> bytes: .mtl e imagens), decodificarImagem,
 * orcamentoTextura, aoProgresso }. Sem cor nenhuma, sai igual ao lerObj.
 */
export async function lerObjColorido(entrada, opcoes = {}) {
  const prog = opcoes.aoProgresso || (() => {});
  const { malha, cor } = lerObjBruto(entrada, (f) => prog(0.5 * f));
  const nTri = malha.indices.length / 3;
  // materiais do .mtl
  const mats = new Map(); // nome -> { kd: [r,g,b] (0..1), mapa: nome do arquivo }
  for (const nomeMtl of cor.mtllib) {
    const b = acharArquivo(opcoes.arquivos, nomeMtl);
    if (!b) {
      malha.avisos.push(`O arquivo de materiais "${nomeMtl}" não veio junto: abra o .zip com o OBJ, o .mtl e as imagens para ver a cor.`);
      continue;
    }
    lerMtl(new TextDecoder().decode(b), mats);
  }
  const usaMaterial = cor.matTri && cor.materiais.some((m) => mats.has(m));
  if (!cor.corV && !usaMaterial) return malha;

  // texturas dos materiais
  const texturas = [];
  const texDoMaterial = new Map(); // índice do material (1..) -> textura (1..)
  const kdDoMaterial = new Map();
  for (let k = 0; k < cor.materiais.length; k++) {
    const m = mats.get(cor.materiais[k]);
    if (!m) continue;
    kdDoMaterial.set(k + 1, m.kd);
    if (!m.mapa || !cor.cantoVt || !opcoes.decodificarImagem) continue;
    const img = acharArquivo(opcoes.arquivos, m.mapa);
    if (!img) { malha.avisos.push(`A imagem "${m.mapa}" do material não veio junto; a cor dela foi ignorada.`); continue; }
    try {
      const d = await opcoes.decodificarImagem(img, tipoDaImagem(img));
      // a textura multiplica o Kd; o Kd costuma vir 1 (ou 0,8): com mapa, usa só a imagem
      kdDoMaterial.set(k + 1, [1, 1, 1]);
      texturas.push({ ...d, repetirS: 'repetir', repetirT: 'repetir' });
      texDoMaterial.set(k + 1, texturas.length);
      if (d.reduzida) malha.avisos.push('A textura foi reduzida para caber na memória deste aparelho.');
    } catch (erro) {
      malha.avisos.push(`Não consegui ler a imagem "${m.mapa}" (${erro.message || erro}); a cor dela foi ignorada.`);
    }
  }
  // todos os materiais no mesmo cinza (o padrão dos programas) e sem imagem: não é cor de verdade
  const kds = [...kdDoMaterial.values()];
  const tudoIgual = !cor.corV && !texturas.length && kds.length && kds.every((k) => k.every((x, e) => Math.abs(x - kds[0][e]) < 1e-6));
  const neutro = (k) => Math.abs(k[0] - k[1]) < 0.02 && Math.abs(k[1] - k[2]) < 0.02;
  if (tudoIgual && neutro(kds[0])) return malha;

  const idx = malha.indices;
  // cor por vértice de 0 a 1 ou de 0 a 255, conforme o programa: quem diz é o arquivo inteiro
  // (olhando número por número, o 1 de "1 40 200" viraria 255)
  let maiorCor = 0;
  if (cor.corV) for (let k = 0; k < cor.corV.length; k++) if (cor.corV[k] > maiorCor) maiorCor = cor.corV[k];
  const divisor = maiorCor > 1.5 ? 255 : 1;
  const cores = new Uint8Array(nTri * 9);
  const tex = texturas.length ? new Uint16Array(nTri) : null;
  const uv = texturas.length ? new Float32Array(nTri * 6) : null;
  for (let t = 0; t < nTri; t++) {
    const m = cor.matTri ? cor.matTri[t] : 0;
    const kd = kdDoMaterial.get(m) || [1, 1, 1];
    const tx = texDoMaterial.get(m) || 0;
    if (tex) tex[t] = tx;
    for (let k = 0; k < 3; k++) {
      const v = idx[t * 3 + k];
      for (let e = 0; e < 3; e++) {
        let c = cor.corV ? cor.corV[v * 3 + e] : -1;
        if (c < 0) c = kd[e]; else c /= divisor;
        cores[t * 9 + k * 3 + e] = Math.round(Math.min(1, Math.max(0, c)) * 255);
      }
      if (tx) {
        const q = cor.cantoVt[t * 3 + k];
        // OBJ: v = 0 embaixo; a imagem começa em cima
        uv[t * 6 + k * 2] = q >= 0 ? cor.vt[q * 2] : 0;
        uv[t * 6 + k * 2 + 1] = q >= 0 ? 1 - cor.vt[q * 2 + 1] : 0;
      }
    }
  }
  if (!tex) {
    if (opcoes.soImagem) return null;
    malha.corSuave = cores;
    prog(1);
    return malha;
  }
  if (opcoes.soImagem) return { posicoes: malha.posicoes, indices: idx, cores, tex, uv, texturas };
  const r = aplicarTextura({ posicoes: malha.posicoes, indices: idx, objetos: malha.objetos, cores, tex, uv, texturas }, {
    orcamento: Math.max(nTri, opcoes.orcamentoTextura || 2_000_000),
    aoProgresso: (f) => prog(0.5 + 0.5 * f),
  });
  const final = criarMalha({ posicoes: r.posicoes, indices: r.indices, objetos: r.objetos.map((o) => ({ nome: o.nome, primeiroTriangulo: o.primeiroTriangulo, numTriangulos: o.numTriangulos })), avisos: malha.avisos });
  if (r.noLimite) final.avisos.push(`A textura tem mais detalhe do que cabe neste aparelho: a superfície foi dividida até ${(r.indices.length / 3).toLocaleString('pt-BR')} triângulos e os traços mais finos podem ficar borrados.`);
  final.corSuave = r.corSuave;
  final.temImagem = true;
  return final;
}

/** Lê um .mtl: newmtl, Kd e map_Kd. */
export function lerMtl(texto, mats = new Map()) {
  let atual = null;
  for (const linha of texto.split(/\r?\n/)) {
    const l = linha.trim();
    if (!l || l[0] === '#') continue;
    const [chave, ...resto] = l.split(/\s+/);
    if (chave === 'newmtl') {
      atual = { kd: [1, 1, 1], mapa: null };
      mats.set(resto.join(' '), atual);
    } else if (!atual) continue;
    else if (chave === 'Kd') {
      const v = resto.slice(0, 3).map(Number);
      if (v.length === 3 && v.every(Number.isFinite)) atual.kd = v;
    } else if (chave === 'map_Kd') {
      // opções como "-s 1 1 1" vêm antes do nome: o nome é o fim da linha
      const partes = l.slice(6).trim().split(/\s+/);
      let k = 0;
      while (k < partes.length - 1 && partes[k].startsWith('-')) {
        const op = partes[k];
        const nArgs = { '-s': 3, '-o': 3, '-t': 3, '-mm': 2, '-bm': 1, '-blendu': 1, '-blendv': 1, '-clamp': 1, '-texres': 1, '-imfchan': 1, '-boost': 1, '-cc': 1 }[op] ?? 1;
        k += 1 + nArgs;
      }
      atual.mapa = partes.slice(k).join(' ') || null;
    }
  }
  return mats;
}
