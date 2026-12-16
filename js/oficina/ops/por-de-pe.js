// Operação: pôr de pé (etapa 1.7).
//
// A peça é nivelada pelo plano de apoio (o que toca as solas, embaixo do centro
// de massa) e, se precisar, perde uma fatia fina embaixo para ficar firme na mesa.
// A análise (onde fica o plano, quanto cortar e a estabilidade) está em
// js/oficina/nucleo/corte.js (analisarApoio); a receita guarda o resultado dela.
//
// Receita: { objeto, normal (para baixo, unitária), corte (mm), nome }
// Operação pesada: roda no worker; o histórico guarda só a receita.

import { normalizar } from '../nucleo/corte.js';
import { cortarComPlanos, comporMatriz } from './cortar.js';
import { ErroRecorte, rotacaoParaBaixo } from './recortar.js';

const fmt = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

export const porDePe = {
  tipo: 'por-de-pe',
  editavel: true,
  pesada: true,
  limpaSelecao: true,

  rotulo(p) {
    const corte = p.corte > 0.005 ? `, corte de ${fmt(p.corte)} mm embaixo` : '';
    return `Pôr de pé ${p.nome || 'a peça'}${corte}`;
  },

  aplicar(malha, p) {
    const info = porDePeMalha(malha, p);
    return { volta: null, tela: 'refazer', info };
  },
};

/** Vértices das partes normais do objeto. */
function verticesDoObjeto(malha, o) {
  const usado = new Uint8Array(malha.posicoes.length / 3);
  const lista = [];
  for (const parte of o.partes) {
    for (let k = parte.primeiroTriangulo * 3; k < (parte.primeiroTriangulo + parte.numTriangulos) * 3; k++) {
      const v = malha.indices[k];
      if (!usado[v]) { usado[v] = 1; lista.push(v); }
    }
  }
  return lista;
}

export function porDePeMalha(malha, { objeto, normal, corte = 0 }) {
  if (!malha.objetos[objeto]) throw new ErroRecorte('A peça deste passo não existe mais.');
  const nd = normalizar(normal);
  const corteMm = Math.max(0, Number(corte) || 0);
  const reto = nd[2] < -0.999999;
  if (reto && corteMm <= 0.005) throw new ErroRecorte('A peça já está de pé e firme: não precisa nivelar nem cortar.');
  const p0 = malha.posicoes;
  let s = -Infinity;
  for (const v of verticesDoObjeto(malha, malha.objetos[objeto])) {
    const q = p0[v * 3] * nd[0] + p0[v * 3 + 1] * nd[1] + p0[v * 3 + 2] * nd[2];
    if (q > s) s = q;
  }
  if (corteMm > 0.005) {
    const nivel = s - corteMm;
    cortarComPlanos(malha, { planos: [{ origem: [nd[0] * nivel, nd[1] * nivel, nd[2] * nivel], normal: nd }], objetos: [objeto], descartar: '+', posicao: 'no-lugar' });
  }
  const o = malha.objetos[objeto];
  const verts = verticesDoObjeto(malha, o);
  const p = malha.posicoes;
  const caixa = () => {
    const c = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const v of verts) for (let e = 0; e < 3; e++) { const x = p[v * 3 + e]; if (x < c[e]) c[e] = x; if (x > c[e + 3]) c[e + 3] = x; }
    return c;
  };
  const antes = caixa();
  let R = null;
  if (!reto) {
    R = rotacaoParaBaixo(nd);
    for (const v of verts) {
      const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2];
      p[v * 3] = R[0][0] * x + R[0][1] * y + R[0][2] * z;
      p[v * 3 + 1] = R[1][0] * x + R[1][1] * y + R[1][2] * z;
      p[v * 3 + 2] = R[2][0] * x + R[2][1] * y + R[2][2] * z;
    }
  }
  // mesmo lugar na placa (o centro x, y de antes), apoiada na mesa (z = 0)
  const depois = caixa();
  const t = [(antes[0] + antes[3]) / 2 - (depois[0] + depois[3]) / 2, (antes[1] + antes[4]) / 2 - (depois[1] + depois[4]) / 2, -depois[2]];
  for (const v of verts) { p[v * 3] += t[0]; p[v * 3 + 1] += t[1]; p[v * 3 + 2] += t[2]; }
  if (o.matriz) o.matriz = comporMatriz(o.matriz, R, t);
  if (malha.arquivo3mf) malha.arquivo3mf.ordemPreservada = false;
  const inclinacao = (Math.acos(Math.min(1, -nd[2])) * 180) / Math.PI;
  return { pecas: [{ nome: o.nome, filamento: o.extrusora, triangulos: o.numTriangulos }], corte: corteMm, inclinacao, avisos: [] };
}
