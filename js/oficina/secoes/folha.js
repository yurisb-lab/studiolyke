// Seção: a folha de desenho (aba Criar, C4a), por cima da área 3D. Linha, curva, retângulo,
// círculo e polígono, com medida, grade, pontos que se arrastam, desfazer próprio e o aviso de
// linha que se cruza. As contas são de js/oficina/nucleo/folha.js.
//
//   abrirFolha({ tipo: 'desenho' | 'torno', tracado, fundo, titulo }) → Promise do traçado, ou null
//     fundo: contornos da face onde se desenha [[x, y…]…]
//
// Dedo, caneta e mouse: tocar escolhe ou põe um ponto, arrastar move; no vazio, arrasta a folha;
// dois dedos ou a roda dão zoom.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { calcular } from '../../base/contas.js';
import { acertarTracado, achatar, arcoAte, caixaDoTracado, circuloDe, meioDoTrecho, ondeCruza, PERFIS, poligonoDe, retanguloDe } from '../../base/tracado.js';
import { icone } from '../../base/ui/icones.js';
import { avisar } from '../../base/ui/paineis.js';
import * as f from '../nucleo/folha.js';
import { $ } from '../estado.js';

const MESA = 256, NS = 'aria-hidden="true"';
let d = null; // a folha aberta

export const folhaAberta = () => !!d;

export function abrirFolha({ tipo = 'desenho', tracado = null, fundo = null, titulo = '' } = {}) {
  if (d) fechar(null);
  const t = tracado ? acertarTracado(tracado) : { contornos: tipo === 'torno' ? [{ fechado: false, pts: PERFIS[0].pts.map((p) => [...p]) }] : [] };
  d = {
    tipo, fundo, titulo: titulo || (tipo === 'torno' ? 'Desenhe meio perfil' : 'Desenhe o contorno'), t, antes: [], depois: [],
    ferramenta: t.contornos.length ? 'editar' : 'linha', c: t.contornos.length === 1 ? 0 : -1, p: -1, s: -1, fazendo: -1, grade: 1, lados: 6, vista: null, dedos: new Map(), gesto: null, mira: null,
  };
  const el = $('folha');
  el.hidden = false;
  el.innerHTML = moldura();
  document.body.classList.add('desenhando');
  ligar(el);
  enquadrar();
  desenhar(); // os botões de baixo aparecem e a folha encolhe: só agora se sabe o tamanho dela
  enquadrar();
  desenhar();
  el.querySelector('.folha-tela').focus({ preventScroll: true });
  return new Promise((ok) => { d.resolver = ok; });
}

function fechar(resultado) {
  if (!d) return;
  const { resolver, observador } = d;
  d = null;
  if (observador) observador.disconnect();
  document.removeEventListener('keydown', aoTeclar, true);
  const el = $('folha');
  el.hidden = true;
  el.innerHTML = '';
  document.body.classList.remove('desenhando');
  if (resolver) resolver(resultado);
}
export const cancelarFolha = () => fechar(null);

/** Termina: a linha pela metade se fecha sozinha, e a folha devolve o traçado. */
export function terminarFolha() {
  if (!d) return;
  largarLinha();
  const t = f.limparTracado(d.t);
  if (!t.contornos.length) { avisar('A folha está vazia. Desenhe uma linha ou uma forma primeiro.', 'aviso', 3500); return; }
  const c = caixaDoTracado(t);
  if (d.tipo === 'torno' && !(c.x1 > 0.2 && c.altura > 0.4)) { avisar('O perfil precisa sair do eixo e ter altura.', 'aviso', 3500); return; }
  if (d.tipo === 'desenho' && !(c.largura > 0.4 && c.altura > 0.4)) { avisar('O desenho está pequeno demais (menos de 0,4 mm).', 'aviso', 3500); return; }
  if (Math.max(c.largura, c.altura) > MESA) avisar('O desenho passa dos 256 mm da mesa: vai ser reduzido.', 'aviso', 5000);
  fechar(t);
}

// --- mudar o traçado ------------------------------------------------------------------------

function mudar(t, { guardar = true } = {}) {
  if (guardar) { d.antes.push(d.t); if (d.antes.length > 200) d.antes.shift(); d.depois = []; }
  d.t = d.tipo === 'torno' ? { ...t, contornos: t.contornos.map((c) => (c.pts.some((p) => p[0] < 0) ? { ...c, pts: c.pts.map((p) => (p[0] < 0 ? [0, p[1], p[2], p[3]] : p)) } : c)) } : t;
}
function voltar(de, para) {
  if (!d[de].length) return;
  d[para].push(d.t);
  d.t = d[de].pop();
  if (d.fazendo >= d.t.contornos.length || (d.fazendo >= 0 && d.t.contornos[d.fazendo].fechado)) d.fazendo = -1;
  if (d.c >= d.t.contornos.length) d.c = -1;
  d.p = d.s = -1;
  desenhar();
}
/** Quem estava desenhando a linha parou: ela se fecha (na folha de girar, fica aberta). */
function largarLinha({ aberta = false } = {}) {
  const i = d.fazendo;
  d.fazendo = -1;
  d.mira = null;
  if (i < 0) return;
  const c = d.t.contornos[i];
  if (c.pts.length < 2) { mudar(f.tirarContorno(d.t, i), { guardar: false }); d.c = -1; return; }
  if (!aberta && d.tipo === 'desenho' && c.pts.length > 2) mudar(f.fecharContorno(d.t, i));
  d.c = i;
}
function escolherFerramenta(id) {
  largarLinha();
  d.ferramenta = id;
  d.p = d.s = -1;
  if (id !== 'editar') d.c = -1;
  desenhar();
}
function apagar() {
  if (d.c < 0) return;
  mudar(d.p >= 0 ? f.tirarPonto(d.t, d.c, d.p) : f.tirarContorno(d.t, d.c));
  if (d.p < 0 || d.c >= d.t.contornos.length) d.c = -1;
  d.p = d.s = -1;
  desenhar();
}

// --- a vista ----------------------------------------------------------------------------------

const tela = () => $('folha').querySelector('.folha-tela');
const paraTela = (x, y) => { const v = d.vista; return [(x - v.x) * v.k + v.l / 2, v.a / 2 - (y - v.y) * v.k]; };
const paraMm = (px, py) => { const v = d.vista; return [(px - v.l / 2) / v.k + v.x, (v.a / 2 - py) / v.k + v.y]; };
const noPapel = (e) => { const r = tela().getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

function enquadrar() {
  const r = tela().getBoundingClientRect(), l = r.width || 600, a = r.height || 400;
  const caixas = [caixaDoTracado(d.t), d.fundo && caixaDoTracado({ contornos: d.fundo.map((c) => ({ fechado: true, pts: c.reduce((s, _, i) => (i % 2 ? s : [...s, [c[i], c[i + 1], 0, 0]]), []) })) })].filter(Boolean);
  let x0 = -30, y0 = -30, x1 = 30, y1 = 30;
  if (caixas.length) { x0 = Math.min(...caixas.map((c) => c.x0)); y0 = Math.min(...caixas.map((c) => c.y0)); x1 = Math.max(...caixas.map((c) => c.x1)); y1 = Math.max(...caixas.map((c) => c.y1)); }
  if (d.tipo === 'torno') { x1 = Math.max(x1, 30); x0 = -x1; y0 = Math.min(y0, 0); y1 = Math.max(y1, 40); }
  d.vista = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, k: Math.min(60, Math.max(0.5, Math.min(l / (x1 - x0 + 4), a / (y1 - y0 + 4)) * 0.82)), l, a };
}
function zoom(fator, px, py) {
  const v = d.vista, [mx, my] = paraMm(px, py);
  v.k = Math.min(120, Math.max(0.4, v.k * fator));
  const [nx, ny] = paraMm(px, py);
  v.x += mx - nx;
  v.y += my - ny;
}

// --- desenhar na tela -----------------------------------------------------------------------------

const n1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
const caminho = (c) => { const l = achatar(c, Math.min(0.2, 0.3 / d.vista.k)); return `M${l.map(([x, y]) => paraTela(x, y).map(n1).join(' ')).join('L')}${c.fechado ? 'Z' : ''}`; };
const mm = (v) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 2, useGrouping: false });

function moldura() {
  const b = (id, ic, nome) => `<button type="button" class="botao" data-folha-f="${id}" title="${nome}" aria-pressed="false">${ic}<span>${nome}</span></button>`;
  const s = (p) => `<svg class="icone" viewBox="0 0 24 24" ${NS}><path d="${p}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  return `<div class="folha-topo"><strong class="folha-titulo"></strong>
      <button type="button" class="botao discreto" data-folha="cancelar">Cancelar</button><button type="button" class="botao principal" data-folha="pronto">${icone('certo')}Pronto</button></div>
    <div class="folha-barra" role="toolbar" aria-label="Ferramentas de desenho">
      ${b('editar', s('M6 3l12 9-6 1.5L9 20z'), 'Mexer')}${b('linha', s('M5 18L18 6M4 19h2M17 5h2'), 'Linha')}${b('curva', s('M4 18C7 6 15 20 20 6'), 'Curva')}
      ${b('retangulo', s('M4 6h16v12H4z'), 'Retângulo')}${b('circulo', s('M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16'), 'Círculo')}${b('poligono', s('M8 4h8l4 8-4 8H8l-4-8z'), 'Polígono')}
      <span class="folha-divisa"></span><span class="folha-voltas">
      <button type="button" class="botao" data-folha="desfazer" title="Desfazer (Ctrl+Z)" aria-label="Desfazer"><svg class="icone" ${NS}><use href="#i-desfazer"/></svg></button>
      <button type="button" class="botao" data-folha="refazer" title="Refazer (Ctrl+Y)" aria-label="Refazer"><svg class="icone" ${NS}><use href="#i-refazer"/></svg></button>
      <button type="button" class="botao" data-folha="tudo" title="Ver o desenho inteiro" aria-label="Ver tudo">${icone('tudo')}</button></span></div>
    <svg class="folha-tela" tabindex="0" role="application" aria-label="Folha de desenho"></svg>
    <div class="folha-pe"></div>`;
}

function desenhar() {
  if (!d) return;
  const el = $('folha'), { vista: v, t } = d;
  el.querySelector('.folha-titulo').textContent = d.titulo;
  el.querySelectorAll('[data-folha-f]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.folhaF === d.ferramenta)));
  el.querySelector('[data-folha="desfazer"]').disabled = !d.antes.length;
  el.querySelector('[data-folha="refazer"]').disabled = !d.depois.length;
  const partes = [];
  // a grade: a linha fina some quando fica apertada demais; a de 10 mm é mais forte
  const passo = [d.grade || 0.5, 1, 5, 10, 50, 100].find((g) => g * v.k >= 9) || 100, forte = passo < 10 ? 10 : passo * 5;
  const [mx0, my1] = paraMm(0, 0), [mx1, my0] = paraMm(v.l, v.a);
  let fina = '', grossa = '';
  for (let x = Math.ceil(mx0 / passo) * passo; x <= mx1; x += passo) { const s = `M${n1(paraTela(x, 0)[0])} 0V${n1(v.a)}`; if (Math.abs(x / forte - Math.round(x / forte)) < 1e-6) grossa += s; else fina += s; }
  for (let y = Math.ceil(my0 / passo) * passo; y <= my1; y += passo) { const s = `M0 ${n1(paraTela(0, y)[1])}H${n1(v.l)}`; if (Math.abs(y / forte - Math.round(y / forte)) < 1e-6) grossa += s; else fina += s; }
  const [ox, oy] = paraTela(0, 0);
  partes.push(`<path class="g-fina" d="${fina}"/><path class="g-forte" d="${grossa}"/><path class="g-eixo" d="M${n1(ox)} 0V${n1(v.a)}${d.tipo === 'torno' ? '' : `M0 ${n1(oy)}H${n1(v.l)}`}"/>`);
  if (d.fundo) partes.push(`<path class="g-face" d="${d.fundo.map((c) => `M${c.reduce((s, _, i) => (i % 2 ? s : [...s, paraTela(c[i], c[i + 1]).map(n1).join(' ')]), []).join('L')}Z`).join('')}"/>`);
  if (d.tipo === 'torno') {
    const espelho = t.contornos.map((c) => ({ ...c, pts: c.pts.map(([x, y, b, s]) => [-x, y, -b, s]) }));
    partes.push(`<path class="g-espelho" d="${[...espelho].map(caminho).join('')}"/><text class="g-texto" x="${n1(ox + 6)}" y="${n1(v.a - 8)}">meio da peça</text>`);
  }
  const fechados = t.contornos.filter((c) => c.fechado), abertos = t.contornos.map((c, i) => [c, i]).filter(([c]) => !c.fechado);
  if (fechados.length) partes.push(`<path class="g-cheio" d="${fechados.map(caminho).join('')}"/>`);
  for (const [c] of abertos) if (c.pts.length > 1) partes.push(`<path class="g-linha" d="${caminho(c)}"/>`);
  if (d.c >= 0 && t.contornos[d.c]) {
    const c = t.contornos[d.c], n = c.pts.length;
    partes.push(`<path class="g-escolhido" d="${caminho(c)}"/>`);
    if (n <= 400 && (d.ferramenta === 'editar' || d.fazendo >= 0)) {
      const leve = n > 60;
      if (d.fazendo < 0 && !leve) for (let k = 0; k < (c.fechado ? n : n - 1); k++) {
        const [x, y] = paraTela(...meioDoTrecho(c, k)), a = c.pts[k], b = c.pts[(k + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (L * v.k > 36) partes.push(`<circle class="g-meio${d.s === k ? ' ativo' : ''}" cx="${n1(x)}" cy="${n1(y)}" r="5"/>`);
        if (L * v.k > 60) partes.push(`<text class="g-texto" x="${n1(x + 9)}" y="${n1(y - 7)}">${mm(L)}</text>`);
      }
      c.pts.forEach((p, k) => { const [x, y] = paraTela(p[0], p[1]); partes.push(p[3] ? `<circle class="g-ponto${d.p === k ? ' ativo' : ''}" cx="${n1(x)}" cy="${n1(y)}" r="6"/>` : `<rect class="g-ponto${d.p === k ? ' ativo' : ''}" x="${n1(x - 5.5)}" y="${n1(y - 5.5)}" width="11" height="11"/>`); });
    }
  }
  if (d.fazendo >= 0 && d.mira) {
    const p = t.contornos[d.fazendo].pts, u = p[p.length - 1], [ax, ay] = paraTela(u[0], u[1]), [bx, by] = paraTela(...d.mira);
    partes.push(`<path class="g-mira" d="M${n1(ax)} ${n1(ay)}L${n1(bx)} ${n1(by)}"/><text class="g-texto" x="${n1((ax + bx) / 2 + 9)}" y="${n1((ay + by) / 2 - 7)}">${mm(Math.hypot(d.mira[0] - u[0], d.mira[1] - u[1]))}</text>`);
  }
  const muitos = t.contornos.reduce((s, c) => s + c.pts.length, 0) > 150; // desenho grande: só confere quando o dedo solta
  const cruza = d.fazendo < 0 && !(d.gesto && muitos) ? ondeCruza(f.limparTracado(t)) : null;
  if (cruza) { const [x, y] = paraTela(...cruza); partes.push(`<circle class="g-erro" cx="${n1(x)}" cy="${n1(y)}" r="13"/>`); }
  const svg = tela();
  svg.setAttribute('viewBox', `0 0 ${v.l} ${v.a}`);
  svg.innerHTML = partes.join('');
  desenharPe(cruza);
}

const campo = (id, nome, v, un = 'mm') => `<label class="folha-campo"><span>${nome}</span><input type="text" inputmode="decimal" autocomplete="off" data-folha-campo="${id}" value="${mm(v)}" aria-label="${nome}${un ? `, em ${un}` : ''}"></label>`;
const acao = (id, nome) => `<button type="button" class="botao" data-folha="${id}">${nome}</button>`;

function desenharPe(cruza) {
  const pe = $('folha').querySelector('.folha-pe'), foco = document.activeElement;
  if (pe.contains(foco) && foco.tagName === 'INPUT') return;
  const c = d.c >= 0 ? d.t.contornos[d.c] : null, torno = d.tipo === 'torno';
  let dica = { editar: 'Arraste um ponto. A bolinha do meio da linha faz a curva.', linha: 'Toque para pôr os pontos. No primeiro ponto, a linha se fecha.', curva: 'Cada toque é um ponto por onde a curva passa.', retangulo: 'Arraste de um canto ao outro.', circulo: 'Arraste do meio para fora.', poligono: 'Arraste do meio para fora.' }[d.ferramenta];
  if (torno && d.ferramenta !== 'retangulo') dica = { editar: 'A linha é o lado de fora da peça. Arraste os pontos.', linha: 'Desenhe o lado de fora, de baixo para cima.', curva: 'Desenhe o lado de fora, de baixo para cima.' }[d.ferramenta] || dica;
  const campos = [];
  if (d.fazendo >= 0) campos.push(acao('fechar-linha', torno ? 'Terminar a linha' : 'Fechar a linha'), torno ? '' : acao('deixar-aberta', 'Deixar aberta'));
  else if (c && d.p >= 0) campos.push(campo('x', 'X', c.pts[d.p][0]), campo('y', 'Y', c.pts[d.p][1]), acao('quina', c.pts[d.p][3] ? 'Virar quina' : 'Virar curva'), acao('apagar', 'Apagar ponto'));
  else if (c && d.s >= 0) campos.push(campo('comprimento', 'Comprimento', Math.hypot(c.pts[(d.s + 1) % c.pts.length][0] - c.pts[d.s][0], c.pts[(d.s + 1) % c.pts.length][1] - c.pts[d.s][1])), acao('por-ponto', 'Pôr um ponto'), c.pts[d.s][2] ? acao('reta', 'Deixar reta') : '');
  else if (c) {
    const b = f.caixaDe(d.t, d.c);
    campos.push(torno ? campo('diametro', 'Diâmetro', b.x1 * 2) : campo('largura', 'Largura', b.largura), campo('altura', 'Altura', b.altura), torno ? '' : acao('duplicar', 'Duplicar'), torno ? '' : acao('espelhar', 'Espelhar'), torno ? '' : acao('espelho', 'Igual do outro lado'), c.fechado || torno || c.pts.length < 3 ? '' : acao('fechar', 'Fechar a linha'), acao('apagar', 'Apagar'));
  }
  if (d.ferramenta === 'poligono') campos.push(campo('lados', 'Lados', d.lados, ''));
  const perfis = torno && d.fazendo < 0 && d.p < 0 && d.s < 0 ? `<div class="folha-perfis" role="group" aria-label="Perfis prontos">${PERFIS.map((p) => `<button type="button" class="botao" data-folha-perfil="${p.id}">${p.nome}</button>`).join('')}</div>` : '';
  pe.innerHTML = `<p class="${cruza ? 'folha-aviso' : 'folha-dica'}" role="status">${cruza ? 'A linha se cruza no lugar marcado. Arraste um ponto para desfazer o nó.' : dica || ''}</p>
    <div class="folha-campos">${campos.join('')}</div>${perfis}
    <div class="folha-grade" role="group" aria-label="Grade">${[...f.GRADES, 0].map((g) => `<button type="button" class="segmento${d.grade === g ? ' ativo' : ''}" data-folha-grade="${g}" aria-pressed="${d.grade === g}">${g ? `${mm(g)} mm` : 'Livre'}</button>`).join('')}</div>`;
}

// --- gestos -------------------------------------------------------------------------------------------

/** O que está embaixo do dedo, com alcance em pixels. */
function achar(px, py, alcance) {
  const c = d.t.contornos[d.c];
  if (c && c.pts.length <= 400) {
    let melhor = null;
    c.pts.forEach((p, k) => { const [x, y] = paraTela(p[0], p[1]), q = Math.hypot(x - px, y - py); if (q < alcance && (!melhor || q < melhor.q)) melhor = { p: k, q }; });
    if (melhor) return melhor;
    if (c.pts.length <= 60) for (let k = 0; k < (c.fechado ? c.pts.length : c.pts.length - 1); k++) { const [x, y] = paraTela(...meioDoTrecho(c, k)), q = Math.hypot(x - px, y - py); if (q < alcance && (!melhor || q < melhor.q)) melhor = { s: k, q }; }
    if (melhor) return melhor;
  }
  const a = f.contornoEm(d.t, paraMm(px, py), alcance / d.vista.k);
  return a ? { c: a.i } : null;
}

function aoDescer(e) {
  if (!d || (e.button && e.button !== 1 && e.button !== 2)) return;
  if (document.activeElement && document.activeElement.tagName === 'INPUT') document.activeElement.blur();
  const [x, y] = noPapel(e);
  try { tela().setPointerCapture(e.pointerId); } catch { /* sem captura */ }
  d.dedos.set(e.pointerId, [x, y]);
  if (d.dedos.size === 2) {
    // o segundo dedo: o que o primeiro começou a arrastar volta, e vira zoom
    if (d.gesto && d.gesto.t0) d.t = d.gesto.t0;
    const [a, b] = [...d.dedos.values()];
    d.gesto = { tipo: 'pinca', dist: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, meio: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
    return;
  }
  const alcance = e.pointerType === 'mouse' ? 12 : 22, m = f.naGrade(paraMm(x, y), d.grade), g = { x0: x, y0: y, x, y, mm0: paraMm(x, y), t0: d.t, andou: false };
  if (e.button === 1 || e.button === 2) d.gesto = { ...g, tipo: 'arrastar-folha' };
  else if (['retangulo', 'circulo', 'poligono'].includes(d.ferramenta)) d.gesto = { ...g, tipo: 'forma', m };
  else if (d.ferramenta !== 'editar') { d.gesto = { ...g, tipo: 'ponto' }; if (d.fazendo >= 0) { d.mira = m; desenhar(); } }
  else {
    const a = achar(x, y, alcance);
    if (!a) d.gesto = { ...g, tipo: 'arrastar-folha', soltar: true };
    else if (a.c !== undefined) d.gesto = { ...g, tipo: 'contorno', c: a.c, era: d.c === a.c };
    else d.gesto = { ...g, tipo: a.p !== undefined ? 'mover-ponto' : 'curvar', k: a.p ?? a.s };
    if (a) { if (a.c !== undefined) Object.assign(d, { c: a.c, p: -1, s: -1 }); else Object.assign(d, { p: a.p ?? -1, s: a.s ?? -1 }); desenhar(); }
  }
}

function aoMover(e) {
  if (!d) return;
  const [x, y] = noPapel(e), g = d.gesto;
  if (!d.dedos.has(e.pointerId)) {
    if (d.fazendo >= 0 && e.pointerType !== 'touch') { d.mira = f.naGrade(paraMm(x, y), d.grade); desenhar(); }
    return;
  }
  d.dedos.set(e.pointerId, [x, y]);
  if (!g) return;
  if (g.tipo === 'pinca') {
    if (d.dedos.size < 2) return;
    const [a, b] = [...d.dedos.values()], dist = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, meio = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    d.vista.x -= (meio[0] - g.meio[0]) / d.vista.k;
    d.vista.y += (meio[1] - g.meio[1]) / d.vista.k;
    zoom(dist / g.dist, ...meio);
    Object.assign(g, { dist, meio });
    desenhar();
    return;
  }
  if (!g.andou && Math.hypot(x - g.x0, y - g.y0) < 5) return;
  g.andou = true;
  const m = f.naGrade(paraMm(x, y), d.grade);
  if (g.tipo === 'arrastar-folha') { d.vista.x -= (x - g.x) / d.vista.k; d.vista.y += (y - g.y) / d.vista.k; }
  else if (g.tipo === 'mover-ponto') mudar(f.moverPonto(g.t0, d.c, g.k, m), { guardar: false });
  else if (g.tipo === 'curvar') mudar(f.curvar(g.t0, d.c, g.k, arcoAte(g.t0.contornos[d.c], g.k, paraMm(x, y))), { guardar: false });
  else if (g.tipo === 'contorno') { const q = f.naGrade([paraMm(x, y)[0] - g.mm0[0], paraMm(x, y)[1] - g.mm0[1]], d.grade); mudar(f.moverContorno(g.t0, g.c, d.tipo === 'torno' ? 0 : q[0], q[1]), { guardar: false }); }
  else if (g.tipo === 'forma') { const c = formaDoArrasto(g.m, m); d.t = c ? f.porContorno(g.t0, c) : g.t0; d.c = c ? d.t.contornos.length - 1 : -1; }
  else if (g.tipo === 'ponto' && d.fazendo >= 0) d.mira = m;
  g.x = x;
  g.y = y;
  desenhar();
}

function formaDoArrasto(a, b) {
  if (d.ferramenta === 'retangulo') return Math.abs(a[0] - b[0]) > 0.2 && Math.abs(a[1] - b[1]) > 0.2 ? retanguloDe(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])) : null;
  const r = f.naGrade([Math.hypot(a[0] - b[0], a[1] - b[1]), 0], d.grade)[0];
  if (!(r > 0.2)) return null;
  return d.ferramenta === 'circulo' ? circuloDe(a[0], a[1], r) : poligonoDe(a[0], a[1], r, d.lados);
}

function aoSoltar(e) {
  if (!d || !d.dedos.has(e.pointerId)) return;
  d.dedos.delete(e.pointerId);
  const g = d.gesto;
  if (g && g.tipo === 'pinca') { if (!d.dedos.size) d.gesto = null; desenhar(); return; }
  d.gesto = null;
  if (!g) return;
  if (e.type === 'pointercancel') { d.t = g.t0; desenhar(); return; }
  const fim = d.t;
  if (g.tipo === 'arrastar-folha') { if (!g.andou && g.soltar) d.c = d.p = d.s = -1; }
  else if (['mover-ponto', 'curvar', 'contorno'].includes(g.tipo)) { if (fim !== g.t0) { d.t = g.t0; mudar(fim); } }
  else if (g.tipo === 'forma') {
    // um toque sem arrastar põe a forma num tamanho comum
    if (!g.andou) { const q = { retangulo: [20, 20], circulo: [10, 0], poligono: [10, 0] }[d.ferramenta], a = d.ferramenta === 'retangulo' ? [g.m[0] - 10, g.m[1] - 10] : g.m; fimForma(g.t0, formaDoArrasto(a, [a[0] + q[0], a[1] + q[1]])); }
    else { const c = fim.contornos.length > g.t0.contornos.length ? fim.contornos[fim.contornos.length - 1] : null; if (c) fimForma(g.t0, c); }
  } else if (g.tipo === 'ponto') porOPonto(f.naGrade(paraMm(g.x, g.y), d.grade), e.pointerType === 'mouse' ? 12 : 22);
  desenhar();
}
function fimForma(t0, c) {
  if (!c) return;
  d.t = t0;
  mudar(f.porContorno(t0, c));
  Object.assign(d, { ferramenta: 'editar', c: d.t.contornos.length - 1, p: -1, s: -1 });
}

function porOPonto(m, alcance) {
  const suave = d.ferramenta === 'curva' ? 1 : 0;
  if (d.fazendo < 0) {
    mudar(f.porContorno(d.t, { fechado: false, pts: [[m[0], m[1], 0, suave]] }));
    d.fazendo = d.c = d.t.contornos.length - 1;
    return;
  }
  const { pts } = d.t.contornos[d.fazendo], a = paraTela(pts[0][0], pts[0][1]), u = pts[pts.length - 1], b = paraTela(m[0], m[1]);
  if (d.tipo === 'desenho' && pts.length > 2 && Math.hypot(a[0] - b[0], a[1] - b[1]) < alcance) { largarLinha(); d.ferramenta = 'editar'; return; }
  if (Math.hypot(u[0] - m[0], u[1] - m[1]) < 1e-3) { if (pts.length > 1) { largarLinha({ aberta: true }); d.ferramenta = 'editar'; } return; } // dois toques no mesmo lugar: acabou
  mudar(f.porPonto(d.t, d.fazendo, m, suave));
}

// --- botões, campos e teclado ---------------------------------------------------------------------------

const ACOES = {
  pronto: terminarFolha,
  cancelar: cancelarFolha,
  desfazer: () => voltar('antes', 'depois'),
  refazer: () => voltar('depois', 'antes'),
  tudo: () => { enquadrar(); desenhar(); },
  'fechar-linha': () => { largarLinha(); d.ferramenta = 'editar'; desenhar(); },
  'deixar-aberta': () => { largarLinha({ aberta: true }); d.ferramenta = 'editar'; desenhar(); },
  apagar,
  quina: () => { mudar(f.suavizar(d.t, d.c, d.p, !d.t.contornos[d.c].pts[d.p][3])); desenhar(); },
  reta: () => { mudar(f.curvar(d.t, d.c, d.s, 0)); desenhar(); },
  'por-ponto': () => { mudar(f.dividirLinha(d.t, d.c, d.s, meioDoTrecho(d.t.contornos[d.c], d.s))); d.p = d.s + 1; d.s = -1; desenhar(); },
  duplicar: () => { mudar(f.duplicarContorno(d.t, d.c)); d.c = d.t.contornos.length - 1; desenhar(); },
  espelhar: () => { mudar(f.espelharContorno(d.t, d.c, 0)); desenhar(); },
  espelho: () => { mudar(f.espelhoNoMeio(d.t, d.c)); desenhar(); },
  fechar: () => { mudar(f.fecharContorno(d.t, d.c)); desenhar(); },
};

export function mudarCampoDaFolha(id, v) {
  if (!d || !Number.isFinite(v)) { desenhar(); return; }
  const c = d.t.contornos[d.c];
  if (id === 'lados') { d.lados = Math.min(24, Math.max(3, Math.round(v))); desenhar(); return; }
  if (!c) return;
  if (id === 'x' || id === 'y') mudar(f.moverPonto(d.t, d.c, d.p, id === 'x' ? [v, c.pts[d.p][1]] : [c.pts[d.p][0], v]));
  else if (id === 'comprimento') {
    const a = c.pts[d.s], k = (d.s + 1) % c.pts.length, b = c.pts[k], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (v > 0 && L > 0) mudar(f.moverPonto(d.t, d.c, k, [a[0] + ((b[0] - a[0]) * v) / L, a[1] + ((b[1] - a[1]) * v) / L]));
  } else if (id === 'diametro') { const { x1 } = f.caixaDe(d.t, d.c); if (v > 0 && x1 > 0) mudar(f.escalarTracado(d.t, v / 2 / x1, 1)); }
  else if (v > 0) mudar(f.medirContorno(d.t, d.c, id === 'largura' ? 0 : 1, v));
  desenhar();
}

function aoTeclar(e) {
  if (!d) return;
  const noCampo = e.target.tagName === 'INPUT', ctrl = e.ctrlKey || e.metaKey, tecla = e.key.toLowerCase();
  if (noCampo) { if (e.key === 'Enter') e.target.blur(); if (e.key !== 'Escape') { e.stopPropagation(); return; } }
  const andar = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, 1], arrowdown: [0, -1] }[tecla];
  let fez = true;
  if (ctrl && tecla === 'z') voltar(...(e.shiftKey ? ['depois', 'antes'] : ['antes', 'depois']));
  else if (ctrl && tecla === 'y') voltar('depois', 'antes');
  else if (ctrl && tecla === 'd' && d.c >= 0 && d.tipo === 'desenho') ACOES.duplicar();
  else if (tecla === 'delete' || tecla === 'backspace') apagar();
  else if (tecla === 'escape') { if (noCampo) e.target.blur(); else if (d.fazendo >= 0) ACOES['deixar-aberta'](); else if (d.c >= 0) { d.c = d.p = d.s = -1; desenhar(); } else cancelarFolha(); }
  else if (tecla === 'enter' && e.target.tagName !== 'BUTTON') { if (d.fazendo >= 0) ACOES['fechar-linha'](); else terminarFolha(); }
  else if (andar && d.c >= 0) {
    const g = d.grade || 0.1, p = d.p >= 0 && d.t.contornos[d.c].pts[d.p];
    mudar(p ? f.moverPonto(d.t, d.c, d.p, [p[0] + andar[0] * g, p[1] + andar[1] * g]) : f.moverContorno(d.t, d.c, andar[0] * g, andar[1] * g));
    desenhar();
  } else fez = false;
  if (fez) e.preventDefault();
  if (tecla !== 'tab') e.stopPropagation(); // os atalhos da Oficina esperam a folha fechar
}

function ligar(el) {
  const s = el.querySelector('.folha-tela');
  s.addEventListener('pointerdown', aoDescer);
  s.addEventListener('pointermove', aoMover);
  s.addEventListener('pointerup', aoSoltar);
  s.addEventListener('pointercancel', aoSoltar);
  s.addEventListener('contextmenu', (e) => e.preventDefault());
  s.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0015), ...noPapel(e)); desenhar(); }, { passive: false });
  el.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled || !d) return;
    const x = b.dataset;
    if (x.folhaF) escolherFerramenta(x.folhaF);
    else if (x.folhaGrade !== undefined) { d.grade = Number(x.folhaGrade); desenhar(); }
    else if (x.folhaPerfil) { const p = PERFIS.find((q) => q.id === x.folhaPerfil); mudar({ contornos: [{ fechado: false, pts: p.pts.map((q) => [...q]) }] }); Object.assign(d, { ferramenta: 'editar', c: 0, p: -1, s: -1 }); enquadrar(); desenhar(); }
    else if (x.folha) ACOES[x.folha]();
  };
  el.onchange = (e) => { const id = e.target.dataset.folhaCampo; if (id) { const v = calcular(e.target.value); e.target.blur(); mudarCampoDaFolha(id, v); } };
  document.addEventListener('keydown', aoTeclar, true);
  // a área mudou de tamanho (os botões de baixo): o desenho não sai de debaixo do dedo
  d.observador = new ResizeObserver(() => { if (!d) return; const r = s.getBoundingClientRect(); if (r.width && (r.width !== d.vista.l || r.height !== d.vista.a)) { const v = d.vista; v.x += (r.width - v.l) / (2 * v.k); v.y += (v.a - r.height) / (2 * v.k); v.l = r.width; v.a = r.height; desenhar(); } });
  d.observador.observe(s);
}

/** Para os testes: a folha por dentro. */
export const folhaParaTeste = { agora: () => d && { t: d.t, c: d.c, p: d.p, s: d.s, ferramenta: d.ferramenta, fazendo: d.fazendo }, ponto: (x, y) => { const r = tela().getBoundingClientRect(), [a, b] = paraTela(x, y); return [r.left + a, r.top + b]; }, terminar: terminarFolha, cancelar: cancelarFolha, campo: mudarCampoDaFolha };
