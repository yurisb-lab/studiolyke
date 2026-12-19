// Mapas (bloco M2c): ruas e estradas, ferrovia e trilhas do OpenStreetMap — quanto baixar
// por tamanho de área, quantas ruas entram (automático pela escala), larguras fixas,
// alto-relevo na cor do terreno, coloridas rentes ou em alto-relevo, e a rua por cima do rio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Manifold from 'manifold-3d';
import * as clipper from '../../node_modules/clipper2-ts/dist/clipper2.min.mjs';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { consultaOverpass, lerOverpass, nivelParaBaixar, classesAte, contarOsm } from '../../js/mapas/osm.js';
import { nivelDasRuas, largurasDasRuas } from '../../js/mapas/camadas.js';
import { montarRelevo } from '../../js/mapas/cores.js';
import { normalizar, aplicarModo, ALTO } from '../../js/mapas/padroes.js';
import { areaNoMundo, limitesEmGraus } from '../../js/mapas/geo.js';
import { respostaOverpassFalsa } from '../osm-falso.mjs';

const wasm = await Manifold();
wasm.setup();
registrarBiblioteca('manifold', wasm);
registrarBiblioteca('clipper', clipper);

const AREA = areaNoMundo([-3.872, -38.712], 12000, 1);
const json = respostaOverpassFalsa(limitesEmGraus(AREA), { ruas: true });
const osmMedias = lerOverpass(json, AREA, 'medias'); // 12 km: baixa até as médias
const osmTodas = lerOverpass(json, AREA, 'todas');

/** Serra de mentira sem mar (alturas em u, v). */
function dados(osm, lado = 201) {
  const alturas = new Float32Array(lado * lado);
  let min = Infinity, max = -Infinity;
  for (let r = 0; r < lado; r++) {
    for (let c = 0; c < lado; c++) {
      const u = c / (lado - 1), v = r / (lado - 1);
      const dx = (u - 0.45) * 12000, dy = (v - 0.5) * 12000;
      const h = 50 + 700 * Math.exp(-(dx * dx + dy * dy) / (2 * 2500 * 2500)) + 15 * Math.sin(u * 25);
      alturas[r * lado + c] = h;
      min = Math.min(min, h); max = Math.max(max, h);
    }
  }
  return { area: AREA, largura: lado, altura: lado, alturas, min, max, zoom: 13, faltaram: 0, osm };
}

function abertas(malha) {
  let n = 0;
  for (const parte of malha.objetos[0].partes) {
    const ind = malha.indices, cont = new Map();
    for (let t = parte.primeiroTriangulo * 3; t < (parte.primeiroTriangulo + parte.numTriangulos) * 3; t += 3) {
      for (let k = 0; k < 3; k++) {
        const a = ind[t + k], b = ind[t + ((k + 1) % 3)];
        const ch = a < b ? `${a},${b}` : `${b},${a}`;
        cont.set(ch, (cont.get(ch) || 0) + 1);
      }
    }
    for (const v of cont.values()) if (v !== 2) n++;
  }
  return n;
}

const SO_RUAS = { formato: 'quadrado', largura: 150, mar: 1, credito: false, camadas: { agua: { modo: 'nao' }, rios: { modo: 'nao' } } };

test('quanto baixar: todas as ruas e trilhas até 8 km, médias até 60 km, só as principais além disso', () => {
  assert.equal(nivelParaBaixar(5000), 'todas');
  assert.equal(nivelParaBaixar(12000), 'medias');
  assert.equal(nivelParaBaixar(100000), 'principais');
  const lim = limitesEmGraus(AREA);
  const todas = consultaOverpass(lim, 'todas'), medias = consultaOverpass(lim, 'medias'), principais = consultaOverpass(lim, 'principais');
  assert.ok(/residential/.test(todas) && /track/.test(todas) && /tertiary/.test(todas));
  assert.ok(!/residential/.test(medias) && !/track/.test(medias) && /tertiary/.test(medias) && /primary_link/.test(medias));
  assert.ok(!/tertiary/.test(principais) && /motorway/.test(principais));
  for (const q of [todas, medias, principais]) assert.ok(/"railway"="rail"\]\[!"service"\]/.test(q), 'ferrovia sempre (sem os pátios)');
  assert.deepEqual(classesAte('principais'), ['motorway', 'trunk', 'primary', 'motorway_link', 'trunk_link', 'primary_link']);
});

test('leitura: ruas até o nível pedido, ferrovia e trilhas separadas', () => {
  assert.deepEqual(contarOsm(osmMedias), { agua: 3, verde: 2, rios: 2, ruas: 3, ferrovia: 1, trilhas: 1 });
  assert.equal(osmMedias.ruasAte, 'medias');
  assert.deepEqual(osmMedias.ruas.map((r) => r.c), ['primary', 'primary_link', 'tertiary']);
  assert.equal(contarOsm(osmTodas).ruas, 4, 'com "todas" a rua de bairro entra');
});

test('quantas ruas: automático pela escala, nunca mais do que foi baixado (com aviso)', () => {
  const r = normalizar({});
  assert.equal(r.densidadeRuas, 'auto');
  assert.equal(r.ruasAltas, false);
  assert.deepEqual(nivelDasRuas(r, 80, osmTodas), { nivel: 'principais', auto: 'principais', aviso: null });
  assert.equal(nivelDasRuas(r, 20, osmTodas).nivel, 'medias');
  assert.equal(nivelDasRuas(r, 10, osmTodas).nivel, 'todas');
  assert.equal(nivelDasRuas(r, 10, osmMedias).nivel, 'medias', 'automático: só o que veio, sem aviso');
  assert.equal(nivelDasRuas(r, 10, osmMedias).aviso, null);
  const todas = nivelDasRuas(normalizar({ densidadeRuas: 'todas' }), 80, osmMedias);
  assert.equal(todas.nivel, 'medias');
  assert.match(todas.aviso, /até 8 km/);
  assert.equal(nivelDasRuas(normalizar({ densidadeRuas: 'medias' }), 80, osmMedias).nivel, 'medias');
  assert.equal(normalizar({ densidadeRuas: 'xx' }).densidadeRuas, 'auto');
  const l = largurasDasRuas('todas');
  assert.equal(l.primary, 1.6);
  assert.equal(l.tertiary, 1.2);
  assert.equal(l.residential, 0.8);
  assert.equal(largurasDasRuas('principais').tertiary, undefined);
});

test('econômico (Maranguape a 80 m por mm): só as estradas principais, em alto-relevo de 0,48 mm na cor do terreno', () => {
  const d = dados(osmMedias);
  const liso = montarRelevo({ ...SO_RUAS, camadas: { ...SO_RUAS.camadas, ruas: { modo: 'nao' } } }, d, { passo: 1 });
  const r = montarRelevo(SO_RUAS, d, { passo: 1 });
  assert.equal(r.nivelRuas, 'principais');
  assert.equal(r.malha.objetos[0].partes.length, 1, 'uma cor só: nenhuma troca');
  assert.equal(r.estimativa.trocas, 0);
  assert.equal(abertas(r.malha), 0);
  assert.equal(r.camadas.ruas.modo, 'relevo');
  // a rodovia de 1,6 mm atravessa a peça (150 mm) + o acesso curto
  const comp = r.camadas.ruas.area / 1.6;
  assert.ok(comp > 150 && comp < 175, `estrada com ${comp.toFixed(0)} mm`);
  const ganho = r.medidas.volume - liso.medidas.volume;
  assert.ok(ganho > ALTO * r.camadas.ruas.area * 0.8 && ganho < ALTO * r.camadas.ruas.area * 1.2, `alto-relevo de ${ganho.toFixed(0)} mm³`);
  // a estrada passa no alto do morro: a peça fica 0,48 mm mais alta ali
  assert.ok(Math.abs(r.medidas.altura - liso.medidas.altura - ALTO) < 0.15, `altura ${r.medidas.altura.toFixed(2)} × ${liso.medidas.altura.toFixed(2)}`);
});

test('mais ruas: médias à mão entram com 1,2 mm; "todas" numa área de 12 km avisa', () => {
  const d = dados(osmMedias);
  const p = montarRelevo(SO_RUAS, d, { passo: 1 });
  const m = montarRelevo({ ...SO_RUAS, densidadeRuas: 'medias' }, d, { passo: 1 });
  assert.equal(m.nivelRuas, 'medias');
  const extra = (m.camadas.ruas.area - p.camadas.ruas.area) / 1.2;
  assert.ok(extra > 100 && extra < 130, `a rua média tem ${extra.toFixed(0)} mm na peça`);
  const t = montarRelevo({ ...SO_RUAS, densidadeRuas: 'todas' }, d, { passo: 1 });
  assert.ok(t.avisos.some((a) => /até 8 km/.test(a)));
});

test('coloridas: rentes (capa) ou em alto-relevo, na cor das ruas (slot 4); por cima do rio', () => {
  const d = dados(osmMedias);
  const det = aplicarModo({ ...SO_RUAS, camadas: undefined }, 'detalhado');
  const rente = montarRelevo(det, d, { passo: 1 });
  const partes = rente.malha.objetos[0].partes.map((p) => `${p.nome}:${p.extrusora}`);
  assert.ok(partes.includes('Ruas e estradas:4'), partes.join(' | '));
  assert.equal(abertas(rente.malha), 0);
  const ruaRente = rente.partes.find((p) => p.filamento === 4);
  assert.ok(Math.abs(ruaRente.volume - 0.6 * rente.camadas.ruas.area) / (0.6 * rente.camadas.ruas.area) < 0.2, 'capa de 0,6 mm');
  const alta = montarRelevo({ ...det, ruasAltas: true }, d, { passo: 1 });
  assert.equal(abertas(alta.malha), 0);
  const ruaAlta = alta.partes.find((p) => p.filamento === 4);
  assert.ok(Math.abs(ruaAlta.volume - ALTO * alta.camadas.ruas.area) / (ALTO * alta.camadas.ruas.area) < 0.2, 'alto-relevo de 0,48 mm');
  assert.ok(alta.medidas.volume > rente.medidas.volume + ALTO * alta.camadas.ruas.area * 0.7, 'em alto-relevo a peça ganha volume');
  // a rodovia cruza o rio: o rio perde o pedaço embaixo dela
  const semRua = montarRelevo({ ...det, camadas: { ...det.camadas, ruas: { modo: 'nao' } } }, d, { passo: 1 });
  assert.ok(semRua.camadas.rios.area - rente.camadas.rios.area > 1, `o rio dá lugar à rua (${(semRua.camadas.rios.area - rente.camadas.rios.area).toFixed(1)} mm²)`);
});

test('ferrovia ligada e trilhas (só com área pequena)', () => {
  const d = dados(osmMedias);
  const r = montarRelevo({ ...SO_RUAS, camadas: { ...SO_RUAS.camadas, ferrovia: { modo: 'cor', filamento: 3 }, trilhas: { modo: 'relevo' } } }, d, { passo: 1 });
  assert.ok(r.camadas.ferrovia && r.camadas.ferrovia.modo === 'cor');
  const comp = r.camadas.ferrovia.area / 0.8;
  assert.ok(comp > 145 && comp < 165, `ferrovia com ${comp.toFixed(0)} mm`);
  assert.ok(r.malha.objetos[0].partes.some((p) => p.nome === 'Ferrovia' && p.extrusora === 3));
  assert.ok(r.avisos.some((a) => /trilhas só vêm/.test(a)), 'área de 12 km: sem trilhas, com aviso');
  assert.equal(abertas(r.malha), 0);
  const t = montarRelevo({ ...SO_RUAS, densidadeRuas: 'todas', camadas: { ...SO_RUAS.camadas, trilhas: { modo: 'relevo' } } }, dados(osmTodas), { passo: 1 });
  assert.ok(t.camadas.trilhas, 'área pequena: trilhas no relevo');
  assert.ok(!t.avisos.some((a) => /trilhas/.test(a)));
});
