// A forma como peça da mesa (aba Criar): cada peça criada guarda em objeto.construcao a
// receita dela, para dar para mudar as medidas e separar as formas depois.
//
//   construcao = { item, n, v }
//     item  uma forma: { forma, medidas, contas } (contas: as medidas com nome, js/base/nomes.js)
//           um grupo:  { grupo: 'somar' | 'tirar' | 'cruzar', alvo, cores, itens: [{ …item, T, nome, papel, filamento }] }
//     n, v  quantos triângulos e que volume a peça tinha: se não batem mais, ela foi cortada,
//           pintada ou deformada por outra ferramenta, e a receita não vale mais
//
// O lugar da peça é o.matriz (a forma nasce apoiada em z = 0, centrada em x = y = 0). Mover,
// girar e mudar o tamanho na mesa mexem só na matriz; aqui o tamanho volta a ser medida.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { juntarMalhas } from '../mesa/adicionar.js';
import { reordenarTriangulos } from '../mesa/organizar.js';
import { compor, determinante, IDENTIDADE_T } from '../pecas.js';
import { filamentoDaParte } from '../projeto.js';
import { gerarForma } from './gerar.js';
import { formaDe, acertarMedidas, temAcabamento } from './tabela.js';

/** A peça é um furo? (todas as partes negativas: não imprime, só tira das outras) */
export const ehFuro = (o) => !!o && o.partes.length > 0 && o.partes.every((p) => p.subtipo === 'negative_part');

/** A malha sem as peças que são furo, para exportar (as listas são novas; os dados, os mesmos). */
export function semFurosSoltos(malha) {
  const novo = new Map(), objetos = malha.objetos.filter((o, io) => !ehFuro(o) && novo.set(io, novo.size));
  return {
    ...malha, objetos,
    placas: malha.placas.map((pl) => ({ ...pl, objetos: pl.objetos.filter((io) => novo.has(io)).map((io) => novo.get(io)) })),
    arquivo3mf: malha.arquivo3mf ? { ...malha.arquivo3mf, ordemPreservada: false } : malha.arquivo3mf,
  };
}

/** Volume (mm³) da peça, sem o tamanho que a mesa deu a ela. */
function volumeProprio(malha, o) {
  const P = malha.posicoes, I = malha.indices;
  let v = 0;
  for (let t = o.primeiroTriangulo * 3; t < (o.primeiroTriangulo + o.numTriangulos) * 3; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    v += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]);
  }
  return Math.abs(v / 6 / determinante(o.matriz || IDENTIDADE_T));
}

/** Anota a receita na peça. */
export function guardarConstrucao(malha, o, item) {
  o.construcao = { item, n: o.numTriangulos, v: volumeProprio(malha, o) };
}

/** A receita da peça, ou null: peça de arquivo, ou forma que outra ferramenta já mudou. */
export function construcaoDe(malha, o) {
  const c = o && o.construcao;
  if (!c || !o.matriz || c.n !== o.numTriangulos) return null;
  return Math.abs(volumeProprio(malha, o) - c.v) <= 1e-3 * c.v + 1e-6 ? c.item : null;
}

/** Os três tamanhos (e se os eixos continuam em esquadro) de uma matriz. */
function escalaDaMatriz(M) {
  const r = [0, 1, 2].map((i) => [M[i * 3], M[i * 3 + 1], M[i * 3 + 2]]), s = r.map((x) => Math.hypot(...x));
  const ponto = (a, b) => Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]);
  const reto = ponto(r[0], r[1]) < 1e-5 * s[0] * s[1] && ponto(r[0], r[2]) < 1e-5 * s[0] * s[2] && ponto(r[1], r[2]) < 1e-5 * s[1] * s[2];
  return { s, reto };
}

/**
 * O tamanho dado na mesa vira medida: { medidas, M, esticada }. Quando a forma não tem como
 * ficar assim (cilindro esticado só para um lado vira oval), esticada = true, as medidas são
 * as de antes de esticar e a matriz continua a mesma.
 */
export function dobrarEscala(forma, medidas, M) {
  const { s, reto } = escalaDaMatriz(M), igual = (a, b) => Math.abs(a - b) < 1e-5 * Math.max(a, b);
  const p = acertarMedidas(forma, medidas);
  if (s.every((x) => igual(x, 1))) return { medidas: p, M: [...M], esticada: false };
  const r = { ...p };
  let ok = reto && !formaDe(forma).fixa;
  // esticou para um lado que nenhuma medida cobre (um furo de ímã, a grossura da dobradiça)
  const cobre = formaDe(forma).medidas.map((d) => (d.eixo === 'todos' ? 'xyz' : d.eixo)).join('');
  if ([...'xyz'].some((e, i) => !igual(s[i], 1) && !cobre.includes(e))) ok = false;
  for (const d of formaDe(forma).medidas) {
    if (!d.eixo || !ok) continue;
    const f = d.id === 'canto' ? Math.min(...s) : { x: s[0], y: s[1], z: s[2], xy: s[0], todos: s[0] }[d.eixo];
    if (d.id !== 'canto' && ((d.eixo === 'xy' && !igual(s[0], s[1])) || (d.eixo === 'todos' && !(igual(s[0], s[1]) && igual(s[1], s[2]))))) ok = false;
    r[d.id] = p[d.id] * f;
    if (r[d.id] > d.max || (r[d.id] < d.min && p[d.id] > 0)) ok = false;
  }
  if (!ok) return { medidas: p, M: [...M], esticada: true };
  return { medidas: acertarMedidas(forma, r), M: M.map((x, i) => (i < 9 ? x / s[Math.floor(i / 3)] : x)), esticada: false };
}

/** O que o painel mostra da peça: { forma, medidas, esticada } ou null (não é uma forma só). */
export function medidasDaPeca(malha, o) {
  const item = construcaoDe(malha, o);
  if (!item || !item.forma) return null;
  const { medidas, esticada } = dobrarEscala(item.forma, item.medidas, o.matriz);
  return { forma: item.forma, medidas, esticada, contas: contasDeAgora(item, medidas) };
}
/** As contas das medidas que a mesa não esticou. */
const contasDeAgora = (item, medidas) => Object.fromEntries(Object.entries(item.contas || {}).filter(([k]) => k.startsWith('caixa.') || Math.abs(item.medidas[k] - medidas[k]) < 1e-3));

/**
 * A receita da peça como item de um grupo (sem o lugar): a forma com nome, papel e filamento
 * de agora, ou null se ela não tem receita válida.
 */
export function itemDaPeca(malha, o) {
  const item = construcaoDe(malha, o);
  if (!item) return null;
  const comum = { nome: o.nome, papel: ehFuro(o) ? 'furo' : 'solido', filamento: filamentoDaParte(o.partes[0], o) };
  // a cor de cada parte do grupo pode ter mudado depois de juntar
  return item.grupo ? { ...item, ...comum, trocas: o.partes.map((p) => filamentoDaParte(p, o)) } : { ...item, ...comum };
}

const marcarPapel = (furo) => (furo ? 'negative_part' : 'normal_part');

/**
 * Acrescenta formas à malha, uma peça para cada: lista = [{ item: { forma, medidas, papel,
 * filamento, nome }, M }]. Devolve os índices das peças novas (as placas ficam com quem chamou).
 */
export function porFormas(malha, lista, aoGerar = null) {
  const geradas = lista.map(({ item }) => gerarForma(item.forma, item.medidas));
  const nV = geradas.reduce((s, g) => s + g.V.length, 0), nT = geradas.reduce((s, g) => s + g.T.length, 0);
  const nova = { posicoes: new Float64Array(nV), indices: new Uint32Array(nT), objetos: [], filamentos: [], pinturaCor: null, pinturaOutros: null, corSuave: null };
  let v = 0, t = 0;
  lista.forEach(({ item, M }, k) => {
    const { V, T, medidas } = geradas[k];
    if (aoGerar) aoGerar(geradas[k], k);
    const vira = determinante(M) < 0;
    for (let i = 0; i < V.length; i += 3) {
      const x = V[i], y = V[i + 1], z = V[i + 2];
      nova.posicoes[v + i] = x * M[0] + y * M[3] + z * M[6] + M[9];
      nova.posicoes[v + i + 1] = x * M[1] + y * M[4] + z * M[7] + M[10];
      nova.posicoes[v + i + 2] = x * M[2] + y * M[5] + z * M[8] + M[11];
    }
    for (let i = 0; i < T.length; i += 3) {
      nova.indices[t + i] = T[i] + v / 3;
      nova.indices[t + i + 1] = T[i + (vira ? 2 : 1)] + v / 3;
      nova.indices[t + i + 2] = T[i + (vira ? 1 : 2)] + v / 3;
    }
    const nome = item.nome || formaDe(item.forma).nome, filamento = Math.max(1, Math.round(Number(item.filamento)) || 1);
    const o = {
      nome, extrusora: filamento, imprimivel: true, config: [], montagem: null, matriz: [...M], primeiroTriangulo: t / 3, numTriangulos: T.length / 3,
      partes: [{
        nome, subtipo: marcarPapel(item.papel === 'furo'), primeiroTriangulo: t / 3, numTriangulos: T.length / 3,
        primeiroVertice: v / 3, numVertices: V.length / 3, matriz: [...IDENTIDADE_T], extrusora: filamento, config: [],
      }],
    };
    nova.objetos.push(o);
    guardarConstrucao(nova, o, { forma: item.forma, medidas, ...(item.contas && Object.keys(item.contas).length ? { contas: item.contas } : {}) });
    v += V.length;
    t += T.length;
  });
  const n = malha.objetos.length;
  juntarMalhas(malha, nova);
  if (malha.arquivo3mf) malha.arquivo3mf.ordemPreservada = false;
  return lista.map((_, k) => n + k);
}

/** Muda a ordem das peças na lista (ordem[i] = índice antigo), com os triângulos e as placas junto. */
export function ordenarPecas(malha, ordem) {
  const triangulos = new Uint32Array(malha.indices.length / 3), novo = new Map();
  let n = 0;
  const objetos = ordem.map((io, i) => {
    const o = malha.objetos[io], d = n - o.primeiroTriangulo;
    for (let t = 0; t < o.numTriangulos; t++) triangulos[n + t] = o.primeiroTriangulo + t;
    for (const p of o.partes) p.primeiroTriangulo += d;
    o.primeiroTriangulo = n;
    n += o.numTriangulos;
    novo.set(io, i);
    return o;
  });
  reordenarTriangulos(malha, triangulos);
  malha.objetos = objetos;
  for (const pl of malha.placas) pl.objetos = pl.objetos.filter((io) => novo.has(io)).map((io) => novo.get(io)).sort((a, b) => a - b);
}

/** Onde fica um item de grupo, com o grupo em M. */
export const lugarDoItem = (item, M) => compor(item.T || IDENTIDADE_T, M);

/**
 * O recipiente (caixa, copo, qualquer contorno oco) de uma peça, para fazer a tampa dele: a peça
 * mesma, ou o maior recipiente do grupo. Devolve { forma, medidas, M, par } (par: as medidas do
 * encaixe de tampa que ela já tem) ou null.
 */
export function recipienteDaPeca(malha, o) {
  const item = construcaoDe(malha, o);
  if (!item) return null;
  const lista = item.grupo ? item.itens.filter((x) => x.forma && x.papel !== 'furo') : [item];
  const oco = (x) => temAcabamento(x.forma) && x.medidas.parede > 0;
  const tamanho = (x) => (x.medidas.largura || x.medidas.diametro || 1) * (x.medidas.fundo || x.medidas.diametro || x.medidas.largura || 1) * x.medidas.altura;
  const achada = lista.filter(oco).sort((a, b) => tamanho(b) - tamanho(a))[0] || (item.grupo ? null : temAcabamento(item.forma) ? item : null);
  if (!achada) return null;
  const { medidas, M, esticada } = dobrarEscala(achada.forma, achada.medidas, item.grupo ? lugarDoItem(achada, o.matriz) : o.matriz);
  if (esticada) return null;
  const par = item.grupo ? item.itens.find((x) => x.forma === 'par-da-tampa') : null;
  return { forma: achada.forma, medidas, M, contas: contasDeAgora(achada, medidas), par: par ? par.medidas : null };
}
