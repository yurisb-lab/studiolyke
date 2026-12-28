// Worker do Economizar: lê o arquivo e mede. A malha nunca vai para a tela: volta só o pacote
// pequeno das medidas, e o worker fecha no fim de cada tarefa.

import { lerModelo, configDaA1, extensao } from './ler.js';

const TAREFAS = {
  async analisar({ arquivo }, avisar) {
    avisar('Lendo o arquivo…', 0);
    const malha = await lerModelo(arquivo, (f) => avisar('Lendo o arquivo…', f));
    const { analisar } = await import('./analisar.js');
    const r = analisar(malha, { configA1: await configDaA1(), aoProgresso: (f) => avisar('Fazendo as contas…', f) });
    // GLB e PLY quase sempre são coloridos: a cor não vai no 3MF
    if (['glb', 'gltf', 'ply'].includes(extensao(arquivo.name))) r.medidas.corDeImagem = true;
    const foto = ((malha.arquivo3mf && malha.arquivo3mf.extras) || []).find((e) => /^Metadata\/plate_1\.png$/i.test(e.caminho));
    r.medidas.relampagoGuardado = (await import('./aplicar.js')).temRelampagoGuardado(malha);
    return { ...r, foto: foto ? foto.bytes : null };
  },
  // abre o arquivo de novo (o original), muda os ajustes e grava outro
  async gravar({ arquivo, mudancas }, avisar) {
    avisar('Lendo o arquivo…', 0);
    const malha = await lerModelo(arquivo, (f) => avisar('Lendo o arquivo…', f));
    const { gravarCom } = await import('./aplicar.js');
    const { pedacos } = await gravarCom(malha, mudancas, { configA1: await configDaA1(), aoProgresso: (f) => avisar('Gravando o 3MF…', f) });
    return { blob: new Blob(pedacos, { type: 'model/3mf' }) };
  },
};

self.onmessage = async ({ data: { tipo, dados } }) => {
  try {
    postMessage({ tipo: 'pronto', resultado: await TAREFAS[tipo](dados, (fase, fracao) => postMessage({ tipo: 'progresso', fase, fracao })) });
  } catch (e) {
    console.warn(e);
    postMessage({ tipo: 'erro', mensagem: e && e.message ? e.message : String(e) });
  }
};
