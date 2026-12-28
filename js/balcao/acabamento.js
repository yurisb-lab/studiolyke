// Acabamento das letras do Balcão (etapa 4.7a), para o chaveiro e os produtos de letra.
//
//   beirada macia   a quina de cima vira uma curva: extrudarMacio
//   miolo aberto    o buraco do "a", do "o", do "B"… atravessa a base: miolosAbertos
//   brilho          um risquinho e um pingo cortados na letra, lá em cima, à esquerda. O corte
//                   vai até a base e mostra a cor dela: não pede troca de filamento a mais
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import {
  inflar, aliviar, subtrair, intersecao, unir, semFuros, separar, area, caixa, retangulo, circulo, riscoGrosso, poligonosParaExtrudar, ESCALA,
} from '../base/formas2d.js';
import { extrudar } from '../base/extrudar.js';
import { empilhar, recuoQueCabe } from '../base/camadas.js';

// ---------------------------------------------------------------------------
// beirada macia

/** O raio da beirada para letras com "alto" mm (as camadas têm 0,16 mm). */
export const raioMacio = (alto) => Math.min(1.2, alto * 0.7);
export const RAIO_BASE = 0.6; // mm: a beirada da base, longe do que fica em cima dela

/**
 * Extruda a forma de z0 a z1 com a quina de cima arredondada. cortes: buracos que descem retos
 * até z0 (o brilho). Forma fina demais para a curva: a curva diminui, até sair reta. Devolve
 * quantos triângulos entraram.
 */
export function extrudarMacio(montagem, forma, z0, z1, raio, cortes = []) {
  const inteira = () => extrudar(montagem, poligonosParaExtrudar(cortes.length ? subtrair(forma, cortes) : forma), z0, z1);
  if (!forma.length || !(z1 > z0)) return 0;
  if (!(raio >= 0.15)) return inteira();
  // 2 µm a menos: onde o contorno encosta nele mesmo num ponto só, abre uma frestinha que não se vê
  const lisa = inflar(aliviar(forma), -0.002);
  const r = recuoQueCabe(lisa, Math.min(raio, (z1 - z0) * 0.9));
  if (r < 0.15) return inteira();
  // três degraus de 30° (a curva erra no máximo 0,04 mm) e contornos com menos pontos: um lote de
  // 60 nomes tem de caber na memória do PC
  const n = 3, erro = Math.min(0.02, r * 0.03), niveis = [];
  let atual = aliviar(lisa, erro), antes = 0;
  for (let i = 0; i <= n; i++) {
    const a = ((i / n) * Math.PI) / 2, s = r * (1 - Math.cos(a));
    if (i) atual = aliviar(inflar(atual, antes - s, { erro: 0.03 }), erro);
    antes = s;
    if (!atual.length) break;
    // o corte abre 0,02 mm por degrau: os contornos dele não podem ficar um em cima do outro
    const f = cortes.length ? subtrair(atual, inflar(cortes, 0.02 * i)) : atual;
    if (!i) niveis.push({ forma: f, z: z0 });
    niveis.push({ forma: f, z: z1 - r + r * Math.sin(a) });
  }
  return empilhar(montagem, niveis);
}

// ---------------------------------------------------------------------------
// miolo aberto

/** Os buracos fechados da forma (o de dentro do "a", os dois do "B"…), cada um uma forma. */
export const miolosDaForma = (forma) => separar(subtrair(semFuros(forma), forma));

const BURACO_MINIMO = 1.2; // mm: menor que isso o bico fecha
const BEIRADINHAS = [1.1, 0.6, 0]; // mm de base aparecendo em volta do buraco: a maior que couber

/** O que cortar da base para o miolo das letras ficar aberto. */
export function miolosAbertos(letras) {
  const abertos = [];
  for (const m of miolosDaForma(letras)) {
    for (const beira of BEIRADINHAS) {
      const b = inflar(m, -beira);
      if (!inflar(b, -BURACO_MINIMO / 2).length) continue;
      abertos.push(b);
      break;
    }
  }
  return abertos.length ? unir(...abertos) : [];
}

// ---------------------------------------------------------------------------
// brilho

const MEIO_RISCO = 0.42; // mm: meia largura do risquinho (duas linhas do bico de 0,4)
const PAREDE_BRILHO = 0.7; // mm de letra que sobra em volta do risquinho
const LETRA_OU_NUMERO = /[\p{L}\p{N}]/u;

/** Um pedaço do contorno, de "de" até "ate" mm a partir do ponto i0, andando no sentido dado. */
function andar(anel, i0, sentido, de, ate) {
  const n = anel.length, pontos = [];
  let t = 0, i = i0;
  for (let k = 0; k < n && t <= ate; k++) {
    const j = (i + sentido + n) % n, a = anel[i], b = anel[j], d = Math.hypot(b.x - a.x, b.y - a.y) / ESCALA;
    const passos = Math.max(1, Math.ceil(d / 0.25));
    for (let q = 0; q < passos; q++) {
      const v = t + (d * q) / passos;
      if (v >= de && v <= ate) pontos.push([(a.x + ((b.x - a.x) * q) / passos) / ESCALA, (a.y + ((b.y - a.y) * q) / passos) / ESCALA]);
    }
    t += d;
    i = j;
  }
  return pontos;
}

/**
 * O brilho das letras: { forma, recuo, sem }. lugares: [{ x0, x1, letra }], a faixa de cada letra
 * (como os "glifos" do textoEmForma). altura: a das maiúsculas. recuo: mm livres da beirada até o
 * risquinho (a beirada macia tem de caber aí). sem: quantas letras são finas demais para ele.
 */
export function brilhoDasLetras(letras, lugares, altura) {
  const k = Math.min(2.4, Math.max(0.75, altura / 17)), meio = MEIO_RISCO * Math.max(1, Math.min(1.8, k));
  const riscos = [];
  let recuo = Infinity, sem = 0;
  const voltas = [1, 0.85, 0.7, 0.58].map((f) => Math.max(meio + PAREDE_BRILHO, 2.1 * k * f)).map((d) => ({ d, dentro: inflar(letras, -d) }));
  for (const g of lugares) {
    if (g.tinhaDesenho === false || (g.letra && !LETRA_OU_NUMERO.test(g.letra))) continue;
    const c = caixa(intersecao(letras, retangulo(g.x0, -1e4, g.x1, 1e4)));
    if (!c || c.altura < altura * 0.3) continue;
    let feito = null;
    for (const { d, dentro } of voltas) {
      // o ponto da volta de dentro mais perto do canto de cima, à esquerda
      let perto = null;
      for (const anel of dentro) anel.forEach((q, i) => {
        const x = q.x / ESCALA, y = q.y / ESCALA;
        if (x < g.x0 || x > g.x1) return;
        const longe = Math.hypot(x - c.x0, y - c.y1);
        if (!perto || longe < perto.longe) perto = { longe, anel, i };
      });
      if (!perto || perto.longe > Math.max(c.largura, altura * 0.5)) continue;
      const linha = [...andar(perto.anel, perto.i, -1, 0, 1.6 * k).reverse(), ...andar(perto.anel, perto.i, 1, 0.1, 4.2 * k)];
      const pingo = andar(perto.anel, perto.i, 1, 4.2 * k + 3 * meio, 1e4)[0];
      if (linha.length < 2) continue;
      const dentroDaLetra = (f) => area(subtrair(inflar(f, PAREDE_BRILHO), letras)) < 0.01;
      const risco = riscoGrosso(linha.flat(), 2 * meio, { pontas: 'redonda', cantos: 'redondo' });
      if (!risco.length || !dentroDaLetra(risco)) continue;
      const bola = pingo ? circulo(pingo[0], pingo[1], meio) : [];
      feito = bola.length && dentroDaLetra(bola) && !area(intersecao(inflar(risco, 0.4), bola)) ? unir(risco, bola) : risco;
      recuo = Math.min(recuo, d - meio);
      break;
    }
    if (feito) riscos.push(feito); else sem++;
  }
  return { forma: riscos.length ? semFuros(unir(...riscos)) : [], recuo, sem };
}
