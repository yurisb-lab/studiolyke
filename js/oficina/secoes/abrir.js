// Seção: abrir modelo (arquivo, arrastar e soltar, vários arquivos juntos) e modo leve.

import { VERSAO } from '../../config.js';
import { trazer } from '../../base/rede.js';
import { perfilEmUso } from '../../base/capacidade.js';
import { estimarAbertura, formatarMB, formatarTriangulos, extensao, FORMATOS } from '../../base/memoria.js';
import { transferiveis } from '../../base/malha.js';
import * as armazenamento from '../../base/armazenamento.js';
import { EXTENSAO_VAZIA } from '../../base/mesa-vazia.js';
import * as projetos from '../../base/projetos.js';
import { GravadorZip } from '../../base/io/zip-gravar.js';
import { tamanhoSuspeito } from '../../base/mesa/escalar.js';
import { executar, ligarWorker } from '../tarefas.js';
import { avisar } from '../../base/ui/paineis.js';
import { $, estado, visualizador } from '../estado.js';
import { aparencia, mostrarModelo, telaParaMostrar } from './exportar.js';
import { depoisDeMudar, recuperarModelo } from './historico.js';
import { aplicarSelecaoDoHistorico, mostrarDestaque } from './selecao.js';
import { executarPesada } from './recortar.js';
import { limiteConferir, definirDiagnostico, invalidarConserto } from './consertar.js';
import { corteDepoisDeMudarModelo } from './corte.js';
import { guardarBase, trabalhoAnterior, guardarAnterior, salvarProjetoAgora } from './projetos.js';
import { atualizarPaineis, atualizarMedidor } from './paineis.js';
import { esquecerPecas, reencontrarPecas } from './lembrar-pecas.js';

export function escolherArquivo() {
  if (estado.ocupado) return;
  $('entrada-arquivo').click();
}

export function ligarArrastarESoltar() {
  const area = document.body;
  let contador = 0;
  area.addEventListener('dragenter', (e) => {
    if (!e.dataTransfer || ![...e.dataTransfer.types].includes('Files')) return;
    e.preventDefault();
    contador++;
    document.body.classList.add('soltando');
  });
  area.addEventListener('dragover', (e) => {
    if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault();
  });
  area.addEventListener('dragleave', () => {
    contador = Math.max(0, contador - 1);
    if (!contador) document.body.classList.remove('soltando');
  });
  area.addEventListener('drop', (e) => {
    e.preventDefault();
    contador = 0;
    document.body.classList.remove('soltando');
    const lista = e.dataTransfer ? [...e.dataTransfer.files] : [];
    juntarArquivos(lista).then((arquivo) => { if (arquivo) abrirArquivo(arquivo); });
  });
}

/**
 * Vários arquivos de uma vez (OBJ + MTL + imagem, glTF + .bin + imagem): junta num .zip
 * (sem comprimir), para o projeto guardar um arquivo só e o histórico reabrir igual.
 * Um arquivo só: volta ele mesmo.
 */
export async function juntarArquivos(lista) {
  if (!lista.length) return null;
  if (lista.length === 1) return lista[0];
  const modelos = ['glb', 'gltf', 'obj', 'ply', 'stl', '3mf', 'lyke', 'zip'];
  const principal = modelos.map((e) => lista.find((a) => extensao(a.name) === e)).find(Boolean);
  if (!principal) {
    avisar('Entre os arquivos escolhidos não há nenhum modelo (GLB, glTF, OBJ, PLY, STL ou 3MF).', 'erro');
    return null;
  }
  if (!['obj', 'gltf', 'ply'].includes(extensao(principal.name))) return principal;
  const zip = new GravadorZip();
  await zip.adicionar(principal.name, new Uint8Array(await principal.arrayBuffer()), { comprimir: false });
  for (const a of lista) if (a !== principal) await zip.adicionar(a.name, new Uint8Array(await a.arrayBuffer()), { comprimir: false });
  const pedacos = zip.finalizar();
  return new File([new Blob(pedacos)], principal.name.replace(/\.[a-z0-9]+$/i, '') + '.zip', { type: 'application/zip' });
}

// --- abrir modelo -------------------------------------------------------------

export async function abrirArquivo(arquivo) {
  if (estado.ocupado) {
    avisar('Espere o modelo atual terminar de abrir.', 'aviso');
    return;
  }
  const ext = extensao(arquivo.name);
  if (ext === 'svg') { const { abrirSvgNaMesa } = await trazer(() => import('./criar.js')); await abrirSvgNaMesa(arquivo); return; } // desenho: vai para Criar › Desenhar
  const vazia = ext === EXTENSAO_VAZIA;
  if (!FORMATOS.includes(ext) && ext !== 'lyke' && !vazia) {
    avisar(`O arquivo "${arquivo.name}" não é um modelo que o app abre (STL, OBJ, 3MF, GLB, glTF, PLY, SVG, .zip com eles ou projeto .lyke).`, 'erro');
    return;
  }
  let simplificarPara = null;
  if (ext !== 'lyke' && !vazia) {
    const est = await estimarAbertura(arquivo);
    if (est.picoMB > estado.perfil.orcamentoMB) {
      const escolha = await perguntarModeloGrande(arquivo, est);
      if (escolha === 'cancelar') return;
      if (escolha === 'simplificar') simplificarPara = alvoSimplificacao();
    }
  }
  const anterior = await trabalhoAnterior();
  const t0 = performance.now();
  const textura = texturaDoPerfil();
  const antes = trabalhoDeAgora();
  let r;
  try {
    r = await carregar({ arquivo, simplificarPara, textura, novo: true, texto: ext === 'lyke' ? 'Abrindo o projeto…' : vazia ? 'Preparando a mesa…' : 'Abrindo…' });
  } catch (erro) {
    await naoAbriu(arquivo.name, erro, antes);
    return;
  }
  guardarAnterior(anterior); // (sem esperar: até o fim daqui o histórico ainda é o do modelo de antes)
  const s = ((performance.now() - t0) / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  estado.historico.limpar();
  estado.editando = null;
  if (r.projeto) {
    // projeto .lyke: o worker já refez as receitas
    const modelo = r.modelo;
    estado.arquivoBase = modelo;
    estado.historico.carregar(r.projeto);
    estado.historico.depoisDeReabrir(estado.historico.receitasAte().passos, r);
    estado.historico.selecaoInicial = r.projeto.selecaoAtual || null;
    estado.projeto = {
      ...projetos.novoRegistro({ nome: r.projeto.nome, base: { nome: modelo.name, tamanho: modelo.size, simplificarPara: r.projeto.base && r.projeto.base.simplificarPara, textura: (r.projeto.base && r.projeto.base.textura) || null } }),
      selecoes: r.projeto.selecoes || [],
      selecaoAtual: r.projeto.selecaoAtual || null,
      criado: r.projeto.criado || Date.now(),
    };
    guardarBase(modelo, r.anexos); // (a vista do outro aparelho não serve aqui: a peça é enquadrada)
    aplicarSelecaoDoHistorico();
    avisarFalhas(r.falhas);
    avisar(`Projeto "${r.projeto.nome}" aberto em ${s} s (${estado.historico.passos.length} passos).`, 'ok');
    // um .lyke aberto aqui vira projeto salvo neste navegador
    estado.guardandoBase.then(() => salvarProjetoAgora({ silencioso: true }));
  } else {
    estado.arquivoBase = arquivo;
    estado.projeto = projetos.novoRegistro({
      nome: projetos.nomeDoArquivo(arquivo.name),
      base: { nome: arquivo.name, tamanho: arquivo.size, simplificarPara, textura },
      versaoApp: VERSAO,
    });
    guardarBase(arquivo);
    if (!vazia) avisar(`${arquivo.name} aberto em ${s} s (${formatarTriangulos(r.malha.indices.length / 3)} triângulos).`);
    for (const a of r.malha.avisos) avisar(a, 'aviso', 8000);
    if (ext !== '3mf' && !vazia) await conferirTamanho();
  }
  document.body.classList.add('com-modelo');
  depoisDeMudar();
}

/** O que voltar se o próximo modelo não abrir: { nome, vista }, ou null sem nada aberto. */
export function trabalhoDeAgora() {
  return estado.malha && estado.projeto ? { nome: estado.projeto.nome, vista: visualizador.vista() } : null;
}

/** O modelo não abriu: avisa e volta sozinho ao trabalho que estava aberto. */
export async function naoAbriu(nome, erro, antes) {
  const motivo = `Não consegui abrir "${nome}": ${semPonto(erro.message)}.`;
  if (!antes) { avisar(motivo, 'erro', 0); return; }
  const depois = `"${antes.nome}" continua aberto, do jeito que estava.`;
  if (erro.intacto) { avisar(`${motivo} ${depois}`, 'erro', 0); return; }
  await recuperarModelo({ motivo, depois, vista: antes.vista, tipo: 'erro', duracao: 0 });
}

/** Mensagem de erro sem o ponto final (para entrar no meio de uma frase). */
export const semPonto = (texto) => String(texto || 'erro desconhecido').replace(/[.\s]+$/, '');

/**
 * Quanto a textura de um modelo colorido pode dividir a superfície (triângulos) e o
 * maior lado da imagem, pelo aparelho. Fica guardado no projeto: o histórico reabre o
 * modelo sempre com os mesmos triângulos, mesmo trocando o modo leve.
 */
export function texturaDoPerfil() {
  return { limite: estado.perfil.limiteTextura || 2_000_000, lado: estado.perfil.ladoTextura || 4096 };
}

/**
 * Abre um arquivo no worker (com receitas, se vierem) e põe na tela.
 *   novo = modelo novo (limpa a tela e enquadra); senão é o histórico refazendo
 *   (a câmera fica onde está).
 *   lembradas = as escolhas por peça de antes (lembrarPecas), para reencontrar
 * Devolve a resposta do worker. Se der erro, o modelo fica fora da memória e o erro sobe:
 * quem chamou volta ao trabalho de antes (recuperarModelo). Com erro.intacto, nem chegou a
 * começar (a internet falhou): o que estava aberto continua na tela.
 */
export async function carregar({ arquivo, simplificarPara = null, textura = null, receitas = null, ponto = null, guardarVolta = false, novo = true, texto = 'Abrindo…', lembradas = null, editou = false }) {
  estado.ocupado = true;
  atualizarPaineis();
  mostrarProgresso(texto, 0);
  let worker;
  try {
    worker = await ligarWorker();
  } catch (erro) {
    estado.ocupado = false;
    esconderProgresso();
    atualizarPaineis();
    erro.intacto = true;
    throw erro;
  }
  // Libera o modelo anterior ANTES de abrir o novo (no PC de 4 GB isso faz diferença).
  estado.malha = null;
  estado.tela = null;
  if (novo) {
    estado.caixa = null;
    Object.assign(estado.conserto, { diag: null, valido: false, previa: null, ver: null, avisoFechado: false, avisoCorFechado: false });
    estado.sel.mascara = null;
    estado.sel.ctx = null;
    estado.sel.resumo = null;
    visualizador.limpar();
  }
  atualizarPaineis();
  mostrarProgresso(texto, 0);
  try {
    const r = await executar('abrir', {
      arquivo,
      limiteTela: estado.perfil.limiteTela,
      simplificarPara,
      limiteTextura: (textura || texturaDoPerfil()).limite,
      ladoTextura: (textura || texturaDoPerfil()).lado,
      receitas,
      ponto,
      guardarVolta,
      anexos: await anexosDasReceitas(receitas),
      conferir: novo ? limiteConferir() : 0,
    }, [], mostrarProgresso, null, worker);
    estado.malha = r.malha;
    if (novo) esquecerPecas();
    else reencontrarPecas(lembradas, { editou });
    estado.tela = r.tela;
    estado.caixa = r.caixa;
    estado.limiteDaTela = estado.perfil.limiteTela;
    estado.versaoTela++;
    mostrarModelo(telaParaMostrar(), r.caixa, aparencia());
    if (novo) visualizador.enquadrar('iso');
    else mostrarDestaque();
    corteDepoisDeMudarModelo(novo);
    if (novo) definirDiagnostico(r.diagnostico || null);
    else invalidarConserto();
    return r;
  } catch (erro) {
    console.warn('Não abriu o modelo:', erro);
    throw erro;
  } finally {
    estado.ocupado = false;
    esconderProgresso();
    atualizarPaineis();
    atualizarMedidor();
  }
}

/** Os arquivos que as receitas usam (Adicionar, trocar a cabeça…): { chave: Blob }. */
export async function anexosDasReceitas(receitas) {
  const anexos = {};
  for (const r of receitas || []) {
    if (!r.params || !r.params.chave || anexos[r.params.chave]) continue;
    const blob = await projetos.lerArquivo(r.params.chave).catch(() => null);
    if (blob) anexos[r.params.chave] = blob instanceof File ? blob : new File([blob], r.params.arquivo || r.params.nome || 'modelo');
  }
  return Object.keys(anexos).length ? anexos : null;
}

/**
 * Modelo com tamanho estranho (GLB de IA com 1 a 2 metros, OBJ com 1 a 2 mm):
 * pergunta a maior medida certa e escala (vira o passo "Tamanho" do histórico).
 */
export async function conferirTamanho() {
  const c = estado.caixa;
  if (!c) return;
  const maior = Math.max(...c.tamanho);
  const suspeito = tamanhoSuspeito(maior);
  if (!suspeito) return;
  const fmt = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: x < 10 ? 2 : 0 });
  const medidas = `${fmt(c.tamanho[0])} × ${fmt(c.tamanho[1])} × ${fmt(c.tamanho[2])} mm`;
  $('tam-texto').textContent = suspeito.motivo === 'grande'
    ? `A peça abriu com ${medidas}: grande demais para uma peça impressa (modelos GLB costumam vir em metros, sem a medida real). Qual é a maior medida que ela deve ter?`
    : `A peça abriu com ${medidas}: pequena demais (o arquivo não diz a unidade). Qual é a maior medida que ela deve ter?`;
  $('tam-medida').value = String(suspeito.sugestao);
  const dialogo = $('dialogo-tamanho');
  const medida = await new Promise((resolver) => {
    const responder = (v) => { dialogo.close(); resolver(v); };
    $('tam-usar').onclick = () => responder(Number(String($('tam-medida').value).replace(',', '.')));
    $('tam-manter').onclick = () => responder(null);
    $('tam-medida').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('tam-usar').click(); } };
    dialogo.oncancel = (e) => { e.preventDefault(); responder(null); };
    dialogo.showModal();
  });
  if (!(medida > 0)) return;
  await mudarTamanho(Math.min(2000, medida), maior);
}

/** Escala o modelo para a maior medida "depois" (mm). */
export async function mudarTamanho(depois, antes) {
  const params = { antes, depois, fator: depois / antes, juntas: true };
  const r = await executarPesada('escalar', params, 'Mudando o tamanho…');
  if (!r) return;
  if (r.erro) { avisar(r.erro, 'erro', 0); return; }
  visualizador.enquadrar('iso', { animar: true });
  avisar(`Tamanho: maior medida ${depois.toLocaleString('pt-BR')} mm. Ctrl+Z desfaz; para mudar, edite o passo no Histórico.`, 'ok', 6000);
}

export function avisarFalhas(falhas) {
  for (const f of falhas || []) avisar(`Um passo do histórico não deu certo e foi pulado: ${f.mensagem}`, 'aviso', 8000);
}

export function alvoSimplificacao() {
  return estado.perfil.limiteTela * 2;
}

export function perguntarModeloGrande(arquivo, est) {
  const dialogo = $('dialogo-grande');
  const alvo = alvoSimplificacao();
  $('dlg-texto').textContent = `"${arquivo.name}" tem cerca de ${formatarTriangulos(est.triangulos)} triângulos e deve usar uns ${formatarMB(est.picoMB)} para abrir. Neste aparelho o seguro é até ${formatarMB(estado.perfil.orcamentoMB)}.`;
  $('dlg-sugestao').textContent = est.triangulos > alvo
    ? `Sugestão: simplificar para ${formatarTriangulos(alvo)} triângulos ao abrir. A forma quase não muda e tudo fica mais rápido.`
    : 'Feche outros programas (como o Bambu Studio) e abas antes de abrir.';
  $('dlg-simplificar').hidden = est.triangulos <= alvo;
  $('dlg-outro-aparelho').hidden = !estado.capacidade.avisarOutroAparelho;
  return new Promise((resolver) => {
    const responder = (valor) => {
      dialogo.close();
      resolver(valor);
    };
    $('dlg-simplificar').onclick = () => responder('simplificar');
    $('dlg-completo').onclick = () => responder('completo');
    $('dlg-cancelar').onclick = () => responder('cancelar');
    dialogo.oncancel = (e) => { e.preventDefault(); responder('cancelar'); };
    dialogo.showModal();
  });
}

export function mostrarProgresso(fase, fracao) {
  const el = $('progresso');
  el.hidden = false;
  $('progresso-texto').textContent = fase;
  $('progresso-barra').style.width = `${Math.round((fracao || 0) * 100)}%`;
}

export function esconderProgresso() {
  $('progresso').hidden = true;
}

// --- modo leve ----------------------------------------------------------------

export async function mudarModoLeve(preferencia) {
  if (estado.ocupado) return;
  estado.ocupado = true;
  try {
    estado.preferenciaLeve = preferencia;
    estado.perfil = perfilEmUso(estado.capacidade, preferencia);
    document.documentElement.dataset.modoLeve = estado.perfil.modoLeve ? 'ligado' : 'desligado';
    try {
      await armazenamento.gravar('preferencias', 'modoLeve', preferencia);
    } catch (e) {
      console.warn('Não salvou a preferência do modo leve', e);
    }
    visualizador.aplicarPerfil(estado.perfil);
    await refazerTelaSePreciso();
  } finally {
    estado.ocupado = false;
    atualizarPaineis();
    atualizarMedidor();
  }
}

/**
 * Com outro limite de triângulos, a malha leve da tela é refeita a partir da completa.
 * forcar: refaz de qualquer jeito (o desfazer da pintura sem os estados da tela guardados).
 */
export async function refazerTelaSePreciso(forcar = false) {
  const m = estado.malha;
  if (!m) return;
  const tri = m.indices.length / 3;
  const limite = estado.perfil.limiteTela;
  const naTela = estado.tela ? estado.tela.indices.length / 3 : tri;
  // com pintura a tela é sempre montada no worker (por cor); refaz se o limite mudou
  const precisa = forcar || (m.pinturaCor || m.corSuave
    ? estado.limiteDaTela !== limite
    : (tri <= limite ? !!estado.tela : (naTela > limite * 1.15 || naTela < Math.min(tri, limite) * 0.6)));
  if (!precisa) return;
  if (tri <= limite && !m.pinturaCor && !m.corSuave) {
    estado.tela = null;
    estado.versaoTela++;
    mostrarModelo(m, estado.caixa, aparencia());
    mostrarDestaque();
    return;
  }
  mostrarProgresso('Refazendo a malha leve…', 0);
  try {
    // A malha vai emprestada ao worker (transferida, sem cópia) e volta junto com a tela.
    estado.malha = null;
    const r = await executar('tela', { malha: m, limiteTela: limite }, transferiveis(m), mostrarProgresso);
    estado.malha = r.malha;
    if (r.erro) { avisar(`Não consegui refazer a malha da tela: ${semPonto(r.erro)}.`, 'erro', 0); return; }
    estado.tela = r.tela;
    estado.limiteDaTela = limite;
    estado.versaoTela++;
    mostrarModelo(telaParaMostrar(), estado.caixa, aparencia());
    mostrarDestaque();
  } catch (erro) {
    console.error(erro);
    if (!estado.malha) await recuperarModelo({ motivo: `Não consegui refazer a malha da tela: ${semPonto(erro.message)}.` });
  } finally {
    esconderProgresso();
  }
}
