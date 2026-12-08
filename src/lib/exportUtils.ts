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
  aggregation: 'sum' | 'snapshot';
  total: number;
  byUnit: Record<OperationalUnitId, number>;
}

export function computeAggregatedIndicators(
  reports: MonthlyReport[],
  units: OperationalUnitInfo[],
): AggregatedRow[] {
  const unitIds = new Set(units.map((u) => u.id));
  const scopedReports = reports.filter((r) => unitIds.has(r.unitId));

  // For snapshot indicators (e.g. 02 - P3 Pendentes and 32 - P1 Efetivo Total),
  // find the latest competence per unit where that indicator's section has been filled.
  // Checking the section allows ind_02 === 0 (zero pending occurrences) to count as valid
  // when P3 actually filled the month, while ignoring partial months saved only by other sections.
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
      const sectionKeys = INDICATORS.filter((i) => i.section === ind.section).map((i) => i.key);
      const latestFilledByUnit = new Map<OperationalUnitId, MonthlyReport>();
      for (const r of scopedReports) {
        const hasSectionData = sectionKeys.some((k) => Number(r.indicators[k] ?? 0) > 0);
        if (!hasSectionData) continue;
        const current = latestFilledByUnit.get(r.unitId);
        const currentScore = current ? current.year * 100 + current.month : -1;
        const nextScore = r.year * 100 + r.month;
        if (nextScore >= currentScore) {
          latestFilledByUnit.set(r.unitId, r);
        }
      }

      for (const u of units) {
        const chosen = latestFilledByUnit.get(u.id) ?? latestReportByUnit.get(u.id);
        byUnit[u.id] = chosen ? Number(chosen.indicators[ind.key] ?? 0) : 0;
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
      aggregation: ind.aggregation,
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
  sectionFilter?: string;
}): void {
  const { rows, reports, units, scopeLabel, periodLabel, year, sectionFilter } = params;
  const activeSection = sectionFilter && sectionFilter !== 'OVERVIEW' ? sectionFilter : undefined;
  const scopedRows = activeSection ? rows.filter((r) => r.section === activeSection) : rows;
  const scopedIndicators = activeSection
    ? INDICATORS.filter((i) => i.section === activeSection)
    : INDICATORS;

  const wb = XLSX.utils.book_new();

  // Sheet 1: Consolidado (Geral ou da Seção)
  const summaryData = scopedRows.map((row) => {
    const base: Record<string, string | number> = {
      'Código': row.code,
      'Seção': row.section,
      'Indicador': row.label,
      'Unidade Medida':
        row.aggregation === 'snapshot'
          ? `${row.unitLabel} (últ. competência · não somado)`
          : row.unitLabel,
      'Total Consolidado': row.total,
    };
    for (const u of units) {
      base[u.shortName] = row.byUnit[u.id] ?? 0;
    }
    return base;
  });
  const wsSummary = XLSX.utils.json_to_sheet(summaryData);
  XLSX.utils.book_append_sheet(
    wb,
    wsSummary,
    activeSection ? `Consolidado ${activeSection}` : 'Consolidado 32 Ind',
  );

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
      for (const ind of scopedIndicators) {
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
    { Campo: 'Painel / Seção', Valor: activeSection ? `Seção ${activeSection}` : 'Visão Geral (32 Indicadores)' },
    { Campo: 'Escopo Filtrado', Valor: scopeLabel },
    { Campo: 'Período', Valor: periodLabel },
    { Campo: 'Exportado em', Valor: new Date().toLocaleString('pt-BR') },
  ]);
  XLSX.utils.book_append_sheet(wb, wsMeta, 'Metadados');

  const sectionSlug = activeSection ? `_${activeSection}` : '';
  const fileSlug = `2BPMA_Estatisticas${sectionSlug}_${year}_${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, fileSlug);
}

export function exportAnalyticsToCsv(params: {
  rows: AggregatedRow[];
  units: OperationalUnitInfo[];
  year: number;
  sectionFilter?: string;
}): void {
  const { rows, units, year, sectionFilter } = params;
  const activeSection = sectionFilter && sectionFilter !== 'OVERVIEW' ? sectionFilter : undefined;
  const scopedRows = activeSection ? rows.filter((r) => r.section === activeSection) : rows;
  const headers = [
    'Codigo',
    'Secao',
    'Indicador',
    'Medida',
    'Consolidado',
    ...units.map((u) => u.shortName),
  ];

  const lines = [headers.join(';')];
  for (const row of scopedRows) {
    const cols = [
      row.code,
      row.section,
      `"${row.label.replace(/"/g, '""')}"`,
      row.aggregation === 'snapshot'
        ? `${row.unitLabel} (ult. competencia · nao somado)`
        : row.unitLabel,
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
  const sectionSlug = activeSection ? `_${activeSection}` : '';
  link.download = `2BPMA_Estatisticas${sectionSlug}_${year}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
