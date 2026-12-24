// Seção: torcer, afinar e dobrar a peça inteira (C9c) e treliça na peça escolhida (C9d), na aba
// Criar. Enquanto a deformação é o último passo da peça, mudar o número refaz o mesmo passo: a
// segunda tentativa não soma com a primeira.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { acertarDeformacao } from '../../base/deformar.js';
import { gradeDaTrelica } from '../../base/formas3d/livres.js';
import { caixaDosObjetos, translacao } from '../../base/pecas.js';
import { avisar } from '../../base/ui/paineis.js';
import { calcularAqui } from './criar-nomes.js';
import { deuCerto } from './criar.js';
import { estado } from '../estado.js';
import { mostrarFerramenta } from './abas.js';
import { editarPasso } from './historico.js';
import { temTravada } from './organizar.js';
import { escolhaValida, escolherPecas, ligarModoPecas } from './pecas.js';
import { renderizarPainelPecas } from './girar-tamanho.js';
import { executarPesada } from './recortar.js';

const c = estado.criar, d = c.deformar, t = c.trelica;

/** O passo que "Aplicar" refaz: o do lápis, ou o último, se foi uma deformação desta peça. */
function passoDaVez(io) {
  const h = estado.historico;
  if (d.passo != null && h.passos[d.passo] && h.passos[d.passo].tipo === 'forma-deformar') return d.passo;
  const i = h.posicao - 1, p = h.passos[i];
  return p && p.tipo === 'forma-deformar' && p.params.objeto === io ? i : null;
}

const uma = () => { const l = estado.malha ? escolhaValida() : []; return l.length === 1 ? l[0] : null; };

export function dadosDeDeformar() {
  const io = uma(), i = passoDaVez(io);
  return { ...acertarDeformacao(d), quem: io != null ? estado.malha.objetos[io].nome : '', editando: d.passo != null, refaz: i != null };
}

/** Entrou na ferramenta: os números do último passo voltam para os campos. */
export function entrarNoDeformar() {
  const i = passoDaVez(uma());
  if (i != null) Object.assign(d, acertarDeformacao(estado.historico.passos[i].params));
}
export const sairDoDeformar = () => { d.passo = null; };

/** O lápis do histórico. */
export function editarDeformacao(i) {
  const passo = estado.historico.passos[i];
  if (!passo || passo.tipo !== 'forma-deformar' || !estado.malha || estado.ocupado) return false;
  if (!estado.pecas.ativo) ligarModoPecas(true);
  mostrarFerramenta('deformar');
  Object.assign(d, acertarDeformacao(passo.params), { passo: i });
  renderizarPainelPecas();
  return true;
}

export async function deformar(mudou = {}) {
  Object.assign(d, mudou);
  const io = uma(), p = acertarDeformacao(d), i = passoDaVez(io);
  if (estado.ocupado || (io == null && i == null)) return null;
  if (!p.torcer && p.afinar === 100 && !p.dobrar) { avisar('Diga quanto torcer, afinar ou dobrar.', 'aviso', 3500); return null; }
  if (i != null) {
    const antes = estado.historico.passos[i].params, ultimo = i === estado.historico.posicao - 1;
    const ok = await editarPasso(i, { ...antes, ...p }, { avisarOk: !ultimo });
    d.passo = null;
    // refazer o modelo solta a escolha: a ferramenta volta com a peça na mão, para tentar outro número
    const qual = ultimo ? antes.objeto : io ?? antes.objeto;
    if (ok && qual < estado.malha.objetos.length) { if (!estado.pecas.ativo) ligarModoPecas(true); escolherPecas([qual]); mostrarFerramenta('deformar'); }
    renderizarPainelPecas();
    return ok;
  }
  if (temTravada([io])) return null;
  const r = await executarPesada('forma-deformar', { objeto: io, nome: estado.malha.objetos[io].nome, ...p }, 'Deformando a peça…');
  if (deuCerto(r)) escolherPecas([io]);
  return r;
}

// --- treliça na peça (C9d) ---------------------------------------------------------------------

const caixaDaTrelica = (io) => { const x = caixaDosObjetos(estado.malha, [io]), v = x.max.map((a, e) => a - x.min[e]); return { x, largura: v[0], fundo: v[1], altura: v[2] }; };

export function dadosDaTrelica() {
  const io = uma(), m = { celula: t.celula, parede: t.parede, aro: t.aro };
  if (io == null) return { ...m, quem: '', aviso: '' };
  const { largura, fundo, altura } = caixaDaTrelica(io);
  return { ...m, quem: estado.malha.objetos[io].nome, aviso: gradeDaTrelica({ largura, fundo, altura, celula: t.celula }) ? '' : 'Peça grande demais para esta célula. Aumente a célula ou diminua a peça.' };
}

export async function fazerTrelica() {
  const io = uma();
  if (io == null || estado.ocupado || temTravada([io])) return null;
  const { x, largura, fundo, altura } = caixaDaTrelica(io), nome = estado.malha.objetos[io].nome;
  const r = await executarPesada('forma-por', {
    juntar: { objeto: io, nome, modo: 'cruzar', limpar: true },
    itens: [{ forma: 'trelica', medidas: { largura, fundo, altura, celula: t.celula, parede: t.parede, aro: t.aro }, T: translacao([(x.min[0] + x.max[0]) / 2, (x.min[1] + x.max[1]) / 2, x.min[2]]), nome: `Treliça em ${nome}` }],
  }, 'Fazendo a treliça…');
  if (deuCerto(r)) escolherPecas([r.info.objeto ?? io]);
  return r;
}

// --- painel ---------------------------------------------------------------------------------------

export function clicarNoDeformar(b) {
  if (b.deformarFazer !== undefined) deformar();
  else if (b.trelicaFazer !== undefined) fazerTrelica();
  else return false;
  return true;
}

const LIMITES = { celula: [5, 80], parede: [0.8, 8], aro: [0, 40] };
export function mudarNoDeformar(b, alvo) {
  const k = b.deformar || b.trelica;
  if (!k) return false;
  const v = calcularAqui(alvo.value);
  if (k === 'lado') d.lado = alvo.value;
  else if (!Number.isFinite(v)) avisar('Digite um número.', 'aviso', 2500);
  else if (b.deformar) d[k] = acertarDeformacao({ ...d, [k]: v })[k];
  else t[k] = Math.min(LIMITES[k][1], Math.max(LIMITES[k][0], v));
  renderizarPainelPecas();
  return true;
}
