import React, { useState, useEffect } from 'react';
import { Download, Monitor, CheckCircle2, X, Share } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Language } from '../types';

interface PWAInstallButtonProps {
  lang: Language;
  variant?: 'header' | 'card';
}

interface WindowsExeInfo {
  available: boolean;
  fileName?: string;
  sizeBytes?: number;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  lang,
  variant = 'header',
}) => {
  const isAr = lang === 'ar';
  const { canPromptInstall, isInstalled, isElectron, isIOS, isNativeCapacitor, installApp } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [windowsExe, setWindowsExe] = useState<WindowsExeInfo | null>(null);

  useEffect(() => {
    if (isNativeCapacitor || isElectron) return;
    let active = true;
    fetch('/api/windows/info')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data && data.available) {
          setWindowsExe(data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isNativeCapacitor, isElectron]);

  // Do not show PWA install in Android APK
  if (isNativeCapacitor) return null;

  const handleClick = async () => {
    if (canPromptInstall && !windowsExe?.available) {
      const result = await installApp();
      if (result === 'unavailable') {
        setShowGuideModal(true);
      }
    } else {
      setShowGuideModal(true);
    }
  };

  if (variant === 'card') {
    return (
      <>
        <div className="p-3.5 rounded-2xl bg-slate-800/90 border border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-teal-600 text-white shrink-0">
              <Monitor className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h4 className="text-xs sm:text-sm font-black text-slate-100">
                {isAr ? 'تطبيق سطح المكتب (Windows 10 / 11)' : 'Windows 10 / 11 Desktop App'}
              </h4>
              <p className="text-[11px] text-slate-400 font-bold leading-snug mt-0.5">
                {isInstalled
                  ? (isElectron
                      ? (isAr ? 'البرنامج يعمل الآن بنسخة سطح المكتب المدمجة.' : 'Running as native desktop application.')
                      : (isAr ? 'التطبيق مثبت ويعمل بنمط النافذة المستقلة.' : 'App is installed in standalone mode.'))
                  : (isAr
                      ? 'تثبيت فوري للعمل بنافذة مستقلة على ويندوز 10 و 11 أو تحميل ملف EXE المباشر.'
                      : 'Install as a standalone Windows 10/11 app or download the direct EXE.')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {windowsExe?.available && !isElectron && (
              <a
                href="/api/windows/download"
                download={windowsExe.fileName || 'Al-Karrar-Installments.exe'}
                className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-black inline-flex items-center justify-center gap-1.5 shadow-sm transition-colors shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>{isAr ? 'تحميل EXE للويندوز' : 'Download .EXE'}</span>
              </a>
            )}
            {isInstalled ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-950/70 text-emerald-300 border border-emerald-700/70 text-xs font-black shrink-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>{isAr ? 'مثبت ومفعل' : 'Installed'}</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={handleClick}
                className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-black inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer transition-colors shrink-0"
              >
                <Monitor className="w-4 h-4" />
                <span>{isAr ? 'تثبيت للويندوز' : 'Install App'}</span>
              </button>
            )}
          </div>
        </div>

        {showGuideModal && (
          <InstallGuideModal
            isAr={isAr}
            isIOS={isIOS}
            canPromptInstall={canPromptInstall}
            onPromptInstall={installApp}
            windowsExe={windowsExe}
            onClose={() => setShowGuideModal(false)}
          />
        )}
      </>
    );
  }

  if (isInstalled) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="px-2.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white border border-teal-500/60 text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-2xs shrink-0 whitespace-nowrap"
        title={isAr ? 'تثبيت أو تحميل تطبيق ويندوز 10 و 11' : 'Install or download Windows 10/11 App'}
      >
        <Monitor className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden lg:inline">{isAr ? 'تثبيت للويندوز' : 'Windows App'}</span>
      </button>

      {showGuideModal && (
        <InstallGuideModal
          isAr={isAr}
          isIOS={isIOS}
          canPromptInstall={canPromptInstall}
          onPromptInstall={installApp}
          windowsExe={windowsExe}
          onClose={() => setShowGuideModal(false)}
        />
      )}
    </>
  );
};

const InstallGuideModal: React.FC<{
  isAr: boolean;
  isIOS: boolean;
  canPromptInstall: boolean;
  onPromptInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  windowsExe: WindowsExeInfo | null;
  onClose: () => void;
}> = ({ isAr, isIOS, canPromptInstall, onPromptInstall, windowsExe, onClose }) => {
  const sizeMb = windowsExe?.sizeBytes
    ? `${Math.round(windowsExe.sizeBytes / (1024 * 1024))} MB`
    : '';

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs dir-rtl"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 text-slate-100 border border-slate-700 rounded-2xl w-full max-w-md p-5 shadow-2xl space-y-4 text-right"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-teal-950 text-teal-400 border border-teal-800">
              <Monitor className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-100">
                {isAr ? 'تطبيق ويندوز 10 و 11 (Windows)' : 'Windows 10 / 11 Desktop App'}
              </h3>
              <p className="text-[11px] text-slate-400 font-semibold">
                {isAr ? 'يعمل بنافذة مستقلة وأيقونة على سطح المكتب' : 'Runs in its own window with desktop shortcut'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isIOS ? (
          <div className="space-y-2.5 text-xs text-slate-300 leading-relaxed font-semibold">
            <p className="flex items-center gap-2">
              <Share className="w-4 h-4 text-teal-400 shrink-0" />
              <span>
                {isAr
                  ? 'اضغط على أيقونة المشاركة في متصفح Safari ثم اختر "إضافة إلى الشاشة الرئيسية" (Add to Home Screen).'
                  : 'Tap Share in Safari and select "Add to Home Screen".'}
              </span>
            </p>
          </div>
        ) : (
          <div className="space-y-3 text-xs text-slate-300 leading-relaxed font-semibold">
            {windowsExe?.available && (
              <div className="p-3.5 rounded-xl bg-sky-950/50 border border-sky-700/70 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-sky-300">
                    {isAr ? '1. تحميل البرنامج التنفيذي (.exe) مباشرة:' : '1. Download Standalone Windows .EXE:'}
                  </span>
                  {sizeMb && (
                    <span className="text-[10px] font-mono bg-slate-900 text-sky-200 px-2 py-0.5 rounded-lg border border-sky-800">
                      {sizeMb}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-300">
                  {isAr
                    ? 'ملف تشغيل مباشر متوافق مع Windows 10 و Windows 11 (64-bit) — يعمل فور فتحه بدون تنصيب معقد.'
                    : 'Direct standalone executable for Windows 10 & Windows 11 (64-bit).'}
                </p>
                <a
                  href="/api/windows/download"
                  download={windowsExe.fileName || 'Al-Karrar-Installments.exe'}
                  className="w-full py-2.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-black flex items-center justify-center gap-2 shadow-sm transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>{isAr ? `تحميل ${windowsExe.fileName || 'Al-Karrar.exe'}` : `Download ${windowsExe.fileName}`}</span>
                </a>
              </div>
            )}

            <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700 space-y-2">
              <div className="font-black text-teal-300">
                {isAr ? (windowsExe?.available ? '2. التثبيت السريع عبر Edge / Chrome:' : 'التثبيت المباشر على الويندوز (Edge / Chrome):') : 'Direct Install via Browser (Edge / Chrome):'}
              </div>
              <p className="text-[11px] text-slate-300">
                {isAr
                  ? 'افتح التطبيق في نافذة المتصفح الرئيسية ثم اضغط على أيقونة التثبيت في شريط العنوان أعلى المتصفح (أو القائمة ⋮ -> التطبيقات -> تثبيت هذا الموقع كتطبيق).'
                  : 'Open the app directly in browser tab and click Install in the address bar.'}
              </p>
              {canPromptInstall && (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await onPromptInstall();
                    if (res === 'accepted') onClose();
                  }}
                  className="w-full py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>{isAr ? 'تثبيت فوري الآن' : 'Install Now'}</span>
                </button>
              )}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-black cursor-pointer"
        >
          {isAr ? 'إغلاق' : 'Close'}
        </button>
      </div>
    </div>
  );
};
