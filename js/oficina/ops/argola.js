// Operação: argola ou furo para o cordão, no lugar tocado.
//
// Receita: { ponto, normal, giro, modo: 'argola' | 'furo', furo, parede, espessura, filamento, nome }
//   argola: uma parte nova no mesmo objeto. Nasce 2,5 mm para dentro da peça (e termina na
//           superfície dela, sem se atravessar), com pelo menos 1,2 mm de parede.
//   furo:   um furo reto, da face tocada até sair do outro lado, com 1,2 mm em volta.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { lugarDaArgola, contornoDaArgola, medirFuro } from '../nucleo/argola.js';
import { matrizDe } from './booleana.js';
import { pegarParte, porParte, trocarCorpo, ErroNaPeca } from './na-peca.js';
import { FICHAS } from '../fichas.js';

const PRESA_MINIMO = 0.15; // parte do pé da argola que precisa estar dentro da peça
const PRESA_BOA = 0.5;
const mm = (x) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

export const argola = {
  ...FICHAS.argola,

  aplicar(malha, p) {
    return { volta: null, tela: 'refazer', info: porArgola(malha, p) };
  },
};

/** Muda a malha. Devolve { nome, modo, avisos, painel, volume }. */
export function porArgola(malha, p = {}) {
  if (!Array.isArray(p.ponto) || !Array.isArray(p.normal)) throw new ErroNaPeca('Toque na peça para dizer onde fica.');
  const avisos = [], lixo = [], guardar = (x) => { lixo.push(x); return x; }, furar = p.modo === 'furo';
  try {
    const pega = pegarParte(malha, p.ponto, p.normal, guardar), { wasm, entrada, parte, objeto, w } = pega;
    let volume;
    if (furar) {
      const f = medirFuro(malha, p, [parte.primeiroTriangulo, parte.primeiroTriangulo + parte.numTriangulos], w.sinal);
      if (f.fora) throw new ErroNaPeca('O furo fica perto demais da borda: precisa sobrar 1,2 mm em volta. Toque mais para dentro ou diminua o furo.');
      const cil = guardar(guardar(guardar(wasm.CrossSection.circle(f.r, 48)).extrude(f.fundo + f.alto + 1)).transform(matrizDe(f.E[0], f.E[1], f.E[2], p.ponto.map((x, e) => x - (f.fundo + 0.5) * f.E[2][e]))));
      const corpo = guardar(entrada.m.subtract(cil));
      volume = entrada.m.volume() - corpo.volume();
      trocarCorpo(malha, pega, corpo, pega.filamento);
    } else {
      const l = lugarDaArgola(malha, p, [objeto.primeiroTriangulo, objeto.primeiroTriangulo + objeto.numTriangulos]);
      const pares = (c) => c.reduce((r, _, i) => (i % 2 ? r : [...r, [c[i], c[i + 1]]]), []);
      // no plano da argola: x = direita, y = para fora; a grossura vai no eixo do furo
      const eixo = l.E[1].map((x) => -x), base = matrizDe(l.E[0], l.E[2], eixo, l.centro.map((x, e) => x - (l.esp / 2) * eixo[e]));
      const solido = (forma) => guardar(guardar(forma.extrude(l.esp)).transform(base));
      const cheia = guardar(new wasm.CrossSection([pares(contornoDaArgola(l, 48))], 'NonZero')), buraco = guardar(guardar(wasm.CrossSection.circle(l.r, 48)).translate([0, l.alto]));
      const pe = solido(guardar(new wasm.CrossSection([[[-l.R, -l.funda], [l.R, -l.funda], [l.R, 0], [-l.R, 0]]], 'NonZero')));
      const presa = guardar(pe.intersect(entrada.m)).volume() / pe.volume();
      if (presa < PRESA_MINIMO) throw new ErroNaPeca('A argola quase não encosta na peça ali. Toque num lugar mais cheio.');
      if (presa < PRESA_BOA) avisos.push('A argola está presa por pouco. Um lugar mais cheio da peça segura melhor.');
      if (l.noAr) avisos.push('A argola fica no ar e vai precisar de suporte. Ponha mais perto da mesa ou gire 90°.');
      const pedacos = guardar(solido(guardar(cheia.subtract(buraco))).subtract(entrada.m)).decompose().map(guardar);
      const anel = pedacos.sort((a, b) => b.volume() - a.volume())[0]; // (a ponta do pé que saiu do outro lado cai fora)
      if (!anel || anel.isEmpty()) throw new ErroNaPeca('A argola ficou toda dentro da peça. Toque num lugar mais para fora.');
      volume = anel.volume();
      porParte(malha, pega, anel, 'Argola', p.filamento > 0 ? Math.round(p.filamento) : pega.filamento);
    }
    return { nome: furar ? `Furo de ${mm(p.furo)} mm` : 'Argola', peca: objeto.nome, modo: furar ? 'furo' : 'argola', volume, avisos, painel: { avisos } };
  } finally {
    for (const x of lixo) x.delete();
  }
}
