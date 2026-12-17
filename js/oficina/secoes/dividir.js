// Seção: dividir para caber na A1 (etapa 2.4a).
// O planejador (no worker) acha o menor número de partes; a prévia mostra os planos,
// cada parte de uma cor com o número por cima e a lista com as medidas; "✂ Dividir"
// corta com a receita "caber" (cada parte deitada, numerada e nas placas).

import { IMPRESSORA } from '../../config.js';
import { todasAsPartes } from '../../base/projeto.js';
import { avisar } from '../../base/ui/paineis.js';
import * as corte from '../nucleo/corte.js';
import { ladoUtil, triangulosPorParte, rotacaoDoJeito, corDaParte } from '../nucleo/divisao.js';
import { estado, visualizador } from '../estado.js';
import { analisarNoWorker, atualizarPreviaCorte, renderizarPainelCorte } from './corte.js';
import { renderizarPainelSelecao } from './selecao.js';
import { transformarEscolha } from './pecas.js';
import { emVoltaDaEscolha, centroDe } from './girar-tamanho.js';
import { origemPlaca } from '../../base/placas.js';
import { compor as compor3mf, translacao } from '../../base/pecas.js';


/** A peça a dividir: a escolhida no corte ou, sem escolha, a maior. */
function pecaParaDividir() {
  const m = estado.malha;
  const c = estado.corte;
  if (c.objeto != null && c.objeto < m.objetos.length) return { objeto: c.objeto, escolheu: true };
  let objeto = 0;
  m.objetos.forEach((o, i) => { if (o.numTriangulos > m.objetos[objeto].numTriangulos) objeto = i; });
  return { objeto, escolheu: m.objetos.length === 1 };
}

/**
 * "Caber na A1": planeja a divisão da peça (no worker) e mostra a prévia.
 * Se a peça já cabe, avisa (e, se precisar girar, oferece só girar).
 */
export async function dividirParaCaber() {
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  const c = estado.corte;
  const { objeto, escolheu } = pecaParaDividir();
  if (!escolheu) avisar(`Dividindo "${m.objetos[objeto].nome}" (a maior). Para outra, toque nela ou escolha em "Peça".`, 'info', 6000);
  const o = c.opcoes;
  const t0 = performance.now();
  const r = await analisarNoWorker({ tipo: 'dividir', objeto, prioridade: o.prioridade === 'emendas' ? 'emendas' : 'partes', deitadas: !!o.soDeitadas }, 'Procurando a divisão com menos partes…');
  if (!r) return null;
  const segundos = (performance.now() - t0) / 1000;
  Object.assign(c, { ativo: true, modo: 'plano', objeto, plano: null, sugestoes: null, marcadas: [], limite: null, separar: null, comando: 'caber na A1' });
  visualizador.modoLaco(false);
  if (r.cabe) {
    // a malha foi e voltou do worker: a de antes ficou vazia
    const cx = corte.caixaDeObjetos(estado.malha, [objeto]);
    const L = ladoUtil();
    const jaCabe = cx.tamanho[0] <= L + 1e-6 && cx.tamanho[1] <= L + 1e-6 && cx.tamanho[2] <= IMPRESSORA.alturaMax + 1e-6;
    c.planos = null;
    c.textoComando = '';
    c.divisao = { objeto, cabe: true, jaCabe, jeito: r.jeito, avisos: r.avisos || [] };
    atualizarPreviaCorte();
    renderizarPainelSelecao();
    if (jaCabe) avisar('Essa peça já cabe na mesa da A1: não precisa dividir.', 'ok', 6000);
    else avisar(`Essa peça cabe inteira na A1 se girar${r.jeito.diagonal ? ' (na diagonal)' : ''}: toque em "Girar para caber".`, 'info', 8000);
    return c.divisao;
  }
  const planosTela = r.planos.map((p) => ({ origem: [...p.origem], normal: [...p.normal] }));
  c.planos = planosTela;
  c.textoComando = `caber na A1: ${r.partes.length} partes`;
  c.divisao = { objeto, cabe: false, planos: r.planos, planosTela, partes: r.partes, avisos: r.avisos || [], mapa: r.mapa, segundos, tela: null };
  atualizarPreviaCorte();
  renderizarPainelSelecao();
  const deitadas = r.partes.filter((p) => p.deitada).length;
  avisar(`${r.partes.length} partes, ${deitadas === r.partes.length ? 'todas deitadas' : `${deitadas} deitada${deitadas === 1 ? '' : 's'}`}: confira na tela e toque em ✂ Dividir.`, 'ok', 7000);
  return c.divisao;
}

/** A divisão ainda vale? (os planos na tela são os dela, e a peça é a mesma) */
export function divisaoAtiva() {
  const c = estado.corte, d = c.divisao;
  if (!d) return null;
  if (d.cabe) return !c.plano && !c.planos && c.objeto === d.objeto ? d : null;
  return c.planos === d.planosTela && !c.plano && c.objeto === d.objeto ? d : null;
}

/** Faixas de triângulos da peça na malha da tela. */
export function faixasNaTela(objeto) {
  const m = estado.malha, t = estado.tela;
  if (!t) {
    return todasAsPartes(m).filter((x) => x.indiceObjeto === objeto)
      .map(({ parte }) => ({ t0: parte.primeiroTriangulo, t1: parte.primeiroTriangulo + parte.numTriangulos }));
  }
  if (!t.faixas) return [{ t0: 0, t1: t.indices.length / 3 }];
  const partes = todasAsPartes(m);
  return t.faixas.map((f, k) => ({ f, p: partes[f.parte ?? k] }))
    .filter((x) => x.p && x.p.indiceObjeto === objeto)
    .map(({ f }) => ({ t0: f.primeiroTriangulo, t1: f.primeiroTriangulo + f.numTriangulos }));
}

/** Prévia: os planos (cada um só no pedaço que corta), as partes coloridas e os números. */
export function mostrarPreviaDivisao(d) {
  const m = estado.malha;
  const cx = corte.caixaDeObjetos(m, [d.objeto]);
  const planos = d.planos.map((p) => {
    const t = [0, 1, 2].map((e) => p.caixa.max[e] - p.caixa.min[e]);
    return { origem: p.origem, normal: p.normal, centro: [0, 1, 2].map((e) => (p.caixa.min[e] + p.caixa.max[e]) / 2), lado: Math.hypot(...t) * 0.8 };
  });
  visualizador.mostrarCorte({ planos, centro: cx.centro, tamanho: Math.hypot(...cx.tamanho), alca: false });
  // as cores ficam guardadas até a malha da tela mudar
  if (!d.tela || d.tela.versao !== estado.versaoTela) {
    const t = estado.tela;
    const tela = t ? { posicoes: t.posicoes || m.posicoes, indices: t.indices } : m;
    d.tela = { versao: estado.versaoTela, tris: triangulosPorParte(d.mapa, tela.posicoes, tela.indices, faixasNaTela(d.objeto)) };
  }
  const tamanho = Math.max(12, Math.min(40, Math.hypot(...cx.tamanho) * 0.05));
  visualizador.mostrarDivisao({
    triangulos: [...d.tela.tris].map(([n, pos]) => ({ pos, cor: corDaParte(n) })),
    rotulos: d.partes.map((p) => ({ pos: p.centro, texto: p.numero, fundo: corDaParte(p.numero), borda: '#ffffff', cor: '#ffffff', tamanho })),
  });
}

export function limparPreviaDivisao() {
  visualizador.limparDivisao();
}

/** Parâmetros do corte da divisão (receita "caber"). */
export function paramsDaDivisao(d, base) {
  const m = estado.malha;
  return {
    ...base,
    planos: d.planos.map((p) => ({ origem: [...p.origem], normal: [...p.normal], ponto: [...p.ponto] })),
    objetos: [d.objeto],
    posicao: 'deitada',
    caber: { deitadas: !!estado.corte.opcoes.soDeitadas, numeros: estado.corte.opcoes.gravarNumeros !== false, jeitos: d.partes.filter((p) => p.ponto && p.baixo).map((p) => ({ ponto: [...p.ponto], baixo: [...p.baixo] })) },
    nome: `${m.objetos[d.objeto].nome} em ${d.partes.length} partes para caber na A1`,
  };
}

/** A peça já cabe se girar: gira (e centraliza na placa dela) do jeito achado. */
export function girarParaCaber() {
  const d = divisaoAtiva();
  const m = estado.malha;
  if (!d || !d.cabe || !m) return false;
  const R = rotacaoDoJeito(d.jeito);
  // convenção do 3MF (linha × M): M = Rᵀ
  const L = [R[0][0], R[1][0], R[2][0], R[0][1], R[1][1], R[2][1], R[0][2], R[1][2], R[2][2]];
  const lista = [d.objeto];
  const { Tvirt, virt } = emVoltaDaEscolha(lista, (c) => {
    const T = [...L, 0, 0, 0];
    const q = [0, 1, 2].map((e) => c[0] * L[e] + c[1] * L[3 + e] + c[2] * L[6 + e]);
    T[9] = c[0] - q[0]; T[10] = c[1] - q[1]; T[11] = c[2] - q[2];
    return T;
  }, centroDe);
  // o centro não muda com o giro: leva para o centro da placa da peça
  const ip = Math.max(0, m.placas.findIndex((pl) => pl.objetos.includes(d.objeto)));
  const o = origemPlaca(ip, m.placas.length);
  const cx = (virt.min[0] + virt.max[0]) / 2, cy = (virt.min[1] + virt.max[1]) / 2;
  const T = compor3mf(Tvirt, translacao([o[0] + IMPRESSORA.mesaX / 2 - cx, o[1] + IMPRESSORA.mesaY / 2 - cy, 0]));
  const feito = transformarEscolha('girar', { T, objetos: lista, extra: { caber: true } });
  if (feito) avisar(`Girei "${m.objetos[d.objeto].nome}" para caber na A1${d.jeito.diagonal ? ' (na diagonal)' : ''}. Ctrl+Z desfaz.`, 'ok', 7000);
  return feito;
}

/** Mudou a prioridade ou o "só deitadas": planeja de novo (se a divisão estiver na tela). */
export function replanejarSeAtiva() {
  if (divisaoAtiva()) dividirParaCaber();
  else renderizarPainelCorte();
}
