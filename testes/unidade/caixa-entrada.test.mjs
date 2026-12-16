// Caixa de entrada entre os apps (etapa 1.12a).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as armazenamento from '../../js/base/armazenamento.js';
import * as projetos from '../../js/base/projetos.js';
import { guardarNaCaixa, lerDaCaixa, tirarDaCaixa, listarCaixa, endereco, idNoEndereco } from '../../js/base/caixa-entrada.js';

function memoria() {
  const dados = new Map();
  const col = (c) => { if (!dados.has(c)) dados.set(c, new Map()); return dados.get(c); };
  armazenamento.usarAdaptador({
    nome: 'teste',
    ler: async (c, k) => col(c).get(k),
    gravar: async (c, k, v) => { col(c).set(k, v); },
    apagar: async (c, k) => { col(c).delete(k); },
    listar: async (c) => [...col(c).keys()],
  });
  return dados;
}

test('guardar, listar, ler e tirar da caixa', async () => {
  memoria();
  const dados = new Blob(['solid teste\nendsolid teste\n'], { type: 'model/stl' });
  const id = await guardarNaCaixa({ nome: 'terreno.stl', dados, destino: 'oficina', origem: 'mapas' });
  assert.match(id, /^[a-z0-9]+$/);
  const lista = await listarCaixa('oficina');
  assert.equal(lista.length, 1);
  assert.equal(lista[0].nome, 'terreno.stl');
  assert.equal(lista[0].origem, 'mapas');
  assert.equal(lista[0].tamanho, dados.size);
  assert.ok(!('dados' in lista[0]), 'a lista não carrega os dados');
  assert.equal((await listarCaixa('balcao')).length, 0, 'só os do app pedido');
  const item = await lerDaCaixa(id);
  assert.equal(await item.dados.text(), await dados.text());
  assert.equal(item.tipo, 'model/stl');
  await tirarDaCaixa(id);
  assert.equal(await lerDaCaixa(id), null);
  assert.equal((await listarCaixa()).length, 0);
});

test('endereço relativo com o id, e o id volta do endereço', () => {
  assert.equal(endereco('oficina', 'abc123'), 'oficina.html?abrir=abc123');
  assert.equal(idNoEndereco('?abrir=abc123'), 'abc123');
  assert.equal(idNoEndereco('?continuar'), null);
  assert.equal(idNoEndereco(''), null);
});

test('itens esquecidos há mais de 7 dias somem; falta de dados é recusada', async () => {
  memoria();
  const id = await guardarNaCaixa({ nome: 'a.stl', dados: new Blob(['x']), destino: 'oficina' });
  assert.equal((await listarCaixa(null, Date.now() + 6 * 86400000)).length, 1);
  assert.equal((await listarCaixa(null, Date.now() + 8 * 86400000)).length, 0);
  assert.equal(await lerDaCaixa(id), null, 'o vencido foi apagado');
  await assert.rejects(guardarNaCaixa({ nome: 'a.stl', destino: 'oficina' }));
  await assert.rejects(guardarNaCaixa({ nome: 'a.stl', dados: new Blob(['x']) }));
});

test('a limpeza dos arquivos sem projeto não apaga a caixa de entrada', async () => {
  memoria();
  const id = await guardarNaCaixa({ nome: 'a.stl', dados: new Blob(['x']), destino: 'oficina' });
  await projetos.guardarArquivo(new Blob(['sobra']));
  const apagados = await projetos.limparArquivos();
  assert.equal(apagados, 1, 'só a sobra');
  assert.ok(await lerDaCaixa(id), 'o item da caixa ficou');
});
