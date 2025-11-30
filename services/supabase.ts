import { createClient } from '@supabase/supabase-js';
import { Transaction } from '../types';

const STORAGE_KEY = 'cfm_supabase_config';

const getClient = () => {
  // 1. Try Environment Variables (Build time)
  let url = process.env.SUPABASE_URL;
  let key = process.env.SUPABASE_ANON_KEY;

  // 2. Try Local Storage (Runtime / User Settings)
  try {
    const localConfig = localStorage.getItem(STORAGE_KEY);
    if (localConfig) {
      const parsed = JSON.parse(localConfig);
      if (parsed.url && parsed.key) {
        url = parsed.url;
        key = parsed.key;
      }
    }
  } catch (e) {
    // ignore
  }

  if (url && key) {
    return createClient(url, key);
  }
  return null;
};

export const SupabaseService = {
  saveConfig: (url: string, key: string) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ url, key }));
    window.location.reload(); // Reload to re-init client
  },

  getConfig: () => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    } catch { 
      return {}; 
    }
  },

  isConfigured: () => !!getClient(),

  uploadTransactions: async (transactions: Transaction[]) => {
    const supabase = getClient();
    if (!supabase) return { error: 'Supabase not configured' };
    
    // Sanitize data before sending (remove local-only fields if needed)
    const payload = transactions.map(t => ({
      id: t.id,
      shiftId: t.shiftId,
      timestamp: t.timestamp,
      amount: t.amount,
      description: t.description,
      type: t.type,
      method: t.method,
      category: t.category,
      paymentReference: t.paymentReference,
      externalInvoiceId: t.externalInvoiceId,
      splitDetails: t.splitDetails,
      receiptUrl: t.receiptUrl
      // we don't send 'synced' boolean to DB usually
    }));

    const { data, error } = await supabase
      .from('transactions')
      .upsert(payload, { onConflict: 'id' });
      
    return { data, error };
  }
};
