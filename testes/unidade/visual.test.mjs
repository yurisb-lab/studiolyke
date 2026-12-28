// Visual novo (bloco 1.13b): letra guardada no app, títulos sem caixa alta, ícones
// desenhados no lugar dos emojis e o carimbo da peça.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { icone, NOMES_ICONES } from '../../js/base/ui/icones.js';
import { renderizarCarimbo } from '../../js/base/ui/propriedades.js';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ler = (c) => readFileSync(join(RAIZ, c), 'utf8');
const FONTE = 'assets/fontes/app/Archivo.woff2';

function arquivos(pasta, fim) {
  const lista = [];
  for (const nome of readdirSync(join(RAIZ, pasta))) {
    const c = join(pasta, nome);
    if (statSync(join(RAIZ, c)).isDirectory()) lista.push(...arquivos(c, fim));
    else if (nome.endsWith(fim)) lista.push(c);
  }
  return lista;
}

test('a letra Archivo vem do próprio app (funciona sem internet)', () => {
  const bytes = readFileSync(join(RAIZ, FONTE));
  assert.equal(bytes.subarray(0, 4).toString('latin1'), 'wOF2', 'arquivo woff2');
  assert.ok(bytes.length < 150 * 1024, 'leve (só o alfabeto latino, com acentos)');
  assert.ok(existsSync(join(RAIZ, 'assets/fontes/licencas/archivo-OFL.txt')), 'licença OFL junto');
  assert.match(ler('LICENSES.md'), /Archivo/);
  const base = ler('css/base.css');
  assert.match(base, /@font-face\s*\{[^}]*font-family: "Archivo"[^}]*app\/Archivo\.woff2/);
  assert.match(base, /--letra: "Archivo"/);
  assert.ok(ler('sw.js').includes(`'${FONTE}'`), 'a letra está no service worker');
  for (const p of ['index.html', 'oficina.html', 'balcao.html', 'economizar.html', 'personalizacao.html']) {
    assert.match(ler(p), new RegExp(`rel="preload" href="${FONTE.replaceAll('.', '\\.')}" as="font"`), `${p} carrega a letra cedo`);
  }
  // nenhuma letra de fora (Google Fonts etc.): só caminhos relativos
  for (const css of readdirSync(join(RAIZ, 'css'))) assert.ok(!/fonts\.googleapis|fonts\.gstatic/.test(ler(`css/${css}`)), css);
});

test('títulos sem caixa alta e cantos pelo tema', () => {
  for (const css of readdirSync(join(RAIZ, 'css'))) {
    const t = ler(`css/${css}`);
    assert.ok(!/text-transform:\s*uppercase/.test(t), `css/${css} ainda põe títulos em caixa alta`);
    assert.ok(!/border-radius:\s*999px[^;]*;[^}]*backdrop-filter/.test(t), `css/${css}: barra de vidro antiga`);
  }
  assert.ok(!/backdrop-filter/.test(ler('css/oficina.css')), 'barras sólidas sobre a peça (sem vidro)');
});

test('ícones desenhados no lugar dos emojis coloridos', () => {
  const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}]\u{FE0F}?/u;
  const telas = [...arquivos('js', '.js'), 'oficina.html', 'balcao.html', 'index.html', 'economizar.html', 'personalizacao.html'];
  for (const arq of telas) {
    const t = ler(arq).replace(/^\s*\/\/.*$/gm, '');
    const m = emoji.exec(t);
    assert.ok(!m, `${arq} ainda usa o emoji ${m && m[0]}`);
  }
  for (const n of NOMES_ICONES) {
    const svg = icone(n);
    assert.match(svg, /^<svg class="icone" viewBox="0 0 24 24" aria-hidden="true">/);
    assert.match(svg, /stroke="currentColor"/, `${n}: usa a cor do texto`);
  }
  assert.throws(() => icone('nao-existe'));
  assert.ok(ler('sw.js').includes("'js/base/ui/icones.js'"));
});

test('carimbo da peça: nome sem extensão e medidas em mm', () => {
  const el = { innerHTML: 'x' };
  renderizarCarimbo(el, { malha: null });
  assert.equal(el.innerHTML, '', 'sem modelo, vazio');
  renderizarCarimbo(el, { malha: { nome: 'boneco_smile.3mf', objetos: [{}, {}] }, caixa: { tamanho: [96, 54.25, 168] } });
  assert.match(el.innerHTML, /<dd[^>]*>boneco_smile<\/dd>/);
  assert.match(el.innerHTML, /96 × 54,3 × 168 mm/);
  assert.match(el.innerHTML, /objetos<\/dt><dd>2 peças</);
  renderizarCarimbo(el, { malha: { nome: '<b>x</b>.stl', objetos: [{}] }, caixa: { tamanho: [1, 2, 3] } });
  assert.ok(!el.innerHTML.includes('<b>'), 'nome escapado');
  assert.ok(!el.innerHTML.includes('objetos'), 'um objeto só: sem a linha');
  assert.match(ler('oficina.html'), /<dl id="carimbo" class="carimbo"/);
  assert.match(ler('css/oficina.css'), /@media \(max-width: 699px\) \{ \.carimbo \{ display: none/);
});
