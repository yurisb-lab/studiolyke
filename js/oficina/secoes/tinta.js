// Seção: modo Pintar (bloco 3.1) — pincel de cor e borracha direto na peça.
//
// Durante o traço a tela só ganha discos na cor do filamento (leve, serve no PC de 4 GB);
// a pintura de verdade (com a borda lisa) é calculada ao soltar e entra no histórico como
// um passo.

import * as armazenamento from '../../base/armazenamento.js';
import { corDoFilamento, rotuloFilamento, numFilamentos, todasAsPartes, filamentoDaParte } from '../../base/projeto.js';
import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import { carregarOperacoes } from '../operacoes.js';
import * as sel from '../nucleo/selecao.js';
import { alcancar, normalDe, pontoMaisPerto, referencia } from '../nucleo/tinta.js';
import { renderizarTinta, renderizarBarraTinta } from '../ui/painel-tinta.js';
import { $, estado, visualizador, paineis } from '../estado.js';
import { refazerTelaSePreciso } from './abrir.js';
import { aplicarOperacao } from './historico.js';
import { sairDoCorte } from './corte.js';
import { ligarModoPecas } from './pecas.js';
import { ligarMedida, ocultosNaMalha } from './organizar.js';
import { MAXIMO_REMENDO } from './tela-pintada.js';
import { mudarMostrarPintura } from './exportar.js';
import {
  PINCEL_MIN, PINCEL_MAX, andarAte, contextoSelecao, desenhaNaPeca, distanciaAoTriangulo, esconderCursor, mostrarCursor, mostrarDestaque,
  pontoDaPeca, raioDoPincel, renderizarPainelSelecao, vistaSelecao,
} from './selecao.js';

const PERTO = 0.5; // mm: o ponto da tela (malha leve) pode ficar um pouco fora da malha completa

let traco = null;

/** Um traço está sendo desenhado agora? (o "segurar" não abre o menu) */
export const pintandoAgora = () => !!traco;

/** Liga ou desliga o modo Pintar. */
export async function ligarTinta(ligar = true) {
  const o = estado.tinta;
  if (ligar && (!estado.malha || estado.ocupado)) return;
  if (ligar && estado.conserto.previa) { avisar('Aplique ou cancele o conserto antes de pintar.', 'aviso', 3000); return; }
  if (!ligar && !o.ativo) return;
  if (ligar) {
    if (estado.corte.ativo) sairDoCorte();
    if (estado.pecas.ativo) ligarModoPecas(false);
    if (estado.medida.ativo) ligarMedida(false);
    if (!o.filamento || o.filamento > numFilamentos(estado.malha)) o.filamento = filamentoSugerido(estado.malha);
  }
  largarTraco();
  o.ativo = !!ligar;
  esconderCursor();
  visualizador.modoLaco(!estado.corte.ativo && !estado.pecas.ativo && !estado.medida.ativo && desenhaNaPeca());
  mostrarDestaque();
  renderizarPainelTinta();
  renderizarPainelSelecao();
  if (!ligar) return;
  if (modoGaveta()) paineis.fechar();
  if (!estado.mostrarPintura) mudarMostrarPintura(true);
  avisar('Pintar: escolha o filamento e passe na peça. Dois dedos (ou o botão direito) mexem na vista.', 'info', 3500);
  try {
    await carregarOperacoes(['pincel-cor']);
  } catch (erro) {
    avisar(`Não consegui carregar o pincel (${erro.message}). Confira a internet e tente de novo.`, 'erro');
    ligarTinta(false);
  }
}

/** O primeiro filamento que não é o do corpo (pintar com a cor da peça não aparece). */
function filamentoSugerido(m) {
  const corpo = new Set(todasAsPartes(m).map(({ parte, objeto }) => filamentoDaParte(parte, objeto)));
  for (let n = 1; n <= numFilamentos(m); n++) if (!corpo.has(n)) return n;
  return 1;
}

export function mudarTinta(novas) {
  const o = Object.assign(estado.tinta, novas);
  o.tamanho = Math.round(Math.min(PINCEL_MAX, Math.max(PINCEL_MIN, Number(o.tamanho) || 4)) * 10) / 10;
  if (novas.ferramenta) esconderCursor();
  if (o.ativo) visualizador.modoLaco(desenhaNaPeca());
  const { ativo, filamento, ...guardar } = o; // o filamento é de cada modelo
  armazenamento.gravar('preferencias', 'opcoesTinta', guardar).catch(() => {});
  renderizarPainelTinta();
}

export function mudarTamanhoTinta(sinal) {
  const d = estado.tinta.tamanho;
  mudarTinta({ tamanho: d + sinal * (d < 4 || (d === 4 && sinal < 0) ? 0.5 : d < 15 ? 1 : 2) });
}

export function renderizarPainelTinta() {
  const m = estado.malha;
  const dados = {
    opcoes: estado.tinta,
    temModelo: !!m,
    filamentos: m ? Array.from({ length: numFilamentos(m) }, (_, i) => ({ n: i + 1, cor: corDoFilamento(m, i + 1), rotulo: rotuloFilamento(m, i + 1) })).slice(0, 18) : [],
  };
  renderizarTinta($('conteudo-tinta'), dados);
  renderizarBarraTinta($('barra-tinta'), dados);
}

export function ligarPainelTinta() {
  const clique = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.tintaLigar !== undefined) ligarTinta(true);
    else if (d.tintaSair !== undefined) pararDePintar();
    else if (d.tintaFerramenta) mudarTinta({ ferramenta: d.tintaFerramenta });
    else if (d.tintaFilamento) mudarTinta({ filamento: Number(d.tintaFilamento) });
    else if (d.tintaTamanho) mudarTamanhoTinta(Number(d.tintaTamanho));
  };
  const el = $('conteudo-tinta');
  el.addEventListener('click', clique);
  $('barra-tinta').addEventListener('click', clique);
  el.addEventListener('change', (e) => {
    const { id, value, checked } = e.target;
    if (id === 'tinta-tamanho') mudarTinta({ tamanho: Number(value) });
    else if (id === 'tinta-quinas') mudarTinta({ quinas: checked });
    else if (id === 'tinta-angulo') mudarTinta({ angulo: Number(value) });
  });
  el.addEventListener('input', (e) => {
    const { id, value } = e.target;
    if (id === 'tinta-tamanho') $('tinta-tamanho-valor').textContent = `${Number(value).toLocaleString('pt-BR', { minimumFractionDigits: 1 })} mm`;
    else if (id === 'tinta-angulo') $('tinta-angulo-valor').textContent = `${value}°`;
  });
  ligarTraco();
}

/** O botão de sair: aproveita para refazer a malha leve com a pintura nova dentro dela. */
async function pararDePintar() {
  await ligarTinta(false);
  if (estado.remendo) await refazerComCalma();
}

async function refazerComCalma() {
  if (estado.ocupado || !estado.malha) return;
  estado.ocupado = true;
  try { await refazerTelaSePreciso(true); } finally { estado.ocupado = false; }
}

// --- o traço --------------------------------------------------------------------

function largarTraco() {
  if (!traco) return;
  traco = null;
  visualizador.limparPreviaTinta();
}

let visivelGuardado = null;
/** Triângulos visíveis: o mesmo mapa serve enquanto a câmera e as peças não mudam. */
export function visiveisAgora() {
  const m = estado.malha, ctx = contextoSelecao();
  const cam = visualizador.camera;
  const chave = [...cam.position.toArray(), ...cam.quaternion.toArray(), cam.zoom, ...visualizador.grupoModelo.position.toArray(), innerWidth, innerHeight, [...estado.ocultos].join(',')].join('|');
  const v = visivelGuardado;
  if (v && v.chave === chave && v.indices === m.indices && v.passo === formaAgora()) return v.mapa;
  const mapa = sel.visiveis(m, ctx, vistaSelecao());
  visivelGuardado = { chave, indices: m.indices, passo: formaAgora(), mapa };
  return mapa;
}

/** O último passo que pode ter mudado o lugar ou a forma das peças. */
function formaAgora() {
  const h = estado.historico;
  for (let i = h.posicao - 1; i >= 0; i--) if (!/^(selecao|pincel-cor|balde-cor)$/.test(h.passos[i].tipo)) return h.passos[i].id;
  return 0;
}

/** Cor da prévia: a do filamento, ou a da peça tocada (borracha). */
function corDaPrevia(t, ctx) {
  const m = estado.malha, o = estado.tinta;
  if (o.ferramenta !== 'borracha') return corDoFilamento(m, o.filamento);
  const { parte, objeto } = todasAsPartes(m)[ctx.parteDe[t]];
  return corDoFilamento(m, filamentoDaParte(parte, objeto));
}

/** Uma ponta do traço: anda pela peça, marca o que alcança e guarda os pontos. */
class Ponta {
  constructor(ctx, aceitaVisivel) {
    const m = estado.malha;
    this.ctx = ctx;
    this.visivel = aceitaVisivel;
    this.alvo = new Uint8Array(m.indices.length / 3);
    this.marca = new Uint32Array(this.alvo.length);
    this.carimbo = 0;
    this.pontos = [];
    this.t = -1; // triângulo do último ponto
    this.antes = null; // último ponto { x, y, z, r, n }
    this.regiao = null; // grudar nas quinas: a face onde o traço começou
  }

  soltarDaPeca() { this.antes = null; this.t = -1; }

  /** Passa pelo ponto q (mm) com o raio r. achar() dá o triângulo quando não dá para andar até lá. */
  passar(q, r, achar) {
    const m = estado.malha;
    let t = this.t >= 0 ? andarAte(m, this.ctx, this.t, q) : -1;
    let ligado = t >= 0 && !!this.antes;
    if (t < 0 || distanciaAoTriangulo(m, t, q) > Math.max(PERTO, r * 0.5)) {
      t = achar();
      ligado = false; // pulou para outra parte da peça: começa outra linha
    }
    if (t < 0) { this.soltarDaPeca(); return false; }
    if (!this.regiao && estado.tinta.quinas) {
      this.regiao = sel.varinha(m, this.ctx, t, { modo: 'angulo', angulo: estado.tinta.angulo });
    }
    const p = pontoMaisPerto(m, t, q);
    const B = { x: p[0], y: p[1], z: p[2], r, n: normalDe(m, t, this.ctx.sinal[this.ctx.parteDe[t]]) };
    const A = ligado ? this.antes : null;
    const { visivel, regiao } = this;
    const achados = alcancar(m, this.ctx.viz, this.alvo, A ? [t, this.t] : [t], A, B, {
      aceita: (x) => visivel(x) && (!regiao || !!regiao[x]),
      atravessa: () => true, // o canto escondido não corta o traço no meio
      marca: this.marca, carimbo: ++this.carimbo,
    });
    this.t = t;
    // pontos quase iguais não acrescentam nada à receita
    if (!A || Math.hypot(B.x - A.x, B.y - A.y, B.z - A.z) > r * 0.05 || Math.abs(B.r - A.r) > r * 0.05) {
      this.pontos.push(B.x, B.y, B.z, A ? r : -r);
      this.previa(A, B, achados.length > 0);
      this.antes = B;
    }
    return true;
  }

  /** Discos na tela, encostados um no outro. */
  previa(A, B, pintou) {
    if (!pintou) return;
    const L = A ? Math.hypot(B.x - A.x, B.y - A.y, B.z - A.z) : 0;
    const n = A ? Math.min(24, Math.max(1, Math.ceil(L / Math.max(0.05, B.r * 0.35)))) : 1;
    for (let k = 1; k <= n; k++) {
      const u = A ? k / n : 1, v = (a, b) => (A ? a + (b - a) * u : b);
      const p = A ? [v(A.x, B.x), v(A.y, B.y), v(A.z, B.z)] : [B.x, B.y, B.z];
      visualizador.somarPreviaTinta(p, B.n, A ? v(A.r, B.r) : B.r);
    }
  }
}

function ligarTraco() {
  const canvas = visualizador.renderer.domElement;
  const toques = new Set();
  const ativo = () => estado.tinta.ativo && desenhaNaPeca() && estado.malha && !estado.ocupado && !estado.conserto.previa;
  const passar = (x, y, e) => {
    const ponto = pontoDaPeca(x, y);
    if (!ponto) { traco.ponta.soltarDaPeca(); return; }
    const raio = raioDoPincel(e, estado.tinta.tamanho);
    traco.ponta.passar(ponto, raio, () => {
      const { origem, direcao } = visualizador.raio(x, y);
      const a = sel.raioNaMalha(estado.malha, origem, direcao, ocultosNaMalha());
      if (a && !visualizador.previaTinta) visualizador.comecarPreviaTinta(corDaPrevia(a.triangulo, traco.ponta.ctx));
      return a ? a.triangulo : -1;
    });
    mostrarCursor(x, y, ponto, raio);
  };
  canvas.addEventListener('pointerdown', (e) => {
    toques.add(e.pointerId);
    if (!ativo()) return;
    if (toques.size > 1 || e.button !== 0) { largarTraco(); return; } // dois dedos mexem na vista
    const visivel = visiveisAgora();
    traco = { id: e.pointerId, ponta: new Ponta(contextoSelecao(), (t) => !!visivel[t]), x: e.clientX, y: e.clientY };
    passar(e.clientX, e.clientY, e);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (traco && e.pointerId === traco.id) {
      const dx = e.clientX - traco.x, dy = e.clientY - traco.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 2) return;
      const passos = Math.min(6, Math.max(1, Math.ceil(dist / 12)));
      for (let k = 1; k <= passos; k++) passar(traco.x + (dx * k) / passos, traco.y + (dy * k) / passos, e);
      traco.x = e.clientX; traco.y = e.clientY;
      return;
    }
    if (!estado.tinta.ativo) return;
    // caneta no ar ou mouse: mostra o tamanho do pincel
    if (!ativo() || e.pointerType === 'touch' || toques.size) { esconderCursor(); return; }
    const ponto = pontoDaPeca(e.clientX, e.clientY);
    if (ponto) mostrarCursor(e.clientX, e.clientY, ponto, raioDoPincel(e, estado.tinta.tamanho)); else esconderCursor();
  });
  const soltar = (e) => {
    toques.delete(e.pointerId);
    if (!traco || e.pointerId !== traco.id) return;
    const { ponta } = traco;
    if (e.pointerType === 'touch') esconderCursor();
    if (e.type === 'pointerup' && ponta.pontos.length) pintarTraco(ponta);
    largarTraco();
  };
  canvas.addEventListener('pointerup', soltar);
  canvas.addEventListener('pointercancel', soltar);
  canvas.addEventListener('pointerleave', (e) => { if (estado.tinta.ativo && !traco && e.pointerType !== 'touch') esconderCursor(); });
}

function pintarTraco(ponta) {
  const m = estado.malha, o = estado.tinta;
  const alvo = sel.compactar(ponta.alvo);
  if (!alvo) return;
  aplicarPintura('pincel-cor', {
    alvo, pontos: Float32Array.from(ponta.pontos), filamento: o.ferramenta === 'borracha' ? 0 : o.filamento, ref: referencia(m, ponta.alvo),
  });
}

function aplicarPintura(tipo, params) {
  try {
    aplicarOperacao(tipo, params);
  } catch (erro) {
    console.error(erro);
    avisar(`Não consegui pintar: ${erro.message}`, 'erro');
    return;
  }
  if (estado.remendo && estado.remendo.pedacos > MAXIMO_REMENDO) refazerComCalma();
}
