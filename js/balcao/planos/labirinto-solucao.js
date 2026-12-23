// A imagem da solução da caixa labirinto (bloco P, etapa P5c): o pote visto por fora e
// esticado, com os canais e o caminho certo. Devolve um SVG (texto); a tela vira ele em PNG.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

const CASA = 40, MARGEM = 40, TOPO = 128, BASE = 96;
const escapar = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** lab: criarLabirinto(…). Devolve { svg, largura, altura }. */
export function desenharSolucao(lab, { titulo, detalhe }) {
  const { colunas, linhas, direita, cima, saida, caminho } = lab;
  const W = Math.max(560, colunas * CASA + 2 * MARGEM), H = TOPO + (linhas + 1) * CASA + BASE;
  const x0 = (W - colunas * CASA) / 2, chao = TOPO + (linhas + 0.5) * CASA;
  // a partida fica no meio do desenho: assim o caminho corta menos vezes a beirada
  const meio = Math.floor(colunas / 2);
  const coluna = (casa) => ((casa % colunas) + meio) % colunas;
  const X = (casa) => x0 + (coluna(casa) + 0.5) * CASA, Y = (casa) => chao - (Math.floor(casa / colunas) + 0.5) * CASA;
  const beirada = x0 + colunas * CASA;
  /** Traço entre duas casas vizinhas; quem dá a volta sai de um lado e entra pelo outro. */
  const traco = (a, b) => {
    const xa = X(a), xb = X(b), y = Y(a);
    if (Math.abs(xa - xb) <= CASA * 1.5) return `M${xa} ${y}L${xb} ${Y(b)}`;
    return xa > xb ? `M${xa} ${y}L${beirada} ${y}M${x0} ${y}L${xb} ${y}` : `M${xa} ${y}L${x0} ${y}M${beirada} ${y}L${xb} ${y}`;
  };
  let canais = '';
  for (let i = 0; i < colunas * linhas; i++) {
    if (direita[i]) canais += traco(i, (i % colunas) + 1 < colunas ? i + 1 : i + 1 - colunas);
    if (cima[i]) canais += traco(i, i + colunas);
  }
  const boca = chao - linhas * CASA;
  canais += `M${X(saida)} ${Y(saida)}L${X(saida)} ${boca - CASA / 2}`;
  let certo = '';
  for (let k = 0; k + 1 < caminho.length; k++) certo += traco(caminho[k], caminho[k + 1]);
  certo += `M${X(saida)} ${Y(saida)}L${X(saida)} ${boca - CASA * 0.45}`;
  const sx = X(saida), sy = boca - CASA * 0.85;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="system-ui, 'Segoe UI', Roboto, sans-serif">
<rect width="${W}" height="${H}" fill="#ffffff"/>
<text x="${W / 2}" y="44" text-anchor="middle" font-size="24" font-weight="700" fill="#16181d">${escapar(titulo)}</text>
<text x="${W / 2}" y="72" text-anchor="middle" font-size="16" fill="#4a4f5a">${escapar(detalhe)}</text>
<rect x="${x0}" y="${boca}" width="${colunas * CASA}" height="${linhas * CASA}" fill="#2b3140"/>
<path d="${canais}" fill="none" stroke="#dfe3ea" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
<path id="caminho" d="${certo}" fill="none" stroke="#d6322c" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="${X(0)}" cy="${Y(0)}" r="10" fill="#d6322c"/>
<path d="M${sx} ${sy - 6}L${sx - 12} ${sy + 16}L${sx + 12} ${sy + 16}Z" fill="#d6322c"/>
<text x="${W / 2}" y="${chao + 36}" text-anchor="middle" font-size="16" fill="#16181d">O pote visto por fora, esticado: o lado direito emenda no esquerdo.</text>
<text x="${W / 2}" y="${chao + 60}" text-anchor="middle" font-size="16" fill="#16181d">Caixa fechada = bolinha. Segure o pote e leve a capa pela linha até a seta.</text>
</svg>`;
  return { svg, largura: W, altura: H };
}
