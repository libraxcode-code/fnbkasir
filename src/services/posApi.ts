import type {
  BackupFileInfo,
  BootstrapState,
  CheckoutRequest,
  CrossPeriodReport,
  MonthEndClosingPreview,
  MonthEndClosingResult,
  Period,
  Product,
  ProductInput,
  ProductRecipe,
  RecipeItemInput,
  StockAdjustmentRequest,
  StockLog,
  StoreSettings,
  TransactionDetail,
} from '../types/pos';
import { BrowserMultiDbEngine } from './browserDbEngine';

type TauriInvokeFn = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

declare global {
  interface Window {
    __TAURI_INTERNALS__?: {
      invoke: TauriInvokeFn;
    };
  }
}

export function isTauriDesktopRuntime(): boolean {
  return typeof window !== 'undefined' && typeof window.__TAURI_INTERNALS__?.invoke === 'function';
}

let browserEngineSingleton: BrowserMultiDbEngine | null = null;

function getBrowserEngine(): BrowserMultiDbEngine {
  if (!browserEngineSingleton) {
    browserEngineSingleton = new BrowserMultiDbEngine(true);
  }
  return browserEngineSingleton;
}

async function invokeTauri<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!window.__TAURI_INTERNALS__?.invoke) {
    throw new Error('Runtime Tauri tidak tersedia.');
  }
  return window.__TAURI_INTERNALS__.invoke<T>(cmd, args);
}

export const posApi = {
  async getBootstrapState(): Promise<BootstrapState> {
    if (isTauriDesktopRuntime()) {
      return invokeTauri<BootstrapState>('get_bootstrap_state');
    }
    return getBrowserEngine().getBootstrapState();
  },

  async processCheckout(request: CheckoutRequest): Promise<TransactionDetail> {
    if (isTauriDesktopRuntime()) {
      return invokeTauri<TransactionDetail>('process_checkout', { request });
    }
    return getBrowserEngine().processCheckout(request);
  },

  async saveProduct(input: ProductInput): Promise<Product[]> {
    if (isTauriDesktopRuntime()) {
      return invokeTauri<Product[]>('save_product', { input });
    }
    return getBrowserEngine().saveProduct(input);
  },

  async deleteProduct(productId: number): Promise<Product[]> {
    if (isTauriDesktopRuntime()) {
      return invokeTauri<Product[]>('delete_product', { productId });
    }
    return getBrowserEngine().deleteProduct(productId);
  },

  async saveProductRecipes(
    menuProductId: number,
    items: RecipeItemInput[]
  ): Promise<ProductRecipe[]> {
    if (isTauriDesktopRuntime()) {
      return invokeTauri<ProductRecipe[]>('save_product_recipes', { menuProductId, items });
    }
    return getBrowserEngine().saveProductRecipes(menuProductId, items);
  },

  async recordStockAdjustment(request: StockAdjustmentRequest): Promise<Product[]> {
    if (isTauriDesktopRuntime()) {
      return invokeTauri<Product[]>('record_stock_adjustment', { request });
    }
    return getBrowserEngine().recordStockAdjustment(request);
  },

  async getPeriods(): Promise<Period[]> {
    if (isTauriDesktopRuntime()) {
      return invokeTauri<Period[]>('get_periods');
    }
    return getBrowserEngine().getBootstrapState().periods;
  },

  async getCrossPeriodReport(scope: string, txTypeFilter?: string): Promise<CrossPeriodReport> {
    if (isTauriDesktopRuntime()) {
      return invokeTauri<CrossPeriodReport>('get_cross_period_report', {
        scope,
        txTypeFilter: txTypeFilter && txTypeFilter !== 'ALL' ? txTypeFilter : null,
      });
    }
    return getBrowserEngine().getCrossPeriodReport(scope, txTypeFilter);
  },

  async getTransactionDetail(
    periodCode: string,
    transactionId: number
  ): Promise<TransactionDetail> {
    if (isTauriDesktopRuntime()) {
      return invokeTauri<TransactionDetail>('get_transaction_detail', {
        periodCode,
        transactionId,
      });
    }
    return getBrowserEngine().getTransactionDetail(periodCode, transactionId);
  },

  async getCrossMonthStockCard(scope: string, productSku?: string): Promise<StockLog[]> {
    if (isTauriDesktopRuntime()) {
      return invokeTauri<StockLog[]>('get_cross_month_stock_card', {
        scope,
        productSku: productSku && productSku !== 'ALL' ? productSku : null,
      });
    }
    return getBrowserEngine().getCrossMonthStockCard(scope, productSku);
  },

  async getMonthEndClosingPreview(): Promise<MonthEndClosingPreview> {
    if (isTauriDesktopRuntime()) {
      return invokeTauri<MonthEndClosingPreview>('get_month_end_closing_preview');
    }
    return getBrowserEngine().getMonthEndClosingPreview();
  },

  async executeMonthEndClosing(cartIsEmpty: boolean): Promise<MonthEndClosingResult> {
    if (isTauriDesktopRuntime()) {
      return invokeTauri<MonthEndClosingResult>('execute_month_end_closing', { cartIsEmpty });
    }
    return getBrowserEngine().executeMonthEndClosing(cartIsEmpty);
  },

  async listBackups(): Promise<BackupFileInfo[]> {
    if (isTauriDesktopRuntime()) {
      return invokeTauri<BackupFileInfo[]>('list_backups');
    }
    return getBrowserEngine().listBackups();
  },

  async updateStoreSettings(settings: StoreSettings): Promise<StoreSettings> {
    if (isTauriDesktopRuntime()) {
      return invokeTauri<StoreSettings>('update_store_settings', { settings });
    }
    return getBrowserEngine().updateStoreSettings(settings);
  },

  async setAutostartEnabled(enabled: boolean): Promise<boolean> {
    if (isTauriDesktopRuntime()) {
      return invokeTauri<boolean>('set_autostart_enabled', { enabled });
    }
    return getBrowserEngine().setAutostartEnabled(enabled);
  },

  async openDataFolder(): Promise<{ openedInOs: boolean; path: string }> {
    if (isTauriDesktopRuntime()) {
      await invokeTauri<void>('open_data_folder');
      const state = await invokeTauri<BootstrapState>('get_bootstrap_state');
      return { openedInOs: true, path: state.systemPaths.appLocalDataDir };
    }
    const paths = getBrowserEngine().getSystemPaths();
    return { openedInOs: false, path: paths.appLocalDataDir };
  },
};
