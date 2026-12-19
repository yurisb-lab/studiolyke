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
import { filamentosDaMalha, SLOTS_AMS } from '../base/filamentos-ams.js';
import { CDN } from '../config.js';
import { gerarRelevo } from './relevo.js';
import { normalizar, CAMADA, PRIMEIRA_CAMADA, TROCA, DETALHE_MINIMO, PASSO_EXPORTAR } from './padroes.js';

const ACIMA_DA_AGUA = 0.01; // mm: o que fica até aqui acima da base é água (o mar é plano na base)
const FOLGA_BORDA = 0.001; // mm: a capa do mar passa um fio da borda (sem faces coincidentes)
const LIMPAR = 0.03; // mm: tolerância para tirar pontos alinhados dos contornos
const AREA_MINIMA = 0.8; // mm²: pedaço de degrau ou de mar menor que isso some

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
function limparContorno(wasm, g, cs, { raio = DETALHE_MINIMO / 2, fechar = true } = {}) {
  if (cs.isEmpty()) return cs;
  let c = g(g(cs.offset(-raio)).offset(raio)); // abrir: some o que é mais fino que o bico
  if (fechar) c = g(g(c.offset(raio)).offset(-raio)); // fechar: tapa as frestas mais finas que o bico
  c = g(c.simplify(LIMPAR));
  if (c.isEmpty()) return c;
  const pedacos = c.decompose().map(g);
  if (pedacos.some((p) => p.area() < AREA_MINIMA)) c = g(wasm.CrossSection.compose(pedacos.filter((p) => p.area() >= AREA_MINIMA)));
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

/** A capa do mar: o prisma (fora da terra) que corta a capa do corpo, ou null. */
function prismaDoMar(wasm, g, solido, r, base, largura) {
  const terra = g(solido.slice(base + ACIMA_DA_AGUA));
  const grande = g(wasm.CrossSection.square([largura * 3, largura * 3], true));
  let mar = terra.isEmpty() ? grande : g(grande.subtract(g(terra.offset(FOLGA_BORDA, 'Miter'))));
  // só abrir: o mar nunca ganha terra (dentro dele tudo está na altura da água), então o
  // prisma pode ser alto sem pegar morro
  // (e o "simplificar" pode empurrar a borda uns centésimos: corta de volta no mar de verdade)
  mar = g(limparContorno(wasm, g, mar, { fechar: false }).intersect(mar));
  if (mar.isEmpty()) return null;
  return g(g(wasm.Manifold.extrude(mar, r.funduraCor + 50)).translate([0, 0, base - r.funduraCor]));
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

/**
 * Pinta o relevo gerado (res de gerarRelevo): devolve um res novo com a malha em partes
 * (uma por filamento), medidas, avisos e as partes ({ nome, filamento, zMin, zMax }).
 */
export function colorirRelevo(res, dados, { wasm = biblioteca('manifold'), filamentos = SLOTS_AMS } = {}) {
  const r = res.receita;
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const fmt = (x) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
  const A = res.alturas;
  const base = A.base;
  const solido = manifoldDaMalha(wasm, res.malha);
  const zMax = solido.boundingBox().max[2];
  const avisos = [...res.avisos];
  const faixas = r.faixas;
  // planos de corte de cada faixa (z), null quando a faixa fica fora da peça
  const cortes = faixas.slice(1).map((f) => {
    const z = Math.max(base + ACIMA_DA_AGUA * 2, zDaAltitude(A, f.desde));
    return z >= zMax - 1e-3 ? null : z;
  });
  const lixo = [solido];
  const guardar = (m) => { if (m) lixo.push(m); return m; }; // tudo do WASM é apagado no fim

  // faixa do mar (a da altura da água): sem cor própria se o filamento for o mesmo
  const faixaMar = faixaDaAltitude(faixas, A.nivel);
  const comMar = temMar(r, dados) && r.mar !== faixas[faixaMar].filamento;

  let porFaixa; // Manifold de cada faixa (sem o mar)
  let mar = null;
  let passoZ = 0;
  if (r.superficie === 'degraus') {
    const d = montarDegraus(wasm, guardar, solido, r, base, zMax);
    passoZ = d.passoZ;
    const grupos = faixas.map(() => []);
    grupos[0].push(d.laje);
    for (const dg of d.degraus) grupos[faixaDaAltitude(faixas, altitudeDoZ(A, dg.zTopo))].push(dg.m);
    porFaixa = grupos.map((gr) => (gr.length ? (gr.length === 1 ? gr[0] : guardar(wasm.Manifold.union(gr))) : null));
    if (comMar) {
      const prisma = prismaDoMar(wasm, guardar, solido, r, base, res.medidas.largura + res.medidas.profundidade);
      if (prisma) {
        const k = 0; // o mar fica na laje (altura da base)
        mar = guardar(porFaixa[k].intersect(prisma));
        porFaixa[k] = guardar(porFaixa[k].subtract(prisma));
      }
    }
  } else {
    let corpo = solido;
    if (comMar) {
      const prisma = prismaDoMar(wasm, guardar, solido, r, base, res.medidas.largura + res.medidas.profundidade);
      if (prisma) {
        mar = guardar(solido.intersect(prisma));
        corpo = guardar(solido.subtract(prisma));
      }
    }
    porFaixa = cortarFaixas(guardar, corpo, cortes);
  }

  // partes: as faixas de baixo para cima e o mar; mesmo filamento = uma parte só
  const candidatas = [];
  porFaixa.forEach((m, i) => { if (m && !m.isEmpty()) candidatas.push({ nome: nomeDaFaixa(faixas, i, fmt), filamento: faixas[i].filamento, m }); });
  if (mar && !mar.isEmpty()) candidatas.push({ nome: 'Mar e lagos', filamento: r.mar, m: mar });
  if (comMar && (!mar || mar.isEmpty())) avisos.push('O mar ficou estreito demais para a cor e saiu na cor do terreno.');
  const porFilamento = new Map();
  for (const c of candidatas) {
    const g = porFilamento.get(c.filamento);
    if (g) { g.nomes.push(c.nome); g.ms.push(c.m); } else porFilamento.set(c.filamento, { filamento: c.filamento, nomes: [c.nome], ms: [c.m] });
  }
  const partes = [];
  for (const gr of porFilamento.values()) {
    const m = gr.ms.length === 1 ? gr.ms[0] : guardar(wasm.Manifold.union(gr.ms));
    partes.push({ nome: gr.nomes.length === 1 ? gr.nomes[0] : `${gr.nomes[0].startsWith('Terreno') ? 'Terreno' : gr.nomes[0]} (filamento ${gr.filamento})`, filamento: gr.filamento, m });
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

  // gramas: a casca é a de fora (as faces entre as partes não contam). Liso: o volume e a
  // casca são os do relevo de uma cor; degraus: a casca da peça inteira unida.
  let gramas = res.medidas.gramas;
  if (r.superficie === 'degraus') {
    const tudo = partes.length > 1 ? wasm.Manifold.union(partes.map((p) => p.m)) : null;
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
    estimativa: estimarTrocas(resumo, alturaFinal),
    info: { ...res.info, triangulos: nt, msCores: t1 - t0 },
  };
}

/**
 * O relevo pronto, com as cores: gerarRelevo + colorirRelevo (quando a receita pede).
 * opcoes: { passo, poligono, filamentos, wasm }. Sem cores, não carrega o manifold-3d.
 */
export function montarRelevo(receita, dados, { passo = PASSO_EXPORTAR, poligono = null, filamentos = SLOTS_AMS, wasm = null } = {}) {
  const res = gerarRelevo(receita, dados, { passo, poligono, filamentos });
  if (!precisaDeCores(res.receita, dados)) {
    const f = res.receita.faixas[0].filamento;
    const partes = [{ nome: 'Relevo', filamento: f, zMin: 0, zMax: res.medidas.altura, volume: res.medidas.volume }];
    return { ...res, partes, estimativa: estimarTrocas(partes, res.medidas.altura) };
  }
  return colorirRelevo(res, dados, { wasm: wasm || biblioteca('manifold'), filamentos });
}
