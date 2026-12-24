// Dividir boneco (etapa 7.1a): acha cabeça, tronco, braços, pernas, pés e mãos de um boneco
// inteiro e onde cortar cada um. Só acha: o corte é a 7.1b. Roda no worker.
//
// Como acha: as pernas são o que encosta na mesa separado e se junta mais acima; o tronco é
// o miolo grosso logo acima delas (não o mais grosso da peça: num boneco cabeçudo esse é a
// cabeça). Do tronco sai uma onda por dentro da peça, e o que fica longe são as pontas. De
// cada ponta volta-se até o tronco medindo a seção: o corte vai no lugar mais estreito perto
// de onde o galho nasce. O que não solta (mão no bolso) fica com o tronco, com aviso.

import { gradeDoObjeto } from './divisao.js';
import { baseDoPlano } from './membrana.js';
import { prepararGrade, centroDaCelula, celulaPerto, ondas, fundura, bacias, apoios, pontas, caminhoAteOTronco, fatiaEm, ladoDaPonta } from './esqueleto.js';

export const CELULAS_BONECO = 60000;
const GALHO_MIN = 0.1; // da altura: galho mais curto que isso (dedo, mecha) fica com a parte de onde saiu
const VOLUME_MIN = 0.008; // da peça
const NO_EIXO = Math.cos((9 * Math.PI) / 180); // plano quase deitado fica deitado de vez

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unidade = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const girar = (n, e, a) => { // gira n em volta de e (perpendicular a n)
  const c = Math.cos(a), s = Math.sin(a), x = [e[1] * n[2] - e[2] * n[1], e[2] * n[0] - e[0] * n[2], e[0] * n[1] - e[1] * n[0]];
  return unidade([n[0] * c + x[0] * s, n[1] * c + x[1] * s, n[2] * c + x[2] * s]);
};

/** A seção em cada ponto do caminho da ponta até o tronco: [{ q, n (para a ponta), area, centro }]. */
function perfilDoCaminho(g, caminho) {
  const C = caminho.map((i) => centroDaCelula(g, i)), n = C.length;
  const media = (k, r) => {
    const s = [0, 0, 0]; let m = 0;
    for (let i = Math.max(0, k - r); i <= Math.min(n - 1, k + r); i++) { for (let e = 0; e < 3; e++) s[e] += C[i][e]; m++; }
    return s.map((x) => x / m);
  };
  const visto = new Int32Array(g.N);
  let marca = 0;
  const medir = (direcao) => C.map((_, k) => {
    const nn = unidade(direcao(k)), f = fatiaEm(g, C[k], nn, caminho[k], { visto, marca: ++marca });
    return { q: C[k], i: caminho[k], n: nn, area: f.area, centro: f.centro };
  });
  // 1ª vez pelo caminho; 2ª pelo meio das seções (o caminho mais curto raspa nas curvas)
  const a = medir((k) => { const x = media(Math.max(0, k - 4), 2), y = media(Math.min(n - 1, k + 4), 2); return [x[0] - y[0], x[1] - y[1], x[2] - y[2]]; });
  return medir((k) => {
    const x = a[Math.max(0, k - 3)].centro, y = a[Math.min(n - 1, k + 3)].centro, d = [x[0] - y[0], x[1] - y[1], x[2] - y[2]];
    return Math.hypot(...d) > g.h && dot(unidade(d), a[k].n) > 0.5 ? d : a[k].n;
  });
}

/** Os lugares estreitos do perfil: { k, aperto (quanto a seção cresce para os dois lados) }. */
function estreitos(perfil, de, ate) {
  const n = perfil.length, antes = new Float64Array(n), depois = new Float64Array(n);
  for (let k = 1; k < n; k++) antes[k] = Math.max(antes[k - 1], perfil[k - 1].area);
  for (let k = n - 2; k >= 0; k--) depois[k] = Math.max(depois[k + 1], perfil[k + 1].area);
  const r = [];
  for (let k = Math.max(1, de); k <= Math.min(n - 2, ate); k++) {
    const a = perfil[k].area;
    if (a > perfil[k - 1].area || a > perfil[k + 1].area) continue;
    r.push({ k, aperto: Math.min(antes[k], depois[k]) / a, antes: antes[k] / a });
  }
  return r;
}

/**
 * O melhor plano perto do ponto k do perfil: mexe um pouco no lugar e na inclinação, fica com
 * a menor seção que solta a ponta. Devolve { origem, normal, area, lado, volume, fatia } ou null.
 */
function melhorPlano(g, perfil, k, ponta, tronco, serve = null) {
  const { q, i, n, centro } = perfil[k], { u, v } = baseDoPlano(n);
  const visto = new Int32Array(g.N);
  let marca = 0;
  const cand = [];
  const provar = (normal, custo) => {
    if (serve && !serve(normal)) return;
    const f = fatiaEm(g, centro, normal, celulaPerto(g, centro), { visto, marca: ++marca }) || fatiaEm(g, q, normal, i, { visto, marca: ++marca });
    if (f) cand.push({ origem: f.centro, normal, area: f.area, nota: f.area * custo, fatia: f });
  };
  provar(n, 1);
  for (const graus of [10, 20, 30]) for (const e of [u, v]) for (const s of [1, -1]) provar(girar(n, e, (s * graus * Math.PI) / 180), 1 + graus / 200);
  for (const e of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) { // reto no eixo é melhor de imprimir e de montar
    const s = dot(n, e), m = e.map((x) => x * Math.sign(s));
    if (Math.abs(s) > 0.8) provar(m, 0.93);
  }
  cand.sort((a, b) => a.nota - b.nota);
  for (const c of cand.slice(0, 8)) {
    if (Math.abs(c.normal[2]) > NO_EIXO) {
      const reto = [0, 0, Math.sign(c.normal[2])], f = fatiaEm(g, c.origem, reto, celulaPerto(g, c.origem));
      if (f) Object.assign(c, { normal: reto, fatia: f, origem: f.centro, area: f.area });
    }
    const l = ladoDaPonta(g, c.fatia, c.origem, c.normal, ponta, tronco);
    if (l) return { ...c, ...l };
  }
  return null;
}

/**
 * Onde cortar o galho desta ponta. juntaEm: diz se a célula do caminho já é de onde ele nasce.
 * Um lugar estreito perto dali ganha, quando aperta de verdade; senão, o corte vai na junção.
 * serve (opcional): que direções o plano pode ter; reto: { origem, normal } a mais para provar.
 */
function cortarGalho(g, D, ponta, tronco, juntaEm, { apertoMin = 1.2, serve = null, reto = null } = {}) {
  const caminho = caminhoAteOTronco(g, D, ponta);
  if (caminho.length < 4) return null;
  const perfil = perfilDoCaminho(g, caminho), n = perfil.length;
  let junta = caminho.findIndex((i) => juntaEm(i));
  if (junta < 1) junta = n - 1;
  // onde a seção salta para a do tronco (a axila) vale mais que onde a onda se junta
  for (let k = Math.max(2, Math.floor(junta * 0.5)); k < junta; k++) if (perfil[k + 1].area > 2.2 * perfil[k].area) { junta = k; break; }
  // do meio do galho até um pouco para dentro do tronco
  const de = Math.max(2, Math.floor(junta * 0.45)), ate = Math.min(n - 2, junta + Math.max(3, Math.ceil(junta * 0.4)));
  const areas = perfil.slice(Math.floor(junta * 0.3), Math.max(junta, 2)).map((x) => x.area).sort((a, b) => a - b), normalArea = areas[areas.length >> 1] || 1;
  // longe da junção perde pontos (mais ainda no meio do braço: ele
  // sairia pela metade), a não ser que o lugar seja um pescoço de verdade
  const nota = (k, area, aperto = 1) => area / normalArea + ((k < junta ? 2.2 : 1.3) * Math.min(1, 1.5 / aperto) * Math.abs(k - junta)) / Math.max(junta, 1);
  const lista = estreitos(perfil, de, ate).filter((x) => x.aperto >= apertoMin).map((x) => ({ k: x.k, nota: nota(x.k, perfil[x.k].area, x.aperto) }));
  for (const d of [0, -1, -3, -5]) { const k = Math.max(1, Math.min(n - 2, junta + d)); if (!lista.some((x) => x.k === k)) lista.push({ k, nota: nota(k, perfil[k].area) + 0.1 }); }
  lista.sort((a, b) => a.nota - b.nota);
  const bom = (c) => c && c.volume >= VOLUME_MIN && c.volume <= 0.75;
  let melhor = null;
  for (const { k } of lista.slice(0, 4)) {
    const c = melhorPlano(g, perfil, k, ponta, tronco, serve);
    if (bom(c)) { melhor = { ...c, k, valor: nota(k, c.area) + (lista.find((x) => x.k === k).nota - nota(k, perfil[k].area)) }; break; }
  }
  if (reto) {
    const f = fatiaEm(g, reto.origem, reto.normal, celulaPerto(g, reto.origem)), l = f && ladoDaPonta(g, f, reto.origem, reto.normal, ponta, tronco);
    const c = l && { origem: f.centro, normal: reto.normal, area: f.area, fatia: f, ...l, k: junta - 2, valor: f.area / normalArea + 0.1 };
    if (bom(c) && (!melhor || c.valor < melhor.valor)) melhor = c;
  }
  return melhor && { ...melhor, perfil, caminho, junta };
}

/** Tornozelo ou pulso: o lugar estreito entre a ponta e o corte do galho. */
function cortarPonta(g, galho, ponta, tronco) {
  const { perfil, k: fim } = galho, folga = Math.max(3, Math.round(fim * 0.12));
  const lista = estreitos(perfil, 2, fim - folga).filter((x) => x.antes >= 1.3).sort((a, b) => b.antes - a.antes);
  for (const { k } of lista.slice(0, 2)) {
    const c = melhorPlano(g, perfil, k, ponta, tronco);
    if (c && c.volume >= 0.3 * VOLUME_MIN && c.volume <= 0.7 * galho.volume) return { ...c, k };
  }
  return null;
}

/** Cotovelo ou joelho: a seção menor perto do meio do galho, para a dobradiça (7.5). */
function dobraDoGalho(g, galho, ponta, tronco, serve = null) {
  const { perfil, k: fim } = galho, de = Math.round(fim * 0.42), ate = Math.round(fim * 0.6);
  if (fim * g.h < 12 || de < 2 || ate >= fim - 2) return null;
  const lista = Array.from({ length: ate - de + 1 }, (_, i) => de + i).sort((a, b) => perfil[a].area * (1 + Math.abs(a / fim - 0.5)) - perfil[b].area * (1 + Math.abs(b / fim - 0.5)));
  for (const k of lista.slice(0, 3)) {
    const c = melhorPlano(g, perfil, k, ponta, tronco, serve);
    if (c && c.volume >= 0.2 * VOLUME_MIN && c.volume <= 0.9 * galho.volume) return c;
  }
  return null;
}

/**
 * As partes de um boneco. Devolve { objeto, nome, grade: { h, o, nx, ny, nz, cel }, tronco
 * (célula), corpo: 'Tronco' | 'Corpo' (cabeça e tronco são uma coisa só), lateral (para a
 * esquerda do boneco), cortes: [{ id, tipo, nome, lado, dentroDe, ligado, origem, normal
 * (para a ponta), ponta (célula) }], dobras: [iguais aos cortes, com tipo 'antebraco' ou
 * 'canela': só entram no boneco articulado], avisos: [{ tipo, texto }] }.
 */
export async function acharBoneco(malha, objeto, { celulas = CELULAS_BONECO, aoProgresso = null, respirar = null } = {}) {
  const passo = async (f) => { if (aoProgresso) aoProgresso(f); if (respirar) await respirar(); };
  const G = gradeDoObjeto(malha, objeto, { celulas });
  if (!G || G.cel.length < 200) throw new Error('a peça é pequena demais para achar as partes');
  await passo(0.35);
  const g = prepararGrade(G), F = fundura(g);
  await passo(0.45);
  const z = g.cel.length ? [Math.floor(g.cel[0] / g.nxy), Math.floor(g.cel[g.N - 1] / g.nxy)] : [0, 0], altura = z[1] - z[0] + 1;
  const camada = (i) => Math.floor(g.cel[i] / g.nxy);
  const largo = medidas(g);
  const avisos = [];
  // 1. as pernas e o tronco
  const { dono, miolos } = bacias(g, F);
  await passo(0.55);
  const pes = apoios(g);
  let miolo = miolos[0].i, pernas = [];
  if (pes.length >= 2) {
    pernas = pes.filter((x) => x.volume >= 0.25 * pes[0].volume).slice(0, 4);
    const junta = Math.max(...pernas.map((x) => x.junta));
    // o miolo da bacia que passa logo acima da junção
    const conta = new Map();
    for (let i = 0; i < g.N; i++) if (camada(i) === Math.min(junta + 1, z[1])) conta.set(dono[i], (conta.get(dono[i]) || 0) + 1);
    if (conta.size) miolo = [...conta].sort((a, b) => b[1] - a[1])[0][0];
    // o miolo não pode ser o de uma perna
    if (camada(miolo) < junta) { let m = -1; for (let i = 0; i < g.N; i++) if (dono[i] === miolo && camada(i) >= junta && (m < 0 || F[i] > F[m])) m = i; if (m >= 0) miolo = m; }
  }
  const cm = centroDaCelula(g, miolo), fontes = [];
  for (let i = 0; i < g.N; i++) { const c = centroDaCelula(g, i); if (Math.hypot(c[0] - cm[0], c[1] - cm[1], c[2] - cm[2]) <= F[miolo] * g.h) fontes.push(i); }
  const D = ondas(g, fontes);
  await passo(0.65);
  // esquerda e direita: de um pé ao outro; sem pés, a direção mais larga. O boneco olha para −Y (ou +X)
  let lateral = largo[0] >= 0.8 * largo[1] ? [1, 0, 0] : [0, 1, 0];
  if (pernas.length === 2) {
    const [a, b] = pernas.map((x) => centroDaCelula(g, x.ponta)), d = [a[0] - b[0], a[1] - b[1], 0];
    if (Math.hypot(...d) > 3 * g.h) lateral = Math.abs(d[0]) >= 0.8 * Math.abs(d[1]) ? [1, 0, 0] : [0, 1, 0];
  }
  const cortes = [], dobras = [], ocupado = new Uint8Array(g.N);
  const novo = (c, tipo, nome, lado, extra = {}) => {
    const corte = { id: cortes.length + 1, tipo, nome, lado, dentroDe: null, ligado: true, origem: c.origem, normal: c.normal, ponta: c.ponta, volume: c.volume, ...extra };
    cortes.push(corte);
    return corte;
  };
  const dobrar = (c, ponta, tipo, nome, lado, dentroDe, serve) => {
    const d = dobraDoGalho(g, c, ponta, miolo, serve);
    if (d) dobras.push({ tipo, nome, lado, dentroDe, ligado: true, origem: d.origem, normal: d.normal, ponta });
  };
  const ocupar = (c) => { for (let i = 0; i < g.N; i++) if (c.lado[i]) ocupado[i] = 1; };
  const nomeDoLado = (s) => (s > 0 ? 'esquerd' : 'direit');
  // 2. pernas e pés
  const comPe = [];
  for (const p of pernas) {
    const c = cortarGalho(g, D, p.ponta, miolo, (i) => camada(i) >= p.junta, {
      serve: (n) => n[2] < -0.8, reto: { origem: meioDaPerna(g, p), normal: [0, 0, -1] },
    });
    if (!c) continue;
    ocupar(c);
    comPe.push({ ...c, ponta: p.ponta });
  }
  if (comPe.length) {
    const meio = comPe.reduce((s, c) => s + dot(centroDaCelula(g, c.ponta), lateral), 0) / comPe.length;
    for (const c of comPe) {
      const lado = Math.sign(dot(centroDaCelula(g, c.ponta), lateral) - meio) || 1, par = comPe.length === 2;
      const perna = novo(c, 'perna', par ? `Perna ${nomeDoLado(lado)}a` : `Perna ${cortes.length + 1}`, par ? lado : 0);
      dobrar(c, c.ponta, 'canela', par ? `Canela ${nomeDoLado(lado)}a` : `Canela ${perna.id}`, par ? lado : 0, perna.id, (n) => n[2] < -0.5);
      const pe = cortarPonta(g, c, c.ponta, miolo);
      if (pe) novo({ ...pe, ponta: c.ponta }, 'pe', par ? `Pé ${nomeDoLado(lado)}o` : `Pé ${cortes.length}`, par ? lado : 0, { dentroDe: perna.id, ligado: false });
    }
  }
  if (comPe.length > 1) { // as pernas juntas, num corte só acima de onde elas se encontram
    const q = corteDoQuadril(g, Math.max(...pernas.map((x) => x.junta)), Math.min(camada(miolo) - 1, Math.max(...pernas.map((x) => x.junta)) + Math.ceil(0.12 * altura)), comPe[0].ponta, miolo);
    if (q) novo(q, 'quadril', 'Quadril (pernas juntas)', 0, { ligado: false });
  }
  if (pernas.length < 2) avisos.push({ tipo: 'pernas', texto: 'Não achei duas pernas separadas: estão juntas, coladas ou presas numa base. Ficam com o corpo.' });
  else if (comPe.length < pernas.length) avisos.push({ tipo: 'pernas', texto: `Não achei um corte reto que solte ${pernas.length - comPe.length === 1 ? 'uma das pernas' : 'as pernas'}.` });
  await passo(0.8);
  // 3. a cabeça: o galho que sobe do meio do tronco
  const galhos = pontas(g, D, { comprimentoMin: GALHO_MIN * altura });
  const meioDoTronco = dot(cm, lateral), meia = meiaLargura(g, cm, lateral, F[miolo]);
  const candidatos = [];
  for (const x of galhos) {
    if (ocupado[x.ponta]) continue;
    const c = cortarGalho(g, D, x.ponta, miolo, (i) => D[i] <= x.nasce + 1e-3);
    if (!c) { candidatos.push({ ...x, preso: true }); continue; }
    candidatos.push({ ...x, corte: { ...c, ponta: x.ponta }, desvio: (dot(c.origem, lateral) - meioDoTronco) / meia });
    await passo(0.85);
  }
  const bons = candidatos.filter((x) => x.corte);
  const cabeca = bons.filter((x) => x.corte.normal[2] > 0.5 && Math.abs(x.desvio) < 0.55 && x.corte.origem[2] > cm[2]).sort((a, b) => b.corte.volume - a.corte.volume)[0];
  if (cabeca) { novo(cabeca.corte, 'cabeca', 'Cabeça', 0); ocupar(cabeca.corte); }
  // 4. os braços (o maior de cada lado), as mãos, e o que sobrar
  const acimaDas = pernas.length ? Math.max(...pernas.map((x) => x.junta)) : z[0];
  const resto = bons.filter((x) => x !== cabeca).sort((a, b) => b.corte.volume - a.corte.volume), temBraco = new Set();
  for (const x of resto) {
    if (ocupado[x.ponta]) continue;
    const c = x.corte, lado = Math.sign(x.desvio) || 1;
    if (cruza(c.lado, ocupado)) continue;
    const braco = Math.abs(x.desvio) >= 0.35 && !temBraco.has(lado) && camada(celulaPerto(g, c.origem)) > acimaDas;
    if (braco) {
      temBraco.add(lado);
      const b = novo(c, 'braco', `Braço ${nomeDoLado(lado)}o`, lado), m = cortarPonta(g, c, c.ponta, miolo);
      dobrar(c, c.ponta, 'antebraco', `Antebraço ${nomeDoLado(lado)}o`, lado, b.id);
      ocupar(c);
      if (m) novo({ ...m, ponta: c.ponta }, 'mao', `Mão ${nomeDoLado(lado)}a`, lado, { dentroDe: b.id, ligado: false });
    } else {
      ocupar(c);
      novo(c, 'parte', `Parte ${cortes.filter((y) => y.tipo === 'parte').length + 1}`, 0, { ligado: false });
    }
  }
  const faltam = [1, -1].filter((s) => !temBraco.has(s));
  if (faltam.length) {
    avisos.push({ tipo: 'bracos', texto: `Não achei ${faltam.length === 2 ? 'os braços' : `o braço ${nomeDoLado(faltam[0])}o`}: se ${faltam.length === 2 ? 'estão colados' : 'está colado'} no corpo (mão no bolso, na cintura), um corte reto não solta. Fica${faltam.length === 2 ? 'm' : ''} com o corpo; para soltar mesmo assim, marque à mão.` });
  }
  if (altura * g.h < 0.6 * Math.max(largo[0], largo[1])) avisos.push({ tipo: 'deitado', texto: 'O boneco parece deitado. Para o app achar as partes, ponha ele de pé antes.' });
  await passo(0.95);
  const r = {
    objeto, nome: malha.objetos[objeto].nome, tronco: miolo, corpo: cabeca ? 'Tronco' : 'Corpo', lateral, avisos,
    grade: { h: g.h, o: g.o, nx: g.nx, ny: g.ny, nz: g.nz, cel: g.cel },
    cortes: cortes.map(({ volume, ...c }) => c), dobras,
  };
  return r;
}

/** O corte deitado mais estreito entre as camadas z0 e z1 que solta as pernas juntas. */
function corteDoQuadril(g, z0, z1, ponta, tronco) {
  const normal = [0, 0, -1], cand = [];
  for (let z = z0 + 1; z <= z1; z++) {
    const s = [0, 0, 0];
    for (let i = 0; i < g.N; i++) { if (Math.floor(g.cel[i] / g.nxy) !== z) continue; const c = centroDaCelula(g, i); s[0] += c[0]; s[1] += c[1]; s[2]++; }
    if (!s[2]) continue;
    const origem = [s[0] / s[2], s[1] / s[2], g.o[2] + (z + 0.5) * g.h], f = fatiaEm(g, origem, normal, celulaPerto(g, origem));
    if (f) cand.push({ origem: f.centro, normal, area: f.area, fatia: f });
  }
  cand.sort((a, b) => a.area - b.area);
  for (const c of cand.slice(0, 3)) { const l = ladoDaPonta(g, c.fatia, c.origem, normal, ponta, tronco); if (l) return { ...c, ...l, ponta }; }
  return null;
}

/** O meio da perna, duas camadas abaixo de onde ela se junta à outra. */
function meioDaPerna(g, p) {
  const z = p.junta - 2, visto = new Uint8Array(g.N), pilha = [p.ponta], s = [0, 0, 0, 0];
  visto[p.ponta] = 1;
  while (pilha.length) {
    const i = pilha.pop(), k = Math.floor(g.cel[i] / g.nxy);
    if (k === z) { const c = centroDaCelula(g, i); for (let e = 0; e < 3; e++) s[e] += c[e]; s[3]++; }
    for (const d of g.desl) { const j = g.id[g.cel[i] + d]; if (j >= 0 && !visto[j] && Math.floor(g.cel[j] / g.nxy) < p.junta) { visto[j] = 1; pilha.push(j); } }
  }
  if (!s[3]) return centroDaCelula(g, p.ponta);
  // na célula cheia mais perto do meio, na mesma camada
  const c = [s[0] / s[3], s[1] / s[3], g.o[2] + (z + 0.5) * g.h];
  return [...centroDaCelula(g, celulaPerto(g, c)).slice(0, 2), c[2]];
}

/** Largura, profundidade e altura (mm). */
function medidas(g) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < g.N; i++) { const c = centroDaCelula(g, i); for (let e = 0; e < 3; e++) { if (c[e] < lo[e]) lo[e] = c[e]; if (c[e] > hi[e]) hi[e] = c[e]; } }
  return [0, 1, 2].map((e) => hi[e] - lo[e] + g.h);
}

/** Meia largura do tronco na altura do miolo, para os lados (mm). */
function meiaLargura(g, cm, lateral, fundo) {
  const f = fatiaEm(g, cm, [0, 0, 1], celulaPerto(g, cm));
  let m = fundo * g.h;
  if (f) for (const i of f.celulas) m = Math.max(m, Math.min(1.6 * fundo * g.h, Math.abs(dot(centroDaCelula(g, i), lateral) - dot(cm, lateral))));
  return m;
}

const cruza = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) if (a[i] && b[i]) n++; return n > 20; };
