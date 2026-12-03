import React, { useEffect, useState } from 'react';
import { Printer, X } from 'lucide-react';
import { Language } from '../types';
import {
  A4Orientation,
  A4PrintRequest,
  executeA4HtmlPrint,
  executeA4PagePrint,
  subscribeA4PrintRequest,
} from '../lib/bluetoothPrinter';

interface A4PrintOrientationModalProps {
  lang: Language;
}

export const A4PrintOrientationModal: React.FC<A4PrintOrientationModalProps> = ({ lang }) => {
  const isAr = lang === 'ar';
  const [pendingRequest, setPendingRequest] = useState<A4PrintRequest | null>(null);

  useEffect(() => {
    return subscribeA4PrintRequest((req) => {
      setPendingRequest(req);
    });
  }, []);

  useEffect(() => {
    if (!pendingRequest) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPendingRequest(null);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [pendingRequest]);

  if (!pendingRequest) return null;

  const handleSelectOrientation = (orientation: A4Orientation) => {
    const req = pendingRequest;
    setPendingRequest(null);
    setTimeout(() => {
      if (req.kind === 'html' && req.htmlContent) {
        executeA4HtmlPrint(req.htmlContent, req.title || 'تقرير A4', orientation);
      } else {
        executeA4PagePrint(req.targetEl, orientation);
      }
    }, 60);
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-slate-900/75 backdrop-blur-xs animate-in fade-in duration-150 print:hidden"
      onClick={() => setPendingRequest(null)}
    >
      <div
        className="w-full max-w-md bg-white text-black rounded-3xl shadow-2xl border-2 border-black overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b-2 border-slate-300 bg-white">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-teal-600 text-white flex items-center justify-center shadow-xs">
              <Printer className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-black">
                {isAr ? 'طباعة ورقة A4' : 'Print A4 Sheet'}
              </h3>
              <p className="text-xs font-bold text-black">
                {isAr ? 'اختر اتجاه الورقة المطلوب للطباعة' : 'Choose page orientation'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPendingRequest(null)}
            className="p-2 rounded-xl bg-white border border-slate-300 text-black hover:bg-slate-100 transition-colors cursor-pointer"
            title={isAr ? 'إلغاء' : 'Cancel'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Two Orientation Choices */}
        <div className="p-5 grid grid-cols-2 gap-3 bg-white">
          {/* Portrait Option (بالطول) */}
          <button
            type="button"
            onClick={() => handleSelectOrientation('portrait')}
            className="flex flex-col items-center justify-center gap-3 p-4 rounded-2xl border-2 border-slate-300 hover:border-teal-600 hover:bg-teal-50 bg-white text-black transition-all cursor-pointer group shadow-xs"
          >
            <div className="w-14 h-16 flex items-center justify-center">
              <div className="w-10 h-14 rounded-lg border-2 border-black bg-white group-hover:border-teal-700 flex flex-col justify-between p-1.5 shadow-xs">
                <div className="h-1.5 w-full bg-black group-hover:bg-teal-700 rounded-xs" />
                <div className="space-y-1">
                  <div className="h-1 w-full bg-slate-400 rounded-xs" />
                  <div className="h-1 w-4/5 bg-slate-400 rounded-xs" />
                  <div className="h-1 w-full bg-slate-400 rounded-xs" />
                </div>
              </div>
            </div>
            <div className="text-center">
              <div className="text-sm font-black text-black">
                {isAr ? 'طباعة بالطول' : 'Portrait'}
              </div>
              <div className="text-xs font-bold text-black mt-0.5">
                {isAr ? 'ورقة A4 عمودي' : 'A4 Vertical'}
              </div>
            </div>
          </button>

          {/* Landscape Option (بالعرض) */}
          <button
            type="button"
            onClick={() => handleSelectOrientation('landscape')}
            className="flex flex-col items-center justify-center gap-3 p-4 rounded-2xl border-2 border-slate-300 hover:border-teal-600 hover:bg-teal-50 bg-white text-black transition-all cursor-pointer group shadow-xs"
          >
            <div className="w-14 h-16 flex items-center justify-center">
              <div className="w-14 h-10 rounded-lg border-2 border-black bg-white group-hover:border-teal-700 flex flex-col justify-between p-1.5 shadow-xs">
                <div className="h-1.5 w-full bg-black group-hover:bg-teal-700 rounded-xs" />
                <div className="space-y-1">
                  <div className="h-1 w-full bg-slate-400 rounded-xs" />
                  <div className="h-1 w-5/6 bg-slate-400 rounded-xs" />
                </div>
              </div>
            </div>
            <div className="text-center">
              <div className="text-sm font-black text-black">
                {isAr ? 'طباعة بالعرض' : 'Landscape'}
              </div>
              <div className="text-xs font-bold text-black mt-0.5">
                {isAr ? 'ورقة A4 أفقي' : 'A4 Horizontal'}
              </div>
            </div>
          </button>
        </div>

        {/* Footer Cancel */}
        <div className="px-5 py-3 border-t border-slate-300 bg-white flex justify-end">
          <button
            type="button"
            onClick={() => setPendingRequest(null)}
            className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black text-xs font-black transition-colors cursor-pointer"
          >
            {isAr ? 'إلغاء' : 'Cancel'}
          </button>
        </div>
      </div>
    </div>
  );
};
