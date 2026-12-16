// Caixa de entrada: um app deixa um modelo para outro app abrir (Mapas → Oficina,
// Balcão → Oficina, pacote vindo do chat → Balcão…).
// Os apps moram no mesmo endereço, então dividem o mesmo IndexedDB. A caixa usa a
// coleção 'arquivos' com chaves "caixa:<id>" (não precisa mudar a versão do banco,
// o que travaria com uma aba antiga aberta). Tudo passa pela camada de armazenamento,
// então no futuro a caixa também vai para o Drive sem mudar quem usa.

import * as armazenamento from './armazenamento.js';

const PREFIXO = 'caixa:';
const COLECAO = 'arquivos';
/** Itens esquecidos na caixa somem depois de 7 dias. */
const VALIDADE_MS = 7 * 24 * 3600 * 1000;

function novoId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/**
 * Deixa um arquivo na caixa para outro app.
 * @param {{nome: string, dados: Blob, destino: string, origem?: string, tipo?: string}} item
 * @returns {Promise<string>} o id do item
 */
export async function guardarNaCaixa({ nome, dados, destino, origem = '', tipo = '' }) {
  if (!nome || !dados || !destino) throw new Error('Caixa de entrada: falta nome, dados ou destino.');
  const id = novoId();
  await armazenamento.gravar(COLECAO, PREFIXO + id, {
    id, nome, tipo: tipo || dados.type || '', origem, destino, quando: Date.now(), dados,
  });
  return id;
}

/** Lê um item da caixa (ou null se não existe mais). */
export async function lerDaCaixa(id) {
  if (!id) return null;
  return (await armazenamento.ler(COLECAO, PREFIXO + id, null)) || null;
}

/** Tira o item da caixa (depois de aberto). */
export async function tirarDaCaixa(id) {
  if (id) await armazenamento.apagar(COLECAO, PREFIXO + id);
}

/** Itens esperando um app (sem os dados), do mais novo para o mais velho. Apaga os vencidos. */
export async function listarCaixa(destino = null, agora = Date.now()) {
  const lista = [];
  for (const k of await armazenamento.listar(COLECAO)) {
    if (typeof k !== 'string' || !k.startsWith(PREFIXO)) continue;
    const item = await armazenamento.ler(COLECAO, k, null);
    if (!item) continue;
    if (agora - (item.quando || 0) > VALIDADE_MS) {
      await armazenamento.apagar(COLECAO, k);
      continue;
    }
    if (destino && item.destino !== destino) continue;
    const { dados, ...resto } = item;
    lista.push({ ...resto, tamanho: dados && dados.size ? dados.size : 0 });
  }
  return lista.sort((a, b) => b.quando - a.quando);
}

/** Endereço (relativo) que abre o item no app de destino. */
export function endereco(destino, id) {
  return `${destino}.html?abrir=${encodeURIComponent(id)}`;
}

/** O id pedido no endereço da página (?abrir=…), ou null. */
export function idNoEndereco(busca = (typeof location !== 'undefined' ? location.search : '')) {
  return new URLSearchParams(busca).get('abrir');
}
