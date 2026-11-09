'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/localDb';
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
  TARIFA_PADRAO_CENTAVOS,
} from '@/types/domain';
import {
  Settings,
  DollarSign,
  KeyRound,
  CloudUpload,
  CloudDownload,
  Download,
  Upload,
  Database,
  ShieldCheck,
  Check,
  AlertCircle,
  HardDrive,
  RefreshCw,
} from 'lucide-react';

export default function ConfiguracoesPage() {
  const [tarifaReais, setTarifaReais] = useState<string>('52.50');
  const [pinAcesso, setPinAcesso] = useState<string>('');
  const [salvandoTarifa, setSalvandoTarifa] = useState<boolean>(false);
  const [salvandoPin, setSalvandoPin] = useState<boolean>(false);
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
      const pendencias = (await db.mapas.filter(m => !m.sincronizado).count()) +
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

  // Carrega configurações persistidas no boot
  useEffect(() => {
    async function carregarConfiguracoes() {
      const cfgTarifa = await db.configuracoes.get('tarifaPadraoCentavos');
      if (cfgTarifa && typeof cfgTarifa.valor === 'number') {
        setTarifaReais(centavosParaReais(cfgTarifa.valor).toFixed(2));
      }

      const cfgPin = await db.configuracoes.get('appPin');
      if (cfgPin && typeof cfgPin.valor === 'string') {
        setPinAcesso(cfgPin.valor);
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

  // Salvar PIN de Sincronização
  const handleSalvarPin = async () => {
    dispararVibracao(35);
    setSalvandoPin(true);
    try {
      await db.configuracoes.put({
        chave: 'appPin',
        valor: pinAcesso.trim(),
        atualizadoEm: Date.now(),
      });
      exibirFeedback('sucesso', 'PIN de sincronização gravado com sucesso no celular.');
    } catch (err: any) {
      exibirFeedback('erro', 'Falha ao gravar PIN.');
    } finally {
      setSalvandoPin(false);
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
      'Deseja baixar e restaurar todos os dados da nuvem para este celular? Os registros locais serão atualizados pelos mais recentes.'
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
    } catch (err: any) {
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

  return (
    <div className="space-y-4">
      {/* CABEÇALHO */}
      <div className="flex items-center gap-2 pb-2 border-b border-zinc-800">
        <div className="bg-zinc-800 border border-zinc-700 text-zinc-300 p-2 rounded-xl">
          <Settings className="w-5 h-5 text-emerald-400" />
        </div>
        <div>
          <h1 className="text-base font-black text-white">Configurações & Ajustes</h1>
          <p className="text-xs text-zinc-400">Tarifa, nuvem Neon Postgres e backup local</p>
        </div>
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
          <span>Tarifa Contratual Base (por viagem)</span>
        </div>

        <p className="text-xs text-zinc-400">
          Valor pago pela Fadel Transportes por viagem de transbordo realizada na vila de Pipa.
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

      {/* SEÇÃO 2: NUVEM NEON POSTGRES & PIN DE SEGURANÇA */}
      <section className="bg-[#18181B] border border-[#27272A] p-4 rounded-2xl space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold text-zinc-300 uppercase tracking-wide">
          <KeyRound className="w-4 h-4 text-amber-400" />
          <span>Sincronização na Nuvem (Neon Serverless)</span>
        </div>

        <p className="text-xs text-zinc-400">
          Insira o PIN de acesso da sua operação para autorizar o envio seguro de dados e o OCR.
        </p>

        <div className="flex gap-2">
          <input
            type="password"
            placeholder="PIN de acesso (opcional)"
            value={pinAcesso}
            onChange={e => setPinAcesso(e.target.value)}
            className="flex-1 bg-[#101013] border border-zinc-700 focus:border-amber-400 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold text-white focus:outline-none"
          />

          <button
            type="button"
            disabled={salvandoPin}
            onClick={handleSalvarPin}
            className="px-4 bg-zinc-800 hover:bg-zinc-700 active:bg-zinc-600 text-zinc-200 font-bold text-xs rounded-xl flex items-center gap-1 border border-zinc-700"
          >
            <span>Gravar PIN</span>
          </button>
        </div>

        {/* BOTÕES DE SINCRONIZAÇÃO E RESTAURAÇÃO */}
        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-800">
          <button
            type="button"
            disabled={isSyncing}
            onClick={handleSincronizarAgora}
            className="min-h-[48px] bg-emerald-600/90 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-40 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition shadow"
          >
            <CloudUpload className={`w-4 h-4 ${isSyncing ? 'animate-bounce' : ''}`} />
            <span>{isSyncing ? 'Sincronizando...' : 'Sincronizar Agora'}</span>
          </button>

          <button
            type="button"
            disabled={isRestoring}
            onClick={handleRestaurarNuvem}
            className="min-h-[48px] bg-zinc-800 hover:bg-zinc-700 active:bg-zinc-600 disabled:opacity-40 text-zinc-200 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition border border-zinc-700"
          >
            <CloudDownload className={`w-4 h-4 ${isRestoring ? 'animate-spin' : ''}`} />
            <span>{isRestoring ? 'Restaurando...' : 'Restaurar Nuvem'}</span>
          </button>
        </div>
      </section>

      {/* SEÇÃO 3: BACKUP LOCAL DE EMERGÊNCIA (PERDA ZERO) */}
      <section className="bg-[#18181B] border border-[#27272A] p-4 rounded-2xl space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold text-zinc-300 uppercase tracking-wide">
          <HardDrive className="w-4 h-4 text-sky-400" />
          <span>Backup de Emergência Local (.JSON)</span>
        </div>

        <p className="text-xs text-zinc-400 leading-relaxed">
          Gere uma cópia completa de todos os mapas e quinzenas para guardar no celular ou compartilhar. Não requer internet.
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
            <span>Baixar Backup (.json)</span>
          </button>

          <button
            type="button"
            onClick={() => inputFileBackupRef.current?.click()}
            className="min-h-[48px] bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 active:bg-zinc-700 text-zinc-300 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition"
          >
            <Upload className="w-4 h-4" />
            <span>Importar Backup (.json)</span>
          </button>
        </div>
      </section>

      {/* SEÇÃO 4: AUDITORIA DO BANCO LOCAL INDEXEDDB */}
      <section className="bg-[#121215] border border-zinc-800 p-4 rounded-2xl space-y-2.5">
        <div className="flex items-center justify-between text-xs font-bold text-zinc-400 uppercase tracking-wide">
          <span className="flex items-center gap-1.5">
            <Database className="w-4 h-4 text-emerald-400" />
            <span>Status do Banco Local (IndexedDB)</span>
          </span>
          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
              storagePersistido
                ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                : 'bg-zinc-800 text-zinc-400'
            }`}
          >
            {storagePersistido ? 'Blindado (Persisted)' : 'Padrão'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs font-mono">
          <div className="bg-[#18181B] p-2.5 rounded-xl border border-zinc-800">
            <span className="block text-[10px] text-zinc-500 font-sans">Mapas Cadastrados:</span>
            <span className="text-base font-bold text-white">
              {stats?.mapasAtivos || 0}{' '}
              <span className="text-[10px] text-zinc-500 font-normal">({stats?.totalMapas} no banco)</span>
            </span>
          </div>

          <div className="bg-[#18181B] p-2.5 rounded-xl border border-zinc-800">
            <span className="block text-[10px] text-zinc-500 font-sans">Quinzenas Criadas:</span>
            <span className="text-base font-bold text-white">{stats?.totalQuinzenas || 0}</span>
          </div>

          <div className="bg-[#18181B] p-2.5 rounded-xl border border-zinc-800">
            <span className="block text-[10px] text-zinc-500 font-sans">Catálogo de Clientes:</span>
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
