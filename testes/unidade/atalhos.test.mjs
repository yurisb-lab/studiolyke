// Etapa 1.14b: de quem é a tecla, do atalho ou do controle que está com o foco.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { teclaDoControle } from '../../js/base/ui/atalhos.js';

const el = (tagName, type, menu = false) => ({ tagName, type, closest: () => (menu ? {} : null) });
const doControle = (alvo, tecla, o = {}) => teclaDoControle(alvo, { tecla, ...o });
const CTRL = { ctrl: true };

test('caixinha, bolinha e controle deslizante deixam passar Ctrl+Z, Ctrl+S, Ctrl+E e as letras', () => {
  for (const tipo of ['checkbox', 'radio', 'range', 'color']) {
    for (const k of ['z', 'y', 's', 'e', 'o', 'a']) assert.equal(doControle(el('INPUT', tipo), k, CTRL), false, `${tipo} Ctrl+${k}`);
    assert.equal(doControle(el('INPUT', tipo), 'escape'), false);
    assert.equal(doControle(el('INPUT', tipo), ' '), true, 'espaço marca');
  }
  assert.equal(doControle(el('INPUT', 'range'), 'arrowleft'), true, 'a seta anda o controle');
  assert.equal(doControle(el('INPUT', 'radio'), 'arrowdown'), true);
  assert.equal(doControle(el('INPUT', 'checkbox'), 'arrowdown'), false, 'na caixinha a seta não faz nada: vale o atalho');
});

test('campo de texto ou número: digitar é digitar; salvar, exportar e abrir funcionam', () => {
  for (const alvo of [el('INPUT', 'text'), el('INPUT', 'number'), el('INPUT', 'search'), el('INPUT', undefined), el('TEXTAREA')]) {
    for (const k of ['c', 'delete', 'enter', 'arrowup', 'escape']) assert.equal(doControle(alvo, k), true, k);
    for (const k of ['z', 'a', 'c', 'v', 'x']) assert.equal(doControle(alvo, k, CTRL), true, `Ctrl+${k} é do texto`);
    for (const k of ['s', 'e', 'o']) assert.equal(doControle(alvo, k, CTRL), false, `Ctrl+${k}`);
  }
});

test('lista de escolha: setas, letras e Enter são dela; Ctrl+Z é do app', () => {
  for (const k of ['arrowup', 'arrowdown', 'enter', 'c', 'delete', 'escape']) assert.equal(doControle(el('SELECT'), k), true, k);
  assert.equal(doControle(el('SELECT'), 'z', CTRL), false);
});

test('Enter num botão: do botão quando o foco veio do teclado ou é menu; do atalho quando foi clicado', () => {
  assert.equal(doControle(el('BUTTON'), 'enter', { porTeclado: true }), true);
  assert.equal(doControle(el('BUTTON', 'button', true), 'enter'), true, 'item de menu');
  assert.equal(doControle(el('BUTTON'), 'enter'), false, 'clicado com o mouse: Enter corta');
  assert.equal(doControle(el('BUTTON'), ' '), true);
  assert.equal(doControle(el('BUTTON'), 'arrowup', { porTeclado: true }), false, 'as setas continuam movendo');
  assert.equal(doControle(el('BODY'), 'enter'), false);
  assert.equal(doControle(null, 'enter'), false);
});
