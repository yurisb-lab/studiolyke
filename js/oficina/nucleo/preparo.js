// "Preparar boneco" (bloco 2.13): o que cada passo faria neste modelo. Aqui o app só olha: não
// muda a malha. Cada passo devolve o que achou, em palavras, e as receitas prontas para as
// operações que já existem (a mesma conta que a ferramenta de cada passo faz sozinha).
//
// A ordem foi medida nos bonecos de teste (docs/PLANO.md, bloco 2.13):
//   - boneco inteiro: faixas, dividir, destacar. Destacar antes estraga a emenda, e dividir
//     antes deita as partes, e aí a listra deixa de dar a volta deitada;
//   - boneco que já vem em peças: encaixar primeiro, porque faixas e destacar apagam a posição
//     de montagem que o 3MF guarda.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { temImagem } from '../../base/lugar-da-imagem.js';
import { todasAsPartes, filamentoDaParte } from '../../base/projeto.js';
import { resumirPintura } from '../../base/pintura.js';
import { analisarApoio, caixaDeObjetos } from './corte.js';
import { lerSola, analisarSola, LADO_DA_TELA } from './sola.js';
import { pecasJuntas, acharEncontros } from './encontros.js';
import { paresDosEncontros } from './encontros-escolha.js';
import { gruposDeMontagem } from './montagem.js';
import { acharFaixas } from './faixas.js';
import { bordasMacicas, marcarMacicas, escolherCortes, faixasDosCortes } from './macicas.js';
import { acharBoneco } from './boneco.js';
import { prepararGrade, repartir, receitaDoBoneco } from './boneco-cortes.js';
import { acharDetalhes } from './detalhes.js';
import { sugeridos } from './detalhes-marcas.js';
import { frasesDoResumo } from './frases-conserto.js';
import { ITENS_PADRAO, ESPESSURA_FOLHA, MANCHAS_PADRAO, DETALHE } from '../padroes.js';
import { verBase } from '../ops/base-pes.js';
import { CORES_DO_AMS } from './preparo-passos.js';

export const CORTE_SOZINHO = 2; // mm: embaixo, mais que isso só com o Yuri conferindo
export const GIRO_SOZINHO = 10; // graus: girar mais que isso para nivelar, também

const fmt = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const conta = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const emLista = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} e ${l[l.length - 1]}` : l[0] || '');
const nada = (texto, mais = {}) => ({ estado: 'nada', texto, ops: [], ...mais });

/** A cor de textura que ainda não virou filamento (a mesma conta do aviso da tela). */
const corDeTextura = (m) => !!m.corSuave && !(m.filamentos || []).some((f) => f && f.novo);

/**
 * O boneco é uma peça só ou já vem em peças? { emPecas, n, objeto (o maior), sozinho (não há
 * mais nada no modelo) }. Depois de dividido, ele conta como boneco em peças.
 */
export function formaDoBoneco(m) {
  let objeto = 0;
  m.objetos.forEach((o, i) => { if (!o.pino && (m.objetos[objeto].pino || o.numTriangulos > m.objetos[objeto].numTriangulos)) objeto = i; });
  const n = m.objetos.filter((o) => !o.pino).length;
  if (n < 2) return { emPecas: false, n, objeto, sozinho: true };
  if (n < m.objetos.length || gruposDeMontagem(m).length) return { emPecas: true, n, objeto, sozinho: false };
  const j = pecasJuntas(m, objeto);
  return { emPecas: j.n > 0, n: j.n || n, objeto, sozinho: false };
}

/** Os filamentos que o modelo usa. */
export function filamentosUsados(m) {
  const r = m.pinturaCor && (m.pinturaCor.resumo || resumirPintura(m)), s = new Set((r && r.estados) || []);
  for (const { parte, objeto } of todasAsPartes(m)) if (!parte.subtipo || parte.subtipo === 'normal_part') s.add(filamentoDaParte(parte, objeto));
  return [...s].sort((a, b) => a - b);
}

// --- os passos --------------------------------------------------------------------

function malha(m, forma, { diagnostico }) {
  const d = diagnostico(m), soltas = d.total.soltas || 0;
  const avisos = soltas ? [soltas === 1 ? '1 parte solta não encosta no resto: na impressão, cairia. Veja em Ajustar.' : `${soltas} partes soltas não encostam no resto: na impressão, cairiam. Veja em Ajustar.`] : [];
  if (!d.bambuPedeReparo) return nada('Malha fechada, sem furos.', { avisos });
  // em peças, cada uma é consertada sozinha (juntar faria do boneco uma peça só)
  const itens = { ...ITENS_PADRAO, ...(forma.emPecas ? { costurar: false, partes: false } : {}) };
  const quais = frasesDoResumo(d.total).filter((f) => ['folhas', 'furos', 'virar', 'leques'].includes(f.chave)).slice(0, 2).map((f) => f.texto);
  return { estado: 'fazer', texto: `${emLista(quais)}.`, avisos, ops: [{ tipo: 'consertar', params: { itens, espessura: ESPESSURA_FOLHA, lado: 'dentro', fora: [], resumo: quais.join(', ') }, texto: 'Consertando a malha…' }] };
}

function cores(m) {
  if (corDeTextura(m)) {
    const params = { cores: 0, maximo: CORES_DO_AMS, manchas: MANCHAS_PADRAO, aberturas: true, fino: true };
    if (temImagem(m)) params.imagem = true;
    return { estado: 'fazer', texto: `A cor de textura vira até ${CORES_DO_AMS} filamentos.`, ops: [{ tipo: 'cores-filamentos', params, texto: 'Separando as cores…' }] };
  }
  const n = filamentosUsados(m).length;
  if (n > CORES_DO_AMS) return nada(`Usa ${n} filamentos.`, { avisos: [`O AMS tem ${CORES_DO_AMS} cores e este modelo usa ${n}. Junte as parecidas em Cor › Trocar cor.`] });
  return nada(n > 1 ? `Já usa ${n} filamentos.` : 'Uma cor só.');
}

function pe(m, forma) {
  if (forma.emPecas) return nada('Já vem em peças: cada uma tem o lado dela.');
  const o = m.objetos[forma.objeto], a = analisarApoio(m, forma.objeto);
  if (!a) return nada('Não consegui achar o apoio.');
  const giro = a.inclinacao > 0.05, corta = a.corte > 0.005;
  if (!giro && !corta) return nada('Já está de pé.', a.angulo > 0 ? {} : { avisos: ['Ele tomba sozinho: na mesa, use suporte ou uma base.'] });
  const params = { objeto: forma.objeto, normal: [...a.normal], corte: a.corte, nome: o.nome };
  if (corta) {
    const parte = o.partes.find((p) => !p.subtipo || p.subtipo === 'normal_part');
    const sola = lerSola(m, forma.objeto, { normal: a.normal, nivel: a.s - a.corte, lado: LADO_DA_TELA });
    if (sola && parte && analisarSola(sola, filamentoDaParte(parte, o)).temCores) params.sola = { tipo: 'cores' };
  }
  const faz = [giro && `gira ${fmt(a.inclinacao)}°`, corta && `corta ${fmt(a.corte)} mm embaixo`].filter(Boolean), texto = faz.join(' e ');
  const muito = a.corte > CORTE_SOZINHO || a.inclinacao > GIRO_SOZINHO, cx = caixaDeObjetos(m, [forma.objeto]);
  const f = a.face, k = f.length / 3, centro = k ? [0, 1, 2].map((e) => { let s = 0; for (let i = 0; i < k; i++) s += f[i * 3 + e]; return s / k; }) : [...a.origem];
  return {
    estado: muito ? 'pode' : 'fazer', texto: `${texto.charAt(0).toUpperCase()}${texto.slice(1)}.`,
    avisos: muito ? ['É bastante para fazer sozinho, por isso veio desligado. Confira em Ajustar.'] : a.angulo > 0 ? [] : ['Mesmo assim ele tomba sozinho: na mesa, use suporte ou uma base.'],
    ops: [{ tipo: 'por-de-pe', params, texto: 'Pondo de pé…' }],
    previa: { planos: [{ origem: [...a.origem], normal: [...a.normal], centro, lado: Math.max(10, 0.8 * Math.hypot(cx.tamanho[0], cx.tamanho[1])) }] },
  };
}

/** A base para os pés (3.6): vem sempre desligada, porque nem todo boneco é vendido com base. */
function base(m, forma) {
  if (m.objetos.some((o) => o.pino && o.pino.base)) return nada('Já tem base.');
  if (forma.emPecas) return nada('Já vem em peças: faça a base em Encaixar › Base, para a peça dos pés.');
  const o = m.objetos[forma.objeto];
  let r;
  try { r = verBase(m, { objeto: forma.objeto, formato: 'redonda' }); } catch (e) { return nada(`Não consegui montar a base: ${e.message}`); }
  return {
    estado: 'pode', texto: `${r.antes < 5 ? 'Ele tomba fácil sozinho. ' : ''}Uma base redonda de ${fmt(r.largura)} mm, ${r.encaixe === 'pe' ? 'com o rebaixo no formato do pé' : 'presa com pino'}. Para mudar o formato ou pôr o nome, abra em Ajustar.`, avisos: r.avisos,
    ops: [{ tipo: 'base-pes', params: { objeto: forma.objeto, nome: o.nome, formato: 'redonda', filamento: 1 }, texto: 'Fazendo a base…', folga: [forma.objeto] }],
  };
}

function faixas(m, forma, { aoProgresso }) {
  if (corDeTextura(m)) return { estado: 'depois', texto: 'Procuro depois que as cores virarem filamento.', ops: [] };
  if (!m.pinturaCor) return nada('Sem pintura: não há listra para procurar.');
  const ops = [], trocas = [];
  let maximo = 0, total = 0;
  m.objetos.forEach((o, io) => {
    if (o.pino) return;
    const an = acharFaixas(m, io, { aoProgresso: aoProgresso && ((f) => aoProgresso((io + f) / m.objetos.length)) });
    if (!an.perfil) return;
    // as mesmas bordas que a ferramenta marca ao abrir "Faixas maciças"
    const marcadas = marcarMacicas(an, new Set(an.bordas.filter((b) => b.sugerida).map((b) => b.id)));
    const { z0, z1 } = an.perfil, bordas = bordasMacicas(an, { marcadas, seguir: true });
    const { cortes } = escolherCortes(bordas.filter((b) => b.z > z0 + 0.05 && b.z < z1 - 0.05));
    if (!cortes.length) return;
    const n = faixasDosCortes(an.perfil, cortes).length, cx = caixaDeObjetos(m, [io]);
    maximo = Math.max(maximo, cortes.length);
    total += n;
    ops.push({ tipo: 'faixas-macicas', params: { objeto: io, bordas, nome: o.nome }, texto: `Fazendo ${n} faixas maciças em "${o.nome}"…` });
    // (a linha na peça é desenhada na página, na malha leve da tela)
    trocas.push({ objeto: io, caixa: [cx.min[0], cx.min[1], cx.max[0], cx.max[1]], cortes: cortes.map(({ z, linha, sobe }) => ({ z, linha, sobe })) });
  });
  if (!ops.length) return nada('Nenhuma listra que dê a volta.');
  // uma troca só (cabelo e rosto, calça e camisa) não é listra: fica a critério do Yuri
  if (maximo < 2) return { estado: 'pode', texto: 'Uma troca de cor que dá a volta, mas não é listra.', ops, previa: { trocas } };
  return { estado: 'fazer', texto: `${total} faixas${ops.length > 1 ? ` em ${ops.length} peças` : ''}: cada uma de uma cor só, por dentro também.`, ops, previa: { trocas } };
}

function encaixar(m, { aoProgresso }) {
  // dividido aqui no app (ou já com pinos): as juntas estão prontas
  if (gruposDeMontagem(m).length || m.objetos.some((o) => o.pino)) return nada('As peças já têm encaixe.');
  const an = acharEncontros(m, { aoProgresso }), n = an.encontros.length;
  const { pares } = paresDosEncontros({ analise: an, trocados: new Set(), escolhas: new Map() });
  if (!n) return nada('As peças não se encontram: não há o que encaixar.');
  if (!pares.length) return nada('As peças já têm encaixe, ou é só colar.');
  const tipos = [['formato', 'no formato da peça'], ['pino', 'com pino'], ['folga', 'só com folga']].map(([k, t]) => [pares.filter((p) => p.modo === k).length, t]).filter(([k]) => k);
  return {
    estado: 'fazer', texto: `${conta(pares.length, 'encaixe', 'encaixes')} em ${an.pecas.length} peças: ${emLista(tipos.map(([k, t]) => `${k} ${t}`))}.`,
    ops: [{ tipo: 'encaixar-pecas', params: { pares, chanfro: true, montagem: !!an.montagem, nome: `${conta(pares.length, 'encaixe', 'encaixes')}, preparar boneco` }, texto: `Fazendo ${conta(pares.length, 'encaixe', 'encaixes')}…`, folga: [...new Set(pares.map((p) => p.recebe[0]))] }],
  };
}

async function dividir(m, forma, op) {
  if (forma.emPecas) return encaixar(m, op);
  const io = forma.objeto, nome = m.objetos[io].nome;
  let r;
  try { r = await acharBoneco(m, io, { aoProgresso: op.aoProgresso, respirar: op.respirar }); } catch (e) {
    if (e.message === 'cancelado') throw e;
    return nada(`Não achei as partes do boneco: ${e.message}.`);
  }
  const tem = (t) => r.cortes.filter((c) => c.ligado && c.tipo === t).length;
  const rep = repartir(prepararGrade(r.grade), r.tronco, r.cortes);
  const { params, fora } = receitaDoBoneco({ objeto: io, nome, corpo: r.corpo, cortes: r.cortes, rep });
  if (!params.planos.length) return nada('Não achei onde dividir sozinho. Em Ajustar dá para marcar cada parte.');
  const planos = r.cortes.filter((c) => c.ligado && rep.cortes.get(c.id).solta).map((c) => ({ origem: c.origem, normal: c.normal, centro: rep.cortes.get(c.id).centro, lado: rep.cortes.get(c.id).lado }));
  // há outras peças no modelo: só divide sozinho o que parece mesmo um boneco
  const certo = forma.sozinho || (tem('perna') >= 2 && tem('cabeca') + tem('braco') > 0);
  return {
    estado: certo ? 'fazer' : 'pode', texto: `${params.planos.length + 1} partes: ${emLista([r.corpo, ...params.planos.map((p) => p.nome)])}.`,
    avisos: [...r.avisos.map((a) => a.texto || a), ...(fora.length ? [`Fica junto do corpo: ${fora.join(', ')}.`] : [])],
    ops: [{ tipo: 'cortar', params, texto: `Dividindo "${nome}" em ${params.planos.length + 1} partes…`, encaixes: [io] }],
    previa: { planos },
  };
}

function detalhes(m, forma, { aoProgresso }) {
  if (corDeTextura(m)) return { estado: 'depois', texto: 'Procuro depois que as cores virarem filamento.', ops: [] };
  if (!m.pinturaCor) return nada('Sem pintura: não há detalhe para destacar.');
  const an = acharDetalhes(m, { aoProgresso }), marcados = sugeridos(an), lista = an.detalhes.filter((d) => marcados.has(d.id));
  const fora = an.detalhes.length - lista.length;
  if (!lista.length) return nada(fora ? `${conta(fora, 'detalhe achado, mas ele fica só pintado', 'detalhes achados, mas eles ficam só pintados')}.` : 'Nenhum olho, sobrancelha ou brasão pintado.');
  return {
    estado: 'fazer', texto: `${conta(lista.length, 'detalhe vira peça', 'detalhes viram peças')} de uma cor só${fora ? `; ${fora} ${fora === 1 ? 'fica' : 'ficam'} só ${fora === 1 ? 'pintado' : 'pintados'}` : ''}.`,
    avisos: an.avisos || [],
    ops: [{ tipo: 'destacar-detalhe', params: { detalhes: lista.map((d) => ({ cor: d.cor, ponto: d.ponto, caixa: d.caixa })), profundidade: DETALHE.profundidade, nome: '' }, texto: `Destacando ${conta(lista.length, 'detalhe', 'detalhes')}…`, folga: [...new Set(lista.map((d) => d.objeto))] }],
    previa: { linhas: juntarLinhas(lista.map((d) => d.linhas)) },
  };
}

function juntarLinhas(listas) {
  const r = new Float32Array(listas.reduce((n, l) => n + l.length, 0));
  let k = 0;
  for (const l of listas) { r.set(l, k); k += l.length; }
  return r;
}

const PLANOS = { malha, cores, pe, base, faixas, dividir, detalhes };

/**
 * O que o passo faria no modelo como ele está agora. passo: 'malha' | 'cores' | 'pe' | 'base' | 'faixas' |
 * 'dividir' | 'detalhes'. opcoes: { diagnostico(malha) (só no passo da malha), aoProgresso, respirar }.
 * Devolve { passo, forma, estado, texto, avisos, ops, previa: { planos, linhas, trocas } }. estado:
 *   'fazer'  achou e vem ligado;      'pode'   achou, mas vem desligado;
 *   'nada'   não há o que fazer;      'depois' só dá para saber depois das cores.
 * ops: [{ tipo, params, texto, folga | encaixes: [objetos] (de quem é o perfil de folga) }].
 */
export async function planejarPasso(m, passo, opcoes = {}) {
  const forma = formaDoBoneco(m), r = await PLANOS[passo](m, forma, opcoes);
  return { passo, forma, avisos: [], ...r, previa: { planos: [], linhas: new Float32Array(0), trocas: [], ...r.previa } };
}
