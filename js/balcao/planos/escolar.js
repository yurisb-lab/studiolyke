// Chaveiro escolar (4.11h, etapa 3): o caderno com a argola, o nome em cima da régua e o
// porta-lápis na ponta. A régua acompanha o tamanho do nome (pedido do Yuri), com os risquinhos
// sempre na mesma distância, e o enfeite pousa em cima do nome, fora do acento. As medidas são as
// do arquivo dele; o caderno e o porta-lápis são desenhos do Balcão (desenhos-escolares.js).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { area, caixa, circulo, escalar, inflar, intersecao, mover, retangulo, semFuros, separar, subtrair, unir } from '../../base/formas2d.js';
import { encostar, pousar, regua } from '../../base/regua-do-nome.js';
import { desenharEnfeite } from '../enfeites.js';
import { FONTE_VERSO, desenharVerso, fatiasComVerso } from '../verso.js';
import { linhaDeTexto } from './letras.js';
import { caderno, portaLapis, pintura, LINHA } from './desenhos-escolares.js';
import { ErroPlano, conferirTraco, montarPeca, ligar, campoEngrossar, texto, numero, opcao, filamento, fmt } from './comum.js';

const LETRAS = 11.6; // a altura das letras para a qual os desenhos foram feitos
const LONGE = 1000, COMPRIDO = 246, MENOR = 0.45;
const VAO = 1.2; // entre o nome e as pontas
const FOLGA = 0.8; // quanto o fundo passa do desenho
const ARGOLA = 0.6; // a argola fica mais baixa que os desenhos
const REGUA = { y: [0, 4.9], miolo: [0.6, 4.3], passo: 1.35, largura: 0.24, inicio: 1.6, fundos: [2, 1.1, 1.5, 1.1, 1.5, 2, 1.5, 1.1, 1.5, 1.1] };
const PE_DO_NOME = REGUA.y[1] + LINHA;

export const ESCOLAR = {
  id: 'escolar', nome: 'Chaveiro escolar', arquivo: 'Escolar', plural: 'chaveiros escolares', coresLivres: true,
  grupos: [{ id: 'letras', rotulo: 'Fonte', fonte: 'fredoka', padrao: { letras: 5 }, textos: ['texto'], soFonte: true }],
  lote: { campos: ['texto'], exemplo: 'Jéssica\nJoão\nMaria Eduarda\nAna', dica: 'Um nome por linha: a régua de cada um sai do tamanho do nome. Dois iguais: Ana x2' },
  secoes: [
    { titulo: 'Nome', id: 'texto', campos: [
      texto('texto', 'Nome', 'Jéssica'),
      { k: 'maiusculas', tipo: 'marcar', rotulo: 'Tudo em maiúsculas', padrao: true },
    ] },
    { titulo: 'Tamanho e argola', campos: [
      numero('altura', 'Altura das letras', LETRAS, 9, 24, 0.1, 'mm', { dica: 'O caderno, a régua e o porta-lápis crescem junto.' }),
      opcao('furo', 'Argola', 'sim', [['sim', 'Com argola'], ['nenhum', 'Sem argola']]), numero('diametroFuro', 'Diâmetro do furo', 5, 2, 10, 0.5, 'mm', { mostrar: (r) => r.furo !== 'nenhum' }),
    ] },
    { titulo: 'Em cima do nome', campos: [{ k: 'enfeite', tipo: 'enfeite', rotulo: 'Enfeite em cima do nome', padrao: 'coracao' }] },
    { titulo: 'Verso', campos: [texto('verso', 'Gravado atrás', '', { nota: 'opcional', max: 60, exemplo: 'Ex.: 85 90000-0000', dica: 'O telefone atrás não fica à vista de quem passa, e não gasta outra cor.' })] },
    { titulo: 'Cores', id: 'cores', campos: [
      filamento('filBase', 'Fundo e linhas', 1), filamento('filLetras', 'Nome e detalhes', 4), filamento('filRegua', 'Régua', 2), filamento('filDesenhos', 'Caderno e porta-lápis', 3),
    ] },
    { titulo: 'Ajustes finos', fechada: true, campos: [
      numero('base', 'Espessura do fundo', 1.6, 1.2, 5, 0.2), numero('relevo', 'Desenhos acima do fundo', 1.2, 0.6, 3, 0.2), campoEngrossar,
    ] },
  ],
  fontesExtras: (r) => (r.verso.trim() ? [FONTE_VERSO] : []),
  rotulo: (r) => r.texto.trim(),
  detalhe: () => 'com régua',
  gerar,
};

const acima = (f) => intersecao(f, retangulo(-LONGE, REGUA.y[1] + 0.05, LONGE, LONGE));

function gerar(r, fontes) {
  const escrito = r.maiusculas ? r.texto.trim().toLocaleUpperCase('pt-BR') : r.texto.trim(), avisos = [], k = r.altura / LETRAS;
  if (!escrito) throw new ErroPlano('Digite o nome.');
  const E = caderno(), D = portaLapis(), rf = r.furo === 'nenhum' ? 0 : r.diametroFuro / 2 / k, R = rf + 1.9 / k;

  // tudo é feito para letras de 11,6 mm e muda de tamanho no fim (k)
  /** O nome entre as pontas: { branco, x (onde o porta-lápis fica) }. */
  const entre = (s) => {
    const l = linhaDeTexto(fontes, r.grupos.letras, 'texto', escrito, LETRAS * s);
    if (!l.forma.length) throw new ErroPlano('A fonte escolhida não tem essas letras.');
    // o que desce (o "g", o "ç") levanta a linha, para não cobrir a régua
    const f = mover(l.forma, 0, PE_DO_NOME - Math.min(0, caixa(l.forma).y0 + 0.4 * s)), c = inflar(f, LINHA), x = encostar(acima(E.topo), c, VAO);
    const contornado = mover(c, x, 0), ponta = acima(D.topo);
    return { branco: mover(f, x, 0), x: Math.max(encostar(contornado, ponta, VAO), encostar(acima(E.topo), ponta, VAO)), avisos: l.avisos };
  };
  const inicio = caixa(E.topo).x0 - FOLGA - (rf ? rf + R : 0), comprimento = (n) => (caixa(D.topo).x1 + n.x + FOLGA - inicio) * k;
  let s = 1, n = entre(s);
  for (let i = 0; i < 5 && comprimento(n) > COMPRIDO; i++) {
    const largura = caixa(n.branco).largura * k;
    s *= Math.max(0.05, (largura - (comprimento(n) - COMPRIDO)) / largura) * 0.995;
    if (s < MENOR) throw new ErroPlano(`"${r.texto.trim()}" é comprido demais para este chaveiro: diminua a altura das letras ou use um nome mais curto.`);
    n = entre(s);
  }
  avisos.push(...n.avisos);
  if (s < 0.99) avisos.push(`O nome ficou com letras de ${fmt(r.altura * s)} mm, para o chaveiro caber na mesa.`);

  // a pintura: a régua por trás de tudo, as pontas, o nome e o enfeite
  const p = pintura(), fim = n.x + 6, { faixa, miolo } = regua(REGUA, 1.6, fim);
  p.por(null, unir(faixa, retangulo(1, REGUA.y[0], 1.7, REGUA.y[1])), 0).por('regua', miolo, 0);
  p.juntar(E).juntar(D, n.x);
  const branco = conferirTraco(n.branco, r.engrossar, avisos);
  p.por('claro', branco);
  if (r.enfeite !== 'nenhum') {
    const e = desenharEnfeite(r.enfeite, 5.6), cheio = inflar(e.corpo, LINHA), pouso = pousar(cheio, branco), em = (f) => mover(f, pouso.x, pouso.y);
    p.por('capa', em(e.corpo));
    const miolo = e.miolo ? unir(...separar(intersecao(e.miolo, e.corpo)).filter((f) => area(f) * k * k > 0.8)) : []; // (o pontinho some na impressão)
    if (miolo.length) p.por('regua', em(miolo), 0);
  }

  // o fundo passa um pouco do desenho, numa peça só, sem buraquinho que a impressora não faz
  let fundo = inflar(p.topo, FOLGA);
  fundo = unir(fundo, ligar(fundo, { largura: 3 }));
  const furinhos = separar(subtrair(semFuros(fundo), fundo)).filter((f) => area(f) * k * k < 2);
  if (furinhos.length) fundo = unir(fundo, ...furinhos);
  let aro = [];
  if (rf) {
    const y = 9.8, x = caixa(intersecao(fundo, retangulo(-LONGE, y - rf, LONGE, y + rf))).x0 - rf, furo = circulo(x, y, rf);
    aro = subtrair(circulo(x, y, R), unir(furo, p.topo));
    fundo = subtrair(unir(fundo, circulo(x, y, R)), furo);
  }

  const c = caixa(fundo), final = (f) => escalar(mover(f, -(c.x0 + c.x1) / 2, -(c.y0 + c.y1) / 2), k);
  const base = final(fundo), topo = final(p.topo), cores = Object.fromEntries(Object.entries(p.cores).map(([nome, f]) => [nome, final(f)]));
  const z0 = r.base, z1 = z0 + r.relevo, verso = r.verso.trim() ? desenharVerso(base, r.verso, fontes, r.base) : { forma: [], avisos: [] };
  avisos.push(...verso.avisos);
  const peca = montarPeca(`Escolar ${r.texto.trim()}`, [
    { nome: 'Fundo', fil: r.filBase, fatias: [...fatiasComVerso(base, verso.forma, z0), [final(aro), z0, z0 + Math.min(ARGOLA, r.relevo)], [subtrair(topo, unir(...Object.values(cores))), z0, z1]] },
    { nome: 'Nome e detalhes', fil: r.filLetras, fatias: [[cores.claro, z0, z1]] },
    { nome: 'Régua', fil: r.filRegua, fatias: [[cores.regua, z0, z1]] },
    { nome: 'Desenhos', fil: r.filDesenhos, fatias: [[cores.capa, z0, z1]] },
  ]);
  if (r.filBase === r.filLetras) avisos.push('Fundo e nome no mesmo filamento: o nome não vai aparecer em outra cor.');
  if (r.filRegua === r.filBase) avisos.push('Régua e fundo no mesmo filamento: os risquinhos não vão aparecer.');
  return { ...peca, avisos, base, topo, cores, nome: final(branco), escala: s, detalhe: 'com régua' };
}
