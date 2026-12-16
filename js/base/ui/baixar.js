// Baixar um arquivo pelo navegador (3MF, .lyke…). Serve a todos os apps.

/**
 * Nome de arquivo sem acento nem caractere especial: alguns Chrome trocam um nome
 * com "ê" por "download" (e o arquivo perde a extensão).
 */
export function nomeSeguro(nome) {
  return String(nome || 'arquivo').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^\w.\-]+/g, '_').replace(/_+/g, '_').replace(/^_|_(?=\.)/g, '') || 'arquivo';
}

export function baixar(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeSeguro(nome);
  a.hidden = true;
  // com uma janela aberta, o resto da página fica "inerte": o link vai dentro dela
  (document.querySelector('dialog[open]') || document.body).append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
