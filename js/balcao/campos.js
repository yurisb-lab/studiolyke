// Campos que se repetem nos formulários do Balcão: fontes, filamentos do AMS e enfeites.

import { FONTES } from '../base/fontes.js';
import { ENFEITES, iconeDoEnfeite } from './enfeites.js';
import { SLOTS } from './padroes.js';

export const familiaCss = (f) => `"L ${f.arquivo.replace(/-[^-]*\.ttf$/, '')}"`;

/** A grade de fontes (cada cartão mostra a amostra na própria letra). */
export function montarFontes(caixa, nomeCampo = 'fonte') {
  caixa.replaceChildren();
  for (const f of FONTES) {
    const l = document.createElement('label');
    l.className = 'fonte';
    l.title = `${f.nome} (${f.licenca})`;
    const r = document.createElement('input');
    r.type = 'radio';
    r.name = nomeCampo;
    r.value = f.id;
    const amostra = document.createElement('span');
    amostra.className = 'amostra';
    amostra.style.fontFamily = `${familiaCss(f)}, system-ui, sans-serif`;
    const nome = document.createElement('span');
    nome.className = 'nome-fonte';
    nome.textContent = f.nome;
    l.append(r, amostra, nome);
    caixa.append(l);
  }
}

/** Os quatro filamentos do AMS. */
export function montarSlots(caixa, nomeCampo) {
  caixa.replaceChildren();
  for (const s of SLOTS) {
    const l = document.createElement('label');
    l.className = 'slot';
    l.title = `Filamento ${s.n}: ${s.nome}`;
    const r = document.createElement('input');
    r.type = 'radio';
    r.name = nomeCampo;
    r.value = String(s.n);
    r.setAttribute('aria-label', `Filamento ${s.n}, ${s.nome}`);
    const b = document.createElement('span');
    b.className = 'bolinha';
    b.style.background = s.cor;
    b.style.color = clara(s.cor) ? '#15171a' : '#ffffff';
    b.textContent = String(s.n);
    l.append(r, b);
    caixa.append(l);
  }
}

/** Os botões das formas de enfeite (o ícone é desenhado depois que o Clipper2 chega). */
export function montarFormas(caixa) {
  const campo = caixa.dataset.campo;
  caixa.replaceChildren();
  const lista = [...(caixa.dataset.nenhum ? [{ id: 'nenhum', nome: 'Nenhum' }] : []), ...ENFEITES];
  for (const e of lista) {
    const l = document.createElement('label');
    l.className = 'forma';
    l.title = e.nome;
    const r = document.createElement('input');
    r.type = 'radio';
    r.name = campo;
    r.value = e.id;
    r.setAttribute('aria-label', e.nome);
    let figura;
    if (e.id === 'nenhum') {
      figura = document.createElement('span');
      figura.className = 'sem';
    } else {
      figura = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      figura.setAttribute('viewBox', '-11 -11 22 22');
      figura.setAttribute('aria-hidden', 'true');
      figura.dataset.forma = e.id;
    }
    const nome = document.createElement('span');
    nome.className = 'nome-forma';
    nome.textContent = e.nome;
    l.append(r, figura, nome);
    caixa.append(l);
  }
}

/** Desenha os ícones das formas (precisa do Clipper2). */
export function desenharIcones() {
  const icones = new Map(ENFEITES.map((e) => [e.id, iconeDoEnfeite(e.id)]));
  document.querySelectorAll('.forma svg[data-forma]').forEach((svg) => {
    const ic = icones.get(svg.dataset.forma);
    svg.innerHTML = `<path class="corpo" fill-rule="evenodd" d="${ic.d}"/>${ic.miolo ? `<path class="miolo" d="${ic.miolo}"/>` : ''}`;
  });
}

function clara(cor) {
  const n = parseInt(cor.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150;
}
