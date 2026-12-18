// Seção: dividir por cor em faixas (bloco 2.8). A análise (no worker) acha as bordas
// retas entre cores da peça; o painel mostra cada uma com os planos desenhados na peça;
// "Endireitar a pintura" (2.8a) pinta cada cor até a linha reta; "Fatiar nas faixas"
// (2.8b) corta a peça nessas linhas, cada faixa na cor dela e com encaixe.

import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import { corDoFilamento, rotuloFilamento } from '../../base/projeto.js';
import * as corte from '../nucleo/corte.js';
import { planoDaBorda, bordasParaReceita } from '../nucleo/faixas.js';
import { htmlFaixas, bordasParaCortar } from '../ui/painel-faixas.js';
import { $, estado, visualizador, paineis } from '../estado.js';
import { analisarNoWorker, renderizarPainelCorte, sairDoCorte } from './corte.js';
import { executarPesada, segundos } from './recortar.js';
import { fecharAutomatico } from './automatico.js';

/** O último passo de modelo do histórico (as seleções não contam). */
function ultimoPassoDoModelo() {
  const h = estado.historico;
  if (!h) return null;
  for (let i = h.posicao - 1; i >= 0; i--) if (h.passos[i].tipo !== 'selecao') return h.passos[i];
  return null;
}

/** A análise na tela ainda vale? (o modelo não mudou desde ela) */
export function faixasValidas() {
  const f = estado.faixas;
  if (!f.ativo) return false;
  if (f.aplicando) return true;
  const m = estado.malha;
  if (!m || m.indices.length / 3 !== f.nTri || ultimoPassoDoModelo() !== f.ultimo) {
    fecharFaixas({ redesenhar: false });
    return false;
  }
  return true;
}

export function renderizarFaixas(el) {
  const m = estado.malha;
  el.innerHTML = htmlFaixas({
    faixas: estado.faixas,
    corDe: (k) => corDoFilamento(m, k),
    nomeDe: (k) => `Filamento ${rotuloFilamento(m, k)}`,
    fatiar: FATIAR_PRONTO,
  });
}

/** O fatiar (2.8b) entra quando o corte nas faixas existir. */
const FATIAR_PRONTO = false;

/** A peça para analisar: a pedida, a tocada por último, a do corte ou a maior pintada. */
function pecaParaAnalisar(pedida) {
  const m = estado.malha;
  if (pedida != null && m.objetos[pedida]) return pedida;
  const c = estado.corte;
  if (c.objeto != null && m.objetos[c.objeto]) return c.objeto;
  if (estado.pecas.escolhidas.length === 1) return estado.pecas.escolhidas[0];
  let melhor = 0;
  m.objetos.forEach((o, i) => { if (o.numTriangulos > m.objetos[melhor].numTriangulos) melhor = i; });
  return melhor;
}

/**
 * "≡ Dividir por cor (faixas)": analisa a peça (no worker) e mostra as bordas retas.
 * Devolve a análise ou null.
 */
export async function abrirFaixas(objeto = null, { manter = false } = {}) {
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  if (!m.pinturaCor) {
    avisar(m.corSuave
      ? 'Modelo colorido (cor suave): pinte as cores antes ("Pintar seleção"), para o app saber quais são as faixas.'
      : 'Essa peça não tem pintura: as faixas vêm da pintura do Bambu (cores pintadas na peça).', 'aviso', 7000);
    return null;
  }
  const io = pecaParaAnalisar(objeto);
  const f = estado.faixas;
  const antes = manter && f.analise ? { marcadas: f.marcadas, alinhar: f.alinhar, conector: f.conector, numeros: f.numeros } : null;
  if (estado.corte.ativo) sairDoCorte();
  if (estado.auto.ativo) fecharAutomatico({ redesenhar: false });
  const t0 = performance.now();
  const r = await analisarNoWorker({ tipo: 'faixas', objeto: io }, `Procurando as faixas de "${m.objetos[io].nome}"…`, 'Não consegui achar as faixas');
  if (!r) return null;
  Object.assign(f, {
    ativo: true, analise: r, objeto: io, deslocar: {}, ver: null,
    nTri: estado.malha.indices.length / 3, ultimo: ultimoPassoDoModelo(),
    marcadas: new Set(r.bordas.filter((b) => b.sugerida).map((b) => b.id)),
    alinhar: antes ? antes.alinhar : true,
  });
  if (antes) Object.assign(f, { conector: antes.conector, numeros: antes.numeros });
  mostrarSecao();
  mostrarPreviaFaixas();
  renderizarPainelCorte();
  const s = segundos((performance.now() - t0) / 1000);
  if (!r.bordas.length) avisar(`Analisado em ${s} s: nenhuma borda reta entre cores em "${r.nome}".`, 'info', 7000);
  else if (!manter) avisar(`Analisado em ${s} s: ${r.bordas.length} borda${r.bordas.length === 1 ? '' : 's'} reta${r.bordas.length === 1 ? '' : 's'} entre cores (${f.marcadas.size} marcada${f.marcadas.size === 1 ? '' : 's'}). Confira os planos na peça.`, 'ok', 8000);
  return r;
}

/** Mostra a seção do corte (onde mora o painel), abrindo a gaveta no tablet/celular. */
function mostrarSecao() {
  if (modoGaveta() && !$('painel-ferramentas').classList.contains('aberto')) paineis.abrir('painel-ferramentas');
  const sec = $('sec-corte');
  if (sec) sec.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

export function fecharFaixas({ redesenhar = true } = {}) {
  const f = estado.faixas;
  if (!f.ativo) return;
  Object.assign(f, { ativo: false, analise: null, marcadas: new Set(), deslocar: {}, ver: null, ultimo: null });
  if (!estado.corte.ativo) visualizador.limparCorte();
  if (redesenhar) renderizarPainelCorte();
}

/** Os planos das bordas marcadas, desenhados na peça (cada um do tamanho da volta dela). */
export function mostrarPreviaFaixas() {
  const f = estado.faixas, m = estado.malha;
  if (!f.ativo || !m) return;
  const planos = [];
  for (const b of f.analise.bordas) {
    if (!f.marcadas.has(b.id)) continue;
    const pl = planoDaBorda(b, f.alinhar);
    const dz = Number(f.deslocar[b.id]) || 0;
    const mover = (q) => q.map((x, e) => x + pl.normal[e] * dz);
    planos.push({ origem: mover(pl.origem), normal: pl.normal, centro: mover(pl.origem), lado: Math.max(10, pl.raio * 2.4) });
  }
  const cx = corte.caixaDeObjetos(m, [f.objeto]);
  if (!planos.length || !cx) visualizador.limparCorte();
  else visualizador.mostrarCorte({ planos, centro: cx.centro, tamanho: Math.hypot(...cx.tamanho), alca: false });
}

/** Marca ou desmarca uma borda. */
export function marcarFaixa(id, sim) {
  const f = estado.faixas;
  if (!f.ativo) return;
  if (sim) f.marcadas.add(id); else f.marcadas.delete(id);
  mostrarPreviaFaixas();
  renderizarPainelCorte();
}

/** Sobe ou desce uma borda (mm ao longo da normal dela). */
export function moverFaixa(id, mm) {
  const f = estado.faixas;
  if (!f.ativo) return;
  const novo = Math.round(((Number(f.deslocar[id]) || 0) + mm) * 100) / 100;
  if (Math.abs(novo) < 1e-9) delete f.deslocar[id]; else f.deslocar[id] = Math.max(-20, Math.min(20, novo));
  f.marcadas.add(id);
  mostrarPreviaFaixas();
  renderizarPainelCorte();
}

export function mudarOpcaoFaixas(novas) {
  const f = estado.faixas;
  if (!f.ativo) return;
  Object.assign(f, novas);
  mostrarPreviaFaixas();
  renderizarPainelCorte();
}

/** As bordas marcadas, no formato da receita. */
export function bordasMarcadas() {
  const f = estado.faixas;
  return bordasParaReceita(f.analise, { marcadas: f.marcadas, alinhar: f.alinhar, deslocar: f.deslocar });
}

/** "Endireitar a pintura": um passo do histórico; depois analisa de novo (as bordas retas). */
export async function endireitarFaixas() {
  const f = estado.faixas;
  if (!f.ativo || !estado.malha || estado.ocupado || f.aplicando) return null;
  const bordas = bordasMarcadas();
  if (!bordas.length) {
    avisar('Marque pelo menos uma borda para endireitar.', 'aviso');
    return null;
  }
  const io = f.objeto;
  const nome = estado.malha.objetos[io].nome;
  if (modoGaveta()) paineis.fechar();
  visualizador.limparCorte();
  f.aplicando = true;
  let res;
  try {
    res = await executarPesada('endireitar', { objeto: io, bordas, nome }, `Endireitando ${bordas.length === 1 ? 'a borda' : `${bordas.length} bordas`} da cor…`);
  } finally {
    f.aplicando = false;
  }
  if (!res) return null;
  if (res.erro) {
    avisar(`Não deu para endireitar: ${res.erro}`, 'erro', 0);
    mostrarPreviaFaixas();
    return res;
  }
  for (const av of res.info.avisos || []) avisar(av, 'aviso', 8000);
  if (res.info.triangulos) avisar(`Pintura endireitada em ${segundos(res.segundos)} s: ${bordas.length} borda${bordas.length === 1 ? '' : 's'} agora ${bordas.length === 1 ? 'segue' : 'seguem'} a linha reta. Ctrl+Z desfaz.`, 'ok', 8000);
  // a análise de novo, com as mesmas escolhas
  await abrirFaixas(io, { manter: true });
  return res;
}

/** Peças pintadas para o menu (segurar ou botão direito sobre uma delas). */
export function temFaixasParaAbrir() {
  return !!(estado.malha && estado.malha.pinturaCor);
}

export { bordasParaCortar };

// --- ligar ------------------------------------------------------------------------

export function ligarFaixas() {
  const el = $('conteudo-corte');
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-faixas-abrir], [data-faixas-endireitar], [data-faixas-fatiar], [data-faixas-sair], [data-faixa-mover]');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.faixasAbrir !== undefined) abrirFaixas(d.faixasAbrir === '' ? null : Number(d.faixasAbrir));
    else if (d.faixasEndireitar !== undefined) endireitarFaixas();
    else if (d.faixasFatiar !== undefined && FATIAR_PRONTO) fatiarNasFaixas();
    else if (d.faixasSair !== undefined) fecharFaixas();
    else if (d.faixaMover !== undefined) moverFaixa(Number(d.faixaMover), Number(d.passo));
  });
  // atalhos fora do painel (o automático mostra o botão quando acha listras)
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-faixas-abrir]');
    if (b && !el.contains(b) && !b.disabled) abrirFaixas(b.dataset.faixasAbrir === '' ? null : Number(b.dataset.faixasAbrir));
  });
  el.addEventListener('change', (e) => {
    const t = e.target;
    if (!estado.faixas.ativo) return;
    if (t.dataset.faixaMarcar !== undefined) marcarFaixa(Number(t.dataset.faixaMarcar), t.checked);
    else if (t.id === 'faixas-alinhar') mudarOpcaoFaixas({ alinhar: t.checked });
    else if (t.id === 'faixas-conector') mudarOpcaoFaixas({ conector: t.value });
    else if (t.id === 'faixas-numeros') mudarOpcaoFaixas({ numeros: t.checked });
  });
}

/** (2.8b) */
async function fatiarNasFaixas() { return null; }
