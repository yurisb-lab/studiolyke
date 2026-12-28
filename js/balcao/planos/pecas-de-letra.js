// O que os produtos de letra têm em comum (blocos 4.7 e 4.8): a inicial do nome, a letra numa
// peça só, a argola lá em cima e as camadas de beirada macia.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { unir, subtrair, intersecao, inflar, mover, arredondar, circulo, capsula, retangulo, caixa, area, pecasSoltas } from '../../base/formas2d.js';
import { extrudarMacio } from '../acabamento.js';
import { linhaDeTexto } from './letras.js';
import { ErroPlano, ligar, centroDe } from './comum.js';

/** A primeira letra (ou número) do nome, maiúscula: "maria flor" → "M", "Érica" → "É". */
export function inicialDe(texto) {
  const l = Array.from(String(texto || '')).find((c) => /[\p{L}\p{N}]/u.test(c));
  return l ? l.toLocaleUpperCase('pt-BR') : '';
}
/** A letra do pedido: a que foi escrita ou a inicial do nome. */
export const letraDo = (r) => r.letra.trim() || inicialDe(r.texto);

/** A forma com o centro da caixa em (0, 0). */
export const centrar = (forma) => { const { x, y } = centroDe(forma); return mover(forma, -x, -y); };

/** Uma linha de texto centrada em (0, 0); os avisos entram na lista. */
export function linhaCentrada(fontes, grupo, campo, texto, altura, avisos) {
  const l = linhaDeTexto(fontes, grupo, campo, texto, altura);
  if (!l.forma.length) throw new ErroPlano('A fonte escolhida não tem essas letras.');
  avisos.push(...l.avisos);
  return centrar(l.forma);
}

/** Cantos de fora e de dentro arredondados, só se a letra não perder pedaço com isso. */
export function cantosMacios(forma, r) {
  const f = arredondar(forma, r);
  return pecasSoltas(f) === pecasSoltas(forma) && area(f) > 0.94 * area(forma) ? f : forma;
}

/** A letra numa peça só: o acento e o pingo ganham uma ligação. */
export const numaPecaSo = (forma, largura) => (pecasSoltas(forma) > 1 ? unir(forma, ligar(forma, { largura })) : forma);

/**
 * Argola em cima da base: { base, furo: { x, y, r } }. lugar: 0 = ponta esquerda, 0,5 = meio. Vai
 * para o ponto alto mais perto dali (o J e o L têm só um lado alto). so: onde ela pode encostar.
 */
export function porArgola(base, { lugar = 0.3, rf, anel, so = base }) {
  const c = caixa(so), R = rf + anel, x0 = c.x0 + c.largura * lugar;
  const topo = (x) => { const f = caixa(intersecao(so, retangulo(x - R * 0.6, c.y0 - 1, x + R * 0.6, c.y1 + 1))); return f ? f.y1 : -Infinity; };
  let melhor = null;
  for (let i = 0; i <= 40; i++) {
    const x = c.x0 + Math.min(R, c.largura / 2) + (Math.max(0, c.largura - 2 * R) * i) / 40, y = topo(x);
    const nota = Math.abs(x - x0) + 3 * Math.max(0, c.y1 - c.altura * 0.12 - y);
    if (!melhor || nota < melhor.nota) melhor = { x, y, nota };
  }
  const { x, y } = melhor, cy = y + rf * 0.85;
  return { base: subtrair(unir(base, capsula(x, cy, x, y - R, R)), circulo(x, cy, rf)), furo: { x, y: cy, r: rf } };
}

/** Camada com a beirada macia, para o "solidos" do montarPeca. */
export const camadaMacia = (forma, z0, z1, raio, cortes = []) => (m) => (forma && forma.length ? extrudarMacio(m, forma, z0, z1, raio, cortes) : 0);

/**
 * Uma forma centrada em (x, y), do maior tamanho até "alvo" que fica "parede" mm dentro de outra.
 * desenho(T): a forma com T mm. null = não coube nem com 5 mm.
 */
export function maiorDentro(desenho, dentro, x, y, alvo, parede) {
  const livre = inflar(dentro, -parede), cabe = (T) => area(subtrair(mover(desenho(T), x, y), livre)) < 0.02;
  for (let T = alvo; T >= 5; T *= 0.93) if (cabe(T)) return mover(desenho(T), x, y);
  return null;
}
