// Camadas do OpenStreetMap na peça (bloco M2): os dados de osm.js viram regiões planas em
// mm (CrossSection do manifold-3d), uma por camada, já no tamanho da peça:
//   - áreas (açudes, lagoas, parques, matas): cada uma pela regra "par ou ímpar" (a ilha
//     do açude fica de fora) e depois todas unidas;
//   - linhas (rios, riachos, ruas, ferrovia, trilhas): a linha engordada até a largura fixa
//     da classe (rio 1,2 mm, riacho 0,8 mm; rua principal 1,6 mm, média 1,2 mm, comum
//     0,8 mm), com as pontas redondas, pelo Clipper2 (licença Boost).
// O que fica fora da peça é cortado aqui; o que é fino demais para o bico sai em cores.js.

import { biblioteca } from '../base/bibliotecas.js';
import { LARGURAS, RIACHOS_ATE, LARGURAS_RUAS, RUAS_AUTO } from './padroes.js';
import { CLASSES_RUAS, NIVEIS_RUAS, BAIXAR_RUAS_ATE } from './osm.js';

const MARGEM = 2; // mm em volta da peça: o resto é cortado logo (menos conta)
const SIMPLIFICAR = 0.05; // mm: tira pontos de linhas quase retas

/** Ponto u, v (0 a 1 na área) → mm na peça. */
const projetor = (W, H) => (u, v) => [(u - 0.5) * W, (0.5 - v) * H];

/** Uma área (lista de anéis em u, v) → polígonos em mm, ou null se fica fora da peça. */
function poligonoEmMm(aneis, para, W, H) {
  const lx = W / 2 + MARGEM, ly = H / 2 + MARGEM;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const polys = [];
  for (const a of aneis) {
    const n = a.length / 2;
    if (n < 3) continue;
    const pol = new Array(n);
    for (let i = 0; i < n; i++) {
      const p = para(a[i * 2], a[i * 2 + 1]);
      pol[i] = p;
      if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0];
      if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1];
    }
    polys.push(pol);
  }
  if (!polys.length || x1 < -lx || x0 > lx || y1 < -ly || y0 > ly) return null;
  return polys;
}

/** Áreas → uma região só (CrossSection), cortada no retângulo da peça; null se vazia. */
export function regiaoDasAreas(wasm, g, areas, W, H) {
  const para = projetor(W, H);
  const pedacos = [];
  for (const aneis of areas || []) {
    const polys = poligonoEmMm(aneis, para, W, H);
    if (!polys) continue;
    const cs = g(new wasm.CrossSection(polys, 'EvenOdd'));
    if (!cs.isEmpty()) pedacos.push(cs);
  }
  if (!pedacos.length) return null;
  const caixa = g(wasm.CrossSection.square([W + 2 * MARGEM, H + 2 * MARGEM], true));
  const tudo = pedacos.length === 1 ? pedacos[0] : g(wasm.CrossSection.union(pedacos));
  const r = g(tudo.intersect(caixa));
  return r.isEmpty() ? null : r;
}

/**
 * Linhas → região (CrossSection) com a largura de cada classe; null se vazia.
 * linhas: [{ c: classe, p: Float32Array u, v }]; larguras: { classe: mm }.
 */
export function regiaoDasLinhas(wasm, g, linhas, W, H, larguras, clipper) {
  if (!linhas || !linhas.length) return null;
  const { rectClipLinesD, simplifyPathsD, inflatePathsD, JoinType, EndType } = clipper || biblioteca('clipper');
  const para = projetor(W, H);
  const ret = { left: -W / 2 - MARGEM, top: -H / 2 - MARGEM, right: W / 2 + MARGEM, bottom: H / 2 + MARGEM };
  const porLargura = new Map();
  for (const l of linhas || []) {
    const w = larguras[l.c];
    if (!w) continue;
    const n = l.p.length / 2;
    if (n < 2) continue;
    const caminho = new Array(n);
    for (let i = 0; i < n; i++) { const [x, y] = para(l.p[i * 2], l.p[i * 2 + 1]); caminho[i] = { x, y }; }
    const cortados = rectClipLinesD(ret, [caminho], 3);
    if (!cortados.length) continue;
    if (!porLargura.has(w)) porLargura.set(w, []);
    porLargura.get(w).push(...cortados);
  }
  const pedacos = [];
  for (const [w, caminhos] of porLargura) {
    const simples = simplifyPathsD(caminhos, SIMPLIFICAR, false).filter((c) => c.length >= 2);
    if (!simples.length) continue;
    const gordos = inflatePathsD(simples, w / 2, JoinType.Round, EndType.Round, 2, 3, 0.02);
    const polys = gordos.filter((c) => c.length >= 3).map((c) => c.map((q) => [q.x, q.y]));
    if (!polys.length) continue;
    const cs = g(new wasm.CrossSection(polys, 'NonZero'));
    if (!cs.isEmpty()) pedacos.push(cs);
  }
  if (!pedacos.length) return null;
  return pedacos.length === 1 ? pedacos[0] : g(wasm.CrossSection.union(pedacos));
}

/** Larguras dos rios na escala da peça (riachos e canais só com a área de perto). */
export function largurasDosRios(escala) {
  return escala <= RIACHOS_ATE ? { ...LARGURAS } : { river: LARGURAS.river };
}

const NOMES_NIVEL = { principais: 'as principais', medias: 'as médias', todas: 'todas as ruas' };

/**
 * Quantas ruas entram: { nivel, auto, aviso }. O automático escolhe pela escala (m de
 * chão por mm de peça): longe, só as principais; perto, todas. Nunca passa do que foi
 * baixado para a área (área grande não baixa as ruas de bairro).
 */
export function nivelDasRuas(receita, escala, osm) {
  const auto = escala > RUAS_AUTO.principais ? 'principais' : escala > RUAS_AUTO.medias ? 'medias' : 'todas';
  let nivel = receita.densidadeRuas === 'auto' ? auto : receita.densidadeRuas;
  const baixado = (osm && osm.ruasAte) || 'principais';
  let aviso = null;
  if (NIVEIS_RUAS.indexOf(nivel) > NIVEIS_RUAS.indexOf(baixado)) {
    if (receita.densidadeRuas !== 'auto') {
      const km = (nivel === 'todas' ? BAIXAR_RUAS_ATE.todas : BAIXAR_RUAS_ATE.medias) / 1000;
      aviso = `Para ${nivel === 'todas' ? 'todas as ruas' : 'as ruas médias'}, escolha uma área de até ${km} km de largura: esta área veio só com ${NOMES_NIVEL[baixado]}.`;
    }
    nivel = baixado;
  }
  return { nivel, auto, aviso };
}

/** Largura (mm) de cada classe de rua até o nível. */
export function largurasDasRuas(nivel) {
  const l = {};
  for (const k of NIVEIS_RUAS.slice(0, NIVEIS_RUAS.indexOf(nivel) + 1)) for (const c of CLASSES_RUAS[k]) l[c] = LARGURAS_RUAS[k];
  return l;
}

/**
 * As regiões das camadas ligadas: { regioes: { ruas, ferrovia, trilhas, rios, agua, verde }
 * (CrossSection ou null cada), avisos, nivelRuas }.
 * medidas: { largura, profundidade, escala } (escala = m de chão por mm de peça).
 */
export function regioesDasCamadas(wasm, g, osm, receita, medidas, clipper) {
  const W = medidas.largura, H = medidas.profundidade;
  const saida = {};
  const c = receita.camadas;
  const avisos = [];
  if (!osm) return { regioes: saida, avisos, nivelRuas: null };
  if (c.agua && c.agua.modo !== 'nao') saida.agua = regiaoDasAreas(wasm, g, osm.agua, W, H);
  if (c.verde && c.verde.modo !== 'nao') saida.verde = regiaoDasAreas(wasm, g, osm.verde, W, H);
  if (c.rios && c.rios.modo !== 'nao') saida.rios = regiaoDasLinhas(wasm, g, osm.rios, W, H, largurasDosRios(medidas.escala), clipper);
  let nivelRuas = null;
  if (c.ruas && c.ruas.modo !== 'nao') {
    const n = nivelDasRuas(receita, medidas.escala, osm);
    nivelRuas = n.nivel;
    if (n.aviso) avisos.push(n.aviso);
    saida.ruas = regiaoDasLinhas(wasm, g, osm.ruas, W, H, largurasDasRuas(n.nivel), clipper);
  }
  if (c.ferrovia && c.ferrovia.modo !== 'nao') saida.ferrovia = regiaoDasLinhas(wasm, g, osm.ferrovia, W, H, { rail: LARGURAS_RUAS.ferrovia }, clipper);
  if (c.trilhas && c.trilhas.modo !== 'nao') saida.trilhas = regiaoDasLinhas(wasm, g, osm.trilhas, W, H, { path: LARGURAS_RUAS.trilhas, track: LARGURAS_RUAS.trilhas }, clipper);
  return { regioes: saida, avisos, nivelRuas };
}
