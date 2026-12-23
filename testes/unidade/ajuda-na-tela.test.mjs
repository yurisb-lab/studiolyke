// Dicas, busca, frase sobre a peça e motivo do botão apagado (etapa 1.15b).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { separarTecla } from '../../js/base/ui/dica.js';
import { procurar } from '../../js/oficina/nucleo/busca.js';
import { fraseDeAgora } from '../../js/oficina/nucleo/frase.js';
import { motivoDeApagado } from '../../js/oficina/nucleo/motivos.js';
import { FERRAMENTAS, LADO, ferramenta } from '../../js/oficina/ferramentas.js';
import { NOMES_ICONES } from '../../js/base/ui/icones.js';

const estado = (mais = {}) => ({ malha: {}, ocupado: false, conserto: {}, sel: { resumo: null }, corte: {}, pecas: { escolhidas: [] }, ...mais });
const ids = (t) => procurar(t).map((x) => x.id);

test('dica: o atalho sai do texto, e parênteses que não são tecla ficam', () => {
  assert.deepEqual(separarTecla('Refazer (Ctrl+Y)'), { texto: 'Refazer', tecla: 'Ctrl Y' });
  assert.deepEqual(separarTecla('Separar por cor (Ctrl+Shift+X)'), { texto: 'Separar por cor', tecla: 'Ctrl Shift X' });
  assert.deepEqual(separarTecla('Excluir (Delete)'), { texto: 'Excluir', tecla: 'Delete' });
  assert.deepEqual(separarTecla('Vista 3D (0)'), { texto: 'Vista 3D', tecla: '0' });
  assert.deepEqual(separarTecla('Separar isto (corte reto)'), { texto: 'Separar isto (corte reto)', tecla: '' });
  assert.deepEqual(separarTecla(''), { texto: '', tecla: '' });
});

test('busca: acha pelo nome, sem acento, pelo começo e por outras palavras', () => {
  assert.equal(ids('laco')[0], 'laco');
  assert.equal(ids('LAÇO')[0], 'laco');
  assert.equal(ids('simpl')[0], 'simplificar');
  assert.ok(ids('buraco').includes('conferir'));
  assert.ok(ids('ímã').includes('plano') && ids('ímã').includes('conectores'));
  assert.ok(ids('aumentar').includes('tamanho'));
  assert.equal(ids('exportar')[0], 'exportar');
  assert.equal(ids('separar cor')[0], 'incrustar');
  assert.ok(ids('memória').includes('modelo'));
  assert.deepEqual(ids('xyzabc'), []);
});

test('busca: sem texto mostra tudo; cada ferramenta é a primeira pelo próprio nome', () => {
  const todos = procurar('');
  for (const f of FERRAMENTAS) assert.ok(todos.some((x) => x.tipo === 'ferramenta' && x.id === f.id), f.id);
  for (const l of LADO.filter((x) => x.id !== 'ajustes')) assert.ok(todos.some((x) => x.tipo === 'lado' && x.id === l.id), l.id);
  for (const f of FERRAMENTAS) assert.equal(procurar(f.nome)[0].nome, f.nome);
  for (const x of todos) assert.ok(NOMES_ICONES.includes(x.icone), `${x.nome}: ícone ${x.icone}`);
});

test('busca: as ações existem na tela', () => {
  const html = readFileSync(new URL('../../oficina.html', import.meta.url), 'utf8');
  for (const x of procurar('').filter((y) => y.tipo === 'acao')) assert.ok(html.includes(`data-acao="${x.id}"`), x.id);
});

test('frase: diz o que fazer, e muda com o andamento', () => {
  assert.equal(fraseDeAgora({ ...estado(), malha: null }, ferramenta('plano'), 'varinha'), '');
  for (const f of FERRAMENTAS.filter((x) => !x.acao)) {
    const frase = fraseDeAgora(estado(), f, f.id);
    assert.ok(frase && frase.length <= 70 && !/\.$/.test(frase), `${f.id}: ${frase}`);
  }
  assert.match(fraseDeAgora(estado(), ferramenta('plano'), 'varinha'), /Clique em Plano/);
  assert.match(fraseDeAgora(estado({ corte: { ativo: true, plano: {} } }), ferramenta('plano'), 'plano'), /clique em Cortar/);
  assert.match(fraseDeAgora(estado({ sel: { resumo: { triangulos: 9 } } }), ferramenta('varinha'), 'varinha'), /Marcado/);
  assert.match(fraseDeAgora(estado({ pecas: { escolhidas: [0] } }), ferramenta('juntar'), 'mover'), /Shift/);
  assert.match(fraseDeAgora(estado({ conserto: { previa: {} } }), ferramenta('alisar'), 'alisar'), /Aplique ou cancele/);
});

test('motivo do botão apagado: primeiro a falta da peça, depois o do próprio botão', () => {
  // um "elemento" de mentira: serve em qualquer parte do seletor que cite a marca dele
  const botao = (marca) => ({ matches: (s) => s.split(',').map((p) => p.trim()).some((p) => p === marca || p === 'button') });
  assert.equal(motivoDeApagado(botao('[data-recortar]'), { ...estado(), malha: null }), 'Abra uma peça primeiro.');
  assert.equal(motivoDeApagado(botao('[data-recortar]'), estado({ ocupado: true })), 'Espere o app terminar.');
  assert.match(motivoDeApagado(botao('[data-recortar]'), estado()), /Marque uma parte/);
  assert.match(motivoDeApagado(botao('[data-pecas-juntar]'), estado()), /duas ou mais/);
  assert.match(motivoDeApagado(botao('[data-corte-aplicar]'), estado()), /toque na peça/);
  assert.equal(motivoDeApagado(botao('[data-sem-motivo]'), estado()), '');
});
