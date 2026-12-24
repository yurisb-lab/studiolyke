// Fatia de teste da emenda (etapa 2.7). Depois de dividir uma peça (Caber na A1 ou
// Dividir automático), cada emenda pode virar duas pecinhas pequenas: uma fatia de cada
// parte, com uns 15 mm de cada lado da emenda, o mesmo rasgo do conector (com a folga do
// perfil), o número gravado e as cores da peça. Imprime em poucos minutos e mostra se o
// encaixe entra e se a cola deixa alinhado, sem imprimir a peça inteira.
//
// Como sai:
//   1. as duas partes voltam ao lugar da montagem (pelos pontos guardados no corte);
//   2. cada uma é cortada por um plano paralelo à emenda, a "espessura" dela, e o lado
//      de lá é jogado fora (o mesmo corte do "pôr de pé": a tampa fecha a peça e a
//      pintura continua). Em "Só em volta do conector" mais quatro planos cortam um
//      retângulo em volta do conector (e do número, se estiver perto);
//   3. ficam só os pedaços que tocam a emenda (num rendilhado, os pedacinhos soltos que
//      o corte separou cairiam na impressão);
//   4. cada fatia deita pela face cortada, com a face da emenda para cima (o rasgo fica
//      aberto em cima, sem suporte); o conector solto (biscoito ou pino) vai junto;
//   5. tudo numa malha nova, na placa 1 (o app abre como modelo novo, como a placa de
//      teste de folga; o trabalho atual fica guardado).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { IDENTIDADE, garantirEstrutura } from '../../base/projeto.js';
import { atualizarResumo } from '../../base/pintura.js';
import { reordenarTriangulos } from '../../base/mesa/organizar.js';
import { juntarMalhas } from '../../base/mesa/adicionar.js';
import { arrumar } from '../../base/mesa/placas.js';
import { levarParaPlaca, deslocarObjeto } from '../../base/placas.js';
import { gruposDeMontagem, voltaParaMontagem } from '../nucleo/montagem.js';
import { baseDoPlano } from '../nucleo/membrana.js';
import { casco2d, cabeNoQuadrado, ladoUtil } from '../nucleo/divisao.js';
import { boca, nomeDoConector, saiSolto } from '../nucleo/encaixes.js';
import { cortarComPlanos } from './cortar.js';
import { ErroRecorte, novoTrabalho, rotacaoParaBaixo } from './recortar.js';
import { criarSolto } from './conectores.js';
import { filamentoDaDobradica } from './dobradica.js';
import { ESPESSURA_FATIA, ESPESSURA_MIN, ESPESSURA_MAX, FACE_GRANDE, fundoDaEmenda, espessuraDaFatia, tamanhoDaEmenda, sugerirSoConector } from '../nucleo/fatia.js';

export const MARGEM_CONECTOR = 6; // mm de peça em volta da boca do conector ("só em volta")
export const MARGEM_NUMERO = 3; // mm em volta do número gravado
const NA_EMENDA = 0.1; // mm: ponto a menos disso do plano da emenda está nela
const SOBRA_EMENDA = 0.3; // mm em volta da face, na fatia da emenda inteira

export { ESPESSURA_FATIA, ESPESSURA_MIN, ESPESSURA_MAX, FACE_GRANDE, fundoDaEmenda, espessuraDaFatia, tamanhoDaEmenda, sugerirSoConector };

/** Erro com texto para o Yuri. */
export class ErroFatia extends Error {}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const fmt = (x) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/** A emenda a-b do grupo (peça dividida): { grupo, emenda, partes: [io de a, io de b] }. */
export function acharEmenda(m, grupo, a, b) {
  const g = gruposDeMontagem(m).find((x) => x.id === grupo);
  if (!g) throw new ErroFatia('Essa peça dividida não existe mais: divida de novo.');
  const lo = Math.min(a, b), hi = Math.max(a, b);
  const e = g.emendas.find((x) => x.a === lo && x.b === hi);
  if (!e) throw new ErroFatia(`As partes ${lo} e ${hi} não se colam (não há emenda entre elas).`);
  const pa = g.partes.find((p) => p.numero === lo), pb = g.partes.find((p) => p.numero === hi);
  if (!pa || !pb) throw new ErroFatia(`A parte ${pa ? hi : lo} não existe mais: divida de novo.`);
  return { grupo: g, emenda: e, partes: [pa.io, pb.io] };
}

/**
 * Retângulo em volta do conector maior (e do número, se ele ficar perto), na base do
 * plano: { cx, cy, du: [ux, uy], hu, hv } (centro, direção do lado comprido e as meias
 * medidas). null se a emenda não tem conector.
 */
export function retanguloDoConector(e) {
  const lista = (e && e.conectores) || [];
  if (!lista.length || lista.some((c) => c.tipo === 'dobradica')) return null; // (a dobradiça ocupa a face inteira)
  const tam = (c) => { const b = boca(c); return b.a * b.b; };
  const c = [...lista].sort((x, y) => tam(y) - tam(x))[0];
  const b = boca(c);
  const ang = c.tipo === 'biscoito' ? c.ang || 0 : 0;
  const du = [Math.cos(ang), Math.sin(ang)], dv = [-du[1], du[0]];
  const pts = [];
  const canto = (x, y, ex, ey, hx, hy) => {
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) pts.push([x + ex[0] * sx * hx + ey[0] * sy * hy, y + ex[1] * sx * hx + ey[1] * sy * hy]);
  };
  canto(c.x, c.y, du, dv, b.a + MARGEM_CONECTOR, b.b + MARGEM_CONECTOR);
  // o número entra se estiver a até 25 mm do conector (senão a fatia ficaria grande)
  const l = e.lugar;
  if (l && Math.hypot(l.x - c.x, l.y - c.y) < 25 + l.L / 2) {
    const ex = [Math.cos(l.ang), Math.sin(l.ang)], ey = [-ex[1], ex[0]];
    canto(l.x, l.y, ex, ey, l.L / 2 + MARGEM_NUMERO, l.H / 2 + MARGEM_NUMERO);
  }
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [x, y] of pts) {
    const pu = x * du[0] + y * du[1], pv = x * dv[0] + y * dv[1];
    u0 = Math.min(u0, pu); u1 = Math.max(u1, pu); v0 = Math.min(v0, pv); v1 = Math.max(v1, pv);
  }
  const mu = (u0 + u1) / 2, mv = (v0 + v1) / 2;
  return { cx: mu * du[0] + mv * dv[0], cy: mu * du[1] + mv * dv[1], du, hu: (u1 - u0) / 2, hv: (v1 - v0) / 2 };
}

// ---------------------------------------------------------------------------

/**
 * Monta a fatia de teste da emenda a-b do grupo. Não muda a malha m.
 * opcoes: { grupo, a, b, espessura (mm), tamanho: 'emenda' | 'conector' }.
 * Devolve { malha (nova, com as duas fatias e os conectores soltos na placa 1), info, avisos }.
 * info = { peca, a, b, espessura, tamanho, fatias: [{ nome, numero, medidas, inteira }],
 *          soltos: [nomes], nome (sugestão de nome do arquivo) }.
 */
export function criarFatiaDeTeste(m, { grupo, a, b, espessura = ESPESSURA_FATIA, tamanho = 'emenda' } = {}) {
  const { grupo: g, emenda: e, partes } = acharEmenda(m, grupo, a, b);
  if (!e.plano || !e.caixa) throw new ErroFatia('Esta divisão é de uma versão antiga do app: desfaça e divida de novo para montar a fatia.');
  const avisos = [];
  const n = unit(e.plano.n), off = e.plano.off;
  const base = baseDoPlano(n);
  const d = espessuraDaFatia(e, espessura);
  if (Number.isFinite(Number(espessura)) && d > Number(espessura) + 1e-9 && d > ESPESSURA_MIN) {
    avisos.push(`A fatia ficou com ${fmt(d)} mm de cada lado: o furo do conector é fundo e precisa caber inteiro, com parede.`);
  }
  // em volta do conector: o retângulo (na base do plano)
  let ret = null;
  if (tamanho === 'conector') {
    ret = retanguloDoConector(e);
    if (!ret && (e.conectores || []).some((c) => c.tipo === 'dobradica')) avisos.push('A dobradiça ocupa a face inteira: a fatia pegou a emenda toda.');
    else if (!ret) avisos.push('Esta emenda não tem conector (só cola): a fatia pegou a emenda inteira.');
  }
  const soConector = !!ret;
  // a emenda inteira também é recortada no contorno da face (com uma sobra, para os planos
  // não passarem rente aos lados da peça): o que a fatia pegaria além da emenda (o começo
  // da barra de cima de um arco, por exemplo) fica de fora
  if (!ret) {
    const [x0, y0, x1, y1] = e.caixa;
    ret = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, du: [1, 0], hu: (x1 - x0) / 2 + SOBRA_EMENDA, hv: (y1 - y0) / 2 + SOBRA_EMENDA };
  }
  const naBase = (x, y, h = 0) => [0, 1, 2].map((k) => n[k] * (off + h) + base.u[k] * x + base.v[k] * y);
  // direções do retângulo em 3D
  const lados = ret ? (() => {
    const du = ret.du, dv = [-du[1], du[0]];
    const U = [0, 1, 2].map((k) => base.u[k] * du[0] + base.v[k] * du[1]);
    const V = [0, 1, 2].map((k) => base.u[k] * dv[0] + base.v[k] * dv[1]);
    const C = naBase(ret.cx, ret.cy);
    const mais = (dir, h) => C.map((x, k) => x + dir[k] * h);
    return [
      { origem: mais(U, ret.hu), normal: U },
      { origem: mais(U, -ret.hu), normal: U.map((x) => -x) },
      { origem: mais(V, ret.hv), normal: V },
      { origem: mais(V, -ret.hv), normal: V.map((x) => -x) },
    ];
  })() : [];
  // o que conta como "na emenda" (na base do plano): o retângulo das faces e o do conector
  const naEmenda = (x, y) => {
    if (x < e.caixa[0] - 0.5 || x > e.caixa[2] + 0.5 || y < e.caixa[1] - 0.5 || y > e.caixa[3] + 0.5) return false;
    if (!ret) return true;
    const px = x - ret.cx, py = y - ret.cy, dv = [-ret.du[1], ret.du[0]];
    return Math.abs(px * ret.du[0] + py * ret.du[1]) <= ret.hu + 0.5 && Math.abs(px * dv[0] + py * dv[1]) <= ret.hv + 0.5;
  };

  const fatias = [];
  const info = { peca: g.peca, a: e.a, b: e.b, espessura: d, tamanho: soConector ? 'conector' : 'emenda', fatias: [], soltos: [] };
  let nova = null;
  const naoCabe = [];
  [e.a, e.b].forEach((numero, k) => {
    const io = partes[k];
    const o = m.objetos[io];
    const T = voltaParaMontagem(m, o);
    if (!T) throw new ErroFatia(`"${o.nome}" mudou de tamanho ou foi espelhada depois da divisão: volte o tamanho (100 %) para montar a fatia.`);
    const sub = extrairObjeto(m, io, T);
    // de que lado da emenda a parte fica
    const s = ladoDaEmenda(sub, n, off);
    const planos = [{ origem: n.map((x) => x * (off + s * d)), normal: n.map((x) => x * s) }, ...lados];
    let inteira = false;
    try {
      cortarComPlanos(sub, { planos, objetos: sub.objetos.map((_, i) => i), descartar: '+', posicao: 'no-lugar', nome: 'Fatia de teste' });
    } catch (erro) {
      if (!(erro instanceof ErroRecorte) || !/não atravessa/.test(erro.message)) throw erro;
      inteira = true; // a parte é mais fina que a fatia: vai inteira
    }
    const ficou = soPedacosDaEmenda(sub, n, off, base, naEmenda);
    if (!ficou) throw new ErroFatia(`Não achei a face da emenda em "${o.nome}". Divida de novo e tente outra vez.`);
    // deita pela face cortada (a de lá), com a emenda para cima
    deitar(sub, n.map((x) => x * s));
    // gira na mesa: o lado reto da fatia junto da borda, ou na diagonal se só assim cabe
    if (!assentar(sub)) naoCabe.push(numero);
    const nome = `${g.peca} · ${numero} (fatia)`;
    sub.objetos.forEach((x, i) => {
      x.nome = sub.objetos.length > 1 ? `${nome} ${i + 1}` : nome;
      if (x.partes.length === 1) x.partes[0].nome = x.nome;
    });
    const c = caixaDe(sub);
    fatias.push({ nome, numero, medidas: c.max.map((x, i) => Math.round((x - c.min[i]) * 10) / 10), inteira });
    if (inteira && !soConector) avisos.push(`A parte ${numero} é mais fina que a fatia: foi inteira.`);
    if (!nova) nova = sub;
    else juntarMalhas(nova, sub);
  });
  // os conectores soltos (o ímã é comprado: não sai peça)
  const fil = m.objetos[partes[0]].extrusora || 1;
  const usados = soConector ? [maiorConector(e)] : e.conectores || [];
  for (const c of usados) {
    if (!c || !saiSolto(c)) continue;
    const solto = malhaDoSolto(c, fil);
    if (!solto) continue;
    juntarMalhas(nova, solto);
    info.soltos.push(solto.objetos[0].nome);
  }
  if (usados.some((c) => c && c.tipo === 'ima')) avisos.push('Os ímãs não saem na fatia: use dois ímãs de verdade para testar (antes, junte os dois e marque as faces de fora).');
  const fios = usados.filter((c) => c && c.tipo === 'fio');
  if (fios.length) avisos.push(`O pino é de filamento: corte ${fios.length === 1 ? 'um pedaço' : `${fios.length} pedaços`} de ${fmt(fios[0].L)} mm do próprio filamento de 1,75 mm.`);
  for (const c of usados) if (c && c.tipo === 'dobradica') avisos.push(`O eixo da dobradiça é de filamento: enfie pelo furinho do lado um pedaço de ${fmt(filamentoDaDobradica(c))} mm do próprio filamento de 1,75 mm.`);
  // a malha nova: filamentos e configuração da peça, tudo na placa 1
  nova.filamentos = (m.filamentos || []).map((f) => ({ ...f }));
  // do arquivo da peça só vai a configuração do projeto (impressora, filamentos); as
  // miniaturas e os ajustes de camada eram da peça inteira
  nova.arquivo3mf = m.arquivo3mf ? {
    ...m.arquivo3mf,
    extras: (m.arquivo3mf.extras || []).filter((x) => x.caminho === 'Metadata/project_settings.config'),
    ordemPreservada: false,
  } : null;
  nova.placas = [{ id: 1, nome: '', bloqueada: false, objetos: nova.objetos.map((_, i) => i), config: [] }];
  garantirEstrutura(nova);
  for (const o of nova.objetos) { o.matriz = null; delete o.montada; }
  levarParaPlaca(nova);
  arrumar(nova, 0, (io, dd) => deslocarObjeto(nova, io, dd));
  if (naoCabe.length) avisos.push(`A fatia ${naoCabe.length === 1 ? `da parte ${naoCabe[0]} é maior` : 'das duas partes é maior'} que a mesa: use "Só em volta do conector".`);
  else if (nova.placas.length > 1) avisos.push(`As fatias não couberam numa placa só (foram para ${nova.placas.length}): ${soConector ? 'diminua a espessura' : 'use "Só em volta do conector"'} para imprimir tudo de uma vez.`);
  if (nova.pinturaCor) atualizarResumo(nova);
  info.fatias = fatias;
  info.nome = `Fatia_de_teste_${e.a}-${e.b}_${g.peca}`;
  return { malha: nova, info, avisos };
}

// ---------------------------------------------------------------------------

/** O conector maior da emenda (o do "só em volta"). */
function maiorConector(e) {
  const lista = e.conectores || [];
  const tam = (c) => { const b = boca(c); return b.a * b.b; };
  return [...lista].sort((x, y) => tam(y) - tam(x))[0] || null;
}

/**
 * Copia o objeto io para uma malha nova, com os pontos levados pela volta T (giro R e
 * deslocamento t) e a pintura junto. Só os vértices usados.
 */
export function extrairObjeto(m, io, T) {
  const o = m.objetos[io];
  const t0 = o.primeiroTriangulo, nt = o.numTriangulos;
  const idx = m.indices, P = m.posicoes;
  const mapa = new Map();
  const indices = new Uint32Array(nt * 3);
  const usados = [];
  for (let i = 0; i < nt * 3; i++) {
    const v = idx[t0 * 3 + i];
    let k = mapa.get(v);
    if (k === undefined) { k = usados.length; mapa.set(v, k); usados.push(v); }
    indices[i] = k;
  }
  const posicoes = new Float32Array(usados.length * 3);
  const { R, t } = T;
  usados.forEach((v, k) => {
    const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
    for (let e = 0; e < 3; e++) posicoes[k * 3 + e] = R[e][0] * x + R[e][1] * y + R[e][2] * z + t[e];
  });
  const faixa = (pint, campo) => {
    if (!pint) return null;
    const ini = pint.inicio, a = ini[t0], b = ini[t0 + nt];
    const inicio = new Uint32Array(nt + 1);
    for (let i = 0; i <= nt; i++) inicio[i] = ini[t0 + i] - a;
    const dados = pint[campo].slice(a, b);
    return campo === 'codigos' ? { codigos: dados, inicio, resumo: null } : { atributos: dados, inicio };
  };
  const objeto = {
    ...o,
    matriz: null,
    primeiroTriangulo: 0,
    config: (o.config || []).map((x) => [...x]),
    partes: o.partes.map((pt) => ({ ...pt, primeiroTriangulo: pt.primeiroTriangulo - t0, primeiroVertice: 0, numVertices: 0, matriz: IDENTIDADE, config: (pt.config || []).map((x) => [...x]) })),
  };
  delete objeto.montada;
  return {
    posicoes,
    indices,
    objetos: [objeto],
    avisos: [],
    filamentos: (m.filamentos || []).map((f) => ({ ...f })),
    placas: [{ id: 1, nome: '', bloqueada: false, objetos: [0], config: [] }],
    pinturaCor: faixa(m.pinturaCor, 'codigos'),
    pinturaOutros: faixa(m.pinturaOutros, 'atributos'),
    corSuave: m.corSuave ? m.corSuave.slice(t0 * 9, (t0 + nt) * 9) : null,
    arquivo3mf: null,
  };
}

/** +1 ou −1: de que lado do plano (n, off) fica a maior parte da malha. */
function ladoDaEmenda(sub, n, off) {
  const p = sub.posicoes;
  let soma = 0;
  for (let v = 0; v < p.length / 3; v++) soma += p[v * 3] * n[0] + p[v * 3 + 1] * n[1] + p[v * 3 + 2] * n[2] - off;
  return soma >= 0 ? 1 : -1;
}

/**
 * Deixa só os pedaços (cascas ligadas por vértices) que tocam a emenda: algum ponto no
 * plano dela, dentro do retângulo das faces (e do conector, no "só em volta"). Arruma as
 * faixas dos objetos e das partes e tira os vértices que sobraram. Devolve false se
 * nenhum pedaço toca a emenda.
 */
function soPedacosDaEmenda(sub, n, off, base, naEmenda) {
  const p = sub.posicoes, idx = sub.indices;
  const nV = p.length / 3, nT = idx.length / 3;
  const pai = new Int32Array(nV);
  for (let v = 0; v < nV; v++) pai[v] = v;
  const raiz = (v) => { while (pai[v] !== v) { pai[v] = pai[pai[v]]; v = pai[v]; } return v; };
  for (let t = 0; t < nT; t++) {
    const a = raiz(idx[t * 3]);
    for (let k = 1; k < 3; k++) { const b = raiz(idx[t * 3 + k]); if (a !== b) pai[b] = a; }
  }
  const toca = new Uint8Array(nV);
  let algum = false;
  for (let v = 0; v < nV; v++) {
    const q = [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]];
    if (Math.abs(dot(q, n) - off) > NA_EMENDA) continue;
    if (!naEmenda(dot(q, base.u), dot(q, base.v))) continue;
    toca[raiz(v)] = 1;
    algum = true;
  }
  if (!algum) return false;
  const ordem = [];
  const fica = new Uint8Array(nT);
  for (let t = 0; t < nT; t++) if (toca[raiz(idx[t * 3])]) { fica[t] = 1; ordem.push(t); }
  if (ordem.length < nT) {
    // as faixas de cada parte e de cada objeto, contando só o que fica
    const antes = new Uint32Array(nT + 1);
    for (let t = 0; t < nT; t++) antes[t + 1] = antes[t] + fica[t];
    const novaFaixa = (f) => ({ primeiroTriangulo: antes[f.primeiroTriangulo], numTriangulos: antes[f.primeiroTriangulo + f.numTriangulos] - antes[f.primeiroTriangulo] });
    reordenarTriangulos(sub, Uint32Array.from(ordem));
    sub.objetos = sub.objetos.map((o) => ({
      ...o,
      ...novaFaixa(o),
      partes: o.partes.map((pt) => ({ ...pt, ...novaFaixa(pt) })).filter((pt) => pt.numTriangulos > 0),
    })).filter((o) => o.numTriangulos > 0 && o.partes.length);
  }
  // só os vértices usados
  const I = sub.indices;
  const novo = new Int32Array(nV).fill(-1);
  let k = 0;
  for (let i = 0; i < I.length; i++) { const v = I[i]; if (novo[v] < 0) novo[v] = k++; I[i] = novo[v]; }
  const pos = new Float32Array(k * 3);
  for (let v = 0; v < nV; v++) if (novo[v] >= 0) pos.set(p.subarray(v * 3, v * 3 + 3), novo[v] * 3);
  sub.posicoes = pos;
  for (const o of sub.objetos) for (const pt of o.partes) { pt.primeiroVertice = 0; pt.numVertices = 0; }
  sub.placas = [{ id: 1, nome: '', bloqueada: false, objetos: sub.objetos.map((_, i) => i), config: [] }];
  return true;
}

/** Gira a malha para a direção "baixo" ficar para baixo e a apoia na mesa (z = 0). */
function deitar(sub, baixo) {
  const R = rotacaoParaBaixo(baixo);
  const p = sub.posicoes;
  let zmin = Infinity;
  for (let v = 0; v < p.length / 3; v++) {
    const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2];
    for (let e = 0; e < 3; e++) p[v * 3 + e] = R[e][0] * x + R[e][1] * y + R[e][2] * z;
    if (p[v * 3 + 2] < zmin) zmin = p[v * 3 + 2];
  }
  for (let v = 0; v < p.length / 3; v++) p[v * 3 + 2] -= zmin;
}

/**
 * Gira a fatia em volta do eixo Z para a caixa dela ficar a menor (o lado reto junto da
 * borda) ou, se só assim couber, na diagonal da mesa. Devolve false se não cabe.
 */
function assentar(sub) {
  const p = sub.posicoes, nV = p.length / 3;
  const xs = new Float64Array(nV), ys = new Float64Array(nV);
  for (let v = 0; v < nV; v++) { xs[v] = p[v * 3]; ys[v] = p[v * 3 + 1]; }
  const r = cabeNoQuadrado(casco2d(xs, ys), ladoUtil());
  if (!r) return false;
  const c = Math.cos(-r.angulo), sn = Math.sin(-r.angulo);
  for (let v = 0; v < nV; v++) {
    const x = xs[v], y = ys[v];
    p[v * 3] = c * x - sn * y;
    p[v * 3 + 1] = sn * x + c * y;
  }
  return true;
}

function caixaDe(sub) {
  const p = sub.posicoes;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let v = 0; v < p.length / 3; v++) for (let e = 0; e < 3; e++) { const x = p[v * 3 + e]; if (x < min[e]) min[e] = x; if (x > max[e]) max[e] = x; }
  return { min, max };
}

/** O conector solto (biscoito ou pino), deitado na mesa, como uma malha de um objeto. */
function malhaDoSolto(c, fil) {
  const trab = novoTrabalho({ posicoes: new Float32Array(0) });
  const lado = criarSolto(trab, c);
  if (!lado || !lado.n) return null;
  const indices = lado.T.final();
  const posicoes = Float32Array.from(trab.novos.final());
  const nome = nomeDoConector(c);
  return {
    posicoes,
    indices,
    objetos: [{
      nome, primeiroTriangulo: 0, numTriangulos: indices.length / 3, extrusora: fil, imprimivel: true, config: [], matriz: null,
      partes: [{ nome, subtipo: 'normal_part', primeiroTriangulo: 0, numTriangulos: indices.length / 3, primeiroVertice: 0, numVertices: 0, matriz: IDENTIDADE, extrusora: fil, config: [] }],
    }],
    avisos: [],
    pinturaCor: null,
    pinturaOutros: null,
    corSuave: null,
  };
}
