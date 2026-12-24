// Operação: corte por plano (etapa 1.7).
//
// Um ou mais planos dividem as peças. Cada parte cortada é fechada por uma tampa
// plana (a mesma membrana do recorte pela cor, js/oficina/nucleo/membrana.js), na cor do
// filamento da parte. A pintura do Bambu continua: os triângulos que o plano não
// corta ficam como estão (com a árvore da pintura), os cortados guardam a cor, e
// os da pintura fina viram os pedaços reais antes (o corte segue o desenho).
//
// Receita: { planos: [{ origem, normal }], objetos: [índices] | null, posicao,
//            biscoito: null | { comprimento, espessura, quantos, folga },
//            pino: null | { diametro, comprimento, quantos, folga }, nome, descartar }
//   objetos:   só estes objetos (null = todos que o plano atravessa)
//   posicao:   'deitada' (cada parte deita pela face cortada, lado a lado) ou 'no-lugar'
//   biscoito:  rasgo em arco nas duas faces + biscoito solto (etapa 2.1, ver
//              conectores.js); onde não cabe, pino. comprimento 'auto' = 40 a 12 mm.
//   pino:      furos nas duas faces + pinos soltos (impressos deitados), com folga,
//              chanfro na entrada e reservatório de cola. Só onde cabe com parede.
//   ima:       (etapa 2.5a) { diametro, altura, quantos, folga }: furo do ímã de disco
//              nas duas faces (diâmetro + folga, altura + 0,2 mm de cola), sem peça solta.
//   conectores: (opcional, painel de conectores da etapa 2.1b) a lista posta à mão,
//              [{ plano, tipo, x, y, ang, C, t | D, L | D, H, folga }] no plano de cada corte
//              (x, y na base do plano). Com ela, nada é escolhido sozinho: cada um vai
//              onde está, se couber (os que não cabem ficam de fora, com o motivo).
//   limite:    (opcional, "separar isto" da etapa 2.3b) { ponto: [x, y, z], lado: 1 | −1 }:
//              corta só o contorno da seção que passa pelo ponto (a outra perna, que
//              também cruza o plano, fica inteira com o corpo). lado = onde fica a parte
//              que se solta. Só com um plano.
//   curva:     (opcional, etapa 7.4) { linha, frente }: a linha riscada no lugar do plano (ver
//              corte-curvo.js); com pino ou só cola.
//   emenda:    (opcional, etapa 2.5b) { tipo: 'degrau' | 'andorinha', altura, giro, folga }:
//              a emenda deixa de ser reta (ver emenda-perfil.js); sem conectores. Precisa
//              do manifold-3d; sem ele (ou se a malha não for fechada), corta reto e avisa.
//   descartar: '+' joga fora o lado de cima (usado pelo "pôr de pé")
//   escala:    (opcional, etapa 2.1c) { fator, objetos: [índices] }: o tamanho das peças
//              cortadas mudou DEPOIS do corte. O app guarda a mudança aqui, e o corte é
//              refeito com estes objetos já no tamanho novo (em volta do centro de baixo
//              deles juntos; os planos vão junto). Assim os conectores saem no tamanho
//              certo e a folga não muda. A lista "conectores" já está no tamanho novo.
//   caber:     (opcional, "Caber na A1" da etapa 2.4a) { deitadas }: divisão para caber na
//              mesa. Cada plano pode ter "ponto" ([x, y, z], de dentro do pedaço que ele
//              corta): o plano corta só o pedaço (dos objetos da receita) que tem o ponto,
//              assim um corte pode valer só para uma das metades do corte anterior. Depois
//              de cada plano, as cascas soltas de cada parte viram partes separadas (as
//              duas pernas de um arco). No fim, cada parte deita do jeito mais firme e baixo
//              que cabe na mesa (pela face cortada, pela face de baixo, girada na diagonal se
//              precisar), ganha o número da ordem de montagem ("Arco · 1", de baixo para
//              cima e da esquerda para a direita) e a placa é arrumada (o que não couber vai
//              para placa nova). caber.jeitos: [{ ponto, baixo }] (do planejador): o lado
//              que vai para a mesa de cada parte (a que tem o ponto) entra nas opções.
//              Com caber, cada plano também pode ter o próprio "limite" ({ ponto, lado }):
//              corta só o contorno que passa pelo ponto (etapa 2.8b).
//   boneco:    (opcional, "Dividir boneco" da etapa 7.1b, com caber) { corpo, reserva }: cada
//              plano corta só a junta que tem o ponto dele (a mancha da seção), com a normal
//              para a ponta, e tem "nome" (da parte que sai: "Braço esquerdo") e "conector"
//              ('auto', 'biscoito', 'pinos', 'pino', 'fio', 'bola' ou 'nenhum'). O que fica se chama
//              corpo. Desde a 7.1c cada plano leva também "chato" (para onde olha o lado chato
//              do pino em D) e "lado" ('E' ou 'D', gravado com o número), e boneco.fio liga o
//              pino de filamento onde não cabe outro. Sem eles (projeto antigo), sai como antes.
//              Peças que se atravessam na junta são fundidas antes. reserva (0 a 2): quantos
//              conectores soltos a mais, de cada tamanho. Ver cortar-boneco.js.
//   faixas:    (opcional, "Fatiar nas faixas" da etapa 2.8b) true: os objetos da receita são
//              cortados nas bordas das cores e cada parte ganha o filamento da cor que cobre
//              mais área dela (as tampas e os furos ficam dessa cor). Precisa da pintura.
//              Cada plano pode ter "cores" ([a, b], as duas cores da borda) e "faixa" (mm):
//              perto do corte, a outra cor da borda que ondulava para dentro da parte vira a
//              cor dela (a troca de cor fica exatamente no corte, sem endireitar antes).
// Operação pesada: roda no worker, sem volta rápida; o histórico guarda a receita.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { LevarCores } from '../../base/cor-suave.js';
import { todasAsPartes, filamentoDaParte, IDENTIDADE } from '../../base/projeto.js';
import { andarSemPosicao } from '../../base/lugar-da-imagem.js';
import { corSimples, atualizarResumo } from '../../base/pintura.js';
import { analisar, folha } from '../../base/io/pintura-bambu.js';
import { criarContexto, vizinhanca } from '../nucleo/selecao.js';
import { membranaPlanaComFuros, baseDoPlano, poligonoSimples } from '../nucleo/membrana.js';
import { ArrayCrescente } from '../../base/malha.js';
import { multiplicar } from '../../base/io/3mf.js';
import { biblioteca, temBiblioteca } from '../../base/bibliotecas.js';
import { IMPRESSORA } from '../../config.js';
import { planoDe, caixaDeObjetos, nomeDoPlano } from '../nucleo/corte.js';
import { jeitoDeCaber, casco2d, cabeNoQuadrado, ladoUtil, ordemDeMontagem } from '../nucleo/divisao.js';
import { cascas, reordenarTriangulos } from '../../base/mesa/organizar.js';
import { cabeLivre, novaPlaca, colocarNaPlaca } from '../../base/mesa/placas.js';
import { levarParaPlaca, deslocarObjeto } from '../../base/placas.js';

export { nomeDoPlano };
import { ErroRecorte, novoTrabalho, coord, criarVertice, triangulosDaParte, rotacaoParaBaixo } from './recortar.js';
import { novoLado, dentro, naRegiao, escolherConectores, conectoresManuais, aneisDoFuro, criarSolto, nomeDoConector } from './conectores.js';
import { normalizarConector, paraReceita } from '../nucleo/encaixes.js';

import { FOLGA, PAREDE, COLA, CHANFRO, PINO_PADRAO, DIAMETRO_MINIMO, BISCOITO_PADRAO, IMA_PADRAO } from '../padroes.js';
import { FICHAS } from '../fichas.js';
import { gravarEmendas } from './numeros-emenda.js';
import { curvaDaReceita, cortarNaCurva } from './corte-curvo.js';
import { emendaDaReceita, escolherPerfil, cortarComPerfil, nomeDaEmenda, FAIXA_EMENDA } from './emenda-perfil.js';
import { talaDaReceita, escolherTala, rebaixar, criarTala, nomeDaTala } from './tala.js';
import { ErroBooleana } from './booleana.js';
import { explicitarPintura, colorirPorFaixa } from './cores-faixas.js';
import { objetoDaJunta, fundirParaCortar, conectoresDaJunta, repartirCascas, avisosDasJuntas } from './cortar-boneco.js';

export { FOLGA, PAREDE, COLA, CHANFRO, PINO_PADRAO, DIAMETRO_MINIMO, BISCOITO_PADRAO };
export { medidasDoBiscoito } from './conectores.js';

const TOL = 1e-4; // mm: vértice a menos disso do plano conta como em cima dele
const TOLERANCIAS_TAMPA = [0, 0.02, 0.05, 0.1, 0.2, 0.4]; // mm
const AREA_MIUDA = 0.05; // mm²: laço menor que isso ganha tampinha própria
const AFASTAMENTO = 6; // mm entre as peças deitadas
const K = 2 ** 26; // chave de um lado (a, b) = a * K + b
const AJUSTES = [0, 0.013, -0.017, 0.031]; // se a tampa não fechar, o plano anda um tiquinho
const fmt = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/** Como colar os ímãs sem errar o polo (aparece depois de todo corte com ímã). */
export const AVISO_POLOS = 'Ímãs: antes de colar, junte os dois (eles grudam) e, sem desgrudar, marque com caneta as duas faces de fora. Cole cada um com a face marcada para dentro do furo: assim as partes se atraem.';

/** Erro que pode sumir com o plano um tiquinho deslocado (tampa que não fechou). */
class ErroTampa extends Error {}
/** (boneco) A parte encosta no corpo fora da junta. */
class ErroPresa extends ErroRecorte {}
const PASSOS_DA_JUNTA = [0, 1, -1, 2, -2]; // mm
const ALCANCES = [0, 1, 2, 4]; // mm: até onde a junta procura outros contornos da mesma emenda

export const cortar = {
  ...FICHAS['cortar'],

  aplicar(malha, p) {
    const info = cortarComPlanos(malha, p);
    return { volta: null, tela: 'refazer', info };
  },
};


// ---------------------------------------------------------------------------

/**
 * Corta a malha com os planos da receita (em sequência) e deita/arruma as partes.
 * Muda a malha só no fim (se der erro no meio, ela fica como estava).
 * Devolve { pecas: [{ nome, filamento, triangulos, deitada }], pinos, biscoitos,
 * conectores: [{ plano, tipo, x, y, ang, … }] (os que entraram), avisos, painel }.
 * painel = o que o painel de conectores mostra (a seção de cada plano e todos os
 * conectores, numerados, com cabe/motivo), no formato da receita.
 */
export function cortarComPlanos(malha, p) {
  const planos = (p.planos || []).map(planoDe);
  if (!planos.length) throw new ErroRecorte('Escolha onde cortar.');
  const posicao = p.posicao === 'no-lugar' ? 'no-lugar' : 'deitada';
  const biscoito = p.biscoito ? { ...BISCOITO_PADRAO, ...p.biscoito } : null;
  const pino = p.pino ? { ...PINO_PADRAO, ...p.pino } : null;
  const ima = p.ima ? { ...IMA_PADRAO, ...p.ima } : null;
  const avisos = [];
  // emenda com perfil (2.5b): degrau ou rabo de andorinha
  let emenda = p.descartar || p.limite ? null : emendaDaReceita(p);
  if (emenda && !temBiblioteca('manifold')) {
    avisos.push(`O ${nomeDaEmenda(emenda.tipo)} precisa de uma parte do app que não carregou (sem internet na primeira vez?): cortei reto. Tente de novo com internet.`);
    emenda = null;
  }
  const m = copiaRasa(malha);
  const alvo = p.objetos ? new Set(p.objetos) : null;
  m.objetos.forEach((o, i) => { o._origem = i; });
  // tamanho mudado depois do corte (2.1c): escala os objetos antes e os planos junto
  const escala = escalaDaReceita(p, m);
  let centro = null;
  if (escala) {
    centro = centroDeBaixo(m, escala.objetos);
    escalarObjetos(m, escala.objetos, escala.fator, centro);
    const f = escala.fator;
    planos.forEach((pl, ip) => {
      const o = p.planos[ip].origem.map((x, e) => centro[e] + f * (x - centro[e]));
      planos[ip] = planoDe({ origem: o, normal: pl.n });
    });
  }
  // corte curvo (7.4): a linha riscada na tela no lugar do plano
  const curva = curvaDaReceita(p, escala ? escala.fator : 1);
  // fatiar nas faixas (2.8b): a cor da peça fica explícita (as tampas novas não contam)
  const faixas = !!p.faixas && !p.descartar;
  if (faixas) {
    if (!m.pinturaCor) throw new ErroRecorte('Para fatiar nas faixas a peça precisa da pintura do Bambu (as cores pintadas).');
    explicitarPintura(m, m.objetos.filter((o) => !alvo || alvo.has(o._origem)));
  }
  // tala (2.5c): plaquinha por fora, atravessando a emenda (com a emenda reta)
  let tala = p.descartar || p.limite || emenda || curva ? null : talaDaReceita(p);
  const caixasOrig = m.objetos.map((_, i) => caixaDeObjetos(m, [i]));
  const nomesOrig = m.objetos.map((o) => o.nome);
  let cortados = 0;
  const conectores = [];
  // à mão (painel): a lista da receita, numerada
  const folga = (biscoito && biscoito.folga) ?? (pino && pino.folga) ?? (ima && ima.folga) ?? (emenda && emenda.folga) ?? (tala && tala.folga) ?? FOLGA;
  if (emenda) emenda = { ...emenda, folga };
  if (tala) tala = { ...tala, folga, rebaixo: temBiblioteca('manifold') };
  if (tala && !tala.rebaixo) avisos.push('O rebaixo da tala precisa de uma parte do app que não carregou (sem internet na primeira vez?): a tala ficou por cima. Tente de novo com internet.');
  const manuais = Array.isArray(p.conectores) && !p.descartar && !emenda && !curva
    ? p.conectores.map((c, i) => ({ n: i + 1, ...normalizarConector(c, folga) }))
    : null;
  const resultados = [];
  const painel = { planos: [], conectores: [], manual: !!manuais, perfis: [], talas: [] };
  let limite = null;
  if (p.limite) {
    if (planos.length !== 1) throw new ErroRecorte('O corte "só neste contorno" é com um plano só.');
    const q = p.limite.ponto.map(Number);
    limite = { ponto: escala ? q.map((x, e) => centro[e] + escala.fator * (x - centro[e])) : q, lado: p.limite.lado || 1 };
  }
  const caber = p.caber && !p.descartar ? p.caber : null;
  const noTamanho = (q) => (escala ? q.map((x, e) => centro[e] + escala.fator * (x - centro[e])) : q.map(Number));
  let semPedaco = 0;
  // dividir boneco (7.1b): as peças que se atravessam nas juntas viram um corpo só antes
  const boneco = p.boneco && caber ? { corpo: String(p.boneco.corpo || 'Corpo'), reserva: Math.max(0, Math.min(2, Math.round(Number(p.boneco.reserva)) || 0)), fio: !!p.boneco.fio, vistos: new Set() } : null;
  const movidos = [];
  const serve = (o) => !o._solto && (!alvo || alvo.has(o._origem));
  if (boneco) fundirParaCortar(m, planos.map((plano, ip) => ({ plano, ponto: noTamanho(p.planos[ip].ponto || p.planos[ip].origem) })), serve, avisos);
  planos.forEach((plano, ip) => {
    // "Caber na A1" (2.4a): o plano corta só o pedaço que tem o ponto
    let alvoDoPlano = (o) => !alvo || alvo.has(o._origem);
    const ponto = p.planos[ip].ponto;
    if (ponto && !boneco) {
      const q = escala ? ponto.map((x, e) => centro[e] + escala.fator * (x - centro[e])) : ponto.map(Number);
      const k = objetoDoPonto(m, q, alvo);
      const escolhido = k >= 0 ? m.objetos[k] : null;
      if (!escolhido) semPedaco++;
      alvoDoPlano = (o) => o === escolhido;
    }
    // limite de cada plano (2.8b): só o contorno da borda de cor
    const lp = caber && !boneco && p.planos[ip].limite && p.planos[ip].limite.ponto ? { ponto: noTamanho(p.planos[ip].limite.ponto), lado: p.planos[ip].limite.lado || 1 } : null;
    const opcoes = {
      limite: lp || limite,
      alvo: alvoDoPlano,
      conector: manuais || emenda ? null : biscoito || pino || ima ? { biscoito, pino, ima } : null,
      emenda,
      curva,
      tala,
      manuais: manuais ? manuais.filter((c) => c.plano === ip) : null,
      descartar: p.descartar || null,
      boneco: boneco && { ...boneco, tipo: p.planos[ip].conector || 'auto', medidas: { biscoito: p.biscoito, pino: p.pino, folga, chato: p.planos[ip].chato || null, fio: boneco.fio }, nome: String(p.planos[ip].nome || `Parte ${ip + 1}`), ip },
    };
    let r;
    if (boneco) {
      // um corte que não dá certo fica de fora (os outros continuam)
      const nome = opcoes.boneco.nome;
      try {
        r = cortarJunta(m, plano, noTamanho(ponto || p.planos[ip].origem), opcoes, serve);
        if (r.andou) {
          plano = planos[ip] = r.plano;
          movidos.push({ ip, nome, andou: r.andou });
        }
      } catch (e) {
        if (!(e instanceof ErroRecorte)) throw e;
        avisos.push(`"${nome}" ficou junto do corpo: ${e.message}`);
        r = { cortados: 0, conectores: [], avisos: [], regioes: [], lista: [], perfis: [], talas: [] };
      }
    } else if (faixas) {
      // nas faixas, um corte que não dá certo fica de fora (os outros continuam)
      try { r = cortarMalha(m, plano, opcoes); } catch (e) {
        if (!(e instanceof ErroRecorte)) throw e;
        avisos.push(`O ${ip + 1}º corte ficou de fora: ${e.message}`);
        r = { cortados: 0, conectores: [], avisos: [], regioes: [], lista: [], perfis: [], talas: [] };
      }
    } else r = cortarMalha(m, plano, opcoes);
    cortados += r.cortados;
    for (const c of r.conectores) conectores.push({ ...c, plano: ip });
    for (const pf of r.perfis || []) painel.perfis.push({ ...pf, plano: ip });
    for (const t of r.talas || []) painel.talas.push({ ...t, plano: ip });
    for (const a of r.avisos) if (!avisos.includes(a)) avisos.push(a);
    resultados.push(r);
    painel.planos.push({ origem: [...plano.origem], normal: [...plano.n], regioes: r.regioes, ...(boneco ? { nome: opcoes.boneco.nome } : {}) });
    if (caber && !boneco && r.cortados) separarCascas(m);
  });
  if (semPedaco) avisos.push(`${semPedaco === 1 ? 'Um corte não achou' : `${semPedaco} cortes não acharam`} o pedaço dele e ficou de fora. Confira as partes.`);
  if (manuais) {
    for (const c of manuais) {
      if (c.plano >= planos.length) c.motivo = 'fora';
      const item = resultados[c.plano] && resultados[c.plano].lista.find((x) => x.c === c);
      const motivo = item ? (item.feito ? null : item.motivo || 'fora') : 'fora';
      painel.conectores.push({ ...paraReceita(c), n: c.n, cabe: !motivo, motivo });
    }
    const fora = painel.conectores.filter((c) => !c.cabe).map((c) => c.n);
    if (fora.length) avisos.push(`${fora.length === 1 ? `O conector ${fora[0]} não coube e ficou de fora` : `Os conectores ${fora.join(', ')} não couberam e ficaram de fora`}: veja no painel de conectores.`);
  } else {
    conectores.forEach((c, i) => painel.conectores.push({ ...paraReceita(c), n: i + 1, cabe: true, motivo: null, parte: c.parte }));
  }
  if (movidos.length) avisos.push(`Movi um pouco o corte de: ${movidos.map((x) => `${x.nome} (${fmt(Math.abs(x.andou))} mm)`).join(', ')}. Ali a emenda fecha e o encaixe cabe melhor.`);
  if (!cortados && boneco) throw new ErroRecorte(`Não deu para soltar nenhuma parte. ${avisos.join(' ')}`);
  if (!cortados) throw new ErroRecorte('O plano não atravessa a peça: não há nada para cortar. Mova o plano para dentro dela.');
  let cores = null;
  if (faixas) {
    // a borda de cor de cada corte (a faixa de pintura que ondulava em volta dela)
    const bordas = planos.map((pl, ip) => {
      const q = p.planos[ip];
      if (!Array.isArray(q.cores) || q.cores.length !== 2) return null;
      return { n: pl.n, off: pl.off, base: baseDoPlano(pl.n), cores: q.cores.map(Number), faixa: (Number(q.faixa) || 2) * (escala ? escala.fator : 1) + 0.5 };
    }).filter(Boolean);
    cores = colorirPorFaixa(m, m.objetos.filter((o) => o._cortado && !o._solto && (!alvo || alvo.has(o._origem))), bordas);
  }
  const saida = { grupos: [], objetos: [] };
  const dicas = caber && Array.isArray(caber.jeitos) ? caber.jeitos.filter((j) => j && j.ponto && j.baixo).map((j) => ({
    ponto: escala ? j.ponto.map((x, e) => centro[e] + escala.fator * (x - centro[e])) : j.ponto.map(Number),
    baixo: j.baixo.map(Number),
  })) : [];
  const pecas = caber
    ? posicionarParaCaber(m, caixasOrig, nomesOrig, planos, saida, caber, avisos, dicas, conectores, boneco && { corpo: boneco.corpo, nomes: painel.planos.map((q) => q.nome), lados: p.planos.map((q) => (q.lado === 'E' || q.lado === 'D' ? q.lado : '')) })
    : posicionar(m, posicao, caixasOrig, nomesOrig, planos, p.descartar ? null : 'nomear', saida, avisos);
  // o que o app precisa para mudar o tamanho depois (2.1c): quais objetos foram cortados
  // (antes do corte), em volta de que ponto, e quais objetos saíram do corte
  painel.objetos = escala ? [...escala.objetos] : saida.grupos;
  painel.centro = centro || centroDeCaixas(saida.grupos.map((g) => caixasOrig[g]));
  painel.saida = saida.objetos;
  painel.escala = escala ? escala.fator : 1;
  for (const k of ['posicoes', 'indices', 'objetos', 'placas', 'pinturaCor', 'pinturaOutros', 'corSuave']) malha[k] = m[k];
  if (malha.arquivo3mf) malha.arquivo3mf.ordemPreservada = false;
  if (malha.pinturaCor) atualizarResumo(malha);
  const dicaTala = painel.talas.length ? ' A emenda fica com a tala.' : ' Experimente a tala (marque "Tala por fora" no corte): uma plaquinha colada por fora, atravessando a emenda.';
  if (boneco && !manuais) avisos.push(...avisosDasJuntas(painel.planos.map((q, ip) => { const l = conectores.filter((c) => c.plano === ip); return { nome: q.nome, cortou: resultados[ip].cortados > 0, tipo: p.planos[ip].conector || 'auto', conectores: l.length, gira: l.length === 1 && ((l[0].tipo === 'pino' && !l[0].chato) || l[0].tipo === 'fio'), fio: l.filter((c) => c.tipo === 'fio').map((c) => c.L), bola: l.some((c) => c.tipo === 'bola') }; })));
  if (manuais || boneco || curva) { /* já avisou */ } else if (biscoito && !conectores.length) avisos.push(`Não coube nenhum biscoito nem pino: a seção é pequena ou fina demais (precisa de 1,2 mm de parede em volta do encaixe).${dicaTala}`);
  else if (pino && !conectores.length) avisos.push(`Não coube nenhum pino: a seção é pequena ou fina demais (precisa de 1,2 mm de parede em volta do furo).${dicaTala}`);
  else if (ima && !conectores.length) avisos.push(`Não coube nenhum ímã: a seção é pequena ou rasa demais (o furo precisa de 1,2 mm de parede em volta e no fundo).${dicaTala}`);
  const pinos = conectores.filter((c) => c.tipo === 'pino').length;
  const imas = conectores.filter((c) => c.tipo === 'ima').length;
  const fios = conectores.filter((c) => c.tipo === 'fio').length;
  const bolas = conectores.filter((c) => c.tipo === 'bola').length;
  if (imas) avisos.push(AVISO_POLOS);
  const r = { pecas, pinos, imas, fios, bolas, biscoitos: conectores.length - pinos - imas - fios - bolas, conectores, avisos, painel, perfis: painel.perfis.length, talas: painel.talas.length };
  if (saida.emendas) r.emendas = saida.emendas;
  // a receita guarda o corte onde ele ficou (refazer dá o mesmo resultado)
  if (movidos.length) {
    const f = escala ? escala.fator : 1, andar = (q, x) => q.map((c, e) => c + (planos[x.ip].n[e] * x.andou) / f);
    r.receita = { ...p, planos: p.planos.map((q, ip) => { const x = movidos.find((y) => y.ip === ip); return x ? { ...q, origem: andar(q.origem, x), ponto: andar(q.ponto || q.origem, x) } : q; }) };
  }
  if (boneco) r.juntas = painel.planos.map((q, ip) => ({ nome: q.nome, cortou: resultados[ip].cortados > 0, conectores: conectores.filter((c) => c.plano === ip).map(nomeDoConector) }));
  if (cores) r.cores = cores.map((c) => ({ nome: c.objeto.nome, filamento: c.filamento, parte: Math.round(c.parte * 100) / 100, limpos: c.limpos }));
  return r;
}

// ---------------------------------------------------------------------------
// tamanho mudado depois do corte (etapa 2.1c)

export const ESCALA_MIN = 0.01;
export const ESCALA_MAX = 100;

/** { fator, objetos } da receita (null = sem mudança de tamanho). */
function escalaDaReceita(p, m) {
  const e = p.escala;
  if (!e) return null;
  const fator = Number(e.fator);
  if (!(fator >= ESCALA_MIN && fator <= ESCALA_MAX)) throw new ErroRecorte('Tamanho fora do possível: confira a medida.');
  if (Math.abs(fator - 1) < 1e-9) return null;
  const objetos = [...new Set(e.objetos || [])].filter((io) => Number.isInteger(io) && io >= 0 && io < m.objetos.length).sort((a, b) => a - b);
  if (!objetos.length) return null;
  return { fator, objetos };
}

/** Centro de baixo da caixa de várias caixas. */
function centroDeCaixas(caixas) {
  const ok = caixas.filter((c) => c && Number.isFinite(c.min[0]));
  if (!ok.length) return [0, 0, 0];
  const lo = [0, 1, 2].map((e) => Math.min(...ok.map((c) => c.min[e])));
  const hi = [0, 1].map((e) => Math.max(...ok.map((c) => c.max[e])));
  return [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]];
}

function centroDeBaixo(m, objetos) {
  return centroDeCaixas(objetos.map((io) => caixaDeObjetos(m, [io])));
}

/** Escala os objetos (vértices e posição na placa) em volta de c. Copia as posições antes. */
function escalarObjetos(m, objetos, f, c) {
  const p = m.posicoes = m.posicoes.slice();
  const idx = m.indices;
  const feito = new Uint8Array(p.length / 3);
  for (const io of objetos) {
    const o = m.objetos[io];
    for (let i = o.primeiroTriangulo * 3, fim = (o.primeiroTriangulo + o.numTriangulos) * 3; i < fim; i++) {
      const v = idx[i];
      if (feito[v]) continue;
      feito[v] = 1;
      for (let e = 0; e < 3; e++) p[v * 3 + e] = c[e] + f * (p[v * 3 + e] - c[e]);
    }
    const T = [f, 0, 0, 0, f, 0, 0, 0, f, c[0] * (1 - f), c[1] * (1 - f), c[2] * (1 - f)];
    if (o.matriz) o.matriz = multiplicar(o.matriz, T);
    else andarSemPosicao(o, T);
  }
}

function copiaRasa(malha) {
  return {
    ...malha,
    objetos: malha.objetos.map((o) => ({ ...o, partes: o.partes.map((x) => ({ ...x })) })),
    placas: malha.placas.map((pl) => ({ ...pl, objetos: [...pl.objetos] })),
  };
}

function cortarMalha(m, plano, opcoes) {
  let ultimo = null;
  for (const aj of AJUSTES) {
    try {
      return cortarUmaVez(m, aj ? { ...plano, off: plano.off + aj } : plano, opcoes);
    } catch (e) {
      if (!(e instanceof ErroTampa)) throw e;
      ultimo = e;
    }
  }
  throw new ErroRecorte(ultimo.message);
}

/**
 * (boneco, 7.1b) Corta uma junta. Se a tampa não fecha, ou se nenhum encaixe cabe ali, tenta
 * o plano 1 ou 2 mm para o lado; o pino de filamento só fica se nem assim couber um melhor.
 * Devolve o que cortarMalha devolve, com { plano, andou (mm) }.
 */
function cortarJunta(m, plano0, ponto0, opcoes, serve) {
  const querEncaixe = !opcoes.manuais && opcoes.boneco.tipo !== 'nenhum';
  const tentar = (andou, ensaio, alvo = m) => {
    const n = plano0.n, anda = (q) => q.map((x, e) => x + andou * n[e]);
    const plano = andou ? { n, off: plano0.off + andou, origem: anda(plano0.origem) } : plano0;
    const a = objetoDaJunta(m, plano, anda(ponto0), serve);
    if (!a) throw new ErroRecorte('o corte não passa pela peça.');
    for (const alcance of ALCANCES) {
      const limite = { junta: alcance ? a.junta.alargar(alcance) : a.junta, lado: 1 };
      try {
        return { ...cortarMalha(alvo, plano, { ...opcoes, limite, ensaio, alvo: (o) => o === a.objeto }), plano, andou };
      } catch (e) {
        if (!(e instanceof ErroPresa) || alcance === ALCANCES[ALCANCES.length - 1]) throw e;
      }
    }
    return null;
  };
  const soFio = (r) => r.conectores.every((c) => c.tipo === 'fio');
  let erro = null, serveAssim = null, comFio = null;
  for (const andou of PASSOS_DA_JUNTA) {
    try {
      // no lugar pedido quase sempre dá: já corta (numa cópia rasa); os outros são só ensaio
      const copia = andou ? null : { ...m }, r = tentar(andou, !!andou, copia || m);
      if (r.conectores.length && soFio(r) && opcoes.boneco.tipo !== 'fio') {
        if (comFio == null) comFio = andou;
        continue;
      }
      if (!querEncaixe || r.conectores.length) {
        if (andou) return tentar(andou, false);
        Object.assign(m, copia);
        return r;
      }
      if (serveAssim == null) serveAssim = andou;
    } catch (e) {
      if (!(e instanceof ErroRecorte)) throw e;
      if (!erro) erro = e;
    }
  }
  if (comFio != null) serveAssim = comFio;
  if (serveAssim == null) throw erro;
  return tentar(serveAssim, false);
}

// ---------------------------------------------------------------------------
// um plano

function cortarUmaVez(m, plano, { alvo, conector, manuais, descartar, limite = null, emenda = null, curva = null, tala = null, boneco = null, ensaio = false }) {
  const { n, off } = plano;
  const earcut = biblioteca('earcut');
  const trab = novoTrabalho(m);
  const P = m.posicoes, idx = m.indices, nV0 = trab.nV0;
  const dist0 = new Float64Array(nV0);
  for (let v = 0; v < nV0; v++) dist0[v] = P[v * 3] * n[0] + P[v * 3 + 1] * n[1] + P[v * 3 + 2] * n[2] - off;
  const dv = (v) => (v < nV0 ? dist0[v] : coord(trab, v, 0) * n[0] + coord(trab, v, 1) * n[1] + coord(trab, v, 2) * n[2] - off);
  const sg = (v) => { const d = dv(v); return d > TOL ? 1 : d < -TOL ? -1 : 0; };
  const geo = { plano, n, off, base: baseDoPlano(n), dv, sg, limite: null };
  if (limite && limite.junta) geo.limite = limite; // a junta do boneco (7.1b)
  else if (limite) {
    const { u, v } = geo.base, q = limite.ponto;
    geo.limite = { x: q[0] * u[0] + q[1] * u[1] + q[2] * u[2], y: q[0] * v[0] + q[1] * v[1] + q[2] * v[2], lado: limite.lado || 1 };
  }
  const partes = todasAsPartes(m);
  if (curva) {
    const r = cortarNaCurva(trab, partes, geo, curva, alvo), total = r.cortado.reduce((a, b) => a + b, 0);
    montarResultado(m, trab, r.porParte, r.cortado, r.soltos, descartar);
    return { cortados: total, conectores: r.soltos.map(({ lado, fil, objeto, nomeParte, ...c }) => ({ ...c, parte: nomeParte })), avisos: r.avisos, regioes: [], lista: [], perfis: [], talas: [] };
  }
  const porParte = new Array(partes.length).fill(null);
  const cortado = new Uint8Array(m.objetos.length);
  const lista = manuais ? manuais.map((c) => ({ c, feito: false, motivo: null })) : null;
  const comum = { ctx: null, earcut, conector, lista, avisos: [], soltos: [], regioes: [], emenda, perfis: [], tala, talas: [], boneco, pedacos: [], novos: new Set() };

  partes.forEach(({ parte, objeto, indiceObjeto }, k) => {
    porParte[k] = { lado: ladoDaParte(parte, idx, dv, sg) };
    if (porParte[k].lado === 'ambos' && alvo(objeto)) cortado[indiceObjeto] = 1;
  });
  let cortados = 0;
  partes.forEach(({ indiceObjeto }, k) => {
    if (!cortado[indiceObjeto]) return;
    if (porParte[k].lado === 'ambos' || (boneco && ehNormal(partes[k].parte))) porParte[k] = cortarParte(trab, geo, partes, k, comum);
  });
  if (boneco) {
    if (!comum.regioes.length) throw new ErroTampa('não achei a junta neste plano.');
    if (ensaio) return { cortados: 1, conectores: comum.soltos, avisos: [], regioes: [], lista: [], perfis: [], talas: [] };
    repartirCascas(trab, geo, comum.pedacos, geo.limite.lado);
    // o que não foi cortado entra no lado dele; parte inteira de um lado vai como estava
    const caixa = caixaVazia();
    for (const { L, nL, lab, origDe, estDe, r, k } of comum.pedacos) {
      let n1 = 0, n0 = 0;
      for (let i = 0; i < nL; i++) if (lab[i] === 1) n1++; else if (lab[i] === -1) n0++;
      if (!r.menos.n && !r.mais.n && (!n1 || !n0)) porParte[k] = { lado: n1 ? '+' : '-' };
      else for (let i = 0; i < nL; i++) if (lab[i] === 1 || lab[i] === -1) (lab[i] > 0 ? r.mais : r.menos).push(L[i * 3], L[i * 3 + 1], L[i * 3 + 2], origDe(i), estDe(i));
      for (let i = 0; i < nL; i++) if (lab[i] === geo.limite.lado) for (let e = 0; e < 3; e++) crescerCaixa(caixa, trab, L[i * 3 + e]);
    }
    partes.forEach(({ parte, indiceObjeto }, k) => {
      if (!cortado[indiceObjeto] || ehNormal(parte)) return;
      const junto = porParte[k].lado === '+' && centroDaParte(m, parte).every((x, e) => x >= caixa.min[e] - 0.5 && x <= caixa.max[e] + 0.5);
      porParte[k] = { lado: junto ? '+' : '-' };
    });
    // de reserva: um ou dois conectores a mais de cada tamanho
    for (const c of [...comum.soltos]) {
      const nome = nomeDoConector(c);
      if (!c.lado || boneco.vistos.has(nome) || comum.novos.has(nome)) continue;
      comum.novos.add(nome);
      for (let i = 0; i < boneco.reserva; i++) comum.soltos.push({ ...c, lado: criarSolto(trab, c), nome: `${nome} (reserva)`, reserva: true });
    }
  } else if (geo.limite) {
    // só neste contorno: as outras partes dos objetos cortados vão inteiras, com a
    // parte solta se estiverem dentro da caixa dela, senão com o resto
    if (!comum.limbo) throw new ErroTampa('Não achei o contorno escolhido neste plano. Marque a parte de novo e toque em "Separar isto".');
    const { lado, caixa } = comum.limbo;
    partes.forEach(({ parte, indiceObjeto }, k) => {
      if (!cortado[indiceObjeto] || porParte[k].lado === 'ambos') return;
      const c = centroDaParte(m, parte);
      const junto = c.every((x, e) => x >= caixa.min[e] - 0.5 && x <= caixa.max[e] + 0.5);
      porParte[k] = { lado: (junto ? lado : -lado) > 0 ? '+' : '-' };
    });
  }
  for (const c of cortado) cortados += c;
  if (!cortados) return { cortados: 0, conectores: [], avisos: [], regioes: [], lista: lista || [], perfis: [], talas: [] };
  const antes = m.objetos.length;
  montarResultado(m, trab, porParte, cortado, [...comum.soltos, ...comum.talas], descartar);
  if (boneco) {
    m.objetos[antes]._boneco = boneco.ip; // a parte que saiu
    for (const x of comum.novos) boneco.vistos.add(x);
  }
  const conectores = comum.soltos.filter((c) => !c.reserva).map(({ lado, fil, objeto, nomeParte, ...c }) => ({ ...c, parte: nomeParte }));
  const talas = comum.talas.map(({ lado, fil, objeto, nomeParte, ...t }) => ({ ...t, parte: nomeParte }));
  return { cortados, conectores, avisos: comum.avisos, regioes: comum.regioes, lista: lista || [], perfis: comum.perfis, talas };
}

const ehNormal = (parte) => !parte.subtipo || parte.subtipo === 'normal_part';

/** '+', '−' ou 'ambos' (modificadores e partes negativas vão inteiros para o lado do centro). */
function ladoDaParte(parte, idx, dv, sg) {
  const t0 = parte.primeiroTriangulo, t1 = t0 + parte.numTriangulos;
  if (parte.subtipo && parte.subtipo !== 'normal_part') {
    let s = 0, c = 0;
    for (let k = t0 * 3; k < t1 * 3; k++) { s += dv(idx[k]); c++; }
    return c && s / c > 0 ? '+' : '-';
  }
  let pos = false, neg = false;
  for (let k = t0 * 3; k < t1 * 3 && !(pos && neg); k++) {
    const s = sg(idx[k]);
    if (s > 0) pos = true;
    else if (s < 0) neg = true;
  }
  return pos && neg ? 'ambos' : pos ? '+' : '-';
}

/**
 * Corta uma parte: os dois lados, as tampas (com os furos dos conectores) e os conectores.
 * Devolve { lado: 'ambos', menos, mais, areaMenos, areaMais }.
 */
function cortarParte(trab, geo, partes, k, comum) {
  const m = trab.malha;
  const { parte, objeto } = partes[k];
  const junta = geo.limite && geo.limite.junta;
  const nome = junta ? comum.boneco.nome : objeto.partes.length > 1 ? `${objeto.nome} › ${parte.nome}` : objeto.nome;
  const cor = m.pinturaCor;
  const idx = m.indices;
  const { dv, sg, n } = geo;
  const t0 = parte.primeiroTriangulo, t1 = t0 + parte.numTriangulos;
  const faixa = comum.emenda ? FAIXA_EMENDA : 0;
  const cruza = faixa ? (t) => {
    // emenda com perfil: tudo o que encosta na faixa em volta do plano pode ser cortado
    let lo = Infinity, hi = -Infinity;
    for (let e = 0; e < 3; e++) { const d = dv(idx[t * 3 + e]); if (d < lo) lo = d; if (d > hi) hi = d; }
    return lo <= faixa && hi >= -faixa;
  } : (t) => {
    let p = false, q = false;
    for (let e = 0; e < 3; e++) { const s = sg(idx[t * 3 + e]); if (s > 0) p = true; else if (s < 0) q = true; }
    return p && q;
  };

  // 1. a pintura fina cortada vira os pedaços reais (o corte segue o desenho)
  let L, O = null, E = null;
  let finos = null;
  // (boneco: só os da junta, os outros ficam com a pintura inteira)
  const longe = junta ? longeDaJunta(m, geo, junta) : null;
  if (cor) for (let t = t0; t < t1; t++) if (cruza(t) && !(longe && longe(t)) && corSimples(cor, t) === -1) (finos || (finos = [])).push(t);
  if (finos) {
    if (!comum.ctx) comum.ctx = criarContexto(m);
    const mascara = new Uint8Array(idx.length / 3);
    for (const t of finos) mascara[t] = 1;
    const w = triangulosDaParte(trab, comum.ctx, mascara, k);
    L = w.L; O = w.orig; E = w.est;
  } else {
    L = idx.subarray(t0 * 3, t1 * 3);
  }
  const nL = L.length / 3;
  const origDe = (i) => (O ? O[i] : t0 + i);
  const estDe = (i) => (E ? E[i] : 0);
  const corDe = (i) => {
    const o = origDe(i);
    if (o < 0) return estDe(i);
    if (!cor) return 0;
    const s = corSimples(cor, o);
    if (s >= 0) return s;
    if (s === -1) return analisar(cor.codigos, cor.inicio[o], cor.inicio[o + 1]).dominante;
    return 0;
  };
  const pos = (v, e) => coord(trab, v, e);
  const normalDot = (a, b, c) => {
    const ux = pos(b, 0) - pos(a, 0), uy = pos(b, 1) - pos(a, 1), uz = pos(b, 2) - pos(a, 2);
    const vx = pos(c, 0) - pos(a, 0), vy = pos(c, 1) - pos(a, 1), vz = pos(c, 2) - pos(a, 2);
    return (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
  };
  let vol = 0;
  for (let i = 0; i < nL; i++) {
    const a = L[i * 3], b = L[i * 3 + 1], c = L[i * 3 + 2];
    vol += pos(a, 0) * (pos(b, 1) * pos(c, 2) - pos(b, 2) * pos(c, 1)) - pos(a, 1) * (pos(b, 0) * pos(c, 2) - pos(b, 2) * pos(c, 0)) + pos(a, 2) * (pos(b, 0) * pos(c, 1) - pos(b, 1) * pos(c, 0));
  }
  const sinal = vol < 0 ? -1 : 1; // malha "do avesso" (STL com as normais para dentro)

  // 2. os dois lados (triângulos cortados viram 1 + 2 triângulos, sem "T")
  const inter = new Map();
  const noLado = (a, b) => {
    const lo = a < b ? a : b, hi = a < b ? b : a;
    const chave = lo * K + hi;
    let v = inter.get(chave);
    if (v === undefined) {
      const dl = dv(lo), dh = dv(hi);
      const t = dl / (dl - dh);
      v = criarVertice(trab, pos(lo, 0) + (pos(hi, 0) - pos(lo, 0)) * t, pos(lo, 1) + (pos(hi, 1) - pos(lo, 1)) * t, pos(lo, 2) + (pos(hi, 2) - pos(lo, 2)) * t, false);
      inter.set(chave, v);
    }
    return v;
  };
  // anel: (só no corte "só neste contorno") os pontos do contorno escolhido; os
  // triângulos cortados fora dele ficam inteiros (vão para "inteiros")
  const dividir = (anel) => {
    const menos = novoLado(nL), mais = novoLado(nL);
    const inteiros = anel ? [] : null, noAnel = anel ? new Uint8Array(nL) : null;
    const V = [0, 0, 0], S = [0, 0, 0];
    for (let i = 0; i < nL; i++) {
      V[0] = L[i * 3]; V[1] = L[i * 3 + 1]; V[2] = L[i * 3 + 2];
      S[0] = sg(V[0]); S[1] = sg(V[1]); S[2] = sg(V[2]);
      const p = S[0] > 0 || S[1] > 0 || S[2] > 0, q = S[0] < 0 || S[1] < 0 || S[2] < 0;
      if (anel) {
        let corta = false;
        if (p && q) {
          for (let a = 0; a < 3 && !corta; a++) {
            const b = (a + 1) % 3;
            if (S[a] * S[b] < 0) {
              const lo = V[a] < V[b] ? V[a] : V[b], hi = V[a] < V[b] ? V[b] : V[a];
              const w = inter.get(lo * K + hi);
              if (w !== undefined && anel.has(w)) corta = true;
            } else if (S[a] === 0 && anel.has(V[a])) corta = true;
          }
        }
        if (!corta) { inteiros.push(i); continue; }
        noAnel[i] = 1;
      } else if (p !== q) { (p ? mais : menos).push(V[0], V[1], V[2], origDe(i), estDe(i)); continue; }
      if (!p) {
        // deitado em cima do plano: fica com o lado que ele "tampa"
        (normalDot(V[0], V[1], V[2]) * sinal > 0 ? menos : mais).push(V[0], V[1], V[2], origDe(i), estDe(i));
        continue;
      }
      const e = corDe(i);
      for (const [s, alvo] of [[1, mais], [-1, menos]]) {
        const poli = [];
        for (let a = 0; a < 3; a++) {
          const b = (a + 1) % 3;
          if (S[a] !== -s) poli.push(V[a]);
          if (S[a] * S[b] < 0) poli.push(noLado(V[a], V[b]));
        }
        for (let j = 1; j + 1 < poli.length; j++) alvo.push(poli[0], poli[j], poli[j + 1], -1, e);
      }
    }
    return { menos, mais, inteiros, noAnel };
  };
  let { menos, mais } = dividir(null);

  // 3. bordas do corte e regiões (contorno + furos)
  let regMenos = regioes(trab, geo, lacosDoLado(menos, dv, nome, !!junta), nome, !!junta);
  let regMais = regioes(trab, geo, lacosDoLado(mais, dv, nome, !!junta), nome, !!junta);

  // 3a. emenda com perfil (etapa 2.5b): degrau ou rabo de andorinha, pelo manifold
  if (comum.emenda && !geo.limite && regMenos.length && regMais.length) {
    const pf = escolherPerfil(trab, geo, L, regMenos, regMais, comum.emenda, comum.emenda.folga, nome, comum.avisos);
    if (pf) {
      const Oa = new Int32Array(nL), Ea = new Uint8Array(nL);
      for (let i = 0; i < nL; i++) { Oa[i] = origDe(i); Ea[i] = estDe(i); }
      try {
        const r = cortarComPerfil(biblioteca('manifold'), trab, geo, L, nL, { O: Oa, E: Ea, corDe, sinal }, pf, comum.emenda.folga);
        for (const R of regMenos) comum.regioes.push(regiaoParaODesenho(R));
        const r2 = (x) => Math.round(x * 100) / 100;
        comum.perfis.push({ tipo: pf.tipo, ang: Math.round(pf.ang * 1e4) / 1e4, x: r2(pf.cx), y: r2(pf.cy), h: pf.h, ...(pf.w ? { w: r2(pf.w), ponta: r2(pf.ponta) } : {}), largura: r2(pf.largura), parte: nome });
        return { lado: 'ambos', menos: r.menos, mais: r.mais, facetas: r.facetas };
      } catch (e) {
        if (!(e instanceof ErroBooleana)) throw e;
        comum.avisos.push(`Não deu para fazer o ${nomeDaEmenda(comum.emenda.tipo)} em "${nome}" (${e.message}): cortei reto. Use "Consertar" na peça e corte de novo.`);
      }
    }
  }

  // 3b. só neste contorno (etapa 2.3b): fica só a região do ponto escolhido
  if (junta) {
    const daJunta = (regs) => { const r = regs.filter((R) => junta.pega(R.fora.xy)); r.miudos = regs.miudos.filter((l) => junta.pega(l.xy)); return r; };
    regMenos = daJunta(regMenos);
    regMais = daJunta(regMais);
    const anel = new Set();
    if (regMenos.length && regMais.length) {
      for (const rs of [regMenos, regMais]) for (const l of [...rs.flatMap((R) => [R.fora, ...R.furos]), ...rs.miudos]) for (const id of l.ids) anel.add(id);
    } else regMenos = regMais = [];
    const d2 = dividir(anel);
    menos = d2.menos; mais = d2.mais;
    const viz = vizinhanca({ posicoes: { length: (trab.nV0 + trab.novos.tamanho / 3) * 3 }, indices: L });
    const { lab, vazou } = rotularInteiros(L, nL, d2.noAnel, sg, viz);
    if (vazou) throw new ErroPresa('encosta no corpo em outro lugar, e um corte reto não solta. Mova o corte ou deixe esta parte desligada.');
    for (let i = 0; i < nL; i++) if (d2.noAnel[i]) lab[i] = 2;
    const r = { lado: 'ambos', menos, mais };
    comum.pedacos.push({ L, nL, lab, viz, origDe, estDe, r, k });
    if (!regMenos.length) return r;
  } else if (geo.limite) {
    const rm = regiaoPerto(regMenos, geo.limite), rM = regiaoPerto(regMais, geo.limite);
    if (!rm || !rM) return { lado: 'inteira' };
    const outras = regMenos.length > 1 || regMais.length > 1 || (regMenos.miudos || []).length || (regMais.miudos || []).length;
    const ladoLimbo = geo.limite.lado || 1;
    if (outras) {
      const anel = new Set();
      for (const l of [rm.fora, ...rm.furos, rM.fora, ...rM.furos]) for (const id of l.ids) anel.add(id);
      const d2 = dividir(anel);
      menos = d2.menos; mais = d2.mais;
      const caixa = juntarInteiros(trab, L, nL, d2, sg, nome, ladoLimbo, origDe, estDe);
      comum.limbo = { lado: ladoLimbo, caixa };
    } else {
      comum.limbo = { lado: ladoLimbo, caixa: caixaDoLado(trab, ladoLimbo > 0 ? mais : menos) };
    }
    regMenos = [rm]; regMais = [rM];
  }

  // 4. conectores (os furos entram nas duas tampas)
  let conectores = [];
  if (comum.lista && regMenos.length && regMais.length) {
    conectores = conectoresManuais(trab, geo, L, regMenos, regMais, comum.lista);
  } else if (junta) {
    if (parte === junta.principal) conectores = conectoresDaJunta(trab, geo, L, regMenos, regMais, { ...comum.boneco.medidas, tipo: comum.boneco.tipo }, nome, comum.avisos);
  } else if (comum.conector && regMenos.length && regMais.length) {
    conectores = escolherConectores(trab, geo, L, regMenos, regMais, comum.conector, nome, comum.avisos);
  }
  for (const R of regMenos) comum.regioes.push(regiaoParaODesenho(R));

  // 5. tampas e furos
  const areaMenos = tampar(trab, geo, menos, regMenos, conectores, -1, comum.earcut, nome);
  const areaMais = tampar(trab, geo, mais, regMais, conectores, 1, comum.earcut, nome);
  const fil = filamentoDaParte(parte, objeto);
  for (const c of conectores) comum.soltos.push({ ...c, lado: criarSolto(trab, c), fil, objeto, nomeParte: nome }); // ímã: lado null (sem peça)

  // 6. tala (etapa 2.5c): por fora, atravessando a emenda; rebaixo nas duas partes
  if (comum.tala && !geo.limite && regMenos.length && regMais.length) {
    const tl = comum.tala;
    const lugar = escolherTala(trab, geo, L, nL, regMenos, regMais, conectores, tl, tl.folga, nome, comum.avisos);
    if (lugar) {
      if (!tl.rebaixo) lugar.rebaixada = false;
      if (lugar.rebaixada) {
        const corDaOrigem = (o) => {
          if (!cor) return 0;
          const s = corSimples(cor, o);
          if (s >= 0) return s;
          if (s === -1) return analisar(cor.codigos, cor.inicio[o], cor.inicio[o + 1]).dominante;
          return 0;
        };
        const corDoLado = (ld) => (i) => (ld.O.dados[i] >= 0 ? corDaOrigem(ld.O.dados[i]) : ld.E.dados[i]);
        try {
          const wasm = biblioteca('manifold');
          const m2 = rebaixar(wasm, trab, menos, lugar, tl.folga, n, { corDe: corDoLado(menos), inverter: sinal < 0 });
          const M2 = rebaixar(wasm, trab, mais, lugar, tl.folga, n, { corDe: corDoLado(mais), inverter: sinal < 0 });
          menos = m2; mais = M2;
        } catch (e) {
          if (!(e instanceof ErroBooleana)) throw e;
          lugar.rebaixada = false;
          comum.avisos.push(`Não deu para fazer o rebaixo da tala em "${nome}" (${e.message}): a tala ficou por cima. Use "Consertar" na peça e corte de novo.`);
        }
      }
      const r2 = (x) => Math.round(x * 100) / 100;
      const t = { tipo: 'tala', W: lugar.W, C: lugar.C, T: lugar.T, rebaixada: lugar.rebaixada, x: r2(lugar.M[0]), y: r2(lugar.M[1]), ang: Math.round(Math.atan2(lugar.d[1], lugar.d[0]) * 1e4) / 1e4 };
      comum.talas.push({ ...t, nome: nomeDaTala(t), lado: criarTala(trab, lugar), fil, objeto, nomeParte: nome });
    }
  }
  return { lado: 'ambos', menos, mais, areaMenos, areaMais };
}

// ---------------------------------------------------------------------------
// só neste contorno (etapa 2.3b)

/** Região (das regiões de um lado) com uma borda a menos de 1 mm do ponto, a mais perto. */
function regiaoPerto(regs, { x, y }) {
  let melhor = null, dm = 1;
  for (const r of regs) {
    for (const l of [r.fora, ...r.furos]) {
      const xy = l.xy, k = xy.length / 2;
      for (let i = 0, j = k - 1; i < k; j = i++) {
        const ax = xy[j * 2], ay = xy[j * 2 + 1], bx = xy[i * 2] - ax, by = xy[i * 2 + 1] - ay;
        const l2 = bx * bx + by * by;
        const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * bx + (y - ay) * by) / l2)) : 0;
        const d = Math.hypot(ax + bx * t - x, ay + by * t - y);
        if (d < dm) { dm = d; melhor = r; }
      }
    }
  }
  return melhor;
}

function caixaVazia() { return { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }; }
function crescerCaixa(cx, trab, v) {
  for (let e = 0; e < 3; e++) { const x = coord(trab, v, e); if (x < cx.min[e]) cx.min[e] = x; if (x > cx.max[e]) cx.max[e] = x; }
}

function caixaDoLado(trab, lado) {
  const cx = caixaVazia(), T = lado.T.dados;
  for (let i = 0; i < lado.n * 3; i++) crescerCaixa(cx, trab, T[i]);
  return cx;
}

function centroDaParte(m, parte) {
  const p = m.posicoes, idx = m.indices;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let k = parte.primeiroTriangulo * 3; k < (parte.primeiroTriangulo + parte.numTriangulos) * 3; k++) {
    for (let e = 0; e < 3; e++) { const x = p[idx[k] * 3 + e]; if (x < lo[e]) lo[e] = x; if (x > hi[e]) hi[e] = x; }
  }
  return [0, 1, 2].map((e) => (lo[e] + hi[e]) / 2);
}

/**
 * Corte só no contorno escolhido: os triângulos que ficaram inteiros vão para o lado
 * de que estão ligados pela pele (a outra perna, que também passa pelo plano, fica com
 * o corpo). Pedaços soltos que não encostam no corte vão com a parte solta se estiverem
 * dentro da caixa dela. Põe tudo nos lados e devolve a caixa da parte solta.
 */
function juntarInteiros(trab, L, nL, d2, sg, nome, ladoLimbo, origDe, estDe) {
  const viz = vizinhanca({ posicoes: { length: (trab.nV0 + trab.novos.tamanho / 3) * 3 }, indices: L });
  const { noAnel, inteiros, menos, mais } = d2;
  const { lab, fila, vazou } = rotularInteiros(L, nL, noAnel, sg, viz);
  let fim = 0;
  if (vazou) throw new ErroRecorte(`A parte escolhida de "${nome}" encosta no resto da peça em outro lugar, então um corte só neste contorno não a solta. Corte a peça inteira ou use o "Recortar seleção".`);
  // caixa da parte solta: os triângulos dela e os do contorno
  const caixa = caixaVazia();
  const ladoDaParteSolta = ladoLimbo > 0 ? mais : menos;
  for (let i = 0; i < ladoDaParteSolta.n * 3; i++) crescerCaixa(caixa, trab, ladoDaParteSolta.T.dados[i]);
  for (let i = 0; i < nL; i++) if (lab[i] === ladoLimbo) for (let e = 0; e < 3; e++) crescerCaixa(caixa, trab, L[i * 3 + e]);
  // pedaços que não encostam no corte (cascas soltas dentro da mesma parte)
  for (const i0 of inteiros) {
    if (lab[i0]) continue;
    fim = 0;
    lab[i0] = 2; fila[fim++] = i0;
    const cx = caixaVazia();
    for (let ini = 0; ini < fim; ini++) {
      const i = fila[ini];
      for (let e = 0; e < 3; e++) {
        crescerCaixa(cx, trab, L[i * 3 + e]);
        const w = viz[i * 3 + e];
        if (w >= 0 && !noAnel[w] && !lab[w]) { lab[w] = 2; fila[fim++] = w; }
      }
    }
    const c = [0, 1, 2].map((e) => (cx.min[e] + cx.max[e]) / 2);
    const junto = c.every((x, e) => x >= caixa.min[e] - 0.5 && x <= caixa.max[e] + 0.5);
    const s = junto ? ladoLimbo : -ladoLimbo;
    for (let k = 0; k < fim; k++) lab[fila[k]] = s;
  }
  for (const i of inteiros) (lab[i] > 0 ? mais : menos).push(L[i * 3], L[i * 3 + 1], L[i * 3 + 2], origDe(i), estDe(i));
  return caixa;
}

/**
 * De que lado fica cada triângulo que o corte não tocou, andando pela pele a partir do
 * contorno cortado: { lab (±1; 0 = casca que não encosta no corte), vazou (os dois lados se
 * encontram em outro lugar), fila (rascunho) }.
 */
function rotularInteiros(L, nL, noAnel, sg, viz) {
  const lab = new Int8Array(nL);
  const fila = new Int32Array(nL);
  let fim = 0, vazou = false;
  const marcar = (w, s) => {
    if (lab[w] === 0) { lab[w] = s; fila[fim++] = w; } else if (lab[w] !== s) vazou = true;
  };
  for (let i = 0; i < nL; i++) {
    if (!noAnel[i]) continue;
    for (let e = 0; e < 3; e++) {
      const sa = sg(L[i * 3 + e]), sb = sg(L[i * 3 + (e + 1) % 3]);
      if (sa * sb < 0) continue;
      const s = sa || sb;
      const w = viz[i * 3 + e];
      if (!s || w < 0 || noAnel[w]) continue;
      marcar(w, s);
    }
  }
  for (let ini = 0; ini < fim && !vazou; ini++) {
    const i = fila[ini];
    for (let e = 0; e < 3; e++) { const w = viz[i * 3 + e]; if (w >= 0 && !noAnel[w]) marcar(w, lab[i]); }
  }
  return { lab, fila, vazou };
}

/** (boneco) O triângulo da malha fica fora do quadro da junta? */
function longeDaJunta(m, { base: { u, v } }, { caixa: [x0, y0, x1, y1] }) {
  const p = m.posicoes, idx = m.indices;
  return (t) => {
    let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity;
    for (let k = 0; k < 3; k++) {
      const q = idx[t * 3 + k] * 3, a = p[q] * u[0] + p[q + 1] * u[1] + p[q + 2] * u[2], b = p[q] * v[0] + p[q + 1] * v[1] + p[q + 2] * v[2];
      a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b);
    }
    return a1 < x0 || a0 > x1 || b1 < y0 || b0 > y1;
  };
}

/** Laços da borda do corte num lado (cada um no sentido da borda dos triângulos). */
function lacosDoLado(lado, dv, nome, tolerante = false) {
  const T = lado.T.dados, nT = lado.n;
  const zero = (v) => Math.abs(dv(v)) <= TOL;
  const lados = new Set();
  for (let i = 0; i < nT; i++) {
    const a = T[i * 3], b = T[i * 3 + 1], c = T[i * 3 + 2];
    const za = zero(a), zb = zero(b), zc = zero(c);
    if (za + zb + zc < 2) continue;
    if (za && zb) lados.add(a * K + b);
    if (zb && zc) lados.add(b * K + c);
    if (zc && za) lados.add(c * K + a);
  }
  const saidas = new Map();
  let nb = 0;
  for (const chave of lados) {
    const a = Math.floor(chave / K), b = chave - a * K;
    if (lados.has(b * K + a)) continue;
    if (!saidas.has(a)) saidas.set(a, []);
    saidas.get(a).push(b);
    nb++;
  }
  const lacos = [];
  for (const [a0, lista] of saidas) {
    while (lista.length) {
      const laco = [a0];
      let atual = lista.pop();
      let guarda = 0, aberto = false;
      while (atual !== a0) {
        laco.push(atual);
        const prox = saidas.get(atual);
        if (!prox || !prox.length || ++guarda > nb) {
          if (tolerante) { aberto = true; break; } // (longe da junta, não importa)
          throw new ErroRecorte(`A malha de "${nome}" tem furos perto do corte (não é fechada). Conserte a malha (por exemplo, no Bambu Studio) e tente de novo.`);
        }
        atual = prox.pop();
      }
      if (laco.length >= 3 && !aberto) lacos.push(laco);
    }
  }
  return lacos;
}

/** Laços em regiões { fora, furos } (cada laço já no sentido da tampa, com xy e área). */
function regioes(trab, geo, lacos, nome, orientadas = false) {
  const { u, v } = geo.base;
  const L = lacos.map((ids0) => {
    const ids = ids0.slice().reverse();
    const xy = new Float64Array(ids.length * 2);
    const pts = new Float64Array(ids.length * 3);
    ids.forEach((id, i) => {
      const x = coord(trab, id, 0), y = coord(trab, id, 1), z = coord(trab, id, 2);
      pts[i * 3] = x; pts[i * 3 + 1] = y; pts[i * 3 + 2] = z;
      xy[i * 2] = x * u[0] + y * u[1] + z * u[2];
      xy[i * 2 + 1] = x * v[0] + y * v[1] + z * v[2];
    });
    let area = 0;
    const k = ids.length;
    for (let i = 0, j = k - 1; i < k; j = i++) area += (xy[j * 2] - xy[i * 2]) * (xy[j * 2 + 1] + xy[i * 2 + 1]);
    return { ids, xy, pts, area: area / 2 };
  });
  // laços minúsculos (malha com pontas soltas ou cascas sobrepostas): cada um ganha a
  // própria tampinha em leque, sem entrar na tampa grande
  const miudos = [];
  for (let i = L.length - 1; i >= 0; i--) {
    const a = Math.abs(L[i].area);
    if (a < AREA_MIUDA || (a < 1 && !poligonoSimples(L[i].xy))) miudos.push(...L.splice(i, 1));
  }
  L.sort((a, b) => Math.abs(b.area) - Math.abs(a.area));
  if (orientadas) {
    // cascas que se atravessam (7.1b): contorno no mesmo sentido do maior é outra casca, não furo
    const s = L.length ? Math.sign(L[0].area) : 1;
    const r = L.filter((l) => l.area * s > 0).map((l) => ({ fora: l, furos: [] }));
    for (const l of L) {
      if (l.area * s > 0) continue;
      const dona = r.filter((q) => Math.abs(q.fora.area) > Math.abs(l.area) && dentro(q.fora.xy, l.xy[0], l.xy[1])).pop();
      if (dona) dona.furos.push(l);
    }
    r.miudos = miudos;
    return r;
  }
  const prof = new Int32Array(L.length);
  const pai = new Int32Array(L.length).fill(-1);
  for (let i = 0; i < L.length; i++) {
    for (let j = 0; j < i; j++) {
      if (Math.abs(L[j].area) <= Math.abs(L[i].area)) continue;
      if (dentro(L[j].xy, L[i].xy[0], L[i].xy[1])) {
        prof[i]++;
        if (pai[i] < 0 || Math.abs(L[j].area) < Math.abs(L[pai[i]].area)) pai[i] = j;
      }
    }
  }
  const regs = new Map();
  for (let i = 0; i < L.length; i++) if (prof[i] % 2 === 0) regs.set(i, { fora: L[i], furos: [] });
  for (let i = 0; i < L.length; i++) {
    if (prof[i] % 2 === 0) continue;
    const r = regs.get(pai[i]);
    if (!r) throw new ErroTampa(`Não consegui entender a seção de "${nome}".`);
    r.furos.push(L[i]);
  }
  const r = [...regs.values()];
  r.miudos = miudos;
  return r;
}

/** Região simplificada (para o painel desenhar): pontos a cada ~0,05 mm de desvio, no máximo ~600. */
function regiaoParaODesenho(R) {
  const laco = (xy) => {
    let tol = 0.05, r = simplificar(xy, tol);
    while (r.length > 1200 && tol < 5) { tol *= 2; r = simplificar(xy, tol); }
    return { xy: r.map((v) => Math.round(v * 100) / 100) };
  };
  return { fora: laco(R.fora.xy), furos: R.furos.map((f) => laco(f.xy)) };
}

/** Linha fechada simplificada (Douglas–Peucker), xy = [x0, y0, …]. */
function simplificar(xy, tol) {
  const n = xy.length / 2;
  if (n <= 8) return Array.from(xy);
  const manter = new Uint8Array(n);
  // começa pelos dois pontos mais longe um do outro (aprox.: o primeiro e o mais longe dele)
  let longe = 0, dmax = -1;
  for (let i = 1; i < n; i++) { const d = (xy[i * 2] - xy[0]) ** 2 + (xy[i * 2 + 1] - xy[1]) ** 2; if (d > dmax) { dmax = d; longe = i; } }
  manter[0] = manter[longe] = 1;
  const pilha = [[0, longe], [longe, n]];
  while (pilha.length) {
    const [a, b] = pilha.pop();
    if (b - a < 2) continue;
    const ax = xy[a * 2], ay = xy[a * 2 + 1], bx = xy[(b % n) * 2], by = xy[(b % n) * 2 + 1];
    const ex = bx - ax, ey = by - ay, l = Math.hypot(ex, ey) || 1;
    let pior = -1, dp = 0;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((xy[i * 2] - ax) * ey - (xy[i * 2 + 1] - ay) * ex) / l;
      if (d > dp) { dp = d; pior = i; }
    }
    if (dp > tol) { manter[pior] = 1; pilha.push([a, pior], [pior, b]); }
  }
  const r = [];
  for (let i = 0; i < n; i++) if (manter[i]) r.push(xy[i * 2], xy[i * 2 + 1]);
  return r;
}

/**
 * Tampa de um lado: membrana plana por região (furos da seção + bocas dos conectores)
 * e, em cada conector, o furo (chanfro, parede e fundo; ver aneisDoFuro).
 * s = -1 (lado de baixo) ou +1. Devolve a área da tampa (mm², sem os furos).
 */
function tampar(trab, geo, lado, regs, conectores, s, earcut, nome) {
  const { n, off, base: { u, v } } = geo;
  let area = 0;
  for (const l of regs.miudos || []) {
    const k = l.ids.length;
    let cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < k; i++) { cx += l.pts[i * 3]; cy += l.pts[i * 3 + 1]; cz += l.pts[i * 3 + 2]; }
    const c = criarVertice(trab, cx / k, cy / k, cz / k, false);
    for (let i = 0; i < k; i++) lado.push(l.ids[i], l.ids[(i + 1) % k], c, -1, 0);
  }
  for (const r of regs) {
    area += Math.abs(r.fora.area) - r.furos.reduce((a, f) => a + Math.abs(f.area), 0);
    const meus = conectores.filter((c) => naRegiao(r, c.x, c.y));
    // anéis do furo (a boca no sentido contrário ao do contorno), já com os vértices
    const furos = meus.map((c) => {
      const ex = Math.cos(c.ang || 0), ey = Math.sin(c.ang || 0);
      const aneis = aneisDoFuro(c, s);
      if (r.fora.area > 0) for (const a of aneis) a.reverse();
      const ids = aneis.map((anel) => {
        const mesmos = new Map();
        return anel.map(([a, w, d]) => {
          const chave = `${a}|${w}|${d}`;
          if (mesmos.has(chave)) return mesmos.get(chave);
          const X = c.x + a * ex - w * ey, Y = c.y + a * ey + w * ex, D = d * s;
          const id = criarVertice(trab,
            n[0] * (off + D) + u[0] * X + v[0] * Y,
            n[1] * (off + D) + u[1] * X + v[1] * Y,
            n[2] * (off + D) + u[2] * X + v[2] * Y, false);
          mesmos.set(chave, id);
          return id;
        });
      });
      const boca = ids[0];
      const pts = new Float64Array(boca.length * 3);
      boca.forEach((id, i) => { pts[i * 3] = coord(trab, id, 0); pts[i * 3 + 1] = coord(trab, id, 1); pts[i * 3 + 2] = coord(trab, id, 2); });
      return { ids, pts };
    });
    const lacos = [r.fora, ...r.furos];
    const ids = [...lacos.flatMap((l) => l.ids), ...furos.flatMap((f) => f.ids[0])];
    // sem simplificar primeiro; se a malha tiver dobrinhas que se cruzam (cascas
    // sobrepostas), simplifica a linha (os pontos tirados voltam em leque)
    const todos = [...lacos.map((l) => l.pts), ...furos.map((f) => f.pts)];
    let mem = null;
    for (const tol of TOLERANCIAS_TAMPA) { mem = membranaPlanaComFuros(todos, earcut, n, tol); if (mem) break; }
    if (!mem) throw new ErroTampa(`Não consegui fechar o corte de "${nome}" (a seção é complicada demais neste ponto). Mova o plano um pouco e tente de novo.`);
    for (let i = 0; i < mem.tris.length; i += 3) lado.push(ids[mem.tris[i]], ids[mem.tris[i + 1]], ids[mem.tris[i + 2]], -1, 0);
    // paredes do furo, anel a anel (a tampa tem a borda boca[i] -> boca[i+1]);
    // onde o anel de baixo repete um ponto (fundo), o triângulo achatado sai
    for (const f of furos) {
      for (let j = 0; j + 1 < f.ids.length; j++) {
        const A = f.ids[j], B = f.ids[j + 1], S = A.length;
        for (let k2 = 0; k2 < S; k2++) {
          const k3 = (k2 + 1) % S;
          if (A[k3] !== A[k2] && A[k2] !== B[k2] && A[k3] !== B[k2]) lado.push(A[k3], A[k2], B[k2], -1, 0);
          if (B[k2] !== B[k3] && A[k3] !== B[k2] && A[k3] !== B[k3]) lado.push(A[k3], B[k2], B[k3], -1, 0);
        }
      }
    }
  }
  return area;
}

// ---------------------------------------------------------------------------
// malha nova

/**
 * Monta a malha nova. Cada objeto cortado vira dois: o de baixo fica no lugar dele
 * (mesmo índice, mesma placa) e o de cima entra no fim, na mesma placa; os conectores
 * também. Cada objeto ganha os próprios vértices.
 */
function montarResultado(m, trab, porParte, cortado, pinos, descartar) {
  const partes = todasAsPartes(m);
  const kDe = new Map(partes.map((x, k) => [x.parte, k]));
  const saida = [], extras = [];
  m.objetos.forEach((o, io) => {
    if (!cortado[io]) {
      saida.push({ rec: { ...o }, partes: o.partes.map((p) => ({ rec: { ...p }, fonte: 'original', t0: p.primeiroTriangulo, t1: p.primeiroTriangulo + p.numTriangulos, faixa: true })) });
      return;
    }
    const menos = [], mais = [];
    // faces da emenda com perfil (2.5b), para deitar sem deixar o encaixe pendurado
    const fMenos = [...(o._facetas || [])], fMais = [...(o._facetas || [])];
    for (const p of o.partes) {
      const r = porParte[kDe.get(p)];
      const fil = filamentoDaParte(p, o);
      const rec = () => ({ ...p, primeiroVertice: 0, numVertices: 0 });
      if (r.lado === 'ambos') {
        if (r.facetas) { fMenos.push(...r.facetas.menos); fMais.push(...r.facetas.mais); }
        menos.push({ rec: rec(), fonte: 'lado', lado: r.menos, fil });
        mais.push({ rec: rec(), fonte: 'lado', lado: r.mais, fil });
      } else {
        (r.lado === '+' ? mais : menos).push({ rec: rec(), fonte: 'original', t0: p.primeiroTriangulo, t1: p.primeiroTriangulo + p.numTriangulos });
      }
    }
    saida.push({ rec: { ...o, _cortado: true, _facetas: fMenos.length ? fMenos : undefined }, partes: menos });
    if (descartar !== '+' && mais.length) extras.push({ rec: { ...o, montagem: null, _cortado: true, _facetas: fMais.length ? fMais : undefined }, partes: mais, origem: io });
  });
  for (const pn of pinos) {
    if (!pn.lado) continue; // ímã: só o furo
    const o = pn.objeto;
    const io = m.objetos.indexOf(o);
    const nome = pn.nome || nomeDoConector(pn);
    extras.push({
      rec: { ...o, nome, montagem: null, extrusora: pn.fil, _solto: true, _cortado: false, config: (o.config || []).map((x) => [...x]) },
      partes: [{
        rec: { nome, subtipo: 'normal_part', matriz: (o.partes[0] && o.partes[0].matriz) || null, extrusora: pn.fil, config: [], primeiroVertice: 0, numVertices: 0 },
        fonte: 'lado', lado: pn.lado, fil: pn.fil,
      }],
      origem: io,
    });
  }

  const cor = m.pinturaCor, outros = m.pinturaOutros, idx = m.indices;
  const nTrab = trab.nV0 + trab.novos.tamanho / 3;
  const mapa = new Int32Array(nTrab).fill(-1);
  const tocados = new ArrayCrescente(Int32Array, 4096);
  const posN = new ArrayCrescente(Float64Array, m.posicoes.length + 3 * 4096);
  const T = new ArrayCrescente(Uint32Array, idx.length + 3 * 4096);
  const codigos = new ArrayCrescente(Uint8Array, cor ? cor.codigos.length + 4096 : 16);
  const codIni = new ArrayCrescente(Uint32Array, idx.length / 3 + 4096);
  const outAtr = new ArrayCrescente(Uint8Array, outros ? outros.atributos.length + 16 : 16);
  const outIni = new ArrayCrescente(Uint32Array, outros ? idx.length / 3 + 4096 : 16);
  codIni.push1(0);
  if (outros) outIni.push1(0);
  let temCodigo = !!cor;
  const lev = m.corSuave ? new LevarCores(m) : null; // cor suave acompanha os pedaços
  const id = (v) => {
    let r = mapa[v];
    if (r < 0) {
      r = mapa[v] = posN.tamanho / 3;
      posN.push3(coord(trab, v, 0), coord(trab, v, 1), coord(trab, v, 2));
      tocados.push1(v);
    }
    return r;
  };
  const copiarCodigo = (o) => {
    if (cor) for (let i = cor.inicio[o]; i < cor.inicio[o + 1]; i++) codigos.push1(cor.codigos[i]);
    codIni.push1(codigos.tamanho);
    if (outros) {
      for (let i = outros.inicio[o]; i < outros.inicio[o + 1]; i++) outAtr.push1(outros.atributos[i]);
      outIni.push1(outAtr.tamanho);
    }
  };
  const codigoDaCor = (e, fil) => {
    if (e > 0 && e !== fil) { for (const c of folha(e)) codigos.push1(c); temCodigo = true; }
    codIni.push1(codigos.tamanho);
    if (outros) outIni.push1(outAtr.tamanho);
  };
  const objetosNovos = [];
  for (const ob of [...saida, ...extras]) {
    const rec = ob.rec;
    rec.partes = [];
    rec.primeiroTriangulo = T.tamanho / 3;
    rec._v0 = posN.tamanho / 3;
    for (const pd of ob.partes) {
      const pr = pd.rec;
      pr.primeiroTriangulo = T.tamanho / 3;
      if (pd.fonte === 'original') {
        if (pd.faixa && pr.numVertices > 0) {
          // mesma ordem de vértices do arquivo (o 3MF volta igual)
          const v0 = pr.primeiroVertice, v1 = v0 + pr.numVertices;
          let livre = true;
          for (let vv = v0; vv < v1 && livre; vv++) if (mapa[vv] >= 0) livre = false;
          if (livre) { for (let vv = v0; vv < v1; vv++) id(vv); pr.primeiroVertice = mapa[v0]; } else { pr.primeiroVertice = 0; pr.numVertices = 0; }
        }
        for (let t = pd.t0; t < pd.t1; t++) {
          T.push3(id(idx[t * 3]), id(idx[t * 3 + 1]), id(idx[t * 3 + 2]));
          copiarCodigo(t);
          if (lev) lev.copiar(t);
        }
      } else {
        const LT = pd.lado.T.dados, LO = pd.lado.O.dados, LE = pd.lado.E.dados, nT = pd.lado.n;
        for (let i = 0; i < nT; i++) {
          T.push3(id(LT[i * 3]), id(LT[i * 3 + 1]), id(LT[i * 3 + 2]));
          if (LO[i] >= 0) copiarCodigo(LO[i]); else codigoDaCor(LE[i], pd.fil);
          if (lev) {
            if (LO[i] >= 0) {
              const a = LT[i * 3], b = LT[i * 3 + 1], c = LT[i * 3 + 2];
              lev.de(LO[i], coord(trab, a, 0), coord(trab, a, 1), coord(trab, a, 2), coord(trab, b, 0), coord(trab, b, 1), coord(trab, b, 2), coord(trab, c, 0), coord(trab, c, 1), coord(trab, c, 2));
            } else lev.semOrigem();
          }
        }
      }
      pr.numTriangulos = T.tamanho / 3 - pr.primeiroTriangulo;
      rec.partes.push(pr);
    }
    rec.numTriangulos = T.tamanho / 3 - rec.primeiroTriangulo;
    rec._v1 = posN.tamanho / 3;
    // cada objeto com os próprios vértices
    for (let i = 0; i < tocados.tamanho; i++) mapa[tocados.dados[i]] = -1;
    tocados.tamanho = 0;
    objetosNovos.push(rec);
  }

  const nSaida = saida.length;
  const placas = m.placas.map((pl) => ({ ...pl, objetos: [...pl.objetos] }));
  extras.forEach((ob, j) => {
    const pl = placas.find((x) => x.objetos.includes(ob.origem)) || placas[0];
    if (pl) pl.objetos.push(nSaida + j);
  });
  const Tipo = m.posicoes.constructor === Float32Array ? Float32Array : Float64Array;
  const final = posN.final();
  m.posicoes = Tipo === Float64Array ? final : Float32Array.from(final);
  m.indices = T.final();
  m.objetos = objetosNovos;
  m.placas = placas;
  m.pinturaCor = temCodigo ? { codigos: codigos.final(), inicio: codIni.final(), resumo: null } : null;
  if (lev) m.corSuave = lev.final(m.indices, m.posicoes.length / 3);
  if (outros) m.pinturaOutros = { atributos: outAtr.final(), inicio: outIni.final() };
}

// ---------------------------------------------------------------------------
// depois de cortar: deitar, arrumar e dar nome

/** Área dos triângulos do objeto que estão no plano com a normal "nn" (a face cortada). */
function areaNoPlano(m, o, pl, nn) {
  const p = m.posicoes, idx = m.indices;
  let area = 0;
  for (const parte of o.partes) {
    if (parte.subtipo && parte.subtipo !== 'normal_part') continue;
    for (let t = parte.primeiroTriangulo; t < parte.primeiroTriangulo + parte.numTriangulos; t++) {
      const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
      let fora = false;
      for (const v of [a, b, c]) if (Math.abs(p[v] * pl.n[0] + p[v + 1] * pl.n[1] + p[v + 2] * pl.n[2] - pl.off) > 0.05) { fora = true; break; }
      if (fora) continue;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
      const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz);
      if (l > 0 && (nx * nn[0] + ny * nn[1] + nz * nn[2]) / l > 0.999) area += l / 2;
    }
  }
  return area;
}

function caixaGirada(m, o, R) {
  const p = m.posicoes;
  const c = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let v = o._v0; v < o._v1; v++) {
    const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2];
    for (let e = 0; e < 3; e++) {
      const q = R ? R[e][0] * x + R[e][1] * y + R[e][2] * z : p[v * 3 + e];
      if (q < c[e]) c[e] = q;
      if (q > c[e + 3]) c[e + 3] = q;
    }
  }
  return { min: [c[0], c[1], c[2]], max: [c[3], c[4], c[5]], tamanho: [c[3] - c[0], c[4] - c[1], c[5] - c[2]] };
}

const cabeNaMesa = (cx) => cx.tamanho[0] <= IMPRESSORA.mesaX && cx.tamanho[1] <= IMPRESSORA.mesaY && cx.tamanho[2] <= IMPRESSORA.alturaMax;

/** Gira (R) e desloca (t) os vértices do objeto e a posição dele na placa. */
export function moverObjeto(m, o, R, t) {
  const p = m.posicoes;
  for (let v = o._v0; v < o._v1; v++) {
    let x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2];
    if (R) {
      const nx = R[0][0] * x + R[0][1] * y + R[0][2] * z;
      const ny = R[1][0] * x + R[1][1] * y + R[1][2] * z;
      const nz = R[2][0] * x + R[2][1] * y + R[2][2] * z;
      x = nx; y = ny; z = nz;
    }
    p[v * 3] = x + t[0]; p[v * 3 + 1] = y + t[1]; p[v * 3 + 2] = z + t[2];
  }
  if (o.matriz) o.matriz = comporMatriz(o.matriz, R, t);
  else andarSemPosicao(o, comporMatriz(IDENTIDADE, R, t));
}

/** Posição na placa depois de girar (R) e deslocar (t): vetor linha (3MF), primeiro a do objeto. */
export function comporMatriz(matriz, R, t) {
  const Q = R || [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  return multiplicar(matriz, [Q[0][0], Q[1][0], Q[2][0], Q[0][1], Q[1][1], Q[2][1], Q[0][2], Q[1][2], Q[2][2], t[0], t[1], t[2]]);
}

/**
 * Deita cada parte cortada pela maior face cortada (se couber na mesa) e arruma
 * as partes e os conectores soltos lado a lado, onde estava a peça. "no-lugar": as
 * partes ficam onde estavam e os conectores vão ao lado. Dá nome às partes.
 */
function posicionar(m, posicao, caixasOrig, nomesOrig, planos, nomear, saida = null, avisos = null) {
  const grupos = new Map();
  m.objetos.forEach((o, io) => {
    if (!o._cortado && !o._solto) return;
    if (!grupos.has(o._origem)) grupos.set(o._origem, []);
    grupos.get(o._origem).push(io);
  });
  const info = [];
  const penduradas = [];
  for (const [g, lista] of grupos) {
    const base = caixasOrig[g];
    const itens = lista.map((io) => {
      const o = m.objetos[io];
      let R = null;
      if (!o._solto && posicao === 'deitada' && o._facetas && o._facetas.length) {
        // emenda com perfil (2.5b): o jeito mais firme sem deixar o encaixe pendurado
        const j = melhorJeito(m, o, planos, ladoUtil(), null, o._facetas);
        if (j) { R = j.R; if (j.pendurado) penduradas.push(o); }
      } else if (!o._solto && posicao === 'deitada') {
        let melhor = null, areaM = 0;
        for (const pl of planos) {
          for (const s of [1, -1]) {
            const nn = [pl.n[0] * s, pl.n[1] * s, pl.n[2] * s];
            const a = areaNoPlano(m, o, pl, nn);
            if (a > areaM + 1e-9) { areaM = a; melhor = nn; }
          }
        }
        if (melhor && areaM > 0.5) {
          R = rotacaoParaBaixo(melhor);
          if (!cabeNaMesa(caixaGirada(m, o, R)) && cabeNaMesa(caixaGirada(m, o, null))) R = null;
        }
      }
      return { io, o, R, caixa: caixaGirada(m, o, R) };
    });
    if (posicao === 'deitada') {
      // prateleiras: da esquerda para a direita, a partir do canto da peça original
      const largura = Math.max(IMPRESSORA.mesaX, base.tamanho[0]);
      const ordem = itens.filter((it) => !it.o._solto).sort((a, b) => b.caixa.tamanho[1] - a.caixa.tamanho[1]).concat(itens.filter((it) => it.o._solto));
      let x = base.min[0], y = base.min[1], linha = 0;
      for (const it of ordem) {
        const [sx, sy] = it.caixa.tamanho;
        if (x > base.min[0] && x + sx > base.min[0] + largura) { x = base.min[0]; y += linha + AFASTAMENTO; linha = 0; }
        moverObjeto(m, it.o, it.R, [x - it.caixa.min[0], y - it.caixa.min[1], base.min[2] - it.caixa.min[2]]);
        x += sx + AFASTAMENTO;
        linha = Math.max(linha, sy);
      }
    } else {
      let x = base.max[0] + AFASTAMENTO;
      for (const it of itens) {
        if (!it.o._solto) continue;
        moverObjeto(m, it.o, null, [x - it.caixa.min[0], base.min[1] - it.caixa.min[1], base.min[2] - it.caixa.min[2]]);
        x += it.caixa.tamanho[0] + AFASTAMENTO;
      }
    }
    // nomes: "Peça · parte 1, 2…"
    const pecas = itens.filter((it) => !it.o._solto);
    pecas.sort((a, b) => a.io - b.io);
    pecas.forEach((it, i) => {
      if (nomear && pecas.length > 1) {
        it.o.nome = `${nomesOrig[g]} · parte ${i + 1}`;
        const normais = it.o.partes.filter((p) => !p.subtipo || p.subtipo === 'normal_part');
        if (normais.length === 1 && it.o.partes.length === 1) it.o.partes[0].nome = it.o.nome;
      }
      info.push({ nome: it.o.nome, filamento: it.o.extrusora, triangulos: it.o.numTriangulos, deitada: !!it.R });
    });
  }
  if (penduradas.length && avisos) {
    const nomes = penduradas.map((o) => `"${o.nome}"`);
    const lista = nomes.length === 1 ? nomes[0] : `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`;
    avisos.push(`Em ${lista} o encaixe fica pendurado em qualquer jeito de deitar: no Bambu Studio, ligue o suporte só ${nomes.length === 1 ? 'nessa parte' : 'nessas partes'}.`);
  }
  if (saida) {
    saida.grupos = [...grupos.keys()].sort((a, b) => a - b);
    saida.objetos = [...grupos.values()].flat().sort((a, b) => a - b);
  }
  for (const o of m.objetos) { delete o._origem; delete o._cortado; delete o._solto; delete o._v0; delete o._v1; delete o._facetas; }
  return info;
}

// ---------------------------------------------------------------------------
// "Caber na A1" (etapa 2.4a): pedaço de cada plano, cascas soltas, deitar e numerar

/** Caixa dos vértices dos triângulos do objeto. */
function caixaDosTriangulos(m, o) {
  const p = m.posicoes, idx = m.indices;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let k = o.primeiroTriangulo * 3, fim = (o.primeiroTriangulo + o.numTriangulos) * 3; k < fim; k++) {
    const v = idx[k] * 3;
    for (let e = 0; e < 3; e++) { const x = p[v + e]; if (x < lo[e]) lo[e] = x; if (x > hi[e]) hi[e] = x; }
  }
  return { min: lo, max: hi };
}

/** Volume (mm³) da malha fechada do objeto. */
function volumeDoObjeto(m, o) {
  const p = m.posicoes, idx = m.indices;
  let v = 0;
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1])
      - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c])
      + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return Math.abs(v) / 6;
}

/** O ponto está dentro da malha fechada do objeto? (raio para +X, conta as travessias) */
function pontoNoObjeto(m, o, q) {
  const p = m.posicoes, idx = m.indices;
  // um tiquinho fora da grade, para o raio não passar bem por uma aresta
  const y = q[1] + 1.3e-4, z = q[2] + 2.7e-4;
  let n = 0;
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    const ya = p[a + 1] - y, za = p[a + 2] - z, yb = p[b + 1] - y, zb = p[b + 2] - z, yc = p[c + 1] - y, zc = p[c + 2] - z;
    const s1 = ya * zb - za * yb, s2 = yb * zc - zb * yc, s3 = yc * za - zc * ya;
    if (!((s1 > 0 && s2 > 0 && s3 > 0) || (s1 < 0 && s2 < 0 && s3 < 0))) continue;
    const w = s1 + s2 + s3;
    const x = (p[c] * s1 + p[a] * s2 + p[b] * s3) / w;
    if (x > q[0]) n++;
  }
  return n % 2 === 1;
}

/**
 * Objeto (que saiu dos objetos da receita) que tem o ponto q: o único cuja caixa tem o
 * ponto, ou, se houver mais de um, o que tem o ponto dentro da malha; senão o mais perto.
 * −1 se nenhum estiver perto (5 mm).
 */
function objetoDoPonto(m, q, alvo) {
  const cand = [];
  m.objetos.forEach((o, k) => {
    if (o._solto || (alvo && !alvo.has(o._origem)) || !o.numTriangulos) return;
    const c = caixaDosTriangulos(m, o);
    let fora = 0;
    for (let e = 0; e < 3; e++) fora = Math.max(fora, c.min[e] - q[e], q[e] - c.max[e]);
    cand.push({ k, o, fora });
  });
  const dentro = cand.filter((c) => c.fora <= 0.5);
  if (dentro.length === 1) return dentro[0].k;
  for (const c of dentro) if (pontoNoObjeto(m, c.o, q)) return c.k;
  // o mais perto de um vértice
  let melhor = -1, dm = Infinity;
  const p = m.posicoes, idx = m.indices;
  for (const c of (dentro.length ? dentro : cand.filter((x) => x.fora < 5))) {
    const o = c.o;
    for (let k = o.primeiroTriangulo * 3, fim = (o.primeiroTriangulo + o.numTriangulos) * 3; k < fim; k++) {
      const v = idx[k] * 3;
      const d = (p[v] - q[0]) ** 2 + (p[v + 1] - q[1]) ** 2 + (p[v + 2] - q[2]) ** 2;
      if (d < dm) { dm = d; melhor = c.k; }
    }
  }
  return melhor;
}

/**
 * Cada parte cortada com cascas soltas (as duas pernas de um arco depois de um corte
 * deitado) vira uma parte para cada casca. Uma casca dentro da caixa de outra fica com
 * ela (o olho dentro da cabeça). Triângulos e vértices de cada casca ficam juntos.
 */
function separarCascas(m) {
  const nT = m.indices.length / 3;
  const divisoes = [];
  m.objetos.forEach((o, io) => {
    if (!o._cortado || o._solto || o.partes.length !== 1) return;
    const pt = o.partes[0];
    if (pt.subtipo && pt.subtipo !== 'normal_part') return;
    const grupos = cascas(m, o);
    // muitas "cascas" = malha com pontos soltos (não costurada): não separa
    if (grupos.length >= 2 && grupos.length <= 16) divisoes.push({ io, grupos });
  });
  if (!divisoes.length) return 0;
  const ordem = new Uint32Array(nT);
  for (let t = 0; t < nT; t++) ordem[t] = t;
  for (const { io, grupos } of divisoes) {
    let k = m.objetos[io].primeiroTriangulo;
    for (const g of grupos) for (const t of g) ordem[k++] = t;
  }
  reordenarTriangulos(m, ordem);
  const idx = m.indices, P = m.posicoes;
  const porObjeto = new Map();
  for (const { io, grupos } of divisoes) {
    const o = m.objetos[io];
    const v0 = o._v0, v1 = o._v1;
    // vértices na ordem das cascas (cada casca com a própria faixa)
    const mapa = new Int32Array(v1 - v0).fill(-1);
    let prox = 0, t = o.primeiroTriangulo;
    const faixas = [];
    for (const g of grupos) {
      const t0 = t, vIni = prox;
      for (let i = 0; i < g.length; i++, t++) {
        for (let e = 0; e < 3; e++) {
          const v = idx[t * 3 + e];
          if (v < v0 || v >= v1) throw new ErroRecorte('Não consegui separar as partes soltas do corte.');
          if (mapa[v - v0] < 0) mapa[v - v0] = prox++;
        }
      }
      faixas.push({ t0, n: g.length, v0: v0 + vIni, v1: v0 + prox });
    }
    for (let v = 0; v < v1 - v0; v++) if (mapa[v] < 0) mapa[v] = prox++; // sobras (sem triângulo)
    const bloco = P.slice(v0 * 3, v1 * 3);
    for (let v = 0; v < v1 - v0; v++) {
      const nv = (v0 + mapa[v]) * 3;
      P[nv] = bloco[v * 3]; P[nv + 1] = bloco[v * 3 + 1]; P[nv + 2] = bloco[v * 3 + 2];
    }
    for (let k = o.primeiroTriangulo * 3, fim = (o.primeiroTriangulo + o.numTriangulos) * 3; k < fim; k++) idx[k] = v0 + mapa[idx[k] - v0];
    const pt = o.partes[0];
    porObjeto.set(io, faixas.map((f) => ({
      ...o,
      primeiroTriangulo: f.t0,
      numTriangulos: f.n,
      matriz: o.matriz ? [...o.matriz] : null,
      montagem: null,
      config: (o.config || []).map((x) => [...x]),
      partes: [{ ...pt, primeiroTriangulo: f.t0, numTriangulos: f.n, primeiroVertice: 0, numVertices: 0, config: (pt.config || []).map((x) => [...x]) }],
      _v0: f.v0,
      _v1: f.v1,
    })));
  }
  const mapaObj = [];
  const objetos = [];
  m.objetos.forEach((o, io) => {
    mapaObj[io] = [];
    for (const x of porObjeto.get(io) || [o]) { mapaObj[io].push(objetos.length); objetos.push(x); }
  });
  m.objetos = objetos;
  m.placas = m.placas.map((pl) => ({ ...pl, objetos: pl.objetos.flatMap((io) => mapaObj[io] || []).sort((a, b) => a - b) }));
  return divisoes.length;
}

/** Produto de matrizes 3 × 3 (A · B). */
const mult3 = (A, B) => A.map((l) => [0, 1, 2].map((j) => l[0] * B[0][j] + l[1] * B[1][j] + l[2] * B[2][j]));

/**
 * O jeito mais firme de a parte caber na mesa de lado L: as direções "para baixo"
 * candidatas são as faces cortadas, a face de baixo e de cima, X, Y e as direções da
 * parte. Fica a que deita a parte no lado largo, com mais apoio plano e mais baixa.
 * Devolve null ou { R (giro, matriz de coluna), medidas: [x, y, z], diagonal, deitada, apoio }.
 */
const DIRECOES_EXTRA = (() => {
  // as 13 direções do cubo (faces, arestas e cantos), com os dois sentidos
  const r = [];
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) r.push([x, y, z]);
  return r;
})();

function melhorJeito(m, o, planos, L, dica = null, facetas = null) {
  const p = m.posicoes, idx = m.indices;
  const nv = o._v1 - o._v0;
  if (nv <= 0) return null;
  const pts = p.subarray ? Float64Array.from(p.subarray(o._v0 * 3, o._v1 * 3)) : Float64Array.from(p.slice(o._v0 * 3, o._v1 * 3));
  const lista = [];
  for (const pl of planos) {
    for (const s of [1, -1]) {
      const nn = [pl.n[0] * s, pl.n[1] * s, pl.n[2] * s];
      if (areaNoPlano(m, o, pl, nn) > 0.5) lista.push(nn);
    }
  }
  if (dica) lista.push(dica, dica.map((x) => -x));
  if (facetas) {
    // deitar numa face da emenda, ou de lado (ao longo do encaixe: as faces dele ficam em pé)
    for (const f of facetas) lista.push(f.n);
    for (let i = 0; i < facetas.length; i++) {
      for (let k = i + 1; k < facetas.length; k++) {
        const a = facetas[i].n, b = facetas[k].n;
        const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
        if (Math.hypot(...c) > 0.1) lista.push(c, c.map((x) => -x));
      }
    }
  }
  lista.push([0, 0, -1], [0, 0, 1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]);
  const j0 = jeitoDeCaber(pts, L); // traz as direções da própria parte, se ela couber
  if (j0) lista.push(j0.baixo, j0.baixo.map((x) => -x));
  lista.push(...DIRECOES_EXTRA);
  const dirs = [];
  for (const d of lista) {
    const l = Math.hypot(d[0], d[1], d[2]);
    const n = [d[0] / l, d[1] / l, d[2] / l];
    if (!dirs.some((x) => x[0] * n[0] + x[1] * n[1] + x[2] * n[2] > 0.996)) dirs.push(n);
  }
  const xs = new Float64Array(nv), ys = new Float64Array(nv);
  const opcoes = [];
  let espessura = Infinity, maior = 0;
  for (const d of dirs) {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < nv; i++) { const t = pts[i * 3] * d[0] + pts[i * 3 + 1] * d[1] + pts[i * 3 + 2] * d[2]; if (t < lo) lo = t; if (t > hi) hi = t; }
    const altura = hi - lo;
    espessura = Math.min(espessura, altura);
    maior = Math.max(maior, altura);
    if (altura > L + 1e-6) continue;
    const R1 = rotacaoParaBaixo(d);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < nv; i++) {
      const x = pts[i * 3], y = pts[i * 3 + 1], z = pts[i * 3 + 2];
      xs[i] = R1[0][0] * x + R1[0][1] * y + R1[0][2] * z;
      ys[i] = R1[1][0] * x + R1[1][1] * y + R1[1][2] * z;
      if (xs[i] < x0) x0 = xs[i]; if (xs[i] > x1) x1 = xs[i];
      if (ys[i] < y0) y0 = ys[i]; if (ys[i] > y1) y1 = ys[i];
    }
    let ang = 0, medidas = [x1 - x0, y1 - y0, altura], diagonal = false;
    if (!(medidas[0] <= L + 1e-6 && medidas[1] <= L + 1e-6)) {
      const r = cabeNoQuadrado(casco2d(xs, ys, nv), L);
      if (!r) continue;
      ang = r.angulo;
      medidas = [...r.medidas, altura];
      diagonal = true;
    }
    // apoio: área das faces viradas para baixo, encostadas na mesa
    let apoio = 0;
    for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
      const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
      const da = p[a] * d[0] + p[a + 1] * d[1] + p[a + 2] * d[2];
      if (da < hi - 0.3) continue;
      if (p[b] * d[0] + p[b + 1] * d[1] + p[b + 2] * d[2] < hi - 0.3 || p[c] * d[0] + p[c + 1] * d[1] + p[c + 2] * d[2] < hi - 0.3) continue;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
      const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz);
      if (l > 0 && (nx * d[0] + ny * d[1] + nz * d[2]) / l > 0.996) apoio += l / 2;
    }
    // faces da emenda viradas para baixo (mais de 45°) sem encostar na mesa: penduradas
    let pendurado = 0;
    if (facetas) {
      const naMesa = (f, cd) => cd > 0.999 && Math.abs(f.off - hi) < 0.05;
      const dot = (f) => f.n[0] * d[0] + f.n[1] * d[1] + f.n[2] * d[2];
      // a face no plano encosta na mesa: o teto do encaixe vira ponte entre os lados dele
      const facePlanaNaMesa = facetas.some((f) => !f.ponte && naMesa(f, dot(f)));
      for (const f of facetas) {
        const cd = dot(f);
        if (cd < 0.7072) continue;
        if (naMesa(f, cd)) continue;
        if (f.ponte && cd > 0.999 && facePlanaNaMesa) continue;
        pendurado++;
      }
    }
    const c = Math.cos(ang), s = Math.sin(ang);
    const R = mult3([[c, s, 0], [-s, c, 0], [0, 0, 1]], R1);
    opcoes.push({ R, medidas, diagonal, altura, apoio: apoio < 50 ? 0 : apoio, pendurado });
  }
  if (!opcoes.length) return null;
  for (const x of opcoes) x.deitada = x.altura <= espessura * 1.5 + 5 || espessura >= 0.35 * maior;
  // com emenda de perfil: primeiro com apoio plano, depois sem o encaixe pendurado
  if (facetas) opcoes.sort((a, b) => ((b.apoio > 0) - (a.apoio > 0)) || ((a.pendurado > 0) - (b.pendurado > 0)) || (b.deitada - a.deitada) || b.apoio - a.apoio || a.altura - b.altura);
  else opcoes.sort((a, b) => (b.deitada - a.deitada)
    || (Math.max(a.apoio, b.apoio) > 1.25 * Math.min(a.apoio, b.apoio) ? b.apoio - a.apoio : 0)
    || a.altura - b.altura);
  return opcoes[0];
}

/**
 * Depois do "Caber na A1": cada parte ganha o número da ordem de montagem (posição
 * antes de deitar), deita do jeito mais firme que cabe e a placa é arrumada.
 */
/**
 * Quatro vértices bem separados do objeto (o primeiro, o mais longe dele, o mais longe
 * da reta dos dois e o mais longe do plano dos três), pelo triângulo e o canto:
 * { t (desde o primeiro triângulo), k, p }.
 * Com eles a tela acha o giro e o deslocamento que levam a parte de volta à montagem.
 */
function pontosDeReferencia(m, o) {
  const p = m.posicoes, idx = m.indices, t0 = o.primeiroTriangulo, nT = o.numTriangulos;
  const pt = (i) => { const v = idx[(t0 * 3) + i] * 3; return [p[v], p[v + 1], p[v + 2]]; };
  const A = pt(0);
  let ib = 0, db = -1;
  for (let i = 0; i < nT * 3; i++) {
    const q = pt(i);
    const d = (q[0] - A[0]) ** 2 + (q[1] - A[1]) ** 2 + (q[2] - A[2]) ** 2;
    if (d > db) { db = d; ib = i; }
  }
  const B = pt(ib);
  const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
  const lu = Math.hypot(...u) || 1;
  let ic = 0, dc = -1;
  for (let i = 0; i < nT * 3; i++) {
    const q = pt(i);
    const w = [q[0] - A[0], q[1] - A[1], q[2] - A[2]];
    const x = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const d = Math.hypot(...x) / lu;
    if (d > dc) { dc = d; ic = i; }
  }
  // e o mais longe do plano dos três (diz se a parte foi espelhada)
  const C = pt(ic), w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
  const nn = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  const ln = Math.hypot(...nn) || 1;
  let id = 0, dd = -1;
  for (let i = 0; i < nT * 3; i++) {
    const q = pt(i);
    const d = Math.abs((q[0] - A[0]) * nn[0] + (q[1] - A[1]) * nn[1] + (q[2] - A[2]) * nn[2]) / ln;
    if (d > dd) { dd = d; id = i; }
  }
  return [0, ib, ic, id].map((i) => ({ t: Math.floor(i / 3), k: i % 3, p: pt(i) }));
}

/** Parte menor que isto (mm³) numa divisão é um pedacinho solto: vale avisar. */
const PEDACINHO = 2000;

function posicionarParaCaber(m, caixasOrig, nomesOrig, planos, saida, caber, avisos, dicas = [], conectores = [], boneco = null) {
  const L = ladoUtil();
  const grupos = new Map();
  m.objetos.forEach((o, io) => {
    if (!o._cortado && !o._solto) return;
    if (!grupos.has(o._origem)) grupos.set(o._origem, []);
    grupos.get(o._origem).push(io);
  });
  // a ordem de montagem de cada peça (de baixo para cima, da esquerda para a direita)
  const ordens = new Map();
  for (const [g, lista] of grupos) {
    const itens = lista.filter((io) => !m.objetos[io]._solto).map((io) => {
      const c = caixaGirada(m, m.objetos[io], null);
      return { io, min: c.min, max: c.max };
    });
    ordens.set(g, ordemDeMontagem(itens).map((it) => it.io));
  }
  // o número nas emendas (2.4b): grava "2-3" nas duas faces e mede o mapa de montagem.
  // A malha é refeita, mas os objetos ficam nos mesmos índices.
  const chaves = [...grupos.keys()];
  const gravacao = gravarEmendas(m, chaves.map((g) => ordens.get(g)), planos, conectores, { gravar: caber.numeros !== false, montar: montarResultado, ladoDe: boneco && ((o) => (o._boneco == null ? '' : boneco.lados[o._boneco])) });
  if (gravacao.semLugar) avisos.push(`${gravacao.semLugar === 1 ? 'Uma emenda ficou' : `${gravacao.semLugar} emendas ficaram`} sem o número gravado: a face é pequena demais (o número precisa de pelo menos 4 mm de altura e 1,2 mm de parede em volta). Confira pelo mapa de montagem.`);
  const emendasDe = new Map(chaves.map((g, k) => [g, gravacao.emendas[k]]));
  if (saida) saida.emendas = chaves.map((g) => ({ peca: nomesOrig[g], partes: ordens.get(g).length, emendas: emendasDe.get(g) })).filter((x) => x.partes > 1);
  let idMontagem = 0;
  for (const o of m.objetos) if (o.montada && o.montada.id > idMontagem) idMontagem = o.montada.id;
  const info = [];
  const naoCabem = [];
  const miudas = []; // pedacinhos que o corte soltou de uma ponta do modelo
  const deInfo = new Map(); // objeto → posição em info (para pôr a placa no fim)
  const filas = []; // por grupo: os objetos na ordem (partes pelo número, depois os conectores)
  for (const [g, lista] of grupos) {
    const ordem = ordens.get(g).map((io) => ({ io, o: m.objetos[io] }));
    const id = ++idMontagem;
    // o lado de baixo que o planejador achou para cada parte (a parte que tem o ponto)
    const alvoGrupo = new Set([g]);
    const dicaDe = new Map();
    for (const dc of dicas) {
      const k = objetoDoPonto(m, dc.ponto, alvoGrupo);
      if (k >= 0 && !dicaDe.has(m.objetos[k])) dicaDe.set(m.objetos[k], dc.baixo);
    }
    filas.push([...ordem.map((it) => it.o), ...lista.filter((io) => m.objetos[io]._solto).map((io) => m.objetos[io])]);
    ordem.forEach((it, k) => {
      const o = it.o;
      if (ordem.length > 1) {
        const parte = boneco ? (o._boneco == null ? boneco.corpo : boneco.nomes[o._boneco]) : null;
        o.nome = `${nomesOrig[g]} · ${parte || k + 1}`;
        o.partes[0].nome = o.nome;
        // onde a parte fica montada (só para a tela: "Ver montada")
        o.montada = { id, peca: nomesOrig[g], numero: k + 1, total: ordem.length, refs: pontosDeReferencia(m, o), emendas: emendasDe.get(g), gravou: caber.numeros !== false, ...(parte ? { parte } : {}) };
      }
      const j = melhorJeito(m, o, planos, L, dicaDe.get(o), o._facetas || null);
      if (j) moverObjeto(m, o, j.R, [0, 0, 0]);
      else naoCabem.push(o.nome);
      if (j && caber.deitadas && !j.deitada) avisos.push(`"${o.nome}" só cabe em pé.`);
      const cx = caixaGirada(m, o, null);
      const vol = volumeDoObjeto(m, o);
      if (ordem.length > 1 && vol < PEDACINHO && !boneco) miudas.push(o.nome);
      deInfo.set(o, info.length);
      info.push({
        nome: o.nome, numero: k + 1, filamento: o.extrusora, triangulos: o.numTriangulos,
        deitada: !!(j && j.deitada), diagonal: !!(j && j.diagonal), cabe: !!j,
        medidas: cx.tamanho.map((x) => Math.round(x * 10) / 10),
        volume: Math.round(vol / 100) / 10, // cm³
        miuda: ordem.length > 1 && vol < PEDACINHO && !boneco,
      });
    });
  }
  if (miudas.length) avisos.push(`${miudas.length === 1 ? `"${miudas[0]}" é um pedacinho solto` : `${miudas.join(', ')} são pedacinhos soltos`} (menos de 2 cm³): o corte passou rente a uma ponta do modelo. Tente "Emendas menores" ou mova o corte.`);
  if (naoCabem.length) avisos.push(`${naoCabem.length === 1 ? `"${naoCabem[0]}" ainda não cabe` : `${naoCabem.length} partes ainda não cabem`} na mesa: corte de novo.`);
  if (saida) {
    saida.grupos = [...grupos.keys()].sort((a, b) => a - b);
    saida.objetos = [...grupos.values()].flat().sort((a, b) => a - b);
  }
  // as partes vão para as placas na ordem dos números (a primeira na placa da peça; o que
  // não couber vai para placa nova; o que é pequeno preenche o lugar que sobrou)
  const mover = (io, d) => deslocarObjeto(m, io, d);
  for (const o of m.objetos) { delete o._origem; delete o._cortado; delete o._solto; delete o._v0; delete o._v1; delete o._facetas; delete o._boneco; }
  levarParaPlaca(m, mover);
  for (const fila of filas) {
    const lista = fila.map((o) => m.objetos.indexOf(o)).filter((io) => io >= 0);
    if (!lista.length) continue;
    const ip0 = Math.max(0, m.placas.findIndex((pl) => pl.objetos.includes(lista[0])));
    const dentro = new Set(lista);
    for (const pl of m.placas) pl.objetos = pl.objetos.filter((io) => !dentro.has(io));
    const destinos = [ip0];
    for (const io of lista) {
      if (destinos.some((ip) => cabeLivre(m, io, ip, mover))) continue;
      novaPlaca(m, mover);
      const nova = m.placas.length - 1;
      destinos.push(nova);
      if (!cabeLivre(m, io, nova, mover)) colocarNaPlaca(m, io, nova, mover); // maior que a mesa: fica no centro
    }
  }
  for (const [o, k] of deInfo) {
    const io = m.objetos.indexOf(o);
    const ip = m.placas.findIndex((pl) => pl.objetos.includes(io));
    if (ip >= 0) info[k].placa = ip + 1;
  }
  return info;
}
