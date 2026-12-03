import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Calendar,
  Clock,
  CalendarDays,
  CalendarRange,
  Search,
  Filter,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Bell,
  X,
  Phone,
  User,
  Plus,
  ArrowUpDown,
  RefreshCw,
  FolderKanban,
  Check,
  ChevronRight,
  ShieldCheck,
  MapPin,
  Sparkles,
  Edit2,
  Printer
} from 'lucide-react';
import { Appointment, CustomerList, Language, SalesRepresentative, InstallmentContract } from '../types';
import { getLocalDateString, isAppointmentDueForNotification } from '../lib/dateUtils';
import { reconcileAllLocalWithDatabase } from '../lib/postgresClient';
import { triggerA4PagePrint } from '../lib/bluetoothPrinter';

interface AppointmentsBoxModalProps {
  isOpen: boolean;
  onClose: () => void;
  appointments: Appointment[];
  customerLists: CustomerList[];
  contracts: InstallmentContract[];
  currentRep: SalesRepresentative | null;
  isAdmin: boolean;
  lang: Language;
  onDeleteAppointment: (id: string) => Promise<void> | void;
  onUpdateAppointment: (id: string, updates: Partial<Appointment>) => Promise<void> | void;
  onOpenAddModal: () => void;
  onSelectCustomer?: (contract: InstallmentContract) => void;
}

export const AppointmentsBoxModal: React.FC<AppointmentsBoxModalProps> = ({
  isOpen,
  onClose,
  appointments = [],
  customerLists = [],
  contracts = [],
  currentRep,
  isAdmin,
  lang,
  onDeleteAppointment,
  onUpdateAppointment,
  onOpenAddModal,
  onSelectCustomer,
}) => {
  const isAr = lang === 'ar';
  const todayStr = getLocalDateString();
  const modalPrintRef = useRef<HTMLDivElement>(null);

  const [activeTab, setActiveTab] = useState<'all' | 'due' | 'upcoming' | 'completed'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      reconcileAllLocalWithDatabase({ force: true }).catch(() => {});
    }
  }, [isOpen]);

  if (!isOpen) return null;

  // Filter allowed appointments based strictly on user list access permissions
  const accessibleAppointments = appointments.filter((app) => {
    if (isAdmin) return true;
    if (!currentRep) return true;
    if (currentRep.role === 'admin' || currentRep.role === 'supervisor') return true;
    if (currentRep.allowedListIds && currentRep.allowedListIds.includes('all')) return true;
    
    // Strict restriction: representative must have explicit access to this appointment's list
    const matchedContract = contracts.find((c) => c.id === app.contractId || (app.customerName && c.customerName.trim().toLowerCase() === app.customerName.trim().toLowerCase()));
    const effectiveListId = app.listId || matchedContract?.listId;
    if (!effectiveListId) {
      if (!currentRep.allowedListIds || currentRep.allowedListIds.length === 0 || currentRep.allowedListIds.includes('all')) return true;
      if (app.createdByRepId === currentRep.id || (app.createdByRepName && currentRep.name && app.createdByRepName.trim().toLowerCase() === currentRep.name.trim().toLowerCase())) return true;
      return true;
    }
    if (!currentRep.allowedListIds || currentRep.allowedListIds.length === 0) return false;
    return currentRep.allowedListIds.includes(effectiveListId);
  });

  // Calculate due status for each appointment (at its exact scheduled time only)
  const isAppointmentDue = (app: Appointment) => {
    return isAppointmentDueForNotification(app, contracts, new Date());
  };

  // Filtered list
  const filteredAppointments = accessibleAppointments.filter((app) => {
    const isDue = isAppointmentDue(app);

    // Tab filter
    if (activeTab === 'due' && !isDue) return false;
    if (activeTab === 'upcoming' && (isDue || app.status === 'completed')) return false;
    if (activeTab === 'completed' && app.status !== 'completed') return false;

    // Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const matchName = (app.customerName || '').toLowerCase().includes(q);
      const matchPhone = (app.customerPhone || '').includes(q);
      const matchTitle = (app.title || '').toLowerCase().includes(q);
      const matchNotes = (app.note || app.notes || '').toLowerCase().includes(q);
      const matchRep = (app.createdByName || app.createdByRepName || '').toLowerCase().includes(q);
      if (!matchName && !matchPhone && !matchTitle && !matchNotes && !matchRep) {
        return false;
      }
    }

    return true;
  });

  // Count stats
  const dueCount = accessibleAppointments.filter(isAppointmentDue).length;
  const upcomingCount = accessibleAppointments.filter((a) => !isAppointmentDue(a) && a.status !== 'completed').length;
  const completedCount = accessibleAppointments.filter((a) => a.status === 'completed').length;

  // Permission helper: Manager/Admin OR Creator can delete
  const canDeleteAppointment = (app: Appointment) => {
    if (isAdmin) return true;
    if (!currentRep) return true; // Standard admin view without specific rep selected
    if (currentRep.role === 'admin') return true;
    if (app.createdByRepId && app.createdByRepId === currentRep.id) {
      return true;
    }
    if (app.createdByName && app.createdByName.trim().toLowerCase() === currentRep.name.trim().toLowerCase()) return true;
    if (app.createdByRepName && app.createdByRepName.trim().toLowerCase() === currentRep.name.trim().toLowerCase()) return true;
    return false;
  };

  const handleToggleComplete = async (app: Appointment) => {
    if (app.status === 'completed') {
      await onUpdateAppointment(app.id, { status: 'pending' });
    } else {
      if (app.appointmentType === 'specific_date') {
        await onUpdateAppointment(app.id, { status: 'completed' });
      } else if (app.appointmentType === 'weekly' || app.appointmentType === 'recurring_day') {
        // Compute next week's date
        const curDate = new Date(app.appointmentDate || app.dueDate || todayStr);
        curDate.setDate(curDate.getDate() + 7);
        await onUpdateAppointment(app.id, {
          appointmentDate: curDate.toISOString().split('T')[0],
          dueDate: curDate.toISOString().split('T')[0],
          lastNotifiedAt: new Date().toISOString()
        });
      } else if (app.appointmentType === 'monthly' || app.appointmentType === 'recurring_month') {
        // Compute next month's date
        const curDate = new Date(app.appointmentDate || app.dueDate || todayStr);
        curDate.setMonth(curDate.getMonth() + 1);
        await onUpdateAppointment(app.id, {
          appointmentDate: curDate.toISOString().split('T')[0],
          dueDate: curDate.toISOString().split('T')[0],
          lastNotifiedAt: new Date().toISOString()
        });
      }
    }
  };

  const handleDelete = async (app: Appointment) => {
    if (!canDeleteAppointment(app)) return;
    const confirmMsg = isAr
      ? `هل أنت متأكد من حذف موعد الزبون (${app.customerName})؟`
      : `Are you sure you want to delete appointment for ${app.customerName}?`;
    if (!confirm(confirmMsg)) return;

    setDeletingId(app.id);
    try {
      await onDeleteAppointment(app.id);
    } finally {
      setDeletingId(null);
    }
  };

  const getDayOfWeekName = (day?: number) => {
    const names = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    return day != null && day >= 0 && day <= 6 ? names[day] : '';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-1 sm:p-4 bg-slate-900/75 backdrop-blur-xs animate-in fade-in duration-150 dir-rtl print:static print:inset-auto print:block print:p-0 print:bg-white"
      onClick={onClose}
    >
      <div
        ref={modalPrintRef}
        className="w-full max-w-5xl lg:max-w-6xl xl:max-w-7xl bg-white text-black rounded-3xl shadow-2xl border border-slate-300 overflow-hidden flex flex-col max-h-[96vh] print:max-h-none print:h-auto print:overflow-visible print:rounded-none print:shadow-none print:border-0 animate-in zoom-in-95 duration-150 text-right"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Filter and Search Bar at the very top */}
        <div className="p-3 sm:p-4 bg-white border-b-2 border-slate-300 space-y-3 print:hidden">
          {/* Top Row: Tabs + Print + Close Button */}
          <div className="flex items-center justify-between gap-2">
            {/* Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none flex-1">
              <button
                type="button"
                onClick={() => setActiveTab('all')}
                className={`px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-black transition-all whitespace-nowrap cursor-pointer ${
                  activeTab === 'all'
                    ? 'bg-teal-600 text-white shadow-xs'
                    : 'bg-white text-black border border-slate-300 hover:bg-slate-100'
                }`}
              >
                {isAr ? 'جميع المواعيد' : 'All'} ({accessibleAppointments.length})
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('due')}
                className={`px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-black transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'due'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'bg-white text-rose-700 border border-slate-300 hover:bg-rose-50'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>{isAr ? 'المستحقة الآن' : 'Due Now'}</span>
                <span className="px-1.5 py-0.2 rounded-full bg-rose-500/20 text-[11px]">
                  {dueCount}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('upcoming')}
                className={`px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-black transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'upcoming'
                    ? 'bg-teal-600 text-white shadow-xs'
                    : 'bg-white text-teal-800 border border-slate-300 hover:bg-teal-50'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>{isAr ? 'القادمة' : 'Upcoming'}</span>
                <span className="px-1.5 py-0.2 rounded-full bg-teal-500/20 text-[11px]">
                  {upcomingCount}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('completed')}
                className={`px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-black transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'completed'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-white text-emerald-800 border border-slate-300 hover:bg-emerald-50'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{isAr ? 'المكتملة' : 'Completed'}</span>
                <span className="px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-[11px]">
                  {completedCount}
                </span>
              </button>
            </div>

            {/* Action Buttons: Print A4 + Live Sync + Close */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => triggerA4PagePrint(modalPrintRef.current)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-black border border-slate-300 text-xs sm:text-sm font-black transition-colors cursor-pointer"
                title={isAr ? 'طباعة A4' : 'Print A4'}
              >
                <Printer className="w-4 h-4" />
                <span>{isAr ? 'طباعة A4' : 'Print A4'}</span>
              </button>
              <button
                type="button"
                onClick={() => reconcileAllLocalWithDatabase({ force: true }).catch(() => {})}
                className="p-2 rounded-xl bg-white border border-slate-300 text-teal-700 hover:bg-teal-50 transition-colors cursor-pointer"
                title={isAr ? 'تزامن مباشر مع السيرفر' : 'Live Sync'}
              >
                <RefreshCw className="w-4 h-4 animate-spin-hover" />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl bg-white border border-slate-300 text-black hover:bg-slate-100 transition-colors cursor-pointer"
                title={isAr ? 'إغلاق' : 'Close'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Search Input */}
          <div className="relative">
            <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-black" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isAr ? 'بحث عن زبون، موعد، هاتف...' : 'Search appointments...'}
              className="w-full pr-9 pl-3 py-2.5 rounded-xl bg-white border border-slate-300 text-xs sm:text-sm font-bold text-black placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500 shadow-2xs"
            />
          </div>
        </div>

        {/* Appointments List Body */}
        <div className="p-3 sm:p-5 overflow-y-auto flex-1 space-y-2.5 bg-white text-black print:overflow-visible print:p-2">
          {/* Print Only Header */}
          <div className="hidden print:block border-b-2 border-black pb-3 mb-3 text-black">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-lg font-black text-black">
                  {isAr ? 'تقرير المواعيد' : 'Appointments Report'}
                </h1>
                <p className="text-xs font-bold text-black mt-0.5">
                  {isAr
                    ? `العدد المعروض: ${filteredAppointments.length} | المستحقة: ${dueCount} | التاريخ: ${todayStr}`
                    : `Showing: ${filteredAppointments.length} | Due: ${dueCount} | Date: ${todayStr}`}
                </p>
              </div>
            </div>
          </div>

          {filteredAppointments.length === 0 ? (
            <div className="py-16 text-center space-y-3 bg-white">
              <div className="w-14 h-14 mx-auto rounded-3xl bg-slate-100 border border-slate-300 flex items-center justify-center text-black">
                <Calendar className="w-7 h-7" />
              </div>
              <p className="text-sm sm:text-base font-black text-black">
                {isAr ? 'لا توجد مواعيد مسجلة تطابق البحث' : 'No appointments found'}
              </p>
            </div>
          ) : (
            filteredAppointments.map((app) => {
              const isDue = isAppointmentDue(app);
              const isCompleted = app.status === 'completed';
              const canDelete = canDeleteAppointment(app);
              const matchedContract = contracts.find(
                (c) => c.id === app.contractId || c.customerName === app.customerName
              );

              return (
                <div
                  key={app.id}
                  className={`p-3.5 sm:p-4 rounded-2xl border-2 transition-all space-y-2.5 print:break-inside-avoid ${
                    isCompleted
                      ? 'bg-slate-50 border-slate-300'
                      : isDue
                      ? 'bg-rose-50 border-rose-400 shadow-xs'
                      : 'bg-white border-slate-300 hover:border-teal-500'
                  }`}
                >
                  {/* Top Bar: Badges & Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {/* Recurrence Type Badge */}
                      {(() => {
                        const isWeekly = app.appointmentType === 'weekly' || app.appointmentType === 'recurring_day';
                        const isMonthly = app.appointmentType === 'monthly' || app.appointmentType === 'recurring_month';
                        const isSpecific = !isWeekly && !isMonthly;
                        const dayOfMonthVal = app.recurringDayOfMonth ?? app.dayOfMonth ?? (app.dueDate ? parseInt(app.dueDate.split('-')[2] || '1', 10) : 1);
                        const dayOfWeekVal = app.recurringDay ?? app.dayOfWeek ?? (app.dueDate ? new Date(app.dueDate).getDay() : 0);

                        return (
                          <span className="text-xs font-black px-2.5 py-0.5 rounded-lg bg-teal-50 text-black border border-teal-300 flex items-center gap-1">
                            {isSpecific && <Calendar className="w-3 h-3" />}
                            {isWeekly && <CalendarRange className="w-3 h-3" />}
                            {isMonthly && <Clock className="w-3 h-3" />}
                            <span>
                              {isSpecific
                                ? (isAr ? 'تاريخ محدد' : 'Specific Date')
                                : isWeekly
                                ? `${isAr ? 'أسبوعي' : 'Weekly'} (${getDayOfWeekName(dayOfWeekVal)})`
                                : `${isAr ? 'شهري' : 'Monthly'} (يوم ${dayOfMonthVal})`}
                            </span>
                          </span>
                        );
                      })()}

                      {/* List Badge */}
                      {app.listName && (
                        <span className="text-xs font-bold px-2 py-0.5 rounded-lg bg-white border border-slate-300 text-black">
                          {app.listName}
                        </span>
                      )}

                      {/* Due Alert Badge */}
                      {isDue && !isCompleted && (
                        <span className="text-xs font-black px-2 py-0.5 rounded-lg bg-rose-600 text-white animate-pulse print:animate-none flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" />
                          <span>{isAr ? 'حان الموعد!' : 'Due Now!'}</span>
                        </span>
                      )}

                      {/* Completed Badge */}
                      {isCompleted && (
                        <span className="text-xs font-black px-2 py-0.5 rounded-lg bg-emerald-100 text-black border border-emerald-400">
                          {isAr ? 'مكتمل' : 'Completed'}
                        </span>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-1.5 print:hidden">
                      {/* Mark Complete Button */}
                      <button
                        type="button"
                        onClick={() => handleToggleComplete(app)}
                        className={`px-2.5 py-1 rounded-xl text-xs font-black flex items-center gap-1 transition-all cursor-pointer ${
                          isCompleted
                            ? 'bg-emerald-100 text-black border border-emerald-400'
                            : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
                        }`}
                        title={isAr ? 'تحديد كمكتمل / تجديد الدورة القادمة' : 'Toggle Completed'}
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{isCompleted ? (isAr ? 'منجز' : 'Done') : (isAr ? 'تم الإنجاز' : 'Mark Done')}</span>
                      </button>

                      {/* Quick Call Button */}
                      {app.customerPhone && (
                        <a
                          href={`tel:${app.customerPhone}`}
                          className="p-1.5 rounded-xl bg-white border border-slate-300 text-black hover:bg-emerald-100 transition-colors"
                          title={isAr ? 'اتصال بالزبون' : 'Call Customer'}
                        >
                          <Phone className="w-3.5 h-3.5" />
                        </a>
                      )}

                      {/* Delete Button (Only for Admin or Creator) */}
                      {canDelete ? (
                        <button
                          type="button"
                          disabled={deletingId === app.id}
                          onClick={() => handleDelete(app)}
                          className="p-1.5 rounded-xl bg-white border border-rose-300 text-rose-600 hover:bg-rose-100 transition-colors cursor-pointer"
                          title={isAr ? 'حذف هذا الموعد' : 'Delete Appointment'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <span
                          className="p-1.5 rounded-xl text-slate-400 cursor-not-allowed"
                          title={isAr ? 'الحذف متاح للمدير أو لمن أضاف الموعد فقط' : 'Only Admin or Creator can delete'}
                        >
                          <Trash2 className="w-3.5 h-3.5 opacity-40" />
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Customer and Title Info */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <User className="w-4 h-4 text-teal-700 shrink-0" />
                        <h3 className="text-sm sm:text-base font-black text-black">
                          {app.customerName}
                        </h3>
                      </div>

                      <p className="text-xs sm:text-sm font-bold text-black pr-6">
                        {app.title}
                      </p>
                    </div>

                    {/* Due Date & Time */}
                    <div className="text-left font-mono font-black text-xs sm:text-sm text-black bg-white border border-slate-300 px-3 py-1.5 rounded-xl shrink-0">
                      <div className="flex items-center gap-1.5 text-black">
                        <Calendar className="w-3.5 h-3.5" />
                        <span>{app.dueDate}</span>
                      </div>
                      {app.dueTime && (
                        <div className="flex items-center gap-1.5 text-xs text-black mt-0.5">
                          <Clock className="w-3 h-3" />
                          <span>{app.dueTime}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Notes & Creator details */}
                  {(app.notes || app.createdByRepName) && (
                    <div className="flex flex-wrap items-center justify-between text-xs text-black font-bold pt-1.5 border-t border-slate-200">
                      {app.notes ? (
                        <p className="italic max-w-[70%] truncate text-black">
                          💬 {app.notes}
                        </p>
                      ) : <div />}
                      {app.createdByRepName && (
                        <span className="text-xs text-black font-bold">
                          {isAr ? 'بواسطة: ' : 'By: '}
                          <span className="text-black font-black">{app.createdByRepName}</span>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="p-3 sm:p-4 border-t-2 border-slate-300 bg-white text-black flex items-center justify-between">
          <div className="text-xs sm:text-sm font-black text-black">
            {isAr
              ? `إجمالي المواعيد: ${accessibleAppointments.length} | المستحقة: ${dueCount}`
              : `Total: ${accessibleAppointments.length} | Due: ${dueCount}`}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="print:hidden px-5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-black text-xs sm:text-sm font-black transition-colors cursor-pointer"
          >
            {isAr ? 'إغلاق' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
