// Operação: encaixar peças separadas, no formato da peça (etapa 2.10b) ou com pino (2.10c).
//
// Para modelos que já chegam em peças (Tripo, Meshy). Em cada encontro escolhido, a peça
// que entra vira a raiz (afinando para dentro, onde ela se enterra na outra) e a que recebe
// ganha o buraco no mesmo formato, com folga, chanfro na entrada e lugar da cola no fundo.
// Peças já assentadas face com face só ganham a folga, o chanfro e a cola. As que quase só
// se encostam ganham um ou dois pinos soltos, com furo nas duas.
//
//   - a conta de cada encontro é de js/oficina/nucleo/encaixe-formato.js (na posição montada);
//   - quem corta é o manifold-3d: as peças continuam fechadas, e o que ele não mexe volta
//     igual, com a pintura inteira;
//   - depois de cortar, confere se a peça sai reto pela direção de montar. Se bater em
//     alguma coisa, aquele encontro fica como estava e o app avisa;
//   - a folga dita no resumo é MEDIDA na malha final;
//   - onde a peça de fora ficaria com menos de 1,2 mm, a raiz afina mais (2.10c).
// As peças continuam no lugar delas (na placa ou montadas); os pinos vão deitados ao lado.
//
// Receita: { pares: [{ entra: [objeto, parte], recebe: [objeto, parte], modo: 'formato' |
//   'folga' (só abre a folga, sem raiz nem cola) | 'pino', direcao: [x, y, z] (de sair, na posição
//   montada), profundidade: mm ou null (inteira) }], folga, chanfro (true/false), montagem,
//   escala: { fator, objetos } (o tamanho mudou depois: as peças crescem antes do encaixe, e
//   a folga, os pinos e a parede continuam os mesmos) }
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { ArrayCrescente } from '../../base/malha.js';
import { biblioteca, temBiblioteca } from '../../base/bibliotecas.js';
import { corSimples, parteEspelhada, atualizarResumo } from '../../base/pintura.js';
import { folha, pintarPorRegiao } from '../../base/io/pintura-bambu.js';
import { filamentoDaParte } from '../../base/projeto.js';
import { LevarCores } from '../../base/cor-suave.js';
import { caixaDosObjetos, escala as matrizDaEscala, transformarVertices, verticesDosObjetos } from '../../base/pecas.js';
import { acharLugar, levarParaPlaca, origemPlaca, placaDeCadaObjeto, AFASTAMENTO } from '../../base/placas.js';
import { eixosDe, EncaixeNoFormato, BEIRADA } from '../nucleo/encaixe-formato.js';
import { posicoesDeMontagem, pecasDaMalha, amostras, noEncontro, naPosicao, Raios, PERTO } from '../nucleo/encontros.js';
import { GradeDeTriangulos } from '../nucleo/membrana.js';
import { distanciaPontoTriangulo } from '../nucleo/selecao.js';
import { paraManifold, ErroBooleana } from './booleana.js';
import { corNoTriangulo, naOrdemDoArquivo } from './fundir.js';
import { criarSolto } from './conectores.js';
import { base, cilindro, volumeJunto } from './pinos-recorte.js';
import { FOLGA, CHANFRO, PAREDE, COLA, PINO_PADRAO, DIAMETRO_MINIMO } from '../padroes.js';
import { FICHAS } from '../fichas.js';

const MARGEM = 3; // mm em volta do encontro
const MIUDO = 1; // mm³: lasca solta menor que isso sai (com aviso)
const PO = 0.01; // mm³: abaixo disso não é material, some sem aviso
const PRESO = 0.04; // parte do encontro que pode bater na saída (raspão)
const DENTRO = 0.97; // parte do cilindro da parede do pino que precisa estar dentro da peça
const PINOS = 2; // por encontro, quando cabem: com dois a peça não gira

export const encaixarPecas = {
  ...FICHAS['encaixar-pecas'],

  aplicar(malha, p, { aoProgresso = null } = {}) {
    const info = encaixarAsPecas(malha, p, { aoProgresso });
    return { volta: null, tela: 'refazer', info };
  },
};

/** Erro com texto para o Yuri. */
export class ErroEncaixe extends Error {}

/** Receita completa, dentro dos limites. */
export function paramsDoEncaixe(p = {}) {
  const folga = Number(p.folga);
  return {
    pares: (Array.isArray(p.pares) ? p.pares : []).map((q) => {
      const n = Math.hypot(...q.direcao) || 1, f = Number(q.profundidade);
      return {
        entra: q.entra.map(Number), recebe: q.recebe.map(Number), modo: ['folga', 'pino'].includes(q.modo) ? q.modo : 'formato',
        direcao: q.direcao.map((x) => x / n), profundidade: f > 0 ? Math.min(100, Math.max(2, f)) : null,
      };
    }),
    folga: p.folga != null && Number.isFinite(folga) ? Math.min(0.5, Math.max(0.05, folga)) : FOLGA,
    chanfro: p.chanfro !== false,
    montagem: !!p.montagem,
    escala: escalaDaReceita(p.escala),
  };
}

/** { fator, objetos } ou null (o tamanho não mudou). */
function escalaDaReceita(e) {
  if (!e || !Array.isArray(e.objetos) || !e.objetos.length) return null;
  const fator = Number(e.fator);
  if (!(fator >= 0.01 && fator <= 100)) throw new ErroEncaixe('Tamanho fora do possível: confira a medida.');
  return Math.abs(fator - 1) < 1e-9 ? null : { fator, objetos: [...new Set(e.objetos.map(Number))] };
}

/** Muda o tamanho das peças antes de encaixar: montadas, crescem juntas; espalhadas, cada uma no lugar dela. */
function mudarTamanho(malha, { fator, objetos }, montagem) {
  const lista = objetos.filter((io) => malha.objetos[io]);
  if (!lista.length) return;
  levarParaPlaca(malha); // (STL, OBJ e GLB: todas ganham posição, como em qualquer mudança de tamanho)
  const crescer = (l) => {
    const c = caixaDosObjetos(malha, l), antes = l.map((io) => malha.objetos[io].montagem);
    transformarVertices(malha, l, matrizDaEscala([fator, fator, fator], [(c.min[0] + c.max[0]) / 2, (c.min[1] + c.max[1]) / 2, c.min[2]]), verticesDosObjetos(malha, l));
    l.forEach((io, k) => { malha.objetos[io].montagem = antes[k]; }); // quem mede leva o tamanho em conta
  };
  if (montagem) lista.forEach((io) => crescer([io])); else crescer(lista);
  for (const io of lista) { const c = caixaDosObjetos(malha, [io]); malha.objetos[io].tamanho = [0, 1, 2].map((e) => c.max[e] - c.min[e]); }
}

/**
 * Encaixa as peças (muda a malha no fim; se der erro, ela fica como estava). Devolve { feitos, encontros: [{ entra, recebe
 * (nomes), feito, motivo, folga (medida, mm, do meio), folgaMin, afinou, recuou (a raiz afinou
 * pela parede), semPino (por que não coube pino: só abriu a folga), fina (mm² de parede fina), beirada
 * (mm² finos colados na emenda à vista), pontoFino (na posição montada), pinos }], frase, avisos }.
 */
export function encaixarAsPecas(malha, pEntrada = {}, opcoes = {}) {
  const p = paramsDoEncaixe(pEntrada);
  if (!p.escala) return encaixarTudo(malha, p, opcoes);
  const posicoes = malha.posicoes, objetos = malha.objetos;
  malha.posicoes = posicoes.slice();
  malha.objetos = objetos.map((o) => ({ ...o }));
  try {
    mudarTamanho(malha, p.escala, p.montagem);
    return encaixarTudo(malha, p, opcoes);
  } catch (e) {
    Object.assign(malha, { posicoes, objetos });
    throw e;
  }
}

function encaixarTudo(malha, p, { aoProgresso = null } = {}) {
  if (!temBiblioteca('manifold')) throw new ErroEncaixe('A biblioteca do encaixe (manifold) não carregou. Confira a internet e tente de novo.');
  if (!p.pares.length) throw new ErroEncaixe('Nenhum encontro escolhido para encaixar.');
  const wasm = biblioteca('manifold');
  const volta = p.montagem ? posicoesDeMontagem(malha) : null;
  if (p.montagem && !volta) throw new ErroEncaixe('A posição montada não está mais no modelo. Abra "Encaixar peças" de novo.');
  const lista = pecasDaMalha(malha, volta);
  const achar = ([io, ip]) => {
    const q = lista.find((x) => x.objeto === io && x.parte === ip);
    if (!q) throw new ErroEncaixe('Uma das peças do encaixe não está mais no modelo.');
    return q;
  };
  const avisos = [], encontros = [], pinos = [];
  const solidos = new Map(); // peça → { entrada, m (o sólido de agora), volumes (dos pedaços de antes), mudou }
  // grades de raios das peças como estavam (poucas por vez na memória)
  const grades = new Map();
  const raiosDe = (q) => {
    const g = grades.get(q) || new Raios(malha, q);
    grades.delete(q);
    if (grades.size >= 3) grades.delete(grades.keys().next().value);
    grades.set(q, g);
    return g;
  };
  const solidoDe = (q) => {
    let s = solidos.get(q);
    if (s) return s;
    const T = malha.indices.subarray(q.t0 * 3, q.t1 * 3), n = q.t1 - q.t0;
    const trab = { P0: malha.posicoes, nV0: malha.posicoes.length / 3 };
    let entrada;
    try {
      entrada = paraManifold(wasm, trab, T, n, { inverter: volumeAssinado(malha.posicoes, T) < 0, comChaves: false });
    } catch (e) {
      if (!(e instanceof ErroBooleana)) throw e;
      throw new ErroEncaixe(`"${q.nome}" não é fechada: use "Fechar cada peça", no Encaixar peças, antes.`);
    }
    const pedacos = entrada.m.decompose();
    s = { entrada, m: entrada.m, volumes: pedacos.map((x) => x.volume()), mudou: false };
    for (const x of pedacos) x.delete();
    solidos.set(q, s);
    return s;
  };
  try {
    p.pares.forEach((par, k) => {
      if (aoProgresso) aoProgresso((0.9 * k) / p.pares.length);
      const A = achar(par.entra), B = achar(par.recebe);
      if (A === B) throw new ErroEncaixe('Uma peça não encaixa nela mesma.');
      const r = { entra: A.nome, recebe: B.nome, feito: false, motivo: '', folga: null, folgaMin: null, afinou: false, recuou: false, fina: 0, beirada: 0, pontoFino: null, pinos: 0 };
      encontros.push(r);
      umEncontro(wasm, { malha, par, p, A, B, sA: solidoDe(A), sB: solidoDe(B), r, raiosDe, pinos });
      if (!r.feito) avisos.push(`"${A.nome}" em "${B.nome}" ficou como estava: ${r.motivo}.`);
      else if (r.semPino) avisos.push(`"${A.nome}" em "${B.nome}": ${r.semPino}. Abri a folga para elas assentarem: cole direto.`);
      else if (r.fina >= 5) avisos.push(`Em "${B.nome}", a parede em volta de "${A.nome}" ficou com menos de ${fmt(PAREDE)} mm em ${fmt(r.fina, 0)} mm²${r.semRecuo ? ' (afinar mais deixaria a raiz fraca)' : ''}: toque no encontro para ver onde. Confira no Bambu Studio antes de imprimir.`);
      else if (r.beirada >= 5) avisos.push(`Em "${B.nome}", a beirada junto da emenda com "${A.nome}" é fina (${fmt(r.beirada, 0)} mm² com menos de ${fmt(PAREDE)} mm). Ali não dá para afinar a raiz sem abrir uma fresta à vista.`);
    });
    const feitos = encontros.filter((e) => e.feito).length;
    if (!feitos && !p.escala) throw new ErroEncaixe(`Não deu para encaixar: ${encontros[0].motivo}.`);
    grades.clear();
    const saidas = new Map();
    for (const [q, s] of solidos) {
      if (!s.mudou) continue;
      const limpo = semLascas(wasm, s);
      if (limpo.tiradas) avisos.push(`"${q.nome}": ${limpo.tiradas === 1 ? 'saiu 1 lasca solta' : `saíram ${limpo.tiradas} lascas soltas`} de menos de ${MIUDO} mm³.`);
      if (limpo.soltas) avisos.push(`"${q.nome}" ficou com ${limpo.soltas === 1 ? '1 pedaço solto' : `${limpo.soltas} pedaços soltos`} a mais: a parede ali era fina demais.`);
      const out = s.m.getMesh();
      saidas.set(malha.objetos[q.objeto].partes[q.parte], { out, entrada: s.entrada });
      s.m.delete();
      s.m = null;
    }
    montar(malha, saidas, pinos);
    if (aoProgresso) aoProgresso(1);
    const medidas = encontros.filter((e) => e.feito && e.folga != null).map((e) => e.folga);
    const frase = `${feitos || 'Nenhum'} ${feitos <= 1 ? 'encaixe feito' : 'encaixes feitos'}${medidas.length ? `, folga medida de ${faixa(medidas)} mm por lado` : ''}.${pinos.length ? ` ${pinos.length === 1 ? '1 pino solto' : `${pinos.length} pinos soltos`} ao lado das peças.` : ''}`;
    return { feitos, encontros, frase, avisos, painel: { feitos, avisos } };
  } finally {
    for (const s of solidos.values()) if (s.m) s.m.delete();
  }
}

const fmt = (x, c = 2) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: c });
const faixa = (l) => { const a = fmt(Math.min(...l)), b = fmt(Math.max(...l)); return a === b ? a : `${a} a ${b}`; };

function volumeAssinado(P, T) {
  let v = 0;
  for (let k = 0; k < T.length; k += 3) {
    const a = T[k] * 3, b = T[k + 1] * 3, c = T[k + 2] * 3;
    v += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]);
  }
  return v / 6;
}

/** O sólido como uma "malha" simples (sempre com as faces para fora). */
function malhaDoSolido(m) {
  const out = m.getMesh(), np = out.numProp;
  let P = out.vertProperties;
  if (np !== 3) {
    const n = P.length / np, Q = new Float32Array(n * 3);
    for (let v = 0; v < n; v++) for (let e = 0; e < 3; e++) Q[v * 3 + e] = P[v * np + e];
    P = Q;
  }
  return { posicoes: P, indices: out.triVerts };
}

/** Pontos nos eixos da grade: linhas de R (3 × 3) e t, da malha para a grade. */
function paraGrade(T, E) {
  const R = T ? T.R : [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t = T ? T.t : [0, 0, 0];
  return {
    R: E.map((e) => [0, 1, 2].map((f) => e[0] * R[0][f] + e[1] * R[1][f] + e[2] * R[2][f])),
    t: E.map((e) => e[0] * t[0] + e[1] * t[1] + e[2] * t[2]),
  };
}

/** Só os triângulos na coluna da caixa (x e y com "folga" mm em volta; z a partir de zMin). */
function naColuna(M, Q, min, max, sobra, zMin = -Infinity) {
  const P = M.posicoes, I = M.indices, nV = P.length / 3;
  const X = new Float32Array(P.length);
  for (let v = 0; v < nV; v++) for (let e = 0; e < 3; e++) X[v * 3 + e] = Q.R[e][0] * P[v * 3] + Q.R[e][1] * P[v * 3 + 1] + Q.R[e][2] * P[v * 3 + 2] + Q.t[e];
  const T = new ArrayCrescente(Uint32Array, 3 * 8192);
  for (let k = 0; k < I.length; k += 3) {
    const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3;
    if (Math.max(X[a], X[b], X[c]) < min[0] - sobra || Math.min(X[a], X[b], X[c]) > max[0] + sobra) continue;
    if (Math.max(X[a + 1], X[b + 1], X[c + 1]) < min[1] - sobra || Math.min(X[a + 1], X[b + 1], X[c + 1]) > max[1] + sobra) continue;
    if (Math.max(X[a + 2], X[b + 2], X[c + 2]) < zMin) continue;
    T.push3(I[k], I[k + 1], I[k + 2]);
  }
  return { V: X, T: T.final() };
}

/** Tira o cortador (nos eixos da grade; Q: da malha para a grade) do sólido m. Devolve o sólido novo. */
function tirar(wasm, m, C, Q) {
  const { Manifold, Mesh } = wasm;
  const lixo = [];
  const guardar = (x) => { lixo.push(x); return x; };
  try {
    // menos triângulos sem mudar a forma; e da grade para a malha: x = Rᵀ (g − t)
    const liso = guardar(guardar(new Manifold(new Mesh({ numProp: 3, vertProperties: C.V, triVerts: C.T }))).simplify(0.01));
    const { R, t } = Q, o = [0, 1, 2].map((f) => -(R[0][f] * t[0] + R[1][f] * t[1] + R[2][f] * t[2]));
    const c = guardar(liso.transform([R[0][0], R[0][1], R[0][2], 0, R[1][0], R[1][1], R[1][2], 0, R[2][0], R[2][1], R[2][2], 0, o[0], o[1], o[2], 1]));
    const novo = m.subtract(c);
    if (novo.status() !== 'NoError' || novo.isEmpty()) { novo.delete(); throw new ErroBooleana('uma das peças sumiria'); }
    return novo;
  } finally {
    for (const x of lixo) x.delete();
  }
}

/** Faz um encontro: corta as duas peças (sA e sB mudam) ou deixa como estava (r.motivo). */
function umEncontro(wasm, { malha, par, p, A, B, sA, sB, r, raiosDe, pinos }) {
  // 1. a região do encontro, nas peças como estavam
  const lo = [0, 1, 2].map((e) => Math.max(A.min[e], B.min[e]) - PERTO), hi = [0, 1, 2].map((e) => Math.min(A.max[e], B.max[e]) + PERTO);
  const pontosA = amostras(malha, A, lo, hi, 6000);
  const ladoA = noEncontro(pontosA.lista, raiosDe(B)), ladoB = noEncontro(amostras(malha, B, lo, hi, 6000).lista, raiosDe(A));
  if (ladoA.length < 4) { r.motivo = 'as peças não se tocam ali'; return; }
  if (par.modo === 'pino') { comPinos(wasm, { malha, par, p, A, B, sA, sB, r, raiosDe, pinos, pontos: ladoA }); return; }
  const E = eixosDe(par.direcao);
  const naGrade = (q) => E.map((e) => e[0] * q[0] + e[1] * q[1] + e[2] * q[2]);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const x of [...ladoA, ...ladoB]) naGrade(x.p).forEach((v, e) => { min[e] = Math.min(min[e], v - MARGEM); max[e] = Math.max(max[e], v + MARGEM); });
  const zs = ladoA.map((x) => naGrade(x.p)[2]);
  const boca = naPosicao(zs, 0.98), fundo = naPosicao(zs, 0.02);
  // 2. a raiz sai da peça que entra; o buraco, medido nela já cortada, sai da outra
  const QA = paraGrade(A.T, E), QB = paraGrade(B.T, E), formato = par.modo === 'formato';
  let novoA = null, novoB = null, recuo = null;
  const desistir = (motivo) => { r.motivo = motivo; if (novoA) novoA.delete(); if (novoB) novoB.delete(); };
  try {
    const conta = new EncaixeNoFormato(naColuna(malhaDoSolido(sB.m), QB, min, max, 2), { min, max }, {
      boca, fundo, folga: p.folga, chanfro: formato && p.chanfro ? CHANFRO : 0, cola: formato ? undefined : 0,
    });
    let gA = naColuna(malhaDoSolido(sA.m), QA, min, max, 2);
    const raiz = formato ? conta.raiz(gA, par.profundidade) : null;
    recuo = conta.recuo;
    if (raiz) {
      novoA = tirar(wasm, sA.m, raiz, QA);
      gA = naColuna(malhaDoSolido(novoA), QA, min, max, 2);
    }
    const buraco = conta.buraco(gA);
    if (!buraco) { desistir('não achei onde abrir o encaixe'); return; }
    novoB = tirar(wasm, sB.m, buraco, QB);
  } catch (e) {
    if (!(e instanceof ErroBooleana) && !/manifold/i.test((e && e.name + e.message) || '')) throw e;
    desistir(e instanceof ErroBooleana ? e.message : 'a conta de sólidos falhou');
    return;
  }
  // 3. ela sai reto? e a folga, medida
  const tudo = [-Infinity, -Infinity, -Infinity], fim = [Infinity, Infinity, Infinity];
  const fA = naColuna(malhaDoSolido(novoA || sA.m), QA, tudo, fim, 0), limA = limites(fA);
  const fB = naColuna(malhaDoSolido(novoB), QB, limA.min, limA.max, 1, limA.min[2]);
  const presa = areaPresa(fA, fB, limA, boca - fundo + 2);
  if (formato && presa > Math.max(3, PRESO * ladoA.length * pontosA.area)) {
    desistir(`ela não sai reto por essa direção: bateria em ${fmt(presa, 0)} mm² da outra`);
    return;
  }
  Object.assign(r, medirFolga(fA, fB, min, max, p.folga), { feito: true, afinou: !!novoA, recuou: recuo === 'sim', semRecuo: recuo === 'nao-deu' });
  if (r.pontoFino) r.pontoFino = [0, 1, 2].map((f) => E[0][f] * r.pontoFino[0] + E[1][f] * r.pontoFino[1] + E[2][f] * r.pontoFino[2]);
  if (novoA) { sA.m.delete(); sA.m = novoA; sA.mudou = true; }
  sB.m.delete();
  sB.m = novoB;
  sB.mudou = true;
}

/**
 * Pinos num encontro onde as peças quase só se encostam. Se elas se atravessam um pouco,
 * primeiro abre a folga (umEncontro sem raiz). O furo só vai onde há parede de 1,2 mm em volta
 * e no fundo, nas duas peças; não cabendo, tenta um pino mais fino e mais curto. Sem lugar
 * nenhum para o pino, a folga é aberta do mesmo jeito (r.semPino): uma dentro da outra, elas
 * não assentariam nem com cola.
 */
function comPinos(wasm, { malha, par, p, A, B, sA, sB, r, raiosDe, pinos, pontos }) {
  const atravessa = pontos.filter((x) => x.enterrado).length * 20 > pontos.length;
  const abrirFolga = () => umEncontro(wasm, { malha, par: { ...par, modo: 'folga' }, p, A, B, sA, sB, r, raiosDe, pinos });
  const semPino = (motivo) => {
    if (atravessa) abrirFolga();
    if (r.feito) r.semPino = motivo; else r.motivo = `${motivo}: cole direto`;
  };
  // para dentro da outra peça: a média das faces encostadas
  const soma = [0, 0, 0];
  for (const x of pontos) for (let e = 0; e < 3; e++) soma[e] += x.n[e];
  const l = Math.hypot(...soma);
  if (l < 0.5 * pontos.length) { semPino('as faces encostadas são curvas demais para um pino'); return; }
  const d = soma.map((x) => x / l);
  // o encontro no lugar de cada malha
  const local = (T, q, giro) => {
    if (!T) return q;
    const w = giro ? q : q.map((x, e) => x - T.t[e]);
    return [0, 1, 2].map((f) => T.R[0][f] * w[0] + T.R[1][f] * w[1] + T.R[2][f] * w[2]);
  };
  const cil = (T, q, s0, s1, raio, chanfro = 0) => cilindro(wasm, local(T, q), local(T, d, true), s0, s1, raio, chanfro);
  const cabe = (s, T, q, s0, s1, raio) => {
    const c = cil(T, q, s0, s1, raio);
    const ok = volumeJunto(c, s.m) >= DENTRO * c.volume();
    c.delete();
    return ok;
  };
  // os lugares mais no meio da face encostada primeiro (mais pontos em volta)
  const perto = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const passo = Math.max(1, Math.floor(pontos.length / 1500)), alguns = pontos.filter((_, i) => i % passo === 0 && dot(pontos[i].n, d) > 0.8);
  const raioParede = (D) => D / 2 + p.folga + PAREDE;
  const lugares = alguns.map((x) => ({ p: x.p, n: alguns.reduce((s, y) => s + (perto(x.p, y.p) < 2 * raioParede(PINO_PADRAO.diametro) ? 1 : 0), 0) })).sort((a, b) => b.n - a.n);
  // antes da conta de sólidos (cara): o eixo e a volta do cilindro da parede estão dentro?
  const [e1, e2] = base(d);
  const talvez = (raios, q, s, raio) => {
    for (let i = 0; i <= 8; i++) {
      const a = (i * Math.PI) / 4, k = i === 8 ? 0 : raio * 0.95;
      const x = [0, 1, 2].map((e) => q[e] + d[e] * s + k * (Math.cos(a) * e1[e] + Math.sin(a) * e2[e]));
      if (!raios.dentro(x)) return false;
    }
    return true;
  };
  const acharLugares = () => {
    for (let D = PINO_PADRAO.diametro; D >= DIAMETRO_MINIMO - 1e-9; D -= 1) {
      for (const L of [1, 0.75, 0.5].map((f) => PINO_PADRAO.comprimento * f)) {
        if (L / 2 < Math.max(3, D * 0.6)) continue;
        const h = L / 2 + COLA, raio = raioParede(D), bons = [];
        let testes = 0;
        for (const { p: q } of lugares) {
          if (bons.length >= PINOS || testes >= 12) break;
          if (bons.some((b) => perto(b.p, q) < 2 * raio + 2)) continue;
          const rA = raiosDe(A), rB = raiosDe(B);
          if (![1, h / 2, h + PAREDE * 0.9].every((s) => talvez(rA, q, -s, raio) && talvez(rB, q, s, raio))) continue;
          testes++;
          if (cabe(sA, A.T, q, -(h + PAREDE), -1, raio) && cabe(sB, B.T, q, 1, h + PAREDE, raio)) bons.push({ p: q, D, L, h });
        }
        if (bons.length) return bons;
      }
    }
    return [];
  };
  const bons = acharLugares();
  if (!bons.length) { semPino(`não cabe nem um pino de ${DIAMETRO_MINIMO} mm com ${fmt(PAREDE)} mm de parede em volta`); return; }
  // elas se atravessam um pouco? abre a folga antes (sem isso, não assentariam)
  if (atravessa) {
    abrirFolga();
    if (!r.feito) return;
  }
  for (const b of bons) {
    for (const [s, T] of [[sA, A.T], [sB, B.T]]) {
      const furo = cil(T, b.p, -b.h, b.h, b.D / 2 + p.folga, CHANFRO), novo = s.m.subtract(furo);
      furo.delete();
      s.m.delete();
      s.m = novo;
      s.mudou = true;
    }
    pinos.push({ D: b.D, L: b.L, A, B });
  }
  Object.assign(r, { feito: true, pinos: bons.length });
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function limites({ V, T }) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const v of T) for (let e = 0; e < 3; e++) { const x = V[v * 3 + e]; if (x < min[e]) min[e] = x; if (x > max[e]) max[e] = x; }
  return { min, max };
}

const comoMalha = (g) => [{ posicoes: g.V, indices: g.T }, { t0: 0, t1: g.T.length / 3, T: null }];

/** mm² da peça que entra que bateriam na outra ao sair reto (+z) por "curso" mm. */
function areaPresa(fA, fB, l, curso) {
  if (!fB.T.length) return 0;
  const [mA, pA] = comoMalha(fA), raios = new Raios(...comoMalha(fB));
  const s = amostras(mA, pA, l.min.map((x) => x - 1), l.max.map((x) => x + 1), 12000);
  let n = 0;
  for (const x of s.lista) if (x.n[2] > 0.1 && raios.raio(x.p, [0, 0, 1], curso)) n++;
  return n * s.area;
}

/** Folga na malha final: { folga (a do meio), folgaMin, fina (mm² de parede fina na peça de fora), beirada (idem, junto da emenda), pontoFino }. */
function medirFolga(fA, fB, min, max, pedida) {
  const [mA, pA] = comoMalha(fA);
  if (!fB.T.length) return { folga: null, folgaMin: null, fina: 0, beirada: 0, pontoFino: null };
  const s = amostras(mA, pA, min, max, 4000);
  const grade = new GradeDeTriangulos(fB.T, (v, e) => fB.V[v * 3 + e], { celula: 0.6, maxCelulas: 2e6 });
  const raios = new Raios(...comoMalha(fB));
  const V = fB.V, T = fB.T, raio = pedida + 0.15, ds = [];
  const finos = [];
  for (const { p, n } of s.lista) {
    let d = raio * raio;
    grade.perto(p[0], p[1], p[2], raio, (t) => {
      const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3;
      d = Math.min(d, distanciaPontoTriangulo(p, V[a], V[a + 1], V[a + 2], V[b], V[b + 1], V[b + 2], V[c], V[c + 1], V[c + 2]));
    });
    if (d >= raio * raio) continue;
    ds.push(Math.sqrt(d));
    const e = raios.raio(p, n, raio * 2);
    if (!e || e.sai) continue;
    const q = p.map((x, k) => x + n[k] * (e.t + 1e-3)), w = raios.raio(q, n, PAREDE);
    if (w && w.sai && w.t < PAREDE - 0.05 && w.t > 0.02) {
      finos.push({ q, t: w.t });
    }
  }
  // a parede fina colada na emenda à vista é a beirada da própria peça
  const vista = finos.length ? s.lista.filter(({ p, n }) => { const e = raios.raio(p, n, 2); return !e || e.sai; }).map((x) => x.p) : [];
  const fundos = finos.filter(({ q }) => !vista.some((v) => Math.hypot(v[0] - q[0], v[1] - q[1], v[2] - q[2]) < BEIRADA));
  const pior = (l) => l.reduce((m, x) => (m && m.t <= x.t ? m : x), null), mostrar = pior(fundos) || pior(finos);
  return { folga: ds.length ? Math.round(naPosicao(ds, 0.5) * 100) / 100 : null, folgaMin: ds.length ? naPosicao(ds, 0.01) : null, fina: fundos.length * s.area, beirada: (finos.length - fundos.length) * s.area, pontoFino: mostrar && mostrar.q };
}

/** Tira as lasquinhas que o corte soltou (s.m muda): { tiradas, soltas (pedaços novos maiores) }. */
export function semLascas(wasm, s) {
  const agora = s.m.decompose();
  try {
    if (agora.length <= s.volumes.length) return { tiradas: 0, soltas: 0 };
    // pedacinho que já existia (botão, olho) fica
    let tiradas = 0;
    let ficam = 0;
    const fica = agora.filter((m) => {
      const vol = m.volume(), v = Math.abs(vol); // (negativo = um vazio fechado dentro da peça, não um pedaço)
      if (v >= MIUDO || (v > PO && s.volumes.some((x) => Math.abs(Math.abs(x) - v) < 1e-3 * v))) { if (vol > 0) ficam++; return true; }
      if (vol > PO) tiradas++;
      return false;
    });
    if (fica.length < agora.length) { const m = wasm.Manifold.compose(fica); s.m.delete(); s.m = m; }
    return { tiradas, soltas: Math.max(0, ficam - s.volumes.filter((v) => v > PO).length) };
  } finally {
    for (const m of agora) m.delete();
  }
}

/** Monta a malha nova: as partes de "saidas" com o que o manifold devolveu, as outras copiadas, e os pinos soltos. */
function montar(malha, saidas, pinos = []) {
  const lugarDoPino = pinos.length ? lugaresDosPinos(malha) : null;
  const P = malha.posicoes, I = malha.indices, cor = malha.pinturaCor, outros = malha.pinturaOutros;
  const Tipo = P.constructor === Float64Array ? Float64Array : Float32Array;
  const pos = new ArrayCrescente(Tipo, P.length + 3 * 4096), tri = new ArrayCrescente(Uint32Array, I.length + 3 * 4096);
  const codigos = new ArrayCrescente(Uint8Array, (cor ? cor.codigos.length : 0) + 4096), codIni = new ArrayCrescente(Uint32Array, I.length / 3 + 4096);
  const outAtr = outros ? new ArrayCrescente(Uint8Array, outros.atributos.length + 16) : null, outIni = outros ? new ArrayCrescente(Uint32Array, I.length / 3 + 4096) : null;
  const lev = malha.corSuave ? new LevarCores(malha) : null;
  const codigo = (c, i0 = 0, i1 = c.length) => { codIni.push1(codigos.tamanho); for (let i = i0; i < i1; i++) codigos.push1(c[i]); };
  const atributo = (t) => { if (!outros) return; outIni.push1(outAtr.tamanho); if (t >= 0) for (let i = outros.inicio[t]; i < outros.inicio[t + 1]; i++) outAtr.push1(outros.atributos[i]); };
  const igual = (t) => {
    if (cor) codigo(cor.codigos, cor.inicio[t], cor.inicio[t + 1]); else codigo([]);
    atributo(t);
    if (lev) lev.copiar(t);
  };
  const novoV = new Int32Array(P.length / 3).fill(-1);
  malha.objetos = malha.objetos.map((o) => {
    const novo = { ...o, partes: [], primeiroTriangulo: tri.tamanho / 3 };
    for (const pt of o.partes) {
      const primeiroVertice = pos.tamanho / 3, primeiroTriangulo = tri.tamanho / 3;
      const t0 = pt.primeiroTriangulo, t1 = t0 + pt.numTriangulos, s = saidas.get(pt);
      if (s) encaixada(o, pt, s);
      else {
        for (let k = t0 * 3; k < t1 * 3; k++) {
          const v = I[k];
          if (novoV[v] < primeiroVertice) { novoV[v] = pos.tamanho / 3; pos.push3(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); }
          tri.push1(novoV[v]);
        }
        for (let t = t0; t < t1; t++) igual(t);
      }
      novo.partes.push({ ...pt, primeiroTriangulo, numTriangulos: tri.tamanho / 3 - primeiroTriangulo, primeiroVertice, numVertices: pos.tamanho / 3 - primeiroVertice });
    }
    novo.numTriangulos = tri.tamanho / 3 - novo.primeiroTriangulo;
    return novo;
  });

  function encaixada(o, pt, { out, entrada }) {
    const base = pos.tamanho / 3, np = out.numProp, VP = out.vertProperties, TV = out.triVerts, nV = VP.length / np;
    const t0 = pt.primeiroTriangulo, fil = filamentoDaParte(pt, o), esp = parteEspelhada(o, pt);
    for (let v = 0; v < nV; v++) pos.push3(VP[v * np], VP[v * np + 1], VP[v * np + 2]);
    const XYZ = (v) => [VP[v * np], VP[v * np + 1], VP[v * np + 2]];
    const mesmo = (v, w) => VP[v * np] === Math.fround(P[w * 3]) && VP[v * np + 1] === Math.fround(P[w * 3 + 1]) && VP[v * np + 2] === Math.fround(P[w * 3 + 2]);
    const dentro = corDaMaioria(malha, pt); // a face nova sai na cor que mais aparece na peça
    for (let r = 0; r < out.runOriginalID.length; r++) {
      const daPeca = out.runOriginalID[r] === entrada.id0;
      for (let k = out.runIndex[r]; k < out.runIndex[r + 1]; k += 3) {
        let q = [TV[k], TV[k + 1], TV[k + 2]];
        if (entrada.inverter) q = [q[0], q[2], q[1]];
        const t = daPeca ? t0 + out.faceID[k / 3] : -1;
        if (t < 0) {
          tri.push3(base + q[0], base + q[1], base + q[2]);
          codigo(dentro ? folha(dentro) : []);
          atributo(-1);
          if (lev) lev.semOrigem();
          continue;
        }
        // o mesmo triângulo de antes (a ordem dos cantos importa para a pintura fina)
        const w = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]];
        const giro = [0, 1, 2].find((g) => [0, 1, 2].every((c) => mesmo(q[(c + g) % 3], w[c])));
        if (giro !== undefined) {
          tri.push3(base + q[giro], base + q[(giro + 1) % 3], base + q[(giro + 2) % 3]);
          igual(t);
          continue;
        }
        tri.push3(base + q[0], base + q[1], base + q[2]);
        const e = cor ? corSimples(cor, t) : 0;
        if (e >= 0 || e === -2) codigo(e > 0 ? folha(e) : []);
        else {
          const [a, b, c] = naOrdemDoArquivo(q[0], q[1], q[2], esp).map(XYZ);
          codigo(pintarPorRegiao(a, b, c, (x, y, z) => { const s = corNoTriangulo(malha, t, esp, x, y, z); return s === fil ? 0 : s; }, 4, 1));
        }
        atributo(-1);
        if (lev) lev.de(t, ...XYZ(q[0]), ...XYZ(q[1]), ...XYZ(q[2]));
      }
    }
  }

  // cada pino é uma peça nova, deitada ao lado, no filamento da peça que entra
  pinos.forEach((pin, k) => {
    const trab = { P0: P, nV0: 0, novos: new ArrayCrescente(Float64Array, 1024) }, lado = criarSolto(trab, { tipo: 'pino', D: pin.D, L: pin.L });
    const X = trab.novos.final(), TT = lado.T.final(), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    X.forEach((x, i) => { lo[i % 3] = Math.min(lo[i % 3], x); hi[i % 3] = Math.max(hi[i % 3], x); });
    const { centro, placa } = lugarDoPino(pin.A.objeto, hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
    const primeiroVertice = pos.tamanho / 3, primeiroTriangulo = tri.tamanho / 3, numTriangulos = TT.length / 3;
    for (let i = 0; i < X.length; i += 3) pos.push3(X[i] - (lo[0] + hi[0]) / 2 + centro[0], X[i + 1] - (lo[1] + hi[1]) / 2 + centro[1], X[i + 2] - lo[2] + centro[2]);
    for (let i = 0; i < TT.length; i += 3) { tri.push3(primeiroVertice + TT[i], primeiroVertice + TT[i + 1], primeiroVertice + TT[i + 2]); codigo([]); atributo(-1); if (lev) lev.semOrigem(); }
    const o = malha.objetos[pin.A.objeto], extrusora = filamentoDaParte(o.partes[pin.A.parte], o);
    const nome = `Pino${pinos.length > 1 ? ` ${k + 1}` : ''} Ø${pin.D} · ${pin.A.nome} em ${pin.B.nome}`;
    malha.objetos.push({
      nome, primeiroTriangulo, numTriangulos, extrusora, imprimivel: true, config: [], montagem: null,
      matriz: o.matriz ? [1, 0, 0, 0, 1, 0, 0, 0, 1, ...centro] : null,
      tamanho: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]],
      pino: { entre: [pin.A.nome, pin.B.nome] },
      partes: [{ nome, subtipo: 'normal_part', primeiroTriangulo, numTriangulos, primeiroVertice, numVertices: X.length / 3, matriz: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], extrusora, config: [] }],
    });
    malha.placas = malha.placas.map((pl, ip) => (ip === placa ? { ...pl, objetos: [...pl.objetos, malha.objetos.length - 1] } : pl));
  });

  codIni.push1(codigos.tamanho);
  if (outros) outIni.push1(outAtr.tamanho);
  const posicoes = pos.final(), indices = tri.final();
  if (lev) malha.corSuave = lev.final(indices, posicoes.length / 3);
  malha.posicoes = posicoes;
  malha.indices = indices;
  malha.pinturaCor = codigos.tamanho ? { codigos: codigos.final(), inicio: codIni.final(), resumo: null } : null;
  if (outros) malha.pinturaOutros = { atributos: outAtr.final(), inicio: outIni.final() };
  if (malha.pinturaCor) atualizarResumo(malha);
  if (malha.arquivo3mf) malha.arquivo3mf.ordemPreservada = false;
}

/** Onde pôr cada pino (ou detalhe): lugar livre na placa da peça que entra; não cabendo, em fila ao lado do modelo. */
export function lugaresDosPinos(malha) {
  const todos = malha.objetos.map((_, io) => io), caixas = todos.map((io) => caixaDosObjetos(malha, [io])), tudo = caixaDosObjetos(malha, todos);
  const placas = placaDeCadaObjeto(malha), naPlaca = malha.objetos.every((o) => o.matriz), postos = [];
  let y = tudo.min[1];
  return (io, sx, sy, sz) => {
    const placa = Math.max(0, placas[io]);
    let centro = naPlaca ? acharLugar(origemPlaca(placa, malha.placas.length), sx, sy, [...caixas, ...postos]) : null;
    if (centro) centro = [...centro, 0];
    else {
      centro = [tudo.max[0] + AFASTAMENTO + sx / 2, y + sy / 2, naPlaca ? 0 : tudo.min[2]];
      y += sy + AFASTAMENTO;
    }
    postos.push({ min: [centro[0] - sx / 2, centro[1] - sy / 2, centro[2]], max: [centro[0] + sx / 2, centro[1] + sy / 2, centro[2] + sz] });
    return { centro, placa };
  };
}

/** Estado da pintura que cobre mais área na parte (0 = o filamento dela). */
function corDaMaioria(malha, pt) {
  const cor = malha.pinturaCor, P = malha.posicoes, I = malha.indices;
  if (!cor) return 0;
  const area = new Map();
  for (let t = pt.primeiroTriangulo; t < pt.primeiroTriangulo + pt.numTriangulos; t++) {
    const e = corSimples(cor, t);
    if (e === -1) continue;
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const k = Math.max(0, e);
    area.set(k, (area.get(k) || 0) + Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx));
  }
  let m = 0;
  for (const [e, x] of area) if (x > (area.get(m) || 0)) m = e;
  return m;
}
