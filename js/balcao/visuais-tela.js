// A lista "Cada nome do seu jeito" do lote de chaveiros (Balcão, etapa 4.12a e 4.12b): uma linha
// por nome, com a miniatura do chaveiro. Tocar no nome abre os ajustes só dele (fonte, contorno,
// base, argola, cores…). No alto fica o "Variar tudo", e a mesma lista serve para marcar nomes
// (copiar o visual, refazer só alguns).
// As regras ficam em visual-dos-nomes.js, cores-dos-nomes.js e variar.js.

import { el, clara, seletorDeFonte, familiaCss } from './campos.js';
import { fichaDaFonte } from '../base/fontes.js';
import { pintarNoMeio } from '../base/vista-de-cima.js';
import { JEITOS, FORMATOS } from './contornos.js';
import { chavesDosNomes, acompanharFontes, limparFontes } from './fontes-dos-nomes.js';
import { proximaCor } from './cores-dos-nomes.js';
import { FUROS, JEITOS_DO_NOME, trocarNoVisual, resumoDoVisual } from './visual-dos-nomes.js';
import { O_QUE_VARIA, ESTILOS, variarTudo, copiarVisual } from './variar.js';

const LARGURA_MINI = 92, ALTURA_MINI = 46; // px na tela
const seletor = (rotulo, lista, valor, geral) => {
  const s = el('select', { 'aria-label': rotulo }, new Option(geral, ''), ...lista.map((x) => new Option(x.nome, x.id)));
  s.value = valor || '';
  return s;
};
const icone = (d, extra = {}) => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = `<path d="${d}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`;
  for (const [k, v] of Object.entries(extra)) s.setAttribute(k, v);
  return s;
};
const ABERTO = 'M7 11V8a5 5 0 0 1 9.6-2M6 11h12v9H6z', FECHADO = 'M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z';

/**
 * aoMudar(): mudou o visual de alguém. aoContar(chave, quantos): mudou a quantidade.
 * Devolve { elemento, atualizar, definir, miniaturas, escolher, … }.
 */
export function criarVisuaisDosNomes({ aoMudar, aoContar }) {
  let itens = [], fontes = {}, cores = {}, visuais = {}, travados = new Set(), campos = [], slots = [], geral = null, vez = 0;
  let aberto = null, malhas = new Map(), modo = null, montada = '';

  // --- "Variar tudo" ---
  const caixas = O_QUE_VARIA.map((x) => { const c = el('input', { type: 'checkbox', 'data-varia': x.id }); c.checked = !x.desligado; return c; });
  const estilo = el('select', { 'aria-label': 'Estilo do sorteio', 'data-estilo-sorteio': '' }, ...ESTILOS.map((e) => new Option(e.nome, e.id)));
  const variar = el('button', { type: 'button', class: 'botao principal', 'data-variar-tudo': '' }, el('span', {}, 'Variar tudo'));
  const tirar = el('button', { type: 'button', class: 'botao discreto', 'data-tirar-visuais': '' }, 'Todos iguais');
  const sorteador = el('div', { class: 'sorteador' },
    el('div', { class: 'o-que-varia', role: 'group', 'aria-label': 'O que varia' }, ...O_QUE_VARIA.map((x, i) => el('label', { class: 'ficha' }, caixas[i], el('span', {}, x.nome)))),
    el('div', { class: 'linha-sorteio' }, el('label', { class: 'estilo-sorteio' }, el('span', {}, 'Estilo'), estilo), variar, tirar));

  // --- marcar nomes ---
  const tituloEscolha = el('strong'), todos = el('button', { type: 'button', class: 'botao', 'data-marcar-todos': '' }, 'Marcar todos');
  const confirmar = el('button', { type: 'button', class: 'botao principal', 'data-confirmar-escolha': '' }), cancelar = el('button', { type: 'button', class: 'botao discreto', 'data-cancelar-escolha': '' }, 'Cancelar');
  const escolha = el('div', { class: 'escolha-nomes', role: 'status' }, tituloEscolha, el('div', { class: 'botoes-fontes' }, todos, confirmar, cancelar));
  escolha.hidden = true;

  const linhas = el('ul', { class: 'lista-visuais' });
  const caixinha = el('input', { type: 'checkbox', 'data-placas-por-cor': '' });
  const linhaPlacas = el('label', { class: 'caixa-marcar' }, caixinha, el('span', { class: 'marca', 'aria-hidden': 'true' }), el('span', {}, 'Cada combinação na sua placa ', el('small', {}, '(cor e altura iguais ficam juntas)')));
  const elemento = el('div', { class: 'visuais-dos-nomes' }, sorteador, escolha, linhas, linhaPlacas);

  const proprio = (k) => !!(fontes[k] || cores[k] || visuais[k]);
  const resumo = (k) => [fontes[k] && fichaDaFonte(fontes[k]).nome, resumoDoVisual(visuais[k]), cores[k] && 'cores próprias'].filter(Boolean).join(' · ') || 'Igual ao geral';
  const mudou = () => { desenhar(); aoMudar(); };
  const guardar = (x) => { ({ fontes, cores, visuais } = x); };
  const sortear = (quais = null) => {
    guardar(variarTudo({ nomes: itens, receita: geral, oque: caixas.filter((c) => c.checked).map((c) => c.dataset.varia), estilo: estilo.value, vez: vez++, travados: quais ? [] : [...travados], quais, atuais: { fontes, cores, visuais }, partes: campos, slots }));
    mudou();
  };

  function pintar(canvas, chave) {
    const m = malhas.get(chave), dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = LARGURA_MINI * dpr;
    canvas.height = ALTURA_MINI * dpr;
    if (m) pintarNoMeio(canvas.getContext('2d'), m, { largura: canvas.width, altura: canvas.height, margem: 3 * dpr, escalaMaxima: 2.2 * dpr });
  }

  /** Os ajustes de um nome só. */
  function editor(x) {
    const k = x.chave, v = visuais[k] || {}, caixa = el('div', { class: 'ajustes-do-nome' });
    const campo = (rotulo, controle) => el('label', { class: 'campo-do-nome' }, el('span', {}, rotulo), controle);
    const liga = (controle, muda) => { controle.addEventListener('change', (e) => { e.stopPropagation(); muda(controle.value); mudou(); }); return controle; };
    const doVisual = (qual) => (valor) => { visuais = trocarNoVisual(visuais, k, qual, valor); };
    const fonte = seletorDeFonte(`Fonte de ${x.nome}`, fontes[k] || '');
    fonte.dataset.nomeFonte = k;
    caixa.append(campo('Fonte', liga(fonte, (id) => { const f = { ...fontes }; if (id) f[k] = id; else delete f[k]; fontes = f; })));
    if (geral.estilo !== 'mesa') {
      const lista = (qual, rotulo, opcoes) => { const s = seletor(`${rotulo} de ${x.nome}`, opcoes, v[qual], 'Igual ao geral'); s.dataset.visual = `${k}|${qual}`; return campo(rotulo, liga(s, doVisual(qual))); };
      caixa.append(lista('contorno', 'Contorno', JEITOS), lista('formato', 'Base', FORMATOS), lista('furo', 'Argola', FUROS), lista('jeitoNome', 'Nome', JEITOS_DO_NOME));
      const base = el('input', { type: 'number', min: '1.2', max: '10', step: '0.1', inputmode: 'decimal', placeholder: String(geral.base).replace('.', ','), 'data-visual': `${k}|base`, 'aria-label': `Espessura da base de ${x.nome}` });
      if (v.base) base.value = String(v.base);
      caixa.append(campo('Espessura (mm)', liga(base, doVisual('base'))));
    }
    const verso = el('input', { type: 'text', maxlength: '60', placeholder: 'Igual ao geral', 'data-visual': `${k}|verso`, 'aria-label': `Verso de ${x.nome}`, spellcheck: 'false' });
    verso.value = v.verso || '';
    caixa.append(campo('Gravado no verso', liga(verso, doVisual('verso'))));
    const conta = el('input', { type: 'number', min: '1', max: '50', step: '1', inputmode: 'numeric', value: String(x.qtd || 1), 'data-quantos-de': k, 'aria-label': `Quantos de ${x.nome}` });
    conta.addEventListener('change', (e) => { e.stopPropagation(); aoContar(k, Math.min(50, Math.max(1, Math.round(Number(conta.value)) || 1))); });
    caixa.append(campo('Quantos', conta));
    caixa.append(el('div', { class: 'cores-do-nome' }, ...campos.map((c) => {
      const propria = (cores[k] || {})[c.k], s = slots[(propria || c.geral) - 1], bolinha = el('span', { class: 'bolinha' }, String(s.n));
      bolinha.style.background = s.cor;
      bolinha.style.color = clara(s.cor) ? '#15171a' : '#ffffff';
      const b = el('button', { type: 'button', class: `slot${propria ? '' : ' da-geral'}`, 'data-cor-de': `${k}|${c.k}`, 'aria-label': `${c.curto} de ${x.nome}: ${s.nome}${propria ? '' : ' (geral)'}` }, bolinha);
      b.addEventListener('click', () => { cores = proximaCor(cores, k, c.k); mudou(); });
      return el('div', { class: 'cor-do-nome' }, b, el('span', {}, c.curto));
    })));
    const acao = (rotulo, dado, faz, classe = 'botao') => { const b = el('button', { type: 'button', class: classe, [dado]: k }, rotulo); b.addEventListener('click', faz); return b; };
    caixa.append(el('div', { class: 'botoes-fontes' },
      acao('Sortear só este', 'data-sortear-um', () => sortear([k])),
      ...(itens.length > 1 ? [acao('Copiar para outros', 'data-copiar-de', () => copiar(k))] : []),
      ...(proprio(k) ? [acao('Voltar ao geral', 'data-ao-geral', () => { guardar(copiarVisual('', [k], { fontes, cores, visuais })); mudou(); }, 'botao discreto')] : [])));
    return caixa;
  }

  function copiar(de) {
    const nome = itens.find((x) => x.chave === de).nome;
    escolher({ titulo: `Quem vai ficar igual a ${nome}?`, rotulo: 'Copiar para', fora: [de], pronto: (quais) => { guardar(copiarVisual(de, quais, { fontes, cores, visuais })); mudou(); } });
  }

  /** A lista vira uma escolha de nomes. pronto(chaves). marcados: os que já começam marcados. */
  function escolher({ titulo, rotulo, marcados = [], fora = [], pronto }) {
    modo = { titulo, rotulo, marcados: new Set(marcados), fora: new Set(fora), pronto };
    aberto = null;
    desenhar();
    elemento.scrollIntoView({ block: 'nearest' });
  }
  const sair = () => { modo = null; desenhar(); };
  confirmar.addEventListener('click', () => { const m = modo, quais = itens.map((x) => x.chave).filter((k) => m.marcados.has(k)); sair(); m.pronto(quais); });
  cancelar.addEventListener('click', sair);
  todos.addEventListener('click', () => { const l = itens.map((x) => x.chave).filter((k) => !modo.fora.has(k)); modo.marcados = new Set(l.every((k) => modo.marcados.has(k)) ? [] : l); desenhar(); });

  function desenhar() {
    const algum = itens.some((x) => proprio(x.chave));
    tirar.hidden = !algum;
    linhaPlacas.hidden = !algum;
    variar.disabled = !caixas.some((c) => c.checked);
    sorteador.hidden = !!modo;
    escolha.hidden = !modo;
    if (modo) {
      tituloEscolha.textContent = modo.titulo;
      confirmar.textContent = `${modo.rotulo} ${modo.marcados.size}`;
      confirmar.disabled = !modo.marcados.size;
    }
    const focado = document.activeElement && elemento.contains(document.activeElement) ? ['corDe', 'visual', 'nomeFonte', 'abrirNome', 'sortearUm', 'trava'].map((d) => [d, document.activeElement.dataset[d]]).find(([, v]) => v) : null;
    // as linhas ficam (as miniaturas não piscam); só o que mudou é refeito
    const assinatura = JSON.stringify([itens.map((x) => [x.chave, x.nome, x.qtd]), !!modo]);
    if (assinatura !== montada) {
      montada = assinatura;
      linhas.replaceChildren(...itens.map((x) => {
        const mini = el('canvas', { class: 'mini', 'aria-hidden': 'true' }), nome = el('strong', { class: 'nome-palavra' }, x.nome), detalhe = el('small');
        const texto = el('span', { class: 'texto-visual' }, el('span', { class: 'nome-e-conta' }, nome, ...(x.qtd > 1 ? [el('span', { class: 'conta-nome' }, `× ${x.qtd}`)] : [])), detalhe);
        const abrir = el('button', { type: 'button', class: 'abrir-visual', 'data-abrir-nome': x.chave }, mini, texto);
        abrir.addEventListener('click', () => {
          if (modo) { if (modo.fora.has(x.chave)) return; if (!modo.marcados.delete(x.chave)) modo.marcados.add(x.chave); } else aberto = aberto === x.chave ? null : x.chave;
          desenhar();
        });
        const trava = el('button', { type: 'button', class: 'botao-icone trava', 'data-trava': x.chave });
        trava.addEventListener('click', () => { if (!travados.delete(x.chave)) travados.add(x.chave); mudou(); });
        trava.hidden = !!modo;
        const li = el('li', { 'data-visual-de': x.chave }, el('div', { class: 'linha-visual' }, abrir, trava));
        pintar(mini, x.chave);
        return li;
      }));
    }
    itens.forEach((x, i) => {
      const li = linhas.children[i], k = x.chave, este = !modo && aberto === k, abrir = li.querySelector('.abrir-visual'), trava = li.querySelector('.trava'), preso = travados.has(k);
      li.querySelector('small').textContent = resumo(k);
      li.querySelector('.nome-palavra').style.fontFamily = `${familiaCss(fichaDaFonte(fontes[k] || geral.fonte))}, system-ui, sans-serif`;
      li.classList.toggle('aberto', este);
      li.classList.toggle('marcado', !!modo && modo.marcados.has(k));
      li.classList.toggle('fora', !!modo && modo.fora.has(k));
      if (modo) { abrir.removeAttribute('aria-expanded'); abrir.setAttribute('aria-pressed', String(modo.marcados.has(k))); } else { abrir.removeAttribute('aria-pressed'); abrir.setAttribute('aria-expanded', String(este)); }
      trava.replaceChildren(icone(preso ? FECHADO : ABERTO));
      trava.setAttribute('aria-pressed', String(preso));
      trava.title = preso ? 'Travado: o "Variar tudo" não muda este' : 'Travar: o "Variar tudo" não muda este';
      trava.setAttribute('aria-label', `${preso ? 'Destravar' : 'Travar'} ${x.nome}`);
      const velho = li.querySelector('.ajustes-do-nome');
      if (velho) velho.remove();
      if (este) li.append(editor(x));
    });
    if (focado) { const [d, v] = focado; for (const b of linhas.querySelectorAll('button, select, input')) if (b.dataset[d] === v) { b.focus({ preventScroll: true }); break; } }
  }

  variar.addEventListener('click', () => sortear());
  tirar.addEventListener('click', () => { fontes = {}; cores = {}; visuais = {}; mudou(); });
  // (o formulário também escuta "input" e "change": aqui o aviso é o aoMudar, uma vez só)
  for (const tipo of ['input', 'change']) elemento.addEventListener(tipo, (e) => { if (e.target !== caixinha) e.stopPropagation(); if (e.target.dataset.varia) desenhar(); });

  return {
    elemento,
    get fontes() { return fontes; },
    get cores() { return cores; },
    get visuais() { return visuais; },
    get travados() { return [...travados]; },
    get separar() { return caixinha.checked; },
    escolher,
    /** Abriu outra receita: estes são os visuais dela (a lista vem no atualizar seguinte). */
    definir(r) {
      fontes = limparFontes(r.fontesNomes);
      cores = { ...r.coresNomes };
      visuais = { ...r.visuaisNomes };
      travados = new Set(r.travados);
      caixinha.checked = Object.keys(cores).length ? r.placasPorCor : r.separarAlturas || (r.placasPorCor && !Object.keys(visuais).length);
      itens = [];
      modo = null;
    },
    /** nomes: [{ nome, texto, texto2, qtd }]. partes: [{ k, curto, geral, sobre? }], a base primeiro. */
    atualizar(nomes, partes, filamentos, receita) {
      campos = partes;
      slots = filamentos;
      geral = receita;
      if (!nomes.length) return; // apagou tudo para colar de novo: não esquece os visuais
      const chaves = chavesDosNomes(nomes.map((x) => x.texto)), antes = itens.map((x) => x.chave);
      if (itens.length) {
        fontes = acompanharFontes(antes, chaves, fontes);
        cores = acompanharFontes(antes, chaves, cores);
        visuais = acompanharFontes(antes, chaves, visuais);
        travados = new Set(Object.keys(acompanharFontes(antes, chaves, Object.fromEntries([...travados].map((k) => [k, 1])))));
      }
      itens = nomes.map((x, i) => ({ ...x, chave: chaves[i], nome: x.texto }));
      if (aberto && !chaves.includes(aberto)) aberto = null;
      desenhar();
    },
    /** Os chaveiros prontos: Map chave → malha (a miniatura de cada linha). */
    miniaturas(novas) {
      const antes = malhas;
      malhas = novas;
      for (const li of linhas.children) if (antes.get(li.dataset.visualDe) !== novas.get(li.dataset.visualDe)) pintar(li.querySelector('canvas'), li.dataset.visualDe);
    },
  };
}
