// Modelos da casa (C8d): uma forma guardada na Oficina (Criar › Guardadas) vira produto do Balcão,
// só com os campos que ficaram abertos lá: medidas com nome, texto e cor do filamento.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { chaveDoNome } from '../../base/contas.js';
import { valoresDosNomes } from '../../base/nomes.js';
import { listarFormas, lerForma } from '../../base/formas-guardadas.js';
import { formaDe } from '../../base/formas3d/tabela.js';
import { caixaDoItem, refazerItem } from '../../base/formas3d/refazer.js';
import { montarItens, precisaDeSolidos } from '../../base/formas3d/montar.js';
import { carregarManifold } from '../../base/solidos.js';
import { letrasDaForma } from '../../base/letras-da-forma.js';
import { compor, inversa, IDENTIDADE_T } from '../../base/pecas.js';
import { IDENTIDADE } from '../../base/projeto.js';
import { criarMalha, caixaDaMalha } from '../../base/malha.js';
import { juntarLadoALado } from '../../base/lote.js';
import { SLOTS } from '../padroes.js';
import { ErroPlano, filamento, fmt, numero, texto } from './comum.js';

const MESA = 256, BORDA = 2, LETRA_MIN = 3; // mm: a mesa da A1, a beira livre em volta do texto e a menor letra
const slot = (f) => ((Math.max(1, Math.round(f) || 1) - 1) % SLOTS.length) + 1;
const escrito = (t) => String(t).replace(/\s*\n\s*/g, ' / ');
const emLinhas = (t) => String(t).split(/\s+\/\s+/).map((l) => l.trim()).filter(Boolean).join('\n');

/** Os produtos dos modelos que o Yuri mandou para o Balcão. */
export async function modelosDaCasa() {
  const r = [];
  for (const f of (await listarFormas()).filter((x) => x.balcao)) {
    const dados = await lerForma(f.id);
    if (dados) r.push(produtoDaCasa(f, dados));
  }
  return r;
}

/** Cada folha da receita, na ordem: visitar(item) devolve o item novo. */
const nasFolhas = (x, visitar) => (x.itens ? { ...x, itens: x.itens.map((y) => nasFolhas(y, visitar)) } : visitar(x));

export function produtoDaCasa(f, dados) {
  const { nomes: abertos = [], textos = false, cores = false } = f.balcao || {};
  const medidas = dados.nomes.filter((n) => typeof n.valor === 'number' && abertos.includes(n.nome)).map((n) => ({ nome: n.nome, k: `m_${chaveDoNome(n.nome)}`, valor: n.valor }));
  const escritos = [], usadas = new Map();
  for (const x of dados.itens) nasFolhas(x, (y) => { if (y.forma === 'texto') escritos.push(y.medidas.texto); return y; });
  const letras = textos ? escritos.map((t, i) => ({ i, k: i ? `texto${i + 1}` : 'texto', padrao: escrito(t) })) : [];
  if (cores) for (const x of dados.itens) if (x.papel !== 'furo') coresDe(x, (de) => { const s = slot(de.filamento || 1); if (!usadas.has(s)) usadas.set(s, de); });
  const filamentos = [...usadas].map(([s, de]) => ({ s, k: `cor${s}`, rotulo: usadas.size > 1 ? formaDe(de.forma).nome : 'Filamento' }));
  const secoes = [];
  if (letras.length) secoes.push({ titulo: 'Texto', id: 'texto', campos: letras.map((l) => texto(l.k, letras.length > 1 ? `Texto ${l.i + 1}` : 'Texto', l.padrao, { max: 80, dica: l.i ? undefined : 'Uma barra com espaços ( / ) pula de linha. Texto comprido diminui para caber na peça.' })) });
  if (medidas.length) secoes.push({ titulo: 'Tamanho', campos: medidas.map((m) => numero(m.k, m.nome, m.valor, 0.4, MESA, m.valor < 10 ? 0.2 : 1)) });
  if (filamentos.length) secoes.push({ titulo: 'Cores', campos: filamentos.map((c) => filamento(c.k, c.rotulo, c.s)) });
  if (!secoes.length) secoes.push({ titulo: f.nome, campos: [] });
  const nomeDe = (r) => (letras.length ? r.texto.trim() : medidas.map((m) => fmt(r[m.k])).join(' × ')) || f.nome;
  return {
    id: `casa-${f.id}`, nome: f.nome, arquivo: f.nome, plural: 'peças', grupos: [], secoes,
    ...(letras.length ? { lote: { campos: letras.map((l) => l.k), exemplo: 'Ana\nJoão\nMaria Clara', dica: letras.length > 1 ? 'Um nome por linha; os outros textos depois de ponto e vírgula.' : 'Um nome por linha.' } } : {}),
    rotulo: nomeDe,
    detalhe: (r) => [f.nome, ...medidas.map((m) => `${m.nome} ${fmt(r[m.k])}`)].join(' · '),
    gerar: (r) => gerarModelo(f, dados, r, { medidas, letras, cores }),
  };
}

function coresDe(x, anotar) {
  if (!x.itens) { anotar(x); return; }
  // a cor de agora de cada parte do grupo; o nome vem da forma que a trouxe
  const feitas = new Set();
  for (const y of x.itens) if (y.papel !== 'furo') coresDe(y, (de) => {
    const i = (x.cores || []).indexOf(de.filamento), agora = i >= 0 && x.trocas ? x.trocas[i] : de.filamento;
    if (i >= 0 && !feitas.has(agora)) { feitas.add(agora); anotar({ ...de, filamento: agora }); }
  });
}

async function gerarModelo(f, dados, r, { medidas, letras, cores }) {
  const avisos = [], nomes = dados.nomes.map((n) => { const m = medidas.find((x) => x.nome === n.nome); return m ? { ...n, valor: r[m.k] } : n; });
  const { valores, erros } = valoresDosNomes(nomes);
  if (erros.size) throw new ErroPlano([...erros.values()][0]);
  if (precisaDeSolidos(dados.itens)) await carregarManifold();
  const feitos = dados.itens.map((x) => refazerItem(x, valores)), limitadas = [...new Set(feitos.flatMap((x) => x.limitadas))];
  if (limitadas.length) avisos.push(`Passou do limite deste modelo e ficou no máximo possível: ${limitadas.join(', ').toLowerCase()}.`);
  let itens = feitos.map((x) => x.item);
  if (letras.length) itens = await escrever(itens, letras.map((l) => emLinhas(r[l.k])), avisos);
  let pecas;
  try { pecas = montarItens(itens, cores ? (c) => r[`cor${slot(c)}`] || slot(c) : slot); } catch (e) { throw new ErroPlano(e.message); }
  if (!pecas.length) throw new ErroPlano('Este modelo não tem nenhuma peça.');
  // o que estava montado junto continua junto; o resto fica lado a lado
  const caixas = dados.itens.filter((x) => x.papel !== 'furo').map((x) => caixaDoItem(x, x.T || IDENTIDADE_T)), montes = [];
  pecas.forEach((p, i) => {
    const com = montes.filter((m) => m.some((k) => cruza(caixas[k], caixas[i])));
    for (const m of com) montes.splice(montes.indexOf(m), 1);
    montes.push([...com.flat(), i].sort((a, b) => a - b));
  });
  const malha = juntarLadoALado(montes.sort((a, b) => a[0] - b[0]).map((m) => ({ malha: malhaDasPecas(m.map((i) => pecas[i])) })));
  malha.nome = f.nome;
  const c = caixaDaMalha(malha), t = c.max.map((v, e) => v - c.min[e]);
  if (t.some((v) => v > MESA)) avisos.push('A peça ficou maior que a mesa da A1 (256 mm): diminua o tamanho.');
  return { malha, medidas: { largura: t[0], altura: t[1], espessura: t[2] }, avisos };
}

const cruza = (a, b) => [0, 1].every((e) => a.min[e] < b.max[e] - 0.01 && b.min[e] < a.max[e] - 0.01);

/** Troca os textos (na ordem das folhas). O que não cabe na peça diminui a letra. */
async function escrever(itens, novos, avisos) {
  const trocas = [], caminho = (x, M, vizinhos) => {
    if (x.itens) for (const y of x.itens) caminho(y, compor(y.T || IDENTIDADE_T, M), x.itens.filter((z) => z !== y && z.papel !== 'furo' && z.forma !== 'texto').map((z) => ({ z, M: compor(z.T || IDENTIDADE_T, M) })));
    else if (x.forma === 'texto') trocas.push({ x, M, vizinhos });
  };
  for (const x of itens) caminho(x, x.T || IDENTIDADE_T, []);
  const prontas = new Map();
  for (const [i, { x, M, vizinhos }] of trocas.entries()) {
    const t = novos[i];
    if (!t) throw new ErroPlano('Escreva o texto.');
    if (t === x.medidas.texto) continue;
    const volta = inversa(M), corpos = vizinhos.map(({ z, M: Z }) => caixaDoItem(z, compor(Z, volta)));
    // quanto cabe para cada lado do meio do texto, no plano dele (só se o texto de antes cabia)
    const cabe = [0, 1].map((e) => Math.max(0, ...corpos.map((c) => 2 * (Math.min(c.max[e], -c.min[e]) - BORDA))));
    const antes = tamanhoDe(x.medidas.contornos, x.medidas.letra / x.medidas.letraBase);
    const escreve = (letra) => letrasDaForma({ ...x.medidas, texto: t, letra });
    let letra = x.medidas.letra, l = await escreve(letra);
    if (!l.contornos.length) throw new ErroPlano(l.faltam.length ? `A letra deste modelo não tem: ${l.faltam.join(' ')}` : 'Escreva o texto.');
    const f = Math.min(1, ...[[l.largura, antes[0], cabe[0]], [l.alturaTotal, antes[1], cabe[1]]].map(([agora, era, max]) => (max > 0 && agora > Math.max(max, era) ? Math.max(max, era) / agora : 1)));
    if (f < 1) {
      letra = Math.max(LETRA_MIN, letra * f);
      l = await escreve(letra);
      avisos.push(`"${escrito(t)}" era comprido para a peça: a letra ficou com ${fmt(letra)} mm.`);
    }
    if (l.faltam.length) avisos.push(`Esta letra não tem: ${l.faltam.join(' ')}`);
    if (l.finas) avisos.push('Há traço mais fino do que o bico de 0,4 mm faz: pode sair falhado.');
    prontas.set(x, { ...x, medidas: { ...x.medidas, texto: t, letra, letraBase: letra, contornos: l.contornos } });
  }
  return itens.map((x) => nasFolhas(x, (y) => prontas.get(y) || y));
}

function tamanhoDe(contornos, k) {
  const c = [Infinity, Infinity, -Infinity, -Infinity];
  for (const l of contornos) for (let i = 0; i < l.length; i++) { c[i % 2] = Math.min(c[i % 2], l[i]); c[2 + (i % 2)] = Math.max(c[2 + (i % 2)], l[i]); }
  return [(c[2] - c[0]) * k, (c[3] - c[1]) * k];
}

/** As peças numa malha só, uma parte por cor. */
function malhaDasPecas(pecas) {
  const partes = pecas.flatMap((p) => p.partes), posicoes = new Float32Array(partes.reduce((n, p) => n + p.V.length, 0)), indices = new Uint32Array(partes.reduce((n, p) => n + p.T.length, 0));
  let v = 0, t = 0;
  const objetos = pecas.map((p) => {
    const inicio = t / 3, feitas = p.partes.map((x, i) => {
      posicoes.set(x.V, v);
      for (let k = 0; k < x.T.length; k++) indices[t + k] = x.T[k] + v / 3;
      const parte = { nome: p.partes.length > 1 ? `${p.nome} (cor ${i + 1})` : p.nome, subtipo: 'normal_part', primeiroTriangulo: t / 3, numTriangulos: x.T.length / 3, matriz: IDENTIDADE, extrusora: x.filamento, config: [] };
      v += x.V.length;
      t += x.T.length;
      return parte;
    });
    return { nome: p.nome, primeiroTriangulo: inicio, numTriangulos: t / 3 - inicio, extrusora: feitas[0].extrusora, matriz: null, imprimivel: true, config: [], partes: feitas };
  });
  return criarMalha({ posicoes, indices, objetos });
}
