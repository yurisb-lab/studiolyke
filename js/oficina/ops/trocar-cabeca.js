// Operação: trocar a cabeça de um boneco dividido com o pescoço de bola (etapa 7.3), e o
// que a tela precisa para guardar uma cabeça.
//
// Receita: { chave, arquivo, nome, peca (nome do boneco), grupo, cabeca (o número dela na montagem),
//   fator, giro (graus, em volta do pescoço), folga, manter (a cabeça antiga fica na mesa),
//   padrao: { min, conector, numero } }
//   chave   a cabeça guardada (3MF, no lugar padrão: ver nucleo/cabecas.js); o app a entrega já
//           lida (contexto.anexos), como no "Adicionar"
//   padrao  o canto de baixo da caixa no lugar padrão (o 3MF pode andar na mesa), o encaixe que
//           a cabeça já tem (null: nenhum) e o número gravado na face
// A cabeça muda de tamanho ANTES do encaixe: o furo antigo é tapado e o novo é feito com a
// medida fixa da bola e a folga de agora, então ela serve em qualquer boneco.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { biblioteca, temBiblioteca } from '../../base/bibliotecas.js';
import { atualizarResumo } from '../../base/pintura.js';
import { garantirEstrutura, todasAsPartes } from '../../base/projeto.js';
import { levarParaPlaca } from '../../base/placas.js';
import { colocarGrupo, juntarMalhas } from '../../base/mesa/adicionar.js';
import { pecas } from '../../base/mesa/pecas.js';
import { pescocosDeBola, paraOPadrao, paraOPescoco, aplicarGiro, TAMANHO_CABECA } from '../nucleo/cabecas.js';
import { gruposDeMontagem, pontosDeReferencia } from '../nucleo/montagem.js';
import { faceDaMesa, meioDaFace } from '../nucleo/carimbo.js';
import { medidasDaBola, normalizarConector } from '../nucleo/encaixes.js';
import { aneisDoFuro } from './conectores.js';
import { extrairObjeto } from './fatia-teste.js';
import { PROFUNDIDADE_NUMERO } from './numeros-emenda.js';
import { prepararParte, trocarCorpo, ErroNaPeca } from './na-peca.js';
import { BOLA_PESCOCO, FOLGA, PAREDE, CHANFRO } from '../padroes.js';
import { FICHAS } from '../fichas.js';

const SOBRA = 0.05; // mm: quanto o tampão do furo antigo passa das paredes dele
const CHEIO = 0.98; // parte da parede em volta do encaixe que precisa ser material
const VOLTAS = 48;

export const trocarCabeca = {
  ...FICHAS['trocar-cabeca'],

  aplicar(malha, p, contexto = {}) {
    const outra = contexto.anexos && contexto.anexos[p.chave];
    if (!outra) throw new ErroNaPeca(`A cabeça "${p.nome || ''}" não está mais guardada neste navegador.`);
    return { volta: null, tela: 'refazer', info: porCabeca(malha, outra, p) };
  },
};

const mm = (x) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

function caixaDos(P) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i++) { const e = i % 3; if (P[i] < min[e]) min[e] = P[i]; if (P[i] > max[e]) max[e] = P[i]; }
  return { min, max };
}

/** Põe a cabeça "outra" no pescoço da receita. Muda a malha. Devolve { nome, tamanho, novos, avisos }. */
export function porCabeca(malha, outra, p = {}) {
  const pescoco = pescocosDeBola(malha).find((x) => x.grupo === p.grupo && x.numeroDaCabeca === p.cabeca);
  if (!pescoco) throw new ErroNaPeca('Não achei mais o pescoço de bola deste boneco. Divida de novo com a Bola na cabeça.');
  if (!temBiblioteca('manifold')) throw new ErroNaPeca('A biblioteca do encaixe (manifold) não carregou. Confira a internet e tente de novo.');
  const fator = Math.min(TAMANHO_CABECA[1], Math.max(TAMANHO_CABECA[0], Number(p.fator) || 1)), folga = Number.isFinite(Number(p.folga)) && p.folga != null ? Number(p.folga) : FOLGA;
  const padrao = p.padrao || {}, nova = copiar(outra), avisos = [];
  // no lugar padrão, já no tamanho pedido
  const c0 = caixaDos(nova.posicoes).min, min = padrao.min || c0;
  for (let i = 0; i < nova.posicoes.length; i++) { const e = i % 3; nova.posicoes[i] = (nova.posicoes[i] - c0[e] + min[e]) * fator; }
  encaixar(nova, padrao, fator, folga);
  // a posição montada, para o mapa e o "Ver montada"
  const antiga = malha.objetos[pescoco.cabeca], T = paraOPescoco(pescoco, p.giro || 0), o = nova.objetos[0];
  const montada = { ...antiga.montada, refs: pontosDeReferencia(nova, o).map((r) => ({ ...r, p: aplicarGiro(T.R, r.p).map((x, e) => x + T.t[e]) })) };
  o.nome = `${pescoco.peca} · ${p.nome || 'Cabeça'}`;
  if (o.partes.length === 1) o.partes[0].nome = o.nome;
  const tam = caixaDos(nova.posicoes);
  garantirEstrutura(nova);
  levarParaPlaca(malha);
  const posicao = pescoco.cabeca;
  if (p.manter) delete antiga.montada; // (solta: guarda o encaixe dela, mas sai do mapa)
  else pecas.aplicar(malha, { acao: 'excluir', objetos: [posicao] });
  juntarMalhas(malha, nova);
  const io = malha.objetos.length - 1;
  malha.objetos[io].montada = montada;
  avisos.push(...colocarGrupo(malha, [io]).avisos);
  if (malha.pinturaCor) atualizarResumo(malha);
  if (malha.arquivo3mf) malha.arquivo3mf.ordemPreservada = false;
  const tamanho = tam.max.map((x, e) => x - tam.min[e]);
  return { nome: p.nome, novos: [io], tamanho, avisos, painel: null };
}

/** Cópia só do que muda (o anexo pode servir a mais de um passo), com um objeto só. */
function copiar(m) {
  const objetos = m.objetos.map((o) => ({ ...o, partes: o.partes.map((pt) => ({ ...pt })) }));
  if (objetos.length > 1) {
    // um 3MF de cabeça tem um objeto; se vier mais, as partes ficam todas no primeiro
    objetos[0].partes = objetos.flatMap((o) => o.partes);
    objetos[0].numTriangulos = objetos.reduce((n, o) => n + o.numTriangulos, 0);
    objetos.length = 1;
  }
  objetos[0].matriz = null;
  return { ...m, posicoes: Float64Array.from(m.posicoes), indices: m.indices.slice(), objetos, placas: [{ id: 1, nome: '', bloqueada: false, objetos: [0], config: [] }] };
}

/** Tapa o encaixe antigo e o número, e faz o encaixe da bola na medida fixa. */
function encaixar(nova, padrao, fator, folga) {
  const wasm = biblioteca('manifold'), lixo = [], guardar = (x) => { lixo.push(x); return x; };
  const torno = (perfil) => guardar(wasm.Manifold.revolve(guardar(new wasm.CrossSection([perfil], 'Positive')), VOLTAS));
  // [raio, altura] da boca para o fundo, fechando pelo eixo
  const perfilDo = (c) => aneisDoFuro(c, 1).map((a) => [Math.hypot(a[0][0], a[0][1]), a[0][2]]);
  try {
    const c = normalizarConector({ tipo: 'bola', D: BOLA_PESCOCO.D, pescoco: true }, folga), md = medidasDaBola(BOLA_PESCOCO.D, folga), furo = perfilDo(c);
    const furador = torno([[0, -1], [furo[0][0], -1], ...furo]);
    // com 1,2 mm em volta (e só da face para cima)
    const r = md.R + PAREDE, boca = furo[0][0] + PAREDE, volta = guardar(guardar(wasm.Manifold.sphere(r, VOLTAS)).translate([0, 0, md.centro]).trimByPlane([0, 0, 1], 0.02));
    const parede = guardar(volta.add(guardar(guardar(wasm.Manifold.cylinder(CHANFRO, boca, boca, VOLTAS)).translate([0, 0, 0.02]))));
    let tampao = null;
    if (padrao.conector) {
      const v = perfilDo(normalizarConector({ tipo: 'bola', D: padrao.conector.D, pescoco: true }, padrao.conector.folga));
      const q = v.map(([x, z], i) => [i === v.length - 1 ? 0 : (x + SOBRA) * fator, (z + (i ? SOBRA : 0)) * fator]);
      tampao = torno([[0, 0], ...q]);
    }
    if (padrao.numero) {
      const n = padrao.numero, k = guardar(guardar(wasm.Manifold.cube([(n.L + 0.4) * fator, (n.H + 0.4) * fator, (PROFUNDIDADE_NUMERO + SOBRA) * fator])).translate([(-(n.L + 0.4) / 2) * fator, (-(n.H + 0.4) / 2) * fator, 0]));
      const caixa = guardar(guardar(k.rotate([0, 0, (n.ang * 180) / Math.PI])).translate([n.x * fator, n.y * fator, 0]));
      tampao = tampao ? guardar(tampao.add(caixa)) : caixa;
    }
    const partes = todasAsPartes(nova).filter(({ parte }) => !parte.subtipo || parte.subtipo === 'normal_part').length;
    // os sólidos de antes: a parede precisa estar cheia, somando todas as partes
    let cheio = 0, dono = -1, maior = -1;
    const prontas = [];
    for (let k = 0; k < partes; k++) {
      const pega = prepararParte(nova, k, guardar), m = pega.entrada.m, v = m.volume();
      if (v > maior) { maior = v; dono = k; }
      prontas.push(guardar(m.intersect(parede)).volume());
    }
    for (let k = 0; k < partes; k++) {
      if (k !== dono || !tampao) { cheio += prontas[k]; continue; }
      const pega = prepararParte(nova, k, guardar);
      cheio += guardar(guardar(pega.entrada.m.add(tampao)).intersect(parede)).volume();
    }
    if (cheio < CHEIO * parede.volume()) {
      throw new ErroNaPeca(`O pescoço desta cabeça ficou pequeno para a bola: precisa de uns ${mm(2 * boca)} mm de largura e ${mm(md.fundo + PAREDE)} mm de fundo. Aumente o tamanho dela.`);
    }
    for (let k = 0; k < partes; k++) {
      const pega = prepararParte(nova, k, guardar), m = pega.entrada.m, cheia = k === dono && tampao ? guardar(m.add(tampao)) : m;
      const corpo = guardar(cheia.subtract(furador));
      if (cheia === m && corpo.volume() > m.volume() - 1e-3) continue; // (esta parte não chega no encaixe)
      trocarCorpo(nova, pega, corpo, pega.filamento);
    }
  } finally {
    for (const x of lixo) x.delete();
  }
}

/**
 * A cabeça no lugar padrão, pronta para guardar: { malha (nova, um objeto), dados: { largura,
 * tamanho, padrao }, T (de onde ela está agora para o lugar padrão) }. Com pescoço de bola, usa o
 * encaixe dele; senão, a face que está na mesa vira o pescoço.
 */
export function separarCabeca(m, io) {
  const p = pescocosDeBola(m).find((x) => x.cabeca === io);
  let T, largura, conector = null, numero = null;
  if (p) {
    T = paraOPadrao(p);
    ({ largura, conector, numero } = p);
  } else {
    const g = gruposDeMontagem(m).find((x) => x.partes.some((q) => q.io === io)), n = g && g.partes.find((q) => q.io === io).numero;
    if (g && g.emendas.some((e) => (e.a === n || e.b === n) && (e.conectores || []).length)) throw new ErroNaPeca('Esta peça já tem furo de pino no pescoço. Desfaça, divida o boneco com a Bola na cabeça e guarde de novo.');
    const face = faceDaMesa(m, m.objetos[io]), meio = face && meioDaFace(m, face);
    if (!meio || meio.lado < 2) throw new ErroNaPeca('Não achei uma base plana encostada na mesa. Corte o pescoço reto (Cortar › Plano) e ponha essa face na mesa.');
    T = { R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [-meio.x, -meio.y, -face.z] };
    largura = Math.sqrt(face.area);
  }
  const sub = extrairObjeto(m, io, T), c = caixaDos(sub.posicoes);
  return { malha: garantirEstrutura(sub), T, dados: { largura, tamanho: c.max.map((x, e) => x - c.min[e]), padrao: { min: c.min, conector, numero } } };
}
