// Mapas v0.0.7: as cores principais da imagem do mapa viram os quatro filamentos (sem a
// regra do preto e branco fixos, que continua só no Balcão), e as receitas antigas
// (1 preto = ruas, 4 branco = terreno) passam para os papéis novos.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { coresPrincipais, paletaDoMapa, tomDe, neutra, nomeDaCor, PAPEIS, CORES_DE_PARTIDA } from '../../js/mapas/paleta.js';
import { normalizarFilamentosMapas, FILAMENTOS_MAPAS_PADRAO } from '../../js/mapas/filamentos.js';
import { normalizar, migrarPaleta, RELEVO_PADRAO, aplicarModo } from '../../js/mapas/padroes.js';
import { normalizarFilamentos } from '../../js/base/filamentos-ams.js';

const rgbDe = (cor) => { const n = parseInt(cor.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const dist = (a, b) => { const x = rgbDe(a), y = rgbDe(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };

/** Uma "imagem" RGBA com as cores nas proporções pedidas (com um pouco de ruído, como um mapa de verdade). */
function imagem(partes, total = 200 * 200, { transparente = 0 } = {}) {
  const px = new Uint8ClampedArray(total * 4);
  let i = 0, semente = 7;
  const ruido = () => { semente = (semente * 16807) % 2147483647; return (semente % 7) - 3; };
  for (const [cor, fracao] of partes) {
    const [r, g, b] = rgbDe(cor);
    const n = Math.round(total * fracao);
    for (let k = 0; k < n && i < total; k++, i++) {
      px[i * 4] = r + ruido(); px[i * 4 + 1] = g + ruido(); px[i * 4 + 2] = b + ruido(); px[i * 4 + 3] = 255;
    }
  }
  // o resto: transparente (fora do círculo)
  for (; i < total; i++) px[i * 4 + 3] = transparente;
  return px;
}

test('tom das cores: cinza, branco e preto são neutros; o resto é cor do lugar', () => {
  for (const c of ['#000000', '#FFFFFF', '#F2EFE9', '#E0DFDF', '#808080']) assert.ok(neutra(c), `${c} neutra`);
  for (const c of ['#ADD19E', '#AAD3DF', '#FCD6A4', '#8B5A2B']) assert.ok(!neutra(c), `${c} colorida`);
  assert.ok(Math.abs(tomDe('#00FF00').h - 120) < 1);
  assert.ok(Math.abs(tomDe('#0000FF').h - 240) < 1);
  assert.equal(nomeDaCor('#2E7D32'), 'Verde');
  assert.equal(nomeDaCor('#1565C0'), 'Azul');
  assert.equal(nomeDaCor('#FFFFFF'), 'Branco');
  assert.equal(nomeDaCor('#8B5A2B'), 'Marrom');
});

test('cores principais: da mais presente para a menos, parecidas juntas, transparente fora', () => {
  const px = imagem([['#2E7D32', 0.5], ['#1565C0', 0.3], ['#E8904A', 0.15]], 200 * 200);
  const cores = coresPrincipais(px);
  assert.ok(cores.length >= 3 && cores.length <= 8);
  assert.ok(dist(cores[0].cor, '#2E7D32') < 12, `a mais presente é o verde (${cores[0].cor})`);
  assert.ok(dist(cores[1].cor, '#1565C0') < 12, `depois o azul (${cores[1].cor})`);
  assert.ok(dist(cores[2].cor, '#E8904A') < 12, `depois o laranja (${cores[2].cor})`);
  assert.ok(Math.abs(cores[0].peso - 0.5 / 0.95) < 0.03, 'peso conta só os pixels visíveis');
  assert.deepEqual(coresPrincipais(new Uint8ClampedArray(400)), [], 'tudo transparente: nenhuma cor');
});

test('paleta de um mapa do interior: terreno, água, verde e ruas, sem preto nem branco', () => {
  // como o mapa do OpenStreetMap: fundo creme, mata, açude, plantação, estrada, textos pretos e ruas brancas
  const px = imagem([
    ['#F2EFE9', 0.30], ['#ADD19E', 0.25], ['#EEF0D5', 0.12], ['#AAD3DF', 0.10],
    ['#F9B29C', 0.04], ['#FFFFFF', 0.08], ['#000000', 0.03], ['#E0DFDF', 0.08],
  ]);
  const p = paletaDoMapa(coresPrincipais(px));
  assert.deepEqual(p.map((s) => s.papel), [...PAPEIS]);
  assert.deepEqual(p.map((s) => s.n), [1, 2, 3, 4]);
  assert.ok(p.every((s) => s.doMapa), 'as quatro cores vêm do mapa');
  assert.ok(p.every((s) => !neutra(s.cor)), `nenhum preto, branco ou cinza (${p.map((s) => s.cor).join(' ')})`);
  assert.ok(dist(p[1].cor, '#AAD3DF') < 15, `água = o azul do açude (${p[1].cor})`);
  assert.ok(dist(p[2].cor, '#ADD19E') < 15, `verde = a mata (${p[2].cor})`);
  assert.ok(dist(p[3].cor, '#F9B29C') < 15, `ruas = a estrada (${p[3].cor})`);
  assert.ok(dist(p[0].cor, '#EEF0D5') < 15, `terreno = a cor que mais sobra (${p[0].cor})`);
  assert.equal(new Set(p.map((s) => s.cor)).size, 4, 'quatro cores diferentes');
});

test('paleta: papel sem cor no mapa pega outra cor do mapa ou a de partida', () => {
  // só mata e terra (sem água nem estrada)
  const p = paletaDoMapa(coresPrincipais(imagem([['#2E7D32', 0.6], ['#8B5A2B', 0.4]])));
  assert.ok(dist(p[2].cor, '#2E7D32') < 15, 'verde = a mata');
  // a terra (marrom, tom quente) fica com as ruas ou o terreno; o outro papel fica com a de partida
  const doMapa = p.filter((s) => s.doMapa);
  assert.equal(doMapa.length, 2);
  assert.ok(p.every((s) => !neutra(s.cor)), 'mesmo assim sem preto e branco');
  assert.equal(p[1].cor, CORES_DE_PARTIDA.agua.cor, 'sem água no mapa: o azul de partida');
  // mapa todo cinza (cidade): o terreno fica cinza, os outros com as de partida
  const cinza = paletaDoMapa(coresPrincipais(imagem([['#E1E1E1', 0.7], ['#D0CCC8', 0.3]])));
  assert.ok(cinza[0].doMapa && neutra(cinza[0].cor), `cidade: terreno cinza do mapa (${cinza[0].cor})`);
  assert.deepEqual(cinza.slice(1).map((s) => s.cor), [CORES_DE_PARTIDA.agua.cor, CORES_DE_PARTIDA.verde.cor, CORES_DE_PARTIDA.ruas.cor]);
  // um risco minúsculo (0,1 %) não vira filamento
  const risco = paletaDoMapa(coresPrincipais(imagem([['#2E7D32', 0.999], ['#1565C0', 0.001]])));
  assert.equal(risco[1].cor, CORES_DE_PARTIDA.agua.cor);
});

test('filamentos dos Mapas: os quatro editáveis, sem preto e branco fixos; o Balcão continua com eles', () => {
  assert.ok(FILAMENTOS_MAPAS_PADRAO.every((s) => !neutra(s.cor)), 'de partida, nenhuma cor neutra');
  const l = normalizarFilamentosMapas([{ nome: 'Rosa', cor: '#ff00aa' }, { nome: 'Azul', cor: '#1565C0' }, { nome: 'Verde', cor: 'verde' }, { nome: 'Amarelo', cor: '#ffff00' }]);
  assert.deepEqual(l.map((s) => s.nome), ['Rosa', 'Azul', 'Verde', 'Amarelo']);
  assert.deepEqual(l.map((s) => s.cor), ['#FF00AA', '#1565C0', FILAMENTOS_MAPAS_PADRAO[2].cor, '#FFFF00'], 'cor errada volta para a de partida');
  assert.deepEqual(normalizarFilamentosMapas(null), FILAMENTOS_MAPAS_PADRAO.map((s) => ({ ...s })));
  assert.deepEqual(normalizarFilamentos([{ nome: 'Rosa', cor: '#ff00aa' }]).map((s) => s.nome)[0], 'Preto', 'Balcão: slot 1 continua preto');
});

test('receitas: papéis novos (1 terreno, 2 água, 3 verde, 4 ruas) e as antigas migradas', () => {
  const r = normalizar(RELEVO_PADRAO);
  assert.equal(r.faixas[0].filamento, 1);
  assert.equal(r.mar, 2);
  assert.equal(r.camadas.ruas.filamento, 4);
  assert.equal(r.camadas.agua.filamento, 2);
  assert.equal(r.camadas.verde.filamento, 3);
  // guardada na v0.0.6: terreno no branco (4), ruas no preto (1)
  const velha = { faixas: [{ filamento: 4 }, { filamento: 3, desde: 400 }], mar: 2, camadas: { ruas: { modo: 'cor', filamento: 1 }, verde: { modo: 'cor', filamento: 3 } } };
  const m = normalizar(migrarPaleta(velha));
  assert.deepEqual(m.faixas.map((f) => f.filamento), [1, 3], 'terreno vai para o 1');
  assert.equal(m.camadas.ruas.filamento, 4, 'ruas vão para o 4');
  assert.equal(m.camadas.verde.filamento, 3);
  assert.equal(m.mar, 2);
  assert.equal(m.paleta, 2);
  assert.deepEqual(normalizar(migrarPaleta({ filamento: 4 })).faixas, [{ filamento: 1 }], 'v0.0.3 (uma cor, branco) também');
  assert.equal(migrarPaleta(m), m, 'receita nova não muda');
  assert.equal(normalizar(migrarPaleta(m)).faixas[0].filamento, 1, 'migrar duas vezes não desfaz');
  // modo detalhado: ruas coloridas no slot 4 (nunca na cor do terreno)
  assert.equal(aplicarModo(r, 'detalhado').camadas.ruas.filamento, 4);
  assert.equal(aplicarModo({ ...r, faixas: [{ filamento: 4 }] }, 'detalhado').camadas.ruas.filamento !== 4, true);
});
