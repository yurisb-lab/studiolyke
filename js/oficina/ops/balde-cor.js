// Operação: balde de tinta (etapa 3.1b) — uma região inteira num filamento só.
//
// Receita: { alvo (formato compacto da seleção: 255 = triângulo inteiro, 1 a 18 = só os
//            pedaços daquele filamento na pintura fina), filamento, alcance, espelho }

import { filamentoDaParte, todasAsPartes } from '../../base/projeto.js';
import { folha, trocarCores, ESTADO_MAXIMO } from '../../base/io/pintura-bambu.js';
import { expandir, partePorTriangulo, INTEIRO } from '../nucleo/selecao.js';
import { pintarTriangulos, desfazerPintura } from './pincel-cor.js';
import { FICHAS } from '../fichas.js';

export const baldeCor = {
  ...FICHAS['balde-cor'],

  aplicar(malha, p, { guardarVolta = false } = {}) {
    const alvo = expandir(p.alvo, malha.indices.length / 3);
    if (!alvo) throw new Error('A região deste passo é de outra versão do modelo.');
    const parteDe = partePorTriangulo(malha);
    const fils = todasAsPartes(malha).map(({ parte, objeto }) => filamentoDaParte(parte, objeto));
    const novoCodigo = (t, estado, { nib, ini, fim }) => {
      let novo;
      if (alvo[t] === INTEIRO) novo = estado ? folha(estado) : [];
      else {
        if (fim === ini) return null;
        const mapa = new Array(ESTADO_MAXIMO + 1).fill(null);
        mapa[alvo[t]] = estado;
        if (fils[parteDe[t]] === alvo[t]) mapa[0] = estado;
        novo = trocarCores(nib, ini, fim, mapa);
        if (!novo) return null;
      }
      if (novo.length === fim - ini) {
        let k = 0;
        while (k < novo.length && novo[k] === nib[ini + k]) k++;
        if (k === novo.length) return null; // já era assim
      }
      return novo;
    };
    return pintarTriangulos(malha, alvo, p.filamento, novoCodigo, guardarVolta);
  },

  desfazer(malha, p, volta) {
    return desfazerPintura(malha, volta);
  },
};
