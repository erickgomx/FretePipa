'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/localDb';
import { useAuth } from '@/components/AuthGate';
import {
  sincronizarComNuvem,
  restaurarDadosDaNuvem,
  exportarBackupJSON,
  importarBackupJSON,
} from '@/services/syncEngine';
import {
  formatarMoeda,
  reaisParaCentavos,
  centavosParaReais,
} from '@/types/domain';
import {
  DollarSign,
  CloudUpload,
  CloudDownload,
  Download,
  Upload,
  Database,
  Check,
  AlertCircle,
  HardDrive,
  LogOut,
  ShieldCheck,
} from 'lucide-react';

export default function ConfiguracoesPage() {
  const { bloquearApp } = useAuth();

  const [tarifaReais, setTarifaReais] = useState<string>('52.50');
  const [salvandoTarifa, setSalvandoTarifa] = useState<boolean>(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ tipo: 'sucesso' | 'erro'; texto: string } | null>(null);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isRestoring, setIsRestoring] = useState<boolean>(false);
  const [storagePersistido, setStoragePersistido] = useState<boolean>(false);

  const inputFileBackupRef = useRef<HTMLInputElement>(null);

  const stats = useLiveQuery(async () => {
    try {
      const totalMapas = await db.mapas.count();
      const mapasAtivos = await db.mapas.filter(m => !m.deletado).count();
      const totalQuinzenas = await db.quinzenas.count();
      const totalClientes = await db.catalogoClientes.count();
      const pendencias =
        (await db.mapas.filter(m => !m.sincronizado).count()) +
        (await db.quinzenas.filter(q => !q.sincronizado).count());

      return {
        totalMapas,
        mapasAtivos,
        totalQuinzenas,
        totalClientes,
        pendencias,
      };
    } catch {
      return { totalMapas: 0, mapasAtivos: 0, totalQuinzenas: 0, totalClientes: 0, pendencias: 0 };
    }
  }, []);

  useEffect(() => {
    async function carregarConfiguracoes() {
      const cfgTarifa = await db.configuracoes.get('tarifaPadraoCentavos');
      if (cfgTarifa && typeof cfgTarifa.valor === 'number') {
        setTarifaReais(centavosParaReais(cfgTarifa.valor).toFixed(2));
      }

      if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persisted) {
        const persisted = await navigator.storage.persisted();
        setStoragePersistido(persisted);
      }
    }
    carregarConfiguracoes();
  }, []);

  const dispararVibracao = (duracao: number = 30) => {
    if (typeof window !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(duracao);
    }
  };

  const exibirFeedback = (tipo: 'sucesso' | 'erro', texto: string) => {
    setFeedbackMsg({ tipo, texto });
    setTimeout(() => setFeedbackMsg(null), 4000);
  };

  const handleSalvarTarifa = async () => {
    dispararVibracao(30);
    setSalvandoTarifa(true);
    try {
      const num = parseFloat(tarifaReais.replace(',', '.'));
      if (isNaN(num) || num <= 0) {
        throw new Error('Informe um valor de frete válido.');
      }
      const centavos = reaisParaCentavos(num);
      await db.configuracoes.put({
        chave: 'tarifaPadraoCentavos',
        valor: centavos,
        atualizadoEm: Date.now(),
      });
      exibirFeedback('sucesso', `Tarifa atualizada para ${formatarMoeda(centavos)} por viagem.`);
    } catch (err: any) {
      exibirFeedback('erro', err.message || 'Falha ao salvar tarifa.');
    } finally {
      setSalvandoTarifa(false);
    }
  };

  const handleSincronizarAgora = async () => {
    dispararVibracao(40);
    setIsSyncing(true);
    try {
      const res = await sincronizarComNuvem();
      exibirFeedback(res.sucesso ? 'sucesso' : 'erro', res.mensagem);
    } catch (err: any) {
      exibirFeedback('erro', err.message || 'Erro inesperado na sincronização.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleRestaurarNuvem = async () => {
    const confirmou = window.confirm(
      'Atualizar este aparelho com os dados da nuvem? Nenhum dado recente será perdido.'
    );
    if (!confirmou) return;

    dispararVibracao(45);
    setIsRestoring(true);
    try {
      const res = await restaurarDadosDaNuvem();
      exibirFeedback(res.sucesso ? 'sucesso' : 'erro', res.mensagem);
    } catch (err: any) {
      exibirFeedback('erro', err.message || 'Falha ao restaurar da nuvem.');
    } finally {
      setIsRestoring(false);
    }
  };

  const handleExportarBackup = async () => {
    dispararVibracao(35);
    try {
      await exportarBackupJSON();
      exibirFeedback('sucesso', 'Arquivo de backup baixado com sucesso.');
    } catch {
      exibirFeedback('erro', 'Falha ao gerar arquivo de backup.');
    }
  };

  const handleArquivoBackupSelecionado = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    dispararVibracao(35);
    try {
      const texto = await file.text();
      const res = await importarBackupJSON(texto);
      exibirFeedback(res.sucesso ? 'sucesso' : 'erro', res.mensagem);
    } catch (err: any) {
      exibirFeedback('erro', err.message || 'Falha ao ler arquivo de backup.');
    } finally {
      if (inputFileBackupRef.current) {
        inputFileBackupRef.current.value = '';
      }
    }
  };

  const handleBloquearApp = async () => {
    dispararVibracao(50);
    await bloquearApp();
  };

  return (
    <div className="space-y-4">
      {/* CABEÇALHO */}
      <div className="flex items-center justify-between bg-[#141417] border border-zinc-800/90 p-4 rounded-2xl">
        <div>
          <h1 className="text-base font-bold text-white">Ajustes da Operação</h1>
          <p className="text-xs text-zinc-400">Tarifa de frete, nuvem e cópias de segurança</p>
        </div>

        <button
          type="button"
          onClick={handleBloquearApp}
          title="Bloquear aplicativo"
          className="flex items-center gap-1.5 px-3 py-2 bg-zinc-800/80 hover:bg-rose-950/60 border border-zinc-700/80 hover:border-rose-800 text-zinc-300 hover:text-rose-300 rounded-xl text-xs font-semibold transition"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Bloquear</span>
        </button>
      </div>

      {/* FEEDBACK */}
      {feedbackMsg && (
        <div
          className={`p-3 rounded-xl text-xs font-semibold border flex items-center gap-2 ${
            feedbackMsg.tipo === 'sucesso'
              ? 'bg-emerald-950/80 border-emerald-700 text-emerald-300'
              : 'bg-rose-950/80 border-rose-700 text-rose-300'
          }`}
        >
          {feedbackMsg.tipo === 'sucesso' ? (
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span>{feedbackMsg.texto}</span>
        </div>
      )}

      {/* GRADE RESPONSIVA DE CONFIGURAÇÕES */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* 1. TARIFA BASE DE FRETE */}
        <section className="bg-[#141417] border border-zinc-800/90 p-4 rounded-2xl flex flex-col justify-between space-y-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              <DollarSign className="w-4 h-4 text-emerald-400" />
              <span>Tarifa por Viagem</span>
            </div>
            <p className="text-xs text-zinc-400">
              Valor padrão calculado para cada viagem de transbordo em Pipa.
            </p>
          </div>

          <div className="flex gap-2">
            <div className="relative flex-1">
              <span className="absolute left-3 top-2.5 text-sm font-bold text-zinc-500">R$</span>
              <input
                type="number"
                step="0.50"
                min="1"
                value={tarifaReais}
                onChange={e => setTarifaReais(e.target.value)}
                className="w-full bg-[#0E0E11] border border-zinc-800 focus:border-emerald-500 rounded-xl pl-10 pr-3 py-2 text-base font-mono font-bold text-emerald-400 focus:outline-none"
              />
            </div>

            <button
              type="button"
              disabled={salvandoTarifa}
              onClick={handleSalvarTarifa}
              className="px-4 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 transition"
            >
              <Check className="w-4 h-4" />
              <span>Salvar</span>
            </button>
          </div>
        </section>

        {/* 2. SINCRONIZAÇÃO NA NUVEM */}
        <section className="bg-[#141417] border border-zinc-800/90 p-4 rounded-2xl flex flex-col justify-between space-y-3">
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-bold text-white">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>Sincronização em Nuvem</span>
              </span>
              <span className="text-[10px] text-emerald-400 font-semibold bg-emerald-950/60 border border-emerald-800/60 px-2 py-0.5 rounded-full">
                Ativo
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              Salve ou recupere mapas, quinzenas e clientes do banco na nuvem.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isSyncing}
              onClick={handleSincronizarAgora}
              className="min-h-[44px] bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-40 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition"
            >
              <CloudUpload className={`w-4 h-4 ${isSyncing ? 'animate-bounce' : ''}`} />
              <span>{isSyncing ? 'Enviando...' : 'Sincronizar'}</span>
            </button>

            <button
              type="button"
              disabled={isRestoring}
              onClick={handleRestaurarNuvem}
              className="min-h-[44px] bg-zinc-800 hover:bg-zinc-700 active:bg-zinc-600 disabled:opacity-40 text-zinc-200 font-semibold text-xs rounded-xl flex items-center justify-center gap-1.5 transition border border-zinc-700"
            >
              <CloudDownload className={`w-4 h-4 ${isRestoring ? 'animate-spin' : ''}`} />
              <span>{isRestoring ? 'Baixando...' : 'Restaurar'}</span>
            </button>
          </div>
        </section>

        {/* 3. BACKUP LOCAL (.JSON) */}
        <section className="bg-[#141417] border border-zinc-800/90 p-4 rounded-2xl flex flex-col justify-between space-y-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              <HardDrive className="w-4 h-4 text-sky-400" />
              <span>Backup em Arquivo (.JSON)</span>
            </div>
            <p className="text-xs text-zinc-400">
              Exporte ou importe uma cópia completa dos dados diretamente no aparelho.
            </p>
          </div>

          <input
            ref={inputFileBackupRef}
            type="file"
            accept=".json,application/json"
            onChange={handleArquivoBackupSelecionado}
            className="hidden"
          />

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleExportarBackup}
              className="min-h-[44px] bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 font-semibold text-xs rounded-xl flex items-center justify-center gap-1.5 transition"
            >
              <Download className="w-4 h-4 text-sky-400" />
              <span>Baixar Arquivo</span>
            </button>

            <button
              type="button"
              onClick={() => inputFileBackupRef.current?.click()}
              className="min-h-[44px] bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 font-semibold text-xs rounded-xl flex items-center justify-center gap-1.5 transition"
            >
              <Upload className="w-4 h-4 text-amber-400" />
              <span>Importar Arquivo</span>
            </button>
          </div>
        </section>

        {/* 4. DADOS SALVOS NO APARELHO */}
        <section className="bg-[#141417] border border-zinc-800/90 p-4 rounded-2xl space-y-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-bold text-white">
              <Database className="w-4 h-4 text-emerald-400" />
              <span>Armazenamento Local</span>
            </span>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300">
              {storagePersistido ? 'Protegido' : 'Ativo'}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-2 gap-2 text-xs font-mono">
            <div className="bg-[#0E0E11] p-2.5 rounded-xl border border-zinc-800/80">
              <span className="block text-[10px] text-zinc-500 font-sans">Mapas</span>
              <span className="text-sm font-bold text-white">{stats?.mapasAtivos || 0}</span>
            </div>

            <div className="bg-[#0E0E11] p-2.5 rounded-xl border border-zinc-800/80">
              <span className="block text-[10px] text-zinc-500 font-sans">Quinzenas</span>
              <span className="text-sm font-bold text-white">{stats?.totalQuinzenas || 0}</span>
            </div>

            <div className="bg-[#0E0E11] p-2.5 rounded-xl border border-zinc-800/80">
              <span className="block text-[10px] text-zinc-500 font-sans">Clientes</span>
              <span className="text-sm font-bold text-amber-400">{stats?.totalClientes || 0}</span>
            </div>

            <div className="bg-[#0E0E11] p-2.5 rounded-xl border border-zinc-800/80">
              <span className="block text-[10px] text-zinc-500 font-sans">Pendências</span>
              <span
                className={`text-sm font-bold ${
                  (stats?.pendencias || 0) > 0 ? 'text-amber-400' : 'text-emerald-400'
                }`}
              >
                {stats?.pendencias || 0}
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
