// Painel da aba Criar: as formas e as medidas, somar e furar, alinhar, repetir e a outra metade.
// Desenhar, escrever, vazados e acabamento são de painel-criar-feitas.js.
// Só desenha; quem faz é js/oficina/secoes/criar.js. data-f diz em qual ferramenta cada bloco
// aparece.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { icone } from '../../base/ui/icones.js';
import { FORMAS_PRONTAS, formaDe, formasDoGrupo, JEITOS_DO_CANTO, ONDE_O_CANTO } from '../../base/formas3d/tabela.js';
import { JEITOS_DE_ALINHAR, LADOS } from '../nucleo/arranjo.js';
import { htmlAcabamento, htmlDaFeita, htmlDesenhar, htmlEscrever, htmlSvg, htmlVazar } from './painel-criar-feitas.js';
import { htmlDeformar, htmlTrelica } from './painel-criar-deformar.js';
import { htmlGuardadas, htmlNomes } from './painel-criar-nomes.js';
import { htmlDasEscolhas, htmlDoEncaixe, htmlTampa, RISCOS_DOS_ENCAIXES } from './painel-criar-encaixes.js';
import { avisos, campo, esc, lista, mm, segmentos } from './pecas-do-painel.js';


// O risco de cada forma no botão, no mesmo traço dos ícones.
const RISCOS = {
  caixa: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
  cilindro: 'M5 7c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3zM5 7v10c0 1.7 3.1 3 7 3s7-1.3 7-3V7',
  esfera: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  'meia-esfera': 'M4 16a8 8 0 0 1 16 0c0 1.7-3.6 3-8 3s-8-1.3-8-3zM4 16c0-1.7 3.6-3 8-3s8 1.3 8 3',
  cone: 'M12 3L5 17c0 1.7 3.1 3 7 3s7-1.3 7-3z',
  tubo: 'M5 7c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3zM5 7v10c0 1.7 3.1 3 7 3s7-1.3 7-3V7M9 7c0-.6 1.3-1 3-1s3 .4 3 1-1.3 1-3 1-3-.4-3-1z',
  rosquinha: 'M12 6c5 0 9 2.7 9 6s-4 6-9 6-9-2.7-9-6 4-6 9-6zM8.5 12c.8 1 2 1.5 3.5 1.5s2.7-.5 3.5-1.5',
  cunha: 'M3 18h14l4-4V6zM17 18V9M3 18L21 6',
  piramide: 'M12 4L4 17l8 3 8-3zM12 4v16',
  prisma: 'M8 4h8l4 3-4 3H8L4 7zM4 7v10l4 3h8l4-3V7M8 10v10M16 10v10',
  capsula: 'M12 3a5 5 0 0 1 5 5v8a5 5 0 0 1-10 0V8a5 5 0 0 1 5-5zM7 9c0 1.1 2.2 2 5 2s5-.9 5-2',
  placa: 'M3 12l7-5h11l-7 5zM3 12v3h11l7-5V7M14 12v3',
  estrela: 'M12 3.8l2.5 5.2 5.7.7-4.2 3.9 1.1 5.6-5.1-2.8-5.1 2.8 1.1-5.6-4.2-3.9 5.7-.7z',
  coracao: 'M12 20C6 15.5 3.5 12.5 3.5 9a4.2 4.2 0 0 1 8.5-1.5A4.2 4.2 0 0 1 20.5 9c0 3.5-2.5 6.5-8.5 11z',
  flor: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M9.5 9.5a3.2 3.2 0 1 1 5 0 3.2 3.2 0 1 1 1 4.8 3.2 3.2 0 1 1-7 0 3.2 3.2 0 1 1 1-4.8',
  lua: 'M19.5 14.6A7.6 7.6 0 0 1 9.4 4.5a7.6 7.6 0 1 0 10.1 10.1z',
  nuvem: 'M7 18a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 10.5-1 4.5 4.5 0 0 1 0 9z',
  cruz: 'M9 4h6v5h5v6h-5v5H9v-5H4V9h5z',
  borboleta: 'M12 7v11M12 11C10 5 4 4 4 8s3 5 8 4c5 1 8 0 8-4s-6-3-8 3M12 13c-4 0-6 2-5 4s4 1 5-2c1 3 4 4 5 2s-1-4-5-4M12 7l-2-3M12 7l2-3',
  coroa: 'M4 18V8l4 4 4-6 4 6 4-4v10z',
  laco: 'M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4M10 11L4 7v9l6-3M14 11l6-4v9l-6-3M11 14l-3 6M13 14l3 6',
  seta: 'M4 9.5h9V5l7 7-7 7v-4.5H4z',
  engrenagem: 'M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M10.5 3h3v2.5l2 .8 1.8-1.8 2.2 2.2-1.8 1.8.8 2H21v3h-2.5l-.8 2 1.8 1.8-2.2 2.2-1.8-1.8-2 .8V21h-3v-2.5l-2-.8-1.8 1.8-2.2-2.2 1.8-1.8-.8-2H3v-3h2.5l.8-2-1.8-1.8 2.2-2.2 1.8 1.8 2-.8z',
  reforco: 'M4 4v16h16C11 20 4 13 4 4z',
  ...RISCOS_DOS_ENCAIXES,
  saia: 'M9 4v5c0 5-2 9-6 10h18c-4-1-6-5-6-10V4zM9 4c0 1 6 1 6 0s-6-1-6 0',
};
const risco = (id) => `<svg class="icone" viewBox="0 0 24 24" aria-hidden="true"><path d="${RISCOS[id]}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
export const FORMAS_COM_RISCO = Object.keys(RISCOS);


/** Os campos das medidas de uma forma. */
function camposDaForma(forma, medidas, d = {}) {
  const f = formaDe(forma), contas = d.contas || {};
  const campos = f.medidas.map((x) => campo(`data-criar-medida="${x.id}"`, x.nome, medidas[x.id], x.mm ? 'mm' : x.id === 'volta' ? 'graus' : '', contas[x.id])).join('');
  const canto = f.cantos && medidas.canto > 0
    ? segmentos('jeito', JEITOS_DO_CANTO.map((j) => [j.id, j.nome]), medidas.jeito, 'Jeito do canto') + (f.cantos === true ? segmentos('onde', ONDE_O_CANTO.map((j) => [j.id, j.nome]), medidas.onde, 'Quais cantos') : '')
    : '';
  const feita = htmlDaFeita(forma, medidas, d), escolhas = htmlDasEscolhas(forma, medidas);
  return `${feita.antes}${escolhas.antes}<div class="criar-medidas">${campos}</div>${canto}${feita.depois}${escolhas.depois}${htmlAcabamento(forma, medidas, d.abertos || new Set(), contas)}${htmlDoEncaixe(forma, d)}`;
}

const papelEFilamento = (d) => `${segmentos('papel', [['solido', 'Sólido', 'Vira peça (S)'], ['furo', 'Furo', 'Tira material das outras quando juntar (H)']], d.papel, 'Sólido ou furo')}
    ${d.papel === 'furo' || !d.filamento ? '' : lista('data-criar-filamento', 'Filamento', d.filamentos.map((n) => [n, `Filamento ${n}`]), d.filamento)}`;

/** A forma na mão, a do lápis ou a peça escolhida. */
function htmlDaVez(d) {
  if (d.editando) {
    return `<h3>${esc(formaDe(d.forma).nome)}</h3><p class="dica">Mude as medidas e guarde. O app refaz os passos seguintes.</p>${camposDaForma(d.forma, d.medidas, d)}${d.editando === 'por' ? papelEFilamento(d) : ''}
    <div class="pe-painel"><button type="button" class="botao principal" data-criar-guardar>Guardar as mudanças</button><button type="button" class="botao discreto" data-criar-soltar>Cancelar</button></div>`;
  }
  let cima = '';
  if (d.armada) {
    cima = `<section class="criar-nova"><h3>${esc(formaDe(d.forma).nome)}</h3>${camposDaForma(d.forma, d.medidas, d)}${papelEFilamento(d)}
      <p class="dica">${d.naFace ? 'Vai para o lugar em que foi desenhada, na face da peça.' : 'Toque na mesa, ou numa face da peça, onde ela vai ficar.'}</p>
      <div class="ajustes-selecao"><button type="button" class="botao principal" data-criar-por>${icone('mais')}${d.naFace ? 'Pôr na peça' : 'Pôr na mesa'}</button><button type="button" class="botao" data-criar-soltar>Cancelar</button></div></section>`;
  } else if (d.escolhida) {
    const e = d.escolhida;
    cima = `<section class="criar-nova"><h3>${esc(e.nome)}</h3>${e.forma ? camposDaForma(e.forma, e.medidas, { ...d, contas: e.contas, aviso: e.aviso, avisoDaFolga: e.avisoDaFolga }) : ''}${papelEFilamento(e)}
      ${e.esticada ? '<p class="dica">Esta forma foi esticada só para um lado. As medidas são as de antes de esticar.</p>' : ''}
      ${e.forma ? '' : `<p class="dica">${e.grupo ? 'Para mudar as medidas, separe as formas, mude e junte de novo.' : 'Para mudar o tamanho desta peça, use Mesa › Tamanho.'}</p>`}
      ${e.grupo ? '<button type="button" class="botao" data-criar-separar>Separar formas</button>' : ''}
      <div class="criar-rapidos" role="group" aria-label="Mexer na peça">
        <button type="button" class="botao" data-criar-girar title="Girar 90° na mesa">Girar 90°</button>
        <button type="button" class="botao" data-criar-subir="1" title="Subir (Ctrl+↑)">Subir</button>
        <button type="button" class="botao" data-criar-subir="-1" title="Descer (Ctrl+↓)">Descer</button></div></section>`;
  }
  return cima;
}

const botaoDaForma = (d) => (f) => `<button type="button" class="criar-forma${d.armada && d.forma === f.id ? ' ativo' : ''}" data-criar-forma="${f.id}" aria-pressed="${d.armada && d.forma === f.id}">${risco(f.id)}<span>${f.nome}</span></button>`;
const grade = (d, formas) => `<div class="criar-formas" role="group">${formas.map(botaoDaForma(d)).join('')}</div>`;

function htmlFormas(d) {
  if (d.editando) return '';
  const doGrupo = (grupo) => grade(d, FORMAS_PRONTAS.filter((f) => f.grupo === grupo));
  return `<h3>${d.armada || d.escolhida ? 'Outra forma' : 'Sólidos'}</h3>${doGrupo('volume')}<h3>Contornos</h3>${doGrupo('contorno')}`;
}

/** As grades das peças que encaixam, da ferragem e das formas livres (C7 e C9). */
const htmlGrupo = (d, grupo, titulo) => (d.editando ? '' : `<h3>${titulo}</h3>${grade(d, formasDoGrupo(grupo))}`);

function htmlJuntar(d) {
  const n = d.pecas.length, tem = d.pecas.some((p) => p.papel === 'solido');
  const ok = n > 1 && (tem || d.modo === 'tirar');
  return `
    <p class="dica">Escolha as peças. Quem é <strong>furo</strong> tira material das outras.</p>
    ${n ? `<ul class="criar-lista">${d.pecas.map((p) => `<li><span>${esc(p.nome)}</span>${segmentos(`papel-de="${p.io}" data-criar-qual`, [['solido', 'Sólido'], ['furo', 'Furo']], p.papel, `Papel de ${esc(p.nome)}`)}</li>`).join('')}</ul>` : '<p class="vazio-texto">Nenhuma peça escolhida.</p>'}
    ${segmentos('modo', [['somar', 'Juntar', 'Os sólidos viram um só e os furos saem dele'], ['tirar', 'Tirar', 'Uma peça fica, sem o pedaço das outras'], ['cruzar', 'Cruzar', 'Fica só onde os sólidos se encontram']], d.modo, 'O que fazer')}
    ${d.modo === 'tirar' && n ? lista('data-criar-alvo', 'Quem fica', d.pecas.map((p) => [p.io, p.nome]), d.alvo) : ''}
    ${avisos(d.avisos)}
    <div class="pe-painel">
      <button type="button" class="botao" data-criar-ver${ok ? '' : ' disabled'}>${d.previa ? 'Voltar às peças' : 'Ver antes'}</button>
      <button type="button" class="botao principal" data-criar-juntar${ok ? '' : ' disabled'}>${icone('combinar')}${{ somar: 'Juntar formas', tirar: 'Tirar', cruzar: 'Cruzar' }[d.modo]}</button>
      <button type="button" class="botao discreto" data-criar-separar${d.podeSeparar ? '' : ' disabled'}>Separar formas</button>
    </div>`;
}

const NA_TELA = ['inicio', 'meio', 'fim', 'antes', 'depois']; // por dentro numa linha, encostada por fora na outra

function htmlAlinhar(d) {
  const linha = (eixo, nome) => {
    const so = eixo === 2 && d.parada === 'mesa' ? ['inicio'] : d.parada === 'mesa' ? ['inicio', 'meio', 'fim'] : null;
    return `<h3>${nome}</h3><div class="criar-alinhar" role="group" aria-label="${nome}">${NA_TELA.map((id) => JEITOS_DE_ALINHAR.find((j) => j[0] === id)).filter(([id]) => !so || so.includes(id)).map((j) => `<button type="button" class="botao${j[0] === 'antes' || j[0] === 'depois' ? ' largo' : ''}" data-criar-alinhar="${eixo},${j[0]}"${d.tem ? '' : ' disabled'}>${eixo === 2 && d.parada === 'mesa' ? 'Na mesa' : j[eixo + 1]}</button>`).join('')}</div>`;
  };
  const dist = d.dist ? `<h3>Distância até a borda</h3><p class="dica">De cada lado da peça até o mesmo lado da ${d.parada === 'mesa' ? 'mesa' : 'outra'}. Aceita conta, como 80/3.</p>
    <div class="criar-medidas criar-pares">${LADOS.filter((l) => d.parada !== 'mesa' || l.id !== 'emcima').map((l) => campo(`data-criar-dist="${l.id}"`, l.nome, d.dist[l.id])).join('')}</div>` : '';
  return `
    ${lista('data-criar-parada', 'Fica parada', d.paradas, d.parada)}
    <p class="dica">${d.tem ? `Anda: ${esc(d.quemAnda)}.` : 'Escolha a peça que vai andar.'}</p>
    ${linha(0, 'Para os lados')}${linha(1, 'Frente e trás')}${linha(2, 'Altura')}
    ${dist}
    <h3>Ao arrastar, andar de</h3>
    ${segmentos('grade', [0.1, 0.5, 1, 5].map((v) => [v, `${mm(v)} mm`]), d.grade, 'Passo do arrasto')}`;
}

function htmlRepetir(d) {
  const r = d.repetir, desl = d.tem ? '' : ' disabled';
  const campos = r.jeito === 'linha'
    ? `${segmentos('eixo', [['x', 'Para o lado'], ['y', 'Para trás'], ['z', 'Para cima']], r.eixo, 'Direção')}${campo('data-criar-rep="copias"', 'Cópias a mais', r.copias, '')}${campo('data-criar-rep="passo"', 'Distância', r.passo)}`
    : r.jeito === 'grade'
      ? `<div class="criar-medidas">${campo('data-criar-rep="colunas"', 'Colunas', r.colunas, '')}${campo('data-criar-rep="linhas"', 'Linhas', r.linhas, '')}${campo('data-criar-rep="passoX"', 'Entre colunas', r.passoX)}${campo('data-criar-rep="passoY"', 'Entre linhas', r.passoY)}</div>`
      : `${campo('data-criar-rep="voltas"', 'Quantas no total', r.voltas, '')}${lista('data-criar-centro', 'Em volta de', d.centros, r.centro)}${r.centro === 'raio' ? campo('data-criar-rep="raio"', 'Raio', r.raio) : ''}`;
  return `
    ${segmentos('repetir-jeito', [['linha', 'Linha'], ['grade', 'Grade'], ['circulo', 'Círculo']], r.jeito, 'Como repetir')}
    ${campos}
    <p class="dica">${r.jeito === 'circulo' ? 'Cada cópia gira junto com a volta.' : 'A distância é de centro a centro.'}</p>
    <div class="pe-painel">
      <button type="button" class="botao principal" data-criar-repetir${desl}>${icone('repetir')}Repetir</button>
      <button type="button" class="botao" data-criar-igual${d.podeIgual ? '' : ' disabled'} title="Duplique a peça, ponha a cópia no lugar e use este botão: a próxima sai com a mesma distância e o mesmo giro">Repetir igual à última</button>
    </div>`;
}

function htmlMetade(d) {
  const desl = d.tem ? '' : ' disabled', m = d.metade;
  return `
    <h3>Virar a peça</h3>
    <div class="criar-alinhar"><button type="button" class="botao" data-criar-virar="x"${desl}>Esquerda e direita</button><button type="button" class="botao" data-criar-virar="y"${desl}>Frente e trás</button><button type="button" class="botao" data-criar-virar="z"${desl}>Em cima e embaixo</button></div>
    <h3>Criar a outra metade</h3>
    <p class="dica">A peça que está na mesa continua, e a cópia espelhada nasce encostada nela.</p>
    ${lista('data-criar-lado', 'De que lado', LADOS.map((l) => [l.id, l.nome]), m.lado)}
    ${campo('data-criar-vao', 'Espaço no meio', m.vao)}
    <label class="interruptor"><input type="checkbox" data-criar-metade-juntar${m.juntar ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Juntar as duas numa peça só</span></label>
    <div class="pe-painel"><button type="button" class="botao principal" data-criar-metade${desl}>${icone('metade')}Criar a outra metade</button></div>`;
}

/** O painel inteiro (cada ferramenta mostra o bloco dela). */
export function htmlCriar(d) {
  const varias = '<label class="interruptor so-toque" title="Cada toque soma (ou tira) uma peça da escolha"><input type="checkbox" data-criar-varias' + (d.somar ? ' checked' : '') + '><span class="chave" aria-hidden="true"></span><span>Escolher várias tocando</span></label>';
  return `
    <div class="grupo-f" data-f="combinar repetir metade alinhar">${varias}</div>
    <div class="grupo-f" data-f="desenhar">${htmlSvg(d)}</div>
    <div class="grupo-f" data-f="formas desenhar escrever ferragem livres${d.tampa.caixa && !d.formas.armada && !d.formas.editando ? '' : ' tampas'}">${d.svg ? '' : htmlDaVez(d.formas)}</div>
    <div class="grupo-f" data-f="formas">${htmlFormas(d.formas)}</div>
    <div class="grupo-f" data-f="tampas">${d.formas.armada || d.formas.editando ? '' : htmlTampa(d)}${htmlGrupo(d.formas, 'encaixe', 'Roscas e dobradiça')}</div>
    <div class="grupo-f" data-f="ferragem">${htmlGrupo(d.formas, 'ferragem', 'Furos e pinos')}</div>
    <div class="grupo-f" data-f="livres">${htmlGrupo(d.formas, 'livre', 'Formas livres')}${d.formas.armada || d.formas.editando ? '' : htmlTrelica(d.trelica)}</div>
    <div class="grupo-f" data-f="deformar">${htmlDeformar(d.deformar)}</div>
    <div class="grupo-f" data-f="nomes">${htmlNomes(d.nomes)}</div>
    <div class="grupo-f" data-f="minhas">${htmlGuardadas(d.guardadas)}</div>
    <div class="grupo-f" data-f="desenhar">${htmlDesenhar(d)}</div>
    <div class="grupo-f" data-f="escrever">${htmlEscrever(d)}</div>
    <div class="grupo-f" data-f="vazar">${htmlVazar(d)}</div>
    <div class="grupo-f" data-f="combinar">${htmlJuntar(d.juntar)}</div>
    <div class="grupo-f" data-f="alinhar">${htmlAlinhar(d.alinhar)}</div>
    <div class="grupo-f" data-f="repetir">${htmlRepetir(d.repetir)}</div>
    <div class="grupo-f" data-f="metade">${htmlMetade(d.metade)}</div>`;
}
