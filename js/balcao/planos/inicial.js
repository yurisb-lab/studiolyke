// Inicial (etapa 4.7b): a letra do nome virada chaveiro, de quatro jeitos.
//
//   contorno     a letra sobre uma base que aparece em volta dela, com o miolo aberto, fechado
//                ou com um desenho no lugar (coração, estrela, flor)
//   dentro       a letra inteira, com o nome pequeno por dentro: o app acha o lugar e o ângulo
//   vazado       o nome atravessa a letra, com pontes que seguram os miolos: uma cor só
//   atravessado  a letra atrás e o nome cruzando na frente, inclinado, com contorno
// Na lista de nomes, cada um sai com a própria inicial.

import { inflar, semFuros, unir, subtrair, circulo, girar, escalar, mover, caixa, area, separar, partesFinas, tocaCirculo, textoEmForma, TRACO_MINIMO } from '../../base/formas2d.js';
import { letrasDaFonte, fichaDaFonte } from '../../base/fontes.js';
import { pontes } from '../../base/pontes.js';
import { desenharEnfeite } from '../enfeites.js';
import { raioMacio, RAIO_BASE, miolosAbertos, miolosDaForma, brilhoDasLetras } from '../acabamento.js';
import { nomeNaLetra } from './nome-na-letra.js';
import { ajusteDaPalavra, palavrasDe } from './letras.js';
import { enfeitarPingos } from '../pingos.js';
import { letraDo, linhaCentrada, cantosMacios, numaPecaSo, porArgola, camadaMacia, maiorDentro } from './pecas-de-letra.js';
import { ErroPlano, conferirTraco, montarPeca, ligar, centroDe, texto, numero, opcao, filamento, campoEngrossar, fmt } from './comum.js';

const RELEVO_NOME = 0.8; // mm: o nome dentro da letra
const NOME_PEQUENO = 3.5; // mm: maiúsculas menores que isso ficam ruins de ler
const PONTE = 1.2; // mm: o que segura o miolo do "o" no nome vazado
const comContorno = (r) => r.jeito === 'contorno', vazado = (r) => r.jeito === 'vazado', dentro = (r) => r.jeito === 'dentro' || vazado(r), atravessado = (r) => r.jeito === 'atravessado';
const furoDe = (r) => (r.furo === 'letra' && !dentro(r) ? 'argola' : r.furo);
const FONTES_DO_JEITO = { contorno: ['dynapuff', 'fredoka'], dentro: ['fredoka', 'fredoka'], vazado: ['titanone', 'keaniaone'], atravessado: ['alfaslabone', 'pacifico'] };
const GROSSURA = { dentro: 4, vazado: 2.4 }, ALTURA = { vazado: 48 }, ALTURA_COMUM = 45, TETO = { dentro: 7.5, vazado: 6 }; // mm: os de começo de cada jeito
const MARGEM = { dentro: 1.6, vazado: 2 }; // mm: do nome até a beirada
const DESENHOS = ['coracao', 'estrela', 'flor'];

export const INICIAL = {
  id: 'inicial', nome: 'Inicial', arquivo: 'Inicial', plural: 'iniciais', coresLivres: true,
  grupos: [
    { id: 'letra', rotulo: 'Fonte da letra', fonte: 'dynapuff', textos: ['letra'], soFonte: true },
    { id: 'nome', rotulo: 'Fonte do nome', fonte: 'fredoka', textos: ['texto'], mostrar: (r) => !comContorno(r) },
  ],
  textoDe: (r, k) => (k === 'letra' ? letraDo(r) : r[k]),
  lote: { campos: ['texto', 'letra'], exemplo: 'Ana\nJoão\nMaria\nPedro\nLuísa\nGabriela', dica: 'Um nome por linha: cada um sai com a própria inicial. Para outra letra: Maria; F' },
  // cada jeito começa com as fontes que combinam com ele (se ainda são as do jeito de antes)
  aoMudar(r, antes) {
    if (r.jeito === antes.jeito) return r;
    const [l0, n0] = FONTES_DO_JEITO[antes.jeito], [l1, n1] = FONTES_DO_JEITO[r.jeito];
    const troca = (g, de, para) => (g.fonte === de ? { ...g, fonte: para } : g);
    const grossura = dentro(r) && r.grossura === (GROSSURA[antes.jeito] || GROSSURA.dentro) ? GROSSURA[r.jeito] : r.grossura;
    const altura = r.altura === (ALTURA[antes.jeito] || ALTURA_COMUM) ? ALTURA[r.jeito] || ALTURA_COMUM : r.altura;
    const tetoNome = dentro(r) && r.tetoNome === (TETO[antes.jeito] || TETO.dentro) ? TETO[r.jeito] : r.tetoNome;
    return { ...r, altura, grossura, tetoNome, furo: dentro(r) && antes.furo === 'argola' ? 'letra' : furoDe(r), grupos: { letra: troca(r.grupos.letra, l0, l1), nome: troca(r.grupos.nome, n0, n1) } };
  },
  secoes: [
    { titulo: 'Jeito', campos: [opcao('jeito', 'Jeito', 'contorno', [['contorno', 'Com contorno'], ['dentro', 'Nome dentro'], ['vazado', 'Nome vazado'], ['atravessado', 'Nome atravessado']], { colunas: 2 })] },
    { titulo: 'Nome', id: 'texto', campos: [
      texto('texto', 'Nome', 'Gabriela'), texto('letra', 'Letra', '', { nota: 'vazio = a primeira do nome', max: 3, exemplo: 'Ex.: G' }),
    ] },
    { titulo: 'Tamanho', campos: [
      numero('altura', 'Altura da letra', ALTURA_COMUM, 20, 150),
      numero('tetoNome', 'Altura do nome, no máximo', TETO.dentro, 3, 25, 0.5, 'mm', { mostrar: dentro }),
      numero('larguraNome', 'Comprimento do nome', 115, 60, 180, 5, '%', { nota: 'da letra', mostrar: atravessado }),
      numero('giro', 'Inclinação do nome', 6, -30, 30, 1, '°', { mostrar: atravessado }),
      numero('sobe', 'Nome para cima', 0, -40, 40, 2, '%', { nota: 'negativo desce', mostrar: atravessado }),
    ] },
    { titulo: 'Miolo da letra', mostrar: comContorno, campos: [
      opcao('miolo', 'Miolo da letra', 'aberto', [['aberto', 'Aberto'], ['fechado', 'Fechado'], ['coracao', 'Coração'], ['estrela', 'Estrela'], ['flor', 'Flor']], { colunas: 2, dica: 'Vale para as letras com buraco: A, B, D, O, P, Q, R. O desenho sai na cor da base.' }),
    ] },
    { titulo: 'Furo', campos: [
      opcao('furo', 'Furo', 'argola', [['argola', 'Argola no canto'], ['meio', 'Argola no meio'], ['letra', 'Furo na letra', dentro], ['nenhum', 'Sem furo']], { colunas: 2, efetiva: furoDe }),
      numero('diametroFuro', 'Diâmetro do furo', 4, 2, 10, 0.5, 'mm', { mostrar: (r) => r.furo !== 'nenhum' }),
    ] },
    { titulo: 'Acabamento', mostrar: (r) => !atravessado(r), campos: [
      { k: 'macia', tipo: 'marcar', rotulo: 'Beirada macia', padrao: true },
      { k: 'brilho', tipo: 'marcar', rotulo: 'Brilho na letra', nota: 'um risquinho na cor da base', padrao: false, mostrar: comContorno },
    ] },
    { titulo: 'Cores', id: 'cores', campos: [
      filamento('filBase', 'Base', 4, { mostrar: comContorno }), filamento('filLetra', 'Letra', 2),
      filamento('filContorno', 'Contorno', 3, { mostrar: atravessado }), filamento('filNome', 'Nome', 4, { mostrar: (r) => !comContorno(r) && !vazado(r), sobre: 'filContorno' }),
    ] },
    { titulo: 'Ajustes finos', fechada: true, campos: [
      numero('borda', 'Contorno em volta', 2.6, 1.2, 8, 0.1, 'mm', { mostrar: (r) => !dentro(r) }),
      numero('base', 'Espessura da base', 3, 1.6, 10, 0.2, 'mm', { mostrar: (r) => !dentro(r) }),
      numero('relevo', 'Altura da letra sobre a base', 2, 0.6, 5, 0.2, 'mm', { mostrar: comContorno }),
      numero('grossura', 'Espessura da letra', GROSSURA.dentro, 2, 10, 0.2, 'mm', { mostrar: dentro }),
      numero('camada', 'Altura de cada camada do nome', 1.2, 0.4, 3, 0.2, 'mm', { mostrar: atravessado }),
      numero('anel', 'Anel em volta do furo', 2, 1.2, 5, 0.1), campoEngrossar,
    ] },
  ],
  rotulo: (r) => { const n = r.texto.trim(), l = r.letra.trim(); return n && l ? `${l} de ${n}` : n || l; },
  detalhe: (r) => ({ contorno: 'com contorno', dentro: 'nome dentro', vazado: 'nome vazado', atravessado: 'nome atravessado' })[r.jeito],
  gerar,
};

function gerar(r, fontes) {
  const L = letraDo(r), avisos = [];
  if (!L) throw new ErroPlano('Digite o nome, ou a letra.');
  if (!comContorno(r) && !r.texto.trim()) throw new ErroPlano('Digite o nome que vai junto da letra.');
  const letra = conferirTraco(linhaCentrada(fontes, r.grupos.letra, 'letra', L, r.altura, avisos), r.engrossar, avisos);
  const d = (comContorno(r) ? fazerContorno : dentro(r) ? fazerDentro : fazerAtravessado)(r, fontes, letra, L, avisos);
  const peca = montarPeca(`Inicial ${INICIAL.rotulo(r)}`, d.camadas);
  if (peca.medidas.largura > 246 || peca.medidas.altura > 246) throw new ErroPlano('A peça passou da mesa da A1 (256 mm): diminua a altura da letra.');
  return { ...peca, avisos, ...d };
}

/** A argola escolhida (ou nada): { base, furo }. */
const argola = (r, base, so) => (r.furo === 'nenhum' ? { base, furo: null } : porArgola(base, { lugar: r.furo === 'meio' ? 0.5 : 0.27, rf: r.diametroFuro / 2, anel: r.anel, so }));

function fazerContorno(r, fontes, letra, L, avisos) {
  let base = semFuros(inflar(letra, r.borda));
  base = unir(base, ligar(base, { largura: Math.max(4, r.altura * 0.1) }));
  let buracos = [];
  if (r.miolo === 'aberto') buracos = miolosAbertos(letra);
  else if (DESENHOS.includes(r.miolo)) {
    const cheia = semFuros(letra), miolos = miolosDaForma(letra).filter((m) => area(m) > r.altura * r.altura * 0.002);
    const desenho = (T) => desenharEnfeite(r.miolo, T).corpo;
    let feitos = [];
    for (const m of miolos) {
      // (sem encostar no que já entrou: no B ficam um em cima do outro)
      const { x, y, c } = centroDe(m);
      const e = maiorDentro(desenho, subtrair(cheia, feitos), x, y, Math.max(r.altura * 0.24, Math.max(c.largura, c.altura) * 1.15), 1.2);
      if (e) feitos = unir(feitos, e);
    }
    if (feitos.length) letra = subtrair(cheia, feitos);
    else avisos.push(`A letra ${L} não tem miolo nesta fonte: saiu sem o desenho.`);
  }
  const a = argola(r, base, base);
  base = buracos.length ? subtrair(a.base, buracos) : a.base;
  const c = caixa(letra);
  const brilho = r.brilho ? brilhoDasLetras(letra, [{ x0: c.x0, x1: c.x1 }], r.altura) : { forma: [], recuo: Infinity };
  if (r.brilho && !brilho.forma.length) avisos.push('A letra é fina demais para o brilho: aumente o tamanho ou escolha uma fonte mais cheia.');
  if (r.filBase === r.filLetra) avisos.push('Base e letra no mesmo filamento: o contorno não vai aparecer em outra cor.');
  const z = r.base + r.relevo;
  return {
    base, letra: brilho.forma.length ? subtrair(letra, brilho.forma) : letra, furo: a.furo, buracos,
    camadas: [
      { nome: 'Base', fil: r.filBase, solidos: [camadaMacia(base, 0, r.base, r.macia ? Math.min(RAIO_BASE, r.base * 0.3) : 0)] },
      { nome: 'Letra', fil: r.filLetra, solidos: [camadaMacia(letra, r.base, z, r.macia ? Math.min(raioMacio(r.relevo), brilho.recuo - 0.25) : 0, brilho.forma)] },
    ],
  };
}

/** As letras do nome, uma a uma, para o arco (mm, com maiúsculas de 10). */
function formaDaLetra(fonte, l, coracao) {
  const t = textoEmForma(fonte, l, { altura: 10, pingos: coracao }), c = coracao && enfeitarPingos(t.forma, t.glifos, 10, 'coracao');
  return c ? unir(c.letras, c.corpo) : t.forma;
}
function letrasSoltas(fontes, g, nome) {
  const saida = [];
  let x = 0;
  palavrasDe(nome).forEach((p, i) => {
    const id = ajusteDaPalavra(g, 'texto', i).fonte, fonte = fontes.get(id), { texto: limpa } = letrasDaFonte(fonte, p);
    const { glifos } = textoEmForma(fonte, limpa, { altura: 10 });
    if (i) x += 3.5;
    Array.from(limpa).forEach((l, k) => { if (glifos[k]) saida.push({ forma: formaDaLetra(fonte, l, g.coracao), x0: x + glifos[k].x0, x1: x + glifos[k].x1 }); });
    x += glifos.length ? glifos[glifos.length - 1].x1 : 0;
  });
  return saida;
}
/** Letra cursiva ligada quebraria no arco. */
const podeArco = (g) => { const f = fichaDaFonte(g.fonte); return f.estilo !== 'cursiva' || !!f.soltas; };

function fazerDentro(r, fontes, letra, L, avisos) {
  letra = numaPecaSo(cantosMacios(letra, Math.min(1.2, r.altura * 0.025)), Math.max(3, r.altura * 0.1));
  const g = r.grupos.nome, rf = r.diametroFuro / 2;
  let base = letra, furo = null, livre = letra;
  if (furoDe(r) === 'letra') {
    // o ponto alto mais à esquerda onde o furo fica com parede em volta
    let melhor = null;
    const c = caixa(letra);
    for (const anel of [r.anel, 1.2]) {
      for (const q of inflar(letra, -(rf + anel)).flat()) { const n = q.y - Math.abs(q.x - c.x0 * 1000) * 0.9; if (!melhor || n > melhor.n) melhor = { n, x: q.x / 1000, y: q.y / 1000 }; }
      if (melhor) break;
    }
    if (melhor) {
      furo = { x: melhor.x, y: melhor.y, r: rf };
      base = subtrair(letra, circulo(furo.x, furo.y, rf));
      livre = subtrair(letra, circulo(furo.x, furo.y, rf + (vazado(r) ? 0.8 : 0.4)));
    } else avisos.push('O furo não coube dentro da letra: ganhou uma argola em cima. Para furar a letra, aumente a altura ou diminua o furo.');
  }
  if (!furo && r.furo !== 'nenhum') ({ base, furo } = porArgola(letra, { lugar: r.furo === 'meio' ? 0.5 : 0.27, rf, anel: r.anel }));
  const nome = linhaCentrada(fontes, g, 'texto', r.texto, 10, avisos);
  const onde = nomeNaLetra(livre, nome, letrasSoltas(fontes, g, r.texto), { margem: MARGEM[r.jeito], teto: r.tetoNome, arco: !vazado(r) && podeArco(g) });
  if (!onde) throw new ErroPlano('O nome não coube na letra: aumente a altura dela ou escolha uma fonte mais cheia.');
  if (onde.altura < NOME_PEQUENO) avisos.push(`O nome ficou pequeno (${fmt(onde.altura)} mm): aumente a letra, escolha uma fonte mais cheia para ela ou use um nome mais curto.`);
  if (vazado(r)) return vazar(r, base, furo, onde, avisos);
  const forma = conferirTraco(onde.forma, r.engrossar, avisos);
  if (r.filLetra === r.filNome) avisos.push('Letra e nome no mesmo filamento: o nome não vai aparecer em outra cor.');
  return {
    base, letra: base, nome: forma, furo, alturaNome: onde.altura, emArco: !!onde.arco, detalhe: `nome com ${fmt(onde.altura)} mm`,
    camadas: [
      { nome: 'Letra', fil: r.filLetra, solidos: [camadaMacia(base, 0, r.grossura, r.macia ? Math.min(1, r.grossura * 0.3) : 0)] },
      { nome: 'Nome', fil: r.filNome, fatias: [[forma, r.grossura, r.grossura + RELEVO_NOME]] },
    ],
  };
}

/** O nome atravessa a letra: uma peça de uma cor só. */
function vazar(r, letra, furo, { forma, altura, angulo }, avisos) {
  const finas = partesFinas(forma, TRACO_MINIMO);
  if (finas.length && r.engrossar) forma = unir(forma, inflar(finas, TRACO_MINIMO / 2));
  else if (finas.length) avisos.push(`Há vãos com menos de ${fmt(TRACO_MINIMO)} mm no nome, que podem fechar na impressão: aumente a letra ou marque "Engrossar traços finos".`);
  let nome = girar(pontes(girar(forma, -angulo), PONTE), angulo), base = subtrair(letra, nome);
  // e o que ficou preso só por um fio (o miolo das fontes que já vêm com pontes) ganha uma também
  const presas = ligar(base, { largura: PONTE + 0.2, pescoco: 1 });
  if (presas.length) { nome = subtrair(nome, presas); base = subtrair(letra, nome); }
  // cisco entre duas letras quase encostadas: sai, em vez de cair na mesa
  const pedacos = separar(base).sort((a, b) => area(b) - area(a));
  if (pedacos.length > 1) {
    if (pedacos.slice(1).some((p) => area(p) > 1)) avisos.push('Um pedacinho da letra ficou solto e saiu: escolha outra fonte para o nome.');
    base = pedacos[0];
  }
  return {
    base, letra: base, nome, furo, alturaNome: altura, detalhe: `nome com ${fmt(altura)} mm`,
    camadas: [{ nome: 'Letra', fil: r.filLetra, solidos: [camadaMacia(unir(base, nome), 0, r.grossura, r.macia ? Math.min(1, r.grossura * 0.3) : 0, nome)] }],
  };
}

function fazerAtravessado(r, fontes, letra, L, avisos) {
  const cl = caixa(letra);
  let nome = linhaCentrada(fontes, r.grupos.nome, 'texto', r.texto, 10, avisos);
  const cn = caixa(nome);
  // o comprimento pedido, sem a altura passar de metade da letra
  const k = Math.min((Math.max(cl.largura, cl.altura * 0.7) * r.larguraNome) / 100 / cn.largura, (cl.altura * 0.5) / cn.altura);
  nome = conferirTraco(girar(escalar(nome, k), r.giro), r.engrossar, avisos);
  const { x, y } = centroDe(nome);
  nome = mover(nome, -x, (cl.altura * r.sobe) / 100 - y);
  let contorno = semFuros(inflar(nome, r.borda * 0.7));
  contorno = unir(contorno, ligar(contorno, { largura: 3 }));
  let base = unir(letra, contorno);
  base = unir(base, ligar(base, { largura: Math.max(4, r.altura * 0.1) }));
  const a = argola(r, base, letra);
  // a argola não corta o nome
  if (a.furo && tocaCirculo(contorno, a.furo.x, a.furo.y, a.furo.r + 0.5)) avisos.push('O furo encostou no nome: desça o nome ou mude o lugar da argola.');
  if (r.filContorno === r.filNome) avisos.push('Nome e contorno no mesmo filamento: o nome não vai aparecer.');
  const z1 = r.base + r.camada;
  return {
    base: a.base, letra, contorno, nome, furo: a.furo,
    camadas: [
      { nome: 'Letra', fil: r.filLetra, fatias: [[a.base, 0, r.base]] },
      { nome: 'Contorno', fil: r.filContorno, fatias: [[contorno, r.base, z1]] },
      { nome: 'Nome', fil: r.filNome, fatias: [[nome, z1, z1 + r.camada]] },
    ],
  };
}
