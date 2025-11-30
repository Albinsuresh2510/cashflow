import { Shift, Transaction, LedgerEntry, LedgerAccount, TransactionType, PaymentMethod } from '../types';

const KEYS = {
  SHIFTS: 'cfm_shifts',
  TRANSACTIONS: 'cfm_transactions',
  LEDGER: 'cfm_ledger',
  CURRENT_SHIFT: 'cfm_current_shift_id',
  INVOICE_COUNTER: 'cfm_invoice_counter'
};

// Helper to generate IDs
const generateId = () => Math.random().toString(36).substring(2, 9);

export const StorageService = {
  // --- Shifts ---
  getCurrentShiftId: (): string | null => {
    return localStorage.getItem(KEYS.CURRENT_SHIFT);
  },

  getShift: (id: string): Shift | undefined => {
    try {
      const shifts = JSON.parse(localStorage.getItem(KEYS.SHIFTS) || '[]');
      return shifts.find((s: Shift) => s.id === id);
    } catch (e) {
      console.error("Error reading shift", e);
      return undefined;
    }
  },

  getAllShifts: (): Shift[] => {
    try {
      return JSON.parse(localStorage.getItem(KEYS.SHIFTS) || '[]');
    } catch (e) {
      return [];
    }
  },

  openShift: (cashierName: string, openingBalance: number): Shift => {
    const newShift: Shift = {
      id: generateId(),
      cashierName,
      startTime: Date.now(),
      openingBalance,
      expectedCashBalance: openingBalance,
      status: 'OPEN',
    };
    
    const shifts = StorageService.getAllShifts();
    shifts.push(newShift);
    localStorage.setItem(KEYS.SHIFTS, JSON.stringify(shifts));
    localStorage.setItem(KEYS.CURRENT_SHIFT, newShift.id);

    // Initial Ledger Entry: Debit Cash Drawer, Credit Capital
    StorageService.addLedgerEntry({
      id: generateId(),
      transactionId: 'INIT-' + newShift.id,
      timestamp: Date.now(),
      account: LedgerAccount.CASH_DRAWER,
      debit: openingBalance,
      credit: 0,
      description: `Opening Balance Shift ${newShift.id}`
    });
    StorageService.addLedgerEntry({
      id: generateId(),
      transactionId: 'INIT-' + newShift.id,
      timestamp: Date.now(),
      account: LedgerAccount.CAPITAL,
      debit: 0,
      credit: openingBalance,
      description: `Opening Capital Shift ${newShift.id}`
    });

    return newShift;
  },

  closeShift: (shiftId: string, actualCash: number, notes: string): Shift | null => {
    const shifts = StorageService.getAllShifts();
    const index = shifts.findIndex(s => s.id === shiftId);
    if (index === -1) return null;

    shifts[index].endTime = Date.now();
    shifts[index].status = 'CLOSED';
    shifts[index].actualCashBalance = actualCash;
    shifts[index].notes = notes;

    localStorage.setItem(KEYS.SHIFTS, JSON.stringify(shifts));
    localStorage.removeItem(KEYS.CURRENT_SHIFT);
    return shifts[index];
  },

  updateShiftExpectation: (shiftId: string, cashDelta: number) => {
    const shifts = StorageService.getAllShifts();
    const index = shifts.findIndex(s => s.id === shiftId);
    if (index !== -1) {
      shifts[index].expectedCashBalance += cashDelta;
      localStorage.setItem(KEYS.SHIFTS, JSON.stringify(shifts));
    }
  },

  // --- Invoice Numbering ---
  getNextInvoiceNumber: (): string => {
    const current = parseInt(localStorage.getItem(KEYS.INVOICE_COUNTER) || '0');
    const next = current + 1;
    localStorage.setItem(KEYS.INVOICE_COUNTER, next.toString());
    return `INV-${next.toString().padStart(4, '0')}`;
  },

  // --- Transactions ---
  addTransaction: (txn: Transaction) => {
    try {
      // Force sync false initially
      const txnWithSync = { ...txn, synced: false };
      
      const txns = StorageService.getTransactions();
      txns.push(txnWithSync);
      localStorage.setItem(KEYS.TRANSACTIONS, JSON.stringify(txns));

      // Update Shift Expected Balance if Cash involved
      let cashChange = 0;
      if (txn.method === PaymentMethod.CASH) {
        // Sales increase cash, Expenses reduce cash. Capital increases cash.
        if (txn.type === TransactionType.SALE || txn.type === TransactionType.CAPITAL) {
             cashChange = txn.amount;
        } else if (txn.type === TransactionType.EXPENSE) {
             cashChange = -txn.amount;
        }
      } else if (txn.method === PaymentMethod.SPLIT && txn.splitDetails) {
         // Only the cash portion affects the drawer
         if (txn.type === TransactionType.SALE) {
            cashChange = txn.splitDetails.cashAmount;
         }
      }
      
      StorageService.updateShiftExpectation(txn.shiftId, cashChange);
      StorageService.postToLedger(txn);
    } catch (error) {
      console.error("Failed to add transaction", error);
      throw new Error("Could not save transaction.");
    }
  },

  updateTransaction: (updatedTxn: Transaction) => {
    try {
      const txns = StorageService.getTransactions();
      const index = txns.findIndex(t => t.id === updatedTxn.id);
      if (index === -1) throw new Error("Transaction not found");

      const oldTxn = txns[index];

      // 1. Calculate Shift Balance Correction
      const getCashImpact = (t: Transaction) => {
        let impact = 0;
        if (t.method === PaymentMethod.CASH) {
           impact = t.amount;
        } else if (t.method === PaymentMethod.SPLIT && t.splitDetails) {
           impact = t.splitDetails.cashAmount;
        }
        
        // Direction
        if (t.type === TransactionType.EXPENSE) return -impact;
        // SALE and CAPITAL (Cash In) are positive
        return impact; 
      };

      const oldImpact = getCashImpact(oldTxn);
      const newImpact = getCashImpact(updatedTxn);
      const delta = newImpact - oldImpact;

      if (delta !== 0) {
        StorageService.updateShiftExpectation(updatedTxn.shiftId, delta);
      }

      // 2. Update Transaction List
      updatedTxn.synced = false; 
      txns[index] = updatedTxn;
      localStorage.setItem(KEYS.TRANSACTIONS, JSON.stringify(txns));

      // 3. Fix Ledger
      let ledger = StorageService.getLedger();
      ledger = ledger.filter(e => e.transactionId !== updatedTxn.id);
      localStorage.setItem(KEYS.LEDGER, JSON.stringify(ledger));
      
      StorageService.postToLedger(updatedTxn);

    } catch (e) {
      console.error("Update failed", e);
      throw e;
    }
  },

  deleteTransaction: (id: string) => {
    try {
      const txns = StorageService.getTransactions();
      const index = txns.findIndex(t => t.id === id);
      if (index === -1) return;
      
      const txn = txns[index];

      // 1. Revert Shift Impact
      // We essentially do the opposite of what addTransaction did
      let cashChange = 0;
      if (txn.method === PaymentMethod.CASH) {
          if (txn.type === TransactionType.SALE || txn.type === TransactionType.CAPITAL) {
              cashChange = -txn.amount; // Remove the cash we added
          } else if (txn.type === TransactionType.EXPENSE) {
              cashChange = txn.amount; // Add back the cash we spent
          }
      } else if (txn.method === PaymentMethod.SPLIT && txn.splitDetails) {
          if (txn.type === TransactionType.SALE) {
              cashChange = -txn.splitDetails.cashAmount;
          }
      }

      if (cashChange !== 0) {
          StorageService.updateShiftExpectation(txn.shiftId, cashChange);
      }

      // 2. Remove from Transactions
      const newTxns = txns.filter(t => t.id !== id);
      localStorage.setItem(KEYS.TRANSACTIONS, JSON.stringify(newTxns));

      // 3. Remove from Ledger
      let ledger = StorageService.getLedger();
      ledger = ledger.filter(e => e.transactionId !== id);
      localStorage.setItem(KEYS.LEDGER, JSON.stringify(ledger));

    } catch (e) {
      console.error("Delete failed", e);
      throw e;
    }
  },

  getTransactions: (shiftId?: string): Transaction[] => {
    try {
      const all = JSON.parse(localStorage.getItem(KEYS.TRANSACTIONS) || '[]');
      if (shiftId) {
        return all.filter((t: Transaction) => t.shiftId === shiftId).reverse();
      }
      return all.reverse();
    } catch (e) {
      return [];
    }
  },

  // --- Sync Logic ---
  getUnsyncedTransactions: (): Transaction[] => {
    const all = StorageService.getTransactions();
    return all.filter(t => t.synced !== true);
  },

  markTransactionsAsSynced: (ids: string[]) => {
    const all = JSON.parse(localStorage.getItem(KEYS.TRANSACTIONS) || '[]');
    const updated = all.map((t: Transaction) => {
      if (ids.includes(t.id)) {
        return { ...t, synced: true };
      }
      return t;
    });
    localStorage.setItem(KEYS.TRANSACTIONS, JSON.stringify(updated));
  },

  // --- Advanced Search & Export ---
  searchTransactions: (filters: { 
    startDate?: string, 
    endDate?: string, 
    searchQuery?: string,
    minAmount?: number,
    type?: TransactionType,
    method?: PaymentMethod
  }): Transaction[] => {
    let results = StorageService.getTransactions();

    if (filters.startDate) {
        const start = new Date(filters.startDate);
        start.setHours(0,0,0,0);
        results = results.filter(t => t.timestamp >= start.getTime());
    }
    if (filters.endDate) {
        const end = new Date(filters.endDate);
        end.setHours(23,59,59,999);
        results = results.filter(t => t.timestamp <= end.getTime());
    }
    if (filters.minAmount) {
      results = results.filter(t => t.amount >= filters.minAmount!);
    }
    if (filters.type) {
      results = results.filter(t => t.type === filters.type);
    }
    if (filters.method) {
      results = results.filter(t => t.method === filters.method);
    }
    if (filters.searchQuery) {
      const lowerQ = filters.searchQuery.toLowerCase();
      results = results.filter(t => 
        (t.description || '').toLowerCase().includes(lowerQ) || 
        (t.category || '').toLowerCase().includes(lowerQ) ||
        t.method.toLowerCase().includes(lowerQ) ||
        (t.externalInvoiceId || '').toLowerCase().includes(lowerQ) ||
        t.id.toLowerCase().includes(lowerQ) ||
        (t.paymentReference || '').toLowerCase().includes(lowerQ)
      );
    }
    return results;
  },

  exportToCSV: (transactions: Transaction[]) => {
    const headers = [
      "Invoice ID", "Date", "Time", "Description", "Type", 
      "Category", "Method", "Payment Ref", "Total Amount", 
      "Cash In", "Bank In", "Capital In", "Expense Out", "Sync Status"
    ];
    
    const rows = transactions.map(t => {
      const date = new Date(t.timestamp);
      
      let cashIn = 0;
      let bankIn = 0;
      let capitalIn = 0;
      let expenseOut = 0;

      if (t.type === TransactionType.SALE) {
          if (t.method === PaymentMethod.CASH) cashIn = t.amount;
          else if (t.method === PaymentMethod.CARD || t.method === PaymentMethod.UPI) bankIn = t.amount;
          else if (t.method === PaymentMethod.SPLIT && t.splitDetails) {
              cashIn = t.splitDetails.cashAmount;
              bankIn = t.splitDetails.digitalAmount;
          }
      } else if (t.type === TransactionType.CAPITAL) {
          capitalIn = t.amount;
          if (t.method === PaymentMethod.CASH) cashIn = t.amount; 
          else bankIn = t.amount;
      } else if (t.type === TransactionType.EXPENSE) {
          expenseOut = t.amount;
      }

      return [
        t.externalInvoiceId || t.id,
        date.toLocaleDateString(),
        date.toLocaleTimeString(),
        `"${(t.description || '').replace(/"/g, '""')}"`,
        t.type,
        t.category || '',
        t.method,
        t.paymentReference || '',
        t.amount.toFixed(2),
        cashIn.toFixed(2),
        bankIn.toFixed(2),
        capitalIn.toFixed(2),
        expenseOut.toFixed(2),
        t.synced ? "Synced" : "Pending"
      ].join(",");
    });

    const csvContent = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `CFM_Export_${new Date().toISOString().slice(0,10)}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  },

  clearAllData: () => {
    localStorage.removeItem(KEYS.SHIFTS);
    localStorage.removeItem(KEYS.TRANSACTIONS);
    localStorage.removeItem(KEYS.LEDGER);
    localStorage.removeItem(KEYS.CURRENT_SHIFT);
    localStorage.removeItem(KEYS.INVOICE_COUNTER);
    window.location.reload();
  },

  // --- Reports Data ---
  getReportData: () => {
      const txns = StorageService.getTransactions();
      const shifts = StorageService.getAllShifts();
      
      let totalSales = 0;
      let totalExpenses = 0;
      let cashSales = 0;
      let digitalSales = 0;
      
      txns.forEach(t => {
          if (t.type === TransactionType.SALE) {
              totalSales += t.amount;
              if (t.method === PaymentMethod.CASH) cashSales += t.amount;
              else if (t.method === PaymentMethod.CARD || t.method === PaymentMethod.UPI) digitalSales += t.amount;
              else if (t.method === PaymentMethod.SPLIT && t.splitDetails) {
                  cashSales += t.splitDetails.cashAmount;
                  digitalSales += t.splitDetails.digitalAmount;
              }
          } else if (t.type === TransactionType.EXPENSE) {
              totalExpenses += t.amount;
          }
      });

      const discrepancies = shifts
        .filter(s => s.status === 'CLOSED' && s.actualCashBalance !== undefined)
        .map(s => ({
            date: new Date(s.endTime || s.startTime).toLocaleDateString(),
            cashier: s.cashierName,
            expected: s.expectedCashBalance,
            actual: s.actualCashBalance || 0,
            diff: (s.actualCashBalance || 0) - s.expectedCashBalance
        }));

      return {
          totalSales,
          totalExpenses,
          cashSales,
          digitalSales,
          discrepancies
      };
  },

  // --- Ledger ---
  postToLedger: (txn: Transaction) => {
    const now = Date.now();
    const entries: LedgerEntry[] = [];
    const tId = txn.id;
    const desc = txn.description || 'Transaction';

    if (txn.type === TransactionType.SALE) {
      entries.push({
        id: generateId(), transactionId: tId, timestamp: now,
        account: LedgerAccount.SALES_REVENUE, debit: 0, credit: txn.amount,
        description: `Sale: ${desc}`
      });
      if (txn.method === PaymentMethod.CASH) {
        entries.push({
          id: generateId(), transactionId: tId, timestamp: now,
          account: LedgerAccount.CASH_DRAWER, debit: txn.amount, credit: 0,
          description: `Cash Sale`
        });
      } else if (txn.method === PaymentMethod.SPLIT && txn.splitDetails) {
         entries.push({
          id: generateId(), transactionId: tId, timestamp: now,
          account: LedgerAccount.CASH_DRAWER, debit: txn.splitDetails.cashAmount, credit: 0,
          description: `Split Sale (Cash)`
        });
         entries.push({
          id: generateId(), transactionId: tId, timestamp: now,
          account: LedgerAccount.BANK_ACCOUNT, debit: txn.splitDetails.digitalAmount, credit: 0,
          description: `Split Sale (Digital)`
        });
      } else {
        entries.push({
          id: generateId(), transactionId: tId, timestamp: now,
          account: LedgerAccount.BANK_ACCOUNT, debit: txn.amount, credit: 0,
          description: `${txn.method} Sale`
        });
      }
    } else if (txn.type === TransactionType.EXPENSE) {
       entries.push({
        id: generateId(), transactionId: tId, timestamp: now,
        account: LedgerAccount.EXPENSE, debit: txn.amount, credit: 0,
        description: `Exp: ${desc}`
      });
      if (txn.method === PaymentMethod.CASH) {
         entries.push({
          id: generateId(), transactionId: tId, timestamp: now,
          account: LedgerAccount.CASH_DRAWER, debit: 0, credit: txn.amount,
          description: `Paid Cash`
        });
      } else {
         entries.push({
          id: generateId(), transactionId: tId, timestamp: now,
          account: LedgerAccount.BANK_ACCOUNT, debit: 0, credit: txn.amount,
          description: `Paid ${txn.method}`
        });
      }
    } else if (txn.type === TransactionType.CAPITAL) {
        entries.push({
            id: generateId(), transactionId: tId, timestamp: now,
            account: LedgerAccount.CAPITAL, debit: 0, credit: txn.amount,
            description: `Capital: ${desc}`
        });
        if (txn.method === PaymentMethod.CASH) {
            entries.push({
                id: generateId(), transactionId: tId, timestamp: now,
                account: LedgerAccount.CASH_DRAWER, debit: txn.amount, credit: 0,
                description: `Capital Cash In`
            });
        } else {
            entries.push({
                id: generateId(), transactionId: tId, timestamp: now,
                account: LedgerAccount.BANK_ACCOUNT, debit: txn.amount, credit: 0,
                description: `Capital Bank In`
            });
        }
    }
    
    entries.forEach(e => StorageService.addLedgerEntry(e));
  },

  addLedgerEntry: (entry: LedgerEntry) => {
    const ledger = JSON.parse(localStorage.getItem(KEYS.LEDGER) || '[]');
    ledger.push(entry);
    localStorage.setItem(KEYS.LEDGER, JSON.stringify(ledger));
  },

  getLedger: (): LedgerEntry[] => {
    return JSON.parse(localStorage.getItem(KEYS.LEDGER) || '[]');
  },

  getAccountBalance: (account: LedgerAccount): number => {
    const entries = StorageService.getLedger();
    return entries
      .filter(e => e.account === account)
      .reduce((acc, curr) => acc + (curr.debit - curr.credit), 0);
  }
};
