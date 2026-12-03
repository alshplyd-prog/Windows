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
      className={`group transition-colors cursor-pointer dir-rtl relative border-b border-slate-300 ${
        contract.status === 'completed' || contract.remainingBalance <= 0
          ? 'bg-emerald-50/40 hover:bg-emerald-50/70 print:bg-white'
          : 'bg-white hover:bg-slate-50'
      }`}
    >
      {/* Desktop / Tablet Table Row Layout (md and up) */}
      <div className="hidden md:grid md:grid-cols-[6.25rem_minmax(8rem,1.4fr)_minmax(5rem,0.9fr)_5.5rem_5.75rem_5.75rem_5.75rem_6.5rem_minmax(10.5rem,1.35fr)] print:grid print:grid-cols-[4.75rem_minmax(7rem,1.5fr)_minmax(4.5rem,0.9fr)_5rem_5.25rem_5.25rem_5.25rem_6rem] items-center gap-2.5 px-3 py-3">
        {/* Col 1: Checkbox, Index & Record Number */}
        <div className="flex items-center gap-2 min-w-0 border-l-2 border-slate-300 pl-3" onClick={(e) => e.stopPropagation()}>
          {onToggleSelect && (
            <input
              type="checkbox"
              checked={Boolean(isSelected)}
              onChange={() => onToggleSelect(contract)}
              className="print:hidden w-4 h-4 rounded border-slate-500 text-teal-600 focus:ring-teal-500 cursor-pointer shrink-0"
              title={isAr ? 'تحديد العقد' : 'Select contract'}
            />
          )}
          {index != null && (
            <span className="text-xs font-black text-black font-mono min-w-[1.25rem] text-center shrink-0">
              {index}
            </span>
          )}
          {contract.recordNumber != null && contract.recordNumber > 0 ? (
            <span
              className="text-[11px] font-black px-1.5 py-0.5 rounded-md bg-slate-100 text-black border border-slate-400 font-mono dir-ltr leading-none shrink-0"
              title={isAr ? `رقم السجل: ${contract.recordNumber}` : `Record #${contract.recordNumber}`}
            >
              #{contract.recordNumber}
            </span>
          ) : null}
        </div>

        {/* Col 2: Customer Name, List & Address */}
        <div className="min-w-0 space-y-0.5 pr-3">
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <h3 className="text-sm sm:text-[15px] font-black text-black truncate">
              {contract.customerName}
            </h3>
            <span className="text-[11px] font-black px-2 py-0.5 rounded-md bg-slate-100 text-black border border-slate-300 truncate max-w-[120px]">
              {contract.listName || (isAr ? 'عقد عام' : 'General')}
            </span>
            {contract.status === 'completed' && (
              <span className="text-[11px] font-black px-2 py-0.5 rounded-md bg-emerald-100 text-black border border-emerald-400 shrink-0">
                {isAr ? 'مكتمل' : 'Done'}
              </span>
            )}
            {distanceMeters != null && Number.isFinite(distanceMeters) && (
              <span className="print:hidden inline-flex items-center gap-0.5 text-[11px] font-black px-2 py-0.5 rounded-md bg-emerald-50 text-black border border-emerald-300 shrink-0">
                <MapPin className="w-3 h-3" />
                <span>{formatDistanceLabel(distanceMeters, isAr)}</span>
              </span>
            )}
          </div>
          {contract.customerAddress && (
            <div className="text-xs text-black truncate font-bold">
              {contract.customerAddress}
            </div>
          )}
        </div>

        {/* Col 3: Item Name */}
        <div className="min-w-0">
          <div className="text-xs sm:text-sm font-black text-black truncate" title={contract.itemName}>
            {contract.itemName || (isAr ? 'غير محدد' : '—')}
          </div>
        </div>

        {/* Col 4: Installment (القسط) */}
        <div className="min-w-0">
          <div className="text-xs sm:text-sm font-black text-black tabular-nums truncate">
            {formatMoney(contract.dailyInstallment)}
          </div>
        </div>

        {/* Col 5: Total Paid (الواصل) */}
        <div className="min-w-0">
          <div className="text-xs sm:text-sm font-black text-black tabular-nums truncate">
            {formatMoney(totalReceived)}
          </div>
        </div>

        {/* Col 6: Sale Price (سعر البيع) */}
        <div className="min-w-0">
          <div className="text-xs sm:text-sm font-black text-black tabular-nums truncate">
            {formatMoney(contract.totalPrice)}
          </div>
        </div>

        {/* Col 7: Remaining Balance (الباقي + Excess Alert) */}
        <div className="min-w-0 space-y-1">
          <div className="text-xs sm:text-sm font-black text-black tabular-nums truncate">
            {contract.remainingBalance <= 0 || contract.status === 'completed'
              ? (isAr ? '0 د.ع' : '0 IQD')
              : formatMoney(contract.remainingBalance)}
          </div>
          {cardExcessAmount > 0 && (
            <div className="flex items-center gap-1 flex-wrap">
              <span className="inline-flex items-center gap-0.5 text-[10px] font-black px-1.5 py-0.5 rounded bg-amber-100 text-black border border-amber-400">
                <ShieldAlert className="w-3 h-3 shrink-0" />
                <span>{isAr ? `فائض ${formatMoney(cardExcessAmount)}` : `Excess ${formatMoney(cardExcessAmount)}`}</span>
              </span>
              {onSettleExcess && (isAdmin || currentRep?.role === 'supervisor') && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSettleExcess(contract.id, contract.customerName);
                  }}
                  className="print:hidden h-6 px-2 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black cursor-pointer inline-flex items-center gap-0.5"
                >
                  <Zap className="w-3 h-3 fill-current" />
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
              className="text-xs sm:text-sm font-black text-black hover:underline dir-ltr block truncate"
              title={contract.customerPhone}
            >
              {contract.customerPhone}
            </a>
          ) : (
            <span className="text-xs font-bold text-black">—</span>
          )}
        </div>

        {/* Col 9: Row Actions (Always aligned on one uniform line) */}
        <div
          className="print:hidden flex items-center justify-end gap-1.5 flex-nowrap shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          {contract.remainingBalance <= 0 || contract.status === 'completed' ? (
            onDelete ? (
              <button
                type="button"
                onClick={(e) => onDelete(e, contract)}
                className="h-8 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 active:scale-95 text-white font-black text-xs shadow-2xs transition-all cursor-pointer inline-flex items-center justify-center gap-1 shrink-0 whitespace-nowrap"
                title={isAr ? 'حذف الزبون المكتمل' : 'Delete Completed'}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isAr ? 'حذف' : 'Delete'}</span>
              </button>
            ) : (
              <span className="h-8 px-2.5 rounded-lg bg-emerald-100 text-black border border-emerald-400 font-black text-xs inline-flex items-center justify-center shrink-0 whitespace-nowrap">
                {isAr ? 'مكتمل' : 'Paid'}
              </span>
            )
          ) : (
            <button
              type="button"
              onClick={(e) => onPay(e, contract)}
              className="h-8 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-black text-xs shadow-2xs transition-all cursor-pointer inline-flex items-center justify-center shrink-0 whitespace-nowrap"
            >
              {isAr ? 'تسديد' : 'Pay'}
            </button>
          )}
          <button
            type="button"
            onClick={(e) => onViewPayments(e, contract)}
            className="h-8 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 active:scale-95 text-white font-black text-xs shadow-2xs transition-all cursor-pointer inline-flex items-center justify-center shrink-0 whitespace-nowrap"
          >
            {isAr ? 'التسديدات' : 'Payments'}
          </button>
          {onDelete && !(contract.remainingBalance <= 0 || contract.status === 'completed') && (
            <button
              type="button"
              onClick={(e) => onDelete(e, contract)}
              className="h-8 w-8 rounded-lg border border-slate-300 bg-white hover:bg-rose-50 hover:text-rose-700 text-black transition-colors cursor-pointer inline-flex items-center justify-center shrink-0"
              title={isAr ? 'حذف الزبون / العقد' : 'Delete Customer'}
            >
              <Trash2 className="w-4 h-4" />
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
      <div className="md:hidden print:hidden px-3 py-3 space-y-2 bg-white">
        {/* Line 1: Index + Name + List + Phone */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0 flex-1" onClick={(e) => e.stopPropagation()}>
            {onToggleSelect && (
              <input
                type="checkbox"
                checked={Boolean(isSelected)}
                onChange={() => onToggleSelect(contract)}
                className="w-4 h-4 rounded border-slate-500 text-teal-600 focus:ring-teal-500 cursor-pointer shrink-0"
              />
            )}
            <div className="flex items-center gap-2 shrink-0 pl-1 border-l border-slate-300">
              {index != null && (
                <span className="text-xs font-black text-black font-mono shrink-0">
                  {index}.
                </span>
              )}
              {contract.recordNumber != null && contract.recordNumber > 0 && (
                <span className="text-[11px] font-mono font-black px-1.5 py-0.5 rounded bg-slate-100 border border-slate-400 text-black shrink-0">
                  #{contract.recordNumber}
                </span>
              )}
            </div>
            <h3 className="text-sm font-black text-black truncate">
              {contract.customerName}
            </h3>
            <span className="text-[11px] font-black px-1.5 py-0.5 rounded bg-slate-100 text-black border border-slate-300 truncate max-w-[90px] shrink-0">
              {contract.listName || (isAr ? 'عام' : 'General')}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
            {contract.customerPhone && (
              <a
                href={`tel:${contract.customerPhone}`}
                className="text-xs font-black text-black bg-slate-100 px-2 py-0.5 rounded border border-slate-300 dir-ltr"
              >
                {contract.customerPhone}
              </a>
            )}
            {showExpandToggle && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleExpand?.();
                }}
                className="h-8 w-8 rounded-lg border border-slate-300 bg-white text-black inline-flex items-center justify-center shrink-0"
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

        {/* Line 2: Address / Item / Distance */}
        <div className="flex items-center justify-between gap-2 text-xs text-black">
          <span className="truncate font-bold">
            {contract.itemName ? `${contract.itemName} • ` : ''}
            {contract.customerAddress || (isAr ? 'العنوان: غير محدد' : 'No address')}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {distanceMeters != null && Number.isFinite(distanceMeters) && (
              <span className="inline-flex items-center gap-0.5 text-[11px] font-black text-black">
                <MapPin className="w-3 h-3" />
                {formatDistanceLabel(distanceMeters, isAr)}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-300 text-xs font-black text-black">
          <span>
            {isAr ? 'القسط:' : 'Daily:'} {formatMoney(contract.dailyInstallment)}
          </span>
          <span>
            {isAr ? 'سعر البيع:' : 'Sale:'} {formatMoney(contract.totalPrice)}
          </span>
        </div>

        {cardExcessAmount > 0 && (
          <div
            className="flex items-center justify-between gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-300 text-xs font-black text-black"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="truncate">
              {isAr ? `فائض: ${formatMoney(cardExcessAmount)}` : `Excess: ${formatMoney(cardExcessAmount)}`}
            </span>
            {onSettleExcess && (isAdmin || currentRep?.role === 'supervisor') && (
              <button
                type="button"
                onClick={() => onSettleExcess(contract.id, contract.customerName)}
                className="px-2.5 py-1 rounded bg-emerald-600 text-white text-[11px] font-black shrink-0"
              >
                {isAr ? 'تسوية الفائض' : 'Settle'}
              </button>
            )}
          </div>
        )}

        {/* Line 3: Paid, Remaining, and Compact Action Buttons */}
        <div className="flex items-center justify-between gap-2 pt-0.5" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center gap-3 text-xs font-black tabular-nums min-w-0 text-black">
            <span className="truncate">
              {isAr ? 'واصل:' : 'Paid:'} {formatMoney(totalReceived)}
            </span>
            <span className="truncate">
              {isAr ? 'متبقي:' : 'Rem:'} {formatMoney(contract.remainingBalance)}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0 flex-nowrap">
            {contract.remainingBalance <= 0 || contract.status === 'completed' ? (
              onDelete ? (
                <button
                  type="button"
                  onClick={(e) => onDelete(e, contract)}
                  className="h-8 px-2.5 rounded-lg bg-rose-600 text-white font-black text-xs inline-flex items-center gap-1 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isAr ? 'حذف' : 'Del'}</span>
                </button>
              ) : (
                <span className="h-8 px-2.5 rounded-lg bg-emerald-100 text-black border border-emerald-400 font-black text-xs inline-flex items-center shrink-0">
                  {isAr ? 'مكتمل' : 'Paid'}
                </span>
              )
            ) : (
              <button
                type="button"
                onClick={(e) => onPay(e, contract)}
                className="h-8 px-3 rounded-lg bg-blue-600 text-white font-black text-xs inline-flex items-center shrink-0"
              >
                {isAr ? 'تسديد' : 'Pay'}
              </button>
            )}
            <button
              type="button"
              onClick={(e) => onViewPayments(e, contract)}
              className="h-8 px-2.5 rounded-lg bg-sky-600 text-white font-black text-xs inline-flex items-center shrink-0"
            >
              {isAr ? 'التسديدات' : 'Payments'}
            </button>
          </div>
        </div>
      </div>

      {showMoveModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fadeIn print:hidden"
          onClick={(e) => {
            e.stopPropagation();
            setShowMoveModal(false);
          }}
        >
          <div
            className="bg-white border border-slate-300 rounded-2xl w-full max-w-sm p-5 shadow-2xl space-y-4 dir-rtl text-right animate-scaleUp"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200">
                  <ArrowRightLeft className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-sm text-black">
                    {isAr ? 'نقل الزبون إلى قائمة أخرى' : 'Move Customer'}
                  </h3>
                  <p className="text-xs text-black font-bold truncate">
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
                className="p-1.5 rounded-xl hover:bg-slate-100 text-black transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-black text-black">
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
                    className="w-full py-2.5 px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-black font-extrabold text-xs transition-all flex items-center justify-between group cursor-pointer"
                  >
                    <span>{l.name}</span>
                    <ArrowRightLeft className="w-4 h-4 text-black transition-colors" />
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
              className="w-full py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-black font-black text-xs transition-colors cursor-pointer"
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

