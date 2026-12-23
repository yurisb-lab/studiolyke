// Guardados do Balcão e dos Mapas: receitas com nome, na coleção 'projetos'.
// Dois pedidos podem ter o mesmo nome (duas clientes "Ana"): cada um tem a própria chave,
// e quem decide entre atualizar e guardar outro é o Yuri.

import * as armazenamento from './armazenamento.js';

/** Os guardados que são do mesmo pedido (mesmo nome e tipo), do mais novo para o mais antigo. */
export function iguais(guardados, identidade, identidadeDe) {
  return guardados.filter((g) => identidadeDe(g) === identidade).sort((a, b) => (b.alterado || 0) - (a.alterado || 0));
}

/** Uma chave que ninguém usa: a própria base, ou a base com um número no fim. */
export function chaveLivre(base, usadas) {
  const ocupadas = new Set(usadas);
  if (!ocupadas.has(base)) return base;
  for (let n = 2; ; n++) if (!ocupadas.has(`${base}\n${n}`)) return `${base}\n${n}`;
}

/** Um número que os iguais ainda não usam ("Ana", "Ana (2)", "Ana (3)"); 1 = sem número. */
export function numeroLivre(doMesmoNome) {
  const usados = new Set(doMesmoNome.map((g) => g.copia || 1));
  let n = 1;
  while (usados.has(n)) n++;
  return n;
}

/** "Ana" ou "Ana (2)". */
export const comNumero = (nome, g) => (g && g.copia > 1 ? `${nome} (${g.copia})` : nome);

/**
 * Tira um guardado e devolve a função que põe tudo de volta, igual (o Desfazer).
 * chaves: a do guardado e as dos dados que andam junto com ele.
 */
export async function tirarGuardado(chaves) {
  const copia = [];
  for (const chave of chaves) {
    const valor = await armazenamento.ler('projetos', chave, null);
    if (valor != null) copia.push([chave, valor]);
  }
  for (const [chave] of copia) await armazenamento.apagar('projetos', chave);
  return async () => {
    for (const [chave, valor] of copia) await armazenamento.gravar('projetos', chave, valor);
  };
}
