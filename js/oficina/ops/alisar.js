// Etapa 1.11c2 — alisar a superfície (tira o ruído do gerador sem murchar a peça).
// Receita: { intensidade (1..10), limite (mm, quanto cada ponto pode andar), quina (graus),
//            selecao? (compacta, ver selecao.js: só a seleção é alisada) }
// Os triângulos não mudam (só as posições): a pintura do Bambu, a cor suave, as partes e
// a seleção ficam iguais.

import { alisarPosicoes, ErroAlisar, LIMITE_PADRAO, INTENSIDADE_PADRAO, QUINA_PADRAO } from '../nucleo/alisar.js';
import { expandir } from '../nucleo/selecao.js';

const fmt = (x, casas = 2) => String(Number(x.toFixed(casas))).replace('.', ',');

export const alisar = {
  tipo: 'alisar',
  editavel: false,
  pesada: true,
  limpaSelecao: false,

  rotulo(p = {}) {
    const onde = p.selecao ? ' da seleção' : '';
    return `Alisar a superfície${onde} (${fmt(Number(p.limite ?? LIMITE_PADRAO))} mm)`;
  },

  aplicar(malha, p = {}) {
    const info = alisarMalha(malha, p);
    return { volta: null, tela: 'refazer', info };
  },
};

/**
 * Alisa a malha (muda as posições). Devolve { pontos, maximo, medio, parados, total, frase }
 * e, com marcarMudancas, novos (triângulos que andaram perto do limite) e virados (os que
 * andaram um pouco), para o mapa de "quanto andou" na prévia.
 */
export function alisarMalha(malha, p = {}, { marcarMudancas = false, aoProgresso = null } = {}) {
  const nT = malha.indices.length / 3;
  let mascara = null;
  if (p.selecao) {
    mascara = expandir(p.selecao, nT);
    if (!mascara) throw new ErroAlisar('A seleção deste passo é de outra versão do modelo.');
  }
  // posições em Float64 durante o cálculo (Float32 de volta se a malha usa Float32)
  const r = alisarPosicoes(malha.posicoes, malha.indices, {
    intensidade: p.intensidade ?? INTENSIDADE_PADRAO,
    limite: p.limite ?? LIMITE_PADRAO,
    quina: p.quina ?? QUINA_PADRAO,
    mascara,
    aoProgresso,
  });
  const limite = Number(p.limite ?? LIMITE_PADRAO);
  const info = {
    pontos: r.pontos, maximo: r.maximo, medio: r.medio, parados: r.parados, total: r.total,
    frase: r.pontos
      ? `${r.pontos.toLocaleString('pt-BR')} pontos andaram (em média ${fmt(r.medio, 3)} mm, no máximo ${fmt(r.maximo, 2)} mm); ${r.parados.toLocaleString('pt-BR')} pontos de quina ou borda ficaram no lugar.`
      : 'Nada andou: a superfície já está lisa (ou é só quina).',
  };
  if (marcarMudancas) {
    const I = malha.indices, A = r.andou;
    const muito = [], pouco = [];
    for (let t = 0; t < nT; t++) {
      const a = Math.max(A[I[t * 3]], A[I[t * 3 + 1]], A[I[t * 3 + 2]]);
      if (a >= limite * 0.6) muito.push(t);
      else if (a >= limite * 0.25) pouco.push(t);
    }
    info.novos = Uint32Array.from(muito);
    info.virados = Uint32Array.from(pouco);
  }
  return info;
}
