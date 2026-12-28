// "Meus arquivos" (4.9a): o desenho da peça vista de frente para o texto, com as letras pintadas.
// Tocar num pedaço marca ou desmarca. É um SVG leve: acerta letra pequena no celular melhor que
// tocar no 3D, e não pesa no PC de 4 GB.

import { caixa, caminhoSvgDaForma, girar, unir, aliviar } from '../../base/formas2d.js';

const NS = 'http://www.w3.org/2000/svg';
const no = (nome, atributos) => { const e = document.createElementNS(NS, nome); for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v); return e; };
const ALCANCE = 26; // px: o dedo não precisa acertar o pingo do i em cheio

/**
 * Desenha o achado dentro de "lugar". giro: quanto desentortar (o da fonte, ou o do achado).
 * aoTocar(i) é chamado com o número do pedaço.
 */
export function desenharAchado(lugar, achado, giro, aoTocar) {
  const reto = (f) => aliviar(girar(f, -giro), 0.03);
  const pedacos = achado.pedacos.map((p) => reto(p.forma)), c = caixa(unir(...pedacos)), f = caixa(reto(achado.fundo));
  // perto do texto, mas com um pouco da peça em volta para ele se achar
  const folga = 0.35 * Math.max(c.altura, c.largura * 0.3);
  const x0 = Math.max(f.x0 - 1, c.x0 - folga), x1 = Math.min(f.x1 + 1, c.x1 + folga), y0 = Math.max(f.y0 - 1, c.y0 - folga), y1 = Math.min(f.y1 + 1, c.y1 + folga);
  const svg = no('svg', { viewBox: `${x0} ${-y1} ${x1 - x0} ${y1 - y0}`, class: 'desenho-texto', role: 'group', 'aria-label': 'As letras achadas na peça' });
  svg.append(no('path', { d: caminhoSvgDaForma(reto(achado.fundo)), class: 'fundo' }));
  const nos = pedacos.map((p, i) => {
    const e = no('path', { d: caminhoSvgDaForma(p), class: 'pedaco', role: 'checkbox', tabindex: '0', 'data-pedaco': i, 'aria-checked': String(!!achado.pedacos[i].marcado), 'aria-label': `Pedaço ${i + 1}` });
    e.addEventListener('keydown', (ev) => { if (ev.key === ' ' || ev.key === 'Enter') { ev.preventDefault(); aoTocar(i); } });
    return e;
  });
  svg.append(...nos);
  svg.addEventListener('click', (ev) => {
    let alvo = ev.target.closest('.pedaco');
    if (!alvo) { // o mais perto do dedo
      let perto = ALCANCE;
      for (const e of nos) {
        const r = e.getBoundingClientRect();
        const d = Math.hypot(Math.max(r.left - ev.clientX, 0, ev.clientX - r.right), Math.max(r.top - ev.clientY, 0, ev.clientY - r.bottom));
        if (d < perto) { perto = d; alvo = e; }
      }
    }
    if (alvo) aoTocar(Number(alvo.dataset.pedaco));
  });
  lugar.replaceChildren(svg);
}

/** Só troca o que está marcado (sem redesenhar: o foco do teclado fica onde estava). */
export function marcarNoDesenho(lugar, achado) {
  lugar.querySelectorAll('.pedaco').forEach((e, i) => e.setAttribute('aria-checked', String(!!achado.pedacos[i].marcado)));
}
