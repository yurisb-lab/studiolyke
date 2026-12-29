// "O que vai no kit" na tela (Balcão, etapa 4.12f): os pacotes, a lista de itens com a quantidade
// e os guardados que podem entrar. As contas estão em kit.js.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import * as armazenamento from '../../base/armazenamento.js';
import { avisar } from '../../base/ui/paineis.js';
import { perguntar } from '../../base/ui/perguntar.js';
import { el } from '../campos.js';
import { ENFEITES } from '../enfeites.js';
import { pecasGuardadas } from '../guardados-do-balcao.js';
import { novoId } from '../bandeja.js';
import { ITENS_DO_KIT, FORMATOS_DO_KIT, MAX_ITENS_DO_KIT, MAX_DE_CADA, PACOTES_PRONTOS, nomeDoItem, resumoDosItens, receitaDoPacote, aplicarPacote, definirPacotes, serveNoKit } from './kit.js';

const CHAVE = 'balcao-pacotes'; // em 'preferencias': [{ id, nome, receita }]

/**
 * receita(): a que está na tela; aoMudar(): a lista mudou; aoAplicar(receita): escolheu um pacote.
 * Devolve { elemento, valor, definir(itens), carregar() }.
 */
export function criarItensDoKit({ receita, aoMudar, aoAplicar }) {
  let itens = [], meus = [], guardados = [], aberto = null; // aberto: o pacote do Yuri que está valendo
  const fila = el('div', { class: 'pacotes', role: 'group', 'aria-label': 'Pacotes' }), ul = el('ul', { class: 'itens-do-kit' });
  const mais = el('select', { class: 'mais-um-item', 'aria-label': 'Pôr mais um item no kit' });
  const nome = el('input', { type: 'text', class: 'campo-nome campo-linha2', maxlength: 40, placeholder: 'Ex.: Festa do João', 'aria-label': 'Nome do pacote', enterkeyhint: 'done', spellcheck: 'false' });
  const guardar = el('button', { type: 'button', class: 'botao' }, el('span', {}, 'Guardar pacote'));
  const elemento = el('div', { class: 'monta-kit' }, el('p', { class: 'dica' }, 'Comece por um pacote e mude o que quiser. Depois guarde com nome, para usar de novo.'), fila, ul, mais,
    el('div', { class: 'guardar-pacote' }, nome, guardar), el('p', { class: 'dica' }, 'O pacote guarda os itens e o visual (fonte, contorno, cores e tamanhos), sem os nomes das crianças. Na lista da turma, escreva o nome do pacote no fim da linha para dar um diferente a cada criança.'));

  const iguais = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function mudar(novos) { itens = novos; desenhar(); aoMudar(); }

  function desenhar() {
    const marcado = aberto || (PACOTES_PRONTOS.find((p) => iguais(p.receita.itens, itens)) || {}).id;
    fila.replaceChildren(...[...meus, ...PACOTES_PRONTOS].map((p) => {
      const meu = meus.includes(p), b = el('button', { type: 'button', class: 'pacote', 'data-pacote': p.id, 'aria-pressed': String(p.id === marcado) }, el('strong', {}, p.nome), el('small', {}, resumoDosItens(p.receita.itens)));
      return el('div', { class: `caixa-pacote${meu ? ' meu' : ''}` }, b, meu ? el('button', { type: 'button', class: 'botao-icone apagar-guardado', 'data-apagar-pacote': p.id, 'aria-label': `Apagar o pacote ${p.nome}`, title: 'Apagar o pacote' }, '×') : null);
    }));
    ul.replaceChildren(...itens.map((x, i) => {
      const n = nomeDoItem(x), passo = (d, t, rotulo) => el('button', { type: 'button', class: 'passo', 'data-passo': `${i}:${d}`, 'aria-label': `${rotulo}: ${n}` }, t);
      const escolhas = x.receita ? null : x.tipo === 'pingente' ? ENFEITES.map((e) => [e.id, e.nome]) : x.tipo === 'chaveiro' ? FORMATOS_DO_KIT : null;
      return el('li', { 'data-item-kit': i }, el('div', { class: 'linha-kit' },
        el('span', { class: 'texto-visual' }, el('strong', {}, n), el('small', {}, x.receita ? 'guardado seu: só o nome muda' : 'combina com o kit')),
        el('span', { class: 'conta-item', role: 'group', 'aria-label': `Quantos: ${n}` }, passo(-1, '−', x.qtd > 1 ? 'Menos um' : 'Tirar'), el('b', { class: 'quantos-kit' }, String(x.qtd)), passo(1, '+', 'Mais um')),
        el('button', { type: 'button', class: 'botao-icone apagar-guardado', 'data-tirar-kit': i, 'aria-label': `Tirar do kit: ${n}`, title: 'Tirar do kit' }, '×')),
      escolhas ? el('select', { 'data-forma-kit': i, 'aria-label': x.tipo === 'pingente' ? 'Forma do pingente' : 'Base deste chaveiro' }, el('option', { value: '' }, x.tipo === 'pingente' ? 'Forma: a do enfeite do kit' : 'Base: a mesma do kit'), ...escolhas.map(([v, t]) => el('option', { value: v, ...(v === x.forma ? { selected: true } : {}) }, t))) : null);
    }));
    const servem = guardados.filter((g) => serveNoKit(g.tipo));
    mais.replaceChildren(el('option', { value: '' }, itens.length ? '+ Pôr mais um item…' : '+ Pôr um item…'), el('optgroup', { label: 'Combinando com o kit' }, ...ITENS_DO_KIT.map((x) => el('option', { value: `t:${x.id}` }, x.nome))),
      ...(servem.length ? [el('optgroup', { label: 'Dos seus guardados (só troca o nome)' }, ...servem.map((g) => el('option', { value: `g:${g.id}` }, g.rotulo)))] : [el('optgroup', { label: 'Dos seus guardados' }, el('option', { disabled: true }, 'Guarde uma peça em outro produto para ela aparecer aqui'))]));
    mais.disabled = itens.length >= MAX_ITENS_DO_KIT;
  }

  elemento.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    e.stopPropagation(); // (o formulário do produto tem os botões dele)
    const d = b.dataset;
    if (b === guardar) guardarPacote();
    else if (d.pacote) {
      const p = [...meus, ...PACOTES_PRONTOS].find((x) => x.id === d.pacote);
      aberto = meus.includes(p) ? p.id : null;
      nome.value = aberto ? p.nome : '';
      aoAplicar(aplicarPacote(receita(), p)); // (a lista logo abaixo mostra o que entrou)
    } else if (d.apagarPacote) apagarPacote(d.apagarPacote);
    else if (d.passo) {
      const [i, passo] = d.passo.split(':').map(Number), qtd = itens[i].qtd + passo;
      if (qtd > MAX_DE_CADA) return;
      mudar(qtd < 1 ? itens.filter((_, k) => k !== i) : itens.map((x, k) => (k === i ? { ...x, qtd } : x)));
      const de = ul.querySelector(`[data-passo="${i}:${passo}"]`);
      if (de) de.focus();
    } else if (d.tirarKit) mudar(itens.filter((_, k) => k !== Number(d.tirarKit)));
  });
  for (const tipo of ['input', 'change']) elemento.addEventListener(tipo, (e) => {
    e.stopPropagation();
    if (tipo !== 'change') return;
    const t = e.target;
    if (t === mais && t.value) {
      const v = t.value.slice(2), g = t.value.startsWith('g:') && guardados.find((x) => x.id === v);
      // o mesmo item de novo: mais um dele
      const igual = g ? -1 : itens.findIndex((x) => x.tipo === v && !x.receita && !x.forma && !['chaveiro', 'pingente'].includes(v));
      mudar(igual >= 0 ? itens.map((x, k) => (k === igual ? { ...x, qtd: Math.min(MAX_DE_CADA, x.qtd + 1) } : x)) : [...itens, g ? { tipo: g.tipo, qtd: 1, receita: g.receita, rotulo: g.rotulo } : { tipo: v, qtd: 1 }]);
    } else if (t.dataset.formaKit) mudar(itens.map((x, k) => { if (k !== Number(t.dataset.formaKit)) return x; const { forma, ...resto } = x; return t.value ? { ...resto, forma: t.value } : resto; }));
  });
  nome.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); guardarPacote(); } });

  async function gravar(lista) {
    meus = lista;
    definirPacotes(meus);
    desenhar();
    await armazenamento.gravar('preferencias', CHAVE, meus);
  }
  async function guardarPacote() {
    const n = nome.value.replace(/\s+/g, ' ').trim();
    if (!itens.length) { avisar('Ponha pelo menos um item no kit antes de guardar.', 'erro'); return; }
    if (!n) { avisar('Dê um nome ao pacote antes de guardar.', 'erro'); nome.focus(); return; }
    if (n.includes(';')) { avisar('O nome do pacote não pode ter ponto e vírgula.', 'erro'); return; }
    await carregar(); // (outra aba pode ter guardado)
    const igual = meus.find((p) => p.nome.toLowerCase() === n.toLowerCase()), novo = { id: igual ? igual.id : novoId(), nome: n, receita: receitaDoPacote(receita()) };
    if (igual && igual.id !== aberto && !(await perguntar(`Já existe o pacote "${igual.nome}", com ${resumoDosItens(igual.receita.itens)}. Trocar por este?`, [{ id: 'sim', rotulo: 'Trocar' }], { titulo: 'Já tem um pacote com esse nome' }))) return;
    aberto = novo.id;
    await gravar([novo, ...meus.filter((p) => p !== igual)]);
    avisar(igual ? `Pacote "${n}" atualizado.` : `Pacote "${n}" guardado.`, 'ok');
  }
  function apagarPacote(id) {
    const antes = meus, p = meus.find((x) => x.id === id);
    if (aberto === id) aberto = null;
    gravar(meus.filter((x) => x !== p)).catch(() => {});
    avisar(`Pacote "${p.nome}" apagado.`, 'ok', 10000, { rotulo: 'Desfazer', fazer: () => gravar(antes).catch(() => {}) });
  }

  async function carregar() {
    const l = await armazenamento.ler('preferencias', CHAVE, []).catch(() => []);
    meus = (Array.isArray(l) ? l : []).filter((p) => p && p.id && p.nome && p.receita && Array.isArray(p.receita.itens));
    guardados = await pecasGuardadas().catch(() => []);
    definirPacotes(meus);
    desenhar();
  }

  return { elemento, carregar, get valor() { return itens; }, definir(novos) { itens = novos; if (aberto && !meus.some((p) => p.id === aberto)) aberto = null; desenhar(); } };
}
