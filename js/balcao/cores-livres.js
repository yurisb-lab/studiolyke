// As quatro cores livres dos produtos de letra (blocos 4.7 e 4.8; decisão do Yuri em 28/12/2026).
//
// Nos outros produtos, o slot 1 do AMS é sempre preto e o 4 sempre branco. Nestes, os quatro
// mudam: é o que está no AMS na hora do pedido. A lista vale para todos os produtos com
// "coresLivres", fica guardada no aparelho e vai junto com cada pedido guardado (receita.cores).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import * as armazenamento from '../base/armazenamento.js';
import { SLOTS_AMS } from '../base/filamentos-ams.js';
import { CORES_PRONTAS, distanciaDasCores, nomeDaCorLivre } from '../base/nomes-das-cores.js';

const COLECAO = 'preferencias', CHAVE = 'balcao-cores-livres';
const COR_VALIDA = /^#[0-9a-f]{6}$/i;

export { CORES_PRONTAS, distanciaDasCores, nomeDaCorLivre };

/** Quatro cores válidas; o que faltar vem do AMS de sempre. */
export const normalizarCores = (cores) => SLOTS_AMS.map((s, i) => (Array.isArray(cores) && COR_VALIDA.test(String(cores[i])) ? String(cores[i]).toUpperCase() : s.cor.toUpperCase()));

/** As cores como lista de filamentos: [{ n, nome, cor }]. As do AMS guardam o nome que o Yuri deu. */
export const slotsDasCores = (cores) => normalizarCores(cores).map((cor, i) => ({ n: i + 1, cor, nome: (SLOTS_AMS.find((s) => s.cor.toUpperCase() === cor) || {}).nome || nomeDaCorLivre(cor) }));

let atuais = null;
/** As cores em uso (a mesma lista em todos os produtos livres). */
export const coresEmUso = () => atuais || normalizarCores(null);

export async function carregarCoresLivres() {
  const g = await armazenamento.ler(COLECAO, CHAVE, null).catch(() => null);
  atuais = g ? normalizarCores(g) : null;
  return coresEmUso();
}

/** Troca as cores em uso e guarda no aparelho. */
export function mudarCoresLivres(cores) {
  atuais = normalizarCores(cores);
  armazenamento.gravar(COLECAO, CHAVE, atuais).catch(() => {});
  return atuais;
}
