'use client';

import React, { useState, useEffect } from 'react';
import { CatalogoCliente } from '@/types/domain';
import { db } from '@/db/localDb';
import { agendarSincronizacaoSilenciosa } from '@/services/syncEngine';
import {
  X,
  Check,
  Building2,
  Hash,
  MapPin,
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
      setErro('Informe o nome ou razão social do estabelecimento.');
      return;
    }

    dispararVibracao(50);
    setIsSalvando(true);
    setErro(null);

    try {
      // Cria ou atualiza cliente garantindo unicidade pela chave primária (código)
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

      // Upsert no IndexedDB (Dexie) - NUNCA duplica pois 'codigo' é a chave primária
      await db.catalogoClientes.put(clienteAtualizado);

      // Dispara sincronização silenciosa com a nuvem Neon se houver internet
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
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-[#18181B] border border-[#27272A] w-full max-w-md rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* CABEÇALHO */}
        <div className="bg-[#202025] px-4 py-3.5 border-b border-[#2B2B30] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 p-2 rounded-xl">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-white">
                {clienteParaEditar ? `Editar Cliente ${clienteParaEditar.codigo}` : 'Novo Cliente / Ponto de Venda'}
              </h2>
              <p className="text-[11px] text-zinc-400 font-medium">
                Controle de rota e filtro de transbordo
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

        {/* CORPO DO FORMULÁRIO */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {erro && (
            <div className="p-3 bg-rose-950/60 border border-rose-800 text-rose-300 text-xs rounded-xl font-medium flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{erro}</span>
            </div>
          )}

          {/* CÓDIGO E STATUS DE PIPA */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">
                Código Ambev *
              </label>
              <div className="relative">
                <Hash className="absolute left-3 top-3 w-4 h-4 text-zinc-500" />
                <input
                  type="text"
                  inputMode="numeric"
                  disabled={Boolean(clienteParaEditar)}
                  value={codigo}
                  onChange={e => setCodigo(e.target.value.replace(/\D/g, ''))}
                  placeholder="Ex: 78447"
                  className="w-full bg-[#101013] border border-zinc-700 disabled:opacity-50 rounded-xl pl-9 pr-3 py-2.5 font-mono font-bold text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">
                Bairro Base
              </label>
              <input
                type="text"
                value={bairro}
                onChange={e => setBairro(e.target.value.toUpperCase())}
                placeholder="PIPA"
                className="w-full bg-[#101013] border border-zinc-700 rounded-xl px-3 py-2.5 text-xs font-bold text-white uppercase focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {/* NOME DO ESTABELECIMENTO */}
          <div>
            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">
              Nome do Estabelecimento *
            </label>
            <input
              type="text"
              value={nome}
              onChange={e => setNome(e.target.value.toUpperCase())}
              placeholder="Ex: RESTAURANTE TRIO RESTO GRILL"
              className="w-full bg-[#101013] border border-zinc-700 rounded-xl px-3 py-2.5 text-xs font-bold text-white uppercase focus:outline-none focus:border-emerald-500"
            />
          </div>

          {/* ENDEREÇO / LOGRADOURO */}
          <div>
            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">
              Endereço / Referência
            </label>
            <div className="relative">
              <MapPin className="absolute left-3 top-3 w-4 h-4 text-zinc-500" />
              <input
                type="text"
                value={endereco}
                onChange={e => setEndereco(e.target.value)}
                placeholder="Ex: Rua do Céu, 25"
                className="w-full bg-[#101013] border border-zinc-700 rounded-xl pl-9 pr-3 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {/* CONTROLE RIGOROSO DE PERTENCIMENTO A PIPA (BANIMENTO / APROVAÇÃO) */}
          <div className="pt-2">
            <label className="block text-[11px] font-bold text-zinc-300 uppercase mb-2">
              Classificação de Transbordo (Praia da Pipa)
            </label>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  dispararVibracao(25);
                  setPertenceAPipa(true);
                }}
                className={`p-3 rounded-2xl border text-left transition flex flex-col justify-between gap-1.5 ${
                  pertenceAPipa
                    ? 'bg-emerald-950/40 border-emerald-500 text-emerald-300'
                    : 'bg-[#121215] border-zinc-800 text-zinc-500 hover:border-zinc-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <ShieldCheck className="w-5 h-5 text-emerald-400" />
                  {pertenceAPipa && <Check className="w-4 h-4 text-emerald-400 stroke-[3]" />}
                </div>
                <div>
                  <div className="font-black text-xs">PERTENCE A PIPA</div>
                  <div className="text-[10px] text-zinc-400 leading-tight">
                    Entra no cálculo de viagens
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  dispararVibracao(35);
                  setPertenceAPipa(false);
                }}
                className={`p-3 rounded-2xl border text-left transition flex flex-col justify-between gap-1.5 ${
                  !pertenceAPipa
                    ? 'bg-rose-950/40 border-rose-500 text-rose-300'
                    : 'bg-[#121215] border-zinc-800 text-zinc-500 hover:border-zinc-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <ShieldAlert className="w-5 h-5 text-rose-400" />
                  {!pertenceAPipa && <Check className="w-4 h-4 text-rose-400 stroke-[3]" />}
                </div>
                <div>
                  <div className="font-black text-xs">BANIDO (FORA DE PIPA)</div>
                  <div className="text-[10px] text-zinc-400 leading-tight">
                    Ignorado nas viagens
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* MOTIVO SE ESTIVER BANIDO */}
          {!pertenceAPipa && (
            <div className="p-3 bg-rose-950/20 border border-rose-900/60 rounded-2xl space-y-1.5 animate-in fade-in">
              <label className="block text-[11px] font-bold text-rose-300 uppercase">
                Motivo da exclusão / banimento
              </label>
              <input
                type="text"
                value={motivoBanimento}
                onChange={e => setMotivoBanimento(e.target.value)}
                placeholder="Ex: Fica em Tibau Sede, fora da vila de Pipa"
                className="w-full bg-[#101013] border border-rose-900/80 rounded-xl px-3 py-2 text-xs text-rose-200 focus:outline-none focus:border-rose-500"
              />
              <p className="text-[10px] text-zinc-400">
                💡 Este cliente será automaticamente ignorado em todas as próximas leituras por foto (OCR) e cadastros manuais.
              </p>
            </div>
          )}
        </form>

        {/* RODAPÉ DO MODAL */}
        <div className="bg-[#202025] p-3 border-t border-[#2B2B30]">
          <button
            type="button"
            disabled={isSalvando}
            onClick={handleSubmit}
            className="w-full min-h-[52px] bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-40 text-white font-black text-sm rounded-2xl flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/40 transition"
          >
            <Check className="w-5 h-5 stroke-[2.5]" />
            <span>{isSalvando ? 'SALVANDO...' : 'SALVAR CLIENTE'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
