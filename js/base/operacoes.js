// Registro das operações que mudam o modelo (uma por arquivo).
// A base conhece as operações da mesa (js/base/mesa/: mover, girar, tamanho, placas,
// organizar, juntar e separar, filamento, nomes); cada app registra as suas com
// registrar() (a Oficina: js/oficina/operacoes.js). Assim o histórico refaz qualquer
// receita sem a base importar nada de um app.
// Cada operação tem:
//   tipo, editavel, rotulo(receita)
//   aplicar(malha, receita, { guardarVolta }) -> { volta, voltaBytes, tela, ... }
//   desfazer(malha, receita, volta)            (quando há volta guardada)
//   naTela(tela, receita)                      (opcional: atualiza a tela sem refazer)
//   pesada                                     (opcional: roda no worker, grava ponto de
//                                              restauração; refazer = reabrir pelo ponto)
//   limpaSelecao                               (opcional: muda os triângulos; a seleção de antes não vale mais)
// O histórico guarda só a receita { tipo, params }; refazer = aplicar as receitas de novo.
//
// Carregar só quando usa (etapa 1.12d): um app pode registrar só a FICHA de uma operação
// ({ tipo, editavel, pesada, limpaSelecao, rotulo, carregar }), sem o código. operacao()
// devolve a ficha (basta para o histórico mostrar e decidir); antes de aplicar ou desfazer,
// carregarOperacoes([tipos]) baixa o código, que fica no lugar da ficha.

import { numerarPecas } from './projeto.js';
import { trazer } from './rede.js';
import { filamento } from './mesa/filamento.js';
import { pinturaTrocar } from './mesa/pintura-trocar.js';
import { placas } from './mesa/placas.js';
import { escalar } from './mesa/escalar.js';
import { transformar } from './mesa/transformar.js';
import { pecas } from './mesa/pecas.js';
import { renomear } from './mesa/renomear.js';
import { papel } from './mesa/papel.js';
import { organizar } from './mesa/organizar.js';
import { adicionar } from './mesa/adicionar.js';

/** tipo -> operação. Só leitura fora daqui: para incluir, use registrar(). */
export const OPERACOES = {};

const pronta = (op) => typeof op.aplicar === 'function';

/**
 * Registra operações ou fichas (um app chama ao carregar). Registrar de novo o mesmo tipo
 * é recusado, menos a operação pronta no lugar da própria ficha.
 */
export function registrar(...ops) {
  for (const op of ops) {
    if (!op || !op.tipo || (!pronta(op) && typeof op.carregar !== 'function')) throw new Error('Operação sem tipo ou sem aplicar.');
    const antes = OPERACOES[op.tipo];
    if (antes && antes !== op && !(pronta(op) && !pronta(antes))) throw new Error(`Operação repetida: ${op.tipo}`);
    OPERACOES[op.tipo] = op;
  }
}

/** A operação já tem o código (não é só a ficha)? */
export function carregada(tipo) {
  const op = OPERACOES[tipo];
  return !!op && pronta(op);
}

/** Baixa o código das operações destes tipos que ainda são só ficha (tipos repetidos ou desconhecidos são ignorados). */
export async function carregarOperacoes(tipos) {
  const faltam = [...new Set(tipos)].filter((t) => OPERACOES[t] && !pronta(OPERACOES[t]));
  await Promise.all(faltam.map(async (t) => {
    const op = await trazer(() => OPERACOES[t].carregar());
    if (!op || op.tipo !== t || !pronta(op)) throw new Error(`O código da operação ${t} não veio certo.`);
    if (!pronta(OPERACOES[t])) OPERACOES[t] = op;
  }));
}

/** A operação com o código, para aplicar ou desfazer (erro claro se ainda é só a ficha). */
export function operacaoPronta(tipo) {
  const op = operacao(tipo);
  if (!pronta(op)) throw new Error(`A operação ${tipo} ainda não foi carregada.`);
  return op;
}

/** Operações da mesa: servem a todos os apps. */
export const DA_MESA = [filamento, pinturaTrocar, placas, escalar, transformar, pecas, renomear, organizar, adicionar, papel];
registrar(...DA_MESA);

export function operacao(tipo) {
  const op = OPERACOES[tipo];
  if (!op) throw new Error(`Operação desconhecida: ${tipo}`);
  return op;
}

/** Depois de aplicar uma operação: as peças novas ganham número (ver numerarPecas). */
export function numerarDepoisDe(tipo, malha) {
  return numerarPecas(malha, { copia: tipo === 'pecas' });
}

/**
 * Aplica receitas em ordem (ao reabrir um projeto ou refazer o histórico).
 * anexos: arquivos já lidos que algumas receitas usam (adicionar modelo), por chave.
 * Uma receita que falha é pulada. Devolve { falhas: [{ indice, mensagem }], voltas }.
 * Com guardarVolta, voltas[i] = { volta, voltaBytes } de cada receita (para o desfazer rápido).
 * @param {{tipo:string, params:object}[]} receitas
 */
export function aplicarReceitas(malha, receitas, { guardarVolta = false, aoProgresso = null, anexos = null, imagens = null } = {}) {
  const falhas = [];
  const voltas = [];
  numerarPecas(malha);
  const paineis = []; // o que o painel de cada passo mostra (ex.: conectores do corte)
  receitas.forEach((r, i) => {
    if (aoProgresso) aoProgresso(i / Math.max(1, receitas.length));
    try {
      const res = operacaoPronta(r.tipo).aplicar(malha, r.params, { guardarVolta, anexos, imagens });
      numerarDepoisDe(r.tipo, malha);
      voltas.push(guardarVolta && res.volta ? { volta: res.volta, voltaBytes: res.voltaBytes || 0 } : null);
      paineis.push((res.info && res.info.painel) || null);
    } catch (erro) {
      voltas.push(null);
      paineis.push(null);
      falhas.push({ indice: i, mensagem: erro && erro.message ? erro.message : String(erro) });
    }
  });
  return { falhas, voltas, paineis };
}

/** Buffers das voltas (para devolver do worker sem copiar). */
export function transferiveisDasVoltas(voltas) {
  const lista = [];
  for (const v of voltas) {
    if (!v || !v.volta) continue;
    for (const a of Object.values(v.volta)) if (a && a.buffer && a.buffer.byteLength && !lista.includes(a.buffer)) lista.push(a.buffer);
  }
  return lista;
}
