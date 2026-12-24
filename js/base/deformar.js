// Torcer, afinar e dobrar uma malha inteira (C9c), de baixo para cima: a base não sai do lugar.
//
//   prepararDeformacao(caixa, { torcer, afinar, dobrar, lado }) → { mover(x, y, z, s), passo: [dx, dy, dz], angulo }
//     torcer  graus que o topo gira em relação à base
//     afinar  % do topo em relação à base (100 = igual, 50 = metade, 150 = abre)
//     dobrar  graus que a peça tomba até o topo, para o lado 'direita', 'esquerda', 'frente' ou 'tras'
//     passo   mm entre os pontos que a peça precisa ter para virar curva lisa (Infinity = tanto faz)
//     angulo  o maior balanço para fora que a conta cria, em graus (0 = em pé)
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

const RAD = Math.PI / 180;
const FATIA = 3; // graus por fatia: 90° em 30 fatias parece liso a 0,2 mm de camada
const DESVIO = 0.05; // mm que a parede reta pode fugir da curva certa
export const LADOS_DA_DOBRA = [['direita', 'Para a direita'], ['esquerda', 'Para a esquerda'], ['frente', 'Para a frente'], ['tras', 'Para trás']];
const PARA = { direita: [1, 0], esquerda: [-1, 0], frente: [0, -1], tras: [0, 1] };

export const LIMITES_DA_DEFORMACAO = { torcer: [-720, 720], afinar: [10, 300], dobrar: [0, 180] };
export function acertarDeformacao(p = {}) {
  const n = (k, padrao) => { const [a, b] = LIMITES_DA_DEFORMACAO[k], v = Number(p[k]); return Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : padrao; };
  return { torcer: n('torcer', 0), afinar: n('afinar', 100), dobrar: n('dobrar', 0), lado: PARA[p.lado] ? p.lado : 'direita' };
}

export function prepararDeformacao({ min, max }, pedido) {
  const { torcer, afinar, dobrar, lado } = acertarDeformacao(pedido), H = max[2] - min[2];
  if (!torcer && afinar === 100 && !dobrar) throw new Error('Diga quanto torcer, afinar ou dobrar.');
  if (!(H > 0.5)) throw new Error('Esta peça é baixa demais: a deformação vai da base ao topo.');
  const cx = (min[0] + max[0]) / 2, cy = (min[1] + max[1]) / 2, a = torcer * RAD, k = afinar / 100, b = dobrar * RAD, [ux, uy] = PARA[lado];
  const meiaX = (max[0] - min[0]) / 2, meiaY = (max[1] - min[1]) / 2, raio = Math.hypot(meiaX, meiaY);
  // até onde a peça vai para o lado de dentro da curva (depois de torcer e afinar)
  const fora = (torcer ? raio : Math.abs(ux) * meiaX + Math.abs(uy) * meiaY) * Math.max(1, k), R = b ? H / b : Infinity;
  if (b && R < fora + 0.5) throw new Error(`Com ${Math.round(dobrar)}° a peça entra nela mesma. Para esta largura o máximo é ${Math.max(0, Math.floor(H / (fora + 0.5) / RAD))}°.`);
  const mover = (x, y, z, s) => {
    const t = (z - min[2]) / H, e = 1 + (k - 1) * t, g = a * t, c = Math.cos(g) * e, q = Math.sin(g) * e, px = x - cx, py = y - cy;
    const X = c * px - q * py, Y = q * px + c * py;
    if (!b) { s[0] = cx + X; s[1] = cy + Y; s[2] = z; return s; }
    const para = X * ux + Y * uy, f = b * t, anda = R - (R - para) * Math.cos(f) - para;
    s[0] = cx + X + anda * ux; s[1] = cy + Y + anda * uy; s[2] = min[2] + (R - para) * Math.sin(f);
    return s;
  };
  const fatias = Math.max(Math.abs(torcer) / FATIA, dobrar / FATIA, afinar === 100 ? 1 : 12), giro = (Math.abs(a) * Math.max(1, k)) / fatias;
  const largo = giro ? (4 * DESVIO) / giro : Infinity;
  const vira = Math.atan((raio * Math.max(1, k) * Math.abs(a)) / H) / RAD, abre = k > 1 ? Math.atan((Math.max(meiaX, meiaY) * (k - 1)) / H) / RAD : 0;
  return { mover, passo: [largo, largo, H / fatias], angulo: Math.max(vira, abre, dobrar) };
}
