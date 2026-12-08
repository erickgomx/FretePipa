'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/localDb';
import { MapaEntrega, formatarMoeda } from '@/types/domain';
import { formatarDataISO, recalcularTodasQuinzenas } from '@/services/mapaService';
import { garantirMesclagemInicialClientes } from '@/services/clienteMergeService';
import { MapaCardCaderno } from '@/components/MapaCardCaderno';
import { FormularioMapaModal } from '@/components/FormularioMapaModal';
import { ScannerPromaxModal, comprimirImagem } from '@/components/ScannerPromaxModal';
import { CameraComFlashModal } from '@/components/CameraComFlashModal';
import { RelatorioDiaModal } from '@/components/RelatorioDiaModal';
import {
  Plus,
  CalendarDays,
  TrendingUp,
  Truck,
  Camera,
  Share2,
  Image as ImageIcon,
  ArrowUpRight,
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
  const [cameraFlashAberto, setCameraFlashAberto] = useState<boolean>(false);

  const hojeIso = formatarDataISO(new Date());

  React.useEffect(() => {
    recalcularTodasQuinzenas().catch(() => {});
    garantirMesclagemInicialClientes().catch(() => {});
  }, []);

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
    dispararVibracao(35);
    setMapaEmEdicao(null);
    setModalAberto(true);
  };

  const handleEditarMapa = (mapa: MapaEntrega) => {
    dispararVibracao(30);
    setMapaEmEdicao(mapa);
    setModalAberto(true);
  };

  const handleCompartilharDia = (grupo: GrupoDia) => {
    dispararVibracao(35);
    setDiaParaCompartilhar({
      dataIso: grupo.dataIso,
      mapas: grupo.mapas,
    });
  };

  const handleIniciarScannerCamera = () => {
    dispararVibracao(35);
    setCameraFlashAberto(true);
  };

  const handleIniciarScannerGaleria = () => {
    dispararVibracao(35);
    if (galeriaInputRef.current) {
      galeriaInputRef.current.click();
    } else {
      setModalOcrAberto(true);
    }
  };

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
    <div className="space-y-5">
      {/* INPUTS INVISÍVEIS: CÂMERA DIRETA E GALERIA/WHATSAPP */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFotoCameraInicial}
        className="hidden"
      />
      <input
        ref={galeriaInputRef}
        type="file"
        accept="image/*"
        onChange={handleFotoCameraInicial}
        className="hidden"
      />

      {/* TOPO: INDICADORES + AÇÕES RÁPIDAS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* RESUMO RÁPIDO (HOJE E QUINZENA) */}
        <section className="lg:col-span-7 grid grid-cols-2 gap-3">
          {/* Card 1: Hoje */}
          <div className="bg-[#141417] border border-zinc-800/90 p-3.5 sm:p-4 rounded-2xl flex flex-col justify-between">
            <div className="flex items-center justify-between text-zinc-400 text-xs font-semibold mb-1.5">
              <span className="flex items-center gap-1.5">
                <CalendarDays className="w-3.5 h-3.5 text-emerald-400" />
                <span>Hoje</span>
              </span>
              {metricas && metricas.caminhoesHoje > 0 && (
                <span className="text-[11px] text-zinc-400 font-medium">
                  {metricas.caminhoesHoje} {metricas.caminhoesHoje === 1 ? 'mapa' : 'mapas'}
                </span>
              )}
            </div>
            <div>
              <div className="text-xl sm:text-2xl font-black text-white font-mono leading-tight">
                {formatarMoeda(metricas?.valorHojeCentavos || 0)}
              </div>
              <div className="text-xs font-semibold text-zinc-400 mt-0.5">
                <span className="text-emerald-400 font-mono font-bold">{metricas?.viagensHoje || 0}</span> viagens hoje
              </div>
            </div>
          </div>

          {/* Card 2: Quinzena Atual */}
          <Link
            href="/quinzenas"
            className="bg-[#141417] hover:bg-[#18181c] border border-zinc-800/90 hover:border-amber-500/40 p-3.5 sm:p-4 rounded-2xl flex flex-col justify-between transition group"
            title="Ver detalhes da Quinzena"
          >
            <div className="flex items-center justify-between text-zinc-400 text-xs font-semibold mb-1.5">
              <span className="flex items-center gap-1.5 truncate">
                <TrendingUp className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="truncate">Quinzena ({metricas?.periodoLegivel || '27/10 a 10/11'})</span>
              </span>
              <ArrowUpRight className="w-3.5 h-3.5 text-zinc-500 group-hover:text-amber-400 shrink-0 transition" />
            </div>
            <div>
              <div className="text-xl sm:text-2xl font-black text-amber-400 font-mono leading-tight">
                {formatarMoeda(metricas?.totalQuinzenaCentavos || 0)}
              </div>
              <div className="text-xs font-semibold text-zinc-400 mt-0.5">
                <span className="text-white font-mono font-bold">{metricas?.totalQuinzenaViagens || 0}</span> viagens no período
              </div>
            </div>
          </Link>
        </section>

        {/* BARRA DE AÇÕES: LANÇAR MAPA (MANUAL, CÂMERA, WHATSAPP) */}
        <section className="lg:col-span-5 bg-[#141417] border border-zinc-800/90 p-3 rounded-2xl flex flex-col justify-between gap-2">
          <span className="text-[11px] font-semibold text-zinc-400 px-1">
            Adicionar novo mapa de entrega
          </span>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleAbrirNovoMapa}
              className="min-h-[52px] bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold text-xs rounded-xl flex flex-col sm:flex-row items-center justify-center gap-1.5 px-2 py-2 transition active:scale-[0.98]"
            >
              <Plus className="w-4 h-4 stroke-[2.5] shrink-0" />
              <span>Manual</span>
            </button>

            <button
              type="button"
              disabled={isCompactandoFoto}
              onClick={handleIniciarScannerCamera}
              className="min-h-[52px] bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-black font-bold text-xs rounded-xl flex flex-col sm:flex-row items-center justify-center gap-1.5 px-2 py-2 transition active:scale-[0.98]"
            >
              <Camera className={`w-4 h-4 stroke-[2.2] shrink-0 ${isCompactandoFoto ? 'animate-spin' : ''}`} />
              <span>{isCompactandoFoto ? 'Abrindo...' : 'Câmera'}</span>
            </button>

            <button
              type="button"
              disabled={isCompactandoFoto}
              onClick={handleIniciarScannerGaleria}
              className="min-h-[52px] bg-zinc-800 hover:bg-zinc-700 active:bg-zinc-600 text-zinc-100 border border-zinc-700 font-semibold text-xs rounded-xl flex flex-col sm:flex-row items-center justify-center gap-1.5 px-2 py-2 transition active:scale-[0.98]"
            >
              <ImageIcon className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Galeria</span>
            </button>
          </div>
        </section>
      </div>

      {/* LISTA DE GRUPOS DIÁRIOS DO CADERNO */}
      {gruposDias.length > 0 ? (
        <div className="space-y-6 pb-4">
          {gruposDias.map(grupo => (
            <section key={grupo.dataIso} className="space-y-2.5">
              {/* CABEÇALHO DO DIA */}
              <div className="flex items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <span>{grupo.isHoje ? `Hoje, ${grupo.dataFormatada}` : grupo.dataFormatada}</span>
                  </h2>
                  <span className="text-xs text-zinc-500">
                    • {grupo.totalCaminhoes} {grupo.totalCaminhoes === 1 ? 'caminhão' : 'caminhões'}
                  </span>
                </div>

                <div className="flex items-center gap-2.5">
                  <div className="text-xs font-mono">
                    <span className="font-bold text-amber-400">{grupo.totalViagens}v</span>
                    <span className="text-zinc-600 mx-1.5">•</span>
                    <span className="font-bold text-emerald-400">{formatarMoeda(grupo.totalCentavos)}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleCompartilharDia(grupo)}
                    title={`Compartilhar resumo de ${grupo.dataFormatada}`}
                    className="px-2.5 py-1 bg-zinc-800/90 hover:bg-zinc-700 border border-zinc-700/80 text-zinc-200 text-xs font-medium rounded-lg flex items-center gap-1.5 transition active:scale-95"
                  >
                    <Share2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Resumo</span>
                  </button>
                </div>
              </div>

              {/* CARTÕES DOS CAMINHÕES DESTE DIA (GRID RESPONSIVO EM TELAS MAIORES) */}
              <div
                className={`grid gap-3 ${
                  grupo.mapas.length > 1 ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
                }`}
              >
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
            </section>
          ))}
        </div>
      ) : (
        /* ESTADO VAZIO */
        <div className="bg-[#141417] border border-dashed border-zinc-800 rounded-2xl p-8 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-xl bg-zinc-900 flex items-center justify-center border border-zinc-800">
            <Truck className="w-6 h-6 text-emerald-400" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Nenhum mapa registrado</h3>
            <p className="text-xs text-zinc-400 mt-1 max-w-xs mx-auto">
              Use os botões acima para lançar manualmente ou escanear uma folha (Promax ou caderno manual).
            </p>
          </div>
          <button
            type="button"
            onClick={handleAbrirNovoMapa}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl transition"
          >
            <Plus className="w-4 h-4" />
            <span>Lançar Primeiro Mapa</span>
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

      {/* MODAL DE CÂMERA COM FLASH ATIVADO POR PADRÃO */}
      {cameraFlashAberto && (
        <CameraComFlashModal
          titulo="Fotografar Folha (Promax ou Caderno)"
          aoFechar={() => setCameraFlashAberto(false)}
          aoCapturar={imgBase64 => {
            setCameraFlashAberto(false);
            setFotosCapturadas([imgBase64]);
            setModalOcrAberto(true);
          }}
        />
      )}
    </div>
  );
}
