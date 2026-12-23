// Seção: a busca de ferramentas (Ctrl+K ou "Procurar", etapa 1.15b). Escolher um item faz o
// mesmo que clicar no botão dele. O que é achado e em que ordem: nucleo/busca.js.

import { icone } from '../../base/ui/icones.js';
import { $, estado } from '../estado.js';
import { ferramenta } from '../ferramentas.js';
import { procurar } from '../nucleo/busca.js';
import { usarFerramenta, mostrarLado, oQueFalta } from './abas.js';

let itens = [], foco = 0;

const botaoDaAcao = (acao) => document.querySelector(`[data-acao="${acao}"]`);
const faltaPara = (x) => {
  if (x.tipo === 'ferramenta') return oQueFalta(ferramenta(x.id));
  if (x.tipo === 'acao' && botaoDaAcao(x.id).disabled) return estado.malha ? 'Agora não dá.' : 'Abra uma peça primeiro.';
  return '';
};

function desenhar() {
  itens = procurar($('busca-texto').value);
  foco = Math.max(0, Math.min(foco, itens.length - 1));
  $('achados').innerHTML = itens.length ? itens.map((x, k) => {
    const falta = faltaPara(x);
    return `<div role="option" id="achado-${k}" class="achado${falta ? ' apagada' : ''}" data-achado="${k}" aria-selected="${k === foco}">${icone(x.icone)}<span><strong>${x.nome}</strong><small>${falta || x.dica}</small></span><span class="onde">${x.onde}${x.tecla ? `<kbd>${x.tecla}</kbd>` : ''}</span></div>`;
  }).join('') : '<p class="dica">Nada com esse nome. Tente "cortar", "cor" ou "ímã".</p>';
  marcar();
}

function marcar() {
  const campo = $('busca-texto');
  document.querySelectorAll('#achados [data-achado]').forEach((el, k) => el.setAttribute('aria-selected', String(k === foco)));
  const el = $(`achado-${foco}`);
  if (el) { campo.setAttribute('aria-activedescendant', el.id); el.scrollIntoView({ block: 'nearest' }); } else campo.removeAttribute('aria-activedescendant');
}

function escolher(k) {
  const x = itens[k];
  if (!x) return;
  $('busca').close();
  if (x.tipo === 'ferramenta') usarFerramenta(x.id);
  else if (x.tipo === 'lado') mostrarLado(x.id);
  else botaoDaAcao(x.id).click();
}

export function abrirBusca() {
  const janela = $('busca');
  if (janela.open) { janela.close(); return; }
  if (document.querySelector('dialog[open]')) return;
  $('busca-texto').value = '';
  foco = 0;
  janela.showModal();
  desenhar();
  $('busca-texto').focus();
}

export function ligarBusca() {
  const janela = $('busca'), campo = $('busca-texto');
  $('abrir-busca').addEventListener('click', abrirBusca);
  campo.addEventListener('input', () => { foco = 0; desenhar(); });
  campo.addEventListener('keydown', (e) => {
    const passo = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (passo && itens.length) { foco = (foco + passo + itens.length) % itens.length; marcar(); e.preventDefault(); }
    else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); escolher(foco); }
    // no campo de busca, o primeiro Esc só apagaria o texto: aqui ele já fecha
    else if (e.key === 'Escape') { e.preventDefault(); $('busca').close(); }
  });
  $('achados').addEventListener('click', (e) => {
    const el = e.target.closest('[data-achado]');
    if (el) escolher(Number(el.dataset.achado));
  });
  // clicar fora da janela fecha
  janela.addEventListener('click', (e) => { if (e.target === janela) janela.close(); });
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return;
    e.preventDefault();
    abrirBusca();
  });
}
