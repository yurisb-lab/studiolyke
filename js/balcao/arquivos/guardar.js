// "Meus arquivos" (4.9a): os arquivos comprados guardados no aparelho, pela camada única de
// armazenamento (coleção "perfis"). Nada disto sai daqui: nem para o site, nem para o GitHub.
//
//   meus-arquivos       a lista: [{ id, nome, texto, quando, usado, miniatura, tamanho, bytes }]
//   meu-arquivo:<id>    o que pesa: { arquivo (Blob), nomeDoArquivo, achado, texto, fonte, medida, receita }
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import * as armazenamento from '../../base/armazenamento.js';
import { novoId } from '../../base/historico.js';

const LISTA = 'meus-arquivos';
const chave = (id) => `meu-arquivo:${id}`;
export const MAX_NOME_DO_ARQUIVO = 60;
const limpar = (nome) => String(nome ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NOME_DO_ARQUIVO);

/** Os arquivos guardados, o usado por último primeiro. */
export async function listarArquivos() {
  const l = await armazenamento.ler('perfis', LISTA, []);
  return (Array.isArray(l) ? l.filter((f) => f && f.id && f.nome) : []).sort((a, b) => (b.usado || b.quando || 0) - (a.usado || a.quando || 0));
}

const gravarLista = (l) => armazenamento.gravar('perfis', LISTA, l);

/** Guarda um arquivo novo. dados: o que pesa; o resto vai para a lista. Devolve o registro. */
export async function guardarArquivo({ nome, dados, ...ficha }) {
  const f = { ...ficha, id: novoId(), nome: limpar(nome) || 'Arquivo', quando: Date.now(), usado: Date.now(), bytes: dados.arquivo.size };
  await armazenamento.gravar('perfis', chave(f.id), dados); // o que pesa primeiro: sem espaço, nada aparece pela metade
  await gravarLista([f, ...(await listarArquivos())]);
  return f;
}

/** Põe um arquivo que veio da cópia de segurança. Se ele já está aqui, fica o daqui (false). */
export async function trazerArquivo(ficha, dados) {
  const l = await listarArquivos();
  if (l.some((f) => f.id === ficha.id)) return false;
  await armazenamento.gravar('perfis', chave(ficha.id), dados);
  await gravarLista([...l, { ...ficha, nome: limpar(ficha.nome) || 'Arquivo', bytes: dados.arquivo.size }]);
  return true;
}

/** O que pesa de um arquivo, ou null. */
export async function lerArquivo(id) {
  const d = await armazenamento.ler('perfis', chave(id), null);
  return d && d.arquivo && d.achado ? d : null;
}

/** Muda a ficha da lista e, se vier, o que pesa (junta com o que já estava). */
export async function mudarArquivo(id, ficha = {}, dados = null) {
  if (dados) {
    const antes = await armazenamento.ler('perfis', chave(id), null);
    if (!antes) return null; // (apagado em outra aba)
    await armazenamento.gravar('perfis', chave(id), { ...antes, ...dados });
  }
  const l = await listarArquivos(), f = l.find((x) => x.id === id);
  if (!f) return null;
  const nova = { ...f, ...ficha, id, nome: limpar(ficha.nome ?? f.nome) || f.nome };
  await gravarLista(l.map((x) => (x.id === id ? nova : x)));
  return nova;
}

/** Apaga e devolve a função que põe de volta (o Desfazer). */
export async function tirarArquivo(id) {
  const l = await listarArquivos(), f = l.find((x) => x.id === id), dados = await armazenamento.ler('perfis', chave(id), null);
  if (!f) return async () => {};
  await gravarLista(l.filter((x) => x.id !== id));
  await armazenamento.apagar('perfis', chave(id));
  return async () => {
    if (dados) await armazenamento.gravar('perfis', chave(id), dados);
    await gravarLista([...(await listarArquivos()).filter((x) => x.id !== id), f]);
  };
}
