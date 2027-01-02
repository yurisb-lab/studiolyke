// Visualizador 3D (three.js). Eixo Z para cima, como no Bambu Studio; tudo em mm.
// Desenha só quando algo muda (sem laço contínuo), para poupar o PC e a bateria.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { IMPRESSORA } from '../../config.js';
import { origemPlaca } from '../placas.js';
import { corDoTema } from '../tema.js';
import { criarRelevo, soltarRelevo } from './relevo-na-tela.js';

THREE.Object3D.DEFAULT_UP.set(0, 0, 1);

// Cores da cena: vêm do tema (variáveis --3d-* em css/base.css) e mudam junto com ele.
function coresDoTema() {
  return {
    fundo: corDoTema('--3d-fundo', '#f4f7fb'),
    mesa: corDoTema('--3d-mesa', '#dfe6f0'),
    grade: corDoTema('--3d-grade', '#ccd6e4'),
    gradeForte: corDoTema('--3d-grade-forte', '#aebfd5'),
    borda: corDoTema('--3d-borda', '#8fa1ba'),
    peca: corDoTema('--3d-peca', '#cdd5e0'), // peça sem filamento
    chao: corDoTema('--3d-chao', '#b9c3d1'), // luz que vem de baixo
    selecao: corDoTema('--3d-selecao', '#f07a2a'), // laranja: o que está marcado na peça
    corte: corDoTema('--3d-corte', '#e8651a'), // o plano de corte
    secao: corDoTema('--3d-secao', '#0f1a2a'), // o contorno do corte
    aviso: corDoTema('--3d-aviso', '#d92d20'), // peça fora da mesa
    medida: corDoTema('--3d-medida', '#a16207'), // régua de medir
    rotuloFundo: corDoTema('--painel', '#ffffff'),
    rotuloBorda: corDoTema('--borda-forte', '#9fadc1'),
    rotuloTexto: corDoTema('--texto', '#0f1a2a'),
  };
}

// Profundidade para a seleção: distância da câmera (mm) / longe, guardada em 24 bits (RGB).
const PROFUNDIDADE_VERTICE = `
varying float vDist;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDist = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const PROFUNDIDADE_FRAGMENTO = `
precision highp float;
uniform float uLonge;
varying float vDist;
void main() {
  float v = floor(clamp(vDist / uLonge, 0.0, 1.0) * 16777215.0);
  float r = floor(v / 65536.0);
  float g = floor((v - r * 65536.0) / 256.0);
  float b = v - r * 65536.0 - g * 256.0;
  gl_FragColor = vec4(r / 255.0, g / 255.0, b / 255.0, 1.0);
}`;

/** Distância (px) do ponto (x, y) ao segmento a–b (pontos [x, y] da tela). */
function distanciaAoSegmento(x, y, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((x - a[0]) * dx + (y - a[1]) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(x - (a[0] + t * dx), y - (a[1] + t * dy));
}

export const VISTAS = {
  iso: new THREE.Vector3(0.75, -1, 0.7),
  frente: new THREE.Vector3(0, -1, 0.0001),
  cima: new THREE.Vector3(0, -0.0001, 1),
  lado: new THREE.Vector3(1, 0, 0.0001),
};

export class Visualizador {
  constructor(container, perfil, { aoPerderContexto } = {}) {
    this.container = container;
    this.perfil = perfil;
    this.renderer = new THREE.WebGLRenderer({
      antialias: !perfil.modoLeve,
      powerPreference: perfil.modoLeve ? 'default' : 'high-performance',
    });
    this.cores = coresDoTema();
    this.renderer.setClearColor(this.cores.fundo, 1);
    this.renderer.domElement.className = 'tela-3d';
    this.renderer.domElement.setAttribute('aria-label', 'Visualização 3D da peça');
    container.prepend(this.renderer.domElement);

    this.cena = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 1, 5000);
    this.cena.add(this.camera);

    // Luz: céu + chave fixa (com sombra no modo normal) + luz que acompanha a câmera.
    this.luzCeu = new THREE.HemisphereLight(0xffffff, this.cores.chao, 1.4);
    this.cena.add(this.luzCeu);
    this.luzChave = new THREE.DirectionalLight(0xffffff, 1.6);
    this.luzChave.position.set(-120, -160, 260);
    this.cena.add(this.luzChave, this.luzChave.target);
    const farol = new THREE.DirectionalLight(0xffffff, 0.9);
    farol.position.set(0, 0, 0);
    farol.target.position.set(0, 0, -1);
    this.camera.add(farol, farol.target);

    // as placas (mesas): a placa 1 fica no centro da cena; as outras ao lado, como no Bambu
    this.mesas = new THREE.Group();
    this.mesas.name = 'mesa';
    this.cena.add(this.mesas);
    this.layout = { placas: 1, espacoDaPlaca: false };
    this._numPlacasDesenhadas = 0;
    this._desenharPlacas(1);
    this.sombra = new THREE.Mesh(
      new THREE.PlaneGeometry(IMPRESSORA.mesaX * 3, IMPRESSORA.mesaY * 3),
      new THREE.ShadowMaterial({ opacity: 0.28 }),
    );
    this.sombra.position.z = -0.04;
    this.sombra.receiveShadow = true;
    this.cena.add(this.sombra);

    this.grupoModelo = new THREE.Group();
    this.cena.add(this.grupoModelo);
    this.peca = null;
    this.detalhe = null; // pedaços reais da pintura fina (malha à parte)
    this.selecao = null; // destaque da seleção (grupo com 2 malhas)
    this.corte = null; // plano(s) de corte e o contorno (grupo)
    this.caixasPecas = null; // caixas das peças escolhidas (modo Peças)
    this.argolas = null; // argolas de girar (modo Peças)
    this.caixa = null;
    this.trianguloNaTela = 0;
    this.bytesGpu = 0;

    this.controles = new OrbitControls(this.camera, this.renderer.domElement);
    this.controles.enableDamping = false;
    this.controles.screenSpacePanning = true;
    this.controles.zoomToCursor = true;
    // O giro é nosso (em volta do ponto tocado, ver _ligarGiro); o three.js cuida
    // do zoom e do arrastar (botão direito, Shift + botão esquerdo, dois dedos).
    this.controles.enableRotate = false;
    this.controles.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.controles.addEventListener('change', () => this.desenhar());
    this.controles.addEventListener('start', () => this._pararAnimacao());
    this._laco = false;
    this._animacao = 0;

    const canvas = this.renderer.domElement;
    this._ligarGiro(canvas);
    this._pivo = document.createElement('div');
    this._pivo.className = 'pivo-giro';
    this._pivo.hidden = true;
    this._pivo.setAttribute('aria-hidden', 'true');
    container.append(this._pivo);
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      if (aoPerderContexto) aoPerderContexto();
    });
    canvas.addEventListener('webglcontextrestored', () => this.desenhar());

    this._observador = new ResizeObserver(() => this.redimensionar());
    this._observador.observe(container);
    this.aplicarPerfil(perfil);
    this.redimensionar();
    this.enquadrar('iso');
    this._aoMudarTema = () => this.aplicarTema();
    document.addEventListener('lyke:tema', this._aoMudarTema);
  }

  /** Relê as cores do tema (claro/escuro) e troca na cena, sem refazer a peça. */
  aplicarTema() {
    const antes = this.cores;
    this.cores = coresDoTema();
    const c = this.cores;
    this.renderer.setClearColor(c.fundo, 1);
    this.luzCeu.groundColor.set(c.chao);
    if (this._recursosMesa) {
      const r = this._recursosMesa;
      r.matPlaca.color.set(c.mesa);
      r.matFina.color.set(c.grade);
      r.matForte.color.set(c.gradeForte);
      r.matBorda.color.set(c.borda);
    }
    // os números das placas são desenhados com as cores do tema: refaz
    const n = this._numPlacasDesenhadas;
    this._numPlacasDesenhadas = 0;
    this._desenharPlacas(n);
    if (this._matSelecao) this._matSelecao.color.set(c.selecao);
    if (this._matCaixa) this._matCaixa.color.set(c.selecao);
    if (this._matCaixaAviso) this._matCaixaAviso.color.set(c.aviso);
    if (this._matSecao) this._matSecao.color.set(c.secao);
    // o plano de corte que está na tela troca de cor junto
    const mats = this._materiaisCorte && this._materiaisCorte.get(antes.corte);
    if (mats) for (const m of Object.values(mats)) m.color.set(c.corte);
    if (mats) { this._materiaisCorte.delete(antes.corte); this._materiaisCorte.set(c.corte, mats); }
    // peça sem filamento: troca o cinza padrão
    for (const m of [this.peca, this.detalhe]) {
      if (m && m.material && !Array.isArray(m.material) && m.material === this._material(antes.peca)) m.material = this._material(c.peca);
    }
    this.desenhar();
  }

  /** Uma mesa (256 × 256 mm, grade de 10 mm), centrada em (0, 0). */
  _criarMesa() {
    const { mesaX: X, mesaY: Y } = IMPRESSORA;
    const g = new THREE.Group();
    if (!this._recursosMesa) {
      const fina = [], forte = [];
      for (let x = -X / 2; x <= X / 2 + 0.01; x += 10) {
        const alvo = Math.round(x + X / 2) % 50 === 0 ? forte : fina;
        alvo.push(x, -Y / 2, 0, x, Y / 2, 0);
      }
      for (let y = -Y / 2; y <= Y / 2 + 0.01; y += 10) {
        const alvo = Math.round(y + Y / 2) % 50 === 0 ? forte : fina;
        alvo.push(-X / 2, y, 0, X / 2, y, 0);
      }
      const borda = [-X / 2, -Y / 2, 0, X / 2, -Y / 2, 0, X / 2, -Y / 2, 0, X / 2, Y / 2, 0,
        X / 2, Y / 2, 0, -X / 2, Y / 2, 0, -X / 2, Y / 2, 0, -X / 2, -Y / 2, 0];
      const geo = (pos) => {
        const gg = new THREE.BufferGeometry();
        gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        return gg;
      };
      // as placas repetem a mesma geometria e os mesmos materiais (quase nada de memória)
      this._recursosMesa = {
        placa: new THREE.PlaneGeometry(X, Y),
        matPlaca: new THREE.MeshBasicMaterial({ color: this.cores.mesa }),
        fina: geo(fina), forte: geo(forte), borda: geo(borda),
        matFina: new THREE.LineBasicMaterial({ color: this.cores.grade }),
        matForte: new THREE.LineBasicMaterial({ color: this.cores.gradeForte }),
        matBorda: new THREE.LineBasicMaterial({ color: this.cores.borda }),
      };
    }
    const r = this._recursosMesa;
    const placa = new THREE.Mesh(r.placa, r.matPlaca);
    placa.position.z = -0.12;
    const linhas = (geo, mat, z) => {
      const l = new THREE.LineSegments(geo, mat);
      l.position.z = z;
      return l;
    };
    g.add(placa, linhas(r.fina, r.matFina, -0.08), linhas(r.forte, r.matForte, -0.08), linhas(r.borda, r.matBorda, -0.06));
    return g;
  }

  /** Número da placa (desenhado num canto dela, sempre virado para a câmera). */
  _rotuloPlaca(n) {
    return this._rotulo(String(n), {});
  }

  /**
   * Rótulo redondo com um texto curto, sempre virado para a câmera.
   * fundo/borda: cores (padrão: as do número da placa); porCima: aparece através da peça.
   */
  _rotulo(texto, { fundo, borda, cor, porCima = false, tamanho = 18, nome = false } = {}) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    let ctx = c.getContext('2d');
    const fonte = `bold ${nome ? 30 : texto.length > 2 ? 22 : 34}px system-ui, sans-serif`;
    if (nome) { // comprido, com o texto inteiro (nome da parte)
      ctx.font = fonte;
      c.width = Math.ceil(ctx.measureText(texto).width) + 44;
      ctx = c.getContext('2d');
    }
    const cores = this.cores;
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = fundo || cores.rotuloFundo;
    ctx.beginPath();
    ctx.arc(32, 32, 30, Math.PI / 2, Math.PI * 1.5);
    ctx.arc(c.width - 32, 32, 30, -Math.PI / 2, Math.PI / 2);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 3;
    ctx.strokeStyle = borda || cores.rotuloBorda;
    ctx.stroke();
    ctx.fillStyle = cor || cores.rotuloTexto;
    ctx.font = fonte;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(texto, c.width / 2, 34);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, depthTest: !porCima }));
    if (porCima) s.renderOrder = 12;
    s.scale.set((tamanho * c.width) / 64, tamanho, 1);
    s.userData.descartar = () => { tex.dispose(); s.material.dispose(); };
    return s;
  }

  /** Desenha n placas na grade do Bambu (cena: placa 1 centrada em 0, 0). */
  _desenharPlacas(n) {
    if (n === this._numPlacasDesenhadas) return;
    for (const g of [...this.mesas.children]) {
      g.traverse((o) => { if (o.userData.descartar) o.userData.descartar(); });
      this.mesas.remove(g);
    }
    for (let i = 0; i < n; i++) {
      const g = this._criarMesa();
      const o = origemPlaca(i, n);
      g.position.set(o[0], o[1], 0);
      g.userData.placa = i;
      if (n > 1) {
        const r = this._rotuloPlaca(i + 1);
        r.position.set(-IMPRESSORA.mesaX / 2 + 14, -IMPRESSORA.mesaY / 2 + 14, 9.5); // em pé sobre a mesa
        g.add(r);
      }
      this.mesas.add(g);
    }
    this._numPlacasDesenhadas = n;
    this._ajustarSombra();
    this.desenhar();
  }

  /**
   * Como a peça está guardada: no espaço da placa (3MF do Bambu, ou depois de mexer
   * nas placas) ou solta (STL/OBJ: a tela a põe no centro da placa 1). E quantas placas.
   */
  definirLayout({ placas = 1, espacoDaPlaca = false } = {}) {
    this.layout = { placas: Math.max(1, placas | 0), espacoDaPlaca: !!espacoDaPlaca };
    this._desenharPlacas(this.layout.placas);
  }

  /** Centro da placa i na cena (z = 0). */
  centroDaPlaca(i) {
    const o = origemPlaca(i, this.layout.placas);
    return new THREE.Vector3(o[0], o[1], 0);
  }

  /** Enquadra a placa i inteira (o botão "Ver" da lista de placas). */
  enquadrarPlaca(i, { animar = false } = {}) {
    const c = this.centroDaPlaca(i);
    c.z = 10;
    this._enquadrarEsfera(c, Math.hypot(IMPRESSORA.mesaX, IMPRESSORA.mesaY) * 0.42, { vista: 'iso', animar });
  }

  aplicarPerfil(perfil) {
    this.perfil = perfil;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, perfil.pixelMax));
    const sombras = !!perfil.sombras;
    this.renderer.shadowMap.enabled = sombras;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.luzChave.castShadow = sombras;
    this.luzChave.shadow.mapSize.set(2048, 2048);
    this.sombra.visible = sombras;
    if (this.peca) this.peca.castShadow = sombras;
    if (this.detalhe) this.detalhe.castShadow = sombras;
    this.cena.traverse((o) => {
      if (o.material) o.material.needsUpdate = true;
    });
    this.redimensionar();
  }

  redimensionar() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.perfil.pixelMax));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.desenhar();
  }

  desenhar() {
    this._ajustarPlanos();
    if (this._pendente) return;
    this._pendente = true;
    requestAnimationFrame(() => {
      this._pendente = false;
      this._ajustarPlanos();
      this.renderer.render(this.cena, this.camera);
      this._conferirPecaNaTela();
    });
  }

  /** Esfera que cobre a peça e a mesa (coordenadas da cena). */
  _esferaCena() {
    // todas as placas (a placa i tem o centro em origemPlaca(i) na cena)
    const n = this.layout ? this.layout.placas : 1;
    const X = IMPRESSORA.mesaX / 2, Y = IMPRESSORA.mesaY / 2;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const o = origemPlaca(i, n);
      x0 = Math.min(x0, o[0] - X); x1 = Math.max(x1, o[0] + X);
      y0 = Math.min(y0, o[1] - Y); y1 = Math.max(y1, o[1] + Y);
    }
    const centro = new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, 0);
    let raio = Math.hypot(x1 - x0, y1 - y0) / 2;
    const p = this._esferaPeca();
    if (p) raio = Math.max(raio, p.centro.distanceTo(centro) + p.raio);
    return { centro, raio };
  }

  /** Esfera da peça inteira (coordenadas da cena), ou null. */
  _esferaPeca() {
    if (!this.caixa) return null;
    const [x0, y0, z0] = this.caixa.min, [x1, y1, z1] = this.caixa.max;
    const centro = new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2).add(this.grupoModelo.position);
    return { centro, raio: Math.max(0.5 * Math.hypot(x1 - x0, y1 - y0, z1 - z0), 0.5) };
  }

  /**
   * "Corte" da câmera para perto e para longe, refeito a cada movimento:
   * chegar bem perto de um detalhe ou ir bem longe não faz a peça sumir.
   */
  _ajustarPlanos() {
    const cam = this.camera;
    const { centro, raio } = this._esferaCena();
    const d = cam.position.distanceTo(centro);
    const longe = d + raio * 1.5 + 50;
    let perto = d - raio * 1.2;
    perto = Math.max(longe / 20000, perto > 0 ? perto * 0.5 : 0, 0.01);
    if (Math.abs(cam.near - perto) > perto * 0.05 || Math.abs(cam.far - longe) > longe * 0.05) {
      cam.near = perto;
      cam.far = longe;
      cam.updateProjectionMatrix();
    }
  }

  /** A peça saiu da tela? O botão "achar a peça" fica em destaque. */
  _conferirPecaNaTela() {
    let fora = false;
    if (this.peca && this.caixa) {
      const [x0, y0, z0] = this.caixa.min, [x1, y1, z1] = this.caixa.max;
      const caixa = new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1)).translate(this.grupoModelo.position);
      this.camera.updateMatrixWorld(true);
      const m = new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
      fora = !new THREE.Frustum().setFromProjectionMatrix(m).intersectsBox(caixa);
    }
    if (fora !== this.pecaFora) {
      this.pecaFora = fora;
      this.container.classList.toggle('peca-fora', fora);
    }
  }

  // --- giro em volta do ponto tocado ------------------------------------------

  /**
   * Um dedo / botão esquerdo gira a vista em volta do ponto da peça que foi tocado
   * (fora da peça: em volta do centro dela). O ponto fica parado na tela.
   */
  _ligarGiro(el) {
    const ativos = new Set();
    let giro = null;
    const parar = () => {
      giro = null;
      this._pivo.hidden = true;
    };
    el.addEventListener('pointerdown', (e) => {
      ativos.add(e.pointerId);
      this._pararAnimacao();
      if (ativos.size > 1) { parar(); return; } // pinça e dois dedos: zoom e arrastar
      // controles desligados = o app pegou o ponteiro (alça do corte); Shift/Ctrl = arrastar
      if (!this.controles.enabled || this._laco || e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey) return;
      giro = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, pivo: null };
    });
    el.addEventListener('pointermove', (e) => {
      if (!giro || e.pointerId !== giro.id) return;
      if (!this.controles.enabled) { parar(); return; }
      if (!giro.pivo) {
        if (Math.hypot(e.clientX - giro.x0, e.clientY - giro.y0) < 3) return;
        // o ponto só é procurado quando o arrasto começa (o toque rápido não paga nada)
        giro.pivo = this.pontoNaTela(giro.x0, giro.y0) || this.centroDaPeca();
        this._mostrarPivo(giro.pivo);
      }
      const h = el.clientHeight || 1;
      this.girar((2 * Math.PI * (e.clientX - giro.x)) / h, (2 * Math.PI * (e.clientY - giro.y)) / h, giro.pivo);
      giro.x = e.clientX;
      giro.y = e.clientY;
    });
    const soltar = (e) => {
      ativos.delete(e.pointerId);
      if (giro && e.pointerId === giro.id) parar();
    };
    el.addEventListener('pointerup', soltar);
    el.addEventListener('pointercancel', soltar);
  }

  _mostrarPivo(p) {
    const [x, y] = this._naTela([p.x - this.grupoModelo.position.x, p.y - this.grupoModelo.position.y, p.z - this.grupoModelo.position.z]);
    const r = this.container.getBoundingClientRect();
    this._pivo.style.left = `${x - r.left}px`;
    this._pivo.style.top = `${y - r.top}px`;
    this._pivo.hidden = false;
  }

  /**
   * Gira a câmera em volta de um ponto da cena: anguloX em volta do eixo Z (vertical),
   * anguloY para cima/baixo (sem passar por cima do polo). Mesmo sentido do three.js.
   */
  girar(anguloX, anguloY, pivo = this.centroDaPeca()) {
    const cam = this.camera, alvo = this.controles.target;
    const Z = new THREE.Vector3(0, 0, 1);
    const aplicar = (q) => {
      cam.position.sub(pivo).applyQuaternion(q).add(pivo);
      alvo.sub(pivo).applyQuaternion(q).add(pivo);
    };
    if (anguloX) aplicar(new THREE.Quaternion().setFromAxisAngle(Z, -anguloX));
    if (anguloY) {
      const o = cam.position.clone().sub(alvo);
      const fi = Math.acos(THREE.MathUtils.clamp(o.z / (o.length() || 1), -1, 1));
      const a = THREE.MathUtils.clamp(-anguloY, 0.01 - fi, Math.PI - 0.01 - fi);
      let eixo = new THREE.Vector3().crossVectors(Z, o);
      if (eixo.lengthSq() < 1e-12) eixo = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
      aplicar(new THREE.Quaternion().setFromAxisAngle(eixo.normalize(), a));
    }
    this.controles.update();
    this.desenhar();
  }

  /** Centro da peça inteira (coordenadas da cena); sem peça, o centro da mesa. */
  centroDaPeca() {
    const p = this._esferaPeca();
    return p ? p.centro : new THREE.Vector3();
  }

  /**
   * Ponto da peça embaixo de (clientX, clientY), em coordenadas da cena, ou null.
   * Lê a profundidade de 5 × 5 pixels em volta (só a peça é desenhada): rápido mesmo
   * com 1 milhão de triângulos.
   */
  pontoNaTela(clientX, clientY) {
    if (!this.peca) return null;
    const canvas = this.renderer.domElement;
    const r = canvas.getBoundingClientRect();
    const cw = Math.max(1, r.width), ch = Math.max(1, r.height);
    const x = clientX - r.left, y = clientY - r.top;
    if (x < 0 || y < 0 || x > cw || y > ch) return null;
    const L = 5, meio = 2;
    this._ajustarPlanos();
    const cam = this.camera;
    const longe = cam.far;
    if (!this._alvoPonto) this._alvoPonto = new THREE.WebGLRenderTarget(L, L, { depthBuffer: true });
    const mat = this._materialProfundidade();
    mat.uniforms.uLonge.value = longe;
    cam.updateMatrixWorld(true); // a câmera pode ter mexido depois do último desenho
    this.grupoModelo.updateMatrixWorld(true);
    const cena = new THREE.Scene();
    for (const m of [this.peca, this.detalhe].filter(Boolean)) {
      // com grupos (peças escondidas ficam sem grupo), a cópia desenha só os mesmos triângulos
      const c = new THREE.Mesh(m.geometry, Array.isArray(m.material) ? m.material.map(() => mat) : mat);
      c.matrixAutoUpdate = false;
      c.matrix.copy(m.matrixWorld);
      c.matrixWorld.copy(m.matrixWorld);
      cena.add(c);
    }
    const px = new Uint8Array(L * L * 4);
    const fundo = this.renderer.getClearColor(new THREE.Color());
    const alfa = this.renderer.getClearAlpha();
    cam.setViewOffset(cw, ch, x - L / 2, y - L / 2, L, L);
    try {
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.setRenderTarget(this._alvoPonto);
      this.renderer.clear();
      this.renderer.render(cena, cam);
      this.renderer.readRenderTargetPixels(this._alvoPonto, 0, 0, L, L, px);
    } finally {
      cam.clearViewOffset();
      this.renderer.setRenderTarget(null);
      this.renderer.setClearColor(fundo, alfa);
    }
    // o pixel do meio; se for a borda da peça, o mais perto dele que tem peça
    let melhor = -1, melhorD = Infinity;
    for (let j = 0; j < L; j++) {
      for (let i = 0; i < L; i++) {
        const k = (j * L + i) * 4;
        if (px[k + 3] === 0) continue;
        const d = (i - meio) ** 2 + (j - meio) ** 2;
        if (d < melhorD) { melhorD = d; melhor = k; }
      }
    }
    if (melhor < 0) return null;
    const prof = ((px[melhor] * 65536 + px[melhor + 1] * 256 + px[melhor + 2]) / 16777215) * longe;
    const ndc = new THREE.Vector2((x / cw) * 2 - 1, -(y / ch) * 2 + 1);
    const raio = new THREE.Raycaster();
    cam.updateMatrixWorld(true);
    raio.setFromCamera(ndc, cam);
    const frente = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const cos = raio.ray.direction.dot(frente);
    if (cos <= 1e-6) return null;
    return raio.ray.origin.clone().addScaledVector(raio.ray.direction, prof / cos);
  }

  _materialProfundidade() {
    if (!this._matProf) {
      this._matProf = new THREE.ShaderMaterial({
        vertexShader: PROFUNDIDADE_VERTICE,
        fragmentShader: PROFUNDIDADE_FRAGMENTO,
        uniforms: { uLonge: { value: 1 } },
        side: THREE.DoubleSide,
      });
    }
    return this._matProf;
  }

  /** Tira a peça da tela e libera a memória da placa de vídeo. */
  limpar() {
    this.limparSelecao();
    this.limparRelevo();
    this.limparCorte();
    this.limparCaixasPecas();
    this.limparArgolas();
    this.limparMedida();
    this.limparMarcas();
    this.limparDivisao();
    this.limparMontagem();
    this.limparRemendo();
    this.limparPreviaTinta();
    this.limparEspelho();
    if (this.peca) {
      this.grupoModelo.remove(this.peca);
      this.peca.geometry.dispose();
      this.peca = null;
    }
    this._tirarDetalhe();
    this._descartarMateriais();
    this.caixa = null;
    this.vazia = false;
    this.trianguloNaTela = 0;
    this.bytesGpu = 0;
    this.desenhar();
  }

  /**
   * Mostra uma malha {posicoes, indices}. A caixa é a da malha completa:
   * a peça é apoiada na mesa (z = 0) e centralizada, só na tela; os dados não mudam.
   */
  mostrar(malhaTela, caixa, aparencia = null) {
    if (!malhaTela.indices.length) {
      // mesa vazia (aba Criar): só a placa, com os pontos já no espaço dela
      this.limpar();
      this.grupoModelo.position.set(-IMPRESSORA.mesaX / 2, -IMPRESSORA.mesaY / 2, 0);
      this.vazia = true;
      return;
    }
    const enquadrarDepois = !this.peca && !this.vazia; // a primeira forma não mexe na vista
    this.vazia = false;
    this.limparSelecao(); // o destaque usa a geometria antiga: o app refaz depois
    this.limparRelevo();
    if (this.peca) {
      this.grupoModelo.remove(this.peca);
      this.peca.geometry.dispose();
    }
    this._tirarDetalhe();
    this.limparRemendo();
    const geo = new THREE.BufferGeometry();
    // A placa de vídeo só aceita precisão simples (o 3MF guarda em dupla).
    const pos = malhaTela.posicoes instanceof Float32Array ? malhaTela.posicoes : new Float32Array(malhaTela.posicoes);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(new THREE.BufferAttribute(malhaTela.indices, 1));
    // cor suave (modelos coloridos): 3 bytes por vértice, sRGB (o material converte)
    if (malhaTela.cores && malhaTela.cores.length === pos.length) geo.setAttribute('color', new THREE.BufferAttribute(malhaTela.cores, 3, true));
    const [x0, y0, z0] = caixa.min, [x1, y1, z1] = caixa.max;
    geo.boundingBox = new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
    geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());
    this.peca = new THREE.Mesh(geo, this._material(this.cores.peca));
    this.peca.castShadow = !!this.perfil.sombras;
    this.peca.name = 'peca';
    this.grupoModelo.add(this.peca);
    if (this.layout.espacoDaPlaca) {
      // espaço da placa do Bambu: o canto da placa 1 é (0, 0); a cena põe o centro dela em (0, 0)
      this.grupoModelo.position.set(-IMPRESSORA.mesaX / 2, -IMPRESSORA.mesaY / 2, 0);
    } else {
      // peça solta (STL/OBJ): apoiada na mesa e no centro da placa 1, só na tela
      this.grupoModelo.position.set(-(x0 + x1) / 2, -(y0 + y1) / 2, -z0);
    }
    this.caixa = caixa;
    this.trianguloNaTela = malhaTela.indices.length / 3;
    this.bytesGpu = pos.byteLength + malhaTela.indices.byteLength + (geo.attributes.color ? malhaTela.cores.byteLength : 0);
    this.bytesCopia = pos === malhaTela.posicoes ? 0 : pos.byteLength;
    if (malhaTela.detalhe && malhaTela.detalhe.posicoes.length) {
      const d = malhaTela.detalhe;
      const gd = new THREE.BufferGeometry();
      gd.setAttribute('position', new THREE.BufferAttribute(d.posicoes, 3));
      gd.boundingBox = geo.boundingBox.clone();
      gd.boundingSphere = geo.boundingSphere.clone();
      this.detalhe = new THREE.Mesh(gd, this._material(this.cores.peca));
      this.detalhe.castShadow = !!this.perfil.sombras;
      this.detalhe.name = 'pintura-fina';
      this.grupoModelo.add(this.detalhe);
      this.trianguloNaTela += d.posicoes.length / 9;
      this.bytesGpu += d.posicoes.byteLength;
    }
    if (aparencia) this.colorir(aparencia.faixas, aparencia.partes, aparencia.detalhe);
    this._ajustarSombra();
    this._ajustarLimites();
    if (enquadrarDepois) this.enquadrar('iso');
    else this.desenhar();
  }

  /**
   * Pinta cada faixa de triângulos (uma por parte) com a cor do filamento.
   * Usa grupos da mesma geometria: não copia nada da malha.
   * @param {{primeiroTriangulo:number, numTriangulos:number}[]} faixas
   * @param {{cor:string, fantasma?:boolean, apagado?:boolean}[]} partes
   */
  colorir(faixas, partes, detalhe = null) {
    if (!this.peca) return;
    if (this.detalhe && detalhe) this._colorirMalha(this.detalhe, detalhe.faixas, detalhe.partes);
    this._colorirMalha(this.peca, faixas, partes);
    this.desenhar();
  }

  _tirarDetalhe() {
    if (!this.detalhe) return;
    this.grupoModelo.remove(this.detalhe);
    this.detalhe.geometry.dispose();
    this.detalhe = null;
  }

  _colorirMalha(malha3d, faixas, partes) {
    const geo = malha3d.geometry;
    geo.clearGroups();
    const materiais = [];
    const indiceDe = new Map();
    let atual = null;
    faixas.forEach((f, k) => {
      if (!f.numTriangulos) return;
      const a = { ...(partes[k] || { cor: '#DFE3E8' }) };
      if (a.oculto) return; // peça escondida: sem grupo, não é desenhada
      // cor suave só onde a geometria tem a cor por vértice (a pintura fina não tem)
      if (a.cores && !geo.attributes.color) a.cores = false;
      const chave = `${a.cor}|${a.fantasma ? 1 : 0}|${a.apagado ? 1 : 0}|${a.cores ? 1 : 0}`;
      if (!indiceDe.has(chave)) {
        indiceDe.set(chave, materiais.length);
        materiais.push(this._material(a.cor, a));
      }
      const mi = indiceDe.get(chave);
      if (atual && atual.materialIndex === mi && atual.start + atual.count === f.primeiroTriangulo * 3) {
        atual.count += f.numTriangulos * 3;
      } else {
        geo.addGroup(f.primeiroTriangulo * 3, f.numTriangulos * 3, mi);
        atual = geo.groups[geo.groups.length - 1];
      }
    });
    malha3d.material = materiais.length ? materiais : this._material(this.cores.peca);
  }

  /** Material por cor, guardado para reaproveitar. */
  _material(cor, { fantasma = false, apagado = false, cores = false } = {}) {
    if (!this._materiais) this._materiais = new Map();
    const c = new THREE.Color(cores ? 0xffffff : cor);
    if (apagado) c.lerp(new THREE.Color(0x6b7280), 0.65);
    const chave = `${c.getHexString()}|${fantasma}|${cores}`;
    if (this._materiais.has(chave)) return this._materiais.get(chave);
    const mat = new THREE.MeshStandardMaterial({
      color: c,
      roughness: 0.6,
      metalness: 0,
      flatShading: true, // normais calculadas na placa de vídeo: não gasta memória
      side: THREE.DoubleSide,
      transparent: fantasma,
      opacity: fantasma ? 0.35 : 1,
      depthWrite: !fantasma,
      vertexColors: !!cores,
    });
    // Triângulos menores que um pixel dão normal inválida (vira ponto preto).
    // Nesse caso usamos uma normal virada para a câmera.
    mat.onBeforeCompile = (shader) => {
      // a cor por vértice vem em sRGB (como a imagem): passa para linear, como o three espera
      if (cores) {
        shader.vertexShader = shader.vertexShader.replace(
          '#include <color_vertex>',
          '#include <color_vertex>\n#ifdef USE_COLOR\nvColor.rgb = mix( vColor.rgb / 12.92, pow( ( vColor.rgb + 0.055 ) / 1.055, vec3( 2.4 ) ), step( 0.04045, vColor.rgb ) );\n#endif',
        );
      }
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_begin>',
        THREE.ShaderChunk.normal_fragment_begin.replace(
          'vec3 normal = normalize( cross( fdx, fdy ) );',
          'vec3 nCruz = cross( fdx, fdy ); vec3 normal = dot( nCruz, nCruz ) > 1e-24 ? normalize( nCruz ) : vec3( 0.0, 0.0, 1.0 );',
        ),
      );
    };
    this._materiais.set(chave, mat);
    return mat;
  }

  _descartarMateriais() {
    if (!this._materiais) return;
    for (const m of this._materiais.values()) m.dispose();
    this._materiais.clear();
  }

  /** Cores das partes na tela (para os testes): [{ cor, triangulos }]. */
  coresNaTela() {
    if (!this.peca) return [];
    const soma = new Map();
    for (const m of [this.peca, this.detalhe]) {
      if (!m) continue;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      const geo = m.geometry;
      const total = geo.index ? geo.index.count : geo.attributes.position.count;
      const grupos = geo.groups.length ? geo.groups : [{ start: 0, count: total, materialIndex: 0 }];
      for (const g of grupos) {
        const cor = `#${mats[g.materialIndex].color.getHexString().toUpperCase()}`;
        soma.set(cor, (soma.get(cor) || 0) + g.count / 3);
      }
    }
    return [...soma].map(([cor, triangulos]) => ({ cor, triangulos }));
  }

  /**
   * Foto quadrada da peça (PNG), para a miniatura do 3MF quando o arquivo não tem uma.
   * Vista 3D, fundo transparente, sem a mesa. so: { min, max, lado, cima } fotografa só o que está
   * dentro da caixa (a cabeça guardada), olhando de "lado" (vetor para a câmera).
   */
  async capturarMiniatura(lado = 512, so = null) {
    if (!this.peca || !this.caixa) return null;
    const alvo = new THREE.WebGLRenderTarget(lado, lado);
    const cam = new THREE.PerspectiveCamera(this.camera.fov, 1, 1, 5000);
    cam.add(...this.camera.children.map((c) => c.clone()));
    let { centro, raio } = this._esferaPeca();
    if (so) {
      centro = new THREE.Vector3(...so.min.map((x, e) => (x + so.max[e]) / 2)).add(this.grupoModelo.position);
      raio = Math.max(0.5 * Math.hypot(...so.min.map((x, e) => so.max[e] - x)), 0.5);
    }
    const dist = (raio / Math.sin(THREE.MathUtils.degToRad(cam.fov) / 2)) * 1.02;
    cam.near = Math.max(0.05, dist / 500);
    cam.far = dist * 40 + 2000;
    cam.position.copy(centro).addScaledVector(so ? new THREE.Vector3(...so.lado).normalize() : VISTAS.iso.clone().normalize(), dist);
    if (so && so.cima) cam.up.set(...so.cima);
    cam.lookAt(centro);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    this.cena.add(cam);
    const planos = this.renderer.clippingPlanes;
    const mesa = this.mesas;
    const estavam = [mesa.visible, this.sombra.visible];
    mesa.visible = false;
    this.sombra.visible = false;
    const fundo = this.renderer.getClearColor(new THREE.Color());
    const alfa = this.renderer.getClearAlpha();
    const px = new Uint8Array(lado * lado * 4);
    try {
      if (so) {
        this.renderer.clippingPlanes = [0, 1, 2].flatMap((e) => {
          const n = new THREE.Vector3().setComponent(e, 1), meio = this.grupoModelo.position.getComponent(e);
          return [new THREE.Plane(n, -(so.min[e] - 0.05 + meio)), new THREE.Plane(n.clone().negate(), so.max[e] + 0.05 + meio)];
        });
      }
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.setRenderTarget(alvo);
      this.renderer.render(this.cena, cam);
      this.renderer.readRenderTargetPixels(alvo, 0, 0, lado, lado, px);
    } finally {
      this.renderer.setRenderTarget(null);
      this.renderer.clippingPlanes = planos;
      this.renderer.setClearColor(fundo, alfa);
      [mesa.visible, this.sombra.visible] = estavam;
      this.cena.remove(cam);
      alvo.dispose();
      this.desenhar();
    }
    // A imagem sai de cabeça para baixo e em cor linear: ajusta para PNG normal (sRGB).
    const tabela = new Uint8Array(256);
    for (let i = 0; i < 256; i++) {
      const l = i / 255;
      tabela[i] = Math.round(255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055));
    }
    const img = new ImageData(lado, lado);
    for (let y = 0; y < lado; y++) {
      const de = (lado - 1 - y) * lado * 4, para = y * lado * 4;
      for (let k = 0; k < lado * 4; k += 4) {
        img.data[para + k] = tabela[px[de + k]];
        img.data[para + k + 1] = tabela[px[de + k + 1]];
        img.data[para + k + 2] = tabela[px[de + k + 2]];
        img.data[para + k + 3] = px[de + k + 3];
      }
    }
    const tela = new OffscreenCanvas(lado, lado);
    tela.getContext('2d').putImageData(img, 0, 0);
    const blob = await tela.convertToBlob({ type: 'image/png' });
    return new Uint8Array(await blob.arrayBuffer());
  }

  _ajustarSombra() {
    const e = this._esferaPeca();
    if (!e) return;
    const sz = this.caixa.tamanho[2];
    const r = Math.max(e.raio * 1.2, 24);
    const s = this.luzChave.shadow.camera;
    s.left = -r; s.right = r; s.top = r; s.bottom = -r;
    s.near = 1; s.far = 4 * r + 600;
    this.luzChave.position.set(e.centro.x - 0.45 * r - 60, e.centro.y - 0.6 * r - 80, sz + r + 200);
    this.luzChave.target.position.set(e.centro.x, e.centro.y, sz / 2);
    s.updateProjectionMatrix();
    this.sombra.position.x = e.centro.x;
    this.sombra.position.y = e.centro.y;
  }

  /**
   * Aponta a câmera para a peça inteira (ou para a mesa, se não houver peça).
   * vista: 'iso', 'frente', 'cima', 'lado' ou nada (mantém a direção atual).
   * animar: transição suave (os botões e teclas); sem animar, é na hora (abrir, testes).
   */
  enquadrar(vista, { animar = false } = {}) {
    if (this.caixa) {
      this.enquadrarCaixa(this.caixa.min, this.caixa.max, { vista, animar });
      return;
    }
    const r = Math.hypot(IMPRESSORA.mesaX, IMPRESSORA.mesaY) / 2;
    this._enquadrarEsfera(new THREE.Vector3(), r, { vista, animar });
  }

  /** Enquadra uma caixa da peça (min/max em mm, coordenadas do modelo): ex. a seleção. "lado": de onde olhar ([x, y, z]). */
  enquadrarCaixa(min, max, { vista, lado, animar = false } = {}) {
    const centro = new THREE.Vector3((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2).add(this.grupoModelo.position);
    const raio = Math.max(0.5 * Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]), 1);
    this._enquadrarEsfera(centro, raio, { vista, lado, animar });
  }

  _enquadrarEsfera(centro, raio, { vista, lado, animar }) {
    let dir;
    if (vista && VISTAS[vista]) dir = VISTAS[vista].clone().normalize();
    else if (lado) dir = new THREE.Vector3(...lado).add(new THREE.Vector3(0, -0.02, 0)).normalize(); // nunca exatamente de cima
    else dir = this.camera.position.clone().sub(this.controles.target).normalize();
    if (!Number.isFinite(dir.x) || dir.lengthSq() === 0) dir = VISTAS.iso.clone().normalize();
    const fovV = THREE.MathUtils.degToRad(this.camera.fov);
    const fovH = 2 * Math.atan(Math.tan(fovV / 2) * this.camera.aspect);
    const dist = (raio / Math.sin(Math.min(fovV, fovH) / 2)) * 1.08;
    this._ajustarLimites();
    this._irPara(centro, centro.clone().addScaledVector(dir, dist), animar);
  }

  /**
   * Centraliza a vista num ponto da cena (o duplo toque): mesma direção e distância,
   * e o giro passa a ser em volta dele.
   */
  centralizarEm(ponto, { animar = true } = {}) {
    const desloc = this.camera.position.clone().sub(this.controles.target);
    this._irPara(ponto.clone(), ponto.clone().add(desloc), animar);
  }

  /** Quanto dá para chegar perto e ir longe (o zoom). */
  _ajustarLimites() {
    const p = this._esferaPeca();
    const cena = this._esferaCena();
    this.controles.minDistance = p ? Math.max(0.3, p.raio * 0.01) : 1;
    this.controles.maxDistance = cena.raio * 25 + 1000;
  }

  /** Leva a câmera até (alvo, posicao), na hora ou com uma transição curta. */
  _irPara(alvo, posicao, animar) {
    this._pararAnimacao();
    const ctl = this.controles, cam = this.camera;
    const reduzir = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const duracao = animar && !reduzir ? (this.perfil.modoLeve ? 180 : 320) : 0;
    if (!duracao) {
      ctl.target.copy(alvo);
      cam.position.copy(posicao);
      ctl.update();
      this.desenhar();
      return;
    }
    // direção (girando), distância e alvo andam juntos: a câmera não passa por dentro da peça
    const a0 = ctl.target.clone();
    const o0 = cam.position.clone().sub(a0), o1 = posicao.clone().sub(alvo);
    const d0 = Math.max(o0.length(), 1e-6), d1 = Math.max(o1.length(), 1e-6);
    const u0 = o0.divideScalar(d0), u1 = o1.divideScalar(d1);
    const giro = new THREE.Quaternion().setFromUnitVectors(u0, u1);
    const parcial = new THREE.Quaternion();
    const t0 = performance.now();
    const passo = () => {
      const t = Math.min(1, (performance.now() - t0) / duracao);
      const e = 1 - (1 - t) ** 3;
      parcial.identity().slerp(giro, e);
      ctl.target.lerpVectors(a0, alvo, e);
      cam.position.copy(ctl.target).addScaledVector(u0.clone().applyQuaternion(parcial), d0 * (d1 / d0) ** e);
      ctl.update();
      this.desenhar();
      this._animacao = t < 1 ? requestAnimationFrame(passo) : 0;
    };
    this._animacao = requestAnimationFrame(passo);
  }

  _pararAnimacao() {
    if (this._animacao) cancelAnimationFrame(this._animacao);
    this._animacao = 0;
  }

  /** A câmera ainda está em transição? (para os testes) */
  get animando() {
    return !!this._animacao;
  }

  /** Posição da câmera (para guardar no projeto). */
  vista() {
    const p = this.camera.position, a = this.controles.target;
    return { posicao: [p.x, p.y, p.z], alvo: [a.x, a.y, a.z] };
  }

  /** Volta a câmera para uma vista guardada (depois de mostrar a peça). */
  aplicarVista(v) {
    if (!v || !Array.isArray(v.posicao) || !Array.isArray(v.alvo)) return;
    if (![...v.posicao, ...v.alvo].every(Number.isFinite)) return;
    this._pararAnimacao();
    this.camera.position.set(...v.posicao);
    this.controles.target.set(...v.alvo);
    this._ajustarLimites();
    this.controles.update();
    this.desenhar();
  }

  // --- seleção -------------------------------------------------------------

  /** Raio do ponto da tela (clientX, clientY) no espaço do modelo: { origem, direcao }. */
  raio(clientX, clientY) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    const raio = new THREE.Raycaster();
    this.camera.updateMatrixWorld(true);
    raio.setFromCamera(ndc, this.camera);
    const desloc = this.grupoModelo.position;
    const o = raio.ray.origin.clone().sub(desloc);
    const d = raio.ray.direction.clone().normalize();
    return { origem: [o.x, o.y, o.z], direcao: [d.x, d.y, d.z] };
  }

  /** Ponto da tela (clientX, clientY) em pixels do canvas, com y para CIMA. */
  pixelDoCanvas(clientX, clientY, largura, altura) {
    const r = this.renderer.domElement.getBoundingClientRect();
    return [((clientX - r.left) / r.width) * largura, (1 - (clientY - r.top) / r.height) * altura];
  }

  /**
   * Mapa de profundidade da peça como está na tela, para "só faces visíveis" e para o laço.
   * Devolve { matriz, largura, altura, profundidade, olho, fatorPixel } (ver js/oficina/nucleo/selecao.js).
   */
  vistaParaSelecao(ladoMax = 1024) {
    const canvas = this.renderer.domElement;
    const cw = Math.max(1, canvas.clientWidth || this.container.clientWidth);
    const ch = Math.max(1, canvas.clientHeight || this.container.clientHeight);
    // até ladoMax pixels no lado maior (no PC de 4 GB: ~3 MB de leitura, uma vez por clique)
    const f = Math.min(Math.min(window.devicePixelRatio || 1, 2), ladoMax / Math.max(cw, ch));
    const W = Math.max(16, Math.round(cw * f));
    const H = Math.max(16, Math.round(ch * f));
    this._ajustarPlanos();
    this.camera.updateMatrixWorld(true);
    this.grupoModelo.updateMatrixWorld(true);
    const longe = this.camera.far;
    const prof = new Float32Array(W * H).fill(Infinity);
    if (this.peca) {
      this._materialProfundidade().uniforms.uLonge.value = longe;
      const alvo = new THREE.WebGLRenderTarget(W, H, { depthBuffer: true });
      const cena = new THREE.Scene();
      const copias = [this.peca, this.detalhe].filter(Boolean).map((m) => {
        const c = new THREE.Mesh(m.geometry, Array.isArray(m.material) ? m.material.map(() => this._matProf) : this._matProf);
        c.matrixAutoUpdate = false;
        c.matrix.copy(m.matrixWorld);
        c.matrixWorld.copy(m.matrixWorld);
        return c;
      });
      cena.add(...copias);
      const px = new Uint8Array(W * H * 4);
      const fundo = this.renderer.getClearColor(new THREE.Color());
      const alfa = this.renderer.getClearAlpha();
      try {
        this.renderer.setClearColor(0x000000, 0);
        this.renderer.setRenderTarget(alvo);
        this.renderer.clear();
        this.renderer.render(cena, this.camera);
        this.renderer.readRenderTargetPixels(alvo, 0, 0, W, H, px);
      } finally {
        this.renderer.setRenderTarget(null);
        this.renderer.setClearColor(fundo, alfa);
        alvo.dispose();
      }
      for (let i = 0, k = 0; i < W * H; i++, k += 4) {
        if (px[k + 3] === 0) continue;
        prof[i] = ((px[k] * 65536 + px[k + 1] * 256 + px[k + 2]) / 16777215) * longe;
      }
    }
    const m = new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse).multiply(this.grupoModelo.matrixWorld);
    const olho = this.camera.position.clone().sub(this.grupoModelo.position);
    return {
      matriz: Float64Array.from(m.elements),
      largura: W,
      altura: H,
      profundidade: prof,
      olho: [olho.x, olho.y, olho.z],
      fatorPixel: (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2)) / H,
    };
  }

  /**
   * Destaque da seleção: { indices (triângulos da malha da tela), pedacos (Float32Array, 9 por pedaço) }.
   * Usa as mesmas posições da peça (não copia a malha).
   */
  mostrarSelecao(d, cor = null) {
    this.limparSelecao();
    if (!this.peca || !d) return;
    if (!this._matSelecao) {
      this._matSelecao = new THREE.MeshBasicMaterial({
        color: this.cores.selecao,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -6,
      });
    }
    let mat = this._matSelecao;
    if (cor) { // balde: a região já na cor do filamento
      mat = this._matRegiao || (this._matRegiao = Object.assign(this._matSelecao.clone(), { opacity: 0.75 }));
      mat.color.set(cor);
    }
    const grupo = new THREE.Group();
    grupo.name = 'selecao';
    grupo.renderOrder = 2;
    if (d.indices && d.indices.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', this.peca.geometry.attributes.position);
      g.setIndex(new THREE.BufferAttribute(d.indices, 1));
      g.boundingBox = this.peca.geometry.boundingBox;
      g.boundingSphere = this.peca.geometry.boundingSphere;
      const m = new THREE.Mesh(g, mat);
      m.renderOrder = 2;
      m.userData.posicaoDaPeca = true;
      grupo.add(m);
    }
    if (d.pedacos && d.pedacos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(d.pedacos, 3));
      g.boundingBox = this.peca.geometry.boundingBox;
      g.boundingSphere = this.peca.geometry.boundingSphere;
      const m = new THREE.Mesh(g, mat);
      m.renderOrder = 2;
      grupo.add(m);
    }
    this.selecao = grupo;
    this.bytesSelecao = (d.indices ? d.indices.byteLength : 0) + (d.pedacos ? d.pedacos.byteLength : 0);
    this.grupoModelo.add(grupo);
    this.desenhar();
  }

  /** Textura em relevo só na tela (fase 5): ver relevo-na-tela.js. Some junto com a peça. */
  mostrarRelevo(itens) {
    this.limparRelevo();
    if (!this.peca || !itens.length) return;
    this.relevo = criarRelevo(this.peca, itens);
    this.peca.add(this.relevo);
    this.desenhar();
  }

  limparRelevo() {
    if (!this.relevo) return;
    this.relevo.removeFromParent();
    soltarRelevo(this.relevo);
    this.relevo = null;
    this.desenhar();
  }

  limparSelecao() {
    if (!this.selecao) return;
    this.grupoModelo.remove(this.selecao);
    for (const m of this.selecao.children) {
      // a posição de uma delas é a da peça: sai antes do dispose (senão a peça perde o buffer)
      if (m.userData.posicaoDaPeca) m.geometry.deleteAttribute('position');
      m.geometry.dispose();
    }
    this.selecao = null;
    this.bytesSelecao = 0;
    this.desenhar();
  }

  // --- pintar (bloco 3.1) ----------------------------------------------------

  /** Material das camadas da pintura: por cima da peça, sem brigar com a malha leve. */
  _materialPorCima(cor, opcoes, folga) {
    const base = this._material(cor, opcoes);
    const m = base.clone();
    m.onBeforeCompile = base.onBeforeCompile; // o clone não leva o ajuste do material
    m.customProgramCacheKey = () => `por-cima-${opcoes && opcoes.cores ? 1 : 0}`;
    m.polygonOffset = true;
    m.polygonOffsetFactor = -2;
    m.polygonOffsetUnits = -folga;
    m.depthWrite = false;
    return m;
  }

  /** Pintura nova por cima da malha leve: { posicoes (9 por pedaço), cores (Uint8, sRGB) }. */
  mostrarRemendo(d) {
    this.limparRemendo();
    if (!this.peca || !d || !d.posicoes.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(d.posicoes, 3));
    g.setAttribute('color', new THREE.BufferAttribute(d.cores, 3, true));
    this.remendo = new THREE.Mesh(g, this._materialPorCima('#FFFFFF', { cores: true }, d.folga || 60));
    this.remendo.name = 'remendo';
    this.remendo.renderOrder = 1;
    this.remendo.frustumCulled = false;
    this.grupoModelo.add(this.remendo);
    this.desenhar();
  }

  limparRemendo() {
    if (!this.remendo) return;
    this.grupoModelo.remove(this.remendo);
    this.remendo.geometry.dispose();
    this.remendo.material.dispose();
    this.remendo = null;
    this.desenhar();
  }

  /** Prévia leve do traço: um disco deitado na superfície em cada ponto do pincel. */
  comecarPreviaTinta(cor) {
    this.limparPreviaTinta();
    this.previaTinta = { malha: null, n: 0, cor };
    this._crescerPreviaTinta(256);
  }

  _crescerPreviaTinta(cabe) {
    const p = this.previaTinta, velha = p.malha;
    if (!p.geo) { p.geo = new THREE.CircleGeometry(1, 28); p.mat = this._materialPorCima(p.cor, {}, 200); }
    p.malha = new THREE.InstancedMesh(p.geo, p.mat, cabe);
    p.malha.frustumCulled = false;
    p.malha.renderOrder = 3;
    p.malha.count = p.n;
    if (velha) {
      p.malha.instanceMatrix.array.set(velha.instanceMatrix.array);
      this.grupoModelo.remove(velha);
      velha.dispose();
    }
    this.grupoModelo.add(p.malha);
  }

  somarPreviaTinta(ponto, normal, raio) {
    const p = this.previaTinta;
    if (!p) return;
    if (p.n >= p.malha.instanceMatrix.count) this._crescerPreviaTinta(p.n * 2);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...normal));
    p.malha.setMatrixAt(p.n++, new THREE.Matrix4().compose(new THREE.Vector3(...ponto), q, new THREE.Vector3(raio, raio, raio)));
    p.malha.count = p.n;
    p.malha.instanceMatrix.needsUpdate = true;
    this.desenhar();
  }

  /** Plano do espelho (pintar): centro e lados em mm, eixo 0 = X, 1 = Y, 2 = Z. */
  mostrarEspelho({ centro, lados, eixo }) {
    this.limparEspelho();
    if (!this.peca) return;
    const [i, j] = [[1, 2], [0, 2], [0, 1]][eixo];
    const canto = (a, b) => { const p = [...centro]; p[i] += (a * lados[i]) / 2; p[j] += (b * lados[j]) / 2; return new THREE.Vector3(...p); };
    const c = [canto(-1, -1), canto(1, -1), canto(1, 1), canto(-1, 1)];
    const g = new THREE.BufferGeometry().setFromPoints(c);
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const linha = new THREE.BufferGeometry().setFromPoints(c);
    const face = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: this.cores.corte, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
    const borda = new THREE.LineLoop(linha, new THREE.LineBasicMaterial({ color: this.cores.corte, transparent: true, opacity: 0.8 }));
    face.renderOrder = 4;
    borda.renderOrder = 5;
    this.espelho = new THREE.Group();
    this.espelho.name = 'espelho';
    this.espelho.add(face, borda);
    this.grupoModelo.add(this.espelho);
    this.desenhar();
  }

  limparEspelho() {
    if (!this.espelho) return;
    this.grupoModelo.remove(this.espelho);
    for (const x of this.espelho.children) { x.geometry.dispose(); x.material.dispose(); }
    this.espelho = null;
    this.desenhar();
  }

  limparPreviaTinta() {
    const p = this.previaTinta;
    if (!p) return;
    this.grupoModelo.remove(p.malha);
    p.malha.dispose();
    p.geo.dispose();
    p.mat.dispose();
    this.previaTinta = null;
    this.desenhar();
  }

  /** Triângulos destacados na tela (para os testes). */
  triangulosDestacados() {
    if (!this.selecao) return 0;
    let n = 0;
    for (const m of this.selecao.children) n += m.geometry.index ? m.geometry.index.count / 3 : m.geometry.attributes.position.count / 3;
    return n;
  }

  // --- corte ---------------------------------------------------------------

  /**
   * Mostra os planos de corte ({ origem, normal }, em mm) e o contorno da seção
   * (segmentos: Float32Array, 6 por segmento). centro/tamanho: da peça, para o
   * tamanho do quadro. O primeiro plano ganha a alça (para arrastar), se alca.
   * Um plano pode ter o próprio quadro: { centro, lado } (só a parte que ele corta).
   * face: contorno convexo (Float32Array, 3 por ponto) da face que vai para a mesa, que
   * aparece esbranquiçada, também através da peça (pôr de pé).
   */
  mostrarCorte({ planos, centro, tamanho, segmentos = null, face = null, cor = this.cores.corte, alca = true }) {
    this.limparCorte();
    if (!planos || (!planos.length && !(segmentos && segmentos.length))) return;
    if (!this._geoPlano) {
      this._geoPlano = new THREE.PlaneGeometry(1, 1);
      this._geoBordaPlano = new THREE.EdgesGeometry(this._geoPlano);
    }
    const mats = this._materiaisCorte || (this._materiaisCorte = new Map());
    if (!mats.has(cor)) {
      mats.set(cor, {
        plano: new THREE.MeshBasicMaterial({ color: cor, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }),
        borda: new THREE.LineBasicMaterial({ color: cor }),
        alca: new THREE.MeshBasicMaterial({ color: cor, depthTest: false, transparent: true, opacity: 0.95 }),
      });
    }
    const m = mats.get(cor);
    const g = new THREE.Group();
    g.name = 'corte';
    const lado = Math.max(tamanho, 1);
    const descartar = [];
    planos.forEach((pl, i) => {
      const n = new THREE.Vector3(...pl.normal).normalize();
      const o = new THREE.Vector3(...pl.origem);
      const c = new THREE.Vector3(...(pl.centro || centro));
      c.addScaledVector(n, -n.dot(c.clone().sub(o)));
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
      const quad = new THREE.Mesh(this._geoPlano, m.plano);
      const borda = new THREE.LineSegments(this._geoBordaPlano, m.borda);
      const ladoPl = pl.lado ? Math.max(pl.lado, 1) : lado;
      for (const x of [quad, borda]) { x.scale.set(ladoPl, ladoPl, 1); x.quaternion.copy(q); x.position.copy(c); x.renderOrder = 3; }
      quad.userData.plano = i;
      g.add(quad, borda);
      if (i === 0 && alca) {
        // alça: seta da normal com uma bolinha na ponta (arrastar move o plano)
        const ponta = c.clone().addScaledVector(n, lado * 0.16);
        const geoSeta = new THREE.BufferGeometry().setFromPoints([c, ponta]);
        const seta = new THREE.Line(geoSeta, m.borda);
        const geoBola = new THREE.SphereGeometry(Math.max(0.6, lado * 0.022), 16, 12);
        const bola = new THREE.Mesh(geoBola, m.alca);
        bola.position.copy(ponta);
        bola.renderOrder = 6;
        seta.renderOrder = 6;
        descartar.push(geoSeta, geoBola);
        g.add(seta, bola);
        g.userData.alca = ponta.clone();
        g.userData.centro = c.clone();
      }
    });
    if (face && face.length >= 9) {
      if (!this._matFaceMesa) this._matFaceMesa = new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false, depthWrite: false, transparent: true, opacity: 0.6, side: THREE.DoubleSide });
      if (!this._matSecao) this._matSecao = new THREE.LineBasicMaterial({ color: this.cores.secao, depthTest: false, transparent: true, opacity: 0.95 });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(face, 3));
      const leque = [];
      for (let i = 1; i + 1 < face.length / 3; i++) leque.push(0, i, i + 1);
      geo.setIndex(leque);
      const branca = new THREE.Mesh(geo, this._matFaceMesa);
      branca.name = 'face-mesa';
      branca.renderOrder = 5;
      const geoBorda = new THREE.BufferGeometry();
      geoBorda.setAttribute('position', geo.getAttribute('position'));
      const borda = new THREE.LineLoop(geoBorda, this._matSecao);
      borda.renderOrder = 7;
      descartar.push(geo, geoBorda);
      g.add(branca, borda);
    }
    if (segmentos && segmentos.length) {
      if (!this._matSecao) this._matSecao = new THREE.LineBasicMaterial({ color: this.cores.secao, depthTest: false, transparent: true, opacity: 0.95 });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(segmentos, 3));
      const l = new THREE.LineSegments(geo, this._matSecao);
      l.renderOrder = 7;
      descartar.push(geo);
      g.add(l);
    }
    g.userData.descartar = descartar;
    this.corte = g;
    this.grupoModelo.add(g);
    this.desenhar();
  }

  limparCorte() {
    if (!this.corte) return;
    this.grupoModelo.remove(this.corte);
    for (const geo of this.corte.userData.descartar || []) geo.dispose();
    this.corte = null;
    this.desenhar();
  }

  // --- peças (modo Peças: escolher, mover) ------------------------------------

  /**
   * Caixas em volta das peças: [{ min, max, aviso }] (mm). As escolhidas em laranja,
   * as com aviso (fora da mesa) em vermelho; aparecem por cima da peça.
   */
  mostrarCaixasPecas(caixas) {
    this.limparCaixasPecas();
    if (!caixas || !caixas.length) return;
    if (!this._geoCaixa) this._geoCaixa = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
    if (!this._matCaixa) {
      this._matCaixa = new THREE.LineBasicMaterial({ color: this.cores.selecao, depthTest: false, transparent: true, opacity: 0.95 });
      this._matCaixaAviso = new THREE.LineBasicMaterial({ color: this.cores.aviso, depthTest: false, transparent: true, opacity: 0.95 });
    }
    const g = new THREE.Group();
    g.name = 'caixas-pecas';
    for (const c of caixas) {
      const l = new THREE.LineSegments(this._geoCaixa, c.aviso ? this._matCaixaAviso : this._matCaixa);
      const t = [0, 1, 2].map((e) => Math.max(0.2, c.max[e] - c.min[e]));
      l.scale.set(t[0], t[1], t[2]);
      l.position.set((c.min[0] + c.max[0]) / 2, (c.min[1] + c.max[1]) / 2, (c.min[2] + c.max[2]) / 2);
      l.renderOrder = 8;
      g.add(l);
    }
    this.caixasPecas = g;
    this.grupoModelo.add(g);
    this.desenhar();
  }

  limparCaixasPecas() {
    if (!this.caixasPecas) return;
    this.grupoModelo.remove(this.caixasPecas);
    this.caixasPecas = null;
    this.desenhar();
  }

  /** Quantas caixas de peça estão na tela (para os testes). */
  numCaixasPecas() {
    return this.caixasPecas ? this.caixasPecas.children.length : 0;
  }

  /**
   * Prévia ao arrastar: guarda as posições da tela dos triângulos das faixas
   * escolhidas (faixas: [{ primeiroTriangulo, numTriangulos }] da malha da tela e
   * da pintura fina) para mexer nelas e voltar exato depois.
   */
  prepararPrevia(faixas, faixasDetalhe = []) {
    if (!this.peca) return null;
    const attr = this.peca.geometry.attributes.position;
    const pos = attr.array, idx = this.peca.geometry.index.array;
    const marca = new Uint8Array(pos.length / 3);
    let n = 0;
    for (const f of faixas) {
      const fim = (f.primeiroTriangulo + f.numTriangulos) * 3;
      for (let i = f.primeiroTriangulo * 3; i < fim; i++) {
        const v = idx[i];
        if (!marca[v]) { marca[v] = 1; n++; }
      }
    }
    const vertices = new Uint32Array(n);
    const orig = new Float32Array(n * 3);
    for (let v = 0, k = 0; v < marca.length; v++) {
      if (!marca[v]) continue;
      vertices[k] = v;
      orig[k * 3] = pos[v * 3]; orig[k * 3 + 1] = pos[v * 3 + 1]; orig[k * 3 + 2] = pos[v * 3 + 2];
      k++;
    }
    const det = [];
    if (this.detalhe && faixasDetalhe.length) {
      const pd = this.detalhe.geometry.attributes.position.array;
      for (const f of faixasDetalhe) {
        const a = f.primeiroTriangulo * 9, b = (f.primeiroTriangulo + f.numTriangulos) * 9;
        if (b > a) det.push({ a, orig: pd.slice(a, b) });
      }
    }
    this.peca.frustumCulled = false;
    if (this.detalhe) this.detalhe.frustumCulled = false;
    return { vertices, orig, det, peca: this.peca, detalhe: this.detalhe };
  }

  /** Mostra a prévia com a transformação T (12 números) aplicada nas posições guardadas. */
  aplicarPrevia(previa, T) {
    if (!previa || previa.peca !== this.peca) return;
    const pos = this.peca.geometry.attributes.position.array;
    const { vertices, orig } = previa;
    let zMin = Infinity;
    for (let k = 0; k < vertices.length; k++) {
      const v = vertices[k] * 3;
      const x = orig[k * 3], y = orig[k * 3 + 1], z = orig[k * 3 + 2];
      pos[v] = x * T[0] + y * T[3] + z * T[6] + T[9];
      pos[v + 1] = x * T[1] + y * T[4] + z * T[7] + T[10];
      pos[v + 2] = x * T[2] + y * T[5] + z * T[8] + T[11];
      if (pos[v + 2] < zMin) zMin = pos[v + 2];
    }
    this.peca.geometry.attributes.position.needsUpdate = true;
    if (previa.detalhe && previa.detalhe === this.detalhe) {
      const pd = this.detalhe.geometry.attributes.position.array;
      for (const { a, orig: o } of previa.det) {
        for (let i = 0; i < o.length; i += 3) {
          const x = o[i], y = o[i + 1], z = o[i + 2];
          pd[a + i] = x * T[0] + y * T[3] + z * T[6] + T[9];
          pd[a + i + 1] = x * T[1] + y * T[4] + z * T[7] + T[10];
          pd[a + i + 2] = x * T[2] + y * T[5] + z * T[8] + T[11];
        }
      }
      this.detalhe.geometry.attributes.position.needsUpdate = true;
    }
    const desloca = T[0] === 1 && T[1] === 0 && T[2] === 0 && T[3] === 0 && T[4] === 1 && T[5] === 0 && T[6] === 0 && T[7] === 0 && T[8] === 1;
    if (this.caixasPecas) {
      // girando ou mudando o tamanho, a caixa antiga só atrapalha: some até soltar
      this.caixasPecas.visible = desloca;
      if (desloca) this.caixasPecas.position.set(T[9], T[10], T[11]);
    }
    if (this.argolas) this.argolas.visible = false;
    this.desenhar();
    return zMin;
  }

  /** Volta as posições guardadas (exatas: a tela pode usar as posições da própria malha). */
  restaurarPrevia(previa) {
    if (!previa) return;
    if (previa.peca === this.peca) {
      const pos = this.peca.geometry.attributes.position.array;
      const { vertices, orig } = previa;
      for (let k = 0; k < vertices.length; k++) {
        const v = vertices[k] * 3;
        pos[v] = orig[k * 3]; pos[v + 1] = orig[k * 3 + 1]; pos[v + 2] = orig[k * 3 + 2];
      }
      this.peca.geometry.attributes.position.needsUpdate = true;
      this.peca.frustumCulled = true;
    }
    if (previa.detalhe && previa.detalhe === this.detalhe) {
      const pd = this.detalhe.geometry.attributes.position.array;
      for (const { a, orig } of previa.det) pd.set(orig, a);
      this.detalhe.geometry.attributes.position.needsUpdate = true;
      this.detalhe.frustumCulled = true;
    }
    if (this.caixasPecas) { this.caixasPecas.position.set(0, 0, 0); this.caixasPecas.visible = true; }
    if (this.argolas) this.argolas.visible = true;
    this.desenhar();
  }

  /**
   * Prévia de uma deformação (proporções e pose do boneco): cada ponto das faixas vai para
   * mover(x, y, z, saida); sobe: mm a mais em Z. As posições de verdade não são tocadas:
   * a tela usa uma cópia até voltarForma().
   */
  deformar(faixas, faixasDetalhe, mover, sobe = 0) {
    if (!this.peca) return;
    const s = [0, 0, 0];
    let d = this.deformada;
    if (!d || d.peca !== this.peca) {
      const attr = this.peca.geometry.attributes.position, idx = this.peca.geometry.index.array, marca = new Uint8Array(attr.array.length / 3);
      for (const f of faixas) for (let i = f.primeiroTriangulo * 3; i < (f.primeiroTriangulo + f.numTriangulos) * 3; i++) marca[idx[i]] = 1;
      d = { peca: this.peca, attr, marca, detalhe: this.detalhe, attrD: this.detalhe ? this.detalhe.geometry.attributes.position : null };
      this.peca.geometry.setAttribute('position', new THREE.BufferAttribute(attr.array.slice(), 3));
      this.peca.frustumCulled = false;
      if (d.detalhe) {
        d.detalhe.geometry.setAttribute('position', new THREE.BufferAttribute(d.attrD.array.slice(), 3));
        d.detalhe.frustumCulled = false;
      }
      this.deformada = d;
    }
    const a = d.attr.array, novo = this.peca.geometry.attributes.position;
    for (let v = 0; v < d.marca.length; v++) {
      if (!d.marca[v]) continue;
      mover(a[v * 3], a[v * 3 + 1], a[v * 3 + 2], s);
      novo.array[v * 3] = s[0]; novo.array[v * 3 + 1] = s[1]; novo.array[v * 3 + 2] = s[2] + sobe;
    }
    novo.needsUpdate = true;
    if (d.detalhe) {
      const b = d.attrD.array, nd = d.detalhe.geometry.attributes.position;
      for (const f of faixasDetalhe) for (let i = f.primeiroTriangulo * 9; i < (f.primeiroTriangulo + f.numTriangulos) * 9; i += 3) {
        mover(b[i], b[i + 1], b[i + 2], s);
        nd.array[i] = s[0]; nd.array[i + 1] = s[1]; nd.array[i + 2] = s[2] + sobe;
      }
      nd.needsUpdate = true;
    }
    this.desenhar();
  }

  /** Acaba a prévia da deformação: a tela volta a usar as posições de verdade. */
  voltarForma() {
    const d = this.deformada;
    this.deformada = null;
    if (!d || d.peca !== this.peca) return;
    this.peca.geometry.setAttribute('position', d.attr);
    this.peca.frustumCulled = true;
    if (d.detalhe && d.detalhe === this.detalhe) { d.detalhe.geometry.setAttribute('position', d.attrD); d.detalhe.frustumCulled = true; }
    this.desenhar();
  }

  /**
   * Argolas de girar (modo Peças): três círculos em volta do centro da escolha,
   * vermelho = eixo X, verde = Y, azul = Z. raio em mm.
   */
  mostrarArgolas(centro, raio) {
    this.limparArgolas();
    const g = new THREE.Group();
    g.name = 'argolas';
    const N = 96;
    const cores = { x: 0xff5a5a, y: 0x5ad16b, z: 0x4cc3ff };
    const descartar = [];
    for (const eixo of ['x', 'y', 'z']) {
      const pts = [];
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        const c = Math.cos(a) * raio, s = Math.sin(a) * raio;
        pts.push(eixo === 'x' ? new THREE.Vector3(0, c, s) : eixo === 'y' ? new THREE.Vector3(c, 0, s) : new THREE.Vector3(c, s, 0));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({ color: cores[eixo], depthTest: false, transparent: true, opacity: 0.95 });
      const l = new THREE.LineLoop(geo, mat);
      l.renderOrder = 9;
      l.userData.eixo = eixo;
      descartar.push(geo, mat);
      g.add(l);
    }
    g.position.set(...centro);
    g.userData = { descartar, centro: [...centro], raio, pontos: N };
    this.argolas = g;
    this.grupoModelo.add(g);
    this.desenhar();
  }

  limparArgolas() {
    if (!this.argolas) return;
    this.grupoModelo.remove(this.argolas);
    for (const x of this.argolas.userData.descartar || []) x.dispose();
    this.argolas = null;
    this.desenhar();
  }

  /** Mostra ou esconde as argolas (durante o arrasto, por exemplo). */
  argolasVisiveis(sim) {
    if (this.argolas) { this.argolas.visible = !!sim; this.desenhar(); }
  }

  /** Argola embaixo do ponteiro ('x', 'y', 'z') ou null. tol em pixels. */
  pegarArgola(clientX, clientY, tol = 12) {
    if (!this.argolas || !this.argolas.visible) return null;
    const { centro } = this.argolas.userData;
    let melhor = null, melhorD = tol;
    for (const l of this.argolas.children) {
      const p = l.geometry.attributes.position.array;
      const n = p.length / 3;
      let ant = null;
      for (let i = 0; i <= n; i++) {
        const k = (i % n) * 3;
        const q = this._naTela([p[k] + centro[0], p[k + 1] + centro[1], p[k + 2] + centro[2]]);
        if (ant) {
          const d = distanciaAoSegmento(clientX, clientY, ant, q);
          if (d < melhorD) { melhorD = d; melhor = l.userData.eixo; }
        }
        ant = q;
      }
    }
    return melhor;
  }

  /** Ponto do modelo (mm) em pixels da tela (clientX, clientY). */
  pontoParaTela(p) {
    return this._naTela(p);
  }

  /** O eixo aponta para a câmera? (+1 ou −1: decide o sentido do giro ao arrastar a argola) */
  ladoDoEixo(eixo) {
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    const v = { x: dir.x, y: dir.y, z: dir.z }[eixo];
    return v <= 0 ? 1 : -1;
  }

  // --- régua de medir -----------------------------------------------------------

  /** Mostra a medida: os pontos tocados (1 ou 2, em mm) e a linha entre eles. */
  mostrarMedida(pontos) {
    this.limparMedida();
    if (!pontos || !pontos.length) return;
    const g = new THREE.Group();
    g.name = 'medida';
    const mat = new THREE.LineBasicMaterial({ color: this.cores.medida, depthTest: false, transparent: true });
    const matBola = new THREE.MeshBasicMaterial({ color: this.cores.medida, depthTest: false, transparent: true });
    const raio = Math.max(0.4, (this.caixa ? Math.hypot(...this.caixa.tamanho) : 50) * 0.008);
    const geoBola = new THREE.SphereGeometry(raio, 12, 8);
    const descartar = [mat, matBola, geoBola];
    for (const p of pontos) {
      const b = new THREE.Mesh(geoBola, matBola);
      b.position.set(...p);
      b.renderOrder = 10;
      g.add(b);
    }
    if (pontos.length === 2) {
      const geo = new THREE.BufferGeometry().setFromPoints(pontos.map((p) => new THREE.Vector3(...p)));
      const l = new THREE.Line(geo, mat);
      l.renderOrder = 10;
      descartar.push(geo);
      g.add(l);
    }
    g.userData.descartar = descartar;
    this.medida = g;
    this.grupoModelo.add(g);
    this.desenhar();
  }

  limparMedida() {
    if (!this.medida) return;
    this.grupoModelo.remove(this.medida);
    for (const x of this.medida.userData.descartar || []) x.dispose();
    this.medida = null;
    this.desenhar();
  }

  // --- marcas do conserto (1.11a) -------------------------------------------------

  /**
   * Marca na peça os pontos com problema (ou o que o conserto mudou), por cima de tudo:
   *   linhas:     [{ pos: Float32Array (6 por segmento, mm), cor }]   (bordas de furos, leques)
   *   triangulos: [{ pos: Float32Array (9 por triângulo), cor }]      (faces viradas, sujeira…)
   *   pontos:     [{ pos: Float32Array (3 por ponto), cor }]          (partes se atravessando)
   * As posições são as da malha (mm, espaço da placa): vão no grupo do modelo.
   */
  mostrarMarcas(dados = {}) {
    this.limparMarcas();
    const g = this._montarMarcas(dados, 'marcas');
    if (!g) { this.desenhar(); return; }
    this.marcas = g;
    this.bytesMarcas = g.userData.bytes;
    this.grupoModelo.add(g);
    this.desenhar();
  }

  /**
   * Prévia da divisão (2.4): cada parte pintada de uma cor, com o número por cima.
   * Mesmo formato das marcas (triangulos, linhas, rotulos), num grupo à parte.
   */
  mostrarDivisao(dados = {}) {
    this.limparDivisao();
    const g = this._montarMarcas(dados, 'divisao');
    if (!g) { this.desenhar(); return; }
    this.divisao = g;
    this.grupoModelo.add(g);
    this.desenhar();
  }

  limparDivisao() {
    if (!this.divisao) return;
    this.grupoModelo.remove(this.divisao);
    for (const x of this.divisao.userData.descartar || []) x.dispose();
    this.divisao = null;
    this.desenhar();
  }

  /** Quantos números de parte estão na tela (para os testes). */
  contarDivisao() {
    return this.divisao ? this.divisao.children.filter((x) => x.isSprite).length : 0;
  }

  /**
   * Montagem (2.4b): os números das partes e, com "solidos", a peça montada só na tela
   * (cada parte numa cópia dos triângulos da tela, já no lugar dela na montagem, da cor
   * dela). Com sólidos, a peça de verdade some até limpar.
   * dados: { rotulos: [{ pos, texto, fundo, … }], solidos: [{ pos: Float32Array (9 por triângulo), cor, fantasma? }] }
   */
  mostrarMontagem({ rotulos = [], solidos = [] } = {}) {
    this.limparMontagem();
    const g = this._montarMarcas({ rotulos }, 'montagem') || Object.assign(new THREE.Group(), { name: 'montagem' });
    if (!g.userData.descartar) g.userData.descartar = [];
    let n = 0;
    for (const s of solidos) {
      if (!s.pos || !s.pos.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(s.pos, 3));
      geo.computeBoundingSphere();
      g.userData.descartar.push(geo);
      const malha = new THREE.Mesh(geo, this._material(s.cor, { fantasma: !!s.fantasma })); // material guardado: não descarta
      if (s.fantasma) malha.renderOrder = 2;
      malha.name = 'parte-montada';
      g.add(malha);
      n++;
    }
    if (!g.children.length) { this.desenhar(); return; }
    if (n) {
      const esconder = [this.peca, this.detalhe, this.caixasPecas, this.argolas].filter((x) => x && x.visible);
      for (const x of esconder) x.visible = false;
      g.userData.escondidos = esconder;
    }
    this.montagem = g;
    this.grupoModelo.add(g);
    this.desenhar();
  }

  limparMontagem() {
    if (!this.montagem) return;
    this.grupoModelo.remove(this.montagem);
    for (const x of this.montagem.userData.descartar || []) x.dispose();
    for (const x of this.montagem.userData.escondidos || []) x.visible = true;
    this.montagem = null;
    this.desenhar();
  }

  /** Quantos números e partes montadas estão na tela (para os testes). */
  contarMontagem() {
    if (!this.montagem) return { numeros: 0, partes: 0 };
    const c = this.montagem.children;
    return { numeros: c.filter((x) => x.isSprite).length, partes: c.filter((x) => x.name === 'parte-montada').length };
  }

  _montarMarcas({ linhas = [], triangulos = [], pontos = [], rotulos = [] } = {}, nome = 'marcas') {
    const g = new THREE.Group();
    g.name = nome;
    const descartar = [];
    let bytes = 0;
    const geoDe = (pos) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.computeBoundingSphere();
      descartar.push(geo);
      bytes += pos.byteLength;
      return geo;
    };
    for (const t of triangulos) {
      if (!t.pos || !t.pos.length) continue;
      const mat = new THREE.MeshBasicMaterial({
        color: t.cor, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide,
        depthTest: !t.porCima, // porCima: aparece mesmo atrás de outra coisa
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6,
      });
      descartar.push(mat);
      const m = new THREE.Mesh(geoDe(t.pos), mat);
      m.renderOrder = t.porCima ? 11 : 4;
      g.add(m);
    }
    for (const l of linhas) {
      if (!l.pos || !l.pos.length) continue;
      // por cima da peça: o furo do outro lado também aparece
      const mat = new THREE.LineBasicMaterial({ color: l.cor, depthTest: false, transparent: true, opacity: 0.95 });
      descartar.push(mat);
      const s = new THREE.LineSegments(geoDe(l.pos), mat);
      s.renderOrder = 11;
      g.add(s);
    }
    for (const p of pontos) {
      if (!p.pos || !p.pos.length) continue;
      const raio = Math.max(0.5, (this.caixa ? Math.hypot(...this.caixa.tamanho) : 50) * 0.01);
      const geoBola = new THREE.SphereGeometry(raio, 12, 8);
      const mat = new THREE.MeshBasicMaterial({ color: p.cor, depthTest: false, transparent: true, opacity: 0.9 });
      descartar.push(geoBola, mat);
      for (let i = 0; i + 2 < p.pos.length; i += 3) {
        const b = new THREE.Mesh(geoBola, mat);
        b.position.set(p.pos[i], p.pos[i + 1], p.pos[i + 2]);
        b.renderOrder = 11;
        g.add(b);
      }
    }
    // rótulos: [{ pos: [x, y, z], texto, fundo, tamanho }] (os números das partes), por cima de tudo
    for (const r of rotulos) {
      const s = this._rotulo(String(r.texto), { fundo: r.fundo, borda: r.borda, cor: r.cor, porCima: true, tamanho: r.tamanho || 18, nome: !!r.nome });
      s.position.set(r.pos[0], r.pos[1], r.pos[2]);
      descartar.push({ dispose: s.userData.descartar });
      g.add(s);
    }
    if (!g.children.length) {
      for (const x of descartar) x.dispose();
      return null;
    }
    g.userData.descartar = descartar;
    g.userData.bytes = bytes;
    return g;
  }

  limparMarcas() {
    if (!this.marcas) return;
    this.grupoModelo.remove(this.marcas);
    for (const x of this.marcas.userData.descartar || []) x.dispose();
    this.marcas = null;
    this.bytesMarcas = 0;
    this.desenhar();
  }

  /** Quantas marcas estão na tela (para os testes). */
  contarMarcas() {
    return this.marcas ? this.marcas.children.length : 0;
  }

  /**
   * Ponto do plano horizontal z = altura embaixo de (clientX, clientY), em mm do
   * modelo, ou null (a câmera olha de lado demais).
   */
  pontoNoChao(clientX, clientY, altura = 0) {
    const { origem, direcao } = this.raio(clientX, clientY);
    if (Math.abs(direcao[2]) < 0.02) return null;
    const t = (altura - origem[2]) / direcao[2];
    if (!(t > 0)) return null;
    return [origem[0] + direcao[0] * t, origem[1] + direcao[1] * t, altura];
  }

  /** Ponto (clientX, clientY) em pixels da tela de um ponto do modelo (mm). */
  _naTela(p) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.camera.updateMatrixWorld(true);
    const v = new THREE.Vector3(p[0], p[1], p[2]).add(this.grupoModelo.position).project(this.camera);
    return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
  }

  /**
   * O ponteiro está na alça do plano (ou no plano, sem a peça na frente)?
   * distanciaPeca: distância até a peça nesse ponto (ou uma função que calcula, só se precisar).
   * Devolve null ou { pixelsPorMm: [dx, dy] } (quanto a tela anda por 1 mm na normal).
   */
  pegarPlano(clientX, clientY, normal, distanciaPeca = Infinity) {
    if (!this.corte || !this.corte.userData.alca) return null;
    const alca = this.corte.userData.alca, c = this.corte.userData.centro;
    const pa = this._naTela([alca.x, alca.y, alca.z]);
    const pc = this._naTela([c.x, c.y, c.z]);
    const pn = this._naTela([c.x + normal[0], c.y + normal[1], c.z + normal[2]]);
    const porMm = [pn[0] - pc[0], pn[1] - pc[1]];
    const perto = Math.hypot(clientX - pa[0], clientY - pa[1]) <= 30;
    if (!perto) {
      // no quadro do plano, sem a peça na frente
      const r = this.renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
      const raio = new THREE.Raycaster();
      raio.setFromCamera(ndc, this.camera);
      const quads = this.corte.children.filter((x) => x.userData.plano === 0);
      const hit = raio.intersectObjects(quads, false)[0];
      if (!hit) return null;
      const peca = typeof distanciaPeca === 'function' ? distanciaPeca() : distanciaPeca;
      if (hit.distance > peca) return null;
    }
    if (Math.hypot(porMm[0], porMm[1]) < 1e-6) return null; // plano de frente para a câmera: não dá para arrastar
    return { pixelsPorMm: porMm };
  }

  /** Planos na tela (para os testes). */
  planosNaTela() {
    if (!this.corte) return 0;
    return this.corte.children.filter((x) => x.userData.plano != null).length;
  }

  /** A face que vai para a mesa está na tela? (para os testes) */
  faceDaMesaNaTela() {
    return !!(this.corte && this.corte.getObjectByName('face-mesa'));
  }

  /** Segmentos do contorno do corte na tela (para os testes). */
  segmentosNaTela() {
    if (!this.corte) return 0;
    const l = this.corte.children.find((x) => x.isLineSegments && x.material === this._matSecao);
    return l ? l.geometry.attributes.position.count / 2 : 0;
  }

  /** Com o laço ligado, o arrastar de um dedo / botão esquerdo desenha em vez de girar. */
  modoLaco(ligado) {
    this._laco = !!ligado;
    this.controles.mouseButtons.LEFT = ligado ? null : THREE.MOUSE.ROTATE;
    this.controles.touches.ONE = ligado ? null : THREE.TOUCH.ROTATE;
  }

  infoGpu() {
    const i = this.renderer.info;
    return { geometrias: i.memory.geometries, chamadas: i.render.calls, triangulos: i.render.triangles };
  }
}
