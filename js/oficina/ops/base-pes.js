// Operação: base para a peça que não para em pé (3.6). A base é uma peça nova, ao lado, com o
// rebaixo no formato do próprio pé e a folga do filamento. Pé pequeno demais leva pino.
//
// Receita: { objeto, nome, formato, largura (mm; null = a que para em pé), espessura, encaixe:
//   'auto' | 'pe' | 'pino', folga, perfil, filamento, texto, contornos, altura, fonte, corNome }
//   contornos: as letras prontas, [[x, y, x, y…]] em mm, com o meio em 0, 0 (como no Texto)
//
// O desenho do pé é a sombra do que a peça tem nos primeiros milímetros: tudo o que olha para baixo
// ali. Assim ela entra de cima para baixo, mesmo com o pé arredondado, e a peça não muda nada.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { biblioteca, temBiblioteca } from '../../base/bibliotecas.js';
import { ArrayCrescente } from '../../base/malha.js';
import { atualizarResumo } from '../../base/pintura.js';
import { levarParaPlaca } from '../../base/placas.js';
import { todasAsPartes } from '../../base/projeto.js';
import { malhaDoSolido } from '../../base/solidos.js';
import { colocarGrupo, juntarMalhas } from '../../base/mesa/adicionar.js';
import { centroDeMassa, fechoConvexo } from '../nucleo/corte.js';
import { menorBase, contornoDaBase, anguloDeTombar } from '../nucleo/base-pes.js';
import { criarSolto } from './conectores.js';
import { garantirFilamentos } from './pintar.js';
import { prepararParte, trocarCorpo, ErroNaPeca } from './na-peca.js';
import { BASE_PES, CHANFRO, COLA, FIO, COMPRIMENTOS_FIO, FOLGA, PAREDE } from '../padroes.js';
import { FICHAS } from '../fichas.js';

const PASSA = 1; // mm: quanto o que fura passa da face
const ACABA = 0.8; // mm: o canto de cima da base, quebrado

export const basePes = {
  ...FICHAS['base-pes'],

  aplicar(malha, p) {
    return { volta: null, tela: 'refazer', info: porBase(malha, p) };
  },
};

const mm = (x) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const entre = (x, [a, b], padrao) => (x != null && Number.isFinite(Number(x)) ? Math.min(b, Math.max(a, Number(x))) : padrao);
const normal = (pt) => !pt.subtipo || pt.subtipo === 'normal_part';

/** As partes do objeto, com o número delas na malha. */
const partesDo = (malha, objeto) => todasAsPartes(malha).map((x, k) => ({ ...x, k })).filter((x) => x.objeto === objeto && normal(x.parte));

/** A sombra do pé até "alto" mm do chão: { z0, sombra (CrossSection) }. */
function sombraDoPe(malha, objeto, alto, wasm, guardar) {
  const P = malha.posicoes, I = malha.indices, partes = objeto.partes.filter(normal);
  let z0 = Infinity;
  const cada = (fazer) => { for (const pt of partes) for (let t = pt.primeiroTriangulo; t < pt.primeiroTriangulo + pt.numTriangulos; t++) fazer(I[t * 3] * 3, I[t * 3 + 1] * 3, I[t * 3 + 2] * 3); };
  cada((a, b, c) => { z0 = Math.min(z0, P[a + 2], P[b + 2], P[c + 2]); });
  const teto = z0 + alto, pecas = [];
  cada((...v) => {
    if (Math.min(...v.map((i) => P[i + 2])) >= teto) return;
    const r = [];
    for (let k = 0; k < 3; k++) {
      const p = v[k], q = v[(k + 1) % 3], zp = P[p + 2] - teto, zq = P[q + 2] - teto;
      if (zp <= 0) r.push([P[p], P[p + 1]]);
      if ((zp < 0 && zq > 0) || (zp > 0 && zq < 0)) { const s = zp / (zp - zq); r.push([P[p] + s * (P[q] - P[p]), P[p + 1] + s * (P[q + 1] - P[p + 1])]); }
    }
    let area = 0;
    for (let k = 0; k < r.length; k++) { const n = r[(k + 1) % r.length]; area += r[k][0] * n[1] - n[0] * r[k][1]; }
    if (Math.abs(area) < 1e-7) return; // (de pé: não faz sombra)
    pecas.push(area > 0 ? r : r.reverse());
  });
  if (!pecas.length) throw new ErroNaPeca('Não achei o pé desta peça.');
  return { z0, sombra: guardar(new wasm.CrossSection(pecas, 'Positive')) };
}

/** Onde cabe pino no pé, com parede em volta: { D, L, furos: [[x, y]] (1 ou 2) } ou null. */
function lugarDosPinos(malha, objeto, z0, folga, wasm, guardar) {
  const corpos = partesDo(malha, objeto).map(({ k }) => prepararParte(malha, k, guardar).entrada.m);
  const fatias = new Map();
  const fatia = (h) => {
    if (!fatias.has(h)) fatias.set(h, guardar(wasm.CrossSection.union(corpos.map((m) => guardar(m.slice(z0 + h))))));
    return fatias.get(h);
  };
  for (const [D, L] of [...BASE_PES.pinos.flatMap((d) => BASE_PES.fundos.map((l) => [d, l])), ...COMPRIMENTOS_FIO.map((l) => [FIO, l])]) {
    // a parte comum de todas as alturas do furo, menos a parede em volta
    const alturas = [0.3];
    for (let h = 1; h < L + PAREDE; h++) alturas.push(h);
    alturas.push(L + PAREDE);
    const livre = guardar(guardar(wasm.CrossSection.intersection(alturas.map(fatia))).offset(-(D / 2 + folga + PAREDE), 'Round', 2, 32));
    if (livre.isEmpty()) continue;
    const ilhas = livre.decompose().map((c) => guardar(c)).sort((a, b) => b.area() - a.area()).slice(0, 2).map((c) => meioDe(c, guardar));
    return { D, L, furos: ilhas };
  }
  return null;
}

/** O ponto mais folgado de um desenho. */
function meioDe(c, guardar) {
  let de = 0, ate = Math.sqrt(c.area()), atual = c;
  for (let k = 0; k < 10; k++) { const m = (de + ate) / 2, d = guardar(c.offset(-m, 'Round', 2, 16)); if (d.isEmpty()) ate = m; else { de = m; atual = d; } }
  const b = atual.decompose().map((x) => guardar(x))[0].bounds();
  return [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2];
}

/**
 * Monta a base com a peça no lugar em que está. Não muda a malha. Devolve { base, nome (sólidos do
 * manifold, com o fundo em z = 0), desce (quanto o pé entra), z0, furos, info }.
 */
function montar(malha, p, guardar) {
  if (!temBiblioteca('manifold')) throw new ErroNaPeca('Uma parte do app (manifold) não carregou. Confira a internet e tente de novo.');
  const objeto = malha.objetos[p.objeto], wasm = biblioteca('manifold'), { Manifold, CrossSection } = wasm;
  if (!objeto) throw new ErroNaPeca('A peça não está mais na mesa.');
  const peso = centroDeMassa(malha, p.objeto);
  if (!peso) throw new ErroNaPeca('A peça não tem volume: use Consertar › Conferir antes.');
  const folga = Number.isFinite(Number(p.folga)) && p.folga != null ? Number(p.folga) : FOLGA, avisos = [];
  let esp = entre(p.espessura, BASE_PES.espessuras, BASE_PES.espessura);

  // o pé e como ele se prende
  const { z0, sombra } = sombraDoPe(malha, objeto, BASE_PES.entra, wasm, guardar), firme = guardar(sombra.offset(-2, 'Round', 2, 24)).area();
  const casco = fechoConvexo(sombra.toPolygons().flat().map(([x, y]) => [x, y])), antes = anguloDeTombar(casco, [peso.centro[0], peso.centro[1], peso.centro[2] - z0]);
  let pino = null;
  if (p.encaixe === 'pino' || (p.encaixe !== 'pe' && firme < BASE_PES.peMinimo)) {
    pino = lugarDosPinos(malha, objeto, z0, folga, wasm, guardar);
    if (!pino) avisos.push('O pé é fino demais para um pino: ele entra no rebaixo e é colado. Espere a cola secar com a peça apoiada.');
    else if (esp < BASE_PES.comPino) { avisos.push(`A base ficou com ${mm(BASE_PES.comPino)} mm de grossura, para o pino ter onde entrar.`); esp = BASE_PES.comPino; }
  }
  const desce = pino ? 0 : Math.min(BASE_PES.entra, esp - PAREDE - COLA);

  // o nome, na frente do pé
  const letras = Array.isArray(p.contornos) && p.contornos.length ? guardar(new CrossSection(p.contornos.map((l) => l.reduce((r, _, i) => (i % 2 ? r : [...r, [l[i], l[i + 1]]]), [])), 'NonZero')) : null;
  const c = [0, 1].map((e) => [Math.min(...casco.map((q) => q[e])), Math.max(...casco.map((q) => q[e]))]), cx = (c[0][0] + c[0][1]) / 2;
  const b = letras && letras.bounds(), nomeEm = b && [cx, c[1][0] - 2 - (b.max[1] - b.min[1]) / 2];
  const doNome = b ? [[b.min[0], b.min[1]], [b.max[0], b.min[1]], [b.max[0], b.max[1]], [b.min[0], b.max[1]]].map(([x, y]) => [x + nomeEm[0], y + nomeEm[1]]) : [];

  // o tamanho: o menor que cabe e o que para em pé
  const altura = peso.centro[2] - z0 + esp - desce, [px, py] = peso.centro;
  const cabe = menorBase(p.formato, [...casco.map((q) => [...q, folga + 1.6]), ...doNome.map((q) => [...q, 1])], cx);
  const boa = menorBase(p.formato, [...casco.map((q) => [...q, BASE_PES.beira]), ...doNome.map((q) => [...q, BASE_PES.beiraNome]), [px, py, altura * Math.tan((BASE_PES.firmeza * Math.PI) / 180)]], cx);
  const maximo = (q) => (BASE_PES.maior * q.largura) / Math.max(q.largura, q.fundo);
  if (cabe.largura > maximo(cabe)) throw new ErroNaPeca(`A base não cabe na mesa da A1: o pé${letras ? ' e o nome pedem' : ' pede'} ${Math.ceil(Math.max(cabe.largura, cabe.fundo))} mm.`);
  const sugerida = Math.min(maximo(boa), Math.ceil(boa.largura)), pedida = Number(p.largura) > 0 ? Number(p.largura) : 0;
  let b0 = boa, largura = pedida || sugerida;
  if (pedida && pedida < boa.largura) b0 = cabe;
  if (largura < cabe.largura) { largura = Math.ceil(cabe.largura * 10) / 10; avisos.push(`Com ${mm(pedida)} mm o pé${letras ? ' ou o nome sairia' : ' sairia'} da base: ela ficou com ${mm(largura)} mm.`); }
  if (largura > maximo(b0)) largura = Math.floor(maximo(b0));
  const q = { ...b0, largura, fundo: (b0.fundo / b0.largura) * largura }, contorno = contornoDaBase(p.formato, q), depois = anguloDeTombar(contorno, [px, py, altura]);
  if (depois < 5) avisos.push(depois <= 0 ? 'Com este tamanho a peça ainda tomba: o peso fica fora da base. Aumente a base.' : 'Com este tamanho a peça fica fácil de tombar. Aumente a base.');

  // a base: o contorno com o canto de baixo e o de cima quebrados
  const desenho = guardar(new CrossSection([contorno], 'Positive')), anel = (d, z) => (d ? guardar(desenho.offset(-d, 'Miter', 4)) : desenho).toPolygons()[0].map(([x, y]) => [x, y, z]);
  let corpo = guardar(Manifold.hull([...anel(CHANFRO, 0), ...anel(0, CHANFRO), ...anel(0, esp - ACABA), ...anel(ACABA, esp)]));
  const tirar = [];
  if (pino) {
    const R = pino.D / 2 + folga, fundo = esp - PAREDE;
    for (const [x, y] of pino.furos) tirar.push(guardar(guardar(Manifold.cylinder(fundo + PASSA, R, R, 40)).translate([x, y, esp - fundo])), guardar(guardar(Manifold.cylinder(CHANFRO + 0.01, R, R + CHANFRO, 40)).translate([x, y, esp - CHANFRO])));
  } else {
    // fresta e parede mais finas que o bico faz somem; a entrada é quebrada em dois degraus
    const furo = guardar(guardar(sombra.offset(folga + PAREDE / 2, 'Round', 2, 32)).offset(-PAREDE / 2, 'Round', 2, 32)), rebaixo = guardar(furo.simplify(0.02));
    const poco = (d, z) => tirar.push(guardar(guardar((d ? guardar(rebaixo.offset(d, 'Round', 2, 32)) : rebaixo).extrude(esp - z + PASSA)).translate([0, 0, z])));
    poco(0, esp - desce - COLA);
    poco(CHANFRO / 2, esp - CHANFRO);
    poco(CHANFRO, esp - CHANFRO / 2);
  }
  corpo = guardar(corpo.subtract(guardar(Manifold.union(tirar))));
  if (corpo.status() !== 'NoError' || corpo.isEmpty()) throw new ErroNaPeca('Não consegui montar a base. Confira a peça em Consertar › Conferir.');
  const nome = letras ? guardar(guardar(letras.extrude(BASE_PES.relevo)).translate([nomeEm[0], nomeEm[1], esp])) : null;
  const encaixe = pino ? (pino.D === FIO ? 'fio' : 'pino') : 'pe';
  return {
    base: corpo, nome, desce, z0, esp, folga, pino,
    info: { formato: p.formato, largura, fundo: q.fundo, espessura: esp, sugerida, antes, depois, encaixe, entra: desce, pinos: pino ? pino.furos.length : 0, D: pino ? pino.D : 0, comprimento: pino ? Math.round((pino.L + esp - PAREDE - COLA) * 10) / 10 : 0, avisos },
  };
}

const triangulos = (s, d = [0, 0, 0]) => {
  const { V, T } = malhaDoSolido(s), pos = new Float32Array(T.length * 3);
  for (let i = 0; i < T.length; i++) for (let e = 0; e < 3; e++) pos[i * 3 + e] = V[T[i] * 3 + e] + d[e];
  return pos;
};

/** A prévia: { base, nome (triângulos, 9 números cada), sobe (quanto a peça sobe), ...info }. Não muda a malha. */
export function verBase(malha, p = {}) {
  const lixo = [], guardar = (x) => { lixo.push(x); return x; };
  try {
    const r = montar(malha, p, guardar), d = [0, 0, r.z0];
    return { ...r.info, base: triangulos(r.base, d), letras: r.nome ? triangulos(r.nome, d) : null, sobe: r.esp - r.desce };
  } finally {
    for (const x of lixo) x.delete();
  }
}

/** Põe a base ao lado da peça. Muda a malha. Devolve o resumo de "montar", com { nome, novos, painel }. */
export function porBase(malha, p = {}) {
  const lixo = [], guardar = (x) => { lixo.push(x); return x; };
  levarParaPlaca(malha);
  try {
    const r = montar(malha, p, guardar), { info, pino } = r, { Manifold } = biblioteca('manifold'), objeto = malha.objetos[p.objeto], io = p.objeto;
    const filamento = Math.max(1, Math.round(Number(p.filamento)) || 1), corNome = Math.max(1, Math.round(Number(p.corNome)) || filamento), nomeDaPeca = objeto.nome;
    const nova = { posicoes: [], indices: [], objetos: [], filamentos: [], pinturaCor: null, pinturaOutros: null, corSuave: null };
    const parte = ({ V, T }, nome, extrusora) => {
      const v = nova.posicoes.length / 3, t = nova.indices.length / 3;
      for (const x of V) nova.posicoes.push(x);
      for (const i of T) nova.indices.push(i + v);
      return { nome, subtipo: 'normal_part', primeiroTriangulo: t, numTriangulos: T.length / 3, primeiroVertice: v, numVertices: V.length / 3, matriz: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], extrusora, config: [] };
    };
    const peca = (nome, partes, pin) => nova.objetos.push({ nome, primeiroTriangulo: partes[0].primeiroTriangulo, numTriangulos: partes.reduce((n, x) => n + x.numTriangulos, 0), extrusora: partes[0].extrusora, imprimivel: true, config: [], montagem: null, matriz: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], pino: pin, partes });
    const entreQuem = [nomeDaPeca, `Base de ${nomeDaPeca}`];
    peca(entreQuem[1], [parte(malhaDoSolido(r.base), 'Base', filamento), ...(r.nome ? [parte(malhaDoSolido(r.nome), `Nome "${p.texto || ''}"`, corNome)] : [])], { entre: entreQuem, base: true });
    if (pino) {
      // os furos no pé, um por parte que eles tocam
      const R = pino.D / 2 + r.folga, furos = guardar(Manifold.union(pino.furos.flatMap(([x, y]) => [
        guardar(guardar(Manifold.cylinder(pino.L + PASSA, R, R, 40)).translate([x, y, r.z0 - PASSA])), guardar(guardar(Manifold.cylinder(CHANFRO, R + CHANFRO, R, 40)).translate([x, y, r.z0])),
      ])));
      for (const { k } of partesDo(malha, objeto)) {
        const pega = prepararParte(malha, k, guardar), corpo = guardar(pega.entrada.m.subtract(furos));
        if (pega.entrada.m.volume() - corpo.volume() > 1e-3) trocarCorpo(malha, pega, corpo, pega.filamento);
      }
      if (pino.D !== FIO) pino.furos.forEach((_, n) => {
        const trab = { P0: new Float64Array(0), nV0: 0, novos: new ArrayCrescente(Float64Array, 1024) }, lado = criarSolto(trab, { tipo: 'pino', D: pino.D, L: info.comprimento }), V = trab.novos.final();
        let z = Infinity;
        for (let i = 2; i < V.length; i += 3) z = Math.min(z, V[i]);
        for (let i = 2; i < V.length; i += 3) V[i] -= z;
        const nome = `Pino${pino.furos.length > 1 ? ` ${n + 1}` : ''} Ø${pino.D} · ${nomeDaPeca} na base`;
        peca(nome, [parte({ V, T: lado.T.final() }, nome, filamento)], { entre: entreQuem });
      });
    }
    nova.posicoes = Float64Array.from(nova.posicoes);
    nova.indices = Uint32Array.from(nova.indices);
    for (const f of [filamento, corNome]) garantirFilamentos(malha, f, null, []);
    const n0 = malha.objetos.length;
    juntarMalhas(malha, nova);
    const novos = nova.objetos.map((_, i) => n0 + i), avisos = [...info.avisos];
    for (const i of novos) avisos.push(...colocarGrupo(malha, [i]).avisos);
    if (malha.pinturaCor) atualizarResumo(malha);
    if (malha.arquivo3mf) malha.arquivo3mf.ordemPreservada = false;
    return { ...info, nome: nomeDaPeca, objeto: io, novos, avisos, painel: { avisos } };
  } finally {
    for (const x of lixo) x.delete();
  }
}
