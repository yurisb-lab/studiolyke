// Os quatro filamentos dos Mapas. Diferente do Balcão, aqui não há preto e branco fixos:
// os quatro slots são editáveis e, por padrão, pegam as cores principais da imagem do
// mapa ao gerar o relevo (paleta.js). A ordem é a dos papéis: 1 terreno, 2 água,
// 3 verde, 4 ruas (as receitas usam esses números por padrão).
//
// SLOTS é uma lista viva: carregar/mudar/aplicar trocam o conteúdo dela, então quem
// importou a lista já enxerga as cores certas. Guardada em 'preferencias', separada da
// lista do Balcão (base/filamentos-ams.js), que continua com o preto e o branco.

import * as armazenamento from '../base/armazenamento.js';
import { PAPEIS, CORES_DE_PARTIDA } from './paleta.js';

const COLECAO = 'preferencias';
const CHAVE = 'filamentos-mapas';

/** Os filamentos de partida (antes de olhar algum mapa). */
export const FILAMENTOS_MAPAS_PADRAO = Object.freeze(PAPEIS.map((papel, i) => Object.freeze({ n: i + 1, ...CORES_DE_PARTIDA[papel] })));

/** A lista em uso. */
export const SLOTS = FILAMENTOS_MAPAS_PADRAO.map((s) => ({ ...s }));

/** As cores vêm do mapa ao gerar (true) ou o Yuri escolheu à mão (false)? */
export const estadoPaleta = { automatica: true };

const COR_VALIDA = /^#[0-9a-f]{6}$/i;

/** Confere e completa uma lista (os quatro slots editáveis, nenhum fixo). */
export function normalizarFilamentosMapas(lista) {
  return FILAMENTOS_MAPAS_PADRAO.map((padrao, i) => {
    const s = Array.isArray(lista) ? lista[i] : null;
    if (!s || typeof s !== 'object') return { ...padrao };
    const nome = String(s.nome || '').trim().slice(0, 30) || padrao.nome;
    const cor = COR_VALIDA.test(String(s.cor || '')) ? String(s.cor).toUpperCase() : padrao.cor;
    return { n: padrao.n, nome, cor };
  });
}

function trocar(lista) {
  SLOTS.splice(0, SLOTS.length, ...normalizarFilamentosMapas(lista));
  return SLOTS;
}

const gravar = () => armazenamento.gravar(COLECAO, CHAVE, {
  automatica: estadoPaleta.automatica,
  slots: SLOTS.map(({ n, nome, cor }) => ({ n, nome, cor })),
}).catch(() => {});

/** Lê os filamentos guardados no aparelho (sem nada guardado: os de partida, automáticos). */
export async function carregarFilamentosMapas() {
  const g = await armazenamento.ler(COLECAO, CHAVE, null).catch(() => null);
  estadoPaleta.automatica = !(g && g.automatica === false);
  return trocar(g && g.slots);
}

/** O Yuri mudou o nome ou a cor de um slot: a paleta deixa de ser automática. */
export async function mudarFilamentoMapas(n, { nome, cor } = {}) {
  const atual = SLOTS.map((s) => ({ ...s }));
  const s = atual[n - 1];
  if (!s) return SLOTS;
  if (nome !== undefined) s.nome = nome;
  if (cor !== undefined) s.cor = cor;
  trocar(atual);
  estadoPaleta.automatica = false;
  await gravar();
  return SLOTS;
}

/** Põe as cores tiradas do mapa (paletaDoMapa) e volta a ser automática. */
export async function aplicarPaleta(lista) {
  trocar(lista);
  estadoPaleta.automatica = true;
  await gravar();
  return SLOTS;
}
