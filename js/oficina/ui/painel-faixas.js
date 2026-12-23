// Painel "Dividir por cor (faixas)" (bloco 2.8): as bordas retas entre cores da peça,
// cada uma com as duas cores, a altura e quanto ondula; "Endireitar a pintura" (2.8a) e
// "Fatiar nas faixas" (2.8b). Mora no lugar do painel do Corte, como o automático.

import { icone } from '../../base/ui/icones.js';
import { CONECTORES, NOMES_CONECTOR } from '../nucleo/receitas-divisao.js';
import { planoDaBorda, bordasDoFatiar, FATIA_MIN } from '../nucleo/faixas.js';
import { bordasMacicas, marcarMacicas, escolherCortes, faixasDosCortes, MACICA_MIN } from '../nucleo/macicas.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (x, casas = 1) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: casas });
const interruptor = (id, ligado, texto, titulo = '') => `<label class="interruptor"${titulo ? ` title="${esc(titulo)}"` : ''}><input type="checkbox" id="${id}"${ligado ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>${texto}</span></label>`;

/** Onde fica a borda, em palavras: "Z 21,1 mm" (no eixo) ou "inclinada". */
export function textoDaAltura(pl, deslocar = 0) {
  if (pl.eixo) return `${pl.eixo.toUpperCase()} ${fmt(pl.altura + deslocar)} mm`;
  return 'inclinada';
}

/** As bordas marcadas que viram corte no fatiar (sem as das listras estreitas). */
export function bordasParaCortar(f) {
  if (!f.analise) return [];
  const { cortar } = bordasDoFatiar(f.analise, { marcadas: f.marcadas, alinhar: f.alinhar, deslocar: f.deslocar });
  return f.analise.bordas.filter((b) => cortar.has(b.id));
}

/** O que as faixas maciças fariam com as bordas marcadas: { cortes, fora, faixas }. */
export function planoDasMacicas(f) {
  if (!f.analise || !f.analise.perfil) return { cortes: [], fora: [], faixas: [] };
  const { z0, z1 } = f.analise.perfil;
  const marcadas = f.macicas ? f.marcadas : marcarMacicas(f.analise, f.marcadas); // ao abrir, marca as que dão a volta
  const bordas = bordasMacicas(f.analise, { marcadas, deslocar: f.deslocar, seguir: !f.retas }).filter((b) => b.z > z0 + 0.05 && b.z < z1 - 0.05);
  const { cortes, fora } = escolherCortes(bordas);
  return { cortes, fora, faixas: faixasDosCortes(f.analise.perfil, cortes) };
}

const MOTIVO_FORA = {
  repetida: 'a mesma troca vista nas costas: segue a altura da frente',
  fina: `a menos de ${MACICA_MIN} mm de outra troca: fica de fora`,
  solta: 'não combina com as cores das outras trocas: fica de fora',
};

/** Prévia das faixas maciças: a peça em pé, cada faixa com a altura e a cor dela. */
function htmlMacicas(s, plano) {
  const retas = !!s.faixas.retas;
  const alto = plano.faixas.length ? plano.faixas[plano.faixas.length - 1].z1 - plano.faixas[0].z0 : 1;
  const linhas = [...plano.faixas].reverse().map((x) => `<li style="--cor:${esc(s.corDe(x.filamento))};--parte:${((x.z1 - x.z0) / alto).toFixed(3)}"><span class="macica-cor" aria-hidden="true"></span><span>${esc(s.nomeDe(x.filamento))} · ${fmt(x.z1 - x.z0)} mm</span></li>`).join('');
  return `
    <h4>Como fica (${plano.faixas.length} faixas, ${plano.cortes.length} troca${plano.cortes.length === 1 ? '' : 's'} de cor)</h4>
    <ol class="macicas" aria-label="Faixas, de cima para baixo">${linhas}</ol>
    <p class="dica">A peça continua inteira, sem cola. ${retas
    ? 'A troca de cor é um plano deitado, na altura da frente: cada camada tem uma cor só, mas a listra pode sair da marca em relevo.'
    : 'A troca de cor acompanha a marca da peça, na frente e nas costas, por dentro e por fora. Nas camadas em que a marca sobe ou desce, as duas cores aparecem.'} Escudo, gola e outros desenhos (e as listras em pé) continuam pintados por cima.</p>
    <div class="pe-painel">
    <button type="button" class="botao principal" data-faixas-macicas-fazer>${icone('camada')}Fazer as faixas maciças</button>
    <button type="button" class="botao discreto" data-faixas-macicas-voltar>Voltar</button>
    </div>`;
}

/**
 * @param {{ faixas, corDe: (n) => string, nomeDe: (n) => string, fatiar: boolean }} s
 */
export function htmlFaixas(s) {
  const f = s.faixas, an = f.analise;
  const marcadas = an.bordas.filter((b) => f.marcadas.has(b.id));
  const finas = s.fatiar ? bordasDoFatiar(an, { marcadas: f.marcadas, alinhar: f.alinhar, deslocar: f.deslocar }).finas : new Set();
  const macicas = planoDasMacicas(f);
  const vendo = !!f.macicas && macicas.cortes.length > 0;
  const fora = new Map(macicas.fora.map((x) => [x.id, x.motivo]));
  const itens = an.bordas.filter((b) => !vendo || b.deitada).map((b) => {
    const pl = planoDaBorda(b, f.alinhar);
    const dz = Number(f.deslocar[b.id]) || 0;
    const marcada = f.marcadas.has(b.id);
    const [c0, c1] = b.cores;
    const extra = [];
    if (vendo) { if (marcada && fora.has(b.id)) extra.push(MOTIVO_FORA[fora.get(b.id)]); }
    else if (pl.limite) extra.push('corta só no contorno da cor');
    if (vendo) { /* o corte das maciças atravessa a peça toda */ }
    else if (!pl.cortavel) extra.push('o plano passa por outro lugar sem mudar de cor: só dá para endireitar');
    else if (finas.has(b.id)) extra.push(`listra com menos de ${FATIA_MIN} mm: fica pintada, sem corte`);
    return `<div class="auto-item faixa-item${f.ver === b.id ? ' vendo' : ''}" data-faixa-item="${b.id}">
      <label class="faixa-marca"><input type="checkbox" data-faixa-marcar="${b.id}"${marcada ? ' checked' : ''} aria-label="Usar a borda ${b.id}">
        <span class="bolinha" style="background:${esc(s.corDe(c0))}" title="${esc(s.nomeDe(c0))}"></span><span aria-hidden="true">→</span><span class="bolinha" style="background:${esc(s.corDe(c1))}" title="${esc(s.nomeDe(c1))}"></span>
        <span class="auto-nome">${esc(vendo ? `Z ${fmt(b.deitada.z + dz)} mm` : textoDaAltura(pl, dz))}</span></label>
      <span class="faixa-mover" role="group" aria-label="Mover a borda ${b.id}">
        <button type="button" class="botao pequeno" data-faixa-mover="${b.id}" data-passo="-0.5" aria-label="Descer 0,5 mm" title="Descer 0,5 mm">−</button>
        <button type="button" class="botao pequeno" data-faixa-mover="${b.id}" data-passo="0.5" aria-label="Subir 0,5 mm" title="Subir 0,5 mm">＋</button>
      </span>
      <span class="auto-info">${fmt(b.comprimento, 0)} mm de borda · ondula ${fmt(pl.ondula)} mm${dz ? ` · movida ${dz > 0 ? '+' : ''}${fmt(dz)} mm` : ''}${extra.length ? ` · ${esc(extra.join(' · '))}` : ''}</span>
    </div>`;
  }).join('');
  if (vendo) {
    return `
    <p class="dica">Peça: <strong>${esc(an.nome)}</strong>. Prévia das faixas maciças: ${f.retas ? 'os planos' : 'as linhas'} na peça são as trocas de cor.</p>
    <label class="campo-linha"><span>Troca de cor</span><select id="faixas-retas" class="seletor-filamento"><option value=""${f.retas ? '' : ' selected'}>Seguir as marcas</option><option value="1"${f.retas ? ' selected' : ''}>Reta, deitada</option></select></label>
    <h4>Trocas de cor</h4>
    <div class="auto-lista">${itens}</div>
    ${htmlMacicas(s, macicas)}`;
  }
  const cortes = bordasParaCortar(f).length;
  const fatiar = s.fatiar ? `
    <h4>Fatiar nas faixas</h4>
    <p class="dica">Cada faixa vira uma peça da cor dela, com encaixe nas emendas, deitada na placa.</p>
    <label class="campo-linha"><span>Encaixe</span><select id="faixas-conector" class="seletor-filamento">${CONECTORES.map((v) => `<option value="${v}"${v === f.conector ? ' selected' : ''}>${esc(NOMES_CONECTOR[v])}</option>`).join('')}</select></label>
    ${interruptor('faixas-numeros', f.numeros, 'Gravar o número nas emendas')}` : '';
  return `
    <p class="dica">Peça: <strong>${esc(an.nome)}</strong>. Bordas de cor que seguem uma linha reta (listras).</p>
    ${interruptor('faixas-alinhar', f.alinhar, 'Reto no eixo (X, Y ou Z)', 'Borda quase reta no eixo fica exatamente reta: a troca de cor acontece numa altura só')}
    <h4>Bordas${an.bordas.length ? ` (${marcadas.length} de ${an.bordas.length})` : ''}</h4>
    ${an.bordas.length ? `<div class="auto-lista">${itens}</div>` : '<p class="dica">Nenhuma borda reta entre cores nessa peça.</p>'}
    ${(an.avisos || []).map((x) => `<p class="aviso-corte">${esc(x)}</p>`).join('')}
    <button type="button" class="botao${s.fatiar ? '' : ' principal'}" data-faixas-endireitar${marcadas.length ? '' : ' disabled'} title="Pinta cada cor até a linha reta: põe cor onde faltava e tira onde passava">Endireitar a pintura${marcadas.length ? ` (${marcadas.length} borda${marcadas.length === 1 ? '' : 's'})` : ''}</button>
    ${fatiar}
    <h4>Faixas maciças</h4>
    <p class="dica">Para roupa listrada: a peça continua inteira e cada faixa fica de uma cor só, por dentro e por fora. Troca de cor bem menos vezes.</p>
    <button type="button" class="botao" data-faixas-macicas${macicas.cortes.length ? '' : ' disabled'}>${icone('camada')}Faixas maciças${macicas.cortes.length ? ` (${macicas.faixas.length} faixas)` : ''}</button>
    <p class="dica">Endireitar muda só a pintura perto de cada borda; as outras cores (gola, escudo) ficam como estão. Fica no histórico (Ctrl+Z desfaz).</p>
    <div class="pe-painel">
    ${s.fatiar ? `<button type="button" class="botao principal botao-cortar" data-faixas-fatiar${cortes ? '' : ' disabled'}>${icone('tesoura')}Fatiar nas faixas${cortes ? ` (${cortes} corte${cortes === 1 ? '' : 's'}, ${cortes + 1} peças)` : ''}</button>` : ''}
    <button type="button" class="botao discreto" data-faixas-sair>Fechar</button>
    </div>`;
}
