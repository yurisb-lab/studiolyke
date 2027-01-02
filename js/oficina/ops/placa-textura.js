// Placa de amostras da textura (fase 5): cada desenho em dois tamanhos, em plaquinhas numeradas de
// 45 mm, para o cliente ver e pegar na feira. Já sai com o relevo de verdade, feito pela mesma
// conta do arquivo exportado.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { criarMalha } from '../../base/malha.js';
import { IDENTIDADE } from '../../base/projeto.js';
import { novaMontagem } from '../../base/extrudar.js';
import { compactar } from '../nucleo/selecao.js';
import { desenharNumero } from './placa-folga.js';
import { fazerTextura, malhaComRelevo } from './textura.js';
import { LEGENDA_DAS_AMOSTRAS } from '../padroes-amostras.js';

const LADO = 45, ALTO = 3, FAIXA = 10, BORDA = 1.5, VAO = 5, EM_LINHA = 4, NUMERO = 0.6; // mm

/** Uma plaquinha: caixa com o topo dividido (faixa lisa do número, moldura e o quadro do desenho). */
function plaquinha(P, T, x0, y0) {
  const xs = [0, BORDA, LADO - BORDA, LADO], ys = [0, FAIXA, LADO - BORDA, LADO], v0 = P.length / 3, t0 = T.length / 3, v = (i, j, k) => v0 + k * 16 + j * 4 + i;
  for (const z of [0, ALTO]) for (const y of ys) for (const x of xs) P.push(x0 + x, y0 + y, z);
  const q = (a, b, c, d) => T.push(a, b, c, a, c, d);
  let quadro = 0;
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    q(v(i, j, 0), v(i, j + 1, 0), v(i + 1, j + 1, 0), v(i + 1, j, 0));
    if (i === 1 && j === 1) quadro = T.length / 3;
    q(v(i, j, 1), v(i + 1, j, 1), v(i + 1, j + 1, 1), v(i, j + 1, 1));
  }
  for (let i = 0; i < 3; i++) {
    q(v(i, 0, 0), v(i + 1, 0, 0), v(i + 1, 0, 1), v(i, 0, 1));
    q(v(i + 1, 3, 0), v(i, 3, 0), v(i, 3, 1), v(i + 1, 3, 1));
    q(v(0, i + 1, 0), v(0, i, 0), v(0, i, 1), v(0, i + 1, 1));
    q(v(3, i, 0), v(3, i + 1, 0), v(3, i + 1, 1), v(3, i, 1));
  }
  return { t0, n: T.length / 3 - t0, quadro };
}

/** Devolve { malha (com o relevo), legenda: [{ numero, padrao, nome, tamanho, fundo }] }. */
export function criarPlacaDeAmostras({ maximo = 900000 } = {}) {
  const P = [], T = [], objetos = [], quadros = [];
  LEGENDA_DAS_AMOSTRAS.forEach((a, k) => {
    const x = (k % EM_LINHA) * (LADO + VAO), y = (Math.ceil(LEGENDA_DAS_AMOSTRAS.length / EM_LINHA) - 1 - Math.floor(k / EM_LINHA)) * (LADO + VAO), p = plaquinha(P, T, x, y), n = novaMontagem();
    desenharNumero(n, String(a.numero), x + LADO / 2, y + FAIXA / 2, ALTO, ALTO + NUMERO);
    const t1 = T.length / 3, v1 = P.length / 3, N = n.pos.final();
    for (let i = 0; i < N.length; i++) P.push(N[i]);
    for (const q of n.tri.final()) T.push(q + v1);
    const fim = T.length / 3, parte = (nome, de, quantos) => ({ nome, subtipo: 'normal_part', primeiroTriangulo: de, numTriangulos: quantos, matriz: IDENTIDADE, extrusora: 1, config: [] });
    objetos.push({ nome: `${a.numero} · ${a.nome} ${a.tamanho.toLocaleString('pt-BR')} mm`, primeiroTriangulo: p.t0, numTriangulos: fim - p.t0, extrusora: 1, matriz: [1, 0, 0, 0, 1, 0, 0, 0, 1, x + LADO / 2, y + LADO / 2, 0], imprimivel: true, config: [], partes: [parte('Plaquinha', p.t0, p.n), parte('Número', t1, fim - t1)] });
    quadros.push(p.quadro);
  });
  const margem = (256 - (EM_LINHA * (LADO + VAO) - VAO)) / 2; // no meio da mesa
  for (let i = 0; i < P.length; i++) if (i % 3 < 2) P[i] += margem;
  for (const o of objetos) { o.matriz[9] += margem; o.matriz[10] += margem; }
  const malha = criarMalha({ posicoes: Float64Array.from(P), indices: Uint32Array.from(T), objetos });
  malha.nome = 'Placa de amostras de textura';
  LEGENDA_DAS_AMOSTRAS.forEach((a, k) => {
    const mascara = new Uint8Array(T.length / 3);
    mascara.fill(1, quadros[k], quadros[k] + 2);
    fazerTextura(malha, { objetos: [k], onde: 'marcado', mascara, selecao: compactar(mascara), camadas: [{ padrao: a.padrao, tamanho: a.tamanho, giro: 0 }], fundo: a.fundo, projecao: 'reta', lado: 'cima', semSuporte: false });
  });
  return { ...malhaComRelevo(malha, { maximo }), legenda: LEGENDA_DAS_AMOSTRAS };
}

