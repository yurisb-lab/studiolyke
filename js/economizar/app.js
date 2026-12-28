// Economizar: abre o arquivo, faz as contas e mostra o que mudar para gastar menos, com o
// motivo e o que pode acontecer. Nada muda no arquivo aberto.

import { VERSAO_ECONOMIZAR } from '../config.js';
import { iniciarTema } from '../base/tema.js';
import { ligarAtualizacao } from '../base/ui/atualizar.js';
import { avisar } from '../base/ui/paineis.js';
import { USOS, sugerir, recomendadas, comEscolhas, dicas } from './sugestoes.js';
import { htmlResumo, htmlSugestoes, htmlDicas } from './tela.js';

const $ = (id) => document.getElementById(id);
const estado = { arquivo: null, analise: null, uso: 'normal', sugestoes: [], escolhidas: new Set(), ocupado: false, foto: null };

/** Uma tarefa = um worker, fechado no fim (devolve a memória). */
function executar(tipo, dados) {
  const w = new Worker(new URL('./trabalhador.js', import.meta.url), { type: 'module' });
  return new Promise((resolver, rejeitar) => {
    w.onmessage = ({ data: m }) => {
      if (m.tipo === 'progresso') { mostrarProgresso(m.fase, m.fracao); return; }
      if (m.tipo === 'pronto') resolver(m.resultado); else rejeitar(new Error(m.mensagem));
    };
    w.onerror = (e) => rejeitar(new Error(e.message || 'O processamento parou. Pode ter faltado memória.'));
    w.postMessage({ tipo, dados });
  }).finally(() => w.terminate());
}

function mostrarProgresso(fase, fracao = 0) {
  $('progresso').hidden = !fase;
  $('progresso-fase').textContent = fase || '';
  $('progresso-barra').value = Math.round(100 * fracao);
}

function ocupar(sim) {
  estado.ocupado = sim;
  document.body.classList.toggle('ocupado', sim);
  for (const b of document.querySelectorAll('[data-trava]')) b.disabled = sim;
  if (!sim) mostrarProgresso('');
}

async function abrir(arquivo) {
  if (!arquivo || estado.ocupado) return;
  ocupar(true);
  mostrarProgresso('Abrindo…');
  try {
    const analise = await executar('analisar', { arquivo });
    if (estado.foto) URL.revokeObjectURL(estado.foto);
    estado.foto = analise.foto ? URL.createObjectURL(new Blob([analise.foto], { type: 'image/png' })) : null;
    Object.assign(estado, { arquivo, analise });
    $('vazio').hidden = true;
    $('resultado').hidden = false;
    $('trocar-arquivo').hidden = false;
    trocarUso(estado.uso);
    scrollTo(0, 0);
  } catch (e) {
    avisar(`Não consegui abrir "${arquivo.name}": ${e.message}`, 'erro', 0);
  } finally {
    ocupar(false);
  }
}

function trocarUso(uso) {
  estado.uso = uso;
  const { estado: ajustes, medidas } = estado.analise;
  estado.sugestoes = sugerir(ajustes, medidas, uso);
  estado.escolhidas = recomendadas(estado.sugestoes);
  $('lista').innerHTML = htmlSugestoes(estado.sugestoes);
  $('dicas').innerHTML = htmlDicas(dicas(ajustes, medidas));
  $('dica-uso').textContent = USOS.find((u) => u.id === uso).dica;
  mostrarResumo();
}

function mostrarResumo() {
  const { estado: ajustes, medidas } = estado.analise;
  const r = comEscolhas(ajustes, medidas, estado.uso, estado.escolhidas);
  $('resumo').innerHTML = htmlResumo({ nome: estado.arquivo.name, foto: estado.foto, ...r });
}

function ligar() {
  $('usos').innerHTML = USOS.map((u) => `<label class="segmento"><input type="radio" name="uso" value="${u.id}"${u.id === estado.uso ? ' checked' : ''}><span>${u.nome}</span></label>`).join('');
  $('usos').addEventListener('change', (e) => trocarUso(e.target.value));
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-acao]');
    if (b && !b.disabled && b.dataset.acao === 'escolher') $('arquivo').click();
  });
  $('arquivo').addEventListener('change', (e) => { const [f] = e.target.files; e.target.value = ''; abrir(f); });
  // soltar o arquivo em qualquer lugar da página
  let dentro = 0;
  const marcar = (n) => { dentro = Math.max(0, n); document.body.classList.toggle('soltando', dentro > 0); };
  addEventListener('dragenter', (e) => { e.preventDefault(); marcar(dentro + 1); });
  addEventListener('dragleave', () => marcar(dentro - 1));
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', (e) => { e.preventDefault(); marcar(0); abrir(e.dataTransfer.files[0]); });
}

iniciarTema().catch((e) => console.warn('Tema:', e));
document.querySelectorAll('[data-versao]').forEach((el) => { el.textContent = VERSAO_ECONOMIZAR; });
ligar();
ligarAtualizacao().catch((e) => console.warn('Service worker não registrado:', e));
window.__economizar = { estado, abrir }; // para os testes
document.documentElement.dataset.pronto = 'sim';
