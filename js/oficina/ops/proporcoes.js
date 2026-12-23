// Proporções e pose do boneco (7.2). Receita: { objeto, nome, resumo, tronco ([x, y, z] dentro
// do corpo), lateral, partes: [{ nome, tipo, lado, origem, normal, ponta, pct (25 a 300),
// jeito ('tudo' | 'comprimento' | 'grossura'), giro: [frente, abrir, torcer] (graus) }] }.
// Os triângulos não mudam (só as posições): a pintura, a cor suave, as partes e a seleção
// ficam iguais. A peça volta a apoiar na altura em que estava.

import { gradeDoObjeto } from '../nucleo/divisao.js';
import { CELULAS_BONECO } from '../nucleo/boneco.js';
import { prepararGrade, celulaPerto } from '../nucleo/esqueleto.js';
import { prepararJuntas, criarMudanca, conferirMudanca } from '../nucleo/proporcoes.js';
import { verticesDosObjetos } from '../../base/pecas.js';
import { FICHAS } from '../fichas.js';

export const proporcoes = {
  ...FICHAS['proporcoes'],

  aplicar(malha, p, { aoProgresso = null } = {}) {
    const diz = (f) => { if (aoProgresso) aoProgresso(f); };
    if (!malha.objetos[p.objeto]) throw new Error('Essa peça não existe mais.');
    if (!(p.partes || []).length) throw new Error('Nenhuma parte para mudar.');
    const marca = verticesDosObjetos(malha, [p.objeto]);
    const G = gradeDoObjeto(malha, p.objeto, { celulas: CELULAS_BONECO });
    if (!G) throw new Error('A peça está vazia.');
    diz(0.3);
    const g = prepararGrade(G), cortes = p.partes.map((x, i) => ({ ...x, id: i + 1, ponta: celulaPerto(g, x.ponta) }));
    const juntas = prepararJuntas(g, celulaPerto(g, p.tronco), cortes, p.lateral);
    const presas = cortes.filter((c) => !juntas.get(c.id).solta).map((c) => c.nome);
    if (presas.length) throw new Error(`${presas.join(', ')}: a parte está colada no corpo e não muda sozinha.`);
    const mudanca = criarMudanca(g, juntas, new Map(cortes.map((c) => [c.id, c])), p.lateral);
    const { avisos } = conferirMudanca(g, juntas, mudanca, new Map(cortes.map((c) => [c.id, c.nome])));
    diz(0.5);
    const P = malha.posicoes, s = [0, 0, 0], n = marca.length;
    let antes = Infinity, depois = Infinity;
    // o chão de verdade vem dos pontos, não da grade
    const novo = P.slice();
    for (let v = 0; v < n; v++) {
      if (!marca[v]) continue;
      const z = P[v * 3 + 2];
      if (z < antes) antes = z;
      mudanca.mover(P[v * 3], P[v * 3 + 1], z, s);
      if (!Number.isFinite(s[0] + s[1] + s[2])) throw new Error('A conta falhou nesta peça.');
      novo[v * 3] = s[0]; novo[v * 3 + 1] = s[1]; novo[v * 3 + 2] = s[2];
      if (s[2] < depois) depois = s[2];
      if (!(v & 131071)) diz(0.5 + (0.45 * v) / n);
    }
    const sobe = antes - depois;
    if (Math.abs(sobe) > 1e-6) for (let v = 0; v < n; v++) if (marca[v]) novo[v * 3 + 2] += sobe;
    P.set(novo);
    return { volta: null, tela: 'refazer', info: { sobe, avisos: avisos.map((a) => a.texto) } };
  },
};
