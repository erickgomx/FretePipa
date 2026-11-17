'use client';

import React, { useState, useRef } from 'react';
import { MapaEntrega, formatarMoeda, Quinzena } from '@/types/domain';
import { db } from '@/db/localDb';
import { comprimirImagem } from '@/components/ScannerPromaxModal';
import { CameraComFlashModal } from '@/components/CameraComFlashModal';
import {
  gerarTextoContestacaoMapa,
  gerarTextoMapaFaltanteFadel,
  gerarTextoResultadoConferencia,
  copiarParaAreaDeTransferencia,
  abrirNoWhatsApp,
  DadosConferenciaExportacao,
} from '@/services/whatsappExporter';
import { gerarRelatorioConferenciaPDF } from '@/services/relatorioPdfService';
import {
  X,
  CheckCircle2,
  AlertTriangle,
  Send,
  Copy,
  Check,
  ShieldAlert,
  ArrowRight,
  Camera,
  Image as ImageIcon,
  Sparkles,
  FileSpreadsheet,
  Plus,
  HelpCircle,
  Filter,
  Printer,
  FileText,
  Share2,
} from 'lucide-react';

interface AuditoriaConferenciaModalProps {
  quinzena: Quinzena;
  mapas: MapaEntrega[];
  mapaPreSelecionado?: MapaEntrega | null;
  aoFechar: () => void;
}

interface ConferenciaMapa {
  conferido: boolean;
  presenteNaFadel: boolean;
  viagensFadel: number;
}

interface MapaExtraFadel {
  numeroMapa: string;
  quantidadeViagens: number;
  data?: string;
  motorista?: string;
}

export function AuditoriaConferenciaModal({
  quinzena,
  mapas,
  mapaPreSelecionado,
  aoFechar,
}: AuditoriaConferenciaModalProps) {
  // Estado local de conferência por mapa
  const [conferencias, setConferencias] = useState<Record<string, ConferenciaMapa>>(() => {
    const inicial: Record<string, ConferenciaMapa> = {};
    mapas.forEach(m => {
      inicial[m.id] = {
        conferido: false,
        presenteNaFadel: true,
        viagensFadel: m.quantidadeViagens,
      };
    });
    return inicial;
  });

  const [copiadoId, setCopiadoId] = useState<string | null>(null);
  const [copiadoRelatorio, setCopiadoRelatorio] = useState<boolean>(false);

  // Estados da conferência inteligente por foto da Planilha Fadel
  const [isLendoPlanilha, setIsLendoPlanilha] = useState<boolean>(false);
  const [segundosLendoPlanilha, setSegundosLendoPlanilha] = useState<number>(0);
  const [progressoLendoPlanilha, setProgressoLendoPlanilha] = useState<number>(10);
  const [statusLendoPlanilha, setStatusLendoPlanilha] = useState<string>('Iniciando...');
  const [sucessoConferenciaMsg, setSucessoConferenciaMsg] = useState<string | null>(null);
  const [erroConferencia, setErroConferencia] = useState<string | null>(null);
  const [foiAuditadoComIa, setFoiAuditadoComIa] = useState<boolean>(false);
  const [totalDeclaradoFadel, setTotalDeclaradoFadel] = useState<number | null>(null);
  const [mapasExtrasFadel, setMapasExtrasFadel] = useState<MapaExtraFadel[]>([]);
  const [filtroVisual, setFiltroVisual] = useState<'todos' | 'problemas' | 'faltando' | 'conferidos'>('todos');
  const [cameraFlashAberto, setCameraFlashAberto] = useState<boolean>(false);

  const fadelCameraInputRef = useRef<HTMLInputElement>(null);
  const fadelGaleriaInputRef = useRef<HTMLInputElement>(null);

  const dispararVibracao = (duracao: number = 30) => {
    if (typeof window !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(duracao);
    }
  };

  /**
   * Processa a foto recebida da Planilha da Fadel (Câmera com Flash ou Galeria/WhatsApp)
   */
  const processarFotoBase64Fadel = async (fotoBase64: string) => {
    dispararVibracao(40);
    setIsLendoPlanilha(true);
    setErroConferencia(null);
    setSucessoConferenciaMsg(null);
    setSegundosLendoPlanilha(0);
    setProgressoLendoPlanilha(15);
    setStatusLendoPlanilha('Compactando foto da planilha...');

    const timer = setInterval(() => {
      setSegundosLendoPlanilha(prev => {
        const novo = prev + 1;
        if (novo < 3) {
          setStatusLendoPlanilha('Compactando foto da planilha...');
          setProgressoLendoPlanilha(Math.min(30, 15 + novo * 5));
        } else if (novo < 7) {
          setStatusLendoPlanilha('Transmitindo para a IA de Visão...');
          setProgressoLendoPlanilha(Math.min(60, 30 + (novo - 3) * 7));
        } else {
          setStatusLendoPlanilha('Auditando mapas, viagens e total geral da Fadel...');
          setProgressoLendoPlanilha(prevProg => Math.min(95, prevProg + 1));
        }
        return novo;
      });
    }, 1000);

    try {
      const pinCfg = await db.configuracoes.get('appPin');
      const pin = pinCfg?.valor as string | undefined;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 120000); // 120s estendidos para relatórios densos

      const res = await fetch('/api/ocr-conferencia-fadel', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(pin ? { 'x-app-pin': pin } : {}),
        },
        body: JSON.stringify({ imagensBase64: [fotoBase64] }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      let json: any = null;
      try {
        const textResp = await res.text();
        json = JSON.parse(textResp);
      } catch {
        throw new Error(
          res.status === 504
            ? 'O servidor atingiu o tempo limite. Tente tirar uma foto mais nítida e próxima da tabela.'
            : `Erro no servidor (${res.status}). Tente novamente.`
        );
      }

      if (!res.ok || !json?.sucesso) {
        throw new Error(json?.erro || `Falha na leitura automática (${res.status}).`);
      }

      const linhas = json.dados?.linhas || [];
      if (linhas.length === 0) {
        throw new Error('Nenhuma linha de mapa identificada na foto enviada. Verifique o enquadramento.');
      }

      // 1. Extrai o total geral declarado no rodapé/cabeçalho da planilha se lido
      const totalDeclarado = typeof json.dados?.totalViagensPlanilha === 'number'
        ? json.dados.totalViagensPlanilha
        : (typeof json.dados?.totalViagensGeral === 'number' ? json.dados.totalViagensGeral : null);
      setTotalDeclaradoFadel(totalDeclarado);

      // 2. Agrupa e consolida linhas da Fadel por número (somente dígitos)
      const fadelMapasConsolidados = new Map<string, { quantidadeViagens: number; data?: string; motorista?: string; numeroOriginal: string }>();
      for (const linha of linhas) {
        const digitos = String(linha.numeroMapa || '').replace(/\D/g, '');
        if (!digitos) continue;
        const viagens = Math.max(0, parseInt(String(linha.quantidadeViagens), 10) || 0);
        const existente = fadelMapasConsolidados.get(digitos);
        if (existente) {
          existente.quantidadeViagens += viagens;
        } else {
          fadelMapasConsolidados.set(digitos, {
            quantidadeViagens: viagens,
            data: linha.data,
            motorista: linha.motorista,
            numeroOriginal: String(linha.numeroMapa),
          });
        }
      }

      // 3. Cruza com os mapas do nosso App:
      const mapasUsadosFadel = new Set<string>();
      let conferidosExatos = 0;
      let divergentesCount = 0;
      let faltouFadelCount = 0;

      const novoConferencias: Record<string, ConferenciaMapa> = {};

      mapas.forEach(mapa => {
        const digitosMapa = mapa.numeroMapa.replace(/\D/g, '');
        // Procura correspondência por dígitos exatos ou contenção limpa
        let fadelItem = fadelMapasConsolidados.get(digitosMapa);
        let digitoEncontrado = digitosMapa;

        if (!fadelItem) {
          // Fallback de busca se houver zeros à esquerda
          for (const [key, val] of fadelMapasConsolidados.entries()) {
            if (key === digitosMapa || key.endsWith(digitosMapa) || digitosMapa.endsWith(key)) {
              fadelItem = val;
              digitoEncontrado = key;
              break;
            }
          }
        }

        if (fadelItem) {
          mapasUsadosFadel.add(digitoEncontrado);
          const confExato = fadelItem.quantidadeViagens === mapa.quantidadeViagens;
          if (confExato) {
            conferidosExatos++;
          } else {
            divergentesCount++;
          }
          novoConferencias[mapa.id] = {
            conferido: confExato,
            presenteNaFadel: true,
            viagensFadel: fadelItem.quantidadeViagens,
          };
        } else {
          // O MAPA DO APP NÃO CONSTA NA PLANILHA DA FADEL!
          faltouFadelCount++;
          novoConferencias[mapa.id] = {
            conferido: false,
            presenteNaFadel: false,
            viagensFadel: 0, // Fadel não contabilizou nenhuma viagem
          };
        }
      });

      // 4. Mapas que a Fadel listou mas NÃO estão cadastrados no App
      const extras: MapaExtraFadel[] = [];
      fadelMapasConsolidados.forEach((val, digitos) => {
        if (!mapasUsadosFadel.has(digitos)) {
          extras.push({
            numeroMapa: val.numeroOriginal || digitos,
            quantidadeViagens: val.quantidadeViagens,
            data: val.data,
            motorista: val.motorista,
          });
        }
      });

      setConferencias(novoConferencias);
      setMapasExtrasFadel(extras);
      setFoiAuditadoComIa(true);

      setProgressoLendoPlanilha(100);
      setStatusLendoPlanilha('Concluído!');

      const totalProblemas = divergentesCount + faltouFadelCount;
      if (totalProblemas > 0) {
        setSucessoConferenciaMsg(
          `Conferência realizada! ${conferidosExatos} mapas batem 100%, ${divergentesCount} com divergência e ${faltouFadelCount} faltando na planilha da Fadel.`
        );
      } else {
        setSucessoConferenciaMsg(
          `Perfeito! Todos os ${mapas.length} mapas foram localizados e estão 100% conciliados com a Fadel!`
        );
      }
    } catch (err: any) {
      console.error('Erro ao ler planilha Fadel:', err);
      if (err.name === 'AbortError' || String(err?.message || '').toLowerCase().includes('aborted')) {
        setErroConferencia('O tempo de conexão com a IA excedeu o limite. A internet pode ter oscilado ou a imagem é muito densa. Tente novamente ou aproxime a câmera.');
      } else {
        setErroConferencia(err.message || 'Falha ao processar foto da planilha Fadel.');
      }
    } finally {
      clearInterval(timer);
      setIsLendoPlanilha(false);
      if (fadelCameraInputRef.current) fadelCameraInputRef.current.value = '';
      if (fadelGaleriaInputRef.current) fadelGaleriaInputRef.current.value = '';
    }
  };

  const handleFotoPlanilhaFadel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    try {
      const fotoBase64 = await comprimirImagem(files[0]);
      await processarFotoBase64Fadel(fotoBase64);
    } catch (err: any) {
      setErroConferencia(err?.message || 'Falha ao ler imagem selecionada.');
    }
  };

  const handleToggleConferido = (mapaId: string) => {
    dispararVibracao(25);
    setConferencias(prev => ({
      ...prev,
      [mapaId]: {
        ...prev[mapaId],
        conferido: !prev[mapaId]?.conferido,
      },
    }));
  };

  const handleAlterarViagensFadel = (mapaId: string, valorStr: string) => {
    const num = parseInt(valorStr, 10);
    setConferencias(prev => ({
      ...prev,
      [mapaId]: {
        ...prev[mapaId],
        presenteNaFadel: true,
        viagensFadel: isNaN(num) ? 0 : num,
        conferido: (isNaN(num) ? 0 : num) === mapas.find(m => m.id === mapaId)?.quantidadeViagens,
      },
    }));
  };

  const handleCopiarContestacao = async (mapa: MapaEntrega, fadelViagens: number, faltou: boolean) => {
    dispararVibracao(40);
    const texto = faltou
      ? gerarTextoMapaFaltanteFadel(mapa)
      : gerarTextoContestacaoMapa(mapa, fadelViagens);
    const sucesso = await copiarParaAreaDeTransferencia(texto);
    if (sucesso) {
      setCopiadoId(mapa.id);
      setTimeout(() => setCopiadoId(null), 2500);
    }
  };

  const handleEnviarWhatsAppContestacao = (mapa: MapaEntrega, fadelViagens: number, faltou: boolean) => {
    dispararVibracao(40);
    const texto = faltou
      ? gerarTextoMapaFaltanteFadel(mapa)
      : gerarTextoContestacaoMapa(mapa, fadelViagens);
    abrirNoWhatsApp(texto);
  };

  // Cálculos consolidados da auditoria
  const totalViagensReal = mapas.reduce((acc, m) => acc + m.quantidadeViagens, 0);

  // Soma das viagens dos mapas auditados
  const somaViagensFadelMapeadas = mapas.reduce((acc, m) => {
    const info = conferencias[m.id];
    return acc + (info ? info.viagensFadel : 0);
  }, 0);
  const somaExtras = mapasExtrasFadel.reduce((acc, m) => acc + m.quantidadeViagens, 0);
  const totalCalculadoFadel = somaViagensFadelMapeadas + somaExtras;

  // Se a IA leu o total geral declarado do rodapé da planilha (ex: 121), utiliza ele
  const totalViagensFadel = totalDeclaradoFadel !== null ? totalDeclaradoFadel : totalCalculadoFadel;

  // Diferença: positiva (+) se a Fadel pagou a mais, negativa (-) se a Fadel pagou a menos
  const diferencaViagens = totalViagensFadel - totalViagensReal;
  const diferencaCentavos = diferencaViagens * 5250;

  // Contagens para os filtros
  const qtdFaltandoNaFadel = mapas.filter(m => conferencias[m.id] && !conferencias[m.id].presenteNaFadel).length;
  const qtdDivergentes = mapas.filter(
    m => conferencias[m.id]?.presenteNaFadel && conferencias[m.id].viagensFadel !== m.quantidadeViagens
  ).length;
  const qtdConferidos = mapas.filter(
    m => conferencias[m.id]?.presenteNaFadel && conferencias[m.id].viagensFadel === m.quantidadeViagens
  ).length;
  const qtdProblemas = qtdFaltandoNaFadel + qtdDivergentes;

  // Mapas filtrados pela aba selecionada
  const mapasFiltrados = mapas.filter(m => {
    const conf = conferencias[m.id];
    if (!conf) return true;
    if (filtroVisual === 'problemas') {
      return !conf.presenteNaFadel || conf.viagensFadel !== m.quantidadeViagens;
    }
    if (filtroVisual === 'faltando') {
      return !conf.presenteNaFadel;
    }
    if (filtroVisual === 'conferidos') {
      return conf.presenteNaFadel && conf.viagensFadel === m.quantidadeViagens;
    }
    return true;
  });

  // Compila os dados estruturados da auditoria para gerar o relatório (WhatsApp ou PDF)
  const compilarDadosExportacao = (): DadosConferenciaExportacao => {
    const mapasFaltantes: DadosConferenciaExportacao['mapasFaltantes'] = [];
    const mapasDivergentes: DadosConferenciaExportacao['mapasDivergentes'] = [];
    const mapasConciliados: DadosConferenciaExportacao['mapasConciliados'] = [];

    mapas.forEach(mapa => {
      const conf = conferencias[mapa.id] || {
        conferido: false,
        presenteNaFadel: true,
        viagensFadel: mapa.quantidadeViagens,
      };

      if (!conf.presenteNaFadel) {
        mapasFaltantes.push({
          mapa,
          viagensApp: mapa.quantidadeViagens,
        });
      } else if (conf.viagensFadel !== mapa.quantidadeViagens) {
        mapasDivergentes.push({
          mapa,
          viagensApp: mapa.quantidadeViagens,
          viagensFadel: conf.viagensFadel,
          diferenca: conf.viagensFadel - mapa.quantidadeViagens,
        });
      } else {
        mapasConciliados.push({
          mapa,
          viagens: mapa.quantidadeViagens,
        });
      }
    });

    return {
      quinzena,
      totalViagensReal,
      totalViagensFadel,
      diferencaViagens,
      diferencaCentavos,
      mapasFaltantes,
      mapasDivergentes,
      mapasExtrasFadel,
      mapasConciliados,
    };
  };

  const handleExportarWhatsApp = () => {
    dispararVibracao(40);
    const dados = compilarDadosExportacao();
    const texto = gerarTextoResultadoConferencia(dados);
    abrirNoWhatsApp(texto);
  };

  const handleCopiarWhatsApp = async () => {
    dispararVibracao(40);
    const dados = compilarDadosExportacao();
    const texto = gerarTextoResultadoConferencia(dados);
    const copiou = await copiarParaAreaDeTransferencia(texto);
    if (copiou) {
      setCopiadoRelatorio(true);
      setTimeout(() => setCopiadoRelatorio(false), 2500);
    }
  };

  const handleExportarPdf = () => {
    dispararVibracao(40);
    const dados = compilarDadosExportacao();
    gerarRelatorioConferenciaPDF(dados);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-[#141417] border border-zinc-800 w-full max-w-lg sm:max-w-2xl rounded-t-3xl sm:rounded-2xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden">
        {/* CABEÇALHO */}
        <div className="px-4 py-3.5 border-b border-zinc-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-white">Conferência de Planilha Fadel</h2>
            <p className="text-xs text-zinc-400">{quinzena.titulo}</p>
          </div>

          <button
            type="button"
            onClick={aoFechar}
            className="p-1.5 text-zinc-400 hover:text-white bg-zinc-800/80 rounded-lg transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* SEÇÃO IA: CONFERÊNCIA AUTOMÁTICA POR FOTO DA PLANILHA FADEL */}
        <div className="bg-[#101013] border-b border-zinc-800 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <span>Conferir com Foto da Planilha (IA)</span>
            </span>
          </div>

          <input
            ref={fadelCameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFotoPlanilhaFadel}
            className="hidden"
          />
          <input
            ref={fadelGaleriaInputRef}
            type="file"
            accept="image/*"
            onChange={handleFotoPlanilhaFadel}
            className="hidden"
          />

          {isLendoPlanilha ? (
            <div className="bg-[#141417] border border-amber-500/40 rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400 animate-spin" />
                  <span>{statusLendoPlanilha}</span>
                </span>
                <span className="font-mono font-bold text-amber-400">{segundosLendoPlanilha}s</span>
              </div>
              <div className="w-full bg-zinc-900 h-1.5 rounded-full overflow-hidden">
                <div
                  className="bg-emerald-500 h-full rounded-full transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(10, progressoLendoPlanilha))}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  dispararVibracao(30);
                  setCameraFlashAberto(true);
                }}
                className="py-2.5 px-3 bg-amber-500 hover:bg-amber-400 text-black rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition"
              >
                <Camera className="w-4 h-4" />
                <span>Câmera</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  dispararVibracao(30);
                  fadelGaleriaInputRef.current?.click();
                }}
                className="py-2.5 px-3 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 rounded-xl text-xs font-semibold text-zinc-200 flex items-center justify-center gap-1.5 transition"
              >
                <ImageIcon className="w-4 h-4 text-emerald-400" />
                <span>Galeria / WhatsApp</span>
              </button>
            </div>
          )}

          {sucessoConferenciaMsg && (
            <div className="p-2.5 bg-emerald-950/60 border border-emerald-800 rounded-xl text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{sucessoConferenciaMsg}</span>
            </div>
          )}

          {erroConferencia && (
            <div className="p-2.5 bg-rose-950/60 border border-rose-800 rounded-xl text-xs text-rose-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{erroConferencia}</span>
            </div>
          )}
        </div>

        {/* RESUMO DE AUDITORIA COMPARATIVO (CONFERÊNCIA OFICIAL) */}
        <div className="bg-[#121215] p-3.5 border-b border-[#27272A] space-y-2.5">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="bg-zinc-900/80 border border-zinc-800 p-2 rounded-xl">
              <span className="block text-[10px] text-zinc-400 font-bold uppercase">Real (App)</span>
              <span className="text-base font-black text-emerald-400 font-mono">
                {totalViagensReal} v
              </span>
              <span className="block text-[10px] text-zinc-500 font-mono">{formatarMoeda(totalViagensReal * 5250)}</span>
            </div>

            <div className="bg-zinc-900/80 border border-zinc-800 p-2 rounded-xl">
              <span className="block text-[10px] text-zinc-400 font-bold uppercase">Planilha Fadel</span>
              <span className="text-base font-black text-white font-mono">
                {totalViagensFadel} v
              </span>
              <span className="block text-[10px] text-zinc-500 font-mono">{formatarMoeda(totalViagensFadel * 5250)}</span>
            </div>

            <div
              className={`border p-2 rounded-xl ${
                diferencaViagens < 0
                  ? 'bg-rose-950/50 border-rose-700 text-rose-300'
                  : diferencaViagens > 0
                  ? 'bg-blue-950/50 border-blue-700 text-blue-300'
                  : 'bg-emerald-950/40 border-emerald-800 text-emerald-300'
              }`}
            >
              <span className="block text-[10px] font-bold uppercase">Divergência</span>
              <span className="text-base font-black font-mono">
                {diferencaViagens === 0 ? 'OK' : diferencaViagens > 0 ? `+${diferencaViagens} v` : `${diferencaViagens} v`}
              </span>
              <span className="block text-[10px] font-mono">
                {diferencaViagens === 0 ? '0,00' : formatarMoeda(Math.abs(diferencaCentavos))}
              </span>
            </div>
          </div>

          {/* Destaque das divergências / mapas faltantes */}
          {diferencaViagens < 0 && (
            <div className="bg-rose-950/40 border border-rose-800/80 p-2.5 rounded-xl text-xs text-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="font-bold block text-rose-300">
                  Divergência: Fadel pagou {Math.abs(diferencaViagens)} viagens a menos ({formatarMoeda(Math.abs(diferencaCentavos))})
                </span>
                <span className="text-[11px] text-rose-200/90 block">
                  {qtdFaltandoNaFadel > 0 && `${qtdFaltandoNaFadel} mapa(s) faltaram na planilha. `}
                  {qtdDivergentes > 0 && `${qtdDivergentes} mapa(s) com quantidade alterada. `}
                  Use os botões de contestação abaixo para enviar ao encarregado.
                </span>
              </div>
            </div>
          )}

          {diferencaViagens > 0 && (
            <div className="bg-blue-950/40 border border-blue-800/80 p-2.5 rounded-xl text-xs text-blue-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0" />
              <span>
                A Fadel lançou <strong>+{diferencaViagens} viagens a mais</strong> que o App ({formatarMoeda(diferencaCentavos)}).
              </span>
            </div>
          )}

          {/* BARRA DE EXPORTAÇÃO DA CONFERÊNCIA (WHATSAPP & PDF) */}
          <div className="bg-[#18181D] border border-zinc-800/90 rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2 shadow-sm">
            <div className="flex items-center gap-1.5 text-xs text-zinc-300 font-bold">
              <FileText className="w-4 h-4 text-emerald-400" />
              <span>Exportar Laudo:</span>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={handleExportarWhatsApp}
                className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 transition shadow-sm"
                title="Abrir WhatsApp com o relatório completo de conferência"
              >
                <Send className="w-3.5 h-3.5" />
                <span>WhatsApp</span>
              </button>

              <button
                type="button"
                onClick={handleExportarPdf}
                className="px-2.5 py-1.5 bg-rose-700 hover:bg-rose-600 active:bg-rose-800 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 transition shadow-sm"
                title="Imprimir ou Salvar Relatório em PDF"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Salvar em PDF</span>
              </button>

              <button
                type="button"
                onClick={handleCopiarWhatsApp}
                className="px-2.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 active:bg-zinc-600 border border-zinc-700 text-zinc-200 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition"
                title="Copiar texto da conferência para área de transferência"
              >
                {copiadoRelatorio ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-400 font-bold">Copiado!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-zinc-400" />
                    <span>Copiar</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* ABAS DE FILTRO RÁPIDO */}
          <div className="flex items-center gap-1.5 overflow-x-auto pt-1 no-scrollbar text-xs">
            <button
              type="button"
              onClick={() => setFiltroVisual('todos')}
              className={`px-3 py-1.5 rounded-lg font-bold shrink-0 transition ${
                filtroVisual === 'todos'
                  ? 'bg-zinc-200 text-black'
                  : 'bg-zinc-800 text-zinc-400 hover:text-white'
              }`}
            >
              Todos ({mapas.length})
            </button>

            <button
              type="button"
              onClick={() => setFiltroVisual('problemas')}
              className={`px-3 py-1.5 rounded-lg font-bold shrink-0 transition flex items-center gap-1 ${
                filtroVisual === 'problemas'
                  ? 'bg-rose-600 text-white'
                  : qtdProblemas > 0
                  ? 'bg-rose-950/60 border border-rose-800 text-rose-300 hover:bg-rose-900/60'
                  : 'bg-zinc-800 text-zinc-400 hover:text-white'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Divergentes / Faltando ({qtdProblemas})</span>
            </button>

            {qtdFaltandoNaFadel > 0 && (
              <button
                type="button"
                onClick={() => setFiltroVisual('faltando')}
                className={`px-3 py-1.5 rounded-lg font-bold shrink-0 transition ${
                  filtroVisual === 'faltando'
                    ? 'bg-amber-600 text-black'
                    : 'bg-amber-950/60 border border-amber-800 text-amber-300 hover:bg-amber-900/60'
                }`}
              >
                Faltou na Fadel ({qtdFaltandoNaFadel})
              </button>
            )}

            <button
              type="button"
              onClick={() => setFiltroVisual('conferidos')}
              className={`px-3 py-1.5 rounded-lg font-bold shrink-0 transition ${
                filtroVisual === 'conferidos'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-zinc-800 text-zinc-400 hover:text-white'
              }`}
            >
              Conferidos 100% ({qtdConferidos})
            </button>
          </div>
        </div>

        {/* LISTA DE MAPAS PARA CONFERÊNCIA */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {/* AVISO DE MAPAS EXTRAS NA PLANILHA FADEL */}
          {mapasExtrasFadel.length > 0 && (
            <div className="bg-[#121215] border border-blue-900/80 rounded-2xl p-3 space-y-2 animate-in fade-in">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-blue-300 flex items-center gap-1.5">
                  <FileSpreadsheet className="w-4 h-4 text-blue-400" />
                  <span>Mapas na Planilha Fadel não encontrados no App ({mapasExtrasFadel.length})</span>
                </span>
                <span className="text-[10px] bg-blue-950 text-blue-300 border border-blue-800 px-2 py-0.5 rounded-md font-mono">
                  {somaExtras} viagens
                </span>
              </div>
              <div className="space-y-1.5">
                {mapasExtrasFadel.map((extra, idx) => (
                  <div
                    key={idx}
                    className="p-2 bg-[#18181D] border border-zinc-800 rounded-xl flex items-center justify-between text-xs"
                  >
                    <div>
                      <span className="font-bold text-white">MAPA {extra.numeroMapa}</span>
                      <span className="text-[11px] text-zinc-400 ml-2">
                        {extra.motorista || 'Motorista'} {extra.data ? `• ${extra.data}` : ''}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-blue-400 bg-blue-950/80 px-2 py-0.5 rounded-lg border border-blue-800">
                      +{extra.quantidadeViagens} viagens
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {mapasFiltrados.length === 0 ? (
            <div className="py-12 text-center text-zinc-500 text-xs">
              Nenhum mapa encontrado neste filtro.
            </div>
          ) : (
            mapasFiltrados.map(mapa => {
              const conf = conferencias[mapa.id] || {
                conferido: false,
                presenteNaFadel: true,
                viagensFadel: mapa.quantidadeViagens,
              };

              const faltouNaFadel = !conf.presenteNaFadel;
              const diferencaMapa = conf.viagensFadel - mapa.quantidadeViagens;
              const temDivergencia = diferencaMapa !== 0 || faltouNaFadel;
              const ehPreSelecionado = mapaPreSelecionado?.id === mapa.id;

              return (
                <div
                  key={mapa.id}
                  className={`p-3 rounded-2xl border transition ${
                    faltouNaFadel
                      ? 'bg-rose-950/30 border-rose-700 shadow-sm shadow-rose-950/50'
                      : temDivergencia
                      ? diferencaMapa < 0
                        ? 'bg-rose-950/20 border-rose-800/80'
                        : 'bg-blue-950/20 border-blue-800/80'
                      : conf.conferido
                      ? 'bg-emerald-950/20 border-emerald-800/60'
                      : ehPreSelecionado
                      ? 'bg-zinc-800/60 border-amber-500'
                      : 'bg-[#151518] border-zinc-800'
                  }`}
                >
                  {/* Linha Topo: Checkbox + Identificação + Badges */}
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={conf.conferido}
                        onChange={() => handleToggleConferido(mapa.id)}
                        className="w-5 h-5 rounded text-emerald-600 bg-zinc-900 border-zinc-700 focus:ring-emerald-500"
                      />
                      <div>
                        <span className="text-sm font-black text-white">MAPA {mapa.numeroMapa}</span>
                        <span className="text-xs text-zinc-400 ml-2">
                          {mapa.motorista} • {mapa.dataOperacao}
                        </span>
                      </div>
                    </label>

                    {faltouNaFadel ? (
                      <span className="text-[11px] font-black text-rose-300 bg-rose-950 border border-rose-700 px-2 py-0.5 rounded-lg flex items-center gap-1 shadow-sm">
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                        <span>FALTOU NA FADEL (-{mapa.quantidadeViagens}v)</span>
                      </span>
                    ) : temDivergencia ? (
                      diferencaMapa < 0 ? (
                        <span className="text-[11px] font-bold text-rose-400 bg-rose-950/80 border border-rose-800 px-2 py-0.5 rounded-lg flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" />
                          <span>Divergente ({diferencaMapa}v)</span>
                        </span>
                      ) : (
                        <span className="text-[11px] font-bold text-blue-300 bg-blue-950/80 border border-blue-800 px-2 py-0.5 rounded-lg flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 text-blue-400" />
                          <span>Fadel +{diferencaMapa}v</span>
                        </span>
                      )
                    ) : conf.conferido ? (
                      <span className="text-[11px] font-bold text-emerald-400 bg-emerald-950/60 border border-emerald-800 px-2 py-0.5 rounded-lg flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Conferido</span>
                      </span>
                    ) : null}
                  </div>

                  {/* Alerta de mapa faltante na planilha */}
                  {faltouNaFadel && (
                    <div className="mb-2 p-2 bg-rose-950/60 border border-rose-800 rounded-xl text-[11px] text-rose-200">
                      🚨 <strong>Atenção:</strong> Este mapa foi realizado no transbordo mas <strong>NÃO CONSTA</strong> na planilha de fechamento da Fadel.
                    </div>
                  )}

                  {/* Linha Comparativa: Viagens Reais vs Viagens Fadel */}
                  <div className="grid grid-cols-2 gap-2 bg-[#101013] p-2.5 rounded-xl border border-zinc-800 text-xs">
                    <div>
                      <span className="block text-[10px] text-zinc-500 uppercase font-semibold">
                        Real Realizado (App)
                      </span>
                      <span className="font-bold text-emerald-400 text-sm font-mono">
                        {mapa.quantidadeViagens} viagens ({formatarMoeda(mapa.valorTotalCentavos)})
                      </span>
                    </div>

                    <div>
                      <label className="block text-[10px] text-zinc-400 uppercase font-semibold mb-0.5">
                        Na Planilha Fadel:
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={50}
                        value={conf.viagensFadel}
                        onChange={e => handleAlterarViagensFadel(mapa.id, e.target.value)}
                        className={`w-full bg-[#18181B] border rounded-lg px-2 py-1 text-sm font-mono font-bold focus:outline-none ${
                          faltouNaFadel
                            ? 'border-rose-700 text-rose-400'
                            : temDivergencia
                            ? 'border-amber-500 text-amber-300'
                            : 'border-zinc-700 text-white focus:border-amber-400'
                        }`}
                      />
                    </div>
                  </div>

                  {/* Lista dos clientes auditados */}
                  <div className="mt-2 text-[11px] text-zinc-400">
                    <span className="font-medium text-zinc-300">
                      {mapa.codigosClientes?.length || 0} clientes atendidos:{' '}
                    </span>
                    <span className="font-mono text-zinc-400">
                      {mapa.codigosClientes?.join(', ') || 'Nenhum'}
                    </span>
                  </div>

                  {/* Botões de Ação para Contestação */}
                  {temDivergencia && (
                    <div className="mt-2.5 pt-2 border-t border-rose-900/40 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleEnviarWhatsAppContestacao(mapa, conf.viagensFadel, faltouNaFadel)}
                        className={`flex-1 min-h-[42px] text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition ${
                          faltouNaFadel
                            ? 'bg-rose-600 hover:bg-rose-500 active:bg-rose-700'
                            : 'bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700'
                        }`}
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>
                          {faltouNaFadel ? 'Cobrar Mapa Faltante no WhatsApp' : 'Contestar Divergência no WhatsApp'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopiarContestacao(mapa, conf.viagensFadel, faltouNaFadel)}
                        className="px-3 min-h-[42px] bg-zinc-800 hover:bg-zinc-700 active:bg-zinc-600 text-zinc-200 text-xs font-bold rounded-xl flex items-center justify-center gap-1 transition"
                      >
                        {copiadoId === mapa.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span className="text-emerald-400">Copiado!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copiar</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* RODAPÉ DO MODAL COM EXPORTAÇÃO E FECHAMENTO */}
        <div className="bg-[#18181C] p-3 border-t border-[#27272A] flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportarWhatsApp}
            className="flex-1 min-h-[46px] bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition shadow-sm"
          >
            <Send className="w-4 h-4" />
            <span>WhatsApp</span>
          </button>

          <button
            type="button"
            onClick={handleExportarPdf}
            className="flex-1 min-h-[46px] bg-zinc-800 hover:bg-zinc-700 active:bg-zinc-600 border border-zinc-700 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition shadow-sm"
          >
            <Printer className="w-4 h-4 text-rose-400" />
            <span>Salvar PDF</span>
          </button>

          <button
            type="button"
            onClick={aoFechar}
            className="px-4 min-h-[46px] bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-bold text-xs rounded-xl transition border border-zinc-800"
          >
            Concluir
          </button>
        </div>
      </div>

      {cameraFlashAberto && (
        <CameraComFlashModal
          titulo="Fotografar Planilha Fadel"
          aoFechar={() => setCameraFlashAberto(false)}
          aoCapturar={imgBase64 => {
            setCameraFlashAberto(false);
            processarFotoBase64Fadel(imgBase64);
          }}
        />
      )}
    </div>
  );
}
