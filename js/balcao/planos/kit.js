// Kit por criança (Balcão, etapa 4.12f): um nome faz o chaveiro, a tag de mochila e o nome no
// lápis combinando (a mesma fonte, o mesmo contorno, as mesmas cores), e a lista da turma faz o
// kit de todo mundo. O telefone vai gravado no verso, sem gastar cor.
//
// As peças são as dos outros produtos (chaveiro.js, tag.js, lapis.js), com a mesma base e o mesmo
// relevo: a cor troca uma vez só, para todas juntas, e o kit inteiro divide a placa.
// (Na tag, que não tem contorno, a terceira cor vai na borda.)
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { gerarChaveiro, ErroChaveiro } from '../chaveiro.js';
import { CHAVEIRO_PADRAO } from '../padroes.js';
import { avisosDoDetalhe, nomeDoDetalhe } from '../contornos.js';
import { gerarPingente, nomeDoEnfeite } from '../enfeites.js';
import { montarMesa } from '../../base/lote.js';
import { FONTE_VERSO } from '../verso.js';
import { TAG } from './tag.js';
import { LAPIS } from './lapis.js';
import { ErroPlano, normalizarReceita, campoContorno, campoDetalhe, campoEngrossar, texto, numero, opcao, filamento } from './comum.js';

const FORMATOS_DO_KIT = [['contorno', 'Em volta do nome'], ['nuvem', 'Nuvem'], ['arredondado', 'Redondinho'], ['ondinhas', 'Ondinhas'], ['osso', 'Osso'], ['capsula', 'Cápsula']];
const PECAS = [['fazChaveiro', 'chaveiro'], ['fazTag', 'tag'], ['fazLapis', 'nome no lápis'], ['fazPingente', 'pingente']];
const listar = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} e ${l[l.length - 1]}` : l[0] || '');

export const KIT = {
  id: 'kit', nome: 'Kit por criança', arquivo: 'Kit', plural: 'kits',
  destaque: 'Chaveiro, tag de mochila e nome no lápis combinando. Cole a lista e sai o kit da turma toda.',
  grupos: [{ id: 'letras', rotulo: 'Fonte', fonte: 'lilitaone', textos: ['texto'], soFonte: true }],
  fontesExtras: (r) => (recado(r) || r.verso ? [FONTE_VERSO] : []),
  lote: { campos: ['texto', 'turma', 'telefone'], exemplo: 'Ana; 1º ano A; 85 90000-0001\nJoão; 1º ano A; 85 90000-0002\nMaria Clara; 1º ano A; 85 90000-0003', dica: 'Uma criança por linha: nome; turma; telefone. A turma e o telefone podem ficar de fora. Dois kits da Ana: Ana x2' },
  secoes: [
    { titulo: 'Criança', id: 'texto', campos: [
      texto('texto', 'Nome', 'Maria'), texto('turma', 'Turma', '1º ano A', { nota: 'opcional, vai na tag', exemplo: 'Ex.: 1º ano A' }),
      texto('telefone', 'Telefone do responsável', '', { nota: 'opcional', exemplo: 'Ex.: 85 90000-0000' }),
      opcao('ondeTelefone', 'Onde vai o telefone', 'verso', [['verso', 'Gravado no verso'], ['frente', 'Na frente da tag']], { dica: 'No verso, quem passa não lê o telefone da criança, e não gasta outra cor.' }),
    ] },
    { titulo: 'O que vai no kit', campos: [
      { k: 'fazChaveiro', tipo: 'marcar', rotulo: 'Chaveiro', padrao: true }, { k: 'fazTag', tipo: 'marcar', rotulo: 'Tag de mochila', padrao: true },
      { k: 'fazLapis', tipo: 'marcar', rotulo: 'Nome no lápis', padrao: true }, { k: 'fazPingente', tipo: 'marcar', rotulo: 'Pingente solto', nota: 'na cor da base', padrao: false },
    ] },
    { titulo: 'Contorno', campos: [campoContorno()] },
    { titulo: 'Base do chaveiro', mostrar: (r) => r.fazChaveiro, campos: [opcao('formato', 'Base do chaveiro', 'contorno', FORMATOS_DO_KIT, { colunas: true })] },
    { titulo: 'Enfeite', campos: [{ k: 'enfeite', tipo: 'enfeite', rotulo: 'Enfeite de todas as peças', padrao: 'nenhum' }] },
    { titulo: 'Recado no verso', campos: [texto('verso', 'Gravado atrás', '', { nota: 'opcional', max: 60, exemplo: 'Ex.: Feito com carinho', dica: 'Data, recado ou a sua marca. Com o telefone no verso, o recado fica só na tag.' })] },
    { titulo: 'Cores (AMS)', campos: [filamento('filBase', 'Base', 1), filamento('filLetras', 'Letras', 4), campoDetalhe(3)] },
    { titulo: 'Tamanhos', fechada: true, campos: [
      numero('altura', 'Letras do chaveiro', 14, 8, 30, 0.5, 'mm', { mostrar: (r) => r.fazChaveiro }),
      numero('maximo', 'Comprimento máximo do chaveiro', 90, 40, 200, 1, 'mm', { mostrar: (r) => r.fazChaveiro }),
      numero('larguraTag', 'Comprimento da tag', 82, 50, 150, 1, 'mm', { mostrar: (r) => r.fazTag }), numero('alturaTag', 'Altura da tag', 38, 22, 90, 1, 'mm', { mostrar: (r) => r.fazTag }),
      numero('alturaLapis', 'Letras do lápis', 11, 6, 25, 0.5, 'mm', { mostrar: (r) => r.fazLapis }), numero('furo', 'Furo do lápis', 7.4, 5, 14, 0.1, 'mm', { mostrar: (r) => r.fazLapis }),
      numero('base', 'Espessura da base', 3, 1.6, 6, 0.2), numero('relevo', 'Letras acima da base', 1, 0.4, 3, 0.2), campoEngrossar,
    ] },
  ],
  rotulo: (r) => r.texto,
  detalhe: (r) => listar(PECAS.filter(([k]) => r[k]).map(([, n]) => n)),
  gerar,
};

/** O que vai gravado atrás: o telefone, ou o recado. */
const recado = (r) => (r.ondeTelefone === 'verso' && r.telefone.trim() ? r.telefone.trim() : r.verso.trim());

function gerar(r, fontes) {
  if (!r.texto.trim()) throw new ErroPlano('Digite o nome da criança.');
  if (!PECAS.some(([k]) => r[k])) throw new ErroPlano('Marque pelo menos uma peça em "O que vai no kit".');
  const g = r.grupos.letras, avisos = [], pecas = [], atras = recado(r), comum = { texto: r.texto, base: r.base, relevo: r.relevo, filBase: r.filBase, filLetras: r.filLetras, filDetalhe: r.filDetalhe, contorno: r.contorno, enfeite: r.enfeite, filEnfeite: r.filLetras, engrossar: r.engrossar };
  const por = (rotulo, faz) => {
    try {
      const x = faz();
      pecas.push({ malha: x.malha, peca: rotulo });
      avisos.push(...x.avisos.map((a) => `${rotulo}: ${a}`));
    } catch (e) {
      if (!(e instanceof ErroChaveiro) && !(e instanceof ErroPlano)) throw e;
      throw new ErroPlano(`${rotulo}: ${e.message}`);
    }
  };
  if (r.fazChaveiro) por('Chaveiro', () => gerarChaveiro({ ...CHAVEIRO_PADRAO, ...comum, fonte: g.fonte, altura: r.altura, maximo: r.maximo, formato: r.formato, filMiolo: r.filLetras, verso: atras }, fontes));
  if (r.fazTag) por('Tag', () => TAG.gerar(normalizarReceita(TAG, { ...comum, texto2: r.turma, texto3: r.ondeTelefone === 'frente' ? r.telefone : '', largura: r.larguraTag, altura: r.alturaTag, filAro: nomeDoDetalhe(r.contorno) ? r.filDetalhe : r.filLetras, verso: atras === r.telefone.trim() ? [atras, r.verso.trim()].filter(Boolean).join(' ') : atras, grupos: { letras: g } }), fontes));
  if (r.fazLapis) por('Nome no lápis', () => LAPIS.gerar(normalizarReceita(LAPIS, { ...comum, altura: r.alturaLapis, furo: r.furo, grupos: { letras: g } }), fontes));
  if (r.fazPingente) por('Pingente', () => {
    const p = gerarPingente({ forma: r.enfeite === 'nenhum' ? 'coracao' : r.enfeite, tamanho: 24, furo: 'ponta', espessura: r.base, filCorpo: r.filBase, filMiolo: r.filBase }), [o] = p.malha.objetos;
    return { ...p, malha: { ...p.malha, objetos: [{ ...o, nome: `Pingente ${nomeDoEnfeite(p.receita.forma).toLowerCase()} (${r.texto.trim()})` }] } };
  });
  const { malha, placas } = montarMesa(pecas, { porCor: true });
  malha.nome = `Kit ${r.texto.trim()}`;
  return { malha, placas, pecas, medidas: { largura: 0, altura: 0, espessura: r.base + r.relevo }, avisos: [...new Set([...avisos, ...avisosDoDetalhe(r)])], detalhe: `kit de ${r.texto.trim()}: ${KIT.detalhe(r)}`, titulo: `${pecas.length} ${pecas.length === 1 ? 'peça' : 'peças'}` };
}
