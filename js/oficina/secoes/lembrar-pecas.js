// Seção: escolhas guardadas por número de peça (escondidas, escolhidas, copiadas, opções
// do conserto). O número (índice) de uma peça muda quando outra é excluída, separada ou
// volta pelo desfazer; por isso, antes de o modelo mudar, cada escolha é anotada pelo uid
// da peça (js/base/projeto.js, numerarPecas) e depois reencontrada no modelo novo.

import { estado } from '../estado.js';

/** Anota as escolhas de agora pelo uid. Chamar com o modelo ainda na memória; devolve null sem modelo. */
export function lembrarPecas() {
  const m = estado.malha;
  if (!m) return null;
  const uid = (io) => (m.objetos[io] ? m.objetos[io].uid : 0);
  const cores = estado.conserto.cores;
  return {
    proximoUid: m.proximoUid,
    ocultos: [...estado.ocultos].map(uid),
    travadas: [...estado.travadas].map(uid),
    escolhidas: estado.pecas.escolhidas.map(uid),
    fora: estado.conserto.fora.map(uid),
    porPeca: Object.entries(cores.porPeca).map(([io, v]) => [uid(Number(io)), v]),
    espelho: uid(estado.tinta.espelhoObjeto),
  };
}

/**
 * Reencontra as escolhas no modelo novo (peça que não existe mais sai da escolha).
 * editou: um passo antigo mudou ou saiu. Se com isso o total de peças criadas mudou, os
 * números seguintes também mudaram: esquece as escolhas em vez de arriscar trocar a peça.
 */
export function reencontrarPecas(antes, { editou = false } = {}) {
  const m = estado.malha;
  if (!m || !antes) return;
  if (editou && m.proximoUid !== antes.proximoUid) { esquecerPecas(); return; }
  const onde = new Map(m.objetos.map((o, io) => [o.uid, io]));
  const achar = (lista) => lista.filter((u) => onde.has(u)).map((u) => onde.get(u)).sort((a, b) => a - b);
  const ocultos = achar(antes.ocultos);
  estado.ocultos.clear();
  // fica pelo menos uma peça à mostra
  if (ocultos.length < m.objetos.length) for (const io of ocultos) estado.ocultos.add(io);
  estado.travadas.clear();
  for (const io of achar(antes.travadas || [])) estado.travadas.add(io);
  estado.pecas.escolhidas = achar(antes.escolhidas);
  if (!copiadasAgora()) estado.pecas.copiadas = null;
  estado.conserto.fora = achar(antes.fora);
  estado.conserto.cores.porPeca = Object.fromEntries(antes.porPeca.filter(([u]) => onde.has(u)).map(([u, v]) => [onde.get(u), v]));
  if (onde.has(antes.espelho)) estado.tinta.espelhoObjeto = onde.get(antes.espelho);
  else Object.assign(estado.tinta, { espelhoObjeto: 0, espelhoDesloca: 0 });
}

/** Modelo novo (ou outro projeto): nenhuma escolha do anterior vale. */
export function esquecerPecas() {
  estado.ocultos.clear();
  estado.travadas.clear();
  estado.pecas.escolhidas = [];
  estado.pecas.copiadas = null;
  estado.conserto.fora = [];
  // as escolhas das cores (2.9b) são de cada modelo: peças e aberturas pelo número
  estado.conserto.cores.porPeca = {};
  Object.assign(estado.conserto.cores, { fora: [], juntas: [], marcadas: [] });
  Object.assign(estado.tinta, { espelhoObjeto: 0, espelhoDesloca: 0 });
}

/** Índices, no modelo de agora, das peças copiadas (Ctrl+C); null se alguma não existe mais. */
export function copiadasAgora() {
  const c = estado.pecas.copiadas, m = estado.malha;
  if (!c || !m) return null;
  const lista = c.uids.map((u) => m.objetos.findIndex((o) => o.uid === u));
  return lista.includes(-1) ? null : lista;
}
