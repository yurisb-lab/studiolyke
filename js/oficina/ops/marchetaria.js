// Operação: marchetaria (bloco 3.5). A pintura de uma face plana vira um quebra-cabeça: a
// base ganha um rebaixo e cada cor sai como peça solta, de uma cor só.
//
// Receita: { ponto, normal, altura, base, profundidade, folga, umaCor, placas, perfil, nome }
//   ponto, normal e altura = a face (nucleo/marchetaria.js); base = a cor que fica embaixo
//   umaCor: a base inteira (lados e fundo também) fica na cor dela, sem troca de cor
//   placas: as peças de cada cor vão para uma placa nova (3.5b)
//
//   1. a face é vista de frente e cada cor vira uma área, sem os dentinhos da pintura;
//   2. traço com menos de 1 mm não vira peça: fica na base. Frestinha entre duas cores vai
//      para a vizinha;
//   3. onde a face acaba em quina, a peça leva a lateral junto (a área cresce para fora da peça);
//   4. a folga: 0,15 mm entre a peça e a parede da base, e o mesmo entre duas peças (metade de
//      cada uma). A peça para 0,1 mm antes do fundo: é o lugar da cola;
//   5. embaixo do rebaixo fica pelo menos 1,2 mm; se não couber, ele entra menos;
//   6. as peças vão deitadas para um lugar livre da placa.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { atualizarResumo } from '../../base/pintura.js';
import { paraPlacasNovas } from '../../base/mesa/placas.js';
import { caixaDoObjeto, deslocarObjeto, levarParaPlaca, origemPlaca } from '../../base/placas.js';
import { IMPRESSORA } from '../../config.js';
import { biblioteca, temBiblioteca } from '../../base/bibliotecas.js';
import { todasAsPartes } from '../../base/projeto.js';
import { criarContexto } from '../nucleo/selecao.js';
import { eixosDe } from '../nucleo/encaixe-formato.js';
import { parteEmCores } from '../nucleo/detalhes.js';
import { normaisDe, encherFace, RELEVO } from '../nucleo/marchetaria.js';
import { paraManifold, matrizDe, ErroBooleana } from './booleana.js';
import { deVoltaFechado, corDoTriangulo, FACE_NOVA } from './recorte-dentro.js';
import { novoTrabalho, coord, montarMalha } from './recortar.js';
import { lugaresDosPinos, semLascas } from './encaixar-pecas.js';
import { novasListas, origemDasFaces } from './destacar.js';
import { FOLGA, PAREDE, MARCHETARIA } from '../padroes.js';
import { FICHAS } from '../fichas.js';

const COLA = 0.1; // mm: a peça para antes do fundo
const DEGRAU = 0.3; // mm: o degrau embaixo da peça (entra fácil, e a primeira camada não alarga)
const SOBRA = 0.5; // mm: o cortador passa disto acima do ponto mais alto
const FECHA = 0.05, ABRE = 0.1; // mm: alisam os dentinhos da pintura
const LISO = 0.03; // mm: contorno com menos pontos
const LARGURA = 1; // mm: traço mais fino que isso não vira peça
const FRESTA = 0.4; // mm: pedaço da base mais fino que o bico vai para a peça vizinha
const FORA = 1.5; // mm: quanto a área passa da quina da face
const AREA_MIN = 2; // mm²
const VOLUME_MIN = 0.5; // mm³
const PERDA = 0.5; // mm²: traço perdido menor que isso não ganha aviso
const PERTO = 3; // mm

export const marchetaria = {
  ...FICHAS.marchetaria,

  aplicar(malha, p, { aoProgresso = null } = {}) {
    return { volta: null, tela: 'refazer', info: fazerMarchetaria(malha, p, { aoProgresso }) };
  },
};

/** Erro com texto para o Yuri. */
export class ErroMarchetaria extends Error {}

const limitar = (x, a, b, padrao) => (Number.isFinite(Number(x)) && x != null ? Math.min(b, Math.max(a, Number(x))) : padrao);
const mm = (x, c = 1) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: c });
const escalar = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Faz a marchetaria da receita. Muda a malha. Devolve { pecas: [{ nome, filamento, volume, … }], base, profundidade, folga, avisos, painel }. */
export function fazerMarchetaria(malha, p = {}, { aoProgresso = null } = {}) {
  if (!temBiblioteca('manifold')) throw new ErroMarchetaria('A biblioteca do encaixe (manifold) não carregou. Confira a internet e tente de novo.');
  if (!Array.isArray(p.ponto) || !Array.isArray(p.normal) || !(p.base > 0)) throw new ErroMarchetaria('Escolha a face e a cor da base.');
  const andar = (x) => { if (aoProgresso) aoProgresso(x); };
  const folga = limitar(p.folga, 0.05, 0.5, FOLGA), pedida = limitar(p.profundidade, MARCHETARIA.min, MARCHETARIA.max, MARCHETARIA.profundidade);
  const wasm = biblioteca('manifold'), ctx = criarContexto(malha), trab = novoTrabalho(malha), partes = todasAsPartes(malha), avisos = [];
  const l = Math.hypot(...p.normal) || 1, d = p.normal.map((x) => x / l);
  const k = parteDaFace(malha, ctx, partes, p.ponto, d);
  if (k < 0) throw new ErroMarchetaria('A face deste passo não está mais na peça.');
  const { parte, objeto } = partes[k], nome = objeto.partes.length > 1 ? `${objeto.nome} › ${parte.nome}` : objeto.nome;
  const w = parteEmCores(trab, ctx, k);
  for (let e = 0; e < w.viz.length; e++) if (w.viz[e] < 0) throw new ErroMarchetaria(`"${nome}" não é fechada: use Consertar › Conferir antes.`);
  const tab = normaisDe(trab, w), noFace = new Int32Array(w.sel.length), h0 = Number.isFinite(p.altura) ? p.altura : escalar(p.ponto, d);
  const semente = trianguloDoPonto(trab, w, tab, p.ponto, d);
  if (semente < 0) throw new ErroMarchetaria('A face deste passo não está mais na peça.');
  const tris = encherFace(trab, w, tab, semente, d, h0, { marca: noFace, vez: 1 });
  andar(0.15);

  const lixo = [], guardar = (x) => { lixo.push(x); return x; };
  try {
    let entrada;
    try {
      entrada = paraManifold(wasm, trab, w.L, w.sel.length, { inverter: w.sinal < 0 });
    } catch (e) {
      if (!(e instanceof ErroBooleana)) throw e;
      throw new ErroMarchetaria(`"${nome}" não é fechada: use Consertar › Conferir antes.`);
    }
    guardar(entrada.m);
    andar(0.3);
    const E = eixosDe(d), conta = { wasm, trab, w, guardar, E };
    const areas = areasDasCores(conta, tris, p.base, { folga, umaCor: !!p.umaCor, teto: tetoDaFace(conta, entrada.m, h0 + RELEVO + 0.05), avisos });
    if (!areas.cores.length) throw new ErroMarchetaria('Nenhuma cor desta face dá peça: os traços têm menos de 1 mm.');
    andar(0.45);

    // até onde o rebaixo entra
    let baixo = Infinity, alto = h0;
    for (const t of tris) for (let q = 0; q < 3; q++) {
      const v = w.L[t * 3 + q], h = escalar([coord(trab, v, 0), coord(trab, v, 1), coord(trab, v, 2)], d);
      if (h > alto) alto = h;
      if (w.sel[t] !== p.base && h < baixo && escalar([tab.N[t * 3], tab.N[t * 3 + 1], tab.N[t * 3 + 2]], d) > 0.7) baixo = h;
    }
    if (!(baixo < h0)) baixo = h0;
    let prof = pedida;
    while (!temParede(conta, entrada.m, areas.dentro, baixo - prof)) {
      prof -= 0.5;
      if (prof < MARCHETARIA.min) throw new ErroMarchetaria(`A peça é fina ali: embaixo do rebaixo precisa sobrar ${mm(PAREDE)} mm.`);
    }
    if (prof < pedida) avisos.push(`A peça é fina ali: as cores entram ${mm(prof)} mm em vez de ${mm(pedida)} mm.`);
    const fundo = baixo - prof, topo = alto + SOBRA;
    andar(0.5);

    // as peças
    const corDe = (i) => corDoTriangulo(malha, w, i), saida = novasListas(w), pecas = [];
    const caixa = areas.rebaixo.bounds(), bloco = guardar(entrada.m.intersect(reto(conta, retangulo(conta, caixa), fundo, topo)));
    let n = 0;
    areas.cores.forEach((x, i) => {
      const pe = guardar(x.peca.offset(-DEGRAU, 'Round', 2, 32));
      let molde = reto(conta, x.peca, fundo + COLA + (pe.isEmpty() ? 0 : DEGRAU), topo);
      if (!pe.isEmpty()) molde = guardar(molde.add(reto(conta, pe, fundo + COLA, fundo + COLA + DEGRAU + 0.01)));
      for (const m of guardar(bloco.intersect(molde)).decompose()) {
        guardar(m);
        if (m.volume() < VOLUME_MIN) continue;
        const r = deVoltaFechado(trab, m, entrada, corDe);
        pecas.push({ tris: r.T.final(), de: new Int32Array(r.n).fill(-1), normalCorte: d.map((v) => -v), volume: m.volume(), ehSel: true, para: x.cor, nome: `${objeto.nome} · peça ${++n}` });
      }
      andar(0.5 + (0.25 * (i + 1)) / areas.cores.length);
    });
    if (!pecas.length) throw new ErroMarchetaria('As peças sairiam vazias. Tente outra profundidade.');

    // a base, com o rebaixo
    const pedacos = entrada.m.decompose().map(guardar), corpo = { m: entrada.m.subtract(reto(conta, areas.rebaixo, fundo, topo)), volumes: pedacos.map((x) => x.volume()) };
    const limpo = semLascas(wasm, corpo);
    guardar(corpo.m);
    if (corpo.m.isEmpty()) throw new ErroMarchetaria('A base sumiria.');
    if (limpo.soltas) avisos.push(`A base ficou com ${limpo.soltas === 1 ? 'um pedaço solto' : `${limpo.soltas} pedaços soltos`} a mais: cole junto com as peças.`);
    const r = deVoltaFechado(trab, corpo.m, entrada, corDe), T = r.T.dados, de = new Int32Array(r.n), faceDe = origemDasFaces(corpo.m, entrada);
    const perto = guardar(areas.rebaixo.offset(0.3, 'Round', 2, 16)), pertoDe = dentroDe(perto);
    for (let t = 0; t < r.n; t++) {
      const i = faceDe[t];
      // na base de uma cor só tudo muda; senão, só a sobra da pintura rente ao rebaixo
      const muda = p.umaCor || r.E.dados[t] === FACE_NOVA || (i >= 0 && noFace[i] === 1 && w.sel[i] !== p.base && [0, 1, 2].every((q) => { const v = T[t * 3 + q], c = [coord(trab, v, 0), coord(trab, v, 1), coord(trab, v, 2)]; return pertoDe(escalar(c, E[0]), escalar(c, E[1])); }));
      if (r.O.dados[t] >= 0 && !muda) de[t] = r.O.dados[t];
      else de[t] = saida.nova(T[t * 3], T[t * 3 + 1], T[t * 3 + 2], muda ? p.base : r.E.dados[t]);
    }
    saida.fechar();
    andar(0.9);
    const resultados = new Map([[k, { k, nome, w, corpo: { tris: r.T.final(), de, normalCorte: null, volume: corpo.m.volume(), ehSel: false }, pecas, avisos }]]);
    const feitas = montarMalha(trab, resultados, 'deitada', { lugar: lugaresDosPinos(malha) });
    if (malha.pinturaCor) atualizarResumo(malha);
    const placas = p.placas ? umaPlacaPorCor(malha, feitas) : 0;
    andar(1);
    return { placas, pecas: feitas, base: p.base, profundidade: prof, folga, avisos, painel: { pecas: feitas.length, avisos } };
  } finally {
    for (const x of lixo) x.delete();
  }
}

/** As peças novas (as últimas da lista) de cada cor vão para uma placa nova. Devolve quantas placas entraram. */
function umaPlacaPorCor(malha, feitas) {
  const mover = (io, d) => deslocarObjeto(malha, io, d), n0 = malha.objetos.length - feitas.length, grupos = new Map();
  const semLugar = levarParaPlaca(malha, mover).map((x) => x.objeto).filter((io) => io < n0);
  const antes = malha.placas.length;
  feitas.forEach((x, i) => { if (!grupos.has(x.filamento)) grupos.set(x.filamento, []); grupos.get(x.filamento).push(n0 + i); });
  for (const g of grupos.values()) paraPlacasNovas(malha, g, mover);
  // STL e OBJ foram centrados junto com as peças novas: sem elas, o modelo volta ao meio da placa
  if (semLugar.length) {
    const cx = semLugar.map((io) => caixaDoObjeto(malha, io)), o = origemPlaca(0, malha.placas.length), lado = [IMPRESSORA.mesaX, IMPRESSORA.mesaY];
    const d = [0, 1].map((e) => o[e] + lado[e] / 2 - (Math.min(...cx.map((c) => c.min[e])) + Math.max(...cx.map((c) => c.max[e]))) / 2);
    for (const io of semLugar) mover(io, [...d, 0]);
  }
  return malha.placas.length - antes;
}

/** A parte que tem um triângulo passando no ponto e olhando para d (−1: não está mais lá). */
function parteDaFace(malha, ctx, partes, q, d) {
  const P = malha.posicoes, I = malha.indices;
  let k = -1, melhor = PERTO * PERTO;
  for (let t = 0; t < ctx.nTri; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    let s = 0;
    for (let e = 0; e < 3; e++) s += Math.max(Math.min(P[a + e], P[b + e], P[c + e]) - q[e], 0, q[e] - Math.max(P[a + e], P[b + e], P[c + e])) ** 2;
    if (s >= melhor) continue;
    const u = [0, 1, 2].map((e) => P[b + e] - P[a + e]), v = [0, 1, 2].map((e) => P[c + e] - P[a + e]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const { parte } = partes[ctx.parteDe[t]];
    if (Math.abs(escalar(n, d)) < 0.8 * Math.hypot(...n) || (parte.subtipo && parte.subtipo !== 'normal_part')) continue;
    melhor = s;
    k = ctx.parteDe[t];
    if (s === 0) break;
  }
  return k;
}

/** O triângulo de trabalho mais perto do ponto que olha para d. */
function trianguloDoPonto(trab, w, { N, A }, q, d) {
  let r = -1, melhor = Infinity;
  for (let t = 0; t < w.sel.length; t++) {
    if (!(A[t] > 0) || N[t * 3] * d[0] + N[t * 3 + 1] * d[1] + N[t * 3 + 2] * d[2] < 0.8) continue;
    let s = 0;
    for (let e = 0; e < 3; e++) s += ((coord(trab, w.L[t * 3], e) + coord(trab, w.L[t * 3 + 1], e) + coord(trab, w.L[t * 3 + 2], e)) / 3 - q[e]) ** 2;
    if (s < melhor) { melhor = s; r = t; }
  }
  return r;
}

// ---------------------------------------------------------------------------
// as áreas de cada cor, vistas de frente

/** Cresce (x > 0) ou encolhe a área, com as quinas arredondadas; sem os pontos que não se veem (a conta fica leve). */
const redonda = ({ guardar }, a, x) => guardar(guardar(a.offset(x, 'Round', 2, Math.abs(x) < 0.2 ? 8 : 24)).simplify(0.004));
const vazia = ({ wasm, guardar }) => guardar(guardar(wasm.CrossSection.square([1, 1])).offset(-1, 'Round', 2, 8));
const retangulo = ({ wasm, guardar }, b) => guardar(guardar(wasm.CrossSection.square([b.max[0] - b.min[0] + 1, b.max[1] - b.min[1] + 1])).translate([b.min[0] - 0.5, b.min[1] - 0.5]));

/** Um sólido reto com a forma da área, da altura z0 até z1 na direção da face. */
function reto({ guardar, E }, area, z0, z1) {
  const m = guardar(guardar(area.extrude(z1 - z0)).translate([0, 0, z0]));
  return guardar(m.transform(matrizDe(E[0], E[1], E[2], [0, 0, 0])));
}

/** A forma desses triângulos vista de frente: só o contorno deles entra na conta. */
function deFrente({ wasm, trab, w, guardar, E }, tris) {
  const { L, viz } = w, dentro = new Set(tris), sai = new Map(), polis = [];
  for (const t of tris) for (let q = 0; q < 3; q++) {
    if (dentro.has(viz[t * 3 + q])) continue;
    const a = L[t * 3 + q], b = L[t * 3 + ((q + 1) % 3)];
    if (sai.has(a)) sai.get(a).push(b); else sai.set(a, [b]);
  }
  const ponto = (v) => { const p = [coord(trab, v, 0), coord(trab, v, 1), coord(trab, v, 2)]; return [escalar(p, E[0]), escalar(p, E[1])]; };
  for (const [a, l] of sai) while (l.length) {
    const volta = [];
    for (let v = a; ;) {
      volta.push(ponto(v));
      const prox = sai.get(v);
      if (!prox || !prox.length) break;
      v = prox.pop();
      if (v === a) break;
    }
    if (volta.length > 2) polis.push(w.sinal < 0 ? volta.reverse() : volta);
  }
  return guardar(new wasm.CrossSection(polis, 'Positive'));
}

/** O que a peça tem acima da face, visto de frente (ali a área não pode crescer para fora). */
function tetoDaFace({ wasm, guardar, E }, m, altura) {
  // o giro contrário: a face passa a olhar para +z
  const T = matrizDe([E[0][0], E[1][0], E[2][0]], [E[0][1], E[1][1], E[2][1]], [E[0][2], E[1][2], E[2][2]], [0, 0, 0]);
  const cima = guardar(guardar(m.transform(T)).trimByPlane([0, 0, 1], altura));
  return cima.isEmpty() ? vazia({ wasm, guardar }) : guardar(cima.project());
}

/**
 * As cores da face que viram peça: { cores: [{ cor, area, peca (com a folga) }], rebaixo (a
 * área toda, passando das quinas), dentro (só o que está na face) }.
 */
function areasDasCores(conta, tris, base, { folga, umaCor, teto, avisos }) {
  const { w, guardar } = conta, porCor = new Map();
  for (const t of tris) { if (!porCor.has(w.sel[t])) porCor.set(w.sel[t], []); porCor.get(w.sel[t]).push(t); }
  const face = redonda(conta, redonda(conta, deFrente(conta, tris), FECHA), -FECHA); // (sem as frestas da conta)
  let livre = face, perdido = 0;
  // a menor primeiro: ela guarda o contorno, e a grande se ajusta em volta
  let cores = [...porCor].filter(([c]) => c !== base).map(([cor, l]) => ({ cor, bruta: deFrente(conta, l) })).sort((a, b) => a.bruta.area() - b.bruta.area());
  for (const x of cores) {
    let a = redonda(conta, redonda(conta, redonda(conta, x.bruta, FECHA), -FECHA - ABRE), ABRE);
    // sai o traço fino, sem arredondar as pontas do que fica
    const grossa = redonda(conta, a, -LARGURA / 2);
    a = guardar(guardar(a.intersect(redonda(conta, grossa, 0.9 * LARGURA))).intersect(livre));
    const boas = a.decompose().map(guardar).filter((q) => q.area() >= AREA_MIN);
    a = boas.length ? guardar(conta.wasm.CrossSection.compose(boas)) : vazia(conta);
    x.area = guardar(a.simplify(LISO));
    livre = guardar(livre.subtract(x.area));
    perdido += redonda(conta, redonda(conta, guardar(x.bruta.subtract(x.area)), -0.1), 0.1).area();
  }
  cores = cores.filter((x) => !x.area.isEmpty());
  if (!cores.length) return { cores };
  if (perdido > PERDA) avisos.push(`Traços com menos de ${mm(LARGURA)} mm não viraram peça: ${umaCor ? 'sumiram, porque a base ficou de uma cor só' : 'ficaram pintados na base'}.`);

  // frestinhas da base entre as cores: cada cor cresce um pouco por vez dentro delas
  const firme = redonda(conta, redonda(conta, livre, -FRESTA / 2), FRESTA / 2 + 0.01), frestas = guardar(livre.subtract(firme));
  crescerJuntas(conta, cores, frestas, FRESTA / 4, 4);
  // para fora da quina da face, a cor cresce até onde a peça já acabou
  const fora = guardar(guardar(redonda(conta, face, FORA).subtract(face)).subtract(teto)), daBase = { area: guardar(livre.intersect(firme)) };
  const dentro = guardar(conta.wasm.CrossSection.union(cores.map((x) => x.area)));
  if (!fora.isEmpty()) crescerJuntas(conta, [...cores, daBase], fora, FORA / 6, 6);
  const rebaixo = guardar(conta.wasm.CrossSection.union(cores.map((x) => x.area))), parede = redonda(conta, rebaixo, -folga);
  for (const x of cores) x.peca = guardar(redonda(conta, x.area, -folga / 2).intersect(parede));
  return { cores: cores.filter((x) => !x.peca.isEmpty()), rebaixo, dentro: guardar(dentro.intersect(face)) };
}

/** As áreas crescem todas juntas, um passo por vez, dentro do lugar livre (nenhuma entra na outra). */
function crescerJuntas(conta, lista, lugar, passo, vezes) {
  const { guardar } = conta;
  let livre = lugar;
  for (let k = 0; k < vezes && !livre.isEmpty(); k++) {
    for (const x of lista) {
      if (x.area.isEmpty()) continue;
      const mais = guardar(redonda(conta, x.area, passo).intersect(livre));
      if (mais.isEmpty()) continue;
      x.area = guardar(x.area.add(redonda(conta, mais, 0.002)));
      livre = guardar(livre.subtract(x.area));
    }
  }
  // (o 0,002 mm que costura os passos não pode entrar na vizinha)
  for (let i = 0; i < lista.length; i++) for (let j = 0; j < i; j++) lista[i].area = guardar(lista[i].area.subtract(lista[j].area));
}

/** Embaixo do rebaixo sobra a parede mínima? */
function temParede(conta, m, area, fundo) {
  const s = reto(conta, area, fundo - PAREDE, fundo), dentro = conta.guardar(m.intersect(s));
  return dentro.volume() >= 0.97 * s.volume();
}

/** Função que diz se o ponto (x, y) está dentro da área (as linhas ficam separadas em faixas de y). */
function dentroDe(area) {
  const b = area.bounds(), n = 512, passo = (b.max[1] - b.min[1]) / n || 1, faixas = Array.from({ length: n }, () => []);
  const faixa = (y) => Math.min(n - 1, Math.max(0, Math.floor((y - b.min[1]) / passo)));
  for (const l of area.toPolygons()) for (let i = 0, j = l.length - 1; i < l.length; j = i++) {
    for (let f = faixa(Math.min(l[i][1], l[j][1])); f <= faixa(Math.max(l[i][1], l[j][1])); f++) faixas[f].push(l[i], l[j]);
  }
  return (x, y) => {
    if (x < b.min[0] || y < b.min[1] || x > b.max[0] || y > b.max[1]) return false;
    const f = faixas[faixa(y)];
    let r = false;
    for (let i = 0; i < f.length; i += 2) if ((f[i][1] > y) !== (f[i + 1][1] > y) && x < ((f[i + 1][0] - f[i][0]) * (y - f[i][1])) / (f[i + 1][1] - f[i][1]) + f[i][0]) r = !r;
    return r;
  };
}
