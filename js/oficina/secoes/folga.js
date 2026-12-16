// Seção: perfis de folga no corte (etapa 2.2a). Qual folga o corte usa (pelo filamento
// das peças ou um perfil escolhido), mudar os perfis e ligar cada filamento do AMS a um
// perfil, e refazer os cortes do projeto quando a folga de um perfil muda.

import * as P from '../../base/perfis-folga.js';
import { todasAsPartes, filamentoDaParte, numFilamentos, corDoFilamento, rotuloFilamento } from '../../base/projeto.js';
import { avisar } from '../../base/ui/paineis.js';
import { folgaDaReceita, receitaComFolga, corteTemConector } from '../nucleo/encaixes.js';
import { $, estado } from '../estado.js';
import { editarPassos } from './historico.js';

/** Lê os perfis guardados (na abertura do app). */
export async function carregarPerfisDeFolga() {
  estado.folgas = await P.lerPerfis();
}

/** Filamento de cada objeto (o da primeira parte normal). */
function filamentoDoObjeto(m, io) {
  const o = m.objetos[io];
  if (!o) return 1;
  const parte = o.partes.find((p) => !p.subtipo || p.subtipo === 'normal_part') || o.partes[0];
  return parte ? filamentoDaParte(parte, o) : (o.extrusora || 1);
}

/** Objetos que o corte vai cortar agora. */
function objetosDoCorte() {
  const m = estado.malha, c = estado.corte;
  if (!m) return [];
  if (c.objeto != null) return [c.objeto];
  if (c.secao && c.secao.cruzados && c.secao.cruzados.length && !(c.planos && c.planos.length)) return c.secao.cruzados;
  return m.objetos.map((_, i) => i);
}

/** O perfil pelo filamento das peças do corte: { perfil, misturado }. */
function perfilPeloFilamento() {
  const m = estado.malha, d = estado.folgas;
  if (!m) return { perfil: P.perfilPadrao(d), misturado: false };
  const ns = [...new Set(objetosDoCorte().map((io) => filamentoDoObjeto(m, io)))];
  return P.perfilDosFilamentos(d, ns.map((n) => ({ n, info: m.filamentos && m.filamentos[n - 1] })));
}

/** O perfil que o corte vai usar agora (o escolhido, ou o do filamento). */
export function perfilDoCorte() {
  const d = estado.folgas;
  const escolha = estado.corte.opcoes.perfilFolga;
  const escolhido = escolha && escolha !== 'filamento' ? P.perfilPorId(d, escolha) : null;
  if (escolhido) return { perfil: escolhido, misturado: false, escolhido: true };
  return { ...perfilPeloFilamento(), escolhido: false };
}

/** Cortes do histórico (até a posição) cuja folga não é a do perfil com que foram feitos. */
export function cortesDesatualizados() {
  const h = estado.historico, d = estado.folgas;
  if (!h || !estado.malha) return [];
  const r = [];
  for (let i = 0; i < h.posicao; i++) {
    const p = h.passos[i];
    if (p.tipo !== 'cortar' || !corteTemConector(p.params)) continue;
    const perfil = P.perfilPorId(d, p.params.perfil) || P.perfilPadrao(d);
    if (Math.abs(folgaDaReceita(p.params) - perfil.folga) > 1e-9) r.push({ i, perfil });
  }
  return r;
}

/** Os dados da linha "Folga" e do painel dos perfis, para desenhar. */
export function dadosDaFolga() {
  const d = estado.folgas, m = estado.malha;
  const filamentos = [];
  if (m) {
    for (let n = 1; n <= Math.min(numFilamentos(m), 16); n++) {
      filamentos.push({ n, cor: corDoFilamento(m, n), rotulo: rotuloFilamento(m, n), ligado: d.porFilamento[n] || null });
    }
  } else {
    for (let n = 1; n <= 4; n++) filamentos.push({ n, cor: '#888888', rotulo: String(n), ligado: d.porFilamento[n] || null });
  }
  const escolha = estado.corte.opcoes.perfilFolga && P.perfilPorId(d, estado.corte.opcoes.perfilFolga) ? estado.corte.opcoes.perfilFolga : 'filamento';
  return {
    dados: d, atual: perfilPeloFilamento(), escolha, aberto: !!estado.corte.verPerfis,
    filamentos, desatualizados: estado.corte.verPerfis ? cortesDesatualizados().length : 0,
  };
}

// --- mudar ---------------------------------------------------------------------

let redesenhar = () => {};

/** Muda os perfis na hora (uma mudança atrás da outra, sem se atropelar) e grava depois. */
function mudar(fazer) {
  try {
    estado.folgas = P.normalizarPerfis(fazer(estado.folgas));
  } catch (erro) {
    avisar(erro.message, 'aviso', 5000);
    redesenhar();
    return Promise.resolve();
  }
  redesenhar();
  return P.gravarPerfis(estado.folgas).catch(() => avisar('Não consegui guardar os perfis de folga neste aparelho.', 'erro', 6000));
}

/** Refaz os cortes do projeto com a folga atual dos perfis. */
export async function atualizarCortes() {
  const lista = cortesDesatualizados();
  if (!lista.length || estado.ocupado) return false;
  const h = estado.historico;
  const ok = await editarPassos(lista.map(({ i, perfil }) => ({ i, params: receitaComFolga(h.passos[i].params, perfil.folga, perfil.id) })));
  if (ok) avisar(`${lista.length === 1 ? 'Corte refeito' : `${lista.length} cortes refeitos`} com a folga dos perfis.`, 'ok', 6000);
  redesenhar();
  return ok;
}

/** Liga os cliques e campos dos perfis no painel do corte. */
export function ligarFolga(opcoes) {
  redesenhar = opcoes.redesenhar;
  const mudarOpcao = opcoes.mudarOpcao;
  const el = $('conteudo-corte');
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-folga-perfis], [data-perfil-padrao], [data-perfil-apagar], [data-perfil-novo], [data-folga-atualizar]');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.folgaPerfis !== undefined) {
      estado.corte.verPerfis = !estado.corte.verPerfis;
      redesenhar();
    } else if (d.perfilPadrao) mudar((x) => P.definirPadrao(x, d.perfilPadrao));
    else if (d.perfilApagar) {
      const p = P.perfilPorId(estado.folgas, d.perfilApagar);
      if (estado.corte.opcoes.perfilFolga === d.perfilApagar) mudarOpcao({ perfilFolga: 'filamento' });
      mudar((x) => P.apagarPerfil(x, d.perfilApagar)).then(() => p && avisar(`Perfil "${p.nome}" apagado.`, 'info', 3000));
    } else if (d.perfilNovo !== undefined) {
      mudar((x) => P.criarPerfil(x)).then(() => {
        const campos = el.querySelectorAll('[data-perfil-nome]');
        const ultimo = campos[campos.length - 1];
        if (ultimo) { ultimo.focus(); ultimo.select(); }
      });
    } else if (d.folgaAtualizar !== undefined) atualizarCortes();
  });
  el.addEventListener('change', (e) => {
    const t = e.target, d = t.dataset;
    if (t.id === 'corte-perfil-folga') mudarOpcao({ perfilFolga: t.value });
    else if (d.perfilNome) mudar((x) => P.renomearPerfil(x, d.perfilNome, t.value));
    else if (d.perfilFolga) mudar((x) => P.mudarFolga(x, d.perfilFolga, t.value));
    else if (d.filamentoPerfil) mudar((x) => P.ligarFilamento(x, Number(d.filamentoPerfil), t.value || null));
  });
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.dataset && e.target.dataset.perfilNome) e.target.blur();
  });
}
