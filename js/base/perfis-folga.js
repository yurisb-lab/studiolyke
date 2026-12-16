// Perfis de folga (etapa 2.2a): a folga por lado (mm) que encaixa bem com cada filamento
// na impressora do Yuri. Começa com Multifila (padrão) e Voolt3D, os dois em 0,15 mm
// até a placa de teste (2.2b) dizer o valor certo.
//
// Dados: { perfis: [{ id, nome, folga, testado }], padrao: id, porFilamento: { "1": id, … } }
//   testado      data (ms) em que a placa de teste gravou a folga, ou null
//   porFilamento qual perfil está em cada filamento do AMS (1 a 4…); vale para todos os
//                projetos (é o que está carregado na impressora)
// Comum a todos os apps (o corte da Oficina agora; o quebra-cabeça dos Mapas depois).
// Guardado pela camada de armazenamento (coleção "perfis", chave "folga").
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import * as armazenamento from './armazenamento.js';

export const FOLGA_INICIAL = 0.15; // mm por lado
export const FOLGA_MIN = 0.05;
export const FOLGA_MAX = 0.5;
export const MAX_PERFIS = 20;
export const MAX_NOME = 40;

const CHAVE = 'folga';

/** Os perfis de quem nunca mexeu. */
export function perfisIniciais() {
  return {
    perfis: [
      { id: 'multifila', nome: 'Multifila', folga: FOLGA_INICIAL, testado: null },
      { id: 'voolt3d', nome: 'Voolt3D', folga: FOLGA_INICIAL, testado: null },
    ],
    padrao: 'multifila',
    porFilamento: {},
  };
}

/** Folga arredondada a 0,005 mm, dentro dos limites (ou null se não for número). */
export function limparFolga(v) {
  const n = Number(String(v).replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  return Math.round(Math.min(FOLGA_MAX, Math.max(FOLGA_MIN, n)) * 200) / 200;
}

function limparNome(nome) {
  return String(nome ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NOME);
}

/** Confere e arruma os dados lidos (o que vier estragado volta ao inicial). */
export function normalizarPerfis(d) {
  if (!d || !Array.isArray(d.perfis)) return perfisIniciais();
  const ids = new Set();
  const perfis = [];
  for (const p of d.perfis) {
    if (!p || typeof p.id !== 'string' || !p.id || ids.has(p.id)) continue;
    const folga = limparFolga(p.folga);
    const nome = limparNome(p.nome);
    if (folga == null || !nome) continue;
    ids.add(p.id);
    perfis.push({ id: p.id, nome, folga, testado: Number.isFinite(p.testado) ? p.testado : null });
    if (perfis.length >= MAX_PERFIS) break;
  }
  if (!perfis.length) return perfisIniciais();
  const padrao = ids.has(d.padrao) ? d.padrao : perfis[0].id;
  const porFilamento = {};
  for (const [k, id] of Object.entries(d.porFilamento || {})) {
    const n = Number(k);
    if (Number.isInteger(n) && n >= 1 && n <= 32 && ids.has(id)) porFilamento[n] = id;
  }
  return { perfis, padrao, porFilamento };
}

export const perfilPorId = (d, id) => d.perfis.find((p) => p.id === id) || null;
export const perfilPadrao = (d) => perfilPorId(d, d.padrao) || d.perfis[0];

/**
 * Perfil de um filamento (número n do projeto). Pela ordem: o que foi ligado a esse
 * filamento; um perfil cujo nome aparece na marca ou no perfil do filamento no 3MF
 * (ex.: "Voolt3D PLA @BBL A1"); o padrão. info = { marca, perfil } do 3MF (opcional).
 */
export function perfilDoFilamento(d, n, info = null) {
  const ligado = perfilPorId(d, d.porFilamento[n]);
  if (ligado) return { perfil: ligado, por: 'filamento' };
  if (info) {
    const texto = `${info.marca || ''} ${info.perfil || ''}`.toLowerCase().replace(/\s+/g, '');
    const achado = texto && d.perfis.find((p) => texto.includes(p.nome.toLowerCase().replace(/\s+/g, '')));
    if (achado) return { perfil: achado, por: 'nome' };
  }
  return { perfil: perfilPadrao(d), por: 'padrao' };
}

/**
 * Perfil para cortar peças com estes filamentos: se todos dão o mesmo perfil, ele;
 * senão, o padrão (misturado = true). filamentos = [{ n, info }].
 */
export function perfilDosFilamentos(d, filamentos) {
  const achados = filamentos.map(({ n, info }) => perfilDoFilamento(d, n, info).perfil);
  const unicos = [...new Set(achados.map((p) => p.id))];
  if (unicos.length === 1) return { perfil: achados[0], misturado: false };
  return { perfil: perfilPadrao(d), misturado: unicos.length > 1 };
}

// --- mudanças (cada uma devolve dados novos) -----------------------------------

function novoId(d, nome) {
  const base = limparNome(nome).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'perfil';
  let id = base, k = 2;
  while (perfilPorId(d, id)) id = `${base}-${k++}`;
  return id;
}

export function criarPerfil(d, nome = 'Novo filamento', folga = FOLGA_INICIAL) {
  if (d.perfis.length >= MAX_PERFIS) throw new Error(`No máximo ${MAX_PERFIS} perfis.`);
  let n = limparNome(nome) || 'Novo filamento';
  const nomes = new Set(d.perfis.map((p) => p.nome.toLowerCase()));
  if (nomes.has(n.toLowerCase())) { let k = 2; while (nomes.has(`${n} ${k}`.toLowerCase())) k++; n = `${n} ${k}`; }
  const p = { id: novoId(d, n), nome: n, folga: limparFolga(folga) ?? FOLGA_INICIAL, testado: null };
  return { ...d, perfis: [...d.perfis, p] };
}

export function renomearPerfil(d, id, nome) {
  const n = limparNome(nome);
  if (!n) throw new Error('Dê um nome ao perfil.');
  if (d.perfis.some((p) => p.id !== id && p.nome.toLowerCase() === n.toLowerCase())) throw new Error(`Já existe um perfil "${n}".`);
  return { ...d, perfis: d.perfis.map((p) => (p.id === id ? { ...p, nome: n } : p)) };
}

/** Muda a folga (testado = data da placa de teste, quando veio dela). */
export function mudarFolga(d, id, folga, testado = null) {
  const f = limparFolga(folga);
  if (f == null) throw new Error('Folga inválida: use um número em mm, como 0,15.');
  return { ...d, perfis: d.perfis.map((p) => (p.id === id ? { ...p, folga: f, testado: testado ?? p.testado } : p)) };
}

export function apagarPerfil(d, id) {
  if (d.perfis.length <= 1) throw new Error('Precisa ficar pelo menos um perfil.');
  const perfis = d.perfis.filter((p) => p.id !== id);
  const porFilamento = Object.fromEntries(Object.entries(d.porFilamento).filter(([, x]) => x !== id));
  return { perfis, padrao: d.padrao === id ? perfis[0].id : d.padrao, porFilamento };
}

export function definirPadrao(d, id) {
  if (!perfilPorId(d, id)) return d;
  return { ...d, padrao: id };
}

/** Liga o filamento n a um perfil (id null = volta a seguir o padrão/nome). */
export function ligarFilamento(d, n, id) {
  const porFilamento = { ...d.porFilamento };
  if (id && perfilPorId(d, id)) porFilamento[n] = id; else delete porFilamento[n];
  return { ...d, porFilamento };
}

// --- guardar -------------------------------------------------------------------

export async function lerPerfis() {
  try {
    return normalizarPerfis(await armazenamento.ler('perfis', CHAVE, null));
  } catch {
    return perfisIniciais();
  }
}

export async function gravarPerfis(d) {
  const limpo = normalizarPerfis(d);
  await armazenamento.gravar('perfis', CHAVE, limpo);
  return limpo;
}

/** "Multifila · 0,15 mm" */
export function nomeDoPerfil(p) {
  return `${p.nome} · ${p.folga.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 3 })} mm`;
}
