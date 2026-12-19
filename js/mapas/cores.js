// Cores dos Mapas (bloco M2a): o relevo fechado de relevo.js vira um objeto com uma parte
// por cor, cada uma fechada e com o filamento dela, pronta para o AMS.
//
//   - Terreno por altura: o relevo é cortado por planos horizontais nas alturas em que
//     cada faixa começa (o morro continua liso; só a cor muda naquela altura). Cada camada
//     da impressão fica de uma cor só, então o AMS troca pouco.
//   - Mar e lagos (o que fica abaixo do nível da água, plano na altura da base): uma capa
//     de "funduraCor" mm cortada do corpo (incrustação), o corpo ganha só o rebaixo.
//   - Degraus: o relevo vira curvas de nível empilhadas (cada degrau é a fatia do relevo na
//     metade da altura dele, extrudada), em múltiplos da camada de 0,16 mm; cada degrau
//     fica dentro do de baixo (nada no ar) e ganha a cor da faixa da altura dele.
//
// As contas de sólidos são do manifold-3d (Apache 2.0), registrado como 'manifold' em
// js/base/bibliotecas.js (o worker dos Mapas carrega do CDN; os testes, do node_modules).

import { biblioteca, temBiblioteca, registrarBiblioteca } from '../base/bibliotecas.js';
import { criarMalha } from '../base/malha.js';
import { estimarGramas } from '../base/pecas.js';
import { filamentosDaMalha } from '../base/filamentos-ams.js';
import { SLOTS } from './filamentos.js';
import { CDN } from '../config.js';
import { gerarRelevo } from './relevo.js';
import { normalizar, CAMADA, PRIMEIRA_CAMADA, TROCA, DETALHE_MINIMO, PASSO_EXPORTAR, ORDEM_CAMADAS, SULCO, CREDITO, ALTO } from './padroes.js';
import { osmValido } from './osm.js';
import { regioesDasCamadas } from './camadas.js';
import { textoEmForma, caixa as caixaDaForma, ESCALA } from '../base/formas2d.js';
import { carregarFonte } from '../base/fontes.js';

const ACIMA_DA_AGUA = 0.01; // mm: o que fica até aqui acima da base é água (o mar é plano na base)
const FOLGA_BORDA = 0.001; // mm: a capa do mar passa um fio da borda (sem faces coincidentes)
const LIMPAR = 0.03; // mm: tolerância para tirar pontos alinhados dos contornos
const AREA_MINIMA = 0.8; // mm²: pedaço de degrau ou de mar menor que isso some
// camadas do OpenStreetMap: a linha de 0,8 mm (a mais fina) tem de passar no filtro do bico
const RAIO_CAMADA = DETALHE_MINIMO / 2 - 0.02;
const AREA_CAMADA = 1.5; // mm²: pedaço de camada menor que isso some (pontinho de açude)

/** Carrega o manifold-3d do CDN (uma vez), se ainda não foi registrado. */
export async function carregarManifold() {
  if (temBiblioteca('manifold')) return biblioteca('manifold');
  let wasm;
  try {
    const m = await import(CDN.manifold);
    wasm = await m.default({ locateFile: () => CDN.manifoldWasm });
  } catch (e) {
    console.warn('manifold-3d não carregou:', e);
    throw new Error('Para as cores e os degraus o app baixa uma ferramenta na primeira vez, e ela não veio. Confira a internet e tente de novo.');
  }
  wasm.setup();
  registrarBiblioteca('manifold', wasm);
  return wasm;
}

/** Carrega o Clipper2 (linhas dos rios e ruas) do CDN, se ainda não foi registrado. */
export async function carregarClipper() {
  if (temBiblioteca('clipper')) return biblioteca('clipper');
  try {
    registrarBiblioteca('clipper', await import(CDN.clipper));
  } catch (e) {
    console.warn('Clipper2 não carregou:', e);
    throw new Error('Para a água e as ruas o app baixa uma ferramenta na primeira vez, e ela não veio. Confira a internet e tente de novo.');
  }
  return biblioteca('clipper');
}

/** A fonte do crédito "© OpenStreetMap" (opentype.js do CDN + a fonte do app), ou null sem internet. */
export async function carregarFonteCredito() {
  try {
    if (!temBiblioteca('opentype')) {
      const m = await import(CDN.opentype);
      registrarBiblioteca('opentype', m.default || m);
    }
    return await carregarFonte(CREDITO.fonte);
  } catch (e) {
    console.warn('Fonte do crédito não carregou:', e);
    return null;
  }
}

/** Tudo o que a receita precisa para montar (manifold, Clipper2, fonte): { fonte }. */
export async function prepararMontagem(receita, dados) {
  if (!precisaDeCores(receita, dados)) return { fonte: null };
  await carregarManifold();
  if (!usaOsm(receita, dados)) return { fonte: null };
  await carregarClipper();
  return { fonte: normalizar(receita).credito ? await carregarFonteCredito() : null };
}

// ----- receita -------------------------------------------------------------------

/** z (mm) de uma altitude (m) na peça, com as contas do relevo gerado. */
export function zDaAltitude(alturas, metros) {
  return alturas.base + (Math.max(metros, alturas.nivel) - alturas.ref) * alturas.escalaZ;
}

/** Altitude (m) de um z (mm) da peça (o contrário de zDaAltitude, acima da água). */
export function altitudeDoZ(alturas, z) {
  return alturas.ref + (z - alturas.base) / alturas.escalaZ;
}

/** A área tem mar ou lago (algum ponto abaixo do nível da água)? */
export const temMar = (r, dados) => !!dados && dados.min <= r.nivelAgua;

/** Índice da faixa em que uma altitude (m) cai. */
export function faixaDaAltitude(faixas, metros) {
  let k = 0;
  for (let i = 1; i < faixas.length; i++) if (metros >= faixas[i].desde) k = i;
  return k;
}

/** A receita pede mais de uma cor ou degraus (precisa do manifold-3d)? */
export function precisaDeCores(receita, dados) {
  const r = normalizar(receita);
  if (r.superficie === 'degraus') return true;
  if (new Set(r.faixas.map((f) => f.filamento)).size > 1) return true;
  if (usaOsm(r, dados)) return true;
  return temMar(r, dados) && r.mar !== r.faixas[faixaDaAltitude(r.faixas, r.nivelAgua)].filamento;
}

/** Número redondo para as alturas das faixas (m). */
function redondo(m, faixa) {
  const passo = faixa > 2000 ? 100 : faixa > 400 ? 50 : faixa > 100 ? 10 : 1;
  return Math.round(m / passo) * passo;
}

/** Divide a altura da área por igual em n faixas: as alturas (m) em que cada uma começa. */
export function dividirFaixas(n, dados, nivelAgua = 0) {
  if (!dados) return [];
  const baixo = Math.max(dados.min, nivelAgua), alto = dados.max;
  const faixa = Math.max(1, alto - baixo);
  const desde = [];
  for (let i = 1; i < n; i++) desde.push(redondo(baixo + (faixa * i) / n, faixa));
  return desde;
}

/** Nome da parte de cada faixa. */
function nomeDaFaixa(faixas, i, fmt) {
  if (faixas.length === 1) return 'Terreno';
  if (i === 0) return `Terreno até ${fmt(faixas[1].desde)} m`;
  if (i === faixas.length - 1) return `Terreno acima de ${fmt(faixas[i].desde)} m`;
  return `Terreno de ${fmt(faixas[i].desde)} a ${fmt(faixas[i + 1].desde)} m`;
}

// ----- estimativa de trocas ----------------------------------------------------------

/**
 * Conta por alto das trocas de filamento: anda camada por camada (0,2 mm a primeira,
 * 0,16 mm as outras) e vê quais filamentos aparecem em cada uma (pela altura de cada
 * parte). Em cada camada o fatiador começa pelo filamento que já está carregado e termina
 * num que a camada de cima também usa.
 * partes: [{ filamento, zMin, zMax }]. Devolve { trocas, segundos, gramas, camadas, misturadas }.
 */
export function estimarTrocas(partes, altura) {
  const camadas = [];
  for (let zb = 0, zt = PRIMEIRA_CAMADA; zb < altura - 1e-6; zb = zt, zt += CAMADA) {
    const meio = (zb + Math.min(zt, altura)) / 2;
    const s = new Set();
    for (const p of partes) if (meio > p.zMin + 1e-6 && meio < p.zMax - 1e-6) s.add(p.filamento);
    if (s.size) camadas.push(s);
  }
  let trocas = 0, misturadas = 0, atual = 0;
  for (let i = 0; i < camadas.length; i++) {
    const s = camadas[i];
    if (s.size > 1) misturadas++;
    if (!atual) { atual = [...s][0]; trocas += s.size - 1; } else trocas += s.size - (s.has(atual) ? 1 : 0);
    // termina num filamento que a próxima camada também usa (se der)
    const prox = camadas[i + 1];
    const fim = [...s].find((f) => f !== atual && prox && prox.has(f)) ?? (s.size > 1 ? [...s].find((f) => f !== atual) : atual);
    atual = s.has(fim) ? fim : [...s][0];
  }
  return { trocas, segundos: trocas * TROCA.segundos, gramas: trocas * TROCA.gramas, camadas: camadas.length, misturadas };
}

// ----- sólidos -----------------------------------------------------------------------

/** Malha fechada (relevo.js) → Manifold. */
function manifoldDaMalha(wasm, malha) {
  const mesh = new wasm.Mesh({ numProp: 3, vertProperties: malha.posicoes, triVerts: malha.indices });
  mesh.merge();
  const m = new wasm.Manifold(mesh);
  if (m.status() !== 'NoError') throw new Error(`O relevo não fechou para as cores (${m.status()}).`);
  return m;
}

/**
 * Tira dos contornos o que é mais fino que o bico (abre e fecha) e os pedacinhos.
 * g: guarda cada objeto do WASM para apagar no fim (a memória do WASM não volta sozinha).
 */
function limparContorno(wasm, g, cs, { raio = DETALHE_MINIMO / 2, abrir = true, fechar = true, area = AREA_MINIMA } = {}) {
  if (cs.isEmpty()) return cs;
  let c = cs;
  if (abrir) c = g(g(c.offset(-raio)).offset(raio)); // abrir: some o que é mais fino que o bico
  if (fechar) c = g(g(c.offset(raio)).offset(-raio)); // fechar: tapa as frestas mais finas que o bico
  c = g(c.simplify(LIMPAR));
  if (c.isEmpty()) return c;
  const pedacos = c.decompose().map(g);
  if (pedacos.some((p) => p.area() < area)) {
    const ficam = pedacos.filter((p) => p.area() >= area);
    c = ficam.length ? g(wasm.CrossSection.compose(ficam)) : g(wasm.CrossSection.square([0, 0]));
  }
  return c;
}

/** Os degraus: [{ m (Manifold do degrau), zTopo }] e a base (0 até a base). */
function montarDegraus(wasm, g, solido, r, base, zMax) {
  const { Manifold } = wasm;
  const n = r.degraus;
  const passoZ = Math.max(CAMADA, Math.round((zMax - base) / n / CAMADA) * CAMADA);
  let abaixo = g(solido.slice(base / 2)); // o contorno da peça
  const laje = g(Manifold.extrude(abaixo, base));
  const degraus = [];
  for (let k = 1; base + k * passoZ <= zMax + passoZ / 2 + 1e-6; k++) {
    const zTopo = base + k * passoZ;
    let cs = limparContorno(wasm, g, g(solido.slice(Math.min(zTopo - passoZ / 2, zMax - 1e-3))));
    cs = g(cs.intersect(abaixo)); // dentro do degrau de baixo: nada fica no ar
    if (cs.isEmpty() || cs.area() < AREA_MINIMA) break;
    degraus.push({ m: g(g(Manifold.extrude(cs, passoZ)).translate([0, 0, zTopo - passoZ])), zTopo });
    abaixo = cs;
  }
  return { laje, degraus, passoZ };
}

/** O mar e os lagos do relevo (2D): o que fica fora da terra, na altura da água; ou null. */
function regiaoDoMar(wasm, g, solido, base, largura) {
  const terra = g(solido.slice(base + ACIMA_DA_AGUA));
  const grande = g(wasm.CrossSection.square([largura * 3, largura * 3], true));
  const mar = terra.isEmpty() ? grande : g(grande.subtract(g(terra.offset(FOLGA_BORDA, 'Miter'))));
  // só abrir: o mar nunca ganha terra (dentro dele tudo está na altura da água)
  // (e o "simplificar" pode empurrar a borda uns centésimos: corta de volta no mar de verdade)
  const limpo = g(limparContorno(wasm, g, mar, { fechar: false }).intersect(mar));
  return limpo.isEmpty() ? null : limpo;
}

/** Separa o sólido nas faixas de altura (planos horizontais): [Manifold | null] por faixa. */
function cortarFaixas(g, corpo, cortes) {
  const saida = new Array(cortes.length + 1).fill(null);
  let resto = corpo;
  for (let k = cortes.length; k >= 1; k--) {
    const z = cortes[k - 1];
    if (z === null) continue;
    const [acima, abaixo] = resto.splitByPlane([0, 0, 1], z).map(g);
    saida[k] = acima;
    resto = abaixo;
  }
  saida[0] = resto;
  return saida;
}

const NOMES_CAMADA = { mar: 'Mar e lagos', agua: 'Açudes e lagoas', rios: 'Rios e riachos', verde: 'Parques e matas', ruas: 'Ruas e estradas', ferrovia: 'Ferrovia', trilhas: 'Trilhas' };
/** Camadas que, marcadas no relevo, sobem (alto-relevo) em vez de afundar (sulco). */
const SOBEM = new Set(['ruas', 'ferrovia', 'trilhas']);

/** A receita usa dados do OpenStreetMap que caem nesta área? */
export function usaOsm(receita, dados) {
  const r = normalizar(receita);
  const osm = dados && dados.osm;
  if (!osmValido(osm)) return false;
  return ORDEM_CAMADAS.some((k) => r.camadas[k].modo !== 'nao' && Array.isArray(osm[k]) && osm[k].length > 0);
}

/**
 * Pinta o relevo gerado (res de gerarRelevo): devolve um res novo com a malha em partes
 * (uma por filamento), medidas, avisos e as partes ({ nome, filamento, zMin, zMax }).
 * Passos: (1) o sólido (liso ou em degraus); (2) as regiões planas de cada cor (mar e
 * camadas do OpenStreetMap), a de cima ganhando onde se cruzam, sem nada mais fino que o
 * bico; (3) cada região colorida vira uma capa que segue o terreno ("funduraCor" mm,
 * cortada do corpo; ruas coloridas podem subir 0,48 mm), cada uma marcada no relevo vira um
 * sulco (rios, açudes) ou um alto-relevo (ruas, ferrovia, trilhas); (4) o corpo é cortado nas
 * faixas de altura; (5) o crédito do OpenStreetMap é gravado no fundo.
 * opcoes.fonte: a fonte (opentype) do crédito; sem ela, o crédito não é gravado.
 */
export function colorirRelevo(res, dados, { wasm = biblioteca('manifold'), filamentos = SLOTS, clipper, fonte = null } = {}) {
  const r = res.receita;
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const fmt = (x) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
  const A = res.alturas;
  const base = A.base;
  const solido = manifoldDaMalha(wasm, res.malha);
  const zMax = solido.boundingBox().max[2];
  const avisos = [...res.avisos];
  const faixas = r.faixas;
  const lixo = [solido];
  const guardar = (m) => { if (m) lixo.push(m); return m; }; // tudo do WASM é apagado no fim
  const { Manifold, CrossSection } = wasm;
  const prisma = (cs) => guardar(guardar(Manifold.extrude(cs, zMax + 4)).translate([0, 0, -2]));
  const unirCs = (lista) => { const l = lista.filter(Boolean); return !l.length ? null : l.length === 1 ? l[0] : guardar(CrossSection.union(l)); };

  // (1) o sólido e os planos de corte das faixas (null quando a faixa fica fora da peça)
  let corpo = solido;
  let cortes;
  let passoZ = 0;
  if (r.superficie === 'degraus') {
    const d = montarDegraus(wasm, guardar, solido, r, base, zMax);
    passoZ = d.passoZ;
    corpo = guardar(Manifold.union([d.laje, ...d.degraus.map((x) => x.m)]));
    // cada degrau ganha a cor da faixa da altura do topo dele: o corte fica embaixo do
    // primeiro degrau de cada faixa (na camada em que ele começa)
    const grupo = d.degraus.map((x) => faixaDaAltitude(faixas, altitudeDoZ(A, x.zTopo)));
    cortes = faixas.slice(1).map((_, j) => {
      const k = grupo.findIndex((gr) => gr >= j + 1);
      return k < 0 ? null : d.degraus[k].zTopo - passoZ;
    });
  } else {
    cortes = faixas.slice(1).map((f) => {
      const z = Math.max(base + ACIMA_DA_AGUA * 2, zDaAltitude(A, f.desde));
      return z >= zMax - 1e-3 ? null : z;
    });
  }

  // (2) regiões: camadas do OpenStreetMap (de cima para baixo) e o mar por último
  const faixaMar = faixaDaAltitude(faixas, A.nivel);
  const comMar = temMar(r, dados) && r.mar !== faixas[faixaMar].filamento;
  const osm = osmValido(dados && dados.osm) ? dados.osm : null;
  const camadasOsm = osm ? regioesDasCamadas(wasm, guardar, osm, r, res.medidas, clipper) : { regioes: {}, avisos: [], nivelRuas: null };
  const brutas = camadasOsm.regioes;
  avisos.push(...camadasOsm.avisos);
  if (osm && r.camadas.trilhas.modo !== 'nao' && osm.ruasAte !== 'todas') avisos.push('As trilhas só vêm com áreas de até 8 km de largura.');
  const lista = [];
  for (const k of ORDEM_CAMADAS) if (brutas[k]) lista.push({ k, modo: r.camadas[k].modo, filamento: r.camadas[k].filamento, cs: brutas[k] });
  if (comMar) {
    const mar = regiaoDoMar(wasm, guardar, solido, base, res.medidas.largura + res.medidas.profundidade);
    if (mar) lista.push({ k: 'mar', modo: 'cor', filamento: r.mar, cs: mar });
  }
  let ocupado = null; // o que as camadas de cima já pegaram
  const regioes = [];
  for (const c of lista) {
    let cs = c.k === 'mar' ? c.cs : limparContorno(wasm, guardar, c.cs, { raio: RAIO_CAMADA, abrir: false }); // fechar: junta o que quase se toca
    if (ocupado) cs = guardar(cs.subtract(ocupado));
    cs = limparContorno(wasm, guardar, cs, { raio: RAIO_CAMADA, fechar: false, area: AREA_CAMADA });
    if (c.k === 'mar') cs = guardar(cs.intersect(c.cs));
    if (cs.isEmpty()) { if (c.k === 'mar') avisos.push('O mar ficou estreito demais para a cor e saiu na cor do terreno.'); continue; }
    regioes.push({ ...c, cs });
    ocupado = ocupado ? guardar(ocupado.add(cs)) : cs;
  }
  if (comMar && !lista.some((c) => c.k === 'mar')) avisos.push('O mar ficou estreito demais para a cor e saiu na cor do terreno.');
  // resumo para a tela: modo e área (mm²) de cada camada que caiu na peça
  const resumoCamadas = Object.fromEntries(regioes.filter((c) => c.k !== 'mar').map((c) => [c.k, { modo: c.modo, area: c.cs.area() }]));
  // ruas coloridas em alto-relevo (opção) sobem na cor delas; no relevo, ruas sobem e rios afundam
  const altasCor = regioes.filter((c) => c.modo === 'cor' && r.ruasAltas && SOBEM.has(c.k));
  const coloridas = regioes.filter((c) => c.modo === 'cor' && !altasCor.includes(c));
  const sulcos = regioes.filter((c) => c.modo === 'relevo' && !SOBEM.has(c.k));
  const marcas = regioes.filter((c) => c.modo === 'relevo' && SOBEM.has(c.k));
  const doOsm = regioes.some((c) => c.k !== 'mar');

  // (3) capas coloridas e sulcos: a coluna do sólido embaixo da região, menos ela mesma
  // descida (sobra só o topo, seguindo o terreno)
  const tirar = [];
  const capas = [];
  const topo = (cs, fundura) => {
    // a coluna de uma região um pouco maior, descida, corta a da região: sem paredes
    // coincidindo (que deixariam lasquinhas sem volume até o fundo)
    const grande = guardar(corpo.intersect(prisma(guardar(cs.offset(0.5, 'Round')))));
    if (grande.isEmpty()) return null;
    const col = guardar(grande.intersect(prisma(cs)));
    return col.isEmpty() ? null : semLascas(wasm, guardar, guardar(col.subtract(guardar(grande.translate([0, 0, -fundura])))));
  };

  // o mar é plano na altura da água: uma laje da fundura da cor até um fio acima da água
  // (sem paredes coincidindo com o barranco da costa)
  const mar = coloridas.find((c) => c.k === 'mar');
  if (mar) {
    const laje = guardar(guardar(Manifold.extrude(mar.cs, r.funduraCor + ACIMA_DA_AGUA * 2)).translate([0, 0, base - r.funduraCor]));
    const m = semLascas(wasm, guardar, guardar(corpo.intersect(laje)));
    if (m) { tirar.push(m); capas.push({ nome: NOMES_CAMADA.mar, filamento: mar.filamento, m, k: 'mar' }); }
  }
  const doMapa = coloridas.filter((c) => c.k !== 'mar');
  if (doMapa.length) {
    const capa = topo(unirCs(doMapa.map((c) => c.cs)), r.funduraCor);
    if (capa) {
      tirar.push(capa);
      for (const c of doMapa) {
        const m = doMapa.length === 1 ? capa : semLascas(wasm, guardar, guardar(capa.intersect(prisma(c.cs))));
        if (m) capas.push({ nome: NOMES_CAMADA[c.k], filamento: c.filamento, m, k: c.k });
      }
    }
  }
  // alto-relevo: a coluna da região subida, menos o corpo (sobra só a casquinha de cima)
  const alto = (cs, altura) => {
    const grande = guardar(corpo.intersect(prisma(guardar(cs.offset(0.5, 'Round')))));
    if (grande.isEmpty()) return null;
    const col = guardar(grande.intersect(prisma(cs)));
    return col.isEmpty() ? null : semLascas(wasm, guardar, guardar(guardar(col.translate([0, 0, altura])).subtract(grande)));
  };
  for (const c of altasCor) {
    const m = alto(c.cs, ALTO);
    if (m) capas.push({ nome: NOMES_CAMADA[c.k], filamento: c.filamento, m, k: c.k });
  }
  const somar = marcas.length ? alto(unirCs(marcas.map((c) => c.cs)), ALTO) : null;
  if (sulcos.length) {
    const sulco = topo(unirCs(sulcos.map((c) => c.cs)), SULCO);
    if (sulco) tirar.push(sulco);
  }
  if (tirar.length) corpo = guardar(corpo.subtract(tirar.length === 1 ? tirar[0] : guardar(Manifold.union(tirar))));
  if (somar) corpo = guardar(Manifold.union([corpo, somar]));

  // (5) crédito do OpenStreetMap gravado no fundo (espelhado: lê-se com a peça virada)
  let credito = null;
  if (doOsm && r.credito && fonte) {
    credito = gravuraDoCredito(wasm, guardar, corpo, fonte, clipper);
    if (credito) {
      corpo = guardar(corpo.subtract(credito));
      for (const c of capas) if (c.m.boundingBox().min[2] < CREDITO.fundura) c.m = guardar(c.m.subtract(credito));
    } else avisos.push('O crédito "© OpenStreetMap" não coube no fundo da peça.');
  }

  // (4) o corpo nas faixas de altura
  const porFaixa = cortarFaixas(guardar, corpo, cortes);

  // partes: as faixas de baixo para cima, depois o mar e as camadas; mesmo filamento = uma parte só
  const candidatas = [];
  porFaixa.forEach((m, i) => { if (m && !m.isEmpty()) candidatas.push({ nome: nomeDaFaixa(faixas, i, fmt), filamento: faixas[i].filamento, m }); });
  capas.sort((a, b) => (a.k === 'mar' ? -1 : b.k === 'mar' ? 1 : 0));
  for (const c of capas) candidatas.push(c);
  const porFilamento = new Map();
  for (const c of candidatas) {
    const gr = porFilamento.get(c.filamento);
    if (gr) { gr.nomes.push(c.nome); gr.ms.push(c.m); } else porFilamento.set(c.filamento, { filamento: c.filamento, nomes: [c.nome], ms: [c.m] });
  }
  const partes = [];
  for (const gr of porFilamento.values()) {
    const m = gr.ms.length === 1 ? gr.ms[0] : guardar(Manifold.union(gr.ms));
    partes.push({ nome: nomeDoGrupo(gr), filamento: gr.filamento, m });
  }
  if (!partes.length) throw new Error('As cores deixaram a peça vazia.');

  // ----- malha em partes -----
  const meshes = partes.map((p) => p.m.getMesh());
  let nv = 0, nt = 0;
  for (const ms of meshes) { nv += ms.vertProperties.length / ms.numProp; nt += ms.triVerts.length / 3; }
  const posicoes = new Float32Array(nv * 3);
  const indices = new Uint32Array(nt * 3);
  const partesMalha = [];
  let ov = 0, ot = 0;
  let volume = 0, area = 0, alturaFinal = 0;
  const resumo = [];
  partes.forEach((p, i) => {
    const g = meshes[i];
    const np = g.numProp, nvi = g.vertProperties.length / np;
    for (let v = 0; v < nvi; v++) {
      posicoes[(ov + v) * 3] = g.vertProperties[v * np];
      posicoes[(ov + v) * 3 + 1] = g.vertProperties[v * np + 1];
      posicoes[(ov + v) * 3 + 2] = g.vertProperties[v * np + 2];
    }
    const nti = g.triVerts.length / 3;
    for (let t = 0; t < nti * 3; t++) indices[ot * 3 + t] = g.triVerts[t] + ov;
    partesMalha.push({ nome: p.nome, subtipo: 'normal_part', primeiroTriangulo: ot, numTriangulos: nti, matriz: null, extrusora: p.filamento, config: [] });
    const caixa = p.m.boundingBox();
    resumo.push({ nome: p.nome, filamento: p.filamento, zMin: caixa.min[2], zMax: caixa.max[2], volume: p.m.volume() });
    volume += p.m.volume();
    area += p.m.surfaceArea();
    alturaFinal = Math.max(alturaFinal, caixa.max[2]);
    ov += nvi; ot += nti;
    if (g.delete) g.delete();
  });

  // gramas: a casca é a de fora (as faces entre as partes não contam). Liso: a do relevo
  // de uma cor (o volume muda pouco: sulcos e o crédito); degraus: a da peça inteira unida.
  let gramas = res.medidas.gramas * (res.medidas.volume > 0 ? volume / res.medidas.volume : 1);
  if (r.superficie === 'degraus') {
    const tudo = partes.length > 1 ? Manifold.union(partes.map((p) => p.m)) : null;
    gramas = estimarGramas(volume, tudo ? tudo.surfaceArea() : area);
    if (tudo) tudo.delete();
  }
  for (const m of new Set(lixo)) if (m && m.delete) m.delete();

  const nome = res.malha.nome;
  const malha = criarMalha({
    posicoes,
    indices,
    objetos: [{ nome, primeiroTriangulo: 0, numTriangulos: nt, extrusora: partesMalha[0].extrusora, matriz: null, imprimivel: true, config: [], partes: partesMalha }],
  });
  malha.nome = nome;
  malha.filamentos = filamentosDaMalha(filamentos);
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    ...res,
    malha,
    medidas: {
      ...res.medidas,
      altura: alturaFinal,
      relevo: alturaFinal - base,
      volume,
      gramas,
      passoDegrau: passoZ || undefined,
    },
    avisos,
    partes: resumo,
    camadas: resumoCamadas,
    nivelRuas: camadasOsm.nivelRuas,
    credito: !!credito,
    estimativa: estimarTrocas(resumo, alturaFinal),
    info: { ...res.info, triangulos: nt, msCores: t1 - t0 },
  };
}

/** Tira as lasquinhas sem volume (sobras de faces quase coincidentes); null se nada sobra. */
function semLascas(wasm, g, m) {
  if (!m || m.isEmpty()) return null;
  const pedacos = m.decompose();
  if (pedacos.length === 1) { pedacos[0].delete(); return m; }
  const ficam = [];
  for (const p of pedacos) { if (Math.abs(p.volume()) > 1e-4) ficam.push(g(p)); else p.delete(); }
  if (!ficam.length) return null;
  return ficam.length === pedacos.length ? m : g(wasm.Manifold.compose(ficam));
}

/** Nome da parte de um grupo de mesmo filamento. */
function nomeDoGrupo(gr) {
  const nomes = [...new Set(gr.nomes)];
  if (nomes.length === 1) return nomes[0];
  if (nomes.every((n) => n.startsWith('Terreno'))) return `Terreno (filamento ${gr.filamento})`;
  const terreno = nomes.filter((n) => n.startsWith('Terreno'));
  const resto = nomes.filter((n) => !n.startsWith('Terreno'));
  return [...(terreno.length ? ['Terreno'] : []), ...resto].join(' + ');
}

/**
 * O "© OpenStreetMap" em letras, espelhado, para gravar no fundo: Manifold (a parte a tirar)
 * ou null se não couber. Fica no meio da peça; se não couber, as letras diminuem.
 */
function gravuraDoCredito(wasm, g, corpo, fonte, clipper) {
  const contorno = g(corpo.slice(0.05));
  if (contorno.isEmpty()) return null;
  const dentro = g(contorno.offset(-1.5, 'Round'));
  if (dentro.isEmpty()) return null;
  const forma0 = textoEmForma(fonte, CREDITO.texto, { altura: 1 }).forma;
  const cx0 = caixaDaForma(forma0);
  if (!cx0) return null;
  const b = dentro.bounds();
  const largura = b.max[0] - b.min[0];
  // o texto ocupa no máximo 60 % da largura de dentro
  let altura = Math.min(CREDITO.altura, (largura * 0.6) / cx0.largura);
  for (; altura >= CREDITO.minima - 1e-9; altura -= 0.3) {
    const k = altura;
    const polys = forma0.map((p) => p.map((q) => [-(q.x / ESCALA - (cx0.x0 + cx0.largura / 2)) * k, (q.y / ESCALA - (cx0.y0 + cx0.altura / 2)) * k]).reverse());
    const cs = g(new wasm.CrossSection(polys, 'NonZero'));
    if (cs.isEmpty()) return null;
    if (g(cs.subtract(dentro)).isEmpty()) {
      return g(g(wasm.Manifold.extrude(cs, CREDITO.fundura + 0.5)).translate([0, 0, -0.5]));
    }
  }
  return null;
}

/**
 * O relevo pronto, com as cores: gerarRelevo + colorirRelevo (quando a receita pede).
 * opcoes: { passo, poligono, filamentos, wasm, clipper, fonte }. Sem cores, não carrega o manifold-3d.
 */
export function montarRelevo(receita, dados, { passo = PASSO_EXPORTAR, poligono = null, filamentos = SLOTS, wasm = null, clipper, fonte = null } = {}) {
  const res = gerarRelevo(receita, dados, { passo, poligono, filamentos });
  if (!precisaDeCores(res.receita, dados)) {
    const f = res.receita.faixas[0].filamento;
    const partes = [{ nome: 'Relevo', filamento: f, zMin: 0, zMax: res.medidas.altura, volume: res.medidas.volume }];
    return { ...res, partes, camadas: {}, credito: false, nivelRuas: null, estimativa: estimarTrocas(partes, res.medidas.altura) };
  }
  return colorirRelevo(res, dados, { wasm: wasm || biblioteca('manifold'), filamentos, clipper, fonte });
}
