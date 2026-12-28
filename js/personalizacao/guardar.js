// "Meus arquivos" (4.9a): os arquivos comprados guardados no aparelho, pela camada única de
// armazenamento (coleção "perfis"). Com a nuvem ligada (4.10), vão também para o Firebase do
// Yuri, fechado para os dois e-mails da casa. Nada disto vai para o site nem para o GitHub.
//
//   meus-arquivos       a lista: [{ id, nome, texto, quando, usado, miniatura, tamanho, bytes,
//                       projeto?, desenho?, grupo? }] (os três últimos: projetos.js)
//   meu-arquivo:<id>    o que pesa: { arquivo (Blob), nomeDoArquivo, achado, texto, fonte, medida, receita }
//   nuvem-apagados      o que foi apagado aqui e a nuvem ainda não sabe: [{ id, quando }]
//
// Na ficha, para a nuvem: mandar = precisa subir (o nome da versão nova); nuvem = a versão que
// está lá ({ geracao, pedacos, bytes, gzip }); semDados = só a ficha chegou, baixa ao abrir;
// mandarFicha = mudou só o nome ou o grupo (sobe a ficha, sem o arquivo).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import * as armazenamento from '../base/armazenamento.js';
import { novoId } from '../base/historico.js';
import { emFila } from '../base/fila.js';
import { arrumar } from './projetos.js';

const LISTA = 'meus-arquivos';
const APAGADOS = 'nuvem-apagados';
const chave = (id) => `meu-arquivo:${id}`;
export const MAX_NOME_DO_ARQUIVO = 60;
const limpar = (nome) => String(nome ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NOME_DO_ARQUIVO);
const naFila = (fazer) => emFila(LISTA, fazer);

/** Os arquivos guardados, o usado por último primeiro. */
export async function listarArquivos() {
  const l = await armazenamento.ler('perfis', LISTA, []);
  return (Array.isArray(l) ? l.filter((f) => f && f.id && f.nome).map(arrumar) : []).sort((a, b) => (b.usado || b.quando || 0) - (a.usado || a.quando || 0));
}

const gravarLista = (l) => armazenamento.gravar('perfis', LISTA, l);

/** Guarda um arquivo novo. dados: o que pesa; o resto vai para a lista. Devolve o registro. */
export async function guardarArquivo({ nome, dados, ...ficha }) {
  const f = { ...ficha, id: novoId(), nome: limpar(nome) || 'Arquivo', quando: Date.now(), usado: Date.now(), bytes: dados.arquivo.size, mandar: novoId() };
  await armazenamento.gravar('perfis', chave(f.id), dados); // o que pesa primeiro: sem espaço, nada aparece pela metade
  await naFila(async () => gravarLista([f, ...(await listarArquivos())]));
  return f;
}

/** Põe um arquivo que veio da cópia de segurança. Se ele já está aqui, fica o daqui (false). */
export function trazerArquivo({ mandar, mandarFicha, nuvem, semDados, ...ficha }, dados) {
  return naFila(async () => {
    const l = await listarArquivos(), daqui = l.find((f) => f.id === ficha.id);
    if (daqui && !daqui.semDados) return false;
    await armazenamento.gravar('perfis', chave(ficha.id), dados);
    await gravarLista(daqui ? l.map((f) => (f === daqui ? { ...f, semDados: false } : f))
      : [...l, { ...ficha, nome: limpar(ficha.nome) || 'Arquivo', bytes: dados.arquivo.size }]);
    return true;
  });
}

/** O que pesa de um arquivo, ou null. */
export async function lerArquivo(id) {
  const d = await armazenamento.ler('perfis', chave(id), null);
  return d && d.arquivo && d.achado ? d : null;
}

/** Muda a ficha da lista e, se vier, o que pesa (junta com o que já estava, e a nuvem recebe de novo). */
export function mudarArquivo(id, ficha = {}, dados = null) {
  return naFila(async () => {
    if (dados) {
      const antes = await armazenamento.ler('perfis', chave(id), null);
      if (!antes) return null; // (apagado em outra aba)
      await armazenamento.gravar('perfis', chave(id), { ...antes, ...dados });
    }
    const l = await listarArquivos(), f = l.find((x) => x.id === id);
    if (!f) return null;
    const nova = { ...f, ...ficha, ...(dados ? { mandar: novoId() } : {}), id, nome: limpar(ficha.nome ?? f.nome) || f.nome };
    await gravarLista(l.map((x) => (x.id === id ? nova : x)));
    return nova;
  });
}

/** Muda o nome ou o grupo de um projeto inteiro (todos os desenhos dele). campos: { nome?, grupo? }. */
export function mudarProjeto(ids, campos) {
  return naFila(async () => gravarLista((await listarArquivos()).map((f) => (ids.includes(f.id)
    ? { ...f, ...campos, nome: limpar(campos.nome ?? f.nome) || f.nome, mandarFicha: novoId() } : f))));
}

/** Troca a foto do cartão. As de antes da v0.0.6 não tinham as outras placas (a tampa do estojo): fotoInteira marca as novas. */
export function mudarFoto(id, miniatura) {
  return naFila(async () => gravarLista((await listarArquivos()).map((f) => (f.id === id ? { ...f, miniatura, fotoInteira: true, mandarFicha: novoId() } : f))));
}

/** Apaga e devolve a função que põe de volta (o Desfazer). */
export async function tirarArquivo(id) {
  const [f, dados] = await naFila(async () => {
    const l = await listarArquivos(), daqui = l.find((x) => x.id === id), pesado = await armazenamento.ler('perfis', chave(id), null);
    if (!daqui) return [null, null];
    await anotarApagado(id);
    await gravarLista(l.filter((x) => x.id !== id));
    await armazenamento.apagar('perfis', chave(id));
    return [daqui, pesado];
  });
  if (!f) return async () => {};
  return () => naFila(async () => {
    const aTempo = await esquecerApagado(id); // a nuvem ainda não soube: volta como estava
    if (dados) await armazenamento.gravar('perfis', chave(id), dados);
    await gravarLista([...(await listarArquivos()).filter((x) => x.id !== id), aTempo || !dados ? f : { ...f, mandar: novoId() }]);
  });
}

// --- o que foi apagado aqui e a nuvem ainda não sabe (arquivos e fontes) ------------------

export async function listarApagados() {
  const l = await armazenamento.ler('perfis', APAGADOS, []);
  return Array.isArray(l) ? l.filter((x) => x && x.id) : [];
}
export const anotarApagado = (id) => emFila(APAGADOS, async () => armazenamento.gravar('perfis', APAGADOS, [...(await listarApagados()).filter((x) => x.id !== id), { id, quando: Date.now() }]));
/** Tira da lista. Devolve se ainda estava lá. */
export const esquecerApagado = (id) => emFila(APAGADOS, async () => {
  const l = await listarApagados(), resto = l.filter((x) => x.id !== id);
  if (resto.length !== l.length) await armazenamento.gravar('perfis', APAGADOS, resto);
  return resto.length !== l.length;
});

// --- o que a sincronização muda (sincronizar.js) ------------------------------------------

/** Mudança feita pela nuvem. mudar(ficha | null) devolve a ficha nova, null (tira daqui) ou undefined (fica como está). */
export function mudarPelaNuvem(id, mudar) {
  return naFila(async () => {
    const l = await listarArquivos(), f = l.find((x) => x.id === id) || null, nova = mudar(f);
    if (nova === undefined) return false;
    await gravarLista(nova ? (f ? l.map((x) => (x === f ? nova : x)) : [...l, nova]) : l.filter((x) => x !== f));
    if (!nova || nova.semDados) await armazenamento.apagar('perfis', chave(id));
    return true;
  });
}

/** O que pesa chegou da nuvem. Devolve false se, enquanto baixava, o arquivo mudou ou saiu. */
export function receberDados(id, geracao, dados) {
  return naFila(async () => {
    const l = await listarArquivos(), f = l.find((x) => x.id === id);
    if (!f || !f.nuvem || f.nuvem.geracao !== geracao) return false;
    if (!f.semDados) return true; // outra aba já baixou
    await armazenamento.gravar('perfis', chave(id), dados);
    await gravarLista(l.map((x) => (x === f ? { ...f, semDados: false } : x)));
    return true;
  });
}
