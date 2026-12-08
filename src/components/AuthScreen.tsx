import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  ALL_SECTIONS,
  MASTER_ADMIN_EMAIL,
  RANKS,
  REGISTRATION_UNITS,
  SECTIONS,
  formatSectionsSummary,
  getRegistrationUnitById,
} from '../constants/bpma';
import { createPendingUserProfile } from '../lib/bpmaService';
import { auth, googleProvider } from '../lib/firebase';
import type {
  IndicatorSection,
  RequestedRole,
  RequestedUnitId,
  UserProfile,
} from '../types/bpma';
import { BpmACrest } from './BpmaCrest';

interface AuthScreenProps {
  firebaseUser: User | null;
  profile: UserProfile | null;
  profileLoaded: boolean;
  onRefreshProfile: () => void;
}

function mapFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'E-mail ou senha inválidos. Verifique suas credenciais.';
    case 'auth/email-already-in-use':
      return 'Este e-mail já está cadastrado. Utilize a aba "Entrar".';
    case 'auth/weak-password':
      return 'A senha deve conter no mínimo 6 caracteres.';
    case 'auth/invalid-email':
      return 'Informe um endereço de e-mail válido.';
    case 'auth/operation-not-allowed':
      return 'O provedor E-mail/Senha ainda não foi habilitado no Console Firebase (Authentication → Sign-in method → E-mail/senha). Enquanto isso, o Administrador Master pode acessar via Conta Google.';
    case 'auth/popup-closed-by-user':
      return 'Janela de autenticação Google fechada antes da conclusão.';
    case 'auth/unauthorized-domain':
      return `Domínio "${window.location.hostname}" não autorizado no Firebase. Adicione-o em Firebase Console → Authentication → Settings → Authorized domains.`;
    case 'auth/too-many-requests':
      return 'Muitas tentativas seguidas. Aguarde alguns instantes e tente novamente.';
    default:
      return err instanceof Error ? err.message : 'Erro ao autenticar.';
  }
}

export function AuthScreen({
  firebaseUser,
  profile,
  profileLoaded,
  onRefreshProfile,
}: AuthScreenProps) {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [googleEmail, setGoogleEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [rank, setRank] = useState(RANKS[10]); // 3º Sgt PM
  const [requestedUnitId, setRequestedUnitId] = useState<RequestedUnitId>('chapeco_matriz');
  const [requestedRole, setRequestedRole] = useState<RequestedRole>('p3');
  const [requestedSections, setRequestedSections] = useState<IndicatorSection[]>([...ALL_SECTIONS]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const selectedNode = getRegistrationUnitById(requestedUnitId);
  const allSectionsSelected = ALL_SECTIONS.every((s) => requestedSections.includes(s));

  const toggleAllSections = () => {
    setRequestedSections(allSectionsSelected ? [] : [...ALL_SECTIONS]);
  };

  const toggleSection = (sectionId: IndicatorSection) => {
    setRequestedSections((prev) =>
      prev.includes(sectionId)
        ? prev.filter((s) => s !== sectionId)
        : ALL_SECTIONS.filter((s) => s === sectionId || prev.includes(s)),
    );
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    if (fullName.trim().length < 3) {
      setErrorMsg('Informe seu nome completo.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('A senha deve ter no mínimo 6 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('As senhas digitadas não conferem.');
      return;
    }
    if (requestedRole === 'p3' && requestedSections.length === 0) {
      setErrorMsg('Selecione ao menos uma seção (P3, FAUNA, SETEC, GEA, P1) ou marque Todas.');
      return;
    }

    setLoading(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await createPendingUserProfile({
        user: cred.user,
        fullName,
        rank,
        email: email.trim(),
        requestedUnitId,
        requestedRole,
        requestedSections: requestedRole === 'p3' ? requestedSections : [],
      });
      try {
        await sendEmailVerification(cred.user);
      } catch {
        // Non-blocking verification mail
      }
      setInfoMsg('Solicitação registrada e enviada para homologação do Administrador Master.');
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setInfoMsg('');
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteGoogleProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    const resolvedEmail = (
      firebaseUser.email ||
      firebaseUser.providerData?.find((p) => p.email)?.email ||
      googleEmail
    ).trim();
    if (resolvedEmail.length < 5 || !resolvedEmail.includes('@')) {
      setErrorMsg('Informe um e-mail funcional válido para concluir o cadastro.');
      return;
    }
    if (requestedRole === 'p3' && requestedSections.length === 0) {
      setErrorMsg('Selecione ao menos uma seção (P3, FAUNA, SETEC, GEA, P1) ou marque Todas.');
      return;
    }
    setErrorMsg('');
    setLoading(true);
    try {
      await createPendingUserProfile({
        user: firebaseUser,
        fullName: fullName.trim() || firebaseUser.displayName || '',
        rank,
        email: resolvedEmail,
        requestedUnitId,
        requestedRole,
        requestedSections: requestedRole === 'p3' ? requestedSections : [],
      });
      onRefreshProfile();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha ao salvar solicitação.');
    } finally {
      setLoading(false);
    }
  };

  const renderSectionSelector = () => {
    if (requestedRole !== 'p3') return null;
    return (
      <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-slate-800">
              Seções para Inserção de Dados
            </div>
            <p className="text-[11px] text-slate-500">
              Informe se você lançará apenas uma seção específica ou todas da unidade.
            </p>
          </div>
          <button
            type="button"
            onClick={toggleAllSections}
            className={`px-2.5 py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer whitespace-nowrap ${
              allSectionsSelected
                ? 'bg-emerald-800 text-white border-emerald-800'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
            }`}
          >
            {allSectionsSelected ? 'Todas selecionadas (01–33)' : 'Selecionar Todas (01–33)'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {SECTIONS.map((sec) => {
            const checked = requestedSections.includes(sec.id);
            return (
              <label
                key={sec.id}
                className={`flex items-center justify-between gap-2 px-3 py-2 rounded border text-xs cursor-pointer transition-colors ${
                  checked
                    ? 'bg-white border-emerald-700 text-slate-900'
                    : 'bg-white/70 border-slate-200 text-slate-600 hover:border-slate-300'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleSection(sec.id)}
                    className="h-3.5 w-3.5 accent-emerald-800 rounded cursor-pointer shrink-0"
                  />
                  <span className="font-semibold truncate">{sec.id}</span>
                </span>
                <span className="font-mono text-[11px] text-slate-500 shrink-0 tabular-nums">
                  {sec.range}
                </span>
              </label>
            );
          })}
        </div>
      </div>
    );
  };

  // Special case: Master Admin signed up with email/password but hasn't verified email yet
  if (
    firebaseUser &&
    firebaseUser.email?.toLowerCase() === MASTER_ADMIN_EMAIL.toLowerCase() &&
    !firebaseUser.emailVerified
  ) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white border border-slate-200 rounded-lg p-8 space-y-6">
          <div className="flex items-center gap-3">
            <BpmACrest className="w-14 h-14 shrink-0" />
            <div>
              <h1 className="text-lg font-bold text-slate-900">Verificação de Administrador Master</h1>
              <p className="text-xs text-slate-500">SIGEA · 2º Batalhão de Polícia Militar Ambiental</p>
            </div>
          </div>

          <div className="bg-amber-50 border border-amber-200 rounded-md p-4 text-sm text-amber-900 space-y-2">
            <p className="font-medium">Confirme seu e-mail para liberar privilégios administrativos</p>
            <p className="text-xs text-amber-800 leading-relaxed">
              Para segurança do sistema, o acesso administrativo de <strong>{firebaseUser.email}</strong> exige verificação de e-mail ou login direto via Conta Google.
            </p>
          </div>

          {infoMsg && <p className="text-xs text-emerald-700 font-medium">{infoMsg}</p>}
          {errorMsg && <p className="text-xs text-red-600 font-medium">{errorMsg}</p>}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={async () => {
                setLoading(true);
                setErrorMsg('');
                try {
                  await sendEmailVerification(firebaseUser);
                  setInfoMsg('E-mail de verificação reenviado. Verifique sua caixa de entrada.');
                } catch (err) {
                  setErrorMsg(mapFirebaseAuthError(err));
                } finally {
                  setLoading(false);
                }
              }}
              disabled={loading}
              className="px-4 py-2 text-sm font-medium text-white bg-emerald-800 rounded-md hover:bg-emerald-900 transition-colors cursor-pointer whitespace-nowrap"
            >
              Reenviar e-mail de verificação
            </button>
            <button
              type="button"
              onClick={async () => {
                await firebaseUser.reload();
                onRefreshProfile();
              }}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              Já verifiquei, atualizar
            </button>
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="px-3 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Sair
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Signed in with Firebase Auth, waiting to submit initial registration profile (e.g. Google login first time)
  if (firebaseUser && profileLoaded && !profile) {
    const detectedGoogleEmail =
      firebaseUser.email || firebaseUser.providerData?.find((p) => p.email)?.email || '';
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-xl w-full bg-white border border-slate-200 rounded-lg p-8 space-y-6">
          <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div className="flex items-center gap-3">
              <BpmACrest className="w-14 h-14 shrink-0" />
              <div>
                <h1 className="text-lg font-bold text-slate-900">Completar Solicitação de Acesso</h1>
                <p className="text-xs text-slate-500">
                  Conectado como {detectedGoogleEmail || firebaseUser.displayName || 'Conta Google'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sair
            </button>
          </div>

          <form onSubmit={handleCompleteGoogleProfile} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Posto / Graduação</label>
                <select
                  value={rank}
                  onChange={(e) => setRank(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                >
                  {RANKS.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Nome Completo</label>
                <input
                  type="text"
                  required
                  value={fullName || firebaseUser.displayName || ''}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ex.: João Silva"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
            </div>

            {!detectedGoogleEmail && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">E-mail Funcional</label>
                <input
                  type="email"
                  required
                  value={googleEmail}
                  onChange={(e) => setGoogleEmail(e.target.value)}
                  placeholder="nome@pm.sc.gov.br"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
                <p className="mt-1 text-xs text-slate-500">
                  Sua conta Google não informou o endereço de e-mail. Digite seu e-mail funcional para concluir o cadastro.
                </p>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Unidade / Organização</label>
              <select
                value={requestedUnitId}
                onChange={(e) => setRequestedUnitId(e.target.value as RequestedUnitId)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
              >
                {REGISTRATION_UNITS.map((u) => (
                  <option key={u.id} value={u.id}>{u.label}</option>
                ))}
              </select>
              {selectedNode && (
                <p className="mt-1 text-xs text-slate-500">{selectedNode.description}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Perfil Solicitado</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setRequestedRole('p3')}
                  className={`p-3 text-left border rounded-md transition-colors cursor-pointer ${
                    requestedRole === 'p3'
                      ? 'border-emerald-700 bg-emerald-50/60 text-slate-900'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                  }`}
                >
                  <div className="text-sm font-semibold">Lançamento de Dados (P3 / Seções)</div>
                  <div className="text-xs text-slate-500 mt-0.5">Insere e edita dados apenas da própria unidade</div>
                </button>
                <button
                  type="button"
                  onClick={() => setRequestedRole('commander')}
                  className={`p-3 text-left border rounded-md transition-colors cursor-pointer ${
                    requestedRole === 'commander'
                      ? 'border-emerald-700 bg-emerald-50/60 text-slate-900'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                  }`}
                >
                  <div className="text-sm font-semibold">Comandante — Estatística</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Visualiza dashboards e relatórios da alçada</div>
                </button>
              </div>
            </div>

            {renderSectionSelector()}

            {errorMsg && (
              <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md p-3">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 transition-colors disabled:opacity-60 cursor-pointer"
            >
              {loading ? 'Enviando solicitação...' : 'Enviar para Homologação do Master'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Signed in, profile is pending or rejected
  if (firebaseUser && profile && profile.status !== 'approved') {
    const unitInfo = getRegistrationUnitById(profile.requestedUnitId);
    const isRejected = profile.status === 'rejected';
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white border border-slate-200 rounded-lg p-8 space-y-6">
          <div className="flex items-center gap-3 border-b border-slate-200 pb-4">
            <BpmACrest className="w-14 h-14 shrink-0" />
            <div>
              <h1 className="text-lg font-bold text-slate-900">SIGEA — 2º BPMA</h1>
              <p className="text-xs text-slate-500">Controle de Homologação de Acesso</p>
            </div>
          </div>

          <div
            className={`p-4 rounded-md border flex items-start gap-3 ${
              isRejected
                ? 'bg-red-50 border-red-200 text-red-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            {isRejected ? (
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-600" />
            ) : (
              <Clock className="w-5 h-5 shrink-0 mt-0.5 text-amber-600" />
            )}
            <div className="space-y-1 text-sm">
              <p className="font-semibold">
                {isRejected
                  ? 'Solicitação de cadastro não homologada'
                  : 'Cadastro aguardando homologação do Administrador Master'}
              </p>
              <p className="text-xs leading-relaxed">
                {isRejected
                  ? profile.rejectionReason || 'Entre em contato com o Administrador Master do 2º BPMA para regularização.'
                  : 'Sua conta foi registrada com sucesso. Assim que o Administrador Master validar sua unidade e perfil, o acesso ao sistema será liberado automaticamente.'}
              </p>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-md p-4 space-y-2 text-xs">
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Militar / Servidor</span>
              <span className="font-medium text-slate-900">{profile.rank} {profile.fullName}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">E-mail</span>
              <span className="font-mono text-slate-900">{profile.email}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Unidade Solicitada</span>
              <span className="font-medium text-slate-900 text-right">{unitInfo?.label ?? profile.requestedUnitId}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Perfil Solicitado</span>
              <span className="font-medium text-slate-900">
                {profile.requestedRole === 'commander' ? 'Comandante (Estatística)' : 'Operador de Lançamento'}
              </span>
            </div>
            {profile.requestedRole === 'p3' && (
              <div className="flex justify-between gap-4">
                <span className="text-slate-500">Seções Solicitadas</span>
                <span className="font-medium text-slate-900 text-right">
                  {formatSectionsSummary(profile.requestedSections)}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={onRefreshProfile}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Verificar Aprovação
            </button>
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sair da Conta
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Unauthenticated Login / First-Access Registration Screen
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Institutional Panel */}
      <div className="lg:w-5/12 bg-emerald-950 text-white p-8 lg:p-12 flex flex-col justify-between">
        <div className="space-y-8">
          <div className="flex items-center gap-3.5">
            <BpmACrest className="w-16 h-16 shrink-0" />
            <div>
              <div className="text-xs font-medium text-emerald-300 tracking-wide">
                Polícia Militar de Santa Catarina
              </div>
              <div className="text-xl font-bold tracking-tight text-white">
                2º Batalhão de Polícia Militar Ambiental
              </div>
            </div>
          </div>

          <div className="space-y-4 max-w-md">
            <h1 className="text-3xl font-bold tracking-tight text-white leading-tight [text-wrap:balance]">
              Sistema de Dados e Estatísticas Operacionais
            </h1>
            <p className="text-sm text-emerald-100/85 leading-relaxed">
              Plataforma oficial para consolidação mensal dos 33 indicadores das seções P3, FAUNA, SETEC, GEA e P1 em todas as unidades subordinadas ao 2º BPMA.
            </p>
          </div>

          <div className="border-t border-emerald-800/80 pt-6 space-y-3 text-xs text-emerald-100/80">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>Acesso restrito mediante homologação prévia do Administrador Master.</span>
            </div>
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>Lançamento mensal isolado por unidade (responsáveis de seção) e visão hierárquica de comando (Matriz, 1ª, 2ª e 3ª CIAs).</span>
            </div>
          </div>
        </div>

        <div className="pt-8 text-xs text-emerald-300/75">
          2º BPMA · Chapecó · Concórdia · S. M. Oeste · Lages · Curitibanos · Joaçaba · Canoinhas · Caçador · Porto União
        </div>
      </div>

      {/* Right Auth Form Panel */}
      <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-lg bg-white border border-slate-200 rounded-lg p-6 sm:p-8 space-y-6">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setErrorMsg('');
                setInfoMsg('');
              }}
              className={`flex-1 py-2 px-3 text-sm font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'login'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Entrar no Sistema
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('register');
                setErrorMsg('');
                setInfoMsg('');
              }}
              className={`flex-1 py-2 px-3 text-sm font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'register'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Primeiro Acesso (Cadastro)
            </button>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2.5 p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-md">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span className="leading-relaxed">{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="flex items-start gap-2.5 p-3 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-md">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
              <span className="leading-relaxed">{infoMsg}</span>
            </div>
          )}

          {tab === 'login' ? (
            <div className="space-y-5">
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">E-mail Funcional</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nome@pm.sc.gov.br"
                      className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Senha</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Digite sua senha"
                      className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {loading ? 'Autenticando...' : 'Entrar'}
                </button>
              </form>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-slate-200" />
                <span className="mx-3 text-xs text-slate-400">ou acesso via Google</span>
                <div className="flex-grow border-t border-slate-200" />
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={loading}
                className="w-full py-2.5 px-4 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors disabled:opacity-60 cursor-pointer flex items-center justify-center gap-2"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"/>
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"/>
                  <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"/>
                  <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"/>
                </svg>
                Entrar com Conta Google
              </button>
            </div>
          ) : (
            <form onSubmit={handleRegister} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Posto / Graduação</label>
                  <select
                    value={rank}
                    onChange={(e) => setRank(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  >
                    {RANKS.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nome Completo</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Nome de guerra / completo"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">E-mail Funcional</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nome@pm.sc.gov.br"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Senha</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Confirmar Senha</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repita a senha"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Unidade de Lotação / Comando</label>
                <select
                  value={requestedUnitId}
                  onChange={(e) => setRequestedUnitId(e.target.value as RequestedUnitId)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                >
                  {REGISTRATION_UNITS.map((u) => (
                    <option key={u.id} value={u.id}>{u.label}</option>
                  ))}
                </select>
                {selectedNode && (
                  <p className="mt-1 text-xs text-slate-500">{selectedNode.description}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Perfil Solicitado</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setRequestedRole('p3')}
                    className={`p-3 text-left border rounded-md transition-colors cursor-pointer ${
                      requestedRole === 'p3'
                        ? 'border-emerald-700 bg-emerald-50/70 text-slate-900'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    <div className="text-xs font-semibold">Lançamento de Dados (P3 / Seções)</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">Preenchimento mensal por seção ou unidade</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRequestedRole('commander')}
                    className={`p-3 text-left border rounded-md transition-colors cursor-pointer ${
                      requestedRole === 'commander'
                        ? 'border-emerald-700 bg-emerald-50/70 text-slate-900'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    <div className="text-xs font-semibold">Comandante — Estatística</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">Dashboards da alçada hierárquica</div>
                  </button>
                </div>
              </div>

              {renderSectionSelector()}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 transition-colors disabled:opacity-60 cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <UserPlus className="w-4 h-4" />
                {loading ? 'Enviando cadastro...' : 'Solicitar Cadastro'}
              </button>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-slate-200" />
                <span className="mx-3 text-xs text-slate-400">ou cadastrar com Google</span>
                <div className="flex-grow border-t border-slate-200" />
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={loading}
                className="w-full py-2.5 px-4 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors disabled:opacity-60 cursor-pointer flex items-center justify-center gap-2"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"/>
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"/>
                  <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"/>
                  <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"/>
                </svg>
                Primeiro Acesso com Conta Google
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
