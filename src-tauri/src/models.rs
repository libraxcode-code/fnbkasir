use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Period {
    pub id: i64,
    pub period_code: String,
    pub period_label: String,
    pub db_filename: String,
    pub status: String, // "ACTIVE" | "CLOSED"
    pub opened_at: String,
    pub closed_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MonthlySummary {
    pub id: i64,
    pub period_code: String,
    pub total_sales_revenue: f64,
    pub total_hpp: f64,
    pub total_gross_profit: f64,
    pub total_staff_meal_hpp: f64,
    pub total_waste_hpp: f64,
    pub closing_inventory_value: f64,
    pub transaction_count: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoreSettings {
    pub id: i64,
    pub store_name: String,
    pub address: String,
    pub phone: String,
    pub receipt_footer: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Category {
    pub id: i64,
    pub name: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Product {
    pub id: i64,
    pub sku: String,
    pub name: String,
    pub category_id: i64,
    pub category_name: String,
    pub product_type: String, // "MENU" | "RAW_MATERIAL"
    pub buy_price: f64,
    pub sell_price: f64,
    pub stock: f64,
    pub min_stock: f64,
    pub unit: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductRecipe {
    pub id: i64,
    pub menu_product_id: i64,
    pub ingredient_product_id: i64,
    pub ingredient_name: String,
    pub ingredient_unit: String,
    pub ingredient_buy_price: f64,
    pub qty_needed: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransactionRecord {
    pub id: i64,
    pub period_code: String,
    pub invoice_number: String,
    pub transaction_type: String, // "SALE" | "STAFF_MEAL" | "WASTE"
    pub total_amount: f64,
    pub total_hpp: f64,
    pub total_profit: f64,
    pub discount: f64,
    pub payment_method: String,
    pub cash_received: f64,
    pub change_amount: f64,
    pub notes: String,
    pub created_at: String,
    pub item_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransactionItem {
    pub id: i64,
    pub transaction_id: i64,
    pub product_id: i64,
    pub product_name_snapshot: String,
    pub qty: f64,
    pub buy_price_snapshot: f64,
    pub sell_price_snapshot: f64,
    pub subtotal: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransactionDetail {
    pub transaction: TransactionRecord,
    pub items: Vec<TransactionItem>,
    pub store_settings: StoreSettings,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StockLog {
    pub id: i64,
    pub period_code: String,
    pub product_id: i64,
    pub product_sku: String,
    pub product_name: String,
    pub product_unit: String,
    pub log_type: String, // "OPENING_BALANCE" | "IN" | "SALE" | "STAFF_MEAL" | "WASTE" | "ADJUSTMENT"
    pub qty_change: f64,
    pub stock_before: f64,
    pub stock_after: f64,
    pub notes: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckoutItemInput {
    pub product_id: i64,
    pub qty: f64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckoutRequest {
    pub transaction_type: String, // "SALE" | "STAFF_MEAL" | "WASTE"
    pub items: Vec<CheckoutItemInput>,
    pub discount: f64,
    pub payment_method: String,
    pub cash_received: f64,
    pub notes: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductInput {
    pub id: Option<i64>,
    pub sku: String,
    pub name: String,
    pub category_id: i64,
    pub product_type: String,
    pub buy_price: f64,
    pub sell_price: f64,
    pub stock: f64,
    pub min_stock: f64,
    pub unit: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecipeItemInput {
    pub ingredient_product_id: i64,
    pub qty_needed: f64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StockAdjustmentRequest {
    pub product_id: i64,
    pub log_type: String, // "IN" | "ADJUSTMENT" | "WASTE"
    pub qty_change: f64,
    pub notes: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MonthEndClosingPreview {
    pub active_period: Period,
    pub next_period_code: String,
    pub next_period_label: String,
    pub next_db_filename: String,
    pub total_sales_revenue: f64,
    pub total_hpp: f64,
    pub total_gross_profit: f64,
    pub total_staff_meal_hpp: f64,
    pub total_waste_hpp: f64,
    pub closing_inventory_value: f64,
    pub transaction_count: i64,
    pub products_to_carry_over: i64,
    pub low_stock_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MonthEndClosingResult {
    pub closed_period: Period,
    pub new_active_period: Period,
    pub backup_filename: String,
    pub backup_full_path: String,
    pub summary: MonthlySummary,
    pub carried_over_products: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PeriodBreakdownRow {
    pub period_code: String,
    pub period_label: String,
    pub status: String,
    pub total_sales_revenue: f64,
    pub total_hpp: f64,
    pub total_gross_profit: f64,
    pub total_staff_meal_hpp: f64,
    pub total_waste_hpp: f64,
    pub transaction_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrossPeriodReport {
    pub scope: String, // "ALL" or specific period_code like "2026-12"
    pub total_sales_revenue: f64,
    pub total_hpp: f64,
    pub total_gross_profit: f64,
    pub total_staff_meal_hpp: f64,
    pub total_waste_hpp: f64,
    pub net_operational_profit: f64,
    pub transaction_count: i64,
    pub sale_count: i64,
    pub staff_meal_count: i64,
    pub waste_count: i64,
    pub period_breakdowns: Vec<PeriodBreakdownRow>,
    pub transactions: Vec<TransactionRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupFileInfo {
    pub filename: String,
    pub full_path: String,
    pub size_bytes: u64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemPathsInfo {
    pub app_local_data_dir: String,
    pub data_dir: String,
    pub backups_dir: String,
    pub master_index_path: String,
    pub active_db_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BootstrapState {
    pub active_period: Period,
    pub periods: Vec<Period>,
    pub store_settings: StoreSettings,
    pub categories: Vec<Category>,
    pub products: Vec<Product>,
    pub recipes: Vec<ProductRecipe>,
    pub system_paths: SystemPathsInfo,
    pub autostart_enabled: bool,
}
