// Nuvem (4.10): deixa os modelos e as fontes iguais em todos os aparelhos.
//
//   casa/principal/itens/<id>                 a ficha com a foto: { tipo, ficha, geracao, pedacos, bytes, gzip, apagado, alterado }
//   casa/principal/pedacos/<id>_<geração>_<n> o pacote (pacote.js) em pedaços de até 1 MB, o limite do banco
//
// Primeiro recebe o que mudou lá (só a ficha: o modelo baixa quando abre), depois manda o que
// mudou aqui. Os pedaços sobem antes da ficha: subida que cai no meio não aparece para ninguém,
// e na próxima vez continua com o mesmo nome. Mudou nos dois lados: vale o último a mandar.
// Mudou só o nome ou o grupo do projeto: sobe só a ficha, por cima da que está lá.
// O que o Yuri digita (nomes de clientes, cores usadas) não sobe.
// (Sem tela e sem login: quem chama passa o banco.)
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import * as armazenamento from '../base/armazenamento.js';
import { novoId } from '../base/historico.js';
import { ErroDaNuvem } from '../base/nuvem/firestore.js';
import { listarArquivos, lerArquivo, mudarPelaNuvem, receberDados, listarApagados, esquecerApagado } from './guardar.js';
import { listarFontes, mudarFontePelaNuvem } from './fontes-proprias.js';
import { fazerPacote, abrirPacote } from './pacote.js';
import { arrumar, arrumacaoBoa } from './projetos.js';
import { fichaBoa, FOTO_BOA, ID_BOM, ID_DE_FONTE } from './copia.js';

const CASA = 'casa/principal';
const ATE_ONDE = 'nuvem-ate-onde'; // a hora (do servidor) da última mudança recebida
export const TAMANHO_DO_PEDACO = 1000000;
export const ESPERA_DO_DESFAZER = 15000; // o apagado só vai para a nuvem depois que o "Desfazer" some
const FOLGA_MS = 120000; // recebe de novo os últimos 2 min: duas gravações quase juntas podem chegar fora de ordem
const JUNTOS = 3;
const item = (id) => `${CASA}/itens/${id}`;
const pedaco = (id, geracao, n) => `${CASA}/pedacos/${id}_${geracao}_${n}`;
const caminhos = (id, { geracao, pedacos }) => Array.from({ length: pedacos }, (_, n) => pedaco(id, geracao, n));
const precisa = (f) => !f.semDados && (!!f.mandar || !f.nuvem);
const soFicha = (f) => !!f.mandarFicha && !!f.nuvem && !precisa(f);
const DA_FICHA = ['nome', 'texto', 'quando', 'tamanho', 'bytes', 'miniatura', 'projeto', 'desenho', 'grupo'];
const DO_PROJETO = ['nome', 'projeto', 'desenho', 'grupo'];
const tirar = (f, quais) => Object.fromEntries(quais.filter((k) => f[k] !== undefined).map((k) => [k, f[k]]));
const mudouAlgo = (f, r) => Object.keys(r).some((k) => JSON.stringify(f[k]) !== JSON.stringify(r[k]));

/** Faz n contas, algumas ao mesmo tempo. */
async function emParalelo(n, fazer) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(JUNTOS, n) }, async () => { while (i < n) await fazer(i++); }));
}

// --- receber --------------------------------------------------------------------------

function lerItem(d) {
  if (!ID_BOM.test(d.id) || (d.tipo !== 'arquivo' && d.tipo !== 'fonte') || (d.tipo === 'fonte') !== ID_DE_FONTE.test(d.id)) return null;
  if (d.apagado) return { id: d.id, tipo: d.tipo, apagado: true };
  let f;
  try { f = JSON.parse(d.ficha); } catch { return null; }
  if (f && typeof f.nome === 'string') f = arrumar({ ...f, id: d.id }); // (gravada antes dos projetos)
  if (!f || typeof f.nome !== 'string' || !f.nome || !/^[\w-]{1,60}$/.test(d.geracao) || !(d.pedacos > 0) || !(d.bytes > 0)) return null;
  return {
    id: d.id, tipo: d.tipo, nuvem: { geracao: d.geracao, pedacos: d.pedacos, bytes: d.bytes, gzip: d.gzip === true },
    ficha: {
      nome: f.nome.slice(0, 60), texto: String(f.texto ?? ''), quando: Number(f.quando) || Date.now(), bytes: Number(f.bytes) || 0,
      tamanho: Array.isArray(f.tamanho) ? f.tamanho.map(Number) : null, miniatura: FOTO_BOA.test(f.miniatura || '') ? f.miniatura : null, ...arrumacaoBoa(f),
    },
  };
}

/** Traz e confere o pacote. */
async function descer(banco, id, { geracao, pedacos, bytes, gzip }, aoProgresso = () => {}) {
  const partes = new Array(pedacos);
  let feitos = 0;
  await emParalelo(pedacos, async (n) => {
    const d = await banco.ler(pedaco(id, geracao, n));
    if (!d || !(d.b instanceof Uint8Array)) throw new Error('Este modelo mudou na nuvem agora há pouco. Volte para a lista e abra de novo.');
    partes[n] = new Blob([d.b]);
    aoProgresso(++feitos / pedacos);
  });
  const blob = new Blob(partes);
  if (blob.size !== bytes) throw new Error('O arquivo chegou incompleto da nuvem. Tente de novo.');
  return abrirPacote(blob, gzip);
}

async function receberFonte(banco, r) {
  const daqui = (await listarFontes()).find((f) => f.id === r.id);
  if (r.apagado) return mudarFontePelaNuvem(r.id, (f) => (f && f.nuvem && !f.mandar ? null : undefined));
  if (daqui) { // a fonte nunca muda: é a mesma, só anota que está lá
    await mudarFontePelaNuvem(r.id, (f) => (f && (!f.nuvem || f.mandar) ? { ...f, nuvem: r.nuvem, mandar: null } : undefined));
    return false;
  }
  const { arquivo } = await descer(banco, r.id, r.nuvem);
  return mudarFontePelaNuvem(r.id, (f) => (f ? undefined : { id: r.id, nome: r.ficha.nome, quando: r.ficha.quando, bytes: arquivo.size, arquivo, nuvem: r.nuvem }));
}

function receberArquivo(r) {
  return mudarPelaNuvem(r.id, (f) => {
    if (r.apagado) return f && f.nuvem && !f.mandar ? null : undefined;
    if (!f) return { ...r.ficha, id: r.id, nuvem: r.nuvem, semDados: true };
    if (f.mandar === r.nuvem.geracao) return { ...f, nuvem: r.nuvem, mandar: null }; // subiu, e a resposta se perdeu
    if (f.nuvem && f.nuvem.geracao === r.nuvem.geracao) return !f.mandar && !f.mandarFicha && mudouAlgo(f, r.ficha) ? { ...f, ...r.ficha } : undefined; // só o nome ou o grupo
    if (f.nuvem && f.mandar) return { ...f, nuvem: r.nuvem }; // mudou nos dois: o daqui sobe por cima deste
    if (!f.nuvem) return { ...f, nuvem: r.nuvem, mandar: null }; // o mesmo, que já tinha vindo pela cópia (ZIP)
    return { ...f, ...r.ficha, ...(f.mandarFicha ? tirar(f, DO_PROJETO) : {}), nuvem: r.nuvem, mandar: null, semDados: true };
  });
}

async function receber(banco) {
  const ate = await armazenamento.ler('perfis', ATE_ONDE, ''), apagadosAqui = new Set((await listarApagados()).map((x) => x.id));
  const desde = ate ? new Date(Date.parse(ate) - FOLGA_MS).toISOString() : '';
  const docs = await banco.mudados(CASA, 'itens', 'alterado', desde);
  let mudou = 0, ultimo = ate;
  for (const d of docs) {
    const r = lerItem(d);
    try {
      if (r && !(apagadosAqui.has(r.id) && !r.apagado) && await (r.tipo === 'fonte' ? receberFonte(banco, r) : receberArquivo(r))) mudou++;
    } catch (e) {
      if (e instanceof ErroDaNuvem) throw e;
      console.warn('Nuvem: não recebi', d.id, e); // um item estragado não segura os outros
    }
    ultimo = d.alterado;
  }
  if (ultimo !== ate) await armazenamento.gravar('perfis', ATE_ONDE, ultimo);
  return mudou;
}

// --- mandar ---------------------------------------------------------------------------

async function subir(banco, { id, tipo, ficha, saber, arquivo, geracao, antes, comprimido }, aoProgresso) {
  const { blob, gzip } = await fazerPacote(saber, arquivo, comprimido);
  const nuvem = { geracao, pedacos: Math.ceil(blob.size / TAMANHO_DO_PEDACO), bytes: blob.size, gzip };
  let feitos = 0;
  await emParalelo(nuvem.pedacos, async (n) => {
    const b = new Uint8Array(await blob.slice(n * TAMANHO_DO_PEDACO, (n + 1) * TAMANHO_DO_PEDACO).arrayBuffer());
    await banco.gravar(pedaco(id, geracao, n), { b });
    aoProgresso(++feitos / nuvem.pedacos);
  });
  await banco.gravar(item(id), { tipo, ficha: JSON.stringify(ficha), ...nuvem, apagado: false }, 'alterado');
  if (antes && antes.geracao !== geracao) await banco.apagar(caminhos(id, antes)).catch(() => {}); // a versão velha: se falhar, só ocupa lugar
  return nuvem;
}

async function mandarApagado(banco, id) {
  const la = await banco.ler(item(id));
  if (la && !la.apagado) {
    await banco.gravar(item(id), { tipo: la.tipo, apagado: true }, 'alterado');
    await banco.apagar(caminhos(id, la)).catch(() => {});
  }
  await esquecerApagado(id);
}

// (mudou de novo enquanto subia: continua marcado)
const fichaSubiu = (agora, f) => (f.mandarFicha && agora.mandarFicha === f.mandarFicha ? { mandarFicha: null } : {});

async function mandar(banco, aoProgresso) {
  for (const { id, quando } of await listarApagados()) if (Date.now() - quando >= ESPERA_DO_DESFAZER) await mandarApagado(banco, id);
  const fontes = (await listarFontes()).filter(precisa), arquivos = (await listarArquivos()).filter(precisa), total = fontes.length + arquivos.length;
  let n = 0;
  const contar = (nome) => (f) => aoProgresso({ nome, n, total, fracao: f });
  for (const { arquivo, ...f } of fontes) {
    n++;
    const geracao = f.mandar || novoId(), ficha = { nome: f.nome, quando: f.quando, bytes: f.bytes };
    if (!f.mandar) await mudarFontePelaNuvem(f.id, (x) => (x ? { ...x, mandar: geracao } : undefined));
    const nuvem = await subir(banco, { id: f.id, tipo: 'fonte', ficha, saber: ficha, arquivo, geracao, antes: f.nuvem }, contar(f.nome));
    await mudarFontePelaNuvem(f.id, (x) => (x ? { ...x, nuvem, mandar: x.mandar === geracao ? null : x.mandar } : undefined));
  }
  for (const f of arquivos) {
    n++;
    const dados = await lerArquivo(f.id);
    if (!dados) continue;
    const { arquivo, receita, ...saber } = dados, geracao = f.mandar || novoId();
    if (!f.mandar) await mudarPelaNuvem(f.id, (x) => (x ? { ...x, mandar: geracao } : undefined));
    const ficha = tirar(f, DA_FICHA);
    const nuvem = await subir(banco, { id: f.id, tipo: 'arquivo', ficha, saber, arquivo, geracao, antes: f.nuvem, comprimido: /\.3mf$/i.test(dados.nomeDoArquivo) }, contar(f.nome));
    await mudarPelaNuvem(f.id, (x) => (x ? { ...x, nuvem, mandar: x.mandar === geracao ? null : x.mandar, ...fichaSubiu(x, f) } : undefined));
  }
  for (const f of (await listarArquivos()).filter(soFicha)) {
    await banco.gravar(item(f.id), { ficha: JSON.stringify(tirar(f, DA_FICHA)) }, 'alterado', true);
    await mudarPelaNuvem(f.id, (x) => (x ? { ...x, ...fichaSubiu(x, f) } : undefined));
  }
  return total;
}

// --- para a tela ----------------------------------------------------------------------

/** Recebe e manda. Devolve { recebidos, mandados }. aoReceber: a lista daqui já pode ser mostrada. */
export async function sincronizar(banco, { aoProgresso = () => {}, aoReceber = () => {} } = {}) {
  const recebidos = await receber(banco);
  await aoReceber(recebidos);
  return { recebidos, mandados: await mandar(banco, aoProgresso) };
}

/** Quantos ainda esperam para subir. */
export async function esperando() {
  return [...await listarFontes(), ...await listarArquivos()].filter((f) => precisa(f) || soFicha(f)).length + (await listarApagados()).length;
}

/** Baixa o que pesa de um modelo que só tem a ficha aqui. */
export async function baixarModelo(banco, id, aoProgresso) {
  const f = (await listarArquivos()).find((x) => x.id === id);
  if (!f || !f.semDados) return;
  const { saber, arquivo } = await descer(banco, id, f.nuvem, aoProgresso), dados = { ...saber, arquivo };
  if (!fichaBoa({ ficha: f, dados })) throw new Error('Este modelo chegou estragado da nuvem. Envie o arquivo de novo.');
  if (!await receberDados(id, f.nuvem.geracao, dados)) throw new Error('Este modelo mudou na nuvem agora há pouco. Volte para a lista e abra de novo.');
}
