// Rascunhos: o trabalho aberto em cada aba da Oficina, gravado sozinho a cada mudança.
// Cada aba tem o seu (chave "__rascunho:<aba>"), então duas abas abertas não apagam o
// trabalho uma da outra. O rascunho de uma aba que fechou, travou ou recarregou é o que o
// app oferece para "Continuar de onde parou".
// Este arquivo é leve de propósito: a tela inicial também usa.

import * as armazenamento from './armazenamento.js';
import { idDaAba, idAnterior, abasVivas, esperarSair } from './abas.js';

/** Começo da chave (sozinho: o rascunho único das versões até a v0.1.54). */
export const RASCUNHO = '__rascunho';
/** Quantos trabalhos de abas fechadas ficam esperando o "Continuar". */
export const MAX_RASCUNHOS = 2;

const chaveDaAba = (aba) => `${RASCUNHO}:${aba}`;
const abaDaChave = (chave) => (chave === RASCUNHO ? null : chave.slice(RASCUNHO.length + 1));
const ehRascunho = (chave) => typeof chave === 'string' && (chave === RASCUNHO || chave.startsWith(`${RASCUNHO}:`));

/** Vale a pena continuar? (só abrir um modelo, sem fazer nada, não conta) */
export const temTrabalho = (r) => !!(r && r.base && r.base.chaveArquivo
  && ((r.passos && r.passos.length) || (r.selecoes && r.selecoes.length) || r.id));

export async function gravarRascunho(registro) {
  await armazenamento.gravar('projetos', chaveDaAba(idDaAba()), { ...registro, alterado: Date.now() });
}

/** Apaga um rascunho (sem chave: o desta aba). */
export async function descartarRascunho(chave = chaveDaAba(idDaAba())) {
  await armazenamento.apagar('projetos', chave);
}

async function lerTodos() {
  const lista = [];
  for (const chave of (await armazenamento.listar('projetos')).filter(ehRascunho)) {
    const registro = await armazenamento.ler('projetos', chave, null);
    if (registro) lista.push({ chave, aba: abaDaChave(chave), registro });
  }
  return lista.sort((a, b) => (b.registro.alterado || 0) - (a.registro.alterado || 0));
}

/** Rascunhos de abas que já fecharam, do mais novo para o mais velho: [{ chave, aba, registro }]. */
export async function rascunhosSemAba() {
  const vivas = await abasVivas();
  return (await lerTodos()).filter((x) => x.aba !== idDaAba() && !(vivas && x.aba && vivas.has(x.aba)));
}

/**
 * O trabalho para "Continuar de onde parou": { chave, registro } ou null. Primeiro o desta
 * mesma aba antes de recarregar; senão, o mais novo das abas que fecharam. O que está
 * aberto agora em outra aba não entra.
 */
export async function rascunhoParaContinuar() {
  await esperarSair(idAnterior());
  const lista = (await rascunhosSemAba()).filter((x) => temTrabalho(x.registro));
  return lista.find((x) => x.aba && x.aba === idAnterior()) || lista[0] || null;
}

/** Este projeto salvo está aberto agora em outra aba? */
export async function abertoEmOutraAba(idProjeto) {
  if (!idProjeto) return false;
  const vivas = await abasVivas();
  if (!vivas) return false;
  return (await lerTodos()).some((x) => x.aba && x.aba !== idDaAba() && vivas.has(x.aba) && x.registro.id === idProjeto);
}
