// Operação: faixas maciças (bloco 2.11). A peça listrada continua uma peça só, mas por dentro
// vira partes empilhadas (planos deitados), cada uma inteira no filamento da faixa dela.
// Assim cada camada troca de cor o mínimo: só onde sobrou desenho pintado.
//
// Receita: { objeto, bordas: [{ id, z, cores: [embaixo, em cima], peso, faixa, linha?, sobe? }], nome }
//   linha = a volta da troca de cor em pontos (segue a marca da peça); sem ela, plano deitado
//   (as bordas marcadas no painel; nucleo/macicas.js escolhe as que valem e a cor de cada faixa)
//
// 0. com linha, a peça é entortada para cada troca ficar plana (nucleo/marcas.js) e no fim volta;
// 1. a cor de cada pedaço da superfície fica explícita e a peça é cortada em cada altura
//    (ops/cortar.js: as tampas fecham cada parte);
// 2. em cada faixa, a cor de outra listra que sobrou ali é limpa: a ondinha perto da troca e
//    a listra das costas que estava em outra altura. Desenho (escudo, gola, número) fica, e
//    também a parte do lado do corpo que não é listrada (a mão perto da camisa);
// 3. as partes são juntadas num objeto só, sem sair do lugar.
// Operação pesada: roda no worker; o histórico guarda só a receita.

import { corSimples, atualizarResumo } from '../../base/pintura.js';
import { analisar, trocarCores, ESTADO_MAXIMO } from '../../base/io/pintura-bambu.js';
import { filamentoDaParte } from '../../base/projeto.js';
import { juntar } from '../../base/mesa/organizar.js';
import { vizinhanca, corPrincipal } from '../nucleo/selecao.js';
import { perfilDeCores, escolherCortes, faixasDosCortes } from '../nucleo/macicas.js';
import { superficies, aplanar, desaplanar } from '../nucleo/marcas.js';
import { cortarComPlanos } from './cortar.js';
import { ErroRecorte } from './recortar.js';
import { explicitarPintura, partesNormais, regravar, mapaUm } from './cores-faixas.js';
import { FICHAS } from '../fichas.js';

const SEM_COR = 250; // filamento de mentira durante o corte: nenhuma cor da pintura é igual a ele
// desenho na cor de uma listra (escudo, número) é estreito, cheio e virado para a frente ou as costas
const LARGA = 0.35; // da largura da peça: mais que isso é listra
const CHEIO = 0.35; // da caixa dele: menos que isso são farrapos da borda
const VIRADO = 0.6; // nas retas: quanto olha para a frente ou as costas (a lateral segue a faixa)
const LASCA_COR = 4; // mm²: menor que isso é sobra (seguindo a marca sobra pouco: 1 mm²)
const COLUNA = 0.8; // mm: a cor perto da troca é do desenho que está na mesma coluna
const JUNTO = 1.2; // mm: seguindo a marca, a pintura serrilhada passa no máximo isto dela
const MAIS_ALTA = 1.5; // vezes a faixa mais alta: cor contínua que passa disso não é listra
const LADO_MIN = 10; // mm²: parte do lado do corpo menor que isso é lasca
const DESENHO_MIN = 2; // mm²: pintura que sobra menor que isso não conta como desenho

export const faixasMacicas = {
  ...FICHAS['faixas-macicas'],

  aplicar(malha, p) {
    const info = faixasMacicasMalha(malha, p);
    return { volta: null, tela: 'refazer', info };
  },
};

export function faixasMacicasMalha(malha, p) {
  const alvo = malha.objetos[p.objeto];
  if (!alvo) throw new ErroRecorte('A peça deste passo não existe mais.');
  if (!malha.pinturaCor) throw new ErroRecorte('Essa peça não tem pintura: as faixas vêm das cores pintadas nela.');
  const nome = alvo.nome;
  const avisos = [];
  // trabalha numa cópia (as listas grandes só são trocadas, nunca mudadas): erro no meio não estraga
  const m = {
    ...malha,
    objetos: malha.objetos.map((o) => ({ ...o, partes: o.partes.map((q) => ({ ...q })) })),
    placas: malha.placas.map((q) => ({ ...q, objetos: [...q.objetos] })),
  };
  const o = m.objetos[p.objeto];
  const fils = new Uint8Array(o.numTriangulos);
  for (const { parte } of partesNormais(m, [o])) fils.fill(filamentoDaParte(parte, o), parte.primeiroTriangulo - o.primeiroTriangulo, parte.primeiroTriangulo - o.primeiroTriangulo + parte.numTriangulos);
  const perfil = perfilDeCores(m, o, (t) => { const f = fils[t - o.primeiroTriangulo]; return f ? corPrincipal(m.pinturaCor, t, f) : 0; });
  const { cortes } = escolherCortes((p.bordas || []).filter((b) => b && Array.isArray(b.cores) && b.z > perfil.z0 + 0.05 && b.z < perfil.z1 - 0.05));
  if (!cortes.length) throw new ErroRecorte('Nenhuma troca de cor marcada passa pela peça.');
  // as trocas que seguem a marca: a peça entorta para elas ficarem planas
  const seguem = cortes.some((c) => c.linha);
  const sup = seguem ? superficies(cortes, caixaXY(m, o)) : null;
  if (sup) m.posicoes = aplanar(m, o, sup);
  const plano = seguem ? cortes.map((c) => ({ ...c, faixa: c.linha ? JUNTO : c.faixa })) : cortes;
  const altas = manchasDaPeca(m, o, (t) => corPrincipal(m.pinturaCor, t, fils[t - o.primeiroTriangulo]));
  explicitarPintura(m, [o]);
  for (const { parte } of partesNormais(m, [o])) parte.extrusora = SEM_COR;

  // 1. os cortes (um que não fecha fica de fora; os outros continuam)
  let lista = [p.objeto];
  const feitos = [];
  let falhou = false;
  for (const c of plano) {
    try {
      const r = cortarComPlanos(m, { planos: [{ origem: [0, 0, c.z], normal: [0, 0, 1] }], objetos: lista, posicao: 'no-lugar' });
      lista = [...new Set([...lista, ...r.painel.saida])];
      if (sup) casarTampas(m, lista, c.z);
      feitos.push(c);
    } catch (e) {
      if (!(e instanceof ErroRecorte)) throw e;
      falhou = true;
      avisos.push(`A troca de cor em Z ${fmt(c.z)} mm ficou de fora: ${e.message}`);
    }
  }
  if (!feitos.length) throw new ErroRecorte(`Não consegui separar as faixas. ${avisos.join(' ')}`);
  const faixas = faixasDosCortes(perfil, feitos);

  // 2. a cor de cada parte
  const itens = lista.map((io) => {
    const ob = m.objetos[io];
    let lo = Infinity, hi = -Infinity;
    for (let k = ob.primeiroTriangulo * 3; k < (ob.primeiroTriangulo + ob.numTriangulos) * 3; k++) { const z = m.posicoes[m.indices[k] * 3 + 2]; if (z < lo) lo = z; if (z > hi) hi = z; }
    const meio = (lo + hi) / 2;
    return { io, k: feitos.filter((c) => c.z < meio).length };
  }).sort((a, b) => a.k - b.k || a.io - b.io);
  const limpeza = colorir(m, itens, faixas, feitos, perfil, falhou, seguem, altas);
  if (sup) desaplanar(m, itens.map((x) => m.objetos[x.io]), sup);
  Object.assign(limpeza, contarCores(m, itens.map((x) => m.objetos[x.io]), perfil));

  // 3. um objeto só (a faixa de baixo é a que ficou no lugar da peça)
  itens.forEach(({ io, k }) => { m.objetos[io].nome = `Faixa ${k + 1}`; });
  const inteiro = juntar(m, itens.map((x) => x.io)).objeto;
  const final = m.objetos[inteiro];
  final.nome = nome;
  final.extrusora = final.partes.find((q) => !q.subtipo || q.subtipo === 'normal_part').extrusora;
  for (const campo of ['posicoes', 'indices', 'objetos', 'placas', 'pinturaCor', 'pinturaOutros', 'corSuave']) malha[campo] = m[campo];
  if (malha.arquivo3mf) malha.arquivo3mf.ordemPreservada = false;
  if (malha.pinturaCor) atualizarResumo(malha);
  return { objeto: inteiro, faixas, trocas: feitos.length, ...limpeza, avisos };
}

/**
 * Cada parte no filamento da faixa; limpa a cor de outra listra que sobrou nela. Devolve
 * { limpos (mm²), desenhos (manchas que ficaram), misturadas e altura (mm de altura em que
 * ainda há mais de uma cor, e a altura toda) }.
 */
function colorir(m, itens, faixas, cortes, perfil, falhou, seguem, altas) {
  const P = m.posicoes, I = m.indices, cor = m.pinturaCor, viz = vizinhanca(m);
  const listras = new Set(cortes.flatMap((c) => c.cores));
  const alturaMax = Math.max(0, ...faixas.slice(1, -1).map((f) => f.z1 - f.z0));
  const novos = new Map();
  let limpos = 0;
  for (const { io, k } of itens) {
    const ob = m.objetos[io], D = faixas[k].filamento, t0 = ob.primeiroTriangulo, n = ob.numTriangulos;
    const vizinhas = [cortes[k - 1] && { z: cortes[k - 1].z, cor: cortes[k - 1].cores[0], faixa: cortes[k - 1].faixa }, cortes[k] && { z: cortes[k].z, cor: cortes[k].cores[1], faixa: cortes[k].faixa }].filter(Boolean);
    const ct = new Uint8Array(n);
    const c4 = caixaXY(m, ob);
    for (const { parte } of partesNormais(m, [ob])) for (let t = parte.primeiroTriangulo; t < parte.primeiroTriangulo + parte.numTriangulos; t++) ct[t - t0] = corPrincipal(cor, t, D);
    const largura = Math.hypot(c4[2] - c4[0], c4[3] - c4[1]);
    const limpar = new Map(); // triângulo -> cores que viram a da faixa
    const marcar = (t, c) => { if (!limpar.has(t)) limpar.set(t, new Set()); limpar.get(t).add(c); };
    // a ondinha: a cor da faixa vizinha perto da troca. Ela é limpa, e fica fora das manchas
    // (senão ela grudaria no escudo, que passaria por listra)
    const onda = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const t = i + t0, z = (P[I[t * 3] * 3 + 2] + P[I[t * 3 + 1] * 3 + 2] + P[I[t * 3 + 2] * 3 + 2]) / 3;
      if (vizinhas.some((q) => q.cor !== D && q.cor === ct[i] && Math.abs(z - q.z) <= q.faixa)) onda[i] = 1;
    }
    const maos = partesAoLado(P, I, cor, viz, t0, n, ct, D, altas.filter((q) => q.hi - q.lo > MAIS_ALTA * alturaMax));
    const ficam = []; // triângulos dos desenhos na cor de uma listra
    // manchas de cada cor de listra que não é a desta faixa
    const visto = new Uint8Array(n), fila = [];
    for (let s = 0; s < n; s++) {
      const c = ct[s];
      if (visto[s] || onda[s] || !c || c === D || !listras.has(c)) continue;
      visto[s] = 1; fila.length = 0; fila.push(s);
      const cx = [Infinity, Infinity, -Infinity, -Infinity];
      let ny = 0, soma = 0, frente = 0, area = 0, lo = Infinity, hi = -Infinity;
      for (let i = 0; i < fila.length; i++) {
        const t = fila[i] + t0, a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, d = I[t * 3 + 2] * 3;
        for (const v of [a, b, d]) { crescer(cx, P, v); lo = Math.min(lo, P[v + 2]); hi = Math.max(hi, P[v + 2]); }
        const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2];
        const x = (uy * vz - uz * vy) / 2, y = (uz * vx - ux * vz) / 2, z = (ux * vy - uy * vx) / 2, h = Math.hypot(x, y), ar = Math.hypot(h, z);
        ny += y; soma += h; area += ar;
        if ((P[a + 1] + P[b + 1] + P[d + 1]) / 3 < perfil.cy) frente += ar;
        for (let e = 0; e < 3; e++) { const w = viz[t * 3 + e] - t0; if (w >= 0 && w < n && !visto[w] && !onda[w] && ct[w] === c) { visto[w] = 1; fila.push(w); } }
      }
      const larg = Math.hypot(cx[2] - cx[0], cx[3] - cx[1]);
      const encosta = vizinhas.find((q) => q.cor === c && (q.z < lo ? lo - q.z : q.z - hi) < q.faixa + 1);
      const desenho = area >= (seguem ? 1 : LASCA_COR) && area >= CHEIO * larg * (hi - lo) && larg < LARGA * largura && (seguem || Math.abs(ny) >= VIRADO * soma);
      // uma listra de verdade, que aparece na frente do corpo e não foi marcada: fica pintada
      const naFrente = frente >= 0.35 * area && larg >= 0.6 * largura;
      // na primeira e na última faixa (a cabeça, as pernas) só perto da troca
      const ponta = k === 0 || k === faixas.length - 1;
      const perto = !ponta || (vizinhas.length && Math.max(Math.abs(hi - vizinhas[0].z), Math.abs(lo - vizinhas[0].z)) <= 1.2 * alturaMax);
      if (!desenho && !naFrente && !maos[s] && perto && (!falhou || encosta)) {
        for (const x of fila) { marcar(x + t0, c); for (let e = 0; e < 3; e++) { const w = viz[(x + t0) * 3 + e]; if (w >= t0 && w < t0 + n) marcar(w, c); } }
      } else for (const x of fila) ficam.push(x + t0);
    }
    // limpa a ondinha, menos na coluna de um desenho dessa cor (o escudo vai até a troca)
    const doDesenho = colunas(P, I, ficam, ct, t0);
    for (let t = t0; t < t0 + n; t++) {
      const z = (P[I[t * 3] * 3 + 2] + P[I[t * 3 + 1] * 3 + 2] + P[I[t * 3 + 2] * 3 + 2]) / 3;
      if (!maos[t - t0]) for (const q of vizinhas) if (q.cor !== D && Math.abs(z - q.z) <= q.faixa && !doDesenho(t, q.cor)) marcar(t, q.cor);
    }
    const base = mapaUm(D, 0);
    for (const { parte } of partesNormais(m, [ob])) {
      for (let t = parte.primeiroTriangulo; t < parte.primeiroTriangulo + parte.numTriangulos; t++) {
        const i0 = cor.inicio[t], i1 = cor.inicio[t + 1];
        if (i1 === i0) continue;
        let mapa = base;
        if (limpar.has(t)) { mapa = base.slice(); for (const c of limpar.get(t)) { mapa[c] = 0; if (ct[t - t0] === c) limpos += areaDo(P, I, t); } }
        const r = trocarCores(cor.codigos, i0, i1, mapa);
        if (r) novos.set(t, r);
      }
      parte.extrusora = D;
    }
    ob.extrusora = D;
  }
  if (novos.size) m.pinturaCor = regravar(cor, I.length / 3, novos);
  return { limpos: Math.round(limpos) };
}

/** As manchas de cor da peça antes dos cortes: [{ cor, lo, hi (alturas), cx: [x0, y0, x1, y1] }]. */
function manchasDaPeca(m, o, corDe) {
  const P = m.posicoes, I = m.indices, viz = vizinhanca(m), t0 = o.primeiroTriangulo, n = o.numTriangulos;
  const ct = new Uint8Array(n), visto = new Uint8Array(n), r = [];
  for (let i = 0; i < n; i++) ct[i] = corDe(i + t0);
  for (let s = 0; s < n; s++) {
    if (visto[s] || !ct[s]) continue;
    visto[s] = 1;
    const fila = [s], q = { cor: ct[s], lo: Infinity, hi: -Infinity, cx: [Infinity, Infinity, -Infinity, -Infinity] };
    for (let i = 0; i < fila.length; i++) for (let e = 0; e < 3; e++) {
      const t = fila[i] + t0, v = I[t * 3 + e] * 3, w = viz[t * 3 + e] - t0;
      crescer(q.cx, P, v); q.lo = Math.min(q.lo, P[v + 2]); q.hi = Math.max(q.hi, P[v + 2]);
      if (w >= 0 && w < n && !visto[w] && ct[w] === ct[s]) { visto[w] = 1; fila.push(w); }
    }
    r.push(q);
  }
  return r;
}

/**
 * 1 nos triângulos das partes do lado do corpo (a mão perto da camisa): soltas nesta faixa, sem
 * nada pintado na cor dela e numa cor que segue para cima ou para baixo (altas: essas manchas).
 */
function partesAoLado(P, I, cor, viz, t0, n, ct, D, altas) {
  const r = new Uint8Array(n), visto = new Uint8Array(n);
  if (!altas.length) return r;
  const corpo = [Infinity, Infinity, -Infinity, -Infinity], soltas = [];
  for (let s = 0; s < n; s++) {
    if (visto[s]) continue;
    visto[s] = 1;
    const fila = [s], cx = [Infinity, Infinity, -Infinity, -Infinity];
    let total = 0, daFaixa = 0, lo = Infinity, hi = -Infinity;
    for (let i = 0; i < fila.length; i++) {
      const t = fila[i] + t0;
      if (cor.inicio[t + 1] > cor.inicio[t]) { const a = areaDo(P, I, t); total += a; if (ct[fila[i]] === D) daFaixa += a; } // (as tampas do corte não têm pintura)
      for (let e = 0; e < 3; e++) {
        const v = I[t * 3 + e] * 3, w = viz[t * 3 + e] - t0;
        crescer(cx, P, v); lo = Math.min(lo, P[v + 2]); hi = Math.max(hi, P[v + 2]);
        if (w >= 0 && w < n && !visto[w]) { visto[w] = 1; fila.push(w); }
      }
    }
    if (daFaixa > 0.02 * total) { crescerCom(corpo, cx); continue; }
    if (total >= LADO_MIN) soltas.push({ fila, cx, lo, hi });
  }
  for (const { fila, cx, lo, hi } of soltas) {
    // baixinha e em cima do corpo: é lasca da borda, não é outra parte
    const mx = (cx[0] + cx[2]) / 2, my = (cx[1] + cx[3]) / 2;
    if (hi - lo <= JUNTO && mx > corpo[0] && mx < corpo[2] && my > corpo[1] && my < corpo[3]) continue;
    const dentro = new Set(altas.filter((q) => [0, 1].every((e) => q.cx[e] <= cx[e] + 0.05 && q.cx[e + 2] >= cx[e + 2] - 0.05) && q.lo <= lo + 0.05 && q.hi >= hi - 0.05).map((q) => q.cor));
    if (dentro.size) for (const x of fila) if (dentro.has(ct[x])) r[x] = 1;
  }
  return r;
}

/**
 * O que sobrou pintado (desenhos) e em quanta altura ainda há mais de uma cor na camada:
 * { desenhos, misturadas (mm), altura (mm) }. Fatia de 0,2 em 0,2 mm.
 */
function contarCores(m, objetos, perfil) {
  const P = m.posicoes, I = m.indices, cor = m.pinturaCor, viz = vizinhanca(m);
  const n0 = Math.ceil((perfil.z1 - perfil.z0) / 0.2) + 1;
  const mista = new Uint8Array(n0), camada = new Uint8Array(n0); // camada: a cor vista nela
  const fatia = (z) => Math.min(n0 - 1, Math.max(0, Math.floor((z - perfil.z0) / 0.2 + 1e-6)));
  const zs = (t) => [0, 1, 2].map((e) => P[I[t * 3 + e] * 3 + 2]);
  let desenhos = 0;
  for (const ob of objetos) {
    const t0 = ob.primeiroTriangulo, n = ob.numTriangulos;
    let lo = Infinity, hi = -Infinity;
    for (let t = t0; t < t0 + n; t++) for (const z of zs(t)) { lo = Math.min(lo, z); hi = Math.max(hi, z); }
    for (let i = fatia(lo + 0.1); i <= fatia(hi - 0.1); i++) { if (camada[i] && camada[i] !== ob.extrusora) mista[i] = 1; camada[i] = ob.extrusora; }
    const visto = new Uint8Array(n);
    const pintado = (t) => corSimples(cor, t) !== 0;
    for (let s = 0; s < n; s++) {
      if (visto[s] || !pintado(s + t0)) continue;
      visto[s] = 1;
      const fila = [s];
      let area = 0;
      for (let i = 0; i < fila.length; i++) {
        const t = fila[i] + t0;
        area += areaDo(P, I, t) * fracaoPintada(cor, t);
        for (let e = 0; e < 3; e++) { const w = viz[t * 3 + e] - t0; if (w >= 0 && w < n && !visto[w] && pintado(w + t0)) { visto[w] = 1; fila.push(w); } }
      }
      if (area >= DESENHO_MIN) desenhos++;
      if (area >= 0.05) for (const x of fila) { const z = zs(x + t0); for (let i = fatia(Math.min(...z)); i <= fatia(Math.max(...z)); i++) mista[i] = 1; }
    }
  }
  const altura = perfil.z1 - perfil.z0;
  return { desenhos, misturadas: Math.round(Math.min(altura, mista.reduce((s, x) => s + x, 0) * 0.2) * 10) / 10, altura: Math.round(altura * 10) / 10 };
}

/**
 * As duas tampas de um corte com os mesmos triângulos: quando a peça desentorta, a tampa de
 * cima e a de baixo ficam iguais, sem fresta nem sobreposição entre as faixas. Só troca o que
 * casa ponto a ponto; o resto fica como o corte fez.
 */
function casarTampas(m, lista, z) {
  const P = m.posicoes;
  const noPlano = (I, t) => [0, 1, 2].every((e) => Math.abs(P[I[t * 3 + e] * 3 + 2] - z) < 1e-6);
  const giro = (I, t) => { const [a, b, c] = [0, 1, 2].map((e) => I[t * 3 + e] * 3); return (P[b] - P[a]) * (P[c + 1] - P[a + 1]) - (P[b + 1] - P[a + 1]) * (P[c] - P[a]); };
  const chave = (v) => `${P[v * 3].toFixed(6)},${P[v * 3 + 1].toFixed(6)}`;
  const deBaixo = [], deCima = [];
  let I = m.indices;
  for (const io of lista) {
    const o = m.objetos[io], no = [];
    let soma = 0;
    for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) if (noPlano(I, t)) { no.push(t); soma += giro(I, t); }
    if (!no.length) continue;
    if (soma > 0) for (const t of no) deBaixo.push([0, 1, 2].map((e) => chave(I[t * 3 + e])));
    else deCima.push(no);
  }
  for (const tris of deCima) {
    const pelo = new Map();
    let repetido = false;
    for (const t of tris) for (let e = 0; e < 3; e++) { const v = I[t * 3 + e], k = chave(v); if (pelo.has(k) && pelo.get(k) !== v) repetido = true; pelo.set(k, v); }
    if (repetido) continue;
    const novos = deBaixo.filter((q) => q.every((k) => pelo.has(k))).map((q) => [pelo.get(q[0]), pelo.get(q[2]), pelo.get(q[1])]);
    if (novos.length !== tris.length || contorno(novos) !== contorno(tris.map((t) => [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]]))) continue;
    if (I === m.indices) I = m.indices.slice();
    tris.forEach((t, i) => { for (let e = 0; e < 3; e++) I[t * 3 + e] = novos[i][e]; });
  }
  m.indices = I;
}

/** Os lados soltos (o contorno) de um monte de triângulos, num texto para comparar. */
function contorno(tris) {
  const l = new Set();
  for (const q of tris) for (let e = 0; e < 3; e++) { const a = q[e], b = q[(e + 1) % 3]; if (!l.delete(`${b},${a}`)) l.add(`${a},${b}`); }
  return [...l].sort().join(';');
}

function caixaXY(m, o) {
  const c = [Infinity, Infinity, -Infinity, -Infinity];
  for (let k = o.primeiroTriangulo * 3; k < (o.primeiroTriangulo + o.numTriangulos) * 3; k++) crescer(c, m.posicoes, m.indices[k] * 3);
  return c;
}

/** O triângulo t está na mesma coluna (em pé, na superfície) de um desenho da cor c? */
function colunas(P, I, ficam, ct, t0) {
  const CEL = 2, ALCANCE = 5; // mm
  const grade = new Map();
  const ver = (t) => {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, d = I[t * 3 + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, h = Math.hypot(nx, ny) || 1;
    return [(P[a] + P[b] + P[d]) / 3, (P[a + 1] + P[b + 1] + P[d + 1]) / 3, nx / h, ny / h];
  };
  for (const t of ficam) {
    const q = ver(t), k = `${ct[t - t0]},${Math.floor(q[0] / CEL)},${Math.floor(q[1] / CEL)}`;
    if (!grade.has(k)) grade.set(k, []);
    grade.get(k).push(q);
  }
  if (!grade.size) return () => false;
  const r = Math.ceil(ALCANCE / CEL);
  return (t, c) => {
    const [x, y, nx, ny] = ver(t), gx = Math.floor(x / CEL), gy = Math.floor(y / CEL);
    for (let i = gx - r; i <= gx + r; i++) for (let j = gy - r; j <= gy + r; j++) {
      const l = grade.get(`${c},${i},${j}`);
      if (l) for (const q of l) {
        const dx = q[0] - x, dy = q[1] - y;
        // mesmo lado da peça, sem andar para o lado (só para dentro ou para fora)
        if (q[2] * nx + q[3] * ny > 0.5 && Math.abs(dx * ny - dy * nx) <= COLUNA && Math.abs(dx * nx + dy * ny) <= ALCANCE) return true;
      }
    }
    return false;
  };
}

const fmt = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

function crescer(c, P, v) {
  if (P[v] < c[0]) c[0] = P[v];
  if (P[v + 1] < c[1]) c[1] = P[v + 1];
  if (P[v] > c[2]) c[2] = P[v];
  if (P[v + 1] > c[3]) c[3] = P[v + 1];
}

const crescerCom = (c, d) => { for (const e of [0, 1]) { c[e] = Math.min(c[e], d[e]); c[e + 2] = Math.max(c[e + 2], d[e + 2]); } };

function areaDo(P, I, t) {
  const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, d = I[t * 3 + 2] * 3;
  const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2];
  return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
}

function fracaoPintada(cor, t) {
  if (corSimples(cor, t) > 0) return 1;
  const a = analisar(cor.codigos, cor.inicio[t], cor.inicio[t + 1]);
  let s = 0;
  if (a.valido) for (let e = 1; e <= ESTADO_MAXIMO; e++) s += a.areas[e];
  return s;
}
