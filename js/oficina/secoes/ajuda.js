// Seção: a aba Ajuda da direita — os atalhos do teclado, por assunto (os mesmos de
// js/base/ui/atalhos.js). No tablet e no celular a lista não aparece (não há teclado).

import { $ } from '../estado.js';

const ATALHOS = [
  ['Arquivo e passos', [
    ['Ctrl O', 'Abrir um modelo ou projeto'], ['Ctrl S', 'Salvar o projeto'], ['Ctrl E', 'Exportar 3MF'],
    ['Ctrl Z', 'Desfazer'], ['Ctrl Y', 'Refazer'], ['Ctrl K', 'Procurar uma ferramenta'],
  ]],
  ['Vista', [
    ['Z', 'Enquadrar a parte marcada (ou a peça)'], ['0', 'Em perspectiva'], ['1', 'De frente'], ['3', 'De lado'], ['7', 'De cima'],
    ['P', 'Mostrar ou esconder a pintura'],
  ]],
  ['Mesa', [
    ['M', 'Mover (de novo: sai)'], ['R', 'Girar pelas argolas'], ['F', 'Deitar pela face'], ['Shift + clique', 'Escolher mais de uma peça'],
    ['Setas', 'Mover a peça (com Shift, 0,1 mm)'], ['Ctrl A', 'Escolher todas'], ['Ctrl C, Ctrl V', 'Copiar e colar'],
    ['Delete', 'Excluir'], ['Esc', 'Soltar a escolha'],
  ]],
  ['Criar (e Mesa)', [
    ['Ctrl D', 'Duplicar (de novo, depois de mover: repete igual)'], ['Alt + arrastar', 'Levar uma cópia'], ['H', 'Virar furo'], ['S', 'Virar sólido'],
    ['Ctrl G', 'Juntar formas'], ['Ctrl Shift G', 'Separar formas'], ['L', 'Alinhar'], ['D', 'Baixar até a mesa'], ['Ctrl ↑, Ctrl ↓', 'Subir e descer'],
    ['Ctrl L', 'Travar ou destravar'], ['Ctrl H', 'Esconder'], ['Ctrl Shift H', 'Mostrar todas'],
  ]],
  ['Folha de desenho', [
    ['Ctrl Z, Ctrl Y', 'Desfazer e refazer'], ['Ctrl D', 'Duplicar o contorno'], ['Setas', 'Andar um passo da grade'], ['Delete', 'Apagar o ponto ou o contorno'],
    ['Enter', 'Fechar a linha; de novo, terminar'], ['Esc', 'Soltar; de novo, cancelar'], ['Rodinha', 'Zoom'],
  ]],
  ['Selecionar', [
    ['W', 'Varinha'], ['L', 'Laço'], ['B', 'Pincel de marcar'], ['Shift', 'Somar ao que já está marcado'], ['Alt', 'Tirar do que está marcado'],
    ['Ctrl A', 'Marcar tudo'], ['Ctrl I', 'Inverter'], ['Ctrl D', 'Limpar'], ['Ctrl X', 'Recortar'],
  ]],
  ['Cor', [
    ['T', 'Pintar (de novo: sai)'], ['B', 'Pincel'], ['K', 'Balde'], ['E', 'Borracha'], ['I', 'Conta-gotas'], ['R', 'Trocar cor'],
    ['X', 'Espelho'], ['[ e ]', 'Tamanho do pincel'], ['G', 'Pintar a parte marcada'], ['Ctrl Shift X', 'Separar por cor'],
  ]],
  ['Cortar', [
    ['C', 'Pôr o plano (de novo: sai)'], ['X, Y, Z', 'Direção do plano'], ['R', 'Girar o plano 90°'],
    ['Setas ou rodinha', 'Mover o plano (com Shift, 0,1 mm)'], ['Ctrl + rodinha', 'Zoom, com o plano na peça'], ['Enter', 'Cortar'], ['Esc', 'Sair do corte'],
  ]],
];

export function renderizarAjuda() {
  $('conteudo-ajuda').innerHTML = `<div class="so-computador">${ATALHOS.map(([titulo, lista]) => `
    <h3>${titulo}</h3>
    <dl class="atalhos">${lista.map(([tecla, texto]) => `<dt><kbd>${tecla}</kbd></dt><dd>${texto}</dd>`).join('')}</dl>`).join('')}</div>`;
}
