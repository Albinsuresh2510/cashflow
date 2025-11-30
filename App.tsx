
import React, { useState, useEffect, useRef, Component, ErrorInfo } from 'react';
import { 
  CreditCard, Banknote, Scan, Calculator, LayoutDashboard, 
  History, LogOut, Save, Plus, X, Upload, Loader2, ArrowRightLeft,
  PieChart, AlertTriangle, CheckCircle, Wallet, Download, Search, Calendar, Info, BookOpen, Globe, Printer, FileText, Wifi, WifiOff, RefreshCw, Pencil, Trash2, Moon, Sun, Sparkles, BarChart3, Cloud, CloudOff, Settings, Database
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart as RePie, Pie, Cell, Legend } from 'recharts';

import { StorageService } from './services/storage';
import { GeminiService } from './services/gemini';
import { SyncService } from './services/sync';
import { SupabaseService } from './services/supabase';
import { 
  Shift, Transaction, PaymentMethod, TransactionType, 
  LedgerAccount, LedgerEntry 
} from './types';

// --- Constants ---
const TABS = {
  POS: 'POS',
  HISTORY: 'HISTORY',
  LEDGER: 'LEDGER',
  SHIFT: 'SHIFT',
  REPORTS: 'REPORTS',
};

// --- Error Boundary ---
class ErrorBoundary extends Component<{children: React.ReactNode, fallback?: React.ReactNode}, {hasError: boolean}> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true };
  }

  componentDidCatch(error: any, errorInfo: ErrorInfo) {
    console.error("ErrorBoundary caught an error", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback || (
        <div className="p-6 text-center bg-red-50 dark:bg-red-900/20 rounded-xl m-4 border border-red-200 dark:border-red-800">
          <AlertTriangle className="w-10 h-10 text-red-500 mx-auto mb-2"/>
          <h2 className="text-lg font-bold text-red-700 dark:text-red-400">Something went wrong.</h2>
          <p className="text-sm text-red-600 dark:text-red-300 mb-4">A critical error occurred in this component.</p>
          <button onClick={() => this.setState({hasError: false})} className="px-4 py-2 bg-red-600 text-white rounded-lg text-sm font-bold">Try Again</button>
        </div>
      );
    }
    return this.props.children;
  }
}

// --- Helper: Generate Invoice ---
const generateInvoice = (txn: Transaction) => {
  const date = new Date(txn.timestamp).toLocaleString();
  const html = `
    <html>
      <head>
        <title>Invoice #${txn.externalInvoiceId || txn.id}</title>
        <style>
          body { font-family: 'Courier New', Courier, monospace; width: 300px; padding: 20px; }
          .header { text-align: center; margin-bottom: 20px; border-bottom: 1px dashed #000; padding-bottom: 10px; }
          .row { display: flex; justify-content: space-between; margin-bottom: 5px; }
          .total { border-top: 1px dashed #000; border-bottom: 1px dashed #000; padding: 10px 0; font-weight: bold; margin-top: 10px; }
          .footer { margin-top: 20px; text-align: center; font-size: 12px; }
          .btn { display: block; width: 100%; padding: 10px; background: #000; color: #fff; text-align: center; text-decoration: none; margin-top: 20px; cursor: pointer; }
          @media print { .btn { display: none; } }
        </style>
      </head>
      <body>
        <div class="header">
          <h2>SUPERMARKET</h2>
          <p>CashFlow Mate POS</p>
          <p>${date}</p>
          <p>Inv: ${txn.externalInvoiceId || txn.id}</p>
        </div>
        
        <div class="row">
          <span>Item</span>
          <span>Price</span>
        </div>
        <div class="row">
          <span>${txn.description || 'Item Sale'}</span>
          <span>${txn.amount.toFixed(2)}</span>
        </div>
        
        <div class="total row">
          <span>TOTAL</span>
          <span>$${txn.amount.toFixed(2)}</span>
        </div>
        
        <div class="row" style="margin-top:10px; font-size: 12px;">
          <span>Method: ${txn.method}</span>
          ${txn.paymentReference ? `<span>Ref: ${txn.paymentReference}</span>` : ''}
          ${txn.method === 'SPLIT' && txn.splitDetails ? `
             <span>(Cash: ${txn.splitDetails.cashAmount}, Card: ${txn.splitDetails.digitalAmount})</span>
          ` : ''}
        </div>

        <div class="footer">
          <p>Thank you for shopping!</p>
        </div>
        
        <button class="btn" onclick="window.print()">PRINT INVOICE</button>
      </body>
    </html>
  `;
  const win = window.open('', '_blank', 'width=350,height=500');
  if (win) {
    win.document.write(html);
    win.document.close();
  }
};

// --- Sub-Components ---

// Toast Notification
const Toast = ({ message, type, onClose }: { message: string, type: 'success' | 'error', onClose: () => void }) => {
  useEffect(() => {
    const timer = setTimeout(onClose, 3000);
    return () => clearTimeout(timer);
  }, [onClose]);

  return (
    <div className={`fixed top-4 right-4 z-50 px-6 py-3 rounded-lg shadow-lg flex items-center gap-2 animate-bounce-in ${
      type === 'success' ? 'bg-green-600 text-white' : 'bg-red-600 text-white'
    }`}>
      {type === 'success' ? <CheckCircle className="w-5 h-5"/> : <AlertTriangle className="w-5 h-5"/>}
      <span className="font-medium">{message}</span>
    </div>
  );
};

// Settings Modal
const SettingsModal = ({ onClose }: { onClose: () => void }) => {
  const [config, setConfig] = useState({ url: '', key: '' });

  useEffect(() => {
    const saved = SupabaseService.getConfig();
    setConfig(saved);
  }, []);

  const handleSave = () => {
    if (!config.url || !config.key) {
      alert("Please enter both URL and Key");
      return;
    }
    SupabaseService.saveConfig(config.url, config.key);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in">
       <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-md p-6 border border-slate-200 dark:border-slate-800">
         <div className="flex justify-between items-center mb-6">
           <h3 className="text-xl font-bold flex items-center gap-2 dark:text-white"><Database className="w-5 h-5"/> Cloud Settings</h3>
           <button onClick={onClose}><X className="w-5 h-5 dark:text-white"/></button>
         </div>
         
         <div className="space-y-4 mb-6">
           <div className="p-3 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 rounded-lg text-sm">
             Connect to <strong>Supabase</strong> to sync your data to the cloud.
           </div>
           
           <div>
             <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Project URL</label>
             <input 
               type="text" 
               className="w-full p-3 border rounded-lg bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-white"
               placeholder="https://xyz.supabase.co"
               value={config.url}
               onChange={e => setConfig({...config, url: e.target.value})}
             />
           </div>
           
           <div>
             <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Anon Public Key</label>
             <input 
               type="password" 
               className="w-full p-3 border rounded-lg bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-white"
               placeholder="eyJhbGciOiJIUzI1NiIsIn..."
               value={config.key}
               onChange={e => setConfig({...config, key: e.target.value})}
             />
           </div>
         </div>

         <button onClick={handleSave} className="w-full bg-slate-900 dark:bg-blue-600 text-white font-bold py-3 rounded-lg hover:opacity-90 transition-opacity">
           Save & Reload
         </button>
       </div>
    </div>
  );
};

// Money Counter Modal
const MoneyCounter = ({ 
  isOpen, 
  onClose, 
  onConfirm 
}: { 
  isOpen: boolean, 
  onClose: () => void, 
  onConfirm: (total: number) => void 
}) => {
  const denominations = [
    { value: 2000, label: '2000' },
    { value: 500, label: '500' },
    { value: 200, label: '200' },
    { value: 100, label: '100' },
    { value: 50, label: '50' },
    { value: 20, label: '20' },
    { value: 10, label: '10' },
    { value: 5, label: '5' },
    { value: 2, label: '2' },
    { value: 1, label: '1' },
  ];

  const [counts, setCounts] = useState<{[key: number]: string}>({});

  const calculateTotal = () => {
    return denominations.reduce((acc, d) => {
      const count = parseInt(counts[d.value] || '0');
      return acc + (count * d.value);
    }, 0);
  };

  const handleConfirm = () => {
    onConfirm(calculateTotal());
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh] border border-slate-200 dark:border-slate-800">
        <div className="bg-slate-900 p-4 flex justify-between items-center text-white">
          <h3 className="font-bold text-lg flex items-center gap-2"><Banknote className="w-5 h-5"/> Count Cash</h3>
          <button onClick={onClose}><X className="w-5 h-5 hover:text-red-400"/></button>
        </div>
        
        <div className="p-6 overflow-y-auto">
          <div className="grid grid-cols-2 gap-4">
             {denominations.map(d => (
               <div key={d.value} className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800 p-2 rounded-lg border border-slate-100 dark:border-slate-700">
                  <div className="w-12 text-sm font-bold text-slate-500 dark:text-slate-400 text-right">{d.label} x</div>
                  <input 
                    type="number"
                    className="w-full p-2 border border-slate-300 dark:border-slate-600 rounded focus:ring-2 focus:ring-blue-500 outline-none text-right font-mono font-bold text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-700"
                    placeholder="0"
                    value={counts[d.value] || ''}
                    onChange={(e) => setCounts({...counts, [d.value]: e.target.value})}
                  />
                  <div className="w-16 text-xs text-slate-400 text-right">
                    = {((parseInt(counts[d.value] || '0') * d.value) || 0).toFixed(0)}
                  </div>
               </div>
             ))}
          </div>
        </div>

        <div className="p-4 bg-slate-50 dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700">
          <div className="flex justify-between items-center mb-4">
             <span className="text-slate-500 dark:text-slate-400 font-bold uppercase text-sm">Total Amount</span>
             <span className="text-2xl font-bold text-green-600 dark:text-green-400 font-mono">${calculateTotal().toFixed(2)}</span>
          </div>
          <button 
            onClick={handleConfirm}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-xl shadow-lg shadow-blue-200 dark:shadow-none transition-all"
          >
            Use Total
          </button>
        </div>
      </div>
    </div>
  );
};

// Edit Transaction Modal
const EditTransactionModal = ({ txn, onClose }: { txn: Transaction, onClose: () => void }) => {
  const [amount, setAmount] = useState(txn.amount.toString());
  const [desc, setDesc] = useState(txn.description);
  const [type, setType] = useState<TransactionType>(txn.type);
  const [method, setMethod] = useState<PaymentMethod>(txn.method);
  const [paymentRef, setPaymentRef] = useState(txn.paymentReference || '');
  const [splitCash, setSplitCash] = useState(txn.splitDetails?.cashAmount.toString() || '0');
  const [splitDigital, setSplitDigital] = useState(txn.splitDetails?.digitalAmount.toString() || '0');
  const [invoiceId, setInvoiceId] = useState(txn.externalInvoiceId || '');
  
  // Confirmation state
  const [confirmMode, setConfirmMode] = useState<'save' | 'delete' | null>(null);

  const requestSave = () => {
    const newAmount = parseFloat(amount);
    if (isNaN(newAmount) || newAmount <= 0) return;

    if (method === PaymentMethod.SPLIT) {
        const c = parseFloat(splitCash) || 0;
        const d = parseFloat(splitDigital) || 0;
        if (Math.abs((c + d) - newAmount) > 0.01) {
            alert("Split amounts must equal total.");
            return;
        }
    }
    setConfirmMode('save');
  };

  const executeAction = () => {
    try {
        if (confirmMode === 'save') {
             const updated: Transaction = {
                ...txn,
                amount: parseFloat(amount),
                description: desc,
                type: type,
                method: method,
                paymentReference: paymentRef || undefined,
                externalInvoiceId: invoiceId || undefined,
                splitDetails: method === PaymentMethod.SPLIT ? {
                    cashAmount: parseFloat(splitCash)||0,
                    digitalAmount: parseFloat(splitDigital)||0
                } : undefined
            };
            StorageService.updateTransaction(updated);
        } else if (confirmMode === 'delete') {
            StorageService.deleteTransaction(txn.id);
        }
        onClose();
    } catch (e) {
        alert("Action failed");
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden flex flex-col border border-slate-200 dark:border-slate-800 relative">
        
        {/* Confirmation Overlay */}
        {confirmMode && (
           <div className="absolute inset-0 bg-white/95 dark:bg-slate-900/95 flex flex-col items-center justify-center p-8 z-50 text-center animate-in fade-in zoom-in duration-200">
              <div className="w-16 h-16 bg-orange-100 dark:bg-orange-900/30 rounded-full flex items-center justify-center mb-4">
                 <AlertTriangle className="w-8 h-8 text-orange-600 dark:text-orange-500" />
              </div>
              <h4 className="text-xl font-bold mb-2 text-slate-800 dark:text-white">
                  {confirmMode === 'save' ? 'Confirm Changes?' : 'Delete Transaction?'}
              </h4>
              <p className="text-slate-500 dark:text-slate-400 mb-8 text-sm leading-relaxed">
                 {confirmMode === 'save' 
                   ? "This will recalculate the ledger and update the expected cash drawer balance for this shift."
                   : "This will permanently remove this transaction, reverse the ledger entries, and adjust the shift cash balance."}
              </p>
              <div className="flex gap-4 w-full">
                 <button 
                    onClick={() => setConfirmMode(null)} 
                    className="flex-1 py-3 font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors"
                 >
                    Cancel
                 </button>
                 <button 
                    onClick={executeAction} 
                    className={`flex-1 py-3 font-bold text-white rounded-xl shadow-lg transition-colors ${
                        confirmMode === 'delete' ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'
                    }`}
                 >
                    {confirmMode === 'save' ? 'Update' : 'Delete'}
                 </button>
              </div>
           </div>
        )}

        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex justify-between items-center bg-white dark:bg-slate-900">
          <h3 className="font-bold text-xl text-slate-900 dark:text-white flex items-center gap-2"><Pencil className="w-5 h-5 text-blue-600"/> Edit Transaction</h3>
          <div className="flex gap-2">
            <button onClick={() => setConfirmMode('delete')} className="p-2 rounded-full text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors" title="Delete Transaction">
                <Trash2 className="w-5 h-5"/>
            </button>
            <button onClick={onClose} className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"><X className="w-5 h-5 text-slate-500"/></button>
          </div>
        </div>
        
        <div className="p-6 space-y-4 overflow-y-auto max-h-[70vh] bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
            <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Total Amount</label>
                <input 
                  type="number" 
                  value={amount} 
                  onChange={e => setAmount(e.target.value)}
                  className="w-full p-3 border border-slate-300 dark:border-slate-700 rounded-lg font-bold text-lg focus:ring-2 focus:ring-blue-500 outline-none text-slate-900 dark:text-white bg-white dark:bg-slate-800"
                />
            </div>
            
            <div className="grid grid-cols-2 gap-4">
                <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Type</label>
                    <select 
                        value={type} 
                        onChange={e => setType(e.target.value as TransactionType)}
                        className="w-full p-3 border border-slate-300 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    >
                        {Object.values(TransactionType).map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                </div>
                <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Method</label>
                    <select 
                        value={method} 
                        onChange={e => setMethod(e.target.value as PaymentMethod)}
                        className="w-full p-3 border border-slate-300 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    >
                        {Object.values(PaymentMethod).map(m => <option key={m} value={m}>{m}</option>)}
                    </select>
                </div>
            </div>

            {method === PaymentMethod.SPLIT && (
                <div className="bg-slate-50 dark:bg-slate-800 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
                    <div className="flex gap-4">
                        <div className="flex-1">
                            <label className="text-xs font-bold">Cash</label>
                            <input type="number" value={splitCash} onChange={e => setSplitCash(e.target.value)} className="w-full p-2 border rounded bg-white dark:bg-slate-700 dark:border-slate-600 text-slate-900 dark:text-white"/>
                        </div>
                        <div className="flex-1">
                            <label className="text-xs font-bold">Digital</label>
                            <input type="number" value={splitDigital} onChange={e => setSplitDigital(e.target.value)} className="w-full p-2 border rounded bg-white dark:bg-slate-700 dark:border-slate-600 text-slate-900 dark:text-white"/>
                        </div>
                    </div>
                </div>
            )}

            <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Description</label>
                <input 
                  type="text" 
                  value={desc} 
                  onChange={e => setDesc(e.target.value)}
                  className="w-full p-3 border border-slate-300 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
            </div>
            
            <div className="grid grid-cols-2 gap-4">
                <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Ref ID</label>
                    <input 
                    type="text" 
                    value={paymentRef} 
                    onChange={e => setPaymentRef(e.target.value)}
                    className="w-full p-3 border border-slate-300 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    placeholder="Auth/UPI Ref"
                    />
                </div>
                <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Inv #</label>
                    <input 
                    type="text" 
                    value={invoiceId} 
                    onChange={e => setInvoiceId(e.target.value)}
                    className="w-full p-3 border border-slate-300 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    placeholder="Invoice ID"
                    />
                </div>
            </div>
        </div>

        <div className="p-5 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 flex gap-3">
             <button onClick={onClose} className="flex-1 py-3 font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors">Cancel</button>
             <button onClick={requestSave} className="flex-1 py-3 font-bold text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 rounded-lg shadow-lg transition-colors">Save Changes</button>
        </div>
      </div>
    </div>
  );
};

// Help / User Manual Modal
const HelpModal = ({ onClose }: { onClose: () => void }) => {
  const [lang, setLang] = useState<'en' | 'ml'>('en');

  const content = {
    en: {
      title: "Cashier User Guide",
      openShift: "1. Start Shift: Go to 'Start' tab. Enter your name and counting money in drawer.",
      sale: "2. New Sale: Enter Amount -> Type Description (Optional) -> Select Payment.",
      split: "3. Split Payment: If customer pays half Cash half Card, select 'Split'.",
      close: "4. Close Shift: Count your cash. Enter it in 'Shift' tab.",
      storage: "Data Storage: All data is saved on your phone's browser memory (Local Storage). Warning: If you 'Clear Site Data', your transactions will be lost. Do not clear your browser history for this site!"
    },
    ml: {
      title: "കാഷ്യർ സഹായി (User Guide)",
      openShift: "1. ഷിഫ്റ്റ് തുടങ്ങാൻ: 'Start' ടാബിൽ പോകുക. പേരും ഡ്രോയറിലുള്ള പണവും രേഖപ്പെടുത്തുക.",
      sale: "2. വിൽപ്പന: തുക (Amount) നൽകുക -> വിവരണം എഴുതുക (നിർബന്ധമില്ല) -> പേയ്മെന്റ് തിരഞ്ഞെടുക്കുക.",
      split: "3. സ്പ്ലിറ്റ് പേയ്മെന്റ്: പകുതി പണമായും പകുതി കാർഡായും നൽകുന്നുണ്ടെങ്കിൽ 'Split' തിരഞ്ഞെടുക്കുക.",
      close: "4. ഷിഫ്റ്റ് അവസാനിപ്പിക്കാൻ: കയ്യിലുള്ള പണം എണ്ണുക. 'Shift' ടാബിൽ അത് രേഖപ്പെടുത്തുക.",
      storage: "ഡാറ്റ സൂക്ഷിക്കുന്നത്: എല്ലാ വിവരങ്ങളും നിങ്ങളുടെ ഫോണിലെ ബ്രൗസറിലാണ് സേവ് ചെയ്യുന്നത്. ശ്രദ്ധിക്കുക: ബ്രൗസർ ഹിസ്റ്ററി ക്ലിയർ ചെയ്താൽ കണക്കുകൾ നഷ്ടപ്പെടും!"
    }
  };

  const t = content[lang];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden max-h-[90vh] overflow-y-auto">
        <div className="bg-blue-600 p-4 flex justify-between items-center text-white sticky top-0">
          <h3 className="font-bold text-lg flex items-center gap-2"><BookOpen className="w-5 h-5"/> {t.title}</h3>
          <button onClick={onClose}><X className="w-5 h-5 hover:scale-110 transition-transform"/></button>
        </div>
        <div className="p-6 space-y-4">
          <div className="flex justify-end">
            <button 
              onClick={() => setLang(lang === 'en' ? 'ml' : 'en')}
              className="flex items-center gap-2 text-xs font-bold bg-blue-50 text-blue-700 px-3 py-1 rounded-full hover:bg-blue-100 transition-colors"
            >
              <Globe className="w-3 h-3"/> {lang === 'en' ? 'മലയാളത്തിൽ വായിക്കാം' : 'Read in English'}
            </button>
          </div>
          
          <div className="space-y-4 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-lg border border-slate-100 dark:border-slate-700">
              <p className="font-semibold">{t.openShift}</p>
            </div>
            <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-lg border border-slate-100 dark:border-slate-700">
              <p className="font-semibold">{t.sale}</p>
            </div>
            <div className="p-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg border border-blue-100 dark:border-blue-800">
              <p className="font-semibold text-blue-900 dark:text-blue-300">{t.split}</p>
            </div>
            <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-lg border border-slate-100 dark:border-slate-700">
              <p className="font-semibold">{t.close}</p>
            </div>
            <div className="p-3 bg-orange-50 dark:bg-orange-900/20 rounded-lg border border-orange-200 dark:border-orange-800 text-orange-900 dark:text-orange-300">
               <div className="flex items-start gap-2">
                 <AlertTriangle className="w-5 h-5 text-orange-600 shrink-0"/>
                 <p className="font-semibold">{t.storage}</p>
               </div>
            </div>
          </div>
        </div>
        <div className="p-4 bg-slate-50 dark:bg-slate-800 border-t border-slate-100 dark:border-slate-700 text-center sticky bottom-0">
          <button onClick={onClose} className="bg-slate-800 text-white px-6 py-2 rounded-lg font-bold hover:bg-slate-700 w-full">Okay, Got it</button>
        </div>
      </div>
    </div>
  );
};

// 1. Shift Manager Component
const ShiftManager = ({ 
  currentShift, 
  onShiftChange,
  showToast
}: { 
  currentShift: Shift | null, 
  onShiftChange: () => void,
  showToast: (msg: string, type: 'success'|'error') => void
}) => {
  const [cashierName, setCashierName] = useState('');
  const [openingBalance, setOpeningBalance] = useState('');
  const [actualCash, setActualCash] = useState('');
  const [notes, setNotes] = useState('');
  const [showMoneyCounter, setShowMoneyCounter] = useState(false);
  const [counterTarget, setCounterTarget] = useState<'opening'|'closing'>('opening');
  
  const diff = currentShift 
    ? (parseFloat(actualCash || '0') - currentShift.expectedCashBalance) 
    : 0;

  const openCounter = (target: 'opening'|'closing') => {
      setCounterTarget(target);
      setShowMoneyCounter(true);
  };

  const handleCounterConfirm = (total: number) => {
      if (counterTarget === 'opening') setOpeningBalance(total.toString());
      else setActualCash(total.toString());
  };

  const handleOpenShift = () => {
    try {
      if (!cashierName || !openingBalance) return;
      StorageService.openShift(cashierName, parseFloat(openingBalance));
      showToast('Shift opened successfully', 'success');
      onShiftChange();
    } catch (e) {
      showToast('Failed to open shift', 'error');
    }
  };

  const handleCloseShift = () => {
    try {
      if (!currentShift || !actualCash) return;
      StorageService.closeShift(currentShift.id, parseFloat(actualCash), notes);
      showToast('Shift closed and reconciled', 'success');
      onShiftChange();
    } catch (e) {
      showToast('Failed to close shift', 'error');
    }
  };

  const handleReset = () => {
    if(confirm("Are you sure? This will delete ALL data on this device. This cannot be undone.")) {
        StorageService.clearAllData();
    }
  };

  if (!currentShift) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-6 animate-fade-in">
        <MoneyCounter 
           isOpen={showMoneyCounter} 
           onClose={() => setShowMoneyCounter(false)} 
           onConfirm={handleCounterConfirm}
        />
        <div className="bg-white dark:bg-slate-900 p-8 rounded-2xl shadow-xl max-w-md w-full border border-slate-100 dark:border-slate-800">
          <div className="flex justify-center mb-6">
            <div className="bg-blue-100 dark:bg-blue-900 p-4 rounded-full">
              <Wallet className="w-10 h-10 text-blue-600 dark:text-blue-300" />
            </div>
          </div>
          <h2 className="text-2xl font-bold text-center text-slate-800 dark:text-white mb-2">Start New Shift</h2>
          <p className="text-slate-500 dark:text-slate-400 text-center mb-8">Enter details to open the cash drawer.</p>
          
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Cashier Name</label>
              <input 
                type="text" 
                className="w-full p-3 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                placeholder="e.g. John Doe"
                value={cashierName}
                onChange={e => setCashierName(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Opening Cash Balance</label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                    <span className="absolute left-3 top-3 text-slate-500">$</span>
                    <input 
                    type="number" 
                    className="w-full pl-8 p-3 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                    placeholder="0.00"
                    value={openingBalance}
                    onChange={e => setOpeningBalance(e.target.value)}
                    />
                </div>
                <button 
                  onClick={() => openCounter('opening')}
                  className="bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300 px-4 rounded-lg hover:bg-blue-200 dark:hover:bg-blue-800 transition-colors flex flex-col items-center justify-center min-w-[80px]"
                  title="Count Cash"
                >
                    <Banknote className="w-5 h-5"/>
                    <span className="text-[10px] font-bold">COUNT</span>
                </button>
              </div>
            </div>
            <button 
              onClick={handleOpenShift}
              disabled={!cashierName || !openingBalance}
              className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold py-3 rounded-lg transition-colors flex items-center justify-center gap-2"
            >
              Open Shift <ArrowRightLeft className="w-4 h-4" />
            </button>
            <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                <button onClick={handleReset} className="w-full text-xs text-red-400 hover:text-red-600 underline">Reset App Data</button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-2xl mx-auto">
      <MoneyCounter 
           isOpen={showMoneyCounter} 
           onClose={() => setShowMoneyCounter(false)} 
           onConfirm={handleCounterConfirm}
      />
      <h2 className="text-2xl font-bold text-slate-800 dark:text-white mb-6">Close Shift & Reconcile</h2>
      
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 p-6 mb-6">
        <div className="grid grid-cols-2 gap-4 mb-6">
          <div className="p-4 bg-slate-50 dark:bg-slate-800 rounded-lg">
            <p className="text-sm text-slate-500 dark:text-slate-400">Opening Balance</p>
            <p className="text-xl font-mono font-semibold dark:text-white">${currentShift.openingBalance.toFixed(2)}</p>
          </div>
          <div className="p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
            <p className="text-sm text-blue-600 dark:text-blue-400">Expected Cash in Drawer</p>
            <p className="text-2xl font-mono font-bold text-blue-700 dark:text-blue-300">${currentShift.expectedCashBalance.toFixed(2)}</p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Actual Cash Count (You Counted)</label>
            <div className="flex gap-2">
                <div className="relative flex-1">
                    <span className="absolute left-3 top-3 text-slate-500">$</span>
                    <input 
                    type="number" 
                    className="w-full pl-8 p-3 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-lg font-mono"
                    placeholder="0.00"
                    value={actualCash}
                    onChange={e => setActualCash(e.target.value)}
                    />
                </div>
                <button 
                  onClick={() => openCounter('closing')}
                  className="bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300 px-4 rounded-lg hover:bg-blue-200 dark:hover:bg-blue-800 transition-colors flex flex-col items-center justify-center min-w-[80px]"
                  title="Count Cash"
                >
                    <Banknote className="w-5 h-5"/>
                    <span className="text-[10px] font-bold">COUNT</span>
                </button>
            </div>
          </div>
          
          {actualCash && (
            <div className={`p-4 rounded-lg flex items-center gap-3 ${Math.abs(diff) < 0.01 ? 'bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300' : 'bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300'}`}>
              {Math.abs(diff) < 0.01 ? <CheckCircle className="w-5 h-5"/> : <AlertTriangle className="w-5 h-5"/>}
              <div>
                <p className="font-bold">Difference: ${diff.toFixed(2)}</p>
                <p className="text-sm">{diff === 0 ? 'Perfect match!' : (diff < 0 ? 'Shortage detected' : 'Overage detected')}</p>
              </div>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Shift Notes</label>
            <textarea 
              className="w-full p-3 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 outline-none h-24"
              placeholder="Any issues? Refunds? Safe drops?"
              value={notes}
              onChange={e => setNotes(e.target.value)}
            />
          </div>

          <button 
            onClick={handleCloseShift}
            disabled={!actualCash}
            className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-3 rounded-lg transition-colors flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" /> Close Shift
          </button>
        </div>
      </div>
    </div>
  );
};

// 2. OCR Scanner Component
const OcrScanner = ({ onScanComplete }: { onScanComplete: (data: any) => void }) => {
  const [isScanning, setIsScanning] = useState(false);
  
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsScanning(true);
    const reader = new FileReader();
    reader.onloadend = async () => {
      try {
        const base64 = (reader.result as string).split(',')[1];
        const result = await GeminiService.scanReceipt(base64);
        if (result) {
          onScanComplete(result);
        }
      } catch (e) {
        console.error("Scan failed");
      } finally {
        setIsScanning(false);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="relative">
      <input 
        type="file" 
        accept="image/*" 
        className="hidden" 
        id="receipt-upload"
        onChange={handleFileChange}
      />
      <label 
        htmlFor="receipt-upload"
        className={`flex items-center justify-center gap-2 px-4 py-2 rounded-lg cursor-pointer transition-all ${isScanning ? 'bg-slate-100 text-slate-400' : 'bg-indigo-50 dark:bg-indigo-900 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-100'}`}
      >
        {isScanning ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" /> Scanning...
          </>
        ) : (
          <>
            <Scan className="w-4 h-4" /> AI Scan
          </>
        )}
      </label>
    </div>
  );
};

// 3. POS Component
const POS = ({ currentShift, showToast }: { currentShift: Shift, showToast: (m:string, t:'success'|'error') => void }) => {
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [method, setMethod] = useState<PaymentMethod>(PaymentMethod.CASH);
  const [txnType, setTxnType] = useState<TransactionType>(TransactionType.SALE);
  const [invoiceId, setInvoiceId] = useState('');
  const [paymentRef, setPaymentRef] = useState(''); 
  const [splitCash, setSplitCash] = useState('');
  const [splitDigital, setSplitDigital] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [aiSuggestion, setAiSuggestion] = useState<string | null>(null);
  const [lastTxn, setLastTxn] = useState<Transaction | null>(null);

  // Auto-calculate split remaining
  useEffect(() => {
    if (method === PaymentMethod.SPLIT && amount) {
      const total = parseFloat(amount);
      const cash = parseFloat(splitCash) || 0;
      const remaining = total - cash;
      setSplitDigital(remaining > 0 ? remaining.toFixed(2) : '0.00');
    }
  }, [amount, splitCash, method]);

  // AI Suggest Description & Category
  const handleAiSuggest = async () => {
    if(!amount) return;
    setIsProcessing(true);
    try {
        const recent = StorageService.getTransactions();
        const suggestion = await GeminiService.suggestDescription(parseFloat(amount), txnType, recent);
        if(suggestion) {
            setDescription(suggestion);
            setAiSuggestion("Suggested by AI");
        }
    } catch(e) { /* ignore */ }
    setIsProcessing(false);
  };

  const handleScanResult = (data: any) => {
    setAmount(data.total.toString());
    setDescription(`${data.vendor} (Scanned)`);
    setAiSuggestion('Scanned Receipt');
    if (data.paymentMethod && Object.values(PaymentMethod).includes(data.paymentMethod)) {
       setMethod(data.paymentMethod);
    }
    if (data.isCapital) setTxnType(TransactionType.CAPITAL);
    if (data.paymentReference) setPaymentRef(data.paymentReference); // Fill Ref ID
    showToast('Receipt scanned successfully', 'success');
  };

  const handleSubmit = async () => {
    try {
      if (!amount) return;
      const numAmount = parseFloat(amount);
      if (isNaN(numAmount) || numAmount <= 0) {
        showToast('Invalid amount', 'error');
        return;
      }

      if (method === PaymentMethod.SPLIT) {
        const cash = parseFloat(splitCash || '0');
        const digital = parseFloat(splitDigital || '0');
        if (Math.abs((cash + digital) - numAmount) > 0.01) {
          showToast('Split totals do not match amount!', 'error');
          return;
        }
      }

      setIsProcessing(true);

      // Auto Assign Invoice ID if empty
      const finalInvoiceId = invoiceId.trim() || StorageService.getNextInvoiceNumber();

      const newTxn: Transaction = {
        id: Math.random().toString(36).substr(2, 9),
        shiftId: currentShift.id,
        timestamp: Date.now(),
        amount: numAmount,
        description: description || 'Sale',
        type: txnType,
        method,
        category: aiSuggestion || (txnType === TransactionType.CAPITAL ? 'Capital' : 'General'),
        externalInvoiceId: finalInvoiceId,
        paymentReference: paymentRef || undefined 
      };

      if (method === PaymentMethod.SPLIT) {
        newTxn.splitDetails = {
          cashAmount: parseFloat(splitCash || '0'),
          digitalAmount: parseFloat(splitDigital || '0')
        };
      }

      StorageService.addTransaction(newTxn);
      setLastTxn(newTxn);
      
      SyncService.syncNow();

      // Reset
      setAmount('');
      setDescription('');
      setMethod(PaymentMethod.CASH);
      setTxnType(TransactionType.SALE);
      setInvoiceId('');
      setPaymentRef('');
      setSplitCash('');
      setSplitDigital('');
      setAiSuggestion(null);
      showToast('Transaction saved', 'success');
    } catch (e) {
      showToast('Error saving transaction', 'error');
    } finally {
      setIsProcessing(false);
    }
  };

  const isSplitValid = () => {
    if (method !== PaymentMethod.SPLIT) return true;
    const total = parseFloat(amount) || 0;
    const cash = parseFloat(splitCash) || 0;
    const digital = parseFloat(splitDigital) || 0;
    return Math.abs((cash + digital) - total) < 0.01;
  }

  // --- Success View ---
  if (lastTxn) {
    return (
      <div className="flex flex-col items-center justify-center h-full animate-in zoom-in duration-200 p-6">
        <div className="bg-white dark:bg-slate-900 p-8 rounded-2xl shadow-xl max-w-sm w-full text-center border border-slate-100 dark:border-slate-800">
          <div className="w-16 h-16 bg-green-100 dark:bg-green-900 text-green-600 dark:text-green-300 rounded-full flex items-center justify-center mx-auto mb-4">
            <CheckCircle className="w-10 h-10" />
          </div>
          <h2 className="text-2xl font-bold text-slate-800 dark:text-white mb-2">Success!</h2>
          <p className="text-slate-500 dark:text-slate-400 mb-6">Transaction recorded.</p>
          <div className="text-3xl font-bold text-slate-900 dark:text-white mb-6 font-mono">${lastTxn.amount.toFixed(2)}</div>
          <div className="text-sm text-slate-400 mb-6">Inv #{lastTxn.externalInvoiceId}</div>
          
          <div className="grid grid-cols-2 gap-3">
             <button 
                onClick={() => generateInvoice(lastTxn)}
                className="flex items-center justify-center gap-2 bg-slate-900 dark:bg-slate-700 text-white py-3 rounded-xl font-bold hover:bg-slate-800 transition-colors"
             >
                <Printer className="w-4 h-4" /> Invoice
             </button>
             <button 
                onClick={() => setLastTxn(null)}
                className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 py-3 rounded-xl font-bold hover:bg-slate-200 transition-colors"
             >
                New Sale
             </button>
          </div>
        </div>
      </div>
    );
  }

  // --- Main POS View ---
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 h-full">
      <div className="lg:col-span-2 space-y-6">
        <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-xl font-bold text-slate-800 dark:text-white">New Transaction</h2>
            <OcrScanner onScanComplete={handleScanResult} />
          </div>

          <div className="space-y-6">
            <div className="flex gap-2 mb-2">
                {[TransactionType.SALE, TransactionType.EXPENSE, TransactionType.CAPITAL].map(t => (
                    <button 
                      key={t}
                      onClick={() => setTxnType(t)}
                      className={`px-3 py-1 rounded-full text-xs font-bold transition-colors ${
                        txnType === t ? 'bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                        {t}
                    </button>
                ))}
            </div>

            <div className="relative group">
              <span className="absolute left-4 top-4 text-3xl font-light text-slate-400">$</span>
              <input
                type="number"
                value={amount}
                onChange={e => setAmount(e.target.value)}
                className="w-full pl-10 p-4 text-5xl font-bold text-slate-800 dark:text-white border-b-2 border-slate-100 dark:border-slate-800 focus:border-blue-500 outline-none bg-transparent placeholder-slate-200 dark:placeholder-slate-700 transition-all"
                placeholder="0.00"
                autoFocus
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
                <div className="relative">
                <input
                    type="text"
                    value={description}
                    onChange={e => setDescription(e.target.value)}
                    className="w-full p-4 bg-slate-50 dark:bg-slate-800 rounded-xl border-none focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900 outline-none text-lg text-slate-700 dark:text-slate-200 placeholder-slate-400"
                    placeholder="Description (Optional)"
                />
                {!description && amount && (
                    <button 
                      onClick={handleAiSuggest}
                      className="absolute right-3 top-3 text-purple-600 dark:text-purple-400 p-1 hover:bg-purple-50 dark:hover:bg-purple-900 rounded"
                      title="AI Auto-Suggest Description"
                    >
                        <Sparkles className="w-5 h-5"/>
                    </button>
                )}
                {aiSuggestion && (
                    <div className="absolute right-3 top-3 bg-purple-100 dark:bg-purple-900 text-purple-700 dark:text-purple-300 text-xs font-bold px-2 py-1 rounded-full animate-pulse">
                    AI: {aiSuggestion}
                    </div>
                )}
                </div>
                <input
                    type="text"
                    value={invoiceId}
                    onChange={e => setInvoiceId(e.target.value)}
                    className="w-full p-4 bg-slate-50 dark:bg-slate-800 rounded-xl border-none focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900 outline-none text-lg text-slate-700 dark:text-slate-200 placeholder-slate-400"
                    placeholder="Invoice No. (Empty for Auto)"
                />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-500 mb-3 uppercase tracking-wider">Payment Method</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                    { id: PaymentMethod.CASH, label: 'Cash', icon: Banknote, color: 'text-green-600', active: 'bg-green-50 border-green-500 ring-green-200' },
                    { id: PaymentMethod.CARD, label: 'Card', icon: CreditCard, color: 'text-blue-600', active: 'bg-blue-50 border-blue-500 ring-blue-200' },
                    { id: PaymentMethod.UPI, label: 'UPI', icon: Scan, color: 'text-purple-600', active: 'bg-purple-50 border-purple-500 ring-purple-200' },
                    { id: PaymentMethod.SPLIT, label: 'Split', icon: ArrowRightLeft, color: 'text-orange-600', active: 'bg-orange-50 border-orange-500 ring-orange-200' },
                ].map((m) => {
                  const Icon = m.icon;
                  const isActive = method === m.id;
                  return (
                    <button
                      key={m.id}
                      onClick={() => setMethod(m.id)}
                      className={`flex flex-col items-center justify-center p-4 rounded-xl border-2 transition-all duration-200 active:scale-95 ${
                        isActive 
                        ? `${m.active} shadow-md` 
                        : 'border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-500 hover:border-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon className={`w-8 h-8 mb-2 ${isActive ? m.color : 'text-slate-400'}`} />
                      <span className={`text-sm font-bold ${isActive ? 'text-slate-900 dark:text-slate-100' : ''}`}>{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optional Input for Payment Ref (Card/UPI) */}
            {(method === PaymentMethod.CARD || method === PaymentMethod.UPI) && (
              <div className="animate-in fade-in slide-in-from-top-2">
                 <input
                    type="text"
                    value={paymentRef}
                    onChange={e => setPaymentRef(e.target.value)}
                    className="w-full p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-sm text-slate-700 dark:text-slate-300 placeholder-slate-400 transition-all"
                    placeholder={
                        method === PaymentMethod.UPI 
                        ? "UPI Transaction ID (Optional)" 
                        : "Card Last 4 Digits / Auth Code (Optional)"
                    }
                />
              </div>
            )}

            {method === PaymentMethod.SPLIT && (
               <div className="bg-slate-50 dark:bg-slate-800 p-6 rounded-xl border border-slate-200 dark:border-slate-700 animate-in slide-in-from-top-4 duration-300">
                 <div className="flex items-center gap-2 mb-4">
                    <Info className="w-4 h-4 text-blue-500"/>
                    <p className="text-sm text-blue-600 dark:text-blue-400 font-medium">Split Payment Calculator</p>
                 </div>
                 <div className="grid grid-cols-2 gap-6">
                   <div className="flex flex-col">
                     <label className="text-xs text-slate-500 font-bold uppercase mb-2">Cash Paid</label>
                     <div className="relative">
                        <span className="absolute left-3 top-3 text-slate-400 text-sm">$</span>
                        <input 
                            type="number" 
                            className="w-full pl-8 p-3 bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-green-500 outline-none font-bold text-lg text-slate-800 dark:text-white"
                            value={splitCash}
                            onChange={e => setSplitCash(e.target.value)}
                            placeholder="0.00"
                        />
                     </div>
                   </div>
                   <div className="flex flex-col">
                     <label className="text-xs text-slate-500 font-bold uppercase mb-2">Card / Digital</label>
                     <div className="relative">
                        <span className="absolute left-3 top-3 text-slate-400 text-sm">$</span>
                        <input 
                            type="number" 
                            className="w-full pl-8 p-3 bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none font-bold text-lg text-slate-800 dark:text-white"
                            value={splitDigital}
                            onChange={e => setSplitDigital(e.target.value)}
                            placeholder="0.00"
                        />
                     </div>
                   </div>
                 </div>
                 <div className={`mt-4 p-3 rounded-lg flex justify-between items-center transition-colors duration-300 ${isSplitValid() ? 'bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-300' : 'bg-red-100 dark:bg-red-900/30 text-red-800 dark:text-red-300'}`}>
                    <span className="text-sm font-bold">Total Paid: ${((parseFloat(splitCash)||0) + (parseFloat(splitDigital)||0)).toFixed(2)}</span>
                    {!isSplitValid() && (
                        <span className="text-xs font-bold px-2 py-1 bg-white/50 rounded flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3"/> Mismatch
                        </span>
                    )}
                 </div>
               </div>
            )}

            <button
              onClick={handleSubmit}
              disabled={!amount || isProcessing || !isSplitValid()}
              className={`w-full text-white font-bold py-4 rounded-xl shadow-lg shadow-blue-200 dark:shadow-none transition-all active:scale-[0.98] flex items-center justify-center gap-2 text-lg
                ${(!amount || !isSplitValid()) ? 'bg-slate-300 dark:bg-slate-700 cursor-not-allowed text-slate-500' : 'bg-blue-600 hover:bg-blue-700'}
              `}
            >
              {isProcessing ? <Loader2 className="animate-spin" /> : <Save className="w-5 h-5" />}
              {method === PaymentMethod.SPLIT ? 'Process Split' : `Process ${txnType}`}
            </button>
          </div>
        </div>
      </div>

      <div className="lg:col-span-1 space-y-6">
        <div className="bg-slate-900 dark:bg-slate-800 text-white p-6 rounded-2xl shadow-lg relative overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-white/5 rounded-full -translate-y-10 translate-x-10 pointer-events-none"></div>
          <p className="text-slate-400 text-sm font-medium mb-1">Current Shift Cash</p>
          <div className="text-4xl font-bold font-mono tracking-tight relative z-10">
            ${currentShift.expectedCashBalance.toFixed(2)}
          </div>
          <div className="mt-4 flex gap-2 relative z-10">
            <div className="bg-slate-800 dark:bg-slate-700 px-3 py-1 rounded text-xs text-slate-300">
              #{currentShift.cashierName}
            </div>
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 flex-1 overflow-hidden flex flex-col max-h-[400px]">
          <div className="p-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50">
            <h3 className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2">
              <History className="w-4 h-4" /> Recent Activity
            </h3>
          </div>
          <div className="overflow-y-auto flex-1 p-2">
             <RecentTransactions shiftId={currentShift.id} limit={5} />
          </div>
        </div>
      </div>
    </div>
  );
};

// 4. Transaction List Helper
const RecentTransactions = ({ shiftId, limit }: { shiftId: string, limit?: number }) => {
  const [txns, setTxns] = useState<Transaction[]>([]);

  useEffect(() => {
    const data = StorageService.getTransactions(shiftId);
    setTxns(limit ? data.slice(0, limit) : data);
  }, [shiftId, limit]); 

  if (txns.length === 0) {
    return <div className="p-4 text-center text-slate-400 text-sm">No transactions yet.</div>;
  }

  return (
    <div className="space-y-2">
      {txns.map(t => (
        <div key={t.id} className="flex justify-between items-center p-3 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors border border-transparent hover:border-slate-100 dark:hover:border-slate-700 group">
          <div className="flex items-center gap-3">
            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-transform group-hover:scale-110 ${
              t.method === PaymentMethod.CASH ? 'bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300' : 
              t.method === PaymentMethod.CARD ? 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300' : 
              t.method === PaymentMethod.SPLIT ? 'bg-purple-100 text-purple-700 dark:bg-purple-900 dark:text-purple-300' : 'bg-orange-100 text-orange-700'
            }`}>
              {t.method[0]}
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-800 dark:text-white truncate max-w-[120px]">{t.description}</p>
              <div className="flex items-center gap-1">
                <p className="text-xs text-slate-400">{new Date(t.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</p>
                {t.synced ? <CheckCircle className="w-3 h-3 text-green-400"/> : <WifiOff className="w-3 h-3 text-orange-400"/>}
              </div>
            </div>
          </div>
          <span className="font-mono font-bold text-slate-700 dark:text-slate-300">${t.amount.toFixed(2)}</span>
        </div>
      ))}
    </div>
  );
};

// 5. Advanced History View
const HistoryView = () => {
    const [txns, setTxns] = useState<Transaction[]>([]);
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const [typeFilter, setTypeFilter] = useState<TransactionType | ''>('');
    const [methodFilter, setMethodFilter] = useState<PaymentMethod | ''>('');
    const [editingTxn, setEditingTxn] = useState<Transaction | null>(null);

    useEffect(() => {
        handleSearch();
    }, [startDate, endDate, searchQuery, typeFilter, methodFilter, editingTxn]);

    const handleSearch = () => {
        const results = StorageService.searchTransactions({
            startDate: startDate || undefined,
            endDate: endDate || undefined,
            searchQuery: searchQuery || undefined,
            type: typeFilter || undefined,
            method: methodFilter || undefined
        });
        setTxns(results);
    };

    const handleExport = () => {
        StorageService.exportToCSV(txns);
    };

    return (
        <div className="h-full flex flex-col space-y-4">
             {editingTxn && (
                <EditTransactionModal 
                    txn={editingTxn} 
                    onClose={() => { setEditingTxn(null); handleSearch(); }} 
                />
             )}
             
             {/* Filters */}
             <div className="bg-white dark:bg-slate-900 p-4 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 flex flex-wrap gap-4 items-end">
                <div className="flex-1 min-w-[200px]">
                    <label className="text-xs font-bold text-slate-500 uppercase">Search</label>
                    <div className="relative mt-1">
                        <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400"/>
                        <input 
                            type="text" 
                            className="w-full pl-9 p-2 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-white rounded-lg text-sm"
                            placeholder="Desc, Category, Invoice #"
                            value={searchQuery}
                            onChange={e => setSearchQuery(e.target.value)}
                        />
                    </div>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-500 uppercase">Type</label>
                  <select 
                    className="w-full mt-1 p-2 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-white rounded-lg text-sm"
                    value={typeFilter}
                    onChange={e => setTypeFilter(e.target.value as TransactionType)}
                  >
                    <option value="">All</option>
                    {Object.values(TransactionType).map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-500 uppercase">Method</label>
                  <select 
                    className="w-full mt-1 p-2 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-white rounded-lg text-sm"
                    value={methodFilter}
                    onChange={e => setMethodFilter(e.target.value as PaymentMethod)}
                  >
                    <option value="">All</option>
                    {Object.values(PaymentMethod).map(m => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>
                <div>
                    <label className="text-xs font-bold text-slate-500 uppercase">Start Date</label>
                    <input 
                        type="date" 
                        className="w-full mt-1 p-2 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-white rounded-lg text-sm"
                        value={startDate}
                        onChange={e => setStartDate(e.target.value)}
                    />
                </div>
                <div>
                    <label className="text-xs font-bold text-slate-500 uppercase">End Date</label>
                    <input 
                        type="date" 
                        className="w-full mt-1 p-2 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-white rounded-lg text-sm"
                        value={endDate}
                        onChange={e => setEndDate(e.target.value)}
                    />
                </div>
                <button 
                    onClick={handleExport}
                    className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 h-[38px] transition-colors shadow-sm"
                >
                    <Download className="w-4 h-4" /> Export
                </button>
             </div>

             {/* Table */}
             <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 flex-1 overflow-hidden flex flex-col">
                <div className="overflow-auto flex-1">
                    <table className="w-full text-sm text-left">
                        <thead className="text-xs text-slate-500 dark:text-slate-400 uppercase bg-slate-50 dark:bg-slate-800 sticky top-0 z-10">
                        <tr>
                            <th className="px-6 py-3">Date</th>
                            <th className="px-6 py-3">Invoice</th>
                            <th className="px-6 py-3">Description</th>
                            <th className="px-6 py-3">Method</th>
                            <th className="px-6 py-3 text-right">Amount</th>
                            <th className="px-6 py-3 text-center">Sync</th>
                            <th className="px-6 py-3">Actions</th>
                        </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-900 dark:text-white">
                        {txns.length === 0 ? (
                            <tr><td colSpan={7} className="p-8 text-center text-slate-400">No transactions found matching filters.</td></tr>
                        ) : txns.map(t => (
                            <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
                                <td className="px-6 py-3 text-slate-500 dark:text-slate-400">
                                    {new Date(t.timestamp).toLocaleDateString()}
                                </td>
                                <td className="px-6 py-3 text-slate-500 dark:text-slate-400 text-xs">
                                    {t.externalInvoiceId || t.id.substring(0,6)}
                                </td>
                                <td className="px-6 py-3">
                                    <div className="font-medium">{t.description}</div>
                                    <div className="text-xs text-slate-400">
                                        {t.category} ({t.type}) 
                                        {t.paymentReference && ` - Ref: ${t.paymentReference}`}
                                    </div>
                                </td>
                                <td className="px-6 py-3">
                                    <span className={`px-2 py-1 rounded-full text-xs font-bold ${
                                        t.method === PaymentMethod.CASH ? 'bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300' : 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300'
                                    }`}>
                                    {t.method}
                                    </span>
                                </td>
                                <td className="px-6 py-3 text-right font-mono font-bold">
                                    ${t.amount.toFixed(2)}
                                </td>
                                <td className="px-6 py-3 text-center">
                                  {t.synced 
                                    ? <span className="inline-flex items-center text-xs text-green-600 bg-green-50 dark:bg-green-900/20 px-2 py-1 rounded-full"><CheckCircle className="w-3 h-3 mr-1"/> Synced</span>
                                    : <span className="inline-flex items-center text-xs text-orange-600 bg-orange-50 dark:bg-orange-900/20 px-2 py-1 rounded-full"><WifiOff className="w-3 h-3 mr-1"/> Pending</span>
                                  }
                                </td>
                                <td className="px-6 py-3 flex gap-2">
                                   <button 
                                      onClick={() => generateInvoice(t)}
                                      className="p-1 text-slate-400 hover:text-blue-600 rounded hover:bg-blue-50 dark:hover:bg-blue-900 transition-colors"
                                      title="Print Invoice"
                                   >
                                      <Printer className="w-4 h-4"/>
                                   </button>
                                   <button 
                                      onClick={() => setEditingTxn(t)}
                                      className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-white rounded hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                                      title="Edit Transaction"
                                   >
                                      <Pencil className="w-4 h-4"/>
                                   </button>
                                </td>
                            </tr>
                        ))}
                        </tbody>
                    </table>
                </div>
             </div>
        </div>
    );
};

// 6. Reports View
const ReportsView = () => {
    const [data, setData] = useState<any>(null);

    useEffect(() => {
        setData(StorageService.getReportData());
    }, []);

    if (!data) return <div>Loading reports...</div>;

    const pieData = [
        { name: 'Cash', value: data.cashSales, color: '#10b981' },
        { name: 'Digital', value: data.digitalSales, color: '#3b82f6' },
    ];

    return (
        <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800">
                    <p className="text-sm font-bold text-slate-500 uppercase mb-2">Total Sales</p>
                    <p className="text-3xl font-mono font-bold text-slate-800 dark:text-white">${data.totalSales.toFixed(2)}</p>
                    <p className="text-xs text-green-600 mt-2 font-bold">+ Revenue</p>
                </div>
                <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800">
                    <p className="text-sm font-bold text-slate-500 uppercase mb-2">Total Expenses</p>
                    <p className="text-3xl font-mono font-bold text-slate-800 dark:text-white">${data.totalExpenses.toFixed(2)}</p>
                    <p className="text-xs text-red-600 mt-2 font-bold">- Outflow</p>
                </div>
                <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800">
                    <p className="text-sm font-bold text-slate-500 uppercase mb-2">Net Cash Flow</p>
                    <p className="text-3xl font-mono font-bold text-slate-800 dark:text-white">${(data.totalSales - data.totalExpenses).toFixed(2)}</p>
                    <p className="text-xs text-blue-600 mt-2 font-bold">= Profit/Loss</p>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800">
                    <h3 className="font-bold text-slate-800 dark:text-white mb-6 flex items-center gap-2">
                        <PieChart className="w-5 h-5"/> Payment Method Breakdown
                    </h3>
                    <div className="h-64 flex items-center justify-center">
                        <ResponsiveContainer width="100%" height="100%">
                            <RePie width={400} height={400}>
                                <Pie 
                                    data={pieData} 
                                    cx="50%" 
                                    cy="50%" 
                                    innerRadius={60} 
                                    outerRadius={80} 
                                    paddingAngle={5} 
                                    dataKey="value"
                                >
                                    {pieData.map((entry, index) => (
                                        <Cell key={`cell-${index}`} fill={entry.color} />
                                    ))}
                                </Pie>
                                <Tooltip />
                                <Legend />
                            </RePie>
                        </ResponsiveContainer>
                    </div>
                </div>

                <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800">
                    <h3 className="font-bold text-slate-800 dark:text-white mb-6 flex items-center gap-2">
                        <AlertTriangle className="w-5 h-5"/> Shift Discrepancies
                    </h3>
                    <div className="overflow-y-auto max-h-64">
                         <table className="w-full text-sm">
                             <thead className="text-xs text-slate-500 uppercase border-b border-slate-100 dark:border-slate-800">
                                 <tr>
                                     <th className="pb-2 text-left">Date</th>
                                     <th className="pb-2 text-left">Cashier</th>
                                     <th className="pb-2 text-right">Difference</th>
                                 </tr>
                             </thead>
                             <tbody>
                                 {data.discrepancies.length === 0 ? (
                                     <tr><td colSpan={3} className="pt-4 text-center text-slate-400">No discrepancies recorded.</td></tr>
                                 ) : data.discrepancies.map((d: any, i: number) => (
                                     <tr key={i} className="border-b border-slate-50 dark:border-slate-800">
                                         <td className="py-3 text-slate-700 dark:text-slate-300">{d.date}</td>
                                         <td className="py-3 text-slate-700 dark:text-slate-300">{d.cashier}</td>
                                         <td className={`py-3 text-right font-bold font-mono ${d.diff < 0 ? 'text-red-500' : 'text-green-500'}`}>
                                             {d.diff > 0 ? '+' : ''}{d.diff.toFixed(2)}
                                         </td>
                                     </tr>
                                 ))}
                             </tbody>
                         </table>
                    </div>
                </div>
            </div>
        </div>
    );
};

// 7. Ledger View
const LedgerView = () => {
  const [entries, setEntries] = useState<LedgerEntry[]>([]);

  useEffect(() => {
    setEntries(StorageService.getLedger().reverse());
  }, []);

  const accounts = [
    { key: LedgerAccount.CASH_DRAWER, label: 'Cash Drawer', color: '#10b981' },
    { key: LedgerAccount.BANK_ACCOUNT, label: 'Bank', color: '#3b82f6' },
    { key: LedgerAccount.SALES_REVENUE, label: 'Revenue', color: '#8b5cf6' },
    { key: LedgerAccount.CAPITAL, label: 'Capital', color: '#f59e0b' },
  ];

  return (
    <div className="h-full flex flex-col space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {accounts.map(acc => (
          <div key={acc.key} className="bg-white dark:bg-slate-900 p-4 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800">
            <p className="text-xs font-bold text-slate-400 uppercase mb-1">{acc.label}</p>
            <p className="text-2xl font-bold font-mono" style={{ color: acc.color }}>
              ${StorageService.getAccountBalance(acc.key).toFixed(2)}
            </p>
          </div>
        ))}
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 flex-1 overflow-hidden flex flex-col">
        <div className="p-4 border-b border-slate-100 dark:border-slate-800">
          <h3 className="font-bold text-slate-800 dark:text-white">General Ledger</h3>
        </div>
        <div className="overflow-auto flex-1">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-slate-500 uppercase bg-slate-50 dark:bg-slate-800 sticky top-0 z-10">
              <tr>
                <th className="px-6 py-3">Time</th>
                <th className="px-6 py-3">Account</th>
                <th className="px-6 py-3">Description</th>
                <th className="px-6 py-3 text-right">Debit</th>
                <th className="px-6 py-3 text-right">Credit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-900 dark:text-white">
              {entries.map(entry => (
                <tr key={entry.id} className="hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
                  <td className="px-6 py-3 font-mono text-slate-500 dark:text-slate-400">
                    {new Date(entry.timestamp).toLocaleString()}
                  </td>
                  <td className="px-6 py-3">
                    <span className="px-2 py-1 rounded-full text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      {entry.account.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="px-6 py-3 text-slate-700 dark:text-slate-300">{entry.description}</td>
                  <td className="px-6 py-3 text-right font-mono text-slate-600 dark:text-slate-400">
                    {entry.debit > 0 ? `$${entry.debit.toFixed(2)}` : '-'}
                  </td>
                  <td className="px-6 py-3 text-right font-mono text-slate-600 dark:text-slate-400">
                    {entry.credit > 0 ? `$${entry.credit.toFixed(2)}` : '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// --- Network Status Indicator ---
const NetworkStatus = () => {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [isSyncing, setIsSyncing] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Initialize Sync Service
    SyncService.initAutoSync((syncState) => {
      setIsSyncing(syncState);
    });

    // Poll for pending items
    const interval = setInterval(() => {
       const count = StorageService.getUnsyncedTransactions().length;
       setPendingCount(count);
    }, 2000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearInterval(interval);
    };
  }, []);

  let statusColor = 'bg-red-600 text-white';
  let icon = <WifiOff className="w-4 h-4"/>;
  let text = 'Offline';

  if (isOnline) {
      if (isSyncing) {
          statusColor = 'bg-blue-600 text-white';
          icon = <RefreshCw className="w-4 h-4 animate-spin"/>;
          text = 'Syncing...';
      } else if (pendingCount > 0) {
          statusColor = 'bg-orange-500 text-white';
          icon = <CloudOff className="w-4 h-4"/>;
          text = `Pending (${pendingCount})`;
      } else {
          statusColor = 'bg-white dark:bg-slate-800 text-green-600 dark:text-green-400 border border-slate-200 dark:border-slate-700';
          icon = <Cloud className="w-4 h-4"/>;
          text = 'Synced';
      }
  }

  return (
    <div className={`fixed bottom-4 right-4 z-40 px-4 py-2 rounded-full shadow-lg flex items-center gap-2 transition-all duration-300 font-bold text-xs uppercase tracking-wide ${statusColor}`}>
       {icon} {text}
    </div>
  );
};

// --- Main App ---
const App = () => {
  const [activeTab, setActiveTab] = useState(TABS.POS);
  const [currentShift, setCurrentShift] = useState<Shift | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{msg: string, type: 'success' | 'error'} | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [darkMode, setDarkMode] = useState(false);

  // Theme Toggle
  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [darkMode]);

  const showToast = (msg: string, type: 'success' | 'error') => {
    setToast({ msg, type });
  };

  // Initial Load
  useEffect(() => {
    const shiftId = StorageService.getCurrentShiftId();
    if (shiftId) {
      const shift = StorageService.getShift(shiftId);
      if (shift) setCurrentShift(shift);
    }
    setLoading(false);
  }, []);

  const refreshShift = () => {
    const shiftId = StorageService.getCurrentShiftId();
    if (shiftId) {
      const shift = StorageService.getShift(shiftId);
      setCurrentShift(shift || null);
    } else {
      setCurrentShift(null);
    }
  };

  // Nav Button Component
  const NavBtn = ({ id, icon: Icon, label }: any) => (
    <button
      onClick={() => setActiveTab(id)}
      className={`flex flex-col items-center justify-center w-full py-4 px-2 transition-colors duration-200 ${
        activeTab === id 
        ? 'text-blue-600 dark:text-blue-400 bg-blue-50/50 dark:bg-blue-900/20 border-r-2 border-blue-600 dark:border-blue-400' 
        : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
      }`}
    >
      <Icon className="w-6 h-6 mb-1" />
      <span className="text-[10px] font-bold uppercase tracking-wide">{label}</span>
    </button>
  );

  if (loading) return <div className="h-screen w-full flex items-center justify-center bg-slate-50 dark:bg-slate-950"><Loader2 className="w-8 h-8 animate-spin text-blue-600"/></div>;

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-100 dark:bg-slate-950">
      <NetworkStatus />
      {toast && <Toast message={toast.msg} type={toast.type} onClose={() => setToast(null)} />}
      {showHelp && <HelpModal onClose={() => setShowHelp(false)} />}
      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
      
      {/* Sidebar */}
      <div className="w-20 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col items-center shadow-lg z-10">
        <div className="h-20 flex items-center justify-center border-b border-slate-100 dark:border-slate-800 w-full mb-2">
          <div className="w-10 h-10 bg-blue-600 rounded-lg flex items-center justify-center text-white font-bold text-xl shadow-blue-200 dark:shadow-none shadow-lg">
            C
          </div>
        </div>
        
        <div className="flex-1 w-full space-y-2">
          <NavBtn id={TABS.POS} icon={Calculator} label="POS" />
          <NavBtn id={TABS.HISTORY} icon={History} label="History" />
          <NavBtn id={TABS.LEDGER} icon={PieChart} label="Ledger" />
          <NavBtn id={TABS.REPORTS} icon={BarChart3} label="Reports" />
          <div className="border-t border-slate-100 dark:border-slate-800 my-2"></div>
          <NavBtn id={TABS.SHIFT} icon={currentShift ? LogOut : Wallet} label={currentShift ? "Shift" : "Start"} />
        </div>

        <div className="mb-6 flex flex-col gap-4">
           <button onClick={() => setDarkMode(!darkMode)} className="p-2 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
              {darkMode ? <Sun className="w-6 h-6"/> : <Moon className="w-6 h-6"/>}
           </button>
           <button onClick={() => setShowSettings(true)} className="p-2 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors" title="Cloud Settings">
              <Settings className="w-6 h-6"/>
           </button>
           <button onClick={() => setShowHelp(true)} className="p-2 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
              <BookOpen className="w-6 h-6"/>
           </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col h-full overflow-hidden relative">
        {/* Header */}
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between px-8 shadow-sm z-10 transition-colors">
          <h1 className="text-lg font-bold text-slate-800 dark:text-white">
            {activeTab === TABS.POS && 'Point of Sale'}
            {activeTab === TABS.HISTORY && 'Transaction History'}
            {activeTab === TABS.LEDGER && 'Financial Ledger'}
            {activeTab === TABS.REPORTS && 'Business Reports'}
            {activeTab === TABS.SHIFT && 'Shift Management'}
          </h1>
          
          <div className="flex items-center gap-4">
             {currentShift ? (
               <div className="px-3 py-1 bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 rounded-full text-xs font-bold flex items-center gap-2">
                 <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></span>
                 Shift Open: {currentShift.cashierName}
               </div>
             ) : (
               <div className="px-3 py-1 bg-slate-100 dark:bg-slate-800 text-slate-500 rounded-full text-xs font-bold">
                 No Active Shift
               </div>
             )}
          </div>
        </header>

        {/* Content Body */}
        <main className="flex-1 overflow-auto p-6 relative">
          <ErrorBoundary>
            {/* Shift Gatekeeper for POS */}
            {activeTab === TABS.POS && !currentShift ? (
              <div className="flex flex-col items-center justify-center h-full text-slate-400 animate-in zoom-in duration-300">
                  <Wallet className="w-16 h-16 mb-4 opacity-20" />
                  <p>Please open a shift to start selling.</p>
                  <button onClick={() => setActiveTab(TABS.SHIFT)} className="mt-4 text-blue-600 dark:text-blue-400 font-bold hover:underline">Go to Shift Manager</button>
              </div>
            ) : (
              <>
                {activeTab === TABS.POS && currentShift && (
                  <POS currentShift={currentShift} showToast={showToast} />
                )}
                
                {activeTab === TABS.HISTORY && (
                  <HistoryView />
                )}

                {activeTab === TABS.LEDGER && <LedgerView />}

                {activeTab === TABS.REPORTS && <ReportsView />}
                
                {activeTab === TABS.SHIFT && (
                  <ShiftManager currentShift={currentShift} onShiftChange={refreshShift} showToast={showToast} />
                )}
              </>
            )}
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
};

export default App;
