// O chaveiro que estica com o nome (4.11f): as duas pontas são do arquivo (o caderno e o
// porta-lápis), e o que fica entre elas é refeito: o nome, a régua do tamanho dele, com os
// risquinhos na mesma distância, e o enfeite no meio, em cima do nome.
//
// A peça é reta: um fundo e, por cima, os desenhos nas cores da pintura. As pontas e o enfeite
// saem do arquivo como desenho plano (preparar); a peça nova tem uma parte por cor.
//
// modo: { tipo: 'esticar', giro, z: [fundo, aro, topo], folga, contorno, corDoNome,
//         esquerda: x, direita: [[x, y]…], aro: { ate, cor }, enfeite: { caixa: [x0, y0, x1, y1], contorno },
//         regua: { y: [de baixo, de cima], cor, miolo: [de baixo, de cima], passo, largura, inicio, fundos: [10 medidas] } }
//   giro: quanto a peça está virada no arquivo; tudo o mais é com ela desvirada. folga: quanto o fundo
//   passa do desenho; esquerda: até onde vai a primeira ponta; direita: a linha onde começa a outra, de
//   cima para baixo; aro: a argola, mais baixa, antes deste x; fundos: o comprimento dos risquinhos, a partir do início.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { IMPRESSORA } from '../config.js';
import { area, caixa, girar, inflar, intersecao, mover, partesFinas, poligono, poligonosParaExtrudar, retangulo, semFuros, separar, subtrair, unir, ESCALA, TRACO_MINIMO } from '../base/formas2d.js';
import { letrasDaFonte, fichaDaFonte } from '../base/fontes.js';
import { novaMontagem, extrudar } from '../base/extrudar.js';
import { ligar } from '../base/ligar.js';
import { todasAsPartes, filamentoDaParte } from '../base/projeto.js';
import { distanciaDasCores } from '../base/nomes-das-cores.js';
import { corte, vistaDe } from './cortes.js';
import { escrever } from './fonte-parecida.js';
import { estadoDoTriangulo, montar, retalhoNovo } from './retalho.js';
import { TAMANHO } from './medidas.js';

const fmt = (x) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const LONGE = 1000;
const VAO = 1.2; // mm entre o nome e as pontas
const COMPRIDO = IMPRESSORA.mesaX - 10; // a peça não passa disto
const MENOR = 0.45;

/** O desenho pintado no topo da peça: filamento → forma. */
function porCor(malha, z, fil) {
  const { posicoes: P, indices: I } = malha, listas = new Map();
  for (let t = 0; t < I.length / 3; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => I[t * 3 + k] * 3);
    if ([a, b, c].some((v) => Math.abs(P[v + 2] - z) > 0.01) || (P[b] - P[a]) * (P[c + 1] - P[a + 1]) - (P[b + 1] - P[a + 1]) * (P[c] - P[a]) <= 1e-9) continue;
    const cor = estadoDoTriangulo(malha, t) || fil;
    if (!listas.has(cor)) listas.set(cor, []);
    listas.get(cor).push(poligono([a, b, c].flatMap((v) => [P[v], P[v + 1]])));
  }
  return new Map([...listas].map(([cor, l]) => [cor, unir(...separar(inflar(inflar(unir(...l), 0.01), -0.01)).filter((f) => area(f) > 0.1))]));
}

export function preparar(malha, { texto, fonte, medida, modo }) {
  const [{ parte, objeto }] = todasAsPartes(malha), fil = filamentoDaParte(parte, objeto), [z0, zAro, z1] = modo.z;
  const vista = vistaDe(malha.posicoes, 'cima'), todos = Uint32Array.from({ length: malha.indices.length / 3 }, (_, i) => i);
  const em = (z) => girar(corte(vista, malha.indices, todos, z), -modo.giro), topo = em(z1 - 0.1);
  const cores = new Map([...porCor(malha, z1, fil)].filter(([c]) => c !== fil).map(([c, f]) => [c, girar(f, -modo.giro)]));
  const [cx0, cy0, cx1, cy1] = modo.enfeite.caixa;
  const deCada = (onde) => ({ topo: intersecao(topo, onde), cores: new Map([...cores].map(([c, f]) => [c, intersecao(f, onde)]).filter(([, f]) => f.length)) });
  const corDoEnfeite = [...cores].map(([c, f]) => [c, intersecao(f, retangulo(cx0, cy0, cx1, cy1))]).sort((a, b) => area(b[1]) - area(a[1]))[0];
  const esquerda = deCada(retangulo(-LONGE, -LONGE, modo.esquerda, LONGE)), direita = deCada(poligono([...modo.direita.flat(), LONGE, modo.direita.at(-1)[1], LONGE, modo.direita[0][1]]));
  if (!corDoEnfeite || !corDoEnfeite[1].length || !esquerda.topo.length || !direita.topo.length) throw new Error('Este arquivo não é o que o projeto esperava. Traga a cópia de novo.');
  return {
    malha, texto, fonte, medida, modo, variantes: [], avisos: [], fontesFixas: [], filBase: fil, filLetras: modo.corDoNome, letras: true, modelo: null, solto: false, fil,
    esquerda, direita,
    aro: intersecao(subtrair(em((z0 + zAro) / 2), topo), retangulo(-LONGE, -LONGE, modo.aro.ate, LONGE)),
    enfeite: { cor: corDoEnfeite[0], forma: semFuros(corDoEnfeite[1]) },
  };
}

/** Empurra a forma para a direita até ficar a "vao" da outra: quanto andou. */
function encostar(parada, forma, vao) {
  const p = inflar(parada, vao), a = caixa(p), b = caixa(forma);
  let sim = a.x1 - b.x0, nao = a.x0 - b.x1;
  if (!intersecao(p, retangulo(a.x0 - 1, b.y0, a.x1 + 1, b.y1)).length) return sim;
  for (let i = 0; i < 14; i++) { const m = (sim + nao) / 2; if (intersecao(p, unir(mover(forma, m, 0), rastro(forma, m, sim))).length) nao = m; else sim = m; }
  return sim;
}
/** Os lugares por onde a forma passa entre um empurrão e outro (para não pular uma ponta fina). */
const rastro = (forma, de, ate) => unir(...Array.from({ length: 6 }, (_, i) => mover(forma, de + ((ate - de) * i) / 5, 0)));

/** O enfeite pousa no nome, perto do meio e onde ele fica mais baixo (fora do acento): { x, y } do pé dele. */
function pousar(enfeite, branco) {
  const n = caixa(branco), e = caixa(enfeite), alvo = inflar(branco, 0.1), meio = (n.x0 + n.x1) / 2;
  let melhor = null;
  for (let k = -4; k <= 4; k++) {
    const x = meio + k * Math.min(1.5, n.largura / 20) - (e.x0 + e.x1) / 2;
    let livre = n.y1 + 1 - e.y0, bate = n.y0 - e.y0;
    // desce em passos: o primeiro toque vale (não atravessa o acento)
    for (let y = livre; y > bate; y -= 0.5) { if (intersecao(mover(enfeite, x, y), alvo).length) { bate = y; break; } livre = y; }
    for (let i = 0; i < 6; i++) { const m = (livre + bate) / 2; if (intersecao(mover(enfeite, x, m), alvo).length) bate = m; else livre = m; }
    const nota = livre + Math.abs(k) * 0.35;
    if (!melhor || nota < melhor.nota) melhor = { x, y: livre, nota };
  }
  return melhor;
}

/** A régua de x0 a x1: a faixa inteira e o miolo colorido, sem os risquinhos. */
function regua(r, x0, x1) {
  const riscos = [];
  for (let k = Math.ceil((x0 - r.inicio) / r.passo), x; (x = r.inicio + k * r.passo) < x1 - r.passo / 2; k++) riscos.push(retangulo(x - r.largura / 2, r.miolo[1] - r.fundos[((k % 10) + 10) % 10], x + r.largura / 2, r.miolo[1] + 0.01));
  const miolo = retangulo(x0, r.miolo[0], x1, r.miolo[1]);
  return { faixa: retangulo(x0, r.y[0], x1, r.y[1]), miolo: riscos.length ? subtrair(miolo, unir(...riscos)) : miolo };
}

/** Recebe e devolve o mesmo que o personalizar do trocar.js. */
export function personalizar(pronto, receita, fontes) {
  const { malha, modo, medida, fil } = pronto, texto = String(receita.texto || '').replace(/\s+/g, ' ').trim(), avisos = [];
  const id = fontes.has(receita.fonte) ? receita.fonte : pronto.fonte, fonte = fontes.get(id);
  if (!texto) throw new Error('Escreva o nome.');
  if (!fonte) throw new Error('A fonte deste arquivo não carregou. Confira a internet e tente de novo.');
  const nomeFonte = fonte.nomeNoApp || fichaDaFonte(id).nome, { faltam } = letrasDaFonte(fonte, texto);
  if (faltam.length) avisos.push(`A fonte ${nomeFonte} não tem: ${faltam.join(' ')}. Escolha outra fonte.`);
  const m1 = id === pronto.fonte ? medida : { ...medida, engrossar: 0 }, pedido = Math.min(TAMANHO.max, Math.max(TAMANHO.min, Number(receita.tamanho) || 100)) / 100;
  const E = pronto.esquerda, D = pronto.direita, r = modo.regua, acima = (f) => intersecao(f, retangulo(-LONGE, r.y[1] + 0.05, LONGE, LONGE));

  /** O nome entre as pontas: { branco, contornado, anda (quanto a ponta direita andou) }. */
  const entre = (s) => {
    const f = escrever(fonte, texto, { altura: m1.altura * s, espacamento: m1.espacamento, engrossar: m1.engrossar * s });
    if (!f.length) throw new Error(`A fonte ${nomeFonte} não tem essas letras.`);
    const c = inflar(f, modo.contorno), x = encostar(acima(E.topo), mover(c, 0, medida.y), VAO), contornado = mover(c, x, medida.y), ponta = acima(D.topo);
    return { branco: mover(f, x, medida.y), contornado, anda: Math.max(encostar(contornado, ponta, VAO), encostar(acima(E.topo), ponta, VAO)) };
  };
  const inicio = Math.min(caixa(E.topo).x0, pronto.aro.length ? caixa(pronto.aro).x0 : LONGE) - modo.folga, comprimento = (n) => caixa(D.topo).x1 + n.anda + modo.folga - inicio;
  let escala = pedido, n = entre(escala);
  for (let i = 0; i < 4 && comprimento(n) > COMPRIDO; i++) {
    const largura = caixa(n.contornado).largura;
    escala *= Math.max(0.05, (largura - (comprimento(n) - COMPRIDO)) / largura) * 0.995;
    if (escala < MENOR) throw new Error(`"${texto}" é comprido demais para este chaveiro. Use um nome mais curto.`);
    n = entre(escala);
  }
  if (escala < pedido - 0.01) avisos.push(`O nome ficou com ${fmt(escala * 100)}% da altura do original, para caber na mesa.`);

  // o enfeite, no meio e em cima do nome
  const e = inflar(pronto.enfeite.forma, modo.enfeite.contorno), pouso = pousar(e, n.branco), enfeite = { topo: mover(e, pouso.x, pouso.y), miolo: mover(pronto.enfeite.forma, pouso.x, pouso.y) };
  // a régua, do caderno até o porta-lápis no lugar novo
  const ponta = { topo: mover(D.topo, n.anda, 0), cores: new Map([...D.cores].map(([c, f]) => [c, mover(f, n.anda, 0)])) }, linha = modo.direita.map(([x, y]) => [x + n.anda, y]);
  const antes = poligono([...linha.flat(), -LONGE, linha.at(-1)[1], -LONGE, linha[0][1]]);
  const noTopo = linha.reduce((x, [, y], i) => { const b = linha[i + 1]; return b && y >= r.miolo[1] && b[1] < r.miolo[1] ? linha[i][0] + ((b[0] - linha[i][0]) * (r.miolo[1] - y)) / (b[1] - y) : x; }, linha.at(-1)[0]);
  const { faixa, miolo } = regua(r, modo.esquerda, noTopo), ate = retangulo(modo.esquerda, r.y[0], linha.at(-1)[0], r.y[1]);
  const resto = intersecao(retangulo(noTopo, r.miolo[0], linha.at(-1)[0], r.miolo[1]), antes);

  const topo = unir(E.topo, ponta.topo, faixa, intersecao(ate, antes), n.contornado, enfeite.topo);
  const cores = new Map(), juntar = (c, f) => { if (f.length) cores.set(c, cores.has(c) ? unir(cores.get(c), f) : f); };
  for (const lado of [E, ponta]) for (const [c, f] of lado.cores) juntar(c, f);
  juntar(r.cor, subtrair(unir(miolo, resto), unir(n.contornado, enfeite.topo)));
  juntar(pronto.enfeite.cor, enfeite.miolo);
  const branco = subtrair(n.branco, enfeite.topo);
  const pintado = unir(branco, ...cores.values());
  let fundo = inflar(topo, modo.folga);
  if (pronto.aro.length) fundo = unir(fundo, pronto.aro);
  fundo = unir(fundo, ligar(fundo, { largura: 3 }));
  const furinhos = separar(subtrair(semFuros(fundo), fundo)).filter((f) => area(f) < 1.5); // buraquinho que a impressora não faz
  if (furinhos.length) fundo = unir(fundo, ...furinhos);
  if (partesFinas(branco, TRACO_MINIMO).length) avisos.push(`Há traços com menos de ${fmt(TRACO_MINIMO)} mm: podem falhar na impressão.`);

  // as cores: as do arquivo, ou as mais parecidas do AMS
  const ams = receita.ams, [z0, zAro, z1] = modo.z;
  const trocar = (c) => {
    if (!ams) return c;
    const alvo = ((malha.filamentos[c - 1] || {}).cor || '#888888').slice(0, 7), d = ams.filamentos.map((f, i) => (i + 1 === ams.corBase ? Infinity : distanciaDasCores(f.cor.slice(0, 7), alvo)));
    return d.indexOf(Math.min(...d)) + 1;
  };
  const camadas = [
    { nome: 'Fundo', f: fundo, z: [0, z0], cor: ams ? ams.corBase : fil },
    { nome: 'Argola', f: subtrair(pronto.aro, topo), z: [z0, zAro], cor: ams ? ams.corBase : fil },
    { nome: 'Contorno', f: subtrair(topo, pintado), z: [z0, z1], cor: ams ? ams.corBase : fil },
    { nome: 'Nome', f: branco, z: [z0, z1], cor: ams ? ams.corLetras : modo.corDoNome },
    ...[...cores].sort((a, b) => a[0] - b[0]).map(([c, f]) => ({ nome: c === r.cor ? 'Régua e enfeites' : `Enfeites ${c}`, f: subtrair(f, branco), z: [z0, z1], cor: trocar(c) })),
  ].filter((q) => q.f.length);

  const virar = (f) => girar(f, modo.giro), t = caixa(virar(fundo)), d = [IMPRESSORA.mesaX / 2 - (t.x0 + t.x1) / 2, IMPRESSORA.mesaY / 2 - (t.y0 + t.y1) / 2];
  const [{ parte }] = todasAsPartes(malha), itens = camadas.map((q) => {
    const m = novaMontagem();
    extrudar(m, poligonosParaExtrudar(mover(virar(q.f), ...d)), ...q.z);
    return { io: 0, parte: { ...parte, nome: q.nome, extrusora: q.cor }, retalho: retalhoNovo({ V: m.pos.final(), T: m.tri.final() }) };
  });
  const nova = montar(ams ? { ...malha, filamentos: ams.filamentos } : malha, 'cima', itens);
  Object.assign(nova.objetos[0], { nome: texto, extrusora: camadas[0].cor });
  return { malha: nova, avisos, medidas: { largura: t.largura, altura: t.altura, espessura: z1 }, escala, forma: branco, texto, objeto: 0, anda: n.anda };
}
