use rusqlite::{params, Connection};

use crate::db_manager::{DbError, DbManager, DbResult};
use crate::models::{
    CrossPeriodReport, Period, PeriodBreakdownRow, StockLog, StoreSettings, TransactionDetail,
    TransactionItem, TransactionRecord,
};

pub struct ReportService;

impl ReportService {
    /// Query laporan fleksibel:
    /// - `scope = "ALL"` -> menggabungkan lintas database via SQLite `ATTACH DATABASE` (mode read-only)
    /// - `scope = "YYYY-MM"` -> membaca 1 periode aktif atau 1 periode arsip (SQLITE_OPEN_READ_ONLY)
    pub fn get_cross_period_report(
        db: &DbManager,
        scope: &str,
        tx_type_filter: Option<&str>,
    ) -> DbResult<CrossPeriodReport> {
        let periods = db.list_periods()?;
        let target_periods: Vec<Period> = if scope.eq_ignore_ascii_case("ALL") {
            periods
        } else {
            periods
                .into_iter()
                .filter(|p| p.period_code == scope)
                .collect()
        };

        if target_periods.is_empty() {
            return Err(DbError::NotFound(format!(
                "Periode laporan tidak ditemukan: {}",
                scope
            )));
        }

        // Gunakan koneksi in-memory sebagai koordinator ATTACH DATABASE lintas periode
        let coordinator = Connection::open_in_memory()?;
        coordinator.execute_batch("PRAGMA busy_timeout = 5000;")?;

        let mut attached_aliases: Vec<(String, Period)> = Vec::new();
        for (idx, period) in target_periods.iter().enumerate() {
            let db_path = db.data_dir.join(&period.db_filename);
            if !db_path.exists() {
                continue;
            }
            // SQLite limit default ATTACH adalah 10 database per koneksi.
            // Untuk batch <= 10 periode, gunakan ATTACH DATABASE langsung; selebihnya gabungkan per batch.
            if idx < 10 {
                let alias = format!("p_{}", idx);
                let escaped_path = db_path.to_string_lossy().replace('\'', "''");
                // Mode read-only URI agar arsip tidak pernah termodifikasi
                let attach_sql = format!(
                    "ATTACH DATABASE 'file:{}?mode=ro' AS {}",
                    escaped_path, alias
                );
                // Fallback ke ATTACH path standar jika URI tidak tersedia pada build tertentu
                if coordinator.execute_batch(&attach_sql).is_err() {
                    coordinator.execute_batch(&format!(
                        "ATTACH DATABASE '{}' AS {}",
                        escaped_path, alias
                    ))?;
                }
                attached_aliases.push((alias, period.clone()));
            }
        }

        let mut period_breakdowns = Vec::new();
        let mut all_transactions = Vec::new();
        let mut total_sales_revenue = 0.0;
        let mut total_hpp = 0.0;
        let mut total_gross_profit = 0.0;
        let mut total_staff_meal_hpp = 0.0;
        let mut total_waste_hpp = 0.0;
        let mut sale_count = 0i64;
        let mut staff_meal_count = 0i64;
        let mut waste_count = 0i64;

        if !attached_aliases.is_empty() {
            // 1. Rekap finansial per periode via schema alias ter-ATTACH
            for (alias, period) in &attached_aliases {
                let sql = format!(
                    "SELECT
                        COALESCE(SUM(CASE WHEN transaction_type = 'SALE' THEN total_amount ELSE 0 END), 0),
                        COALESCE(SUM(CASE WHEN transaction_type = 'SALE' THEN total_hpp ELSE 0 END), 0),
                        COALESCE(SUM(CASE WHEN transaction_type = 'SALE' THEN total_profit ELSE 0 END), 0),
                        COALESCE(SUM(CASE WHEN transaction_type = 'STAFF_MEAL' THEN total_hpp ELSE 0 END), 0),
                        COALESCE(SUM(CASE WHEN transaction_type = 'WASTE' THEN total_hpp ELSE 0 END), 0),
                        COUNT(*),
                        COALESCE(SUM(CASE WHEN transaction_type = 'SALE' THEN 1 ELSE 0 END), 0),
                        COALESCE(SUM(CASE WHEN transaction_type = 'STAFF_MEAL' THEN 1 ELSE 0 END), 0),
                        COALESCE(SUM(CASE WHEN transaction_type = 'WASTE' THEN 1 ELSE 0 END), 0)
                     FROM {}.transactions",
                    alias
                );
                let (rev, hpp, profit, sm_hpp, w_hpp, tx_cnt, s_cnt, sm_cnt, w_cnt): (
                    f64,
                    f64,
                    f64,
                    f64,
                    f64,
                    i64,
                    i64,
                    i64,
                    i64,
                ) = coordinator.query_row(&sql, [], |r| {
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
                    ))
                })?;

                total_sales_revenue += rev;
                total_hpp += hpp;
                total_gross_profit += profit;
                total_staff_meal_hpp += sm_hpp;
                total_waste_hpp += w_hpp;
                sale_count += s_cnt;
                staff_meal_count += sm_cnt;
                waste_count += w_cnt;

                period_breakdowns.push(PeriodBreakdownRow {
                    period_code: period.period_code.clone(),
                    period_label: period.period_label.clone(),
                    status: period.status.clone(),
                    total_sales_revenue: rev,
                    total_hpp: hpp,
                    total_gross_profit: profit,
                    total_staff_meal_hpp: sm_hpp,
                    total_waste_hpp: w_hpp,
                    transaction_count: tx_cnt,
                });
            }

            // 2. Query UNION ALL lintas database untuk riwayat transaksi terurut kronologis
            let mut union_parts = Vec::new();
            for (alias, period) in &attached_aliases {
                let code_escaped = period.period_code.replace('\'', "''");
                union_parts.push(format!(
                    "SELECT
                        t.id,
                        '{code}' AS period_code,
                        t.invoice_number,
                        t.transaction_type,
                        t.total_amount,
                        t.total_hpp,
                        t.total_profit,
                        t.discount,
                        t.payment_method,
                        t.cash_received,
                        t.change_amount,
                        t.notes,
                        t.created_at,
                        (SELECT COUNT(*) FROM {alias}.transaction_items ti WHERE ti.transaction_id = t.id) AS item_count
                     FROM {alias}.transactions t",
                    code = code_escaped,
                    alias = alias
                ));
            }

            let union_sql = if let Some(filter) = tx_type_filter.filter(|f| *f != "ALL" && !f.is_empty()) {
                let filter_escaped = filter.replace('\'', "''");
                format!(
                    "SELECT * FROM ({}) WHERE transaction_type = '{}' ORDER BY created_at DESC, id DESC LIMIT 500",
                    union_parts.join(" UNION ALL "),
                    filter_escaped
                )
            } else {
                format!(
                    "SELECT * FROM ({}) ORDER BY created_at DESC, id DESC LIMIT 500",
                    union_parts.join(" UNION ALL ")
                )
            };

            let mut stmt = coordinator.prepare(&union_sql)?;
            let rows = stmt.query_map([], |row| {
                Ok(TransactionRecord {
                    id: row.get(0)?,
                    period_code: row.get(1)?,
                    invoice_number: row.get(2)?,
                    transaction_type: row.get(3)?,
                    total_amount: row.get(4)?,
                    total_hpp: row.get(5)?,
                    total_profit: row.get(6)?,
                    discount: row.get(7)?,
                    payment_method: row.get(8)?,
                    cash_received: row.get(9)?,
                    change_amount: row.get(10)?,
                    notes: row.get(11)?,
                    created_at: row.get(12)?,
                    item_count: row.get(13)?,
                })
            })?;

            for tx in rows {
                all_transactions.push(tx?);
            }
        }

        // Proses sisa periode jika total periode > 10 secara read-only terpisah
        for period in target_periods.iter().skip(10) {
            if let Ok(ro_conn) = db.open_readonly_period_conn(&period.db_filename) {
                let (rev, hpp, profit, sm_hpp, w_hpp, tx_cnt, s_cnt, sm_cnt, w_cnt): (
                    f64,
                    f64,
                    f64,
                    f64,
                    f64,
                    i64,
                    i64,
                    i64,
                    i64,
                ) = ro_conn.query_row(
                    "SELECT
                        COALESCE(SUM(CASE WHEN transaction_type = 'SALE' THEN total_amount ELSE 0 END), 0),
                        COALESCE(SUM(CASE WHEN transaction_type = 'SALE' THEN total_hpp ELSE 0 END), 0),
                        COALESCE(SUM(CASE WHEN transaction_type = 'SALE' THEN total_profit ELSE 0 END), 0),
                        COALESCE(SUM(CASE WHEN transaction_type = 'STAFF_MEAL' THEN total_hpp ELSE 0 END), 0),
                        COALESCE(SUM(CASE WHEN transaction_type = 'WASTE' THEN total_hpp ELSE 0 END), 0),
                        COUNT(*),
                        COALESCE(SUM(CASE WHEN transaction_type = 'SALE' THEN 1 ELSE 0 END), 0),
                        COALESCE(SUM(CASE WHEN transaction_type = 'STAFF_MEAL' THEN 1 ELSE 0 END), 0),
                        COALESCE(SUM(CASE WHEN transaction_type = 'WASTE' THEN 1 ELSE 0 END), 0)
                     FROM transactions",
                    [],
                    |r| {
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
                        ))
                    },
                )?;
                total_sales_revenue += rev;
                total_hpp += hpp;
                total_gross_profit += profit;
                total_staff_meal_hpp += sm_hpp;
                total_waste_hpp += w_hpp;
                sale_count += s_cnt;
                staff_meal_count += sm_cnt;
                waste_count += w_cnt;
                period_breakdowns.push(PeriodBreakdownRow {
                    period_code: period.period_code.clone(),
                    period_label: period.period_label.clone(),
                    status: period.status.clone(),
                    total_sales_revenue: rev,
                    total_hpp: hpp,
                    total_gross_profit: profit,
                    total_staff_meal_hpp: sm_hpp,
                    total_waste_hpp: w_hpp,
                    transaction_count: tx_cnt,
                });
            }
        }

        let transaction_count = sale_count + staff_meal_count + waste_count;
        let net_operational_profit = total_gross_profit - total_staff_meal_hpp - total_waste_hpp;

        Ok(CrossPeriodReport {
            scope: scope.to_string(),
            total_sales_revenue,
            total_hpp,
            total_gross_profit,
            total_staff_meal_hpp,
            total_waste_hpp,
            net_operational_profit,
            transaction_count,
            sale_count,
            staff_meal_count,
            waste_count,
            period_breakdowns,
            transactions: all_transactions,
        })
    }

    /// Detail transaksi + item + store_settings dari periode aktif ataupun arsip (SQLITE_OPEN_READ_ONLY)
    /// untuk keperluan cetak ulang struk lama.
    pub fn get_transaction_detail(
        db: &DbManager,
        period_code: &str,
        transaction_id: i64,
    ) -> DbResult<TransactionDetail> {
        let periods = db.list_periods()?;
        let period = periods
            .into_iter()
            .find(|p| p.period_code == period_code)
            .ok_or_else(|| DbError::NotFound(format!("Periode tidak ditemukan: {}", period_code)))?;

        let conn = db.open_readonly_period_conn(&period.db_filename)?;

        let tx_record = conn.query_row(
            "SELECT
                t.id, t.invoice_number, t.transaction_type, t.total_amount, t.total_hpp,
                t.total_profit, t.discount, t.payment_method, t.cash_received,
                t.change_amount, t.notes, t.created_at,
                (SELECT COUNT(*) FROM transaction_items ti WHERE ti.transaction_id = t.id)
             FROM transactions t WHERE t.id = ?1",
            params![transaction_id],
            |row| {
                Ok(TransactionRecord {
                    id: row.get(0)?,
                    period_code: period.period_code.clone(),
                    invoice_number: row.get(1)?,
                    transaction_type: row.get(2)?,
                    total_amount: row.get(3)?,
                    total_hpp: row.get(4)?,
                    total_profit: row.get(5)?,
                    discount: row.get(6)?,
                    payment_method: row.get(7)?,
                    cash_received: row.get(8)?,
                    change_amount: row.get(9)?,
                    notes: row.get(10)?,
                    created_at: row.get(11)?,
                    item_count: row.get(12)?,
                })
            },
        )?;

        let mut item_stmt = conn.prepare(
            "SELECT id, transaction_id, product_id, product_name_snapshot, qty,
                    buy_price_snapshot, sell_price_snapshot, subtotal
             FROM transaction_items WHERE transaction_id = ?1 ORDER BY id ASC",
        )?;
        let items = item_stmt
            .query_map(params![transaction_id], |row| {
                Ok(TransactionItem {
                    id: row.get(0)?,
                    transaction_id: row.get(1)?,
                    product_id: row.get(2)?,
                    product_name_snapshot: row.get(3)?,
                    qty: row.get(4)?,
                    buy_price_snapshot: row.get(5)?,
                    sell_price_snapshot: row.get(6)?,
                    subtotal: row.get(7)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;

        let store_settings = conn.query_row(
            "SELECT id, store_name, address, phone, receipt_footer FROM store_settings WHERE id = 1",
            [],
            |row| {
                Ok(StoreSettings {
                    id: row.get(0)?,
                    store_name: row.get(1)?,
                    address: row.get(2)?,
                    phone: row.get(3)?,
                    receipt_footer: row.get(4)?,
                })
            },
        )?;

        Ok(TransactionDetail {
            transaction: tx_record,
            items,
            store_settings,
        })
    }

    /// Kartu stok lintas bulan (continuous stock card) membaca stock_logs dari satu atau seluruh periode.
    pub fn get_cross_month_stock_card(
        db: &DbManager,
        scope: &str,
        product_sku: Option<&str>,
    ) -> DbResult<Vec<StockLog>> {
        let periods = db.list_periods()?;
        let target_periods: Vec<Period> = if scope.eq_ignore_ascii_case("ALL") {
            periods
        } else {
            periods
                .into_iter()
                .filter(|p| p.period_code == scope)
                .collect()
        };

        let mut logs = Vec::new();
        for period in &target_periods {
            let conn = match db.open_readonly_period_conn(&period.db_filename) {
                Ok(c) => c,
                Err(_) => continue,
            };

            let sql = if product_sku.filter(|s| !s.is_empty()).is_some() {
                "SELECT sl.id, sl.product_id, p.sku, p.name, p.unit, sl.type,
                        sl.qty_change, sl.stock_before, sl.stock_after, sl.notes, sl.created_at
                 FROM stock_logs sl
                 JOIN products p ON p.id = sl.product_id
                 WHERE p.sku = ?1
                 ORDER BY sl.created_at DESC, sl.id DESC"
            } else {
                "SELECT sl.id, sl.product_id, p.sku, p.name, p.unit, sl.type,
                        sl.qty_change, sl.stock_before, sl.stock_after, sl.notes, sl.created_at
                 FROM stock_logs sl
                 JOIN products p ON p.id = sl.product_id
                 ORDER BY sl.created_at DESC, sl.id DESC
                 LIMIT 300"
            };

            let mut stmt = conn.prepare(sql)?;
            let map_row = |row: &rusqlite::Row| -> rusqlite::Result<StockLog> {
                Ok(StockLog {
                    id: row.get(0)?,
                    period_code: period.period_code.clone(),
                    product_id: row.get(1)?,
                    product_sku: row.get(2)?,
                    product_name: row.get(3)?,
                    product_unit: row.get(4)?,
                    log_type: row.get(5)?,
                    qty_change: row.get(6)?,
                    stock_before: row.get(7)?,
                    stock_after: row.get(8)?,
                    notes: row.get(9)?,
                    created_at: row.get(10)?,
                })
            };

            if let Some(sku) = product_sku.filter(|s| !s.is_empty()) {
                let iter = stmt.query_map(params![sku], map_row)?;
                for item in iter {
                    logs.push(item?);
                }
            } else {
                let iter = stmt.query_map([], map_row)?;
                for item in iter {
                    logs.push(item?);
                }
            }
        }

        logs.sort_by(|a, b| b.created_at.cmp(&a.created_at).then(b.id.cmp(&a.id)));
        Ok(logs)
    }
}
