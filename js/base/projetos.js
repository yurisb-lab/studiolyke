// Projetos: o arquivo original + as receitas do histórico + seleções salvas + vista.
// Tudo passa pela camada única de armazenamento (js/base/armazenamento.js): hoje no
// navegador (IndexedDB); depois o Google Drive entra lá sem mudar nada aqui.
//
// Registro de um projeto (coleção "projetos"):
//   { id, nome, criado, alterado, versaoApp,
//     base: { nome, tamanho, chaveArquivo, simplificarPara, textura },   (arquivo original; textura = { limite, lado } dos modelos com textura)
//     passos: [{ id, tipo, params, rotulo, quando, painel? }], posicao,   (receitas, ver historico.js)
//     selecoes: [{ nome, selecao }], selecaoAtual,               (seleções compactas)
//     vista: { posicao: [x,y,z], alvo: [x,y,z] } }
// O original fica na coleção "arquivos" (Blob), pela chave; vários registros podem
// apontar para o mesmo arquivo (o rascunho e o projeto salvo, por exemplo).
//
// Rascunho: o trabalho atual é gravado sozinho a cada mudança, num registro especial de
// cada aba (js/base/rascunhos.js). Se a página fechar ou o aparelho travar, o app oferece
// continuar dali. Se o trabalho já é um projeto salvo, ele também é atualizado sozinho.

import * as armazenamento from './armazenamento.js';
import { novoId } from './historico.js';
import { idDaAba, abasVivas, semNinguemUsando } from './abas.js';
import { gravarRascunho, descartarRascunho, rascunhosSemAba, temTrabalho, MAX_RASCUNHOS } from './rascunhos.js';

export { gravarRascunho, descartarRascunho };
export { rascunhoParaContinuar, abertoEmOutraAba } from './rascunhos.js';
export { usandoArquivos } from './abas.js';

export function novoRegistro({ nome, base, versaoApp = '' }) {
  const agora = Date.now();
  return {
    id: null,
    nome: nome || 'Projeto',
    criado: agora,
    alterado: agora,
    versaoApp,
    base: { nome: base.nome, tamanho: base.tamanho || 0, chaveArquivo: base.chaveArquivo || null, simplificarPara: base.simplificarPara || null, textura: base.textura || null },
    passos: [],
    posicao: 0,
    selecoes: [],
    selecaoAtual: null,
    vista: null,
  };
}

/** Nome do projeto a partir do arquivo ("boneco.3mf" -> "boneco"). */
export function nomeDoArquivo(nome) {
  return String(nome || 'Projeto').replace(/\.[a-z0-9]+$/i, '').replace(/_fatiador$/i, '') || 'Projeto';
}

/** Guarda o arquivo original e devolve a chave. */
export async function guardarArquivo(blob) {
  const chave = `arq-${novoId()}`;
  await armazenamento.gravar('arquivos', chave, blob);
  return chave;
}

/** Guarda um arquivo com uma chave já conhecida (os modelos adicionados que vêm de um .lyke). */
export async function guardarArquivoComChave(chave, blob) {
  await armazenamento.gravar('arquivos', chave, blob);
  return chave;
}

/** Chaves dos arquivos que os passos usam (Adicionar, trocar a cabeça…): toda receita com "chave". */
export function chavesDosAnexos(registro) {
  return (registro && registro.passos ? registro.passos : [])
    .filter((p) => p.params && p.params.chave)
    .map((p) => p.params.chave);
}

export async function lerArquivo(chave) {
  if (!chave) return null;
  return armazenamento.ler('arquivos', chave, null);
}

/** Grava como projeto com nome (cria o id na primeira vez). Devolve o registro gravado. */
export async function salvarProjeto(registro) {
  const r = { ...registro, id: registro.id || `proj-${novoId()}`, alterado: Date.now() };
  await armazenamento.gravar('projetos', r.id, r);
  return r;
}

export async function lerProjeto(id) {
  return armazenamento.ler('projetos', id, null);
}

/** Projetos salvos, do mais recente para o mais antigo (sem o rascunho). */
export async function listarProjetos() {
  const chaves = (await armazenamento.listar('projetos')).filter((k) => typeof k === 'string' && !k.startsWith('__'));
  const lista = [];
  for (const k of chaves) {
    const r = await armazenamento.ler('projetos', k, null);
    if (!r) continue;
    lista.push({
      id: r.id,
      nome: r.nome,
      alterado: r.alterado,
      modelo: r.base ? r.base.nome : '',
      numPassos: (r.passos || []).length,
      numSelecoes: (r.selecoes || []).length,
      auto: !!r.auto,
    });
  }
  return lista.sort((a, b) => b.alterado - a.alterado);
}

/**
 * Trabalho sem nome que ia se perder ao abrir outro modelo: fica guardado como
 * projeto "não salvo" (auto). Só os MAX_AUTO mais recentes ficam.
 */
export const MAX_AUTO = 3;
export async function guardarAutomatico(registro) {
  const r = await salvarProjeto({ ...registro, auto: true });
  const autos = (await listarProjetos()).filter((p) => p.auto);
  for (const velho of autos.slice(MAX_AUTO)) await armazenamento.apagar('projetos', velho.id);
  await limparArquivos();
  return r;
}

/**
 * Arruma os rascunhos das abas que já fecharam: ficam os MAX_RASCUNHOS mais novos. Dos
 * outros, trabalho sem nome vira um projeto "não salvo" (o que já tem nome está salvo).
 */
export async function arrumarRascunhos() {
  // sem saber quem está aberta, melhor não mexer
  if (!(await abasVivas())) return;
  const lista = await rascunhosSemAba();
  const bons = lista.filter((x) => temTrabalho(x.registro));
  for (const x of lista) {
    const lugar = bons.indexOf(x);
    if (lugar >= 0 && lugar < MAX_RASCUNHOS) continue;
    if (lugar >= 0 && !x.registro.id) await guardarAutomatico(x.registro);
    await descartarRascunho(x.chave);
  }
}

export async function apagarProjeto(id) {
  await armazenamento.apagar('projetos', id);
  await limparArquivos();
}

/**
 * Apaga os arquivos originais que nenhum projeto nem rascunho (de qualquer aba) usa mais.
 * Se alguma aba está guardando um arquivo agora, fica para a próxima.
 */
export async function limparArquivos(manter = []) {
  return semNinguemUsando(async () => {
    const usados = new Set(manter.filter(Boolean));
    for (const k of await armazenamento.listar('projetos')) {
      const r = await armazenamento.ler('projetos', k, null);
      if (r && r.base && r.base.chaveArquivo) usados.add(r.base.chaveArquivo);
      for (const c of chavesDosAnexos(r)) usados.add(c);
    }
    let apagados = 0;
    for (const k of await armazenamento.listar('arquivos')) {
      // os itens da caixa de entrada (caixa:…) esperam outro app abrir: não são sobra
      if (!usados.has(k) && !(typeof k === 'string' && k.startsWith('caixa:'))) {
        await armazenamento.apagar('arquivos', k);
        apagados++;
      }
    }
    return apagados;
  });
}

/**
 * Ponto de restauração: o modelo pronto, gravado no IndexedDB (não fica na memória).
 * A chave diz de qual aba ele é: "ponto:<aba>:<id>".
 */
export async function gravarPonto(malha) {
  const chave = `ponto:${idDaAba()}:${novoId()}`;
  await armazenamento.gravar('pontos-restauracao', chave, malha);
  return chave;
}

export async function apagarPontos(chaves) {
  for (const c of chaves || []) await armazenamento.apagar('pontos-restauracao', c);
}

/** Chaves dos pontos que ainda estão guardados (sem ler os modelos). */
export async function pontosGuardados() {
  return new Set(await armazenamento.listar('pontos-restauracao'));
}

const UM_DIA = 24 * 3600 * 1000;

/**
 * Apaga os pontos de restauração de abas que já fecharam (eles só valem enquanto a aba
 * está aberta). Os de outra aba aberta ficam. Quando não dá para saber de quem é o ponto
 * (versão antiga do app, navegador sem travas), só saem os de mais de um dia.
 */
export async function apagarPontosSemAba(agora = Date.now()) {
  const vivas = await abasVivas();
  let apagados = 0;
  for (const c of await armazenamento.listar('pontos-restauracao')) {
    const m = /^ponto:([^:]+):(.+)$/.exec(c);
    if (m && m[1] === idDaAba()) continue;
    if (m && vivas) {
      if (vivas.has(m[1])) continue;
    } else {
      // o id começa com a hora em que o ponto foi gravado (novoId)
      const quando = parseInt(String(m ? m[2] : c.replace(/^ponto-/, '')).split('-')[0], 36);
      if (agora - quando < UM_DIA) continue;
    }
    await armazenamento.apagar('pontos-restauracao', c);
    apagados++;
  }
  return apagados;
}
