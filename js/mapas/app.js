// Mapas (L.Y.K.E 3D): escolher um lugar no mapa e gerar o relevo para imprimir.
// Bloco M1 (relevo): M1a escolher o lugar (busca, moldura quadrada, retangular ou
// redonda, tamanho da área e da peça); M1b gerar o relevo (baixar as alturas, montar a
// peça fechada, exagero, base e nível da água, prévia 3D); M1c exportar o 3MF, abrir na
// Oficina, formato "contorno do município", cor e guardados.
// O mapa abre leve: o 3D (three.js) só carrega quando o primeiro relevo é gerado.

import { VERSAO_MAPAS, CDN } from '../config.js';
import * as armazenamento from '../base/armazenamento.js';
import { iniciarTema } from '../base/tema.js';
import { avisar } from '../base/ui/paineis.js';
import { criarMapa } from './mapa.js';
import { buscarLugar } from './busca.js';
import { textoDistancia, areaNoMundo, poligonosDe, geojsonDe } from './geo.js';
import { RELEVO_PADRAO, normalizar, proporcaoDe, medidasDaPeca, SLOTS, CELULAS_TELA, CELULAS_TELA_LEVE, PASSO_EXPORTAR } from './padroes.js';
import { guardarNaCaixa, endereco } from '../base/caixa-entrada.js';
import { baixar, nomeSeguro } from '../base/ui/baixar.js';
import { baixarRelevo } from './terreno.js';
import { gerarRelevo, ErroRelevo } from './relevo.js';
import { medirCapacidade, perfilEmUso } from '../base/capacidade.js';
import { caixaDaMalha } from '../base/malha.js';
import { aparenciaDasPartes, faixasDasPartes } from '../base/projeto.js';

const $ = (id) => document.getElementById(id);
const fmt = (x, casas = 1) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: casas });
const CHAVE_ULTIMO = 'mapas-relevo'; // em 'preferencias': a última área e peça (volta igual ao reabrir)
const CHAVE_DADOS = 'mapas-dados'; // em 'preferencias': as alturas da última área baixada (abre sem internet)
const ESPERA_MS = 150; // espera o dedo parar antes de refazer o relevo
const PREFIXO_GUARDADO = '__mapas:'; // em 'projetos': receita do relevo guardado
const PREFIXO_DADOS = '__mapas-dados:'; // em 'projetos': as alturas dele (lidas só ao abrir)
const NOMES_FORMATO = { quadrado: 'quadrado', retangulo: 'retângulo', circulo: 'círculo', municipio: 'contorno' };
const ROTULOS_LARGURA = { quadrado: 'Lado da peça', retangulo: 'Largura da peça', circulo: 'Diâmetro da peça', municipio: 'Maior lado da peça' };

const estado = {
  receita: normalizar(RELEVO_PADRAO),
  mapa: null,
  resultados: [],
  buscando: false,
  // M1b
  dados: null, // alturas da área baixada (terreno.js), com .chave = a área
  resultado: null, // { malha, medidas, avisos, info, receita } da prévia
  visualizador: null,
  perfil: null,
  vista: 'mapa', // 'mapa' | 'relevo'
  baixando: false,
  progresso: null, // [feitos, total] enquanto baixa
  calculando: false,
  pedido: 0,
  // M1c
  ocupado: false, // exportando ou mandando para a Oficina
  guardados: [],
  ultimaExportacao: null,
};

// para os testes no navegador
window.__mapas = estado;

// --- receita e campos -----------------------------------------------------------

function gravarReceita() {
  armazenamento.gravar('preferencias', CHAVE_ULTIMO, estado.receita).catch(() => {});
}

/** Identidade da área (centro, largura e proporção): as alturas só valem para ela. */
export function chaveArea(r) {
  return `${r.centro[0].toFixed(6)},${r.centro[1].toFixed(6)},${Math.round(r.larguraArea)},${proporcaoDe(r).toFixed(4)}`;
}
const dadosValem = () => !!(estado.dados && estado.dados.chave === chaveArea(estado.receita));

/** Põe a receita nos campos. */
function preencher(r) {
  const f = $('form-relevo');
  f.elements.largura.value = String(r.largura);
  f.elements.profundidade.value = String(r.profundidade);
  f.elements.larguraAreaKm.value = String(Math.round(r.larguraArea / 100) / 10);
  for (const k of ['exagero', 'base', 'nivelAgua']) f.elements[k].value = String(r[k]);
  const el = f.querySelector(`input[name="formato"][value="${r.formato}"]`);
  if (el) el.checked = true;
  const fil = f.querySelector(`input[name="filamento"][value="${r.filamento}"]`);
  if (fil) fil.checked = true;
  atualizarCampos();
}

/** Lê os campos da peça (a área vem do mapa). */
function lerCampos() {
  const f = $('form-relevo');
  const r = { ...estado.receita };
  for (const k of ['largura', 'profundidade', 'exagero', 'base', 'nivelAgua']) {
    const v = f.elements[k].value;
    if (v !== '' && Number.isFinite(Number(v))) r[k] = Number(v);
  }
  const marcado = f.querySelector('input[name="formato"]:checked');
  if (marcado) r.formato = marcado.value;
  const fil = f.querySelector('input[name="filamento"]:checked');
  if (fil) r.filamento = Number(fil.value);
  return normalizar(r);
}

function atualizarCampos() {
  const f = $('form-relevo');
  const formato = (f.querySelector('input[name="formato"]:checked') || {}).value || 'quadrado';
  $('linha-profundidade').hidden = formato !== 'retangulo';
  $('rotulo-largura').textContent = ROTULOS_LARGURA[formato];
  const m = estado.receita.municipio;
  const radio = f.querySelector('input[name="formato"][value="municipio"]');
  radio.disabled = !m;
  $('segmento-municipio').title = m ? `Contorno de ${m.nome}` : 'Busque uma cidade para usar o contorno dela';
  $('dica-contorno').hidden = !!m && formato !== 'municipio';
  $('dica-contorno').textContent = formato === 'municipio' && m
    ? `A peça tem o contorno de ${m.nome}. A área é o município inteiro (o mapa fica parado).`
    : m ? '' : 'Contorno: busque uma cidade (ex.: "Maranguape") e a peça sai no formato do município.';
  f.elements.larguraAreaKm.disabled = formato === 'municipio';
}

/** Os botões de filamento (slots do AMS). */
function montarSlots() {
  const caixa = $('slots-cor');
  caixa.replaceChildren();
  for (const s of SLOTS) {
    const l = document.createElement('label');
    l.className = 'slot';
    l.title = `Filamento ${s.n}: ${s.nome}`;
    const r = document.createElement('input');
    r.type = 'radio';
    r.name = 'filamento';
    r.value = String(s.n);
    r.setAttribute('aria-label', `Filamento ${s.n}, ${s.nome}`);
    const b = document.createElement('span');
    b.className = 'bolinha';
    b.style.background = s.cor;
    const n = parseInt(s.cor.slice(1), 16);
    b.style.color = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150 ? '#15171a' : '#ffffff';
    b.textContent = String(s.n);
    l.append(r, b);
    caixa.append(l);
  }
}

/** Rótulo do mapa, o lugar e a escala. */
function mostrarMedidas(area = { centro: estado.receita.centro, larguraArea: estado.receita.larguraArea }) {
  const r = estado.receita;
  if (r.formato === 'municipio') area = { centro: r.centro, larguraArea: r.larguraArea };
  const p = proporcaoDe(r);
  const largM = area.larguraArea, profM = largM / p;
  const [pecaL, pecaP] = medidasDaPeca(r);
  const areaTxt = r.formato === 'circulo' ? `círculo de ${textoDistancia(largM)}`
    : r.formato === 'municipio' ? `${r.municipio.nome}, ${textoDistancia(largM)} × ${textoDistancia(profM)}`
    : `${textoDistancia(largM)} × ${textoDistancia(profM)}`;
  const pecaTxt = r.formato === 'circulo' ? `Ø ${fmt(pecaL, 0)} mm` : `${fmt(pecaL, 0)} × ${fmt(pecaP, 0)} mm`;
  $('medidas').innerHTML = `Área: <strong>${areaTxt}</strong> · peça de <strong>${pecaTxt}</strong>`;
  const mPorMm = largM / pecaL; // pecaL é sempre a largura (leste–oeste) da peça
  $('escala').textContent = `Escala: 1 mm na peça = ${textoDistancia(mPorMm)} no chão (1 : ${fmt(Math.round(mPorMm * 1000), 0)}).`;
  const f = $('form-relevo');
  if (document.activeElement !== f.elements.larguraAreaKm) f.elements.larguraAreaKm.value = String(Math.round(largM / 100) / 10);
}

function mostrarLugar() {
  const el = $('lugar-atual');
  const nome = estado.receita.lugar;
  el.replaceChildren();
  if (!nome) return;
  el.append('No mapa: ');
  const s = document.createElement('strong');
  s.textContent = nome;
  el.append(s);
}

/** A área mudou no mapa (o Yuri arrastou ou deu zoom). */
function areaMudou(area) {
  if (estado.receita.formato === 'municipio') return; // a área é a do contorno
  estado.receita = normalizar({ ...estado.receita, centro: area.centro, larguraArea: area.larguraArea });
  mostrarMedidas(area);
  gravarReceita();
  mostrarAvisoArea();
}

/** Mudou o formato ou o tamanho da peça. */
function pecaMudou() {
  const antes = estado.receita;
  estado.receita = lerCampos();
  const r = estado.receita;
  if (r.formato !== antes.formato || proporcaoDe(r) !== proporcaoDe(antes)) mostrarFormatoNoMapa();
  mostrarMedidas(estado.mapa.area());
  gravarReceita();
  mostrarAvisoArea();
  if (dadosValem()) pedirPrevia();
}

/** A moldura do formato e, no contorno, o município desenhado com o mapa parado. */
function mostrarFormatoNoMapa() {
  if (estado.vista !== 'mapa') trocarVista('mapa'); // o mapa escondido não tem tamanho: mostra antes de mexer
  const r = estado.receita;
  const mapa = estado.mapa;
  if (r.formato === 'municipio') {
    mapa.travar(true);
    mapa.mostrarContorno(geojsonDe(r.municipio.poligonos));
    mapa.definirMoldura('municipio', proporcaoDe(r));
    mapa.irPara(r.centro, r.larguraArea);
  } else {
    mapa.travar(false);
    mapa.mostrarContorno(null);
    mapa.definirMoldura(r.formato, proporcaoDe(r));
  }
}

/** Mudou o exagero, a base ou o nível da água: só refaz a peça (as alturas são as mesmas). */
function ajusteMudou() {
  estado.receita = lerCampos();
  gravarReceita();
  if (dadosValem()) pedirPrevia();
}

/** O Yuri digitou a largura da área em km: o mapa dá o zoom certo. */
function larguraAreaDigitada() {
  const v = Number($('form-relevo').elements.larguraAreaKm.value);
  if (!(v > 0)) return;
  const r = normalizar({ ...estado.receita, larguraArea: v * 1000 });
  estado.mapa.irPara(r.centro, r.larguraArea);
  areaMudou(estado.mapa.area());
}

// --- busca ----------------------------------------------------------------------

async function buscar() {
  const texto = $('campo-busca').value.trim();
  if (!texto || estado.buscando) return;
  estado.buscando = true;
  $('botao-buscar').disabled = true;
  const lista = $('resultados');
  lista.replaceChildren();
  try {
    estado.resultados = await buscarLugar(texto, { contorno: true });
    if (!estado.resultados.length) {
      avisar(`Não achei "${texto}". Tente outro nome ou junte a cidade (ex.: "Pico da Rajada, Maranguape").`, 'aviso', 7000);
    } else if (estado.resultados.length === 1) {
      escolherResultado(0);
    } else {
      mostrarResultados();
    }
  } catch (e) {
    avisar(e.message, 'erro', 7000);
  } finally {
    estado.buscando = false;
    $('botao-buscar').disabled = false;
  }
}

function mostrarResultados() {
  const lista = $('resultados');
  lista.replaceChildren();
  estado.resultados.forEach((r, i) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.resultado = String(i);
    const n = document.createElement('strong');
    n.textContent = r.nome;
    const d = document.createElement('small');
    d.textContent = r.detalhe;
    b.append(n, d);
    li.append(b);
    lista.append(li);
  });
}

function escolherResultado(i) {
  const r = estado.resultados[i];
  if (!r) return;
  $('resultados').replaceChildren();
  if (estado.vista !== 'mapa') trocarVista('mapa');
  const poligonos = r.contorno ? poligonosDe(r.contorno) : null;
  const formatoAntes = estado.receita.formato;
  estado.receita = normalizar({ ...estado.receita, lugar: r.nome, municipio: poligonos ? { nome: r.nome, poligonos } : null });
  preencher(estado.receita);
  mostrarLugar();
  if (estado.receita.formato === 'municipio' || formatoAntes === 'municipio') {
    // no contorno, a área é o município novo; sem contorno, volta para o quadrado
    mostrarFormatoNoMapa();
    if (estado.receita.formato === 'municipio') {
      mostrarMedidas();
      gravarReceita();
      mostrarAvisoArea();
      $('campo-busca').blur();
      return;
    }
  }
  let area;
  if (r.limites && (r.limites.norte - r.limites.sul) > 1e-4) area = estado.mapa.irParaLimites(r.limites, { animar: false });
  else { estado.mapa.irPara(r.centro, 3000); area = estado.mapa.area(); }
  areaMudou(area);
  $('campo-busca').blur();
}

// --- relevo (M1b) ------------------------------------------------------------------

function ligarBotoes() {
  document.querySelectorAll('[data-acao="gerar"]').forEach((b) => {
    b.disabled = estado.baixando || estado.ocupado;
    const curto = b.dataset.curto;
    const [feitos, total] = estado.progresso || [0, 0];
    b.querySelector('span').textContent = estado.baixando ? (curto ? `${feitos} / ${total}` : `Baixando… ${feitos} de ${total}`) : (curto || 'Gerar relevo');
  });
  const pronto = !!estado.resultado && dadosValem() && !estado.ocupado && !estado.baixando;
  document.querySelectorAll('[data-acao="exportar"], [data-acao="oficina"]').forEach((b) => { b.disabled = !pronto; });
  // o botão azul é o próximo passo: gerar antes, exportar depois
  document.querySelectorAll('[data-acao="gerar"]:not(.botao-gerar)').forEach((b) => b.classList.toggle('principal', !pronto));
  document.querySelectorAll('[data-acao="exportar"]').forEach((b) => b.classList.toggle('principal', pronto || estado.ocupado));
  const radio = document.querySelector('input[name="vista"][value="relevo"]');
  radio.disabled = !estado.resultado;
}

function mostrarAvisoArea() {
  if (estado.mapa) ligarBotoes();
  $('aviso-area').hidden = !(estado.vista === 'relevo' && estado.resultado && !dadosValem());
}

async function trocarVista(vista) {
  if (vista === 'relevo' && !estado.resultado) vista = 'mapa';
  estado.vista = vista;
  const relevo = vista === 'relevo';
  $('area-mapa').hidden = relevo;
  $('area-3d').hidden = !relevo;
  const r = document.querySelector(`input[name="vista"][value="${vista}"]`);
  if (r) r.checked = true;
  if (!relevo) estado.mapa.mapa.invalidateSize({ animate: false });
  if (relevo && estado.visualizador) estado.visualizador.redimensionar();
  mostrarAvisoArea();
}

/** "Gerar relevo": baixa as alturas (se a área mudou) e monta a peça. */
async function gerar() {
  if (estado.baixando) return;
  if (!dadosValem()) {
    const r = estado.receita;
    const area = areaNoMundo(r.centro, r.larguraArea, proporcaoDe(r));
    estado.baixando = true;
    estado.progresso = [0, 0];
    $('palco').classList.add('gerando');
    ligarBotoes();
    try {
      const dados = await baixarRelevo(area, {
        aoProgresso: (feitos, total) => {
          estado.progresso = [feitos, total];
          ligarBotoes();
          $('medidas').textContent = `Baixando as alturas… ${feitos} de ${total}`;
        },
      });
      dados.chave = chaveArea(r);
      dados.lugar = r.lugar;
      estado.dados = dados;
      armazenamento.gravar('preferencias', CHAVE_DADOS, dados).catch((e) => console.warn('Alturas não guardadas:', e));
    } catch (e) {
      console.warn('Relevo não baixado:', e);
      avisar(`Não consegui baixar o relevo: ${e.message}`, 'erro', 0);
      return;
    } finally {
      estado.baixando = false;
      estado.progresso = null;
      $('palco').classList.remove('gerando');
      mostrarMedidas(estado.mapa.area());
      ligarBotoes();
    }
  }
  await pedirPrevia(true);
  if (estado.resultado) await trocarVista('relevo');
}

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

/** Passo da malha da prévia (mm): mais leve que a da exportação. */
function passoDaTela(r) {
  const lado = Math.max(r.largura, r.formato === 'retangulo' ? r.profundidade : r.largura);
  const celulas = estado.perfil && estado.perfil.modoLeve ? CELULAS_TELA_LEVE : CELULAS_TELA;
  return Math.max(PASSO_EXPORTAR, lado / celulas);
}

async function refazerAgora(pedido) {
  if (!dadosValem()) return;
  const receita = lerCampos();
  let res;
  try {
    res = gerarRelevo(receita, estado.dados, { passo: passoDaTela(receita) });
  } catch (e) {
    if (!(e instanceof ErroRelevo)) console.error(e);
    mostrarAvisos([], e instanceof ErroRelevo ? e.message : `Não consegui montar o relevo: ${e.message}`);
    return;
  }
  if (pedido !== estado.pedido) return;
  if (!estado.visualizador) {
    const { Visualizador } = await import('../base/ui/visualizador.js');
    const area3d = $('area-3d');
    const escondida = area3d.hidden;
    area3d.hidden = false; // o visualizador mede a área ao nascer
    estado.visualizador = new Visualizador(area3d, estado.perfil);
    area3d.hidden = escondida;
  }
  const primeira = !estado.resultado;
  const mudouTamanho = estado.resultado && (estado.resultado.medidas.largura !== res.medidas.largura || estado.resultado.medidas.profundidade !== res.medidas.profundidade);
  estado.resultado = res;
  const v = estado.visualizador;
  v.mostrar({ posicoes: res.malha.posicoes, indices: res.malha.indices }, caixaDaMalha(res.malha), {
    faixas: faixasDasPartes(res.malha),
    partes: aparenciaDasPartes(res.malha),
  });
  if (primeira || mudouTamanho) v.enquadrar('iso');
  const m = res.medidas;
  const r = res.receita;
  const tam = r.formato === 'circulo' ? `Ø ${fmt(m.largura, 0)} × ${fmt(m.altura)} mm` : `${fmt(m.largura, 0)} × ${fmt(m.profundidade, 0)} × ${fmt(m.altura)} mm`;
  $('medidas-relevo').innerHTML = `<strong>${tam}</strong> · relevo de ${fmt(m.relevo)} mm · uns ${fmt(m.gramas, 0)} g · 1 : ${fmt(Math.round(m.escala * 1000), 0)}`;
  mostrarAvisos(res.avisos);
  ligarBotoes();
  mostrarAvisoArea();
}

function mostrarAvisos(avisos, erro = null) {
  const lista = $('avisos-relevo');
  lista.replaceChildren();
  const itens = [...(erro ? [[erro, 'erro']] : []), ...avisos.map((a) => [a, ''])];
  for (const [t, c] of itens) {
    const li = document.createElement('li');
    li.textContent = t;
    if (c) li.className = c;
    lista.append(li);
  }
  lista.hidden = !itens.length;
}

// --- exportar e Oficina (M1c) -------------------------------------------------------

let modeloProjeto = null;
async function configuracaoDaA1() {
  if (!modeloProjeto) {
    const resp = await fetch('assets/presets/projeto-a1.json');
    if (!resp.ok) throw new Error('Não achei a configuração da A1.');
    modeloProjeto = await resp.json();
  }
  return modeloProjeto;
}

/** O 3MF do relevo com a malha completa (passo de 0,5 mm): { blob, nome }. */
async function gerar3mf() {
  if (!estado.resultado || !dadosValem()) throw new Error('Gere o relevo desta área primeiro.');
  const receita = lerCampos();
  const res = gerarRelevo(receita, estado.dados, { passo: PASSO_EXPORTAR });
  const { gravar3mf } = await import('../base/io/3mf-gravar.js');
  let miniatura = null;
  try {
    miniatura = (await estado.visualizador.capturarMiniatura(512)) || null;
  } catch { /* sem miniatura */ }
  const g = await gravar3mf(res.malha, { miniatura, modeloProjeto: await configuracaoDaA1() });
  const lugar = (receita.formato === 'municipio' && receita.municipio ? receita.municipio.nome : receita.lugar) || 'mapa';
  return { blob: new Blob(g.pedacos, { type: 'model/3mf' }), nome: nomeSeguro(`Relevo_${lugar.trim()}.3mf`), triangulos: res.info.triangulos };
}

async function ocupar(trabalho, erroTexto) {
  if (estado.ocupado) return;
  estado.ocupado = true;
  ligarBotoes();
  document.body.classList.add('ocupado');
  try {
    await trabalho();
  } catch (e) {
    console.error(e);
    avisar(`${erroTexto}: ${e.message}`, 'erro', 0);
  } finally {
    estado.ocupado = false;
    document.body.classList.remove('ocupado');
    ligarBotoes();
  }
}

function exportar() {
  return ocupar(async () => {
    avisar('Montando a peça completa…', 'info', 2500);
    await new Promise((r) => setTimeout(r, 30)); // deixa o aviso aparecer antes da conta
    const { blob, nome, triangulos } = await gerar3mf();
    baixar(blob, nome);
    estado.ultimaExportacao = { nome, bytes: blob.size, triangulos };
    avisar(`Pronto: ${nome}. Abra no Bambu Studio.`, 'ok', 7000);
  }, 'Não consegui exportar');
}

function abrirNaOficina() {
  return ocupar(async () => {
    const { blob, nome } = await gerar3mf();
    const id = await guardarNaCaixa({ nome, dados: blob, destino: 'oficina', origem: 'mapas', tipo: 'model/3mf' });
    location.href = endereco('oficina', id);
  }, 'Não consegui mandar para a Oficina');
}

// --- guardados (M1c) ---------------------------------------------------------------

const nomeDoRelevo = (r) => (r.formato === 'municipio' && r.municipio ? r.municipio.nome : r.lugar) || 'Sem nome';
const sufixoGuardado = (r) => `${r.formato}:${nomeDoRelevo(r).trim().toLowerCase()}`;
function descricao(r) {
  const [W, H] = medidasDaPeca(r);
  const tam = r.formato === 'circulo' ? `Ø ${fmt(W, 0)} mm` : `${fmt(W, 0)} × ${fmt(H, 0)} mm`;
  return `${NOMES_FORMATO[r.formato]} · ${tam} · área de ${textoDistancia(r.larguraArea)} · exagero ${fmt(r.exagero, 0)} %`;
}

async function carregarGuardados() {
  const chaves = (await armazenamento.listar('projetos')).filter((k) => typeof k === 'string' && k.startsWith(PREFIXO_GUARDADO));
  const lista = [];
  for (const chave of chaves) {
    const g = await armazenamento.ler('projetos', chave, null);
    if (g && g.receita) lista.push({ ...g, chave, receita: normalizar(g.receita) });
  }
  lista.sort((a, b) => (b.alterado || 0) - (a.alterado || 0));
  estado.guardados = lista;
  mostrarGuardados();
}

function mostrarGuardados() {
  const ul = $('lista-guardados');
  ul.replaceChildren();
  for (const g of estado.guardados) {
    const li = document.createElement('li');
    const abrir = document.createElement('button');
    abrir.type = 'button';
    abrir.className = 'abrir-guardado';
    abrir.dataset.chave = g.chave;
    const nome = document.createElement('strong');
    nome.textContent = g.nome;
    const det = document.createElement('small');
    det.textContent = descricao(g.receita);
    abrir.append(nome, det);
    const apagar = document.createElement('button');
    apagar.type = 'button';
    apagar.className = 'botao-icone apagar-guardado';
    apagar.dataset.apagar = g.chave;
    apagar.title = `Apagar "${g.nome}"`;
    apagar.setAttribute('aria-label', `Apagar ${g.nome}`);
    apagar.textContent = '×';
    li.append(abrir, apagar);
    ul.append(li);
  }
  $('sem-guardados').hidden = estado.guardados.length > 0;
}

async function guardar() {
  const r = lerCampos();
  const nome = nomeDoRelevo(r).trim();
  const sufixo = sufixoGuardado(r);
  const chave = PREFIXO_GUARDADO + sufixo;
  const existia = estado.guardados.some((g) => g.chave === chave);
  const comDados = dadosValem();
  if (comDados) await armazenamento.gravar('projetos', PREFIXO_DADOS + sufixo, estado.dados);
  else await armazenamento.apagar('projetos', PREFIXO_DADOS + sufixo).catch(() => {});
  await armazenamento.gravar('projetos', chave, { tipo: 'mapas-relevo', nome, receita: r, comDados, alterado: Date.now() });
  await carregarGuardados();
  avisar(`${existia ? `"${nome}" atualizado nos guardados` : `"${nome}" guardado`}${comDados ? '' : ' (sem as alturas: gere o relevo para guardar com elas)'}.`, 'ok', 4000);
}

async function abrirGuardado(chave) {
  const g = estado.guardados.find((x) => x.chave === chave);
  if (!g) return;
  estado.receita = normalizar(g.receita);
  preencher(estado.receita);
  mostrarLugar();
  mostrarFormatoNoMapa();
  if (estado.receita.formato !== 'municipio') estado.mapa.irPara(estado.receita.centro, estado.receita.larguraArea);
  mostrarMedidas();
  gravarReceita();
  const dados = g.comDados ? await armazenamento.ler('projetos', PREFIXO_DADOS + g.chave.slice(PREFIXO_GUARDADO.length), null) : null;
  if (dados && dados.alturas && dados.chave === chaveArea(estado.receita)) {
    estado.dados = dados;
    armazenamento.gravar('preferencias', CHAVE_DADOS, dados).catch(() => {});
    await pedirPrevia(true);
    await trocarVista('relevo');
  } else {
    await trocarVista('mapa');
  }
  ligarBotoes();
  avisar(`"${g.nome}" aberto.`, 'ok', 2500);
}

async function apagarGuardado(chave) {
  const g = estado.guardados.find((x) => x.chave === chave);
  if (!g) return;
  await armazenamento.apagar('projetos', chave);
  await armazenamento.apagar('projetos', PREFIXO_DADOS + chave.slice(PREFIXO_GUARDADO.length)).catch(() => {});
  await carregarGuardados();
  avisar(`"${g.nome}" apagado dos guardados.`, 'ok', 2500);
}

// --- início ---------------------------------------------------------------------

async function iniciar() {
  iniciarTema().catch((e) => console.warn('Tema:', e));
  document.querySelectorAll('[data-versao]').forEach((el) => { el.textContent = VERSAO_MAPAS; });
  const guardada = await armazenamento.ler('preferencias', CHAVE_ULTIMO, null).catch(() => null);
  estado.receita = normalizar(guardada || RELEVO_PADRAO);
  montarSlots();
  preencher(estado.receita);
  mostrarLugar();

  estado.perfil = perfilEmUso(medirCapacidade(), 'auto');
  const L = await import(CDN.leaflet);
  estado.mapa = criarMapa(L, $('mapa'), $('moldura'), {
    aoMudar: areaMudou,
    aoMover: mostrarMedidas,
  });
  const r = estado.receita;
  estado.mapa.iniciar(r.centro, r.larguraArea, r.formato, proporcaoDe(r));
  if (r.formato === 'municipio') mostrarFormatoNoMapa();
  mostrarMedidas(estado.mapa.area());

  const form = $('form-relevo');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    // Enter num campo de número não busca de novo: só confirma o campo
    if (e.submitter === $('botao-buscar') || document.activeElement === $('campo-busca')) buscar();
    else if (document.activeElement) document.activeElement.blur();
  });
  form.addEventListener('change', (e) => {
    const nome = e.target.name;
    if (nome === 'larguraAreaKm') larguraAreaDigitada();
    else if (nome === 'formato' || nome === 'largura' || nome === 'profundidade') { atualizarCampos(); pecaMudou(); }
    else if (nome === 'exagero' || nome === 'base' || nome === 'nivelAgua' || nome === 'filamento') ajusteMudou();
  });
  form.addEventListener('input', (e) => {
    const nome = e.target.name;
    if (nome === 'formato') atualizarCampos();
    else if ((nome === 'exagero' || nome === 'base' || nome === 'nivelAgua') && e.target.value !== '') ajusteMudou();
  });
  document.querySelectorAll('input[name="vista"]').forEach((el) => el.addEventListener('change', () => { if (el.checked) trocarVista(el.value); }));
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-acao]');
    if (!b || b.disabled) return;
    if (b.dataset.acao === 'gerar') gerar();
    else if (b.dataset.acao === 'exportar') exportar();
    else if (b.dataset.acao === 'oficina') abrirNaOficina();
    else if (b.dataset.acao === 'guardar') guardar().catch((erro) => avisar(`Não consegui guardar: ${erro.message}`, 'erro', 0));
    else if (b.dataset.acao === 'enquadrar' && estado.visualizador) estado.visualizador.enquadrar('iso', { animar: true });
  });
  // as alturas da última área ficam guardadas: o relevo volta sem internet
  const dados = await armazenamento.ler('preferencias', CHAVE_DADOS, null).catch(() => null);
  if (dados && dados.alturas && dados.chave) estado.dados = dados;
  if (dadosValem()) await pedirPrevia(true);
  ligarBotoes();
  form.elements.larguraAreaKm.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } });
  $('resultados').addEventListener('click', (e) => {
    const b = e.target.closest('[data-resultado]');
    if (b) escolherResultado(Number(b.dataset.resultado));
  });
  $('lista-guardados').addEventListener('click', (e) => {
    const abrir = e.target.closest('[data-chave]');
    const apagar = e.target.closest('[data-apagar]');
    if (abrir) abrirGuardado(abrir.dataset.chave).catch((erro) => avisar(`Não consegui abrir: ${erro.message}`, 'erro', 0));
    else if (apagar) apagarGuardado(apagar.dataset.apagar);
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e') { e.preventDefault(); if (!document.querySelector('[data-acao="exportar"]').disabled) exportar(); }
  });
  carregarGuardados().catch((e) => console.warn('Guardados não lidos:', e));

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Service worker não registrado:', e));
  }
  document.documentElement.dataset.pronto = 'sim';
}

iniciar().catch((e) => {
  console.error(e);
  const el = $('erro-inicio');
  el.textContent = `Não consegui abrir os Mapas: ${e.message}. Confira a internet (o mapa vem de fora) e recarregue a página.`;
  el.hidden = false;
  $('medidas').hidden = true;
  document.documentElement.dataset.pronto = 'sim';
});
