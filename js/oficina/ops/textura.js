// Textura em relevo (fase 5). A operação só MARCA os triângulos e guarda a receita do desenho em
// malha.texturas: a malha continua leve. O relevo de verdade nasce em malhaComRelevo, na hora de
// gravar o arquivo, uma parte por vez.
//
// Receita: { objetos: [índices], onde: 'tudo' | 'parte' | 'cor' | 'angulo' | 'marcado', parte (índice
// da parte no objeto), filamento, olha: 'lados' | 'cima' | 'baixo', selecao (compacta), tirar,
// camadas: [{ padrao, tamanho, giro, mistura, forca, foto }], fundo (mm), sentido: 'fora' | 'dentro',
// projecao, lado, adesivo: { p, n, giro, largura }, semSuporte, nome }
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { ArrayCrescente } from '../../base/malha.js';
import { LevarCores } from '../../base/cor-suave.js';
import { atualizarResumo, corSimples } from '../../base/pintura.js';
import { folha } from '../../base/io/pintura-bambu.js';
import { todasAsPartes, filamentoDaParte } from '../../base/projeto.js';
import { levarParaPlaca } from '../../base/placas.js';
import { criarContexto, expandir } from '../nucleo/selecao.js';
import { GradeDeTriangulos } from '../nucleo/membrana.js';
import { parteEmCores } from '../nucleo/detalhes.js';
import { PADROES } from '../nucleo/padroes-textura.js';
import { PROJECOES, LADOS, MAXIMO_TEXTURAS, marcasDaMalha, gravarMarcas, limparTexturas, quadroDoObjeto, viradaDoObjeto, noQuadro, viraNoQuadro, semTamanho, prepararTextura, alturaDaTextura, eixosDoAdesivo } from '../nucleo/textura.js';
import { fazerRelevo } from '../nucleo/relevo.js';
import { TEXTURA } from '../padroes.js';
import { FICHAS } from '../fichas.js';
import { novoTrabalho } from './recortar.js';
import { ErroNaPeca } from './na-peca.js';

const limitar = (x, [a, b], padrao) => { const n = Number(x); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : padrao; };

/** A receita com tudo dentro dos limites. */
export function paramsDaTextura(p = {}) {
  const camadas = (p.camadas || []).filter((c) => c && PADROES[c.padrao] && (c.padrao !== 'foto' || (c.foto && c.foto.dados))).slice(0, TEXTURA.camadas).map((c, i) => {
    const d = PADROES[c.padrao];
    return { padrao: c.padrao, tamanho: limitar(c.tamanho, d.limites, d.tamanho), giro: limitar(c.giro, [-180, 180], 0), ...(i ? { mistura: c.mistura || 'somar', forca: limitar(c.forca, [0, 1], 1) } : {}), ...(c.padrao === 'foto' ? { foto: c.foto } : {}) };
  });
  const projecao = PROJECOES.some(([x]) => x === p.projecao) ? p.projecao : 'triplanar', a = p.adesivo;
  return {
    ...p, camadas, projecao, fundo: limitar(p.fundo, TEXTURA.fundos, 0.5), sentido: p.sentido === 'dentro' ? 'dentro' : 'fora', lado: LADOS[p.lado] ? p.lado : 'frente',
    adesivo: projecao === 'adesivo' && a && a.p ? { p: a.p.map(Number), n: a.n.map(Number), giro: limitar(a.giro, [-180, 180], 0), largura: limitar(a.largura, [5, 250], 40) } : null,
    onde: ['tudo', 'parte', 'cor', 'angulo', 'marcado'].includes(p.onde) ? p.onde : 'tudo', semSuporte: p.semSuporte !== false,
  };
}

/**
 * Os triângulos que recebem a textura (1 por triângulo). Não olha as faces escondidas entre
 * partes (isso é caro e fica para a operação). Serve para a prévia também.
 */
export function ondeVai(malha, p) {
  const n = malha.indices.length / 3, r = new Uint8Array(n), P = malha.posicoes, I = malha.indices, pint = malha.pinturaCor;
  const cola = p.projecao === 'adesivo' && p.adesivo ? pegaDoAdesivo(p) : null;
  const sel = p.onde === 'marcado' ? (p.mascara || (p.selecao && expandir(p.selecao, n)) || new Uint8Array(n)) : null;
  for (const io of p.objetos) {
    const o = malha.objetos[io];
    if (!o) continue;
    o.partes.forEach((x, k) => {
      if ((x.subtipo && x.subtipo !== 'normal_part') || (p.onde === 'parte' && k !== p.parte)) return;
      const fil = filamentoDaParte(x, o);
      for (let t = x.primeiroTriangulo; t < x.primeiroTriangulo + x.numTriangulos; t++) {
        if (sel) { if (!sel[t]) continue; } else if (p.onde === 'cor') {
          const c = pint ? corSimples(pint, t) : 0;
          // pintura fina: entra, e o relevo escolhe só os pedaços da cor
          if (c >= 0 && (c || fil) !== p.filamento) continue;
        } else if (p.onde === 'angulo') {
          const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
          const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
          const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, z = nz / (Math.hypot(nx, ny, nz) || 1);
          if (p.olha === 'cima' ? z < 0.5 : p.olha === 'baixo' ? z > -0.5 : Math.abs(z) > 0.5) continue;
        }
        if (cola && !cola(P, I[t * 3] * 3, I[t * 3 + 1] * 3, I[t * 3 + 2] * 3)) continue;
        r[t] = 1;
      }
    });
  }
  return r;
}

/** O adesivo só marca as faces que ele toca: o resto da peça continua como estava. */
function pegaDoAdesivo(p) {
  const { p: c, n, giro, largura } = p.adesivo, x = eixosDoAdesivo(n, giro), c0 = p.camadas[0], alto = c0 && c0.padrao === 'foto' ? c0.foto.h / c0.foto.w : 1, mx = largura / 2, my = mx * (c0 && c0.padrao === 'foto' ? alto : 1), fundo = Math.max(mx, my);
  const em = (P, v, e) => (P[v] - c[0]) * e[0] + (P[v + 1] - c[1]) * e[1] + (P[v + 2] - c[2]) * e[2];
  const passa = (a, b, d, l) => Math.min(a, b, d) < l && Math.max(a, b, d) > -l;
  return (P, a, b, d) => {
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    return nx * x.n[0] + ny * x.n[1] + nz * x.n[2] > 0.2 * Math.hypot(nx, ny, nz)
      && passa(em(P, a, x.a), em(P, b, x.a), em(P, d, x.a), mx) && passa(em(P, a, x.b), em(P, b, x.b), em(P, d, x.b), my) && passa(em(P, a, x.n), em(P, b, x.n), em(P, d, x.n), fundo);
  };
}

/** Tira as faces que encostam ou ficam dentro de outra parte da mesma peça: ninguém vê, e o relevo ali atrapalharia o encaixe. */
function semEscondidas(malha, io, vai) {
  const o = malha.objetos[io], partes = o.partes.filter((x) => !x.subtipo || x.subtipo === 'normal_part');
  if (partes.length < 2) return 0;
  const P = malha.posicoes, I = malha.indices, pos = (v, e) => P[v * 3 + e];
  const dados = partes.map((x) => {
    const c = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], tris = I.subarray(x.primeiroTriangulo * 3, (x.primeiroTriangulo + x.numTriangulos) * 3);
    for (const v of tris) for (let e = 0; e < 3; e++) { const q = P[v * 3 + e]; if (q < c[e]) c[e] = q; if (q > c[e + 3]) c[e + 3] = q; }
    return { x, c, tris, grade: null };
  });
  let fora = 0;
  for (const a of dados) for (let t = a.x.primeiroTriangulo; t < a.x.primeiroTriangulo + a.x.numTriangulos; t++) {
    if (!vai[t]) continue;
    const i = I[t * 3] * 3, j = I[t * 3 + 1] * 3, k = I[t * 3 + 2] * 3, u = [0, 1, 2].map((e) => P[j + e] - P[i + e]), v = [0, 1, 2].map((e) => P[k + e] - P[i + e]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1, c = [0, 1, 2].map((e) => (P[i + e] + P[j + e] + P[k + e]) / 3 + (n[e] / l) * 0.05);
    for (const b of dados) {
      if (b === a || c[0] < b.c[0] || c[1] < b.c[1] || c[2] < b.c[2] || c[0] > b.c[3] || c[1] > b.c[4] || c[2] > b.c[5]) continue;
      if (!b.grade) b.grade = new GradeDeTriangulos(b.tris, pos);
      // dentro dela? O raio curto para trás resolve quem está encostado (quase todas); o comprido, o resto
      const longe = Math.hypot(b.c[3] - b.c[0], b.c[4] - b.c[1], b.c[5] - b.c[2]) + 1, para = (d) => [0, 1, 2].map((e) => c[e] + (n[e] / l) * d + d * 1e-4 * (e + 1));
      const perto = b.grade.segmento(pos, c, para(-0.15));
      if (perto === Infinity ? b.grade.segmento(pos, c, para(longe)) !== Infinity && b.grade.saindo : b.grade.saindo) { vai[t] = 0; fora++; break; }
    }
  }
  return fora;
}

/** O meio e o raio da parte marcada, sem o tamanho da peça. */
function medidasDoDesenho(malha, o, vai, q) {
  const P = malha.posicoes, I = malha.indices, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = o.primeiroTriangulo * 3; i < (o.primeiroTriangulo + o.numTriangulos) * 3; i++) {
    if (!vai[(i / 3) | 0]) continue;
    const v = I[i] * 3, dx = P[v] - q.o[0], dy = P[v + 1] - q.o[1], dz = P[v + 2] - q.o[2];
    for (let e = 0; e < 3; e++) { const k = q.e[e], x = dx * k[0] + dy * k[1] + dz * k[2]; if (x < lo[e]) lo[e] = x; if (x > hi[e]) hi[e] = x; }
  }
  const meio = lo.map((x, e) => (x + hi[e]) / 2), ss = (q.s[0] + q.s[1] + q.s[2]) / 3;
  let soma = 0, area = 0;
  const salto = Math.max(1, Math.floor(o.numTriangulos / 40000)); // peça grande: uma amostra basta
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t += salto) {
    if (!vai[t]) continue;
    const [a, b, c] = [0, 1, 2].map((e) => { const v = I[t * 3 + e] * 3; return noQuadro(q, [P[v], P[v + 1], P[v + 2]]); });
    const u = b.map((x, e) => x - a[e]), v = c.map((x, e) => x - a[e]), nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], w = Math.hypot(nx, ny);
    soma += w * Math.hypot((a[0] + b[0] + c[0]) / 3 - meio[0], (a[1] + b[1] + c[1]) / 3 - meio[1]);
    area += w;
  }
  return { meio: semTamanho(q, meio), raio: Math.max(1, area ? soma / area : Math.max(hi[0] - lo[0], hi[1] - lo[1]) / 2) / ss };
}

/** O cadastro de uma textura para a peça o, com as marcas de "vai" (usado também na prévia). */
export function cadastroDaTextura(malha, o, vai, p, medidas = null) {
  const vira = viradaDoObjeto(o), q = quadroDoObjeto(o, vira);
  return {
    camadas: p.camadas, fundo: p.fundo, sentido: p.sentido, projecao: p.projecao, lado: p.lado, semSuporte: p.semSuporte, cor: p.onde === 'cor' ? p.filamento : 0, vira, ...(medidas || medidasDoDesenho(malha, o, vai, q)),
    ...(p.adesivo ? { adesivo: { ...p.adesivo, p: semTamanho(q, noQuadro(q, p.adesivo.p)), n: viraNoQuadro(q, p.adesivo.n) } } : {}),
  };
}

export function fazerTextura(malha, params, aoProgresso = null) {
  const p = paramsDaTextura(params), objetos = (p.objetos || []).filter((i) => malha.objetos[i]);
  if (!objetos.length) throw new ErroNaPeca('Escolha uma peça para pôr a textura.');
  if (!p.tirar && !p.camadas.length) throw new ErroNaPeca('Escolha um desenho para a textura.');
  if (!p.tirar && p.projecao === 'adesivo' && !p.adesivo) throw new ErroNaPeca('Toque na peça, no lugar do adesivo.');
  const antes = marcasDaMalha(malha), vai = ondeVai(malha, { ...p, objetos });
  if (p.tirar && !antes) throw new ErroNaPeca('Esta peça não tem textura para tirar.');
  let escondidas = 0, n = 0;
  if (!p.tirar) objetos.forEach((io, k) => { escondidas += semEscondidas(malha, io, vai); if (aoProgresso) aoProgresso((k + 1) / objetos.length); });
  for (let t = 0; t < vai.length; t++) if (vai[t] && (!p.tirar || (antes && antes[t]))) n++;
  if (!n) throw new ErroNaPeca(p.tirar ? 'Esta peça não tem textura para tirar.' : p.onde === 'marcado' ? 'Nada marcado nesta peça: use a varinha ou o pincel de selecionar.' : 'Não achei nenhuma face para a textura com essas escolhas.');
  const marcas = antes || new Uint8Array(vai.length);
  if (p.tirar) { for (let t = 0; t < vai.length; t++) if (vai[t]) marcas[t] = 0; gravarMarcas(malha, marcas); limparTexturas(malha); return { pecas: objetos.length, triangulos: n, avisos: [] }; }
  // o desenho é preso ao lugar da peça no 3MF: ela precisa ter um
  for (const { objeto, d } of levarParaPlaca(malha)) if (p.adesivo && objetos.includes(objeto)) p.adesivo = { ...p.adesivo, p: p.adesivo.p.map((x, e) => x + d[e]) };
  const texturas = { ...(malha.texturas || {}) };
  for (const io of objetos) {
    const o = malha.objetos[io];
    let tem = false;
    for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos && !tem; t++) tem = vai[t] === 1;
    if (!tem) continue; // (peça sem nenhuma face escolhida)
    let id = 1;
    const cadastro = cadastroDaTextura(malha, o, vai, p), porBaixo = new Map(); // o adesivo guarda o que tinha embaixo: em volta dele, continua
    for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
      if (!vai[t]) continue;
      const antiga = p.adesivo && marcas[t] && texturas[marcas[t]] && !texturas[marcas[t]].cor ? marcas[t] : 0;
      if (!porBaixo.has(antiga)) {
        while (texturas[id]) id++;
        if (id > MAXIMO_TEXTURAS) throw new ErroNaPeca(`São muitas texturas neste modelo (o máximo é ${MAXIMO_TEXTURAS}). Escolha menos peças por vez.`);
        texturas[id] = antiga ? { ...cadastro, resto: antiga } : cadastro;
        porBaixo.set(antiga, id);
      }
      marcas[t] = porBaixo.get(antiga);
    }
  }
  gravarMarcas(malha, marcas);
  malha.texturas = texturas;
  limparTexturas(malha);
  return { pecas: objetos.length, triangulos: n, escondidas, avisos: [] };
}

export const textura = {
  ...FICHAS.textura,
  aplicar(malha, params, { aoProgresso = null } = {}) { return { volta: null, tela: 'refazer', info: fazerTextura(malha, params, aoProgresso) }; },
};

// --- o relevo de verdade ----------------------------------------------------------------

/**
 * Uma malha nova com o relevo feito; a original não muda. Quem não tem textura sai igual.
 * Devolve { malha, info: { partes, triangulos, segurados (0 a 1), parou } }.
 */
export function malhaComRelevo(malha, { maximo = TEXTURA.triangulos, aoProgresso = null } = {}) {
  const marcas = marcasDaMalha(malha);
  if (!marcas) return { malha, info: null };
  const P = malha.posicoes, I = malha.indices, cor = malha.pinturaCor, outros = malha.pinturaOutros, partes = todasAsPartes(malha), suave = malha.corSuave ? new LevarCores(malha) : null;
  const pos = new ArrayCrescente(Float64Array, P.length * 1.5), tri = new ArrayCrescente(Uint32Array, I.length * 1.5);
  const cod = new ArrayCrescente(Uint8Array, 4096), codIni = new ArrayCrescente(Uint32Array, I.length / 2), atr = new ArrayCrescente(Uint8Array, 4096), atrIni = new ArrayCrescente(Uint32Array, I.length / 2);
  const texto = (t) => { if (!outros) return; const i = outros.inicio[t]; for (let q = i < outros.inicio[t + 1] && outros.atributos[i] > 127 ? i + 1 : i; q < outros.inicio[t + 1]; q++) atr.push1(outros.atributos[q]); };
  const nova = new Int32Array(P.length / 3).fill(-1), info = { partes: 0, triangulos: 0, segurados: 0, parou: false };
  // quanto de relevo tem cada parte: o limite de triângulos é dividido pela área
  const areas = partes.map(({ parte }) => { let s = 0; for (let t = parte.primeiroTriangulo; t < parte.primeiroTriangulo + parte.numTriangulos; t++) if (marcas[t]) s += areaDe(P, I, t); return s; }), total = areas.reduce((a, b) => a + b, 0);
  let ctx = null, feito = 0;
  const objetos = malha.objetos.map((o) => {
    const novo = { ...o, primeiroTriangulo: tri.tamanho / 3, partes: [] };
    let mesa = Infinity;
    for (let i = o.primeiroTriangulo * 3; i < (o.primeiroTriangulo + o.numTriangulos) * 3; i++) mesa = Math.min(mesa, P[I[i] * 3 + 2]);
    for (const parte of o.partes) {
      const k = partes.findIndex((x) => x.parte === parte), t0 = parte.primeiroTriangulo, t1 = t0 + parte.numTriangulos, primeiro = tri.tamanho / 3, v0 = pos.tamanho / 3;
      if (!areas[k]) {
        const usados = [];
        for (let i = t0 * 3; i < t1 * 3; i++) { const v = I[i]; if (nova[v] < 0) { nova[v] = pos.tamanho / 3; usados.push(v); pos.push3(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); } tri.push1(nova[v]); }
        for (const v of usados) nova[v] = -1;
        for (let t = t0; t < t1; t++) { codIni.push1(cod.tamanho); if (cor) for (let q = cor.inicio[t]; q < cor.inicio[t + 1]; q++) cod.push1(cor.codigos[q]); atrIni.push1(atr.tamanho); texto(t); if (suave) suave.copiar(t); }
      } else {
        let fina = false;
        if (cor) for (let t = t0; t < t1 && !fina; t++) fina = corSimples(cor, t) === -1;
        const fil = filamentoDaParte(parte, o);
        let w = null, ver = (v, e) => P[v * 3 + e];
        if (fina) { ctx = ctx || criarContexto(malha); const trab = novoTrabalho(malha); w = parteEmCores(trab, ctx, k); ver = (v, e) => (v < trab.nV0 ? P[v * 3 + e] : trab.novos.dados[(v - trab.nV0) * 3 + e]); }
        const n = w ? w.sel.length : t1 - t0, de = (i) => (w ? w.orig[i] : t0 + i), daCor = (i) => (w ? w.sel[i] : (cor ? corSimples(cor, t0 + i) : 0) || fil);
        const ids = new Map(), V = new ArrayCrescente(Float64Array, n * 2), T = new Uint32Array(n * 3), m = new Uint8Array(n);
        for (let i = 0; i < n * 3; i++) { const v = w ? w.L[i] : I[t0 * 3 + i]; let j = ids.get(v); if (j === undefined) { j = V.tamanho / 3; ids.set(v, j); V.push3(ver(v, 0), ver(v, 1), ver(v, 2)); } T[i] = j; }
        ids.clear();
        const texturas = new Map();
        for (let i = 0; i < n; i++) {
          const id = marcas[de(i)], x = id && malha.texturas[id];
          if (!x || (x.cor && daCor(i) !== x.cor)) continue;
          m[i] = id;
          if (!texturas.has(id)) texturas.set(id, campoDaTextura(x, o, malha.texturas));
        }
        const sem = [...texturas.values()].some((x) => x.semSuporte);
        const r = fazerRelevo({ V: V.final(), T, marca: m, texturas }, { mesa, semSuporte: sem, maximo: n + Math.max(50000, Math.round((maximo * areas[k]) / total)), aoProgresso: aoProgresso && ((f) => aoProgresso((feito + f * areas[k]) / total)) });
        for (let i = 0; i < r.V.length; i++) pos.push1(r.V[i]);
        for (let i = 0; i < r.T.length; i++) tri.push1(r.T[i] + v0);
        for (let i = 0; i < r.pai.length; i++) {
          const c = daCor(r.pai[i]), t = de(r.pai[i]);
          codIni.push1(cod.tamanho);
          if (c !== fil) for (const x of folha(c)) cod.push1(x);
          atrIni.push1(atr.tamanho);
          texto(t);
          if (suave) { const q = [0, 1, 2].flatMap((e) => { const v = r.T[i * 3 + e] * 3; return [r.V[v], r.V[v + 1], r.V[v + 2]]; }); suave.de(t, ...q); }
        }
        info.partes++;
        info.segurados = Math.max(info.segurados, r.info.segurados);
        info.parou = info.parou || r.info.parou;
        feito += areas[k];
      }
      novo.partes.push({ ...parte, primeiroTriangulo: primeiro, numTriangulos: tri.tamanho / 3 - primeiro, primeiroVertice: 0, numVertices: 0 });
    }
    novo.numTriangulos = tri.tamanho / 3 - novo.primeiroTriangulo;
    return novo;
  });
  codIni.push1(cod.tamanho);
  atrIni.push1(atr.tamanho);
  info.triangulos = tri.tamanho / 3;
  const feita = {
    ...malha, posicoes: pos.final(), indices: tri.final(), objetos, texturas: null,
    pinturaCor: cod.tamanho ? { codigos: cod.final(), inicio: codIni.final(), resumo: null } : null,
    pinturaOutros: atr.tamanho ? { atributos: atr.final(), inicio: atrIni.final() } : null,
    arquivo3mf: malha.arquivo3mf ? { ...malha.arquivo3mf, ordemPreservada: false } : null,
  };
  if (suave) feita.corSuave = suave.final(feita.indices, feita.posicoes.length / 3);
  if (feita.pinturaCor) atualizarResumo(feita);
  return { malha: feita, info };
}

const areaDe = (P, I, t) => { const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2; };

/** A altura de uma textura para quem está no espaço da malha. */
function campoDaTextura(x, o, todas) {
  const q = quadroDoObjeto(o, x.vira), altura = alturaDaTextura(prepararTextura(x, q)), [a, b, c] = q.e, [ox, oy, oz] = q.o, pp = [0, 0, 0], nn = [0, 0, 0];
  const um = x.projecao === 'adesivo';
  return {
    fundo: x.fundo, dentro: x.sentido === 'dentro', adesivo: um, semSuporte: x.semSuporte, resto: x.resto && todas[x.resto] ? campoDaTextura(todas[x.resto], o, todas) : null,
    fino: Math.min(...x.camadas.map((k) => PADROES[k.padrao].fino * (um && (k.padrao === 'foto' || k.padrao === 'lyke') ? x.adesivo.largura : k.tamanho))),
    altura(p, n) {
      const dx = p[0] - ox, dy = p[1] - oy, dz = p[2] - oz;
      pp[0] = dx * a[0] + dy * a[1] + dz * a[2]; pp[1] = dx * b[0] + dy * b[1] + dz * b[2]; pp[2] = dx * c[0] + dy * c[1] + dz * c[2];
      nn[0] = n[0] * a[0] + n[1] * a[1] + n[2] * a[2]; nn[1] = n[0] * b[0] + n[1] * b[1] + n[2] * b[2]; nn[2] = n[0] * c[0] + n[1] * c[1] + n[2] * c[2];
      return altura(pp, nn);
    },
  };
}
