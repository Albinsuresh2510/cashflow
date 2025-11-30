import { StorageService } from './storage';
import { SupabaseService } from './supabase';

export const SyncService = {
  /**
   * Tries to push unsynced transactions to the cloud (Supabase).
   */
  syncNow: async (): Promise<boolean> => {
    if (!navigator.onLine) return false;

    const unsynced = StorageService.getUnsyncedTransactions();
    if (unsynced.length === 0) return true;

    try {
      if (SupabaseService.isConfigured()) {
        console.log(`Syncing ${unsynced.length} items to Supabase...`);
        const { error } = await SupabaseService.uploadTransactions(unsynced);
        
        if (error) {
          console.error("Supabase Sync Failed:", error);
          // If auth error or config error, we might want to stop retrying, but for now we just return false
          return false;
        }

        const successIds = unsynced.map(t => t.id);
        StorageService.markTransactionsAsSynced(successIds);
        return true;
      } else {
        // Fallback / Mock behavior if no cloud configured
        // We act like it synced to "local cloud" just to clear the pending status for the demo
        // In a real app, you might want to keep them pending until real cloud is added.
        console.log("Cloud not configured. Treating as local-only (Simulating Sync).");
        await new Promise(r => setTimeout(r, 800)); // Fake network delay
        const successIds = unsynced.map(t => t.id);
        StorageService.markTransactionsAsSynced(successIds);
        return true;
      }
    } catch (error) {
      console.error('Sync error:', error);
      return false;
    }
  },

  /**
   * Sets up listeners to auto-sync when network returns.
   */
  initAutoSync: (onSyncStatusChange?: (isSyncing: boolean) => void) => {
    const attemptSync = async () => {
      if (onSyncStatusChange) onSyncStatusChange(true);
      await SyncService.syncNow();
      if (onSyncStatusChange) onSyncStatusChange(false);
    };

    window.addEventListener('online', attemptSync);
    
    // Also try immediately on load
    attemptSync();

    // Periodic sync
    setInterval(attemptSync, 60000);
  }
};