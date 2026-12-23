// Seção: destacar detalhe (bloco 2.12). A análise (no worker) acha os detalhes pintados que
// dão peça; o painel mostra a lista, com a borda dos marcados desenhada no modelo; "Destacar"
// faz as peças e os rebaixos, num passo só do histórico.

import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import { corDoFilamento, rotuloFilamento } from '../../base/projeto.js';
import * as corte from '../nucleo/corte.js';
import { htmlDetalhes } from '../ui/painel-detalhes.js';
import { sugeridos, marcar } from '../nucleo/detalhes-marcas.js';
import { DETALHE } from '../padroes.js';
import { $, estado, visualizador, paineis } from '../estado.js';
import { analisarNoWorker, renderizarPainelCorte, sairDoCorte } from './corte.js';
import { executarPesada, segundos } from './recortar.js';
import { perfilDosObjetos } from './folga.js';
import { fecharAutomatico } from './automatico.js';
import { fecharFaixas, ultimoPassoDoModelo } from './faixas.js';
import { fecharEncontros } from './encontros.js';
import { fecharBoneco } from './boneco.js';
import { fecharMarchetaria } from './marchetaria.js';
import { mostrarFerramenta } from './abas.js';

const GRANDE = 1_000_000; // triângulos: no modo leve, pede para simplificar antes

/** A lista na tela ainda vale? (o modelo não mudou desde ela) */
export function detalhesValidos() {
  const s = estado.detalhes;
  if (!s.ativo) return false;
  if (s.aplicando) return true;
  const m = estado.malha;
  if (!m || m.indices.length / 3 !== s.nTri || ultimoPassoDoModelo() !== s.ultimo) {
    fecharDetalhes({ redesenhar: false });
    return false;
  }
  return true;
}

const marcados = () => estado.detalhes.analise.detalhes.filter((d) => estado.detalhes.marcados.has(d.id));
/** O perfil de folga das peças que recebem os detalhes. */
const perfil = () => perfilDosObjetos([...new Set((marcados().length ? marcados() : estado.detalhes.analise.detalhes).map((d) => d.objeto))]).perfil;

export function renderizarDetalhes(el) {
  const m = estado.malha, s = estado.detalhes, aberto = !!el.querySelector('#detalhes-fora[open]');
  el.innerHTML = htmlDetalhes({
    detalhes: s, corDe: (k) => corDoFilamento(m, k), nomeDe: (k) => `Filamento ${rotuloFilamento(m, k)}`,
    perfil: s.analise.detalhes.length ? perfil() : null,
    grande: !!estado.perfil.modoLeve && m.indices.length / 3 > GRANDE,
  });
  if (aberto && $('detalhes-fora')) $('detalhes-fora').open = true;
}

/** "Destacar detalhe": acha os detalhes (no worker) e mostra a lista. Devolve a análise ou null. */
export async function abrirDetalhes() {
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  if (!m.pinturaCor) {
    avisar(m.corSuave
      ? 'As cores deste modelo ainda são de textura. Use Consertar › Cores do AMS antes: depois dá para destacar os detalhes.'
      : 'Esta peça não tem pintura. Pinte o detalhe (Cor › Pincel ou Balde) e volte aqui.', 'aviso', 8000);
    return null;
  }
  if (estado.corte.ativo) sairDoCorte();
  if (estado.auto.ativo) fecharAutomatico({ redesenhar: false });
  if (estado.faixas.ativo) fecharFaixas({ redesenhar: false });
  if (estado.encontros.ativo) fecharEncontros({ redesenhar: false });
  if (estado.boneco.ativo) fecharBoneco({ redesenhar: false });
  if (estado.marchetaria.ativo) fecharMarchetaria({ redesenhar: false });
  const t0 = performance.now();
  const r = await analisarNoWorker({ tipo: 'detalhes' }, 'Procurando os detalhes pintados…', 'Não consegui achar os detalhes');
  if (!r) return null;
  Object.assign(estado.detalhes, { ativo: true, analise: r, marcados: sugeridos(r), ver: null, nTri: estado.malha.indices.length / 3, ultimo: ultimoPassoDoModelo() });
  mostrarFerramenta('detalhe');
  mostrarBordas();
  renderizarPainelCorte();
  const n = r.detalhes.filter((d) => !d.motivo).length;
  avisar(n ? `Analisado em ${segundos((performance.now() - t0) / 1000)} s: ${n === 1 ? '1 detalhe dá' : `${n} detalhes dão`} para destacar.` : 'Nenhum detalhe desta peça dá para destacar.', n ? 'ok' : 'info', 6000);
  return r;
}

export function fecharDetalhes({ redesenhar = true } = {}) {
  const s = estado.detalhes;
  if (!s.ativo) return;
  Object.assign(s, { ativo: false, analise: null, marcados: new Set(), ver: null, ultimo: null });
  if (!estado.corte.ativo) visualizador.limparCorte();
  if (redesenhar) renderizarPainelCorte();
}

/** A borda dos detalhes marcados (ou só a do que está sendo visto), desenhada na peça. */
export function mostrarBordas() {
  const s = estado.detalhes, m = estado.malha;
  if (!s.ativo || !m) return;
  const quais = s.ver != null ? [s.analise.detalhes[s.ver]] : marcados(), cx = corte.caixaDeObjetos(m, null);
  const linhas = new Float32Array(quais.reduce((n, d) => n + d.linhas.length, 0));
  let k = 0;
  for (const d of quais) { linhas.set(d.linhas, k); k += d.linhas.length; }
  if (!linhas.length || !cx) visualizador.limparCorte();
  else visualizador.mostrarCorte({ planos: [], segmentos: linhas, centro: cx.centro, tamanho: Math.hypot(...cx.tamanho), alca: false });
}

/** Chega perto de um detalhe (de novo no mesmo: volta a ver tudo). */
export function verDetalhe(id) {
  const s = estado.detalhes;
  if (!s.ativo || !s.analise.detalhes[id]) return;
  s.ver = s.ver === id ? null : id;
  mostrarBordas();
  renderizarPainelCorte();
  if (s.ver == null) { visualizador.enquadrar('iso', { animar: true }); return; }
  // no celular a folha cobre a peça: fecha para mostrar (a lista continua lá)
  if (modoGaveta()) { paineis.fechar(); avisar('A borda do detalhe está desenhada na peça. Para voltar à lista, toque em Opções.', 'info', 5000); }
  const c = s.analise.detalhes[id].caixa, folga = Math.max(...s.analise.detalhes[id].tamanho);
  visualizador.enquadrarCaixa(c.slice(0, 3).map((x) => x - folga), c.slice(3).map((x) => x + folga), { lado: s.analise.detalhes[id].lado, animar: true });
}

export function marcarDetalhe(id, sim) {
  const s = estado.detalhes;
  if (!s.ativo) return;
  marcar(s.analise, s.marcados, id, sim);
  if (s.ver != null && s.ver !== id) s.ver = null;
  mostrarBordas();
  renderizarPainelCorte();
}

/** "Destacar": as peças e os rebaixos, um passo do histórico. */
export async function destacar() {
  const s = estado.detalhes;
  if (!detalhesValidos() || estado.ocupado || s.aplicando) return null;
  const lista = marcados();
  if (!lista.length) { avisar('Marque pelo menos um detalhe.', 'aviso', 5000); return null; }
  const pf = perfil(), objetos = [...new Set(lista.map((d) => d.objeto))];
  if (modoGaveta()) paineis.fechar();
  visualizador.limparCorte();
  s.aplicando = true;
  let r;
  try {
    r = await executarPesada('destacar-detalhe', {
      detalhes: lista.map((d) => ({ cor: d.cor, ponto: d.ponto, caixa: d.caixa })),
      profundidade: s.profundidade || DETALHE.profundidade, folga: pf.folga, perfil: pf.id,
      nome: objetos.length === 1 ? estado.malha.objetos[objetos[0]].nome : '',
    }, lista.length === 1 ? 'Destacando o detalhe…' : `Destacando ${lista.length} detalhes…`);
  } finally {
    s.aplicando = false;
  }
  if (!r) return null;
  if (r.erro) {
    avisar(r.erro, 'erro', 0);
    mostrarBordas();
    renderizarPainelCorte();
    return r;
  }
  fecharDetalhes({ redesenhar: false });
  const n = r.info.pecas.length;
  avisar(`Pronto em ${segundos(r.segundos)} s: ${n === 1 ? '1 peça solta, deitada na placa' : `${n} peças soltas, deitadas na placa`}, com o rebaixo na peça de baixo. Ctrl+Z desfaz.`, 'ok', 9000);
  for (const a of r.info.avisos) avisar(a, 'aviso', 10000);
  renderizarPainelCorte();
  return r;
}

// --- ligar ------------------------------------------------------------------------

export function ligarDetalhes() {
  const el = $('conteudo-corte');
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-detalhes-abrir], [data-detalhes-sair], [data-detalhes-destacar], [data-detalhe-ver]');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.detalhesAbrir !== undefined) abrirDetalhes();
    else if (d.detalhesSair !== undefined) fecharDetalhes();
    else if (d.detalhesDestacar !== undefined) destacar();
    else if (d.detalheVer !== undefined) verDetalhe(Number(d.detalheVer));
  });
  el.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.detalheMarcar !== undefined) marcarDetalhe(Number(t.dataset.detalheMarcar), t.checked);
    else if (t.id === 'detalhe-fundo') estado.detalhes.profundidade = Number(t.value);
  });
}
