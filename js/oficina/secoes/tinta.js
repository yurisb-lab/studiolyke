// Seção: modo Pintar (blocos 3.1 e 3.2) — pincel de cor, borracha, balde, espelho,
// conta-gotas e trocar cor direto na peça.
//
// Durante o traço a tela só ganha discos na cor do filamento (leve, serve no PC de 4 GB);
// a pintura de verdade (com a borda lisa) é calculada ao soltar e entra no histórico como
// um passo.

import * as armazenamento from '../../base/armazenamento.js';
import { corDoFilamento, rotuloFilamento, numFilamentos, todasAsPartes, filamentoDaParte } from '../../base/projeto.js';
import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import { carregarOperacoes } from '../operacoes.js';
import * as sel from '../nucleo/selecao.js';
import { alcancar, cantos, normalDe, pontoMaisPerto, referencia, refletir, toleranciaDoEspelho, trianguloParecido } from '../nucleo/tinta.js';
import { varinhaSuave } from '../nucleo/selecao-suave.js';
import { bytesDeHex, corNoPontoDoTriangulo, labDe } from '../../base/cor-suave.js';
import { corSimples } from '../../base/pintura.js';
import { ESTADO_MAXIMO } from '../../base/io/pintura-bambu.js';
import { caixaDoObjeto } from '../../base/placas.js';
import { renderizarTinta, renderizarBarraTinta, textoEspelho, usaEspelho } from '../ui/painel-tinta.js';
import { $, estado, visualizador, paineis } from '../estado.js';
import { refazerTelaSePreciso } from './abrir.js';
import { aplicarOperacao } from './historico.js';
import { sairDoCorte, objetoDoTriangulo } from './corte.js';
import { executarPesada } from './recortar.js';
import { ligarModoPecas } from './pecas.js';
import { ligarMedida, ocultosNaMalha } from './organizar.js';
import { MAXIMO_REMENDO } from './tela-pintada.js';
import { mudarMostrarPintura } from './exportar.js';
import {
  PINCEL_MIN, PINCEL_MAX, andarAte, contextoSelecao, desenhaNaPeca, distanciaAoTriangulo, esconderCursor, mostrarCursor, mostrarDestaque,
  pontoDaPeca, raioDoPincel, renderizarPainelSelecao, vistaSelecao,
} from './selecao.js';
import { sincronizar } from './abas.js';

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
  esquecerRegiao();
  o.ativo = !!ligar;
  if (ligar) Object.assign(o, { espelhoObjeto: 0, espelhoDesloca: 0 });
  if (ligar && o.trocarOnde === 'selecao' && !estado.sel.mascara) o.trocarOnde = 'modelo';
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
    await carregarOperacoes(['pincel-cor', 'balde-cor', 'trocar-cor']);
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
  // o conta-gotas devolve a ferramenta que estava em uso
  if (novas.ferramenta === 'gotas' && estado.tinta.ferramenta !== 'gotas') estado.tinta.antesDasGotas = estado.tinta.ferramenta;
  const o = Object.assign(estado.tinta, novas);
  o.tamanho = Math.round(Math.min(PINCEL_MAX, Math.max(PINCEL_MIN, Number(o.tamanho) || 4)) * 10) / 10;
  if (novas.espelhoEixo) o.espelhoDesloca = 0;
  if (novas.ferramenta) esconderCursor();
  esquecerRegiao();
  if (o.ativo) visualizador.modoLaco(desenhaNaPeca());
  const { ativo, filamento, espelho, espelhoDesloca, espelhoObjeto, antesDasGotas, ...guardar } = o; // o filamento e o espelho são de cada modelo
  if (guardar.ferramenta === 'gotas') guardar.ferramenta = antesDasGotas;
  armazenamento.gravar('preferencias', 'opcoesTinta', guardar).catch(() => {});
  renderizarPainelTinta();
}

export function mudarTamanhoTinta(sinal) {
  const d = estado.tinta.tamanho;
  mudarTinta({ tamanho: d + sinal * (d < 4 || (d === 4 && sinal < 0) ? 0.5 : d < 15 ? 1 : 2) });
}

export function renderizarPainelTinta() {
  sincronizar();
  const m = estado.malha;
  const dados = {
    opcoes: estado.tinta,
    temModelo: !!m,
    temSelecao: !!estado.sel.mascara,
    filamentos: m ? Array.from({ length: numFilamentos(m) }, (_, i) => ({ n: i + 1, cor: corDoFilamento(m, i + 1), rotulo: rotuloFilamento(m, i + 1) })).slice(0, 18) : [],
  };
  const plano = planoDoEspelho();
  dados.espelho = plano ? { max: Math.max(1, Math.round(plano.lado * 5) / 10) } : null;
  renderizarTinta($('conteudo-tinta'), dados);
  renderizarBarraTinta($('barra-tinta'), dados);
  desenharEspelho();
}

export function ligarPainelTinta() {
  const clique = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.tintaLigar !== undefined) ligarTinta(true);
    else if (d.tintaSair !== undefined) pararDePintar();
    else if (d.tintaFerramenta) mudarTinta({ ferramenta: d.tintaFerramenta });
    else if (d.tintaEspelho !== undefined) mudarTinta({ espelho: !estado.tinta.espelho });
    else if (d.tintaEixo) mudarTinta({ espelhoEixo: d.tintaEixo });
    else if (d.tintaMeio !== undefined) mudarTinta({ espelhoDesloca: 0 });
    else if (d.tintaAlcance) mudarTinta({ alcance: d.tintaAlcance });
    else if (d.tintaOnde) mudarTinta({ trocarOnde: d.tintaOnde });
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
    else if (id === 'tinta-espelho') mudarTinta({ espelho: checked });
    else if (id === 'tinta-desloca') mudarTinta({ espelhoDesloca: Number(value) });
    else if (id === 'tinta-visivel') mudarTinta({ soVisivel: checked });
    else if (id === 'tinta-angulo') mudarTinta({ angulo: Number(value) });
  });
  el.addEventListener('input', (e) => {
    const { id, value } = e.target;
    if (id === 'tinta-tamanho') $('tinta-tamanho-valor').textContent = `${Number(value).toLocaleString('pt-BR', { minimumFractionDigits: 1 })} mm`;
    else if (id === 'tinta-desloca') {
      estado.tinta.espelhoDesloca = Number(value);
      $('tinta-desloca-valor').textContent = textoEspelho(Number(value));
      desenharEspelho();
    } else if (id === 'tinta-angulo') $('tinta-angulo-valor').textContent = `${value}°`;
  });
  ligarTraco();
  ligarPreviaDoBalde();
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

// --- espelho (3.1c) ---------------------------------------------------------------

let caixaGuardada = null;
function caixaDoEspelho() {
  const m = estado.malha, io = Math.min(estado.tinta.espelhoObjeto, m.objetos.length - 1);
  const g = caixaGuardada, forma = formaAgora();
  if (!g || g.io !== io || g.indices !== m.indices || g.forma !== forma) caixaGuardada = { io, indices: m.indices, forma, caixa: caixaDoObjeto(m, io) };
  return caixaGuardada.caixa;
}

/** O plano do espelho agora ({ eixo, pos, lado (tamanho da peça nesse eixo), caixa, objeto }) ou null. */
function planoDoEspelho() {
  const o = estado.tinta, m = estado.malha;
  if (!o.ativo || !o.espelho || !usaEspelho(o.ferramenta) || !m || !m.objetos.length) return null;
  const caixa = caixaDoEspelho();
  const eixo = { x: 0, y: 1, z: 2 }[o.espelhoEixo] || 0;
  return {
    eixo, caixa, lado: caixa.max[eixo] - caixa.min[eixo], pos: (caixa.min[eixo] + caixa.max[eixo]) / 2 + o.espelhoDesloca,
    objeto: m.objetos[Math.min(o.espelhoObjeto, m.objetos.length - 1)], tol: toleranciaDoEspelho(caixa),
  };
}

function desenharEspelho() {
  const p = planoDoEspelho();
  if (!p) { visualizador.limparEspelho(); return; }
  const centro = p.caixa.min.map((x, e) => (x + p.caixa.max[e]) / 2);
  centro[p.eixo] = p.pos;
  visualizador.mostrarEspelho({ centro, eixo: p.eixo, lados: p.caixa.min.map((x, e) => (p.caixa.max[e] - x) * 1.12 + 2) });
}

/** O espelho acompanha a peça tocada (noutra peça, volta ao meio dela). */
function espelhoNaPeca(t) {
  const o = estado.tinta;
  if (!o.espelho) return null;
  const io = objetoDoTriangulo(t);
  if (io != null && io !== o.espelhoObjeto) {
    Object.assign(o, { espelhoObjeto: io, espelhoDesloca: 0 });
    renderizarPainelTinta();
  }
  return planoDoEspelho();
}

/** O triângulo do outro lado que corresponde ao ponto p (normal n), ou -1. */
function doOutroLado(plano, p, n) {
  const { primeiroTriangulo: t0, numTriangulos } = plano.objeto;
  return trianguloParecido(estado.malha, contextoSelecao(), t0, t0 + numTriangulos, refletir(plano, p), refletir({ eixo: plano.eixo, pos: 0 }, n), plano.tol);
}

const SEM_PAR = 'não tem superfície parecida';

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
  for (let i = h.posicao - 1; i >= 0; i--) if (!/^(selecao|pincel-cor|balde-cor|trocar-cor)$/.test(h.passos[i].tipo)) return h.passos[i].id;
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
  passar(q, r, achar, folga = Math.max(PERTO, r * 0.5)) {
    const m = estado.malha;
    let t = this.t >= 0 ? andarAte(m, this.ctx, this.t, q) : -1;
    let ligado = t >= 0 && !!this.antes;
    if (t < 0 || distanciaAoTriangulo(m, t, q) > folga) {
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
    this.ultimo = B;
    this.emendou = !!A;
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
    if (traco.ponta.t >= 0) passarNoEspelho(raio); else if (traco.outra) traco.outra.soltarDaPeca();
    mostrarCursor(x, y, ponto, raio);
  };
  /** O mesmo ponto, do outro lado do espelho. */
  const passarNoEspelho = (raio) => {
    const { ponta } = traco;
    if (traco.plano === undefined) {
      const plano = traco.plano = espelhoNaPeca(ponta.t);
      if (plano) {
        // do outro lado vale o que está virado para o olho refletido (a parte de trás de uma parede fina, não)
        const g = visualizador.grupoModelo.position, c = visualizador.camera.position;
        const olho = refletir(plano, [c.x - g.x, c.y - g.y, c.z - g.z]);
        const { ctx } = ponta;
        traco.outra = new Ponta(ctx, (t) => {
          const v = cantos(estado.malha, t), n = normalDe(estado.malha, t, ctx.sinal[ctx.parteDe[t]]);
          return n[0] * (olho[0] - v[0]) + n[1] * (olho[1] - v[1]) + n[2] * (olho[2] - v[2]) > 0;
        });
      }
    }
    const { plano, outra } = traco;
    if (!plano) return;
    if (!ponta.emendou) outra.soltarDaPeca();
    const p = [ponta.ultimo.x, ponta.ultimo.y, ponta.ultimo.z];
    if (outra.passar(refletir(plano, p), raio, () => doOutroLado(plano, p, ponta.ultimo.n), plano.tol)) traco.pares++;
    else traco.semPar++;
  };
  canvas.addEventListener('pointerdown', (e) => {
    toques.add(e.pointerId);
    if (!ativo()) return;
    if (toques.size > 1 || e.button !== 0) { largarTraco(); return; } // dois dedos mexem na vista
    const visivel = visiveisAgora();
    traco = { id: e.pointerId, ponta: new Ponta(contextoSelecao(), (t) => !!visivel[t]), x: e.clientX, y: e.clientY, plano: undefined, outra: null, pares: 0, semPar: 0 };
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
    const { ponta, outra, pares, semPar } = traco;
    if (e.pointerType === 'touch') esconderCursor();
    if (e.type === 'pointerup' && ponta.pontos.length) {
      pintarTraco(ponta, pares ? outra : null);
      if (semPar) avisar(pares ? `Espelho: em parte do traço o outro lado ${SEM_PAR}; ali pintei só o lado tocado.` : `Espelho: o outro lado ${SEM_PAR} ali. Pintei só o lado tocado.`, 'aviso', 4500);
    }
    largarTraco();
  };
  canvas.addEventListener('pointerup', soltar);
  canvas.addEventListener('pointercancel', soltar);
  canvas.addEventListener('pointerleave', (e) => { if (estado.tinta.ativo && !traco && e.pointerType !== 'touch') esconderCursor(); });
}

// --- balde (3.1b) ---------------------------------------------------------------

let regiaoVista = null; // a região destacada embaixo do ponteiro (serve para o toque logo depois)
let esperandoRegiao = 0;

function esquecerRegiao() {
  clearTimeout(esperandoRegiao);
  if (!regiaoVista) return;
  regiaoVista = null;
  mostrarDestaque();
}

/** A região que o balde enche no ponto da tela: { alvo, suave, posicao } ou null (fora da peça). */
function regiaoNoPonto(x, y) {
  const m = estado.malha, o = estado.tinta;
  const { origem, direcao } = visualizador.raio(x, y);
  const a = sel.raioNaMalha(m, origem, direcao, ocultosNaMalha());
  if (!a) return null;
  const v = regiaoVista;
  if (v && v.posicao === estado.historico.posicao && v.malha === m && v.alvo[a.triangulo] === sel.INTEIRO) return v;
  const r = { ...regiaoDoBalde(a.triangulo, a.ponto, o), malha: m, posicao: estado.historico.posicao, espelho: false, semPar: false };
  const plano = espelhoNaPeca(a.triangulo);
  if (plano && !(r.alvo[a.triangulo] === sel.INTEIRO && ehIgualDoOutroLado(plano, a, r.alvo))) {
    const ctx = contextoSelecao();
    const t = doOutroLado(plano, a.ponto, normalDe(m, a.triangulo, ctx.sinal[ctx.parteDe[a.triangulo]]));
    if (t < 0) r.semPar = true;
    else {
      const outra = regiaoDoBalde(t, pontoMaisPerto(m, t, refletir(plano, a.ponto)), o);
      Object.assign(r, { alvo: sel.combinar(r.alvo, outra.alvo, 'somar', m), suave: r.suave || outra.suave, espelho: true });
    }
  }
  return r;
}

/** A região tocada já passa pelo outro lado (a barriga, a peça solta inteira)? */
function ehIgualDoOutroLado(plano, a, alvo) {
  const ctx = contextoSelecao();
  const t = doOutroLado(plano, a.ponto, normalDe(estado.malha, a.triangulo, ctx.sinal[ctx.parteDe[a.triangulo]]));
  return t >= 0 && alvo[t] === sel.INTEIRO;
}

function regiaoDoBalde(t, ponto, o) {
  const m = estado.malha, ctx = contextoSelecao();
  const visivel = o.soVisivel && o.alcance !== 'solta' ? visiveisAgora() : null;
  if (o.alcance === 'solta') return { alvo: sel.varinha(m, ctx, t, { modo: 'casca' }), suave: false };
  if (o.alcance === 'quina') return { alvo: sel.varinha(m, ctx, t, { modo: 'angulo', angulo: o.angulo, visivel }), suave: false };
  // modelo colorido, num lugar ainda sem pintura: a cor do modelo, com a tolerância da varinha
  if (m.corSuave && !(m.pinturaCor && corSimples(m.pinturaCor, t) !== 0)) {
    const rgb = corNoPontoDoTriangulo(m.corSuave, m.posicoes, m.indices, t, ...ponto, [0, 0, 0]);
    return { alvo: varinhaSuave(m, ctx, t, rgb, { tolerancia: estado.sel.opcoes.tolerancia, contiguo: true, visivel }), suave: true };
  }
  return { alvo: sel.varinha(m, ctx, t, { modo: 'cor', cor: sel.corNoPonto(m, ctx, t, ponto), contiguo: true, visivel }), suave: false };
}

/** Toque com o balde: enche a região. Devolve true se acertou a peça. */
export async function usarBalde({ x, y }) {
  if (!estado.malha || estado.ocupado || !estado.tinta.ativo) return false;
  const o = estado.tinta;
  const r = regiaoNoPonto(x, y);
  esquecerRegiao();
  if (!r) return false;
  if (r.semPar) avisar(`Espelho: o outro lado ${SEM_PAR} ali. Pintei só o lado tocado.`, 'aviso', 4500);
  const alvo = sel.compactar(r.alvo);
  if (r.suave) {
    // a cor do modelo muda no meio dos triângulos: a superfície é dividida na linha da cor (no worker)
    const p = await executarPesada('pintar', { selecao: alvo, filamento: o.filamento, nome: 'com o balde' }, 'Pintando…');
    if (p && p.erro) avisar(p.erro, 'erro', 0);
    return true;
  }
  aplicarPintura('balde-cor', { alvo, filamento: o.filamento, alcance: o.alcance, ...(r.espelho ? { espelho: true } : {}) });
  return true;
}

// --- conta-gotas (3.2a) -----------------------------------------------------------

/** O toque no modo Pintar (o pincel e a borracha já pintaram no próprio traço). */
export function tocarNaTinta(t) {
  const f = estado.tinta.ferramenta;
  if (f === 'balde') return usarBalde(t);
  if (f === 'trocar') return usarTrocar(t);
  if (f === 'gotas') return usarContaGotas(t);
  return false;
}

/** Pega a cor tocada e volta para a ferramenta de antes. Devolve true se acertou a peça. */
export function usarContaGotas({ x, y }) {
  const m = estado.malha, o = estado.tinta;
  if (!m || estado.ocupado || !o.ativo) return false;
  const { origem, direcao } = visualizador.raio(x, y);
  const a = sel.raioNaMalha(m, origem, direcao, ocultosNaMalha());
  if (!a) return false;
  let F, texto;
  if (mostraCorDoModelo(a.triangulo, a.ponto)) {
    F = filamentoMaisParecido(corNoPontoDoTriangulo(m.corSuave, m.posicoes, m.indices, a.triangulo, ...a.ponto, [0, 0, 0]));
    texto = `Aqui é a cor do modelo, que não é filamento. Escolhi o mais parecido: filamento ${rotuloFilamento(m, F)}.`;
  } else {
    F = sel.corNoPonto(m, contextoSelecao(), a.triangulo, a.ponto);
    texto = `Peguei o filamento ${rotuloFilamento(m, F)}.`;
  }
  if (F > ESTADO_MAXIMO) {
    avisar(`Essa peça usa o filamento ${F}, e a pintura do Bambu vai só até o ${ESTADO_MAXIMO}.`, 'aviso');
    return true;
  }
  const antes = o.antesDasGotas;
  mudarTinta({ filamento: F, ferramenta: antes && antes !== 'gotas' && antes !== 'borracha' ? antes : 'pincel' });
  avisar(texto, 'ok', 2500);
  return true;
}

/** Neste ponto a tela mostra a cor do modelo colorido (e não a de um filamento)? */
function mostraCorDoModelo(t, ponto) {
  const m = estado.malha;
  if (!m.corSuave) return false;
  const { parte, objeto } = todasAsPartes(m)[contextoSelecao().parteDe[t]];
  const corpo = filamentoDaParte(parte, objeto);
  if (m.filamentos && m.filamentos[corpo - 1] && m.filamentos[corpo - 1].definido) return false;
  return !(m.pinturaCor && corSimples(m.pinturaCor, t) !== 0) || (sel.corNoPonto(m, contextoSelecao(), t, ponto) === corpo && corSimples(m.pinturaCor, t) !== corpo);
}

function filamentoMaisParecido(rgb) {
  const m = estado.malha, alvo = labDe(...rgb);
  let melhor = 1, dm = Infinity;
  for (let n = 1; n <= Math.min(ESTADO_MAXIMO, numFilamentos(m)); n++) {
    const c = labDe(...bytesDeHex(corDoFilamento(m, n)));
    const d = Math.hypot(c[0] - alvo[0], c[1] - alvo[1], c[2] - alvo[2]);
    if (d < dm) { dm = d; melhor = n; }
  }
  return melhor;
}

// --- trocar cor (3.2b) ------------------------------------------------------------

/**
 * O que a troca alcança no ponto da tela: { alvo, suave, de (filamento, 0 = cor do modelo),
 * partes, nome, malha, posicao }, ou null (fora da peça).
 */
function trocaNoPonto(x, y) {
  const m = estado.malha, o = estado.tinta, ctx = contextoSelecao();
  const { origem, direcao } = visualizador.raio(x, y);
  const a = sel.raioNaMalha(m, origem, direcao, ocultosNaMalha());
  if (!a) return null;
  const io = objetoDoTriangulo(a.triangulo);
  const suave = mostraCorDoModelo(a.triangulo, a.ponto);
  const de = suave ? 0 : sel.corNoPonto(m, ctx, a.triangulo, a.ponto);
  const v = regiaoVista;
  if (v && !suave && v.de === de && v.posicao === estado.historico.posicao && v.malha === m && (o.trocarOnde !== 'peca' || v.objeto === io)) return v;
  // as peças que entram: a tocada ou todas as que aparecem
  const partes = [];
  todasAsPartes(m).forEach(({ indiceObjeto }, k) => {
    if (!estado.ocultos.has(indiceObjeto) && (o.trocarOnde !== 'peca' || indiceObjeto === io)) partes.push(k);
  });
  let alvo;
  if (suave) {
    const rgb = corNoPontoDoTriangulo(m.corSuave, m.posicoes, m.indices, a.triangulo, ...a.ponto, [0, 0, 0]);
    alvo = varinhaSuave(m, ctx, a.triangulo, rgb, { tolerancia: estado.sel.opcoes.tolerancia, contiguo: false });
  } else {
    alvo = sel.varinha(m, ctx, a.triangulo, { modo: 'cor', cor: de, contiguo: false });
    if (m.corSuave) semCorDoModelo(alvo);
  }
  const entra = new Set(partes);
  for (let t = 0; t < alvo.length; t++) if (alvo[t] && !entra.has(ctx.parteDe[t])) alvo[t] = 0;
  if (o.trocarOnde === 'selecao' && estado.sel.mascara) {
    alvo = sel.combinar(alvo, sel.inverter(sel.arredondarSuave(m, estado.sel.mascara)), 'tirar', m);
  }
  const nome = o.trocarOnde === 'peca' ? m.objetos[io].nome || 'uma peça' : estado.ocultos.size ? 'peças visíveis' : null;
  return { alvo, suave, de, partes, nome, objeto: io, malha: m, posicao: estado.historico.posicao };
}

/** No modelo colorido, o corpo sem pintura mostra a cor do modelo: não conta como filamento. */
function semCorDoModelo(alvo) {
  const m = estado.malha, ctx = contextoSelecao();
  const doModelo = todasAsPartes(m).map(({ parte, objeto }) => {
    const f = m.filamentos && m.filamentos[filamentoDaParte(parte, objeto) - 1];
    return !(f && f.definido);
  });
  for (let t = 0; t < alvo.length; t++) if (alvo[t] && doModelo[ctx.parteDe[t]] && !(m.pinturaCor && corSimples(m.pinturaCor, t) !== 0)) alvo[t] = 0;
}

/** Toque com o Trocar cor: a cor tocada vira o filamento escolhido. */
export async function usarTrocar({ x, y }) {
  const o = estado.tinta;
  if (!estado.malha || estado.ocupado || !o.ativo) return false;
  const naSelecao = o.trocarOnde === 'selecao';
  if (naSelecao && !estado.sel.mascara) {
    avisar('Não há seleção. Selecione a região antes, ou escolha "Modelo todo" ou "Só esta peça".', 'aviso', 4500);
    return false;
  }
  const r = trocaNoPonto(x, y);
  esquecerRegiao();
  if (!r) return false;
  const para = o.filamento;
  if (r.de === para) { avisar(`Essa cor já é o filamento ${para}. Escolha outro filamento para trocar.`, 'aviso'); return true; }
  if (sel.vazia(r.alvo)) { avisar('Essa cor não aparece dentro da seleção.', 'aviso'); return true; }
  if (r.suave) {
    const p = await executarPesada('pintar', { selecao: sel.compactar(r.alvo), filamento: para, nome: 'uma cor do modelo' }, 'Trocando a cor…');
    if (p && p.erro) avisar(p.erro, 'erro', 0);
    return true;
  }
  const antes = estado.historico.posicao;
  if (naSelecao) aplicarPintura('balde-cor', { alvo: sel.compactar(r.alvo), filamento: para, alcance: 'selecao' });
  else aplicarPintura('trocar-cor', { de: r.de, para, partes: r.partes, nome: r.nome });
  if (estado.historico.posicao === antes) return true;
  selecaoAcompanha(r.alvo, r.de, para);
  avisar(`Filamento ${r.de} trocado pelo ${para}${naSelecao ? ' na seleção' : r.nome ? ` em ${r.nome}` : ''}. Ctrl+Z desfaz.`, 'ok', 2500);
  return true;
}

/** A seleção guarda pedaços pela cor deles: onde a cor mudou, ela muda junto. */
function selecaoAcompanha(alvo, de, para) {
  const s = estado.sel.mascara;
  if (!s) return;
  for (let t = 0; t < s.length; t++) {
    if (!alvo[t]) continue;
    if (s[t] === de) s[t] = para;
    else if (s[t] === sel.MENOS + de) s[t] = sel.MENOS + para;
  }
}

/** Mouse ou caneta parando sobre a peça: mostra a região antes de pintar. */
function ligarPreviaDoBalde() {
  const canvas = visualizador.renderer.domElement;
  const ativo = () => estado.tinta.ativo && (estado.tinta.ferramenta === 'balde' || estado.tinta.ferramenta === 'trocar') && estado.malha && !estado.ocupado;
  canvas.addEventListener('pointermove', (e) => {
    clearTimeout(esperandoRegiao);
    if (!ativo() || e.pointerType === 'touch' || e.buttons) return;
    const { clientX, clientY } = e;
    esperandoRegiao = setTimeout(() => {
      if (!ativo()) return;
      const r = estado.tinta.ferramenta === 'trocar' ? trocaNoPonto(clientX, clientY) : regiaoNoPonto(clientX, clientY);
      if (r === regiaoVista) return;
      if (!r) { esquecerRegiao(); return; }
      regiaoVista = r;
      visualizador.mostrarSelecao(sel.destaque(estado.malha, contextoSelecao(), r.alvo, estado.tela), corDoFilamento(estado.malha, estado.tinta.filamento));
    }, 60);
  });
  canvas.addEventListener('pointerleave', () => { if (estado.tinta.ativo) esquecerRegiao(); });
}

function pintarTraco(ponta, outra) {
  const m = estado.malha, o = estado.tinta;
  if (outra) {
    for (let t = 0; t < ponta.alvo.length; t++) if (outra.alvo[t]) ponta.alvo[t] = outra.alvo[t];
    ponta.pontos.push(...outra.pontos);
  }
  const alvo = sel.compactar(ponta.alvo);
  if (!alvo) return;
  aplicarPintura('pincel-cor', {
    alvo, pontos: Float32Array.from(ponta.pontos), filamento: o.ferramenta === 'borracha' ? 0 : o.filamento, ref: referencia(m, ponta.alvo),
    ...(outra ? { espelho: true } : {}),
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
