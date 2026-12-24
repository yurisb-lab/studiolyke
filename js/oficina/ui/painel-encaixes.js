// Painel "Conectores do corte" (etapa 2.1b): o desenho da face cortada com os
// conectores numerados (arrastar com o mouse, o dedo ou a S Pen), a lista e os
// ajustes do conector escolhido.

import { boca, nomeDoConector, MOTIVOS, COMPRIMENTO_BISCOITO, DIAMETRO_PINO, DIAMETRO_IMA, ALTURA_IMA, COMPRIMENTO_FIO, redondo, ladoChato } from '../nucleo/encaixes.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (x, casas = 1) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: casas });
const segmento = (grupo, valor, atual, texto, titulo = '') => `<button type="button" class="segmento${valor === atual ? ' ativo' : ''}" data-${grupo}="${valor}" aria-pressed="${valor === atual}"${titulo ? ` title="${esc(titulo)}"` : ''}>${texto}</button>`;

/**
 * Vista da face: o plano visto de frente (do lado de cima do corte), com "para cima"
 * no Z do mundo quando o corte é em pé e no Y quando é deitado.
 * Devolve { paraTela(x, y) → [X, Y], doTela(X, Y) → [x, y] } (Y da tela para baixo).
 */
export function vistaDaFace(normal, base) {
  const n = normal;
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  const w = [n[0] / l, n[1] / l, n[2] / l];
  const ref = Math.abs(w[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0];
  const d = ref[0] * w[0] + ref[1] * w[1] + ref[2] * w[2];
  let cima = [ref[0] - d * w[0], ref[1] - d * w[1], ref[2] - d * w[2]];
  const lc = Math.hypot(...cima) || 1;
  cima = cima.map((x) => x / lc);
  const direita = [cima[1] * w[2] - cima[2] * w[1], cima[2] * w[0] - cima[0] * w[2], cima[0] * w[1] - cima[1] * w[0]];
  const pt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const { u, v } = base;
  // (x, y) no plano → (direita, cima)
  const ru = pt(u, direita), rv = pt(v, direita), cu = pt(u, cima), cv = pt(v, cima);
  return {
    paraTela: (x, y) => [x * ru + y * rv, -(x * cu + y * cv)],
    doTela: (X, Y) => {
      const a = X, b = -Y; // a = x·ru + y·rv, b = x·cu + y·cv
      const det = ru * cv - rv * cu || 1;
      return [(a * cv - b * rv) / det, (ru * b - cu * a) / det];
    },
    // ângulo do comprimento na tela (graus, sentido da tela)
    anguloNaTela: (ang) => {
      const ex = Math.cos(ang), ey = Math.sin(ang);
      return (Math.atan2(-(ex * cu + ey * cv), ex * ru + ey * rv) * 180) / Math.PI;
    },
  };
}

/** Caminho SVG das regiões (contorno e furos, regra par-ímpar). */
function caminho(regioes, vista) {
  const partes = [];
  for (const r of regioes) {
    for (const l of [r.fora, ...r.furos]) {
      const xy = l.xy;
      let d = '';
      for (let i = 0; i < xy.length; i += 2) {
        const [X, Y] = vista.paraTela(xy[i], xy[i + 1]);
        d += `${i ? 'L' : 'M'}${X.toFixed(2)} ${Y.toFixed(2)}`;
      }
      partes.push(`${d}Z`);
    }
  }
  return partes.join('');
}

/** O furo em D: o arco de raio r e o lado chato à direita (antes do giro), a f do centro. */
function desenhoEmD(r, f) {
  const y = Math.sqrt(Math.max(0, r * r - f * f)).toFixed(2);
  return `<path d="M${f.toFixed(2)} ${y}A${r.toFixed(2)} ${r.toFixed(2)} 0 1 1 ${f.toFixed(2)} -${y}Z"></path>`;
}

/** Desenho de um conector (grupo SVG), na posição da tela. */
export function desenhoDoConector(c, vista, { escolhido = false, problema = null } = {}) {
  const [X, Y] = vista.paraTela(c.x, c.y);
  const { a, b } = boca(c);
  const giro = redondo(c) && !c.chato && c.tipo !== 'dobradica' ? 0 : vista.anguloNaTela(c.ang);
  const lado = (x0, x1, r) => `<rect x="${x0.toFixed(2)}" y="${(-r).toFixed(2)}" width="${(x1 - x0).toFixed(2)}" height="${(2 * r).toFixed(2)}" rx="0.6"></rect>`;
  const forma = c.tipo === 'dobradica' // as duas bochechas e a lingueta no meio
    ? lado(c.a[0], -c.w / 2 - c.folga, c.r) + lado(-c.w / 2, c.w / 2, c.r) + lado(c.w / 2 + c.folga, c.a[1], c.r)
    : c.tipo === 'ima'
    ? `<circle r="${a.toFixed(2)}"></circle><circle class="ima" r="${(a * 0.55).toFixed(2)}"></circle>`
    : c.chato
    ? desenhoEmD(a, a - (c.D / 2 - ladoChato(c.D)))
    : redondo(c)
    ? `<circle r="${a.toFixed(2)}"></circle>`
    : `<rect x="${(-a).toFixed(2)}" y="${(-b).toFixed(2)}" width="${(2 * a).toFixed(2)}" height="${(2 * b).toFixed(2)}" rx="${Math.min(b, 1).toFixed(2)}"></rect>`;
  const texto = Math.max(2.2, Math.min(5, a * 0.5));
  return `<g class="conector${escolhido ? ' escolhido' : ''}${problema ? ' ruim' : ''}" data-conector="${c.n}" transform="translate(${X.toFixed(2)} ${Y.toFixed(2)})" tabindex="0" role="button" aria-label="Conector ${c.n}: ${esc(nomeDoConector(c))}${problema ? ` (${esc(MOTIVOS[problema] || problema)})` : ''}">
    <g class="forma" transform="rotate(${giro.toFixed(2)})">${forma}</g>
    <text y="${(texto * 0.36).toFixed(2)}" font-size="${texto.toFixed(2)}">${c.n}</text>
  </g>`;
}

/**
 * @param {HTMLElement} el
 * @param {{ painel, plano, escolhido, base, ocupado }} s — painel do passo do corte (ou null)
 */
/** Tala (2.5c) vista na face: a faixa da largura dela na borda, para dentro (o rebaixo). */
function desenhoDaTala(t, vista) {
  const d = [Math.cos(t.ang), Math.sin(t.ang)];
  const fundo = Math.max(1.5, (t.T || 2) + 0.1);
  // para dentro: o lado da normal da borda que cai na face (a faixa vai dos dois lados; a face recorta)
  const s = [-d[1], d[0]];
  const P = (a, b) => vista.paraTela(t.x + d[0] * a + s[0] * b, t.y + d[1] * a + s[1] * b).map((v) => v.toFixed(2)).join(' ');
  const w = t.W / 2;
  return `<polygon class="perfil tala" points="${P(-w, -fundo)} ${P(w, -fundo)} ${P(w, fundo)} ${P(-w, fundo)}"></polygon>`;
}

/**
 * Emenda com perfil (2.5b): a face com a faixa do dente (rabo de andorinha) ou a metade
 * mais alta (degrau) e as medidas. Para mudar, edita-se o corte no histórico.
 */
function htmlDosPerfis(p, ip, pl, vista, vb) {
  const meus = p.perfis.filter((q) => q.plano === ip);
  const L = 2 * Math.hypot(vb[2], vb[3]);
  const pts = (lista) => lista.map(([x, y]) => vista.paraTela(x, y).map((v) => v.toFixed(2)).join(' ')).join(' ');
  const desenhos = meus.map((q) => {
    const t = [Math.cos(q.ang), Math.sin(q.ang)], e = [-t[1], t[0]];
    const P = (a, b) => [q.x + t[0] * a + e[0] * b, q.y + t[1] * a + e[1] * b];
    // degrau: a metade alta é a de e < 0; andorinha: a faixa da raiz do dente
    const faixa = q.tipo === 'degrau' ? [P(-L, 0), P(L, 0), P(L, -L), P(-L, -L)] : [P(-L, -q.w / 2), P(L, -q.w / 2), P(L, q.w / 2), P(-L, q.w / 2)];
    return `<polygon class="perfil" points="${pts(faixa)}" clip-path="url(#recorte-face-${ip})"></polygon>`;
  }).join('');
  const lista = p.perfis.map((q) => `<li>${q.tipo === 'degrau'
    ? `Degrau de ${fmt(q.h)} mm`
    : `Rabo de andorinha: dente de ${fmt(q.w)} mm na raiz, ${fmt(q.ponta)} mm na ponta, ${fmt(q.h)} mm de altura`}${p.planos.length > 1 ? ` · corte ${q.plano + 1}` : ''}${q.parte ? ` · ${esc(q.parte)}` : ''}</li>`).join('');
  const planos = p.planos.length > 1 ? `<div class="segmentos pequenos" role="group" aria-label="Qual corte">
      ${p.planos.map((q, i) => segmento('encaixe-plano', String(i), String(ip), esc(q.nome || `Corte ${i + 1}`))).join('')}
    </div>` : '';
  const face = caminho(pl.regioes, vista);
  return `
    <p class="dica">Sem conectores: o formato da emenda trava as partes. A faixa escura é ${meus.some((q) => q.tipo === 'degrau') ? 'a metade mais alta do degrau' : 'o dente (na parte de baixo)'}. Para mudar a altura ou girar, desfaça o corte e corte de novo.</p>
    ${planos}
    <svg class="desenho-encaixes" id="desenho-encaixes" data-plano="${ip}" viewBox="${vb.map((x) => x.toFixed(2)).join(' ')}" role="img" aria-label="Face do corte ${ip + 1} com a emenda">
      <defs><clipPath id="recorte-face-${ip}"><path d="${face}" clip-rule="evenodd"></path></clipPath></defs>
      <path class="face" d="${face}" fill-rule="evenodd"></path>
      ${desenhos}
    </svg>
    <ul class="lista-perfis">${lista}</ul>`;
}

export function renderizarEncaixes(el, s) {
  const p = s.painel;
  if (!p || !p.planos || !p.planos.length) {
    el.innerHTML = '';
    el.hidden = true;
    return;
  }
  el.hidden = false;
  const ip = Math.min(s.plano || 0, p.planos.length - 1);
  const pl = p.planos[ip];
  const vista = vistaDaFace(pl.normal, s.base(pl.normal));
  // caixa do desenho
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of pl.regioes) {
    const xy = r.fora.xy;
    for (let i = 0; i < xy.length; i += 2) {
      const [X, Y] = vista.paraTela(xy[i], xy[i + 1]);
      x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y);
    }
  }
  if (!Number.isFinite(x0)) { x0 = -10; y0 = -10; x1 = 10; y1 = 10; }
  const m = Math.max(3, 0.06 * Math.max(x1 - x0, y1 - y0));
  const vb = [x0 - m, y0 - m, x1 - x0 + 2 * m, y1 - y0 + 2 * m];
  if (p.perfis && p.perfis.length) {
    el.innerHTML = htmlDosPerfis(p, ip, pl, vista, vb);
    return;
  }
  const meus = p.conectores.filter((c) => c.plano === ip);
  const talas = (p.talas || []).filter((t) => t.plano === ip);
  const sel = p.conectores.find((c) => c.n === s.escolhido) || null;
  const planos = p.planos.length > 1 ? `<div class="segmentos pequenos" role="group" aria-label="Qual corte">
      ${p.planos.map((q, i) => segmento('encaixe-plano', String(i), String(ip), esc(q.nome || `Corte ${i + 1}`))).join('')}
    </div>` : '';
  const lista = p.conectores.length ? `<ol class="lista-encaixes">
      ${p.conectores.map((c) => `<li><button type="button" class="botao item-encaixe${c.n === s.escolhido ? ' ativo' : ''}${c.cabe ? '' : ' ruim'}" data-encaixe-escolher="${c.n}" aria-pressed="${c.n === s.escolhido}">
        <span class="num">${c.n}</span><span>${esc(nomeDoConector(c))}${p.planos.length > 1 ? ` · ${esc(p.planos[c.plano]?.nome || `corte ${c.plano + 1}`)}` : ''}${c.cabe ? '' : `<small>não coube: ${esc(MOTIVOS[c.motivo] || c.motivo || '')}</small>`}</span>
      </button></li>`).join('')}
    </ol>` : '<p class="dica">Nenhum conector neste corte.</p>';
  const ajustes = sel ? `<div class="ajustes-encaixe" id="ajustes-encaixe" data-n="${sel.n}">
      <div class="segmentos pequenos" role="group" aria-label="Tipo do conector ${sel.n}">
        ${segmento('encaixe-tipo', 'biscoito', sel.tipo, 'Biscoito')}
        ${segmento('encaixe-tipo', 'pino', sel.tipo, 'Pino')}
        ${segmento('encaixe-tipo', 'fio', sel.tipo, 'Filamento', 'Furo para um pedaço do próprio filamento de 1,75 mm: cabe onde o pino não cabe')}
        ${segmento('encaixe-tipo', 'ima', sel.tipo, 'Ímã')}
      </div>
      ${sel.tipo === 'bola' ? `<p class="dica">${sel.membro ? 'A maior bola que coube.' : 'Medida fixa, para trocar a cabeça entre bonecos.'} Arraste no desenho para mudar de lugar.</p>` : sel.tipo === 'dobradica'
        ? '<p class="dica">O tamanho segue a face: arraste no desenho para mudar de lugar.</p>\n        <button type="button" class="botao" data-encaixe-girar="180" title="Dobra para o lado contrário">⇄ Dobrar para o outro lado</button>' : sel.tipo === 'ima'
        ? `<label class="campo-mm" title="Diâmetro do ímã"><span class="pre">Ø</span><input type="number" id="encaixe-tamanho" min="${DIAMETRO_IMA[0]}" max="${DIAMETRO_IMA[1]}" step="0.5" value="${sel.D}" inputmode="decimal"><span>mm</span></label>
        <label class="campo-mm" title="Altura do ímã"><span class="pre">↕</span><input type="number" id="encaixe-altura" min="${ALTURA_IMA[0]}" max="${ALTURA_IMA[1]}" step="0.5" value="${sel.H}" inputmode="decimal"><span>mm</span></label>`
        : sel.tipo === 'pino'
        ? `<label class="campo-mm" title="Diâmetro do pino"><span class="pre">Ø</span><input type="number" id="encaixe-tamanho" min="${DIAMETRO_PINO[0]}" max="${DIAMETRO_PINO[1]}" step="0.5" value="${sel.D}" inputmode="decimal"><span>mm</span></label>
        <label class="interruptor" title="Furo e pino com um lado chato: a parte não gira"><input type="checkbox" id="encaixe-chato"${sel.chato ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Lado chato (não gira)</span></label>
        ${sel.chato ? '<button type="button" class="botao" data-encaixe-girar="90" title="Virar o lado chato 90°">↻ 90°</button>' : ''}`
        : sel.tipo === 'fio'
        ? `<label class="campo-mm" title="Comprimento do pedaço de filamento"><span class="pre">↔</span><input type="number" id="encaixe-tamanho" min="${COMPRIMENTO_FIO[0]}" max="${COMPRIMENTO_FIO[1]}" step="1" value="${sel.L}" inputmode="decimal"><span>mm</span></label>`
        : `<label class="campo-mm" title="Comprimento do biscoito"><span class="pre">↔</span><input type="number" id="encaixe-tamanho" min="${COMPRIMENTO_BISCOITO[0]}" max="${COMPRIMENTO_BISCOITO[1]}" step="1" value="${sel.C}" inputmode="decimal"><span>mm</span></label>
        <button type="button" class="botao" data-encaixe-girar="-15" title="Girar 15° para a esquerda" aria-label="Girar 15° para a esquerda">↺ 15°</button>
        <button type="button" class="botao" data-encaixe-girar="15" title="Girar 15° para a direita" aria-label="Girar 15° para a direita">↻ 15°</button>
        <button type="button" class="botao" data-encaixe-girar="90" title="Girar 90°">↻ 90°</button>`}
      <button type="button" class="botao discreto" data-encaixe-tirar>Tirar o ${sel.n}</button>
    </div>` : '';
  el.innerHTML = `
    <p class="dica">${p.manual ? 'Postos à mão.' : 'Escolhidos sozinhos.'} Arraste um conector no desenho para mudar de lugar; toque para escolher. A face aparece vista de cima do corte.</p>
    ${planos}
    <svg class="desenho-encaixes" id="desenho-encaixes" data-plano="${ip}" viewBox="${vb.map((x) => x.toFixed(2)).join(' ')}" role="group" aria-label="Face do corte ${ip + 1} com ${meus.length} conector${meus.length === 1 ? '' : 'es'}">
      <path class="face" d="${caminho(pl.regioes, vista)}" fill-rule="evenodd"></path>
      ${meus.map((c) => desenhoDoConector(c, vista, { escolhido: c.n === s.escolhido, problema: c.cabe ? null : c.motivo })).join('')}
      ${talas.map((t) => desenhoDaTala(t, vista)).join('')}
    </svg>
    ${lista}
    ${talas.length ? `<ul class="lista-perfis">${talas.map((t) => `<li>${esc(t.nome || 'Tala')} · ${t.rebaixada ? 'rebaixada (rente à peça)' : 'por cima (sem rebaixo)'}</li>`).join('')}</ul>` : ''}
    ${ajustes}
    <div class="botoes-encaixe">
      <button type="button" class="botao" data-encaixe-por${s.ocupado ? ' disabled' : ''}>＋ Pôr conector</button>
      <button type="button" class="botao discreto" data-encaixe-auto${p.manual && !s.ocupado ? '' : ' disabled'} title="Volta a escolher sozinho (tamanho, quantos e onde)">Automático</button>
    </div>`;
}
