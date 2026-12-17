import {
  BarChart3,
  Download,
  FileDown,
  FileSpreadsheet,
  Printer,
  Search,
  TrendingUp,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  COMPANIES,
  INDICATORS,
  MONTHS_PT,
  SECTIONS,
  computeFaunaIntakeStats,
  formatIndicatorValue,
  getAllowedOperationalUnits,
  getDefaultSystemYear,
  getEffectiveAllowedSections,
  getSystemYears,
} from '../constants/bpma';
import {
  computeAggregatedIndicators,
  exportAnalyticsToCsv,
  exportAnalyticsToExcel,
} from '../lib/exportUtils';
import { exportAnalyticsToPdf } from '../lib/pdfExportUtils';
import type {
  CompanyId,
  IndicatorKey,
  IndicatorSection,
  MonthlyReport,
  OperationalUnitId,
  UserProfile,
} from '../types/bpma';
import { BpmACrest } from './BpmaCrest';
import { P3SpheresPanel } from './P3SpheresPanel';
import { SectionDashboards } from './SectionDashboards';

interface AnalyticsDashboardViewProps {
  profile: UserProfile;
  reports: MonthlyReport[];
}

export function AnalyticsDashboardView({ profile, reports }: AnalyticsDashboardViewProps) {
  const now = new Date();
  const allowedUnits = useMemo(
    () => getAllowedOperationalUnits(profile.role, profile.commandScopeId, profile.operationalUnitId),
    [profile],
  );

  const canChooseMultiple = allowedUnits.length > 1;
  const hasMultipleCompanies =
    profile.role === 'master_admin' || profile.commandScopeId === 'battalion';

  const effectiveSections = useMemo(
    () => getEffectiveAllowedSections(profile.role, profile.allowedSections),
    [profile.role, profile.allowedSections],
  );
  const initialTab: 'OVERVIEW' | IndicatorSection =
    profile.role === 'p3' && effectiveSections.length === 1 ? effectiveSections[0] : 'OVERVIEW';

  const [dashboardTab, setDashboardTab] = useState<'OVERVIEW' | IndicatorSection>(initialTab);
  const [viewMode, setViewMode] = useState<'composite' | 'individual'>(
    canChooseMultiple ? 'composite' : 'individual',
  );
  const [companyFilter, setCompanyFilter] = useState<'ALL' | CompanyId>('ALL');
  const [individualUnitId, setIndividualUnitId] = useState<OperationalUnitId>(
    allowedUnits[0]?.id ?? 'chapeco',
  );
  const [year, setYear] = useState<number>(getDefaultSystemYear(now.getFullYear()));
  const [periodMode, setPeriodMode] = useState<'annual' | 'month' | 'range'>('annual');
  const [singleMonth, setSingleMonth] = useState<number>(now.getMonth() + 1);
  const [startMonth, setStartMonth] = useState<number>(1);
  const [endMonth, setEndMonth] = useState<number>(now.getMonth() + 1);
  const [includeDrafts, setIncludeDrafts] = useState<boolean>(false);
  const [sectionFilter, setSectionFilter] = useState<'ALL' | IndicatorSection>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [trendIndicatorKey, setTrendIndicatorKey] = useState<IndicatorKey>('ind_01');
  const [compareIndicatorKey, setCompareIndicatorKey] = useState<IndicatorKey>('ind_01');
  const [compareGrouping, setCompareGrouping] = useState<'unit' | 'company'>('unit');
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null);
  const [generatingPdf, setGeneratingPdf] = useState<boolean>(false);
  const [printFallbackMsg, setPrintFallbackMsg] = useState<string | null>(null);

  // Active units based on viewMode + companyFilter + individualUnitId
  const activeUnits = useMemo(() => {
    if (viewMode === 'individual') {
      const found = allowedUnits.find((u) => u.id === individualUnitId) ?? allowedUnits[0];
      return found ? [found] : [];
    }
    if (hasMultipleCompanies && companyFilter !== 'ALL') {
      return allowedUnits.filter((u) => u.companyId === companyFilter);
    }
    return allowedUnits;
  }, [viewMode, allowedUnits, individualUnitId, hasMultipleCompanies, companyFilter]);

  const activeUnitIds = useMemo(() => new Set(activeUnits.map((u) => u.id)), [activeUnits]);

  // Filter reports by status, active units, and period
  const statusFilteredReports = useMemo(
    () =>
      reports.filter(
        (r) =>
          activeUnitIds.has(r.unitId) &&
          (includeDrafts || r.status === 'submitted'),
      ),
    [reports, activeUnitIds, includeDrafts],
  );

  const periodFilteredReports = useMemo(() => {
    return statusFilteredReports.filter((r) => {
      if (r.year !== year) return false;
      if (periodMode === 'annual') return true;
      if (periodMode === 'month') return r.month === singleMonth;
      const minM = Math.min(startMonth, endMonth);
      const maxM = Math.max(startMonth, endMonth);
      return r.month >= minM && r.month <= maxM;
    });
  }, [statusFilteredReports, year, periodMode, singleMonth, startMonth, endMonth]);

  const aggregatedRows = useMemo(
    () => computeAggregatedIndicators(periodFilteredReports, activeUnits),
    [periodFilteredReports, activeUnits],
  );

  const filteredTableRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return aggregatedRows.filter((row) => {
      if (sectionFilter !== 'ALL' && row.section !== sectionFilter) return false;
      if (!q) return true;
      return (
        row.label.toLowerCase().includes(q) ||
        row.code.includes(q) ||
        row.section.toLowerCase().includes(q)
      );
    });
  }, [aggregatedRows, sectionFilter, searchTerm]);

  const getRowTotal = (key: IndicatorKey): number =>
    aggregatedRows.find((r) => r.key === key)?.total ?? 0;

  const overviewFaunaIntake = computeFaunaIntakeStats({
    ind07: getRowTotal('ind_07'),
    ind08: getRowTotal('ind_08'),
    ind34: getRowTotal('ind_34'),
    ind12: getRowTotal('ind_12'),
  });

  const scopeLabel = useMemo(() => {
    if (viewMode === 'individual' && activeUnits[0]) {
      return `Individual: ${activeUnits[0].name} (${activeUnits[0].companyLabel})`;
    }
    if (hasMultipleCompanies && companyFilter !== 'ALL') {
      return COMPANIES.find((c) => c.id === companyFilter)?.name ?? companyFilter;
    }
    if (profile.commandScopeId === 'cia_1') return '1ª Companhia (Chapecó, Concórdia, S. M. Oeste)';
    if (profile.commandScopeId === 'cia_2') return '2ª Companhia (Lages, Curitibanos, Joaçaba)';
    if (profile.commandScopeId === 'cia_3') return '3ª Companhia (Canoinhas, Caçador, Porto União)';
    if (activeUnits.length === 9) return '2º BPMA Completo (Todas as 9 unidades)';
    return activeUnits.map((u) => u.name).join(', ');
  }, [viewMode, activeUnits, hasMultipleCompanies, companyFilter, profile.commandScopeId]);

  const periodLabel = useMemo(() => {
    if (periodMode === 'annual') return `Acumulado Anual ${year}`;
    if (periodMode === 'month') {
      return `${MONTHS_PT[singleMonth - 1]?.label}/${year}`;
    }
    const minM = Math.min(startMonth, endMonth);
    const maxM = Math.max(startMonth, endMonth);
    return `${MONTHS_PT[minM - 1]?.short} a ${MONTHS_PT[maxM - 1]?.short}/${year}`;
  }, [periodMode, year, singleMonth, startMonth, endMonth]);

  const latestAvailableMonthInYear = useMemo(() => {
    const months = statusFilteredReports
      .filter((r) => r.year === year)
      .map((r) => r.month);
    return months.length > 0 ? Math.max(...months) : now.getMonth() + 1;
  }, [statusFilteredReports, year, now]);

  const reportsWithNotes = useMemo(() => {
    return periodFilteredReports
      .filter((r) => r.notes && r.notes.trim().length > 0)
      .slice()
      .sort((a, b) => (b.year - a.year) || (b.month - a.month) || a.unitId.localeCompare(b.unitId));
  }, [periodFilteredReports]);

  // Annual Evolution Series (Current Year vs Previous Year)
  const trendIndicatorDef = INDICATORS.find((i) => i.key === trendIndicatorKey) ?? INDICATORS[0];
  const trendSeries = useMemo(() => {
    return MONTHS_PT.map((m) => {
      const currReports = statusFilteredReports.filter((r) => r.year === year && r.month === m.value);
      const prevReports = statusFilteredReports.filter((r) => r.year === year - 1 && r.month === m.value);

      const currVal = currReports.reduce((acc, r) => acc + Number(r.indicators[trendIndicatorKey] ?? 0), 0);
      const prevVal = prevReports.reduce((acc, r) => acc + Number(r.indicators[trendIndicatorKey] ?? 0), 0);

      return {
        month: m.value,
        short: m.short,
        label: m.label,
        current: trendIndicatorDef.isDecimal ? Math.round(currVal * 100) / 100 : Math.round(currVal),
        previous: trendIndicatorDef.isDecimal ? Math.round(prevVal * 100) / 100 : Math.round(prevVal),
      };
    });
  }, [statusFilteredReports, year, trendIndicatorKey, trendIndicatorDef.isDecimal]);

  const maxTrendVal = useMemo(() => {
    const vals = trendSeries.flatMap((d) => [d.current, d.previous]);
    return Math.max(1, ...vals);
  }, [trendSeries]);

  // Unit / Company Comparison Data
  const compareIndicatorDef = INDICATORS.find((i) => i.key === compareIndicatorKey) ?? INDICATORS[0];
  const comparisonBars = useMemo(() => {
    const compareRow = aggregatedRows.find((r) => r.key === compareIndicatorKey);
    if (!compareRow) return [];

    if (hasMultipleCompanies && compareGrouping === 'company' && viewMode === 'composite') {
      return COMPANIES.filter((c) => companyFilter === 'ALL' || c.id === companyFilter)
        .map((c) => {
          const val = activeUnits
            .filter((u) => u.companyId === c.id)
            .reduce((acc, u) => acc + (compareRow.byUnit[u.id] ?? 0), 0);
          return {
            id: c.id,
            label: c.shortName,
            sublabel: c.headquarters,
            value: compareIndicatorDef.isDecimal ? Math.round(val * 100) / 100 : Math.round(val),
          };
        })
        .sort((a, b) => b.value - a.value);
    }

    return activeUnits
      .map((u) => ({
        id: u.id,
        label: u.shortName,
        sublabel: u.companyLabel,
        value: compareRow.byUnit[u.id] ?? 0,
      }))
      .sort((a, b) => b.value - a.value);
  }, [
    aggregatedRows,
    compareIndicatorKey,
    hasMultipleCompanies,
    compareGrouping,
    viewMode,
    companyFilter,
    activeUnits,
    compareIndicatorDef.isDecimal,
  ]);

  const maxCompareVal = Math.max(1, ...comparisonBars.map((b) => b.value));
  const years = useMemo(() => getSystemYears(), []);

  // SVG line chart coordinates
  const chartW = 640;
  const chartH = 220;
  const padX = 38;
  const padY = 20;
  const plotW = chartW - padX * 2;
  const plotH = chartH - padY * 2;

  const getPointX = (idx: number) => padX + (idx / 11) * plotW;
  const getPointY = (val: number) => padY + plotH - (val / maxTrendVal) * plotH;

  const currentLinePath = trendSeries
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${getPointX(i)} ${getPointY(d.current)}`)
    .join(' ');
  const previousLinePath = trendSeries
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${getPointX(i)} ${getPointY(d.previous)}`)
    .join(' ');
  const areaPath = `${currentLinePath} L ${getPointX(11)} ${padY + plotH} L ${getPointX(0)} ${padY + plotH} Z`;

  const handleDownloadPdf = async () => {
    setGeneratingPdf(true);
    try {
      await exportAnalyticsToPdf({
        rows: aggregatedRows,
        reports: periodFilteredReports,
        statusFilteredReports,
        units: activeUnits,
        profile,
        scopeLabel,
        periodLabel,
        year,
        includeDrafts,
        dashboardTab,
        trendIndicatorKey,
        compareIndicatorKey,
        compareGrouping,
        hasMultipleCompanies,
        viewMode,
        companyFilter,
      });
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handlePrintClick = () => {
    setPrintFallbackMsg(null);
    const t0 = Date.now();
    try {
      window.print();
    } catch {
      // Blocked by sandboxed iframe
    }
    const elapsed = Date.now() - t0;
    let inIframe = false;
    try {
      inIframe = window.self !== window.top;
    } catch {
      inIframe = true;
    }
    if (inIframe && elapsed < 80) {
      setPrintFallbackMsg(
        'A janela de impressão do navegador é bloqueada neste modo incorporado; o Boletim em PDF foi gerado para download automaticamente.',
      );
      void handleDownloadPdf();
    }
  };

  return (
    <div className="space-y-6">
      {/* Print-Only Institutional Report Header */}
      <div className="hidden print-only border-b-2 border-slate-900 pb-4 mb-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <BpmACrest className="w-16 h-16 shrink-0" />
            <div>
              <div className="text-[11px] uppercase tracking-wider text-slate-600 font-semibold">
                Polícia Militar de Santa Catarina · Comando de Policiamento Ambiental
              </div>
              <h1 className="text-lg font-bold text-slate-900">
                2º Batalhão de Polícia Militar Ambiental — Boletim Estatístico Consolidado
                {dashboardTab !== 'OVERVIEW' ? ` · Seção ${dashboardTab}` : ''}
              </h1>
              <div className="text-[11px] text-slate-600 mt-0.5">
                SIGEA — Sistema Integrado de Gestão Estatística Ambiental
              </div>
            </div>
          </div>
          <div className="text-right text-[11px] text-slate-700 font-mono tabular-nums space-y-0.5 shrink-0">
            <div>Emissão: {new Date().toLocaleString('pt-BR')}</div>
            <div>Responsável: {profile.rank} {profile.fullName}</div>
            <div>Competências: {periodFilteredReports.length} registro(s)</div>
          </div>
        </div>
        <div className="mt-3 pt-2.5 border-t border-slate-300 grid grid-cols-4 gap-3 text-[11px] text-slate-800">
          <div><strong>Escopo:</strong> {scopeLabel}</div>
          <div><strong>Período:</strong> {periodLabel}</div>
          <div><strong>Visão:</strong> {dashboardTab === 'OVERVIEW' ? 'Geral (33 Indicadores)' : `Seção ${dashboardTab}`}</div>
          <div><strong>Situação:</strong> {includeDrafts ? 'Consolidados + Rascunhos' : 'Somente Consolidados'}</div>
        </div>
      </div>

      {/* Screen Header & Export Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Dashboard Estatístico — 2º BPMA</h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
            <span>{scopeLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{periodLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{periodFilteredReports.length} competência(s) lançada(s)</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportAnalyticsToExcel({
                rows: aggregatedRows,
                reports: periodFilteredReports,
                units: activeUnits,
                scopeLabel,
                periodLabel,
                year,
                sectionFilter: dashboardTab,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            {dashboardTab === 'OVERVIEW' ? 'Exportar Excel (.xlsx)' : `Exportar ${dashboardTab} (.xlsx)`}
          </button>
          <button
            type="button"
            onClick={() =>
              exportAnalyticsToCsv({
                rows: aggregatedRows,
                units: activeUnits,
                year,
                sectionFilter: dashboardTab,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-slate-600" />
            CSV
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={generatingPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            {generatingPdf ? 'Gerando PDF...' : 'Gerar PDF'}
          </button>
          <button
            type="button"
            onClick={handlePrintClick}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5 text-slate-600" />
            Imprimir
          </button>
        </div>
      </div>

      {printFallbackMsg && (
        <div className="no-print flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg">
          <span>{printFallbackMsg}</span>
          <button
            type="button"
            onClick={() => setPrintFallbackMsg(null)}
            className="text-amber-800 hover:text-amber-950 font-semibold cursor-pointer whitespace-nowrap"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Dashboard Navigation: Visão Geral + 5 Seções */}
      <div className="bg-white border border-slate-200 rounded-lg p-1.5 flex items-center gap-1 overflow-x-auto no-print">
        <button
          type="button"
          onClick={() => setDashboardTab('OVERVIEW')}
          className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            dashboardTab === 'OVERVIEW'
              ? 'bg-emerald-800 text-white'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          Visão Geral (33)
        </button>
        {SECTIONS.map((s) => {
          const isActive = dashboardTab === s.id;
          const shortTitle =
            s.id === 'P3'
              ? 'P3 · Operações'
              : s.id === 'FAUNA'
                ? 'FAUNA · Animais'
                : s.id === 'SETEC'
                  ? 'SETEC · Processos e Área'
                  : s.id === 'GEA'
                    ? 'GEA · Educação'
                    : 'P1 · Efetivo';
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setDashboardTab(s.id)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-emerald-800 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              {shortTitle}
            </button>
          );
        })}
      </div>

      {/* Filter Control Strip */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4 no-print">
        <div className="flex flex-wrap items-end gap-4">
          {canChooseMultiple && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Modo de Visualização</label>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
                <button
                  type="button"
                  onClick={() => setViewMode('composite')}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    viewMode === 'composite'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Composta (Consolidado)
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('individual')}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    viewMode === 'individual'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Individualizada
                </button>
              </div>
            </div>
          )}

          {viewMode === 'composite' && hasMultipleCompanies && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Companhia / Escopo</label>
              <select
                value={companyFilter}
                onChange={(e) => setCompanyFilter(e.target.value as 'ALL' | CompanyId)}
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
              >
                <option value="ALL">Todo o 2º BPMA (9 unidades)</option>
                {COMPANIES.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          )}

          {viewMode === 'individual' && canChooseMultiple && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Unidade</label>
              <select
                value={individualUnitId}
                onChange={(e) => setIndividualUnitId(e.target.value as OperationalUnitId)}
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
              >
                {allowedUnits.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.companyLabel})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Ano</label>
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700 font-mono"
            >
              {years.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Recorte Temporal</label>
            <select
              value={periodMode}
              onChange={(e) => setPeriodMode(e.target.value as 'annual' | 'month' | 'range')}
              className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
            >
              <option value="annual">Acumulado do Ano</option>
              <option value="month">Mês Específico</option>
              <option value="range">Intervalo de Meses</option>
            </select>
          </div>

          {periodMode === 'month' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Mês</label>
              <select
                value={singleMonth}
                onChange={(e) => setSingleMonth(Number(e.target.value))}
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
              >
                {MONTHS_PT.map((m) => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </select>
            </div>
          )}

          {periodMode === 'range' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">De</label>
                <select
                  value={startMonth}
                  onChange={(e) => setStartMonth(Number(e.target.value))}
                  className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                >
                  {MONTHS_PT.map((m) => (
                    <option key={m.value} value={m.value}>{m.short}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Até</label>
                <select
                  value={endMonth}
                  onChange={(e) => setEndMonth(Number(e.target.value))}
                  className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                >
                  {MONTHS_PT.map((m) => (
                    <option key={m.value} value={m.value}>{m.short}</option>
                  ))}
                </select>
              </div>
            </>
          )}

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 pb-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeDrafts}
              onChange={(e) => setIncludeDrafts(e.target.checked)}
              className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
            />
            Incluir rascunhos não enviados
          </label>
        </div>

        {/* Quick Period Shortcuts */}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          <span className="text-[11px] font-medium text-slate-500 mr-1">Atalhos rápidos:</span>
          {[
            {
              label: `Último mês (${MONTHS_PT[latestAvailableMonthInYear - 1]?.short ?? ''})`,
              active: periodMode === 'month' && singleMonth === latestAvailableMonthInYear,
              onClick: () => {
                setPeriodMode('month');
                setSingleMonth(latestAvailableMonthInYear);
              },
            },
            {
              label: '1º Trimestre',
              active: periodMode === 'range' && startMonth === 1 && endMonth === 3,
              onClick: () => {
                setPeriodMode('range');
                setStartMonth(1);
                setEndMonth(3);
              },
            },
            {
              label: '2º Trimestre',
              active: periodMode === 'range' && startMonth === 4 && endMonth === 6,
              onClick: () => {
                setPeriodMode('range');
                setStartMonth(4);
                setEndMonth(6);
              },
            },
            {
              label: '1º Semestre',
              active: periodMode === 'range' && startMonth === 1 && endMonth === 6,
              onClick: () => {
                setPeriodMode('range');
                setStartMonth(1);
                setEndMonth(6);
              },
            },
            {
              label: '2º Semestre',
              active: periodMode === 'range' && startMonth === 7 && endMonth === 12,
              onClick: () => {
                setPeriodMode('range');
                setStartMonth(7);
                setEndMonth(12);
              },
            },
            {
              label: 'Ano Completo',
              active: periodMode === 'annual',
              onClick: () => setPeriodMode('annual'),
            },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={preset.onClick}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                preset.active
                  ? 'bg-emerald-800 text-white border-emerald-800'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {periodFilteredReports.length === 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2 no-print">
          <span>
            Nenhuma competência {includeDrafts ? 'lançada' : 'consolidada'} foi encontrada para{' '}
            <strong>{periodLabel}</strong> no escopo selecionado.
          </span>
          {!includeDrafts && (
            <button
              type="button"
              onClick={() => setIncludeDrafts(true)}
              className="font-semibold underline hover:text-amber-950 cursor-pointer whitespace-nowrap"
            >
              Incluir rascunhos não enviados
            </button>
          )}
        </div>
      )}

      {dashboardTab !== 'OVERVIEW' ? (
        <SectionDashboards
          section={dashboardTab}
          aggregatedRows={aggregatedRows}
          periodFilteredReports={periodFilteredReports}
          statusFilteredReports={statusFilteredReports}
          activeUnits={activeUnits}
          year={year}
          periodLabel={periodLabel}
          hasMultipleCompanies={hasMultipleCompanies}
          viewMode={viewMode}
          companyFilter={companyFilter}
        />
      ) : (
        <>
          {/* 6 Primary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 print-cols-6">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">01 · Ocorrências Atendidas</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatIndicatorValue(getRowTotal('ind_01'), 'ind_01')}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Pendentes (02, últ. mês):{' '}
            <span className="font-mono">{formatIndicatorValue(getRowTotal('ind_02'), 'ind_02')}</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">03 · Programações Operacionais</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatIndicatorValue(getRowTotal('ind_03'), 'ind_03')}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            BO&apos;s (07): <span className="font-mono">{formatIndicatorValue(getRowTotal('ind_33'), 'ind_33')}</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">16 · AIAs Lavrados</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatIndicatorValue(getRowTotal('ind_14'), 'ind_14')}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Audiências (20): <span className="font-mono">{formatIndicatorValue(getRowTotal('ind_18'), 'ind_18')}</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Entradas de Fauna (08–10, 14)</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {overviewFaunaIntake.totalEntradas.toLocaleString('pt-BR')}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Solturas (11): <span className="font-mono">{formatIndicatorValue(getRowTotal('ind_09'), 'ind_09')}</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">24 · Área Degradada (ha)</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatIndicatorValue(getRowTotal('ind_22'), 'ind_22')}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Recuperada (25): <span className="font-mono">{formatIndicatorValue(getRowTotal('ind_23'), 'ind_23')} ha</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">33 · Efetivo Total (P1)</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-800">
            {formatIndicatorValue(getRowTotal('ind_32'), 'ind_32')}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Último mês preenchido · não somado
          </div>
        </div>
      </div>

      <P3SpheresPanel
        aggregatedRows={aggregatedRows}
        activeUnits={activeUnits}
        periodLabel={periodLabel}
        hasMultipleCompanies={hasMultipleCompanies}
        viewMode={viewMode}
        companyFilter={companyFilter}
      />

      {/* Charts Row: Annual Evolution + Unit Comparison */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 print-cols-2 print-break-inside-avoid">
        {/* Annual Evolution Line Chart */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-emerald-700" />
                Evolução Histórica Anual ({year} vs {year - 1})
              </h3>
              <p className="text-xs text-slate-500">
                {trendIndicatorDef.aggregation === 'snapshot'
                  ? 'Valor absoluto existente em cada mês (não acumulado no ano)'
                  : 'Comparativo mensal dentro do escopo selecionado'}
              </p>
            </div>
            <select
              value={trendIndicatorKey}
              onChange={(e) => setTrendIndicatorKey(e.target.value as IndicatorKey)}
              className="max-w-[260px] px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
            >
              {INDICATORS.map((ind) => (
                <option key={ind.key} value={ind.key}>
                  {ind.code} · {ind.label}
                </option>
              ))}
            </select>
          </div>

          <div className="relative">
            <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-56 overflow-visible">
              {/* Grid lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = padY + plotH - ratio * plotH;
                const val = ratio * maxTrendVal;
                return (
                  <g key={ratio}>
                    <line
                      x1={padX}
                      y1={y}
                      x2={chartW - padX}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeDasharray={ratio === 0 ? undefined : '3 3'}
                    />
                    <text
                      x={padX - 6}
                      y={y + 3}
                      textAnchor="end"
                      className="fill-slate-400 text-[10px] font-mono"
                    >
                      {trendIndicatorDef.isDecimal ? val.toFixed(1) : Math.round(val)}
                    </text>
                  </g>
                );
              })}

              {/* Area & Lines */}
              <path d={areaPath} fill="#15803D" fillOpacity="0.08" />
              <path
                d={previousLinePath}
                fill="none"
                stroke="#94A3B8"
                strokeWidth="1.75"
                strokeDasharray="4 4"
              />
              <path d={currentLinePath} fill="none" stroke="#15803D" strokeWidth="2.25" />

              {/* Points & Month Labels */}
              {trendSeries.map((d, i) => {
                const cx = getPointX(i);
                const cy = getPointY(d.current);
                return (
                  <g
                    key={d.month}
                    onMouseEnter={() => setHoveredMonthIdx(i)}
                    onMouseLeave={() => setHoveredMonthIdx(null)}
                    className="cursor-pointer"
                  >
                    <circle cx={cx} cy={getPointY(d.previous)} r={2.5} fill="#94A3B8" />
                    <circle
                      cx={cx}
                      cy={cy}
                      r={hoveredMonthIdx === i ? 5 : 3.5}
                      fill="#15803D"
                      stroke="#FFFFFF"
                      strokeWidth="1.5"
                    />
                    <text
                      x={cx}
                      y={chartH - 2}
                      textAnchor="middle"
                      className="fill-slate-500 text-[10px] font-mono"
                    >
                      {d.short}
                    </text>
                  </g>
                );
              })}
            </svg>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 border-t border-slate-100 pt-2.5">
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-emerald-700 inline-block" />
                  {year}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 border-t-2 border-dashed border-slate-400 inline-block" />
                  {year - 1}
                </span>
              </div>

              {hoveredMonthIdx !== null ? (
                <div className="font-mono tabular-nums text-slate-900">
                  {trendSeries[hoveredMonthIdx].label}:{' '}
                  <strong>{formatIndicatorValue(trendSeries[hoveredMonthIdx].current, trendIndicatorKey)}</strong> ({year}) ·{' '}
                  {formatIndicatorValue(trendSeries[hoveredMonthIdx].previous, trendIndicatorKey)} ({year - 1})
                </div>
              ) : (
                <div className="text-slate-400">Passe o cursor nos pontos para detalhar o mês</div>
              )}
            </div>
          </div>
        </div>

        {/* Unit / Company Comparison Bar Chart */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <BarChart3 className="w-4 h-4 text-emerald-700" />
                Comparativo entre {compareGrouping === 'company' && hasMultipleCompanies ? 'Companhias' : 'Unidades'}
              </h3>
              <p className="text-xs text-slate-500">
                {periodLabel}
                {compareIndicatorDef.aggregation === 'snapshot'
                  ? ' · Valor absoluto (últ. competência, não somado)'
                  : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {hasMultipleCompanies && viewMode === 'composite' && (
                <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded text-[11px]">
                  <button
                    type="button"
                    onClick={() => setCompareGrouping('unit')}
                    className={`px-2 py-1 rounded cursor-pointer ${
                      compareGrouping === 'unit' ? 'bg-white text-slate-900 font-medium shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Unidades
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompareGrouping('company')}
                    className={`px-2 py-1 rounded cursor-pointer ${
                      compareGrouping === 'company' ? 'bg-white text-slate-900 font-medium shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Companhias
                  </button>
                </div>
              )}

              <select
                value={compareIndicatorKey}
                onChange={(e) => setCompareIndicatorKey(e.target.value as IndicatorKey)}
                className="max-w-[230px] px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
              >
                {INDICATORS.map((ind) => (
                  <option key={ind.key} value={ind.key}>
                    {ind.code} · {ind.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2.5">
            {comparisonBars.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                Sem unidades selecionadas para comparação.
              </div>
            ) : (
              comparisonBars.map((item) => {
                const widthPct = maxCompareVal > 0 ? Math.max(2, (item.value / maxCompareVal) * 100) : 0;
                return (
                  <div key={item.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800">
                        {item.label}{' '}
                        <span className="text-slate-400 font-normal">· {item.sublabel}</span>
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {formatIndicatorValue(item.value, compareIndicatorKey)}{' '}
                        {compareIndicatorDef.unitLabel === 'ha' ? 'ha' : ''}
                      </span>
                    </div>
                    <div className="w-full h-2.5 bg-slate-100 rounded-sm overflow-hidden">
                      <div
                        className="h-full bg-emerald-700 rounded-sm transition-all duration-200"
                        style={{ width: `${item.value === 0 ? 0 : widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Full 32-Indicator Analytical Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setSectionFilter('ALL')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                sectionFilter === 'ALL'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Todas (33)
            </button>
            {SECTIONS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSectionFilter(s.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  sectionFilter === s.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {s.id}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar indicador na tabela..."
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-3 w-12">Aba</th>
                <th className="py-2.5 px-3 w-20">Seção</th>
                <th className="py-2.5 px-3 min-w-[260px]">Indicador</th>
                <th className="py-2.5 px-3 text-right bg-emerald-50/70 text-emerald-950 whitespace-nowrap">
                  Total Consolidado
                </th>
                {activeUnits.length > 1 &&
                  activeUnits.map((u) => (
                    <th key={u.id} className="py-2.5 px-3 text-right whitespace-nowrap">
                      {u.shortName}
                    </th>
                  ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredTableRows.map((row) => (
                <tr key={row.key} className="hover:bg-slate-50/80">
                  <td className="py-2 px-3 font-mono tabular-nums text-slate-500">{row.code}</td>
                  <td className="py-2 px-3 font-semibold text-slate-700">{row.section}</td>
                  <td className="py-2 px-3 text-slate-900 font-medium">
                    {row.label}
                    {row.unitLabel === 'ha' && (
                      <span className="text-slate-400 font-normal ml-1">(ha)</span>
                    )}
                    {row.aggregation === 'snapshot' && (
                      <span className="text-slate-500 font-normal ml-1.5 text-[11px]">
                        · Última competência (não somado)
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-slate-900 bg-emerald-50/40">
                    {formatIndicatorValue(row.total, row.key)}
                  </td>
                  {activeUnits.length > 1 &&
                    activeUnits.map((u) => (
                      <td
                        key={u.id}
                        className="py-2 px-3 text-right font-mono tabular-nums text-slate-700"
                      >
                        {formatIndicatorValue(row.byUnit[u.id] ?? 0, row.key)}
                      </td>
                    ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}

      {/* Observações e Ressalvas das Competências (exibidas na tela e no PDF quando existirem) */}
      {reportsWithNotes.length > 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden print-break-inside-avoid">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              Observações e Ressalvas das Competências
            </h3>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {reportsWithNotes.length} registro(s) no período
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {reportsWithNotes.map((r) => {
              const unitObj = activeUnits.find((u) => u.id === r.unitId);
              const monthObj = MONTHS_PT.find((m) => m.value === r.month);
              return (
                <div key={r.reportId} className="px-4 py-3 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <strong className="text-slate-900">{unitObj?.name ?? r.unitId}</strong>
                    <span aria-hidden="true">·</span>
                    <span>{unitObj?.companyLabel ?? r.companyId}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {monthObj?.label ?? r.month}/{r.year}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{r.updatedByName}</span>
                    {r.status === 'draft' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-700 font-medium">Rascunho</span>
                      </>
                    )}
                  </div>
                  <p className="text-xs text-slate-700 whitespace-pre-line leading-relaxed">
                    {r.notes}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 text-xs text-slate-500 no-print">
          Nenhuma unidade registrou observações ou ressalvas textuais para o período e escopo selecionados.
        </div>
      )}

      {/* Print-Only Formal Bulletin Footer */}
      <div className="hidden print-only border-t border-slate-300 pt-4 mt-6 text-[11px] text-slate-700">
        <div className="flex items-end justify-between gap-8">
          <div>
            <div>Documento gerado eletronicamente via SIGEA — 2º BPMA</div>
            <div className="text-slate-500">
              {scopeLabel} · {periodLabel}
            </div>
          </div>
          <div className="text-center min-w-[260px]">
            <div className="border-t border-slate-500 pt-1 font-medium text-slate-900">
              {profile.rank} {profile.fullName}
            </div>
            <div className="text-[10px] text-slate-500">Responsável pela emissão</div>
          </div>
        </div>
      </div>
    </div>
  );
}
