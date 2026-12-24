// Corte curvo (7.4): a peça cortada na linha que a pessoa riscou.
//
// É um jeito da operação "cortar" (cortar.js), então nomes, placas, tamanho mudado depois e
// histórico são os mesmos. Receita:
//   curva: { linha: [[x, y]…], frente: [x, y, z] } — a linha no plano de quem riscou (ver
//          nucleo/risco.js); planos[0] tem a origem e a normal, que é a direção de encaixar.
//   pino:  { diametro, comprimento, quantos: 'auto' | 1 | 2, folga } ou null (só cola)
//
//   1. o lado de baixo da linha vira um prisma; uma parte é a peça dentro dele, a outra é o
//      resto. As duas ficam com a mesma face curva, sem folga onde elas se apertam e com a
//      folga do perfil nas paredes de lado (senão a curva não entra);
//   2. a linha só corta onde foi riscada: o que o prolongamento dela separou sem querer
//      (a perna, embaixo do braço) volta para o lugar;
//   3. os pinos vão na direção de encaixar, os dois mais longe um do outro que couberem com
//      1,2 mm de parede. Onde nenhum cabe, vai o pino de filamento.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { biblioteca, temBiblioteca } from '../../base/bibliotecas.js';
import { corSimples } from '../../base/pintura.js';
import { analisar } from '../../base/io/pintura-bambu.js';
import { filamentoDaParte } from '../../base/projeto.js';
import { criarContexto } from '../nucleo/selecao.js';
import { eixosDoCorte, prolongar, ladoDaLinha, distanciaALinha, voltaParaTras, simplificar } from '../nucleo/risco.js';
import { coord, triangulosDaParte, ErroRecorte } from './recortar.js';
import { paraManifold, deVolta, matrizDe, ErroBooleana } from './booleana.js';
import { cilindro, volumeJunto } from './pinos-recorte.js';
import { criarSolto } from './conectores.js';
import { FOLGA, PAREDE, COLA, CHANFRO, PINO_PADRAO, DIAMETRO_MINIMO, FIO, COMPRIMENTOS_FIO } from '../padroes.js';

const TOCA = 0.5; // mm²: contato menor que isto não conta
const MIUDO = 2; // mm³: pedacinho que não vira peça
const DENTRO = 0.995; // parte do cilindro da parede que precisa estar dentro da peça
const PROVAS = 40; // quantos lugares de pino são conferidos na conta de sólidos
const normal = (parte) => !parte.subtipo || parte.subtipo === 'normal_part';

/** A curva da receita (com o tamanho mudado depois do corte), ou null. */
export function curvaDaReceita(p, fator = 1) {
  const c = p.curva;
  if (!c || !Array.isArray(c.linha) || c.linha.length < 2) return null;
  if (!temBiblioteca('manifold')) throw new ErroRecorte('O corte curvo precisa de uma parte do app que não carregou (sem internet na primeira vez?). Tente de novo com internet.');
  return { linha: c.linha.map((q) => q.map((x) => Number(x) * fator)), frente: c.frente.map(Number), pino: p.pino ? { ...PINO_PADRAO, ...p.pino } : null };
}

/**
 * Corta os objetos escolhidos. Devolve { porParte, cortado, soltos, avisos } no formato do corte
 * reto (cortar.js › cortarUmaVez), ou lança ErroRecorte.
 */
export function cortarNaCurva(trab, partes, geo, curva, alvo) {
  const wasm = biblioteca('manifold'), m = trab.malha, E = eixosDoCorte({ origem: geo.plano.origem, normal: geo.n, frente: curva.frente });
  const plano2 = (v) => { const d = [0, 1, 2].map((e) => coord(trab, v, e) - E.o[e]); return [E.x, E.y, E.z].map((q) => d[0] * q[0] + d[1] * q[1] + d[2] * q[2]); };
  // o cortador passa de tudo
  let B = 10;
  for (const { parte, objeto } of partes) if (alvo(objeto)) for (let i = parte.primeiroTriangulo * 3; i < (parte.primeiroTriangulo + parte.numTriangulos) * 3; i++) for (const x of plano2(m.indices[i])) B = Math.max(B, Math.abs(x) + 10);
  const linha = prolongar(curva.linha, 3 * B);
  if (!linha) throw new ErroRecorte('A linha cruza ela mesma. Risque de novo, de um lado ao outro da peça.');

  const porParte = new Array(partes.length).fill(null), cortado = new Uint8Array(m.objetos.length), avisos = [], soltos = [], lixo = [];
  const guardar = (x) => { lixo.push(x); return x; };
  // o prisma de um lado da linha (−1 embaixo, 1 em cima); com folga, só as paredes de lado andam
  const prisma = (lado, folga) => {
    const l = linha.pontos, y = lado * 4 * B, c = [...l, [l[l.length - 1][0], y], [l[0][0], y]];
    const forma = guardar(new wasm.CrossSection([c], 'EvenOdd'));
    let s = forma;
    if (folga > 0) for (const dx of [-folga, folga]) s = guardar(s.add(guardar(forma.translate([dx, 0]))));
    return guardar(guardar(guardar(s.extrude(2 * B)).translate([0, 0, -B])).transform(matrizDe(E.x, E.y, E.z, E.o)));
  };
  const folga = (curva.pino && curva.pino.folga) ?? FOLGA;

  try {
    const cortadores = new Map(), cortador = (lado, f) => { const k = `${lado} ${f}`; if (!cortadores.has(k)) cortadores.set(k, prisma(lado, f)); return cortadores.get(k); };
    const porObjeto = new Map();
    partes.forEach((x, k) => { if (alvo(x.objeto)) (porObjeto.get(x.objeto) || porObjeto.set(x.objeto, []).get(x.objeto)).push(k); });
    let erro = null;
    for (const [objeto, ks] of porObjeto) {
      const pecas = [];
      for (const k of ks) {
        const { parte } = partes[k], lado = ladoInteiro(m, parte, plano2, linha.pontos);
        if (lado || !normal(parte)) { porParte[k] = { lado: (lado || ladoDoCentro(m, parte, plano2, linha.pontos)) > 0 ? '+' : '-' }; continue; }
        pecas.push(abrirParte(wasm, trab, partes, k, plano2, linha, guardar));
      }
      if (!pecas.length) continue;
      try {
        cortarObjeto({ wasm, trab, partes, ks, pecas, objeto, E, plano2, linha, cortador, folga, pino: curva.pino, geo, porParte, soltos, avisos, guardar });
        cortado[m.objetos.indexOf(objeto)] = 1;
      } catch (e) {
        if (!(e instanceof ErroRecorte)) throw e;
        for (const k of ks) porParte[k] = null;
        erro = erro || e;
      }
    }
    if (!cortado.some(Boolean)) throw erro || new ErroRecorte('A linha não passa por nenhuma peça. Risque por cima dela, de um lado ao outro.');
  } finally {
    for (const x of lixo) x.delete();
  }
  return { porParte, cortado, soltos, avisos };
}

/** −1 ou 1 se a parte está toda de um lado da linha; 0 se a linha passa por ela. */
function ladoInteiro(m, parte, plano2, pontos) {
  let ja = 0;
  const vistos = new Set();
  for (let i = parte.primeiroTriangulo * 3; i < (parte.primeiroTriangulo + parte.numTriangulos) * 3; i++) {
    const v = m.indices[i];
    if (vistos.has(v)) continue;
    vistos.add(v);
    const [x, y] = plano2(v), s = ladoDaLinha(pontos, x, y);
    if (ja && s !== ja) return 0;
    ja = s;
  }
  return ja;
}

function centro(m, parte) {
  const c = [0, 0, 0], n = parte.numTriangulos * 3;
  for (let i = parte.primeiroTriangulo * 3; i < parte.primeiroTriangulo * 3 + n; i++) for (let e = 0; e < 3; e++) c[e] += m.posicoes[m.indices[i] * 3 + e] / n;
  return c;
}

function ladoDoCentro(m, parte, plano2, pontos) {
  let x = 0, y = 0, n = 0;
  for (let i = parte.primeiroTriangulo * 3; i < (parte.primeiroTriangulo + parte.numTriangulos) * 3; i++) { const p = plano2(m.indices[i]); x += p[0]; y += p[1]; n++; }
  return ladoDaLinha(pontos, x / n, y / n);
}

/** A parte no manifold, com a pintura fina de perto da linha já em pedaços reais. */
function abrirParte(wasm, trab, partes, k, plano2, linha, guardar) {
  const m = trab.malha, { parte, objeto } = partes[k], cor = m.pinturaCor, idx = m.indices, t0 = parte.primeiroTriangulo, t1 = t0 + parte.numTriangulos;
  const nome = objeto.partes.length > 1 ? `${objeto.nome} › ${parte.nome}` : objeto.nome;
  let finos = null;
  if (cor) {
    const mascara = new Uint8Array(idx.length / 3);
    for (let t = t0; t < t1; t++) {
      if (corSimples(cor, t) !== -1) continue;
      const q = [0, 1, 2].map((e) => plano2(idx[t * 3 + e])), r = Math.max(...q.map((a) => Math.hypot(a[0] - q[0][0], a[1] - q[0][1]))) + 0.3;
      if (distanciaALinha(linha.pontos, 0, linha.pontos.length - 1, q[0][0], q[0][1]) <= r) { mascara[t] = 1; finos = mascara; }
    }
  }
  let L = idx.subarray(t0 * 3, t1 * 3), O = null, Es = null;
  if (finos) { const w = triangulosDaParte(trab, criarContexto(m), finos, k); L = w.L; O = w.orig; Es = w.est; }
  const n = L.length / 3;
  if (!O) { O = Int32Array.from({ length: n }, (_, i) => t0 + i); Es = new Uint8Array(n); }
  const corDe = (i) => {
    if (O[i] < 0) return Es[i];
    if (!cor) return 0;
    const s = corSimples(cor, O[i]);
    return s >= 0 ? s : s === -1 ? analisar(cor.codigos, cor.inicio[O[i]], cor.inicio[O[i] + 1]).dominante : 0;
  };
  let vol = 0;
  const p = (v, e) => coord(trab, v, e);
  for (let i = 0; i < n; i++) {
    const a = L[i * 3], b = L[i * 3 + 1], c = L[i * 3 + 2];
    vol += p(a, 0) * (p(b, 1) * p(c, 2) - p(b, 2) * p(c, 1)) - p(a, 1) * (p(b, 0) * p(c, 2) - p(b, 2) * p(c, 0)) + p(a, 2) * (p(b, 0) * p(c, 1) - p(b, 1) * p(c, 0));
  }
  let entrada;
  try { entrada = paraManifold(wasm, trab, L, n, { inverter: vol < 0 }); } catch (e) {
    if (e instanceof ErroBooleana) throw new ErroRecorte(`"${nome}" não é fechada: use Consertar › Conferir antes do corte curvo.`);
    throw e;
  }
  guardar(entrada.m);
  return { k, parte, objeto, nome, L, n, O, Es, corDe, entrada };
}

/** Áreas de contato de um sólido com a face do corte: { riscada, sobra } (sobra = só no prolongamento). */
function contato(solido, entrada, plano2de, linha) {
  const s = solido.getMesh(), np = s.numProp, V = s.vertProperties, T = s.triVerts, r = { riscada: 0, sobra: 0 }, l = linha.pontos;
  for (let q = 0; q < s.runOriginalID.length; q++) {
    if (s.runOriginalID[q] === entrada.id0) continue;
    for (let i = s.runIndex[q]; i < s.runIndex[q + 1]; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => plano2de([0, 1, 2].map((e) => V[T[i + k] * np + e])));
      const u = b.map((x, e) => x - a[e]), v = c.map((x, e) => x - a[e]);
      const area = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2, x = (a[0] + b[0] + c[0]) / 3, y = (a[1] + b[1] + c[1]) / 3;
      const naLinha = distanciaALinha(l, linha.de, linha.ate, x, y), fora = Math.min(distanciaALinha(l, 0, linha.de, x, y), distanciaALinha(l, linha.ate, l.length - 1, x, y));
      r[naLinha <= fora ? 'riscada' : 'sobra'] += area;
    }
  }
  return r;
}

function cortarObjeto({ wasm, trab, partes, ks, pecas, objeto, E, plano2, linha, cortador, folga, pino, geo, porParte, soltos, avisos, guardar }) {
  const plano2de = (p) => { const d = p.map((x, e) => x - E.o[e]); return [E.x, E.y, E.z].map((q) => d[0] * q[0] + d[1] * q[1] + d[2] * q[2]); };
  for (const q of pecas) { q.baixo = guardar(q.entrada.m.intersect(cortador(-1, 0))); q.toque = contato(q.baixo, q.entrada, plano2de, linha); }
  if (!pecas.some((q) => q.toque.riscada > TOCA)) throw new ErroRecorte('A linha não atravessa a peça. Risque por cima dela, de um lado ao outro.');
  const limitado = pecas.some((q) => q.toque.sobra > TOCA);
  let lado = -1;
  if (!limitado) for (const q of pecas) { q.sai = q.baixo; q.fica = guardar(q.entrada.m.subtract(cortador(-1, folga))); } else {
    // o prolongamento também cortou alguma coisa: sai só o que a linha riscada solta
    const soltar = (s) => {
      const r = [];
      for (const q of pecas) {
        const todo = s < 0 ? q.baixo : guardar(q.entrada.m.intersect(cortador(1, 0)));
        for (const c of todo.decompose().map(guardar)) {
          if (Math.abs(c.volume()) < MIUDO) continue;
          if (c.volume() < 0) throw new ErroRecorte('A peça tem um vazio por dentro, e o corte precisa ir de um lado ao outro dela. Risque atravessando tudo.');
          const t = contato(c, q.entrada, plano2de, linha);
          if (t.riscada > TOCA && t.sobra > TOCA) return null;
          if (t.riscada > TOCA) r.push([q, c]);
        }
      }
      return r.length ? r : null;
    };
    let saem = null;
    for (const s of [-1, 1]) { saem = soltar(s); if (saem) { lado = s; break; } }
    if (!saem) throw new ErroRecorte('A linha para no meio da peça. Risque de um lado ao outro, começando e terminando fora dela.');
    for (const q of pecas) {
      const meus = saem.filter(([x]) => x === q).map(([, c]) => c);
      if (!meus.length) { q.inteira = true; continue; }
      q.sai = meus.length > 1 ? guardar(wasm.Manifold.union(meus)) : meus[0];
      // o resto: a peça sem o lado que sai (com folga), e de volta o que o prolongamento separou
      const outros = guardar(q.entrada.m.intersect(cortador(lado, folga))).decompose().map(guardar).filter((c) => !meus.some((x) => volumeJunto(c, x) > 0.5 * Math.min(c.volume(), x.volume())));
      const resto = guardar(q.entrada.m.subtract(cortador(lado, folga)));
      q.fica = outros.length ? guardar(wasm.Manifold.union([resto, ...outros])) : resto;
    }
  }
  const cortadas = pecas.filter((q) => !q.inteira);
  if (cortadas.some((q) => q.sai.isEmpty() || q.fica.isEmpty())) throw new ErroRecorte('A linha não atravessa a peça. Risque por cima dela, de um lado ao outro.');

  // os pinos, na parte com mais face
  const principal = cortadas.reduce((a, b) => (b.toque.riscada > a.toque.riscada ? b : a));
  if (pino) {
    if (voltaParaTras(linha.pontos.slice(linha.de, linha.ate + 1))) avisos.push('A linha volta para trás: as partes só entram de lado, então o corte ficou sem pino. Para ter pino, risque sem voltar.');
    else {
      const postos = escolherPinos(wasm, trab, principal, { E, plano2, linha, lado, pino, folga, guardar });
      if (!postos.length) avisos.push(`Não coube pino em "${principal.nome}" (precisa de 1,2 mm de parede em volta): cole direto, a curva já guia o encaixe.`);
      if (postos.length && postos[0].D === FIO) avisos.push(`O pino é ${postos.length > 1 ? 'feito de pedaços' : 'um pedaço'} do próprio filamento: corte ${postos.length > 1 ? 'dois' : 'um'} de ${postos[0].L} mm e cole.`);
      for (const { p, D, L } of postos) {
        const furo = guardar(cilindro(wasm, p, E.y, -(L / 2 + COLA), L / 2 + COLA, D / 2 + folga, CHANFRO)), { u, v } = geo.base, r2 = (x) => Math.round(x * 100) / 100;
        principal.sai = guardar(principal.sai.subtract(furo));
        principal.fica = guardar(principal.fica.subtract(furo));
        const c = { tipo: D === FIO ? 'fio' : 'pino', D, L, folga, x: r2(p.reduce((s, x, e) => s + x * u[e], 0)), y: r2(p.reduce((s, x, e) => s + x * v[e], 0)) };
        soltos.push({ ...c, lado: criarSolto(trab, c), fil: filamentoDaParte(principal.parte, objeto), objeto, nomeParte: principal.nome });
      }
    }
  }

  let caiu = 0;
  const semMigalhas = (s) => {
    const l = s.decompose().map(guardar);
    if (l.length < 2 || l.some((c) => c.volume() < 0)) return s;
    const boas = l.filter((c) => c.volume() >= MIUDO || contatoNulo(c, principal));
    caiu += l.length - boas.length;
    return boas.length === l.length ? s : guardar(wasm.Manifold.union(boas));
  };
  // (um pedacinho solto que já existia antes, longe do corte, fica)
  const contatoNulo = (c, q) => { const t = contato(c, q.entrada, plano2de, linha); return t.riscada + t.sobra < 1e-6; };
  const fMenos = facesParaDeitar(linha, E, 1), fMais = facesParaDeitar(linha, E, -1);
  for (const q of cortadas) {
    const volta = (s) => deVolta(trab, semMigalhas(s), q.entrada, { O: q.O, E: q.Es, corDe: q.corDe }), sai = volta(q.sai), fica = volta(q.fica);
    porParte[q.k] = { lado: 'ambos', menos: lado < 0 ? sai : fica, mais: lado < 0 ? fica : sai, ...(q === principal ? { facetas: { menos: fMenos, mais: fMais } } : {}) };
  }
  if (caiu) avisos.push(`${caiu} pedacinho${caiu === 1 ? '' : 's'} com menos de ${MIUDO} mm³ ${caiu === 1 ? 'ficou' : 'ficaram'} de fora.`);
  if (!limitado) return;
  // partes inteiras (olho, botão): vão com o que saiu se estão dentro da caixa dele
  const cx = cortadas.map((q) => q.sai.boundingBox()), dentro = (p) => cx.some((c) => p.every((x, e) => x >= c.min[e] - 0.5 && x <= c.max[e] + 0.5));
  for (const k of ks) if (!porParte[k] || porParte[k].lado !== 'ambos') porParte[k] = { lado: (dentro(centro(trab.malha, partes[k].parte)) ? lado : -lado) > 0 ? '+' : '-' };
}

/** As faces do corte (poucas, só para escolher como deitar), com a normal para fora de cada lado. */
function facesParaDeitar(linha, E, s) {
  const l = simplificar(linha.pontos.slice(linha.de, linha.ate + 1), 1), r = [];
  for (let i = 0; i + 1 < l.length && r.length < 8; i++) {
    const c = Math.hypot(l[i + 1][0] - l[i][0], l[i + 1][1] - l[i][1]), nx = (-(l[i + 1][1] - l[i][1]) / c) * s, ny = ((l[i + 1][0] - l[i][0]) / c) * s;
    const n = [0, 1, 2].map((e) => nx * E.x[e] + ny * E.y[e]);
    r.push({ n, off: [0, 1, 2].reduce((q, e) => q + n[e] * (E.o[e] + l[i][0] * E.x[e] + l[i][1] * E.y[e]), 0) });
  }
  return r;
}

/** Os pinos que cabem: [{ p (meio, na face), D, L }]. Dois, bem separados, quando dá. */
function escolherPinos(wasm, trab, q, { E, plano2, linha, lado, pino, folga, guardar }) {
  const l = linha.pontos.slice(linha.de, linha.ate + 1), x0 = l[0][0], x1 = l[l.length - 1][0];
  const yDe = (x) => { for (let i = 0; i + 1 < l.length; i++) if (x >= l[i][0] && x <= l[i + 1][0]) return l[i + 1][0] - l[i][0] < 1e-9 ? l[i][1] : l[i][1] + ((x - l[i][0]) / (l[i + 1][0] - l[i][0])) * (l[i + 1][1] - l[i][1]); return null; };
  // a peça em volta da linha, em tiras de x (para saber depressa o que é dentro)
  const alto = Math.max(...l.map((p) => Math.abs(p[1]))) + pino.comprimento + 5, N = 128, passo = (x1 - x0) / N, tiras = Array.from({ length: N }, () => []), Q = [];
  const tira = (x) => Math.max(0, Math.min(N - 1, Math.floor((x - x0) / passo)));
  for (let i = 0; i < q.n; i++) {
    const [a, b, c] = [0, 1, 2].map((k) => plano2(q.L[i * 3 + k])), lo = Math.min(a[0], b[0], c[0]), hi = Math.max(a[0], b[0], c[0]);
    if (hi < x0 || lo > x1 || Math.min(a[1], b[1], c[1]) > alto || Math.max(a[1], b[1], c[1]) < -alto) continue;
    for (let k = tira(lo); k <= tira(hi); k++) tiras[k].push(Q.length);
    Q.push([a, b, c]);
  }
  const memoria = new Map();
  const trechos = (x, y) => { // onde o fio na direção z está dentro da peça
    const ch = `${x.toFixed(3)},${y.toFixed(3)}`;
    if (memoria.has(ch)) return memoria.get(ch);
    const zs = [];
    for (const i of x < x0 || x > x1 ? [] : tiras[tira(x)]) {
      const [a, b, c] = Q[i], D = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
      if (Math.abs(D) < 1e-12) continue;
      const u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / D, v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / D;
      if (u >= 0 && v >= 0 && u + v <= 1) zs.push(u * a[2] + v * b[2] + (1 - u - v) * c[2]);
    }
    zs.sort((a, b) => a - b);
    const r = [];
    for (let i = 0; i + 1 < zs.length; i += 2) r.push([zs[i], zs[i + 1]]);
    memoria.set(ch, r);
    return r;
  };
  const dentro = (x, y, z, sobra) => trechos(x, y).some(([a, b]) => z - sobra >= a && z + sobra <= b);
  const tamanhos = [];
  for (let D = pino.diametro; D >= DIAMETRO_MINIMO - 1e-9; D--) for (const k of [1, 0.75, 0.5]) if (pino.comprimento * k / 2 >= Math.max(3, D * 0.6)) tamanhos.push([D, pino.comprimento * k]);
  // fino demais para pino impresso: um pedaço do próprio filamento
  for (const L of COMPRIMENTOS_FIO) tamanhos.push([FIO, L]);
  // só a peça perto da linha: as contas ficam rápidas
  const perto = guardar(guardar(wasm.Manifold.cube([x1 - x0 + 4, 2 * alto, 1e4], true).translate([(x0 + x1) / 2, 0, 0])).transform(matrizDe(E.x, E.y, E.z, E.o)));
  const deBaixo = guardar((lado < 0 ? q.sai : q.fica).intersect(perto)), deCima = guardar((lado < 0 ? q.fica : q.sai).intersect(perto));
  const quer = pino.quantos === 1 ? 1 : 2;
  let um = null;
  for (const [D, L] of tamanhos) {
    if (um && D === FIO) break;
    const rw = D / 2 + folga + PAREDE, h = L / 2 + COLA + PAREDE, candidatos = [];
    const px = Math.max(1, (x1 - x0) / 40);
    for (let x = x0 + rw; x <= x1 - rw; x += px) {
      const y = yDe(x);
      if (y == null) continue;
      // quanto a face sobe e desce embaixo do pino
      let sobe = 0;
      for (const d of [-1, -0.5, 0.5, 1]) sobe = Math.max(sobe, Math.abs(yDe(x + d * rw) - y));
      if (sobe > h / 2) continue;
      for (const [a, b] of trechos(x, y)) {
        const n = Math.max(1, Math.min(24, Math.round((b - a - 2 * rw) / 1.5)));
        if (b - a < 2 * rw) continue;
        for (let i = 0; i <= n; i++) {
          const z = a + rw + ((b - a - 2 * rw) * i) / n;
          if ([-h, -h / 2, h / 2, h].every((s) => dentro(x, y + s, z, rw - 0.05) && dentro(x - rw + 0.05, y + s, z, 0) && dentro(x + rw - 0.05, y + s, z, 0))) candidatos.push({ x, y, z, sobe });
        }
      }
    }
    let provas = 0;
    const cabe = new Map(), serve = (c) => {
      if (cabe.has(c)) return cabe.get(c);
      if (provas++ > PROVAS) return false;
      c.p = [0, 1, 2].map((e) => E.o[e] + c.x * E.x[e] + c.y * E.y[e] + c.z * E.z[e]);
      const k = c.sobe + 0.2, a = guardar(cilindro(wasm, c.p, E.y, -h, -k, rw)), b = guardar(cilindro(wasm, c.p, E.y, k, h, rw));
      const ok = volumeJunto(a, deBaixo) >= DENTRO * a.volume() && volumeJunto(b, deCima) >= DENTRO * b.volume();
      cabe.set(c, ok);
      return ok;
    };
    const longe = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    if (quer === 2) {
      // o par mais separado: um numa ponta, o outro o mais longe dele
      const meio = ['x', 'y', 'z'].reduce((r, e) => ({ ...r, [e]: candidatos.reduce((s, c) => s + c[e], 0) / (candidatos.length || 1) }), {});
      const pontas = [...candidatos].sort((a, b) => longe(b, meio) - longe(a, meio)).filter((c, i) => i < 12 || i % 5 === 0).slice(0, 30);
      for (const a of pontas) {
        if (!serve(a)) continue;
        const b = [...candidatos].filter((c) => longe(c, a) >= 2 * rw + PAREDE).sort((p, r) => longe(r, a) - longe(p, a)).slice(0, 10).find(serve);
        if (b) return [a, b].map((c) => ({ p: c.p, D, L }));
        break;
      }
    }
    if (!um) {
      provas = 0;
      const meio = [(x0 + x1) / 2, candidatos.length ? candidatos.reduce((s, c) => s + c.z, 0) / candidatos.length : 0];
      const c = [...candidatos].sort((a, b) => Math.hypot(a.x - meio[0], a.z - meio[1]) - Math.hypot(b.x - meio[0], b.z - meio[1])).slice(0, 25).find(serve);
      if (c) um = [{ p: c.p, D, L }];
      if (um && quer === 1) return um;
    }
  }
  return um || [];
}
