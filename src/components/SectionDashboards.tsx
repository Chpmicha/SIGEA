import { BarChart3, TrendingUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  COMPANIES,
  INDICATORS,
  MONTHS_PT,
  SECTIONS,
  computeFaunaIntakeStats,
  formatIndicatorValue,
  type OperationalUnitInfo,
} from '../constants/bpma';
import type { AggregatedRow } from '../lib/exportUtils';
import type {
  CompanyId,
  IndicatorKey,
  IndicatorSection,
  MonthlyReport,
  OperationalUnitId,
} from '../types/bpma';
import { P3SpheresPanel } from './P3SpheresPanel';

interface SectionDashboardsProps {
  section: IndicatorSection;
  aggregatedRows: AggregatedRow[];
  periodFilteredReports: MonthlyReport[];
  statusFilteredReports: MonthlyReport[];
  activeUnits: OperationalUnitInfo[];
  year: number;
  periodLabel: string;
  hasMultipleCompanies: boolean;
  viewMode: 'composite' | 'individual';
  companyFilter: 'ALL' | CompanyId;
}

function pct(part: number, total: number): string {
  if (total <= 0) return '0,0%';
  return `${((part / total) * 100).toLocaleString('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}%`;
}

function ratio(num: number, den: number): string {
  if (den <= 0) return '0,0';
  return (num / den).toLocaleString('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

interface DualSeriesChartProps {
  title: string;
  subtitle: string;
  year: number;
  seriesAName: string;
  seriesBName?: string;
  data: {
    month: number;
    short: string;
    label: string;
    a: number;
    b?: number;
  }[];
  isDecimal?: boolean;
  controls?: React.ReactNode;
  formatTooltip?: (item: {
    month: number;
    short: string;
    label: string;
    a: number;
    b?: number;
  }) => string;
}

function DualSeriesChart({
  title,
  subtitle,
  seriesAName,
  seriesBName,
  data,
  isDecimal = false,
  controls,
  formatTooltip,
}: DualSeriesChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const maxVal = useMemo(() => {
    const vals = data.flatMap((d) => (d.b !== undefined ? [d.a, d.b] : [d.a]));
    return Math.max(1, ...vals);
  }, [data]);

  const chartW = 640;
  const chartH = 220;
  const padX = 42;
  const padY = 20;
  const plotW = chartW - padX * 2;
  const plotH = chartH - padY * 2;

  const getX = (idx: number) => padX + (idx / 11) * plotW;
  const getY = (val: number) => padY + plotH - (val / maxVal) * plotH;

  const pathA = data.map((d, i) => `${i === 0 ? 'M' : 'L'} ${getX(i)} ${getY(d.a)}`).join(' ');
  const areaA = `${pathA} L ${getX(11)} ${padY + plotH} L ${getX(0)} ${padY + plotH} Z`;
  const hasB = data.some((d) => d.b !== undefined);
  const pathB = hasB
    ? data.map((d, i) => `${i === 0 ? 'M' : 'L'} ${getX(i)} ${getY(d.b ?? 0)}`).join(' ')
    : '';

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{title}</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
        </div>
        {controls && <div className="shrink-0">{controls}</div>}
      </div>

      <div className="relative">
        <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-56 overflow-visible">
          {[0, 0.25, 0.5, 0.75, 1].map((step) => {
            const y = padY + plotH - step * plotH;
            const val = step * maxVal;
            return (
              <g key={step}>
                <line
                  x1={padX}
                  y1={y}
                  x2={chartW - padX}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeDasharray={step === 0 ? undefined : '3 3'}
                />
                <text
                  x={padX - 6}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px] font-mono"
                >
                  {isDecimal ? val.toFixed(1) : Math.round(val)}
                </text>
              </g>
            );
          })}

          <path d={areaA} fill="#15803D" fillOpacity="0.08" />
          {hasB && (
            <path
              d={pathB}
              fill="none"
              stroke="#64748B"
              strokeWidth="1.75"
              strokeDasharray="4 4"
            />
          )}
          <path d={pathA} fill="none" stroke="#15803D" strokeWidth="2.25" />

          {data.map((d, i) => {
            const cx = getX(i);
            const cyA = getY(d.a);
            return (
              <g
                key={d.month}
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                {hasB && <circle cx={cx} cy={getY(d.b ?? 0)} r={2.5} fill="#64748B" />}
                <circle
                  cx={cx}
                  cy={cyA}
                  r={hoveredIdx === i ? 5 : 3.5}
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
              {seriesAName}
            </span>
            {hasB && seriesBName && (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 border-t-2 border-dashed border-slate-500 inline-block" />
                {seriesBName}
              </span>
            )}
          </div>

          {hoveredIdx !== null ? (
            <div className="font-mono tabular-nums text-slate-900">
              {formatTooltip
                ? formatTooltip(data[hoveredIdx])
                : `${data[hoveredIdx].label}: ${data[hoveredIdx].a.toLocaleString('pt-BR')}${
                    data[hoveredIdx].b !== undefined
                      ? ` · ${seriesBName}: ${data[hoveredIdx].b?.toLocaleString('pt-BR')}`
                      : ''
                  }`}
            </div>
          ) : (
            <div className="text-slate-400">Passe o cursor nos pontos para detalhar o mês</div>
          )}
        </div>
      </div>
    </div>
  );
}

interface ComparisonBarsCardProps {
  title: string;
  subtitle: string;
  items: { id: string; label: string; sublabel: string; value: number; formatted: string }[];
  grouping: 'unit' | 'company';
  onChangeGrouping: (g: 'unit' | 'company') => void;
  showGroupingToggle: boolean;
  controls?: React.ReactNode;
}

function ComparisonBarsCard({
  title,
  subtitle,
  items,
  grouping,
  onChangeGrouping,
  showGroupingToggle,
  controls,
}: ComparisonBarsCardProps) {
  const maxVal = Math.max(1, ...items.map((i) => i.value));

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
            <BarChart3 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{title}</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {showGroupingToggle && (
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded text-[11px]">
              <button
                type="button"
                onClick={() => onChangeGrouping('unit')}
                className={`px-2 py-1 rounded cursor-pointer whitespace-nowrap ${
                  grouping === 'unit'
                    ? 'bg-white text-slate-900 font-medium shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                Unidades
              </button>
              <button
                type="button"
                onClick={() => onChangeGrouping('company')}
                className={`px-2 py-1 rounded cursor-pointer whitespace-nowrap ${
                  grouping === 'company'
                    ? 'bg-white text-slate-900 font-medium shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                Companhias
              </button>
            </div>
          )}
          {controls}
        </div>
      </div>

      <div className="space-y-2.5">
        {items.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            Sem unidades selecionadas para comparação.
          </div>
        ) : (
          items.map((item) => {
            const widthPct = maxVal > 0 ? Math.max(2, (item.value / maxVal) * 100) : 0;
            return (
              <div key={item.id} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800">
                    {item.label}{' '}
                    <span className="text-slate-400 font-normal">· {item.sublabel}</span>
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {item.formatted}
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
  );
}

interface SectionIndicatorTableProps {
  title: string;
  rows: AggregatedRow[];
  activeUnits: OperationalUnitInfo[];
  extraUnitSummaryLabel?: string;
  computeExtraUnitValue?: (unitId: OperationalUnitId) => string;
  extraTotalValue?: string;
}

function SectionIndicatorTable({
  title,
  rows,
  activeUnits,
  extraUnitSummaryLabel,
  computeExtraUnitValue,
  extraTotalValue,
}: SectionIndicatorTableProps) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        <span className="text-xs text-slate-500 font-mono tabular-nums">
          {rows.length} indicador(es)
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
              <th className="py-2.5 px-3 w-12">Aba</th>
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
            {rows.map((row) => (
              <tr key={row.key} className="hover:bg-slate-50/80">
                <td className="py-2 px-3 font-mono tabular-nums text-slate-500">{row.code}</td>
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
            {extraUnitSummaryLabel && computeExtraUnitValue && (
              <tr className="bg-slate-50/90 border-t border-slate-200 font-semibold text-xs">
                <td className="py-2.5 px-3 font-mono text-slate-400">—</td>
                <td className="py-2.5 px-3 text-slate-800">{extraUnitSummaryLabel}</td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-900 bg-emerald-50/60">
                  {extraTotalValue ?? '—'}
                </td>
                {activeUnits.length > 1 &&
                  activeUnits.map((u) => (
                    <td
                      key={u.id}
                      className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800"
                    >
                      {computeExtraUnitValue(u.id)}
                    </td>
                  ))}
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SectionDashboards({
  section,
  aggregatedRows,
  periodFilteredReports,
  statusFilteredReports,
  activeUnits,
  year,
  periodLabel,
  hasMultipleCompanies,
  viewMode,
  companyFilter,
}: SectionDashboardsProps) {
  const [grouping, setGrouping] = useState<'unit' | 'company'>('unit');
  const [p3CompareKey, setP3CompareKey] = useState<IndicatorKey>('ind_01');
  const [p3TrendMode, setP3TrendMode] = useState<'atend_vs_pend' | 'prev_vs_atend'>('atend_vs_pend');
  const [setecTrendKey, setSetecTrendKey] = useState<IndicatorKey>('ind_14');
  const [setecCompareKey, setSetecCompareKey] = useState<IndicatorKey>('ind_14');
  const [geaTrendKey, setGeaTrendKey] = useState<IndicatorKey>('ind_28');
  const [p1CompareMetric, setP1CompareMetric] = useState<'efetivo' | 'ocorr' | 'prev' | 'aia'>(
    'efetivo',
  );

  const sectionMeta = SECTIONS.find((s) => s.id === section);
  const sectionRows = useMemo(
    () => aggregatedRows.filter((r) => r.section === section),
    [aggregatedRows, section],
  );
  const sectionIndicators = useMemo(
    () => INDICATORS.filter((i) => i.section === section),
    [section],
  );

  const rowMap = useMemo(() => {
    const map = new Map<IndicatorKey, AggregatedRow>();
    for (const r of aggregatedRows) map.set(r.key, r);
    return map;
  }, [aggregatedRows]);

  const getTotal = (key: IndicatorKey): number => rowMap.get(key)?.total ?? 0;
  const getUnitVal = (key: IndicatorKey, unitId: OperationalUnitId): number =>
    rowMap.get(key)?.byUnit[unitId] ?? 0;

  const showGroupingToggle = hasMultipleCompanies && viewMode === 'composite';

  const buildUnitOrCompanyItems = (
    computeUnitValue: (unitId: OperationalUnitId) => number,
    formatValue: (v: number) => string,
  ) => {
    if (showGroupingToggle && grouping === 'company') {
      return COMPANIES.filter((c) => companyFilter === 'ALL' || c.id === companyFilter)
        .map((c) => {
          const val = activeUnits
            .filter((u) => u.companyId === c.id)
            .reduce((acc, u) => acc + computeUnitValue(u.id), 0);
          return {
            id: c.id,
            label: c.shortName,
            sublabel: c.headquarters,
            value: val,
            formatted: formatValue(val),
          };
        })
        .sort((a, b) => b.value - a.value);
    }

    return activeUnits
      .map((u) => {
        const val = computeUnitValue(u.id);
        return {
          id: u.id,
          label: u.shortName,
          sublabel: u.companyLabel,
          value: val,
          formatted: formatValue(val),
        };
      })
      .sort((a, b) => b.value - a.value);
  };

  // Monthly helper across active units in a specific year
  const monthlySum = (mVal: number, targetYear: number, key: IndicatorKey): number =>
    statusFilteredReports
      .filter((r) => r.year === targetYear && r.month === mVal)
      .reduce((acc, r) => acc + Number(r.indicators[key] ?? 0), 0);

  if (section === 'P3') {
    const ind01 = getTotal('ind_01');
    const ind02 = getTotal('ind_02');
    const ind03 = getTotal('ind_03');
    const ind04 = getTotal('ind_04');
    const ind05 = getTotal('ind_05');
    const ind06 = getTotal('ind_06');
    const ind33 = getTotal('ind_33');
    const totalDemanda = ind01 + ind02;

    const p3TrendData = MONTHS_PT.map((m) => {
      const a01 = monthlySum(m.value, year, 'ind_01');
      const p02 = monthlySum(m.value, year, 'ind_02');
      const prog03 = monthlySum(m.value, year, 'ind_03');
      return p3TrendMode === 'atend_vs_pend'
        ? { month: m.value, short: m.short, label: m.label, a: a01, b: p02 }
        : { month: m.value, short: m.short, label: m.label, a: prog03, b: a01 };
    });

    const compareIndDef = INDICATORS.find((i) => i.key === p3CompareKey) ?? sectionIndicators[0];
    const compareItems = buildUnitOrCompanyItems(
      (uId) => getUnitVal(p3CompareKey, uId),
      (v) => formatIndicatorValue(v, p3CompareKey),
    );

    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-lg px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-semibold text-slate-900">{sectionMeta?.label}</div>
            <div className="text-xs text-slate-500">
              Indicadores 01 a 07 · {periodLabel} · {periodFilteredReports.length} competência(s)
            </div>
          </div>
          <div className="text-xs text-slate-600 font-mono tabular-nums">
            Taxa global de atendimento: <strong className="text-emerald-800">{pct(ind01, totalDemanda)}</strong>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3.5 print-cols-6">
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">01 · Ocorr. Atendidas</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatIndicatorValue(ind01, 'ind_01')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Resolução: <span className="font-mono">{pct(ind01, totalDemanda)}</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">02 · Ocorr. Pendentes</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-amber-700">
              {formatIndicatorValue(ind02, 'ind_02')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Últ. mês · não somado
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">03 · Prog. Operacionais</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-800">
              {formatIndicatorValue(ind03, 'ind_03')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Soma à Esfera Preventiva
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">05 · BOA&apos;s → NIPA&apos;s</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatIndicatorValue(ind05, 'ind_05')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Esfera Penal ({pct(ind05, ind01)})
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">06 · BOA&apos;s → TC&apos;s</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatIndicatorValue(ind06, 'ind_06')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Esfera Penal ({pct(ind06, ind01)})
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">07 · BO - Boletins</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatIndicatorValue(ind33, 'ind_33')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Esfera Preventiva ({pct(ind33, ind01)})
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">04 · Armas Apreendidas</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatIndicatorValue(ind04, 'ind_04')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">Armas de fogo no período</div>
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

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 print-cols-2 print-break-inside-avoid">
          <DualSeriesChart
            title={`Evolução Mensal P3 (${year})`}
            subtitle={
              p3TrendMode === 'atend_vs_pend'
                ? 'Ocorrências atendidas vs. saldo pendente absoluto por mês'
                : 'Programações operacionais em comparação às ocorrências atendidas por mês'
            }
            year={year}
            seriesAName={p3TrendMode === 'atend_vs_pend' ? 'Atendidas (01)' : 'Prog. Operac. (03)'}
            seriesBName={p3TrendMode === 'atend_vs_pend' ? 'Pendentes (02)' : 'Atendidas (01)'}
            data={p3TrendData}
            controls={
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded text-[11px]">
                <button
                  type="button"
                  onClick={() => setP3TrendMode('atend_vs_pend')}
                  className={`px-2 py-1 rounded cursor-pointer whitespace-nowrap ${
                    p3TrendMode === 'atend_vs_pend'
                      ? 'bg-white text-slate-900 font-medium shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Atend. × Pend.
                </button>
                <button
                  type="button"
                  onClick={() => setP3TrendMode('prev_vs_atend')}
                  className={`px-2 py-1 rounded cursor-pointer whitespace-nowrap ${
                    p3TrendMode === 'prev_vs_atend'
                      ? 'bg-white text-slate-900 font-medium shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Prog. × Atend.
                </button>
              </div>
            }
            formatTooltip={(d) =>
              p3TrendMode === 'atend_vs_pend'
                ? `${d.label}: ${d.a} atendidas · ${d.b ?? 0} pendentes (${pct(d.a, d.a + (d.b ?? 0))})`
                : `${d.label}: ${d.a} programações operacionais · ${d.b ?? 0} atendidas`
            }
          />

          <ComparisonBarsCard
            title={`Comparativo P3 — ${compareIndDef.label}`}
            subtitle={`${periodLabel}${
              compareIndDef.aggregation === 'snapshot'
                ? ' · Valor absoluto (últ. competência, não somado)'
                : ''
            }`}
            items={compareItems}
            grouping={grouping}
            onChangeGrouping={setGrouping}
            showGroupingToggle={showGroupingToggle}
            controls={
              <select
                value={p3CompareKey}
                onChange={(e) => setP3CompareKey(e.target.value as IndicatorKey)}
                className="max-w-[220px] px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
              >
                {sectionIndicators.map((ind) => (
                  <option key={ind.key} value={ind.key}>
                    {ind.code} · {ind.label}
                  </option>
                ))}
              </select>
            }
          />
        </div>

        <SectionIndicatorTable
          title="Indicadores P3 por Unidade"
          rows={sectionRows}
          activeUnits={activeUnits}
          extraUnitSummaryLabel="Taxa de Atendimento (01 ÷ (01 + 02))"
          extraTotalValue={pct(ind01, totalDemanda)}
          computeExtraUnitValue={(uId) => {
            const u01 = getUnitVal('ind_01', uId);
            const u02 = getUnitVal('ind_02', uId);
            return pct(u01, u01 + u02);
          }}
        />
      </div>
    );
  }

  if (section === 'FAUNA') {
    const ind07 = getTotal('ind_07');
    const ind08 = getTotal('ind_08');
    const ind34 = getTotal('ind_34');
    const ind09 = getTotal('ind_09');
    const ind10 = getTotal('ind_10');
    const ind11 = getTotal('ind_11');
    const ind12 = getTotal('ind_12');

    const intake = computeFaunaIntakeStats({ ind07, ind08, ind34, ind12 });
    const totalEntradas = intake.totalEntradas;

    const unitEntradas = (uId: OperationalUnitId) =>
      computeFaunaIntakeStats({
        ind07: getUnitVal('ind_07', uId),
        ind08: getUnitVal('ind_08', uId),
        ind34: getUnitVal('ind_34', uId),
        ind12: getUnitVal('ind_12', uId),
      }).totalEntradas;

    const faunaTrendData = MONTHS_PT.map((m) => {
      const entradas =
        monthlySum(m.value, year, 'ind_07') +
        monthlySum(m.value, year, 'ind_08') +
        monthlySum(m.value, year, 'ind_34') +
        monthlySum(m.value, year, 'ind_12');
      const soltos = monthlySum(m.value, year, 'ind_09');
      return { month: m.value, short: m.short, label: m.label, a: entradas, b: soltos };
    });

    const unitFlowItems =
      showGroupingToggle && grouping === 'company'
        ? COMPANIES.filter((c) => companyFilter === 'ALL' || c.id === companyFilter).map((c) => {
            const cUnits = activeUnits.filter((u) => u.companyId === c.id);
            const ent = cUnits.reduce((acc, u) => acc + unitEntradas(u.id), 0);
            const sol = cUnits.reduce((acc, u) => acc + getUnitVal('ind_09', u.id), 0);
            const hv = cUnits.reduce((acc, u) => acc + getUnitVal('ind_10', u.id), 0);
            const cetas = cUnits.reduce((acc, u) => acc + getUnitVal('ind_11', u.id), 0);
            return { id: c.id, label: c.shortName, sublabel: c.headquarters, ent, sol, hv, cetas };
          })
        : activeUnits.map((u) => ({
            id: u.id,
            label: u.shortName,
            sublabel: u.companyLabel,
            ent: unitEntradas(u.id),
            sol: getUnitVal('ind_09', u.id),
            hv: getUnitVal('ind_10', u.id),
            cetas: getUnitVal('ind_11', u.id),
          }));

    const maxEntradas = Math.max(1, ...unitFlowItems.map((i) => i.ent));
    const intakeMeans = [
      {
        code: '08',
        label: 'Entrega Voluntária',
        value: intake.entregaVoluntaria,
        color: 'bg-emerald-700',
        textColor: 'text-emerald-800',
      },
      {
        code: '09',
        label: 'Resgatados pela Guarnição',
        value: intake.resgatadosGuarnicao,
        color: 'bg-teal-600',
        textColor: 'text-teal-800',
      },
      {
        code: '10',
        label: 'Entregues no Quartel (Comunidade)',
        value: intake.resgatadosComunidade,
        color: 'bg-amber-500',
        textColor: 'text-amber-800',
      },
      {
        code: '14',
        label: 'Apreendidos Proc. Adm. (SETEC)',
        value: intake.apreendidosAdm,
        color: 'bg-slate-600',
        textColor: 'text-slate-800',
      },
    ];

    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-lg px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-semibold text-slate-900">{sectionMeta?.label}</div>
            <div className="text-xs text-slate-500">
              Indicadores 08 a 13 (e 14 · Apreensões nas entradas) · {periodLabel} · {periodFilteredReports.length} competência(s)
            </div>
          </div>
          <div className="text-xs text-slate-600 font-mono tabular-nums">
            Soltura sobre entradas: <strong className="text-emerald-800">{pct(ind09, totalEntradas)}</strong>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 print-cols-6">
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">Total Entradas (08–10, 14)</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {totalEntradas.toLocaleString('pt-BR')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">Soma dos 4 meios de entrada</div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">09 · Resg. Guarnição</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatIndicatorValue(ind08, 'ind_08')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Participação: <span className="font-mono">{pct(ind08, totalEntradas)}</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">10 · Entregues no Quartel</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatIndicatorValue(ind34, 'ind_34')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Comunidade: <span className="font-mono">{pct(ind34, totalEntradas)}</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">11 · Animais Soltos</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-800">
              {formatIndicatorValue(ind09, 'ind_09')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Taxa de soltura: <span className="font-mono">{pct(ind09, totalEntradas)}</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">12 · Hospital Veterinário</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatIndicatorValue(ind10, 'ind_10')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Sobre entradas: <span className="font-mono">{pct(ind10, totalEntradas)}</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">13 · Encaminhados CETAS</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatIndicatorValue(ind11, 'ind_11')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Sobre entradas: <span className="font-mono">{pct(ind11, totalEntradas)}</span>
            </div>
          </div>
        </div>

        {/* Intake Means Comparison Card (08 + 09 + 10 + 14) */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 print-break-inside-avoid">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Comparativo dos Meios de Entrada de Fauna (08 + 09 + 10 + 14)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Distribuição entre Entrega Voluntária (08), Resgate pela Guarnição (09), Entrega no Quartel (10) e Apreensões Adm. SETEC (14)
              </p>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-700">
              Total de entradas: <strong className="text-slate-900">{totalEntradas.toLocaleString('pt-BR')}</strong>
            </div>
          </div>

          <div className="w-full h-3 bg-slate-100 rounded-sm overflow-hidden flex">
            {intakeMeans.map((m) => (
              <div
                key={m.code}
                className={`h-full ${m.color} transition-all duration-200`}
                style={{ width: `${totalEntradas > 0 ? (m.value / totalEntradas) * 100 : 0}%` }}
                title={`${m.code} · ${m.label}: ${m.value.toLocaleString('pt-BR')} (${pct(m.value, totalEntradas)})`}
              />
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-1">
            {intakeMeans.map((m) => (
              <div key={m.code} className="space-y-1 border-t border-slate-100 pt-2.5 sm:border-t-0 sm:pt-0">
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <span className={`w-2.5 h-2.5 rounded-xs shrink-0 ${m.color}`} />
                  <span className="truncate font-medium">
                    {m.code} · {m.label}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2 pl-4">
                  <span className={`text-xl font-bold font-mono tabular-nums ${m.textColor}`}>
                    {m.value.toLocaleString('pt-BR')}
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {pct(m.value, totalEntradas)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 print-cols-2 print-break-inside-avoid">
          <DualSeriesChart
            title={`Entradas e Solturas de Fauna (${year})`}
            subtitle="Total de entradas (08+09+10+14) em comparação às solturas (11)"
            year={year}
            seriesAName="Entradas (08+09+10+14)"
            seriesBName="Soltos (11)"
            data={faunaTrendData}
            formatTooltip={(d) =>
              `${d.label}: ${d.a} entradas · ${d.b ?? 0} soltos (${pct(d.b ?? 0, d.a)})`
            }
          />

          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                  <BarChart3 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>Fluxo de Destinação por {grouping === 'company' && showGroupingToggle ? 'Companhia' : 'Unidade'}</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {periodLabel} · Soltura (verde), Hospital Vet. (âmbar) e CETAS (ardósia)
                </p>
              </div>
              {showGroupingToggle && (
                <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded text-[11px]">
                  <button
                    type="button"
                    onClick={() => setGrouping('unit')}
                    className={`px-2 py-1 rounded cursor-pointer whitespace-nowrap ${
                      grouping === 'unit'
                        ? 'bg-white text-slate-900 font-medium shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Unidades
                  </button>
                  <button
                    type="button"
                    onClick={() => setGrouping('company')}
                    className={`px-2 py-1 rounded cursor-pointer whitespace-nowrap ${
                      grouping === 'company'
                        ? 'bg-white text-slate-900 font-medium shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Companhias
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-3">
              {unitFlowItems
                .slice()
                .sort((a, b) => b.ent - a.ent)
                .map((item) => {
                  const destSum = item.sol + item.hv + item.cetas;
                  const barScale = maxEntradas > 0 ? (Math.max(item.ent, destSum) / maxEntradas) * 100 : 0;
                  const denom = Math.max(1, destSum);
                  const solW = (item.sol / denom) * barScale;
                  const hvW = (item.hv / denom) * barScale;
                  const cetasW = (item.cetas / denom) * barScale;
                  return (
                    <div key={item.id} className="space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-800">
                          {item.label}{' '}
                          <span className="text-slate-400 font-normal">· {item.sublabel}</span>
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-slate-600">
                          Ent: <strong className="text-slate-900">{item.ent}</strong> · Sol: {item.sol} · HV: {item.hv} · CETAS: {item.cetas}
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-slate-100 rounded-sm overflow-hidden flex">
                        <div className="h-full bg-emerald-700" style={{ width: `${solW}%` }} />
                        <div className="h-full bg-amber-500" style={{ width: `${hvW}%` }} />
                        <div className="h-full bg-slate-600" style={{ width: `${cetasW}%` }} />
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>

        <SectionIndicatorTable
          title="Indicadores FAUNA por Unidade"
          rows={sectionRows}
          activeUnits={activeUnits}
          extraUnitSummaryLabel="Total Entradas de Fauna (08 + 09 + 10 + 14)"
          extraTotalValue={totalEntradas.toLocaleString('pt-BR')}
          computeExtraUnitValue={(uId) => unitEntradas(uId).toLocaleString('pt-BR')}
        />
      </div>
    );
  }

  if (section === 'SETEC') {
    const ind12 = getTotal('ind_12');
    const ind13 = getTotal('ind_13');
    const ind14 = getTotal('ind_14');
    const ind15 = getTotal('ind_15');
    const ind16 = getTotal('ind_16');
    const ind17 = getTotal('ind_17');
    const ind18 = getTotal('ind_18');
    const ind19 = getTotal('ind_19');
    const ind20 = getTotal('ind_20');
    const ind21 = getTotal('ind_21');
    const ind22 = getTotal('ind_22');
    const ind23 = getTotal('ind_23');
    const ind24 = getTotal('ind_24');
    const ind25 = getTotal('ind_25');

    const totalAudienciasBase = ind19 + ind20 + ind21;
    const setecTrendDef = INDICATORS.find((i) => i.key === setecTrendKey) ?? sectionIndicators[0];
    const setecCompareDef =
      INDICATORS.find((i) => i.key === setecCompareKey) ?? sectionIndicators[0];

    const setecTrendData = MONTHS_PT.map((m) => ({
      month: m.value,
      short: m.short,
      label: m.label,
      a: monthlySum(m.value, year, setecTrendKey),
      b: monthlySum(m.value, year - 1, setecTrendKey),
    }));

    const setecCompareItems = buildUnitOrCompanyItems(
      (uId) => getUnitVal(setecCompareKey, uId),
      (v) =>
        `${formatIndicatorValue(v, setecCompareKey)}${
          setecCompareDef.unitLabel === 'ha' ? ' ha' : ''
        }`,
    );

    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-lg px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-semibold text-slate-900">{sectionMeta?.label}</div>
            <div className="text-xs text-slate-500">
              Indicadores 14 a 27 · {periodLabel} · {periodFilteredReports.length} competência(s)
            </div>
          </div>
          <div className="text-xs text-slate-600 font-mono tabular-nums">
            Taxa de acordo em audiências: <strong className="text-emerald-800">{pct(ind19, ind18)}</strong>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 print-cols-6">
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">16 · AIAs Lavrados</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatIndicatorValue(ind14, 'ind_14')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">Autos de Infração Ambiental</div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">14 · Animais Apreendidos</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatIndicatorValue(ind12, 'ind_12')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Fiel depositário (15): <span className="font-mono">{formatIndicatorValue(ind13, 'ind_13')}</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">20 · Audiências Realizadas</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-800">
              {formatIndicatorValue(ind18, 'ind_18')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Com acordo (21): <span className="font-mono">{pct(ind19, ind18)}</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">17 · Termos Firmados</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatIndicatorValue(ind15, 'ind_15')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Andam. (18, últ. mês): <span className="font-mono">{ind16.toLocaleString('pt-BR')}</span> · Final. (19): <span className="font-mono">{ind17.toLocaleString('pt-BR')}</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">27 · Decisões de Penalidade</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatIndicatorValue(ind25, 'ind_25')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">Decisões administrativas</div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">24 · Área Degradada (ha)</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatIndicatorValue(ind22, 'ind_22')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Recup. (25): <span className="font-mono">{formatIndicatorValue(ind23, 'ind_23')} ha</span>
            </div>
          </div>
        </div>

        {/* Conciliação + Balanço de Áreas Ambientais */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 print-cols-2 print-break-inside-avoid">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Desempenho de Conciliação e Termos de Compromisso
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Distribuição das audiências designadas e status dos termos no período
              </p>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-700">
                <span>Audiências (Com acordo · Sem acordo · Não realizadas)</span>
                <span className="font-mono tabular-nums text-slate-500">
                  Realizadas: {ind18} · Não realizadas: {ind21}
                </span>
              </div>
              <div className="w-full h-3 bg-slate-100 rounded-sm overflow-hidden flex">
                <div
                  className="h-full bg-emerald-700"
                  style={{ width: `${totalAudienciasBase > 0 ? (ind19 / totalAudienciasBase) * 100 : 0}%` }}
                />
                <div
                  className="h-full bg-amber-500"
                  style={{ width: `${totalAudienciasBase > 0 ? (ind20 / totalAudienciasBase) * 100 : 0}%` }}
                />
                <div
                  className="h-full bg-slate-400"
                  style={{ width: `${totalAudienciasBase > 0 ? (ind21 / totalAudienciasBase) * 100 : 0}%` }}
                />
              </div>
              <div className="grid grid-cols-3 gap-3 pt-1 text-xs">
                <div className="border border-slate-200 rounded-md p-2.5">
                  <div className="text-[11px] text-slate-500">21 · Com Acordo</div>
                  <div className="font-mono tabular-nums font-bold text-emerald-800 text-base mt-0.5">
                    {ind19.toLocaleString('pt-BR')}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">{pct(ind19, ind18)} das realizadas</div>
                </div>
                <div className="border border-slate-200 rounded-md p-2.5">
                  <div className="text-[11px] text-slate-500">22 · Sem Acordo</div>
                  <div className="font-mono tabular-nums font-bold text-amber-700 text-base mt-0.5">
                    {ind20.toLocaleString('pt-BR')}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">{pct(ind20, ind18)} das realizadas</div>
                </div>
                <div className="border border-slate-200 rounded-md p-2.5">
                  <div className="text-[11px] text-slate-500">23 · Não Realizadas</div>
                  <div className="font-mono tabular-nums font-bold text-slate-700 text-base mt-0.5">
                    {ind21.toLocaleString('pt-BR')}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">Designadas pendentes</div>
                </div>
              </div>
            </div>

            <div className="border-t border-slate-100 pt-3 grid grid-cols-3 gap-3 text-xs">
              <div>
                <div className="text-[11px] text-slate-500">17 · Termos Firmados</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 text-sm mt-0.5">
                  {ind15.toLocaleString('pt-BR')}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">18 · Em Andamento (últ. mês)</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 text-sm mt-0.5">
                  {ind16.toLocaleString('pt-BR')}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">19 · Finalizados</div>
                <div className="font-mono tabular-nums font-semibold text-emerald-800 text-sm mt-0.5">
                  {ind17.toLocaleString('pt-BR')}
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Balanço de Áreas Ambientais (hectares)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Área degradada em comparação à recuperação efetivada e em curso
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-emerald-800 font-semibold">
                {pct(ind23 + ind24, ind22)} em recup./recup.
              </span>
            </div>

            {(() => {
              const maxHa = Math.max(1, ind22, ind23, ind24);
              const bars = [
                {
                  label: '24 · Área Degradada',
                  val: ind22,
                  color: 'bg-slate-700',
                  text: formatIndicatorValue(ind22, 'ind_22'),
                },
                {
                  label: '25 · Área Recuperada',
                  val: ind23,
                  color: 'bg-emerald-700',
                  text: formatIndicatorValue(ind23, 'ind_23'),
                },
                {
                  label: '26 · Em Processo de Recuperação (últ. mês)',
                  val: ind24,
                  color: 'bg-emerald-500',
                  text: formatIndicatorValue(ind24, 'ind_24'),
                },
              ];
              return (
                <div className="space-y-3">
                  {bars.map((b) => (
                    <div key={b.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800">{b.label}</span>
                        <span className="font-mono tabular-nums font-semibold text-slate-900">
                          {b.text} ha
                        </span>
                      </div>
                      <div className="w-full h-3 bg-slate-100 rounded-sm overflow-hidden">
                        <div
                          className={`h-full ${b.color} rounded-sm`}
                          style={{ width: `${b.val === 0 ? 0 : Math.max(2, (b.val / maxHa) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}

            <div className="border-t border-slate-100 pt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span>27 · Decisões Adm. de Penalidade: <strong className="font-mono text-slate-900">{ind25.toLocaleString('pt-BR')}</strong></span>
              <span>Saldo de área em recuperação/recuperada: <strong className="font-mono text-emerald-800">{formatIndicatorValue(ind23 + ind24, 'ind_23')} ha</strong></span>
            </div>
          </div>
        </div>

        {/* Gráficos SETEC */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 print-cols-2 print-break-inside-avoid">
          <DualSeriesChart
            title={`Evolução Mensal SETEC (${year} vs ${year - 1})`}
            subtitle={
              setecTrendDef.aggregation === 'snapshot'
                ? `${setecTrendDef.label} · Posição mensal (não acumulado)`
                : setecTrendDef.label
            }
            year={year}
            seriesAName={String(year)}
            seriesBName={String(year - 1)}
            isDecimal={setecTrendDef.isDecimal}
            data={setecTrendData}
            controls={
              <select
                value={setecTrendKey}
                onChange={(e) => setSetecTrendKey(e.target.value as IndicatorKey)}
                className="max-w-[230px] px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
              >
                {sectionIndicators.map((ind) => (
                  <option key={ind.key} value={ind.key}>
                    {ind.code} · {ind.label}
                  </option>
                ))}
              </select>
            }
            formatTooltip={(d) =>
              `${d.label}: ${formatIndicatorValue(d.a, setecTrendKey)} (${year}) · ${formatIndicatorValue(
                d.b ?? 0,
                setecTrendKey,
              )} (${year - 1})`
            }
          />

          <ComparisonBarsCard
            title={`Comparativo SETEC — ${setecCompareDef.label}`}
            subtitle={`${periodLabel}${
              setecCompareDef.aggregation === 'snapshot' ? ' · Últ. competência (não somado)' : ''
            }`}
            items={setecCompareItems}
            grouping={grouping}
            onChangeGrouping={setGrouping}
            showGroupingToggle={showGroupingToggle}
            controls={
              <select
                value={setecCompareKey}
                onChange={(e) => setSetecCompareKey(e.target.value as IndicatorKey)}
                className="max-w-[220px] px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
              >
                {sectionIndicators.map((ind) => (
                  <option key={ind.key} value={ind.key}>
                    {ind.code} · {ind.label}
                  </option>
                ))}
              </select>
            }
          />
        </div>

        <SectionIndicatorTable
          title="Indicadores SETEC por Unidade"
          rows={sectionRows}
          activeUnits={activeUnits}
          extraUnitSummaryLabel="Taxa de Acordo em Audiências (21 ÷ 20)"
          extraTotalValue={pct(ind19, ind18)}
          computeExtraUnitValue={(uId) => pct(getUnitVal('ind_19', uId), getUnitVal('ind_18', uId))}
        />
      </div>
    );
  }

  if (section === 'GEA') {
    const ind27 = getTotal('ind_27');
    const ind28 = getTotal('ind_28');
    const ind29 = getTotal('ind_29');
    const ind30 = getTotal('ind_30');
    const ind31 = getTotal('ind_31');
    const totalProa = ind29 + ind30 + ind31;

    const geaTrendDef = INDICATORS.find((i) => i.key === geaTrendKey) ?? sectionIndicators[0];
    const geaTrendData = MONTHS_PT.map((m) => ({
      month: m.value,
      short: m.short,
      label: m.label,
      a: monthlySum(m.value, year, geaTrendKey),
      b: monthlySum(m.value, year - 1, geaTrendKey),
    }));

    const proaItems =
      showGroupingToggle && grouping === 'company'
        ? COMPANIES.filter((c) => companyFilter === 'ALL' || c.id === companyFilter).map((c) => {
            const cUnits = activeUnits.filter((u) => u.companyId === c.id);
            const kids = cUnits.reduce((acc, u) => acc + getUnitVal('ind_29', u.id), 0);
            const adol = cUnits.reduce((acc, u) => acc + getUnitVal('ind_30', u.id), 0);
            const com = cUnits.reduce((acc, u) => acc + getUnitVal('ind_31', u.id), 0);
            const pess = cUnits.reduce((acc, u) => acc + getUnitVal('ind_28', u.id), 0);
            return {
              id: c.id,
              label: c.shortName,
              sublabel: c.headquarters,
              kids,
              adol,
              com,
              totalProa: kids + adol + com,
              pess,
            };
          })
        : activeUnits.map((u) => {
            const kids = getUnitVal('ind_29', u.id);
            const adol = getUnitVal('ind_30', u.id);
            const com = getUnitVal('ind_31', u.id);
            return {
              id: u.id,
              label: u.shortName,
              sublabel: u.companyLabel,
              kids,
              adol,
              com,
              totalProa: kids + adol + com,
              pess: getUnitVal('ind_28', u.id),
            };
          });

    const maxProa = Math.max(1, ...proaItems.map((i) => i.totalProa));

    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-lg px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-semibold text-slate-900">{sectionMeta?.label}</div>
            <div className="text-xs text-slate-500">
              Indicadores 28 a 32 · {periodLabel} · {periodFilteredReports.length} competência(s)
            </div>
          </div>
          <div className="text-xs text-slate-600 font-mono tabular-nums">
            Média por palestra: <strong className="text-emerald-800">{ratio(ind28, ind27)} pessoas</strong>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 print-cols-6">
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">28 · Palestras Realizadas</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatIndicatorValue(ind27, 'ind_27')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Média/palestra: <span className="font-mono">{ratio(ind28, ind27)}</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">29 · Pessoas Atendidas</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-800">
              {formatIndicatorValue(ind28, 'ind_28')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">Público em palestras</div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">30–32 · Total PROA</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {totalProa.toLocaleString('pt-BR')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">Kids + Adolesc. + Comunidade</div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">30 · PROA Kids</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatIndicatorValue(ind29, 'ind_29')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Do PROA: <span className="font-mono">{pct(ind29, totalProa)}</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">31 · PROA Adolescentes</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatIndicatorValue(ind30, 'ind_30')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Do PROA: <span className="font-mono">{pct(ind30, totalProa)}</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">32 · PROA Comunidade</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatIndicatorValue(ind31, 'ind_31')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Do PROA: <span className="font-mono">{pct(ind31, totalProa)}</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 print-cols-2 print-break-inside-avoid">
          <DualSeriesChart
            title={`Evolução Mensal GEA (${year} vs ${year - 1})`}
            subtitle={geaTrendDef.label}
            year={year}
            seriesAName={String(year)}
            seriesBName={String(year - 1)}
            data={geaTrendData}
            controls={
              <select
                value={geaTrendKey}
                onChange={(e) => setGeaTrendKey(e.target.value as IndicatorKey)}
                className="max-w-[230px] px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
              >
                {sectionIndicators.map((ind) => (
                  <option key={ind.key} value={ind.key}>
                    {ind.code} · {ind.label}
                  </option>
                ))}
              </select>
            }
          />

          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                  <BarChart3 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>Composição PROA por {grouping === 'company' && showGroupingToggle ? 'Companhia' : 'Unidade'}</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {periodLabel} · Kids (verde), Adolescentes (âmbar) e Comunidade (ardósia)
                </p>
              </div>
              {showGroupingToggle && (
                <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded text-[11px]">
                  <button
                    type="button"
                    onClick={() => setGrouping('unit')}
                    className={`px-2 py-1 rounded cursor-pointer whitespace-nowrap ${
                      grouping === 'unit'
                        ? 'bg-white text-slate-900 font-medium shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Unidades
                  </button>
                  <button
                    type="button"
                    onClick={() => setGrouping('company')}
                    className={`px-2 py-1 rounded cursor-pointer whitespace-nowrap ${
                      grouping === 'company'
                        ? 'bg-white text-slate-900 font-medium shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Companhias
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-3">
              {proaItems
                .slice()
                .sort((a, b) => b.totalProa - a.totalProa)
                .map((item) => {
                  const totalScale = (item.totalProa / maxProa) * 100;
                  const denom = Math.max(1, item.totalProa);
                  return (
                    <div key={item.id} className="space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-800">
                          {item.label}{' '}
                          <span className="text-slate-400 font-normal">· {item.sublabel}</span>
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-slate-600">
                          PROA: <strong className="text-slate-900">{item.totalProa}</strong> ({item.kids}K · {item.adol}A · {item.com}C)
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-slate-100 rounded-sm overflow-hidden flex">
                        <div
                          className="h-full bg-emerald-700"
                          style={{ width: `${(item.kids / denom) * totalScale}%` }}
                        />
                        <div
                          className="h-full bg-amber-500"
                          style={{ width: `${(item.adol / denom) * totalScale}%` }}
                        />
                        <div
                          className="h-full bg-slate-600"
                          style={{ width: `${(item.com / denom) * totalScale}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>

        <SectionIndicatorTable
          title="Indicadores GEA por Unidade"
          rows={sectionRows}
          activeUnits={activeUnits}
          extraUnitSummaryLabel="Média de Pessoas por Palestra (29 ÷ 28)"
          extraTotalValue={ratio(ind28, ind27)}
          computeExtraUnitValue={(uId) => ratio(getUnitVal('ind_28', uId), getUnitVal('ind_27', uId))}
        />
      </div>
    );
  }

  // P1 — Recursos Humanos e Capacidade Operacional (ind_32 + cruzamentos)
  const efetivoTotal = getTotal('ind_32');
  const ocorrenciasTotal = getTotal('ind_01');
  const preventivasTotal = getTotal('ind_03');
  const aiasTotal = getTotal('ind_14');

  const populatedUnitsCount = activeUnits.filter((u) => getUnitVal('ind_32', u.id) > 0).length;
  const avgEfetivoPerUnit = populatedUnitsCount > 0 ? efetivoTotal / populatedUnitsCount : 0;

  const p1TrendData = MONTHS_PT.map((m) => ({
    month: m.value,
    short: m.short,
    label: m.label,
    a: monthlySum(m.value, year, 'ind_32'),
    b: monthlySum(m.value, year - 1, 'ind_32'),
  }));

  const nonZeroMonths = p1TrendData.filter((d) => d.a > 0);
  const firstMonthEfetivo = nonZeroMonths[0];
  const lastMonthEfetivo = nonZeroMonths[nonZeroMonths.length - 1];
  const efetivoDelta =
    firstMonthEfetivo && lastMonthEfetivo ? lastMonthEfetivo.a - firstMonthEfetivo.a : 0;

  const p1CompareItems = buildUnitOrCompanyItems(
    (uId) => {
      const ef = getUnitVal('ind_32', uId);
      if (p1CompareMetric === 'efetivo') return ef;
      if (ef <= 0) return 0;
      if (p1CompareMetric === 'ocorr') return getUnitVal('ind_01', uId) / ef;
      if (p1CompareMetric === 'prev') return getUnitVal('ind_03', uId) / ef;
      return getUnitVal('ind_14', uId) / ef;
    },
    (v) =>
      p1CompareMetric === 'efetivo'
        ? `${Math.round(v).toLocaleString('pt-BR')} PMs`
        : `${v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} /PM`,
  );

  // When grouped by company for per-capita ratios, compute true company sum/company efetivo instead of summing ratios
  const p1CompanyOrUnitItems =
    showGroupingToggle && grouping === 'company' && p1CompareMetric !== 'efetivo'
      ? COMPANIES.filter((c) => companyFilter === 'ALL' || c.id === companyFilter)
          .map((c) => {
            const cUnits = activeUnits.filter((u) => u.companyId === c.id);
            const ef = cUnits.reduce((acc, u) => acc + getUnitVal('ind_32', u.id), 0);
            const num = cUnits.reduce((acc, u) => {
              if (p1CompareMetric === 'ocorr') return acc + getUnitVal('ind_01', u.id);
              if (p1CompareMetric === 'prev') return acc + getUnitVal('ind_03', u.id);
              return acc + getUnitVal('ind_14', u.id);
            }, 0);
            const val = ef > 0 ? num / ef : 0;
            return {
              id: c.id,
              label: c.shortName,
              sublabel: c.headquarters,
              value: val,
              formatted: `${val.toLocaleString('pt-BR', {
                minimumFractionDigits: 1,
                maximumFractionDigits: 1,
              })} /PM`,
            };
          })
          .sort((a, b) => b.value - a.value)
      : p1CompareItems;

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-semibold text-slate-900">{sectionMeta?.label}</div>
          <div className="text-xs text-slate-500">
            Indicador 33 (valor absoluto mensal · não somado no ano) · {periodLabel}
          </div>
        </div>
        <div className="text-xs text-slate-600 font-mono tabular-nums">
          Unidades com efetivo informado: <strong className="text-slate-900">{populatedUnitsCount}/{activeUnits.length}</strong>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 print-cols-6">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">33 · Efetivo Total Atual</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-800">
            {formatIndicatorValue(efetivoTotal, 'ind_32')}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Último mês preenchido · não somado</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Variação em {year}</div>
          <div
            className={`mt-1.5 text-2xl font-bold font-mono tabular-nums ${
              efetivoDelta > 0
                ? 'text-emerald-800'
                : efetivoDelta < 0
                  ? 'text-amber-700'
                  : 'text-slate-900'
            }`}
          >
            {efetivoDelta > 0 ? `+${efetivoDelta}` : efetivoDelta}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {firstMonthEfetivo && lastMonthEfetivo
              ? `${firstMonthEfetivo.short} (${firstMonthEfetivo.a}) → ${lastMonthEfetivo.short} (${lastMonthEfetivo.a})`
              : 'Sem lançamentos no ano'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Média por Unidade</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {avgEfetivoPerUnit.toLocaleString('pt-BR', {
              minimumFractionDigits: 1,
              maximumFractionDigits: 1,
            })}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Policiais por unidade ativa</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Ocorrências / Policial</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {ratio(ocorrenciasTotal, efetivoTotal)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Ind. 01 ÷ Efetivo (33)</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Prog. Operac. / Policial</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {ratio(preventivasTotal, efetivoTotal)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Ind. 03 ÷ Efetivo (33)</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">AIAs / Policial</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {ratio(aiasTotal, efetivoTotal)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Ind. 16 ÷ Efetivo (33)</div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 print-cols-2 print-break-inside-avoid">
        <DualSeriesChart
          title={`Efetivo Absoluto Mês a Mês (${year} vs ${year - 1})`}
          subtitle="Quantidade absoluta existente em cada mês (não acumulado)"
          year={year}
          seriesAName={String(year)}
          seriesBName={String(year - 1)}
          data={p1TrendData}
          formatTooltip={(d) =>
            `${d.label}: ${d.a.toLocaleString('pt-BR')} PMs (${year}) · ${(d.b ?? 0).toLocaleString(
              'pt-BR',
            )} PMs (${year - 1})`
          }
        />

        <ComparisonBarsCard
          title={
            p1CompareMetric === 'efetivo'
              ? 'Distribuição Atual do Efetivo (33)'
              : p1CompareMetric === 'ocorr'
                ? 'Ocorrências Atendidas por Policial (01 ÷ 33)'
                : p1CompareMetric === 'prev'
                  ? 'Programações Operacionais por Policial (03 ÷ 33)'
                  : 'AIAs Lavrados por Policial (16 ÷ 33)'
          }
          subtitle={`${periodLabel} · Efetivo na última competência preenchida`}
          items={p1CompanyOrUnitItems}
          grouping={grouping}
          onChangeGrouping={setGrouping}
          showGroupingToggle={showGroupingToggle}
          controls={
            <select
              value={p1CompareMetric}
              onChange={(e) =>
                setP1CompareMetric(e.target.value as 'efetivo' | 'ocorr' | 'prev' | 'aia')
              }
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
            >
              <option value="efetivo">33 · Efetivo Atual</option>
              <option value="ocorr">Ocorrências / Policial</option>
              <option value="prev">Prog. Operacionais / Policial</option>
              <option value="aia">AIAs / Policial</option>
            </select>
          }
        />
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">
            Efetivo e Carga Operacional por Unidade
          </h3>
          <span className="text-xs text-slate-500">
            Efetivo absoluto da última competência preenchida cruzado com o período selecionado
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-4">Unidade</th>
                <th className="py-2.5 px-3">Companhia</th>
                <th className="py-2.5 px-3 text-right bg-emerald-50/70 text-emerald-950 whitespace-nowrap">
                  Efetivo Atual (33)
                </th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">% do Efetivo</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Ocorrências (01)</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Ocorr./PM</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Prog. Operac. (03)</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Prog./PM</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">AIAs (16)</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">AIAs/PM</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {activeUnits.map((u) => {
                const ef = getUnitVal('ind_32', u.id);
                const oc = getUnitVal('ind_01', u.id);
                const pr = getUnitVal('ind_03', u.id);
                const aia = getUnitVal('ind_14', u.id);
                return (
                  <tr key={u.id} className="hover:bg-slate-50/80">
                    <td className="py-2 px-4 font-medium text-slate-900">{u.name}</td>
                    <td className="py-2 px-3 text-slate-600">{u.companyLabel}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-emerald-900 bg-emerald-50/40">
                      {ef.toLocaleString('pt-BR')}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                      {pct(ef, efetivoTotal)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                      {oc.toLocaleString('pt-BR')}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-900">
                      {ratio(oc, ef)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                      {pr.toLocaleString('pt-BR')}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-900">
                      {ratio(pr, ef)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                      {aia.toLocaleString('pt-BR')}
                    </td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-900">
                      {ratio(aia, ef)}
                    </td>
                  </tr>
                );
              })}
              <tr className="bg-slate-50 border-t border-slate-200 font-semibold text-xs">
                <td className="py-2.5 px-4 text-slate-900" colSpan={2}>
                  Total / Média do Escopo
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-900 bg-emerald-50/60">
                  {efetivoTotal.toLocaleString('pt-BR')}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                  100,0%
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                  {ocorrenciasTotal.toLocaleString('pt-BR')}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                  {ratio(ocorrenciasTotal, efetivoTotal)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                  {preventivasTotal.toLocaleString('pt-BR')}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                  {ratio(preventivasTotal, efetivoTotal)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                  {aiasTotal.toLocaleString('pt-BR')}
                </td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                  {ratio(aiasTotal, efetivoTotal)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
