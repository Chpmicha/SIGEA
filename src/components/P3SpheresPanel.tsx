import { useState } from 'react';
import { COMPANIES, type OperationalUnitInfo } from '../constants/bpma';
import { computeP3SphereStats } from '../constants/bpma';
import type { AggregatedRow } from '../lib/exportUtils';
import type { CompanyId, IndicatorKey, OperationalUnitId } from '../types/bpma';

interface P3SpheresPanelProps {
  aggregatedRows: AggregatedRow[];
  activeUnits: OperationalUnitInfo[];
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

export function P3SpheresPanel({
  aggregatedRows,
  activeUnits,
  periodLabel,
  hasMultipleCompanies,
  viewMode,
  companyFilter,
}: P3SpheresPanelProps) {
  const [grouping, setGrouping] = useState<'unit' | 'company'>('unit');

  const rowMap = new Map<IndicatorKey, AggregatedRow>();
  for (const r of aggregatedRows) rowMap.set(r.key, r);
  const getTotal = (k: IndicatorKey) => rowMap.get(k)?.total ?? 0;
  const getUnit = (k: IndicatorKey, uId: OperationalUnitId) => rowMap.get(k)?.byUnit[uId] ?? 0;

  const ind01 = getTotal('ind_01');
  const ind03 = getTotal('ind_03');
  const ind05 = getTotal('ind_05');
  const ind06 = getTotal('ind_06');
  const ind33 = getTotal('ind_33');

  const stats = computeP3SphereStats({ ind01, ind03, ind05, ind06, ind33 });
  const showGroupingToggle = hasMultipleCompanies && viewMode === 'composite';

  const unitRows =
    showGroupingToggle && grouping === 'company'
      ? COMPANIES.filter((c) => companyFilter === 'ALL' || c.id === companyFilter).map((c) => {
          const cu = activeUnits.filter((u) => u.companyId === c.id);
          const sumK = (k: IndicatorKey) => cu.reduce((acc, u) => acc + getUnit(k, u.id), 0);
          const s = computeP3SphereStats({
            ind01: sumK('ind_01'),
            ind03: sumK('ind_03'),
            ind05: sumK('ind_05'),
            ind06: sumK('ind_06'),
            ind33: sumK('ind_33'),
          });
          return {
            id: c.id,
            label: c.shortName,
            sublabel: c.headquarters,
            ...s,
          };
        })
      : activeUnits.map((u) => {
          const s = computeP3SphereStats({
            ind01: getUnit('ind_01', u.id),
            ind03: getUnit('ind_03', u.id),
            ind05: getUnit('ind_05', u.id),
            ind06: getUnit('ind_06', u.id),
            ind33: getUnit('ind_33', u.id),
          });
          return {
            id: u.id,
            label: u.shortName,
            sublabel: u.companyLabel,
            ...s,
          };
        });

  const sortedRows = unitRows.slice().sort((a, b) => b.totalGeral - a.totalGeral);
  const maxTotal = Math.max(1, ...sortedRows.map((r) => r.totalGeral));

  const prevPctWidth = stats.totalGeral > 0 ? (stats.preventivaTotal / stats.totalGeral) * 100 : 0;
  const penalPctWidth = stats.totalGeral > 0 ? (stats.penalTotal / stats.totalGeral) * 100 : 0;

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-5 print-break-inside-avoid">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Desdobramento Operacional: Esfera Preventiva × Esfera Penal
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {periodLabel} · Esfera Penal = BOA&apos;s em NIPA&apos;s (05) + TC&apos;s (06) · Esfera Preventiva = Programações Operacionais (03) + BO&apos;s (07) + Demais atendidas
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-700">
          Total no recorte:{' '}
          <strong className="text-slate-900">{stats.totalGeral.toLocaleString('pt-BR')}</strong>{' '}
          <span className="text-slate-400">
            ({pct(stats.preventivaTotal, stats.totalGeral)} Prev. · {pct(stats.penalTotal, stats.totalGeral)} Penal)
          </span>
        </div>
      </div>

      {/* Main Split Bar & Breakdown Cards */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 print-cols-2">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-emerald-800">
                Esfera Preventiva: {pct(stats.preventivaTotal, stats.totalGeral)}
              </span>
              <span className="font-medium text-amber-700">
                Esfera Penal: {pct(stats.penalTotal, stats.totalGeral)}
              </span>
            </div>
            <div className="w-full h-3.5 bg-slate-100 rounded-sm overflow-hidden flex">
              <div
                className="h-full bg-emerald-700 transition-all duration-200"
                style={{ width: `${prevPctWidth}%` }}
              />
              <div
                className="h-full bg-amber-500 transition-all duration-200"
                style={{ width: `${penalPctWidth}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Esfera Preventiva Card */}
            <div className="border border-emerald-200 bg-emerald-50/40 rounded-lg p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-emerald-950">Esfera Preventiva</span>
                <span className="text-xs font-mono font-bold text-emerald-800">
                  {pct(stats.preventivaTotal, stats.totalGeral)}
                </span>
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-emerald-900">
                {stats.preventivaTotal.toLocaleString('pt-BR')}
              </div>
              <div className="border-t border-emerald-200/70 pt-2 space-y-1 text-[11px] text-slate-700">
                <div className="flex justify-between gap-2">
                  <span>03 · Programações Operacionais</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {stats.programacoesOperacionais.toLocaleString('pt-BR')}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>07 · BO - Boletins de Ocorrências</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {stats.bo.toLocaleString('pt-BR')}
                  </span>
                </div>
                <div className="flex justify-between gap-2 text-slate-600">
                  <span>Demais atendidas sem lavratura</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {stats.demaisAtendidas.toLocaleString('pt-BR')}
                  </span>
                </div>
              </div>
            </div>

            {/* Esfera Penal Card */}
            <div className="border border-amber-200 bg-amber-50/40 rounded-lg p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-amber-950">Esfera Penal</span>
                <span className="text-xs font-mono font-bold text-amber-800">
                  {pct(stats.penalTotal, stats.totalGeral)}
                </span>
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-amber-900">
                {stats.penalTotal.toLocaleString('pt-BR')}
              </div>
              <div className="border-t border-amber-200/70 pt-2 space-y-1 text-[11px] text-slate-700">
                <div className="flex justify-between gap-2">
                  <span>05 · BOA&apos;s → NIPA&apos;s</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {stats.penalNipa.toLocaleString('pt-BR')}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>06 · BOA&apos;s → TC&apos;s</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {stats.penalTc.toLocaleString('pt-BR')}
                  </span>
                </div>
                <div className="flex justify-between gap-2 text-slate-600">
                  <span>Conversão penal sobre Atendidas (01)</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {pct(stats.penalTotal, ind01)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Unit / Company Stacked Comparison */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-slate-800">
                Proporção por {showGroupingToggle && grouping === 'company' ? 'Companhia' : 'Unidade'}
              </div>
              <div className="text-[11px] text-slate-500">
                Preventiva (verde) × Penal (âmbar)
              </div>
            </div>

            {showGroupingToggle && (
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded text-[11px] no-print">
                <button
                  type="button"
                  onClick={() => setGrouping('unit')}
                  className={`px-2 py-1 rounded cursor-pointer whitespace-nowrap ${
                    grouping === 'unit' ? 'bg-white text-slate-900 font-medium shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Unidades
                </button>
                <button
                  type="button"
                  onClick={() => setGrouping('company')}
                  className={`px-2 py-1 rounded cursor-pointer whitespace-nowrap ${
                    grouping === 'company' ? 'bg-white text-slate-900 font-medium shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Companhias
                </button>
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            {sortedRows.map((item) => {
              const barScale = maxTotal > 0 ? (item.totalGeral / maxTotal) * 100 : 0;
              const denom = Math.max(1, item.totalGeral);
              const prevW = (item.preventivaTotal / denom) * barScale;
              const penalW = (item.penalTotal / denom) * barScale;
              return (
                <div key={item.id} className="space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-800">
                      {item.label}{' '}
                      <span className="text-slate-400 font-normal">· {item.sublabel}</span>
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-600">
                      Prev: <strong className="text-emerald-800">{item.preventivaTotal}</strong> ({pct(item.preventivaTotal, item.totalGeral)}) · Penal:{' '}
                      <strong className="text-amber-700">{item.penalTotal}</strong> ({pct(item.penalTotal, item.totalGeral)})
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 rounded-sm overflow-hidden flex">
                    <div className="h-full bg-emerald-700" style={{ width: `${prevW}%` }} />
                    <div className="h-full bg-amber-500" style={{ width: `${penalW}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
