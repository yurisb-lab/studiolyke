// Seção: vazados (aba Criar, C5b). Toque numa face plana: o app acha o contorno dela, mostra
// quantos furos cabem (colmeia, furos, losangos ou listras) e fura só aquela parede, ou a peça toda.
// Os furos são uma forma "vazado" somada à peça: "Separar formas" devolve tudo.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { deContornos, poligonos, caminhoSvgDaForma } from '../../base/formas2d.js';
import { acertarMedidas, formaDe } from '../../base/formas3d/tabela.js';
import { MAX_FUROS, vazar } from '../../base/vazados.js';
import { avisar } from '../../base/ui/paineis.js';
import { regiaoDaFace } from '../nucleo/face-plana.js';
import * as sel from '../nucleo/selecao.js';
import { estado, visualizador } from '../estado.js';
import { objetoDoTriangulo } from './corte.js';
import { carregarClipper } from './letras.js';
import { ocultosNaMalha, temTravada } from './organizar.js';
import { executarPesada } from './recortar.js';

const v = estado.criar.vazar;
const eixo = (E, x, y, z) => [0, 1, 2].map((e) => x * E[0][e] + y * E[1][e] + z * E[2][e]);

const chave = () => `${estado.historico.versao}|${estado.historico.posicao}`;
/** A face escolhida ainda é a da peça de agora? */
export const faceVale = () => !!v.face && !!estado.malha && v.face.chave === chave();

/** Toque numa face. Devolve se deu para usar. */
export async function escolherFace(x, y) {
  const m = estado.malha, { origem, direcao } = visualizador.raio(x, y), a = m.indices.length ? sel.raioNaMalha(m, origem, direcao, ocultosNaMalha()) : null;
  if (!a) { avisar('Toque numa face plana da peça.', 'info', 3000); return false; }
  await carregarClipper();
  if (estado.malha !== m) return false;
  const r = regiaoDaFace(m, a.triangulo, a.sinal || 1);
  if (!r || r.area < 25 || Math.min(r.largura, r.altura) < 5) { avisar('Aqui a face é pequena ou curva. O vazado é para face plana, com 5 mm ou mais.', 'aviso', 5000); return false; }
  v.face = { ...r, chave: chave(), io: objetoDoTriangulo(a.triangulo) };
  calcularVazado();
  return true;
}

const medidas = (altura) => acertarMedidas('vazado', { regiao: v.face.contornos, padrao: v.padrao, vao: v.vao, parede: v.parede, margem: v.margem, altura });

/** Quantos furos cabem e quanto eles entram; mostra na peça. */
export function calcularVazado() {
  if (!faceVale()) { v.face = null; visualizador.limparDivisao(); return null; }
  const { face } = v, forma = vazar(deContornos(face.contornos, { trocando: true }), medidas(3));
  v.quantos = forma.length;
  v.caminho = caminhoSvgDaForma(forma, 1);
  v.contorno = face.contornos.map((c) => `M${c.reduce((s, _, i) => (i % 2 ? s : [...s, `${c[i]} ${-c[i + 1]}`]), []).join('L')}Z`).join('');
  v.fundo = v.atravessa ? larguraDaPeca() : grossuraDaParede(forma);
  const linhas = [];
  for (const p of poligonos(forma)) {
    const l = p.fora, n = l.length / 2;
    for (let i = 0; i < n; i++) for (const k of [i, (i + 1) % n]) { const q = eixo(face.E, l[k * 2], l[k * 2 + 1], 0.1); linhas.push(q[0] + face.origem[0], q[1] + face.origem[1], q[2] + face.origem[2]); }
  }
  visualizador.mostrarDivisao({ linhas: [{ pos: Float32Array.from(linhas), cor: '#e5484d' }] });
  return v;
}

/** De fora até o outro lado da parede, medido no meio de alguns furos. */
function grossuraDaParede(forma) {
  const m = estado.malha, { E, origem } = v.face, pula = Math.max(1, Math.floor(forma.length / 9)), t = [];
  for (let i = 0; i < forma.length; i += pula) {
    const c = forma[i], cx = c.reduce((s, q) => s + q.x, 0) / c.length / 1000, cy = c.reduce((s, q) => s + q.y, 0) / c.length / 1000;
    const q = eixo(E, cx, cy, -0.02).map((x, e) => x + origem[e]), a = sel.raioNaMalha(m, q, E[2].map((x) => -x), ocultosNaMalha());
    if (a) t.push(Math.hypot(...a.ponto.map((x, e) => x - q[e])) + 0.02);
  }
  if (!t.length) return 0;
  const menor = Math.min(...t);
  return Math.max(...t.filter((x) => x <= menor * 1.5 + 0.5)); // (um furo que cai numa divisória não conta)
}
function larguraDaPeca() {
  const m = estado.malha, o = m.objetos[v.face.io], n = v.face.E[2], P = m.posicoes, I = m.indices, d0 = n.reduce((s, x, e) => s + x * v.face.origem[e], 0);
  let d = 0;
  for (let t = o.primeiroTriangulo * 3; t < (o.primeiroTriangulo + o.numTriangulos) * 3; t++) { const p = I[t] * 3; d = Math.max(d, d0 - P[p] * n[0] - P[p + 1] * n[1] - P[p + 2] * n[2]); }
  return d;
}

export function mudarVazado(id, valor) {
  const d = formaDe('vazado').medidas.find((x) => x.id === id);
  if (d) { if (Number.isFinite(valor)) v[id] = Math.min(d.max, Math.max(d.min, valor)); } else v[id] = valor;
  if (v.face) calcularVazado();
}

export function soltarFace() {
  if (!v.face) return;
  v.face = null;
  visualizador.limparDivisao();
}

/** Fura de verdade. */
export async function aplicarVazado() {
  if (!faceVale() || !v.quantos || estado.ocupado) return null;
  const { io, E, origem } = v.face, m = estado.malha;
  if (temTravada([io])) return null;
  const altura = v.fundo + 1, T = [...E[0], ...E[1], ...E[2], ...origem.map((x, e) => x - E[2][e] * (altura - 0.5))], nome = m.objetos[io].nome;
  const item = { forma: 'vazado', medidas: medidas(altura), papel: 'furo', filamento: 1, nome: 'Vazado', T };
  if (item.medidas.altura < altura - 0.01) { avisar('A peça é funda demais para furar de um lado ao outro. Use "Só esta parede".', 'aviso', 5000); return null; }
  const quantos = v.quantos;
  soltarFace();
  const r = await executarPesada('forma-por', { itens: [item], nome: `Vazado em ${nome}`, juntar: { objeto: io, nome } }, 'Fazendo os furos…');
  return r && !r.erro ? { ...r, quantos } : r;
}

/** O que o painel mostra. */
export function dadosDoVazado() {
  const tem = faceVale(), avisos = [];
  if (tem && !v.quantos) avisos.push('Não cabe nenhum furo inteiro. Diminua o furo ou a margem.');
  if (tem && v.quantos >= MAX_FUROS) avisos.push(`Cabem furos demais. O limite é ${MAX_FUROS}: aumente o tamanho deles.`);
  else if (tem && v.quantos > 600) avisos.push('São muitos furos: a conta demora mais, principalmente no PC.');
  if (tem && v.quantos && !v.atravessa && v.fundo > 12) avisos.push('Aqui a peça é maciça ou bem grossa. Para uma parede fina, deixe a peça oca antes (Recipiente, em Formas).');
  return { ...v, tem, avisos, largura: tem ? v.face.largura : 0, alturaFace: tem ? v.face.altura : 0 };
}
