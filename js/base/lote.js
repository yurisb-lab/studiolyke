// Lote de nomes (etapa 4.3a): uma lista de nomes vira peças iguais (mesma fonte, tamanho e
// cores), arrumadas nas placas da A1. Serve ao Balcão e à Personalização.
//
// O que fica aqui (sem tela, para os testes rodarem no Node):
//   nomesDoLote(texto)        a lista colada (um nome por linha) em nomes limpos
//   linhasDaLista(texto)      as linhas sem a data, a hora e o remetente do WhatsApp, sem
//                             traço e sem número na frente (os produtos planos também usam)
//   linhasDoNome(nome)        "Ana; 2026" = nome e segunda linha (etapa 4.3c)
//   arrumarEmPlacas(tamanhos) onde cada peça fica: prateleiras, da mais alta para a mais
//                             baixa e da mais comprida para a mais curta; o que não cabe
//                             vai para a próxima placa; cada placa fica centrada
//   montarMesa(pecas)         junta as malhas das peças numa só, já nas placas do Bambu
//                             (cada peça é um objeto, com o nome dela)
//   juntarLadoALado(pecas)    junta sem placa: a primeira em cima e as outras numa fila
//                             embaixo (o chaveiro e os pingentes dele, etapa 4.3b)
//   gramasDaMalha(malha)      estimativa de gramas por filamento, pelo volume
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { IMPRESSORA } from '../config.js';
import { origemPlaca } from './placas.js';
import { criarMalha, caixaDaMalha } from './malha.js';
import { volumeDe } from './extrudar.js';
import { filamentoDaParte } from './projeto.js';
import { SLOTS_AMS as SLOTS } from './filamentos-ams.js';
import { ajustesDaPurga, camadasDaPeca, gruposSemPurga } from './purga.js';

export const MAX_LETRAS = 40; // letras num nome
export const MAX_NOMES = 60; // nomes num lote (mais que isso: dividir em dois pedidos)
export const MARGEM_LOTE = 5; // mm da borda da mesa até a primeira peça
export const FOLGA_LOTE = 4; // mm entre uma peça e outra na placa

// estimativa de gramas pelo volume (o Bambu Studio dá o número exato depois de fatiar)
const DENSIDADE_PLA = 1.24; // g/cm³
const FATOR_CHEIO = 0.85; // peça fina sai quase cheia (paredes + 15% de enchimento): ajustar comparando com o Bambu

// "[10:32, 22/12/2026] Yuri: Bia" (computador), "[22/12/2026, 10:32:15] Yuri: Bia" (iPhone) e
// "22/12/2026 10:32 - Yuri: Bia" (conversa exportada)
const DATA = String.raw`\d{1,2}\/\d{1,2}(?:\/\d{2,4})?`;
const HORA = String.raw`\d{1,2}:\d{2}(?::\d{2})?(?:\s?[ap]\.?\s?m\.?)?`;
const QUANDO = String.raw`(?:${HORA},?\s+${DATA}|${DATA},?\s+(?:às\s+)?${HORA})`;
const WHATSAPP = new RegExp(String.raw`^(?:\[${QUANDO}\]\s*|${QUANDO}\s+[-–]\s+)(?:[^:]{1,60}:(?:\s+|$))?`, 'i');
const SEM_NOME = /^<[^<>]*>$|^(?:esta |essa )?mensagem (?:foi )?apagada|^você apagou esta mensagem|^(?:imagem|vídeo|áudio|figurinha|documento) (?:ocultad[oa]|omitid[oa])/i;
const INVISIVEIS = /[\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
const MARCADOR = /^(?:[•▪◦●‣·]\s*|[-–—*+]\s+)/;
const NUMERO = /^\d{1,3}(?:\s*[.)](?=\s*[^\s\d])|\s+[-–](?=\s)|[-–](?=\s))\s*/;

/** Uma linha da lista sem o que o WhatsApp e a numeração põem na frente do nome. */
function limparLinha(linha) {
  let l = linha.replace(INVISIVEIS, '').replace(/[\t\u00a0\u202f]+/g, ' ').trim();
  const cabecalho = WHATSAPP.exec(l);
  if (cabecalho) {
    l = l.slice(cabecalho[0].length).trim();
    if (SEM_NOME.test(l)) return '';
  }
  l = l.replace(MARCADOR, '').trim();
  return l.replace(NUMERO, '').trim();
}

/** As linhas da lista colada, limpas. Uma linha só com vírgulas é uma lista (virgulas = false: só se não tiver ";"). */
export function linhasDaLista(texto, { virgulas = true } = {}) {
  const linhas = String(texto || '').split(/\r?\n/).map(limparLinha).filter(Boolean);
  if (linhas.length === 1 && linhas[0].includes(',') && (virgulas || !linhas[0].includes(';'))) return linhas[0].split(',').map(limparLinha).filter(Boolean);
  return linhas;
}

/**
 * A lista colada em nomes: um por linha, sem linhas vazias e sem espaços sobrando.
 * Aceita também nomes separados por vírgula numa linha só ("Ana, João, Maria").
 * Devolve { nomes: [texto], cortados: quantos passaram do limite, longos: [nomes cortados no tamanho] }.
 */
export function nomesDoLote(texto) {
  const nomes = [];
  const longos = [];
  let cortados = 0;
  for (const l of linhasDaLista(texto)) {
    let n = l.replace(/\s+/g, ' ').trim();
    if (!n) continue;
    // "Ana; 2026": a segunda linha do chaveiro vem depois do ponto e vírgula (4.3c)
    const pv = n.indexOf(';');
    if (pv >= 0) {
      let [l1, l2] = [n.slice(0, pv).trim(), n.slice(pv + 1).replace(/;/g, ' ').trim()];
      if (!l1) continue;
      if (l1.length > MAX_LETRAS || l2.length > MAX_LETRAS) { longos.push(n); l1 = l1.slice(0, MAX_LETRAS).trim(); l2 = l2.slice(0, MAX_LETRAS).trim(); }
      n = `${l1}; ${l2}`.trim();
    } else if (n.length > MAX_LETRAS) { longos.push(n); n = n.slice(0, MAX_LETRAS).trim(); }
    if (nomes.length >= MAX_NOMES) { cortados++; continue; }
    nomes.push(n);
  }
  return { nomes, cortados, longos };
}

/**
 * As duas linhas de um nome do lote: "Ana; 2026" → { texto: 'Ana', texto2: '2026' }.
 * Sem ponto e vírgula, texto2 = null (vale a segunda linha comum a todos).
 */
export function linhasDoNome(nome) {
  const pv = nome.indexOf(';');
  if (pv < 0) return { texto: nome, texto2: null };
  return { texto: nome.slice(0, pv).trim(), texto2: nome.slice(pv + 1).trim() };
}

/** "Ana x3" → { nome: 'Ana', qtd: 3 }; "Ana x2; 2026" também vale. Sem "x3", um só. */
export function quantidadeDoNome(linha) {
  const m = /\s+[x×]\s?(\d{1,2})(?=\s*(?:;|$))/i.exec(linha);
  if (!m || !Number(m[1])) return { nome: linha, qtd: 1 };
  return { nome: (linha.slice(0, m.index) + linha.slice(m.index + m[0].length)).trim(), qtd: Math.min(50, Number(m[1])) };
}
/** A linha da lista com a quantidade (1 = sem o "x"). */
export function comQuantidade(nome, qtd) {
  const [antes, ...resto] = nome.split(';');
  return `${antes.trim()}${qtd > 1 ? ` x${qtd}` : ''}${resto.length ? `; ${resto.join(';').trim()}` : ''}`;
}

/** Avisos do lote: os iguais juntam os nomes ("Ana, Pedro: …"). itens: [{ nome, r: { avisos } ou { erro } }]. */
export function avisosPorNome(itens) {
  const porAviso = new Map();
  const juntar = (texto, nome) => { if (!porAviso.has(texto)) porAviso.set(texto, []); porAviso.get(texto).push(nome); };
  for (const x of itens) {
    if (x.r.erro) juntar(`ficou de fora: ${x.r.erro}`, x.nome);
    else for (const a of x.r.avisos) juntar(a, x.nome);
  }
  return [...porAviso].map(([t, quem]) => `${quem.length > 4 ? `${quem.slice(0, 4).join(', ')} e mais ${quem.length - 4}` : quem.join(', ')}: ${t}`);
}

/**
 * Arruma retângulos (as caixas das peças vistas de cima) nas placas da A1.
 * tamanhos: [{ largura, altura }] (mm).
 * Devolve { lugares: [{ placa, x, y }] (centro de cada peça, a partir do canto da placa),
 *           placas: quantas placas, grandes: [índices das peças maiores que a mesa] }.
 */
export function arrumarEmPlacas(tamanhos, { margem = MARGEM_LOTE, folga = FOLGA_LOTE } = {}) {
  const W = IMPRESSORA.mesaX - 2 * margem;
  const H = IMPRESSORA.mesaY - 2 * margem;
  const ordem = tamanhos.map((_, i) => i).sort((a, b) => (
    tamanhos[b].altura - tamanhos[a].altura || tamanhos[b].largura - tamanhos[a].largura || a - b
  ));
  const placas = []; // [{ prateleiras: [{ y, altura, x }], y }]
  const lugares = new Array(tamanhos.length);
  const grandes = [];
  const novaPlaca = () => { placas.push({ prateleiras: [], y: 0 }); return placas.length - 1; };
  for (const i of ordem) {
    const { largura: w, altura: h } = tamanhos[i];
    if (w > W + 1e-6 || h > H + 1e-6) {
      // maior que a mesa: vai sozinho para uma placa, no centro (o Bambu avisa)
      const ip = novaPlaca();
      placas[ip].y = Infinity;
      lugares[i] = { placa: ip, x0: 0, y0: 0, w, h, sozinho: true };
      grandes.push(i);
      continue;
    }
    let lugar = null;
    // primeiro, uma prateleira que já existe (em qualquer placa) com espaço
    for (let ip = 0; ip < placas.length && !lugar; ip++) {
      for (const pr of placas[ip].prateleiras) {
        if (h <= pr.altura + 1e-6 && pr.x + w <= W + 1e-6) {
          lugar = { placa: ip, x0: pr.x, y0: pr.y, w, h };
          pr.x += w + folga;
          break;
        }
      }
    }
    // depois, uma prateleira nova numa placa com altura sobrando
    for (let ip = 0; ip < placas.length && !lugar; ip++) {
      const pl = placas[ip];
      if (pl.y + h <= H + 1e-6) {
        pl.prateleiras.push({ y: pl.y, altura: h, x: w + folga });
        lugar = { placa: ip, x0: 0, y0: pl.y, w, h };
        pl.y += h + folga;
      }
    }
    if (!lugar) {
      const ip = novaPlaca();
      const pl = placas[ip];
      pl.prateleiras.push({ y: 0, altura: h, x: w + folga });
      lugar = { placa: ip, x0: 0, y0: 0, w, h };
      pl.y = h + folga;
    }
    lugares[i] = lugar;
  }
  // centra o que ficou em cada placa (a primeira prateleira em cima, como se lê)
  const saida = new Array(tamanhos.length);
  placas.forEach((_, ip) => {
    const minhas = [];
    lugares.forEach((l, i) => { if (l && l.placa === ip) minhas.push(i); });
    if (!minhas.length) return;
    if (minhas.length === 1 && lugares[minhas[0]].sozinho) {
      saida[minhas[0]] = { placa: ip, x: IMPRESSORA.mesaX / 2, y: IMPRESSORA.mesaY / 2 };
      return;
    }
    let x1 = 0, y1 = 0;
    for (const i of minhas) { x1 = Math.max(x1, lugares[i].x0 + lugares[i].w); y1 = Math.max(y1, lugares[i].y0 + lugares[i].h); }
    const ox = margem + (W - x1) / 2, oy = margem + (H - y1) / 2;
    for (const i of minhas) {
      const l = lugares[i];
      saida[i] = { placa: ip, x: ox + l.x0 + l.w / 2, y: IMPRESSORA.mesaY - (oy + l.y0 + l.h / 2) };
    }
  });
  return { lugares: saida, placas: Math.max(1, placas.length), grandes };
}

/** Cada peça sozinha no meio da placa dela (mesma saída de arrumarEmPlacas). */
function umaPorPlaca(tamanhos) {
  const sozinhas = tamanhos.map((t) => arrumarEmPlacas([t]));
  return {
    lugares: sozinhas.map((s, i) => ({ ...s.lugares[0], placa: i })),
    placas: tamanhos.length,
    grandes: tamanhos.map((_, i) => i).filter((i) => sozinhas[i].grandes.length),
  };
}

const tamanhosDe = (pecas) => pecas.map((p) => { const c = caixaDaMalha(p.malha); return { largura: c.max[0] - c.min[0], altura: c.max[1] - c.min[1] }; });
/** As peças que trocam de cor nas mesmas alturas, juntas: [[índices]]. */
const gruposDaMesa = (pecas, aj = ajustesDaPurga(null)) => gruposSemPurga(pecas.map((p) => camadasDaPeca(p.malha, aj)), aj);

/** Quantas placas dá com cada combinação na sua: { placas, grupos: [{ quais: [índices], placas }] }. */
export function placasPorCor(pecas, aj) {
  const tamanhos = tamanhosDe(pecas), grupos = gruposDaMesa(pecas, aj).map((quais) => ({ quais, placas: arrumarEmPlacas(quais.map((i) => tamanhos[i])).placas }));
  return { placas: grupos.reduce((s, g) => s + g.placas, 0), grupos };
}

/** Cada grupo de peças ([[índices]]) nas placas dele (mesma saída de arrumarEmPlacas, com o grupo de cada placa). */
function porGrupos(pecas, tamanhos, grupos) {
  const saida = { lugares: new Array(pecas.length), placas: 0, grandes: [], combinacoes: grupos.length, doGrupo: [] };
  for (const [g, quais] of grupos.entries()) {
    if (!quais.length) continue;
    const a = arrumarEmPlacas(quais.map((i) => tamanhos[i]));
    a.lugares.forEach((l, j) => { saida.lugares[quais[j]] = { ...l, placa: l.placa + saida.placas }; });
    saida.grandes.push(...a.grandes.map((j) => quais[j]));
    saida.placas += a.placas;
    for (let k = 0; k < a.placas; k++) saida.doGrupo.push(g);
  }
  return saida;
}

/**
 * Junta as peças (cada uma uma malha com um objeto, como gerarChaveiro devolve) numa malha
 * só, arrumada nas placas da A1: cada objeto ganha a posição dele na placa (como os 3MF
 * do Bambu) e as placas listam os objetos.
 * pecas: [{ malha, nome? }] (nome troca o nome do objeto).
 * separadas: cada peça na sua placa (peças altas de cores diferentes na mesma placa fariam
 * o AMS trocar de filamento em toda camada).
 * porCor: divide a placa só quem troca de cor nas mesmas alturas (etapas 4.7d e 4.12a): nenhuma
 * placa troca mais do que a peça mais cara dela sozinha. Devolve também quantas combinações são.
 * bandejas: [[índices]], as bandejas que a pessoa montou: cada uma começa numa placa, e o que não
 * cabe segue na próxima; nomes: o nome de cada bandeja (vai na placa do Bambu).
 * lugares: a placa e o meio de cada peça, na ordem em que vieram; doGrupo: de que bandeja é cada placa.
 */
export function montarMesa(pecas, { separadas = false, porCor = false, bandejas = null, nomes = [] } = {}) {
  const caixas = pecas.map((p) => caixaDaMalha(p.malha));
  const tamanhos = caixas.map((c) => ({ largura: c.max[0] - c.min[0], altura: c.max[1] - c.min[1] }));
  const { lugares, placas: nPlacas, grandes, combinacoes = 1, doGrupo = [] } = bandejas ? porGrupos(pecas, tamanhos, bandejas) : separadas ? umaPorPlaca(tamanhos) : porCor ? porGrupos(pecas, tamanhos, gruposDaMesa(pecas)) : arrumarEmPlacas(tamanhos);
  let nv = 0, nt = 0;
  for (const p of pecas) { nv += p.malha.posicoes.length / 3; nt += p.malha.indices.length / 3; }
  const posicoes = new Float32Array(nv * 3);
  const indices = new Uint32Array(nt * 3);
  const objetos = [];
  const placas = Array.from({ length: nPlacas }, (_, i) => ({ id: i + 1, nome: nomes[doGrupo[i]] || '', bloqueada: false, objetos: [], config: [] }));
  let v0 = 0, t0 = 0;
  pecas.forEach((p, k) => {
    const m = p.malha, c = caixas[k], l = lugares[k];
    const o = origemPlaca(l.placa, nPlacas);
    const cx = o[0] + l.x, cy = o[1] + l.y;
    const dx = cx - (c.min[0] + c.max[0]) / 2, dy = cy - (c.min[1] + c.max[1]) / 2, dz = -c.min[2];
    const pos = m.posicoes;
    for (let i = 0; i < pos.length; i += 3) {
      posicoes[v0 * 3 + i] = pos[i] + dx;
      posicoes[v0 * 3 + i + 1] = pos[i + 1] + dy;
      posicoes[v0 * 3 + i + 2] = pos[i + 2] + dz;
    }
    const idx = m.indices;
    for (let i = 0; i < idx.length; i++) indices[t0 * 3 + i] = idx[i] + v0;
    for (const ob of m.objetos) {
      const io = objetos.length;
      objetos.push({
        ...ob,
        nome: p.nome || ob.nome,
        // (o ajuste de impressão da peça vai só nela, como em "Objetos" no Bambu Studio)
        ...(p.ajustes ? { config: [...(ob.config || []), ...Object.entries(p.ajustes).map(([k, v]) => [k, String(Array.isArray(v) ? v[0] : v)])] } : {}),
        primeiroTriangulo: ob.primeiroTriangulo + t0,
        matriz: [1, 0, 0, 0, 1, 0, 0, 0, 1, cx, cy, 0],
        partes: ob.partes.map((pt) => ({ ...pt, primeiroTriangulo: pt.primeiroTriangulo + t0, primeiroVertice: 0, numVertices: 0 })),
      });
      placas[l.placa].objetos.push(io);
    }
    v0 += pos.length / 3;
    t0 += idx.length / 3;
  });
  const malha = criarMalha({ posicoes, indices, objetos });
  malha.placas = placas;
  malha.filamentos = SLOTS.map((s) => ({ cor: s.cor, tipo: 'PLA', perfil: '', marca: '', novo: true, definido: true }));
  malha.nome = pecas.length === 1 ? objetos[0].nome : `Lote de ${pecas.length}`;
  juntarPinturas(malha, pecas);
  return { malha, placas: nPlacas, grandes, combinacoes, lugares, doGrupo };
}

/** A pintura (de cor, de suporte e costura) das peças que vieram pintadas, uma atrás da outra. */
function juntarPinturas(malha, pecas) {
  for (const [campo, dados] of [['pinturaCor', 'codigos'], ['pinturaOutros', 'atributos']]) {
    if (!pecas.some((p) => p.malha[campo])) continue;
    const inicio = new Uint32Array(malha.indices.length / 3 + 1), tudo = new Uint8Array(pecas.reduce((s, p) => s + (p.malha[campo] ? p.malha[campo][dados].length : 0), 0));
    let t = 0, n = 0;
    for (const { malha: m } of pecas) {
      const x = m[campo], q = m.indices.length / 3;
      for (let k = 0; k < q; k++) inicio[t + k] = n + (x ? x.inicio[k] : 0);
      if (x) { tudo.set(x[dados], n); n += x[dados].length; }
      t += q;
    }
    inicio[t] = n;
    malha[campo] = { inicio, [dados]: tudo };
  }
}

/**
 * Junta as peças sem pôr nas placas: a primeira (o chaveiro) fica onde está e as outras
 * (os pingentes) numa fila centrada embaixo dela. Os objetos ficam sem posição: o 3MF
 * leva o conjunto para o centro da placa 1, como um chaveiro sozinho.
 */
export function juntarLadoALado(pecas, folga = FOLGA_LOTE) {
  const caixas = pecas.map((p) => caixaDaMalha(p.malha));
  const c0 = caixas[0];
  const resto = caixas.slice(1);
  const largura = resto.reduce((s, c) => s + (c.max[0] - c.min[0]), 0) + folga * Math.max(0, resto.length - 1);
  const alta = resto.reduce((s, c) => Math.max(s, c.max[1] - c.min[1]), 0);
  let x = (c0.min[0] + c0.max[0]) / 2 - largura / 2;
  const yFila = c0.min[1] - folga - alta / 2;
  const destinos = [[0, 0, -c0.min[2]]];
  for (const c of resto) {
    const w = c.max[0] - c.min[0];
    destinos.push([x + w / 2 - (c.min[0] + c.max[0]) / 2, yFila - (c.min[1] + c.max[1]) / 2, -c.min[2]]);
    x += w + folga;
  }
  let nv = 0, nt = 0;
  for (const p of pecas) { nv += p.malha.posicoes.length / 3; nt += p.malha.indices.length / 3; }
  const posicoes = new Float32Array(nv * 3);
  const indices = new Uint32Array(nt * 3);
  const objetos = [];
  let v0 = 0, t0 = 0;
  pecas.forEach((p, k) => {
    const [dx, dy, dz] = destinos[k];
    const pos = p.malha.posicoes, idx = p.malha.indices;
    for (let i = 0; i < pos.length; i += 3) {
      posicoes[v0 * 3 + i] = pos[i] + dx;
      posicoes[v0 * 3 + i + 1] = pos[i + 1] + dy;
      posicoes[v0 * 3 + i + 2] = pos[i + 2] + dz;
    }
    for (let i = 0; i < idx.length; i++) indices[t0 * 3 + i] = idx[i] + v0;
    for (const ob of p.malha.objetos) {
      objetos.push({
        ...ob,
        nome: p.nome || ob.nome,
        primeiroTriangulo: ob.primeiroTriangulo + t0,
        matriz: null,
        partes: ob.partes.map((pt) => ({ ...pt, primeiroTriangulo: pt.primeiroTriangulo + t0, primeiroVertice: 0, numVertices: 0 })),
      });
    }
    v0 += pos.length / 3;
    t0 += idx.length / 3;
  });
  const malha = criarMalha({ posicoes, indices, objetos });
  malha.filamentos = SLOTS.map((s) => ({ cor: s.cor, tipo: 'PLA', perfil: '', marca: '', novo: true, definido: true }));
  malha.nome = objetos[0].nome;
  return malha;
}

const CASCA = 0.9; // mm: as duas paredes de 0,42 (o topo e o fundo ficam perto disso)

/** A área de fora da parte (mm²): os lados, e o fundo duas vezes (o topo tem a mesma sombra do fundo). */
function areaDe({ posicoes: p, indices: ix }, parte) {
  const de = parte.primeiroTriangulo * 3, ate = de + parte.numTriangulos * 3;
  let s = 0, baixo = Infinity;
  for (let k = de; k < ate; k++) baixo = Math.min(baixo, p[ix[k] * 3 + 2]);
  for (let k = de; k < ate; k += 3) {
    const [a, b, c] = [0, 1, 2].map((e) => ix[k + e] * 3), u = [0, 1, 2].map((e) => p[b + e] - p[a + e]), v = [0, 1, 2].map((e) => p[c + e] - p[a + e]);
    const x = u[1] * v[2] - u[2] * v[1], y = u[2] * v[0] - u[0] * v[2], z = u[0] * v[1] - u[1] * v[0], t = Math.hypot(x, y, z) / 2;
    if (Math.abs(z) / 2 < t * 0.999) s += t; // (deitados no meio da altura são emendas de camada, não contam)
    else if (z < 0 && p[a + 2] < baixo + 1e-3) s += 2 * t;
  }
  return s;
}

/**
 * Estimativa de gramas por filamento, pelo volume das partes (PLA, quase cheio).
 * recheio (0 a 1): peça grossa não sai cheia; conta a casca de fora e o recheio por dentro.
 * Devolve { total, porFilamento: { 1: g, 4: g, … } }.
 */
export function gramasDaMalha(malha, { recheio = null } = {}) {
  const porFilamento = {};
  let total = 0;
  for (const o of malha.objetos) {
    for (const p of o.partes) {
      const cm3 = volumeDe(malha.posicoes, malha.indices, p.primeiroTriangulo, p.primeiroTriangulo + p.numTriangulos) / 1000;
      let cheio = FATOR_CHEIO;
      if (recheio != null && cm3 > 0) {
        const casca = Math.min(1, (areaDe(malha, p) * CASCA) / 1000 / cm3);
        cheio = casca + (1 - casca) * recheio;
      }
      const g = Math.max(0, cm3) * DENSIDADE_PLA * cheio;
      const f = filamentoDaParte(p, o);
      porFilamento[f] = (porFilamento[f] || 0) + g;
      total += g;
    }
  }
  return { total, porFilamento };
}
