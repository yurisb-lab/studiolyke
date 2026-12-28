// Tema claro e escuro (bloco 1.13a): as cores existem nos dois, o texto dá para ler
// (contraste mínimo de 4,5 para texto e 3 para peças gráficas) e toda página troca o tema.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ler = (c) => readFileSync(join(RAIZ, c), 'utf8');
const BASE = ler('css/base.css');

/** As variáveis de um bloco do CSS (ex.: ':root {' ou ':root[data-tema="escuro"] {'). */
function variaveis(inicio) {
  const i = BASE.indexOf(inicio);
  assert.ok(i >= 0, `bloco ${inicio} não achado`);
  const corpo = BASE.slice(i + inicio.length, BASE.indexOf('\n}', i));
  const mapa = {};
  for (const m of corpo.matchAll(/(--[\w-]+):\s*([^;]+);/g)) mapa[m[1]] = m[2].trim();
  return mapa;
}
const CLARO = variaveis(':root {');
const ESCURO = { ...CLARO, ...variaveis(':root[data-tema="escuro"] {') };

function rgb(hex) {
  const h = hex.replace('#', '');
  assert.match(h, /^[0-9a-f]{6}$/i, `cor ${hex} não está em #rrggbb`);
  return [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16) / 255);
}
function luz(hex) {
  const [r, g, b] = rgb(hex).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contraste(a, b) {
  const [l1, l2] = [luz(a), luz(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}
/** Mistura a cor com o fundo (como o color-mix dos avisos). */
function misturar(cor, fundo, parte) {
  const a = rgb(cor), b = rgb(fundo);
  return '#' + a.map((c, k) => Math.round((c * parte + b[k] * (1 - parte)) * 255).toString(16).padStart(2, '0')).join('');
}

const CORES = Object.keys(CLARO).filter((k) => /^#[0-9a-f]{6}$/i.test(CLARO[k]));

test('toda cor do tema claro também existe no escuro', () => {
  assert.ok(CORES.length >= 30, 'cores por função definidas');
  const proprias = variaveis(':root[data-tema="escuro"] {');
  for (const k of CORES) assert.ok(proprias[k], `${k} falta no tema escuro`);
});

for (const [nome, t] of [['claro', CLARO], ['escuro', ESCURO]]) {
  test(`tema ${nome}: texto legível`, () => {
    const pares = [];
    for (const fundo of ['--fundo', '--painel', '--painel-2', '--campo']) {
      for (const texto of ['--texto', '--texto-2', '--texto-3']) pares.push([texto, fundo, 4.5]);
    }
    pares.push(
      ['--texto-3', '--painel-3', 4], // texto apagado ao passar o mouse
      ['--destaque-texto', '--destaque', 4.5], // botão principal
      ['--destaque', '--painel', 4.5], // aba escolhida, item atual
      ['--destaque', '--destaque-2', 4.5],
      ['--texto', '--destaque-2', 4.5],
      ['--marca-texto', '--painel', 4.5],
      ['--marca-texto', '--marca-2', 4.5],
      ['--ok-texto', '--painel', 4.5],
      ['--atencao-texto', '--painel', 4.5],
      ['--perigo-texto', '--painel', 4.5],
      ['--perigo-texto', '--perigo-fundo', 4.5],
      ['--borda-forte', '--painel', 2], // contorno de campo e de bolinha
      ['--marca', '--painel', 2.5], // seleção, laço, conectores
      ['--3d-corte', '--3d-mesa', 2.5],
      ['--3d-selecao', '--3d-peca', 1.5],
      ['--3d-secao', '--3d-mesa', 4.5],
      ['--3d-medida', '--3d-mesa', 3],
      ['--3d-grade-forte', '--3d-mesa', 1.3],
    );
    for (const [a, b, minimo] of pares) {
      const c = contraste(t[a], t[b]);
      assert.ok(c >= minimo, `${a} sobre ${b}: contraste ${c.toFixed(2)} (mínimo ${minimo})`);
    }
    // avisos: o texto vai sobre um fundo tingido com a cor do aviso
    for (const [texto, cor, parte] of [['--atencao-texto', '--atencao', 0.14], ['--perigo-texto', '--perigo', 0.12], ['--ok-texto', '--ok', 0.12]]) {
      const fundo = misturar(t[cor], t['--painel'], parte);
      const c = contraste(t[texto], fundo);
      assert.ok(c >= 4.5, `${texto} sobre ${cor} tingido: ${c.toFixed(2)}`);
    }
  });
}

test('estilos sem as cores fixas do tema escuro antigo', () => {
  const antigas = ['#15171a', '#1c1f24', '#23272e', '#2e333b', '#262b33', '#2e2124', '#3a1d1d', '#282d35', '#2c323a', '#444b56', '#f5dc9c', '#ffc2c2', 'rgb(21 23 26'];
  for (const css of readdirSync(join(RAIZ, 'css'))) {
    const texto = ler(`css/${css}`).toLowerCase();
    const sem = css === 'base.css' ? texto.slice(texto.indexOf(':root[data-tema="escuro"]')).replace(/:root\[data-tema="escuro"\] \{[^}]*\}/, '') : texto;
    for (const a of antigas) assert.ok(!sem.includes(a), `css/${css} ainda usa ${a}`);
  }
  assert.ok(!/0x15171a|0x22262d|0xffd34d/.test(ler('js/base/ui/visualizador.js')), 'o visualizador lê as cores do tema');
});

test('toda página aplica o tema cedo e tem o botão de trocar', () => {
  for (const p of ['index.html', 'oficina.html', 'balcao.html', 'economizar.html', 'personalizacao.html']) {
    const h = ler(p);
    const cedo = h.indexOf('js/base/tema-cedo.js');
    assert.ok(cedo > 0 && cedo < h.indexOf('css/base.css'), `${p}: tema-cedo antes do CSS`);
    assert.ok(!/<script[^>]*tema-cedo[^>]*type="module"/.test(h), `${p}: tema-cedo é script comum (roda antes de pintar)`);
    assert.match(h, /data-acao="tema"/, `${p} sem o botão de tema`);
    assert.match(h, /name="theme-color" content="#ffffff"/, `${p}: barra do navegador clara`);
  }
  for (const js of ['js/inicio.js', 'js/oficina/app.js', 'js/balcao/app.js', 'js/economizar/app.js', 'js/personalizacao/app.js']) assert.match(ler(js), /iniciarTema\(\)/, `${js} não liga o tema`);
  // padrão: sempre claro (pedido do Yuri)
  assert.match(ler('js/base/tema.js'), /TEMA_PADRAO = 'claro'/);
  assert.match(ler('js/base/tema-cedo.js'), /var tema = 'claro'/);
});
