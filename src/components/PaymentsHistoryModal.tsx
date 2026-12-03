import React, { useState, useEffect } from 'react';
import { X, Receipt, Printer, Edit2, Trash2, Calendar, Filter, Search, FolderKanban, CheckSquare, Square, Zap, Lock, ShieldCheck, ChevronDown } from 'lucide-react';
import { PaymentRecord, Language, SalesRepresentative, InstallmentContract, CustomerList } from '../types';
import { numberToArabicWords } from '../lib/tafqeet';
import { DEFAULT_DUPLICATE_RECEIPT_WARNING, triggerA4PagePrint } from '../lib/bluetoothPrinter';
import { formatPaymentDateTime, formatPaymentTime, getLocalDateString } from '../lib/dateUtils';
import { normalizeEntityName } from '../lib/nameHelpers';
import { getPaymentReceiptBalances } from '../lib/paymentCalculator';
import { RtlDateField } from './RtlDateField';

interface PaymentsHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  payments: PaymentRecord[];
  contracts?: InstallmentContract[];
  customerLists?: CustomerList[];
  customerFilterId?: string | null;
  lang: Language;
  currentRep?: SalesRepresentative | null;
  onUpdatePayment?: (payment: PaymentRecord, newAmount: number, newNote?: string, newPaymentDate?: string, newRepName?: string) => Promise<void> | void;
  onUpdateMultiplePaymentsDate?: (payments: PaymentRecord[], newPaymentDate: string) => Promise<void> | void;
  onDeletePayment?: (payment: PaymentRecord) => void;
  onDeleteMultiplePayments?: (payments: PaymentRecord[]) => Promise<void> | void;
  onPrintReceipt?: (receiptData: any) => void;
  onSettleExcessPayment?: (contractId: string, customerName?: string) => Promise<void> | void;
}

export const PaymentsHistoryModal: React.FC<PaymentsHistoryModalProps> = ({
  isOpen,
  onClose,
  payments,
  contracts = [],
  customerLists = [],
  customerFilterId,
  lang,
  currentRep,
  onUpdatePayment,
  onUpdateMultiplePaymentsDate,
  onDeletePayment,
  onDeleteMultiplePayments,
  onPrintReceipt,
  onSettleExcessPayment,
}) => {
  const prevIsOpenRef = React.useRef(false);
  const prevCustomerFilterIdRef = React.useRef<string | null | undefined>(undefined);
  const onCloseRef = React.useRef(onClose);
  const modalPrintRef = React.useRef<HTMLDivElement>(null);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  // Initialize dates strictly when modal transitions from closed to open, or if customerFilterId changes
  useEffect(() => {
    if (isOpen) {
      const isJustOpened = !prevIsOpenRef.current;
      const isFilterChanged = prevCustomerFilterIdRef.current !== customerFilterId;

      if (isJustOpened || isFilterChanged) {
        if (customerFilterId) {
          // When opened for a specific customer ("عرض التسديدات"), show ALL payments across all dates to everyone
          setStartDate('');
          setEndDate('');
          setFilterListId('all');
        } else if (isJustOpened) {
          const today = getLocalDateString();
          setStartDate(today);
          setEndDate(today);
          setFilterListId('all');
        }
      }
    }
    prevIsOpenRef.current = isOpen;
    prevCustomerFilterIdRef.current = customerFilterId;
  }, [isOpen, customerFilterId]);

  // Mobile Back Button / Gesture support (popstate) isolated from date state
  useEffect(() => {
    if (!isOpen) return;
    window.history.pushState({ modal: 'payments_history' }, '');
    const handlePopState = () => {
      onCloseRef.current?.();
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [isOpen]);

  const [filterListId, setFilterListId] = useState<string>('all');
  const [startDate, setStartDate] = useState<string>(() => getLocalDateString());
  const [endDate, setEndDate] = useState<string>(() => getLocalDateString());
  const [filterQuery, setFilterQuery] = useState<string>('');

  // Payment editing state for Admin
  const [editingPayment, setEditingPayment] = useState<PaymentRecord | null>(null);
  const [editAmount, setEditAmount] = useState<string>('');
  const [editNote, setEditNote] = useState<string>('');
  const [editDate, setEditDate] = useState<string>('');
  const [editRepName, setEditRepName] = useState<string>('');
  const [isSavingEdit, setIsSavingEdit] = useState<boolean>(false);

  const [deletingPaymentId, setDeletingPaymentId] = useState<string | null>(null);

  const [selectedPaymentIds, setSelectedPaymentIds] = useState<string[]>([]);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState<boolean>(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState<boolean>(false);
  const [isBulkUpdatingDate, setIsBulkUpdatingDate] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) {
      setSelectedPaymentIds([]);
      setConfirmBulkDelete(false);
      setIsBulkDeleting(false);
      setIsBulkUpdatingDate(false);
      setEditingPayment(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const isAr = lang === 'ar';
  const isAdmin = currentRep?.role === 'admin';
  const canEditPayment = isAdmin;
  const canDelete = isAdmin || currentRep?.canDelete === true;
  const canSelectPayments = canDelete || canEditPayment;

  // Separate ID lookup from Name lookup so a payment with contractId NEVER falls back to a same-name contract
  const contractByIdMap = new Map<string, InstallmentContract>();
  const contractByNameMap = new Map<string, InstallmentContract>();
  (contracts || []).forEach((c) => {
    if (!c) return;
    if (c.id) contractByIdMap.set(String(c.id).trim(), c);
    if (c.customerName) {
      if (!contractByNameMap.has(c.customerName)) {
        contractByNameMap.set(c.customerName, c);
      }
      const norm = normalizeEntityName(c.customerName);
      if (norm && !contractByNameMap.has(norm)) {
        contractByNameMap.set(norm, c);
      }
    }
  });

  const resolveContractForPayment = (p: PaymentRecord): InstallmentContract | null => {
    const pCid = p.contractId ? String(p.contractId).trim() : '';
    if (pCid) {
      return contractByIdMap.get(pCid) || null;
    }
    if (p.customerName) {
      return contractByNameMap.get(p.customerName) || contractByNameMap.get(normalizeEntityName(p.customerName)) || null;
    }
    return null;
  };

  const listMap = new Map<string, CustomerList>();
  (customerLists || []).forEach((l) => {
    if (l && l.id) listMap.set(l.id, l);
  });

  const safePayments = Array.isArray(payments) ? payments.filter(Boolean) : [];

  // Filter logic
  const filtered = safePayments.filter((p) => {
    if (!p) return false;
    const contract = resolveContractForPayment(p);

    // 1. List filter
    if (filterListId !== 'all') {
      if (!contract || contract.listId !== filterListId) {
        return false;
      }
    }

    // 2. Date range filter
    if (startDate || endDate) {
      const pDateStr = getLocalDateString(p.paymentDate || p.createdAt);
      if (!pDateStr) return false;
      if (startDate && pDateStr < startDate) return false;
      if (endDate && pDateStr > endDate) return false;
    }

    // 3. Search query filter
    if (filterQuery && filterQuery.trim()) {
      const q = filterQuery.trim().toLowerCase();
      const numericQ = q.replace(/^#/, '');
      const custName = p.customerName || contract?.customerName || '';
      const matchCustomer = custName.toLowerCase().includes(q);
      const matchNote = p.note && (p.note || '').toLowerCase().includes(q);
      const matchRep = p.repName && (p.repName || '').toLowerCase().includes(q);
      const matchRecordNum =
        Boolean(numericQ && /^\d+$/.test(numericQ)) &&
        contract?.recordNumber != null &&
        String(contract.recordNumber) === numericQ;
      if (!matchCustomer && !matchNote && !matchRep && !matchRecordNum) return false;
    }

    return true;
  });

  const startEditPayment = (p: PaymentRecord) => {
    setEditingPayment(p);
    setEditAmount(String(p.amountPaid ?? p.amount ?? ''));
    setEditNote(p.note || '');
    setEditDate(p.paymentDate ? getLocalDateString(p.paymentDate) : getLocalDateString());
    setEditRepName(p.repName || '');
  };

  const handleSaveEdit = async () => {
    if (!editingPayment || !onUpdatePayment) return;
    const num = Number(editAmount);
    if (isNaN(num) || num <= 0) {
      alert(isAr ? 'يرجى إدخال مبلغ صحيح أكبر من الصفر' : 'Please enter a valid amount greater than zero');
      return;
    }
    setIsSavingEdit(true);
    try {
      const targetDate = editDate ? editDate.trim() : (editingPayment.paymentDate || getLocalDateString());
      await onUpdatePayment(editingPayment, num, editNote.trim(), targetDate, editRepName.trim());
      setEditingPayment(null);
    } catch (err) {
      console.error('Failed to save edited payment:', err);
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleBulkDateChange = async (newDate: string) => {
    const cleanDate = newDate.trim();
    if (!cleanDate || !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return;
    if (!onUpdateMultiplePaymentsDate && !onUpdatePayment) return;

    const toUpdate = filtered.filter((p) => selectedPaymentIds.includes(p.id));
    if (toUpdate.length === 0) return;

    setIsBulkUpdatingDate(true);
    try {
      if (onUpdateMultiplePaymentsDate) {
        await onUpdateMultiplePaymentsDate(toUpdate, cleanDate);
      } else if (onUpdatePayment) {
        for (const p of toUpdate) {
          const amt = Number(p.amountPaid ?? (p as any).amount ?? 0) || 0;
          await onUpdatePayment(p, amt, p.note, cleanDate, p.repName);
        }
      }
      // Keep updated records visible inside active date filters
      if (startDate && cleanDate < startDate) setStartDate(cleanDate);
      if (endDate && cleanDate > endDate) setEndDate(cleanDate);
      setSelectedPaymentIds([]);
    } catch (err) {
      console.error('Failed to bulk update payment dates:', err);
    } finally {
      setIsBulkUpdatingDate(false);
    }
  };

  const totalSum = filtered.reduce((sum, p) => sum + (Number(p.amountPaid ?? (p as any).amount ?? 0) || 0), 0);

  const normFilterId = normalizeEntityName(customerFilterId);
  const filterIdTrim = customerFilterId ? String(customerFilterId).trim() : '';
  const activeContract = customerFilterId
    ? contractByIdMap.get(filterIdTrim) ||
      contracts.find(
        (c) =>
          c && (
            c.customerName === customerFilterId ||
            (c.customerName && normalizeEntityName(c.customerName) === normFilterId)
          )
      )
    : null;
  const expectedInstallmentTotal = activeContract
    ? ((activeContract.totalPrice || 0) - (activeContract.advancePayment || 0) > 0
        ? (activeContract.totalPrice || 0) - (activeContract.advancePayment || 0)
        : (activeContract.totalPaid || 0) + (activeContract.remainingBalance || 0))
    : 0;
  const excessAmount =
    activeContract && totalSum > expectedInstallmentTotal && expectedInstallmentTotal > 0
      ? totalSum - expectedInstallmentTotal
      : 0;
  const isExcess = excessAmount > 0;

  const formatMoney = (val: number | undefined | null) => {
    return (Number(val) || 0).toLocaleString('en-US') + (isAr ? ' د.ع' : ' IQD');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/65 backdrop-blur-sm animate-in fade-in duration-200 dir-rtl">
      <div
        ref={modalPrintRef}
        className="bg-white text-black rounded-3xl w-full max-w-6xl xl:max-w-7xl shadow-2xl border border-slate-300 overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar (White + Black Text + طباعة A4) */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-300 bg-white text-black shrink-0 print:hidden">
          <div className="flex items-center gap-2">
            <Receipt className="w-5 h-5 text-black" />
            <span className="text-sm sm:text-base font-black text-black">
              {isAr ? 'سجل التسديدات والمقبوضات' : 'Payments History'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => triggerA4PagePrint(modalPrintRef.current)}
              className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-black text-white font-black text-xs inline-flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
              title={isAr ? 'طباعة سجل التسديدات بحجم A4' : 'Print Payments A4'}
            >
              <Printer className="w-4 h-4" />
              <span>{isAr ? 'طباعة A4' : 'Print A4'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-black bg-slate-100 hover:bg-slate-200 border border-slate-300 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Filters Bar or Customer Info Header */}
        {customerFilterId ? (
          <div className="p-3 bg-slate-50 border-b border-slate-300 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-black text-black shrink-0 print:hidden">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="w-2.5 h-2.5 rounded-full bg-teal-600" />
              <span className="text-black font-black">
                {isAr
                  ? `التسديدات الخاصة بالزبون: ${activeContract?.customerName || payments[0]?.customerName || customerFilterId || 'المحدد'}`
                  : `Payments for: ${activeContract?.customerName || payments[0]?.customerName || customerFilterId || ''}`}
              </span>
            </div>
            <div className="flex items-center gap-3 flex-wrap">
              {activeContract && (
                <span className="text-xs sm:text-sm font-black text-black bg-white border border-slate-300 px-3 py-1 rounded-lg flex items-center gap-1.5 flex-wrap">
                  <span>{isAr ? 'الواصل: ' : 'Paid: '}</span>
                  <span className="font-black text-black">
                    {formatMoney(Math.min(expectedInstallmentTotal, totalSum))}
                  </span>
                  <span>{' | '}</span>
                  <span>{isAr ? 'الباقي: ' : 'Remaining: '}</span>
                  <span className="font-black text-black">
                    {formatMoney(Math.max(0, expectedInstallmentTotal - totalSum))}
                  </span>
                  {isExcess && (
                    <>
                      <span>{' | '}</span>
                      <span className="font-black text-black bg-amber-100 px-2 py-0.5 rounded-md border border-amber-400">
                        {isAr ? `فائض بحوزة المندوب: ${formatMoney(excessAmount)}` : `Excess with rep: ${formatMoney(excessAmount)}`}
                      </span>
                    </>
                  )}
                </span>
              )}
              {isExcess && onSettleExcessPayment && activeContract && (
                <button
                  type="button"
                  onClick={() => onSettleExcessPayment(activeContract.id, activeContract.customerName)}
                  className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black shadow-xs flex items-center gap-1.5 cursor-pointer"
                  title={isAr ? 'تسوية وتصفير الحساب فوراً وإرجاع الفائض' : 'Settle excess payment'}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{isAr ? 'تسوية وتصفير الحساب' : 'Settle Account'}</span>
                </button>
              )}
              {activeContract?.itemName && (
                <span className="text-xs font-black text-black bg-white border border-slate-300 px-2.5 py-1 rounded-lg">
                  {isAr
                    ? `المادة: ${activeContract.itemName}`
                    : `Item: ${activeContract.itemName}`}
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="p-2.5 bg-slate-50 border-b border-slate-300 text-black print:hidden shrink-0 space-y-2">
            {/* Row 1: The 3 Filter Controls (List, From Date, To Date) strictly in 1 row */}
            <div className="grid grid-cols-3 gap-2 text-xs w-full">
              {/* 1. Customer List Selector */}
              <div className="relative flex items-center justify-between gap-1 bg-white px-2.5 py-2 rounded-xl border border-slate-300 shadow-2xs w-full min-w-0">
                <span className="font-black text-black text-[11px] sm:text-xs shrink-0">
                  {isAr ? 'القائمة:' : 'List:'}
                </span>
                <span className="font-bold text-black text-xs truncate min-w-0 flex-1 text-center">
                  {filterListId === 'all'
                    ? (isAr ? 'جميع القوائم' : 'All Lists')
                    : (customerLists.find((l) => l.id === filterListId)?.name || (isAr ? 'قائمة' : 'List'))}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-black shrink-0 pointer-events-none" />
                <select
                  value={filterListId}
                  onChange={(e) => setFilterListId(e.target.value)}
                  className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                  title={isAr ? 'تحديد القائمة' : 'Select List'}
                >
                  <option value="all">{isAr ? 'جميع القوائم' : 'All Lists'}</option>
                  {customerLists.map((list) => (
                    <option key={list.id} value={list.id}>
                      {list.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* 2. Start Date */}
              <RtlDateField
                value={startDate}
                onChange={setStartDate}
                label={isAr ? 'من:' : 'From:'}
                iconClassName="text-emerald-700"
                isAr={isAr}
                title={isAr ? 'من تاريخ' : 'From Date'}
              />

              {/* 3. End Date */}
              <RtlDateField
                value={endDate}
                onChange={setEndDate}
                label={isAr ? 'إلى:' : 'To:'}
                iconClassName="text-teal-700"
                isAr={isAr}
                title={isAr ? 'إلى تاريخ' : 'To Date'}
              />
            </div>

            {/* Row 2: Search Box and Bulk/Reset actions */}
            <div className="flex items-center gap-2 w-full">
              {/* Search Query */}
              <div className="flex items-center gap-2 bg-white px-3 py-2 rounded-xl border border-slate-300 flex-1 min-w-0 shadow-2xs">
                <Search className="w-4 h-4 text-black shrink-0" />
                <input
                  type="text"
                  value={filterQuery}
                  onChange={(e) => setFilterQuery(e.target.value)}
                  placeholder={isAr ? 'بحث بالاسم، المندوب، ملاحظة...' : 'Search name, rep, note...'}
                  className="w-full bg-transparent font-bold text-black focus:outline-none placeholder:text-slate-500 text-xs sm:text-sm"
                />
              </div>

              {/* Reset Filters button if active */}
              {(filterListId !== 'all' || startDate || endDate || filterQuery) && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterListId('all');
                    setStartDate('');
                    setEndDate('');
                    setFilterQuery('');
                  }}
                  className="px-3 py-2 rounded-xl bg-white border border-slate-300 text-black font-black hover:bg-slate-100 text-xs transition-colors shrink-0 whitespace-nowrap cursor-pointer shadow-2xs"
                >
                  {isAr ? 'إعادة ضبط' : 'Reset'}
                </button>
              )}

              {canSelectPayments && filtered.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (selectedPaymentIds.length === filtered.length) {
                      setSelectedPaymentIds([]);
                    } else {
                      setSelectedPaymentIds(filtered.map((p) => p.id));
                    }
                  }}
                  className={`px-3 py-2 rounded-xl font-black text-xs transition-colors flex items-center gap-1 shadow-2xs cursor-pointer shrink-0 whitespace-nowrap ${
                    selectedPaymentIds.length === filtered.length && filtered.length > 0
                      ? 'bg-amber-500 text-white hover:bg-amber-600'
                      : 'bg-white hover:bg-slate-100 text-black border border-slate-300'
                  }`}
                >
                  {selectedPaymentIds.length === filtered.length && filtered.length > 0 ? (
                    <>
                      <CheckSquare className="w-3 h-3" />
                      <span>{isAr ? 'إلغاء الكل' : 'Deselect'}</span>
                    </>
                  ) : (
                    <>
                      <Square className="w-3 h-3" />
                      <span>{isAr ? 'تحديد الكل' : 'Select'} ({filtered.length})</span>
                    </>
                  )}
                </button>
              )}

              {canEditPayment && (onUpdateMultiplePaymentsDate || onUpdatePayment) && selectedPaymentIds.length > 0 && !confirmBulkDelete && (
                <RtlDateField
                  value=""
                  disabled={isBulkUpdatingDate}
                  isAr={isAr}
                  allowClear={false}
                  onChange={(val) => {
                    if (val) {
                      handleBulkDateChange(val);
                    }
                  }}
                  customTrigger={({ open }) => (
                    <button
                      type="button"
                      disabled={isBulkUpdatingDate}
                      onClick={open}
                      className="px-2 py-1 rounded-xl font-black text-[10px] sm:text-[11px] bg-blue-600 hover:bg-blue-700 text-white transition-colors flex items-center gap-1 shadow-2xs cursor-pointer shrink-0 whitespace-nowrap animate-in fade-in"
                      title={isAr ? 'تغيير تاريخ جميع التسديدات المحددة' : 'Change date for selected payments'}
                    >
                      {isBulkUpdatingDate ? (
                        <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <Calendar className="w-3.5 h-3.5" />
                      )}
                      <span>{isAr ? 'تاريخ' : 'Date'}</span>
                    </button>
                  )}
                />
              )}

              {canDelete && selectedPaymentIds.length > 0 && !confirmBulkDelete && (
                <button
                  type="button"
                  onClick={() => setConfirmBulkDelete(true)}
                  className="px-2.5 py-1 rounded-xl font-black text-[10px] sm:text-[11px] bg-rose-600 hover:bg-rose-700 text-white transition-colors flex items-center gap-1 shadow-2xs cursor-pointer shrink-0 whitespace-nowrap animate-in fade-in"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{isAr ? `حذف (${selectedPaymentIds.length})` : `Delete (${selectedPaymentIds.length})`}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Table Content */}
        <div className="p-3 sm:p-4 overflow-y-auto print:overflow-visible flex-1 bg-white text-black">
          {/* Printable A4 Header */}
          <div className="hidden print:block text-center border-b-2 border-black pb-3 mb-3">
            <h1 className="text-xl font-black text-black">
              {isAr ? 'سجل التسديدات والمقبوضات' : 'Payments History Report'}
            </h1>
            <p className="text-xs font-bold text-black mt-1">
              {customerFilterId
                ? `${isAr ? 'الزبون:' : 'Customer:'} ${activeContract?.customerName || payments[0]?.customerName || ''}`
                : startDate || endDate
                ? `${isAr ? 'الفترة:' : 'Range:'} ${startDate || '—'} ${isAr ? 'إلى' : 'to'} ${endDate || '—'}`
                : (isAr ? 'جميع التسديدات المسجلة' : 'All Recorded Payments')}
            </p>
            <div className="mt-2 grid grid-cols-3 gap-2 border border-black p-2 rounded-lg text-xs font-black text-black">
              <div>{isAr ? 'عدد الوصلات:' : 'Count:'} {filtered.length.toLocaleString('en-US')}</div>
              <div>{isAr ? 'إجمالي المقبوضات:' : 'Total:'} {formatMoney(totalSum)}</div>
              <div>
                {activeContract
                  ? `${isAr ? 'المتبقي:' : 'Remaining:'} ${formatMoney(Math.max(0, expectedInstallmentTotal - totalSum))}`
                  : `${isAr ? 'تاريخ الطباعة:' : 'Printed:'} ${getLocalDateString()}`}
              </div>
            </div>
          </div>

          {canSelectPayments && selectedPaymentIds.length > 0 && (
            <div className="mb-3 p-3 bg-rose-50 border border-rose-300 rounded-2xl flex flex-wrap items-center justify-between gap-3 animate-in fade-in duration-200 print:hidden">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-rose-600 animate-pulse" />
                <p className="text-xs font-black text-rose-900">
                  {isAr
                    ? `تم تحديد (${selectedPaymentIds.length}) دفعة للتسديد`
                    : `Selected (${selectedPaymentIds.length}) payments`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedPaymentIds([])}
                  disabled={isBulkUpdatingDate || isBulkDeleting}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white hover:bg-slate-100 text-black border border-slate-300"
                >
                  {isAr ? 'إلغاء التحديد' : 'Deselect All'}
                </button>

                {canEditPayment && (onUpdateMultiplePaymentsDate || onUpdatePayment) && !confirmBulkDelete && (
                  <RtlDateField
                    value=""
                    disabled={isBulkUpdatingDate || isBulkDeleting}
                    isAr={isAr}
                    allowClear={false}
                    onChange={(val) => {
                      if (val) {
                        handleBulkDateChange(val);
                      }
                    }}
                    customTrigger={({ open }) => (
                      <button
                        type="button"
                        disabled={isBulkUpdatingDate || isBulkDeleting}
                        onClick={open}
                        className="px-3 py-1.5 rounded-xl text-xs font-black bg-blue-600 hover:bg-blue-700 text-white shadow-md flex items-center gap-1.5 cursor-pointer"
                        title={isAr ? 'اختيار تاريخ لتغيير جميع التسديدات المحددة' : 'Pick a date to update all selected payments'}
                      >
                        {isBulkUpdatingDate ? (
                          <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        ) : (
                          <Calendar className="w-3.5 h-3.5" />
                        )}
                        <span>{isAr ? 'تغيير التاريخ' : 'Change Date'}</span>
                      </button>
                    )}
                  />
                )}

                {canDelete && (confirmBulkDelete ? (
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-extrabold text-rose-800">
                      {isAr ? 'تأكيد حذف الكل بشكل نهائي؟' : 'Confirm bulk deletion?'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setConfirmBulkDelete(false)}
                      disabled={isBulkDeleting}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-white text-black border border-slate-300"
                    >
                      {isAr ? 'تراجع' : 'Cancel'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!onDeletePayment && !onDeleteMultiplePayments) return;
                        setIsBulkDeleting(true);
                        try {
                          const toDelete = filtered.filter((p) => selectedPaymentIds.includes(p.id));
                          if (toDelete.length > 0) {
                            if (onDeleteMultiplePayments) {
                              await onDeleteMultiplePayments(toDelete);
                            } else if (onDeletePayment) {
                              for (const p of toDelete) {
                                await onDeletePayment(p);
                              }
                            }
                          }
                          setSelectedPaymentIds([]);
                        } catch (err) {
                          console.error('Failed to bulk delete payments:', err);
                        } finally {
                          setIsBulkDeleting(false);
                          setConfirmBulkDelete(false);
                        }
                      }}
                      disabled={isBulkDeleting}
                      className="px-3 py-1.5 rounded-lg text-xs font-black bg-rose-600 text-white shadow-md flex items-center gap-1"
                    >
                      {isBulkDeleting ? (
                        <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <Trash2 className="w-3 h-3" />
                      )}
                      <span>{isAr ? 'نعم، حذف النهائي' : 'Yes, Delete'}</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmBulkDelete(true)}
                    className="px-3.5 py-1.5 rounded-xl text-xs font-black bg-rose-600 hover:bg-rose-700 text-white shadow-md flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isAr ? 'حذف المحدد' : 'Delete Selected'}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {filtered.length > 0 ? (
            <div className="overflow-x-auto overflow-y-auto print:overflow-visible border border-slate-400 rounded-2xl shadow-2xs max-h-[calc(88vh-250px)] print:max-h-none bg-white">
              <table className="w-full text-right text-sm min-w-[760px] border-collapse bg-white text-black">
                <thead className="sticky top-0 z-20 bg-slate-100 border-b-2 border-slate-400 shadow-xs">
                  <tr className="text-black font-black text-xs sm:text-sm">
                    {canSelectPayments && (
                      <th className="py-3 px-3 text-center w-10 sticky top-0 bg-slate-100 print:hidden">
                        <input
                          type="checkbox"
                          checked={filtered.length > 0 && selectedPaymentIds.length === filtered.length}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedPaymentIds(filtered.map((p) => p.id));
                            } else {
                              setSelectedPaymentIds([]);
                            }
                          }}
                          className="w-4 h-4 rounded border-slate-400 text-amber-500 focus:ring-amber-500 cursor-pointer"
                        />
                      </th>
                    )}
                    <th className="py-3 px-3.5 sticky top-0 bg-slate-100 text-black whitespace-nowrap">
                      {isAr ? 'الزبون' : 'Customer'}
                    </th>
                    <th className="py-3 px-3.5 sticky top-0 bg-slate-100 text-black whitespace-nowrap">
                      {isAr ? 'المبلغ' : 'Amount'}
                    </th>
                    <th className="py-3 px-3.5 sticky top-0 bg-slate-100 text-black whitespace-nowrap">
                      {isAr ? 'التاريخ والوقت' : 'Date & Time'}
                    </th>
                    <th className="py-3 px-3.5 sticky top-0 bg-slate-100 text-black whitespace-nowrap">
                      {isAr ? 'المحصل' : 'Collector'}
                    </th>
                    <th className="py-3 px-3.5 sticky top-0 bg-slate-100 text-black whitespace-nowrap">
                      {isAr ? 'القائمة' : 'List'}
                    </th>
                    <th className="py-3 px-3.5 text-center sticky top-0 bg-slate-100 text-black whitespace-nowrap print:hidden">
                      {isAr ? 'الإجراءات' : 'Actions'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-bold text-black bg-white text-xs sm:text-sm">
                  {filtered.map((p) => {
                    const isDeletingThis = deletingPaymentId === p.id;
                    const contract = resolveContractForPayment(p);
                    const listName = contract?.listName || (contract?.listId ? listMap.get(contract.listId)?.name : '');
                    const customerDisplayName = p.customerName || contract?.customerName || (isAr ? 'غير محدد' : 'Unassigned');

                    if (isDeletingThis) {
                      return (
                        <tr
                          key={p.id}
                          className="bg-rose-50 dark:bg-rose-950/40 border-2 border-rose-300 dark:border-rose-800"
                        >
                          <td colSpan={7} className="p-3 text-center">
                            <div className="flex flex-wrap items-center justify-center gap-3">
                              <span className="font-extrabold text-xs text-rose-800 dark:text-rose-200">
                                {isAr
                                  ? `حذف الوصل للزبون "${customerDisplayName}" بمبلغ (${formatMoney(p.amountPaid)})؟`
                                  : `Delete payment for "${customerDisplayName}"?`}
                              </span>
                              <button
                                type="button"
                                onClick={() => setDeletingPaymentId(null)}
                                className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs border border-slate-200 dark:border-slate-700 hover:bg-slate-100"
                              >
                                {isAr ? 'تراجع' : 'Cancel'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (onDeletePayment) {
                                    onDeletePayment(p);
                                    setDeletingPaymentId(null);
                                  }
                                }}
                                className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-2xs"
                              >
                                {isAr ? 'تأكيد الحذف' : 'Confirm'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    }

                    return (
                      <tr
                        key={p.id}
                        className="bg-white hover:bg-slate-50 transition-colors whitespace-nowrap"
                      >
                        {canSelectPayments && (
                          <td className="py-2.5 px-3 text-center w-10 print:hidden">
                            <input
                              type="checkbox"
                              checked={selectedPaymentIds.includes(p.id)}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedPaymentIds((prev) => [...prev, p.id]);
                                } else {
                                  setSelectedPaymentIds((prev) => prev.filter((id) => id !== p.id));
                                }
                              }}
                              className="w-4 h-4 rounded border-slate-400 text-amber-600 focus:ring-amber-500 cursor-pointer"
                            />
                          </td>
                        )}

                        {/* Customer */}
                        <td className="py-2.5 px-3.5 font-black text-black whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span>{customerDisplayName}</span>
                          </div>
                        </td>

                        {/* Amount */}
                        <td className="py-2.5 px-3.5 font-black text-sm text-black whitespace-nowrap dir-ltr text-right">
                          {formatMoney(p.amountPaid)}
                        </td>

                        {/* Date & Time */}
                        <td className="py-2.5 px-3.5 text-black text-xs sm:text-sm font-mono font-bold whitespace-nowrap dir-ltr text-right">
                          {formatPaymentDateTime(p, isAr)}
                        </td>

                        {/* Collector / Rep */}
                        <td className="py-2.5 px-3.5 font-bold text-black text-xs sm:text-sm whitespace-nowrap">
                          {p.repName ? (
                            <span className="inline-flex items-center text-xs font-bold text-black bg-slate-100 border border-slate-300 px-2 py-0.5 rounded-md">
                              {p.repName}
                            </span>
                          ) : (
                            <span className="text-black">—</span>
                          )}
                        </td>

                        {/* List Name */}
                        <td className="py-2.5 px-3.5 whitespace-nowrap">
                          {listName ? (
                            <span className="inline-block bg-slate-100 border border-slate-300 text-black text-xs font-bold px-2 py-0.5 rounded-md">
                              {listName}
                            </span>
                          ) : (
                            <span className="text-black">—</span>
                          )}
                        </td>

                        {/* Actions: Print, Edit, Delete */}
                        <td className="py-2.5 px-3.5 text-center whitespace-nowrap print:hidden">
                          <div className="flex items-center justify-center gap-1.5">
                            {/* Print Receipt button - matches screenshot styling */}
                            {onPrintReceipt && contract && (
                              <button
                                type="button"
                                onClick={() => {
                                  const dStr = p.paymentDate ? getLocalDateString(p.paymentDate) : getLocalDateString();
                                  const tStr = formatPaymentTime(p, isAr);
                                  const snapshot = getPaymentReceiptBalances(p, contract, payments);
                                  const targetListId = (p as any)?.listId || (p as any)?.list_id || contract?.listId || (contract as any)?.list_id;
                                  const rawListName = (p as any)?.listName || (p as any)?.list_name || contract?.listName || (contract as any)?.list_name;
                                  const normListName = rawListName ? String(rawListName).trim().toLowerCase() : '';
                                  const linkedList = (targetListId ? listMap.get(targetListId) : null) || customerLists.find((l) => {
                                    const lId = l.id || (l as any)._id;
                                    const lName = l.name ? String(l.name).trim().toLowerCase() : '';
                                    if (targetListId && String(lId) === String(targetListId)) return true;
                                    if (normListName && lName === normListName) return true;
                                    return false;
                                  });
                                  const receiptTemplate = (linkedList as any)?.receiptTemplate || 
                                                          (linkedList as any)?.receipt_template || 
                                                          (contract as any)?.receiptTemplate || 
                                                          (contract as any)?.receipt_template || 
                                                          'template_1';
                                  onPrintReceipt({
                                    shopTitle: 'الكرار للموبايل',
                                    receiptNo: receiptTemplate === 'template_2' ? '' : '1',
                                    customerName: p.customerName || contract.customerName || 'زبون',
                                    itemName: receiptTemplate === 'template_2' ? '' : (contract.itemName || 'قسط'),
                                    totalPrice: snapshot.totalPrice || contract.totalPrice || 0,
                                    totalPaid: snapshot.totalPaid,
                                    remainingBalance: snapshot.remainingBalance,
                                    paidAmount: snapshot.paidAmount,
                                    amountInWords: numberToArabicWords(snapshot.paidAmount),
                                    dateStr: dStr,
                                    timeStr: tStr,
                                    isDuplicate: true,
                                    warningNote: DEFAULT_DUPLICATE_RECEIPT_WARNING,
                                    template: receiptTemplate,
                                  });
                                }}
                                className="p-1.5 rounded-xl border border-blue-200 dark:border-blue-800/80 bg-blue-50/70 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors shadow-2xs cursor-pointer inline-flex items-center justify-center"
                                title={isAr ? 'حفظ وطباعة' : 'Save & Print'}
                              >
                                <Printer className="w-4 h-4" />
                              </button>
                            )}

                            {/* Edit button (Admin only) */}
                            {canEditPayment && onUpdatePayment && (
                              <button
                                type="button"
                                onClick={() => startEditPayment(p)}
                                className="p-1.5 rounded-xl border border-amber-200 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-colors shadow-2xs cursor-pointer inline-flex items-center justify-center"
                                title={isAr ? 'تعديل الدفعة (المدير)' : 'Edit Payment (Admin)'}
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {/* Delete button */}
                            {canDelete && onDeletePayment && (
                              <button
                                type="button"
                                onClick={() => setDeletingPaymentId(p.id)}
                                className="p-1.5 rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer inline-flex items-center justify-center"
                                title={isAr ? 'حذف' : 'Delete'}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-12 text-center text-slate-400 font-medium text-xs">
              {isAr ? 'لا توجد سجلات مقبوضات تطابق الفلترة المحددة' : 'No payment records found for this filter'}
            </div>
          )}
        </div>

        {/* Pinned Bottom Totals Bar */}
        <div className="px-4 py-2.5 border-t border-slate-300 bg-slate-50 shrink-0 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm print:hidden">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 bg-white border border-slate-300 rounded-xl px-3 py-1.5">
              <span className="font-black text-black">
                {isAr ? 'عدد الوصلات:' : 'Receipts:'}
              </span>
              <span className="font-black text-black tabular-nums">
                {filtered.length.toLocaleString('en-US')}
              </span>
            </div>
            <div className="flex items-center gap-1.5 bg-white border border-slate-300 rounded-xl px-3 py-1.5">
              <span className="font-black text-black">
                {isAr ? 'إجمالي المقبوضات:' : 'Total Received:'}
              </span>
              <span className="font-black text-black tabular-nums dir-ltr">
                {formatMoney(totalSum)}
              </span>
            </div>
            {activeContract && (
              <div className="flex items-center gap-1.5 bg-white border border-slate-300 rounded-xl px-3 py-1.5">
                <span className="font-black text-black">
                  {isAr ? 'المتبقي:' : 'Remaining:'}
                </span>
                <span className="font-black text-black tabular-nums dir-ltr">
                  {formatMoney(Math.max(0, expectedInstallmentTotal - totalSum))}
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-black font-black transition-colors cursor-pointer"
          >
            {isAr ? 'إغلاق' : 'Close'}
          </button>
        </div>

        {/* Edit Payment Modal (Admin Only) */}
        {editingPayment && (
          <div className="fixed inset-0 z-60 flex items-center justify-center p-3 sm:p-4 bg-slate-900/70 backdrop-blur-xs animate-in fade-in duration-150 dir-rtl">
            <div
              className="bg-white dark:bg-slate-800 rounded-3xl w-full max-w-md shadow-2xl border border-amber-200 dark:border-amber-800/80 overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-4 py-3 bg-amber-500 text-white">
                <div className="flex items-center gap-2">
                  <Edit2 className="w-4 h-4" />
                  <span className="text-sm font-black">
                    {isAr ? 'تعديل الدفعة (صلاحية المدير)' : 'Edit Payment (Admin)'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingPayment(null)}
                  disabled={isSavingEdit}
                  className="p-1 rounded-xl text-white/80 hover:text-white hover:bg-amber-600/60 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 sm:p-5 space-y-4">
                {/* Customer name info badge */}
                <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-700/60 flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-500 dark:text-slate-400">
                    {isAr ? 'اسم الزبون:' : 'Customer:'}
                  </span>
                  <span className="font-black text-slate-800 dark:text-slate-100">
                    {(() => {
                      const editContract = resolveContractForPayment(editingPayment);
                      return editingPayment.customerName || editContract?.customerName || (isAr ? 'غير محدد' : 'Unassigned');
                    })()}
                  </span>
                </div>

                {/* Amount Input */}
                <div>
                  <label className="block text-xs font-black text-slate-700 dark:text-slate-200 mb-1">
                    {isAr ? 'المبلغ المستلم (د.ع)' : 'Amount Paid (IQD)'}
                  </label>
                  <input
                    type="number"
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    placeholder="0"
                    autoFocus
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-base font-black dir-ltr text-right focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                  {Number(editAmount) > 0 && (
                    <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 mt-1 dir-ltr text-right">
                      {Number(editAmount).toLocaleString('en-US')} {isAr ? 'دينار عراقي' : 'IQD'}
                    </p>
                  )}
                </div>

                {/* Date Input */}
                <div>
                  <label className="block text-xs font-black text-black mb-1">
                    {isAr ? 'تاريخ الدفعة' : 'Payment Date'}
                  </label>
                  <RtlDateField
                    value={editDate}
                    onChange={setEditDate}
                    isAr={isAr}
                    allowClear={false}
                    className="py-2 px-3.5"
                    title={isAr ? 'تاريخ الدفعة' : 'Payment Date'}
                  />
                </div>

                {/* Rep / Collector Name */}
                <div>
                  <label className="block text-xs font-black text-slate-700 dark:text-slate-200 mb-1">
                    {isAr ? 'المحصل / المندوب' : 'Collector / Rep'}
                  </label>
                  <input
                    type="text"
                    value={editRepName}
                    onChange={(e) => setEditRepName(e.target.value)}
                    placeholder={isAr ? 'اسم المحصل' : 'Collector name'}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs font-semibold focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                </div>

                {/* Actions */}
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setEditingPayment(null)}
                    disabled={isSavingEdit}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 text-xs font-bold transition-all cursor-pointer"
                  >
                    {isAr ? 'إلغاء' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveEdit}
                    disabled={isSavingEdit || !Number(editAmount)}
                    className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 active:scale-95 text-white text-xs font-black shadow-md flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                  >
                    {isSavingEdit ? (
                      <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <CheckSquare className="w-3.5 h-3.5" />
                    )}
                    <span>{isAr ? 'حفظ التعديل' : 'Save Changes'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
