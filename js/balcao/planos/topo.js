// Topo de bolo (bloco A, etapa A4): nome, idade e enfeites num contorno só, com os palitos
// saindo da mesma peça. Cada parte desce até encostar no contorno de baixo; o que ainda
// faltar é ligado. Só sai arquivo quando é uma peça só.

import { inflar, semFuros, unir, capsula, retangulo, caixa, mover, area, intersecao } from '../../base/formas2d.js';
import { desenharEnfeite } from '../enfeites.js';
import { avisosDoDetalhe, prepararContorno, acabarContorno } from '../contornos.js';
import { linhaDeTexto } from './letras.js';
import { ErroPlano, conferirTraco, montarPeca, ligar, centroDe, campoEngrossar, campoContorno, campoDetalhe, camadaDoDetalhe, texto, numero, opcao, filamento, fmt } from './comum.js';

const MESA_UTIL = 246; // mm
const comIdade = (r) => !!r.idade.trim();
const comEnfeite = (r) => r.enfeite !== 'nenhum';

export const TOPO = {
  id: 'topo', nome: 'Topo de bolo', arquivo: 'Topo_de_bolo', plural: 'topos',
  grupos: [{ id: 'letras', rotulo: 'Fonte e espaço', fonte: 'pacifico', textos: ['texto', 'idade'] }],
  secoes: [
    { titulo: 'Texto', id: 'texto', campos: [
      texto('texto', 'Nome', 'Maria Flor'), texto('idade', 'Idade', '5', { nota: 'opcional', max: 12, exemplo: 'Ex.: 5' }),
    ] },
    { titulo: 'Tamanho', campos: [
      opcao('tamanho', 'Tamanho', '150', [['150', '15 cm'], ['200', '20 cm'], ['outro', 'Outro']]),
      numero('largura', 'Largura', 180, 80, 246, 1, 'mm', { mostrar: (r) => r.tamanho === 'outro' }),
      numero('tamanhoIdade', 'Altura da idade', 140, 60, 250, 5, '%', { nota: 'do nome', mostrar: comIdade }),
    ] },
    { titulo: 'Contorno', campos: [campoContorno()] },
    { titulo: 'Enfeite', campos: [
      { k: 'enfeite', tipo: 'enfeite', rotulo: 'Enfeite', padrao: 'coracao' },
      numero('tamanhoEnfeite', 'Tamanho do enfeite', 60, 25, 150, 5, '%', { nota: 'da altura do nome', mostrar: comEnfeite }),
    ] },
    { titulo: 'Palitos', campos: [
      opcao('palitos', 'Quantos palitos', '2', [['1', '1'], ['2', '2'], ['3', '3']], { dica: 'O palito impresso não deve encostar no bolo: enrole em papel-alumínio ou use dentro de um canudo.' }),
      numero('comprimentoPalito', 'Comprimento', 60, 30, 120, 5), numero('larguraPalito', 'Largura', 5, 3, 10, 0.5),
    ] },
    { titulo: 'Cores (AMS)', campos: [
      filamento('filBase', 'Contorno', 2), filamento('filLetras', 'Letras', 4), campoDetalhe(3), filamento('filEnfeite', 'Enfeite', 4, { mostrar: comEnfeite }),
    ] },
    { titulo: 'Ajustes finos', fechada: true, campos: [
      numero('borda', 'Contorno em volta das letras', 3, 1.6, 10, 0.2), numero('base', 'Espessura do contorno e dos palitos', 3, 2, 8, 0.2),
      numero('relevo', 'Letras acima do contorno', 1, 0.4, 4, 0.2), campoEngrossar,
    ] },
  ],
  rotulo: (r) => [r.texto, r.idade].filter((x) => x.trim()).join(' '),
  gerar,
};

/** Desce a forma até o contorno dela entrar no contorno de baixo, sem encostar nas letras. */
function assentar(forma, embaixo, borda, passo) {
  const contorno = inflar(embaixo, borda), longe = inflar(embaixo, Math.min(1.2, borda * 0.5));
  let y = caixa(embaixo).y1 + 2 * borda + 1 - caixa(forma).y0;
  const gorda = inflar(forma, borda), precisa = Math.max(18, 3 * borda * borda);
  for (let k = 0; k < 400; k++) {
    if (area(intersecao(mover(forma, 0, y - passo), longe)) > 0.01) break; // bateu nas letras
    y -= passo;
    if (area(intersecao(mover(gorda, 0, y), contorno)) > precisa) break;
  }
  return mover(forma, 0, y);
}

function desenhar(r, fontes, altura) {
  const g = r.grupos.letras;
  const linha = linhaDeTexto(fontes, g, 'texto', r.texto, altura);
  if (!linha.forma.length) throw new ErroPlano('A fonte escolhida não tem essas letras.');
  const avisos = [...linha.avisos];
  const cn = centroDe(linha.forma);
  const nome = mover(linha.forma, -cn.x, 0);
  const passo = Math.max(0.4, altura * 0.03);
  let letras = nome, meia = 0;
  if (comIdade(r)) {
    const i = linhaDeTexto(fontes, g, 'idade', r.idade, (altura * r.tamanhoIdade) / 100);
    avisos.push(...i.avisos);
    if (i.forma.length) {
      const ci = centroDe(i.forma);
      letras = unir(nome, assentar(mover(i.forma, -ci.x, 0), nome, r.borda, passo));
      meia = ci.c.largura / 2;
    }
  }
  letras = conferirTraco(letras, r.engrossar, avisos);
  let enfeite = [];
  if (comEnfeite(r)) {
    const T = (altura * r.tamanhoEnfeite) / 100;
    const e = desenharEnfeite(r.enfeite, T).corpo;
    if (meia) for (const s of [-1, 1]) enfeite = unir(enfeite, assentar(mover(e, s * (meia + T / 2 + r.borda * 0.9), 0), letras, r.borda, passo));
    else enfeite = assentar(e, nome, r.borda, passo);
  }
  const conteudo = unir(letras, enfeite);
  const { cheio, borda, detalhe } = prepararContorno(r.contorno, conteudo, { borda: r.borda, altura });
  const contorno = semFuros(inflar(cheio, borda));
  const acabado = acabarContorno(r.contorno, unir(contorno, ligar(contorno, { largura: Math.max(5, r.borda * 2) })), { borda: r.borda });
  return { letras, enfeite, base: acabado.base, detalhe: detalhe || acabado.detalhe || [], avisos };
}

function gerar(r, fontes) {
  if (!r.texto.trim()) throw new ErroPlano('Digite o nome do topo de bolo.');
  const alvo = r.tamanho === 'outro' ? r.largura : Number(r.tamanho);
  let altura = 25, d = desenhar(r, fontes, altura);
  for (let i = 0; i < 5; i++) {
    const L = caixa(d.base).largura;
    if (Math.abs(L - alvo) < 0.3) break;
    altura = Math.max(4, altura * (alvo / L));
    d = desenhar(r, fontes, altura);
  }
  // nome curto com idade grande fica alto demais: quem manda é a altura da mesa
  const cabe = MESA_UTIL - r.comprimentoPalito;
  if (caixa(d.base).altura > cabe) {
    for (let i = 0; i < 6 && caixa(d.base).altura > cabe; i++) {
      altura *= (cabe / caixa(d.base).altura) * 0.99;
      d = desenhar(r, fontes, altura);
    }
    d.avisos.push(`Com ${fmt(alvo / 10)} cm de largura o topo passaria da mesa da A1: ficou com ${fmt(caixa(d.base).largura / 10)} cm. Para alargar, diminua a idade ou os palitos.`);
  }
  const { avisos } = d;
  const cb = caixa(d.base);
  const n = Number(r.palitos), rp = r.larguraPalito / 2;
  const fim = cb.y0 - r.comprimentoPalito;
  let base = d.base;
  const palitos = [];
  for (let i = 0; i < n; i++) {
    const x = cb.x0 + cb.largura * (n === 1 ? 0.5 : n === 2 ? 0.27 + 0.46 * i : 0.2 + 0.3 * i);
    // sobe até entrar bem no contorno, na largura toda do palito
    const faixa = caixa(intersecao(d.base, retangulo(x - rp, cb.y0 - 1, x + rp, cb.y1 + 1)));
    const topo = (faixa ? faixa.y0 : cb.y0) + Math.max(r.borda * 1.5, r.larguraPalito);
    base = unir(base, capsula(x, fim + rp, x, topo, rp));
    palitos.push(x);
  }
  base = unir(base, ligar(base, { largura: r.larguraPalito }));
  const c = caixa(base), dx = -(c.x0 + c.x1) / 2, dy = -(c.y0 + c.y1) / 2;
  if (c.altura > MESA_UTIL + 0.5 || c.largura > MESA_UTIL + 0.5) avisos.push(`O topo ficou com ${fmt(c.largura, 0)} × ${fmt(c.altura, 0)} mm e não cabe na mesa da A1: diminua a largura ou os palitos.`);
  const m = (f) => mover(f, dx, dy), z1 = r.base + r.relevo;
  const peca = montarPeca(`Topo de bolo ${TOPO.rotulo(r)}`, [
    { nome: 'Contorno', fil: r.filBase, fatias: [[m(base), 0, r.base]] },
    { nome: 'Letras', fil: r.filLetras, fatias: [[m(d.letras), r.base, z1]] },
    { nome: 'Enfeite', fil: r.filEnfeite, fatias: [[m(d.enfeite), r.base, z1]] },
    camadaDoDetalhe(r, m(d.detalhe)),
  ]);
  avisos.push(...avisosDoDetalhe(r));
  if (r.filBase === r.filLetras) avisos.push('Contorno e letras no mesmo filamento: o nome não vai aparecer em outra cor.');
  return { ...peca, avisos, base: m(base), letras: m(d.letras), formaDetalhe: m(d.detalhe), palitos: palitos.map((x) => x + dx), alturaLetra: altura };
}
