// Kit por criança (Balcão, etapa 4.12f): um nome faz as peças do kit combinando (a mesma fonte, o
// mesmo contorno, as mesmas cores), e a lista da turma faz o kit de todo mundo. O telefone vai
// gravado no verso, sem gastar cor.
//
// O que vai no kit é uma lista: [{ tipo, qtd, forma?, receita?, rotulo? }]. Sem receita, a peça segue
// o visual do kit; com receita (um guardado do Yuri), ela fica como foi guardada e só troca o nome.
// A lista e o visual se guardam como PACOTE, com nome ("Pacote Escola"), e na lista da turma cada
// criança pode ter o seu: "Ana; 1º ano A; 85 90000-0001; Festa".
//
// As peças são as dos outros produtos, com a mesma base e o mesmo relevo: a cor troca uma vez só,
// para todas juntas, e o kit inteiro divide a placa. (Na tag, a terceira cor vai na borda.)
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { gerarChaveiro, ErroChaveiro, normalizar, fontesDoChaveiro } from '../chaveiro.js';
import { CHAVEIRO_PADRAO, SLOTS } from '../padroes.js';
import { avisosDoDetalhe, nomeDoDetalhe } from '../contornos.js';
import { gerarPingente, nomeDoEnfeite, ehEnfeite } from '../enfeites.js';
import { distanciaDasCores } from '../../base/nomes-das-cores.js';
import { montarMesa } from '../../base/lote.js';
import { FONTE_VERSO } from '../verso.js';
import { recolorir } from '../recolorir.js';
import { TAG } from './tag.js';
import { LAPIS } from './lapis.js';
import { INICIAL } from './inicial.js';
import { FLOR } from './flor.js';
import { LETRA_EM_PE } from './letra-em-pe.js';
import { TOPO } from './topo.js';
import { fontesDoGrupo, grupoDoNome } from './letras.js';
import { ErroPlano, normalizarReceita, campoContorno, campoDetalhe, campoEngrossar, texto, numero, opcao, filamento } from './comum.js';

export const FORMATOS_DO_KIT = [['contorno', 'Em volta do nome'], ['nuvem', 'Nuvem'], ['arredondado', 'Redondinho'], ['ondinhas', 'Ondinhas'], ['osso', 'Osso'], ['capsula', 'Cápsula']];
export const MAX_ITENS_DO_KIT = 12, MAX_DE_CADA = 20;
/** O que pode ir no kit combinando com ele: nome, e como se conta ("2 nomes no lápis"). */
export const ITENS_DO_KIT = Object.freeze([
  { id: 'chaveiro', nome: 'Chaveiro', varios: 'chaveiros' }, { id: 'tag', nome: 'Tag', varios: 'tags' }, { id: 'lapis', nome: 'Nome no lápis', varios: 'nomes no lápis' },
  { id: 'pingente', nome: 'Pingente', varios: 'pingentes' }, { id: 'inicial', nome: 'Inicial', varios: 'iniciais' }, { id: 'flor', nome: 'Flor com inicial', varios: 'flores com inicial' },
  { id: 'letraempe', nome: 'Letra em pé', varios: 'letras em pé' }, { id: 'mesa', nome: 'Nome de mesa', varios: 'nomes de mesa' }, { id: 'topo', nome: 'Topo de bolo', varios: 'topos de bolo' },
]);
const fichaDoItem = (tipo) => ITENS_DO_KIT.find((x) => x.id === tipo);

/** Os pacotes que já vêm prontos: só dizem o que vai no kit (o visual fica o da tela). */
export const PACOTES_PRONTOS = Object.freeze([
  { id: 'escola', nome: 'Escola', receita: { itens: [{ tipo: 'chaveiro', qtd: 1 }, { tipo: 'tag', qtd: 1 }, { tipo: 'lapis', qtd: 1 }] } },
  { id: 'escola-completo', nome: 'Escola completo', receita: { itens: [{ tipo: 'chaveiro', qtd: 2 }, { tipo: 'tag', qtd: 2 }, { tipo: 'lapis', qtd: 4 }, { tipo: 'pingente', qtd: 1 }] } },
  { id: 'festa', nome: 'Festa', receita: { itens: [{ tipo: 'topo', qtd: 1 }, { tipo: 'mesa', qtd: 1 }, { tipo: 'chaveiro', qtd: 1 }] } },
  { id: 'quarto', nome: 'Quarto', receita: { itens: [{ tipo: 'letraempe', qtd: 1 }, { tipo: 'mesa', qtd: 1 }] } },
]);

let outros = []; // os produtos do Balcão, para os guardados que entram no kit
let meus = []; // os pacotes do Yuri: [{ id, nome, receita }]
export const definirProdutos = (lista) => { outros = lista; };
export const definirPacotes = (lista) => { meus = lista; };
export const todosOsPacotes = () => [...meus, ...PACOTES_PRONTOS];
/** Um guardado deste tipo pode ir no kit? (precisa ter um nome para trocar) */
export const serveNoKit = (tipo) => tipo === 'chaveiro' || (tipo !== 'kit' && outros.some((p) => p.id === tipo && p.lote && !p.lote.mostrar)) || ['topo', 'letreiro'].includes(tipo);

const DA_CRIANCA = ['texto', 'turma', 'telefone', 'pacote', 'coresNomes', 'placasPorCor'];
/** O que um pacote guarda: tudo, menos os dados da criança. */
export function receitaDoPacote(r) {
  const x = Object.fromEntries(Object.entries(r).filter(([k]) => !DA_CRIANCA.includes(k)));
  return { ...x, grupos: { letras: { ...r.grupos.letras, nomes: {} } } };
}
export const aplicarPacote = (r, pacote) => normalizarReceita(KIT, { ...r, ...pacote.receita, ...Object.fromEntries(DA_CRIANCA.map((k) => [k, r[k]])), ...(pacote.receita.grupos ? { grupos: { letras: { ...pacote.receita.grupos.letras, nomes: r.grupos.letras.nomes } } } : {}) });
const simples = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/^pacote\s+/, '').trim();
/** A criança que pediu um pacote na lista recebe o dela (o nome que não existe fica, para avisar). */
function resolver(r) {
  const p = r.pacote && todosOsPacotes().find((x) => simples(x.nome) === simples(r.pacote));
  return p ? { ...aplicarPacote(r, p), pacote: '' } : r;
}

function limparItens(v) {
  if (!Array.isArray(v)) return PACOTES_PRONTOS[0].receita.itens.map((x) => ({ ...x }));
  return v.filter((x) => x && (x.receita && typeof x.receita === 'object' ? typeof x.tipo === 'string' : fichaDoItem(x.tipo))).slice(0, MAX_ITENS_DO_KIT).map((x) => ({
    tipo: x.tipo, qtd: Math.min(MAX_DE_CADA, Math.max(1, Math.round(Number(x.qtd)) || 1)),
    ...(x.tipo === 'pingente' && ehEnfeite(x.forma) ? { forma: x.forma } : {}), ...(x.tipo === 'chaveiro' && !x.receita && FORMATOS_DO_KIT.some(([id]) => id === x.forma) ? { forma: x.forma } : {}),
    ...(x.receita ? { receita: x.receita, rotulo: String(x.rotulo || 'Peça').slice(0, 60) } : {}),
  }));
}
export const nomeDoItem = (x) => (x.receita ? x.rotulo : fichaDoItem(x.tipo).nome);
const listar = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} e ${l[l.length - 1]}` : l[0] || '');
/** "chaveiro, tag e 2 nomes no lápis". */
export const resumoDosItens = (itens) => listar(itens.map((x) => (x.receita ? `${x.qtd > 1 ? `${x.qtd}× ` : ''}"${x.rotulo}"` : x.qtd > 1 ? `${x.qtd} ${fichaDoItem(x.tipo).varios}` : fichaDoItem(x.tipo).nome.toLowerCase())));
const tem = (tipo) => (r) => r.itens.some((x) => x.tipo === tipo && !x.receita);

export const KIT = {
  id: 'kit', nome: 'Kit por criança', arquivo: 'Kit', plural: 'kits',
  destaque: 'Chaveiro, tag e nome no lápis combinando, ou monte o seu pacote. Cole a lista e sai o kit da turma toda.',
  grupos: [{ id: 'letras', rotulo: 'Fonte', fonte: 'lilitaone', textos: ['texto'], soFonte: true }],
  resolver, fontesExtras,
  lote: { campos: ['texto', 'turma', 'telefone', 'pacote'], exemplo: 'Ana; 1º ano A; 85 90000-0001\nJoão; 1º ano A; 85 90000-0002\nMaria Clara; 1º ano A; 85 90000-0003', dica: 'Uma criança por linha: nome; turma; telefone; pacote. Só o nome é obrigatório. Sem pacote, vale o que está marcado abaixo. Dois kits da Ana: Ana x2' },
  secoes: [
    { titulo: 'Criança', id: 'texto', campos: [
      texto('texto', 'Nome', 'Maria'), texto('turma', 'Turma', '1º ano A', { nota: 'opcional, vai na tag', exemplo: 'Ex.: 1º ano A' }),
      texto('telefone', 'Telefone do responsável', '', { nota: 'opcional', exemplo: 'Ex.: 85 90000-0000' }),
      opcao('ondeTelefone', 'Onde vai o telefone', 'verso', [['verso', 'Gravado no verso'], ['frente', 'Na frente da tag']], { dica: 'No verso, quem passa não lê o telefone da criança, e não gasta outra cor.' }),
      texto('pacote', 'Pacote', '', { mostrar: () => false }),
    ] },
    { titulo: 'O que vai no kit', antesDaFonte: true, campos: [{ k: 'itens', tipo: 'itens', normalizar: limparItens }] },
    { titulo: 'Contorno', campos: [campoContorno()] },
    { titulo: 'Base do chaveiro', mostrar: tem('chaveiro'), campos: [opcao('formato', 'Base do chaveiro', 'contorno', FORMATOS_DO_KIT, { colunas: true })] },
    { titulo: 'Enfeite', campos: [{ k: 'enfeite', tipo: 'enfeite', rotulo: 'Enfeite de todas as peças', padrao: 'nenhum' }] },
    { titulo: 'Recado no verso', campos: [texto('verso', 'Gravado atrás', '', { nota: 'opcional', max: 60, exemplo: 'Ex.: Feito com carinho', dica: 'Data, recado ou a sua marca. Com o telefone no verso, o recado fica só na tag.' })] },
    { titulo: 'Cores (AMS)', campos: [filamento('filBase', 'Base', 1), filamento('filLetras', 'Letras', 4), campoDetalhe(3)] },
    { titulo: 'Tamanhos', fechada: true, campos: [
      numero('altura', 'Letras do chaveiro', 14, 8, 30, 0.5, 'mm', { mostrar: tem('chaveiro') }),
      numero('maximo', 'Comprimento máximo do chaveiro', 90, 40, 200, 1, 'mm', { mostrar: tem('chaveiro') }),
      numero('larguraTag', 'Comprimento da tag', 82, 50, 150, 1, 'mm', { mostrar: tem('tag') }), numero('alturaTag', 'Altura da tag', 38, 22, 90, 1, 'mm', { mostrar: tem('tag') }),
      numero('alturaLapis', 'Letras do lápis', 11, 6, 25, 0.5, 'mm', { mostrar: tem('lapis') }), numero('furo', 'Furo do lápis', 7.4, 5, 14, 0.1, 'mm', { mostrar: tem('lapis') }),
      numero('tamanhoPingente', 'Pingente', 24, 12, 60, 1, 'mm', { mostrar: tem('pingente') }), numero('alturaInicial', 'Letra da inicial', 45, 20, 120, 1, 'mm', { mostrar: tem('inicial') }),
      numero('tamanhoFlor', 'Flor com inicial', 44, 25, 120, 1, 'mm', { mostrar: tem('flor') }), numero('alturaEmPe', 'Letra em pé', 100, 60, 200, 5, 'mm', { mostrar: tem('letraempe') }),
      numero('alturaMesa', 'Letras do nome de mesa', 22, 10, 40, 1, 'mm', { mostrar: tem('mesa') }), numero('larguraTopo', 'Largura do topo de bolo', 150, 80, 246, 1, 'mm', { mostrar: tem('topo') }),
      numero('base', 'Espessura da base', 3, 1.6, 6, 0.2), numero('relevo', 'Letras acima da base', 1, 0.4, 3, 0.2), campoEngrossar,
    ] },
  ],
  rotulo: (r) => r.texto,
  detalhe: (r) => resumoDosItens(r.itens),
  gerar,
};

/** O que vai gravado atrás: o telefone, ou o recado. */
const recado = (r) => (r.ondeTelefone === 'verso' && r.telefone.trim() ? r.telefone.trim() : r.verso.trim());
const produtoDe = (tipo) => outros.find((p) => p.id === tipo);

/** A receita do guardado com o nome (e a turma e o telefone) da criança. */
function comACrianca(item, r) {
  const g = item.receita, atras = recado(r), nome = r.texto.trim();
  if (item.tipo === 'chaveiro') return normalizar({ ...g, texto: nome, pingente: 'nenhum', fontesPalavras: {}, fontesNomes: {}, coresNomes: {}, visuaisNomes: {}, verso: atras || g.verso });
  const p = produtoDe(item.tipo);
  return p && normalizarReceita(p, {
    ...g, texto: nome, letra: '', ver: 'mesa', coresNomes: {}, ...(g.variacao === 'livre' ? { variacao: 'primeira' } : {}),
    ...(item.tipo === 'tag' ? { texto2: r.turma || g.texto2, verso: atras || g.verso } : {}), grupos: Object.fromEntries(p.grupos.map((x) => [x.id, { ...(g.grupos || {})[x.id], nomes: {} }])),
  });
}

/** As fontes que o kit usa além da escolhida: a do verso e as dos guardados. */
function fontesExtras(antes) {
  const r = resolver(antes), ids = recado(r) || r.verso ? [FONTE_VERSO] : [];
  if (r !== antes) ids.push(r.grupos.letras.fonte);
  for (const x of r.itens) {
    if (!x.receita) continue;
    const y = comACrianca(x, r), p = produtoDe(x.tipo);
    if (x.tipo === 'chaveiro') ids.push(...fontesDoChaveiro(y));
    else if (p) ids.push(...p.grupos.flatMap((g) => fontesDoGrupo(grupoDoNome(y.grupos[g.id]))), ...(p.fontesExtras ? p.fontesExtras(y) : []));
  }
  return ids;
}

/** Cores livres (Inicial, Flor…): cada uma vira a mais parecida do AMS, para o kit caber nos 4 lugares. */
function noAms(malha, cores) {
  const mais = (cor) => SLOTS.reduce((m, s) => { const d = distanciaDasCores(s.cor, cor); return d < m.d ? { d, n: s.n } : m; }, { d: Infinity, n: 1 }).n;
  return recolorir(malha, Object.fromEntries(cores.map((c, i) => [i + 1, mais(typeof c === 'string' ? c : c.cor)])));
}

async function gerar(r, fontes) {
  if (!r.texto.trim()) throw new ErroPlano('Digite o nome da criança.');
  if (!r.itens.length) throw new ErroPlano('O kit está vazio: ponha pelo menos um item em "O que vai no kit".');
  const g = r.grupos.letras, avisos = [], pecas = [], atras = recado(r), detalhe = nomeDoDetalhe(r.contorno);
  const comum = { texto: r.texto, base: r.base, relevo: r.relevo, filBase: r.filBase, filLetras: r.filLetras, filDetalhe: r.filDetalhe, contorno: r.contorno, enfeite: r.enfeite, filEnfeite: r.filLetras, engrossar: r.engrossar };
  const chaveiro = (mais) => gerarChaveiro({ ...CHAVEIRO_PADRAO, ...comum, fonte: g.fonte, filMiolo: r.filLetras, verso: atras, ...mais }, fontes);
  const plano = (p, mais) => p.gerar(normalizarReceita(p, { ...comum, ...mais, grupos: Object.fromEntries(p.grupos.map((x) => [x.id, { ...g, nomes: {} }])) }), fontes);
  const FAZ = {
    chaveiro: (x) => chaveiro({ altura: r.altura, maximo: r.maximo, formato: x.forma || r.formato }),
    mesa: () => chaveiro({ estilo: 'mesa', altura: r.alturaMesa, verso: r.verso.trim() }), // (o telefone não vai no enfeite de mesa)
    tag: () => plano(TAG, { texto2: r.turma, texto3: r.ondeTelefone === 'frente' ? r.telefone : '', largura: r.larguraTag, altura: r.alturaTag, filAro: detalhe ? r.filDetalhe : r.filLetras, verso: atras === r.telefone.trim() ? [atras, r.verso.trim()].filter(Boolean).join(' ') : atras }),
    lapis: () => plano(LAPIS, { altura: r.alturaLapis, furo: r.furo }),
    inicial: () => plano(INICIAL, { jeito: 'contorno', altura: r.alturaInicial, filLetra: r.filLetras }),
    flor: () => plano(FLOR, { jeito: 'camadas', tamanho: r.tamanhoFlor, filFlor: r.filLetras, filLetra: r.filBase }),
    letraempe: () => plano(LETRA_EM_PE, { ver: 'mesa', altura: r.alturaEmPe, grossuraContorno: r.base, contorno: true, filLetra: r.filBase, filContorno: r.filBase, filNome: r.filLetras }),
    topo: () => plano(TOPO, { idade: '', tamanho: 'outro', largura: r.larguraTopo }),
    pingente: (x) => {
      const p = gerarPingente({ forma: x.forma || (r.enfeite === 'nenhum' ? 'coracao' : r.enfeite), tamanho: r.tamanhoPingente, furo: 'ponta', espessura: r.base, filCorpo: r.filBase, filMiolo: r.filBase }), [o] = p.malha.objetos;
      return { ...p, malha: { ...p.malha, objetos: [{ ...o, nome: `Pingente ${nomeDoEnfeite(p.receita.forma).toLowerCase()} (${r.texto.trim()})` }] } };
    },
  };
  for (const x of r.itens) {
    const rotulo = nomeDoItem(x), p = x.receita ? produtoDe(x.tipo) : { letraempe: LETRA_EM_PE }[x.tipo];
    try {
      let feito;
      if (!x.receita) feito = await FAZ[x.tipo](x);
      else {
        const y = comACrianca(x, r);
        if (!y) throw new ErroPlano('este modelo não está mais no Balcão. Tire do kit.');
        feito = x.tipo === 'chaveiro' ? gerarChaveiro(y, fontes) : await p.gerar(y, fontes);
        if (y.cores) feito = { ...feito, malha: noAms(feito.malha, y.cores), pecas: Array.isArray(feito.pecas) ? feito.pecas.map((k) => ({ ...k, malha: noAms(k.malha, y.cores) })) : undefined };
      }
      const partes = Array.isArray(feito.pecas) ? feito.pecas.map((k) => ({ ...k, peca: k.peca ? `${rotulo}, ${k.peca.toLowerCase()}` : rotulo })) : [{ malha: feito.malha, peca: rotulo }];
      for (let k = 0; k < x.qtd; k++) pecas.push(...partes.map((k2) => ({ ...k2, ...(p && p.ajustes ? { ajustes: p.ajustes, recheio: p.recheio } : {}) })));
      avisos.push(...feito.avisos.map((a) => `${rotulo}: ${a}`));
    } catch (e) {
      if (!(e instanceof ErroChaveiro) && !(e instanceof ErroPlano)) throw e;
      throw new ErroPlano(`${rotulo}: ${e.message}`);
    }
  }
  if (r.pacote.trim()) avisos.push(`Não achei o pacote "${r.pacote.trim()}": este kit saiu com o que está marcado em "O que vai no kit". Confira o nome do pacote na lista.`);
  const { malha, placas, lugares, grandes } = montarMesa(pecas, { porCor: true });
  if (grandes.length) avisos.push('Alguma peça do kit ficou maior que a mesa da A1 (256 mm): diminua em "Tamanhos".');
  malha.nome = `Kit ${r.texto.trim()}`;
  return { malha, placas, lugares, pecas, medidas: { largura: 0, altura: 0, espessura: r.base + r.relevo }, avisos: [...new Set([...avisos, ...avisosDoDetalhe(r)])], detalhe: `kit de ${r.texto.trim()}: ${KIT.detalhe(r)}`, titulo: `${pecas.length} ${pecas.length === 1 ? 'peça' : 'peças'}` };
}
