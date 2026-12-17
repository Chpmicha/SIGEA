import * as XLSX from 'xlsx';
import {
  INDICATORS,
  MONTHS_PT,
  OPERATIONAL_UNITS,
  buildReportId,
  createEmptyIndicatorMap,
  getOperationalUnitById,
} from '../constants/bpma';
import type {
  IndicatorDefinition,
  IndicatorMap,
  IndicatorSection,
  OperationalUnitId,
  ReportStatus,
} from '../types/bpma';

export interface ParsedImportRow {
  rowKey: string;
  sourceLabel: string;
  layout: 'batch' | 'matrix';
  unitId: OperationalUnitId | null;
  unitLabel: string;
  year: number | null;
  month: number | null;
  statusOverride: ReportStatus | null;
  notes: string;
  indicators: IndicatorMap;
  matchedIndicatorCount: number;
  nonZeroCount: number;
  errors: string[];
}

export interface WorkbookParseResult {
  fileName: string;
  rows: ParsedImportRow[];
  detectedSheets: string[];
  warnings: string[];
}

function normalizeText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const UNIT_SPECIFIC_ALIASES: { unitId: OperationalUnitId; tokens: string[] }[] = [
  { unitId: 'sao_miguel_do_oeste', tokens: ['sao miguel do oeste', 'sao miguel', 's m oeste', 'sm oeste', 'smo'] },
  { unitId: 'porto_uniao', tokens: ['porto uniao'] },
  { unitId: 'chapeco', tokens: ['chapeco', 'sede 2 bpma', '1 cia sede'] },
  { unitId: 'concordia', tokens: ['concordia'] },
  { unitId: 'lages', tokens: ['lages', '2 cia sede'] },
  { unitId: 'curitibanos', tokens: ['curitibanos'] },
  { unitId: 'joacaba', tokens: ['joacaba'] },
  { unitId: 'canoinhas', tokens: ['canoinhas', '3 cia sede'] },
  { unitId: 'cacador', tokens: ['cacador'] },
];

export function resolveOperationalUnitId(raw: unknown): OperationalUnitId | null {
  const norm = normalizeText(raw);
  if (!norm) return null;

  for (const u of OPERATIONAL_UNITS) {
    if (norm === normalizeText(u.id) || norm === normalizeText(u.name) || norm === normalizeText(u.shortName)) {
      return u.id;
    }
  }

  for (const entry of UNIT_SPECIFIC_ALIASES) {
    for (const token of entry.tokens) {
      if (norm === token || norm.includes(token)) {
        return entry.unitId;
      }
    }
  }

  if (norm === 'matriz' || norm.includes('unidade matriz')) {
    return 'chapeco';
  }

  return null;
}

const MONTH_ALIASES: Record<string, number> = {
  '1': 1, '01': 1, jan: 1, janeiro: 1,
  '2': 2, '02': 2, fev: 2, fevereiro: 2, feb: 2,
  '3': 3, '03': 3, mar: 3, marco: 3,
  '4': 4, '04': 4, abr: 4, abril: 4, apr: 4,
  '5': 5, '05': 5, mai: 5, maio: 5, may: 5,
  '6': 6, '06': 6, jun: 6, junho: 6,
  '7': 7, '07': 7, jul: 7, julho: 7,
  '8': 8, '08': 8, ago: 8, agosto: 8, aug: 8,
  '9': 9, '09': 9, set: 9, setembro: 9, sep: 9,
  '10': 10, out: 10, outubro: 10, oct: 10,
  '11': 11, nov: 11, novembro: 11,
  '12': 12, dez: 12, dezembro: 12, dec: 12,
};

export function resolveMonthNumber(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 1 && raw <= 12) {
    return raw;
  }
  const str = String(raw ?? '').trim();
  if (!str) return null;

  const norm = normalizeText(str);
  if (MONTH_ALIASES[norm]) return MONTH_ALIASES[norm];

  // Match "01 - Janeiro" or "1/2025" or "2025-01"
  const leadNum = str.match(/^0?(\d{1,2})(?:\s*[-/]|$)/);
  if (leadNum) {
    const n = Number(leadNum[1]);
    if (n >= 1 && n <= 12) return n;
  }
  for (const [alias, num] of Object.entries(MONTH_ALIASES)) {
    if (alias.length >= 3 && norm.startsWith(alias)) return num;
  }
  return null;
}

export function resolveYearNumber(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 2020 && raw <= 2100) {
    return raw;
  }
  const match = String(raw ?? '').match(/\b(20\d{2})\b/);
  if (!match) return null;
  const y = Number(match[1]);
  return y >= 2020 && y <= 2100 ? y : null;
}

function resolveCompetence(raw: unknown): { year: number | null; month: number | null } {
  const str = String(raw ?? '').trim();
  // MM/YYYY or MM-YYYY
  let m = str.match(/^0?(\d{1,2})\s*[-/]\s*(20\d{2})$/);
  if (m) {
    const month = Number(m[1]);
    const year = Number(m[2]);
    if (month >= 1 && month <= 12) return { year, month };
  }
  // YYYY-MM or YYYY/MM
  m = str.match(/^(20\d{2})\s*[-/]\s*0?(\d{1,2})$/);
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    if (month >= 1 && month <= 12) return { year, month };
  }
  return { year: null, month: null };
}

function parseNumericCell(raw: unknown, isDecimal: boolean): { value: number; hasValue: boolean } {
  if (raw === null || raw === undefined) return { value: 0, hasValue: false };
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) return { value: 0, hasValue: false };
    return {
      value: isDecimal ? Math.round(raw * 100) / 100 : Math.round(raw),
      hasValue: true,
    };
  }

  const text = String(raw).trim();
  if (!text || text === '-' || text === '—') return { value: 0, hasValue: false };

  let clean = text.replace(/\s+/g, '');
  if (clean.includes(',') && clean.includes('.')) {
    // Brazilian format "1.234,56" vs US "1,234.56"
    if (clean.lastIndexOf(',') > clean.lastIndexOf('.')) {
      clean = clean.replace(/\./g, '').replace(',', '.');
    } else {
      clean = clean.replace(/,/g, '');
    }
  } else if (clean.includes(',')) {
    clean = clean.replace(',', '.');
  }

  const parsed = Number(clean);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return { value: 0, hasValue: false };
  }

  return {
    value: isDecimal ? Math.round(parsed * 100) / 100 : Math.round(parsed),
    hasValue: true,
  };
}

const NORMALIZED_INDICATOR_LABELS = INDICATORS.map((ind) => ({
  ind,
  normLabel: normalizeText(ind.label),
}));

const LEGACY_INDICATOR_ALIASES: { key: IndicatorDefinition['key']; tokens: string[] }[] = [
  { key: 'ind_03', tokens: ['acoes preventivas', 'programacoes operacionais'] },
  { key: 'ind_05', tokens: ['boa s convertido em nipa s', 'boas convertido em nipas', 'nipas s', 'nipas', 'nipa s'] },
  { key: 'ind_06', tokens: ['boa s convertidos em tc s', 'boas convertidos em tcs', 'termos circunstanciados'] },
  { key: 'ind_33', tokens: ['bo boletins de ocorrencias', 'boletins de ocorrencias', 'boletim de ocorrencia'] },
  {
    key: 'ind_08',
    tokens: [
      'animais resgatados pela guarnicao ou entregues nos quarteis',
      'pela guarnicao ou entregues nos quarteis',
      'animais resgatados pela guarnicao',
    ],
  },
  {
    key: 'ind_34',
    tokens: [
      'animais resgatados pela comunidade entregues no quartel',
      'animais resgatados pela comunidade',
      'entregues no quartel',
    ],
  },
  {
    key: 'ind_12',
    tokens: [
      'animais apreendidos em processos administrativos',
      'animais apreendidos em processos adminsitrativos',
      'animais apreendidos em ocorrencias',
    ],
  },
];

export function matchIndicatorDefinition(
  rawHeader: unknown,
  allowBareNumber = true,
): IndicatorDefinition | null {
  if (!allowBareNumber && typeof rawHeader === 'number') return null;

  const str = String(rawHeader ?? '').trim();
  if (!str) return null;

  // 1. Direct key "ind_01" .. "ind_34"
  const keyMatch = str.toLowerCase().match(/\bind_(\d{2})\b/);
  if (keyMatch) {
    if (keyMatch[1] === '26') return null; // Campo legado descontinuado (Decisões Interlocutórias)
    const found = INDICATORS.find((i) => i.key === `ind_${keyMatch[1]}`);
    if (found) return found;
  }

  // 2. Normalized label match (checked before bare/leading code so labels win if an older template is imported)
  const norm = normalizeText(str);
  if (norm.includes('decisoes interlocutorias') || norm.includes('decisao interlocutoria')) {
    return null;
  }
  if (norm.length >= 5) {
    const exact = NORMALIZED_INDICATOR_LABELS.find(
      (entry) => norm === entry.normLabel || norm.endsWith(entry.normLabel) || norm.includes(entry.normLabel),
    );
    if (exact) return exact.ind;

    for (const alias of LEGACY_INDICATOR_ALIASES) {
      if (alias.tokens.some((tok) => norm === tok || norm.includes(tok))) {
        const found = INDICATORS.find((i) => i.key === alias.key);
        if (found) return found;
      }
    }
  }

  // 3. Leading code: in batch header mode require separator + text ("01 - ..."),
  //    whereas in matrix row mode allow bare "01" or 1..33
  const codePattern = allowBareNumber
    ? /^0?(\d{1,2})(?:\s*[-–.)\]]|\s*$)/
    : /^0?(\d{1,2})\s*[-–.)\]]\s*\S/;
  const codeMatch = str.match(codePattern);
  if (codeMatch) {
    const padded = codeMatch[1].padStart(2, '0');
    const found = INDICATORS.find((i) => i.code === padded);
    if (found) return found;
  }

  return null;
}

function resolveStatusOverride(raw: unknown): ReportStatus | null {
  const norm = normalizeText(raw);
  if (!norm) return null;
  if (norm.includes('rascunho') || norm === 'draft') return 'draft';
  if (norm.includes('consolidado') || norm.includes('enviado') || norm === 'submitted') return 'submitted';
  return null;
}

function isIgnoredSheetName(name: string): boolean {
  const norm = normalizeText(name);
  return (
    norm.startsWith('instruc') ||
    norm.startsWith('metadados') ||
    norm.startsWith('pendencia') ||
    norm.startsWith('consolidado 32') ||
    norm.startsWith('consolidado 33') ||
    norm.startsWith('consolidado 34')
  );
}

function parseBatchSheet(params: {
  sheetName: string;
  matrix: unknown[][];
  defaultUnitId: OperationalUnitId | null;
  defaultYear: number;
}): ParsedImportRow[] {
  const { sheetName, matrix, defaultUnitId, defaultYear } = params;

  // Locate header row among first 15 rows
  let headerRowIdx = -1;
  let bestIndicatorCols = 0;

  for (let r = 0; r < Math.min(15, matrix.length); r++) {
    const row = matrix[r] ?? [];
    let indCount = 0;
    let bareIndCount = 0;
    let hasMonthOrComp = false;
    for (const cell of row) {
      const norm = normalizeText(cell);
      if (norm === 'mes' || norm === 'competencia' || norm === 'mes competencia') {
        hasMonthOrComp = true;
      }
      if (matchIndicatorDefinition(cell, false)) {
        indCount++;
      } else if (typeof cell === 'string' && matchIndicatorDefinition(cell, true)) {
        bareIndCount++;
      }
    }
    const effectiveIndCount = hasMonthOrComp ? indCount + bareIndCount : indCount;
    if ((hasMonthOrComp && effectiveIndCount >= 1) || indCount >= 3) {
      if (effectiveIndCount > bestIndicatorCols) {
        bestIndicatorCols = effectiveIndCount;
        headerRowIdx = r;
      }
    }
  }

  if (headerRowIdx === -1) return [];

  const headers = (matrix[headerRowIdx] ?? []).map((h) => String(h ?? '').trim());
  let unitCol = -1;
  let yearCol = -1;
  let monthCol = -1;
  let competenceCol = -1;
  let statusCol = -1;
  let notesCol = -1;
  const indicatorCols: { colIdx: number; def: IndicatorDefinition }[] = [];

  headers.forEach((h, idx) => {
    const norm = normalizeText(h);
    if (!norm) return;
    const indDef = matchIndicatorDefinition(h, true);
    if (indDef) {
      indicatorCols.push({ colIdx: idx, def: indDef });
      return;
    }
    if (
      unitCol === -1 &&
      (norm === 'unidade' ||
        norm.startsWith('unidade ') ||
        norm.includes('unidade operacional') ||
        norm === 'opm' ||
        norm === 'om' ||
        norm === 'pelotao' ||
        norm === 'grupamento' ||
        norm === 'subunidade')
    ) {
      unitCol = idx;
    } else if (competenceCol === -1 && (norm === 'competencia' || norm === 'mes ano' || norm === 'mes/ano')) {
      competenceCol = idx;
    } else if (yearCol === -1 && norm === 'ano') {
      yearCol = idx;
    } else if (monthCol === -1 && (norm === 'mes' || norm === 'mes referencia' || norm === 'mes competencia')) {
      monthCol = idx;
    } else if (statusCol === -1 && (norm === 'status' || norm === 'situacao')) {
      statusCol = idx;
    } else if (notesCol === -1 && (norm === 'observacoes' || norm === 'observacao' || norm === 'notas' || norm === 'ressalvas')) {
      notesCol = idx;
    }
  });

  if (indicatorCols.length === 0) return [];

  const sheetUnitFallback = resolveOperationalUnitId(sheetName) ?? defaultUnitId;
  const sheetYearFallback = resolveYearNumber(sheetName) ?? defaultYear;
  const parsed: ParsedImportRow[] = [];

  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const row = matrix[r] ?? [];
    const hasAnyContent = row.some((c) => String(c ?? '').trim() !== '');
    if (!hasAnyContent) continue;

    // Skip obvious informational rows like "Sem registros..."
    const firstCellNorm = normalizeText(row[0]);
    if (firstCellNorm.startsWith('sem registros')) continue;

    const errors: string[] = [];

    let unitId: OperationalUnitId | null = sheetUnitFallback;
    if (unitCol !== -1) {
      const rawUnit = row[unitCol];
      if (String(rawUnit ?? '').trim() !== '') {
        unitId = resolveOperationalUnitId(rawUnit);
        if (!unitId) {
          errors.push(`Unidade não reconhecida: "${String(rawUnit)}"`);
        }
      }
    }
    if (!unitId && errors.length === 0) {
      errors.push('Unidade não identificada na linha (informe a unidade ou selecione uma unidade padrão)');
    }

    let year: number | null = sheetYearFallback;
    let month: number | null = null;

    if (competenceCol !== -1) {
      const comp = resolveCompetence(row[competenceCol]);
      if (comp.year) year = comp.year;
      if (comp.month) month = comp.month;
    }
    if (yearCol !== -1 && String(row[yearCol] ?? '').trim() !== '') {
      year = resolveYearNumber(row[yearCol]);
    }
    if (monthCol !== -1 && String(row[monthCol] ?? '').trim() !== '') {
      month = resolveMonthNumber(row[monthCol]);
    }

    if (!year) errors.push('Ano inválido ou não informado');
    if (!month) errors.push('Mês inválido ou não informado');

    const indicators = createEmptyIndicatorMap();
    let populatedCount = 0;
    let nonZeroCount = 0;

    for (const { colIdx, def } of indicatorCols) {
      const { value, hasValue } = parseNumericCell(row[colIdx], def.isDecimal);
      indicators[def.key] = value;
      if (hasValue) populatedCount++;
      if (value > 0) nonZeroCount++;
    }

    // Skip template or trailing rows that have zero indicator values filled
    if (populatedCount === 0) continue;

    const statusOverride = statusCol !== -1 ? resolveStatusOverride(row[statusCol]) : null;
    const notes = notesCol !== -1 ? String(row[notesCol] ?? '').trim().slice(0, 1000) : '';
    const unitName = unitId ? getOperationalUnitById(unitId)?.name ?? unitId : 'Não identificada';

    parsed.push({
      rowKey: `${sheetName}_r${r + 1}_${unitId ?? 'invalid'}_${year ?? 0}_${month ?? 0}`,
      sourceLabel: `${sheetName} · Linha ${r + 1}`,
      layout: 'batch',
      unitId,
      unitLabel: unitName,
      year,
      month,
      statusOverride,
      notes,
      indicators,
      matchedIndicatorCount: indicatorCols.length,
      nonZeroCount,
      errors,
    });
  }

  return parsed;
}

function parseMatrixSheet(params: {
  sheetName: string;
  matrix: unknown[][];
  defaultUnitId: OperationalUnitId | null;
  defaultYear: number;
}): ParsedImportRow[] {
  const { sheetName, matrix, defaultUnitId, defaultYear } = params;

  // Locate ALL header rows containing >= 3 month columns (supports single matrix OR 9 stacked matrices in one sheet)
  const headerBlocks: {
    headerRowIdx: number;
    monthColumns: { colIdx: number; month: number }[];
  }[] = [];

  for (let r = 0; r < matrix.length; r++) {
    const row = matrix[r] ?? [];
    const foundMonths: { colIdx: number; month: number }[] = [];
    const seenMonths = new Set<number>();

    row.forEach((cell, idx) => {
      const m = resolveMonthNumber(cell);
      if (m && !seenMonths.has(m)) {
        seenMonths.add(m);
        foundMonths.push({ colIdx: idx, month: m });
      }
    });

    if (foundMonths.length >= 3) {
      headerBlocks.push({
        headerRowIdx: r,
        monthColumns: foundMonths.sort((a, b) => a.month - b.month),
      });
    }
  }

  if (headerBlocks.length === 0) return [];

  const sheetUnitFallback = resolveOperationalUnitId(sheetName);
  const sheetYearFallback = resolveYearNumber(sheetName);
  const parsed: ParsedImportRow[] = [];

  for (let bIdx = 0; bIdx < headerBlocks.length; bIdx++) {
    const { headerRowIdx, monthColumns } = headerBlocks[bIdx];
    const nextHeaderRowIdx = headerBlocks[bIdx + 1]?.headerRowIdx ?? matrix.length;
    const minMonthCol = Math.min(...monthColumns.map((mc) => mc.colIdx));

    // Check if there is an explicit "Unidade" column before the month columns
    const headerRow = matrix[headerRowIdx] ?? [];
    let unitColIdx = -1;
    for (let c = 0; c < minMonthCol; c++) {
      const norm = normalizeText(headerRow[c]);
      if (
        norm === 'unidade' ||
        norm.startsWith('unidade ') ||
        norm === 'opm' ||
        norm === 'om' ||
        norm === 'pelotao'
      ) {
        unitColIdx = c;
        break;
      }
    }

    // Look in the immediate preamble rows before this block for unit and year
    const preambleStart = bIdx === 0 ? 0 : Math.max(headerBlocks[bIdx - 1].headerRowIdx + 1, headerRowIdx - 4);
    let blockUnitId: OperationalUnitId | null = null;
    let blockYear: number | null = null;

    // Scan closest preamble rows first (bottom-up from headerRowIdx)
    for (let r = headerRowIdx; r >= preambleStart; r--) {
      for (const cell of matrix[r] ?? []) {
        if (!blockYear) {
          const y = resolveYearNumber(cell);
          if (y) blockYear = y;
        }
        if (!blockUnitId) {
          const u = resolveOperationalUnitId(cell);
          if (u) blockUnitId = u;
        }
      }
      if (blockUnitId && blockYear) break;
    }

    const fallbackUnitId = blockUnitId ?? sheetUnitFallback ?? defaultUnitId;
    const finalYear = blockYear ?? sheetYearFallback ?? defaultYear;

    // Collect indicator rows belonging to this block (stop before nextHeaderRowIdx preamble)
    const rowEndLimit = bIdx + 1 < headerBlocks.length ? Math.max(headerRowIdx + 1, nextHeaderRowIdx - 2) : matrix.length;
    const unitGroups = new Map<
      string,
      {
        unitId: OperationalUnitId | null;
        rows: { rowIdx: number; def: IndicatorDefinition }[];
        seenKeys: Set<string>;
      }
    >();

    for (let r = headerRowIdx + 1; r < rowEndLimit; r++) {
      const row = matrix[r] ?? [];
      let rowUnitId: OperationalUnitId | null = fallbackUnitId;
      let rawRowUnitError = '';

      if (unitColIdx !== -1 && String(row[unitColIdx] ?? '').trim() !== '') {
        const parsedU = resolveOperationalUnitId(row[unitColIdx]);
        if (parsedU) {
          rowUnitId = parsedU;
        } else {
          rawRowUnitError = String(row[unitColIdx]);
        }
      }

      let matchedDef: IndicatorDefinition | null = null;
      // Prefer descriptive label columns (skipping unitColIdx if present) before bare code numbers
      const labelParts: string[] = [];
      for (let c = 0; c < Math.max(1, minMonthCol); c++) {
        if (c === unitColIdx) continue;
        const txt = String(row[c] ?? '').trim();
        if (txt) labelParts.push(txt);
      }
      const combined = labelParts.join(' ').trim();
      if (combined) {
        matchedDef = matchIndicatorDefinition(combined, false);
      }
      if (!matchedDef) {
        for (let c = 0; c < Math.max(1, minMonthCol); c++) {
          if (c === unitColIdx) continue;
          matchedDef = matchIndicatorDefinition(row[c], true);
          if (matchedDef) break;
        }
      }

      if (matchedDef) {
        const groupKey = rawRowUnitError ? `invalid:${rawRowUnitError}` : rowUnitId ?? 'missing';
        let grp = unitGroups.get(groupKey);
        if (!grp) {
          grp = { unitId: rawRowUnitError ? null : rowUnitId, rows: [], seenKeys: new Set() };
          unitGroups.set(groupKey, grp);
        }
        if (!grp.seenKeys.has(matchedDef.key)) {
          grp.seenKeys.add(matchedDef.key);
          grp.rows.push({ rowIdx: r, def: matchedDef });
        }
      }
    }

    for (const [groupKey, grp] of unitGroups.entries()) {
      if (grp.rows.length < 3) continue;

      const resolvedUnitId = grp.unitId;
      const unitName = resolvedUnitId
        ? getOperationalUnitById(resolvedUnitId)?.name ?? resolvedUnitId
        : groupKey.startsWith('invalid:')
          ? groupKey.slice(8)
          : 'Não identificada';

      for (const { colIdx, month } of monthColumns) {
        const indicators = createEmptyIndicatorMap();
        let populatedCount = 0;
        let nonZeroCount = 0;

        for (const { rowIdx, def } of grp.rows) {
          const cell = matrix[rowIdx]?.[colIdx];
          const { value, hasValue } = parseNumericCell(cell, def.isDecimal);
          indicators[def.key] = value;
          if (hasValue) populatedCount++;
          if (value > 0) nonZeroCount++;
        }

        // In 33x12 matrix sheets, skip completely blank month columns (e.g. future months)
        if (populatedCount === 0) continue;

        const rowErrors: string[] = [];
        if (groupKey.startsWith('invalid:')) {
          rowErrors.push(`Unidade não reconhecida: "${groupKey.slice(8)}"`);
        } else if (!resolvedUnitId) {
          rowErrors.push(
            'Unidade não identificada na planilha (informe o nome da unidade na aba/cabeçalho ou selecione uma unidade padrão)',
          );
        }

        parsed.push({
          rowKey: `${sheetName}_b${bIdx}_m${month}_${resolvedUnitId ?? groupKey}_${finalYear}`,
          sourceLabel:
            headerBlocks.length > 1
              ? `${sheetName} (Bloco ${bIdx + 1}) · ${MONTHS_PT[month - 1]?.short ?? month}`
              : `${sheetName} · Coluna ${MONTHS_PT[month - 1]?.short ?? month}`,
          layout: 'matrix',
          unitId: resolvedUnitId,
          unitLabel: unitName,
          year: finalYear,
          month,
          statusOverride: null,
          notes: '',
          indicators,
          matchedIndicatorCount: grp.rows.length,
          nonZeroCount,
          errors: rowErrors,
        });
      }
    }
  }

  return parsed;
}

export function parseImportWorkbook(params: {
  buffer: ArrayBuffer;
  fileName: string;
  defaultUnitId: OperationalUnitId | null;
  defaultYear: number;
  allowedYears: number[];
  allowedSections: IndicatorSection[];
  lockedUnitId: OperationalUnitId | null;
}): WorkbookParseResult {
  const {
    buffer,
    fileName,
    defaultUnitId,
    defaultYear,
    allowedYears,
    allowedSections,
    lockedUnitId,
  } = params;

  const wb = XLSX.read(buffer, { type: 'array' });
  const rows: ParsedImportRow[] = [];
  const detectedSheets: string[] = [];
  const warnings: string[] = [];
  const allowedYearSet = new Set(allowedYears);

  const candidateSheets = wb.SheetNames.filter((name) => !isIgnoredSheetName(name));
  const sheetsToRead = candidateSheets.length > 0 ? candidateSheets : wb.SheetNames;

  for (const sheetName of sheetsToRead) {
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;

    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
    if (!matrix || matrix.length < 2) continue;

    // Always detect 33x12 annual matrix layout first when month columns (Jan..Dez) are present
    let sheetRows = parseMatrixSheet({
      sheetName,
      matrix,
      defaultUnitId,
      defaultYear,
    });

    if (sheetRows.length === 0) {
      sheetRows = parseBatchSheet({
        sheetName,
        matrix,
        defaultUnitId,
        defaultYear,
      });
    }

    if (sheetRows.length > 0) {
      detectedSheets.push(sheetName);
      for (const r of sheetRows) {
        const finalErrors = [...r.errors];
        if (r.year && allowedYearSet.size > 0 && !allowedYearSet.has(r.year)) {
          finalErrors.push(
            `Ano ${r.year} fora do filtro selecionado (${allowedYears.join(', ')})`,
          );
        }
        if (lockedUnitId && r.unitId && r.unitId !== lockedUnitId) {
          finalErrors.push(
            `Unidade "${r.unitLabel}" não autorizada para seu usuário`,
          );
        }
        if (allowedSections.length === 0) {
          finalErrors.push('Usuário sem seção autorizada para lançamento');
        }
        rows.push({
          ...r,
          errors: finalErrors,
        });
      }
    }
  }

  if (rows.length === 0) {
    warnings.push(
      'Nenhuma competência compatível foi identificada. Utilize a Planilha Modelo (33×12 ou Lote) ou garanta colunas com Ano, Mês e códigos dos indicadores (01 a 33).',
    );
  }

  return { fileName, rows, detectedSheets, warnings };
}

export function buildReportKey(unitId: OperationalUnitId, year: number, month: number): string {
  return buildReportId(unitId, year, month);
}

function buildMatrixSheetTitle(unitName: string): string {
  const ascii = unitName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `Matriz_${ascii}`.slice(0, 31);
}

export type ImportTemplateLayout = 'both' | 'batch' | 'matrix';

export function downloadImportTemplateExcel(params: {
  unitIds: OperationalUnitId[];
  years: number[];
  allowedSections: IndicatorSection[];
  layout?: ImportTemplateLayout;
}): void {
  const { unitIds, years, allowedSections, layout = 'both' } = params;
  const targetYears = years.length > 0 ? years : [2026];
  const primaryYear = targetYears[targetYears.length - 1] ?? 2026;
  const wb = XLSX.utils.book_new();
  const allowedSet = new Set(allowedSections);

  if (layout === 'both' || layout === 'matrix') {
    // Sheet(s) 33x12: one matrix sheet per selected unit
    for (const unitId of unitIds) {
      const unitInfo = getOperationalUnitById(unitId);
      const matrixAoA: (string | number)[][] = [
        [`Unidade: ${unitInfo?.name ?? unitId}`, `Ano: ${primaryYear}`],
        ['Código', 'Seção', 'Indicador', ...MONTHS_PT.map((m) => m.short)],
      ];
      for (const ind of INDICATORS) {
        if (!allowedSet.has(ind.section)) continue;
        matrixAoA.push([
          ind.code,
          ind.section,
          ind.label,
          ...MONTHS_PT.map(() => ''),
        ]);
      }
      const wsMatrix = XLSX.utils.aoa_to_sheet(matrixAoA);
      const sheetTitle =
        unitIds.length === 1
          ? 'Modelo_Matriz_33x12'
          : buildMatrixSheetTitle(unitInfo?.shortName ?? unitInfo?.name ?? unitId);
      XLSX.utils.book_append_sheet(wb, wsMatrix, sheetTitle);
    }
  }

  const yearsLabel = targetYears.length === 1 ? String(targetYears[0]) : `${targetYears[0]}_${targetYears[targetYears.length - 1]}`;

  if (layout === 'both' || layout === 'batch') {
    // Batch Sheet: Lote Mensal (uma linha por competência e unidade)
    const batchRows: Record<string, string | number>[] = [];
    for (const year of targetYears) {
      for (const unitId of unitIds) {
        const unitInfo = getOperationalUnitById(unitId);
        for (const m of MONTHS_PT) {
          const row: Record<string, string | number> = {
            Unidade: unitInfo?.name ?? unitId,
            Ano: year,
            Mês: `${String(m.value).padStart(2, '0')} - ${m.label}`,
            Situação: 'Consolidado',
            Observações: '',
          };
          for (const ind of INDICATORS) {
            if (allowedSet.has(ind.section)) {
              row[`${ind.code} - ${ind.section} - ${ind.label}`] = '';
            }
          }
          batchRows.push(row);
        }
      }
    }
    const wsBatch = XLSX.utils.json_to_sheet(batchRows);
    XLSX.utils.book_append_sheet(wb, wsBatch, `Dados_${yearsLabel}`.slice(0, 31));
  }

  // Sheet final: Instruções
  const instructions = [
    { Tópico: '1. Abas aceitas', Orientação: `O sistema importa automaticamente tanto abas em Lote por Linhas ("Dados_${yearsLabel}" / "Lançamentos Mensais", uma linha por unidade/mês/ano) quanto abas Matriz 33×12 (indicadores 01 a 33 nas linhas e meses Jan–Dez nas colunas). Planilhas no formato anterior de 32, 33 ou 34 indicadores também são mapeadas automaticamente.` },
    { Tópico: '2. Identificação Unidade/Ano', Orientação: 'No modo "Todas as 9 unidades (detectar na planilha)", o sistema identifica cada unidade pela coluna "Unidade" (no lote em linhas) ou pelo cabeçalho/nome da aba (na matriz 33×12).' },
    { Tópico: '3. Nomes de Unidade', Orientação: 'Unidades aceitas: Chapecó, Concórdia, São Miguel do Oeste, Lages, Curitibanos, Joaçaba, Canoinhas, Caçador, Porto União.' },
    { Tópico: '4. Decimais (Hectares)', Orientação: 'Indicadores 24, 25 e 26 (Áreas em hectare) aceitam casas decimais (ex.: 12,50 ou 12.50).' },
    { Tópico: '5. Permissões por Seção', Orientação: 'Operadores restritos a seções específicas importam apenas os indicadores das suas seções autorizadas, preservando as demais seções.' },
  ];
  const wsHelp = XLSX.utils.json_to_sheet(instructions);
  XLSX.utils.book_append_sheet(wb, wsHelp, 'Instrucoes');

  const unitSlug = unitIds.length === 1 ? unitIds[0] : 'todas_unidades';
  const layoutSlug = layout === 'batch' ? 'Lote_' : layout === 'matrix' ? 'Matriz_' : '';
  XLSX.writeFile(wb, `SIGEA_Modelo_Importacao_${layoutSlug}${unitSlug}_${yearsLabel}.xlsx`);
}
