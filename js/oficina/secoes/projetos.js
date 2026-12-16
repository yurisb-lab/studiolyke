// Seção: projetos, salvamento automático e caixa de entrada.

import { VERSAO } from '../../config.js';
import * as projetos from '../../base/projetos.js';
import { gravarPacote } from '../../base/pacote.js';
import { lerDaCaixa, tirarDaCaixa, idNoEndereco } from '../../base/caixa-entrada.js';
import { renderizarHistorico } from '../../base/ui/painel-historico.js';
import { renderizarProjetos } from '../../base/ui/dialogo-projetos.js';
import * as sel from '../nucleo/selecao.js';
import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import { $, estado, visualizador, paineis } from '../estado.js';
import { abrirArquivo, carregar, avisarFalhas } from './abrir.js';
import { confirmar, nomeSeguro, baixar } from './exportar.js';
import { depoisDeMudar } from './historico.js';
import { aplicarSelecaoDoHistorico } from './selecao.js';
import { atualizarPaineis } from './paineis.js';

// --- projetos e salvamento automático -------------------------------------------

export let timerSalvar = 0;
export let avisouFalhaSalvar = false;

export function agendarSalvamento() {
  if (!estado.projeto || !estado.malha) return;
  clearTimeout(timerSalvar);
  timerSalvar = setTimeout(() => { salvarAgora(); }, 700);
}

/** O registro do projeto como está agora (receitas, seleções, vista). */
export function montarRegistro() {
  return {
    ...estado.projeto,
    ...estado.historico.paraSalvar(),
    vista: visualizador.vista(),
    versaoApp: VERSAO,
    selecaoAtual: sel.compactar(estado.sel.mascara),
    selecoes: estado.projeto.selecoes || [],
    base: { ...estado.projeto.base },
  };
}

/** Grava o rascunho (e o projeto, se ele já tem nome). */
export async function salvarAgora() {
  clearTimeout(timerSalvar);
  if (!estado.projeto || !estado.malha) return false;
  try {
    await estado.guardandoBase;
    if (!estado.projeto.base.chaveArquivo) return false;
    const r = montarRegistro();
    await projetos.gravarRascunho(r);
    if (r.id) await projetos.salvarProjeto(r);
    estado.salvoEm = Date.now();
    renderizarHistorico($('conteudo-historico'), estado);
    return true;
  } catch (erro) {
    console.warn('Não salvou o trabalho', erro);
    if (!avisouFalhaSalvar) {
      avisouFalhaSalvar = true;
      avisar('Não deu para guardar o trabalho no navegador (pode estar sem espaço). O desfazer continua funcionando.', 'aviso', 8000);
    }
    return false;
  }
}

/** Guarda o arquivo original no navegador (para reabrir o projeto depois). */
export function guardarBase(arquivo) {
  const projeto = estado.projeto;
  estado.guardandoBase = projetos.guardarArquivo(arquivo)
    .then((chave) => {
      projeto.base.chaveArquivo = chave;
      return projetos.gravarRascunho({ ...projeto, ...estado.historico.paraSalvar() });
    })
    .then(() => projetos.limparArquivos())
    .catch((erro) => {
      console.warn('Não guardou o original', erro);
      avisar('Não deu para guardar o original no navegador (pode estar sem espaço). O desfazer funciona, mas o projeto não fica salvo.', 'aviso', 8000);
    });
  return estado.guardandoBase;
}

/** Antes de abrir outro modelo: trabalho sem nome com passos vira um projeto "não salvo". */
export async function guardarTrabalhoAnterior() {
  if (!estado.projeto || !estado.malha) return;
  try {
    await salvarAgora();
    if (!estado.projeto.id && estado.historico.numModelo > 0 && estado.projeto.base.chaveArquivo) {
      await projetos.guardarAutomatico(montarRegistro());
      avisar(`O trabalho em "${estado.projeto.nome}" ficou em Projetos salvos (não salvo).`, 'info', 6000);
    }
  } catch (erro) {
    console.warn('Não guardou o trabalho anterior', erro);
  }
}

export async function salvarProjetoAgora({ silencioso = false } = {}) {
  if (!estado.malha || !estado.projeto || estado.ocupado) return false;
  if (!estado.projeto.id && !silencioso) {
    const nome = await perguntarNome(estado.projeto.nome);
    if (!nome) return false;
    estado.projeto.nome = nome;
  }
  await estado.guardandoBase;
  if (!estado.projeto.base.chaveArquivo) {
    avisar('O original não ficou guardado no navegador; use "Baixar projeto (.lyke)".', 'erro', 8000);
    return false;
  }
  try {
    const salvo = await projetos.salvarProjeto({ ...montarRegistro(), auto: false });
    estado.projeto.id = salvo.id;
    estado.projeto.auto = false;
    await projetos.gravarRascunho(montarRegistro());
    estado.salvoEm = Date.now();
    if (!silencioso) avisar(`Projeto "${estado.projeto.nome}" salvo neste navegador. Daqui em diante ele se salva sozinho.`, 'ok', 6000);
    atualizarPaineis();
    return true;
  } catch (erro) {
    avisar(`Não consegui salvar o projeto: ${erro.message}`, 'erro', 0);
    return false;
  }
}

export function perguntarNome(atual, { titulo = 'Salvar projeto', rotulo = 'Nome do projeto', botao = 'Salvar', vazio = false } = {}) {
  const dialogo = $('dialogo-nome');
  const campo = $('nome-valor');
  campo.value = atual || '';
  $('nome-titulo').textContent = titulo;
  $('nome-rotulo').textContent = rotulo;
  $('nome-ok').textContent = botao;
  campo.required = !vazio;
  return new Promise((resolver) => {
    const responder = (v) => { dialogo.close(); resolver(v); };
    $('form-nome').onsubmit = (e) => {
      e.preventDefault();
      const v = campo.value.trim();
      if (v || vazio) responder(v);
    };
    $('nome-cancelar').onclick = () => responder(null);
    dialogo.oncancel = (e) => { e.preventDefault(); responder(null); };
    dialogo.showModal();
    campo.select();
  });
}

export function ligarProjetos() {
  $('projetos-fechar').addEventListener('click', () => $('dialogo-projetos').close());
  $('lista-projetos').addEventListener('click', async (e) => {
    const abrir = e.target.closest('[data-abrir-projeto]');
    const baixar = e.target.closest('[data-baixar-projeto]');
    const apagar = e.target.closest('[data-apagar-projeto]');
    if (abrir) {
      $('dialogo-projetos').close();
      await abrirProjetoSalvo(abrir.dataset.abrirProjeto);
    } else if (baixar) {
      await baixarProjeto(baixar.dataset.baixarProjeto);
    } else if (apagar) {
      const id = apagar.dataset.apagarProjeto;
      const r = await projetos.lerProjeto(id);
      $('dialogo-projetos').close();
      const ok = await confirmar(`Apagar o projeto "${r ? r.nome : ''}" deste navegador? Isso não dá para desfazer.`, 'Apagar projeto');
      if (ok) {
        await projetos.apagarProjeto(id);
        if (estado.projeto && estado.projeto.id === id) estado.projeto.id = null;
        avisar('Projeto apagado.', 'ok');
        atualizarPaineis();
      }
      await abrirListaProjetos();
    }
  });
}

export async function abrirListaProjetos() {
  if (estado.ocupado) return;
  await salvarAgora();
  const lista = await projetos.listarProjetos();
  renderizarProjetos($('lista-projetos'), lista, estado.projeto && estado.projeto.id);
  const d = $('dialogo-projetos');
  if (!d.open) d.showModal();
  if (modoGaveta()) paineis.fechar();
}

export async function abrirProjetoSalvo(id) {
  const r = await projetos.lerProjeto(id);
  if (!r) {
    avisar('Este projeto não existe mais.', 'erro');
    return;
  }
  await abrirRegistro(r);
}

/** Abre um registro (projeto salvo ou rascunho): original + receitas. */
export async function abrirRegistro(registro) {
  if (estado.ocupado) return;
  const blob = await projetos.lerArquivo(registro.base && registro.base.chaveArquivo);
  if (!blob) {
    avisar(`O modelo original de "${registro.nome}" não está mais no navegador.`, 'erro', 0);
    return;
  }
  if (!estado.projeto || estado.projeto.id !== registro.id) await guardarTrabalhoAnterior();
  const arquivo = blob instanceof File ? blob : new File([blob], registro.base.nome);
  const h = estado.historico;
  h.carregar(registro);
  const { receitas, passos } = h.receitasAte();
  const r = await carregar({
    arquivo,
    simplificarPara: registro.base.simplificarPara,
    textura: registro.base.textura || null,
    receitas,
    guardarVolta: true,
    novo: true,
    texto: `Abrindo "${registro.nome}"…`,
  });
  if (!r) {
    h.limpar();
    atualizarPaineis();
    return;
  }
  h.depoisDeReabrir(passos, r);
  h.selecaoInicial = registro.selecaoAtual || null;
  estado.arquivoBase = arquivo;
  estado.projeto = { ...registro, passos: undefined, posicao: undefined, selecoes: registro.selecoes || [] };
  aplicarSelecaoDoHistorico();
  estado.guardandoBase = Promise.resolve();
  estado.editando = null;
  if (registro.vista) visualizador.aplicarVista(registro.vista);
  avisarFalhas(r.falhas);
  avisar(`Projeto "${registro.nome}" aberto (${h.passos.length} passos).`, 'ok');
  document.body.classList.add('com-modelo');
  depoisDeMudar();
}

export async function baixarProjetoAtual() {
  if (!estado.malha || !estado.projeto || !estado.arquivoBase) return;
  await baixarPacote(montarRegistro(), estado.arquivoBase);
}

export async function baixarProjeto(id) {
  const r = await projetos.lerProjeto(id);
  const blob = r && await projetos.lerArquivo(r.base.chaveArquivo);
  if (!blob) {
    avisar('O modelo original deste projeto não está mais no navegador.', 'erro');
    return;
  }
  await baixarPacote(r, blob);
}

export async function baixarPacote(registro, modelo) {
  try {
    const anexos = {};
    for (const chave of projetos.chavesDosAnexos(registro)) {
      const blob = await projetos.lerArquivo(chave);
      if (blob) anexos[chave] = blob;
    }
    const pacote = await gravarPacote(registro, modelo, anexos);
    const nome = nomeSeguro(`${projetos.nomeDoArquivo(registro.nome)}.lyke`);
    baixar(pacote, nome);
    estado.ultimoPacote = { nome, bytes: pacote.size };
    avisar(`Pronto: ${nome}. Abra este arquivo no outro aparelho com "Abrir modelo".`, 'ok', 8000);
  } catch (erro) {
    avisar(`Não consegui montar o .lyke: ${erro.message}`, 'erro', 0);
  }
}

/** Ao abrir o app: se ficou trabalho de antes, oferece continuar. */
/**
 * O que abrir ao entrar na Oficina:
 * - ?abrir=<id>: um modelo que outro app deixou na caixa de entrada;
 * - ?continuar: o rascunho (veio do "Continuar de onde parou" da tela inicial);
 * - nada: pergunta se quer continuar o rascunho.
 */
export async function abrirDoEndereco() {
  const busca = new URLSearchParams(location.search);
  const id = idNoEndereco(location.search);
  if (busca.has('abrir') || busca.has('continuar')) {
    // limpa o endereço: recarregar a página não abre de novo
    history.replaceState(null, '', location.pathname + location.hash);
  }
  if (id) {
    const item = await lerDaCaixa(id).catch(() => null);
    if (!item || !item.dados) {
      avisar('O modelo que veio do outro app não está mais na caixa de entrada.', 'aviso');
      return;
    }
    const arquivo = new File([item.dados], item.nome, { type: item.tipo || '' });
    await abrirArquivo(arquivo);
    if (estado.malha) await tirarDaCaixa(id).catch(() => {});
    return;
  }
  await oferecerContinuar({ semPerguntar: busca.has('continuar') });
}

export async function oferecerContinuar({ semPerguntar = false } = {}) {
  let r;
  try {
    r = await projetos.lerRascunho();
  } catch {
    return;
  }
  if (!r || !r.base || !r.base.chaveArquivo) return;
  if (!((r.passos && r.passos.length) || (r.selecoes && r.selecoes.length) || r.id)) return;
  const blob = await projetos.lerArquivo(r.base.chaveArquivo);
  if (!blob || estado.malha) return;
  if (semPerguntar) {
    await abrirRegistro(r);
    return;
  }
  const quando = new Date(r.alterado).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const n = (r.passos || []).length;
  const ok = await confirmar(
    `"${r.nome}" (${r.base.nome}), com ${n} passo${n === 1 ? '' : 's'}, mexido em ${quando}.`,
    'Continuar',
    { titulo: 'Continuar de onde parou?', nao: 'Agora não' },
  );
  if (ok) await abrirRegistro(r);
}
