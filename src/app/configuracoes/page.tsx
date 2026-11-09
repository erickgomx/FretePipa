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
  Settings,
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

  // Consulta reativa das estatísticas locais do IndexedDB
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

  // Carrega configurações iniciais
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

  // Salvar Tarifa Padrão
  const handleSalvarTarifa = async () => {
    dispararVibracao(35);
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

  // Sincronizar Agora com a Nuvem
  const handleSincronizarAgora = async () => {
    dispararVibracao(45);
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

  // Restaurar Dados da Nuvem
  const handleRestaurarNuvem = async () => {
    const confirmou = window.confirm(
      'Deseja atualizar este celular com as viagens salvas na nuvem? Nenhum dado recente do aparelho será perdido.'
    );
    if (!confirmou) return;

    dispararVibracao(50);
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

  // Exportar Backup JSON no celular
  const handleExportarBackup = async () => {
    dispararVibracao(40);
    try {
      await exportarBackupJSON();
      exibirFeedback('sucesso', 'Arquivo de backup baixado no celular com sucesso.');
    } catch {
      exibirFeedback('erro', 'Falha ao gerar arquivo de backup.');
    }
  };

  // Importar Backup JSON
  const handleArquivoBackupSelecionado = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    dispararVibracao(40);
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

  // Bloquear App e Exigir PIN novamente
  const handleBloquearApp = async () => {
    dispararVibracao(60);
    await bloquearApp();
  };

  return (
    <div className="space-y-4">
      {/* CABEÇALHO */}
      <div className="flex items-center justify-between pb-2 border-b border-zinc-800">
        <div className="flex items-center gap-2">
          <div className="bg-zinc-800 border border-zinc-700 text-zinc-300 p-2 rounded-xl">
            <Settings className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <h1 className="text-base font-black text-white">Ajustes da Operação</h1>
            <p className="text-xs text-zinc-400">Tarifa de frete e sincronização</p>
          </div>
        </div>

        {/* BOTÃO DE BLOQUEIO / LOGOUT */}
        <button
          type="button"
          onClick={handleBloquearApp}
          title="Bloquear aplicativo"
          className="flex items-center gap-1.5 px-3 py-1.5 bg-zinc-900 hover:bg-rose-950/60 active:bg-rose-900 border border-zinc-800 hover:border-rose-700 text-zinc-400 hover:text-rose-300 rounded-xl text-xs font-bold transition"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Bloquear</span>
        </button>
      </div>

      {/* FEEDBACK FLUTUANTE / TOAST */}
      {feedbackMsg && (
        <div
          className={`p-3 rounded-2xl text-xs font-bold border flex items-center gap-2 animate-in fade-in duration-150 ${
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

      {/* SEÇÃO 1: TARIFA BASE DE FRETE */}
      <section className="bg-[#18181B] border border-[#27272A] p-4 rounded-2xl space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold text-zinc-300 uppercase tracking-wide">
          <DollarSign className="w-4 h-4 text-emerald-400" />
          <span>Tarifa do Frete (por viagem)</span>
        </div>

        <p className="text-xs text-zinc-400">
          Valor contratual pago por viagem de transbordo realizada na vila de Pipa.
        </p>

        <div className="flex gap-2">
          <div className="relative flex-1">
            <span className="absolute left-3 top-3 text-sm font-bold text-zinc-500">R$</span>
            <input
              type="number"
              step="0.50"
              min="1"
              value={tarifaReais}
              onChange={e => setTarifaReais(e.target.value)}
              className="w-full bg-[#101013] border border-zinc-700 focus:border-emerald-500 rounded-xl pl-10 pr-3 py-2.5 text-base font-mono font-bold text-emerald-400 focus:outline-none"
            />
          </div>

          <button
            type="button"
            disabled={salvandoTarifa}
            onClick={handleSalvarTarifa}
            className="px-4 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold text-xs rounded-xl flex items-center gap-1 shadow-md"
          >
            <Check className="w-4 h-4" />
            <span>Salvar</span>
          </button>
        </div>
      </section>

      {/* SEÇÃO 2: SINCRONIZAÇÃO NA NUVEM (SEM EXIBIÇÃO DE SENHAS/DADOS SENSÍVEIS) */}
      <section className="bg-[#18181B] border border-[#27272A] p-4 rounded-2xl space-y-3">
        <div className="flex items-center justify-between text-xs font-bold text-zinc-300 uppercase tracking-wide">
          <span className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Sincronização em Nuvem</span>
          </span>
          <span className="text-[10px] text-emerald-400 font-mono font-bold bg-emerald-950/60 border border-emerald-800 px-2 py-0.5 rounded-full">
            Autenticado
          </span>
        </div>

        <p className="text-xs text-zinc-400">
          Envie as viagens salvas no celular para o backup seguro ou recupere o histórico completo.
        </p>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            disabled={isSyncing}
            onClick={handleSincronizarAgora}
            className="min-h-[48px] bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-40 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition shadow"
          >
            <CloudUpload className={`w-4 h-4 ${isSyncing ? 'animate-bounce' : ''}`} />
            <span>{isSyncing ? 'Enviando...' : 'Sincronizar Agora'}</span>
          </button>

          <button
            type="button"
            disabled={isRestoring}
            onClick={handleRestaurarNuvem}
            className="min-h-[48px] bg-zinc-800 hover:bg-zinc-700 active:bg-zinc-600 disabled:opacity-40 text-zinc-200 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition border border-zinc-700"
          >
            <CloudDownload className={`w-4 h-4 ${isRestoring ? 'animate-spin' : ''}`} />
            <span>{isRestoring ? 'Puxando...' : 'Restaurar Nuvem'}</span>
          </button>
        </div>
      </section>

      {/* SEÇÃO 3: BACKUP LOCAL (.JSON) */}
      <section className="bg-[#18181B] border border-[#27272A] p-4 rounded-2xl space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold text-zinc-300 uppercase tracking-wide">
          <HardDrive className="w-4 h-4 text-sky-400" />
          <span>Cópia de Segurança Local (.JSON)</span>
        </div>

        <p className="text-xs text-zinc-400 leading-relaxed">
          Baixe uma cópia de segurança de todos os mapas e quinzenas direto no celular. Não requer internet.
        </p>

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
            className="min-h-[48px] bg-sky-950/70 hover:bg-sky-900 border border-sky-700/60 active:bg-sky-800 text-sky-300 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition"
          >
            <Download className="w-4 h-4" />
            <span>Baixar Cópia (.json)</span>
          </button>

          <button
            type="button"
            onClick={() => inputFileBackupRef.current?.click()}
            className="min-h-[48px] bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 active:bg-zinc-700 text-zinc-300 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition"
          >
            <Upload className="w-4 h-4" />
            <span>Restaurar (.json)</span>
          </button>
        </div>
      </section>

      {/* SEÇÃO 4: RESUMO OPERACIONAL DO DISPOSITIVO */}
      <section className="bg-[#121215] border border-zinc-800 p-4 rounded-2xl space-y-2.5">
        <div className="flex items-center justify-between text-xs font-bold text-zinc-400 uppercase tracking-wide">
          <span className="flex items-center gap-1.5">
            <Database className="w-4 h-4 text-emerald-400" />
            <span>Status Local (No Celular)</span>
          </span>
          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
              storagePersistido
                ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                : 'bg-zinc-800 text-zinc-400'
            }`}
          >
            {storagePersistido ? 'Blindado' : 'Padrão'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs font-mono">
          <div className="bg-[#18181B] p-2.5 rounded-xl border border-zinc-800">
            <span className="block text-[10px] text-zinc-500 font-sans">Mapas Gravados:</span>
            <span className="text-base font-bold text-white">{stats?.mapasAtivos || 0}</span>
          </div>

          <div className="bg-[#18181B] p-2.5 rounded-xl border border-zinc-800">
            <span className="block text-[10px] text-zinc-500 font-sans">Quinzenas:</span>
            <span className="text-base font-bold text-white">{stats?.totalQuinzenas || 0}</span>
          </div>

          <div className="bg-[#18181B] p-2.5 rounded-xl border border-zinc-800">
            <span className="block text-[10px] text-zinc-500 font-sans">Clientes de Pipa:</span>
            <span className="text-base font-bold text-amber-400">{stats?.totalClientes || 0}</span>
          </div>

          <div className="bg-[#18181B] p-2.5 rounded-xl border border-zinc-800">
            <span className="block text-[10px] text-zinc-500 font-sans">Pendências de Envio:</span>
            <span
              className={`text-base font-bold ${
                (stats?.pendencias || 0) > 0 ? 'text-amber-400' : 'text-emerald-400'
              }`}
            >
              {stats?.pendencias || 0} itens
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
