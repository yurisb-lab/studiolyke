// Contas de sólidos na base (manifold-3d): juntar, tirar e cruzar malhas fechadas, sem pintura.
// Serve às formas que não saem de um contorno só (dobradiça, tampa, treliça) e ao Balcão.
//
//   comSolidos(fazer)   fazer({ de, soma, menos, cruza, guardar, Manifold }) → sólido; devolve a malha { V, T }
//                       e solta a memória do WASM no fim (ele não solta sozinho)
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { CDN } from '../config.js';
import { biblioteca, registrarBiblioteca, temBiblioteca } from './bibliotecas.js';

/** Carrega o manifold-3d nesta página (nos workers, quem carrega é o worker). */
export async function carregarManifold() {
  if (temBiblioteca('manifold')) return;
  const wasm = await (await import(CDN.manifold)).default({ locateFile: () => CDN.manifoldWasm });
  wasm.setup();
  registrarBiblioteca('manifold', wasm);
}

/** A malha { V, T } de um sólido do manifold. */
export function malhaDoSolido(m) {
  const g = m.getMesh(), n = g.vertProperties.length / g.numProp, V = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) for (let e = 0; e < 3; e++) V[i * 3 + e] = g.vertProperties[i * g.numProp + e];
  return { V, T: Uint32Array.from(g.triVerts) };
}

export function comSolidos(fazer) {
  if (!temBiblioteca('manifold')) throw new Error('Uma parte do app (manifold) não carregou. Confira a internet e tente de novo.');
  const { Manifold, Mesh } = biblioteca('manifold'), lixo = new Set();
  const guardar = (x) => { lixo.add(x); return x; };
  const de = ({ V, T }) => {
    const mesh = new Mesh({ numProp: 3, vertProperties: Float32Array.from(V), triVerts: Uint32Array.from(T) });
    mesh.merge();
    const m = guardar(new Manifold(mesh));
    if (m.status() !== 'NoError') throw new Error('Não consegui fechar esta forma. Mude um pouco as medidas.');
    return m;
  };
  const soma = (...l) => { const x = l.flat().filter(Boolean); return x.length === 1 ? x[0] : guardar(Manifold.union(x)); };
  const menos = (a, ...l) => { const x = l.flat().filter(Boolean); return x.length ? guardar(a.subtract(soma(x))) : a; };
  const cruza = (...l) => { const x = l.flat().filter(Boolean); return x.length === 1 ? x[0] : guardar(Manifold.intersection(x)); };
  try {
    const m = fazer({ de, soma, menos, cruza, guardar, Manifold });
    if (!m.getMesh) return m; // (quem chamou já tirou o que queria)
    if (m.status() !== 'NoError' || m.isEmpty()) throw new Error('Não consegui montar esta forma com essas medidas. Mude um pouco e tente de novo.');
    return malhaDoSolido(m);
  } finally {
    for (const x of lixo) x.delete();
  }
}
