// Refazer uma forma (ou um grupo delas) com os valores novos das medidas com nome (C8a). Usado
// pela Oficina (medidas, tamanhos, formas guardadas) e pelo Balcão (modelos da casa).
//
//   refazerItem(item, valores)  → { item, mudou, limitadas }; item como em objeto.js, com T
//   usaNomes(item), nomesUsados(item, nomes), semContas(item)
//
// Num grupo, a maior peça (ou o alvo do "Tirar") é a referência: quem estava no meio dela continua
// no meio, e quem estava perto de uma borda fica à mesma distância dessa borda.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { IDENTIDADE_T } from '../pecas.js';
import { aplicarContas, usaNome } from '../nomes.js';
import { gerarForma } from './gerar.js';
import { dobrarEscala, lugarDoItem } from './objeto.js';

export const usaNomes = (x) => (x.itens ? x.itens.some(usaNomes) : !!x.contas && Object.keys(x.contas).length > 0);

/** Os nomes que o item usa, contando os que entram na conta de outro nome. */
export function nomesUsados(item, nomes) {
  const contas = [];
  const olhar = (x) => { if (x.itens) x.itens.forEach(olhar); else contas.push(...Object.values(x.contas || {})); };
  olhar(item);
  const r = new Set();
  for (let volta = 0; volta <= nomes.length; volta++) for (const n of nomes) if (!r.has(n.nome) && contas.some((q) => usaNome(q, n.nome, nomes))) { r.add(n.nome); if (typeof n.valor === 'string') contas.push(n.valor); }
  return nomes.filter((n) => r.has(n.nome));
}

export function semContas(x) {
  const { contas, ...r } = x;
  return r.itens ? { ...r, itens: r.itens.map(semContas) } : r;
}

/** A caixa de um item, no lugar M: { min, max }. De um grupo, a dos sólidos dele. */
export function caixaDoItem(x, M) {
  const c = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  if (x.itens) {
    const solidos = x.itens.filter((y) => y.papel !== 'furo');
    for (const y of solidos.length ? solidos : x.itens) { const b = caixaDoItem(y, lugarDoItem(y, M)); for (let e = 0; e < 3; e++) { c.min[e] = Math.min(c.min[e], b.min[e]); c.max[e] = Math.max(c.max[e], b.max[e]); } }
    return c;
  }
  const { V } = gerarForma(x.forma, x.medidas);
  for (let i = 0; i < V.length; i += 3) {
    for (let e = 0; e < 3; e++) { const v = V[i] * M[e] + V[i + 1] * M[3 + e] + V[i + 2] * M[6 + e] + M[9 + e]; if (v < c.min[e]) c.min[e] = v; if (v > c.max[e]) c.max[e] = v; }
  }
  return c;
}

const mesmoLugar = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-4);

export function refazerItem(x, valores) {
  const T = x.T || IDENTIDADE_T, igual = { item: x, mudou: false, limitadas: [] };
  if (!usaNomes(x)) return igual;
  if (!x.itens) {
    const d = dobrarEscala(x.forma, x.medidas, T);
    if (d.esticada) return igual;
    // a medida que a mesa esticou não segue mais a conta
    const contas = Object.fromEntries(Object.entries(x.contas).filter(([k]) => k.startsWith('caixa.') || Math.abs((d.medidas[k] ?? 0) - (x.medidas[k] ?? 0)) < 1e-3));
    const { medidas, limitadas } = aplicarContas(x.forma, d.medidas, contas, valores);
    if (JSON.stringify(medidas) === JSON.stringify(d.medidas)) return { ...igual, limitadas };
    return { item: { ...x, medidas, contas, T: d.M }, mudou: true, limitadas };
  }
  const feitos = x.itens.map((y) => refazerItem(y, valores)), limitadas = feitos.flatMap((f) => f.limitadas);
  if (!feitos.some((f) => f.mudou)) return { ...igual, limitadas };
  const antes = x.itens.map((y) => caixaDoItem(y, y.T || IDENTIDADE_T)), depois = feitos.map((f, i) => (f.mudou ? caixaDoItem(f.item, f.item.T || IDENTIDADE_T) : antes[i]));
  const volume = (c) => [0, 1, 2].reduce((v, e) => v * (c.max[e] - c.min[e]), 1);
  let ref = x.alvo >= 0 ? x.alvo : -1;
  if (ref < 0) x.itens.forEach((y, i) => { if (y.papel !== 'furo' && y.forma !== 'par-da-tampa' && (ref < 0 || volume(antes[i]) > volume(antes[ref]))) ref = i; });
  if (ref < 0) ref = 0;
  const anda = x.itens.map((_, i) => (i === ref ? [0, 0, 0] : acompanhar(antes[ref], depois[ref], antes[i], depois[i])));
  // o encaixe da tampa é desenhado no lugar da caixa: anda com ela
  x.itens.forEach((y, i) => { if (y.forma === 'par-da-tampa') { const k = x.itens.findIndex((z, q) => q !== i && z.forma === y.medidas.caixa.forma && mesmoLugar(z.T || IDENTIDADE_T, y.T || IDENTIDADE_T)); if (k >= 0) anda[i] = anda[k]; } });
  const itens = feitos.map((f, i) => { const M = [...(f.item.T || IDENTIDADE_T)]; for (let e = 0; e < 3; e++) M[9 + e] += anda[i][e]; return { ...f.item, T: M }; });
  return { item: { ...x, itens }, mudou: true, limitadas };
}

/** Quanto a peça a anda para continuar como estava em relação à referência r (0 = antes, 1 = depois). */
function acompanhar(r0, r1, a0, a1) {
  return [0, 1, 2].map((e) => {
    const meio = (c) => (c.min[e] + c.max[e]) / 2;
    if (Math.abs(meio(a0) - meio(r0)) < 0.05) return meio(a0) - meio(r0) + meio(r1) - meio(a1);
    const [p, q] = [['min', 'min'], ['max', 'max'], ['min', 'max'], ['max', 'min']].reduce((m, x) => (Math.abs(a0[x[0]][e] - r0[x[1]][e]) < Math.abs(a0[m[0]][e] - r0[m[1]][e]) - 1e-6 ? x : m));
    return a0[p][e] - r0[q][e] + r1[q][e] - a1[p][e];
  });
}
