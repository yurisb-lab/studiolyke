// Painel: a linha "Folga" do corte e os perfis de folga (etapa 2.2a).
// Só monta o HTML; quem cuida dos cliques é js/oficina/secoes/folga.js.

import { nomeDoPerfil, perfilPadrao, FOLGA_MIN, FOLGA_MAX } from '../../base/perfis-folga.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mm = (x) => Number(x).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 3 });
const data = (t) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' });

/**
 * f = { dados, atual: { perfil, misturado, por }, escolha: 'filamento' | id, aberto,
 *       filamentos: [{ n, cor, rotulo }], desatualizados }
 */
export function htmlDaFolga(f) {
  const { dados, atual, escolha } = f;
  const opcoes = [
    `<option value="filamento"${escolha === 'filamento' ? ' selected' : ''}>Pelo filamento: ${esc(nomeDoPerfil(atual.perfil))}</option>`,
    ...dados.perfis.map((p) => `<option value="${esc(p.id)}"${escolha === p.id ? ' selected' : ''}>${esc(nomeDoPerfil(p))}</option>`),
  ].join('');
  const linha = `
    <div class="linha-folga">
      <label class="campo-rotulo" for="corte-perfil-folga" title="O espacinho de cada lado entre o conector e o buraco">Folga</label>
      <select id="corte-perfil-folga" title="Qual perfil de folga usar neste corte">${opcoes}</select>
      <button type="button" class="botao" data-folga-perfis aria-expanded="${f.aberto}" title="Ver e mudar os perfis de folga">Perfis…</button>
    </div>
    ${atual.misturado && escolha === 'filamento' ? '<p class="dica">As peças usam filamentos com perfis diferentes: vai a folga do perfil padrão.</p>' : ''}`;
  return linha + (f.aberto ? htmlDosPerfis(f) : '');
}

function htmlDosPerfis(f) {
  const { dados } = f;
  const padrao = perfilPadrao(dados);
  const perfis = dados.perfis.map((p) => `
      <li class="perfil-folga" data-perfil="${esc(p.id)}">
        <input type="text" class="perfil-nome" data-perfil-nome="${esc(p.id)}" value="${esc(p.nome)}" maxlength="40" aria-label="Nome do perfil" autocomplete="off">
        <label class="campo-mm" title="Folga por lado"><input type="number" data-perfil-folga="${esc(p.id)}" min="${FOLGA_MIN}" max="${FOLGA_MAX}" step="0.005" value="${p.folga}" inputmode="decimal" aria-label="Folga de ${esc(p.nome)} (mm)"><span>mm</span></label>
        <button type="button" class="botao${p.id === dados.padrao ? ' ativo' : ''}" data-perfil-padrao="${esc(p.id)}" aria-pressed="${p.id === dados.padrao}" title="${p.id === dados.padrao ? 'Este é o perfil padrão' : 'Usar como padrão'}">${p.id === dados.padrao ? '★ Padrão' : '☆'}</button>
        <button type="button" class="botao discreto" data-perfil-apagar="${esc(p.id)}"${dados.perfis.length <= 1 ? ' disabled' : ''} aria-label="Apagar o perfil ${esc(p.nome)}" title="Apagar">🗑</button>
        <small class="perfil-testado">${p.testado ? `testado na placa em ${data(p.testado)}` : 'ainda não testado na placa'}</small>
      </li>`).join('');
  const filamentos = f.filamentos.map(({ n, cor, rotulo, ligado }) => `
      <li class="filamento-folga">
        <span class="amostra" style="background:${esc(cor)}" aria-hidden="true"></span>
        <span title="Filamento ${n}">${esc(rotulo)}</span>
        <select data-filamento-perfil="${n}" aria-label="Perfil do filamento ${n}">
          <option value=""${ligado ? '' : ' selected'}>Padrão (${esc(padrao.nome)})</option>
          ${dados.perfis.map((p) => `<option value="${esc(p.id)}"${ligado === p.id ? ' selected' : ''}>${esc(p.nome)}</option>`).join('')}
        </select>
      </li>`).join('');
  const atualizar = f.desatualizados
    ? `<p class="dica">${f.desatualizados === 1 ? '1 corte deste projeto foi feito' : `${f.desatualizados} cortes deste projeto foram feitos`} com outra folga.</p>
       <button type="button" class="botao" data-folga-atualizar>Usar a folga dos perfis em todos os cortes</button>`
    : '';
  return `
    <div class="perfis-folga" id="perfis-folga">
      <h3>Perfis de folga</h3>
      <p class="dica">Folga é o espacinho de cada lado entre o conector e o buraco. Pequena demais, não entra; grande demais, fica jogando. Cada marca de filamento pode pedir uma diferente.</p>
      <ul class="lista-perfis">${perfis}</ul>
      <button type="button" class="botao" data-perfil-novo>＋ Novo perfil</button>
      <h4>Filamentos do AMS</h4>
      <p class="dica">Diga uma vez qual marca está em cada filamento: o corte usa a folga dela.</p>
      <ul class="lista-filamentos-folga">${filamentos}</ul>
      ${atualizar}
    </div>`;
}
