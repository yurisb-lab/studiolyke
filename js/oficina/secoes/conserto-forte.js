// Seção: conserto forte (fundir ou refazer por voxels) e alisar a superfície.

import { transferiveis } from '../../base/malha.js';
import { temImagem } from '../../base/lugar-da-imagem.js';
import * as sel from '../nucleo/selecao.js';
import { executar } from '../tarefas.js';
import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import { renderizarConsertar, renderizarAvisoMalha, alvoSugerido } from '../ui/painel-consertar.js';
import { ALVOS_SIMPLIFICAR, DESVIO_SIMPLIFICAR_MIN, DESVIO_SIMPLIFICAR_MAX, MANCHAS_MAX, MAXIMO_FILAMENTOS, CORES_POR_PECA_MAX } from '../padroes.js';
import { escolhaValida, nomeDaEscolha } from './pecas.js';
import { estimarFundir } from '../nucleo/estimativa-voxels.js';
import { LIMITE_MIN as LIMITE_ALISAR_MIN, LIMITE_MAX as LIMITE_ALISAR_MAX, RESOLUCAO_MIN, RESOLUCAO_MAX } from '../padroes.js';
import { $, estado, visualizador, paineis } from '../estado.js';
import { mostrarProgresso, esconderProgresso } from './abrir.js';
import { aparencia, mostrarModelo, telaParaMostrar, atualizarBotoes, corDoModeloSemFilamentos } from './exportar.js';
import { recuperarModelo } from './historico.js';
import { mostrarDestaque } from './selecao.js';
import { segundos, executarPesada } from './recortar.js';
import { limiteConferir, mapaLigado, alternarMapaDeEspessura, mostrarMarcasDoConserto, verItemDoConserto, abrirSecaoConsertar, conferirMalhaAgora, previaConserto, mostrarLadoDoConserto, sairDaPrevia, cancelarConserto, aplicarConserto } from './consertar.js';
import { ligarMedida } from './organizar.js';
import { sairDoCorte } from './corte.js';
import { atualizarPaineis, atualizarMedidor } from './paineis.js';
import { sincronizar, levarAte } from './abas.js';

// --- conserto forte (etapa 1.11c) ------------------------------------------------

/** Parâmetros do conserto forte (os mesmos na prévia e na receita). */
export function paramsDoForte() {
  const f = estado.conserto.forte;
  return { modo: f.modo, resolucao: f.resolucao, cores: f.cores ? 'auto' : false };
}

/** Quanto o refazer por voxels deve levar neste aparelho (guardado enquanto a peça é a mesma). */
export function estimativaDoForte() {
  const c = estado.conserto, m = estado.malha;
  if (!m || c.forte.modo !== 'voxels') return null;
  const chave = `${m.indices.length}:${m.posicoes.length}:${m.objetos.length}:${c.forte.resolucao}:${estado.versaoTela}`;
  if (!c.estimativa || c.estimativa.chave !== chave) {
    const e = estimarFundir(m, c.forte.resolucao);
    // o teste rápido dá ~1,5 ms num PC comum; aparelho mais lento leva mais
    const fator = Math.max(1, ((estado.capacidade && estado.capacidade.testeMs) || 1.5) / 1.5);
    c.estimativa = { chave, segundos: e.segundos * fator };
  }
  return c.estimativa;
}

/**
 * Prévia de uma operação do conserto forte: roda numa cópia (no worker) e mostra o
 * antes e o depois. receita = { tipo, params, texto }. Nada muda ainda.
 */
export async function previaOperacao(receita) {
  const c = estado.conserto;
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  if (c.previa) sairDaPrevia();
  if (estado.corte.ativo) sairDoCorte();
  if (estado.medida.ativo) ligarMedida(false);
  if (mapaLigado()) c.mapa.ligado = false;
  estado.ocupado = true;
  atualizarBotoes();
  mostrarProgresso(receita.texto, 0);
  estado.malha = null;
  try {
    const r = await executar('previa-operacao', { malha: m, receita, limiteTela: estado.perfil.limiteTela, arquivo: estado.arquivoBase }, transferiveis(m), mostrarProgresso);
    estado.malha = r.malha;
    if (r.erro) {
      if (!estado.tela || !estado.tela.posicoes) {
        mostrarModelo(telaParaMostrar(), estado.caixa, aparencia());
        mostrarDestaque();
      }
      avisar(`Não deu: ${r.erro}`, 'erro', 10000);
      return null;
    }
    c.previa = r.previa;
    c.ver = null;
    if (modoGaveta()) paineis.fechar();
    mostrarLadoDoConserto('depois');
    return r.previa.info;
  } catch (erro) {
    console.error(erro);
    if (!estado.malha) await recuperarModelo();
    return null;
  } finally {
    estado.ocupado = false;
    esconderProgresso();
    atualizarPaineis();
    atualizarMedidor();
  }
}

/** Tem seleção (não vazia) para o "Só na seleção" do alisar? */
export function temSelecaoParaAlisar() {
  return !!(estado.malha && estado.sel.mascara && !sel.vazia(estado.sel.mascara));
}

/** Prévia do alisar a superfície (1.11c2), com os valores da seção Consertar. */
export function previaAlisar() {
  const a = estado.conserto.alisar;
  const params = { intensidade: a.intensidade, limite: a.limite, quina: a.quina };
  if (a.selecao && temSelecaoParaAlisar()) params.selecao = sel.compactar(estado.sel.mascara);
  return previaOperacao({ tipo: 'alisar', params, texto: 'Alisando (prévia)…' });
}

/** Peças do simplificar (2.9a): as escolhidas (com "Só as peças escolhidas") ou todas. */
function pecasDoSimplificar() {
  const m = estado.malha;
  if (!m) return { objetos: [], total: 0, escolhidas: 0, nome: '' };
  const escolhidas = escolhaValida();
  const so = estado.conserto.simplificar.so && escolhidas.length > 0;
  const objetos = so ? escolhidas.slice() : [];
  const total = so ? objetos.reduce((s, io) => s + m.objetos[io].numTriangulos, 0) : m.indices.length / 3;
  return { objetos, total, escolhidas: escolhidas.length, nome: escolhidas.length ? nomeDaEscolha(escolhidas) : '' };
}

/** Prévia do simplificar (2.9a), com os valores da seção Consertar. */
export function previaSimplificar() {
  const x = estado.conserto.simplificar;
  const pc = pecasDoSimplificar();
  const opcoes = ALVOS_SIMPLIFICAR.filter((a) => a < pc.total);
  const alvo = opcoes.includes(x.alvo) ? x.alvo : alvoSugerido(pc.total);
  if (!alvo) { avisar('Já está leve: nada a simplificar.', 'info'); return null; }
  const params = { alvo, desvio: x.desvio };
  if (pc.objetos.length) {
    params.objetos = pc.objetos;
    if (pc.objetos.length === 1) params.nome = estado.malha.objetos[pc.objetos[0]].nome;
  }
  return previaOperacao({ tipo: 'simplificar', params, texto: 'Simplificando (prévia)…' });
}

/** Peças para a lista "Ajustar peça por peça" das cores (2.9b). */
function dadosDasCores() {
  const m = estado.malha;
  if (!m || !m.corSuave) return { temCor: false, pecas: [] };
  const pecas = [];
  m.objetos.forEach((o, io) => {
    if (o.partes.some((p) => !p.subtipo || p.subtipo === 'normal_part')) pecas.push({ io, nome: o.nome || `Peça ${io + 1}` });
  });
  return { temCor: true, pecas };
}

/** Receita das cores do modelo para filamentos (2.9b), com os valores da seção Consertar. */
function paramsDasCoresDaTela() {
  const x = estado.conserto.cores;
  const params = { cores: x.cores, maximo: x.maximo, manchas: x.manchas, aberturas: x.aberturas, fino: x.fino !== false };
  if (Object.keys(x.porPeca).length) params.porPeca = { ...x.porPeca };
  if (x.aberturas && x.fora.length) params.fora = x.fora.slice();
  if (x.juntas.length) params.juntas = x.juntas.map((g) => g.slice());
  if (temImagem(estado.malha)) params.imagem = true; // a cor vem da imagem do arquivo original (3.3a)
  return params;
}

/** Prévia das cores do modelo para filamentos (2.9b). */
export function previaCores() {
  if (!estado.malha || !estado.malha.corSuave) { avisar('Este modelo não tem cor própria para transformar em filamentos.', 'info'); return null; }
  estado.conserto.cores.marcadas = [];
  return previaOperacao({ tipo: 'cores-filamentos', params: paramsDasCoresDaTela(), texto: 'Separando as cores (prévia)…' });
}

/** Atalho "4 cores (AMS)" (3.3b): automático, no máximo 4 no total, direto na prévia. */
export function previaQuatroCores() {
  if (estado.ocupado) return null;
  Object.assign(estado.conserto.cores, { cores: 0, maximo: 4, porPeca: {}, juntas: [] });
  return previaCores();
}

/** As cores da prévia aberta (vazio se a prévia não é a das cores). */
function coresDaPrevia() {
  const pv = estado.conserto.previa;
  return pv && pv.receita && pv.receita.tipo === 'cores-filamentos' ? (pv.info.cores || []) : [];
}

/** Junta as cores marcadas na prévia numa só e refaz a prévia (3.3b). */
export function juntarCoresMarcadas() {
  const z = estado.conserto.cores;
  if (estado.ocupado) return null;
  const escolhidas = coresDaPrevia().filter((c) => z.marcadas.includes(c.cor));
  if (escolhidas.length < 2) return null;
  const tons = escolhidas.flatMap((c) => (c.juntou.length ? c.juntou : [c.cor]));
  z.juntas = [...z.juntas.filter((g) => !g.some((h) => tons.includes(h))), tons];
  return previaCores();
}

/** Desfaz a junção de uma cor da prévia (as cores dela voltam a ser filamentos separados). */
export function separarCor(cor) {
  const z = estado.conserto.cores;
  if (estado.ocupado) return null;
  const c = coresDaPrevia().find((x) => x.cor === cor);
  if (!c) return null;
  z.juntas = z.juntas.filter((g) => !g.some((h) => c.juntou.includes(h)));
  return previaCores();
}

// passos de preparo: depois deles o aviso da cor continua valendo; com outro passo, sai da frente
const PREPARO = new Set(['escalar', 'simplificar', 'consertar', 'fundir', 'alisar', 'tampar-aberturas']);

/** Mostrar o aviso "este modelo tem cor própria" sobre a peça? (3.3b) */
function mostrarAvisoDaCor() {
  if (estado.conserto.avisoCorFechado || !corDoModeloSemFilamentos()) return false;
  const h = estado.historico;
  return h.passos.slice(0, h.posicao).every((x) => PREPARO.has(x.tipo));
}

/** Prévia de tampar as aberturas (2.9c); as desmarcadas (nas cores ou aqui) ficam. */
export function previaTampar() {
  if (!estado.malha) return null;
  const fora = estado.conserto.cores.fora;
  return previaOperacao({ tipo: 'tampar-aberturas', params: fora.length ? { fora: fora.slice() } : {}, texto: 'Tampando as aberturas (prévia)…' });
}

export function previaForte() {
  const p = paramsDoForte();
  return previaOperacao({ tipo: 'fundir', params: p, texto: p.modo === 'voxels' ? 'Refazendo a malha (prévia)…' : 'Fundindo (prévia)…' });
}

/** Aplica de verdade a operação da prévia (entra no histórico, com ponto de restauração). */
export async function aplicarOperacaoDaPrevia() {
  const { receita } = estado.conserto.previa;
  sairDaPrevia();
  const texto = receita.texto.replace(' (prévia)', '');
  const r = await executarPesada(receita.tipo, receita.params, texto);
  if (!r) return null;
  // depois de tampar, as aberturas que sobraram ganham números novos
  if (receita.tipo === 'tampar-aberturas' && !r.erro) estado.conserto.cores.fora = [];
  if (r.erro) {
    avisar(`Não deu: ${r.erro}`, 'erro', 10000);
    return r;
  }
  for (const a of r.info.avisos || []) avisar(a, 'aviso', 12000);
  avisar(`Pronto (${segundos(r.segundos)} s). Desfazer volta como era.`, 'ok', 6000);
  return r;
}

export function renderizarPainelConsertar() {
  sincronizar();
  const dados = {
    temModelo: !!estado.malha,
    conserto: estado.conserto,
    ocupado: estado.ocupado,
    grande: !!estado.malha && estado.malha.indices.length / 3 > limiteConferir(),
    estimativa: estimativaDoForte(),
    temSelecao: temSelecaoParaAlisar(),
    simplificar: pecasDoSimplificar(),
    cores: dadosDasCores(),
    avisoCor: mostrarAvisoDaCor(),
  };
  renderizarConsertar($('conteudo-consertar'), dados);
  renderizarAvisoMalha($('aviso-malha'), dados);
  document.body.classList.toggle('com-previa-conserto', !!estado.conserto.previa);
}

export function ligarConsertar() {
  const tratar = (e) => {
    const b = e.target.closest('[data-conserto], [data-conserto-ver], [data-conserto-vendo], [data-separar-cor]');
    if (!b || b.disabled) return;
    if (b.dataset.separarCor) return separarCor(b.dataset.separarCor);
    if (b.dataset.consertoVer) return verItemDoConserto(b.dataset.consertoVer);
    if (b.dataset.consertoVendo) return mostrarLadoDoConserto(b.dataset.consertoVendo);
    switch (b.dataset.conserto) {
      case 'conferir': return conferirMalhaAgora();
      case 'previa': return previaConserto();
      case 'aplicar': return aplicarConserto();
      case 'cancelar': return cancelarConserto();
      case 'mapa': return alternarMapaDeEspessura();
      case 'previa-forte': return previaForte();
      case 'previa-alisar': return previaAlisar();
      case 'previa-simplificar': return previaSimplificar();
      case 'previa-cores': return previaCores();
      case 'quatro-cores': return previaQuatroCores();
      case 'juntar-cores': return juntarCoresMarcadas();
      case 'ver-cores': return void levarAte('#cores-resultado');
      case 'previa-aberturas': return previaTampar();
      case 'ver-tudo':
        estado.conserto.marcas = true;
        estado.conserto.ver = null;
        mostrarMarcasDoConserto();
        abrirSecaoConsertar();
        return renderizarPainelConsertar();
      case 'fechar-aviso':
        estado.conserto.avisoFechado = true;
        estado.conserto.avisoCorFechado = true;
        return renderizarPainelConsertar();
      default:
    }
  };
  $('conteudo-consertar').addEventListener('click', tratar);
  $('aviso-malha').addEventListener('click', tratar);
  // a intensidade aparece enquanto arrasta (o valor só vale no "change")
  $('conteudo-consertar').addEventListener('input', (e) => {
    if (e.target.dataset.alisarCampo !== 'intensidade') return;
    const o = document.getElementById('alisar-intensidade-valor');
    if (o) o.textContent = e.target.value;
  });
  $('conteudo-consertar').addEventListener('change', (e) => {
    const x = e.target;
    const c = estado.conserto;
    if (x.dataset.consertoItem) {
      c.itens[x.dataset.consertoItem] = x.checked;
      mostrarMarcasDoConserto();
      renderizarPainelConsertar();
    } else if (x.dataset.consertoPeca !== undefined) {
      const io = Number(x.dataset.consertoPeca);
      c.fora = x.checked ? c.fora.filter((i) => i !== io) : [...new Set([...c.fora, io])];
      renderizarPainelConsertar();
    } else if (x.dataset.consertoCampo === 'espessura') {
      const v = Number(String(x.value).replace(',', '.'));
      if (v >= 0.4 && v <= 5) c.espessura = Math.round(v * 100) / 100;
      else avisar('A espessura das folhas vai de 0,4 a 5 mm.', 'aviso');
      renderizarPainelConsertar();
    } else if (x.dataset.consertoCampo === 'lado') {
      c.lado = x.value;
    } else if (x.dataset.forteCampo === 'modo') {
      c.forte.modo = x.value === 'voxels' ? 'voxels' : 'auto';
      renderizarPainelConsertar();
    } else if (x.dataset.forteCampo === 'resolucao') {
      const v = Number(String(x.value).replace(',', '.'));
      if (v >= RESOLUCAO_MIN && v <= RESOLUCAO_MAX) c.forte.resolucao = Math.round(v * 100) / 100;
      else avisar('A resolução vai de 0,1 a 0,3 mm.', 'aviso');
      renderizarPainelConsertar();
    } else if (x.dataset.simplificarCampo) {
      const z = c.simplificar, campo = x.dataset.simplificarCampo;
      const v = Number(String(x.value).replace(',', '.'));
      if (campo === 'so') z.so = x.checked;
      else if (campo === 'alvo' && v > 0) z.alvo = v;
      else if (campo === 'desvio' && v >= DESVIO_SIMPLIFICAR_MIN && v <= DESVIO_SIMPLIFICAR_MAX) z.desvio = Math.round(v * 1000) / 1000;
      else if (campo === 'desvio') avisar('O "pode mudar até" vai de 0,005 a 1 mm.', 'aviso');
      renderizarPainelConsertar();
    } else if (x.dataset.coresCampo) {
      const z = c.cores, campo = x.dataset.coresCampo;
      const v = Number(String(x.value).replace(',', '.'));
      if (campo === 'aberturas') z.aberturas = x.checked;
      else if (campo === 'fino') z.fino = x.checked;
      else if (campo === 'cores' && v >= 0 && v <= CORES_POR_PECA_MAX) z.cores = Math.round(v);
      else if (campo === 'maximo' && v >= 1 && v <= MAXIMO_FILAMENTOS) z.maximo = Math.round(v);
      else if (campo === 'manchas' && v >= 0 && v <= MANCHAS_MAX) z.manchas = Math.round(v * 10) / 10;
      else if (campo === 'manchas') avisar(`As manchinhas vão de 0 a ${MANCHAS_MAX} mm².`, 'aviso');
      renderizarPainelConsertar();
    } else if (x.dataset.coresPeca !== undefined) {
      const io = Number(x.dataset.coresPeca);
      if (x.value === '') delete c.cores.porPeca[io];
      else c.cores.porPeca[io] = Math.round(Number(x.value)) || 0;
      renderizarPainelConsertar();
    } else if (x.dataset.corMarcada) {
      const z = c.cores, cor = x.dataset.corMarcada;
      z.marcadas = x.checked ? [...new Set([...z.marcadas, cor])] : z.marcadas.filter((h) => h !== cor);
      renderizarPainelConsertar();
    } else if (x.dataset.abertura !== undefined) {
      // na prévia (cores ou tampar): desmarcar uma abertura refaz a prévia sem ela.
      // A lista vale para as duas (a numeração das aberturas é a mesma).
      const n = Number(x.dataset.abertura);
      const z = c.cores;
      z.fora = x.checked ? z.fora.filter((i) => i !== n) : [...new Set([...z.fora, n])].sort((a, b) => a - b);
      const tipo = c.previa && c.previa.receita && c.previa.receita.tipo;
      if (tipo === 'cores-filamentos') previaCores();
      else if (tipo === 'tampar-aberturas') previaTampar();
    } else if (x.dataset.forteCampo === 'cores') {
      c.forte.cores = x.checked;
    } else if (x.dataset.alisarCampo) {
      const a = c.alisar, campo = x.dataset.alisarCampo;
      const v = Number(String(x.value).replace(',', '.'));
      if (campo === 'selecao') a.selecao = x.checked;
      else if (campo === 'intensidade' && v >= 1 && v <= 10) a.intensidade = Math.round(v);
      else if (campo === 'limite' && v >= LIMITE_ALISAR_MIN && v <= LIMITE_ALISAR_MAX) a.limite = Math.round(v * 100) / 100;
      else if (campo === 'quina' && v >= 10 && v <= 90) a.quina = Math.round(v);
      else if (campo === 'limite') avisar('O quanto anda vai de 0,02 a 0,5 mm.', 'aviso');
      else if (campo === 'quina') avisar('O ângulo das quinas vai de 10° a 90°.', 'aviso');
      renderizarPainelConsertar();
    } else if (x.dataset.conserto === 'marcas') {
      c.marcas = x.checked;
      c.ver = null;
      mostrarMarcasDoConserto();
      renderizarPainelConsertar();
    }
  });
}
