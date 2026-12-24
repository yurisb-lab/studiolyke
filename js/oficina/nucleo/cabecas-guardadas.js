// As cabeças guardadas (etapa 7.3), pela camada única de armazenamento (coleção "perfis"):
//   cabecas       a lista: [{ id, nome, quando, largura, tamanho, padrao, miniatura }]
//   cabeca:<id>   o que pesa: { arquivo (3MF, Blob), previa (triângulos da tela, Float32Array) }
// Servem a todos os projetos. Pôr uma cabeça num boneco copia o arquivo para o projeto, então
// apagar daqui não estraga nada que já foi feito.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import * as armazenamento from '../../base/armazenamento.js';
import { novoId } from '../../base/historico.js';

const LISTA = 'cabecas';
export const MAX_NOME = 30;
export const limparNome = (nome) => String(nome ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NOME);

export async function listarCabecas() {
  const l = await armazenamento.ler('perfis', LISTA, []);
  return Array.isArray(l) ? l.filter((c) => c && c.id && c.nome) : [];
}

/** Guarda uma cabeça nova (a mais nova fica em primeiro). Devolve o registro da lista. */
export async function gravarCabeca({ nome, arquivo, previa, ...dados }) {
  const c = { id: novoId(), nome: limparNome(nome) || 'Cabeça', quando: Date.now(), ...dados };
  await armazenamento.gravar('perfis', `cabeca:${c.id}`, { arquivo, previa });
  await armazenamento.gravar('perfis', LISTA, [c, ...(await listarCabecas())]);
  return c;
}

/** { arquivo, previa } ou null. */
export const lerCabeca = (id) => armazenamento.ler('perfis', `cabeca:${id}`, null);

export async function renomearCabeca(id, nome) {
  const n = limparNome(nome), l = await listarCabecas();
  if (n) await armazenamento.gravar('perfis', LISTA, l.map((c) => (c.id === id ? { ...c, nome: n } : c)));
}

/** Tira da lista e devolve a função que põe de volta (o Desfazer). */
export async function tirarCabeca(id) {
  const l = await listarCabecas(), i = l.findIndex((c) => c.id === id), dados = await lerCabeca(id);
  if (i < 0) return async () => {};
  await armazenamento.gravar('perfis', LISTA, l.filter((c) => c.id !== id));
  await armazenamento.apagar('perfis', `cabeca:${id}`);
  return async () => {
    if (dados) await armazenamento.gravar('perfis', `cabeca:${id}`, dados);
    const agora = await listarCabecas();
    agora.splice(Math.min(i, agora.length), 0, l[i]);
    await armazenamento.gravar('perfis', LISTA, agora);
  };
}
