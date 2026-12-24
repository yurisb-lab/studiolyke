// Seção: corte curvo (7.4). A pessoa risca por cima da peça com o mouse, o dedo ou a S Pen; a
// linha aparece em volta dela, dá para girar e conferir, e "Cortar na linha" é um passo só do
// histórico. O lápis do passo muda os pinos e o jeito de sair.

import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import * as sel from '../nucleo/selecao.js';
import { corteDoRisco, prolongar, marcaNaPeca } from '../nucleo/risco.js';
import { htmlRiscar, htmlBarraRiscar } from '../ui/painel-riscar.js';
import { PINO_PADRAO } from '../padroes.js';
import { $, estado, visualizador, paineis } from '../estado.js';
import { renderizarPainelCorte, objetoDoTriangulo } from './corte.js';
import { renderizarPainelSelecao, desenhaNaPeca } from './selecao.js';
import { executarPesada, segundos } from './recortar.js';
import { ocultosNaMalha } from './organizar.js';
import { editarPasso, desfazer } from './historico.js';
import { perfilDosObjetos } from './folga.js';
import { mostrarFerramenta, soltarModos, fecharAnalises } from './abas.js';

const TOQUES = 24; // raios lançados ao longo do risco, para saber a peça e a profundidade
const escalar = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unitario = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const cruzar = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** O modelo mudou por fora (desfazer, outra ferramenta): a linha não vale mais. */
export function riscarValido() {
  const s = estado.riscar, m = estado.malha;
  if (!s.ativo) return false;
  if (!m && estado.ocupado) return true;
  if (!m) { fecharRiscar({ redesenhar: false }); return false; }
  if (!s.aplicando && m.indices.length !== s.nInd) {
    if (s.editando != null) { fecharRiscar({ redesenhar: false }); return false; }
    s.nInd = m.indices.length;
    largarLinha();
  }
  return true;
}

function largarLinha() {
  Object.assign(estado.riscar, { corte: null, objeto: null, aviso: '' });
  visualizador.limparCorte();
}

/** Liga ou desliga o riscar (desligado, arrastar gira a vista). */
function ligarRisco(sim) {
  estado.riscar.riscando = sim;
  visualizador.modoLaco(desenhaNaPeca());
}

const ultimoPasso = () => estado.riscar.editando === estado.historico.posicao - 1 && estado.historico.posicao === estado.historico.passos.length;

export function renderizarRiscar(el) {
  const s = estado.riscar;
  el.innerHTML = htmlRiscar({ riscar: s, podeRiscar: s.editando == null || ultimoPasso() });
}

export function renderizarBarraRiscar(el) {
  el.hidden = !modoGaveta();
  if (!el.hidden) el.innerHTML = htmlBarraRiscar(estado.riscar);
}

export function abrirRiscar() {
  const m = estado.malha, s = estado.riscar;
  if (!m || estado.ocupado) return false;
  if (s.ativo && s.editando == null) return true;
  if (s.ativo) fecharRiscar({ redesenhar: false });
  soltarModos();
  fecharAnalises('', { redesenhar: false });
  Object.assign(s, { ativo: true, aplicando: false, editando: null, nInd: m.indices.length });
  largarLinha();
  ligarRisco(true);
  renderizarPainelSelecao(); // (a barrinha dela sai da frente)
  renderizarPainelCorte();
  if (modoGaveta()) paineis.fechar();
  return true;
}

export function fecharRiscar({ redesenhar = true } = {}) {
  const s = estado.riscar;
  if (!s.ativo) return;
  largarLinha();
  Object.assign(s, { ativo: false, riscando: false, editando: null });
  $('risco').hidden = true;
  visualizador.modoLaco(desenhaNaPeca());
  if (redesenhar) { renderizarPainelSelecao(); renderizarPainelCorte(); }
}

/** O risco (pontos da tela) vira a linha do corte e aparece na peça. Devolve true se deu. */
export function usarRisco(pontos) {
  const s = estado.riscar, m = estado.malha;
  if (!riscarValido() || estado.ocupado || pontos.length < 2) return false;
  const recusar = (texto) => { largarLinha(); s.aviso = texto; avisar(texto, 'aviso', 6000); renderizarPainelCorte(); return false; };
  const ocultos = ocultosNaMalha(), achados = [], votos = new Map();
  for (let i = 0; i < TOQUES; i++) {
    const q = pontos[Math.round((i * (pontos.length - 1)) / (TOQUES - 1))], { origem, direcao } = visualizador.raio(...q), a = sel.raioNaMalha(m, origem, direcao, ocultos);
    if (!a) continue;
    const io = objetoDoTriangulo(a.triangulo);
    votos.set(io, (votos.get(io) || 0) + 1);
    achados.push({ io, ponto: a.ponto, direcao });
  }
  if (!achados.length) return recusar('O risco não passou por cima da peça. Comece fora dela, atravesse e termine do outro lado.');
  const io = [...votos].sort((a, b) => b[1] - a[1])[0][0], meus = achados.filter((a) => a.io === io);
  const media = (campo) => [0, 1, 2].map((e) => meus.reduce((r, a) => r + a[campo][e], 0) / meus.length);
  // o plano de frente para quem riscou, na altura da peça
  const o = media('ponto'), frente = unitario(media('direcao')), cima0 = Math.abs(frente[2]) > 0.95 ? [0, 1, 0] : [0, 0, 1];
  const direita = unitario(cruzar(frente, cima0)), cima = cruzar(direita, frente), plano = [];
  for (const q of pontos) {
    const { origem, direcao } = visualizador.raio(...q), k = escalar(direcao, frente);
    if (k < 0.05) continue;
    const t = escalar(o.map((x, e) => x - origem[e]), frente) / k, p = origem.map((x, e) => x + t * direcao[e] - o[e]);
    plano.push([escalar(p, direita), escalar(p, cima)]);
  }
  const c = corteDoRisco(plano, { origem: o, direita, cima, frente });
  if (!c) return recusar('O risco ficou curto demais. Risque de um lado ao outro da peça.');
  if (!prolongar(c.linha, 1000)) return recusar('A linha cruza ela mesma. Risque de novo, sem dar volta.');
  Object.assign(s, { corte: c, objeto: io, aviso: '' });
  mostrarLinha();
  ligarRisco(false); // agora arrastar gira a peça, para conferir
  renderizarPainelCorte();
  return true;
}

function mostrarLinha() {
  const s = estado.riscar, ob = estado.malha.objetos[s.objeto];
  const segmentos = marcaNaPeca(estado.malha, s.corte, [[ob.primeiroTriangulo, ob.primeiroTriangulo + ob.numTriangulos]]);
  if (segmentos.length) visualizador.mostrarCorte({ planos: [], segmentos, centro: s.corte.origem, tamanho: Math.hypot(...estado.caixa.tamanho), alca: false });
}

export function mudarRiscar(novas) {
  Object.assign(estado.riscar, novas);
  renderizarPainelCorte();
}

const pinoPedido = (folga) => (estado.riscar.pinos === 'nada' ? null : { ...PINO_PADRAO, quantos: estado.riscar.pinos === 'auto' ? 'auto' : Number(estado.riscar.pinos), folga });

/** "Cortar na linha": um passo do histórico (ou o passo editado, refeito). */
export async function aplicarRiscar() {
  const s = estado.riscar, m = estado.malha;
  if (!riscarValido() || estado.ocupado || s.aplicando) return null;
  if (modoGaveta()) paineis.fechar();
  if (s.editando != null) {
    const i = s.editando, p = estado.historico.passos[i].params, folga = (p.pino && p.pino.folga) ?? perfilDosObjetos(p.objetos || []).perfil.folga;
    s.aplicando = true;
    const ok = await editarPasso(i, { pino: pinoPedido(folga), posicao: s.posicao }).finally(() => { s.aplicando = false; });
    if (ok) fecharRiscar();
    return ok;
  }
  if (!s.corte) { avisar('Risque a linha por cima da peça primeiro.', 'aviso'); return null; }
  const { perfil } = perfilDosObjetos([s.objeto]), c = s.corte;
  const params = { planos: [{ origem: c.origem, normal: c.normal }], curva: { linha: c.linha, frente: c.frente }, objetos: [s.objeto], posicao: s.posicao, biscoito: null, pino: pinoPedido(perfil.folga), perfil: perfil.id, nome: m.objetos[s.objeto].nome };
  s.aplicando = true;
  const r = await executarPesada('cortar', params, 'Cortando na linha…').finally(() => { s.aplicando = false; });
  if (!r) return null;
  if (r.erro) {
    avisar(r.erro, 'erro', 0);
    s.aviso = r.erro;
    if (riscarValido() && s.corte) mostrarLinha();
    renderizarPainelCorte();
    return r;
  }
  fecharRiscar();
  const n = r.info.pinos || 0, f = r.info.fios || 0;
  avisar(`Cortado na linha em ${segundos(r.segundos)} s${n ? `, com ${n === 1 ? '1 pino' : `${n} pinos`}` : f ? ', com furo para pino de filamento' : ''}. Ctrl+Z desfaz.`, 'ok', 8000);
  for (const a of r.info.avisos || []) avisar(a, 'aviso', 9000);
  return r;
}

/** O lápis do histórico. Devolve false se o passo não é um corte curvo. */
export function editarNoRiscar(i) {
  const passo = estado.historico.passos[i], p = passo && passo.params, s = estado.riscar;
  if (!p || passo.tipo !== 'cortar' || !p.curva || !estado.malha || estado.ocupado) return false;
  if (!abrirRiscar()) return false;
  ligarRisco(false);
  Object.assign(s, { editando: i, pinos: !p.pino ? 'nada' : p.pino.quantos === 1 ? '1' : 'auto', posicao: p.posicao === 'no-lugar' ? 'no-lugar' : 'deitada' });
  mostrarFerramenta('curva');
  renderizarPainelCorte();
  return true;
}

/** "Riscar de novo" (ou, já riscando, "Mexer na vista"). No lápis, desfaz o corte e volta a riscar. */
async function riscarDeNovo() {
  const s = estado.riscar;
  if (s.editando != null) {
    fecharRiscar({ redesenhar: false });
    await desfazer();
    abrirRiscar();
    return;
  }
  const sim = !s.riscando;
  if (sim) largarLinha();
  ligarRisco(sim);
  if (sim && modoGaveta()) paineis.fechar();
  renderizarPainelCorte();
}

// --- ligar ------------------------------------------------------------------------

export function ligarRiscar() {
  const clicar = (e) => {
    const b = e.target.closest('[data-riscar-abrir], [data-riscar-fazer], [data-riscar-de-novo], [data-riscar-sair], [data-riscar-opcoes], [data-riscar-pinos], [data-riscar-posicao]');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.riscarAbrir !== undefined) abrirRiscar();
    else if (d.riscarFazer !== undefined) aplicarRiscar();
    else if (d.riscarDeNovo !== undefined) riscarDeNovo();
    else if (d.riscarSair !== undefined) fecharRiscar();
    else if (d.riscarOpcoes !== undefined) paineis.abrir();
    else if (d.riscarPinos) mudarRiscar({ pinos: d.riscarPinos });
    else mudarRiscar({ posicao: d.riscarPosicao });
  };
  $('conteudo-corte').addEventListener('click', clicar);
  $('barra-corte').addEventListener('click', clicar);

  // o risco, com mouse, dedo ou S Pen (um dedo risca; pinça e dois dedos mexem na vista)
  const canvas = visualizador.renderer.domElement, svg = $('risco'), linha = svg.querySelector('polyline'), toques = new Set();
  let pontos = null, ponteiro = null;
  const cancelar = () => { pontos = null; ponteiro = null; svg.hidden = true; };
  canvas.addEventListener('pointerdown', (e) => {
    toques.add(e.pointerId);
    if (!estado.riscar.ativo || !estado.riscar.riscando || !estado.malha || estado.ocupado) return;
    if (toques.size > 1 || e.button !== 0) { cancelar(); return; }
    pontos = [[e.clientX, e.clientY]];
    ponteiro = e.pointerId;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pontos || e.pointerId !== ponteiro) return;
    // (a caneta manda vários pontos por quadro: todos entram, a curva sai mais lisa)
    for (const q of e.getCoalescedEvents ? e.getCoalescedEvents().concat(e) : [e]) {
      const [ux, uy] = pontos[pontos.length - 1];
      if (Math.hypot(q.clientX - ux, q.clientY - uy) >= 3) pontos.push([q.clientX, q.clientY]);
    }
    const r = $('area-3d').getBoundingClientRect();
    linha.setAttribute('points', pontos.map(([x, y]) => `${(x - r.left).toFixed(1)},${(y - r.top).toFixed(1)}`).join(' '));
    svg.hidden = false;
  });
  const soltar = (e) => {
    toques.delete(e.pointerId);
    if (!pontos || e.pointerId !== ponteiro) return;
    const lista = pontos;
    cancelar();
    if (e.type === 'pointerup' && lista.length >= 4) usarRisco(lista);
  };
  canvas.addEventListener('pointerup', soltar);
  canvas.addEventListener('pointercancel', soltar);
}
