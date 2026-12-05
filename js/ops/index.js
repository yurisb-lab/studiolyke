// Lista das operações que mudam o modelo (uma por arquivo nesta pasta).
// Cada operação tem:
//   tipo, editavel, rotulo(receita)
//   aplicar(malha, receita, { guardarVolta }) -> { volta, voltaBytes, tela, ... }
//   desfazer(malha, receita, volta)            (quando há volta guardada)
//   naTela(tela, receita)                      (opcional: atualiza a tela sem refazer)
//   pesada                                     (opcional: roda no worker, grava ponto de
//                                              restauração; refazer = reabrir pelo ponto)
//   limpaSelecao                               (opcional: muda os triângulos; a seleção de antes não vale mais)
// O histórico guarda só a receita { tipo, params }; refazer = aplicar as receitas de novo.

import { filamento } from './filamento.js';
import { pinturaTrocar } from './pintura-trocar.js';
import { recortar } from './recortar.js';
import { cortar } from './cortar.js';
import { porDePe } from './por-de-pe.js';
import { incrustar } from './incrustar.js';
import { placas } from './placas.js';
import { escalar } from './escalar.js';
import { pintar } from './pintar.js';
import { transformar } from './transformar.js';
import { pecas } from './pecas.js';
import { renomear } from './renomear.js';
import { organizar } from './organizar.js';
import { adicionar } from './adicionar.js';
import { consertar } from './consertar.js';
import { fundir } from './fundir.js';
import { alisar } from './alisar.js';

export const OPERACOES = {
  [filamento.tipo]: filamento,
  [pinturaTrocar.tipo]: pinturaTrocar,
  [recortar.tipo]: recortar,
  [cortar.tipo]: cortar,
  [porDePe.tipo]: porDePe,
  [incrustar.tipo]: incrustar,
  [placas.tipo]: placas,
  [escalar.tipo]: escalar,
  [pintar.tipo]: pintar,
  [transformar.tipo]: transformar,
  [pecas.tipo]: pecas,
  [renomear.tipo]: renomear,
  [organizar.tipo]: organizar,
  [adicionar.tipo]: adicionar,
  [consertar.tipo]: consertar,
  [fundir.tipo]: fundir,
  [alisar.tipo]: alisar,
};

export function operacao(tipo) {
  const op = OPERACOES[tipo];
  if (!op) throw new Error(`Operação desconhecida: ${tipo}`);
  return op;
}

/**
 * Aplica receitas em ordem (ao reabrir um projeto ou refazer o histórico).
 * anexos: arquivos já lidos que algumas receitas usam (adicionar modelo), por chave.
 * Uma receita que falha é pulada. Devolve { falhas: [{ indice, mensagem }], voltas }.
 * Com guardarVolta, voltas[i] = { volta, voltaBytes } de cada receita (para o desfazer rápido).
 * @param {{tipo:string, params:object}[]} receitas
 */
export function aplicarReceitas(malha, receitas, { guardarVolta = false, aoProgresso = null, anexos = null } = {}) {
  const falhas = [];
  const voltas = [];
  receitas.forEach((r, i) => {
    if (aoProgresso) aoProgresso(i / Math.max(1, receitas.length));
    try {
      const res = operacao(r.tipo).aplicar(malha, r.params, { guardarVolta, anexos });
      voltas.push(guardarVolta && res.volta ? { volta: res.volta, voltaBytes: res.voltaBytes || 0 } : null);
    } catch (erro) {
      voltas.push(null);
      falhas.push({ indice: i, mensagem: erro && erro.message ? erro.message : String(erro) });
    }
  });
  return { falhas, voltas };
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
