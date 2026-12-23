// Seção: painéis da direita, medidor de memória e aviso do aparelho.

import { renderizarPainelPurga } from './purga.js';
import { usoAtual, formatarMB } from '../../base/memoria.js';
import { bytesDaMalha } from '../../base/malha.js';
import * as armazenamento from '../../base/armazenamento.js';
import { renderizarHistorico } from '../../base/ui/painel-historico.js';
import { avisar } from '../../base/ui/paineis.js';
import { renderizarModelo, renderizarAparelho, renderizarMemoria, renderizarCarimbo } from '../../base/ui/propriedades.js';
import { $, estado, visualizador } from '../estado.js';
import { atualizarBotoes } from './exportar.js';
import { renderizarPainelSelecao } from './selecao.js';
import { renderizarPainelTinta } from './tinta.js';
import { renderizarPainelConsertar } from './conserto-forte.js';
import { renderizarPainelPecas } from './girar-tamanho.js';
import { renderizarPainelCorte } from './corte.js';
import { renderizarPainelEncaixes } from './encaixes.js';

// --- painéis e medidor --------------------------------------------------------

export function atualizarPaineis() {
  renderizarHistorico($('conteudo-historico'), estado);
  renderizarPainelSelecao();
  renderizarPainelTinta();
  renderizarPainelPurga();
  renderizarPainelCorte();
  renderizarPainelEncaixes();
  renderizarPainelPecas();
  renderizarPainelConsertar();
  renderizarModelo($('conteudo-modelo'), estado);
  renderizarCarimbo($('carimbo'), estado);
  renderizarAparelho($('conteudo-aparelho'), estado);
  const chip = $('chip-modo-leve');
  chip.textContent = estado.perfil.modoLeve ? 'Modo leve' : 'Completo';
  chip.setAttribute('aria-pressed', String(estado.perfil.modoLeve));
  chip.title = estado.perfil.modoLeve
    ? 'Modo leve ligado: menos detalhe na tela, sem sombras. Toque para desligar.'
    : 'Modo leve desligado. Toque para ligar.';
  document.body.classList.toggle('com-modelo', !!estado.malha);
  atualizarBotoes();
}

export function atualizarMedidor() {
  const c = estado.sel.ctx;
  const bytesSel = (c ? c.viz.byteLength + c.parteDe.byteLength : 0) + (estado.sel.mascara ? estado.sel.mascara.byteLength : 0) + estado.historico.bytes();
  const uso = usoAtual(bytesDaMalha(estado.malha) + bytesSel, bytesDaMalha(estado.tela) + (visualizador.bytesCopia || 0) + (visualizador.bytesSelecao || 0) + (visualizador.bytesMarcas || 0));
  // Os typed arrays da malha ficam fora do "heap" do JavaScript: somamos à parte.
  const usado = (uso.heapMB || 0) + uso.modeloMB + uso.telaMB;
  const fracao = usado / estado.perfil.orcamentoMB;
  const medidor = $('medidor');
  medidor.querySelector('.texto').textContent = formatarMB(usado);
  medidor.querySelector('.barra > span').style.width = `${Math.min(100, Math.round(fracao * 100))}%`;
  medidor.dataset.nivel = fracao < 0.5 ? 'ok' : fracao < 0.8 ? 'atencao' : 'perigo';
  const titulo = `Memória em uso: ${formatarMB(usado)} de ${formatarMB(estado.perfil.orcamentoMB)} seguros neste aparelho`;
  // com a dica na tela, o "title" está guardado (js/base/ui/dica.js)
  if (medidor.dataset.titulo !== undefined) medidor.dataset.titulo = titulo; else medidor.title = titulo;
  medidor.setAttribute('aria-label', titulo);
  renderizarMemoria($('conteudo-memoria'), uso, estado.perfil);
}

export function mostrarAvisoAparelho() {
  const el = avisar(
    'Este aparelho parece fraco para modelos grandes. Dá para usar, mas as operações pesadas vão melhor em outro aparelho.',
    'aviso',
    0,
  );
  el.querySelector('.fechar-aviso').addEventListener('click', () => {
    armazenamento.gravar('preferencias', 'avisoAparelhoVisto', true).catch(() => {});
  });
}
