// Avisos da placa (Balcão, etapa 4.12a): quando os chaveiros (ou as peças da bandeja) não
// combinam na mesma placa, explica em palavras simples, sempre na mesma ordem: o que vai
// acontecer, por quê e como resolver, com os números desta placa e botões que resolvem.
//
//   vermelho  a purga e a torre passam de 30% do peso das peças: também pergunta ao exportar
//   amarelo   as alturas são diferentes, só alguns usam a terceira cor, ou o gasto passa de 10%
//   verde     boa combinação
//
// Tudo é estimativa (js/base/purga.js): quem dá o número certo é o Bambu Studio.
// Sem tela, para os testes rodarem no Node (o desenho está em avisos-placa-tela.js).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { ajustesDaPurga, camadasDaPeca, custoDasCamadas, juntarCamadas, coresDaMascara } from '../base/purga.js';
import { gramasDaMalha, placasPorCor } from '../base/lote.js';
import { filamentoDaParte } from '../base/projeto.js';

export const VERMELHO = 0.3, AMARELO = 0.1; // quanto do peso das peças vai para o lixo
const POUCO = 0.6; // g: menos que isto não vale um aviso de gasto

/** Explicações curtas do "O que é isso?". */
export const O_QUE_E = Object.freeze({
  purga: 'Purga: ao trocar de cor, a impressora joga fora um pouco de filamento para limpar o bico. Se não limpar, uma cor mancha a outra.',
  torre: 'Torre: um bloquinho impresso ao lado das peças. É nele que a cor nova sai primeiro, até ficar firme.',
});

const semSobra = (x) => (x >= 10 ? Math.round(x / 5) * 5 : Math.max(1, Math.round(x)));
export const emMinutos = (m) => (m < 0.75 ? 'menos de 1 minuto' : `cerca de ${semSobra(m)} ${semSobra(m) === 1 ? 'minuto' : 'minutos'}`);
export const emGramas = (g) => (g < 0.75 ? 'menos de 1 g' : `cerca de ${Math.round(g)} g`);
const vezes = (n) => (n === 1 ? '1 vez' : `${n} vezes`);
const mm = (x) => `${Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mm`;

/** "Ana", "Ana e Bia", "Ana, Bia e Caio", "Ana, Bia, Caio e mais 4". */
export function juntarNomes(nomes, max = 3) {
  const l = [...new Set(nomes)];
  if (l.length === 1) return l[0];
  if (l.length <= max + 1) return `${l.slice(0, -1).join(', ')} e ${l[l.length - 1]}`;
  return `${l.slice(0, max).join(', ')} e mais ${l.length - max}`;
}

const SOMA = { trocas: 0, gramas: 0, torre: 0, lixo: 0, minutos: 0 };
const somar = (a, b) => Object.fromEntries(Object.keys(SOMA).map((k) => [k, a[k] + b[k]]));

const alturas = new WeakMap();
/** Em que altura (mm) a peça troca de cor pela primeira vez: a grossura da base. null = uma cor só. */
export function alturaDaTroca(malha) {
  if (alturas.has(malha)) return alturas.get(malha);
  const P = malha.posicoes, I = malha.indices, partes = malha.objetos.flatMap((o) => o.partes.filter((p) => !p.subtipo || p.subtipo === 'normal_part').map((p) => {
    let z = Infinity;
    for (let k = p.primeiroTriangulo * 3; k < (p.primeiroTriangulo + p.numTriangulos) * 3; k++) z = Math.min(z, P[I[k] * 3 + 2]);
    return { z, fil: filamentoDaParte(p, o) };
  }));
  const chao = partes.reduce((a, b) => (b.z < a.z ? b : a)), outras = partes.filter((p) => p.fil !== chao.fil).map((p) => p.z - chao.z);
  const h = outras.length ? Math.round(Math.min(...outras) * 100) / 100 : null;
  alturas.set(malha, h);
  return h;
}

/**
 * pecas: [{ nome, malha, detalhe (o nome tem terceira cor só dele), nivelavel (dá para igualar) }].
 * lugares: [{ placa }] de cada uma, como o montarMesa devolve. cfg: a configuração do Bambu.
 * palavras: { uma, varias } ('chaveiro', 'chaveiros').
 * Devolve { nivel, cartoes: [{ id, nivel, titulo, vai: [{ icone, texto }], porque, resolver, botoes, desenho }],
 *   custo: { trocas, gramas, torre, lixo, minutos }, peso, separado: { placas, … } }.
 */
export function analisarPlacas(pecas, lugares, { cfg = null, palavras = { uma: 'chaveiro', varias: 'chaveiros' }, separadas = false } = {}) {
  const aj = ajustesDaPurga(cfg), n = pecas.length;
  if (!n) return { nivel: '', cartoes: [], custo: { ...SOMA }, peso: 0, separado: null };
  const cam = pecas.map((p) => camadasDaPeca(p.malha, aj)), peso = pecas.reduce((s, p) => s + gramasDaMalha(p.malha, { recheio: p.recheio }).total, 0);
  const placas = [...new Set(lugares.map((l) => l.placa))].sort((a, b) => a - b).map((k) => pecas.map((_, i) => i).filter((i) => lugares[i].placa === k));
  const custoDe = (quais) => (quais.length ? { ...SOMA, ...custoDasCamadas(juntarCamadas(quais.map((i) => cam[i])), aj) } : { ...SOMA });
  const custo = placas.map(custoDe).reduce(somar, SOMA);
  const sep = placasPorCor(pecas, aj);
  const separado = { placas: sep.placas, grupos: sep.grupos.length, ...sep.grupos.map((g) => { const c = custoDe(g.quais); return { ...c, ...Object.fromEntries(Object.keys(SOMA).map((k) => [k, c[k] * g.placas])) }; }).reduce(somar, SOMA) };
  const nomes = (quais) => juntarNomes(quais.map((i) => pecas[i].nome)), varios = (quais) => new Set(quais.map((i) => pecas[i].nome)).size > 1;
  const cartoes = [], troca = pecas.map((p) => alturaDaTroca(p.malha));

  // 1. muitas trocas, que uma placa por combinação resolve
  const parte = custo.lixo / Math.max(0.1, peso), ganho = custo.lixo - separado.lixo;
  const nivelDoGasto = parte > VERMELHO ? 'vermelho' : parte > AMARELO ? 'amarelo' : '';
  if (nivelDoGasto && separado.placas > placas.length && ganho > Math.max(POUCO, custo.lixo * 0.35)) {
    const trocasDePlaca = separado.placas - 1;
    cartoes.push({
      id: 'separar', nivel: nivelDoGasto, economia: ganho,
      titulo: nivelDoGasto === 'vermelho' ? 'Atenção: esta placa vai demorar muito e desperdiçar filamento' : 'Esta placa gasta mais do que precisa',
      vai: [
        { icone: 'tempo', nome: 'Demora', texto: `${emMinutos(custo.minutos)} só trocando de cor` },
        { icone: 'lixo', nome: 'Desperdício', texto: `${emGramas(custo.lixo)} no lixo (${n === 1 ? 'a peça pesa' : `${n} ${palavras.varias} pesam`} ${Math.round(peso)} g)` },
      ],
      porque: `São ${separado.grupos} combinações de cor ou de altura na mesma placa. A impressora troca de cor umas ${vezes(semSobra(custo.trocas))}, e em cada troca joga filamento fora para limpar o bico.`,
      resolver: `Fazer uma placa para cada combinação: ${emGramas(separado.lixo)} no lixo e ${emMinutos(separado.minutos)} de troca. Você só precisa trocar a placa ${vezes(trocasDePlaca)}.`,
      botoes: [
        { acao: 'separar', rotulo: 'Separar em placas', nota: `economiza ${emGramas(ganho).replace('cerca de ', '')}` },
        { acao: 'assim', rotulo: 'Imprimir assim mesmo' },
      ],
      desenho: { tipo: 'cores', pecas: exemplos(cam, aj, sep.grupos.map((g) => g.quais[0])) },
    });
  }

  // 2. alturas diferentes: a cor troca em mais de uma altura
  const porAltura = new Map();
  troca.forEach((h, i) => { if (h == null) return; if (!porAltura.has(h)) porAltura.set(h, []); porAltura.get(h).push(i); });
  const juntas = placas.some((q) => new Set(q.map((i) => troca[i]).filter((h) => h != null)).size > 1);
  const nivelaveis = pecas.every((p, i) => troca[i] == null || p.nivelavel !== false);
  if (porAltura.size > 1 && (juntas || nivelaveis)) { // (já separadas e sem como igualar: não há o que resolver)
    const grupos = [...porAltura].sort((a, b) => b[1].length - a[1].length), [altura, muitos] = grupos[0], outros = grupos.slice(1);
    // igualando, sobra o custo dos que já têm a altura mais comum
    const depois = placas.map((q) => custoDe(q.filter((i) => muitos.includes(i) || troca[i] == null))).reduce(somar, SOMA);
    const g = Math.max(0, custo.lixo - depois.lixo), m = Math.max(0, custo.minutos - depois.minutos);
    const quem = outros.map(([h, q]) => `${nomes(q)} ${varios(q) ? 'têm' : 'tem'} base de ${mm(h)}`).join('; ');
    cartoes.push({
      id: 'alturas', nivel: 'amarelo', economia: g, quem: outros.flatMap(([, q]) => q),
      titulo: `Estes ${palavras.varias} têm alturas diferentes`.replace(/^Estes (peças|tags)/, 'Estas $1'),
      vai: juntas ? [
        { icone: 'tempo', nome: 'Demora', texto: `${emMinutos(m)} a mais` },
        { icone: 'lixo', nome: 'Desperdício', texto: `${emGramas(g)} a mais no lixo` },
      ] : [{ icone: 'placa', nome: 'Mais placas', texto: 'cada altura vai para a própria placa' }],
      porque: `${quem}; ${varios(muitos) ? 'os outros têm' : `${nomes(muitos)} tem`} ${mm(altura)}. A cor troca numa altura em cada um, e a impressora precisa parar mais vezes.`,
      resolver: nivelaveis ? 'Deixar todos com a mesma altura: a cor troca uma vez só, para todos juntos.' : 'Separar em placas: cada placa troca de cor numa altura só.',
      botoes: [
        ...(nivelaveis ? [{ acao: 'igualar', rotulo: 'Igualar as alturas', nota: juntas && g >= 0.75 ? `economiza ${Math.round(g)} g` : '' }] : []),
        ...(juntas ? [{ acao: 'separar', rotulo: 'Separar em placas' }] : []),
        { acao: 'assim', rotulo: 'Deixar assim' },
      ],
      desenho: { tipo: 'alturas', pecas: exemplos(cam, aj, [muitos[0], outros[0][1][0]]) },
    });
  }

  // 3. só alguns usam a terceira cor (o contorno próprio deles)
  const com = pecas.map((_, i) => i).filter((i) => pecas[i].detalhe), sem = pecas.map((_, i) => i).filter((i) => !pecas[i].detalhe);
  if (com.length && sem.length && com.length <= n / 2) {
    const depois = placas.map((q) => custoDe(q.filter((i) => !pecas[i].detalhe))).reduce(somar, SOMA), g = custo.lixo - depois.lixo;
    if (g > 0.3) {
      const um = !varios(com), quem = nomes(com), de = um ? `de ${quem}` : 'deles';
      cartoes.push({
        id: 'terceira', nivel: 'amarelo', economia: g, quem: com,
        titulo: um ? `Só ${quem} usa a terceira cor` : `Só ${com.length} ${palavras.varias} usam a terceira cor`,
        vai: [
          { icone: 'tempo', nome: 'Demora', texto: `${emMinutos(custo.minutos - depois.minutos)} a mais` },
          { icone: 'lixo', nome: 'Desperdício', texto: `${emGramas(g)} a mais no lixo` },
        ],
        porque: `Esse contorno tem mais uma cor. A impressora faz as mesmas trocas por ${um ? 'um só' : 'poucos'} ou por todos: o gasto é quase igual.`,
        resolver: `Tirar a terceira cor ${de}, ou aproveitar as trocas e pôr em todos.`,
        botoes: [
          { acao: 'tirar-terceira', rotulo: um ? `Tirar ${de}` : 'Tirar deles', nota: g >= 0.75 ? `economiza ${Math.round(g)} g` : '' },
          { acao: 'por-terceira', rotulo: 'Pôr em todos', nota: 'gasta quase o mesmo' },
          { acao: 'assim', rotulo: 'Deixar assim' },
        ],
        desenho: { tipo: 'cores', pecas: exemplos(cam, aj, [sem[0], com[0]]) },
      });
    }
  }

  // 4. gasta mais de 10% e nada acima explica: a terceira cor de todos, ou peças pequenas
  if (nivelDoGasto && !cartoes.length && custo.lixo > POUCO) {
    const tres = coresDaMascara(cam.reduce((s, u) => u.reduce((a, b) => a | b, s), 0)).length > 2, todos = com.length > 0;
    cartoes.push({
      id: 'gasto', nivel: 'amarelo', economia: 0,
      titulo: tres ? 'A terceira cor gasta um pouco mais' : 'As trocas de cor pesam nesta placa',
      vai: [
        { icone: 'tempo', nome: 'Demora', texto: `${emMinutos(custo.minutos)} trocando de cor` },
        { icone: 'lixo', nome: 'Desperdício', texto: `${emGramas(custo.lixo)} no lixo (${n === 1 ? 'a peça pesa' : `as ${n} peças pesam`} ${Math.round(peso)} g)` },
      ],
      porque: tres ? 'Nas camadas de cima ficam duas cores ao mesmo tempo, e a impressora vai e volta entre elas.' : 'A troca gasta o mesmo com uma peça ou com a mesa cheia.',
      resolver: `Encher a placa ajuda: a troca é a mesma para um ou para muitos.${tres && todos ? ' Sem a terceira cor, quase não há desperdício.' : ''}`,
      botoes: [...(tres && todos ? [{ acao: 'tirar-terceira', rotulo: 'Tirar de todos' }] : []), { acao: 'assim', rotulo: 'Deixar assim' }],
      desenho: { tipo: 'cores', pecas: exemplos(cam, aj, [0]) },
    });
  }

  const ordem = { vermelho: 0, amarelo: 1 };
  cartoes.sort((a, b) => ordem[a.nivel] - ordem[b.nivel] || b.economia - a.economia);
  if (!cartoes.length && n > 1) {
    const porPlaca = Math.max(...placas.map((q) => custoDe(q).trocas));
    cartoes.push({
      id: 'boa', nivel: 'verde', economia: 0, titulo: 'Boa combinação', vai: [], botoes: [], resolver: '',
      porque: porPlaca ? `Só ${porPlaca} ${porPlaca === 1 ? 'troca' : 'trocas'} de cor${placas.length > 1 ? ' em cada placa' : ''} e quase nada de desperdício.` : 'Nenhuma troca de cor.',
    });
  }
  return { nivel: cartoes.length ? cartoes[0].nivel : '', cartoes, custo, peso, separado, separadas };
}

/** Até quatro peças de lado, para o desenho: [[{ z0, z1, cor }]] (a cor que mais aparece de baixo para cima). */
function exemplos(cam, aj, quais) {
  return quais.slice(0, 4).map((i) => {
    const faixas = [];
    cam[i].forEach((mascara, k) => {
      if (!mascara) return;
      const cores = coresDaMascara(mascara), antes = faixas[faixas.length - 1];
      if (antes && antes.cores.join() === cores.join()) antes.z1 = (k + 1) * aj.camada;
      else faixas.push({ z0: k * aj.camada, z1: (k + 1) * aj.camada, cores });
    });
    return faixas;
  });
}
