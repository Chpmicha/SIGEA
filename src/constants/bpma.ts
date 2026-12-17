import type {
  CommandScopeId,
  CompanyId,
  IndicatorDefinition,
  IndicatorKey,
  IndicatorMap,
  IndicatorSection,
  OperationalUnitId,
  RequestedUnitId,
} from '../types/bpma';

export const MASTER_ADMIN_EMAIL = '928954@pm.sc.gov.br';
export const PRODUCTION_APP_URL = 'https://sistemaestatistico.vercel.app';

export interface CompanyInfo {
  id: CompanyId;
  name: string;
  shortName: string;
  headquarters: string;
  unitIds: OperationalUnitId[];
}

export const COMPANIES: CompanyInfo[] = [
  {
    id: 'cia_1',
    name: '1ª Companhia (1ª CIA — Sede Chapecó)',
    shortName: '1ª CIA',
    headquarters: 'Chapecó',
    unitIds: ['chapeco', 'concordia', 'sao_miguel_do_oeste'],
  },
  {
    id: 'cia_2',
    name: '2ª Companhia (2ª CIA — Sede Lages)',
    shortName: '2ª CIA',
    headquarters: 'Lages',
    unitIds: ['lages', 'curitibanos', 'joacaba'],
  },
  {
    id: 'cia_3',
    name: '3ª Companhia (3ª CIA — Sede Canoinhas)',
    shortName: '3ª CIA',
    headquarters: 'Canoinhas',
    unitIds: ['canoinhas', 'cacador', 'porto_uniao'],
  },
];

export interface OperationalUnitInfo {
  id: OperationalUnitId;
  name: string;
  shortName: string;
  classification: string;
  companyId: CompanyId;
  companyLabel: string;
}

export const OPERATIONAL_UNITS: OperationalUnitInfo[] = [
  {
    id: 'chapeco',
    name: 'Chapecó',
    shortName: 'Chapecó',
    classification: 'Sede 2º BPMA / 1ª CIA',
    companyId: 'cia_1',
    companyLabel: '1ª CIA',
  },
  {
    id: 'concordia',
    name: 'Concórdia',
    shortName: 'Concórdia',
    classification: 'Grupamento',
    companyId: 'cia_1',
    companyLabel: '1ª CIA',
  },
  {
    id: 'sao_miguel_do_oeste',
    name: 'São Miguel do Oeste',
    shortName: 'S. M. Oeste',
    classification: 'Pelotão',
    companyId: 'cia_1',
    companyLabel: '1ª CIA',
  },
  {
    id: 'lages',
    name: 'Lages',
    shortName: 'Lages',
    classification: 'Sede 2ª CIA',
    companyId: 'cia_2',
    companyLabel: '2ª CIA',
  },
  {
    id: 'curitibanos',
    name: 'Curitibanos',
    shortName: 'Curitibanos',
    classification: 'Grupamento',
    companyId: 'cia_2',
    companyLabel: '2ª CIA',
  },
  {
    id: 'joacaba',
    name: 'Joaçaba',
    shortName: 'Joaçaba',
    classification: 'Pelotão',
    companyId: 'cia_2',
    companyLabel: '2ª CIA',
  },
  {
    id: 'canoinhas',
    name: 'Canoinhas',
    shortName: 'Canoinhas',
    classification: 'Sede 3ª CIA',
    companyId: 'cia_3',
    companyLabel: '3ª CIA',
  },
  {
    id: 'cacador',
    name: 'Caçador',
    shortName: 'Caçador',
    classification: 'Grupamento',
    companyId: 'cia_3',
    companyLabel: '3ª CIA',
  },
  {
    id: 'porto_uniao',
    name: 'Porto União',
    shortName: 'Porto União',
    classification: 'Grupamento',
    companyId: 'cia_3',
    companyLabel: '3ª CIA',
  },
];

export interface RegistrationUnitNode {
  id: RequestedUnitId;
  label: string;
  description: string;
  operationalUnitId: OperationalUnitId;
  companyId: CompanyId;
  defaultCommandScope: CommandScopeId;
}

export const REGISTRATION_UNITS: RegistrationUnitNode[] = [
  {
    id: 'chapeco_matriz',
    label: 'Chapecó — Unidade Sede do 2º BPMA (Matriz)',
    description: 'Comando do 2º BPMA (visualiza todo o Batalhão) ou P3 base Chapecó',
    operationalUnitId: 'chapeco',
    companyId: 'cia_1',
    defaultCommandScope: 'battalion',
  },
  {
    id: 'chapeco_1cia',
    label: 'Chapecó — Unidade Sede da 1ª CIA',
    description: 'Comando da 1ª CIA (Chapecó, Concórdia e São Miguel do Oeste) ou P3 base Chapecó',
    operationalUnitId: 'chapeco',
    companyId: 'cia_1',
    defaultCommandScope: 'cia_1',
  },
  {
    id: 'concordia',
    label: 'Concórdia — Grupamento (1ª CIA)',
    description: 'Grupamento pertencente à 1ª Cia vinculada ao 2º BPMA',
    operationalUnitId: 'concordia',
    companyId: 'cia_1',
    defaultCommandScope: 'unit_only',
  },
  {
    id: 'sao_miguel_do_oeste',
    label: 'São Miguel do Oeste — Pelotão (1ª CIA)',
    description: 'Pelotão pertencente à 1ª Cia vinculada ao 2º BPMA',
    operationalUnitId: 'sao_miguel_do_oeste',
    companyId: 'cia_1',
    defaultCommandScope: 'unit_only',
  },
  {
    id: 'lages',
    label: 'Lages — Unidade Sede da 2ª CIA',
    description: 'Sede da 2ª CIA (visualiza Lages, Curitibanos e Joaçaba)',
    operationalUnitId: 'lages',
    companyId: 'cia_2',
    defaultCommandScope: 'cia_2',
  },
  {
    id: 'curitibanos',
    label: 'Curitibanos — Grupamento (2ª CIA)',
    description: 'Grupamento pertencente à 2ª Cia de Lages',
    operationalUnitId: 'curitibanos',
    companyId: 'cia_2',
    defaultCommandScope: 'unit_only',
  },
  {
    id: 'joacaba',
    label: 'Joaçaba — Pelotão (2ª CIA)',
    description: 'Pelotão pertencente à 2ª Cia de Lages',
    operationalUnitId: 'joacaba',
    companyId: 'cia_2',
    defaultCommandScope: 'unit_only',
  },
  {
    id: 'canoinhas',
    label: 'Canoinhas — Unidade Sede da 3ª CIA',
    description: 'Sede da 3ª CIA (visualiza Canoinhas, Caçador e Porto União)',
    operationalUnitId: 'canoinhas',
    companyId: 'cia_3',
    defaultCommandScope: 'cia_3',
  },
  {
    id: 'cacador',
    label: 'Caçador — Grupamento (3ª CIA)',
    description: 'Grupamento pertencente à 3ª Cia do 2º BPMA',
    operationalUnitId: 'cacador',
    companyId: 'cia_3',
    defaultCommandScope: 'unit_only',
  },
  {
    id: 'porto_uniao',
    label: 'Porto União — Grupamento (3ª CIA)',
    description: 'Grupamento pertencente à 3ª Cia do 2º BPMA',
    operationalUnitId: 'porto_uniao',
    companyId: 'cia_3',
    defaultCommandScope: 'unit_only',
  },
];

export const COMMAND_SCOPE_LABELS: Record<CommandScopeId, string> = {
  none: 'Sem escopo definido',
  battalion: '2º BPMA Completo (Todas as 9 unidades)',
  cia_1: '1ª CIA (Chapecó, Concórdia, São Miguel do Oeste)',
  cia_2: '2ª CIA (Lages, Curitibanos, Joaçaba)',
  cia_3: '3ª CIA (Canoinhas, Caçador, Porto União)',
  unit_only: 'Unidade Local (Apenas própria unidade)',
};

export const RANKS = [
  'Cel PM',
  'Ten Cel PM',
  'Maj PM',
  'Cap PM',
  '1º Ten PM',
  '2º Ten PM',
  'Asp Of PM',
  'Subten PM',
  '1º Sgt PM',
  '2º Sgt PM',
  '3º Sgt PM',
  'Cb PM',
  'Sd PM',
  'Servidor Civil / PTTC',
];

export const MONTHS_PT = [
  { value: 1, short: 'Jan', label: 'Janeiro' },
  { value: 2, short: 'Fev', label: 'Fevereiro' },
  { value: 3, short: 'Mar', label: 'Março' },
  { value: 4, short: 'Abr', label: 'Abril' },
  { value: 5, short: 'Mai', label: 'Maio' },
  { value: 6, short: 'Jun', label: 'Junho' },
  { value: 7, short: 'Jul', label: 'Julho' },
  { value: 8, short: 'Ago', label: 'Agosto' },
  { value: 9, short: 'Set', label: 'Setembro' },
  { value: 10, short: 'Out', label: 'Outubro' },
  { value: 11, short: 'Nov', label: 'Novembro' },
  { value: 12, short: 'Dez', label: 'Dezembro' },
];

export const SECTIONS: { id: IndicatorSection; label: string; range: string }[] = [
  { id: 'P3', label: 'P3 — Operações e Policiamento', range: '01 a 07' },
  { id: 'FAUNA', label: 'FAUNA — Atendimento e Destinação', range: '08 a 13' },
  { id: 'SETEC', label: 'SETEC — Processos e Área Ambiental', range: '14 a 27' },
  { id: 'GEA', label: 'GEA — Educação Ambiental', range: '28 a 32' },
  { id: 'P1', label: 'P1 — Recursos Humanos', range: '33' },
];

export const INDICATORS: IndicatorDefinition[] = [
  { code: '01', key: 'ind_01', section: 'P3', label: 'OCORRÊNCIAS ATENDIDAS', unitLabel: 'un', isDecimal: false, aggregation: 'sum' },
  { code: '02', key: 'ind_02', section: 'P3', label: 'OCORRÊNCIAS PENDENTES DE ATENDIMENTO', unitLabel: 'un', isDecimal: false, aggregation: 'snapshot' },
  { code: '03', key: 'ind_03', section: 'P3', label: 'PROGRAMAÇÕES OPERACIONAIS', unitLabel: 'un', isDecimal: false, aggregation: 'sum' },
  { code: '04', key: 'ind_04', section: 'P3', label: 'ARMAS DE FOGO APREENDIDAS', unitLabel: 'un', isDecimal: false, aggregation: 'sum' },
  { code: '05', key: 'ind_05', section: 'P3', label: "BOA'S CONVERTIDO EM NIPA'S", unitLabel: 'un', isDecimal: false, aggregation: 'sum' },
  { code: '06', key: 'ind_06', section: 'P3', label: "BOA'S CONVERTIDOS EM TC'S", unitLabel: 'un', isDecimal: false, aggregation: 'sum' },
  { code: '07', key: 'ind_33', section: 'P3', label: 'BO - BOLETINS DE OCORRÊNCIAS', unitLabel: 'un', isDecimal: false, aggregation: 'sum' },

  { code: '08', key: 'ind_07', section: 'FAUNA', label: 'ANIMAIS RECEBIDOS (ENTREGA VOLUNTÁRIA)', unitLabel: 'un', isDecimal: false, aggregation: 'sum' },
  { code: '09', key: 'ind_08', section: 'FAUNA', label: 'ANIMAIS RESGATADOS PELA GUARNIÇÃO', unitLabel: 'un', isDecimal: false, aggregation: 'sum' },
  { code: '10', key: 'ind_34', section: 'FAUNA', label: 'ANIMAIS RESGATADOS PELA COMUNIDADE (ENTREGUES NO QUARTEL)', unitLabel: 'un', isDecimal: false, aggregation: 'sum' },
  { code: '11', key: 'ind_09', section: 'FAUNA', label: 'ANIMAIS SOLTOS', unitLabel: 'un', isDecimal: false, aggregation: 'sum' },
  { code: '12', key: 'ind_10', section: 'FAUNA', label: 'ANIMAIS ENCAMINHADOS AO HOSPITAL VETERINÁRIO', unitLabel: 'un', isDecimal: false, aggregation: 'sum' },
  { code: '13', key: 'ind_11', section: 'FAUNA', label: 'ANIMAIS ENCAMINHADOS AO CETAS', unitLabel: 'un', isDecimal: false, aggregation: 'sum' },

  { code: '14', key: 'ind_12', section: 'SETEC', label: 'ANIMAIS APREENDIDOS EM PROCESSOS ADMINISTRATIVOS', unitLabel: 'un', isDecimal: false, aggregation: 'sum' },
  { code: '15', key: 'ind_13', section: 'SETEC', label: 'ANIMAIS DEIXADOS COM FIEL DEPOSITÁRIO', unitLabel: 'un', isDecimal: false, aggregation: 'sum' },
  { code: '16', key: 'ind_14', section: 'SETEC', label: 'AIAS LAVRADOS', unitLabel: 'un', isDecimal: false, aggregation: 'sum' },
  { code: '17', key: 'ind_15', section: 'SETEC', label: 'TERMOS DE COMPROMISSO FIRMADOS', unitLabel: 'un', isDecimal: false, aggregation: 'sum' },
  { code: '18', key: 'ind_16', section: 'SETEC', label: 'TERMOS DE COMPROMISSO EM ANDAMENTO', unitLabel: 'un', isDecimal: false, aggregation: 'snapshot' },
  { code: '19', key: 'ind_17', section: 'SETEC', label: 'TERMOS DE COMPROMISSO FINALIZADOS', unitLabel: 'un', isDecimal: false, aggregation: 'sum' },
  { code: '20', key: 'ind_18', section: 'SETEC', label: 'AUDIÊNCIAS DE CONCILIAÇÃO REALIZADAS', unitLabel: 'un', isDecimal: false, aggregation: 'sum' },
  { code: '21', key: 'ind_19', section: 'SETEC', label: 'AUDIÊNCIAS DE CONCILIAÇÃO COM ACORDO', unitLabel: 'un', isDecimal: false, aggregation: 'sum' },
  { code: '22', key: 'ind_20', section: 'SETEC', label: 'AUDIÊNCIAS DE CONCILIAÇÃO SEM ACORDO', unitLabel: 'un', isDecimal: false, aggregation: 'sum' },
  { code: '23', key: 'ind_21', section: 'SETEC', label: 'AUDIÊNCIAS DE CONCILIAÇÃO DESIGNADAS E NÃO REALIZADAS', unitLabel: 'un', isDecimal: false, aggregation: 'sum' },
  { code: '24', key: 'ind_22', section: 'SETEC', label: 'ÁREA DEGRADADA EM HECTARE', unitLabel: 'ha', isDecimal: true, aggregation: 'sum' },
  { code: '25', key: 'ind_23', section: 'SETEC', label: 'ÁREA RECUPERADA EM HECTARE', unitLabel: 'ha', isDecimal: true, aggregation: 'sum' },
  { code: '26', key: 'ind_24', section: 'SETEC', label: 'ÁREA EM PROCESSO DE RECUPERAÇÃO EM HECTARE', unitLabel: 'ha', isDecimal: true, aggregation: 'snapshot' },
  { code: '27', key: 'ind_25', section: 'SETEC', label: 'NÚMERO DE DECISÕES ADMINISTRATIVAS DE PENALIDADE REALIZADAS', unitLabel: 'un', isDecimal: false, aggregation: 'sum' },

  { code: '28', key: 'ind_27', section: 'GEA', label: 'NÚMERO DE PALESTRAS REALIZADAS', unitLabel: 'un', isDecimal: false, aggregation: 'sum' },
  { code: '29', key: 'ind_28', section: 'GEA', label: 'NÚMERO DE PESSOAS ATENDIDAS', unitLabel: 'un', isDecimal: false, aggregation: 'sum' },
  { code: '30', key: 'ind_29', section: 'GEA', label: 'PROA KIDS', unitLabel: 'un', isDecimal: false, aggregation: 'sum' },
  { code: '31', key: 'ind_30', section: 'GEA', label: 'PROA ADOLESCENTES', unitLabel: 'un', isDecimal: false, aggregation: 'sum' },
  { code: '32', key: 'ind_31', section: 'GEA', label: 'PROA COMUNIDADE', unitLabel: 'un', isDecimal: false, aggregation: 'sum' },

  { code: '33', key: 'ind_32', section: 'P1', label: 'EFETIVO TOTAL', unitLabel: 'efetivo', isDecimal: false, aggregation: 'snapshot' },
];

export function createEmptyIndicatorMap(): IndicatorMap {
  const map = {} as IndicatorMap;
  for (const ind of INDICATORS) {
    map[ind.key] = 0;
  }
  return map;
}

export function getOperationalUnitById(id: OperationalUnitId | string): OperationalUnitInfo | undefined {
  return OPERATIONAL_UNITS.find((u) => u.id === id);
}

export function getRegistrationUnitById(id: RequestedUnitId | string): RegistrationUnitNode | undefined {
  return REGISTRATION_UNITS.find((u) => u.id === id);
}

export function getAllowedOperationalUnits(
  role: string,
  commandScopeId: CommandScopeId,
  operationalUnitId: OperationalUnitId | 'none',
): OperationalUnitInfo[] {
  if (role === 'master_admin' || commandScopeId === 'battalion') {
    return OPERATIONAL_UNITS;
  }
  if (commandScopeId === 'cia_1' || commandScopeId === 'cia_2' || commandScopeId === 'cia_3') {
    return OPERATIONAL_UNITS.filter((u) => u.companyId === commandScopeId);
  }
  if (operationalUnitId !== 'none') {
    return OPERATIONAL_UNITS.filter((u) => u.id === operationalUnitId);
  }
  return [];
}

export function buildReportId(unitId: OperationalUnitId, year: number, month: number): string {
  const paddedMonth = String(month).padStart(2, '0');
  return `${unitId}_${year}_${paddedMonth}`;
}

export const ALL_SECTIONS: IndicatorSection[] = ['P3', 'FAUNA', 'SETEC', 'GEA', 'P1'];

export function getEffectiveAllowedSections(
  role: string,
  allowedSections?: IndicatorSection[],
): IndicatorSection[] {
  if (role === 'master_admin') return ALL_SECTIONS;
  if (role !== 'p3') return [];
  if (!allowedSections || allowedSections.length === 0) return ALL_SECTIONS;
  return allowedSections;
}

export function formatSectionsSummary(sections?: IndicatorSection[]): string {
  if (!sections || sections.length === 0) return 'Nenhuma seção';
  if (sections.length === ALL_SECTIONS.length && ALL_SECTIONS.every((s) => sections.includes(s))) {
    return 'Todas as seções (P3, FAUNA, SETEC, GEA, P1)';
  }
  return sections.join(', ');
}

export function formatIndicatorValue(value: number, indicatorKey: IndicatorKey): string {
  const def = INDICATORS.find((i) => i.key === indicatorKey);
  if (def?.isDecimal) {
    return value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return Math.round(value).toLocaleString('pt-BR');
}

export const MIN_SYSTEM_YEAR = 2026;

export function getSystemYears(currentYear = new Date().getFullYear()): number[] {
  const endYear = Math.max(2030, currentYear + 2);
  const years: number[] = [];
  for (let y = MIN_SYSTEM_YEAR; y <= endYear; y++) {
    years.push(y);
  }
  return years;
}

export function getDefaultSystemYear(currentYear = new Date().getFullYear()): number {
  return Math.max(MIN_SYSTEM_YEAR, currentYear);
}

export function getSectionFillStatus(
  indicators?: IndicatorMap | null,
): Record<IndicatorSection, boolean> {
  const status: Record<IndicatorSection, boolean> = {
    P3: false,
    FAUNA: false,
    SETEC: false,
    GEA: false,
    P1: false,
  };
  if (!indicators) return status;

  for (const ind of INDICATORS) {
    if (Number(indicators[ind.key] ?? 0) > 0) {
      status[ind.section] = true;
    }
  }
  return status;
}

export function countFilledSections(indicators?: IndicatorMap | null): number {
  const status = getSectionFillStatus(indicators);
  return ALL_SECTIONS.filter((sec) => status[sec]).length;
}

export interface P3SphereStats {
  penalNipa: number;
  penalTc: number;
  penalTotal: number;
  atendidasNaoPenais: number;
  bo: number;
  demaisAtendidas: number;
  programacoesOperacionais: number;
  preventivaTotal: number;
  totalGeral: number;
}

export function computeP3SphereStats(vals: {
  ind01: number;
  ind03: number;
  ind05: number;
  ind06: number;
  ind33: number;
}): P3SphereStats {
  const penalNipa = Math.max(0, vals.ind05);
  const penalTc = Math.max(0, vals.ind06);
  const penalTotal = penalNipa + penalTc;
  const atendidasNaoPenais = Math.max(0, vals.ind01 - penalTotal);
  const bo = Math.max(0, vals.ind33);
  const demaisAtendidas = Math.max(0, atendidasNaoPenais - bo);
  const programacoesOperacionais = Math.max(0, vals.ind03);
  const preventivaTotal = programacoesOperacionais + atendidasNaoPenais;
  const totalGeral = penalTotal + preventivaTotal;

  return {
    penalNipa,
    penalTc,
    penalTotal,
    atendidasNaoPenais,
    bo,
    demaisAtendidas,
    programacoesOperacionais,
    preventivaTotal,
    totalGeral,
  };
}

export interface FaunaIntakeStats {
  entregaVoluntaria: number;   // 08 (ind_07)
  resgatadosGuarnicao: number; // 09 (ind_08)
  resgatadosComunidade: number;// 10 (ind_34)
  apreendidosAdm: number;      // 14 (ind_12 - antigo 13)
  totalEntradas: number;
}

export function computeFaunaIntakeStats(vals: {
  ind07: number;
  ind08: number;
  ind34: number;
  ind12: number;
}): FaunaIntakeStats {
  const entregaVoluntaria = Math.max(0, vals.ind07);
  const resgatadosGuarnicao = Math.max(0, vals.ind08);
  const resgatadosComunidade = Math.max(0, vals.ind34);
  const apreendidosAdm = Math.max(0, vals.ind12);
  const totalEntradas =
    entregaVoluntaria + resgatadosGuarnicao + resgatadosComunidade + apreendidosAdm;

  return {
    entregaVoluntaria,
    resgatadosGuarnicao,
    resgatadosComunidade,
    apreendidosAdm,
    totalEntradas,
  };
}
