// Seção: abrir um desenho SVG (aba Criar, C4d). O arquivo é lido aqui na página com o SVGLoader do
// three.js (MIT); as camadas de cor são de js/oficina/nucleo/camadas-svg.js. No fim, cada cor vira
// uma forma "desenho" com o filamento dela, todas juntas numa peça só.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { CDN } from '../../config.js';
import { trazer } from '../../base/rede.js';
import { deContornos, inflar, poligonos, riscoGrosso, unir } from '../../base/formas2d.js';
import { corDoFilamento, filamentoDaParte, numFilamentos } from '../../base/projeto.js';
import { origemPlaca } from '../../base/placas.js';
import { translacao } from '../../base/pecas.js';
import { IMPRESSORA } from '../../config.js';
import { avisar } from '../../base/ui/paineis.js';
import { coresDasPintas, juntarCores, paraTracado } from '../nucleo/camadas-svg.js';
import { estado } from '../estado.js';
import { carregarClipper } from './letras.js';
import { executarPesada } from './recortar.js';
import { placaDaVista } from './organizar.js';

const BASE = 100; // mm do lado maior, enquanto o tamanho não foi escolhido
const MAX_CORES = 12;

/** Uma cor escrita de qualquer jeito vira #rrggbb (degradê: a primeira cor dele). '' = sem cor. */
function corDe(texto, doc) {
  let s = String(texto == null ? '' : texto).trim();
  if (!s || s === 'none' || s === 'transparent') return '';
  const url = /url\(["']?#([^"')]+)/.exec(s);
  if (url) {
    let g = doc.getElementById(url[1]);
    for (let i = 0; g && !g.querySelector('stop') && i < 5; i++) g = doc.getElementById((g.getAttribute('href') || g.getAttribute('xlink:href') || '#').slice(1));
    const p = g && g.querySelector('stop');
    s = (p && (p.getAttribute('stop-color') || (/stop-color:\s*([^;]+)/.exec(p.getAttribute('style') || '') || [])[1])) || '#808080';
  }
  if (s === 'currentColor') s = '#000000';
  const ctx = corDe.ctx || (corDe.ctx = document.createElement('canvas').getContext('2d'));
  ctx.fillStyle = '#000000';
  ctx.fillStyle = s;
  const c = ctx.fillStyle;
  if (c[0] === '#') return c;
  const n = (c.match(/[\d.]+/g) || []).map(Number);
  return n[3] === 0 ? '' : `#${n.slice(0, 3).map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`;
}

/** Lê o SVG: { pintas: [{ cor, forma }] (lado maior = 100 mm, no meio), largura, altura, avisos }. */
export async function lerSvg(texto) {
  await carregarClipper();
  const { SVGLoader } = await trazer(() => import(`${CDN.threeAddons}loaders/SVGLoader.js`));
  const doc = new DOMParser().parseFromString(texto, 'image/svg+xml');
  if (doc.querySelector('parsererror') || !doc.querySelector('svg')) throw new Error('Este arquivo não é um SVG que o app consegue ler.');
  const { paths } = new SVGLoader().parse(texto), lidas = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of paths) {
    const e = p.userData.style || {};
    if (e.visibility === 'hidden' || e.opacity === 0) continue;
    const cheio = e.fillOpacity === 0 ? '' : corDe(e.fill === undefined ? '#000000' : e.fill, doc), risco = e.strokeOpacity === 0 || !(e.strokeWidth > 0) ? '' : corDe(e.stroke, doc);
    if (!cheio && !risco) continue;
    const subs = p.subPaths.map((s) => ({ pts: s.getPoints(24), fechado: s.autoClose || (s.curves.length > 1 && s.getPoint(0).distanceTo(s.getPoint(1)) < 1e-6) })).filter((s) => s.pts.length > 1);
    const g = risco ? e.strokeWidth / 2 : 0;
    for (const s of subs) for (const q of s.pts) { x0 = Math.min(x0, q.x - g); x1 = Math.max(x1, q.x + g); y0 = Math.min(y0, q.y - g); y1 = Math.max(y1, q.y + g); }
    lidas.push({ subs, cheio, risco, grossura: e.strokeWidth, regra: e.fillRule, pontas: e.strokeLineCap, cantos: e.strokeLineJoin });
  }
  const avisos = [];
  if (doc.querySelector('text')) avisos.push('O arquivo tem texto escrito, que não aparece aqui. No programa de desenho, converta o texto em curvas.');
  if (doc.querySelector('image')) avisos.push('O arquivo tem uma foto dentro, que não aparece aqui.');
  if (!lidas.length || !(x1 > x0) || !(y1 > y0)) throw new Error(avisos[0] || 'Não achei nenhum desenho neste SVG.');
  const k = BASE / Math.max(x1 - x0, y1 - y0), mx = (x0 + x1) / 2, my = (y0 + y1) / 2, pintas = [];
  for (const l of lidas) {
    const linhas = l.subs.map((s) => ({ ...s, c: s.pts.flatMap((q) => [(q.x - mx) * k, (my - q.y) * k]) }));
    if (l.cheio) { const forma = deContornos(linhas.map((s) => s.c), { trocando: l.regra === 'evenodd' }); if (forma.length) pintas.push({ cor: l.cheio, forma }); }
    if (l.risco) {
      const forma = unir(...linhas.map((s) => riscoGrosso(s.fechado ? semRepetir(s.c) : s.c, l.grossura * k, { fechado: s.fechado, pontas: { round: 'redonda', square: 'quadrada' }[l.pontas] || 'reta', cantos: l.cantos === 'round' ? 'redondo' : 'reto' })));
      if (forma.length) pintas.push({ cor: l.risco, forma });
    }
  }
  if (!pintas.length) throw new Error('Não achei nenhuma área pintada neste SVG.');
  return { pintas: positivas(pintas), largura: (x1 - x0) * k, altura: (y1 - y0) * k, avisos };
}
const semRepetir = (c) => (Math.hypot(c[0] - c[c.length - 2], c[1] - c[c.length - 1]) < 1e-3 ? c.slice(0, -2) : c);
/** Contorno desenhado ao contrário (y de cabeça para baixo): a união "não zero" já devolve o de fora positivo. */
const positivas = (l) => l.map((p) => ({ ...p, forma: unir(p.forma) }));

// --- o painel -------------------------------------------------------------------------------------

const s = estado.criar;

/** Abre o arquivo no painel (Criar › Desenhar), para escolher o tamanho e os filamentos. */
export async function abrirSvg(arquivo) {
  if (estado.ocupado) { avisar('Espere o app terminar.', 'aviso', 3000); return false; }
  try {
    const lido = await lerSvg(await arquivo.text()), cores = coresDasPintas(lido.pintas);
    if (cores.length > MAX_CORES) lido.avisos.push(`O desenho tem ${cores.length} cores. Entram as ${MAX_CORES} maiores.`);
    s.svg = {
      ...lido, nome: arquivo.name.replace(/\.svg$/i, '').slice(0, 40) || 'Desenho', tamanho: 60, espessura: 3, engrossar: false, base: { usar: false, margem: 2, altura: 1.6 },
      fora: new Set(cores.slice(MAX_CORES).map((c) => c.cor)), filamentos: {}, cores: cores.slice(0, MAX_CORES).map((c) => c.cor), prontas: null,
    };
    escolherFilamentos();
    refazer();
    return true;
  } catch (erro) {
    avisar(erro && erro.message ? erro.message : 'Não consegui ler este SVG.', 'erro', 8000);
    return false;
  }
}

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const longe = (a, b) => { const p = rgb(a), q = rgb(b); return Math.hypot(...p.map((x, i) => x - q[i])); };

/** Cada cor procura um filamento parecido; sem parecido, usa um que nenhuma peça usa (e muda a cor dele). */
function escolherFilamentos() {
  const m = estado.malha, v = s.svg, usados = new Set(), tomados = new Set();
  if (m) for (const o of m.objetos) for (const p of o.partes) if (p.subtipo !== 'negative_part') usados.add(filamentoDaParte(p, o));
  const total = m && m.objetos.length ? numFilamentos(m) : 0;
  for (const cor of v.cores) {
    let n = 0;
    for (let i = 1; i <= total && !n; i++) if (!tomados.has(i) && longe(corDoFilamento(m, i), cor) < 40) n = i;
    for (let i = 1; !n; i++) if (!usados.has(i) && !tomados.has(i)) n = i;
    tomados.add(n);
    v.filamentos[cor] = n;
  }
}

/** As contas de novo, no tamanho pedido. */
function refazer() {
  const v = s.svg;
  v.prontas = juntarCores(v.pintas, { fora: v.fora, engrossar: v.engrossar, escala: v.tamanho / v.largura });
  // partes que não se encostam (contando as cores vizinhas como coladas)
  v.soltas = poligonos(unir(...v.prontas.map((c) => inflar(c.forma, 0.02)))).length;
  v.finas = v.prontas.reduce((t, c) => t + c.finas, 0);
}

export function mudarSvg(id, valor) {
  const v = s.svg;
  if (!v) return;
  const num = (a, b) => (Number.isFinite(valor) ? Math.min(b, Math.max(a, valor)) : null);
  if (id === 'tamanho') { const maximo = Math.min(IMPRESSORA.mesaX, (IMPRESSORA.mesaY * v.largura) / v.altura); v.tamanho = num(3, Math.floor(maximo * 10) / 10) ?? v.tamanho; }
  else if (id === 'espessura') v.espessura = num(0.4, 100) ?? v.espessura;
  else if (id === 'engrossar') v.engrossar = !!valor;
  else if (id === 'base') v.base.usar = !!valor;
  else if (id === 'margem') v.base.margem = num(0, 50) ?? v.base.margem;
  else if (id === 'baseAltura') v.base.altura = num(0.4, 50) ?? v.base.altura;
  else if (id.startsWith('usar:')) { const cor = id.slice(5); if (valor) v.fora.delete(cor); else v.fora.add(cor); }
  else if (id.startsWith('fil:')) v.filamentos[id.slice(4)] = Math.max(1, Math.round(valor));
  refazer();
}
export const fecharSvg = () => { s.svg = null; };

/** Põe na mesa: uma forma por cor, com o filamento dela, numa peça só. */
export async function porSvg() {
  const v = s.svg, m = estado.malha;
  if (!v || !m || estado.ocupado) return null;
  if (!v.prontas.length) { avisar('Marque pelo menos uma cor.', 'aviso', 3000); return null; }
  const o = origemPlaca(Math.max(0, placaDaVista()), m.placas.length), cx = o[0] + IMPRESSORA.mesaX / 2, cy = o[1] + IMPRESSORA.mesaY / 2;
  const total = m.objetos.length ? numFilamentos(m) : 0, itens = [];
  const por = (forma, altura, z, filamento, cor, nome) => {
    const t = paraTracado(forma);
    const igual = filamento <= total && longe(corDoFilamento(m, filamento), cor) < 40;
    itens.push({ forma: 'desenho', medidas: { tracado: t.tracado, largura: t.largura, fundo: t.altura, altura }, papel: 'solido', filamento, nome, T: translacao([cx + t.meio[0], cy + t.meio[1], z]), ...(igual || !cor ? {} : { cor }) });
  };
  const z = v.base.usar ? v.base.altura : 0;
  if (z) {
    // a placa atrás: o contorno de tudo, com a margem, na cor da maior área
    const tudo = unir(...v.prontas.map((c) => c.forma)), maior = v.prontas[0].cor;
    por(inflar(tudo, Math.max(0.02, v.base.margem)), z, 0, v.filamentos[maior], maior, 'Base');
  }
  v.prontas.forEach((c, i) => por(c.forma, v.espessura, z, v.filamentos[c.cor], c.cor, `Cor ${i + 1}`));
  return executarPesada('forma-por', { itens, nome: `Desenho ${v.nome}`, juntar: { nome: v.nome, cores: true } }, 'Montando o desenho…');
}
