// Medidas com nome (C8a): "largura = 80", "fundo = largura / 2". As formas da aba Criar guardam a
// conta de cada medida ao lado do número; quando um nome muda, elas são refeitas.
//
//   nomes    [{ nome, valor }]   valor: um número, ou uma conta que usa outros nomes (texto)
//   contas   { largura: 'largura - 4', 'caixa.altura': 'altura' }   o que cada medida da forma usa
//            ("caixa.…" são as medidas da caixa que uma tampa guarda)
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { calcular, chaveDoNome } from './contas.js';
import { acertarMedidas, formaDe } from './formas3d/tabela.js';

export const MAX_NOMES_DE_MEDIDA = 24;
export const MAX_LETRAS_DO_NOME = 24;
export const limparNome = (nome) => String(nome ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_LETRAS_DO_NOME);

/** Por que este nome não serve, ou '' quando serve. outros: os nomes que já existem. */
export function porQueNaoNome(nome, outros = []) {
  const k = chaveDoNome(nome);
  if (!k) return 'Escreva um nome, como largura.';
  if (/^\d/.test(k)) return 'O nome começa com uma letra.';
  if (k === 'x' || k === 'mm') return `"${nome}" já quer dizer outra coisa nas contas. Use outro nome.`;
  if (outros.some((n) => chaveDoNome(n) === k)) return `Já existe uma medida com o nome "${limparNome(nome)}".`;
  return '';
}

/** Os valores prontos: { valores: Map chave → número, erros: Map chave → texto }. */
export function valoresDosNomes(nomes = []) {
  const valores = new Map(), erros = new Map();
  let faltam = nomes.filter((n) => n && chaveDoNome(n.nome));
  for (let volta = 0; faltam.length && volta <= nomes.length; volta++) {
    const resta = [];
    for (const n of faltam) {
      const v = calcular(n.valor, valores);
      // um nome que ainda não saiu pode ter outro dentro dele ("largura" em "largura de cima")
      const espera = typeof n.valor === 'string' && faltam.some((o) => usaNome(n.valor, o.nome, nomes));
      if (Number.isFinite(v) && !espera) valores.set(chaveDoNome(n.nome), v); else resta.push(n);
    }
    if (resta.length === faltam.length) break;
    faltam = resta;
  }
  for (const n of faltam) erros.set(chaveDoNome(n.nome), `Não consegui fazer a conta "${n.valor}".`);
  return { valores, erros };
}

/** A conta usa este nome? (o nome mais comprido vence: "largura de cima" não usa "largura") */
export function usaNome(conta, nome, nomes) {
  if (typeof conta !== 'string') return false;
  let s = chaveDoNome(conta.replace(/[^\p{L}\p{N}\s_]/gu, ' '));
  const alvo = chaveDoNome(nome);
  for (const k of nomes.map((n) => chaveDoNome(n.nome)).filter(Boolean).sort((a, b) => b.length - a.length)) {
    if (k === alvo) return s.includes(alvo);
    s = s.split(k).join('#');
  }
  return false;
}
/** O texto é uma conta com nome, e não só números? */
export const temNome = (texto, valores) => typeof texto === 'string' && !Number.isFinite(calcular(texto)) && Number.isFinite(calcular(texto, valores));

const pegar = (m, k) => (k.startsWith('caixa.') ? m.caixa && m.caixa.medidas[k.slice(6)] : m[k]);

/** Troca na medida o que as contas dizem: { medidas, limitadas: [nomes que passaram do limite] }. */
export function aplicarContas(forma, medidas, contas, valores) {
  const m = { ...medidas };
  if (m.caixa) m.caixa = { ...m.caixa, medidas: { ...m.caixa.medidas } };
  const pedido = [];
  for (const [k, conta] of Object.entries(contas || {})) {
    const v = calcular(conta, valores);
    if (!Number.isFinite(v)) continue; // (o nome não existe mais: fica o número que estava)
    if (k.startsWith('caixa.')) { if (m.caixa) m.caixa.medidas[k.slice(6)] = v; } else m[k] = v;
    pedido.push([k, v]);
  }
  // o desenho cresce por igual quando só um lado tem conta
  if (forma === 'desenho' && contas && !!contas.largura !== !!contas.fundo) {
    if (contas.largura) m.fundo = (medidas.fundo * m.largura) / medidas.largura; else m.largura = (medidas.largura * m.fundo) / medidas.fundo;
  }
  const r = acertarMedidas(forma, m), f = formaDe(forma);
  const limitadas = pedido.filter(([k, v]) => { const ficou = pegar(r, k); return Number.isFinite(ficou) && Math.abs(ficou - v) > 0.01; }).map(([k]) => (f.medidas.find((d) => d.id === k) || { nome: k.replace('caixa.', '') }).nome);
  return { medidas: r, limitadas };
}

/** Só as contas que ainda dizem o número que está na medida (as outras caíram: foi mudada à mão). */
export function contasQueValem(forma, medidas, contas, valores) {
  const r = {};
  for (const [k, conta] of Object.entries(contas || {})) {
    if (!Number.isFinite(calcular(conta, valores))) continue;
    const a = pegar(aplicarContas(forma, medidas, { [k]: conta }, valores).medidas, k), b = pegar(medidas, k);
    if (Math.abs(a - b) < 1e-3) r[k] = conta;
  }
  return Object.keys(r).length ? r : null;
}
