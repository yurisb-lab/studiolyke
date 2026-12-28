// Nome no lápis (bloco A, etapa A2): o nome com contorno e um furo na ponta por onde o lápis
// passa. O lápis varia de marca para marca: o teste de furo imprime três medidas.

import { inflar, semFuros, unir, subtrair, capsula, circulo, retangulo, arredondar, caixa, mover, intersecao } from '../../base/formas2d.js';
import { desenharEnfeite } from '../enfeites.js';
import { avisosDoDetalhe, prepararContorno, acabarContorno, longeDoFuro } from '../contornos.js';
import { linhaDeTexto } from './letras.js';
import { ErroPlano, conferirTraco, montarPeca, ligar, campoEngrossar, campoContorno, campoDetalhe, camadaDoDetalhe, texto, numero, opcao, filamento, fmt } from './comum.js';

export const PASSO_TESTE = 0.2; // mm entre os furos do teste
const nomes = (r) => r.fazer === 'nomes';

export const LAPIS = {
  id: 'lapis', nome: 'Nome no lápis', arquivo: 'Lapis', plural: 'nomes no lápis',
  grupos: [{ id: 'letras', rotulo: 'Fonte e espaço', fonte: 'titanone', textos: ['texto'], mostrar: nomes }],
  lote: { campos: ['texto'], exemplo: 'Ana\nJoão\nMaria Clara\nPedro', dica: 'Um nome por linha (até 60).', mostrar: nomes },
  secoes: [
    { titulo: 'O que fazer', campos: [
      opcao('fazer', 'O que fazer', 'nomes', [['nomes', 'Nomes'], ['teste', 'Teste de furo']], { dica: 'Imprima o teste uma vez: três furos, para ver qual segura o lápis sem forçar. Depois ponha a medida boa em "Furo do lápis".' }),
    ] },
    { titulo: 'Nome', id: 'texto', mostrar: nomes, campos: [texto('texto', 'Nome', 'Maria')] },
    { titulo: 'Tamanho', campos: [
      numero('altura', 'Altura das maiúsculas', 11, 6, 30, 0.5, 'mm', { mostrar: nomes }),
      numero('furo', 'Furo do lápis', 7.4, 5, 14, 0.1),
    ] },
    { titulo: 'Contorno', mostrar: nomes, campos: [campoContorno()] },
    { titulo: 'Enfeite', mostrar: nomes, campos: [{ k: 'enfeite', tipo: 'enfeite', rotulo: 'Enfeite depois do nome', padrao: 'nenhum' }] },
    { titulo: 'Cores (AMS)', campos: [
      filamento('filBase', 'Base', 1), filamento('filLetras', 'Letras', 4), campoDetalhe(3, nomes),
      filamento('filEnfeite', 'Enfeite', 4, { mostrar: (r) => nomes(r) && r.enfeite !== 'nenhum' }),
    ] },
    { titulo: 'Ajustes finos', fechada: true, campos: [
      numero('borda', 'Borda em volta das letras', 2.2, 1.2, 8, 0.1, 'mm', { mostrar: nomes }), numero('anel', 'Anel em volta do lápis', 2.4, 1.6, 6, 0.1),
      numero('base', 'Espessura da base', 3, 1.6, 8, 0.2), numero('relevo', 'Letras acima da base', 1, 0.4, 4, 0.2), campoEngrossar,
    ] },
  ],
  rotulo: (r) => (nomes(r) ? r.texto : `Teste de furo ${fmt(r.furo)} mm`),
  nomeDoArquivo: (r) => (nomes(r) ? null : 'Teste_furo_lapis'),
  gerar: (r, fontes) => (nomes(r) ? gerarNome(r, fontes) : gerarTeste(r, fontes)),
};

function gerarNome(r, fontes) {
  if (!r.texto.trim()) throw new ErroPlano('Digite o nome.');
  const linha = linhaDeTexto(fontes, r.grupos.letras, 'texto', r.texto, r.altura);
  const avisos = [...linha.avisos];
  if (!linha.forma.length) throw new ErroPlano('A fonte escolhida não tem essas letras.');
  const letras = conferirTraco(linha.forma, r.engrossar, avisos);
  let enfeite = null;
  if (r.enfeite !== 'nenhum') {
    const e = desenharEnfeite(r.enfeite, r.altura).corpo;
    enfeite = mover(e, caixa(letras).x1 + 1.2 - caixa(e).x0, r.altura / 2);
  }
  const conteudo = enfeite ? unir(letras, enfeite) : letras;
  const { cheio, borda, detalhe: comDetalhe } = prepararContorno(r.contorno, conteudo, { borda: r.borda, altura: r.altura });
  let base = semFuros(inflar(cheio, borda));
  base = unir(base, ligar(base, { largura: Math.max(3, r.altura * 0.36) }));
  const acabado = acabarContorno(r.contorno, base, { borda: r.borda });
  base = acabado.base;
  // o anel do lápis, à esquerda, no meio das maiúsculas
  const rf = r.furo / 2, R = rf + r.anel, meio = r.altura / 2;
  const faixa = caixa(intersecao(base, retangulo(caixa(base).x0 - 1, meio - R, caixa(base).x1 + 1, meio + R)));
  const x = Math.min(faixa.x0 - rf + Math.min(r.borda, 1), caixa(cheio).x0 - rf - 1.2);
  base = subtrair(unir(base, capsula(x, meio, faixa.x0 + 1, meio, R)), circulo(x, meio, rf));
  const detalhe = longeDoFuro(r.contorno, comDetalhe || acabado.detalhe, x, meio, rf + 0.6);
  const c = caixa(base), dx = -(c.x0 + c.x1) / 2, dy = -(c.y0 + c.y1) / 2;
  const [b, l, e, d] = [base, letras, enfeite, detalhe].map((f) => (f ? mover(f, dx, dy) : null));
  const peca = montarPeca(`Lápis ${r.texto.trim()}`, [
    { nome: 'Base', fil: r.filBase, fatias: [[b, 0, r.base]] },
    { nome: 'Letras', fil: r.filLetras, fatias: [[l, r.base, r.base + r.relevo]] },
    { nome: 'Enfeite', fil: r.filEnfeite, fatias: [[e, r.base, r.base + r.relevo]] },
    camadaDoDetalhe(r, d),
  ]);
  avisos.push(...avisosDoDetalhe(r));
  if (r.filBase === r.filLetras) avisos.push('Base e letras no mesmo filamento: o nome não vai aparecer em outra cor.');
  return { ...peca, avisos, base: b, letras: l, formaDetalhe: d, furo: { x: x + dx, y: meio + dy, r: rf } };
}

/** Uma plaquinha com três furos e a medida escrita embaixo de cada um. */
function gerarTeste(r, fontes) {
  const medidas = [-1, 0, 1].map((k) => Math.round((r.furo + k * PASSO_TESTE) * 10) / 10);
  const passo = r.furo + 2 * r.anel + 5, alto = r.furo + 2 * r.anel;
  let base = arredondar(retangulo(-1.5 * passo, -9, 1.5 * passo, alto), 3);
  const letras = [];
  medidas.forEach((d, i) => {
    const x = (i - 1) * passo;
    base = subtrair(base, circulo(x, alto / 2, d / 2));
    const t = linhaDeTexto(fontes, r.grupos.letras, 'teste', fmt(d), 4.6).forma, c = caixa(t);
    letras.push(mover(t, x - (c.x0 + c.x1) / 2, -6.2));
  });
  const numeros = unir(...letras);
  return {
    ...montarPeca('Teste de furo do lápis', [
      { nome: 'Base', fil: r.filBase, fatias: [[base, 0, r.base]] },
      { nome: 'Medidas', fil: r.filLetras, fatias: [[numeros, r.base, r.base + r.relevo]] },
    ]),
    avisos: [], base, letras: numeros, medidasDosFuros: medidas,
  };
}
