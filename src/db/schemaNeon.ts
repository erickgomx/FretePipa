import { pgTable, uuid, varchar, date, integer, boolean, bigint, jsonb } from 'drizzle-orm/pg-core';
import { ClienteMapa } from '@/types/domain';

export const quinzenasTable = pgTable('quinzenas', {
  id: uuid('id').primaryKey(),
  titulo: varchar('titulo', { length: 120 }).notNull(),
  dataInicio: date('data_inicio').notNull(),
  dataFim: date('data_fim').notNull(),
  status: varchar('status', { length: 20 }).notNull().default('aberta'),
  totalViagens: integer('total_viagens').notNull().default(0),
  valorTotalCentavos: integer('valor_total_centavos').notNull().default(0),
  atualizadoEm: bigint('atualizado_em', { mode: 'number' }).notNull(),
});

export const mapasTable = pgTable('mapas', {
  id: uuid('id').primaryKey(),
  quinzenaId: uuid('quinzena_id')
    .notNull()
    .references(() => quinzenasTable.id, { onDelete: 'cascade' }),
  numeroMapa: varchar('numero_mapa', { length: 30 }).notNull(),
  motorista: varchar('motorista', { length: 100 }).notNull(),
  dataOperacao: date('data_operacao').notNull(),
  tipoCarga: varchar('tipo_carga', { length: 20 }).notNull().default('retornavel'),
  quantidadeViagens: integer('quantidade_viagens').notNull(),
  valorUnitarioCentavos: integer('valor_unitario_centavos').notNull().default(5250),
  valorTotalCentavos: integer('valor_total_centavos').notNull(),
  codigosClientes: jsonb('codigos_clientes').$type<string[]>().notNull().default([]),
  clientesDetalhados: jsonb('clientes_detalhados').$type<ClienteMapa[]>().default([]),
  observacoes: varchar('observacoes', { length: 500 }),
  deletado: boolean('deletado').notNull().default(false),
  atualizadoEm: bigint('atualizado_em', { mode: 'number' }).notNull(),
});

export const clientesTable = pgTable('clientes', {
  codigo: varchar('codigo', { length: 30 }).primaryKey(),
  nome: varchar('nome', { length: 150 }).notNull(),
  endereco: varchar('endereco', { length: 250 }),
  bairro: varchar('bairro', { length: 100 }).notNull().default('PIPA'),
  pertenceAPipa: boolean('pertence_a_pipa').notNull().default(true),
  motivoBanimento: varchar('motivo_banimento', { length: 250 }),
  frequenciaUso: integer('frequencia_uso').notNull().default(0),
  deletado: boolean('deletado').notNull().default(false),
  atualizadoEm: bigint('atualizado_em', { mode: 'number' }).notNull(),
});
