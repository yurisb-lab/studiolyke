// Seção: base para os pés (3.6). "Ver a base" mostra a peça em pé na base; "Fazer a base" é um
// passo do histórico. O lápis do histórico abre o mesmo painel.

import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import { corDoFilamento, rotuloFilamento, numFilamentos, filamentoDaParte } from '../../base/projeto.js';
import { BASE_PES } from '../padroes.js';
import { htmlBase, htmlBarraBase, resumoDaBase, comoPrende } from '../ui/painel-base-pes.js';
import { $, estado, visualizador, paineis } from '../estado.js';
import { analisarNoWorker, renderizarPainelCorte } from './corte.js';
import { executarPesada, segundos } from './recortar.js';
import { ultimoPassoDoModelo } from './faixas.js';
import { atualizarMontagem } from './montagem.js';
import { triangulosDaTela } from './cabecas.js';
import { escolhaValida } from './pecas.js';
import { perfilDosObjetos } from './folga.js';
import { letrasProntas } from './letras.js';
import { editarPasso } from './historico.js';
import { mostrarFerramenta, soltarModos, fecharAnalises } from './abas.js';

const DA_RECEITA = ['formato', 'largura', 'espessura', 'encaixe', 'filamento', 'corNome', 'texto', 'fonte', 'altura'];
const EM_PE = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

/** O painel ainda vale? Se o modelo mudou, a prévia não serve mais. */
export function baseValida() {
  const s = estado.base, m = estado.malha;
  if (!s.ativo) return false;
  if (!m && estado.ocupado) return true;
  if (!m) { fecharBase({ redesenhar: false }); return false; }
  if (s.aplicando || (m.indices.length === s.nInd && ultimoPassoDoModelo() === s.ultimo)) return true;
  if (s.editando != null) { fecharBase({ redesenhar: false }); return false; }
  comecar();
  return true;
}

/** A peça escolhida ou, sem escolha, a maior que não é pino nem base. */
function comecar() {
  const s = estado.base, m = estado.malha, tinha = !!s.previa, escolha = escolhaValida().filter((io) => !m.objetos[io].pino);
  let maior = 0;
  m.objetos.forEach((o, i) => { if (!o.pino && (m.objetos[maior].pino || o.numTriangulos > m.objetos[maior].numTriangulos)) maior = i; });
  Object.assign(s, { objeto: escolha.length ? escolha[0] : maior, previa: null, aviso: '', nInd: m.indices.length, ultimo: ultimoPassoDoModelo() });
  if (tinha) atualizarMontagem();
}

export function renderizarBase(el) {
  const m = estado.malha;
  if (!m) return;
  el.innerHTML = htmlBase({
    base: estado.base, pecas: m.objetos.map((o, i) => [i, o.nome]).filter(([i]) => !m.objetos[i].pino),
    filamentos: Array.from({ length: Math.min(16, Math.max(4, numFilamentos(m))) }, (_, i) => ({ n: i + 1, rotulo: rotuloFilamento(m, i + 1) })), corDe: (n) => corDoFilamento(m, n),
  });
}

export function renderizarBarraBase(el) {
  el.hidden = !modoGaveta();
  if (!el.hidden) el.innerHTML = htmlBarraBase(estado.base);
}

export function abrirBase(objeto = null) {
  const s = estado.base;
  if (!estado.malha || !estado.malha.objetos.length || estado.ocupado) return false;
  if (s.ativo && s.editando == null) return true;
  soltarModos();
  fecharAnalises('base', { redesenhar: false });
  Object.assign(s, { ativo: true, aplicando: false, editando: null });
  comecar();
  if (Number.isInteger(objeto) && estado.malha.objetos[objeto]) s.objeto = objeto;
  renderizarPainelCorte();
  return true;
}

export function fecharBase({ redesenhar = true } = {}) {
  const s = estado.base;
  if (!s.ativo) return;
  const via = !!s.previa;
  Object.assign(s, { ativo: false, previa: null, editando: null, aviso: '', nInd: -1, ultimo: null });
  if (via) atualizarMontagem();
  if (redesenhar) renderizarPainelCorte();
}

/** A receita com as letras prontas (a fonte não precisa estar aqui quando o projeto reabrir). */
async function receita() {
  const s = estado.base, r = Object.fromEntries(DA_RECEITA.map((k) => [k, s[k]])), texto = s.texto.trim();
  r.contornos = null;
  r.texto = '';
  if (texto) {
    const l = await letrasProntas(texto, s.fonte, s.altura);
    if (l.faltam.length) s.aviso = `Esta letra não tem: ${l.faltam.join(' ')}. Troque a letra ou o nome.`;
    else if (l.finas) s.aviso = 'Tem traço fino demais para o bico de 0,4 mm: aumente a altura ou troque a letra.';
    if (l.contornos.length) Object.assign(r, { contornos: l.contornos, texto: l.texto });
  }
  return r;
}

/** A peça em pé na base. Devolve se mostrou. */
export function mostrarNaBase() {
  const s = estado.base, m = estado.malha, v = s.previa;
  if (!v || !m || !estado.tela || !m.objetos[s.objeto]) return false;
  const o = m.objetos[s.objeto];
  visualizador.mostrarMontagem({ solidos: [
    { pos: triangulosDaTela(s.objeto, { R: EM_PE, t: [0, 0, v.sobe] }), cor: corDoFilamento(m, filamentoDaParte(o.partes[0], o)) },
    { pos: v.base, cor: corDoFilamento(m, s.filamento) }, ...(v.letras ? [{ pos: v.letras, cor: corDoFilamento(m, s.corNome) }] : []),
  ] });
  return true;
}

export async function verNaBase() {
  const s = estado.base;
  if (!baseValida() || estado.ocupado || s.editando != null) return null;
  const texto = 'Montando a base…', p = await receita().catch((e) => { avisar(`Não consegui preparar o nome: ${e.message}`, 'erro', 8000); return null; });
  if (!p || !s.ativo || estado.ocupado) return null;
  const r = await analisarNoWorker({ tipo: 'base-pes', base: { ...p, objeto: s.objeto, folga: perfilDosObjetos([s.objeto]).perfil.folga }, texto }, texto, 'Não deu para montar a base');
  if (!s.ativo) return null;
  s.previa = r;
  atualizarMontagem();
  renderizarPainelCorte();
  if (r && modoGaveta()) paineis.fechar();
  return r;
}

/** Muda uma opção. Com a prévia na tela, ela é refeita. */
export async function mudarBase(novo) {
  const s = estado.base, via = !!s.previa;
  if (!s.ativo || estado.ocupado) return;
  Object.assign(s, novo, { aviso: '' });
  const entre = (x, [a, b], padrao) => Math.round(Math.min(b, Math.max(a, Number(x) || padrao)) * 10) / 10;
  s.espessura = entre(s.espessura, BASE_PES.espessuras, BASE_PES.espessura);
  s.altura = entre(s.altura, BASE_PES.alturas, BASE_PES.altura);
  s.largura = Number(s.largura) > 0 ? entre(s.largura, [20, BASE_PES.maior], 20) : null;
  s.previa = null;
  if (via) await verNaBase();
  if (!s.previa) { if (via) atualizarMontagem(); renderizarPainelCorte(); }
}

/** "Fazer a base": um passo do histórico (ou o passo editado, refeito). */
export async function fazerBase() {
  const s = estado.base, m = estado.malha;
  if (!baseValida() || estado.ocupado || s.aplicando) return null;
  if (modoGaveta()) paineis.fechar();
  s.aplicando = true;
  try {
    const p = await receita();
    if (!s.ativo || estado.malha !== m) return null;
    if (s.editando != null) {
      const ok = await editarPasso(s.editando, p);
      s.aplicando = false;
      if (ok) fecharBase();
      return ok;
    }
    const { perfil } = perfilDosObjetos([s.objeto]);
    const r = await executarPesada('base-pes', { ...p, objeto: s.objeto, nome: m.objetos[s.objeto].nome, folga: perfil.folga, perfil: perfil.id }, 'Fazendo a base…');
    s.aplicando = false;
    if (!r) return null;
    if (r.erro) {
      avisar(r.erro, 'erro', 0);
      s.aviso = r.erro;
      atualizarMontagem();
      renderizarPainelCorte();
      return r;
    }
    fecharBase();
    visualizador.enquadrar(undefined, { animar: true });
    avisar(`Base pronta em ${segundos(r.segundos)} s, ao lado da peça. ${resumoDaBase(r.info)} ${comoPrende(r.info)} Ctrl+Z desfaz.`, 'ok', 12000);
    for (const a of r.info.avisos || []) avisar(a, 'aviso', 9000);
    return r;
  } catch (e) {
    avisar(`Não consegui fazer a base: ${e.message}`, 'erro', 8000);
    return null;
  } finally {
    s.aplicando = false;
  }
}

/** O lápis do histórico: o painel com as medidas daquele passo. */
export function editarNaBase(i) {
  const passo = estado.historico.passos[i], s = estado.base;
  if (!passo || passo.tipo !== 'base-pes' || !estado.malha || estado.ocupado) return false;
  if (s.ativo) fecharBase({ redesenhar: false });
  if (!abrirBase()) return false;
  const p = passo.params;
  Object.assign(s, { editando: i, objeto: p.objeto, formato: p.formato, largura: p.largura || null, espessura: p.espessura || BASE_PES.espessura, encaixe: p.encaixe || 'auto', filamento: p.filamento || 1, corNome: p.corNome || 1, texto: p.texto || '', fonte: p.fonte || BASE_PES.fonte, altura: p.altura || BASE_PES.altura });
  mostrarFerramenta('base');
  renderizarPainelCorte();
  return true;
}

export function ligarBase() {
  const clicar = (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.baseAbrir !== undefined) { abrirBase(); return; }
    if (!estado.base.ativo) return;
    if (d.baseVer !== undefined) verNaBase();
    else if (d.baseFazer !== undefined) fazerBase();
    else if (d.baseEscolha !== undefined) mudarBase({ [d.baseEscolha]: d.valor });
    else if (d.baseOpcoes !== undefined) paineis.abrir();
    else if (d.baseSair !== undefined) fecharBase();
  };
  $('conteudo-corte').addEventListener('click', clicar);
  $('barra-corte').addEventListener('click', clicar);
  $('conteudo-corte').addEventListener('change', (e) => {
    const t = e.target, k = t.dataset.base;
    if (k) mudarBase({ [k]: ['texto', 'fonte'].includes(k) ? t.value : Number(t.value) });
  });
}
