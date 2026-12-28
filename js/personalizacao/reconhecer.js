// "Meus arquivos" (4.9a): achar onde está o texto numa peça que veio pronta.
//
// O texto pode estar de três jeitos:
//   solta      cada letra (ou o nome cursivo inteiro) é um corpo à parte: dá para tirar e pôr outro
//   saltada    as letras sobem da base e são uma malha só com ela
//   afundada   as letras são um rebaixo na base
// Cada lugar possível vira um "achado", com uma nota de quanto parece texto. Quem confirma é o
// Yuri: ele vê o desenho com as letras pintadas e toca no que sobrou ou faltou.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { area, caixa, girar, inflar, intersecao, separar, semFuros, subtrair, unir, ESCALA } from '../base/formas2d.js';
import { faixasDasPartes, todasAsPartes } from '../base/projeto.js';
import { LADOS, vistaDe, areaDosLados, cascas, caixaDosTris, niveis, corte } from './cortes.js';

const MAX_ACHADOS = 8;
const MAX_CASCAS = 600; // mais corpos soltos que isso não é um nome (é uma malha quebrada)
const PEDACO_MINIMO = 0.25; // mm²: menor que isso é sobra
const NOTA_MINIMA = 0.1;
const RELEVO_MINIMO = 0.15; // mm: mais baixo que isso não é letra

/** Comprimento de todos os contornos (mm). */
export function perimetro(forma) {
  let s = 0;
  for (const p of forma) for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += Math.hypot(p[i].x - p[j].x, p[i].y - p[j].y);
  return s / ESCALA;
}

const quaseVazia = (f, mm2 = 0.05) => !f.length || area(f) < mm2;
const dentroDe = (a, b, folga = 0.05) => quaseVazia(subtrair(a, inflar(b, folga)), Math.max(0.05, 0.02 * area(a)));

/**
 * Quanto a escrita está inclinada (graus, de -45 a 45): o giro que deixa a caixa do texto
 * menor. Quase reto conta como reto. Texto em pé (de lado no chaveiro) dá ±90 somado.
 */
export function inclinacao(forma) {
  const areaEm = (g) => { const c = caixa(girar(forma, -g)); return c ? c.largura * c.altura : Infinity; };
  const reta = areaEm(0);
  let melhor = 0, a = reta;
  for (let g = -44; g <= 45; g += 2) { const x = areaEm(g); if (x < a) { a = x; melhor = g; } }
  for (const passo of [1, 0.5]) for (const g of [melhor - passo, melhor + passo]) { const x = areaEm(g); if (x < a) { a = x; melhor = g; } }
  // letras têm pernas e acentos: uma diferença pequena não quer dizer que está torto
  return a > reta * 0.9 || Math.abs(melhor) < 2 ? 0 : melhor;
}

/** Em que linha está cada pedaço, com o texto já desentortado: { angulo, linha: [índices] }. */
export function linhaDoTexto(formas) {
  const toda = unir(...formas);
  let angulo = inclinacao(toda);
  const reta = caixa(girar(toda, -angulo));
  if (formas.length >= 2 && reta.altura > 1.3 * reta.largura) angulo += angulo > 0 ? -90 : 90;
  const cs = formas.map((f) => caixa(girar(f, -angulo)));
  // linhas: pedaços que dividem a mesma altura (os maiores mandam; pingo e acento entram depois)
  const maior = Math.max(...cs.map((c) => c.altura));
  const grandes = cs.map((c, i) => i).filter((i) => cs[i].altura >= 0.5 * maior).sort((a, b) => cs[b].altura - cs[a].altura);
  const linhas = [];
  for (const i of grandes) {
    const c = cs[i];
    const l = linhas.find((x) => Math.min(x.y1, c.y1) - Math.max(x.y0, c.y0) > 0.5 * Math.min(c.altura, x.y1 - x.y0));
    if (l) { l.quais.push(i); l.area += area(formas[i]); } else linhas.push({ y0: c.y0, y1: c.y1, quais: [i], area: area(formas[i]) });
  }
  linhas.sort((a, b) => b.area - a.area);
  const l = linhas[0], quais = new Set(l.quais), alto = l.y1 - l.y0;
  const x0 = Math.min(...l.quais.map((i) => cs[i].x0)), x1 = Math.max(...l.quais.map((i) => cs[i].x1));
  cs.forEach((c, i) => { // pingos e acentos: pequenos, perto da linha e em cima de alguma letra
    if (quais.has(i) || linhas.some((x) => x !== l && x.quais.includes(i))) return;
    const naLinha = Math.min(c.y1, l.y1) - Math.max(c.y0, l.y0) > 0.5 * c.altura, folga = naLinha ? alto : 0;
    if ((c.x0 + c.x1) / 2 > x0 - folga && (c.x0 + c.x1) / 2 < x1 + folga && c.y0 < l.y1 + 0.35 * alto && c.y1 > l.y0 - 0.35 * alto) quais.add(i);
  });
  return { angulo, linha: [...quais].sort((a, b) => cs[a].x0 - cs[b].x0) };
}

/** De 0 a 1: quanto estes pedaços parecem um nome escrito. */
function notaDeTexto(formas, angulo) {
  const cs = formas.map((f) => caixa(girar(f, -angulo)));
  const h = Math.max(...cs.map((c) => c.altura));
  const letras = formas.map((f, i) => i).filter((i) => cs[i].altura >= 0.4 * h);
  const n = letras.length;
  if (h < 1.5) return 0;
  const c = caixa(girar(unir(...formas), -angulo)), proporcao = c.largura / c.altura;
  let nota = n >= 2 ? Math.min(1, 0.6 + 0.1 * n) : 0.5;
  // letra é cheia de curvas e reentrâncias; círculo e retângulo não
  const cheia = letras.reduce((s, i) => s + Math.min(1, (4 * Math.PI * area(formas[i])) / perimetro(formas[i]) ** 2), 0) / n;
  nota *= cheia <= 0.4 ? 1 : Math.max(0.15, 1 - (cheia - 0.4) * 2.2);
  // o traço é bem mais fino que a altura
  const traco = (2 * formas.reduce((s, f) => s + area(f), 0)) / formas.reduce((s, f) => s + perimetro(f), 0) / h;
  nota *= traco > 0.03 && traco < 0.4 ? 1 : 0.3;
  if (n >= 2) nota *= proporcao >= 1.1 ? 1 : 0.5; else nota *= proporcao >= 1.4 ? 1 : 0.35;
  if (h < 3) nota *= 0.5;
  if (n > 25) nota *= 0.3;
  return nota;
}

/** Tira o que não é letra: molduras (que têm as outras dentro) e sobras. */
function soLetras(pedacos) {
  const bons = pedacos.filter((p) => area(p.forma) >= PEDACO_MINIMO);
  if (bons.length < 2) return bons;
  return bons.filter((p) => {
    const cheio = semFuros(p.forma), meu = caixa(p.forma);
    if (area(cheio) < area(p.forma) * 1.15) return true;
    const dentro = bons.filter((q) => {
      const c = caixa(q.forma);
      return q !== p && c.x0 > meu.x0 && c.x1 < meu.x1 && c.y0 > meu.y0 && c.y1 < meu.y1 && dentroDe(q.forma, cheio);
    });
    return dentro.length < Math.max(1, (bons.length - 1) / 2);
  });
}

/** Monta o achado: que pedaços são o texto, quanto está torto e a nota. */
function montarAchado(dados, pedacos, bonus) {
  const bons = soLetras(pedacos);
  if (!bons.length || bons.length > 120) return null;
  const formas = bons.map((p) => p.forma), { angulo, linha } = linhaDoTexto(formas);
  const nota = notaDeTexto(linha.map((i) => formas[i]), angulo) * bonus;
  if (nota < NOTA_MINIMA) return null;
  const marcados = new Set(linha);
  return { ...dados, angulo, nota, pedacos: bons.map((p, i) => ({ ...p, marcado: marcados.has(i) })) };
}

/** Tudo o que a peça tem naquele lado, para desenhar o fundo e achar as letras. */
function olharLado(malha, lado, corpos) {
  const P = vistaDe(malha.posicoes, lado), ix = malha.indices;
  const faixas = faixasDasPartes(malha), partes = todasAsPartes(malha);
  const achados = [], sombras = [];
  let topo = -Infinity;
  const quais = faixas.map((f, i) => i).filter((i) => (partes[i].parte.subtipo || 'normal_part') === 'normal_part');

  // 1) corpos soltos com o mesmo chão e o mesmo topo
  const grupos = new Map();
  if (corpos.length <= MAX_CASCAS) corpos.forEach((c, i) => {
    if (c.tris.length < 8 || !quais.includes(c.parte)) return;
    const cx = caixaDosTris(P, ix, c.tris);
    if (cx.z1 - cx.z0 < RELEVO_MINIMO) return;
    const k = `${Math.round(cx.z0 * 10)}_${Math.round(cx.z1 * 10)}`;
    if (!grupos.has(k)) grupos.set(k, { z0: cx.z0, z1: cx.z1, itens: [] });
    grupos.get(k).itens.push({ corpo: i, tris: c.tris });
  });
  for (const g of grupos.values()) {
    const pedacos = g.itens.map((x) => ({ forma: corte(P, ix, x.tris, g.z0 + (g.z1 - g.z0) * 0.4137), corpo: x.corpo })).filter((x) => x.forma.length);
    if (!pedacos.length) continue;
    // letra tem o topo plano (ou quase); a mão de um boneco, não
    const meio = pedacos.reduce((s, x) => s + area(x.forma), 0);
    const alto = g.itens.reduce((s, x) => s + area(corte(P, ix, x.tris, g.z1 - (g.z1 - g.z0) * 0.0317)), 0);
    const a = montarAchado({ tipo: 'solta', lado, z0: g.z0, z1: g.z1, parte: corpos[pedacos[0].corpo].parte }, pedacos, alto > 0.3 * meio ? 1 : 0.4);
    if (a) achados.push(a);
  }

  // 2) degraus de cada parte: o que sobe da base e o que afunda nela
  for (const ip of quais) {
    const f = faixas[ip], tris = new Uint32Array(f.numTriangulos);
    for (let k = 0; k < tris.length; k++) tris[k] = f.primeiroTriangulo + k;
    const nv = niveis(P, ix, tris);
    if (nv.length < 2) continue;
    topo = Math.max(topo, nv[nv.length - 1]);
    // (um corte fora do meio exato: evita cair em cima de pontos da malha)
    const fatias = nv.slice(0, -1).map((z, i) => corte(P, ix, tris, z + (nv[i + 1] - z) * 0.4137));
    sombras.push(...fatias);
    for (let i = 1; i < fatias.length; i++) {
      const cima = fatias[i];
      let baixo = fatias[i - 1];
      if (quaseVazia(baixo) || quaseVazia(cima)) continue;
      // um furo deitado por dentro da base (o do lápis) some com o meio dela: olha logo embaixo das letras
      if (nv[i] - nv[i - 1] > 4 && area(intersecao(cima, baixo)) < 0.8 * area(cima)) baixo = unir(baixo, corte(P, ix, tris, nv[i] - Math.min(0.1, (nv[i] - nv[i - 1]) * 0.05)));
      const ate = (forma, ocupado) => { // até que altura a letra (ou o buraco dela) continua
        let j = i;
        while (j + 1 < fatias.length && (area(intersecao(forma, fatias[j + 1])) > 0.5 * area(forma)) === ocupado && (ocupado || area(intersecao(inflar(forma, 0.6), fatias[j + 1])) > 0.05 * area(forma))) j++;
        return nv[j + 1];
      };
      const sobe = separar(cima).filter((x) => area(intersecao(x, baixo)) > 0.4 * area(x)).map((forma) => ({ forma }));
      const novo = subtrair(cima, inflar(baixo, 0.05));
      if (sobe.length && area(cima) < 0.97 * area(baixo) && area(novo) < 0.3 * area(cima)) {
        const maior = sobe.reduce((a, b) => (area(b.forma) > area(a.forma) ? b : a));
        const a = montarAchado({ tipo: 'saltada', lado, z0: nv[i], z1: ate(maior.forma, true), parte: ip }, sobe, 0.95);
        if (a && a.z1 - a.z0 >= RELEVO_MINIMO) achados.push(a);
      }
      const cheia = semFuros(cima);
      const desce = separar(inflar(inflar(subtrair(intersecao(baixo, cheia), cima), -0.02), 0.02)).map((forma) => ({ forma }));
      if (desce.length) {
        const maior = desce.reduce((a, b) => (area(b.forma) > area(a.forma) ? b : a));
        const exagero = area(maior.forma) > 0.35 * area(baixo) ? 0.3 : 1; // o miolo de uma moldura
        const a = montarAchado({ tipo: 'afundada', lado, z0: nv[i], z1: ate(maior.forma, false), parte: ip }, desce, 0.9 * exagero);
        if (a) achados.push(a);
      }
    }
  }
  const fundo = sombras.length ? unir(...sombras) : [];
  for (const a of achados) { a.fundo = fundo; if (a.z1 < topo - 0.3) a.nota *= 0.85; }
  return achados;
}

export const textoDoAchado = (a) => unir(...a.pedacos.filter((p) => p.marcado).map((p) => p.forma));

/**
 * Os lugares da peça que parecem texto, do mais provável para o menos: [{ tipo, lado, z0, z1,
 * parte, angulo, nota, pedacos: [{ forma, marcado, corpo? }], fundo }]. As alturas e as formas
 * são da vista daquele lado (cortes.js).
 */
export function reconhecer(malha, { aoProgresso = () => {} } = {}) {
  const faixas = faixasDasPartes(malha), corpos = cascas(malha, faixas);
  const lados = areaDosLados(malha), maior = Math.max(...Object.values(lados));
  const quais = Object.keys(LADOS).filter((l) => lados[l] > 0.02 * maior).sort((a, b) => lados[b] - lados[a]);
  let achados = [];
  quais.forEach((lado, i) => {
    aoProgresso(i / quais.length);
    achados.push(...olharLado(malha, lado, corpos));
  });
  const cheios = achados.map((a) => ({ a, forma: textoDoAchado(a) })).map((x) => ({ ...x, cheia: semFuros(x.forma), area: area(x.forma) }));
  // o miolo do "a" e do "o" é o avesso do texto (o fundo que aparece dentro da letra): não é texto
  for (const x of cheios) {
    x.miolo = cheios.some((y) => y.a.lado === x.a.lado && y.a.parte === x.a.parte && y.a.tipo !== x.a.tipo && y.a.tipo !== 'solta' && x.a.tipo !== 'solta'
      && Math.abs(y.a.z0 - x.a.z0) < 0.05 && dentroDe(x.forma, y.cheia, 0.1));
    if (x.miolo) x.a.nota *= 0.2;
  }
  // o contorno em volta de um nome também parece um nome: quem tem outro achado dentro perde
  for (const x of cheios) {
    if (cheios.some((y) => !y.miolo && y !== x && y.a.lado === x.a.lado && y.a.nota > 0.2 && y.area < 0.85 * x.area && y.a.z1 > x.a.z0 + 0.1 && dentroDe(y.forma, x.cheia, 0.1))) x.a.perde = true;
  }
  for (const a of achados) if (a.perde) { a.nota *= 0.4; delete a.perde; }
  // o fundo da peça (texto visto por baixo) e o lado de trás repetem o mesmo texto espelhado
  const preferido = { cima: 1, frente: 1, tras: 0.9, direita: 0.95, esquerda: 0.95, baixo: 0.8 };
  for (const a of achados) a.nota *= preferido[a.lado];
  achados.sort((a, b) => b.nota - a.nota);
  // o mesmo texto achado de dois jeitos (corpo solto e degrau): fica o de nota maior
  const fica = [];
  for (const a of achados) {
    const f = textoDoAchado(a);
    if (!fica.some((b) => b.lado === a.lado && Math.abs(b.z1 - a.z1) < 0.2 && area(intersecao(f, b._f)) > 0.8 * Math.max(area(f), area(b._f)))) fica.push(Object.assign(a, { _f: f }));
  }
  for (const a of fica) delete a._f;
  aoProgresso(1);
  return { achados: fica.slice(0, MAX_ACHADOS), corpos };
}
