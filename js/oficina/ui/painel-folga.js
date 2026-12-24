// Painel: a linha "Folga" do corte e os perfis de folga (etapa 2.2a).
// Só monta o HTML; quem cuida dos cliques é js/oficina/secoes/folga.js.

import { icone } from '../../base/ui/icones.js';
import { nomeDoPerfil, perfilPadrao, FOLGA_MIN, FOLGA_MAX } from '../../base/perfis-folga.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mm = (x) => Number(x).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 3 });
const data = (t) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' });

/**
 * f = { dados, atual: { perfil, misturado, por }, escolha: 'filamento' | id,
 *       filamentos: [{ n, cor, rotulo }], desatualizados }
 */
export function htmlDaFolga(f) {
  const { dados, atual, escolha } = f;
  const opcoes = [
    `<option value="filamento"${escolha === 'filamento' ? ' selected' : ''}>Pelo filamento: ${esc(nomeDoPerfil(atual.perfil))}</option>`,
    ...dados.perfis.map((p) => `<option value="${esc(p.id)}"${escolha === p.id ? ' selected' : ''}>${esc(nomeDoPerfil(p))}</option>`),
  ].join('');
  return `
    <div class="linha-folga">
      <label class="campo-rotulo" for="corte-perfil-folga" title="O espacinho de cada lado entre o conector e o buraco">Folga</label>
      <select id="corte-perfil-folga" title="Qual perfil de folga usar neste corte">${opcoes}</select>
      <button type="button" class="botao" data-f="plano sugerir comando a1" data-folga-perfis title="Ver e mudar a folga de cada marca (Encaixar › Folgas)">Perfis…</button>
    </div>
    ${atual.misturado && escolha === 'filamento' ? '<p class="dica">As peças usam filamentos com perfis diferentes: vai a folga do perfil padrão.</p>' : ''}`;
}

/** Placa de teste (2.2b): abrir para imprimir e dizer qual encaixou melhor. */
export function htmlDaPlaca(f) {
  const { dados } = f;
  const id = f.placaPerfil && dados.perfis.some((p) => p.id === f.placaPerfil) ? f.placaPerfil : dados.padrao;
  const perfil = dados.perfis.find((p) => p.id === id);
  const botoes = f.folgasTeste.map((v) => {
    const ativo = Math.abs(perfil.folga - v) < 1e-9;
    return `<button type="button" class="segmento${ativo ? ' ativo' : ''}" data-placa-resultado="${v}" aria-pressed="${ativo}" title="O ${Math.round(v * 100)} encaixou melhor: folga de ${mm(v)} mm">${Math.round(v * 100)}</button>`;
  }).join('');
  return `
    <div class="placa-de-teste" id="placa-de-teste">
      <p class="dica">Uma placa (70 × 69 × 8 mm) com 5 colunas, cada uma com uma folga (o número é em centésimos: 10 = 0,10 mm). Em cada coluna: rasgo de biscoito, furo de pino, furo de pino em D, furinho para um pedaço de 10 mm do próprio filamento e o encaixe da bola do pescoço. As peças de testar saem soltas do lado. Imprima com o filamento do perfil.</p>
      <div class="linha-folga">
        <select id="placa-perfil" aria-label="Perfil da placa de teste">${dados.perfis.map((p) => `<option value="${esc(p.id)}"${p.id === id ? ' selected' : ''}>${esc(p.nome)}</option>`).join('')}</select>
        <button type="button" class="botao" data-placa-abrir title="Abre a placa como um modelo novo (o trabalho atual fica guardado)">Abrir a placa</button>
      </div>
      <p class="dica">Vai fazer um boneco articulado? Imprima antes as dobradiças de teste: três, com folga de 0,10, 0,20 e 0,30 mm.</p>
      <button type="button" class="botao" data-dobradicas-abrir title="Abre três dobradiças pequenas como um modelo novo (o trabalho atual fica guardado)">Abrir as dobradiças de teste</button>
      <div class="campo-rotulo" id="rotulo-placa-resultado">Depois de imprimir: qual encaixou melhor?</div>
      <div class="segmentos" role="group" aria-labelledby="rotulo-placa-resultado">${botoes}</div>
      <p class="dica">O certo entra com a pressão do dedo, não fica jogando e não cai com a placa de cabeça para baixo. Ficou entre dois? Ponha o meio (ex.: 0,175) no campo da folga do perfil (Folgas).</p>
      <p class="dica">A bola do pescoço (Ø8 mm, em Cortar › Boneco) deve entrar com um clique e segurar a cabeça. Anote o número da coluna em que ela ficou melhor: as medidas ainda esperam este teste.</p>
    </div>`;
}

/** Os perfis de folga e qual marca está em cada filamento (Encaixar › Folgas). */
export function htmlDosPerfis(f) {
  const { dados } = f;
  const padrao = perfilPadrao(dados);
  const perfis = dados.perfis.map((p) => `
      <li class="perfil-folga" data-perfil="${esc(p.id)}">
        <input type="text" class="perfil-nome" data-perfil-nome="${esc(p.id)}" value="${esc(p.nome)}" maxlength="40" aria-label="Nome do perfil" autocomplete="off">
        <label class="campo-mm" title="Folga por lado"><input type="number" data-perfil-folga="${esc(p.id)}" min="${FOLGA_MIN}" max="${FOLGA_MAX}" step="0.005" value="${p.folga}" inputmode="decimal" aria-label="Folga de ${esc(p.nome)} (mm)"><span>mm</span></label>
        <button type="button" class="botao${p.id === dados.padrao ? ' ativo' : ''}" data-perfil-padrao="${esc(p.id)}" aria-pressed="${p.id === dados.padrao}" title="${p.id === dados.padrao ? 'Este é o perfil padrão' : 'Usar como padrão'}">${p.id === dados.padrao ? `${icone('estrela-cheia')}Padrão` : icone('estrela')}</button>
        <button type="button" class="botao discreto" data-perfil-apagar="${esc(p.id)}"${dados.perfis.length <= 1 ? ' disabled' : ''} aria-label="Apagar o perfil ${esc(p.nome)}" title="Apagar">${icone('lixo')}</button>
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
      <p class="dica">Folga é o espacinho de cada lado entre o conector e o buraco. Pequena demais, não entra; grande demais, fica jogando. Cada marca de filamento pode pedir uma diferente.</p>
      <ul class="lista-perfis">${perfis}</ul>
      <button type="button" class="botao" data-perfil-novo>＋ Novo perfil</button>
      <h4>Filamentos do AMS</h4>
      <p class="dica">Diga uma vez qual marca está em cada filamento: o corte usa a folga dela.</p>
      <ul class="lista-filamentos-folga">${filamentos}</ul>
      ${atualizar}
    </div>`;
}
