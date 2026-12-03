import React, { useState, useMemo, useEffect } from 'react';
import { X, Printer, Filter, Calendar, FolderKanban, Download, Search, FileText, ArrowUpRight, ArrowDownLeft, RotateCcw, ChevronDown, Check, RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import { InstallmentContract, PaymentRecord, CustomerList, Language, CustomerTransaction, SalesRepresentative } from '../types';
import { calculateCustomerStatement, fetchCustomerSubCollectionStatement, SubCollectionStatementResult } from '../lib/statementCalculator';
import { getLocalDateString, isZeroBalanceExpired24h, formatZeroBalanceCountdown } from '../lib/dateUtils';
import { ZeroBalanceCountdown } from './ZeroBalanceCountdown';
import { openUniversalPdfPrintWindow, triggerA4PagePrint } from '../lib/bluetoothPrinter';
import { exportToExcelFile, ExcelSheetData } from '../lib/excelExportHelper';
import { RtlDateField } from './RtlDateField';

interface CustomerStatementModalProps {
  isOpen: boolean;
  onClose: () => void;
  contracts: InstallmentContract[];
  payments: PaymentRecord[];
  customerLists: CustomerList[];
  lang: Language;
  currentRep?: SalesRepresentative;
}

export const CustomerStatementModal: React.FC<CustomerStatementModalProps> = ({
  isOpen,
  onClose,
  contracts,
  payments,
  customerLists,
  lang,
  currentRep,
}) => {
  const prevIsOpenRef = React.useRef(false);
  const onCloseRef = React.useRef(onClose);
  const statementContainerRef = React.useRef<HTMLDivElement>(null);
  const subHistoryContainerRef = React.useRef<HTMLDivElement>(null);
  useEffect(() => {
    onCloseRef.current = onClose;
  });



  // Back gesture / Back button support isolated from date state
  useEffect(() => {
    if (!isOpen) return;
    window.history.pushState({ modal: 'customer_statement' }, '');
    const handlePopState = () => {
      onCloseRef.current?.();
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [isOpen]);
  const [selectedListIds, setSelectedListIds] = useState<string[]>(['all']);
  const [isListDropdownOpen, setIsListDropdownOpen] = useState<boolean>(false);
  const [startDate, setStartDate] = useState<string>(() => {
    try {
      return localStorage.getItem('alkarrar_stmt_start_date') || getLocalDateString();
    } catch (e) {
      return getLocalDateString();
    }
  });
  const [endDate, setEndDate] = useState<string>(() => {
    try {
      return localStorage.getItem('alkarrar_stmt_end_date') || getLocalDateString();
    } catch (e) {
      return getLocalDateString();
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('alkarrar_stmt_start_date', startDate);
      localStorage.setItem('alkarrar_stmt_end_date', endDate);
    } catch (e) {}
  }, [startDate, endDate]);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [numDaysToShow, setNumDaysToShow] = useState<number>(5);
  const [viewMode, setViewMode] = useState<'transactions' | 'customer_summaries' | 'matrix'>('matrix');
  const [historyModalContract, setHistoryModalContract] = useState<InstallmentContract | null>(null);
  const [subColResult, setSubColResult] = useState<SubCollectionStatementResult | null>(null);
  const [loadingSubCol, setLoadingSubCol] = useState<boolean>(false);

  const isAr = lang === 'ar';

  const safeContracts = Array.isArray(contracts) ? contracts : [];
  const safePayments = Array.isArray(payments) ? payments : [];
  const safeCustomerLists = Array.isArray(customerLists) ? customerLists : [];

  // 0. Filter lists allowed for the current rep
  const availableCustomerLists = useMemo(() => {
    if (!currentRep || currentRep.role === 'admin') {
      return safeCustomerLists;
    }
    if (!currentRep.allowedListIds || currentRep.allowedListIds.length === 0 || currentRep.allowedListIds.includes('all')) {
      return safeCustomerLists;
    }
    const allowedSet = new Set(currentRep.allowedListIds);
    return safeCustomerLists.filter((list) => allowedSet.has(list.id));
  }, [safeCustomerLists, currentRep]);

  // Filter contracts accessible by rep's allowed lists
  const accessibleContracts = useMemo(() => {
    if (!currentRep || currentRep.role === 'admin') {
      return safeContracts;
    }
    if (!currentRep.allowedListIds || currentRep.allowedListIds.length === 0 || currentRep.allowedListIds.includes('all')) {
      return safeContracts;
    }
    const allowedSet = new Set(currentRep.allowedListIds);
    return safeContracts.filter((c) => !c.listId || allowedSet.has(c.listId));
  }, [safeContracts, currentRep]);

  useEffect(() => {
    if (historyModalContract) {
      setLoadingSubCol(true);
      fetchCustomerSubCollectionStatement(
        historyModalContract.id,
        startDate,
        endDate,
        historyModalContract,
        safePayments
      ).then((res) => {
        setSubColResult(res);
        setLoadingSubCol(false);
      });
    } else {
      setSubColResult(null);
    }
  }, [historyModalContract, startDate, endDate, safePayments]);

  // Toggle list selection for multi-list support
  const toggleListId = (listId: string) => {
    if (listId === 'all') {
      setSelectedListIds(['all']);
      return;
    }
    let newIds = selectedListIds.filter((id) => id !== 'all');
    if (newIds.includes(listId)) {
      newIds = newIds.filter((id) => id !== listId);
    } else {
      newIds = [...newIds, listId];
    }
    if (newIds.length === 0 || newIds.length === availableCustomerLists.length) {
      setSelectedListIds(['all']);
    } else {
      setSelectedListIds(newIds);
    }
  };

  const getSelectedListsLabel = () => {
    if (selectedListIds.includes('all') || selectedListIds.length === 0) {
      return isAr ? 'جميع القوائم' : 'All Lists';
    }
    if (selectedListIds.length === 1) {
      const found = availableCustomerLists.find((l) => l.id === selectedListIds[0]);
      return found ? found.name : selectedListIds[0];
    }
    return isAr ? `${selectedListIds.length} قوائم` : `${selectedListIds.length} Lists`;
  };

  // 1. Filter base contracts by customer list & search query
  const filteredContracts = accessibleContracts.filter((c) => {
    if (!c) return false;
    if (isZeroBalanceExpired24h(c)) {
      return false;
    }
    const isAll = selectedListIds.includes('all') || selectedListIds.length === 0;
    if (!isAll && (!c.listId || !selectedListIds.includes(c.listId))) {
      return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const matchName = (c.customerName || '').toLowerCase().includes(q);
      return matchName;
    }
    return true;
  });

  const filteredContractIds = useMemo(() => new Set(filteredContracts.map((c) => c.id)), [filteredContracts]);

  // 2. Build full transactions list (Invoices & Payments) for filtered customers
  const allTransactions = useMemo(() => {
    const list: (CustomerTransaction & { customerPhone?: string; itemName?: string })[] = [];

    filteredContracts.forEach((c) => {
      // Invoice Transaction
      const invDate = c.startDate || (c.createdAt ? getLocalDateString(c.createdAt) : getLocalDateString());
      list.push({
        id: `inv-${c.id}`,
        customerId: c.id,
        contractId: c.id,
        customerName: c.customerName,
        customerPhone: c.customerPhone,
        itemName: c.itemName,
        type: 'invoice',
        amount: c.totalPrice || 0,
        date: invDate,
        description: c.itemName ? `فاتورة بيع بالتقسيط: ${c.itemName}` : 'فاتورة عقد جديد',
        repName: c.repName || 'مندوب',
        createdAt: c.createdAt || new Date().toISOString(),
      });

      // Advance payment if present
      if (c.advancePayment && c.advancePayment > 0) {
        list.push({
          id: `adv-${c.id}`,
          customerId: c.id,
          contractId: c.id,
          customerName: c.customerName,
          customerPhone: c.customerPhone,
          itemName: c.itemName,
          type: 'payment',
          amount: c.advancePayment,
          date: invDate,
          description: 'دفعة مقدمة عند البيع',
          repName: c.repName || 'مندوب',
          createdAt: c.createdAt || new Date().toISOString(),
        });
      }
    });

    safePayments.forEach((p) => {
      if (!p || !p.contractId || !filteredContractIds.has(p.contractId)) return;
      const contract = safeContracts.find((c) => c.id === p.contractId);
      const payDate = p.paymentDate ? getLocalDateString(p.paymentDate) : getLocalDateString();
      list.push({
        id: p.id || `pay-${Math.random()}`,
        customerId: p.contractId,
        contractId: p.contractId,
        customerName: p.customerName || (contract ? contract.customerName : 'زبون'),
        customerPhone: contract?.customerPhone,
        itemName: contract?.itemName,
        type: 'payment',
        amount: p.amountPaid || 0,
        date: payDate,
        description: p.note || 'تسديد قسط يومي',
        repName: p.repName || contract?.repName || 'مندوب',
        createdAt: p.paymentDate || new Date().toISOString(),
      });
    });

    // Sort by date descending
    return list.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [filteredContracts, filteredContractIds, safePayments, safeContracts]);

  // 3. Filter transactions by Date Range [startDate, endDate]
  const dateFilteredTransactions = useMemo(() => {
    return allTransactions.filter((tx) => {
      if (startDate && tx.date < startDate) return false;
      if (endDate && tx.date > endDate) return false;
      return true;
    });
  }, [allTransactions, startDate, endDate]);

  // 4. Calculate Summary KPIs for the selected Date Range
  const periodStats = useMemo(() => {
    let periodSales = 0;
    let periodPayments = 0;

    dateFilteredTransactions.forEach((tx) => {
      if (tx.type === 'invoice') {
        periodSales += tx.amount || 0;
      } else if (tx.type === 'payment') {
        periodPayments += tx.amount || 0;
      }
    });

    const netPeriodDue = periodSales - periodPayments; // (مجموع المبيعات - مجموع المقبوضات = الصافي المطلوب)

    const totalOutstanding = filteredContracts.reduce(
      (sum, c) => sum + Math.max(0, (c.totalPrice || 0) - (c.advancePayment || 0) - (c.totalPaid || 0)),
      0
    );

    return {
      periodSales,
      periodPayments,
      netPeriodDue,
      totalOutstanding,
      count: dateFilteredTransactions.length,
    };
  }, [dateFilteredTransactions, filteredContracts]);

  // 5. Per-Customer Summaries within Date Range using calculateCustomerStatement
  const customerSummaries = useMemo(() => {
    return filteredContracts.map((c) => {
      const netFinanced = (c.totalPrice || 0) - (c.advancePayment || 0);
      const statement = calculateCustomerStatement(
        c.id,
        startDate,
        endDate,
        safePayments,
        netFinanced
      );

      // Calculate period sales
      const custInvoices = dateFilteredTransactions.filter((tx) => tx.contractId === c.id && tx.type === 'invoice');
      const sales = custInvoices.reduce((sum, tx) => sum + (tx.amount || 0), 0);
      const paymentsCount = statement.paymentsCount;
      const periodPayments = statement.totalPaid;
      const net = sales - periodPayments;
      const totalRemaining = statement.remaining;

      return {
        contract: c,
        sales,
        payments: periodPayments,
        net,
        totalRemaining,
        txCount: custInvoices.length + paymentsCount,
      };
    });
  }, [filteredContracts, startDate, endDate, safePayments, dateFilteredTransactions]);

  // Quick Preset Handlers
  const handleSetPreset = (preset: 'today' | 'week' | 'month' | 'all') => {
    const today = getLocalDateString();
    if (preset === 'today') {
      setStartDate(today);
      setEndDate(today);
    } else if (preset === 'week') {
      const d = new Date();
      d.setDate(d.getDate() - 7);
      setStartDate(getLocalDateString(d));
      setEndDate(today);
    } else if (preset === 'month') {
      const d = new Date();
      d.setDate(d.getDate() - 30);
      setStartDate(getLocalDateString(d));
      setEndDate(today);
    } else if (preset === 'all') {
      setStartDate('');
      setEndDate('');
    }
  };

  // Matrix lookup (includes installment payments and advance payments)
  const paymentMatrix = useMemo(() => {
    const map: Record<string, Record<string, number>> = {};
    // 1. Advance payments on contract start date
    safeContracts.forEach((c) => {
      if (c && c.advancePayment && c.advancePayment > 0) {
        const dateStr = c.startDate || (c.createdAt ? c.createdAt.split('T')[0] : '');
        if (dateStr) {
          if (!map[c.id]) map[c.id] = {};
          map[c.id][dateStr] = (map[c.id][dateStr] || 0) + c.advancePayment;
        }
      }
    });
    // 2. Installment payments
    safePayments.forEach((p) => {
      if (!p || !p.contractId || !p.paymentDate) return;
      const dateStr = p.paymentDate.split('T')[0];
      if (!map[p.contractId]) {
        map[p.contractId] = {};
      }
      map[p.contractId][dateStr] = (map[p.contractId][dateStr] || 0) + (p.amountPaid || 0);
    });
    return map;
  }, [safeContracts, safePayments]);

  // Matrix Available Dates
  const availableDates = useMemo(() => {
    try {
      // 1. Extract all unique dates where payments exist for filtered contracts
      const paymentDatesSet = new Set<string>();
      filteredContracts.forEach((c) => {
        const custPayments = paymentMatrix[c.id];
        if (custPayments) {
          Object.keys(custPayments).forEach((d) => paymentDatesSet.add(d));
        }
      });

      // 2. If user selected an explicit date range filter
      if (startDate || endDate) {
        let startD = startDate ? new Date(startDate) : new Date();
        let endD = endDate ? new Date(endDate) : new Date();

        if (isNaN(startD.getTime())) startD = new Date();
        if (isNaN(endD.getTime())) endD = new Date();

        if (startD > endD) {
          const temp = startD;
          startD = endD;
          endD = temp;
        }

        const dates: string[] = [];
        const current = new Date(startD);
        let guard = 0;
        while (current <= endD && guard < 180) {
          dates.push(getLocalDateString(current));
          current.setDate(current.getDate() + 1);
          guard++;
        }
        return dates.sort((a, b) => a.localeCompare(b));
      }

      // 3. Default (no date filter): show all unique payment dates across all customers!
      const sortedPaymentDates = Array.from(paymentDatesSet).sort((a, b) => a.localeCompare(b));

      if (sortedPaymentDates.length > 0) {
        return sortedPaymentDates;
      }

      // Fallback if no payments exist yet: show last 5 days
      const dates: string[] = [];
      const current = new Date();
      current.setDate(current.getDate() - 4);
      for (let i = 0; i < 5; i++) {
        dates.push(getLocalDateString(current));
        current.setDate(current.getDate() + 1);
      }
      return dates;
    } catch (e) {
      return [getLocalDateString()];
    }
  }, [startDate, endDate, filteredContracts, paymentMatrix]);

  const openMatrixPdfWindow = () => {
    try {
      const listName = getSelectedListsLabel();

      const dateSubtitle = startDate || endDate
        ? `الفترة من: ${startDate || 'البداية'} إلى: ${endDate || 'اليوم'}`
        : 'الكشف الشامل لجميع التواريخ المسجلة';

      const totalInstallment = filteredContracts.reduce((sum, c) => sum + (c.dailyInstallment || 0), 0);
      const totalPaidSum = filteredContracts.reduce((sum, c) => sum + (c.totalPaid || 0), 0);
      const totalRemainingSum = filteredContracts.reduce((sum, c) => sum + Math.max(0, (c.totalPrice - c.advancePayment) - (c.totalPaid || 0)), 0);

      const dateHeaders = availableDates.map((d) => `<th class="date-col">${d}</th>`).join('');

      let rowsHtml = '';
      filteredContracts.forEach((c) => {
        const custPayments = paymentMatrix[c.id] || {};
        const netFinanced = c.totalPrice - c.advancePayment;
        const totalPaid = c.totalPaid || 0;
        const remaining = Math.max(0, netFinanced - totalPaid);

        const dateCells = availableDates.map((d) => {
          const paid = custPayments[d] || 0;
          return `<td class="${paid > 0 ? 'paid-cell' : 'zero-cell'}">${paid > 0 ? paid.toLocaleString('en-US') : '0'}</td>`;
        }).join('');

        rowsHtml += `
          <tr>
            <td class="cust-name">
              ${c.customerName}
              ${((c.remainingBalance || 0) <= 0 || c.status === 'completed' || remaining <= 0) ? `<br/><span style="font-size:8px;color:#d97706;font-weight:bold;">${formatZeroBalanceCountdown(c, isAr)}</span>` : ''}
            </td>
            <td class="num-cell inst-cell">${(c.dailyInstallment || 0).toLocaleString('en-US')}</td>
            <td class="num-cell paid-cell">${totalPaid.toLocaleString('en-US')}</td>
            <td class="num-cell rem-cell">${remaining.toLocaleString('en-US')}</td>
            ${dateCells}
          </tr>
        `;
      });

      const dateTotalsCells = availableDates.map((d) => {
        const daySum = filteredContracts.reduce((sum, c) => {
          const custPayments = paymentMatrix[c.id] || {};
          return sum + (custPayments[d] || 0);
        }, 0);
        return `<td class="${daySum > 0 ? 'day-total-active' : 'day-total-zero'}">${daySum > 0 ? daySum.toLocaleString('en-US') : '0'}</td>`;
      }).join('');

      const htmlContent = `
        <!DOCTYPE html>
        <html dir="rtl" lang="ar">
        <head>
          <meta charset="UTF-8">
          <title>كشف أقساط الزبائن والتحصيلات اليومية (PDF)</title>
          <style>
            @page {
              size: A4 landscape;
              margin: 8mm;
            }
            body {
              font-family: system-ui, -apple-system, sans-serif;
              direction: rtl;
              text-align: right;
              background: #ffffff;
              color: #000000;
              margin: 0;
              padding: 8px;
              font-size: 12px;
            }
            .header-bar {
              display: flex;
              justify-content: space-between;
              align-items: center;
              border-bottom: 2px solid #000000;
              padding-bottom: 8px;
              margin-bottom: 12px;
            }
            .shop-title {
              font-size: 20px;
              font-weight: 900;
              color: #000000;
            }
            .doc-title {
              font-size: 14px;
              font-weight: 800;
              color: #000000;
            }
            .sub-info {
              font-size: 12px;
              font-weight: 700;
              color: #000000;
            }
            .stats-grid {
              display: flex;
              gap: 12px;
              margin-bottom: 12px;
            }
            .stat-box {
              flex: 1;
              border: 1px solid #000000;
              border-radius: 6px;
              padding: 6px 10px;
              background: #ffffff;
            }
            .stat-label {
              font-size: 10px;
              color: #000000;
              font-weight: 700;
            }
            .stat-val {
              font-size: 14px;
              font-weight: 900;
              color: #000000 !important;
            }
            table {
              width: 100%;
              border-collapse: collapse;
              font-size: 11px;
            }
            th, td {
              border: 1px solid #000000;
              padding: 5px 6px;
              text-align: center;
              white-space: nowrap;
              color: #000000;
              background: #ffffff;
            }
            th {
              background-color: #f1f5f9;
              font-weight: 900;
              color: #000000;
            }
            .cust-name {
              text-align: right;
              font-weight: 900;
              min-width: 130px;
              color: #000000;
            }
            .num-cell {
              font-weight: 800;
              color: #000000;
            }
            .inst-cell { color: #000000; }
            .paid-cell { color: #000000; background-color: #ffffff; font-weight: 900; }
            .rem-cell { color: #000000; font-weight: 900; }
            .zero-cell { color: #000000; }
            .date-col { min-width: 65px; font-weight: 800; }
            tfoot tr td {
              background-color: #f1f5f9;
              font-weight: 900;
              font-size: 12px;
              color: #000000;
            }
            .day-total-active { background-color: #f1f5f9; color: #000000; font-weight: 900; }
            .day-total-zero { color: #000000; }
            .no-print {
              margin-bottom: 12px;
              text-align: left;
            }
            .btn-print {
              background: #000000;
              color: white;
              border: none;
              padding: 8px 16px;
              border-radius: 6px;
              font-weight: bold;
              cursor: pointer;
            }
            @media print {
              .no-print { display: none !important; }
            }
          </style>
        </head>
        <body>
          <div class="header-bar">
            <div>
              <div class="shop-title">الكرار للموبايل والتقسيط</div>
              <div class="doc-title">كشف حركات وتحصيلات الزبائن الأفقية (Matrix Ledger)</div>
            </div>
            <div style="text-align: left;">
              <div class="sub-info">${dateSubtitle}</div>
              <div class="sub-info">القائمة: ${listName} | عدد الزبائن: ${filteredContracts.length}</div>
            </div>
          </div>

          <div class="stats-grid">
            <div class="stat-box">
              <div class="stat-label">مجموع القسط اليومي</div>
              <div class="stat-val" style="color:#1d4ed8;">${totalInstallment.toLocaleString('en-US')} د.ع</div>
            </div>
            <div class="stat-box">
              <div class="stat-label">إجمالي الواصل الكلي</div>
              <div class="stat-val" style="color:#047857;">${totalPaidSum.toLocaleString('en-US')} د.ع</div>
            </div>
            <div class="stat-box">
              <div class="stat-label">إجمالي الباقي المطلوب</div>
              <div class="stat-val" style="color:#b91c1c;">${totalRemainingSum.toLocaleString('en-US')} د.ع</div>
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th style="width: 140px; text-align: right;">اسم الزبون</th>
                <th style="width: 80px;">مبلغ القسط</th>
                <th style="width: 90px;">إجمالي الواصل</th>
                <th style="width: 90px;">المتبقي الباقي</th>
                ${dateHeaders}
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
            <tfoot>
              <tr>
                <td style="text-align: right; font-weight: 900;">المجموع الكلي</td>
                <td>${totalInstallment.toLocaleString('en-US')}</td>
                <td>${totalPaidSum.toLocaleString('en-US')}</td>
                <td>${totalRemainingSum.toLocaleString('en-US')}</td>
                ${dateTotalsCells}
              </tr>
            </tfoot>
          </table>

        </body>
        </html>
      `;

      openUniversalPdfPrintWindow(htmlContent, false, 'كشف حسابات الأقساط');
    } catch (e) {
      console.error('Error opening PDF window:', e);
      triggerA4PagePrint(statementContainerRef.current);
    }
  };

  const handleExportPdf = () => {
    if (viewMode === 'matrix') {
      openMatrixPdfWindow();
    } else {
      triggerA4PagePrint(statementContainerRef.current);
    }
  };

  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [toastMessage, setToastMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMessage({ type, text });
    setTimeout(() => {
      setToastMessage((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  };

  const handleExportExcel = async () => {
    if (isExportingExcel) return;
    setIsExportingExcel(true);
    try {
      const sheets: ExcelSheetData[] = [];

      // Sheet 1: Matrix View (كشف المصفوفة)
      const matrixHeaders = [
        isAr ? 'اسم الزبون' : 'Customer Name',
        isAr ? 'مبلغ القسط' : 'Installment Amount',
        isAr ? 'إجمالي الواصل' : 'Total Paid',
        isAr ? 'المتبقي الباقي' : 'Remaining Balance',
        ...availableDates,
      ];

      const matrixRows: (string | number)[][] = [];
      filteredContracts.forEach((c) => {
        const custPayments = paymentMatrix[c.id] || {};
        const netFinanced = c.totalPrice - c.advancePayment;
        const totalPaid = c.totalPaid || 0;
        const remaining = Math.max(0, netFinanced - totalPaid);
        const dateValues = availableDates.map((d) => custPayments[d] || 0);

        matrixRows.push([
          c.customerName || '',
          c.dailyInstallment || 0,
          totalPaid,
          remaining,
          ...dateValues,
        ]);
      });

      // Totals Row for Matrix
      const totalInstallment = filteredContracts.reduce((sum, c) => sum + (c.dailyInstallment || 0), 0);
      const totalPaidSum = filteredContracts.reduce((sum, c) => sum + (c.totalPaid || 0), 0);
      const totalRemainingSum = filteredContracts.reduce(
        (sum, c) => sum + Math.max(0, (c.totalPrice - c.advancePayment) - (c.totalPaid || 0)),
        0
      );
      const dateTotals = availableDates.map((d) =>
        filteredContracts.reduce((sum, c) => {
          const custPayments = paymentMatrix[c.id] || {};
          return sum + (custPayments[d] || 0);
        }, 0)
      );

      matrixRows.push([
        isAr ? 'المجموع الكلي' : 'Total',
        totalInstallment,
        totalPaidSum,
        totalRemainingSum,
        ...dateTotals,
      ]);

      // Sheet 2: Transactions List (سجل الحركات)
      const txHeaders = [
        isAr ? 'التاريخ' : 'Date',
        isAr ? 'اسم الزبون' : 'Customer Name',
        isAr ? 'نوع الحركة' : 'Type',
        isAr ? 'المبلغ' : 'Amount',
        isAr ? 'الوصف والتفاصيل' : 'Description',
        isAr ? 'المندوب' : 'Rep',
      ];

      const txRows: (string | number)[][] = dateFilteredTransactions.map((tx) => [
        tx.date,
        tx.customerName || '',
        tx.type === 'invoice' ? (isAr ? 'فاتورة بيع' : 'Invoice') : (isAr ? 'تسديد قسط' : 'Payment'),
        tx.amount || 0,
        tx.description || '',
        tx.repName || '',
      ]);

      // Sheet 3: Customer Summaries (ملخص الزبائن)
      const summaryHeaders = [
        isAr ? 'اسم الزبون' : 'Customer Name',
        isAr ? 'مبيعات الفترة' : 'Period Sales',
        isAr ? 'مقبوضات الفترة' : 'Period Payments',
        isAr ? 'الصافي للفترة' : 'Net Period',
        isAr ? 'المتبقي الكلي' : 'Total Outstanding',
      ];

      const summaryRows: (string | number)[][] = customerSummaries.map((cs) => [
        cs.contract.customerName || '',
        cs.sales || 0,
        cs.payments || 0,
        cs.net || 0,
        cs.totalRemaining || 0,
      ]);

      // Order sheets according to the current viewMode
      if (viewMode === 'matrix') {
        sheets.push({
          sheetName: isAr ? 'كشف المصفوفة' : 'Matrix',
          headers: matrixHeaders,
          rows: matrixRows,
        });
        sheets.push({
          sheetName: isAr ? 'سجل الحركات' : 'Transactions',
          headers: txHeaders,
          rows: txRows,
        });
        sheets.push({
          sheetName: isAr ? 'ملخص الزبائن' : 'Customer Summary',
          headers: summaryHeaders,
          rows: summaryRows,
        });
      } else if (viewMode === 'transactions') {
        sheets.push({
          sheetName: isAr ? 'سجل الحركات' : 'Transactions',
          headers: txHeaders,
          rows: txRows,
        });
        sheets.push({
          sheetName: isAr ? 'ملخص الزبائن' : 'Customer Summary',
          headers: summaryHeaders,
          rows: summaryRows,
        });
        sheets.push({
          sheetName: isAr ? 'كشف المصفوفة' : 'Matrix',
          headers: matrixHeaders,
          rows: matrixRows,
        });
      } else {
        sheets.push({
          sheetName: isAr ? 'ملخص الزبائن' : 'Customer Summary',
          headers: summaryHeaders,
          rows: summaryRows,
        });
        sheets.push({
          sheetName: isAr ? 'سجل الحركات' : 'Transactions',
          headers: txHeaders,
          rows: txRows,
        });
        sheets.push({
          sheetName: isAr ? 'كشف المصفوفة' : 'Matrix',
          headers: matrixHeaders,
          rows: matrixRows,
        });
      }

      const filename = `كشف_حسابات_${startDate || 'بداية'}_إلى_${endDate || 'اليوم'}`;
      const result = await exportToExcelFile({
        filename,
        sheets,
        title: isAr ? 'كشف الحسابات وسجل الحركات' : 'Customer Statements Ledger',
        text: isAr ? 'كشف الحسابات وسجل الحركات المالي' : 'Customer financial statements and transactions',
      });

      if (result.success) {
        if (result.method === 'user_cancelled') {
          // user cancelled the native share sheet
        } else if (result.method === 'clipboard_copy') {
          showToast(isAr ? 'تم نسخ بيانات الكشف إلى الحافظة بنجاح، يمكنك لصقها في Excel' : 'Statement copied to clipboard', 'success');
        } else {
          showToast(isAr ? 'تم تصدير وحفظ كشف Excel بنجاح' : 'Excel statement exported successfully', 'success');
        }
      } else {
        showToast(isAr ? `تعذر تصدير الملف: ${result.error}` : `Export failed: ${result.error}`, 'error');
      }
    } catch (err: any) {
      console.error('Export Excel failed:', err);
      showToast(isAr ? 'حدث خطأ أثناء تصدير ملف Excel' : 'Error exporting Excel file', 'error');
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handlePrint = () => {
    if (viewMode === 'matrix') {
      openMatrixPdfWindow();
    } else {
      triggerA4PagePrint(statementContainerRef.current);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in duration-200 dir-rtl">
      <div
        ref={statementContainerRef}
        className="bg-white text-black rounded-none sm:rounded-3xl w-full max-w-7xl shadow-2xl border border-slate-300 overflow-hidden flex flex-col h-[98vh] max-h-[98vh] statement-printable-container"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header - Pure White & Black */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-300 bg-white text-black print:hidden shrink-0">
          <div>
            <h2 className="text-sm sm:text-base font-black text-black">
              {isAr ? 'كشف الحساب والحركات وسجل الأقساط' : 'Transactions Ledger'}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white font-black text-xs flex items-center gap-1.5 shadow-2xs transition-all cursor-pointer"
              title={isAr ? 'طباعة كشف الحساب بحجم A4' : 'Print Statement A4'}
            >
              <Printer className="w-4 h-4" />
              <span>{isAr ? 'طباعة A4' : 'Print A4'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={isExportingExcel}
              className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white font-black text-xs flex items-center gap-1.5 shadow-2xs transition-all cursor-pointer"
              title={isAr ? 'تصدير الكشف كملف Excel أو مشاركته' : 'Export Excel / Share'}
            >
              {isExportingExcel ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>{isExportingExcel ? (isAr ? 'جاري...' : 'Exporting...') : 'Excel'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-black bg-slate-100 hover:bg-slate-200 border border-slate-300 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Toast Notification for Excel Export */}
        {toastMessage && (
          <div
            className={`px-3 py-1.5 text-xs font-bold flex items-center justify-between gap-2 transition-all print:hidden shrink-0 ${
              toastMessage.type === 'success'
                ? 'bg-emerald-600 text-white'
                : 'bg-rose-600 text-white'
            }`}
          >
            <div className="flex items-center gap-1.5">
              {toastMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{toastMessage.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              className="p-0.5 hover:bg-white/20 rounded cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Date Range, List Filter & Search Toolbar (White + Black Text) */}
        <div className="p-2.5 bg-slate-50 text-black border-b border-slate-300 print:hidden shrink-0 space-y-2">
          {/* Row 1: The 3 Filter Controls (List, From Date, To Date) strictly in 1 row */}
          <div className="grid grid-cols-3 gap-2 text-xs w-full">
            {/* 1. Multi-List Selector Dropdown */}
            <div className="relative w-full min-w-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsListDropdownOpen((prev) => !prev);
                }}
                className="flex items-center justify-between gap-1 bg-white px-2.5 py-2 rounded-xl border border-slate-300 shadow-2xs cursor-pointer hover:bg-slate-100 w-full"
              >
                <span className="font-black text-black text-[11px] sm:text-xs shrink-0">
                  {isAr ? 'القائمة:' : 'List:'}
                </span>
                <span className="font-bold text-black text-xs truncate min-w-0">
                  {getSelectedListsLabel()}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-black shrink-0" />
              </button>

              {isListDropdownOpen && (
                <>
                  <div
                    className="fixed inset-0 z-[60]"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsListDropdownOpen(false);
                    }}
                  />
                  <div
                    className="absolute top-full right-0 mt-1 z-[70] bg-white border border-slate-300 rounded-2xl shadow-2xl p-2 min-w-[200px] max-w-[260px] space-y-1 font-sans dir-rtl"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between pb-1 mb-1 border-b border-slate-200 px-1">
                      <span className="text-xs font-black text-black">
                        {isAr ? 'تحديد القوائم المتاحة' : 'Select Allowed Lists'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsListDropdownOpen(false)}
                        className="p-0.5 rounded-lg hover:bg-slate-100 text-black cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleListId('all')}
                      className={`flex items-center justify-between w-full px-2.5 py-1.5 rounded-xl text-xs text-right cursor-pointer transition-colors ${
                        selectedListIds.includes('all')
                          ? 'bg-blue-50 text-black font-black border border-blue-300'
                          : 'hover:bg-slate-100 text-black font-bold'
                      }`}
                    >
                      <span>{isAr ? 'جميع القوائم المتاحة' : 'All Allowed Lists'}</span>
                      {selectedListIds.includes('all') && <Check className="w-3.5 h-3.5 text-blue-700" />}
                    </button>

                    <div className="h-px bg-slate-200 my-1" />

                    <div className="max-h-48 overflow-y-auto space-y-0.5 no-scrollbar">
                      {availableCustomerLists.length === 0 ? (
                        <div className="p-2 text-center text-xs text-black font-bold">
                          {isAr ? 'لا توجد قوائم مخصصة' : 'No lists assigned'}
                        </div>
                      ) : (
                        availableCustomerLists.map((list) => {
                          const isSelected = !selectedListIds.includes('all') && selectedListIds.includes(list.id);
                          return (
                            <button
                              key={list.id}
                              type="button"
                              onClick={() => toggleListId(list.id)}
                              className={`flex items-center justify-between w-full px-2.5 py-1.5 rounded-xl text-xs text-right cursor-pointer transition-colors ${
                                isSelected
                                  ? 'bg-blue-50 text-black font-black border border-blue-300'
                                  : 'hover:bg-slate-100 text-black font-bold'
                              }`}
                            >
                              <span className="truncate">{list.name}</span>
                              {isSelected && <Check className="w-3.5 h-3.5 text-blue-700 shrink-0" />}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* 2. Date From */}
            <RtlDateField
              value={startDate}
              onChange={setStartDate}
              label={isAr ? 'من:' : 'From:'}
              iconClassName="text-emerald-700"
              isAr={isAr}
              title={isAr ? 'من تاريخ' : 'From Date'}
            />

            {/* 3. Date To */}
            <RtlDateField
              value={endDate}
              onChange={setEndDate}
              label={isAr ? 'إلى:' : 'To:'}
              iconClassName="text-teal-700"
              isAr={isAr}
              title={isAr ? 'إلى تاريخ' : 'To Date'}
            />
          </div>

          {/* Row 2: Search Box */}
          <div className="flex items-center gap-2 bg-white px-3 py-2 rounded-xl border border-slate-300 w-full">
            <Search className="w-4 h-4 text-black shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isAr ? 'بحث باسم الزبون...' : 'Search customer...'}
              className="w-full bg-transparent font-bold text-black focus:outline-none placeholder:text-slate-500 text-xs sm:text-sm"
            />
          </div>
        </div>

        {/* Ledger Data Table View */}
        <div className="p-2 sm:p-3 overflow-auto flex-1 font-sans w-full bg-white text-black">
          {/* Printable Header Info */}
          <div className="mb-3 hidden print:block text-center border-b-2 border-black pb-3">
            <h1 className="text-xl font-black text-black">{isAr ? 'كشف حركة الحسابات والأقساط' : 'Transaction Account Ledger'}</h1>
            <p className="text-xs text-black font-bold mt-1">
              {startDate || endDate ? `الفترة المحددة: من ${startDate || 'البداية'} إلى ${endDate || 'اليوم'}` : 'الكشف الشامل لجميع التواريخ'}
            </p>
            <div className="mt-2 text-xs grid grid-cols-3 gap-2 border border-black p-2 rounded-lg bg-white text-black">
              <div>مجموع المبيعات: <strong>{periodStats.periodSales.toLocaleString('en-US')} د.ع</strong></div>
              <div>مجموع المقبوضات: <strong>{periodStats.periodPayments.toLocaleString('en-US')} د.ع</strong></div>
              <div>الصافي المطلوب: <strong>{periodStats.netPeriodDue.toLocaleString('en-US')} د.ع</strong></div>
            </div>
          </div>

          {viewMode === 'transactions' && (
            /* 1. Transactions Ledger View */
            <div className="w-full max-h-[62vh] print:max-h-none overflow-auto print:overflow-visible relative rounded-xl border border-slate-400 bg-white">
              <table className="w-full text-right border-collapse border border-slate-400 bg-white text-black">
                <thead className="sticky top-0 z-30 shadow-xs">
                  <tr className="bg-slate-100 text-black font-black border-b-2 border-slate-400 text-xs sm:text-sm">
                    <th className="sticky top-0 z-30 bg-slate-100 text-black px-2 py-2 border border-slate-300 text-center">
                      {isAr ? 'التاريخ' : 'Date'}
                    </th>
                    <th className="sticky top-0 z-30 bg-slate-100 text-black px-2 py-2 border border-slate-300 text-right">
                      {isAr ? 'اسم الزبون' : 'Customer Name'}
                    </th>
                    <th className="sticky top-0 z-30 bg-slate-100 text-black px-2 py-2 border border-slate-300 text-center">
                      {isAr ? 'نوع الحركة' : 'Transaction Type'}
                    </th>
                    <th className="sticky top-0 z-30 bg-slate-100 text-black px-2 py-2 border border-slate-300 text-right">
                      {isAr ? 'الوصف والتفاصيل' : 'Description'}
                    </th>
                    <th className="sticky top-0 z-30 bg-slate-100 text-black px-2 py-2 border border-slate-300 text-center">
                      {isAr ? 'فاتورة (+)' : 'Invoice (+)'}
                    </th>
                    <th className="sticky top-0 z-30 bg-slate-100 text-black px-2 py-2 border border-slate-300 text-center">
                      {isAr ? 'تسديد (-)' : 'Payment (-)'}
                    </th>
                    <th className="sticky top-0 z-30 bg-slate-100 text-black px-2 py-2 border border-slate-300 text-center">
                      {isAr ? 'المندوب' : 'Rep'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-300 font-bold text-black bg-white text-xs sm:text-sm">
                  {dateFilteredTransactions.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-black font-bold text-sm">
                        {isAr ? 'لا توجد حركات مسجلة لهذا النطاق الزمني أو الفلتر' : 'No transactions recorded for this date range'}
                      </td>
                    </tr>
                  ) : (
                    dateFilteredTransactions.map((tx) => {
                      const isInvoice = tx.type === 'invoice';
                      const contract = tx.contractId
                        ? safeContracts.find((c) => c.id === tx.contractId)
                        : safeContracts.find((c) => Boolean(tx.customerName && c.customerName.trim().toLowerCase() === tx.customerName.trim().toLowerCase()));
                      const customerPhone = contract?.customerPhone;

                      return (
                        <tr key={tx.id} className="bg-white hover:bg-slate-50 transition-colors">
                          {/* 1. Date */}
                          <td className="px-2 py-1.5 border border-slate-300 text-center font-black dir-ltr text-black text-xs sm:text-sm">
                            {tx.date}
                          </td>

                          {/* 2. Customer Name */}
                          <td className="px-2 py-1.5 border border-slate-300 font-black text-black">
                            {customerPhone ? (
                              <a
                                href={`tel:${customerPhone}`}
                                title={isAr ? `اتصال بجهات الاتصال: ${customerPhone}` : `Dial: ${customerPhone}`}
                                className="text-black hover:underline font-black cursor-pointer text-right block w-full text-xs sm:text-sm"
                              >
                                <span className="truncate block">{tx.customerName}</span>
                                {contract && <ZeroBalanceCountdown contract={contract} isAr={isAr} />}
                              </a>
                            ) : (
                              <button
                                type="button"
                                onClick={() => contract && setHistoryModalContract(contract)}
                                className="text-black hover:underline font-black cursor-pointer text-right block w-full text-xs sm:text-sm"
                              >
                                <span className="truncate block">{tx.customerName}</span>
                                {contract && <ZeroBalanceCountdown contract={contract} isAr={isAr} />}
                              </button>
                            )}
                          </td>

                          {/* 3. Transaction Type Badge */}
                          <td className="px-2 py-1.5 border border-slate-300 text-center">
                            {isInvoice ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 border border-slate-300 text-black font-black text-xs">
                                <ArrowUpRight className="w-3 h-3 text-black print:hidden" />
                                {isAr ? 'فاتورة / بيع' : 'Invoice'}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 border border-slate-300 text-black font-black text-xs">
                                <ArrowDownLeft className="w-3 h-3 text-black print:hidden" />
                                {isAr ? 'تسديد / قبض' : 'Payment'}
                              </span>
                            )}
                          </td>

                          {/* 4. Description */}
                          <td className="px-2 py-1.5 border border-slate-300 text-right text-black font-bold text-xs sm:text-sm">
                            {tx.description}
                          </td>

                          {/* 5. Invoice Amount (+ Sales) */}
                          <td className="px-2 py-1.5 border border-slate-300 text-center font-black dir-ltr text-black text-xs sm:text-sm">
                            {isInvoice ? (tx.amount || 0).toLocaleString('en-US') : '—'}
                          </td>

                          {/* 6. Payment Amount (- Collections) */}
                          <td className="px-2 py-1.5 border border-slate-300 text-center font-black dir-ltr text-black text-xs sm:text-sm">
                            {!isInvoice ? (tx.amount || 0).toLocaleString('en-US') : '—'}
                          </td>

                          {/* 7. Representative */}
                          <td className="px-2 py-1.5 border border-slate-300 text-center text-black font-bold text-xs sm:text-sm">
                            {tx.repName || '—'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>

                {dateFilteredTransactions.length > 0 && (
                  <tfoot className="sticky bottom-0 z-20 bg-slate-100 font-black text-black border-t-2 border-black shadow-md">
                    <tr>
                      <td colSpan={4} className="sticky bottom-0 z-20 bg-slate-100 px-2 py-1.5 border border-slate-300 text-right font-black text-black text-xs sm:text-sm">
                        {isAr ? 'المجموع للفترة المحددة' : 'Period Totals'}
                      </td>
                      <td className="sticky bottom-0 z-20 bg-slate-100 px-2 py-1.5 border border-slate-300 text-center font-black dir-ltr text-black text-xs sm:text-sm">
                        {periodStats.periodSales.toLocaleString('en-US')}
                      </td>
                      <td className="sticky bottom-0 z-20 bg-slate-100 px-2 py-1.5 border border-slate-300 text-center font-black dir-ltr text-black text-xs sm:text-sm">
                        {periodStats.periodPayments.toLocaleString('en-US')}
                      </td>
                      <td className="sticky bottom-0 z-20 bg-slate-100 px-2 py-1.5 border border-slate-300 text-center font-black text-black text-xs sm:text-sm">
                        {isAr ? `الصافي: ${periodStats.netPeriodDue.toLocaleString('en-US')}` : `Net: ${periodStats.netPeriodDue.toLocaleString('en-US')}`}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}

          {viewMode === 'customer_summaries' && (
            /* 2. Customer Summaries View */
            <div className="w-full max-h-[62vh] print:max-h-none overflow-auto print:overflow-visible relative rounded-xl border border-slate-400 bg-white">
              <table className="w-full text-right border-collapse border border-slate-400 bg-white text-black">
                <thead className="sticky top-0 z-30 shadow-xs">
                  <tr className="bg-slate-100 text-black font-black border-b-2 border-slate-400 text-xs sm:text-sm">
                    <th className="sticky top-0 z-20 bg-slate-100 text-black px-2 py-2 border border-slate-300 text-right">
                      {isAr ? 'اسم العميل' : 'Customer Name'}
                    </th>
                    <th className="sticky top-0 z-20 bg-slate-100 text-black px-2 py-2 border border-slate-300 text-right">
                      {isAr ? 'المادة / السلعة' : 'Item'}
                    </th>
                    <th className="sticky top-0 z-20 bg-slate-100 text-black px-2 py-2 border border-slate-300 text-center">
                      {isAr ? 'مبيعات الفترة' : 'Period Sales'}
                    </th>
                    <th className="sticky top-0 z-20 bg-slate-100 text-black px-2 py-2 border border-slate-300 text-center">
                      {isAr ? 'مقبوضات الفترة' : 'Period Payments'}
                    </th>
                    <th className="sticky top-0 z-20 bg-slate-100 text-black px-2 py-2 border border-slate-300 text-center">
                      {isAr ? 'الصافي للفترة' : 'Net Period'}
                    </th>
                    <th className="sticky top-0 z-20 bg-slate-100 text-black px-2 py-2 border border-slate-300 text-center">
                      {isAr ? 'المتبقي الكلي' : 'Total Outstanding'}
                    </th>
                    <th className="sticky top-0 z-20 bg-slate-100 text-black px-2 py-2 border border-slate-300 text-center print:hidden">
                      {isAr ? 'السجل التفصيلي' : 'Detail'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-300 font-bold text-black bg-white text-xs sm:text-sm">
                  {customerSummaries.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-black font-bold text-sm">
                        {isAr ? 'لا يوجد زبائن مطبقون لهذا الفلتر' : 'No matching customers found'}
                      </td>
                    </tr>
                  ) : (
                    customerSummaries.map(({ contract, sales, payments, net, totalRemaining, txCount }) => (
                      <tr key={contract.id} className="bg-white hover:bg-slate-50 transition-colors">
                        <td className="px-2 py-1.5 border border-slate-300 font-black text-black">
                          {contract.customerPhone ? (
                            <a
                              href={`tel:${contract.customerPhone}`}
                              title={isAr ? `اتصال بجهات الاتصال: ${contract.customerPhone}` : `Dial: ${contract.customerPhone}`}
                              className="text-black hover:underline font-black text-right block w-full cursor-pointer text-xs sm:text-sm"
                            >
                              <span className="truncate block">{contract.customerName}</span>
                              <ZeroBalanceCountdown contract={contract} isAr={isAr} />
                            </a>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setHistoryModalContract(contract)}
                              className="text-black hover:underline font-black text-right block w-full cursor-pointer text-xs sm:text-sm"
                            >
                              <span className="truncate block">{contract.customerName}</span>
                              <ZeroBalanceCountdown contract={contract} isAr={isAr} />
                            </button>
                          )}
                        </td>

                        <td className="px-2 py-1.5 border border-slate-300 text-right text-black font-bold text-xs sm:text-sm">
                          {contract.itemName || '—'}
                        </td>

                        <td className="px-2 py-1.5 border border-slate-300 text-center font-black dir-ltr text-black text-xs sm:text-sm">
                          {sales.toLocaleString('en-US')}
                        </td>

                        <td className="px-2 py-1.5 border border-slate-300 text-center font-black dir-ltr text-black text-xs sm:text-sm">
                          {payments.toLocaleString('en-US')}
                        </td>

                        <td className="px-2 py-1.5 border border-slate-300 text-center font-black dir-ltr text-black text-xs sm:text-sm">
                          {net.toLocaleString('en-US')}
                        </td>

                        <td className="px-2 py-1.5 border border-slate-300 text-center font-black dir-ltr text-black text-xs sm:text-sm">
                          {totalRemaining.toLocaleString('en-US')}
                        </td>

                        <td className="px-2 py-1.5 border border-slate-300 text-center print:hidden">
                          <button
                            type="button"
                            onClick={() => setHistoryModalContract(contract)}
                            className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black font-black text-xs cursor-pointer"
                          >
                            {isAr ? 'عرض الدفعات' : 'View'} ({txCount})
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {customerSummaries.length > 0 && (
                  <tfoot className="sticky bottom-0 z-20 bg-slate-100 font-black text-black border-t-2 border-black shadow-md">
                    <tr>
                      <td colSpan={2} className="sticky bottom-0 z-20 bg-slate-100 px-2 py-1.5 border border-slate-300 text-right font-black text-black text-xs sm:text-sm">
                        {isAr ? 'المجموع الكلي للمجموعة' : 'Grand Totals'}
                      </td>
                      <td className="sticky bottom-0 z-20 bg-slate-100 px-2 py-1.5 border border-slate-300 text-center font-black dir-ltr text-black text-xs sm:text-sm">
                        {customerSummaries.reduce((s, c) => s + c.sales, 0).toLocaleString('en-US')}
                      </td>
                      <td className="sticky bottom-0 z-20 bg-slate-100 px-2 py-1.5 border border-slate-300 text-center font-black dir-ltr text-black text-xs sm:text-sm">
                        {customerSummaries.reduce((s, c) => s + c.payments, 0).toLocaleString('en-US')}
                      </td>
                      <td className="sticky bottom-0 z-20 bg-slate-100 px-2 py-1.5 border border-slate-300 text-center font-black dir-ltr text-black text-xs sm:text-sm">
                        {customerSummaries.reduce((s, c) => s + c.net, 0).toLocaleString('en-US')}
                      </td>
                      <td className="sticky bottom-0 z-20 bg-slate-100 px-2 py-1.5 border border-slate-300 text-center font-black dir-ltr text-black text-xs sm:text-sm">
                        {customerSummaries.reduce((s, c) => s + c.totalRemaining, 0).toLocaleString('en-US')}
                      </td>
                      <td className="sticky bottom-0 z-20 bg-slate-100 px-2 py-1.5 border border-slate-300 text-center text-black print:hidden">
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}

          {viewMode === 'matrix' && (
            /* 3. Daily Installment Matrix View */
            <div className="w-full max-h-[62vh] print:max-h-none overflow-auto print:overflow-visible relative rounded-xl border border-slate-400 bg-white">
              <table className="w-full text-right border-collapse border border-slate-400 bg-white text-black">
                <thead className="sticky top-0 z-30 shadow-xs">
                  <tr className="bg-slate-100 text-black font-black border-b-2 border-slate-400 text-xs sm:text-sm">
                    <th className="sticky top-0 right-0 z-30 bg-slate-100 text-black px-2 py-2 border border-slate-300 text-right whitespace-nowrap shadow-sm min-w-[110px] sm:min-w-[140px]">
                      {isAr ? 'اسم العميل' : 'Customer Name'}
                    </th>
                    <th className="sticky top-0 z-20 bg-slate-100 text-black px-1.5 py-2 border border-slate-300 text-center whitespace-nowrap">
                      {isAr ? 'القسط' : 'Rate'}
                    </th>
                    <th className="sticky top-0 z-20 bg-slate-100 text-black px-1.5 py-2 border border-slate-300 text-center whitespace-nowrap">
                      {isAr ? 'الواصل' : 'Paid'}
                    </th>
                    <th className="sticky top-0 z-20 bg-slate-100 text-black px-1.5 py-2 border border-slate-300 text-center whitespace-nowrap">
                      {isAr ? 'الباقي' : 'Balance'}
                    </th>
                    {availableDates.map((dateStr) => (
                      <th
                        key={dateStr}
                        className="sticky top-0 z-20 bg-slate-100 text-black px-1.5 py-2 border border-slate-300 text-center dir-ltr text-xs sm:text-sm whitespace-nowrap"
                      >
                        {dateStr}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-300 font-black text-black bg-white text-xs sm:text-sm">
                  {filteredContracts.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4 + availableDates.length}
                        className="p-6 text-center text-black font-bold text-sm"
                      >
                        {isAr ? 'لا يوجد زبائن مطبقون لهذا الفلتر' : 'No matching customers found'}
                      </td>
                    </tr>
                  ) : (
                    filteredContracts.map((c) => {
                      const custPayments = paymentMatrix[c.id] || {};
                      const netFinanced = c.totalPrice - c.advancePayment;
                      const totalPaid = c.totalPaid || 0;
                      const remaining = Math.max(0, netFinanced - totalPaid);

                      return (
                        <tr key={c.id} className="bg-white hover:bg-slate-50 transition-colors">
                          <td className="sticky right-0 z-10 bg-white px-2 py-1.5 border border-slate-300 font-black text-black shadow-sm min-w-[110px] sm:min-w-[140px]">
                            {c.customerPhone ? (
                              <a
                                href={`tel:${c.customerPhone}`}
                                title={isAr ? `اتصال بجهات الاتصال: ${c.customerPhone}` : `Dial: ${c.customerPhone}`}
                                className="text-black hover:underline cursor-pointer text-xs sm:text-sm font-black text-right block w-full"
                              >
                                <span className="truncate block">{c.customerName}</span>
                                <ZeroBalanceCountdown contract={c} isAr={isAr} />
                              </a>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setHistoryModalContract(c)}
                                className="text-black hover:underline cursor-pointer text-xs sm:text-sm font-black text-right block w-full"
                              >
                                <span className="truncate block">{c.customerName}</span>
                                <ZeroBalanceCountdown contract={c} isAr={isAr} />
                              </button>
                            )}
                          </td>

                          <td className="px-1.5 py-1.5 border border-slate-300 text-center text-black font-black dir-ltr text-xs sm:text-sm whitespace-nowrap">
                            {(c.dailyInstallment || 0).toLocaleString('en-US')}
                          </td>

                          <td className="px-1.5 py-1.5 border border-slate-300 text-center text-black font-black dir-ltr text-xs sm:text-sm whitespace-nowrap">
                            {totalPaid.toLocaleString('en-US')}
                          </td>

                          <td className="px-1.5 py-1.5 border border-slate-300 text-center text-black font-black dir-ltr text-xs sm:text-sm whitespace-nowrap">
                            {remaining.toLocaleString('en-US')}
                          </td>

                          {availableDates.map((dateStr) => {
                            const paidOnDate = custPayments[dateStr] || 0;
                            return (
                              <td
                                key={dateStr}
                                className={`px-1.5 py-1.5 border border-slate-300 text-center font-black dir-ltr text-xs sm:text-sm whitespace-nowrap text-black ${
                                  paidOnDate > 0 ? 'bg-slate-50' : 'bg-white'
                                }`}
                              >
                                {paidOnDate > 0 ? paidOnDate.toLocaleString('en-US') : '0'}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {filteredContracts.length > 0 && (
                  <tfoot className="sticky bottom-0 z-20 bg-slate-100 font-black text-black border-t-2 border-black shadow-md">
                    <tr>
                      <td className="sticky bottom-0 right-0 z-30 bg-slate-100 px-2 py-1.5 border border-slate-300 text-right font-black text-black text-xs sm:text-sm shadow-sm min-w-[110px] sm:min-w-[140px]">
                        {isAr ? 'الإجمالي' : 'Total'}
                      </td>
                      <td className="sticky bottom-0 z-20 bg-slate-100 px-1.5 py-1.5 border border-slate-300 text-center font-black dir-ltr text-black text-xs sm:text-sm whitespace-nowrap">
                        {filteredContracts
                          .reduce((sum, c) => sum + (c.dailyInstallment || 0), 0)
                          .toLocaleString('en-US')}
                      </td>
                      <td className="sticky bottom-0 z-20 bg-slate-100 px-1.5 py-1.5 border border-slate-300 text-center font-black dir-ltr text-black text-xs sm:text-sm whitespace-nowrap">
                        {filteredContracts
                          .reduce((sum, c) => sum + (c.totalPaid || 0), 0)
                          .toLocaleString('en-US')}
                      </td>
                      <td className="sticky bottom-0 z-20 bg-slate-100 px-1.5 py-1.5 border border-slate-300 text-center font-black dir-ltr text-black text-xs sm:text-sm whitespace-nowrap">
                        {filteredContracts
                          .reduce((sum, c) => sum + Math.max(0, (c.totalPrice - c.advancePayment) - (c.totalPaid || 0)), 0)
                          .toLocaleString('en-US')}
                      </td>
                      {availableDates.map((dateStr) => {
                        const daySum = filteredContracts.reduce((sum, c) => {
                          const custPayments = paymentMatrix[c.id] || {};
                          return sum + (custPayments[dateStr] || 0);
                        }, 0);
                        return (
                          <td
                            key={`sum-${dateStr}`}
                            className="sticky bottom-0 z-20 px-1.5 py-1.5 border border-slate-300 text-center font-black dir-ltr text-xs sm:text-sm whitespace-nowrap bg-slate-100 text-black"
                          >
                            {daySum > 0 ? daySum.toLocaleString('en-US') : '0'}
                          </td>
                        );
                      })}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-3 bg-slate-50 border-t border-slate-300 flex justify-between items-center text-xs sm:text-sm font-black text-black print:hidden">
          <span>
            {isAr
              ? `عدد الحركات بالفترة: ${dateFilteredTransactions.length} | عدد الزبائن: ${filteredContracts.length}`
              : `Transactions: ${dateFilteredTransactions.length} | Customers: ${filteredContracts.length}`}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-black font-black transition-all cursor-pointer"
          >
            {isAr ? 'إغلاق' : 'Close'}
          </button>
        </div>
      </div>

      {/* Customer Payment History Detail Modal */}
      {historyModalContract && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-3 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-150 dir-rtl">
          <div
            ref={subHistoryContainerRef}
            className="bg-white text-black rounded-3xl w-full max-w-2xl shadow-2xl border border-slate-300 overflow-hidden flex flex-col max-h-[85vh]"
          >
            <div className="flex items-center justify-between p-4 border-b border-slate-300 bg-white text-black shrink-0 print:hidden">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-slate-100 border border-slate-300 text-black">
                  <Calendar className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-black flex items-center gap-1.5 flex-wrap">
                    <span>{isAr ? `سجل دفعات العميل: ${historyModalContract.customerName}` : `Payment History: ${historyModalContract.customerName}`}</span>
                  </h3>
                  <p className="text-xs font-bold text-black">
                    {isAr ? `المادة: ${historyModalContract.itemName || '—'}` : `Item: ${historyModalContract.itemName || '—'}`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => triggerA4PagePrint(subHistoryContainerRef.current)}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white font-black text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>{isAr ? 'طباعة A4' : 'Print A4'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryModalContract(null)}
                  className="p-2 rounded-xl text-black bg-slate-100 hover:bg-slate-200 border border-slate-300 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-4 overflow-auto print:overflow-visible flex-1 text-xs sm:text-sm bg-white text-black">
              <div className="hidden print:block text-center border-b-2 border-black pb-2 mb-3">
                <h2 className="text-lg font-black text-black">
                  {isAr ? `سجل دفعات العميل: ${historyModalContract.customerName}` : `Payment History: ${historyModalContract.customerName}`}
                </h2>
                <p className="text-xs font-bold text-black mt-0.5">
                  {isAr ? `المادة: ${historyModalContract.itemName || '—'}` : `Item: ${historyModalContract.itemName || '—'}`}
                </p>
              </div>

              {loadingSubCol ? (
                <div className="py-12 text-center text-black font-bold">
                  {isAr ? 'جاري تحميل حركة الحساب من قاعدة البيانات...' : 'Loading transactions...'}
                </div>
              ) : (() => {
                const txList = subColResult ? subColResult.transactions : [];

                if (txList.length === 0) {
                  return (
                    <div className="py-12 text-center text-black font-bold">
                      {isAr ? 'لا توجد حركات تسديد أو مبيعات مسجلة في هذه الفترة' : 'No recorded transactions in this date range'}
                    </div>
                  );
                }

                return (
                  <table className="w-full text-right border-collapse border border-slate-400 bg-white text-black">
                    <thead>
                      <tr className="bg-slate-100 text-black font-black border-b-2 border-slate-400 text-xs sm:text-sm">
                        <th className="p-2 border border-slate-300 text-center w-12">#</th>
                        <th className="p-2 border border-slate-300 text-center">{isAr ? 'التاريخ' : 'Date'}</th>
                        <th className="p-2 border border-slate-300 text-center">{isAr ? 'نوع الحركة' : 'Type'}</th>
                        <th className="p-2 border border-slate-300 text-center">{isAr ? 'المبلغ' : 'Amount'}</th>
                        <th className="p-2 border border-slate-300 text-right">{isAr ? 'التفاصيل والوصف' : 'Description'}</th>
                        <th className="p-2 border border-slate-300 text-center">{isAr ? 'المندوب' : 'Rep'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-300 font-bold text-black bg-white text-xs sm:text-sm">
                      {txList.map((tx, idx) => (
                        <tr key={tx.id || idx} className="bg-white hover:bg-slate-50">
                          <td className="p-2 border border-slate-300 text-center font-black text-black">
                            {idx + 1}
                          </td>
                          <td className="p-2 border border-slate-300 text-center dir-ltr text-black font-black">
                            {tx.date}
                          </td>
                          <td className="p-2 border border-slate-300 text-center text-black">
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-300 text-black font-black text-xs">
                              {tx.type === 'invoice' ? (isAr ? 'فاتورة بيع' : 'Invoice') : (isAr ? 'تسديد قسط' : 'Payment')}
                            </span>
                          </td>
                          <td className="p-2 border border-slate-300 text-center dir-ltr font-black text-black">
                            {tx.amount.toLocaleString('en-US')}
                          </td>
                          <td className="p-2 border border-slate-300 text-right text-black font-bold">
                            {tx.description || '—'}
                          </td>
                          <td className="p-2 border border-slate-300 text-center text-black font-bold">
                            {tx.repName || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                );
              })()}
            </div>

            <div className="px-3 sm:px-4 py-2.5 bg-slate-50 border-t border-slate-300 flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 flex-1">
                <div className="flex items-center justify-between gap-1.5 bg-white px-2.5 py-1.5 rounded-xl border border-slate-300">
                  <span className="text-xs text-black font-black truncate">{isAr ? 'مبيعات الفترة:' : 'Sales:'}</span>
                  <span className="font-black text-black dir-ltr tabular-nums">
                    {(subColResult ? subColResult.totalSales : historyModalContract.totalPrice || 0).toLocaleString('en-US')}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-1.5 bg-white px-2.5 py-1.5 rounded-xl border border-slate-300">
                  <span className="text-xs text-black font-black truncate">{isAr ? 'تسديدات الفترة:' : 'Paid:'}</span>
                  <span className="font-black text-black dir-ltr tabular-nums">
                    {(subColResult ? subColResult.totalPayments : historyModalContract.totalPaid || 0).toLocaleString('en-US')}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-1.5 bg-white px-2.5 py-1.5 rounded-xl border border-slate-300">
                  <span className="text-xs text-black font-black truncate">{isAr ? 'المتبقي:' : 'Remaining:'}</span>
                  <span className="font-black text-black dir-ltr tabular-nums">
                    {(subColResult
                      ? subColResult.remaining
                      : Math.max(0, historyModalContract.totalPrice - historyModalContract.advancePayment - (historyModalContract.totalPaid || 0))
                    ).toLocaleString('en-US')}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-1.5 bg-white px-2.5 py-1.5 rounded-xl border border-slate-300">
                  <span className="text-xs text-black font-black truncate">{isAr ? 'الحركات:' : 'Txs:'}</span>
                  <span className="font-black text-black tabular-nums">
                    {subColResult ? subColResult.transactions.length : safePayments.filter((p) => p && p.contractId === historyModalContract.id).length}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHistoryModalContract(null)}
                className="px-4 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-black font-black transition-all cursor-pointer text-xs shrink-0 print:hidden"
              >
                {isAr ? 'إغلاق' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
