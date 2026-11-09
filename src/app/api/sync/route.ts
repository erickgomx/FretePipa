import { NextRequest, NextResponse } from 'next/server';
import { obterConexaoNeon, garantirTabelasNeon } from '@/db/neonClient';
import { quinzenasTable, mapasTable } from '@/db/schemaNeon';
import { sql, eq } from 'drizzle-orm';
import { z } from 'zod';
import { QuinzenaSchema, MapaEntregaSchema } from '@/types/domain';

const SyncBatchPayloadSchema = z.object({
  quinzenas: z.array(QuinzenaSchema).default([]),
  mapas: z.array(MapaEntregaSchema).default([]),
});

/**
 * Validação de PIN de segurança (AppSec)
 */
function validarPinAcesso(req: NextRequest): boolean {
  const pinServidor = process.env.APP_ACCESS_PIN;
  if (!pinServidor) return true; // Sem PIN configurado, permite sincronização
  const pinCliente = req.headers.get('x-app-pin');
  return pinCliente === pinServidor;
}

/**
 * GET /api/sync
 * Baixa todos os dados consolidados do Neon Postgres para restauração no aparelho.
 */
export async function GET(req: NextRequest) {
  try {
    if (!validarPinAcesso(req)) {
      return NextResponse.json(
        { erro: 'PIN de sincronização inválido ou ausente.' },
        { status: 401 }
      );
    }

    const db = obterConexaoNeon();
    if (!db) {
      return NextResponse.json(
        {
          sucesso: false,
          configurado: false,
          mensagem: 'Banco Neon Postgres não configurado no servidor (DATABASE_URL ausente).',
          quinzenas: [],
          mapas: [],
        },
        { status: 200 }
      );
    }

    await garantirTabelasNeon();

    const [todasQuinzenas, todosMapas] = await Promise.all([
      db.select().from(quinzenasTable),
      db.select().from(mapasTable),
    ]);

    return NextResponse.json({
      sucesso: true,
      configurado: true,
      quinzenas: todasQuinzenas,
      mapas: todosMapas,
    });
  } catch (erro: any) {
    console.error('[API Sync GET] Erro ao restaurar dados da nuvem:', erro);
    return NextResponse.json(
      { erro: erro.message || 'Falha ao buscar dados na nuvem.' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/sync
 * Upsert idempotente de lotes de quinzenas e mapas enviados do celular.
 */
export async function POST(req: NextRequest) {
  try {
    if (!validarPinAcesso(req)) {
      return NextResponse.json(
        { erro: 'PIN de sincronização inválido ou ausente.' },
        { status: 401 }
      );
    }

    const db = obterConexaoNeon();
    if (!db) {
      return NextResponse.json(
        {
          sucesso: false,
          configurado: false,
          mensagem: 'Banco Neon Postgres não configurado no servidor. Os dados permanecem seguros no IndexedDB local.',
        },
        { status: 200 }
      );
    }

    await garantirTabelasNeon();

    const body = await req.json();
    const parseResult = SyncBatchPayloadSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json(
        { erro: 'Payload de sincronização inválido.', detalhes: parseResult.error.format() },
        { status: 400 }
      );
    }

    const { quinzenas, mapas } = parseResult.data;
    let quinzenasAtualizadas = 0;
    let mapasAtualizados = 0;

    // 1. Upsert Idempotente de Quinzenas
    for (const q of quinzenas) {
      await db
        .insert(quinzenasTable)
        .values({
          id: q.id,
          titulo: q.titulo,
          dataInicio: q.dataInicio,
          dataFim: q.dataFim,
          status: q.status,
          totalViagens: q.totalViagens,
          valorTotalCentavos: q.valorTotalCentavos,
          atualizadoEm: q.atualizadoEm,
        })
        .onConflictDoUpdate({
          target: quinzenasTable.id,
          set: {
            titulo: q.titulo,
            dataInicio: q.dataInicio,
            dataFim: q.dataFim,
            status: q.status,
            totalViagens: q.totalViagens,
            valorTotalCentavos: q.valorTotalCentavos,
            atualizadoEm: q.atualizadoEm,
          },
          where: sql`${quinzenasTable.atualizadoEm} <= ${q.atualizadoEm}`,
        });
      quinzenasAtualizadas++;
    }

    // 2. Upsert Idempotente de Mapas
    for (const m of mapas) {
      await db
        .insert(mapasTable)
        .values({
          id: m.id,
          quinzenaId: m.quinzenaId,
          numeroMapa: m.numeroMapa,
          motorista: m.motorista,
          dataOperacao: m.dataOperacao,
          tipoCarga: m.tipoCarga,
          quantidadeViagens: m.quantidadeViagens,
          valorUnitarioCentavos: m.valorUnitarioCentavos,
          valorTotalCentavos: m.valorTotalCentavos,
          codigosClientes: m.codigosClientes,
          clientesDetalhados: m.clientesDetalhados || [],
          observacoes: m.observacoes || null,
          deletado: m.deletado,
          atualizadoEm: m.atualizadoEm,
        })
        .onConflictDoUpdate({
          target: mapasTable.id,
          set: {
            numeroMapa: m.numeroMapa,
            motorista: m.motorista,
            dataOperacao: m.dataOperacao,
            tipoCarga: m.tipoCarga,
            quantidadeViagens: m.quantidadeViagens,
            valorUnitarioCentavos: m.valorUnitarioCentavos,
            valorTotalCentavos: m.valorTotalCentavos,
            codigosClientes: m.codigosClientes,
            clientesDetalhados: m.clientesDetalhados || [],
            observacoes: m.observacoes || null,
            deletado: m.deletado,
            atualizadoEm: m.atualizadoEm,
          },
          where: sql`${mapasTable.atualizadoEm} <= ${m.atualizadoEm}`,
        });
      mapasAtualizados++;
    }

    return NextResponse.json({
      sucesso: true,
      configurado: true,
      sincronizados: {
        quinzenas: quinzenasAtualizadas,
        mapas: mapasAtualizados,
      },
    });
  } catch (erro: any) {
    console.error('[API Sync POST] Erro durante processamento:', erro);
    return NextResponse.json(
      { erro: erro.message || 'Falha ao sincronizar dados com o Neon Postgres.' },
      { status: 500 }
    );
  }
}
