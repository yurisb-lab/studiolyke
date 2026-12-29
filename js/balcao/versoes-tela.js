// A janela das versões (Balcão, etapa 4.12d): as opções numeradas, "Baixar imagem" (ou mandar
// direto do celular), "Outras versões" e tocar numa para usar. As que foram mandadas ficam
// guardadas no aparelho: quando o cliente responder "quero a 4", a 4 ainda é a mesma.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import * as armazenamento from '../base/armazenamento.js';
import { baixar, nomeSeguro } from '../base/ui/baixar.js';
import { pintarNoMeio } from '../base/vista-de-cima.js';
import { el } from './campos.js';
import { ESTILOS } from './variar.js';
import { QUANTAS, fazerVersoes, imagemDasVersoes } from './versoes.js';
import { pngDoCanvas } from './mapa.js';

const CHAVE = 'balcao-versoes', MAX = 15; // em 'preferencias': [{ quando, nome, versoes: [receita] }]
const mesmoNome = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const nomeDe = (r) => [r.texto.trim(), r.texto2.trim()].filter(Boolean).join(' / ');
const dia = (q) => new Date(q).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

/** receita: a da tela; gerar(receitas): as malhas, na ordem; partes e slots: as cores. Devolve { receita, numero } ou null. */
export async function abrirVersoes({ receita, gerar, partes, slots }) {
  let mandadas = await armazenamento.ler('preferencias', CHAVE, []).catch(() => []);
  if (!Array.isArray(mandadas)) mandadas = [];
  let versoes = [], malhas = [], quantas = 6, vez = Math.floor(Math.random() * 1e6), pedido = 0, aberta = null;
  const botao = (acao, t, classe = 'botao') => el('button', { type: 'button', class: classe, 'data-versoes': acao }, el('span', {}, t));
  const grade = el('div', { class: 'grade-versoes' }), estilo = el('select', { 'aria-label': 'Estilo das versões' }, ...ESTILOS.map((e) => new Option(e.nome, e.id)));
  const conta = el('div', { class: 'segmentos', role: 'radiogroup', 'aria-label': 'Quantas versões' }, ...QUANTAS.map((n) => el('label', { class: 'segmento' }, el('input', { type: 'radio', name: 'quantas-versoes', value: n, ...(n === quantas ? { checked: true } : {}) }), el('span', {}, `${n}`))));
  const antigas = el('select', { 'aria-label': 'Versões que você já mandou' }), linhaAntigas = el('label', { class: 'linha-antigas' }, el('span', {}, 'Já mandadas'), antigas), aviso = el('p', { class: 'dica', role: 'status' });
  const imagem = botao('imagem', 'Baixar imagem', 'botao principal'), mandar = botao('mandar', 'Mandar pelo celular'), outras = botao('outras', 'Outras versões'), fechar = botao('fechar', 'Fechar', 'botao discreto');
  const d = el('dialog', { class: 'dialogo dialogo-versoes', 'aria-labelledby': 'titulo-versoes' }, el('h2', { id: 'titulo-versoes' }, `Versões de ${nomeDe(receita)}`),
    el('p', {}, 'Mande a imagem ao cliente. Quando ele responder o número, toque nela aqui e exporte só essa.'), el('div', { class: 'ajustes-versoes' }, conta, estilo, linhaAntigas), aviso, grade,
    el('div', { class: 'dialogo-botoes' }, imagem, mandar, outras, fechar));
  mandar.hidden = !(navigator.canShare && navigator.canShare({ files: [new File([''], 'a.png', { type: 'image/png' })] }));

  function mostrarAntigas() {
    linhaAntigas.hidden = !mandadas.length;
    antigas.replaceChildren(new Option('Escolher…', ''), ...mandadas.map((m, i) => new Option(`${m.nome} · ${dia(m.quando)} · ${m.versoes.length} versões`, String(i))));
    antigas.value = aberta ? String(mandadas.indexOf(aberta)) : '';
  }
  async function desenhar(lista, quem) {
    const este = ++pedido;
    aberta = quem;
    versoes = lista;
    malhas = [];
    d.dataset.pronto = 'nao';
    imagem.disabled = mandar.disabled = true;
    mostrarAntigas();
    aviso.textContent = quem ? `Estas são as que você mandou em ${dia(quem.quando)}.` : 'Montando as versões…';
    grade.style.setProperty('--colunas', lista.length > 6 ? 3 : 2);
    const novas = await gerar(lista);
    if (este !== pedido) return;
    malhas = novas;
    grade.replaceChildren(...lista.map((r, i) => {
      const c = el('canvas', { 'aria-hidden': 'true' }), b = el('button', { type: 'button', class: 'versao-opcao', 'data-versao-n': i + 1, 'aria-label': `Usar a versão ${i + 1}` }, el('b', {}, String(i + 1)), c);
      c.width = 440;
      c.height = 230;
      if (novas[i]) pintarNoMeio(c.getContext('2d'), novas[i], { largura: 440, altura: 230, margem: 14, escalaMaxima: 6 }); else b.disabled = true;
      return b;
    }));
    if (!quem) aviso.textContent = 'Toque numa versão para usar.';
    imagem.disabled = mandar.disabled = false;
    d.dataset.pronto = 'sim';
  }
  const novas = () => desenhar(fazerVersoes({ receita, quantas, estilo: estilo.value, vez: vez++, partes, slots }), null);
  /** Guarda as que saíram daqui (a mesma lista não entra duas vezes). */
  async function lembrar() {
    if (aberta) return;
    aberta = { quando: Date.now(), nome: nomeDe(versoes[0]), versoes };
    mandadas = [aberta, ...mandadas].slice(0, MAX);
    mostrarAntigas();
    await armazenamento.gravar('preferencias', CHAVE, mandadas);
  }
  async function fazerImagem() {
    const nome = nomeDe(versoes[0]);
    return new File([await pngDoCanvas(imagemDasVersoes(malhas, { titulo: nome }))], nomeSeguro(`Versoes_${nome}.png`), { type: 'image/png' });
  }

  document.body.append(d);
  return new Promise((resolver) => {
    const fim = (v) => { pedido++; d.close(); d.remove(); resolver(v); };
    d.addEventListener('cancel', (e) => { e.preventDefault(); fim(null); });
    d.addEventListener('change', (e) => {
      e.stopPropagation();
      if (e.target === antigas) { if (antigas.value) { const m = mandadas[Number(antigas.value)]; d.querySelector('h2').textContent = `Versões de ${m.nome}`; desenhar(m.versoes, m).catch(falhou); } return; }
      if (e.target.name === 'quantas-versoes') quantas = Number(e.target.value);
      d.querySelector('h2').textContent = `Versões de ${nomeDe(receita)}`;
      novas().catch(falhou);
    });
    const falhou = (x) => { console.error(x); aviso.textContent = `Não consegui montar as versões: ${x.message}`; };
    d.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      e.stopPropagation();
      const acao = b.dataset.versoes;
      if (b.dataset.versaoN) fim({ receita: versoes[b.dataset.versaoN - 1], numero: Number(b.dataset.versaoN) });
      else if (acao === 'fechar') fim(null);
      else if (acao === 'outras') { d.querySelector('h2').textContent = `Versões de ${nomeDe(receita)}`; novas().catch(falhou); } else if (acao === 'imagem' || acao === 'mandar') {
        try {
          const f = await fazerImagem();
          if (acao === 'imagem') baixar(f, f.name); else await navigator.share({ files: [f], title: f.name });
          await lembrar();
          aviso.textContent = acao === 'imagem' ? `Pronto: ${f.name}. Estas versões ficaram guardadas em "Já mandadas".` : 'Estas versões ficaram guardadas em "Já mandadas".';
        } catch (x) { if (x.name !== 'AbortError') aviso.textContent = `Não consegui fazer a imagem: ${x.message}`; }
      }
    });
    d.showModal();
    const jaFoi = mandadas.find((m) => mesmoNome(m.nome, nomeDe(receita)));
    (jaFoi ? desenhar(jaFoi.versoes, jaFoi) : novas()).catch(falhou);
  });
}
