// O que o corte do boneco (7.1b) tem de próprio (o resto é o corte por planos, cortar.js):
// fundir as peças que se atravessam na junta, escolher o conector pelo tamanho dela e dizer
// de que lado fica cada casca que o corte não toca (a bota, a luva, o olho).

import { coord } from './recortar.js';
import { escolherConectores, escolherBola } from './conectores.js';
import { escolherDobradica, filamentoDaDobradica } from './dobradica.js';
import { distanciaABorda, naRegiao } from '../nucleo/encaixes.js';
import { distanciaPontoTriangulo } from '../nucleo/selecao.js';
import { acharJunta, seAtravessam } from '../nucleo/boneco-junta.js';
import { fundirMalha, ErroFundir } from './fundir.js';
import { filamentoDaParte } from '../../base/projeto.js';
import { temBiblioteca } from '../../base/bibliotecas.js';
import { PINO_PADRAO, BISCOITO_PADRAO, BISCOITO_NORMAL, FOLGA, PAREDE, BOLA_PESCOCO } from '../padroes.js';

/** Conector de cada junta: 'auto' escolhe pelo tamanho. */
export const CONECTORES_DA_JUNTA = Object.freeze(['auto', 'biscoito', 'pinos', 'pino', 'fio', 'bola', 'ombro', 'dobradica', 'nenhum']);
export const LARGURA_BISCOITO = 25; // mm: junta mais larga que isto (cintura, pescoço grosso) leva biscoito
const FUNDIR_ATE = 8e5; // triângulos
const PERTO = 1; // mm: casca a menos disso encosta
const CASCAS_EXATAS = 40; // as maiores; o resto (farelo) vai pela caixa

const caixaVazia = () => ({ min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });
const cresce = (c, e, x) => { if (x < c.min[e]) c.min[e] = x; if (x > c.max[e]) c.max[e] = x; };
const cruzam = (a, b, folga) => [0, 1, 2].every((e) => a.min[e] <= b.max[e] + folga && b.min[e] <= a.max[e] + folga);

/** O objeto (dos que servem) que tem a junta mais perto do ponto: { objeto, junta } ou null. */
export function objetoDaJunta(m, plano, ponto, serve) {
  let melhor = null;
  for (const o of m.objetos) {
    if (!serve(o)) continue;
    const junta = acharJunta(m, o, plano, ponto);
    if (junta && (!melhor || junta.dist < melhor.junta.dist)) melhor = { objeto: o, junta };
  }
  return melhor;
}

/**
 * Peças entrando umas nas outras, ou encostadas e do mesmo filamento (o Tripo entrega assim):
 * o furo precisa atravessar as duas. De cores diferentes (incrustação), ficam separadas.
 */
function precisaFundir({ objeto, junta }) {
  if (seAtravessam(junta)) return true;
  const [a, ...outras] = junta.partes;
  if (objeto.numTriangulos > FUNDIR_ATE) return false; // só encostadas: não vale a memória no PC de 4 GB
  return outras.some((x) => x.area > 0.05 * junta.area && filamentoDaParte(x.parte, objeto) === filamentoDaParte(a.parte, objeto));
}

/**
 * Funde num corpo só cada objeto com peças que se atravessam em alguma junta (senão uma
 * taparia o furo da outra). Muda m; devolve quantos fundiu.
 */
export function fundirParaCortar(m, cortes, serve, avisos) {
  const quais = new Map(); // objeto → as partes que entram (índices)
  for (const { plano, ponto } of cortes) {
    const a = objetoDaJunta(m, plano, ponto, serve);
    if (!a || !precisaFundir(a)) continue;
    const { objeto, junta } = a, partes = quais.get(objeto) || new Set(), fil = filamentoDaParte(junta.principal, objeto);
    // as da cor do corpo; as de outra (o olho incrustado) só se estiverem na junta
    const naJunta = seAtravessam(junta) ? new Set(junta.partes.filter((x) => x.area > 0.05 * junta.area).map((x) => x.parte)) : new Set();
    objeto.partes.forEach((x, i) => { if (filamentoDaParte(x, objeto) === fil || naJunta.has(x)) partes.add(i); });
    quais.set(objeto, partes);
  }
  let n = 0;
  for (const [alvo, partes] of quais) {
    const io = m.objetos.indexOf(alvo);
    try {
      if (!temBiblioteca('manifold')) throw new ErroFundir('uma parte do app não carregou, sem internet na primeira vez');
      const c = { ...m, objetos: m.objetos.map((o) => ({ ...o, partes: o.partes.map((x) => ({ ...x })) })), arquivo3mf: m.arquivo3mf ? { ...m.arquivo3mf } : m.arquivo3mf };
      fundirMalha(c, { modo: 'uniao', cores: false }, { somente: io, quais: partes });
      if (c.objetos.length !== m.objetos.length) throw new ErroFundir('a malha está muito quebrada');
      for (const k of ['posicoes', 'indices', 'objetos', 'placas', 'pinturaCor', 'pinturaOutros', 'corSuave']) m[k] = c[k];
      n++;
      avisos.push(`"${alvo.nome}" vinha em peças que se encontram bem nas juntas: fundi num corpo só antes de cortar, para o encaixe não ficar tapado.`);
    } catch (e) {
      if (!(e instanceof ErroFundir)) throw e;
      avisos.push(`"${alvo.nome}" tem peças que se encontram nas juntas e não deu para fundir (${e.message}): algum furo pode ficar tapado. Use "Consertar" (conserto forte) e divida de novo.`);
    }
  }
  return n;
}

/** Só os triângulos em volta da junta (até "fundo" mm do plano): as contas dos furos ficam rápidas. */
function peleDaJunta(trab, { n, off, base: { u, v } }, L, R, fundo) {
  const cx = [Infinity, Infinity, -Infinity, -Infinity], xy = R.fora.xy, r = [];
  for (let i = 0; i < xy.length; i += 2) { cx[0] = Math.min(cx[0], xy[i]); cx[1] = Math.min(cx[1], xy[i + 1]); cx[2] = Math.max(cx[2], xy[i]); cx[3] = Math.max(cx[3], xy[i + 1]); }
  const eixos = [[u, cx[0], cx[2]], [v, cx[1], cx[3]], [n, off - fundo, off + fundo]];
  for (let i = 0; i < L.length; i += 3) {
    if (eixos.every(([d, lo, hi]) => {
      let a = Infinity, b = -Infinity;
      for (let k = 0; k < 3; k++) { const w = L[i + k], q = coord(trab, w, 0) * d[0] + coord(trab, w, 1) * d[1] + coord(trab, w, 2) * d[2]; if (q < a) a = q; if (q > b) b = q; }
      return a <= hi && b >= lo;
    })) r.push(L[i], L[i + 1], L[i + 2]);
  }
  return Uint32Array.from(r);
}

/** Maior círculo que cabe na região: o diâmetro (a largura da junta no lugar mais grosso). */
export function larguraDaRegiao(R) {
  const xy = R.fora.xy;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < xy.length; i += 2) { x0 = Math.min(x0, xy[i]); x1 = Math.max(x1, xy[i]); y0 = Math.min(y0, xy[i + 1]); y1 = Math.max(y1, xy[i + 1]); }
  const N = 24;
  let d = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = x0 + ((i + 0.5) / N) * (x1 - x0), y = y0 + ((j + 0.5) / N) * (y1 - y0);
    if (naRegiao(R, x, y)) d = Math.max(d, distanciaABorda(R, x, y));
  }
  return 2 * d;
}

/**
 * Os conectores de uma junta. tipo: 'auto' (grossa: biscoito; média: 2 pinos, que não giram;
 * fina: 1 pino), 'biscoito', 'pinos' (2), 'pino' (1), 'fio' (de filamento), 'bola' (7.1d: a
 * junta do pescoço, com a haste no corpo e o encaixe na cabeça) ou 'nenhum'.
 * 'ombro' (7.5): a bola num braço, do tamanho que couber; 'dobradica' (7.5): dobra para "dobra".
 * chato (7.1c): para onde olha o lado chato dos pinos ([x, y, z]); sem ele (receita antiga),
 * pino redondo. fio: onde não cabe nenhum pino, tenta o de filamento.
 * medidas: { biscoito, pino } da receita (folga e tamanhos).
 */
export function conectoresDaJunta(trab, geo, L, regMenos, regMais, { tipo = 'auto', biscoito, pino, folga = FOLGA, chato = null, fio = false, dobra = null, dois = false, entrada = null }, nome, avisos) {
  if (tipo === 'nenhum') return [];
  const maior = regMenos.reduce((a, b) => (Math.abs(b.fora.area) > Math.abs(a.fora.area) ? b : a)), regs = [maior];
  const noPlano = (d) => chato.reduce((s, x, e) => s + x * d[e], 0);
  const giro = Array.isArray(chato) ? { chato: Math.atan2(noPlano(geo.base.v), noPlano(geo.base.u)) } : {};
  const P = { ...PINO_PADRAO, folga, ...(pino || {}), ...giro }, B = { ...BISCOITO_PADRAO, folga, ...(biscoito || {}) };
  const pele = peleDaJunta(trab, geo, L, maior, Math.max(P.comprimento, 12, 2 * BOLA_PESCOCO.pe) + 4);
  if (tipo === 'bola') {
    const b = escolherBola(trab, geo, pele, regs, regMais, P.folga);
    if (b) return [b];
    avisos.push(`Em "${nome}" a bola do pescoço não coube (precisa de uns 11 mm de largura e 9 mm de fundo dos dois lados): usei pino.`);
  }
  if (tipo === 'ombro') {
    const b = escolherBola(trab, geo, pele, regs, regMais, P.folga, true);
    if (b) return [b];
    avisos.push(`Em "${nome}" a bola não coube (precisa de uns 8,5 mm de largura): usei pino, e a parte não mexe.`);
  }
  if (tipo === 'dobradica') {
    const d = escolherDobradica(trab, geo, pele, regs, regMais, { folga: P.folga, dobra, dois, entrada });
    if (d) return [d];
    avisos.push(`Em "${nome}" a dobradiça não coube (precisa de uns 7 × 7 mm): usei pino, e a parte não mexe.`);
  }
  const tenta = (op) => escolherConectores(trab, geo, pele, regs, regMais, op, nome, []);
  const pinos = (quantos) => {
    if (quantos === 2) { const r = tenta({ pino: { ...P, quantos: 2, insistir: true } }); if (r.length) return r; }
    return tenta({ pino: { ...P, quantos: 1, insistir: true } });
  };
  const deFio = () => {
    const F = { folga: P.folga, fio: true, insistir: true }, r = tenta({ pino: { ...F, quantos: 2 } });
    return r.length ? r : tenta({ pino: { ...F, quantos: 1 } });
  };
  if (tipo === 'fio') return deFio();
  const largura = larguraDaRegiao(maior);
  if (tipo === 'biscoito' || (tipo === 'auto' && largura >= LARGURA_BISCOITO)) {
    const r = tenta({ biscoito: B, pino: { ...P, quantos: 2 } }).filter((c) => c.tipo === 'biscoito');
    if (r.length && (tipo === 'biscoito' || r[0].C >= BISCOITO_NORMAL)) return r;
    if (tipo === 'biscoito') avisos.push(`Em "${nome}" o biscoito não coube: usei pino.`);
  }
  const r = pinos(tipo === 'pino' ? 1 : 2);
  return r.length || !fio ? r : deFio();
}

/** Os avisos dos pinos, juntando as partes: juntas = [{ nome, cortou, tipo, conectores (quantos), gira, fio: [mm] }]. */
export function avisosDasJuntas(juntas) {
  const cortadas = juntas.filter((j) => j.cortou), nomes = (l) => l.map((j) => j.nome).join(', ');
  const semPino = cortadas.filter((j) => j.tipo !== 'nenhum' && !j.conectores), um = cortadas.filter((j) => j.gira && (j.tipo !== 'pino' || (j.fio && j.fio.length))), fio = cortadas.filter((j) => j.fio && j.fio.length), r = [];
  if (semPino.length) r.push(`Não coube pino em: ${nomes(semPino)} (junta fina demais, ou com pouco fundo: o furo precisa de ${PAREDE.toLocaleString('pt-BR')} mm de parede). Sai só para colar.`);
  if (um.length) r.push(`Só coube 1 pino em: ${nomes(um)}. A parte ainda gira no pino: acerte a posição antes de a cola secar.`);
  if (fio.length) r.push(`Pino de filamento em: ${fio.map((j) => `${j.nome} (${j.fio.length === 1 ? '1 pedaço' : `${j.fio.length} pedaços`} de ${j.fio[0].toLocaleString('pt-BR')} mm)`).join(', ')}. Ali não cabe pino impresso, ou você escolheu assim: corte os pedaços do próprio filamento de 1,75 mm e cole nos furos.`);
  const mexe = cortadas.filter((j) => j.membro), dobra = cortadas.filter((j) => j.dobradica);
  if (mexe.length) r.push(`Bola em: ${nomes(mexe)}. Imprima as bolas em pé, com 100% de preenchimento e borda (brim). Cole só a haste no corpo; a parte entra com um clique e gira.`);
  if (dobra.length) r.push(`Dobradiça em: ${dobra.map((j) => `${j.nome} (${filamentoDaDobradica(j.dobradica).toLocaleString('pt-BR')} mm)`).join(', ')}. Junte as duas partes, enfie pelo furinho do lado um pedaço de filamento de 1,75 mm desse tamanho e pingue cola só na entrada. Medidas ainda em teste: imprima antes a dobradiça de teste (Encaixar › Placa de teste).`);
  const bola = cortadas.filter((j) => j.bola);
  if (bola.length) r.push(`Bola no pescoço em: ${nomes(bola)}. Imprima a bola em pé, com 100% de preenchimento e borda (brim); cole só a haste no corpo e encaixe a cabeça com um clique, sem cola. Medidas ainda em teste: confira antes a coluna boa da placa de folga.`);
  return r;
}

/**
 * Cascas que o corte não tocou: cada uma vai com o lado em que encosta (a bota com a perna, o
 * olho com o corpo). pedacos: [{ L, nL, lab (Int8: ±1 = lado, 0 = solta, 2 = no contorno),
 * viz }]; lado: o da parte que sai. Preenche os lab.
 */
export function repartirCascas(trab, geo, pedacos, lado) {
  const { n, off } = geo;
  const caixaDe = (L, tris) => { const c = caixaVazia(); for (const i of tris) for (let k = 0; k < 3; k++) for (let e = 0; e < 3; e++) cresce(c, e, coord(trab, L[i * 3 + k], e)); return c; };
  const grupos = []; // { q, tris, caixa, s }: o que já tem lado
  let soltas = [];
  for (const q of pedacos) {
    const de = { 1: [], '-1': [] }, fila = [];
    for (let i = 0; i < q.nL; i++) {
      if (q.lab[i] === 1 || q.lab[i] === -1) de[q.lab[i]].push(i);
      else if (q.lab[i] === 2) for (let k = 0; k < 3; k++) { // no contorno: conta para o lado de cada ponta
        const v = q.L[i * 3 + k], d = coord(trab, v, 0) * n[0] + coord(trab, v, 1) * n[1] + coord(trab, v, 2) * n[2] - off, l = de[d > 0 ? 1 : -1];
        if (l[l.length - 1] !== i) l.push(i);
      }
    }
    for (const s of [1, -1]) if (de[s].length) grupos.push({ q, tris: de[s], caixa: caixaDe(q.L, de[s]), s });
    const visto = new Uint8Array(q.nL);
    for (let i0 = 0; i0 < q.nL; i0++) {
      if (q.lab[i0] || visto[i0]) continue;
      fila.length = 0; fila.push(i0); visto[i0] = 1;
      for (let k = 0; k < fila.length; k++) for (let e = 0; e < 3; e++) { const w = q.viz[fila[k] * 3 + e]; if (w >= 0 && !q.lab[w] && !visto[w]) { visto[w] = 1; fila.push(w); } }
      const tris = Int32Array.from(fila);
      soltas.push({ q, tris, caixa: caixaDe(q.L, tris) });
    }
  }
  const dar = (c, s, entra = true) => { c.s = s; for (const i of c.tris) c.q.lab[i] = s; if (entra) grupos.push(c); };
  const tamanho = (c) => Math.hypot(...[0, 1, 2].map((e) => c.caixa.max[e] - c.caixa.min[e]));
  // só pode ir com a parte que sai o que está do lado dela no plano
  soltas = soltas.filter((c) => {
    const d = [0, 1, 2].reduce((a, e) => a + ((c.caixa.min[e] + c.caixa.max[e]) / 2) * n[e], 0) - off;
    if (d * lado > 0) return true;
    dar(c, -lado, tamanho(c) > 2);
    return false;
  }).sort((a, b) => tamanho(b) - tamanho(a));
  const exatas = soltas.slice(0, CASCAS_EXATAS), farelo = soltas.slice(CASCAS_EXATAS);
  // de perto para longe: a mão encosta no braço, o anel na mão
  for (let andou = true; andou;) {
    andou = false;
    for (const c of exatas) {
      if (c.s) continue;
      const s = ladoMaisPerto(trab, c, grupos);
      if (s) { dar(c, s); andou = true; }
    }
  }
  const caixa = caixaVazia();
  for (const g of grupos) if (g.s === lado) for (let e = 0; e < 3; e++) { cresce(caixa, e, g.caixa.min[e]); cresce(caixa, e, g.caixa.max[e]); }
  for (const c of [...exatas, ...farelo]) {
    if (c.s) continue;
    const dentro = [0, 1, 2].every((e) => { const x = (c.caixa.min[e] + c.caixa.max[e]) / 2; return x >= caixa.min[e] - 0.5 && x <= caixa.max[e] + 0.5; });
    dar(c, dentro ? lado : -lado, false);
  }
}

/** De que lado são os triângulos em que a casca encosta (0 = em nenhum ainda). */
function ladoMaisPerto(trab, c, grupos) {
  const perto = { 1: [], '-1': [] };
  for (c.vistos = c.vistos || 0; c.vistos < grupos.length; c.vistos++) { // (os de antes não encostam)
    const g = grupos[c.vistos];
    if (!cruzam(c.caixa, g.caixa, PERTO)) continue;
    const L = g.q.L;
    for (const i of g.tris) {
      let fora = false;
      for (let e = 0; e < 3 && !fora; e++) {
        const a = coord(trab, L[i * 3], e), b = coord(trab, L[i * 3 + 1], e), d = coord(trab, L[i * 3 + 2], e);
        if (Math.min(a, b, d) > c.caixa.max[e] + PERTO || Math.max(a, b, d) < c.caixa.min[e] - PERTO) fora = true;
      }
      if (!fora) for (let k = 0; k < 3; k++) for (let e = 0; e < 3; e++) perto[g.s].push(coord(trab, L[i * 3 + k], e));
    }
  }
  const nA = perto[1].length, nB = perto[-1].length;
  if (!nA && !nB) return 0;
  if (!nA || !nB) return nA ? 1 : -1;
  // encosta (ou quase) nos dois: vale o lado mais perto da maioria dos pontos
  const quantos = Math.max(8, Math.min(60, Math.floor(3e7 / (nA + nB)))), passo = Math.max(1, Math.floor(c.tris.length / quantos));
  const dist = (l, p) => { let m = Infinity; for (let i = 0; i < l.length; i += 9) { const d = distanciaPontoTriangulo(p, l[i], l[i + 1], l[i + 2], l[i + 3], l[i + 4], l[i + 5], l[i + 6], l[i + 7], l[i + 8]); if (d < m) m = d; } return m; };
  let voto = 0;
  for (let k = 0; k < c.tris.length; k += passo) {
    const v = c.q.L[c.tris[k] * 3], p = [coord(trab, v, 0), coord(trab, v, 1), coord(trab, v, 2)];
    voto += Math.sign(dist(perto[-1], p) - dist(perto[1], p));
  }
  return voto >= 0 ? 1 : -1;
}

