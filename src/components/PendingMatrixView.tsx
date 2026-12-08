import { AlertCircle, CheckCircle2, Clock } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  ALL_SECTIONS,
  MONTHS_PT,
  countFilledSections,
  getAllowedOperationalUnits,
  getDefaultSystemYear,
  getSectionFillStatus,
  getSystemYears,
} from '../constants/bpma';
import type { IndicatorSection, MonthlyReport, OperationalUnitId, UserProfile } from '../types/bpma';

interface PendingMatrixViewProps {
  profile: UserProfile;
  reports: MonthlyReport[];
  onOpenDataEntry?: (unitId: OperationalUnitId, year: number, month: number) => void;
}

export function PendingMatrixView({
  profile,
  reports,
  onOpenDataEntry,
}: PendingMatrixViewProps) {
  const now = new Date();
  const [selectedYear, setSelectedYear] = useState<number>(getDefaultSystemYear(now.getFullYear()));
  const [referenceMonth, setReferenceMonth] = useState<number>(now.getMonth() + 1);

  const allowedUnits = useMemo(
    () => getAllowedOperationalUnits(profile.role, profile.commandScopeId, profile.operationalUnitId),
    [profile],
  );

  const canJumpToEdit = profile.role === 'master_admin' || profile.role === 'p3';

  const monthSummary = useMemo(() => {
    let submitted = 0;
    let draft = 0;
    let pending = 0;
    const sectionCounts: Record<IndicatorSection, number> = {
      P3: 0,
      FAUNA: 0,
      SETEC: 0,
      GEA: 0,
      P1: 0,
    };

    const unitRows = allowedUnits.map((unit) => {
      const report = reports.find(
        (r) => r.unitId === unit.id && r.year === selectedYear && r.month === referenceMonth,
      );
      const status = !report ? 'pending' : report.status;
      if (status === 'submitted') submitted++;
      else if (status === 'draft') draft++;
      else pending++;

      const sectionStatus = getSectionFillStatus(report?.indicators);
      const filledCount = ALL_SECTIONS.filter((sec) => sectionStatus[sec]).length;
      for (const sec of ALL_SECTIONS) {
        if (sectionStatus[sec]) sectionCounts[sec]++;
      }

      return { unit, report, status, sectionStatus, filledCount };
    });

    return { submitted, draft, pending, sectionCounts, unitRows };
  }, [allowedUnits, reports, selectedYear, referenceMonth]);

  const years = useMemo(() => getSystemYears(), []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Painel de Pendências Mensais</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Acompanhamento de envio e consolidação das unidades subordinadas ao seu escopo
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div>
            <label className="sr-only">Mês de referência</label>
            <select
              value={referenceMonth}
              onChange={(e) => setReferenceMonth(Number(e.target.value))}
              className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
            >
              {MONTHS_PT.map((m) => (
                <option key={m.value} value={m.value}>
                  Referência: {m.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="sr-only">Ano</label>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700 font-mono"
            >
              {years.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Summary Bar for Selected Competence */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Consolidados ({MONTHS_PT[referenceMonth - 1]?.short}/{selectedYear})</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-emerald-700">
              {monthSummary.submitted}
            </span>
            <span className="text-xs text-slate-500">de {allowedUnits.length} unidades</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Em Rascunho</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-amber-600">
              {monthSummary.draft}
            </span>
            <span className="text-xs text-slate-500">aguardando envio final</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Pendentes de Lançamento</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-red-600">
              {monthSummary.pending}
            </span>
            <span className="text-xs text-slate-500">sem registro na competência</span>
          </div>
        </div>
      </div>

      {/* Reference Month Detail List */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">
            Situação na Competência — {MONTHS_PT[referenceMonth - 1]?.label} de {selectedYear}
          </h3>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
            <span className="text-slate-500">Seções com lançamentos:</span>
            {ALL_SECTIONS.map((sec) => (
              <span key={sec} className="font-mono tabular-nums">
                <strong className="text-slate-800">{sec}</strong> {monthSummary.sectionCounts[sec]}/{allowedUnits.length}
              </span>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600 bg-white">
                <th className="py-2.5 px-4">Unidade</th>
                <th className="py-2.5 px-4">Companhia</th>
                <th className="py-2.5 px-4">Situação Geral</th>
                <th className="py-2.5 px-4">Seções Preenchidas (valores &gt; 0)</th>
                <th className="py-2.5 px-4">Último Responsável</th>
                {canJumpToEdit && <th className="py-2.5 px-4 text-right">Ação</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {monthSummary.unitRows.map(({ unit, report, status, sectionStatus, filledCount }) => {
                const canEditThisUnit =
                  profile.role === 'master_admin' ||
                  (profile.role === 'p3' && profile.operationalUnitId === unit.id);

                return (
                  <tr key={unit.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-semibold text-slate-900 whitespace-nowrap">
                      {unit.name}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                      {unit.companyLabel}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      {status === 'submitted' && (
                        <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Consolidado
                          {filledCount < 5 && (
                            <span className="font-mono text-[11px] text-amber-700">
                              ({filledCount}/5)
                            </span>
                          )}
                        </span>
                      )}
                      {status === 'draft' && (
                        <span className="inline-flex items-center gap-1.5 font-medium text-amber-700">
                          <Clock className="w-3.5 h-3.5" />
                          Rascunho
                          <span className="font-mono text-[11px]">({filledCount}/5)</span>
                        </span>
                      )}
                      {status === 'pending' && (
                        <span className="inline-flex items-center gap-1.5 font-medium text-red-700">
                          <AlertCircle className="w-3.5 h-3.5" />
                          Pendente
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] tabular-nums">
                        {ALL_SECTIONS.map((sec) => {
                          const hasData = sectionStatus[sec];
                          return (
                            <span
                              key={sec}
                              className={
                                hasData
                                  ? 'text-emerald-800 font-semibold'
                                  : report
                                    ? 'text-amber-700'
                                    : 'text-slate-400'
                              }
                              title={
                                hasData
                                  ? `${sec}: com valores lançados`
                                  : `${sec}: sem valores (> 0) lançados nesta competência`
                              }
                            >
                              {sec} {hasData ? '✓' : '—'}
                            </span>
                          );
                        })}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">
                      {report ? report.updatedByName : '—'}
                    </td>
                    {canJumpToEdit && (
                      <td className="py-2.5 px-4 text-right">
                        {canEditThisUnit && onOpenDataEntry ? (
                          <button
                            type="button"
                            onClick={() => onOpenDataEntry(unit.id, selectedYear, referenceMonth)}
                            className="text-xs font-semibold text-emerald-800 hover:underline cursor-pointer whitespace-nowrap"
                          >
                            {report ? 'Editar' : 'Lançar'}
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-2 border-t border-slate-100 bg-slate-50/50 text-[11px] text-slate-500">
          Observação: se uma seção não teve movimento no mês (valores todos zerados), ela aparece como &quot;—&quot; mesmo após consolidada.
        </div>
      </div>

      {/* Annual Matrix (Units x 12 Months) */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">
            Mapa Anual de Entregas — {selectedYear}
          </h3>
          <div className="flex items-center gap-4 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" /> Consolidado</span>
            <span className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5 text-amber-600" /> Rascunho</span>
            <span className="inline-flex items-center gap-1"><AlertCircle className="w-3.5 h-3.5 text-red-600" /> Pendente</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4">Unidade</th>
                {MONTHS_PT.map((m) => (
                  <th key={m.value} className="py-2.5 px-2 text-center font-mono">
                    {m.short}
                  </th>
                ))}
                <th className="py-2.5 px-3 text-right">Adesão</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {allowedUnits.map((unit) => {
                let submittedCount = 0;
                return (
                  <tr key={unit.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                      {unit.shortName}
                    </td>
                    {MONTHS_PT.map((m) => {
                      const found = reports.find(
                        (r) => r.unitId === unit.id && r.year === selectedYear && r.month === m.value,
                      );
                      if (found?.status === 'submitted') submittedCount++;
                      const canEdit =
                        onOpenDataEntry &&
                        (profile.role === 'master_admin' ||
                          (profile.role === 'p3' && profile.operationalUnitId === unit.id));

                      const secStatus = getSectionFillStatus(found?.indicators);
                      const filledCount = found ? countFilledSections(found.indicators) : 0;
                      const filledList = ALL_SECTIONS.filter((s) => secStatus[s]).join(', ') || 'nenhuma';
                      const missingList = ALL_SECTIONS.filter((s) => !secStatus[s]).join(', ');

                      return (
                        <td key={m.value} className="py-2 px-2 text-center">
                          <button
                            type="button"
                            disabled={!canEdit}
                            onClick={() => canEdit && onOpenDataEntry(unit.id, selectedYear, m.value)}
                            title={
                              !found
                                ? `${unit.name} · ${m.label}/${selectedYear}: Pendente`
                                : `${unit.name} · ${m.label}/${selectedYear}: ${
                                    found.status === 'submitted' ? 'Consolidado' : 'Rascunho'
                                  } (${filledCount}/5 seções · Com dados: ${filledList}${
                                    missingList ? ` · Sem dados: ${missingList}` : ''
                                  })`
                            }
                            className={`inline-flex items-center justify-center gap-0.5 px-1 h-6 rounded ${
                              canEdit ? 'hover:bg-slate-100 cursor-pointer' : 'cursor-default'
                            }`}
                          >
                            {!found && <AlertCircle className="w-3.5 h-3.5 text-red-500" />}
                            {found?.status === 'draft' && (
                              <>
                                <Clock className="w-3.5 h-3.5 text-amber-600" />
                                <span className="text-[10px] font-mono tabular-nums text-amber-700">
                                  {filledCount}/5
                                </span>
                              </>
                            )}
                            {found?.status === 'submitted' && (
                              <>
                                <CheckCircle2
                                  className={`w-3.5 h-3.5 ${
                                    filledCount < 5 ? 'text-amber-600' : 'text-emerald-700'
                                  }`}
                                />
                                {filledCount < 5 && (
                                  <span className="text-[10px] font-mono tabular-nums text-amber-700">
                                    {filledCount}/5
                                  </span>
                                )}
                              </>
                            )}
                          </button>
                        </td>
                      );
                    })}
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-800">
                      {Math.round((submittedCount / 12) * 100)}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
