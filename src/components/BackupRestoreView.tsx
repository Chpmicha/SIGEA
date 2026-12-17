import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FileJson,
  HardDriveDownload,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  exportFullBackup,
  fetchDatabaseStats,
  parseAndValidateBackupJson,
  restoreDatabaseBackup,
  type ParsedBackupPreview,
  type RestoreExecutionResult,
  type RestoreMode,
} from '../lib/backupService';
import type { UserProfile } from '../types/bpma';

interface BackupRestoreViewProps {
  adminProfile: UserProfile;
}

export function BackupRestoreView({ adminProfile }: BackupRestoreViewProps) {
  const [liveStats, setLiveStats] = useState<{
    monthlyReports: number;
    users: number;
    admins: number;
  } | null>(null);
  const [loadingStats, setLoadingStats] = useState(true);

  const [exporting, setExporting] = useState(false);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const [preview, setPreview] = useState<ParsedBackupPreview | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [restoreMode, setRestoreMode] = useState<RestoreMode>('merge');
  const [confirmReplaceChecked, setConfirmReplaceChecked] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [restoreResult, setRestoreResult] = useState<RestoreExecutionResult | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadStats = async () => {
    setLoadingStats(true);
    try {
      const stats = await fetchDatabaseStats();
      setLiveStats(stats);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingStats(false);
    }
  };

  useEffect(() => {
    loadStats();
  }, []);

  const handleExportBackup = async () => {
    if (exporting) return;
    setExporting(true);
    setExportSuccess(null);
    setExportError(null);
    try {
      const { backup, fileName } = await exportFullBackup(adminProfile);
      setExportSuccess(
        `Backup "${fileName}" gerado com sucesso (${backup.counts.monthlyReports} relatórios, ${backup.counts.users} usuários e ${backup.counts.admins} administradores).`,
      );
      await loadStats();
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Não foi possível gerar o backup completo.',
      );
    } finally {
      setExporting(false);
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setParseError(null);
    setRestoreResult(null);
    setRestoreError(null);
    setConfirmReplaceChecked(false);
    setProgress(null);

    try {
      const text = await file.text();
      const parsed = parseAndValidateBackupJson(text, file.name);
      setPreview(parsed);
    } catch (err) {
      setPreview(null);
      setParseError(
        err instanceof Error ? err.message : 'Falha ao ler o arquivo de backup selecionado.',
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleClearPreview = () => {
    setPreview(null);
    setParseError(null);
    setRestoreResult(null);
    setRestoreError(null);
    setConfirmReplaceChecked(false);
    setProgress(null);
  };

  const handleExecuteRestore = async () => {
    if (!preview || restoring) return;
    if (restoreMode === 'replace' && !confirmReplaceChecked) return;

    setRestoring(true);
    setRestoreError(null);
    setRestoreResult(null);
    setProgress({ done: 0, total: 1 });

    try {
      const res = await restoreDatabaseBackup({
        adminProfile,
        backup: preview.backup,
        mode: restoreMode,
        onProgress: (done, total) => setProgress({ done, total }),
      });
      setRestoreResult(res);
      setConfirmReplaceChecked(false);
      await loadStats();
    } catch (err) {
      setRestoreError(
        err instanceof Error
          ? err.message
          : 'Erro durante a restauração do backup no banco de dados.',
      );
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Backup e Restauração do Banco de Dados</h2>
          <p className="text-xs text-slate-500 mt-1">
            Exporte uma cópia integral dos lançamentos operacionais e cadastros de usuários, ou restaure o sistema a partir de um arquivo compatível.
          </p>
        </div>

        <button
          type="button"
          onClick={loadStats}
          disabled={loadingStats || restoring || exporting}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingStats ? 'animate-spin' : ''}`} />
          Atualizar Resumo
        </button>
      </div>

      {/* Live Database Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Relatórios Mensais Gravados</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {loadingStats ? '—' : (liveStats?.monthlyReports ?? 0).toLocaleString('pt-BR')}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Indicadores consolidados e rascunhos das 9 unidades
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Usuários Cadastrados</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {loadingStats ? '—' : (liveStats?.users ?? 0).toLocaleString('pt-BR')}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Perfis, unidades vinculadas e seções autorizadas
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Administradores Master</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-800">
            {loadingStats ? '—' : (liveStats?.admins ?? 0).toLocaleString('pt-BR')}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Registros de controle administrativo ativo
          </div>
        </div>
      </div>

      {/* Two-Column Main Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Export Backup Card */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-lg bg-emerald-50 text-emerald-800 shrink-0">
              <HardDriveDownload className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                1. Gerar Backup Completo (.json)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Faz o download imediato de um arquivo único contendo todos os relatórios mensais (33 indicadores, status e observações), todos os usuários homologados/pendentes com suas permissões e os registros de administradores.
              </p>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 space-y-2 text-xs text-slate-600">
            <div className="flex items-center gap-2 font-medium text-slate-800">
              <Database className="w-3.5 h-3.5 text-emerald-700" />
              <span>Conteúdo incluído no arquivo:</span>
            </div>
            <ul className="list-disc pl-5 space-y-1">
              <li>Todos os lançamentos mensais das 9 unidades operacionais;</li>
              <li>Perfis de usuários, papéis, escopos de comando e seções autorizadas;</li>
              <li>Metadados de integridade para validação automática na restauração.</li>
            </ul>
          </div>

          {exportSuccess && (
            <div className="p-3 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-900 text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
              <span>{exportSuccess}</span>
            </div>
          )}

          {exportError && (
            <div className="p-3 rounded-md border border-red-200 bg-red-50 text-red-900 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
              <span>{exportError}</span>
            </div>
          )}

          <div className="pt-1">
            <button
              type="button"
              onClick={handleExportBackup}
              disabled={exporting || restoring}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 transition-colors disabled:opacity-60 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {exporting ? 'Gerando arquivo de backup...' : 'Baixar Backup Completo Agora'}
            </button>
          </div>
        </section>

        {/* Restore Backup Card */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-lg bg-slate-100 text-slate-800 shrink-0">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                2. Restaurar Banco de Dados
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Envie um arquivo <span className="font-mono">.json</span> gerado por esta tela. O sistema valida toda a estrutura antes de gravar e permite escolher entre mesclar dados ou substituir completamente.
              </p>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={restoring || exporting}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors disabled:opacity-60 cursor-pointer"
            >
              <FileJson className="w-4 h-4 text-emerald-800" />
              Selecionar Arquivo de Backup (.json)
            </button>

            {preview && (
              <button
                type="button"
                onClick={handleClearPreview}
                disabled={restoring}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Limpar
              </button>
            )}
          </div>

          {parseError && (
            <div className="p-3 rounded-md border border-red-200 bg-red-50 text-red-900 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
              <span>{parseError}</span>
            </div>
          )}

          {preview && (
            <div className="border border-slate-200 rounded-md p-4 space-y-4 bg-slate-50/60">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                <div className="text-xs">
                  <div className="font-semibold text-slate-900">{preview.fileName}</div>
                  <div className="text-[11px] text-slate-500">
                    Exportado em{' '}
                    {new Date(preview.backup.exportedAt).toLocaleString('pt-BR')} por{' '}
                    {preview.backup.exportedBy.name}
                  </div>
                </div>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-emerald-100 text-emerald-900">
                  Arquivo válido
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="bg-white border border-slate-200 rounded p-2.5">
                  <div className="text-[11px] text-slate-500">Relatórios</div>
                  <div className="font-mono font-bold text-base text-slate-900 tabular-nums">
                    {preview.backup.counts.monthlyReports}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded p-2.5">
                  <div className="text-[11px] text-slate-500">Usuários</div>
                  <div className="font-mono font-bold text-base text-slate-900 tabular-nums">
                    {preview.backup.counts.users}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded p-2.5">
                  <div className="text-[11px] text-slate-500">Anos / Unid.</div>
                  <div className="font-mono font-bold text-xs text-slate-900 mt-1">
                    {preview.yearsCovered.length > 0 ? preview.yearsCovered.join(', ') : '—'} ·{' '}
                    {preview.unitsCovered.length} un.
                  </div>
                </div>
              </div>

              {preview.warnings.length > 0 && (
                <div className="p-2.5 rounded border border-amber-200 bg-amber-50 text-amber-900 text-[11px] space-y-1">
                  {preview.warnings.map((w, idx) => (
                    <div key={idx}>• {w}</div>
                  ))}
                </div>
              )}

              {/* Restore Mode Selection */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-800">Modo de Restauração:</div>

                <label
                  className={`flex items-start gap-2.5 p-3 rounded-md border text-xs cursor-pointer transition-colors ${
                    restoreMode === 'merge'
                      ? 'bg-white border-emerald-700 ring-1 ring-emerald-700/20'
                      : 'bg-white/60 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="restoreMode"
                    value="merge"
                    checked={restoreMode === 'merge'}
                    onChange={() => {
                      setRestoreMode('merge');
                      setConfirmReplaceChecked(false);
                    }}
                    disabled={restoring}
                    className="mt-0.5 accent-emerald-800 cursor-pointer"
                  />
                  <div>
                    <div className="font-semibold text-slate-900">
                      Mesclar e Atualizar (Recomendado)
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Restaura todos os relatórios e usuários do arquivo, atualizando os existentes e mantendo eventuais registros mais recentes que não estejam no backup.
                    </div>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-2.5 p-3 rounded-md border text-xs cursor-pointer transition-colors ${
                    restoreMode === 'replace'
                      ? 'bg-amber-50/70 border-amber-600 ring-1 ring-amber-600/20'
                      : 'bg-white/60 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="restoreMode"
                    value="replace"
                    checked={restoreMode === 'replace'}
                    onChange={() => setRestoreMode('replace')}
                    disabled={restoring}
                    className="mt-0.5 accent-amber-700 cursor-pointer"
                  />
                  <div>
                    <div className="font-semibold text-slate-900">
                      Substituição Completa (Espelhar Backup)
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      Grava todo o backup e <strong>remove</strong> do banco relatórios e outros usuários que não existam neste arquivo. Seu próprio usuário Administrador Master atual permanece protegido.
                    </div>
                  </div>
                </label>
              </div>

              {restoreMode === 'replace' && (
                <label className="flex items-start gap-2 p-2.5 rounded border border-amber-300 bg-amber-50 text-xs text-amber-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmReplaceChecked}
                    onChange={(e) => setConfirmReplaceChecked(e.target.checked)}
                    disabled={restoring}
                    className="mt-0.5 accent-amber-700 cursor-pointer"
                  />
                  <span>
                    Confirmo que desejo substituir o estado atual do banco e excluir registros ausentes neste backup.
                  </span>
                </label>
              )}

              <div className="flex items-center justify-between gap-3 pt-1">
                <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>Seu perfil atual permanece protegido.</span>
                </div>

                <button
                  type="button"
                  onClick={handleExecuteRestore}
                  disabled={
                    restoring ||
                    (restoreMode === 'replace' && !confirmReplaceChecked)
                  }
                  className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-md transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap ${
                    restoreMode === 'replace'
                      ? 'bg-amber-700 hover:bg-amber-800'
                      : 'bg-emerald-800 hover:bg-emerald-900'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  {restoring
                    ? progress
                      ? `Restaurando (${progress.done}/${progress.total})...`
                      : 'Restaurando...'
                    : restoreMode === 'replace'
                      ? 'Executar Substituição Completa'
                      : 'Executar Restauração (Mesclar)'}
                </button>
              </div>
            </div>
          )}

          {restoreError && (
            <div className="p-3 rounded-md border border-red-200 bg-red-50 text-red-900 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
              <span>{restoreError}</span>
            </div>
          )}

          {restoreResult && (
            <div className="p-3.5 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-950 text-xs space-y-1.5">
              <div className="font-semibold flex items-center gap-1.5 text-emerald-900">
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                <span>
                  Restauração concluída (
                  {restoreResult.mode === 'replace' ? 'Substituição Completa' : 'Mescla'})
                </span>
              </div>
              <div className="text-[11px] text-emerald-900 space-y-0.5">
                <div>
                  • Relatórios: <strong>{restoreResult.reportsCreated}</strong> criado(s),{' '}
                  <strong>{restoreResult.reportsUpdated}</strong> atualizado(s)
                  {restoreResult.reportsDeleted > 0
                    ? `, ${restoreResult.reportsDeleted} removido(s)`
                    : ''}
                  .
                </div>
                <div>
                  • Usuários: <strong>{restoreResult.usersCreated}</strong> criado(s),{' '}
                  <strong>{restoreResult.usersUpdated}</strong> atualizado(s)
                  {restoreResult.usersDeleted > 0
                    ? `, ${restoreResult.usersDeleted} removido(s)`
                    : ''}
                  .
                </div>
                {restoreResult.protectedSelfSkipped && (
                  <div>• Seu acesso atual de Administrador Master foi preservado sem alterações.</div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
