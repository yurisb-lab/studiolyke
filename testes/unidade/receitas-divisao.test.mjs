// Etapa 2.6c — receitas de divisão com nome: normalizar, a ação de cada região pelo
// tipo ou pelo filamento e guardar/ler pela camada de armazenamento.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as armazenamento from '../../js/base/armazenamento.js';
import * as R from '../../js/oficina/nucleo/receitas-divisao.js';

test('receitas: normalizar, ação por tipo e por filamento', () => {
  const r = R.normalizarReceita({ profundidade: 9, macicas: 'xxx', conectorTamanho: 'ima', porFilamento: { 2: 'pintada', 40: 'separar', 3: 'zzz' } });
  assert.equal(r.profundidade, R.PROFUNDIDADE_MAX);
  assert.equal(r.macicas, 'separar');
  assert.equal(r.conectorTamanho, 'ima');
  assert.deepEqual(r.porFilamento, { 2: 'pintada' });
  const macica = { cor: 2, tipo: 'macica', separar: { bom: false } };
  const casca = { cor: 3, tipo: 'casquinha' };
  assert.equal(R.acaoDaRegiao(macica, {}), 'recortar', 'separar sem corte bom vira recortar');
  assert.equal(R.acaoDaRegiao(casca, { macicas: 'recortar' }), 'incrustar');
  assert.equal(R.acaoDaRegiao(casca, { porFilamento: { 3: 'recortar' } }), 'incrustar', 'casquinha não recorta');
  assert.equal(R.acaoDaRegiao(macica, { porFilamento: { 2: 'pintada' } }), 'pintada');
  assert.equal(R.acaoDaRegiao(macica, { cores: false }), 'pintada', '"Só caber na A1"');
  assert.deepEqual(R.RECEITAS_PRONTAS.map((x) => x.nome), ['Boneco padrão', 'Só cores', 'Só caber na A1']);
  // dividir o corpo (7.1b): ligado só na "Boneco padrão"; receita guardada antes não muda
  assert.deepEqual(R.RECEITAS_PRONTAS.map((x) => x.corpo), [true, false, false]);
  assert.equal(R.normalizarReceita({ nome: 'Antiga' }).corpo, false);
});

test('receitas: guardar, trocar, apagar e ler pela camada de armazenamento', async () => {
  const dados = new Map();
  const col = (c) => { if (!dados.has(c)) dados.set(c, new Map()); return dados.get(c); };
  armazenamento.usarAdaptador({
    nome: 'teste',
    ler: async (c, k) => col(c).get(k),
    gravar: async (c, k, v) => { col(c).set(k, v); },
    apagar: async (c, k) => { col(c).delete(k); },
    listar: async (c) => [...col(c).keys()],
  });
  let d = await R.lerReceitas();
  assert.deepEqual(d.lista, []);
  assert.equal(d.escolhida, 'Boneco padrão');
  d = R.guardarReceita(d, { nome: 'Boneco com ímã', conectorMacicas: 'ima', pronta: true });
  d = R.guardarReceita(d, { nome: 'boneco com ímã', profundidade: 1.2 }); // mesmo nome: troca
  await R.gravarReceitas(d);
  assert.ok(col('perfis').has('receitas-divisao'), 'na coleção "perfis"');
  d = await R.lerReceitas();
  assert.equal(d.lista.length, 1);
  assert.equal(d.lista[0].pronta, false);
  assert.equal(d.lista[0].profundidade, 1.2);
  assert.equal(d.escolhida, 'boneco com ímã');
  assert.equal(R.todasAsReceitas(d).length, 4);
  d = R.apagarReceita(d, 'Boneco com ímã');
  assert.equal(d.lista.length, 0);
  assert.equal(d.escolhida, 'Boneco padrão');
  let cheio = { lista: [] };
  for (let i = 0; i < R.MAX_RECEITAS; i++) cheio = R.guardarReceita(cheio, { nome: `r${i}` });
  assert.throws(() => R.guardarReceita(cheio, { nome: 'mais uma' }), /No máximo/);
});
