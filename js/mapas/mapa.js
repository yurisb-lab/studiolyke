// O mapa dos Mapas: Leaflet com os ladrilhos do OpenStreetMap e a moldura parada no meio.
// O Yuri arrasta e dá zoom no mapa; o que fica dentro da moldura é a área da peça.
// A área é guardada como centro + largura no chão (m), não como zoom: assim ela é a mesma
// no PC e no celular, mesmo com telas de tamanhos diferentes.

import { SERVICOS_MAPA } from '../config.js';
import { metrosPorPixel, zoomPara } from './geo.js';

const MARGEM = 28; // px entre a moldura e a borda do mapa (mínimo)
const MARGEM_CIMA = 56; // px em cima e embaixo (o rótulo das medidas fica no alto)

/**
 * Cria o mapa em "elemento" (vazio) e liga a moldura (elemento já na página).
 * aoMudar({ centro, larguraArea }) é chamado quando o Yuri termina de mexer no mapa;
 * aoMover(...) a cada quadro enquanto mexe (para o rótulo acompanhar).
 */
export function criarMapa(L, elemento, moldura, { aoMudar = () => {}, aoMover = () => {} } = {}) {
  const mapa = L.map(elemento, {
    zoomSnap: 0, // zoom contínuo: a pinça e a rodinha deixam a área do tamanho exato
    zoomDelta: 0.5,
    wheelPxPerZoomLevel: 90,
    minZoom: 3,
    maxZoom: 18,
    worldCopyJump: true,
    attributionControl: true,
    zoomControl: false,
  });
  mapa.attributionControl.setPrefix(false);
  // botões de zoom à direita (à esquerda fica o rótulo das medidas)
  L.control.zoom({ position: 'topright', zoomInTitle: 'Aproximar', zoomOutTitle: 'Afastar' }).addTo(mapa);
  L.tileLayer(SERVICOS_MAPA.ladrilhos, {
    maxZoom: 19,
    attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
    crossOrigin: true,
  }).addTo(mapa);

  let proporcao = 1;
  let formato = 'quadrado';
  let mexendo = false; // o próprio app está mudando a vista (não avisa como se fosse o Yuri)

  /** Tamanho da moldura na tela (px), cabendo no mapa com a proporção da peça. */
  function tamanhoMoldura() {
    const t = mapa.getSize();
    const larg = Math.max(60, t.x - 2 * MARGEM);
    const alt = Math.max(60, t.y - 2 * MARGEM_CIMA);
    const w = Math.min(larg, alt * proporcao);
    return { w, h: w / proporcao };
  }

  function desenharMoldura() {
    const { w, h } = tamanhoMoldura();
    moldura.style.width = `${w}px`;
    moldura.style.height = `${h}px`;
    moldura.classList.toggle('circulo', formato === 'circulo');
  }

  /** A área que está dentro da moldura agora. */
  function area() {
    const c = mapa.getCenter();
    const { w } = tamanhoMoldura();
    return { centro: [c.lat, c.lng], larguraArea: w * metrosPorPixel(mapa.getZoom(), c.lat) };
  }

  /** Leva o mapa até a área (centro [lat, lon] e largura no chão em m). */
  function irPara(centro, larguraArea, { animar = false } = {}) {
    const { w } = tamanhoMoldura();
    const z = Math.max(mapa.getMinZoom(), Math.min(mapa.getMaxZoom(), zoomPara(larguraArea, w, centro[0])));
    mexendo = true;
    mapa.setView(centro, z, { animate: animar });
    mexendo = false;
  }

  /** Enquadra os limites de um lugar ({ sul, norte, oeste, leste }) dentro da moldura. */
  function irParaLimites(lim, { animar = true } = {}) {
    const { w, h } = tamanhoMoldura();
    const c = [(lim.sul + lim.norte) / 2, (lim.oeste + lim.leste) / 2];
    // largura no chão que faz o lugar caber inteiro na moldura (folga de 8 %)
    const p0 = mapa.project([lim.norte, lim.oeste], 0), p1 = mapa.project([lim.sul, lim.leste], 0);
    const mpp0 = metrosPorPixel(0, c[0]);
    const largura = Math.abs(p1.x - p0.x) * mpp0, altura = Math.abs(p1.y - p0.y) * mpp0;
    const larguraArea = Math.max(largura, altura * (w / h)) * 1.08;
    irPara(c, Math.max(300, larguraArea), { animar });
    return area();
  }

  function definirMoldura(novoFormato, novaProporcao) {
    const antes = area();
    formato = novoFormato;
    proporcao = novaProporcao > 0 ? novaProporcao : 1;
    desenharMoldura();
    irPara(antes.centro, antes.larguraArea); // a moldura mudou de tamanho: mantém a área
  }

  mapa.on('move zoom', () => { if (!mexendo) aoMover(area()); });
  mapa.on('moveend', () => { if (!mexendo) aoMudar(area()); });

  // o mapa mudou de tamanho (girar o celular, abrir a gaveta): mantém a área
  let ultima = null;
  const observador = new ResizeObserver(() => {
    if (!mapa._loaded) return; // ainda sem vista: quem cria o mapa chama irPara logo em seguida
    if (!elemento.clientWidth || !elemento.clientHeight) return; // escondido (vista 3D): guarda a última área
    const antes = ultima || area();
    mapa.invalidateSize({ animate: false });
    desenharMoldura();
    irPara(antes.centro, antes.larguraArea);
  });
  mapa.on('moveend', () => { ultima = area(); });
  observador.observe(elemento);

  desenharMoldura();

  /** Primeira vista: sem avisar (quem cria o mapa já sabe a área). */
  function iniciar(centro, larguraArea, novoFormato, novaProporcao) {
    formato = novoFormato;
    proporcao = novaProporcao > 0 ? novaProporcao : 1;
    desenharMoldura();
    irPara(centro, larguraArea);
    ultima = area();
  }

  // formato "município": o contorno desenhado e o mapa parado (a área é a caixa do contorno)
  let camadaContorno = null;
  function mostrarContorno(geojson) {
    if (camadaContorno) { camadaContorno.remove(); camadaContorno = null; }
    moldura.classList.toggle('contorno', !!geojson);
    if (!geojson) return;
    const cor = getComputedStyle(moldura).borderTopColor || '#e8590c';
    camadaContorno = L.geoJSON(geojson, { interactive: false, style: { color: cor, weight: 3, opacity: 1, fillColor: cor, fillOpacity: 0.12 } }).addTo(mapa);
  }
  const INTERACOES = ['dragging', 'touchZoom', 'doubleClickZoom', 'scrollWheelZoom', 'boxZoom', 'keyboard'];
  function travar(sim) {
    for (const k of INTERACOES) if (mapa[k]) mapa[k][sim ? 'disable' : 'enable']();
    elemento.classList.toggle('travado', sim);
    const zoom = elemento.querySelector('.leaflet-control-zoom');
    if (zoom) zoom.hidden = sim;
  }

  // M2c: as ruas (e rios, ferrovia, trilhas) escolhidas, desenhadas na largura que terão na
  // peça. grupos: [{ cor, mm, tracejado, linhas: [[[lat, lon], …], …] }]; metrosPorMm: a
  // escala da peça (m de chão por mm). Num canvas só (leve mesmo com milhares de ruas).
  const pintor = L.canvas({ padding: 0.3 });
  let camadaLinhas = null;
  let desenho = null;
  const espessura = (mm) => {
    const c = mapa.getCenter();
    return Math.max(1, (mm * desenho.metrosPorMm) / metrosPorPixel(mapa.getZoom(), c.lat));
  };
  function mostrarLinhas(grupos, metrosPorMm) {
    if (camadaLinhas) { camadaLinhas.remove(); camadaLinhas = null; }
    desenho = grupos && grupos.length && metrosPorMm > 0 ? { grupos, metrosPorMm } : null;
    if (!desenho) return 0;
    camadaLinhas = L.layerGroup();
    let n = 0;
    for (const g of grupos) {
      if (!g.linhas.length) continue;
      const linha = L.polyline(g.linhas, { renderer: pintor, interactive: false, color: g.cor, opacity: 0.9, weight: espessura(g.mm), lineCap: 'round', lineJoin: 'round', dashArray: g.tracejado || null });
      linha._mm = g.mm;
      camadaLinhas.addLayer(linha);
      n += g.linhas.length;
    }
    camadaLinhas.addTo(mapa);
    return n;
  }
  mapa.on('zoomend', () => {
    if (!camadaLinhas || !desenho) return;
    camadaLinhas.eachLayer((l) => l.setStyle({ weight: espessura(l._mm) }));
  });

  /**
   * A imagem do mapa que está dentro da moldura (só os ladrilhos: sem a moldura, as linhas
   * ou o contorno por cima), reduzida para no máximo "lado" px. No círculo, o que fica fora
   * dele sai transparente. Devolve o ImageData, ou null se o mapa está escondido, ainda sem
   * ladrilhos ou se o navegador não deixar ler os pixels.
   */
  function imagemDaMoldura(lado = 240) {
    const caixa = moldura.getBoundingClientRect();
    if (!caixa.width || !caixa.height) return null;
    const imgs = [...elemento.querySelectorAll('.leaflet-tile-pane img.leaflet-tile-loaded')];
    if (!imgs.length) return null;
    const f = Math.min(1, lado / Math.max(caixa.width, caixa.height));
    const w = Math.max(1, Math.round(caixa.width * f)), h = Math.max(1, Math.round(caixa.height * f));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (formato === 'circulo') {
      ctx.beginPath();
      ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
      ctx.clip();
    }
    let desenhados = 0;
    for (const img of imgs) {
      const r = img.getBoundingClientRect();
      if (r.right < caixa.left || r.left > caixa.right || r.bottom < caixa.top || r.top > caixa.bottom) continue;
      if (getComputedStyle(img.parentElement).opacity === '0') continue; // nível de zoom saindo
      ctx.drawImage(img, (r.left - caixa.left) * f, (r.top - caixa.top) * f, r.width * f, r.height * f);
      desenhados++;
    }
    if (!desenhados) return null;
    try {
      return ctx.getImageData(0, 0, w, h);
    } catch (e) {
      console.warn('Não deu para ler as cores do mapa:', e);
      return null;
    }
  }

  return {
    mapa,
    imagemDaMoldura,
    mostrarLinhas,
    iniciar,
    mostrarContorno,
    travar,
    area,
    irPara: (centro, larguraArea, op) => { irPara(centro, larguraArea, op); ultima = area(); },
    irParaLimites: (lim, op) => { const a = irParaLimites(lim, op); ultima = a; return a; },
    definirMoldura,
    tamanhoMoldura,
  };
}
