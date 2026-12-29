// A letra grande com o nome (4.11d): a inicial muda junto com o nome, então a peça inteira é
// desenhada de novo, com as medidas do arquivo. São dois jeitos:
//
//   o nome por cima, com contorno e argola       (camadas)
//   o nome vazado na letra, com o furo do lado   (vazado)
//
// modo: { tipo: 'inicial', giro, letra: { fonte, altura, x, y }, camadas: [{ nome, z0, z1, borda?,
//         letra?, filamento }], nome?: { giro, dx, dy, largura }, argola?: { r, R }, vazado?: { margem,
//         furo, longe } }
//   giro: o da letra grande no arquivo; x, y: o meio e o pé dela, desentortada; camadas: letra = leva a
//   letra grande e a argola, borda = leva o contorno do nome a tantos mm; nome: giro (a mais que o da
//   letra), distância do meio da letra e largura do original; furo: raio; longe: quanto ele fica da beirada.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { IMPRESSORA } from '../config.js';
import { area, caixa, circulo, girar, inflar, intersecao, mover, partesFinas, poligonos, poligonosParaExtrudar, retangulo, separar, subtrair, unir, ESCALA, TRACO_MINIMO } from '../base/formas2d.js';
import { letrasDaFonte, fichaDaFonte } from '../base/fontes.js';
import { novaMontagem, extrudar } from '../base/extrudar.js';
import { ligar } from '../base/ligar.js';
import { todasAsPartes } from '../base/projeto.js';
import { distanciaDasCores } from '../base/nomes-das-cores.js';
import { escrever } from './fonte-parecida.js';
import { montar, retalhoNovo } from './retalho.js';
import { TAMANHO } from './medidas.js';

const fmt = (x) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const MAIS_LARGO = 1.35; // o nome por cima passa no máximo isto da largura do original
const PONTE = 0.9; // mm: o que segura o miolo de uma letra vazada
const MENOR = 0.3;
const GRADE = 0.4; // mm: a malha da busca do lugar do nome vazado

export function preparar(malha, { texto, fonte, medida, modo }) {
  const alto = modo.camadas.at(-1).filamento;
  return { malha, texto, fonte, medida, variantes: [], avisos: [], fontesFixas: [modo.letra.fonte], filBase: modo.camadas[0].filamento, filLetras: modo.vazado ? null : alto, letras: true, umaCor: !!modo.vazado, modelo: null, solto: false };
}

/** A primeira letra (ou número) do nome, sem acento. */
export const inicialDe = (texto) => ((/[\p{L}\p{N}]/u.exec(texto.normalize('NFD')) || [''])[0]).toLocaleUpperCase('pt-BR');

/** Onde a argola entra na letra: vem pela diagonal do canto e para com o furo ainda inteiro. */
function comArgola(letra, nome, { r, R }) {
  const c = caixa(letra), longe = nome.length ? inflar(nome, 0.8) : [];
  let melhor = null;
  for (const [k, [sx, sy]] of [[-1, 1], [1, 1], [0, 1], [-1, 0], [1, 0]].entries()) {
    const de = { x: sx < 0 ? c.x0 : sx > 0 ? c.x1 : (c.x0 + c.x1) / 2, y: sy ? c.y1 : (c.y0 + c.y1) / 2 }, n = Math.hypot(sx, sy);
    for (let t = -R; t < c.altura / 2; t += 0.25) {
      const x = de.x - (sx / n) * t, y = de.y - (sy / n) * t, aro = circulo(x, y, R);
      if (area(intersecao(aro, letra)) < 0.24 * Math.PI * R * R) continue;
      const livre = !longe.length || area(intersecao(aro, longe)) < 0.01, nota = (livre ? 0 : 100) + k * 4 + Math.max(0, t);
      if (!melhor || nota < melhor.nota) melhor = { x, y, nota };
      break;
    }
  }
  const { x, y } = melhor || { x: c.x0, y: c.y1 }, junta = unir(letra, circulo(x, y, R));
  // o canto entre a argola e a letra é preenchido, para não quebrar na mão
  const cheia = intersecao(inflar(inflar(junta, 4), -4), circulo(x, y, R + 4));
  return { forma: subtrair(unir(junta, longe.length ? subtrair(cheia, longe) : cheia), circulo(x, y, r)), furo: circulo(x, y, r) };
}

/** Pontes nos miolos fechados (o "o", o "a"…): sem elas o miolo cai quando o nome atravessa a peça. */
export function pontes(forma) {
  const barras = [];
  for (const { fora, furos } of poligonos(forma)) for (const furo of furos) {
    const lado = (p, k) => { let a = Infinity, b = -Infinity; for (let i = k; i < p.length; i += 2) { a = Math.min(a, p[i]); b = Math.max(b, p[i]); } return [a, b]; };
    const [a, b] = lado(furo, 0), [y0, y1] = lado(fora, 1), x = (a + b) / 2;
    if ((b - a) * (lado(furo, 1)[1] - lado(furo, 1)[0]) > 0.05) barras.push(retangulo(x - PONTE / 2, y0 - 0.1, x + PONTE / 2, y1 + 0.1));
  }
  return barras.length ? subtrair(forma, unir(...barras)) : forma;
}

/** Os lugares da forma em que cabe um retângulo w × h, deitado: [{ x, y }] (o meio de cada um). */
function ondeCabe(g, w, h) {
  const lista = [], nw = Math.ceil(w / GRADE), nh = Math.ceil(h / GRADE);
  let faixa = [];
  const fechar = () => { if (faixa.length) lista.push(faixa[faixa.length >> 1]); faixa = []; };
  for (let j = nh - 1; j < g.ny; j++) {
    let run = 0, melhor = 0, fim = 0;
    for (let i = 0; i < g.nx; i++) { run = g.alto[j * g.nx + i] >= nh ? run + 1 : 0; if (run > melhor) { melhor = run; fim = i; } }
    if (melhor >= nw) faixa.push({ x: g.x0 + (fim + 1 - melhor / 2) * GRADE, y: g.y0 + (j + 1 - nh / 2) * GRADE }); else fechar();
  }
  fechar();
  return lista;
}

/** A forma em quadradinhos: alto = quantos seguidos, para baixo, estão dentro dela. */
function emGrade(forma) {
  const c = caixa(forma), nx = Math.ceil(c.largura / GRADE), ny = Math.ceil(c.altura / GRADE), alto = new Uint16Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    const y = (c.y0 + (j + 0.5) * GRADE) * ESCALA, xs = [];
    for (const p of forma) for (let i = 0, k = p.length - 1; i < p.length; k = i++) {
      const a = p[k], b = p[i];
      if ((a.y > y) !== (b.y > y)) xs.push((a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y)) / ESCALA);
    }
    xs.sort((a, b) => a - b);
    for (let q = 0; q + 1 < xs.length; q += 2) {
      const i1 = Math.min(nx - 1, Math.floor((xs[q + 1] - c.x0) / GRADE - 0.5));
      for (let i = Math.max(0, Math.ceil((xs[q] - c.x0) / GRADE - 0.5)); i <= i1; i++) alto[j * nx + i] = (j ? alto[(j - 1) * nx + i] : 0) + 1;
    }
  }
  return { nx, ny, alto, x0: c.x0, y0: c.y0 };
}

/** O maior nome que cabe na letra: { escala, giro, x, y } (x, y no quadro girado), ou null. Em pé de preferência, como no arquivo. */
function lugarDoVazado(livre, { largura, altura }, pedido) {
  if (!livre.length) return null;
  let melhor = null;
  for (const giro of [90, 0, 75, 60, 45, 30, 15, -75, -60, -45, -30, -15]) {
    const g = emGrade(girar(livre, -giro)), gosto = giro === 90 ? 1 : giro === 0 ? 0.9 : 0.75;
    let a = 0, b = pedido, lugares = ondeCabe(g, largura * b, altura * b);
    if (lugares.length) a = b; else {
      if (melhor && b * gosto <= melhor.nota) continue;
      for (let i = 0; i < 8; i++) { const m = (a + b) / 2, l = ondeCabe(g, largura * m, altura * m); if (l.length) { a = m; lugares = l; } else b = m; }
    }
    if (!a || (melhor && a * gosto <= melhor.nota)) continue;
    // empate: o mais à esquerda da letra
    const t = (giro * Math.PI) / 180, [lugar] = lugares.sort((p, q) => (p.x - q.x) * Math.cos(t) - (p.y - q.y) * Math.sin(t));
    melhor = { nota: a * gosto, escala: a, giro, ...lugar };
  }
  return melhor;
}

/** O furo do chaveiro, em cima e à esquerda, com material em volta: { x, y } ou null. */
function lugarDoFuro(letra, { furo, longe, margem }) {
  const c = caixa(letra), emCima = retangulo(c.x0 - 1, c.y1 - 0.42 * c.altura, c.x1 + 1, c.y1 + 1);
  for (let folga = longe; folga >= margem - 1e-6; folga -= 0.5) {
    const onde = intersecao(inflar(letra, -(furo + folga)), emCima);
    let m = null;
    for (const p of onde) for (const q of p) { const x = q.x / ESCALA, y = q.y / ESCALA, nota = 0.5 * (x - c.x0) + (c.y1 - y); if (!m || nota < m.nota) m = { x, y, nota }; }
    if (m) return m;
  }
  return null;
}

/** As cores do AMS: a letra e o nome são os escolhidos; o contorno, o mais parecido que não suma no nome. */
function filamentos(malha, camadas, ams) {
  if (!ams) return camadas.map((c) => c.filamento);
  return camadas.map((c, i) => {
    if (!i) return ams.corBase;
    if (i === camadas.length - 1) return ams.corLetras;
    const { cor } = malha.filamentos[c.filamento - 1] || {}, d = ams.filamentos.map((f, k) => (k + 1 === ams.corLetras ? Infinity : distanciaDasCores(f.cor.slice(0, 7), (cor || '#888888').slice(0, 7))));
    return d.indexOf(Math.min(...d)) + 1;
  });
}

/** Recebe e devolve o mesmo que o personalizar do trocar.js. */
export function personalizar(pronto, receita, fontes) {
  const { malha, modo, medida } = pronto, texto = String(receita.texto || '').replace(/\s+/g, ' ').trim();
  const id = fontes.has(receita.fonte) ? receita.fonte : pronto.fonte, fonte = fontes.get(id), daLetra = fontes.get(modo.letra.fonte), avisos = [];
  if (!texto) throw new Error('Escreva o nome.');
  if (!fonte || !daLetra) throw new Error('A fonte deste arquivo não carregou. Confira a internet e tente de novo.');
  const inicial = inicialDe(texto), nomeFonte = fonte.nomeNoApp || fichaDaFonte(id).nome, { faltam } = letrasDaFonte(fonte, texto);
  if (faltam.length) avisos.push(`A fonte ${nomeFonte} não tem: ${faltam.join(' ')}. Escolha outra fonte.`);
  if (!inicial || letrasDaFonte(daLetra, inicial).faltam.length) throw new Error('O nome precisa começar com uma letra.');
  const pedido = Math.min(TAMANHO.max, Math.max(TAMANHO.min, Number(receita.tamanho) || 100)) / 100;
  const m1 = id === pronto.fonte ? medida : { altura: medida.altura, espacamento: 0, engrossar: 0 };
  const nomeEm = (s) => escrever(fonte, texto, { altura: m1.altura * s, espacamento: m1.espacamento * s, engrossar: m1.engrossar * s });
  // a letra grande, no quadro dela
  const crua = escrever(daLetra, inicial, { altura: modo.letra.altura }), c = caixa(crua);
  let letra = mover(crua, modo.letra.x - (c.x0 + c.x1) / 2, modo.letra.y), nome, escala, naoCoube = false;
  const cx = modo.letra.x, cy = modo.letra.y + modo.letra.altura / 2, inteiro = caixa(nomeEm(1));
  if (!inteiro) throw new Error(`A fonte ${nomeFonte} não tem essas letras.`);
  let formas;
  if (modo.vazado) {
    const { margem, furo: r } = modo.vazado, f = lugarDoFuro(letra, modo.vazado), furo = f ? circulo(f.x, f.y, r) : [];
    if (!f) avisos.push('Não achei lugar para o furo do chaveiro nesta letra.');
    const l = lugarDoVazado(subtrair(inflar(letra, -margem), f ? circulo(f.x, f.y, r + margem) : []), inteiro, pedido);
    escala = l ? l.escala : 0;
    naoCoube = escala < MENOR;
    if (naoCoube) throw new Error(`"${texto}" não cabe na letra ${inicial}. Use um nome mais curto, só o primeiro.`);
    const n = pontes(nomeEm(escala)), k = caixa(n);
    nome = girar(mover(n, l.x - (k.x0 + k.x1) / 2, l.y - (k.y0 + k.y1) / 2), l.giro);
    letra = subtrair(letra, unir(nome, furo));
    if (separar(letra).filter((p) => area(p) > 0.05).length > 1) avisos.push('Um pedacinho da letra ficou solto: escolha outra fonte.');
    formas = [letra];
  } else {
    const { giro, dx, dy, largura } = modo.nome;
    escala = Math.min(pedido, (largura * MAIS_LARGO * Math.max(1, pedido)) / inteiro.largura);
    const n = nomeEm(escala), k = caixa(n);
    nome = mover(girar(mover(n, -(k.x0 + k.x1) / 2, (-m1.altura * escala) / 2), giro), cx + dx, cy + dy);
    const emVolta = inflar(nome, Math.max(...modo.camadas.map((q) => q.borda || 0)));
    const aro = modo.argola ? comArgola(letra, emVolta, modo.argola) : { forma: letra, furo: [] };
    formas = modo.camadas.map((q) => {
      let f = q.letra ? unir(aro.forma, inflar(nome, q.borda)) : q.borda ? inflar(nome, q.borda) : nome;
      if (q.letra) { f = subtrair(f, aro.furo); f = unir(f, ligar(f, { largura: 4 })); }
      return f;
    });
  }
  if (escala < pedido - 0.01) avisos.push(`O nome ficou com ${fmt(escala * 100)}% da altura do original, para caber.`);
  if (partesFinas(nome, TRACO_MINIMO).length) avisos.push(modo.vazado ? `Há vãos com menos de ${fmt(TRACO_MINIMO)} mm: podem fechar na impressão.` : `Há traços com menos de ${fmt(TRACO_MINIMO)} mm: podem falhar na impressão.`);

  // no meio da mesa, virada como no arquivo
  formas = formas.map((f) => girar(f, modo.giro));
  const t = caixa(formas[0]), d = [IMPRESSORA.mesaX / 2 - (t.x0 + t.x1) / 2, IMPRESSORA.mesaY / 2 - (t.y0 + t.y1) / 2], fil = filamentos(malha, modo.camadas, receita.ams);
  const { parte } = todasAsPartes(malha)[0], itens = modo.camadas.map((q, i) => {
    const m = novaMontagem();
    extrudar(m, poligonosParaExtrudar(mover(formas[i], ...d)), q.z0, q.z1);
    return { io: 0, parte: { ...parte, nome: q.nome, extrusora: fil[i] }, retalho: retalhoNovo({ V: m.pos.final(), T: m.tri.final() }) };
  });
  const nova = montar(receita.ams ? { ...malha, filamentos: receita.ams.filamentos } : malha, 'cima', itens);
  Object.assign(nova.objetos[0], { nome: texto, extrusora: fil[0] });
  const medidas = { largura: t.largura, altura: t.altura, espessura: modo.camadas.at(-1).z1 };
  if (Math.max(t.largura, t.altura) > IMPRESSORA.mesaX - 6) avisos.push('A peça ficou maior que a mesa da A1.');
  return { malha: nova, avisos, medidas, escala, forma: nome, texto, objeto: 0 };
}
