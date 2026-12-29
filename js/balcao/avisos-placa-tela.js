// Os avisos da placa na tela (Balcão, etapa 4.12a): um cartão de cada vez, o que mais custa
// primeiro, com o desenho das alturas, a explicação e os botões que resolvem.
// As contas e os textos ficam em avisos-placa.js.

import { el } from './campos.js';
import { O_QUE_E } from './avisos-placa.js';

const ICONES = {
  tempo: 'M12 7v5l3.2 2M12 3.8a8.2 8.2 0 1 0 0 16.4 8.2 8.2 0 0 0 0-16.4z',
  lixo: 'M5 7h14M9.5 7V4.8h5V7M7 7l.8 12.2h8.4L17 7M10.3 10.5v5.5M13.7 10.5v5.5',
  placa: 'M4 8l8-4 8 4-8 4zM4 12l8 4 8-4M4 16l8 4 8-4',
};
const SVG = 'http://www.w3.org/2000/svg';
const svg = (tag, a = {}) => { const s = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(a)) s.setAttribute(k, String(v)); return s; };
const icone = (qual) => { const s = svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }); s.append(svg('path', { d: ICONES[qual], fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })); return s; };

/** As peças vistas de lado, com um tracinho na altura em que cada uma troca de cor. */
export function desenhoDeLado({ pecas, tipo }, slots) {
  const n = pecas.length, largo = 40, vao = 14, alto = Math.max(...pecas.map((p) => (p.length ? p[p.length - 1].z1 : 0)), 1), escala = 46 / alto, chao = 58;
  const s = svg('svg', { width: n * largo + (n + 1) * vao, height: 66, viewBox: `0 0 ${n * largo + (n + 1) * vao} 66`, class: 'desenho-lado', role: 'img', 'aria-label': tipo === 'alturas' ? 'Peças vistas de lado: a cor troca em alturas diferentes' : 'Peças vistas de lado: cada uma com as suas cores' });
  s.append(svg('line', { x1: 2, x2: n * largo + (n + 1) * vao - 2, y1: chao + 0.5, y2: chao + 0.5, class: 'mesa' }));
  pecas.forEach((faixas, i) => {
    const x = vao + i * (largo + vao);
    let troca = null;
    for (const f of faixas) {
      f.cores.forEach((c, j) => s.append(svg('rect', { x: x + (largo / f.cores.length) * j, y: chao - f.z1 * escala, width: largo / f.cores.length, height: Math.max(0.6, (f.z1 - f.z0) * escala + 0.2), fill: (slots[c - 1] || slots[0]).cor })));
      if (troca === null && f.z0 > 0) troca = f.z0;
    }
    const topo = faixas.length ? faixas[faixas.length - 1].z1 : 0;
    s.append(svg('rect', { x, y: chao - topo * escala, width: largo, height: topo * escala, class: 'borda' }));
    if (troca !== null) s.append(svg('line', { x1: x - 6, x2: x + largo + 6, y1: chao - troca * escala, y2: chao - troca * escala, class: 'troca' }));
  });
  return s;
}

/** aoEscolher(acao, cartao): tocou num botão que resolve. Devolve { elemento, mostrar(analise, slots) }. */
export function criarAvisosDaPlaca({ aoEscolher }) {
  const elemento = el('div', { class: 'avisos-placa', 'aria-live': 'polite' });
  elemento.hidden = true;
  let analise = null, slots = [], tudo = false;
  const aceitos = new Set(); // "Deixar assim": some até a situação mudar
  const situacao = (c) => `${c.id}:${c.nivel}:${c.porque}`;

  function cartao(c) {
    const caixa = el('section', { class: `cartao-aviso ${c.nivel}`, 'data-aviso': c.id }, el('h3', {}, el('span', { class: 'sinal', 'aria-hidden': 'true' }), c.titulo));
    if (c.vai.length) {
      const fatos = el('ul', { class: 'fatos' }, ...c.vai.map((v) => el('li', {}, icone(v.icone), el('span', {}, el('strong', {}, `${v.nome}: `), v.texto))));
      caixa.append(c.desenho && c.desenho.pecas.length > 1 ? el('div', { class: 'fatos-e-desenho' }, fatos, desenhoDeLado(c.desenho, slots)) : fatos);
    }
    caixa.append(el('p', {}, ...(c.vai.length ? [el('strong', {}, 'Por quê? ')] : []), c.porque));
    if (c.resolver) caixa.append(el('p', {}, el('strong', {}, 'Como resolver: '), c.resolver));
    if (c.botoes.length) caixa.append(el('div', { class: 'botoes-aviso' }, ...c.botoes.map((b, i) => {
      const bt = el('button', { type: 'button', class: `botao${i ? '' : ' principal'}`, 'data-resolver': b.acao }, el('span', {}, b.rotulo, ...(b.nota ? [el('small', {}, b.nota)] : [])));
      bt.addEventListener('click', () => { if (b.acao === 'assim') { aceitos.add(situacao(c)); desenhar(); } aoEscolher(b.acao, c); });
      return bt;
    })));
    if (c.vai.length) caixa.append(el('details', { class: 'o-que-e' }, el('summary', {}, 'O que é purga? E torre?'), ...Object.values(O_QUE_E).map((t) => el('p', {}, t)), el('p', {}, 'Os números são uma estimativa. O valor exato aparece no Bambu Studio, depois de fatiar.')));
    return caixa;
  }

  function desenhar() {
    const lista = analise ? analise.cartoes.filter((c) => !aceitos.has(situacao(c))) : [];
    elemento.hidden = !lista.length;
    const resto = lista.length - 1, mais = el('button', { type: 'button', class: 'botao discreto ver-mais', 'data-ver-mais': '' }, tudo ? 'Ver menos' : `Ver mais ${resto} ${resto === 1 ? 'aviso' : 'avisos'}`);
    mais.addEventListener('click', () => { tudo = !tudo; desenhar(); });
    elemento.replaceChildren(...(tudo ? lista : lista.slice(0, 1)).map(cartao), ...(resto > 0 ? [mais] : []));
  }

  return {
    elemento,
    /** O aviso que ainda está na tela (o "Deixar assim" tira). */
    get aberto() { return !elemento.hidden; },
    mostrar(nova, filamentos) { analise = nova; slots = filamentos; desenhar(); },
  };
}
