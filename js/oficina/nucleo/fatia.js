// Fatia de teste da emenda (etapa 2.7): as contas leves que a tela usa (espessura, tamanho
// da emenda, quando sugerir "só em volta do conector"). A fatia em si é feita no worker,
// por js/oficina/ops/fatia-teste.js.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { PAREDE } from '../padroes.js';

export const ESPESSURA_FATIA = 15; // mm de cada lado da emenda (o padrão)
export const ESPESSURA_MIN = 8;
export const ESPESSURA_MAX = 40;
export const FACE_GRANDE = 60; // mm: emenda maior que isso, o app sugere "só em volta"
const SOBRA_FUNDO = 1; // mm além do fundo do furo + parede

/** Fundo do furo mais fundo da emenda + parede + sobra (mm, de meio em meio); 0 sem conector. */
export function fundoDaEmenda(e) {
  let f = 0;
  for (const c of (e && e.conectores) || []) if (Number.isFinite(c.fundo)) f = Math.max(f, c.fundo);
  return f > 0 ? Math.ceil((f + PAREDE + SOBRA_FUNDO) * 2) / 2 : 0;
}

/** A espessura que vale (mm): a pedida, entre 8 e 40, e nunca menos que o fundo do furo. */
export function espessuraDaFatia(e, pedida = ESPESSURA_FATIA) {
  const x = Number.isFinite(Number(pedida)) && Number(pedida) > 0 ? Number(pedida) : ESPESSURA_FATIA;
  return Math.max(Math.min(ESPESSURA_MAX, Math.max(ESPESSURA_MIN, x)), fundoDaEmenda(e));
}

/** Largura e altura da emenda (mm), pelo retângulo das faces no plano; null sem ele. */
export function tamanhoDaEmenda(e) {
  if (!e || !e.caixa) return null;
  return [e.caixa[2] - e.caixa[0], e.caixa[3] - e.caixa[1]];
}

/** Vale sugerir "Só em volta do conector"? (a emenda é grande e tem conector) */
export function sugerirSoConector(e) {
  const t = tamanhoDaEmenda(e);
  return !!t && Math.max(t[0], t[1]) > FACE_GRANDE && !!(e.conectores && e.conectores.length);
}

/** A emenda dá fatia? (a divisão guardou o plano dela) */
export const temFatia = (e) => !!(e && e.plano && e.caixa);
