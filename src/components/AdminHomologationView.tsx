import { Check, History, ShieldAlert, UserCheck, Users, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  ALL_SECTIONS,
  COMMAND_SCOPE_LABELS,
  OPERATIONAL_UNITS,
  SECTIONS,
  formatSectionsSummary,
  getRegistrationUnitById,
} from '../constants/bpma';
import {
  approveUserAccount,
  rejectUserAccount,
  subscribeAllUsers,
  subscribeAuditLogs,
} from '../lib/bpmaService';
import type {
  AuditLog,
  CommandScopeId,
  IndicatorSection,
  OperationalUnitId,
  UserProfile,
} from '../types/bpma';

interface AdminHomologationViewProps {
  adminProfile: UserProfile;
}

interface ApprovalDraft {
  assignedRole: 'p3' | 'commander' | 'master_admin';
  operationalUnitId: OperationalUnitId;
  commandScopeId: CommandScopeId;
  allowedSections: IndicatorSection[];
  rejectionReason: string;
}

function getDefaultDraft(user: UserProfile): ApprovalDraft {
  const regNode = getRegistrationUnitById(user.requestedUnitId);
  const defaultUnit: OperationalUnitId =
    user.operationalUnitId !== 'none'
      ? user.operationalUnitId
      : regNode?.operationalUnitId ?? 'chapeco';
  const defaultRole: 'p3' | 'commander' | 'master_admin' =
    user.role === 'master_admin'
      ? 'master_admin'
      : user.role === 'commander' || user.requestedRole === 'commander'
        ? 'commander'
        : 'p3';

  let defaultScope: CommandScopeId = user.commandScopeId;
  if (defaultScope === 'none') {
    defaultScope =
      defaultRole === 'p3'
        ? 'unit_only'
        : regNode?.defaultCommandScope ?? 'unit_only';
  }

  const defaultSections: IndicatorSection[] =
    user.allowedSections && user.allowedSections.length > 0
      ? [...user.allowedSections]
      : user.requestedSections && user.requestedSections.length > 0
        ? [...user.requestedSections]
        : [...ALL_SECTIONS];

  return {
    assignedRole: defaultRole,
    operationalUnitId: defaultUnit,
    commandScopeId: defaultScope,
    allowedSections: defaultSections,
    rejectionReason: user.rejectionReason ?? '',
  };
}

export function AdminHomologationView({ adminProfile }: AdminHomologationViewProps) {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [drafts, setDrafts] = useState<Record<string, ApprovalDraft>>({});
  const [activeTab, setActiveTab] = useState<'pending' | 'all' | 'audit'>('pending');
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    const unsubUsers = subscribeAllUsers((list) => {
      setUsers(list);
      setDrafts((prev) => {
        const next = { ...prev };
        for (const u of list) {
          if (!next[u.uid]) {
            next[u.uid] = getDefaultDraft(u);
          }
        }
        return next;
      });
    });
    const unsubLogs = subscribeAuditLogs(setLogs);
    return () => {
      unsubUsers();
      unsubLogs();
    };
  }, []);

  const pendingUsers = users.filter((u) => u.status === 'pending');
  const approvedUsers = users.filter((u) => u.status === 'approved');
  const rejectedUsers = users.filter((u) => u.status === 'rejected');

  const updateDraft = (uid: string, patch: Partial<ApprovalDraft>) => {
    setDrafts((prev) => ({
      ...prev,
      [uid]: {
        ...(prev[uid] ?? {
          assignedRole: 'p3',
          operationalUnitId: 'chapeco',
          commandScopeId: 'unit_only',
          allowedSections: [...ALL_SECTIONS],
          rejectionReason: '',
        }),
        ...patch,
      },
    }));
  };

  const handleApprove = async (target: UserProfile) => {
    const draft = drafts[target.uid] ?? getDefaultDraft(target);
    if (draft.assignedRole === 'p3' && draft.allowedSections.length === 0) {
      setFeedback(`Selecione ao menos uma seção para homologar ${target.rank} ${target.fullName}.`);
      return;
    }
    setBusyUid(target.uid);
    setFeedback('');
    try {
      await approveUserAccount({
        adminProfile,
        targetUser: target,
        assignedRole: draft.assignedRole,
        operationalUnitId: draft.operationalUnitId,
        commandScopeId: draft.assignedRole === 'master_admin' ? 'battalion' : draft.commandScopeId,
        allowedSections: draft.allowedSections,
      });
      setFeedback(`Acesso homologado para ${target.rank} ${target.fullName}.`);
    } finally {
      setBusyUid(null);
    }
  };

  const handleReject = async (target: UserProfile) => {
    const draft = drafts[target.uid] ?? getDefaultDraft(target);
    setBusyUid(target.uid);
    setFeedback('');
    try {
      await rejectUserAccount({
        adminProfile,
        targetUser: target,
        reason: draft.rejectionReason,
      });
      setFeedback(`Solicitação recusada para ${target.rank} ${target.fullName}.`);
    } finally {
      setBusyUid(null);
    }
  };

  const renderUserRow = (u: UserProfile) => {
    const draft = drafts[u.uid] ?? getDefaultDraft(u);
    const reqUnit = getRegistrationUnitById(u.requestedUnitId);
    const isBusy = busyUid === u.uid;

    return (
      <div
        key={u.uid}
        className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <span>{u.rank} {u.fullName}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-mono">{u.email}</span>
              <span aria-hidden="true">·</span>
              <span>Solicitado: {reqUnit?.label ?? u.requestedUnitId}</span>
              <span aria-hidden="true">·</span>
              <span>
                Perfil pedido: {u.requestedRole === 'commander' ? 'Comandante' : 'Lançamento (P3 / Seções)'}
              </span>
              {u.requestedRole === 'p3' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Seções pedidas:{' '}
                    <strong className="text-slate-700 font-medium">
                      {formatSectionsSummary(
                        u.requestedSections && u.requestedSections.length > 0
                          ? u.requestedSections
                          : ALL_SECTIONS,
                      )}
                    </strong>
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="text-xs font-medium">
            {u.status === 'pending' && <span className="text-amber-700">Aguardando Homologação</span>}
            {u.status === 'approved' && <span className="text-emerald-700">Ativo / Homologado</span>}
            {u.status === 'rejected' && <span className="text-red-700">Recusado</span>}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Perfil Atribuído</label>
            <select
              value={draft.assignedRole}
              onChange={(e) => {
                const nextRole = e.target.value as ApprovalDraft['assignedRole'];
                updateDraft(u.uid, {
                  assignedRole: nextRole,
                  commandScopeId:
                    nextRole === 'master_admin'
                      ? 'battalion'
                      : nextRole === 'p3'
                        ? 'unit_only'
                        : reqUnit?.defaultCommandScope ?? draft.commandScopeId,
                  allowedSections:
                    nextRole === 'p3' && draft.allowedSections.length === 0
                      ? u.requestedSections && u.requestedSections.length > 0
                        ? [...u.requestedSections]
                        : [...ALL_SECTIONS]
                      : draft.allowedSections,
                });
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
            >
              <option value="p3">Operador de Lançamento (Unidade)</option>
              <option value="commander">Comandante (Leitura Estatística)</option>
              <option value="master_admin">Administrador Master</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Base Operacional (P3 / Sede)</label>
            <select
              value={draft.operationalUnitId}
              onChange={(e) =>
                updateDraft(u.uid, { operationalUnitId: e.target.value as OperationalUnitId })
              }
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
            >
              {OPERATIONAL_UNITS.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.name} ({unit.companyLabel})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Escopo de Visualização</label>
            <select
              value={draft.assignedRole === 'master_admin' ? 'battalion' : draft.commandScopeId}
              disabled={draft.assignedRole === 'master_admin' || draft.assignedRole === 'p3'}
              onChange={(e) =>
                updateDraft(u.uid, { commandScopeId: e.target.value as CommandScopeId })
              }
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700 disabled:bg-slate-100 disabled:text-slate-500"
            >
              <option value="battalion">{COMMAND_SCOPE_LABELS.battalion}</option>
              <option value="cia_1">{COMMAND_SCOPE_LABELS.cia_1}</option>
              <option value="cia_2">{COMMAND_SCOPE_LABELS.cia_2}</option>
              <option value="cia_3">{COMMAND_SCOPE_LABELS.cia_3}</option>
              <option value="unit_only">{COMMAND_SCOPE_LABELS.unit_only}</option>
            </select>
          </div>
        </div>

        {draft.assignedRole === 'p3' && (
          <div className="bg-slate-50/70 border border-slate-200 rounded-md p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700">
                Seções Autorizadas para Inserção
              </span>
              <button
                type="button"
                onClick={() => {
                  const allSelected = ALL_SECTIONS.every((s) =>
                    draft.allowedSections.includes(s),
                  );
                  updateDraft(u.uid, {
                    allowedSections: allSelected ? [] : [...ALL_SECTIONS],
                  });
                }}
                className={`px-2.5 py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer whitespace-nowrap ${
                  ALL_SECTIONS.every((s) => draft.allowedSections.includes(s))
                    ? 'bg-emerald-800 text-white border-emerald-800'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                Todas as Seções (01–32)
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {SECTIONS.map((sec) => {
                const checked = draft.allowedSections.includes(sec.id);
                return (
                  <label
                    key={sec.id}
                    className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded border text-xs cursor-pointer transition-colors ${
                      checked
                        ? 'bg-white border-emerald-700 text-slate-900 font-medium'
                        : 'bg-white/70 border-slate-200 text-slate-500 hover:border-slate-300'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        const next = checked
                          ? draft.allowedSections.filter((s) => s !== sec.id)
                          : ALL_SECTIONS.filter(
                              (s) => s === sec.id || draft.allowedSections.includes(s),
                            );
                        updateDraft(u.uid, { allowedSections: next });
                      }}
                      className="h-3.5 w-3.5 accent-emerald-800 rounded cursor-pointer"
                    />
                    <span>{sec.id}</span>
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      ({sec.range})
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <input
            type="text"
            value={draft.rejectionReason}
            onChange={(e) => updateDraft(u.uid, { rejectionReason: e.target.value })}
            placeholder="Motivo caso recuse ou revogue o acesso (opcional)"
            className="flex-1 min-w-[220px] px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
          />

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isBusy || u.uid === adminProfile.uid}
              onClick={() => handleReject(u)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              {u.status === 'approved' ? 'Revogar' : 'Recusar'}
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleApprove(u)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              {u.status === 'approved' ? 'Atualizar Permissões' : 'Homologar Acesso'}
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Homologação e Gestão de Usuários</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Aprovação de novos cadastros, definição de alçada hierárquica e auditoria administrativa
          </p>
        </div>

        <div className="flex items-center gap-6 text-xs text-slate-600 tabular-nums">
          <span>
            Pendentes: <strong className="text-amber-700 font-mono">{pendingUsers.length}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Homologados: <strong className="text-emerald-700 font-mono">{approvedUsers.length}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Recusados: <strong className="text-red-700 font-mono">{rejectedUsers.length}</strong>
          </span>
        </div>
      </div>

      {feedback && (
        <div className="p-3 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-md">
          {feedback}
        </div>
      )}

      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('pending')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'pending'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ShieldAlert className="w-3.5 h-3.5" />
          Fila de Homologação ({pendingUsers.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('all')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'all'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          Todos os Usuários ({users.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('audit')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'audit'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          Trilha de Auditoria
        </button>
      </div>

      {activeTab === 'pending' && (
        <div className="space-y-4">
          {pendingUsers.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-2">
              <UserCheck className="w-8 h-8 text-emerald-700 mx-auto" />
              <p className="text-sm font-medium text-slate-900">Nenhuma solicitação pendente</p>
              <p className="text-xs text-slate-500">
                Novos cadastros realizados por P3 ou Comandantes aparecerão aqui para aprovação.
              </p>
            </div>
          ) : (
            pendingUsers.map(renderUserRow)
          )}
        </div>
      )}

      {activeTab === 'all' && (
        <div className="space-y-4">
          {users.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-xs text-slate-500">
              Nenhum usuário registrado até o momento.
            </div>
          ) : (
            users.map(renderUserRow)
          )}
        </div>
      )}

      {activeTab === 'audit' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4">Responsável</th>
                <th className="py-2.5 px-4">Evento</th>
                <th className="py-2.5 px-4">Alvo</th>
                <th className="py-2.5 px-4">Descrição</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-slate-500">
                    Nenhum registro de auditoria disponível ainda.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-medium text-slate-900">{log.actorName}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-600">{log.action}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-500">{log.targetId}</td>
                    <td className="py-2.5 px-4 text-slate-700">{log.summary}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
