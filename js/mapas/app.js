// Mapas (L.Y.K.E 3D): escolher um lugar no mapa e gerar o relevo para imprimir.
// Bloco M1 (relevo): M1a escolher o lugar (busca, moldura quadrada, retangular ou
// redonda, tamanho da área e da peça).

import { VERSAO_MAPAS, CDN } from '../config.js';
import * as armazenamento from '../base/armazenamento.js';
import { iniciarTema } from '../base/tema.js';
import { avisar } from '../base/ui/paineis.js';
import { criarMapa } from './mapa.js';
import { buscarLugar } from './busca.js';
import { textoDistancia } from './geo.js';
import { RELEVO_PADRAO, normalizar, proporcaoDe } from './padroes.js';

const $ = (id) => document.getElementById(id);
const fmt = (x, casas = 1) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: casas });
const CHAVE_ULTIMO = 'mapas-relevo'; // em 'preferencias': a última área e peça (volta igual ao reabrir)
const ROTULOS_LARGURA = { quadrado: 'Lado da peça', retangulo: 'Largura da peça', circulo: 'Diâmetro da peça', municipio: 'Maior lado da peça' };

const estado = {
  receita: normalizar(RELEVO_PADRAO),
  mapa: null,
  resultados: [],
  buscando: false,
};

// para os testes no navegador
window.__mapas = estado;

// --- receita e campos -----------------------------------------------------------

function gravarReceita() {
  armazenamento.gravar('preferencias', CHAVE_ULTIMO, estado.receita).catch(() => {});
}

/** Põe a receita nos campos. */
function preencher(r) {
  const f = $('form-relevo');
  f.elements.largura.value = String(r.largura);
  f.elements.profundidade.value = String(r.profundidade);
  f.elements.larguraAreaKm.value = String(Math.round(r.larguraArea / 100) / 10);
  const el = f.querySelector(`input[name="formato"][value="${r.formato}"]`);
  if (el) el.checked = true;
  atualizarCampos();
}

/** Lê os campos da peça (a área vem do mapa). */
function lerCampos() {
  const f = $('form-relevo');
  const r = { ...estado.receita };
  for (const k of ['largura', 'profundidade']) {
    const v = f.elements[k].value;
    if (v !== '' && Number.isFinite(Number(v))) r[k] = Number(v);
  }
  const marcado = f.querySelector('input[name="formato"]:checked');
  if (marcado) r.formato = marcado.value;
  return normalizar(r);
}

function atualizarCampos() {
  const f = $('form-relevo');
  const formato = (f.querySelector('input[name="formato"]:checked') || {}).value || 'quadrado';
  $('linha-profundidade').hidden = formato !== 'retangulo';
  $('rotulo-largura').textContent = ROTULOS_LARGURA[formato];
}

/** Rótulo do mapa, o lugar e a escala. */
function mostrarMedidas(area = { centro: estado.receita.centro, larguraArea: estado.receita.larguraArea }) {
  const r = estado.receita;
  const p = proporcaoDe(r);
  const largM = area.larguraArea, profM = largM / p;
  const pecaL = r.largura, pecaP = r.formato === 'retangulo' ? r.profundidade : r.largura;
  const areaTxt = r.formato === 'circulo' ? `círculo de ${textoDistancia(largM)}` : `${textoDistancia(largM)} × ${textoDistancia(profM)}`;
  const pecaTxt = r.formato === 'circulo' ? `Ø ${fmt(pecaL, 0)} mm` : `${fmt(pecaL, 0)} × ${fmt(pecaP, 0)} mm`;
  $('medidas').innerHTML = `Área: <strong>${areaTxt}</strong> · peça de <strong>${pecaTxt}</strong>`;
  const mPorMm = largM / pecaL;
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
  estado.receita = normalizar({ ...estado.receita, centro: area.centro, larguraArea: area.larguraArea });
  mostrarMedidas(area);
  gravarReceita();
}

/** Mudou o formato ou o tamanho da peça. */
function pecaMudou() {
  const antes = estado.receita;
  estado.receita = lerCampos();
  const r = estado.receita;
  if (r.formato !== antes.formato || proporcaoDe(r) !== proporcaoDe(antes)) {
    estado.mapa.definirMoldura(r.formato, proporcaoDe(r));
  }
  mostrarMedidas(estado.mapa.area());
  gravarReceita();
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
    estado.resultados = await buscarLugar(texto);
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
  estado.receita = normalizar({ ...estado.receita, lugar: r.nome });
  mostrarLugar();
  let area;
  if (r.limites && (r.limites.norte - r.limites.sul) > 1e-4) area = estado.mapa.irParaLimites(r.limites, { animar: false });
  else { estado.mapa.irPara(r.centro, 3000); area = estado.mapa.area(); }
  areaMudou(area);
  $('campo-busca').blur();
}

// --- início ---------------------------------------------------------------------

async function iniciar() {
  iniciarTema().catch((e) => console.warn('Tema:', e));
  document.querySelectorAll('[data-versao]').forEach((el) => { el.textContent = VERSAO_MAPAS; });
  const guardada = await armazenamento.ler('preferencias', CHAVE_ULTIMO, null).catch(() => null);
  estado.receita = normalizar(guardada || RELEVO_PADRAO);
  preencher(estado.receita);
  mostrarLugar();

  const L = await import(CDN.leaflet);
  estado.mapa = criarMapa(L, $('mapa'), $('moldura'), {
    aoMudar: areaMudou,
    aoMover: mostrarMedidas,
  });
  const r = estado.receita;
  estado.mapa.iniciar(r.centro, r.larguraArea, r.formato, proporcaoDe(r));
  mostrarMedidas(estado.mapa.area());

  const form = $('form-relevo');
  form.addEventListener('submit', (e) => { e.preventDefault(); buscar(); });
  form.addEventListener('change', (e) => {
    const nome = e.target.name;
    if (nome === 'larguraAreaKm') larguraAreaDigitada();
    else if (nome === 'formato' || nome === 'largura' || nome === 'profundidade') { atualizarCampos(); pecaMudou(); }
  });
  form.addEventListener('input', (e) => {
    if (e.target.name === 'formato') atualizarCampos();
  });
  form.elements.larguraAreaKm.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } });
  $('resultados').addEventListener('click', (e) => {
    const b = e.target.closest('[data-resultado]');
    if (b) escolherResultado(Number(b.dataset.resultado));
  });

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
