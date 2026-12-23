// Como gastar menos purga (3.4b): simula as opções numa placa e diz quanto cada uma poupa.
// Cada opção leva a uma ferramenta que já existe. Só lê a malha.

import { ajustesDaPurga, configDoArquivo, coresPorCamada, contarPurga, juntarCamadas, coresDaMascara } from './purga.js';
import { placaDeCadaObjeto, caixaDoObjeto, AFASTAMENTO, MARGEM_MESA } from '../../base/placas.js';
import { corDoFilamento } from '../../base/projeto.js';
import { IMPRESSORA } from '../../config.js';
import { acharDetalhes } from './detalhes.js';
import { acharFaces, RELEVO } from './marchetaria.js';
import { acharFaixas } from './faixas.js';
import { bordasMacicas, marcarMacicas, escolherCortes } from './macicas.js';
import { DETALHE } from '../padroes.js';

const PARECIDAS = 0.16; // diferença de cor (OKLab) até onde "parecidas"
const POUPA_MIN = 1; // g: menos que isso não vale a pena
const POUPA_PARTE = 0.03; // e menos que 3 % também não
const MAIORES = 3; // peças que mais gastam: só elas são giradas na conta
const APOIO_MIN = 60; // mm² na mesa
const COPIAS_MAX = 6;

/** Os giros de 90° e 180°: d = o lado que passa a ficar para cima. */
export const GIROS = Object.freeze([
  { eixo: 'x', graus: 90, d: [0, 1, 0], nome: 'deitar com a frente para baixo' },
  { eixo: 'x', graus: -90, d: [0, -1, 0], nome: 'deitar de costas' },
  { eixo: 'x', graus: 180, d: [0, 0, -1], nome: 'virar de cabeça para baixo' },
  { eixo: 'y', graus: 90, d: [-1, 0, 0], nome: 'deitar de lado' },
  { eixo: 'y', graus: -90, d: [1, 0, 0], nome: 'deitar do outro lado' },
].map(Object.freeze));

function oklab(hex) {
  const v = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const l = Math.cbrt(0.4122214708 * v[0] + 0.5363325363 * v[1] + 0.0514459929 * v[2]), m = Math.cbrt(0.2119034982 * v[0] + 0.6806995451 * v[1] + 0.1073969566 * v[2]), s = Math.cbrt(0.0883024619 * v[0] + 0.2817188376 * v[1] + 0.6299787005 * v[2]);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export const diferencaDeCor = (a, b) => { const x = oklab(a), y = oklab(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };

/** Quanto a peça apoia na mesa e quanto fica pendurado (mm²), com d para cima. */
export function apoioDaPeca(malha, io, d) {
  const o = malha.objetos[io], P = malha.posicoes, I = malha.indices;
  const alt = (v) => P[v] * d[0] + P[v + 1] * d[1] + P[v + 2] * d[2];
  const t0 = o.primeiroTriangulo, t1 = t0 + o.numTriangulos;
  let lo = Infinity, apoio = 0, pendurado = 0;
  for (let k = t0 * 3; k < t1 * 3; k++) { const z = alt(I[k] * 3); if (z < lo) lo = z; }
  for (let t = t0; t < t1; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz), n = nx * d[0] + ny * d[1] + nz * d[2];
    if (!(n < -0.72 * l)) continue; // só o que olha para baixo, mais deitado que ~45°
    if (Math.max(alt(a), alt(b), alt(c)) < lo + 0.3) apoio -= n / 2; else pendurado -= n / 2;
  }
  return { apoio, pendurado };
}

/** Com os detalhes virando peças: a cor deles passa a ser a de baixo (o de dentro primeiro). */
function semOsDetalhes(detalhes) {
  const l = [...detalhes].sort((a, b) => a.area - b.area), F = 0.3;
  return (f, x, y, z) => {
    for (const d of l) {
      const c = d.caixa;
      if (f === d.cor && x >= c[0] - F && y >= c[1] - F && z >= c[2] - F && x <= c[3] + F && y <= c[4] + F && z <= c[5] + F) f = d.embaixo;
    }
    return f;
  };
}

/** Com a marchetaria: na face, tudo fica na cor da base (as peças vão para outras placas). */
function semAFace({ normal: n, altura: h, caixa: c, base }) {
  const F = 0.3;
  return (f, x, y, z) => (Math.abs(x * n[0] + y * n[1] + z * n[2] - h) <= RELEVO + F && x >= c[0] - F && y >= c[1] - F && z >= c[2] - F && x <= c[3] + F && y <= c[4] + F && z <= c[5] + F ? base : f);
}

/** Quantas cópias da placa inteira cabem na mesa. */
function copiasQueCabem(malha, objetos) {
  const lado = (e) => { let lo = Infinity, hi = -Infinity; for (const io of objetos) { const c = caixaDoObjeto(malha, io); lo = Math.min(lo, c.min[e]); hi = Math.max(hi, c.max[e]); } return hi - lo; };
  const x = lado(0), y = lado(1), X = IMPRESSORA.mesaX - 2 * MARGEM_MESA, Y = IMPRESSORA.mesaY - 2 * MARGEM_MESA;
  const n = (a, b) => Math.floor((X + AFASTAMENTO) / (a + AFASTAMENTO)) * Math.floor((Y + AFASTAMENTO) / (b + AFASTAMENTO));
  return Math.min(COPIAS_MAX, Math.max(n(x, y), n(y, x)));
}

/**
 * As opções para a placa (índice; −1 = sem placa): { placa, gramas, trocas, opcoes, notas }.
 * opcoes, da maior para a menor economia: { tipo, economia (g), agora (g), …dados }:
 *   girar    { objeto, nome, eixo, graus, jeito }
 *   juntar   { de, para }
 *   detalhes { quantos }                peças soltas das cores pequenas
 *   marchetaria { objeto, nome, cores }    as cores de uma face plana viram peças, em outras placas
 *   faixas   { objeto, nome, quantas }  faixas maciças retas
 *   placas   { grupos }                 uma placa para cada cor
 *   copias   { vezes, porPeca (g) }     a mesma purga dividida
 * notas: [{ tipo: 'suporte', nome, jeito, economia }] (pouparia, mas pediria suporte).
 */
export function comoGastarMenos(malha, placa, { cfg = null, aoProgresso = null } = {}) {
  const aj = ajustesDaPurga(configDoArquivo(malha) || cfg), placaDe = placaDeCadaObjeto(malha);
  const objetos = malha.objetos.map((_, io) => io).filter((io) => placaDe[io] === placa && malha.objetos[io].imprimivel !== false);
  const diz = (f) => { if (aoProgresso) aoProgresso(f); };
  const cam = objetos.map((io) => coresPorCamada(malha, io, aj)), usaDe = cam.map((c) => c.usa);
  const gasto = (l) => contarPurga(juntarCamadas(l), aj), base = gasto(usaDe), g0 = base.gramas;
  const opcoes = [], notas = [], serve = (g) => g0 - g >= Math.max(POUPA_MIN, POUPA_PARTE * g0);
  const por = (tipo, g, dados) => { if (serve(g)) opcoes.push({ tipo, economia: g0 - g, agora: g, ...dados }); };
  const r = { placa, gramas: g0, trocas: base.trocas, opcoes, notas };
  if (!base.trocas) return r;
  const trocando = (i, usa) => usaDe.map((x, k) => (k === i ? usa : x));
  diz(0.1);
  // girar: só as que mais gastam, e só para um lado que apoia e não pede suporte
  const caras = objetos.map((io, i) => ({ io, i, g: contarPurga(usaDe[i], aj).gramas })).filter((x) => x.g > 0).sort((a, b) => b.g - a.g).slice(0, MAIORES);
  caras.forEach(({ io, i }, n) => {
    const nome = malha.objetos[io].nome, antes = apoioDaPeca(malha, io, [0, 0, 1]);
    const jeitos = GIROS.map((x, k) => { const g = gasto(trocando(i, coresPorCamada(malha, io, aj, x.d).usa)).gramas; diz(0.1 + (0.4 * (n + (k + 1) / GIROS.length)) / caras.length); return { ...x, g }; }).filter((x) => serve(x.g)).sort((a, b) => a.g - b.g);
    for (const x of jeitos) {
      const ap = apoioDaPeca(malha, io, x.d), firme = ap.apoio >= Math.max(APOIO_MIN, 0.3 * antes.apoio) && ap.pendurado <= 1.2 * antes.pendurado + 50;
      if (firme) { por('girar', x.g, { objeto: io, nome, eixo: x.eixo, graus: x.graus, jeito: x.nome }); break; }
      if (!notas.some((y) => y.nome === nome)) notas.push({ tipo: 'suporte', nome, jeito: x.nome, economia: g0 - x.g });
    }
  });
  // juntar duas cores parecidas: fica a que aparece em mais camadas
  const todas = juntarCamadas(usaDe), cores = coresDaMascara(todas.reduce((s, m) => s | m, 0)), camadasDe = (c) => todas.reduce((s, m) => s + ((m >> c) & 1), 0);
  let par = null;
  for (let a = 0; a < cores.length; a++) for (let b = a + 1; b < cores.length; b++) {
    if (diferencaDeCor(corDoFilamento(malha, cores[a]), corDoFilamento(malha, cores[b])) > PARECIDAS) continue;
    const [de, para] = camadasDe(cores[a]) <= camadasDe(cores[b]) ? [cores[a], cores[b]] : [cores[b], cores[a]];
    const g = contarPurga(todas, aj, { sem: de, por: para }).gramas;
    if (!par || g < par.g) par = { g, de, para };
  }
  if (par) por('juntar', par.g, { de: par.de, para: par.para });
  diz(0.55);
  if (malha.pinturaCor) {
    // destacar os detalhes pintados: eles viram peças deitadas na mesma placa
    const detalhes = acharDetalhes(malha).detalhes.filter((d) => !d.motivo && objetos.includes(d.objeto) && Math.max(...d.tamanho) <= 30);
    diz(0.7);
    if (detalhes.length) {
      const l = objetos.map((io, i) => { const meus = detalhes.filter((d) => d.objeto === io); return meus.length ? coresPorCamada(malha, io, aj, [0, 0, 1], semOsDetalhes(meus)).usa : usaDe[i]; });
      const soltas = new Uint32Array(Math.round(DETALHE.profundidade / aj.camada)).fill(detalhes.reduce((s, d) => s | (1 << d.cor), 0));
      por('detalhes', gasto([...l, soltas]).gramas, { quantos: detalhes.length });
    }
    diz(0.75);
    // marchetaria: a maior face plana de cada peça
    const vistos = new Set();
    for (const f of acharFaces(malha).faces) {
      const i = objetos.indexOf(f.objeto);
      if (f.motivo || i < 0 || vistos.has(f.objeto)) continue;
      vistos.add(f.objeto);
      por('marchetaria', gasto(trocando(i, coresPorCamada(malha, f.objeto, aj, [0, 0, 1], semAFace(f)).usa)).gramas, { objeto: f.objeto, nome: malha.objetos[f.objeto].nome, cores: f.cores.length });
    }
    diz(0.8);
    // faixas maciças retas: a camada que só tem cores das listras fica de uma cor só
    for (const { io, i } of caras) {
      const an = acharFaixas(malha, io);
      const { cortes } = escolherCortes(bordasMacicas(an, { marcadas: marcarMacicas(an, new Set()) }));
      if (!cortes.length) continue;
      const listras = cortes.reduce((s, c) => s | (1 << c.cores[0]) | (1 << c.cores[1]), 0);
      const usa = usaDe[i].map((m, k) => (m & (m - 1) && !(m & ~listras) ? 1 << cam[i].maior[k] : m));
      por('faixas', gasto(trocando(i, usa)).gramas, { objeto: io, nome: malha.objetos[io].nome, quantas: cortes.length + 1 });
    }
  }
  diz(0.95);
  // uma placa para cada cor: só faz sentido com peças de uma cor só na mistura
  if (placa >= 0 && objetos.length > 1) {
    const grupos = new Map();
    objetos.forEach((io, i) => { const m = usaDe[i].reduce((s, x) => s | x, 0); if (!grupos.has(m)) grupos.set(m, []); grupos.get(m).push(i); });
    if (grupos.size > 1) {
      const l = [...grupos.values()].sort((a, b) => b.length - a.length);
      por('placas', l.reduce((s, g) => s + gasto(g.map((i) => usaDe[i])).gramas, 0), { grupos: l.map((g) => g.map((i) => objetos[i])) });
    }
  }
  const vezes = objetos.length ? copiasQueCabem(malha, objetos) : 1;
  if (vezes > 1) opcoes.push({ tipo: 'copias', economia: 0, agora: g0, vezes, porPeca: g0 / vezes });
  opcoes.sort((a, b) => b.economia - a.economia);
  diz(1);
  return r;
}
