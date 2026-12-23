// Operação: pôr de pé (etapa 1.7).
//
// A peça é nivelada pelo plano de apoio (o que toca as solas, embaixo do centro
// de massa) e, se precisar, perde uma fatia fina embaixo para ficar firme na mesa.
// A análise (onde fica o plano, quanto cortar e a estabilidade) está em
// js/oficina/nucleo/corte.js (analisarApoio); a receita guarda o resultado dela.
//
// Receita: { objeto, normal (para baixo, unitária), corte (mm), nome,
//            sola (3.3c: o desenho que o corte apagaria, pintado na face lisa):
//              { tipo: 'cores' } (as cores que a sola tinha) ou
//              { tipo: 'relevo', parte: 'fundo' (sulcos) | 'alto' (o que salta), filamento }
//              sem o campo (receita antiga): face lisa na cor da peça }
// Operação pesada: roda no worker; o histórico guarda só a receita.

import { IDENTIDADE } from '../../base/projeto.js';
import { andarSemPosicao } from '../../base/lugar-da-imagem.js';
import { normalizar } from '../nucleo/corte.js';
import { cortarComPlanos, comporMatriz } from './cortar.js';
import { ErroRecorte, rotacaoParaBaixo } from './recortar.js';
import { lerSola, desenhoDaSola, pintarSola } from '../nucleo/sola.js';
import { ESTADO_MAXIMO } from '../../base/io/pintura-bambu.js';
import { FICHAS } from '../fichas.js';


export const porDePe = {
  ...FICHAS['por-de-pe'],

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

/** A receita da sola, conferida (null = sem desenho). */
function solaDaReceita(s) {
  if (!s || typeof s !== 'object') return null;
  if (s.tipo === 'cores') return { tipo: 'cores' };
  const f = Math.round(Number(s.filamento));
  if (s.tipo !== 'relevo' || !(f >= 1 && f <= ESTADO_MAXIMO)) return null;
  return { tipo: 'relevo', parte: s.parte === 'alto' ? 'alto' : 'fundo', filamento: f };
}

export function porDePeMalha(malha, { objeto, normal, corte = 0, sola: pedida = null }) {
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
  let areaSola = 0;
  if (corteMm > 0.005) {
    const nivel = s - corteMm;
    const receita = solaDaReceita(pedida);
    const sola = receita && lerSola(malha, objeto, { normal: nd, nivel }); // antes de cortar
    cortarComPlanos(malha, { planos: [{ origem: [nd[0] * nivel, nd[1] * nivel, nd[2] * nivel], normal: nd }], objetos: [objeto], descartar: '+', posicao: 'no-lugar' });
    if (sola) areaSola = pintarSola(malha, objeto, sola, desenhoDaSola(sola, receita));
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
  else andarSemPosicao(o, comporMatriz(IDENTIDADE, R, t));
  if (malha.arquivo3mf) malha.arquivo3mf.ordemPreservada = false;
  const inclinacao = (Math.acos(Math.min(1, -nd[2])) * 180) / Math.PI;
  return { pecas: [{ nome: o.nome, filamento: o.extrusora, triangulos: o.numTriangulos }], corte: corteMm, inclinacao, areaSola, avisos: pedida && corteMm > 0.005 && !areaSola ? ['Não achei desenho na sola para pintar: a face de baixo ficou lisa, na cor da peça.'] : [] };
}
