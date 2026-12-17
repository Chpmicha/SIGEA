import {
  collection,
  deleteField,
  doc,
  getDocs,
  serverTimestamp,
  writeBatch,
  type WriteBatch,
} from 'firebase/firestore';
import {
  ALL_SECTIONS,
  buildReportId,
  getOperationalUnitById,
  getRegistrationUnitById,
} from '../constants/bpma';
import type {
  CommandScopeId,
  IndicatorMap,
  IndicatorSection,
  MonthlyReport,
  OperationalUnitId,
  ReportStatus,
  RequestedRole,
  RequestedUnitId,
  UserProfile,
  UserRole,
  UserStatus,
} from '../types/bpma';
import { recordAuditLog, sanitizeIndicators } from './bpmaService';
import { db, handleFirestoreError, OperationType } from './firebase';

export const BACKUP_FORMAT = 'SIGEA_2BPMA_BACKUP' as const;
export const BACKUP_SCHEMA_VERSION = 1;

export type RestoreMode = 'merge' | 'replace';

export interface SerializedAdminRecord {
  uid: string;
  email: string;
  createdAt?: string | null;
}

export interface SerializedUserProfile {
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
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface SerializedMonthlyReport {
  reportId: string;
  unitId: OperationalUnitId;
  companyId: 'cia_1' | 'cia_2' | 'cia_3';
  year: number;
  month: number;
  status: ReportStatus;
  notes: string;
  indicators: IndicatorMap;
  updatedByUid: string;
  updatedByName: string;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface BpmaDatabaseBackup {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  exportedBy: {
    uid: string;
    email: string;
    name: string;
  };
  counts: {
    monthlyReports: number;
    users: number;
    admins: number;
  };
  collections: {
    monthlyReports: SerializedMonthlyReport[];
    users: SerializedUserProfile[];
    admins: SerializedAdminRecord[];
  };
}

export interface ParsedBackupPreview {
  fileName: string;
  backup: BpmaDatabaseBackup;
  warnings: string[];
  yearsCovered: number[];
  unitsCovered: OperationalUnitId[];
  skippedReports: number;
  skippedUsers: number;
}

export interface RestoreExecutionResult {
  mode: RestoreMode;
  reportsCreated: number;
  reportsUpdated: number;
  reportsDeleted: number;
  usersCreated: number;
  usersUpdated: number;
  usersDeleted: number;
  adminsCreated: number;
  adminsDeleted: number;
  protectedSelfSkipped: boolean;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const VALID_OPERATIONAL_UNITS = new Set<OperationalUnitId>([
  'chapeco',
  'concordia',
  'sao_miguel_do_oeste',
  'lages',
  'curitibanos',
  'joacaba',
  'canoinhas',
  'cacador',
  'porto_uniao',
]);
const VALID_COMMAND_SCOPES = new Set<CommandScopeId>([
  'none',
  'battalion',
  'cia_1',
  'cia_2',
  'cia_3',
  'unit_only',
]);
const VALID_ROLES = new Set<UserRole>(['pending', 'p3', 'commander', 'master_admin']);
const VALID_STATUSES = new Set<UserStatus>(['pending', 'approved', 'rejected']);

function toIsoTimestamp(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    const obj = value as { toDate?: () => Date; seconds?: number };
    if (typeof obj.toDate === 'function') {
      try {
        return obj.toDate().toISOString();
      } catch {
        return null;
      }
    }
    if (typeof obj.seconds === 'number') {
      return new Date(obj.seconds * 1000).toISOString();
    }
  }
  return null;
}

function clampString(value: unknown, maxLen: number): string {
  return String(value ?? '').trim().slice(0, maxLen);
}

function sanitizeSectionArray(raw: unknown): IndicatorSection[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const set = new Set<IndicatorSection>();
  for (const item of raw) {
    if (typeof item === 'string' && ALL_SECTIONS.includes(item as IndicatorSection)) {
      set.add(item as IndicatorSection);
    }
  }
  return ALL_SECTIONS.filter((s) => set.has(s));
}

export async function fetchDatabaseStats(): Promise<{
  monthlyReports: number;
  users: number;
  admins: number;
}> {
  try {
    const [reportsSnap, usersSnap, adminsSnap] = await Promise.all([
      getDocs(collection(db, 'monthlyReports')),
      getDocs(collection(db, 'users')),
      getDocs(collection(db, 'admins')),
    ]);
    return {
      monthlyReports: reportsSnap.size,
      users: usersSnap.size,
      admins: adminsSnap.size,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'monthlyReports');
  }
}

export async function exportFullBackup(adminProfile: UserProfile): Promise<{
  backup: BpmaDatabaseBackup;
  fileName: string;
}> {
  let reportsSnap;
  let usersSnap;
  let adminsSnap;

  try {
    reportsSnap = await getDocs(collection(db, 'monthlyReports'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'monthlyReports');
  }
  try {
    usersSnap = await getDocs(collection(db, 'users'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
  try {
    adminsSnap = await getDocs(collection(db, 'admins'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admins');
  }

  const monthlyReports: SerializedMonthlyReport[] = reportsSnap.docs
    .map((d) => {
      const r = d.data() as MonthlyReport;
      const unitInfo = getOperationalUnitById(r.unitId);
      const companyId = unitInfo?.companyId ?? r.companyId;
      return {
        reportId: r.reportId || d.id,
        unitId: r.unitId,
        companyId,
        year: Number(r.year),
        month: Number(r.month),
        status: (r.status === 'draft' ? 'draft' : 'submitted') as ReportStatus,
        notes: String(r.notes ?? ''),
        indicators: sanitizeIndicators(r.indicators ?? {}),
        updatedByUid: String(r.updatedByUid ?? adminProfile.uid),
        updatedByName: String(r.updatedByName ?? `${adminProfile.rank} ${adminProfile.fullName}`),
        createdAt: toIsoTimestamp(r.createdAt),
        updatedAt: toIsoTimestamp(r.updatedAt),
      };
    })
    .sort((a, b) => a.year - b.year || a.month - b.month || a.unitId.localeCompare(b.unitId));

  const users: SerializedUserProfile[] = usersSnap.docs
    .map((d) => {
      const u = d.data() as UserProfile;
      const serialized: SerializedUserProfile = {
        uid: u.uid || d.id,
        fullName: String(u.fullName ?? ''),
        rank: String(u.rank ?? ''),
        email: String(u.email ?? ''),
        requestedUnitId: u.requestedUnitId,
        operationalUnitId: u.operationalUnitId,
        commandScopeId: u.commandScopeId,
        requestedRole: u.requestedRole,
        role: u.role,
        status: u.status,
        createdAt: toIsoTimestamp(u.createdAt),
        updatedAt: toIsoTimestamp(u.updatedAt),
      };
      if (Array.isArray(u.requestedSections)) {
        serialized.requestedSections = sanitizeSectionArray(u.requestedSections);
      }
      if (Array.isArray(u.allowedSections)) {
        serialized.allowedSections = sanitizeSectionArray(u.allowedSections);
      }
      if (typeof u.rejectionReason === 'string') {
        serialized.rejectionReason = u.rejectionReason;
      }
      if (typeof u.reviewedBy === 'string') {
        serialized.reviewedBy = u.reviewedBy;
      }
      return serialized;
    })
    .sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt-BR'));

  const admins: SerializedAdminRecord[] = adminsSnap.docs
    .map((d) => {
      const data = d.data() as { uid?: string; email?: string; createdAt?: unknown };
      return {
        uid: String(data.uid ?? d.id),
        email: String(data.email ?? ''),
        createdAt: toIsoTimestamp(data.createdAt),
      };
    })
    .sort((a, b) => a.email.localeCompare(b.email));

  const exportedAt = new Date().toISOString();
  const backup: BpmaDatabaseBackup = {
    format: BACKUP_FORMAT,
    version: BACKUP_SCHEMA_VERSION,
    exportedAt,
    exportedBy: {
      uid: adminProfile.uid,
      email: adminProfile.email,
      name: `${adminProfile.rank} ${adminProfile.fullName}`,
    },
    counts: {
      monthlyReports: monthlyReports.length,
      users: users.length,
      admins: admins.length,
    },
    collections: {
      monthlyReports,
      users,
      admins,
    },
  };

  const stamp = exportedAt.slice(0, 16).replace('T', '_').replace(':', '');
  const fileName = `SIGEA_2BPMA_Backup_${stamp}.json`;

  const json = JSON.stringify(backup, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  try {
    await recordAuditLog({
      actorUid: adminProfile.uid,
      actorName: `${adminProfile.rank} ${adminProfile.fullName}`,
      action: 'backup_exported',
      targetId: 'backup_full',
      summary: `Backup completo exportado: ${monthlyReports.length} relatório(s), ${users.length} usuário(s) e ${admins.length} administrador(es).`,
    });
  } catch (err) {
    console.warn('Falha ao gravar trilha de auditoria do backup:', err);
  }

  return { backup, fileName };
}

export function parseAndValidateBackupJson(
  rawText: string,
  fileName: string,
): ParsedBackupPreview {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('O arquivo selecionado não é um JSON válido.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Estrutura de arquivo inválida.');
  }

  const root = parsed as Record<string, unknown>;
  if (root.format !== BACKUP_FORMAT) {
    throw new Error(
      'Formato incompatível. Selecione um arquivo de backup gerado pelo próprio SIGEA · 2º BPMA (.json).',
    );
  }

  if (!root.collections || typeof root.collections !== 'object') {
    throw new Error('O arquivo não possui a seção de coleções do banco de dados.');
  }

  const cols = root.collections as Record<string, unknown>;
  if (!Array.isArray(cols.monthlyReports) || !Array.isArray(cols.users)) {
    throw new Error('O arquivo de backup está incompleto (coleções principais ausentes).');
  }

  const warnings: string[] = [];
  const reportMap = new Map<string, SerializedMonthlyReport>();
  let skippedReports = 0;

  for (const item of cols.monthlyReports) {
    if (!item || typeof item !== 'object') {
      skippedReports++;
      continue;
    }
    const r = item as Record<string, unknown>;
    const unitId = r.unitId as OperationalUnitId;
    const unitInfo = VALID_OPERATIONAL_UNITS.has(unitId) ? getOperationalUnitById(unitId) : undefined;
    const year = Number(r.year);
    const month = Number(r.month);
    if (
      !unitInfo ||
      !Number.isInteger(year) ||
      year < 2020 ||
      year > 2100 ||
      !Number.isInteger(month) ||
      month < 1 ||
      month > 12
    ) {
      skippedReports++;
      continue;
    }

    const reportId = buildReportId(unitId, year, month);
    const rawIndicators =
      r.indicators && typeof r.indicators === 'object'
        ? (r.indicators as Partial<IndicatorMap>)
        : {};

    reportMap.set(reportId, {
      reportId,
      unitId,
      companyId: unitInfo.companyId,
      year,
      month,
      status: r.status === 'draft' ? 'draft' : 'submitted',
      notes: clampString(r.notes, 1000),
      indicators: sanitizeIndicators(rawIndicators),
      updatedByUid: clampString(r.updatedByUid || 'backup', 128) || 'backup',
      updatedByName: clampString(r.updatedByName || 'Restauração Backup', 120) || 'Restauração Backup',
      createdAt: typeof r.createdAt === 'string' ? r.createdAt : null,
      updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : null,
    });
  }

  const userMap = new Map<string, SerializedUserProfile>();
  let skippedUsers = 0;

  for (const item of cols.users) {
    if (!item || typeof item !== 'object') {
      skippedUsers++;
      continue;
    }
    const u = item as Record<string, unknown>;
    const uid = clampString(u.uid, 128);
    const fullName = clampString(u.fullName, 120);
    const rank = clampString(u.rank, 60);
    const email = clampString(u.email, 160);
    const requestedUnitId = String(u.requestedUnitId ?? '') as RequestedUnitId;
    const operationalUnitId = String(u.operationalUnitId ?? '') as OperationalUnitId | 'none';
    const commandScopeId = String(u.commandScopeId ?? '') as CommandScopeId;
    const requestedRole = String(u.requestedRole ?? '') as RequestedRole;
    const role = String(u.role ?? '') as UserRole;
    const status = String(u.status ?? '') as UserStatus;

    const validReqUnit = Boolean(getRegistrationUnitById(requestedUnitId));
    const validOpUnit =
      operationalUnitId === 'none' || VALID_OPERATIONAL_UNITS.has(operationalUnitId);

    if (
      !uid ||
      !VALID_ID_REGEX.test(uid) ||
      fullName.length < 3 ||
      rank.length < 2 ||
      email.length < 5 ||
      !validReqUnit ||
      !validOpUnit ||
      !VALID_COMMAND_SCOPES.has(commandScopeId) ||
      (requestedRole !== 'p3' && requestedRole !== 'commander') ||
      !VALID_ROLES.has(role) ||
      !VALID_STATUSES.has(status)
    ) {
      skippedUsers++;
      continue;
    }

    const cleanUser: SerializedUserProfile = {
      uid,
      fullName,
      rank,
      email,
      requestedUnitId,
      operationalUnitId,
      commandScopeId,
      requestedRole,
      role,
      status,
      createdAt: typeof u.createdAt === 'string' ? u.createdAt : null,
      updatedAt: typeof u.updatedAt === 'string' ? u.updatedAt : null,
    };

    const reqSecs = sanitizeSectionArray(u.requestedSections);
    if (reqSecs) cleanUser.requestedSections = reqSecs;
    const allowSecs = sanitizeSectionArray(u.allowedSections);
    if (allowSecs) cleanUser.allowedSections = allowSecs;
    if (typeof u.rejectionReason === 'string') {
      cleanUser.rejectionReason = u.rejectionReason.slice(0, 300);
    }
    if (typeof u.reviewedBy === 'string' && u.reviewedBy.trim().length > 0) {
      cleanUser.reviewedBy = u.reviewedBy.trim().slice(0, 128);
    }

    userMap.set(uid, cleanUser);
  }

  const adminMap = new Map<string, SerializedAdminRecord>();
  if (Array.isArray(cols.admins)) {
    for (const item of cols.admins) {
      if (!item || typeof item !== 'object') continue;
      const a = item as Record<string, unknown>;
      const uid = clampString(a.uid, 128);
      const email = clampString(a.email, 160);
      if (!uid || !VALID_ID_REGEX.test(uid) || email.length < 5) continue;
      adminMap.set(uid, {
        uid,
        email,
        createdAt: typeof a.createdAt === 'string' ? a.createdAt : null,
      });
    }
  }

  // Ensure every master_admin user in the backup also has an admin record
  for (const u of userMap.values()) {
    if (u.role === 'master_admin' && !adminMap.has(u.uid)) {
      adminMap.set(u.uid, { uid: u.uid, email: u.email });
    }
  }

  const monthlyReports = Array.from(reportMap.values());
  const users = Array.from(userMap.values());
  const admins = Array.from(adminMap.values());

  if (monthlyReports.length === 0 && users.length === 0) {
    throw new Error('O arquivo de backup não contém nenhum relatório ou usuário válido para restaurar.');
  }

  if (skippedReports > 0) {
    warnings.push(`${skippedReports} relatório(s) do arquivo foram ignorados por inconsistência de formato.`);
  }
  if (skippedUsers > 0) {
    warnings.push(`${skippedUsers} usuário(s) do arquivo foram ignorados por inconsistência de formato.`);
  }

  const yearsCovered = Array.from(new Set(monthlyReports.map((r) => r.year))).sort((a, b) => a - b);
  const unitsCovered = Array.from(new Set(monthlyReports.map((r) => r.unitId)));

  const exportedByObj =
    root.exportedBy && typeof root.exportedBy === 'object'
      ? (root.exportedBy as Record<string, unknown>)
      : {};

  const backup: BpmaDatabaseBackup = {
    format: BACKUP_FORMAT,
    version: Number(root.version ?? BACKUP_SCHEMA_VERSION),
    exportedAt:
      typeof root.exportedAt === 'string' ? root.exportedAt : new Date().toISOString(),
    exportedBy: {
      uid: String(exportedByObj.uid ?? ''),
      email: String(exportedByObj.email ?? ''),
      name: String(exportedByObj.name ?? 'Administrador Master'),
    },
    counts: {
      monthlyReports: monthlyReports.length,
      users: users.length,
      admins: admins.length,
    },
    collections: {
      monthlyReports,
      users,
      admins,
    },
  };

  return {
    fileName,
    backup,
    warnings,
    yearsCovered,
    unitsCovered,
    skippedReports,
    skippedUsers,
  };
}

export async function restoreDatabaseBackup(params: {
  adminProfile: UserProfile;
  backup: BpmaDatabaseBackup;
  mode: RestoreMode;
  onProgress?: (done: number, total: number) => void;
}): Promise<RestoreExecutionResult> {
  const { adminProfile, backup, mode, onProgress } = params;
  const actorDisplay = clampString(`${adminProfile.rank} ${adminProfile.fullName}`, 120);

  let currentReportsSnap;
  let currentUsersSnap;
  let currentAdminsSnap;

  try {
    [currentReportsSnap, currentUsersSnap, currentAdminsSnap] = await Promise.all([
      getDocs(collection(db, 'monthlyReports')),
      getDocs(collection(db, 'users')),
      getDocs(collection(db, 'admins')),
    ]);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'monthlyReports');
  }

  const currentReportIds = new Set(currentReportsSnap.docs.map((d) => d.id));
  const currentUsersByUid = new Map<string, UserProfile>();
  for (const d of currentUsersSnap.docs) {
    currentUsersByUid.set(d.id, d.data() as UserProfile);
  }
  const currentAdminUids = new Set(currentAdminsSnap.docs.map((d) => d.id));

  const ops: ((batch: WriteBatch) => void)[] = [];
  const result: RestoreExecutionResult = {
    mode,
    reportsCreated: 0,
    reportsUpdated: 0,
    reportsDeleted: 0,
    usersCreated: 0,
    usersUpdated: 0,
    usersDeleted: 0,
    adminsCreated: 0,
    adminsDeleted: 0,
    protectedSelfSkipped: false,
  };

  const backupReportIds = new Set<string>();
  for (const rep of backup.collections.monthlyReports) {
    backupReportIds.add(rep.reportId);
    const ref = doc(db, 'monthlyReports', rep.reportId);
    if (currentReportIds.has(rep.reportId)) {
      result.reportsUpdated++;
      ops.push((batch) => {
        batch.update(ref, {
          status: rep.status,
          notes: rep.notes,
          indicators: rep.indicators,
          updatedByUid: adminProfile.uid,
          updatedByName: actorDisplay,
          updatedAt: serverTimestamp(),
        });
      });
    } else {
      result.reportsCreated++;
      ops.push((batch) => {
        batch.set(ref, {
          reportId: rep.reportId,
          unitId: rep.unitId,
          companyId: rep.companyId,
          year: rep.year,
          month: rep.month,
          status: rep.status,
          notes: rep.notes,
          indicators: rep.indicators,
          updatedByUid: adminProfile.uid,
          updatedByName: actorDisplay,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    }
  }

  if (mode === 'replace') {
    for (const existingId of currentReportIds) {
      if (!backupReportIds.has(existingId)) {
        result.reportsDeleted++;
        const ref = doc(db, 'monthlyReports', existingId);
        ops.push((batch) => {
          batch.delete(ref);
        });
      }
    }
  }

  const backupUserUids = new Set<string>();
  for (const u of backup.collections.users) {
    backupUserUids.add(u.uid);
    if (u.uid === adminProfile.uid) {
      // Never overwrite or downgrade the currently active Master Admin session
      result.protectedSelfSkipped = true;
      continue;
    }

    const ref = doc(db, 'users', u.uid);
    const existingUser = currentUsersByUid.get(u.uid);

    if (existingUser) {
      result.usersUpdated++;
      ops.push((batch) => {
        batch.update(ref, {
          uid: existingUser.uid,
          fullName: u.fullName,
          rank: u.rank,
          // Preserve immutable email to satisfy Firestore rule incoming().email == existing().email
          email: existingUser.email,
          requestedUnitId: u.requestedUnitId,
          operationalUnitId: u.operationalUnitId,
          commandScopeId: u.commandScopeId,
          requestedRole: u.requestedRole,
          requestedSections: u.requestedSections ?? deleteField(),
          allowedSections: u.allowedSections ?? deleteField(),
          role: u.role,
          status: u.status,
          rejectionReason: u.rejectionReason !== undefined ? u.rejectionReason : deleteField(),
          reviewedBy: u.reviewedBy !== undefined ? u.reviewedBy : deleteField(),
          updatedAt: serverTimestamp(),
        });
      });
    } else {
      result.usersCreated++;
      const payload: Record<string, unknown> = {
        uid: u.uid,
        fullName: u.fullName,
        rank: u.rank,
        email: u.email,
        requestedUnitId: u.requestedUnitId,
        operationalUnitId: u.operationalUnitId,
        commandScopeId: u.commandScopeId,
        requestedRole: u.requestedRole,
        role: u.role,
        status: u.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (u.requestedSections) payload.requestedSections = u.requestedSections;
      if (u.allowedSections) payload.allowedSections = u.allowedSections;
      if (u.rejectionReason !== undefined) payload.rejectionReason = u.rejectionReason;
      if (u.reviewedBy !== undefined) payload.reviewedBy = u.reviewedBy;

      ops.push((batch) => {
        batch.set(ref, payload);
      });
    }
  }

  if (mode === 'replace') {
    for (const existingUid of currentUsersByUid.keys()) {
      if (!backupUserUids.has(existingUid) && existingUid !== adminProfile.uid) {
        result.usersDeleted++;
        const ref = doc(db, 'users', existingUid);
        ops.push((batch) => {
          batch.delete(ref);
        });
      }
    }
  }

  const backupAdminUids = new Set<string>();
  for (const adm of backup.collections.admins) {
    backupAdminUids.add(adm.uid);
    // Admins collection disallows update; only create missing records
    if (!currentAdminUids.has(adm.uid)) {
      result.adminsCreated++;
      const ref = doc(db, 'admins', adm.uid);
      ops.push((batch) => {
        batch.set(ref, {
          uid: adm.uid,
          email: adm.email,
          createdAt: serverTimestamp(),
        });
      });
    }
  }

  if (mode === 'replace') {
    for (const existingAdminUid of currentAdminUids) {
      if (!backupAdminUids.has(existingAdminUid) && existingAdminUid !== adminProfile.uid) {
        result.adminsDeleted++;
        const ref = doc(db, 'admins', existingAdminUid);
        ops.push((batch) => {
          batch.delete(ref);
        });
      }
    }
  }

  const CHUNK_SIZE = 400;
  const totalOps = ops.length;
  onProgress?.(0, totalOps);

  try {
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const slice = ops.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const fn of slice) {
        fn(batch);
      }
      await batch.commit();
      onProgress?.(Math.min(i + slice.length, totalOps), totalOps);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'monthlyReports');
  }

  try {
    await recordAuditLog({
      actorUid: adminProfile.uid,
      actorName: actorDisplay,
      action: 'backup_restored',
      targetId: mode === 'replace' ? 'restore_replace' : 'restore_merge',
      summary: `Restauração (${mode === 'replace' ? 'Substituição completa' : 'Mescla'}): ${result.reportsCreated} rel. criados, ${result.reportsUpdated} atualiz., ${result.reportsDeleted} remov.; ${result.usersCreated} usuár. criados, ${result.usersUpdated} atualiz., ${result.usersDeleted} remov.`,
    });
  } catch (err) {
    console.warn('Falha ao gravar trilha de auditoria da restauração:', err);
  }

  return result;
}
