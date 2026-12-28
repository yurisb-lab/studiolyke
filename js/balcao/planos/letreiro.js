// Letra grande + nome (bloco A, etapa A3): uma palavra grande atrás e outra pequena na frente
// (Maria Flor: MARIA atrás e Flor na frente, ou o contrário), ou só a inicial atrás.
//
//   fundo     a palavra de trás e a sombra do contorno, desde a mesa: nada fica no ar
//   contorno  a volta do nome da frente, noutra cor, para dar leitura
//   frente    o nome pequeno, em cima do contorno
// Cada camada tem a própria espessura, e a letra de trás estica ou aperta só na largura (v0.0.23).
// Sai sempre uma peça só: no automático as letras de trás se encostam; o que faltar ganha
// uma ligação baixa, por trás. Para mesa, um trilho embaixo entra no rasgo de um pé separado.

import { inflar, semFuros, unir, subtrair, retangulo, arredondar, caixa, mover, esticar } from '../../base/formas2d.js';
import { montarMesa } from '../../base/lote.js';
import { linhaDeTexto, palavrasDe } from './letras.js';
import { ErroPlano, conferirTraco, montarPeca, ligar, centroDe, campoEngrossar, texto, numero, opcao, filamento, fmt } from './comum.js';

const TRILHO = 8; // mm do letreiro que entram no pé
const LIGACAO = 2; // mm: altura das ligações por trás (mais baixas que as letras)
const livre = (r) => r.variacao === 'livre';

/** O que vai atrás e na frente: { atras, frente, variacao } (nome de uma palavra só usa a inicial). */
export function partesDoNome(r) {
  if (livre(r)) return { atras: r.atras.trim(), frente: r.frente.trim(), variacao: 'livre' };
  const p = palavrasDe(r.texto);
  if (!p.length) return { atras: '', frente: '', variacao: r.variacao };
  const variacao = p.length < 2 ? 'inicial' : r.variacao;
  if (variacao === 'primeira') return { atras: p[0], frente: p.slice(1).join(' '), variacao };
  if (variacao === 'resto') return { atras: p.slice(1).join(' '), frente: p[0], variacao };
  return { atras: Array.from(p[0])[0], frente: p.join(' '), variacao };
}
const deTras = (r) => { const { atras } = partesDoNome(r); return r.maiusculas ? atras.toLocaleUpperCase('pt-BR') : atras; };

/** O botão Trocar: o que estava atrás vem para a frente. */
export function trocar(r) {
  if (livre(r)) return { ...r, atras: r.frente, frente: r.atras };
  return { ...r, variacao: r.variacao === 'primeira' ? 'resto' : 'primeira' };
}

const exemplo = (variacao) => (r) => {
  const { atras, frente } = partesDoNome({ ...r, variacao });
  return `${r.maiusculas ? atras.toLocaleUpperCase('pt-BR') : atras} + ${frente}`;
};

export const LETREIRO = {
  id: 'letreiro', nome: 'Letra grande + nome', arquivo: 'Letreiro', plural: 'letreiros',
  grupos: [
    { id: 'atras', rotulo: 'Letra de trás', fonte: 'titanone', textos: ['atras'], semEspaco: (r) => r.colar, semPingo: (r) => r.maiusculas },
    { id: 'frente', rotulo: 'Letra da frente', fonte: 'pacifico', textos: ['frente'] },
  ],
  textoDe: (r, k) => (k === 'atras' ? deTras(r) : partesDoNome(r).frente),
  acoes: { trocar },
  // passar para "Escrever eu mesmo" começa com o que estava na tela
  aoMudar(r, antes) {
    if (!livre(r) || livre(antes)) return r;
    const p = partesDoNome(antes);
    return { ...r, atras: p.atras, frente: p.frente };
  },
  secoes: [
    { titulo: 'Nome', id: 'texto', campos: [
      texto('texto', 'Nome', 'Maria Flor', { mostrar: (r) => !livre(r) }),
      opcao('variacao', 'Variação', 'primeira', [
        ['primeira', exemplo('primeira'), (r) => palavrasDe(r.texto).length > 1], ['resto', exemplo('resto'), (r) => palavrasDe(r.texto).length > 1],
        ['inicial', exemplo('inicial')], ['livre', 'Escrever eu mesmo'],
      ], { colunas: 2, efetiva: (r) => partesDoNome(r).variacao, dica: 'A primeira parte fica grande, atrás; a segunda, pequena, na frente.' }),
      texto('atras', 'Atrás, grande', 'Maria', { mostrar: livre }), texto('frente', 'Na frente, pequeno', 'Flor', { mostrar: livre }),
      { tipo: 'botao', acao: 'trocar', rotulo: 'Trocar o que fica atrás', mostrar: (r) => livre(r) || palavrasDe(r.texto).length > 1 },
      { k: 'maiusculas', tipo: 'marcar', rotulo: 'Maiúsculas atrás', padrao: true },
    ] },
    { titulo: 'Tamanho e posição', campos: [
      numero('largura', 'Largura total', 200, 60, 246),
      numero('larguraAtras', 'Largura da letra de trás', 100, 60, 180, 5, '%', { nota: '100 = normal', dica: 'Estica ou aperta só a letra grande. A largura total continua a mesma: com uma palavra atrás, letra mais larga fica mais baixa.' }),
      numero('tamanhoFrente', 'Altura do nome da frente', 55, 15, 120, 5, '%', { nota: 'da letra de trás' }),
      numero('sobe', 'Nome da frente para cima', -12, -80, 80, 2, '%', { nota: 'negativo desce' }),
      numero('anda', 'Nome da frente para o lado', 0, -60, 60, 2, '%', { nota: 'negativo vai para a esquerda' }),
      { k: 'colar', tipo: 'marcar', rotulo: 'Juntar as letras de trás sozinho', nota: 'desmarque para escolher o espaço', padrao: true },
    ] },
    { titulo: 'Espessura', campos: [
      numero('base', 'Letra de trás', 4, 2, 20, 0.2),
      numero('relevoContorno', 'Contorno', 1.2, 0.4, 10, 0.2, 'mm', { nota: 'acima da letra de trás', antes: 'relevo', mostrar: (r) => r.contorno }),
      numero('relevo', 'Nome da frente', 1.2, 0.4, 10, 0.2, 'mm', { nota: 'acima do que fica atrás dele' }),
      numero('fundoPe', 'Pé, embaixo do encaixe', 2.4, 1.2, 10, 0.2, 'mm', { mostrar: (r) => r.uso === 'mesa' }),
    ] },
    { titulo: 'Uso', campos: [
      opcao('uso', 'Uso', 'parede', [['parede', 'Parede'], ['mesa', 'Mesa, com pé']], { dica: 'Parede: as costas são lisas, para fita dupla face. Mesa: o pé sai separado e o letreiro encaixa no rasgo.' }),
      numero('folga', 'Folga do encaixe por lado', 0.15, 0.05, 0.5, 0.05, 'mm', { mostrar: (r) => r.uso === 'mesa' }),
    ] },
    { titulo: 'Cores (AMS)', campos: [
      filamento('filFundo', 'Atrás', 2), filamento('filContorno', 'Contorno', 4, { mostrar: (r) => r.contorno }), filamento('filFrente', 'Frente', 1, { sobre: 'filContorno' }),
      { k: 'contorno', tipo: 'marcar', rotulo: 'Contorno em volta do nome da frente', padrao: true },
    ] },
    { titulo: 'Ajustes finos', fechada: true, campos: [
      numero('larguraContorno', 'Largura do contorno', 2.6, 1.2, 8, 0.1), campoEngrossar,
    ] },
  ],
  rotulo: (r) => { const p = partesDoNome(r); return p.variacao === 'inicial' ? r.texto : `${deTras(r)} + ${p.frente}`; },
  gerar,
};

function desenhar(r, fontes, altura) {
  const { frente } = partesDoNome(r), atras = deTras(r);
  const g = linhaDeTexto(fontes, r.grupos.atras, 'atras', atras, altura, { colar: r.colar });
  const f = linhaDeTexto(fontes, r.grupos.frente, 'frente', frente, (altura * r.tamanhoFrente) / 100);
  if (!g.forma.length || !f.forma.length) throw new ErroPlano('A fonte escolhida não tem essas letras.');
  const avisos = [...g.avisos, ...f.avisos];
  const larga = esticar(g.forma, r.larguraAtras / 100);
  const cg = centroDe(larga), cf = centroDe(f.forma);
  let grande = mover(larga, -cg.x, -cg.y);
  if (r.larguraAtras < 100) grande = conferirTraco(grande, r.engrossar, avisos); // apertada, os traços em pé afinam
  const nome = conferirTraco(mover(f.forma, -cf.x + (cg.c.largura * r.anda) / 100, -cf.y + (altura * r.sobe) / 100), r.engrossar, avisos);
  const contorno = semFuros(inflar(nome, r.larguraContorno));
  const fundo = unir(grande, contorno);
  return { grande, nome, contorno, fundo, avisos: [...new Set(avisos)] };
}

function gerar(r, fontes) {
  const p = partesDoNome(r);
  if (!p.atras || !p.frente) throw new ErroPlano(livre(r) ? 'Escreva o que vai atrás e o que vai na frente.' : 'Digite o nome.');
  // acerta a altura das letras pela largura pedida (o contorno não cresce junto)
  let altura = 40, d = desenhar(r, fontes, altura);
  for (let i = 0; i < 5; i++) {
    const L = caixa(d.fundo).largura;
    if (Math.abs(L - r.largura) < 0.1) break;
    altura = Math.max(4, altura * (r.largura / L));
    d = desenhar(r, fontes, altura);
  }
  if (caixa(d.fundo).altura > 246) { // nome curto e bem largo: quem manda é a altura da mesa
    altura *= 240 / caixa(d.fundo).altura;
    d = desenhar(r, fontes, altura);
    d.avisos.push(`Com essa largura o letreiro passaria da mesa da A1: ficou com ${fmt(caixa(d.fundo).largura, 0)} mm de largura.`);
  }
  const { avisos } = d;
  let { fundo } = d;
  const cx = caixa(fundo);
  if (r.uso === 'mesa') {
    const cg = caixa(d.grande);
    // o trilho: do ponto mais baixo para baixo, subindo até entrar nas letras de trás
    fundo = unir(fundo, retangulo(cg.x0 + cg.largura * 0.06, cx.y0 - TRILHO, cg.x1 - cg.largura * 0.06, Math.max(cx.y0, cg.y0 + altura * 0.06)));
  }
  const barras = ligar(fundo, { largura: Math.max(4, altura * 0.12) });
  if (barras.length && !r.colar) avisos.push('Com esse espaço as letras de trás ficariam soltas: entrou uma ligação baixa por trás delas.');
  const c = caixa(unir(fundo, barras)), dx = -(c.x0 + c.x1) / 2, dy = -(c.y0 + c.y1) / 2;
  const m = (f) => mover(f, dx, dy);
  const inteiro = m(unir(fundo, barras)), z1 = r.base + (r.contorno ? r.relevoContorno : 0);
  const baixo = Math.min(LIGACAO, r.base);
  const peca = montarPeca(`Letreiro ${LETREIRO.rotulo(r)}`, [
    { nome: 'Atrás', fil: r.filFundo, fatias: barras.length ? [[inteiro, 0, baixo], [m(fundo), baixo, r.base]] : [[inteiro, 0, r.base]] },
    { nome: 'Contorno', fil: r.filContorno, fatias: [[r.contorno ? m(d.contorno) : null, r.base, z1]] },
    { nome: 'Frente', fil: r.filFrente, fatias: [[m(d.nome), z1, z1 + r.relevo]] },
  ]);
  if (r.filFrente === (r.contorno ? r.filContorno : r.filFundo)) avisos.push('O nome da frente está na mesma cor do que fica atrás dele: não vai aparecer bem.');
  const saida = { ...peca, avisos, base: inteiro, fundo: m(fundo), grande: m(d.grande), nome: m(d.nome), alturaLetra: altura };
  if (r.uso === 'mesa') {
    const cg = caixa(d.grande);
    const vao = { largura: cg.largura * 0.88 + 2 * r.folga, fundo: r.base + 2 * r.folga };
    const pe = fazerPe(vao, Math.max(36, c.altura * 0.42), r.fundoPe, r.filFundo);
    saida.pe = { ...pe, vao };
    const mesa = montarMesa([{ malha: peca.malha }, { malha: pe.malha }]);
    saida.malha = mesa.malha;
    saida.placas = mesa.placas; // letreiro alto: o pé vai para outra placa
    if (mesa.grandes.length) avisos.push('O letreiro com o pé ficou maior que a mesa da A1: diminua a largura.');
  }
  return saida;
}

/** O pé: uma base deitada com o rasgo onde o trilho entra. */
function fazerPe(vao, profundidade, fundo, fil) {
  const L = vao.largura + 8, P = Math.max(profundidade, vao.fundo + 12);
  const fora = arredondar(retangulo(-L / 2, -P / 2, L / 2, P / 2), 4);
  const rasgo = retangulo(-vao.largura / 2, -vao.fundo / 2, vao.largura / 2, vao.fundo / 2);
  return montarPeca('Pé do letreiro', [{ nome: 'Pé', fil, fatias: [[fora, 0, fundo], [subtrair(fora, rasgo), fundo, fundo + TRILHO]] }]);
}
