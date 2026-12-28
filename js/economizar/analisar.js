// Junta tudo o que as sugestões precisam saber do modelo, num pacote pequeno que vai para a
// tela (a malha não sai do worker, e ele fecha logo depois: bom para o PC de 4 GB).

import { placaDeCadaObjeto } from '../base/placas.js';
import { corDoFilamento } from '../base/projeto.js';
import { medirPurga, configDoArquivo, ajustesDaPurga, coresPorCamada, contarPurga, torreDispensavel } from '../base/purga.js';
import { GIROS, APOIO_MIN, apoioDaPeca, copiasQueCabem } from '../base/apoio.js';
import { medirObjeto } from './medir.js';
import { numero } from './ajustes.js';
import { chaveDaCamada } from './conta.js';
import { camadaAlvo } from './sugestoes.js';

const PURGA_QUE_CONTA = 5; // g por placa: menos que isso não vale falar em cópias
const FAIXAS = /^Metadata\/(layer_config_ranges\.xml|layer_heights_profile\.txt)$/i;

/** O estado dos ajustes (ajustes.js) de uma malha: configA1 entra quando o arquivo não traz a dele. */
export function estadoDaMalha(malha, configA1) {
  return {
    cfg: configDoArquivo(malha) || configA1 || {},
    objetos: malha.objetos.map((o) => ({ nome: o.nome, config: o.config || [], partes: o.partes.map((p) => ({ config: p.config || [] })) })),
  };
}

/** Pintura de suporte ou reforço feitos à mão: o suporte é de propósito. */
const suporteDeProposito = (malha) => malha.objetos.some((o) => o.partes.some((p) => p.subtipo === 'support_enforcer'))
  || !!(malha.pinturaOutros && new TextDecoder().decode(malha.pinturaOutros.atributos).includes('paint_supports'));

/** Virar a peça que mais troca de cor pouparia purga? (só posições que apoiam bem e não pedem mais suporte) */
function melhorGiro(malha, placas, cfg) {
  const aj = ajustesDaPurga(cfg), p = placas.filter((x) => x.trocas && x.objetos.length === 1).sort((a, b) => b.gramas - a.gramas)[0];
  if (!p) return null;
  const io = p.objetos[0], antes = apoioDaPeca(malha, io, [0, 0, 1]);
  const l = GIROS.map((g) => ({ g, gramas: contarPurga(coresPorCamada(malha, io, aj, g.d).usa, aj).gramas })).sort((a, b) => a.gramas - b.gramas);
  for (const { g, gramas } of l) {
    if (p.gramas - gramas < Math.max(3, 0.1 * p.gramas)) return null;
    const a = apoioDaPeca(malha, io, g.d);
    if (a.apoio >= Math.max(APOIO_MIN, 0.3 * antes.apoio) && a.pendurado <= 1.2 * antes.pendurado + 50) return { nome: malha.objetos[io].nome, jeito: g.nome, economia: p.gramas - gramas };
  }
  return null;
}

/**
 * Analisa a malha: { estado, medidas }. medidas = { objetos (medir.js, null = não imprime), placas, purga: { "0.160": [placas] },
 *   multiplicador, cores, torreAToa, giro, copias, faixas, corDeImagem, suporteDeProposito, doBambu, triangulos }.
 */
export function analisar(malha, { configA1 = null, aoProgresso = () => {} } = {}) {
  const estado = estadoDaMalha(malha, configA1), { cfg } = estado, placaDe = placaDeCadaObjeto(malha);
  const algumaPlaca = placaDe.some((p) => p >= 0);
  const imprime = (io) => malha.objetos[io].imprimivel !== false && (!algumaPlaca || placaDe[io] >= 0);
  const objetos = malha.objetos.map((o, io) => { aoProgresso(0.4 * (io / malha.objetos.length)); return imprime(io) ? medirObjeto(malha, io) : null; });
  const grupos = new Map();
  objetos.forEach((m, io) => { if (!m) return; if (!grupos.has(placaDe[io])) grupos.set(placaDe[io], []); grupos.get(placaDe[io]).push(io); });
  const placas = [...grupos].sort((a, b) => a[0] - b[0]).map(([indice, l]) => ({ indice, objetos: l }));
  if (!placas.length) throw new Error('Nenhuma peça deste arquivo está marcada para imprimir.');
  // a purga na altura de camada de hoje e na que o app pode sugerir
  const h = numero(cfg.layer_height, 0.2), purga = {};
  aoProgresso(0.4);
  const hoje = medirPurga(malha, { cfg, detalhe: true, aoProgresso: (f) => aoProgresso(0.4 + 0.25 * f) });
  const guardar = (x) => x.placas.filter((p) => grupos.has(p.placa)).map(({ placa, trocas, torre, minutos, passos }) => ({ placa, trocas, torre, minutos, passos }));
  let giro = null, copias = null;
  if (hoje.trocas) {
    purga[chaveDaCamada(h)] = guardar(hoje);
    const alvo = camadaAlvo(h);
    if (alvo) purga[chaveDaCamada(alvo)] = guardar(medirPurga(malha, { cfg, mudar: { layer_height: String(alvo) }, detalhe: true, aoProgresso: (f) => aoProgresso(0.65 + 0.2 * f) }));
    giro = melhorGiro(malha, hoje.placas, cfg);
    const cara = hoje.placas.filter((p) => p.trocas && grupos.has(p.placa)).sort((a, b) => b.gramas - a.gramas)[0];
    const vezes = cara ? copiasQueCabem(malha, cara.objetos) : 1;
    if (vezes > 1 && cara.gramas >= PURGA_QUE_CONTA) copias = { vezes, gramas: cara.gramas };
  }
  aoProgresso(1);
  const cores = [...new Set(hoje.placas.flatMap((p) => p.cores.map((c) => c.cor)))].sort((a, b) => a - b);
  return {
    estado,
    medidas: {
      objetos, placas, purga, multiplicador: numero(cfg.flush_multiplier, 1) || 1,
      cores: cores.map((n) => ({ n, cor: corDoFilamento(malha, n) })), torreAToa: torreDispensavel(hoje), giro, copias,
      faixas: !!(malha.arquivo3mf && malha.arquivo3mf.extras.some((e) => FAIXAS.test(e.caminho))),
      corDeImagem: !!malha.corSuave && !malha.pinturaCor, suporteDeProposito: suporteDeProposito(malha), doBambu: !!configDoArquivo(malha), triangulos: malha.indices.length / 3,
    },
  };
}
