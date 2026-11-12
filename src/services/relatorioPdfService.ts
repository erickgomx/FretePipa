import { formatarMoeda } from '@/types/domain';
import { DadosConferenciaExportacao, formatarDataBR } from './whatsappExporter';

/**
 * Gera e abre o Relatório de Auditoria e Conferência de Fretes em formato PDF / Impressão.
 * O documento é estilizado e pronto para impressão ou salvamento como PDF (Ctrl+P / Salvar como PDF).
 */
export function gerarRelatorioConferenciaPDF(dados: DadosConferenciaExportacao): void {
  const {
    quinzena,
    totalViagensReal,
    totalViagensFadel,
    diferencaViagens,
    diferencaCentavos,
    mapasFaltantes,
    mapasDivergentes,
    mapasExtrasFadel,
    mapasConciliados,
  } = dados;

  const dataHoraEmissao = new Date().toLocaleString('pt-BR');
  const valorTotalReal = formatarMoeda(totalViagensReal * 5250);
  const valorTotalFadel = formatarMoeda(totalViagensFadel * 5250);
  const valorDiferenca = formatarMoeda(Math.abs(diferencaCentavos));

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Relatório de Conferência - ${quinzena.titulo}</title>
  <style>
    @page {
      size: A4;
      margin: 12mm 15mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      color: #1f2937;
      background: #f9fafb;
      margin: 0;
      padding: 0;
      font-size: 11pt;
      line-height: 1.4;
    }
    .no-print {
      position: sticky;
      top: 0;
      z-index: 999;
      background: #111827;
      color: white;
      padding: 12px 20px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      box-shadow: 0 4px 10px rgba(0,0,0,0.15);
    }
    .btn {
      cursor: pointer;
      border: none;
      border-radius: 8px;
      padding: 8px 16px;
      font-weight: bold;
      font-size: 13px;
      transition: all 0.2s;
    }
    .btn-primary {
      background: #10b981;
      color: #000;
    }
    .btn-primary:hover {
      background: #059669;
      color: white;
    }
    .btn-secondary {
      background: #374151;
      color: white;
      margin-left: 8px;
    }
    .container {
      max-width: 800px;
      margin: 20px auto;
      background: white;
      padding: 25px 30px;
      border-radius: 8px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.06);
    }
    .header {
      border-bottom: 2px solid #e5e7eb;
      padding-bottom: 15px;
      margin-bottom: 20px;
    }
    .header h1 {
      margin: 0 0 4px 0;
      font-size: 18pt;
      color: #111827;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .header p {
      margin: 2px 0;
      color: #4b5563;
      font-size: 10pt;
    }
    .header .tag {
      display: inline-block;
      background: #e5e7eb;
      color: #1f2937;
      padding: 2px 8px;
      border-radius: 4px;
      font-weight: 600;
      font-size: 9pt;
      margin-top: 4px;
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 12px;
      margin-bottom: 24px;
    }
    .kpi-card {
      background: #f3f4f6;
      border: 1px solid #e5e7eb;
      border-radius: 8px;
      padding: 12px;
      text-align: center;
    }
    .kpi-title {
      font-size: 8.5pt;
      font-weight: bold;
      text-transform: uppercase;
      color: #6b7280;
      margin-bottom: 4px;
    }
    .kpi-value {
      font-size: 16pt;
      font-weight: 900;
      font-family: monospace;
      color: #111827;
    }
    .kpi-sub {
      font-size: 8.5pt;
      color: #6b7280;
      font-family: monospace;
    }
    .kpi-divergencia {
      background: ${diferencaViagens < 0 ? '#fef2f2' : diferencaViagens > 0 ? '#eff6ff' : '#ecfdf5'};
      border-color: ${diferencaViagens < 0 ? '#fecaca' : diferencaViagens > 0 ? '#bfdbfe' : '#a7f3d0'};
    }
    .kpi-divergencia .kpi-value {
      color: ${diferencaViagens < 0 ? '#dc2626' : diferencaViagens > 0 ? '#2563eb' : '#059669'};
    }
    .section-title {
      font-size: 12pt;
      font-weight: bold;
      margin: 20px 0 8px 0;
      padding-bottom: 4px;
      border-bottom: 1.5px solid #e5e7eb;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .section-faltando {
      color: #dc2626;
      border-color: #fca5a5;
    }
    .section-divergente {
      color: #d97706;
      border-color: #fcd34d;
    }
    .section-ok {
      color: #059669;
      border-color: #6ee7b7;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 16px;
      font-size: 9.5pt;
    }
    th {
      background: #f9fafb;
      border: 1px solid #e5e7eb;
      padding: 6px 8px;
      font-weight: 700;
      text-align: left;
      font-size: 8.5pt;
      text-transform: uppercase;
      color: #4b5563;
    }
    td {
      border: 1px solid #e5e7eb;
      padding: 6px 8px;
      vertical-align: top;
    }
    .table-danger th {
      background: #fee2e2;
      color: #991b1b;
      border-color: #fecaca;
    }
    .table-danger td {
      background: #fff5f5;
      border-color: #fed7d7;
    }
    .table-warning th {
      background: #fef3c7;
      color: #92400e;
      border-color: #fde68a;
    }
    .table-warning td {
      background: #fffdf5;
      border-color: #fef08a;
    }
    .table-success th {
      background: #ecfdf5;
      color: #065f46;
      border-color: #a7f3d0;
    }
    .badge {
      display: inline-block;
      padding: 2px 6px;
      border-radius: 4px;
      font-size: 8pt;
      font-weight: bold;
      font-family: monospace;
    }
    .badge-danger {
      background: #dc2626;
      color: white;
    }
    .badge-warning {
      background: #f59e0b;
      color: black;
    }
    .badge-success {
      background: #10b981;
      color: white;
    }
    .badge-info {
      background: #3b82f6;
      color: white;
    }
    .clientes-cods {
      font-family: monospace;
      font-size: 8.5pt;
      color: #4b5563;
      word-break: break-all;
    }
    .signatures {
      margin-top: 35px;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 40px;
      padding-top: 20px;
      page-break-inside: avoid;
    }
    .sig-line {
      border-top: 1px solid #9ca3af;
      padding-top: 6px;
      text-align: center;
      font-size: 9pt;
      color: #374151;
      font-weight: 600;
    }
    .footer {
      margin-top: 25px;
      border-top: 1px solid #e5e7eb;
      padding-top: 10px;
      font-size: 8pt;
      color: #9ca3af;
      text-align: center;
    }

    @media print {
      body {
        background: white;
      }
      .no-print {
        display: none !important;
      }
      .container {
        max-width: 100%;
        margin: 0;
        padding: 0;
        box-shadow: none;
      }
    }
  </style>
</head>
<body>
  <div class="no-print">
    <div style="font-weight: bold; font-size: 14px;">
      📄 Pré-visualização para PDF / Impressão
    </div>
    <div>
      <button class="btn btn-primary" onclick="window.print()">🖨️ Salvar como PDF / Imprimir</button>
      <button class="btn btn-secondary" onclick="window.close()">Fechar</button>
    </div>
  </div>

  <div class="container">
    <div class="header">
      <h1>Relatório de Auditoria e Conferência de Fretes</h1>
      <p><strong>Operação:</strong> Ambev / Fadel Transportes — Transbordo Praia da Pipa / Tibau do Sul - RN</p>
      <p><strong>Período Auditado:</strong> ${quinzena.titulo}</p>
      <span class="tag">Emissão do Laudo: ${dataHoraEmissao}</span>
    </div>

    <!-- CARDS DE RESUMO GERAL -->
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-title">Real Realizado (App)</div>
        <div class="kpi-value">${totalViagensReal} v</div>
        <div class="kpi-sub">${valorTotalReal}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-title">Planilha Fadel</div>
        <div class="kpi-value">${totalViagensFadel} v</div>
        <div class="kpi-sub">${valorTotalFadel}</div>
      </div>

      <div class="kpi-card kpi-divergencia">
        <div class="kpi-title">Saldo da Auditoria</div>
        <div class="kpi-value">
          ${diferencaViagens === 0 ? 'CONCILIADO' : diferencaViagens > 0 ? `+${diferencaViagens} v` : `${diferencaViagens} v`}
        </div>
        <div class="kpi-sub">
          ${diferencaViagens === 0 ? 'R$ 0,00' : `${diferencaViagens < 0 ? 'A regularizar: ' : 'Fadel a mais: '}${valorDiferenca}`}
        </div>
      </div>
    </div>

    <!-- 1. MAPAS FALTANTES NA PLANILHA FADEL -->
    ${
      mapasFaltantes.length > 0
        ? `
      <div class="section-title section-faltando">
        <span>🚨 Mapas Faltantes na Planilha da Fadel (${mapasFaltantes.length})</span>
        <span class="badge badge-danger">Faltam ${mapasFaltantes.reduce((a, b) => a + b.viagensApp, 0)} viagens</span>
      </div>
      <p style="font-size: 8.5pt; color: #b91c1c; margin: 0 0 8px 0;">
        Estes mapas foram realizados no transbordo mas não constam na planilha de fechamento apresentada pela Fadel:
      </p>
      <table class="table-danger">
        <thead>
          <tr>
            <th style="width: 14%;">Mapa</th>
            <th style="width: 12%;">Data</th>
            <th style="width: 16%;">Motorista</th>
            <th style="width: 12%; text-align: center;">Viagens</th>
            <th style="width: 14%;">Valor (R$)</th>
            <th style="width: 32%;">Clientes de Pipa Comprovados</th>
          </tr>
        </thead>
        <tbody>
          ${mapasFaltantes
            .map(
              ({ mapa }) => `
            <tr>
              <td><strong>${mapa.numeroMapa}</strong></td>
              <td>${formatarDataBR(mapa.dataOperacao)}</td>
              <td>${mapa.motorista}</td>
              <td style="text-align: center; font-weight: bold; font-family: monospace;">${mapa.quantidadeViagens} v</td>
              <td style="font-family: monospace; font-weight: bold;">${formatarMoeda(mapa.valorTotalCentavos)}</td>
              <td>
                <span class="clientes-cods">${mapa.codigosClientes?.join(', ') || 'Sem códigos'}</span>
              </td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>
    `
        : ''
    }

    <!-- 2. MAPAS COM DIVERGÊNCIA DE QUANTIDADE -->
    ${
      mapasDivergentes.length > 0
        ? `
      <div class="section-title section-divergente">
        <span>⚠️ Mapas com Divergência de Viagens (${mapasDivergentes.length})</span>
        <span class="badge badge-warning">Ajuste de Quantidade</span>
      </div>
      <p style="font-size: 8.5pt; color: #b45309; margin: 0 0 8px 0;">
        Mapas listados na planilha com quantidade de viagens divergente do serviço real executado:
      </p>
      <table class="table-warning">
        <thead>
          <tr>
            <th style="width: 14%;">Mapa</th>
            <th style="width: 12%;">Data</th>
            <th style="width: 15%;">Motorista</th>
            <th style="width: 12%; text-align: center;">Real (App)</th>
            <th style="width: 12%; text-align: center;">Fadel</th>
            <th style="width: 13%; text-align: center;">Divergência</th>
            <th style="width: 22%;">Clientes Comprovados</th>
          </tr>
        </thead>
        <tbody>
          ${mapasDivergentes
            .map(
              ({ mapa, viagensApp, viagensFadel, diferenca }) => `
            <tr>
              <td><strong>${mapa.numeroMapa}</strong></td>
              <td>${formatarDataBR(mapa.dataOperacao)}</td>
              <td>${mapa.motorista}</td>
              <td style="text-align: center; font-weight: bold; font-family: monospace;">${viagensApp} v</td>
              <td style="text-align: center; font-weight: bold; font-family: monospace;">${viagensFadel} v</td>
              <td style="text-align: center; font-weight: bold; font-family: monospace; color: ${
                diferenca < 0 ? '#dc2626' : '#2563eb'
              };">
                ${diferenca > 0 ? `+${diferenca} v` : `${diferenca} v`}
              </td>
              <td>
                <span class="clientes-cods">${mapa.codigosClientes?.join(', ') || 'Nenhum'}</span>
              </td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>
    `
        : ''
    }

    <!-- 3. MAPAS EXTRAS NA PLANILHA FADEL (SE HOUVER) -->
    ${
      mapasExtrasFadel.length > 0
        ? `
      <div class="section-title">
        <span>ℹ️ Mapas na Planilha Fadel não localizados no App (${mapasExtrasFadel.length})</span>
        <span class="badge badge-info">${mapasExtrasFadel.reduce((a, b) => a + b.quantidadeViagens, 0)} viagens</span>
      </div>
      <table>
        <thead>
          <tr>
            <th>Mapa</th>
            <th>Data</th>
            <th>Motorista</th>
            <th style="text-align: center;">Viagens Lançadas na Fadel</th>
          </tr>
        </thead>
        <tbody>
          ${mapasExtrasFadel
            .map(
              extra => `
            <tr>
              <td><strong>${extra.numeroMapa}</strong></td>
              <td>${extra.data || '-'}</td>
              <td>${extra.motorista || '-'}</td>
              <td style="text-align: center; font-family: monospace; font-weight: bold;">+${extra.quantidadeViagens} v</td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>
    `
        : ''
    }

    <!-- 4. MAPAS 100% CONCILIADOS -->
    <div class="section-title section-ok">
      <span>✅ Mapas 100% Conciliados (${mapasConciliados.length})</span>
      <span class="badge badge-success">${mapasConciliados.reduce((a, b) => a + b.viagens, 0)} viagens OK</span>
    </div>
    <table class="table-success">
      <thead>
        <tr>
          <th style="width: 18%;">Mapa</th>
          <th style="width: 18%;">Data</th>
          <th style="width: 26%;">Motorista</th>
          <th style="width: 18%; text-align: center;">Viagens</th>
          <th style="width: 20%;">Status</th>
        </tr>
      </thead>
      <tbody>
        ${mapasConciliados
          .map(
            ({ mapa, viagens }) => `
          <tr>
            <td><strong>${mapa.numeroMapa}</strong></td>
            <td>${formatarDataBR(mapa.dataOperacao)}</td>
            <td>${mapa.motorista}</td>
            <td style="text-align: center; font-family: monospace; font-weight: bold;">${viagens} v</td>
            <td style="color: #059669; font-weight: 600;">✓ Conciliado</td>
          </tr>
        `
          )
          .join('')}
      </tbody>
    </table>

    <!-- ASSINATURAS -->
    <div class="signatures">
      <div class="sig-line">
        Transportador / Responsável Transbordo Pipa
      </div>
      <div class="sig-line">
        Supervisor / Auditoria Fadel Transportes
      </div>
    </div>

    <!-- RODAPÉ -->
    <div class="footer">
      Sistema Frete Pipa — Relatório gerado digitalmente para auditoria de transbordo e conciliação financeira.
    </div>
  </div>

  <script>
    // Se abrir em nova janela, aciona impressão automática após carregamento
    window.onload = function() {
      setTimeout(function() {
        window.print();
      }, 350);
    };
  </script>
</body>
</html>`;

  // Tenta abrir janela popup de impressão
  const printWindow = window.open('', '_blank');
  if (printWindow) {
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
  } else {
    // Fallback: se o navegador bloquear popups, cria um iframe invisível para imprimir
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document || iframe.contentDocument;
    if (doc) {
      doc.open();
      doc.write(html);
      doc.close();
      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => document.body.removeChild(iframe), 2000);
      }, 500);
    }
  }
}
