// "Meus arquivos" (4.9a): com que fonte o texto do arquivo se parece.
//
// O Yuri escreve o que está lá ("Maria"); cada fonte escreve o mesmo, no mesmo tamanho, com o
// mesmo espaço entre as letras e a mesma grossura, e ganha a que mais cobre o desenho original.
// A medida que sai daqui (altura, linha de base, espaço, grossura, giro) é a que o nome novo usa.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { textoEmForma, area, caixa, girar, inflar, intersecao, mover, aliviar } from '../../base/formas2d.js';
import { letrasDaFonte } from '../../base/fontes.js';
import { perimetro } from './reconhecer.js';

const preso = (x, a, b) => Math.min(b, Math.max(a, x));

/**
 * O texto na medida do arquivo, com a linha de base em y = 0.
 * medida: { altura, espacamento, engrossar } (mm).
 */
export function escrever(fonte, texto, { altura, espacamento = 0, engrossar = 0 }) {
  const t = textoEmForma(fonte, texto, { altura, espacamento });
  return Math.abs(engrossar) > 1e-3 ? inflar(t.forma, engrossar) : t.forma;
}

/**
 * Encaixa o texto escrito nesta fonte em cima do desenho (já desentortado).
 * Devolve { nota (0 a 1: quanto os dois se cobrem), altura, espacamento, engrossar, x, y } — x e y
 * levam o texto escrito (que começa em 0, 0) ao lugar dele — ou null.
 */
export function encaixar(alvo, texto, fonte, medidas = null) {
  const cA = caixa(alvo), aA = medidas ? medidas.area : area(alvo);
  const f0 = textoEmForma(fonte, texto, { altura: 10 }), c0 = caixa(f0.forma);
  if (!c0 || !(c0.altura > 0)) return null;
  const vaos = Math.max(1, f0.glifos.length - 1), H = cA.altura, W = cA.largura;
  let engrossar = 0, altura = 10, espacamento = 0, crua = null;
  for (let volta = 0; volta < 3; volta++) {
    altura = (10 * (H - 2 * engrossar)) / c0.altura;
    espacamento = f0.glifos.length > 1 ? preso((W - 2 * engrossar - (c0.largura * altura) / 10) / vaos, -0.3 * altura, 0.5 * altura) : 0;
    crua = textoEmForma(fonte, texto, { altura, espacamento }).forma;
    engrossar = preso((aA - area(crua)) / perimetro(crua), -0.03 * H, 0.08 * H);
    if (Math.abs(engrossar) < 0.012 * H) { engrossar = 0; if (volta) break; }
  }
  const nova = engrossar ? inflar(crua, engrossar) : crua, c = caixa(nova);
  if (!c) return null;
  const x = (cA.x0 + cA.x1 - c.x0 - c.x1) / 2, y = (cA.y0 + cA.y1 - c.y0 - c.y1) / 2;
  const comum = area(intersecao(alvo, mover(nova, x, y)));
  return { nota: comum / (aA + area(nova) - comum), altura, espacamento, engrossar, x, y };
}

/**
 * As fontes da mais parecida para a menos: [{ id, nota, giro, altura, espacamento, engrossar, x, y }].
 * angulo: o do achado; o texto pode estar de cabeça para baixo, então os dois sentidos são provados.
 * fontes: Map id → Font. As que não têm alguma das letras ficam de fora.
 */
export function fontesParecidas(forma, angulo, texto, fontes, aoProgresso = () => {}) {
  const em360 = (g) => ((g % 360) + 540) % 360 - 180;
  const noAngulo = (g) => { const alvo = aliviar(girar(forma, -g), 0.02); return { giro: em360(g), alvo, medidas: { area: area(alvo) } }; };
  const medir = (id, s) => { const r = encaixar(s.alvo, texto, fontes.get(id), s.medidas); return r && { id, giro: s.giro, ...r }; };
  const melhor = (l) => l.filter(Boolean).reduce((a, b) => (a && a.nota >= b.nota ? a : b), null);
  // a caixa menor engana com letra deitada: se está perto de reto (ou em pé), prova reto também
  const reto = Math.round(angulo / 90) * 90;
  const angulos = [...new Set([angulo, ...(Math.abs(angulo - reto) <= 15 ? [reto] : [])])];
  let sentidos = angulos.flatMap((g) => [g, g + 180]).map(noAngulo);
  const ids = [...fontes.keys()].filter((id) => !letrasDaFonte(fontes.get(id), texto).faltam.length);
  let lista = ids.map((id, i) => { aoProgresso((0.8 * i) / ids.length); return melhor(sentidos.map((s) => medir(id, s))); }).filter(Boolean);
  if (!lista.length) return [];
  // todas no mesmo ângulo: o da mais parecida, acertado aos poucos
  let topo = melhor(lista);
  for (const passo of topo.giro % 90 ? [2, 1, 0.5] : []) for (const lado of [-1, 1]) {
    const r = medir(topo.id, noAngulo(topo.giro + lado * passo));
    if (r && r.nota > topo.nota) topo = r;
  }
  const s = noAngulo(topo.giro);
  lista = lista.map((r) => (r.giro === topo.giro ? r : medir(r.id, s))).filter(Boolean);
  return lista.sort((a, b) => b.nota - a.nota);
}
