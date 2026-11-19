/* eslint-disable @next/next/no-img-element */
'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Camera,
  Upload,
  X,
  Sparkles,
  Check,
  AlertTriangle,
  Minus,
  Plus,
  Truck,
  Beer,
  Package,
  Layers,
  ArrowRight,
  Ban,
  Trash2,
  UserPlus,
  Image as ImageIcon,
  Clipboard,
} from 'lucide-react';
import { analisarPertenceAPipa, ResultadoFiltroPipa } from '@/services/filtroPipaService';
import { escolherMelhorNomeCliente, ehNomeGenericoCliente } from '@/services/clienteMergeService';
import {
  criarMapa,
  formatarDataISO,
  obterTarifaPadrao,
  obterUltimoMotorista,
  calcularEstimativaFretes,
} from '@/services/mapaService';
import { obterPinAcessoLocal } from '@/services/syncEngine';
import { CameraComFlashModal } from '@/components/CameraComFlashModal';
import { MapaEntrega, TipoCarga, formatarMoeda, calcularTotalCentavos, TARIFA_PADRAO_CENTAVOS } from '@/types/domain';
import { db } from '@/db/localDb';

interface ScannerPromaxModalProps {
  aoFechar: () => void;
  aoMapaCriado: (mapa: MapaEntrega) => void;
  fotosIniciais?: string[];
}

interface ItemEntregaProcessado {
  codigoCliente: string;
  nomeCliente: string;
  endereco: string;
  bairro: string;
  pesoKg?: number;
  temRetornavel: boolean;
  filtroPipa: ResultadoFiltroPipa;
  selecionado: boolean;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, chunk as unknown as number[]);
  }
  return btoa(binary);
}

/**
 * Compacta e converte qualquer imagem/blob (da câmera, galeria ou WhatsApp)
 * em Base64 com suporte total a Scoped Storage do Android e sem travar memória.
 */
export const comprimirImagem = async (file: File | Blob): Promise<string> => {
  if (!file) {
    throw new Error('Nenhum arquivo fornecido.');
  }

  const maxDim = 1280;
  const qualidade = 0.74;

  // 1. Tenta caminho nativo com createImageBitmap (ultra-rápido, respeita EXIF)
  if (typeof window !== 'undefined' && 'createImageBitmap' in window) {
    try {
      const bitmap = await createImageBitmap(file);
      let largura = bitmap.width;
      let altura = bitmap.height;

      if (largura > maxDim || altura > maxDim) {
        if (largura > altura) {
          altura = Math.round((altura * maxDim) / largura);
          largura = maxDim;
        } else {
          largura = Math.round((largura * maxDim) / altura);
          altura = maxDim;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = largura;
      canvas.height = altura;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(bitmap, 0, 0, largura, altura);
        bitmap.close();
        return canvas.toDataURL('image/jpeg', qualidade);
      }
      bitmap.close();
    } catch (bitmapErr) {
      console.warn('[comprimirImagem] createImageBitmap falhou, tentando fallback Image/Blob:', bitmapErr);
    }
  }

  // 2. Fallback com URL.createObjectURL e HTMLImageElement
  if (typeof window !== 'undefined' && 'URL' in window && typeof URL.createObjectURL === 'function') {
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const objectUrl = URL.createObjectURL(file);
        const img = new Image();

        img.onload = () => {
          URL.revokeObjectURL(objectUrl);
          let largura = img.width;
          let altura = img.height;

          if (largura > maxDim || altura > maxDim) {
            if (largura > altura) {
              altura = Math.round((altura * maxDim) / largura);
              largura = maxDim;
            } else {
              largura = Math.round((largura * maxDim) / altura);
              altura = maxDim;
            }
          }

          const canvas = document.createElement('canvas');
          canvas.width = largura;
          canvas.height = altura;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(img.src);
            return;
          }
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, largura, altura);
          resolve(canvas.toDataURL('image/jpeg', qualidade));
        };

        img.onerror = err => {
          URL.revokeObjectURL(objectUrl);
          reject(err);
        };

        img.src = objectUrl;
      });
      return dataUrl;
    } catch (objUrlErr) {
      console.warn('[comprimirImagem] URL.createObjectURL falhou, tentando fallback ArrayBuffer:', objUrlErr);
    }
  }

  // 3. Fallback infalível com file.arrayBuffer() (lê direto do stream do Android ignorando size 0 virtual)
  try {
    if (typeof file.arrayBuffer === 'function') {
      const buffer = await file.arrayBuffer();
      if (buffer && buffer.byteLength > 0) {
        // Tenta desenhar o buffer no canvas se conseguir criar Blob
        try {
          const blobFromBuffer = new Blob([buffer], { type: file.type || 'image/jpeg' });
          const objectUrl = URL.createObjectURL(blobFromBuffer);
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const img = new Image();
            img.onload = () => {
              URL.revokeObjectURL(objectUrl);
              const canvas = document.createElement('canvas');
              let largura = img.width;
              let altura = img.height;
              if (largura > maxDim || altura > maxDim) {
                if (largura > altura) {
                  altura = Math.round((altura * maxDim) / largura);
                  largura = maxDim;
                } else {
                  largura = Math.round((largura * maxDim) / altura);
                  altura = maxDim;
                }
              }
              canvas.width = largura;
              canvas.height = altura;
              const ctx = canvas.getContext('2d');
              if (ctx) {
                ctx.drawImage(img, 0, 0, largura, altura);
                resolve(canvas.toDataURL('image/jpeg', qualidade));
              } else {
                resolve(img.src);
              }
            };
            img.onerror = () => {
              URL.revokeObjectURL(objectUrl);
              reject(new Error('Canvas decode error'));
            };
            img.src = objectUrl;
          });
          return dataUrl;
        } catch {
          // Se o canvas falhar, retorna o base64 puro do buffer
          const base64 = arrayBufferToBase64(buffer);
          const mime = file.type || 'image/jpeg';
          return `data:${mime};base64,${base64}`;
        }
      }
    }
  } catch (bufErr) {
    console.warn('[comprimirImagem] arrayBuffer falhou, tentando FileReader:', bufErr);
  }

  // 4. Fallback final com FileReader
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = event => {
      const result = event.target?.result as string;
      if (result) {
        resolve(result);
      } else {
        reject(new Error('Arquivo sem conteúdo legível.'));
      }
    };
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo.'));
    reader.readAsDataURL(file);
  });
};

export function ScannerPromaxModal({
  aoFechar,
  aoMapaCriado,
  fotosIniciais,
}: ScannerPromaxModalProps) {
  const [fotosBase64, setFotosBase64] = useState<string[]>(fotosIniciais || []);
  const [isProcessando, setIsProcessando] = useState<boolean>(false);
  const [segundosDecorridos, setSegundosDecorridos] = useState<number>(0);
  const [progressoOcr, setProgressoOcr] = useState<number>(10);
  const [statusOcrTexto, setStatusOcrTexto] = useState<string>('Iniciando...');
  const [etapa, setEtapa] = useState<'captura' | 'revisao'>('captura');
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (fotosIniciais && fotosIniciais.length > 0) {
      setFotosBase64(fotosIniciais);
    }
  }, [fotosIniciais]);

  // Dados pós-OCR para revisão do operador
  const [numeroMapa, setNumeroMapa] = useState<string>('');
  const [motorista, setMotorista] = useState<string>('DIOGO');
  const [dataOperacao, setDataOperacao] = useState<string>(formatarDataISO());
  const [tipoCarga, setTipoCarga] = useState<TipoCarga>('retornavel');
  const [quantidadeViagens, setQuantidadeViagens] = useState<number>(4);
  const [tarifaUnitarioCentavos, setTarifaUnitarioCentavos] = useState<number>(TARIFA_PADRAO_CENTAVOS);
  const [itensEntregas, setItensEntregas] = useState<ItemEntregaProcessado[]>([]);
  const [novoCodigoManual, setNovoCodigoManual] = useState<string>('');
  const [novoNomeManual, setNovoNomeManual] = useState<string>('');
  const [novoTemRetornavel, setNovoTemRetornavel] = useState<boolean>(true);
  const [sucessoAviso, setSucessoAviso] = useState<string | null>(null);
  const [cameraFlashAberto, setCameraFlashAberto] = useState<boolean>(false);

  const pesoTotalPipa = useMemo(() => {
    return itensEntregas
      .filter(e => e.selecionado)
      .reduce((acc, e) => acc + (e.pesoKg || 0), 0);
  }, [itensEntregas]);

  const estimativaFrete = useMemo(
    () => calcularEstimativaFretes(tipoCarga, pesoTotalPipa, tarifaUnitarioCentavos),
    [tipoCarga, pesoTotalPipa, tarifaUnitarioCentavos]
  );

  const recalcularCargaEViagens = (
    lista: ItemEntregaProcessado[],
    tipoOverride?: TipoCarga,
    tarifaOverride?: number
  ) => {
    const selecionados = lista.filter(e => e.selecionado);
    const peso = selecionados.reduce((acc, e) => acc + (e.pesoKg || 0), 0);

    let tipoFinal: TipoCarga = tipoOverride ?? tipoCarga;
    if (!tipoOverride && selecionados.length > 0) {
      const temRetornaveis = selecionados.some(e => e.temRetornavel);
      const temDescartaveis = selecionados.some(e => !e.temRetornavel);
      if (temRetornaveis && temDescartaveis) {
        tipoFinal = 'mista';
      } else if (temRetornaveis) {
        tipoFinal = 'retornavel';
      } else {
        tipoFinal = 'descartavel';
      }
      setTipoCarga(tipoFinal);
    }

    const est = calcularEstimativaFretes(
      tipoFinal,
      peso,
      tarifaOverride ?? tarifaUnitarioCentavos
    );
    setQuantidadeViagens(est.viagensSugeridas);
  };

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galeriaInputRef = useRef<HTMLInputElement>(null);

  // Monitora outros mapas existentes nesta mesma data para ocasiões de múltiplos caminhões
  const outrosMapasNoDia = useLiveQuery(async () => {
    try {
      if (!dataOperacao) return [];
      return await db.mapas
        .filter(m => !m.deletado && m.dataOperacao === dataOperacao)
        .toArray();
    } catch {
      return [];
    }
  }, [dataOperacao]);

  const dispararVibracao = (duracao: number = 35) => {
    if (typeof window !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(duracao);
    }
  };

  /**
   * Permite colar imagem diretamente da área de transferência (Copiar do WhatsApp -> Colar no App)
   */
  const handleColarImagem = async () => {
    dispararVibracao(30);
    setErro(null);
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.read) {
        const clipboardItems = await navigator.clipboard.read();
        const novas: string[] = [];
        for (const item of clipboardItems) {
          const imageType = item.types.find(t => t.startsWith('image/'));
          if (imageType) {
            const blob = await item.getType(imageType);
            const base64 = await comprimirImagem(blob);
            if (base64) novas.push(base64);
          }
        }
        if (novas.length > 0) {
          setFotosBase64(prev => [...prev, ...novas].slice(0, 10));
          setSucessoAviso(`${novas.length} imagem colada com sucesso!`);
          setTimeout(() => setSucessoAviso(null), 3000);
          return;
        }
      }
      setErro('Nenhuma imagem encontrada na área de transferência. Copie a foto no WhatsApp (toque e segure na foto > Copiar) e clique em Colar.');
    } catch {
      setErro('Para colar uma foto recebida, copie a foto no WhatsApp, depois toque no botão ou selecione diretamente pela Galeria.');
    }
  };

  // Suporte a colar via Ctrl+V ou toque prolongado
  useEffect(() => {
    const handlePaste = async (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const novas: string[] = [];
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const file = items[i].getAsFile();
          if (file) {
            try {
              const base64 = await comprimirImagem(file);
              if (base64) novas.push(base64);
            } catch (err) {
              console.warn('Erro ao processar imagem colada:', err);
            }
          }
        }
      }
      if (novas.length > 0) {
        dispararVibracao(35);
        setFotosBase64(prev => [...prev, ...novas].slice(0, 10));
        setSucessoAviso(`${novas.length} imagem colada com sucesso!`);
        setTimeout(() => setSucessoAviso(null), 3000);
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, []);

  /**
   * Trata seleção de fotos (permite até 10 folhas do mesmo mapa)
   * Processa cada imagem individualmente com tolerância a falhas.
   */
  const handleSelecionarArquivos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    dispararVibracao(25);
    setErro(null);

    const novasFotos: string[] = [];
    for (let i = 0; i < files.length; i++) {
      try {
        const comprimida = await comprimirImagem(files[i]);
        if (comprimida) {
          novasFotos.push(comprimida);
        }
      } catch (errFoto) {
        console.warn('Erro ao processar foto individual:', errFoto);
      }
    }

    if (novasFotos.length > 0) {
      setFotosBase64(prev => [...prev, ...novasFotos].slice(0, 10));
    } else {
      setErro('Não foi possível ler as fotos selecionadas da galeria. Verifique as permissões de acesso às fotos ou tente fotografar com a câmera.');
    }

    if (cameraInputRef.current) cameraInputRef.current.value = '';
    if (galeriaInputRef.current) galeriaInputRef.current.value = '';
  };

  /**
   * Envia as imagens para o OCR inteligente Gemini Vision
   */
  const handleProcessarOCR = async () => {
    if (fotosBase64.length === 0) return;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setErro('Você está offline no momento. Utilize o formulário manual expresso para lançar o mapa sem internet.');
      return;
    }

    dispararVibracao(50);
    setIsProcessando(true);
    setErro(null);
    setSegundosDecorridos(0);
    setProgressoOcr(15);
    setStatusOcrTexto('Otimizando fotos e preparando envio...');

    const timerInterval = setInterval(() => {
      setSegundosDecorridos(prev => {
        const novo = prev + 1;
        if (novo < 3) {
          setStatusOcrTexto('Otimizando fotos e preparando envio...');
          setProgressoOcr(Math.min(30, 15 + novo * 5));
        } else if (novo < 7) {
          setStatusOcrTexto('Transmitindo para a IA de Visão Gemini...');
          setProgressoOcr(Math.min(55, 30 + (novo - 3) * 6));
        } else if (novo < 15) {
          setStatusOcrTexto('Lendo tabelas, clientes, endereços e códigos...');
          setProgressoOcr(Math.min(85, 55 + (novo - 7) * 4));
        } else {
          setStatusOcrTexto('Cruzando dados e aplicando geofencing de Pipa...');
          setProgressoOcr(prevProg => Math.min(95, prevProg + 0.5));
        }
        return novo;
      });
    }, 1000);

    try {
      // Busca PIN configurado se houver
      const pin = await obterPinAcessoLocal();

      // Timeout estendido para 90 segundos para dar margem a documentos com múltiplas folhas
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 90000);

      const res = await fetch('/api/ocr-promax', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(pin ? { 'x-app-pin': pin } : {}),
        },
        body: JSON.stringify({ imagensBase64: fotosBase64 }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      const dadosResposta = await res.json();
      if (!res.ok || !dadosResposta.sucesso) {
        throw new Error(dadosResposta.erro || 'Falha na leitura automática da folha.');
      }

      setProgressoOcr(100);
      setStatusOcrTexto('Leitura concluída com sucesso!');

      const ocr = dadosResposta.dados;
      const tarifa = await obterTarifaPadrao();
      const ultMotorista = await obterUltimoMotorista();

      setTarifaUnitarioCentavos(tarifa);
      setNumeroMapa(ocr.numeroMapa || '');
      setMotorista(ultMotorista);
      if (ocr.dataFolha && /^\d{4}-\d{2}-\d{2}$/.test(ocr.dataFolha)) {
        setDataOperacao(ocr.dataFolha);
      }

      // Busca clientes conhecidos no catálogo local para respeitar decisões manuais/banimentos
      const codigosExtraidos = (ocr.entregas || []).map((e: any) => String(e.codigoCliente).trim());
      const clientesConhecidos = await db.catalogoClientes
        .where('codigo')
        .anyOf(codigosExtraidos)
        .toArray();
      const mapaCatalogo = new Map(clientesConhecidos.map(c => [c.codigo, c]));

      // Aplica o Geofencing Lógico Pipa em cada entrega, mescla nome real da folha e bane rotas fora de Pipa
      const entregasProcessadas: ItemEntregaProcessado[] = [];
      const clientesParaAtualizarNoCatalogo: any[] = [];
      const agoraTs = Date.now();

      for (const ent of ocr.entregas || []) {
        const codigoTrim = String(ent.codigoCliente).trim();
        const doCatalogo = mapaCatalogo.get(codigoTrim);
        const nomeLidoFolha = (ent.nomeCliente || ent.razaoSocial || ent.nome || '').trim();
        const nomeMesclado = escolherMelhorNomeCliente(doCatalogo?.nome, nomeLidoFolha, codigoTrim);
        const enderecoFinal = (ent.endereco || doCatalogo?.endereco || '').trim();
        const bairroFinal = (ent.bairro || doCatalogo?.bairro || '').trim();

        const filtro = analisarPertenceAPipa(enderecoFinal, bairroFinal, doCatalogo);

        // Banimento automático imediato quando identificar rota que não seja de Pipa,
        // ou mesclagem imediata se o catálogo tinha nome genérico ("Cliente 999") e a folha trouxe o nome real
        const nomeMelhorou =
          !doCatalogo ||
          (ehNomeGenericoCliente(doCatalogo.nome) && !ehNomeGenericoCliente(nomeMesclado));
        const deveBanirAutomatico = !filtro.pertenceAPipa && doCatalogo?.pertenceAPipa !== false;

        if (deveBanirAutomatico || (nomeMelhorou && !ehNomeGenericoCliente(nomeMesclado))) {
          clientesParaAtualizarNoCatalogo.push({
            codigo: codigoTrim,
            nome: nomeMesclado,
            endereco: enderecoFinal || undefined,
            bairro: bairroFinal || (filtro.pertenceAPipa ? 'PIPA' : ''),
            pertenceAPipa: filtro.pertenceAPipa,
            motivoBanimento: !filtro.pertenceAPipa
              ? doCatalogo?.motivoBanimento || filtro.motivo
              : undefined,
            frequenciaUso: doCatalogo?.frequenciaUso || 0,
            sincronizado: false,
            deletado: false,
            atualizadoEm: agoraTs,
          });
        }

        entregasProcessadas.push({
          codigoCliente: codigoTrim,
          nomeCliente: nomeMesclado,
          endereco: enderecoFinal,
          bairro: bairroFinal || (filtro.pertenceAPipa ? 'PIPA' : ''),
          pesoKg: typeof ent.pesoKg === 'number' ? ent.pesoKg : undefined,
          temRetornavel: Boolean(ent.temRetornavel),
          filtroPipa: filtro,
          selecionado: filtro.pertenceAPipa,
        });
      }

      if (clientesParaAtualizarNoCatalogo.length > 0) {
        try {
          await db.catalogoClientes.bulkPut(clientesParaAtualizarNoCatalogo);
        } catch (errCat) {
          console.warn('Erro ao salvar banimento/mesclagem automática no catálogo:', errCat);
        }
      }

      setItensEntregas(entregasProcessadas);
      recalcularCargaEViagens(entregasProcessadas, undefined, tarifa);

      setTimeout(() => {
        setEtapa('revisao');
      }, 300);
    } catch (err: any) {
      console.error('Erro OCR:', err);
      if (err.name === 'AbortError') {
        setErro('O tempo limite de leitura (90s) foi atingido. Tente enviar fotos individuais ou utilize o formulário manual.');
      } else {
        let msg = err?.message || 'Erro ao processar imagem da folha.';
        try {
          if (typeof msg === 'string' && msg.trim().startsWith('{')) {
            const parsed = JSON.parse(msg);
            if (parsed?.error?.message) {
              msg = parsed.error.message;
            }
          }
        } catch {}
        setErro(msg);
      }
    } finally {
      clearInterval(timerInterval);
      setIsProcessando(false);
    }
  };

  /**
   * Busca automática do nome ao digitar o código no preenchimento manual
   */
  const handleMudarNovoCodigo = async (codigo: string) => {
    setNovoCodigoManual(codigo);
    const limpo = codigo.trim();
    if (limpo.length >= 3) {
      try {
        const clienteExistente = await db.catalogoClientes.get(limpo);
        if (clienteExistente && clienteExistente.nome) {
          setNovoNomeManual(clienteExistente.nome);
        }
      } catch {}
    }
  };

  /**
   * Adiciona ou corrige manualmente um cliente na folha
   */
  const handleAdicionarClienteManual = async () => {
    const codLimpo = novoCodigoManual.trim();
    if (!codLimpo) {
      setErro('Informe o código do cliente.');
      return;
    }

    dispararVibracao(40);
    setErro(null);

    const nomeFinal = novoNomeManual.trim() || `Cliente ${codLimpo}`;
    const indexExistente = itensEntregas.findIndex(e => e.codigoCliente === codLimpo);

    let novaLista: ItemEntregaProcessado[];
    if (indexExistente >= 0) {
      novaLista = [...itensEntregas];
      novaLista[indexExistente] = {
        ...novaLista[indexExistente],
        nomeCliente: nomeFinal,
        temRetornavel: novoTemRetornavel,
        selecionado: true,
        filtroPipa: {
          pertenceAPipa: true,
          motivo: 'Incluído / corrigido manualmente pelo usuário',
          termoDetectado: 'MANUAL',
          segregadoParaRevisao: false,
        },
      };
    } else {
      const novoItem: ItemEntregaProcessado = {
        codigoCliente: codLimpo,
        nomeCliente: nomeFinal,
        endereco: 'Praia da Pipa',
        bairro: 'PIPA',
        temRetornavel: novoTemRetornavel,
        filtroPipa: {
          pertenceAPipa: true,
          motivo: 'Incluído manualmente pelo usuário',
          termoDetectado: 'MANUAL',
          segregadoParaRevisao: false,
        },
        selecionado: true,
      };
      novaLista = [novoItem, ...itensEntregas];
    }

    setItensEntregas(novaLista);

    // Salva ou atualiza no catálogo como cliente confirmado em Pipa
    try {
      const cliExistente = await db.catalogoClientes.get(codLimpo);
      await db.catalogoClientes.put({
        codigo: codLimpo,
        nome: nomeFinal,
        endereco: cliExistente?.endereco || 'Praia da Pipa',
        bairro: cliExistente?.bairro || 'PIPA',
        pertenceAPipa: true,
        motivoBanimento: undefined,
        frequenciaUso: (cliExistente?.frequenciaUso || 0) + 1,
        sincronizado: false,
        deletado: false,
        atualizadoEm: Date.now(),
      });
    } catch (err) {
      console.warn('Erro ao atualizar cliente manual no catálogo:', err);
    }

    // Recalcula tipo de carga e estimativa de viagens considerando peso e retornáveis
    recalcularCargaEViagens(novaLista);

    setNovoCodigoManual('');
    setNovoNomeManual('');
    setSucessoAviso(`Cliente ${codLimpo} (${nomeFinal}) incluído na folha!`);
    setTimeout(() => setSucessoAviso(null), 3000);
  };

  /**
   * Remove um item da lista caso tenha sido erro de OCR
   */
  const handleRemoverItemEntrega = (idx: number, e: React.MouseEvent) => {
    e.stopPropagation();
    dispararVibracao(30);
    const novaLista = itensEntregas.filter((_, i) => i !== idx);
    setItensEntregas(novaLista);
    recalcularCargaEViagens(novaLista);
  };

  /**
   * Alterna inclusão de um cliente:
   * REGRA CRÍTICA: Os clientes que forem desmarcados/marcados como fora são AUTOMATICAMENTE BANIDOS no catálogo.
   */
  const handleToggleCliente = async (idx: number) => {
    dispararVibracao(25);
    const item = itensEntregas[idx];
    const novoStatusSelecionado = !item.selecionado;

    const novos = [...itensEntregas];
    novos[idx] = {
      ...novos[idx],
      selecionado: novoStatusSelecionado,
      filtroPipa: {
        ...novos[idx].filtroPipa,
        pertenceAPipa: novoStatusSelecionado,
        termoDetectado: novoStatusSelecionado ? 'LIBERADO MANUAL' : 'BANIDO MANUAL',
        motivo: novoStatusSelecionado
          ? 'Confirmado como cliente de Pipa pelo operador'
          : 'Marcado fora de Pipa no mapa (banido)',
      },
    };
    setItensEntregas(novos);
    recalcularCargaEViagens(novos);

    // Banimento imediato ou liberação no catálogo de clientes
    try {
      const codigo = item.codigoCliente;
      const clienteExistente = await db.catalogoClientes.get(codigo);

      if (!novoStatusSelecionado) {
        // BANIMENTO AUTOMÁTICO IMEDIATO NO BANCO
        await db.catalogoClientes.put({
          codigo,
          nome: item.nomeCliente || clienteExistente?.nome || `Cliente ${codigo}`,
          endereco: item.endereco || clienteExistente?.endereco || '',
          bairro: item.bairro || clienteExistente?.bairro || '',
          pertenceAPipa: false,
          motivoBanimento: 'Marcado fora de Pipa no mapa',
          frequenciaUso: clienteExistente?.frequenciaUso || 0,
          sincronizado: false,
          deletado: false,
          atualizadoEm: Date.now(),
        });
      } else {
        // RE-INCLUSÃO EM PIPA
        await db.catalogoClientes.put({
          codigo,
          nome: item.nomeCliente || clienteExistente?.nome || `Cliente ${codigo}`,
          endereco: item.endereco || clienteExistente?.endereco || 'Praia da Pipa',
          bairro: item.bairro || clienteExistente?.bairro || 'PIPA',
          pertenceAPipa: true,
          motivoBanimento: undefined,
          frequenciaUso: clienteExistente?.frequenciaUso || 0,
          sincronizado: false,
          deletado: false,
          atualizadoEm: Date.now(),
        });
      }
    } catch (err) {
      console.error('Erro ao atualizar status de banimento do cliente:', err);
    }
  };

  /**
   * Salva o mapa revisado diretamente no caderno IndexedDB
   */
  const handleSalvarNoCaderno = async () => {
    if (!numeroMapa.trim()) {
      setErro('Informe o número do mapa.');
      return;
    }

    const clientesSelecionados = itensEntregas.filter(e => e.selecionado);
    const codigosClientes = clientesSelecionados.map(e => e.codigoCliente);

    const pesoPipaKg = clientesSelecionados.reduce((acc, e) => acc + (e.pesoKg || 0), 0);

    dispararVibracao(60);
    setIsProcessando(true);

    try {
      // 1. Assegura que todos os clientes que ficaram desmarcados fiquem gravados como banidos com nome real
      for (const ent of itensEntregas) {
        const existente = await db.catalogoClientes.get(ent.codigoCliente);
        const nomeReal = escolherMelhorNomeCliente(existente?.nome, ent.nomeCliente, ent.codigoCliente);
        if (!ent.selecionado) {
          await db.catalogoClientes.put({
            codigo: ent.codigoCliente,
            nome: nomeReal,
            endereco: ent.endereco || existente?.endereco || '',
            bairro: ent.bairro || existente?.bairro || '',
            pertenceAPipa: false,
            motivoBanimento: ent.filtroPipa?.motivo || existente?.motivoBanimento || 'Marcado fora de Pipa no mapa',
            frequenciaUso: existente?.frequenciaUso || 0,
            sincronizado: false,
            deletado: false,
            atualizadoEm: Date.now(),
          });
        }
      }

      // 2. Cria o Mapa no Caderno com clientes detalhados
      const novoMapa = await criarMapa({
        numeroMapa: numeroMapa.trim(),
        motorista: motorista.trim().toUpperCase(),
        dataOperacao,
        tipoCarga,
        quantidadeViagens,
        valorUnitarioCentavos: tarifaUnitarioCentavos,
        codigosClientes,
        clientesDetalhados: clientesSelecionados.map(c => ({
          codigo: c.codigoCliente,
          nome: c.nomeCliente,
          endereco: c.endereco,
          bairro: c.bairro,
          pesoKg: c.pesoKg,
          temRetornavel: c.temRetornavel,
        })),
        pesoTotalPipaKg: pesoPipaKg > 0 ? pesoPipaKg : undefined,
        observacoes: `Leitura Inteligente OCR Promax (${clientesSelecionados.length} clientes em Pipa)`,
      });

      aoMapaCriado(novoMapa);
      aoFechar();
    } catch (err: any) {
      setErro(err.message || 'Falha ao salvar mapa no caderno.');
    } finally {
      setIsProcessando(false);
    }
  };

  const valorTotalPrevisto = calcularTotalCentavos(quantidadeViagens, tarifaUnitarioCentavos);
  const totalPipa = itensEntregas.filter(e => e.filtroPipa.pertenceAPipa).length;
  const totalForaPipa = itensEntregas.length - totalPipa;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-[#141417] border border-zinc-800 w-full max-w-lg sm:max-w-2xl rounded-t-3xl sm:rounded-2xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden">
        {/* CABEÇALHO */}
        <div className="px-4 py-3.5 border-b border-zinc-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-white">
              {etapa === 'captura' ? 'Escanear Folha da Ambev' : `Revisar Mapa ${numeroMapa}`}
            </h2>
            <p className="text-xs text-zinc-400">
              {etapa === 'captura'
                ? 'Envie as fotos da relação de entregas para leitura automática'
                : 'Confirme as viagens e os clientes de Pipa'}
            </p>
          </div>

          <button
            type="button"
            onClick={aoFechar}
            className="p-1.5 text-zinc-400 hover:text-white bg-zinc-800/80 rounded-lg transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* MENSAGEM DE ERRO SE HOUVER */}
        {erro && (
          <div className="bg-rose-950/60 border-b border-rose-800 p-3 text-xs text-rose-300 font-medium flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{erro}</span>
          </div>
        )}

        {/* ETAPA 1: CAPTURA E COMPRESSÃO DE FOTOS */}
        {etapa === 'captura' && (
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleSelecionarArquivos}
              className="hidden"
            />
            <input
              ref={galeriaInputRef}
              type="file"
              accept="image/*"
              onChange={handleSelecionarArquivos}
              className="hidden"
            />

            {/* PAINEL DE PROGRESSO EM TEMPO REAL DURANTE O PROCESSAMENTO OCR */}
            {isProcessando && (
              <div className="bg-[#141418] border border-emerald-500/50 rounded-2xl p-4 space-y-3 shadow-xl animate-in fade-in duration-200">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-amber-400 animate-spin" />
                    <span className="text-xs font-black text-white uppercase tracking-wider">
                      Leitura de Folha Promax (IA)
                    </span>
                  </div>
                  <span className="text-xs font-mono font-bold text-amber-400 bg-amber-950/70 border border-amber-800 px-2 py-0.5 rounded-lg flex items-center gap-1">
                    ⏱️ <span>{segundosDecorridos}s</span>
                  </span>
                </div>

                {/* Barra de Progresso Animada */}
                <div className="space-y-1.5">
                  <div className="w-full bg-zinc-900 h-2.5 rounded-full overflow-hidden border border-zinc-800">
                    <div
                      className="bg-gradient-to-r from-amber-500 via-emerald-400 to-emerald-500 h-full rounded-full transition-all duration-300 ease-out shadow-sm shadow-emerald-500/50"
                      style={{ width: `${Math.min(100, Math.max(8, progressoOcr))}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-zinc-300 font-medium flex items-center gap-1.5 truncate pr-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping shrink-0" />
                      <span className="truncate">{statusOcrTexto}</span>
                    </span>
                    <span className="font-mono text-emerald-400 font-bold shrink-0">{Math.round(progressoOcr)}%</span>
                  </div>
                </div>

                <p className="text-[10px] text-zinc-500 leading-tight">
                  Imagens otimizadas com compactação inteligente. Conectado aos servidores neurais do Gemini Vision.
                </p>
              </div>
            )}

            {/* SE NENHUMA FOTO FOI CARREGADA AINDA */}
            {fotosBase64.length === 0 ? (
              <div className="border-2 border-dashed border-zinc-700 bg-[#121215] rounded-3xl p-6 text-center space-y-4">
                <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                  <Camera className="w-8 h-8" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">Carregar Folha 1 do Mapa</h3>
                  <p className="text-xs text-zinc-400 mt-1 max-w-xs mx-auto leading-relaxed">
                    Você pode fotografar a folha física com a câmera ou enviar a foto que recebeu no WhatsApp / Galeria.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 max-w-md mx-auto">
                  <button
                    type="button"
                    onClick={() => {
                      dispararVibracao(30);
                      setCameraFlashAberto(true);
                    }}
                    className="flex items-center justify-center gap-1.5 py-3 px-3 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white text-xs font-bold rounded-xl shadow-lg transition"
                  >
                    <Camera className="w-4 h-4" />
                    <span>Tirar Foto</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      dispararVibracao(30);
                      galeriaInputRef.current?.click();
                    }}
                    className="flex items-center justify-center gap-1.5 py-3 px-3 bg-[#202026] hover:bg-[#282830] active:scale-95 text-amber-300 border border-zinc-700 text-xs font-bold rounded-xl shadow-lg transition"
                  >
                    <ImageIcon className="w-4 h-4 text-amber-400" />
                    <span>Galeria / WhatsApp</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleColarImagem}
                    className="flex items-center justify-center gap-1.5 py-3 px-3 bg-zinc-800 hover:bg-zinc-700 active:scale-95 text-zinc-200 border border-zinc-700 text-xs font-bold rounded-xl shadow-lg transition"
                  >
                    <Clipboard className="w-4 h-4 text-emerald-400" />
                    <span>Colar Foto</span>
                  </button>
                </div>
              </div>
            ) : (
              /* SE JÁ HOUVER FOLHAS FOTOGRAFADAS */
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-zinc-300 uppercase tracking-wide flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-emerald-400" />
                    <span>Folhas Fotografadas deste Mapa ({fotosBase64.length})</span>
                  </span>
                  <span className="text-[11px] text-amber-400 font-semibold">
                    {fotosBase64.length === 1 ? '1 folha adicionada' : `${fotosBase64.length} folhas acumuladas`}
                  </span>
                </div>

                {/* GRADE DE FOLHAS CAPTURADAS COM NUMERAÇÃO VISUAL */}
                <div className="grid grid-cols-2 gap-2.5">
                  {fotosBase64.map((foto, idx) => (
                    <div
                      key={idx}
                      className="relative rounded-2xl overflow-hidden border-2 border-zinc-700 bg-black aspect-[3/4] shadow-md group"
                    >
                      <img
                        src={foto}
                        alt={`Folha ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                      
                      {/* Selo com número da Folha */}
                      <div className="absolute top-2 left-2 bg-black/80 backdrop-blur border border-zinc-700 text-amber-400 text-xs font-black px-2.5 py-1 rounded-lg">
                        Folha {idx + 1}
                      </div>

                      {/* Botão de excluir esta folha */}
                      <button
                        type="button"
                        onClick={() => {
                          dispararVibracao(25);
                          setFotosBase64(prev => prev.filter((_, i) => i !== idx));
                        }}
                        title="Remover esta folha"
                        className="absolute top-2 right-2 p-1.5 bg-rose-950/80 hover:bg-rose-900 border border-rose-700 text-white rounded-full shadow-lg"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}

                  {/* CARD PARA ADICIONAR MAIS UMA FOLHA DO MAPA (CÂMERA OU WHATSAPP) */}
                  {fotosBase64.length < 10 && (
                    <div className="rounded-2xl border-2 border-dashed border-amber-500/50 bg-[#141418] aspect-[3/4] flex flex-col items-center justify-center gap-2 p-3 text-center">
                      <span className="text-xs font-black text-amber-300 leading-tight">
                        + Adicionar Folha {fotosBase64.length + 1}
                      </span>
                      <div className="flex flex-col gap-1.5 w-full pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            dispararVibracao(30);
                            setCameraFlashAberto(true);
                          }}
                          className="w-full py-1.5 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 font-bold text-[11px] rounded-lg border border-amber-500/30 flex items-center justify-center gap-1 transition active:scale-95"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <span>Câmera</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            dispararVibracao(30);
                            galeriaInputRef.current?.click();
                          }}
                          className="w-full py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold text-[11px] rounded-lg border border-zinc-700 flex items-center justify-center gap-1 transition active:scale-95"
                        >
                          <ImageIcon className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Galeria</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleColarImagem}
                          className="w-full py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold text-[11px] rounded-lg border border-zinc-700 flex items-center justify-center gap-1 transition active:scale-95"
                        >
                          <Clipboard className="w-3.5 h-3.5 text-blue-400" />
                          <span>Colar</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="bg-zinc-900/80 border border-zinc-800 p-3 rounded-2xl text-[11px] text-zinc-400 leading-relaxed">
                  💡 Se o mapa tiver mais folhas grampeadas com clientes, toque em <strong>+ Fotografar Folha {fotosBase64.length + 1}</strong>. Quando terminar todas as folhas deste mapa, toque no botão verde <strong>Concluído</strong> abaixo.
                </div>
              </div>
            )}
          </div>
        )}

        {/* ETAPA 2: REVISÃO DOS DADOS EXTRAÍDOS & FILTRO PIPA */}
        {etapa === 'revisao' && (
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* AVISO QUANDO JÁ EXISTEM OUTROS CAMINHÕES NESTA MESMA DATA */}
            {outrosMapasNoDia && outrosMapasNoDia.length > 0 && (
              <div className="bg-amber-500/10 border border-amber-500/30 p-3 rounded-2xl text-xs text-amber-200 flex items-start gap-2.5">
                <Truck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold text-amber-300">
                    {outrosMapasNoDia.length === 1
                      ? `Já existe 1 outro caminhão nesta data (${outrosMapasNoDia[0].numeroMapa} - ${outrosMapasNoDia[0].motorista}):`
                      : `Já existem ${outrosMapasNoDia.length} caminhões registrados nesta data:`}
                  </span>
                  <div className="text-[11px] text-zinc-300 space-y-0.5 mt-1">
                    {outrosMapasNoDia.map((m, idx) => (
                      <div key={m.id} className="font-mono">
                        • Caminhão #{idx + 1}: Mapa <strong>{m.numeroMapa}</strong> ({m.motorista}) — {m.quantidadeViagens}v
                      </div>
                    ))}
                  </div>
                  <p className="text-[10px] text-zinc-400 pt-1">
                    Este novo mapa será somado como o <strong>Caminhão #{outrosMapasNoDia.length + 1}</strong> do dia.
                  </p>
                </div>
              </div>
            )}

            {/* LINHA 1: MAPA, MOTORISTA E DATA */}
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-1">
                <label className="block text-[11px] font-bold text-zinc-400 uppercase">Mapa</label>
                <input
                  type="text"
                  value={numeroMapa}
                  onChange={e => setNumeroMapa(e.target.value)}
                  className="w-full bg-[#101013] border border-zinc-700 rounded-xl px-2.5 py-2 font-mono font-bold text-sm text-white"
                />
              </div>

              <div className="col-span-2">
                <label className="block text-[11px] font-bold text-zinc-400 uppercase">Motorista</label>
                <input
                  type="text"
                  value={motorista}
                  onChange={e => setMotorista(e.target.value.toUpperCase())}
                  className="w-full bg-[#101013] border border-zinc-700 rounded-xl px-2.5 py-2 text-sm font-bold text-white uppercase"
                />
              </div>
            </div>

            {/* LINHA 2: TIPO DE CARGA SELETOR */}
            <div>
              <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">
                Tipo de Carga
              </label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    dispararVibracao(25);
                    setTipoCarga('retornavel');
                    recalcularCargaEViagens(itensEntregas, 'retornavel');
                  }}
                  className={`flex flex-col items-center justify-center gap-1 p-2 rounded-xl border text-xs font-bold transition ${
                    tipoCarga === 'retornavel'
                      ? 'bg-amber-950/70 border-amber-500 text-amber-300 ring-1 ring-amber-500'
                      : 'bg-[#101013] border-zinc-800 text-zinc-400'
                  }`}
                >
                  <Beer className="w-3.5 h-3.5 text-amber-400" />
                  <span>Retornável (4v+)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    dispararVibracao(25);
                    setTipoCarga('descartavel');
                    recalcularCargaEViagens(itensEntregas, 'descartavel');
                  }}
                  className={`flex flex-col items-center justify-center gap-1 p-2 rounded-xl border text-xs font-bold transition ${
                    tipoCarga === 'descartavel'
                      ? 'bg-sky-950/70 border-sky-500 text-sky-300 ring-1 ring-sky-500'
                      : 'bg-[#101013] border-zinc-800 text-zinc-400'
                  }`}
                >
                  <Package className="w-3.5 h-3.5 text-sky-400" />
                  <span>Descartável (2v+)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    dispararVibracao(25);
                    setTipoCarga('mista');
                    recalcularCargaEViagens(itensEntregas, 'mista');
                  }}
                  className={`flex flex-col items-center justify-center gap-1 p-2 rounded-xl border text-xs font-bold transition ${
                    tipoCarga === 'mista'
                      ? 'bg-purple-950/70 border-purple-500 text-purple-300 ring-1 ring-purple-500'
                      : 'bg-[#101013] border-zinc-800 text-zinc-400'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5 text-purple-400" />
                  <span>Mista (4v+)</span>
                </button>
              </div>
            </div>

            {/* LINHA 3: STEPPER GIGANTE DE VIAGENS SUGERIDAS */}
            <div className="bg-[#121215] border border-zinc-800 p-3 rounded-2xl space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-zinc-300 uppercase">
                  Viagens Estimadas ({tipoCarga})
                </span>
                <span className="text-[11px] text-zinc-400">
                  {formatarMoeda(tarifaUnitarioCentavos)}/v
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 bg-zinc-900/90 border border-zinc-800 px-2.5 py-1.5 rounded-xl text-[11px]">
                <span className="text-amber-300 font-medium">
                  Estimativa: <strong className="font-mono">{estimativaFrete.resumo}</strong> ({formatarMoeda(estimativaFrete.valorEstimadoCentavos)})
                </span>
                {quantidadeViagens !== estimativaFrete.viagensSugeridas && (
                  <button
                    type="button"
                    onClick={() => {
                      dispararVibracao(25);
                      setQuantidadeViagens(estimativaFrete.viagensSugeridas);
                    }}
                    className="px-2 py-0.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 font-bold transition"
                  >
                    Aplicar {estimativaFrete.viagensSugeridas}v
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 bg-[#1c1c21] p-2 rounded-xl border border-zinc-700">
                <button
                  type="button"
                  disabled={quantidadeViagens <= 1}
                  onClick={() => {
                    dispararVibracao(35);
                    setQuantidadeViagens(v => Math.max(1, v - 1));
                  }}
                  className="w-12 h-12 flex items-center justify-center bg-zinc-800 hover:bg-zinc-700 text-amber-300 rounded-xl"
                >
                  <Minus className="w-5 h-5" />
                </button>

                <div className="text-center">
                  <div className="text-2xl font-black text-amber-400 font-mono">
                    {quantidadeViagens} VIAGENS
                  </div>
                  <div className="text-xs font-bold text-emerald-400 font-mono">
                    = {formatarMoeda(valorTotalPrevisto)}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    dispararVibracao(35);
                    setQuantidadeViagens(v => v + 1);
                  }}
                  className="w-12 h-12 flex items-center justify-center bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl"
                >
                  <Plus className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* ALERTA DE GEOFENCING E BANIMENTO AUTOMÁTICO */}
            <div className="bg-emerald-950/40 border border-emerald-800/50 p-3 rounded-2xl text-xs space-y-1">
              <div className="flex items-center justify-between font-bold text-emerald-300">
                <span>Clientes de Pipa Selecionados: {itensEntregas.filter(e => e.selecionado).length}</span>
                {totalForaPipa > 0 && (
                  <span className="text-amber-400 text-[11px]">
                    {totalForaPipa} fora / banido(s)
                  </span>
                )}
              </div>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Apenas entregas na vila de Pipa são computadas. <strong>Toque em um cliente para desmarcar:</strong> ele será automaticamente banido no banco para não entrar em nenhum mapa futuro.
              </p>
            </div>

            {/* ADICIONAR / CORRIGIR CLIENTE MANUALMENTE CASO O OCR TENHA FALHADO */}
            <div className="bg-[#121215] border border-zinc-800 p-3 rounded-2xl space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-zinc-300 uppercase tracking-wide flex items-center gap-1.5">
                  <UserPlus className="w-4 h-4 text-emerald-400" />
                  <span>Adicionar / Corrigir Cliente na Folha</span>
                </span>
                <span className="text-[10px] text-zinc-500">
                  Caso o OCR tenha pulado
                </span>
              </div>

              {sucessoAviso && (
                <div className="p-2 bg-emerald-950/70 border border-emerald-800 text-emerald-300 text-xs rounded-xl font-bold flex items-center gap-1.5">
                  <Check className="w-4 h-4 text-emerald-400" />
                  <span>{sucessoAviso}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <div className="sm:col-span-4">
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="Código (ex: 8834)"
                    value={novoCodigoManual}
                    onChange={e => handleMudarNovoCodigo(e.target.value)}
                    className="w-full bg-[#1c1c22] border border-[#2B2B30] focus:border-emerald-500 rounded-xl px-3 py-2.5 text-xs font-mono font-bold text-amber-400 placeholder-zinc-600 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-5">
                  <input
                    type="text"
                    placeholder="Nome do Estabelecimento"
                    value={novoNomeManual}
                    onChange={e => setNovoNomeManual(e.target.value)}
                    className="w-full bg-[#1c1c22] border border-[#2B2B30] focus:border-emerald-500 rounded-xl px-3 py-2.5 text-xs font-medium text-white placeholder-zinc-600 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-3 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      dispararVibracao(20);
                      setNovoTemRetornavel(!novoTemRetornavel);
                    }}
                    title="Alternar se tem vasilhame retornável"
                    className={`px-2.5 py-2.5 rounded-xl border text-xs font-bold transition flex items-center gap-1 ${
                      novoTemRetornavel
                        ? 'bg-amber-950/70 border-amber-600 text-amber-300'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-500'
                    }`}
                  >
                    <Beer className="w-3.5 h-3.5" />
                    <span>{novoTemRetornavel ? 'Grade' : 'Lata'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleAdicionarClienteManual}
                    className="flex-1 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold text-xs py-2.5 rounded-xl flex items-center justify-center gap-1 shadow-md transition active:scale-95"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Incluir</span>
                  </button>
                </div>
              </div>
            </div>

            {/* LISTA DE ENTREGAS COM TOGGLE MANUAL E BANIMENTO AUTOMÁTICO */}
            <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
              {itensEntregas.map((ent, idx) => (
                <div
                  key={`${ent.codigoCliente}-${idx}`}
                  onClick={() => handleToggleCliente(idx)}
                  className={`p-2.5 rounded-xl border text-xs cursor-pointer flex items-center justify-between gap-2 transition ${
                    ent.selecionado
                      ? 'bg-[#161619] border-emerald-700/60 text-white'
                      : 'bg-rose-950/20 border-rose-900/40 text-zinc-400 opacity-75'
                  }`}
                >
                  <div className="flex items-center gap-2 overflow-hidden flex-1">
                    <input
                      type="checkbox"
                      checked={ent.selecionado}
                      onChange={() => {}}
                      className="w-4 h-4 rounded text-emerald-600 bg-zinc-900 border-zinc-700 shrink-0"
                    />
                    <div className="truncate flex-1">
                      <div className="flex items-center gap-1.5 font-bold">
                        <span className="font-mono text-amber-400 bg-amber-950/50 border border-amber-800/40 px-1 py-0.5 rounded text-[10px]">
                          {ent.codigoCliente}
                        </span>
                        <span className="truncate">{ent.nomeCliente}</span>
                      </div>
                      <div className="text-[10px] text-zinc-400 truncate flex items-center gap-1">
                        <span>{ent.endereco} • {ent.bairro}</span>
                        {ent.temRetornavel && (
                          <span className="text-[9px] text-amber-400 font-bold bg-amber-950/60 px-1 rounded">RET</span>
                        )}
                      </div>
                      {!ent.selecionado && (
                        <div className="text-[10px] text-rose-400 font-semibold flex items-center gap-1 mt-0.5">
                          <Ban className="w-3 h-3 text-rose-400 shrink-0" />
                          <span>Marcado fora de Pipa (Banido de novos mapas)</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {ent.selecionado ? (
                      <span className="text-[10px] font-bold text-emerald-400 bg-emerald-950/80 border border-emerald-700/60 px-2 py-0.5 rounded-md">
                        PIPA
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold text-rose-300 bg-rose-950/90 border border-rose-700 px-2 py-0.5 rounded-md flex items-center gap-1">
                        <Ban className="w-3 h-3 text-rose-400" />
                        <span>FORA / BANIDO</span>
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={e => handleRemoverItemEntrega(idx, e)}
                      title="Remover cliente da lista"
                      className="p-1 text-zinc-500 hover:text-rose-400 active:text-rose-500 rounded transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* RODAPÉ DO MODAL (AÇÃO TÁTIL min-h-[56px]) */}
        <div className="bg-[#202025] p-3 border-t border-[#2B2B30]">
          {etapa === 'captura' ? (
            <button
              type="button"
              disabled={fotosBase64.length === 0 || isProcessando}
              onClick={handleProcessarOCR}
              className="w-full min-h-[56px] bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-40 text-white font-black text-sm rounded-2xl flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/40 transition"
            >
              {isProcessando ? (
                <>
                  <Sparkles className="w-5 h-5 text-amber-300 animate-spin" />
                  <span>
                    LENDO IA ({Math.round(progressoOcr)}% • {segundosDecorridos}s)...
                  </span>
                </>
              ) : (
                <>
                  <Check className="w-5 h-5 text-amber-300 stroke-[3]" />
                  <span>
                    {fotosBase64.length === 0
                      ? 'AGUARDANDO FOTOGRAFAR FOLHA 1'
                      : `CONCLUÍDO (${fotosBase64.length} FOLHA${fotosBase64.length > 1 ? 'S' : ''}) — PROCESSAR MAPA`}
                  </span>
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              disabled={isProcessando}
              onClick={handleSalvarNoCaderno}
              className="w-full min-h-[56px] bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-40 text-white font-black text-sm rounded-2xl flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/40 transition"
            >
              <Check className="w-5 h-5" />
              <span>SALVAR NO CADERNO ({quantidadeViagens}V • {formatarMoeda(valorTotalPrevisto)})</span>
            </button>
          )}
        </div>
      </div>

      {cameraFlashAberto && (
        <CameraComFlashModal
          titulo={`Fotografar Folha ${fotosBase64.length + 1}`}
          aoFechar={() => setCameraFlashAberto(false)}
          aoCapturar={imgBase64 => {
            setCameraFlashAberto(false);
            setErro(null);
            setFotosBase64(prev => [...prev, imgBase64].slice(0, 10));
          }}
        />
      )}
    </div>
  );
}
