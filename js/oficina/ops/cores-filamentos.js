// Operação: as cores do modelo viram filamentos (etapa 2.9b).
//
// Modelos com textura ou cor por ponto (Tripo, Meshy, GLB, OBJ, PLY) têm milhares de
// tons. Aqui cada peça ganha poucas cores de verdade (automático ou o número que o
// Yuri escolher), as cores parecidas de peças diferentes viram um filamento só, e o
// total não passa do máximo escolhido (pode passar de 4: modelos em várias peças).
//   1. a parte de dentro das aberturas (nucleo/aberturas.js) fica de fora da conta;
//   2. as cores de cada peça são agrupadas (k-médias em Lab, pesado pela área);
//   3. grupos parecidos (ΔE < DE_JUNTAR) de peças diferentes se juntam; se ainda passar
//      do máximo, juntam-se os mais parecidos até caber;
//   4. manchinhas menores que "manchas" mm² ficam com a cor do vizinho;
//   5. cada abertura fica com a cor da própria borda;
//   6. a cor principal de cada peça vira o filamento da peça; o resto vira pintura do
//      Bambu (paint_color, um estado por triângulo).
// A cor do modelo continua guardada (dá para desfazer e comparar).
//
// Receita: { cores (0 = automático, 1…6, para todas as peças), porPeca: { índice: 0…6 },
//            maximo (1…16), aberturas (pintar a parte de dentro com a cor da borda),
//            fora: [números das aberturas que não são abertura], manchas (mm²) }

import { ArrayCrescente } from '../../base/malha.js';
import { LINEAR, paraSrgb, hexDe, labDe } from '../../base/cor-suave.js';
import { atualizarResumo } from '../../base/pintura.js';
import { folha, ESTADO_MAXIMO } from '../../base/io/pintura-bambu.js';
import { vizinhanca, partePorTriangulo, sinalDasPartes } from '../nucleo/selecao.js';
import { acharAberturas } from '../nucleo/aberturas.js';
import { FICHAS } from '../fichas.js';
import {
  CORES_POR_PECA_MAX, MAXIMO_FILAMENTOS_PADRAO, MAXIMO_FILAMENTOS, MANCHAS_PADRAO, MANCHAS_MAX,
} from '../padroes.js';

export const DE_JUNTAR = 12; // ΔE: abaixo disso, duas cores viram uma
const DE_SEPARAR = 14; // ΔE: no automático, uma cor nova tem que ser pelo menos isso diferente
const FRACAO_MIN = 0.015; // no automático, uma cor nova cobre pelo menos 1,5 % da peça
const LONGE = 20; // ΔE: "mal representado" no automático
const BITS = 5; // tons agrupados em caixas de 32 níveis por canal
const CAIXAS = 1 << (BITS * 3);

export const coresFilamentos = {
  ...FICHAS['cores-filamentos'],

  aplicar(malha, p) {
    const info = coresParaFilamentos(malha, p);
    return { volta: null, tela: 'refazer', info };
  },
};

/** Erro com texto para o Yuri. */
export class ErroCores extends Error {}

/** Receita completa, com limites e valores padrão. */
export function paramsDasCores(p = {}) {
  const inteiro = (v, padrao, lo, hi) => {
    const n = Math.round(Number(v));
    return v != null && v !== '' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : padrao;
  };
  const porPeca = {};
  if (p.porPeca && typeof p.porPeca === 'object') {
    for (const [k, v] of Object.entries(p.porPeca)) {
      const i = Math.round(Number(k));
      if (Number.isInteger(i) && i >= 0) porPeca[i] = inteiro(v, 0, 0, CORES_POR_PECA_MAX);
    }
  }
  const manchas = Number(p.manchas);
  return {
    cores: inteiro(p.cores, 0, 0, CORES_POR_PECA_MAX),
    porPeca,
    maximo: inteiro(p.maximo, MAXIMO_FILAMENTOS_PADRAO, 1, MAXIMO_FILAMENTOS),
    aberturas: p.aberturas !== false,
    fora: Array.isArray(p.fora) ? [...new Set(p.fora.map(Number).filter((n) => Number.isInteger(n) && n >= 0))].sort((a, b) => a - b) : [],
    manchas: p.manchas != null && p.manchas !== '' && Number.isFinite(manchas) ? Math.min(MANCHAS_MAX, Math.max(0, manchas)) : MANCHAS_PADRAO,
  };
}

/**
 * Faz a conversão na malha (muda pintura, filamentos das partes e lista de filamentos).
 * Devolve { cores: [{ filamento, cor, area, fracao }], pecas: [{ nome, cores, filamento }],
 *           aberturas: [{ numero, objeto, nome, area, fora }], manchas, frase, avisos }.
 */
export function coresParaFilamentos(malha, pEntrada = {}, { aoProgresso = null } = {}) {
  const p = paramsDasCores(pEntrada);
  if (!malha.corSuave) throw new ErroCores('Este modelo não tem cor própria (textura ou cor por ponto): não há cores para transformar em filamentos.');
  const avisos = [];
  const P = malha.posicoes, I = malha.indices, cor = malha.corSuave;
  const nT = I.length / 3;
  const viz = vizinhanca(malha);
  const parteDe = partePorTriangulo(malha);
  const sinal = sinalDasPartes(malha);
  if (aoProgresso) aoProgresso(0.15);

  // peça de cada triângulo (só partes normais; -1 = fica como está)
  const objDe = new Int32Array(nT).fill(-1);
  malha.objetos.forEach((o, io) => {
    for (const pt of o.partes) if (!pt.subtipo || pt.subtipo === 'normal_part') objDe.fill(io, pt.primeiroTriangulo, pt.primeiroTriangulo + pt.numTriangulos);
  });
  const area = new Float32Array(nT);
  for (let t = 0; t < nT; t++) area[t] = areaT(P, I, t);

  // 1) aberturas
  const ab = p.aberturas ? acharAberturas(malha, { viz, parteDe, sinal }) : { regiao: null, lista: [] };
  const fora = new Set(p.fora);
  const naAbertura = (t) => ab.regiao && ab.regiao[t] >= 0 && !fora.has(ab.regiao[t]);
  if (aoProgresso) aoProgresso(0.3);

  // 2) caixa de cor de cada triângulo (média dos 3 cantos, em luz linear)
  const caixa = new Uint16Array(nT);
  for (let t = 0; t < nT; t++) {
    const o = t * 9;
    const r = paraSrgb((LINEAR[cor[o]] + LINEAR[cor[o + 3]] + LINEAR[cor[o + 6]]) / 3);
    const g = paraSrgb((LINEAR[cor[o + 1]] + LINEAR[cor[o + 4]] + LINEAR[cor[o + 7]]) / 3);
    const b = paraSrgb((LINEAR[cor[o + 2]] + LINEAR[cor[o + 5]] + LINEAR[cor[o + 8]]) / 3);
    caixa[t] = ((r >> (8 - BITS)) << (BITS * 2)) | ((g >> (8 - BITS)) << BITS) | (b >> (8 - BITS));
  }
  // Lab do meio de cada caixa
  const labCaixa = new Float32Array(CAIXAS * 3);
  const meio = (q) => Math.min(255, (q << (8 - BITS)) + (1 << (7 - BITS)));
  const tmp = [0, 0, 0];
  for (let k = 0; k < CAIXAS; k++) {
    labDe(meio(k >> (BITS * 2)), meio((k >> BITS) & 31), meio(k & 31), tmp);
    labCaixa[k * 3] = tmp[0]; labCaixa[k * 3 + 1] = tmp[1]; labCaixa[k * 3 + 2] = tmp[2];
  }

  // 3) grupos de cor de cada peça
  const grupos = []; // { objeto, lab: [L,a,b], peso }
  const grupoDaCaixa = []; // por peça: Int16Array(CAIXAS) caixa -> grupo (índice em grupos)
  const peso = new Float64Array(CAIXAS);
  malha.objetos.forEach((o, io) => {
    peso.fill(0);
    let total = 0;
    for (const pt of o.partes) {
      if (pt.subtipo && pt.subtipo !== 'normal_part') continue;
      for (let t = pt.primeiroTriangulo; t < pt.primeiroTriangulo + pt.numTriangulos; t++) {
        if (naAbertura(t)) continue;
        peso[caixa[t]] += area[t];
        total += area[t];
      }
    }
    if (!(total > 0)) { grupoDaCaixa[io] = null; return; }
    const usadas = [];
    for (let k = 0; k < CAIXAS; k++) if (peso[k] > 0) usadas.push(k);
    const k = io in p.porPeca ? p.porPeca[io] : p.cores;
    const centros = agrupar(usadas, peso, labCaixa, total, k);
    const base = grupos.length;
    for (const c of centros) grupos.push({ objeto: io, lab: c.lab, peso: c.peso });
    const mapa = new Int16Array(CAIXAS).fill(-1);
    for (const kk of usadas) mapa[kk] = base + maisPerto(labCaixa, kk, centros);
    grupoDaCaixa[io] = { mapa, base, centros };
  });
  if (!grupos.length) throw new ErroCores('Nenhuma peça com cor para transformar.');
  if (aoProgresso) aoProgresso(0.45);

  // 4) juntar cores parecidas (entre peças) e respeitar o máximo
  const final = juntar(grupos, p.maximo);
  // filamento de cada cor final: a que cobre mais área é o 1
  const ordem = final.cores.map((c, i) => i).sort((a, b) => final.cores[b].peso - final.cores[a].peso || a - b);
  const filamentoDaCor = new Int32Array(final.cores.length);
  ordem.forEach((c, i) => { filamentoDaCor[c] = i + 1; });
  const K = final.cores.length;

  // rótulo (filamento) de cada triângulo; 0 = fora (modificador), -1 = abertura por enquanto
  const rot = new Int8Array(nT);
  for (let t = 0; t < nT; t++) {
    const io = objDe[t];
    if (io < 0) continue;
    if (naAbertura(t)) { rot[t] = -1; continue; }
    const g = grupoDaCaixa[io].mapa[caixa[t]];
    rot[t] = filamentoDaCor[final.deGrupo[g]];
  }
  if (aoProgresso) aoProgresso(0.6);

  // 5) manchinhas: ficam com a cor do vizinho
  const manchas = p.manchas > 0 ? limparManchas(rot, objDe, viz, area, p.manchas) : 0;
  if (aoProgresso) aoProgresso(0.75);

  // 6) aberturas: a cor da borda
  const listaAberturas = [];
  if (ab.regiao) {
    const nA = ab.lista.length;
    const votos = new Float64Array(nA * (K + 1));
    for (let t = 0; t < nT; t++) {
      const r = ab.regiao[t];
      if (r < 0 || fora.has(r)) continue;
      for (let k = 0; k < 3; k++) {
        const u = viz[t * 3 + k];
        if (u >= 0 && rot[u] > 0) votos[r * (K + 1) + rot[u]] += 1;
      }
    }
    const corDe = new Int32Array(nA);
    for (let r = 0; r < nA; r++) {
      let melhor = 0;
      for (let f = 1; f <= K; f++) if (votos[r * (K + 1) + f] > votos[r * (K + 1) + melhor]) melhor = f;
      corDe[r] = melhor;
    }
    for (let t = 0; t < nT; t++) if (rot[t] === -1) rot[t] = corDe[ab.regiao[t]];
    ab.lista.forEach((a, i) => listaAberturas.push({ numero: i, objeto: a.objeto, nome: malha.objetos[a.objeto].nome || `Peça ${a.objeto + 1}`, area: a.area, fora: fora.has(i) }));
  }
  // abertura sem vizinho com cor (peça inteira dentro de uma abertura): a cor principal da peça
  const areaPorPeca = malha.objetos.map(() => new Float64Array(K + 1));
  for (let t = 0; t < nT; t++) if (objDe[t] >= 0 && rot[t] > 0) areaPorPeca[objDe[t]][rot[t]] += area[t];
  const principal = areaPorPeca.map((a) => { let m = 1; for (let f = 1; f <= K; f++) if (a[f] > a[m]) m = f; return m; });
  for (let t = 0; t < nT; t++) if (objDe[t] >= 0 && rot[t] <= 0) rot[t] = principal[objDe[t]];

  // 7) filamentos e pintura
  const antigos = malha.filamentos || [];
  const novos = [];
  for (let f = 1; f <= K; f++) {
    const c = final.cores[ordem[f - 1]];
    novos.push({ cor: hexDeLab(c.lab), tipo: 'PLA', perfil: '', marca: '', novo: true, definido: true });
  }
  for (let f = K; f < antigos.length; f++) novos.push(antigos[f]);
  malha.filamentos = novos;
  const pecas = [];
  malha.objetos.forEach((o, io) => {
    const normais = o.partes.filter((pt) => !pt.subtipo || pt.subtipo === 'normal_part');
    if (!normais.length || !grupoDaCaixa[io]) return;
    const F = principal[io];
    for (const pt of normais) pt.extrusora = F;
    o.extrusora = F;
    let n = 0;
    for (let f = 1; f <= K; f++) if (areaPorPeca[io][f] > 0) n++;
    pecas.push({ nome: o.nome || `Peça ${io + 1}`, cores: n, filamento: F });
  });
  const antiga = malha.pinturaCor;
  const codigos = new ArrayCrescente(Uint8Array, nT + 16);
  const inicio = new Uint32Array(nT + 1);
  let perdeuPintura = false;
  for (let t = 0; t < nT; t++) {
    inicio[t] = codigos.tamanho;
    const io = objDe[t];
    if (io < 0) {
      // modificadores e afins: a pintura que tinham fica
      if (antiga) for (let i = antiga.inicio[t]; i < antiga.inicio[t + 1]; i++) codigos.push1(antiga.codigos[i]);
      continue;
    }
    if (antiga && antiga.inicio[t + 1] > antiga.inicio[t]) perdeuPintura = true;
    const F = rot[t];
    if (F !== principal[io]) for (const x of folha(F)) codigos.push1(x);
  }
  inicio[nT] = codigos.tamanho;
  malha.pinturaCor = codigos.tamanho ? { codigos: codigos.final(), inicio, resumo: null } : null;
  if (malha.pinturaCor) atualizarResumo(malha);
  if (malha.arquivo3mf) malha.arquivo3mf.ordemPreservada = false;
  if (aoProgresso) aoProgresso(1);

  // resumo
  let areaTotal = 0;
  const areaCor = new Float64Array(K + 1);
  for (let t = 0; t < nT; t++) if (objDe[t] >= 0) { areaCor[rot[t]] += area[t]; areaTotal += area[t]; }
  const cores = novos.slice(0, K).map((f, i) => ({ filamento: i + 1, cor: f.cor, area: areaCor[i + 1], fracao: areaTotal > 0 ? areaCor[i + 1] / areaTotal : 0 }));
  if (perdeuPintura) avisos.push('A pintura que o modelo já tinha foi trocada pelas cores novas.');
  if (K > 4) avisos.push(`São ${K} filamentos e o AMS tem 4 slots: o Bambu Studio vai pedir para trocar o carretel no meio da impressão (ou diminua o máximo de cores).`);
  if (final.forcadas) avisos.push(`Para caber em ${p.maximo} cores, ${final.forcadas} cor(es) parecida(s) foram juntadas.`);
  const usadas = listaAberturas.filter((a) => !a.fora).length;
  const frase = `${K} ${K === 1 ? 'filamento' : 'filamentos'} para ${pecas.length} ${pecas.length === 1 ? 'peça' : 'peças'}`
    + (usadas ? `; ${usadas} ${usadas === 1 ? 'abertura pintada' : 'aberturas pintadas'} com a cor da borda` : '')
    + (manchas ? `; ${manchas.toLocaleString('pt-BR')} ${manchas === 1 ? 'manchinha limpa' : 'manchinhas limpas'}` : '') + '.';
  return { cores, pecas, aberturas: listaAberturas, manchas, frase, avisos };
}

// ---------------------------------------------------------------------------
// agrupar cores

/**
 * k-médias (pesado) nas caixas de cor de uma peça. k = 0: automático (1 a
 * CORES_POR_PECA_MAX). Começa pela cor que mais aparece e acrescenta a mais longe
 * (pesada pela área), sempre na mesma ordem: o mesmo modelo dá o mesmo resultado.
 * Devolve [{ lab, peso }].
 */
function agrupar(caixas, peso, lab, total, k) {
  const n = caixas.length;
  const L = new Float32Array(n * 3), w = new Float64Array(n);
  let maior = 0;
  for (let i = 0; i < n; i++) {
    const c = caixas[i];
    L[i * 3] = lab[c * 3]; L[i * 3 + 1] = lab[c * 3 + 1]; L[i * 3 + 2] = lab[c * 3 + 2];
    w[i] = peso[c];
    if (w[i] > w[maior]) maior = i;
  }
  const auto = !(k > 0);
  const kMax = auto ? 6 : Math.min(k, n);
  let centros = [[L[maior * 3], L[maior * 3 + 1], L[maior * 3 + 2]]];
  let atual = lloyd(L, w, n, centros);
  for (let kk = 2; kk <= kMax; kk++) {
    if (auto) {
      // bem representado? (quase tudo perto de algum centro)
      let longe = 0;
      for (let i = 0; i < n; i++) if (dist2(L, i, atual.centros[atual.de[i]]) > LONGE * LONGE) longe += w[i];
      if (longe / total < 0.02) break;
    }
    // a próxima: a mais longe, pesada pela área
    let melhor = -1, mv = -1;
    for (let i = 0; i < n; i++) {
      const v = w[i] * dist2(L, i, atual.centros[atual.de[i]]);
      if (v > mv) { mv = v; melhor = i; }
    }
    if (melhor < 0 || mv <= 0) break;
    const tentativa = lloyd(L, w, n, [...atual.centros, [L[melhor * 3], L[melhor * 3 + 1], L[melhor * 3 + 2]]]);
    if (auto) {
      let menorPeso = Infinity, menorDE = Infinity;
      for (const p of tentativa.pesos) menorPeso = Math.min(menorPeso, p);
      const cs = tentativa.centros;
      for (let a = 0; a < cs.length; a++) for (let b = a + 1; b < cs.length; b++) menorDE = Math.min(menorDE, Math.sqrt(d2(cs[a], cs[b])));
      if (menorPeso / total < FRACAO_MIN || menorDE < DE_SEPARAR) break;
    }
    atual = tentativa;
  }
  return atual.centros.map((c, i) => ({ lab: c, peso: atual.pesos[i] })).filter((c) => c.peso > 0);
}

function lloyd(L, w, n, iniciais) {
  let centros = iniciais.map((c) => [...c]);
  const de = new Int32Array(n);
  let pesos = [];
  for (let it = 0; it < 15; it++) {
    const soma = centros.map(() => [0, 0, 0, 0]);
    let mudou = false;
    for (let i = 0; i < n; i++) {
      let m = 0, md = Infinity;
      for (let c = 0; c < centros.length; c++) {
        const d = dist2(L, i, centros[c]);
        if (d < md) { md = d; m = c; }
      }
      if (de[i] !== m) { de[i] = m; mudou = true; }
      const s = soma[m];
      s[0] += L[i * 3] * w[i]; s[1] += L[i * 3 + 1] * w[i]; s[2] += L[i * 3 + 2] * w[i]; s[3] += w[i];
    }
    pesos = soma.map((s) => s[3]);
    centros = soma.map((s, c) => (s[3] > 0 ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]] : centros[c]));
    if (!mudou && it > 0) break;
  }
  return { centros, de, pesos };
}

/** Junta grupos parecidos (ΔE < DE_JUNTAR) e depois os mais parecidos até caber no máximo. */
function juntar(grupos, maximo) {
  let cores = grupos.map((g, i) => ({ lab: [...g.lab], peso: g.peso, membros: [i] }));
  let forcadas = 0;
  for (;;) {
    let a = -1, b = -1, md = Infinity;
    for (let i = 0; i < cores.length; i++) {
      for (let j = i + 1; j < cores.length; j++) {
        const d = d2(cores[i].lab, cores[j].lab);
        if (d < md) { md = d; a = i; b = j; }
      }
    }
    if (a < 0) break;
    const precisa = cores.length > maximo;
    if (Math.sqrt(md) >= DE_JUNTAR && !precisa) break;
    if (Math.sqrt(md) >= DE_JUNTAR) forcadas++;
    const A = cores[a], B = cores[b], s = A.peso + B.peso || 1;
    A.lab = [0, 1, 2].map((e) => (A.lab[e] * A.peso + B.lab[e] * B.peso) / s);
    A.peso += B.peso;
    A.membros.push(...B.membros);
    cores.splice(b, 1);
  }
  cores = cores.slice(0, ESTADO_MAXIMO);
  const deGrupo = new Int32Array(grupos.length);
  cores.forEach((c, i) => { for (const g of c.membros) deGrupo[g] = i; });
  return { cores, deGrupo, forcadas };
}

function maisPerto(lab, caixa, centros) {
  let m = 0, md = Infinity;
  for (let c = 0; c < centros.length; c++) {
    const C = centros[c].lab;
    const dl = lab[caixa * 3] - C[0], da = lab[caixa * 3 + 1] - C[1], db = lab[caixa * 3 + 2] - C[2];
    const d = dl * dl + da * da + db * db;
    if (d < md) { md = d; m = c; }
  }
  return m;
}

const dist2 = (L, i, c) => {
  const a = L[i * 3] - c[0], b = L[i * 3 + 1] - c[1], d = L[i * 3 + 2] - c[2];
  return a * a + b * b + d * d;
};
const d2 = (x, y) => (x[0] - y[0]) ** 2 + (x[1] - y[1]) ** 2 + (x[2] - y[2]) ** 2;

/** Lab -> #RRGGBB. */
export function hexDeLab([L, a, b]) {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
  const inv = (t) => (t > 0.206893 ? t * t * t : (t - 16 / 116) / 7.787);
  const x = 0.95047 * inv(fx), y = inv(fy), z = 1.08883 * inv(fz);
  const R = 3.2406 * x - 1.5372 * y - 0.4986 * z;
  const G = -0.9689 * x + 1.8758 * y + 0.0415 * z;
  const B = 0.0557 * x - 0.2040 * y + 1.0570 * z;
  const c = (v) => paraSrgb(Math.min(1, Math.max(0, v)));
  return hexDe(c(R), c(G), c(B));
}

// ---------------------------------------------------------------------------
// manchinhas

/**
 * Pedaços da mesma cor menores que "limite" mm² ficam com a cor do vizinho que mais
 * encosta neles (do menor para o maior). Devolve quantos pedaços mudaram.
 */
function limparManchas(rot, objDe, viz, area, limite) {
  const nT = rot.length;
  const comp = new Int32Array(nT).fill(-1);
  const fila = new Uint32Array(nT);
  const ini = [], tam = [], areaC = [];
  let escrever = 0;
  for (let s = 0; s < nT; s++) {
    if (objDe[s] < 0 || rot[s] <= 0 || comp[s] >= 0) continue;
    const id = ini.length;
    const comeco = escrever;
    let ler = escrever;
    fila[escrever++] = s; comp[s] = id;
    let a = 0;
    while (ler < escrever) {
      const t = fila[ler++];
      a += area[t];
      for (let k = 0; k < 3; k++) {
        const u = viz[t * 3 + k];
        if (u >= 0 && comp[u] < 0 && rot[u] === rot[s] && objDe[u] === objDe[s]) { comp[u] = id; fila[escrever++] = u; }
      }
    }
    ini.push(comeco); tam.push(escrever - comeco); areaC.push(a);
  }
  const pequenas = [];
  for (let c = 0; c < ini.length; c++) if (areaC[c] < limite) pequenas.push(c);
  pequenas.sort((x, y) => areaC[x] - areaC[y] || x - y);
  let mudou = 0;
  const votos = new Float64Array(ESTADO_MAXIMO + 2);
  for (const c of pequenas) {
    votos.fill(0);
    const meu = rot[fila[ini[c]]];
    for (let i = ini[c]; i < ini[c] + tam[c]; i++) {
      const t = fila[i];
      for (let k = 0; k < 3; k++) {
        const u = viz[t * 3 + k];
        if (u >= 0 && objDe[u] === objDe[t] && rot[u] > 0 && rot[u] !== meu) votos[rot[u]] += 1;
      }
    }
    let melhor = 0;
    for (let f = 1; f < votos.length; f++) if (votos[f] > votos[melhor]) melhor = f;
    if (!melhor) continue;
    for (let i = ini[c]; i < ini[c] + tam[c]; i++) rot[fila[i]] = melhor;
    mudou++;
  }
  return mudou;
}

function areaT(P, I, t) {
  const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
  const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
  const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
  return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
}
