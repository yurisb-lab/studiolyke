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
//      Bambu (paint_color);
//   7. detalhe fino (v0.1.38): o triângulo na borda entre duas cores é dividido (árvore
//      da pintura do Bambu, pedaços de até PASSO_FINO mm) e cada pedaço pega a cor que o
//      modelo tem ali (a cor dos cantos misturada): a borda segue o desenho da textura
//      (listras lisas, letras do escudo) em vez de virar uma escadinha de triângulos.
//      Só entram cores do próprio triângulo ou de um vizinho (pontinho solto não aparece).
//   0. imagem (3.3a): com o arquivo original à mão, a cor é lida na imagem dele, e não nos
//      cantos dos triângulos (ops/cores-da-imagem.js): o desenho pequeno não encolhe no
//      modelo simplificado. A malha da peça não muda.
// A cor do modelo continua guardada (dá para desfazer e comparar).
//
// Receita: { cores (0 = automático, 1…6, para todas as peças), porPeca: { índice: 0…6 },
//            maximo (1…16), aberturas (pintar a parte de dentro com a cor da borda),
//            fora: [números das aberturas que não são abertura], manchas (mm²),
//            fino (detalhe fino na borda das cores; padrão: sim),
//            imagem (ler a cor na imagem original; sem o campo, receita antiga: não),
//            juntas: [['#RRGGBB', …], …] (3.3b: cores que o Yuri mandou virar uma só, pelo tom
//            que apareceu na prévia; fica o tom da que cobre mais área) }

import { ArrayCrescente } from '../../base/malha.js';
import { LINEAR, paraSrgb, hexDe, labDe } from '../../base/cor-suave.js';
import { atualizarResumo } from '../../base/pintura.js';
import { folha, pintarPorRegiao, pintarDesenho, ESTADO_MAXIMO } from '../../base/io/pintura-bambu.js';
import { parteEspelhada } from '../../base/pintura.js';
import { todasAsPartes } from '../../base/projeto.js';
import { vizinhanca, partePorTriangulo, sinalDasPartes } from '../nucleo/selecao.js';
import { acharAberturas } from '../nucleo/aberturas.js';
import { corDaImagem } from './cores-da-imagem.js';
import { FICHAS } from '../fichas.js';
import {
  CORES_POR_PECA_MAX, MAXIMO_FILAMENTOS_PADRAO, MAXIMO_FILAMENTOS, MANCHAS_PADRAO, MANCHAS_MAX,
} from '../padroes.js';

export const DE_JUNTAR = 12; // ΔE: abaixo disso, duas cores viram uma
const DE_SEPARAR = 14; // ΔE: no automático, uma cor nova tem que ser pelo menos isso diferente
const FRACAO_MIN = 0.015; // no automático, uma cor nova cobre pelo menos 1,5 % da peça
const LONGE = 20; // ΔE: "mal representado" no automático
const BITS = 5; // tons agrupados em caixas de 32 níveis por canal
// cor pequena mas bem diferente (a borda verde de um escudo): ganha filamento mesmo
// abaixo de FRACAO_MIN, se for diferente de todas e formar um desenho (não pintinhas)
const DE_DESTACADA = 30; // ΔE até a cor mais parecida
const FRACAO_DESTACADA = 0.002; // da área da peça
const COERENCIA_MIN = 0.5; // vizinhos da mesma cor (pintinhas soltas ficam perto de 0)
const DE_MISTURA = 15; // ΔE até a linha entre duas cores: perto disso pode ser a mistura das duas
const MIOLO_MIN = 0.3; // mistura (borda) quase não tem triângulo com os 3 vizinhos da mesma cor
export const PASSO_FINO = 0.2; // mm: tamanho do menor pedaço na borda entre cores
const PROFUNDIDADE_FINA = 4; // divisões no máximo (um triângulo vira até 256 pedaços)
const CAIXAS = 1 << (BITS * 3);

export const coresFilamentos = {
  ...FICHAS['cores-filamentos'],

  aplicar(malha, p, { imagens = null } = {}) {
    const info = coresParaFilamentos(malha, p, { imagens });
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
    fino: p.fino !== false,
    imagem: p.imagem === true,
    juntas: juntasValidas(p.juntas),
  };
}

/** Grupos de cores para juntar: só tons '#RRGGBB' (maiúsculas), sem repetir, 2 ou mais por grupo. */
function juntasValidas(juntas) {
  if (!Array.isArray(juntas)) return [];
  return juntas.slice(0, MAXIMO_FILAMENTOS).map((g) => (Array.isArray(g)
    ? [...new Set(g.filter((h) => typeof h === 'string' && /^#[0-9a-f]{6}$/i.test(h)).map((h) => h.toUpperCase()))] : []))
    .filter((g) => g.length >= 2);
}

/**
 * Faz a conversão na malha (muda pintura, filamentos das partes e lista de filamentos).
 * Devolve { cores: [{ filamento, cor, area, fracao, juntou: [tons que viraram este] }], pecas: [{ nome, cores, filamento }],
 *           aberturas: [{ numero, objeto, nome, area, fora }], manchas, frase, avisos }.
 */
export function coresParaFilamentos(modelo, pEntrada = {}, { aoProgresso = null, imagens = null } = {}) {
  const p = paramsDasCores(pEntrada);
  if (!modelo.corSuave) throw new ErroCores('Este modelo não tem cor própria (textura ou cor por ponto): não há cores para transformar em filamentos.');
  const avisos = [];
  // 0) a cor lida na imagem original (3.3a): a conta toda é feita numa malha mais fina, com os
  // triângulos do modelo divididos onde a imagem muda; no fim cada triângulo ganha a árvore
  let malha = modelo, inicioFina = null, paiDe = null;
  if (p.imagem) {
    const r = corDaImagem(modelo, imagens, { aoProgresso: aoProgresso && ((f) => aoProgresso(f * 0.5)) });
    avisos.push(...r.avisos);
    if (r.fina) {
      malha = r.fina;
      inicioFina = r.inicio;
      paiDe = new Uint32Array(malha.indices.length / 3);
      for (let t = 0; t + 1 < inicioFina.length; t++) paiDe.fill(t, inicioFina[t], inicioFina[t + 1]);
      if (aoProgresso) { const antes = aoProgresso; aoProgresso = (f) => antes(0.5 + f * 0.5); }
    }
  }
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
  // (sempre na malha do modelo: os números das aberturas são os mesmos do "tampar")
  const ab = !p.aberturas ? { regiao: null, lista: [] }
    : paiDe ? { ...acharAberturas(modelo, { viz: vizinhanca(modelo), parteDe: partePorTriangulo(modelo), sinal: sinalDasPartes(modelo) }) } : acharAberturas(malha, { viz, parteDe, sinal });
  if (paiDe && ab.regiao) {
    const regiao = new ab.regiao.constructor(nT);
    for (let t = 0; t < nT; t++) regiao[t] = ab.regiao[paiDe[t]];
    ab.regiao = regiao;
  }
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
  const posCaixa = new Int32Array(CAIXAS);
  const grupoDaCaixa = []; // por peça: { base (primeiro grupo dela em grupos), centros }
  const peso = new Float64Array(CAIXAS);
  malha.objetos.forEach((o, io) => {
    peso.fill(0);
    let total = 0;
    for (const pt of o.partes) {
      if (pt.subtipo && pt.subtipo !== 'normal_part') continue;
      for (let t = pt.primeiroTriangulo; t < pt.primeiroTriangulo + pt.numTriangulos; t++) {
        if (naAbertura(t)) continue;
        // os tons dos cantos (a textura de verdade): a média do triângulo na borda entre
        // duas cores seria uma mistura delas e viraria uma cor a mais
        const a3 = area[t] / 3;
        for (let q = 0; q < 3; q++) peso[caixaDoCanto(cor, t, q)] += a3;
        total += area[t];
      }
    }
    if (!(total > 0)) { grupoDaCaixa[io] = null; return; }
    const usadas = [];
    for (let k = 0; k < CAIXAS; k++) if (peso[k] > 0) usadas.push(k);
    const k = io in p.porPeca ? p.porPeca[io] : p.cores;
    // desenho ou pintinhas? liga: fração das bordas dos triângulos da cor "alvo" que dão
    // em outro triângulo da mesma cor; miolo: fração dos triângulos com os 3 vizinhos da
    // mesma cor (de[i] = grupo da caixa usadas[i])
    const coerencia = (de, alvo) => {
      posCaixa.fill(-1);
      usadas.forEach((c, i) => { posCaixa[c] = i; });
      // grupo do triângulo: o da maioria dos cantos (o do canto 0, se os três diferem)
      const grupoT = (t) => {
        const a = de[posCaixa[caixaDoCanto(cor, t, 0)]], b = de[posCaixa[caixaDoCanto(cor, t, 1)]], c = de[posCaixa[caixaDoCanto(cor, t, 2)]];
        return b === c ? b : a;
      };
      let bordas = 0, iguais = 0, tris = 0, miolo = 0;
      for (const pt of o.partes) {
        if (pt.subtipo && pt.subtipo !== 'normal_part') continue;
        for (let t = pt.primeiroTriangulo; t < pt.primeiroTriangulo + pt.numTriangulos; t++) {
          if (naAbertura(t) || grupoT(t) !== alvo) continue;
          tris++;
          let mesmos = 0;
          for (let q = 0; q < 3; q++) {
            const u = viz[t * 3 + q];
            if (u < 0 || objDe[u] !== io || naAbertura(u)) continue;
            bordas++;
            if (grupoT(u) === alvo) { iguais++; mesmos++; }
          }
          if (mesmos === 3) miolo++;
        }
      }
      return { liga: bordas ? iguais / bordas : 0, miolo: tris ? miolo / tris : 0 };
    };
    const centros = agrupar(usadas, peso, labCaixa, total, k, coerencia);
    const base = grupos.length;
    for (const c of centros) grupos.push({ objeto: io, lab: c.lab, peso: c.peso });
    grupoDaCaixa[io] = { base, centros };
  });
  if (!grupos.length) throw new ErroCores('Nenhuma peça com cor para transformar.');
  if (aoProgresso) aoProgresso(0.45);

  // 4) juntar cores parecidas (entre peças) e respeitar o máximo
  const final = juntarPedidas(juntar(grupos, p.maximo), p.juntas);
  // filamento de cada cor final: a que cobre mais área é o 1
  const ordem = final.cores.map((c, i) => i).sort((a, b) => final.cores[b].peso - final.cores[a].peso || a - b);
  const filamentoDaCor = new Int32Array(final.cores.length);
  ordem.forEach((c, i) => { filamentoDaCor[c] = i + 1; });
  const K = final.cores.length;
  // filamento de qualquer tom (também os dos cantos, que podem não estar nas caixas usadas)
  const cacheRotulo = new Map(); // peça -> Int8Array(CAIXAS), -1 = ainda não calculado
  const rotuloDaCaixa = (io, c) => {
    let m = cacheRotulo.get(io);
    if (!m) { m = new Int8Array(CAIXAS).fill(-1); cacheRotulo.set(io, m); }
    if (m[c] < 0) {
      const g = grupoDaCaixa[io];
      m[c] = filamentoDaCor[final.deGrupo[g.base + maisPerto(labCaixa, c, g.centros)]];
    }
    return m[c];
  };

  // rótulo (filamento) de cada triângulo; 0 = fora (modificador), -1 = abertura por enquanto
  const rot = new Int8Array(nT);
  for (let t = 0; t < nT; t++) {
    const io = objDe[t];
    if (io < 0) continue;
    if (naAbertura(t)) { rot[t] = -1; continue; }
    rot[t] = rotuloDaCaixa(io, caixa[t]);
  }
  if (aoProgresso) aoProgresso(0.6);

  const rot0 = rot.slice(); // antes da limpeza (triângulo limpo não ganha detalhe fino)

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
  const antigos = modelo.filamentos || [];
  const novos = [];
  for (let f = 1; f <= K; f++) {
    const c = final.cores[ordem[f - 1]];
    novos.push({ cor: hexDeLab(c.lab), tipo: 'PLA', perfil: '', marca: '', novo: true, definido: true });
  }
  for (let f = K; f < antigos.length; f++) novos.push(antigos[f]);
  modelo.filamentos = novos;
  const pecas = [];
  modelo.objetos.forEach((o, io) => {
    const normais = o.partes.filter((pt) => !pt.subtipo || pt.subtipo === 'normal_part');
    if (!normais.length || !grupoDaCaixa[io]) return;
    const F = principal[io];
    for (const pt of normais) pt.extrusora = F;
    o.extrusora = F;
    let n = 0;
    for (let f = 1; f <= K; f++) if (areaPorPeca[io][f] > 0) n++;
    pecas.push({ nome: o.nome || `Peça ${io + 1}`, cores: n, filamento: F });
  });
  const antiga = modelo.pinturaCor, nM = modelo.indices.length / 3;
  const codigos = new ArrayCrescente(Uint8Array, nM + 16);
  const inicio = new Uint32Array(nM + 1);
  let perdeuPintura = false;
  const dados = { rot, rot0, objDe, viz, principal, rotuloDaCaixa };
  const arvoreDe = paiDe ? desenhoFino(modelo, malha, inicioFina, area, dados, p.fino) : p.fino ? detalheFino(malha, dados) : null;
  let finos = 0;
  for (let t = 0; t < nM; t++) {
    inicio[t] = codigos.tamanho;
    const f = paiDe ? inicioFina[t] : t; // (um pedaço dele, quando a malha da conta é a fina)
    const io = objDe[f];
    if (io < 0) {
      // modificadores e afins: a pintura que tinham fica
      if (antiga) for (let i = antiga.inicio[t]; i < antiga.inicio[t + 1]; i++) codigos.push1(antiga.codigos[i]);
      continue;
    }
    if (antiga && antiga.inicio[t + 1] > antiga.inicio[t]) perdeuPintura = true;
    const arvore = arvoreDe ? arvoreDe(t) : null;
    if (arvore) {
      for (const x of arvore) codigos.push1(x);
      if (arvore.length && (arvore[0] & 3) !== 0) finos++;
    } else if (rot[f] !== principal[io]) for (const x of folha(rot[f])) codigos.push1(x);
  }
  inicio[nM] = codigos.tamanho;
  modelo.pinturaCor = codigos.tamanho ? { codigos: codigos.final(), inicio, resumo: null } : null;
  if (modelo.pinturaCor) atualizarResumo(modelo);
  if (modelo.arquivo3mf) modelo.arquivo3mf.ordemPreservada = false;
  if (aoProgresso) aoProgresso(1);

  // resumo
  let areaTotal = 0;
  const areaCor = new Float64Array(K + 1);
  for (let t = 0; t < nT; t++) if (objDe[t] >= 0) { areaCor[rot[t]] += area[t]; areaTotal += area[t]; }
  const cores = novos.slice(0, K).map((f, i) => ({ filamento: i + 1, cor: f.cor, area: areaCor[i + 1], fracao: areaTotal > 0 ? areaCor[i + 1] / areaTotal : 0, juntou: final.cores[ordem[i]].juntou || [] }));
  if (perdeuPintura) avisos.push('A pintura que o modelo já tinha foi trocada pelas cores novas.');
  if (K > 4) avisos.push(`São ${K} filamentos e o AMS tem 4 slots: o Bambu Studio vai pedir para trocar o carretel no meio da impressão (ou diminua o máximo de cores).`);
  if (final.forcadas) avisos.push(`Para caber em ${p.maximo} cores, ${final.forcadas} cor(es) parecida(s) foram juntadas.`);
  const usadas = listaAberturas.filter((a) => !a.fora).length;
  const frase = `${K} ${K === 1 ? 'filamento' : 'filamentos'} para ${pecas.length} ${pecas.length === 1 ? 'peça' : 'peças'}`
    + (usadas ? `; ${usadas} ${usadas === 1 ? 'abertura pintada' : 'aberturas pintadas'} com a cor da borda` : '')
    + (manchas ? `; ${manchas.toLocaleString('pt-BR')} ${manchas === 1 ? 'manchinha limpa' : 'manchinhas limpas'}` : '')
    + (paiDe ? '; cores lidas na imagem original' : '')
    + (finos ? `; borda das cores em detalhe fino (${finos.toLocaleString('pt-BR')} triângulos)` : '') + '.';
  return { cores, pecas, aberturas: listaAberturas, manchas, finos, imagem: !!paiDe, frase, avisos };
}

// ---------------------------------------------------------------------------
// agrupar cores

/**
 * k-médias (pesado) nas caixas de cor de uma peça. k = 0: automático (1 a
 * CORES_POR_PECA_MAX). Começa pela cor que mais aparece e acrescenta a mais longe
 * (pesada pela área), sempre na mesma ordem: o mesmo modelo dá o mesmo resultado.
 * Devolve [{ lab, peso }].
 */
function agrupar(caixas, peso, lab, total, k, coerencia = null) {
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
  const ignorar = new Uint8Array(n); // tons que se viu serem a mistura de duas cores
  for (let kk = 2, voltas = 0; kk <= kMax && voltas < 16; voltas++) {
    let bemRepresentado = false;
    if (auto) {
      // bem representado? (quase tudo perto de algum centro)
      let longe = 0;
      for (let i = 0; i < n; i++) if (!ignorar[i] && dist2(L, i, atual.centros[atual.de[i]]) > LONGE * LONGE) longe += w[i];
      bemRepresentado = longe / total < 0.02;
      if (bemRepresentado && !coerencia) break;
    }
    // a próxima: a mais longe (no automático bem representado, a mais longe de verdade,
    // para achar uma cor pequena e bem diferente); senão pesada pela área
    let melhor = -1, mv = -1;
    for (let i = 0; i < n; i++) {
      if (ignorar[i]) continue;
      const d = dist2(L, i, atual.centros[atual.de[i]]);
      const v = bemRepresentado ? (d > DE_DESTACADA * DE_DESTACADA ? d : 0) : w[i] * d;
      if (v > mv) { mv = v; melhor = i; }
    }
    if (melhor < 0 || mv <= 0) break;
    const tentativa = lloyd(L, w, n, [...atual.centros, [L[melhor * 3], L[melhor * 3 + 1], L[melhor * 3 + 2]]]);
    if (auto) {
      const nova = tentativa.centros.length - 1;
      if (coerencia && mistura(tentativa, coerencia)) {
        // a borda entre duas cores (fica com uma delas; o detalhe fino desenha a borda)
        for (let i = 0; i < n; i++) if (tentativa.de[i] === nova) ignorar[i] = 1;
        continue;
      }
      let menorPeso = Infinity, menorDE = Infinity;
      for (const p of tentativa.pesos) menorPeso = Math.min(menorPeso, p);
      const cs = tentativa.centros;
      for (let a = 0; a < cs.length; a++) for (let b = a + 1; b < cs.length; b++) menorDE = Math.min(menorDE, Math.sqrt(d2(cs[a], cs[b])));
      const normal = !bemRepresentado && menorPeso / total >= FRACAO_MIN && menorDE >= DE_SEPARAR;
      if (!normal && !(coerencia && destacada(tentativa, total, coerencia))) break;
    }
    atual = tentativa;
    kk++;
  }
  return atual.centros.map((c, i) => ({ lab: c, peso: atual.pesos[i] })).filter((c) => c.peso > 0);
}

/**
 * A cor nova (a última da tentativa) é pequena mas vale um filamento? Precisa cobrir
 * pelo menos FRACAO_DESTACADA da peça, ser bem diferente de todas (ΔE ≥ DE_DESTACADA),
 * não ter partido uma cor em duas parecidas, não ser a mistura de duas (a borda entre
 * elas) e formar um desenho (não pintinhas soltas).
 */
function destacada(tentativa, total, coerencia) {
  const cs = tentativa.centros, nova = cs.length - 1;
  if (tentativa.pesos[nova] / total < FRACAO_DESTACADA) return false;
  for (let a = 0; a < cs.length; a++) {
    if (tentativa.pesos[a] <= 0) return false;
    for (let b = a + 1; b < cs.length; b++) {
      const d = Math.sqrt(d2(cs[a], cs[b]));
      if (d < (a === nova || b === nova ? DE_DESTACADA : DE_SEPARAR)) return false;
    }
  }
  return coerencia(tentativa.de, nova).liga >= COERENCIA_MIN;
}

/**
 * A cor nova é só a mistura de duas outras (a borda entre o azul e o branco dá um
 * azul-claro)? Fica perto da linha entre as duas (ΔE < DE_MISTURA) e é uma faixa fina,
 * sem miolo (quase nenhum triângulo com os 3 vizinhos dessa cor). Um rosado de verdade,
 * entre o vermelho e o branco, cobre uma área com miolo e fica.
 */
function mistura(tentativa, coerencia) {
  const cs = tentativa.centros, nova = cs.length - 1, N = cs[nova];
  let entre = false;
  for (let a = 0; a < nova && !entre; a++) {
    for (let b = a + 1; b < nova && !entre; b++) {
      const A = cs[a], B = cs[b];
      const ab = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
      const l2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
      const k = l2 > 0 ? Math.max(0, Math.min(1, ((N[0] - A[0]) * ab[0] + (N[1] - A[1]) * ab[1] + (N[2] - A[2]) * ab[2]) / l2)) : 0;
      if (Math.sqrt(d2(N, [A[0] + k * ab[0], A[1] + k * ab[1], A[2] + k * ab[2]])) < DE_MISTURA) entre = true;
    }
  }
  return entre && coerencia(tentativa.de, nova).miolo < MIOLO_MIN;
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

/**
 * Junta as cores que o Yuri marcou na prévia (3.3b). Cada tom pedido vale para a cor final
 * mais parecida (ΔE < DE_JUNTAR): se a conta mudou e o tom não existe mais, o pedido dele é
 * ignorado. Fica o tom da cor com mais área; "juntou" guarda os tons de antes (para separar).
 */
function juntarPedidas(final, juntas) {
  if (!juntas.length) return final;
  const n = final.cores.length, tmp = [0, 0, 0];
  const pai = final.cores.map((_, i) => i);
  const raiz = (i) => { while (pai[i] !== i) i = pai[i]; return i; };
  for (const grupo of juntas) {
    let antes = -1;
    for (const h of grupo) {
      labDe(parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), tmp);
      let m = -1, md = DE_JUNTAR * DE_JUNTAR;
      for (let c = 0; c < n; c++) { const d = d2(tmp, final.cores[c].lab); if (d < md) { md = d; m = c; } }
      if (m < 0) continue;
      if (antes >= 0) pai[raiz(m)] = raiz(antes);
      antes = m;
    }
  }
  const cores = [], nova = new Map();
  for (let c = 0; c < n; c++) {
    const r = raiz(c);
    if (!nova.has(r)) { nova.set(r, cores.length); cores.push({ lab: null, peso: 0, maior: -1, membros: [], juntou: [] }); }
    const x = cores[nova.get(r)], y = final.cores[c];
    if (y.peso > x.maior) { x.maior = y.peso; x.lab = y.lab; }
    x.peso += y.peso;
    x.membros.push(...y.membros);
    x.juntou.push(hexDeLab(y.lab));
  }
  for (const x of cores) if (x.juntou.length < 2) x.juntou = [];
  return { ...final, cores, deGrupo: Int32Array.from(final.deGrupo, (c) => nova.get(raiz(c))) };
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
// detalhe fino na borda entre cores

/**
 * A cor (filamento; 0 = o da peça) dentro de um triângulo, seguindo a cor do modelo nele.
 * preparar(t) devolve se o triângulo pode ter mais de uma cor: só o que não foi limpo
 * (manchinha) nem é abertura e que tem vizinho de outra cor; dentro dele só valem a cor dele e
 * as dos vizinhos. corDe(u, v, w) = a cor no ponto de pesos (u, v, w) dos cantos 0, 1, 2.
 */
function corDentro(malha, { rot, rot0, objDe, viz, principal, rotuloDaCaixa }) {
  const cor = malha.corSuave;
  const lin = new Float32Array(9);
  const permitidas = [0, 0, 0, 0];
  let nPerm = 0, F = 0, io = -1, base = 0;
  const corDe = (u, v, w) => {
    const r = paraSrgb(u * lin[0] + v * lin[3] + w * lin[6]);
    const g = paraSrgb(u * lin[1] + v * lin[4] + w * lin[7]);
    const b = paraSrgb(u * lin[2] + v * lin[5] + w * lin[8]);
    let f = rotuloDaCaixa(io, ((r >> (8 - BITS)) << (BITS * 2)) | ((g >> (8 - BITS)) << BITS) | (b >> (8 - BITS)));
    let ok = false;
    for (let i = 0; i < nPerm; i++) if (permitidas[i] === f) { ok = true; break; }
    if (!ok) f = F;
    return f === base ? 0 : f;
  };
  const preparar = (t) => {
    io = objDe[t];
    F = rot[t];
    if (io < 0 || F <= 0 || rot0[t] !== F) return false;
    nPerm = 0;
    permitidas[nPerm++] = F;
    for (let q = 0; q < 3; q++) {
      const u = viz[t * 3 + q];
      if (u < 0 || objDe[u] !== io || rot[u] <= 0) continue;
      let tem = false;
      for (let i = 0; i < nPerm; i++) if (permitidas[i] === rot[u]) tem = true;
      if (!tem) permitidas[nPerm++] = rot[u];
    }
    if (nPerm < 2) return false;
    base = principal[io];
    for (let k = 0; k < 9; k++) lin[k] = LINEAR[cor[t * 9 + k]];
    return true;
  };
  return { preparar, corDe };
}

/** A parte de cada triângulo está espelhada? (Ela guarda os cantos na ordem invertida.) */
function espelhadas(malha) {
  const e = todasAsPartes(malha).map(({ objeto, parte }) => parteEspelhada(objeto, parte));
  const parteDe = partePorTriangulo(malha);
  return (t) => e[parteDe[t]];
}

/**
 * Prepara o detalhe fino. Devolve fino(t): os nibbles da árvore do triângulo t (a borda
 * entre cores seguindo a cor do modelo dentro dele) ou null (fica de uma cor só).
 */
function detalheFino(malha, dados) {
  const P = malha.posicoes, I = malha.indices;
  const espelhada = espelhadas(malha);
  const { preparar, corDe } = corDentro(malha, dados);
  const A = [1, 0, 0], B = [0, 1, 0], C = [0, 0, 1];
  return (t) => {
    if (!preparar(t)) return null;
    // quantas divisões: até o pedaço ter PASSO_FINO mm
    let maior = 0;
    for (let k = 0; k < 3; k++) {
      const a = I[t * 3 + k] * 3, b = I[t * 3 + ((k + 1) % 3)] * 3;
      maior = Math.max(maior, Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]));
    }
    if (!(maior > PASSO_FINO)) return null;
    const prof = Math.min(PROFUNDIDADE_FINA, Math.ceil(Math.log2(maior / PASSO_FINO)));
    // a parte espelhada guarda os cantos na ordem invertida: a árvore vai na ordem do arquivo
    const nib = espelhada(t) ? pintarPorRegiao(A, C, B, corDe, prof) : pintarPorRegiao(A, B, C, corDe, prof);
    // só vale a árvore se ela dividiu (uma cor só: fica como o triângulo inteiro)
    return nib.length && (nib[0] & 3) !== 0 ? nib : null;
  };
}

/**
 * O desenho da imagem (3.3a) em cada triângulo do modelo: junta os pedaços da malha fina na
 * árvore da pintura. fino = false: o triângulo fica inteiro com a cor que mais cobre ele.
 * Devolve arvore(t): os nibbles (vazio = a cor da peça).
 */
function desenhoFino(modelo, fina, inicio, area, dados, fino) {
  const { rot, objDe, principal } = dados;
  const P = fina.posicoes, I = fina.indices, M = modelo.indices;
  const espelhada = espelhadas(modelo);
  const { preparar, corDe } = corDentro(fina, dados);
  const nib = (f) => (f === 0 ? [] : folha(f));
  const X = [0, 0, 0], Y = [0, 0, 0], O = [0, 0, 0];
  let xy = new Float64Array(0), misto = new Uint8Array(0), f0 = 0;
  // o triângulo do modelo no plano dele, em mm: canto 0 na origem, lado 0-1 no eixo x
  const plano = (v) => {
    const x = P[v * 3] - O[0], y = P[v * 3 + 1] - O[1], z = P[v * 3 + 2] - O[2];
    return [x * X[0] + y * X[1] + z * X[2], x * Y[0] + y * Y[1] + z * Y[2], 0];
  };
  const pesos = (q, p) => {
    const ax = xy[q], ay = xy[q + 1], bx = xy[q + 2] - ax, by = xy[q + 3] - ay, cx = xy[q + 4] - ax, cy = xy[q + 5] - ay;
    const d = bx * cy - by * cx, x = p[0] - ax, y = p[1] - ay;
    const v = d ? (x * cy - y * cx) / d : 0, w = d ? (bx * y - by * x) / d : 0;
    return [1 - v - w, v, w];
  };
  const corDoPedaco = (i) => { const f = rot[f0 + i]; return f === principal[objDe[f0 + i]] ? 0 : f; };
  const desenho = {
    testar(a, b, c, lista) {
      const tri = [a[0], a[1], b[0], b[1], c[0], c[1]];
      const tocam = lista.filter((i) => encostam(tri, xy, i * 6));
      if (!tocam.length) return { cor: this.corEm([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3], lista) };
      const cor = corDoPedaco(tocam[0]);
      return tocam.every((i) => !misto[i] && corDoPedaco(i) === cor) ? { cor } : tocam;
    },
    corEm(p, lista) {
      let m = lista[0], nota = -Infinity, w = null;
      for (const i of lista) {
        const q = pesos(i * 6, p), n = Math.min(q[0], q[1], q[2]);
        if (n > nota) { nota = n; m = i; w = q; }
      }
      if (!misto[m] || !preparar(f0 + m)) return corDoPedaco(m);
      const s = w.map((x) => Math.max(0, x)), soma = s[0] + s[1] + s[2];
      return corDe(s[0] / soma, s[1] / soma, s[2] / soma);
    },
  };
  return (t) => {
    f0 = inicio[t];
    const n = inicio[t + 1] - f0;
    if (misto.length < n) { misto = new Uint8Array(n * 2); xy = new Float64Array(n * 12); }
    let igual = true;
    for (let i = 0; i < n; i++) {
      misto[i] = fino && preparar(f0 + i) ? 1 : 0;
      if (misto[i] || corDoPedaco(i) !== corDoPedaco(0)) igual = false;
    }
    if (igual) return nib(corDoPedaco(0));
    if (!fino) {
      const soma = new Float64Array(ESTADO_MAXIMO + 1);
      for (let i = 0; i < n; i++) soma[corDoPedaco(i)] += area[f0 + i];
      let m = 0;
      for (let f = 1; f < soma.length; f++) if (soma[f] > soma[m]) m = f;
      return nib(m);
    }
    const a = M[t * 3], b = M[t * 3 + 1], c = M[t * 3 + 2];
    for (let e = 0; e < 3; e++) { O[e] = P[a * 3 + e]; X[e] = P[b * 3 + e] - O[e]; Y[e] = P[c * 3 + e] - O[e]; }
    const lx = Math.hypot(X[0], X[1], X[2]) || 1;
    for (let e = 0; e < 3; e++) X[e] /= lx;
    const k = X[0] * Y[0] + X[1] * Y[1] + X[2] * Y[2];
    for (let e = 0; e < 3; e++) Y[e] -= k * X[e];
    const ly = Math.hypot(Y[0], Y[1], Y[2]);
    if (!(ly > 1e-9)) return nib(corDoPedaco(0));
    for (let e = 0; e < 3; e++) Y[e] /= ly;
    const lista = [];
    for (let i = 0; i < n; i++) {
      lista.push(i);
      for (let q = 0; q < 3; q++) { const p = plano(I[(f0 + i) * 3 + q]); xy[i * 6 + q * 2] = p[0]; xy[i * 6 + q * 2 + 1] = p[1]; }
    }
    const A = plano(a), B = plano(b), C = plano(c);
    // a parte espelhada guarda os cantos na ordem invertida: a árvore vai na ordem do arquivo
    return espelhada(t) ? pintarDesenho(A, C, B, desenho, lista, PASSO_FINO) : pintarDesenho(A, B, C, desenho, lista, PASSO_FINO);
  };
}

/** Dois triângulos do plano (t: 6 números; xy a partir de q) se cobrem (não só encostam)? */
function encostam(t, xy, q) {
  for (let vez = 0; vez < 2; vez++) {
    const L = vez ? xy : t, l = vez ? q : 0, S = vez ? t : xy, s = vez ? 0 : q;
    for (let k = 0; k < 3; k++) {
      const i = l + k * 2, j = l + ((k + 1) % 3) * 2, o = l + ((k + 2) % 3) * 2;
      const nx = L[j + 1] - L[i + 1], ny = L[i] - L[j];
      const dentro = (L[o] - L[i]) * nx + (L[o + 1] - L[i + 1]) * ny;
      if (!dentro) continue;
      const lado = dentro > 0 ? 1 : -1, folga = Math.abs(dentro) * 1e-4;
      let fora = true;
      for (let m = 0; m < 3 && fora; m++) if (((S[s + m * 2] - L[i]) * nx + (S[s + m * 2 + 1] - L[i + 1]) * ny) * lado > folga) fora = false;
      if (fora) return false;
    }
  }
  return true;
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

/** Caixa de cor do canto q do triângulo t (cor da cor do modelo, sem misturar). */
function caixaDoCanto(cor, t, q) {
  const o = t * 9 + q * 3;
  return ((cor[o] >> (8 - BITS)) << (BITS * 2)) | ((cor[o + 1] >> (8 - BITS)) << BITS) | (cor[o + 2] >> (8 - BITS));
}

function areaT(P, I, t) {
  const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
  const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
  const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
  return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
}
