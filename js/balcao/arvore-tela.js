// Tela da árvore de palavras no Balcão (bloco 4.5): o formulário da esquerda e a prévia
// plana no palco. A árvore é refeita a cada mudança (espera o dedo parar) e a mesma
// receita com a mesma variação sai sempre igual.

import * as armazenamento from '../base/armazenamento.js';
import { FONTES, carregarFonte, semFigurinhas } from '../base/fontes.js';
import { desenharArvore, normalizarArvore, listaDePalavras, caminhoSvg, ErroArvore } from './arvore.js';
import { ARVORE_PADRAO, EXEMPLOS_ARVORE, MAX_PALAVRAS } from './padroes.js';

const $ = (id) => document.getElementById(id);
const fmt = (x, casas = 1) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: casas });
const CHAVE_ULTIMA = 'balcao-arvore'; // em 'preferencias': a última árvore (volta igual ao reabrir)
const ESPERA_MS = 250;
const CAMPOS_MM = ['largura', 'tracoMinimo', 'tamanhoPalavras', 'inclinacao'];
const DICAS_MODO = {
  valores: `Uma por linha (até ${MAX_PALAVRAS}). A primeira sai um pouco maior.`,
  familia: `Um nome por linha (até ${MAX_PALAVRAS}), todos do mesmo tamanho.`,
};
const familiaCss = (f) => `"L ${f.arquivo.replace(/-[^-]*\.ttf$/, '')}"`;

/** A grade de fontes da árvore (o mesmo jeito da do chaveiro, com outro nome de campo). */
function montarFontes(caixa) {
  caixa.replaceChildren();
  for (const f of FONTES) {
    const l = document.createElement('label');
    l.className = 'fonte';
    l.title = `${f.nome} (${f.licenca})`;
    const r = document.createElement('input');
    r.type = 'radio';
    r.name = 'fonteArvore';
    r.value = f.id;
    const amostra = document.createElement('span');
    amostra.className = 'amostra';
    amostra.style.fontFamily = `${familiaCss(f)}, system-ui, sans-serif`;
    amostra.textContent = f.nome;
    const nome = document.createElement('span');
    nome.className = 'nome-fonte';
    nome.textContent = f.nome;
    l.append(r, amostra, nome);
    caixa.append(l);
  }
}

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
  montarFontes($('fontes-arvore'));

  function marcar(nome, valor) {
    const el = form.querySelector(`input[name="${nome}"][value="${valor}"]`);
    if (el) el.checked = true;
  }

  function preencher(r) {
    for (const k of CAMPOS_MM) form.elements[k].value = String(r[k]);
    marcar('densidade', r.densidade);
    marcar('modo', r.modo);
    marcar('fonteArvore', r.fonte);
    form.elements.palavras.value = r.palavras;
    form.elements.engrossar.checked = r.engrossar;
    $('numero-variacao').textContent = `Variação ${r.semente}`;
    atualizarAmostras();
  }

  /** As amostras das fontes mostram a primeira palavra; a dica muda com o tipo. */
  function atualizarAmostras() {
    const modo = (form.querySelector('input[name="modo"]:checked') || {}).value || 'valores';
    $('dica-palavras').textContent = DICAS_MODO[modo];
    const primeira = semFigurinhas(listaDePalavras({ palavras: form.elements.palavras.value })[0]);
    $('fontes-arvore').querySelectorAll('.fonte').forEach((l) => {
      l.querySelector('.amostra').textContent = primeira || l.querySelector('.nome-fonte').textContent;
    });
  }

  function lerCampos() {
    const r = { ...estado.receita };
    for (const k of CAMPOS_MM) {
      const v = form.elements[k].value;
      if (v !== '' && Number.isFinite(Number(v))) r[k] = Number(v);
    }
    const marcado = (nome) => { const el = form.querySelector(`input[name="${nome}"]:checked`); return el ? el.value : null; };
    r.densidade = marcado('densidade') || r.densidade;
    r.modo = marcado('modo') || r.modo;
    r.fonte = marcado('fonteArvore') || r.fonte;
    r.palavras = form.elements.palavras.value;
    r.engrossar = form.elements.engrossar.checked;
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
      const fonte = listaDePalavras(receita).length ? await carregarFonte(receita.fonte) : null;
      if (pedido !== estado.pedido) return; // chegou um pedido mais novo enquanto a fonte baixava
      const t0 = performance.now();
      const r = desenharArvore(receita, fonte);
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
    const nPal = r.info.palavras;
    const palavras = nPal ? ` · ${nPal} ${nPal === 1 ? 'palavra' : 'palavras'} de ${fmt(r.info.alturaPalavras)} mm ou mais` : '';
    $('medidas-arvore').innerHTML = `<strong>${fmt(m.largura)} × ${fmt(m.altura)} mm</strong> · ${unica ? '<span class="ok">✓ peça única</span>' : `<span class="ruim">${r.info.pecas} pedaços</span>`}${palavras} · galho mais fino ${fmt(r.info.galhoMaisFino)} mm`;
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

  // trocar o tipo troca o texto de exemplo (se o texto ainda é o exemplo do outro tipo)
  form.addEventListener('change', (e) => {
    if (e.target.name !== 'modo') return;
    const atual = form.elements.palavras.value.trim();
    if (!atual || Object.values(EXEMPLOS_ARVORE).some((ex) => ex.trim() === atual)) form.elements.palavras.value = EXEMPLOS_ARVORE[e.target.value];
  });
  form.addEventListener('input', () => { atualizarAmostras(); pedirPrevia(); });
  form.addEventListener('change', () => { atualizarAmostras(); pedirPrevia(); });
  form.addEventListener('submit', (e) => { e.preventDefault(); pedirPrevia(true); });
  form.addEventListener('click', (e) => {
    const b = e.target.closest('[data-arvore]');
    if (!b || b.disabled) return;
    if (b.dataset.arvore === 'variacao') outraVariacao();
    else if (b.dataset.arvore === 'padrao') {
      // os ajustes voltam ao padrão; as palavras, o tipo e a fonte ficam
      const { semente, modo, palavras, fonte } = estado.receita;
      estado.receita = normalizarArvore({ ...ARVORE_PADRAO, semente, modo, palavras, fonte });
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
