export type RequestedUnitId =
  | 'chapeco_matriz'
  | 'chapeco_1cia'
  | 'concordia'
  | 'sao_miguel_do_oeste'
  | 'lages'
  | 'curitibanos'
  | 'joacaba'
  | 'canoinhas'
  | 'cacador'
  | 'porto_uniao';

export type OperationalUnitId =
  | 'chapeco'
  | 'concordia'
  | 'sao_miguel_do_oeste'
  | 'lages'
  | 'curitibanos'
  | 'joacaba'
  | 'canoinhas'
  | 'cacador'
  | 'porto_uniao';

export type CompanyId = 'cia_1' | 'cia_2' | 'cia_3';

export type CommandScopeId =
  | 'none'
  | 'battalion'
  | 'cia_1'
  | 'cia_2'
  | 'cia_3'
  | 'unit_only';

export type RequestedRole = 'p3' | 'commander';
export type UserRole = 'pending' | 'p3' | 'commander' | 'master_admin';
export type UserStatus = 'pending' | 'approved' | 'rejected';

export type IndicatorSection = 'P3' | 'FAUNA' | 'SETEC' | 'GEA' | 'P1';

export type IndicatorKey =
  | 'ind_01' | 'ind_02' | 'ind_03' | 'ind_04' | 'ind_05' | 'ind_06'
  | 'ind_07' | 'ind_08' | 'ind_09' | 'ind_10' | 'ind_11' | 'ind_12'
  | 'ind_13' | 'ind_14' | 'ind_15' | 'ind_16' | 'ind_17' | 'ind_18'
  | 'ind_19' | 'ind_20' | 'ind_21' | 'ind_22' | 'ind_23' | 'ind_24'
  | 'ind_25' | 'ind_27' | 'ind_28' | 'ind_29' | 'ind_30'
  | 'ind_31' | 'ind_32' | 'ind_33' | 'ind_34';

export type IndicatorMap = Record<IndicatorKey, number>;

export interface IndicatorDefinition {
  code: string;
  key: IndicatorKey;
  section: IndicatorSection;
  label: string;
  unitLabel: string;
  isDecimal: boolean;
  aggregation: 'sum' | 'snapshot';
}

export interface UserProfile {
  uid: string;
  fullName: string;
  rank: string;
  email: string;
  requestedUnitId: RequestedUnitId;
  operationalUnitId: OperationalUnitId | 'none';
  commandScopeId: CommandScopeId;
  requestedRole: RequestedRole;
  requestedSections?: IndicatorSection[];
  allowedSections?: IndicatorSection[];
  role: UserRole;
  status: UserStatus;
  rejectionReason?: string;
  reviewedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ReportStatus = 'draft' | 'submitted';

export interface MonthlyReport {
  reportId: string;
  unitId: OperationalUnitId;
  companyId: CompanyId;
  year: number;
  month: number;
  status: ReportStatus;
  notes: string;
  indicators: IndicatorMap;
  updatedByUid: string;
  updatedByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AuditAction =
  | 'user_approved'
  | 'user_rejected'
  | 'user_updated'
  | 'report_saved'
  | 'report_submitted'
  | 'backup_exported'
  | 'backup_restored'
  | 'notification_sent';

export interface AuditLog {
  id?: string;
  actorUid: string;
  actorName: string;
  action: AuditAction;
  targetId: string;
  summary: string;
  createdAt?: unknown;
}

export type NotificationPhase = 'reminder_day1' | 'overdue_after5';

export interface NotificationDispatch {
  dispatchId: string;
  year: number;
  month: number;
  phase: NotificationPhase;
  sentCount: number;
  failedCount: number;
  recipientEmails: string[];
  ccEmails: string[];
  sentByUid: string;
  sentByEmail: string;
  sentByName: string;
  sentAt?: unknown;
}
