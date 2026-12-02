import React, { useState } from 'react';
import { Download, Monitor, CheckCircle2, X, Share } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Language } from '../types';

interface PWAInstallButtonProps {
  lang: Language;
  variant?: 'header' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  lang,
  variant = 'header',
}) => {
  const isAr = lang === 'ar';
  const { canPromptInstall, isInstalled, isElectron, isIOS, isNativeCapacitor, installApp } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  // Do not show PWA install in Android APK or already-installed Electron/standalone app (except as status badge in settings card)
  if (isNativeCapacitor) return null;

  const handleClick = async () => {
    if (canPromptInstall) {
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
                {isAr ? 'تثبيت كتطبيق سطح مكتب (Windows / Mac)' : 'Install as Desktop App (Windows)'}
              </h4>
              <p className="text-[11px] text-slate-400 font-bold leading-snug mt-0.5">
                {isInstalled
                  ? (isElectron
                      ? (isAr ? 'البرنامج يعمل الآن بنسخة سطح المكتب المدمجة.' : 'Running as native desktop application.')
                      : (isAr ? 'التطبيق مثبت ويعمل بنمط النافذة المستقلة.' : 'App is installed in standalone mode.'))
                  : (isAr
                      ? 'تثبيت فوري للعمل بنافذة مستقلة على الويندوز مع أيقونة على سطح المكتب.'
                      : 'Install as a standalone Windows app with a desktop shortcut.')}
              </p>
            </div>
          </div>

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
              <Download className="w-4 h-4" />
              <span>{isAr ? 'تثبيت للويندوز' : 'Install App'}</span>
            </button>
          )}
        </div>

        {showGuideModal && (
          <InstallGuideModal
            isAr={isAr}
            isIOS={isIOS}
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
        title={isAr ? 'تثبيت التطبيق على نظام ويندوز كبرنامج مستقل' : 'Install as Windows Desktop App'}
      >
        <Monitor className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden lg:inline">{isAr ? 'تثبيت للويندوز' : 'Install'}</span>
      </button>

      {showGuideModal && (
        <InstallGuideModal
          isAr={isAr}
          isIOS={isIOS}
          onClose={() => setShowGuideModal(false)}
        />
      )}
    </>
  );
};

const InstallGuideModal: React.FC<{
  isAr: boolean;
  isIOS: boolean;
  onClose: () => void;
}> = ({ isAr, isIOS, onClose }) => (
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
              {isAr ? 'تثبيت التطبيق كبرنامج ويندوز' : 'Install Windows Desktop App'}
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
          <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700 space-y-1.5">
            <div className="font-black text-teal-300">
              {isAr ? '1. التثبيت المباشر على الويندوز (Edge / Chrome):' : '1. Direct Install on Windows (Edge / Chrome):'}
            </div>
            <p>
              {isAr
                ? 'افتح التطبيق في نافذة المتصفح الرئيسية ثم اضغط على أيقونة التثبيت في شريط العنوان أعلى المتصفح (أو القائمة ⋮ -> التطبيقات -> تثبيت هذا الموقع كتطبيق).'
                : 'Open the app directly in browser tab and click Install in the address bar (or Menu -> Apps -> Install this site as an app).'}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700 space-y-1.5">
            <div className="font-black text-sky-300">
              {isAr ? '2. تصدير ملف تنفيذي (.exe) للويندوز:' : '2. Standalone Windows .exe Installer:'}
            </div>
            <p>
              {isAr
                ? 'المشروع مهيأ بالكامل لبناء نسخة Windows (.exe مثبت + نسخة محمولة) عبر حزمة Electron المرفقة أو عبر GitHub Actions (Build Windows EXE).'
                : 'The project is packaged for Windows (.exe installer + portable) using Electron Builder and the included Windows build workflow.'}
            </p>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={onClose}
        className="w-full py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-black cursor-pointer"
      >
        {isAr ? 'حسناً' : 'OK'}
      </button>
    </div>
  </div>
);
