// Tema do app: claro (padrão, pedido do Yuri) ou escuro. Comum a todos os apps.
//
// A escolha fica na camada de armazenamento (coleção 'preferencias', chave 'tema');
// uma cópia vai para o localStorage só para o js/base/tema-cedo.js pintar a página
// certa antes de ela aparecer. Quem precisa das cores (o visualizador 3D) escuta o
// evento 'lyke:tema' no document.

import * as armazenamento from './armazenamento.js';

export const TEMAS = ['claro', 'escuro'];
export const TEMA_PADRAO = 'claro';
const CHAVE = 'tema';
const COPIA = 'lyke-tema';

export function temaAtual() {
  return document.documentElement.getAttribute('data-tema') === 'escuro' ? 'escuro' : 'claro';
}

function aplicar(tema) {
  const raiz = document.documentElement;
  if (tema === 'escuro') raiz.setAttribute('data-tema', 'escuro');
  else raiz.removeAttribute('data-tema');
  // a barra do navegador (celular) acompanha o topo do app
  const cor = getComputedStyle(raiz).getPropertyValue('--painel').trim();
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && cor) meta.setAttribute('content', cor);
  try { localStorage.setItem(COPIA, tema); } catch { /* sem localStorage: só não lembra cedo */ }
  for (const b of document.querySelectorAll('[data-acao="tema"]')) {
    const escuro = tema === 'escuro';
    b.setAttribute('aria-pressed', String(escuro));
    const texto = escuro ? 'Usar o tema claro' : 'Usar o tema escuro';
    b.title = texto;
    b.setAttribute('aria-label', texto);
  }
}

/** Troca o tema, guarda a escolha e avisa quem desenha com as cores do tema. */
export function definirTema(tema) {
  if (!TEMAS.includes(tema)) tema = TEMA_PADRAO;
  const antes = temaAtual();
  aplicar(tema);
  armazenamento.gravar('preferencias', CHAVE, tema).catch(() => {});
  if (antes !== tema) document.dispatchEvent(new CustomEvent('lyke:tema', { detail: { tema } }));
}

/**
 * Liga os botões de tema da página ([data-acao="tema"]) e confere a escolha guardada
 * (se a cópia rápida sumiu, vale a da camada de armazenamento).
 */
export async function iniciarTema() {
  aplicar(temaAtual());
  for (const b of document.querySelectorAll('[data-acao="tema"]')) {
    b.addEventListener('click', () => definirTema(temaAtual() === 'escuro' ? 'claro' : 'escuro'));
  }
  const guardado = await armazenamento.ler('preferencias', CHAVE, null);
  if (guardado && TEMAS.includes(guardado) && guardado !== temaAtual()) {
    const antes = temaAtual();
    aplicar(guardado);
    if (antes !== guardado) document.dispatchEvent(new CustomEvent('lyke:tema', { detail: { tema: guardado } }));
  }
}

/** Uma cor do tema atual (variável CSS, ex.: '--3d-mesa'). */
export function corDoTema(nome, reserva = '#888888') {
  const v = getComputedStyle(document.documentElement).getPropertyValue(nome).trim();
  return v || reserva;
}
