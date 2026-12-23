// Painel "Preparar boneco" (bloco 2.13): a lista dos passos na ordem de fazer, com o que o app
// achou em cada um, a chave de fazer ou pular e o "Ajustar" (abre a ferramenta do passo).
// Mora no lugar do painel do Corte, como as faixas e o destacar detalhe.

import { icone } from '../../base/ui/icones.js';
import { passosDoPreparo, CORES_DO_AMS } from '../nucleo/preparo-passos.js';
import { gramas, vezes } from './painel-purga.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const FIXOS = {
  prop: { estado: 'pode', texto: 'Mudar o tamanho da cabeça, dos braços ou das pernas, ou a pose. Abra em Ajustar.' },
  placas: { estado: 'fazer', texto: 'Cada peça no lugar dela, sem uma em cima da outra. As que já estão em placas separadas continuam nelas.' },
};

/** O que se sabe do passo agora (null = ainda não procurou). */
export const planoDoPasso = (s, id) => FIXOS[id] || s.planos[id] || null;

/** O passo vai ser feito? O que a pessoa escolheu vale mais que o que veio do app. */
export function passoLigado(s, id) {
  const p = planoDoPasso(s, id);
  if (!p || p.estado === 'nada' || id === 'prop') return false;
  return id in s.escolhas ? !!s.escolhas[id] : p.estado !== 'pode' && !s.desligados.has(id);
}

const conta = (n) => `${n} ${n === 1 ? 'passo' : 'passos'}`;
const temPrevia = (p) => !!p.previa && (p.previa.planos.length > 0 || p.previa.linhas.length > 0 || p.previa.trocas.length > 0);

function htmlPasso(s, passo) {
  const { id, nome } = passo, p = planoDoPasso(s, id), feito = s.feitos.has(id);
  if (!p) return `<li class="preparo-passo espera" data-passo="${id}"><p class="preparo-nome">${esc(nome)}</p><p class="preparo-texto">${s.procurando ? 'Procurando…' : 'Não procurei.'}</p></li>`;
  const ligado = passoLigado(s, id), semChave = p.estado === 'nada' || id === 'prop';
  const cabeca = semChave
    ? `<p class="preparo-nome">${feito && p.estado === 'nada' ? icone('certo') : ''}${esc(nome)}</p>`
    : `<label class="interruptor preparo-nome"><input type="checkbox" data-preparo-ligar="${id}"${ligado ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>${esc(nome)}</span></label>`;
  return `<li class="preparo-passo ${ligado ? 'ligado' : semChave ? 'nada' : 'desligado'}${s.ver === id ? ' vendo' : ''}" data-passo="${id}">
      ${cabeca}
      <p class="preparo-texto">${feito ? '<strong>Feito.</strong> ' : ''}${esc(p.texto)}${!ligado && !semChave && p.estado !== 'pode' && !(id in s.escolhas) ? ' <em>Desligado, como da última vez.</em>' : ''}</p>
      ${(p.avisos || []).map((a) => `<p class="aviso-corte">${esc(a)}</p>`).join('')}
      <div class="preparo-botoes">
        ${temPrevia(p) ? `<button type="button" class="botao" data-preparo-ver="${id}" aria-pressed="${s.ver === id}" title="Mostrar só este passo na peça">Ver</button>` : ''}
        <button type="button" class="botao" data-preparo-ajustar="${id}" title="Abrir a ferramenta deste passo">Ajustar</button>
      </div>
    </li>`;
}

const ANDAMENTO = { espera: 'Não foi feito.', fazendo: 'Fazendo agora…', feito: 'Feito', pulado: 'Nada para fazer', falhou: 'Não deu certo' };

const lista = (nomes) => `${nomes.slice(0, 3).map((n) => `"${esc(n)}"`).join(', ')}${nomes.length > 3 ? ` e mais ${nomes.length - 3}` : ''}`;
const quantos = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const cm2 = (mm2) => (mm2 / 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/** As linhas da conferência (2.13c): [{ id, certo, texto (HTML), botao }]. */
export function linhasDaConferencia(c) {
  const l = [], n = c.filamentos.length, soltas = c.noAr.reduce((s, x) => s + x.soltas.length, 0), area = c.semApoio.reduce((s, x) => s + x.area, 0), p = c.purga;
  l.push({ id: 'pecas', certo: true, texto: `${quantos(c.pecas, 'peça', 'peças')}${c.pinos ? ` e ${quantos(c.pinos, 'pino', 'pinos')}${c.reserva ? ` (${c.reserva} de reserva)` : ''}` : ''}, em ${quantos(c.placas, 'placa', 'placas')}.` });
  l.push({ id: 'fechadas', certo: !c.abertas.length, texto: c.abertas.length ? `Malha aberta em ${lista(c.abertas)}. Use Consertar › Conferir.` : 'Todas fechadas, prontas para fatiar.' });
  l.push({ id: 'cabe', certo: !c.grandes.length, texto: c.grandes.length ? `Não cabe na A1: ${lista(c.grandes)}. Use Cortar › Caber na A1.` : 'Todas cabem na A1.' });
  l.push({ id: 'cores', certo: n <= CORES_DO_AMS, texto: n <= CORES_DO_AMS ? `${quantos(n, 'filamento', 'filamentos')}: cabe no AMS.` : `${n} filamentos, e o AMS tem ${CORES_DO_AMS}. Junte as parecidas em Cor › Trocar cor.` });
  l.push({ id: 'ar', certo: !soltas && !area, botao: soltas || area ? 'ar' : null, texto: soltas ? `${soltas === 1 ? 'Um lugar nasce' : `${soltas} lugares nascem`} no ar, em ${lista(c.noAr.map((x) => x.nome))}: ligue o suporte no Bambu Studio.`
    : area ? `Nada nasce solto no ar, mas ${cm2(area)} cm² ficam virados para baixo, a maior parte em ${lista([c.semApoio[0].nome])}. Veja se precisa de suporte.` : 'Nada fica no ar.' });
  if (p) l.push({ id: 'purga', certo: true, botao: p.trocas ? 'purga' : null, texto: p.trocas ? `≈ ${gramas(p.gramas)} de purga, em ${vezes(p.trocas)}.` : 'Nenhuma troca de cor, sem purga.' });
  return l;
}

function htmlConferencia(s) {
  if (!s.conferencia) return '';
  const botoes = { ar: `<button type="button" class="botao" data-preparo-ar aria-pressed="${s.vendoAr}" title="Mostra por baixo, em vermelho">Ver</button>`, purga: '<button type="button" class="botao" data-preparo-purga title="Abre a Purga, já medida">Abrir</button>' };
  return `<h3 class="preparo-titulo">Conferência</h3>
    <ul class="preparo-lista" id="conferencia-preparo">${linhasDaConferencia(s.conferencia).map((x) => `<li class="preparo-confere ${x.certo ? 'certo' : 'atencao'}" data-confere="${x.id}">${icone(x.certo ? 'certo' : 'aviso')}<p>${x.texto}</p>${x.botao ? botoes[x.botao] : ''}</li>`).join('')}</ul>
    <h3 class="preparo-titulo">O que foi feito</h3>`;
}

/** O andamento do "Fazer tudo" e, no fim, o resumo do que foi feito. */
function htmlFila(s) {
  const itens = s.fila.map((f) => `<li class="preparo-passo ${f.estado}" data-passo="${f.id}">
      <p class="preparo-nome">${f.estado === 'feito' ? icone('certo') : ''}${esc(f.nome)}</p>
      <p class="preparo-texto">${f.estado === 'espera' && s.aplicando ? 'Esperando.' : f.texto && f.estado === 'feito' ? esc(f.texto) : `${ANDAMENTO[f.estado]}${f.texto ? `: ${esc(f.texto)}` : ''}`}</p>
      ${f.avisos.map((a) => `<p class="aviso-corte">${esc(a)}</p>`).join('')}
      ${f.estado === 'falhou' && f.id !== 'placas' && !s.aplicando ? `<div class="preparo-botoes"><button type="button" class="botao" data-preparo-ajustar="${f.id}" title="Abrir a ferramenta deste passo">Ajustar</button></div>` : ''}
    </li>`).join('');
  return `
    <p class="dica" id="preparo-forma">${s.aplicando ? 'Fazendo os passos ligados. Cada um fica no histórico.' : s.cancelado ? 'Parei no meio, como você pediu.' : 'Confira as peças na placa. Se gostou, é só exportar o 3MF.'}</p>
    ${s.aplicando ? '' : htmlConferencia(s)}
    <ol class="preparo-lista" id="fila-preparo">${itens}</ol>
    ${s.aplicando ? '' : `<div class="pe-painel">
      ${s.fila.some((f) => f.estado === 'feito') ? '<button type="button" class="botao" data-preparo-desfazer title="Volta a peça ao que era antes">Desfazer tudo</button>' : '<button type="button" class="botao" data-preparo-abrir>Voltar à lista</button>'}
      <button type="button" class="botao discreto" data-preparo-sair>Fechar</button>
    </div>`}`;
}

/** @param {{ preparo: object (estado.preparo), grande: boolean }} s */
export function htmlPreparar({ preparo: s, grande = false }) {
  if (s.mudou) return `
    <p class="dica" id="preparo-mudou">A peça mudou desde a última procura.</p>
    <div class="pe-painel">
      <button type="button" class="botao principal" data-preparo-abrir>${icone('preparar')}Procurar de novo</button>
      <button type="button" class="botao discreto" data-preparo-sair>Fechar</button>
    </div>`;
  if (s.fila) return htmlFila(s);
  const f = s.forma, passos = passosDoPreparo(!!(f && f.emPecas)), quantos = passos.filter((p) => passoLigado(s, p.id)).length;
  return `
    <p class="dica" id="preparo-forma">${!f ? 'Olhando o modelo…' : f.emPecas ? `Boneco em <strong>${f.n} peças</strong>: elas ganham encaixe.` : 'Boneco <strong>inteiro</strong>: o app divide e põe os pinos.'} Nada muda na peça até você mandar.</p>
    ${grande ? '<p class="aviso-corte" id="preparo-grande">Modelo com mais de 1 milhão de triângulos: neste aparelho pode faltar memória. Use Consertar › Simplificar antes.</p>' : ''}
    <ol class="preparo-lista" id="lista-preparo">${passos.map((p) => htmlPasso(s, p)).join('')}</ol>
    <div class="pe-painel">
      ${s.completo ? `<button type="button" class="botao principal" data-preparo-fazer${quantos ? '' : ' disabled'}>${icone('preparar')}Fazer tudo (${conta(quantos)})</button>` : ''}
      <button type="button" class="botao discreto" data-preparo-sair>Fechar</button>
    </div>`;
}
