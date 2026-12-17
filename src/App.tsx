import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  BarChart3,
  ClipboardCheck,
  DatabaseBackup,
  FilePlus2,
  LogOut,
  Mail,
  Menu,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { AdminHomologationView } from './components/AdminHomologationView';
import { AnalyticsDashboardView } from './components/AnalyticsDashboardView';
import { AuthScreen } from './components/AuthScreen';
import { BackupRestoreView } from './components/BackupRestoreView';
import { BpmACrest } from './components/BpmaCrest';
import { DataEntryView } from './components/DataEntryView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AutoNotificationBanner, NotificationsView } from './components/NotificationsView';
import { PendingMatrixView } from './components/PendingMatrixView';
import {
  ALL_SECTIONS,
  COMMAND_SCOPE_LABELS,
  formatSectionsSummary,
  getEffectiveAllowedSections,
  getOperationalUnitById,
  getRegistrationUnitById,
} from './constants/bpma';
import {
  ensureMasterAdminProfile,
  fetchUserProfile,
  subscribeAllUsers,
  subscribeMonthlyReports,
  subscribeUserProfile,
} from './lib/bpmaService';
import { auth } from './lib/firebase';
import { subscribeNotificationDispatches } from './lib/notificationService';
import type {
  MonthlyReport,
  NotificationDispatch,
  OperationalUnitId,
  UserProfile,
} from './types/bpma';

type AppView = 'dashboard' | 'data-entry' | 'pending' | 'notifications' | 'admin' | 'backup';

function MainShell() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [reports, setReports] = useState<MonthlyReport[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [notificationDispatches, setNotificationDispatches] = useState<NotificationDispatch[]>([]);
  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [entryTarget, setEntryTarget] = useState<{
    unitId?: OperationalUnitId;
    year?: number;
    month?: number;
  }>({});

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setProfileLoaded(false);
      if (!user) {
        setProfile(null);
        setReports([]);
        setProfileLoaded(true);
        setAuthReady(true);
        return;
      }

      try {
        await ensureMasterAdminProfile(user);
      } catch (err) {
        console.error(err);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Subscribe to current user's profile doc when signed in
  useEffect(() => {
    if (!firebaseUser) return;
    const unsub = subscribeUserProfile(firebaseUser.uid, (prof) => {
      setProfile(prof);
      setProfileLoaded(true);
      if (prof?.status === 'approved') {
        setActiveView((current) => {
          if (
            prof.role === 'p3' &&
            (current === 'admin' || current === 'backup' || current === 'notifications')
          ) {
            return 'data-entry';
          }
          if (
            prof.role === 'commander' &&
            (current === 'data-entry' ||
              current === 'admin' ||
              current === 'backup' ||
              current === 'notifications')
          ) {
            return 'dashboard';
          }
          return current;
        });
      }
    });
    return () => unsub();
  }, [firebaseUser]);

  // Default starting route on initial approved login (honoring deep links from reminder emails)
  useEffect(() => {
    if (profile?.status !== 'approved') return;

    const params = new URLSearchParams(window.location.search);
    const requestedView = params.get('view');
    const unitParam = params.get('unit');
    const yearParam = Number(params.get('year'));
    const monthParam = Number(params.get('month'));

    if (
      requestedView === 'data-entry' &&
      (profile.role === 'p3' || profile.role === 'master_admin')
    ) {
      const targetUnit =
        profile.role === 'master_admin' && unitParam && getOperationalUnitById(unitParam)
          ? (unitParam as OperationalUnitId)
          : profile.operationalUnitId !== 'none'
            ? profile.operationalUnitId
            : undefined;
      setEntryTarget({
        unitId: targetUnit,
        year: Number.isFinite(yearParam) && yearParam >= 2020 ? yearParam : undefined,
        month: Number.isFinite(monthParam) && monthParam >= 1 && monthParam <= 12 ? monthParam : undefined,
      });
      setActiveView('data-entry');
      window.history.replaceState({}, '', window.location.pathname);
      return;
    }

    setActiveView(profile.role === 'p3' ? 'data-entry' : 'dashboard');
  }, [profile?.uid, profile?.status, profile?.role, profile?.operationalUnitId]);

  // Subscribe to scoped monthly reports only when approved
  useEffect(() => {
    if (!profile || profile.status !== 'approved') {
      setReports([]);
      return;
    }
    const unsub = subscribeMonthlyReports(profile, setReports);
    return () => unsub();
  }, [profile]);

  // Subscribe to users and email dispatch logs for Master Admin auto-notification checks
  useEffect(() => {
    if (!profile || profile.status !== 'approved' || profile.role !== 'master_admin') {
      setAllUsers([]);
      setNotificationDispatches([]);
      return;
    }
    const unsubUsers = subscribeAllUsers(setAllUsers);
    const unsubDispatches = subscribeNotificationDispatches(setNotificationDispatches);
    return () => {
      unsubUsers();
      unsubDispatches();
    };
  }, [profile?.uid, profile?.status, profile?.role]);

  const handleManualRefreshProfile = async () => {
    if (!firebaseUser) return;
    const fresh = await fetchUserProfile(firebaseUser.uid);
    setProfile(fresh);
  };

  if (!authReady || (firebaseUser && !profileLoaded)) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center space-y-3">
          <BpmACrest className="w-16 h-16 mx-auto" />
          <p className="text-xs font-medium text-slate-600">Carregando sistema do 2º BPMA...</p>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !profile || profile.status !== 'approved') {
    return (
      <AuthScreen
        firebaseUser={firebaseUser}
        profile={profile}
        profileLoaded={profileLoaded}
        onRefreshProfile={handleManualRefreshProfile}
      />
    );
  }

  const canEnterData = profile.role === 'p3' || profile.role === 'master_admin';
  const isMasterAdmin = profile.role === 'master_admin';

  const unitLabel =
    profile.operationalUnitId !== 'none'
      ? getOperationalUnitById(profile.operationalUnitId)?.name
      : getRegistrationUnitById(profile.requestedUnitId)?.label;

  const allowedSections = getEffectiveAllowedSections(profile.role, profile.allowedSections);
  const hasAllSections =
    allowedSections.length === ALL_SECTIONS.length &&
    ALL_SECTIONS.every((s) => allowedSections.includes(s));

  const roleLabel =
    profile.role === 'master_admin'
      ? 'Administrador Master'
      : profile.role === 'commander'
        ? 'Comandante'
        : hasAllSections
          ? 'P3 — Todas as seções'
          : `Inserção (${formatSectionsSummary(allowedSections)})`;

  const navItems: { id: AppView; label: string; icon: typeof BarChart3; visible: boolean }[] = [
    {
      id: 'dashboard',
      label: 'Dashboard Estatístico',
      icon: BarChart3,
      visible: true,
    },
    {
      id: 'data-entry',
      label: 'Lançamento Mensal',
      icon: FilePlus2,
      visible: canEnterData,
    },
    {
      id: 'pending',
      label: 'Painel de Pendências',
      icon: ClipboardCheck,
      visible: true,
    },
    {
      id: 'notifications',
      label: 'Notificações (E-mail)',
      icon: Mail,
      visible: isMasterAdmin,
    },
    {
      id: 'admin',
      label: 'Homologação e Usuários',
      icon: ShieldCheck,
      visible: isMasterAdmin,
    },
    {
      id: 'backup',
      label: 'Backup',
      icon: DatabaseBackup,
      visible: isMasterAdmin,
    },
  ];

  const activeNavTitle = navItems.find((n) => n.id === activeView)?.label ?? 'Painel';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 z-30 lg:hidden no-print"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Left Institutional Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-64 bg-white border-r border-slate-200 flex flex-col justify-between transition-transform duration-150 no-print ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div>
          <div className="h-16 px-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <BpmACrest className="w-11 h-11 shrink-0" />
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 truncate">SIGEA · 2º BPMA</div>
                <div className="text-[11px] text-slate-500 truncate">Estatística Ambiental</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="lg:hidden p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              aria-label="Fechar menu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="p-3 space-y-1">
            {navItems
              .filter((item) => item.visible)
              .map((item) => {
                const Icon = item.icon;
                const isActive = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'bg-emerald-50 text-emerald-900 font-semibold'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-emerald-800' : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="space-y-0.5">
            <div className="text-xs font-semibold text-slate-900 truncate">
              {profile.rank} {profile.fullName}
            </div>
            <div className="text-[11px] text-slate-500 truncate">{roleLabel}</div>
            <div className="text-[11px] text-slate-500 truncate">
              {profile.role === 'commander'
                ? COMMAND_SCOPE_LABELS[profile.commandScopeId]
                : unitLabel}
            </div>
          </div>

          <button
            type="button"
            onClick={() => signOut(auth)}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Encerrar Sessão
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md cursor-pointer"
              aria-label="Abrir menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 truncate">
              <span className="font-semibold text-slate-900 whitespace-nowrap">2º BPMA</span>
              <span aria-hidden="true">/</span>
              <span className="text-slate-700 font-medium truncate">{activeNavTitle}</span>
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 shrink-0">
            <span>{roleLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="text-slate-800 font-medium">{unitLabel}</span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {isMasterAdmin && activeView !== 'notifications' && (
            <AutoNotificationBanner
              adminProfile={profile}
              users={allUsers}
              reports={reports}
              dispatches={notificationDispatches}
              onOpenNotificationsPanel={() => setActiveView('notifications')}
            />
          )}

          {activeView === 'dashboard' && (
            <AnalyticsDashboardView profile={profile} reports={reports} />
          )}

          {activeView === 'data-entry' && canEnterData && (
            <DataEntryView
              profile={profile}
              reports={reports}
              initialUnitId={entryTarget.unitId}
              initialYear={entryTarget.year}
              initialMonth={entryTarget.month}
            />
          )}

          {activeView === 'pending' && (
            <PendingMatrixView
              profile={profile}
              reports={reports}
              onOpenDataEntry={(unitId, year, month) => {
                setEntryTarget({ unitId, year, month });
                setActiveView('data-entry');
              }}
            />
          )}

          {activeView === 'notifications' && isMasterAdmin && (
            <NotificationsView
              adminProfile={profile}
              users={allUsers}
              reports={reports}
              dispatches={notificationDispatches}
            />
          )}

          {activeView === 'admin' && isMasterAdmin && (
            <AdminHomologationView adminProfile={profile} />
          )}

          {activeView === 'backup' && isMasterAdmin && (
            <BackupRestoreView adminProfile={profile} />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainShell />
    </ErrorBoundary>
  );
}
