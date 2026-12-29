// A tela da bandeja do pedido (Balcão, etapa 4.12c): as bandejas com as peças de cada uma, arrastar
// de uma para outra, quantidade, editar, completar com pingentes, o mapa e os pedidos guardados.
// As contas ficam em bandeja.js e as malhas, em bandeja-gerar.js; a vista 3D é a do app.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import * as armazenamento from '../base/armazenamento.js';
import { el } from '../base/ui/campos.js';
import { avisar } from '../base/ui/paineis.js';
import { baixar, nomeSeguro } from '../base/ui/baixar.js';
import { escolherOndeGuardar, apagarComDesfazer } from '../base/ui/guardados.js';
import { comNumero } from '../base/guardados.js';
import { pintarNoMeio } from '../base/vista-de-cima.js';
import { SLOTS_AMS } from '../base/filamentos-ams.js';
import { criarAvisosDaPlaca } from './avisos-placa-tela.js';
import { alturaDaTroca, juntarNomes } from './avisos-placa.js';
import { ENFEITES } from './enfeites.js';
import { itemDoArquivo, pecasDoItem, limparArquivos } from './bandeja-gerar.js';
import * as B from './bandeja.js';

const CHAVE = 'balcao-bandeja'; // em 'preferencias': o pedido que está aberto
const PREFIXO = '__balcao-bandeja:';
const GUARDADOS_DO_BALCAO = [['__balcao:', () => 'chaveiro'], ['__balcao-plano:', (g) => g.produto]]; // peças de estoque, para completar
const ESPERA_MS = 150, MINI = [84, 46];
const pausa = () => new Promise((ok) => setTimeout(ok, 0));
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
/** "15 peças"; com kit (um item, três peças), "15 itens, 18 peças". */
export const contarItens = (itens, pecas = itens) => (itens === pecas ? plural(pecas, 'peça', 'peças') : `${plural(itens, 'item', 'itens')}, ${plural(pecas, 'peça', 'peças')}`);

/**
 * caixa: onde o formulário entra; produtos(): os produtos planos; mostrar(res), erro(texto), progresso(texto): a vista 3D;
 * editar(item): abre a peça no produto dela; configuracao(): a do Bambu; aoContar(n): quantas peças há no pedido.
 */
export function criarTelaBandeja({ caixa, produtos, mostrar, erro, progresso, editar, configuracao, aoContar }) {
  const estado = { pedido: B.pedidoVazio(), resultado: null, vez: 0, calculando: false, ativa: false, atual: null, aberto: null, itemAberto: null, guardados: [] };
  window.__bandeja = estado; // para os testes no navegador
  let prontos = new Map();
  const avisos = criarAvisosDaPlaca({ aoEscolher: (acao) => resolverAviso(acao) });

  const nome = el('input', { type: 'text', id: 'nome-pedido', class: 'campo-nome campo-linha2', maxlength: 60, placeholder: 'Ex.: Festa da Ana', enterkeyhint: 'done', spellcheck: 'false' });
  const lista = el('div', { class: 'bandejas' });
  const vazia = el('div', { class: 'bandeja-vazia' }, el('p', {}, el('strong', {}, 'Junte peças diferentes no mesmo pedido.')),
    el('p', {}, 'Abra um produto, deixe do jeito que quer e toque em "Pôr na bandeja". Depois volte aqui: as peças já ficam arrumadas, e sai um arquivo só.'));
  const arquivo = el('input', { type: 'file', accept: '.3mf,.stl,.obj', hidden: true, 'aria-label': 'Escolher um arquivo 3MF, STL ou OBJ' });
  const botao = (acao, texto, classe = '') => el('button', { type: 'button', class: `botao${classe}`, 'data-bandeja': acao }, el('span', {}, texto));
  const nova = botao('nova', '+ Nova bandeja', ' soltar-nova');
  const completar = el('section', { class: 'completar', hidden: true }, el('h2', {}, 'Completar a bandeja'),
    el('p', { class: 'dica' }, 'Aproveite o espaço que sobrou com pingentes ou peças de estoque. A impressão já ia acontecer: quase não aumenta a troca de cor.'),
    el('label', { class: 'linha-fonte2', 'data-qual': true }, el('span', {}, 'Bandeja'), el('select', { name: 'onde', 'aria-label': 'Bandeja para completar' })),
    el('label', { class: 'linha-fonte2' }, el('span', {}, 'Completar com'), el('select', { name: 'oque', 'aria-label': 'O que pôr no espaço livre' })),
    el('p', { class: 'dica', 'data-cabem': true, role: 'status' }), botao('completar', 'Completar'));
  const ulGuardados = el('ul', { class: 'lista-guardados' }), semGuardados = el('p', { class: 'dica' }, 'Nenhum pedido guardado ainda.');
  const outrosAvisos = el('ul', { class: 'avisos-chaveiro', id: 'avisos-bandeja', hidden: true });
  const form = el('form', { id: 'form-bandeja', autocomplete: 'off', novalidate: true, hidden: true },
    el('section', {}, el('h2', {}, el('label', { for: 'nome-pedido' }, 'Bandeja do pedido')), nome),
    vazia, avisos.elemento, outrosAvisos, lista,
    el('div', { class: 'botoes-bandeja' }, nova, botao('arquivo', 'Pôr meu arquivo (3MF ou STL)'), botao('mapa', 'Baixar o mapa da bandeja')), arquivo,
    completar,
    el('section', { class: 'guardados' }, el('h2', {}, 'Pedidos guardados'), botao('guardar', 'Guardar este pedido'), semGuardados, ulGuardados, botao('limpar', 'Começar outro pedido', ' discreto')));
  caixa.append(form);

  const itens = () => B.itensDoPedido(estado.pedido);
  const quantas = () => itens().reduce((s, x) => s + x.qtd, 0);
  /** A bandeja que recebe as peças novas: a última em que se mexeu. */
  const bandejaAtual = () => estado.pedido.bandejas.find((b) => b.id === estado.atual) || estado.pedido.bandejas[estado.pedido.bandejas.length - 1];

  // --- mudar o pedido ---------------------------------------------------------------

  function mudar(pedido, desfazer = '') {
    const antes = estado.pedido;
    estado.pedido = pedido;
    armazenamento.gravar('preferencias', CHAVE, pedido).catch(() => {});
    aoContar(quantas());
    desenhar();
    pedirPrevia();
    if (desfazer) avisar(desfazer, 'info', 8000, { rotulo: 'Desfazer', fazer: () => mudar(antes) });
  }

  /** Põe itens na bandeja atual. Devolve o nome dela. novos: [{ tipo, receita, qtd }]. */
  function por(novos) {
    const b = bandejaAtual(), livres = B.MAX_ITENS - b.itens.length;
    if (novos.length > livres) throw new Error(`a ${b.nome} aceita até ${B.MAX_ITENS} peças diferentes. Abra uma bandeja nova.`);
    mudar(B.porItens(estado.pedido, b.id, novos.map((x) => ({ id: B.novoId(), qtd: 1, ...x }))));
    return b.nome;
  }

  // --- desenhar a lista --------------------------------------------------------------

  function miniatura(item) {
    const c = el('canvas', { class: 'mini', width: MINI[0], height: MINI[1], 'aria-hidden': 'true' }), r = prontos.get(item.id), dpr = Math.min(3, window.devicePixelRatio || 1);
    c.width = MINI[0] * dpr; c.height = MINI[1] * dpr;
    if (r && r.pecas) {
      const n = Math.min(3, r.pecas.length), w = c.width / n;
      r.pecas.slice(0, n).forEach((p, i) => pintarNoMeio(c.getContext('2d'), p.malha, { x: i * w, largura: w, altura: c.height, margem: 3 * dpr, escalaMaxima: 2.2 * dpr }));
    }
    return c;
  }

  function linhaDoItem(item, bandeja) {
    const r = prontos.get(item.id), rotulo = r ? r.rotulo : (item.nome || (item.receita && item.receita.texto) || 'Peça'), aberto = estado.itemAberto === item.id;
    const b = (acao, texto, nomeCompleto, classe = 'botao') => el('button', { type: 'button', class: classe, [`data-${acao}`]: item.id, ...(nomeCompleto ? { 'aria-label': nomeCompleto } : {}) }, el('span', {}, texto));
    const linha = el('div', { class: 'linha-item' },
      el('span', { class: 'pegador', 'data-pegar': item.id, title: 'Arraste para outra bandeja', 'aria-hidden': 'true' }),
      el('button', { type: 'button', class: 'abrir-visual', 'data-abrir-item': item.id, 'aria-expanded': String(aberto) }, miniatura(item),
        el('span', { class: 'texto-visual' }, el('strong', { class: 'nome-palavra' }, rotulo), el('small', { class: r && r.erro ? 'com-erro' : '' }, r && r.erro ? `Não saiu: ${r.erro}` : r ? r.produto : 'Preparando…'))),
      el('span', { class: 'conta-item', role: 'group', 'aria-label': `Quantos: ${rotulo}` }, b('menos', '−', `Menos um: ${rotulo}`, 'passo'), el('input', { type: 'number', inputmode: 'numeric', min: 1, max: B.MAX_QTD, value: item.qtd, 'data-qtd': item.id, 'aria-label': `Quantos de ${rotulo}` }), b('mais', '+', `Mais um: ${rotulo}`, 'passo')));
    const li = el('li', { 'data-item': item.id, class: aberto ? 'aberto' : '' }, linha);
    if (!aberto) return li;
    const acoes = el('div', { class: 'acoes-item' });
    if (item.tipo !== 'arquivo') acoes.append(b('editar', 'Editar'));
    acoes.append(b('duplicar', 'Duplicar'), b('tirar', 'Tirar'));
    const mover = el('select', { 'data-mover': item.id, 'aria-label': `Mover ${rotulo} para` }, el('option', { value: '' }, 'Mover para…'),
      ...estado.pedido.bandejas.filter((x) => x.id !== bandeja.id).map((x) => el('option', { value: x.id }, x.nome)), el('option', { value: 'nova' }, 'Uma bandeja nova'));
    acoes.append(mover);
    if (item.cor) acoes.append(el('select', { 'data-cor-item': item.id, 'aria-label': `Cor de ${rotulo}` }, ...SLOTS_AMS.map((s) => el('option', { value: s.n, ...(s.n === item.cor ? { selected: true } : {}) }, `Cor: ${s.nome.toLowerCase()}`))));
    li.append(acoes);
    return li;
  }

  function desenhar() {
    const { bandejas } = estado.pedido, res = estado.resultado, tem = itens().length > 0;
    if (document.activeElement !== nome) nome.value = estado.pedido.nome;
    vazia.hidden = tem;
    lista.replaceChildren(...bandejas.map((b, i) => {
      const x = res && res.porBandeja[i], n = b.itens.reduce((s, y) => s + y.qtd, 0);
      const resumo = el('p', { class: 'resumo-bandeja' }, n ? [contarItens(n, x ? x.pecas : n), x && x.placas > 1 ? `ocupa ${x.placas} placas` : ''].filter(Boolean).join(', ') : 'Vazia: arraste uma peça para cá.');
      if (x) resumo.append(el('span', { class: 'cores-bandeja', role: 'img', 'aria-label': `Cores: ${x.cores.map((c) => c.nome).join(', ')}` }, ...x.cores.map((c) => { const s = el('i', { title: c.nome }); s.style.background = c.cor; return s; })));
      return el('section', { class: `bandeja${b === bandejaAtual() && bandejas.length > 1 ? ' atual' : ''}`, 'data-bandeja-id': b.id },
        el('div', { class: 'cabeca-bandeja' }, el('input', { type: 'text', value: b.nome, maxlength: 40, 'data-nome-de': b.id, 'aria-label': `Nome da bandeja ${i + 1}` }),
          bandejas.length > 1 ? el('button', { type: 'button', class: 'botao-icone apagar-guardado', 'data-tirar-bandeja': b.id, 'aria-label': `Tirar ${b.nome}`, title: 'Tirar a bandeja (as peças vão para a outra)' }, '×') : null),
        resumo, el('ul', { class: 'lista-itens' }, ...b.itens.map((y) => linhaDoItem(y, b))));
    }));
    lista.hidden = !tem && bandejas.length < 2;
    form.querySelector('[data-bandeja="mapa"]').hidden = !tem;
    form.querySelector('[data-bandeja="guardar"]').disabled = !tem;
    form.querySelector('[data-bandeja="limpar"]').hidden = !tem;
    completar.hidden = !res;
    if (res) desenharCompletar();
  }

  // --- prévia -------------------------------------------------------------------------

  let espera = 0;
  function pedirPrevia(imediato = false) {
    clearTimeout(espera);
    if (!estado.ativa) return null;
    estado.calculando = true;
    if (imediato) return refazer();
    espera = setTimeout(refazer, ESPERA_MS);
    return null;
  }

  async function refazer() {
    const vez = ++estado.vez, velho = () => vez !== estado.vez || !estado.ativa;
    try {
      const novos = new Map(), todos = itens(), lp = produtos();
      let t = performance.now();
      for (const [i, x] of todos.entries()) {
        novos.set(x.id, await pecasDoItem(x, lp));
        if (velho()) return;
        if (performance.now() - t > 60) { progresso(`Preparando ${i + 1} de ${todos.length}…`); await pausa(); t = performance.now(); if (velho()) return; }
      }
      const cfg = await configuracao().catch(() => null);
      if (velho()) return;
      prontos = novos;
      estado.resultado = B.montarPedido(estado.pedido, prontos, { cfg });
      const res = estado.resultado;
      avisos.mostrar(res ? res.analise : { cartoes: [] }, res ? res.slots : SLOTS_AMS);
      mostrarOutros(res);
      desenhar();
      if (res) mostrar({ ...res, quantos: contarItens(quantas(), res.pecas.length), bandejas: res.porBandeja.filter((b) => b.pecas).length });
      else erro(todos.length ? 'Nenhuma peça saiu: veja o aviso em cada uma.' : '');
    } catch (e) {
      console.error(e);
      if (!velho()) { estado.resultado = null; erro(`Não consegui montar a bandeja: ${e.message}`); }
    } finally {
      if (vez === estado.vez) estado.calculando = false;
    }
  }

  function mostrarOutros(res) {
    const textos = [];
    if (res) {
      const proprios = [...new Set(res.pecas.filter((p) => p.ajustes).map((p) => p.quem))];
      if (proprios.length) textos.push(`${juntarNomes(proprios)}: ${proprios.length > 1 ? 'estas peças precisam' : 'esta peça precisa'} de um ajuste de impressão só ${proprios.length > 1 ? 'delas' : 'dela'} (paredes, recheio ou sem suporte). Já vai no arquivo e não muda as outras. No Bambu Studio, não troque o perfil da peça.`);
      if (res.grandes.length) textos.push('Alguma peça é maior que a mesa da A1 (256 mm): diminua o tamanho dela.');
      if (res.placas > 36) textos.push(`São ${res.placas} placas, e o Bambu Studio abre até 36: divida o pedido em dois.`);
      for (const x of itens()) { const r = prontos.get(x.id); for (const a of (r && r.avisos) || []) if (!textos.includes(`${r.rotulo}: ${a}`)) textos.push(`${r.rotulo}: ${a}`); }
    }
    outrosAvisos.replaceChildren(...textos.slice(0, 8).map((t) => el('li', {}, t)));
    outrosAvisos.hidden = !textos.length;
  }

  function resolverAviso(acao) {
    const p = estado.pedido, novo = { separar: B.separarPorCor, 'separar-cores': B.separarEmQuatro, igualar: B.igualarBases }[acao];
    if (!novo) return null;
    mudar(novo(p, prontos), acao === 'igualar' ? 'Pronto: todas com a mesma altura.' : 'Pronto: as peças foram separadas.');
    return pedirPrevia(true);
  }

  // --- completar -----------------------------------------------------------------------

  const receitaPronta = new Map(); // valor do select → item (os guardados)
  function desenharCompletar() {
    const { onde, oque } = selects(), antes = oque.value;
    onde.closest('label').hidden = estado.pedido.bandejas.length < 2;
    onde.replaceChildren(...estado.pedido.bandejas.map((b) => el('option', { value: b.id }, b.nome)));
    const grupo = (rotulo, opcoes) => (opcoes.length ? [el('optgroup', { label: rotulo }, ...opcoes.map(([v, t]) => el('option', { value: v }, t)))] : []);
    oque.replaceChildren(...grupo('Pingentes', ENFEITES.map((e) => [`p:${e.id}`, `${e.nome}`])), ...grupo('Mais de uma peça do pedido', itens().map((x) => [`i:${x.id}`, (prontos.get(x.id) || {}).rotulo || 'Peça'])),
      ...grupo('Guardados do Balcão', [...receitaPronta].map(([k, x]) => [k, x.rotulo])));
    onde.value = bandejaAtual().id;
    oque.value = [...oque.options].some((o) => o.value === antes) ? antes : 'p:coracao';
    contarQuantas();
  }
  const selects = () => ({ onde: completar.querySelector('[name="onde"]'), oque: completar.querySelector('[name="oque"]') });
  let contagem = 0, cabem = null;

  /** O pingente na cor que mais aparece embaixo, sem passar da altura da troca: não pede troca nova. */
  function pingentePara(forma, ib) {
    const res = estado.resultado, pecas = res ? res.pecas.filter((p) => p.bandeja === ib) : [], conta = new Map();
    for (const p of pecas) { const n = p.malha.objetos[0].partes[0].extrusora, c = (res.slots[n - 1] || {}).cor; conta.set(c, (conta.get(c) || 0) + 1); }
    const cor = ([...conta].sort((a, b) => b[1] - a[1])[0] || [])[0], slot = (SLOTS_AMS.find((s) => s.cor.toUpperCase() === cor) || {}).n || 4;
    const alturas = pecas.map((p) => alturaDaTroca(p.malha)).filter((h) => h != null && h >= 1.2);
    return { tipo: 'pingente', receita: { forma, filCorpo: slot, filMiolo: slot, espessura: Math.min(2.6, ...alturas) } };
  }

  async function contarQuantas() {
    const vez = ++contagem, { onde, oque } = selects(), ib = estado.pedido.bandejas.findIndex((b) => b.id === onde.value), v = oque.value;
    const linha = completar.querySelector('[data-cabem]'), bt = completar.querySelector('[data-bandeja="completar"]');
    cabem = null;
    bt.disabled = true;
    if (ib < 0 || !v || !estado.resultado) return;
    const item = v.startsWith('p:') ? pingentePara(v.slice(2), ib) : v.startsWith('i:') ? itens().find((x) => `i:${x.id}` === v) : receitaPronta.get(v);
    const r = await pecasDoItem(item, produtos());
    if (vez !== contagem || !estado.resultado) return;
    if (r.erro) { linha.textContent = `Não consegui fazer esta peça: ${r.erro}`; return; }
    // (peça de várias partes, como o kit: conta pela maior)
    const maior = r.pecas.reduce((a, b) => (area(b.malha) > area(a.malha) ? b : a)), n = Math.floor(B.quantasCabem(estado.resultado.pecas.filter((p) => p.bandeja === ib), maior.malha, B.MAX_QTD * r.pecas.length) / r.pecas.length);
    linha.textContent = n ? `Cabem mais ${n} sem abrir outra placa.` : 'Não cabe mais nenhuma sem abrir outra placa.';
    bt.disabled = !n;
    bt.firstChild.textContent = n ? `Pôr mais ${n}` : 'Bandeja cheia';
    cabem = { item, n, onde: onde.value, rotulo: r.rotulo };
  }
  const area = (m) => { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; const P = m.posicoes; for (let i = 0; i < P.length; i += 3) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); y0 = Math.min(y0, P[i + 1]); y1 = Math.max(y1, P[i + 1]); } return (x1 - x0) * (y1 - y0); };

  function completarAgora() {
    if (!cabem || !cabem.n) return;
    const { item, n, onde, rotulo } = cabem, { rotulo: _, id, ...limpo } = item;
    mudar(B.porItens(estado.pedido, onde, [{ ...limpo, id: B.novoId(), qtd: Math.min(B.MAX_QTD, n) }]), `Pronto: mais ${n} (${rotulo}).`);
  }

  async function carregarPecasDeEstoque() {
    receitaPronta.clear();
    for (const k of await armazenamento.listar('projetos')) for (const [prefixo, tipo] of GUARDADOS_DO_BALCAO) {
      if (typeof k !== 'string' || !k.startsWith(prefixo)) continue;
      const g = await armazenamento.ler('projetos', k, null);
      if (g && g.receita && !g.lote && !g.lista) receitaPronta.set(`g:${k}`, { tipo: tipo(g), receita: { ...g.receita, pingente: g.receita.pingente && 'nenhum' }, rotulo: g.nome || g.receita.texto || 'Peça' });
    }
  }

  // --- mapa, arquivo e guardados ---------------------------------------------------------

  const nomeDoArquivo = () => (estado.pedido.nome ? `Pedido_${estado.pedido.nome}` : `Bandeja_${quantas()}_pecas`);
  async function baixarMapa() {
    await pedirPrevia(true);
    const res = estado.resultado;
    if (!res) return;
    const { desenharMapa, pngDoCanvas } = await import('./mapa.js');
    const png = await pngDoCanvas(desenharMapa(res.malha, { quem: res.pecas.flatMap((p) => p.malha.objetos.map(() => p.quem)), titulo: estado.pedido.nome })), n = nomeSeguro(`Mapa_${nomeDoArquivo()}.png`);
    baixar(png, n);
    estado.ultimoMapa = { nome: n, bytes: png.size };
    avisar(`Pronto: ${n}. Use para separar as peças depois de imprimir.`, 'ok', 6000);
  }

  async function porArquivos(arquivos) {
    for (const f of arquivos) {
      try { progresso(`Abrindo ${f.name}…`); const x = await itemDoArquivo(f); por([x]); } catch (e) { avisar(`Não consegui pôr ${f.name}: ${e.message}`, 'erro', 0); pedirPrevia(); }
    }
  }

  const nomeDoPedido = (g) => comNumero(g.pedido.nome || `Bandeja com ${plural(B.itensDoPedido(g.pedido).reduce((s, x) => s + x.qtd, 0), 'peça', 'peças')}`, g);
  const detalheDe = (g) => { const x = B.itensDoPedido(g.pedido), nomes = x.map((y) => y.nome || (y.receita && (y.receita.texto || y.receita.forma)) || 'peça'); return `${plural(g.pedido.bandejas.length, 'bandeja', 'bandejas')}: ${nomes.slice(0, 3).join(', ')}${nomes.length > 3 ? ` e mais ${nomes.length - 3}` : ''}`; };
  const identidadeDe = (g) => (g.pedido.nome || JSON.stringify(g.pedido.bandejas.map((b) => b.itens.map((x) => [x.tipo, x.receita, x.qtd])))).toLowerCase();

  async function carregarGuardados() {
    const l = [];
    for (const k of await armazenamento.listar('projetos')) if (typeof k === 'string' && k.startsWith(PREFIXO)) { const g = await armazenamento.ler('projetos', k, null); if (g && g.pedido) l.push({ ...g, chave: k, pedido: B.limparPedido(g.pedido) }); }
    estado.guardados = l.sort((a, b) => (b.alterado || 0) - (a.alterado || 0));
    ulGuardados.replaceChildren(...estado.guardados.map((g) => el('li', {}, el('button', { type: 'button', class: 'abrir-guardado', 'data-pedido': g.chave }, el('strong', {}, nomeDoPedido(g)), el('small', {}, detalheDe(g))),
      el('button', { type: 'button', class: 'botao-icone apagar-guardado', 'data-apagar-pedido': g.chave, 'aria-label': `Apagar ${nomeDoPedido(g)}`, title: `Apagar "${nomeDoPedido(g)}"` }, '×'))));
    semGuardados.hidden = l.length > 0;
  }

  async function guardar() {
    await carregarGuardados(); // (outra aba pode ter guardado)
    const g = { tipo: 'balcao-bandeja', pedido: estado.pedido }, base = `${PREFIXO}${(estado.pedido.nome || B.novoId()).toLowerCase()}`;
    const onde = await escolherOndeGuardar({ guardados: estado.guardados, base, identidade: identidadeDe(g), identidadeDe, nome: nomeDoPedido(g), detalhe: detalheDe, aberto: estado.aberto });
    if (!onde) return;
    g.copia = onde.copia;
    await armazenamento.gravar('projetos', onde.chave, { ...g, nome: nomeDoPedido(g), alterado: Date.now() });
    estado.aberto = onde.chave;
    await carregarGuardados();
    avisar(`"${nomeDoPedido(g)}" ${onde.atualiza ? 'atualizado nos guardados' : 'guardado'}.`, 'ok');
  }

  function abrirPedido(chave) {
    const g = estado.guardados.find((x) => x.chave === chave);
    if (!g) return;
    const tinha = itens().length > 0;
    estado.atual = null;
    nome.blur();
    mudar(g.pedido, tinha ? `"${nomeDoPedido(g)}" aberto no lugar do que estava na bandeja.` : '');
    estado.aberto = chave;
  }

  // --- toques -------------------------------------------------------------------------------

  function clicou(e) {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset, p = estado.pedido;
    if (d.bandeja === 'nova') novaBandeja();
    else if (d.bandeja === 'arquivo') arquivo.click();
    else if (d.bandeja === 'mapa') baixarMapa().catch((x) => avisar(`Não consegui fazer o mapa: ${x.message}`, 'erro', 0));
    else if (d.bandeja === 'completar') completarAgora();
    else if (d.bandeja === 'guardar') guardar().catch((x) => avisar(`Não consegui guardar: ${x.message}`, 'erro', 0));
    else if (d.bandeja === 'limpar') { estado.aberto = estado.atual = null; mudar(B.pedidoVazio(), 'Bandeja limpa.'); }
    else if (d.abrirItem) { estado.itemAberto = estado.itemAberto === d.abrirItem ? null : d.abrirItem; desenhar(); form.querySelector(`[data-abrir-item="${d.abrirItem}"]`).focus(); }
    else if (d.menos || d.mais) {
      const id = d.menos || d.mais, x = B.acharItem(p, id), qtd = x.qtd + (d.mais ? 1 : -1);
      if (qtd < 1) tirar(id); else if (qtd <= B.MAX_QTD) mudar(B.mudarItem(p, id, { qtd }));
      const de = form.querySelector(`[data-${d.menos ? 'menos' : 'mais'}="${id}"]`);
      if (de) de.focus();
    } else if (d.editar) editar(B.acharItem(p, d.editar));
    else if (d.duplicar) { const x = B.acharItem(p, d.duplicar); mudar(B.porItens(p, p.bandejas.find((y) => y.itens.includes(x)).id, [{ ...x, id: B.novoId() }])); }
    else if (d.tirar) tirar(d.tirar);
    else if (d.tirarBandeja) mudar(B.tirarBandeja(p, d.tirarBandeja), 'Bandeja tirada. As peças dela foram para a outra.');
    else if (d.pedido) abrirPedido(d.pedido);
    else if (d.apagarPedido) { const g = estado.guardados.find((x) => x.chave === d.apagarPedido); if (g) apagarComDesfazer({ chaves: [g.chave], nome: `"${nomeDoPedido(g)}"`, recarregar: carregarGuardados }); }
  }
  const tirar = (id) => mudar(B.tirarItem(estado.pedido, id), `${(prontos.get(id) || {}).rotulo || 'A peça'} saiu da bandeja.`);

  /** Abre uma bandeja vazia (com a peça, se veio uma). */
  function novaBandeja(id = null) {
    if (estado.pedido.bandejas.length >= B.MAX_BANDEJAS) { avisar(`O pedido aceita até ${B.MAX_BANDEJAS} bandejas.`, 'aviso'); return; }
    const b = B.novaBandeja(B.nomeLivre(estado.pedido)), p = { ...estado.pedido, bandejas: [...estado.pedido.bandejas, b] };
    estado.atual = b.id;
    mudar(id ? B.moverItem(p, id, b.id) : p);
  }
  function mover(id, para) {
    if (para === 'nova') { novaBandeja(id); return; }
    estado.atual = para;
    mudar(B.moverItem(estado.pedido, id, para));
  }

  form.addEventListener('click', clicou);
  form.addEventListener('submit', (e) => { e.preventDefault(); if (document.activeElement) document.activeElement.blur(); });
  form.addEventListener('change', (e) => {
    const t = e.target, d = t.dataset;
    if (t === arquivo) { porArquivos([...arquivo.files]); arquivo.value = ''; }
    else if (t === nome) mudar({ ...estado.pedido, nome: nome.value.trim() });
    else if (d.nomeDe) mudar({ ...estado.pedido, bandejas: estado.pedido.bandejas.map((b) => (b.id === d.nomeDe ? { ...b, nome: t.value.trim() || b.nome } : b)) });
    else if (d.mover && t.value) mover(d.mover, t.value);
    else if (d.qtd) mudar(B.mudarItem(estado.pedido, d.qtd, (x) => ({ qtd: Math.min(B.MAX_QTD, Math.max(1, Math.round(Number(t.value)) || x.qtd)) })));
    else if (d.corItem) mudar(B.mudarItem(estado.pedido, d.corItem, { cor: Number(t.value) }));
    else if (t.name === 'onde') { estado.atual = t.value; desenhar(); } else if (t.closest('.completar')) contarQuantas();
  });

  // arrastar pelo pegador (dedo ou mouse); no teclado, "Mover para…" faz o mesmo
  form.addEventListener('pointerdown', (e) => {
    const p = e.target.closest('[data-pegar]');
    if (!p || (e.pointerType === 'mouse' && e.button)) return;
    e.preventDefault();
    const id = p.dataset.pegar, li = p.closest('li'), caixaLi = li.getBoundingClientRect(), fantasma = li.querySelector('.linha-item').cloneNode(true), rola = form.closest('.formulario');
    const [cv, novo] = [li.querySelector('canvas'), fantasma.querySelector('canvas')];
    novo.getContext('2d').drawImage(cv, 0, 0);
    fantasma.className = 'linha-item fantasma';
    fantasma.style.width = `${caixaLi.width}px`;
    document.body.append(fantasma);
    li.classList.add('saindo');
    form.classList.add('arrastando');
    let alvo = null, y = e.clientY, vivo = true;
    const andar = (ev) => {
      y = ev.clientY;
      fantasma.style.transform = `translate(${caixaLi.left + ev.clientX - e.clientX}px, ${caixaLi.top + ev.clientY - e.clientY}px)`;
      const em = document.elementFromPoint(ev.clientX, ev.clientY), a = em && em.closest('.bandeja, .soltar-nova');
      if (a !== alvo) { if (alvo) alvo.classList.remove('recebe'); alvo = a; if (alvo) alvo.classList.add('recebe'); }
    };
    const rolar = () => { if (!vivo) return; const c = rola.getBoundingClientRect(); if (y < c.top + 60) rola.scrollTop -= 9; else if (y > c.bottom - 60) rola.scrollTop += 9; requestAnimationFrame(rolar); };
    const fim = (ev) => {
      vivo = false;
      for (const [t, f] of [['pointermove', andar], ['pointerup', fim], ['pointercancel', fim]]) window.removeEventListener(t, f);
      fantasma.remove();
      li.classList.remove('saindo');
      form.classList.remove('arrastando');
      if (alvo) alvo.classList.remove('recebe');
      if (ev.type !== 'pointerup' || !alvo) return;
      if (alvo.classList.contains('soltar-nova')) { novaBandeja(id); return; }
      const para = alvo.dataset.bandejaId;
      if (para !== li.closest('.bandeja').dataset.bandejaId) mover(id, para);
    };
    andar(e);
    requestAnimationFrame(rolar);
    for (const [t, f] of [['pointermove', andar], ['pointerup', fim], ['pointercancel', fim]]) window.addEventListener(t, f);
  });

  return {
    estado,
    async iniciar() {
      estado.pedido = B.limparPedido(await armazenamento.ler('preferencias', CHAVE, null).catch(() => null));
      aoContar(quantas());
      await carregarGuardados();
      await limparArquivos(new Set([estado.pedido, ...estado.guardados.map((g) => g.pedido)].flatMap(B.itensDoPedido).map((x) => x.arquivo).filter(Boolean))).catch(() => {});
    },
    ativar() {
      estado.ativa = true;
      form.hidden = false;
      desenhar();
      carregarPecasDeEstoque().then(() => { if (estado.resultado) desenharCompletar(); }).catch(() => {});
      return pedirPrevia(true);
    },
    desativar() { estado.ativa = false; form.hidden = true; },
    pedirPrevia,
    por,
    atualizar(id, muda) { mudar(B.mudarItem(estado.pedido, id, muda)); },
    resolverAviso,
    nomeDoArquivo,
    prontaParaExportar: () => estado.ativa && !!estado.resultado,
  };
}
