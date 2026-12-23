// Receitas de divisão (etapa 2.6c): o padrão com nome que o "Dividir automático" segue.
// As regras são pelo TIPO da mancha (casquinha ou parte maciça), não pela cor exata, para
// a mesma receita servir em qualquer arquivo; dá para fixar uma regra por filamento.
// As receitas do Yuri ficam na camada de armazenamento (coleção "perfis", chave
// "receitas-divisao", junto dos perfis de folga; vão para o Google Drive quando ele
// entrar) e a usada vai junto no projeto.

import * as armazenamento from '../../base/armazenamento.js';

export const ACOES = ['incrustar', 'separar', 'recortar', 'pintada'];
export const CONECTORES = ['biscoito', 'pino', 'ima', 'nenhum'];
export const NOMES_ACAO = {
  incrustar: 'Incrustar',
  separar: 'Separar com conector',
  recortar: 'Recortar pela cor (só cola)',
  pintada: 'Deixar pintada',
};
export const NOMES_CONECTOR = { biscoito: 'Biscoito', pino: 'Pino', ima: 'Ímã', nenhum: 'Nenhum' };
export const PROFUNDIDADE_MIN = 0.4;
export const PROFUNDIDADE_MAX = 3;
export const MAX_RECEITAS = 30;
export const MAX_NOME = 40;

/** Receita com todos os campos (os que faltam ficam no padrão). */
export function normalizarReceita(r = {}) {
  const num = (v, padrao, lo, hi) => {
    const n = Number(v);
    return v != null && v !== '' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : padrao;
  };
  const escolha = (v, lista, padrao) => (lista.includes(v) ? v : padrao);
  const porFilamento = {};
  if (r.porFilamento && typeof r.porFilamento === 'object') {
    for (const [k, v] of Object.entries(r.porFilamento)) {
      const n = Number(k);
      if (Number.isInteger(n) && n >= 1 && n <= 32 && ACOES.includes(v)) porFilamento[n] = v;
    }
  }
  return {
    nome: String(r.nome || 'Sem nome').trim().slice(0, MAX_NOME) || 'Sem nome',
    pronta: !!r.pronta,
    cores: r.cores !== false,
    profundidade: Math.round(num(r.profundidade, 1, PROFUNDIDADE_MIN, PROFUNDIDADE_MAX) * 100) / 100,
    macicas: escolha(r.macicas, ACOES, 'separar'),
    conectorMacicas: escolha(r.conectorMacicas, CONECTORES, 'pino'),
    porFilamento,
    corpo: r.corpo === true, // dividir o boneco em cabeça, tronco, braços e pernas (7.1b)
    caber: r.caber !== false,
    prioridade: r.prioridade === 'emendas' ? 'emendas' : 'partes',
    deitadas: !!r.deitadas,
    esconder: r.esconder !== false,
    conectorTamanho: escolha(r.conectorTamanho, CONECTORES, 'biscoito'),
    numeros: r.numeros !== false,
    arrumar: r.arrumar !== false,
  };
}

/** As receitas que já vêm no app. */
export const RECEITAS_PRONTAS = Object.freeze([
  normalizarReceita({ nome: 'Boneco padrão', pronta: true, corpo: true }),
  normalizarReceita({ nome: 'Só cores', pronta: true, caber: false, arrumar: false }),
  normalizarReceita({ nome: 'Só caber na A1', pronta: true, cores: false }),
]);

/**
 * A ação que a receita manda para uma região da análise (nucleo/automatico.js).
 * "separar" só vale se o corte reto solta bem a parte; "recortar" só numa parte maciça.
 */
export function acaoDaRegiao(regiao, receita) {
  const r = normalizarReceita(receita);
  if (!r.cores) return 'pintada';
  let acao = r.porFilamento[regiao.cor] || (regiao.tipo === 'macica' ? r.macicas : 'incrustar');
  if (acao === 'separar' && !(regiao.separar && regiao.separar.bom)) acao = regiao.tipo === 'macica' ? 'recortar' : 'incrustar';
  if (acao === 'recortar' && regiao.tipo !== 'macica') acao = 'incrustar';
  return acao;
}

/** Ações possíveis para uma região (a lista do seletor na prévia). */
export function acoesPossiveis(regiao) {
  return ACOES.filter((a) => (a === 'separar' ? !!(regiao.separar && regiao.separar.bom) : a === 'recortar' ? regiao.tipo === 'macica' : true));
}

// --- guardadas -------------------------------------------------------------------

/** { lista: [receitas do Yuri], escolhida: nome } */
export async function lerReceitas() {
  const d = await armazenamento.ler('perfis', 'receitas-divisao', null);
  const lista = Array.isArray(d && d.lista) ? d.lista.map((r) => normalizarReceita({ ...r, pronta: false })) : [];
  return { lista: lista.slice(0, MAX_RECEITAS), escolhida: d && typeof d.escolhida === 'string' ? d.escolhida : RECEITAS_PRONTAS[0].nome };
}

export async function gravarReceitas(d) {
  const lista = (d.lista || []).map((r) => normalizarReceita({ ...r, pronta: false })).slice(0, MAX_RECEITAS);
  await armazenamento.gravar('perfis', 'receitas-divisao', { lista, escolhida: String(d.escolhida || '') });
  return { lista, escolhida: d.escolhida };
}

/** Todas: as prontas e as do Yuri (as do Yuri com o mesmo nome de uma pronta ficam no lugar dela). */
export function todasAsReceitas(d) {
  const minhas = (d && d.lista) || [];
  const nomes = new Set(minhas.map((r) => r.nome.toLowerCase()));
  return [...RECEITAS_PRONTAS.filter((r) => !nomes.has(r.nome.toLowerCase())), ...minhas];
}

/** Guarda (ou troca) uma receita com nome. Devolve os dados novos. */
export function guardarReceita(d, receita) {
  const r = normalizarReceita({ ...receita, pronta: false });
  const lista = (d.lista || []).filter((x) => x.nome.toLowerCase() !== r.nome.toLowerCase());
  if (lista.length >= MAX_RECEITAS) throw new Error(`No máximo ${MAX_RECEITAS} receitas: apague uma antes.`);
  return { lista: [...lista, r], escolhida: r.nome };
}

export function apagarReceita(d, nome) {
  const lista = (d.lista || []).filter((x) => x.nome.toLowerCase() !== String(nome).toLowerCase());
  return { lista, escolhida: d.escolhida && d.escolhida.toLowerCase() === String(nome).toLowerCase() ? RECEITAS_PRONTAS[0].nome : d.escolhida };
}
