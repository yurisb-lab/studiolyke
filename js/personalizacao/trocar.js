// "Meus arquivos" (4.9b): trocar o nome de uma peça comprada sem mexer no resto.
//
//   preparar(malha, ficha)               uma vez por arquivo: tira as letras velhas (ou tampa o
//                                        rebaixo delas) e mede o espaço que sobra na base
//   personalizar(pronto, receita, fontes) a cada nome: escreve na mesma linha, com a mesma altura,
//                                        grossura e espaço, e devolve a malha nova
//
// Letras soltas e saltadas viram uma parte própria, com o filamento que as velhas tinham; letras
// afundadas são gravadas de novo na base. Nome comprido diminui até caber.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { IMPRESSORA } from '../config.js';
import { aliviar, area, caixa, girar, inflar, intersecao, mover, partesFinas, pecasSoltas, poligonosParaExtrudar, retangulo, semFuros, separar, subtrair, unir, TRACO_MINIMO } from '../base/formas2d.js';
import { letrasDaFonte, fichaDaFonte } from '../base/fontes.js';
import { novaMontagem, extrudar } from '../base/extrudar.js';
import { filamentoDaParte, todasAsPartes, faixasDasPartes } from '../base/projeto.js';
import { noEspacoDaPlaca, origemPlaca, placaDeCadaObjeto } from '../base/placas.js';
import { ESTADO_MAXIMO } from '../base/io/pintura-bambu.js';
import { extrudarMacio, raioMacio } from '../base/beirada-macia.js';
import { distanciaDasCores } from '../base/nomes-das-cores.js';
import { vistaDe, cascas, caixaDosTris, niveis, corte } from './cortes.js';
import { perimetro } from './reconhecer.js';
import { lerBase, baseDoNome } from './base-do-nome.js';
import { solidoDoFuro } from './furo.js';
import { TAMANHO } from './medidas.js';
import { encaixar, escrever } from './fonte-parecida.js';
import { MalhaAberta, tirarRetalho, retalhoNovo, operar, montar, estadoDominante, areasPorEstado, areasNoRetalho, parteEspelhada } from './retalho.js';

const fmt = (x) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const FOLGA_CORTE = 0.04; // mm: o corte das letras velhas passa um pouco delas, para não sobrar casquinha
const MENOR = 0.3; // o nome encolhe no máximo até 30% da altura do original

const normal = (p) => (p.subtipo || 'normal_part') === 'normal_part';
const seguidos = (f) => Uint32Array.from({ length: f.numTriangulos }, (_, i) => f.primeiroTriangulo + i);
const juntar = (l) => { const r = new Uint32Array(l.reduce((s, x) => s + x.length, 0)); let q = 0; for (const x of l) { r.set(x, q); q += x.length; } return r; };
const solidoDe = (forma, z0, z1) => { const m = novaMontagem(); extrudar(m, poligonosParaExtrudar(forma), z0, z1); return { V: m.pos.final(), T: m.tri.final() }; };
const espelha = (a, malha) => { const { parte, objeto } = todasAsPartes(malha)[a]; return parteEspelhada(objeto, parte); };

/** O filamento que se vê nestes triângulos: o da pintura, ou o da parte. */
const filamentoVisto = (malha, tris, { parte, objeto }) => estadoDominante(malha, tris) || filamentoDaParte(parte, objeto);

const ABERTA = 'A malha deste arquivo tem buracos, e não deu para mexer nela com segurança. Abra na Oficina, use Consertar e envie a peça consertada.';

/** Refaz a parte em fatias retas (só para peça de paredes retas com a malha aberta), sem a pintura. */
function refazerEmFatias(P, ix, tris) {
  let retas = 0, toda = 0;
  for (const t of tris) {
    const [a, b, c] = [0, 1, 2].map((k) => ix[t * 3 + k] * 3), u = [0, 1, 2].map((e) => P[b + e] - P[a + e]), v = [0, 1, 2].map((e) => P[c + e] - P[a + e]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], m = Math.hypot(...n);
    toda += m;
    if (Math.abs(n[2]) > 0.999 * m || Math.abs(n[2]) < 0.02 * m) retas += m;
  }
  if (retas < 0.98 * toda) throw new Error(ABERTA);
  const nv = niveis(P, ix, tris), m = novaMontagem();
  for (let i = 0; i + 1 < nv.length; i++) {
    const f = corte(P, ix, tris, nv[i] + (nv[i + 1] - nv[i]) * 0.4137);
    if (f.aberta) throw new Error(ABERTA);
    // fatias vizinhas entram 0,01 mm uma na outra: o fatiador lê uma peça só
    extrudar(m, poligonosParaExtrudar(f), nv[i], nv[i + 1] + (i + 2 < nv.length ? 0.01 : 0));
  }
  return { V: m.pos.final(), T: m.tri.final() };
}

/** Quanto a quina de cima das letras velhas é arredondada (mm; 0 = reta). */
function quinaDe(P, ix, tris, velhas, z0, z1) {
  const alto = z1 - z0, topo = intersecao(corte(P, ix, tris, z1 - Math.min(0.03, alto * 0.02)), inflar(velhas, 0.3));
  const recuo = (area(velhas) - area(topo)) / perimetro(velhas);
  return recuo > 0.08 && area(topo) > 0.2 * area(velhas) ? Math.min(raioMacio(alto), Math.max(0.2, recuo * 1.2)) : 0;
}

/** O vão em que uma letra solta fica encaixada: { ip, zc, zt, folga }, ou null se ela só está apoiada. */
function vaoDaLetra(malha, P, restos, velhas, z0, z1) {
  const ix = malha.indices, z = z0 + Math.min(0.3, (z1 - z0) / 3);
  for (const { ip, tris } of restos) {
    const f = corte(P, ix, tris, z);
    if (!f.length || area(intersecao(f, velhas)) > 0.15 * area(velhas) || area(intersecao(semFuros(f), velhas)) < 0.9 * area(velhas)) continue;
    const vao = subtrair(inflar(velhas, 1), f), folga = (area(vao) - area(velhas)) / perimetro(velhas);
    if (folga > 0.7) continue; // é uma moldura larga em volta, não um encaixe
    const nv = niveis(P, ix, tris), anel = subtrair(inflar(velhas, 1), inflar(velhas, Math.max(0, folga) + 0.1));
    const zc = [...nv].reverse().find((x) => x <= z0 + 0.1) ?? nv[0];
    let j = nv.findIndex((x) => x > zc + 0.05);
    while (j + 1 < nv.length && area(intersecao(corte(P, ix, tris, nv[j] + 0.02), anel)) > 0.5 * area(anel)) j++;
    return { ip, zc, zt: nv[j], folga: Math.min(0.6, Math.max(0, folga)) };
  }
  return null;
}

/** Tampa o rebaixo das letras velhas e guarda as cores do fundo, da parede e do topo. */
function tampar(malha, P, tris, velhas, { ip, zc, zt, folga }) {
  const ix = malha.indices, cheia = aliviar(inflar(velhas, folga + FOLGA_CORTE), 0.01), c = caixa(cheia), fundo = [], parede = [], topo = [];
  for (const t of tris) {
    const v = [0, 1, 2].map((k) => ix[t * 3 + k] * 3), z = v.map((q) => P[q + 2]), z0 = Math.min(...z), z1 = Math.max(...z);
    if (z1 - z0 < 1e-3 && Math.abs(z0 - zt) < 0.02) { topo.push(t); continue; }
    const x = (P[v[0]] + P[v[1]] + P[v[2]]) / 3, y = (P[v[0] + 1] + P[v[1] + 1] + P[v[2] + 1]) / 3;
    if (x < c.x0 || x > c.x1 || y < c.y0 || y > c.y1 || z0 < zc - 0.02 || z1 > zt + 0.02) continue;
    if (z1 - z0 < 1e-3 && Math.abs(z0 - zc) < 0.02) fundo.push(t); else if (z1 - z0 > 1e-3) parede.push(t);
  }
  const cores = { topo: estadoDominante(malha, topo), fundo: fundo.length ? estadoDominante(malha, fundo) : 0, parede: parede.length ? estadoDominante(malha, parede) : 0 };
  const R = operar(malha, tirarRetalho(malha, P, tris), ({ corpo, solido, guardar }) => guardar(corpo.add(solido(solidoDe(cheia, zc, zt), () => cores.topo))), espelha(ip, malha));
  return { R, cores, tris: new Set([...fundo, ...parede]) };
}

/** O lugar do nome: o que está livre na base (sem a beirada e sem os enfeites), ou null se não há base. */
function lugarLivre(face, enfeites, velhas) {
  if (!face.length) return null;
  const dentro = (livre) => area(subtrair(velhas, livre)) < 0.004 * area(velhas);
  for (const beira of [1.5, 1, 0.7, 0.4, 0.2, 0]) for (const longe of [0.8, 0.3, 0]) {
    const livre = subtrair(beira ? inflar(face, -beira) : inflar(face, 0.02), longe ? inflar(enfeites, longe) : enfeites);
    if (dentro(livre)) return livre;
  }
  return null;
}

/**
 * Nome solto na mesa, sem base (o do estojo, que é colado depois): o espaço livre é a placa menos as
 * outras peças dela. Assim o nome não bate nelas, e fica do tamanho que os enfeites deixam na tampa.
 */
function lugarNaMesa(malha, P, itens, velhas, io, z) {
  const placa = placaDeCadaObjeto(malha), minha = placa[io], ix = malha.indices, c = caixa(velhas);
  const vizinhas = itens.filter((x) => x.ip >= 0 && x.tris.length && (minha < 0 || placa[x.io] === minha));
  if (!vizinhas.length) return null;
  const outras = unir(...vizinhas.map((x) => corte(P, ix, x.tris, z)));
  const [ox, oy] = minha >= 0 && noEspacoDaPlaca(malha) ? origemPlaca(minha, malha.placas.length) : [(c.x0 + c.x1 - IMPRESSORA.mesaX) / 2, (c.y0 + c.y1 - IMPRESSORA.mesaY) / 2];
  const mesa = retangulo(ox + 4, oy + 4, ox + IMPRESSORA.mesaX - 4, oy + IMPRESSORA.mesaY - 4);
  for (const longe of [2, 1, 0.5]) { const livre = subtrair(mesa, inflar(outras, longe)); if (area(subtrair(velhas, livre)) < 0.01) return livre; }
  return null;
}

/**
 * Deixa a peça pronta para receber nomes. ficha: { achado, texto, fonte, medida } (guardar.js).
 */
export function preparar(malha, { achado, texto, fonte, medida }) {
  const { lado, z0, z1, tipo } = achado, ix = malha.indices, P = vistaDe(malha.posicoes, lado);
  const partes = todasAsPartes(malha), faixas = faixasDasPartes(malha);
  const velhas = unir(...achado.pedacos.map((p) => p.forma));
  const itens = partes.map(({ parte, indiceObjeto }, ip) => ({ ip, io: indiceObjeto, parte, tris: seguidos(faixas[ip]) }));
  const avisos = [];
  let letras = null, vao = null, quina = 0;
  const partePropria = (de, tris) => ({ ip: -1, io: de.io, parte: { nome: 'Letras', subtipo: 'normal_part', matriz: partes[de.ip].parte.matriz, extrusora: filamentoVisto(malha, tris, partes[de.ip]), config: [] }, letras: true });

  if (tipo === 'solta') {
    const corpos = cascas(malha, faixas), quais = achado.pedacos.map((p) => corpos[p.corpo]).filter(Boolean);
    const todas = juntar(quais.map((c) => c.tris)), fora = new Set(todas);
    quina = quinaDe(P, ix, todas, velhas, z0, z1);
    const primeira = Math.min(...quais.map((c) => c.parte));
    for (const it of itens) if (quais.some((c) => c.parte === it.ip)) it.tris = it.tris.filter((t) => !fora.has(t));
    const it = itens[primeira];
    letras = partePropria(it, todas);
    if (!it.tris.length) letras.parte = { ...it.parte, extrusora: letras.parte.extrusora }; // as letras já eram uma parte
    itens.splice(primeira + 1, 0, letras);
    const restos = itens.filter((x) => x.ip >= 0 && x.tris.length && normal(x.parte));
    vao = vaoDaLetra(malha, P, restos, velhas, z0, z1);
  } else if (tipo === 'saltada') {
    const it = itens[achado.parte], altos = it.tris.filter((t) => [0, 1, 2].every((k) => P[ix[t * 3 + k] * 3 + 2] > z0 - 0.01));
    const c = caixa(velhas), topo = altos.filter((t) => { const v = ix[t * 3] * 3; return P[v] > c.x0 - 0.1 && P[v] < c.x1 + 0.1 && P[v + 1] > c.y0 - 0.1 && P[v + 1] < c.y1 + 0.1 && P[v + 2] > z0 + 0.05; });
    letras = partePropria(it, topo.length ? topo : it.tris);
    quina = quinaDe(P, ix, it.tris, velhas, z0, z1);
    // a letra pode ser mais larga no pé: corta pelo pé, sem encostar no que fica (os enfeites)
    const pe = corte(P, ix, it.tris, z0 + Math.min(0.03, (z1 - z0) * 0.05));
    const pedacos = separar(pe), minhas = pedacos.filter((x) => area(intersecao(x, velhas)) > 0.3 * area(x)), ficam = pedacos.filter((x) => !minhas.includes(x));
    const tirar = subtrair(aliviar(inflar(unir(velhas, ...minhas), FOLGA_CORTE), 0.01), ficam.length ? inflar(unir(...ficam), 0.01) : []);
    const alto = caixaDosTris(P, ix, it.tris).z1 + 1;
    try {
      const chao = it.tris.filter((t) => [0, 1, 2].every((k) => Math.abs(P[ix[t * 3 + k] * 3 + 2] - z0) < 0.02)), cor = estadoDominante(malha, chao.length ? chao : it.tris);
      it.retalho = operar(malha, tirarRetalho(malha, P, it.tris), ({ corpo, solido, guardar }) => guardar(corpo.subtract(solido(solidoDe(tirar, z0, alto), () => cor))), espelha(it.ip, malha));
    } catch (e) {
      if (!(e instanceof MalhaAberta)) throw e;
      const inteira = refazerEmFatias(P, ix, it.tris);
      it.retalho = operar(malha, retalhoNovo(inteira), ({ corpo, solido, guardar }) => guardar(corpo.subtract(solido(solidoDe(tirar, z0, alto)))));
      avisos.push('A malha do arquivo tinha buracos: a base foi refeita, com as mesmas medidas.');
      if (malha.pinturaCor) avisos.push('A pintura da base não pôde ser mantida.');
    }
    itens.splice(achado.parte + 1, 0, letras);
  } else vao = { ip: achado.parte, zc: z0, zt: z1, folga: 0 };

  if (vao) {
    const it = itens.find((x) => x.ip === vao.ip);
    try {
      const t = tampar(malha, P, it.tris, velhas, vao);
      Object.assign(vao, { cheio: t.R, cores: t.cores, tris: t.tris });
    } catch (e) {
      if (!(e instanceof MalhaAberta)) throw e;
      const s = refazerEmFatias(P, ix, it.tris);
      Object.assign(vao, { cores: { topo: 0, fundo: 0, parede: 0 }, cheio: operar(malha, retalhoNovo(s), ({ corpo, solido, guardar }) => guardar(corpo.add(solido(solidoDe(inflar(velhas, vao.folga + FOLGA_CORTE), vao.zc, vao.zt))))) });
      avisos.push('A malha do arquivo tinha buracos: a base foi refeita, com as mesmas medidas.');
    }
  }

  // o espaço livre: a face em que o nome fica, menos os enfeites
  const resto = juntar(itens.filter((x) => x.ip >= 0 && normal(x.parte)).map((x) => x.tris)), largas = inflar(velhas, 0.1);
  let face, enfeites = [];
  if (vao) face = unir(corte(P, ix, resto, vao.zt - 0.05), inflar(velhas, vao.folga + 0.05));
  else {
    face = corte(P, ix, resto, z0 - 0.05);
    if (area(intersecao(face, velhas)) < 0.3 * area(velhas)) face = corte(P, ix, resto, z0 + 0.05);
    if (area(intersecao(face, velhas)) < 0.3 * area(velhas)) face = [];
    enfeites = subtrair(corte(P, ix, resto, z1 - Math.min(0.1, (z1 - z0) / 4)), largas);
  }
  // nome solto na mesa (o do estojo, que é colado depois): a "base" é a primeira peça de outra cor (a tampa)
  const solto = !!letras && !vao && !face.length;
  const outraCor = solto && itens.find((x) => x.ip >= 0 && x.tris.length && normal(x.parte) && filamentoVisto(malha, x.tris, partes[x.ip]) !== letras.parte.extrusora);
  const base = outraCor || itens.find((x) => x.ip === (vao ? vao.ip : achado.parte)) || itens.find((x) => x.ip >= 0 && x.tris.length);
  const io = (letras || base).io, tampa = vao ? { forma: inflar(velhas, vao.folga + 0.05), z0: vao.zc, z1: vao.zt, tris: vao.tris || new Set() } : null;
  // a peça toda em que o nome está: se houver nela algo que não contorna o nome, a base fica igual
  const daBase = itens.filter((x) => x.ip >= 0 && x.tris.length && normal(x.parte)), minhas = daBase.filter((x) => x.io === io);
  const modelo = lerBase((minhas.length ? minhas : daBase).map(({ ip, tris, retalho: R }) => (R
    ? { ip, P: R.V, ix: R.T, tris: seguidos({ primeiroTriangulo: 0, numTriangulos: R.de.length }), areas: (l) => areasNoRetalho(malha, R, l) }
    : { ip, P, ix, tris, areas: (l) => areasPorEstado(malha, l) })), velhas, medida.giro, tampa);
  const livre = lugarLivre(face, enfeites, velhas) || (solto && lado === 'cima' ? lugarNaMesa(malha, P, itens, velhas, io, z0 + (z1 - z0) * 0.4137) : null);
  return {
    malha, lado, z0, z1, tipo, modelo, texto, fonte, medida, itens, letras, vao, quina, avisos, velhas, face,
    livre, io, solto, filLetras: letras ? letras.parte.extrusora : (vao && vao.cores.fundo) || null,
    filBase: base && base.tris.length ? filamentoVisto(malha, base.tris, partes[base.ip]) : null, ipBase: base ? base.ip : -1,
    medidas: new Map([[fonte, medida]]),
  };
}

/** A medida (altura, espaço, grossura) que faz esta fonte escrever o original do mesmo tamanho. */
function medidaDaFonte(pronto, id, fonte) {
  if (!pronto.medidas.has(id)) {
    const { giro } = pronto.medida, r = letrasDaFonte(fonte, pronto.texto).faltam.length ? null : encaixar(girar(pronto.velhas, -giro), pronto.texto, fonte);
    pronto.medidas.set(id, { ...pronto.medida, ...(r || {}) });
  }
  return pronto.medidas.get(id);
}

/** O nome no lugar do antigo, do tamanho que couber: { forma, escala }. */
function porNoLugar(pronto, texto, fonte, medida, pedido, segue) {
  const { giro } = medida, velha = caixa(girar(pronto.velhas, -giro)), crua = escrever(fonte, texto, medida), c = caixa(crua);
  const xm = (velha.x0 + velha.x1) / 2, ym = (velha.y0 + velha.y1) / 2;
  // a mesma linha de base; ao mudar de tamanho, o meio do nome continua no mesmo lugar
  const em = (s, x) => {
    const f = s === 1 ? crua : escrever(fonte, texto, { altura: medida.altura * s, espacamento: medida.espacamento * s, engrossar: medida.engrossar * s }), k = caixa(f);
    return mover(f, x - (k.x0 + k.x1) / 2, ym + (medida.y - ym) * s);
  };
  if (segue) { // a base cresce junto: só a mesa limita
    const borda = 2 * Math.max(...pronto.modelo.camadas.map((q) => q.borda)) + (pronto.modelo.argola ? 2 * pronto.modelo.argola.R : 0);
    const s = Math.min(pedido, (IMPRESSORA.mesaX - 8 - borda) / c.largura);
    return { forma: girar(em(s, xm), giro), escala: s };
  }
  if (!pronto.livre) {
    // sem base (ou com as letras passando dela): no máximo a largura do que já havia
    const larga = Math.max(velha.largura, pronto.face.length ? caixa(girar(pronto.face, -giro)).largura : IMPRESSORA.mesaX - 10);
    const s = Math.min(pedido, larga / c.largura);
    return { forma: girar(em(s, xm), giro), escala: s };
  }
  const livre = girar(pronto.livre, -giro), cabe = (s, x) => { const f = em(s, x); return area(subtrair(f, livre)) < 0.002 * area(f); };
  const maior = (x) => {
    if (cabe(pedido, x)) return pedido;
    let a = 0, b = pedido;
    for (let i = 0; i < 8; i++) { const m = (a + b) / 2; if (cabe(m, x)) a = m; else b = m; }
    return a;
  };
  let x = xm, s = maior(xm);
  if (s < pedido) { // o espaço livre pode não estar centrado no nome antigo
    const faixa = separar(intersecao(livre, retangulo(velha.x0 - 500, ym - 0.1, velha.x1 + 500, ym + 0.1)))
      .map(caixa).find((q) => q.x0 <= xm && q.x1 >= xm);
    if (faixa) { const x2 = (faixa.x0 + faixa.x1) / 2, s2 = maior(x2); if (s2 > s * 1.15) { x = x2; s = s2; } }
  }
  return { forma: girar(em(Math.max(s, MENOR), x), giro), escala: Math.max(s, MENOR), naoCoube: s < MENOR };
}

/** Troca as partes da base pelas fatias em volta do nome novo. */
function refazerBase({ malha, modelo }, itens, forma) {
  const nova = baseDoNome(modelo, girar(forma, -modelo.giro)), fatias = nova.fatias.map((f) => ({ ...f, forma: girar(f.forma, modelo.giro) }));
  for (const ip of new Set(fatias.map((f) => f.ip))) {
    const [primeira, ...outras] = fatias.filter((f) => f.ip === ip), it = itens.find((x) => x.ip === ip);
    const um = retalhoNovo(solidoDe(primeira.forma, primeira.z0, primeira.z1), primeira.estado);
    it.retalho = outras.length ? operar(malha, um, ({ corpo, solido, guardar }) => outras.reduce((m, f) => guardar(m.add(solido(solidoDe(f.forma, f.z0, f.z1), () => f.estado))), corpo)) : um;
    if (nova.furo && modelo.furo.ip === ip) { // o furo do lápis
      const { estado } = modelo.camadas.find((c) => c.comFuro), lapis = solidoDoFuro(modelo.furo, nova.furo, modelo.giro);
      it.retalho = operar(malha, it.retalho, ({ corpo, solido, guardar }) => guardar(corpo.subtract(solido(lapis, () => estado))));
    }
    it.tris = null;
  }
}

const MARCA = ESTADO_MAXIMO; // cor de mentira do fundo das letras afundadas, até saber a de verdade

/**
 * Trocar os filamentos do arquivo pelos do AMS: a base e as letras vão para os escolhidos, e as
 * outras cores, para o mais parecido. receita.ams: { filamentos, corBase, corLetras } ou nada.
 */
function coresDoAms(pronto, { ams }) {
  if (!ams) return null;
  const { malha, filBase, filLetras, solto } = pronto, lista = ams.filamentos;
  const de = (f) => {
    if (!f || f === filBase) return ams.corBase;
    if (solto && f === filLetras) return ams.corLetras; // as peças que combinam com o nome continuam combinando
    const cor = (malha.filamentos[f - 1] || {}).cor;
    if (!cor) return Math.min(f, lista.length);
    return lista.reduce((m, x, i) => { const d = distanciaDasCores(x.cor.slice(0, 7), cor.slice(0, 7)); return d < m.d ? { d, n: i + 1 } : m; }, { d: Infinity, n: 1 }).n;
  };
  return { ...ams, de };
}

function usarAms(pronto, itens, { de, corBase, corLetras }) {
  const partes = todasAsPartes(pronto.malha), mapa = [];
  for (let e = 1; e < MARCA; e++) mapa[e] = de(e);
  for (const it of itens) {
    if (it.letras) { it.parte = { ...it.parte, extrusora: corLetras }; continue; }
    const fil = de(filamentoDaParte(it.parte, partes[it.ip].objeto));
    it.parte = { ...it.parte, extrusora: fil };
    it.mapa = [...mapa];
    it.mapa[MARCA] = corLetras === corBase ? 0 : corLetras; // (0 = sem pintura: a cor da base)
  }
}

/**
 * A peça com o nome novo. receita: { texto, fonte?, tamanho? (%), ams?, base? } (base:
 * 'fica' = não acompanha o nome). Devolve { malha, avisos, medidas, escala, forma (a das letras),
 * objeto (em qual objeto da malha está o nome) }.
 */
export function personalizar(pronto, receita, fontes) {
  const texto = String(receita.texto || '').replace(/\s+/g, ' ').trim(), id = fontes.has(receita.fonte) ? receita.fonte : pronto.fonte, fonte = fontes.get(id);
  if (!texto) throw new Error('Escreva o nome.');
  if (!fonte) throw new Error('A fonte deste arquivo não carregou. Confira a internet e tente de novo.');
  const { malha, lado, z0, z1, vao, letras } = pronto, avisos = [...pronto.avisos];
  const nomeFonte = fonte.nomeNoApp || fichaDaFonte(id).nome, { faltam } = letrasDaFonte(fonte, texto);
  if (faltam.length) avisos.push(`A fonte ${nomeFonte} não tem: ${faltam.join(' ')}. Escolha outra fonte.`);
  const pedido = Math.min(TAMANHO.max, Math.max(TAMANHO.min, Number(receita.tamanho) || 100)) / 100;
  const segue = !!pronto.modelo && receita.base !== 'fica';
  const { forma, escala, naoCoube } = porNoLugar(pronto, texto, fonte, medidaDaFonte(pronto, id, fonte), pedido, segue);
  if (!forma.length) throw new Error(`A fonte ${nomeFonte} não tem essas letras.`);
  if (naoCoube) avisos.push('O nome é comprido demais para esta peça e passou da beirada.');
  else if (escala < pedido - 0.01) avisos.push(`O nome ficou com ${fmt(escala * 100)}% da altura do original, para caber.`);
  if (partesFinas(forma, TRACO_MINIMO).length) avisos.push(`Há traços com menos de ${fmt(TRACO_MINIMO)} mm: podem falhar na impressão.`);
  if (!segue && !pronto.face.length && pecasSoltas(forma) > pecasSoltas(pronto.velhas)) avisos.push('Não há base embaixo do nome: as letras vão sair soltas.');

  const itens = pronto.itens.map((it) => ({ ...it })), ams = coresDoAms(pronto, receita);
  if (letras) {
    const m = novaMontagem();
    if (pronto.quina) extrudarMacio(m, forma, z0, z1, pronto.quina); else extrudar(m, poligonosParaExtrudar(forma), z0, z1);
    const it = itens.find((x) => x.letras);
    Object.assign(it, { retalho: retalhoNovo({ V: m.pos.final(), T: m.tri.final() }), tris: null });
  }
  if (segue) {
    refazerBase(pronto, itens, forma);
    if (pronto.modelo.pintada) avisos.push('A base do arquivo tem pintura em mais de uma cor: acompanhando o nome, ela sai numa cor só. Para manter a pintura, escolha "Fica igual".');
  }
  if (vao) {
    const { zc, zt, folga, cores } = vao, it = itens.find((x) => x.ip === vao.ip), corte1 = solidoDe(folga ? inflar(forma, folga) : forma, zc, zt + 1);
    const fundo = ams && !letras ? MARCA : cores.fundo, parede = ams && !letras ? MARCA : cores.parede;
    it.retalho = operar(malha, segue ? it.retalho : vao.cheio, ({ corpo, solido, guardar }) => guardar(corpo.subtract(solido(corte1, (z, deitada) => (deitada ? fundo : parede)))), espelha(vao.ip, malha));
    it.tris = null;
  } else for (const it of itens) if (it.retalho) it.tris = null;
  if (ams) usarAms(pronto, itens, ams);
  const trocarNome = (s) => (s && pronto.texto.length > 1 ? s.split(pronto.texto).join(texto) : s);
  for (const it of itens) it.parte = { ...it.parte, nome: trocarNome(it.parte.nome) };
  const nova = montar(ams ? { ...malha, filamentos: ams.filamentos, objetos: malha.objetos.map((o) => ({ ...o, extrusora: ams.de(o.extrusora || 1) })) } : malha, lado, itens);
  for (const o of nova.objetos) o.nome = trocarNome(o.nome);
  const objeto = objetoDoNome(pronto, itens), medidas = medidasDoObjeto(nova, objeto);
  if (Math.min(medidas.largura, medidas.altura) > IMPRESSORA.mesaY || Math.max(medidas.largura, medidas.altura) > IMPRESSORA.mesaX) avisos.push('A peça ficou maior que a mesa da A1.');
  return { malha: nova, avisos, medidas, escala, forma, texto, objeto };
}

/** O número, na malha nova, do objeto em que está o nome. */
const objetoDoNome = (pronto, itens) => [...new Set(itens.filter((x) => (x.tris ? x.tris.length : x.retalho && x.retalho.T.length)).map((x) => x.io))].indexOf(pronto.io);

/** O tamanho da peça em que está o nome (as outras do arquivo não contam). */
function medidasDoObjeto(nova, qual) {
  const o = nova.objetos[qual] || nova.objetos[0];
  const c = caixaDosTris(nova.posicoes, nova.indices, Uint32Array.from({ length: o.numTriangulos }, (_, i) => o.primeiroTriangulo + i));
  return { largura: c.x1 - c.x0, altura: c.y1 - c.y0, espessura: c.z1 - c.z0 };
}
