import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

const PinAuthSchema = z.object({
  pin: z.string().min(1, 'Informe o PIN de acesso'),
});

/**
 * POST /api/auth-pin
 * Valida o PIN fornecido pelo operador contra o APP_ACCESS_PIN configurado na Vercel.
 */
export async function POST(req: NextRequest) {
  try {
    const pinServidor = process.env.APP_ACCESS_PIN;

    // Se o servidor não tiver PIN configurado, permite acesso direto
    if (!pinServidor) {
      return NextResponse.json({
        sucesso: true,
        requerPin: false,
        mensagem: 'Sistema sem PIN de acesso configurado.',
      });
    }

    const body = await req.json();
    const parseResult = PinAuthSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json(
        { sucesso: false, erro: 'PIN de acesso é obrigatório.' },
        { status: 400 }
      );
    }

    const { pin } = parseResult.data;

    if (pin.trim() !== pinServidor.trim()) {
      return NextResponse.json(
        { sucesso: false, erro: 'PIN incorreto. Solicite o acesso ao gestor.' },
        { status: 401 }
      );
    }

    return NextResponse.json({
      sucesso: true,
      requerPin: true,
      mensagem: 'PIN autenticado com sucesso.',
    });
  } catch (err: any) {
    console.error('[API Auth PIN] Erro:', err);
    return NextResponse.json(
      { sucesso: false, erro: 'Erro interno ao validar PIN.' },
      { status: 500 }
    );
  }
}
