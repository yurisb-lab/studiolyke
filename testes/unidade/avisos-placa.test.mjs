// Balcão 4.12a: o visual de cada nome, as placas pela altura da troca e os avisos com solução.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fontes } from '../ajuda/planos.mjs';
import { normalizar, gerarChaveiro } from '../../js/balcao/chaveiro.js';
import { CHAVEIRO_PADRAO } from '../../js/balcao/padroes.js';
import { limparVisuais, trocarNoVisual, semCampos, receitasDosNomes, resumoDoVisual, temTerceira, igualarAlturas, tirarTerceira, porTerceira, CAMPOS_DO_VISUAL } from '../../js/balcao/visual-dos-nomes.js';
import { analisarPlacas, juntarNomes, emMinutos, emGramas } from '../../js/balcao/avisos-placa.js';
import { montarMesa, quantidadeDoNome, comQuantidade } from '../../js/base/lote.js';

const cfg = JSON.parse(readFileSync(new URL('../../assets/presets/projeto-a1.json', import.meta.url)));
const OITO = ['Ana', 'João', 'Maria', 'Pedro', 'Luísa', 'Rafael', 'Bia', 'Davi'];
/** O lote como o app faz: receita, peças, placas e a análise. */
function lote(muda = {}, { porCor = false, nomes = OITO } = {}) {
  const receita = normalizar({ ...CHAVEIRO_PADRAO, fonte: 'lilitaone', ...muda });
  const pecas = receitasDosNomes(receita, nomes).map((x) => ({ nome: x.nome, malha: gerarChaveiro(x.receita, fontes).malha, detalhe: temTerceira(x.receita) }));
  const mesa = montarMesa(pecas, { porCor });
  return { receita, pecas, mesa, analise: analisarPlacas(pecas, mesa.lugares, { cfg }) };
}
const acoes = (c) => c.botoes.map((b) => b.acao);

test('visual por nome: só entra o que existe, e quem não tem segue o geral', () => {
  assert.deepEqual(limparVisuais({ ana: { contorno: 'duplo', formato: 'xis', base: '40', lixo: 1 }, bia: { furo: 'nada' }, c: null }), { ana: { contorno: 'duplo', base: 10 } });
  let v = trocarNoVisual({}, 'ana', 'formato', 'nuvem');
  v = trocarNoVisual(v, 'ana', 'base', 4);
  assert.equal(resumoDoVisual(v.ana), 'Nuvem · Base de 4 mm');
  assert.deepEqual(semCampos(v, ['base']), { ana: { formato: 'nuvem' } });
  assert.deepEqual(trocarNoVisual({ ana: { formato: 'nuvem' } }, 'ana', 'formato', ''), {});
  const r = normalizar({ ...CHAVEIRO_PADRAO, contorno: 'fofo', visuaisNomes: { ana: { contorno: 'duplo' }, 'ana#2': { furo: 'meio' } }, fontesNomes: { ana: 'anton' }, coresNomes: { ana: { filBase: 2 } } });
  const [a, b, c] = receitasDosNomes(r, ['Ana', 'Bia; 2026', 'Ana']).map((x) => x.receita);
  assert.deepEqual([a.contorno, a.fonte, a.filBase, a.furo], ['duplo', 'anton', 2, 'esquerda']);
  assert.deepEqual([b.contorno, b.texto, b.texto2], ['fofo', 'Bia', '2026']);
  assert.deepEqual([c.contorno, c.furo], ['fofo', 'meio']);
  assert.deepEqual([a.visuaisNomes, a.coresNomes], [{}, {}]);
});

test('guardado antigo (sem visual) abre com a mesma receita de cada nome', () => {
  const antigo = { ...CHAVEIRO_PADRAO, fontesNomes: { ana: 'anton' }, coresNomes: { bia: { filBase: 3 } } };
  delete antigo.visuaisNomes; delete antigo.separarAlturas;
  const [ana, bia] = receitasDosNomes(normalizar(antigo), ['Ana', 'Bia']).map((x) => x.receita);
  assert.deepEqual([ana.fonte, bia.filBase, ana.contorno, ana.formato, ana.furo], ['anton', 3, 'liso', 'contorno', 'esquerda']);
  for (const k of Object.keys(CAMPOS_DO_VISUAL)) assert.equal(ana[k], CHAVEIRO_PADRAO[k]);
});

test('iguais, ou só com o formato diferente: verde, uma troca só', () => {
  const { analise } = lote({ visuaisNomes: { ana: { formato: 'nuvem' }, 'joão': { formato: 'osso', furo: 'meio' } } });
  assert.equal(analise.nivel, 'verde');
  assert.equal(analise.custo.trocas, 1);
  assert.match(analise.cartoes[0].porque, /^Só 1 troca de cor/);
});

test('quatro combinações de cor juntas: vermelho, com números e a saída pelas placas', () => {
  const cores = Object.fromEntries(OITO.map((n, i) => [n.toLowerCase(), { filBase: (i % 4) + 1, filLetras: ((i + 2) % 4) + 1 }]));
  const { analise, pecas } = lote({ coresNomes: cores });
  const [c] = analise.cartoes;
  assert.deepEqual([analise.nivel, c.id, acoes(c)], ['vermelho', 'separar', ['separar', 'assim']]);
  assert.match(c.vai[0].texto, /cerca de \d+ minutos/);
  assert.match(c.vai[1].texto, /cerca de \d+ g no lixo \(8 chaveiros pesam \d+ g\)/);
  assert.match(c.porque, /4 combinações/);
  assert.match(c.resolver, /trocar a placa 3 vezes/);
  // separado, some o vermelho e o gasto é o que o aviso prometeu
  const mesa = montarMesa(pecas, { porCor: true }), depois = analisarPlacas(pecas, mesa.lugares, { cfg });
  assert.equal(mesa.placas, 4);
  assert.ok(Math.abs(depois.custo.lixo - analise.separado.lixo) < 0.01);
  assert.notEqual(depois.nivel, 'vermelho');
});

test('base de 4 mm em dois: amarelo com os nomes, e igualar resolve', () => {
  const { analise } = lote({ visuaisNomes: { pedro: { base: 4 }, davi: { base: 4 } } });
  const c = analise.cartoes.find((x) => x.id === 'alturas');
  assert.equal(c.nivel, 'amarelo');
  assert.match(c.porque, /^Pedro e Davi têm base de 4 mm; os outros têm 3 mm/);
  assert.deepEqual(acoes(c), ['igualar', 'separar', 'assim']);
  assert.equal(c.desenho.pecas.length, 2);
  const v = { pedro: { base: 4 }, davi: { base: 4, formato: 'nuvem' } }, r = normalizar({ ...CHAVEIRO_PADRAO, visuaisNomes: v });
  const igual = igualarAlturas(r, receitasDosNomes(r, OITO));
  assert.deepEqual([igual.base, igual.visuaisNomes], [3, { davi: { formato: 'nuvem' } }]);
  assert.equal(lote({}).analise.nivel, 'verde');
  // relevo com embutido também é altura diferente
  assert.ok(lote({ visuaisNomes: { ana: { estilo: 'embutido' } } }).analise.cartoes.some((x) => x.id === 'alturas'));
});

test('só um com a terceira cor: tirar dele ou pôr em todos', () => {
  const { analise } = lote({ visuaisNomes: { ana: { contorno: 'sombra' } } });
  const c = analise.cartoes.find((x) => x.id === 'terceira');
  assert.equal(c.titulo, 'Só Ana usa a terceira cor');
  assert.deepEqual(acoes(c), ['tirar-terceira', 'por-terceira', 'assim']);
  const r = normalizar({ ...CHAVEIRO_PADRAO, visuaisNomes: { ana: { contorno: 'duplo' }, bia: { contorno: 'fofo' } } });
  assert.deepEqual(tirarTerceira(r, ['ana']).visuaisNomes, { ana: { contorno: 'fofo' }, bia: { contorno: 'fofo' } });
  assert.deepEqual([porTerceira(r, 'duplo').contorno, porTerceira(r, 'duplo').visuaisNomes], ['duplo', { ana: { contorno: 'duplo' } }]);
  assert.equal(tirarTerceira({ ...r, contorno: 'sombra' }).contorno, 'liso');
  assert.equal(lote(tirarTerceira({ ...CHAVEIRO_PADRAO, visuaisNomes: { ana: { contorno: 'sombra' } } })).analise.nivel, 'verde');
});

test('placas: contorno diferente com as mesmas cores não separa; altura diferente separa', () => {
  const { pecas } = lote({ visuaisNomes: { ana: { contorno: 'sombra' }, bia: { contorno: 'fofo', formato: 'nuvem' } } });
  assert.equal(montarMesa(pecas, { porCor: true }).placas, 1);
  assert.equal(montarMesa(lote({ visuaisNomes: { ana: { base: 4 } } }).pecas, { porCor: true }).placas, 2);
});

test('quantidade: "Ana x3" são três; o "x" no meio do nome não conta', () => {
  assert.deepEqual(quantidadeDoNome('Ana x3'), { nome: 'Ana', qtd: 3 });
  assert.deepEqual(quantidadeDoNome('Ana x2; 2026'), { nome: 'Ana; 2026', qtd: 2 });
  assert.deepEqual(quantidadeDoNome('Max'), { nome: 'Max', qtd: 1 });
  assert.deepEqual(quantidadeDoNome('Alex 2'), { nome: 'Alex 2', qtd: 1 });
  assert.equal(comQuantidade('Ana; 2026', 3), 'Ana x3; 2026');
  assert.equal(comQuantidade('Ana', 1), 'Ana');
});

test('textos: "cerca de", nomes juntos', () => {
  assert.equal(emMinutos(44.2), 'cerca de 45 minutos');
  assert.equal(emMinutos(0.9), 'cerca de 1 minuto');
  assert.equal(emGramas(0.3), 'menos de 1 g');
  assert.equal(juntarNomes(['Ana', 'Bia', 'Caio', 'Duda', 'Edu']), 'Ana, Bia, Caio e mais 2');
  assert.equal(juntarNomes(['Ana', 'Bia', 'Caio', 'Duda']), 'Ana, Bia, Caio e Duda');
});
