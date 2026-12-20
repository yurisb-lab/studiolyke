// Balcão (L.Y.K.E 3D): pedidos rápidos sem mexer em malha. Etapa 4.1a: chaveiro com nome;
// 4.1b: traços finos, letras embutidas, nome de mesa e chaveiros guardados pelo nome;
// bloco 4.5: árvore de palavras (js/balcao/arvore-tela.js), escolhida no alto do formulário;
// 4.3a: lote de nomes (a lista vira chaveiros iguais arrumados nas placas, js/balcao/lote.js).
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
import { iniciarTema } from '../base/tema.js';
import { carregarFilamentosAms } from '../base/filamentos-ams.js';
import { guardarNaCaixa, endereco } from '../base/caixa-entrada.js';
import { caixaDaMalha } from '../base/malha.js';
import { aparenciaDasPartes, faixasDasPartes } from '../base/projeto.js';
import { FONTES, carregarFonte, fichaDaFonte } from '../base/fontes.js';
import { gerarChaveiro, normalizar, ErroChaveiro } from './chaveiro.js';
import { CHAVEIRO_PADRAO, SLOTS, MAX_NOMES, EXEMPLO_LOTE } from './padroes.js';
import { nomesDoLote, montarMesa, gramasDaMalha } from './lote.js';
import { criarTelaArvore } from './arvore-tela.js';

const $ = (id) => document.getElementById(id);
const fmt = (x, casas = 1) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: casas });
const CHAVE_ULTIMO = 'balcao-chaveiro'; // em 'preferencias': o último chaveiro (volta igual ao reabrir)
// os guardados ficam na coleção 'projetos' com este começo de chave (a lista de projetos
// da Oficina esconde as chaves que começam com "__")
const PREFIXO_GUARDADO = '__balcao:';
const NOMES_ESTILO = { relevo: 'relevo', embutido: 'embutido', mesa: 'nome de mesa' };
const DICAS_ESTILO = {
  relevo: 'As letras ficam 1 mm acima da base: dá para sentir com o dedo.',
  embutido: 'As letras ficam rentes, num rebaixo da base: topo liso, a cor muda só nas últimas camadas.',
  mesa: 'As letras ficam em pé, sobre um trilho, numa base deitada: para mesa, estante ou bolo.',
};
const ESPERA_MS = 120; // espera o dedo parar de digitar antes de refazer
const CHAVE_PRODUTO = 'balcao-produto'; // em 'preferencias': o último produto aberto
const CHAVE_LOTE = 'balcao-lote'; // em 'preferencias': { modo: 'um'|'lote', texto } (a lista do lote)
const MAX_CACHE = 240; // chaveiros do lote guardados prontos (mudar só um nome não refaz os outros)
const PRODUTOS = ['chaveiro', 'arvore'];

const estado = {
  visualizador: null,
  receita: normalizar(CHAVEIRO_PADRAO),
  resultado: null, // { malha, medidas, avisos, receita }
  pedido: 0, // número do pedido de prévia (o último vence)
  ocupado: false,
  larguraMostrada: 0,
  estiloMostrado: null,
  guardados: [], // [{ chave, nome, receita, alterado }]
  produto: 'chaveiro', // 'chaveiro' | 'arvore'
  modo: 'um', // 'um' (um nome) | 'lote' (lista de nomes)
  textoLote: EXEMPLO_LOTE,
  lote: null, // { malha, itens: [{ nome, r }], placas, gramas, receita }
  layout: '', // o layout da mesa que está na tela ('um' ou 'lote:<placas>')
};
const cache = new Map(); // chave (nome + receita) -> chaveiro pronto
const pausa = () => new Promise((ok) => setTimeout(ok, 0));
let telaArvore = null;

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

const CAMPOS_MM = ['altura', 'largura', 'diametroFuro', 'borda', 'base', 'relevo', 'espacamento', 'anel', 'espessuraMesa'];

/** Põe a receita nos campos. */
function preencher(r) {
  const f = $('form-chaveiro');
  f.elements.texto.value = r.texto;
  for (const k of CAMPOS_MM) f.elements[k].value = String(r[k]);
  f.elements.engrossar.checked = !!r.engrossar;
  f.elements.lote.value = estado.textoLote;
  for (const [nome, valor] of [['quantos', estado.modo]]) {
    const el = f.querySelector(`input[name="${nome}"][value="${valor}"]`);
    if (el) el.checked = true;
  }
  for (const [nome, valor] of [['fonte', r.fonte], ['medida', r.medida], ['furo', r.furo], ['estilo', r.estilo], ['filBase', String(r.filBase)], ['filLetras', String(r.filLetras)]]) {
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
  for (const k of CAMPOS_MM) {
    const v = f.elements[k].value;
    if (v !== '' && Number.isFinite(Number(v))) r[k] = Number(v);
  }
  const marcado = (nome) => { const el = f.querySelector(`input[name="${nome}"]:checked`); return el ? el.value : null; };
  r.fonte = marcado('fonte') || r.fonte;
  r.medida = marcado('medida') || r.medida;
  r.furo = marcado('furo') || r.furo;
  r.estilo = marcado('estilo') || r.estilo;
  r.engrossar = f.elements.engrossar.checked;
  r.filBase = Number(marcado('filBase')) || r.filBase;
  r.filLetras = Number(marcado('filLetras')) || r.filLetras;
  estado.modo = marcado('quantos') === 'lote' ? 'lote' : 'um';
  estado.textoLote = f.elements.lote.value;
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
  const estilo = (f.querySelector('input[name="estilo"]:checked') || {}).value || 'relevo';
  const mesa = estilo === 'mesa';
  $('secao-furo').hidden = mesa; // o nome de mesa não tem furo
  $('linha-anel').hidden = mesa;
  $('linha-relevo').hidden = mesa;
  $('linha-espessura-mesa').hidden = !mesa;
  $('rotulo-relevo').textContent = estilo === 'embutido' ? 'Fundo das letras embutidas' : 'Letras acima da base';
  $('dica-estilo').textContent = DICAS_ESTILO[estilo];
  const lote = (f.querySelector('input[name="quantos"]:checked') || {}).value === 'lote';
  $('linha-um').hidden = lote;
  $('linha-lote').hidden = !lote;
  $('rotulo-nome').textContent = lote ? 'Nomes' : 'Nome';
  $('rotulo-nome').htmlFor = lote ? 'campo-lote' : 'campo-texto';
  let texto = f.elements.texto.value.trim();
  if (lote) {
    const { nomes, cortados } = nomesDoLote(f.elements.lote.value);
    texto = nomes[0] || '';
    $('dica-lote').textContent = nomes.length
      ? `${nomes.length} ${nomes.length === 1 ? 'nome' : 'nomes'}${cortados ? ` (passou de ${MAX_NOMES}: ${cortados} ficaram de fora)` : ''}. Um por linha; pode colar a lista do WhatsApp.`
      : `Um nome por linha (até ${MAX_NOMES}). Pode colar a lista do WhatsApp.`;
  }
  $('fontes').querySelectorAll('.fonte').forEach((l) => {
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
  armazenamento.gravar('preferencias', CHAVE_LOTE, { modo: estado.modo, texto: estado.textoLote }).catch(() => {});
  let fonte;
  try {
    fonte = await carregarFonte(receita.fonte);
  } catch (e) {
    if (pedido === estado.pedido) mostrarErro(`${e.message} Confira a internet e tente de novo.`);
    return;
  }
  if (pedido !== estado.pedido) return; // chegou um pedido mais novo enquanto a fonte baixava
  if (estado.modo === 'lote') { await refazerLote(pedido, receita, fonte); return; }
  estado.lote = null;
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

/** Nome de cada filamento, em minúsculas ("preto", "branco"…). */
const corDoSlot = (n) => (SLOTS[n - 1] ? SLOTS[n - 1].nome.toLowerCase() : `filamento ${n}`);

/** "≈ 14 g (preto 10 g, branco 4 g)": a estimativa pelo volume. */
function textoGramas(g) {
  const partes = Object.entries(g.porFilamento).filter(([, x]) => x > 0.05).map(([f, x]) => `${corDoSlot(Number(f))} ${fmt(x, x < 10 ? 1 : 0)} g`);
  return `≈ ${fmt(g.total, g.total < 10 ? 1 : 0)} g${partes.length > 1 ? ` (${partes.join(', ')})` : ''}`;
}

function mostrar(r) {
  const v = estado.visualizador;
  const novoLayout = estado.layout !== 'um';
  if (novoLayout) {
    v.definirLayout({ placas: 1, espacoDaPlaca: false });
    estado.layout = 'um';
  }
  const caixa = caixaDaMalha(r.malha);
  v.mostrar({ posicoes: r.malha.posicoes, indices: r.malha.indices }, caixa, {
    faixas: faixasDasPartes(r.malha),
    partes: aparenciaDasPartes(r.malha),
  });
  // o nome cresceu ou encolheu bastante (ou mudou o estilo): enquadra de novo
  const w = r.medidas.largura;
  if (novoLayout || !estado.larguraMostrada || w > estado.larguraMostrada * 1.25 || w < estado.larguraMostrada * 0.7 || estado.estiloMostrado !== r.receita.estilo) {
    v.enquadrar('iso');
    estado.larguraMostrada = w;
    estado.estiloMostrado = r.receita.estilo;
  }
  const m = r.medidas;
  const cor = corDoSlot;
  const engrossou = m.engrossados ? ` · ${m.engrossados} traço${m.engrossados > 1 ? 's' : ''} engrossado${m.engrossados > 1 ? 's' : ''}` : '';
  $('medidas').innerHTML = `<strong>${fmt(m.largura)} × ${fmt(m.altura)} × ${fmt(m.espessura)} mm</strong> · letras de ${fmt(m.alturaLetra)} mm · base ${cor(r.receita.filBase)}, letras ${cor(r.receita.filLetras)} · ${textoGramas(gramasDaMalha(r.malha))}${engrossou}`;
  $('medidas').dataset.largura = m.largura.toFixed(2);
  mostrarAvisos(r.avisos, r.receita.filBase === r.receita.filLetras ? ['Base e letras no mesmo filamento: o nome não vai aparecer em outra cor.'] : []);
  ligarBotoes(true);
}

// --- lote de nomes (etapa 4.3a) ------------------------------------------------------

/** Os chaveiros de todos os nomes (os que já estavam prontos não são refeitos), na mesa. */
async function refazerLote(pedido, receita, fonte) {
  const { nomes, cortados, longos } = nomesDoLote(estado.textoLote);
  if (!nomes.length) { mostrarErro('Cole a lista de nomes, um por linha.'); return; }
  const base = JSON.stringify({ ...receita, texto: '' });
  const itens = [];
  const t0 = performance.now();
  for (let i = 0; i < nomes.length; i++) {
    const chave = `${nomes[i]}\u0000${base}`;
    let r = cache.get(chave);
    if (!r) {
      // de vez em quando deixa a tela respirar (e um pedido mais novo passar na frente)
      if (performance.now() - t0 > 60) {
        $('medidas').textContent = `Gerando ${i + 1} de ${nomes.length}…`;
        await pausa();
        if (pedido !== estado.pedido) return;
      }
      try {
        r = gerarChaveiro({ ...receita, texto: nomes[i] }, fonte);
      } catch (e) {
        if (!(e instanceof ErroChaveiro)) console.error(e);
        r = { erro: e.message };
      }
      if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
      cache.set(chave, r);
    }
    itens.push({ nome: nomes[i], r });
  }
  const bons = itens.filter((x) => !x.r.erro);
  if (!bons.length) { mostrarErro(itens[0].r.erro); return; }
  const { malha, placas, grandes } = montarMesa(bons.map((x) => ({ malha: x.r.malha })));
  // avisos iguais juntam os nomes: "Ana, Pedro: …"
  const porAviso = new Map();
  const juntar = (texto, nome) => { if (!porAviso.has(texto)) porAviso.set(texto, []); porAviso.get(texto).push(nome); };
  for (const x of itens) {
    if (x.r.erro) juntar(`ficou de fora: ${x.r.erro}`, x.nome);
    else for (const a of x.r.avisos) juntar(a, x.nome);
  }
  const avisos = [...porAviso].map(([t, quem]) => `${quem.length > 4 ? `${quem.slice(0, 4).join(', ')} e mais ${quem.length - 4}` : quem.join(', ')}: ${t}`);
  for (const i of grandes) avisos.push(`${bons[i].nome}: maior que a mesa da A1 (256 mm); diminua o tamanho.`);
  if (cortados) avisos.push(`A lista passou de ${MAX_NOMES} nomes: ${cortados} ficaram de fora. Faça outro lote com o resto.`);
  if (longos.length) avisos.push(`Nomes com mais de 40 letras foram cortados: ${longos.slice(0, 3).join(', ')}${longos.length > 3 ? '…' : ''}.`);
  estado.resultado = null;
  estado.lote = { malha, itens, placas, gramas: gramasDaMalha(malha), receita, nomes: bons.map((x) => x.nome), avisos };
  mostrarLote(estado.lote);
}

function mostrarLote(l) {
  const v = estado.visualizador;
  const layout = `lote:${l.placas}`;
  const novoLayout = estado.layout !== layout;
  if (novoLayout) {
    v.definirLayout({ placas: l.placas, espacoDaPlaca: true });
    estado.layout = layout;
  }
  v.mostrar({ posicoes: l.malha.posicoes, indices: l.malha.indices }, caixaDaMalha(l.malha), {
    faixas: faixasDasPartes(l.malha),
    partes: aparenciaDasPartes(l.malha),
  });
  if (novoLayout) v.enquadrar('iso');
  const n = l.nomes.length;
  $('medidas').innerHTML = `<strong>${n} ${n === 1 ? 'chaveiro' : 'chaveiros'}</strong> · ${l.placas} ${l.placas === 1 ? 'placa' : 'placas'} da A1 · ${textoGramas(l.gramas)}`;
  $('medidas').dataset.largura = '';
  const r = l.receita;
  mostrarAvisos(l.avisos, r.filBase === r.filLetras ? ['Base e letras no mesmo filamento: os nomes não vão aparecer em outra cor.'] : []);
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
  estado.lote = null;
  mostrarAvisos([], [], texto);
  $('medidas').textContent = 'Sem prévia';
  ligarBotoes(false);
}

/** Tem chaveiro (ou lote) pronto para exportar? */
const pronto = () => !!(estado.resultado || estado.lote);

function ligarBotoes(sim) {
  if (estado.produto === 'arvore') sim = !!(telaArvore && telaArvore.prontaParaExportar());
  document.querySelectorAll('[data-acao="exportar"], [data-acao="oficina"]').forEach((b) => { b.disabled = !sim || estado.ocupado; });
  document.querySelectorAll('[data-acao="zip"]').forEach((b) => { b.disabled = !sim || estado.ocupado || !estado.lote; });
}

// --- produto (chaveiro ou árvore de palavras) -------------------------------------

function trocarProduto(produto, { gravar = true } = {}) {
  if (!PRODUTOS.includes(produto)) produto = 'chaveiro';
  estado.produto = produto;
  const arvore = produto === 'arvore';
  $('form-chaveiro').hidden = arvore;
  $('form-arvore').hidden = !arvore;
  $('area-3d').hidden = arvore;
  $('previa-arvore').hidden = !arvore;
  const r = document.querySelector(`input[name="produto"][value="${produto}"]`);
  if (r) r.checked = true;
  document.title = arvore ? 'Árvore de palavras — Balcão' : 'Balcão — L.Y.K.E 3D';
  if (gravar) armazenamento.gravar('preferencias', CHAVE_PRODUTO, produto).catch(() => {});
  const hash = arvore ? '#arvore' : '';
  if (location.hash !== hash) history.replaceState(null, '', `${location.pathname}${location.search}${hash}`);
  if (arvore) telaArvore.ativar();
  else telaArvore.desativar();
  ligarBotoes(arvore || pronto());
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

const tipoDoArquivo = (receita) => (receita.estilo === 'mesa' ? 'Nome_de_mesa' : 'Chaveiro');

/** O 3MF do chaveiro (ou do lote) na tela: { blob, nome }. */
async function gerar3mf() {
  await pedirPrevia(true);
  const r = estado.resultado, l = estado.lote;
  if (!r && !l) throw new Error('O chaveiro ainda não está pronto.');
  const { gravar3mf } = await import('../base/io/3mf-gravar.js');
  let miniatura = null;
  try {
    const png = await estado.visualizador.capturarMiniatura(512);
    miniatura = png || null;
  } catch { /* sem miniatura */ }
  const g = await gravar3mf(l ? l.malha : r.malha, { miniatura, modeloProjeto: await configuracaoDaA1() });
  const nome = l
    ? `${tipoDoArquivo(l.receita)}s_lote_${l.nomes.length}_nomes.3mf`
    : `${tipoDoArquivo(r.receita)}_${r.receita.texto.trim()}.3mf`;
  return { blob: new Blob(g.pedacos, { type: 'model/3mf' }), nome: nomeSeguro(nome) };
}

/** Um 3MF por nome, todos num ZIP (para mandar um arquivo por criança ou por cliente). */
async function exportarZip() {
  if (estado.ocupado || estado.produto !== 'chaveiro') return;
  estado.ocupado = true;
  ligarBotoes(false);
  try {
    await pedirPrevia(true);
    const l = estado.lote;
    if (!l) throw new Error('O lote ainda não está pronto.');
    const [{ gravar3mf }, { GravadorZip }] = await Promise.all([import('../base/io/3mf-gravar.js'), import('../base/io/zip-gravar.js')]);
    const modeloProjeto = await configuracaoDaA1();
    const zip = new GravadorZip();
    const usados = new Map();
    let n = 0;
    for (const x of l.itens) {
      if (x.r.erro) continue;
      const { malha } = montarMesa([{ malha: x.r.malha }]);
      const g = await gravar3mf(malha, { modeloProjeto });
      let nome = nomeSeguro(`${tipoDoArquivo(l.receita)}_${x.nome}`);
      const vezes = (usados.get(nome) || 0) + 1;
      usados.set(nome, vezes);
      if (vezes > 1) nome += `_${vezes}`;
      await zip.adicionar(`${nome}.3mf`, g.pedacos, { comprimir: false }); // o 3MF já vem comprimido
      n++;
      if (n % 5 === 0) await pausa();
    }
    const blob = new Blob(zip.finalizar(), { type: 'application/zip' });
    const nome = nomeSeguro(`${tipoDoArquivo(l.receita)}s_${n}_arquivos.zip`);
    baixar(blob, nome);
    estado.ultimaExportacao = { nome, bytes: blob.size, arquivos: n };
    avisar(`Pronto: ${nome}, com ${n} arquivos (um por nome).`, 'ok', 7000);
  } catch (e) {
    console.error(e);
    avisar(`Não consegui gerar o ZIP: ${e.message}`, 'erro', 0);
  } finally {
    estado.ocupado = false;
    ligarBotoes(pronto());
  }
}

async function exportar() {
  if (estado.ocupado) return;
  if (estado.produto === 'arvore') return;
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
    ligarBotoes(pronto());
  }
}

async function abrirNaOficina() {
  if (estado.ocupado) return;
  if (estado.produto === 'arvore') return;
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
    ligarBotoes(pronto());
  }
}

// --- guardados -------------------------------------------------------------------

const chaveGuardado = (r) => `${PREFIXO_GUARDADO}${r.estilo}:${r.texto.trim().toLowerCase()}`;
const chaveLote = (r, nomes) => `${PREFIXO_GUARDADO}lote:${r.estilo}:${nomes.join(',').toLowerCase().slice(0, 120)}`;
const descricao = (r) => `${fichaDaFonte(r.fonte).nome} · ${r.medida === 'largura' ? `${fmt(r.largura)} mm de comprimento` : `letras de ${fmt(r.altura)} mm`} · ${NOMES_ESTILO[r.estilo]}`;
/** Nome de um lote guardado: "Lote: Ana, João, Maria e mais 3". */
function nomeDoLote(nomes) {
  return `Lote: ${nomes.slice(0, 3).join(', ')}${nomes.length > 3 ? ` e mais ${nomes.length - 3}` : ''}`;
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
    nome.textContent = g.lote ? nomeDoLote(nomesDoLote(g.lote).nomes) : g.receita.texto;
    const det = document.createElement('small');
    det.textContent = descricao(g.receita);
    abrir.append(nome, det);
    const apagar = document.createElement('button');
    apagar.type = 'button';
    apagar.className = 'botao-icone apagar-guardado';
    apagar.dataset.apagar = g.chave;
    const rotulo = g.lote ? nomeDoLote(nomesDoLote(g.lote).nomes) : g.receita.texto;
    apagar.title = `Apagar "${rotulo}"`;
    apagar.setAttribute('aria-label', `Apagar ${rotulo}`);
    apagar.textContent = '×';
    li.append(abrir, apagar);
    ul.append(li);
  }
  $('sem-guardados').hidden = estado.guardados.length > 0;
}

async function guardar() {
  const r = lerCampos();
  if (estado.modo === 'lote') {
    const { nomes } = nomesDoLote(estado.textoLote);
    if (!nomes.length) { avisar('Cole a lista de nomes antes de guardar.', 'erro'); return; }
    const chave = chaveLote(r, nomes);
    const existia = estado.guardados.some((g) => g.chave === chave);
    await armazenamento.gravar('projetos', chave, { tipo: 'balcao-lote', nome: nomeDoLote(nomes), receita: r, lote: nomes.join('\n'), alterado: Date.now() });
    await carregarGuardados();
    avisar(existia ? 'Lote atualizado nos guardados.' : `${nomeDoLote(nomes)} guardado.`, 'ok');
    return;
  }
  if (!r.texto.trim()) { avisar('Digite o nome antes de guardar.', 'erro'); return; }
  const chave = chaveGuardado(r);
  const existia = estado.guardados.some((g) => g.chave === chave);
  await armazenamento.gravar('projetos', chave, { tipo: 'balcao-chaveiro', nome: r.texto.trim(), receita: r, alterado: Date.now() });
  await carregarGuardados();
  avisar(existia ? `"${r.texto.trim()}" atualizado nos guardados.` : `"${r.texto.trim()}" guardado.`, 'ok');
}

async function abrirGuardado(chave) {
  const g = estado.guardados.find((x) => x.chave === chave);
  if (!g) return;
  estado.receita = normalizar(g.receita);
  estado.modo = g.lote ? 'lote' : 'um';
  if (g.lote) estado.textoLote = g.lote;
  preencher(estado.receita);
  await pedirPrevia(true);
  avisar(`${g.lote ? nomeDoLote(nomesDoLote(g.lote).nomes) : `"${g.receita.texto}"`} aberto.`, 'ok', 2500);
}

async function apagarGuardado(chave) {
  const g = estado.guardados.find((x) => x.chave === chave);
  if (!g) return;
  await armazenamento.apagar('projetos', chave);
  await carregarGuardados();
  avisar(`${g.lote ? 'Lote' : `"${g.receita.texto}"`} apagado dos guardados.`, 'ok', 2500);
}

// --- início ---------------------------------------------------------------------

async function iniciar() {
  iniciarTema().catch((e) => console.warn('Tema:', e));
  document.querySelectorAll('[data-versao]').forEach((el) => { el.textContent = VERSAO_BALCAO; });
  montarFontes();
  await carregarFilamentosAms(); // os nomes e cores dos slots 2 e 3 que o Yuri guardou
  montarSlots('slots-base', 'filBase');
  montarSlots('slots-letras', 'filLetras');
  const guardada = await armazenamento.ler('preferencias', CHAVE_ULTIMO, null).catch(() => null);
  estado.receita = normalizar(guardada || CHAVEIRO_PADRAO);
  const lote = await armazenamento.ler('preferencias', CHAVE_LOTE, null).catch(() => null);
  if (lote && typeof lote.texto === 'string') {
    estado.modo = lote.modo === 'lote' ? 'lote' : 'um';
    estado.textoLote = lote.texto;
  }
  preencher(estado.receita);

  const perfil = perfilEmUso(medirCapacidade(), 'auto');
  estado.visualizador = new Visualizador($('area-3d'), perfil);
  telaArvore = criarTelaArvore();
  await telaArvore.iniciar();
  document.querySelectorAll('input[name="produto"]').forEach((r) => r.addEventListener('change', () => { if (r.checked) trocarProduto(r.value); }));

  const form = $('form-chaveiro');
  form.addEventListener('input', () => { atualizarCampos(); pedirPrevia(); });
  form.addEventListener('change', () => { atualizarCampos(); pedirPrevia(); });
  form.addEventListener('submit', (e) => { e.preventDefault(); pedirPrevia(true); });
  $('campo-texto').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.currentTarget.blur(); });
  $('lista-guardados').addEventListener('click', (e) => {
    const abrir = e.target.closest('[data-chave]');
    const apagar = e.target.closest('[data-apagar]');
    if (abrir) abrirGuardado(abrir.dataset.chave);
    else if (apagar) apagarGuardado(apagar.dataset.apagar);
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-acao]');
    if (!b || b.disabled) return;
    const acao = b.dataset.acao;
    if (acao === 'exportar') exportar();
    else if (acao === 'zip') exportarZip();
    else if (acao === 'oficina') abrirNaOficina();
    else if (acao === 'enquadrar') estado.visualizador.enquadrar('iso', { animar: true });
    else if (acao === 'guardar') guardar().catch((erro) => avisar(`Não consegui guardar: ${erro.message}`, 'erro', 0));
    else if (acao === 'padrao') {
      estado.receita = normalizar({ ...CHAVEIRO_PADRAO, texto: estado.receita.texto, estilo: estado.receita.estilo });
      preencher(estado.receita);
      pedirPrevia(true);
    }
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e') { e.preventDefault(); exportar(); }
  });

  carregarGuardados().catch((e) => console.warn('Guardados não lidos:', e));
  await carregarBibliotecas();
  const pedido = location.hash === '#arvore' ? 'arvore' : await armazenamento.ler('preferencias', CHAVE_PRODUTO, 'chaveiro').catch(() => 'chaveiro');
  await pedirPrevia(true);
  trocarProduto(pedido, { gravar: false });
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
