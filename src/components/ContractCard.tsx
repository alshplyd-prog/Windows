import React, { useState } from 'react';
import { ShoppingBag, Trash2, ArrowRightLeft, X, ChevronUp, ChevronDown, ShieldAlert, Zap, CalendarClock, MapPin } from 'lucide-react';
import { InstallmentContract, Language, CustomerList, SalesRepresentative } from '../types';
import { ActionMenu, ActionMenuItem } from './ActionMenu';
import { formatDistanceLabel } from '../lib/geolocationHelper';

interface ContractCardProps {
  contract: InstallmentContract;
  index?: number;
  totalCount?: number;
  lang: Language;
  onSelect?: (contract: InstallmentContract) => void;
  onPay: (e: React.MouseEvent, contract: InstallmentContract) => void;
  onViewPayments: (e: React.MouseEvent, contract: InstallmentContract) => void;
  onNewSale?: (e: React.MouseEvent, contract: InstallmentContract) => void;
  onEdit?: (e: React.MouseEvent, contract: InstallmentContract) => void;
  onDelete?: (e: React.MouseEvent, contract: InstallmentContract) => void;
  onCall?: (e: React.MouseEvent, phone: string) => void;
  customerLists?: CustomerList[];
  currentRep?: SalesRepresentative | null;
  isAdmin?: boolean;
  onMoveCustomer?: (contractId: string, newListId: string, newListName: string) => void;
  onAddAppointment?: (contract: InstallmentContract) => void;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  showExpandToggle?: boolean;
  onSettleExcess?: (contractId: string, customerName?: string) => void;
  distanceMeters?: number | null;
  isSelected?: boolean;
  onToggleSelect?: (contract: InstallmentContract) => void;
}

export const ContractCard: React.FC<ContractCardProps> = ({
  contract,
  index,
  totalCount,
  lang,
  onSelect,
  onPay,
  onViewPayments,
  onEdit,
  onDelete,
  customerLists,
  currentRep,
  isAdmin,
  onMoveCustomer,
  onAddAppointment,
  isExpanded = false,
  onToggleExpand,
  showExpandToggle,
  onSettleExcess,
  distanceMeters,
  isSelected,
  onToggleSelect,
}) => {
  const isAr = lang === 'ar';
  const [showMoveModal, setShowMoveModal] = useState(false);

  const showPriceDetails = isExpanded;

  const formatMoney = (val: number) => {
    return Number(val || 0).toLocaleString('en-US') + (isAr ? ' د.ع' : ' IQD');
  };

  const rawTotalReceived = (contract.advancePayment || 0) + (contract.totalPaid || 0);
  const totalReceived = contract.totalPrice > 0 ? Math.min(contract.totalPrice, rawTotalReceived) : rawTotalReceived;
  const cardExcessAmount = (contract.excessAmount && contract.excessAmount > 0)
    ? contract.excessAmount
    : Math.max(0, (contract.rawTotalPaid !== undefined ? (contract.advancePayment || 0) + contract.rawTotalPaid : rawTotalReceived) - (contract.totalPrice || 0));

  const canMoveCustomer = Boolean(onMoveCustomer && (isAdmin || currentRep?.canMoveCustomer !== false));
  const allowedCustomerLists = (customerLists || []).filter((l) => {
    if (!currentRep || !currentRep.allowedListIds || currentRep.allowedListIds.includes('all')) {
      return true;
    }
    return currentRep.allowedListIds.includes(l.id);
  });
  const targetLists = allowedCustomerLists.filter((l) => l.id !== contract.listId);

  const extraActions: ActionMenuItem[] = [
    ...(onAddAppointment
      ? [
          {
            label: isAr ? 'إضافة موعد' : 'Add Appointment',
            icon: <CalendarClock className="w-4 h-4 text-amber-500 flex-shrink-0" />,
            onClick: (e: React.MouseEvent) => {
              e.stopPropagation();
              onAddAppointment(contract);
            },
          },
        ]
      : []),
    ...(canMoveCustomer && targetLists.length > 0
      ? [
          {
            label: isAr ? 'نقل الزبون' : 'Move Customer',
            icon: <ArrowRightLeft className="w-4 h-4 text-indigo-500 flex-shrink-0" />,
            onClick: (e: React.MouseEvent) => {
              e.stopPropagation();
              setShowMoveModal(true);
            },
          },
        ]
      : []),
  ];

  return (
    <div
      onClick={() => onSelect?.(contract)}
      className={`group transition-colors cursor-pointer dir-rtl relative border-b border-slate-800 ${
        contract.status === 'completed' || contract.remainingBalance <= 0
          ? 'bg-emerald-950/20 hover:bg-emerald-950/35'
          : 'bg-slate-900 hover:bg-slate-800/70'
      }`}
    >
      {/* Desktop / Tablet Table Row Layout (md and up) */}
      <div className="hidden md:grid md:grid-cols-[2.75rem_minmax(7rem,1.4fr)_minmax(5rem,0.95fr)_5.25rem_5.75rem_5.75rem_5.75rem_6.5rem_minmax(7.5rem,1.15fr)] items-center gap-1.5 px-2.5 py-2.5">
        {/* Col 1: Checkbox, Index & Record Number */}
        <div className="flex items-center gap-1 min-w-0" onClick={(e) => e.stopPropagation()}>
          {onToggleSelect && (
            <input
              type="checkbox"
              checked={Boolean(isSelected)}
              onChange={() => onToggleSelect(contract)}
              className="w-4 h-4 rounded border-slate-500 text-teal-600 focus:ring-teal-500 cursor-pointer shrink-0"
              title={isAr ? 'تحديد العقد' : 'Select contract'}
            />
          )}
          {index != null && (
            <span className="text-[11px] font-black text-slate-400 dark:text-slate-500 font-mono w-5 text-center shrink-0">
              {index}
            </span>
          )}
          {contract.recordNumber != null && contract.recordNumber > 0 ? (
            <span
              className="text-[10px] font-extrabold px-1 py-0.5 rounded-md bg-slate-100 dark:bg-slate-700/80 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-600 font-mono dir-ltr leading-none truncate"
              title={isAr ? `رقم السجل: ${contract.recordNumber}` : `Record #${contract.recordNumber}`}
            >
              #{contract.recordNumber}
            </span>
          ) : null}
        </div>

        {/* Col 2: Customer Name, List & Address */}
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
            <h3 className="text-xs sm:text-[13px] font-black text-slate-900 dark:text-slate-100 truncate">
              {contract.customerName}
            </h3>
            <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/80 text-teal-700 dark:text-teal-300 border border-teal-200/80 dark:border-teal-800 truncate max-w-[110px]">
              {contract.listName || (isAr ? 'عقد عام' : 'General')}
            </span>
            {contract.status === 'completed' && (
              <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 shrink-0">
                {isAr ? 'مكتمل' : 'Done'}
              </span>
            )}
            {distanceMeters != null && Number.isFinite(distanceMeters) && (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-extrabold px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shrink-0">
                <MapPin className="w-2.5 h-2.5" />
                <span>{formatDistanceLabel(distanceMeters, isAr)}</span>
              </span>
            )}
          </div>
          {contract.customerAddress && (
            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate font-semibold">
              {contract.customerAddress}
            </div>
          )}
        </div>

        {/* Col 3: Item Name (Separated from Installment) */}
        <div className="min-w-0">
          <div className="text-[11px] font-extrabold text-slate-800 dark:text-slate-200 truncate" title={contract.itemName}>
            {contract.itemName || (isAr ? 'غير محدد' : '—')}
          </div>
        </div>

        {/* Col 4: Installment (القسط) */}
        <div className="min-w-0">
          <div className="text-xs font-black text-sky-700 dark:text-sky-300 tabular-nums truncate">
            {formatMoney(contract.dailyInstallment)}
          </div>
        </div>

        {/* Col 5: Total Paid (الواصل) */}
        <div className="min-w-0">
          <div className="text-xs font-black text-emerald-700 dark:text-emerald-300 tabular-nums truncate">
            {formatMoney(totalReceived)}
          </div>
        </div>

        {/* Col 6: Sale Price (سعر البيع) */}
        <div className="min-w-0">
          <div className="text-xs font-black text-indigo-700 dark:text-indigo-300 tabular-nums truncate">
            {formatMoney(contract.totalPrice)}
          </div>
        </div>

        {/* Col 7: Remaining Balance (الباقي + Excess Alert) */}
        <div className="min-w-0 space-y-1">
          <div
            className={`text-xs font-black tabular-nums truncate ${
              contract.remainingBalance <= 0 || contract.status === 'completed'
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-700 dark:text-rose-300'
            }`}
          >
            {contract.remainingBalance <= 0 || contract.status === 'completed'
              ? (isAr ? '0 د.ع' : '0 IQD')
              : formatMoney(contract.remainingBalance)}
          </div>
          {cardExcessAmount > 0 && (
            <div className="flex items-center gap-1 flex-wrap">
              <span className="inline-flex items-center gap-0.5 text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800">
                <ShieldAlert className="w-2.5 h-2.5 shrink-0" />
                <span>{isAr ? `فائض ${formatMoney(cardExcessAmount)}` : `Excess ${formatMoney(cardExcessAmount)}`}</span>
              </span>
              {onSettleExcess && (isAdmin || currentRep?.role === 'supervisor') && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSettleExcess(contract.id, contract.customerName);
                  }}
                  className="px-1.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[9px] font-black cursor-pointer inline-flex items-center gap-0.5"
                >
                  <Zap className="w-2.5 h-2.5 fill-current" />
                  <span>{isAr ? 'تسوية' : 'Settle'}</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Col 8: Phone Number (رقم الهاتف) */}
        <div className="min-w-0" onClick={(e) => e.stopPropagation()}>
          {contract.customerPhone ? (
            <a
              href={`tel:${contract.customerPhone}`}
              className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline dir-ltr block truncate"
              title={contract.customerPhone}
            >
              {contract.customerPhone}
            </a>
          ) : (
            <span className="text-[11px] text-slate-400">—</span>
          )}
        </div>

        {/* Col 9: Row Actions */}
        <div
          className="flex items-center justify-end gap-1 flex-wrap"
          onClick={(e) => e.stopPropagation()}
        >
          {contract.remainingBalance <= 0 || contract.status === 'completed' ? (
            onDelete ? (
              <button
                type="button"
                onClick={(e) => onDelete(e, contract)}
                className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 active:scale-95 text-white font-black text-[11px] shadow-2xs transition-all cursor-pointer flex items-center gap-1 shrink-0"
                title={isAr ? 'حذف الزبون المكتمل' : 'Delete Completed'}
              >
                <Trash2 className="w-3 h-3" />
                <span>{isAr ? 'حذف' : 'Delete'}</span>
              </button>
            ) : (
              <span className="px-2 py-1 rounded-lg bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-black text-[10px]">
                {isAr ? 'مكتمل' : 'Paid'}
              </span>
            )
          ) : (
            <button
              type="button"
              onClick={(e) => onPay(e, contract)}
              className="px-2 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-black text-[11px] shadow-2xs transition-all cursor-pointer shrink-0"
            >
              {isAr ? 'تسديد' : 'Pay'}
            </button>
          )}
          <button
            type="button"
            onClick={(e) => onViewPayments(e, contract)}
            className="px-2 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 active:scale-95 text-white font-black text-[11px] shadow-2xs transition-all cursor-pointer shrink-0"
          >
            {isAr ? 'التسديدات' : 'Payments'}
          </button>
          {onDelete && !(contract.remainingBalance <= 0 || contract.status === 'completed') && (
            <button
              type="button"
              onClick={(e) => onDelete(e, contract)}
              className="p-1.5 rounded-lg hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 text-slate-400 dark:text-slate-500 transition-colors cursor-pointer shrink-0"
              title={isAr ? 'حذف الزبون / العقد' : 'Delete Customer'}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          {(onEdit || onDelete || extraActions.length > 0) && (
            <ActionMenu
              isAr={isAr}
              onEdit={onEdit ? (e) => onEdit(e, contract) : undefined}
              onDelete={onDelete ? (e) => onDelete(e, contract) : undefined}
              extraActions={extraActions}
            />
          )}
        </div>
      </div>

      {/* Mobile Compact Horizontal Row Layout (< md) */}
      <div className="md:hidden px-2.5 py-2.5 space-y-1.5">
        {/* Line 1: Index + Name + List + Phone */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0 flex-1" onClick={(e) => e.stopPropagation()}>
            {onToggleSelect && (
              <input
                type="checkbox"
                checked={Boolean(isSelected)}
                onChange={() => onToggleSelect(contract)}
                className="w-4 h-4 rounded border-slate-500 text-teal-600 focus:ring-teal-500 cursor-pointer shrink-0"
              />
            )}
            {index != null && (
              <span className="text-[10px] font-black text-slate-400 font-mono shrink-0">
                {index}.
              </span>
            )}
            <h3 className="text-xs font-black text-slate-900 dark:text-slate-100 truncate">
              {contract.customerName}
            </h3>
            <span className="text-[9.5px] font-extrabold px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-950/80 text-teal-700 dark:text-teal-300 border border-teal-200/80 dark:border-teal-800 truncate max-w-[90px] shrink-0">
              {contract.listName || (isAr ? 'عام' : 'General')}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
            <a
              href={`tel:${contract.customerPhone}`}
              className="text-[10px] font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 px-1.5 py-0.5 rounded border border-blue-200 dark:border-blue-800 dir-ltr"
            >
              {contract.customerPhone}
            </a>
            {showExpandToggle && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleExpand?.();
                }}
                className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-500"
              >
                {showPriceDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            )}
            {(onEdit || onDelete || extraActions.length > 0) && (
              <ActionMenu
                isAr={isAr}
                onEdit={onEdit ? (e) => onEdit(e, contract) : undefined}
                onDelete={onDelete ? (e) => onDelete(e, contract) : undefined}
                extraActions={extraActions}
              />
            )}
          </div>
        </div>

        {/* Line 2: Address / Item / Record / Distance */}
        <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400">
          <span className="truncate font-semibold">
            {contract.itemName ? `${contract.itemName} • ` : ''}
            {contract.customerAddress || (isAr ? 'العنوان: غير محدد' : 'No address')}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            {distanceMeters != null && Number.isFinite(distanceMeters) && (
              <span className="inline-flex items-center gap-0.5 text-[9.5px] font-extrabold text-emerald-700 dark:text-emerald-300">
                <MapPin className="w-2.5 h-2.5" />
                {formatDistanceLabel(distanceMeters, isAr)}
              </span>
            )}
            {contract.recordNumber != null && contract.recordNumber > 0 && (
              <span className="text-[9.5px] font-mono font-extrabold px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                #{contract.recordNumber}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-slate-800/80 border border-slate-700/80 text-[10px] font-bold">
          <span className="text-sky-300">
            {isAr ? 'القسط:' : 'Daily:'} {formatMoney(contract.dailyInstallment)}
          </span>
          <span className="text-indigo-300">
            {isAr ? 'سعر البيع:' : 'Sale:'} {formatMoney(contract.totalPrice)}
          </span>
        </div>

        {cardExcessAmount > 0 && (
          <div
            className="flex items-center justify-between gap-1 px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-[10px] font-extrabold text-amber-900 dark:text-amber-200"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="truncate">
              {isAr ? `فائض: ${formatMoney(cardExcessAmount)}` : `Excess: ${formatMoney(cardExcessAmount)}`}
            </span>
            {onSettleExcess && (isAdmin || currentRep?.role === 'supervisor') && (
              <button
                type="button"
                onClick={() => onSettleExcess(contract.id, contract.customerName)}
                className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[9.5px] font-black shrink-0"
              >
                {isAr ? 'تسوية الفائض' : 'Settle'}
              </button>
            )}
          </div>
        )}

        {/* Line 3: Paid, Remaining, and Compact Action Buttons */}
        <div className="flex items-center justify-between gap-2 pt-0.5" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center gap-2.5 text-[11px] font-black tabular-nums min-w-0">
            <span className="text-emerald-700 dark:text-emerald-300 truncate">
              {isAr ? 'واصل:' : 'Paid:'} {formatMoney(totalReceived)}
            </span>
            <span className="text-rose-700 dark:text-rose-300 truncate">
              {isAr ? 'متبقي:' : 'Rem:'} {formatMoney(contract.remainingBalance)}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {contract.remainingBalance <= 0 || contract.status === 'completed' ? (
              onDelete ? (
                <button
                  type="button"
                  onClick={(e) => onDelete(e, contract)}
                  className="px-2 py-1 rounded-lg bg-rose-600 text-white font-black text-[10px] flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{isAr ? 'حذف' : 'Del'}</span>
                </button>
              ) : (
                <span className="px-2 py-1 rounded-lg bg-emerald-100 text-emerald-800 font-black text-[10px]">
                  {isAr ? 'مكتمل' : 'Paid'}
                </span>
              )
            ) : (
              <button
                type="button"
                onClick={(e) => onPay(e, contract)}
                className="px-2.5 py-1 rounded-lg bg-blue-600 text-white font-black text-[10px]"
              >
                {isAr ? 'تسديد' : 'Pay'}
              </button>
            )}
            <button
              type="button"
              onClick={(e) => onViewPayments(e, contract)}
              className="px-2 py-1 rounded-lg bg-sky-600 text-white font-black text-[10px]"
            >
              {isAr ? 'التسديدات' : 'Payments'}
            </button>
          </div>
        </div>
      </div>

      {showMoveModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fadeIn"
          onClick={(e) => {
            e.stopPropagation();
            setShowMoveModal(false);
          }}
        >
          <div
            className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-sm p-5 shadow-2xl space-y-4 dir-rtl text-right animate-scaleUp"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-700/60">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/80 text-indigo-600 dark:text-indigo-400">
                  <ArrowRightLeft className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-sm text-slate-900 dark:text-slate-100">
                    {isAr ? 'نقل الزبون إلى قائمة أخرى' : 'Move Customer'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-bold truncate">
                    {contract.customerName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowMoveModal(false);
                }}
                className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-400 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                {isAr ? 'اختر القائمة المطلوب نقل الزبون إليها:' : 'Select destination list:'}
              </p>
              <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                {targetLists.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (onMoveCustomer) {
                        onMoveCustomer(contract.id, l.id, l.name);
                      }
                      setShowMoveModal(false);
                    }}
                    className="w-full py-2.5 px-3 rounded-xl bg-slate-50 hover:bg-indigo-50 dark:bg-slate-900/60 dark:hover:bg-indigo-950/60 border border-slate-200 dark:border-slate-700 hover:border-indigo-400 dark:hover:border-indigo-500 text-slate-800 dark:text-slate-200 font-extrabold text-xs transition-all flex items-center justify-between group cursor-pointer"
                  >
                    <span>{l.name}</span>
                    <ArrowRightLeft className="w-4 h-4 text-slate-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors" />
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowMoveModal(false);
              }}
              className="w-full py-2 rounded-xl bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 text-slate-700 dark:text-slate-200 font-extrabold text-xs transition-colors cursor-pointer"
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

