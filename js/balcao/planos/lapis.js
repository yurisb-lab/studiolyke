// Nome no lápis (bloco A, etapa A2): o nome com contorno e o furo do lápis, de três jeitos:
//
//   anel       um anel na ponta: a peça é fina, e o lápis passa de pé por ela
//   baixo      a base é grossa, e o lápis entra por baixo do nome, como uma ponteira
//   atravessa  a base é grossa, e o lápis passa por dentro dela, de ponta a ponta
//
// Três modelos com as medidas dos arquivos do Yuri (30/12/2026), todos de ponta a ponta: escolar,
// caneta com tulipa e conto de fadas. O desenho é daqui: nada dos arquivos foi copiado.
//
// O lápis varia de marca para marca: o teste de furo imprime três medidas, do mesmo jeito.

import { area, inflar, semFuros, unir, subtrair, capsula, circulo, retangulo, arredondar, caixa, poligonosParaExtrudar, mover, intersecao } from '../../base/formas2d.js';
import { PAREDE, comFuros, formaDaLuva, lugarDoFuro, solidoDoFuro } from '../../base/furo-deitado.js';
import { carregarManifold } from '../../base/solidos.js';
import { extrudar } from '../../base/extrudar.js';
import { enfeiteEmRelevo } from '../enfeites.js';
import { avisosDoDetalhe, prepararContorno, acabarContorno, longeDoFuro } from '../contornos.js';
import { linhaDeTexto } from './letras.js';
import { ErroPlano, conferirTraco, montarPeca, ligar, campoEngrossar, campoContorno, campoDetalhe, camadaDoDetalhe, texto, numero, opcao, filamento, fmt } from './comum.js';

export const PASSO_TESTE = 0.2; // mm entre os furos do teste
const nomes = (r) => r.fazer === 'nomes', anel = (r) => r.jeito === 'anel', baixo = (r) => r.jeito === 'baixo';
// o que é igual em quase todos os começos
const COMUM = { objeto: 'lapis', lugar: 'meio', enfeite: 'nenhum', tamanhoEnfeite: 100, engordar: 0 };
// o de começo de cada jeito (deitado, o furo sai um pouco mais apertado: por isso é maior)
const PADROES = {
  anel: { ...COMUM, furos: { lapis: 7.4, caneta: 8.1 }, altura: 11, borda: 2.2, relevo: 1, parede: 1.5, fonte: 'titanone' },
  baixo: { ...COMUM, furos: { lapis: 8.4, caneta: 8.7 }, altura: 21.5, borda: 4, relevo: 2, parede: 1.5, fonte: 'titanone' },
  atravessa: { ...COMUM, furos: { lapis: 8, caneta: 8.3 }, lugar: 'nome', altura: 13.5, borda: 2.5, relevo: 1, parede: 2, fonte: 'cherrybombone' },
};
// os modelos prontos: "de ponta a ponta", com as medidas de cada arquivo
const MODELOS = {
  escolar: { ...PADROES.atravessa, furos: { lapis: 7.8, caneta: 8.3 }, altura: 11, borda: 2.3, relevo: 1.4, parede: 2.1, engordar: 0.2, fonte: 'comicneue' },
  tulipa: { ...PADROES.atravessa, objeto: 'caneta', furos: { lapis: 7.8, caneta: 8.3 }, altura: 10.4, borda: 2, relevo: 1, parede: 1.85, enfeite: 'tulipa', tamanhoEnfeite: 125, fonte: 'pacifico' },
  fadas: { ...PADROES.atravessa, furos: { lapis: 7.7, caneta: 8.3 }, altura: 14, borda: 3, relevo: 2.4, parede: 1.25, engordar: 0.4, fonte: 'princesssofia' },
};
const comecoDe = (r) => MODELOS[r.modelo] || PADROES[r.jeito];
const LUVA = { lado: 1.5, sobra: 2.5, canto: 2 }; // mm: a caixinha em volta da boca: parede de cada lado, quanto sai do nome, quina
const NOMES = { lapis: 'Lápis', caneta: 'Caneta' }, TESTE = { lapis: 'Teste de furo do lápis', caneta: 'Teste de furo da caneta' };
/** A espessura da base: a escolhida, ou a que o furo deitado pede. */
export const espessura = (r) => (anel(r) ? r.base : r.furo + 2 * r.parede);

const comFonte = (r, fonte) => ({ ...r.grupos, letras: { ...r.grupos.letras, fonte } });
/** Outro começo: troca as medidas que ainda são as do começo de antes (o que a pessoa mudou fica). */
function trocarComeco(r, antes, jeito) {
  const { fonte: velha, furos: dantes, ...de } = comecoDe(antes), { fonte, furos, ...para } = PADROES[jeito], nova = { ...r, jeito, modelo: '' };
  for (const k of Object.keys(de)) if (r[k] === de[k]) nova[k] = para[k];
  if (r.furo === dantes[antes.objeto]) nova.furo = furos[nova.objeto];
  if (r.grupos.letras.fonte === velha) nova.grupos = comFonte(r, fonte);
  return nova;
}
/** O botão de um jeito: as medidas dele, sem perder o que a pessoa mudou. */
const noJeito = (jeito) => (r) => ({ ...trocarComeco({ ...r, fazer: 'nomes' }, r, jeito), lugar: PADROES[jeito].lugar });
/** O botão de um modelo pronto: tudo como no modelo; o nome e as cores ficam. */
const comoNo = (modelo) => (r) => {
  const { fonte, furos, ...medidas } = MODELOS[modelo];
  return { ...r, ...medidas, modelo, fazer: 'nomes', jeito: 'atravessa', contorno: 'liso', furo: furos[medidas.objeto], grupos: comFonte(r, fonte) };
};

export const LAPIS = {
  id: 'lapis', nome: 'Ponteira e nome no lápis', arquivo: 'Lapis', plural: 'nomes no lápis',
  grupos: [{ id: 'letras', rotulo: 'Fonte e espaço', fonte: 'titanone', textos: ['texto'], mostrar: nomes }],
  lote: { campos: ['texto'], exemplo: 'Ana\nJoão\nMaria Clara\nPedro', dica: 'Um nome por linha (até 60).', mostrar: nomes },
  acoes: { escolar: comoNo('escolar'), tulipa: comoNo('tulipa'), fadas: comoNo('fadas'), ponteira: noJeito('baixo'), deitada: noJeito('atravessa'), anel: noJeito('anel') },
  // cada jeito começa com as medidas e a fonte que combinam com ele (o que já foi mudado fica)
  aoMudar(r, antes) {
    if (r.jeito !== antes.jeito) return trocarComeco(r, antes, r.jeito);
    if (r.objeto !== antes.objeto) return { ...r, furo: comecoDe(r).furos[r.objeto] };
    return r;
  },
  secoes: [
    { titulo: 'Comece por aqui', campos: [{ tipo: 'botoes', acao: 'modelos', rotulo: 'Modelos para lápis e caneta', botoes: [['escolar', 'Escolar'], ['tulipa', 'Caneta com tulipa'], ['fadas', 'Conto de fadas'], ['ponteira', 'Ponteira em pé'], ['deitada', 'Ponteira deitada'], ['anel', 'Anel']], dica: 'Escolar, tulipa e conto de fadas: o lápis ou a caneta passa por dentro do nome. Ponteira em pé: o lápis encaixa por baixo do nome. Deitada: o lápis passa por dentro do nome, de ponta a ponta. Anel: peça fina, com um anel do lado.' }] },
    { titulo: 'O que fazer', campos: [
      opcao('fazer', 'O que fazer', 'nomes', [['nomes', 'Nomes'], ['teste', 'Teste de furo']], { dica: 'Imprima o teste uma vez: três furos, para ver qual segura sem forçar. Depois ponha a medida boa em "Diâmetro do furo".' }),
    ] },
    { titulo: 'Furo', campos: [
      opcao('objeto', 'Para lápis ou caneta', 'lapis', [['lapis', 'Lápis'], ['caneta', 'Caneta']], { dica: 'Cada um começa com uma medida de furo. A medida muda com a marca: na dúvida, imprima o teste de furo.' }),
      opcao('jeito', 'Onde fica o furo', 'anel', [['anel', 'Anel na ponta'], ['baixo', 'Por baixo'], ['atravessa', 'De ponta a ponta']], { dica: 'Por baixo e de ponta a ponta, o lápis ou a caneta fica por dentro da base, que é mais grossa.' }),
      numero('furo', 'Diâmetro do furo', PADROES.anel.furos.lapis, 5, 14, 0.1),
      opcao('lugar', 'Altura do furo no nome', 'meio', [['nome', 'Acompanha o nome'], ['meio', 'No meio da maiúscula']], { mostrar: (r) => nomes(r) && r.jeito === 'atravessa', dica: 'Acompanhando o nome, o furo desce para a altura das letras pequenas, e a base quase não aparece em cima delas.' }),
      opcao('modelo', 'Modelo', '', [['', ''], ...Object.keys(MODELOS).map((m) => [m, m])], { mostrar: () => false }), // de onde vieram as medidas (os botões do começo)
      numero('fundura', 'Quanto entra no furo', 15, 8, 40, 1, 'mm', { mostrar: (r) => nomes(r) && baixo(r) }),
    ] },
    { titulo: 'Nome', id: 'texto', mostrar: nomes, campos: [texto('texto', 'Nome', 'Maria')] },
    { titulo: 'Tamanho', mostrar: nomes, campos: [numero('altura', 'Altura das maiúsculas', PADROES.anel.altura, 6, 40, 0.5)] },
    { titulo: 'Contorno', mostrar: nomes, campos: [campoContorno()] },
    { titulo: 'Enfeite', mostrar: nomes, campos: [{ k: 'enfeite', tipo: 'enfeite', rotulo: 'Enfeite depois do nome', padrao: 'nenhum' }, numero('tamanhoEnfeite', 'Tamanho do enfeite', 100, 60, 160, 5, '%', { nota: '100 = altura das letras', mostrar: (r) => r.enfeite !== 'nenhum' })] },
    { titulo: 'Cores (AMS)', campos: [
      filamento('filBase', 'Base', 1), filamento('filLetras', 'Letras', 4), campoDetalhe(3, nomes),
      filamento('filEnfeite', 'Enfeite', 4, { mostrar: (r) => nomes(r) && r.enfeite !== 'nenhum' }),
    ] },
    { titulo: 'Ajustes finos', fechada: true, campos: [
      numero('borda', 'Borda em volta das letras', PADROES.anel.borda, 1.2, 8, 0.1, 'mm', { mostrar: nomes }), numero('anel', 'Anel em volta do furo', 2.4, 1.6, 6, 0.1, 'mm', { mostrar: anel }),
      numero('parede', 'Parede em cima e embaixo do furo', PADROES.anel.parede, PAREDE, 4, 0.05, 'mm', { mostrar: (r) => !anel(r) }),
      numero('base', 'Espessura da base', 3, 1.6, 8, 0.2, 'mm', { mostrar: anel }), numero('relevo', 'Letras acima da base', PADROES.anel.relevo, 0.4, 4, 0.2),
      numero('engordar', 'Letras mais grossas', 0, 0, 1, 0.1, 'mm', { nota: 'engrossa o traço todo', mostrar: nomes }), campoEngrossar,
    ] },
  ],
  rotulo: (r) => (nomes(r) ? r.texto : `Teste de furo ${fmt(r.furo)} mm${r.objeto === 'caneta' ? ' (caneta)' : ''}`),
  nomeDoArquivo: (r) => (nomes(r) ? null : `Teste_furo_${r.objeto}`),
  detalhe: (r) => ({ anel: 'anel na ponta', baixo: 'furo por baixo', atravessa: 'furo de ponta a ponta' })[r.jeito],
  gerar(r, fontes) {
    const fazer = () => (nomes(r) ? gerarNome(r, fontes) : anel(r) ? gerarTeste(r, fontes) : testeDeitado(r, fontes));
    return anel(r) ? fazer() : carregarManifold().then(fazer);
  },
};

function gerarNome(r, fontes) {
  if (!r.texto.trim()) throw new ErroPlano('Digite o nome.');
  const linha = linhaDeTexto(fontes, r.grupos.letras, 'texto', r.texto, r.altura);
  const avisos = [...linha.avisos];
  if (!linha.forma.length) throw new ErroPlano('A fonte escolhida não tem essas letras.');
  const letras = conferirTraco(r.engordar ? inflar(linha.forma, r.engordar) : linha.forma, r.engrossar, avisos);
  if (r.grupos.letras.fonte === 'princesssofia' && /\p{Lu}{2}/u.test(r.texto)) avisos.push('Na fonte Princess Sofia, as maiúsculas têm voltas grandes e se embolam: escreva só a primeira letra maiúscula.');
  let enfeite = null;
  if (r.enfeite !== 'nenhum') {
    const e = enfeiteEmRelevo(r.enfeite, (r.altura * r.tamanhoEnfeite) / 100);
    enfeite = mover(e, caixa(letras).x1 + 1.2 - caixa(e).x0, r.altura / 2);
  }
  const conteudo = enfeite ? unir(letras, enfeite) : letras;
  const { cheio, borda, detalhe: comDetalhe } = prepararContorno(r.contorno, conteudo, { borda: r.borda, altura: r.altura });
  let base = semFuros(inflar(cheio, borda));
  base = unir(base, ligar(base, { largura: Math.max(3, r.altura * 0.36) }));
  const acabado = acabarContorno(r.contorno, base, { borda: r.borda });
  base = acabado.base;
  if (!anel(r)) return deitado(r, fontes, { base, letras, enfeite, detalhe: comDetalhe || acabado.detalhe }, avisos);
  // o anel do lápis, à esquerda, no meio das maiúsculas
  const rf = r.furo / 2, R = rf + r.anel, meio = r.altura / 2;
  const faixa = caixa(intersecao(base, retangulo(caixa(base).x0 - 1, meio - R, caixa(base).x1 + 1, meio + R)));
  const x = Math.min(faixa.x0 - rf + Math.min(r.borda, 1), caixa(cheio).x0 - rf - 1.2);
  base = subtrair(unir(base, capsula(x, meio, faixa.x0 + 1, meio, R)), circulo(x, meio, rf));
  const detalhe = longeDoFuro(r.contorno, comDetalhe || acabado.detalhe, x, meio, rf + 0.6);
  const { dx, dy, ...peca } = montarNome(r, { base, letras, enfeite, detalhe }, avisos, (b) => ({ fatias: [[b, 0, r.base]] }));
  return { ...peca, furo: { x: x + dx, y: meio + dy, r: rf } };
}

/** As camadas do nome, no meio da mesa. daBase(forma, dx, dy): como a base é feita. */
function montarNome(r, { base, letras, enfeite, detalhe }, avisos, daBase) {
  const c = caixa(base), dx = -(c.x0 + c.x1) / 2, dy = -(c.y0 + c.y1) / 2, z = espessura(r);
  const [b, l, e, d] = [base, letras, enfeite, detalhe].map((f) => (f ? mover(f, dx, dy) : null));
  const peca = montarPeca(`${NOMES[r.objeto]} ${r.texto.trim()}`, [
    { nome: 'Base', fil: r.filBase, ...daBase(b, dx, dy) },
    { nome: 'Letras', fil: r.filLetras, fatias: [[l, z, z + r.relevo]] },
    { nome: 'Enfeite', fil: r.filEnfeite, fatias: [[e, z, z + r.relevo]] },
    camadaDoDetalhe({ ...r, base: z }, d),
  ]);
  avisos.push(...avisosDoDetalhe(r));
  if (r.filBase === r.filLetras) avisos.push('Base e letras no mesmo filamento: o nome não vai aparecer em outra cor.');
  if (peca.medidas.largura > 246) avisos.push('A peça ficou maior que a mesa da A1 (256 mm): diminua a altura das letras.');
  return { ...peca, avisos, base: b, letras: l, formaDetalhe: d, dx, dy };
}

const cheia = (forma, z0, z1) => (m) => extrudar(m, poligonosParaExtrudar(forma), z0, z1);

/**
 * A que altura do nome passa o furo de ponta a ponta. "nome": entre o meio das letras pequenas e o
 * meio das maiúsculas, onde a parede do furo menos aparece fora do contorno.
 */
function alturaDoFuro(r, fontes, base) {
  const alto = r.altura / 2;
  if (r.lugar !== 'nome' || !/\p{Ll}/u.test(r.texto)) return alto;
  const x = linhaDeTexto(fontes, r.grupos.letras, 'texto', 'x', r.altura).forma, R = r.furo / 2 + PAREDE, c = caixa(base);
  const baixo = x.length ? Math.min(caixa(x).y1 / 2, alto) : alto;
  let melhor = null;
  for (let u = baixo; ; u = Math.min(alto, u + 0.25)) {
    const fora = area(subtrair(retangulo(c.x0 + 1.8, u - R, c.x1 - 1.8, u + R), base));
    if (!melhor || fora < melhor.fora - 1) melhor = { u, fora };
    if (u >= alto) return melhor.u;
  }
}

/** A base grossa, com o furo deitado por dentro. */
function deitado(r, fontes, { base, letras, enfeite, detalhe }, avisos) {
  const rf = r.furo / 2, cl = caixa(letras), eixo = baixo(r) ? 'y' : 'x', alto = espessura(r);
  const luva = baixo(r) ? { a: -rf - LUVA.lado, b: rf + LUVA.lado, sobra: LUVA.sobra, canto: LUVA.canto } : null;
  const furo = { eixo, r: rf, z: alto / 2, u: baixo(r) ? (cl.x0 + cl.x1) / 2 : alturaDoFuro(r, fontes, base), t0: 0, t1: r.fundura, abre0: true, abre1: !baixo(r) };
  const lugar = lugarDoFuro(furo, luva, base, letras, letras);
  base = semFuros(unir(base, lugar.reforco, luva ? formaDaLuva(furo, lugar, luva) : []));
  const vao = baixo(r) ? retangulo(lugar.u - rf, lugar.boca, lugar.u + rf, lugar.fundo) : retangulo(lugar.boca, lugar.u - rf, lugar.fundo, lugar.u + rf);
  const { dx, dy, ...peca } = montarNome(r, { base, letras, enfeite, detalhe }, avisos, (b, mx, my) => {
    const [aoLado, aoLongo] = baixo(r) ? [mx, my] : [my, mx];
    return { solidos: [comFuros([cheia(b, 0, alto)], [solidoDoFuro(furo, { ...lugar, u: lugar.u + aoLado, boca: lugar.boca + aoLongo, fundo: lugar.fundo + aoLongo })])] };
  });
  return { ...peca, vao: intersecao(mover(vao, dx, dy), peca.base), furoDeitado: { eixo, r: rf, z: alto / 2 } };
}

/** As três medidas do teste. */
const medidasDoTeste = (r) => [-1, 0, 1].map((k) => Math.round((r.furo + k * PASSO_TESTE) * 10) / 10);
/** Um número do teste, centrado em x, com o pé em y. */
function numeroEm(r, fontes, d, x, y) {
  const t = linhaDeTexto(fontes, r.grupos.letras, 'teste', fmt(d), 4.6).forma, c = caixa(t);
  return mover(t, x - (c.x0 + c.x1) / 2, y);
}

/** Uma plaquinha com três furos e a medida escrita embaixo de cada um. */
function gerarTeste(r, fontes) {
  const medidas = medidasDoTeste(r);
  const passo = r.furo + 2 * r.anel + 5, alto = r.furo + 2 * r.anel;
  let base = arredondar(retangulo(-1.5 * passo, -9, 1.5 * passo, alto), 3);
  const letras = [];
  medidas.forEach((d, i) => {
    const x = (i - 1) * passo;
    base = subtrair(base, circulo(x, alto / 2, d / 2));
    letras.push(numeroEm(r, fontes, d, x, -6.2));
  });
  const numeros = unir(...letras);
  return {
    ...montarPeca(TESTE[r.objeto], [
      { nome: 'Base', fil: r.filBase, fatias: [[base, 0, r.base]] },
      { nome: 'Medidas', fil: r.filLetras, fatias: [[numeros, r.base, r.base + r.relevo]] },
    ]),
    avisos: [], base, letras: numeros, medidasDosFuros: medidas,
  };
}

/** O teste dos furos deitados: um bloquinho com três, cada um com a medida em cima. */
function testeDeitado(r, fontes) {
  const medidas = medidasDoTeste(r), alto = espessura(r) + PASSO_TESTE, passo = r.furo + 6, fundo = 16;
  const base = arredondar(retangulo(-1.5 * passo, 0, 1.5 * passo, fundo), 2), x = (i) => (i - 1) * passo;
  const numeros = unir(...medidas.map((d, i) => numeroEm(r, fontes, d, x(i), fundo / 2 - 2.3)));
  const furos = medidas.map((d, i) => solidoDoFuro({ eixo: 'y', z: alto / 2, r: d / 2 }, { u: x(i), boca: -1, fundo: fundo + 1, dentro: 1, passa: true }));
  return {
    ...montarPeca(TESTE[r.objeto], [
      { nome: 'Base', fil: r.filBase, solidos: [comFuros([cheia(base, 0, alto)], furos)] },
      { nome: 'Medidas', fil: r.filLetras, fatias: [[numeros, alto, alto + r.relevo]] },
    ]),
    avisos: [], base, letras: numeros, medidasDosFuros: medidas,
  };
}
