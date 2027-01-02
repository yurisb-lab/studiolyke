// A lista da placa de amostras da textura: cada desenho no tamanho de começar e num maior.
import { PADROES } from './nucleo/padroes-textura.js';

const MAIOR = { lyke: 1.5, madeira: 1.6 };
export const LEGENDA_DAS_AMOSTRAS = Object.freeze(Object.keys(PADROES).filter((p) => p !== 'foto').flatMap((padrao) => {
  const d = PADROES[padrao];
  return [d.tamanho, Math.round(d.tamanho * (MAIOR[padrao] || 1.8) * 2) / 2].map((tamanho, i) => ({ padrao, nome: d.nome, tamanho, fundo: Math.round(Math.min(1.2, d.fundo * (i ? 1.3 : 1)) * 10) / 10 }));
}).map((a, i) => Object.freeze({ numero: i + 1, ...a })));
