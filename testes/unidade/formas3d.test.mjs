// Aba Criar (C1b, C1c): cada forma sai fechada, apoiada em z = 0, com as medidas certas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import earcut from '../../node_modules/earcut/src/earcut.js';
import * as clipper from '../../node_modules/clipper2-ts/dist/clipper2.min.mjs';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import '../cortar-boneco-comum.mjs'; // (registra o manifold)
import { FORMAS, alturaDaForma, formaDe, acertarMedidas, resumoDaForma } from '../../js/base/formas3d/tabela.js';
import { gerarForma } from '../../js/base/formas3d/gerar.js';
import { volumeDe } from '../../js/base/extrudar.js';
import { calcular } from '../../js/base/contas.js';

registrarBiblioteca('earcut', earcut);
registrarBiblioteca('clipper', clipper);

/** Cada aresta tem o par dela no sentido contrário (fechada e com as faces para o mesmo lado). */
export function fechadaOrientada({ T }) {
  const vistas = new Map();
  for (let t = 0; t < T.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = T[t + e], b = T[t + ((e + 1) % 3)];
      if (a === b) return `triângulo ${t / 3} repetido`;
      vistas.set(`${a}>${b}`, (vistas.get(`${a}>${b}`) || 0) + 1);
    }
  }
  for (const [k, n] of vistas) {
    const [a, b] = k.split('>');
    if (n !== 1 || vistas.get(`${b}>${a}`) !== 1) return `aresta ${k}: ${n} e ${vistas.get(`${b}>${a}`)}`;
  }
  return '';
}
function caixa({ V }) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < V.length; i++) { lo[i % 3] = Math.min(lo[i % 3], V[i]); hi[i % 3] = Math.max(hi[i % 3], V[i]); }
  return { lo, hi, t: hi.map((x, e) => x - lo[e]) };
}
const perto = (a, b, tol, texto) => assert.ok(Math.abs(a - b) <= tol, `${texto}: ${a} (esperado ${b})`);

test('toda forma da tabela sai fechada, apoiada na mesa e centrada', () => {
  assert.ok(FORMAS.length >= 20);
  for (const f of FORMAS) {
    if (f.id === 'par-da-tampa') continue; // (fica no lugar da caixa: testes/unidade/encaixes.test.mjs)
    const g = gerarForma(f.id, {});
    assert.equal(fechadaOrientada(g), '', f.id);
    assert.ok(volumeDe(g.V, g.T) > 0, `${f.id}: faces para fora`);
    const c = caixa(g);
    perto(c.lo[2], 0, 1e-6, `${f.id}: base`);
    const alt = alturaDaForma(f.id, g.medidas);
    perto(c.t[2], alt, 0.01, `${f.id}: altura`);
    if (f.grupo === 'encaixe' || f.id === 'tampa') continue;
    if (g.medidas.fundo) perto(c.t[1], g.medidas.fundo, 0.01, `${f.id}: profundidade`);
    if (g.medidas.largura) perto(Math.max(c.t[0], f.desenho ? c.t[1] : 0), g.medidas.largura, 0.01, `${f.id}: largura`);
    assert.ok(g.T.length / 3 < (['luminaria', 'trelica'].includes(f.id) ? 150000 : 20000), `${f.id}: ${g.T.length / 3} triângulos`);
  }
});

test('volumes conferem com a conta', () => {
  const v = (id, p) => { const g = gerarForma(id, p); return volumeDe(g.V, g.T); };
  perto(v('caixa', { largura: 10, fundo: 20, altura: 5 }), 1000, 1e-6, 'caixa');
  perto(v('cunha', { largura: 10, fundo: 20, altura: 5 }), 500, 1e-6, 'cunha');
  perto(v('piramide', { largura: 10, fundo: 12, altura: 5 }), 200, 1e-6, 'pirâmide');
  const quase = (a, b, texto) => perto(a / b, 1, 0.01, texto);
  quase(v('cilindro', { diametro: 20, altura: 10 }), Math.PI * 1000, 'cilindro');
  quase(v('esfera', { diametro: 20 }), (4 / 3) * Math.PI * 1000, 'esfera');
  quase(v('meia-esfera', { diametro: 20 }), (2 / 3) * Math.PI * 1000, 'meia esfera');
  quase(v('cone', { diametro: 20, ponta: 0, altura: 9 }), Math.PI * 300, 'cone');
  quase(v('cone', { diametro: 20, ponta: 10, altura: 12 }), Math.PI * 700, 'cone cortado');
  quase(v('tubo', { diametro: 20, furo: 16, altura: 10 }), Math.PI * 360, 'tubo');
  quase(v('rosquinha', { diametro: 40, grossura: 10 }), 2 * Math.PI ** 2 * 15 * 25, 'rosquinha');
  quase(v('capsula', { diametro: 10, altura: 30 }), Math.PI * 25 * 20 + (4 / 3) * Math.PI * 125, 'cápsula');
  // caixa com todos os cantos redondos: miolo + lados + quartos de cilindro + esfera
  const [L, F, H, r] = [30, 20, 16, 4], a = L - 2 * r, b = F - 2 * r, c = H - 2 * r;
  quase(v('caixa', { largura: L, fundo: F, altura: H, canto: r }), a * b * c + 2 * r * (a * b + b * c + a * c) + Math.PI * r * r * (a + b + c) + (4 / 3) * Math.PI * r ** 3, 'caixa arredondada');
  perto(v('caixa', { largura: L, fundo: F, altura: H, canto: r, onde: 'pe', jeito: 'chanfro' }), (L * F - 2 * r * r) * H, 1e-6, 'caixa chanfrada em pé');
});

test('medidas nos extremos: continua fechada e com o tamanho pedido', () => {
  const casos = [
    ['caixa', { largura: 20, fundo: 20, altura: 20, canto: 10 }], // vira esfera
    ['caixa', { largura: 20, fundo: 10, altura: 30, canto: 99 }],
    ['caixa', { largura: 20, fundo: 10, altura: 30, canto: 5, onde: 'pe' }],
    ['caixa', { largura: 20, fundo: 10, altura: 30, canto: 5, jeito: 'chanfro' }],
    ['caixa', { largura: 0.4, fundo: 256, altura: 256, canto: 0.1 }],
    ['cilindro', { diametro: 20, altura: 20, canto: 10 }], ['cilindro', { diametro: 20, altura: 5, canto: 2, jeito: 'chanfro' }],
    ['cilindro', { diametro: 0.4, altura: 0.4 }], ['cilindro', { diametro: 256, altura: 256 }],
    ['cone', { diametro: 10, ponta: 30, altura: 5 }], ['tubo', { diametro: 10, furo: 50, altura: 5 }],
    ['rosquinha', { diametro: 20, grossura: 90 }], ['capsula', { diametro: 20, altura: 5 }],
    ['prisma', { lados: 3 }], ['prisma', { lados: 12 }], ['placa', { canto: 0 }], ['placa', { largura: 40, fundo: 40, canto: 20 }],
    ['estrela', { pontas: 3, miolo: 1 }], ['estrela', { pontas: 24, diametro: 100, miolo: 95 }],
    ['seta', { haste: 30, fundo: 30 }], ['engrenagem', { dentes: 6 }], ['engrenagem', { dentes: 60, furo: 0 }], ['engrenagem', { diametro: 20, furo: 90 }],
  ];
  for (const [id, p] of casos) {
    const g = gerarForma(id, p), c = caixa(g), nome = `${id} ${JSON.stringify(p)}`;
    assert.equal(fechadaOrientada(g), '', nome);
    assert.ok(volumeDe(g.V, g.T) > 0, nome);
    if (g.medidas.largura) perto(c.t[0], g.medidas.largura, 0.01, `${nome}: largura`);
    if (g.medidas.altura) perto(c.t[2], g.medidas.altura, 0.001, `${nome}: altura`);
  }
  const cil = caixa(gerarForma('cilindro', { diametro: 33.3, altura: 7 }));
  perto(cil.t[0], 33.3, 1e-6, 'diâmetro exato em x');
  perto(cil.t[1], 33.3, 1e-6, 'diâmetro exato em y');
});

test('medida errada vira o padrão ou o limite', () => {
  const p = acertarMedidas('caixa', { largura: 'abc', fundo: -5, altura: 9999, canto: '' });
  assert.deepEqual([p.largura, p.fundo, p.altura, p.canto, p.jeito, p.onde], [30, 0.4, 256, 0, 'redondo', 'todos']);
  assert.equal(acertarMedidas('prisma', { lados: 7.4 }).lados, 7);
  assert.throws(() => acertarMedidas('nada', {}));
  assert.equal(resumoDaForma('caixa', { largura: 30, fundo: 20.5, altura: 4, canto: 2 }), 'Caixa 30 × 20,5 × 4');
  assert.equal(formaDe('xis'), null);
});

test('contas nos campos', () => {
  const casos = { '80/3': 80 / 3, '25,4*2': 50.8, '(100-8)/2': 46, '2x3': 6, '10 mm': 10, '=1+2*3': 7, '-5+2': -3, '10÷4': 2.5, '2*-3': -6, '1.5': 1.5, ',5': 0.5 };
  for (const [t, v] of Object.entries(casos)) assert.ok(Math.abs(calcular(t) - v) < 1e-9, `${t} = ${calcular(t)}`);
  for (const t of ['', 'abc', '5/0', '2+', '(2', '2)', '1..2', 'alert(1)', '2 3a', null, undefined, '*3']) assert.ok(Number.isNaN(calcular(t)), String(t));
});
