// Seção: low poly (fase 4, item 5). "Ver como fica" mostra as facetas com as cores; "Fazer low
// poly" é um passo do histórico. O lápis do histórico abre o mesmo painel.

import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import { corDoFilamento, rotuloFilamento, numFilamentos } from '../../base/projeto.js';
import * as sel from '../nucleo/selecao.js';
import { LOW_POLY } from '../padroes.js';
import { htmlLowPoly, htmlBarraLowPoly, textoDasFacetas } from '../ui/painel-low-poly.js';
import { $, estado, visualizador, paineis } from '../estado.js';
import { analisarNoWorker, renderizarPainelCorte } from './corte.js';
import { executarPesada, segundos } from './recortar.js';
import { ultimoPassoDoModelo } from './faixas.js';
import { atualizarMontagem } from './montagem.js';
import { triangulosDaTela } from './cabecas.js';
import { escolhaValida } from './pecas.js';
import { editarPasso } from './historico.js';
import { mostrarFerramenta, soltarModos, fecharAnalises } from './abas.js';

const PARADO = { R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0] };

/** O painel ainda vale? Se o modelo mudou, a prévia não serve mais. */
export function lowPolyValido() {
  const s = estado.lowpoly, m = estado.malha;
  if (!s.ativo) return false;
  if (!m && estado.ocupado) return true;
  if (!m) { fecharLowPoly({ redesenhar: false }); return false; }
  if (s.aplicando || (m.indices.length === s.nInd && ultimoPassoDoModelo() === s.ultimo)) return true;
  if (s.editando != null) { fecharLowPoly({ redesenhar: false }); return false; }
  comecar();
  return true;
}

const pecasDaMesa = () => estado.malha.objetos.map((o, i) => [i, o.nome]).filter(([i]) => !estado.malha.objetos[i].pino);

/** A peça escolhida (uma) ou todas, e o que está marcado com a varinha. */
function comecar() {
  const s = estado.lowpoly, m = estado.malha, tinha = !!s.previa, escolha = escolhaValida().filter((io) => !m.objetos[io].pino), pecas = pecasDaMesa(), mascara = estado.sel.mascara;
  const marcados = mascara && mascara.length === m.indices.length / 3 ? mascara.reduce((n, x) => n + (x ? 1 : 0), 0) : 0;
  Object.assign(s, { objeto: escolha.length === 1 ? escolha[0] : pecas.length === 1 ? pecas[0][0] : -1, selecao: marcados ? sel.compactar(mascara) : null, marcados, previa: null, aviso: '', nInd: m.indices.length, ultimo: ultimoPassoDoModelo() });
  if (tinha) atualizarMontagem();
}

const objetos = () => (estado.lowpoly.objeto < 0 ? pecasDaMesa().map(([i]) => i) : [estado.lowpoly.objeto]);

export function renderizarLowPoly(el) {
  const m = estado.malha;
  if (!m) return;
  el.innerHTML = htmlLowPoly({
    lowpoly: estado.lowpoly, pecas: pecasDaMesa(), corDe: (n) => corDoFilamento(m, n),
    filamentos: Array.from({ length: Math.min(16, Math.max(4, numFilamentos(m))) }, (_, i) => ({ n: i + 1, rotulo: rotuloFilamento(m, i + 1) })),
  });
}

export function renderizarBarraLowPoly(el) {
  el.hidden = !modoGaveta();
  if (!el.hidden) el.innerHTML = htmlBarraLowPoly(estado.lowpoly);
}

export function abrirLowPoly() {
  const s = estado.lowpoly;
  if (!estado.malha || !estado.malha.objetos.length || estado.ocupado) return false;
  if (s.ativo && s.editando == null) return true;
  soltarModos();
  fecharAnalises('lowpoly', { redesenhar: false });
  Object.assign(s, { ativo: true, aplicando: false, editando: null });
  comecar();
  renderizarPainelCorte();
  return true;
}

export function fecharLowPoly({ redesenhar = true } = {}) {
  const s = estado.lowpoly;
  if (!s.ativo) return;
  const via = !!s.previa;
  Object.assign(s, { ativo: false, previa: null, editando: null, aviso: '', selecao: null, marcados: 0, nInd: -1, ultimo: null });
  if (via) atualizarMontagem();
  if (redesenhar) renderizarPainelCorte();
}

function receita() {
  const s = estado.lowpoly, varias = s.cores === 'degrade' || s.cores === 'mosaico';
  return { estilo: s.estilo, facetas: s.facetas, cores: s.cores, filamentos: s.filamentos.slice(0, varias ? s.quantas : 1), haste: s.haste };
}

/** A peça facetada, com as cores; o resto da mesa fica em volta. Devolve se mostrou. */
export function mostrarFacetas() {
  const s = estado.lowpoly, m = estado.malha;
  if (!s.previa || !m || !estado.tela) return false;
  const fora = new Set(objetos());
  visualizador.mostrarMontagem({ solidos: [
    ...s.previa.solidos.map((x) => ({ pos: x.pos, cor: corDoFilamento(m, x.n) })),
    ...m.objetos.flatMap((o, io) => (fora.has(io) ? [] : [{ pos: triangulosDaTela(io, PARADO), cor: '#9fb3c8', fantasma: true }])),
  ] });
  return true;
}

export async function verComoFica() {
  const s = estado.lowpoly;
  if (!lowPolyValido() || estado.ocupado || s.editando != null) return null;
  const texto = 'Lapidando a peça…', r = await analisarNoWorker({ tipo: 'low-poly', lowpoly: { ...receita(), objetos: objetos(), selecao: s.selecao }, texto }, texto, 'Não deu para fazer o low poly');
  if (!s.ativo) return null;
  s.previa = r;
  atualizarMontagem();
  renderizarPainelCorte();
  if (r && modoGaveta()) paineis.fechar();
  return r;
}

/** Muda uma opção. Com a prévia na tela, ela é refeita. */
export async function mudarLowPoly(novo) {
  const s = estado.lowpoly, via = !!s.previa;
  if (!s.ativo || estado.ocupado) return;
  Object.assign(s, novo, { aviso: '' });
  const teto = s.estilo === 'aramado' ? LOW_POLY.arameMaximo : LOW_POLY.limites[1];
  s.facetas = Math.round(Math.min(teto, Math.max(LOW_POLY.limites[0], Number(s.facetas) || LOW_POLY.facetas)));
  s.haste = Math.round(Math.min(LOW_POLY.hastes[1], Math.max(LOW_POLY.hastes[0], Number(s.haste) || LOW_POLY.haste)) * 10) / 10;
  s.quantas = Math.min(4, Math.max(2, Number(s.quantas) || 3));
  const usados = s.filamentos.slice(0, s.quantas);
  if ((s.cores === 'degrade' || s.cores === 'mosaico') && s.estilo !== 'aramado' && new Set(usados).size < usados.length) s.aviso = 'Tem filamento repetido: escolha um diferente em cada cor.';
  s.previa = null;
  if (via && !s.aviso) await verComoFica();
  if (!s.previa) { if (via) atualizarMontagem(); renderizarPainelCorte(); }
}

/** "Fazer low poly": um passo do histórico (ou o passo editado, refeito). */
export async function fazerOLowPoly() {
  const s = estado.lowpoly, m = estado.malha;
  if (!lowPolyValido() || estado.ocupado || s.aplicando) return null;
  if (modoGaveta()) paineis.fechar();
  s.aplicando = true;
  if (s.editando != null) {
    const ok = await editarPasso(s.editando, receita()).finally(() => { s.aplicando = false; });
    if (ok) fecharLowPoly();
    return ok;
  }
  const lista = objetos(), nome = lista.length === 1 ? m.objetos[lista[0]].nome : `${lista.length} peças`, { estilo } = s;
  const r = await executarPesada('low-poly', { ...receita(), objetos: lista, nome, selecao: s.selecao }, 'Lapidando a peça…').finally(() => { s.aplicando = false; });
  if (!r) return null;
  if (r.erro) {
    avisar(r.erro, 'erro', 0);
    s.aviso = r.erro;
    atualizarMontagem();
    renderizarPainelCorte();
    return r;
  }
  fecharLowPoly();
  avisar(`Low poly em ${segundos(r.segundos)} s: ${textoDasFacetas(r.info, estilo)}. Ctrl+Z desfaz.`, 'ok', 9000);
  for (const a of r.info.avisos || []) avisar(a, 'info', 9000);
  return r;
}

/** O lápis do histórico: o painel com as escolhas daquele passo. */
export function editarNoLowPoly(i) {
  const passo = estado.historico.passos[i], s = estado.lowpoly;
  if (!passo || passo.tipo !== 'low-poly' || !estado.malha || estado.ocupado) return false;
  if (s.ativo) fecharLowPoly({ redesenhar: false });
  if (!abrirLowPoly()) return false;
  const p = passo.params, filamentos = [...(p.filamentos || [])];
  for (let n = 1; filamentos.length < 4; n++) if (!filamentos.includes(n)) filamentos.push(n);
  Object.assign(s, { editando: i, objeto: p.objetos && p.objetos.length === 1 ? p.objetos[0] : -1, estilo: p.estilo, facetas: p.facetas, cores: p.cores, haste: p.haste || LOW_POLY.haste, quantas: Math.max(2, (p.filamentos || []).length), filamentos, marcados: 0 });
  mostrarFerramenta('lowpoly');
  renderizarPainelCorte();
  return true;
}

export function ligarLowPoly() {
  const clicar = (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.lowpolyAbrir !== undefined) { abrirLowPoly(); return; }
    if (!estado.lowpoly.ativo) return;
    if (d.lowpolyVer !== undefined) verComoFica();
    else if (d.lowpolyFazer !== undefined) fazerOLowPoly();
    else if (d.lowpolyEscolha !== undefined) mudarLowPoly({ [d.lowpolyEscolha]: ['facetas', 'quantas'].includes(d.lowpolyEscolha) ? Number(d.valor) : d.valor });
    else if (d.lowpolyOpcoes !== undefined) paineis.abrir();
    else if (d.lowpolySair !== undefined) fecharLowPoly();
  };
  $('conteudo-corte').addEventListener('click', clicar);
  $('barra-corte').addEventListener('click', clicar);
  $('conteudo-corte').addEventListener('change', (e) => {
    const t = e.target, d = t.dataset;
    if (d.lowpolyFacetas !== undefined) mudarLowPoly({ facetas: Number(t.value) });
    else if (d.lowpolyHaste !== undefined) mudarLowPoly({ haste: Number(t.value) });
    else if (d.lowpolyPeca !== undefined) mudarLowPoly({ objeto: Number(t.value) });
    else if (d.lowpolyFilamento !== undefined) mudarLowPoly({ filamentos: estado.lowpoly.filamentos.map((n, i) => (i === Number(d.lowpolyFilamento) ? Number(t.value) : n)) });
  });
}
