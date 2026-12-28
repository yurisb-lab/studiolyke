// Tela inicial dos apps L.Y.K.E 3D: escolher o app, continuar o trabalho e abrir o que
// outro app deixou na caixa de entrada. Fica leve de propósito: não carrega o 3D nem
// as operações da Oficina (só a camada de armazenamento).

import { VERSAO, VERSAO_BALCAO, VERSAO_MAPAS, VERSAO_ECONOMIZAR, VERSAO_PERSONALIZACAO } from './config.js';
import * as armazenamento from './base/armazenamento.js';
import { iniciarTema } from './base/tema.js';
import { listarCaixa, endereco } from './base/caixa-entrada.js';
import { rascunhoParaContinuar } from './base/rascunhos.js';
import { ligarAtualizacao } from './base/ui/atualizar.js';

const NOMES_APPS = { oficina: 'Oficina', mapas: 'Mapas', balcao: 'Balcão', economizar: 'Economizar', personalizacao: 'Personalização', estudio: 'Estúdio', chat: 'chat' };

const $ = (id) => document.getElementById(id);

function quandoTexto(ms) {
  return new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

async function mostrarContinuar() {
  // o mesmo trabalho que a Oficina abre com ?continuar (o aberto em outra aba não entra)
  const rascunho = await rascunhoParaContinuar();
  if (!rascunho) return;
  const r = rascunho.registro;
  const n = (r.passos || []).length;
  $('continuar-texto').textContent =
    `"${r.nome}" (${r.base.nome}), com ${n} passo${n === 1 ? '' : 's'}, mexido em ${quandoTexto(r.alterado)}.`;
  $('continuar').hidden = false;
}

async function mostrarCaixa() {
  const itens = await listarCaixa();
  if (!itens.length) return;
  const lista = $('lista-caixa');
  lista.replaceChildren();
  for (const item of itens) {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = endereco(item.destino, item.id);
    const nome = document.createElement('span');
    nome.textContent = item.nome;
    const de = document.createElement('span');
    de.className = 'de';
    de.textContent = `${item.origem ? `de ${NOMES_APPS[item.origem] || item.origem} ` : ''}para ${NOMES_APPS[item.destino] || item.destino}`;
    a.append(nome, de);
    li.append(a);
    lista.append(li);
  }
  $('caixa').hidden = false;
}

async function iniciar() {
  iniciarTema().catch((e) => console.warn('Tema:', e));
  document.querySelectorAll('[data-versao]').forEach((el) => { el.textContent = VERSAO; });
  document.querySelectorAll('[data-versao-balcao]').forEach((el) => { el.textContent = VERSAO_BALCAO; });
  document.querySelectorAll('[data-versao-mapas]').forEach((el) => { el.textContent = VERSAO_MAPAS; });
  document.querySelectorAll('[data-versao-economizar]').forEach((el) => { el.textContent = VERSAO_ECONOMIZAR; });
  document.querySelectorAll('[data-versao-personalizacao]').forEach((el) => { el.textContent = VERSAO_PERSONALIZACAO; });
  const onde = await armazenamento.onde();
  $('onde-salva').textContent = onde === 'local'
    ? 'Seus trabalhos ficam salvos neste aparelho.'
    : `Seus trabalhos ficam: ${onde}.`;
  await Promise.all([mostrarContinuar().catch(() => {}), mostrarCaixa().catch(() => {})]);
  ligarAtualizacao({ direto: true }).catch((e) => console.warn('Service worker não registrado:', e));
  document.documentElement.dataset.pronto = 'sim';
}

iniciar().catch((e) => {
  console.error(e);
  document.documentElement.dataset.pronto = 'sim';
});
