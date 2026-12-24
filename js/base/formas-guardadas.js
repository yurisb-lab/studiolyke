// "Minhas formas" (C8c), pela camada única de armazenamento (coleção "perfis"):
//   formas-guardadas      a lista: [{ id, nome, quando, tamanho: [x, y, z], miniatura, balcao }]
//                         balcao: null, ou o que fica aberto no Balcão { nomes: [nome…], textos, cores }
//   forma-guardada:<id>   o que pesa: { itens (receitas, js/base/formas3d/objeto.js), nomes }
// Servem a todos os projetos: pôr uma na mesa copia a receita, então apagar daqui não estraga
// nada que já foi feito. É da base porque o Balcão também usa (C8d).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import * as armazenamento from './armazenamento.js';
import { novoId } from './historico.js';

const LISTA = 'formas-guardadas';
const chave = (id) => `forma-guardada:${id}`;
export const MAX_NOME_DA_FORMA = 40;
const limpar = (nome) => String(nome ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NOME_DA_FORMA);

export async function listarFormas() {
  const l = await armazenamento.ler('perfis', LISTA, []);
  return Array.isArray(l) ? l.filter((f) => f && f.id && f.nome) : [];
}

/** Guarda uma forma nova (a mais nova fica em primeiro). Devolve o registro da lista. */
export async function gravarForma({ nome, itens, nomes, ...dados }) {
  const f = { id: novoId(), nome: limpar(nome) || 'Forma', quando: Date.now(), balcao: null, ...dados };
  await armazenamento.gravar('perfis', chave(f.id), { itens, nomes });
  await armazenamento.gravar('perfis', LISTA, [f, ...(await listarFormas())]);
  return f;
}

/** { itens, nomes } ou null. */
export async function lerForma(id) {
  const d = await armazenamento.ler('perfis', chave(id), null);
  return d && Array.isArray(d.itens) && d.itens.length ? { itens: d.itens, nomes: Array.isArray(d.nomes) ? d.nomes : [] } : null;
}

/** Muda o registro da lista (nome, balcao). Devolve o registro novo ou null. */
export async function mudarForma(id, mudou) {
  const l = await listarFormas(), f = l.find((x) => x.id === id);
  if (!f) return null;
  const nova = { ...f, ...mudou, nome: limpar(mudou.nome ?? f.nome) || f.nome };
  await armazenamento.gravar('perfis', LISTA, l.map((x) => (x.id === id ? nova : x)));
  return nova;
}

/** Tira da lista e devolve a função que põe de volta (o Desfazer). */
export async function tirarForma(id) {
  const l = await listarFormas(), i = l.findIndex((f) => f.id === id), dados = await armazenamento.ler('perfis', chave(id), null);
  if (i < 0) return async () => {};
  await armazenamento.gravar('perfis', LISTA, l.filter((f) => f.id !== id));
  await armazenamento.apagar('perfis', chave(id));
  return async () => {
    if (dados) await armazenamento.gravar('perfis', chave(id), dados);
    const agora = await listarFormas();
    agora.splice(Math.min(i, agora.length), 0, l[i]);
    await armazenamento.gravar('perfis', LISTA, agora);
  };
}
