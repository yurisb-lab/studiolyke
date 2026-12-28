// "Meus arquivos" (bloco 4.9): os modelos que o Yuri comprou, com o nome trocado a cada pedido.
//
//   lista      os arquivos guardados no aparelho, e o botão de enviar
//   preparar   uma vez por arquivo: conferir as letras achadas, escrever o que está lá, escolher
//              a fonte mais parecida e guardar
//
// A tela tem a mesma "tomada" dos produtos planos (js/balcao/planos/tela.js): o app chama ativar,
// desativar e pedirPrevia. O trabalho pesado fica no trabalhador (trabalhador.js).

import { avisar } from '../../base/ui/paineis.js';
import { protegerGuardados } from '../../base/armazenamento.js';
import { FONTES, fichaDaFonte } from '../../base/fontes.js';
import { unir } from '../../base/formas2d.js';
import { el, familiaCss } from '../campos.js';
import { listarArquivos, guardarArquivo, lerArquivo, mudarArquivo, tirarArquivo, MAX_NOME_DO_ARQUIVO } from './guardar.js';
import { desenharAchado, marcarNoDesenho } from './desenho.js';

const ESPERA_MS = 450;
const SUGESTOES = 6;
const MAX_TEXTO = 40;
const fmt = (x, casas = 0) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: casas });
const COMO = { solta: 'letras soltas', saltada: 'letras saltadas', afundada: 'letras afundadas' };

export const ARQUIVOS = { id: 'arquivos', nome: 'Meus arquivos', plural: 'peças', arquivo: 'Peca' };

/** Fala com o trabalhador: um pedido por vez na fila dele, cada um com a própria resposta. */
function criarTrabalhador(progresso) {
  let w = null, n = 0;
  const esperando = new Map();
  const cair = (mensagem) => { for (const e of esperando.values()) e.falha(new Error(mensagem)); esperando.clear(); if (w) w.terminate(); w = null; };
  const ligar = () => {
    w = new Worker(new URL('./trabalhador.js', import.meta.url), { type: 'module' });
    w.onmessage = ({ data: m }) => {
      const e = esperando.get(m.pedido);
      if (!e) return;
      if (m.tipo === 'progresso') { progresso(m.fase, m.fracao); return; }
      esperando.delete(m.pedido);
      if (m.tipo === 'pronto') e.ok(m.resultado); else e.falha(new Error(m.mensagem));
    };
    w.onerror = (e) => { e.preventDefault(); cair('O processamento parou. Pode ter faltado memória: feche outras abas e tente de novo.'); };
  };
  return {
    pedir(tipo, dados) {
      if (!w) ligar();
      const pedido = ++n;
      return new Promise((ok, falha) => { esperando.set(pedido, { ok, falha }); w.postMessage({ pedido, tipo, dados }); });
    },
    /** Fecha e devolve a memória (saiu do produto, ou abriu outro arquivo no meio de uma conta). */
    fechar() { cair('Cancelado.'); },
  };
}

export function criarTelaArquivos(produto, { caixa, mostrar, vazio, progresso, limite, fotografar }) {
  const estado = {
    passo: 'lista', lista: [], calculando: false, ativa: false, resultado: null, pedido: 0,
    aberto: null, // o que está sendo preparado ou usado: { id?, nome, arquivo, nomeDoArquivo, achados, qual, texto, fontes, fonte, tela }
  };
  (window.__planos ||= {})[produto.id] = estado; // para os testes no navegador
  let form = null, inicio = null, espera = 0;
  const trabalhador = criarTrabalhador((fase, f) => progresso(`${fase}${f > 0 ? ` ${Math.round(f * 100)}%` : ''}`));
  const $ = (s) => form.querySelector(s);
  const achado = () => estado.aberto && estado.aberto.achados && estado.aberto.achados[estado.aberto.qual];
  const ocupar = (sim) => { estado.calculando = sim; form.classList.toggle('ocupado', sim); };

  // --- montar -------------------------------------------------------------------------

  function montar() {
    const voltar = () => el('button', { type: 'button', class: 'botao discreto voltar', 'data-arq': 'voltar' }, '‹ Meus arquivos');
    form = el('form', { id: `form-${produto.id}`, class: 'form-arquivos', autocomplete: 'off', novalidate: true },
      el('section', { 'data-passo': 'lista' },
        el('h2', {}, 'Meus arquivos'),
        el('label', { class: 'botao principal enviar-arquivo' }, el('span', {}, 'Enviar arquivo'), el('input', { type: 'file', name: 'arquivo', accept: '.3mf,.stl,.obj,model/3mf,model/stl', 'aria-label': 'Enviar arquivo 3MF, STL ou OBJ' })),
        el('p', { class: 'dica' }, 'Envie o modelo que você comprou (3MF, STL ou OBJ). O app acha o nome que está nele, e depois é só digitar outro.'),
        el('ul', { class: 'cartoes-arquivos' }),
        el('p', { class: 'dica' }, 'Os arquivos ficam só neste aparelho.')),
      el('section', { 'data-passo': 'preparar', hidden: true },
        voltar(),
        el('h2', {}, 'Onde está o nome'),
        el('div', { class: 'lugar-desenho' }),
        el('p', { class: 'dica', 'data-onde': true }),
        el('button', { type: 'button', class: 'botao', 'data-arq': 'outro' }, el('span', {}, 'Não é aqui: procurar em outro lugar'))),
      el('section', { 'data-passo': 'preparar', hidden: true },
        el('h2', {}, 'O que está escrito'),
        el('input', { type: 'text', name: 'atual', class: 'campo-nome', maxlength: MAX_TEXTO, spellcheck: 'false', enterkeyhint: 'done', placeholder: 'Maria', 'aria-label': 'O que está escrito no arquivo' }),
        el('p', { class: 'dica' }, 'Escreva igual ao arquivo, com as mesmas maiúsculas e acentos. É assim que o app acha a fonte.')),
      el('section', { 'data-passo': 'preparar', 'data-fontes': true, hidden: true },
        el('h2', {}, 'Fonte mais parecida'),
        el('div', { class: 'fontes parecidas', role: 'radiogroup', 'aria-label': 'Fonte mais parecida' }),
        el('label', { class: 'linha-fonte2' }, el('span', {}, 'Outra fonte'), el('select', { name: 'outraFonte' }))),
      el('section', { 'data-passo': 'preparar', hidden: true },
        el('h2', {}, 'Guardar'),
        el('input', { type: 'text', name: 'nome', class: 'campo-nome campo-linha2', maxlength: MAX_NOME_DO_ARQUIVO, enterkeyhint: 'done', 'aria-label': 'Nome para achar este arquivo depois' }),
        el('button', { type: 'button', class: 'botao principal', 'data-arq': 'guardar', disabled: true }, el('span', {}, 'Guardar arquivo'))),
      el('section', { 'data-passo': 'usar', hidden: true },
        voltar(), el('h2', { 'data-titulo': true }), el('p', { class: 'dica', 'data-resumo': true }),
        el('button', { type: 'button', class: 'botao', 'data-arq': 'refazer' }, el('span', {}, 'Escolher as letras de novo'))),
      el('ul', { class: 'avisos-chaveiro', id: `avisos-${produto.id}`, hidden: true }));
    caixa.append(form);
    form.addEventListener('submit', (e) => e.preventDefault());
    form.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.type === 'text') e.target.blur(); });
    form.addEventListener('click', (e) => { const b = e.target.closest('[data-arq], [data-abrir], [data-apagar]'); if (b && !b.disabled) clicou(b).catch(falhou); });
    form.elements.arquivo.addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) enviar(f).catch(falhou); });
    form.elements.atual.addEventListener('input', () => { clearTimeout(espera); espera = setTimeout(() => compararFontes().catch(falhou), ESPERA_MS); atualizarBotao(); });
    form.addEventListener('change', (e) => {
      if (e.target.name === 'parecida' || e.target.name === 'outraFonte') { if (e.target.value) escolherFonte(e.target.value); }
    });
  }

  function irPara(passo) {
    estado.passo = passo;
    clearTimeout(espera);
    form.querySelectorAll('[data-passo]').forEach((s) => { s.hidden = s.dataset.passo !== passo; });
    limparAvisos();
    if (caixa.parentElement) caixa.parentElement.scrollTop = 0;
  }

  function limparAvisos(lista = [], ruim = false) {
    const ul = $(`#avisos-${produto.id}`);
    ul.replaceChildren(...lista.map((t) => el('li', { class: ruim ? 'erro' : null }, t)));
    ul.hidden = !lista.length;
  }

  function falhou(e) {
    if (e && e.message === 'Cancelado.') return;
    console.warn(e);
    ocupar(false);
    if (estado.ativa) { limparAvisos([e.message], true); $(`#avisos-${produto.id}`).scrollIntoView({ block: 'nearest' }); }
  }

  async function clicou(b) {
    if (b.dataset.abrir) return abrir(b.dataset.abrir);
    if (b.dataset.apagar) return apagar(b.dataset.apagar);
    const fazer = { voltar: voltarParaLista, outro: outroLugar, guardar, refazer };
    return fazer[b.dataset.arq] ? fazer[b.dataset.arq]() : null;
  }

  // --- lista --------------------------------------------------------------------------

  async function carregarLista() {
    estado.lista = await listarArquivos();
    $('.cartoes-arquivos').replaceChildren(...estado.lista.map((f) => el('li', {},
      el('button', { type: 'button', class: 'abrir-guardado cartao-arquivo', 'data-abrir': f.id },
        f.miniatura ? el('img', { src: f.miniatura, alt: '', width: 64, height: 64, loading: 'lazy' }) : el('span', { class: 'sem-foto', 'aria-hidden': 'true' }),
        el('span', { class: 'textos' }, el('strong', {}, f.nome), el('small', {}, `Nome no arquivo: ${f.texto}`))),
      el('button', { type: 'button', class: 'botao-icone apagar-guardado', 'data-apagar': f.id, title: `Apagar "${f.nome}"`, 'aria-label': `Apagar ${f.nome}` }, '×'))));
  }

  async function voltarParaLista() {
    trabalhador.fechar(); // devolve a memória do arquivo
    ocupar(false);
    estado.aberto = null;
    estado.resultado = null;
    estado.pedido++;
    irPara('lista');
    await carregarLista();
    vazio();
  }

  async function apagar(id) {
    const f = estado.lista.find((x) => x.id === id);
    if (!f) return;
    const voltar = await tirarArquivo(id);
    await carregarLista();
    avisar(`"${f.nome}" apagado dos seus arquivos.`, 'ok', 10000, {
      rotulo: 'Desfazer',
      fazer: () => voltar().then(carregarLista).then(() => avisar(`"${f.nome}" voltou.`, 'ok', 2500), (e) => avisar(`Não consegui desfazer: ${e.message}`, 'erro', 0)),
    });
  }

  // --- preparar -----------------------------------------------------------------------

  /** Lê o arquivo e procura o texto. */
  async function enviar(arquivo, daFicha = null) {
    trabalhador.fechar();
    const pedido = ++estado.pedido;
    limparAvisos();
    ocupar(true);
    estado.resultado = null;
    vazio();
    const nomeDoArquivo = daFicha ? daFicha.nomeDoArquivo : arquivo.name;
    const r = await trabalhador.pedir('abrir', { arquivo, nome: nomeDoArquivo, procurar: true, limite: limite() });
    if (pedido !== estado.pedido) return;
    ocupar(false);
    if (!r.achados.length) throw new Error('Não achei um nome que dê para trocar neste arquivo. O app reconhece letras soltas, saltadas ou afundadas, com o topo reto. Texto em curva ou misturado com o desenho ainda não dá.');
    estado.aberto = {
      id: daFicha ? daFicha.id : null, arquivo, nomeDoArquivo, achados: r.achados, qual: 0, fontes: [], fonte: null, tela: r.tela,
      nome: daFicha ? daFicha.nome : nomeDoArquivo.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').trim(),
    };
    form.elements.atual.value = daFicha ? daFicha.texto : '';
    form.elements.nome.value = estado.aberto.nome;
    irPara('preparar');
    verOriginal();
    mostrarAchado();
    if (daFicha) await compararFontes();
  }

  function verOriginal() {
    const { tela } = estado.aberto, t = tela.caixa.max.map((x, i) => x - tela.caixa.min[i]);
    estado.resultado = { produto, tela, avisos: [], medidas: { largura: t[0], altura: t[1], espessura: t[2] }, detalhe: 'arquivo original', original: true, quem: estado.pedido };
    mostrar(estado.resultado);
  }

  function mostrarAchado() {
    const a = achado(), topo = estado.aberto.fontes[0];
    desenharAchado($('.lugar-desenho'), a, topo ? topo.giro : a.angulo, tocar);
    const n = estado.aberto.achados.length;
    $('[data-onde]').textContent = `Em azul está o que vai ser trocado (${COMO[a.tipo]}). Toque num pedaço para tirar ou pôr.`;
    $('[data-arq="outro"]').hidden = n < 2;
    atualizarBotao();
  }

  function tocar(i) {
    const a = achado();
    a.pedacos[i].marcado = !a.pedacos[i].marcado;
    estado.aberto.textoComparado = null; // a conta das fontes é outra: não guarda com a de antes
    marcarNoDesenho($('.lugar-desenho'), a);
    clearTimeout(espera);
    espera = setTimeout(() => compararFontes().catch(falhou), ESPERA_MS);
    atualizarBotao();
  }

  function outroLugar() {
    const b = estado.aberto;
    b.qual = (b.qual + 1) % b.achados.length;
    b.fontes = [];
    b.fonte = null;
    mostrarAchado();
    return compararFontes();
  }

  const textoAtual = () => form.elements.atual.value.replace(/\s+/g, ' ').trim();
  const marcados = () => achado().pedacos.filter((p) => p.marcado);

  /** Escreve o que está lá com cada fonte e mostra as mais parecidas. */
  async function compararFontes() {
    clearTimeout(espera);
    const b = estado.aberto, texto = textoAtual();
    const nada = !texto || !marcados().length;
    $('[data-fontes]').hidden = nada;
    if (nada) { b.fontes = []; b.fonte = null; atualizarBotao(); return; }
    const pedido = ++estado.pedido;
    ocupar(true);
    const lista = await trabalhador.pedir('fontes', { forma: unir(...marcados().map((p) => p.forma)), angulo: achado().angulo, texto });
    if (pedido !== estado.pedido) return;
    ocupar(false);
    const giroAntes = (b.fontes[0] || { giro: achado().angulo }).giro;
    b.fontes = lista;
    b.textoComparado = texto;
    if (lista.length && lista[0].giro !== giroAntes) mostrarAchado(); // estava de cabeça para baixo
    mostrarFontes();
    escolherFonte(lista.length ? lista[0].id : null);
    verOriginal();
    limparAvisos(!lista.length ? ['Nenhuma fonte do catálogo tem todas essas letras.']
      : lista[0].nota < 0.45 ? ['Nenhuma fonte ficou parecida. Confira se escreveu igual ao arquivo e se só o nome está em azul.'] : []);
  }

  function mostrarFontes() {
    const b = estado.aberto, texto = b.textoComparado;
    $('.parecidas').replaceChildren(...b.fontes.slice(0, SUGESTOES).map((f) => {
      const ficha = fichaDaFonte(f.id), amostra = el('span', { class: 'amostra' }, texto);
      amostra.style.fontFamily = `${familiaCss(ficha)}, system-ui, sans-serif`;
      return el('label', { class: 'fonte' }, el('input', { type: 'radio', name: 'parecida', value: f.id }), amostra, el('span', { class: 'nome-fonte' }, `${ficha.nome} · ${fmt(f.nota * 100)}% igual`));
    }));
    const resto = new Set(b.fontes.slice(SUGESTOES).map((f) => f.id));
    form.elements.outraFonte.replaceChildren(el('option', { value: '' }, 'Escolher…'), ...FONTES.filter((f) => resto.has(f.id)).map((f) => el('option', { value: f.id }, f.nome)));
  }

  function escolherFonte(id) {
    estado.aberto.fonte = id;
    form.querySelectorAll('[name="parecida"]').forEach((r) => { r.checked = r.value === id; });
    form.elements.outraFonte.value = estado.aberto.fontes.slice(SUGESTOES).some((f) => f.id === id) ? id : '';
    atualizarBotao();
  }

  function atualizarBotao() {
    const b = estado.aberto;
    $('[data-arq="guardar"]').disabled = !(b && b.fonte && textoAtual() && b.textoComparado === textoAtual() && b.achados && marcados().length);
  }

  /** A foto pequena do cartão. */
  async function miniatura() {
    try {
      const png = await fotografar(160);
      return png ? await new Promise((ok, falha) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = falha; r.readAsDataURL(new Blob([png], { type: 'image/png' })); }) : null;
    } catch { return null; }
  }

  async function guardar() {
    const b = estado.aberto, a = achado(), texto = textoAtual();
    const { id: fonte, nota, ...medida } = b.fontes.find((f) => f.id === b.fonte);
    const t = b.tela.caixa.max.map((x, i) => x - b.tela.caixa.min[i]);
    const dados = { arquivo: b.arquivo, nomeDoArquivo: b.nomeDoArquivo, achado: { ...a, pedacos: marcados() }, texto, fonte, nota, medida };
    const ficha = { nome: form.elements.nome.value, texto, tamanho: t, miniatura: await miniatura() };
    ocupar(true);
    const f = b.id ? await mudarArquivo(b.id, ficha, dados) : await guardarArquivo({ ...ficha, dados });
    ocupar(false);
    if (!f) throw new Error('Este arquivo foi apagado em outra aba. Envie de novo.');
    protegerGuardados();
    avisar(`"${f.nome}" guardado.`, 'ok', 3000);
    await abrir(f.id);
  }

  // --- usar ---------------------------------------------------------------------------

  async function abrir(id) {
    const ficha = (await listarArquivos()).find((f) => f.id === id), dados = await lerArquivo(id);
    if (!ficha || !dados) { await carregarLista(); throw new Error('Não achei este arquivo guardado.'); }
    trabalhador.fechar();
    const pedido = ++estado.pedido;
    ocupar(true);
    const r = await trabalhador.pedir('abrir', { arquivo: dados.arquivo, nome: dados.nomeDoArquivo, procurar: false, limite: limite() });
    if (pedido !== estado.pedido) return;
    ocupar(false);
    estado.aberto = { ...dados, id, nome: ficha.nome, tela: r.tela };
    irPara('usar');
    $('[data-titulo]').textContent = ficha.nome;
    $('[data-resumo]').textContent = `Nome no arquivo: ${dados.texto} · fonte ${fichaDaFonte(dados.fonte).nome}`;
    verOriginal();
    mudarArquivo(id, { usado: Date.now() }).catch(() => {});
  }

  const refazer = () => enviar(estado.aberto.arquivo, { ...estado.aberto });

  // --- vida da tela -------------------------------------------------------------------

  async function iniciar() {
    montar();
    await carregarLista();
  }

  return {
    estado,
    async ativar() {
      estado.ativa = true;
      await (inicio ||= iniciar());
      form.hidden = !estado.ativa;
      if (!estado.ativa) return;
      if (estado.resultado) mostrar(estado.resultado); else vazio();
    },
    desativar() { estado.ativa = false; if (form) form.hidden = true; },
    pedirPrevia: () => null,
    prontaParaExportar: () => false,
  };
}
