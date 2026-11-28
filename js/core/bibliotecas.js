// Bibliotecas que as operações usam e que chegam de fora (CDN no app, node_modules
// nos testes). As operações rodam sem "await" (o histórico refaz as receitas em
// sequência), então quem chama carrega antes e registra aqui.

const registradas = new Map();

export function registrarBiblioteca(nome, valor) {
  registradas.set(nome, valor);
}

export function temBiblioteca(nome) {
  return registradas.has(nome);
}

export function biblioteca(nome) {
  const b = registradas.get(nome);
  if (!b) throw new Error(`A biblioteca "${nome}" não foi carregada.`);
  return b;
}
