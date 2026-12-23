// A parte de tela dos guardados (Balcão e Mapas): perguntar antes de trocar um pelo outro
// e o Desfazer de quem apagou.

import { avisar } from './paineis.js';
import { perguntar } from './perguntar.js';
import { iguais, chaveLivre, numeroLivre, comNumero, tirarGuardado } from '../guardados.js';

const quando = (ms) => (ms ? new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');

/**
 * Onde guardar: { chave, copia, atualiza } ou null (desistiu).
 *   guardados    a lista de agora ({ chave, copia?, alterado })
 *   base         a chave do pedido (nome e tipo); identidade: o pedido inteiro, sem cortar
 *   nome         como aparece na pergunta; detalhe(g): fonte e medidas do que já existe
 *   aberto       a chave do guardado que está aberto (se for do mesmo nome, é ele que atualiza)
 */
export async function escolherOndeGuardar({ guardados, base, identidade, identidadeDe, nome, detalhe, aberto = null }) {
  const mesmos = iguais(guardados, identidade, identidadeDe);
  if (!mesmos.length) return { chave: chaveLivre(base, guardados.map((g) => g.chave)), copia: 1, atualiza: false };
  const alvo = mesmos.find((g) => g.chave === aberto) || mesmos[0];
  const deQuando = quando(alvo.alterado);
  const resposta = await perguntar(
    `Já existe "${comNumero(nome, alvo)}" nos guardados: ${detalhe(alvo)}${deQuando ? `, de ${deQuando}` : ''}. É o mesmo pedido ou outro com o mesmo nome?`,
    [{ id: 'outro', rotulo: 'Guardar outro' }, { id: 'atualizar', rotulo: `Atualizar "${comNumero(nome, alvo)}"` }],
    { titulo: 'Já tem um guardado com esse nome' },
  );
  if (resposta === 'atualizar') return { chave: alvo.chave, copia: alvo.copia || 1, atualiza: true };
  if (resposta === 'outro') return { chave: chaveLivre(base, guardados.map((g) => g.chave)), copia: numeroLivre(mesmos), atualiza: false };
  return null;
}

/** Apaga e deixa um "Desfazer" no aviso. recarregar: refaz a lista na tela. */
export async function apagarComDesfazer({ chaves, nome, recarregar }) {
  const voltar = await tirarGuardado(chaves);
  await recarregar();
  avisar(`${nome} apagado dos guardados.`, 'ok', 10000, {
    rotulo: 'Desfazer',
    fazer: async () => {
      try {
        await voltar();
        await recarregar();
        avisar(`${nome} voltou para os guardados.`, 'ok', 2500);
      } catch (e) {
        avisar(`Não consegui desfazer: ${e.message}`, 'erro', 0);
      }
    },
  });
}
