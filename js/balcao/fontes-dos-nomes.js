// A fonte de cada nome (Balcão, etapa 4.6b): no lote de chaveiros, na lista da tag e do
// lápis e na árvore de palavras, cada nome pode ter a própria fonte; quem não tem segue a
// geral. Sem tela, para os testes rodarem no Node (as linhas da tela estão em campos.js).
//
// As fontes ficam guardadas pelo nome ("ana"), e não pela posição na lista: pôr ou tirar um
// nome no meio não troca a fonte dos outros. O segundo "Ana" da lista é "ana#2".
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { FONTES } from '../base/fontes.js';

const IDS = new Set(FONTES.map((f) => f.id));

/** Uma chave por nome, na ordem da lista: ['ana', 'joão', 'ana#2']. */
export function chavesDosNomes(nomes) {
  const vezes = new Map();
  return nomes.map((nome) => {
    const n = String(nome).split(';')[0].trim().toLowerCase();
    const v = (vezes.get(n) || 0) + 1;
    vezes.set(n, v);
    return v > 1 ? `${n}#${v}` : n;
  });
}

/** Só o que é fonte do catálogo ({ chave: id }), com até "max" chaves. */
export function limparFontes(fontes, { max = 80, formato = null } = {}) {
  if (!fontes || typeof fontes !== 'object') return {};
  return Object.fromEntries(Object.entries(fontes).filter(([k, id]) => IDS.has(id) && (!formato || formato.test(k))).slice(0, max));
}

/**
 * A lista mudou de "antes" para "depois" (chaves): cada nome continua com a fonte dele. Um
 * nome corrigido no lugar ("Joao" → "João") leva a fonte; o que saiu da lista perde.
 */
export function acompanharFontes(antes, depois, fontes) {
  const tinha = new Set(antes), tem = new Set(depois), r = {};
  depois.forEach((k, i) => {
    const velha = !tinha.has(k) && antes.length === depois.length && !tem.has(antes[i]) ? antes[i] : k;
    if (fontes[velha]) r[k] = fontes[velha];
  });
  return r;
}

/**
 * Uma fonte para cada nome, sem repetir enquanto o grupo tiver outra. grupo: o estilo
 * ('cursiva', 'redonda'…) ou 'todas'. vez: outro número, outra distribuição.
 */
export function variarFontes(chaves, grupo = 'todas', vez = 0) {
  const porEstilo = new Map();
  for (const f of FONTES) if (grupo === 'todas' || f.estilo === grupo) porEstilo.set(f.estilo, [...(porEstilo.get(f.estilo) || []), f.id]);
  // um estilo de cada vez: cursiva, redonda, alta, com tema, cursiva…
  const grupos = [...porEstilo.values()], ids = [];
  for (let i = 0; i < Math.max(...grupos.map((g) => g.length)); i++) for (const g of grupos) if (g[i]) ids.push(g[i]);
  const n = ids.length;
  const mdc = (a, b) => (b ? mdc(b, a % b) : a);
  const passos = Array.from({ length: n - 1 }, (_, i) => i + 1).filter((p) => mdc(p, n) === 1); // passam por todas antes de repetir
  const passo = passos[vez % passos.length] || 1;
  return Object.fromEntries(chaves.map((k, i) => [k, ids[(vez + i * passo) % n]]));
}
