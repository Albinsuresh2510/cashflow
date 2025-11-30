
export enum PaymentMethod {
  CASH = 'CASH',
  CARD = 'CARD',
  UPI = 'UPI',
  BANK_TRANSFER = 'BANK_TRANSFER',
  SPLIT = 'SPLIT',
}

export enum TransactionType {
  SALE = 'SALE',
  REFUND = 'REFUND',
  EXPENSE = 'EXPENSE',
  DEPOSIT = 'DEPOSIT', // Bank deposit
  CAPITAL = 'CAPITAL', // Owner equity / Opening balance
}

export enum LedgerAccount {
  CASH_DRAWER = 'CASH_DRAWER',
  BANK_ACCOUNT = 'BANK_ACCOUNT',
  SALES_REVENUE = 'SALES_REVENUE',
  CAPITAL = 'CAPITAL', // Owner equity / Opening balance
  EXPENSE = 'EXPENSE',
}

export interface Transaction {
  id: string;
  shiftId: string;
  timestamp: number;
  amount: number;
  description: string;
  type: TransactionType;
  method: PaymentMethod;
  // For split payments
  splitDetails?: {
    cashAmount: number;
    digitalAmount: number;
  };
  category?: string; // Auto-categorized tag
  receiptUrl?: string; // For uploaded/scanned receipts
  externalInvoiceId?: string;
  paymentReference?: string; // UPI ID or Card Last 4 Digits
  
  // Offline Sync
  synced?: boolean;
}

export interface Shift {
  id: string;
  cashierName: string;
  startTime: number;
  endTime?: number;
  openingBalance: number;
  expectedCashBalance: number; // calculated
  actualCashBalance?: number; // user input
  status: 'OPEN' | 'CLOSED';
  notes?: string;
  denominations?: { [key: number]: number }; // Optional denomination counts
}

export interface LedgerEntry {
  id: string;
  transactionId: string;
  timestamp: number;
  account: LedgerAccount;
  debit: number;
  credit: number;
  description: string;
}

export interface OcrResult {
  vendor: string;
  date: string;
  total: number;
  confidence: number;
  paymentMethod?: PaymentMethod;
  isCapital?: boolean;
  paymentReference?: string;
}
