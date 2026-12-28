// O quadro "As 4 cores do AMS" dos produtos com cores livres: toque num filamento e escolha a cor.

import { CORES_PRONTAS, slotsDasCores } from './cores-livres.js';
import { el, clara } from './campos.js';

/** { elemento, mostrar(cores) }. aoMudar(cores): as quatro cores novas. */
export function criarCoresLivres({ aoMudar }) {
  let cores = [], aberto = 0;
  const filamentos = el('div', { class: 'slots', role: 'group', 'aria-label': 'As 4 cores do AMS' });
  const prontas = el('div', { class: 'cores-prontas' });
  const outra = el('input', { type: 'color', 'aria-label': 'Outra cor' });
  const painel = el('div', { class: 'escolher-cor', hidden: true }, el('p', { class: 'dica' }), prontas, el('label', { class: 'outra-cor' }, outra, el('span', {}, 'Outra cor')));
  const elemento = el('div', { class: 'cores-livres' }, el('div', { class: 'linha-cor' }, el('span', {}, 'No AMS'), filamentos), painel,
    el('p', { class: 'dica' }, 'Toque num filamento para trocar a cor. Aqui os quatro são livres.'));

  const trocar = (cor) => { const novas = [...cores]; novas[aberto - 1] = cor.toUpperCase(); aoMudar(novas); };
  prontas.append(...CORES_PRONTAS.map((c) => {
    const b = el('button', { type: 'button', class: 'cor-pronta', title: c.nome, 'aria-label': c.nome, 'data-cor': c.cor });
    b.style.background = c.cor;
    b.addEventListener('click', () => trocar(c.cor));
    return b;
  }));
  // (o formulário também escuta "input" e "change": a cor muda só por aqui)
  outra.addEventListener('input', (e) => e.stopPropagation());
  outra.addEventListener('change', (e) => { e.stopPropagation(); trocar(outra.value); });

  function desenhar() {
    const slots = slotsDasCores(cores);
    filamentos.replaceChildren(...slots.map((s) => {
      const bolinha = el('span', { class: 'bolinha' }, String(s.n));
      bolinha.style.background = s.cor;
      bolinha.style.color = clara(s.cor) ? '#15171a' : '#ffffff';
      const b = el('button', { type: 'button', class: 'slot', 'data-filamento': s.n, 'aria-pressed': String(aberto === s.n), title: s.nome, 'aria-label': `Trocar a cor do filamento ${s.n} (${s.nome})` }, bolinha);
      b.addEventListener('click', () => { aberto = aberto === s.n ? 0 : s.n; desenhar(); });
      return b;
    }));
    painel.hidden = !aberto;
    if (!aberto) return;
    painel.querySelector('.dica').textContent = `Filamento ${aberto}: ${slots[aberto - 1].nome}`;
    outra.value = cores[aberto - 1].toLowerCase();
    prontas.querySelectorAll('.cor-pronta').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cor === cores[aberto - 1])));
  }
  return { elemento, mostrar(novas) { cores = novas; desenhar(); } };
}
