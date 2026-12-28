// As linhas "cores de cada nome" da lista: um nome por linha e uma bolinha para cada parte.
// Tocar na bolinha troca o filamento (geral, 1, 2, 3, 4).

import { el, clara } from './campos.js';
import { chavesDosNomes, acompanharFontes } from './fontes-dos-nomes.js';
import { proximaCor, variarCores } from './cores-dos-nomes.js';

export function criarCoresDosNomes({ aoMudar }) {
  const linhas = el('div', { class: 'palavras' }), conta = el('small');
  const abrir = el('details', {}, el('summary', {}, el('span', {}, 'Cores de cada nome'), ' ', conta), linhas);
  const variar = el('button', { type: 'button', class: 'botao', 'data-variar-cores': '' }, el('span', {}, 'Variar as cores'));
  const tirar = el('button', { type: 'button', class: 'botao discreto', 'data-cores-geral': '' }, 'Tirar todas');
  const caixinha = el('input', { type: 'checkbox', 'data-placas-por-cor': '' });
  const linhaPlacas = el('label', { class: 'caixa-marcar' }, caixinha, el('span', { class: 'marca', 'aria-hidden': 'true' }), el('span', {}, 'Cada combinação de cores na sua placa'));
  const dica = el('p', { class: 'dica' }, 'Toque na bolinha para trocar a cor daquele nome. Tracejada = a cor geral.');
  const elemento = el('div', { class: 'fontes-dos-nomes cores-dos-nomes' }, abrir, el('div', { class: 'botoes-fontes' }, variar, tirar), linhaPlacas, dica);
  let itens = [], cores = {}, campos = [], slots = [], vez = 0;

  function desenhar() {
    const proprias = itens.filter((x) => cores[x.chave]).length;
    conta.textContent = proprias ? `(${proprias} com cor própria)` : '';
    tirar.hidden = linhaPlacas.hidden = !proprias;
    dica.hidden = !abrir.open;
    if (!abrir.open) return;
    const focada = document.activeElement && document.activeElement.dataset.corDe;
    linhas.replaceChildren(
      el('div', { class: 'linha-cores titulos' }, el('span'), ...campos.map((c) => el('span', {}, c.curto))),
      ...itens.map(({ chave, nome }) => el('div', { class: 'linha-cores', 'data-nome-cor': chave }, el('span', { class: 'nome-palavra' }, nome), ...campos.map((c) => {
        const propria = (cores[chave] || {})[c.k], s = slots[(propria || c.geral) - 1];
        const bolinha = el('span', { class: 'bolinha' }, String(s.n));
        bolinha.style.background = s.cor;
        bolinha.style.color = clara(s.cor) ? '#15171a' : '#ffffff';
        const b = el('button', { type: 'button', class: `slot${propria ? '' : ' da-geral'}`, 'data-cor-de': `${chave}|${c.k}`, 'aria-label': `${c.curto} de ${nome}: ${s.nome}${propria ? '' : ' (geral)'}` }, bolinha);
        b.addEventListener('click', () => mudou(proximaCor(cores, chave, c.k)));
        return b;
      }))),
    );
    if (focada) for (const b of linhas.querySelectorAll('[data-cor-de]')) if (b.dataset.corDe === focada) b.focus();
  }
  const mudou = (novas) => { cores = novas; desenhar(); aoMudar(); };
  abrir.addEventListener('toggle', desenhar);
  variar.addEventListener('click', () => { abrir.open = true; mudou(variarCores(itens.map((x) => x.chave), campos, slots, vez++)); });
  tirar.addEventListener('click', () => mudou({}));

  return {
    elemento,
    get cores() { return cores; },
    get separar() { return caixinha.checked; },
    /** Abriu outra receita: estas são as cores dela (a lista vem no atualizar seguinte). */
    definir(novas, separar) { cores = { ...novas }; caixinha.checked = separar; itens = []; },
    /** nomes: os da lista. partes: [{ k, curto, geral, sobre? }], a base primeiro. filamentos: os 4 do AMS. */
    atualizar(nomes, partes, filamentos) {
      campos = partes;
      slots = filamentos;
      if (!nomes.length) return cores; // apagou tudo para colar de novo: não esquece as cores
      const novos = chavesDosNomes(nomes).map((chave, i) => ({ chave, nome: nomes[i] }));
      if (itens.length) cores = acompanharFontes(itens.map((x) => x.chave), novos.map((x) => x.chave), cores);
      itens = novos;
      desenhar();
      return cores;
    },
  };
}
