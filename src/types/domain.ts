import { z } from 'zod';

export const TipoCargaEnum = z.enum(['descartavel', 'retornavel', 'mista']);
export const StatusQuinzenaEnum = z.enum(['aberta', 'conciliada', 'faturada']);

export const ClienteMapaSchema = z.object({
  codigo: z.string().trim().min(1, 'Código é obrigatório'),
  nome: z.string().optional(),
  endereco: z.string().optional(),
  bairro: z.string().default('PIPA'),
  pesoKg: z.number().optional(),
  temRetornavel: z.boolean().optional(),
});

export const MapaEntregaSchema = z.object({
  id: z.string().uuid(),
  quinzenaId: z.string().uuid(),
  numeroMapa: z.string().trim().min(1, 'Informe o número do mapa'),
  motorista: z.string().trim().min(1, 'Informe o nome do motorista').transform(v => v.toUpperCase()),
  dataOperacao: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data deve estar no formato AAAA-MM-DD'),
  tipoCarga: TipoCargaEnum.default('retornavel'),
  quantidadeViagens: z.number().int().min(1).max(50),
  valorUnitarioCentavos: z.number().int().default(5250), // R$ 52,50 = 5250 centavos
  valorTotalCentavos: z.number().int(), // quantidadeViagens * valorUnitarioCentavos
  codigosClientes: z.array(z.string()).default([]), // Lista rápida ex: ["8834", "4006", "69008"]
  clientesDetalhados: z.array(ClienteMapaSchema).optional().default([]),
  pesoTotalPipaKg: z.number().optional(),
  observacoes: z.string().optional(),
  sincronizado: z.boolean().default(false),
  deletado: z.boolean().default(false), // Soft-delete para sincronização segura
  atualizadoEm: z.number(), // Epoch timestamp ms
});

export const QuinzenaSchema = z.object({
  id: z.string().uuid(),
  titulo: z.string(), // Ex: "2ª Quinzena Out/2026 (10/10 a 24/10)"
  dataInicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dataFim: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: StatusQuinzenaEnum.default('aberta'),
  totalViagens: z.number().int().default(0),
  valorTotalCentavos: z.number().int().default(0),
  sincronizado: z.boolean().default(false),
  atualizadoEm: z.number(), // Epoch timestamp ms
});

export const CatalogoClienteSchema = z.object({
  codigo: z.string().trim().min(1, 'Código é obrigatório'),
  nome: z.string().trim().min(1, 'Nome do cliente é obrigatório'),
  endereco: z.string().optional(),
  bairro: z.string().default('PIPA'),
  pertenceAPipa: z.boolean().default(true),
  motivoBanimento: z.string().optional(),
  frequenciaUso: z.number().default(0),
  sincronizado: z.boolean().default(false),
  deletado: z.boolean().default(false),
  atualizadoEm: z.number().default(() => Date.now()),
});

export const ConfiguracaoItemSchema = z.object({
  chave: z.string(),
  valor: z.unknown(),
  atualizadoEm: z.number().default(() => Date.now()),
});

export type TipoCarga = z.infer<typeof TipoCargaEnum>;
export type StatusQuinzena = z.infer<typeof StatusQuinzenaEnum>;
export type ClienteMapa = z.infer<typeof ClienteMapaSchema>;
export type MapaEntrega = z.infer<typeof MapaEntregaSchema>;
export type Quinzena = z.infer<typeof QuinzenaSchema>;
export type CatalogoCliente = z.infer<typeof CatalogoClienteSchema>;
export type ConfiguracaoItem = z.infer<typeof ConfiguracaoItemSchema>;

// ==========================================
// UTILITÁRIOS FINANCEIROS E FORMATAÇÃO (CENTAVOS SEGUROS)
// ==========================================

export const TARIFA_PADRAO_CENTAVOS = 5250; // R$ 52,50

/**
 * Formata um valor inteiro em centavos para moeda brasileira (BRL).
 * Exemplo: 5250 -> "R$ 52,50" | 472500 -> "R$ 4.725,00"
 */
export function formatarMoeda(centavos: number): string {
  const reais = centavos / 100;
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(reais);
}

/**
 * Calcula o total em centavos multiplicando a quantidade de viagens pelo valor unitário em centavos.
 * Evita qualquer discrepância de arredondamento de float.
 */
export function calcularTotalCentavos(
  quantidadeViagens: number,
  valorUnitarioCentavos: number = TARIFA_PADRAO_CENTAVOS
): number {
  const viagensSeguras = Math.max(0, Math.round(quantidadeViagens));
  return Math.round(viagensSeguras * valorUnitarioCentavos);
}

/**
 * Converte valor em reais (float) para centavos inteiros.
 */
export function reaisParaCentavos(reais: number): number {
  return Math.round(reais * 100);
}

/**
 * Converte valor em centavos inteiros para reais (float).
 */
export function centavosParaReais(centavos: number): number {
  return centavos / 100;
}
