// Seção: as dicas dos botões e a frase sobre a peça (etapa 1.15b).
// A dica em si é js/base/ui/dica.js; aqui, o que a Oficina sabe de cada botão.

import { ligarDicas } from '../../base/ui/dica.js';
import { icone } from '../../base/ui/icones.js';
import * as armazenamento from '../../base/armazenamento.js';
import { $, estado } from '../estado.js';
import { ABAS, LADO, ferramenta, ferramentaLigada } from '../ferramentas.js';
import { fraseDeAgora } from '../nucleo/frase.js';
import { motivoDeApagado } from '../nucleo/motivos.js';
import { oQueFalta } from './abas.js';

function dadosDoBotao(el) {
  const d = el.dataset;
  if (d.ferramenta && el.closest('#fita')) {
    const x = ferramenta(d.ferramenta);
    return { nome: x.nome, texto: x.dica, tecla: x.tecla, motivo: oQueFalta(x) };
  }
  if (d.aba) { const a = ABAS.find((x) => x.id === d.aba); return { nome: a.nome, texto: a.dica }; }
  if (d.lado && el.closest('#trilho')) { const l = LADO.find((x) => x.id === d.lado); return { nome: l.nome, texto: l.dica }; }
  if (el.disabled) return { motivo: motivoDeApagado(el, estado) };
  return null;
}

// --- a frase sobre a peça -----------------------------------------------------------------

const comDedo = window.matchMedia('(pointer: coarse)');
const celular = window.matchMedia('(max-width: 699px)');
let mostra = true;      // o interruptor da aba Ajuda
let lida = '';          // no celular, a frase some quando a pessoa toca na peça
let naTela = null;

export function atualizarFrase() {
  const caixa = $('agora');
  if (!caixa) return;
  const f = ferramenta(estado.telaAbas.ferramenta);
  let texto = mostra && !estado.ocupado ? fraseDeAgora(estado, f, ferramentaLigada(estado)) : '';
  if (comDedo.matches) texto = texto.replace(/\bClique\b/g, 'Toque').replace(/\bclique\b/g, 'toque').replace('digite a posição', 'digite a posição em Opções').replace('O botão direito mexe', 'Dois dedos mexem').replace('Segure Shift e toque', 'Ligue "Escolher várias" e toque');
  if (celular.matches && texto === lida) texto = '';
  else if (texto) lida = '';
  if (texto === naTela) return;
  naTela = texto;
  caixa.hidden = !texto;
  caixa.innerHTML = texto ? icone('dedo') : '';
  if (texto) caixa.appendChild(Object.assign(document.createElement('span'), { textContent: texto }));
}

/** A frase fica logo abaixo da barrinha que estiver à vista (a altura dela muda). */
function acompanharBarrinhas() {
  const area = $('area-3d');
  const barras = [...area.querySelectorAll('.barra-selecao')];
  const medir = () => {
    const alto = Math.max(0, ...barras.map((b) => (b.offsetParent || b.offsetHeight ? b.offsetTop + b.offsetHeight : 0)));
    area.style.setProperty('--sob-a-barra', `${alto ? alto + 8 : 12}px`);
  };
  const olho = new ResizeObserver(medir);
  barras.forEach((b) => olho.observe(b));
  medir();
}

export async function ligarDicasDaOficina() {
  ligarDicas({ dados: dadosDoBotao });
  mostra = await armazenamento.ler('preferencias', 'fraseDeAjuda', true) !== false;
  const chave = $('mostrar-frase');
  chave.checked = mostra;
  chave.addEventListener('change', () => {
    mostra = chave.checked;
    lida = '';
    atualizarFrase();
    armazenamento.gravar('preferencias', 'fraseDeAjuda', mostra).catch(() => {});
  });
  $('area-3d').addEventListener('pointerdown', (e) => {
    if (!celular.matches || !naTela || e.target.closest('button, .barra-selecao')) return;
    lida = naTela;
    atualizarFrase();
  }, true);
  acompanharBarrinhas();
  atualizarFrase();
}
