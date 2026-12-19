// As cores principais da imagem do mapa (o que está dentro da moldura) viram os quatro
// filamentos dos Mapas. Nos Mapas não vale a regra do preto e branco fixos: cada lugar tem
// as cores dele (o verde da mata, o azul do mar, o tom do chão, a cor das estradas).
//
// Funções puras (sem página): recebem os pixels RGBA e devolvem as cores. A página só
// desenha os ladrilhos do mapa num canvas e chama coresPrincipais + paletaDoMapa.

/** Os papéis de cada slot dos Mapas (o padrão das receitas usa esta ordem). */
export const PAPEIS = Object.freeze(['terreno', 'agua', 'verde', 'ruas']);

/** Cores de partida (antes de olhar o mapa, ou quando o mapa não tem a cor daquele papel). */
export const CORES_DE_PARTIDA = Object.freeze({
  terreno: Object.freeze({ nome: 'Terra', cor: '#C9A46C' }),
  agua: Object.freeze({ nome: 'Azul', cor: '#4A90C8' }),
  verde: Object.freeze({ nome: 'Verde', cor: '#6FA055' }),
  ruas: Object.freeze({ nome: 'Laranja', cor: '#E8904A' }),
});

const hex = (r, g, b) => `#${[r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
const rgb = (cor) => { const n = parseInt(String(cor).slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };

/** Matiz (0 a 360), croma (0 a 255: quanto a cor foge do cinza) e luz (0 a 1). */
export function tomDe(cor) {
  const [r, g, b] = Array.isArray(cor) ? cor : rgb(cor);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), c = max - min;
  let h = 0;
  if (c) {
    if (max === r) h = ((g - b) / c) % 6;
    else if (max === g) h = (b - r) / c + 2;
    else h = (r - g) / c + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, croma: c, luz: (max + min) / 510 };
}

const CROMA_NEUTRA = 20; // abaixo disso (0 a 255) a cor é praticamente cinza

/** Cinza, branco ou preto (texto, bordas, fundo claro do mapa): não conta como cor do lugar. */
export const neutra = (cor) => tomDe(cor).croma < CROMA_NEUTRA;

const distancia = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * As cores principais dos pixels (RGBA, como o ImageData), da mais presente para a menos.
 * Pixels transparentes (fora do círculo, ladrilho que não veio) não contam.
 * Devolve [{ cor: '#RRGGBB', peso (0 a 1), neutra }]. Cores parecidas viram uma só.
 */
export function coresPrincipais(pixels, { quantas = 8, maxAmostras = 60000 } = {}) {
  const total = Math.floor(pixels.length / 4);
  const passo = Math.max(1, Math.floor(total / maxAmostras));
  // histograma em 5 bits por canal (32 mil caixas): rápido e já junta os tons quase iguais
  const conta = new Uint32Array(32768);
  const soma = new Float64Array(32768 * 3);
  let usados = 0;
  for (let i = 0; i < total; i += passo) {
    const o = i * 4;
    if (pixels[o + 3] < 128) continue;
    const r = pixels[o], g = pixels[o + 1], b = pixels[o + 2];
    const k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    conta[k]++;
    soma[k * 3] += r; soma[k * 3 + 1] += g; soma[k * 3 + 2] += b;
    usados++;
  }
  if (!usados) return [];
  const coloridas = [], neutras = [];
  for (let k = 0; k < 32768; k++) {
    if (!conta[k]) continue;
    const c = [soma[k * 3] / conta[k], soma[k * 3 + 1] / conta[k], soma[k * 3 + 2] / conta[k]];
    (Math.max(...c) - Math.min(...c) < CROMA_NEUTRA ? neutras : coloridas).push({ c, n: conta[k] });
  }
  // as cores e os cinzas em separado: o fundo claro do mapa não engole os tons suaves
  const lista = [...agrupar(coloridas, quantas), ...agrupar(neutras, 3)].sort((a, b) => b.n - a.n);
  return lista.map((g) => {
    const cor = hex(...g.c);
    return { cor, peso: g.n / usados, neutra: neutra(cor) };
  });
}

/** k-médias com peso sobre as caixas do histograma; devolve até "quantas" grupos { c, n }. */
function agrupar(caixas, quantas) {
  if (!caixas.length) return [];
  caixas.sort((a, b) => b.n - a.n);
  // sementes: as caixas mais cheias que não se parecem com as já escolhidas
  const centros = [];
  for (const cx of caixas) {
    if (centros.length >= quantas * 2) break;
    if (centros.every((c) => distancia(c, cx.c) > 22)) centros.push(cx.c.slice());
  }
  // poucas voltas bastam: as sementes já são boas
  let grupos = [];
  for (let volta = 0; volta < 8; volta++) {
    grupos = centros.map(() => ({ s: [0, 0, 0], n: 0 }));
    for (const cx of caixas) {
      let melhor = 0, dm = Infinity;
      for (let j = 0; j < centros.length; j++) {
        const d = distancia(centros[j], cx.c);
        if (d < dm) { dm = d; melhor = j; }
      }
      const g = grupos[melhor];
      g.s[0] += cx.c[0] * cx.n; g.s[1] += cx.c[1] * cx.n; g.s[2] += cx.c[2] * cx.n; g.n += cx.n;
    }
    for (let j = 0; j < centros.length; j++) if (grupos[j].n) centros[j] = grupos[j].s.map((v) => v / grupos[j].n);
  }
  // junta o que ficou parecido
  const lista = [];
  centros.map((c, j) => ({ c, n: grupos[j].n })).filter((g) => g.n).sort((a, b) => b.n - a.n).forEach((g) => {
    const igual = lista.find((x) => distancia(x.c, g.c) < 18);
    if (igual) {
      const n = igual.n + g.n;
      igual.c = igual.c.map((v, i) => (v * igual.n + g.c[i] * g.n) / n);
      igual.n = n;
    } else lista.push({ c: g.c, n: g.n });
  });
  return lista.sort((a, b) => b.n - a.n).slice(0, quantas);
}

// o que cada papel procura na imagem: o tom certo, com um mínimo de presença
const PROCURA = {
  agua: ({ h }) => h >= 170 && h <= 250,
  verde: ({ h }) => h >= 60 && h < 170,
  ruas: ({ h }) => h < 60 || h >= 300,
};
const PRESENCA_MINIMA = 0.002; // 0,2 % da imagem: menos que isso é um risco no mapa

/**
 * Escolhe os quatro filamentos (na ordem de PAPEIS) com as cores principais da imagem.
 * A água pega a cor azul mais presente, o verde a verde, as ruas a quente (laranja,
 * amarelo, rosa) e o terreno a cor que mais aparece entre as que sobraram. Cinza, branco
 * e preto só entram se o mapa não tiver mais nada. Papel sem cor no mapa fica com a de
 * partida. Devolve [{ n, nome, cor, papel, doMapa }].
 */
export function paletaDoMapa(cores) {
  const coloridas = cores.filter((c) => !c.neutra && c.peso >= PRESENCA_MINIMA);
  const usadas = new Set();
  const pegar = (lista, filtro) => {
    const c = lista.find((x) => !usadas.has(x.cor) && filtro(tomDe(x.cor)));
    if (c) usadas.add(c.cor);
    return c || null;
  };
  const escolha = {};
  for (const papel of ['agua', 'verde', 'ruas']) escolha[papel] = pegar(coloridas, PROCURA[papel]);
  // o terreno: a cor mais presente que sobrou (colorida; se não houver, a neutra mais presente
  // que não seja quase branca nem quase preta)
  escolha.terreno = pegar(coloridas, () => true)
    || pegar(cores.filter((c) => c.peso >= PRESENCA_MINIMA), ({ luz }) => luz > 0.15 && luz < 0.88);
  // papel que ficou sem cor: outra cor do mapa que sobrou, senão a de partida
  for (const papel of PAPEIS) if (!escolha[papel] && papel !== 'terreno') escolha[papel] = pegar(coloridas, () => true);
  return PAPEIS.map((papel, i) => {
    const c = escolha[papel];
    return c
      ? { n: i + 1, nome: nomeDaCor(c.cor), cor: c.cor, papel, doMapa: true }
      : { n: i + 1, nome: CORES_DE_PARTIDA[papel].nome, cor: CORES_DE_PARTIDA[papel].cor, papel, doMapa: false };
  });
}

/** Um nome simples para a cor (para a lista do AMS e a legenda das partes). */
export function nomeDaCor(cor) {
  const { h, croma, luz } = tomDe(cor);
  if (croma < 20) return luz > 0.85 ? 'Branco' : luz < 0.18 ? 'Preto' : luz > 0.6 ? 'Cinza-claro' : 'Cinza';
  const claro = luz > 0.72 ? ' claro' : luz < 0.3 ? ' escuro' : '';
  let base;
  if (h < 15 || h >= 345) base = 'Vermelho';
  else if (h < 40) base = luz < 0.45 ? 'Marrom' : 'Laranja';
  else if (h < 55) base = luz < 0.5 ? 'Marrom' : croma < 70 ? 'Bege' : 'Amarelo-ouro';
  else if (h < 70) base = croma < 70 ? 'Bege' : 'Amarelo';
  else if (h < 160) base = 'Verde';
  else if (h < 200) base = 'Azul-piscina';
  else if (h < 250) base = 'Azul';
  else if (h < 290) base = 'Roxo';
  else base = 'Rosa';
  if (base === 'Bege' || base === 'Marrom') return base;
  return base + claro;
}
