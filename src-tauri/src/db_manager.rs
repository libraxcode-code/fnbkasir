use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, RwLock};

use chrono::{Datelike, Local};
use rusqlite::{params, Connection, OpenFlags};
use thiserror::Error;

use crate::models::{
    BackupFileInfo, MonthEndClosingPreview, MonthEndClosingResult, MonthlySummary, Period,
    SystemPathsInfo,
};

#[derive(Debug, Error)]
pub enum DbError {
    #[error("Kesalahan database SQLite: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("Kesalahan sistem file: {0}")]
    Io(#[from] std::io::Error),
    #[error("Kunci sinkronisasi database gagal diperoleh: {0}")]
    Lock(String),
    #[error("Validasi gagal: {0}")]
    Validation(String),
    #[error("Data tidak ditemukan: {0}")]
    NotFound(String),
}

pub type DbResult<T> = Result<T, DbError>;

pub struct ActiveDbState {
    pub period: Period,
    pub conn: Mutex<Connection>,
}

pub struct DbManager {
    pub app_local_data_dir: PathBuf,
    pub data_dir: PathBuf,
    pub backups_dir: PathBuf,
    pub master_index_path: PathBuf,
    pub master_conn: Mutex<Connection>,
    pub active: Arc<RwLock<ActiveDbState>>,
}

impl DbManager {
    pub fn initialize(app_local_data_dir: PathBuf) -> DbResult<Self> {
        let data_dir = app_local_data_dir.join("data");
        let backups_dir = app_local_data_dir.join("backups");

        fs::create_dir_all(&data_dir)?;
        fs::create_dir_all(&backups_dir)?;

        let master_index_path = data_dir.join("master_index.db");
        let master_conn = Self::open_rw_connection(&master_index_path)?;
        Self::migrate_master_index(&master_conn)?;

        let active_period = match Self::fetch_active_period(&master_conn)? {
            Some(period) => period,
            None => {
                let now = Local::now();
                let period_code = format!("{:04}-{:02}", now.year(), now.month());
                let period_label = format_period_label_id(now.year(), now.month());
                let db_filename = format!("pos_{:04}_{:02}.db", now.year(), now.month());
                let opened_at = now.format("%Y-%m-%d %H:%M:%S").to_string();

                let active_db_path = data_dir.join(&db_filename);
                let conn = Self::open_rw_connection(&active_db_path)?;
                Self::migrate_monthly_db(&conn)?;
                Self::seed_initial_store_if_empty(&conn)?;
                drop(conn);

                master_conn.execute(
                    "INSERT INTO periods (period_code, period_label, db_filename, status, opened_at, closed_at)
                     VALUES (?1, ?2, ?3, 'ACTIVE', ?4, NULL)",
                    params![period_code, period_label, db_filename, opened_at],
                )?;

                Self::fetch_active_period(&master_conn)?
                    .ok_or_else(|| DbError::NotFound("Periode aktif gagal dibuat".to_string()))?
            }
        };

        let active_db_path = data_dir.join(&active_period.db_filename);
        let active_conn = Self::open_rw_connection(&active_db_path)?;
        Self::migrate_monthly_db(&active_conn)?;
        Self::seed_initial_store_if_empty(&active_conn)?;

        Ok(Self {
            app_local_data_dir,
            data_dir,
            backups_dir,
            master_index_path,
            master_conn: Mutex::new(master_conn),
            active: Arc::new(RwLock::new(ActiveDbState {
                period: active_period,
                conn: Mutex::new(active_conn),
            })),
        })
    }

    pub fn open_rw_connection(path: &Path) -> DbResult<Connection> {
        let conn = Connection::open_with_flags(
            path,
            OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_CREATE,
        )?;
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA foreign_keys = ON;
             PRAGMA synchronous = NORMAL;
             PRAGMA busy_timeout = 5000;",
        )?;
        Ok(conn)
    }

    pub fn open_readonly_period_conn(&self, db_filename: &str) -> DbResult<Connection> {
        let path = self.data_dir.join(db_filename);
        if !path.exists() {
            return Err(DbError::NotFound(format!(
                "File database arsip tidak ditemukan: {}",
                db_filename
            )));
        }
        let conn = Connection::open_with_flags(&path, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
        conn.execute_batch("PRAGMA query_only = ON; PRAGMA busy_timeout = 5000;")?;
        Ok(conn)
    }

    pub fn migrate_master_index(conn: &Connection) -> DbResult<()> {
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS periods (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                period_code TEXT NOT NULL UNIQUE,
                period_label TEXT NOT NULL,
                db_filename TEXT NOT NULL UNIQUE,
                status TEXT NOT NULL CHECK(status IN ('ACTIVE', 'CLOSED')),
                opened_at TEXT NOT NULL,
                closed_at TEXT
            );

            CREATE TABLE IF NOT EXISTS monthly_summaries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                period_code TEXT NOT NULL UNIQUE,
                total_sales_revenue REAL NOT NULL DEFAULT 0,
                total_hpp REAL NOT NULL DEFAULT 0,
                total_gross_profit REAL NOT NULL DEFAULT 0,
                total_staff_meal_hpp REAL NOT NULL DEFAULT 0,
                total_waste_hpp REAL NOT NULL DEFAULT 0,
                closing_inventory_value REAL NOT NULL DEFAULT 0,
                transaction_count INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_periods_status ON periods(status);
            CREATE INDEX IF NOT EXISTS idx_summaries_period ON monthly_summaries(period_code);",
        )?;
        Ok(())
    }

    pub fn migrate_monthly_db(conn: &Connection) -> DbResult<()> {
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS store_settings (
                id INTEGER PRIMARY KEY CHECK(id = 1),
                store_name TEXT NOT NULL,
                address TEXT NOT NULL,
                phone TEXT NOT NULL,
                receipt_footer TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS categories (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS products (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                sku TEXT NOT NULL UNIQUE,
                name TEXT NOT NULL,
                category_id INTEGER NOT NULL,
                product_type TEXT NOT NULL CHECK(product_type IN ('MENU', 'RAW_MATERIAL')),
                buy_price REAL NOT NULL DEFAULT 0,
                sell_price REAL NOT NULL DEFAULT 0,
                stock REAL NOT NULL DEFAULT 0,
                min_stock REAL NOT NULL DEFAULT 0,
                unit TEXT NOT NULL DEFAULT 'pcs',
                updated_at TEXT NOT NULL,
                FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT
            );

            CREATE TABLE IF NOT EXISTS product_recipes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                menu_product_id INTEGER NOT NULL,
                ingredient_product_id INTEGER NOT NULL,
                qty_needed REAL NOT NULL CHECK(qty_needed > 0),
                UNIQUE(menu_product_id, ingredient_product_id),
                FOREIGN KEY (menu_product_id) REFERENCES products(id) ON DELETE CASCADE,
                FOREIGN KEY (ingredient_product_id) REFERENCES products(id) ON DELETE RESTRICT
            );

            CREATE TABLE IF NOT EXISTS transactions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                invoice_number TEXT NOT NULL UNIQUE,
                transaction_type TEXT NOT NULL CHECK(transaction_type IN ('SALE', 'STAFF_MEAL', 'WASTE')),
                total_amount REAL NOT NULL DEFAULT 0,
                total_hpp REAL NOT NULL DEFAULT 0,
                total_profit REAL NOT NULL DEFAULT 0,
                discount REAL NOT NULL DEFAULT 0,
                payment_method TEXT NOT NULL,
                cash_received REAL NOT NULL DEFAULT 0,
                change_amount REAL NOT NULL DEFAULT 0,
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS transaction_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                transaction_id INTEGER NOT NULL,
                product_id INTEGER NOT NULL,
                product_name_snapshot TEXT NOT NULL,
                qty REAL NOT NULL,
                buy_price_snapshot REAL NOT NULL,
                sell_price_snapshot REAL NOT NULL,
                subtotal REAL NOT NULL,
                FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS stock_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                product_id INTEGER NOT NULL,
                type TEXT NOT NULL CHECK(type IN ('OPENING_BALANCE', 'IN', 'SALE', 'STAFF_MEAL', 'WASTE', 'ADJUSTMENT')),
                qty_change REAL NOT NULL,
                stock_before REAL NOT NULL,
                stock_after REAL NOT NULL,
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_products_type ON products(product_type);
            CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
            CREATE INDEX IF NOT EXISTS idx_tx_type_created ON transactions(transaction_type, created_at);
            CREATE INDEX IF NOT EXISTS idx_tx_items_tx_id ON transaction_items(transaction_id);
            CREATE INDEX IF NOT EXISTS idx_stock_logs_product_created ON stock_logs(product_id, created_at);",
        )?;
        Ok(())
    }

    fn seed_initial_store_if_empty(conn: &Connection) -> DbResult<()> {
        let now = Local::now().format("%Y-%m-%d %H:%M:%S").to_string();

        conn.execute(
            "INSERT OR IGNORE INTO store_settings (id, store_name, address, phone, receipt_footer)
             VALUES (1, 'KEDAI KOPI & MIE NUSANTARA', 'Jl. Sudirman Kav. 48, Jakarta Pusat', '021-5588-9021', 'Terima kasih telah berkunjung. Barang yang sudah dibeli tidak dapat ditukar.')",
            [],
        )?;

        let cat_count: i64 =
            conn.query_row("SELECT COUNT(*) FROM categories", [], |r| r.get(0))?;
        if cat_count == 0 {
            let defaults = ["Makanan Berat", "Kopi & Espresso", "Minuman Non-Kopi", "Snack", "Bahan Baku"];
            for name in defaults {
                conn.execute(
                    "INSERT OR IGNORE INTO categories (name, created_at) VALUES (?1, ?2)",
                    params![name, now],
                )?;
            }
        }
        Ok(())
    }

    pub fn fetch_active_period(master_conn: &Connection) -> DbResult<Option<Period>> {
        let mut stmt = master_conn.prepare(
            "SELECT id, period_code, period_label, db_filename, status, opened_at, closed_at
             FROM periods WHERE status = 'ACTIVE' ORDER BY id DESC LIMIT 1",
        )?;
        let mut rows = stmt.query([])?;
        if let Some(row) = rows.next()? {
            Ok(Some(Period {
                id: row.get(0)?,
                period_code: row.get(1)?,
                period_label: row.get(2)?,
                db_filename: row.get(3)?,
                status: row.get(4)?,
                opened_at: row.get(5)?,
                closed_at: row.get(6)?,
            }))
        } else {
            Ok(None)
        }
    }

    pub fn list_periods(&self) -> DbResult<Vec<Period>> {
        let master = self
            .master_conn
            .lock()
            .map_err(|e| DbError::Lock(e.to_string()))?;
        let mut stmt = master.prepare(
            "SELECT id, period_code, period_label, db_filename, status, opened_at, closed_at
             FROM periods ORDER BY period_code DESC",
        )?;
        let iter = stmt.query_map([], |row| {
            Ok(Period {
                id: row.get(0)?,
                period_code: row.get(1)?,
                period_label: row.get(2)?,
                db_filename: row.get(3)?,
                status: row.get(4)?,
                opened_at: row.get(5)?,
                closed_at: row.get(6)?,
            })
        })?;
        let mut result = Vec::new();
        for item in iter {
            result.push(item?);
        }
        Ok(result)
    }

    pub fn get_active_period(&self) -> DbResult<Period> {
        let guard = self
            .active
            .read()
            .map_err(|e| DbError::Lock(e.to_string()))?;
        Ok(guard.period.clone())
    }

    pub fn get_system_paths(&self) -> DbResult<SystemPathsInfo> {
        let active_period = self.get_active_period()?;
        Ok(SystemPathsInfo {
            app_local_data_dir: self.app_local_data_dir.to_string_lossy().to_string(),
            data_dir: self.data_dir.to_string_lossy().to_string(),
            backups_dir: self.backups_dir.to_string_lossy().to_string(),
            master_index_path: self.master_index_path.to_string_lossy().to_string(),
            active_db_path: self
                .data_dir
                .join(&active_period.db_filename)
                .to_string_lossy()
                .to_string(),
        })
    }

    pub fn list_backups(&self) -> DbResult<Vec<BackupFileInfo>> {
        let mut backups = Vec::new();
        if self.backups_dir.exists() {
            for entry in fs::read_dir(&self.backups_dir)? {
                let entry = entry?;
                let path = entry.path();
                if path.extension().and_then(|s| s.to_str()) == Some("db") {
                    let meta = entry.metadata()?;
                    let modified_str = meta
                        .modified()
                        .ok()
                        .map(|st| {
                            let dt: chrono::DateTime<Local> = st.into();
                            dt.format("%Y-%m-%d %H:%M:%S").to_string()
                        })
                        .unwrap_or_else(|| "-".to_string());
                    backups.push(BackupFileInfo {
                        filename: entry.file_name().to_string_lossy().to_string(),
                        full_path: path.to_string_lossy().to_string(),
                        size_bytes: meta.len(),
                        created_at: modified_str,
                    });
                }
            }
        }
        backups.sort_by(|a, b| b.filename.cmp(&a.filename));
        Ok(backups)
    }

    /// Hitung nilai aset persediaan riil (Bahan Baku + Menu non-resep BOM) agar tidak double-counting.
    pub fn compute_closing_inventory_value(conn: &Connection) -> DbResult<f64> {
        Ok(conn.query_row(
            "SELECT COALESCE(SUM(
                CASE
                    WHEN stock > 0 AND (
                        product_type = 'RAW_MATERIAL'
                        OR NOT EXISTS (
                            SELECT 1 FROM product_recipes pr WHERE pr.menu_product_id = products.id
                        )
                    )
                    THEN stock * buy_price
                    ELSE 0
                END
            ), 0) FROM products",
            [],
            |r| r.get(0),
        )?)
    }

    pub fn get_month_end_closing_preview(&self) -> DbResult<MonthEndClosingPreview> {
        let active_guard = self
            .active
            .read()
            .map_err(|e| DbError::Lock(e.to_string()))?;
        let conn = active_guard
            .conn
            .lock()
            .map_err(|e| DbError::Lock(e.to_string()))?;

        let (next_code, next_label, next_filename) =
            compute_next_period(&active_guard.period.period_code)?;

        let (sales_rev, total_hpp, gross_profit, staff_meal_hpp, waste_hpp, tx_count): (
            f64,
            f64,
            f64,
            f64,
            f64,
            i64,
        ) = conn.query_row(
            "SELECT
                COALESCE(SUM(CASE WHEN transaction_type = 'SALE' THEN total_amount ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN transaction_type = 'SALE' THEN total_hpp ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN transaction_type = 'SALE' THEN total_profit ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN transaction_type = 'STAFF_MEAL' THEN total_hpp ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN transaction_type = 'WASTE' THEN total_hpp ELSE 0 END), 0),
                COUNT(*)
             FROM transactions",
            [],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)),
        )?;

        let closing_inventory_value = Self::compute_closing_inventory_value(&conn)?;
        let (products_to_carry_over, low_stock_count): (i64, i64) = conn.query_row(
            "SELECT
                COUNT(*),
                COALESCE(SUM(CASE WHEN stock <= min_stock THEN 1 ELSE 0 END), 0)
             FROM products",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;

        Ok(MonthEndClosingPreview {
            active_period: active_guard.period.clone(),
            next_period_code: next_code,
            next_period_label: next_label,
            next_db_filename: next_filename,
            total_sales_revenue: sales_rev,
            total_hpp,
            total_gross_profit: gross_profit,
            total_staff_meal_hpp: staff_meal_hpp,
            total_waste_hpp: waste_hpp,
            closing_inventory_value,
            transaction_count: tx_count,
            products_to_carry_over,
            low_stock_count,
        })
    }

    /// Proses Tutup Bulan Atomik:
    /// 1. Validasi keranjang kasir kosong
    /// 2. Flush WAL & salin DB aktif ke backups/pos_YYYY_MM_closed_TIMESTAMP.db
    /// 3. Hitung rekap akhir bulan -> simpan ke monthly_summaries & tandai CLOSED di master_index.db
    /// 4. Buat DB baru pos_YYYY_NEXT_MM.db, migrasi skema, salin master data (categories, products + stok akhir, product_recipes, store_settings) dalam satu transaksi atomik
    /// 5. Catat OPENING_BALANCE di stock_logs bulan baru, transaksi kosong (invoice mulai dari INV-YYYYMM-0001)
    /// 6. Hot-swap pointer koneksi aktif di RwLock tanpa restart aplikasi
    pub fn execute_month_end_closing(&self, cart_is_empty: bool) -> DbResult<MonthEndClosingResult> {
        if !cart_is_empty {
            return Err(DbError::Validation(
                "Keranjang kasir masih berisi item. Selesaikan atau kosongkan keranjang sebelum Tutup Bulan."
                    .to_string(),
            ));
        }

        // Acquire write lock so no concurrent POS checkout runs mid-closing
        let mut active_guard = self
            .active
            .write()
            .map_err(|e| DbError::Lock(e.to_string()))?;

        let old_period = active_guard.period.clone();
        let (next_code, next_label, next_filename) = compute_next_period(&old_period.period_code)?;
        let now = Local::now();
        let now_str = now.format("%Y-%m-%d %H:%M:%S").to_string();
        let backup_ts = now.format("%Y%m%d_%H%M%S").to_string();

        // Step 1 & 2: Compute closing summary and flush WAL before copying backup file
        let (
            sales_rev,
            total_hpp,
            gross_profit,
            staff_meal_hpp,
            waste_hpp,
            tx_count,
            closing_inv_value,
            settings_snapshot,
            categories_snapshot,
            products_snapshot,
            recipes_snapshot,
        ) = {
            let old_conn = active_guard
                .conn
                .lock()
                .map_err(|e| DbError::Lock(e.to_string()))?;

            // Flush WAL so single .db file backup is 100% consistent
            let _ = old_conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");

            let metrics: (f64, f64, f64, f64, f64, i64) = old_conn.query_row(
                "SELECT
                    COALESCE(SUM(CASE WHEN transaction_type = 'SALE' THEN total_amount ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN transaction_type = 'SALE' THEN total_hpp ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN transaction_type = 'SALE' THEN total_profit ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN transaction_type = 'STAFF_MEAL' THEN total_hpp ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN transaction_type = 'WASTE' THEN total_hpp ELSE 0 END), 0),
                    COUNT(*)
                 FROM transactions",
                [],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)),
            )?;

            let closing_inv_value = Self::compute_closing_inventory_value(&old_conn)?;

            let settings: (i64, String, String, String, String) = old_conn.query_row(
                "SELECT id, store_name, address, phone, receipt_footer FROM store_settings WHERE id = 1",
                [],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
            )?;

            let mut cat_stmt =
                old_conn.prepare("SELECT id, name, created_at FROM categories ORDER BY id ASC")?;
            let categories: Vec<(i64, String, String)> = cat_stmt
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
                .collect::<Result<Vec<_>, _>>()?;

            let mut prod_stmt = old_conn.prepare(
                "SELECT id, sku, name, category_id, product_type, buy_price, sell_price, stock, min_stock, unit, updated_at
                 FROM products ORDER BY id ASC",
            )?;
            let products: Vec<(i64, String, String, i64, String, f64, f64, f64, f64, String, String)> =
                prod_stmt
                    .query_map([], |r| {
                        Ok((
                            r.get(0)?,
                            r.get(1)?,
                            r.get(2)?,
                            r.get(3)?,
                            r.get(4)?,
                            r.get(5)?,
                            r.get(6)?,
                            r.get(7)?,
                            r.get(8)?,
                            r.get(9)?,
                            r.get(10)?,
                        ))
                    })?
                    .collect::<Result<Vec<_>, _>>()?;

            let mut rec_stmt = old_conn.prepare(
                "SELECT id, menu_product_id, ingredient_product_id, qty_needed
                 FROM product_recipes ORDER BY id ASC",
            )?;
            let recipes: Vec<(i64, i64, i64, f64)> = rec_stmt
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?
                .collect::<Result<Vec<_>, _>>()?;

            (
                metrics.0,
                metrics.1,
                metrics.2,
                metrics.3,
                metrics.4,
                metrics.5,
                closing_inv_value,
                settings,
                categories,
                products,
                recipes,
            )
        };

        // Copy active DB to backups/
        let old_db_path = self.data_dir.join(&old_period.db_filename);
        let period_slug = old_period.period_code.replace('-', "_");
        let backup_filename = format!("pos_{}_closed_{}.db", period_slug, backup_ts);
        let backup_full_path = self.backups_dir.join(&backup_filename);
        fs::copy(&old_db_path, &backup_full_path)?;

        // Step 3: Create & populate new monthly DB atomically before mutating master_index.db
        let new_db_path = self.data_dir.join(&next_filename);
        if new_db_path.exists() {
            return Err(DbError::Validation(format!(
                "Database periode baru {} sudah ada di disk.",
                next_filename
            )));
        }

        let mut new_conn = Self::open_rw_connection(&new_db_path)?;
        Self::migrate_monthly_db(&new_conn)?;

        let carried_over_products = products_snapshot.len() as i64;
        {
            let tx = new_conn.transaction()?;
            tx.execute(
                "INSERT INTO store_settings (id, store_name, address, phone, receipt_footer)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![
                    settings_snapshot.0,
                    settings_snapshot.1,
                    settings_snapshot.2,
                    settings_snapshot.3,
                    settings_snapshot.4
                ],
            )?;

            for (id, name, created_at) in &categories_snapshot {
                tx.execute(
                    "INSERT INTO categories (id, name, created_at) VALUES (?1, ?2, ?3)",
                    params![id, name, created_at],
                )?;
            }

            for (id, sku, name, category_id, product_type, buy_price, sell_price, stock, min_stock, unit, _) in
                &products_snapshot
            {
                tx.execute(
                    "INSERT INTO products (id, sku, name, category_id, product_type, buy_price, sell_price, stock, min_stock, unit, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
                    params![
                        id,
                        sku,
                        name,
                        category_id,
                        product_type,
                        buy_price,
                        sell_price,
                        stock,
                        min_stock,
                        unit,
                        now_str
                    ],
                )?;

                tx.execute(
                    "INSERT INTO stock_logs (product_id, type, qty_change, stock_before, stock_after, notes, created_at)
                     VALUES (?1, 'OPENING_BALANCE', ?2, 0, ?2, ?3, ?4)",
                    params![
                        id,
                        stock,
                        format!("Saldo awal bawaan dari Tutup Bulan {}", old_period.period_label),
                        now_str
                    ],
                )?;
            }

            for (id, menu_id, ing_id, qty_needed) in &recipes_snapshot {
                tx.execute(
                    "INSERT INTO product_recipes (id, menu_product_id, ingredient_product_id, qty_needed)
                     VALUES (?1, ?2, ?3, ?4)",
                    params![id, menu_id, ing_id, qty_needed],
                )?;
            }

            tx.commit()?;
        }

        // Step 4: Record summary, close old period, and activate new period in master_index.db atomically
        let (closed_period, new_active_period, summary) = {
            let mut master_conn = self
                .master_conn
                .lock()
                .map_err(|e| DbError::Lock(e.to_string()))?;

            let mtx = master_conn.transaction()?;

            mtx.execute(
                "INSERT OR REPLACE INTO monthly_summaries (
                    period_code, total_sales_revenue, total_hpp, total_gross_profit,
                    total_staff_meal_hpp, total_waste_hpp, closing_inventory_value,
                    transaction_count, created_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                params![
                    old_period.period_code,
                    sales_rev,
                    total_hpp,
                    gross_profit,
                    staff_meal_hpp,
                    waste_hpp,
                    closing_inv_value,
                    tx_count,
                    now_str
                ],
            )?;
            let summary_id = mtx.last_insert_rowid();

            mtx.execute(
                "UPDATE periods SET status = 'CLOSED', closed_at = ?1 WHERE id = ?2",
                params![now_str, old_period.id],
            )?;

            mtx.execute(
                "INSERT INTO periods (period_code, period_label, db_filename, status, opened_at, closed_at)
                 VALUES (?1, ?2, ?3, 'ACTIVE', ?4, NULL)",
                params![next_code, next_label, next_filename, now_str],
            )?;
            let new_period_id = mtx.last_insert_rowid();

            mtx.commit()?;

            let closed = Period {
                status: "CLOSED".to_string(),
                closed_at: Some(now_str.clone()),
                ..old_period.clone()
            };
            let new_active = Period {
                id: new_period_id,
                period_code: next_code,
                period_label: next_label,
                db_filename: next_filename,
                status: "ACTIVE".to_string(),
                opened_at: now_str.clone(),
                closed_at: None,
            };
            let summary = MonthlySummary {
                id: summary_id,
                period_code: old_period.period_code,
                total_sales_revenue: sales_rev,
                total_hpp,
                total_gross_profit: gross_profit,
                total_staff_meal_hpp: staff_meal_hpp,
                total_waste_hpp: waste_hpp,
                closing_inventory_value: closing_inv_value,
                transaction_count: tx_count,
                created_at: now_str,
            };

            (closed, new_active, summary)
        };

        // Step 5: Hot-swap active connection pointer without closing the app
        active_guard.period = new_active_period.clone();
        active_guard.conn = Mutex::new(new_conn);

        Ok(MonthEndClosingResult {
            closed_period,
            new_active_period,
            backup_filename,
            backup_full_path: backup_full_path.to_string_lossy().to_string(),
            summary,
            carried_over_products,
        })
    }
}

pub fn compute_next_period(period_code: &str) -> DbResult<(String, String, String)> {
    let parts: Vec<&str> = period_code.split('-').collect();
    if parts.len() != 2 {
        return Err(DbError::Validation(format!(
            "Format period_code tidak valid: {}",
            period_code
        )));
    }
    let year: i32 = parts[0]
        .parse()
        .map_err(|_| DbError::Validation("Tahun period_code tidak valid".to_string()))?;
    let month: u32 = parts[1]
        .parse()
        .map_err(|_| DbError::Validation("Bulan period_code tidak valid".to_string()))?;

    let (next_year, next_month) = if month == 12 {
        (year + 1, 1)
    } else {
        (year, month + 1)
    };

    let code = format!("{:04}-{:02}", next_year, next_month);
    let label = format_period_label_id(next_year, next_month);
    let filename = format!("pos_{:04}_{:02}.db", next_year, next_month);
    Ok((code, label, filename))
}

pub fn format_period_label_id(year: i32, month: u32) -> String {
    let month_name = match month {
        1 => "Januari",
        2 => "Februari",
        3 => "Maret",
        4 => "April",
        5 => "Mei",
        6 => "Juni",
        7 => "Juli",
        8 => "Agustus",
        9 => "September",
        10 => "Oktober",
        11 => "November",
        12 => "Desember",
        _ => "Bulan",
    };
    format!("{} {}", month_name, year)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn closing_inventory_value_excludes_recipe_backed_menus() {
        let conn = Connection::open_in_memory().unwrap();
        DbManager::migrate_monthly_db(&conn).unwrap();
        DbManager::seed_initial_store_if_empty(&conn).unwrap();

        conn.execute(
            "INSERT INTO products (id, sku, name, category_id, product_type, buy_price, sell_price, stock, min_stock, unit, updated_at)
             VALUES
               (1, 'mnu1', 'Kopi Hitam Manis', 2, 'MENU', 2000, 3000, 100, 5, 'gelas', '2026-12-08 00:00:00'),
               (2, '1', 'Biji Kopi', 5, 'RAW_MATERIAL', 100, 0, 100, 5, 'gram', '2026-12-08 00:00:00'),
               (3, '2', 'Gula Pasir', 5, 'RAW_MATERIAL', 100, 0, 100, 5, 'gram', '2026-12-08 00:00:00'),
               (4, 'mnu2', 'Air Mineral Botol', 3, 'MENU', 2000, 5000, 10, 5, 'botol', '2026-12-08 00:00:00')",
            [],
        )
        .unwrap();

        conn.execute(
            "INSERT INTO product_recipes (menu_product_id, ingredient_product_id, qty_needed)
             VALUES (1, 2, 5), (1, 3, 5)",
            [],
        )
        .unwrap();

        let total = DbManager::compute_closing_inventory_value(&conn).unwrap();
        // 100*100 (Biji Kopi) + 100*100 (Gula Pasir) + 10*2000 (Air Mineral non-resep) = 40000
        assert!((total - 40000.0).abs() < 1e-6);
    }
}
