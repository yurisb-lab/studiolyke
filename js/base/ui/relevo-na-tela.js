// Relevo só na tela: um desenho (ladrilho de alturas) que parece saltar da peça, sem nenhum
// triângulo a mais. A placa de vídeo inclina a luz de cada ponto conforme o desenho sobe ou
// desce, e multiplica a cor que já está na tela (a pintura da peça continua aparecendo).
// As contas do lugar do desenho são as mesmas do relevo de verdade, feito na hora do arquivo.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import * as THREE from 'three';

const PROJECOES = ['triplanar', 'caixa', 'cilindro', 'esfera', 'reta', 'adesivo'];

const VERTICE = `
varying vec3 vPos; varying vec3 vVista;
void main() { vPos = position; vec4 v = modelViewMatrix * vec4(position, 1.0); vVista = v.xyz; gl_Position = projectionMatrix * v; }`;

const FRAGMENTO = `
precision highp float;
varying vec3 vPos; varying vec3 vVista;
uniform mat3 uEixos; uniform vec3 uOrigem, uMeio, uCentro, uN, uA, uB; uniform vec2 uMetade;
uniform int uProjecao, uCamadas; uniform float uFundo, uSinal;
uniform sampler2D uT0, uT1, uT2;
uniform vec4 uK[3]; // 1/mm do ladrilho em x e y, cosseno, seno
uniform vec4 uF[3]; // força, jeito, raio, um motivo só
uniform vec2 uL[3]; // pontos do ladrilho
float pixel; // mm de peça por ponto da tela

float ponto(int i, vec2 ab, int ang) {
  vec4 k = uK[i], f = uF[i];
  if (ang > 0) ab.x *= f.z;
  if (ang > 1) ab.y *= f.z;
  vec2 uv = vec2(ab.x * k.z + ab.y * k.w, ab.y * k.z - ab.x * k.w) * k.xy;
  if (f.w > 0.5) uv = clamp(uv + 0.5, 0.001, 0.999);
  float nivel = max(0.0, log2(pixel * max(k.x * uL[i].x, k.y * uL[i].y)));
  return i == 0 ? textureLod(uT0, uv, nivel).r : i == 1 ? textureLod(uT1, uv, nivel).r : textureLod(uT2, uv, nivel).r;
}
float plano(vec2 ab, int ang) {
  float h = ponto(0, ab, ang);
  for (int i = 1; i < 3; i++) {
    if (i >= uCamadas) break;
    float b = ponto(i, ab, ang), j = uF[i].y, m = j < 0.5 ? (h + b) * 0.5 : j < 1.5 ? h * b : j < 2.5 ? max(h, b) : min(h, b);
    h = mix(h, m, uF[i].x);
  }
  return h;
}
float altura(vec3 p, vec3 n) {
  if (uProjecao == 4) return dot(n, uN) < 0.15 ? -1.0 : plano(vec2(dot(p, uA), dot(p, uB)), 0);
  if (uProjecao == 5) {
    vec3 d = p - uCentro; vec2 ab = vec2(dot(d, uA), dot(d, uB));
    if (dot(n, uN) < 0.25 || abs(ab.x) > uMetade.x || abs(ab.y) > uMetade.y || abs(dot(d, uN)) > max(uMetade.x, uMetade.y)) return -1.0;
    return plano(ab, 0);
  }
  if (uProjecao == 2 || uProjecao == 3) {
    vec2 d = p.xy - uMeio.xy; float a = atan(d.y, d.x);
    if (uProjecao == 3) return plano(vec2(a, atan(p.z - uMeio.z, length(d))), 2);
    float topo = smoothstep(0.7, 0.85, abs(n.z)), h = topo < 1.0 ? plano(vec2(a, p.z), 1) : 0.0;
    return topo > 0.0 ? mix(h, plano(vec2(n.z < 0.0 ? -p.x : p.x, p.y), 0), topo) : h;
  }
  vec3 w = pow(abs(n), vec3(uProjecao == 1 ? 24.0 : 5.0));
  w /= (w.x + w.y + w.z); w *= step(0.02, w);
  float h = 0.0;
  if (w.x > 0.0) h += w.x * plano(vec2(n.x < 0.0 ? -p.y : p.y, p.z), 0);
  if (w.y > 0.0) h += w.y * plano(vec2(n.y < 0.0 ? p.x : -p.x, p.z), 0);
  if (w.z > 0.0) h += w.z * plano(vec2(n.z < 0.0 ? -p.x : p.x, p.y), 0);
  return h / (w.x + w.y + w.z);
}
void main() {
  vec3 px = dFdx(vPos), py = dFdy(vPos), sx = dFdx(vVista), sy = dFdy(vVista), N = normalize(cross(sx, sy)), n = normalize(cross(px, py)) * uEixos;
  pixel = max(length(px), length(py));
  vec3 p = (vPos - uOrigem) * uEixos;
  float h = altura(p, n);
  if (h < 0.0) discard;
  float hx = max(0.0, altura(p + px * uEixos, n)) - h, hy = max(0.0, altura(p + py * uEixos, n)) - h;
  vec3 r1 = cross(sy, N), r2 = cross(N, sx); float det = dot(sx, r1);
  vec3 m = normalize(abs(det) * N - sign(det) * uSinal * uFundo * (hx * r1 + hy * r2)), luz = vec3(0.37, 0.62, 0.69);
  float f = (0.25 + max(0.0, dot(m, luz))) / (0.25 + max(0.0, dot(N, luz)));
  float fundo = uSinal < 0.0 ? 1.0 - h : h; // o que está no fundo fica um pouco mais escuro
  gl_FragColor = vec4(vec3(clamp(f, 0.3, 1.7) * mix(0.86, 1.03, fundo) * 0.5), 1.0);
}`;

const guardadas = new WeakMap(); // dados do ladrilho → textura da placa de vídeo
function imagem(l) {
  let t = guardadas.get(l.dados);
  if (!t) {
    t = new THREE.DataTexture(l.dados, l.w, l.h, THREE.RedFormat, THREE.UnsignedByteType);
    Object.assign(t, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, unpackAlignment: 1, needsUpdate: true });
    guardadas.set(l.dados, t);
  }
  return t;
}

function material(x) {
  const v3 = (a) => new THREE.Vector3(...a), c = [0, 1, 2].map((i) => x.camadas[i] || x.camadas[0]), [e0, e1, e2] = x.e;
  return new THREE.ShaderMaterial({
    vertexShader: VERTICE, fragmentShader: FRAGMENTO, glslVersion: THREE.GLSL1,
    uniforms: {
      // vetor × matriz: cada coluna é um eixo do desenho
      uEixos: { value: new THREE.Matrix3().set(e0[0], e1[0], e2[0], e0[1], e1[1], e2[1], e0[2], e1[2], e2[2]) },
      uOrigem: { value: v3(x.o) }, uMeio: { value: v3(x.meio) }, uCentro: { value: v3(x.centro) }, uN: { value: v3(x.eixos.n) }, uA: { value: v3(x.eixos.a) }, uB: { value: v3(x.eixos.b) },
      uMetade: { value: new THREE.Vector2(x.mx, x.my) }, uProjecao: { value: Math.max(0, PROJECOES.indexOf(x.projecao)) }, uCamadas: { value: x.camadas.length },
      uFundo: { value: x.fundo }, uSinal: { value: x.sinal }, uT0: { value: imagem(c[0].l) }, uT1: { value: imagem(c[1].l) }, uT2: { value: imagem(c[2].l) },
      uK: { value: c.map((k) => new THREE.Vector4(k.ku, k.kv, k.c, k.s)) }, uF: { value: c.map((k) => new THREE.Vector4(k.forca, k.jeito, k.raio, k.um ? 1 : 0)) }, uL: { value: c.map((k) => new THREE.Vector2(k.l.w, k.l.h)) },
    },
    // o que está na tela × 2 × o resultado (0,5 = não muda)
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    // o adesivo é desenhado antes e um fio mais perto: onde ele está, a textura de baixo não aparece
    transparent: true, depthWrite: !!x.acima, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1 - (x.acima || 0), polygonOffsetUnits: -2 - 4 * (x.acima || 0),
  });
}

/**
 * O grupo com o relevo por cima da peça. itens: [{ indices (triângulos da malha da tela), pedacos
 * (Float32Array, 9 por triângulo), e, o, camadas: [{ l: { w, h, dados }, ku, kv, c, s, forca, jeito,
 * raio, um }], projecao, meio, centro, eixos, mx, my, fundo, sinal (+1 alto, −1 fundo),
 * acima (quantas texturas continuam em volta deste adesivo) }].
 */
export function criarRelevo(peca, itens) {
  const grupo = new THREE.Group(), { position } = peca.geometry.attributes, { boundingBox, boundingSphere } = peca.geometry;
  grupo.name = 'relevo';
  for (const x of itens) {
    const mat = material(x), por = (g, daPeca) => {
      Object.assign(g, { boundingBox, boundingSphere });
      const m = new THREE.Mesh(g, mat);
      m.renderOrder = 1 - (x.acima || 0) / 100;
      m.raycast = () => {};
      m.userData.posicaoDaPeca = daPeca;
      grupo.add(m);
    };
    if (x.indices && x.indices.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', position); g.setIndex(new THREE.BufferAttribute(x.indices, 1)); por(g, true); }
    if (x.pedacos && x.pedacos.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(x.pedacos, 3)); por(g, false); }
  }
  return grupo;
}

export function soltarRelevo(grupo) {
  for (const m of grupo.children) {
    if (m.userData.posicaoDaPeca) m.geometry.deleteAttribute('position'); // é a da peça
    m.geometry.dispose();
    m.material.dispose();
  }
}
