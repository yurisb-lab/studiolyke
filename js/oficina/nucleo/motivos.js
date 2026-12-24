// Por que um botão está apagado (etapa 1.15b): a frase que aparece na dica dele.
// Cada linha: [seletor do botão, (estado) => motivo]. '' = passa para a próxima linha que servir.

const nadaMarcado = () => 'Marque uma parte da peça primeiro (varinha, laço ou pincel).';
const semPeca = (s) => (s.pecas.escolhidas.length ? '' : 'Escolha uma peça primeiro: toque nela com Mover ligado.');

const MOTIVOS = [
  ['[data-acao="desfazer"]', (s) => (s.malha ? 'Não há passo para desfazer.' : 'Nada foi feito ainda.')],
  ['[data-acao="refazer"]', () => 'Só acende depois que você desfaz um passo.'],
  ['button, input, select', (s) => (s.malha ? '' : 'Abra uma peça primeiro.')],
  ['button, input, select', (s) => (s.ocupado ? 'Espere o app terminar.' : '')],
  ['[data-incrustar-todas]', () => 'A peça não tem pintura. Pinte na aba Cor primeiro.'],
  ['[data-sel-ajuste], [data-pintar], [data-separar-isto], [data-recortar], [data-ver-linha], [data-incrustar], #sel-nome, #conteudo-selecao [type="submit"]', nadaMarcado],
  ['#alisar-selecao, [data-tinta-onde]', nadaMarcado],
  ['[data-pecas-juntar]', () => 'Escolha duas ou mais peças primeiro.'],
  ['[data-pecas-colar]', () => 'Copie uma peça primeiro.'],
  ['[data-pecas-mostrar]', () => 'Não há peça escondida.'],
  ['[data-pecas-esconder]', (s) => semPeca(s) || 'Pelo menos uma peça precisa ficar à mostra.'],
  ['[data-criar-juntar], [data-criar-ver]', (s) => (s.pecas.escolhidas.length < 2 ? 'Escolha duas ou mais peças primeiro (Shift e clique).' : 'São todas furos: escolha também a peça que vai ser furada.')],
  ['[data-criar-separar]', (s) => semPeca(s) || 'Só separa peça que foi feita juntando formas.'],
  ['[data-criar-igual]', () => 'Primeiro mova, gire ou duplique a peça uma vez.'],
  ['[data-vazar-fazer]', (s) => (s.criar.vazar.face ? 'Não cabe nenhum furo inteiro. Diminua o furo ou a margem.' : 'Toque primeiro na face plana que vai ser vazada.')],
  ['#conteudo-criar button, #conteudo-criar input, #conteudo-criar select', semPeca],
  ['#simplificar-so', (s) => semPeca(s) || 'Todas as peças já estão escolhidas.'],
  ['#conteudo-pecas button, #conteudo-pecas input, #conteudo-pecas select, #barra-pecas button', semPeca],
  ['[data-conserto="previa"]', () => 'Não há defeito marcado para consertar.'],
  ['[data-corte-aplicar], [data-corte-mover]', () => 'Falta o plano: toque na peça onde quer cortar.'],
  ['[data-fatia-tamanho]', () => 'Esta emenda não tem conector, só cola.'],
  ['[data-pe-aplicar]', (s) => (s.corte.apoio ? 'A peça já está firme assim.' : 'Toque na peça que vai ficar de pé.')],
  ['[data-boneco-usar]', () => 'Pinte a parte com o pincel primeiro.'],
  ['[data-boneco-dividir]', () => 'Marque pelo menos um corte.'],
  ['[data-faixas-endireitar], [data-faixas-fatiar]', () => 'Marque pelo menos uma faixa.'],
  ['[data-faixas-macicas]', () => 'Só para listras deitadas: marque uma borda que dê a volta na peça.'],
  ['[data-detalhes-destacar]', () => 'Marque pelo menos um detalhe.'],
  ['[data-encontros-encaixar]', () => 'Marque pelo menos um encontro.'],
  ['[data-auto-aplicar]', () => 'Com esta receita não há nada a fazer nesta peça.'],
  ['[data-encaixe-auto]', () => 'Já está no automático.'],
  ['[data-tinta-meio]', () => 'O espelho já está no meio da peça.'],
  ['[data-perfil-apagar]', () => 'Precisa sobrar pelo menos um perfil.'],
  ['[data-placa-subir]', () => 'Esta já é a primeira placa.'],
  ['[data-placa-descer]', () => 'Esta já é a última placa.'],
  ['[data-placa-arrumar]', () => 'Esta placa está vazia.'],
];

/** @param {Element} el botão ou campo apagado  @param s estado da Oficina */
export function motivoDeApagado(el, s) {
  for (const [seletor, dizer] of MOTIVOS) {
    if (!el.matches(seletor)) continue;
    const texto = dizer(s);
    if (texto) return texto;
  }
  return '';
}
