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
  calcularEstimativaFretes,
} from '@/services/mapaService';
import {
  X,
  Plus,
  Minus,
  Check,
  Truck,
  Beer,
  Package,
  Layers,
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
  const [pesoTotalInput, setPesoTotalInput] = useState<string>('');
  const [clientesFrequentes, setClientesFrequentes] = useState<CatalogoCliente[]>([]);
  const [isSalvando, setIsSalvando] = useState<boolean>(false);
  const [erroValidacao, setErroValidacao] = useState<string | null>(null);

  const inputCodigoRef = useRef<HTMLInputElement>(null);

  const motoristasSugeridos = ['DIOGO', 'PAULO', 'MARCOS', 'ERISVALDO'];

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
        setPesoTotalInput(
          mapaParaEditar.pesoTotalPipaKg ? String(mapaParaEditar.pesoTotalPipaKg) : ''
        );
      } else {
        const ultMotorista = await obterUltimoMotorista();
        setMotorista(ultMotorista);
        setQuantidadeViagens(4);
      }
    }
    carregarDadosIniciais();
  }, [mapaParaEditar]);

  const dispararVibracao = (duracao: number = 30) => {
    if (typeof window !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(duracao);
    }
  };

  const pesoNumero = useMemo(() => {
    const parsed = parseFloat(pesoTotalInput.replace(',', '.'));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }, [pesoTotalInput]);

  const estimativaFrete = useMemo(
    () => calcularEstimativaFretes(tipoCarga, pesoNumero, tarifaUnitarioCentavos),
    [tipoCarga, pesoNumero, tarifaUnitarioCentavos]
  );

  const handleSelecionarTipoCarga = (tipo: TipoCarga) => {
    dispararVibracao(20);
    setTipoCarga(tipo);
    if (!mapaParaEditar) {
      const est = calcularEstimativaFretes(tipo, pesoNumero, tarifaUnitarioCentavos);
      setQuantidadeViagens(est.viagensSugeridas);
    }
  };

  const handleMudarPeso = (valor: string) => {
    setPesoTotalInput(valor);
    if (!mapaParaEditar) {
      const parsed = parseFloat(valor.replace(',', '.'));
      const peso = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
      const est = calcularEstimativaFretes(tipoCarga, peso, tarifaUnitarioCentavos);
      setQuantidadeViagens(est.viagensSugeridas);
    }
  };

  const handleAlterarViagens = (delta: number) => {
    dispararVibracao(30);
    setQuantidadeViagens(prev => Math.max(1, Math.min(50, prev + delta)));
  };

  const handleAdicionarCodigo = useCallback((texto: string) => {
    if (!texto.trim()) return;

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

  useEffect(() => {
    const limpo = inputCodigo.trim();
    if (!limpo) return;

    const timer = setTimeout(() => {
      handleAdicionarCodigo(limpo);
    }, 2000);

    return () => clearTimeout(timer);
  }, [inputCodigo, handleAdicionarCodigo]);

  const handleRemoverCodigo = (codigoParaRemover: string) => {
    dispararVibracao(20);
    setCodigosClientes(prev => prev.filter(c => c !== codigoParaRemover));
  };

  const handleToggleClienteFrequente = (codigo: string) => {
    dispararVibracao(20);
    if (codigosClientes.includes(codigo)) {
      handleRemoverCodigo(codigo);
    } else {
      setCodigosClientes(prev => [...prev, codigo]);
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErroValidacao(null);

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

    dispararVibracao(50);
    setIsSalvando(true);

    try {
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
          pesoTotalPipaKg: pesoNumero > 0 ? pesoNumero : undefined,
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
          pesoTotalPipaKg: pesoNumero > 0 ? pesoNumero : undefined,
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
          pesoTotalPipaKg: pesoNumero > 0 ? pesoNumero : undefined,
          observacoes: observacoes.trim(),
        });
        aoSalvarSucesso(novo);
      }
      aoFechar();
    } catch (err: any) {
      console.error('Erro ao salvar mapa:', err);
      setErroValidacao(err.message || 'Falha ao gravar mapa.');
    } finally {
      setIsSalvando(false);
    }
  };

  const valorTotalPrevisto = calcularTotalCentavos(quantidadeViagens, tarifaUnitarioCentavos);

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-[#141417] border border-zinc-800 w-full max-w-lg sm:max-w-xl rounded-t-3xl sm:rounded-2xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden">
        {/* CABEÇALHO */}
        <div className="px-4 py-3.5 border-b border-zinc-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-white">
              {mapaParaEditar
                ? `Editar Mapa ${mapaParaEditar.numeroMapa}`
                : outrosMapasNoDia && outrosMapasNoDia.length > 0
                ? `Novo Mapa (${outrosMapasNoDia.length + 1}º caminhão do dia)`
                : 'Novo Mapa'}
            </h2>
          </div>

          <button
            type="button"
            onClick={aoFechar}
            className="p-1.5 text-zinc-400 hover:text-white bg-zinc-800/80 rounded-lg transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* CORPO */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 space-y-4">
          {erroValidacao && (
            <div className="p-3 bg-rose-950/60 border border-rose-800 text-rose-300 text-xs rounded-xl font-medium">
              {erroValidacao}
            </div>
          )}

          {outrosMapasNoDia && outrosMapasNoDia.length > 0 && !mapaParaEditar && (
            <div className="p-3 bg-amber-950/30 border border-amber-800/50 rounded-xl text-xs text-amber-200 flex items-start gap-2">
              <Truck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-amber-300">
                  Já {outrosMapasNoDia.length === 1 ? 'existe 1 mapa' : `existem ${outrosMapasNoDia.length} mapas`} nesta data:{' '}
                </span>
                {outrosMapasNoDia.map(m => `${m.numeroMapa} (${m.motorista})`).join(', ')}.
              </div>
            </div>
          )}

          {/* NÚMERO DO MAPA E DATA */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1">
                Número do Mapa
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                placeholder="Ex: 76466"
                value={numeroMapa}
                onChange={e => setNumeroMapa(e.target.value)}
                className="w-full bg-[#0E0E11] border border-zinc-800 focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold text-white placeholder-zinc-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1">
                Data
              </label>
              <input
                type="date"
                required
                value={dataOperacao}
                onChange={e => setDataOperacao(e.target.value)}
                className="w-full bg-[#0E0E11] border border-zinc-800 focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-sm font-bold text-white focus:outline-none"
              />
            </div>
          </div>

          {/* MOTORISTA */}
          <div>
            <label className="block text-xs font-semibold text-zinc-300 mb-1">
              Motorista
            </label>
            <input
              type="text"
              required
              placeholder="Ex: DIOGO"
              value={motorista}
              onChange={e => setMotorista(e.target.value.toUpperCase())}
              className="w-full bg-[#0E0E11] border border-zinc-800 focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-sm font-bold text-white placeholder-zinc-600 focus:outline-none uppercase"
            />
            <div className="flex items-center gap-1.5 mt-2 overflow-x-auto pb-1">
              {motoristasSugeridos.map(nome => (
                <button
                  key={nome}
                  type="button"
                  onClick={() => {
                    dispararVibracao(20);
                    setMotorista(nome);
                  }}
                  className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition ${
                    motorista === nome
                      ? 'bg-emerald-950/80 border-emerald-600 text-emerald-300'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {nome}
                </button>
              ))}
            </div>
          </div>

          {/* TIPO DE CARGA E VIAGENS */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1">
                Tipo de Carga
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSelecionarTipoCarga('retornavel')}
                  className={`flex flex-col items-center justify-center gap-1 p-2.5 rounded-xl border text-xs font-semibold transition ${
                    tipoCarga === 'retornavel'
                      ? 'bg-amber-950/70 border-amber-500 text-amber-300'
                      : 'bg-[#0E0E11] border-zinc-800 text-zinc-400'
                  }`}
                >
                  <Beer className="w-4 h-4 text-amber-400" />
                  <span>Retorn.</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelecionarTipoCarga('descartavel')}
                  className={`flex flex-col items-center justify-center gap-1 p-2.5 rounded-xl border text-xs font-semibold transition ${
                    tipoCarga === 'descartavel'
                      ? 'bg-sky-950/70 border-sky-500 text-sky-300'
                      : 'bg-[#0E0E11] border-zinc-800 text-zinc-400'
                  }`}
                >
                  <Package className="w-4 h-4 text-sky-400" />
                  <span>Descart.</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelecionarTipoCarga('mista')}
                  className={`flex flex-col items-center justify-center gap-1 p-2.5 rounded-xl border text-xs font-semibold transition ${
                    tipoCarga === 'mista'
                      ? 'bg-purple-950/70 border-purple-500 text-purple-300'
                      : 'bg-[#0E0E11] border-zinc-800 text-zinc-400'
                  }`}
                >
                  <Layers className="w-4 h-4 text-purple-400" />
                  <span>Mista</span>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1">
                Viagens ({formatarMoeda(valorTotalPrevisto)})
              </label>
              <div className="flex items-center justify-between gap-2 bg-[#0E0E11] p-1.5 rounded-xl border border-zinc-800">
                <button
                  type="button"
                  disabled={quantidadeViagens <= 1}
                  onClick={() => handleAlterarViagens(-1)}
                  className="w-11 h-11 flex items-center justify-center bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-amber-300 rounded-lg transition active:scale-95"
                >
                  <Minus className="w-5 h-5" />
                </button>

                <div className="text-center flex-1">
                  <span className="text-xl font-black text-amber-400 font-mono">
                    {quantidadeViagens}v
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => handleAlterarViagens(1)}
                  className="w-11 h-11 flex items-center justify-center bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg transition active:scale-95"
                >
                  <Plus className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>

          {/* PESO OPCIONAL E ESTIMATIVA AUTOMÁTICA DE FRETE */}
          <div className="bg-[#0E0E11] border border-zinc-800 rounded-xl p-3 space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <label className="text-xs font-semibold text-zinc-300 shrink-0">
                  Peso Pipa (kg):
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  placeholder="Opcional (ex: 3200)"
                  value={pesoTotalInput}
                  onChange={e => handleMudarPeso(e.target.value)}
                  className="w-36 bg-[#141417] border border-zinc-700 focus:border-emerald-500 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-white placeholder-zinc-600 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px]">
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
            </div>
          </div>

          {/* CÓDIGOS DOS CLIENTES */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-zinc-300">
                Clientes de Pipa ({codigosClientes.length})
              </label>
              <span className="text-[11px] text-zinc-500">
                Digite o código e pressione Enter
              </span>
            </div>

            <div className="flex gap-2">
              <input
                ref={inputCodigoRef}
                type="text"
                inputMode="numeric"
                placeholder="Código (ex: 8834 4006...)"
                value={inputCodigo}
                onChange={e => setInputCodigo(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ' || e.key === ',') {
                    e.preventDefault();
                    handleAdicionarCodigo(inputCodigo);
                  }
                }}
                className="flex-1 bg-[#0E0E11] border border-zinc-800 focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold text-amber-400 placeholder-zinc-600 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => handleAdicionarCodigo(inputCodigo)}
                className="px-3.5 bg-zinc-800 hover:bg-zinc-700 text-white font-semibold text-xs rounded-xl flex items-center gap-1"
              >
                <Plus className="w-4 h-4" />
                <span>Incluir</span>
              </button>
            </div>

            {codigosClientes.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2 max-h-32 overflow-y-auto p-2 bg-[#0E0E11] border border-zinc-800 rounded-xl">
                {codigosClientes.map(codigo => {
                  const nome = mapaNomesClientes.get(codigo);
                  return (
                    <span
                      key={codigo}
                      className="flex items-center gap-1.5 bg-zinc-900 text-zinc-200 border border-zinc-800 px-2 py-1 rounded-lg text-xs"
                    >
                      <span className="font-mono font-bold text-amber-400">#{codigo}</span>
                      {nome && <span className="truncate max-w-[120px] text-[11px]">{nome}</span>}
                      <button
                        type="button"
                        onClick={() => handleRemoverCodigo(codigo)}
                        className="text-zinc-500 hover:text-rose-400"
                        aria-label={`Remover cliente ${codigo}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            {clientesFrequentes.length > 0 && (
              <div className="mt-2.5">
                <span className="block text-[11px] font-medium text-zinc-400 mb-1.5">
                  Frequentes (toque para marcar):
                </span>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  {clientesFrequentes.map(c => {
                    const ativo = codigosClientes.includes(c.codigo);
                    return (
                      <button
                        key={c.codigo}
                        type="button"
                        onClick={() => handleToggleClienteFrequente(c.codigo)}
                        className={`text-[11px] font-medium px-2 py-1 rounded-lg border transition ${
                          ativo
                            ? 'bg-emerald-950/80 border-emerald-600 text-emerald-300 font-semibold'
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

          {/* OBSERVAÇÕES */}
          <div>
            <label className="block text-xs font-semibold text-zinc-400 mb-1">
              Observações (Opcional)
            </label>
            <input
              type="text"
              placeholder="Ex: Carga mista, chuva..."
              value={observacoes}
              onChange={e => setObservacoes(e.target.value)}
              className="w-full bg-[#0E0E11] border border-zinc-800 focus:border-emerald-500 rounded-xl px-3.5 py-2 text-xs text-white placeholder-zinc-600 focus:outline-none"
            />
          </div>
        </form>

        {/* RODAPÉ */}
        <div className="p-3 border-t border-zinc-800 bg-[#101013]">
          <button
            type="button"
            disabled={isSalvando}
            onClick={() => handleSubmit()}
            className="w-full min-h-[48px] flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-50 text-white text-sm font-bold rounded-xl transition active:scale-[0.99]"
          >
            <Check className="w-4 h-4" />
            <span>
              {isSalvando
                ? 'Salvando...'
                : mapaParaEditar
                ? 'Salvar Alterações'
                : `Salvar Mapa (${quantidadeViagens}v • ${formatarMoeda(valorTotalPrevisto)})`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
