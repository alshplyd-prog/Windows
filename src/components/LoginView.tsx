import React, { useState, useEffect, useRef } from 'react';
import { UserCheck, Shield, KeyRound, ArrowRight, Sparkles, Lock, X, User, Eye, EyeOff } from 'lucide-react';
import { SalesRepresentative, Language } from '../types';
import { DEFAULT_REPS } from '../data/initialContracts';
import { normalizePin, isPinMatching } from '../lib/pinUtils';
import { fetchWithFallback } from '../lib/apiConfig';
import { getLocalCache } from '../lib/postgresClient';

interface LoginViewProps {
  onLogin: (rep: SalesRepresentative) => void;
  reps: SalesRepresentative[];
  lang: Language;
  onViewSplash?: () => void;
  onRefreshReps?: () => void;
}

const findAdminRep = (list: SalesRepresentative[]): SalesRepresentative | null => {
  if (!list || list.length === 0) return DEFAULT_REPS[0] || null;
  return (
    list.find(
      (r) => r.role === 'admin' || r.id === 'rep-1' || (r.name && r.name.includes('ضياء'))
    ) || list[0]
  );
};

export const LoginView: React.FC<LoginViewProps> = ({ onLogin, reps, lang, onViewSplash }) => {
  const isAr = lang === 'ar';
  const activeRepsList = React.useMemo(() => {
    const list = reps && Array.isArray(reps) && reps.length > 0 ? [...reps] : [...DEFAULT_REPS];
    return list.sort((a, b) => {
      if (a.id === 'rep-1' || a.role === 'admin') return -1;
      if (b.id === 'rep-1' || b.role === 'admin') return 1;
      return (a.name || '').localeCompare(b.name || '', 'ar');
    });
  }, [reps]);

  // Default directly to the Admin account PIN prompt on every app launch
  const [pinModalRep, setPinModalRep] = useState<SalesRepresentative | null>(() =>
    findAdminRep(activeRepsList)
  );
  const [pinCode, setPinCode] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [error, setError] = useState('');
  const pinInputRef = useRef<HTMLInputElement>(null);

  const handlePinSubmitRef = useRef<() => void>(() => {});

  const focusPinInput = React.useCallback(() => {
    try {
      window.focus();
    } catch {}
    const el = pinInputRef.current;
    if (el) {
      try {
        if (document.activeElement !== el) {
          el.focus({ preventScroll: true });
        }
      } catch {
        el.focus();
      }
    }
  }, []);

  // Keep selected account synced with latest rep details from PostgreSQL
  useEffect(() => {
    setPinModalRep((prev) => {
      if (!prev) return null;
      const updated = activeRepsList.find(
        (r) => r.id === prev.id || (r.name && prev.name && r.name.trim() === prev.name.trim())
      );
      return updated || prev;
    });
  }, [activeRepsList]);

  // Focus the PIN input immediately on mount, on window focus, and after paint
  useEffect(() => {
    if (!pinModalRep) return;

    focusPinInput();
    const rafId = window.requestAnimationFrame(focusPinInput);
    const t1 = window.setTimeout(focusPinInput, 50);
    const t2 = window.setTimeout(focusPinInput, 180);
    const t3 = window.setTimeout(focusPinInput, 450);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        focusPinInput();
      }
    };

    window.addEventListener('focus', focusPinInput);
    window.addEventListener('pageshow', focusPinInput);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.removeEventListener('focus', focusPinInput);
      window.removeEventListener('pageshow', focusPinInput);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [pinModalRep?.id, focusPinInput]);

  // Keyboard shortcuts & instant typing capture even if browser/window focus hadn't settled on the input yet
  useEffect(() => {
    if (!pinModalRep) return;

    const handleWindowKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPinModalRep(null);
        setError('');
        return;
      }

      // If input already has focus, let native input & form submit handle everything cleanly
      if (document.activeElement === pinInputRef.current) {
        return;
      }

      if (e.key === 'Enter') {
        e.preventDefault();
        focusPinInput();
        handlePinSubmitRef.current();
        return;
      }

      if (e.key === 'Backspace') {
        e.preventDefault();
        setError('');
        setPinCode((prev) => prev.slice(0, -1));
        focusPinInput();
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setError('');
        const normalizedChar = e.key
          .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
          .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
        setPinCode((prev) => (prev.length < 16 ? prev + normalizedChar : prev));
        focusPinInput();
      }
    };

    window.addEventListener('keydown', handleWindowKeyDown);
    return () => window.removeEventListener('keydown', handleWindowKeyDown);
  }, [pinModalRep, focusPinInput]);

  const handleSelectRep = (rep: SalesRepresentative) => {
    setPinModalRep(rep);
    setPinCode('');
    setShowPin(false);
    setError('');
  };

  const isRepPinValid = (enteredPin: string, candidateRep?: SalesRepresentative | null): boolean => {
    if (!candidateRep) return false;
    if (isPinMatching(enteredPin, candidateRep.code)) return true;

    const normStored = normalizePin(candidateRep.code);
    const normEntered = normalizePin(enteredPin);
    const isAdminDhia =
      candidateRep.id === 'rep-1' ||
      (candidateRep.name && candidateRep.name.includes('ضياء'));

    // Upstream /api/reps sometimes masks PINs as '0000'; fall back to known default PINs in that case
    if (!normStored || normStored === '0000') {
      const defMatch = DEFAULT_REPS.find(
        (d) =>
          d.id === candidateRep.id ||
          (d.name && candidateRep.name && d.name.trim() === candidateRep.name.trim())
      );
      if (defMatch && isPinMatching(normEntered, defMatch.code)) {
        return true;
      }
    }

    // For admin rep-1 (ضياء المحاسب), support both '7351' (DEFAULT_REPS) and '4444' (server seed) unless changed to another custom PIN
    if (isAdminDhia && (!normStored || normStored === '0000' || normStored === '4444' || normStored === '7351')) {
      if (normEntered === '7351' || normEntered === '4444') {
        return true;
      }
    }

    return false;
  };

  const handlePinSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError('');

    if (!pinModalRep) return;

    const normalizedEnteredPin = normalizePin(pinCode);
    if (!normalizedEnteredPin) {
      setError(isAr ? 'يرجى إدخال الرمز السري الخاص بالحساب' : 'Please enter PIN code');
      pinInputRef.current?.focus();
      return;
    }

    // 1. Check against latest rep from props
    const currentFromProps = reps.find(
      (r) => r.id === pinModalRep.id || (r.name && r.name.toLowerCase() === pinModalRep.name.toLowerCase())
    );
    const targetRep = currentFromProps || pinModalRep;

    if (isRepPinValid(normalizedEnteredPin, targetRep) || isRepPinValid(normalizedEnteredPin, pinModalRep)) {
      onLogin({ ...targetRep, code: normalizedEnteredPin });
      return;
    }

    // 2. Check local storage cache in case reps were updated in background
    try {
      const cachedReps = getLocalCache<SalesRepresentative>('reps');
      const cachedMatch = cachedReps.find(
        (r) => r.id === pinModalRep.id || (r.name && r.name.toLowerCase() === pinModalRep.name.toLowerCase())
      );
      if (cachedMatch && isRepPinValid(normalizedEnteredPin, cachedMatch)) {
        onLogin({ ...cachedMatch, code: normalizedEnteredPin });
        return;
      }
    } catch (cacheErr) {}

    // 3. Fallback: Quick live verification with remote PostgreSQL server via fetchWithFallback
    try {
      const res = await fetchWithFallback('/api/reps', undefined, 12000);
      if (res && res.ok) {
        const freshReps: SalesRepresentative[] = await res.json();
        if (Array.isArray(freshReps)) {
          const freshMatch = freshReps.find(
            (r) => r.id === pinModalRep.id || (r.name && r.name.toLowerCase() === pinModalRep.name.toLowerCase())
          );
          if (freshMatch && isRepPinValid(normalizedEnteredPin, freshMatch)) {
            onLogin({ ...freshMatch, code: normalizedEnteredPin });
            return;
          }
        }
      }
    } catch (fetchErr) {
      // offline or network error, proceed to show error
    }

    setError(isAr ? `رمز الأمان غير صحيح لحساب (${pinModalRep.name})!` : 'Incorrect PIN code!');
    pinInputRef.current?.focus();
    pinInputRef.current?.select();
  };

  handlePinSubmitRef.current = () => {
    void handlePinSubmit();
  };

  const handlePinInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError('');
    const normalizedDigits = e.target.value
      .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
    setPinCode(normalizedDigits);
  };

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex items-center justify-center p-4 relative overflow-hidden dir-rtl">
      {/* Background Decorative Blur Gradients */}
      <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-blue-600/20 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-indigo-600/20 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md relative z-10">
        {/* Logo Branding */}
        <div className="text-center mb-6">
          <div className="inline-flex flex-col items-center justify-center mb-3">
            <button
              type="button"
              onClick={onViewSplash}
              title={isAr ? 'عرض الشاشة الافتتاحية' : 'View Splash Screen'}
              className="relative group cursor-pointer transition-transform active:scale-95"
            >
              <img
                src="/app-logo.jpg"
                alt="الكرار للتقسيط للموبايل"
                referrerPolicy="no-referrer"
                className="w-24 h-24 rounded-3xl object-cover shadow-2xl border-2 border-teal-500/40 p-0.5 bg-slate-800 group-hover:border-teal-400 transition-colors"
                onError={(e) => {
                  const target = e.target as HTMLImageElement;
                  if (!target.src.includes('data:image')) {
                    target.src = '/icon.png';
                  }
                }}
              />
              <span className="absolute -bottom-2 px-2 py-0.5 rounded-full bg-teal-500/90 text-slate-950 font-black text-[10px] shadow-md flex items-center gap-1 left-1/2 -translate-x-1/2 whitespace-nowrap">
                <Sparkles className="w-2.5 h-2.5" />
                {isAr ? 'افتتاحية التطبيق' : 'Splash'}
              </span>
            </button>
          </div>
          <h1 className="text-2xl font-black text-white tracking-wide mb-1">
            {isAr ? 'الكرار للتقسيط للموبايل' : 'Al-Karrar Installment'}
          </h1>
          <p className="text-xs text-teal-300 font-bold tracking-wider uppercase mb-0.5">
            Taqseetak Financial Solutions
          </p>
          <p className="text-xs text-slate-400 font-medium">
            {isAr ? 'تسجيل الدخول للنظام (المدير والمندوبين)' : 'Manager & Sales Representative Login'}
          </p>
        </div>

        {/* Main Account Switcher Card */}
        <div className="bg-slate-800/90 border border-slate-700/80 rounded-3xl p-6 md:p-8 shadow-2xl backdrop-blur-xl">
          <div className="space-y-4">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-extrabold text-slate-300 flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-blue-400" />
                {isAr ? 'اختر الحساب لفتح نافذة الرمز السري:' : 'Select Account to Enter PIN:'}
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/30">
                {isAr ? 'مربوط بـ PostgreSQL' : 'Synced with PostgreSQL'}
              </span>
            </div>

            {/* Accounts Cards Grid */}
            <div className="grid grid-cols-1 gap-2.5 max-h-80 overflow-y-auto pr-1">
              {activeRepsList.map((rep) => (
                <button
                  key={rep.id}
                  type="button"
                  onClick={() => handleSelectRep(rep)}
                  className={`flex items-center justify-between p-4 rounded-2xl text-right transition-all group cursor-pointer active:scale-98 shadow-sm border ${
                    rep.role === 'admin'
                      ? 'bg-amber-950/20 hover:bg-amber-950/30 border-amber-500/40 hover:border-amber-400'
                      : rep.role === 'supervisor'
                      ? 'bg-red-950/20 hover:bg-red-950/30 border-red-500/40 hover:border-red-400'
                      : 'bg-slate-900/60 hover:bg-blue-950/50 border-slate-700/80 hover:border-blue-500/80'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    {rep.avatarUrl ? (
                      <img src={rep.avatarUrl} alt={rep.name} className="w-11 h-11 rounded-2xl object-cover border-2 border-teal-500/50 shadow-sm shrink-0" />
                    ) : (
                      <div
                        className={`p-2.5 rounded-2xl border ${
                          rep.role === 'admin'
                            ? 'bg-amber-500/20 text-amber-400 border-amber-500/30'
                            : rep.role === 'supervisor'
                            ? 'bg-red-500/20 text-red-400 border-red-500/30'
                            : 'bg-blue-500/20 text-blue-400 border-blue-500/30'
                        }`}
                      >
                        {rep.role === 'admin' || rep.role === 'supervisor' ? (
                          <Shield className="w-5 h-5" />
                        ) : (
                          <User className="w-5 h-5" />
                        )}
                      </div>
                    )}
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-sm font-black transition-colors ${
                            rep.role === 'admin'
                              ? 'text-amber-300 group-hover:text-amber-200'
                              : rep.role === 'supervisor'
                              ? 'text-red-300 group-hover:text-red-200'
                              : 'text-white group-hover:text-blue-300'
                          }`}
                        >
                          {rep.name}
                        </span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-md font-bold ${
                            rep.role === 'admin'
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                              : rep.role === 'supervisor'
                              ? 'bg-red-500/20 text-red-300 border border-red-500/30'
                              : 'bg-blue-500/20 text-blue-300'
                          }`}
                        >
                          {rep.role === 'admin'
                            ? isAr
                              ? 'مدير التطبيق'
                              : 'Admin'
                            : rep.role === 'supervisor'
                            ? isAr
                              ? 'مسؤول'
                              : 'Supervisor'
                            : isAr
                            ? 'مندوب'
                            : 'Rep'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1">
                        <Lock className="w-3 h-3 text-slate-500" />
                        <span>{isAr ? 'انقر للرقم السري' : 'Click to enter PIN'}</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="p-2 rounded-xl bg-slate-800 text-slate-300 group-hover:bg-blue-600 group-hover:text-white transition-all">
                      <KeyRound className="w-4 h-4" />
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer info */}
        <p className="text-center text-[11px] text-slate-500 mt-6">
          {isAr ? 'تطبيق مبيعات بالتقسيط اليومي • إدارة التحصيل والمخزن' : 'Daily Sales & Collection Management System'}
        </p>
      </div>

      {/* Dedicated PIN Code Popup Modal Window (Direct Laptop Keyboard Input — Auto-Focused) */}
      {pinModalRep && (
        <div
          onPointerDown={(e) => {
            const target = e.target as HTMLElement | null;
            if (target && !target.closest('button') && target !== pinInputRef.current) {
              window.requestAnimationFrame(focusPinInput);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-md"
        >
          <div className="bg-slate-900 border border-slate-700/90 rounded-3xl w-full max-w-sm shadow-2xl p-5 sm:p-6 relative dir-rtl">
            <button
              type="button"
              onClick={() => {
                setPinModalRep(null);
                setError('');
              }}
              title={isAr ? 'تغيير الحساب' : 'Change Account'}
              className="absolute top-3.5 left-3.5 p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>

            {/* Account Info Header */}
            <div className="text-center mb-5 mt-1">
              {pinModalRep.avatarUrl ? (
                <div className="inline-block relative mb-3">
                  <img
                    src={pinModalRep.avatarUrl}
                    alt={pinModalRep.name}
                    referrerPolicy="no-referrer"
                    className="w-20 h-20 rounded-3xl object-cover border-4 border-amber-500/60 shadow-xl"
                  />
                </div>
              ) : (
                <div
                  className={`inline-flex p-3.5 rounded-2xl mb-3 border ${
                    pinModalRep.role === 'admin'
                      ? 'bg-amber-500/20 text-amber-400 border-amber-500/30'
                      : pinModalRep.role === 'supervisor'
                      ? 'bg-red-500/20 text-red-400 border-red-500/30'
                      : 'bg-blue-500/20 text-blue-400 border-blue-500/30'
                  }`}
                >
                  {pinModalRep.role === 'admin' || pinModalRep.role === 'supervisor' ? (
                    <Shield className="w-8 h-8" />
                  ) : (
                    <UserCheck className="w-8 h-8" />
                  )}
                </div>
              )}
              <div className="flex items-center justify-center gap-2">
                <h3 className="text-lg font-black text-white">{pinModalRep.name}</h3>
                {pinModalRep.role === 'admin' && (
                  <span className="text-[10px] px-2 py-0.5 rounded-md font-black bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    {isAr ? 'المدير' : 'Admin'}
                  </span>
                )}
              </div>
              <p className="text-xs text-amber-400 font-bold mt-1 flex items-center justify-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                <span>{isAr ? 'أدخل الرمز السري مباشرة من الكيبورد:' : 'Type PIN from keyboard to unlock:'}</span>
              </p>
            </div>

            {/* Direct Keyboard PIN Input */}
            <form onSubmit={handlePinSubmit} className="space-y-4">
              <div className="relative">
                <input
                  ref={(el) => {
                    pinInputRef.current = el;
                    if (el && document.activeElement !== el) {
                      try {
                        el.focus({ preventScroll: true });
                      } catch {
                        el.focus();
                      }
                    }
                  }}
                  type={showPin ? 'text' : 'password'}
                  autoFocus
                  autoComplete="current-password"
                  maxLength={16}
                  value={pinCode}
                  onChange={handlePinInputChange}
                  placeholder="••••"
                  aria-label={isAr ? 'الرمز السري' : 'PIN Code'}
                  className="w-full py-3.5 px-11 rounded-2xl bg-white border-2 border-amber-500 text-black caret-black placeholder-slate-400 text-xl font-mono focus:outline-none focus:border-amber-400 focus:ring-4 focus:ring-amber-500/25 text-center tracking-widest font-black dir-ltr cursor-text shadow-inner"
                />
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => {
                    setShowPin((prev) => !prev);
                    pinInputRef.current?.focus();
                  }}
                  title={showPin ? (isAr ? 'إخفاء الرمز' : 'Hide PIN') : isAr ? 'إظهار الرمز' : 'Show PIN'}
                  className="absolute inset-y-0 left-3 flex items-center text-slate-600 hover:text-black transition-colors cursor-pointer"
                >
                  {showPin ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>

              {error && (
                <div className="p-2.5 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-300 text-xs font-bold text-center">
                  {error}
                </div>
              )}

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setPinModalRep(null);
                    setError('');
                  }}
                  className="w-2/5 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-extrabold text-xs transition-all cursor-pointer"
                >
                  {isAr ? 'تغيير الحساب' : 'Switch Account'}
                </button>
                <button
                  type="submit"
                  className="w-3/5 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm shadow-lg shadow-amber-500/20 flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                >
                  <span>{isAr ? 'دخول' : 'Unlock'}</span>
                  <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
