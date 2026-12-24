// Juntar, tirar e cruzar formas (C2), e separar de novo.
//
// Juntar: os sólidos viram uma peça só e os furos saem dela. Serve para as formas da aba Criar
// e para peça de arquivo: a pintura do que não foi cortado continua igual.
//   - cada filamento vira uma parte; onde duas cores ocupam o mesmo lugar, fica a da peça que
//     está mais embaixo na lista (a mais nova), e a outra é recortada: uma não atravessa a outra
//   - se todas são formas criadas, a peça guarda a receita (js/base/formas3d/objeto.js) e
//     "Separar formas" devolve cada uma, no lugar onde estiver
//
// Receitas:
//   forma-juntar   { objetos, modo: 'somar' | 'tirar' | 'cruzar', alvo, nome }
//                  somar: sólidos juntos, menos os furos; tirar: o alvo menos todas as outras;
//                  cruzar: só o que os sólidos têm em comum
//   forma-separar  { objeto, nome }
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { biblioteca, temBiblioteca } from '../../base/bibliotecas.js';
import { levarParaPlaca, caixaDoObjeto } from '../../base/placas.js';
import { determinante, compor, inversa, IDENTIDADE_T } from '../../base/pecas.js';
import { filamentoDaParte, todasAsPartes } from '../../base/projeto.js';
import { excluir } from '../../base/mesa/pecas.js';
import { juntar, reordenarTriangulos } from '../../base/mesa/organizar.js';
import { ehFuro, itemDaPeca, construcaoDe, guardarConstrucao, porFormas, lugarDoItem } from '../../base/formas3d/objeto.js';
import { semMigalhas } from '../../base/formas3d/livres.js';
import { criarContexto } from '../nucleo/selecao.js';
import { parteEmCores } from '../nucleo/detalhes.js';
import { paredesFinas } from '../nucleo/paredes-finas.js';
import { paraManifold, ErroBooleana } from './booleana.js';
import { novoTrabalho } from './recortar.js';
import { ErroNaPeca, trocarCorpo } from './na-peca.js';
import { garantirFilamentos } from './pintar.js';
import { FICHAS } from '../fichas.js';

const NADA = 1e-3; // mm³: menos que isso é resto de conta
const LEVE = 120000; // triângulos: até aqui o app confere a parede e as partes soltas depois de juntar

export const formaJuntar = {
  ...FICHAS['forma-juntar'],
  aplicar(malha, p, { aoProgresso = null } = {}) {
    return { volta: null, tela: 'refazer', info: combinarFormas(malha, p, { aoProgresso }) };
  },
};

export const formaSeparar = {
  ...FICHAS['forma-separar'],
  aplicar(malha, p) {
    return { volta: null, tela: 'refazer', info: separarFormas(malha, p) };
  },
};

const normal = (p) => !p.subtipo || p.subtipo === 'normal_part';
const aberta = (nome) => new ErroNaPeca(`"${nome}" tem a malha aberta: use Consertar › Conferir antes de juntar.`);

/** Junta tudo o que foi guardado para liberar no fim (o WASM não solta sozinho). */
function comLixo(fazer) {
  const lixo = new Set();
  try {
    return fazer((x) => { lixo.add(x); return x; });
  } finally {
    for (const x of lixo) x.delete();
  }
}

/** Vários sólidos num só. */
const unir = (lista, guardar) => (lista.length === 1 ? lista[0] : guardar(biblioteca('manifold').Manifold.union(lista)));

/** Cascas que se atravessam (o cabelo dentro da cabeça) viram um sólido só; uma peça oca fica como está. */
function semSobra(m, guardar) {
  const cascas = m.decompose();
  cascas.forEach(guardar);
  return cascas.length < 2 || cascas.some((c) => c.volume() <= 0) ? m : unir(cascas, guardar);
}

/** O sólido de uma parte, só para cortar ou medir (sem as cores). */
function solidoDaParte(malha, o, parte, guardar) {
  const { Manifold, Mesh } = biblioteca('manifold'), I = malha.indices, P = malha.posicoes;
  const ids = new Map(), V = [], T = new Uint32Array(parte.numTriangulos * 3);
  for (let i = 0; i < T.length; i++) {
    const v = I[parte.primeiroTriangulo * 3 + i];
    let k = ids.get(v);
    if (k === undefined) { k = V.length / 3; ids.set(v, k); V.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); }
    T[i] = k;
  }
  const fazer = () => {
    const malhaWasm = new Mesh({ numProp: 3, vertProperties: Float32Array.from(V), triVerts: T });
    malhaWasm.merge();
    let m;
    try { m = guardar(new Manifold(malhaWasm)); } catch { throw aberta(o.nome); }
    if (m.status() !== 'NoError') throw aberta(o.nome);
    return m;
  };
  let m = fazer();
  const virada = m.volume() < 0;
  if (virada) {
    for (let t = 0; t < T.length; t += 3) { const b = T[t + 1]; T[t + 1] = T[t + 2]; T[t + 2] = b; }
    m = fazer();
  }
  m = semSobra(m, guardar);
  m.virada = virada;
  return m;
}

const caixasCruzam = (a, b) => [0, 1, 2].every((e) => a.min[e] < b.max[e] && b.min[e] < a.max[e]);

/** A receita do grupo, se todas as peças têm a delas: { grupo, alvo, itens } ou null. */
function receitaDoGrupo(malha, pecas, modo, alvo, M0) {
  const itens = [], M0i = inversa(M0);
  for (const o of pecas) {
    const item = itemDaPeca(malha, o);
    if (!item) return null;
    itens.push({ ...item, T: compor(o.matriz, M0i) });
  }
  return { grupo: modo, alvo: alvo ? pecas.indexOf(alvo) : -1, itens };
}

/** As contas de juntar, sem mexer na malha: o que entra, o que fura e as cores que ficam. */
function planejar(malha, p, guardar, anda) {
  if (!temBiblioteca('manifold')) throw new ErroNaPeca('Uma parte do app (manifold) não carregou. Confira a internet e tente de novo.');
  const modo = ['tirar', 'cruzar'].includes(p.modo) ? p.modo : 'somar';
  const lista = [...new Set(p.objetos || [])].sort((a, b) => a - b).map((io) => malha.objetos[io]);
  if (lista.length < 2 || lista.some((o) => !o)) throw new ErroNaPeca('Escolha duas ou mais peças.');
  const alvo = modo === 'tirar' ? malha.objetos[p.alvo] : null;
  if (modo === 'tirar' && !lista.includes(alvo)) throw new ErroNaPeca('Escolha qual peça fica.');
  const solidos = modo === 'tirar' ? [alvo] : lista.filter((o) => !ehFuro(o));
  const furos = lista.filter((o) => !solidos.includes(o));
  if (!solidos.length) throw new ErroNaPeca('São todas furos: escolha também a peça que vai ser furada.');
  if (modo === 'cruzar' && solidos.length < 2) throw new ErroNaPeca('Para cruzar, escolha dois ou mais sólidos.');
  const eraFuro = !!alvo && ehFuro(alvo);
  const doObjeto = (o, partes) => unir(partes.map((pt) => solidoDaParte(malha, o, pt, guardar)), guardar);
  const cortes = furos.map((o) => ({ o, m: doObjeto(o, ehFuro(o) ? o.partes : o.partes.filter(normal)), caixa: caixaDoObjeto(malha, malha.objetos.indexOf(o)) }));
  const pedacos = []; // cada parte normal dos sólidos: { o, parte, m, filamento }
  for (const o of solidos) for (const parte of o.partes) if (eraFuro || normal(parte)) pedacos.push({ o, parte, m: solidoDaParte(malha, o, parte, guardar), filamento: filamentoDaParte(parte, o) });
  if (!pedacos.length) throw new ErroNaPeca('Estas peças não têm nada para juntar.');
  anda(0.2);
  // uma cor cada, na ordem da peça mais nova que a usa; ao cruzar, fica a cor da primeira
  const grupos = [];
  for (const x of pedacos) {
    const cor = modo === 'cruzar' ? pedacos[0].filamento : x.filamento;
    const i = grupos.findIndex((g) => g.filamento === cor), g = i < 0 ? { filamento: cor, pedacos: [] } : grupos.splice(i, 1)[0];
    g.pedacos.push(x);
    grupos.push(g);
  }
  // o que recorta cada pedaço: os furos e os pedaços de cor mais nova (nunca os da mesma peça:
  // as cores de um modelo pronto já vêm encostadas uma na outra). Só entra o que encosta mesmo.
  const encostou = new Set(), caixas = new Map(solidos.map((o) => [o, caixaDoObjeto(malha, malha.objetos.indexOf(o))]));
  const toca = (x, c) => caixasCruzam(caixas.get(x.o), c.caixa) && guardar(x.m.intersect(c.m)).volume() > NADA;
  grupos.forEach((g, k) => {
    const novos = grupos.slice(k + 1).flatMap((h) => h.pedacos.map((x) => ({ o: x.o, m: x.m, caixa: caixas.get(x.o) })));
    for (const x of g.pedacos) {
      const furam = cortes.filter((c) => toca(x, c));
      furam.forEach((c) => encostou.add(c));
      x.cortes = [...novos.filter((c) => c.o !== x.o && toca(x, c)), ...furam];
    }
    // o mesmo corte vale para o grupo inteiro? então junta antes e corta uma vez só
    const todos = [...new Map(g.pedacos.flatMap((x) => x.cortes).map((c) => [c.m, c])).values()];
    g.umaVez = modo === 'cruzar' || todos.every((c) => g.pedacos.every((x) => x.o !== c.o));
    g.cortes = todos;
  });
  const semEncostar = cortes.filter((c) => !encostou.has(c)).map((c) => c.o.nome);
  // sobra alguma coisa de cada cor? Quase sempre a conta dos volumes já responde
  const soma = (l) => l.reduce((v, c) => v + c.m.volume(), 0);
  const ficam = grupos.filter((g) => {
    if (modo !== 'cruzar' && g.pedacos.some((x) => x.m.volume() - soma(x.cortes) > 1)) return true;
    return juntarCor(g, g.pedacos.map((x) => x.m), modo, guardar).volume() > NADA;
  });
  if (!ficam.length) throw new ErroNaPeca(modo === 'cruzar' ? 'Estas peças não têm nenhuma parte em comum.' : 'Não sobra nada: o furo é maior que a peça.');
  const escondidas = grupos.filter((g) => !ficam.includes(g)).map((g) => g.pedacos[0].o.nome);
  return { modo, lista, alvo, solidos, furos, eraFuro, pedacos, grupos, ficam, semEncostar, escondidas };
}

/** A prévia: os triângulos de cada cor, prontos para a tela. Não muda a malha. */
export function verFormas(malha, p) {
  return comLixo((guardar) => {
    const plano = planejar(malha, p, guardar, () => {});
    const cores = plano.ficam.map((g) => {
      const mesh = juntarCor(g, g.pedacos.map((x) => x.m), plano.modo, guardar).getMesh(), pos = new Float32Array(mesh.triVerts.length * 3);
      mesh.triVerts.forEach((v, i) => { for (let e = 0; e < 3; e++) pos[i * 3 + e] = mesh.vertProperties[v * mesh.numProp + e]; });
      return { filamento: g.filamento, pos };
    });
    return { cores, semEncostar: plano.semEncostar };
  });
}

/**
 * Junta as peças. Muda a malha. Devolve { objeto, partes, pedacos, semEncostar: [nomes], fina,
 * guardou (dá para separar depois?), avisos, painel }.
 */
export function combinarFormas(malha, p = {}, { aoProgresso = null, medir = true } = {}) {
  const anda = (f) => { if (aoProgresso) aoProgresso(f); };
  return comLixo((guardar) => {
    // peças de STL ainda sem lugar vão para a placa; se a conta não der, elas voltam
    const soltas = malha.objetos.filter((o) => !o.matriz), posicoes = soltas.length ? malha.posicoes.slice() : null, matrizes = soltas.map((o) => o.partes.map((x) => x.matriz));
    levarParaPlaca(malha);
    let plano;
    try { plano = planejar(malha, p, guardar, anda); } catch (e) {
      if (posicoes) { malha.posicoes.set(posicoes); soltas.forEach((o, i) => { o.matriz = null; o.partes.forEach((x, k) => { x.matriz = matrizes[i][k]; }); }); }
      throw e;
    }
    const { modo, lista, alvo, solidos, furos, eraFuro, pedacos, grupos, ficam, semEncostar, escondidas } = plano;
    anda(0.4);

    // peças espelhadas guardam a pintura ao contrário: a base é, de preferência, uma que não seja
    const base = solidos.find((o) => determinante(o.matriz) > 0) || solidos[0];
    const M0 = [...base.matriz], receita = receitaDoGrupo(malha, lista, modo, alvo, M0);
    if (receita && p.limpar) receita.limpar = true;
    if (p.limpar) for (const g of ficam) g.limpar = true;
    const nome = (p.novoNome || base.nome), sobras = solidos.flatMap((o) => o.partes.filter((x) => !pedacos.some((y) => y.parte === x)));

    // daqui em diante a malha muda: um objeto só, com as partes na ordem das cores
    const chave = (o, parte) => `${malha.objetos.indexOf(o)}:${o.partes.indexOf(parte)}`;
    const ordem = [base, ...solidos.filter((o) => o !== base)];
    const quais = new Map(pedacos.map((x) => [chave(x.o, x.parte), x]));
    const seguir = ordem.flatMap((o) => o.partes.map((parte) => quais.get(chave(o, parte)) || null));
    let alvoFinal = base;
    if (ordem.length > 1) {
      const r = juntar(malha, ordem.map((o) => malha.objetos.indexOf(o)));
      alvoFinal = malha.objetos[r.objeto];
    }
    alvoFinal.juntando = true; // (as contas refazem a lista de objetos: é por aqui que ela acha a peça)
    const partesDe = new Map();
    alvoFinal.partes.forEach((parte, i) => { if (seguir[i]) partesDe.set(seguir[i], parte); });
    const outras = alvoFinal.partes.filter((_, i) => !seguir[i]);
    organizarPartes(malha, alvoFinal, ficam, grupos, partesDe, outras);
    const sobra = furos.map((o) => malha.objetos.indexOf(o)).filter((io) => io >= 0);
    if (sobra.length) excluir(malha, sobra);
    anda(0.5);

    ficam.forEach((g, i) => {
      if (g.pedacos.length > 1 || g.cortes.length) fundirParte(malha, malha.objetos.find((o) => o.juntando), i, g, modo, guardar);
      anda(0.5 + (0.4 * (i + 1)) / ficam.length);
    });
    const objeto = malha.objetos.findIndex((o) => o.juntando), o = malha.objetos[objeto];
    delete o.juntando;
    if (eraFuro) for (const x of o.partes) x.subtipo = 'negative_part';
    o.nome = nome;
    o.extrusora = ficam[0].filamento;
    if (o.partes.length === 1) o.partes[0].nome = nome;
    delete o.construcao;
    if (receita && !sobras.length) guardarConstrucao(malha, o, { ...receita, cores: ficam.map((g) => g.filamento) });
    garantirFilamentos(malha, Math.max(...ficam.map((g) => g.filamento)), null, [], { definir: false });

    // avisos (C2d)
    // (a conta das partes soltas e da parede é para peça de formas; modelo pesado tem o Conferir)
    const leve = o.numTriangulos < LEVE, tudo = leve ? unir(ficam.map((g) => g.final || g.pedacos[0].m), guardar) : null;
    const partesSoltas = leve ? tudo.decompose().map(guardar).filter((x) => x.volume() > NADA).length : 1;
    const avisos = [];
    if (semEncostar.length) avisos.push(`${semEncostar.slice(0, 3).map((n) => `"${n}"`).join(', ')}${semEncostar.length > 3 ? ` e mais ${semEncostar.length - 3}` : ''} não ${semEncostar.length === 1 ? 'encosta' : 'encostam'} na peça: ${semEncostar.length === 1 ? 'esse furo não tirou' : 'esses furos não tiraram'} nada.`);
    if (partesSoltas > 1) avisos.push(`A peça ficou em ${partesSoltas} pedaços que não se encostam.`);
    if (escondidas.length) avisos.push(`"${escondidas[0]}" ficou toda dentro de outra cor e sumiu.`);
    const fina = medir && leve ? paredesFinas(tudo) : null;
    if (fina) avisos.push(`Há parede com ${fina.minima.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mm. Abaixo de 1,2 mm a peça pode quebrar.`);
    return { objeto, partes: o.partes.length, pedacos: partesSoltas, semEncostar, fina, guardou: !!o.construcao, avisos, painel: { avisos } };
  });
}

/** Os pedaços de uma cor (ms, na ordem de g.pedacos) juntos, ou o que têm em comum, menos os cortes. */
function juntarCor(g, ms, modo, guardar) {
  const { Manifold } = biblioteca('manifold');
  const menos = (m, cortes) => (cortes.length ? guardar(m.subtract(unir(cortes.map((c) => c.m), guardar))) : m);
  if (modo === 'cruzar') {
    // cada peça é um sólido: as partes dela juntas
    const porPeca = new Map();
    g.pedacos.forEach((x, i) => porPeca.set(x.o, [...(porPeca.get(x.o) || []), ms[i]]));
    return menos(guardar(Manifold.intersection([...porPeca.values()].map((l) => unir(l, guardar)))), g.cortes);
  }
  return g.umaVez ? menos(unir(ms, guardar), g.cortes) : unir(ms.map((m, i) => menos(m, g.pedacos[i].cortes)), guardar);
}

/**
 * As partes do objeto viram uma por cor (as que ficam), com os triângulos de cada peça de origem
 * em seguida; g.faixas diz onde cada origem está: [{ n, o }]. As que somem saem da malha.
 */
function organizarPartes(malha, o, ficam, grupos, partesDe, outras) {
  const saem = grupos.filter((g) => !ficam.includes(g));
  const ordem = new Uint32Array(malha.indices.length / 3);
  for (let t = 0; t < ordem.length; t++) ordem[t] = t;
  let n = o.primeiroTriangulo;
  const por = (parte) => { for (let t = 0; t < parte.numTriangulos; t++) ordem[n++] = parte.primeiroTriangulo + t; };
  const partes = [];
  const montar = (g) => {
    const inicio = n, primeira = partesDe.get(g.pedacos[0]);
    g.faixas = g.pedacos.map((x) => { const parte = partesDe.get(x), a = n - inicio; por(parte); return { a, b: n - inicio, o: x.o }; });
    return { ...primeira, subtipo: 'normal_part', primeiroTriangulo: inicio, numTriangulos: n - inicio, primeiroVertice: 0, numVertices: 0, extrusora: g.filamento };
  };
  for (const g of ficam) partes.push(montar(g));
  for (const parte of outras) { const inicio = n; por(parte); partes.push({ ...parte, primeiroTriangulo: inicio }); }
  const fim = n;
  for (const g of saem) montar(g);
  const total = o.numTriangulos;
  reordenarTriangulos(malha, ordem);
  o.partes = partes;
  if (fim - o.primeiroTriangulo === total) return;
  // as que somem viram um objeto só delas, no fim da faixa, e ele é tirado
  o.numTriangulos = fim - o.primeiroTriangulo;
  const resto = { ...o, juntando: false, primeiroTriangulo: fim, numTriangulos: total - o.numTriangulos, partes: [{ ...partes[0], primeiroTriangulo: fim, numTriangulos: total - o.numTriangulos }] };
  malha.objetos.push(resto);
  excluir(malha, [malha.objetos.length - 1]);
}

/** A parte i do objeto, com as peças de origem uma ao lado da outra, vira o sólido final com a pintura no lugar. */
function fundirParte(malha, objeto, i, g, modo, guardar) {
  const k = todasAsPartes(malha).findIndex((x) => x.parte === objeto.partes[i]), parte = objeto.partes[i];
  const wasm = biblioteca('manifold'), trab = novoTrabalho(malha), w = parteEmCores(trab, criarContexto(malha), k);
  const nome = objeto.nome, inverter = w.sinal < 0;
  // os triângulos de trabalho de cada origem; todos com o mesmo número, para a pintura voltar
  const junto = { id0: wasm.Manifold.reserveIDs(1), chaves: new Map() }, ms = [];
  const listas = g.faixas.map(() => []);
  let q = 0;
  for (let t = 0; t < w.sel.length; t++) {
    const x = w.orig[t] - parte.primeiroTriangulo;
    if (x < g.faixas[q].a || x >= g.faixas[q].b) q = g.faixas.findIndex((f) => x >= f.a && x < f.b);
    if (q < 0) throw new ErroNaPeca(`Não consegui separar as cores de "${nome}".`);
    listas[q].push(t);
  }
  listas.forEach((l, j) => {
    const L = new Uint32Array(l.length * 3);
    l.forEach((t, c) => { for (let e = 0; e < 3; e++) L[c * 3 + e] = w.L[t * 3 + e]; });
    let m;
    try { m = guardar(paraManifold(wasm, trab, L, l.length, { inverter, junto, faces: l }).m); } catch (e) { throw e instanceof ErroBooleana ? aberta(g.faixas[j].o.nome) : e; }
    m = semSobra(m, guardar);
    ms.push(m);
  });
  let corpo = juntarCor(g, ms, modo, guardar);
  if (g.limpar) corpo = semMigalhas(corpo, guardar);
  g.final = corpo;
  if (corpo.status() !== 'NoError' || corpo.isEmpty()) throw new ErroNaPeca('A conta de juntar falhou. Use Consertar › Conferir e tente de novo.');
  trocarCorpo(malha, { trab, w, k, entrada: { id0: junto.id0, chaves: junto.chaves, T: w.L, n: w.sel.length, inverter }, nome }, corpo, g.filamento);
}

/** Devolve as formas de um grupo, cada uma no lugar dela. Muda a malha. */
export function separarFormas(malha, { objeto } = {}) {
  const o = malha.objetos[objeto];
  if (!o) throw new ErroNaPeca('Essa peça não existe mais.');
  const item = construcaoDe(malha, o);
  if (!item || !item.grupo) throw new ErroNaPeca(!item && o.construcao ? 'Esta peça mudou depois de juntar: para voltar às formas, use o Histórico.' : 'Esta peça não foi feita juntando formas.');
  const M = [...o.matriz], furo = ehFuro(o), ip = Math.max(0, malha.placas.findIndex((pl) => pl.objetos.includes(objeto)));
  const agora = o.partes.map((p) => filamentoDaParte(p, o)), pintada = temPintura(malha, o);
  excluir(malha, [objeto]);
  const novos = porItens(malha, item, M, agora);
  malha.placas[ip].objetos = [...malha.placas[ip].objetos, ...novos].sort((a, b) => a - b);
  const avisos = [];
  if (pintada) avisos.push('A pintura feita nesta peça saiu: as formas voltaram como nasceram.');
  if (furo) avisos.push('A peça era um furo: as formas voltaram com o papel que tinham antes de juntar.');
  return { pecas: novos.length, novos, avisos, painel: { avisos } };
}

/** Os itens do grupo viram peças (grupo dentro de grupo volta juntado). Devolve os índices. */
export function porItens(malha, item, M, agora = null) {
  const cor = (f) => { const i = agora ? (item.cores || []).indexOf(f) : -1; return i >= 0 && agora[i] ? agora[i] : f; };
  const novos = [];
  for (const x of item.itens) {
    const T = lugarDoItem(x, M);
    if (x.forma) { novos.push(...porFormas(malha, [{ item: { ...x, filamento: cor(x.filamento) }, M: T }])); continue; }
    const filhos = porItens(malha, x, T, (x.trocas || x.cores || []).map(cor));
    const r = combinarFormas(malha, { objetos: filhos, modo: x.grupo, alvo: filhos[x.alvo], limpar: x.limpar, novoNome: x.nome }, { medir: false }), o = malha.objetos[r.objeto];
    if (x.papel === 'furo') for (const p of o.partes) p.subtipo = 'negative_part';
    novos.push(r.objeto);
  }
  return novos;
}

function temPintura(malha, o) {
  const p = malha.pinturaCor;
  return !!p && p.inicio[o.primeiroTriangulo + o.numTriangulos] > p.inicio[o.primeiroTriangulo];
}
