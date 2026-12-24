// Formas livres (C9): ligar contornos, caminho, luminária, treliça, e torcer, afinar e dobrar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tudoFechado, volume, idaEVolta } from '../cortar-boneco-comum.mjs';
import * as clipper from '../../node_modules/clipper2-ts/dist/clipper2.min.mjs';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { garantirEstrutura, numerarPecas } from '../../js/base/projeto.js';
import { caixaDoObjeto } from '../../js/base/placas.js';
import { translacao } from '../../js/base/pecas.js';
import { mesaVazia } from '../../js/base/mesa-vazia.js';
import { construcaoDe } from '../../js/base/formas3d/objeto.js';
import { gerarForma } from '../../js/base/formas3d/gerar.js';
import { formasDoGrupo } from '../../js/base/formas3d/tabela.js';
import { gradeDaTrelica } from '../../js/base/formas3d/livres.js';
import { carregarOperacoes, operacaoPronta, numerarDepoisDe } from '../../js/oficina/operacoes.js';

registrarBiblioteca('clipper', clipper);
await carregarOperacoes(['forma-por', 'forma-juntar', 'forma-deformar']);
const nova = () => numerarPecas(garantirEstrutura(mesaVazia()));
const fazer = (m, tipo, params) => { const r = operacaoPronta(tipo).aplicar(m, params, {}); numerarDepoisDe(tipo, m); return r.info || r; };
const perto = (a, b, tol, texto = '') => assert.ok(Math.abs(a - b) <= tol, `${texto} ${a} (esperado ${b})`);
const T = translacao([128, 128, 0]);
const por = (forma, medidas, mais = {}) => { const m = nova(); fazer(m, 'forma-por', { itens: [{ forma, medidas, T, ...mais }] }); return m; };
const tam = (m, io = 0) => { const c = caixaDoObjeto(m, io); return c.max.map((v, e) => v - c.min[e]); };
const V = (g) => { let v = 0; const P = g.V, I = g.T; for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3]; v += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]); } return v / 6; };

test('C9a, C9b e C9d: toda forma livre nasce fechada e apoiada na mesa', () => {
  for (const f of formasDoGrupo('livre')) {
    const m = por(f.id, {});
    tudoFechado(m);
    assert.ok(volume(m, m.objetos[0]) > 100, f.id);
    perto(caixaDoObjeto(m, 0).min[2], 0, 1e-6, f.id);
  }
  // quadrado embaixo e redondo em cima: o volume fica entre o do tronco redondo e o do bloco
  const v = V(gerarForma('ligacao', { largura: 40, fundo: 40, larguraCima: 40, fundoCima: 40, altura: 30, embaixo: 'retangulo', emcima: 'redondo' }));
  assert.ok(v > Math.PI * 400 * 30 && v < 1600 * 30, `${v}`);
});

test('C9c: torcer mantém o volume e a base; afinar e dobrar saem com a conta certa', () => {
  const caixa = { largura: 40, fundo: 40, altura: 80, canto: 0 };
  let m = por('caixa', caixa);
  fazer(m, 'forma-deformar', { objeto: 0, torcer: 90 });
  tudoFechado(m);
  perto(volume(m, m.objetos[0]), 40 * 40 * 80, 40 * 40 * 80 * 0.004, 'torcida');
  assert.equal(construcaoDe(m, m.objetos[0]), null, 'a receita da caixa não vale mais');
  perto(tam(m)[0], 40 * Math.SQRT2, 0.1);
  m = por('caixa', caixa);
  fazer(m, 'forma-deformar', { objeto: 0, afinar: 50 });
  tudoFechado(m);
  perto(volume(m, m.objetos[0]), (80 / 3) * (1600 + 400 + 800), 60, 'afinada');
  m = por('caixa', { ...caixa, largura: 20, fundo: 20 });
  const r = fazer(m, 'forma-deformar', { objeto: 0, dobrar: 90, lado: 'direita' });
  tudoFechado(m);
  perto(volume(m, m.objetos[0]), 20 * 20 * 80, 40, 'dobrada');
  const R = 80 / (Math.PI / 2);
  perto(tam(m)[2], R + 10, 0.05, 'altura');
  perto(tam(m)[0], R + 10, 0.05, 'alcance');
  assert.match(r.avisos.join(), /suporte/);
  assert.throws(() => fazer(por('caixa', { ...caixa, largura: 100 }), 'forma-deformar', { objeto: 0, dobrar: 180 }), /entra nela mesma.*máximo é \d+°/);
  assert.throws(() => fazer(por('caixa', caixa), 'forma-deformar', { objeto: 0 }), /Diga quanto/);
});

test('C9c: as cores e os furos continuam no lugar, e peça pintada lisa avisa', async () => {
  const m = nova(), em = (z) => translacao([128, 128, z]);
  fazer(m, 'forma-por', { juntar: { nome: 'Torre' }, itens: [{ forma: 'caixa', medidas: { largura: 40, fundo: 40, altura: 40 }, filamento: 1, T: em(0) }, { forma: 'caixa', medidas: { largura: 40, fundo: 40, altura: 20 }, filamento: 2, T: em(20) }, { forma: 'cilindro', medidas: { diametro: 10, altura: 60 }, papel: 'furo', T: em(-5) }] });
  const antes = m.objetos[0].partes.map((p) => [p.extrusora, Math.round(volume(m, p))]);
  fazer(m, 'forma-deformar', { objeto: 0, torcer: 45, afinar: 100 });
  const depois = m.objetos[0].partes.map((p) => [p.extrusora, Math.round(volume(m, p))]);
  depois.forEach(([f, v], i) => { assert.equal(f, antes[i][0]); perto(v, antes[i][1], antes[i][1] * 0.005); });
  const n = m.indices.length / 3, inicio = new Uint32Array(n + 1).fill(1);
  inicio[0] = 0;
  const p = por('caixa', {}), np = p.indices.length / 3;
  p.pinturaCor = { codigos: Uint8Array.of(8), inicio: inicio.slice(0, np + 1), resumo: null };
  assert.throws(() => fazer(p, 'forma-deformar', { objeto: 0, torcer: 60 }), /pintada/);
  await idaEVolta(m);
});

test('C9c: vale para peça de arquivo, e triângulo sem área não abre a malha', () => {
  const m = por('caixa', { largura: 40, fundo: 40, altura: 60, canto: 0 }), o = m.objetos[0], n = m.indices.length;
  // um triângulo com dois pontos iguais no fim da peça, como há em arquivos baixados
  m.indices = Uint32Array.from([...m.indices, 0, 0, 1]);
  o.numTriangulos++;
  o.partes[0].numTriangulos++;
  delete o.construcao;
  o.matriz = null;
  assert.equal(m.indices.length, n + 3);
  fazer(m, 'forma-deformar', { objeto: 0, torcer: 30 });
  tudoFechado(m);
});

test('pronto quando: a luminária torcida e vazada sai fechada, e volta igual do 3MF', async () => {
  const m = por('luminaria', { diametro: 80, altura: 100, padrao: 'losangos', formato: 'quadrada', piso: 2 }), v = volume(m, m.objetos[0]);
  fazer(m, 'forma-deformar', { objeto: 0, torcer: 60, afinar: 80 });
  tudoFechado(m);
  assert.ok(volume(m, m.objetos[0]) > v * 0.6 && m.indices.length / 3 < 600000, `${m.indices.length / 3}`);
  const volta = await idaEVolta(m);
  if (volta) tudoFechado(volta);
});

test('C9d: a treliça ocupa a peça escolhida, inteira e fechada; peça grande demais é recusada', () => {
  const m = por('esfera', { diametro: 40 });
  const c = caixaDoObjeto(m, 0), t = tam(m), lugar = translacao([(c.min[0] + c.max[0]) / 2, (c.min[1] + c.max[1]) / 2, c.min[2]]);
  const r = fazer(m, 'forma-por', { juntar: { objeto: 0, modo: 'cruzar', limpar: true }, itens: [{ forma: 'trelica', medidas: { largura: t[0], fundo: t[1], altura: t[2], celula: 14, parede: 1.6, aro: 1.6 }, T: lugar }] });
  assert.equal(m.objetos.length, 1);
  tudoFechado(m);
  perto(tam(m)[0], 40, 0.5);
  const cheia = (Math.PI * 40 ** 3) / 6, v = volume(m, m.objetos[0]);
  assert.ok(v > cheia * 0.1 && v < cheia * 0.6, `${v / cheia}`);
  assert.ok(!r.avisos.some((a) => /pedaços/.test(a)), r.avisos.join());
  assert.equal(gradeDaTrelica({ largura: 250, fundo: 250, altura: 250, celula: 10 }), 0);
});
