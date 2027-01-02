// Seção: as abas de cima, a fita de ferramentas e o painel da direita (bloco 1.15).
// A tabela das ferramentas está em js/oficina/ferramentas.js. Aqui: desenhar as abas e a
// fita, ligar o modo de cada ferramenta e acompanhar o que muda por fora (atalho, menu de
// contexto, barrinha, desfazer), para a aba mostrada ser sempre a do que está em uso.
//
// Uma ferramenta "mostrada" tem as opções no painel Ajustes; "ligada" é a que responde ao
// toque na peça. Quase sempre é a mesma: ao sair de um modo (Esc), as opções continuam à
// vista e só o destaque da fita apaga.

import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import * as armazenamento from '../../base/armazenamento.js';
import { icone } from '../../base/ui/icones.js';
import { $, estado, paineis } from '../estado.js';
import { ABAS, LADO, FERRAMENTAS, SO_SELECAO, ferramenta, daSecao, ferramentaLigada, combinam } from '../ferramentas.js';
import { ligarModoPecas, baixarEscolha } from './pecas.js';
import { ligarArgolas, ligarDeitar, excluirEscolha, copiarEscolha, colarPecas } from './girar-tamanho.js';
import { ligarMedida, travarEscolha, esconderOuMostrar } from './organizar.js';
import { sairDoCriar, entrarNoCriar, duplicarOuRepetir } from './criar.js';
import { ligarModoCorte, sairDoCorte, renderizarPainelCorte } from './corte.js';
import { ligarTinta, mudarTinta } from './tinta.js';
import { mudarOpcaoSelecao, ajustarSelecao } from './selecao.js';
import { fecharAutomatico } from './automatico.js';
import { fecharFaixas } from './faixas.js';
import { fecharBoneco } from './boneco.js';
import { MODOS_DO_BONECO, mudarModoDoBoneco } from './proporcoes.js';
import { fecharEncontros } from './encontros.js';
import { fecharDetalhes } from './detalhes.js';
import { fecharMarchetaria } from './marchetaria.js';
import { abrirColocar, fecharColocar } from './colocar.js';
import { abrirRiscar, fecharRiscar } from './riscar.js';
import { abrirCabecas, fecharCabecas } from './cabecas.js';
import { abrirOco, fecharOco } from './oco.js';
import { abrirBase, fecharBase } from './base-pes.js';
import { abrirTextura, fecharTextura } from './textura.js';
import { abrirLowPoly, fecharLowPoly } from './low-poly.js';
import { fecharPreparo } from './preparar.js';
import { esconderFaixa } from './purga.js';
import { atualizarFrase } from './dicas.js';

const tela = estado.telaAbas;
const SECOES = { pecas: 'sec-pecas', criar: 'sec-criar', consertar: 'sec-consertar', selecao: 'sec-selecao', tinta: 'sec-tinta', purga: 'sec-purga', corte: 'sec-corte', medir: 'sec-medir' };
// ações da fita sobre as peças escolhidas (as outras ações são da seleção)
const DAS_PECAS = {
  excluir: () => excluirEscolha(), apagar: () => excluirEscolha(), copiar: () => copiarEscolha(), colar: () => colarPecas(), dobrar: () => duplicarOuRepetir(),
  travar: () => travarEscolha(), esconder: () => esconderOuMostrar(), apoiar: () => baixarEscolha(),
};
// com estas, marcar a peça faz parte do uso: a aba não pula para Selecionar
const USAM_SELECAO = new Set([...SO_SELECAO, 'isto', 'recortar', 'salvas', 'pintar', 'incrustar']);

// --- desenhar ---------------------------------------------------------------------

function desenharAbas() {
  $('abas').innerHTML = ABAS.map((a) => `<button type="button" class="aba" role="tab" id="aba-${a.id}" data-aba="${a.id}" aria-controls="fita" title="${a.dica}">${icone(a.icone)}<span>${a.nome}</span></button>`).join('');
  $('fita').innerHTML = ABAS.map((a) => `<div class="grupo-fita" role="toolbar" data-fita="${a.id}" aria-label="Ferramentas: ${a.nome}">${a.grupos
    .map((g) => g.map((x) => `<button type="button" class="fer${x.acao ? ' acao' : ''}" data-ferramenta="${x.id}" title="${x.acao ? `${x.nome}: ${x.dica}` : x.dica}">${icone(x.icone)}<span>${x.nome}</span></button>`).join(''))
    .join('<span class="separador" aria-hidden="true"></span>')}</div>`).join('');
  $('trilho').innerHTML = LADO.map((l) => `<button type="button" class="aba-lado" data-lado="${l.id}" aria-controls="gaveta" title="${l.dica}">${icone(l.icone)}<span>${l.nome}</span></button>`).join('');
  // cada seção diz de quais ferramentas é; o estilo abaixo mostra só o que é da ferramenta em uso
  for (const [secao, id] of Object.entries(SECOES)) $(id).dataset.f = daSecao(secao).join(' ');
  const estilo = document.createElement('style');
  estilo.id = 'estilo-abas';
  estilo.textContent = [
    ...FERRAMENTAS.map((x) => `#gaveta[data-ferramenta="${x.id}"] [data-f]:not([data-f~="${x.id}"])`),
    ...LADO.map((l) => `#gaveta[data-lado="${l.id}"] [data-l]:not([data-l~="${l.id}"])`),
  ].join(',\n') + ' { display: none !important; }';
  document.head.appendChild(estilo);
}

const vistos = { aba: '', ferramenta: '' };

/** Põe na tela a aba, a ferramenta e o painel da vez. */
export function atualizarAbas() {
  const f = ferramenta(tela.ferramenta);
  const ligada = ferramentaLigada(estado);
  const gaveta = $('gaveta');
  gaveta.dataset.ferramenta = f.id;
  gaveta.dataset.lado = tela.lado;
  $('app').dataset.lado = tela.lado;
  document.querySelectorAll('#abas [data-aba]').forEach((b) => {
    const sim = b.dataset.aba === tela.aba;
    b.setAttribute('aria-selected', String(sim));
    b.tabIndex = sim ? 0 : -1;
  });
  document.querySelectorAll('#fita [data-fita]').forEach((g) => { g.hidden = g.dataset.fita !== tela.aba; });
  document.querySelectorAll('#fita [data-ferramenta]').forEach((b) => {
    const x = ferramenta(b.dataset.ferramenta);
    const mostrada = x.id === f.id;
    if (!x.acao) {
      // com modo próprio, só acende se ele estiver mesmo ligado
      b.setAttribute('aria-pressed', String(mostrada && !!estado.malha && (!x.modo || combinam(ligada, x.id))));
      b.classList.toggle('mostrada', mostrada);
    }
    const falta = oQueFalta(x);
    b.classList.toggle('apagada', !!falta);
    b.setAttribute('aria-disabled', String(!!falta));
  });
  const aberto = paineis ? paineis.aberto() : true;
  document.querySelectorAll('#trilho [data-lado]').forEach((b) => b.setAttribute('aria-pressed', String(aberto && b.dataset.lado === tela.lado)));
  $('abrir-painel').setAttribute('aria-expanded', String(aberto));
  $('titulo-painel').textContent = tela.lado === 'ajustes' ? f.nome : LADO.find((l) => l.id === tela.lado).nome;
  guardarTela();
  atualizarFrase();
  // o botão em uso à vista na fita e nas abas (no celular elas rolam de lado)
  if (vistos.aba !== tela.aba || vistos.ferramenta !== f.id) {
    vistos.aba = tela.aba;
    vistos.ferramenta = f.id;
    $('corpo-painel').scrollTop = 0;
    aVista($('abas'), document.querySelector('#abas [aria-selected="true"]'));
    aVista($('fita'), document.querySelector(`#fita [data-ferramenta="${f.id}"]`));
  }
}

// --- a última aba usada (volta igual quando o app abre de novo) ---

let guardada = '', esperaGuardar = 0;
const oQueGuardar = () => JSON.stringify({ aba: tela.aba, lado: tela.lado, ultimas: tela.ultimas });

function guardarTela() {
  if (oQueGuardar() === guardada) return;
  clearTimeout(esperaGuardar);
  esperaGuardar = setTimeout(() => {
    guardada = oQueGuardar();
    armazenamento.gravar('preferencias', 'telaAbas', JSON.parse(guardada)).catch(() => {});
  }, 400);
}

/** Antes de desenhar: volta à aba e às ferramentas da última vez (só o que ainda existe). */
export async function lembrarTela() {
  const g = await armazenamento.ler('preferencias', 'telaAbas', null);
  if (!g || typeof g !== 'object') return;
  for (const a of ABAS) {
    const f = ferramenta((g.ultimas || {})[a.id]);
    if (f && f.aba === a.id && !f.acao) tela.ultimas[a.id] = f.id;
  }
  if (LADO.some((l) => l.id === g.lado)) tela.lado = g.lado;
  const aba = ABAS.find((a) => a.id === g.aba);
  if (aba) Object.assign(tela, { aba: aba.id, ferramenta: tela.ultimas[aba.id] || aba.grupos[0][0].id });
  guardada = oQueGuardar();
}

/** Rola só a caixa (nunca a página) até o botão aparecer inteiro. */
function aVista(caixa, b) {
  if (!b || caixa.scrollWidth <= caixa.clientWidth) return;
  const c = caixa.getBoundingClientRect(), r = b.getBoundingClientRect();
  const folga = parseFloat(getComputedStyle(caixa).paddingRight) || 0; // no celular, o botão Opções fica por cima da ponta
  if (r.left < c.left + 8) caixa.scrollLeft -= c.left + 24 - r.left;
  else if (r.right > c.right - 8 - folga) caixa.scrollLeft += r.right - c.right + 24 + folga;
}

/** Por que a ferramenta não dá para usar agora ('' = dá). */
export function oQueFalta(x) {
  if (!x.precisa) return '';
  const m = estado.malha;
  if (!m) return estado.ocupado ? 'Espere o app terminar.' : 'Abra uma peça primeiro.';
  if (!m.objetos.length) return 'A mesa está vazia. Ponha uma forma primeiro, em Criar.';
  if (x.precisa === 'cor') return m.corSuave ? '' : 'Esta peça não tem cor própria (textura) para transformar.';
  if (x.precisa === 'selecao') return estado.sel.resumo && estado.sel.resumo.triangulos ? '' : 'Não tem nada marcado.';
  if (x.precisa === 'peca') {
    return estado.pecas.ativo && estado.pecas.escolhidas.length ? '' : 'Escolha a peça primeiro.';
  }
  return '';
}

// --- mostrar (sem ligar nada) -------------------------------------------------------

/** Mostra as opções da ferramenta, sem mexer no que está ligado na peça. */
export function mostrarFerramenta(id, { abrir = true } = {}) {
  const f = ferramenta(id);
  if (!f || f.acao) return;
  if (id !== 'purga') esconderFaixa();
  Object.assign(tela, { aba: f.aba, ferramenta: id, lado: 'ajustes' });
  tela.ultimas[f.aba] = id;
  if (f.secao !== 'criar') sairDoCriar();
  if (abrir) paineis.abrir();
  atualizarAbas();
}

/** Abre uma aba da direita. */
export function mostrarLado(id) {
  tela.lado = id;
  paineis.abrir();
  atualizarAbas();
}

/**
 * Mostra um controle do painel, onde quer que ele esteja (elemento ou seletor): abre a aba
 * da direita, a ferramenta e as sanfonas em volta dele. Devolve o elemento ou null.
 */
export function mostrar(alvo) {
  const el = typeof alvo === 'string' ? document.querySelector(alvo) : alvo;
  if (!el) return null;
  if (el.closest('#menu-arquivo')) { abrirMenuArquivo(true); return el; }
  const naFita = el.closest('[data-fita]');
  if (naFita) {
    if (tela.aba !== naFita.dataset.fita) { tela.aba = naFita.dataset.fita; atualizarAbas(); }
    return el;
  }
  if (!el.closest('#gaveta')) return el;
  const lados = el.closest('[data-l]');
  if (lados && !lados.dataset.l.split(' ').includes(tela.lado)) tela.lado = lados.dataset.l.split(' ')[0];
  // a ferramenta que mostra todos os blocos em volta do controle
  let boas = null;
  for (let e = el.closest('[data-f]'); e; e = e.parentElement && e.parentElement.closest('[data-f]')) {
    const l = e.dataset.f.split(' ');
    boas = boas ? boas.filter((x) => l.includes(x)) : l;
  }
  if (boas && boas.length && !boas.includes(tela.ferramenta)) mostrarFerramenta(boas[0]);
  for (let d = el.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) d.open = true;
  paineis.abrir();
  atualizarAbas();
  return el;
}

/** Mostra o controle, rola até ele e pisca (atalhos do painel Modelo e avisos). */
export function levarAte(alvo) {
  const el = mostrar(alvo);
  if (!el) return null;
  el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  el.classList.remove('piscar');
  void el.offsetWidth;
  el.classList.add('piscar');
  return el;
}

// --- usar ---------------------------------------------------------------------------

export function fecharAnalises(menos = '', { redesenhar = true } = {}) {
  const aberta = estado.encontros.ativo || estado.boneco.ativo || estado.faixas.ativo || estado.detalhes.ativo || estado.marchetaria.ativo || estado.preparo.ativo || estado.colocar.ativo || estado.riscar.ativo || estado.cabecas.ativo || estado.oco.ativo || estado.base.ativo || estado.lowpoly.ativo || estado.textura.ativo;
  if (estado.encontros.ativo && menos !== 'encontros') fecharEncontros({ redesenhar: false });
  if (estado.boneco.ativo && !MODOS_DO_BONECO.has(menos)) fecharBoneco({ redesenhar: false });
  if (estado.faixas.ativo && menos !== 'faixas') fecharFaixas({ redesenhar: false });
  if (estado.detalhes.ativo && menos !== 'detalhe') fecharDetalhes({ redesenhar: false });
  if (estado.marchetaria.ativo && menos !== 'marchetaria') fecharMarchetaria({ redesenhar: false });
  if (estado.colocar.ativo) fecharColocar({ redesenhar: false });
  if (estado.riscar.ativo) fecharRiscar({ redesenhar: false });
  if (estado.cabecas.ativo && menos !== 'cabecas') fecharCabecas({ redesenhar: false });
  if (estado.oco.ativo && menos !== 'oco') fecharOco({ redesenhar: false });
  if (estado.textura.ativo && menos !== 'textura') fecharTextura({ redesenhar: false });
  if (estado.lowpoly.ativo && menos !== 'lowpoly') fecharLowPoly({ redesenhar: false });
  if (estado.base.ativo && menos !== 'base') fecharBase({ redesenhar: false });
  if (estado.preparo.ativo && menos !== 'preparar') fecharPreparo({ redesenhar: false });
  if (estado.auto.ativo && !estado.auto.aplicando && menos !== 'auto') fecharAutomatico({ redesenhar });
  if (aberta && redesenhar) renderizarPainelCorte();
}

/** Sai de corte, régua e tinta (e das peças, se pedir): o toque volta a ser a seleção. */
export function soltarModos({ pecas = true } = {}) {
  if (estado.corte.ativo) sairDoCorte();
  if (estado.medida.ativo) ligarMedida(false);
  if (estado.tinta.ativo) ligarTinta(false);
  if (pecas && estado.pecas.ativo) ligarModoPecas(false);
  if (estado.colocar.ativo) fecharColocar();
  if (estado.riscar.ativo) fecharRiscar();
}

function ligarPecasEm({ argolas = false, deitar = false } = {}) {
  if (!estado.pecas.ativo) ligarModoPecas(true);
  if (estado.pecas.argolas !== argolas) ligarArgolas(argolas);
  if (estado.pecas.deitar !== deitar) ligarDeitar(deitar);
}

/** Liga o modo da ferramenta (o que o toque na peça faz). */
function ligarModo(f) {
  if (f.modo === 'pecas') ligarPecasEm();
  else if (f.modo === 'argolas') ligarPecasEm({ argolas: true });
  else if (f.modo === 'deitar') ligarPecasEm({ deitar: true });
  else if (f.modo === 'pe') { if (!(estado.corte.ativo && estado.corte.modo === 'pe')) ligarModoCorte('pe'); }
  else if (f.modo === 'plano') {
    if (estado.corte.ativo && estado.corte.divisao) sairDoCorte();
    if (!(estado.corte.ativo && estado.corte.modo === 'plano')) ligarModoCorte('plano');
  } else if (f.modo === 'colocar') abrirColocar(f.id);
  else if (f.modo === 'riscar') abrirRiscar();
  else if (f.modo === 'medir') { if (!estado.medida.ativo) ligarMedida(true); }
  else if (f.secao === 'tinta') {
    mudarTinta({ ferramenta: f.modo });
    if (!estado.tinta.ativo) ligarTinta(true);
  } else if (SO_SELECAO.has(f.modo)) {
    soltarModos();
    mudarOpcaoSelecao({ ferramenta: { varinha: 'varinha', laco: 'laco', marcador: 'pincel' }[f.modo] });
  } else if (f.secao === 'selecao') soltarModos();
  else if (f.secao === 'purga') { soltarModos(); fecharAnalises(); }
  else if (f.secao === 'consertar') soltarModos({ pecas: false });
  else if (f.secao === 'corte') {
    // as que só mostram opções; o plano, se já estiver na peça, continua para "Por comando" e "Sugerir"
    const doCorte = ['sugerir', 'comando', 'a1'].includes(f.id) && estado.corte.ativo && estado.corte.modo === 'plano';
    if (!doCorte && !['folga', 'teste'].includes(f.id)) soltarModos();
    fecharAnalises(f.id);
    if (f.id === 'cabecas') abrirCabecas();
    if (f.id === 'oco') abrirOco();
    if (f.id === 'base') abrirBase();
    if (f.id === 'lowpoly') abrirLowPoly();
    if (f.id === 'textura') abrirTextura();
    if (MODOS_DO_BONECO.has(f.id) && estado.boneco.ativo) mudarModoDoBoneco(f.id); // as mesmas partes, outra ferramenta
  }
}

/** Clique numa ferramenta da fita (ou da busca). */
export function usarFerramenta(id) {
  const f = ferramenta(id);
  if (!f) return false;
  // de novo na ferramenta que já está ligada: no computador, desliga; no celular e no
  // tablet, abre (ou fecha) as opções dela
  if (tela.ferramenta === id && tela.lado === 'ajustes' && f.modo && !SO_SELECAO.has(f.modo) && estado.malha && !estado.ocupado && combinam(ferramentaLigada(estado), id)) {
    if (!modoGaveta()) soltarModos();
    else if (paineis.aberto()) paineis.fechar();
    else paineis.abrir();
    return true;
  }
  const falta = oQueFalta(f);
  if (falta) { avisar(`${f.nome}: ${falta.charAt(0).toLowerCase()}${falta.slice(1)}`, 'aviso', 3000); return false; }
  if (estado.ocupado) { avisar('Espere o app terminar.', 'aviso', 3000); return false; }
  if (estado.conserto.previa && f.precisa) { avisar('Aplique ou cancele o conserto antes.', 'aviso', 3000); return false; }
  if (DAS_PECAS[id]) DAS_PECAS[id]();
  else if (f.acao) ajustarSelecao(id);
  if (f.acao) return true;
  // a que se usa na peça não reabre um painel recolhido; no celular e no tablet, sai da frente
  const noPainel = f.secao === 'criar'; // (as formas se escolhem no painel)
  mostrarFerramenta(id, { abrir: !f.modo || noPainel });
  if (f.modo && modoGaveta() && !noPainel) paineis.fechar();
  if (estado.malha) ligarModo(f);
  if (noPainel) entrarNoCriar(id);
  sincronizarLogo();
  return true;
}

/** Clique numa aba de cima: volta à última ferramenta dela. */
export function abrirAba(id) {
  const a = ABAS.find((x) => x.id === id);
  if (!a) return;
  const ultima = tela.ultimas[id] || a.grupos[0][0].id;
  if (estado.malha && !estado.ocupado && !estado.conserto.previa && !oQueFalta(ferramenta(ultima))) usarFerramenta(ultima);
  else mostrarFerramenta(ultima, { abrir: !modoGaveta() });
}

// --- acompanhar o que muda por fora -----------------------------------------------------

let marcada = false;
let anterior = null;
let selAntes = 0;

/** Chamado por quem redesenha os painéis: confere, uma vez só, se a aba precisa mudar. */
export function sincronizar() {
  if (marcada) return;
  marcada = true;
  queueMicrotask(sincronizarLogo);
}

function sincronizarLogo() {
  marcada = false;
  if (!paineis || !$('gaveta')) return;
  const agora = ferramentaLigada(estado);
  const sel = estado.sel.resumo ? estado.sel.resumo.triangulos : 0;
  const neutra = SO_SELECAO.has(agora);
  if (anterior !== null && agora !== anterior) {
    // sair de um modo (Esc) deixa as opções dele à vista
    const saiu = neutra && !SO_SELECAO.has(anterior);
    if (!saiu && !combinam(agora, tela.ferramenta) && !(neutra && USAM_SELECAO.has(tela.ferramenta) && !SO_SELECAO.has(tela.ferramenta))) mostrarSemAbrir(agora);
  } else if (neutra && sel && sel !== selAntes && ['mesa', 'cortar', 'encaixar'].includes(tela.aba)) {
    mostrarSemAbrir(agora); // marcou uma parte da peça: as opções da seleção vêm à frente
  }
  anterior = agora;
  selAntes = sel;
  atualizarAbas();
}

function mostrarSemAbrir(id) {
  const lado = tela.lado;
  mostrarFerramenta(id, { abrir: false });
  // marcar uma parte da peça não tira ninguém do Histórico ou da lista de peças
  if (SO_SELECAO.has(id)) tela.lado = lado;
}

// --- menu Arquivo ------------------------------------------------------------------------

export function abrirMenuArquivo(sim) {
  const menu = $('menu-arquivo'), b = $('botao-arquivo');
  menu.hidden = !sim;
  b.setAttribute('aria-expanded', String(!!sim));
}

// --- ligar --------------------------------------------------------------------------------

export function ligarAbas() {
  desenharAbas();
  $('abas').addEventListener('click', (e) => {
    const b = e.target.closest('[data-aba]');
    if (b) abrirAba(b.dataset.aba);
  });
  // setas andam entre as abas, como em toda fila de abas
  $('abas').addEventListener('keydown', (e) => {
    const passo = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!passo) return;
    const lista = [...document.querySelectorAll('#abas [data-aba]')];
    const k = lista.indexOf(document.activeElement);
    if (k < 0) return;
    e.preventDefault();
    e.stopPropagation();
    lista[(k + passo + lista.length) % lista.length].focus();
  });
  $('fita').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ferramenta]');
    if (b) usarFerramenta(b.dataset.ferramenta);
  });
  $('trilho').addEventListener('click', (e) => {
    const b = e.target.closest('[data-lado]');
    if (!b) return;
    if (paineis.aberto() && tela.lado === b.dataset.lado) { paineis.fechar(); atualizarAbas(); } else mostrarLado(b.dataset.lado);
  });
  $('recolher-painel').addEventListener('click', () => paineis.fechar());
  $('abrir-painel').addEventListener('click', () => (paineis.aberto() ? paineis.fechar() : paineis.abrir()));
  const menu = $('menu-arquivo');
  $('botao-arquivo').addEventListener('click', () => abrirMenuArquivo(menu.hidden));
  menu.addEventListener('click', () => abrirMenuArquivo(false));
  document.addEventListener('pointerdown', (e) => {
    if (!menu.hidden && !menu.contains(e.target) && !e.target.closest('#botao-arquivo')) abrirMenuArquivo(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || menu.hidden) return;
    e.preventDefault();
    e.stopPropagation();
    abrirMenuArquivo(false);
    $('botao-arquivo').focus();
  }, true);
  atualizarAbas();
}
