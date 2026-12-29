// Balcão (L.Y.K.E 3D): pedidos rápidos sem mexer em malha. Etapa 4.1a: chaveiro com nome;
// 4.1b: traços finos, letras embutidas, nome de mesa e chaveiros guardados pelo nome;
// bloco 4.5: árvore de palavras (js/balcao/arvore-tela.js), escolhida no alto do formulário;
// 4.3a: lote de nomes (a lista vira chaveiros iguais arrumados nas placas, js/base/lote.js);
// 4.3b: enfeites no chaveiro, pingentes soltos junto e o produto "Pingentes" (js/balcao/enfeites.js).
// Bloco A do plano de produtos: tag, lápis, letreiro e topo de bolo (js/balcao/planos/).
// Digita o nome, escolhe a fonte, o tamanho, o furo e as cores, e sai o 3MF pronto para
// o Bambu Studio (ou vai direto para a Oficina pela caixa de entrada).
// O chaveiro é pequeno (alguns milhares de triângulos): tudo roda na própria página.

import { VERSAO_BALCAO, CDN } from '../config.js';
import { registrarBiblioteca, temBiblioteca } from '../base/bibliotecas.js';
import { medirCapacidade, perfilEmUso } from '../base/capacidade.js';
import { Visualizador } from '../base/ui/visualizador.js';
import { avisar } from '../base/ui/paineis.js';
import { ligarAtualizacao } from '../base/ui/atualizar.js';
import { baixar, nomeSeguro } from '../base/ui/baixar.js';
import * as armazenamento from '../base/armazenamento.js';
import { iniciarTema } from '../base/tema.js';
import { carregarFilamentosAms } from '../base/filamentos-ams.js';
import { guardarNaCaixa, endereco } from '../base/caixa-entrada.js';
import { caixaDaMalha } from '../base/malha.js';
import { aparenciaDasPartes, faixasDasPartes } from '../base/projeto.js';
import { carregarFonte, fichaDaFonte, semFigurinhas } from '../base/fontes.js';
import { comNumero } from '../base/guardados.js';
import { escolherOndeGuardar, apagarComDesfazer } from '../base/ui/guardados.js';
import { gerarChaveiro, normalizar, ErroChaveiro, receitaDoPingente, fontesDoChaveiro } from './chaveiro.js';
import { chavesDosNomes } from './fontes-dos-nomes.js';
import { avisoDeIguais } from './cores-dos-nomes.js';
import { JEITOS_DO_NOME, receitasDosNomes, temTerceira, igualarAlturas, tirarTerceira, porTerceira } from './visual-dos-nomes.js';
import { criarVisuaisDosNomes } from './visuais-tela.js';
import { analisarPlacas } from './avisos-placa.js';
import { criarAvisosDaPlaca } from './avisos-placa-tela.js';
import { perguntar } from '../base/ui/perguntar.js';
import { nomeDoDetalhe, avisosDoDetalhe, FORMATOS, JEITOS } from './contornos.js';
import { acharModelo, comModelo } from './modelos.js';
import { criarColecoes } from './colecoes-tela.js';
import { temMiolo, gerarPingente, nomeDoEnfeite } from './enfeites.js';
import { criarTelaPingentes } from './pingentes-tela.js';
import { CHAVEIRO_PADRAO, SLOTS, MAX_NOMES, EXEMPLO_LOTE } from './padroes.js';
import { nomesDoLote, linhasDoNome, quantidadeDoNome, comQuantidade, montarMesa, juntarLadoALado, gramasDaMalha, avisosPorNome } from '../base/lote.js';
import { montarFontes, mostrarFonteEscolhida, seletorDeFonte, criarFontesDosNomes, montarSlots, montarFormas, montarContornos, montarModelos, mostrarModelo, desenharIcones } from './campos.js';
import { PLANOS as DE_FABRICA } from './planos/lista.js';
import { modelosDaCasa } from './planos/casa.js';
import { definirProdutos } from './planos/kit.js';
import { carregarCoresLivres } from './cores-livres.js';
import { criarTelaPlano } from './planos/tela.js';
import { criarTelaArvore } from './arvore-tela.js';
import { criarTelaBandeja } from './bandeja-tela.js';
import { criarFerramentasDoLote } from './ferramentas-do-lote.js';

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
const PLANOS = [...DE_FABRICA]; // mais os modelos da casa, que vêm da Oficina (C8d)
const PRODUTOS = ['chaveiro', 'pingentes', 'arvore', 'bandeja', ...PLANOS.map((p) => p.id)];

const estado = {
  visualizador: null,
  receita: normalizar(CHAVEIRO_PADRAO),
  resultado: null, // { malha, medidas, avisos, receita }
  pedido: 0, // número do pedido de prévia (o último vence)
  ocupado: false,
  larguraMostrada: 0,
  estiloMostrado: null,
  guardados: [], // [{ chave, nome, receita, alterado, copia }] (copia: 2 = "Ana (2)", outro pedido com o mesmo nome)
  aberto: null, // a chave do guardado que está aberto
  produto: 'chaveiro', // 'chaveiro' | 'pingentes' | 'arvore' | id de um produto plano
  modelo: null, // o modelo pronto escolhido por último (só marca o botão)
  modo: 'um', // 'um' (um nome) | 'lote' (lista de nomes)
  textoLote: EXEMPLO_LOTE,
  lote: null, // { malha, itens: [{ nome, r }], placas, gramas, receita }
  layout: '', // o layout da mesa que está na tela ('um' ou 'lote:<placas>')
};
const cache = new Map(); // chave (nome + receita) -> chaveiro pronto
const pausa = () => new Promise((ok) => setTimeout(ok, 0));
let telaArvore = null;
let telaPingentes = null;
let visuaisNomes = null; // a lista "Cada nome do seu jeito" (lote): fonte, cores e visual de cada um
let ferramentas = null; // conferir os nomes, prova, refazer e mapa (lote)
let avisosDaPlaca = null; // os cartões que explicam e resolvem a purga
let fontesPalavras = null; // as linhas "fonte de cada palavra" (um nome)
const telasPlanos = {}; // id -> tela do produto plano
let telaBandeja = null; // a bandeja do pedido (peças de vários produtos)
let editando = null; // { item, antes }: a peça da bandeja que está aberta no produto dela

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

const CAMPOS_MM = ['altura', 'largura', 'diametroFuro', 'borda', 'base', 'relevo', 'espacamento', 'anel', 'espessuraMesa', 'tamanhoEnfeite', 'tamanhoPingente', 'qtdPingente', 'tamanhoLinha2', 'larguraAro', 'recuoAro'];
// rádios do formulário do chaveiro: [nome do campo, é número]
const RADIOS = [['fonte'], ['medida'], ['furo'], ['estilo'], ['filBase', 1], ['filLetras', 1], ['enfeite'], ['posEnfeite'], ['filEnfeite', 1], ['filMiolo', 1],
  ['pingente'], ['furoPingente'], ['filPingente', 1], ['filMioloPingente', 1], ['formato'], ['jeitoNome'], ['filAro', 1], ['contorno'], ['filDetalhe', 1], ['jeitoAro']];

const O_ENFEITE = new Set(['coracao', 'laco', 'raio', 'capelo', 'dente']); // (os outros são "a")
let colecoes = null; // as coleções por tema (colecoes-tela.js)
const CAIXINHAS = ['engrossar', 'aro', 'macia', 'mioloAberto', 'brilho'];

/** Põe a receita nos campos. */
function preencher(r) {
  const f = $('form-chaveiro');
  f.elements.texto.value = r.texto;
  f.elements.texto2.value = r.texto2;
  for (const k of CAMPOS_MM) f.elements[k].value = String(r[k]);
  f.elements.fonte2.value = r.fonte2;
  f.elements.verso.value = r.verso;
  f.elements.maximo.value = r.maximo ? String(r.maximo) : '';
  visuaisNomes.definir(r);
  fontesPalavras.definir(r.fontesPalavras);
  for (const k of CAIXINHAS) f.elements[k].checked = !!r[k];
  f.elements.lote.value = estado.textoLote;
  for (const [nome, valor] of [['quantos', estado.modo]]) {
    const el = f.querySelector(`input[name="${nome}"][value="${valor}"]`);
    if (el) el.checked = true;
  }
  for (const [nome] of RADIOS) {
    const el = f.querySelector(`input[name="${nome}"][value="${r[nome]}"]`);
    if (el) el.checked = true;
  }
  mostrarFonteEscolhida($('fontes'));
  atualizarCampos();
}

/** Lê a receita dos campos (campo vazio ou errado = o valor de antes). */
function lerCampos() {
  const f = $('form-chaveiro');
  const r = { ...estado.receita };
  r.texto = f.elements.texto.value;
  r.texto2 = f.elements.texto2.value;
  for (const k of CAMPOS_MM) {
    const v = f.elements[k].value;
    if (v !== '' && Number.isFinite(Number(v))) r[k] = Number(v);
  }
  const marcado = (nome) => { const el = f.querySelector(`input[name="${nome}"]:checked`); return el ? el.value : null; };
  for (const [nome, numero] of RADIOS) {
    const v = marcado(nome);
    if (v != null) r[nome] = numero ? Number(v) : v;
  }
  r.fonte2 = f.elements.fonte2.value;
  r.verso = f.elements.verso.value;
  r.maximo = Number(f.elements.maximo.value) || 0;
  r.fontesPalavras = fontesPalavras.fontes;
  Object.assign(r, { fontesNomes: visuaisNomes.fontes, coresNomes: visuaisNomes.cores, visuaisNomes: visuaisNomes.visuais, travados: visuaisNomes.travados });
  if (temVisualProprio(r)) { r.placasPorCor = visuaisNomes.separar; r.separarAlturas = visuaisNomes.separar && !Object.keys(r.coresNomes).length; }
  for (const k of CAIXINHAS) r[k] = f.elements[k].checked;
  estado.modo = marcado('quantos') === 'lote' ? 'lote' : 'um';
  estado.textoLote = f.elements.lote.value;
  return normalizar(r);
}

/** Troca os ajustes pelos do modelo pronto (os textos e a lista de nomes ficam). */
function usarModelo(id) {
  const atual = lerCampos();
  estado.modelo = id;
  estado.receita = normalizar(comModelo(id, atual));
  preencher(estado.receita);
  pedirPrevia(true);
  if (estado.modo === 'lote' && temVisualProprio(atual)) avisar('O modelo vale para todos: os ajustes de cada nome voltaram ao geral.', 'info', 9000, { rotulo: 'Desfazer', fazer: () => { estado.modelo = null; estado.receita = normalizar(atual); preencher(estado.receita); return pedirPrevia(true); } });
}

/** Mostra só o que vale para as escolhas feitas (altura ou comprimento; furo). */
function atualizarCampos() {
  const f = $('form-chaveiro');
  const medida = (f.querySelector('input[name="medida"]:checked') || {}).value;
  $('linha-altura').hidden = medida === 'largura';
  $('linha-largura').hidden = medida !== 'largura';
  $('linha-maximo').hidden = medida === 'largura' || (f.querySelector('input[name="estilo"]:checked') || {}).value === 'mesa';
  const furo = (f.querySelector('input[name="furo"]:checked') || {}).value;
  $('linha-furo').hidden = furo === 'nenhum';
  const estilo = (f.querySelector('input[name="estilo"]:checked') || {}).value || 'relevo';
  const mesa = estilo === 'mesa';
  $('secao-furo').hidden = mesa; // o nome de mesa não tem furo
  $('linha-anel').hidden = mesa;
  $('linha-relevo').hidden = mesa;
  $('linha-espessura-mesa').hidden = !mesa;
  $('rotulo-relevo').textContent = estilo === 'embutido' ? 'Fundo das letras embutidas' : 'Letras acima da base';
  // enfeite e pingente: as opções e as cores só aparecem quando há um escolhido
  const valor = (nome) => (f.querySelector(`input[name="${nome}"]:checked`) || {}).value;
  const enfeite = valor('enfeite') || 'nenhum', pingente = valor('pingente') || 'nenhum';
  $('opcoes-enfeite').hidden = enfeite === 'nenhum';
  $('cor-enfeite').hidden = enfeite === 'nenhum' || mesa; // no nome de mesa o enfeite fica na cor das letras
  $('cor-miolo').hidden = enfeite === 'nenhum' || mesa || !temMiolo(enfeite);
  $('secao-pingente').hidden = mesa;
  // 4.3c: segunda linha, formato e borda colorida (nada disso no nome de mesa)
  $('linha-2').hidden = mesa;
  $('linha-tamanho2').hidden = mesa;
  $('secao-formato').hidden = mesa;
  $('secao-acabamento').hidden = $('linha-jeito-nome').hidden = mesa;
  $('linha-macia').hidden = estilo === 'embutido'; // topo liso: não tem quina
  $('dica-macia').hidden = estilo !== 'relevo' || !f.elements.macia.checked || Number(f.elements.relevo.value) >= 1.6;
  const aro = f.elements.aro.checked && !mesa;
  $('cor-aro').hidden = !aro;
  $('linha-aro').hidden = $('linha-jeito-aro').hidden = !aro;
  $('linha-recuo-aro').hidden = !aro || valor('jeitoAro') !== 'linha';
  mostrarModelo($('modelos'), estado.modelo);
  if (colecoes) colecoes.mostrar(estado.modelo);
  const modelo = acharModelo(estado.modelo);
  $('dica-modelo').textContent = modelo ? modelo.dica : 'Toque num modelo para começar por ele: o nome fica, os ajustes mudam. Depois mexa no que quiser.';
  $('trocar-forma').hidden = !modelo || !modelo.receita.enfeite;
  if (modelo && modelo.receita.enfeite) $('trocar-forma').textContent = `Trocar ${O_ENFEITE.has(modelo.receita.enfeite) ? 'o' : 'a'} ${nomeDoEnfeite(modelo.receita.enfeite).toLowerCase()} por outra forma`;
  const detalhe = mesa ? '' : nomeDoDetalhe(valor('contorno'));
  $('cor-detalhe').hidden = !detalhe;
  $('cor-detalhe').querySelector('span').textContent = detalhe;
  $('opcoes-pingente').hidden = pingente === 'nenhum';
  $('cor-pingente').hidden = pingente === 'nenhum' || mesa;
  $('cor-miolo-pingente').hidden = pingente === 'nenhum' || mesa || !temMiolo(pingente, true);
  $('cor-miolo-pingente').querySelector('span').textContent = pingente === 'patinha' ? 'Desenho do pingente' : 'Miolo do pingente';
  const mioloMesmaCor = !$('cor-miolo').hidden && valor('filMiolo') === valor('filEnfeite');
  $('dica-miolo').textContent = mioloMesmaCor ? `O miolo ${enfeite === 'flor' ? 'da flor' : 'do enfeite'} sai na outra cor quando você escolher um filamento diferente do enfeite.` : '';
  $('dica-estilo').textContent = DICAS_ESTILO[estilo];
  const lote = (f.querySelector('input[name="quantos"]:checked') || {}).value === 'lote';
  document.querySelector('[data-acao="versoes"]').hidden = mesa;
  $('linha-um').hidden = lote;
  $('linha-lote').hidden = !lote;
  $('dica-linha2').hidden = !lote;
  $('rotulo-nome').textContent = lote ? 'Nomes' : 'Nome';
  $('rotulo-nome').htmlFor = lote ? 'campo-lote' : 'campo-texto';
  let texto = f.elements.texto.value.trim();
  if (lote) {
    const { nomes, cortados } = nomesDoLote(f.elements.lote.value);
    texto = nomes.length ? linhasDoNome(quantidadeDoNome(nomes[0]).nome).texto : '';
    $('dica-lote').textContent = nomes.length
      ? `${nomes.length} ${nomes.length === 1 ? 'nome' : 'nomes'}${cortados ? ` (passou de ${MAX_NOMES}: ${cortados} ficaram de fora)` : ''}. Um por linha; pode colar a lista do WhatsApp.`
      : `Um nome por linha (até ${MAX_NOMES}). Pode colar a lista do WhatsApp.`;
  }
  // fontes separadas (4.6b): a segunda linha, cada nome do lote ou cada palavra
  const geral = valor('fonte') || CHAVEIRO_PADRAO.fonte, fonte2 = f.elements.fonte2.value;
  const nomes = lote ? nomesDaLista(f.elements.lote.value) : [];
  const linha2 = !!f.elements.texto2.value.trim() || nomes.some((n) => n.texto2);
  $('linha-fonte2').hidden = !linha2;
  const palavras = lote ? [] : [['texto', geral], ...(mesa ? [] : [['texto2', fonte2 || geral]])].flatMap(([campo, dela]) => (
    f.elements[campo].value.trim().split(/\s+/).filter(Boolean).map((nome, i) => ({ chave: `${campo}:${i}`, nome, geral: dela, porPosicao: true }))));
  $('secao-cada-nome').hidden = !nomes.length;
  if (lote) ferramentas.atualizar();
  fontesPalavras.elemento.hidden = palavras.length < 2;
  if (!lote) fontesPalavras.atualizar(palavras, geral);
  if (lote) visuaisNomes.atualizar(nomes, coresDoChaveiro().map((c) => ({ ...c, geral: Number(valor(c.k)) || CHAVEIRO_PADRAO[c.k] })), SLOTS, { estilo, fonte: geral, contorno: valor('contorno'), formato: valor('formato'), base: Number(f.elements.base.value) || CHAVEIRO_PADRAO.base, altura: medida === 'largura' ? 12 : Number(f.elements.altura.value) || CHAVEIRO_PADRAO.altura, filDetalhe: Number(valor('filDetalhe')) || CHAVEIRO_PADRAO.filDetalhe });
  texto = semFigurinhas(texto); // (o navegador emprestaria o coração de outra fonte)
  $('fontes').querySelectorAll('.fonte').forEach((l) => {
    const ficha = fichaDaFonte(l.querySelector('input').value);
    l.querySelector('.amostra').textContent = texto || ficha.nome;
  });
}

/** Os nomes da lista: [{ nome (com a segunda linha), texto, texto2, qtd }]. */
const nomesDaLista = (texto = estado.textoLote) => nomesDoLote(texto).nomes.map((linha) => { const { nome, qtd } = quantidadeDoNome(linha); return { nome, qtd, ...linhasDoNome(nome) }; });
/** Alguém da lista tem cor ou visual próprio? (só aí as placas podem ser separadas) */
const temVisualProprio = (r) => Object.keys(r.coresNomes).length > 0 || Object.keys(r.visuaisNomes).length > 0;

/** As partes que cada nome pode ter em outra cor, a base primeiro. */
const coresDoChaveiro = (r = null) => {
  const e = $('form-chaveiro').elements, estilo = r ? r.estilo : e.estilo.value, contorno = r ? r.contorno : e.contorno.value;
  const algum = !r && Object.values(visuaisNomes.visuais).some((v) => nomeDoDetalhe(v.contorno));
  return [{ k: 'filBase', curto: 'Base' }, ...(estilo !== 'mesa' && (algum || nomeDoDetalhe(contorno)) ? [{ k: 'filDetalhe', curto: 'Detalhe' }] : []),
    { k: 'filLetras', curto: 'Letras', sobre: contorno === 'duplo' || contorno === 'sombra' ? 'filDetalhe' : 'filBase' }];
};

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

/** Baixa (uma vez só) as fontes pedidas: Map id -> fonte. */
async function lerFontes(ids) {
  return new Map(await Promise.all([...new Set(ids)].map(async (id) => [id, await carregarFonte(id)])));
}

async function refazerAgora(pedido) {
  const receita = lerCampos();
  estado.receita = receita;
  armazenamento.gravar('preferencias', CHAVE_ULTIMO, receita).catch(() => {});
  armazenamento.gravar('preferencias', CHAVE_LOTE, { modo: estado.modo, texto: estado.textoLote }).catch(() => {});
  let fontes;
  try {
    fontes = await lerFontes(estado.modo === 'lote' ? receitasDoLote(receita).flatMap((x) => fontesDoChaveiro(x.receita)) : fontesDoChaveiro(receita));
  } catch (e) {
    if (pedido === estado.pedido) mostrarErro(`${e.message} Confira a internet e tente de novo.`);
    return;
  }
  if (pedido !== estado.pedido) return; // chegou um pedido mais novo enquanto a fonte baixava
  if (estado.modo === 'lote') { await refazerLote(pedido, receita, fontes); return; }
  estado.lote = null;
  let r;
  try {
    r = gerarChaveiro(receita, fontes);
  } catch (e) {
    if (!(e instanceof ErroChaveiro)) console.error(e);
    mostrarErro(e instanceof ErroChaveiro ? e.message : `Não consegui montar o chaveiro: ${e.message}`);
    return;
  }
  // pingentes soltos junto do chaveiro: uma fila embaixo dele
  const pg = pingenteDe(receita);
  if (pg) {
    r.pingente = pg;
    r.mesa = juntarLadoALado([{ malha: r.malha }, ...pecasDoPingente(pg, receita, r.receita.texto.trim())]);
  }
  estado.resultado = r;
  mostrar(r);
}

// o pingente da receita (um só, refeito só quando a receita dele muda)
let pingenteGuardado = { chave: '', r: null };
function pingenteDe(receita) {
  const rp = receitaDoPingente(receita);
  if (!rp) return null;
  const chave = JSON.stringify(rp);
  if (pingenteGuardado.chave !== chave) pingenteGuardado = { chave, r: gerarPingente(rp) };
  return pingenteGuardado.r;
}
/** As cópias do pingente que vão com um chaveiro ("Pingente flor (Ana)"). */
function pecasDoPingente(pg, receita, nome) {
  const rotulo = `Pingente ${nomeDoEnfeite(pg.receita.forma).toLowerCase()} (${nome})`;
  return Array.from({ length: receita.qtdPingente }, () => ({ malha: pg.malha, nome: rotulo }));
}
const textoPingentes = (pg, n) => (pg ? ` · + ${n} pingente${n > 1 ? 's' : ''} (${nomeDoEnfeite(pg.receita.forma).toLowerCase()}, ${fmt(pg.medidas.largura, 0)} mm)` : '');

/** Nome de cada filamento, em minúsculas ("preto", "branco"…). */
const corDoSlot = (n, slots = SLOTS) => (slots[n - 1] ? slots[n - 1].nome.toLowerCase() : `filamento ${n}`);

/** "≈ 14 g (preto 10 g, branco 4 g)": a estimativa pelo volume. */
function textoGramas(g, slots = SLOTS) {
  const partes = Object.entries(g.porFilamento).filter(([, x]) => x > 0.05).map(([f, x]) => `${corDoSlot(Number(f), slots)} ${fmt(x, x < 10 ? 1 : 0)} g`);
  return `≈ ${fmt(g.total, g.total < 10 ? 1 : 0)} g${partes.length > 1 ? ` (${partes.join(', ')})` : ''}`;
}

/** Mostra uma peça sozinha, sem o desenho da placa. chave: mudou, enquadra de novo. */
function mostrarSozinha(tela, chave) {
  const v = estado.visualizador;
  const novoLayout = estado.layout !== 'um';
  if (novoLayout) {
    v.definirLayout({ placas: 1, espacoDaPlaca: false });
    estado.layout = 'um';
  }
  const caixa = caixaDaMalha(tela);
  v.mostrar({ posicoes: tela.posicoes, indices: tela.indices }, caixa, {
    faixas: faixasDasPartes(tela),
    partes: aparenciaDasPartes(tela),
  });
  // a peça cresceu ou encolheu bastante (ou mudou o estilo, ou entrou pingente): enquadra de novo
  const w = Math.max(caixa.max[0] - caixa.min[0], caixa.max[1] - caixa.min[1]);
  if (novoLayout || !estado.larguraMostrada || w > estado.larguraMostrada * 1.25 || w < estado.larguraMostrada * 0.7 || estado.estiloMostrado !== chave) {
    v.enquadrar('iso');
    estado.larguraMostrada = w;
    estado.estiloMostrado = chave;
  }
}

function mostrar(r) {
  if (estado.produto !== 'chaveiro') return; // a vista 3D está com outro produto
  const tela = r.mesa || r.malha; // com pingentes, o chaveiro e a fila deles
  mostrarSozinha(tela, r.receita.estilo);
  const m = r.medidas;
  const cor = (n) => corDoSlot(n);
  const engrossou = m.engrossados ? ` · ${m.engrossados} traço${m.engrossados > 1 ? 's' : ''} engrossado${m.engrossados > 1 ? 's' : ''}` : '';
  $('medidas').innerHTML = `<strong>${fmt(m.largura)} × ${fmt(m.altura)} × ${fmt(m.espessura)} mm</strong> · letras de ${fmt(m.alturaLetra)} mm · base ${cor(r.receita.filBase)}, letras ${cor(r.receita.filLetras)}${r.malha.objetos[0].partes.some((x) => x.nome === 'Borda') ? `, borda ${cor(r.receita.filAro)}` : ''}${r.receita.estilo !== 'mesa' && nomeDoDetalhe(r.receita.contorno) ? `, ${nomeDoDetalhe(r.receita.contorno).toLowerCase()} ${cor(r.receita.filDetalhe)}` : ''}${textoPingentes(r.pingente, r.receita.qtdPingente)} · ${textoGramas(gramasDaMalha(tela))}${engrossou}`;
  $('medidas').dataset.largura = m.largura.toFixed(2);
  const grande = Math.max(m.largura, m.altura) > 254;
  mostrarAvisos([...(grande ? [`A peça ficou com ${fmt(Math.max(m.largura, m.altura), 0)} mm e a mesa da A1 tem 256 mm: diminua a altura das letras.`] : []), ...r.avisos, ...(r.pingente ? r.pingente.avisos.map((a) => `Pingente: ${a}`) : [])], [...(r.receita.filBase === r.receita.filLetras ? ['Base e letras no mesmo filamento: o nome não vai aparecer em outra cor.'] : []), ...(r.receita.estilo === 'mesa' ? [] : avisosDoDetalhe(r.receita))]);
  ligarBotoes(true);
}

// --- lote de nomes (etapa 4.3a) ------------------------------------------------------

/** A receita de cada nome do lote: [{ nome, chave, qtd, receita }], com a segunda linha, a fonte, as cores e o visual dele. */
function receitasDoLote(receita) {
  const lista = nomesDaLista();
  return ferramentas.filtrar(receitasDosNomes(receita, lista.map((x) => x.nome)).map((x, i) => ({ ...x, qtd: lista[i].qtd })));
}

/** Os chaveiros de todos os nomes (os que já estavam prontos não são refeitos), na mesa. */
async function refazerLote(pedido, receita, fontes) {
  const { cortados, longos } = nomesDoLote(estado.textoLote);
  const receitas = receitasDoLote(receita), nomes = receitas.map((x) => x.nome);
  if (!nomes.length) { mostrarErro('Cole a lista de nomes, um por linha.'); return; }
  const itens = [];
  const t0 = performance.now();
  for (const [i, { nome, chave: quem, qtd, receita: propria }] of receitas.entries()) {
    // a chave do chaveiro pronto não leva o pingente (mudar o pingente não refaz os nomes)
    const chave = JSON.stringify(Object.entries(propria).filter(([k]) => !/ingente/.test(k)));
    let r = cache.get(chave);
    if (!r) {
      // de vez em quando deixa a tela respirar (e um pedido mais novo passar na frente)
      if (performance.now() - t0 > 60) {
        $('medidas').textContent = `Gerando ${i + 1} de ${nomes.length}…`;
        await pausa();
        if (pedido !== estado.pedido) return;
      }
      try {
        r = gerarChaveiro(propria, fontes);
      } catch (e) {
        if (!(e instanceof ErroChaveiro)) console.error(e);
        r = { erro: e.message };
      }
      if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
      cache.set(chave, r);
    }
    itens.push({ nome: nome.replace('; ', ' / '), chave: quem, qtd, terceira: temTerceira(propria), r }); // "Ana / 2026" nos avisos e nos nomes
  }
  const bons = itens.filter((x) => !x.r.erro);
  if (!bons.length) { mostrarErro(itens[0].r.erro); return; }
  const pg = pingenteDe(receita);
  const pecas = [];
  // (nome, detalhe e nivelavel são para os avisos da placa)
  for (const x of bons) for (let k = 0; k < x.qtd; k++) pecas.push({ malha: x.r.malha, chave: x.chave, quem: x.nome, detalhe: x.terceira }, ...(pg ? pecasDoPingente(pg, receita, x.nome).map((p) => ({ ...p, quem: p.nome, nivelavel: false })) : []));
  const comCores = receitas.some((x) => receita.coresNomes[x.chave]);
  const { malha, placas, grandes, lugares } = montarMesa(pecas, { porCor: (comCores && receita.placasPorCor) || receita.separarAlturas });
  const cfg = await configuracaoDaA1().catch(() => null);
  if (pedido !== estado.pedido) return;
  const analise = analisarPlacas(pecas.map((p) => ({ ...p, nome: p.quem })), lugares, { cfg, ...(pg ? { palavras: { uma: 'peça', varias: 'peças' } } : {}) });
  const avisos = avisosPorNome(itens);
  if (comCores) {
    const iguais = avisoDeIguais(receitas, coresDoChaveiro(receita));
    if (iguais) avisos.push(iguais);
  }
  if (grandes.length) avisos.push('Algum chaveiro ficou maior que a mesa da A1 (256 mm): diminua o tamanho.');
  if (pg) for (const a of pg.avisos) avisos.push(`Pingente: ${a}`);
  if (cortados) avisos.push(`A lista passou de ${MAX_NOMES} nomes: ${cortados} ficaram de fora. Faça outro lote com o resto.`);
  if (longos.length) avisos.push(`Nomes com mais de 40 letras foram cortados: ${longos.slice(0, 3).join(', ')}${longos.length > 3 ? '…' : ''}.`);
  estado.resultado = null;
  estado.lote = { malha, itens, placas, gramas: gramasDaMalha(malha), receita, nomes: bons.map((x) => x.nome), quantos: bons.reduce((s, x) => s + x.qtd, 0), avisos, pingente: pg, analise, pecas, lugares };
  // (na prova e no refazer, quem ficou de fora continua com a miniatura de antes)
  estado.miniaturas = new Map([...(ferramentas.so ? estado.miniaturas || [] : []), ...bons.map((x) => [x.chave, x.r.malha])]);
  visuaisNomes.miniaturas(estado.miniaturas);
  mostrarLote(estado.lote);
}

/** Mostra uma malha já arrumada nas placas da A1 (lote e pingentes). */
function mostrarNaMesa(malha, placas, chave) {
  const v = estado.visualizador;
  const layout = `${chave}:${placas}`;
  const novoLayout = estado.layout !== layout;
  if (novoLayout) {
    v.definirLayout({ placas, espacoDaPlaca: true });
    estado.layout = layout;
  }
  v.mostrar({ posicoes: malha.posicoes, indices: malha.indices }, caixaDaMalha(malha), {
    faixas: faixasDasPartes(malha),
    partes: aparenciaDasPartes(malha),
  });
  if (novoLayout) v.enquadrar('iso');
}

function mostrarLote(l) {
  if (estado.produto !== 'chaveiro') return;
  mostrarNaMesa(l.malha, l.placas, 'lote');
  const n = l.quantos;
  const comPingente = l.pingente ? ` + ${n * l.receita.qtdPingente} pingentes` : '';
  $('medidas').innerHTML = `<strong>${n} ${n === 1 ? 'chaveiro' : 'chaveiros'}${comPingente}</strong> · ${l.placas} ${l.placas === 1 ? 'placa' : 'placas'} da A1 · ${textoGramas(l.gramas)}${seloDaPlaca(l.analise)}`;
  $('medidas').dataset.largura = '';
  avisosDaPlaca.mostrar(l.analise, SLOTS);
  const r = l.receita;
  mostrarAvisos(l.avisos, [...(r.filBase === r.filLetras ? ['Base e letras no mesmo filamento: os nomes não vão aparecer em outra cor.'] : []), ...(r.estilo === 'mesa' ? [] : avisosDoDetalhe(r))]);
  ligarBotoes(true);
}

/** O resumo dos avisos ao lado das medidas (tocar leva até o cartão). */
function seloDaPlaca({ nivel }) {
  if (!nivel) return '';
  const texto = { vermelho: 'Vai demorar e desperdiçar: veja como resolver', amarelo: 'Dá para gastar menos: ver', verde: 'Boa combinação' }[nivel];
  return ` · <button type="button" class="selo-placa ${nivel}" data-acao="ver-avisos">${texto}</button>`;
}

/** "Quantos" de um nome: escreve "Ana x3" na lista, para não haver duas contas. */
function mudarQuantidade(chave, qtd) {
  const linhas = nomesDaLista(), chaves = chavesDosNomes(linhas.map((x) => x.texto));
  trocarLista(linhas.map((x, i) => comQuantidade(x.nome, chaves[i] === chave ? qtd : x.qtd)).join('\n'));
}
function trocarLista(texto) {
  estado.textoLote = texto;
  $('campo-lote').value = texto;
  atualizarCampos();
  pedirPrevia(true);
}

/** O nome em várias versões, para o cliente escolher pelo número (etapa 4.12d). */
async function verVersoes() {
  const antes = lerCampos();
  if (!antes.texto.trim()) { avisar('Digite o nome primeiro.', 'aviso'); $('campo-texto').focus(); return; }
  const { abrirVersoes } = await import('./versoes-tela.js');
  const partes = coresDoChaveiro().map((c) => ({ ...c, geral: antes[c.k] }));
  const escolha = await abrirVersoes({ receita: antes, partes, slots: SLOTS, async gerar(receitas) {
    const prontas = receitas.map(normalizar), fontes = await lerFontes(prontas.flatMap(fontesDoChaveiro)), malhas = [];
    for (const r of prontas) {
      try { malhas.push(gerarChaveiro(r, fontes).malha); } catch (e) { console.warn('Versão:', e); malhas.push(null); }
      await pausa();
    }
    return malhas;
  } });
  if (!escolha) return;
  const usar = (r) => { estado.modelo = null; estado.receita = normalizar(r); preencher(estado.receita); return pedirPrevia(true); };
  await usar({ ...escolha.receita, pingente: antes.pingente });
  avisar(`Versão ${escolha.numero} na tela. É só exportar.`, 'ok', 9000, { rotulo: 'Voltar ao que era', fazer: () => usar(antes) });
}

/** Tocou num botão dos avisos da placa. */
function resolverAviso(acao, cartao) {
  if (acao === 'assim') return;
  const atual = lerCampos(), l = estado.lote;
  const chaves = (cartao.quem || []).map((i) => l.pecas[i].chave);
  let nova = atual;
  if (acao === 'separar') nova = { ...atual, placasPorCor: true, separarAlturas: true };
  else if (acao === 'igualar') nova = igualarAlturas(atual, receitasDoLote(atual));
  else if (acao === 'tirar-terceira') nova = tirarTerceira(atual, chaves.length ? chaves : null);
  else if (acao === 'por-terceira') nova = porTerceira(atual, receitasDoLote(atual).find((x) => x.chave === chaves[0]).receita.contorno);
  estado.receita = normalizar(nova);
  preencher(estado.receita);
  pedirPrevia(true);
  avisar({ separar: 'Pronto: cada combinação na sua placa.', igualar: 'Pronto: todos com a mesma altura.', 'tirar-terceira': 'Pronto: sem a terceira cor.', 'por-terceira': 'Pronto: todos com a terceira cor.' }[acao], 'ok', 4000);
}

/** Antes de exportar uma placa no vermelho, pergunta. true = pode seguir. */
async function confirmarGasto() {
  const plano = estado.produto === 'bandeja' ? telaBandeja : telasPlanos[estado.produto], analise = plano ? (plano.estado.resultado || {}).analise : estado.produto === 'chaveiro' && estado.lote ? estado.lote.analise : null;
  const c = analise && analise.cartoes.find((x) => x.nivel === 'vermelho');
  if (!c) return true;
  const r = await perguntar(`${c.vai.map((v) => `${v.nome}: ${v.texto}.`).join(' ')} ${c.resolver}`, [...c.botoes.filter((b) => b.acao !== 'assim').map((b) => ({ id: b.acao, rotulo: b.rotulo })), { id: 'assim', rotulo: 'Exportar assim mesmo' }], { titulo: c.titulo, nao: 'Cancelar' });
  if (!r) return false;
  if (r !== 'assim') { if (plano) await plano.resolverAviso(r); else { resolverAviso(r, c); await pedirPrevia(true); } }
  return true;
}

// --- pingentes (etapa 4.3b) ---------------------------------------------------------

function mostrarPingentes(res) {
  if (estado.produto !== 'pingentes') return;
  mostrarNaMesa(res.malha, res.placas, 'pingentes');
  const r = res.receita, m = res.unidade.medidas;
  const nome = nomeDoEnfeite(r.forma).toLowerCase();
  $('medidas').innerHTML = `<strong>${r.quantidade} ${r.quantidade === 1 ? 'pingente' : 'pingentes'} (${nome})</strong> de ${fmt(m.largura)} × ${fmt(m.altura)} × ${fmt(m.espessura)} mm · ${res.placas} ${res.placas === 1 ? 'placa' : 'placas'} da A1 · ${textoGramas(gramasDaMalha(res.malha))}`;
  mostrarAvisos(res.unidade.avisos, res.grandes.length ? ['O pingente ficou maior que a mesa da A1.'] : [], null, 'avisos-pingentes');
  ligarBotoes(true);
}

function erroPingentes(texto) {
  if (estado.produto !== 'pingentes') return;
  mostrarAvisos([], [], texto, 'avisos-pingentes');
  $('medidas').textContent = 'Sem prévia';
  ligarBotoes(false);
}

// --- produtos planos (tag, lápis, letreiro, topo), a caixa labirinto e a luminária ------------------------------

function mostrarPlano(res) {
  if (estado.produto !== res.produto.id) return;
  if (res.previa) mostrarSozinha(res.previa, `${res.produto.id}:${res.receita.ver}`); // montada, só para ver
  else if (res.placas) mostrarNaMesa(res.malha, res.placas, res.produto.id);
  else mostrarSozinha(res.malha, res.produto.id);
  const m = res.medidas;
  const titulo = res.quantos
    ? `<strong>${res.quantos} ${res.quantos === 1 ? 'peça' : res.produto.plural}</strong>`
    : `<strong>${res.titulo || `${fmt(m.largura)} × ${fmt(m.altura)} × ${fmt(m.espessura)} mm`}</strong>`;
  const mesa = res.placas ? ` · ${res.placas} ${res.placas === 1 ? 'placa' : 'placas'} da A1` : '';
  const detalhe = res.detalhe ? ` · ${res.detalhe}` : '';
  $('medidas').innerHTML = `${titulo}${detalhe}${mesa} · ${textoGramas(gramasDaMalha(res.malha, { recheio: res.produto.recheio }), res.slots)}${res.analise ? seloDaPlaca(res.analise) : ''}`;
  mostrarAvisos(res.avisos, [], null, `avisos-${res.produto.id}`);
  ligarBotoes(true);
}

function erroPlano(produto, texto) {
  if (estado.produto !== produto.id) return;
  mostrarAvisos([], [], texto, `avisos-${produto.id}`);
  $('medidas').textContent = 'Sem prévia';
  ligarBotoes(false);
}

// o kit no botão: tag, chaveiro e nome no lápis
const DESENHO_DO_KIT = '<svg viewBox="0 0 64 44" aria-hidden="true"><rect class="corpo" x="3" y="4" width="36" height="21" rx="4"/><path class="vao" d="M8 9v11"/><path class="nome" d="M14 12h19M14 18h11"/><path class="corpo" d="M44 9.5a6 6 0 0 1 11 0 5.5 5.5 0 0 1 0 11H43a5.5 5.5 0 0 1 1-11z"/><circle class="furo" cx="49.5" cy="8" r="1.7"/><path class="nome" d="M43 15h12"/><path class="lapis" d="M4 36.5h50l6-3-6-3H4z"/><rect class="corpo" x="12" y="28.5" width="27" height="10.5" rx="4"/><path class="nome" d="M18 33.7h15"/></svg>';

/** Os botões dos produtos planos no seletor, e a tela de cada um. */
function montarPlanos() {
  for (const p of PLANOS) {
    const l = document.createElement('label');
    l.className = p.destaque ? 'segmento produto-destaque' : 'segmento';
    l.innerHTML = `<input type="radio" name="produto" value="${p.id}"><span></span>${p.destaque ? DESENHO_DO_KIT : ''}`;
    l.querySelector('span').textContent = p.nome; // (o nome de um modelo da casa é digitado)
    if (p.destaque) {
      const d = document.createElement('small');
      d.textContent = p.destaque;
      l.append(d);
      document.querySelector('.seletor-produto').prepend(l); // o primeiro, na largura toda
    } else document.querySelector('.seletor-produto').append(l);
    telasPlanos[p.id] = criarTelaPlano(p, { caixa: $('planos'), mostrar: mostrarPlano, erro: erroPlano, progresso: (t) => { $('medidas').textContent = t; }, configuracao: configuracaoDaA1 });
  }
  document.querySelector('.seletor-produto').append(document.querySelector('.produto-bandeja')); // a bandeja fecha a lista
}

function mostrarAvisos(avisos, extras = [], erro = null, id = 'avisos-chaveiro') {
  const lista = $(id);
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
  if (estado.produto !== 'chaveiro') return;
  mostrarAvisos([], [], texto);
  $('medidas').textContent = 'Sem prévia';
  ligarBotoes(false);
}

/** Tem chaveiro (ou lote) pronto para exportar? */
const pronto = () => !!(estado.resultado || estado.lote);

function ligarBotoes(sim) {
  if (estado.produto === 'arvore') sim = !!(telaArvore && telaArvore.prontaParaExportar());
  if (estado.produto === 'pingentes') sim = !!(telaPingentes && telaPingentes.prontaParaExportar());
  if (telasPlanos[estado.produto]) sim = telasPlanos[estado.produto].prontaParaExportar();
  if (estado.produto === 'bandeja') sim = telaBandeja.prontaParaExportar();
  document.querySelectorAll('[data-acao="bandeja"]').forEach((b) => { b.hidden = estado.produto === 'bandeja' || estado.produto === 'arvore'; b.disabled = !sim || estado.ocupado; b.querySelector('span').textContent = editando ? 'Atualizar na bandeja' : 'Pôr na bandeja'; });
  document.body.classList.toggle('na-bandeja', estado.produto === 'bandeja');
  document.querySelectorAll('[data-acao="exportar"], [data-acao="oficina"]').forEach((b) => { b.disabled = !sim || estado.ocupado; });
  document.querySelectorAll('[data-acao="zip"]').forEach((b) => { b.disabled = !sim || estado.ocupado || !estado.lote; });
}

// --- produto (chaveiro, pingentes ou árvore de palavras) -----------------------------

function trocarProduto(produto, { gravar = true } = {}) {
  if (!PRODUTOS.includes(produto)) produto = 'chaveiro';
  if (editando && produto !== editando.item.tipoDaTela) largarEdicao();
  const antes = estado.produto;
  estado.produto = produto;
  const arvore = produto === 'arvore', pingentes = produto === 'pingentes';
  $('form-chaveiro').hidden = produto !== 'chaveiro';
  $('form-pingentes').hidden = !pingentes;
  $('form-arvore').hidden = !arvore;
  const plano = PLANOS.find((p) => p.id === produto);
  $('area-3d').hidden = arvore;
  $('previa-arvore').hidden = !arvore;
  const r = document.querySelector(`input[name="produto"][value="${produto}"]`);
  if (r) r.checked = true;
  document.title = plano ? `${plano.nome} — Balcão` : produto === 'bandeja' ? 'Bandeja do pedido — Balcão' : arvore ? 'Árvore de palavras — Balcão' : pingentes ? 'Pingentes — Balcão' : 'Balcão — L.Y.K.E 3D';
  if (gravar) armazenamento.gravar('preferencias', CHAVE_PRODUTO, produto).catch(() => {});
  const hash = produto === 'chaveiro' ? '' : `#${produto}`;
  if (location.hash !== hash) history.replaceState(null, '', `${location.pathname}${location.search}${hash}`);
  if (arvore) telaArvore.ativar();
  else telaArvore.desativar();
  if (pingentes) telaPingentes.ativar();
  else telaPingentes.desativar();
  for (const [id, tela] of Object.entries(telasPlanos)) if (id !== produto) tela.desativar();
  if (produto !== 'bandeja') telaBandeja.desativar();
  else { if (avisoDaBandeja) avisoDaBandeja.remove(); $('medidas').textContent = 'Preparando…'; telaBandeja.ativar(); }
  if (plano) {
    $('medidas').textContent = 'Preparando…';
    telasPlanos[produto].ativar();
  }
  // voltou para o chaveiro: a vista 3D mostra o chaveiro (ou o lote) de novo
  if (produto === 'chaveiro' && antes !== 'chaveiro') {
    if (estado.lote) mostrarLote(estado.lote);
    else if (estado.resultado) mostrar(estado.resultado);
    else pedirPrevia(true);
  }
  ligarBotoes(produto === 'chaveiro' && pronto());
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
  if (estado.produto === 'bandeja') return gerar3mfBandeja();
  if (estado.produto === 'pingentes') return gerar3mfPingentes();
  if (telasPlanos[estado.produto]) return gerar3mfPlano(telasPlanos[estado.produto]);
  await pedirPrevia(true);
  const r = estado.resultado, l = estado.lote;
  if (!r && !l) throw new Error('O chaveiro ainda não está pronto.');
  const { gravar3mf } = await import('../base/io/3mf-gravar.js');
  let miniatura = null;
  try {
    const png = await estado.visualizador.capturarMiniatura(512);
    miniatura = png || null;
  } catch { /* sem miniatura */ }
  const g = await gravar3mf(l ? l.malha : (r.mesa || r.malha), { miniatura, modeloProjeto: await configuracaoDaA1() });
  const nome = l
    ? `${tipoDoArquivo(l.receita)}s_${ferramentas.so ? `${ferramentas.so}_${l.nomes.length === 1 ? l.nomes[0] : `${l.nomes.length}_nomes`}` : `lote_${l.nomes.length}_nomes`}.3mf`
    : `${tipoDoArquivo(r.receita)}_${r.receita.texto.trim()}.3mf`;
  return { blob: new Blob(g.pedacos, { type: 'model/3mf' }), nome: nomeSeguro(nome) };
}

/** O 3MF da placa de pingentes. */
async function gerar3mfPingentes() {
  await telaPingentes.pedirPrevia(true);
  const res = telaPingentes.estado.resultado;
  if (!res) throw new Error('Os pingentes ainda não estão prontos.');
  const { gravar3mf } = await import('../base/io/3mf-gravar.js');
  let miniatura = null;
  try { miniatura = (await estado.visualizador.capturarMiniatura(512)) || null; } catch { /* sem miniatura */ }
  const g = await gravar3mf(res.malha, { miniatura, modeloProjeto: await configuracaoDaA1() });
  return { blob: new Blob(g.pedacos, { type: 'model/3mf' }), nome: nomeSeguro(`Pingentes_${res.receita.quantidade}_${nomeDoEnfeite(res.receita.forma)}.3mf`) };
}

/** O 3MF de um produto plano (uma peça ou o lote nas placas). */
async function gerar3mfPlano(tela) {
  await tela.pedirPrevia(true);
  const res = tela.estado.resultado;
  if (!res) throw new Error('a peça ainda não está pronta. Veja o aviso em vermelho no formulário.');
  let miniatura = null;
  try { miniatura = (await estado.visualizador.capturarMiniatura(512)) || null; } catch { /* sem miniatura */ }
  const { gravar3mf } = await import('../base/io/3mf-gravar.js');
  const { comAjustes } = await import('../base/io/projeto-bambu.js');
  const g = await gravar3mf(res.malha, { miniatura, modeloProjeto: comAjustes(await configuracaoDaA1(), res.produto.ajustes) });
  return { blob: new Blob(g.pedacos, { type: 'model/3mf' }), nome: nomeSeguro(`${res.arquivo}.3mf`) };
}

/** O 3MF da bandeja do pedido: todas as bandejas, cada uma na sua placa. */
async function gerar3mfBandeja() {
  await telaBandeja.pedirPrevia(true);
  const res = telaBandeja.estado.resultado;
  if (!res) throw new Error('a bandeja está vazia.');
  let miniatura = null;
  try { miniatura = (await estado.visualizador.capturarMiniatura(512)) || null; } catch { /* sem miniatura */ }
  const { gravar3mf } = await import('../base/io/3mf-gravar.js');
  const g = await gravar3mf(res.malha, { miniatura, modeloProjeto: await configuracaoDaA1() });
  return { blob: new Blob(g.pedacos, { type: 'model/3mf' }), nome: nomeSeguro(`${telaBandeja.nomeDoArquivo()}.3mf`) };
}

// --- bandeja do pedido (etapa 4.12c) ----------------------------------------------------

function mostrarBandeja(res) {
  if (estado.produto !== 'bandeja') return;
  mostrarNaMesa(res.malha, res.placas, 'bandeja');
  $('medidas').innerHTML = `<strong>${res.quantos}</strong>${res.bandejas > 1 ? ` em ${res.bandejas} bandejas` : ''} · ${res.placas} ${res.placas === 1 ? 'placa' : 'placas'} da A1 · ${textoGramas(res.gramas, res.slots)}${seloDaPlaca(res.analise)}`;
  ligarBotoes(true);
}

function erroBandeja(texto) {
  if (estado.produto !== 'bandeja') return;
  $('medidas').textContent = texto || 'A bandeja está vazia. Abra um produto e toque em "Pôr na bandeja".';
  estado.visualizador.limpar();
  estado.layout = '';
  ligarBotoes(false);
}

/** O que está na tela, em itens da bandeja: um por nome (o pingente do chaveiro vai solto). */
function itensDaTela() {
  if (estado.produto === 'pingentes') { const r = telaPingentes.estado.receita; return [{ tipo: 'pingente', receita: r, qtd: Math.min(99, r.quantidade) }]; }
  const tela = telasPlanos[estado.produto];
  if (tela) {
    const res = tela.estado.resultado;
    return (res.itens || [{ qtd: 1, receita: res.receita }]).map((x) => ({ tipo: estado.produto, ...x }));
  }
  const l = estado.lote, base = l ? l.receita : estado.resultado.receita, bons = l && new Set(l.itens.filter((x) => !x.r.erro).map((x) => x.chave));
  const itens = (l ? receitasDoLote(base).filter((x) => bons.has(x.chave)) : [{ qtd: 1, receita: base }]).map(({ qtd, receita }) => ({ tipo: 'chaveiro', qtd, receita: { ...receita, pingente: 'nenhum' } }));
  const rp = receitaDoPingente(base), quantos = rp ? itens.reduce((s, x) => s + x.qtd, 0) * base.qtdPingente : 0;
  for (let falta = quantos; falta > 0; falta -= 99) itens.push({ tipo: 'pingente', receita: rp, qtd: Math.min(99, falta) });
  return itens;
}

let avisoDaBandeja = null; // só um por vez, e some ao abrir a bandeja
/** "Pôr na bandeja" (ou "Atualizar na bandeja", se a peça veio de lá). */
async function porNaBandeja() {
  await (estado.produto === 'chaveiro' ? pedirPrevia(true) : estado.produto === 'pingentes' ? telaPingentes.pedirPrevia(true) : telasPlanos[estado.produto].pedirPrevia(true));
  const itens = itensDaTela();
  if (editando) {
    const { item } = editando, [novo, ...mais] = itens;
    telaBandeja.atualizar(item.id, { receita: novo.receita, ...(item.tipo === 'pingente' ? { qtd: novo.qtd } : {}) });
    if (mais.length) telaBandeja.por(mais);
    trocarProduto('bandeja');
    avisar('Peça atualizada na bandeja.', 'ok', 3000);
    return;
  }
  const n = itens.reduce((s, x) => s + x.qtd, 0), onde = telaBandeja.por(itens);
  if (avisoDaBandeja) avisoDaBandeja.remove();
  avisoDaBandeja = avisar(`${n === 1 ? 'Peça posta' : `${n} peças postas`} na ${onde}.`, 'ok', 7000, { rotulo: 'Ver a bandeja', fazer: () => trocarProduto('bandeja') });
}

/** Abre a peça da bandeja no produto dela; o que estava na tela volta depois. */
async function editarDaBandeja(item) {
  const tela = { chaveiro: 'chaveiro', pingente: 'pingentes' }[item.tipo] || item.tipo;
  if (!PRODUTOS.includes(tela)) { avisar('Este modelo não está mais no Balcão.', 'aviso'); return; }
  const antes = tela === 'chaveiro' ? { receita: estado.receita, modo: estado.modo } : tela === 'pingentes' ? { receita: telaPingentes.estado.receita } : await telasPlanos[tela].situacao();
  editando = { item: { ...item, tipoDaTela: tela }, antes };
  trocarProduto(tela);
  await abrirNoProduto(tela, { receita: item.tipo === 'pingente' ? { ...item.receita, quantidade: item.qtd } : item.receita, modo: 'um' });
  $('editando').hidden = false;
  document.querySelector('.formulario').scrollTop = 0;
}
async function abrirNoProduto(tela, { receita, modo, lista }) {
  if (tela === 'pingentes') return telaPingentes.abrir(receita);
  if (tela !== 'chaveiro') return telasPlanos[tela].abrir({ receita, modo, lista });
  estado.modo = modo;
  estado.modelo = null;
  estado.receita = normalizar(receita);
  preencher(estado.receita);
  return pedirPrevia(true);
}
/** Saiu do produto: a tela volta ao que era antes de editar. */
function largarEdicao() {
  const { item, antes } = editando;
  editando = null;
  $('editando').hidden = true;
  abrirNoProduto(item.tipoDaTela, antes);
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
      const malha = l.pingente
        ? juntarLadoALado([{ malha: x.r.malha }, ...pecasDoPingente(l.pingente, l.receita, x.nome)])
        : x.r.malha;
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
  if (estado.produto === 'arvore' || !(await confirmarGasto())) return;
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
  if (estado.produto === 'arvore' || !(await confirmarGasto())) return;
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

const chaveGuardado = (r) => `${PREFIXO_GUARDADO}${r.estilo}:${rotuloDe(r).toLowerCase()}`;
/** "Ana" ou "Ana / 2026" (com a segunda linha). */
const rotuloDe = (r) => (r.texto2.trim() && r.estilo !== 'mesa' ? `${r.texto.trim()} / ${r.texto2.trim()}` : r.texto.trim());
const chaveLote = (r, nomes) => `${PREFIXO_GUARDADO}lote:${r.estilo}:${nomes.join(',').toLowerCase().slice(0, 120)}`;
/** "Pacifico", "Pacifico + Anton" ou "5 fontes" (lote: a lista de nomes). */
function nomeDasFontes(r, lote) {
  const ids = lote ? [...new Set(chavesDosNomes(nomesDaLista(lote).map((x) => x.nome)).map((k) => r.fontesNomes[k] || r.fonte))] : fontesDoChaveiro({ ...r, verso: '' });
  return ids.length > 2 ? `${ids.length} fontes` : ids.map((id) => fichaDaFonte(id).nome).join(' + ');
}
const descricao = (r, lote = '') => `${nomeDasFontes(r, lote)} · ${r.medida === 'largura' ? `${fmt(r.largura)} mm de comprimento` : `letras de ${fmt(r.altura)} mm`} · ${NOMES_ESTILO[r.estilo]}${r.enfeite !== 'nenhum' ? ` · ${nomeDoEnfeite(r.enfeite).toLowerCase()}` : ''}${r.pingente !== 'nenhum' ? ` · pingente ${nomeDoEnfeite(r.pingente).toLowerCase()}` : ''}${r.estilo !== 'mesa' && r.formato !== 'contorno' ? ` · ${nomeDe(FORMATOS, r.formato)}` : ''}${r.estilo !== 'mesa' && r.jeitoNome !== 'linha' ? ` · ${nomeDe(JEITOS_DO_NOME, r.jeitoNome)}` : ''}${r.verso.trim() ? ' · verso gravado' : ''}${r.estilo !== 'mesa' && r.contorno !== 'liso' ? ` · contorno ${nomeDe(JEITOS, r.contorno)}` : ''}${r.estilo !== 'mesa' && r.aro ? ` · ${{ beirada: 'borda colorida', linha: 'linha por dentro', janela: 'moldura com janela' }[r.jeitoAro]}` : ''}${r.estilo !== 'mesa' ? [['macia', 'beirada macia'], ['mioloAberto', 'miolo aberto'], ['brilho', 'brilho']].filter(([k]) => r[k] && (k !== 'macia' || r.estilo === 'relevo')).map(([, t]) => ` · ${t}`).join('') : ''}`;
const nomeDe = (lista, id) => lista.find((x) => x.id === id).nome.toLowerCase();
/** Nome de um lote guardado: "Lote: Ana, João, Maria e mais 3". */
function nomeDoLote(nomes) {
  return `Lote: ${nomes.slice(0, 3).map((n) => linhasDoNome(quantidadeDoNome(n).nome).texto).join(', ')}${nomes.length > 3 ? ` e mais ${nomes.length - 3}` : ''}`;
}

/** Quem é o pedido: o mesmo nome no mesmo estilo (ou a mesma lista inteira). */
const identidadeDe = (g) => (g.lote ? `lote:${g.receita.estilo}:${nomesDoLote(g.lote).nomes.join('\n').toLowerCase()}` : chaveGuardado(g.receita));
/** O nome na lista: "Ana", "Ana (2)" ou "Lote: Ana, João…". */
const nomeDoGuardado = (g) => comNumero(g.lote ? nomeDoLote(nomesDoLote(g.lote).nomes) : rotuloDe(g.receita), g);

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
    nome.textContent = nomeDoGuardado(g);
    const det = document.createElement('small');
    det.textContent = descricao(g.receita, g.lote);
    abrir.append(nome, det);
    const apagar = document.createElement('button');
    apagar.type = 'button';
    apagar.className = 'botao-icone apagar-guardado';
    apagar.dataset.apagar = g.chave;
    const rotulo = nomeDoGuardado(g);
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
  const registro = { tipo: 'balcao-chaveiro', receita: r };
  let base = chaveGuardado(r);
  if (estado.modo === 'lote') {
    const { nomes } = nomesDoLote(estado.textoLote);
    if (!nomes.length) { avisar('Cole a lista de nomes antes de guardar.', 'erro'); return; }
    Object.assign(registro, { tipo: 'balcao-lote', lote: nomes.join('\n') });
    base = chaveLote(r, nomes);
  } else if (!r.texto.trim()) { avisar('Digite o nome antes de guardar.', 'erro'); return; }
  await carregarGuardados(); // (outra aba pode ter guardado)
  const onde = await escolherOndeGuardar({
    guardados: estado.guardados, base, identidade: identidadeDe(registro), identidadeDe,
    nome: nomeDoGuardado(registro), detalhe: (g) => descricao(g.receita, g.lote), aberto: estado.aberto,
  });
  if (!onde) return;
  registro.copia = onde.copia;
  const nome = nomeDoGuardado(registro);
  await armazenamento.gravar('projetos', onde.chave, { ...registro, nome, alterado: Date.now() });
  estado.aberto = onde.chave;
  await carregarGuardados();
  avisar(onde.atualiza ? `"${nome}" atualizado nos guardados.` : `"${nome}" guardado.`, 'ok');
}

async function abrirGuardado(chave) {
  const g = estado.guardados.find((x) => x.chave === chave);
  if (!g) return;
  estado.receita = normalizar(g.receita);
  estado.modelo = null;
  estado.modo = g.lote ? 'lote' : 'um';
  if (g.lote) estado.textoLote = g.lote;
  preencher(estado.receita);
  await pedirPrevia(true);
  estado.aberto = chave;
  avisar(`"${nomeDoGuardado(g)}" aberto.`, 'ok', 2500);
}

async function apagarGuardado(chave) {
  const g = estado.guardados.find((x) => x.chave === chave);
  if (!g) return;
  await apagarComDesfazer({ chaves: [chave], nome: `"${nomeDoGuardado(g)}"`, recarregar: carregarGuardados });
}

// --- início ---------------------------------------------------------------------

async function iniciar() {
  iniciarTema().catch((e) => console.warn('Tema:', e));
  document.querySelectorAll('[data-versao]').forEach((el) => { el.textContent = VERSAO_BALCAO; });
  montarFontes($('fontes'));
  const fonte2 = seletorDeFonte('Fonte da segunda linha', '', 'A mesma do nome');
  fonte2.name = 'fonte2';
  $('linha-fonte2').append(fonte2);
  const aoMudar = () => { atualizarCampos(); pedirPrevia(); };
  fontesPalavras = criarFontesDosNomes({ titulo: 'Fonte de cada palavra', grade: $('fontes'), aoMudar, rotuloGeral: 'Fonte da linha' });
  visuaisNomes = criarVisuaisDosNomes({ aoMudar, aoContar: mudarQuantidade });
  avisosDaPlaca = criarAvisosDaPlaca({ aoEscolher: resolverAviso });
  $('cada-nome').append(visuaisNomes.elemento);
  ferramentas = criarFerramentasDoLote({
    texto: () => $('campo-lote').value, trocarTexto: trocarLista, aoMudar: () => pedirPrevia(true),
    nomes: () => { const l = nomesDaLista($('campo-lote').value), chaves = chavesDosNomes(l.map((x) => x.nome)); return l.map((x, i) => ({ chave: chaves[i], nome: x.texto2 ? `${x.texto} / ${x.texto2}` : x.texto, qtd: x.qtd })); },
    mapa: () => { const l = estado.lote; return l && { malha: l.malha, quem: l.pecas.flatMap((p) => p.malha.objetos.map(() => p.quem)), titulo: `${l.nomes.length} nomes` }; },
  });
  $('ferramentas-do-lote').append(ferramentas.elemento);
  $('caixa-avisos-placa').append(avisosDaPlaca.elemento);
  $('fontes-separadas').append(fontesPalavras.elemento);
  await carregarFilamentosAms(); // os nomes e cores dos slots 2 e 3 que o Yuri guardou
  await carregarCoresLivres();
  montarSlots($('slots-base'), 'filBase');
  montarSlots($('slots-letras'), 'filLetras');
  montarSlots($('slots-aro'), 'filAro');
  montarSlots($('slots-detalhe'), 'filDetalhe');
  montarSlots($('slots-enfeite'), 'filEnfeite');
  montarSlots($('slots-miolo'), 'filMiolo');
  montarSlots($('slots-pingente'), 'filPingente');
  montarSlots($('slots-miolo-pingente'), 'filMioloPingente');
  montarSlots($('slots-corpo-p'), 'filCorpo');
  montarSlots($('slots-miolo-p'), 'filMioloP');
  document.querySelectorAll('.formas[data-campo]').forEach(montarFormas);
  document.querySelectorAll('[data-contornos]').forEach(montarContornos);
  montarModelos($('modelos'));
  colecoes = criarColecoes($('colecoes'), { campoVerso: $('campo-verso'), abrirLista() {
    const lote = document.querySelector('#form-chaveiro input[name="quantos"][value="lote"]');
    lote.checked = true;
    lote.dispatchEvent(new Event('change', { bubbles: true }));
    $('titulo-nome').scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('campo-lote').focus({ preventScroll: true });
    $('campo-lote').select();
  } });
  $('jeitos-nome').innerHTML = JEITOS_DO_NOME.map((j) => `<label class="segmento"><input type="radio" name="jeitoNome" value="${j.id}"><span>${j.nome}</span></label>`).join('');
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
  telaPingentes = criarTelaPingentes({ mostrar: mostrarPingentes, erro: erroPingentes });
  await telaPingentes.iniciar();
  for (const p of await modelosDaCasa().catch((e) => { console.warn('Modelos da casa:', e); return []; })) { PLANOS.push(p); PRODUTOS.push(p.id); }
  definirProdutos(PLANOS); // (os modelos da casa também podem ir no kit)
  montarPlanos();
  telaBandeja = criarTelaBandeja({
    caixa: $('planos'), produtos: () => PLANOS, mostrar: mostrarBandeja, erro: erroBandeja, progresso: (t) => { if (estado.produto === 'bandeja') $('medidas').textContent = t; },
    editar: (item) => editarDaBandeja(item).catch((e) => avisar(`Não consegui abrir a peça: ${e.message}`, 'erro', 0)), configuracao: configuracaoDaA1,
    aoContar: (n) => { $('conta-bandeja').textContent = n || ''; $('conta-bandeja').hidden = !n; },
  });
  await telaBandeja.iniciar().catch((e) => console.warn('Bandeja:', e));
  document.querySelectorAll('input[name="produto"]').forEach((r) => r.addEventListener('change', () => { if (r.checked) trocarProduto(r.value); }));

  const form = $('form-chaveiro');
  form.addEventListener('input', () => { atualizarCampos(); pedirPrevia(); });
  form.addEventListener('change', () => { atualizarCampos(); pedirPrevia(); });
  form.addEventListener('submit', (e) => { e.preventDefault(); pedirPrevia(true); });
  $('campo-texto').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.currentTarget.blur(); });
  $('campo-texto2').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.currentTarget.blur(); });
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
    else if (acao === 'bandeja') porNaBandeja().catch((erro) => avisar(`Não consegui pôr na bandeja: ${erro.message}`, 'erro', 0));
    else if (acao === 'ver-bandeja') trocarProduto('bandeja');
    else if (acao === 'enquadrar') estado.visualizador.enquadrar('iso', { animar: true });
    else if (acao === 'guardar') guardar().catch((erro) => avisar(`Não consegui guardar: ${erro.message}`, 'erro', 0));
    else if (acao === 'ver-avisos') [...document.querySelectorAll('.avisos-placa')].find((x) => x.offsetParent).scrollIntoView({ behavior: 'smooth', block: 'center' });
    else if (acao === 'versoes') verVersoes().catch((erro) => avisar(`Não consegui abrir as versões: ${erro.message}`, 'erro', 0));
    else if (acao === 'modelo') usarModelo(b.dataset.modelo);
    else if (acao === 'trocar-forma') $('secao-enfeite').scrollIntoView({ behavior: 'smooth', block: 'start' });
    else if (acao === 'padrao') {
      estado.modelo = null;
      estado.receita = normalizar({ ...CHAVEIRO_PADRAO, texto: estado.receita.texto, texto2: estado.receita.texto2, estilo: estado.receita.estilo });
      preencher(estado.receita);
      pedirPrevia(true);
    }
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e') { e.preventDefault(); exportar(); }
  });

  carregarGuardados().catch((e) => console.warn('Guardados não lidos:', e));
  await carregarBibliotecas();
  desenharIcones();
  colecoes.desenhar();
  // (#chaveiro:moldura abre o chaveiro já no modelo pronto; #lapis:ponteira, o lápis já com a ponteira)
  const [doEndereco, modelo] = location.hash.slice(1).split(':');
  if (doEndereco === 'chaveiro' && acharModelo(modelo)) usarModelo(modelo);
  const pedido = PRODUTOS.includes(doEndereco) ? doEndereco : await armazenamento.ler('preferencias', CHAVE_PRODUTO, 'chaveiro').catch(() => 'chaveiro');
  await pedirPrevia(true);
  trocarProduto(pedido, { gravar: false });
  const doModelo = PLANOS.find((p) => p.id === doEndereco);
  if (modelo && doModelo && doModelo.acoes && Object.hasOwn(doModelo.acoes, modelo)) await telasPlanos[doEndereco].usarModelo(modelo);
  ligarAtualizacao().catch((e) => console.warn('Service worker não registrado:', e));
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
