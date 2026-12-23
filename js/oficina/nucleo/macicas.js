// Faixas maciças (bloco 2.11): roupa listrada em que cada faixa é de uma cor só, por dentro
// e por fora. A peça continua inteira: por dentro ela vira partes empilhadas, cada uma no
// filamento da faixa. A divisão acompanha a marca da peça (marcas.js) ou, se o Yuri escolher
// "Retas", é um plano deitado (Z constante).
//
// Aqui fica a escolha, usada na tela (a lista das faixas) e na operação
// (ops/faixas-macicas.js):
//   - nas retas, a altura de cada troca de cor é a da FRENTE da peça (o lado de −Y, o da
//     vista "Frente"): as costas seguem a frente;
//   - a mesma borda vista em duas alturas (uma na frente, outra nas costas) conta uma vez:
//     as cores têm de se alternar de baixo para cima, e vale a sequência com mais borda na
//     frente.

const PASSO = 0.25; // mm: altura de cada fatia do perfil
export const MACICA_MIN = 1; // mm: faixa mais baixa que isso não vira camada própria
const MESMA_BORDA = 8; // mm: até aqui, a borda repetida é a mesma, vista nas costas
const VOLTA = 0.6; // parte da volta que a borda cobre para vir marcada
const FAIXA_MIN = 1.5, FAIXA_MAX = 8; // mm em volta do plano onde a ondinha da cor é limpa

/**
 * Área de cada cor por altura. corDe(t) = filamento do triângulo (0 = não conta).
 * Devolve { z0, z1, passo, cy (meio da peça em Y), cores: { [filamento]: number[] } }.
 */
export function perfilDeCores(malha, o, corDe) {
  const P = malha.posicoes, I = malha.indices;
  const t0 = o.primeiroTriangulo, t1 = t0 + o.numTriangulos;
  let z0 = Infinity, z1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let k = t0 * 3; k < t1 * 3; k++) {
    const v = I[k] * 3;
    if (P[v + 2] < z0) z0 = P[v + 2];
    if (P[v + 2] > z1) z1 = P[v + 2];
    if (P[v + 1] < y0) y0 = P[v + 1];
    if (P[v + 1] > y1) y1 = P[v + 1];
  }
  const n = Math.max(1, Math.ceil((z1 - z0) / PASSO));
  const cores = {};
  for (let t = t0; t < t1; t++) {
    const c = corDe(t);
    if (!c) continue;
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, d = I[t * 3 + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2];
    const area = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    // triângulo alto espalha a área nas alturas que ele atravessa
    const lo = Math.min(P[a + 2], P[b + 2], P[d + 2]), hi = Math.max(P[a + 2], P[b + 2], P[d + 2]);
    const i0 = Math.min(n - 1, Math.max(0, Math.floor((lo - z0) / PASSO))), i1 = Math.min(n - 1, Math.max(i0, Math.floor((hi - z0 - 1e-9) / PASSO)));
    const l = cores[c] || (cores[c] = new Array(n).fill(0));
    for (let i = i0; i <= i1; i++) l[i] += area / (i1 - i0 + 1);
  }
  return { z0, z1, passo: PASSO, cy: (y0 + y1) / 2, cores };
}

/**
 * A altura de uma borda deitada na frente da peça (mediana pesada dos lados com y < cy);
 * se ela quase não aparece na frente, a altura dela inteira.
 */
export function alturaNaFrente(lados, MX, W, cy, altura) {
  let total = 0, naFrente = 0;
  const l = [];
  for (const i of lados) { total += W[i]; if (MX[i * 3 + 1] < cy) { naFrente += W[i]; l.push(i); } }
  let z = altura;
  if (naFrente >= 0.25 * total) {
    l.sort((a, b) => MX[a * 3 + 2] - MX[b * 3 + 2]);
    let s = 0;
    for (const i of l) { s += W[i]; if (s >= naFrente / 2) { z = MX[i * 3 + 2]; break; } }
  }
  // até onde a cor ondula em volta dessa altura, na frente
  const longe = (naFrente >= 0.25 * total ? l : lados).map((i) => Math.abs(MX[i * 3 + 2] - z)).sort((a, b) => a - b);
  const p95 = longe.length ? longe[Math.floor(0.95 * (longe.length - 1))] : 0;
  return { z: Math.round(z * 100) / 100, frente: total ? naFrente / total : 0, faixa: Math.min(FAIXA_MAX, Math.max(FAIXA_MIN, Math.round((p95 + 0.5) * 10) / 10)) };
}

/**
 * As trocas de cor que valem. bordas: [{ id, z, cores: [embaixo, em cima], peso, faixa }].
 * Devolve { cortes (de baixo para cima), fora: [{ id, motivo: 'repetida' | 'fina' | 'solta' }] }.
 */
export function escolherCortes(bordas) {
  const l = bordas.filter((b) => Number.isFinite(b.z)).sort((a, b) => a.z - b.z || a.id - b.id);
  // a sequência de maior peso em que a cor de cima de uma borda é a de baixo da próxima
  const melhor = l.map((b) => b.peso), antes = l.map(() => -1);
  let fim = -1;
  for (let j = 0; j < l.length; j++) {
    for (let i = 0; i < j; i++) {
      if (l[i].cores[1] !== l[j].cores[0] || l[j].z - l[i].z < MACICA_MIN) continue;
      if (melhor[i] + l[j].peso > melhor[j] + 1e-9) { melhor[j] = melhor[i] + l[j].peso; antes[j] = i; }
    }
    if (fim < 0 || melhor[j] > melhor[fim] + 1e-9) fim = j;
  }
  const dentro = new Set();
  for (let j = fim; j >= 0; j = antes[j]) dentro.add(j);
  const cortes = l.filter((_, j) => dentro.has(j));
  const fora = l.filter((_, j) => !dentro.has(j)).map((b) => {
    const igual = cortes.some((c) => c.cores[0] === b.cores[0] && c.cores[1] === b.cores[1] && Math.abs(c.z - b.z) <= MESMA_BORDA);
    return { id: b.id, motivo: igual ? 'repetida' : cortes.some((c) => Math.abs(c.z - b.z) < MACICA_MIN) ? 'fina' : 'solta' };
  });
  return { cortes, fora };
}

/**
 * As faixas da peça, de baixo para cima: [{ z0, z1, filamento }]. A cor do meio vem das
 * bordas; na primeira e na última vale a cor que mais aparece ali (num boneco inteiro, a
 * faixa de cima é a cabeça).
 */
export function faixasDosCortes(perfil, cortes) {
  if (!cortes.length) return [];
  const dominante = (za, zb, padrao) => {
    let m = padrao, area = -1;
    for (const [c, l] of Object.entries(perfil.cores)) {
      let s = 0;
      for (let i = 0; i < l.length; i++) { const z = perfil.z0 + (i + 0.5) * perfil.passo; if (z > za && z < zb) s += l[i]; }
      if (s > area + 1e-9 || (s > area - 1e-9 && Number(c) === padrao)) { area = s; m = Number(c); }
    }
    return m;
  };
  const r = [];
  for (let k = 0; k <= cortes.length; k++) {
    const z0 = k ? cortes[k - 1].z : perfil.z0, z1 = k < cortes.length ? cortes[k].z : perfil.z1;
    const filamento = k === 0 ? dominante(z0, z1, cortes[0].cores[0]) : k === cortes.length ? dominante(z0, z1, cortes[k - 1].cores[1]) : cortes[k].cores[0];
    r.push({ z0, z1, filamento });
  }
  return r;
}

/**
 * As bordas marcadas para as faixas maciças: as que já estavam e as deitadas que dão a volta
 * na peça (a marca curva não é um plano, e por isso não vinha marcada para o corte). A mesma
 * troca de cor não entra duas vezes.
 */
export function marcarMacicas(analise, marcadas) {
  const r = new Set(marcadas);
  const l = analise.bordas.filter((b) => b.deitada && b.deitada.volta >= VOLTA).sort((a, b) => b.comprimento - a.comprimento);
  for (const b of l) {
    const igual = analise.bordas.some((c) => c !== b && r.has(c.id) && c.deitada && c.cores[0] === b.cores[0] && c.cores[1] === b.cores[1] && Math.abs(c.deitada.z - b.deitada.z) <= MESMA_BORDA);
    if (!igual) r.add(b.id);
  }
  return r;
}

/**
 * Da análise da tela para as bordas da receita (só as deitadas). seguir = a troca acompanha a
 * marca da peça (linha, em pontos); sem ele, um plano deitado na altura da frente.
 */
export function bordasMacicas(analise, { marcadas, deslocar = {}, seguir = false } = {}) {
  return analise.bordas.filter((b) => b.deitada && (!marcadas || marcadas.has(b.id))).map((b) => ({
    id: b.id, z: Math.round((b.deitada.z + (Number(deslocar[b.id]) || 0)) * 100) / 100, cores: [...b.cores],
    peso: Math.round(b.comprimento * (0.1 + b.deitada.frente) * 10) / 10, faixa: b.deitada.faixa,
    ...(seguir && b.deitada.linha && b.deitada.linha.length >= 9 ? { linha: b.deitada.linha, sobe: Number(deslocar[b.id]) || 0 } : {}),
  }));
}
