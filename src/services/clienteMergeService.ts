import { db } from '@/db/localDb';
import { CLIENTES_PIPA_SEED } from '@/db/seedClientesPipa';
import { CatalogoCliente, MapaEntrega } from '@/types/domain';
import { analisarPertenceAPipa } from '@/services/filtroPipaService';
import { agendarSincronizacaoSilenciosa } from '@/services/syncEngine';

export interface ResultadoMesclagemClientes {
  totalAnalisados: number;
  nomesCorrigidos: number;
  novosAdicionados: number;
  banidosRetroativos: number;
  mapasAtualizados: number;
}

/**
 * Identifica se o nome do cliente é um placeholder genérico (ex: "Cliente 999", "Ponto de Venda", etc.)
 * que deve ser substituído pelo nome real lido na folha.
 */
export function ehNomeGenericoCliente(nome?: string | null): boolean {
  if (!nome) return true;
  const limpo = nome.trim();
  if (!limpo || limpo.length < 2) return true;

  const upper = limpo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();

  if (/^CLIENTE\s*\d*$/.test(upper)) return true;
  if (/^PDV\s*\d*$/.test(upper)) return true;
  if (
    upper === 'PONTO DE VENDA' ||
    upper === 'SEM NOME' ||
    upper === 'DESCONHECIDO' ||
    upper === 'NAO IDENTIFICADO' ||
    upper === 'N/A'
  ) {
    return true;
  }

  return false;
}

/**
 * Escolhe o melhor nome entre o atual e o novo, garantindo que um nome genérico
 * ("Cliente 999", "Ponto de Venda") nunca sobrescreva um nome real.
 */
export function escolherMelhorNomeCliente(
  nomeAtual?: string | null,
  nomeNovo?: string | null,
  codigoFallback?: string
): string {
  const atualLimpo = nomeAtual?.trim() || '';
  const novoLimpo = nomeNovo?.trim() || '';

  const atualGenerico = ehNomeGenericoCliente(atualLimpo);
  const novoGenerico = ehNomeGenericoCliente(novoLimpo);

  // Se o novo nome é real, prioriza-o (especialmente se o atual for genérico)
  if (!novoGenerico) {
    return novoLimpo;
  }

  // Se o novo é genérico mas o atual é real, preserva o atual
  if (!atualGenerico) {
    return atualLimpo;
  }

  // Ambos são genéricos ou vazios
  return novoLimpo || atualLimpo || (codigoFallback ? `Cliente ${codigoFallback}` : 'Ponto de Venda');
}

/**
 * Analisa todo o banco de dados local (catálogo de clientes + mapas anteriores + seed):
 * 1. Mescla dados dos clientes eliminando placeholders como "Cliente 999" quando houver nome real.
 * 2. Bane automaticamente clientes que estão fora da rota de Pipa (por endereço/bairro ou por terem sido
 *    excluídos/desmarcados em mapas anteriores), facilitando futuras leituras OCR.
 */
export async function analisarEMesclarBancoClientes(): Promise<ResultadoMesclagemClientes> {
  const [todosClientes, todosMapas] = await Promise.all([
    db.catalogoClientes.toArray(),
    db.mapas.filter(m => !m.deletado).toArray(),
  ]);

  // Ordena mapas do mais antigo para o mais recente para que dados mais novos prevaleçam
  const mapasOrdenados = [...todosMapas].sort((a, b) => {
    if (a.dataOperacao !== b.dataOperacao) {
      return a.dataOperacao.localeCompare(b.dataOperacao);
    }
    return (a.atualizadoEm || 0) - (b.atualizadoEm || 0);
  });

  const mapaSeed = new Map(CLIENTES_PIPA_SEED.map(s => [s.codigo.trim(), s]));

  interface AcumuladoCliente {
    codigo: string;
    nome: string;
    endereco: string;
    bairro: string;
    pertenceAPipa: boolean;
    motivoBanimento?: string;
    frequenciaUso: number;
    deletado: boolean;
    ultimoTimestamp: number;
    incluidoEmMapaMaisRecente?: number;
    excluidoEmMapaMaisRecente?: number;
    existenteNoCatalogo?: CatalogoCliente;
  }

  const consolidado = new Map<string, AcumuladoCliente>();

  const obterOuCriar = (codigoRaw: string): AcumuladoCliente => {
    const codigo = codigoRaw.trim();
    let item = consolidado.get(codigo);
    if (!item) {
      const seed = mapaSeed.get(codigo);
      item = {
        codigo,
        nome: seed?.nome || '',
        endereco: seed?.endereco || '',
        bairro: seed?.bairro || '',
        pertenceAPipa: true,
        frequenciaUso: 0,
        deletado: false,
        ultimoTimestamp: 0,
      };
      consolidado.set(codigo, item);
    }
    return item;
  };

  // 1. Carrega catálogo atual
  for (const c of todosClientes) {
    const cod = c.codigo.trim();
    if (!cod) continue;
    const item = obterOuCriar(cod);
    item.existenteNoCatalogo = c;
    item.nome = escolherMelhorNomeCliente(item.nome, c.nome, cod);
    if (c.endereco && c.endereco.trim()) {
      item.endereco = c.endereco.trim();
    }
    if (c.bairro && c.bairro.trim()) {
      item.bairro = c.bairro.trim();
    }
    item.pertenceAPipa = c.pertenceAPipa !== false;
    item.motivoBanimento = c.motivoBanimento;
    item.frequenciaUso = Math.max(item.frequenciaUso, c.frequenciaUso || 0);
    item.deletado = Boolean(c.deletado);
    item.ultimoTimestamp = c.atualizadoEm || 0;
  }

  // 2. Varre todos os mapas anteriores para mesclar nomes/endereços reais e detectar clientes fora de Pipa
  const contagemUsoPorCodigo = new Map<string, number>();

  for (const mapa of mapasOrdenados) {
    const tsMapa = mapa.atualizadoEm || new Date(mapa.dataOperacao).getTime() || 0;
    const setCodigosIncluidos = new Set((mapa.codigosClientes || []).map(c => c.trim()).filter(Boolean));

    for (const cod of setCodigosIncluidos) {
      contagemUsoPorCodigo.set(cod, (contagemUsoPorCodigo.get(cod) || 0) + 1);
      const item = obterOuCriar(cod);
      item.incluidoEmMapaMaisRecente = Math.max(item.incluidoEmMapaMaisRecente || 0, tsMapa);
    }

    for (const det of mapa.clientesDetalhados || []) {
      const cod = det.codigo?.trim();
      if (!cod) continue;
      const item = obterOuCriar(cod);

      // Mescla nome real da folha caso o catálogo tenha "Cliente 999" ou vazio
      item.nome = escolherMelhorNomeCliente(item.nome, det.nome, cod);

      if (det.endereco && det.endereco.trim() && (!item.endereco || item.endereco === 'Praia da Pipa')) {
        item.endereco = det.endereco.trim();
      }
      if (det.bairro && det.bairro.trim() && (!item.bairro || item.bairro === 'PIPA')) {
        item.bairro = det.bairro.trim();
      }

      // Se o cliente estava detalhado na folha, mas NÃO entrou em codigosClientes do mapa,
      // significa que ele já foi marcado como fora de Pipa em mapas anteriores!
      if (setCodigosIncluidos.size > 0 && !setCodigosIncluidos.has(cod)) {
        item.excluidoEmMapaMaisRecente = Math.max(item.excluidoEmMapaMaisRecente || 0, tsMapa);
      }
    }
  }

  // 3. Avalia geofencing e consolida alterações no catálogo
  let nomesCorrigidos = 0;
  let novosAdicionados = 0;
  let banidosRetroativos = 0;
  const agora = Date.now();
  const registrosParaSalvar: CatalogoCliente[] = [];

  for (const item of Array.from(consolidado.values())) {
    if (item.deletado) continue;

    const usoReal = contagemUsoPorCodigo.get(item.codigo) || 0;
    const novaFreq = Math.max(item.frequenciaUso, usoReal);

    // Avalia se deve ser banido retroativamente
    let pertenceFinal = item.pertenceAPipa;
    let motivoFinal = item.motivoBanimento;

    // Regra A: Foi excluído em mapa anterior e não foi re-incluído em mapa mais recente
    if (
      pertenceFinal &&
      item.excluidoEmMapaMaisRecente &&
      (!item.incluidoEmMapaMaisRecente || item.excluidoEmMapaMaisRecente >= item.incluidoEmMapaMaisRecente)
    ) {
      pertenceFinal = false;
      motivoFinal = motivoFinal || 'Fora da rota de Pipa em mapa anterior';
    }

    // Regra B: Endereço/Bairro cadastrado cai na Blacklist ou fora de Pipa
    if (pertenceFinal && (item.endereco || item.bairro)) {
      const filtro = analisarPertenceAPipa(item.endereco, item.bairro, null);
      if (!filtro.pertenceAPipa && filtro.termoDetectado) {
        // Detectado explicitamente na Blacklist ou Centro de Tibau
        pertenceFinal = false;
        motivoFinal = filtro.motivo;
      } else if (!filtro.pertenceAPipa && usoReal === 0 && !mapaSeed.has(item.codigo)) {
        pertenceFinal = false;
        motivoFinal = filtro.motivo;
      }
    }

    const nomeFinal = item.nome || `Cliente ${item.codigo}`;
    const existente = item.existenteNoCatalogo;

    if (!existente) {
      novosAdicionados++;
      if (!pertenceFinal) banidosRetroativos++;
      registrosParaSalvar.push({
        codigo: item.codigo,
        nome: nomeFinal,
        endereco: item.endereco || undefined,
        bairro: item.bairro || (pertenceFinal ? 'PIPA' : ''),
        pertenceAPipa: pertenceFinal,
        motivoBanimento: !pertenceFinal ? motivoFinal : undefined,
        frequenciaUso: novaFreq,
        sincronizado: false,
        deletado: false,
        atualizadoEm: agora,
      });
    } else {
      const nomeMudou =
        ehNomeGenericoCliente(existente.nome) && !ehNomeGenericoCliente(nomeFinal) && existente.nome !== nomeFinal;
      const baniuAgora = existente.pertenceAPipa !== false && pertenceFinal === false;
      const enderecoMelhorou = Boolean(item.endereco && item.endereco !== existente.endereco);
      const bairroMelhorou = Boolean(item.bairro && item.bairro !== existente.bairro);
      const freqMudou = novaFreq !== (existente.frequenciaUso || 0);

      if (nomeMudou || baniuAgora || enderecoMelhorou || bairroMelhorou || freqMudou) {
        if (nomeMudou) nomesCorrigidos++;
        if (baniuAgora) banidosRetroativos++;

        registrosParaSalvar.push({
          ...existente,
          nome: nomeMudou ? nomeFinal : existente.nome,
          endereco: item.endereco || existente.endereco,
          bairro: item.bairro || existente.bairro || 'PIPA',
          pertenceAPipa: pertenceFinal,
          motivoBanimento: !pertenceFinal ? motivoFinal || existente.motivoBanimento : undefined,
          frequenciaUso: novaFreq,
          sincronizado: false,
          atualizadoEm: agora,
        });
      }
    }
  }

  // 4. Atualiza clientesDetalhados dentro de mapas salvos que ainda tenham nome genérico ("Cliente 999")
  const mapasParaAtualizar: MapaEntrega[] = [];
  for (const mapa of mapasOrdenados) {
    if (!mapa.clientesDetalhados || mapa.clientesDetalhados.length === 0) continue;
    let mapaAlterado = false;
    const novosDetalhes = mapa.clientesDetalhados.map(det => {
      const cod = det.codigo?.trim();
      if (!cod) return det;
      const melhor = consolidado.get(cod);
      if (melhor && ehNomeGenericoCliente(det.nome) && !ehNomeGenericoCliente(melhor.nome)) {
        mapaAlterado = true;
        return {
          ...det,
          nome: melhor.nome,
        };
      }
      return det;
    });

    if (mapaAlterado) {
      mapasParaAtualizar.push({
        ...mapa,
        clientesDetalhados: novosDetalhes,
        sincronizado: false,
        atualizadoEm: agora,
      });
    }
  }

  if (registrosParaSalvar.length > 0 || mapasParaAtualizar.length > 0) {
    await db.transaction('rw', [db.catalogoClientes, db.mapas], async () => {
      if (registrosParaSalvar.length > 0) {
        await db.catalogoClientes.bulkPut(registrosParaSalvar);
      }
      if (mapasParaAtualizar.length > 0) {
        await db.mapas.bulkPut(mapasParaAtualizar);
      }
    });
    agendarSincronizacaoSilenciosa(1200);
  }

  return {
    totalAnalisados: consolidado.size,
    nomesCorrigidos,
    novosAdicionados,
    banidosRetroativos,
    mapasAtualizados: mapasParaAtualizar.length,
  };
}

let mesclagemEmExecucao: Promise<ResultadoMesclagemClientes> | null = null;

/**
 * Garante execução automática única da análise e mesclagem ao iniciar o aplicativo.
 */
export async function garantirMesclagemInicialClientes(): Promise<ResultadoMesclagemClientes | null> {
  if (typeof window === 'undefined') return null;

  try {
    const flag = await db.configuracoes.get('mesclagemClientesV1');
    if (flag?.valor === true) return null;

    if (!mesclagemEmExecucao) {
      mesclagemEmExecucao = analisarEMesclarBancoClientes().then(async res => {
        await db.configuracoes.put({
          chave: 'mesclagemClientesV1',
          valor: true,
          atualizadoEm: Date.now(),
        });
        return res;
      });
    }

    return await mesclagemEmExecucao;
  } catch (err) {
    console.warn('[ClienteMerge] Falha na mesclagem inicial:', err);
    return null;
  }
}
