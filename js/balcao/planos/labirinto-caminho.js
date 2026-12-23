// O desenho do labirinto da caixa-presente (bloco P, etapa P5a), sem medidas: só as casas
// em volta do pote e por onde se passa de uma para a outra.
//
// As casas formam uma grade de colunas (em volta) por linhas (de baixo para cima), e a
// última coluna é vizinha da primeira. A partida é a coluna 0 da linha de baixo; a saída é
// uma casa da linha de cima. De qualquer casa existe um caminho, e só um, até a saída.
// O mesmo número (com o mesmo tamanho e a mesma dificuldade) dá sempre o mesmo labirinto.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

/**
 * Dificuldades: passo = distância entre canais (mm; menor = mais casas), desvios = chance
 * de abrir um ramo novo em vez de seguir em frente, escolha = qual dos sorteados fica, do
 * caminho mais curto (0) ao mais comprido (1).
 */
export const DIFICULDADES = Object.freeze({
  facil: Object.freeze({ nome: 'Fácil', passo: 12, desvios: 0.05, escolha: 0.25 }),
  medio: Object.freeze({ nome: 'Médio', passo: 9.8, desvios: 0.15, escolha: 0.6 }),
  dificil: Object.freeze({ nome: 'Difícil', passo: 8, desvios: 0.25, escolha: 1 }),
});
const SORTEIOS = 24;

/** Sorteio que se repete: a mesma semente dá a mesma sequência (0 a 1). */
export function sorteador(semente) {
  let s = semente >>> 0;
  return () => {
    s = (s + 0x9e3779b9) >>> 0;
    let t = s ^ (s >>> 16);
    t = Math.imul(t, 0x21f0aaad);
    t ^= t >>> 15;
    t = Math.imul(t, 0x735a2d97);
    return ((t ^ (t >>> 15)) >>> 0) / 4294967296;
  };
}

/** Um labirinto só: { direita, cima } dizem se a casa tem passagem para a direita e para cima. */
function sortear(colunas, linhas, desvios, acaso) {
  const n = colunas * linhas;
  const direita = new Uint8Array(n), cima = new Uint8Array(n), visto = new Uint8Array(n);
  const abertas = [0];
  visto[0] = 1;
  while (abertas.length) {
    const i = acaso() < desvios ? Math.floor(acaso() * abertas.length) : abertas.length - 1;
    const casa = abertas[i], c = casa % colunas, l = (casa - c) / colunas;
    const vizinhas = [];
    const d = l * colunas + ((c + 1) % colunas), e = l * colunas + ((c + colunas - 1) % colunas);
    if (!visto[d]) vizinhas.push([d, () => { direita[casa] = 1; }]);
    if (!visto[e]) vizinhas.push([e, () => { direita[e] = 1; }]);
    // da partida não se sobe direto: puxar a tampa fechada não pode abrir a caixa
    if (l + 1 < linhas && casa !== 0 && !visto[casa + colunas]) vizinhas.push([casa + colunas, () => { cima[casa] = 1; }]);
    if (l > 0 && casa - colunas !== 0 && !visto[casa - colunas]) vizinhas.push([casa - colunas, () => { cima[casa - colunas] = 1; }]);
    if (!vizinhas.length) { abertas.splice(i, 1); continue; }
    const [nova, abrir] = vizinhas[Math.floor(acaso() * vizinhas.length)];
    abrir();
    visto[nova] = 1;
    abertas.push(nova);
  }
  return { colunas, linhas, direita, cima };
}

/** As casas vizinhas ligadas a esta. */
export function ligadas(lab, casa) {
  const { colunas, linhas, direita, cima } = lab;
  const c = casa % colunas, l = (casa - c) / colunas, saida = [];
  const e = l * colunas + ((c + colunas - 1) % colunas);
  if (direita[casa]) saida.push(l * colunas + ((c + 1) % colunas));
  if (direita[e]) saida.push(e);
  if (l + 1 < linhas && cima[casa]) saida.push(casa + colunas);
  if (l > 0 && cima[casa - colunas]) saida.push(casa - colunas);
  return saida;
}

/** Distância de cada casa até a partida e de onde se chega nela. */
function percorrer(lab) {
  const n = lab.colunas * lab.linhas;
  const passos = new Int32Array(n).fill(-1), veioDe = new Int32Array(n).fill(-1);
  const fila = [0];
  passos[0] = 0;
  for (const casa of fila) for (const v of ligadas(lab, casa)) if (passos[v] < 0) { passos[v] = passos[casa] + 1; veioDe[v] = casa; fila.push(v); }
  return { passos, veioDe, alcancadas: fila.length };
}

/**
 * O labirinto do número pedido: { colunas, linhas, direita, cima, saida, caminho }.
 * caminho: as casas da partida à saída. Sorteia vários e fica com o da dificuldade.
 */
export function criarLabirinto({ colunas, linhas, dificuldade, numero }) {
  const d = DIFICULDADES[dificuldade];
  const acaso = sorteador(Math.imul(numero, 0x01000193) ^ Math.imul(colunas, 0x5bd1e995) ^ Math.imul(linhas, 0x27d4eb2f) ^ Math.round(d.passo * 1000));
  const prontos = [];
  for (let k = 0; k < SORTEIOS; k++) {
    const lab = sortear(colunas, linhas, d.desvios, acaso);
    const { passos, veioDe, alcancadas } = percorrer(lab);
    if (alcancadas !== colunas * linhas) throw new Error('labirinto com casa fechada');
    let saida = (linhas - 1) * colunas;
    for (let i = saida; i < colunas * linhas; i++) if (passos[i] > passos[saida]) saida = i;
    const caminho = [];
    for (let i = saida; i >= 0; i = veioDe[i]) caminho.unshift(i);
    prontos.push({ ...lab, saida, caminho });
  }
  prontos.sort((a, b) => a.caminho.length - b.caminho.length); // empate: a ordem do sorteio
  return prontos[Math.round((prontos.length - 1) * d.escolha)];
}
