// A busca de ferramentas (Ctrl+K): acha pelo nome, pela descrição ou por outra palavra que
// a pessoa usaria ("buraco" acha Conferir). Só dados e contas; a janela é secoes/busca.js.

import { FERRAMENTAS, LADO } from '../ferramentas.js';

/** O que não é ferramenta da fita, mas também se procura. */
const OUTROS = [
  { acao: 'abrir', nome: 'Abrir modelo', icone: 'ajustes', tecla: 'Ctrl O', dica: 'STL, OBJ, 3MF, GLB, PLY ou projeto .lyke.', busca: 'arquivo carregar importar' },
  { acao: 'adicionar', nome: 'Adicionar outro modelo', icone: 'mais', tecla: '', dica: 'Põe outro modelo na mesa, sem fechar o que está aberto.', busca: 'arquivo juntar importar' },
  { acao: 'exportar', nome: 'Exportar 3MF', icone: 'folga', tecla: 'Ctrl E', dica: 'Grava o arquivo pronto para o Bambu Studio.', busca: 'salvar baixar imprimir bambu studio' },
  { acao: 'salvar-projeto', nome: 'Salvar projeto', icone: 'salvas', tecla: 'Ctrl S', dica: 'Guarda o projeto neste navegador.', busca: 'gravar guardar' },
  { acao: 'projetos', nome: 'Projetos salvos', icone: 'salvas', tecla: '', dica: 'A lista dos projetos guardados neste navegador.', busca: 'abrir continuar lista' },
  { acao: 'baixar-projeto', nome: 'Baixar projeto', icone: 'salvas', tecla: '', dica: 'O arquivo .lyke, para levar a outro aparelho.', busca: 'copia seguranca backup lyke celular' },
  { acao: 'desfazer', nome: 'Desfazer', icone: 'hist', tecla: 'Ctrl Z', dica: 'Volta um passo.', busca: 'voltar' },
  { acao: 'refazer', nome: 'Refazer', icone: 'hist', tecla: 'Ctrl Y', dica: 'Avança o passo que você desfez.', busca: 'avancar' },
  { acao: 'enquadrar', nome: 'Enquadrar', icone: 'tudo', tecla: 'Z', dica: 'Centraliza a parte marcada ou a peça na tela.', busca: 'vista zoom centralizar achar sumiu' },
  { acao: 'vista-iso', nome: 'Vista 3D', icone: 'pecas', tecla: '0', dica: 'A vista inclinada, a padrão.', busca: 'camera perspectiva' },
  { acao: 'vista-cima', nome: 'Vista de cima', icone: 'pecas', tecla: '7', dica: 'Olha a mesa de cima.', busca: 'camera topo' },
  { acao: 'vista-frente', nome: 'Vista de frente', icone: 'pecas', tecla: '1', dica: 'Olha a peça de frente.', busca: 'camera' },
  { acao: 'vista-lado', nome: 'Vista de lado', icone: 'pecas', tecla: '3', dica: 'Olha a peça de lado.', busca: 'camera' },
  { acao: 'tema', nome: 'Tema claro ou escuro', icone: 'info', tecla: '', dica: 'Troca as cores da tela.', busca: 'noite preto branco' },
];

const limpar = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const ITENS = [
  ...FERRAMENTAS.map((x) => ({ tipo: 'ferramenta', id: x.id, nome: x.nome, icone: x.icone, tecla: x.tecla, dica: x.dica, onde: x.nomeAba, busca: x.busca })),
  ...LADO.filter((l) => l.id !== 'ajustes').map((l) => ({ tipo: 'lado', id: l.id, nome: l.nome, icone: l.icone, tecla: '', dica: l.dica, onde: 'Painel', busca: l.id === 'modelo' ? 'memoria modo leve triangulos medidas' : l.id === 'ajuda' ? 'atalhos teclado gestos' : '' })),
  ...OUTROS.map((o) => ({ tipo: 'acao', id: o.acao, nome: o.nome, icone: o.icone, tecla: o.tecla, dica: o.dica, onde: /^(vista|enquadrar)/.test(o.acao) ? 'Vista' : 'Arquivo', busca: o.busca })),
].map((x) => ({ ...x, _nome: ` ${limpar(x.nome)}`, _busca: ` ${limpar(x.busca)}`, _resto: ` ${limpar(`${x.dica} ${x.onde}`)}` }));

/**
 * Procura por todas as palavras digitadas (o começo da palavra basta, sem ligar para acento).
 * Primeiro quem tem no nome, depois nas outras palavras, depois na descrição.
 */
export function procurar(texto) {
  const palavras = limpar(texto).split(' ').filter(Boolean);
  if (!palavras.length) return ITENS;
  const achados = [];
  ITENS.forEach((x, ordem) => {
    let pontos = 0;
    for (const p of palavras) {
      if (x._nome.startsWith(` ${p}`)) pontos += 8;
      else if (x._nome.includes(` ${p}`)) pontos += 6;
      else if (x._busca.includes(` ${p}`)) pontos += 3;
      else if (x._resto.includes(` ${p}`)) pontos += 1;
      else return;
    }
    if (x._nome === ` ${palavras.join(' ')}`) pontos += 10;
    achados.push({ x, pontos, ordem });
  });
  return achados.sort((a, b) => b.pontos - a.pontos || a.ordem - b.ordem).map((a) => a.x);
}
