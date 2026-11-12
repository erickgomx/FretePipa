'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/localDb';
import { MapaEntrega, formatarMoeda } from '@/types/domain';
import { formatarDataISO, recalcularTodasQuinzenas } from '@/services/mapaService';
import { MapaCardCaderno } from '@/components/MapaCardCaderno';
import { FormularioMapaModal } from '@/components/FormularioMapaModal';
import { ScannerPromaxModal, comprimirImagem } from '@/components/ScannerPromaxModal';
import { RelatorioDiaModal } from '@/components/RelatorioDiaModal';
import {
  Plus,
  BookOpen,
  CalendarDays,
  TrendingUp,
  Truck,
  Sparkles,
  Camera,
  Share2,
  Image as ImageIcon,
  Upload,
} from 'lucide-react';

interface GrupoDia {
  dataIso: string;
  dataFormatada: string;
  isHoje: boolean;
  totalCaminhoes: number;
  totalViagens: number;
  totalCentavos: number;
  mapas: MapaEntrega[];
}

export default function CadernoPage() {
  const [modalAberto, setModalAberto] = useState<boolean>(false);
  const [modalOcrAberto, setModalOcrAberto] = useState<boolean>(false);
  const [mapaEmEdicao, setMapaEmEdicao] = useState<MapaEntrega | null>(null);
  const [diaParaCompartilhar, setDiaParaCompartilhar] = useState<{
    dataIso: string;
    mapas: MapaEntrega[];
  } | null>(null);

  const cameraInputRef = React.useRef<HTMLInputElement>(null);
  const galeriaInputRef = React.useRef<HTMLInputElement>(null);
  const [fotosCapturadas, setFotosCapturadas] = useState<string[]>([]);
  const [isCompactandoFoto, setIsCompactandoFoto] = useState<boolean>(false);

  const hojeIso = formatarDataISO(new Date());

  // Reconciliação automática assíncrona na montagem
  React.useEffect(() => {
    recalcularTodasQuinzenas().catch(() => {});
  }, []);

  // Consulta reativa de mapas ativos ordenados pela data e atualização decrescentes
  const mapas = useLiveQuery(async () => {
    try {
      const todos = await db.mapas
        .filter(m => !m.deletado)
        .toArray();

      return todos.sort((a, b) => {
        if (b.dataOperacao !== a.dataOperacao) {
          return b.dataOperacao.localeCompare(a.dataOperacao);
        }
        return b.atualizadoEm - a.atualizadoEm;
      });
    } catch {
      return [];
    }
  }, []);

  // Agrupa os mapas por dia operacional
  const gruposDias = useMemo<GrupoDia[]>(() => {
    if (!mapas || mapas.length === 0) return [];

    const mapaAgrupado = new Map<string, MapaEntrega[]>();
    for (const m of mapas) {
      const lista = mapaAgrupado.get(m.dataOperacao) || [];
      lista.push(m);
      mapaAgrupado.set(m.dataOperacao, lista);
    }

    const grupos: GrupoDia[] = [];
    for (const [dataIso, lista] of mapaAgrupado.entries()) {
      // Ordena mapas do mesmo dia: mais antigos primeiro (ordem de chegada dos caminhões no dia)
      const mapasDoDia = lista.sort((a, b) => a.atualizadoEm - b.atualizadoEm);
      const totalViagens = mapasDoDia.reduce((acc, m) => acc + m.quantidadeViagens, 0);
      const totalCentavos = mapasDoDia.reduce((acc, m) => acc + m.valorTotalCentavos, 0);

      const partes = dataIso.split('-');
      const dataFormatada =
        partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : dataIso;

      grupos.push({
        dataIso,
        dataFormatada,
        isHoje: dataIso === hojeIso,
        totalCaminhoes: mapasDoDia.length,
        totalViagens,
        totalCentavos,
        mapas: mapasDoDia,
      });
    }

    return grupos.sort((a, b) => b.dataIso.localeCompare(a.dataIso));
  }, [mapas, hojeIso]);

  // Consulta reativa dos acumulados de Hoje e da Quinzena Aberta calculados diretamente dos mapas ativos
  const metricas = useLiveQuery(async () => {
    try {
      const todosMapasAtivos = await db.mapas
        .filter(m => !m.deletado)
        .toArray();

      const mapasHoje = todosMapasAtivos.filter(m => m.dataOperacao === hojeIso);
      const viagensHoje = mapasHoje.reduce((acc, m) => acc + m.quantidadeViagens, 0);
      const valorHojeCentavos = mapasHoje.reduce((acc, m) => acc + m.valorTotalCentavos, 0);
      const caminhoesHoje = mapasHoje.length;

      const todasAbertas = await db.quinzenas
        .filter(q => q.status === 'aberta')
        .toArray();

      const baseQuinzenas = todasAbertas.length > 0 ? todasAbertas : await db.quinzenas.toArray();

      // Mapeia todas as quinzenas com seus mapas e totais calculados dinamicamente
      const quinzenasComTotais = baseQuinzenas.map(q => {
        const mapasDesta = todosMapasAtivos.filter(
          m => m.quinzenaId === q.id || (m.dataOperacao >= q.dataInicio && m.dataOperacao <= q.dataFim)
        );
        return {
          quinzena: q,
          mapas: mapasDesta,
          totalViagens: mapasDesta.reduce((acc, m) => acc + m.quantidadeViagens, 0),
          totalCentavos: mapasDesta.reduce((acc, m) => acc + m.valorTotalCentavos, 0),
        };
      });

      // Prioridade determinística:
      // 1. Quinzena aberta com mapas cujo período compreende hoje
      // 2. Quinzena aberta com mapas mais recentemente atualizada
      // 3. Qualquer quinzena aberta compreendendo hoje
      // 4. Qualquer quinzena aberta mais recente
      const melhorCandidata =
        quinzenasComTotais.find(c => c.mapas.length > 0 && hojeIso >= c.quinzena.dataInicio && hojeIso <= c.quinzena.dataFim)
        || quinzenasComTotais.filter(c => c.mapas.length > 0).sort((a, b) => (b.quinzena.atualizadoEm || 0) - (a.quinzena.atualizadoEm || 0))[0]
        || quinzenasComTotais.find(c => hojeIso >= c.quinzena.dataInicio && hojeIso <= c.quinzena.dataFim)
        || quinzenasComTotais.sort((a, b) => b.quinzena.dataInicio.localeCompare(a.quinzena.dataInicio))[0];

      const quinzenaAberta = melhorCandidata?.quinzena;
      const totalQuinzenaViagens = melhorCandidata?.totalViagens ?? viagensHoje;
      const totalQuinzenaCentavos = melhorCandidata?.totalCentavos ?? valorHojeCentavos;
      const tituloQuinzena = quinzenaAberta?.titulo || 'Quinzena Atual';
      let periodoLegivel = '27/10 a 10/11';

      if (quinzenaAberta) {
        const pI = quinzenaAberta.dataInicio.split('-');
        const pF = quinzenaAberta.dataFim.split('-');
        if (pI.length === 3 && pF.length === 3) {
          periodoLegivel = `${pI[2]}/${pI[1]} a ${pF[2]}/${pF[1]}`;
        }
      }

      return {
        viagensHoje,
        valorHojeCentavos,
        caminhoesHoje,
        totalQuinzenaViagens,
        totalQuinzenaCentavos,
        tituloQuinzena,
        periodoLegivel,
      };
    } catch {
      return {
        viagensHoje: 0,
        valorHojeCentavos: 0,
        caminhoesHoje: 0,
        totalQuinzenaViagens: 0,
        totalQuinzenaCentavos: 0,
        tituloQuinzena: 'Quinzena Atual',
        periodoLegivel: '27/10 a 10/11',
      };
    }
  }, [hojeIso]);

  const dispararVibracao = (duracao: number = 30) => {
    if (typeof window !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(duracao);
    }
  };

  const handleAbrirNovoMapa = () => {
    dispararVibracao(40);
    setMapaEmEdicao(null);
    setModalAberto(true);
  };

  const handleEditarMapa = (mapa: MapaEntrega) => {
    dispararVibracao(35);
    setMapaEmEdicao(mapa);
    setModalAberto(true);
  };

  const handleCompartilharDia = (grupo: GrupoDia) => {
    dispararVibracao(45);
    setDiaParaCompartilhar({
      dataIso: grupo.dataIso,
      mapas: grupo.mapas,
    });
  };

  // Abre a câmera diretamente para fotografar a folha física
  const handleIniciarScannerCamera = () => {
    dispararVibracao(40);
    if (cameraInputRef.current) {
      cameraInputRef.current.click();
    } else {
      setModalOcrAberto(true);
    }
  };

  // Abre a galeria / seletor de arquivos para escolher foto recebida pelo WhatsApp
  const handleIniciarScannerGaleria = () => {
    dispararVibracao(40);
    if (galeriaInputRef.current) {
      galeriaInputRef.current.click();
    } else {
      setModalOcrAberto(true);
    }
  };

  // Processa a foto tirada na câmera ou recebida na galeria e abre o modal já com a Folha 1 carregada
  const handleFotoCameraInicial = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    dispararVibracao(35);
    setIsCompactandoFoto(true);

    try {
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
        setFotosCapturadas(novasFotos);
      }
      setModalOcrAberto(true);
    } catch (err) {
      console.error('Erro ao comprimir foto:', err);
      setModalOcrAberto(true);
    } finally {
      setIsCompactandoFoto(false);
      if (cameraInputRef.current) cameraInputRef.current.value = '';
      if (galeriaInputRef.current) galeriaInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-4">
      {/* INPUTS INVISÍVEIS: CÂMERA DIRETA E GALERIA/WHATSAPP */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*,image/jpeg,image/png,image/webp,image/heic,image/heif"
        capture="environment"
        multiple
        onChange={handleFotoCameraInicial}
        className="hidden"
      />
      <input
        ref={galeriaInputRef}
        type="file"
        accept="image/*,image/jpeg,image/png,image/webp,image/heic,image/heif"
        multiple
        onChange={handleFotoCameraInicial}
        className="hidden"
      />
      {/* PAINEL RESUMO RÁPIDO DO TOPO (TOTALIZADORES OUTDOOR) */}
      <section className="grid grid-cols-2 gap-2.5">
        {/* Card 1: Viagens de Hoje */}
        <div className="bg-[#18181B] border border-[#27272A] p-3.5 rounded-2xl flex flex-col justify-between shadow-md">
          <div className="flex items-center justify-between text-zinc-400 text-xs font-bold uppercase tracking-wider mb-1">
            <div className="flex items-center gap-1.5">
              <CalendarDays className="w-3.5 h-3.5 text-emerald-400" />
              <span>Hoje</span>
            </div>
            {metricas && metricas.caminhoesHoje > 1 && (
              <span className="text-[10px] bg-amber-500/20 border border-amber-500/40 text-amber-300 px-1.5 py-0.5 rounded font-black">
                {metricas.caminhoesHoje} CAMINHÕES
              </span>
            )}
          </div>
          <div>
            <div className="text-2xl font-black text-white font-mono leading-tight">
              {metricas?.viagensHoje || 0}{' '}
              <span className="text-xs font-semibold text-zinc-400">viagens</span>
            </div>
            <div className="text-xs font-bold text-emerald-400 font-mono mt-0.5">
              {formatarMoeda(metricas?.valorHojeCentavos || 0)}
            </div>
          </div>
        </div>

        {/* Card 2: Acumulado da Quinzena Atual com Atalho para Ajuste */}
        <Link
          href="/quinzenas"
          className="bg-[#18181B] border border-amber-900/40 p-3.5 rounded-2xl flex flex-col justify-between shadow-md bg-gradient-to-br from-[#18181B] to-amber-950/20 active:opacity-90 transition block"
          title="Ver e ajustar período da Quinzena"
        >
          <div className="flex items-center justify-between text-amber-300 text-xs font-bold uppercase tracking-wider mb-1">
            <div className="flex items-center gap-1.5 truncate">
              <TrendingUp className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="truncate">Quinzena ({metricas?.periodoLegivel || '27/10 a 10/11'})</span>
            </div>
            <span className="text-[10px] text-amber-400/80 underline font-normal shrink-0">
              Ajustar
            </span>
          </div>
          <div>
            <div className="text-2xl font-black text-amber-400 font-mono leading-tight">
              {metricas?.totalQuinzenaViagens || 0}{' '}
              <span className="text-xs font-semibold text-zinc-400">viagens</span>
            </div>
            <div className="text-xs font-bold text-emerald-400 font-mono mt-0.5">
              {formatarMoeda(metricas?.totalQuinzenaCentavos || 0)}
            </div>
          </div>
        </Link>
      </section>

      {/* BOTÕES DE AÇÃO: NOVO MAPA, FOTOGRAFAR CÂMERA & FOTO DO WHATSAPP */}
      <section className="space-y-2.5">
        {/* Linha 1: Dupla opção para processar a folha com IA */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={isCompactandoFoto}
            onClick={handleIniciarScannerCamera}
            className="min-h-[58px] bg-gradient-to-r from-[#EAB308] to-[#CA8A04] hover:from-[#FACC15] hover:to-[#EAB308] active:from-[#CA8A04] active:to-[#A16207] text-black font-black text-xs sm:text-sm rounded-2xl flex items-center justify-center gap-2 shadow-xl shadow-amber-950/40 transition active:scale-[0.98] border border-[#FACC15] p-2 text-center"
          >
            <div className="bg-black/15 p-1.5 rounded-xl shrink-0">
              <Camera className={`w-4 h-4 text-black stroke-[2.5] ${isCompactandoFoto ? 'animate-spin' : ''}`} />
            </div>
            <span className="leading-tight">
              {isCompactandoFoto ? 'ABRINDO...' : 'FOTOGRAFAR (CÂMERA)'}
            </span>
          </button>

          <button
            type="button"
            disabled={isCompactandoFoto}
            onClick={handleIniciarScannerGaleria}
            className="min-h-[58px] bg-[#202026] hover:bg-[#282830] active:bg-[#18181f] text-amber-300 font-black text-xs sm:text-sm rounded-2xl flex items-center justify-center gap-2 shadow-xl border border-zinc-700/80 transition active:scale-[0.98] p-2 text-center"
          >
            <div className="bg-amber-500/15 p-1.5 rounded-xl shrink-0">
              <ImageIcon className="w-4 h-4 text-amber-400 stroke-[2.5]" />
            </div>
            <span className="leading-tight">FOTO RECEBIDA (WHATSAPP)</span>
          </button>
        </div>

        {/* Linha 2: Novo Mapa Manual */}
        <button
          type="button"
          onClick={handleAbrirNovoMapa}
          className="w-full min-h-[48px] bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-black text-xs sm:text-sm rounded-2xl flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/50 transition active:scale-[0.98] border border-emerald-500/40"
        >
          <div className="bg-white/20 p-1 rounded-lg">
            <Plus className="w-4 h-4 text-white stroke-[3]" />
          </div>
          <span>+ NOVO MAPA MANUAL</span>
        </button>
      </section>

      {/* TÍTULO DA SEÇÃO DIÁRIO OPERACIONAL */}
      <div className="flex items-center justify-between pt-1">
        <div className="flex items-center gap-1.5 text-sm font-bold text-zinc-300">
          <BookOpen className="w-4 h-4 text-emerald-400" />
          <span>Caderno Operacional ({mapas?.length || 0})</span>
        </div>
        <span className="text-[11px] text-zinc-500 font-medium">
          Organizado por data e caminhão
        </span>
      </div>

      {/* LISTA DE GRUPOS DIÁRIOS DO CADERNO */}
      {gruposDias.length > 0 ? (
        <div className="space-y-5 pb-6">
          {gruposDias.map(grupo => (
            <div key={grupo.dataIso} className="space-y-2.5">
              {/* CABEÇALHO DO DIA */}
              <div className="bg-[#1C1C21] border border-[#2B2B32] px-3.5 py-2.5 rounded-2xl flex flex-wrap items-center justify-between gap-2 shadow-sm">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`p-1.5 rounded-xl ${
                      grupo.isHoje
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                        : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    <CalendarDays className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 font-bold text-sm text-white">
                      <span>
                        {grupo.isHoje ? `Hoje (${grupo.dataFormatada})` : grupo.dataFormatada}
                      </span>
                      {grupo.totalCaminhoes > 1 ? (
                        <span className="bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-black px-2 py-0.5 rounded-md uppercase tracking-wider flex items-center gap-1">
                          <Truck className="w-3 h-3 text-amber-400" />
                          <span>{grupo.totalCaminhoes} Caminhões</span>
                        </span>
                      ) : (
                        <span className="text-[11px] text-zinc-500 font-normal">
                          1 Caminhão
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* RESUMO FINANCEIRO DO DIA + BOTÃO WHATSAPP */}
                <div className="flex items-center gap-2.5">
                  <div className="text-right">
                    <span className="text-xs font-black text-amber-400 font-mono">
                      {grupo.totalViagens}v
                    </span>
                    <span className="text-zinc-600 mx-1">•</span>
                    <span className="text-xs font-black text-emerald-400 font-mono">
                      {formatarMoeda(grupo.totalCentavos)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleCompartilharDia(grupo)}
                    title={`Compartilhar Diário de ${grupo.dataFormatada} no WhatsApp`}
                    className="px-2.5 py-1.5 bg-[#25D366]/15 hover:bg-[#25D366]/25 border border-[#25D366]/40 text-[#25D366] text-xs font-bold rounded-xl flex items-center gap-1.5 transition active:scale-95"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span className="text-[11px]">WhatsApp</span>
                  </button>
                </div>
              </div>

              {/* CARTÕES DOS CAMINHÕES DESTE DIA */}
              <div className="space-y-3">
                {grupo.mapas.map((mapa, idx) => (
                  <MapaCardCaderno
                    key={mapa.id}
                    mapa={mapa}
                    onEditar={handleEditarMapa}
                    posicaoNoDia={idx + 1}
                    totalNoDia={grupo.totalCaminhoes}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* ESTADO VAZIO AMIGÁVEL */
        <div className="bg-[#141417] border border-dashed border-zinc-800 rounded-3xl p-8 text-center space-y-3">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-zinc-900 flex items-center justify-center text-zinc-500 border border-zinc-800">
            <Truck className="w-7 h-7 text-emerald-500" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white">Nenhum mapa registrado ainda</h3>
            <p className="text-xs text-zinc-400 mt-1 max-w-xs mx-auto leading-relaxed">
              Toque no botão verde acima para registrar o primeiro caminhão do dia em menos de 15 segundos.
            </p>
          </div>
          <button
            type="button"
            onClick={handleAbrirNovoMapa}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 active:bg-zinc-600 text-emerald-400 text-xs font-bold rounded-xl border border-zinc-700"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Cadastrar Mapa Expresso</span>
          </button>
        </div>
      )}

      {/* MODAL DE CRIAÇÃO / EDIÇÃO */}
      {modalAberto && (
        <FormularioMapaModal
          mapaParaEditar={mapaEmEdicao}
          aoFechar={() => setModalAberto(false)}
          aoSalvarSucesso={() => setModalAberto(false)}
        />
      )}

      {/* MODAL DE LEITURA INTELIGENTE OCR PROMAX */}
      {modalOcrAberto && (
        <ScannerPromaxModal
          fotosIniciais={fotosCapturadas}
          aoFechar={() => {
            setModalOcrAberto(false);
            setFotosCapturadas([]);
          }}
          aoMapaCriado={() => {
            setModalOcrAberto(false);
            setFotosCapturadas([]);
          }}
        />
      )}

      {/* MODAL DE COMPARTILHAMENTO DIÁRIO DO WHATSAPP */}
      {diaParaCompartilhar && (
        <RelatorioDiaModal
          dataIso={diaParaCompartilhar.dataIso}
          mapas={diaParaCompartilhar.mapas}
          aoFechar={() => setDiaParaCompartilhar(null)}
        />
      )}
    </div>
  );
}

