// Placa de encaixar (etapa 4.8b): o nome em letras soltas, cada uma no próprio vão de uma base
// de nuvem. É peça de decoração: as letras podem ser coladas.
//
// O vão tem a folga do perfil do filamento. As letras saem em placas separadas por cor. O acento
// e o pingo são presos à letra por uma barrinha que fica escondida na altura da base.

import { inflar, aliviar, unir, subtrair, intersecao, semFuros, mover, caixa, area } from '../../base/formas2d.js';
import { formaDaBase } from '../contornos.js';
import { desenharEnfeite } from '../enfeites.js';
import { raioMacio } from '../acabamento.js';
import { nuvem } from './formas-de-base.js';
import { resultadoDasPecas } from './varias-pecas.js';
import { camadaMacia } from './pecas-de-letra.js';
import { palavrasDe } from './letras.js';
import { letrasDoTexto, letraSolta, enfileirar, pecaDaLetra, coresDasLetras, camposDasCores, nomeDaLetra, avisarFaltam } from './letras-soltas.js';
import { ErroPlano, montarPeca, ligar, texto, numero, opcao, filamento, campoEngrossar, fmt } from './comum.js';

const MESA = 246; // mm
const PAREDE = 1.6; // mm entre um vão e outro (4 linhas do bico de 0,4)
const ERRO = 0.015; // mm: quanto o contorno pode mudar para ficar mais leve
const LASCA = 1.2; // mm: parede da base mais fina que isso sai
const ALTURA_MINIMA = 14; // mm: letra menor que isso fica ruim de encaixar
const DESENHO_FUNDO = 1.2; // mm: o desenho das pontas é raso
const letrasDe = (r) => letrasDoTexto(r.texto);

export const PLACA = {
  id: 'placa', nome: 'Placa de encaixar', arquivo: 'Placa', plural: 'placas', coresLivres: true,
  ajustes: { enable_support: '0' },
  grupos: [{ id: 'letra', rotulo: 'Fonte', fonte: 'fredoka', textos: ['texto'], soFonte: true, comPingo: true }],
  lote: { campos: ['texto'], exemplo: 'Helena\nDavi\nLaura', dica: 'Um nome por linha, até 20: cada um com a própria placa.', max: 20 },
  secoes: [
    { titulo: 'Nome', id: 'texto', campos: [texto('texto', 'Nome', 'Helena', { dica: 'Também aceita coração, estrela, flor e nuvem do teclado do celular.' })] },
    { titulo: 'Tamanho', campos: [
      numero('altura', 'Altura das letras', 40, ALTURA_MINIMA, 120, 1, 'mm', { nota: 'nome comprido diminui sozinho' }),
      numero('sai', 'Letras acima da base', 5, 1, 20, 0.5), numero('vao', 'Espaço entre as letras', 0, 0, 20, 0.5, 'mm', { nota: 'além do mínimo' }),
    ] },
    { titulo: 'Base', campos: [
      opcao('formato', 'Formato', 'nuvem', [['nuvem', 'Nuvem'], ['retangulo', 'Retângulo'], ['capsula', 'Cápsula'], ['contorno', 'Em volta do nome']], { colunas: 2 }),
      { k: 'enfeite', tipo: 'enfeite', rotulo: 'Desenho afundado nas pontas', padrao: 'coracao' },
    ] },
    { titulo: 'Mostrar', mostrar: (r, lote) => !lote, campos: [opcao('ver', 'Mostrar', 'montada', [['montada', 'Montada'], ['mesa', 'Na mesa']], { dica: 'Peça de decoração: um pingo de cola em cada vão deixa as letras firmes.' })] },
    { titulo: 'Cores', id: 'cores', campos: [filamento('filBase', 'Base', 4), ...camposDasCores(letrasDe, (r) => r.filBase)] },
    { titulo: 'Ajustes finos', fechada: true, campos: [
      numero('folga', 'Folga do encaixe por lado', 0.15, 0.05, 0.5, 0.05, 'mm', { dica: 'Começa com a folga do seu filamento. Se a letra não entrar, aumente 0,05.' }),
      numero('base', 'Espessura da base', 6, 3, 15, 0.5), numero('fundo', 'Fundo embaixo das letras', 2, 1, 6, 0.2), numero('margem', 'Margem em volta', 8, 3, 30),
      { k: 'macia', tipo: 'marcar', rotulo: 'Beirada macia', padrao: true }, campoEngrossar,
    ] },
  ],
  rotulo: (r) => r.texto.trim(),
  detalhe: (r) => ({ nuvem: 'nuvem', retangulo: 'retângulo', capsula: 'cápsula', contorno: 'em volta do nome' })[r.formato],
  gerar,
};

/** As letras no lugar, com "altura" mm: { letras: [{ l, forma, ligacao, i }], faltam }. */
function arrumar(r, fonte, altura, avisos) {
  const itens = [], faltam = [];
  let i = 0;
  palavrasDe(r.texto).forEach((palavra, p) => {
    if (p) itens.push(altura * 0.35);
    for (const l of letrasDoTexto(palavra)) {
      const s = letraSolta(fonte, l, altura, { engrossar: r.engrossar, coracao: r.grupos.letra.coracao, avisos });
      if (s) itens.push({ l, i, ...s }); else faltam.push(l);
      i++;
    }
  });
  const vaos = itens.map((x) => (typeof x === 'number' ? x : unir(x.forma, x.ligacao)));
  const xs = enfileirar(vaos, PAREDE + 2 * r.folga + r.vao);
  return { faltam, letras: itens.map((x, k) => (typeof x === 'number' ? null : { ...x, forma: mover(x.forma, xs[k], 0), ligacao: mover(x.ligacao, xs[k], 0), vao: mover(vaos[k], xs[k], 0) })).filter(Boolean) };
}

function gerar(r, fontes) {
  if (!r.texto.trim()) throw new ErroPlano('Digite o nome da placa.');
  const avisos = [], g = r.grupos.letra, fonte = fontes.get(g.fonte);
  const fundo = Math.min(r.fundo, r.base - 1.5);
  if (fundo < r.fundo) avisos.push(`Base fina para esse fundo: o fundo ficou com ${fmt(fundo)} mm.`);

  let altura = r.altura, feito = null;
  for (let volta = 0; volta < 8; volta++) {
    const novos = [], { letras, faltam } = arrumar(r, fonte, altura, novos);
    if (!letras.length) throw new ErroPlano('A fonte escolhida não tem essas letras.');
    const nome = unir(...letras.map((x) => x.vao)), c = caixa(nome), y = (c.y0 + c.y1) / 2;
    // um desenho em cada ponta
    let desenhos = [];
    if (r.enfeite !== 'nenhum') {
      const T = Math.min(altura * 0.5, 22), d = desenharEnfeite(r.enfeite, T).corpo, cd = caixa(d), longe = PAREDE + r.folga + 2;
      desenhos = unir(mover(d, c.x0 - longe - cd.x1, y), mover(d, c.x1 + longe - cd.x0, y));
    }
    const tudo = unir(nome, desenhos), ct = caixa(tudo), base = fazerBase(r, tudo, altura), cb = caixa(base);
    feito = { letras, faltam, desenhos, base, altura, novos, largura: cb.largura };
    if (cb.largura <= MESA && cb.altura <= MESA) break;
    // só a parte que muda com a letra encolhe; a margem fica
    const fixo = cb.largura - ct.largura, k = Math.min(0.98, ((MESA - fixo) / ct.largura) * 0.995, MESA / cb.altura);
    altura *= Math.max(0.3, k);
    if (altura < ALTURA_MINIMA) throw new ErroPlano('O nome é comprido demais para a mesa da A1: tire o desenho das pontas, diminua a margem ou use um nome mais curto.');
  }
  const { letras, desenhos } = feito;
  avisos.push(...new Set(feito.novos));
  avisarFaltam(feito.faltam, g.fonte, avisos);
  if (feito.altura < r.altura - 0.05) avisos.push(`Nome comprido: as letras ficaram com ${fmt(feito.altura)} mm para a placa caber na mesa.`);

  const cb = caixa(feito.base), dx = -(cb.x0 + cb.x1) / 2, dy = -(cb.y0 + cb.y1) / 2, no = (f) => aliviar(mover(f, dx, dy), ERRO); // (menos pontos: um lote de placas cabe no PC de 4 GB)
  const base = no(feito.base), rasos = desenhos.length ? no(desenhos) : [];
  const chaoRaso = r.base - Math.min(DESENHO_FUNDO, r.base - fundo - 0.4), aberta = aliviar(semLascas(subtrair(base, no(unir(...letras.map((x) => inflar(x.vao, r.folga)))))), ERRO), vaos = subtrair(base, aberta), topo = rasos.length ? subtrair(aberta, rasos) : aberta;
  const nome = PLACA.rotulo(r), macio = r.macia ? Math.min(0.8, r.base - chaoRaso - 0.2) : 0;
  const pecaBase = montarPeca(`Base ${nome}`, [{ nome: 'Base', fil: r.filBase, fatias: [[base, 0, fundo], [aberta, fundo, chaoRaso]],
    solidos: [camadaMacia(base, chaoRaso, r.base, Math.max(0, macio), unir(vaos, rasos))] }]);
  const grossura = r.base - fundo + r.sai, cores = coresDasLetras(r, letras.length, r.filBase);
  const soltas = letras.map((x, k) => ({ ...x, forma: no(x.forma), ligacao: no(x.ligacao), vao: no(x.vao), fil: cores[k] }));
  if (soltas.some((x) => x.fil === r.filBase)) avisos.push('Letra no mesmo filamento da base: só o relevo aparece.');
  const pecas = [{ malha: pecaBase.malha, no: { z: 0 } }, ...soltas.map((x) => ({
    // a barrinha do acento some dentro da base
    malha: pecaDaLetra(x, { nome: `${nomeDaLetra(x.l)} (${nome})`, fil: x.fil, grossura, ligacaoAte: r.base - fundo, macia: r.macia }).malha, no: { z: fundo },
  }))];
  return {
    ...resultadoDasPecas(pecas, r.ver !== 'mesa'), avisos, base, topo, vaos, rasos, letras: soltas, alturaLetra: feito.altura, grossura,
    medidas: { ...pecaBase.medidas, espessura: fundo + grossura }, detalhe: `letras de ${fmt(feito.altura)} mm`,
  };
}

/** Tira da base o que quebraria (o pino fino no meio de um "e" pequeno, a lasca entre duas letras). */
const semLascas = (f) => intersecao(f, inflar(inflar(f, -LASCA / 2), LASCA / 2 + 0.02));

/** A base em volta do nome (e dos desenhos), numa peça só. */
function fazerBase(r, tudo, altura) {
  const m = r.margem;
  if (r.formato === 'contorno') { const f = semFuros(inflar(tudo, m)); return unir(f, ligar(f, { largura: 12 })); }
  if (r.formato !== 'nuvem') return formaDaBase(r.formato, tudo, m, []);
  const c = caixa(tudo), precisa = inflar(tudo, m * 0.6), x = (c.x0 + c.x1) / 2, y = (c.y0 + c.y1) / 2;
  let f;
  // cresce até os gominhos cobrirem o nome inteiro
  for (let s = 0; s < 12; s++) {
    f = mover(nuvem(c.largura + 2 * m + s * altura * 0.05, Math.max(c.altura, altura) + 2 * m + s * altura * 0.05), x, y);
    if (area(subtrair(precisa, f)) < 0.05) break;
  }
  return f;
}
