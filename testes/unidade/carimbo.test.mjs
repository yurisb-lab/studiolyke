// Carimbo na face da mesa: o lugar, o tamanho e a gravação.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fechado, volume, idaEVolta } from '../cortar-boneco-comum.mjs'; // (liga o manifold e o earcut)
import { criarMalha } from '../../js/base/malha.js';
import { garantirEstrutura } from '../../js/base/projeto.js';
import { carregarOperacoes, operacaoPronta } from '../../js/oficina/operacoes.js';
import { faceDaMesa, lugarDoCarimbo, arrumacoes } from '../../js/oficina/nucleo/carimbo.js';
import { bandeira, placa } from '../modelos-marchetaria.mjs';
import { esferaFechada } from '../modelos-recorte.mjs';

await carregarOperacoes(['texto']);
const op = operacaoPronta('texto');
const lisa = (geo) => { const m = criarMalha({ ...geo, objetos: [{ nome: 'Peça', primeiroTriangulo: 0, numTriangulos: geo.indices.length / 3 }] }); garantirEstrutura(m); return m; };
// um "L" largo w × h, no lugar das letras (não é simétrico: dá para ver se espelhou)
const ele = (w, h, t = h / 4) => [[-w / 2, -h / 2, w / 2, -h / 2, w / 2, -h / 2 + t, -w / 2 + t, -h / 2 + t, -w / 2 + t, h / 2, -w / 2, h / 2]];
const LIMITES = { base: 20, maior: 6, menor: 3 };
const receita = (l, mais = {}) => ({ ponto: l.ponto, normal: [0, 0, -1], giro: l.giro, contornos: l.contornos, modo: 'gravado', relevo: 0.4, filamento: 0, carimbo: true, texto: 'L.Y.K.E 3D', ...mais });

test('arrumações: como foi escrito e uma palavra por linha', () => {
  assert.deepEqual(arrumacoes(['L.Y.K.E 3D', '']), [['L.Y.K.E 3D'], ['L.Y.K.E', '3D']]);
  assert.deepEqual(arrumacoes(['Lyke', ' ']), [['Lyke']]);
  assert.deepEqual(arrumacoes(['Yuri 3D', '(85) 9000']), [['Yuri 3D', '(85) 9000'], ['Yuri', '3D', '(85) 9000']]);
  assert.deepEqual(arrumacoes(['', '']), []);
});

test('placa: no meio, no tamanho pedido, gravado 0,4 mm, pintura de volta', async () => {
  const m = bandeira(), v0 = volume(m, m.objetos[0]), face = faceDaMesa(m, m.objetos[0]);
  assert.ok(Math.abs(face.area - 2400) < 1e-6 && face.z === 0);
  const l = lugarDoCarimbo(m, face, [ele(80, 20)], LIMITES);
  assert.ok(l.altura === 6 && l.giro === 0 && Math.hypot(l.ponto[0] - 30, l.ponto[1] - 20) < 0.6, JSON.stringify(l.ponto));
  const r = op.aplicar(m, receita(l)).info;
  const area = 24 * 1.5 + 4.5 * 1.5;
  assert.ok(fechado(m, m.objetos[0]) && Math.abs(v0 - volume(m, m.objetos[0]) - area * 0.4) < 0.1, `${v0 - volume(m, m.objetos[0])}`);
  assert.match(r.nome, /^Carimbo/);
  await idaEVolta(m);
  // lido por baixo: a haste do L fica à esquerda de quem olha de baixo (+x, porque "em cima" é +y)
  let lado = 0;
  for (let i = 0; i < m.indices.length; i++) { const v = m.indices[i] * 3; if (Math.abs(m.posicoes[v + 2] - 0.4) < 1e-4 && m.posicoes[v + 1] > l.ponto[1] + 2) lado += Math.sign(m.posicoes[v] - l.ponto[0]); }
  assert.ok(lado > 0, `haste do lado certo: ${lado}`);
  // de novo por cima do que já existe, para mudar o texto: o sulco conta como face
  const outra = lugarDoCarimbo(m, faceDaMesa(m, m.objetos[0], 0.45), [ele(80, 20)], { ...LIMITES, perto: l.ponto });
  assert.ok(outra.altura === 6 && Math.hypot(outra.ponto[0] - l.ponto[0], outra.ponto[1] - l.ponto[1]) < 0.6);
});

test('face estreita e comprida: gira; pequena: diminui; menor ainda: não cabe', () => {
  const alta = lisa(placa(12, 60, 5, 6, 30)), l = lugarDoCarimbo(alta, faceDaMesa(alta, alta.objetos[0]), [ele(80, 20)], LIMITES);
  assert.ok(l.giro === 90 && l.altura === 6);
  const pe = lisa(placa(16, 8, 5, 8, 4)), q = lugarDoCarimbo(pe, faceDaMesa(pe, pe.objetos[0]), [ele(80, 20)], LIMITES);
  assert.ok(q.altura < 4 && q.altura >= 3, `${q.altura}`);
  const x = q.contornos[0].filter((_, i) => i % 2 === 0);
  assert.ok(Math.abs(Math.max(...x) - Math.min(...x) - 4 * q.altura) < 0.01);
  // duas linhas curtas cabem onde uma comprida não cabe
  assert.equal(lugarDoCarimbo(pe, faceDaMesa(pe, pe.objetos[0]), [ele(160, 20), ele(60, 40)], { ...LIMITES, menor: 2 }).jeito, 1);
  const nada = lisa(placa(8, 5, 5, 4, 4));
  assert.equal(lugarDoCarimbo(nada, faceDaMesa(nada, nada.objetos[0]), [ele(80, 20)], LIMITES), null);
});

test('bola (só um pontinho na mesa) não tem lugar; peça fina fica mais rasa ou recusa', () => {
  const b = lisa(esferaFechada(20)), f = faceDaMesa(b, b.objetos[0]);
  assert.ok(!f || !lugarDoCarimbo(b, f, [ele(80, 20)], LIMITES));
  const fina = lisa(placa(60, 40, 1.5, 12, 8)), l = lugarDoCarimbo(fina, faceDaMesa(fina, fina.objetos[0]), [ele(80, 20)], LIMITES);
  const r = op.aplicar(fina, receita(l)).info;
  assert.ok(Math.abs(r.relevo - 0.3) < 1e-9 && r.avisos.length);
  const papel = lisa(placa(60, 40, 1.2, 12, 8)), n = papel.indices.length;
  assert.throws(() => op.aplicar(papel, receita(l)), /carimbo não foi feito/);
  assert.equal(papel.indices.length, n);
});
