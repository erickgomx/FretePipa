'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/localDb';
import {
  MapaEntrega,
  TipoCarga,
  formatarMoeda,
  calcularTotalCentavos,
  TARIFA_PADRAO_CENTAVOS,
  CatalogoCliente,
} from '@/types/domain';
import {
  criarMapa,
  atualizarMapa,
  obterTarifaPadrao,
  obterUltimoMotorista,
  obterClientesFrequentes,
  formatarDataISO,
} from '@/services/mapaService';
import {
  X,
  Plus,
  Minus,
  Check,
  Truck,
  Hash,
  Calendar,
  Beer,
  Package,
  Layers,
  Sparkles,
} from 'lucide-react';

interface FormularioMapaModalProps {
  mapaParaEditar?: MapaEntrega | null;
  aoFechar: () => void;
  aoSalvarSucesso: (mapa: MapaEntrega) => void;
}

export function FormularioMapaModal({
  mapaParaEditar,
  aoFechar,
  aoSalvarSucesso,
}: FormularioMapaModalProps) {
  const [numeroMapa, setNumeroMapa] = useState<string>('');
  const [motorista, setMotorista] = useState<string>('DIOGO');
  const [dataOperacao, setDataOperacao] = useState<string>(formatarDataISO());
  const [tipoCarga, setTipoCarga] = useState<TipoCarga>('retornavel');
  const [quantidadeViagens, setQuantidadeViagens] = useState<number>(4);
  const [tarifaUnitarioCentavos, setTarifaUnitarioCentavos] = useState<number>(TARIFA_PADRAO_CENTAVOS);
  const [codigosClientes, setCodigosClientes] = useState<string[]>([]);
  const [inputCodigo, setInputCodigo] = useState<string>('');
  const [observacoes, setObservacoes] = useState<string>('');
  const [clientesFrequentes, setClientesFrequentes] = useState<CatalogoCliente[]>([]);
  const [isSalvando, setIsSalvando] = useState<boolean>(false);
  const [erroValidacao, setErroValidacao] = useState<string | null>(null);

  const inputCodigoRef = useRef<HTMLInputElement>(null);

  const motoristasSugeridos = ['DIOGO', 'PAULO', 'MARCOS', 'ERISVALDO'];

  // Busca todos os clientes do catálogo local para vincular código ao nome do cliente
  const todosClientesCatalogo = useLiveQuery(async () => {
    try {
      return await db.catalogoClientes.filter(c => !c.deletado).toArray();
    } catch {
      return [];
    }
  }, []);

  const mapaNomesClientes = useMemo(() => {
    const mapa = new Map<string, string>();
    if (todosClientesCatalogo) {
      for (const c of todosClientesCatalogo) {
        mapa.set(c.codigo, c.nome);
      }
    }
    return mapa;
  }, [todosClientesCatalogo]);

  // Busca outros mapas já cadastrados na mesma data para controle de múltiplos caminhões
  const outrosMapasNoDia = useLiveQuery(async () => {
    try {
      if (!dataOperacao) return [];
      const todos = await db.mapas
        .filter(m => !m.deletado && m.dataOperacao === dataOperacao)
        .toArray();
      if (mapaParaEditar) {
        return todos.filter(m => m.id !== mapaParaEditar.id);
      }
      return todos;
    } catch {
      return [];
    }
  }, [dataOperacao, mapaParaEditar]);

  // Carrega dados iniciais e clientes frequentes
  useEffect(() => {
    async function carregarDadosIniciais() {
      const tarifa = await obterTarifaPadrao();
      setTarifaUnitarioCentavos(tarifa);

      const freq = await obterClientesFrequentes(16);
      setClientesFrequentes(freq);

      if (mapaParaEditar) {
        setNumeroMapa(mapaParaEditar.numeroMapa);
        setMotorista(mapaParaEditar.motorista);
        setDataOperacao(mapaParaEditar.dataOperacao);
        setTipoCarga(mapaParaEditar.tipoCarga);
        setQuantidadeViagens(mapaParaEditar.quantidadeViagens);
        setTarifaUnitarioCentavos(mapaParaEditar.valorUnitarioCentavos);
        setCodigosClientes(mapaParaEditar.codigosClientes || []);
        setObservacoes(mapaParaEditar.observacoes || '');
      } else {
        const ultMotorista = await obterUltimoMotorista();
        setMotorista(ultMotorista);
        setQuantidadeViagens(4);
      }
    }
    carregarDadosIniciais();
  }, [mapaParaEditar]);

  const dispararVibracao = (duracao: number = 35) => {
    if (typeof window !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(duracao);
    }
  };

  // Alterna tipo de carga e atualiza sugestão de viagens
  const handleSelecionarTipoCarga = (tipo: TipoCarga) => {
    dispararVibracao(25);
    setTipoCarga(tipo);
    if (!mapaParaEditar) {
      if (tipo === 'descartavel') {
        setQuantidadeViagens(2);
      } else if (tipo === 'retornavel') {
        setQuantidadeViagens(4);
      } else if (tipo === 'mista') {
        setQuantidadeViagens(4);
      }
    }
  };

  // Stepper viagens
  const handleAlterarViagens = (delta: number) => {
    dispararVibracao(40);
    setQuantidadeViagens(prev => Math.max(1, Math.min(50, prev + delta)));
  };

  // Adiciona código digitado ou lote de códigos colados
  const handleAdicionarCodigo = useCallback((texto: string) => {
    if (!texto.trim()) return;

    // Divide por espaços, vírgulas, ponto e vírgula ou quebras de linha
    const partes = texto
      .split(/[\s,;\n\r]+/)
      .map(p => p.trim())
      .filter(p => p.length > 0);

    if (partes.length === 0) return;

    dispararVibracao(20);
    setCodigosClientes(prev => {
      const novos = [...prev];
      for (const item of partes) {
        if (!novos.includes(item)) {
          novos.push(item);
        }
      }
      return novos;
    });

    setInputCodigo('');
  }, []);

  // Debounce de 2 segundos: se o usuário digitar o código e passar 2s sem alterar, adiciona automaticamente
  useEffect(() => {
    const limpo = inputCodigo.trim();
    if (!limpo) return;

    const timer = setTimeout(() => {
      handleAdicionarCodigo(limpo);
    }, 2000);

    return () => clearTimeout(timer);
  }, [inputCodigo, handleAdicionarCodigo]);

  // Remove chip de código
  const handleRemoverCodigo = (codigoParaRemover: string) => {
    dispararVibracao(20);
    setCodigosClientes(prev => prev.filter(c => c !== codigoParaRemover));
  };

  // Adiciona cliente frequente com 1 toque
  const handleToggleClienteFrequente = (codigo: string) => {
    dispararVibracao(25);
    if (codigosClientes.includes(codigo)) {
      handleRemoverCodigo(codigo);
    } else {
      setCodigosClientes(prev => [...prev, codigo]);
    }
  };

  // Submissão do formulário
  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErroValidacao(null);

    // Se houver algum código ainda no input, adiciona antes de salvar
    if (inputCodigo.trim()) {
      handleAdicionarCodigo(inputCodigo.trim());
    }

    if (!numeroMapa.trim()) {
      setErroValidacao('Informe o número do mapa.');
      return;
    }

    if (!motorista.trim()) {
      setErroValidacao('Informe o nome do motorista.');
      return;
    }

    dispararVibracao(60);
    setIsSalvando(true);

    try {
      // Mescla códigos de clientes com nomes e dados do catálogo local
      const clientesDetalhados = codigosClientes.map(codigo => {
        const c = todosClientesCatalogo?.find(cli => cli.codigo === codigo);
        return {
          codigo,
          nome: c ? c.nome : `Cliente ${codigo}`,
          endereco: c?.endereco,
          bairro: c?.bairro || 'PIPA',
          temRetornavel: tipoCarga === 'retornavel' || tipoCarga === 'mista',
        };
      });

      if (mapaParaEditar) {
        await atualizarMapa({
          id: mapaParaEditar.id,
          numeroMapa: numeroMapa.trim(),
          motorista: motorista.trim().toUpperCase(),
          dataOperacao,
          tipoCarga,
          quantidadeViagens,
          valorUnitarioCentavos: tarifaUnitarioCentavos,
          codigosClientes,
          clientesDetalhados,
          observacoes: observacoes.trim(),
        });
        aoSalvarSucesso({
          ...mapaParaEditar,
          numeroMapa: numeroMapa.trim(),
          motorista: motorista.trim().toUpperCase(),
          dataOperacao,
          tipoCarga,
          quantidadeViagens,
          valorTotalCentavos: calcularTotalCentavos(quantidadeViagens, tarifaUnitarioCentavos),
          codigosClientes,
          clientesDetalhados,
          observacoes: observacoes.trim(),
        });
      } else {
        const novo = await criarMapa({
          numeroMapa: numeroMapa.trim(),
          motorista: motorista.trim().toUpperCase(),
          dataOperacao,
          tipoCarga,
          quantidadeViagens,
          valorUnitarioCentavos: tarifaUnitarioCentavos,
          codigosClientes,
          clientesDetalhados,
          observacoes: observacoes.trim(),
        });
        aoSalvarSucesso(novo);
      }
      aoFechar();
    } catch (err: any) {
      console.error('Erro ao salvar mapa:', err);
      setErroValidacao(err.message || 'Falha ao gravar mapa no banco local.');
    } finally {
      setIsSalvando(false);
    }
  };

  const valorTotalPrevisto = calcularTotalCentavos(quantidadeViagens, tarifaUnitarioCentavos);

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-[#18181B] border border-[#27272A] w-full max-w-lg rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* CABEÇALHO DO MODAL */}
        <div className="bg-[#202025] px-4 py-3.5 border-b border-[#2B2B30] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 p-2 rounded-xl">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-white">
                {mapaParaEditar
                  ? `Editar Mapa ${mapaParaEditar.numeroMapa}`
                  : outrosMapasNoDia && outrosMapasNoDia.length > 0
                  ? `Novo Mapa (Caminhão #${outrosMapasNoDia.length + 1} do Dia)`
                  : 'Lançar Novo Mapa / Caminhão'}
              </h2>
              <p className="text-[11px] text-zinc-400 font-medium">
                {outrosMapasNoDia && outrosMapasNoDia.length > 0 && !mapaParaEditar
                  ? `Já temos ${outrosMapasNoDia.length} caminhão(ões) nesta data`
                  : 'Entrada expressa para o caderno operacional'}
              </p>
            </div>
          </div>

          <button
            onClick={aoFechar}
            className="p-2 text-zinc-400 hover:text-white bg-zinc-800 rounded-full transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* CORPO DO FORMULÁRIO (SCROLLÁVEL) */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 space-y-4">
          {erroValidacao && (
            <div className="p-3 bg-rose-950/60 border border-rose-800 text-rose-300 text-xs rounded-xl font-medium">
              {erroValidacao}
            </div>
          )}

          {/* AVISO DE MÚLTIPLOS CAMINHÕES NESTA MESMA DATA */}
          {outrosMapasNoDia && outrosMapasNoDia.length > 0 && !mapaParaEditar && (
            <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-xs text-amber-200 space-y-1">
              <div className="flex items-center gap-2 font-bold text-amber-300">
                <Truck className="w-4 h-4 text-amber-400" />
                <span>
                  {outrosMapasNoDia.length === 1
                    ? '1 caminhão já registrado nesta data:'
                    : `${outrosMapasNoDia.length} caminhões já registrados nesta data:`}
                </span>
              </div>
              <div className="text-[11px] text-zinc-300 space-y-0.5 pl-6">
                {outrosMapasNoDia.map((m, idx) => (
                  <div key={m.id}>
                    • Caminhão #{idx + 1}: Mapa <strong className="text-white">{m.numeroMapa}</strong> ({m.motorista}) — {m.quantidadeViagens} viagens
                  </div>
                ))}
              </div>
              <p className="text-[10px] text-zinc-400 pl-6 pt-0.5">
                Este novo mapa será somado como o <strong>Caminhão #{outrosMapasNoDia.length + 1}</strong> do dia.
              </p>
            </div>
          )}

          {/* LINHA 1: NÚMERO DO MAPA E DATA */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1.5 uppercase tracking-wide">
                Número do Mapa
              </label>
              <div className="relative">
                <Hash className="absolute left-3 top-3.5 w-4 h-4 text-zinc-500" />
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  placeholder="Ex: 76466"
                  value={numeroMapa}
                  onChange={e => setNumeroMapa(e.target.value)}
                  className="w-full bg-[#101013] border border-[#2B2B30] focus:border-emerald-500 rounded-xl pl-9 pr-3 py-3 text-base font-black text-white placeholder-zinc-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1.5 uppercase tracking-wide">
                Data Operação
              </label>
              <div className="relative">
                <Calendar className="absolute left-3 top-3.5 w-4 h-4 text-zinc-500" />
                <input
                  type="date"
                  required
                  value={dataOperacao}
                  onChange={e => setDataOperacao(e.target.value)}
                  className="w-full bg-[#101013] border border-[#2B2B30] focus:border-emerald-500 rounded-xl pl-9 pr-3 py-3 text-sm font-bold text-white focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* LINHA 2: MOTORISTA COM CHIPS RÁPIDOS */}
          <div>
            <label className="block text-xs font-bold text-zinc-300 mb-1.5 uppercase tracking-wide">
              Motorista Fadel
            </label>
            <input
              type="text"
              required
              placeholder="Ex: DIOGO ou PAULO"
              value={motorista}
              onChange={e => setMotorista(e.target.value.toUpperCase())}
              className="w-full bg-[#101013] border border-[#2B2B30] focus:border-emerald-500 rounded-xl px-3.5 py-3 text-sm font-bold text-white placeholder-zinc-600 focus:outline-none uppercase"
            />
            {/* Chips rápidos de motoristas frequentes */}
            <div className="flex items-center gap-1.5 mt-2 overflow-x-auto pb-1">
              <span className="text-[11px] text-zinc-500 shrink-0 font-medium">Atalhos:</span>
              {motoristasSugeridos.map(nome => (
                <button
                  key={nome}
                  type="button"
                  onClick={() => {
                    dispararVibracao(20);
                    setMotorista(nome);
                  }}
                  className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border transition ${
                    motorista === nome
                      ? 'bg-emerald-950/80 border-emerald-600 text-emerald-300'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400 active:bg-zinc-800'
                  }`}
                >
                  {nome}
                </button>
              ))}
            </div>
          </div>

          {/* LINHA 3: TIPO DE CARGA (RETORNÁVEL / DESCARTÁVEL / MISTA) */}
          <div>
            <label className="block text-xs font-bold text-zinc-300 mb-1.5 uppercase tracking-wide">
              Tipo de Carga
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleSelecionarTipoCarga('retornavel')}
                className={`flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-xl border text-xs font-bold transition min-h-[56px] text-center ${
                  tipoCarga === 'retornavel'
                    ? 'bg-amber-950/70 border-amber-500 text-amber-300 shadow-md ring-1 ring-amber-500'
                    : 'bg-[#101013] border-zinc-800 text-zinc-400 active:bg-zinc-800'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <Beer className="w-4 h-4 text-amber-400" />
                  <span>Retornável</span>
                </div>
                <span className="text-[10px] text-zinc-400 font-normal">Grade (4v)</span>
              </button>

              <button
                type="button"
                onClick={() => handleSelecionarTipoCarga('descartavel')}
                className={`flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-xl border text-xs font-bold transition min-h-[56px] text-center ${
                  tipoCarga === 'descartavel'
                    ? 'bg-sky-950/70 border-sky-500 text-sky-300 shadow-md ring-1 ring-sky-500'
                    : 'bg-[#101013] border-zinc-800 text-zinc-400 active:bg-zinc-800'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <Package className="w-4 h-4 text-sky-400" />
                  <span>Descartável</span>
                </div>
                <span className="text-[10px] text-zinc-400 font-normal">Lata/Pet (2v)</span>
              </button>

              <button
                type="button"
                onClick={() => handleSelecionarTipoCarga('mista')}
                className={`flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-xl border text-xs font-bold transition min-h-[56px] text-center ${
                  tipoCarga === 'mista'
                    ? 'bg-purple-950/70 border-purple-500 text-purple-300 shadow-md ring-1 ring-purple-500'
                    : 'bg-[#101013] border-zinc-800 text-zinc-400 active:bg-zinc-800'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-purple-400" />
                  <span>Mista</span>
                </div>
                <span className="text-[10px] text-zinc-400 font-normal">Grade+Desc (4v)</span>
              </button>
            </div>
          </div>

          {/* LINHA 4: STEPPER GIGANTE DE QUANTIDADE DE VIAGENS */}
          <div className="bg-[#121215] border border-zinc-800 p-3.5 rounded-2xl">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-zinc-300 uppercase tracking-wide">
                Viagens Realizadas no Transbordo
              </span>
              <span className="text-[11px] text-zinc-400">
                Tarifa: {formatarMoeda(tarifaUnitarioCentavos)}/viagem
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 bg-[#1c1c21] p-2 rounded-xl border border-zinc-700/60">
              <button
                type="button"
                disabled={quantidadeViagens <= 1}
                onClick={() => handleAlterarViagens(-1)}
                className="w-14 h-14 flex items-center justify-center bg-zinc-800 hover:bg-zinc-700 active:bg-zinc-600 disabled:opacity-40 text-amber-300 rounded-xl transition active:scale-95"
              >
                <Minus className="w-6 h-6" />
              </button>

              <div className="text-center flex-1">
                <div className="text-3xl font-black text-amber-400 font-mono tracking-tight leading-none">
                  {quantidadeViagens} {quantidadeViagens === 1 ? 'VIAGEM' : 'VIAGENS'}
                </div>
                <div className="text-sm font-bold text-emerald-400 font-mono mt-1">
                  = {formatarMoeda(valorTotalPrevisto)}
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleAlterarViagens(1)}
                className="w-14 h-14 flex items-center justify-center bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white rounded-xl transition active:scale-95 shadow-lg shadow-emerald-950/50"
              >
                <Plus className="w-6 h-6" />
              </button>
            </div>
          </div>

          {/* LINHA 5: ENTRADA INTELIGENTE DE CÓDIGOS DE CLIENTES */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-bold text-zinc-300 uppercase tracking-wide">
                Códigos dos Clientes ({codigosClientes.length})
              </label>
              <span className="text-[11px] text-zinc-500">
                Adiciona após 2s ou Enter
              </span>
            </div>

            <div className="flex gap-2">
              <input
                ref={inputCodigoRef}
                type="text"
                inputMode="numeric"
                placeholder="Ex: 8834 4006 69008..."
                value={inputCodigo}
                onChange={e => setInputCodigo(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ' || e.key === ',') {
                    e.preventDefault();
                    handleAdicionarCodigo(inputCodigo);
                  }
                }}
                className="flex-1 bg-[#101013] border border-[#2B2B30] focus:border-emerald-500 rounded-xl px-3.5 py-3 text-sm font-mono font-bold text-amber-400 placeholder-zinc-600 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => handleAdicionarCodigo(inputCodigo)}
                className="px-4 bg-zinc-800 hover:bg-zinc-700 active:bg-zinc-600 text-white font-bold text-xs rounded-xl flex items-center gap-1 min-h-[48px]"
              >
                <Plus className="w-4 h-4" />
                <span>Adicionar</span>
              </button>
            </div>

            {/* CHIPS DE CÓDIGOS INSERIDOS VINCULADOS AO NOME DO CLIENTE */}
            {codigosClientes.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-2.5 max-h-36 overflow-y-auto p-2 bg-[#121215] border border-zinc-800 rounded-xl">
                {codigosClientes.map(codigo => {
                  const nome = mapaNomesClientes.get(codigo);
                  return (
                    <span
                      key={codigo}
                      className="flex items-center gap-1.5 bg-[#1a1a20] text-amber-300 border border-zinc-700/80 px-2.5 py-1.5 rounded-xl text-xs font-bold shadow-sm"
                    >
                      <span className="font-mono text-amber-400 bg-amber-950/60 border border-amber-800/60 px-1.5 py-0.5 rounded text-[11px]">
                        {codigo}
                      </span>
                      {nome && (
                        <span className="text-zinc-200 font-medium max-w-[130px] truncate text-[11px]">
                          {nome}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemoverCodigo(codigo)}
                        className="text-zinc-400 hover:text-rose-400 active:text-rose-500 p-0.5 ml-0.5"
                        aria-label={`Remover cliente ${codigo}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            {/* SELETOR RÁPIDO DE CLIENTES FREQUENTES DE PIPA */}
            {clientesFrequentes.length > 0 && (
              <div className="mt-3">
                <div className="flex items-center gap-1 text-[11px] font-bold text-zinc-400 mb-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  <span>Clientes Frequentes de Pipa (Toque para incluir):</span>
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  {clientesFrequentes.map(c => {
                    const ativo = codigosClientes.includes(c.codigo);
                    return (
                      <button
                        key={c.codigo}
                        type="button"
                        onClick={() => handleToggleClienteFrequente(c.codigo)}
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border transition ${
                          ativo
                            ? 'bg-emerald-950/80 border-emerald-600 text-emerald-300'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {c.codigo} • {c.nome}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* LINHA 6: OBSERVAÇÕES OPCIONAIS */}
          <div>
            <label className="block text-xs font-bold text-zinc-400 mb-1 uppercase tracking-wide">
              Observações (Opcional)
            </label>
            <input
              type="text"
              placeholder="Ex: Carga com paletes mistos, chuva forte..."
              value={observacoes}
              onChange={e => setObservacoes(e.target.value)}
              className="w-full bg-[#101013] border border-[#2B2B30] focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-zinc-600 focus:outline-none"
            />
          </div>
        </form>

        {/* RODAPÉ DO MODAL (BOTÃO DE AÇÃO GIGANTE TÁTIL min-h-[56px]) */}
        <div className="bg-[#202025] p-3 border-t border-[#2B2B30]">
          <button
            type="button"
            disabled={isSalvando}
            onClick={() => handleSubmit()}
            className="w-full min-h-[56px] flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-50 text-white text-base font-black rounded-2xl shadow-xl shadow-emerald-950/50 transition active:scale-[0.98]"
          >
            <Check className="w-5 h-5" />
            <span>
              {isSalvando
                ? 'GRAVANDO NO CELULAR...'
                : mapaParaEditar
                ? 'ATUALIZAR MAPA NO CADERNO'
                : `SALVAR NO CADERNO (${quantidadeViagens}V • ${formatarMoeda(valorTotalPrevisto)})`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
