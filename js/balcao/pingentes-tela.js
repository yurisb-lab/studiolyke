// Tela dos pingentes no Balcão (etapa 4.3b): enfeites soltos (as flores da foto, corações,
// estrelas…) para encher uma placa. A forma, o furo, o tamanho, a quantidade e as cores;
// a prévia usa a mesma vista 3D do chaveiro (o app mostra, esta tela só calcula).

import * as armazenamento from '../base/armazenamento.js';
import { gerarPingente, normalizarPingente, temMiolo, nomeDoEnfeite, ErroEnfeite } from './enfeites.js';
import { montarMesa } from '../base/lote.js';
import { PINGENTE_PADRAO } from './padroes.js';

const $ = (id) => document.getElementById(id);
const CHAVE_ULTIMO = 'balcao-pingentes'; // em 'preferencias': os últimos pingentes
const ESPERA_MS = 150;
const CAMPOS = ['tamanho', 'quantidade', 'espessura', 'diametroFuro'];

/**
 * mostrar(resultado): o app desenha na vista 3D. erro(texto): o app mostra o erro.
 * resultado = { malha, placas, grandes, unidade (um pingente), receita }
 */
export function criarTelaPingentes({ mostrar, erro }) {
  const estado = {
    receita: normalizarPingente(PINGENTE_PADRAO),
    resultado: null,
    pedido: 0,
    calculando: false,
    ativa: false,
  };
  window.__pingentes = estado; // para os testes no navegador
  const form = $('form-pingentes');

  const marcar = (nome, valor) => {
    const el = form.querySelector(`input[name="${nome}"][value="${valor}"]`);
    if (el) el.checked = true;
  };
  const marcado = (nome) => { const el = form.querySelector(`input[name="${nome}"]:checked`); return el ? el.value : null; };

  function preencher(r) {
    for (const k of CAMPOS) form.elements[k].value = String(r[k]);
    marcar('forma', r.forma);
    marcar('furo', r.furo);
    marcar('filCorpo', String(r.filCorpo));
    marcar('filMioloP', String(r.filMiolo));
    atualizar();
  }

  function lerCampos() {
    const r = { ...estado.receita };
    for (const k of CAMPOS) {
      const v = form.elements[k].value;
      if (v !== '' && Number.isFinite(Number(v))) r[k] = Number(v);
    }
    r.forma = marcado('forma') || r.forma;
    r.furo = marcado('furo') || r.furo;
    r.filCorpo = Number(marcado('filCorpo')) || r.filCorpo;
    r.filMiolo = Number(marcado('filMioloP')) || r.filMiolo;
    return normalizarPingente(r);
  }

  /** O miolo só aparece nas formas que têm (e diz o que acontece com a mesma cor). */
  function atualizar() {
    const forma = marcado('forma') || estado.receita.forma;
    const comMiolo = temMiolo(forma, true);
    $('cor-miolo-p').hidden = !comMiolo;
    $('cor-miolo-p').querySelector('span').textContent = forma === 'patinha' ? 'Desenho' : 'Miolo';
    const mesma = Number(marcado('filMioloP')) === Number(marcado('filCorpo'));
    $('dica-miolo-p').textContent = !comMiolo ? ''
      : forma === 'patinha' ? 'A patinha sai em relevo (0,6 mm) em cima de um fundo; com outra cor, ela aparece colorida.'
        : mesma ? 'Miolo na mesma cor: o pingente sai de uma cor só. Escolha outra cor para o miolo sair em relevo colorido.'
          : 'O miolo sai em relevo de 0,6 mm, na outra cor.';
  }

  let espera = 0;
  function pedirPrevia(imediato = false) {
    clearTimeout(espera);
    estado.calculando = true;
    if (imediato) return refazer();
    espera = setTimeout(refazer, ESPERA_MS);
    return null;
  }

  async function refazer() {
    const pedido = ++estado.pedido;
    try {
      await new Promise((ok) => setTimeout(ok, 0));
      if (pedido !== estado.pedido || !estado.ativa) return;
      const receita = lerCampos();
      estado.receita = receita;
      armazenamento.gravar('preferencias', CHAVE_ULTIMO, receita).catch(() => {});
      let unidade;
      try {
        unidade = gerarPingente(receita);
      } catch (e) {
        if (!(e instanceof ErroEnfeite)) console.error(e);
        estado.resultado = null;
        erro(`Não consegui montar o pingente: ${e.message}`);
        return;
      }
      const { malha, placas, grandes } = montarMesa(Array.from({ length: receita.quantidade }, (_, i) => ({
        malha: unidade.malha, nome: `Pingente ${nomeDoEnfeite(receita.forma).toLowerCase()} ${i + 1}`,
      })));
      estado.resultado = { malha, placas, grandes, unidade, receita };
      mostrar(estado.resultado);
    } finally {
      if (pedido === estado.pedido) estado.calculando = false;
    }
  }

  return {
    estado,
    async iniciar() {
      const guardada = await armazenamento.ler('preferencias', CHAVE_ULTIMO, null).catch(() => null);
      estado.receita = normalizarPingente(guardada || PINGENTE_PADRAO);
      preencher(estado.receita);
      form.addEventListener('input', () => { atualizar(); pedirPrevia(); });
      form.addEventListener('change', () => { atualizar(); pedirPrevia(); });
      form.addEventListener('submit', (e) => { e.preventDefault(); pedirPrevia(true); });
      form.addEventListener('click', (e) => {
        if (e.target.closest('[data-pingentes="padrao"]')) {
          estado.receita = normalizarPingente({ ...PINGENTE_PADRAO, forma: estado.receita.forma });
          preencher(estado.receita);
          pedirPrevia(true);
        }
      });
    },
    ativar() { estado.ativa = true; return pedirPrevia(true); },
    desativar() { estado.ativa = false; },
    abrir(receita) { estado.receita = normalizarPingente(receita); preencher(estado.receita); return pedirPrevia(true); },
    pedirPrevia,
    prontaParaExportar: () => !!estado.resultado,
  };
}
