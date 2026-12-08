use chrono::Local;
use rusqlite::{params, Connection};
use tauri::{AppHandle, State};
#[cfg(desktop)]
use tauri_plugin_autostart::ManagerExt as AutostartManagerExt;
#[cfg(desktop)]
use tauri_plugin_opener::OpenerExt;

use crate::db_manager::{DbError, DbManager};
use crate::models::{
    BackupFileInfo, BootstrapState, Category, CheckoutRequest, CrossPeriodReport,
    MonthEndClosingPreview, MonthEndClosingResult, Period, Product, ProductInput, ProductRecipe,
    RecipeItemInput, StockAdjustmentRequest, StockLog, StoreSettings, SystemPathsInfo,
    TransactionDetail, TransactionItem, TransactionRecord,
};
use crate::report_service::ReportService;

fn err_str(e: impl ToString) -> String {
    e.to_string()
}

fn compute_product_unit_hpp(
    conn: &Connection,
    product_id: i64,
    fallback_buy_price: f64,
) -> Result<f64, DbError> {
    let recipe_sum: Option<f64> = conn.query_row(
        "SELECT CASE WHEN COUNT(*) > 0 THEN SUM(pr.qty_needed * ing.buy_price) ELSE NULL END
         FROM product_recipes pr
         JOIN products ing ON ing.id = pr.ingredient_product_id
         WHERE pr.menu_product_id = ?1",
        params![product_id],
        |r| r.get(0),
    )?;
    Ok(recipe_sum.unwrap_or(fallback_buy_price))
}

fn load_store_settings_from_conn(conn: &Connection) -> Result<StoreSettings, DbError> {
    Ok(conn.query_row(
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
    )?)
}

fn load_categories_from_conn(conn: &Connection) -> Result<Vec<Category>, DbError> {
    let mut stmt = conn.prepare("SELECT id, name, created_at FROM categories ORDER BY id ASC")?;
    let rows = stmt
        .query_map([], |row| {
            Ok(Category {
                id: row.get(0)?,
                name: row.get(1)?,
                created_at: row.get(2)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

fn load_products_from_conn(conn: &Connection) -> Result<Vec<Product>, DbError> {
    let mut stmt = conn.prepare(
        "SELECT p.id, p.sku, p.name, p.category_id, COALESCE(c.name, 'Umum'),
                p.product_type, p.buy_price, p.sell_price, p.stock, p.min_stock,
                p.unit, p.updated_at
         FROM products p
         LEFT JOIN categories c ON c.id = p.category_id
         ORDER BY p.product_type ASC, p.name ASC",
    )?;
    let rows = stmt
        .query_map([], |row| {
            Ok(Product {
                id: row.get(0)?,
                sku: row.get(1)?,
                name: row.get(2)?,
                category_id: row.get(3)?,
                category_name: row.get(4)?,
                product_type: row.get(5)?,
                buy_price: row.get(6)?,
                sell_price: row.get(7)?,
                stock: row.get(8)?,
                min_stock: row.get(9)?,
                unit: row.get(10)?,
                updated_at: row.get(11)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

fn load_recipes_from_conn(conn: &Connection) -> Result<Vec<ProductRecipe>, DbError> {
    let mut stmt = conn.prepare(
        "SELECT pr.id, pr.menu_product_id, pr.ingredient_product_id,
                ing.name, ing.unit, ing.buy_price, pr.qty_needed
         FROM product_recipes pr
         JOIN products ing ON ing.id = pr.ingredient_product_id
         ORDER BY pr.menu_product_id ASC, pr.id ASC",
    )?;
    let rows = stmt
        .query_map([], |row| {
            Ok(ProductRecipe {
                id: row.get(0)?,
                menu_product_id: row.get(1)?,
                ingredient_product_id: row.get(2)?,
                ingredient_name: row.get(3)?,
                ingredient_unit: row.get(4)?,
                ingredient_buy_price: row.get(5)?,
                qty_needed: row.get(6)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

#[tauri::command]
pub fn get_bootstrap_state(
    #[allow(unused_variables)] app: AppHandle,
    db: State<'_, DbManager>,
) -> Result<BootstrapState, String> {
    let periods = db.list_periods().map_err(err_str)?;
    let system_paths = db.get_system_paths().map_err(err_str)?;
    #[cfg(desktop)]
    let autostart_enabled = app.autolaunch().is_enabled().unwrap_or(false);
    #[cfg(not(desktop))]
    let autostart_enabled = false;

    let active_guard = db.active.read().map_err(err_str)?;
    let conn = active_guard.conn.lock().map_err(err_str)?;

    let store_settings = load_store_settings_from_conn(&conn).map_err(err_str)?;
    let categories = load_categories_from_conn(&conn).map_err(err_str)?;
    let products = load_products_from_conn(&conn).map_err(err_str)?;
    let recipes = load_recipes_from_conn(&conn).map_err(err_str)?;

    Ok(BootstrapState {
        active_period: active_guard.period.clone(),
        periods,
        store_settings,
        categories,
        products,
        recipes,
        system_paths,
        autostart_enabled,
    })
}

#[tauri::command]
pub fn process_checkout(
    db: State<'_, DbManager>,
    request: CheckoutRequest,
) -> Result<TransactionDetail, String> {
    if request.items.is_empty() {
        return Err("Keranjang transaksi tidak boleh kosong.".to_string());
    }

    let tx_type = request.transaction_type.to_uppercase();
    if tx_type != "SALE" && tx_type != "STAFF_MEAL" && tx_type != "WASTE" {
        return Err("Tipe transaksi harus SALE, STAFF_MEAL, atau WASTE.".to_string());
    }

    if (tx_type == "STAFF_MEAL" || tx_type == "WASTE") && request.notes.trim().is_empty() {
        return Err(
            "Catatan wajib diisi untuk mode Konsumsi Kasir (STAFF_MEAL) maupun Waste.".to_string(),
        );
    }

    let active_guard = db.active.read().map_err(err_str)?;
    let mut conn = active_guard.conn.lock().map_err(err_str)?;
    let period_code = active_guard.period.period_code.clone();
    let now_str = Local::now().format("%Y-%m-%d %H:%M:%S").to_string();

    let tx = conn.transaction().map_err(err_str)?;

    // Generate nomor invoice periodik: INV-YYYYMM-0001
    let existing_count: i64 = tx
        .query_row("SELECT COUNT(*) FROM transactions", [], |r| r.get(0))
        .map_err(err_str)?;
    let yyyymm = period_code.replace('-', "");
    let invoice_number = format!("INV-{}-{:04}", yyyymm, existing_count + 1);

    let mut gross_sales = 0.0;
    let mut total_hpp = 0.0;
    let mut prepared_items: Vec<(i64, String, f64, f64, f64, f64)> = Vec::new();

    // Validasi awal: cek stok menu & agregasi total kebutuhan bahan baku (BOM) lintas item keranjang
    let mut aggregated_ingredients: std::collections::HashMap<i64, (String, String, f64, f64)> =
        std::collections::HashMap::new();
    for item in &request.items {
        if item.qty <= 0.0 {
            return Err("Jumlah (qty) item harus lebih besar dari 0.".to_string());
        }
        let (name, unit, current_stock): (String, String, f64) = tx
            .query_row(
                "SELECT name, unit, stock FROM products WHERE id = ?1",
                params![item.product_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .map_err(|_| format!("Produk dengan ID {} tidak ditemukan.", item.product_id))?;

        if current_stock < item.qty {
            return Err(format!(
                "Stok menu '{}' tidak mencukupi (butuh {}, tersisa {} {}).",
                name, item.qty, current_stock, unit
            ));
        }

        let mut check_stmt = tx
            .prepare(
                "SELECT pr.ingredient_product_id, pr.qty_needed, ing.name, ing.unit, ing.stock
                 FROM product_recipes pr
                 JOIN products ing ON ing.id = pr.ingredient_product_id
                 WHERE pr.menu_product_id = ?1",
            )
            .map_err(err_str)?;
        let rows = check_stmt
            .query_map(params![item.product_id], |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, f64>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, f64>(4)?,
                ))
            })
            .map_err(err_str)?;
        for row in rows {
            let (ing_id, qty_needed, ing_name, ing_unit, ing_stock) = row.map_err(err_str)?;
            let needed = qty_needed * item.qty;
            aggregated_ingredients
                .entry(ing_id)
                .and_modify(|entry| entry.2 += needed)
                .or_insert((ing_name, ing_unit, needed, ing_stock));
        }
    }

    for (_, (ing_name, ing_unit, total_needed, available_stock)) in &aggregated_ingredients {
        if *available_stock < *total_needed {
            return Err(format!(
                "Stok bahan baku '{}' tidak mencukupi (butuh {} {}, tersisa {} {}).",
                ing_name, total_needed, ing_unit, available_stock, ing_unit
            ));
        }
    }

    for item in &request.items {
        let (name, buy_price, sell_price, current_stock): (String, f64, f64, f64) = tx
            .query_row(
                "SELECT name, buy_price, sell_price, stock FROM products WHERE id = ?1",
                params![item.product_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )
            .map_err(|_| format!("Produk dengan ID {} tidak ditemukan.", item.product_id))?;

        // Hitung HPP berbasis resep bahan baku jika ada, atau gunakan buy_price produk
        let mut recipe_stmt = tx
            .prepare(
                "SELECT pr.ingredient_product_id, pr.qty_needed, ing.buy_price, ing.stock
                 FROM product_recipes pr
                 JOIN products ing ON ing.id = pr.ingredient_product_id
                 WHERE pr.menu_product_id = ?1",
            )
            .map_err(err_str)?;
        let recipe_rows: Vec<(i64, f64, f64, f64)> = recipe_stmt
            .query_map(params![item.product_id], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
            })
            .map_err(err_str)?
            .collect::<Result<Vec<_>, _>>()
            .map_err(err_str)?;
        drop(recipe_stmt);

        let unit_hpp = if recipe_rows.is_empty() {
            buy_price
        } else {
            recipe_rows
                .iter()
                .map(|(_, qty_needed, ing_buy, _)| qty_needed * ing_buy)
                .sum()
        };

        let effective_sell_price = if tx_type == "SALE" { sell_price } else { 0.0 };
        let subtotal = effective_sell_price * item.qty;
        gross_sales += subtotal;
        total_hpp += unit_hpp * item.qty;

        // Kurangi stok produk utama
        let new_stock = (current_stock - item.qty).max(0.0);
        tx.execute(
            "UPDATE products SET stock = ?1, updated_at = ?2 WHERE id = ?3",
            params![new_stock, now_str, item.product_id],
        )
        .map_err(err_str)?;

        let log_note = if request.notes.trim().is_empty() {
            format!("{} {}", tx_type, invoice_number)
        } else {
            format!("{} {} - {}", tx_type, invoice_number, request.notes.trim())
        };

        tx.execute(
            "INSERT INTO stock_logs (product_id, type, qty_change, stock_before, stock_after, notes, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                item.product_id,
                tx_type,
                -item.qty,
                current_stock,
                new_stock,
                log_note,
                now_str
            ],
        )
        .map_err(err_str)?;

        // Kurangi stok bahan baku sesuai BOM resep (product_recipes)
        for (ing_id, qty_needed, _, ing_stock_before) in recipe_rows {
            let ing_deduct = qty_needed * item.qty;
            let ing_stock_after = (ing_stock_before - ing_deduct).max(0.0);
            tx.execute(
                "UPDATE products SET stock = ?1, updated_at = ?2 WHERE id = ?3",
                params![ing_stock_after, now_str, ing_id],
            )
            .map_err(err_str)?;

            tx.execute(
                "INSERT INTO stock_logs (product_id, type, qty_change, stock_before, stock_after, notes, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![
                    ing_id,
                    tx_type,
                    -ing_deduct,
                    ing_stock_before,
                    ing_stock_after,
                    format!("Resep {} ({})", name, invoice_number),
                    now_str
                ],
            )
            .map_err(err_str)?;
        }

        prepared_items.push((
            item.product_id,
            name,
            item.qty,
            unit_hpp,
            effective_sell_price,
            subtotal,
        ));
    }

    let discount = if tx_type == "SALE" {
        request.discount.clamp(0.0, gross_sales)
    } else {
        0.0
    };
    let total_amount = if tx_type == "SALE" {
        (gross_sales - discount).max(0.0)
    } else {
        0.0
    };
    let total_profit = if tx_type == "SALE" {
        total_amount - total_hpp
    } else {
        -total_hpp
    };

    let cash_received = if tx_type == "SALE" {
        if request.payment_method == "CASH" && request.cash_received < total_amount {
            return Err("Nominal uang tunai kurang dari total pembayaran.".to_string());
        }
        if request.payment_method == "CASH" {
            request.cash_received
        } else {
            total_amount
        }
    } else {
        0.0
    };

    let change_amount = if tx_type == "SALE" && request.payment_method == "CASH" {
        (cash_received - total_amount).max(0.0)
    } else {
        0.0
    };

    let payment_method = if tx_type == "SALE" {
        request.payment_method.clone()
    } else {
        "INTERNAL".to_string()
    };

    tx.execute(
        "INSERT INTO transactions (
            invoice_number, transaction_type, total_amount, total_hpp, total_profit,
            discount, payment_method, cash_received, change_amount, notes, created_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
        params![
            invoice_number,
            tx_type,
            total_amount,
            total_hpp,
            total_profit,
            discount,
            payment_method,
            cash_received,
            change_amount,
            request.notes.trim(),
            now_str
        ],
    )
    .map_err(err_str)?;

    let tx_id = tx.last_insert_rowid();
    let mut created_items = Vec::new();

    for (pid, pname, qty, unit_hpp, eff_sell, subtotal) in prepared_items {
        tx.execute(
            "INSERT INTO transaction_items (
                transaction_id, product_id, product_name_snapshot, qty,
                buy_price_snapshot, sell_price_snapshot, subtotal
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![tx_id, pid, pname, qty, unit_hpp, eff_sell, subtotal],
        )
        .map_err(err_str)?;
        let item_id = tx.last_insert_rowid();
        created_items.push(TransactionItem {
            id: item_id,
            transaction_id: tx_id,
            product_id: pid,
            product_name_snapshot: pname,
            qty,
            buy_price_snapshot: unit_hpp,
            sell_price_snapshot: eff_sell,
            subtotal,
        });
    }

    let store_settings = load_store_settings_from_conn(&tx).map_err(err_str)?;
    tx.commit().map_err(err_str)?;

    let record = TransactionRecord {
        id: tx_id,
        period_code,
        invoice_number,
        transaction_type: tx_type,
        total_amount,
        total_hpp,
        total_profit,
        discount,
        payment_method,
        cash_received,
        change_amount,
        notes: request.notes.trim().to_string(),
        created_at: now_str,
        item_count: created_items.len() as i64,
    };

    Ok(TransactionDetail {
        transaction: record,
        items: created_items,
        store_settings,
    })
}

#[tauri::command]
pub fn save_product(db: State<'_, DbManager>, input: ProductInput) -> Result<Vec<Product>, String> {
    if input.sku.trim().is_empty() || input.name.trim().is_empty() {
        return Err("SKU dan nama produk wajib diisi.".to_string());
    }

    let active_guard = db.active.read().map_err(err_str)?;
    let mut conn = active_guard.conn.lock().map_err(err_str)?;
    let now_str = Local::now().format("%Y-%m-%d %H:%M:%S").to_string();

    let tx = conn.transaction().map_err(err_str)?;
    if let Some(id) = input.id {
        tx.execute(
            "UPDATE products
             SET sku = ?1, name = ?2, category_id = ?3, product_type = ?4,
                 buy_price = ?5, sell_price = ?6, min_stock = ?7, unit = ?8, updated_at = ?9
             WHERE id = ?10",
            params![
                input.sku.trim(),
                input.name.trim(),
                input.category_id,
                input.product_type,
                input.buy_price,
                input.sell_price,
                input.min_stock,
                input.unit.trim(),
                now_str,
                id
            ],
        )
        .map_err(err_str)?;
    } else {
        tx.execute(
            "INSERT INTO products (sku, name, category_id, product_type, buy_price, sell_price, stock, min_stock, unit, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![
                input.sku.trim(),
                input.name.trim(),
                input.category_id,
                input.product_type,
                input.buy_price,
                input.sell_price,
                input.stock,
                input.min_stock,
                input.unit.trim(),
                now_str
            ],
        )
        .map_err(err_str)?;
        let new_id = tx.last_insert_rowid();
        if input.stock > 0.0 {
            tx.execute(
                "INSERT INTO stock_logs (product_id, type, qty_change, stock_before, stock_after, notes, created_at)
                 VALUES (?1, 'IN', ?2, 0, ?2, 'Stok awal produk baru', ?3)",
                params![new_id, input.stock, now_str],
            )
            .map_err(err_str)?;
        }
    }
    tx.commit().map_err(err_str)?;

    load_products_from_conn(&conn).map_err(err_str)
}

#[tauri::command]
pub fn delete_product(db: State<'_, DbManager>, product_id: i64) -> Result<Vec<Product>, String> {
    let active_guard = db.active.read().map_err(err_str)?;
    let conn = active_guard.conn.lock().map_err(err_str)?;
    conn.execute("DELETE FROM products WHERE id = ?1", params![product_id])
        .map_err(err_str)?;
    load_products_from_conn(&conn).map_err(err_str)
}

#[tauri::command]
pub fn save_product_recipes(
    db: State<'_, DbManager>,
    menu_product_id: i64,
    items: Vec<RecipeItemInput>,
) -> Result<Vec<ProductRecipe>, String> {
    let active_guard = db.active.read().map_err(err_str)?;
    let mut conn = active_guard.conn.lock().map_err(err_str)?;

    let tx = conn.transaction().map_err(err_str)?;
    tx.execute(
        "DELETE FROM product_recipes WHERE menu_product_id = ?1",
        params![menu_product_id],
    )
    .map_err(err_str)?;

    for item in items {
        if item.qty_needed > 0.0 {
            tx.execute(
                "INSERT INTO product_recipes (menu_product_id, ingredient_product_id, qty_needed)
                 VALUES (?1, ?2, ?3)",
                params![menu_product_id, item.ingredient_product_id, item.qty_needed],
            )
            .map_err(err_str)?;
        }
    }
    tx.commit().map_err(err_str)?;

    load_recipes_from_conn(&conn).map_err(err_str)
}

#[tauri::command]
pub fn record_stock_adjustment(
    db: State<'_, DbManager>,
    request: StockAdjustmentRequest,
) -> Result<Vec<Product>, String> {
    let log_type = request.log_type.to_uppercase();
    if log_type != "IN" && log_type != "ADJUSTMENT" && log_type != "WASTE" {
        return Err("Tipe mutasi stok tidak valid.".to_string());
    }
    if log_type == "WASTE" && request.notes.trim().is_empty() {
        return Err("Catatan alasan wajib diisi untuk pencatatan Waste.".to_string());
    }

    let active_guard = db.active.read().map_err(err_str)?;
    let mut conn = active_guard.conn.lock().map_err(err_str)?;
    let now_str = Local::now().format("%Y-%m-%d %H:%M:%S").to_string();
    let period_code = active_guard.period.period_code.clone();

    let tx = conn.transaction().map_err(err_str)?;
    let (name, buy_price, stock_before): (String, f64, f64) = tx
        .query_row(
            "SELECT name, buy_price, stock FROM products WHERE id = ?1",
            params![request.product_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .map_err(err_str)?;

    let delta = if log_type == "WASTE" {
        -request.qty_change.abs()
    } else if log_type == "IN" {
        request.qty_change.abs()
    } else {
        request.qty_change
    };

    let stock_after = (stock_before + delta).max(0.0);

    tx.execute(
        "UPDATE products SET stock = ?1, updated_at = ?2 WHERE id = ?3",
        params![stock_after, now_str, request.product_id],
    )
    .map_err(err_str)?;

    tx.execute(
        "INSERT INTO stock_logs (product_id, type, qty_change, stock_before, stock_after, notes, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            request.product_id,
            log_type,
            delta,
            stock_before,
            stock_after,
            request.notes.trim(),
            now_str
        ],
    )
    .map_err(err_str)?;

    // Jika WASTE, catat juga di tabel transactions agar HPP Waste (via resep BOM jika ada) tercatat otomatis di laporan laba rugi
    if log_type == "WASTE" {
        let waste_qty = request.qty_change.abs();
        let unit_hpp = compute_product_unit_hpp(&tx, request.product_id, buy_price).map_err(err_str)?;
        let waste_hpp = waste_qty * unit_hpp;
        let existing_count: i64 = tx
            .query_row("SELECT COUNT(*) FROM transactions", [], |r| r.get(0))
            .map_err(err_str)?;
        let invoice_number = format!(
            "INV-{}-{:04}",
            period_code.replace('-', ""),
            existing_count + 1
        );

        tx.execute(
            "INSERT INTO transactions (
                invoice_number, transaction_type, total_amount, total_hpp, total_profit,
                discount, payment_method, cash_received, change_amount, notes, created_at
            ) VALUES (?1, 'WASTE', 0, ?2, ?3, 0, 'INTERNAL', 0, 0, ?4, ?5)",
            params![
                invoice_number,
                waste_hpp,
                -waste_hpp,
                request.notes.trim(),
                now_str
            ],
        )
        .map_err(err_str)?;
        let tx_id = tx.last_insert_rowid();
        tx.execute(
            "INSERT INTO transaction_items (
                transaction_id, product_id, product_name_snapshot, qty,
                buy_price_snapshot, sell_price_snapshot, subtotal
            ) VALUES (?1, ?2, ?3, ?4, ?5, 0, 0)",
            params![tx_id, request.product_id, name, waste_qty, unit_hpp],
        )
        .map_err(err_str)?;
    }

    tx.commit().map_err(err_str)?;
    load_products_from_conn(&conn).map_err(err_str)
}

#[tauri::command]
pub fn get_periods(db: State<'_, DbManager>) -> Result<Vec<Period>, String> {
    db.list_periods().map_err(err_str)
}

#[tauri::command]
pub fn get_cross_period_report(
    db: State<'_, DbManager>,
    scope: String,
    tx_type_filter: Option<String>,
) -> Result<CrossPeriodReport, String> {
    ReportService::get_cross_period_report(&db, &scope, tx_type_filter.as_deref()).map_err(err_str)
}

#[tauri::command]
pub fn get_transaction_detail(
    db: State<'_, DbManager>,
    period_code: String,
    transaction_id: i64,
) -> Result<TransactionDetail, String> {
    ReportService::get_transaction_detail(&db, &period_code, transaction_id).map_err(err_str)
}

#[tauri::command]
pub fn get_cross_month_stock_card(
    db: State<'_, DbManager>,
    scope: String,
    product_sku: Option<String>,
) -> Result<Vec<StockLog>, String> {
    ReportService::get_cross_month_stock_card(&db, &scope, product_sku.as_deref()).map_err(err_str)
}

#[tauri::command]
pub fn get_month_end_closing_preview(
    db: State<'_, DbManager>,
) -> Result<MonthEndClosingPreview, String> {
    db.get_month_end_closing_preview().map_err(err_str)
}

#[tauri::command]
pub fn execute_month_end_closing(
    db: State<'_, DbManager>,
    cart_is_empty: bool,
) -> Result<MonthEndClosingResult, String> {
    db.execute_month_end_closing(cart_is_empty).map_err(err_str)
}

#[tauri::command]
pub fn list_backups(db: State<'_, DbManager>) -> Result<Vec<BackupFileInfo>, String> {
    db.list_backups().map_err(err_str)
}

#[tauri::command]
pub fn update_store_settings(
    db: State<'_, DbManager>,
    settings: StoreSettings,
) -> Result<StoreSettings, String> {
    let active_guard = db.active.read().map_err(err_str)?;
    let conn = active_guard.conn.lock().map_err(err_str)?;
    conn.execute(
        "UPDATE store_settings
         SET store_name = ?1, address = ?2, phone = ?3, receipt_footer = ?4
         WHERE id = 1",
        params![
            settings.store_name.trim(),
            settings.address.trim(),
            settings.phone.trim(),
            settings.receipt_footer.trim()
        ],
    )
    .map_err(err_str)?;
    load_store_settings_from_conn(&conn).map_err(err_str)
}

#[tauri::command]
pub fn get_system_paths(db: State<'_, DbManager>) -> Result<SystemPathsInfo, String> {
    db.get_system_paths().map_err(err_str)
}

#[tauri::command]
pub fn open_data_folder(
    #[allow(unused_variables)] app: AppHandle,
    #[allow(unused_variables)] db: State<'_, DbManager>,
) -> Result<(), String> {
    #[cfg(desktop)]
    {
        let dir_path = db.app_local_data_dir.to_string_lossy().to_string();
        app.opener()
            .open_path(dir_path, None::<&str>)
            .map_err(err_str)
    }
    #[cfg(not(desktop))]
    {
        Err("Buka folder data hanya tersedia di aplikasi desktop.".to_string())
    }
}

#[tauri::command]
pub fn get_autostart_status(
    #[allow(unused_variables)] app: AppHandle,
) -> Result<bool, String> {
    #[cfg(desktop)]
    {
        app.autolaunch().is_enabled().map_err(err_str)
    }
    #[cfg(not(desktop))]
    {
        Ok(false)
    }
}

#[tauri::command]
pub fn set_autostart_enabled(
    #[allow(unused_variables)] app: AppHandle,
    #[allow(unused_variables)] enabled: bool,
) -> Result<bool, String> {
    #[cfg(desktop)]
    {
        let autolaunch = app.autolaunch();
        if enabled {
            autolaunch.enable().map_err(err_str)?;
        } else {
            autolaunch.disable().map_err(err_str)?;
        }
        autolaunch.is_enabled().map_err(err_str)
    }
    #[cfg(not(desktop))]
    {
        Ok(false)
    }
}
