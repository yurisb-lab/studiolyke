// Bandeja do pedido (Balcão, etapa 4.12c): peças de qualquer produto (chaveiro, tag, kit, inicial,
// pingente, um arquivo do Yuri…) na mesma bandeja, ou em várias, num 3MF só.
//
// O pedido guarda a receita de cada peça, e não a malha: ao abrir de novo, sai igual.
//   pedido: { nome, bandejas: [{ id, nome, itens: [{ id, tipo, receita, qtd, cores?, arquivo?, nome? }] }] }
// As cores vêm de cada produto pela cor de verdade (#hex): a mesma cor em dois produtos vira o
// mesmo filamento, e a bandeja que passa de quatro cores avisa (o AMS tem quatro lugares).
// Sem tela, para os testes rodarem no Node (a tela está em bandeja-tela.js).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { criarMalha, caixaDaMalha } from '../base/malha.js';
import { montarMesa, arrumarEmPlacas, placasPorCor, gramasDaMalha } from '../base/lote.js';
import { trocarCores } from '../base/io/pintura-bambu.js';
import { ajustesDaPurga, camadasDaPeca, coresDaMascara } from '../base/purga.js';
import { filamentoDaParte } from '../base/projeto.js';
import { SLOTS_AMS, filamentosDaMalha } from '../base/filamentos-ams.js';
import { distanciaDasCores, nomeDaCorLivre } from '../base/nomes-das-cores.js';
import { analisarPlacas, alturaDaTroca, juntarNomes } from './avisos-placa.js';

export const LUGARES_DO_AMS = 4;
export const MAX_BANDEJAS = 12, MAX_ITENS = 200, MAX_QTD = 99;
const PARECIDAS = 24; // cor de arquivo a menos que isto de um filamento do AMS é ele mesmo

let conta = 0;
export const novoId = () => `${Date.now().toString(36)}${(conta++).toString(36)}`;
export const novaBandeja = (nome) => ({ id: novoId(), nome, itens: [] });
export const pedidoVazio = () => ({ nome: '', bandejas: [novaBandeja('Bandeja 1')] });

const texto = (t, n) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
/** O pedido completo, só com o que serve (veio guardado, ou de uma versão antiga). */
export function limparPedido(p) {
  const bandejas = (p && Array.isArray(p.bandejas) ? p.bandejas : []).slice(0, MAX_BANDEJAS).map((b, i) => ({
    id: String(b.id || novoId()), nome: texto(b.nome, 40) || `Bandeja ${i + 1}`,
    itens: (Array.isArray(b.itens) ? b.itens : []).filter((x) => x && typeof x.tipo === 'string' && (x.receita || x.arquivo)).slice(0, MAX_ITENS)
      .map((x) => ({ ...x, id: String(x.id || novoId()), qtd: Math.min(MAX_QTD, Math.max(1, Math.round(Number(x.qtd)) || 1)) })),
  }));
  return { nome: texto(p && p.nome, 60), bandejas: bandejas.length ? bandejas : pedidoVazio().bandejas };
}

const mudarBandejas = (p, faz) => ({ ...p, bandejas: p.bandejas.map(faz) });
export const itensDoPedido = (p) => p.bandejas.flatMap((b) => b.itens);
export const acharItem = (p, id) => itensDoPedido(p).find((x) => x.id === id) || null;
export const mudarItem = (p, id, muda) => mudarBandejas(p, (b) => ({ ...b, itens: b.itens.map((x) => (x.id === id ? { ...x, ...(typeof muda === 'function' ? muda(x) : muda) } : x)) }));
export const tirarItem = (p, id) => mudarBandejas(p, (b) => ({ ...b, itens: b.itens.filter((x) => x.id !== id) }));
export const porItens = (p, bandeja, itens) => mudarBandejas(p, (b) => (b.id === bandeja ? { ...b, itens: [...b.itens, ...itens] } : b));
export function moverItem(p, id, para) {
  const x = acharItem(p, id);
  return x && p.bandejas.some((b) => b.id === para) ? porItens(tirarItem(p, id), para, [x]) : p;
}
/** O nome de uma bandeja nova: o primeiro número livre. */
export function nomeLivre(p) {
  for (let n = 1; ; n++) if (!p.bandejas.some((b) => b.nome === `Bandeja ${n}`)) return `Bandeja ${n}`;
}
/** Tira a bandeja; as peças dela vão para a anterior (ou a seguinte). */
export function tirarBandeja(p, id) {
  const i = p.bandejas.findIndex((b) => b.id === id);
  if (i < 0 || p.bandejas.length < 2) return p;
  const vizinha = p.bandejas[i ? i - 1 : 1].id, itens = p.bandejas[i].itens, resto = { ...p, bandejas: p.bandejas.filter((b) => b.id !== id) };
  return porItens(resto, vizinha, itens);
}

// --- cores ------------------------------------------------------------------------

const hexDe = (malha, n) => String(((malha.filamentos || [])[n - 1] || SLOTS_AMS[n - 1] || SLOTS_AMS[0]).cor || '#FFFFFF').slice(0, 7).toUpperCase();
/** Os filamentos que a peça usa de verdade (partes e pintura): [1, 4]. */
export function filamentosUsados(malha) {
  const aj = ajustesDaPurga(null);
  return coresDaMascara(camadasDaPeca(malha, aj).reduce((a, b) => a | b, 0));
}
/** A cor do AMS que é a mesma, ou a própria. */
export function corDoAms(hex) {
  const canais = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  // todo preto é o preto do AMS, e todo branco, o branco
  if (Math.max(...canais) <= 0x30 && Math.max(...canais) - Math.min(...canais) <= 12) return SLOTS_AMS[0].cor.toUpperCase();
  if (Math.min(...canais) >= 0xf0) return SLOTS_AMS[3].cor.toUpperCase();
  const s = SLOTS_AMS.reduce((m, x) => { const d = distanciaDasCores(x.cor, hex); return d < m.d ? { d, cor: x.cor } : m; }, { d: PARECIDAS, cor: hex });
  return s.cor.toUpperCase();
}
export const nomeDaCor = (hex) => (SLOTS_AMS.find((s) => s.cor.toUpperCase() === hex.toUpperCase()) || {}).nome || nomeDaCorLivre(hex);

/** A mesma malha com os filamentos trocados: mapa { 1: 3 } (partes, objeto e pintura). */
export function recolorir(malha, mapa) {
  if (Object.entries(mapa).every(([a, b]) => Number(a) === b)) return malha;
  const novo = (n) => mapa[n] || n, nova = { ...malha, objetos: malha.objetos.map((o) => ({ ...o, extrusora: novo(o.extrusora > 0 ? o.extrusora : 1), partes: o.partes.map((p) => ({ ...p, extrusora: novo(filamentoDaParte(p, o)) })) })) };
  const cor = malha.pinturaCor;
  if (cor) {
    const n = cor.inicio.length - 1, inicio = new Uint32Array(n + 1), codigos = [];
    for (let t = 0; t < n; t++) {
      const de = cor.inicio[t], ate = cor.inicio[t + 1];
      if (ate > de) { const c = trocarCores(cor.codigos, de, ate, mapa); if (c) for (const v of c) codigos.push(v); else for (let k = de; k < ate; k++) codigos.push(cor.codigos[k]); }
      inicio[t + 1] = codigos.length;
    }
    nova.pinturaCor = { codigos: Uint8Array.from(codigos), inicio, resumo: null };
  }
  return nova;
}

const recoloridas = new WeakMap(); // malha → Map(mapa → malha trocada): as contas de purga ficam prontas
function recolorirUmaVez(malha, mapa) {
  const chave = JSON.stringify(mapa);
  if (!recoloridas.has(malha)) recoloridas.set(malha, new Map());
  const prontas = recoloridas.get(malha);
  if (!prontas.has(chave)) prontas.set(chave, recolorir(malha, mapa));
  return prontas.get(chave);
}

/**
 * A mesma lista de filamentos para todas as peças: { slots: [{ n, cor, nome }], pecas (recoloridas) }.
 * As cores do AMS ficam no lugar delas; as outras entram nos lugares vazios e, depois, no fim.
 */
export function unirCores(pecas) {
  const usadas = pecas.map((p) => filamentosUsados(p.malha).map((n) => [n, hexDe(p.malha, n)]));
  const todas = [...new Set(usadas.flat().map(([, c]) => c))], doAms = SLOTS_AMS.map((s) => s.cor.toUpperCase()), lista = doAms.map((c) => (todas.includes(c) ? c : null));
  for (const c of todas) if (!lista.includes(c)) { const livre = [1, 2, 3, 0].find((i) => lista[i] === null); if (livre === undefined) lista.push(c); else lista[livre] = c; }
  const cores = lista.map((c, i) => c || doAms[i]), slots = cores.map((cor, i) => ({ n: i + 1, cor, nome: nomeDaCor(cor) }));
  return { slots, pecas: pecas.map((p, i) => ({ ...p, malha: recolorirUmaVez(p.malha, Object.fromEntries(usadas[i].map(([n, c]) => [n, cores.indexOf(c) + 1]))) })) };
}

/** Junta as listas de cores em grupos de até quatro: [[índices]]; quem tem mais cores entra primeiro. */
export function gruposDeCores(cores, max = LUGARES_DO_AMS) {
  const grupos = [], ordem = cores.map((_, i) => i).sort((a, b) => cores[b].length - cores[a].length || a - b);
  for (const i of ordem) {
    const novas = (g) => cores[i].filter((c) => !g.cores.has(c)).length;
    const cabe = grupos.filter((g) => g.cores.size + novas(g) <= max).sort((a, b) => novas(a) - novas(b))[0];
    if (cabe) { cores[i].forEach((c) => cabe.cores.add(c)); cabe.quais.push(i); } else grupos.push({ cores: new Set(cores[i]), quais: [i] });
  }
  return grupos.map((g) => g.quais.sort((a, b) => a - b)).sort((a, b) => a[0] - b[0]);
}

// --- montar -----------------------------------------------------------------------

/**
 * O pedido inteiro nas placas. prontos: Map id do item → { pecas: [{ malha, peca?, ajustes?, nivelavel? }], rotulo } (ou { erro }).
 * cfg: a configuração do Bambu. Devolve { malha, placas, lugares, pecas, slots, analise, porBandeja } ou null (vazio).
 */
export function montarPedido(pedido, prontos, { cfg = null } = {}) {
  const soltas = [], quais = pedido.bandejas.map(() => []);
  pedido.bandejas.forEach((b, ib) => { for (const x of b.itens) {
    const r = prontos.get(x.id);
    if (!r || r.erro) continue;
    for (let k = 0; k < x.qtd; k++) for (const p of r.pecas) {
      quais[ib].push(soltas.length);
      soltas.push({ ...p, item: x.id, bandeja: ib, quem: p.peca ? `${r.rotulo} (${p.peca.toLowerCase()})` : r.rotulo });
    }
  } });
  if (!soltas.length) return null;
  const { slots, pecas } = unirCores(soltas), m = montarMesa(pecas, { bandejas: quais, nomes: pedido.bandejas.map((b) => b.nome) });
  m.malha.filamentos = filamentosDaMalha(slots);
  // o ajuste de impressão de cada peça vai só nela (como o "Objetos" do Bambu Studio)
  let io = 0;
  for (const p of pecas) for (const _ of p.malha.objetos) { if (p.ajustes) m.malha.objetos[io].config = [...(m.malha.objetos[io].config || []), ...Object.entries(p.ajustes).map(([k, v]) => [k, String(Array.isArray(v) ? v[0] : v)])]; io++; }
  m.malha.nome = pedido.nome || 'Bandeja';
  const analise = analisarPlacas(pecas.map((p) => ({ ...p, nome: p.quem })), m.lugares, { cfg, palavras: { uma: 'peça', varias: 'peças' } });
  const porBandeja = pedido.bandejas.map((b, ib) => {
    const cores = [...new Set(quais[ib].flatMap((i) => filamentosUsados(pecas[i].malha)))].sort((a, z) => a - z);
    return { pecas: quais[ib].length, placas: m.doGrupo.filter((g) => g === ib).length, cores: cores.map((n) => slots[n - 1]) };
  });
  const cheias = porBandeja.map((b, i) => ({ ...b, nome: pedido.bandejas[i].nome })).filter((b) => b.cores.length > LUGARES_DO_AMS);
  if (cheias.length) {
    const c = cheias[0], sobra = c.cores.length - LUGARES_DO_AMS;
    analise.cartoes = [{
      id: 'cores', nivel: 'vermelho', economia: Infinity,
      titulo: `${c.nome} usa ${c.cores.length} cores, e o AMS tem ${LUGARES_DO_AMS} lugares`,
      vai: [{ icone: 'tempo', nome: 'Para no meio', texto: `a impressora vai parar e pedir ${sobra === 1 ? 'a cor que não coube' : `as ${sobra} cores que não couberam`}` }],
      porque: `Nesta bandeja entram ${juntarNomes(c.cores.map((s) => s.nome.toLowerCase()), 8)}.`,
      resolver: 'Separar em bandejas de até 4 cores: você troca os filamentos do AMS entre uma bandeja e outra. Ou mude a cor de uma peça.',
      botoes: [{ acao: 'separar-cores', rotulo: 'Separar em bandejas de até 4 cores' }, { acao: 'assim', rotulo: 'Deixar assim' }],
    }, ...analise.cartoes.filter((x) => x.nivel !== 'verde')];
    analise.nivel = 'vermelho';
  }
  const gramas = { total: 0, porFilamento: {} };
  for (const p of pecas) { const g = gramasDaMalha(p.malha, { recheio: p.recheio }); gramas.total += g.total; for (const [f, x] of Object.entries(g.porFilamento)) gramas.porFilamento[f] = (gramas.porFilamento[f] || 0) + x; }
  return { ...m, pecas, slots, analise, porBandeja, gramas };
}

/**
 * Refaz as bandejas: cada uma é dividida em grupos de itens. dividir(itens) devolve [[índices]];
 * nomear(itens do grupo) dá o nome da bandeja nova.
 */
function dividirBandejas(pedido, dividir, nomear) {
  const bandejas = [];
  for (const b of pedido.bandejas) {
    const grupos = b.itens.length > 1 ? dividir(b.itens) : [];
    if (grupos.length < 2) { bandejas.push(b); continue; }
    grupos.forEach((g, i) => { const itens = g.map((k) => b.itens[k]); bandejas.push({ id: i ? novoId() : b.id, nome: nomear(itens) || b.nome, itens }); });
  }
  const usados = new Map(); // dois grupos com as mesmas cores (alturas diferentes): "Preto e branco 2"
  for (const b of bandejas) { const n = (usados.get(b.nome) || 0) + 1; usados.set(b.nome, n); if (n > 1) b.nome = `${b.nome} ${n}`; }
  return { ...pedido, bandejas: bandejas.slice(0, MAX_BANDEJAS).map((b, i) => (i === MAX_BANDEJAS - 1 ? { ...b, itens: bandejas.slice(i).flatMap((x) => x.itens) } : b)) };
}
const coresDosItens = (itens, prontos) => itens.map((x) => { const r = prontos.get(x.id); return r && r.pecas ? [...new Set(r.pecas.flatMap((p) => filamentosUsados(p.malha).map((n) => hexDe(p.malha, n))))] : []; });
const nomeDasCores = (prontos) => (itens) => { const nomes = [...new Set(coresDosItens(itens, prontos).flat())].map((c) => nomeDaCor(c).toLowerCase()), t = nomes.length ? juntarNomes(nomes, 4) : ''; return t.charAt(0).toUpperCase() + t.slice(1); };

/** Cada bandeja com até quatro cores. */
export const separarEmQuatro = (pedido, prontos) => dividirBandejas(pedido, (itens) => { const cores = coresDosItens(itens, prontos); return new Set(cores.flat()).size > LUGARES_DO_AMS ? gruposDeCores(cores) : []; }, nomeDasCores(prontos));
/** Quem troca de cor junto fica junto: uma bandeja para cada combinação de cores e de altura. */
export function separarPorCor(pedido, prontos) {
  return dividirBandejas(pedido, (itens) => {
    const pecas = [], dono = [];
    itens.forEach((x, i) => { const r = prontos.get(x.id); if (r && r.pecas) for (const p of r.pecas) { pecas.push(p); dono.push(i); } });
    const juntas = unirCores(pecas).pecas, doItem = new Map(), grupos = placasPorCor(juntas).grupos.map(() => []);
    placasPorCor(juntas).grupos.forEach((g, k) => g.quais.forEach((i) => { if (!doItem.has(dono[i])) doItem.set(dono[i], k); }));
    itens.forEach((_, i) => grupos[doItem.get(i) ?? 0].push(i));
    return grupos.filter((g) => g.length);
  }, nomeDasCores(prontos));
}

/** A receita deste item tem base que dá para igualar? (a cor troca bem no fim da base) */
export const nivelavel = (receita, malha) => !!receita && typeof receita.base === 'number' && Math.abs((alturaDaTroca(malha) ?? -1) - receita.base) < 0.011;
/** A espessura da base da maioria, em todos que têm base. */
export function igualarBases(pedido, prontos) {
  const conta = new Map(), serve = (x) => { const r = prontos.get(x.id); return r && r.pecas && r.pecas.every((p) => nivelavel(x.receita, p.malha)); };
  for (const x of itensDoPedido(pedido)) if (serve(x)) conta.set(x.receita.base, (conta.get(x.receita.base) || 0) + x.qtd);
  if (!conta.size) return pedido;
  const [base] = [...conta].sort((a, b) => b[1] - a[1])[0];
  return mudarBandejas(pedido, (b) => ({ ...b, itens: b.itens.map((x) => (serve(x) ? { ...x, receita: { ...x.receita, base } } : x)) }));
}

const tamanhoDe = (malha) => { const c = caixaDaMalha(malha); return { largura: c.max[0] - c.min[0], altura: c.max[1] - c.min[1] }; };
/** Quantas peças a mais (deste tamanho) cabem sem abrir outra placa. pecas: as que já estão na bandeja. */
export function quantasCabem(pecas, nova, max = MAX_QTD) {
  const ja = pecas.map((p) => tamanhoDe(p.malha)), t = tamanhoDe(nova), placas = ja.length ? arrumarEmPlacas(ja).placas : 1;
  let lo = 0, hi = max;
  while (lo < hi) { const m = Math.ceil((lo + hi) / 2); if (arrumarEmPlacas([...ja, ...Array(m).fill(t)]).placas <= placas) lo = m; else hi = m - 1; }
  return lo;
}

// --- arquivo do Yuri ----------------------------------------------------------------

/** Cada objeto do arquivo vira uma peça solta: [malha com um objeto só]. */
export function separarObjetos(malha) {
  const P = malha.posicoes, I = malha.indices, saida = [];
  for (const o of malha.objetos) {
    if (!o.numTriangulos || o.imprimivel === false) continue;
    const de = o.primeiroTriangulo, n = o.numTriangulos, novo = new Map(), indices = new Uint32Array(n * 3), pos = [];
    for (let k = 0; k < n * 3; k++) {
      const v = I[de * 3 + k];
      let u = novo.get(v);
      if (u === undefined) { u = novo.size; novo.set(v, u); pos.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); }
      indices[k] = u;
    }
    const m = criarMalha({ posicoes: Float32Array.from(pos), indices, objetos: [{ ...o, primeiroTriangulo: 0, montagem: undefined, partes: o.partes.map((p) => ({ ...p, primeiroTriangulo: p.primeiroTriangulo - de, primeiroVertice: 0, numVertices: 0 })) }] });
    for (const [campo, dados] of [['pinturaCor', 'codigos'], ['pinturaOutros', 'atributos']]) {
      const x = malha[campo];
      if (!x) continue;
      const a = x.inicio[de], b = x.inicio[de + n];
      if (b > a) m[campo] = { inicio: x.inicio.slice(de, de + n + 1).map((i) => i - a), [dados]: x[dados].slice(a, b) };
    }
    // cor quase igual à de um filamento do AMS é ele; sem cor no arquivo, sai na do primeiro
    const cores = (malha.filamentos && malha.filamentos.length ? malha.filamentos : SLOTS_AMS).map((f) => ({ ...f, cor: corDoAms(String(f.cor || SLOTS_AMS[0].cor).slice(0, 7).toUpperCase()) }));
    m.filamentos = cores;
    m.nome = o.nome || malha.nome || 'Peça';
    saida.push(m);
  }
  return saida;
}
