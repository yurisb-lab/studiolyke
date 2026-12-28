// Extrusão com a quina de cima arredondada ("beirada macia", etapa 4.7a). Serve às letras do
// Balcão e às peças da Personalização. Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { inflar, aliviar, subtrair, poligonosParaExtrudar } from './formas2d.js';
import { extrudar } from './extrudar.js';
import { empilhar, recuoQueCabe } from './camadas.js';

/** O raio da beirada para letras com "alto" mm (as camadas têm 0,16 mm). */
export const raioMacio = (alto) => Math.min(1.2, alto * 0.7);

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
