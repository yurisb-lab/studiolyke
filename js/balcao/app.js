// Balcão (L.Y.K.E 3D): pedidos rápidos sem mexer em malha. Etapa 4.1a: chaveiro com nome.
// Digita o nome, escolhe a fonte, o tamanho, o furo e as cores, e sai o 3MF pronto para
// o Bambu Studio (ou vai direto para a Oficina pela caixa de entrada).
// O chaveiro é pequeno (alguns milhares de triângulos): tudo roda na própria página.

import { VERSAO_BALCAO, CDN } from '../config.js';
import { registrarBiblioteca, temBiblioteca } from '../base/bibliotecas.js';
import { medirCapacidade, perfilEmUso } from '../base/capacidade.js';
import { Visualizador } from '../base/ui/visualizador.js';
import { avisar } from '../base/ui/paineis.js';
import { baixar, nomeSeguro } from '../base/ui/baixar.js';
import * as armazenamento from '../base/armazenamento.js';
import { guardarNaCaixa, endereco } from '../base/caixa-entrada.js';
import { caixaDaMalha } from '../base/malha.js';
import { aparenciaDasPartes, faixasDasPartes } from '../base/projeto.js';
import { FONTES, carregarFonte, fichaDaFonte } from '../base/fontes.js';
import { gerarChaveiro, normalizar, ErroChaveiro } from './chaveiro.js';
import { CHAVEIRO_PADRAO, SLOTS } from './padroes.js';

const $ = (id) => document.getElementById(id);
const fmt = (x, casas = 1) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: casas });
const CHAVE_ULTIMO = 'balcao-chaveiro'; // em 'preferencias': o último chaveiro (volta igual ao reabrir)
const ESPERA_MS = 120; // espera o dedo parar de digitar antes de refazer

const estado = {
  visualizador: null,
  receita: normalizar(CHAVEIRO_PADRAO),
  resultado: null, // { malha, medidas, avisos, receita }
  pedido: 0, // número do pedido de prévia (o último vence)
  ocupado: false,
  larguraMostrada: 0,
};

// para os testes no navegador
window.__balcao = estado;

/** Bibliotecas do CDN (versão fixa): fontes, contornos e a tampa. */
async function carregarBibliotecas() {
  const [opentype, clipper, earcut] = await Promise.all([import(CDN.opentype), import(CDN.clipper), import(CDN.earcut)]);
  if (!temBiblioteca('opentype')) registrarBiblioteca('opentype', opentype.default || opentype);
  if (!temBiblioteca('clipper')) registrarBiblioteca('clipper', clipper);
  if (!temBiblioteca('earcut')) registrarBiblioteca('earcut', earcut.default);
}

// --- formulário -----------------------------------------------------------------

const familiaCss = (f) => `"L ${f.arquivo.replace(/-[^-]*\.ttf$/, '')}"`;

function montarFontes() {
  const caixa = $('fontes');
  caixa.replaceChildren();
  for (const f of FONTES) {
    const l = document.createElement('label');
    l.className = 'fonte';
    l.title = `${f.nome} (${f.licenca})`;
    const r = document.createElement('input');
    r.type = 'radio';
    r.name = 'fonte';
    r.value = f.id;
    const amostra = document.createElement('span');
    amostra.className = 'amostra';
    amostra.style.fontFamily = `${familiaCss(f)}, system-ui, sans-serif`;
    const nome = document.createElement('span');
    nome.className = 'nome-fonte';
    nome.textContent = f.nome;
    l.append(r, amostra, nome);
    caixa.append(l);
  }
}

function montarSlots(id, nomeCampo) {
  const caixa = $(id);
  caixa.replaceChildren();
  for (const s of SLOTS) {
    const l = document.createElement('label');
    l.className = 'slot';
    l.title = `Filamento ${s.n}: ${s.nome}`;
    const r = document.createElement('input');
    r.type = 'radio';
    r.name = nomeCampo;
    r.value = String(s.n);
    r.setAttribute('aria-label', `Filamento ${s.n}, ${s.nome}`);
    const b = document.createElement('span');
    b.className = 'bolinha';
    b.style.background = s.cor;
    b.style.color = clara(s.cor) ? '#15171a' : '#ffffff';
    b.textContent = String(s.n);
    l.append(r, b);
    caixa.append(l);
  }
}

function clara(cor) {
  const n = parseInt(cor.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150;
}

/** Põe a receita nos campos. */
function preencher(r) {
  const f = $('form-chaveiro');
  f.elements.texto.value = r.texto;
  for (const k of ['altura', 'largura', 'diametroFuro', 'borda', 'base', 'relevo', 'espacamento', 'anel']) f.elements[k].value = String(r[k]);
  for (const [nome, valor] of [['fonte', r.fonte], ['medida', r.medida], ['furo', r.furo], ['filBase', String(r.filBase)], ['filLetras', String(r.filLetras)]]) {
    const el = f.querySelector(`input[name="${nome}"][value="${valor}"]`);
    if (el) el.checked = true;
  }
  atualizarCampos();
}

/** Lê a receita dos campos (campo vazio ou errado = o valor de antes). */
function lerCampos() {
  const f = $('form-chaveiro');
  const r = { ...estado.receita };
  r.texto = f.elements.texto.value;
  for (const k of ['altura', 'largura', 'diametroFuro', 'borda', 'base', 'relevo', 'espacamento', 'anel']) {
    const v = f.elements[k].value;
    if (v !== '' && Number.isFinite(Number(v))) r[k] = Number(v);
  }
  const marcado = (nome) => { const el = f.querySelector(`input[name="${nome}"]:checked`); return el ? el.value : null; };
  r.fonte = marcado('fonte') || r.fonte;
  r.medida = marcado('medida') || r.medida;
  r.furo = marcado('furo') || r.furo;
  r.filBase = Number(marcado('filBase')) || r.filBase;
  r.filLetras = Number(marcado('filLetras')) || r.filLetras;
  return normalizar(r);
}

/** Mostra só o que vale para as escolhas feitas (altura ou comprimento; furo). */
function atualizarCampos() {
  const f = $('form-chaveiro');
  const medida = (f.querySelector('input[name="medida"]:checked') || {}).value;
  $('linha-altura').hidden = medida === 'largura';
  $('linha-largura').hidden = medida !== 'largura';
  const furo = (f.querySelector('input[name="furo"]:checked') || {}).value;
  $('linha-furo').hidden = furo === 'nenhum';
  const texto = f.elements.texto.value.trim();
  document.querySelectorAll('.fonte').forEach((l) => {
    const ficha = fichaDaFonte(l.querySelector('input').value);
    l.querySelector('.amostra').textContent = texto || ficha.nome;
  });
}

// --- prévia ---------------------------------------------------------------------

let espera = 0;
function pedirPrevia(imediato = false) {
  clearTimeout(espera);
  estado.calculando = true; // fica true até a prévia do último pedido sair (os testes esperam por isso)
  if (imediato) return refazer();
  espera = setTimeout(refazer, ESPERA_MS);
  return null;
}

async function refazer() {
  const pedido = ++estado.pedido;
  try {
    await refazerAgora(pedido);
  } finally {
    if (pedido === estado.pedido) estado.calculando = false;
  }
}

async function refazerAgora(pedido) {
  const receita = lerCampos();
  estado.receita = receita;
  armazenamento.gravar('preferencias', CHAVE_ULTIMO, receita).catch(() => {});
  let fonte;
  try {
    fonte = await carregarFonte(receita.fonte);
  } catch (e) {
    if (pedido === estado.pedido) mostrarErro(`${e.message} Confira a internet e tente de novo.`);
    return;
  }
  if (pedido !== estado.pedido) return; // chegou um pedido mais novo enquanto a fonte baixava
  let r;
  try {
    r = gerarChaveiro(receita, fonte);
  } catch (e) {
    if (!(e instanceof ErroChaveiro)) console.error(e);
    mostrarErro(e instanceof ErroChaveiro ? e.message : `Não consegui montar o chaveiro: ${e.message}`);
    return;
  }
  estado.resultado = r;
  mostrar(r);
}

function mostrar(r) {
  const v = estado.visualizador;
  const caixa = caixaDaMalha(r.malha);
  v.mostrar({ posicoes: r.malha.posicoes, indices: r.malha.indices }, caixa, {
    faixas: faixasDasPartes(r.malha),
    partes: aparenciaDasPartes(r.malha),
  });
  // o nome cresceu ou encolheu bastante: enquadra de novo
  const w = r.medidas.largura;
  if (!estado.larguraMostrada || w > estado.larguraMostrada * 1.25 || w < estado.larguraMostrada * 0.7) {
    v.enquadrar('iso');
    estado.larguraMostrada = w;
  }
  const m = r.medidas;
  const cor = (n) => SLOTS[n - 1].nome.toLowerCase();
  $('medidas').innerHTML = `<strong>${fmt(m.largura)} × ${fmt(m.altura)} × ${fmt(m.espessura)} mm</strong> · letras de ${fmt(m.alturaLetra)} mm · base ${cor(r.receita.filBase)}, letras ${cor(r.receita.filLetras)}`;
  $('medidas').dataset.largura = m.largura.toFixed(2);
  mostrarAvisos(r.avisos, r.receita.filBase === r.receita.filLetras ? ['Base e letras no mesmo filamento: o nome não vai aparecer em outra cor.'] : []);
  ligarBotoes(true);
}

function mostrarAvisos(avisos, extras = [], erro = null) {
  const lista = $('avisos-chaveiro');
  lista.replaceChildren();
  const itens = [...(erro ? [[erro, 'erro']] : []), ...[...avisos, ...extras].map((a) => [a, ''])];
  for (const [t, c] of itens) {
    const li = document.createElement('li');
    li.textContent = t;
    if (c) li.className = c;
    lista.append(li);
  }
  lista.hidden = !itens.length;
}

function mostrarErro(texto) {
  estado.resultado = null;
  mostrarAvisos([], [], texto);
  $('medidas').textContent = 'Sem prévia';
  ligarBotoes(false);
}

function ligarBotoes(sim) {
  document.querySelectorAll('[data-acao="exportar"], [data-acao="oficina"]').forEach((b) => { b.disabled = !sim || estado.ocupado; });
}

// --- exportar -------------------------------------------------------------------

let modeloProjeto = null;
async function configuracaoDaA1() {
  if (!modeloProjeto) {
    const resp = await fetch('assets/presets/projeto-a1.json');
    if (!resp.ok) throw new Error('Não achei a configuração da A1.');
    modeloProjeto = await resp.json();
  }
  return modeloProjeto;
}

/** O 3MF do chaveiro na tela: { blob, nome }. */
async function gerar3mf() {
  await pedirPrevia(true);
  const r = estado.resultado;
  if (!r) throw new Error('O chaveiro ainda não está pronto.');
  const { gravar3mf } = await import('../base/io/3mf-gravar.js');
  let miniatura = null;
  try {
    const png = await estado.visualizador.capturarMiniatura(512);
    miniatura = png || null;
  } catch { /* sem miniatura */ }
  const g = await gravar3mf(r.malha, { miniatura, modeloProjeto: await configuracaoDaA1() });
  return { blob: new Blob(g.pedacos, { type: 'model/3mf' }), nome: nomeSeguro(`Chaveiro_${r.receita.texto.trim()}.3mf`) };
}

async function exportar() {
  if (estado.ocupado) return;
  estado.ocupado = true;
  ligarBotoes(false);
  try {
    const { blob, nome } = await gerar3mf();
    baixar(blob, nome);
    estado.ultimaExportacao = { nome, bytes: blob.size };
    avisar(`Pronto: ${nome}. Abra no Bambu Studio.`, 'ok', 7000);
  } catch (e) {
    console.error(e);
    avisar(`Não consegui exportar: ${e.message}`, 'erro', 0);
  } finally {
    estado.ocupado = false;
    ligarBotoes(!!estado.resultado);
  }
}

async function abrirNaOficina() {
  if (estado.ocupado) return;
  estado.ocupado = true;
  ligarBotoes(false);
  try {
    const { blob, nome } = await gerar3mf();
    const id = await guardarNaCaixa({ nome, dados: blob, destino: 'oficina', origem: 'balcao', tipo: 'model/3mf' });
    location.href = endereco('oficina', id);
  } catch (e) {
    console.error(e);
    avisar(`Não consegui mandar para a Oficina: ${e.message}`, 'erro', 0);
    estado.ocupado = false;
    ligarBotoes(!!estado.resultado);
  }
}

// --- início ---------------------------------------------------------------------

async function iniciar() {
  document.querySelectorAll('[data-versao]').forEach((el) => { el.textContent = VERSAO_BALCAO; });
  montarFontes();
  montarSlots('slots-base', 'filBase');
  montarSlots('slots-letras', 'filLetras');
  const guardada = await armazenamento.ler('preferencias', CHAVE_ULTIMO, null).catch(() => null);
  estado.receita = normalizar(guardada || CHAVEIRO_PADRAO);
  preencher(estado.receita);

  const perfil = perfilEmUso(medirCapacidade(), 'auto');
  estado.visualizador = new Visualizador($('area-3d'), perfil);

  const form = $('form-chaveiro');
  form.addEventListener('input', () => { atualizarCampos(); pedirPrevia(); });
  form.addEventListener('change', () => { atualizarCampos(); pedirPrevia(); });
  form.addEventListener('submit', (e) => { e.preventDefault(); pedirPrevia(true); });
  $('campo-texto').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.currentTarget.blur(); });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-acao]');
    if (!b || b.disabled) return;
    const acao = b.dataset.acao;
    if (acao === 'exportar') exportar();
    else if (acao === 'oficina') abrirNaOficina();
    else if (acao === 'enquadrar') estado.visualizador.enquadrar('iso', { animar: true });
    else if (acao === 'padrao') {
      estado.receita = normalizar({ ...CHAVEIRO_PADRAO, texto: estado.receita.texto });
      preencher(estado.receita);
      pedirPrevia(true);
    }
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e') { e.preventDefault(); exportar(); }
  });

  await carregarBibliotecas();
  await pedirPrevia(true);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Service worker não registrado:', e));
  }
  document.documentElement.dataset.pronto = 'sim';
}

iniciar().catch((e) => {
  console.error(e);
  const el = $('erro-inicio');
  el.textContent = `Não consegui abrir o Balcão: ${e.message}. Confira a internet (na primeira vez as bibliotecas vêm de fora) e recarregue a página.`;
  el.hidden = false;
  $('medidas').hidden = true;
  document.documentElement.dataset.pronto = 'sim';
});
