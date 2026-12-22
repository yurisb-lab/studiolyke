// Operação: trocar uma cor por outra (etapa 3.2b), na pintura e no corpo das peças.
//
// Receita: { de, para (filamentos, 1 a 18), partes (índices em todasAsPartes), nome }
//
// A parte cujo corpo é da cor "de" troca de filamento (não precisa pintar triângulo por
// triângulo); a pintura "de" vira "para". As outras cores ficam exatamente como estão.
// No modelo colorido (textura ou cor por ponto) o filamento do corpo não muda: onde ele
// aparece na tela, a cor nova entra como pintura.

import { corSimples, trocarCodigos, restaurarPintura, bytesDaVolta, trocarCorNaTela } from '../../base/pintura.js';
import { todasAsPartes, filamentoDaParte, trocarFilamento } from '../../base/projeto.js';
import { folha, analisar, trocarCores, ESTADO_MAXIMO } from '../../base/io/pintura-bambu.js';
import { garantirFilamentos } from './pintar.js';
import { FICHAS } from '../fichas.js';

export const trocarCor = {
  ...FICHAS['trocar-cor'],

  aplicar(malha, p, { guardarVolta = false } = {}) {
    const de = Math.round(Number(p.de)), para = Math.round(Number(p.para));
    for (const F of [de, para]) if (!(F >= 1 && F <= ESTADO_MAXIMO)) throw new Error(`A pintura do Bambu vai só do filamento 1 ao ${ESTADO_MAXIMO}.`);
    if (de === para) return { volta: null, mudaram: 0, nada: true };
    const partes = todasAsPartes(malha);
    const cor = malha.pinturaCor;
    const escolhidas = [...new Set(p.partes)].sort((a, b) => partes[a]?.parte.primeiroTriangulo - partes[b]?.parte.primeiroTriangulo);
    if (escolhidas.some((k) => !partes[k])) throw new Error('A parte deste passo não existe mais.');

    const triangulos = [], novos = [], corpos = [];
    const inteiro = folha(para);
    for (const k of escolhidas) {
      const { parte, objeto, indiceObjeto } = partes[k];
      const fil = filamentoDaParte(parte, objeto);
      const corpo = fil === de && temCorpo(parte);
      const pintarCorpo = corpo && !!malha.corSuave && definido(malha, fil);
      if (corpo && !malha.corSuave) corpos.push({ io: indiceObjeto, ip: objeto.partes.indexOf(parte) });
      const novoFil = corpo && !malha.corSuave ? para : fil;
      // na cor do próprio corpo, a pintura sai (no modelo colorido ela fica: sem ela aparece a cor do modelo)
      const estado = novoFil === para && !malha.corSuave ? 0 : para;
      const mapa = new Array(ESTADO_MAXIMO + 1).fill(null);
      mapa[de] = estado;
      if (pintarCorpo) mapa[0] = para;
      if (novoFil !== fil) mapa[para] = 0;
      if (!cor && !pintarCorpo) continue;
      const fim = parte.primeiroTriangulo + parte.numTriangulos;
      for (let t = parte.primeiroTriangulo; t < fim; t++) {
        const i0 = cor ? cor.inicio[t] : 0, i1 = cor ? cor.inicio[t + 1] : 0;
        const e = i1 > i0 ? corSimples(cor, t) : 0;
        if (e === -2) continue; // pintura que o app não entende: volta igual
        let novo;
        if (e >= 0) {
          if (mapa[e] == null || mapa[e] === e) continue;
          novo = mapa[e] === 0 ? [] : mapa[e] === para ? inteiro : folha(mapa[e]);
        } else {
          const { areas } = analisar(cor.codigos, i0, i1);
          if (!mapa.some((x, s) => x != null && x !== s && areas[s] > 0)) continue;
          novo = trocarCores(cor.codigos, i0, i1, mapa);
          if (!novo) continue;
        }
        triangulos.push(t);
        novos.push(novo);
      }
    }
    if (!triangulos.length && !corpos.length) return { volta: null, mudaram: 0, nada: true };

    const filamentos = malha.filamentos ? malha.filamentos.map((f) => ({ ...f })) : null;
    const extrusoras = corpos.map(({ io, ip }) => ({ io, ip, parte: malha.objetos[io].partes[ip].extrusora, objeto: malha.objetos[io].extrusora }));
    const usado = partes.some(({ parte, objeto }) => filamentoDaParte(parte, objeto) === para);
    garantirFilamentos(malha, para, null, triangulos, { definir: !usado });
    for (const { io, ip } of corpos) trocarFilamento(malha, io, ip, para);
    const volta = triangulos.length ? trocarCodigos(malha, triangulos, novos) : {};
    Object.assign(volta, { filamentos, extrusoras });
    return {
      volta: guardarVolta ? volta : null, voltaBytes: guardarVolta ? bytesDaVolta(volta) + 64 * extrusoras.length : 0,
      mudaram: triangulos.length, corpos: corpos.length, tela: 'pintura',
      // no modelo colorido o corpo pintado não tem faixa própria na tela: vai no remendo
      ...(malha.corSuave && triangulos.length ? { remendo: Uint32Array.from(triangulos) } : {}),
    };
  },

  desfazer(malha, p, volta) {
    if (volta.triangulos) restaurarPintura(malha, volta);
    // de trás para a frente: o filamento do objeto volta ao de antes da primeira troca
    for (const x of [...volta.extrusoras].reverse()) {
      malha.objetos[x.io].partes[x.ip].extrusora = x.parte;
      malha.objetos[x.io].extrusora = x.objeto;
    }
    if (volta.filamentos) malha.filamentos = volta.filamentos.map((f) => ({ ...f }));
    return { tela: 'pintura', ...(malha.corSuave && volta.triangulos ? { remendo: volta.triangulos } : {}) };
  },

  /** A tela já montada acompanha a troca sem ser refeita (rápido também em modelo grande). */
  naTela(tela, p) {
    for (const k of p.partes) trocarCorNaTela(tela, { de: p.de, para: p.para, parteIndice: k });
  },
};

const temCorpo = (parte) => !parte.subtipo || parte.subtipo === 'normal_part';
const definido = (m, n) => !!(m.filamentos && m.filamentos[n - 1] && m.filamentos[n - 1].definido);
