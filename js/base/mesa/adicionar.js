// Operação: adicionar outro modelo ao projeto (sem trocar o que já está aberto).
// Pesada: o arquivo é lido no worker e as peças dele entram no fim da malha.
//
// Receita: { chave, nome, textura }
//   chave  o arquivo guardado pela camada de armazenamento (coleção "arquivos"); o
//          app o entrega já lido ao worker (contexto.anexos[chave] = malha lida)
//   nome   nome do arquivo, para o rótulo
//   textura { limite, lado }: quanto a textura pode dividir a superfície (do aparelho que
//          adicionou). Fica na receita para o modelo entrar sempre com os mesmos
//          triângulos: a pintura feita nele depende disso
// As peças novas vão juntas (como estão no arquivo) para o lugar livre mais perto do
// centro de uma placa; sem lugar, para uma placa nova. Os filamentos das partes
// continuam com o número que tinham no arquivo.

import { IMPRESSORA } from '../../config.js';
import { ganharPosicao } from '../lugar-da-imagem.js';
import { levarParaPlaca, caixaDoObjeto, origemPlaca, acharLugar, deslocarObjeto } from '../placas.js';
import { atualizarResumo } from '../pintura.js';
import { garantirEstrutura } from '../projeto.js';
import { novaPlaca } from './placas.js';

// cor da peça (cinza claro) para os triângulos sem cor suave quando o outro modelo tem
const COR_SEM_COR = [223, 227, 232];

export const adicionar = {
  tipo: 'adicionar',
  editavel: false,
  pesada: true,
  limpaSelecao: true,
  precisaAnexo: true,

  rotulo(p) {
    return `Adicionar ${p.nome || 'modelo'}`;
  },

  aplicar(malha, p, contexto = {}) {
    const outra = contexto.anexos && contexto.anexos[p.chave];
    if (!outra) throw new Error(`O arquivo "${p.nome || 'adicionado'}" não está mais guardado neste navegador.`);
    garantirEstrutura(outra);
    levarParaPlaca(malha);
    const nObj0 = malha.objetos.length;
    juntarMalhas(malha, outra);
    const novos = Array.from({ length: malha.objetos.length - nObj0 }, (_, i) => nObj0 + i);
    const info = colocarGrupo(malha, novos);
    if (malha.pinturaCor) atualizarResumo(malha);
    if (malha.arquivo3mf) malha.arquivo3mf.ordemPreservada = false;
    return { volta: null, tela: 'refazer', info: { pecas: novos.length, novos, avisos: info.avisos } };
  },
};

/** Acrescenta a malha "b" no fim da malha "a" (posições, triângulos, pintura, cor, objetos). */
export function juntarMalhas(a, b) {
  const nvA = a.posicoes.length / 3, ntA = a.indices.length / 3;
  const nvB = b.posicoes.length / 3, ntB = b.indices.length / 3;
  const Tipo = a.posicoes.constructor === Float64Array || b.posicoes.constructor === Float64Array ? Float64Array : Float32Array;
  const pos = new Tipo((nvA + nvB) * 3);
  pos.set(a.posicoes);
  pos.set(b.posicoes, nvA * 3);
  const idx = new Uint32Array((ntA + ntB) * 3);
  idx.set(a.indices);
  for (let i = 0; i < b.indices.length; i++) idx[ntA * 3 + i] = b.indices[i] + nvA;
  const juntarPintura = (pa, pb, campo) => {
    if (!pa && !pb) return null;
    const da = pa ? pa[campo] : new Uint8Array(0), db = pb ? pb[campo] : new Uint8Array(0);
    const dados = new Uint8Array(da.length + db.length);
    dados.set(da);
    dados.set(db, da.length);
    const inicio = new Uint32Array(ntA + ntB + 1);
    if (pa) inicio.set(pa.inicio.subarray(0, ntA + 1));
    for (let t = 0; t <= ntB; t++) inicio[ntA + t] = da.length + (pb ? pb.inicio[t] : 0);
    return campo === 'codigos' ? { codigos: dados, inicio, resumo: null } : { atributos: dados, inicio };
  };
  a.pinturaCor = juntarPintura(a.pinturaCor, b.pinturaCor, 'codigos');
  a.pinturaOutros = juntarPintura(a.pinturaOutros, b.pinturaOutros, 'atributos');
  if (a.corSuave || b.corSuave) {
    const cs = new Uint8Array((ntA + ntB) * 9);
    const encher = (de, ate) => { for (let t = de; t < ate; t++) for (let k = 0; k < 3; k++) cs.set(COR_SEM_COR, t * 9 + k * 3); };
    if (a.corSuave) cs.set(a.corSuave); else encher(0, ntA);
    if (b.corSuave) cs.set(b.corSuave, ntA * 9); else encher(ntA, ntA + ntB);
    a.corSuave = cs;
  }
  for (const o of b.objetos) {
    a.objetos.push({
      ...o,
      uid: 0, // peça nova: ganha o número dela depois (numerarPecas)
      primeiroTriangulo: o.primeiroTriangulo + ntA,
      partes: o.partes.map((pt) => ({
        ...pt,
        primeiroTriangulo: pt.primeiroTriangulo + ntA,
        primeiroVertice: pt.numVertices > 0 ? (pt.primeiroVertice | 0) + nvA : 0,
      })),
    });
  }
  a.posicoes = pos;
  a.indices = idx;
  // filamentos: o modelo aberto manda; os que faltarem vêm do arquivo novo
  if (b.filamentos && b.filamentos.length > (a.filamentos || []).length) {
    a.filamentos = [...(a.filamentos || []), ...b.filamentos.slice((a.filamentos || []).length)];
  }
}

/**
 * Põe as peças novas (juntas, como no arquivo) no lugar livre mais perto do centro de
 * uma placa; sem lugar em nenhuma, numa placa nova. Peças sem posição ganham uma.
 */
export function colocarGrupo(malha, novos) {
  const caixas = novos.map((io) => caixaDoObjeto(malha, io));
  const g = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (const c of caixas) for (let e = 0; e < 3; e++) { g.min[e] = Math.min(g.min[e], c.min[e]); g.max[e] = Math.max(g.max[e], c.max[e]); }
  const sx = g.max[0] - g.min[0], sy = g.max[1] - g.min[1];
  const dentro = new Set(novos);
  let alvo = null, ip = -1;
  for (let i = 0; i < malha.placas.length && !alvo; i++) {
    const ocupadas = malha.placas[i].objetos.filter((x) => !dentro.has(x)).map((x) => caixaDoObjeto(malha, x));
    const lugar = acharLugar(origemPlaca(i, malha.placas.length), sx, sy, ocupadas);
    if (lugar) { alvo = lugar; ip = i; }
  }
  const avisos = [];
  if (!alvo) {
    novaPlaca(malha, (o, d) => { if (!dentro.has(o)) deslocarObjeto(malha, o, d); });
    ip = malha.placas.length - 1;
    const o = origemPlaca(ip, malha.placas.length);
    alvo = [o[0] + IMPRESSORA.mesaX / 2, o[1] + IMPRESSORA.mesaY / 2];
    avisos.push('Não coube nas placas que já existiam: o modelo foi para uma placa nova.');
  }
  const d = [alvo[0] - (g.min[0] + g.max[0]) / 2, alvo[1] - (g.min[1] + g.max[1]) / 2, -g.min[2]];
  novos.forEach((io, k) => {
    const o = malha.objetos[io];
    if (!o.matriz) {
      // a origem da peça no 3MF fica no centro de baixo dela (como levarParaPlaca)
      const c = caixas[k];
      const c0 = [(c.min[0] + c.max[0]) / 2, (c.min[1] + c.max[1]) / 2, c.min[2]];
      ganharPosicao(o, c0);
      o.matriz = [1, 0, 0, 0, 1, 0, 0, 0, 1, ...c0];
    }
    deslocarObjeto(malha, io, d);
  });
  for (const pl of malha.placas) pl.objetos = pl.objetos.filter((x) => !dentro.has(x));
  malha.placas[ip].objetos = [...malha.placas[ip].objetos, ...novos].sort((a, b) => a - b);
  return { placa: ip, avisos };
}
