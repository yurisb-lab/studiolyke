// Seção: conectores do corte (etapa 2.1b). Depois de cada corte, o painel mostra a
// face cortada com os conectores numerados. Mudar o tipo, o tamanho, o lugar (arrastar),
// girar, tirar ou pôr um conector vira a lista "conectores" na receita do corte, no
// histórico: o app refaz o corte com ela (nada de cópia do modelo).

import { baseDoPlano } from '../nucleo/membrana.js';
import {
  normalizarConector, paraReceita, problemaNoPlano, encostam, naRegiao, distanciaABorda,
  COMPRIMENTO_BISCOITO, COMPRIMENTO_FIO, DIAMETRO_PINO, DIAMETRO_IMA, ALTURA_IMA, corteTemConector, receitaNoTamanho,
  folgaDaReceita,
} from '../nucleo/encaixes.js';
import { PINO_PADRAO, BISCOITO_PADRAO, COMPRIMENTOS_BISCOITO, IMA_PADRAO, TAMANHOS_IMA, COMPRIMENTOS_FIO } from '../padroes.js';
import { renderizarEncaixes, vistaDaFace } from '../ui/painel-encaixes.js';
import { avisar } from '../../base/ui/paineis.js';
import { $, estado } from '../estado.js';
import { editarPasso } from './historico.js';

const GRAU = Math.PI / 180;

/** O último corte do modelo (passo do histórico com o painel): { i, passo } ou null. */
export function ultimoCorte() {
  const h = estado.historico;
  if (!estado.malha || !h) return null;
  for (let i = h.posicao - 1; i >= 0; i--) {
    const p = h.passos[i];
    if (p.tipo === 'cortar' && !p.params.descartar) return p.painel && !p.params.curva ? { i, passo: p } : null; // (os pinos do corte curvo mudam no lápis dele)
  }
  return null;
}

export function renderizarPainelEncaixes() {
  const el = $('conteudo-encaixes');
  if (!el || arrastando) return;
  const u = ultimoCorte();
  const e = estado.encaixes;
  if (u && e.passoId !== u.passo.id) { e.passoId = u.passo.id; e.escolhido = null; e.plano = 0; }
  renderizarEncaixes(el, { painel: u ? u.passo.painel : null, plano: e.plano, escolhido: e.escolhido, base: baseDoPlano, ocupado: estado.ocupado });
}

// ---------------------------------------------------------------------------
// mudar a lista e refazer o corte

/** A lista atual do corte (no formato da receita), para mudar. */
function listaAtual(u) {
  return u.passo.painel.conectores.map((c) => paraReceita(c));
}

const folgaDoCorte = folgaDaReceita;

/** Refaz o corte com a lista nova (ou automático, com lista = null). */
async function aplicarLista(u, lista, escolhido = estado.encaixes.escolhido) {
  if (estado.ocupado) return false;
  estado.encaixes.escolhido = escolhido;
  // conector posto à mão num corte que pediu emenda com perfil (e cortou reto): vale o conector
  const semEmenda = lista && u.passo.params.emenda ? { emenda: undefined } : {};
  const ok = await editarPasso(u.i, { conectores: lista ? lista.map((c) => paraReceita(normalizarConector(c, folgaDoCorte(u.passo.params)))) : undefined, ...semEmenda }, { avisarOk: false });
  if (ok) {
    const p = u.passo.painel;
    const ruins = p ? p.conectores.filter((c) => !c.cabe) : [];
    avisar(lista
      ? `Corte refeito com ${lista.length === 1 ? '1 conector' : `${lista.length} conectores`}${ruins.length ? ` (${ruins.length} não ${ruins.length === 1 ? 'coube' : 'couberam'}: veja em vermelho)` : ''}.`
      : 'Corte refeito com os conectores automáticos.', ruins.length ? 'aviso' : 'ok', 6000);
  }
  return ok;
}

/** Muda o conector n (função que recebe a cópia e devolve a nova; null = tirar). */
function mudarConector(n, mudar) {
  const u = ultimoCorte();
  if (!u) return;
  const lista = listaAtual(u);
  const k = u.passo.painel.conectores.findIndex((c) => c.n === n);
  if (k < 0) return;
  const novo = mudar({ ...lista[k] });
  if (novo) lista[k] = novo; else lista.splice(k, 1);
  // os números são a posição na lista
  const escolhido = novo ? k + 1 : null;
  return aplicarLista(u, lista, escolhido);
}

// ---------------------------------------------------------------------------
// mudar o tamanho de peças cortadas (etapa 2.1c)

// passos que podem vir depois do corte sem mudar quais objetos saíram dele
const DEPOIS_DO_CORTE = new Set(['selecao', 'transformar', 'renomear', 'filamento']);
const fmtPct = (f) => (f * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/**
 * O que fazer ao mudar o tamanho (fatores [fx, fy, fz]) dos objetos da lista:
 * { refazer: { u, f } } = refazer o corte no tamanho novo; { aviso } = escalar como
 * sempre, mas avisar; null = escalar como sempre (não tem a ver com corte com conector).
 */
export function tamanhoNoCorte(lista, fatores) {
  const u = ultimoCorte();
  if (!u || !corteTemConector(u.passo.params)) return null;
  const p = u.passo.painel;
  if (!p || !Array.isArray(p.saida) || !Array.isArray(p.objetos) || !p.objetos.length) return null;
  const h = estado.historico;
  for (let i = u.i + 1; i < h.posicao; i++) {
    const q = h.passos[i];
    if (!DEPOIS_DO_CORTE.has(q.tipo) || (q.tipo === 'transformar' && ['tamanho', 'caber'].includes(q.params.acao))) return null;
  }
  const saida = new Set(p.saida);
  const doCorte = lista.filter((io) => saida.has(io));
  if (!doCorte.length) return null;
  const igual = fatores.every((x) => Math.abs(x - fatores[0]) < 1e-6);
  if (!igual) return { aviso: 'Os conectores esticaram junto com a peça. Para eles saírem no tamanho certo, mude o tamanho com a proporção travada (o corte é refeito).' };
  if (doCorte.length < lista.length) return { aviso: 'Os conectores mudaram de tamanho junto. Para eles saírem no tamanho certo, mude o tamanho só das peças do corte (o corte é refeito).' };
  return { refazer: { u, f: fatores[0] } };
}

/** Refaz o corte u com as peças f vezes maiores (os conectores e a folga não mudam). */
export async function refazerCorteNoTamanho(u, f) {
  if (estado.ocupado) return false;
  const params = receitaNoTamanho(u.passo.params, u.passo.painel, f, baseDoPlano);
  const total = params.escala ? params.escala.fator : 1;
  const ok = await editarPasso(u.i, params, { avisarOk: false });
  if (ok) {
    const p = u.passo.painel;
    const ruins = p ? p.conectores.filter((c) => !c.cabe) : [];
    const n = p ? p.conectores.filter((c) => c.cabe).length : 0;
    avisar(`Corte refeito no tamanho novo (${fmtPct(total)} %): ${n === 1 ? '1 conector feito' : `${n} conectores feitos`} de novo no tamanho certo, com a mesma folga.${ruins.length ? ` ${ruins.length === 1 ? '1 não coube' : `${ruins.length} não couberam`}: veja em vermelho no painel.` : ''} Para voltar, mude o tamanho de novo.`, ruins.length ? 'aviso' : 'ok', 8000);
  }
  return ok;
}

/** Direção comprida das regiões (eixo maior dos pontos do contorno). */
function eixoDasRegioes(regioes) {
  const pts = [];
  for (const r of regioes) for (let i = 0; i < r.fora.xy.length; i += 2) pts.push([r.fora.xy[i], r.fora.xy[i + 1]]);
  if (!pts.length) return 0;
  let mx = 0, my = 0;
  for (const [x, y] of pts) { mx += x; my += y; }
  mx /= pts.length; my /= pts.length;
  let sxx = 0, syy = 0, sxy = 0;
  for (const [x, y] of pts) { sxx += (x - mx) ** 2; syy += (y - my) ** 2; sxy += (x - mx) * (y - my); }
  return 0.5 * Math.atan2(2 * sxy, sxx - syy);
}

/**
 * Lugar livre para um conector novo no plano ip: o ponto mais longe das bordas e dos
 * outros conectores; o biscoito na direção comprida, do maior tamanho que couber ali.
 */
export function lugarParaNovo(painel, ip, tipo, folga = BISCOITO_PADRAO.folga) {
  const pl = painel.planos[ip];
  const outros = painel.conectores.filter((c) => c.plano === ip).map((c) => normalizarConector(c, folga));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of pl.regioes) for (let i = 0; i < r.fora.xy.length; i += 2) {
    x0 = Math.min(x0, r.fora.xy[i]); x1 = Math.max(x1, r.fora.xy[i]); y0 = Math.min(y0, r.fora.xy[i + 1]); y1 = Math.max(y1, r.fora.xy[i + 1]);
  }
  if (!Number.isFinite(x0)) return null;
  const passo = Math.max(0.5, Math.max(x1 - x0, y1 - y0) / 60);
  const pontos = [];
  for (let y = y0 + passo / 2; y < y1; y += passo) {
    for (let x = x0 + passo / 2; x < x1; x += passo) {
      const R = pl.regioes.find((r) => naRegiao(r, x, y));
      if (!R) continue;
      let d = distanciaABorda(R, x, y);
      for (const o of outros) d = Math.min(d, Math.hypot(o.x - x, o.y - y) / 2);
      pontos.push({ x, y, d, R });
    }
  }
  pontos.sort((a, b) => b.d - a.d);
  const eixo = eixoDasRegioes(pl.regioes);
  const tamanhos = tipo === 'ima'
    ? TAMANHOS_IMA.map((t) => ({ D: t.D, H: t.H }))
    : tipo === 'pino'
    ? [{ D: PINO_PADRAO.diametro, L: PINO_PADRAO.comprimento }, { D: 4, L: 10 }, { D: 3, L: 8 }]
    : COMPRIMENTOS_BISCOITO.map((C) => ({ C, t: BISCOITO_PADRAO.espessura }));
  for (const t of tamanhos) {
    for (const q of pontos.slice(0, 200)) {
      for (const ang of tipo !== 'biscoito' ? [0] : [eixo, eixo + Math.PI / 2]) {
        const c = normalizarConector({ plano: ip, tipo, x: q.x, y: q.y, ang, ...t }, folga);
        if (!problemaNoPlano([q.R], c) && !outros.some((o) => encostam(o, c))) return c;
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// arrastar no desenho

let arrastando = null;

function comecarArrasto(e, g) {
  const u = ultimoCorte();
  if (!u || estado.ocupado) return;
  const svg = g.ownerSVGElement;
  const n = Number(g.dataset.conector);
  const c = u.passo.painel.conectores.find((x) => x.n === n);
  if (!c) return;
  const pl = u.passo.painel.planos[c.plano];
  const vista = vistaDaFace(pl.normal, baseDoPlano(pl.normal));
  const folga = folgaDoCorte(u.passo.params);
  arrastando = {
    u, n, svg, g, vista, folga, pl,
    c0: normalizarConector(c, folga),
    outros: u.passo.painel.conectores.filter((x) => x.plano === c.plano && x.n !== n && x.cabe).map((x) => normalizarConector(x, folga)),
    inicio: pontoNoSvg(svg, e),
    andou: 0,
    id: e.pointerId,
    atual: null,
  };
  try { g.setPointerCapture(e.pointerId); } catch { /* sem captura */ }
  e.preventDefault();
}

function pontoNoSvg(svg, e) {
  const m = svg.getScreenCTM();
  if (!m) return [0, 0];
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
  return [p.x, p.y];
}

function moverArrasto(e) {
  const a = arrastando;
  if (!a || e.pointerId !== a.id) return;
  const [X, Y] = pontoNoSvg(a.svg, e);
  const dX = X - a.inicio[0], dY = Y - a.inicio[1];
  a.andou = Math.max(a.andou, Math.hypot(dX, dY));
  const [X0, Y0] = a.vista.paraTela(a.c0.x, a.c0.y);
  const [x, y] = a.vista.doTela(X0 + dX, Y0 + dY);
  const c = { ...a.c0, x, y, n: a.n };
  a.atual = c;
  // vermelho enquanto não couber (só a conta no plano; a fundura, ao soltar)
  const problema = problemaNoPlano(a.pl.regioes.filter((r) => naRegiao(r, x, y)).slice(0, 1), c) || (a.outros.some((o) => encostam(o, c)) ? 'encosta' : null);
  const [Xn, Yn] = a.vista.paraTela(x, y);
  a.g.setAttribute('transform', `translate(${Xn.toFixed(2)} ${Yn.toFixed(2)})`);
  a.g.classList.toggle('ruim', !!problema);
  a.g.classList.add('escolhido', 'arrastando');
  a.g.dataset.problema = problema || '';
  e.preventDefault();
}

async function soltarArrasto(e) {
  const a = arrastando;
  if (!a || e.pointerId !== a.id) return;
  arrastando = null;
  // toque sem arrastar: só escolhe
  if (a.andou < 0.3 || !a.atual) {
    estado.encaixes.escolhido = estado.encaixes.escolhido === a.n ? null : a.n;
    renderizarPainelEncaixes();
    return;
  }
  const { x, y } = a.atual;
  await mudarConector(a.n, (c) => ({ ...c, x, y }));
}

// ---------------------------------------------------------------------------

export function ligarEncaixes() {
  const el = $('conteudo-encaixes');
  if (!el) return;
  el.addEventListener('pointerdown', (e) => {
    const g = e.target.closest('[data-conector]');
    if (g) comecarArrasto(e, g);
  });
  el.addEventListener('pointermove', moverArrasto);
  el.addEventListener('pointerup', soltarArrasto);
  el.addEventListener('pointercancel', () => { arrastando = null; renderizarPainelEncaixes(); });
  el.addEventListener('keydown', (e) => {
    // teclado: Enter escolhe; setas movem 1 mm (Shift = 0,1 mm) o escolhido
    const g = e.target.closest('[data-conector]');
    if (!g) return;
    const n = Number(g.dataset.conector);
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      estado.encaixes.escolhido = n;
      renderizarPainelEncaixes();
      return;
    }
    const passos = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const d = passos[e.key];
    if (!d) return;
    e.preventDefault();
    const u = ultimoCorte();
    const c = u && u.passo.painel.conectores.find((x) => x.n === n);
    if (!c) return;
    const pl = u.passo.painel.planos[c.plano];
    const vista = vistaDaFace(pl.normal, baseDoPlano(pl.normal));
    const k = e.shiftKey ? 0.1 : 1;
    const [X, Y] = vista.paraTela(c.x, c.y);
    const [x, y] = vista.doTela(X + d[0] * k, Y + d[1] * k);
    mudarConector(n, (o) => ({ ...o, x, y }));
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const d = b.dataset;
    const u = ultimoCorte();
    if (!u) return;
    const n = estado.encaixes.escolhido;
    if (d.encaixeEscolher) {
      const k = Number(d.encaixeEscolher);
      estado.encaixes.escolhido = k;
      const c = u.passo.painel.conectores.find((x) => x.n === k);
      if (c) estado.encaixes.plano = c.plano;
      renderizarPainelEncaixes();
    } else if (d.encaixePlano) {
      estado.encaixes.plano = Number(d.encaixePlano);
      renderizarPainelEncaixes();
    } else if (d.encaixeTipo && n) {
      const eixo = eixoDasRegioes(u.passo.painel.planos[estado.encaixes.plano]?.regioes || []);
      mudarConector(n, (c) => (d.encaixeTipo === c.tipo ? c : d.encaixeTipo === 'pino'
        ? { plano: c.plano, tipo: 'pino', x: c.x, y: c.y, D: PINO_PADRAO.diametro, L: PINO_PADRAO.comprimento }
        : d.encaixeTipo === 'fio'
        ? { plano: c.plano, tipo: 'fio', x: c.x, y: c.y, L: COMPRIMENTOS_FIO[0] }
        : d.encaixeTipo === 'ima'
        ? { plano: c.plano, tipo: 'ima', x: c.x, y: c.y, D: IMA_PADRAO.diametro, H: IMA_PADRAO.altura }
        : { plano: c.plano, tipo: 'biscoito', x: c.x, y: c.y, ang: eixo, C: 20, t: BISCOITO_PADRAO.espessura }));
    } else if (d.encaixeGirar && n) {
      mudarConector(n, (c) => ({ ...c, ang: (c.ang || 0) + Number(d.encaixeGirar) * GRAU }));
    } else if (d.encaixeTirar !== undefined && n) {
      mudarConector(n, () => null);
    } else if (d.encaixePor !== undefined) {
      const ip = Math.min(estado.encaixes.plano, u.passo.painel.planos.length - 1);
      const pr = u.passo.params;
      const tipo = pr.ima ? 'ima' : pr.pino && !pr.biscoito ? 'pino' : 'biscoito';
      const folga = folgaDoCorte(u.passo.params);
      const novo = lugarParaNovo(u.passo.painel, ip, tipo, folga) || (tipo === 'biscoito' ? lugarParaNovo(u.passo.painel, ip, 'pino', folga) : null);
      if (!novo) {
        avisar('Não achei lugar livre com parede para mais um conector nesta face.', 'aviso', 6000);
        return;
      }
      const lista = listaAtual(u), igual = lista.find((c) => c.plano === ip && c.chato);
      if (novo.tipo === 'pino' && igual) Object.assign(novo, { chato: true, ang: igual.ang }); // em D, como os da mesma junta
      lista.push(paraReceita(novo));
      aplicarLista(u, lista, lista.length);
    } else if (d.encaixeAuto !== undefined) {
      aplicarLista(u, null, null);
    }
  });
  el.addEventListener('change', (e) => {
    if (e.target.id === 'encaixe-chato') {
      const chato = e.target.checked;
      if (estado.encaixes.escolhido) mudarConector(estado.encaixes.escolhido, (c) => ({ ...c, chato, ang: chato ? c.ang || 0 : 0 }));
      return;
    }
    if (e.target.id !== 'encaixe-tamanho' && e.target.id !== 'encaixe-altura') return;
    const n = estado.encaixes.escolhido;
    const v = Number(String(e.target.value).replace(',', '.'));
    if (!n || !Number.isFinite(v)) return;
    if (e.target.id === 'encaixe-altura') {
      mudarConector(n, (c) => ({ ...c, H: Math.min(ALTURA_IMA[1], Math.max(ALTURA_IMA[0], v)) }));
      return;
    }
    mudarConector(n, (c) => (c.tipo === 'ima'
      ? { ...c, D: Math.min(DIAMETRO_IMA[1], Math.max(DIAMETRO_IMA[0], v)) }
      : c.tipo === 'pino'
      ? { ...c, D: Math.min(DIAMETRO_PINO[1], Math.max(DIAMETRO_PINO[0], v)), L: Math.max(c.L || 0, 2 * v) }
      : c.tipo === 'fio'
      ? { ...c, L: Math.min(COMPRIMENTO_FIO[1], Math.max(COMPRIMENTO_FIO[0], v)) }
      : { ...c, C: Math.min(COMPRIMENTO_BISCOITO[1], Math.max(COMPRIMENTO_BISCOITO[0], v)) }));
  });
}
