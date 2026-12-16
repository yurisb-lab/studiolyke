// Etapa 1.11b — partes e espessura: folhas (superfícies sem espessura) ganham espessura,
// peças que se encostam/atravessam viram partes de um objeto (com exclusões), e o mapa
// de espessura acha as paredes finas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import earcut from 'earcut';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { atualizarResumo } from '../../js/base/pintura.js';
import { criarMalha } from '../../js/base/malha.js';
import { todasAsPartes, filamentoDaParte } from '../../js/base/projeto.js';
import { diagnosticar } from '../../js/oficina/nucleo/diagnostico.js';
import { proporPartes } from '../../js/oficina/nucleo/partes.js';
import { mapaDeEspessura, corDaEspessura, coresDoMapa, FINO, ALERTA } from '../../js/oficina/nucleo/espessura.js';
import { consertarMalha } from '../../js/oficina/ops/consertar.js';
import { operacao } from '../../js/oficina/operacoes.js';
import { folha } from '../../js/base/io/pintura-bambu.js';
import * as M from '../modelos-reparo.mjs';
import { carregarTodas } from '../../js/oficina/operacoes.js';

// o código das operações da Oficina vem só quando é usado (etapa 1.12d): aqui, todas
await carregarTodas();

registrarBiblioteca('earcut', earcut);

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MODELOS = join(RAIZ, 'testes', 'modelos');
const diag = (m) => diagnosticar(m, { earcut });

/** Cada parte fechada (aresta em 2 triângulos, sentidos opostos); devolve os volumes. */
function volumesFechados(m) {
  return todasAsPartes(m).map(({ parte }) => {
    const ar = new Map();
    let vol = 0;
    const P = m.posicoes, I = m.indices;
    for (let t = parte.primeiroTriangulo; t < parte.primeiroTriangulo + parte.numTriangulos; t++) {
      const v = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]];
      for (let k = 0; k < 3; k++) {
        const a = v[k], b = v[(k + 1) % 3];
        const ch = a < b ? `${a},${b}` : `${b},${a}`;
        const x = ar.get(ch) || { n: 0, s: 0 };
        x.n++; x.s += a < b ? 1 : -1;
        ar.set(ch, x);
      }
      const [a, b, c] = v.map((i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
      vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
    for (const [k, x] of ar) assert.ok(x.n === 2 && x.s === 0, `aresta ${k} com ${x.n} triângulos (sentido ${x.s}) em "${parte.nome}"`);
    return vol;
  });
}

const faixaZ = (m) => {
  let z0 = Infinity, z1 = -Infinity;
  for (let i = 2; i < m.posicoes.length; i += 3) { z0 = Math.min(z0, m.posicoes[i]); z1 = Math.max(z1, m.posicoes[i]); }
  return [z0, z1];
};
const perto = (a, b, tol = 1e-3) => Math.abs(a - b) <= tol;

async function gravarEReler(malha) {
  const r = await gravar3mf(malha);
  const buf = Buffer.concat(r.pedacos.map((p) => Buffer.from(p.buffer, p.byteOffset, p.length)));
  return ler3mf(buf, JSZip);
}

// ---------- folhas ----------

test('folha plana: é achada como folha (não furo) e ganha a espessura pedida, para o lado pedido', () => {
  const d = diag(M.peca(M.folhaPlana()));
  assert.equal(d.total.folhas, 1);
  assert.equal(d.total.furos, 0, 'uma folha não é furo');
  assert.ok(d.bambuPedeReparo);
  assert.ok(d.marcas.folhas.length > 0, 'marcada na tela');
  for (const [lado, z0, z1] of [['dentro', 3, 5], ['centro', 4, 6], ['fora', 5, 7]]) {
    const m = M.peca(M.folhaPlana(20, 8, 5));
    const r = consertarMalha(m, {}, { espessura: 2, lado });
    assert.equal(r.folhas, 1);
    const [vol] = volumesFechados(m);
    assert.ok(perto(vol, 800, 0.5), `${lado}: volume ${vol} (20 × 20 × 2)`);
    const [a, b] = faixaZ(m);
    assert.ok(perto(a, z0) && perto(b, z1), `${lado}: z de ${a} a ${b}`);
  }
});

test('capa (meio cilindro aberto): "para dentro" deixa a face de fora no lugar; os três lados em ordem', () => {
  const vols = {};
  for (const lado of ['dentro', 'centro', 'fora']) {
    const m = M.peca(M.capa());
    assert.equal(diag(m).total.folhas, 1);
    consertarMalha(m, {}, { lado });
    [vols[lado]] = volumesFechados(m);
    let rMax = 0;
    for (let v = 0; v < m.posicoes.length / 3; v++) rMax = Math.max(rMax, Math.hypot(m.posicoes[v * 3], m.posicoes[v * 3 + 1]));
    if (lado === 'dentro') assert.ok(perto(rMax, 15, 1e-3), `para dentro: o raio de fora continua 15 (${rMax})`);
    if (lado === 'fora') assert.ok(rMax > 16, `para fora: cresce para fora (${rMax})`);
  }
  // meio anel de 15 com 1,2 de parede e 30 de altura ≈ 1630 mm³ (polígono de 24 lados)
  assert.ok(vols.dentro > 1550 && vols.dentro < 1700, `dentro ${vols.dentro}`);
  assert.ok(vols.dentro < vols.centro && vols.centro < vols.fora, JSON.stringify(vols));
});

test('folha pintada: a pele de trás leva a mesma cor (a parede nova pega a cor da borda)', () => {
  const m = M.peca(M.capa());
  const n = m.indices.length / 3;
  const cods = [], ini = [0];
  for (let t = 0; t < n; t++) { if (t % 2 === 0) cods.push(...folha(2)); ini.push(cods.length); }
  m.pinturaCor = { codigos: Uint8Array.from(cods), inicio: Uint32Array.from(ini) };
  atualizarResumo(m);
  const pintadosAntes = m.pinturaCor.resumo.pintados;
  consertarMalha(m, {});
  atualizarResumo(m);
  volumesFechados(m);
  assert.ok(m.pinturaCor.resumo.pintados >= pintadosAntes * 2, `${m.pinturaCor.resumo.pintados} pintados (antes ${pintadosAntes}: frente e trás)`);
  assert.deepEqual(m.pinturaCor.resumo.estados, [2]);
});

test('folha desligada: fica como está (e não é tampada como furo)', () => {
  const m = M.peca(M.folhaPlana());
  const n0 = m.indices.length;
  consertarMalha(m, { folhas: false });
  assert.equal(m.indices.length, n0);
});

test('espessura fora da faixa (0,4 a 5 mm) e lado desconhecido são recusados', () => {
  assert.throws(() => consertarMalha(M.peca(M.folhaPlana()), {}, { espessura: 0.2 }), /0,4 a 5/);
  assert.throws(() => consertarMalha(M.peca(M.folhaPlana()), {}, { lado: 'cima' }), /Lado/);
});

test('peças com furo e sem fundo continuam furos (não folhas)', () => {
  for (const m of [M.peca(M.cuboComFuros()), M.peca(M.cuboComFuros({ semFundo: true }))]) {
    const d = diag(m);
    assert.equal(d.total.folhas, 0, JSON.stringify(d.total));
    assert.ok(d.total.furos > 0);
  }
});

// ---------- proposta de partes ----------

test('boneco picado: cabeça, olhos, chapéu e o fragmento viram um objeto; a peça solta fica sozinha', () => {
  const m = M.bonecoPicado();
  const p = proporPartes(m);
  assert.equal(p.grupos.length, 1);
  assert.deepEqual([...p.grupos[0].objetos].sort(), [0, 1, 2, 3, 4]);
  assert.deepEqual(p.grupos[0].fragmentos.map(([f]) => f), [4], 'o fragmento é o objeto 4');
  const d = diag(m);
  assert.equal(d.total.partesGrupos, 1);
  assert.equal(d.partes[0].objetos.find((o) => o.io === 4).fragmento, true);
  const r = consertarMalha(m, {});
  assert.deepEqual({ ...r.partes }, { juntados: 1, objetosAntes: 6, objetosDepois: 2, fragmentos: 1 });
  assert.equal(m.objetos.length, 2);
  const boneco = m.objetos.find((o) => o.partes.length > 1);
  assert.deepEqual(boneco.partes.map((x) => x.nome).sort(), ['Cabeça', 'Chapéu', 'Olho D', 'Olho E']);
  const fil = Object.fromEntries(boneco.partes.map((x) => [x.nome, filamentoDaParte(x, boneco)]));
  assert.deepEqual(fil, { 'Cabeça': 1, 'Olho E': 3, 'Olho D': 3, 'Chapéu': 2 }, 'cada parte com o filamento dela');
  // o fragmento (um triangulinho sobre a pele) entrou na cabeça e saiu como sujeira
  assert.ok(!m.objetos.some((o) => o.nome === 'Fragmento'));
  assert.ok(r.sujeira >= 1);
  volumesFechados(m);
  assert.ok(m.objetos.some((o) => o.nome === 'Base solta' && o.partes.length === 1));
  assert.equal(m.placas.reduce((s, pl) => s + pl.objetos.length, 0), 2, 'as placas com os 2 objetos');
});

test('proposta ajustável: a peça desmarcada fica fora; com o item desligado nada se junta', () => {
  // o chapéu (objeto 3) fica de fora
  const m = M.bonecoPicado();
  const r = consertarMalha(m, {}, { fora: [3] });
  assert.equal(m.objetos.length, 3);
  assert.ok(m.objetos.some((o) => o.nome === 'Chapéu' && o.partes.length === 1));
  assert.equal(m.objetos.find((o) => o.partes.length > 1).partes.length, 3, 'cabeça e os dois olhos');
  assert.equal(r.partes.objetosDepois, 3);
  // os dois olhos fora: cabeça e chapéu juntos, olhos soltos
  const m2 = M.bonecoPicado();
  consertarMalha(m2, {}, { fora: [1, 2] });
  assert.equal(m2.objetos.filter((o) => /Olho/.test(o.nome)).length, 2);
  // sem a proposta: o fragmento sobra como sujeira? não: só a proposta junta; as 6 peças continuam
  const m3 = M.bonecoPicado();
  consertarMalha(m3, { partes: false, sujeira: false, furos: false, folhas: false });
  assert.equal(m3.objetos.length, 6);
});

test('receita no histórico: a mesma receita (espessura, lado, fora) dá o mesmo resultado', () => {
  const params = { itens: {}, espessura: 1.6, lado: 'centro', fora: [3] };
  const a = M.juntarObjetos([{ geo: M.capa(), nome: 'Capa' }]);
  const b = M.juntarObjetos([{ geo: M.capa(), nome: 'Capa' }]);
  consertarMalha(a, params.itens, params);
  operacao('consertar').aplicar(b, params);
  assert.deepEqual(Array.from(b.indices), Array.from(a.indices));
  assert.deepEqual(Array.from(b.posicoes), Array.from(a.posicoes));
  const c = M.bonecoPicado(), d = M.bonecoPicado();
  consertarMalha(c, {}, { fora: [3] });
  operacao('consertar').aplicar(d, { itens: {}, fora: [3] });
  assert.equal(d.objetos.length, c.objetos.length);
  assert.deepEqual(d.objetos.map((o) => o.partes.map((x) => x.nome)), c.objetos.map((o) => o.partes.map((x) => x.nome)));
});

test('3MF do boneco consertado: grava e relê com o objeto de partes, fechado e sem problema', async () => {
  const m = M.bonecoPicado();
  consertarMalha(m, {});
  const v = await gravarEReler(m);
  assert.equal(v.objetos.length, 2);
  assert.deepEqual(v.objetos.map((o) => o.partes.length).sort(), [1, 4]);
  volumesFechados(v);
  assert.equal(diag(v).problemas, false, JSON.stringify(diag(v).total));
});

test('modelos de referência bons: nenhuma proposta de partes', async () => {
  for (const nome of ['boneco_smile_conectores.3mf', 'arco_rendilhado_A.3mf', 'tripo_convert_4c068b38-8f7b-43e5-9b22-ac216c17c6df.3mf']) {
    const m = await ler3mf(readFileSync(join(MODELOS, nome)), JSZip);
    assert.equal(proporPartes(m).grupos.length, 0, nome);
  }
});

// ---------- mapa de espessura ----------

test('mapa de espessura: placa de 0,3 mm é fina; de 0,6 é alerta; cubo de 20 é grosso', () => {
  const placa = (e) => {
    const g = M.cuboGrade(20, 4);
    for (let i = 2; i < g.posicoes.length; i += 3) g.posicoes[i] *= e / 20;
    return criarMalha(g);
  };
  let r = mapaDeEspessura(placa(0.3));
  assert.ok(perto(r.minimo, 0.3, 0.01), `mínimo ${r.minimo}`);
  assert.ok(perto(r.areaFina, 800, 1) && r.areaAlerta < 1, `fina ${r.areaFina}, alerta ${r.areaAlerta}`);
  r = mapaDeEspessura(placa(0.6));
  assert.ok(r.areaFina < 1 && perto(r.areaAlerta, 800, 1), `fina ${r.areaFina}, alerta ${r.areaAlerta}`);
  r = mapaDeEspessura(criarMalha(M.cuboGrade(20, 4)));
  assert.equal(r.areaFina + r.areaAlerta, 0);
  assert.equal(r.pontosFinos, 0);
});

test('mapa de espessura: cascas sobrepostas não viram parede fina', () => {
  // dois cubos de 10 mm que se sobrepõem pela metade, na mesma parte
  const a = M.cuboGrade(10, 4), b = M.cuboGrade(10, 4, [5, 0, 0]);
  const m = criarMalha(M.somar(a, b));
  const r = mapaDeEspessura(m);
  assert.equal(r.areaFina, 0, `fina ${r.areaFina}`);
});

test('cores do mapa: vermelho no fino, azul no grosso; a tela simplificada usa a origem dos pontos', () => {
  const [r1, , b1] = corDaEspessura(0.1);
  const [r2, , b2] = corDaEspessura(5);
  assert.ok(r1 > 200 && b1 < 60, 'fino = vermelho');
  assert.ok(b2 > 150 && r2 < 80, 'grosso = azul');
  assert.ok(FINO < ALERTA);
  const valores = Float32Array.from([0.1, 3, 0.1]);
  const cores = coresDoMapa(valores, 2, Uint32Array.from([2, 1]));
  assert.deepEqual([...cores.subarray(0, 3)], corDaEspessura(0.1));
  assert.deepEqual([...cores.subarray(3, 6)], corDaEspessura(3));
});

test('mapa de espessura nos modelos de referência: termina e acha pouca área fina', async () => {
  for (const nome of ['arco_rendilhado_A.3mf', 'boneco_smile_conectores.3mf']) {
    const m = await ler3mf(readFileSync(join(MODELOS, nome)), JSZip);
    const t0 = performance.now();
    const r = mapaDeEspessura(m);
    const ms = performance.now() - t0;
    assert.equal(r.valores.length, m.posicoes.length / 3);
    // (menos de 1 cm² abaixo de 0,4 mm: o resto era ruído da malha amassada)
    assert.ok(r.areaFina < 100, `${nome}: ${(r.areaFina / 100).toFixed(2)} cm² finos, ${ms.toFixed(0)} ms`);
  }
});
