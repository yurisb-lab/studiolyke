// Tela da árvore de palavras no Balcão (bloco 4.5): o formulário da esquerda e a prévia
// plana no palco. A árvore é refeita a cada mudança (espera o dedo parar) e a mesma
// receita com a mesma variação sai sempre igual.

import * as armazenamento from '../base/armazenamento.js';
import { desenharArvore, normalizarArvore, caminhoSvg, ErroArvore } from './arvore.js';
import { ARVORE_PADRAO } from './padroes.js';

const $ = (id) => document.getElementById(id);
const fmt = (x, casas = 1) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: casas });
const CHAVE_ULTIMA = 'balcao-arvore'; // em 'preferencias': a última árvore (volta igual ao reabrir)
const ESPERA_MS = 250;
const CAMPOS_MM = ['largura', 'tracoMinimo'];

export function criarTelaArvore() {
  const estado = {
    receita: normalizarArvore(ARVORE_PADRAO),
    resultado: null, // { forma, medidas, avisos, info, receita }
    pedido: 0,
    calculando: false,
    ativa: false,
    ms: 0, // quanto a última árvore levou para sair
  };
  window.__arvore = estado; // para os testes no navegador
  const form = $('form-arvore');

  function preencher(r) {
    for (const k of CAMPOS_MM) form.elements[k].value = String(r[k]);
    const el = form.querySelector(`input[name="densidade"][value="${r.densidade}"]`);
    if (el) el.checked = true;
    $('numero-variacao').textContent = `Variação ${r.semente}`;
  }

  function lerCampos() {
    const r = { ...estado.receita };
    for (const k of CAMPOS_MM) {
      const v = form.elements[k].value;
      if (v !== '' && Number.isFinite(Number(v))) r[k] = Number(v);
    }
    const d = form.querySelector('input[name="densidade"]:checked');
    if (d) r.densidade = d.value;
    return normalizarArvore(r);
  }

  let espera = 0;
  function pedirPrevia(imediato = false) {
    clearTimeout(espera);
    estado.calculando = true;
    $('previa-arvore').classList.add('gerando');
    if (imediato) return refazer();
    espera = setTimeout(refazer, ESPERA_MS);
    return null;
  }

  async function refazer() {
    const pedido = ++estado.pedido;
    // deixa a tela mostrar "Gerando…" antes da conta
    await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 0)));
    if (pedido !== estado.pedido) return;
    try {
      const receita = lerCampos();
      estado.receita = receita;
      // nada mudou (o "change" depois do "input" do mesmo campo): fica a árvore de agora
      if (estado.resultado && JSON.stringify(estado.resultado.receita) === JSON.stringify(receita)) return;
      armazenamento.gravar('preferencias', CHAVE_ULTIMA, receita).catch(() => {});
      const t0 = performance.now();
      const r = desenharArvore(receita);
      estado.ms = performance.now() - t0;
      if (pedido !== estado.pedido) return;
      estado.resultado = r;
      mostrar(r);
    } catch (e) {
      if (!(e instanceof ErroArvore)) console.error(e);
      mostrarErro(e instanceof ErroArvore ? e.message : `Não consegui montar a árvore: ${e.message}`);
    } finally {
      if (pedido === estado.pedido) {
        estado.calculando = false;
        $('previa-arvore').classList.remove('gerando');
      }
    }
  }

  function mostrar(r) {
    const m = r.medidas;
    const folga = Math.max(m.largura, m.altura) * 0.04;
    const svg = $('svg-arvore');
    svg.setAttribute('viewBox', `${(m.x0 - folga).toFixed(2)} ${(-m.y1 - folga).toFixed(2)} ${(m.largura + 2 * folga).toFixed(2)} ${(m.altura + 2 * folga).toFixed(2)}`);
    $('caminho-arvore').setAttribute('d', caminhoSvg(r.forma));
    const unica = r.info.pecas === 1;
    $('medidas-arvore').innerHTML = `<strong>${fmt(m.largura)} × ${fmt(m.altura)} mm</strong> · ${unica ? '<span class="ok">✓ peça única</span>' : `<span class="ruim">${r.info.pecas} pedaços</span>`} · galho mais fino ${fmt(r.info.galhoMaisFino)} mm`;
    $('medidas-arvore').dataset.largura = m.largura.toFixed(2);
    mostrarAvisos(r.avisos);
  }

  function mostrarAvisos(avisos, erro = null) {
    const lista = $('avisos-arvore');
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

  function mostrarErro(texto) {
    estado.resultado = null;
    $('caminho-arvore').setAttribute('d', '');
    $('medidas-arvore').textContent = 'Sem prévia';
    mostrarAvisos([], texto);
  }

  function outraVariacao() {
    estado.receita = { ...lerCampos(), semente: (estado.receita.semente % 999999) + 1 };
    preencher(estado.receita);
    pedirPrevia(true);
  }

  form.addEventListener('input', () => pedirPrevia());
  form.addEventListener('change', () => pedirPrevia());
  form.addEventListener('submit', (e) => { e.preventDefault(); pedirPrevia(true); });
  form.addEventListener('click', (e) => {
    const b = e.target.closest('[data-arvore]');
    if (!b || b.disabled) return;
    if (b.dataset.arvore === 'variacao') outraVariacao();
    else if (b.dataset.arvore === 'padrao') {
      estado.receita = normalizarArvore({ ...ARVORE_PADRAO, semente: estado.receita.semente });
      preencher(estado.receita);
      pedirPrevia(true);
    }
  });

  return {
    estado,
    async iniciar() {
      const guardada = await armazenamento.ler('preferencias', CHAVE_ULTIMA, null).catch(() => null);
      estado.receita = normalizarArvore(guardada || ARVORE_PADRAO);
      preencher(estado.receita);
    },
    /** Mostra a árvore (a primeira prévia sai na hora). */
    ativar() {
      estado.ativa = true;
      if (!estado.resultado) return pedirPrevia(true);
      return null;
    },
    desativar() { estado.ativa = false; },
    /** A árvore pode ir para o 3MF? (etapa 4.5c) */
    prontaParaExportar: () => false,
  };
}
