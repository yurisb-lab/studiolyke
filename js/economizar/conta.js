// Quantos gramas e quanto tempo a impressão gasta com um conjunto de ajustes, pelas medidas
// da peça (medir.js). É estimativa: o Bambu Studio dá o número certo depois de fatiar.
//
// Conferida com arquivos já fatiados: 9 placas do arco e as da abelha sem suporte ficam a até
// 10 % nos gramas; no tempo, a até uns 12 %. O suporte não entra na conta.

import { numero, valeNaPeca } from './ajustes.js';
import { INCLINACOES } from './medir.js';

const DENSIDADE = 1.24; // g/cm³
// tempo, acertado pela abelha fatiada no Bambu
const PREPARO = 380; // s por placa: aquecer, nivelar, limpar o bico
const POR_CAMADA = 3; // s: subir e viajar
const FREIO_PAREDE = 1.3; // curvas e quinas: o bico não anda sempre na velocidade cheia
const FREIO_MACICO = 2.5; // topo e fundo: linhas curtas, topo e ponte mais devagar

/** Os ajustes de uma peça, em números. */
export function ajustesDaPeca(cfg, objeto) {
  const v = (k, padrao) => numero(valeNaPeca(cfg, objeto, k), padrao);
  const camada = Math.max(0.04, v('layer_height', 0.2)), paredes = Math.max(0, v('wall_loops', 2));
  const largura = (k, padrao) => { const x = v(k, 0); return x >= 0.1 && x <= 2 ? x : padrao; };
  const fora = largura('outer_wall_line_width', 0.42), dentro = largura('inner_wall_line_width', 0.45);
  const casca = (lado, n) => { const c = v(`${lado}_shell_layers`, n); return c > 0 ? Math.max(c * camada, v(`${lado}_shell_thickness`, 0)) : 0; };
  return {
    camada, paredes, fora, dentro, parede: paredes ? fora + (paredes - 1) * dentro : 0,
    miolo: Math.min(1, Math.max(0, v('sparse_infill_density', 15) / 100)), padrao: valeNaPeca(cfg, objeto, 'sparse_infill_pattern') || 'grid',
    topo: casca('top', 5), fundo: casca('bottom', 3),
    vFora: v('outer_wall_speed', 200), vDentro: v('inner_wall_speed', 300), vMacico: v('internal_solid_infill_speed', 250), vMiolo: v('sparse_infill_speed', 270),
    purgaNoMiolo: v('flush_into_infill', 0) !== 0,
  };
}

/** O plástico de uma peça (mm³): { paredes, macico, miolo } e a parte do vão que leva miolo (fracao). */
export function plasticoDaPeca(o, aj) {
  let paredes = 0, vao = 0, macico = 0;
  for (let k = 0; k < o.area.length; k++) { const p = Math.min(o.area[k], o.contorno[k] * aj.parede); paredes += p * o.passo; vao += (o.area[k] - p) * o.passo; }
  // topo e fundo maciços: o que a parede já não cobre em cada inclinação
  for (let q = 0; q <= INCLINACOES; q++) {
    const z = q / INCLINACOES, h = Math.sqrt(1 - z * z);
    macico += o.cima[q] * Math.max(0, aj.topo * z - aj.parede * h) + o.baixo[q] * Math.max(0, aj.fundo * z - aj.parede * h);
  }
  macico = Math.min(macico, vao);
  return { paredes, macico, miolo: (vao - macico) * aj.miolo, fracao: vao > 0 ? (1 - macico / vao) * aj.miolo : 0 };
}

const chaveDaCamada = (h) => Number(h).toFixed(3);
export { chaveDaCamada };

/**
 * A conta inteira: { pecas (g), purga (g), torre (g), gramas, minutos, trocas }.
 * medidas: de analisar.js; estado: { cfg, objetos } (ajustes.js).
 */
export function calcular(medidas, { cfg, objetos }) {
  const dens = numero(cfg.filament_density, DENSIDADE) || DENSIDADE, vazao = numero(cfg.filament_max_volumetric_speed, 21) || 21;
  const minimo = numero(cfg.slow_down_layer_time, 6);
  const camadaGeral = numero(cfg.layer_height, 0.2), purga = medidas.purga[chaveDaCamada(camadaGeral)] || null;
  const vezes = purga ? numero(cfg.flush_multiplier, 1) / (medidas.multiplicador || 1) : 1;
  const r = { pecas: 0, purga: 0, torre: 0, gramas: 0, minutos: 0, trocas: 0 };
  for (const placa of medidas.placas) {
    const l = placa.objetos.map((io) => { const o = medidas.objetos[io], aj = ajustesDaPeca(cfg, objetos[io]); return { o, aj, p: plasticoDaPeca(o, aj) }; });
    if (!l.length) continue;
    for (const { p } of l) r.pecas += ((p.paredes + p.macico + p.miolo) * dens) / 1000;
    // tempo, em faixas de 0,5 mm de altura: a camada nunca é mais rápida que o mínimo para esfriar
    const alto = Math.max(...l.map((x) => x.o.altura)), n = Math.max(1, Math.ceil(alto / 0.5)), faixa = alto / n;
    let segundos = PREPARO;
    for (let i = 0; i < n; i++) {
      let trabalho = 0, camada = Infinity;
      for (const { o, aj, p } of l) {
        if ((i + 0.5) * faixa > o.altura) continue;
        const k = Math.min(o.area.length - 1, Math.floor(((i + 0.5) * faixa) / o.passo)), h = aj.camada;
        const cabe = (v, largura) => Math.max(5, Math.min(v, vazao / (largura * h)));
        const parede = Math.min(o.area[k], o.contorno[k] * aj.parede), linhas = aj.parede ? parede / aj.parede : 0;
        trabalho += FREIO_PAREDE * (aj.paredes ? linhas / cabe(aj.vFora, aj.fora) + ((aj.paredes - 1) * linhas) / cabe(aj.vDentro, aj.dentro) : 0);
        trabalho += (FREIO_MACICO * p.macico) / o.altura / 0.42 / cabe(aj.vMacico, 0.42);
        trabalho += ((o.area[k] - parede) * p.fracao) / 0.45 / cabe(aj.vMiolo, 0.45);
        camada = Math.min(camada, h);
      }
      if (camada < Infinity) segundos += (faixa / camada) * Math.max(minimo, POR_CAMADA + trabalho);
    }
    r.minutos += segundos / 60;
    const pg = purga && purga.find((x) => x.placa === placa.indice);
    if (!pg) continue;
    r.trocas += pg.trocas; r.minutos += pg.minutos;
    const torreLigada = numero(cfg.enable_prime_tower, 1) !== 0;
    if (torreLigada) r.torre += pg.torre;
    // a purga que vira miolo não vai para o lixo (o Bambu só faz isso com a torre ligada)
    const recebem = torreLigada ? l.filter((x) => x.aj.purgaNoMiolo) : [];
    let volume = 0;
    for (const s of pg.passos) {
      let cabe = 0;
      for (const { o, aj, p } of recebem) { const k = Math.floor(((s.k + 0.5) * camadaGeral) / o.passo); if (k < o.area.length) cabe += Math.max(0, o.area[k] - o.contorno[k] * aj.parede) * p.fracao * camadaGeral; }
      volume += Math.max(0, s.volume * vezes - cabe);
    }
    r.purga += (volume * dens) / 1000;
  }
  r.gramas = r.pecas + r.purga + r.torre;
  return r;
}
