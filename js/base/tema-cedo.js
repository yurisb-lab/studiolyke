// Tema (claro/escuro) aplicado ANTES de a página aparecer, para não piscar.
// Script comum (não é módulo), carregado no <head> de cada página.
// A escolha de verdade fica na camada de armazenamento (preferencias/tema, ver js/base/tema.js);
// aqui só se lê a cópia rápida que o tema.js deixa no localStorage.
(function () {
  var tema = 'claro';
  try {
    if (localStorage.getItem('lyke-tema') === 'escuro') tema = 'escuro';
  } catch (e) { /* sem localStorage: fica o claro */ }
  var raiz = document.documentElement;
  if (tema === 'escuro') raiz.setAttribute('data-tema', 'escuro');
  else raiz.removeAttribute('data-tema');
})();
