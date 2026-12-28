// Nuvem (4.10): um arquivo comprado (ou uma fonte) num pacote só, para subir e descer. No começo
// vai o tamanho do texto, depois o texto (o que o app sabe do arquivo) e por fim o arquivo como
// ele é. O 3MF já vem comprimido; os outros são comprimidos aqui, pelo próprio navegador.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

const passar = (blob, filtro) => new Response(blob.stream().pipeThrough(filtro)).blob();

/** saber: o que vai junto, em JSON. Devolve { blob, gzip }. */
export async function fazerPacote(saber, arquivo, jaComprimido) {
  const texto = new TextEncoder().encode(JSON.stringify(saber)), tamanho = new Uint8Array(4);
  new DataView(tamanho.buffer).setUint32(0, texto.length, true);
  const blob = new Blob([tamanho, texto, arquivo]);
  return jaComprimido ? { blob, gzip: false } : { blob: await passar(blob, new CompressionStream('gzip')), gzip: true };
}

/** Devolve { saber, arquivo }. */
export async function abrirPacote(blob, gzip) {
  try {
    const b = gzip ? await passar(blob, new DecompressionStream('gzip')) : blob;
    const n = new DataView(await b.slice(0, 4).arrayBuffer()).getUint32(0, true);
    if (!n || 4 + n > b.size) throw new Error('tamanho');
    return { saber: JSON.parse(await b.slice(4, 4 + n).text()), arquivo: new Blob([await b.slice(4 + n).arrayBuffer()]) };
  } catch (e) {
    throw new Error(`O arquivo chegou estragado da nuvem (${e.message}).`);
  }
}
