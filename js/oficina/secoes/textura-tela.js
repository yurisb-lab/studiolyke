// Textura em relevo na tela (fase 5): junta os triângulos texturizados da malha da tela e manda
// para o visualizador, que só brinca com a luz (js/base/ui/relevo-na-tela.js). Vale para o que já
// está na peça e para o que o painel está montando.

import { todasAsPartes, filamentoDaParte } from '../../base/projeto.js';
import { corSimples } from '../../base/pintura.js';
import { destaque, INTEIRO } from '../nucleo/selecao.js';
import { marcasDaMalha, quadroDoObjeto, prepararTextura } from '../nucleo/textura.js';
import { estado, visualizador } from '../estado.js';
import { ocultosNaMalha } from './organizar.js';
import { contextoSelecao } from './selecao.js';

/**
 * Desenha as texturas. novo: null ou { vai (1 por triângulo), cadastros: Map(objeto → cadastro) },
 * o que o painel está montando, que fica no lugar do que a peça tem ali.
 */
export function desenharTexturas(novo = estado.textura.previa) {
  const m = estado.malha;
  if (!m || (!m.texturas && !novo) || !visualizador.peca) { visualizador.limparRelevo(); return 0; }
  if (novo && novo.vai.length !== m.indices.length / 3) novo = null;
  const marcas = marcasDaMalha(m), ocultos = ocultosNaMalha(), I = m.indices, n = I.length / 3, pint = m.pinturaCor;
  const mesma = !estado.tela || !estado.tela.posicoes, fino = (t) => !!estado.tela && !!pint && pint.inicio[t + 1] - pint.inicio[t] > 1 && corSimples(pint, t) === -1;
  const grupos = [], porId = new Map(), de = new Uint16Array(n); // de: o grupo de cada triângulo inteiro (0 = nenhum)
  const grupo = (io, id, resto) => { // resto: o que continua em volta do adesivo
    const q = (io * 1024 + id) * 1024 + resto;
    let g = porId.get(q);
    if (!g) { g = { n: grupos.length + 1, objeto: m.objetos[io], x: id ? m.texturas[id] : novo.cadastros.get(io), resto, finos: null, lista: [] }; grupos.push(g); porId.set(q, g); }
    return g;
  };
  for (const { parte, objeto, indiceObjeto: io } of todasAsPartes(m)) {
    const fil = filamentoDaParte(parte, objeto), temNovo = novo && novo.cadastros.has(io);
    for (let t = parte.primeiroTriangulo; t < parte.primeiroTriangulo + parte.numTriangulos; t++) {
      const vivo = temNovo && novo.vai[t];
      if ((!vivo && !(marcas && marcas[t])) || (ocultos && ocultos[t])) continue;
      const antiga = marcas ? marcas[t] : 0, emVolta = vivo ? (antiga && novo.cadastros.get(io).projecao === 'adesivo' && !m.texturas[antiga].cor ? antiga : 0) : m.texturas[antiga].resto || 0;
      const g = grupo(io, vivo ? 0 : antiga, emVolta), { cor } = g.x;
      if (fino(t)) { if (!g.finos) g.finos = new Uint8Array(n); g.finos[t] = cor || INTEIRO; continue; }
      if (cor && ((pint ? corSimples(pint, t) : 0) || fil) !== cor) continue;
      de[t] = g.n;
    }
  }
  if (mesma) { for (let t = 0; t < n; t++) if (de[t]) grupos[de[t] - 1].lista.push(I[t * 3], I[t * 3 + 1], I[t * 3 + 2]); } else {
    // malha leve: o triângulo da tela leva a textura que tem em dois cantos ou mais
    const V = new Uint16Array(m.posicoes.length / 3), ti = estado.tela.indices, o = estado.tela.origem;
    for (let t = 0; t < n; t++) if (de[t]) { V[I[t * 3]] = de[t]; V[I[t * 3 + 1]] = de[t]; V[I[t * 3 + 2]] = de[t]; }
    for (let i = 0; i < ti.length; i += 3) {
      const a = V[o[ti[i]]], b = V[o[ti[i + 1]]], c = V[o[ti[i + 2]]], g = a && (a === b || a === c) ? a : b && b === c ? b : 0;
      if (g) grupos[g - 1].lista.push(ti[i], ti[i + 1], ti[i + 2]);
    }
  }
  const ctx = grupos.some((g) => g.finos) ? contextoSelecao() : null;
  const itens = grupos.flatMap((g) => {
    const indices = Uint32Array.from(g.lista), pedacos = g.finos ? destaque(m, ctx, g.finos, estado.tela).pedacos : null, pilha = [g.x];
    for (let id = g.resto; id && m.texturas[id]; id = m.texturas[id].resto) pilha.push(m.texturas[id]);
    return pilha.map((x, k) => {
      const q = quadroDoObjeto(g.objeto, x.vira), dentro = x.sentido === 'dentro' && x.projecao === 'adesivo';
      return { ...prepararTextura(x, q), e: q.e, o: q.o, fundo: x.fundo, sinal: dentro ? -1 : 1, indices, pedacos, acima: pilha.length - 1 - k };
    });
  }).filter((x) => x.camadas.length);
  visualizador.mostrarRelevo(itens);
  return itens.reduce((s, x) => s + x.indices.length / 3 + (x.pedacos ? x.pedacos.length / 9 : 0), 0);
}
