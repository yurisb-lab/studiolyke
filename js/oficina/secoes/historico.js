// Seção: histórico (desfazer, refazer, ir para um passo, editar e apagar passos).

import { operacao, carregarOperacoes } from '../operacoes.js';
import * as projetos from '../../base/projetos.js';
import { renderizarHistorico, lerEditor } from '../../base/ui/painel-historico.js';
import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import { $, estado, paineis } from '../estado.js';
import { carregar, avisarFalhas, refazerTelaSePreciso } from './abrir.js';
import { moverNaTela, transformarNaTela, recolorir, confirmar } from './exportar.js';
import { aplicarSelecaoDoHistorico } from './selecao.js';
import { invalidarConserto, sairDaPrevia } from './consertar.js';
import { corteDepoisDeMudarModelo } from './corte.js';
import { atualizarTelaPintada } from './tela-pintada.js';
import { agendarSalvamento } from './projetos.js';
import { atualizarPaineis, atualizarMedidor } from './paineis.js';

// --- histórico ----------------------------------------------------------------

/** Aplica uma operação nova (entra no histórico) e atualiza a tela. */
export function aplicarOperacao(tipo, params) {
  if (estado.conserto.previa) sairDaPrevia();
  const antes = fotoDaTela();
  const { passo, resultado } = estado.historico.aplicarNovo(estado.malha, tipo, params);
  if (!passo) return resultado; // nada mudou: não vira passo
  passo.telaAntes = antes;
  const op = operacao(tipo);
  if (op.naTela && estado.tela) op.naTela(estado.tela, params);
  estado.editando = null;
  if (resultado && resultado.movimentos) moverNaTela(resultado.movimentos);
  if (resultado && resultado.transformacoes) transformarNaTela(resultado.transformacoes);
  if (resultado && resultado.tela === 'pintura') atualizarTelaPintada(resultado.remendo);
  if (!OPS_SEM_FORMA.has(tipo)) invalidarConserto();
  recolorir();
  depoisDeMudar();
  return resultado;
}

/** Operações que não mudam a forma da peça (a conferência da malha continua valendo). */
export const OPS_SEM_FORMA = new Set(['filamento', 'pintura-trocar', 'renomear', 'pintar', 'pincel-cor', 'balde-cor']);

/** Cores (estados) das faixas da tela: guardadas para o desfazer não refazer a tela. */
export function fotoDaTela() {
  const t = estado.tela;
  if (!t || !t.faixas) return null;
  return {
    versao: estado.versaoTela,
    faixas: t.faixas.map((f) => f.estado),
    detalhe: t.detalhe ? t.detalhe.faixas.map((f) => f.estado) : null,
  };
}

export function restaurarTela(foto) {
  const t = estado.tela;
  if (!foto || !t || foto.versao !== estado.versaoTela || !t.faixas || t.faixas.length !== foto.faixas.length) return false;
  t.faixas.forEach((f, i) => { f.estado = foto.faixas[i]; });
  if (t.detalhe && foto.detalhe && t.detalhe.faixas.length === foto.detalhe.length) {
    t.detalhe.faixas.forEach((f, i) => { f.estado = foto.detalhe[i]; });
  }
  return true;
}

export function desfazer() {
  if (estado.historico.podeDesfazer) return irPara(estado.historico.posicao - 1);
  return null;
}

export function refazer() {
  if (estado.historico.podeRefazer) return irPara(estado.historico.posicao + 1);
  return null;
}

/** Leva o modelo (e a seleção) até a posição "alvo" do histórico. */
export async function irPara(alvo) {
  const h = estado.historico;
  if (!estado.malha || estado.ocupado || alvo === h.posicao) return;
  if (estado.conserto.previa) sairDaPrevia();
  const plano = h.plano(alvo);
  if (plano.reabrir) {
    if (!(await reabrirAte(plano.alvo))) return;
  } else {
    // o código das operações destes passos (desfazer um recorte, por exemplo) vem na primeira vez
    try {
      await carregarOperacoes(plano.passos.map((x) => x.passo.tipo));
    } catch (erro) {
      avisar(`Não consegui carregar a ferramenta deste passo (${erro.message}). Confira a internet e tente de novo.`, 'erro');
      return;
    }
    if (estado.ocupado || h.plano(alvo).reabrir) return;
    let refazerATela = false;
    const remendos = []; // triângulos que o pincel mudou
    for (const { passo, acao } of plano.passos) {
      const op = operacao(passo.tipo);
      try {
        if (acao === 'desfazer') {
          const r = op.desfazer(estado.malha, passo.params, passo.volta);
          if (r && r.movimentos) moverNaTela(r.movimentos);
          if (r && r.transformacoes) transformarNaTela(r.transformacoes);
          if (r && r.tela === 'pintura') remendos.push(r.remendo);
          if (op.naTela && estado.tela && !restaurarTela(passo.telaAntes)) refazerATela = true;
          passo.volta = null; // no "refazer" a receita é aplicada de novo
          passo.voltaBytes = 0;
        } else {
          const antes = fotoDaTela();
          const r = op.aplicar(estado.malha, passo.params, { guardarVolta: true });
          passo.volta = r.volta || null;
          passo.voltaBytes = r.volta ? r.voltaBytes || 0 : 0;
          passo.telaAntes = antes;
          passo.erro = null;
          if (r.info && r.info.painel !== undefined) passo.painel = r.info.painel || null;
          if (op.naTela && estado.tela) op.naTela(estado.tela, passo.params);
          if (r.movimentos) moverNaTela(r.movimentos);
          if (r.transformacoes) transformarNaTela(r.transformacoes);
          if (r.tela === 'pintura') remendos.push(r.remendo);
        }
      } catch (erro) {
        passo.erro = erro.message;
        avisar(`O passo "${passo.rotulo}" não deu certo: ${erro.message}`, 'aviso', 8000);
      }
    }
    if (refazerATela) await refazerTelaSePreciso(true);
    else if (remendos.length) atualizarTelaPintada(...remendos);
  }
  h.irPara(plano.alvo);
  if (plano.reabrir) corteDepoisDeMudarModelo(false);
  invalidarConserto();
  recolorir();
  aplicarSelecaoDoHistorico();
  depoisDeMudar();
}

/** Reabre o original (ou o ponto de restauração) e refaz as receitas até "alvo". */
export async function reabrirAte(alvo) {
  estado.sel.ctx = null; // os triângulos podem ser outros (recorte)
  if (!estado.arquivoBase) {
    avisar('O arquivo original não está mais disponível. Abra o modelo de novo.', 'erro', 0);
    return false;
  }
  const h = estado.historico;
  const { ponto, receitas, passos } = h.receitasAte(alvo);
  const r = await carregar({
    arquivo: estado.arquivoBase,
    simplificarPara: estado.projeto && estado.projeto.base.simplificarPara,
    textura: estado.projeto && estado.projeto.base.textura,
    receitas,
    ponto,
    guardarVolta: true,
    novo: false,
    texto: 'Refazendo os passos…',
  });
  if (!r) return false;
  h.depoisDeReabrir(passos, r);
  avisarFalhas(r.falhas);
  return true;
}

export function ligarHistorico() {
  const el = $('conteudo-historico');
  el.addEventListener('click', async (e) => {
    const editar = e.target.closest('[data-editar-passo]');
    if (editar) {
      const i = Number(editar.dataset.editarPasso);
      estado.editando = estado.editando === i ? null : i;
      renderizarHistorico(el, estado);
      return;
    }
    if (e.target.closest('[data-cancelar-edicao]')) {
      estado.editando = null;
      renderizarHistorico(el, estado);
      return;
    }
    if (e.target.closest('[data-aplicar-edicao]')) {
      await aplicarEdicao(e.target.closest('.editor-passo'));
      return;
    }
    const apagar = e.target.closest('[data-apagar-passo]');
    if (apagar) {
      await apagarPasso(Number(apagar.dataset.apagarPasso));
      return;
    }
    const ir = e.target.closest('[data-ir]');
    if (ir) {
      await irPara(Number(ir.dataset.ir));
      if (modoGaveta() && window.matchMedia('(max-width: 699px)').matches) paineis.fechar();
    }
  });
}

export async function aplicarEdicao(form) {
  const passo = estado.historico.passos[estado.editando];
  if (!passo || estado.ocupado) return;
  await editarPasso(estado.editando, lerEditor(form, passo));
}

/**
 * Troca os parâmetros do passo i e refaz o modelo pelas receitas (o editor do
 * histórico e o painel de conectores usam). Devolve se deu certo.
 */
export async function editarPasso(i, params, { avisarOk = true } = {}) {
  const h = estado.historico;
  const passo = h.passos[i];
  if (!passo || estado.ocupado) return false;
  const pontos = h.editar(i, params);
  projetos.apagarPontos(pontos).catch(() => {});
  estado.editando = null;
  let ok = true;
  if (i < h.posicao) {
    // o modelo é refeito pelas receitas, já com o passo editado
    ok = await reabrirAte(h.posicao);
    if (ok && avisarOk) avisar(`Passo ${i + 1} editado: ${passo.rotulo}.`, 'ok');
  }
  depoisDeMudar();
  return ok;
}

/** Edita vários passos de uma vez ([{ i, params }]) e refaz o modelo uma vez só. */
export async function editarPassos(lista) {
  const h = estado.historico;
  if (!lista.length || estado.ocupado || lista.some(({ i }) => !h.passos[i])) return false;
  let refazer = false;
  for (const { i, params } of lista) {
    projetos.apagarPontos(h.editar(i, params)).catch(() => {});
    if (i < h.posicao) refazer = true;
  }
  estado.editando = null;
  const ok = refazer ? await reabrirAte(h.posicao) : true;
  depoisDeMudar();
  return ok;
}

export async function apagarPasso(i) {
  const h = estado.historico;
  const passo = h.passos[i];
  if (!passo || estado.ocupado) return;
  const noModelo = passo.tipo !== 'selecao' && i < h.posicao;
  if (noModelo) {
    const ok = await confirmar(`Apagar o passo ${i + 1} ("${passo.rotulo}")? O app refaz os passos seguintes sem ele.`, 'Apagar passo');
    if (!ok) return;
  }
  const r = h.apagar(i);
  projetos.apagarPontos(r.pontos).catch(() => {});
  if (estado.editando != null) estado.editando = null;
  if (noModelo) await reabrirAte(h.posicao);
  depoisDeMudar();
}

/** Depois de qualquer mudança: painéis, botões e salvamento automático. */
export function depoisDeMudar() {
  atualizarPaineis();
  atualizarMedidor();
  agendarSalvamento();
}
