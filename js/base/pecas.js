// Peças inteiras (objetos do 3MF): posição, caixas, em que placa cada uma está e
// os avisos da mesa (fora da mesa, alta demais, encostando em outra).
//
// As posições da malha ficam sempre no "espaço da placa" (mm, ver js/base/placas.js).
// Mover, girar, mudar o tamanho e espelhar uma peça = aplicar uma transformação T
// (12 números, mesma convenção do 3MF: linha de vértice × matriz) nos vértices dela
// e compor T na posição do objeto no 3MF (o.matriz), para a exportação gravar as
// coordenadas locais certas.

import { IMPRESSORA } from '../config.js';
import { multiplicar, determinante } from './io/3mf.js';
import { ganharPosicao } from './lugar-da-imagem.js';
import { origemPlaca, verticesDoObjeto, caixaDoObjeto, planoParaPlaca } from './placas.js';

export const IDENTIDADE_T = Object.freeze([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);

/** Transformação que só desloca. */
export function translacao(d) {
  return [1, 0, 0, 0, 1, 0, 0, 0, 1, d[0] || 0, d[1] || 0, d[2] || 0];
}

/** A transformação só desloca (sem girar, escalar nem espelhar)? */
export function soDesloca(T) {
  return T[0] === 1 && T[1] === 0 && T[2] === 0 && T[3] === 0 && T[4] === 1 && T[5] === 0 && T[6] === 0 && T[7] === 0 && T[8] === 1;
}

/** Ponto [x, y, z] transformado por T. */
export function aplicarNoPonto(T, p) {
  const [x, y, z] = p;
  return [
    x * T[0] + y * T[3] + z * T[6] + T[9],
    x * T[1] + y * T[4] + z * T[7] + T[10],
    x * T[2] + y * T[5] + z * T[8] + T[11],
  ];
}

/** Inversa de uma transformação (12 números). */
export function inversa(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const det = determinante(m);
  if (!det || !Number.isFinite(det)) throw new Error('Transformação inválida (escala zero).');
  const k = 1 / det;
  const r = [
    (e * i - f * h) * k, (c * h - b * i) * k, (b * f - c * e) * k,
    (f * g - d * i) * k, (a * i - c * g) * k, (c * d - a * f) * k,
    (d * h - e * g) * k, (b * g - a * h) * k, (a * e - b * d) * k,
    0, 0, 0,
  ];
  const [tx, ty, tz] = [m[9], m[10], m[11]];
  r[9] = -(tx * r[0] + ty * r[3] + tz * r[6]);
  r[10] = -(tx * r[1] + ty * r[4] + tz * r[7]);
  r[11] = -(tx * r[2] + ty * r[5] + tz * r[8]);
  return r;
}

export { multiplicar as compor, determinante };

/**
 * Vértices usados pelos objetos da lista (marcados com 1). Se algum vértice também
 * for de um objeto fora da lista, as peças estão grudadas e não dá para mexer numa só.
 */
export function verticesDosObjetos(malha, objetos) {
  const marca = new Uint8Array(malha.posicoes.length / 3);
  for (const io of objetos) verticesDoObjeto(malha, io, marca);
  const dentro = new Set(objetos);
  const idx = malha.indices;
  malha.objetos.forEach((o, j) => {
    if (dentro.has(j)) return;
    const fim = (o.primeiroTriangulo + o.numTriangulos) * 3;
    for (let k = o.primeiroTriangulo * 3; k < fim; k++) {
      if (marca[idx[k]]) {
        const io = objetos.find((x) => {
          const m = verticesDoObjeto(malha, x);
          return m[idx[k]];
        });
        throw new Error(`"${malha.objetos[io ?? objetos[0]].nome}" está grudada em "${o.nome}" (pontos em comum): não dá para mexer só numa delas.`);
      }
    }
  });
  return marca;
}

/** Caixa { min, max } de vários objetos juntos. */
export function caixaDosObjetos(malha, objetos) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const io of objetos) {
    const c = caixaDoObjeto(malha, io);
    for (let e = 0; e < 3; e++) {
      if (c.min[e] < min[e]) min[e] = c.min[e];
      if (c.max[e] > max[e]) max[e] = c.max[e];
    }
  }
  if (!Number.isFinite(min[0])) return { min: [0, 0, 0], max: [0, 0, 0] };
  return { min, max };
}

/** Em que placa fica o ponto (x, y) do espaço da placa (-1 = fora de todas). */
export function placaNoPonto(malha, x, y) {
  const n = (malha.placas || []).length || 1;
  for (let i = 0; i < n; i++) {
    const o = origemPlaca(i, n);
    if (x >= o[0] && x <= o[0] + IMPRESSORA.mesaX && y >= o[1] && y <= o[1] + IMPRESSORA.mesaY) return i;
  }
  return -1;
}

/**
 * Depois de mover: a peça cujo centro caiu em outra placa passa a ser dessa placa
 * (como no Bambu Studio). Centro fora de todas: continua na placa de antes.
 */
export function atualizarPlacasPeloCentro(malha, objetos) {
  if (!malha.placas || !malha.placas.length) return;
  for (const io of objetos) {
    const c = caixaDoObjeto(malha, io);
    const ip = placaNoPonto(malha, (c.min[0] + c.max[0]) / 2, (c.min[1] + c.max[1]) / 2);
    if (ip < 0) continue;
    const atual = malha.placas.findIndex((pl) => pl.objetos.includes(io));
    if (atual === ip) continue;
    for (const pl of malha.placas) pl.objetos = pl.objetos.filter((x) => x !== io);
    malha.placas[ip].objetos = [...malha.placas[ip].objetos, io].sort((a, b) => a - b);
  }
}

/** Placa de cada objeto (-1 = em nenhuma). */
function placaDe(malha) {
  const r = new Int32Array(malha.objetos.length).fill(-1);
  (malha.placas || []).forEach((pl, ip) => { for (const io of pl.objetos) if (io >= 0 && io < r.length) r[io] = ip; });
  return r;
}

export const FOLGA_AVISO = 0.05; // mm: borda da mesa e encostar

/** Peça que não vai para a impressora: marcada para não imprimir, ou furo da aba Criar (só partes negativas). */
const naoImprime = (o) => o.imprimivel === false || (o.partes.length > 0 && o.partes.every((p) => p.subtipo === 'negative_part'));

/**
 * Avisos da mesa, peça por peça:
 *   { tipo: 'fora', objeto, texto }      passa da borda da placa dela (ou fora de todas)
 *   { tipo: 'alta', objeto, texto }      mais alta que a impressora
 *   { tipo: 'encosta', objetos: [a, b], texto }  caixas que se cruzam na mesma placa
 * Só faz sentido com as peças no espaço da placa (3MF, ou depois de mexer nelas).
 * caixas: as caixas já calculadas (opcional). comoExportado: as peças sem posição
 * (STL/OBJ) já estão nas caixas onde a exportação vai pôr (avisosDaExportacao).
 * Cada aviso 'fora' tem motivo: 'borda' (passa da borda), 'placas' (fora de todas)
 * ou 'abaixo' (entrando na mesa).
 */
export function avisosDasPecas(malha, { caixas = null, maxEncostas = 6, comoExportado = false } = {}) {
  const avisos = [];
  if (!malha || !malha.objetos.length) return avisos;
  const n = (malha.placas || []).length || 1;
  const cx = caixas || malha.objetos.map((_, io) => caixaDoObjeto(malha, io));
  const placas = placaDe(malha);
  const noEspaco = comoExportado || malha.objetos.every((o) => !!o.matriz);
  const X = IMPRESSORA.mesaX, Y = IMPRESSORA.mesaY, H = IMPRESSORA.alturaMax;
  const fmt = (v) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  malha.objetos.forEach((o, io) => {
    if (naoImprime(o)) return;
    const c = cx[io];
    const alt = c.max[2] - c.min[2];
    if (alt > H + FOLGA_AVISO) avisos.push({ tipo: 'alta', objeto: io, texto: `"${o.nome}" tem ${fmt(alt)} mm de altura: a ${IMPRESSORA.nome.replace('Bambu Lab ', '')} vai até ${H} mm.` });
    if (!noEspaco) return; // STL/OBJ ainda soltos: a exportação centraliza
    // sem posição (STL/OBJ): a exportação põe na placa 1
    const ip = placas[io] < 0 && comoExportado && !o.matriz ? 0 : placas[io];
    if (ip < 0) {
      avisos.push({ tipo: 'fora', motivo: 'placas', objeto: io, texto: `"${o.nome}" está fora das placas.` });
      return;
    }
    const og = origemPlaca(ip, n);
    const sai = c.min[0] < og[0] - FOLGA_AVISO || c.max[0] > og[0] + X + FOLGA_AVISO
      || c.min[1] < og[1] - FOLGA_AVISO || c.max[1] > og[1] + Y + FOLGA_AVISO;
    if (sai) avisos.push({ tipo: 'fora', motivo: 'borda', objeto: io, texto: `"${o.nome}" passa da borda da placa ${ip + 1}.` });
    else if (c.min[2] < -FOLGA_AVISO) avisos.push({ tipo: 'fora', motivo: 'abaixo', objeto: io, texto: `"${o.nome}" está entrando na mesa (${fmt(-c.min[2])} mm abaixo): use "Baixar até a mesa".` });
    else if (c.min[2] > FOLGA_AVISO) avisos.push({ tipo: 'solta', objeto: io, texto: `"${o.nome}" está ${fmt(c.min[2])} mm acima da mesa: use "Baixar até a mesa".` });
  });
  // caixas que se cruzam (na mesma placa): pode ser só a caixa, por isso "podem encostar"
  let encostas = 0;
  for (const pl of malha.placas || []) {
    const lista = pl.objetos.filter((io) => malha.objetos[io] && !naoImprime(malha.objetos[io]));
    for (let a = 0; a < lista.length && encostas < maxEncostas; a++) {
      for (let b = a + 1; b < lista.length && encostas < maxEncostas; b++) {
        const A = cx[lista[a]], B = cx[lista[b]];
        let cruza = true;
        for (let e = 0; e < 3; e++) if (A.min[e] >= B.max[e] - FOLGA_AVISO || B.min[e] >= A.max[e] - FOLGA_AVISO) cruza = false;
        if (!cruza) continue;
        encostas++;
        avisos.push({ tipo: 'encosta', objetos: [lista[a], lista[b]], texto: `"${malha.objetos[lista[a]].nome}" e "${malha.objetos[lista[b]].nome}" podem estar encostando.` });
      }
    }
  }
  return avisos;
}

/**
 * O que o Bambu Studio vai acusar no 3MF exportado (v0.1.38): peça que passa da borda
 * da placa dela (ou fora de todas) e peça mais alta que a impressora. As peças sem
 * posição (STL/OBJ) entram onde a exportação põe: o conjunto no centro da placa 1.
 * Devolve [{ tipo: 'fora' | 'alta', objeto, texto }].
 */
export function avisosDaExportacao(malha) {
  if (!malha || !malha.objetos.length) return [];
  const caixas = malha.objetos.map((_, io) => caixaDoObjeto(malha, io));
  const plano = planoParaPlaca(malha);
  if (plano) {
    for (const io of plano.sem) {
      const c = caixas[io];
      for (let e = 0; e < 3; e++) { c.min[e] += plano.d[e]; c.max[e] += plano.d[e]; }
    }
  }
  return avisosDasPecas(malha, { caixas, comoExportado: true, maxEncostas: 0 })
    .filter((a) => a.tipo === 'alta' || (a.tipo === 'fora' && a.motivo !== 'abaixo'));
}

/**
 * Aplica T nos vértices dos objetos e na posição deles no 3MF. Muda a malha.
 * marca: vértices dos objetos (verticesDosObjetos). Espelhar (determinante < 0)
 * inverte a ordem dos triângulos (a normal continua para fora) e a cor suave dos
 * cantos acompanha; a pintura do Bambu fica como está, porque ela segue a ordem do
 * arquivo e a exportação desfaz a inversão das peças espelhadas.
 */
export function transformarVertices(malha, objetos, T, marca) {
  const p = malha.posicoes;
  for (let v = 0; v < marca.length; v++) {
    if (!marca[v]) continue;
    const k = v * 3;
    const x = p[k], y = p[k + 1], z = p[k + 2];
    p[k] = x * T[0] + y * T[3] + z * T[6] + T[9];
    p[k + 1] = x * T[1] + y * T[4] + z * T[7] + T[10];
    p[k + 2] = x * T[2] + y * T[5] + z * T[8] + T[11];
  }
  const espelha = determinante(T) < 0;
  for (const io of objetos) {
    const o = malha.objetos[io];
    if (!o.matriz) ganharPosicao(o, null);
    o.matriz = multiplicar(o.matriz || IDENTIDADE_T, T);
    o.montagem = null; // a montagem guardada era da posição antiga
    if (espelha) o.origem = null;
    if (espelha) inverterOrdem(malha, o.primeiroTriangulo, o.numTriangulos);
  }
}

/** Troca o 2º e o 3º canto dos triângulos da faixa (e a cor suave junto). */
export function inverterOrdem(malha, primeiro, num) {
  const idx = malha.indices, cs = malha.corSuave;
  for (let t = primeiro; t < primeiro + num; t++) {
    const k = t * 3;
    const b = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = b;
    if (cs) {
      const c = t * 9;
      for (let e = 0; e < 3; e++) { const x = cs[c + 3 + e]; cs[c + 3 + e] = cs[c + 6 + e]; cs[c + 6 + e] = x; }
    }
  }
}

/** Atualiza o tamanho guardado de cada objeto (lista de objetos, mm). */
export function atualizarTamanhos(malha, objetos) {
  for (const io of objetos) {
    const c = caixaDoObjeto(malha, io);
    malha.objetos[io].tamanho = [c.max[0] - c.min[0], c.max[1] - c.min[1], c.max[2] - c.min[2]];
  }
}

// --- girar, tamanho, espelhar e deitar (etapa 1.10b) -------------------------------

const EIXO = { x: 0, y: 1, z: 2 };

/** Leva o ponto c para a origem, aplica a parte linear L (9 números) e volta. */
function emVolta(L, c) {
  const T = [...L, 0, 0, 0];
  const q = aplicarNoPonto(T, c);
  T[9] = c[0] - q[0]; T[10] = c[1] - q[1]; T[11] = c[2] - q[2];
  return T;
}

/** Giro de "graus" em volta do eixo ('x', 'y', 'z'), passando pelo ponto c. */
export function rotacao(eixo, graus, c) {
  const a = (graus * Math.PI) / 180;
  // valores exatos nos ângulos retos (sem 6e-17 no lugar de 0)
  const arred = (v) => (Math.abs(v) < 1e-12 ? 0 : Math.abs(Math.abs(v) - 1) < 1e-12 ? Math.sign(v) : v);
  const co = arred(Math.cos(a)), s = arred(Math.sin(a));
  // convenção do 3MF: linha × matriz (o vetor gira no sentido anti-horário olhando de +eixo)
  let L;
  if (eixo === 'x') L = [1, 0, 0, 0, co, s, 0, -s, co];
  else if (eixo === 'y') L = [co, 0, -s, 0, 1, 0, s, 0, co];
  else L = [co, s, 0, -s, co, 0, 0, 0, 1];
  return emVolta(L, c);
}

/** Tamanho: fatores [fx, fy, fz] em volta do ponto c. */
export function escala(f, c) {
  return emVolta([f[0], 0, 0, 0, f[1], 0, 0, 0, f[2]], c);
}

/** Espelho no eixo ('x', 'y', 'z'), pelo plano que passa no ponto c. */
export function espelho(eixo, c) {
  const L = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  L[EIXO[eixo] * 4] = -1;
  return emVolta(L, c);
}

/**
 * Giro que leva a direção n (normal da face, para fora) para baixo (0, 0, -1),
 * em volta do ponto c. Pelo caminho mais curto.
 */
export function deitarNaFace(n, c) {
  const len = Math.hypot(n[0], n[1], n[2]) || 1;
  const a = [n[0] / len, n[1] / len, n[2] / len];
  const b = [0, 0, -1];
  const cos = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  let L;
  if (cos > 1 - 1e-12) L = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  else if (cos < -1 + 1e-12) L = [1, 0, 0, 0, -1, 0, 0, 0, -1]; // virada de ponta-cabeça (em volta de X)
  else {
    // Rodrigues: eixo k = a × b, ângulo θ
    let k = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const s = Math.hypot(...k);
    k = k.map((v) => v / s);
    const t = 1 - cos;
    // matriz de coluna R (v' = R v); na convenção do 3MF (linha × M) M = Rᵀ
    const R = [
      [cos + k[0] * k[0] * t, k[0] * k[1] * t - k[2] * s, k[0] * k[2] * t + k[1] * s],
      [k[1] * k[0] * t + k[2] * s, cos + k[1] * k[1] * t, k[1] * k[2] * t - k[0] * s],
      [k[2] * k[0] * t - k[1] * s, k[2] * k[1] * t + k[0] * s, cos + k[2] * k[2] * t],
    ];
    L = [R[0][0], R[1][0], R[2][0], R[0][1], R[1][1], R[2][1], R[0][2], R[1][2], R[2][2]];
  }
  return emVolta(L, c);
}

/** Caixa { min, max } dos vértices dos objetos depois de T (sem mudar nada). */
export function caixaDepoisDe(malha, objetos, T) {
  const marca = new Uint8Array(malha.posicoes.length / 3);
  for (const io of objetos) verticesDoObjeto(malha, io, marca);
  const p = malha.posicoes;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let v = 0; v < marca.length; v++) {
    if (!marca[v]) continue;
    const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2];
    const q = [x * T[0] + y * T[3] + z * T[6] + T[9], x * T[1] + y * T[4] + z * T[7] + T[10], x * T[2] + y * T[5] + z * T[8] + T[11]];
    for (let e = 0; e < 3; e++) { if (q[e] < min[e]) min[e] = q[e]; if (q[e] > max[e]) max[e] = q[e]; }
  }
  return { min, max };
}

/** Volume (mm³) e área da superfície (mm²) dos objetos (normais para fora). */
export function volumeEArea(malha, objetos) {
  const p = malha.posicoes, idx = malha.indices;
  let vol = 0, area = 0;
  for (const io of objetos) {
    const o = malha.objetos[io];
    if (!o) continue;
    for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
      const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
      const ax = p[a], ay = p[a + 1], az = p[a + 2];
      const ux = p[b] - ax, uy = p[b + 1] - ay, uz = p[b + 2] - az;
      const vx = p[c] - ax, vy = p[c + 1] - ay, vz = p[c + 2] - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      area += Math.hypot(nx, ny, nz) / 2;
      vol += (ax * nx + ay * ny + az * nz) / 6;
    }
  }
  return { volume: Math.abs(vol), area };
}

// Estimativa de gramas (PLA, perfil padrão do Bambu: 2 paredes de 0,42 mm,
// topo/fundo parecidos, 15 % de preenchimento). É só uma ideia do gasto: o valor
// certo vem do fatiador.
export const DENSIDADE_PLA = 1.24; // g/cm³
export const CASCA_MM = 0.84;
export const PREENCHIMENTO = 0.15;

/** Gramas estimados para uma peça de volume (mm³) e área (mm²). */
export function estimarGramas(volume, area) {
  const casca = Math.min(volume, area * CASCA_MM);
  const miolo = Math.max(0, volume - casca);
  return ((casca + miolo * PREENCHIMENTO) / 1000) * DENSIDADE_PLA;
}

/**
 * "100 %": a transformação (parte linear, 9 números) que tira a escala guardada na
 * posição M (12 números) e deixa só o giro (e o espelho, se houver). Decomposição
 * polar: M = escala · giro; devolve M⁻¹ · giro.
 */
export function semEscala(M) {
  const L = [M[0], M[1], M[2], M[3], M[4], M[5], M[6], M[7], M[8]];
  let R = [...L];
  for (let i = 0; i < 30; i++) {
    // R ← (R + R⁻ᵀ) / 2
    const inv = inversa([...R, 0, 0, 0]);
    const invT = [inv[0], inv[3], inv[6], inv[1], inv[4], inv[7], inv[2], inv[5], inv[8]];
    let muda = 0;
    for (let k = 0; k < 9; k++) {
      const n = (R[k] + invT[k]) / 2;
      muda = Math.max(muda, Math.abs(n - R[k]));
      R[k] = n;
    }
    if (muda < 1e-13) break;
  }
  const Li = inversa([...L, 0, 0, 0]);
  return multiplicar([...Li.slice(0, 9), 0, 0, 0], [...R, 0, 0, 0]).slice(0, 9);
}
