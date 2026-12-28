// Flor com inicial (etapa 4.7c): flor, coração, nuvem, estrela… com a letra do nome no meio.
//
//   camadas   contorno, flor e letra, uma sobre a outra, numa peça só: três cores e duas trocas
//   bandeja   uma bandejinha com beirada e a flor (com a letra em cima) dentro. Saem em duas
//             peças, para colar: juntas, o AMS trocaria de filamento em toda camada da beirada

import { inflar, mover, escalar, caixa, area, subtrair, circulo } from '../../base/formas2d.js';
import { FORMAS_DE_BASE, formaDeBase } from './formas-de-base.js';
import { resultadoDasPecas } from './varias-pecas.js';
import { letraDo, linhaCentrada, porArgola, camadaMacia } from './pecas-de-letra.js';
import { ErroPlano, conferirTraco, montarPeca, texto, numero, opcao, filamento, campoEngrossar, fmt } from './comum.js';

const FUNDO = 2; // mm: o chão da bandeja
const FOLGA_COLA = 0.25; // mm por lado entre a flor e a beirada da bandeja
const bandeja = (r) => r.jeito === 'bandeja';

export const FLOR = {
  id: 'flor', nome: 'Flor com inicial', arquivo: 'Flor', plural: 'nomes', coresLivres: true,
  grupos: [{ id: 'letra', rotulo: 'Fonte da letra', fonte: 'modak', textos: ['letra'], soFonte: true }],
  textoDe: (r, k) => (k === 'letra' ? letraDo(r) : r[k]),
  lote: { campos: ['texto', 'letra'], exemplo: 'Ana\nJoão\nMaria\nPedro\nLuísa', dica: 'Um nome por linha: cada flor sai com a inicial. Para outra letra: Maria; F' },
  secoes: [
    { titulo: 'Jeito', campos: [opcao('jeito', 'Jeito', 'camadas', [['camadas', 'Três camadas'], ['bandeja', 'Na bandeja']])] },
    { titulo: 'Nome', id: 'texto', campos: [
      texto('texto', 'Nome', 'Marina'), texto('letra', 'Letra', '', { nota: 'vazio = a primeira do nome', max: 3, exemplo: 'Ex.: M' }),
    ] },
    { titulo: 'Forma e tamanho', campos: [
      opcao('forma', 'Forma', 'flor', Object.entries(FORMAS_DE_BASE).map(([id, f]) => [id, f.nome]), { colunas: 2 }),
      numero('tamanho', 'Tamanho', 44, 25, 150), numero('tamanhoLetra', 'Tamanho da letra', 100, 40, 100, 5, '%', { nota: '100 = a maior que cabe' }),
    ] },
    { titulo: 'Furo', campos: [
      opcao('furo', 'Furo', 'meio', [['meio', 'Argola no meio'], ['argola', 'No canto'], ['nenhum', 'Sem furo']]),
      numero('diametroFuro', 'Diâmetro do furo', 4, 2, 10, 0.5, 'mm', { mostrar: (r) => r.furo !== 'nenhum' }),
    ] },
    { titulo: 'Mostrar', mostrar: (r, lote) => bandeja(r) && !lote, campos: [opcao('ver', 'Mostrar', 'montada', [['montada', 'Montada'], ['mesa', 'Na mesa']], { dica: 'Sai em duas peças. Passe um pingo de cola no fundo da bandeja e assente a flor.' })] },
    { titulo: 'Cores', id: 'cores', campos: [
      filamento('filBase', 'Contorno ou bandeja', 4), filamento('filFlor', 'Flor', 2), filamento('filLetra', 'Letra', 4, { sobre: 'filFlor' }),
      { k: 'macia', tipo: 'marcar', rotulo: 'Beirada macia', padrao: true },
    ] },
    { titulo: 'Ajustes finos', fechada: true, campos: [
      numero('borda', 'Largura do contorno', 2.8, 1.2, 8, 0.2), numero('base', 'Espessura do contorno', 2.4, 1.2, 8, 0.2, 'mm', { mostrar: (r) => !bandeja(r) }),
      numero('funda', 'Altura da beirada', 4, 1, 12, 0.2, 'mm', { nota: 'acima do fundo', mostrar: bandeja }),
      numero('alturaFlor', 'Espessura da flor', 1.6, 0.8, 8, 0.2), numero('alturaLetra', 'Espessura da letra', 1.6, 0.6, 6, 0.2),
      numero('anel', 'Anel em volta do furo', 2, 1.2, 5, 0.1), campoEngrossar,
    ] },
  ],
  rotulo: (r) => { const n = r.texto.trim(), l = r.letra.trim(); return n && l ? `${l} de ${n}` : n || l; },
  detalhe: (r) => `${FORMAS_DE_BASE[r.forma].nome.toLowerCase()}, ${bandeja(r) ? 'na bandeja' : 'três camadas'}`,
  gerar,
};

/** A letra do maior tamanho que cabe na forma, com a margem em volta; a altura dela vem junto. */
function letraNaForma(letra, forma, margem, parte) {
  const livre = inflar(forma, -margem), cl = caixa(letra), cf = caixa(livre);
  if (!cf) return null;
  let melhor = null;
  // o coração e a estrela têm o meio mais largo um pouco acima ou abaixo do centro
  for (const sobe of [0, 0.05, 0.1, 0.15, -0.05, -0.1]) {
    const no = (k) => mover(escalar(letra, k), 0, sobe * cf.altura), cabe = (k) => area(subtrair(no(k), livre)) < 0.02;
    let lo = melhor ? melhor.k * 1.03 : 0.02, hi = Math.min(cf.largura / cl.largura, cf.altura / cl.altura);
    if (lo >= hi || !cabe(lo)) continue;
    for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; if (cabe(m)) lo = m; else hi = m; }
    melhor = { k: lo, sobe };
  }
  return melhor && { forma: mover(escalar(letra, melhor.k * parte), 0, melhor.sobe * cf.altura), altura: cl.altura * melhor.k * parte };
}

function gerar(r, fontes) {
  const L = letraDo(r), avisos = [];
  if (!L) throw new ErroPlano('Digite o nome, ou a letra.');
  const fora = formaDeBase(r.forma, r.tamanho), dentro = inflar(fora, -r.borda), flor = bandeja(r) ? inflar(dentro, -FOLGA_COLA) : dentro;
  if (!flor.length || area(flor) < 60) throw new ErroPlano('Sobrou pouco espaço para a flor: aumente o tamanho ou diminua o contorno.');
  const macio = (alto, teto = 1) => (r.macia ? Math.min(teto, alto * 0.6) : 0);
  const feita = letraNaForma(linhaCentrada(fontes, r.grupos.letra, 'letra', L, 40, avisos), flor, 0.7 + macio(r.alturaFlor), r.tamanhoLetra / 100);
  if (!feita || feita.altura < 6) throw new ErroPlano('A letra não coube na forma: aumente o tamanho.');
  const letra = conferirTraco(feita.forma, r.engrossar, avisos);
  const a = r.furo === 'nenhum' ? { base: fora, furo: null } : porArgola(fora, { lugar: r.furo === 'meio' ? 0.5 : 0.2, rf: r.diametroFuro / 2, anel: r.anel });
  if (r.filFlor === r.filLetra) avisos.push('Flor e letra no mesmo filamento: a letra não vai aparecer em outra cor.');
  const nome = FLOR.rotulo(r), comum = { avisos, base: a.base, flor, letra, furo: a.furo, alturaLetra: feita.altura, detalhe: `letra com ${fmt(feita.altura)} mm` };
  const camadasDaFlor = (z) => [
    { nome: 'Flor', fil: r.filFlor, solidos: [camadaMacia(flor, z, z + r.alturaFlor, macio(r.alturaFlor))] },
    { nome: 'Letra', fil: r.filLetra, solidos: [camadaMacia(letra, z + r.alturaFlor, z + r.alturaFlor + r.alturaLetra, macio(r.alturaLetra))] },
  ];
  if (!bandeja(r)) {
    if (r.filBase === r.filFlor) avisos.push('Contorno e flor no mesmo filamento: o contorno não vai aparecer em outra cor.');
    return { ...montarPeca(`Flor ${nome}`, [{ nome: 'Contorno', fil: r.filBase, solidos: [camadaMacia(a.base, 0, r.base, r.macia ? 0.6 : 0)] }, ...camadasDaFlor(r.base)]), ...comum };
  }
  // a argola é baixa, como o chão: a beirada fica inteira em volta da flor
  const beirada = subtrair(fora, dentro), topo = FUNDO + r.funda, chao = a.base;
  const furoLivre = a.furo ? circulo(a.furo.x, a.furo.y, a.furo.r) : [];
  const pecaBandeja = montarPeca(`Bandeja ${nome}`, [{ nome: 'Bandeja', fil: r.filBase, fatias: [[chao, 0, FUNDO]], solidos: [camadaMacia(subtrair(beirada, furoLivre), FUNDO, topo, r.macia ? Math.min(0.6, r.borda * 0.25) : 0)] }]);
  const pecaFlor = montarPeca(`Flor ${nome}`, camadasDaFlor(0));
  const { largura, altura } = pecaBandeja.medidas;
  return {
    ...resultadoDasPecas([{ malha: pecaBandeja.malha, no: { z: 0 } }, { malha: pecaFlor.malha, no: { z: FUNDO } }], r.ver !== 'mesa'),
    medidas: { largura, altura, espessura: Math.max(topo, FUNDO + r.alturaFlor + r.alturaLetra) }, ...comum, beirada, dentro,
  };
}
