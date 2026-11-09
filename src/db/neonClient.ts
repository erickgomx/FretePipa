import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import * as schema from './schemaNeon';

export function obterConnectionString(): string | null {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.NEON_DATABASE_URL ||
    null
  );
}

/**
 * Cria a conexão segura com o Neon Postgres se a variável de ambiente estiver definida.
 */
export function obterConexaoNeon() {
  const connectionString = obterConnectionString();
  if (!connectionString) {
    return null;
  }

  const sql = neon(connectionString);
  return drizzle(sql, { schema });
}

let tabelasGarantidas = false;

/**
 * Garante automaticamente a criação das tabelas no Neon Postgres (Zero-config migration).
 */
export async function garantirTabelasNeon(): Promise<void> {
  if (tabelasGarantidas) return;

  const connectionString = obterConnectionString();
  if (!connectionString) return;

  try {
    const sql = neon(connectionString);

    await sql`
      CREATE TABLE IF NOT EXISTS quinzenas (
        id UUID PRIMARY KEY,
        titulo VARCHAR(120) NOT NULL,
        data_inicio DATE NOT NULL,
        data_fim DATE NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'aberta',
        total_viagens INTEGER NOT NULL DEFAULT 0,
        valor_total_centavos INTEGER NOT NULL DEFAULT 0,
        atualizado_em BIGINT NOT NULL
      );
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS mapas (
        id UUID PRIMARY KEY,
        quinzena_id UUID NOT NULL REFERENCES quinzenas(id) ON DELETE CASCADE,
        numero_mapa VARCHAR(30) NOT NULL,
        motorista VARCHAR(100) NOT NULL,
        data_operacao DATE NOT NULL,
        tipo_carga VARCHAR(20) NOT NULL DEFAULT 'retornavel',
        quantidade_viagens INTEGER NOT NULL,
        valor_unitario_centavos INTEGER NOT NULL DEFAULT 5250,
        valor_total_centavos INTEGER NOT NULL,
        codigos_clientes JSONB NOT NULL DEFAULT '[]'::jsonb,
        clientes_detalhados JSONB DEFAULT '[]'::jsonb,
        observacoes VARCHAR(500),
        deletado BOOLEAN NOT NULL DEFAULT false,
        atualizado_em BIGINT NOT NULL
      );
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS clientes (
        codigo VARCHAR(30) PRIMARY KEY,
        nome VARCHAR(150) NOT NULL,
        endereco VARCHAR(250),
        bairro VARCHAR(100) NOT NULL DEFAULT 'PIPA',
        pertence_a_pipa BOOLEAN NOT NULL DEFAULT true,
        motivo_banimento VARCHAR(250),
        frequencia_uso INTEGER NOT NULL DEFAULT 0,
        deletado BOOLEAN NOT NULL DEFAULT false,
        atualizado_em BIGINT NOT NULL
      );
    `;

    // Garante colunas adicionais caso tabela já existisse
    await sql`ALTER TABLE clientes ADD COLUMN IF NOT EXISTS pertence_a_pipa BOOLEAN NOT NULL DEFAULT true;`;
    await sql`ALTER TABLE clientes ADD COLUMN IF NOT EXISTS motivo_banimento VARCHAR(250);`;
    await sql`ALTER TABLE clientes ADD COLUMN IF NOT EXISTS deletado BOOLEAN NOT NULL DEFAULT false;`;

    tabelasGarantidas = true;
    console.info('[Neon] Tabelas quinzenas, mapas e clientes verificadas/criadas com sucesso no Postgres.');
  } catch (erro) {
    console.error('[Neon] Erro ao verificar/criar tabelas automáticas:', erro);
  }
}
