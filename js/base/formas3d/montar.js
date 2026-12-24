// Uma forma guardada vira peças prontas sem passar pela mesa da Oficina: é assim que o Balcão faz
// os modelos da casa (C8d). As regras das cores são as mesmas de "Somar e furar"
// (js/oficina/ops/formas-juntar.js): onde duas cores ocupam o mesmo lugar, fica a da forma mais
// nova, e os furos saem de todas.
//
//   montarItens(itens, trocarCor)  → [{ nome, partes: [{ filamento, V, T }] }], uma peça por item, no lugar dela
//   precisaDeSolidos(itens)        → precisa do manifold-3d? (js/base/solidos.js: carregarManifold)
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { comSolidos, malhaDoSolido } from '../solidos.js';
import { compor, determinante, IDENTIDADE_T } from '../pecas.js';
import { gerarForma, usaManifold } from './gerar.js';
import { semMigalhas } from './livres.js';

const NADA = 1e-3; // mm³: menos que isso é resto de conta
const ERRO_VAZIO = 'Com essas medidas não sobra nada da peça.';

export const precisaDeSolidos = (itens) => itens.some((x) => !!x.itens || usaManifold(x.forma, x.medidas));

/** A malha da forma no lugar M. */
function malhaNoLugar(x, M) {
  const g = gerarForma(x.forma, x.medidas), V = new Float64Array(g.V.length), T = Uint32Array.from(g.T);
  for (let i = 0; i < V.length; i += 3) for (let e = 0; e < 3; e++) V[i + e] = g.V[i] * M[e] + g.V[i + 1] * M[3 + e] + g.V[i + 2] * M[6 + e] + M[9 + e];
  if (determinante(M) < 0) for (let i = 0; i < T.length; i += 3) { const b = T[i + 1]; T[i + 1] = T[i + 2]; T[i + 2] = b; }
  return { V, T };
}

export function montarItens(itens, trocarCor = (f) => f) {
  return itens.filter((x) => x.papel !== 'furo').map((x) => {
    const M = x.T || IDENTIDADE_T;
    if (!x.itens) return { nome: x.nome, partes: [{ filamento: trocarCor(x.filamento || 1), ...malhaNoLugar(x, M) }] };
    let partes;
    comSolidos((s) => {
      const cores = new Map();
      for (const c of doGrupo(x, M, (f) => f, s)) { const f = trocarCor(c.filamento); cores.set(f, [...(cores.get(f) || []), c.m]); }
      partes = [...cores].map(([filamento, ms]) => ({ filamento, ...malhaDoSolido(s.soma(ms)) }));
      return {};
    });
    return { nome: x.nome, partes };
  });
}

/** As cores de um item: [{ filamento, m }]. cor: a troca de cor que vem dos grupos de fora. */
function doItem(x, M, cor, s) {
  if (x.itens) return doGrupo(x, M, cor, s);
  return [{ filamento: cor(x.filamento || 1), m: s.de(malhaNoLugar(x, M)) }];
}

function doGrupo(x, M, corDeFora, s) {
  const trocas = (x.trocas || x.cores || []).map(corDeFora), cor = (f) => { const i = (x.cores || []).indexOf(f); return i >= 0 && trocas[i] ? trocas[i] : f; };
  const filhos = x.itens.map((y, i) => ({ i, papel: y.papel, cores: doItem(y, compor(y.T || IDENTIDADE_T, M), cor, s) }));
  const solidos = x.grupo === 'tirar' ? [filhos[x.alvo]] : filhos.filter((f) => f.papel !== 'furo');
  const furos = filhos.filter((f) => !solidos.includes(f)).flatMap((f) => f.cores.map((c) => c.m));
  let feitas;
  if (x.grupo === 'cruzar') {
    feitas = [{ filamento: solidos[0].cores[0].filamento, m: s.menos(s.cruza(solidos.map((f) => s.soma(f.cores.map((c) => c.m)))), furos) }];
  } else {
    // uma cor cada, na ordem da forma mais nova que a usa: as de trás são recortadas pelas da frente
    const grupos = [];
    for (const f of solidos) for (const c of f.cores) {
      const i = grupos.findIndex((g) => g.filamento === c.filamento), g = i < 0 ? { filamento: c.filamento, pedacos: [] } : grupos.splice(i, 1)[0];
      g.pedacos.push({ de: f.i, m: c.m });
      grupos.push(g);
    }
    feitas = grupos.map((g, k) => {
      const novos = grupos.slice(k + 1).flatMap((h) => h.pedacos);
      return { filamento: g.filamento, m: s.soma(g.pedacos.map((p) => s.menos(p.m, novos.filter((n) => n.de !== p.de).map((n) => n.m), furos))) };
    });
  }
  feitas = feitas.filter((c) => !c.m.isEmpty() && c.m.volume() > NADA);
  if (!feitas.length) throw new Error(ERRO_VAZIO);
  return x.limpar ? feitas.map((c) => ({ ...c, m: semMigalhas(c.m, s.guardar) })) : feitas;
}
