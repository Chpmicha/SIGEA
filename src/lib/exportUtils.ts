import * as XLSX from 'xlsx';
import {
  INDICATORS,
  MONTHS_PT,
  type OperationalUnitInfo,
} from '../constants/bpma';
import type { IndicatorKey, MonthlyReport, OperationalUnitId } from '../types/bpma';

export interface AggregatedRow {
  code: string;
  key: IndicatorKey;
  section: string;
  label: string;
  unitLabel: string;
  total: number;
  byUnit: Record<OperationalUnitId, number>;
}

export function computeAggregatedIndicators(
  reports: MonthlyReport[],
  units: OperationalUnitInfo[],
): AggregatedRow[] {
  const unitIds = new Set(units.map((u) => u.id));
  const scopedReports = reports.filter((r) => unitIds.has(r.unitId));

  // For snapshot indicator 32 (P1 - EFETIVO TOTAL), find latest competence per unit
  const latestReportByUnit = new Map<OperationalUnitId, MonthlyReport>();
  for (const r of scopedReports) {
    const current = latestReportByUnit.get(r.unitId);
    const currentScore = current ? current.year * 100 + current.month : -1;
    const nextScore = r.year * 100 + r.month;
    if (nextScore >= currentScore) {
      latestReportByUnit.set(r.unitId, r);
    }
  }

  return INDICATORS.map((ind) => {
    const byUnit = {} as Record<OperationalUnitId, number>;
    for (const u of units) {
      byUnit[u.id] = 0;
    }

    if (ind.aggregation === 'snapshot') {
      for (const u of units) {
        const latest = latestReportByUnit.get(u.id);
        byUnit[u.id] = latest ? Number(latest.indicators[ind.key] ?? 0) : 0;
      }
    } else {
      for (const r of scopedReports) {
        byUnit[r.unitId] = (byUnit[r.unitId] ?? 0) + Number(r.indicators[ind.key] ?? 0);
      }
    }

    const total = units.reduce((acc, u) => acc + (byUnit[u.id] ?? 0), 0);

    return {
      code: ind.code,
      key: ind.key,
      section: ind.section,
      label: ind.label,
      unitLabel: ind.unitLabel,
      total: ind.isDecimal ? Math.round(total * 100) / 100 : Math.round(total),
      byUnit,
    };
  });
}

export function exportAnalyticsToExcel(params: {
  rows: AggregatedRow[];
  reports: MonthlyReport[];
  units: OperationalUnitInfo[];
  scopeLabel: string;
  periodLabel: string;
  year: number;
}): void {
  const { rows, reports, units, scopeLabel, periodLabel, year } = params;
  const wb = XLSX.utils.book_new();

  // Sheet 1: Consolidado dos 32 Indicadores
  const summaryData = rows.map((row) => {
    const base: Record<string, string | number> = {
      'Código': row.code,
      'Seção': row.section,
      'Indicador': row.label,
      'Unidade Medida': row.unitLabel,
      'Total Consolidado': row.total,
    };
    for (const u of units) {
      base[u.shortName] = row.byUnit[u.id] ?? 0;
    }
    return base;
  });
  const wsSummary = XLSX.utils.json_to_sheet(summaryData);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Consolidado 32 Ind');

  // Sheet 2: Lançamentos Mensais Detalhados
  const detailedData = reports
    .slice()
    .sort((a, b) => (a.year - b.year) || (a.month - b.month) || a.unitId.localeCompare(b.unitId))
    .map((r) => {
      const unitObj = units.find((u) => u.id === r.unitId);
      const monthObj = MONTHS_PT.find((m) => m.value === r.month);
      const item: Record<string, string | number> = {
        'Unidade': unitObj?.name ?? r.unitId,
        'Companhia': unitObj?.companyLabel ?? r.companyId,
        'Ano': r.year,
        'Mês': monthObj?.label ?? r.month,
        'Status': r.status === 'submitted' ? 'Consolidado' : 'Rascunho',
        'Responsável': r.updatedByName,
      };
      for (const ind of INDICATORS) {
        item[`${ind.code} - ${ind.section} - ${ind.label}`] = r.indicators[ind.key] ?? 0;
      }
      return item;
    });
  const wsDetailed = XLSX.utils.json_to_sheet(
    detailedData.length > 0 ? detailedData : [{ Aviso: 'Sem registros para o filtro selecionado.' }],
  );
  XLSX.utils.book_append_sheet(wb, wsDetailed, 'Lançamentos Mensais');

  // Sheet 3: Matriz de Pendências do Ano
  const pendingData = units.map((u) => {
    const entry: Record<string, string> = {
      'Unidade': u.name,
      'Companhia': u.companyLabel,
    };
    for (const m of MONTHS_PT) {
      const found = reports.find((r) => r.unitId === u.id && r.year === year && r.month === m.value);
      entry[m.short] = !found ? 'Pendente' : found.status === 'submitted' ? 'Consolidado' : 'Rascunho';
    }
    return entry;
  });
  const wsPending = XLSX.utils.json_to_sheet(pendingData);
  XLSX.utils.book_append_sheet(wb, wsPending, `Pendências ${year}`);

  // Sheet 4: Metadados
  const wsMeta = XLSX.utils.json_to_sheet([
    { Campo: 'Instituição', Valor: '2º Batalhão de Polícia Militar Ambiental (PMSC)' },
    { Campo: 'Escopo Filtrado', Valor: scopeLabel },
    { Campo: 'Período', Valor: periodLabel },
    { Campo: 'Exportado em', Valor: new Date().toLocaleString('pt-BR') },
  ]);
  XLSX.utils.book_append_sheet(wb, wsMeta, 'Metadados');

  const fileSlug = `2BPMA_Estatisticas_${year}_${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, fileSlug);
}

export function exportAnalyticsToCsv(params: {
  rows: AggregatedRow[];
  units: OperationalUnitInfo[];
  year: number;
}): void {
  const { rows, units, year } = params;
  const headers = [
    'Codigo',
    'Secao',
    'Indicador',
    'Medida',
    'Consolidado',
    ...units.map((u) => u.shortName),
  ];

  const lines = [headers.join(';')];
  for (const row of rows) {
    const cols = [
      row.code,
      row.section,
      `"${row.label.replace(/"/g, '""')}"`,
      row.unitLabel,
      String(row.total).replace('.', ','),
      ...units.map((u) => String(row.byUnit[u.id] ?? 0).replace('.', ',')),
    ];
    lines.push(cols.join(';'));
  }

  const csvContent = '\uFEFF' + lines.join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `2BPMA_Estatisticas_${year}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
