// Operação: separar por cor = INCRUSTAÇÃO (etapa 1.8).
//
// A região de uma cor (o olho, o sorriso, o cabedal do tênis…) vira uma CAMADA
// de profundidade ajustável (padrão 1 mm) que segue a superfície da peça; o corpo
// ganha só um REBAIXO com o formato exato da camada. Nada atravessa o modelo.
// Camada e corpo viram PARTES do mesmo objeto do 3MF, cada uma com o seu
// filamento: o Bambu imprime as duas juntas, prontas para o AMS.
//
// Receita: { selecao (compacta) | todas, profundidade, direcao, borda, suavizar,
//            juntar, completar, filamento, nome }
//   todas:       separa todas as cores pintadas do modelo (sem seleção)
//   profundidade: mm (0,4 a 3; padrão 1)
//   direcao:     'normais' (segue a curva da peça) ou 'x' | 'y' | 'z' (peças planas)
//   borda:       mm (−1 a +1): engorda (+) ou afina (−) a camada pela superfície
//   suavizar:    0 (não), 1 (leve), 2 (forte): tira o serrilhado do contorno
//   juntar:      cores (filamentos) que viram UMA camada junto com a cor principal
//   completar:   pega a região inteira da cor, inclusive o lado de trás
//   filamento:   filamento da camada quando a seleção é da cor do próprio corpo
// Operação pesada: roda no worker; o histórico guarda só a receita.
//
// Passo a passo (por parte do modelo):
//   1. Os triângulos da borda da pintura fina viram os pedaços reais (como no
//      recorte), e cada pedaço ganha o "rótulo" da camada a que pertence (0 = corpo).
//   2. Borda e suavizar (opcionais): uma distância pela superfície até a borda da
//      camada é calculada nos vértices, alisada, e a superfície é recortada de novo
//      na linha onde essa distância vale "borda" (sem "T", a malha continua fechada).
//   3. Cascas inteiras de uma cor (um olho que já é um corpo separado) viram a
//      parte daquela cor sem afundar nada.
//   4. Cada vértice da camada desce pela normal (ou pelo eixo) a profundidade
//      pedida, com a "esquadria" nas quinas e sem passar do fundo mínimo (a peça é
//      medida por dentro). A camada = superfície + fundo afundado + paredes na borda;
//      o corpo = o resto da superfície + o mesmo fundo + as mesmas paredes. As duas
//      partes encostam exatamente, saem fechadas e o volume soma o original.
//   5. Confere que o fundo e as paredes não atravessam a peça nem eles mesmos;
//      se atravessarem (curva fechada), alisa as normais e afunda menos ali.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { LevarCores } from '../../base/cor-suave.js';
import { pintarMalha } from './pintar.js';
import { todasAsPartes, filamentoDaParte } from '../../base/projeto.js';
import { corSimples, atualizarResumo } from '../../base/pintura.js';
import { analisar, ESTADO_MAXIMO } from '../../base/io/pintura-bambu.js';
import { vizinhanca, expandir, INTEIRO, MENOS, criarContexto, completarPelaCor } from '../nucleo/selecao.js';
import { GradeDeTriangulos } from '../nucleo/membrana.js';
import { ArrayCrescente } from '../../base/malha.js';
import { novoTrabalho, coord, criarVertice, triangulosDaParte, codigoNaPeca, volumeDe, areaDe, regioes } from './recortar.js';

export const PROFUNDIDADE_PADRAO = 1; // mm
export const PROFUNDIDADE_MIN = 0.4;
export const PROFUNDIDADE_MAX = 3;
export const BORDA_MAX = 1; // mm, para mais ou para menos
export const FUNDO_MINIMO = 0.8; // mm de corpo embaixo da camada (duas paredes do bico 0,4)
const CAMADA_MINIMA = 0.2; // mm: onde a peça é fina demais, a camada fica com isso
const ESCALA_MAXIMA = 1.8; // esquadria nas quinas (1/cos do ângulo), no máximo
const SUAVIZAR_PASSOS = [0, 3, 10];
const NOMES_SUAVIZAR = ['', 'leve', 'forte'];
const TEMP = 1 << 30; // ids provisórios dos vértices do fundo
const GRUDADA = 0.05; // mm: "espessura" menor que isso é uma casca encostada noutra, não a peça
const MIUDO = 0.4; // mm (o bico): dobrinhas menores que isso no fundo não aparecem na impressão

/** Erro com texto para o Yuri (sem jargão). */
export class ErroIncrustacao extends Error {}

const mmTexto = (v) => (Math.round(v * 100) / 100).toLocaleString('pt-BR');

export const incrustar = {
  tipo: 'incrustar',
  editavel: true,
  pesada: true,
  limpaSelecao: true,

  rotulo(p) {
    const o = opcoesDaReceita(p);
    const onde = p.todas ? 'todas as cores' : p.nome || 'a seleção';
    const extras = [];
    if (o.borda) extras.push(`borda ${o.borda > 0 ? '+' : ''}${mmTexto(o.borda)} mm`);
    if (o.suavizar) extras.push(`suavizada ${NOMES_SUAVIZAR[o.suavizar]}`);
    if (o.juntar.length) extras.push(`junto com ${o.juntar.join(', ')}`);
    return `Separar por cor: ${onde}, ${mmTexto(o.profundidade)} mm${extras.length ? ` (${extras.join(', ')})` : ''}`;
  },

  aplicar(malha, p) {
    let mascara = null;
    if (!p.todas) {
      mascara = expandir(p.selecao, malha.indices.length / 3);
      if (!mascara) throw new Error('A seleção deste passo é de outra versão do modelo.');
      // cor suave (modelo colorido): antes divide na linha da cor e pinta a região
      if (p.pintar) {
      // (completar pela cor suave antes: depois de pintar, a cor de trás já não conta)
      if (p.completar !== false) mascara = completarPelaCor(malha, criarContexto(malha), mascara);
      mascara = pintarMalha(malha, mascara, p.pintar).mascara;
    }
    }
    const info = incrustarMalha(malha, mascara, opcoesDaReceita(p));
    return { volta: null, tela: 'refazer', info };
  },
};

/** Opções da receita, com os limites e os valores padrão. */
export function opcoesDaReceita(p = {}) {
  const num = (v, padrao, lo, hi) => {
    const n = Number(v);
    return v != null && v !== '' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : padrao;
  };
  const suav = Number(p.suavizar);
  return {
    todas: !!p.todas,
    profundidade: num(p.profundidade, PROFUNDIDADE_PADRAO, PROFUNDIDADE_MIN, PROFUNDIDADE_MAX),
    direcao: ['x', 'y', 'z'].includes(p.direcao) ? p.direcao : 'normais',
    borda: num(p.borda, 0, -BORDA_MAX, BORDA_MAX),
    suavizar: suav === 1 || suav === 2 ? suav : 0,
    juntar: Array.isArray(p.juntar) ? [...new Set(p.juntar.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= ESTADO_MAXIMO))] : [],
    completar: p.completar !== false,
    filamento: Number(p.filamento) > 0 ? Math.round(Number(p.filamento)) : 0,
  };
}

// ---------------------------------------------------------------------------

/**
 * Separa por cor. mascara: Uint8Array por triângulo (ver selecao.js) ou null =
 * todas as cores pintadas. Muda a malha. Devolve
 * { camadas: [{ nome, filamento, area, volume, profundidadeMinima }], avisos }.
 */
export function incrustarMalha(malha, mascara, opcoesEntrada = {}) {
  const op = opcoesDaReceita({ ...opcoesEntrada, todas: !mascara });
  const ctx = criarContexto(malha);
  const partes = todasAsPartes(malha);
  const cor = malha.pinturaCor;
  const p = malha.posicoes, idx = malha.indices;
  const nTri = idx.length / 3;
  const areaT = (t) => {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  };
  // cores (filamentos) que saem num triângulo, com a fração da área de cada uma
  const coresDo = (t, fil, f) => {
    const e = cor ? corSimples(cor, t) : 0;
    if (e >= 0) { f(e > 0 ? e : fil, 1); return; }
    if (e === -1) {
      const an = analisar(cor.codigos, cor.inicio[t], cor.inicio[t + 1]);
      for (let s = 0; s <= ESTADO_MAXIMO; s++) if (an.areas[s] > 0) f(s > 0 ? s : fil, an.areas[s]);
      return;
    }
    f(fil, 1); // código quebrado: conta como sem pintura
  };
  const passa = (v, c) => v === INTEIRO || (v < MENOS ? c === v : c !== v - MENOS);

  // 1. partes envolvidas, as camadas (grupos de cores) de cada uma e a região
  const regiao = new Uint8Array(nTri);
  const itens = [];
  for (let k = 0; k < partes.length; k++) {
    const { parte, objeto } = partes[k];
    if (parte.subtipo && parte.subtipo !== 'normal_part') continue;
    const fil = filamentoDaParte(parte, objeto);
    const t0 = parte.primeiroTriangulo, t1 = t0 + parte.numTriangulos;
    const areas = new Float64Array(ESTADO_MAXIMO + 1);
    let tem = false;
    for (let t = t0; t < t1; t++) {
      const v = mascara ? mascara[t] : INTEIRO;
      if (!v) continue;
      tem = true;
      const a = areaT(t);
      coresDo(t, fil, (c, fr) => { if (passa(v, c)) areas[c] += a * fr; });
    }
    if (!tem) continue;
    const g = gruposDaParte(areas, fil, op, !!mascara);
    if (!g) continue;
    if (!mascara) {
      regiao.fill(1, t0, t1);
    } else {
      const fila = [];
      for (let t = t0; t < t1; t++) if (mascara[t]) { regiao[t] = 1; fila.push(t); }
      // completar pela cor: cresce pela superfície pelas cores das camadas (o lado de trás)
      if (op.completar && !g.modoCorpo) {
        const naCor = (t) => { let sim = false; coresDo(t, fil, (c) => { if (g.grupoDe[c]) sim = true; }); return sim; };
        for (let i = 0; i < fila.length; i++) {
          const t = fila[i];
          for (let e = 0; e < 3; e++) {
            const u = ctx.viz[t * 3 + e];
            if (u < t0 || u >= t1 || regiao[u] || !naCor(u)) continue;
            regiao[u] = 1;
            fila.push(u);
          }
        }
      }
    }
    itens.push({ k, fil, ...g });
  }
  if (!itens.length) {
    throw new ErroIncrustacao(mascara
      ? 'Selecione a cor que quer separar (a varinha por cor pega a região inteira).'
      : 'O modelo não tem pintura de outra cor para separar. Pinte no Bambu Studio (ou selecione uma região e escolha o filamento da camada).');
  }

  // 2. cada parte
  const trab = novoTrabalho(malha);
  const resultados = new Map();
  const avisos = [];
  for (const item of itens) {
    const escolher = (t, ef) => {
      if (!regiao[t]) return 0;
      if (item.modoCorpo) return ef === item.fil && passa(mascara[t] || INTEIRO, ef) ? 1 : 0;
      return item.grupoDe[ef];
    };
    const r = incrustarParte(trab, ctx, regiao, item, op, escolher);
    if (!r) continue;
    resultados.set(item.k, r);
    avisos.push(...r.avisos);
  }
  if (!resultados.size) throw new ErroIncrustacao('Não achei nenhuma região para separar. Confira a seleção (a varinha por cor pega a região inteira).');
  const camadas = montarMalha(trab, resultados);
  if (malha.pinturaCor) atualizarResumo(malha);
  return { camadas, avisos };
}

/** Outro filamento para a camada quando a seleção é da cor do próprio corpo. */
function outroFilamento(fil) {
  return fil === 1 ? 2 : 1;
}

/**
 * Grupos de cores (camadas) de uma parte, pela área de cada cor na região:
 *   grupoDe[cor] = número da camada (0 = fica no corpo), filamentos[camada].
 * Com seleção, a cor principal leva junto as cores de "juntar"; sem seleção
 * (todas as cores), as cores de "juntar" viram uma camada só.
 */
function gruposDaParte(areas, fil, op, comSelecao) {
  let total = 0;
  for (let c = 1; c <= ESTADO_MAXIMO; c++) total += areas[c];
  if (!(total > 0)) return null;
  // com seleção, migalhas de cor vizinha na borda (menos de 2%) não viram camada
  const minimo = comSelecao ? total * 0.02 : 1e-9;
  const cores = [];
  for (let c = 1; c <= ESTADO_MAXIMO; c++) if (c !== fil && areas[c] > minimo) cores.push(c);
  const grupoDe = new Uint8Array(ESTADO_MAXIMO + 1);
  const filamentos = [0];
  if (!cores.length) {
    // seleção só na cor do corpo (uma letra numa placa lisa): a camada vai para outro filamento
    if (!comSelecao || !(areas[fil] > 0)) return null;
    grupoDe[fil] = 1;
    filamentos.push(op.filamento && op.filamento !== fil ? op.filamento : outroFilamento(fil));
    return { grupoDe, filamentos, modoCorpo: true };
  }
  const juntar = new Set(op.juntar.filter((c) => c !== fil));
  let principal = cores[0];
  for (const c of cores) if (areas[c] > areas[principal]) principal = c;
  if (comSelecao && juntar.size) juntar.add(principal);
  const ordem = [...cores, ...[...juntar].filter((c) => !cores.includes(c)).sort((a, b) => a - b)];
  let gJ = 0;
  for (const c of ordem) {
    if (juntar.size >= 2 && juntar.has(c)) {
      if (!gJ) {
        let f = comSelecao ? principal : -1;
        if (f < 0) for (const j of juntar) if (f < 0 || areas[j] > areas[f]) f = j;
        filamentos.push(f);
        gJ = filamentos.length - 1;
      }
      grupoDe[c] = gJ;
    } else if (cores.includes(c)) {
      filamentos.push(c);
      grupoDe[c] = filamentos.length - 1;
    }
  }
  return { grupoDe, filamentos, modoCorpo: false };
}

// ---------------------------------------------------------------------------
// uma parte

function nomeDaParte(malha, k) {
  const { parte, objeto } = todasAsPartes(malha)[k];
  return objeto.partes.length > 1 ? `${objeto.nome} › ${parte.nome}` : objeto.nome;
}

const totalDeVertices = (trab) => trab.nV0 + trab.novos.tamanho / 3;
const vizDe = (trab, L) => vizinhanca({ posicoes: { length: totalDeVertices(trab) * 3 }, indices: L });

function incrustarParte(trab, ctx, regiao, item, op, escolher) {
  const malha = trab.malha;
  const nome = nomeDaParte(malha, item.k);
  const w = triangulosDaParte(trab, ctx, regiao, item.k, escolher);
  if (!w.sel.some((s) => s > 0)) return null;
  let viz = vizDe(trab, w.L);
  for (let i = 0; i < viz.length; i++) {
    if (viz[i] < 0) throw new ErroIncrustacao(`A malha de "${nome}" tem furos (não é fechada). Conserte a malha (por exemplo, no Bambu Studio) e tente de novo.`);
  }
  const sinal = volumeDe(trab, w.L) < 0 ? -1 : 1;
  const avisos = [];

  // borda e suavizar: recorta a superfície de novo pela distância até a borda
  if (op.borda || op.suavizar) {
    for (let g = 1; g < item.filamentos.length; g++) {
      if (!w.sel.includes(g)) continue;
      if (ajustarBorda(trab, w, g, op.borda, SUAVIZAR_PASSOS[op.suavizar])) viz = vizDe(trab, w.L);
    }
    if (!w.sel.some((s) => s > 0)) {
      throw new ErroIncrustacao(`Com a borda ${mmTexto(op.borda)} mm${op.suavizar ? ' e suavizada' : ''}, a camada de "${nome}" sumiu (o desenho é fino demais). Use uma borda maior ou suavize menos.`);
    }
  }
  const { L } = w;
  const lab = w.sel;
  const n = lab.length;
  const pos = (v, e) => coord(trab, v, e);

  // cascas (corpos soltos) inteiras de uma cor: viram a parte daquela cor sem afundar
  const { comp, nc } = regioes(viz, new Uint8Array(n));
  const areaComp = new Float64Array(nc * (item.filamentos.length));
  const G = item.filamentos.length;
  const areaTri = new Float64Array(n);
  for (let t = 0; t < n; t++) {
    areaTri[t] = areaDe(trab, L[t * 3], L[t * 3 + 1], L[t * 3 + 2]);
    areaComp[comp[t] * G + lab[t]] += areaTri[t];
  }
  const casca = new Uint8Array(nc); // camada da casca inteira (0 = não é)
  for (let c = 0; c < nc; c++) {
    if (areaComp[c * G] > 0) continue;
    let maior = 0, usados = 0;
    for (let g = 1; g < G; g++) if (areaComp[c * G + g] > 0) { usados++; if (!maior || areaComp[c * G + g] > areaComp[c * G + maior]) maior = g; }
    if (!maior) continue;
    if (usados === 1) { casca[c] = maior; continue; }
    // casca toda pintada de várias cores: a cor maior fica como corpo (com a pintura) e as outras viram camada
    for (let t = 0; t < n; t++) if (comp[t] === c && lab[t] === maior) lab[t] = 0;
    avisos.push(`Em "${nome}", uma peça solta é toda pintada; a cor ${item.filamentos[maior]} ficou como corpo dela (continua pintada).`);
  }
  let temCorpo = false;
  for (let t = 0; t < n && !temCorpo; t++) if (lab[t] === 0) temCorpo = true;
  if (!temCorpo) throw new ErroIncrustacao(`"${nome}" é todo dessa cor: não sobra corpo para o rebaixo. Para mudar a cor da peça inteira, troque o filamento dela na lista.`);
  corrigirBeliscos(trab, L, viz, lab, nome);

  // ---- vértices a afundar
  const NV = totalDeVertices(trab);
  const local = new Int32Array(NV).fill(-1);
  const verts = [];
  for (let t = 0; t < n; t++) {
    if (!lab[t] || casca[comp[t]]) continue;
    for (let q = 0; q < 3; q++) { const v = L[t * 3 + q]; if (local[v] < 0) { local[v] = verts.length; verts.push(v); } }
  }
  const m = verts.length;
  const info = (g) => ({ filamento: item.filamentos[g] });
  if (!m) {
    // só cascas inteiras: nada a afundar
    return montarResultado(trab, item, w, lab, comp, casca, null, sinal, nome, avisos, info);
  }
  // incidência vértice -> triângulos (todos os que tocam um vértice a afundar)
  const ini = new Uint32Array(m + 1);
  for (let i = 0; i < n * 3; i++) { const lv = local[L[i]]; if (lv >= 0) ini[lv + 1]++; }
  for (let i = 0; i < m; i++) ini[i + 1] += ini[i];
  const inc = new Uint32Array(ini[m]);
  const cursor = ini.slice(0, m);
  for (let i = 0; i < n * 3; i++) { const lv = local[L[i]]; if (lv >= 0) inc[cursor[lv]++] = (i / 3) | 0; }
  // normais dos triângulos (para fora)
  const N = new Float64Array(n * 3);
  for (let t = 0; t < n; t++) {
    const a = L[t * 3], b = L[t * 3 + 1], c = L[t * 3 + 2];
    const ux = pos(b, 0) - pos(a, 0), uy = pos(b, 1) - pos(a, 1), uz = pos(b, 2) - pos(a, 2);
    const vx = pos(c, 0) - pos(a, 0), vy = pos(c, 1) - pos(a, 1), vz = pos(c, 2) - pos(a, 2);
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l > 0) { nx *= sinal / l; ny *= sinal / l; nz *= sinal / l; }
    N[t * 3] = nx; N[t * 3 + 1] = ny; N[t * 3 + 2] = nz;
  }
  // normal de cada vértice, pesada pelo ângulo do canto (todos os triângulos em volta)
  const dir = new Float64Array(m * 3);
  for (let i = 0; i < m; i++) {
    const v = verts[i];
    let x = 0, y = 0, z = 0;
    for (let s = ini[i]; s < ini[i + 1]; s++) {
      const t = inc[s];
      const ang = anguloNoCanto(pos, L, t, v);
      x += N[t * 3] * ang; y += N[t * 3 + 1] * ang; z += N[t * 3 + 2] * ang;
    }
    const l = Math.hypot(x, y, z) || 1;
    dir[i * 3] = x / l; dir[i * 3 + 1] = y / l; dir[i * 3 + 2] = z / l;
  }
  const grade = new GradeDeTriangulos(L, pos);
  // (o ponto médio só pela própria camada: a quina da peça não puxa o fundo para baixo)
  const longe = superficieDeLonge(verts, L, N, areaTri, pos, Math.max(0.25, op.profundidade * 0.5), (t) => lab[t] && !casca[comp[t]]);
  if (op.direcao === 'normais') {
    const nl = longe.normais;
    for (let i = 0; i < m; i++) {
      const c = nl[i * 3] * dir[i * 3] + nl[i * 3 + 1] * dir[i * 3 + 1] + nl[i * 3 + 2] * dir[i * 3 + 2];
      // onde a peça é fina e os dois lados se anulam, fica a normal local
      if (c > 0.3) { dir[i * 3] = nl[i * 3]; dir[i * 3 + 1] = nl[i * 3 + 1]; dir[i * 3 + 2] = nl[i * 3 + 2]; }
    }
  }
  // vizinhos entre os vértices a afundar (pelos lados dos triângulos com camada)
  const vizV = vizinhosDosVertices(L, lab, comp, casca, local, m);
  const eixo = op.direcao === 'normais' ? null : { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }[op.direcao];
  if (eixo) {
    // o sentido do eixo: o lado para onde a camada está virada
    let s = 0;
    for (let t = 0; t < n; t++) if (lab[t] && !casca[comp[t]]) s += areaTri[t] * (N[t * 3] * eixo[0] + N[t * 3 + 1] * eixo[1] + N[t * 3 + 2] * eixo[2]);
    const e = s < 0 ? -1 : 1;
    let deLado = 0, total = 0;
    for (let t = 0; t < n; t++) {
      if (!lab[t] || casca[comp[t]]) continue;
      total += areaTri[t];
      if ((N[t * 3] * eixo[0] + N[t * 3 + 1] * eixo[1] + N[t * 3 + 2] * eixo[2]) * e < 0.25) deLado += areaTri[t];
    }
    if (deLado > total * 0.002) {
      throw new ErroIncrustacao(`Em "${nome}", parte da cor está numa face que não fica virada para o eixo ${op.direcao.toUpperCase()}. Use a direção "Pela peça" (segue a curva) ou selecione só a face de cima.`);
    }
    for (let i = 0; i < m; i++) { dir[i * 3] = eixo[0] * e; dir[i * 3 + 1] = eixo[1] * e; dir[i * 3 + 2] = eixo[2] * e; }
  }

  const prof = op.profundidade;
  const fator = new Float64Array(m).fill(1); // < 1 onde a curva é fechada demais
  const escala = new Float64Array(m);
  const limite = new Float64Array(m);
  const d = new Float64Array(m);
  const fundo = new Float64Array(m * 3);
  const P = [0, 0, 0], Q = [0, 0, 0];
  const acertos = [];
  const espessura = new Float64Array(m); // limite pela espessura da peça (medido uma vez)
  const teto = new Float64Array(m).fill(Infinity); // quanto o fundo pode descer (mm, pela direção) sem passar do fundo mínimo
  let medida = false;
  const calcular = () => {
    for (let i = 0; i < m; i++) {
      // esquadria: nas quinas, desce mais para ficar "prof" longe de cada face
      let menor = 1;
      if (!eixo) {
        for (let s = ini[i]; s < ini[i + 1]; s++) {
          const t = inc[s];
          if (!lab[t]) continue;
          const c = dir[i * 3] * N[t * 3] + dir[i * 3 + 1] * N[t * 3 + 1] + dir[i * 3 + 2] * N[t * 3 + 2];
          if (c < menor) menor = c;
        }
      }
      escala[i] = 1 / Math.max(1 / ESCALA_MAXIMA, menor);
      if (!medida) espessura[i] = medirEspessura(i);
      limite[i] = espessura[i] * fator[i];
      d[i] = limite[i];
    }
    medida = true;
    alisarProfundidade();
  };
  // espessura da peça embaixo do ponto: a camada deixa pelo menos o fundo mínimo
  const medirEspessura = (i) => {
    const v = verts[i];
    P[0] = pos(v, 0); P[1] = pos(v, 1); P[2] = pos(v, 2);
    const comprimento = prof * escala[i] + FUNDO_MINIMO + 0.01;
    for (let e = 0; e < 3; e++) Q[e] = P[e] - dir[i * 3 + e] * comprimento;
    // onde o raio SAI da peça de verdade: conta entradas e saídas (malhas com cascas
    // que se cruzam por dentro têm superfícies escondidas logo abaixo da de fora)
    acertos.length = 0;
    grade.segmento(pos, P, Q, v, (f, lado) => { acertos.push(f, lado * sinal > 0 ? -1 : 1); });
    let fr = Infinity;
    if (acertos.length) {
      const ordem = [];
      for (let a = 0; a < acertos.length; a += 2) ordem.push(a);
      ordem.sort((x, y) => acertos[x] - acertos[y]);
      let dentro = 1;
      for (const a of ordem) { dentro += acertos[a + 1]; if (dentro <= 0) { fr = acertos[a]; break; } }
      // saída logo na largada: a face está colada noutra casca (superfície escondida); não dá para medir
      if (fr * comprimento < GRUDADA) fr = Infinity;
    }
    let lim = prof;
    teto[i] = Infinity;
    if (Number.isFinite(fr)) {
      const h = fr * comprimento;
      let pode = h - FUNDO_MINIMO;
      teto[i] = Math.max(pode, Math.min(CAMADA_MINIMA, h * 0.4));
      if (pode < CAMADA_MINIMA) pode = Math.min(CAMADA_MINIMA, h * 0.4);
      lim = Math.min(prof, pode / escala[i]);
    }
    return lim;
  };
  // alisa a profundidade (sem passar do limite de cada ponto) e põe o fundo
  const alisarProfundidade = () => {
    const dn = new Float64Array(m);
    for (let passo = 0; passo < 3; passo++) {
      for (let i = 0; i < m; i++) {
        let s = d[i], c = 1;
        for (let j = vizV.ini[i]; j < vizV.ini[i + 1]; j++) { s += d[vizV.lista[j]]; c++; }
        dn[i] = Math.min(limite[i], s / c);
      }
      d.set(dn);
    }
    for (let i = 0; i < m; i++) {
      const v = verts[i];
      // o fundo fica na profundidade pedida abaixo da superfície MÉDIA: um morrinho
      // da textura desce mais, uma covinha menos (sem ficar mais rasa que a camada mínima)
      const k = d[i] * escala[i];
      let acima = 0;
      for (let e = 0; e < 3; e++) acima += (pos(v, e) - longe.medias[i * 3 + e]) * dir[i * 3 + e];
      const desce = Math.min(teto[i], Math.max(Math.min(CAMADA_MINIMA, k), k + acima * fator[i]));
      for (let e = 0; e < 3; e++) fundo[i * 3 + e] = pos(v, e) - dir[i * 3 + e] * desce;
    }
  };
  const posT = (v, e) => (v >= TEMP ? fundo[(v - TEMP) * 3 + e] : coord(trab, v, e));

  let novos = null;
  for (let tentativa = 0; ; tentativa++) {
    calcular();
    novos = montarNovos(L, viz, lab, comp, casca, local);
    const ruins = dobras(L, lab, comp, casca, local, novos.paredes, posT, dir, sinal);
    if (!ruins.size) break;
    if (tentativa >= 7) {
      // sobrou pouco (detalhes miúdos que dobram, como cadarço e costura): fica, com aviso
      if (ruins.size <= m * 0.02) {
        avisos.push(`Em "${nome}", alguns detalhes miúdos (${Math.max(1, Math.round((ruins.size / m) * 100))}% da camada) dobram sobre eles mesmos; ali a camada ficou bem rasa. Confira no Bambu Studio.`);
        break;
      }
      throw new ErroIncrustacao(`Em "${nome}" a cor está numa curva fechada demais para ${mmTexto(prof)} mm de profundidade: o fundo da camada dobraria sobre ele mesmo. Diminua a profundidade (ou use "Suavizar borda") e tente de novo.`);
    }
    // afunda menos perto dos pontos que dobraram
    const perto = new Set(ruins);
    for (const i of ruins) for (let j = vizV.ini[i]; j < vizV.ini[i + 1]; j++) perto.add(vizV.lista[j]);
    for (const i of perto) fator[i] *= 0.5;
  }
  let menor = Infinity, rasos = 0, somaRasos = 0;
  for (let i = 0; i < m; i++) {
    if (d[i] < menor) menor = d[i];
    if (d[i] < prof * 0.95) { rasos++; somaRasos += d[i]; }
  }
  if (rasos) {
    const media = Math.max(0.01, somaRasos / rasos);
    avisos.push(`Em "${nome}", ${Math.max(1, Math.round((rasos / m) * 100))}% da camada ficou mais rasa que o pedido (ali, ${mmTexto(media)} mm na média), onde a peça é fina, a curva é fechada ou a malha tem dobras.`);
  }
  // vértices do fundo de verdade
  const real = new Uint32Array(m);
  for (let i = 0; i < m; i++) real[i] = criarVertice(trab, fundo[i * 3], fundo[i * 3 + 1], fundo[i * 3 + 2], false);
  const trocar = (lista) => { for (let i = 0; i < lista.length; i++) if (lista[i] >= TEMP) lista[i] = real[lista[i] - TEMP]; };
  trocar(novos.corpo.tris);
  for (const c of novos.camadas.values()) trocar(c.tris);
  return montarResultado(trab, item, w, lab, comp, casca, novos, sinal, nome, avisos, info, menor);
}

/** Ângulo do canto do triângulo t no vértice v. */
function anguloNoCanto(pos, L, t, v) {
  let q = 0;
  while (q < 3 && L[t * 3 + q] !== v) q++;
  const a = L[t * 3 + q], b = L[t * 3 + (q + 1) % 3], c = L[t * 3 + (q + 2) % 3];
  const ux = pos(b, 0) - pos(a, 0), uy = pos(b, 1) - pos(a, 1), uz = pos(b, 2) - pos(a, 2);
  const vx = pos(c, 0) - pos(a, 0), vy = pos(c, 1) - pos(a, 1), vz = pos(c, 2) - pos(a, 2);
  const lu = Math.hypot(ux, uy, uz), lv = Math.hypot(vx, vy, vz);
  if (!(lu > 0 && lv > 0)) return 0;
  return Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy + uz * vz) / (lu * lv))));
}

/**
 * A superfície "vista de longe" em cada vértice a afundar: a normal média e o
 * ponto médio dos triângulos em volta (pela área), espalhados numa grade de
 * cubinhos de lado h e lidos de volta por interpolação trilinear.
 *
 * Por que: numa malha de facetas com pedacinhos da pintura fina, ou numa malha
 * esculpida com textura miúda (o tecido do tênis do smile), a normal de cada
 * vértice muda de repente e o fundo afundado dobraria sobre ele mesmo. O fundo
 * segue a superfície média (as quinas de verdade continuam pela esquadria).
 * contaNaMedia(t): se o triângulo t entra no ponto médio (a normal usa todos).
 * Devolve { normais, medias } (Float64Array, 3 por vértice; normal 0 = sem dado).
 */
function superficieDeLonge(verts, L, N, areaTri, pos, h, contaNaMedia) {
  const m = verts.length;
  const n = areaTri.length;
  // só a vizinhança dos vértices a afundar
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m; i++) for (let e = 0; e < 3; e++) { const x = pos(verts[i], e); if (x < lo[e]) lo[e] = x; if (x > hi[e]) hi[e] = x; }
  for (let e = 0; e < 3; e++) { lo[e] -= 3 * h; hi[e] += 3 * h; }
  const K = 1 << 17;
  const celulas = new Map();
  const acc = new ArrayCrescente(Float64Array, 7 * 4096); // normal (3), ponto × área (3), área
  const indice = (ix, iy, iz) => ix + K * (iy + K * iz);
  for (let t = 0; t < n; t++) {
    const cx = (pos(L[t * 3], 0) + pos(L[t * 3 + 1], 0) + pos(L[t * 3 + 2], 0)) / 3;
    const cy = (pos(L[t * 3], 1) + pos(L[t * 3 + 1], 1) + pos(L[t * 3 + 2], 1)) / 3;
    const cz = (pos(L[t * 3], 2) + pos(L[t * 3 + 1], 2) + pos(L[t * 3 + 2], 2)) / 3;
    if (cx < lo[0] || cx > hi[0] || cy < lo[1] || cy > hi[1] || cz < lo[2] || cz > hi[2]) continue;
    const a = areaTri[t];
    if (!(a > 0)) continue;
    const gx = (cx - lo[0]) / h - 0.5, gy = (cy - lo[1]) / h - 0.5, gz = (cz - lo[2]) / h - 0.5;
    const ix = Math.floor(gx), iy = Math.floor(gy), iz = Math.floor(gz);
    const fx = gx - ix, fy = gy - iy, fz = gz - iz;
    for (let q = 0; q < 8; q++) {
      const p = (q & 1 ? fx : 1 - fx) * (q & 2 ? fy : 1 - fy) * (q & 4 ? fz : 1 - fz) * a;
      if (!(p > 0)) continue;
      const k = indice(ix + (q & 1), iy + ((q >> 1) & 1), iz + ((q >> 2) & 1));
      let c = celulas.get(k);
      if (c === undefined) {
        c = acc.tamanho / 7;
        celulas.set(k, c);
        acc.push3(0, 0, 0); acc.push3(0, 0, 0); acc.push1(0);
      }
      const D = acc.dados;
      D[c * 7] += N[t * 3] * p; D[c * 7 + 1] += N[t * 3 + 1] * p; D[c * 7 + 2] += N[t * 3 + 2] * p;
      if (contaNaMedia(t)) { D[c * 7 + 3] += cx * p; D[c * 7 + 4] += cy * p; D[c * 7 + 5] += cz * p; D[c * 7 + 6] += p; }
    }
  }
  const D = acc.dados;
  const normais = new Float64Array(m * 3), medias = new Float64Array(m * 3);
  for (let i = 0; i < m; i++) {
    const v = verts[i];
    const x0 = pos(v, 0), y0 = pos(v, 1), z0 = pos(v, 2);
    const gx = (x0 - lo[0]) / h - 0.5, gy = (y0 - lo[1]) / h - 0.5, gz = (z0 - lo[2]) / h - 0.5;
    const ix = Math.floor(gx), iy = Math.floor(gy), iz = Math.floor(gz);
    const fx = gx - ix, fy = gy - iy, fz = gz - iz;
    let x = 0, y = 0, z = 0, px = 0, py = 0, pz = 0, pa = 0;
    for (let q = 0; q < 8; q++) {
      const c = celulas.get(indice(ix + (q & 1), iy + ((q >> 1) & 1), iz + ((q >> 2) & 1)));
      if (c === undefined) continue;
      const p = (q & 1 ? fx : 1 - fx) * (q & 2 ? fy : 1 - fy) * (q & 4 ? fz : 1 - fz);
      x += D[c * 7] * p; y += D[c * 7 + 1] * p; z += D[c * 7 + 2] * p;
      px += D[c * 7 + 3] * p; py += D[c * 7 + 4] * p; pz += D[c * 7 + 5] * p; pa += D[c * 7 + 6] * p;
    }
    const l = Math.hypot(x, y, z);
    if (l > 0) { normais[i * 3] = x / l; normais[i * 3 + 1] = y / l; normais[i * 3 + 2] = z / l; }
    if (pa > 0) { medias[i * 3] = px / pa; medias[i * 3 + 1] = py / pa; medias[i * 3 + 2] = pz / pa; } else { medias[i * 3] = x0; medias[i * 3 + 1] = y0; medias[i * 3 + 2] = z0; }
  }
  return { normais, medias };
}

/** Vizinhos (CSR) entre os vértices a afundar, pelos lados dos triângulos com camada. */
function vizinhosDosVertices(L, lab, comp, casca, local, m) {
  const conta = new Uint32Array(m + 1);
  const n = lab.length;
  for (let t = 0; t < n; t++) {
    if (!lab[t] || casca[comp[t]]) continue;
    for (let q = 0; q < 3; q++) conta[local[L[t * 3 + q]] + 1] += 2;
  }
  for (let i = 0; i < m; i++) conta[i + 1] += conta[i];
  const bruto = new Int32Array(conta[m]);
  const cur = conta.slice(0, m);
  for (let t = 0; t < n; t++) {
    if (!lab[t] || casca[comp[t]]) continue;
    for (let q = 0; q < 3; q++) {
      const a = local[L[t * 3 + q]], b = local[L[t * 3 + (q + 1) % 3]], c = local[L[t * 3 + (q + 2) % 3]];
      bruto[cur[a]++] = b;
      bruto[cur[a]++] = c;
    }
  }
  // sem repetidos
  const ini = new Uint32Array(m + 1);
  const lista = new ArrayCrescente(Int32Array, conta[m] / 2 + 16);
  const visto = new Int32Array(m).fill(-1);
  for (let i = 0; i < m; i++) {
    for (let s = conta[i]; s < conta[i + 1]; s++) {
      const j = bruto[s];
      if (visto[j] === i) continue;
      visto[j] = i;
      lista.push1(j);
    }
    ini[i + 1] = lista.tamanho;
  }
  return { ini, lista: lista.final() };
}

/**
 * Fundo e paredes (com os ids provisórios TEMP + i dos vértices afundados).
 * Devolve { corpo: {tris, de}, camadas: Map(camada -> {tris, de}), paredes (lados p, q da borda) }.
 * de = triângulo de trabalho de onde vem a superfície, ou -1 (fundo e paredes).
 */
function montarNovos(L, viz, lab, comp, casca, local) {
  const n = lab.length;
  const corpo = { tris: new ArrayCrescente(Uint32Array, L.length + 1024), de: new ArrayCrescente(Int32Array, n + 1024) };
  const camadas = new Map();
  const camada = (g) => {
    if (!camadas.has(g)) camadas.set(g, { tris: new ArrayCrescente(Uint32Array, 3 * 1024), de: new ArrayCrescente(Int32Array, 1024) });
    return camadas.get(g);
  };
  const paredes = new ArrayCrescente(Uint32Array, 2 * 1024); // lados da borda (p, q), uma vez cada
  const add = (alvo, a, b, c, de = -1) => { alvo.tris.push3(a, b, c); alvo.de.push1(de); };
  const F = (v) => TEMP + local[v];
  for (let t = 0; t < n; t++) {
    const g = lab[t];
    const a = L[t * 3], b = L[t * 3 + 1], c = L[t * 3 + 2];
    if (!g) { add(corpo, a, b, c, t); continue; }
    const cm = camada(g);
    add(cm, a, b, c, t);
    if (casca[comp[t]]) continue;
    // fundo: a camada olha para dentro, o corpo olha para a camada
    const fa = F(a), fb = F(b), fc = F(c);
    add(cm, fa, fc, fb);
    add(corpo, fa, fb, fc);
    // paredes: cada lado entre rótulos diferentes, uma vez só
    for (let e = 0; e < 3; e++) {
      const u = viz[t * 3 + e];
      const h = lab[u];
      if (h === g || (h !== 0 && h > g)) continue;
      const p = L[t * 3 + e], q = L[t * 3 + (e + 1) % 3];
      const fp = F(p), fq = F(q);
      const outro = h === 0 ? corpo : camada(h);
      add(cm, q, p, fp); add(cm, q, fp, fq);
      add(outro, q, fp, p); add(outro, q, fq, fp);
      paredes.push1(p); paredes.push1(q);
    }
  }
  const fim = (x) => ({ tris: x.tris.final(), de: x.de.final() });
  const r = { corpo: fim(corpo), camadas: new Map(), paredes: paredes.final() };
  for (const [g, x] of camadas) r.camadas.set(g, fim(x));
  return r;
}

/**
 * Vértices afundados (índice local) onde o fundo dobra sobre ele mesmo: um
 * triângulo do fundo virado ao contrário do triângulo de cima (ou quase sem
 * área), ou uma parede torcida (o fundo andando ao contrário da borda).
 * A conferência é local de propósito: muita malha de verdade já tem cascas que
 * se cruzam por dentro (o fatiador junta tudo), e o fundo herda isso.
 */
function dobras(L, lab, comp, casca, local, paredes, posT, dir, sinal) {
  const ruins = new Set();
  const n = lab.length;
  const normal = (a, b, c, saida) => {
    const ux = posT(b, 0) - posT(a, 0), uy = posT(b, 1) - posT(a, 1), uz = posT(b, 2) - posT(a, 2);
    const vx = posT(c, 0) - posT(a, 0), vy = posT(c, 1) - posT(a, 1), vz = posT(c, 2) - posT(a, 2);
    saida[0] = uy * vz - uz * vy; saida[1] = uz * vx - ux * vz; saida[2] = ux * vy - uy * vx;
    return Math.hypot(saida[0], saida[1], saida[2]);
  };
  const maiorLado2 = (a, b, c) => {
    let r = 0;
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const dx = posT(v, 0) - posT(u, 0), dy = posT(v, 1) - posT(u, 1), dz = posT(v, 2) - posT(u, 2);
      r = Math.max(r, dx * dx + dy * dy + dz * dz);
    }
    return r;
  };
  const n1 = [0, 0, 0], n2 = [0, 0, 0];
  for (let t = 0; t < n; t++) {
    if (!lab[t] || casca[comp[t]]) continue;
    const a = L[t * 3], b = L[t * 3 + 1], c = L[t * 3 + 2];
    const fa = TEMP + local[a], fb = TEMP + local[b], fc = TEMP + local[c];
    const l1 = normal(a, b, c, n1), l2 = normal(fa, fb, fc, n2);
    // lascas (quase sem largura) viram com qualquer arredondamento e não fazem diferença
    let lado2 = 0;
    for (let e = 0; e < 3; e++) {
      const u = e === 0 ? a : e === 1 ? b : c, v = e === 0 ? b : e === 1 ? c : a;
      const dx = posT(v, 0) - posT(u, 0), dy = posT(v, 1) - posT(u, 1), dz = posT(v, 2) - posT(u, 2);
      lado2 = Math.max(lado2, dx * dx + dy * dy + dz * dz);
    }
    if (!(l1 > 1e-6) || l1 < lado2 * 0.02) continue;
    // dobrinhas menores que MIUDO não fazem diferença na impressão
    if (maiorLado2(fa, fb, fc) < MIUDO * MIUDO) continue;
    // o fundo tem que olhar para fora, como a superfície média (a de cima pode ter textura)
    const ia = local[a], ib = local[b], ic = local[c];
    const mx = dir[ia * 3] + dir[ib * 3] + dir[ic * 3], my = dir[ia * 3 + 1] + dir[ib * 3 + 1] + dir[ic * 3 + 1], mz = dir[ia * 3 + 2] + dir[ib * 3 + 2] + dir[ic * 3 + 2];
    const lm = Math.hypot(mx, my, mz) || 1;
    // (se a própria superfície de cima já dobra ali, como num cadarço, o fundo só acompanha)
    // e uma face de cima quase de lado (o flanco de um detalhe) pode virar o fundo à toa
    const cimaDeFrente = (n1[0] * mx + n1[1] * my + n1[2] * mz) * sinal > l1 * lm * 0.3;
    if (cimaDeFrente && (n2[0] * mx + n2[1] * my + n2[2] * mz) * sinal < 0) {
      ruins.add(local[a]); ruins.add(local[b]); ruins.add(local[c]);
    }
  }
  for (let i = 0; i < paredes.length; i += 2) {
    const p = paredes[i], q = paredes[i + 1];
    const fp = TEMP + local[p], fq = TEMP + local[q];
    let s = 0, lt = 0, lf = 0;
    for (let e = 0; e < 3; e++) {
      const a = posT(q, e) - posT(p, e), b = posT(fq, e) - posT(fp, e);
      s += a * b; lt += a * a; lf += b * b;
    }
    if (s <= 0 && (lt >= MIUDO * MIUDO || lf >= MIUDO * MIUDO)) { ruins.add(local[p]); ruins.add(local[q]); }
  }
  return ruins;
}

function montarResultado(trab, item, w, lab, comp, casca, novos, sinal, nome, avisos, info, menor = 0) {
  if (!novos) novos = montarNovos(w.L, null, lab, comp, casca, null);
  const camadas = [];
  for (const [g, c] of [...novos.camadas].sort((a, b) => a[0] - b[0])) {
    const volume = volumeDe(trab, c.tris, sinal);
    if (!(volume > 0)) throw new ErroIncrustacao(`A camada da cor ${item.filamentos[g]} em "${nome}" saiu do avesso. Diminua a profundidade e tente de novo.`);
    let area = 0;
    for (let i = 0; i < c.de.length; i++) if (c.de[i] >= 0) area += areaDe(trab, c.tris[i * 3], c.tris[i * 3 + 1], c.tris[i * 3 + 2]);
    camadas.push({ ...c, ...info(g), area, volume, profundidadeMinima: menor });
  }
  const volCorpo = volumeDe(trab, novos.corpo.tris, sinal);
  if (!(volCorpo > 0)) throw new ErroIncrustacao(`O corpo de "${nome}" saiu do avesso. Diminua a profundidade e tente de novo.`);
  return { k: item.k, fil: item.fil, w, nome, corpo: novos.corpo, camadas, avisos };
}

// ---------------------------------------------------------------------------
// beliscos: uma camada que encosta nela mesma num vértice só

/**
 * Num vértice, cada rótulo em volta tem que formar um leque só (senão o fundo
 * e as paredes se encontram num ponto e a malha deixa de ser fechada). Onde
 * não forma, os triângulos em volta entram na camada mais comum ali.
 */
function corrigirBeliscos(trab, L, viz, lab, nome) {
  const n = lab.length;
  for (let volta = 0; volta < 12; volta++) {
    const trocas = new Map(); // vértice -> lados com rótulos diferentes
    for (let t = 0; t < n; t++) {
      for (let e = 0; e < 3; e++) {
        const u = viz[t * 3 + e];
        if (u < t || lab[t] === lab[u]) continue;
        const a = L[t * 3 + e], b = L[t * 3 + (e + 1) % 3];
        trocas.set(a, (trocas.get(a) || 0) + 1);
        trocas.set(b, (trocas.get(b) || 0) + 1);
      }
    }
    if (!trocas.size) return;
    const rotulos = new Map();
    for (let t = 0; t < n; t++) {
      for (let q = 0; q < 3; q++) {
        const v = L[t * 3 + q];
        if (!trocas.has(v)) continue;
        if (!rotulos.has(v)) rotulos.set(v, new Map());
        const r = rotulos.get(v);
        r.set(lab[t], (r.get(lab[t]) || 0) + 1);
      }
    }
    const novo = new Map();
    for (const [v, c] of trocas) {
      const r = rotulos.get(v);
      if (c <= r.size) continue;
      let melhor = 0, conta = -1;
      for (const [g, k] of r) if (g > 0 && k > conta) { melhor = g; conta = k; }
      novo.set(v, melhor);
    }
    if (!novo.size) return;
    for (let t = 0; t < n; t++) {
      for (let q = 0; q < 3; q++) {
        const g = novo.get(L[t * 3 + q]);
        if (g !== undefined) { lab[t] = g; break; }
      }
    }
  }
  throw new ErroIncrustacao(`A cor em "${nome}" encosta nela mesma em pontos demais. Use "Suavizar borda" ou ajuste a borda (±0,2 mm) e tente de novo.`);
}

// ---------------------------------------------------------------------------
// borda e suavizar

/** Fila de prioridade (menor primeiro) para a distância pela superfície. */
class Fila {
  constructor() { this.k = []; this.v = []; }
  get vazia() { return !this.k.length; }
  por(chave, valor) {
    const k = this.k, v = this.v;
    let i = k.length;
    k.push(chave); v.push(valor);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= chave) break;
      k[i] = k[p]; v[i] = v[p]; i = p;
    }
    k[i] = chave; v[i] = valor;
  }
  tirar() {
    const k = this.k, v = this.v;
    const chave = k[0], valor = v[0];
    const ck = k.pop(), cv = v.pop();
    if (k.length) {
      let i = 0;
      const n = k.length;
      for (;;) {
        let f = 2 * i + 1;
        if (f >= n) break;
        if (f + 1 < n && k[f + 1] < k[f]) f++;
        if (k[f] >= ck) break;
        k[i] = k[f]; v[i] = v[f]; i = f;
      }
      k[i] = ck; v[i] = cv;
    }
    return [chave, valor];
  }
}

/**
 * Ajusta a borda da camada g: distância pela superfície até a borda (negativa
 * dentro), alisada "passos" vezes, e a superfície é recortada onde ela vale "borda"
 * (+ engorda, − afina). Muda w.L, w.orig, w.est, w.sel. Devolve true se mudou algo.
 */
function ajustarBorda(trab, w, g, borda, passos) {
  const { L, orig, est, sel } = w;
  const n = sel.length;
  const cor = trab.malha.pinturaCor;
  const NV = totalDeVertices(trab);
  const local = new Int32Array(NV).fill(-1);
  const verts = [];
  for (let i = 0; i < L.length; i++) { const v = L[i]; if (local[v] < 0) { local[v] = verts.length; verts.push(v); } }
  const m = verts.length;
  const dentro = new Uint8Array(m), fora = new Uint8Array(m);
  for (let t = 0; t < n; t++) {
    const lado = sel[t] === g ? dentro : fora;
    for (let q = 0; q < 3; q++) lado[local[L[t * 3 + q]]] = 1;
  }
  // vizinhos (cada lado aparece uma vez em cada sentido numa malha fechada)
  const ini = new Uint32Array(m + 1);
  for (let i = 0; i < L.length; i++) ini[local[L[i]] + 1]++;
  for (let i = 0; i < m; i++) ini[i + 1] += ini[i];
  const lista = new Int32Array(ini[m]);
  const cur = ini.slice(0, m);
  for (let t = 0; t < n; t++) for (let q = 0; q < 3; q++) lista[cur[local[L[t * 3 + q]]]++] = local[L[t * 3 + (q + 1) % 3]];
  const px = (i, e) => coord(trab, verts[i], e);
  const R = Math.abs(borda) + 1.5 + passos * 0.25;
  // distância pela superfície até a borda (Dijkstra pelos lados, até R)
  const dist = new Float64Array(m).fill(Infinity);
  const fila = new Fila();
  for (let i = 0; i < m; i++) if (dentro[i] && fora[i]) { dist[i] = 0; fila.por(0, i); }
  while (!fila.vazia) {
    const [di, i] = fila.tirar();
    if (di > dist[i] || di > R) continue;
    for (let s = ini[i]; s < ini[i + 1]; s++) {
      const j = lista[s];
      const dj = di + Math.hypot(px(i, 0) - px(j, 0), px(i, 1) - px(j, 1), px(i, 2) - px(j, 2));
      if (dj < dist[j]) { dist[j] = dj; fila.por(dj, j); }
    }
  }
  let phi = new Float64Array(m);
  for (let i = 0; i < m; i++) {
    const di = Math.min(dist[i], R);
    phi[i] = dentro[i] && fora[i] ? 0 : dentro[i] ? -di : di;
  }
  for (let p = 0; p < passos; p++) {
    const novo = phi.slice();
    for (let i = 0; i < m; i++) {
      if (Math.abs(phi[i]) >= R) continue;
      let s = 0, c = 0;
      for (let k = ini[i]; k < ini[i + 1]; k++) { s += phi[lista[k]]; c++; }
      if (c) novo[i] = 0.5 * phi[i] + (0.5 * s) / c;
    }
    phi = novo;
  }
  // alisar encolhe as curvas (como derreter): a linha é posta onde a área da camada
  // fica igual à de antes, e a borda conta a partir dali
  let iso = borda;
  if (passos) {
    const areaT = new Float64Array(n);
    let alvo = 0;
    for (let t = 0; t < n; t++) {
      areaT[t] = areaDe(trab, L[t * 3], L[t * 3 + 1], L[t * 3 + 2]);
      if (sel[t] === g) alvo += areaT[t];
    }
    const areaAbaixo = (x) => {
      let soma = 0;
      for (let t = 0; t < n; t++) {
        const f = [phi[local[L[t * 3]]], phi[local[L[t * 3 + 1]]], phi[local[L[t * 3 + 2]]]];
        const dentro = (f[0] < x) + (f[1] < x) + (f[2] < x);
        if (dentro === 3) { soma += areaT[t]; continue; }
        if (dentro === 0) continue;
        // o canto sozinho de um lado e a fração do triângulo que fica com ele
        const sozinho = dentro === 1 ? f.findIndex((v) => v < x) : f.findIndex((v) => v >= x);
        const fl = f[sozinho], f1 = f[(sozinho + 1) % 3], f2 = f[(sozinho + 2) % 3];
        const canto = ((x - fl) / (f1 - fl)) * ((x - fl) / (f2 - fl)) * areaT[t];
        soma += dentro === 1 ? canto : areaT[t] - canto;
      }
      return soma;
    };
    let lo = -R, hi = R;
    for (let k = 0; k < 40; k++) {
      const meio = (lo + hi) / 2;
      if (areaAbaixo(meio) < alvo) lo = meio; else hi = meio;
    }
    iso = (lo + hi) / 2 + borda;
  }
  for (let i = 0; i < m; i++) if (Math.abs(phi[i] - iso) < 1e-5) phi[i] = iso + 1e-5;
  const ehDentro = (v) => phi[local[v]] < iso;

  const L2 = new ArrayCrescente(Uint32Array, L.length + 3 * 1024);
  const orig2 = new ArrayCrescente(Int32Array, n + 1024);
  const est2 = new ArrayCrescente(Uint8Array, n + 1024);
  const sel2 = new ArrayCrescente(Uint8Array, n + 1024);
  const pontos = new Map();
  const ponto = (a, b) => {
    const p = a < b ? a : b, q = a < b ? b : a;
    const chave = p * NV + q;
    const ja = pontos.get(chave);
    if (ja !== undefined) return ja;
    const fp = phi[local[p]], fq = phi[local[q]];
    const s = (iso - fp) / (fq - fp);
    const id = criarVertice(trab,
      coord(trab, p, 0) + (coord(trab, q, 0) - coord(trab, p, 0)) * s,
      coord(trab, p, 1) + (coord(trab, q, 1) - coord(trab, p, 1)) * s,
      coord(trab, p, 2) + (coord(trab, q, 2) - coord(trab, p, 2)) * s, false);
    pontos.set(chave, id);
    return id;
  };
  const corDe = (t) => {
    const o = orig[t];
    if (o < 0) return est[t];
    if (!cor) return 0;
    const s = corSimples(cor, o);
    if (s >= 0) return s;
    if (s === -1) return analisar(cor.codigos, cor.inicio[o], cor.inicio[o + 1]).dominante;
    return 0;
  };
  let mudou = false;
  for (let t = 0; t < n; t++) {
    const a = L[t * 3], b = L[t * 3 + 1], c = L[t * 3 + 2];
    const da = ehDentro(a), db = ehDentro(b), dc = ehDentro(c);
    const s = sel[t];
    const rotDentro = s === 0 || s === g ? g : s; // não toma o lugar de outra camada
    const rotFora = s === g ? 0 : s;
    if (da === db && db === dc) {
      const r = da ? rotDentro : rotFora;
      if (r !== s) mudou = true;
      L2.push3(a, b, c); orig2.push1(orig[t]); est2.push1(est[t]); sel2.push1(r);
      continue;
    }
    mudou = true;
    // o vértice sozinho de um lado vem primeiro (a ordem do triângulo continua a mesma)
    let A, B, C, lado;
    if (da !== db && da !== dc) { A = a; B = b; C = c; lado = da; } else if (db !== da && db !== dc) { A = b; B = c; C = a; lado = db; } else { A = c; B = a; C = b; lado = dc; }
    const Pab = ponto(A, B), Pca = ponto(C, A);
    const e = corDe(t);
    const rs = lado ? rotDentro : rotFora, ro = lado ? rotFora : rotDentro;
    L2.push3(A, Pab, Pca); orig2.push1(-1); est2.push1(e); sel2.push1(rs);
    L2.push3(Pab, B, C); orig2.push1(-1); est2.push1(e); sel2.push1(ro);
    L2.push3(Pab, C, Pca); orig2.push1(-1); est2.push1(e); sel2.push1(ro);
  }
  if (!mudou) return false;
  w.L = L2.final(); w.orig = orig2.final(); w.est = est2.final(); w.sel = sel2.final();
  return true;
}

// ---------------------------------------------------------------------------
// malha nova

/** Monta a malha nova: cada parte vira o corpo (com o rebaixo) seguido das camadas. */
function montarMalha(trab, resultados) {
  const malha = trab.malha;
  const partes = todasAsPartes(malha);
  const idx = malha.indices;
  const cor = malha.pinturaCor;
  const outros = malha.pinturaOutros;

  const T = new ArrayCrescente(Uint32Array, idx.length + 3 * 4096);
  const codIni = [0];
  const codigos = new ArrayCrescente(Uint8Array, cor ? cor.codigos.length + 4096 : 16);
  const outIni = [0];
  const outAtr = new ArrayCrescente(Uint8Array, outros ? outros.atributos.length + 16 : 16);
  let temCodigo = !!cor;
  const empurrarCodigo = (c) => {
    for (let i = 0; i < c.length; i++) codigos.push1(c[i]);
    if (c.length) temCodigo = true;
    codIni.push(codigos.tamanho);
  };
  const lev = malha.corSuave ? new LevarCores(malha) : null; // cor suave acompanha os pedaços
  const levar = (o, a, b, c) => {
    if (!lev) return;
    if (o < 0) { lev.semOrigem(); return; }
    lev.de(o, coord(trab, a, 0), coord(trab, a, 1), coord(trab, a, 2), coord(trab, b, 0), coord(trab, b, 1), coord(trab, b, 2), coord(trab, c, 0), coord(trab, c, 1), coord(trab, c, 2));
  };
  const copiarOriginal = (t) => {
    if (lev) lev.copiar(t);
    T.push3(idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]);
    empurrarCodigo(cor ? cor.codigos.subarray(cor.inicio[t], cor.inicio[t + 1]) : []);
    if (outros) for (let i = outros.inicio[t]; i < outros.inicio[t + 1]; i++) outAtr.push1(outros.atributos[i]);
    outIni.push(outAtr.tamanho);
  };
  // pintado = true: a superfície continua com a pintura (o corpo); false: a camada sai lisa na cor dela
  const emitir = (r, lista, pintado) => {
    const { w } = r;
    for (let i = 0; i < lista.de.length; i++) {
      T.push3(lista.tris[i * 3], lista.tris[i * 3 + 1], lista.tris[i * 3 + 2]);
      const t = lista.de[i];
      levar(t >= 0 ? w.orig[t] : -1, lista.tris[i * 3], lista.tris[i * 3 + 1], lista.tris[i * 3 + 2]);
      empurrarCodigo(pintado && t >= 0 ? codigoNaPeca(trab, w, t, r.fil) : []);
      const o = t >= 0 ? w.orig[t] : -1;
      if (outros && o >= 0) for (let q = outros.inicio[o]; q < outros.inicio[o + 1]; q++) outAtr.push1(outros.atributos[q]);
      outIni.push(outAtr.tamanho);
    }
  };

  const parteIndice = new Map(partes.map((x, i) => [x.parte, i]));
  const objetosNovos = [];
  const info = [];
  for (const o of malha.objetos) {
    const novo = { ...o, partes: [], primeiroTriangulo: T.tamanho / 3 };
    for (const p of o.partes) {
      const k = parteIndice.get(p);
      const r = resultados.get(k);
      const np = { ...p, primeiroTriangulo: T.tamanho / 3 };
      if (r) {
        emitir(r, r.corpo, true);
        np.primeiroVertice = 0;
        np.numVertices = 0;
      } else {
        for (let t = p.primeiroTriangulo; t < p.primeiroTriangulo + p.numTriangulos; t++) copiarOriginal(t);
      }
      np.numTriangulos = T.tamanho / 3 - np.primeiroTriangulo;
      novo.partes.push(np);
      if (!r) continue;
      for (const c of r.camadas) {
        const primeiro = T.tamanho / 3;
        emitir(r, c, false);
        const nomeCamada = `${p.nome || o.nome} · cor ${c.filamento}`;
        novo.partes.push({
          nome: nomeCamada,
          subtipo: 'normal_part',
          primeiroTriangulo: primeiro,
          numTriangulos: T.tamanho / 3 - primeiro,
          primeiroVertice: 0,
          numVertices: 0,
          matriz: p.matriz,
          extrusora: c.filamento,
          config: [],
        });
        info.push({ nome: nomeCamada, filamento: c.filamento, area: c.area, volume: c.volume, profundidadeMinima: c.profundidadeMinima });
      }
    }
    novo.numTriangulos = T.tamanho / 3 - novo.primeiroTriangulo;
    objetosNovos.push(novo);
  }

  // posições finais: só os vértices usados, na mesma ordem (as faixas das outras partes continuam juntas)
  const indicesTrab = T.final();
  const nTrab = totalDeVertices(trab);
  const novoId = new Int32Array(nTrab).fill(-1);
  for (let i = 0; i < indicesTrab.length; i++) novoId[indicesTrab[i]] = 0;
  let nv = 0;
  for (let v = 0; v < nTrab; v++) if (novoId[v] === 0) novoId[v] = nv++;
  const Tipo = malha.posicoes.constructor === Float32Array ? Float32Array : Float64Array;
  const posicoes = new Tipo(nv * 3);
  for (let v = 0; v < nTrab; v++) {
    const dd = novoId[v];
    if (dd < 0) continue;
    posicoes[dd * 3] = coord(trab, v, 0); posicoes[dd * 3 + 1] = coord(trab, v, 1); posicoes[dd * 3 + 2] = coord(trab, v, 2);
  }
  for (let i = 0; i < indicesTrab.length; i++) indicesTrab[i] = novoId[indicesTrab[i]];
  for (const o of objetosNovos) {
    for (const p of o.partes) {
      if (!(p.numVertices > 0)) continue;
      let primeiro = -1, conta = 0;
      for (let v = p.primeiroVertice; v < p.primeiroVertice + p.numVertices; v++) {
        if (novoId[v] >= 0) { if (primeiro < 0) primeiro = novoId[v]; conta++; }
      }
      p.primeiroVertice = primeiro < 0 ? 0 : primeiro;
      p.numVertices = conta;
    }
  }

  if (lev) malha.corSuave = lev.final(indicesTrab, nv);
  malha.posicoes = posicoes;
  malha.indices = indicesTrab;
  malha.objetos = objetosNovos;
  if (temCodigo) malha.pinturaCor = { codigos: codigos.final(), inicio: Uint32Array.from(codIni), resumo: null };
  else malha.pinturaCor = null;
  if (outros) malha.pinturaOutros = { atributos: outAtr.final(), inicio: Uint32Array.from(outIni) };
  if (malha.arquivo3mf) malha.arquivo3mf.ordemPreservada = false;
  return info;
}
