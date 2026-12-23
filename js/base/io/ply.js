// Leitor de PLY (texto ou binário) direto para a malha compacta, com a cor.
// Lê "vertex" (x y z, cor red/green/blue, textura u v / s t / texture_u texture_v) e
// "face" (lista de vértices, cor da face, texcoord por canto). A imagem da textura vem
// do comentário "TextureFile nome.png", com os arquivos juntos num .zip.
// PLY não tem unidade: considera milímetros (como o OBJ). Outros elementos são pulados.

import { ArrayCrescente, criarMalha } from '../malha.js';
import { aplicarTextura, tipoDaImagem } from '../textura.js';
import { acharArquivo } from './gltf.js';
import { assentarVerticesInvalidos } from './texto.js';

const TAMANHO = { char: 1, int8: 1, uchar: 1, uint8: 1, short: 2, int16: 2, ushort: 2, uint16: 2, int: 4, int32: 4, uint: 4, uint32: 4, float: 4, float32: 4, double: 8, float64: 8 };

const ACABOU = 'O arquivo PLY veio pela metade (terminou antes da hora). Baixe ou copie de novo.';

export async function lerPly(entrada, opcoes = {}) {
  const bytes = entrada instanceof Uint8Array ? entrada : new Uint8Array(entrada);
  const prog = opcoes.aoProgresso || (() => {});
  const cab = lerCabecalho(bytes);
  const avisos = [];
  const ev = cab.elementos.find((e) => e.nome === 'vertex');
  const ef = cab.elementos.find((e) => e.nome === 'face');
  if (!ev || !ef) throw new Error('O PLY não tem vértices e faces (pode ser uma nuvem de pontos, que não dá para imprimir).');
  const nome = (p) => ev.props.findIndex((q) => q.nome === p);
  const ix = nome('x'), iy = nome('y'), iz = nome('z');
  if (ix < 0 || iy < 0 || iz < 0) throw new Error('O PLY não tem as posições x, y e z dos vértices.');
  const ir = Math.max(nome('red'), nome('r')), ig = Math.max(nome('green'), nome('g')), ib = Math.max(nome('blue'), nome('b'));
  const temCorV = ir >= 0 && ig >= 0 && ib >= 0;
  const iu = [nome('u'), nome('s'), nome('texture_u')].find((k) => k >= 0) ?? -1;
  const iv = [nome('v'), nome('t'), nome('texture_v')].find((k) => k >= 0) ?? -1;
  const fLista = ef.props.findIndex((p) => p.lista && /vertex_ind(ex|ices)/.test(p.nome));
  if (fLista < 0) throw new Error('As faces do PLY não têm a lista de vértices.');
  const fTex = ef.props.findIndex((p) => p.lista && p.nome === 'texcoord');
  const fr = ef.props.findIndex((p) => p.nome === 'red'), fg = ef.props.findIndex((p) => p.nome === 'green'), fb = ef.props.findIndex((p) => p.nome === 'blue');
  const temCorF = fr >= 0 && fg >= 0 && fb >= 0;

  const leitor = criarLeitor(bytes, cab);
  const nV = ev.n;
  const posicoes = new Float32Array(nV * 3);
  const corV = temCorV ? new Uint8Array(nV * 3) : null;
  const uvV = iu >= 0 && iv >= 0 ? new Float32Array(nV * 2) : null;
  const indices = new ArrayCrescente(Uint32Array, ef.n * 3);
  const cores = temCorV || temCorF ? new ArrayCrescente(Uint8Array, ef.n * 9) : null;
  let uvCantos = null;
  let degenerados = 0, invalidos = 0, semNumero = 0;
  const verticesRuins = new Set();
  const escala = (p, v) => (/float|double/.test(p.tipo) ? Math.round(Math.min(1, Math.max(0, v)) * 255) : /short|16/.test(p.tipo) ? v >> 8 : v);
  for (const el of cab.elementos) {
    if (el === ev) {
      const vals = new Array(el.props.length);
      for (let v = 0; v < el.n; v++) {
        leitor.registro(el, vals);
        if (!Number.isFinite(vals[ix] + vals[iy] + vals[iz])) verticesRuins.add(v);
        posicoes[v * 3] = vals[ix]; posicoes[v * 3 + 1] = vals[iy]; posicoes[v * 3 + 2] = vals[iz];
        if (corV) {
          corV[v * 3] = escala(el.props[ir], vals[ir]);
          corV[v * 3 + 1] = escala(el.props[ig], vals[ig]);
          corV[v * 3 + 2] = escala(el.props[ib], vals[ib]);
        }
        if (uvV) { uvV[v * 2] = vals[iu]; uvV[v * 2 + 1] = vals[iv]; }
        if ((v & 65535) === 0) prog(0.4 * v / el.n);
      }
    } else if (el === ef) {
      const vals = new Array(el.props.length);
      for (let f = 0; f < el.n; f++) {
        leitor.registro(el, vals);
        const lista = vals[fLista];
        if (!lista || lista.length < 3) { invalidos++; continue; }
        const tc = fTex >= 0 ? vals[fTex] : null;
        if (tc && tc.length >= lista.length * 2 && !uvCantos) {
          uvCantos = new ArrayCrescente(Float32Array, ef.n * 6);
          uvCantos.garantir(indices.tamanho * 2); uvCantos.tamanho = indices.tamanho * 2;
        }
        const a = lista[0];
        for (let k = 1; k + 1 < lista.length; k++) {
          const b = lista[k], c = lista[k + 1];
          if (!(a >= 0 && a < nV && b >= 0 && b < nV && c >= 0 && c < nV)) { invalidos++; continue; }
          if (verticesRuins.size && (verticesRuins.has(a) || verticesRuins.has(b) || verticesRuins.has(c))) { semNumero++; continue; }
          if (a === b || b === c || a === c) { degenerados++; continue; }
          indices.push3(a, b, c);
          if (cores) {
            for (const vv of [a, b, c]) {
              if (temCorF) cores.push3(escala(el.props[fr], vals[fr]), escala(el.props[fg], vals[fg]), escala(el.props[fb], vals[fb]));
              else cores.push3(corV[vv * 3], corV[vv * 3 + 1], corV[vv * 3 + 2]);
            }
          }
          if (uvCantos) {
            for (const canto of [0, k, k + 1]) {
              if (tc && tc.length >= lista.length * 2) { uvCantos.push1(tc[canto * 2]); uvCantos.push1(tc[canto * 2 + 1]); } else { uvCantos.push1(0); uvCantos.push1(0); }
            }
          }
        }
        if ((f & 65535) === 0) prog(0.4 + 0.2 * f / el.n);
      }
    } else {
      leitor.pular(el);
    }
  }
  if (invalidos) avisos.push(`${invalidos} face(s) com índices inválidos foram ignoradas.`);
  if (degenerados) avisos.push(`${degenerados} triângulo(s) sem área foram removidos.`);
  if (semNumero) avisos.push(`${semNumero} triângulo(s) com números inválidos foram ignorados.`);
  const idx = indices.final();
  if (verticesRuins.size) assentarVerticesInvalidos(posicoes, idx, verticesRuins);
  const nTri = idx.length / 3;
  let malha = criarMalha({ posicoes, indices: idx, objetos: [{ nome: 'Peça', primeiroTriangulo: 0, numTriangulos: nTri }], avisos });

  // textura
  let textura = null;
  const arquivoTextura = cab.comentarios.map((c) => /^TextureFile\s+(.+)$/i.exec(c)).find(Boolean);
  if (arquivoTextura && (uvV || uvCantos) && opcoes.decodificarImagem) {
    const img = acharArquivo(opcoes.arquivos, arquivoTextura[1].trim());
    if (!img) avisos.push(`A imagem "${arquivoTextura[1].trim()}" da textura não veio junto: abra o .zip com o PLY e a imagem para ver a cor.`);
    else {
      try {
        const d = await opcoes.decodificarImagem(img, tipoDaImagem(img));
        textura = { ...d, repetirS: 'repetir', repetirT: 'repetir' };
        if (d.reduzida) avisos.push('A textura foi reduzida para caber na memória deste aparelho.');
      } catch (erro) {
        avisos.push(`Não consegui ler a imagem da textura (${erro.message || erro}); a cor dela foi ignorada.`);
      }
    }
  }
  if (!cores && !textura) return malha;
  const base = cores ? cores.final() : new Uint8Array(nTri * 9).fill(255);
  if (!textura) {
    malha.corSuave = base;
    return malha;
  }
  const uv = uvCantos ? uvCantos.final() : new Float32Array(nTri * 6);
  if (!uvCantos) {
    for (let t = 0; t < nTri; t++) for (let k = 0; k < 3; k++) { const v = idx[t * 3 + k]; uv[t * 6 + k * 2] = uvV[v * 2]; uv[t * 6 + k * 2 + 1] = uvV[v * 2 + 1]; }
  }
  // PLY (como o OBJ): v = 0 embaixo
  for (let i = 1; i < uv.length; i += 2) uv[i] = 1 - uv[i];
  const comImagem = { posicoes, indices: idx, cores: base, tex: new Uint16Array(nTri).fill(1), uv, texturas: [textura] };
  if (opcoes.soImagem) return comImagem;
  const r = aplicarTextura({ ...comImagem, objetos: malha.objetos }, {
    orcamento: Math.max(nTri, opcoes.orcamentoTextura || 2_000_000),
    aoProgresso: (f) => prog(0.6 + 0.4 * f),
  });
  malha = criarMalha({ posicoes: r.posicoes, indices: r.indices, objetos: r.objetos.map((o) => ({ nome: o.nome, primeiroTriangulo: o.primeiroTriangulo, numTriangulos: o.numTriangulos })), avisos });
  if (r.noLimite) avisos.push(`A textura tem mais detalhe do que cabe neste aparelho: a superfície foi dividida até ${(r.indices.length / 3).toLocaleString('pt-BR')} triângulos e os traços mais finos podem ficar borrados.`);
  malha.corSuave = r.corSuave;
  malha.temImagem = true;
  prog(1);
  return malha;
}

function lerCabecalho(bytes) {
  // o cabeçalho termina em "end_header\n"
  const limite = Math.min(bytes.length, 1 << 16);
  const texto = new TextDecoder('latin1').decode(bytes.subarray(0, limite));
  const fimCab = texto.indexOf('end_header');
  if (!texto.startsWith('ply') || fimCab < 0) throw new Error('O arquivo não parece um PLY.');
  let inicio = fimCab + 'end_header'.length;
  if (texto[inicio] === '\r') inicio++;
  if (texto[inicio] === '\n') inicio++;
  const linhas = texto.slice(0, fimCab).split(/\r?\n/);
  const cab = { formato: 'ascii', elementos: [], comentarios: [], inicio };
  let atual = null;
  for (const linha of linhas) {
    const p = linha.trim().split(/\s+/);
    if (p[0] === 'format') cab.formato = p[1];
    else if (p[0] === 'comment' || p[0] === 'obj_info') cab.comentarios.push(linha.trim().replace(/^(comment|obj_info)\s+/, ''));
    else if (p[0] === 'element') { atual = { nome: p[1], n: Number(p[2]) || 0, props: [] }; cab.elementos.push(atual); } else if (p[0] === 'property' && atual) {
      if (p[1] === 'list') atual.props.push({ lista: true, tipoN: p[2], tipo: p[3], nome: p[4] });
      else atual.props.push({ lista: false, tipo: p[1], nome: p[2] });
    }
  }
  if (!['ascii', 'binary_little_endian', 'binary_big_endian'].includes(cab.formato)) throw new Error(`Formato de PLY desconhecido: ${cab.formato}.`);
  for (const el of cab.elementos) for (const p of el.props) {
    if (!TAMANHO[p.tipo] || (p.lista && !TAMANHO[p.tipoN])) throw new Error(`Tipo "${p.tipo}" desconhecido no PLY.`);
  }
  return cab;
}

/** Quantos itens tem uma lista (cantos de uma face): um número estragado não pode virar milhões. */
function tamanhoDaLista(m) {
  if (!(m >= 0 && m <= 100000)) throw new Error('O PLY está estragado: uma face não diz quantos cantos tem.');
  return m;
}

function criarLeitor(bytes, cab) {
  if (cab.formato === 'ascii') {
    let i = cab.inicio;
    const n = bytes.length;
    const proximo = () => {
      while (i < n && (bytes[i] <= 32)) i++;
      const ini = i;
      while (i < n && bytes[i] > 32) i++;
      if (ini === i) throw new Error(ACABOU);
      let s = '';
      for (let k = ini; k < i; k++) s += String.fromCharCode(bytes[k]);
      return Number(s);
    };
    return {
      registro(el, vals) {
        for (let k = 0; k < el.props.length; k++) {
          const p = el.props[k];
          if (p.lista) {
            const m = tamanhoDaLista(proximo());
            const l = new Array(m);
            for (let j = 0; j < m; j++) l[j] = proximo();
            vals[k] = l;
          } else vals[k] = proximo();
        }
      },
      pular(el) {
        const vals = new Array(el.props.length);
        for (let r = 0; r < el.n; r++) this.registro(el, vals);
      },
    };
  }
  const le = cab.formato === 'binary_little_endian';
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let o = cab.inicio;
  const ler = (tipo) => {
    if (o + TAMANHO[tipo] > bytes.length) throw new Error(ACABOU);
    let v;
    switch (tipo) {
      case 'char': case 'int8': v = dv.getInt8(o); o += 1; break;
      case 'uchar': case 'uint8': v = dv.getUint8(o); o += 1; break;
      case 'short': case 'int16': v = dv.getInt16(o, le); o += 2; break;
      case 'ushort': case 'uint16': v = dv.getUint16(o, le); o += 2; break;
      case 'int': case 'int32': v = dv.getInt32(o, le); o += 4; break;
      case 'uint': case 'uint32': v = dv.getUint32(o, le); o += 4; break;
      case 'float': case 'float32': v = dv.getFloat32(o, le); o += 4; break;
      default: v = dv.getFloat64(o, le); o += 8;
    }
    return v;
  };
  return {
    registro(el, vals) {
      for (let k = 0; k < el.props.length; k++) {
        const p = el.props[k];
        if (p.lista) {
          const m = tamanhoDaLista(ler(p.tipoN));
          const l = new Array(m);
          for (let j = 0; j < m; j++) l[j] = ler(p.tipo);
          vals[k] = l;
        } else vals[k] = ler(p.tipo);
      }
    },
    pular(el) {
      if (el.props.every((p) => !p.lista)) { o += el.n * el.props.reduce((s, p) => s + TAMANHO[p.tipo], 0); return; }
      const vals = new Array(el.props.length);
      for (let r = 0; r < el.n; r++) this.registro(el, vals);
    },
  };
}
