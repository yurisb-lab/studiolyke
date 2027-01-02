// Conferência do "Preparar boneco" (2.13c): o que saiu depois do "Fazer tudo". Só olha, não muda
// nada: quantas peças e pinos, se está tudo fechado, se cabe na A1, o que nasce no ar (pede
// suporte) e a purga. Roda no worker.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { IMPRESSORA } from '../../config.js';
import { caixaDeObjetos } from './corte.js';
import { gradeDoObjeto } from './divisao.js';
import { prepararGrade } from './esqueleto.js';
import { partesNoAr, semApoio } from './noar.js';
import { extrair, soldar, arestasDe } from './reparo.js';
import { medirPurga } from '../../base/purga.js';
import { filamentosUsados } from './preparo.js';

const CELULAS = 30000; // por peça: bem menos que a do boneco inteiro, e cada peça é menor
const LIVRE_MIN = 2; // mm: o que encosta no resto antes disso a impressora vence sem suporte
const AREA_MIN = 20; // mm²: menos que isso não muda a escolha do suporte

/** Os conectores do corte só se conhecem pelo nome (nucleo/encaixes.js); os do encaixe têm a marca. */
const ehPino = (o) => (!!o.pino && !o.pino.base) || /^(Pino|Biscoito|Tala|Bola) /.test(o.nome);
const partesNormais = (o) => o.partes.filter((p) => !p.subtipo || p.subtipo === 'normal_part');

/** Lados soltos da parte (0 = fechada). */
function ladosSoltos(m, parte) {
  const local = extrair(m.posicoes, m.indices, Int32Array.from({ length: parte.numTriangulos }, (_, i) => parte.primeiroTriangulo + i));
  soldar(local);
  const { cont, nE } = arestasDe(local);
  let n = 0;
  for (let e = 0; e < nE; e++) if (cont[e] & 1) n++;
  return n;
}

/**
 * Confere o modelo pronto. cfg: configuração do Bambu (para a purga). Devolve { pecas, pinos, reserva,
 * placas, filamentos: [números], abertas: [nomes], grandes: [nomes], noAr: [{ nome, soltas:
 * [{ pos, altura, livre }] }], semApoio: [{ nome, area (mm², virada para baixo) }], purga (de base/purga.js) }.
 */
export async function conferirPronto(m, { cfg = null, aoProgresso = null, respirar = null } = {}) {
  const r = { pecas: 0, pinos: 0, reserva: 0, placas: m.placas.filter((p) => p.objetos.length).length, filamentos: filamentosUsados(m), abertas: [], grandes: [], noAr: [], semApoio: [], purga: null };
  for (const [io, o] of m.objetos.entries()) {
    if (aoProgresso) aoProgresso((0.85 * io) / m.objetos.length);
    if (respirar) await respirar();
    if (partesNormais(o).some((p) => ladosSoltos(m, p))) r.abertas.push(o.nome);
    if (ehPino(o)) { r.pinos++; if (/\(reserva\)/.test(o.nome)) r.reserva++; continue; } // o pino é impresso deitado: não precisa do resto
    r.pecas++;
    const t = caixaDeObjetos(m, [io]).tamanho;
    if (t[0] > IMPRESSORA.mesaX || t[1] > IMPRESSORA.mesaY || t[2] > IMPRESSORA.alturaMax) r.grandes.push(o.nome);
    const G = gradeDoObjeto(m, io, { celulas: CELULAS });
    const soltas = G ? partesNoAr(prepararGrade(G)).filter((x) => x.livre >= LIVRE_MIN).map(({ pos, altura, livre }) => ({ pos, altura, livre })) : [];
    if (soltas.length) r.noAr.push({ nome: o.nome, soltas });
    const { area } = semApoio([{ pos: m.posicoes, idx: m.indices, faixas: partesNormais(o) }]);
    if (area >= AREA_MIN) r.semApoio.push({ nome: o.nome, area });
  }
  r.semApoio.sort((a, b) => b.area - a.area);
  r.purga = medirPurga(m, { cfg, aoProgresso: aoProgresso && ((f) => aoProgresso(0.85 + 0.15 * f)) });
  return r;
}
