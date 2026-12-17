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
 * 'alta' (estreita, caixa alta), 'serifa' (gorda com serifa macia, como as árvores de
 * palavras de MDF). A primeira é a padrão.
 */
export const FONTES = Object.freeze([
  { id: 'pacifico', nome: 'Pacifico', arquivo: 'Pacifico-Regular.ttf', estilo: 'cursiva', licenca: 'OFL' },
  { id: 'lobster', nome: 'Lobster', arquivo: 'Lobster-Regular.ttf', estilo: 'cursiva', licenca: 'OFL' },
  { id: 'kaushan', nome: 'Kaushan Script', arquivo: 'KaushanScript-Regular.ttf', estilo: 'cursiva', licenca: 'OFL' },
  { id: 'grandhotel', nome: 'Grand Hotel', arquivo: 'GrandHotel-Regular.ttf', estilo: 'cursiva', licenca: 'OFL' },
  { id: 'titanone', nome: 'Titan One', arquivo: 'TitanOne-Regular.ttf', estilo: 'redonda', licenca: 'OFL' },
  { id: 'lilitaone', nome: 'Lilita One', arquivo: 'LilitaOne-Regular.ttf', estilo: 'redonda', licenca: 'OFL' },
  { id: 'sniglet', nome: 'Sniglet', arquivo: 'Sniglet-ExtraBold.ttf', estilo: 'redonda', licenca: 'OFL' },
  { id: 'chewy', nome: 'Chewy', arquivo: 'Chewy-Regular.ttf', estilo: 'redonda', licenca: 'Apache 2.0' },
  { id: 'luckiestguy', nome: 'Luckiest Guy', arquivo: 'LuckiestGuy-Regular.ttf', estilo: 'redonda', licenca: 'Apache 2.0' },
  { id: 'righteous', nome: 'Righteous', arquivo: 'Righteous-Regular.ttf', estilo: 'redonda', licenca: 'OFL' },
  { id: 'bebasneue', nome: 'Bebas Neue', arquivo: 'BebasNeue-Regular.ttf', estilo: 'alta', licenca: 'OFL' },
  { id: 'anton', nome: 'Anton', arquivo: 'Anton-Regular.ttf', estilo: 'alta', licenca: 'OFL' },
  { id: 'caprasimo', nome: 'Caprasimo', arquivo: 'Caprasimo-Regular.ttf', estilo: 'serifa', licenca: 'OFL' },
]);

export const FONTE_PADRAO = FONTES[0].id;

export const NOMES_ESTILO = { cursiva: 'Cursivas', redonda: 'Redondas', alta: 'Altas' };

/** A ficha da fonte (a padrão se o id não existe). */
export function fichaDaFonte(id) {
  return FONTES.find((f) => f.id === id) || FONTES[0];
}

/** Endereço do arquivo da fonte (relativo a este módulo: funciona em qualquer endereço). */
export function enderecoDaFonte(id) {
  return new URL(`../../assets/fontes/${fichaDaFonte(id).arquivo}`, import.meta.url).href;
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
