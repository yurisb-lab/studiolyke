// "Meus arquivos" (4.9c): a base que contorna o nome acompanha o nome novo.
//
//   lerBase(…)      olha cada fatia da base: é o contorno das letras velhas, a uma distância fixa
//                   da borda? E a argola, onde está? Se a conta reproduz a peça, devolve o modelo
//   baseDoNome(…)   as mesmas fatias, com a mesma borda e a mesma argola, em volta de outras letras
//                   (e o furo do lápis, quando a base tem um: furo.js)
//
// As formas estão no quadro do texto já desentortado (o nome deitado, da esquerda para a direita).
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { aliviar, area, caixa, circulo, girar, inflar, intersecao, semFuros, separar, subtrair, unir } from '../base/formas2d.js';
import { ligar } from '../base/ligar.js';
import { niveis, corte } from './cortes.js';
import { acharFuro, furosRedondos, formaDaLuva, lerLuva, lugarDoFuro, lugarNoArquivo, vaoDoFuro } from './furo.js';

const IGUAL = 0.93; // quanto a conta tem de cobrir a peça de verdade (0 a 1)
const FECHOS = [0, 0.5, 1, 1.5, 2, 3, 4, 6, 9, 13]; // mm: quanto as reentrâncias entre as letras são preenchidas
const PASSO = 0.2; // mm: borda inclinada ou arredondada vira degraus desta altura
const MAX_CAMADAS = 30;
const RASCUNHO = 0.03; // mm: erro das curvas enquanto só mede

/** O contorno a "borda" mm das letras, com as reentrâncias preenchidas. */
export function contornar(letras, borda, fecho, cheia, erro = undefined) {
  const f = fecho ? inflar(inflar(letras, borda + fecho, { erro }), -fecho, { erro }) : inflar(letras, borda, { erro });
  return cheia ? semFuros(f) : f;
}

const semelhanca = (a, b) => { const c = area(intersecao(a, b)); return c / (area(a) + area(b) - c || 1); };

/** Os furos redondos fora das letras: [{ x, y, r }]. */
function furosForaDasLetras(S, letras) {
  const L = semFuros(letras);
  return furosRedondos(S).filter((f) => area(intersecao(circulo(f.x, f.y, f.r), L)) < 0.05 * Math.PI * f.r * f.r);
}

/** A borda e o fecho que reproduzem a fatia (sem a argola): { borda, fecho, cheia, luva, nota }. */
function medirBorda(S, letras, argola, furoDeitado) {
  const cheiaS = semFuros(S), aL = area(letras);
  let a = -1, b = 40;
  for (let i = 0; i < 14; i++) { // a maior borda que ainda cabe na fatia
    const m = (a + b) / 2;
    if (area(subtrair(inflar(letras, m, { erro: RASCUNHO }), cheiaS)) < Math.max(0.2, 0.004 * aL)) a = m; else b = m;
  }
  if (a < 0.25) return null;
  const furo = argola ? circulo(argola.x, argola.y, argola.r) : [], aro = argola ? circulo(argola.x, argola.y, argola.R) : [];
  const luva = furoDeitado ? lerLuva(furoDeitado, S, contornar(letras, a, 0, true, RASCUNHO)) : null;
  const extra = luva ? unir(aro, formaDaLuva(furoDeitado, lugarNoArquivo(furoDeitado), luva)) : aro;
  let melhor = null;
  for (const cheia of [true, false]) for (const fecho of FECHOS) {
    const nota = semelhanca(subtrair(unir(contornar(letras, a, fecho, cheia, RASCUNHO), extra), furo), S);
    if (!melhor || nota > melhor.nota + 0.002) melhor = { borda: a, fecho, cheia, luva, nota };
    if (melhor.nota > 0.994) return melhor;
  }
  return melhor;
}

/** O aro em volta do furo: o raio de fora sai do pedaço que passa do contorno das letras. */
function comAro(furo, S, letras) {
  const cheiaS = semFuros(S);
  let a = furo.r, b = furo.r + 12;
  // o maior círculo, com o mesmo centro, que ainda cabe na fatia
  for (let i = 0; i < 12; i++) { const m = (a + b) / 2, c = circulo(furo.x, furo.y, m); if (area(subtrair(c, cheiaS)) < 0.01 * area(c)) a = m; else b = m; }
  return { ...furo, R: a, longe: distanciaAte(letras, furo) };
}

/** Distância do centro do furo até as letras (mm). */
function distanciaAte(letras, { x, y }) {
  let a = 0, b = 60;
  for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (area(intersecao(circulo(x, y, m), letras)) > 0.01) b = m; else a = m; }
  return a;
}

/**
 * O modelo da base, ou null se ela não acompanha o nome (placa, desenho…).
 * partes: [{ ip, P, ix, tris, areas(tris) }] (os pontos já na vista;
 * areas: quanto há de cada pintura); tampa: { forma, z0, z1, tris } o vão das letras afundadas, que conta como cheio.
 */
export function lerBase(partes, velhas, giro, tampa = null) {
  // (para medir, contornos com menos pontos bastam: erram no máximo 0,03 mm)
  const letras = aliviar(girar(velhas, -giro), 0.03), camadas = [], pedidas = [], furo = acharFuro(partes, giro);
  let pintada = false;
  for (const parte of partes) {
    const { P, ix, tris } = parte;
    const nv = niveis(P, ix, tris);
    for (let i = 0; i + 1 < nv.length; i++) {
      const [za, zb] = [nv[i], nv[i + 1]], perto = Math.min(0.02, (zb - za) * 0.05);
      const pe = corte(P, ix, tris, za + perto), topo = corte(P, ix, tris, zb - perto);
      const n = semelhanca(pe, topo) > 0.985 ? 1 : Math.min(12, Math.max(2, Math.ceil((zb - za) / PASSO)));
      for (let k = 0; k < n; k++) pedidas.push({ ...parte, z0: za + ((zb - za) * k) / n, z1: za + ((zb - za) * (k + 1)) / n });
      if (pedidas.length > MAX_CAMADAS) return null;
    }
  }
  for (const { ip, P, ix, tris, areas, z0, z1 } of pedidas) {
    let onde = z0 + (z1 - z0) * 0.4137;
    const comFuro = !!furo && furo.ip === ip && z1 > furo.z - furo.r && z0 < furo.z + furo.r;
    if (comFuro) { // olha a fatia abaixo (ou acima) do furo do lápis, onde a base está inteira
      const [a, b] = [[z0, furo.z - furo.r], [furo.z + furo.r, z1]].sort((x, y) => (y[1] - y[0]) - (x[1] - x[0]))[0];
      if (b - a < 0.2) return null;
      onde = (a + b) / 2;
    }
    let S = corte(P, ix, tris, onde);
    if (S.aberta) return null;
    if (tampa && z1 > tampa.z0 + 0.01 && z0 < tampa.z1 - 0.01) S = unir(S, tampa.forma);
    if (area(S) < 0.05) continue;
    S = aliviar(girar(S, -giro), 0.03);
    // o meio tem de ser a mesma fatia, só com o vão do furo a menos
    if (comFuro && furo.z > z0 && furo.z < z1 && semelhanca(girar(corte(P, ix, tris, furo.z), -giro), subtrair(S, vaoDoFuro(furo))) < IGUAL) return null;
    const furos = furosForaDasLetras(S, letras);
    let melhor = null;
    for (const argola of [...furos.map((f) => comAro(f, S, letras)), null]) {
      const m = medirBorda(S, letras, argola, comFuro ? furo : null);
      if (m && (!melhor || m.nota > melhor.nota + (argola ? 0 : 0.002))) melhor = { ...m, argola };
    }
    if (!melhor || melhor.nota < IGUAL) return null;
    // o que se vê desta fatia: as paredes que passam por ela e o topo
    const dela = tris.filter((t) => {
      if (tampa && tampa.tris.has(t)) return false; // (o rebaixo das letras tem as cores dele)
      const z = [0, 1, 2].map((k) => P[ix[t * 3 + k] * 3 + 2]), a = Math.min(...z), b = Math.max(...z);
      return b - a < 0.01 ? Math.abs(b - z1) < 0.02 : a < z1 - 0.02 && b > z0 + 0.02;
    });
    const cores = areas(dela.length ? dela : tris), maior = Math.max(...cores);
    if (maior < 0.9 * cores.reduce((x, y) => x + y, 0)) pintada = true;
    camadas.push({ ip, z0, z1, borda: melhor.borda, fecho: melhor.fecho, cheia: melhor.cheia, argola: melhor.argola, luva: melhor.luva, comFuro, nota: melhor.nota, estado: cores.indexOf(maior) });
  }
  if (!camadas.length) return null;
  // a argola que manda: a da camada com o aro maior
  const guia = camadas.filter((c) => c.argola).sort((a, b) => b.argola.R - a.argola.R)[0] || null;
  let argola = null;
  if (guia) {
    const { x, y, R } = guia.argola, c = caixa(letras), lados = { esquerda: c.x0 - x, direita: x - c.x1, baixo: c.y0 - y, cima: y - c.y1 };
    const lado = Object.keys(lados).reduce((m, k) => (lados[k] > lados[m] ? k : m));
    const dentro = area(intersecao(circulo(x, y, R), contornar(letras, guia.borda, guia.fecho, true)));
    argola = { x, y, R, r: guia.argola.r, lado, dentro, longe: guia.argola.longe, fx: (x - c.x0) / c.largura, camada: guia };
  }
  return { camadas, argola, furo, velhas: letras, giro, pintada };
}

/** Onde a argola fica no nome novo: vem de fora e para quando entra na base tanto quanto antes. */
function lugarDaArgola(a, base, letras) {
  const c = caixa(base), l = caixa(letras), deLado = a.lado === 'esquerda' || a.lado === 'direita';
  const sinal = a.lado === 'esquerda' || a.lado === 'baixo' ? 1 : -1;
  const outro = deLado ? Math.min(c.y1 - a.R * 0.5, Math.max(c.y0 + a.R * 0.5, a.y)) : l.x0 + a.fx * l.largura;
  const de = { esquerda: c.x0 - a.R, direita: c.x1 + a.R, baixo: c.y0 - a.R, cima: c.y1 + a.R }[a.lado];
  const em = (t) => (deLado ? { x: de + sinal * t, y: outro } : { x: outro, y: de + sinal * t });
  const alvo = Math.min(a.dentro, 0.97 * Math.PI * a.R * a.R);
  const passo = 0.2, fim = deLado ? c.largura : c.altura;
  let boa = em(a.R);
  for (let t = 0; t <= fim + a.R; t += passo) {
    const p = em(t);
    // o furo nunca chega nas letras mais do que chegava
    if (area(intersecao(circulo(p.x, p.y, Math.min(a.longe, a.r + 1.2)), letras)) > 0.01) break;
    boa = p;
    if (area(intersecao(circulo(p.x, p.y, a.R), base)) >= alvo) break;
  }
  return { dx: boa.x - a.x, dy: boa.y - a.y };
}

/**
 * As fatias da base em volta das letras novas (no quadro desentortado):
 * { fatias: [{ ip, z0, z1, forma, estado }], furo } (furo: o lugar do furo do lápis, ou null).
 */
export function baseDoNome(modelo, letras) {
  const { camadas, argola, furo } = modelo;
  // letras afastadas (ou um espaço): preenche mais, e em último caso liga por barrinhas
  const inteira = (c) => {
    let f = contornar(letras, c.borda, c.fecho, c.cheia);
    const pecas = separar(contornar(modelo.velhas, c.borda, c.fecho, c.cheia)).length;
    for (const mais of [2, 4, 8]) { if (separar(f).length <= pecas) return f; f = contornar(letras, c.borda, c.fecho + mais, c.cheia); }
    return separar(f).length <= pecas ? f : unir(f, ligar(f, { largura: Math.max(4, 2 * c.borda) }));
  };
  const formas = camadas.map(inteira);
  const vai = argola ? lugarDaArgola(argola, formas[camadas.indexOf(argola.camada)], letras) : null;
  const guia = furo && camadas.findIndex((c) => c.comFuro), luva = furo && camadas[guia].luva;
  const lugar = furo ? lugarDoFuro(furo, luva, formas[guia], modelo.velhas, letras) : null;
  const fatias = camadas.map((c, i) => {
    let forma = formas[i];
    if (c.comFuro) {
      if (c.luva) forma = unir(forma, formaDaLuva(furo, lugar, c.luva));
      if (area(subtrair(lugar.reforco, forma)) > 0.3) forma = unir(forma, lugar.reforco);
    }
    if (c.argola) {
      const x = c.argola.x + vai.dx, y = c.argola.y + vai.dy;
      forma = subtrair(unir(forma, circulo(x, y, c.argola.R)), circulo(x, y, c.argola.r));
    }
    return { ip: c.ip, z0: c.z0, z1: c.z1, forma, estado: c.estado };
  });
  return { fatias, furo: lugar };
}
