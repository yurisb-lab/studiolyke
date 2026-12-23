// Seção: "Fazer tudo" do preparar boneco (2.13b). Faz os passos ligados, um por um, na ordem da
// lista, cada um como um passo normal do histórico. Como cada passo muda a peça, o app procura
// de novo antes do próximo (nucleo/preparo.js). O que não dá é pulado e explicado, e o resto segue.

import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import { passosDoPreparo } from '../nucleo/preparo-passos.js';
import { estado, visualizador, paineis } from '../estado.js';
import { analisarNoWorker, renderizarPainelCorte } from './corte.js';
import { executarPesada, segundos } from './recortar.js';
import { perfilDosObjetos } from './folga.js';
import { aplicarPlacas } from './exportar.js';
import { semApoio } from '../nucleo/noar.js';
import { gravarDesligados, juntarEscolhas } from '../nucleo/preparo-escolhas.js';
import { ultimoPassoDoModelo } from './faixas.js';
import { faixasNaTela } from './dividir.js';
import { irPara } from './historico.js';
import { mostrarCancelar } from './automatico.js';
import { encaixesDoBoneco, resumoDoBoneco } from './boneco.js';
import { mostrarFerramenta, usarFerramenta } from './abas.js';
import { passoLigado, planoDoPasso } from '../ui/painel-preparar.js';
import { passosLigados, marcarModelo, mostrarPreviaPreparo } from './preparar.js';

const conta = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/** O que o passo fez, em poucas palavras (infos: o que cada operação devolveu). */
function oQueFez(id, plano, infos) {
  const i = infos[0] || {};
  if (id === 'dividir') return i.juntas ? `${resumoDoBoneco(i)}.` : i.frase || plano.texto;
  if (id === 'detalhes') return `${conta(i.pecas.length, 'peça solta', 'peças soltas')} de uma cor só.`;
  if (id === 'cores' && i.cores) return `A cor virou ${conta(i.cores.length, 'filamento', 'filamentos')}.`;
  if (id === 'faixas') return `${infos.reduce((n, x) => n + x.faixas.length, 0)} faixas maciças.`;
  return plano.texto;
}

/** Procura o passo na peça de agora. O primeiro usa o que já está na lista. */
async function planoDeAgora(id, mudou, texto) {
  const s = estado.preparo;
  if (!mudou && s.planos[id]) return s.planos[id];
  const controle = { cancelar: null, cancelou: false };
  s.controle = controle;
  const r = await analisarNoWorker({ tipo: 'preparo', passo: id, texto }, texto, 'Não consegui olhar o passo', controle);
  s.controle = null;
  return controle.cancelou ? null : r;
}

/**
 * "Fazer tudo": os passos ligados, na ordem. Devolve a fila [{ id, nome, estado, texto, avisos }]
 * (estado: 'feito', 'pulado' = nada para fazer, 'falhou' ou 'espera' = parou antes) ou null.
 */
export async function fazerTudo() {
  const s = estado.preparo;
  if (!s.ativo || s.aplicando || s.mudou || !s.completo || !estado.malha || estado.ocupado) return null;
  const ligados = passosLigados();
  if (!ligados.length) { avisar('Ligue pelo menos um passo.', 'aviso', 4000); return null; }
  const passos = passosDoPreparo(s.forma.emPecas).filter((p) => ligados.includes(p.id));
  s.fila = passos.map((p) => ({ id: p.id, nome: p.nome, estado: 'espera', texto: '', avisos: [] }));
  s.antes = { planos: s.planos, forma: s.forma, nTri: s.nTri, ultimo: s.ultimo };
  Object.assign(s, { aplicando: true, cancelar: false, cancelado: false, inicio: estado.historico.posicao, ver: null, conferencia: null, vendoAr: false });
  guardarEscolhas();
  if (modoGaveta()) paineis.fechar();
  visualizador.limparCorte();
  renderizarPainelCorte();
  mostrarCancelar(true);
  const t0 = performance.now();
  let mudou = false;
  try {
    for (const [k, f] of s.fila.entries()) {
      if (s.cancelar || !estado.malha) break;
      const no = `Passo ${k + 1} de ${s.fila.length}`;
      f.estado = 'fazendo';
      renderizarPainelCorte();
      if (f.id === 'placas') {
        // peças já separadas em placas (uma por cor, por exemplo) continuam na placa delas
        const usadas = () => estado.malha.placas.filter((p) => p.objetos.length).length;
        const ok = aplicarPlacas({ acao: 'arrumar', placa: null, ...(usadas() > 1 ? { cada: true } : {}) });
        Object.assign(f, ok ? { estado: 'feito', texto: `As peças estão em ${conta(usadas(), 'placa', 'placas')}.` } : { estado: 'falhou', texto: 'Não consegui arrumar as placas.' });
        mudou = mudou || ok;
        continue;
      }
      const plano = await planoDeAgora(f.id, mudou, `${no}: procurando de novo (${f.nome.toLowerCase()})…`);
      if (s.cancelar) { f.estado = 'espera'; break; }
      if (!plano) { Object.assign(f, { estado: 'falhou', texto: 'Não consegui olhar este passo.' }); continue; }
      // ficou grande demais para fazer sozinho e a pessoa não mandou: não faz
      const segura = plano.estado === 'pode' && !passoLigado({ ...s, planos: { [f.id]: plano } }, f.id);
      if (!plano.ops.length || segura) { Object.assign(f, { estado: 'pulado', texto: plano.texto, avisos: segura ? plano.avisos : [] }); continue; }
      const infos = [], erros = [];
      for (const op of plano.ops) {
        if (s.cancelar) break;
        const pf = op.folga ? perfilDosObjetos(op.folga).perfil : null;
        const params = { ...op.params, ...(pf ? { folga: pf.folga, perfil: pf.id } : {}), ...(op.encaixes ? encaixesDoBoneco(op.encaixes) : {}) };
        const r = await executarPesada(op.tipo, params, `${no}: ${op.texto.charAt(0).toLowerCase()}${op.texto.slice(1)}`);
        if (r && !r.erro) { infos.push(r.info); mudou = true; } else erros.push((r && r.erro) || 'O app não conseguiu terminar este passo.');
        if (!estado.malha) break;
      }
      if (infos.length) Object.assign(f, { estado: 'feito', texto: oQueFez(f.id, plano, infos), avisos: [...plano.avisos, ...infos.flatMap((i) => i.avisos || []), ...erros] });
      else if (erros.length) Object.assign(f, { estado: 'falhou', texto: erros.join(' ') });
      else f.estado = 'espera'; // parou antes de começar
    }
    if (mudou && !s.cancelar && estado.malha) s.conferencia = await conferir();
  } finally {
    Object.assign(s, { aplicando: false, controle: null, cancelado: s.cancelar, cancelar: false });
    mostrarCancelar(false);
  }
  if (!estado.malha) return s.fila;
  s.segundos = (performance.now() - t0) / 1000;
  if (mudou) s.planos = {};
  marcarModelo(s);
  mostrarFerramenta('preparar');
  if (mudou) visualizador.enquadrar(undefined, { animar: true });
  renderizarPainelCorte();
  const de = (x) => s.fila.filter((f) => f.estado === x).length, feitos = de('feito'), falhas = de('falhou');
  if (s.cancelado) avisar(`Parei a pedido: ${conta(feitos, 'passo feito', 'passos feitos')}. "Desfazer tudo" volta ao começo.`, 'aviso', 9000);
  else avisar(`Pronto em ${segundos(s.segundos)} s: ${conta(feitos, 'passo feito', 'passos feitos')}${falhas ? ` e ${falhas} que não deu certo` : ''}. Confira o resumo.`, falhas ? 'aviso' : 'ok', 9000);
  return s.fila;
}

/** O que foi desligado agora continua desligado no próximo boneco (2.13c). */
function guardarEscolhas() {
  const s = estado.preparo;
  const passos = passosDoPreparo(s.forma.emPecas).filter((p) => (planoDoPasso(s, p.id) || {}).estado === 'fazer').map((p) => ({ id: p.id, ligado: passoLigado(s, p.id) }));
  s.desligados = juntarEscolhas(s.desligados, passos);
  // o que a pessoa ligou ou desligou aqui já está guardado; se não der para gravar, vale só agora
  gravarDesligados(s.desligados).catch((e) => console.warn('Não guardei as escolhas do Preparar boneco:', e));
}

/** A conferência do fim (no worker). A purga já medida serve também para a ferramenta Purga. */
async function conferir() {
  const c = await analisarNoWorker({ tipo: 'conferencia', texto: 'Conferindo as peças prontas…' }, 'Conferindo as peças prontas…', 'Não consegui conferir as peças');
  if (c && c.purga) Object.assign(estado.purga, { analise: c.purga, dicas: null, placa: null, nTri: estado.malha.indices.length / 3, ultimo: ultimoPassoDoModelo() });
  return c;
}

/** Pinta na peça, em vermelho, o que fica no ar ou virado para baixo sem apoio (de novo: tira). */
export function verNoArDoPronto() {
  const s = estado.preparo, c = s.conferencia, t = estado.tela || estado.malha;
  if (!c || s.mudou || !t) return;
  s.vendoAr = !s.vendoAr;
  if (s.vendoAr) {
    const cor = '#D92D20', nomes = new Set(c.semApoio.map((x) => x.nome)), triangulos = [];
    estado.malha.objetos.forEach((o, io) => { if (nomes.has(o.nome)) triangulos.push({ pos: semApoio([{ pos: t.posicoes || estado.malha.posicoes, idx: t.indices, faixas: faixasNaTela(io).map((f) => ({ primeiroTriangulo: f.t0, numTriangulos: f.t1 - f.t0 })) }]).pos, cor }); });
    visualizador.mostrarDivisao({ triangulos, pontos: [{ pos: c.noAr.flatMap((x) => x.soltas.flatMap((y) => y.pos)), cor }] });
    if (modoGaveta()) { paineis.fechar(); avisar('Vista por baixo. Em vermelho, o que fica no ar ou sem apoio. Para voltar ao resumo, toque em Opções.', 'info', 5000); }
    const { min, max } = visualizador.caixa;
    visualizador.enquadrarCaixa(min, max, { lado: [0.35, -1, -0.75], animar: true }); // olhando por baixo
  } else { visualizador.limparDivisao(); visualizador.enquadrar('iso', { animar: true }); }
  renderizarPainelCorte();
}

export const abrirPurgaDoPronto = () => usarFerramenta('purga');

/** "Desfazer tudo": volta a peça ao que era antes do "Fazer tudo" e mostra a lista de novo. */
export async function desfazerTudo() {
  const s = estado.preparo;
  if (!s.ativo || !s.fila || s.aplicando || s.mudou || estado.ocupado) return false;
  const { planos, forma, nTri, ultimo } = s.antes;
  s.aplicando = true; // (a peça vai mudar por nossa conta)
  try { await irPara(s.inicio); } finally { s.aplicando = false; }
  if (!estado.malha || estado.historico.posicao !== s.inicio) { renderizarPainelCorte(); return false; }
  marcarModelo(s);
  if (s.vendoAr) visualizador.limparDivisao();
  Object.assign(s, { fila: null, conferencia: null, vendoAr: false, antes: null, planos, forma, completo: s.nTri === nTri && s.ultimo === ultimo, mudou: !(s.nTri === nTri && s.ultimo === ultimo) });
  mostrarFerramenta('preparar');
  mostrarPreviaPreparo();
  renderizarPainelCorte();
  avisar('Desfeito: a peça voltou ao que era.', 'ok', 5000);
  return true;
}
