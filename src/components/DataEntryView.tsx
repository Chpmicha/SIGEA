import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  FileSpreadsheet,
  Lock,
  Save,
  Search,
  Send,
  Upload,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  ALL_SECTIONS,
  INDICATORS,
  MONTHS_PT,
  OPERATIONAL_UNITS,
  SECTIONS,
  buildReportId,
  createEmptyIndicatorMap,
  formatSectionsSummary,
  getDefaultSystemYear,
  getEffectiveAllowedSections,
  getOperationalUnitById,
  getSystemYears,
} from '../constants/bpma';
import { saveMonthlyReport } from '../lib/bpmaService';
import { ImportSpreadsheetView } from './ImportSpreadsheetView';
import type {
  IndicatorKey,
  IndicatorMap,
  IndicatorSection,
  MonthlyReport,
  OperationalUnitId,
  UserProfile,
} from '../types/bpma';

interface DataEntryViewProps {
  profile: UserProfile;
  reports: MonthlyReport[];
  initialUnitId?: OperationalUnitId;
  initialYear?: number;
  initialMonth?: number;
}

export function DataEntryView({
  profile,
  reports,
  initialUnitId,
  initialYear,
  initialMonth,
}: DataEntryViewProps) {
  const now = new Date();
  const isMasterAdmin = profile.role === 'master_admin';

  const allowedSections = useMemo(
    () => getEffectiveAllowedSections(profile.role, profile.allowedSections),
    [profile.role, profile.allowedSections],
  );
  const allowedSectionSet = useMemo(() => new Set(allowedSections), [allowedSections]);
  const isPartialOperator = !isMasterAdmin && allowedSections.length < ALL_SECTIONS.length;

  const fixedUnitId: OperationalUnitId =
    profile.operationalUnitId !== 'none' ? profile.operationalUnitId : 'chapeco';

  const [selectedUnitId, setSelectedUnitId] = useState<OperationalUnitId>(
    isMasterAdmin && initialUnitId ? initialUnitId : fixedUnitId,
  );
  const [entryMode, setEntryMode] = useState<'manual' | 'import'>('manual');
  const [year, setYear] = useState<number>(initialYear ?? getDefaultSystemYear(now.getFullYear()));
  const [month, setMonth] = useState<number>(initialMonth ?? now.getMonth() + 1);

  useEffect(() => {
    if (isMasterAdmin && initialUnitId) {
      setSelectedUnitId(initialUnitId);
    }
    if (typeof initialYear === 'number' && Number.isFinite(initialYear)) {
      setYear(initialYear);
    }
    if (typeof initialMonth === 'number' && initialMonth >= 1 && initialMonth <= 12) {
      setMonth(initialMonth);
    }
  }, [isMasterAdmin, initialUnitId, initialYear, initialMonth]);
  const [sectionFilter, setSectionFilter] = useState<'ALL' | IndicatorSection>('ALL');
  const [onlyMySections, setOnlyMySections] = useState<boolean>(isPartialOperator);
  const [searchTerm, setSearchTerm] = useState('');
  const [indicators, setIndicators] = useState<IndicatorMap>(createEmptyIndicatorMap);
  const [notes, setNotes] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const effectiveUnitId = isMasterAdmin ? selectedUnitId : fixedUnitId;
  const unitInfo = getOperationalUnitById(effectiveUnitId);

  const currentReportId = buildReportId(effectiveUnitId, year, month);
  const existingReport = useMemo(
    () => reports.find((r) => r.reportId === currentReportId) ?? null,
    [reports, currentReportId],
  );

  // Sync form whenever competence or unit changes
  useEffect(() => {
    if (existingReport) {
      setIndicators({ ...createEmptyIndicatorMap(), ...existingReport.indicators });
      setNotes(existingReport.notes ?? '');
    } else {
      setIndicators(createEmptyIndicatorMap());
      setNotes('');
    }
    setDirty(false);
    setFeedback(null);
  }, [existingReport, currentReportId]);

  const previousMonthReport = useMemo(() => {
    const prevYear = month === 1 ? year - 1 : year;
    const prevMonth = month === 1 ? 12 : month - 1;
    const prevId = buildReportId(effectiveUnitId, prevYear, prevMonth);
    return reports.find((r) => r.reportId === prevId) ?? null;
  }, [reports, effectiveUnitId, year, month]);

  const filteredIndicators = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return INDICATORS.filter((ind) => {
      if (sectionFilter === 'ALL' && isPartialOperator && onlyMySections) {
        if (!allowedSectionSet.has(ind.section)) return false;
      }
      if (sectionFilter !== 'ALL' && ind.section !== sectionFilter) return false;
      if (!q) return true;
      return (
        ind.label.toLowerCase().includes(q) ||
        ind.code.includes(q) ||
        ind.section.toLowerCase().includes(q)
      );
    });
  }, [sectionFilter, searchTerm, isPartialOperator, onlyMySections, allowedSectionSet]);

  const handleValueChange = (key: IndicatorKey, raw: string, isDecimal: boolean) => {
    const normalized = raw.replace(',', '.');
    if (normalized === '') {
      setIndicators((prev) => ({ ...prev, [key]: 0 }));
      setDirty(true);
      return;
    }
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    const cleanVal = isDecimal ? Math.round(parsed * 100) / 100 : Math.floor(parsed);
    setIndicators((prev) => ({ ...prev, [key]: cleanVal }));
    setDirty(true);
  };

  const handleSave = async (targetStatus: 'draft' | 'submitted') => {
    setSaving(true);
    setFeedback(null);
    try {
      await saveMonthlyReport({
        actor: profile,
        unitId: effectiveUnitId,
        year,
        month,
        status: targetStatus,
        notes,
        indicators,
        existingReport,
      });
      setDirty(false);
      setFeedback({
        type: 'ok',
        text:
          targetStatus === 'submitted'
            ? `Competência ${String(month).padStart(2, '0')}/${year} consolidada e enviada com sucesso.`
            : `Rascunho de ${String(month).padStart(2, '0')}/${year} salvo com sucesso.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao salvar os indicadores.',
      });
    } finally {
      setSaving(false);
    }
  };

  const copyPrevEfetivo = () => {
    if (!previousMonthReport) return;
    setIndicators((prev) => ({
      ...prev,
      ind_32: Number(previousMonthReport.indicators.ind_32 ?? 0),
    }));
    setDirty(true);
  };

  const consistencyWarnings = useMemo(() => {
    const warnings: string[] = [];

    if (allowedSectionSet.has('P3')) {
      const somaDesdobramentos = indicators.ind_05 + indicators.ind_06 + indicators.ind_33;
      if (somaDesdobramentos > indicators.ind_01) {
        warnings.push(
          `P3 · A soma de NIPA's (${indicators.ind_05}) + TC's (${indicators.ind_06}) + BO's (${indicators.ind_33}) = ${somaDesdobramentos} está maior que Ocorrências Atendidas (01 = ${indicators.ind_01}). Confira os valores antes de consolidar.`,
        );
      }
    }

    if (allowedSectionSet.has('FAUNA')) {
      const entradasFauna = indicators.ind_07 + indicators.ind_08 + indicators.ind_34;
      const entradasComApreensao = entradasFauna + indicators.ind_12;
      const destinos = indicators.ind_09 + indicators.ind_10 + indicators.ind_11;
      if (
        (entradasComApreensao > 0 || destinos > 0) &&
        destinos !== entradasFauna &&
        destinos !== entradasComApreensao
      ) {
        warnings.push(
          `FAUNA · Total de entradas (08+09+10 = ${entradasFauna}${
            indicators.ind_12 > 0 ? `, ou ${entradasComApreensao} somando 14-Apreensões` : ''
          }) difere das destinações (11+12+13 = ${destinos}).`,
        );
      }
    }

    if (allowedSectionSet.has('SETEC')) {
      const somaAudiencias = indicators.ind_19 + indicators.ind_20;
      if (indicators.ind_18 > 0 && somaAudiencias !== indicators.ind_18) {
        warnings.push(
          `SETEC · Audiências Realizadas (20 = ${indicators.ind_18}) difere da soma Com Acordo + Sem Acordo (21 + 22 = ${somaAudiencias}).`,
        );
      }
    }

    if (allowedSectionSet.has('GEA')) {
      if (indicators.ind_27 > 0 && indicators.ind_28 === 0) {
        warnings.push(
          `GEA · Foram informadas ${indicators.ind_27} palestra(s) (28), mas Pessoas Atendidas (29) está zerado.`,
        );
      } else if (indicators.ind_28 > 0 && indicators.ind_27 === 0) {
        warnings.push(
          `GEA · Há ${indicators.ind_28} pessoa(s) atendida(s) (29), mas Palestras Realizadas (28) está zerado.`,
        );
      }
    }

    if (allowedSectionSet.has('P1')) {
      const otherSectionsHaveData = INDICATORS.some(
        (i) => i.section !== 'P1' && indicators[i.key] > 0,
      );
      const prevEfetivo = previousMonthReport ? Number(previousMonthReport.indicators.ind_32 ?? 0) : 0;
      if (indicators.ind_32 === 0 && (otherSectionsHaveData || prevEfetivo > 0)) {
        warnings.push(
          `P1 · O Efetivo Total (33) está zerado nesta competência${
            prevEfetivo > 0 ? ` (no mês anterior era ${prevEfetivo})` : ''
          }.`,
        );
      } else if (prevEfetivo > 0 && indicators.ind_32 > 0) {
        const diffRatio = Math.abs(indicators.ind_32 - prevEfetivo) / prevEfetivo;
        if (diffRatio >= 0.3) {
          warnings.push(
            `P1 · O Efetivo Total (${indicators.ind_32}) variou mais de 30% em relação ao mês anterior (${prevEfetivo}). Confirme se informou o efetivo completo da unidade.`,
          );
        }
      }
    }

    return warnings;
  }, [indicators, allowedSectionSet, previousMonthReport]);

  const years = useMemo(() => getSystemYears(), []);

  return (
    <div className="space-y-6">
      {/* Header & Unit Lock Banner */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Lançamento Mensal de Indicadores</h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
            <span>Unidade: <strong className="text-slate-800">{unitInfo?.name}</strong></span>
            <span aria-hidden="true">·</span>
            <span>{unitInfo?.companyLabel}</span>
            <span aria-hidden="true">·</span>
            <span>
              Seções autorizadas:{' '}
              <strong className="text-slate-800">{formatSectionsSummary(allowedSections)}</strong>
            </span>
            {effectiveUnitId === 'chapeco' && (
              <>
                <span aria-hidden="true">·</span>
                <span>Base única Chapecó (visível ao Comando 2º BPMA Matriz e Comando 1ª CIA)</span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {!isMasterAdmin && (
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
              <Lock className="w-3.5 h-3.5 text-slate-400" />
              {isPartialOperator
                ? 'Edição restrita à sua unidade e seções autorizadas'
                : 'Edição restrita à sua unidade'}
            </span>
          )}

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setEntryMode('manual')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                entryMode === 'manual'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Lançamento Manual
            </button>
            <button
              type="button"
              onClick={() => setEntryMode('import')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                entryMode === 'import'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              Importar Planilha (33×12 / Lote)
            </button>
          </div>
        </div>
      </div>

      {entryMode === 'import' ? (
        <ImportSpreadsheetView
          profile={profile}
          reports={reports}
          defaultUnitId={effectiveUnitId}
        />
      ) : (
        <>

      {/* Competence & Unit Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-3">
          {isMasterAdmin && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Unidade (Modo Master)</label>
              <select
                value={selectedUnitId}
                onChange={(e) => setSelectedUnitId(e.target.value as OperationalUnitId)}
                className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
              >
                {OPERATIONAL_UNITS.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.companyLabel})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Mês de Competência</label>
            <select
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
            >
              {MONTHS_PT.map((m) => (
                <option key={m.value} value={m.value}>
                  {String(m.value).padStart(2, '0')} — {m.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Ano</label>
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700 font-mono"
            >
              {years.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>

          <div className="pb-2 pl-2 text-xs">
            <span className="text-slate-500">Situação: </span>
            {!existingReport && <strong className="text-slate-700">Não iniciado</strong>}
            {existingReport?.status === 'draft' && <strong className="text-amber-700">Rascunho salvo</strong>}
            {existingReport?.status === 'submitted' && (
              <strong className="text-emerald-700">Consolidado e enviado</strong>
            )}
            {dirty && <span className="text-amber-700 ml-2">· Alterações não salvas</span>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {previousMonthReport && allowedSectionSet.has('P1') && (
            <button
              type="button"
              onClick={copyPrevEfetivo}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
              title="Copiar o Efetivo Total (indicador 33) do mês anterior"
            >
              <Copy className="w-3.5 h-3.5" />
              Copiar Efetivo Anterior ({previousMonthReport.indicators.ind_32})
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave('draft')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            Salvar Rascunho
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave('submitted')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            Consolidar e Enviar Mês
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-md border text-xs font-medium flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Section Tabs & Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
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
            {isPartialOperator && onlyMySections ? 'Minhas Seções' : 'Todas (33)'}
          </button>
          {SECTIONS.map((s) => {
            const isEditableSec = allowedSectionSet.has(s.id);
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setSectionFilter(s.id)}
                className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  sectionFilter === s.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : isEditableSec
                      ? 'text-slate-600 hover:text-slate-900'
                      : 'text-slate-400 hover:text-slate-600'
                }`}
              >
                <span>
                  {s.id} ({s.range})
                </span>
                {!isEditableSec && <Lock className="w-3 h-3 shrink-0" />}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          {isPartialOperator && (
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={onlyMySections}
                onChange={(e) => {
                  setOnlyMySections(e.target.checked);
                  if (e.target.checked && sectionFilter !== 'ALL' && !allowedSectionSet.has(sectionFilter)) {
                    setSectionFilter('ALL');
                  }
                }}
                className="h-3.5 w-3.5 accent-emerald-800 rounded cursor-pointer"
              />
              <span>Ocultar seções somente leitura</span>
            </label>
          )}
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filtrar indicador por nome ou código..."
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
          </div>
        </div>
      </div>

      {consistencyWarnings.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5 space-y-1.5 text-xs text-amber-950">
          <div className="font-semibold flex items-center gap-1.5 text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>Alertas de conferência (não impedem salvar ou consolidar)</span>
          </div>
          <ul className="space-y-1 pl-5 list-disc text-amber-900">
            {consistencyWarnings.map((w, idx) => (
              <li key={idx}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {/* 32-Indicator Input Matrix */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4 w-16">Aba</th>
                <th className="py-2.5 px-3 w-24">Seção</th>
                <th className="py-2.5 px-4">Indicador</th>
                <th className="py-2.5 px-3 w-24">Medida</th>
                <th className="py-2.5 px-4 w-44 text-right">Valor na Competência</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredIndicators.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                    Nenhum indicador corresponde ao filtro informado.
                  </td>
                </tr>
              ) : (
                filteredIndicators.map((ind) => {
                  const canEditIndicator = allowedSectionSet.has(ind.section);
                  return (
                    <tr
                      key={ind.key}
                      className={`transition-colors ${
                        canEditIndicator ? 'hover:bg-slate-50/70' : 'bg-slate-50/40'
                      }`}
                    >
                      <td className="py-2 px-4 font-mono text-xs text-slate-500 tabular-nums">
                        {ind.code}
                      </td>
                      <td className="py-2 px-3 text-xs font-semibold text-slate-700">
                        {ind.section}
                      </td>
                      <td className="py-2 px-4 text-xs sm:text-sm text-slate-900 font-medium">
                        <div>
                          <span>{ind.label}</span>
                          {!canEditIndicator && (
                            <span className="ml-2 text-[11px] font-normal text-slate-400">
                              · Somente leitura
                            </span>
                          )}
                        </div>
                        {ind.aggregation === 'snapshot' && (
                          <div className="text-[11px] font-normal text-emerald-800/80 mt-0.5">
                            {ind.key === 'ind_02'
                              ? 'Valor absoluto do mês (ocorrências pendentes na unidade · não se soma ao final do ano)'
                              : ind.key === 'ind_16'
                                ? 'Valor absoluto do mês (saldo vigente em andamento na unidade · não se soma ao final do ano)'
                                : ind.key === 'ind_24'
                                  ? 'Valor absoluto do mês (área vigente em recuperação na unidade · não se soma ao final do ano)'
                                  : 'Valor absoluto do mês (efetivo existente na unidade · não se soma ao final do ano)'}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-3 text-xs text-slate-500">
                        {ind.unitLabel === 'ha'
                          ? 'Hectares (ha)'
                          : ind.unitLabel === 'efetivo'
                            ? 'Policiais'
                            : 'Quantidade'}
                      </td>
                      <td className="py-2 px-4 text-right">
                        <input
                          type="number"
                          min={0}
                          step={ind.isDecimal ? '0.01' : '1'}
                          disabled={!canEditIndicator}
                          value={indicators[ind.key]}
                          onChange={(e) => handleValueChange(ind.key, e.target.value, ind.isDecimal)}
                          aria-label={`${ind.code} - ${ind.label}`}
                          className="w-36 px-3 py-1.5 text-right font-mono text-sm tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700 disabled:bg-slate-100 disabled:text-slate-400 disabled:border-slate-200 disabled:cursor-not-allowed"
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Competence Notes */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
        <div className="flex items-center justify-between">
          <label htmlFor="report-notes" className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
            <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500" />
            Observações e Ressalvas da Competência (opcional)
          </label>
          <span className="text-[11px] text-slate-400 font-mono tabular-nums">
            {notes.length}/1000
          </span>
        </div>
        <textarea
          id="report-notes"
          rows={3}
          maxLength={1000}
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value);
            setDirty(true);
          }}
          placeholder="Registre observações operacionais relevantes para esta competência..."
          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
        />
      </div>
        </>
      )}
    </div>
  );
}
