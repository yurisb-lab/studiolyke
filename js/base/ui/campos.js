// Campos de formulário comuns ao Balcão e à Personalização: a lista de fontes e os filamentos
// do AMS. O estilo deles fica em css/formulario.css.

import { FONTES, NOMES_ESTILO } from '../fontes.js';
import { SLOTS_AMS } from '../filamentos-ams.js';

/** Cria um elemento: el('p', { class: 'dica' }, 'texto', filho…). */
export function el(nome, atributos = {}, ...filhos) {
  const e = document.createElement(nome);
  for (const [k, v] of Object.entries(atributos)) if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  e.append(...filhos.filter((f) => f != null));
  return e;
}

/** A letra da fonte do catálogo na tela (css/formulario.css). */
export const familiaCss = (f) => `"L ${f.arquivo.replace(/-[^-]*\.ttf$/, '')}"`;

/** Lista suspensa de fontes, por grupo. geral: o texto da primeira opção (segue a fonte geral). */
export function seletorDeFonte(rotulo, valor = '', geral = 'Fonte geral') {
  const s = document.createElement('select');
  s.setAttribute('aria-label', rotulo);
  s.append(new Option(geral, ''));
  for (const [id, nome] of Object.entries(NOMES_ESTILO)) {
    const g = document.createElement('optgroup');
    g.label = nome;
    g.append(...FONTES.filter((f) => f.estilo === id).map((f) => new Option(f.nome, f.id)));
    s.append(g);
  }
  s.value = valor;
  return s;
}

/** Os quatro filamentos do AMS (ou os de uma lista própria: js/balcao/cores-livres.js). */
export function montarSlots(caixa, nomeCampo, slots = SLOTS_AMS) {
  const escolhido = (caixa.querySelector('input:checked') || {}).value;
  caixa.replaceChildren();
  for (const s of slots) {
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
    r.checked = r.value === escolhido;
    l.append(r, b);
    caixa.append(l);
  }
}

/** Cor clara? (texto escuro por cima) */
export function clara(cor) {
  const n = parseInt(cor.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150;
}
