// Seção: peças (escolher e mover na mesa).

import { IMPRESSORA } from '../../config.js';
import { planoParaPlaca, origemPlaca, caixaDoObjeto } from '../../base/placas.js';
import { avisosDasPecas, placaNoPonto, translacao } from '../../base/pecas.js';
import { faixasDasPartes, todasAsPartes } from '../../base/projeto.js';
import * as sel from '../nucleo/selecao.js';
import { avisar } from '../../base/ui/paineis.js';
import { estado, visualizador } from '../estado.js';
import { telaParaMostrar } from './exportar.js';
import { aplicarOperacao } from './historico.js';
import { renderizarPainelSelecao, desenhaNaPeca } from './selecao.js';
import { mostrarPecasNaTela, renderizarPainelPecas } from './girar-tamanho.js';
import { ocultosNaMalha, ocultosNaTela, ligarMedida, temTravada } from './organizar.js';
import { objetoDoTriangulo, sairDoCorte } from './corte.js';
import { ligarTinta } from './tinta.js';
import { fecharColocar } from './colocar.js';
import { fecharRiscar } from './riscar.js';
import { sairDoCriar } from './criar.js';

// --- peças (etapa 1.10a) ---------------------------------------------------------

/** Liga ou desliga o modo Peças (o toque escolhe a peça inteira, arrastar move). */
export function ligarModoPecas(ligar = true) {
  const p = estado.pecas;
  if (ligar && !estado.malha) return;
  if (ligar && estado.corte.ativo) sairDoCorte();
  if (ligar && estado.colocar.ativo) fecharColocar();
  if (ligar && estado.riscar.ativo) fecharRiscar();
  if (ligar && estado.medida.ativo) ligarMedida(false);
  if (ligar && estado.tinta.ativo) ligarTinta(false);
  p.ativo = !!ligar;
  if (!p.ativo) { p.deitar = false; sairDoCriar(); }
  visualizador.modoLaco(!p.ativo && !estado.corte.ativo && desenhaNaPeca());
  mostrarPecasNaTela();
  renderizarPainelPecas();
  renderizarPainelSelecao();
}

/** Índices válidos da escolha (o modelo pode ter mudado: desfazer, excluir…). */
export function escolhaValida() {
  const m = estado.malha;
  const p = estado.pecas;
  if (!m) return []; // (o modelo está emprestado ao worker: a escolha vale quando ele voltar)
  p.escolhidas = p.escolhidas.filter((io) => io >= 0 && io < m.objetos.length);
  return p.escolhidas;
}

export function escolherPecas(lista) {
  const m = estado.malha;
  if (!m) return;
  estado.pecas.escolhidas = [...new Set(lista)].filter((io) => io >= 0 && io < m.objetos.length).sort((a, b) => a - b);
  mostrarPecasNaTela();
  renderizarPainelPecas();
}

export function escolherTodas() {
  if (!estado.malha) return;
  if (!estado.pecas.ativo) ligarModoPecas(true);
  escolherPecas(estado.malha.objetos.map((_, i) => i));
}

/** Parte (índice em todasAsPartes) de cada faixa da malha da tela. */
export function faixasDaTela() {
  const m = estado.malha, t = estado.tela;
  if (t && t.faixas) return t.faixas;
  return t && !t.faixas ? null : faixasDasPartes(m);
}

/** Peça embaixo do ponto da tela: { objeto, ponto } ou null. Usa a malha da tela (mais leve). */
export function objetoNoPonto(x, y) {
  const m = estado.malha;
  if (!m) return null;
  const { origem, direcao } = visualizador.raio(x, y);
  const faixas = faixasDaTela();
  const tela = telaParaMostrar();
  if (faixas && tela !== m) {
    const a = sel.raioNaMalha({ posicoes: tela.posicoes, indices: tela.indices }, origem, direcao, ocultosNaTela(faixas, tela.indices.length / 3));
    if (!a) return null;
    const partes = todasAsPartes(m);
    for (let k = 0; k < faixas.length; k++) {
      const f = faixas[k];
      if (a.triangulo >= f.primeiroTriangulo && a.triangulo < f.primeiroTriangulo + f.numTriangulos) {
        const parte = partes[f.parte ?? k];
        return parte ? { objeto: parte.indiceObjeto, ponto: a.ponto } : null;
      }
    }
    return null;
  }
  const a = sel.raioNaMalha(m, origem, direcao, ocultosNaMalha());
  return a ? { objeto: objetoDoTriangulo(a.triangulo), ponto: a.ponto } : null;
}

/** Toque rápido no modo Peças: fora das peças, solta a escolha. */
export function tocarNasPecas(t) {
  if (performance.now() - estado.pecas.pressionou < 600) return;
  if (objetoNoPonto(t.x, t.y)) return;
  if (!estado.pecas.somar && !t.shift) escolherPecas([]);
}

/** Quanto as peças sem posição (STL/OBJ) andam quando forem para a placa (para os números da tela). */
export function deslocamentoVirtual() {
  const plano = estado.malha ? planoParaPlaca(estado.malha) : null;
  return plano ? { d: plano.d, sem: new Set(plano.sem) } : null;
}

/** Caixa das peças como elas ficam no espaço da placa. */
export function caixaVirtual(objetos) {
  const m = estado.malha;
  const v = deslocamentoVirtual();
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const io of objetos) {
    const c = caixaDoObjeto(m, io);
    const d = v && v.sem.has(io) ? v.d : [0, 0, 0];
    for (let e = 0; e < 3; e++) {
      min[e] = Math.min(min[e], c.min[e] + d[e]);
      max[e] = Math.max(max[e], c.max[e] + d[e]);
    }
  }
  return Number.isFinite(min[0]) ? { min, max } : null;
}

/** Posição da escolha: centro X/Y (mm, da borda da placa) e Z de baixo, e a placa. */
export function posicaoDaEscolha() {
  const m = estado.malha;
  const lista = escolhaValida();
  if (!m || !lista.length) return null;
  const c = caixaVirtual(lista);
  if (!c) return null;
  const cx = (c.min[0] + c.max[0]) / 2, cy = (c.min[1] + c.max[1]) / 2;
  let placa = placaNoPonto(m, cx, cy);
  if (placa < 0) placa = Math.max(0, m.placas.findIndex((pl) => pl.objetos.includes(lista[0])));
  const o = origemPlaca(placa, m.placas.length);
  return { x: cx - o[0], y: cy - o[1], z: c.min[2], placa, caixa: c };
}

/** Avisos da mesa (guardados até o modelo mudar). */
export function avisosDaMesa() {
  const m = estado.malha;
  if (!m) return [];
  const chave = `${estado.historico.versao}|${estado.historico.posicao}|${estado.versaoTela}|${m.objetos.length}|${m.indices.length}`;
  const c = estado.pecas.cache;
  if (c && c.chave === chave && c.malha === m) return c.avisos;
  const avisos = avisosDasPecas(m);
  estado.pecas.cache = { chave, malha: m, avisos };
  return avisos;
}

export function nomeDaEscolha(lista = estado.pecas.escolhidas) {
  const m = estado.malha;
  if (lista.length === 1) return m.objetos[lista[0]].nome;
  return lista.length === m.objetos.length ? 'todas as peças' : `${lista.length} peças`;
}

/**
 * Aplica uma transformação na escolha (entra no histórico).
 * T: uma para todas; ou matrizes: uma por peça (na ordem da escolha).
 */
export function transformarEscolha(acao, { T = null, matrizes = null, objetos = null, extra = {} } = {}) {
  const m = estado.malha;
  const lista = objetos || escolhaValida();
  if (!m || estado.ocupado || !lista.length || temTravada(lista)) return false;
  try {
    aplicarOperacao('transformar', { acao, objetos: [...lista], ...(matrizes ? { matrizes } : { matriz: T }), nome: nomeDaEscolha(lista), ...extra });
  } catch (erro) {
    avisar(erro.message, 'aviso', 6000);
    return false;
  }
  return true;
}

export function moverEscolha(d, acao = 'mover') {
  if (!d || (!d[0] && !d[1] && !d[2])) return false;
  return transformarEscolha(acao, { T: translacao(d) });
}

/** Campo X, Y ou Z: leva a escolha para essa posição (mm, como o painel mostra). */
export function definirPosicao(eixo, v) {
  const p = posicaoDaEscolha();
  if (!p || !Number.isFinite(v)) return false;
  const atual = { x: p.x, y: p.y, z: p.z }[eixo];
  const k = { x: 0, y: 1, z: 2 }[eixo];
  const d = [0, 0, 0];
  d[k] = Math.round((v - atual) * 1000) / 1000;
  if (Math.abs(d[k]) < 1e-4) return false;
  return moverEscolha(d, 'posicao');
}

export function centralizarEscolha() {
  const p = posicaoDaEscolha();
  if (!p) return false;
  const d = [IMPRESSORA.mesaX / 2 - p.x, IMPRESSORA.mesaY / 2 - p.y, 0];
  if (Math.abs(d[0]) < 1e-4 && Math.abs(d[1]) < 1e-4) {
    avisar('Já está no centro da placa.', 'info', 2000);
    return false;
  }
  return moverEscolha(d, 'centralizar');
}

export function baixarEscolha() {
  const m = estado.malha;
  const lista = escolhaValida();
  if (!m || !lista.length) return false;
  const v = deslocamentoVirtual();
  const matrizes = lista.map((io) => {
    const c = caixaDoObjeto(m, io);
    const z = c.min[2] + (v && v.sem.has(io) ? v.d[2] : 0);
    return translacao([0, 0, -z]);
  });
  if (matrizes.every((T) => Math.abs(T[11]) < 1e-4)) {
    avisar('Já está apoiada na mesa.', 'info', 2000);
    return false;
  }
  return transformarEscolha('baixar', { matrizes });
}
