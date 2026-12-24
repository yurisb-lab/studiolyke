// A frase curta sobre a peça: o que fazer agora com a ferramenta em uso (etapa 1.15b).
// O texto de cada ferramenta está em ferramentas.js; aqui, o que muda com o andamento.

import { SO_SELECAO, combinam } from '../ferramentas.js';

/**
 * @param s estado da Oficina  @param f a ferramenta mostrada  @param ligada id do que está ligado
 * @returns {string} '' = nada a dizer (sem peça aberta, por exemplo)
 */
export function fraseDeAgora(s, f, ligada) {
  if (!s.malha || !f) return '';
  if (s.conserto.previa) return 'Compare o antes e o depois. Aplique ou cancele';
  const marcada = !!(s.sel.resumo && s.sel.resumo.triangulos);
  // saiu do modo (Esc): as opções estão à vista, mas o toque na peça é o da seleção
  if (f.modo && !combinam(ligada, f.id)) return `Clique em ${f.nome} para usar na peça`;
  if (SO_SELECAO.has(f.id)) return marcada ? 'Marcado. Agora pinte, recorte ou separe' : f.agora;
  if (marcada && { isto: 1, recortar: 1, pintar: 1, incrustar: 1, salvas: 1 }[f.id]) {
    return { isto: 'Clique em Separar isto para achar o corte', recortar: 'Clique em Recortar seleção', pintar: 'Escolha o filamento e pinte', incrustar: 'Clique em Separar seleção', salvas: 'Dê um nome e salve' }[f.id];
  }
  if (f.modo === 'pecas' || f.modo === 'argolas') {
    const n = s.pecas.escolhidas.length;
    if (f.id === 'formas' && s.criar && s.criar.armada) return 'Toque na mesa, ou numa face, onde ela vai ficar';
    if (s.criar && s.criar.tocar === 'folha') return 'Toque na face plana onde quer desenhar';
    if (f.id === 'escrever' && s.criar && s.criar.armada) return 'Toque na mesa, ou numa face, onde o texto vai ficar';
    if (f.id === 'desenhar' && s.criar && s.criar.armada) return 'Toque na mesa, ou numa face, onde ela vai ficar';
    if (f.id === 'desenhar' && s.criar && s.criar.svg) return 'Escolha o tamanho e clique em Pôr na mesa';
    if (f.id === 'vazar') return s.criar && s.criar.vazar.face ? 'Confira os furos e clique em Fazer os furos' : f.agora;
    if (f.id === 'combinar') return n > 1 ? `${n} peças escolhidas. Confira quem é furo e junte` : n === 1 ? 'Segure Shift e clique nas outras peças' : f.agora;
    if (f.id === 'juntar') return n > 1 ? `${n} peças escolhidas. Junte num objeto só` : n === 1 ? 'Segure Shift e clique nas outras peças' : f.agora;
    if (n && f.id !== 'arrumar') return { mover: 'Arraste a peça ou digite a posição', girar: 'Puxe uma argola para girar', tamanho: 'Digite a medida que quer', espelhar: 'Escolha a direção do espelho', caber: 'Clique em Caber na mesa', separar: 'Clique em Separar', duplicar: 'Diga quantas cópias quer', formas: 'Mude as medidas no painel ou ponha outra forma', alinhar: 'Escolha o lado, ou digite a distância', repetir: 'Diga quantas cópias quer e a distância', metade: 'Escolha o lado da outra metade' }[f.id] || f.agora;
    return f.agora;
  }
  if (['plano', 'sugerir', 'comando', 'a1'].includes(f.id) && (s.corte.plano || s.corte.planos) && s.corte.ativo) return 'Confira o corte e clique em Cortar';
  return f.agora;
}
