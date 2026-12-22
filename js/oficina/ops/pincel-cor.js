// Operação: um traço do pincel de cor ou da borracha (etapa 3.1a).
//
// O traço vira pintura do Bambu (paint_color): os triângulos de dentro ficam inteiros na
// cor, os da borda são divididos em pedaços pequenos (borda lisa) e a pintura que já
// estava fora do traço fica exatamente como era. A forma da peça não muda.
//
// Receita: { alvo (triângulos alcançados, formato compacto da seleção), pontos (Float32Array
//            x, y, z, raio; raio negativo = começa outra linha), filamento (0 = borracha),
//            ref (triângulo de referência), espelho (só para o nome) }

import { parteEspelhada, trocarCodigos, restaurarPintura, bytesDaVolta } from '../../base/pintura.js';
import { todasAsPartes, filamentoDaParte } from '../../base/projeto.js';
import { pintarSobre, ESTADO_MAXIMO } from '../../base/io/pintura-bambu.js';
import { expandir, partePorTriangulo } from '../nucleo/selecao.js';
import { formaDoTraco, regiaoDoTraco, passoDaBorda, acompanharPeca } from '../nucleo/tinta.js';
import { garantirFilamentos } from './pintar.js';
import { FICHAS } from '../fichas.js';

export const pincelCor = {
  ...FICHAS['pincel-cor'],

  aplicar(malha, p, { guardarVolta = false } = {}) {
    const alvo = expandir(p.alvo, malha.indices.length / 3);
    if (!alvo) throw new Error('O traço deste passo é de outra versão do modelo.');
    const forma = formaDoTraco(acompanharPeca(malha, p.ref, p.pontos));
    const regiao = regiaoDoTraco(forma);
    const passo = passoDaBorda(forma);
    const novoCodigo = (t, estado, ler) => pintarSobre(ler.nib, ler.ini, ler.fim, ler.a, ler.b, ler.c, regiao, null, estado, passo);
    return pintarTriangulos(malha, alvo, p.filamento, novoCodigo, guardarVolta);
  },

  desfazer(malha, p, volta) {
    return desfazerPintura(malha, volta);
  },
};

/** Cor (estado da pintura) que grava o filamento F numa parte: 0 quando é a cor dela mesma. */
export function estadoPara(malha, F, filDaParte) {
  if (!F) return 0;
  // no modelo colorido, "sem pintura" mostra a cor do modelo: grava o filamento sempre
  return F === filDaParte && !malha.corSuave ? 0 : F;
}

/**
 * Troca a pintura dos triângulos marcados. novoCodigo(t, estado, { nib, ini, fim, a, b, c })
 * devolve os nibbles novos ou null (fica igual). Devolve o resultado da operação.
 */
export function pintarTriangulos(malha, alvo, filamento, novoCodigo, guardarVolta) {
  const F = Math.round(Number(filamento) || 0);
  if (F < 0 || F > ESTADO_MAXIMO) throw new Error(`A pintura do Bambu vai só até o filamento ${ESTADO_MAXIMO}.`);
  const partes = todasAsPartes(malha);
  const parteDe = partePorTriangulo(malha);
  const daParte = partes.map(({ parte, objeto }) => ({
    estado: estadoPara(malha, F, filamentoDaParte(parte, objeto)), espelhada: parteEspelhada(objeto, parte),
  }));
  const P = malha.posicoes, I = malha.indices, cor = malha.pinturaCor;
  const vazio = new Uint8Array(0);
  const triangulos = [], novos = [];
  const v = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
  for (let t = 0; t < alvo.length; t++) {
    if (!alvo[t]) continue;
    const d = daParte[parteDe[t]];
    // a árvore da pintura usa a ordem de vértices do arquivo
    const r = novoCodigo(t, d.estado, {
      nib: cor ? cor.codigos : vazio, ini: cor ? cor.inicio[t] : 0, fim: cor ? cor.inicio[t + 1] : 0,
      a: v(I[t * 3]), b: v(I[t * 3 + (d.espelhada ? 2 : 1)]), c: v(I[t * 3 + (d.espelhada ? 1 : 2)]),
    });
    if (!r) continue;
    triangulos.push(t);
    novos.push(r);
  }
  if (!triangulos.length) return { volta: null, mudaram: 0, nada: true };
  const filamentos = malha.filamentos ? malha.filamentos.map((f) => ({ ...f })) : null;
  if (F) {
    const usado = partes.some(({ parte, objeto }) => filamentoDaParte(parte, objeto) === F);
    garantirFilamentos(malha, F, null, triangulos, { definir: !usado });
  }
  const volta = trocarCodigos(malha, triangulos, novos);
  volta.filamentos = filamentos;
  return { volta: guardarVolta ? volta : null, voltaBytes: guardarVolta ? bytesDaVolta(volta) : 0, mudaram: triangulos.length, remendo: volta.triangulos, tela: 'pintura' };
}

export function desfazerPintura(malha, volta) {
  restaurarPintura(malha, volta);
  if (volta.filamentos) malha.filamentos = volta.filamentos.map((f) => ({ ...f }));
  return { tela: 'pintura', remendo: volta.triangulos };
}

