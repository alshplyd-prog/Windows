import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { getLocalDateString } from '../lib/dateUtils';

const ARABIC_MONTHS = [
  'كانون الثاني (1)',
  'شباط (2)',
  'آذار (3)',
  'نيسان (4)',
  'أيار (5)',
  'حزيران (6)',
  'تموز (7)',
  'آب (8)',
  'أيلول (9)',
  'تشرين الأول (10)',
  'تشرين الثاني (11)',
  'كانون الأول (12)',
];

const ENGLISH_MONTHS = [
  'January (1)',
  'February (2)',
  'March (3)',
  'April (4)',
  'May (5)',
  'June (6)',
  'July (7)',
  'August (8)',
  'September (9)',
  'October (10)',
  'November (11)',
  'December (12)',
];

const WEEKDAYS_AR = ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function parseYYYYMMDD(value: string): { year: number; month: number; day: number } | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split('-').map(Number);
  if (!y || !m || !d) return null;
  return { year: y, month: m - 1, day: d };
}

function formatYYYYMMDD(year: number, monthZeroBased: number, day: number): string {
  const yStr = String(year);
  const mStr = String(monthZeroBased + 1).padStart(2, '0');
  const dStr = String(day).padStart(2, '0');
  return `${yStr}-${mStr}-${dStr}`;
}

export interface RtlDateFieldProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  iconClassName?: string;
  placeholder?: string;
  disabled?: boolean;
  isAr?: boolean;
  allowClear?: boolean;
  className?: string;
  title?: string;
  customTrigger?: (opts: { open: () => void; isOpen: boolean }) => React.ReactNode;
}

export const RtlDateField: React.FC<RtlDateFieldProps> = ({
  value,
  onChange,
  label,
  iconClassName = 'text-teal-700',
  placeholder,
  disabled = false,
  isAr = true,
  allowClear = true,
  className = '',
  title,
  customTrigger,
}) => {
  const triggerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  const todayStr = getLocalDateString();
  const initialParsed = parseYYYYMMDD(value) || parseYYYYMMDD(todayStr)!;

  const [viewYear, setViewYear] = useState<number>(initialParsed.year);
  const [viewMonth, setViewMonth] = useState<number>(initialParsed.month);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 310,
  });

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popWidth = Math.min(320, window.innerWidth - 16);
    const popHeight = 355;

    let top = rect.bottom + 6;
    if (top + popHeight > window.innerHeight - 8 && rect.top - popHeight - 6 >= 8) {
      top = rect.top - popHeight - 6;
    } else if (top + popHeight > window.innerHeight - 8) {
      top = Math.max(8, window.innerHeight - popHeight - 8);
    }

    // In RTL, align right edge of popover with right edge of trigger
    let left = rect.right - popWidth;
    if (left < 8) left = 8;
    if (left + popWidth > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - popWidth - 8);
    }

    setCoords({ top, left, width: popWidth });
  }, []);

  const openPicker = useCallback(() => {
    if (disabled) return;
    const parsed = parseYYYYMMDD(value) || parseYYYYMMDD(getLocalDateString())!;
    setViewYear(parsed.year);
    setViewMonth(parsed.month);
    updatePosition();
    setIsOpen(true);
  }, [disabled, value, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      setIsOpen(false);
    };

    const handleReposition = () => updatePosition();

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [isOpen, updatePosition]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay(); // 0 = Sunday (far right in RTL)
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  const monthsList = isAr ? ARABIC_MONTHS : ENGLISH_MONTHS;
  const weekdaysList = isAr ? WEEKDAYS_AR : WEEKDAYS_EN;
  const currentYear = new Date().getFullYear();
  const yearOptions = Array.from({ length: 21 }, (_, idx) => currentYear - 10 + idx);
  if (!yearOptions.includes(viewYear)) {
    yearOptions.push(viewYear);
    yearOptions.sort((a, b) => a - b);
  }

  const popover = isOpen
    ? createPortal(
        <div
          ref={popoverRef}
          dir="rtl"
          style={{
            position: 'fixed',
            top: `${coords.top}px`,
            left: `${coords.left}px`,
            width: `${coords.width}px`,
            zIndex: 99999,
          }}
          className="bg-white text-black border-2 border-black rounded-2xl shadow-2xl p-3 select-none text-right animate-in fade-in zoom-in-95 duration-100"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header: Month/Year Controls */}
          <div className="flex items-center justify-between gap-1.5 pb-2.5 mb-2 border-b border-slate-300">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-black border border-slate-300 transition-colors cursor-pointer shrink-0"
              title={isAr ? 'الشهر السابق' : 'Previous Month'}
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-1 flex-1 min-w-0 justify-center">
              <select
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className="bg-white border border-slate-300 rounded-lg px-1.5 py-1 text-xs font-black text-black focus:outline-none focus:ring-2 focus:ring-teal-600 cursor-pointer max-w-[130px]"
              >
                {monthsList.map((mName, idx) => (
                  <option key={idx} value={idx}>
                    {mName}
                  </option>
                ))}
              </select>

              <select
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                className="bg-white border border-slate-300 rounded-lg px-1.5 py-1 text-xs font-black text-black font-mono focus:outline-none focus:ring-2 focus:ring-teal-600 cursor-pointer"
              >
                {yearOptions.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleNextMonth}
              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-black border border-slate-300 transition-colors cursor-pointer shrink-0"
              title={isAr ? 'الشهر التالي' : 'Next Month'}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>

          {/* Weekday Headers (RTL: Sunday on far right -> Saturday on far left) */}
          <div dir="rtl" className="grid grid-cols-7 gap-1 mb-1.5">
            {weekdaysList.map((dayLabel, idx) => (
              <div
                key={idx}
                className="text-center text-[11px] font-black text-black bg-slate-100 rounded-md py-1"
              >
                {dayLabel}
              </div>
            ))}
          </div>

          {/* Calendar Days Grid (RTL: flows strictly from Right to Left) */}
          <div dir="rtl" className="grid grid-cols-7 gap-1">
            {Array.from({ length: firstDayOfWeek }, (_, idx) => (
              <div key={`empty-${idx}`} className="h-8" />
            ))}
            {Array.from({ length: daysInMonth }, (_, idx) => {
              const dayNum = idx + 1;
              const cellDateStr = formatYYYYMMDD(viewYear, viewMonth, dayNum);
              const isSelected = value === cellDateStr;
              const isToday = todayStr === cellDateStr;

              return (
                <button
                  key={dayNum}
                  type="button"
                  onClick={() => {
                    onChange(cellDateStr);
                    setIsOpen(false);
                  }}
                  className={`h-8 rounded-lg text-xs font-mono font-black transition-colors cursor-pointer flex items-center justify-center ${
                    isSelected
                      ? 'bg-teal-600 text-white shadow-xs'
                      : isToday
                      ? 'bg-teal-50 text-black border-2 border-teal-600 hover:bg-teal-100'
                      : 'bg-white text-black hover:bg-slate-200 border border-transparent hover:border-slate-300'
                  }`}
                >
                  {dayNum}
                </button>
              );
            })}
          </div>

          {/* Footer Quick Actions */}
          <div className="flex items-center justify-between gap-1.5 pt-2.5 mt-2.5 border-t border-slate-300">
            <button
              type="button"
              onClick={() => {
                onChange(todayStr);
                setIsOpen(false);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-black transition-colors cursor-pointer"
            >
              {isAr ? 'اليوم' : 'Today'}
            </button>

            <div className="flex items-center gap-1.5">
              {allowClear && value && (
                <button
                  type="button"
                  onClick={() => {
                    onChange('');
                    setIsOpen(false);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 text-xs font-black transition-colors cursor-pointer"
                >
                  {isAr ? 'مسح' : 'Clear'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-black border border-slate-300 text-xs font-black transition-colors cursor-pointer flex items-center gap-1"
              >
                <X className="w-3 h-3" />
                <span>{isAr ? 'إغلاق' : 'Close'}</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )
    : null;

  if (customTrigger) {
    return (
      <>
        <div ref={triggerRef} className="inline-flex">
          {customTrigger({
            open: () => (isOpen ? setIsOpen(false) : openPicker()),
            isOpen,
          })}
        </div>
        {popover}
      </>
    );
  }

  return (
    <>
      <div
        ref={triggerRef}
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        title={title}
        onClick={() => {
          if (disabled) return;
          if (isOpen) {
            setIsOpen(false);
          } else {
            openPicker();
          }
        }}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openPicker();
          }
        }}
        className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border transition-colors select-none w-full min-w-0 ${
          disabled
            ? 'bg-slate-100 border-slate-300 text-slate-500 cursor-not-allowed opacity-80'
            : isOpen
            ? 'bg-white border-teal-600 ring-2 ring-teal-500/20 text-black cursor-pointer shadow-2xs'
            : 'bg-white border-slate-300 hover:border-teal-500 text-black cursor-pointer shadow-2xs'
        } ${className}`}
      >
        <div className="flex items-center gap-1.5 shrink-0">
          <Calendar className={`w-3.5 h-3.5 shrink-0 ${iconClassName}`} />
          {label && (
            <span className="text-[11px] sm:text-xs font-black text-black whitespace-nowrap">
              {label}
            </span>
          )}
        </div>

        <span
          className={`font-mono font-bold text-xs truncate text-left dir-ltr ${
            value ? 'text-black' : 'text-slate-500'
          }`}
        >
          {value || placeholder || 'YYYY-MM-DD'}
        </span>
      </div>
      {popover}
    </>
  );
};
