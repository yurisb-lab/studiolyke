// O app Economizar: aplicar as mudanças e gravar o 3MF novo (abrir de novo e conferir).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { ler3mf } from '../../js/base/io/3mf.js';
import { lerStl } from '../../js/base/io/stl.js';
import { garantirEstrutura } from '../../js/base/projeto.js';
import { configDoArquivo } from '../../js/base/purga.js';
import { calcular } from '../../js/economizar/conta.js';
import { analisar } from '../../js/economizar/analisar.js';
import { sugerir, recomendadas, comEscolhas } from '../../js/economizar/sugestoes.js';
import { aplicar, gravarCom, temRelampagoGuardado, trocarRelampagoNoTexto } from '../../js/economizar/aplicar.js';
import { cubo, stlBinario } from '../gerar-modelos.mjs';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const A1 = JSON.parse(readFileSync(join(RAIZ, 'assets/presets/projeto-a1.json'), 'utf8'));
const abrir = async (nome) => ler3mf(readFileSync(join(RAIZ, 'testes/modelos', nome)), JSZip, () => {});
const doStl = (forma) => { const m = lerStl(stlBinario(forma).buffer.slice(0)); garantirEstrutura(m); return m; };
const perto = (a, b, folga, nome) => assert.ok(Math.abs(a - b) <= folga * Math.abs(b), `${nome}: ${a.toFixed(2)} (esperado ${b.toFixed(2)})`);
const sugestoes = (a, uso) => sugerir(a.estado, a.medidas, uso);

/** Grava com as sugestões recomendadas e abre de novo: { antes, depois, conta, zip }. */
async function idaEVolta(malha, uso, todas = false) {
  const a = analisar(malha, { configA1: A1 }), l = sugestoes(a, uso);
  const conta = comEscolhas(a.estado, a.medidas, uso, todas ? new Set(l.map((s) => s.id)) : recomendadas(l));
  const { pedacos } = await gravarCom(malha, conta.mudancas, { configA1: A1 });
  const bytes = Buffer.concat(pedacos);
  return { conta, zip: await JSZip.loadAsync(bytes, { checkCRC32: true }), depois: await ler3mf(bytes, JSZip, () => {}) };
}

for (const [nome, uso, todas] of [['boneco_smile_azul_branco.3mf', 'normal', false], ['boneco_smile_conectores.3mf', 'enfeite', true], ['Minecraft_Bee_All_Parts_Bambu_Studio.3mf', 'forca', true]]) {
  test(`gravar: ${nome} sai com os ajustes escolhidos e as peças, cores e pintura iguais`, async () => {
    const original = await abrir(nome), cfgAntes = configDoArquivo(original);
    const { conta, depois, zip } = await idaEVolta(await abrir(nome), uso, todas), cfg = configDoArquivo(depois);
    assert.ok(conta.feitas.length, nome);
    const mudadas = new Set(conta.mudancas.filter((m) => m.peca === undefined).map((m) => m.chave));
    for (const k of mudadas) {
      assert.deepEqual(cfg[k], conta.estado.cfg[k], `${nome}: ${k}`);
      assert.equal(Array.isArray(cfg[k]), Array.isArray(cfgAntes[k]), `${nome}: ${k} no mesmo formato`);
      assert.ok(cfg.different_settings_to_system[0].split(';').includes(k), `${nome}: ${k} na lista de diferenças (senão o Bambu ignora)`);
    }
    for (const k of Object.keys(cfgAntes)) if (!mudadas.has(k) && k !== 'different_settings_to_system') assert.deepEqual(cfg[k], cfgAntes[k], `${nome}: ${k} não era para mudar`);
    // geometria, peças e pintura
    assert.equal(depois.indices.length, original.indices.length, nome);
    assert.deepEqual(depois.objetos.map((o) => [o.nome, o.partes.length, o.partes.map((p) => p.extrusora)]), original.objetos.map((o) => [o.nome, o.partes.length, o.partes.map((p) => p.extrusora)]), nome);
    assert.deepEqual(depois.placas && depois.placas.length, original.placas && original.placas.length, nome);
    if (original.pinturaCor) { assert.deepEqual(depois.pinturaCor.inicio, original.pinturaCor.inicio, `${nome}: pintura`); assert.deepEqual(depois.pinturaCor.atributos, original.pinturaCor.atributos, `${nome}: pintura`); }
    assert.equal(zip.file('Metadata/slice_info.config'), null, `${nome}: a conta do fatiamento antigo sai`);
    // a conta feita no arquivo novo é a que o app prometeu
    const novo = analisar(depois, { configA1: A1 });
    perto(calcular(novo.medidas, novo.estado).gramas, conta.depois.gramas, 0.01, `${nome}: gramas prometidos`);
  });
}

test('gravar: iluminação não sai em nenhum canto do arquivo', async () => {
  const malha = await abrir('boneco_smile_conectores.3mf');
  aplicar(malha, [{ chave: 'sparse_infill_pattern', valor: 'lightning' }, { peca: 0, chave: 'sparse_infill_pattern', valor: 'lightning' }, { peca: 0, parte: 0, chave: 'sparse_infill_pattern', valor: 'lightning' }], A1);
  const faixa = '<objects><object id="1"><range min_z="0" max_z="5"><option opt_key="sparse_infill_pattern">lightning</option><option opt_key="layer_height">0.2</option></range></object></objects>';
  malha.arquivo3mf.extras.push({ caminho: 'Metadata/layer_config_ranges.xml', bytes: new TextEncoder().encode(faixa) }, { caminho: 'Metadata/process_settings_1.config', bytes: new TextEncoder().encode('{ "sparse_infill_pattern": "lightning" }') });
  assert.ok(temRelampagoGuardado(malha));
  const { zip } = await idaEVolta(malha, 'enfeite');
  assert.ok(zip.file('Metadata/layer_config_ranges.xml'), 'as faixas de altura continuam');
  for (const f of Object.values(zip.files)) if (/^Metadata\/.*\.(config|xml|json)$/.test(f.name)) assert.ok(!/lightning/i.test(await f.async('string')), `${f.name} ainda tem iluminação`);
  // só nas faixas de altura: o app também acusa
  const caixa = analisar(doStl(cubo(20)), { configA1: A1 });
  caixa.medidas.relampagoGuardado = true;
  assert.ok(sugestoes(caixa, 'normal').find((s) => s.id === 'relampago').travada);
  assert.equal(trocarRelampagoNoTexto('"support_base_pattern": "lightning"'), '"support_base_pattern": "default"');
});

test('gravar: STL sem ajustes sai com o perfil da A1 e as mudanças', async () => {
  const { conta, depois } = await idaEVolta(doStl(cubo(40)), 'forca'), cfg = configDoArquivo(depois);
  assert.ok(conta.feitas.some((s) => s.id === 'paredes'));
  assert.equal(cfg.wall_loops, '4');
  assert.equal(cfg.printer_settings_id, A1.printer_settings_id);
  assert.equal(depois.indices.length / 3, 12);
});
