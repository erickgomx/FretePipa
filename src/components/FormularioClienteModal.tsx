'use client';

import React, { useState, useEffect } from 'react';
import { CatalogoCliente } from '@/types/domain';
import { db } from '@/db/localDb';
import { agendarSincronizacaoSilenciosa } from '@/services/syncEngine';
import {
  X,
  Check,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';

interface FormularioClienteModalProps {
  clienteParaEditar?: CatalogoCliente | null;
  aoFechar: () => void;
  aoSalvarSucesso: (cliente: CatalogoCliente) => void;
}

export function FormularioClienteModal({
  clienteParaEditar,
  aoFechar,
  aoSalvarSucesso,
}: FormularioClienteModalProps) {
  const [codigo, setCodigo] = useState<string>('');
  const [nome, setNome] = useState<string>('');
  const [endereco, setEndereco] = useState<string>('');
  const [bairro, setBairro] = useState<string>('PIPA');
  const [pertenceAPipa, setPertenceAPipa] = useState<boolean>(true);
  const [motivoBanimento, setMotivoBanimento] = useState<string>('');
  const [isSalvando, setIsSalvando] = useState<boolean>(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (clienteParaEditar) {
      setCodigo(clienteParaEditar.codigo);
      setNome(clienteParaEditar.nome);
      setEndereco(clienteParaEditar.endereco || '');
      setBairro(clienteParaEditar.bairro || 'PIPA');
      setPertenceAPipa(clienteParaEditar.pertenceAPipa !== false);
      setMotivoBanimento(clienteParaEditar.motivoBanimento || '');
    }
  }, [clienteParaEditar]);

  const dispararVibracao = (duracao: number = 30) => {
    if (typeof window !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(duracao);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const codigoLimpo = codigo.trim();
    const nomeLimpo = nome.trim().toUpperCase();

    if (!codigoLimpo) {
      setErro('Informe o código numérico do cliente.');
      return;
    }

    if (!nomeLimpo) {
      setErro('Informe o nome do estabelecimento.');
      return;
    }

    dispararVibracao(40);
    setIsSalvando(true);
    setErro(null);

    try {
      const clienteAtualizado: CatalogoCliente = {
        codigo: codigoLimpo,
        nome: nomeLimpo,
        endereco: endereco.trim() || undefined,
        bairro: bairro.trim().toUpperCase() || 'PIPA',
        pertenceAPipa,
        motivoBanimento: !pertenceAPipa ? motivoBanimento.trim() || 'Fora da rota de transbordo' : undefined,
        frequenciaUso: clienteParaEditar?.frequenciaUso || 0,
        sincronizado: false,
        deletado: false,
        atualizadoEm: Date.now(),
      };

      await db.catalogoClientes.put(clienteAtualizado);
      agendarSincronizacaoSilenciosa(500);

      aoSalvarSucesso(clienteAtualizado);
      aoFechar();
    } catch (err: any) {
      console.error('Erro ao salvar cliente:', err);
      setErro(err.message || 'Falha ao salvar dados do cliente.');
    } finally {
      setIsSalvando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-[#141417] border border-zinc-800 w-full max-w-md rounded-t-3xl sm:rounded-2xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden">
        {/* CABEÇALHO */}
        <div className="px-4 py-3.5 border-b border-zinc-800 flex items-center justify-between">
          <h2 className="text-base font-bold text-white">
            {clienteParaEditar ? `Editar Cliente #${clienteParaEditar.codigo}` : 'Novo Cliente'}
          </h2>
          <button
            type="button"
            onClick={aoFechar}
            className="p-1.5 text-zinc-400 hover:text-white bg-zinc-800/80 rounded-lg transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* CORPO */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {erro && (
            <div className="p-3 bg-rose-950/60 border border-rose-800 text-rose-300 text-xs rounded-xl font-medium flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{erro}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1">
                Código *
              </label>
              <input
                type="text"
                inputMode="numeric"
                disabled={Boolean(clienteParaEditar)}
                value={codigo}
                onChange={e => setCodigo(e.target.value.replace(/\D/g, ''))}
                placeholder="Ex: 78447"
                className="w-full bg-[#0E0E11] border border-zinc-800 disabled:opacity-50 rounded-xl px-3.5 py-2.5 font-mono font-bold text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1">
                Bairro
              </label>
              <input
                type="text"
                value={bairro}
                onChange={e => setBairro(e.target.value.toUpperCase())}
                placeholder="PIPA"
                className="w-full bg-[#0E0E11] border border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs font-bold text-white uppercase focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-300 mb-1">
              Nome do Estabelecimento *
            </label>
            <input
              type="text"
              value={nome}
              onChange={e => setNome(e.target.value.toUpperCase())}
              placeholder="Ex: RESTAURANTE TRIO RESTO GRILL"
              className="w-full bg-[#0E0E11] border border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs font-bold text-white uppercase focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-300 mb-1">
              Endereço / Referência
            </label>
            <input
              type="text"
              value={endereco}
              onChange={e => setEndereco(e.target.value)}
              placeholder="Ex: Rua do Céu, 25"
              className="w-full bg-[#0E0E11] border border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
              Rota de Transbordo
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  dispararVibracao(20);
                  setPertenceAPipa(true);
                }}
                className={`p-3 rounded-xl border text-left transition flex items-center gap-2 ${
                  pertenceAPipa
                    ? 'bg-emerald-950/50 border-emerald-500 text-emerald-300 font-bold'
                    : 'bg-[#0E0E11] border-zinc-800 text-zinc-400'
                }`}
              >
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="text-xs">Pertence a Pipa</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  dispararVibracao(25);
                  setPertenceAPipa(false);
                }}
                className={`p-3 rounded-xl border text-left transition flex items-center gap-2 ${
                  !pertenceAPipa
                    ? 'bg-rose-950/50 border-rose-500 text-rose-300 font-bold'
                    : 'bg-[#0E0E11] border-zinc-800 text-zinc-400'
                }`}
              >
                <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
                <span className="text-xs">Banido (Fora)</span>
              </button>
            </div>
          </div>

          {!pertenceAPipa && (
            <div>
              <label className="block text-xs font-semibold text-rose-300 mb-1">
                Motivo do banimento
              </label>
              <input
                type="text"
                value={motivoBanimento}
                onChange={e => setMotivoBanimento(e.target.value)}
                placeholder="Ex: Fica em Tibau Sede"
                className="w-full bg-[#0E0E11] border border-rose-900/80 rounded-xl px-3.5 py-2 text-xs text-rose-200 focus:outline-none focus:border-rose-500"
              />
            </div>
          )}
        </form>

        {/* RODAPÉ */}
        <div className="p-3 border-t border-zinc-800 bg-[#101013]">
          <button
            type="button"
            disabled={isSalvando}
            onClick={handleSubmit}
            className="w-full min-h-[46px] bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-40 text-white font-bold text-sm rounded-xl flex items-center justify-center gap-2 transition"
          >
            <Check className="w-4 h-4" />
            <span>{isSalvando ? 'Salvando...' : 'Salvar Cliente'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
