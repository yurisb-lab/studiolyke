// Seção: organizar (juntar, separar, esconder, adicionar modelo, placas e medir).

import { extensao, FORMATOS } from '../../base/memoria.js';
import { caixaDosObjetos } from '../../base/pecas.js';
import { todasAsPartes } from '../../base/projeto.js';
import * as projetos from '../../base/projetos.js';
import * as sel from '../nucleo/selecao.js';
import { avisar } from '../../base/ui/paineis.js';
import { $, estado, visualizador } from '../estado.js';
import { aplicarPlacas, recolorir } from './exportar.js';
import { renderizarPainelSelecao, desenhaNaPeca } from './selecao.js';
import { ligarTinta } from './tinta.js';
import { executarPesada } from './recortar.js';
import { ligarModoPecas, escolhaValida, escolherPecas, nomeDaEscolha } from './pecas.js';
import { mostrarPecasNaTela } from './girar-tamanho.js';
import { sairDoCorte } from './corte.js';
import { salvarAgora, perguntarNome } from './projetos.js';
import { texturaDoPerfil } from './abrir.js';
import { atualizarPaineis } from './paineis.js';
import { sincronizar } from './abas.js';
import { fecharColocar } from './colocar.js';
import { fecharRiscar } from './riscar.js';

// --- organizar: juntar, separar, esconder, adicionar, placas e medir (etapa 1.10c) --

export async function juntarEscolha() {
  const lista = escolhaValida();
  if (lista.length < 2) {
    avisar('Escolha duas ou mais peças para juntar (Shift ou ＋ soma).', 'info', 3500);
    return null;
  }
  const r = await executarPesada('organizar', { acao: 'juntar', objetos: [...lista], nome: nomeDaEscolha(lista) }, 'Juntando…');
  if (r && r.erro) avisar(`Não deu para juntar: ${r.erro}`, 'erro', 8000);
  else if (r) {
    escolherPecas([r.info.objeto]);
    avisar('Juntas num objeto só: cada uma virou uma parte, com o filamento dela.', 'ok', 3500);
  }
  return r;
}

export async function separarEscolha() {
  const lista = escolhaValida();
  if (!lista.length) return null;
  const antes = estado.malha.objetos.length;
  const r = await executarPesada('organizar', { acao: 'separar', objetos: [...lista], nome: nomeDaEscolha(lista) }, 'Separando…');
  if (r && r.erro) avisar(r.erro, 'aviso', 6000);
  else if (r) avisar(`Separado: ${estado.malha.objetos.length - antes + lista.length} peças.`, 'ok', 3000);
  return r;
}

/** Triângulos (da malha completa) das peças escondidas, ou null. */
export let cacheOcultos = null;
export function ocultosNaMalha() {
  const m = estado.malha;
  if (!m || !estado.ocultos.size) return null;
  const chave = `${[...estado.ocultos].join(',')}|${m.indices.length}`;
  if (cacheOcultos && cacheOcultos.chave === chave && cacheOcultos.malha === m) return cacheOcultos.mascara;
  const mascara = new Uint8Array(m.indices.length / 3);
  for (const io of estado.ocultos) {
    const o = m.objetos[io];
    if (o) mascara.fill(1, o.primeiroTriangulo, o.primeiroTriangulo + o.numTriangulos);
  }
  cacheOcultos = { chave, malha: m, mascara };
  return mascara;
}

/** O mesmo para a malha da tela (pelas faixas). */
export function ocultosNaTela(faixas, n) {
  if (!estado.ocultos.size) return null;
  const partes = todasAsPartes(estado.malha);
  const mascara = new Uint8Array(n);
  faixas.forEach((f, k) => {
    const pt = partes[f.parte ?? k];
    if (pt && estado.ocultos.has(pt.indiceObjeto)) mascara.fill(1, f.primeiroTriangulo, f.primeiroTriangulo + f.numTriangulos);
  });
  return mascara;
}

export function aplicarOcultos() {
  estado.pecas.escolhidas = estado.pecas.escolhidas.filter((io) => !estado.ocultos.has(io));
  recolorir();
  mostrarPecasNaTela();
  atualizarPaineis();
}

export function alternarOculto(io) {
  if (!estado.malha || !estado.malha.objetos[io]) return;
  if (estado.ocultos.has(io)) estado.ocultos.delete(io);
  else {
    if (estado.ocultos.size + 1 >= estado.malha.objetos.length) {
      avisar('Fica pelo menos uma peça à mostra.', 'info', 3000);
      return;
    }
    estado.ocultos.add(io);
  }
  aplicarOcultos();
}

export function esconderEscolha() {
  const lista = escolhaValida();
  if (!lista.length) return;
  if (estado.ocultos.size + lista.length >= estado.malha.objetos.length) {
    avisar('Fica pelo menos uma peça à mostra.', 'info', 3000);
    return;
  }
  for (const io of lista) estado.ocultos.add(io);
  aplicarOcultos();
  avisar(`${lista.length === 1 ? 'Peça escondida' : `${lista.length} peças escondidas`} (só na tela: continua no 3MF). "Mostrar todas" traz de volta.`, 'info', 4000);
}

export function mostrarTodas() {
  if (!estado.ocultos.size) return;
  estado.ocultos.clear();
  aplicarOcultos();
}

/** Botão da fita: esconde as escolhidas; sem escolha, mostra todas. */
export function esconderOuMostrar() {
  if (escolhaValida().length) esconderEscolha();
  else if (estado.ocultos.size) mostrarTodas();
  else avisar('Escolha a peça para esconder.', 'info', 2500);
}

/** Trava as escolhidas (não andam, não mudam, não são excluídas); se já estão todas travadas, destrava. */
export function travarEscolha() {
  const lista = escolhaValida();
  if (!lista.length) return;
  const soltar = lista.every((io) => estado.travadas.has(io));
  for (const io of lista) if (soltar) estado.travadas.delete(io); else estado.travadas.add(io);
  atualizarPaineis();
  const um = lista.length === 1;
  avisar(soltar ? `${um ? 'Peça destravada' : `${lista.length} peças destravadas`}.` : `${um ? 'Peça travada: ela não anda' : `${lista.length} peças travadas: elas não andam`} nem ${um ? 'muda' : 'mudam'} até destravar.`, 'info', 3500);
}

/** Alguma destas peças está travada? Avisa e devolve true. */
export function temTravada(lista) {
  const io = lista.find((x) => estado.travadas.has(x));
  if (io === undefined) return false;
  avisar(`"${estado.malha.objetos[io].nome}" está travada. Destrave primeiro: Criar › Travar, ou Ctrl+L.`, 'aviso', 3500);
  return true;
}

/** Placa que a câmera está olhando (para "Arrumar a placa" do menu). */
export function placaDaVista() {
  const m = estado.malha;
  if (!m) return 0;
  const lista = escolhaValida();
  if (lista.length) {
    const ip = m.placas.findIndex((pl) => pl.objetos.includes(lista[0]));
    if (ip >= 0) return ip;
  }
  const alvo = visualizador.controles.target;
  let melhor = 0, d = Infinity;
  m.placas.forEach((_, i) => {
    const c = visualizador.centroDaPlaca(i);
    const x = Math.hypot(c.x - alvo.x, c.y - alvo.y);
    if (x < d) { d = x; melhor = i; }
  });
  return melhor;
}

export function arrumarPlacas(ip = null) {
  if (!estado.malha) return false;
  const n = estado.malha.placas.length;
  const ok = aplicarPlacas({ acao: 'arrumar', placa: ip });
  if (ok && estado.malha.placas.length > n) avisar(`Não coube tudo: ${estado.malha.placas.length - n === 1 ? 'uma placa nova foi criada' : `${estado.malha.placas.length - n} placas novas foram criadas`}.`, 'info', 5000);
  return ok;
}

export async function nomearPlaca(ip) {
  const pl = estado.malha && estado.malha.placas[ip];
  if (!pl) return;
  const nome = await perguntarNome(pl.nome || '', { titulo: `Nome da placa ${ip + 1}`, rotulo: 'Nome (vai para o Bambu Studio)', botao: 'Usar', vazio: true });
  if (nome == null || nome === (pl.nome || '')) return;
  aplicarPlacas({ acao: 'nome', placa: ip, nome });
}

export function escolherAdicionar() {
  if (!estado.malha || estado.ocupado) return;
  $('entrada-adicionar').click();
}

/** Adicionar outro modelo ao projeto (o arquivo fica guardado no navegador e no .lyke). */
export function adicionarModelo(arquivo) {
  // o arquivo é guardado antes de o passo existir: até o rascunho dizer que é usado, nenhuma aba limpa
  return projetos.usandoArquivos(() => guardarEAdicionar(arquivo));
}

async function guardarEAdicionar(arquivo) {
  if (!estado.malha || estado.ocupado || !arquivo) return null;
  const ext = extensao(arquivo.name);
  if (!FORMATOS.includes(ext)) {
    avisar(`"${arquivo.name}" não é um modelo que dá para adicionar (STL, OBJ, 3MF, GLB, glTF, PLY ou .zip com eles).`, 'erro', 6000);
    return null;
  }
  let chave;
  try {
    chave = await projetos.guardarArquivo(arquivo);
  } catch (erro) {
    avisar(`Não deu para guardar "${arquivo.name}" no navegador: ${erro.message}`, 'erro', 8000);
    return null;
  }
  const antes = estado.malha.objetos.length;
  const r = await executarPesada('adicionar', { chave, nome: arquivo.name, textura: texturaDoPerfil() }, `Adicionando "${arquivo.name}"…`, { [chave]: arquivo });
  if (!r) return null;
  if (r.erro) {
    avisar(`Não deu para adicionar "${arquivo.name}": ${r.erro}`, 'erro', 8000);
    return r;
  }
  const novos = Array.from({ length: estado.malha.objetos.length - antes }, (_, i) => antes + i);
  if (!estado.pecas.ativo) ligarModoPecas(true);
  escolherPecas(novos);
  const c = caixaDosObjetos(estado.malha, novos);
  visualizador.enquadrarCaixa(c.min, c.max, { animar: true });
  for (const a of r.info.avisos || []) avisar(a, 'info', 5000);
  avisar(`"${arquivo.name}" adicionado (${novos.length} peça${novos.length === 1 ? '' : 's'}), já escolhido para você mover.`, 'ok', 4000);
  await salvarAgora();
  return r;
}

// régua de medir: dois toques na peça dão a distância (e quanto em X, Y e Z)
export function ligarMedida(sim = true) {
  sincronizar();
  const md = estado.medida;
  if (sim && !estado.malha) return;
  if (sim && estado.corte.ativo) sairDoCorte();
  if (sim && estado.colocar.ativo) fecharColocar();
  if (sim && estado.riscar.ativo) fecharRiscar();
  if (sim && estado.pecas.ativo) ligarModoPecas(false);
  if (sim && estado.tinta.ativo) ligarTinta(false);
  md.ativo = !!sim;
  md.pontos = [];
  visualizador.limparMedida();
  visualizador.modoLaco(!md.ativo && !estado.corte.ativo && !estado.pecas.ativo && desenhaNaPeca());
  renderizarBarraMedida();
  renderizarPainelSelecao();
  document.querySelectorAll('[data-acao="medir"]').forEach((b) => { b.classList.toggle('ativa', md.ativo); b.setAttribute('aria-pressed', String(md.ativo)); });
}

export function medirNoPonto({ x, y }) {
  const m = estado.malha, md = estado.medida;
  if (!m || !md.ativo) return null;
  const { origem, direcao } = visualizador.raio(x, y);
  const a = sel.raioNaMalha(m, origem, direcao, ocultosNaMalha());
  if (!a) return null;
  if (md.pontos.length >= 2) md.pontos = [];
  md.pontos.push(a.ponto);
  visualizador.mostrarMedida(md.pontos);
  renderizarBarraMedida();
  return medidaAtual();
}

export function medidaAtual() {
  const p = estado.medida.pontos;
  if (p.length < 2) return null;
  const d = [0, 1, 2].map((e) => Math.abs(p[1][e] - p[0][e]));
  return { distancia: Math.hypot(...d), dx: d[0], dy: d[1], dz: d[2] };
}

export function renderizarBarraMedida() {
  const el = $('barra-medida');
  const md = estado.medida;
  if (!md.ativo || !estado.malha) { el.hidden = true; return; }
  el.hidden = false;
  const r = medidaAtual();
  const f = (v) => v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
  const texto = r
    ? `<strong>${f(r.distancia)} mm</strong> <span class="nota">X ${f(r.dx)} · Y ${f(r.dy)} · Z ${f(r.dz)}</span>`
    : (md.pontos.length ? 'Toque no 2º ponto' : 'Medir: toque no 1º ponto');
  el.innerHTML = `<span class="conta-sel" id="medida-texto"${r ? ` data-mm="${r.distancia.toFixed(3)}"` : ''}>${texto}</span>
    <button type="button" class="chip-sel" data-medida-sair aria-label="Parar de medir" title="Parar de medir (Esc)">✕</button>`;
}
