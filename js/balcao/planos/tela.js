// Tela dos produtos planos do Balcão (bloco A do plano de produtos). O formulário é montado
// a partir das seções do produto (js/balcao/planos/tag.js, lapis.js…), só quando ele é
// escolhido pela primeira vez. Esta tela lê os campos, desenha e guarda; quem mostra na
// vista 3D e exporta é o app.

import * as armazenamento from '../../base/armazenamento.js';
import { avisar } from '../../base/ui/paineis.js';
import { comNumero } from '../../base/guardados.js';
import { escolherOndeGuardar, apagarComDesfazer } from '../../base/ui/guardados.js';
import { baixar, nomeSeguro } from '../../base/ui/baixar.js';
import { carregarFonte, fichaDaFonte } from '../../base/fontes.js';
import { lerPerfis, perfilPadrao } from '../../base/perfis-folga.js';
import { filamentosDaMalha } from '../../base/filamentos-ams.js';
import { el, clara, montarFontes, mostrarFonteEscolhida, seletorDeFonte, criarFontesDosNomes, montarSlots, montarFormas, montarContornos, desenharIcones, familiaCss } from '../campos.js';
import { montarMesa, avisosPorNome } from '../../base/lote.js';
import { slotsDasCores, coresEmUso, mudarCoresLivres } from '../cores-livres.js';
import { criarCoresLivres } from '../cores-livres-tela.js';
import { criarCoresDosNomes } from '../cores-dos-nomes-tela.js';
import { CAMPO, avisoDeIguais } from '../cores-dos-nomes.js';
import { analisarPlacas } from '../avisos-placa.js';
import { criarAvisosDaPlaca } from '../avisos-placa-tela.js';
import { MAX_NOMES, MAX_LETRAS, SLOTS } from '../padroes.js';
import { normalizarReceita, camposDe, listaDoLote, ErroPlano } from './comum.js';
import { chavesDosNomes } from '../fontes-dos-nomes.js';
import { criarFerramentasDoLote } from '../ferramentas-do-lote.js';
import { criarItensDoKit } from './kit-tela.js';
import { fontesDoGrupo, grupoDoNome, palavrasDe, LIMITES_LETRAS } from './letras.js';

const ESPERA_MS = 200;
const MAX_CACHE = 240;
const MAX_PLACAS = 36; // as que cabem num projeto do Bambu Studio
// na coleção 'projetos'; o começo "__" esconde da lista da Oficina, e é diferente do dos chaveiros
const PREFIXO = '__balcao-plano:';
const pausa = () => new Promise((ok) => setTimeout(ok, 0));

/**
 * produto: a ficha do produto. caixa: onde o formulário entra.
 * mostrar(resultado) e erro(produto, texto): o app mostra. progresso(texto): lote demorado.
 * resultado = { produto, malha, medidas, avisos, arquivo, placas?, quantos?, receita }
 */
export function criarTelaPlano(produto, { caixa, mostrar, erro, progresso, configuracao = async () => null }) {
  const campos = camposDe(produto).filter((c) => c.k);
  const chaveUltima = `balcao-plano-${produto.id}`; // em 'preferencias'
  const estado = {
    receita: null, modo: 'um', lista: produto.lote ? produto.lote.exemplo : '',
    resultado: null, pedido: 0, calculando: false, ativa: false, guardados: [], aberto: null,
  };
  (window.__planos ||= {})[produto.id] = estado; // para os testes no navegador
  const cache = new Map(); // peças do lote já prontas
  let form = null;
  const fontesDosNomes = {}; // id do grupo -> as linhas "fonte de cada nome" (só na lista)
  let ferramentas = null; // conferir os nomes, prova, refazer e mapa (lista)
  let itensDoKit = null; // "O que vai no kit" (só no kit)
  let quadroDeCores = null; // as 4 cores do AMS (só nos produtos de cores livres)
  let avisosDaPlaca = null; // os cartões que explicam e resolvem a purga (só na lista)
  let coresDosNomes = null; // as linhas "cores de cada nome" (só na lista)
  let linhasDePalavras = ''; // o que está montado nas linhas "por palavra"

  const secao = (g) => form.querySelector(`[data-grupo="${g.id}"]`);
  const maxNomes = (produto.lote && produto.lote.max) || MAX_NOMES, nomesDe = (lista) => listaDoLote(lista, produto.lote.campos, maxNomes);
  const caixaDo = (c) => form.querySelector(`[data-de="${c.k || c.acao}"]`);
  const lote = () => !!produto.lote && estado.modo === 'lote' && (!produto.lote.mostrar || produto.lote.mostrar(estado.receita));
  const textoDe = (r, k) => (produto.textoDe ? produto.textoDe(r, k) : r[k]);

  // --- montar o formulário -------------------------------------------------------

  function campo(c) {
    const id = `${produto.id}-${c.k}`;
    const nota = c.nota ? el('small', {}, ` (${c.nota})`) : null;
    let e;
    if (c.tipo === 'texto') {
      e = el('div', { class: 'linha-texto' }, el('label', { class: 'rotulo-linha2', for: id }, c.rotulo, nota),
        el('input', { type: 'text', id, name: c.k, class: `campo-nome${c.k === 'texto' ? '' : ' campo-linha2'}`, maxlength: c.max || MAX_LETRAS, enterkeyhint: 'done', spellcheck: 'false', placeholder: c.exemplo }));
    } else if (c.tipo === 'numero') {
      e = el('label', { class: 'campo-mm' }, el('span', {}, c.rotulo, nota),
        el('input', { type: 'number', name: c.k, min: c.min, max: c.max, step: c.passo, inputmode: 'decimal' }), el('span', { class: 'un' }, c.un));
    } else if (c.tipo === 'opcao' && c.icones) {
      e = el('div', { class: 'formas largas', role: 'radiogroup', 'aria-label': c.rotulo, 'data-contornos': c.k });
      montarContornos(e);
    } else if (c.tipo === 'opcao') {
      e = el('div', { class: `segmentos${c.colunas ? ' em-colunas' : ''}`, role: 'radiogroup', 'aria-label': c.rotulo },
        ...c.opcoes.map(([v, rotulo]) => el('label', { class: 'segmento' }, el('input', { type: 'radio', name: c.k, value: v }), el('span', {}, typeof rotulo === 'string' ? rotulo : ''))));
    } else if (c.tipo === 'marcar') {
      e = el('label', { class: 'caixa-marcar' }, el('input', { type: 'checkbox', name: c.k }), el('span', { class: 'marca', 'aria-hidden': 'true' }), el('span', {}, c.rotulo, nota));
    } else if (c.tipo === 'filamento') {
      const slots = el('div', { class: 'slots', role: 'radiogroup', 'aria-label': `Filamento: ${c.rotulo}` });
      montarSlots(slots, c.k);
      slots.dataset.filamentoDe = c.k;
      e = el('div', { class: 'linha-cor' }, el('span', {}, c.rotulo), slots);
    } else if (c.tipo === 'enfeite') {
      e = el('div', { class: 'formas', role: 'radiogroup', 'aria-label': c.rotulo, 'data-campo': c.k, 'data-nenhum': 'sim' });
      montarFormas(e);
    } else if (c.tipo === 'letras') {
      e = el('div', { class: 'campo-plano letras-cores' }, el('p', { class: 'dica' }, c.rotulo), el('div', { class: 'fila-letras', role: 'group', 'aria-label': c.rotulo }));
    } else if (c.tipo === 'itens') {
      itensDoKit = criarItensDoKit({ receita: () => { lerCampos(); return estado.receita; }, aoMudar: () => mudou(), aoAplicar: (r) => trocarReceita(r) });
      e = itensDoKit.elemento;
    } else if (c.tipo === 'botao') {
      e = el('button', { type: 'button', class: 'botao', 'data-plano': c.acao }, el('span', {}, c.rotulo));
    }
    if (c.tipo === 'botoes') e = el('div', { class: 'botoes-prontos', role: 'group', 'aria-label': c.rotulo }, ...c.botoes.map(([acao, t]) => el('button', { type: 'button', class: 'botao', 'data-plano': acao }, el('span', {}, t))));
    return el('div', { class: 'campo-plano', 'data-de': c.k || c.acao }, e, c.dica ? el('p', { class: 'dica' }, c.dica) : null);
  }

  function grupo(g) {
    const fontes = el('div', { class: 'fontes', role: 'radiogroup', 'aria-label': `${g.rotulo}: fonte` });
    montarFontes(fontes, `${g.id}-fonte`);
    if (produto.lote) fontesDosNomes[g.id] = criarFontesDosNomes({ titulo: 'Fonte de cada nome', grade: fontes, aoMudar: () => mudou() });
    const numero = (k, rotulo) => el('label', { class: 'campo-mm', 'data-espaco': k }, el('span', {}, rotulo, el('small', {}, ' (0 = normal)')),
      el('input', { type: 'number', name: `${g.id}-${k}`, min: LIMITES_LETRAS[k][0], max: LIMITES_LETRAS[k][1], step: 1, inputmode: 'numeric' }), el('span', { class: 'un' }, '%'));
    // soFonte: sem espaço para ajustar (os campos ficam escondidos, no padrão); comPingo: mesmo assim aceita o coração
    return el('section', { 'data-grupo': g.id }, el('h2', {}, g.rotulo), fontes, produto.lote ? fontesDosNomes[g.id].elemento : null,
      el('label', { class: 'caixa-marcar', 'data-coracao': true }, el('input', { type: 'checkbox', name: `${g.id}-coracao` }), el('span', { class: 'marca', 'aria-hidden': 'true' }), el('span', {}, 'Coração no pingo do i', el('small', {}, ' (e do j, nas letras minúsculas)'))),
      el('div', { hidden: !!g.soFonte },
      numero('letras', 'Espaço entre as letras'), numero('palavras', 'Espaço entre as palavras'),
      el('label', { class: 'caixa-marcar' }, el('input', { type: 'checkbox', name: `${g.id}-porPalavra` }), el('span', { class: 'marca', 'aria-hidden': 'true' }), el('span', {}, 'Ajustar por palavra')),
      el('div', { class: 'por-palavra', hidden: true }, el('div', { class: 'palavras' }), el('p', { class: 'dica' }),
        el('button', { type: 'button', class: 'botao discreto', 'data-geral': g.id }, 'Voltar ao geral'))));
  }

  function trocarLista(texto) {
    estado.lista = texto;
    form.elements.lista.value = texto;
    atualizar();
    pedirPrevia(true);
  }

  function partesDoLote() {
    ferramentas = criarFerramentasDoLote({
      texto: () => estado.lista, trocarTexto: trocarLista, aoMudar: () => pedirPrevia(true),
      nomes: () => { const { itens } = nomesDe(estado.lista), chaves = chavesDosNomes(itens.map((i) => i.nome)); return itens.map((x, i) => ({ chave: chaves[i], nome: x.nome, qtd: x.qtd })); },
      mapa: () => { const r = estado.resultado; return r && r.lugares && { malha: r.malha, quem: r.pecas.flatMap((p) => p.malha.objetos.map(() => p.quem)), titulo: `${produto.nome} ${r.itens.length} nomes` }; },
    });
    return [
      el('div', { class: 'segmentos escolha-lote', role: 'radiogroup', 'aria-label': 'Quantos' },
        ...[['um', 'Um nome'], ['lote', 'Lista de nomes']].map(([v, t]) => el('label', { class: 'segmento' }, el('input', { type: 'radio', name: 'quantos', value: v }), el('span', {}, t)))),
      el('div', { class: 'linha-lista', hidden: true },
        el('textarea', { name: 'lista', class: 'campo-palavras', rows: 7, spellcheck: 'false', autocapitalize: 'words', 'aria-label': 'Lista de nomes, um por linha' }),
        el('p', { class: 'dica', 'data-conta': true }), el('p', { class: 'dica' }, produto.lote.dica), ferramentas.elemento),
    ];
  }

  function montar() {
    form = el('form', { id: `form-${produto.id}`, autocomplete: 'off', novalidate: true });
    let semFontes = produto.grupos.length > 0;
    for (const [i, s] of produto.secoes.entries()) {
      const filhos = s.campos.map(campo);
      if (s.id === 'cores' && produto.coresLivres) {
        quadroDeCores = criarCoresLivres({ aoMudar: (cores) => { mudarCoresLivres(cores); usarCores(cores); pedirPrevia(true); } });
        filhos.unshift(quadroDeCores.elemento);
      }
      if (produto.lote && !coresDosNomes && s.campos.some((c) => c.tipo === 'filamento' && CAMPO.test(c.k))) {
        coresDosNomes = criarCoresDosNomes({ aoMudar: () => mudou() });
        filhos.push(coresDosNomes.elemento);
      }
      if (s.id === 'texto' && produto.lote) filhos.unshift(...partesDoLote());
      const e = s.fechada
        ? el('details', { class: 'finos' }, el('summary', {}, s.titulo), ...filhos, el('button', { type: 'button', class: 'botao discreto', 'data-plano': 'padrao' }, 'Voltar ao padrão'))
        : el('section', {}, el('h2', {}, s.titulo), ...filhos);
      form.append(e);
      s.elemento = e;
      // as fontes vêm depois do nome (no kit, depois de "O que vai no kit")
      if (semFontes && (s.id === 'texto' || s.antesDaFonte) && !(produto.secoes[i + 1] || {}).antesDaFonte) { form.append(...produto.grupos.map(grupo)); semFontes = false; }
    }
    avisosDaPlaca = criarAvisosDaPlaca({ aoEscolher: (acao) => resolverAviso(acao) });
    form.append(avisosDaPlaca.elemento, el('ul', { class: 'avisos-chaveiro', id: `avisos-${produto.id}`, hidden: true }),
      el('section', { class: 'guardados' }, el('h2', {}, 'Guardados'), el('button', { type: 'button', class: 'botao', 'data-plano': 'guardar' }, el('span', {}, 'Guardar este')),
        el('ul', { class: 'lista-guardados' }), el('p', { class: 'dica', 'data-sem-guardados': true }, 'Guarde os pedidos que se repetem: depois é só tocar no nome para abrir igual.')));
    caixa.append(form);
    desenharIcones();
    form.addEventListener('input', mudou);
    form.addEventListener('change', mudou);
    form.addEventListener('submit', (e) => { e.preventDefault(); pedirPrevia(true); });
    form.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.type === 'text') e.target.blur(); });
    form.addEventListener('click', clicou);
  }

  /** As quatro cores nos botões de filamento do formulário e na receita. */
  function usarCores(cores) {
    estado.receita.cores = cores;
    const slots = slotsDasCores(cores);
    form.querySelectorAll('[data-filamento-de]').forEach((e) => montarSlots(e, e.dataset.filamentoDe, slots));
    quadroDeCores.mostrar(cores);
  }

  // --- campos <-> receita ----------------------------------------------------------

  const marcado = (nome) => { const e = form.querySelector(`input[name="${nome}"]:checked`); return e ? e.value : undefined; };
  const marcar = (nome, valor) => { const e = form.querySelector(`input[name="${nome}"][value="${valor}"]`); if (e) e.checked = true; };

  function preencher() {
    const r = estado.receita;
    if (quadroDeCores) usarCores(r.cores);
    for (const c of campos) {
      if (c.tipo === 'texto' || c.tipo === 'numero') form.elements[c.k].value = String(r[c.k]);
      else if (c.tipo === 'marcar') form.elements[c.k].checked = r[c.k];
      else if (c.tipo === 'itens') itensDoKit.definir(r[c.k]);
      else marcar(c.k, r[c.k]);
    }
    for (const g of produto.grupos) {
      const x = r.grupos[g.id];
      marcar(`${g.id}-fonte`, x.fonte);
      mostrarFonteEscolhida(secao(g).querySelector('.fontes'));
      if (fontesDosNomes[g.id]) fontesDosNomes[g.id].definir(x.nomes);
      form.elements[`${g.id}-letras`].value = String(x.letras);
      form.elements[`${g.id}-palavras`].value = String(x.palavras);
      form.elements[`${g.id}-porPalavra`].checked = x.porPalavra;
      form.elements[`${g.id}-coracao`].checked = x.coracao;
    }
    if (produto.lote) {
      marcar('quantos', estado.modo);
      form.elements.lista.value = estado.lista;
    }
    if (coresDosNomes) coresDosNomes.definir(r.coresNomes, r.placasPorCor);
    linhasDePalavras = '';
    atualizar();
  }

  function lerCampos() {
    const antes = estado.receita;
    const r = { ...antes, grupos: {} };
    for (const c of campos) {
      if (c.tipo === 'itens') r[c.k] = itensDoKit.valor;
      else if (c.tipo === 'marcar') r[c.k] = form.elements[c.k].checked;
      else if (c.tipo === 'texto') r[c.k] = form.elements[c.k].value;
      else if (c.tipo === 'numero') { if (form.elements[c.k].value !== '') r[c.k] = form.elements[c.k].value; } // vazio = o de antes
      else r[c.k] = marcado(c.k) ?? r[c.k];
    }
    for (const g of produto.grupos) {
      const x = antes.grupos[g.id];
      const itens = { ...x.itens };
      secao(g).querySelectorAll('[data-palavra]').forEach((l) => {
        itens[l.dataset.palavra] = { fonte: l.querySelector('select').value, letras: l.querySelector('input').value };
      });
      const n = (k) => (form.elements[`${g.id}-${k}`].value === '' ? x[k] : form.elements[`${g.id}-${k}`].value);
      r.grupos[g.id] = { fonte: marcado(`${g.id}-fonte`) || x.fonte, letras: n('letras'), palavras: n('palavras'), porPalavra: form.elements[`${g.id}-porPalavra`].checked, coracao: form.elements[`${g.id}-coracao`].checked, itens, nomes: fontesDosNomes[g.id] ? fontesDosNomes[g.id].fontes : {} };
    }
    if (produto.lote) {
      estado.modo = marcado('quantos') === 'lote' ? 'lote' : 'um';
      estado.lista = form.elements.lista.value;
    }
    if (coresDosNomes) { r.coresNomes = coresDosNomes.cores; r.placasPorCor = coresDosNomes.separar; }
    estado.receita = normalizarReceita(produto, r);
    if (produto.aoMudar) {
      const outra = produto.aoMudar(estado.receita, antes);
      if (outra !== estado.receita) { estado.receita = outra; preencher(); }
    }
  }

  /** As palavras de cada campo do grupo: no lote, as posições que existem na lista. */
  function palavrasDoGrupo(g) {
    const r = estado.receita, saida = [];
    const itens = lote() ? nomesDe(estado.lista).itens : null;
    for (const k of g.textos) {
      const textos = itens ? itens.map((i) => palavrasDe(textoDe({ ...r, ...i.valores }, k))) : [palavrasDe(textoDe(r, k))];
      const n = Math.max(0, ...textos.map((t) => t.length));
      const nomeDoCampo = (campos.find((c) => c.k === k) || {}).rotulo;
      for (let i = 0; i < n; i++) {
        const exemplo = (textos.find((t) => t[i]) || [])[i];
        saida.push({ chave: `${k}:${i}`, rotulo: itens ? `${i + 1}ª palavra${g.textos.length > 1 ? ` · ${nomeDoCampo}` : ''}` : exemplo, exemplo });
      }
    }
    return saida;
  }

  function atualizarPalavras(g) {
    const x = estado.receita.grupos[g.id], area = secao(g).querySelector('.por-palavra');
    area.hidden = !x.porPalavra;
    if (!x.porPalavra) return '';
    const palavras = palavrasDoGrupo(g), semEspaco = !!(g.semEspaco && g.semEspaco(estado.receita));
    area.querySelector('.dica').textContent = lote() ? 'Vale para a palavra na mesma posição em todos os nomes. Vazio segue o geral.' : 'O que ficar em branco segue o geral.';
    const assinatura = JSON.stringify([palavras, semEspaco]);
    const lista = area.querySelector('.palavras');
    if (lista.dataset.assinatura !== assinatura || linhasDePalavras === '') {
      lista.dataset.assinatura = assinatura;
      lista.replaceChildren(...palavras.map(({ chave, rotulo }) => {
        const i = x.itens[chave] || {};
        const escolha = seletorDeFonte(`Fonte de ${rotulo}`, i.fonte || '');
        const espaco = el('input', { type: 'number', min: LIMITES_LETRAS.letras[0], max: LIMITES_LETRAS.letras[1], step: 1, inputmode: 'numeric', placeholder: 'geral', 'aria-label': `Espaço entre as letras de ${rotulo}, em %`, hidden: semEspaco });
        espaco.value = i.letras ?? '';
        return el('div', { class: 'palavra', 'data-palavra': chave }, el('span', { class: 'nome-palavra' }, rotulo), escolha, espaco, el('span', { class: 'un', hidden: semEspaco }, '%'));
      }));
    }
    lista.querySelectorAll('[data-palavra]').forEach((l) => {
      const f = fichaDaFonte(l.querySelector('select').value || x.fonte);
      l.querySelector('.nome-palavra').style.fontFamily = `${familiaCss(f)}, system-ui, sans-serif`;
    });
    return assinatura;
  }

  /** As cores que cada nome pode trocar, a base primeiro (as que valem agora; até 4). */
  const partesComCor = (r) => campos.filter((c) => c.tipo === 'filamento' && (!c.mostrar || c.mostrar(r))).slice(0, 4).map((c) => ({ k: c.k, curto: c.curto || c.rotulo.split(' ')[0], geral: r[c.k], sobre: c.sobre }));

  /** Um botão para cada letra, na cor dela; tocar passa para o filamento seguinte. */
  function atualizarLetras(c, e, r) {
    const cores = c.cores(r), slots = r.cores ? slotsDasCores(r.cores) : SLOTS, fila = e.querySelector('.fila-letras');
    const focada = [...fila.children].indexOf(document.activeElement);
    fila.replaceChildren(...c.letras(r).map((l, i) => {
      const s = slots[cores[i] - 1], b = el('button', { type: 'button', class: 'slot letra-cor', 'aria-label': `${l}: ${s.nome}. Trocar a cor` }, l);
      b.style.background = s.cor;
      b.style.color = clara(s.cor) ? '#15171a' : '#ffffff';
      b.addEventListener('click', () => {
        const novas = Array.from({ length: cores.length }, (_, k) => cores[k]);
        novas[i] = (cores[i] % 4) + 1;
        estado.receita[c.k] = novas;
        mudou();
      });
      return b;
    }));
    if (focada >= 0 && fila.children[focada]) fila.children[focada].focus();
  }

  /** Mostra só o que vale para as escolhas feitas. */
  function atualizar() {
    const r = estado.receita, emLote = lote();
    for (const s of produto.secoes) {
      s.elemento.hidden = !!s.mostrar && !s.mostrar(r, emLote);
      for (const c of s.campos) {
        const e = caixaDo(c);
        e.hidden = (!!c.mostrar && !c.mostrar(r, emLote)) || (emLote && c.k === 'texto');
        if (c.tipo === 'letras' && !e.hidden) atualizarLetras(c, e, r);
        if (c.tipo !== 'opcao') continue;
        const vale = c.efetiva ? c.efetiva(r, emLote) : r[c.k];
        e.querySelectorAll('.segmento').forEach((l, i) => {
          const [v, rotulo, pode] = c.opcoes[i];
          l.hidden = !!pode && !pode(r, emLote);
          l.classList.toggle('ativa', v === vale);
          if (typeof rotulo === 'function') l.querySelector('span').textContent = rotulo(r);
        });
      }
    }
    if (produto.lote) {
      form.querySelector('.linha-lista').hidden = !emLote;
      const { itens, cortados } = nomesDe(estado.lista);
      if (coresDosNomes) {
        coresDosNomes.elemento.hidden = !emLote;
        if (emLote) r.coresNomes = coresDosNomes.atualizar(itens.map((i) => i.nome), partesComCor(r), r.cores ? slotsDasCores(r.cores) : SLOTS);
      }
      if (emLote) ferramentas.atualizar();
      form.querySelector('[data-conta]').textContent = `${itens.length} ${itens.length === 1 ? 'nome' : 'nomes'}${cortados ? ` (passou de ${maxNomes}: ${cortados} ficaram de fora)` : ''}`;
    }
    const montadas = produto.grupos.map((g) => {
      secao(g).hidden = !!g.mostrar && !g.mostrar(r);
      secao(g).querySelector('[data-coracao]').hidden = (!!g.soFonte && !g.comPingo) || !!(g.semPingo && g.semPingo(r)); // maiúscula não tem pingo
      secao(g).querySelector('[data-espaco="letras"]').hidden = !!(g.semEspaco && g.semEspaco(r));
      if (fontesDosNomes[g.id]) {
        // a lista mudou: cada nome continua com a fonte dele
        const linhas = fontesDosNomes[g.id];
        linhas.elemento.hidden = !emLote;
        if (emLote) r.grupos[g.id].nomes = linhas.atualizar(nomesDe(estado.lista).itens.map((i) => i.nome), r.grupos[g.id].fonte);
      }
      const primeira = palavrasDoGrupo(g)[0];
      secao(g).querySelectorAll('.fonte').forEach((l) => {
        l.querySelector('.amostra').textContent = (primeira && primeira.exemplo) || fichaDaFonte(l.querySelector('input').value).nome;
      });
      return atualizarPalavras(g);
    });
    linhasDePalavras = montadas.join('|') || '-';
  }

  function mudou(e) {
    lerCampos();
    // ligou "Ajustar por palavra" (ou mudou o texto): as linhas acompanham
    atualizar(e);
    pedirPrevia();
  }

  function trocarReceita(r) {
    estado.receita = normalizarReceita(produto, r);
    if (produto.coresLivres) mudarCoresLivres(estado.receita.cores); // abriu um guardado: as cores dele valem
    preencher();
    return pedirPrevia(true);
  }

  function clicou(e) {
    const b = e.target.closest('button');
    if (!b) return;
    const r = estado.receita;
    if (b.dataset.geral) {
      trocarReceita({ ...r, grupos: { ...r.grupos, [b.dataset.geral]: { ...r.grupos[b.dataset.geral], porPalavra: false, itens: {} } } });
    } else if (b.dataset.plano === 'padrao') {
      const textos = Object.fromEntries(campos.filter((c) => c.tipo === 'texto').map((c) => [c.k, r[c.k]]));
      trocarReceita({ ...textos, cores: r.cores });
    } else if (b.dataset.plano === 'guardar') guardar().catch((x) => avisar(`Não consegui guardar: ${x.message}`, 'erro', 0));
    else if (produto.imagens && produto.imagens[b.dataset.plano]) baixarImagem(produto.imagens[b.dataset.plano](r)).catch((x) => avisar(`Não consegui fazer a imagem: ${x.message}`, 'erro', 0));
    else if (b.dataset.plano) trocarReceita(produto.acoes[b.dataset.plano](r));
    else if (b.dataset.chave) abrirGuardado(b.dataset.chave);
    else if (b.dataset.apagar) apagarGuardado(b.dataset.apagar);
  }

  /** O desenho (SVG) vira uma imagem PNG, que abre em qualquer celular. */
  async function baixarImagem({ svg, largura, altura, arquivo }) {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    try {
      const img = new Image();
      await new Promise((ok, falha) => { img.onload = ok; img.onerror = () => falha(new Error('o desenho não abriu.')); img.src = url; });
      const f = Math.min(2, 4000 / Math.max(largura, altura)), tela = document.createElement('canvas');
      tela.width = Math.round(largura * f);
      tela.height = Math.round(altura * f);
      tela.getContext('2d').drawImage(img, 0, 0, tela.width, tela.height);
      const png = await new Promise((ok) => tela.toBlob(ok, 'image/png'));
      if (!png) throw new Error('faltou memória.');
      const nome = nomeSeguro(`${arquivo}.png`);
      baixar(png, nome);
      avisar(`Pronto: ${nome}.`, 'ok', 5000);
    } finally { URL.revokeObjectURL(url); }
  }

  // --- prévia ----------------------------------------------------------------------

  let espera = 0;
  function pedirPrevia(imediato = false) {
    clearTimeout(espera);
    estado.calculando = true; // até a prévia do último pedido sair (os testes esperam por isso)
    if (imediato) return refazer();
    espera = setTimeout(refazer, ESPERA_MS);
    return null;
  }

  /** As fontes que o produto usa além das escolhidas (a do verso gravado). */
  const fontesExtras = (r) => (produto.fontesExtras ? (lote() ? nomesDe(estado.lista).itens.map((i) => ({ ...r, ...i.valores })) : [r]).flatMap(produto.fontesExtras) : []);

  async function refazer() {
    const pedido = ++estado.pedido;
    const velho = () => pedido !== estado.pedido || !estado.ativa;
    try {
      await pausa();
      if (velho()) return;
      const receita = estado.receita;
      armazenamento.gravar('preferencias', chaveUltima, { receita, modo: estado.modo, lista: estado.lista }).catch(() => {});
      const ids = [...new Set([...produto.grupos.flatMap((g) => fontesDoGrupo(lote() ? receita.grupos[g.id] : grupoDoNome(receita.grupos[g.id]))), ...fontesExtras(receita)])];
      let fontes;
      try {
        fontes = new Map(await Promise.all(ids.map(async (id) => [id, await carregarFonte(id)])));
      } catch (e) {
        if (!velho()) falhou(`${e.message} Confira a internet e tente de novo.`);
        return;
      }
      if (velho()) return;
      const res = lote() ? await gerarLote(receita, fontes, velho) : await gerarUma(receita, fontes);
      if (!res || velho()) return;
      if (produto.coresLivres) {
        res.slots = slotsDasCores(receita.cores);
        for (const m of [res.malha, res.previa]) if (m) m.filamentos = filamentosDaMalha(res.slots);
      }
      estado.resultado = { produto, receita, ...res };
      avisosDaPlaca.mostrar(res.analise || { cartoes: [] }, res.slots || SLOTS);
      mostrar(estado.resultado);
    } catch (e) {
      if (!(e instanceof ErroPlano)) console.error(e);
      if (!velho()) falhou(e instanceof ErroPlano ? e.message : `Não consegui montar a peça: ${e.message}`);
    } finally {
      if (pedido === estado.pedido) estado.calculando = false;
    }
  }

  /** Tocou num botão dos avisos da placa. true = mudou alguma coisa. */
  function resolverAviso(acao) {
    if (acao !== 'separar') return null;
    estado.receita = { ...estado.receita, placasPorCor: true };
    preencher();
    avisar('Pronto: cada combinação na sua placa.', 'ok', 4000);
    return pedirPrevia(true);
  }

  function falhou(texto) {
    estado.resultado = null;
    avisosDaPlaca.mostrar({ cartoes: [] }, SLOTS);
    erro(produto, texto);
  }

  const analisar = async (pecas, lugares) => analisarPlacas(pecas.map((p) => ({ ...p, nome: p.quem, nivelavel: false })), lugares, { cfg: await configuracao().catch(() => null), palavras: { uma: 'peça', varias: 'peças' } });

  async function gerarUma(receita, fontes) {
    const r = await produto.gerar(receita, fontes);
    // o kit já vem arrumado nas placas: os avisos de cor valem também para uma criança só
    const analise = r.lugares ? await analisar(r.pecas.map((p) => ({ ...p, quem: p.peca })), r.lugares) : undefined;
    return { ...r, analise, avisos: [...new Set(r.avisos)], arquivo: (produto.nomeDoArquivo && produto.nomeDoArquivo(receita)) || `${produto.arquivo}_${produto.rotulo(receita)}` };
  }

  async function gerarLote(receita, fontes, velho) {
    const { itens: todos, cortados, longos } = nomesDe(estado.lista);
    if (!todos.length) throw new ErroPlano('Cole a lista de nomes, um por linha.');
    const daLista = chavesDosNomes(todos.map((i) => i.nome)), itens = ferramentas.filtrar(todos.map((x, i) => ({ ...x, chave: daLista[i] })));
    const prontos = [], receitas = [];
    let t = performance.now();
    const chaves = itens.map((x) => x.chave);
    for (const [i, item] of itens.entries()) {
      const daVez = produto.resolver ? produto.resolver({ ...receita, ...item.valores }) : { ...receita, ...item.valores }; // (no kit, o pacote desta criança)
      const grupos = Object.fromEntries(Object.entries(daVez.grupos).map(([id, g]) => [id, grupoDoNome(g, chaves[i])]));
      const propria = { ...daVez, ...receita.coresNomes[chaves[i]], coresNomes: {}, ...(receita.coresLetras ? { coresLetras: [] } : {}), grupos, ...(receita.ver ? { ver: 'mesa' } : {}) }; // (no lote não tem prévia montada)
      receitas.push({ nome: item.nome, receita: propria });
      // trocar a cor do AMS não refaz as peças, a não ser que as letras escolham o filamento pelo contraste
      const chave = JSON.stringify({ ...propria, cores: propria.pintar && propria.pintar !== 'uma' ? propria.cores : 0 });
      let r = cache.get(chave);
      if (!r) {
        if (performance.now() - t > 60) { // deixa a tela respirar (e um pedido mais novo passar na frente)
          progresso(`Gerando ${i + 1} de ${itens.length}…`);
          await pausa();
          if (velho()) return null;
          t = performance.now();
        }
        try {
          // produto de várias peças (bandeja e flor): cada uma vai para a placa das cores dela
          const { malha, medidas, avisos, pecas } = await produto.gerar(propria, fontes);
          r = { pecas: Array.isArray(pecas) ? pecas : [{ malha }], medidas, avisos };
        } catch (e) {
          if (!(e instanceof ErroPlano)) console.error(e);
          r = { erro: e.message };
        }
        if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
        cache.set(chave, r);
      }
      prontos.push({ nome: item.nome, qtd: item.qtd, r, receita: propria });
    }
    const bons = prontos.filter((x) => !x.r.erro);
    if (!bons.length) throw new ErroPlano(prontos[0].r.erro);
    const comCores = chaves.some((k) => receita.coresNomes[k]), porCor = comCores ? receita.placasPorCor : bons.some((x) => x.r.pecas.length > 1);
    const pecas = bons.flatMap((x) => Array.from({ length: x.qtd }, () => x.r.pecas.map((p) => ({ ...p, quem: p.peca ? `${x.nome} (${p.peca.toLowerCase()})` : x.nome }))).flat());
    const { malha, placas, grandes, lugares } = montarMesa(pecas, { porCor }), quantos = bons.reduce((s, x) => s + x.qtd, 0);
    const avisos = avisosPorNome(prontos);
    if (comCores) {
      const iguais = avisoDeIguais(receitas, partesComCor(receita));
      if (iguais) avisos.push(iguais);
    }
    if (placas > MAX_PLACAS) avisos.push(`São ${placas} placas, e o Bambu Studio abre até ${MAX_PLACAS}: divida a lista em duas.`);
    if (grandes.length) avisos.push('Alguma peça ficou maior que a mesa da A1 (256 mm): diminua o tamanho.');
    if (cortados) avisos.push(`A lista passou de ${maxNomes} nomes: ${cortados} ficaram de fora. Faça outro lote com o resto.`);
    if (longos.length) avisos.push(`Textos com mais de ${MAX_LETRAS} letras foram cortados: ${longos.slice(0, 3).join(', ')}${longos.length > 3 ? '…' : ''}.`);
    const analise = await analisar(pecas, lugares);
    return { malha, placas, avisos, quantos, itens: bons.map(({ qtd, receita: x }) => ({ qtd, receita: x })), pecas, lugares, analise, medidas: bons[0].r.medidas, arquivo: `${produto.arquivo}_${ferramentas.so || 'lote'}_${ferramentas.so && bons.length === 1 ? bons[0].nome : `${bons.length}_nomes`}` };
  }

  // --- guardados ---------------------------------------------------------------------

  const nomeSemNumero = (g) => {
    if (!g.lista) return produto.rotulo(g.receita);
    const { itens } = nomesDe(g.lista);
    return `Lista: ${itens.slice(0, 3).map((i) => i.nome).join(', ')}${itens.length > 3 ? ` e mais ${itens.length - 3}` : ''}`;
  };
  const nomeDoGuardado = (g) => comNumero(nomeSemNumero(g), g); // "Ana (2)": outro pedido com o mesmo nome
  /** Quem é o pedido: o mesmo nome, ou a mesma lista inteira. */
  const identidadeDe = (g) => (g.lista ? `lista:${g.lista.replace(/\s+/g, ' ').trim()}` : nomeSemNumero(g)).toLowerCase();
  const detalheDe = (g) => (produto.detalhe ? produto.detalhe(g.receita) : '') || produto.grupos.map((x) => {
    const y = g.receita.grupos[x.id];
    const ids = g.lista ? new Set(chavesDosNomes(nomesDe(g.lista).itens.map((i) => i.nome)).map((k) => y.nomes[k] || y.fonte)) : new Set([y.fonte]);
    return ids.size > 1 ? `${ids.size} fontes` : fichaDaFonte([...ids][0] || y.fonte).nome;
  }).join(' + ');

  async function carregarGuardados() {
    const comeco = `${PREFIXO}${produto.id}:`;
    const chaves = (await armazenamento.listar('projetos')).filter((k) => typeof k === 'string' && k.startsWith(comeco));
    const lista = [];
    for (const chave of chaves) {
      const g = await armazenamento.ler('projetos', chave, null);
      if (g && g.receita) lista.push({ ...g, chave, receita: normalizarReceita(produto, g.receita) });
    }
    estado.guardados = lista.sort((a, b) => (b.alterado || 0) - (a.alterado || 0));
    form.querySelector('.lista-guardados').replaceChildren(...estado.guardados.map((g) => {
      const nome = nomeDoGuardado(g);
      const detalhe = detalheDe(g);
      return el('li', {}, el('button', { type: 'button', class: 'abrir-guardado', 'data-chave': g.chave }, el('strong', {}, nome), el('small', {}, detalhe)),
        el('button', { type: 'button', class: 'botao-icone apagar-guardado', 'data-apagar': g.chave, title: `Apagar "${nome}"`, 'aria-label': `Apagar ${nome}` }, '×'));
    }));
    form.querySelector('[data-sem-guardados]').hidden = lista.length > 0;
  }

  async function guardar() {
    lerCampos();
    const lista = lote() ? estado.lista.trim() : '';
    const g = { tipo: 'balcao-plano', produto: produto.id, receita: estado.receita, lista, alterado: Date.now() };
    if (!nomeSemNumero(g).trim() || (lote() && !lista)) { avisar('Digite o nome antes de guardar.', 'erro'); return; }
    await carregarGuardados(); // (outra aba pode ter guardado)
    const chaveBase = `${PREFIXO}${produto.id}:${(lista ? `lista:${lista.replace(/\s+/g, ' ').slice(0, 200)}` : nomeSemNumero(g)).toLowerCase()}`;
    const onde = await escolherOndeGuardar({
      guardados: estado.guardados, base: chaveBase, identidade: identidadeDe(g), identidadeDe,
      nome: nomeSemNumero(g), detalhe: detalheDe, aberto: estado.aberto,
    });
    if (!onde) return;
    g.copia = onde.copia;
    const nome = nomeDoGuardado(g);
    await armazenamento.gravar('projetos', onde.chave, { ...g, nome });
    estado.aberto = onde.chave;
    await carregarGuardados();
    avisar(onde.atualiza ? `"${nome}" atualizado nos guardados.` : `"${nome}" guardado.`, 'ok');
  }

  async function abrirGuardado(chave) {
    const g = estado.guardados.find((x) => x.chave === chave);
    if (!g) return;
    estado.modo = g.lista ? 'lote' : 'um';
    if (g.lista) estado.lista = g.lista;
    await trocarReceita(g.receita);
    estado.aberto = chave;
    avisar(`"${nomeDoGuardado(g)}" aberto.`, 'ok', 2500);
  }

  async function apagarGuardado(chave) {
    const g = estado.guardados.find((x) => x.chave === chave);
    if (!g) return;
    await apagarComDesfazer({ chaves: [chave], nome: `"${nomeDoGuardado(g)}"`, recarregar: carregarGuardados });
  }

  // --- vida da tela --------------------------------------------------------------------

  let inicio = null;
  async function iniciar() {
    // a folga do encaixe começa na do filamento padrão (a que saiu da placa de teste)
    const folga = campos.find((c) => c.k === 'folga');
    if (folga) folga.padrao = await lerPerfis().then((d) => perfilPadrao(d).folga).catch(() => folga.padrao);
    const g = await armazenamento.ler('preferencias', chaveUltima, null).catch(() => null);
    estado.receita = normalizarReceita(produto, g && g.receita);
    if (g && typeof g.lista === 'string' && produto.lote) { estado.modo = g.modo === 'lote' ? 'lote' : 'um'; estado.lista = g.lista; }
    montar();
    if (itensDoKit) await itensDoKit.carregar();
    preencher();
    carregarGuardados().catch((e) => console.warn('Guardados não lidos:', e));
  }

  return {
    estado,
    async ativar() {
      estado.ativa = true;
      estado.calculando = true;
      await (inicio ||= iniciar());
      if (quadroDeCores) usarCores(coresEmUso()); // as cores do AMS são as mesmas em todos os produtos livres
      form.hidden = !estado.ativa;
      if (itensDoKit) await itensDoKit.carregar(); // (pode ter guardado uma peça nova em outro produto)
      if (estado.ativa) await pedirPrevia(true);
    },
    desativar() { estado.ativa = false; if (form) form.hidden = true; },
    /** Para a bandeja editar uma peça: o que está na tela agora, e pôr outra receita no lugar. */
    async situacao() { await (inicio ||= iniciar()); return { receita: estado.receita, modo: estado.modo, lista: estado.lista }; },
    async abrir({ receita, modo = 'um', lista }) {
      await (inicio ||= iniciar());
      estado.modo = modo;
      if (lista != null) estado.lista = lista;
      return trocarReceita(receita);
    },
    /** Abre já num modelo do produto (balcao.html#lapis:ponteira): o mesmo que tocar no botão dele. */
    async usarModelo(id) { await (inicio ||= iniciar()); estado.modo = 'um'; return trocarReceita(produto.acoes[id](estado.receita)); },
    pedirPrevia,
    resolverAviso,
    prontaParaExportar: () => !!estado.resultado,
  };
}
