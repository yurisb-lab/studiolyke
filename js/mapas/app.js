// Mapas (L.Y.K.E 3D): escolher um lugar no mapa e gerar o relevo para imprimir.
// Bloco M1 (relevo): M1a escolher o lugar (busca, moldura quadrada, retangular ou
// redonda, tamanho da área e da peça); M1b gerar o relevo (baixar as alturas, montar a
// peça fechada, exagero, base e nível da água, prévia 3D); M1c exportar o 3MF, abrir na
// Oficina, formato "contorno do município", cor e guardados.
// Bloco M2: M2a cores por altura, mar e lagos, superfície em degraus e a estimativa de
// trocas de filamento; a montagem roda num Web Worker (trabalhador.js). M2b água e verde
// do OpenStreetMap (osm.js, camadas.js), os modos Uma cor / Econômico / Detalhado e o
// crédito gravado no fundo. M2c ruas e estradas, ferrovia e trilhas (quantas ruas, largura
// fixa, rentes ou em alto-relevo) e as linhas escolhidas desenhadas sobre o mapa.
// v0.0.7: sem preto e branco fixos; as cores principais do mapa viram os filamentos (paleta.js).
// O mapa abre leve: o 3D (three.js) só carrega quando o primeiro relevo é gerado.

import { VERSAO_MAPAS, CDN } from '../config.js';
import * as armazenamento from '../base/armazenamento.js';
import { iniciarTema } from '../base/tema.js';
import { avisar } from '../base/ui/paineis.js';
import { ligarAtualizacao } from '../base/ui/atualizar.js';
import { comNumero } from '../base/guardados.js';
import { escolherOndeGuardar, apagarComDesfazer } from '../base/ui/guardados.js';
import { criarMapa } from './mapa.js';
import { buscarLugar } from './busca.js';
import { textoDistancia, areaNoMundo, poligonosDe, geojsonDe, doMundo } from './geo.js';
import {
  RELEVO_PADRAO, normalizar, proporcaoDe, medidasDaPeca, SLOTS, CELULAS_TELA, CELULAS_TELA_LEVE, PASSO_EXPORTAR,
  FILAMENTOS_DAS_FAIXAS, TROCA, CAMADAS, ORDEM_CAMADAS, MODOS_CAMADA, aplicarModo, LARGURAS_RUAS, migrarPaleta,
} from './padroes.js';
import { largurasDasRuas, largurasDosRios } from './camadas.js';
import { baixarOsm, osmValido, contarOsm } from './osm.js';
import { corClara } from '../base/filamentos-ams.js';
import { carregarFilamentosMapas, mudarFilamentoMapas, aplicarPaleta, estadoPaleta } from './filamentos.js';
import { coresPrincipais, paletaDoMapa } from './paleta.js';
import { dividirFaixas, temMar } from './cores.js';
import { guardarNaCaixa, endereco } from '../base/caixa-entrada.js';
import { baixar, nomeSeguro } from '../base/ui/baixar.js';
import { baixarRelevo } from './terreno.js';
import { ErroRelevo } from './relevo.js';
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
  aberto: null, // a chave do guardado que está aberto
  ultimaExportacao: null,
  // M2b
  baixandoOsm: false,
  cancelar: null, // AbortController do download em andamento
};

// para os testes no navegador
window.__mapas = estado;
estado.slots = SLOTS; // os quatro filamentos (lista viva), para os testes

// --- receita e campos -----------------------------------------------------------

function gravarReceita() {
  armazenamento.gravar('preferencias', CHAVE_ULTIMO, estado.receita).catch(() => {});
}

/** Identidade da área (centro, largura e proporção): as alturas só valem para ela. */
export function chaveArea(r) {
  return `${r.centro[0].toFixed(6)},${r.centro[1].toFixed(6)},${Math.round(r.larguraArea)},${proporcaoDe(r).toFixed(4)}`;
}
// (alturas com buracos, de antes da v0.0.8, têm um degrau falso na borda: baixa de novo)
const dadosValem = () => !!(estado.dados && !estado.dados.faltaram && estado.dados.chave === chaveArea(estado.receita));

/** Põe a receita nos campos. */
function preencher(r) {
  const f = $('form-relevo');
  f.elements.largura.value = String(r.largura);
  f.elements.profundidade.value = String(r.profundidade);
  f.elements.larguraAreaKm.value = String(Math.round(r.larguraArea / 100) / 10);
  for (const k of ['exagero', 'base', 'nivelAgua', 'degraus', 'funduraCor']) f.elements[k].value = String(r[k]);
  marcar('formato', r.formato);
  marcarModo(r.modoCores);
  montarCamadas(r);
  f.elements.credito.checked = r.credito;
  marcar('densidadeRuas', r.densidadeRuas);
  f.elements.ruasAltas.checked = r.ruasAltas;
  marcar('superficie', r.superficie);
  marcar('numFaixas', r.faixas.length);
  marcar('mar', r.mar);
  montarFaixas(r.faixas);
  atualizarCampos();
}

/** Marca o botão de rádio "nome" com o valor. */
function marcar(nome, valor) {
  const el = $('form-relevo').querySelector(`input[name="${nome}"][value="${valor}"]`);
  if (el) el.checked = true;
}
const marcado = (nome) => ($('form-relevo').querySelector(`input[name="${nome}"]:checked`) || {}).value;

/** Lê os campos da peça (a área vem do mapa). */
function lerCampos() {
  const f = $('form-relevo');
  const r = { ...estado.receita };
  for (const k of ['largura', 'profundidade', 'exagero', 'base', 'nivelAgua', 'degraus', 'funduraCor']) {
    const v = f.elements[k].value;
    if (v !== '' && Number.isFinite(Number(v))) r[k] = Number(v);
  }
  r.formato = marcado('formato') || r.formato;
  r.superficie = marcado('superficie') || r.superficie;
  r.mar = Number(marcado('mar') || r.mar);
  r.faixas = lerFaixas();
  r.camadas = lerCamadas();
  r.credito = f.elements.credito.checked;
  r.densidadeRuas = marcado('densidadeRuas') || r.densidadeRuas;
  r.ruasAltas = f.elements.ruasAltas.checked;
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
  const degraus = marcado('superficie') === 'degraus';
  $('linha-degraus').hidden = !degraus;
  mostrarDicaSuperficie();
}

/** Dica da superfície (com a altura de cada degrau, depois de gerar). */
function mostrarDicaSuperficie() {
  const res = estado.resultado;
  if (marcado('superficie') !== 'degraus') { $('dica-superficie').textContent = 'Liso: o morro natural, como ele é.'; return; }
  let txt = 'Curvas de nível empilhadas, como uma maquete. Cada degrau sai de uma cor só.';
  const passo = res && res.receita.superficie === 'degraus' && res.medidas.passoDegrau;
  if (passo && res.alturas) txt += ` Cada degrau: ${fmt(passo, 2)} mm na peça, uns ${fmt(passo / res.alturas.escalaZ, 0)} m no chão.`;
  $('dica-superficie').textContent = txt;
}

/** Uma bolinha com a cor do filamento e o número. */
function bolinha(slot) {
  const b = document.createElement('span');
  b.className = 'bolinha';
  b.style.background = slot.cor;
  b.style.color = corClara(slot.cor) ? '#15171a' : '#ffffff';
  b.textContent = String(slot.n);
  return b;
}

/** Os botões de filamento (slots do AMS) dentro da caixa, com o nome do grupo de rádio. */
function montarSlots(caixa, nome, valor) {
  caixa.replaceChildren();
  for (const s of SLOTS) {
    const l = document.createElement('label');
    l.className = 'slot';
    l.title = `Filamento ${s.n}: ${s.nome}`;
    const r = document.createElement('input');
    r.type = 'radio';
    r.name = nome;
    r.value = String(s.n);
    r.checked = s.n === Number(valor);
    r.setAttribute('aria-label', `Filamento ${s.n}, ${s.nome}`);
    l.append(r, bolinha(s));
    caixa.append(l);
  }
}

/** Os quatro filamentos dos Mapas (lista no topo da seção Cores) e o editor dos quatro slots. */
function montarAms() {
  const caixa = $('ams');
  caixa.replaceChildren();
  for (const s of SLOTS) {
    const d = document.createElement('div');
    d.className = 'item-ams';
    const n = document.createElement('span');
    n.textContent = s.nome;
    d.append(bolinha(s), n);
    caixa.append(d);
  }
  const f = $('form-relevo');
  for (const n of [1, 2, 3, 4]) {
    if (document.activeElement !== f.elements[`nome-ams-${n}`]) f.elements[`nome-ams-${n}`].value = SLOTS[n - 1].nome;
    f.elements[`cor-ams-${n}`].value = SLOTS[n - 1].cor.toLowerCase();
  }
  montarSlots($('slots-mar'), 'mar', estado.receita.mar);
  $('dica-ams').textContent = estadoPaleta.automatica
    ? 'As cores saem do mapa: ao gerar o relevo, as cores principais da área viram os quatro filamentos (sem preto e branco fixos). Mude qualquer uma à mão se quiser.'
    : 'Cores escolhidas à mão: ficam assim até você tocar em "Pegar as cores do mapa".';
}

/** As faixas de altura (de cima para baixo na tela): filamento e altura em que começa. */
function montarFaixas(faixas) {
  const ol = $('faixas');
  ol.replaceChildren();
  const n = faixas.length;
  for (let i = n - 1; i >= 0; i--) {
    const li = document.createElement('li');
    li.className = 'faixa';
    li.dataset.faixa = String(i);
    const rot = document.createElement('div');
    rot.className = 'rotulo-faixa';
    const t = document.createElement('strong');
    if (n === 1) {
      t.textContent = 'Terreno';
      rot.append(t);
    } else if (i === 0) {
      t.textContent = 'Embaixo';
      rot.append(t, ' do ponto mais baixo');
    } else {
      t.textContent = i === n - 1 ? 'Em cima' : 'No meio';
      const inp = document.createElement('input');
      inp.type = 'number';
      inp.name = `desde-${i}`;
      inp.step = '10';
      inp.inputMode = 'numeric';
      inp.value = String(faixas[i].desde);
      inp.setAttribute('aria-label', `Faixa ${i + 1}: começa em metros`);
      rot.append(t, ' a partir de ', inp, ' m');
    }
    const caixa = document.createElement('div');
    caixa.className = 'slots';
    caixa.setAttribute('role', 'radiogroup');
    caixa.setAttribute('aria-label', `Filamento da faixa ${i + 1}`);
    montarSlots(caixa, `faixa-${i}`, faixas[i].filamento);
    li.append(rot, caixa);
    ol.append(li);
  }
  $('botao-dividir').hidden = n === 1;
}

/** Lê as faixas da tela (de baixo para cima). */
function lerFaixas() {
  const f = $('form-relevo');
  const n = Number(marcado('numFaixas') || 1);
  const faixas = [];
  for (let i = 0; i < n; i++) {
    const fil = Number(marcado(`faixa-${i}`) || FILAMENTOS_DAS_FAIXAS[n][i]);
    const campo = f.elements[`desde-${i}`];
    const desde = campo && campo.value !== '' ? Number(campo.value) : (estado.receita.faixas[i] || {}).desde;
    faixas.push(i ? { filamento: fil, desde: Number.isFinite(desde) ? desde : 0 } : { filamento: fil });
  }
  return faixas;
}

/** Alturas divididas por igual (com as alturas da área, ou de 0 a 1.000 m sem elas). */
function faixasPorIgual(n, filamentos) {
  const r = estado.receita;
  const desde = dividirFaixas(n, estado.dados && dadosValem() ? estado.dados : { min: 0, max: 1000 }, r.nivelAgua);
  return filamentos.map((filamento, i) => (i ? { filamento, desde: desde[i - 1] } : { filamento }));
}

/** O Yuri escolheu quantas faixas: cores de partida e alturas divididas por igual. */
function numFaixasMudou() {
  const n = Number(marcado('numFaixas') || 1);
  montarFaixas(faixasPorIgual(n, FILAMENTOS_DAS_FAIXAS[n]));
  ajusteMudou();
}

function dividirPorIgual() {
  const atuais = lerFaixas();
  montarFaixas(faixasPorIgual(atuais.length, atuais.map((f) => f.filamento)));
  ajusteMudou();
}

/** O Yuri mudou o nome ou a cor de um filamento. */
async function amsMudou(n) {
  const f = $('form-relevo');
  await mudarFilamentoMapas(n, { nome: f.elements[`nome-ams-${n}`].value, cor: f.elements[`cor-ams-${n}`].value });
  filamentosMudaram();
}

/** Os filamentos mudaram: refaz as listas (sem perder o que está marcado) e a prévia. */
function filamentosMudaram(previa = true) {
  const faixas = lerFaixas();
  const camadas = lerCamadas();
  montarAms();
  montarFaixas(faixas);
  montarCamadas({ ...estado.receita, camadas });
  if (previa && dadosValem()) pedirPrevia();
}

/**
 * As cores principais da imagem do mapa (dentro da moldura) viram os quatro filamentos.
 * Com o mapa escondido (vista 3D), mostra o mapa um instante para ler os ladrilhos.
 * Devolve true se aplicou.
 */
async function coresDoMapa({ previa = true } = {}) {
  if (!estado.mapa || !estado.mapa.imagemDaMoldura) return false;
  const vistaAntes = estado.vista;
  if (vistaAntes === 'relevo') await trocarVista('mapa');
  let img = null;
  for (let i = 0; i < 20 && !img; i++) {
    await new Promise((ok) => requestAnimationFrame(() => ok()));
    img = estado.mapa.imagemDaMoldura();
    if (!img) await new Promise((ok) => setTimeout(ok, 75));
  }
  if (vistaAntes === 'relevo') await trocarVista('relevo');
  if (!img) return false;
  await aplicarPaleta(paletaDoMapa(coresPrincipais(img.data)));
  filamentosMudaram(previa);
  return true;
}

// --- modos e camadas do OpenStreetMap (M2b) ---------------------------------------

const DICAS_MODO = {
  uma: 'Tudo na cor do terreno: nenhuma troca de filamento. Mar, rios e açudes ficam marcados no relevo.',
  economico: 'Mar, açudes e faixas de altura coloridos; rios marcados no relevo (um sulco). Poucas trocas.',
  detalhado: 'Tudo colorido: rios, açudes e áreas verdes. Mais trocas de filamento.',
  personalizado: 'Personalizado: você mudou as cores ou as camadas. Toque num modo para voltar a ele.',
};
const NOMES_CONTA = {
  agua: ['açude ou lagoa', 'açudes e lagoas'], rios: ['rio', 'rios'], verde: ['área verde', 'áreas verdes'],
  ruas: ['rua', 'ruas'], ferrovia: ['trecho', 'trechos'], trilhas: ['trilha', 'trilhas'],
};
const COLORIDO = { ruas: 'coloridas', ferrovia: 'colorida', trilhas: 'coloridas', rios: 'coloridos', agua: 'coloridos', verde: 'coloridos' };
const NOMES_DENSIDADE = { auto: 'Auto', principais: 'Principais', medias: 'Médias', todas: 'Todas' };
const DESCRICAO_NIVEL = { principais: 'só as principais', medias: 'principais e médias', todas: 'todas as ruas' };

function marcarModo(modo) {
  $('form-relevo').querySelectorAll('input[name="modoCores"]').forEach((el) => { el.checked = el.value === modo; });
  $('dica-modo').textContent = DICAS_MODO[modo] || '';
}

/** As camadas do OpenStreetMap: colorida / no relevo / desligada e o filamento de cada uma. */
function montarCamadas(r) {
  const ul = $('camadas');
  ul.replaceChildren();
  for (const k of ORDEM_CAMADAS) {
    const c = r.camadas[k];
    const li = document.createElement('li');
    li.className = 'camada';
    li.dataset.camada = k;
    const rot = document.createElement('div');
    rot.className = 'rotulo-camada';
    const t = document.createElement('strong');
    t.textContent = CAMADAS[k].nome;
    const conta = document.createElement('small');
    conta.id = `conta-${k}`;
    rot.append(t, conta);
    const seg = document.createElement('div');
    seg.className = 'segmentos';
    seg.setAttribute('role', 'radiogroup');
    seg.setAttribute('aria-label', CAMADAS[k].nome);
    for (const modo of CAMADAS[k].modos) {
      const l = document.createElement('label');
      l.className = 'segmento';
      const inp = document.createElement('input');
      inp.type = 'radio';
      inp.name = `camada-${k}`;
      inp.value = modo;
      inp.checked = c.modo === modo;
      const sp = document.createElement('span');
      sp.textContent = MODOS_CAMADA[modo];
      l.append(inp, sp);
      seg.append(l);
    }
    const slots = document.createElement('div');
    slots.className = 'slots';
    slots.setAttribute('role', 'radiogroup');
    slots.setAttribute('aria-label', `Filamento de ${CAMADAS[k].nome.toLowerCase()}`);
    montarSlots(slots, `fil-${k}`, c.filamento);
    slots.hidden = c.modo !== 'cor';
    li.append(rot, seg, slots);
    if (k === 'ruas') li.append(extrasDasRuas(r));
    ul.append(li);
  }
  mostrarDicaRuas(null, r);
  mostrarContasOsm();
}

/** Na camada das ruas: quantas (automático pela escala) e "em alto-relevo" (quando coloridas). */
function extrasDasRuas(r) {
  const caixa = document.createElement('div');
  caixa.className = 'extras-ruas';
  caixa.id = 'extras-ruas';
  caixa.hidden = r.camadas.ruas.modo === 'nao';
  const rot = document.createElement('div');
  rot.className = 'linha-rotulo';
  rot.textContent = 'Quantas ruas';
  const seg = document.createElement('div');
  seg.className = 'segmentos';
  seg.setAttribute('role', 'radiogroup');
  seg.setAttribute('aria-label', 'Quantas ruas');
  for (const d of Object.keys(NOMES_DENSIDADE)) {
    const l = document.createElement('label');
    l.className = 'segmento';
    const inp = document.createElement('input');
    inp.type = 'radio';
    inp.name = 'densidadeRuas';
    inp.value = d;
    inp.checked = r.densidadeRuas === d;
    const sp = document.createElement('span');
    sp.textContent = NOMES_DENSIDADE[d];
    l.append(inp, sp);
    seg.append(l);
  }
  const dica = document.createElement('p');
  dica.className = 'dica';
  dica.id = 'dica-ruas';
  const alta = document.createElement('label');
  alta.className = 'linha-check';
  alta.id = 'linha-ruas-altas';
  alta.hidden = r.camadas.ruas.modo !== 'cor';
  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.name = 'ruasAltas';
  cb.checked = r.ruasAltas;
  const sp = document.createElement('span');
  sp.textContent = 'Coloridas em alto-relevo (0,48 mm acima do terreno: 3 camadas)';
  alta.append(cb, sp);
  caixa.append(rot, seg, alta, dica);
  return caixa;
}

/** A dica das ruas: o que o automático escolheu e por quê. */
function mostrarDicaRuas(res, r = estado.receita) {
  const el = $('dica-ruas');
  if (!el) return;
  const [W] = medidasDaPeca(r);
  const escala = r.larguraArea / W;
  let txt = `Larguras fixas na peça: principais 1,6 mm, médias 1,2 mm, ruas comuns 0,8 mm (1 mm = ${textoDistancia(escala)} no chão).`;
  if (res && res.nivelRuas) txt = `Na peça: ${DESCRICAO_NIVEL[res.nivelRuas]}${r.densidadeRuas === 'auto' ? ' (automático, pelo tamanho da área)' : ''}. ${txt}`;
  el.textContent = txt;
}

function lerCamadas() {
  const camadas = {};
  for (const k of ORDEM_CAMADAS) {
    camadas[k] = {
      modo: marcado(`camada-${k}`) || estado.receita.camadas[k].modo,
      filamento: Number(marcado(`fil-${k}`) || estado.receita.camadas[k].filamento),
    };
  }
  return camadas;
}

/** Quantas coisas de cada camada a área tem no OpenStreetMap (e o estado do download). */
function mostrarContasOsm() {
  const d = estado.dados && dadosValem() ? estado.dados : null;
  const osm = d && osmValido(d.osm) ? d.osm : null;
  const n = contarOsm(osm);
  for (const k of ORDEM_CAMADAS) {
    const el = $(`conta-${k}`);
    if (!el) continue;
    const q = n ? n[k] : null;
    el.textContent = q === null ? '' : q === 0 ? 'nada nesta área' : `${fmt(q, 0)} ${NOMES_CONTA[k][q === 1 ? 0 : 1]}`;
  }
  const dica = $('dica-osm');
  if (estado.baixandoOsm) dica.textContent = 'Baixando a água, o verde e as ruas do OpenStreetMap…';
  else if (osm) dica.textContent = 'Dados © colaboradores do OpenStreetMap (ODbL). Guardados com a área: abrem sem internet.';
  else if (d) dica.innerHTML = 'Esta área ainda não tem a água, o verde e as ruas. Toque em <strong>Gerar relevo</strong> para baixar do OpenStreetMap.';
  else dica.innerHTML = 'A água, o verde e as ruas vêm do OpenStreetMap quando você toca em <strong>Gerar relevo</strong>.';
  $('botao-baixar-osm').hidden = !osm || estado.baixandoOsm;
}

/** Alguma camada do OpenStreetMap está ligada? (só então vale baixar) */
const querOsm = (r) => ORDEM_CAMADAS.some((k) => r.camadas[k].modo !== 'nao');

/** O Yuri tocou num modo (Uma cor, Econômico, Detalhado). */
function modoMudou(modo) {
  estado.receita = aplicarModo(lerCampos(), modo);
  preencher(estado.receita);
  gravarReceita();
  if (dadosValem()) pedirPrevia();
}

/** Mudou uma camada, o mar ou as faixas à mão: o modo vira "personalizado". */
function coresMudaram(nome) {
  const r = lerCampos();
  // em "uma cor", trocar a cor do terreno leva o mar junto (continua sem trocas)
  if (r.modoCores === 'uma' && nome === 'faixa-0') { r.mar = r.faixas[0].filamento; marcar('mar', r.mar); }
  else r.modoCores = 'personalizado';
  estado.receita = normalizar(r);
  marcarModo(estado.receita.modoCores);
  for (const k of ORDEM_CAMADAS) {
    const slots = document.querySelector(`[data-camada="${k}"] .slots`);
    if (slots) slots.hidden = estado.receita.camadas[k].modo !== 'cor';
  }
  $('extras-ruas').hidden = estado.receita.camadas.ruas.modo === 'nao';
  $('linha-ruas-altas').hidden = estado.receita.camadas.ruas.modo !== 'cor';
  gravarReceita();
  if (dadosValem()) pedirPrevia();
}

/** Baixa a água, o verde e as ruas da área das alturas (guarda junto com elas). */
async function baixarAguaEVerde({ avisarErro = true } = {}) {
  if (!estado.dados || estado.baixandoOsm) return false;
  const dados = estado.dados;
  estado.baixandoOsm = true;
  mostrarContasOsm();
  ligarBotoes();
  try {
    let lento = 0;
    const osm = await comCancelar((sinal) => {
      mostrarDownload('Baixando a água, o verde e as ruas…');
      lento = setTimeout(() => mostrarDownload('O OpenStreetMap está demorando. Dá para esperar ou cancelar.'), 12000);
      return baixarOsm(dados.area, {
        sinal,
        aoTentar: (n) => { if (n > 1) { clearTimeout(lento); mostrarDownload('O primeiro servidor não respondeu. Tentando outro…'); } },
      });
    }).finally(() => clearTimeout(lento));
    if (estado.dados !== dados) return false; // a área mudou enquanto baixava
    dados.osm = osm;
    dados.osmEm = Date.now();
    armazenamento.gravar('preferencias', CHAVE_DADOS, dados).catch((e) => console.warn('Água e verde não guardados:', e));
    return true;
  } catch (e) {
    if (e.name === 'AbortError') {
      avisar(osmValido(dados.osm) ? 'Download cancelado. Ficou a água, o verde e as ruas de antes.' : 'Download cancelado: o relevo sai sem a água, o verde e as ruas. Toque em Gerar relevo para tentar de novo.', 'info', 7000);
      return false;
    }
    console.warn('OpenStreetMap não baixado:', e);
    if (avisarErro) avisar(`Não consegui baixar a água, o verde e as ruas: ${e.message}. O relevo sai sem eles; toque em Gerar relevo para tentar de novo.`, 'aviso', 9000);
    return false;
  } finally {
    estado.baixandoOsm = false;
    mostrarContasOsm();
    ligarBotoes();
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
  mostrarContasOsm();
  if (!dadosValem() && estado.mapa.mostrarLinhas) estado.mapa.mostrarLinhas(null);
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

/** O quadro do download (o que está baixando e o Cancelar); texto = null esconde. */
function mostrarDownload(texto) {
  $('baixando').hidden = !texto;
  if (texto) $('texto-baixando').textContent = texto;
}

/** Roda um download que dá para cancelar. baixar(sinal). */
async function comCancelar(baixar) {
  const controle = new AbortController();
  estado.cancelar = controle;
  try {
    return await baixar(controle.signal);
  } finally {
    if (estado.cancelar === controle) estado.cancelar = null;
    mostrarDownload(null);
  }
}

function ligarBotoes() {
  document.querySelectorAll('[data-acao="gerar"]').forEach((b) => {
    b.disabled = estado.baixando || estado.ocupado || estado.baixandoOsm;
    const curto = b.dataset.curto;
    const [feitos, total] = estado.progresso || [0, 0];
    b.querySelector('span').textContent = estado.baixando ? (curto ? `${feitos} / ${total}` : `Baixando… ${feitos} de ${total}`)
      : estado.baixandoOsm ? (curto ? 'Água…' : 'Baixando a água…') : (curto || 'Gerar relevo');
  });
  const pronto = !!estado.resultado && dadosValem() && !estado.ocupado && !estado.baixando && !estado.baixandoOsm;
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
      const dados = await comCancelar((sinal) => baixarRelevo(area, {
        sinal,
        aoProgresso: (feitos, total) => {
          if (sinal.aborted) return;
          estado.progresso = [feitos, total];
          ligarBotoes();
          mostrarDownload(`Baixando as alturas… ${feitos} de ${total}`);
        },
      }));
      dados.chave = chaveArea(r);
      dados.lugar = r.lugar;
      estado.dados = dados;
      armazenamento.gravar('preferencias', CHAVE_DADOS, dados).catch((e) => console.warn('Alturas não guardadas:', e));
      mostrarContasOsm();
    } catch (e) {
      if (e.name === 'AbortError') { avisar('Download cancelado.', 'info', 3000); return; }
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
  // M2b: a água e o verde da área (uma vez; ficam guardados com as alturas)
  if (dadosValem() && querOsm(lerCampos()) && !osmValido(estado.dados.osm)) await baixarAguaEVerde();
  // as cores principais do mapa viram os filamentos (se o Yuri não escolheu à mão)
  if (estadoPaleta.automatica && estado.vista !== 'relevo') {
    await coresDoMapa({ previa: false }).catch((e) => console.warn('Cores do mapa não lidas:', e));
  }
  await pedirPrevia(true);
  if (estado.resultado) await trocarVista('relevo');
}

// --- montagem no worker (M2a) -------------------------------------------------------

let trabalhador = null; // o Worker, ou false se este navegador não tiver
let chaveNoTrabalhador = null; // a área cujas alturas o worker já tem
const pedidosAbertos = new Map();
let proximoPedido = 1;

function obterTrabalhador() {
  if (trabalhador === null) {
    try {
      trabalhador = new Worker(new URL('./trabalhador.js', import.meta.url), { type: 'module' });
      trabalhador.onmessage = (e) => {
        const m = e.data;
        const p = pedidosAbertos.get(m.id);
        if (!p) return;
        pedidosAbertos.delete(m.id);
        if (m.ok) p.resolver(m.res);
        else p.rejeitar(m.relevo ? new ErroRelevo(m.erro) : new Error(m.erro));
      };
      trabalhador.onerror = (e) => {
        console.warn('O worker dos Mapas parou:', e.message || e);
        for (const p of pedidosAbertos.values()) p.rejeitar(new Error('A montagem parou no meio. Tente de novo.'));
        pedidosAbertos.clear();
        trabalhador.terminate();
        trabalhador = null;
        chaveNoTrabalhador = null;
      };
    } catch (e) {
      console.warn('Sem Web Worker: o relevo é montado na própria página.', e);
      trabalhador = false;
    }
  }
  return trabalhador;
}

const filamentosAtuais = () => SLOTS.map(({ n, nome, cor }) => ({ n, nome, cor }));

/** Monta o relevo com as cores (no worker; sem worker, aqui mesmo). */
async function montar(receita, passo) {
  const w = obterTrabalhador();
  if (!w) {
    const cores = await import('./cores.js');
    const { fonte } = await cores.prepararMontagem(receita, estado.dados);
    return cores.montarRelevo(receita, estado.dados, { passo, filamentos: filamentosAtuais(), fonte });
  }
  const chave = `${estado.dados.chave}|${estado.dados.osmEm || 0}`; // a água e o verde chegam depois das alturas
  if (chaveNoTrabalhador !== chave) {
    w.postMessage({ tipo: 'dados', dados: estado.dados });
    chaveNoTrabalhador = chave;
  }
  return new Promise((resolver, rejeitar) => {
    const id = proximoPedido++;
    pedidosAbertos.set(id, { resolver, rejeitar });
    w.postMessage({ tipo: 'montar', id, receita, passo, filamentos: filamentosAtuais(), chave: estado.dados.chave });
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

// Uma prévia de cada vez: o que mudar enquanto uma está sendo montada entra logo depois
// (sem fila de pedidos velhos no worker).
let refazendo = null;
let refazerDeNovo = false;
function refazer() {
  if (refazendo) { refazerDeNovo = true; return refazendo; }
  refazendo = (async () => {
    try {
      do {
        refazerDeNovo = false;
        await refazerAgora(++estado.pedido);
      } while (refazerDeNovo);
    } finally {
      refazendo = null;
      estado.calculando = false;
    }
  })();
  return refazendo;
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
    res = await montar(receita, passoDaTela(receita));
  } catch (e) {
    if (!(e instanceof ErroRelevo)) console.error(e);
    mostrarAvisos([], e instanceof ErroRelevo ? e.message : `Não consegui montar o relevo: ${e.message}`);
    return;
  }
  if (pedido !== estado.pedido || !dadosValem()) return;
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
  mostrarEstimativa(res);
  mostrarDicaRuas(res);
  mostrarLinhasNoMapa(res);
  mostrarDicaSuperficie();
  ligarBotoes();
  mostrarAvisoArea();
}

// --- ruas e rios desenhados sobre o mapa --------------------------------------------

const CINZA_RELEVO = '#5b6270';
let cacheLinhas = { osm: null, latlon: new Map() };

/** Um caminho do OSM (u, v na área) → [[lat, lon]…] (guardado por osm). */
function latlonDe(item, area) {
  if (cacheLinhas.osm !== estado.dados.osm) cacheLinhas = { osm: estado.dados.osm, latlon: new Map() };
  let ll = cacheLinhas.latlon.get(item);
  if (!ll) {
    const p = item.p, w = area.x1 - area.x0, h = area.y1 - area.y0;
    ll = [];
    for (let i = 0; i < p.length; i += 2) ll.push(doMundo(area.x0 + p[i] * w, area.y0 + p[i + 1] * h));
    cacheLinhas.latlon.set(item, ll);
  }
  return ll;
}

/**
 * Desenha sobre o mapa as ruas, a ferrovia, as trilhas e os rios que entraram na peça,
 * na largura que vão ter (mm × escala), na cor do filamento (coloridas) ou em cinza (no relevo).
 */
function mostrarLinhasNoMapa(res) {
  const mapa = estado.mapa;
  if (!mapa || !mapa.mostrarLinhas) return 0;
  const osm = res && dadosValem() && osmValido(estado.dados.osm) ? estado.dados.osm : null;
  if (!osm) return mapa.mostrarLinhas(null);
  const r = res.receita;
  const area = estado.dados.area;
  const grupos = [];
  const cor = (k) => (r.camadas[k].modo === 'cor' ? (SLOTS[r.camadas[k].filamento - 1] || SLOTS[0]).cor : CINZA_RELEVO);
  const juntar = (k, lista, larguras, tracejado = null) => {
    if (r.camadas[k].modo === 'nao') return;
    const porMm = new Map();
    for (const item of lista) {
      const mm = larguras[item.c];
      if (!mm) continue;
      if (!porMm.has(mm)) porMm.set(mm, []);
      porMm.get(mm).push(latlonDe(item, area));
    }
    // as finas primeiro: as largas passam por cima
    for (const mm of [...porMm.keys()].sort((a, b) => a - b)) grupos.push({ cor: cor(k), mm, tracejado, linhas: porMm.get(mm) });
  };
  juntar('rios', osm.rios, largurasDosRios(res.medidas.escala));
  juntar('trilhas', osm.trilhas, { path: LARGURAS_RUAS.trilhas, track: LARGURAS_RUAS.trilhas }, '4 6');
  juntar('ferrovia', osm.ferrovia, { rail: LARGURAS_RUAS.ferrovia }, '8 6');
  if (res.nivelRuas) juntar('ruas', osm.ruas, largurasDasRuas(res.nivelRuas));
  return mapa.mostrarLinhas(grupos, res.medidas.escala);
}

/** As partes (cores) e a conta por alto das trocas de filamento. */
function mostrarEstimativa(res) {
  const caixa = $('estimativa');
  const e = res.estimativa;
  caixa.replaceChildren();
  if (!e) { caixa.hidden = true; return; }
  const p = document.createElement('p');
  p.style.margin = '0';
  if (!e.trocas) {
    p.innerHTML = '<strong>Uma cor só:</strong> nenhuma troca de filamento.';
  } else {
    const min = Math.max(1, Math.round(e.segundos / 60));
    p.innerHTML = `<strong>Umas ${fmt(e.trocas, 0)} trocas de filamento</strong> · uns ${min < 60 ? `${min} min` : `${fmt(min / 60, 1)} h`} a mais · até ${fmt(e.gramas, e.gramas < 10 ? 1 : 0)} g de purga`;
  }
  caixa.append(p);
  if (res.partes && res.partes.length > 1) {
    const ul = document.createElement('ul');
    ul.className = 'partes';
    for (const parte of res.partes) {
      const li = document.createElement('li');
      const slot = SLOTS[parte.filamento - 1] || SLOTS[0];
      const nome = document.createElement('span');
      nome.textContent = `${parte.nome} · ${slot.nome.toLowerCase()}`;
      li.append(bolinha(slot), nome);
      ul.append(li);
    }
    caixa.append(ul);
  }
  // o que do OpenStreetMap entrou na peça
  const cam = res.camadas || {};
  const ks = ORDEM_CAMADAS.filter((k) => cam[k]);
  if (ks.length || res.credito) {
    const p2 = document.createElement('p');
    p2.className = 'resumo-osm';
    const txt = ks.map((k) => `${CAMADAS[k].nome.toLowerCase()} ${cam[k].modo === 'cor' ? COLORIDO[k] : 'no relevo'}`);
    p2.textContent = `Na peça: ${txt.length ? txt.join(', ') : 'nada do OpenStreetMap'}${res.credito ? ' · "© OpenStreetMap" gravado no fundo' : ''}.`;
    caixa.append(p2);
  }
  if (e.trocas) {
    const s = document.createElement('small');
    s.textContent = `Conta por alto (${TROCA.segundos} s e ${fmt(TROCA.gramas, 1)} g por troca). O número certo aparece no Bambu Studio depois de fatiar.`;
    caixa.append(s);
  }
  caixa.hidden = false;
  // o mar só aparece se algum ponto da área ficar abaixo do nível da água
  const r = res.receita;
  $('dica-mar').textContent = temMar(r, estado.dados)
    ? 'O que fica abaixo do nível da água ganha uma capa desta cor.'
    : `Nesta área nada fica abaixo do nível da água (${fmt(r.nivelAgua, 0)} m): sem mar. Suba o nível da água para fazer um lago.`;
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
    // M2a: a purga da troca de cor vai para o enchimento das peças (joga menos filamento fora)
    modeloProjeto = { ...(await resp.json()), flush_into_infill: '1' };
  }
  return modeloProjeto;
}

/** O 3MF do relevo com a malha completa (passo de 0,5 mm): { blob, nome }. */
async function gerar3mf() {
  if (!estado.resultado || !dadosValem()) throw new Error('Gere o relevo desta área primeiro.');
  const receita = lerCampos();
  const res = await montar(receita, PASSO_EXPORTAR);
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
const chaveDosDados = (chave) => PREFIXO_DADOS + chave.slice(PREFIXO_GUARDADO.length); // as alturas de um guardado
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
    if (g && g.receita) lista.push({ ...g, chave, receita: normalizar(migrarPaleta(g.receita)) });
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
    nome.textContent = comNumero(g.nome, g);
    const det = document.createElement('small');
    det.textContent = descricao(g.receita);
    abrir.append(nome, det);
    const apagar = document.createElement('button');
    apagar.type = 'button';
    apagar.className = 'botao-icone apagar-guardado';
    apagar.dataset.apagar = g.chave;
    apagar.title = `Apagar "${comNumero(g.nome, g)}"`;
    apagar.setAttribute('aria-label', `Apagar ${comNumero(g.nome, g)}`);
    apagar.textContent = '×';
    li.append(abrir, apagar);
    ul.append(li);
  }
  $('sem-guardados').hidden = estado.guardados.length > 0;
}

async function guardar() {
  const r = lerCampos();
  const nome = nomeDoRelevo(r).trim();
  await carregarGuardados(); // (outra aba pode ter guardado)
  const onde = await escolherOndeGuardar({
    guardados: estado.guardados, base: PREFIXO_GUARDADO + sufixoGuardado(r), identidade: sufixoGuardado(r),
    identidadeDe: (g) => sufixoGuardado(g.receita), nome, detalhe: (g) => descricao(g.receita), aberto: estado.aberto,
  });
  if (!onde) return;
  const comDados = dadosValem();
  if (comDados) await armazenamento.gravar('projetos', chaveDosDados(onde.chave), estado.dados);
  else await armazenamento.apagar('projetos', chaveDosDados(onde.chave)).catch(() => {});
  const g = { tipo: 'mapas-relevo', nome, receita: r, comDados, copia: onde.copia, alterado: Date.now() };
  await armazenamento.gravar('projetos', onde.chave, g);
  estado.aberto = onde.chave;
  await carregarGuardados();
  avisar(`"${comNumero(nome, g)}" ${onde.atualiza ? 'atualizado nos guardados' : 'guardado'}${comDados ? '' : ' (sem as alturas: gere o relevo para guardar com elas)'}.`, 'ok', 4000);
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
  const dados = g.comDados ? await armazenamento.ler('projetos', chaveDosDados(g.chave), null) : null;
  if (dados && dados.alturas && !dados.faltaram && dados.chave === chaveArea(estado.receita)) {
    estado.dados = dados;
    armazenamento.gravar('preferencias', CHAVE_DADOS, dados).catch(() => {});
    mostrarContasOsm();
    await pedirPrevia(true);
    await trocarVista('relevo');
  } else {
    await trocarVista('mapa');
  }
  ligarBotoes();
  estado.aberto = chave;
  avisar(`"${comNumero(g.nome, g)}" aberto.`, 'ok', 2500);
}

async function apagarGuardado(chave) {
  const g = estado.guardados.find((x) => x.chave === chave);
  if (!g) return;
  await apagarComDesfazer({ chaves: [chave, chaveDosDados(chave)], nome: `"${comNumero(g.nome, g)}"`, recarregar: carregarGuardados });
}

// --- início ---------------------------------------------------------------------

async function iniciar() {
  iniciarTema().catch((e) => console.warn('Tema:', e));
  document.querySelectorAll('[data-versao]').forEach((el) => { el.textContent = VERSAO_MAPAS; });
  const guardada = await armazenamento.ler('preferencias', CHAVE_ULTIMO, null).catch(() => null);
  estado.receita = normalizar(migrarPaleta(guardada) || RELEVO_PADRAO);
  await carregarFilamentosMapas(); // as cores do último mapa (ou as que o Yuri escolheu)
  montarAms();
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
    else if (nome === 'superficie') { atualizarCampos(); ajusteMudou(); }
    else if (nome === 'modoCores') modoMudou(e.target.value);
    else if (nome === 'numFaixas') {
      estado.receita = { ...estado.receita, modoCores: 'personalizado' };
      marcarModo('personalizado');
      numFaixasMudou();
    } else if (nome === 'mar' || /^faixa-|^camada-|^fil-/.test(nome)) coresMudaram(nome);
    else if (/^nome-ams-|^cor-ams-/.test(nome)) amsMudou(Number(nome.slice(-1))).catch((erro) => avisar(`Não consegui guardar o filamento: ${erro.message}`, 'erro', 0));
    else if (['exagero', 'base', 'nivelAgua', 'degraus', 'funduraCor', 'credito', 'densidadeRuas', 'ruasAltas'].includes(nome) || /^desde-/.test(nome)) ajusteMudou();
  });
  form.addEventListener('input', (e) => {
    const nome = e.target.name;
    if (nome === 'formato') atualizarCampos();
    else if ((['exagero', 'base', 'nivelAgua', 'degraus', 'funduraCor'].includes(nome) || /^desde-/.test(nome)) && e.target.value !== '') ajusteMudou();
  });
  document.querySelectorAll('input[name="vista"]').forEach((el) => el.addEventListener('change', () => { if (el.checked) trocarVista(el.value); }));
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-acao]');
    if (!b || b.disabled) return;
    if (b.dataset.acao === 'gerar') gerar();
    else if (b.dataset.acao === 'cancelar-download') { if (estado.cancelar) estado.cancelar.abort(); }
    else if (b.dataset.acao === 'exportar') exportar();
    else if (b.dataset.acao === 'oficina') abrirNaOficina();
    else if (b.dataset.acao === 'guardar') guardar().catch((erro) => avisar(`Não consegui guardar: ${erro.message}`, 'erro', 0));
    else if (b.dataset.acao === 'enquadrar' && estado.visualizador) estado.visualizador.enquadrar('iso', { animar: true });
    else if (b.dataset.acao === 'dividir-faixas') dividirPorIgual();
    else if (b.dataset.acao === 'cores-do-mapa') {
      coresDoMapa().then((ok) => avisar(ok ? 'Cores tiradas do mapa da área.' : 'Não consegui ler as cores do mapa. Espere o mapa carregar e tente de novo.', ok ? 'ok' : 'erro', ok ? 2500 : 5000))
        .catch((erro) => avisar(`Não consegui pegar as cores: ${erro.message}`, 'erro', 0));
    }
    else if (b.dataset.acao === 'baixar-osm') baixarAguaEVerde().then((ok) => { if (ok) { avisar('Água, verde e ruas baixados de novo do OpenStreetMap.', 'ok', 3000); pedirPrevia(true); } });
    else if (b.dataset.acao === 'editar-ams') {
      const ed = $('editor-ams');
      ed.hidden = !ed.hidden;
      b.setAttribute('aria-expanded', String(!ed.hidden));
    }
  });
  // as alturas da última área ficam guardadas: o relevo volta sem internet
  const dados = await armazenamento.ler('preferencias', CHAVE_DADOS, null).catch(() => null);
  if (dados && dados.alturas && dados.chave) estado.dados = dados;
  mostrarContasOsm();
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

  ligarAtualizacao().catch((e) => console.warn('Service worker não registrado:', e));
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
