import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Eye,
  History,
  Mail,
  Send,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { MONTHS_PT, getDefaultSystemYear, getSystemYears } from '../constants/bpma';
import {
  buildNotificationDispatchId,
  dispatchBatchNotifications,
  evaluateNotificationsForCompetence,
  getDefaultDueCompetence,
  type BatchSendOutcome,
  type EmailRecipientCandidate,
} from '../lib/notificationService';
import type {
  MonthlyReport,
  NotificationDispatch,
  NotificationPhase,
  UserProfile,
} from '../types/bpma';

interface ConfirmationModalProps {
  phase: NotificationPhase;
  competenceLabel: string;
  fifthBusinessDayFormatted: string;
  recipients: EmailRecipientCandidate[];
  sending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function SendNotificationConfirmModal({
  phase,
  competenceLabel,
  fifthBusinessDayFormatted,
  recipients,
  sending,
  onCancel,
  onConfirm,
}: ConfirmationModalProps) {
  const uniqueCcs = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of recipients) {
      for (const cc of r.ccCommanders) {
        map.set(cc.email, `${cc.rank} ${cc.fullName} (${cc.email})`);
      }
    }
    return Array.from(map.values());
  }, [recipients]);

  const sample = recipients[0];

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-lg max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50">
          <div className="flex items-center gap-2.5">
            <Mail className="w-5 h-5 text-emerald-800 shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Confirmar Envio pelo Gmail —{' '}
                {phase === 'reminder_day1' ? 'Lembrete 1º Dia Útil' : 'Cobrança Pós-5º Dia Útil'}
              </h3>
              <p className="text-xs text-slate-500">
                Competência {competenceLabel} · Prazo: {fifthBusinessDayFormatted}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={sending}
            onClick={onCancel}
            className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer disabled:opacity-50"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          <div className="bg-emerald-50 border border-emerald-200 rounded-md p-3 text-emerald-950 space-y-1">
            <p className="font-semibold">
              Você está prestes a enviar {recipients.length} e-mail(s) pela sua conta Google/Gmail.
            </p>
            <p className="text-emerald-900">
              {phase === 'reminder_day1'
                ? 'Cada operador receberá uma mensagem personalizada com as seções sob sua responsabilidade e o link direto para lançamento.'
                : 'Cada operador com pendência ou seção zerada receberá a cobrança com cópia (CC) aos Comandantes de CIA homologados.'}
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="font-semibold text-slate-800">
              Destinatários ({recipients.length})
            </div>
            <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-md divide-y divide-slate-100">
              {recipients.map((r) => (
                <div key={r.user.uid} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-slate-900">
                      {r.user.rank} {r.user.fullName}
                    </span>{' '}
                    <span className="text-slate-500 font-mono">({r.user.email})</span>
                    <div className="text-[11px] text-slate-500">
                      {r.unitName} · Seções: {r.assignedSections.join(', ')}
                    </div>
                  </div>
                  {phase === 'overdue_after5' && (
                    <span className="text-[11px] text-red-700 font-medium">
                      {r.zeroSections.length > 0
                        ? `Zerada(s): ${r.zeroSections.join(', ')}`
                        : r.reportStatus === 'missing'
                          ? 'Sem lançamento'
                          : 'Rascunho'}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {phase === 'overdue_after5' && (
            <div className="space-y-1">
              <div className="font-semibold text-slate-800">
                Comandantes de CIA em Cópia (CC) ({uniqueCcs.length})
              </div>
              {uniqueCcs.length > 0 ? (
                <div className="bg-slate-50 border border-slate-200 rounded-md px-3 py-2 text-slate-700 space-y-0.5">
                  {uniqueCcs.map((line) => (
                    <div key={line}>{line}</div>
                  ))}
                </div>
              ) : (
                <div className="bg-amber-50 border border-amber-200 rounded-md px-3 py-2 text-amber-900">
                  Nenhum Comandante de CIA homologado encontrado para as unidades selecionadas (o envio seguirá sem CC).
                </div>
              )}
            </div>
          )}

          {sample && (
            <div className="space-y-1.5">
              <div className="font-semibold text-slate-800">Prévia da Mensagem (1º destinatário)</div>
              <div className="border border-slate-200 rounded-md p-3 bg-slate-50 space-y-2">
                <div>
                  <span className="text-slate-500">Assunto: </span>
                  <strong className="text-slate-900">{sample.subject}</strong>
                </div>
                <pre className="whitespace-pre-wrap font-sans text-xs text-slate-700 leading-relaxed border-t border-slate-200 pt-2">
                  {sample.textBody}
                </pre>
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={sending}
            onClick={onCancel}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 cursor-pointer disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={sending}
            onClick={onConfirm}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white rounded-md cursor-pointer disabled:opacity-60 ${
              phase === 'overdue_after5'
                ? 'bg-red-700 hover:bg-red-800'
                : 'bg-emerald-800 hover:bg-emerald-900'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            {sending ? 'Enviando via Gmail...' : `Confirmar e Enviar (${recipients.length})`}
          </button>
        </div>
      </div>
    </div>
  );
}

interface AutoNotificationBannerProps {
  adminProfile: UserProfile;
  users: UserProfile[];
  reports: MonthlyReport[];
  dispatches: NotificationDispatch[];
  onOpenNotificationsPanel: () => void;
}

export function AutoNotificationBanner({
  adminProfile,
  users,
  reports,
  dispatches,
  onOpenNotificationsPanel,
}: AutoNotificationBannerProps) {
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [outcomeMsg, setOutcomeMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const dueComp = useMemo(() => getDefaultDueCompetence(), []);

  const suggestion = useMemo(() => {
    const reminderId = buildNotificationDispatchId(dueComp.year, dueComp.month, 'reminder_day1');
    const overdueId = buildNotificationDispatchId(dueComp.year, dueComp.month, 'overdue_after5');
    const hasReminderSent = dispatches.some((d) => d.dispatchId === reminderId);
    const hasOverdueSent = dispatches.some((d) => d.dispatchId === overdueId);

    const overdueEval = evaluateNotificationsForCompetence({
      year: dueComp.year,
      month: dueComp.month,
      phase: 'overdue_after5',
      users,
      reports,
    });

    if (
      overdueEval.schedule.windowState === 'overdue_window' &&
      !hasOverdueSent &&
      overdueEval.candidates.length > 0
    ) {
      return {
        phase: 'overdue_after5' as NotificationPhase,
        dispatchId: overdueId,
        schedule: overdueEval.schedule,
        recipients: overdueEval.candidates,
      };
    }

    const reminderEval = evaluateNotificationsForCompetence({
      year: dueComp.year,
      month: dueComp.month,
      phase: 'reminder_day1',
      users,
      reports,
    });

    const reminderPending = reminderEval.candidates.filter((c) => c.isPending);
    if (
      reminderEval.schedule.windowState === 'reminder_window' &&
      !hasReminderSent &&
      reminderPending.length > 0
    ) {
      return {
        phase: 'reminder_day1' as NotificationPhase,
        dispatchId: reminderId,
        schedule: reminderEval.schedule,
        recipients: reminderPending,
      };
    }

    return null;
  }, [dueComp, dispatches, users, reports]);

  if (outcomeMsg) {
    return (
      <div
        className={`mb-5 p-3.5 rounded-lg border flex flex-wrap items-center justify-between gap-3 text-xs ${
          outcomeMsg.type === 'ok'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
            : 'bg-red-50 border-red-200 text-red-950'
        }`}
      >
        <div className="flex items-center gap-2 font-medium">
          {outcomeMsg.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
          )}
          <span>{outcomeMsg.text}</span>
        </div>
        <button
          type="button"
          onClick={() => setOutcomeMsg(null)}
          className="text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
        >
          Fechar
        </button>
      </div>
    );
  }

  if (!suggestion || dismissedKey === suggestion.dispatchId) {
    return null;
  }

  const isOverdue = suggestion.phase === 'overdue_after5';

  const handleConfirmSend = async () => {
    setSending(true);
    try {
      const outcome = await dispatchBatchNotifications({
        adminProfile,
        year: suggestion.schedule.year,
        month: suggestion.schedule.month,
        phase: suggestion.phase,
        recipients: suggestion.recipients,
      });
      setConfirmOpen(false);
      if (outcome.failedCount === 0) {
        setOutcomeMsg({
          type: 'ok',
          text: `${outcome.sentCount} e-mail(s) enviado(s) com sucesso via Gmail para a competência ${suggestion.schedule.competenceLabel}.`,
        });
      } else {
        setOutcomeMsg({
          type: 'err',
          text: `${outcome.sentCount} enviado(s) e ${outcome.failedCount} falha(s). Acesse o menu Notificações para conferir os detalhes.`,
        });
      }
    } catch (err) {
      setConfirmOpen(false);
      setOutcomeMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Falha ao enviar notificações pelo Gmail.',
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <div
        className={`mb-5 rounded-lg border p-4 flex flex-wrap items-center justify-between gap-4 no-print ${
          isOverdue
            ? 'bg-red-50 border-red-200 text-red-950'
            : 'bg-emerald-50 border-emerald-200 text-emerald-950'
        }`}
      >
        <div className="flex items-start gap-3 min-w-0">
          <CalendarClock
            className={`w-5 h-5 shrink-0 mt-0.5 ${isOverdue ? 'text-red-700' : 'text-emerald-800'}`}
          />
          <div className="space-y-0.5 text-xs">
            <div className="font-bold text-sm">
              {isOverdue
                ? `Cobrança pós-5º dia útil disponível — ${suggestion.schedule.competenceLabel}`
                : `Lembrete mensal de 1º dia útil disponível — ${suggestion.schedule.competenceLabel}`}
            </div>
            <p className={isOverdue ? 'text-red-900' : 'text-emerald-900'}>
              {isOverdue
                ? `Prazo encerrado em ${suggestion.schedule.fifthBusinessDayFormatted}. Há ${suggestion.recipients.length} usuário(s) com pendência ou seção zerada (envio com cópia ao Comandante da CIA).`
                : `Prazo até o 5º dia útil (${suggestion.schedule.fifthBusinessDayFormatted}). ${suggestion.recipients.length} operador(es) P3 pronto(s) para receber o lembrete inicial.`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white rounded-md cursor-pointer whitespace-nowrap ${
              isOverdue ? 'bg-red-700 hover:bg-red-800' : 'bg-emerald-800 hover:bg-emerald-900'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            Enviar E-mails Agora ({suggestion.recipients.length})
          </button>
          <button
            type="button"
            onClick={onOpenNotificationsPanel}
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            Revisar Lista
          </button>
          <button
            type="button"
            onClick={() => setDismissedKey(suggestion.dispatchId)}
            className="px-2.5 py-2 text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            Depois
          </button>
        </div>
      </div>

      {confirmOpen && (
        <SendNotificationConfirmModal
          phase={suggestion.phase}
          competenceLabel={suggestion.schedule.competenceLabel}
          fifthBusinessDayFormatted={suggestion.schedule.fifthBusinessDayFormatted}
          recipients={suggestion.recipients}
          sending={sending}
          onCancel={() => setConfirmOpen(false)}
          onConfirm={handleConfirmSend}
        />
      )}
    </>
  );
}

interface NotificationsViewProps {
  adminProfile: UserProfile;
  users: UserProfile[];
  reports: MonthlyReport[];
  dispatches: NotificationDispatch[];
}

export function NotificationsView({
  adminProfile,
  users,
  reports,
  dispatches,
}: NotificationsViewProps) {
  const defaultComp = useMemo(() => getDefaultDueCompetence(), []);
  const years = useMemo(() => {
    const base = getSystemYears();
    if (!base.includes(defaultComp.year)) {
      return [defaultComp.year, ...base].sort((a, b) => a - b);
    }
    return base;
  }, [defaultComp.year]);

  const [selectedYear, setSelectedYear] = useState<number>(
    defaultComp.year >= 2025 ? defaultComp.year : getDefaultSystemYear(),
  );
  const [selectedMonth, setSelectedMonth] = useState<number>(defaultComp.month);
  const [phase, setPhase] = useState<NotificationPhase>(() => {
    const initialEval = evaluateNotificationsForCompetence({
      year: defaultComp.year,
      month: defaultComp.month,
      phase: 'overdue_after5',
      users,
      reports,
    });
    return initialEval.schedule.windowState === 'overdue_window'
      ? 'overdue_after5'
      : 'reminder_day1';
  });

  const evaluation = useMemo(
    () =>
      evaluateNotificationsForCompetence({
        year: selectedYear,
        month: selectedMonth,
        phase,
        users,
        reports,
      }),
    [selectedYear, selectedMonth, phase, users, reports],
  );

  const [selectedUids, setSelectedUids] = useState<Set<string>>(new Set());
  const [previewCandidate, setPreviewCandidate] = useState<EmailRecipientCandidate | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendResult, setSendResult] = useState<BatchSendOutcome | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  // Auto-select default eligible recipients whenever competence or phase changes
  useEffect(() => {
    const defaults = new Set<string>();
    for (const c of evaluation.candidates) {
      if (phase === 'overdue_after5' || c.isPending) {
        defaults.add(c.user.uid);
      }
    }
    setSelectedUids(defaults);
    setSendResult(null);
    setErrorMsg('');
  }, [selectedYear, selectedMonth, phase, evaluation.candidates]);

  const selectedRecipients = useMemo(
    () => evaluation.candidates.filter((c) => selectedUids.has(c.user.uid)),
    [evaluation.candidates, selectedUids],
  );

  const currentDispatchId = buildNotificationDispatchId(selectedYear, selectedMonth, phase);
  const existingDispatch = dispatches.find((d) => d.dispatchId === currentDispatchId);

  const toggleUid = (uid: string) => {
    setSelectedUids((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  const selectAll = () => {
    setSelectedUids(new Set(evaluation.candidates.map((c) => c.user.uid)));
  };

  const clearSelection = () => {
    setSelectedUids(new Set());
  };

  const handleConfirmSend = async () => {
    setSending(true);
    setErrorMsg('');
    try {
      const outcome = await dispatchBatchNotifications({
        adminProfile,
        year: selectedYear,
        month: selectedMonth,
        phase,
        recipients: selectedRecipients,
      });
      setSendResult(outcome);
      setConfirmOpen(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erro ao autorizar ou enviar e-mails pelo Gmail.',
      );
      setConfirmOpen(false);
    } finally {
      setSending(false);
    }
  };

  const windowBadge =
    evaluation.schedule.windowState === 'before_open'
      ? { label: 'Aguardando 1º dia útil', cls: 'bg-slate-100 text-slate-700 border-slate-200' }
      : evaluation.schedule.windowState === 'reminder_window'
        ? { label: 'Dentro do prazo (1º ao 5º dia útil)', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' }
        : { label: 'Prazo encerrado (pós-5º dia útil)', cls: 'bg-red-50 text-red-800 border-red-200' };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Notificações e Cobranças por E-mail</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Disparo integrado ao seu Gmail / Google Workspace para lembrete no 1º dia útil e cobrança após o 5º dia útil
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(Number(e.target.value))}
            aria-label="Mês de competência"
            className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
          >
            {MONTHS_PT.map((m) => (
              <option key={m.value} value={m.value}>
                Competência: {m.label}
              </option>
            ))}
          </select>

          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            aria-label="Ano de competência"
            className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700 font-mono"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Calendar & Phase Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1">
          <div className="text-xs text-slate-500">1º Dia Útil (Lembrete Inicial)</div>
          <div className="text-lg font-bold font-mono text-slate-900">
            {evaluation.schedule.firstBusinessDayFormatted}
          </div>
          <div className="text-[11px] text-slate-500">Segunda a sexta-feira</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1">
          <div className="text-xs text-slate-500">5º Dia Útil (Prazo Limite)</div>
          <div className="text-lg font-bold font-mono text-slate-900">
            {evaluation.schedule.fifthBusinessDayFormatted}
          </div>
          <div className="text-[11px] text-slate-500">Após esta data, cobra com cópia à CIA</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1.5">
          <div className="text-xs text-slate-500">Situação Atual do Calendário</div>
          <div>
            <span className={`inline-flex px-2.5 py-1 text-xs font-semibold border rounded ${windowBadge.cls}`}>
              {windowBadge.label}
            </span>
          </div>
          <div className="text-[11px] text-slate-500">
            Competência avaliada: <strong className="text-slate-700">{evaluation.schedule.competenceLabel}</strong>
          </div>
        </div>
      </div>

      {/* Phase Switcher & Action Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setPhase('reminder_day1')}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              phase === 'reminder_day1'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            1º Dia Útil — Lembrete Padrão
          </button>
          <button
            type="button"
            onClick={() => setPhase('overdue_after5')}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              phase === 'overdue_after5'
                ? 'bg-white text-red-800 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Pós-5º Dia Útil — Cobrança + CC Comandante CIA
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={selectAll}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
          >
            Marcar todos ({evaluation.candidates.length})
          </button>
          <button
            type="button"
            onClick={clearSelection}
            className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
          >
            Limpar
          </button>
          <button
            type="button"
            disabled={selectedRecipients.length === 0 || sending}
            onClick={() => setConfirmOpen(true)}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white rounded-md cursor-pointer disabled:opacity-50 whitespace-nowrap ${
              phase === 'overdue_after5'
                ? 'bg-red-700 hover:bg-red-800'
                : 'bg-emerald-800 hover:bg-emerald-900'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            Enviar via Gmail ({selectedRecipients.length})
          </button>
        </div>
      </div>

      {existingDispatch && (
        <div className="p-3.5 rounded-md border border-emerald-200 bg-emerald-50 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-800 shrink-0" />
            <span>
              Esta fase já possui envio registrado para <strong>{evaluation.schedule.competenceLabel}</strong>:{' '}
              <strong>{existingDispatch.sentCount}</strong> e-mail(s) enviado(s) por{' '}
              <strong>{existingDispatch.sentByName}</strong>.
            </span>
          </div>
          <span className="text-[11px] text-emerald-800">
            Você ainda pode reenviar manualmente caso haja novos usuários ou pendências.
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 rounded-md border border-red-200 bg-red-50 text-xs text-red-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {sendResult && (
        <div
          className={`p-4 rounded-lg border text-xs space-y-2 ${
            sendResult.failedCount === 0
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          <div className="font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              Resultado do disparo: {sendResult.sentCount} enviado(s)
              {sendResult.ccEmails.length > 0
                ? ` · CC para ${sendResult.ccEmails.length} Comandante(s) de CIA`
                : ''}
              {sendResult.failedCount > 0 ? ` · ${sendResult.failedCount} falha(s)` : ''}.
            </span>
          </div>
          {sendResult.failures.length > 0 && (
            <ul className="list-disc pl-5 space-y-0.5 text-red-800">
              {sendResult.failures.map((f) => (
                <li key={f.email}>
                  {f.name} ({f.email}): {f.error}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Recipients Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Users className="w-4 h-4 text-emerald-800" />
            <span>
              {phase === 'reminder_day1'
                ? `Operadores P3 Cadastrados (${evaluation.candidates.length})`
                : `Operadores P3 Pendentes ou com Seção Zerada (${evaluation.candidates.length})`}
            </span>
          </div>
          <span className="text-[11px] text-slate-500">
            {phase === 'overdue_after5'
              ? 'Comandantes de CIA recebem CC · Comandante do 2º BPMA não é copiado'
              : 'Sem cópia a comandantes no lembrete inicial'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600 bg-white">
                <th className="py-2.5 px-4 w-10">Enviar</th>
                <th className="py-2.5 px-3">Militar / E-mail</th>
                <th className="py-2.5 px-3">Unidade</th>
                <th className="py-2.5 px-3">Seções Cadastradas</th>
                <th className="py-2.5 px-3">Situação em {evaluation.schedule.competenceLabel}</th>
                {phase === 'overdue_after5' && <th className="py-2.5 px-3">Cópia (Cmt CIA)</th>}
                <th className="py-2.5 px-4 text-right">Modelo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {evaluation.candidates.length === 0 ? (
                <tr>
                  <td
                    colSpan={phase === 'overdue_after5' ? 7 : 6}
                    className="py-10 text-center text-slate-500"
                  >
                    {phase === 'overdue_after5'
                      ? 'Nenhuma pendência ou seção zerada encontrada para esta competência.'
                      : 'Nenhum operador P3 homologado encontrado.'}
                  </td>
                </tr>
              ) : (
                evaluation.candidates.map((c) => {
                  const checked = selectedUids.has(c.user.uid);
                  return (
                    <tr key={c.user.uid} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleUid(c.user.uid)}
                          aria-label={`Selecionar ${c.user.fullName}`}
                          className="h-4 w-4 accent-emerald-800 rounded cursor-pointer"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">
                          {c.user.rank} {c.user.fullName}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">{c.user.email}</div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-slate-700">
                        <div>{c.unitName}</div>
                        <div className="text-[11px] text-slate-500">{c.companyName}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700">
                        {c.assignedSections.join(', ')}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-[11px] font-medium ${
                            c.isPending
                              ? 'bg-red-50 text-red-800 border border-red-200'
                              : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          }`}
                        >
                          {c.reason}
                        </span>
                      </td>
                      {phase === 'overdue_after5' && (
                        <td className="py-2.5 px-3 text-[11px] text-slate-600">
                          {c.ccCommanders.length > 0 ? (
                            <div className="space-y-0.5">
                              {c.ccCommanders.map((cc) => (
                                <div key={cc.uid} className="font-mono">
                                  {cc.rank} {cc.fullName} ({cc.email})
                                </div>
                              ))}
                            </div>
                          ) : (
                            <span className="text-amber-700">Sem Cmt CIA homologado</span>
                          )}
                        </td>
                      )}
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setPreviewCandidate(c)}
                          className="inline-flex items-center gap-1 text-emerald-800 font-semibold hover:underline cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Prévia
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Dispatch History */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center gap-2 text-sm font-semibold text-slate-900">
          <History className="w-4 h-4 text-slate-600" />
          <span>Histórico de Disparos Realizados</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4">Competência</th>
                <th className="py-2.5 px-4">Fase</th>
                <th className="py-2.5 px-4">Enviados</th>
                <th className="py-2.5 px-4">CC (Cmt CIA)</th>
                <th className="py-2.5 px-4">Responsável</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {dispatches.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    Nenhum disparo de e-mail registrado até o momento.
                  </td>
                </tr>
              ) : (
                dispatches.map((d) => (
                  <tr key={d.dispatchId} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">
                      {String(d.month).padStart(2, '0')}/{d.year}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">
                      {d.phase === 'reminder_day1'
                        ? 'Lembrete 1º dia útil'
                        : 'Cobrança pós-5º dia útil'}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-emerald-800 font-semibold">
                      {d.sentCount}
                      {d.failedCount > 0 && (
                        <span className="text-red-700 ml-1">({d.failedCount} falha)</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 font-mono text-[11px]">
                      {d.ccEmails.length > 0 ? d.ccEmails.join(', ') : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">
                      {d.sentByName}{' '}
                      <span className="text-slate-400 font-mono">({d.sentByEmail})</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Preview Modal */}
      {previewCandidate && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-xl w-full overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div className="text-sm font-bold text-slate-900">
                Prévia do E-mail — {previewCandidate.user.rank} {previewCandidate.user.fullName}
              </div>
              <button
                type="button"
                onClick={() => setPreviewCandidate(null)}
                className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                aria-label="Fechar prévia"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <span className="text-slate-500">Para: </span>
                <span className="font-mono text-slate-900">{previewCandidate.user.email}</span>
              </div>
              {previewCandidate.ccCommanders.length > 0 && (
                <div>
                  <span className="text-slate-500">CC: </span>
                  <span className="font-mono text-slate-900">
                    {previewCandidate.ccCommanders.map((c) => c.email).join(', ')}
                  </span>
                </div>
              )}
              <div>
                <span className="text-slate-500">Assunto: </span>
                <strong className="text-slate-900">{previewCandidate.subject}</strong>
              </div>
              <div className="border border-slate-200 rounded-md p-4 bg-slate-50">
                <pre className="whitespace-pre-wrap font-sans text-xs text-slate-800 leading-relaxed">
                  {previewCandidate.textBody}
                </pre>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 text-right">
              <button
                type="button"
                onClick={() => setPreviewCandidate(null)}
                className="px-4 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmOpen && (
        <SendNotificationConfirmModal
          phase={phase}
          competenceLabel={evaluation.schedule.competenceLabel}
          fifthBusinessDayFormatted={evaluation.schedule.fifthBusinessDayFormatted}
          recipients={selectedRecipients}
          sending={sending}
          onCancel={() => setConfirmOpen(false)}
          onConfirm={handleConfirmSend}
        />
      )}
    </div>
  );
}
