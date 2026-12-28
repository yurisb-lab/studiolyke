// O app Economizar: as medidas da peça, a conta dos gramas e do tempo, e as sugestões.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { ler3mf } from '../../js/base/io/3mf.js';
import { lerStl } from '../../js/base/io/stl.js';
import { garantirEstrutura } from '../../js/base/projeto.js';
import { medirObjeto } from '../../js/economizar/medir.js';
import { ajustesDaPeca, plasticoDaPeca, calcular } from '../../js/economizar/conta.js';
import { analisar } from '../../js/economizar/analisar.js';
import { acharRelampago, comMudancas, mudarNasPecas } from '../../js/economizar/ajustes.js';
import { USOS, sugerir, recomendadas, comEscolhas, dicas, camadaAlvo, PAREDES_MIN } from '../../js/economizar/sugestoes.js';
import { nomeEconomizado, resumoEmTexto, textoDoGanho, tempo, gramas } from '../../js/economizar/textos.js';
import { htmlSugestoes } from '../../js/economizar/tela.js';
import { cubo, esfera, stlBinario } from '../gerar-modelos.mjs';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const A1 = JSON.parse(readFileSync(join(RAIZ, 'assets/presets/projeto-a1.json'), 'utf8'));
const abrir = async (nome) => ler3mf(readFileSync(join(RAIZ, 'testes/modelos', nome)), JSZip, () => {});
const doStl = (forma) => { const m = lerStl(stlBinario(forma).buffer.slice(0)); garantirEstrutura(m); return m; };
const perto = (a, b, folga, nome) => assert.ok(Math.abs(a - b) <= folga * Math.abs(b), `${nome}: ${a.toFixed(2)} (esperado ${b.toFixed(2)})`);

/** Um pacote de análise com o projeto e as peças trocados. */
function com(analise, cfg = {}, pecas = {}) {
  return { ...analise, estado: { cfg: { ...analise.estado.cfg, ...cfg }, objetos: analise.estado.objetos.map((o) => ({ ...o, config: [...o.config, ...Object.entries(pecas)], partes: o.partes.map((x) => ({ ...x })) })) } };
}
const sugestoes = (a, uso) => sugerir(a.estado, a.medidas, uso);
const achar = (l, id) => l.find((s) => s.id === id);
const TODOS = USOS.map((u) => u.id);
const caixa = analisar(doStl(cubo(40)), { configA1: A1 });

test('medir: um cubo e uma esfera batem com a geometria', () => {
  const c = medirObjeto(doStl(cubo(20)), 0);
  perto(c.altura, 20, 1e-6, 'altura'); perto(c.volume, 8000, 1e-3, 'volume');
  for (const a of c.area) perto(a, 400, 1e-3, 'área da fatia');
  for (const l of c.contorno) perto(l, 80, 1e-3, 'contorno da fatia');
  assert.equal(c.semApoio, 0, 'o fundo na mesa não é parte pendurada');
  const e = medirObjeto(doStl(esfera(20, 48, 96)), 0);
  perto(e.area.reduce((s, a) => s + a * e.passo, 0), e.volume, 0.01, 'soma das fatias = volume');
  assert.ok(e.semApoio > 100, 'a esfera tem parte virada para baixo sem apoio');
});

test('conta: a caixa sai com o plástico que a geometria manda', () => {
  const o = caixa.medidas.objetos[0], aj = ajustesDaPeca({ layer_height: '0.2', wall_loops: '2', sparse_infill_density: '15%', top_shell_layers: '5', bottom_shell_layers: '3', top_shell_thickness: '0', bottom_shell_thickness: '0' }, { config: [] });
  const p = plasticoDaPeca(o, aj), parede = 160 * 0.87 * 40, macico = 1600 * 1.6;
  perto(p.paredes, parede, 0.001, 'paredes'); perto(p.macico, macico, 0.001, 'topo e fundo');
  perto(p.miolo, (64000 - parede - macico) * 0.15, 0.001, 'miolo');
});

test('conta: os gramas ficam perto do Bambu Studio nos arquivos já fatiados', async () => {
  // a abelha guarda o peso de cada placa fatiada (só as sem suporte e de uma cor: 2, 5 e 8…)
  const arquivo = 'Minecraft_Bee_All_Parts_Bambu_Studio.3mf';
  const info = await (await JSZip.loadAsync(readFileSync(join(RAIZ, 'testes/modelos', arquivo)))).file('Metadata/slice_info.config').async('string');
  const reais = info.split('<plate>').slice(1).map((t) => ({ placa: +/key="index" value="(\d+)"/.exec(t)[1] - 1, g: +/key="weight" value="([\d.]+)"/.exec(t)[1], s: +/key="prediction" value="(\d+)"/.exec(t)[1], livre: /support_used" value="false"/.test(t) && (t.match(/<filament /g) || []).length === 1 }));
  const a = analisar(await abrir(arquivo), { configA1: A1 }), livres = reais.filter((r) => r.livre);
  assert.ok(livres.length >= 3, `placas sem suporte: ${livres.length}`);
  for (const r of livres) {
    const c = calcular({ ...a.medidas, placas: a.medidas.placas.filter((p) => p.indice === r.placa) }, a.estado);
    perto(c.gramas, r.g, 0.1, `gramas da placa ${r.placa + 1}`);
    perto(c.minutos, r.s / 60, 0.2, `minutos da placa ${r.placa + 1}`);
  }
});

test('conta: o arco inteiro fica perto das placas fatiadas (testes/README.md)', async () => {
  const a = analisar(await abrir('arco_rendilhado_A.3mf'), { configA1: A1 });
  perto(calcular(a.medidas, a.estado).pecas, 157.16 + 159.71 + 154.24 + 66.28 + 67.19 + 67.53 + 67.18 + 66.27 + 236.85, 0.08, 'arco');
});

test('conta: menos camada, menos parede e menos miolo gastam menos', () => {
  const g = (cfg) => calcular(caixa.medidas, com(caixa, cfg).estado);
  const hoje = g({});
  assert.ok(g({ sparse_infill_density: '10%' }).gramas < hoje.gramas);
  assert.ok(g({ wall_loops: '4' }).gramas > hoje.gramas);
  assert.ok(g({ layer_height: '0.24' }).minutos < g({ layer_height: '0.2' }).minutos);
  assert.ok(g({ layer_height: '0.2' }).minutos < g({ layer_height: '0.12' }).minutos);
  assert.ok(Number.isFinite(g({ outer_wall_line_width: '0', wall_loops: '0' }).gramas), 'valores estranhos não quebram a conta');
});

test('iluminação: nunca é sugerida e sempre sai do arquivo, em qualquer lugar em que esteja', () => {
  const a = com(caixa, { sparse_infill_pattern: 'lightning', sparse_infill_density: '10%', support_base_pattern: 'lightning' }, { sparse_infill_pattern: 'lightning' });
  a.estado.objetos[0].partes[0].config = [['sparse_infill_pattern', 'lightning']];
  assert.equal(acharRelampago(a.estado).length, 4);
  for (const uso of TODOS) {
    const l = sugestoes(a, uso), s = achar(l, 'relampago');
    assert.ok(s && s.travada && s.recomendada, `${uso}: a troca entra e não dá para desmarcar`);
    assert.equal(l[0].id, 'relampago', 'vem primeiro');
    // mesmo sem escolher nada, a iluminação sai
    const r = comEscolhas(a.estado, a.medidas, uso, new Set());
    assert.equal(acharRelampago(r.estado).length, 0);
    assert.ok(!JSON.stringify(r.estado).includes('lightning'));
    assert.equal(r.estado.cfg.sparse_infill_pattern, 'grid');
  }
  // e nenhuma sugestão, em nenhum uso, põe iluminação
  for (const cfg of [{}, { sparse_infill_density: '40%' }, { wall_loops: '6', sparse_infill_pattern: 'cubic' }]) {
    for (const uso of TODOS) for (const s of sugestoes(com(caixa, cfg), uso)) assert.ok(!/lightning/i.test(JSON.stringify(s.mudancas)), `${uso}: ${s.id}`);
  }
});

test('paredes: nunca menos de 2; quem aguenta força ganha parede', () => {
  for (const n of ['1', '2', '3', '6']) {
    for (const uso of TODOS) {
      const s = achar(sugestoes(com(caixa, { wall_loops: n }), uso), 'paredes');
      if (s) assert.ok(+s.mudancas[0].valor >= PAREDES_MIN, `${uso} com ${n} paredes`);
    }
  }
  const forca = achar(sugestoes(com(caixa, { wall_loops: '2' }), 'forca'), 'paredes');
  assert.equal(forca.tipo, 'reforco'); assert.ok(forca.recomendada && forca.ganho.gramas < 0, 'mostra que gasta mais');
  assert.equal(achar(sugestoes(com(caixa, { wall_loops: '6' }), 'forca'), 'paredes'), undefined, 'com força, não tira parede');
  assert.equal(achar(sugestoes(com(caixa, { wall_loops: '4' }), 'normal'), 'paredes'), undefined, 'no uso normal, parede a mais fica');
  assert.ok(achar(sugestoes(com(caixa, { wall_loops: '4' }), 'enfeite'), 'paredes'));
});

test('preenchimento: o alvo depende do uso; quase maciço não vem marcado', () => {
  const de = (cfg, uso) => achar(sugestoes(com(caixa, cfg), uso), 'miolo');
  assert.equal(de({ sparse_infill_density: '40%' }, 'enfeite').para, '10%');
  assert.equal(de({ sparse_infill_density: '40%' }, 'normal').para, '15%');
  assert.equal(de({ sparse_infill_density: '40%' }, 'forca').para, '25%');
  assert.equal(de({ sparse_infill_density: '20%' }, 'forca'), undefined);
  assert.equal(de({ sparse_infill_density: '100%' }, 'normal').recomendada, false);
  assert.equal(de({ sparse_infill_density: ['40%', '40%'] }, 'normal').para, '15%', 'aceita lista (um valor por bico)');
});

test('camada: um passo por vez, com a espessura do topo parecida; respeita camada variável', () => {
  assert.deepEqual([0.08, 0.12, 0.16, 0.2, 0.24, 0.28].map(camadaAlvo), [0.16, 0.16, 0.2, 0.24, null, null]);
  const l = sugestoes(com(caixa, { layer_height: '0.12', top_shell_layers: '9', bottom_shell_layers: '5' }), 'normal'), s = achar(l, 'camada');
  assert.ok(s.recomendada && s.ganho.minutos > 0);
  const nova = comMudancas(com(caixa, { layer_height: '0.12' }).estado, s.mudancas).cfg;
  assert.equal(nova.layer_height, '0.16');
  assert.ok(+nova.top_shell_layers * 0.16 >= 0.95 && +nova.bottom_shell_layers >= 3);
  assert.equal(achar(sugestoes(com(caixa, { layer_height: '0.2' }), 'normal'), 'camada').recomendada, false, '0,24 mm é o Yuri quem decide');
  assert.equal(achar(sugestoes(com(caixa, { layer_height: '0.12' }), 'enfeite'), 'camada').recomendada, false, 'enfeite: a aparência conta');
  const variavel = { ...com(caixa, { layer_height: '0.12' }) }; variavel.medidas = { ...caixa.medidas, faixas: true };
  assert.equal(achar(sugestoes(variavel, 'normal'), 'camada'), undefined);
  assert.ok(dicas(variavel.estado, variavel.medidas).some((t) => /por faixa/.test(t)));
});

test('suporte: só desliga quando a peça não precisa, e nunca o pintado à mão', () => {
  const liga = { enable_support: '1', support_type: 'normal(auto)' };
  assert.equal(achar(sugestoes(com(caixa, liga), 'normal'), 'suporte').para, 'desligado');
  assert.equal(achar(sugestoes(com(caixa, liga), 'normal'), 'suporte').ganho, null, 'sem número inventado');
  const bola = analisar(doStl(esfera(20, 48, 96)), { configA1: A1 }), l = sugestoes(com(bola, liga), 'normal');
  assert.equal(achar(l, 'suporte'), undefined, 'a esfera precisa do suporte');
  assert.equal(achar(l, 'arvore').mudancas[0].valor, 'tree(auto)');
  const pintado = com(caixa, liga); pintado.medidas = { ...caixa.medidas, suporteDeProposito: true };
  assert.equal(achar(sugestoes(pintado, 'normal'), 'suporte'), undefined);
});

test('ajuste só em algumas peças: vai no projeto ou na peça, sem mexer nas outras', () => {
  const objetos = [{ config: [] }, { config: [['enable_support', '1']] }, { config: [] }];
  assert.deepEqual(mudarNasPecas({ objetos }, [0, 1, 2], 'enable_support', '0'), [{ chave: 'enable_support', valor: '0' }, { peca: 1, chave: 'enable_support', valor: '0' }]);
  assert.deepEqual(mudarNasPecas({ objetos }, [0], 'enable_support', '0'), [{ peca: 0, chave: 'enable_support', valor: '0' }]);
  const antes = { cfg: { wall_loops: ['3', '3'] }, objetos }, depois = comMudancas(antes, [{ chave: 'wall_loops', valor: '2' }]);
  assert.deepEqual(depois.cfg.wall_loops, ['2', '2'], 'lista continua lista');
  assert.deepEqual(antes.cfg.wall_loops, ['3', '3'], 'o original não muda');
});

test('modelo colorido de verdade (smile): poupa purga e o total é o da conta toda', async () => {
  const a = analisar(await abrir('boneco_smile_azul_branco.3mf'), { configA1: A1 });
  const l = sugestoes(a, 'normal'), r = comEscolhas(a.estado, a.medidas, 'normal', recomendadas(l));
  assert.ok(r.hoje.trocas > 300 && r.hoje.purga > r.hoje.pecas, 'a purga é o que mais gasta');
  const camada = achar(l, 'camada');
  assert.ok(camada.recomendada && camada.ganho.gramas > 20, 'camada de 0,20 mm: menos trocas');
  assert.ok(r.depois.gramas < r.hoje.gramas - 20 && r.depois.minutos < r.hoje.minutos - 60);
  assert.equal(achar(l, 'multiplicador').recomendada, false, 'purga menor tem risco: quem decide é o Yuri');
  assert.equal(achar(l, 'torre'), undefined, 'com troca de cor na camada, a torre fica');
  assert.ok(dicas(a.estado, a.medidas).some((t) => /cada uma sai com/.test(t)), 'dica de imprimir várias');
});

test('cada sugestão diz o ganho, o motivo, o que pode acontecer, a qualidade e a resistência', () => {
  const a = com(caixa, { layer_height: '0.12', wall_loops: '4', sparse_infill_density: '40%', sparse_infill_pattern: 'lightning', top_shell_layers: '20', enable_support: '1' });
  for (const uso of TODOS) {
    const l = sugestoes(a, uso);
    assert.ok(l.length >= 3);
    for (const s of l) for (const k of ['titulo', 'de', 'para', 'porque', 'acontece', 'qualidade', 'resistencia']) assert.ok(s[k] && String(s[k]).length, `${s.id} sem ${k}`);
    const html = htmlSugestoes(l);
    for (const t of ['Por que é melhor', 'O que pode acontecer', 'Qualidade', 'Resistência']) assert.equal(html.split(t).length - 1, l.length, t);
  }
});

test('arquivo já econômico: o app diz isso, em vez de inventar mudança', () => {
  const l = sugestoes(com(caixa, { layer_height: '0.24', sparse_infill_density: '10%', wall_loops: '2', top_shell_layers: '4', top_shell_thickness: '1', bottom_shell_layers: '3', bottom_shell_thickness: '0', enable_support: '0' }), 'enfeite');
  assert.equal(l.length, 0, l.map((s) => s.id).join());
  assert.match(htmlSugestoes(l), /já está econômico/);
});

test('textos: gramas, tempo e ganho', () => {
  const igual = (a, b) => assert.equal(a.replaceAll('\u00a0', ' '), b);
  igual(tempo(12.4), '12 min'); igual(tempo(92), '1 h 30 min'); igual(tempo(120), '2 h');
  igual(gramas(3.21), '3,2 g'); igual(gramas(-36.3), '36 g');
  igual(textoDoGanho({ gramas: 36.3, minutos: 92 }), 'poupa cerca de 36 g e 1 h 30 min');
  igual(textoDoGanho({ gramas: -20, minutos: 30 }), 'poupa cerca de 30 min, mas gasta cerca de 20 g a mais');
  igual(textoDoGanho({ gramas: 0.1, minutos: 0.2 }), 'quase não muda o gasto');
  igual(textoDoGanho(null), 'sem estimativa');
});

test('nome do arquivo novo e resumo para copiar', () => {
  assert.equal(nomeEconomizado('boneco.3mf'), 'boneco (economizado).3mf');
  assert.equal(nomeEconomizado('boneco (economizado).3mf'), 'boneco (economizado).3mf');
  assert.equal(nomeEconomizado('peca_economizado.3mf'), 'peca (economizado).3mf');
  assert.equal(nomeEconomizado('vaso.v2.stl'), 'vaso.v2 (economizado).3mf');
  const c = comEscolhas(caixa.estado, caixa.medidas, 'forca', new Set(['paredes']));
  const t = resumoEmTexto({ nome: 'caixa.3mf', ...c });
  assert.match(t, /^caixa\.3mf: o que mudou/); assert.match(t, /Paredes: de 2 para 4\./); assert.match(t, /Antes: cerca de .* g e .*Agora: cerca de/);
});
