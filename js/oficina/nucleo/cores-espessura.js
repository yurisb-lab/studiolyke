// Cores do mapa de espessura (etapa 1.11b), num arquivo leve: a página pinta o mapa e a
// legenda sem baixar a medição (js/oficina/nucleo/espessura.js, que roda no worker).

export const FINO = 0.4; // mm: abaixo disso o bico não imprime
export const ALERTA = 0.8; // mm: até isso imprime fraco
export const MAXIMO_MAPA = 3; // mm: daí para cima é tudo "grosso" (azul)

// escala de cores: vermelho (fino) -> laranja -> amarelo -> verde -> azul (grosso)
const ESCALA = [
  [0, [215, 25, 28]],
  [FINO, [244, 109, 67]],
  [ALERTA, [253, 216, 53]],
  [1.5, [102, 189, 99]],
  [MAXIMO_MAPA, [43, 108, 176]],
];

/** Cor (r, g, b de 0 a 255) de uma espessura em mm. */
export function corDaEspessura(mm) {
  if (!(mm > 0)) return ESCALA[0][1];
  for (let i = 1; i < ESCALA.length; i++) {
    const [x1, c1] = ESCALA[i];
    if (mm <= x1) {
      const [x0, c0] = ESCALA[i - 1];
      const f = (mm - x0) / (x1 - x0);
      return [0, 1, 2].map((e) => Math.round(c0[e] + (c1[e] - c0[e]) * f));
    }
  }
  return ESCALA[ESCALA.length - 1][1];
}

/** Cores por ponto da tela (3 bytes por ponto). origem[v da tela] = ponto da malha (ou null: os mesmos pontos). */
export function coresDoMapa(valores, nPontosTela, origem = null) {
  const cores = new Uint8Array(nPontosTela * 3);
  const cache = new Map();
  for (let v = 0; v < nPontosTela; v++) {
    const mm = valores[origem ? origem[v] : v];
    const chave = Math.round(mm * 50);
    let c = cache.get(chave);
    if (!c) { c = corDaEspessura(chave / 50); cache.set(chave, c); }
    cores[v * 3] = c[0]; cores[v * 3 + 1] = c[1]; cores[v * 3 + 2] = c[2];
  }
  return cores;
}

/** Gradiente CSS da legenda. */
export function gradienteDaLegenda() {
  return `linear-gradient(to right, ${ESCALA.map(([x, c]) => `rgb(${c.join(',')}) ${((x / MAXIMO_MAPA) * 100).toFixed(0)}%`).join(', ')})`;
}
