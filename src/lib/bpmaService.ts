import type { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  ALL_SECTIONS,
  buildReportId,
  createEmptyIndicatorMap,
  formatSectionsSummary,
  getEffectiveAllowedSections,
  getOperationalUnitById,
  INDICATORS,
  MASTER_ADMIN_EMAIL,
} from '../constants/bpma';
import type {
  AuditAction,
  AuditLog,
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
} from '../types/bpma';
import { db, handleFirestoreError, OperationType } from './firebase';

function clampString(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function sanitizeIndicators(raw: Partial<IndicatorMap>): IndicatorMap {
  const clean = createEmptyIndicatorMap();
  for (const ind of INDICATORS) {
    const num = Number(raw[ind.key] ?? 0);
    if (!Number.isFinite(num) || num < 0) {
      clean[ind.key] = 0;
    } else if (ind.isDecimal) {
      clean[ind.key] = Math.round(num * 100) / 100;
    } else {
      clean[ind.key] = Math.round(num);
    }
  }
  return clean;
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return snap.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      onData(snap.exists() ? (snap.data() as UserProfile) : null);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    },
  );
}

function sanitizeSections(sections?: IndicatorSection[]): IndicatorSection[] {
  if (!sections || sections.length === 0) return [];
  const unique = new Set<IndicatorSection>();
  for (const s of sections) {
    if (ALL_SECTIONS.includes(s)) unique.add(s);
  }
  return ALL_SECTIONS.filter((s) => unique.has(s));
}

export async function ensureMasterAdminProfile(user: User): Promise<UserProfile | null> {
  if (
    !user.email ||
    user.email.toLowerCase() !== MASTER_ADMIN_EMAIL.toLowerCase() ||
    !user.emailVerified
  ) {
    return fetchUserProfile(user.uid);
  }

  const existing = await fetchUserProfile(user.uid);
  if (existing) {
    if (existing.rank === 'Oficial Adm') {
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          rank: 'Adm Master',
          updatedAt: serverTimestamp(),
        });
        return {
          ...existing,
          rank: 'Adm Master',
          updatedAt: new Date(),
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
      }
    }
    return existing;
  }

  const path = `users/${user.uid}`;
  const payload = {
    uid: user.uid,
    fullName: clampString(user.displayName || 'Administrador Master 2º BPMA', 120),
    rank: 'Adm Master',
    email: clampString(user.email, 160),
    requestedUnitId: 'chapeco_matriz' as RequestedUnitId,
    operationalUnitId: 'chapeco' as OperationalUnitId,
    commandScopeId: 'battalion' as CommandScopeId,
    requestedRole: 'commander' as RequestedRole,
    requestedSections: [...ALL_SECTIONS],
    allowedSections: [...ALL_SECTIONS],
    role: 'master_admin' as UserRole,
    status: 'approved' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', user.uid), payload);
    return {
      ...payload,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createPendingUserProfile(params: {
  user: User;
  fullName: string;
  rank: string;
  email?: string;
  requestedUnitId: RequestedUnitId;
  requestedRole: RequestedRole;
  requestedSections?: IndicatorSection[];
}): Promise<void> {
  const { user, fullName, rank, email, requestedUnitId, requestedRole, requestedSections } = params;
  const path = `users/${user.uid}`;

  const safeName = clampString(fullName, 120);
  const safeRank = clampString(rank, 60);
  const resolvedEmail =
    email?.trim() ||
    user.email ||
    user.providerData?.find((p) => p.email)?.email ||
    '';
  const safeEmail = clampString(resolvedEmail, 160);
  const cleanRequestedSections =
    requestedRole === 'p3' ? sanitizeSections(requestedSections) : [];

  if (safeName.length < 3) {
    throw new Error('O nome completo deve ter ao menos 3 caracteres.');
  }
  if (safeRank.length < 2) {
    throw new Error('Informe o posto ou graduação.');
  }
  if (safeEmail.length < 5 || !safeEmail.includes('@')) {
    throw new Error('Informe um e-mail funcional válido (mínimo 5 caracteres) para concluir o cadastro.');
  }
  if (requestedRole === 'p3' && cleanRequestedSections.length === 0) {
    throw new Error('Selecione ao menos uma seção para inserção de dados.');
  }

  const payload = {
    uid: user.uid,
    fullName: safeName,
    rank: safeRank,
    email: safeEmail,
    requestedUnitId,
    operationalUnitId: 'none',
    commandScopeId: 'none',
    requestedRole,
    requestedSections: cleanRequestedSections,
    allowedSections: [] as IndicatorSection[],
    role: 'pending',
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', user.uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeAllUsers(onData: (users: UserProfile[]) => void): Unsubscribe {
  const path = 'users';
  const q = query(collection(db, 'users'), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => d.data() as UserProfile);
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function recordAuditLog(params: {
  actorUid: string;
  actorName: string;
  action: AuditAction;
  targetId: string;
  summary: string;
}): Promise<void> {
  const path = 'auditLogs';
  try {
    await addDoc(collection(db, 'auditLogs'), {
      actorUid: params.actorUid,
      actorName: clampString(params.actorName, 120),
      action: params.action,
      targetId: clampString(params.targetId, 128),
      summary: clampString(params.summary, 300),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function approveUserAccount(params: {
  adminProfile: UserProfile;
  targetUser: UserProfile;
  assignedRole: 'p3' | 'commander' | 'master_admin';
  operationalUnitId: OperationalUnitId;
  commandScopeId: CommandScopeId;
  allowedSections?: IndicatorSection[];
}): Promise<void> {
  const {
    adminProfile,
    targetUser,
    assignedRole,
    operationalUnitId,
    commandScopeId,
    allowedSections,
  } = params;
  const path = `users/${targetUser.uid}`;

  const cleanAllowedSections =
    assignedRole === 'master_admin'
      ? [...ALL_SECTIONS]
      : assignedRole === 'p3'
        ? sanitizeSections(allowedSections && allowedSections.length > 0 ? allowedSections : ALL_SECTIONS)
        : [];

  try {
    await updateDoc(doc(db, 'users', targetUser.uid), {
      role: assignedRole,
      status: 'approved',
      operationalUnitId,
      commandScopeId,
      allowedSections: cleanAllowedSections,
      reviewedBy: adminProfile.uid,
      rejectionReason: '',
      updatedAt: serverTimestamp(),
    });

    if (assignedRole === 'master_admin') {
      await setDoc(doc(db, 'admins', targetUser.uid), {
        uid: targetUser.uid,
        email: clampString(targetUser.email, 160),
        createdAt: serverTimestamp(),
      });
    }

    const sectionInfo =
      assignedRole === 'p3' ? ` · Seções: ${formatSectionsSummary(cleanAllowedSections)}` : '';

    await recordAuditLog({
      actorUid: adminProfile.uid,
      actorName: `${adminProfile.rank} ${adminProfile.fullName}`,
      action: targetUser.status === 'pending' ? 'user_approved' : 'user_updated',
      targetId: targetUser.uid,
      summary: `Homologado ${targetUser.rank} ${targetUser.fullName} como ${assignedRole} (${operationalUnitId} / ${commandScopeId}${sectionInfo})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function rejectUserAccount(params: {
  adminProfile: UserProfile;
  targetUser: UserProfile;
  reason: string;
}): Promise<void> {
  const { adminProfile, targetUser, reason } = params;
  const path = `users/${targetUser.uid}`;
  const cleanReason = clampString(reason || 'Solicitação não homologada pelo Administrador Master.', 300);

  try {
    await updateDoc(doc(db, 'users', targetUser.uid), {
      role: 'pending',
      status: 'rejected',
      operationalUnitId: 'none',
      commandScopeId: 'none',
      allowedSections: [],
      reviewedBy: adminProfile.uid,
      rejectionReason: cleanReason,
      updatedAt: serverTimestamp(),
    });

    await recordAuditLog({
      actorUid: adminProfile.uid,
      actorName: `${adminProfile.rank} ${adminProfile.fullName}`,
      action: 'user_rejected',
      targetId: targetUser.uid,
      summary: `Cadastro recusado para ${targetUser.rank} ${targetUser.fullName}: ${cleanReason}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeMonthlyReports(
  profile: UserProfile,
  onData: (reports: MonthlyReport[]) => void,
): Unsubscribe {
  const path = 'monthlyReports';
  const baseRef = collection(db, 'monthlyReports');

  let q;
  if (profile.role === 'master_admin' || profile.commandScopeId === 'battalion') {
    q = query(baseRef);
  } else if (
    profile.role === 'commander' &&
    (profile.commandScopeId === 'cia_1' ||
      profile.commandScopeId === 'cia_2' ||
      profile.commandScopeId === 'cia_3')
  ) {
    q = query(baseRef, where('companyId', '==', profile.commandScopeId));
  } else if (profile.operationalUnitId !== 'none') {
    q = query(baseRef, where('unitId', '==', profile.operationalUnitId));
  } else {
    onData([]);
    return () => {};
  }

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => d.data() as MonthlyReport);
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function saveMonthlyReport(params: {
  actor: UserProfile;
  unitId: OperationalUnitId;
  year: number;
  month: number;
  status: ReportStatus;
  notes: string;
  indicators: IndicatorMap;
  existingReport?: MonthlyReport | null;
}): Promise<string> {
  const { actor, unitId, year, month, status, notes, indicators, existingReport } = params;
  const unitInfo = getOperationalUnitById(unitId);
  if (!unitInfo) {
    throw new Error('Unidade operacional inválida.');
  }

  const reportId = buildReportId(unitId, year, month);
  const path = `monthlyReports/${reportId}`;
  const docRef = doc(db, 'monthlyReports', reportId);
  const cleanInputIndicators = sanitizeIndicators(indicators);
  const cleanNotes = clampString(notes, 1000);
  const actorDisplay = clampString(`${actor.rank} ${actor.fullName}`, 120);
  const allowedSectionSet = new Set(getEffectiveAllowedSections(actor.role, actor.allowedSections));

  let wasUpdate = Boolean(existingReport);
  let snapshotReport: MonthlyReport | null = existingReport ?? null;
  const changedIndicatorKeys: string[] = [];

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(docRef);
      wasUpdate = snap.exists();
      changedIndicatorKeys.length = 0;

      if (snap.exists()) {
        const currentData = snap.data() as MonthlyReport;
        snapshotReport = currentData;
        const rawCurrent = (currentData.indicators ?? {}) as Record<string, unknown>;

        const updatePayload: Record<string, unknown> = {
          status,
          notes: cleanNotes,
          updatedByUid: actor.uid,
          updatedByName: actorDisplay,
          updatedAt: serverTimestamp(),
        };

        if (actor.role === 'master_admin') {
          // Master Admin writes the full clean 33-indicator map so any legacy,
          // missing, or malformed keys in older records are normalized on save.
          updatePayload.indicators = cleanInputIndicators;
        } else {
          // Use Firestore dot-notation for P3 operators so ONLY modified indicators
          // belonging to their authorized sections are sent. Untouched sections are
          // never re-serialized or flagged by diff() in security rules.
          for (const ind of INDICATORS) {
            if (!allowedSectionSet.has(ind.section)) continue;
            const nextVal = cleanInputIndicators[ind.key];
            const prevVal = rawCurrent[ind.key];
            if (typeof prevVal !== 'number' || prevVal !== nextVal) {
              updatePayload[`indicators.${ind.key}`] = nextVal;
              changedIndicatorKeys.push(ind.key);
            }
          }
        }

        tx.update(docRef, updatePayload);
      } else {
        snapshotReport = null;
        const initialIndicators = createEmptyIndicatorMap();
        for (const ind of INDICATORS) {
          if (allowedSectionSet.has(ind.section)) {
            initialIndicators[ind.key] = cleanInputIndicators[ind.key];
          }
        }

        tx.set(docRef, {
          reportId,
          unitId,
          companyId: unitInfo.companyId,
          year,
          month,
          status,
          notes: cleanNotes,
          indicators: initialIndicators,
          updatedByUid: actor.uid,
          updatedByName: actorDisplay,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : String(error);
    const isPermDenied =
      (error as { code?: string })?.code === 'permission-denied' ||
      rawMsg.toLowerCase().includes('missing or insufficient permissions');

    let diagnostic = '';
    if (isPermDenied && wasUpdate && snapshotReport) {
      const reasons: string[] = [];
      if (actor.status !== 'approved') {
        reasons.push('usuário ainda não homologado');
      }
      if (actor.role === 'p3' && actor.operationalUnitId !== unitId) {
        reasons.push(`unidade do usuário (${actor.operationalUnitId}) difere de ${unitId}`);
      }
      if (actor.role === 'p3' && Array.isArray(actor.allowedSections) && actor.allowedSections.length === 0) {
        reasons.push('lista de seções permitidas está vazia no perfil');
      }
      if (snapshotReport.companyId !== unitInfo.companyId) {
        reasons.push(`companyId salvo (${snapshotReport.companyId}) difere de ${unitInfo.companyId}`);
      }

      const rawInd = (snapshotReport.indicators ?? {}) as Record<string, unknown>;
      const allowedKeys = new Set<string>([...INDICATORS.map((i) => i.key), 'ind_26']);
      const requiredKeys = INDICATORS.map((i) => i.key).filter(
        (k) => k !== 'ind_33' && k !== 'ind_34',
      );
      const missingKeys = requiredKeys.filter(
        (k) => !Object.prototype.hasOwnProperty.call(rawInd, k),
      );
      const extraKeys = Object.keys(rawInd).filter((k) => !allowedKeys.has(k));
      const invalidKeys = Object.entries(rawInd)
        .filter(([, v]) => typeof v !== 'number' || !Number.isFinite(v) || v < 0)
        .map(([k]) => k);

      if (missingKeys.length > 0) {
        reasons.push(`campos ausentes no registro existente: ${missingKeys.join(', ')}`);
      }
      if (extraKeys.length > 0) {
        reasons.push(`campos extras/legados no registro existente: ${extraKeys.join(', ')}`);
      }
      if (invalidKeys.length > 0) {
        reasons.push(`valores inválidos no registro existente: ${invalidKeys.join(', ')}`);
      }

      if (reasons.length > 0) {
        diagnostic = `Diagnóstico: ${reasons.join('; ')}. Solicite ao Administrador Master abrir ${unitInfo.name} (${String(month).padStart(2, '0')}/${year}) e clicar em "Consolidar e Enviar Mês" para normalizar o registro.`;
      } else {
        diagnostic = `Sem permissão para atualizar ${path} (seções alteradas: ${changedIndicatorKeys.join(', ') || 'nenhuma'}). Verifique se o site publicado está na versão mais recente e se o usuário está homologado em ${unitInfo.name} (${Array.from(allowedSectionSet).join(', ')}).`;
      }
    }

    try {
      handleFirestoreError(error, wasUpdate ? OperationType.UPDATE : OperationType.CREATE, path);
    } catch (structuredErr) {
      if (diagnostic) {
        throw new Error(diagnostic);
      }
      throw structuredErr;
    }
  }

  try {
    await recordAuditLog({
      actorUid: actor.uid,
      actorName: actorDisplay,
      action: status === 'submitted' ? 'report_submitted' : 'report_saved',
      targetId: reportId,
      summary: `${status === 'submitted' ? 'Consolidou' : 'Salvou rascunho de'} ${unitInfo.name} (${String(month).padStart(2, '0')}/${year})`,
    });
  } catch (err) {
    console.warn('Falha ao gravar trilha de auditoria:', err);
  }

  return reportId;
}

export function subscribeAuditLogs(onData: (logs: AuditLog[]) => void): Unsubscribe {
  const path = 'auditLogs';
  const q = query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const logs = snapshot.docs.slice(0, 60).map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AuditLog, 'id'>),
      }));
      onData(logs);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}
