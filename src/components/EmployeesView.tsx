import React, { useState, useEffect, useRef } from 'react';
import {
  Users,
  Plus,
  Trash2,
  Edit2,
  HandCoins,
  ArrowDownLeft,
  ArrowUpRight,
  Receipt,
  X,
  Search,
  Calendar,
  Building2,
  Briefcase,
  History,
  ReceiptText,
  FileText,
  RefreshCw,
  Printer
} from 'lucide-react';
import { Employee, EmployeeTransaction, Language, SalesRepresentative, CashFund } from '../types';
import { ActionMenu } from './ActionMenu';
import { hasDuplicateName, deduplicateEntitiesByName } from '../lib/nameHelpers';
import { triggerA4PagePrint } from '../lib/bluetoothPrinter';

interface EmployeesViewProps {
  employees: Employee[];
  transactions: EmployeeTransaction[];
  funds: CashFund[];
  currentRep: SalesRepresentative | null;
  reps?: SalesRepresentative[];
  lang: Language;
  onAddEmployee: (emp: Omit<Employee, 'id'>) => void;
  onUpdateEmployee: (id: string, data: Partial<Employee>) => void;
  onDeleteEmployee: (id: string) => void;
  onDeleteAllEmployees?: () => void;
  onProcessDebtTransaction: (
    employee: Employee,
    fundId: string,
    type: 'loan' | 'repay',
    amount: number,
    notes?: string
  ) => void;
  onDeleteEmployeeTransaction?: (tx: EmployeeTransaction, employee: Employee) => void;
  onUpdateEmployeeTransaction?: (
    tx: EmployeeTransaction,
    employee: Employee,
    newAmount: number,
    newNote: string
  ) => void;
  onSyncDebtBalances?: () => void;
  externalSearchQuery?: string;
  onExternalSearchChange?: (q: string) => void;
}

export const isMatchingEmployeeTx = (t: EmployeeTransaction, emp: Employee): boolean => {
  if (!t || !emp) return false;
  if (t.employeeId && t.employeeId === emp.id) return true;
  if (emp.repId && (t.employeeId === emp.repId || t.employeeId === `rep-emp-${emp.repId}`)) return true;
  if (t.employeeId && t.employeeId.startsWith('rep-emp-') && emp.id === t.employeeId.replace('rep-emp-', '')) return true;
  if (emp.name && t.repName && t.repName.trim().toLowerCase() === emp.name.trim().toLowerCase()) return true;
  return false;
};

export const computeEmployeeDebtBalance = (emp: Employee, txs: EmployeeTransaction[]): number => {
  const empTxs = txs.filter((t) => isMatchingEmployeeTx(t, emp));
  if (empTxs.length === 0) {
    return Number(emp.debtBalance ?? emp.totalDebt ?? 0);
  }
  const totalLoans = empTxs
    .filter((t) => t.type === 'loan' || (t.type as string) === 'debt' || (t.type as string) === 'سلفة' || (t.type as string) === 'دين')
    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
  const totalRepays = empTxs
    .filter((t) => t.type === 'repay' || (t.type as string) === 'repayment' || (t.type as string) === 'سداد' || (t.type as string) === 'راجع دين')
    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
  return Math.max(0, totalLoans - totalRepays);
};

export const formatDebtDate = (dateStrOrIso: string): string => {
  if (!dateStrOrIso) return '—';
  const d = new Date(dateStrOrIso);
  if (isNaN(d.getTime())) return dateStrOrIso;
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day} / ${month} / ${year}`;
};

export const EmployeesView: React.FC<EmployeesViewProps> = ({
  employees,
  transactions,
  funds,
  currentRep,
  reps = [],
  lang,
  onAddEmployee,
  onUpdateEmployee,
  onDeleteEmployee,
  onDeleteAllEmployees,
  onProcessDebtTransaction,
  onDeleteEmployeeTransaction,
  onUpdateEmployeeTransaction,
  onSyncDebtBalances,
  externalSearchQuery,
  onExternalSearchChange,
}) => {
  const isAr = lang === 'ar';
  const isAdmin = !currentRep || currentRep.role === 'admin';
  const canDelete = isAdmin || (currentRep && currentRep.canDelete === true);
  const canEdit = isAdmin || (currentRep && currentRep.canEdit === true);

  const [searchQuery] = useState('');
  const effectiveSearch = onExternalSearchChange ? (externalSearchQuery ?? '') : searchQuery;
  const [isSyncingDebt, setIsSyncingDebt] = useState(false);
  const [debtError, setDebtError] = useState('');

  const handleSyncDebtClick = async () => {
    if (!onSyncDebtBalances || isSyncingDebt) return;
    setIsSyncingDebt(true);
    try {
      await onSyncDebtBalances();
    } finally {
      setIsSyncingDebt(false);
    }
  };

  // Modals state
  const [isEmpModalOpen, setIsEmpModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [empName, setEmpName] = useState('');
  const [empPosition, setEmpPosition] = useState('');
  const [empSalary, setEmpSalary] = useState('');
  const [empPhone, setEmpPhone] = useState('');
  const [isRepEmp, setIsRepEmp] = useState(false);
  const [selectedRepId, setSelectedRepId] = useState('');
  const [empError, setEmpError] = useState('');

  const [isDebtModalOpen, setIsDebtModalOpen] = useState(false);
  const [selectedEmpForDebt, setSelectedEmpForDebt] = useState<Employee | null>(null);
  const [debtType, setDebtType] = useState<'loan' | 'repay'>('loan');
  const [debtAmount, setDebtAmount] = useState('');
  const [debtFundId, setDebtFundId] = useState(funds[0]?.id || '');
  const [debtNotes, setDebtNotes] = useState('');

  // Selected employee for History Modal
  const [selectedEmpForHistory, setSelectedEmpForHistory] = useState<Employee | null>(null);
  const [editingTx, setEditingTx] = useState<EmployeeTransaction | null>(null);
  const [editTxAmount, setEditTxAmount] = useState<string>('');
  const [editTxNote, setEditTxNote] = useState<string>('');
  const historyModalRef = useRef<HTMLDivElement>(null);

  // Keep modal employee objects synchronized with live employees prop (so debt balance updates automatically)
  useEffect(() => {
    if (selectedEmpForHistory) {
      const updated = employees.find((e) => e.id === selectedEmpForHistory.id);
      if (updated) {
        setSelectedEmpForHistory(updated);
      }
    }
    if (selectedEmpForDebt) {
      const updated = employees.find((e) => e.id === selectedEmpForDebt.id);
      if (updated) {
        setSelectedEmpForDebt(updated);
      }
    }
    if (editingEmp) {
      const updated = employees.find((e) => e.id === editingEmp.id);
      if (updated) {
        setEditingEmp(updated);
      }
    }
  }, [employees, selectedEmpForHistory?.id, selectedEmpForDebt?.id, editingEmp?.id]);

  const handleOpenEmpModal = (emp?: Employee) => {
    setEmpError('');
    if (emp) {
      setEditingEmp(emp);
      setEmpName(emp.name);
      setEmpPosition(emp.position || '');
      setEmpSalary(emp.salary?.toString() || '');
      setEmpPhone(emp.phone || '');
      setIsRepEmp(Boolean(emp.isRep));
      setSelectedRepId(emp.repId || '');
    } else {
      setEditingEmp(null);
      setEmpName('');
      setEmpPosition('');
      setEmpSalary('');
      setEmpPhone('');
      setIsRepEmp(false);
      setSelectedRepId('');
    }
    setIsEmpModalOpen(true);
  };

  const handleEmpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    let finalName = empName.trim();
    let finalPosition = empPosition.trim();
    if (isRepEmp && selectedRepId && reps) {
      const rep = reps.find((r) => r.id === selectedRepId);
      if (rep) {
        if (!finalName) finalName = rep.name;
        if (!finalPosition) finalPosition = isAr ? 'مندوب / محصل' : 'Sales Representative';
      }
    }
    if (!finalName) {
      setEmpError(isAr ? 'يرجى إدخال اسم الموظف' : 'Employee name is required');
      return;
    }

    if (hasDuplicateName(employees, finalName, editingEmp?.id)) {
      setEmpError(isAr ? 'عذراً، اسم الموظف مسجل مسبقاً ولا يمكن تكراره' : 'Employee name already exists');
      return;
    }

    if (editingEmp) {
      onUpdateEmployee(editingEmp.id, {
        name: finalName,
        position: finalPosition,
        salary: Number(empSalary) || 0,
        phone: empPhone.trim(),
        isRep: isRepEmp,
        repId: selectedRepId,
      });
    } else {
      onAddEmployee({
        name: finalName,
        position: finalPosition,
        salary: Number(empSalary) || 0,
        phone: empPhone.trim(),
        debtBalance: 0,
        isRep: isRepEmp,
        repId: selectedRepId,
      });
    }
    setIsEmpModalOpen(false);
  };

  const handleOpenDebtModal = (emp: Employee, defaultType: 'loan' | 'repay' = 'loan') => {
    if (!isAdmin) return;
    setSelectedEmpForDebt(emp);
    setDebtType(defaultType);
    setDebtAmount('');
    setDebtFundId(funds[0]?.id || '');
    setDebtNotes('');
    setDebtError('');
    setIsDebtModalOpen(true);
  };

  const handleDebtSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(debtAmount);
    const selectedFund = debtFundId || funds[0]?.id;
    if (!selectedEmpForDebt || amount <= 0 || !selectedFund) return;

    if (debtType === 'loan') {
      const fund = funds.find((f) => f.id === selectedFund);
      const fundBal = Number(fund?.balance) || 0;
      if (amount > fundBal) {
        setDebtError(
          isAr
            ? `عذراً، رصيد الصندوق المحدد (${fund?.name || ''}: ${fundBal.toLocaleString('en-US')} د.ع) غير كافٍ لصرف هذا الدين!`
            : `Insufficient fund balance (${fundBal.toLocaleString('en-US')} IQD)!`
        );
        return;
      }
    }

    if (debtType === 'repay') {
      const currentBalance = computeEmployeeDebtBalance(selectedEmpForDebt, transactions);
      if (amount > currentBalance) {
        setDebtError(
          isAr
            ? `لا يمكن إضافة راجع دين أكبر من رصيد الدين الحالي المتبقي (${currentBalance.toLocaleString('en-US')} د.ع)`
            : `Cannot repay more than current debt balance (${currentBalance.toLocaleString('en-US')} IQD)`
        );
        return;
      }
    }

    onProcessDebtTransaction(selectedEmpForDebt, selectedFund, debtType, amount, debtNotes.trim());
    setIsDebtModalOpen(false);
  };

  // قائمة الموظفين الفعلية واحتساب أرصدة الديون المباشرة بدقة من سجل الحركات
  const allEmployeesWithReps = React.useMemo(() => {
    const list: Employee[] = [];
    employees.forEach((e) => {
      const dynamicDebt = computeEmployeeDebtBalance(e, transactions);
      list.push({
        ...e,
        debtBalance: dynamicDebt,
        totalDebt: dynamicDebt,
      });
    });
    return list;
  }, [employees, transactions]);

  const filteredEmployees = allEmployeesWithReps.filter((e) => {
    const matchesSearch =
      e.name.toLowerCase().includes(effectiveSearch.toLowerCase()) ||
      (e.position && e.position.toLowerCase().includes(effectiveSearch.toLowerCase()));

    if (!isAdmin && currentRep) {
      const isMyEmployeeRecord =
        e.repId === currentRep.id ||
        (Boolean(e.isRep) && e.name.trim().toLowerCase() === currentRep.name.trim().toLowerCase()) ||
        e.name.trim().toLowerCase() === currentRep.name.trim().toLowerCase();
      return matchesSearch && isMyEmployeeRecord;
    }

    return matchesSearch;
  });

  const totalDebtsSum = filteredEmployees.reduce((sum, e) => sum + (e.debtBalance || e.totalDebt || 0), 0);

  // If viewing as a specific representative/staff member (or only 1 staff filtered), direct access to the history log
  const isDirectSingleView = !isAdmin && currentRep && filteredEmployees.length <= 1;
  const directEmp = isDirectSingleView ? (filteredEmployees[0] || (currentRep ? { id: currentRep.id, name: currentRep.name, role: currentRep.role, isRep: true, salary: 0, debtBalance: 0 } : null)) : null;
  const directTxs = directEmp ? transactions.filter((t) => isMatchingEmployeeTx(t, directEmp as Employee)) : [];
  const directLiveBalance = directEmp ? computeEmployeeDebtBalance(directEmp as Employee, transactions) : 0;

  return (
    <div className="space-y-2.5 sm:space-y-3 dir-rtl pb-20 print:pb-0 w-full max-w-full mx-auto bg-white text-black">
      {!isDirectSingleView && (
        <div className="hidden print:block border-b-2 border-black pb-3 mb-3 text-black">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-black text-black">
                {isAr ? 'سجل الموظفين والديون والسلف' : 'Employees & Debts Report'}
              </h2>
              <p className="text-xs font-bold text-black">
                {isAr ? `عدد الموظفين: ${filteredEmployees.length} | إجمالي الديون: ${totalDebtsSum.toLocaleString('en-US')} د.ع` : `Employees: ${filteredEmployees.length} | Total Debts: ${totalDebtsSum.toLocaleString('en-US')} IQD`}
              </p>
            </div>
            <div className="text-xs font-bold text-black dir-ltr">
              {new Date().toLocaleDateString('en-GB')}
            </div>
          </div>
        </div>
      )}

      {!isDirectSingleView && (
        <div className="bg-white text-black rounded-2xl px-4 py-3 border border-slate-300 shadow-xs flex flex-wrap items-center justify-between gap-2.5 print:hidden">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-teal-50 border border-teal-200 text-teal-700">
              <Users className="w-4 h-4" />
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-sm sm:text-base font-black text-black">
                {isAr ? 'صندوق وسجل الديون والسلف' : 'Employees & Reps Debts'}
              </h1>
              <span className="px-2.5 py-0.5 rounded-lg bg-amber-50 border border-amber-300 text-black text-xs sm:text-sm font-black dir-ltr">
                {totalDebtsSum.toLocaleString('en-US')} د.ع
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {isAdmin && onDeleteAllEmployees && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm(isAr ? 'هل أنت متأكد من حذف وتصفير جميع الموظفين وسجلاتهم من السيرفر والذاكرة المحلية والأوفلاين؟' : 'Are you sure you want to delete all employees from server and offline cache?')) {
                    onDeleteAllEmployees();
                  }
                }}
                className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-800 font-black text-xs flex items-center justify-center gap-1.5 shadow-2xs transition-all whitespace-nowrap cursor-pointer"
                title={isAr ? 'حذف وتصفير جميع الموظفين المحفوظين محلياً وبالسيرفر' : 'Delete all employees offline and server'}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{isAr ? 'حذف الكل' : 'Delete All'}</span>
              </button>
            )}

            {onSyncDebtBalances && (
              <button
                onClick={handleSyncDebtClick}
                disabled={isSyncingDebt}
                className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-black font-black text-xs flex items-center justify-center gap-1.5 shadow-2xs transition-all whitespace-nowrap disabled:opacity-50 cursor-pointer"
                title={isAr ? 'إعادة احتساب ومطابقة أرصدة الديون من سجل العمليات' : 'Recalculate & sync debt balances from history'}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncingDebt ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">{isAr ? 'تحديث الأرصدة' : 'Sync Debts'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => triggerA4PagePrint()}
              className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-xs transition-all whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isAr ? 'طباعة A4' : 'Print A4'}</span>
            </button>

            {isAdmin && (
              <button
                onClick={() => handleOpenEmpModal()}
                className="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-black text-xs flex items-center justify-center gap-1 shadow-xs transition-all whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isAr ? 'إضافة موظف' : 'Add Employee'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Direct History View for Representative */}
      {isDirectSingleView && directEmp ? (
        <div className="space-y-2.5 sm:space-y-3 w-full">
          {/* Direct Summary Card - Clean White & Black */}
          <div className="sticky top-14 z-30 print:static bg-white text-black rounded-2xl p-3 sm:p-3.5 border border-slate-300 shadow-xs flex flex-wrap items-center justify-between gap-2 w-full">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 truncate">
              <div className="w-9 h-9 rounded-xl bg-teal-50 border border-teal-200 text-teal-800 font-black text-sm flex items-center justify-center shrink-0">
                {directEmp.name?.charAt(0) || 'م'}
              </div>
              <div className="min-w-0 truncate">
                <div className="flex items-center gap-1.5 truncate">
                  <span className="text-sm sm:text-base font-black text-black truncate">{directEmp.name}</span>
                  <span className="text-[10px] sm:text-xs bg-teal-50 text-teal-800 px-2 py-0.5 rounded-full border border-teal-200 font-black shrink-0">
                    {currentRep?.role === 'supervisor' ? (isAr ? 'مسؤول' : 'Supervisor') : (isAr ? 'مندوب' : 'Rep')}
                  </span>
                </div>
                {'phone' in directEmp && directEmp.phone && (
                  <p className="text-xs text-black font-mono font-bold dir-ltr truncate">
                    {(directEmp as any).phone}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 flex-wrap">
              <div className="bg-amber-50 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-xl border border-amber-300 text-right shrink-0">
                <span className="text-[10px] font-black text-black block leading-tight">
                  {isAr ? 'رصيد الدين:' : 'Debt:'}
                </span>
                <span className="text-xs sm:text-sm font-black text-black whitespace-nowrap">
                  {directLiveBalance.toLocaleString('en-US')} {isAr ? 'د.ع' : 'IQD'}
                </span>
              </div>

              <div className="bg-slate-50 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-xl border border-slate-300 text-right shrink-0">
                <span className="text-[10px] font-black text-black block leading-tight">
                  {isAr ? 'الحركات:' : 'Txs:'}
                </span>
                <span className="text-xs sm:text-sm font-black text-black whitespace-nowrap">
                  {directTxs.length} {isAr ? 'حركة' : ''}
                </span>
              </div>

              {onSyncDebtBalances && (
                <button
                  type="button"
                  onClick={handleSyncDebtClick}
                  disabled={isSyncingDebt}
                  className="p-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-black font-bold text-xs flex items-center justify-center shadow-2xs transition-all shrink-0 cursor-pointer disabled:opacity-50 print:hidden"
                  title={isAr ? 'تحديث ومطابقة رصيد الدين' : 'Sync Debt'}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncingDebt ? 'animate-spin' : ''}`} />
                </button>
              )}

              <button
                type="button"
                onClick={() => triggerA4PagePrint()}
                className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs flex items-center gap-1.5 shadow-2xs transition-all shrink-0 cursor-pointer print:hidden"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{isAr ? 'طباعة A4' : 'Print A4'}</span>
              </button>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-4 border border-slate-300 shadow-xs space-y-3 print:border-0 print:p-0 print:shadow-none">
            <div className="flex items-center justify-between border-b border-slate-300 pb-2.5">
              <div className="flex items-center gap-2">
                <ReceiptText className="w-4 h-4 text-teal-700" />
                <h3 className="text-sm sm:text-base font-black text-black">
                  {isAr ? 'سجل حركات السلف والديون' : 'Debts & Loans History'}
                </h3>
              </div>
              <span className="text-xs sm:text-sm font-black text-black">
                {directTxs.length} {isAr ? 'سجل مقيد' : 'records'}
              </span>
            </div>

            {directTxs.length > 0 ? (
              <div className="overflow-x-auto print:overflow-visible rounded-xl border border-slate-300 shadow-2xs bg-white">
                <table className="w-full text-center text-xs sm:text-sm border-collapse border border-slate-300">
                  <thead>
                    <tr className="bg-slate-100 text-black font-black">
                      <th className="border border-slate-300 py-2.5 px-3">{isAr ? 'نوع الحركة' : 'Type'}</th>
                      <th className="border border-slate-300 py-2.5 px-3">{isAr ? 'المبلغ' : 'Amount'}</th>
                      <th className="border border-slate-300 py-2.5 px-3">{isAr ? 'التاريخ' : 'Date'}</th>
                      <th className="border border-slate-300 py-2.5 px-3">{isAr ? 'التفاصيل / الملاحظة' : 'Details'}</th>
                    </tr>
                  </thead>
                  <tbody className="font-bold text-black bg-white">
                    {directTxs.map((tx) => {
                      const isLoan = tx.type === 'loan';
                      return (
                        <tr key={tx.id} className="hover:bg-slate-50 transition-colors">
                          <td className="border border-slate-300 py-2.5 px-3">
                            <span
                              className={`inline-block font-black px-2.5 py-0.5 rounded-full text-xs ${
                                isLoan
                                  ? 'bg-rose-100 text-rose-900 border border-rose-200'
                                  : 'bg-emerald-100 text-emerald-900 border border-emerald-200'
                              }`}
                            >
                              {isLoan ? (isAr ? 'دين (سلفة)' : 'Loan') : (isAr ? 'راجع دين' : 'Repaid')}
                            </span>
                          </td>
                          <td className="border border-slate-300 py-2.5 px-3 font-black text-xs sm:text-sm dir-ltr text-center">
                            <span className={isLoan ? 'text-rose-700' : 'text-emerald-700'}>
                              {isLoan ? '+' : '-'}{tx.amount.toLocaleString('en-US')} د.ع
                            </span>
                          </td>
                          <td className="border border-slate-300 py-2.5 px-3 text-black text-xs sm:text-sm font-mono font-bold dir-rtl text-center whitespace-nowrap">
                            {formatDebtDate(tx.createdAt)}
                          </td>
                          <td className="border border-slate-300 py-2.5 px-3 text-black font-bold text-right">
                            {tx.notes || (isLoan ? (isAr ? 'تسجيل سلفة دين' : 'Loan issued') : (isAr ? 'سداد سلفة دين' : 'Loan repaid'))}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-8 text-center text-black text-sm font-bold bg-slate-50 rounded-2xl border border-dashed border-slate-300">
                {isAr ? 'لا توجد حركات ديون أو سلف مسجلة حالياً' : 'No debt or loan records found'}
              </div>
            )}
          </div>
        </div>
      ) : (
        <>

          {/* Employees Grid */}
          <div className="grid grid-cols-1 gap-3">
            {filteredEmployees.map((emp) => {
              const empTxs = transactions.filter((t) => isMatchingEmployeeTx(t, emp));
              const liveDebtBalance = computeEmployeeDebtBalance(emp, transactions);

              return (
                <div
                  key={emp.id}
                  className="bg-white rounded-2xl p-3.5 border border-slate-300 shadow-xs hover:border-teal-400 transition-all print:break-inside-avoid"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div className="w-10 h-10 rounded-2xl bg-teal-50 border border-teal-200 text-teal-800 font-black text-base flex items-center justify-center shrink-0 mt-0.5">
                        {emp.name.charAt(0)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-sm sm:text-base font-black text-black flex flex-wrap items-center gap-2 leading-snug">
                          <span className="break-words">{emp.name}</span>
                          {emp.isRep && (
                            <span className="text-[11px] bg-teal-50 text-teal-800 px-2 py-0.5 rounded-full border border-teal-200 whitespace-nowrap font-black">
                              {isAr ? 'مندوب / محصل' : 'Rep'}
                            </span>
                          )}
                        </h3>
                        <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm text-black font-bold mt-1">
                          <span className="flex items-center gap-1 break-words">
                            <Briefcase className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                            {emp.position || (isAr ? 'موظف' : 'Staff')}
                          </span>
                          {emp.phone && <span className="font-mono dir-ltr text-black">{emp.phone}</span>}
                          {emp.salary > 0 && (
                            <span className="whitespace-nowrap text-black">
                              {isAr ? 'الراتب:' : 'Salary:'} {emp.salary.toLocaleString('en-US')} د.ع
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 pt-2 sm:pt-0 border-t sm:border-0 border-slate-200">
                      <div className="bg-amber-50 px-3 py-1.5 rounded-xl border border-amber-300 text-right">
                        <span className="text-[11px] font-black text-black block leading-tight">
                          {isAr ? 'رصيد الدين:' : 'Debt Balance:'}
                        </span>
                        <span className="text-xs sm:text-sm font-black text-black">
                          {liveDebtBalance.toLocaleString('en-US')} د.ع
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap print:hidden">
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOpenDebtModal(emp, 'loan')}
                              className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-xs transition-colors flex items-center gap-1 shadow-2xs cursor-pointer"
                              title={isAr ? 'تسجيل دين أو سلفة جديدة' : 'New Loan'}
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>{isAr ? 'دين جديد' : 'New Loan'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleOpenDebtModal(emp, 'repay')}
                              className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs transition-colors flex items-center gap-1 shadow-2xs cursor-pointer"
                              title={isAr ? 'تسجيل سداد أو راجع دين' : 'Return Debt'}
                            >
                              <ArrowDownLeft className="w-3.5 h-3.5" />
                              <span>{isAr ? 'راجع دين' : 'Return Debt'}</span>
                            </button>
                          </>
                        )}

                        <button
                          onClick={() => setSelectedEmpForHistory(emp)}
                          className="px-2.5 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-300 text-blue-900 font-black text-xs transition-colors flex items-center gap-1.5 shadow-2xs cursor-pointer"
                          title={isAr ? 'سجل السلف والديون' : 'History'}
                        >
                          <ReceiptText className="w-3.5 h-3.5" />
                          <span>{isAr ? 'السجل' : 'Log'}</span>
                          <span className="px-1.5 py-0.2 rounded-full bg-blue-200 text-black text-[10px]">
                            {empTxs.length}
                          </span>
                        </button>

                        {(canEdit || canDelete) && (
                          <div className="flex items-center gap-1">
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (confirm(isAr ? `هل أنت متأكد من حذف الموظف "${emp.name}"؟` : 'Delete employee?')) {
                                    onDeleteEmployee(emp.id);
                                  }
                                }}
                                className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-700 border border-slate-200 transition-colors cursor-pointer"
                                title={isAr ? 'حذف الموظف' : 'Delete'}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                            <ActionMenu
                              isAr={isAr}
                              onEdit={canEdit ? () => handleOpenEmpModal(emp) : undefined}
                              onDelete={canDelete ? () => {
                                if (confirm(isAr ? `هل أنت متأكد من حذف الموظف "${emp.name}"؟` : 'Delete employee?')) {
                                  onDeleteEmployee(emp.id);
                                }
                              } : undefined}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {filteredEmployees.length === 0 && (
            <div className="bg-white rounded-2xl p-8 border border-slate-300 text-center space-y-2 shadow-xs">
              <Users className="w-10 h-10 text-slate-600 mx-auto" />
              <p className="text-sm font-black text-black">
                {effectiveSearch
                  ? (isAr ? 'لا توجد نتائج مطابقة لبحثك' : 'No matching employees found')
                  : (isAr ? 'لا يوجد أي موظفين حالياً - القائمة فارغة تماماً' : 'No employees currently registered')}
              </p>
            </div>
          )}
        </>
      )}

      {/* Employee Debt & Loan History Modal */}
      {selectedEmpForHistory && (() => {
        const empTxs = transactions.filter((t) => isMatchingEmployeeTx(t, selectedEmpForHistory));
        const liveCurrentBalance = computeEmployeeDebtBalance(selectedEmpForHistory, transactions);
        const empLoansTotal = empTxs.filter((t) => t.type === 'loan').reduce((s, t) => s + (Number(t.amount) || 0), 0);
        const empRepaidTotal = empTxs.filter((t) => t.type !== 'loan').reduce((s, t) => s + (Number(t.amount) || 0), 0);

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/75 backdrop-blur-sm animate-in fade-in duration-200 dir-rtl print:static print:p-0 print:bg-white">
            <div
              ref={historyModalRef}
              className="bg-white rounded-3xl w-full max-w-5xl sm:max-w-6xl xl:max-w-7xl shadow-2xl border border-slate-300 flex flex-col max-h-[92vh] overflow-hidden print:max-h-none print:h-auto print:overflow-visible print:rounded-none print:shadow-none print:border-0"
            >
              <div className="flex items-center justify-between border-b border-slate-300 bg-white text-black px-4 sm:px-5 py-3 shrink-0 print:hidden">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-xl bg-teal-50 border border-teal-200 text-teal-700">
                    <ReceiptText className="w-4 h-4" />
                  </div>
                  <h3 className="text-sm sm:text-base font-black text-black">
                    {isAr ? `سجل الديون والمسددات: ${selectedEmpForHistory.name}` : `Debt History: ${selectedEmpForHistory.name}`}
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => triggerA4PagePrint(historyModalRef.current)}
                    className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>{isAr ? 'طباعة A4' : 'Print A4'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedEmpForHistory(null)}
                    className="p-1.5 rounded-xl bg-white border border-slate-300 text-black hover:bg-slate-100 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="p-4 sm:p-5 overflow-y-auto flex-1 bg-white print:overflow-visible print:p-2">
                <div className="hidden print:block border-b-2 border-black pb-3 mb-3 text-black">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-lg font-black text-black">
                        {isAr ? `سجل الديون والمسددات: ${selectedEmpForHistory.name}` : `Debt History: ${selectedEmpForHistory.name}`}
                      </h2>
                      <p className="text-xs font-bold text-black">
                        {isAr
                          ? `مجموع السلف: ${empLoansTotal.toLocaleString('en-US')} د.ع | مجموع الراجع: ${empRepaidTotal.toLocaleString('en-US')} د.ع | رصيد الدين: ${liveCurrentBalance.toLocaleString('en-US')} د.ع`
                          : `Loans: ${empLoansTotal.toLocaleString('en-US')} | Repaid: ${empRepaidTotal.toLocaleString('en-US')} | Balance: ${liveCurrentBalance.toLocaleString('en-US')}`}
                      </p>
                    </div>
                    <div className="text-xs font-bold text-black dir-ltr">
                      {new Date().toLocaleDateString('en-GB')}
                    </div>
                  </div>
                </div>

              {empTxs.length > 0 ? (
                <div className="overflow-x-auto print:overflow-visible rounded-xl border border-slate-300 shadow-2xs bg-white">
                  <table className="w-full text-center text-xs sm:text-sm border-collapse border border-slate-300">
                    <thead>
                      <tr className="bg-slate-100 text-black font-black">
                        <th className="border border-slate-300 py-2.5 px-3">{isAr ? 'نوع الدين' : 'Type'}</th>
                        <th className="border border-slate-300 py-2.5 px-3">{isAr ? 'المبلغ' : 'Amount'}</th>
                        <th className="border border-slate-300 py-2.5 px-3">{isAr ? 'التاريخ' : 'Date'}</th>
                        <th className="border border-slate-300 py-2.5 px-3">{isAr ? 'التفاصيل / الملاحظة' : 'Details'}</th>
                        {(canEdit || canDelete) && (
                          <th className="border border-slate-300 py-2.5 px-3 print:hidden">
                            {isAr ? 'إجراءات' : 'Actions'}
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="font-bold text-black bg-white">
                      {empTxs.map((tx) => {
                        const isLoan = tx.type === 'loan';
                        return (
                          <tr key={tx.id} className="hover:bg-slate-50 transition-colors">
                            <td className="border border-slate-300 py-2.5 px-3">
                              <span
                                className={`inline-block font-black px-2.5 py-0.5 rounded-full text-xs ${
                                  isLoan
                                    ? 'bg-rose-100 text-rose-900 border border-rose-200'
                                    : 'bg-emerald-100 text-emerald-900 border border-emerald-200'
                                }`}
                              >
                                {isLoan ? (isAr ? 'دين (سلفة)' : 'Loan') : (isAr ? 'راجع دين' : 'Repaid')}
                              </span>
                            </td>
                            <td className="border border-slate-300 py-2.5 px-3 font-black text-xs sm:text-sm dir-ltr text-center">
                              <span className={isLoan ? 'text-rose-700' : 'text-emerald-700'}>
                                {isLoan ? '+' : '-'}{tx.amount.toLocaleString('en-US')} د.ع
                              </span>
                            </td>
                            <td className="border border-slate-300 py-2.5 px-3 text-black text-xs sm:text-sm font-mono font-bold dir-rtl text-center whitespace-nowrap">
                              {formatDebtDate(tx.createdAt)}
                            </td>
                            <td className="border border-slate-300 py-2.5 px-3 text-black font-bold text-right">
                              {tx.notes || (isLoan ? (isAr ? 'تسجيل سلفة دين' : 'Loan issued') : (isAr ? 'سداد سلفة دين' : 'Loan repaid'))}
                            </td>
                            {(canEdit || canDelete) && (
                              <td className="border border-slate-300 py-2.5 px-3 print:hidden">
                                <div className="flex items-center justify-center gap-1">
                                  {canEdit && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingTx(tx);
                                        setEditTxAmount(tx.amount.toString());
                                        setEditTxNote(tx.notes || tx.note || '');
                                      }}
                                      className="p-1.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition-colors cursor-pointer"
                                      title={isAr ? 'تعديل' : 'Edit'}
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  {canDelete && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (
                                          window.confirm(
                                            isAr
                                              ? 'هل أنت متأكد من حذف هذه الحركة؟ سيتم تعديل رصيد الموظف والصندوق تلقائياً.'
                                              : 'Delete this transaction? Balance will be adjusted automatically.'
                                          )
                                        ) {
                                          onDeleteEmployeeTransaction?.(tx, selectedEmpForHistory);
                                        }
                                      }}
                                      className="p-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 transition-colors cursor-pointer"
                                      title={isAr ? 'حذف' : 'Delete'}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-8 text-center text-black text-sm font-bold bg-slate-50 rounded-2xl border border-dashed border-slate-300">
                  {isAr ? 'لا توجد ديون أو سلف سابقة لهذا الموظف' : 'No debt history for this employee'}
                </div>
              )}
              </div>

              <div className="px-4 sm:px-5 py-2.5 border-t border-slate-300 bg-white text-black shrink-0 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5 bg-rose-50 border border-rose-200 rounded-xl px-3 py-1.5">
                    <span className="font-black text-black">{isAr ? 'مجموع السلف:' : 'Loans:'}</span>
                    <span className="font-black text-rose-700 dir-ltr tabular-nums">{empLoansTotal.toLocaleString('en-US')} د.ع</span>
                  </div>
                  <div className="flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-1.5">
                    <span className="font-black text-black">{isAr ? 'مجموع الراجع:' : 'Repaid:'}</span>
                    <span className="font-black text-emerald-700 dir-ltr tabular-nums">{empRepaidTotal.toLocaleString('en-US')} د.ع</span>
                  </div>
                  <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-300 rounded-xl px-3 py-1.5">
                    <span className="font-black text-black">{isAr ? 'رصيد الدين:' : 'Balance:'}</span>
                    <span className="font-black text-black dir-ltr tabular-nums">{liveCurrentBalance.toLocaleString('en-US')} د.ع</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedEmpForHistory(null)}
                  className="px-5 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-black text-xs font-black transition-all cursor-pointer print:hidden"
                >
                  {isAr ? 'إغلاق' : 'Close'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Edit Employee Transaction Modal */}
      {editingTx && selectedEmpForHistory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200 dir-rtl print:hidden">
          <div className="bg-white text-black rounded-3xl w-full max-w-xl sm:max-w-2xl p-6 shadow-2xl border border-slate-300 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-black text-black flex items-center gap-2">
                <Edit2 className="w-5 h-5 text-blue-600" />
                <span>{isAr ? 'تعديل حركة الدين' : 'Edit Debt Transaction'}</span>
              </h3>
              <button
                onClick={() => setEditingTx(null)}
                className="p-1 text-black hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const amt = Number(editTxAmount);
                if (!amt || amt <= 0) return;
                onUpdateEmployeeTransaction?.(
                  editingTx,
                  selectedEmpForHistory,
                  amt,
                  editTxNote.trim()
                );
                setEditingTx(null);
              }}
              className="space-y-3 text-xs sm:text-sm"
            >
              <div>
                <label className="block font-black text-black mb-1">
                  {isAr ? 'المبلغ (د.ع) *' : 'Amount (IQD) *'}
                </label>
                <input
                  type="number"
                  value={editTxAmount}
                  onChange={(e) => setEditTxAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-black font-black"
                  required
                />
              </div>

              <div>
                <label className="block font-black text-black mb-1">
                  {isAr ? 'الملاحظة / التفاصيل' : 'Note / Details'}
                </label>
                <input
                  type="text"
                  value={editTxNote}
                  onChange={(e) => setEditTxNote(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-black font-bold"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingTx(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 border border-slate-300 text-black font-bold cursor-pointer"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black shadow-md cursor-pointer"
                >
                  {isAr ? 'حفظ التعديلات' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Employee Modal */}
      {isEmpModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200 dir-rtl print:hidden">
          <div className="bg-white text-black rounded-3xl w-full max-w-xl sm:max-w-2xl p-6 shadow-2xl border border-slate-300 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-black text-black flex items-center gap-2">
                <Users className="w-5 h-5 text-teal-600" />
                <span>{editingEmp ? (isAr ? 'تعديل بيانات الموظف' : 'Edit Employee') : (isAr ? 'إضافة موظف جديد' : 'Add Employee')}</span>
              </h3>
              <button onClick={() => setIsEmpModalOpen(false)} className="p-1 text-black hover:bg-slate-100 rounded-lg cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {empError && (
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-300 text-red-700 text-xs font-black text-center">
                {empError}
              </div>
            )}

            <form onSubmit={handleEmpSubmit} className="space-y-3 text-xs sm:text-sm">
              <div>
                <label className="block font-black text-black mb-1">
                  {isAr ? 'نوع الموظف في النظام *' : 'Employee Type *'}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setIsRepEmp(false)}
                    className={`py-2 px-3 rounded-xl border-2 font-black text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      !isRepEmp
                        ? 'border-teal-600 bg-teal-50 text-black'
                        : 'border-slate-300 bg-white text-black'
                    }`}
                  >
                    <span>{isAr ? 'موظف عادي' : 'Standard Employee'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsRepEmp(true)}
                    className={`py-2 px-3 rounded-xl border-2 font-black text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      isRepEmp
                        ? 'border-teal-600 bg-teal-50 text-black'
                        : 'border-slate-300 bg-white text-black'
                    }`}
                  >
                    <span>{isAr ? 'مندوب (يظهر صندوقه بحسابه)' : 'Collector / Rep'}</span>
                  </button>
                </div>
              </div>

              {isRepEmp && reps && reps.length > 0 && (
                <div>
                  <label className="block font-black text-black mb-1">
                    {isAr ? 'اختر حساب المندوب المرتبط *' : 'Select Rep Account *'}
                  </label>
                  <select
                    value={selectedRepId}
                    onChange={(e) => {
                      setSelectedRepId(e.target.value);
                      const selectedRep = reps.find((r) => r.id === e.target.value);
                      if (selectedRep && !empName) {
                        setEmpName(selectedRep.name);
                        setEmpPhone(selectedRep.phone || '');
                        if (!empPosition) setEmpPosition(isAr ? 'مندوب / محصل' : 'Sales Representative');
                      }
                    }}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-black font-bold"
                  >
                    <option value="">-- {isAr ? 'اختر المندوب' : 'Select Rep'} --</option>
                    {reps.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.code})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block font-black text-black mb-1">
                  {isAr ? 'اسم الموظف *' : 'Employee Name *'}
                </label>
                <input
                  type="text"
                  dir="rtl"
                  value={empName}
                  onChange={(e) => setEmpName(e.target.value)}
                  placeholder={isAr ? 'اسم الموظف الكامل...' : 'Full name...'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-black font-bold text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                />
              </div>

              <div>
                <label className="block font-black text-black mb-1">
                  {isAr ? 'المسمى الوظيفي / الصفة' : 'Position'}
                </label>
                <input
                  type="text"
                  dir="rtl"
                  value={empPosition}
                  onChange={(e) => setEmpPosition(e.target.value)}
                  placeholder={isAr ? 'مثال: مندوب مبيعات، محصل، محاسب...' : 'e.g. Sales Rep'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-black font-bold text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                />
              </div>

              <div>
                <label className="block font-black text-black mb-1">
                  {isAr ? 'الراتب الشهري (د.ع)' : 'Monthly Salary'}
                </label>
                <input
                  type="number"
                  value={empSalary}
                  onChange={(e) => setEmpSalary(e.target.value)}
                  placeholder="600000"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white font-black text-black text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                />
              </div>

              <div>
                <label className="block font-black text-black mb-1">
                  {isAr ? 'رقم الهاتف' : 'Phone Number'}
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={empPhone}
                  onChange={(e) => {
                    const converted = e.target.value.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d).toString());
                    setEmpPhone(converted.replace(/\D/g, ''));
                  }}
                  placeholder="07700000000"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white font-bold text-black text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/20 dir-ltr text-left font-mono"
                />
              </div>

              <div className="pt-3 flex gap-2">
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 font-black text-white text-xs sm:text-sm cursor-pointer"
                >
                  {editingEmp ? (isAr ? 'حفظ التعديلات' : 'Save') : (isAr ? 'إنشاء الموظف' : 'Add')}
                </button>
                <button
                  type="button"
                  onClick={() => setIsEmpModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 border border-slate-300 text-black font-bold cursor-pointer"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Debt Transaction Modal */}
      {isDebtModalOpen && selectedEmpForDebt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200 dir-rtl print:hidden">
          <div className="bg-white text-black rounded-3xl w-full max-w-xl sm:max-w-2xl p-6 shadow-2xl border border-slate-300 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-black text-black flex items-center gap-2">
                <HandCoins className="w-5 h-5 text-amber-600" />
                <span>
                  {debtType === 'loan'
                    ? isAr ? `تسجيل دين (سلفة) لـ: ${selectedEmpForDebt.name}` : `New Loan for ${selectedEmpForDebt.name}`
                    : isAr ? `سداد (راجع دين) من: ${selectedEmpForDebt.name}` : `Return Debt from ${selectedEmpForDebt.name}`}
                </span>
              </h3>
              <button onClick={() => setIsDebtModalOpen(false)} className="p-1 text-black hover:bg-slate-100 rounded-lg cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleDebtSubmit} className="space-y-3 text-xs sm:text-sm">
              <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => { setDebtType('loan'); setDebtError(''); }}
                  className={`py-2 rounded-lg font-black transition-colors cursor-pointer ${
                    debtType === 'loan'
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'text-black'
                  }`}
                >
                  {isAr ? 'دين (سلفة للموظف)' : 'Loan (Debt)'}
                </button>
                <button
                  type="button"
                  onClick={() => { setDebtType('repay'); setDebtError(''); }}
                  className={`py-2 rounded-lg font-black transition-colors cursor-pointer ${
                    debtType === 'repay'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-black'
                  }`}
                >
                  {isAr ? 'راجع دين (سداد من الموظف)' : 'Repay Debt'}
                </button>
              </div>

              <div>
                <label className="block font-black text-black mb-1">
                  {isAr ? 'المبلغ (د.ع) *' : 'Amount (IQD) *'}
                </label>
                <input
                  type="number"
                  value={debtAmount}
                  onChange={(e) => { setDebtAmount(e.target.value); setDebtError(''); }}
                  placeholder="50000"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-black text-black focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-black text-black mb-1">
                  {isAr ? 'الصندوق المالي المتأثر *' : 'Cash Fund *'}
                </label>
                <select
                  value={debtFundId}
                  onChange={(e) => setDebtFundId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white font-bold text-black focus:outline-none"
                >
                  {funds.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} (رصيده: {f.balance.toLocaleString('en-US')} د.ع)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-black text-black mb-1">
                  {isAr ? 'حقل التفاصيل والملاحظات' : 'Details / Notes'}
                </label>
                <input
                  type="text"
                  value={debtNotes}
                  onChange={(e) => setDebtNotes(e.target.value)}
                  placeholder={isAr ? 'تفاصيل السبب أو السلفة...' : 'Details...'}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-black font-bold focus:outline-none"
                />
              </div>

              {debtError && (
                <div className="p-2.5 rounded-xl bg-rose-50 text-rose-800 font-black text-xs text-center border border-rose-300 animate-in fade-in duration-200">
                  {debtError}
                </div>
              )}

              <div className="pt-3 flex gap-2">
                <button
                  type="submit"
                  className={`flex-1 py-2.5 rounded-xl font-black text-white text-xs sm:text-sm cursor-pointer ${
                    debtType === 'loan' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {isAr ? 'تسجيل الحركة الآن' : 'Save Transaction'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsDebtModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 border border-slate-300 text-black font-bold cursor-pointer"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Fixed Bottom Totals Bar for Employees & Debts */}
      <div className="fixed bottom-0 left-0 right-0 md:right-[var(--sidebar-offset,14.5rem)] z-30 bg-white/95 backdrop-blur-md border-t-2 border-slate-300 shadow-lg px-3 sm:px-4 py-2 transition-all duration-200 print:hidden">
        {isDirectSingleView && directEmp ? (
          <div className="max-w-full mx-auto grid grid-cols-2 sm:grid-cols-4 gap-2 items-center text-xs sm:text-sm">
            <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-300 rounded-xl px-2.5 sm:px-3 py-1.5">
              <span className="font-black text-black truncate">{isAr ? 'الحركات:' : 'Txs:'}</span>
              <span className="font-black text-black tabular-nums">{directTxs.length.toLocaleString('en-US')}</span>
            </div>
            <div className="flex items-center justify-between gap-2 bg-rose-50 border border-rose-200 rounded-xl px-2.5 sm:px-3 py-1.5">
              <span className="font-black text-black truncate">{isAr ? 'مجموع السلف:' : 'Loans:'}</span>
              <span className="font-black text-rose-700 tabular-nums dir-ltr">
                {directTxs.filter((t) => t.type === 'loan').reduce((s, t) => s + (Number(t.amount) || 0), 0).toLocaleString('en-US')} {isAr ? 'د.ع' : 'IQD'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 rounded-xl px-2.5 sm:px-3 py-1.5">
              <span className="font-black text-black truncate">{isAr ? 'مجموع الراجع:' : 'Repaid:'}</span>
              <span className="font-black text-emerald-700 tabular-nums dir-ltr">
                {directTxs.filter((t) => t.type !== 'loan').reduce((s, t) => s + (Number(t.amount) || 0), 0).toLocaleString('en-US')} {isAr ? 'د.ع' : 'IQD'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 bg-amber-50 border border-amber-300 rounded-xl px-2.5 sm:px-3 py-1.5">
              <span className="font-black text-black truncate">{isAr ? 'رصيد الدين:' : 'Debt:'}</span>
              <span className="font-black text-black tabular-nums dir-ltr">
                {directLiveBalance.toLocaleString('en-US')} {isAr ? 'د.ع' : 'IQD'}
              </span>
            </div>
          </div>
        ) : (
          <div className="max-w-full mx-auto grid grid-cols-2 sm:grid-cols-3 gap-2 items-center text-xs sm:text-sm">
            <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-300 rounded-xl px-2.5 sm:px-3 py-1.5">
              <span className="font-black text-black truncate">{isAr ? 'عدد الموظفين:' : 'Employees:'}</span>
              <span className="font-black text-black tabular-nums">{filteredEmployees.length.toLocaleString('en-US')}</span>
            </div>
            <div className="flex items-center justify-between gap-2 bg-sky-50 border border-sky-200 rounded-xl px-2.5 sm:px-3 py-1.5">
              <span className="font-black text-black truncate">{isAr ? 'إجمالي الرواتب:' : 'Salaries:'}</span>
              <span className="font-black text-blue-800 tabular-nums dir-ltr">
                {filteredEmployees.reduce((s, e) => s + (Number(e.salary) || 0), 0).toLocaleString('en-US')} {isAr ? 'د.ع' : 'IQD'}
              </span>
            </div>
            <div className="col-span-2 sm:col-span-1 flex items-center justify-between gap-2 bg-amber-50 border border-amber-300 rounded-xl px-2.5 sm:px-3 py-1.5">
              <span className="font-black text-black truncate">{isAr ? 'إجمالي الديون:' : 'Total Debts:'}</span>
              <span className="font-black text-black tabular-nums dir-ltr">
                {totalDebtsSum.toLocaleString('en-US')} {isAr ? 'د.ع' : 'IQD'}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
