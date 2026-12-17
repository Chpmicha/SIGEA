import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Lock,
  Trash2,
  Upload,
} from 'lucide-react';
import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  ALL_SECTIONS,
  MONTHS_PT,
  OPERATIONAL_UNITS,
  formatSectionsSummary,
  getDefaultSystemYear,
  getEffectiveAllowedSections,
  getOperationalUnitById,
  getSystemYears,
} from '../constants/bpma';
import { saveMonthlyReport } from '../lib/bpmaService';
import {
  buildReportKey,
  downloadImportTemplateExcel,
  parseImportWorkbook,
  type ImportTemplateLayout,
  type ParsedImportRow,
} from '../lib/importUtils';
import type {
  MonthlyReport,
  OperationalUnitId,
  ReportStatus,
  UserProfile,
} from '../types/bpma';

interface ImportSpreadsheetViewProps {
  profile: UserProfile;
  reports: MonthlyReport[];
  defaultUnitId: OperationalUnitId;
}

type YearScope = 'all' | '2026' | '2027';

export function ImportSpreadsheetView({
  profile,
  reports,
  defaultUnitId,
}: ImportSpreadsheetViewProps) {
  const isMasterAdmin = profile.role === 'master_admin';
  const fixedUnitId: OperationalUnitId =
    profile.operationalUnitId !== 'none' ? profile.operationalUnitId : 'chapeco';

  const allowedSections = useMemo(
    () => getEffectiveAllowedSections(profile.role, profile.allowedSections),
    [profile.role, profile.allowedSections],
  );
  const isPartialOperator = !isMasterAdmin && allowedSections.length < ALL_SECTIONS.length;

  const systemYears = useMemo(() => getSystemYears(), []);
  const yearScopeOptions = useMemo<{ id: YearScope; label: string; years: number[] }[]>(
    () => [
      {
        id: 'all',
        label: `2026 em diante (${systemYears[0]} a ${systemYears[systemYears.length - 1]})`,
        years: systemYears,
      },
      { id: '2026', label: 'Somente 2026 (Histórico)', years: [2026] },
      { id: '2027', label: 'Somente 2027', years: [2027] },
    ],
    [systemYears],
  );

  const [selectedUnitId, setSelectedUnitId] = useState<OperationalUnitId | 'ALL'>(
    isMasterAdmin ? 'ALL' : fixedUnitId,
  );
  const [yearScope, setYearScope] = useState<YearScope>('all');
  const [defaultYear, setDefaultYear] = useState<number>(() => getDefaultSystemYear());
  const [targetStatus, setTargetStatus] = useState<ReportStatus>('submitted');
  const [includeAllUnitsInTemplate, setIncludeAllUnitsInTemplate] = useState<boolean>(isMasterAdmin);
  const [templateLayout, setTemplateLayout] = useState<ImportTemplateLayout>('both');

  const [fileName, setFileName] = useState<string>('');
  const [parsedRows, setParsedRows] = useState<ParsedImportRow[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [warnings, setWarnings] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [resultMsg, setResultMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const effectiveDefaultUnitId: OperationalUnitId | null = isMasterAdmin
    ? selectedUnitId === 'ALL'
      ? null
      : selectedUnitId
    : fixedUnitId;
  const fallbackTemplateUnitId: OperationalUnitId =
    selectedUnitId === 'ALL' ? defaultUnitId : selectedUnitId;
  const currentYearScopeObj = yearScopeOptions.find((o) => o.id === yearScope) ?? yearScopeOptions[0];

  const existingReportMap = useMemo(() => {
    const map = new Map<string, MonthlyReport>();
    for (const r of reports) {
      map.set(r.reportId, r);
    }
    return map;
  }, [reports]);

  const handleFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setResultMsg(null);
    setWarnings([]);
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseImportWorkbook({
        buffer,
        fileName: file.name,
        defaultUnitId: effectiveDefaultUnitId,
        defaultYear,
        allowedYears: currentYearScopeObj.years,
        allowedSections,
        lockedUnitId: isMasterAdmin ? null : fixedUnitId,
      });

      setFileName(parsed.fileName);
      setParsedRows(parsed.rows);
      setWarnings(parsed.warnings);

      const validKeys = new Set<string>();
      for (const row of parsed.rows) {
        if (row.errors.length === 0) {
          validKeys.add(row.rowKey);
        }
      }
      setSelectedKeys(validKeys);
    } catch (err) {
      setWarnings([
        err instanceof Error ? err.message : 'Não foi possível ler o arquivo selecionado.',
      ]);
      setParsedRows([]);
      setSelectedKeys(new Set());
    } finally {
      e.target.value = '';
    }
  };

  const handleDownloadTemplate = () => {
    const unitIds =
      isMasterAdmin && (selectedUnitId === 'ALL' || includeAllUnitsInTemplate)
        ? OPERATIONAL_UNITS.map((u) => u.id)
        : [isMasterAdmin ? fallbackTemplateUnitId : fixedUnitId];
    const templateYears =
      yearScope === '2026' ? [2026] : yearScope === '2027' ? [2027] : [defaultYear];

    downloadImportTemplateExcel({
      unitIds,
      years: templateYears,
      allowedSections,
      layout: templateLayout,
    });
  };

  const validRows = useMemo(
    () => parsedRows.filter((r) => r.errors.length === 0),
    [parsedRows],
  );

  const selectedRows = useMemo(
    () => validRows.filter((r) => selectedKeys.has(r.rowKey)),
    [validRows, selectedKeys],
  );

  const toggleRow = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleAllValid = () => {
    if (selectedRows.length === validRows.length) {
      setSelectedKeys(new Set());
    } else {
      setSelectedKeys(new Set(validRows.map((r) => r.rowKey)));
    }
  };

  const handleClear = () => {
    setFileName('');
    setParsedRows([]);
    setSelectedKeys(new Set());
    setWarnings([]);
    setResultMsg(null);
    setProgress(null);
  };

  const handleConfirmImport = async () => {
    if (selectedRows.length === 0 || importing) return;
    setImporting(true);
    setResultMsg(null);
    setProgress({ done: 0, total: selectedRows.length });

    let successCount = 0;
    const failedLabels: string[] = [];

    for (let i = 0; i < selectedRows.length; i++) {
      const row = selectedRows[i];
      if (!row.unitId || !row.year || !row.month) continue;

      const reportKey = buildReportKey(row.unitId, row.year, row.month);
      const existing = existingReportMap.get(reportKey) ?? null;
      const finalStatus = row.statusOverride ?? targetStatus;

      try {
        await saveMonthlyReport({
          actor: profile,
          unitId: row.unitId,
          year: row.year,
          month: row.month,
          status: finalStatus,
          notes: row.notes || existing?.notes || '',
          indicators: row.indicators,
          existingReport: existing,
        });
        successCount++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'erro desconhecido';
        failedLabels.push(`${row.unitLabel} ${String(row.month).padStart(2, '0')}/${row.year} (${msg})`);
      }

      setProgress({ done: i + 1, total: selectedRows.length });
    }

    setImporting(false);
    if (failedLabels.length === 0) {
      setResultMsg({
        type: 'ok',
        text: `${successCount} competência(s) importada(s) e gravada(s) com sucesso. Os dashboards e o painel de pendências já estão atualizados.`,
      });
    } else {
      setResultMsg({
        type: 'err',
        text: `${successCount} importada(s) com sucesso, ${failedLabels.length} falha(s): ${failedLabels.slice(0, 3).join('; ')}`,
      });
    }
  };

  const updateSummary = useMemo(() => {
    let creates = 0;
    let updates = 0;
    const unitSet = new Set<OperationalUnitId>();
    for (const r of selectedRows) {
      if (!r.unitId || !r.year || !r.month) continue;
      unitSet.add(r.unitId);
      const key = buildReportKey(r.unitId, r.year, r.month);
      if (existingReportMap.has(key)) updates++;
      else creates++;
    }
    return { creates, updates, unitCount: unitSet.size };
  }, [selectedRows, existingReportMap]);

  return (
    <div className="space-y-5">
      {/* Configuration & Template Card */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-900">
              Importação em Lote de Planilhas (2026 em diante)
            </h3>
            <p className="text-xs text-slate-500 max-w-2xl leading-relaxed">
              Importe meses consolidados a partir de 2026 via Excel (.xlsx/.xls) ou CSV. O sistema reconhece automaticamente tanto o modelo em <strong>Lote por Linhas</strong> (aba única com coluna Unidade/Ano/Mês para todas as 9 unidades, inclusive planilhas de 32, 33 ou 34 indicadores e arquivos exportados pelo sistema) quanto o modelo <strong>Matriz 33×12</strong> (indicadores nas linhas × Jan a Dez nas colunas).
            </p>
          </div>

          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-emerald-800" />
            Baixar Planilha Modelo ({yearScope === '2026' ? 2026 : yearScope === '2027' ? 2027 : defaultYear})
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {isMasterAdmin ? (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Unidade(s) na Importação
              </label>
              <select
                value={selectedUnitId}
                onChange={(e) => {
                  const val = e.target.value as OperationalUnitId | 'ALL';
                  setSelectedUnitId(val);
                  if (val === 'ALL') setIncludeAllUnitsInTemplate(true);
                }}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
              >
                <option value="ALL">Todas as 9 unidades (detectar na planilha)</option>
                {OPERATIONAL_UNITS.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.companyLabel}) — padrão se ausente
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Unidade Autorizada
              </label>
              <div className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-700 font-medium flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="truncate">{getOperationalUnitById(fixedUnitId)?.name}</span>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Anos Permitidos na Importação
            </label>
            <select
              value={yearScope}
              onChange={(e) => {
                const next = e.target.value as YearScope;
                setYearScope(next);
                if (next === '2026') setDefaultYear(2026);
                else if (next === '2027') setDefaultYear(2027);
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
            >
              {yearScopeOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Ano Padrão (se ausente na planilha)
            </label>
            <select
              value={defaultYear}
              onChange={(e) => setDefaultYear(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700 font-mono"
            >
              {systemYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Situação dos Registros Importados
            </label>
            <select
              value={targetStatus}
              onChange={(e) => setTargetStatus(e.target.value as ReportStatus)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
            >
              <option value="submitted">Consolidado e Enviado (exibir no Dashboard)</option>
              <option value="draft">Rascunho (para conferência posterior)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
            <span>
              Seções aplicadas:{' '}
              <strong className="text-slate-900">{formatSectionsSummary(allowedSections)}</strong>
            </span>
            {isPartialOperator && (
              <span className="text-slate-500">
                (Demais seções existentes nos meses atualizados serão preservadas intactas.)
              </span>
            )}
            {isMasterAdmin && (
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={selectedUnitId === 'ALL' || includeAllUnitsInTemplate}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setIncludeAllUnitsInTemplate(checked);
                    if (!checked && selectedUnitId === 'ALL') {
                      setSelectedUnitId(defaultUnitId);
                    }
                  }}
                  className="h-3.5 w-3.5 accent-emerald-800 rounded cursor-pointer"
                />
                <span>Gerar modelo com todas as 9 unidades</span>
              </label>
            )}
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
              <span>Modelo para download:</span>
              <select
                value={templateLayout}
                onChange={(e) => setTemplateLayout(e.target.value as ImportTemplateLayout)}
                className="px-2 py-1 text-xs bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-emerald-700"
              >
                <option value="both">Ambos (Lote em Linhas + Matriz 33×12)</option>
                <option value="batch">Somente Lote em Linhas (Aba única)</option>
                <option value="matrix">Somente Matriz 33×12</option>
              </select>
            </label>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileSelected}
              className="hidden"
            />
            {parsedRows.length > 0 && (
              <button
                type="button"
                onClick={handleClear}
                disabled={importing}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Limpar
              </button>
            )}
            <button
              type="button"
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Selecionar Arquivo (.xlsx, .xls, .csv)
            </button>
          </div>
        </div>
      </div>

      {/* Warnings / Errors */}
      {warnings.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 space-y-1 text-xs text-amber-900">
          {warnings.map((w, idx) => (
            <div key={idx} className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {resultMsg && (
        <div
          className={`p-3.5 rounded-lg border text-xs font-medium flex items-center gap-2 ${
            resultMsg.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {resultMsg.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 text-red-700" />
          )}
          <span>{resultMsg.text}</span>
        </div>
      )}

      {/* Preview Table */}
      {parsedRows.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <FileSpreadsheet className="w-4 h-4 text-emerald-800" />
              <span className="font-semibold text-slate-900">{fileName}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                Identificadas: <strong className="font-mono text-slate-900">{parsedRows.length}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                Selecionadas: <strong className="font-mono text-emerald-800">{selectedRows.length}</strong>
                {' '}em <strong className="font-mono text-slate-900">{updateSummary.unitCount}</strong> unidade(s) ({updateSummary.creates} nova(s), {updateSummary.updates} atualização(ões))
              </span>
            </div>

            <div className="flex items-center gap-3">
              {progress && importing && (
                <span className="text-xs font-mono text-emerald-800 tabular-nums">
                  Gravando {progress.done}/{progress.total}...
                </span>
              )}
              <button
                type="button"
                disabled={importing || selectedRows.length === 0}
                onClick={handleConfirmImport}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {importing
                  ? 'Importando dados...'
                  : `Confirmar Importação (${selectedRows.length})`}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[460px]">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 z-10">
                <tr>
                  <th className="py-2.5 px-3 w-10">
                    <input
                      type="checkbox"
                      checked={validRows.length > 0 && selectedRows.length === validRows.length}
                      onChange={toggleAllValid}
                      disabled={validRows.length === 0 || importing}
                      aria-label="Selecionar todas as linhas válidas"
                      className="h-3.5 w-3.5 accent-emerald-800 rounded cursor-pointer"
                    />
                  </th>
                  <th className="py-2.5 px-3">Origem</th>
                  <th className="py-2.5 px-3">Unidade</th>
                  <th className="py-2.5 px-3">Competência</th>
                  <th className="py-2.5 px-3">Operação</th>
                  <th className="py-2.5 px-3 text-right">Ocorr. (01)</th>
                  <th className="py-2.5 px-3 text-right">AIAs (16)</th>
                  <th className="py-2.5 px-3 text-right">Palestras (28)</th>
                  <th className="py-2.5 px-3 text-right">Efetivo (33)</th>
                  <th className="py-2.5 px-4">Validação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {parsedRows.map((row) => {
                  const hasErrors = row.errors.length > 0;
                  const checked = selectedKeys.has(row.rowKey);
                  const existing =
                    row.unitId && row.year && row.month
                      ? existingReportMap.get(buildReportKey(row.unitId, row.year, row.month))
                      : undefined;
                  const monthName = row.month ? MONTHS_PT[row.month - 1]?.short : '??';

                  return (
                    <tr
                      key={row.rowKey}
                      className={hasErrors ? 'bg-red-50/40 text-slate-500' : 'hover:bg-slate-50/80'}
                    >
                      <td className="py-2 px-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={hasErrors || importing}
                          onChange={() => toggleRow(row.rowKey)}
                          aria-label={`Selecionar ${row.sourceLabel}`}
                          className="h-3.5 w-3.5 accent-emerald-800 rounded cursor-pointer disabled:cursor-not-allowed"
                        />
                      </td>
                      <td className="py-2 px-3 text-slate-500 whitespace-nowrap">{row.sourceLabel}</td>
                      <td className="py-2 px-3 font-medium text-slate-900 whitespace-nowrap">
                        {row.unitLabel}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {row.month ? `${String(row.month).padStart(2, '0')} (${monthName})` : '--'}/
                        {row.year ?? '----'}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        {hasErrors ? (
                          <span className="text-red-700 font-medium">Bloqueado</span>
                        ) : existing ? (
                          <span className="text-amber-700 font-medium">Atualizar existente</span>
                        ) : (
                          <span className="text-emerald-700 font-medium">Novo lançamento</span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {row.indicators.ind_01}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {row.indicators.ind_14}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {row.indicators.ind_27}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {row.indicators.ind_32}
                      </td>
                      <td className="py-2 px-4">
                        {hasErrors ? (
                          <span className="text-red-700">{row.errors.join(' · ')}</span>
                        ) : (
                          <span className="text-slate-600">
                            {row.matchedIndicatorCount} ind. mapeados ({row.nonZeroCount} com valor &gt; 0)
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
