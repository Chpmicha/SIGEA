import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  MONTHS_PT,
  PRODUCTION_APP_URL,
  formatSectionsSummary,
  getEffectiveAllowedSections,
  getOperationalUnitById,
  getSectionFillStatus,
} from '../constants/bpma';
import type {
  CompanyId,
  IndicatorSection,
  MonthlyReport,
  NotificationDispatch,
  NotificationPhase,
  OperationalUnitId,
  UserProfile,
} from '../types/bpma';
import { recordAuditLog } from './bpmaService';
import {
  authorizeGmailAccessToken,
  clearCachedGmailAccessToken,
  db,
  getCachedGmailAccessToken,
  handleFirestoreError,
  OperationType,
} from './firebase';

export type CompetenceWindowState = 'before_open' | 'reminder_window' | 'overdue_window';

export interface CompetenceSchedule {
  year: number;
  month: number;
  competenceLabel: string;
  dueYear: number;
  dueMonth: number;
  firstBusinessDay: Date;
  fifthBusinessDay: Date;
  firstBusinessDayFormatted: string;
  fifthBusinessDayFormatted: string;
  windowState: CompetenceWindowState;
}

export interface EmailRecipientCandidate {
  user: UserProfile;
  unitId: OperationalUnitId;
  unitName: string;
  companyId: CompanyId;
  companyName: string;
  assignedSections: IndicatorSection[];
  zeroSections: IndicatorSection[];
  reportStatus: 'missing' | 'draft' | 'submitted';
  isPending: boolean;
  reason: string;
  ccCommanders: UserProfile[];
  deepLink: string;
  subject: string;
  textBody: string;
  htmlBody: string;
}

export interface BatchSendOutcome {
  sentCount: number;
  failedCount: number;
  failures: { email: string; name: string; error: string }[];
  sentEmails: string[];
  ccEmails: string[];
}

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatDateBr(d: Date): string {
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

export function getBusinessDaysInMonth(year: number, month: number): Date[] {
  const days: Date[] = [];
  const totalDays = new Date(year, month, 0).getDate();
  for (let day = 1; day <= totalDays; day++) {
    const dt = new Date(year, month - 1, day);
    const weekday = dt.getDay(); // 0 = Sun, 6 = Sat
    if (weekday >= 1 && weekday <= 5) {
      days.push(dt);
    }
  }
  return days;
}

export function getDefaultDueCompetence(now = new Date()): { year: number; month: number } {
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();
  if (currentMonth === 1) {
    return { year: currentYear - 1, month: 12 };
  }
  return { year: currentYear, month: currentMonth - 1 };
}

export function getCompetenceSchedule(
  year: number,
  month: number,
  now = new Date(),
): CompetenceSchedule {
  const dueMonth = month === 12 ? 1 : month + 1;
  const dueYear = month === 12 ? year + 1 : year;
  const businessDays = getBusinessDaysInMonth(dueYear, dueMonth);
  const firstBusinessDay = businessDays[0] ?? new Date(dueYear, dueMonth - 1, 1);
  const fifthBusinessDay = businessDays[4] ?? businessDays[businessDays.length - 1] ?? firstBusinessDay;

  const todayKey = toDateKey(now);
  const firstKey = toDateKey(firstBusinessDay);
  const fifthKey = toDateKey(fifthBusinessDay);

  let windowState: CompetenceWindowState = 'before_open';
  if (todayKey > fifthKey) {
    windowState = 'overdue_window';
  } else if (todayKey >= firstKey) {
    windowState = 'reminder_window';
  }

  const monthObj = MONTHS_PT.find((m) => m.value === month);
  const competenceLabel = `${monthObj?.label ?? String(month).padStart(2, '0')}/${year}`;

  return {
    year,
    month,
    competenceLabel,
    dueYear,
    dueMonth,
    firstBusinessDay,
    fifthBusinessDay,
    firstBusinessDayFormatted: formatDateBr(firstBusinessDay),
    fifthBusinessDayFormatted: formatDateBr(fifthBusinessDay),
    windowState,
  };
}

export function buildNotificationDispatchId(
  year: number,
  month: number,
  phase: NotificationPhase,
): string {
  return `${year}_${String(month).padStart(2, '0')}_${phase}`;
}

export function subscribeNotificationDispatches(
  onData: (dispatches: NotificationDispatch[]) => void,
): Unsubscribe {
  const path = 'notificationDispatches';
  const q = query(collection(db, path), orderBy('sentAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => d.data() as NotificationDispatch));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getCompanyDisplayName(companyId: CompanyId): string {
  if (companyId === 'cia_1') return '1ª Companhia (1ª CIA)';
  if (companyId === 'cia_2') return '2ª Companhia (2ª CIA)';
  return '3ª Companhia (3ª CIA)';
}

function buildEmailContent(params: {
  phase: NotificationPhase;
  user: UserProfile;
  unitName: string;
  companyName: string;
  sectionsText: string;
  schedule: CompetenceSchedule;
  reason: string;
  deepLink: string;
  hasCcCommanders: boolean;
}): { subject: string; textBody: string; htmlBody: string } {
  const {
    phase,
    user,
    unitName,
    companyName,
    sectionsText,
    schedule,
    reason,
    deepLink,
    hasCcCommanders,
  } = params;
  const recipientDisplay = `${user.rank} ${user.fullName}`.trim();

  if (phase === 'reminder_day1') {
    const subject = `[SIGEA · 2º BPMA] Abertura do Lançamento Estatístico — Competência ${schedule.competenceLabel} (Prazo: ${schedule.fifthBusinessDayFormatted})`;
    const textBody = [
      `Prezado(a) ${recipientDisplay},`,
      '',
      `Iniciou-se o prazo para o preenchimento dos indicadores estatísticos referentes à competência ${schedule.competenceLabel} da unidade ${unitName}, nas seções sob sua responsabilidade (${sectionsText}).`,
      '',
      `Solicitamos que o lançamento e a consolidação mensal sejam concluídos até o 5º dia útil (${schedule.fifthBusinessDayFormatted}).`,
      '',
      'Clique no link abaixo para acessar o sistema e realizar o lançamento agora:',
      deepLink,
      '',
      'Atenciosamente,',
      'P3 / Administração · 2º BPMA',
    ].join('\n');

    const htmlBody = `
      <div style="font-family: Arial, Helvetica, sans-serif; color: #1e293b; max-width: 620px; line-height: 1.55;">
        <div style="border-bottom: 3px solid #065f46; padding-bottom: 12px; margin-bottom: 18px;">
          <div style="font-size: 12px; color: #065f46; font-weight: 700; letter-spacing: 0.4px;">
            2º BATALHÃO DE POLÍCIA MILITAR AMBIENTAL · SIGEA
          </div>
          <div style="font-size: 18px; font-weight: 700; color: #0f172a; margin-top: 2px;">
            Abertura do Lançamento Estatístico — ${escapeHtml(schedule.competenceLabel)}
          </div>
        </div>
        <p>Prezado(a) <strong>${escapeHtml(recipientDisplay)}</strong>,</p>
        <p>
          Iniciou-se o prazo para o preenchimento dos indicadores estatísticos referentes à competência
          <strong>${escapeHtml(schedule.competenceLabel)}</strong> da unidade <strong>${escapeHtml(unitName)}</strong>,
          nas seções sob sua responsabilidade (<strong>${escapeHtml(sectionsText)}</strong>).
        </p>
        <p>
          Solicitamos que o lançamento e a consolidação mensal sejam concluídos até o
          <strong>5º dia útil (${escapeHtml(schedule.fifthBusinessDayFormatted)})</strong>.
        </p>
        <p style="margin: 22px 0;">
          <a href="${escapeHtml(deepLink)}" style="display: inline-block; background-color: #065f46; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 14px; padding: 11px 18px; border-radius: 6px;">
            Acessar Lançamento Mensal Agora
          </a>
        </p>
        <p style="font-size: 12px; color: #64748b;">
          Caso o botão não funcione, copie e cole este endereço no navegador:<br />
          <a href="${escapeHtml(deepLink)}" style="color: #065f46;">${escapeHtml(deepLink)}</a>
        </p>
        <p style="margin-top: 24px; font-size: 13px; color: #334155;">
          Atenciosamente,<br />
          <strong>P3 / Administração · 2º BPMA</strong>
        </p>
      </div>
    `.trim();

    return { subject, textBody, htmlBody };
  }

  const subject = `[PENDÊNCIA] Lançamento Estatístico em Atraso — ${unitName} (${schedule.competenceLabel})`;
  const ccNoteText = hasCcCommanders
    ? `\n(Cópia encaminhada ao Comandante da ${companyName} para ciência e acompanhamento.)\n`
    : '';
  const ccNoteHtml = hasCcCommanders
    ? `<p style="font-size: 12px; color: #475569; font-style: italic;">(Cópia encaminhada ao Comandante da ${escapeHtml(companyName)} para ciência e acompanhamento.)</p>`
    : '';

  const textBody = [
    `Prezado(a) ${recipientDisplay},`,
    '',
    `Encerrado o prazo do 5º dia útil (${schedule.fifthBusinessDayFormatted}), identificamos que o lançamento estatístico referente à competência ${schedule.competenceLabel} da unidade ${unitName} (seções sob sua responsabilidade: ${sectionsText}) ainda encontra-se pendente de regularização no SIGEA · 2º BPMA.`,
    `Motivo identificado: ${reason}.`,
    '',
    'Solicitamos a regularização com a maior brevidade possível através do link abaixo:',
    deepLink,
    ccNoteText,
    'Atenciosamente,',
    'P3 / Administração · 2º BPMA',
  ].join('\n');

  const htmlBody = `
    <div style="font-family: Arial, Helvetica, sans-serif; color: #1e293b; max-width: 620px; line-height: 1.55;">
      <div style="border-bottom: 3px solid #b91c1c; padding-bottom: 12px; margin-bottom: 18px;">
        <div style="font-size: 12px; color: #b91c1c; font-weight: 700; letter-spacing: 0.4px;">
          2º BATALHÃO DE POLÍCIA MILITAR AMBIENTAL · SIGEA
        </div>
        <div style="font-size: 18px; font-weight: 700; color: #0f172a; margin-top: 2px;">
          Pendência de Lançamento Estatístico — ${escapeHtml(schedule.competenceLabel)}
        </div>
      </div>
      <p>Prezado(a) <strong>${escapeHtml(recipientDisplay)}</strong>,</p>
      <p>
        Encerrado o prazo do <strong>5º dia útil (${escapeHtml(schedule.fifthBusinessDayFormatted)})</strong>,
        identificamos que o lançamento estatístico referente à competência <strong>${escapeHtml(schedule.competenceLabel)}</strong>
        da unidade <strong>${escapeHtml(unitName)}</strong> (seções sob sua responsabilidade:
        <strong>${escapeHtml(sectionsText)}</strong>) ainda encontra-se <strong>pendente de regularização</strong> no SIGEA · 2º BPMA.
      </p>
      <div style="background-color: #fef2f2; border: 1px solid #fecaca; border-radius: 6px; padding: 10px 14px; font-size: 13px; color: #7f1d1d; margin: 14px 0;">
        <strong>Situação identificada:</strong> ${escapeHtml(reason)}
      </div>
      <p>Solicitamos a regularização com a maior brevidade possível através do link abaixo:</p>
      <p style="margin: 22px 0;">
        <a href="${escapeHtml(deepLink)}" style="display: inline-block; background-color: #991b1b; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 14px; padding: 11px 18px; border-radius: 6px;">
          Regularizar Lançamento — SIGEA · 2º BPMA
        </a>
      </p>
      ${ccNoteHtml}
      <p style="font-size: 12px; color: #64748b;">
        Link direto: <a href="${escapeHtml(deepLink)}" style="color: #991b1b;">${escapeHtml(deepLink)}</a>
      </p>
      <p style="margin-top: 24px; font-size: 13px; color: #334155;">
        Atenciosamente,<br />
        <strong>P3 / Administração · 2º BPMA</strong>
      </p>
    </div>
  `.trim();

  return { subject, textBody, htmlBody };
}

export function evaluateNotificationsForCompetence(params: {
  year: number;
  month: number;
  phase: NotificationPhase;
  users: UserProfile[];
  reports: MonthlyReport[];
  baseUrl?: string;
  now?: Date;
}): {
  schedule: CompetenceSchedule;
  candidates: EmailRecipientCandidate[];
} {
  const { year, month, phase, users, reports, baseUrl, now } = params;
  const schedule = getCompetenceSchedule(year, month, now);
  const cleanOrigin = (baseUrl || PRODUCTION_APP_URL).replace(/\/+$/, '');

  // Only approved CIA Commanders (1ª, 2ª, 3ª CIA) receive CC on overdue notices.
  // Battalion Commander and Master Admin are explicitly excluded.
  const ciaCommandersByCompany: Record<CompanyId, UserProfile[]> = {
    cia_1: [],
    cia_2: [],
    cia_3: [],
  };
  for (const u of users) {
    if (
      u.status === 'approved' &&
      u.role === 'commander' &&
      (u.commandScopeId === 'cia_1' || u.commandScopeId === 'cia_2' || u.commandScopeId === 'cia_3') &&
      u.email?.includes('@')
    ) {
      ciaCommandersByCompany[u.commandScopeId].push(u);
    }
  }

  const p3Users = users
    .filter(
      (u) =>
        u.status === 'approved' &&
        u.role === 'p3' &&
        u.operationalUnitId !== 'none' &&
        Boolean(u.email && u.email.includes('@')),
    )
    .sort((a, b) =>
      String(a.operationalUnitId).localeCompare(String(b.operationalUnitId)) ||
      a.fullName.localeCompare(b.fullName),
    );

  const candidates: EmailRecipientCandidate[] = [];

  for (const user of p3Users) {
    if (user.operationalUnitId === 'none') continue;
    const unitInfo = getOperationalUnitById(user.operationalUnitId);
    if (!unitInfo) continue;

    const assignedSections = getEffectiveAllowedSections('p3', user.allowedSections);
    const report = reports.find(
      (r) => r.unitId === unitInfo.id && r.year === year && r.month === month,
    );
    const reportStatus: 'missing' | 'draft' | 'submitted' = !report ? 'missing' : report.status;
    const sectionStatus = getSectionFillStatus(report?.indicators);
    const zeroSections = assignedSections.filter((sec) => !sectionStatus[sec]);
    const isPending = reportStatus !== 'submitted' || zeroSections.length > 0;

    if (phase === 'overdue_after5' && !isPending) {
      continue;
    }

    let reason = 'Regularizado (consolidado e seções preenchidas)';
    if (reportStatus === 'missing') {
      reason = 'Nenhum lançamento iniciado nesta competência';
    } else if (reportStatus === 'draft' && zeroSections.length > 0) {
      reason = `Rascunho não consolidado e seção(ões) zerada(s): ${zeroSections.join(', ')}`;
    } else if (reportStatus === 'draft') {
      reason = 'Relatório salvo como rascunho (aguardando consolidação final)';
    } else if (zeroSections.length > 0) {
      reason = `Mês consolidado, porém seção(ões) zerada(s): ${zeroSections.join(', ')}`;
    }

    const ccCommanders =
      phase === 'overdue_after5' ? ciaCommandersByCompany[unitInfo.companyId] : [];
    const sectionsText = formatSectionsSummary(assignedSections);
    const deepLink = `${cleanOrigin}/?view=data-entry&unit=${unitInfo.id}&year=${year}&month=${month}`;
    const companyName = getCompanyDisplayName(unitInfo.companyId);

    const { subject, textBody, htmlBody } = buildEmailContent({
      phase,
      user,
      unitName: `${unitInfo.name} (${unitInfo.companyLabel})`,
      companyName,
      sectionsText,
      schedule,
      reason,
      deepLink,
      hasCcCommanders: ccCommanders.length > 0,
    });

    candidates.push({
      user,
      unitId: unitInfo.id,
      unitName: unitInfo.name,
      companyId: unitInfo.companyId,
      companyName,
      assignedSections,
      zeroSections,
      reportStatus,
      isPending,
      reason,
      ccCommanders,
      deepLink,
      subject,
      textBody,
      htmlBody,
    });
  }

  return { schedule, candidates };
}

function encodeUtf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function encodeUtf8ToBase64Url(text: string): string {
  return encodeUtf8ToBase64(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function buildRawMimeMessage(params: {
  to: string;
  cc: string[];
  subject: string;
  textBody: string;
  htmlBody: string;
}): string {
  const { to, cc, subject, textBody, htmlBody } = params;
  const boundary = `bpma_mail_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const encodedSubject = `=?UTF-8?B?${encodeUtf8ToBase64(subject)}?=`;

  const headers = [
    `To: ${to}`,
    ...(cc.length > 0 ? [`Cc: ${cc.join(', ')}`] : []),
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ];

  const parts = [
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    encodeUtf8ToBase64(textBody),
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    encodeUtf8ToBase64(htmlBody),
    '',
    `--${boundary}--`,
  ];

  const raw = `${headers.join('\r\n')}\r\n\r\n${parts.join('\r\n')}`;
  return encodeUtf8ToBase64Url(raw);
}

async function sendSingleGmailMessage(
  accessToken: string,
  candidate: EmailRecipientCandidate,
): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  const raw = buildRawMimeMessage({
    to: candidate.user.email,
    cc: candidate.ccCommanders.map((c) => c.email),
    subject: candidate.subject,
    textBody: candidate.textBody,
    htmlBody: candidate.htmlBody,
  });

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  if (!res.ok) {
    let errText = `HTTP ${res.status}`;
    try {
      const json = (await res.json()) as { error?: { message?: string } };
      if (json.error?.message) errText = json.error.message;
    } catch {
      // ignore parse failure
    }
    return { ok: false, status: res.status, message: errText };
  }

  return { ok: true };
}

export async function dispatchBatchNotifications(params: {
  adminProfile: UserProfile;
  year: number;
  month: number;
  phase: NotificationPhase;
  recipients: EmailRecipientCandidate[];
}): Promise<BatchSendOutcome> {
  const { adminProfile, year, month, phase, recipients } = params;
  if (recipients.length === 0) {
    throw new Error('Nenhum destinatário selecionado para envio.');
  }

  let token = getCachedGmailAccessToken();
  if (!token) {
    token = await authorizeGmailAccessToken(adminProfile.email);
  }

  const failures: { email: string; name: string; error: string }[] = [];
  const sentEmails: string[] = [];
  const ccEmailSet = new Set<string>();
  let refreshedOn401 = false;

  for (const item of recipients) {
    let result = await sendSingleGmailMessage(token, item);

    if (!result.ok && result.status === 401 && !refreshedOn401) {
      refreshedOn401 = true;
      clearCachedGmailAccessToken();
      token = await authorizeGmailAccessToken(adminProfile.email);
      result = await sendSingleGmailMessage(token, item);
    }

    if (result.ok) {
      sentEmails.push(item.user.email);
      for (const cc of item.ccCommanders) {
        ccEmailSet.add(cc.email);
      }
    } else {
      failures.push({
        email: item.user.email,
        name: `${item.user.rank} ${item.user.fullName}`,
        error: result.message,
      });
    }
  }

  const ccEmails = Array.from(ccEmailSet);
  const dispatchId = buildNotificationDispatchId(year, month, phase);
  const actorName = `${adminProfile.rank} ${adminProfile.fullName}`.trim().slice(0, 120);

  if (sentEmails.length > 0) {
    try {
      await setDoc(doc(db, 'notificationDispatches', dispatchId), {
        dispatchId,
        year,
        month,
        phase,
        sentCount: sentEmails.length,
        failedCount: failures.length,
        recipientEmails: sentEmails.slice(0, 100),
        ccEmails: ccEmails.slice(0, 30),
        sentByUid: adminProfile.uid,
        sentByEmail: adminProfile.email.slice(0, 160),
        sentByName: actorName,
        sentAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `notificationDispatches/${dispatchId}`);
    }

    try {
      const phaseLabel =
        phase === 'reminder_day1'
          ? 'Lembrete 1º dia útil'
          : 'Cobrança pós-5º dia útil';
      await recordAuditLog({
        actorUid: adminProfile.uid,
        actorName,
        action: 'notification_sent',
        targetId: dispatchId,
        summary: `${phaseLabel} (${String(month).padStart(2, '0')}/${year}): ${sentEmails.length} e-mail(s) enviado(s)${
          ccEmails.length > 0 ? ` · CC para ${ccEmails.length} Comandante(s) de CIA` : ''
        }`,
      });
    } catch (err) {
      console.warn('Falha ao gravar trilha de auditoria do envio:', err);
    }
  }

  return {
    sentCount: sentEmails.length,
    failedCount: failures.length,
    failures,
    sentEmails,
    ccEmails,
  };
}
