// Chaveiro com nome (Balcão, etapas 4.1a e 4.1b).
//
// Receita (só números e textos; o mesmo chaveiro sai igual de novo):
//   { texto, fonte, medida: 'altura'|'largura', altura, largura, espacamento,
//     borda, base, relevo, furo: 'esquerda'|'direita'|'cima'|'meio'|'cordao'|'dentro'|'cantos'|'nenhum',
//     diametroFuro, anel, filBase, filLetras,
//     estilo: 'relevo'|'embutido'|'mesa', engrossar, espessuraMesa,
//     enfeite, posEnfeite: 'depois'|'antes'|'lados'|'pingo', tamanhoEnfeite, filEnfeite, filMiolo,
//     pingente, qtdPingente, tamanhoPingente, furoPingente, filPingente, filMioloPingente,
//     texto2, tamanhoLinha2, formato, aro, larguraAro, filAro, contorno, filDetalhe,
//     jeitoAro, recuoAro, fonte2, fontesPalavras, fontesNomes, macia, mioloAberto, brilho }
//
// Extras (4.3c): segunda linha (menor, centrada embaixo do nome; data ou sobrenome),
// formato da base (contorno do nome, cápsula, oval, osso…, em js/balcao/contornos.js, sempre
// cobrindo o contorno), jeito do contorno (4.6c: liso, fofo, duplo, sombra ou costura) e borda em outra cor (um aro na volta de fora da base, em relevo
// como as letras, ou rente no estilo embutido). O nome de mesa não usa nada disso.
//
// Acabamento (4.7a, js/balcao/acabamento.js): beirada macia, miolo das letras aberto e brilho.
//
// Moldura (4.11h, js/balcao/moldura.js): a borda colorida também pode ser um filete ou a base
// inteira, com uma janela para o nome e o enfeite afundado. Receitas prontas em modelos.js.
//
// Enfeites (4.3b): uma forma de js/balcao/enfeites.js presa no chaveiro, antes ou depois do
// nome ou no lugar do pingo do "i" e do "j", na altura das letras e com cor própria (e o
// miolo em outra cor, se quiser). A base cresce em volta dele também. O pingente solto sai
// como outro objeto (receitaDoPingente + gerarPingente), para pendurar na argola.
//
// Estilos (4.1b): "relevo" (letras acima da base, o padrão), "embutido" (as letras ficam
// rentes, num rebaixo da base: topo liso) e "mesa" (nome de mesa: as letras em pé, sobre
// um trilho, numa base deitada; sem furo).
//
// Como sai:
//   1. o nome vira contornos (a fonte escolhida), com as letras que se tocam unidas;
//   2. a base é o contorno em volta das letras (borda), cheia por dentro (o miolo do
//      "o" fica na base); pingos e acentos ficam presos nela. Se o nome tem espaço e a
//      base ficaria em dois pedaços, entra uma barrinha por trás das letras;
//   3. a argola é uma aba redonda com furo, colada na ponta da base (ou um furo para
//      cordão dentro da base), com parede de pelo menos 1,2 mm;
//   4. a base sobe de 0 até "base" mm e as letras, de "base" até "base + relevo" mm:
//      duas partes do mesmo objeto, cada uma com o seu filamento (na A1, uma troca de
//      cor só, quando começam as letras).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import {
  textoEmForma, inflar, semFuros, unir, subtrair, intersecao, retangulo, circulo, capsula,
  caixa, mover, pecasSoltas, area, tocaCirculo, partesFinas, separar, poligonosParaExtrudar, pontoMaisBaixo,
  alturaMaiusculaDaFonte,
} from '../base/formas2d.js';
import { novaMontagem, extrudar } from '../base/extrudar.js';
import { criarMalha } from '../base/malha.js';
import { IDENTIDADE } from '../base/projeto.js';
import {
  CHAVEIRO_PADRAO, LIMITES, MAX_LETRAS, PAREDE, SLOTS, TRACO_MINIMO, FUNDO_MINIMO, FUNDO_MESA, POSICOES_ENFEITE,
} from './padroes.js';
import { fichaDaFonte, letrasDaFonte } from '../base/fontes.js';
import { limparCores } from './cores-dos-nomes.js';
import { limparFontes } from './fontes-dos-nomes.js';
import { FUROS as LISTA_DE_FUROS, JEITOS_DO_NOME, limparVisuais } from './visual-dos-nomes.js';
import { ehEnfeite, desenharEnfeite, nomeDoEnfeite } from './enfeites.js';
import { extrudarMacio, raioMacio, RAIO_BASE, miolosAbertos, brilhoDasLetras } from './acabamento.js';
import { enfeitarPingos } from './pingos.js';
import { LETRA_A_LETRA, arrumarLetras } from './jeitos-do-nome.js';
import { FONTE_VERSO, desenharVerso, chaoComVerso } from './verso.js';
import { FORMATOS, JEITOS, formaDaBase, prepararContorno, acabarContorno, longeDoFuro, alturaDoDetalhe, nomeDoDetalhe, orelhaDaBase } from './contornos.js';
import { JEITOS_ARO, FUNDO_AFUNDADO, ehJanela, ehLinha, recuoDaBorda, margemDaJanela, fazerJanela, bordaMinima, filete, furosDosCantos, furoDentro } from './moldura.js';

/** Erro com texto para o Yuri. */
export class ErroChaveiro extends Error {}

const fmt = (x) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const FUROS = LISTA_DE_FUROS.map((f) => f.id);
const ESTILOS = ['relevo', 'embutido', 'mesa'];

/** Receita completa e dentro dos limites (campos que faltam = padrão). */
export function normalizar(p = {}) {
  const r = { ...CHAVEIRO_PADRAO };
  if (typeof p.texto === 'string') r.texto = p.texto.replace(/[\r\n\t]+/g, ' ').slice(0, MAX_LETRAS);
  if (typeof p.texto2 === 'string') r.texto2 = p.texto2.replace(/[\r\n\t]+/g, ' ').slice(0, MAX_LETRAS);
  if (p.fonte) r.fonte = fichaDaFonte(p.fonte).id;
  if (p.fonte2 && fichaDaFonte(p.fonte2).id === p.fonte2) r.fonte2 = p.fonte2;
  r.fontesPalavras = limparFontes(p.fontesPalavras, { formato: /^texto2?:\d+$/ });
  r.fontesNomes = limparFontes(p.fontesNomes);
  r.coresNomes = limparCores(p.coresNomes);
  r.visuaisNomes = limparVisuais(p.visuaisNomes);
  r.placasPorCor = p.placasPorCor !== false;
  r.separarAlturas = p.separarAlturas === true;
  r.travados = Array.isArray(p.travados) ? p.travados.filter((k) => typeof k === 'string').slice(0, 80) : [];
  if (JEITOS_DO_NOME.some((j) => j.id === p.jeitoNome)) r.jeitoNome = p.jeitoNome;
  if (typeof p.verso === 'string') r.verso = p.verso.replace(/\s+/g, ' ').slice(0, 60);
  if (Number(p.maximo) > 0) r.maximo = Math.min(240, Math.max(20, Number(p.maximo)));
  if (p.medida === 'largura' || p.medida === 'altura') r.medida = p.medida;
  for (const [k, [lo, hi]] of Object.entries(LIMITES)) {
    const v = Number(p[k]);
    if (p[k] != null && p[k] !== '' && Number.isFinite(v)) r[k] = Math.min(hi, Math.max(lo, v));
  }
  if (FUROS.includes(p.furo)) r.furo = p.furo;
  if (ESTILOS.includes(p.estilo)) r.estilo = p.estilo;
  for (const k of ['engrossar', 'aro', 'macia', 'mioloAberto', 'brilho']) if (p[k] != null) r[k] = p[k] === true || p[k] === 'sim';
  if (FORMATOS.some((f) => f.id === p.formato)) r.formato = p.formato;
  if (JEITOS.some((j) => j.id === p.contorno)) r.contorno = p.contorno;
  if (JEITOS_ARO.includes(p.jeitoAro)) r.jeitoAro = p.jeitoAro;
  for (const k of ['filBase', 'filLetras', 'filEnfeite', 'filMiolo', 'filPingente', 'filMioloPingente', 'filAro', 'filDetalhe']) {
    const v = Math.round(Number(p[k]));
    if (v >= 1 && v <= SLOTS.length) r[k] = v;
  }
  if (p.enfeite === 'nenhum' || ehEnfeite(p.enfeite)) r.enfeite = p.enfeite;
  if (POSICOES_ENFEITE.includes(p.posEnfeite)) r.posEnfeite = p.posEnfeite;
  if (p.pingente === 'nenhum' || ehEnfeite(p.pingente)) r.pingente = p.pingente;
  if (p.furoPingente === 'meio' || p.furoPingente === 'ponta') r.furoPingente = p.furoPingente;
  r.qtdPingente = Math.round(r.qtdPingente);
  return r;
}

const palavrasDe = (texto) => texto.trim().split(/\s+/).filter(Boolean);
/** A fonte de uma palavra: a dela, a da segunda linha ou a do nome. */
const fonteDaPalavra = (p, campo, i) => p.fontesPalavras[`${campo}:${i}`] || (campo === 'texto2' && p.fonte2) || p.fonte;

/**
 * Nome composto empilhado: "Maria Clara" vira duas linhas do mesmo tamanho (com três palavras ou
 * mais, a divisão que deixa as linhas mais parecidas). Quem já tem segunda linha fica como está.
 */
function empilhar(p) {
  const w = palavrasDe(p.texto);
  if (p.jeitoNome !== 'empilhado' || w.length < 2 || p.texto2.trim() || p.estilo === 'mesa') return p;
  const larga = (k) => Math.max(w.slice(0, k).join(' ').length, w.slice(k).join(' ').length);
  let corte = 1;
  for (let k = 2; k < w.length; k++) if (larga(k) < larga(corte)) corte = k;
  const fontesPalavras = Object.fromEntries(Object.entries(p.fontesPalavras).filter(([k]) => k.startsWith('texto:')).map(([k, id]) => { const i = Number(k.slice(6)); return [i < corte ? k : `texto2:${i - corte}`, id]; }));
  return { ...p, texto: w.slice(0, corte).join(' '), texto2: w.slice(corte).join(' '), tamanhoLinha2: 100, fonte2: '', fontesPalavras };
}

/** As fontes que o chaveiro usa (para baixar antes de desenhar). */
export function fontesDoChaveiro(p) {
  p = empilhar(normalizar(p));
  const ids = new Set([p.fonte]);
  for (const campo of p.estilo === 'mesa' ? ['texto'] : ['texto', 'texto2']) palavrasDe(p[campo]).forEach((_, i) => ids.add(fonteDaPalavra(p, campo, i)));
  if (p.verso.trim()) ids.add(FONTE_VERSO);
  return [...ids];
}

/**
 * Uma linha pronta para desenhar: { trechos: [{ id, texto }], faltam: Map id -> letras, coracao }.
 * Palavras seguidas na mesma fonte ficam num trecho só (com uma fonte, a linha inteira). O que
 * a fonte não tem (emoji, coração) sai do texto.
 */
function separarLinha(p, fonteDe, campo) {
  const trechos = [], faltam = new Map();
  let coracao = false;
  const palavras = palavrasDe(p[campo]);
  const ids = palavras.map((_, i) => fonteDaPalavra(p, campo, i));
  const inteira = ids.every((id) => id === ids[0]);
  const pedacos = inteira ? (palavras.length ? [{ id: ids[0], texto: p[campo].trim() }] : []) : [];
  if (!inteira) {
    palavras.forEach((w, i) => {
      if (i && ids[i] === ids[i - 1]) pedacos[pedacos.length - 1].texto += ` ${w}`;
      else pedacos.push({ id: ids[i], texto: w });
    });
  }
  for (const { id, texto } of pedacos) {
    const l = letrasDaFonte(fonteDe(id), texto);
    if (l.faltam.length) faltam.set(id, [...new Set([...(faltam.get(id) || []), ...l.faltam])]);
    coracao ||= l.coracao;
    if (l.texto.trim()) trechos.push({ id, texto: l.texto.trim() });
  }
  return { trechos, faltam, coracao };
}

/** Os trechos lado a lado, na mesma linha de base: { forma, glifos } (como textoEmForma). */
function desenharTrechos(trechos, fonteDe, altura, espacamento, pingos = false) {
  if (trechos.length === 1) return textoEmForma(fonteDe(trechos[0].id), trechos[0].texto, { altura, espacamento, pingos });
  const formas = [], glifos = [];
  let x = 0;
  trechos.forEach(({ id, texto }, i) => {
    const fonte = fonteDe(id);
    if (i) {
      const espaco = (fonte.charToGlyph(' ').advanceWidth || fonte.unitsPerEm * 0.25) * (altura / alturaMaiusculaDaFonte(fonte));
      const x1 = x + Math.max(altura * 0.12, espaco + 2 * espacamento);
      glifos.push({ x0: x, x1, tinhaDesenho: false, letra: ' ' });
      x = x1;
    }
    const t = textoEmForma(fonte, texto, { altura, espacamento, pingos });
    if (t.forma.length) formas.push(mover(t.forma, x, 0));
    for (const g of t.glifos) glifos.push({ ...g, x0: g.x0 + x, x1: g.x1 + x, ...(g.forma ? { forma: mover(g.forma, x, 0) } : {}) });
    if (t.glifos.length) x += t.glifos[t.glifos.length - 1].x1;
  });
  return { forma: formas.length ? unir(...formas) : [], glifos };
}

/**
 * O desenho plano do chaveiro (mm, sem a altura): { letras, base, furo, avisos }.
 * fontes: a fonte já lida (opentype.js), ou um Map id -> fonte com as de fontesDoChaveiro.
 */
export function desenhar(p, fontes) {
  p = empilhar(normalizar(p));
  if (!p.texto.trim()) throw new ErroChaveiro('Digite o nome do chaveiro.');
  const fonteDe = (id) => {
    const f = fontes instanceof Map ? fontes.get(id) : fontes;
    if (!f) throw new ErroChaveiro(`A fonte ${fichaDaFonte(id).nome} ainda não foi lida.`);
    return f;
  };
  // o que a fonte não tem (emoji, ♥) sai do nome, com aviso
  const l1 = separarLinha(p, fonteDe, 'texto'), l2 = separarLinha(p.estilo === 'mesa' ? { ...p, texto2: '' } : p, fonteDe, 'texto2');
  const faltam = new Map(l1.faltam);
  for (const [id, letras] of l2.faltam) faltam.set(id, [...new Set([...(faltam.get(id) || []), ...letras])]);
  const dica = (l1.coracao || l2.coracao) && p.enfeite !== 'coracao' ? ' Para pôr um coração, escolha o enfeite "Coração".' : '';
  if (!l1.trechos.length) {
    const [id, letras] = [...l1.faltam][0];
    throw new ErroChaveiro(`A fonte ${fichaDaFonte(id).nome} não tem ${letras.length > 1 ? 'nenhuma dessas letras' : 'essa letra'}: ${letras.join(' ')}. Escreva o nome com letras.${dica}`);
  }
  const linhas = { nome: l1.trechos, segunda: l2.trechos, fonteDe };
  let alturaLetra = p.altura;
  let d = desenharComAltura(p, linhas, alturaLetra);
  const passou = p.maximo > 0 && p.medida !== 'largura' && caixa(d.base).largura > p.maximo, largura = passou ? p.maximo : p.largura;
  if (p.medida === 'largura' || passou) {
    // a borda e a argola não crescem com o nome: acerta a altura das letras em duas voltas
    for (let i = 0; i < 3; i++) {
      const cl = caixa(d.letras), cb = caixa(d.base);
      const extras = cb.largura - cl.largura;
      const alvo = largura - extras;
      if (alvo <= 1) { d.avisos.push(`Com essa borda${p.estilo === 'mesa' ? '' : ' e essa argola'} não fica com menos de ${fmt(extras + 5)} mm.`); break; }
      const nova = Math.min(LIMITES.altura[1], Math.max(LIMITES.altura[0], (alturaLetra * alvo) / cl.largura));
      if (Math.abs(nova - alturaLetra) < 0.005) break;
      alturaLetra = nova;
      d = desenharComAltura(p, linhas, alturaLetra);
    }
  }
  d.avisos.unshift(...[...faltam].map(([id, letras]) => `A fonte ${fichaDaFonte(id).nome} não tem: ${letras.join(' ')}. Ficou fora do chaveiro.${dica}`));
  d.alturaLetra = alturaLetra;
  return d;
}

function desenharComAltura(p, linhas, alturaLetra) {
  const avisos = [], porLetra = LETRA_A_LETRA.has(p.jeitoNome) && p.estilo !== 'mesa';
  if (porLetra && p.posEnfeite === 'pingo') p = { ...p, posEnfeite: 'depois' }; // (o pingo saiu do lugar)
  let texto = desenharTrechos(linhas.nome, linhas.fonteDe, alturaLetra, p.espacamento, porLetra || (p.enfeite !== 'nenhum' && p.posEnfeite === 'pingo'));
  if (porLetra) texto = arrumarLetras(p.jeitoNome, texto, alturaLetra);
  const { glifos } = texto, pontas = p.jeitoNome === 'arco' ? texto.pontas : null;
  let letras = texto.forma;
  if (!letras.length) throw new ErroChaveiro(`A fonte ${fichaDaFonte(linhas.nome[0].id).nome} não tem essas letras.`);
  // segunda linha (4.3c): menor, centrada embaixo da primeira
  const duasLinhas = linhas.segunda.length > 0;
  if (duasLinhas) {
    const linha2 = segundaLinha(p, linhas, letras, alturaLetra);
    if (linha2) letras = unir(letras, linha2);
    else avisos.push(`A fonte ${fichaDaFonte(linhas.segunda[0].id).nome} não tem as letras da segunda linha.`);
  }

  // traços finos para o bico de 0,4 mm: avisa ou engrossa só eles
  const finas = partesFinas(letras, TRACO_MINIMO);
  let engrossados = 0;
  if (finas.length) {
    if (p.engrossar) {
      letras = unir(letras, inflar(finas, TRACO_MINIMO / 2));
      engrossados = pecasSoltas(finas);
    } else {
      avisos.push(`Algumas partes das letras têm menos de ${fmt(TRACO_MINIMO)} mm e podem sair falhadas com o bico de 0,4 mm: aumente o tamanho, troque a fonte ou marque "Engrossar traços finos".`);
    }
  }
  // enfeite preso (4.3b)
  const janela = ehJanela(p);
  let enfeite = null, miolo = null, noPingo = false, nome = letras;
  if (p.enfeite !== 'nenhum') ({ letras, corpo: enfeite, miolo, noPingo } = colocarEnfeite(p, letras, glifos, alturaLetra, avisos, duasLinhas, pontas));
  if (p.estilo === 'mesa') return desenharMesa(p, enfeite ? unir(letras, enfeite) : letras, alturaLetra, avisos, engrossados);
  const conteudo = enfeite ? unir(letras, enfeite) : letras; // tudo o que fica em cima da base
  const cl = caixa(conteudo);
  // com a janela, o enfeite que não é pingo fica do lado de fora dela, afundado na moldura
  const afundado = janela && enfeite && !noPingo;
  if (janela) nome = enfeite && noPingo ? conteudo : letras;

  // jeito do contorno (4.6c): a faixa do duplo e a sombra contam como parte do nome
  const recuo = recuoDaBorda(p), contorno = janela && p.contorno === 'costura' ? 'liso' : p.contorno; // (a costura some debaixo da moldura)
  let { cheio, borda: bordaBase, detalhe: comDetalhe } = prepararContorno(contorno, janela ? nome : conteudo, { borda: p.borda, altura: alturaLetra, recuo });
  let vaoDoNome = null; // a janela
  if (janela) {
    vaoDoNome = fazerJanela(p, cheio);
    if (afundado) vaoDoNome = subtrair(vaoDoNome, inflar(enfeite, PAREDE - 0.05));
    cheio = afundado ? unir(vaoDoNome, enfeite) : vaoDoNome;
    bordaBase = Math.max(PAREDE, p.larguraAro);
  }
  bordaBase = bordaMinima(p, bordaBase);
  // meio das letras (sem as pernas); com duas linhas, o meio do bloco todo
  const meio = pontas && !duasLinhas ? (p.furo === 'direita' ? pontas.dir : pontas.esq) : duasLinhas ? (cl.y0 + Math.min(alturaLetra, cl.y1)) / 2 : (Math.max(0, cl.y0) + Math.min(alturaLetra, cl.y1)) / 2;
  // furo dentro da base: a forma cresce para caber ele também (na etiqueta com orelha, ele mora na orelha)
  const naOrelha = p.formato === 'orelha' && (p.furo === 'dentro' || p.furo === 'esquerda');
  const dentro = p.furo !== 'dentro' || naOrelha ? null : furoDentro(p, cheio, janela && p.formato !== 'contorno' ? (caixa(cheio).y0 + caixa(cheio).y1) / 2 : meio);
  if (dentro) cheio = unir(cheio, dentro.lugar);
  const cc = caixa(cheio);

  // base: contorno em volta das letras, cheio por dentro
  let base = semFuros(inflar(cheio, bordaBase));
  if (pecasSoltas(base) > 1) {
    // nome com espaço (ou letras longe): uma barrinha por trás das letras segura tudo junto
    const centro = alturaLetra / 2;
    const meia = Math.max(1.5, alturaLetra * 0.18);
    base = semFuros(unir(base, retangulo(dentro ? Math.min(cl.x0, cc.x0 + 0.5) : cl.x0, centro - meia, cl.x1, centro + meia)));
    if (duasLinhas && pecasSoltas(base) > 1) {
      // a segunda linha longe da primeira: uma barrinha embaixo dela e outra em pé no meio
      const baixo = caixa(intersecao(conteudo, retangulo(cl.x0 - 1, cl.y0 - 1, cl.x1 + 1, Math.min(0, cl.y1) - 0.01))) || cl;
      const m2 = (baixo.y0 + baixo.y1) / 2, xm = (baixo.x0 + baixo.x1) / 2;
      base = semFuros(unir(base, retangulo(baixo.x0, m2 - meia, baixo.x1, m2 + meia), retangulo(xm - meia, m2, xm + meia, centro)));
    }
    if (pecasSoltas(base) > 1) avisos.push('A base ficou em mais de um pedaço: aproxime as letras ou aumente a borda.');
  }
  // formato da base (4.3c): a forma cobre o contorno, então nada fica para fora
  if (p.formato !== 'contorno') base = semFuros(unir(base, formaDaBase(p.formato, cheio, bordaBase, avisos)));
  const acabado = acabarContorno(contorno, base, { borda: p.borda, recuo });
  base = acabado.base;
  let detalhe = comDetalhe || acabado.detalhe;

  // miolo aberto (4.7a): só o das letras; o anel de base em volta de cada letra continua inteiro
  const buracos = p.mioloAberto ? miolosAbertos(letras) : [];
  if (buracos.length && detalhe) detalhe = subtrair(detalhe, buracos);

  // argola ou furo
  let furo = null, furos = [];
  if (p.furo === 'cantos') {
    furos = furosDosCantos(p, base, inflar(cheio, 0.4)) || [];
    if (!furos.length) avisos.push('Não achei lugar para os quatro furos nos cantos deste formato: use Retângulo, Redondinho ou Ondinhas, ou aumente a borda em volta das letras (nos ajustes finos).');
    [furo = null] = furos;
  } else if (p.furo !== 'nenhum') {
    const rf = p.diametroFuro / 2;
    const R = rf + p.anel;
    const cb = caixa(base);
    if (naOrelha) {
      const o = orelhaDaBase(cc, bordaBase);
      base = unir(base, circulo(o.x, o.y, R)); // furo grande: a orelha engorda
      furo = { x: o.x, y: o.y, r: rf };
    } else if (dentro) furo = { x: dentro.x, y: dentro.y, r: rf };
    else if (p.furo === 'esquerda' || p.furo === 'direita') {
      const esq = p.furo === 'esquerda';
      const faixa = caixa(intersecao(base, retangulo(cb.x0 - 1, meio - R, cb.x1 + 1, meio + R))) || cb;
      const borda = esq ? faixa.x0 : faixa.x1;
      const s = esq ? -1 : 1;
      const c = [borda + s * rf, meio];
      base = unir(base, capsula(c[0], c[1], borda - s * (R + 1), c[1], R));
      furo = { x: c[0], y: c[1], r: rf };
    } else if (p.furo === 'cima' || p.furo === 'meio') {
      const g = glifos.find((x) => x.tinhaDesenho) || glifos[0];
      const xc = p.furo === 'meio' ? (cb.x0 + cb.x1) / 2 : Math.max(cl.x0 + R * 0.5, Math.min(cl.x1 - R * 0.5, (g.x0 + g.x1) / 2));
      const faixa = caixa(intersecao(base, retangulo(xc - R, cb.y0 - 1, xc + R, cb.y1 + 1))) || cb;
      const c = [xc, faixa.y1 + rf];
      base = unir(base, capsula(c[0], c[1], c[0], faixa.y1 - (R + 1), R));
      furo = { x: c[0], y: c[1], r: rf };
    } else if (p.furo === 'cordao') {
      // furo dentro da base, antes da primeira letra: a base cresce em volta dele
      const faixa = caixa(intersecao(cheio, retangulo(cl.x0 - 5, meio - rf - PAREDE, cl.x1 + 5, meio + rf + PAREDE))) || cl;
      const c = [faixa.x0 - PAREDE - rf, meio];
      base = unir(base, circulo(c[0], c[1], rf + p.anel));
      furo = { x: c[0], y: c[1], r: rf };
    }
    if (furo) furos = [furo];
  }
  const semOsFuros = base;
  for (const f of furos) {
    base = subtrair(base, circulo(f.x, f.y, f.r));
    detalhe = longeDoFuro(contorno, detalhe, f.x, f.y, f.r + 0.6);
  }
  if (furos.some((f) => tocaCirculo(conteudo, f.x, f.y, f.r + PAREDE - 0.05))) avisos.push(`O furo ficou a menos de ${fmt(PAREDE)} mm das letras${enfeite ? ' ou do enfeite' : ''}.`);

  // (depois da argola: o pé dela entra na base e taparia o miolo de uma letra grande)
  if (buracos.length) base = subtrair(base, buracos);

  // borda em outra cor (4.3c): a volta de fora da base, longe das letras
  let aro = null;
  if (p.aro) {
    const cheia = semFuros(semOsFuros);
    if (janela) aro = subtrair(buracos.length ? base : cheia, afundado ? unir(vaoDoNome, enfeite) : vaoDoNome);
    else aro = ehLinha(p) ? filete(p, cheia) : subtrair(cheia, inflar(cheia, -p.larguraAro));
    for (const f of furos) aro = subtrair(aro, circulo(f.x, f.y, f.r + 0.05));
    const perto = janela ? [] : inflar(cheio, VAO_ARO);
    if (perto.length && area(intersecao(aro, perto)) > 0.01) {
      aro = subtrair(aro, perto);
      avisos.push(`A borda colorida encosta nas letras${enfeite ? ' ou no enfeite' : ''}: aumente a "Borda em volta das letras" (nos ajustes finos) ou afine a borda colorida.`);
    }
    if (!area(aro)) aro = null;
  }

  // brilho (4.7a): só nas letras do nome (a segunda linha é pequena demais)
  const brilho = p.brilho ? brilhoDasLetras(letras, glifos, alturaLetra) : { forma: [], recuo: Infinity };
  if (p.brilho && brilho.sem) avisos.push(brilho.forma.length ? 'Algumas letras são finas demais para o brilho: aumente o tamanho ou escolha uma fonte mais cheia.' : 'As letras são finas demais para o brilho: aumente o tamanho ou escolha uma fonte cheia (Modak, DynaPuff, Chango).');

  // centro do chaveiro no (0, 0)
  const cb = caixa(base);
  const dx = -(cb.x0 + cb.x1) / 2, dy = -(cb.y0 + cb.y1) / 2;
  return {
    aro: aro ? mover(aro, dx, dy) : null,
    detalhe: detalhe ? mover(detalhe, dx, dy) : null,
    letras: mover(brilho.forma.length ? subtrair(letras, brilho.forma) : letras, dx, dy),
    letrasInteiras: mover(letras, dx, dy), // sem o corte do brilho
    brilho: mover(brilho.forma, dx, dy),
    recuoBrilho: brilho.recuo,
    buracos: mover(buracos, dx, dy),
    base: mover(base, dx, dy),
    enfeite: enfeite ? mover(enfeite, dx, dy) : null,
    miolo: miolo ? mover(miolo, dx, dy) : null,
    furo: furo ? { x: furo.x + dx, y: furo.y + dy, r: furo.r } : null,
    furos: furos.map((f) => ({ x: f.x + dx, y: f.y + dy, r: f.r })),
    janela: vaoDoNome ? mover(vaoDoNome, dx, dy) : null,
    afundado: !!afundado,
    avisos,
    engrossados,
  };
}

/**
 * Põe o enfeite junto do nome: { letras, corpo, miolo }. Depois ou antes do nome, no meio
 * da altura das maiúsculas, com o tamanho em % dela; ou no lugar dos pingos do "i" e do
 * "j" (o pingo sai e o enfeite fica logo acima da haste da letra).
 */
function colocarEnfeite(p, letras, glifos, alturaLetra, avisos, duasLinhas = false, pontas = null) {
  const cl = caixa(letras);
  if (p.posEnfeite === 'pingo') {
    const r = enfeitarPingos(letras, glifos, alturaLetra, p.enfeite, p.tamanhoEnfeite / 100);
    if (r) return { ...r, noPingo: true };
    avisos.push(`O nome não tem "i" nem "j" com pingo: ${nomeDoEnfeite(p.enfeite).toLowerCase()} foi para depois do nome.`);
  }
  const e = desenharEnfeite(p.enfeite, alturaLetra * (p.tamanhoEnfeite / 100));
  const ce = caixa(e.corpo);
  // (na moldura com janela, a parede entre o enfeite e a janela)
  const vao = ehJanela(p) ? margemDaJanela(p) + Math.max(1.6, Math.min(4, p.larguraAro)) : Math.max(1, alturaLetra * 0.12);
  const lugares = [...(p.posEnfeite === 'antes' || p.posEnfeite === 'lados' ? [cl.x0 - vao - ce.largura / 2] : []), ...(p.posEnfeite === 'antes' ? [] : [cl.x1 + vao + ce.largura / 2])];
  const cy = duasLinhas ? (cl.y0 + cl.y1) / 2 : alturaLetra / 2; // com duas linhas, no meio do bloco
  const alturaDe = (cx) => (pontas && !duasLinhas ? (cx < cl.x0 ? pontas.esq : pontas.dir) : cy); // (no arco, ao lado da letra da ponta)
  const por = (f) => (lugares.length === 1 ? mover(f, lugares[0], alturaDe(lugares[0])) : unir(...lugares.map((cx) => mover(f, cx, alturaDe(cx)))));
  return { letras, corpo: por(e.corpo), miolo: e.miolo ? por(e.miolo) : null };
}

const VAO_ARO = 0.4; // mm entre a borda colorida e as letras

/**
 * A segunda linha já no lugar: centrada embaixo da primeira, o mais perto que der sem
 * encostar (as pernas do "g" e do "p" só empurram para baixo onde estão). null = a fonte
 * não tem essas letras.
 */
function segundaLinha(p, linhas, letras, alturaLetra) {
  const t2 = desenharTrechos(linhas.segunda, linhas.fonteDe, alturaLetra * (p.tamanhoLinha2 / 100), p.espacamento);
  if (!t2.forma.length) return null;
  const c1 = caixa(letras), c2 = caixa(t2.forma);
  const vao = Math.max(0.8, alturaLetra * 0.12);
  const dx = (c1.x0 + c1.x1) / 2 - (c2.x0 + c2.x1) / 2;
  const longe = inflar(letras, vao);
  let dy = -vao - c2.y1; // o topo da segunda linha logo abaixo da linha de base da primeira
  for (let k = 0; k < 30 && area(intersecao(mover(t2.forma, dx, dy), longe)) > 0.01; k++) dy -= alturaLetra * 0.05;
  return mover(t2.forma, dx, dy);
}

/** A receita do pingente solto que vai com o chaveiro (null = sem pingente). */
export function receitaDoPingente(r) {
  if (!r || r.pingente === 'nenhum') return null;
  return { forma: r.pingente, tamanho: r.tamanhoPingente, furo: r.furoPingente, filCorpo: r.filPingente, filMiolo: r.filMioloPingente };
}

/**
 * Nome de mesa: as letras em pé sobre um trilho (que segura todas juntas e firma na base)
 * e a base deitada, com cantos redondos. No desenho, "letras" é o perfil (x, altura) e
 * "base" é a pegada da base vista de cima (x, profundidade), ambos centrados em x = 0.
 */
function desenharMesa(p, letras, alturaLetra, avisos, engrossados) {
  let cl = caixa(letras);
  letras = mover(letras, 0, -cl.y0); // a parte mais baixa (pernas do g, j, p) apoia na base
  cl = caixa(letras);
  const trilho = Math.max(1.5, alturaLetra * 0.12);
  letras = unir(letras, retangulo(cl.x0, 0, cl.x1, trilho));
  // acentos e pingos ficariam soltos no ar: uma perninha fina liga cada um à letra de baixo
  const perna = Math.max(0.8, alturaLetra * 0.06);
  for (let volta = 0; volta < 60; volta++) {
    const pecas = separar(letras).map((f) => ({ f, c: caixa(f) })).sort((a, b) => a.c.y0 - b.c.y0);
    if (pecas.length <= 1) break;
    const principal = pecas[0].f; // a que tem o trilho
    const { f: solta, c } = pecas[1]; // a solta mais baixa
    // a perna sai do ponto mais baixo dela (um pouco para dentro) e desce até a letra
    const xm = Math.min(c.x1 - perna / 2, Math.max(c.x0 + perna / 2, pontoMaisBaixo(solta).x));
    const faixa = (y0, y1) => retangulo(xm - perna / 2, y0, xm + perna / 2, y1);
    const dentro = intersecao(solta, faixa(c.y0 - 1, c.y1 + 1));
    const fundo = dentro.length ? caixa(dentro).y0 : c.y0;
    const embaixo = intersecao(principal, faixa(-1, fundo));
    const topo = embaixo.length ? caixa(embaixo).y1 : trilho;
    letras = unir(letras, faixa(topo - 0.3, fundo + 0.3));
  }
  if (pecasSoltas(letras) > 1) avisos.push('Alguma parte das letras ficou solta: troque a fonte ou o espaço entre as letras.');
  cl = caixa(letras);
  const t = p.espessuraMesa;
  const meia = Math.max(t / 2, FUNDO_MESA / 2 - p.borda, alturaLetra * 0.25 - p.borda);
  const base = inflar(retangulo(cl.x0, -meia, cl.x1, meia), p.borda);
  const dx = -(cl.x0 + cl.x1) / 2;
  return { letras: mover(letras, dx, 0), base: mover(base, dx, 0), furo: null, avisos, engrossados, profundidade: 2 * (meia + p.borda) };
}

/**
 * Gera o chaveiro: { malha, medidas: { largura, altura, espessura, alturaLetra }, avisos }.
 * A malha tem um objeto com duas partes (Base e Letras), já com os 4 filamentos do AMS.
 */
export function gerarChaveiro(p, fontes) {
  p = normalizar(p);
  const d = desenhar(p, fontes);
  const m = novaMontagem();
  // o verso: a primeira fatia da base desvia das letras gravadas
  const verso = p.verso.trim() ? desenharVerso(d.base, p.verso, fontes, p.estilo === 'embutido' ? Math.max(FUNDO_MINIMO, p.base - p.relevo) : p.base) : null;
  if (verso) d.avisos.push(...verso.avisos);
  const [nVerso, chao] = chaoComVerso(m, d.base, verso && verso.forma);
  let nBase = 0, nLetras = 0, nEnfeite = 0, nMiolo = 0, nAro = 0, nDetalhe = 0, espessura;
  // o miolo só vira parte própria quando tem outra cor
  const comMiolo = d.miolo && d.enfeite && p.filMiolo !== p.filEnfeite;
  const enfeiteSemMiolo = d.enfeite ? (comMiolo ? subtrair(d.enfeite, d.miolo) : d.enfeite) : null;
  const miolo = comMiolo ? intersecao(d.miolo, d.enfeite) : null;
  const afundado = d.afundado && p.estilo === 'relevo'; // o fundo do enfeite é a base; de outra cor, ganha uma camada fina
  const extrudarEnfeite = (z0, z1) => {
    if (afundado) z1 = Math.min(z1, z0 + FUNDO_AFUNDADO);
    if (enfeiteSemMiolo && !(afundado && p.filEnfeite === p.filBase)) nEnfeite = extrudar(m, poligonosParaExtrudar(enfeiteSemMiolo), z0, z1);
    if (miolo && !(afundado && p.filMiolo === p.filBase)) nMiolo = extrudar(m, poligonosParaExtrudar(miolo), z0, z1);
  };
  if (p.estilo === 'mesa') {
    nBase = nVerso + extrudar(m, poligonosParaExtrudar(d.base), chao, p.base);
    nLetras = extrudarEmPe(m, poligonosParaExtrudar(d.letras), p.espessuraMesa, p.base);
    espessura = p.base + caixa(d.letras).altura;
  } else if (p.estilo === 'embutido') {
    // rebaixo na base com as letras dentro: o topo fica liso (a cor muda nas últimas camadas)
    let fundo = p.base - p.relevo;
    if (fundo < FUNDO_MINIMO) {
      fundo = FUNDO_MINIMO;
      d.avisos.push(`As letras embutidas ficaram com ${fmt(p.base - fundo)} mm de fundo, para sobrar ${fmt(FUNDO_MINIMO)} mm de base embaixo.`);
    }
    const emCima = unir(d.letras, ...(d.enfeite ? [d.enfeite] : []), ...(d.aro ? [d.aro] : []), ...(d.detalhe ? [d.detalhe] : []));
    nBase = nVerso + extrudar(m, poligonosParaExtrudar(d.base), chao, fundo) + extrudar(m, poligonosParaExtrudar(subtrair(d.base, emCima)), fundo, p.base);
    nLetras = extrudar(m, poligonosParaExtrudar(d.letras), fundo, p.base);
    extrudarEnfeite(fundo, p.base);
    if (d.aro) nAro = extrudar(m, poligonosParaExtrudar(d.aro), fundo, p.base); // rente, como as letras
    if (d.detalhe) nDetalhe = extrudar(m, poligonosParaExtrudar(d.detalhe), fundo, p.base);
    espessura = p.base;
  } else {
    const z1 = p.base + p.relevo, r = p.macia ? raioMacio(p.relevo) : 0;
    // (com a borda colorida, a beirada da base é dela)
    nBase = nVerso + extrudarMacio(m, d.base, chao, p.base, p.macia && !d.aro ? Math.min(RAIO_BASE, p.base * 0.3) : 0);
    nLetras = extrudarMacio(m, d.letrasInteiras, p.base, z1, Math.min(r, d.recuoBrilho - 0.25), d.brilho);
    if (miolo || !r || afundado) extrudarEnfeite(p.base, z1);
    else if (d.enfeite) nEnfeite = extrudarMacio(m, d.enfeite, p.base, z1, r);
    if (d.aro) nAro = extrudar(m, poligonosParaExtrudar(d.aro), p.base, p.base + p.relevo); // em relevo, como as letras
    if (d.detalhe) nDetalhe = extrudar(m, poligonosParaExtrudar(d.detalhe), p.base, p.base + alturaDoDetalhe(p.relevo)); // mais baixo que as letras
    espessura = p.base + p.relevo;
  }
  const posicoes = Float32Array.from(m.pos.final());
  const indices = m.tri.final();
  const nome = `${p.estilo === 'mesa' ? 'Nome de mesa' : 'Chaveiro'} ${p.texto.trim()}`;
  const parte = (nomeParte, t0, n, fil) => ({
    nome: nomeParte, subtipo: 'normal_part', primeiroTriangulo: t0, numTriangulos: n, matriz: IDENTIDADE, extrusora: fil, config: [],
  });
  const partes = [parte('Base', 0, nBase, p.filBase), parte('Letras', nBase, nLetras, p.filLetras)];
  if (nEnfeite) partes.push(parte('Enfeite', nBase + nLetras, nEnfeite, p.filEnfeite));
  if (nMiolo) partes.push(parte('Miolo', nBase + nLetras + nEnfeite, nMiolo, p.filMiolo));
  if (nAro) partes.push(parte('Borda', nBase + nLetras + nEnfeite + nMiolo, nAro, p.filAro));
  if (nDetalhe) partes.push(parte(nomeDoDetalhe(p.contorno), nBase + nLetras + nEnfeite + nMiolo + nAro, nDetalhe, p.filDetalhe));
  const malha = criarMalha({
    posicoes,
    indices,
    objetos: [{
      nome, primeiroTriangulo: 0, numTriangulos: nBase + nLetras + nEnfeite + nMiolo + nAro + nDetalhe, extrusora: p.filBase, matriz: null, imprimivel: true, config: [],
      partes,
    }],
  });
  malha.nome = nome;
  malha.filamentos = SLOTS.map((s) => ({ cor: s.cor, tipo: 'PLA', perfil: '', marca: '', novo: true, definido: true }));
  const cb = caixa(d.base);
  return {
    malha,
    receita: p,
    medidas: {
      largura: cb.largura, altura: cb.altura, espessura, alturaLetra: d.alturaLetra,
      areaBase: area(d.base), areaLetras: area(d.letras), areaAro: d.aro ? area(d.aro) : 0, engrossados: d.engrossados || 0,
    },
    furo: d.furo,
    furos: d.furos || [],
    verso: verso && verso.forma.length ? { altura: verso.altura } : null,
    avisos: d.avisos,
  };
}

/**
 * Extruda o perfil (x, altura) com "grossura" mm e o põe em pé: a altura do desenho vira
 * z (a partir de z0) e a grossura fica centrada em y = 0. É um giro de verdade (sem
 * espelhar), então os triângulos continuam com a frente para fora.
 */
function extrudarEmPe(m, polis, grossura, z0) {
  const v0 = m.pos.tamanho / 3;
  const n = extrudar(m, polis, 0, grossura);
  const pos = m.pos.dados;
  for (let v = v0; v < m.pos.tamanho / 3; v++) {
    const y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    pos[v * 3 + 1] = grossura / 2 - z; // (x, y, z) -> (x, -z, y): giro de 90° em volta do x
    pos[v * 3 + 2] = z0 + y;
  }
  return n;
}
