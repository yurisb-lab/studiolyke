// Torno: peças redondas (potes, tampas, cúpulas) feitas de anéis empilhados. Cada anel é
// uma volta com raio e altura; os anéis seguidos são ligados por paredes, então a malha
// sai fechada sem precisar de operação booleana (leve no PC de 4 GB). O raio pode mudar ao
// longo da volta: é assim que se cava um canal, se faz um pino ou uma face reta.
//
//   angulosDaVolta(marcas, passo)      os ângulos da malha: os que importam e o recheio
//   tornear(montagem, angulos, aneis)  põe o sólido na montagem (a mesma de extrudar.js)
//
// anel: { r, z } (r número ou função do ângulo) ou { centro: true, z } (fecha no eixo).
// A ordem é a de quem percorre o perfil com o sólido à esquerda: centro do fundo, para
// fora, para cima, para dentro e de volta ao centro. Sem centro nas pontas, o último anel
// liga no primeiro (um aro). Dois anéis seguidos nunca podem ser iguais em nenhum ponto.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm e radianos; z para cima.

const VOLTA = 2 * Math.PI;
const JUNTOS = 1e-5; // rad: ângulos mais perto que isso são o mesmo

/** Os ângulos em [0, 2π), em ordem: as marcas e pontos no meio para nenhum vão passar do passo. */
export function angulosDaVolta(marcas, passo) {
  const certos = [0, ...marcas].map((a) => ((a % VOLTA) + VOLTA) % VOLTA).sort((a, b) => a - b)
    .filter((a, i, l) => (i === 0 || a - l[i - 1] > JUNTOS) && VOLTA - a > JUNTOS);
  const saida = [];
  certos.forEach((a, i) => {
    const b = i + 1 < certos.length ? certos[i + 1] : VOLTA;
    const n = Math.max(1, Math.ceil((b - a) / passo - 1e-9));
    for (let k = 0; k < n; k++) saida.push(a + ((b - a) * k) / n);
  });
  return Float64Array.from(saida);
}

/** Põe na montagem o sólido dos anéis. Devolve quantos triângulos entraram. */
export function tornear(montagem, angulos, aneis) {
  const { pos, tri } = montagem;
  const antes = tri.tamanho / 3, n = angulos.length;
  const feitos = aneis.map((a) => {
    const inicio = pos.tamanho / 3;
    if (a.centro) { pos.push3(0, 0, a.z); return { centro: true, inicio }; }
    const raios = new Float64Array(n);
    for (let j = 0; j < n; j++) {
      const r = typeof a.r === 'function' ? a.r(angulos[j]) : a.r;
      raios[j] = r;
      pos.push3(r * Math.cos(angulos[j]), r * Math.sin(angulos[j]), a.z);
    }
    return { inicio, raios };
  });
  const aro = !feitos[0].centro && !feitos[feitos.length - 1].centro;
  for (let i = 0; i + 1 < feitos.length + (aro ? 1 : 0); i++) {
    const a = feitos[i], b = feitos[(i + 1) % feitos.length];
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n;
      if (a.centro) { tri.push3(a.inicio, b.inicio + k, b.inicio + j); continue; }
      if (b.centro) { tri.push3(a.inicio + j, a.inicio + k, b.inicio); continue; }
      const a0 = a.inicio + j, a1 = a.inicio + k, b0 = b.inicio + j, b1 = b.inicio + k;
      // o quadrado dobra na diagonal que passa pelo canto diferente dos outros três: a
      // quina de um canal fica em ângulo certo, sem um triângulo atravessado no caminho
      if (Math.abs(a.raios[j] - b.raios[k]) >= Math.abs(a.raios[k] - b.raios[j]) - 1e-9) {
        tri.push3(a0, a1, b1);
        tri.push3(a0, b1, b0);
      } else {
        tri.push3(a0, a1, b0);
        tri.push3(a1, b1, b0);
      }
    }
  }
  return tri.tamanho / 3 - antes;
}
