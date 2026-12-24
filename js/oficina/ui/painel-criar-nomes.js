// Painel da aba Criar, quarta parte: medidas com nome e tamanhos P, M e G (C8a e C8b), e as
// formas guardadas (C8c e C8d). Só desenha; quem faz é js/oficina/secoes/criar-nomes.js.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { icone } from '../../base/ui/icones.js';
import { avisos, esc, mm } from './pecas-do-painel.js';

const caixinha = (atributo, nome, marcado) => `<label class="interruptor"><input type="checkbox" ${atributo}${marcado ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>${nome}</span></label>`;
const texto = (v) => (typeof v === 'number' ? mm(v) : v);

export function htmlNomes(d) {
  const linhas = d.nomes.map((n) => `<li><span>${esc(n.nome)}${typeof n.valor === 'string' ? `<small class="criar-conta">${n.erro ? 'conta com erro' : `= ${mm(n.numero)} mm`}</small>` : ''}</span>
      <input type="text" class="campo-nome-valor" autocomplete="off" data-nome-valor="${esc(n.nome)}" value="${esc(texto(n.valor))}" aria-label="Valor de ${esc(n.nome)}">
      <button type="button" class="botao pequeno" data-nome-tirar="${esc(n.nome)}" aria-label="Apagar ${esc(n.nome)}">Apagar</button></li>`).join('');
  return `
    <p class="dica">Dê nome a um número e escreva o nome nos campos das formas: <strong>largura</strong>, ou <strong>largura - 4</strong>. Mudou aqui, as peças acompanham.</p>
    ${linhas ? `<ul class="criar-lista criar-nomes">${linhas}</ul>` : '<p class="vazio-texto">Nenhuma medida com nome.</p>'}
    ${d.podeNomear ? `<button type="button" class="botao principal" data-nome-da-peca>Dar nome às medidas de ${esc(d.podeNomear)}</button>` : ''}
    <h3>Nova medida</h3>
    <div class="criar-nome-novo"><input type="text" autocomplete="off" maxlength="24" data-nome-novo placeholder="nome" aria-label="Nome da medida" value="${esc(d.novo.nome)}"><input type="text" autocomplete="off" data-nome-novo-valor placeholder="80" aria-label="Valor da medida" value="${esc(d.novo.valor)}"><button type="button" class="botao" data-nome-criar>Criar</button></div>
    ${htmlTamanhos(d.tamanhos)}`;
}

function htmlTamanhos(t) {
  const cabeca = '<h3>Vários tamanhos</h3>';
  if (!t.linhas.length) return `${cabeca}<p class="dica">${t.dica}</p>`;
  return `${cabeca}<p class="dica">Uma cópia de ${esc(t.quem)} para cada coluna, cada tamanho na própria placa.</p>
    <div class="criar-tamanhos" style="--colunas:${t.nomes.length}"><span></span>${t.nomes.map((n, i) => `<input type="text" autocomplete="off" maxlength="16" data-tamanho-nome="${i}" value="${esc(n)}" aria-label="Nome do tamanho ${i + 1}">`).join('')}
    ${t.linhas.map((l) => `<span>${esc(l.nome)}</span>${l.valores.map((v, i) => `<input type="text" inputmode="decimal" autocomplete="off" data-tamanho-valor="${esc(l.nome)}" data-coluna="${i}" value="${mm(v)}" aria-label="${esc(l.nome)} no tamanho ${esc(t.nomes[i])}">`).join('')}`).join('')}</div>
    <div class="ajustes-selecao"><button type="button" class="botao" data-tamanho-mais="1"${t.nomes.length >= 6 ? ' disabled' : ''}>Mais um tamanho</button><button type="button" class="botao" data-tamanho-mais="-1"${t.nomes.length <= 1 ? ' disabled' : ''}>Menos um</button></div>
    <button type="button" class="botao principal" data-tamanho-fazer>${icone('repetir')}Fazer os tamanhos</button>`;
}

export function htmlGuardadas(d) {
  const itens = d.lista.map((f) => `<li class="cabeca guardada">
      <button type="button" class="cabeca-escolher" data-guardada-por="${f.id}" title="Pôr na mesa">${f.miniatura ? `<img src="${f.miniatura}" alt="" width="56" height="56">` : icone('minhas')}
        <span><strong>${esc(f.nome)}</strong><small>${f.tamanho.map((v) => mm(Math.round(v * 10) / 10)).join(' × ')} mm${f.balcao ? ' · no Balcão' : ''}</small></span></button>
      <div class="guardada-botoes"><button type="button" class="botao pequeno" data-guardada-balcao="${f.id}" aria-expanded="${d.aberta === f.id}">Balcão</button><button type="button" class="botao pequeno" data-guardada-nome="${f.id}" aria-label="Mudar o nome de ${esc(f.nome)}">Nome</button><button type="button" class="botao pequeno" data-guardada-apagar="${f.id}" aria-label="Apagar ${esc(f.nome)}">Apagar</button></div>
      ${d.aberta === f.id ? htmlBalcao(d.balcao) : ''}</li>`).join('');
  return `
    <p class="dica">Ficam neste aparelho e servem em qualquer projeto. Toque numa para pôr na mesa.</p>
    <button type="button" class="botao principal" data-guardada-nova${d.quem ? '' : ' disabled'}>${icone('minhas')}${d.quem ? `Guardar ${esc(d.quem)}` : 'Escolha uma peça para guardar'}</button>
    ${avisos(d.motivo ? [d.motivo] : [])}
    ${itens ? `<ul class="lista-cabecas">${itens}</ul>` : '<p class="vazio-texto">Nenhuma forma guardada ainda.</p>'}`;
}

/** O que a pessoa do Balcão pode mudar neste modelo. */
function htmlBalcao(b) {
  if (!b) return '';
  return `<section class="guardada-balcao"><p class="dica">No Balcão, dá para mudar só o que você marcar aqui:</p>
    ${b.nomes.map((n) => caixinha(`data-balcao-nome="${esc(n.nome)}"`, `${esc(n.nome)} (${mm(n.valor)} mm)`, b.abertos.nomes.includes(n.nome))).join('')}
    ${b.temTexto ? caixinha('data-balcao-opcao="textos"', 'O texto', b.abertos.textos) : ''}
    ${caixinha('data-balcao-opcao="cores"', 'A cor do filamento', b.abertos.cores)}
    ${b.nomes.length ? '' : '<p class="dica">Para deixar uma medida aberta, dê nome a ela em Medidas e guarde a peça de novo.</p>'}
    <div class="ajustes-selecao"><button type="button" class="botao principal" data-balcao-mandar>${b.ja ? 'Guardar as mudanças' : 'Mandar para o Balcão'}</button>${b.ja ? '<button type="button" class="botao" data-balcao-tirar>Tirar do Balcão</button>' : ''}</div></section>`;
}
