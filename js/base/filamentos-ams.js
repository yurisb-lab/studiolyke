// Os quatro filamentos do AMS da L.Y.K.E, comuns a todos os apps (Balcão, Mapas…).
// Regra da L.Y.K.E: o slot 1 é sempre preto e o 4 sempre branco; os slots 2 e 3 mudam
// conforme o filamento que está no AMS (nome e cor editáveis, guardados no aparelho).
//
// SLOTS_AMS é uma lista viva: carregarFilamentosAms() troca o conteúdo dela pelo que foi
// guardado, então quem importou a lista já enxerga as cores certas.

import * as armazenamento from './armazenamento.js';

const COLECAO = 'preferencias';
const CHAVE = 'filamentos-ams';

/** Os filamentos de fábrica (as cores do projeto da A1 do Yuri). */
export const FILAMENTOS_PADRAO = Object.freeze([
  Object.freeze({ n: 1, nome: 'Preto', cor: '#1A1A1A', fixo: true }),
  Object.freeze({ n: 2, nome: 'Azul-marinho', cor: '#1B2A6B' }),
  Object.freeze({ n: 3, nome: 'Bege', cor: '#D9C49A' }),
  Object.freeze({ n: 4, nome: 'Branco', cor: '#FFFFFF', fixo: true }),
]);

/** A lista em uso (viva: muda quando o Yuri edita ou quando carrega do aparelho). */
export const SLOTS_AMS = FILAMENTOS_PADRAO.map((s) => ({ ...s }));

const COR_VALIDA = /^#[0-9a-f]{6}$/i;

/** Confere e completa a lista guardada (slots 1 e 4 sempre os de fábrica). */
export function normalizarFilamentos(lista) {
  return FILAMENTOS_PADRAO.map((padrao, i) => {
    const s = Array.isArray(lista) ? lista[i] : null;
    if (padrao.fixo || !s || typeof s !== 'object') return { ...padrao };
    const nome = String(s.nome || '').trim().slice(0, 30) || padrao.nome;
    const cor = COR_VALIDA.test(String(s.cor || '')) ? String(s.cor).toUpperCase() : padrao.cor;
    return { n: padrao.n, nome, cor };
  });
}

function trocarConteudo(lista) {
  SLOTS_AMS.splice(0, SLOTS_AMS.length, ...normalizarFilamentos(lista));
  return SLOTS_AMS;
}

/** Lê os filamentos guardados no aparelho (sem nada guardado: os de fábrica). */
export async function carregarFilamentosAms() {
  const guardada = await armazenamento.ler(COLECAO, CHAVE, null).catch(() => null);
  return trocarConteudo(guardada);
}

/** Muda o nome e a cor de um slot (o 1 e o 4 não mudam) e guarda. */
export async function mudarFilamentoAms(n, { nome, cor } = {}) {
  const atual = SLOTS_AMS.map((s) => ({ ...s }));
  const s = atual[n - 1];
  if (!s || s.fixo) return SLOTS_AMS;
  if (nome !== undefined) s.nome = nome;
  if (cor !== undefined) s.cor = cor;
  trocarConteudo(atual);
  await armazenamento.gravar(COLECAO, CHAVE, SLOTS_AMS.map(({ n: num, nome: nm, cor: c }) => ({ n: num, nome: nm, cor: c }))).catch(() => {});
  return SLOTS_AMS;
}

/** A lista de filamentos que vai no 3MF (malha.filamentos). */
export function filamentosDaMalha(lista = SLOTS_AMS) {
  return lista.map((s) => ({ cor: s.cor, tipo: 'PLA', perfil: '', marca: '', novo: true, definido: true }));
}

/** Texto escuro ou claro sobre a cor (para o número dentro da bolinha). */
export function corClara(cor) {
  const n = parseInt(String(cor).slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150;
}
