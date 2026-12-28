// Põe as mudanças escolhidas no arquivo e grava um 3MF novo. As peças, as cores, a pintura e as
// placas saem iguais: só os ajustes de impressão mudam.

import { gravar3mf, temConfiguracaoDoProjeto } from '../base/io/3mf-gravar.js';
import { comAjustes } from '../base/io/projeto-bambu.js';
import { configDoArquivo } from '../base/purga.js';
import { comMudancas, RELAMPAGO, semRelampago } from './ajustes.js';
import { estadoDaMalha } from './analisar.js';

const PROJETO = 'Metadata/project_settings.config';
const FAIXAS = /^Metadata\/layer_config_ranges\.xml$/i; // ajustes por faixa de altura
const PERFIS = /^Metadata\/process_settings_\d+\.config$/i; // perfis do Yuri guardados junto

const ler = (b) => new TextDecoder().decode(b), escrever = (t) => new TextEncoder().encode(t);

/** Iluminação escondida nas faixas de altura ou nos perfis guardados: também sai. */
export function trocarRelampagoNoTexto(texto) {
  return texto
    .replace(/(opt_key="(\w+_pattern)"[^>]*>\s*)lightning(\s*<)/g, (_, a, chave, c) => a + semRelampago(chave) + c)
    .replace(/("(\w+_pattern)"\s*:\s*\[?\s*")lightning(")/g, (_, a, chave, c) => a + semRelampago(chave) + c);
}
export const temRelampagoGuardado = (malha) => ((malha.arquivo3mf && malha.arquivo3mf.extras) || [])
  .some((e) => (FAIXAS.test(e.caminho) || PERFIS.test(e.caminho)) && ler(e.bytes).includes(RELAMPAGO));

/** Muda os ajustes da malha aberta. Devolve a configuração do projeto a usar quando o arquivo não tem a dele (ou null). */
export function aplicar(malha, mudancas, configA1) {
  const estado = estadoDaMalha(malha, configA1), novo = comMudancas(estado, mudancas);
  const noProjeto = Object.fromEntries(mudancas.filter((m) => m.peca === undefined).map((m) => [m.chave, novo.cfg[m.chave]]));
  malha.objetos.forEach((o, io) => {
    if (novo.objetos[io] === estado.objetos[io]) return;
    o.config = novo.objetos[io].config;
    o.partes.forEach((p, ip) => { p.config = novo.objetos[io].partes[ip].config; });
  });
  if (malha.arquivo3mf) {
    malha.arquivo3mf.extras = malha.arquivo3mf.extras.map((e) => {
      if (e.caminho === PROJETO) { const cfg = configDoArquivo(malha); return cfg ? { ...e, bytes: escrever(JSON.stringify(comAjustes(cfg, noProjeto), null, 4)) } : e; }
      return FAIXAS.test(e.caminho) || PERFIS.test(e.caminho) ? { ...e, bytes: escrever(trocarRelampagoNoTexto(ler(e.bytes))) } : e;
    });
  }
  return temConfiguracaoDoProjeto(malha) ? null : comAjustes(configA1, noProjeto);
}

/** O 3MF novo: { pedacos, info }. */
export function gravarCom(malha, mudancas, { configA1, aoProgresso = () => {} }) {
  const modeloProjeto = aplicar(malha, mudancas, configA1);
  return gravar3mf(malha, { modeloProjeto: modeloProjeto || configA1, aoProgresso: (_, f) => aoProgresso(f) });
}
