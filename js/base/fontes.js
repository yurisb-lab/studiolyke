// Fontes livres guardadas no próprio app (assets/fontes/), para textos em relevo:
// chaveiro com nome (Balcão), e depois texto na Oficina e nome na bandeja do mapa.
// Todas com licença OFL ou Apache 2.0 (o texto de cada licença fica em
// assets/fontes/licencas/). Ficam no app (não vêm do Google), então funcionam sem
// internet depois de baixadas uma vez.
//
// A fonte é lida com o opentype.js (MIT), registrado em js/base/bibliotecas.js como
// 'opentype' por quem usa (a página carrega do CDN; os testes, do node_modules).

import { biblioteca } from './bibliotecas.js';

/**
 * Catálogo. estilo: 'cursiva' (letras ligadas), 'redonda' (cheia, boa para criança),
 * 'alta' (estreita ou bem cheia, boa para nome comprido e placa), 'tema' (quadrinhos,
 * videogame, terror…). soltas: cursiva em que as letras não se ligam. A primeira é a padrão.
 * fina: tem traço que o bico não faz no tamanho de um chaveiro, a não ser engrossada (o app avisa).
 * Fonte nova: o arquivo em assets/fontes/, a licença ao lado, a linha do css/formulario.css e a
 * do sw.js (um teste confere).
 */
export const FONTES = Object.freeze([
  { id: 'pacifico', nome: 'Pacifico', arquivo: 'Pacifico-Regular.ttf', estilo: 'cursiva', licenca: 'OFL' },
  { id: 'lobster', nome: 'Lobster', arquivo: 'Lobster-Regular.ttf', estilo: 'cursiva', licenca: 'OFL' },
  { id: 'kaushan', nome: 'Kaushan Script', arquivo: 'KaushanScript-Regular.ttf', estilo: 'cursiva', licenca: 'OFL' },
  { id: 'grandhotel', nome: 'Grand Hotel', arquivo: 'GrandHotel-Regular.ttf', estilo: 'cursiva', licenca: 'OFL' },
  { id: 'leckerlione', nome: 'Leckerli One', arquivo: 'LeckerliOne-Regular.ttf', estilo: 'cursiva', licenca: 'OFL' },
  { id: 'cookie', nome: 'Cookie', arquivo: 'Cookie-Regular.ttf', estilo: 'cursiva', licenca: 'OFL' },
  { id: 'yellowtail', nome: 'Yellowtail', arquivo: 'Yellowtail-Regular.ttf', estilo: 'cursiva', licenca: 'Apache 2.0' },
  { id: 'damion', nome: 'Damion', arquivo: 'Damion-Regular.ttf', estilo: 'cursiva', licenca: 'OFL' },
  { id: 'galada', nome: 'Galada', arquivo: 'Galada-Regular.ttf', estilo: 'cursiva', licenca: 'OFL' },
  { id: 'oleoscript', nome: 'Oleo Script', arquivo: 'OleoScript-Bold.ttf', estilo: 'cursiva', soltas: true, licenca: 'OFL' },
  { id: 'sansitaswashed', nome: 'Sansita Swashed', arquivo: 'SansitaSwashed-ExtraBold.ttf', estilo: 'cursiva', soltas: true, licenca: 'OFL' },
  { id: 'titanone', nome: 'Titan One', arquivo: 'TitanOne-Regular.ttf', estilo: 'redonda', licenca: 'OFL' },
  { id: 'lilitaone', nome: 'Lilita One', arquivo: 'LilitaOne-Regular.ttf', estilo: 'redonda', licenca: 'OFL' },
  { id: 'sniglet', nome: 'Sniglet', arquivo: 'Sniglet-ExtraBold.ttf', estilo: 'redonda', licenca: 'OFL' },
  { id: 'chewy', nome: 'Chewy', arquivo: 'Chewy-Regular.ttf', estilo: 'redonda', licenca: 'Apache 2.0' },
  { id: 'luckiestguy', nome: 'Luckiest Guy', arquivo: 'LuckiestGuy-Regular.ttf', estilo: 'redonda', licenca: 'Apache 2.0' },
  { id: 'righteous', nome: 'Righteous', arquivo: 'Righteous-Regular.ttf', estilo: 'redonda', licenca: 'OFL' },
  { id: 'baloo2', nome: 'Baloo 2', arquivo: 'Baloo2-ExtraBold.ttf', estilo: 'redonda', licenca: 'OFL' },
  { id: 'fredoka', nome: 'Fredoka', arquivo: 'Fredoka-Bold.ttf', estilo: 'redonda', licenca: 'OFL' },
  { id: 'bubblegumsans', nome: 'Bubblegum Sans', arquivo: 'BubblegumSans-Regular.ttf', estilo: 'redonda', licenca: 'OFL' },
  { id: 'dynapuff', nome: 'DynaPuff', arquivo: 'DynaPuff-Bold.ttf', estilo: 'redonda', licenca: 'OFL' },
  { id: 'chango', nome: 'Chango', arquivo: 'Chango-Regular.ttf', estilo: 'redonda', licenca: 'OFL' },
  { id: 'modak', nome: 'Modak', arquivo: 'Modak-Regular.ttf', estilo: 'redonda', licenca: 'OFL' },
  { id: 'cherrybombone', nome: 'Cherry Bomb One', arquivo: 'CherryBombOne-Regular.ttf', estilo: 'redonda', licenca: 'OFL' },
  { id: 'boogaloo', nome: 'Boogaloo', arquivo: 'Boogaloo-Regular.ttf', estilo: 'redonda', licenca: 'OFL' },
  { id: 'comicneue', nome: 'Comic Neue', arquivo: 'ComicNeue-Bold.ttf', estilo: 'redonda', licenca: 'OFL' },
  { id: 'bebasneue', nome: 'Bebas Neue', arquivo: 'BebasNeue-Regular.ttf', estilo: 'alta', licenca: 'OFL' },
  { id: 'londrina', nome: 'Londrina Solid', arquivo: 'LondrinaSolid-Black.ttf', estilo: 'alta', licenca: 'OFL' },
  { id: 'anton', nome: 'Anton', arquivo: 'Anton-Regular.ttf', estilo: 'alta', licenca: 'OFL' },
  { id: 'oswald', nome: 'Oswald', arquivo: 'Oswald-Bold.ttf', estilo: 'alta', licenca: 'OFL' },
  { id: 'passionone', nome: 'Passion One', arquivo: 'PassionOne-Bold.ttf', estilo: 'alta', licenca: 'OFL' },
  { id: 'alfaslabone', nome: 'Alfa Slab One', arquivo: 'AlfaSlabOne-Regular.ttf', estilo: 'alta', licenca: 'OFL' },
  { id: 'bevan', nome: 'Bevan', arquivo: 'Bevan-Regular.ttf', estilo: 'alta', licenca: 'OFL' },
  { id: 'bungee', nome: 'Bungee', arquivo: 'Bungee-Regular.ttf', estilo: 'alta', licenca: 'OFL' },
  { id: 'bangers', nome: 'Bangers', arquivo: 'Bangers-Regular.ttf', estilo: 'tema', licenca: 'OFL' },
  { id: 'pressstart2p', nome: 'Press Start 2P', arquivo: 'PressStart2P-Regular.ttf', estilo: 'tema', licenca: 'OFL' },
  { id: 'creepster', nome: 'Creepster', arquivo: 'Creepster-Regular.ttf', estilo: 'tema', licenca: 'OFL' },
  { id: 'blackopsone', nome: 'Black Ops One', arquivo: 'BlackOpsOne-Regular.ttf', estilo: 'tema', licenca: 'OFL' },
  { id: 'cinzeldecorative', nome: 'Cinzel Decorative', arquivo: 'CinzelDecorative-Black.ttf', estilo: 'tema', licenca: 'OFL' },
  { id: 'keaniaone', nome: 'Keania One', arquivo: 'KeaniaOne-Regular.ttf', estilo: 'tema', licenca: 'OFL' },
  { id: 'sairastencilone', nome: 'Saira Stencil One', arquivo: 'SairaStencilOne-Regular.ttf', estilo: 'tema', licenca: 'OFL' },
  { id: 'princesssofia', nome: 'Princess Sofia', arquivo: 'PrincessSofia-Regular.ttf', estilo: 'tema', fina: true, licenca: 'OFL' },
  { id: 'graduate', nome: 'Graduate', arquivo: 'Graduate-Regular.ttf', estilo: 'tema', licenca: 'OFL' },
  { id: 'permanentmarker', nome: 'Permanent Marker', arquivo: 'PermanentMarker-Regular.ttf', estilo: 'tema', licenca: 'Apache 2.0' },
]);

export const FONTE_PADRAO = FONTES[0].id;

export const NOMES_ESTILO = { cursiva: 'Cursivas', redonda: 'Redondas', alta: 'Altas e cheias', tema: 'Com tema' };

/** A ficha da fonte (a padrão se o id não existe). */
export function fichaDaFonte(id) {
  return FONTES.find((f) => f.id === id) || FONTES[0];
}

/** Endereço do arquivo da fonte (relativo a este módulo: funciona em qualquer endereço). */
export function enderecoDaFonte(id) {
  return new URL(`../../assets/fontes/${fichaDaFonte(id).arquivo}`, import.meta.url).href;
}

const FIGURINHA = /(?![©®™])[\p{Extended_Pictographic}\p{Regional_Indicator}\u2605\u2606]/u;
const INVISIVEIS = /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufe00-\ufe0f\ufeff]/gu; // os que vêm colados do celular
const CORACAO = /[\u2661\u2665\u2763-\u2765\u{1F493}-\u{1F49F}\u{1F5A4}\u{1F90D}\u{1F90E}\u{1F9E1}\u{1FA75}-\u{1FA77}]/u;

/** As letras como a pessoa vê: um emoji é uma só, mesmo feito de vários códigos. */
export function letrasVistas(texto) {
  if (typeof Intl !== 'undefined' && Intl.Segmenter) return [...new Intl.Segmenter('pt-BR', { granularity: 'grapheme' }).segment(texto)].map((s) => s.segment);
  return Array.from(texto);
}

/** O texto sem emoji, coração e estrela (quase nenhuma fonte do catálogo tem): para as amostras. */
export function semFigurinhas(texto) {
  return letrasVistas(String(texto || '')).filter((l) => !FIGURINHA.test(l)).join('').replace(INVISIVEIS, '').replace(/\s+/g, ' ').trim();
}

/**
 * Separa o que a fonte sabe desenhar: { texto, faltam: [letras que ela não tem], coracao }.
 * coracao = entre as que faltam há um coração (o chaveiro tem um enfeite para isso).
 */
export function letrasDaFonte(fonte, texto) {
  const faltam = new Set();
  let limpo = '';
  for (const l of letrasVistas(String(texto || '').normalize('NFC'))) {
    const s = l.replace(INVISIVEIS, '');
    if (!s) continue;
    if (Array.from(s).some((c) => fonte.charToGlyphIndex(c) === 0 && !/\s/.test(c))) faltam.add(l);
    else limpo += s;
  }
  const lista = [...faltam];
  return { texto: lista.length ? limpo.replace(/\s+/g, ' ').trim() : limpo, faltam: lista, coracao: lista.some((l) => CORACAO.test(l)) };
}

const lidas = new Map(); // id -> Promise<Font>

/** Lê a fonte do arquivo (uma vez só por id). */
export function carregarFonte(id) {
  const ficha = fichaDaFonte(id);
  if (!lidas.has(ficha.id)) {
    const p = fetch(enderecoDaFonte(ficha.id))
      .then((r) => {
        if (!r.ok) throw new Error(`Não consegui baixar a fonte ${ficha.nome}.`);
        return r.arrayBuffer();
      })
      .then((buf) => lerFonte(buf));
    p.catch(() => lidas.delete(ficha.id)); // tenta de novo na próxima vez
    lidas.set(ficha.id, p);
  }
  return lidas.get(ficha.id);
}

/** Lê uma fonte de um ArrayBuffer (TTF/OTF). */
export function lerFonte(buffer) {
  return biblioteca('opentype').parse(buffer);
}
