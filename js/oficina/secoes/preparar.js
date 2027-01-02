// Seção: preparar boneco (bloco 2.13). Olha o modelo no worker, um passo de cada vez, e mostra a
// lista do que dá para fazer, na ordem certa. As contas são de nucleo/preparo.js. "Ajustar" abre
// a ferramenta do passo; o botão "Voltar ao Preparar boneco" fica no alto do painel até voltar.

import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import * as corte from '../nucleo/corte.js';
import { superficies, linhasNaMalha } from '../nucleo/marcas.js';
import { passosDoPreparo } from '../nucleo/preparo-passos.js';
import { htmlPreparar, planoDoPasso, passoLigado } from '../ui/painel-preparar.js';
import { $, estado, visualizador, paineis } from '../estado.js';
import { analisarNoWorker, renderizarPainelCorte, ligarModoCorte } from './corte.js';
import { faixasNaTela } from './dividir.js';
import { ultimoPassoDoModelo, abrirFaixas, verMacicas } from './faixas.js';
import { mostrarCancelar } from './automatico.js';
import { abrirBoneco } from './boneco.js';
import { abrirEncontros } from './encontros.js';
import { abrirDetalhes } from './detalhes.js';
import { abrirProporcoes } from './proporcoes.js';
import { abrirBase, verNaBase } from './base-pes.js';
import { lerDesligados } from '../nucleo/preparo-escolhas.js';
import { fazerTudo, desfazerTudo, verNoArDoPronto, abrirPurgaDoPronto } from './preparar-fazer.js';
import { conferirMalhaAgora } from './consertar.js';
import { previaQuatroCores } from './conserto-forte.js';
import { corDoModeloSemFilamentos } from './exportar.js';
import { mostrarFerramenta, usarFerramenta, soltarModos, fecharAnalises } from './abas.js';

const GRANDE = 1_000_000; // triângulos: no modo leve, pede para simplificar antes
const PROCURANDO = {
  malha: 'conferindo a malha', cores: 'contando as cores', pe: 'vendo se fica de pé',
  faixas: 'procurando listras', dividir: 'procurando as partes', detalhes: 'procurando olhos e detalhes',
};

/** Os passos que o histórico já tem. */
function feitosNoHistorico() {
  const h = estado.historico, tipos = new Set(h ? h.passos.slice(0, h.posicao).filter((p) => !p.erro).map((p) => p.tipo) : []);
  return new Set(passosDoPreparo().filter((p) => p.op.some((t) => tipos.has(t))).map((p) => p.id));
}

const mesmoModelo = (s) => !!estado.malha && estado.malha.indices.length / 3 === s.nTri && ultimoPassoDoModelo() === s.ultimo;
export const marcarModelo = (s) => Object.assign(s, { nTri: estado.malha.indices.length / 3, ultimo: ultimoPassoDoModelo(), mudou: false });

/** O resumo do fim sai, com o vermelho que ele pintou na peça. */
function esquecerConferencia() {
  const s = estado.preparo;
  if (s.vendoAr) visualizador.limparDivisao();
  Object.assign(s, { conferencia: null, vendoAr: false });
}

/** A lista está aberta? Se a peça mudou por fora, ela continua aberta e oferece procurar de novo. */
export function preparoValido() {
  const s = estado.preparo;
  if (s.historico && s.historico !== estado.historico) { // outro arquivo
    esquecerConferencia();
    Object.assign(s, { ativo: false, volta: false, historico: null, planos: {}, escolhas: {}, forma: null, fila: null });
  }
  if (s.ativo && !s.procurando && !s.aplicando && !estado.ocupado && !mesmoModelo(s) && !s.mudou) {
    esquecerConferencia();
    Object.assign(s, { mudou: true, planos: {}, fila: null, ver: null });
    visualizador.limparCorte();
  }
  const b = $('volta-preparo');
  if (b) b.hidden = !s.volta || s.ativo;
  return s.ativo;
}

export function renderizarPreparar(el) {
  const s = estado.preparo;
  s.feitos = feitosNoHistorico();
  el.innerHTML = htmlPreparar({ preparo: s, grande: !!estado.perfil.modoLeve && s.nTri > GRANDE });
}

/** "Preparar boneco": olha o modelo e mostra a lista. Devolve os planos, ou null se parou no meio. */
export async function abrirPreparo() {
  if (!estado.malha || estado.ocupado || estado.preparo.aplicando) return null;
  if (estado.conserto.previa) { avisar('Aplique ou cancele o conserto antes.', 'aviso', 3000); return null; }
  const s = estado.preparo, guardado = s.historico === estado.historico && !s.mudou && !!s.planos.malha && s.completo && mesmoModelo(s);
  soltarModos();
  fecharAnalises('preparar');
  esquecerConferencia();
  Object.assign(s, { ativo: true, volta: false, ver: null, fila: null, historico: estado.historico });
  marcarModelo(s);
  mostrarFerramenta('preparar');
  if (guardado) { // só foi ver uma ferramenta: a lista ainda vale
    mostrarPreviaPreparo();
    renderizarPainelCorte();
    return s.planos;
  }
  return procurar();
}

async function procurar() {
  const s = estado.preparo, controle = { cancelar: null, cancelou: false };
  Object.assign(s, { procurando: true, completo: false, planos: {}, forma: null, fila: null, controle });
  renderizarPainelCorte();
  mostrarCancelar(true);
  try {
    s.desligados = await lerDesligados().catch(() => s.desligados);
    for (let k = 0; ; k++) {
      const ids = passosDoPreparo(!!(s.forma && s.forma.emPecas)).filter((p) => p.conta).map((p) => p.id), id = ids[k];
      if (!id) { s.completo = true; break; }
      const r = await analisarNoWorker({ tipo: 'preparo', passo: id, texto: `${k + 1} de ${ids.length}: ${PROCURANDO[id]}…` }, `${k + 1} de ${ids.length}: ${PROCURANDO[id]}…`, 'Não consegui olhar um passo', controle);
      if (controle.cancelou || !estado.malha) break;
      if (r) { s.forma = r.forma; s.planos[id] = r; } else s.planos[id] = { estado: 'nada', texto: 'Não consegui olhar este passo. Tente em Ajustar.', avisos: [], ops: [] };
      renderizarPainelCorte();
    }
  } finally {
    Object.assign(s, { procurando: false, controle: null });
    mostrarCancelar(false);
  }
  if (!s.completo) {
    fecharPreparo();
    if (!controle.cancelou) return null; // o erro já foi avisado
    avisar('Parei de procurar. Nada mudou na peça.', 'info', 4000);
    return null;
  }
  marcarModelo(s);
  mostrarPreviaPreparo();
  renderizarPainelCorte();
  const n = passosLigados().filter((id) => id !== 'placas').length;
  avisar(n ? `Achei ${n === 1 ? '1 coisa' : `${n} coisas`} para fazer neste boneco. Confira a lista.` : 'Não achei nada para fazer: este boneco já está pronto.', n ? 'ok' : 'info', 7000);
  return s.planos;
}

/** Os passos ligados, na ordem de fazer. */
export function passosLigados() {
  const s = estado.preparo;
  return passosDoPreparo(!!(s.forma && s.forma.emPecas)).map((p) => p.id).filter((id) => passoLigado(s, id));
}

export function fecharPreparo({ redesenhar = true, voltar = false } = {}) {
  const s = estado.preparo;
  if (!s.ativo || s.procurando || s.aplicando) return;
  esquecerConferencia();
  Object.assign(s, { ativo: false, ver: null, fila: null, volta: voltar });
  if (!estado.corte.ativo) visualizador.limparCorte();
  if (redesenhar) renderizarPainelCorte();
}

/** Na peça: os cortes, as trocas de cor e as bordas dos detalhes dos passos ligados (ou só do que está sendo visto). */
export function mostrarPreviaPreparo() {
  const s = estado.preparo, m = estado.malha;
  if (!s.ativo || !m || s.fila) return;
  const planos = [], linhas = [], t = estado.tela || m;
  for (const id of s.ver ? [s.ver] : passosLigados()) {
    const v = (planoDoPasso(s, id) || {}).previa;
    if (!v) continue;
    planos.push(...v.planos);
    if (v.linhas.length) linhas.push(v.linhas);
    for (const { objeto, cortes, caixa } of v.trocas) linhas.push(linhasNaMalha(t.posicoes || m.posicoes, t.indices, faixasNaTela(objeto), superficies(cortes, caixa)));
  }
  const cx = corte.caixaDeObjetos(m, null), segmentos = new Float32Array(linhas.reduce((n, l) => n + l.length, 0));
  let k = 0;
  for (const l of linhas) { segmentos.set(l, k); k += l.length; }
  if (!cx || (!planos.length && !segmentos.length)) visualizador.limparCorte();
  else visualizador.mostrarCorte({ planos, segmentos, centro: cx.centro, tamanho: Math.hypot(...cx.tamanho), alca: false });
}

/** Mostra na peça só um passo (de novo nele: volta a mostrar todos). */
export function verPasso(id) {
  const s = estado.preparo;
  if (!s.ativo || !s.planos[id]) return;
  s.ver = s.ver === id ? null : id;
  mostrarPreviaPreparo();
  renderizarPainelCorte();
  // no celular a folha cobre a peça: fecha para mostrar (a lista continua lá)
  if (s.ver && modoGaveta()) { paineis.fechar(); avisar('O passo está desenhado na peça. Para voltar à lista, toque em Opções.', 'info', 5000); }
}

export function ligarPasso(id, sim) {
  const s = estado.preparo;
  if (!s.ativo) return;
  s.escolhas[id] = !!sim;
  s.ver = null;
  mostrarPreviaPreparo();
  renderizarPainelCorte();
}

/** "Ajustar": abre a ferramenta do passo. A lista fica guardada até o "Voltar". */
export async function ajustarPasso(id) {
  const s = estado.preparo;
  if (!s.ativo || estado.ocupado) return null;
  const p = passosDoPreparo(!!(s.forma && s.forma.emPecas)).find((x) => x.id === id), plano = s.planos[id] || { ops: [] }, objeto = s.forma ? s.forma.objeto : null;
  fecharPreparo({ voltar: true });
  if (id === 'malha') { mostrarFerramenta('conferir'); await conferirMalhaAgora(); } else if (id === 'cores') {
    if (corDoModeloSemFilamentos()) await previaQuatroCores(); else usarFerramenta('trocar');
  } else if (id === 'pe') { estado.corte.objeto = objeto; ligarModoCorte('pe'); mostrarFerramenta('pe'); } else if (id === 'prop') await abrirProporcoes();
  else if (id === 'faixas') { if (await abrirFaixas(plano.ops.length ? plano.ops[0].params.objeto : null)) verMacicas(true); } else if (id === 'dividir') await (p.ajustar === 'boneco' ? abrirBoneco(objeto) : abrirEncontros());
  else if (id === 'detalhes') await abrirDetalhes();
  else if (id === 'base') { mostrarFerramenta('base'); abrirBase(objeto); await verNaBase(); }
  else usarFerramenta(p.ajustar);
  renderizarPainelCorte();
  return p.ajustar;
}

// --- ligar ------------------------------------------------------------------------

export function ligarPreparo() {
  const el = $('conteudo-corte');
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-preparo-abrir], [data-preparo-sair], [data-preparo-ver], [data-preparo-ajustar], [data-preparo-fazer], [data-preparo-desfazer], [data-preparo-ar], [data-preparo-purga]');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.preparoAbrir !== undefined) abrirPreparo();
    else if (d.preparoFazer !== undefined) fazerTudo();
    else if (d.preparoAr !== undefined) verNoArDoPronto();
    else if (d.preparoPurga !== undefined) abrirPurgaDoPronto();
    else if (d.preparoDesfazer !== undefined) desfazerTudo();
    else if (d.preparoSair !== undefined) fecharPreparo();
    else if (d.preparoVer !== undefined) verPasso(d.preparoVer);
    else if (d.preparoAjustar !== undefined) ajustarPasso(d.preparoAjustar);
  });
  el.addEventListener('change', (e) => {
    if (e.target.dataset.preparoLigar !== undefined) ligarPasso(e.target.dataset.preparoLigar, e.target.checked);
  });
  $('volta-preparo').addEventListener('click', (e) => {
    if (e.target.closest('[data-preparo-esquecer]')) { estado.preparo.volta = false; e.currentTarget.hidden = true; } else if (e.target.closest('button')) abrirPreparo();
  });
  $('progresso-cancelar').addEventListener('click', (e) => {
    const s = estado.preparo, c = s.controle;
    if (!c && !s.aplicando) return;
    if (s.aplicando) s.cancelar = true;
    if (c) c.cancelou = true;
    if (c && c.cancelar) c.cancelar();
    e.currentTarget.disabled = true;
    e.currentTarget.textContent = 'Parando no fim deste passo…';
  });
}
