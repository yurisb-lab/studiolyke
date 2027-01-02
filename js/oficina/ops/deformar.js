// Torcer, afinar e dobrar uma peça inteira (aba Criar, C9c). Vale também para peça de arquivo.
//
// Receita: forma-deformar { objeto, nome, torcer, afinar, dobrar, lado } (js/base/deformar.js)
//
// A parede reta ganha pontos novos para virar curva. Na peça que já é detalhada, só os pontos
// andam. Na pintada os triângulos não podem mudar (a pintura está neles): ou ela é detalhada, ou avisa.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { acertarDeformacao, prepararDeformacao } from '../../base/deformar.js';
import { dividirEmPlanos } from '../../base/malha-planos.js';
import { juntarMalhas } from '../../base/mesa/adicionar.js';
import { atualizarPlacasPeloCentro, verticesDosObjetos } from '../../base/pecas.js';
import { caixaDoObjeto, levarParaPlaca } from '../../base/placas.js';
import { trocarPeca } from './formas.js';
import { FICHAS } from '../fichas.js';

const MAX_TRIANGULOS = 300000; // o que uma peça deformada pode ter a mais no PC de 4 GB
const MESA = 256, BALANCO = 50; // mm e graus

export const formaDeformar = {
  ...FICHAS['forma-deformar'],
  aplicar(malha, p, { aoProgresso = null } = {}) {
    return { volta: null, tela: 'refazer', info: deformarPeca(malha, p, aoProgresso || (() => {})) };
  },
};

const cortes = (a, b, passo) => { const n = Math.min(400, Math.ceil((b - a) / passo)); return Array.from({ length: Math.max(0, n - 1) }, (_, i) => a + ((b - a) * (i + 1)) / n); };

export function deformarPeca(malha, p, anda = () => {}) {
  const pedido = malha.objetos[p.objeto];
  if (!pedido) throw new Error('Essa peça não existe mais.');
  levarParaPlaca(malha);
  const o = malha.objetos[p.objeto], c = caixaDoObjeto(malha, p.objeto), d = prepararDeformacao(c, acertarDeformacao(p)), avisos = [];
  const s = [0, 0, 0], a = o.primeiroTriangulo, fim = a + o.numTriangulos, pinta = malha.pinturaCor, outros = malha.pinturaOutros;
  const presa = [pinta, outros].some((x) => x && x.inicio[fim] > x.inicio[a]) || (!!malha.corSuave && temCorSuave(malha, a, fim));
  anda(0.1);
  // peça detalhada (de arquivo) já tem os pontos que a curva pede: só eles andam, sem triângulo novo
  const pronta = detalhada(malha, a, fim, d.passo);
  if (presa || pronta) {
    if (!pronta && malha.texturas) throw new Error('Esta peça já tem textura e tem paredes lisas, que precisam ganhar pontos para virar curva. Tire a textura, deforme e ponha de novo.');
    if (!pronta) throw new Error('Esta peça já está pintada e tem paredes lisas, que precisam ganhar pontos para virar curva. Deforme antes de pintar.');
    const marca = verticesDosObjetos(malha, [p.objeto]), P = malha.posicoes;
    for (let v = 0; v < marca.length; v++) if (marca[v]) { d.mover(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], s); P.set(s, v * 3); }
    delete o.construcao;
    atualizarPlacasPeloCentro(malha, [p.objeto]);
  } else {
    // os pontos da peça, sem repetir; os planos passam por todas as partes de uma vez
    const { V, T, quais } = soDaPeca(malha, a, fim);
    let feita, folga = 1;
    for (;;) {
      feita = { V, T, de: quais };
      const teto = Math.max(MAX_TRIANGULOS, T.length);
      for (const e of [2, 0, 1]) {
        const l = cortes(c.min[e], c.max[e], d.passo[e] * folga);
        if (!l.length || feita.T.length / 3 > teto) continue;
        const r = dividirEmPlanos(feita.V, feita.T, e, l), antes = feita.de;
        feita = { V: r.V, T: r.T, de: r.de.map((t) => antes[t]) };
      }
      if (feita.T.length / 3 <= teto || folga > 8) break;
      folga *= 1.5;
    }
    anda(0.6);
    for (let v = 0; v < feita.V.length; v += 3) { d.mover(feita.V[v], feita.V[v + 1], feita.V[v + 2], s); feita.V.set(s, v); }
    const nova = pecaNova(o, feita);
    trocarPeca(malha, p.objeto, () => { const n = malha.objetos.length; juntarMalhas(malha, nova); return n; }, avisos);
    if (malha.arquivo3mf) malha.arquivo3mf.ordemPreservada = false;
    atualizarPlacasPeloCentro(malha, [p.objeto]);
  }
  const f = caixaDoObjeto(malha, p.objeto), t = f.max.map((v, e) => v - f.min[e]);
  if (t.some((v) => v > MESA)) avisos.push(`A peça ficou com ${t.map((v) => Math.round(v)).join(' × ')} mm: não cabe na A1 (256 mm).`);
  if (d.angulo > BALANCO) avisos.push(`Há parede com até ${Math.round(d.angulo)}° para fora: pode precisar de suporte.`);
  return { objeto: p.objeto, avisos, painel: { avisos } };
}

const temCorSuave = (malha, a, fim) => { const c = malha.corSuave; for (let i = a * 9 + 3; i < fim * 9; i++) if (c[i] !== c[a * 9 + (i % 3)]) return true; return false; };

/** Os triângulos já são pequenos para virar curva sem pontos novos? */
function detalhada(malha, a, fim, passo) {
  const P = malha.posicoes, I = malha.indices;
  let grandes = 0;
  for (let t = a; t < fim; t++) {
    for (let e = 0; e < 3; e++) {
      const l = [0, 1, 2].map((k) => P[I[t * 3 + k] * 3 + e]);
      if (Math.max(...l) - Math.min(...l) > Math.max(1, passo[e] * 2.5)) { grandes++; break; }
    }
  }
  return grandes <= (fim - a) * 0.005;
}

/** Os pontos (sem repetir) e os triângulos da peça; quais: de onde veio cada um. Os sem área saem. */
function soDaPeca(malha, a, fim) {
  const P = malha.posicoes, I = malha.indices, ids = new Map(), V = [], T = [], quais = [];
  const ponto = (i) => {
    const v = I[i] * 3, chave = `${P[v]},${P[v + 1]},${P[v + 2]}`;
    let k = ids.get(chave);
    if (k === undefined) { k = V.length / 3; ids.set(chave, k); V.push(P[v], P[v + 1], P[v + 2]); }
    return k;
  };
  for (let t = a; t < fim; t++) {
    const x = ponto(t * 3), y = ponto(t * 3 + 1), z = ponto(t * 3 + 2);
    if (x !== y && y !== z && z !== x) { T.push(x, y, z); quais.push(t - a); }
  }
  return { V: Float64Array.from(V), T: Uint32Array.from(T), quais: Uint32Array.from(quais) };
}

/** A peça nova com as mesmas partes (os triângulos saem na ordem dos de antes). */
function pecaNova(o, { V, T, de }) {
  const conta = new Map(o.partes.map((x) => [x, 0]));
  let i = 0;
  const partes = [...o.partes].sort((x, y) => x.primeiroTriangulo - y.primeiroTriangulo);
  for (const t of de) {
    while (t + o.primeiroTriangulo >= partes[i].primeiroTriangulo + partes[i].numTriangulos) i++;
    conta.set(partes[i], conta.get(partes[i]) + 1);
  }
  let n = 0;
  const feitas = new Map(partes.map((x) => { const y = { ...x, primeiroTriangulo: n, numTriangulos: conta.get(x), primeiroVertice: 0, numVertices: 0 }; n += y.numTriangulos; return [x, y]; }));
  const { construcao, uid, ...resto } = o;
  return { posicoes: V, indices: T, objetos: [{ ...resto, matriz: [...o.matriz], primeiroTriangulo: 0, numTriangulos: T.length / 3, partes: o.partes.map((x) => feitas.get(x)) }], filamentos: [], pinturaCor: null, pinturaOutros: null, corSuave: null };
}
