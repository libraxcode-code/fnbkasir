# Panduan Build Installer Windows (`.exe` NSIS) — KasirFNB

## 1. Struktur Folder Proyek

```text
kasirfnb/
├── index.html
├── package.json
├── tailwind.config.js
├── tsconfig.json
├── vite.config.ts
├── src/
│   ├── main.tsx
│   ├── App.tsx
│   ├── index.css
│   ├── types/pos.ts
│   ├── utils/posLogic.ts
│   ├── utils/posLogic.test.ts
│   ├── services/
│   │   ├── browserDbEngine.ts     # Fallback multi-DB di browser preview
│   │   └── posApi.ts              # Bridge otomatis Tauri v2 IPC <-> Browser
│   └── components/
│       ├── TopNav.tsx
│       ├── PosScreen.tsx          # Split-Screen 65:35 + Sakelar SALE / STAFF_MEAL + Validasi Bahan Baku
│       ├── PaymentModal.tsx       # Modal Pembayaran [F8] + Validasi Catatan
│       ├── ReceiptModal.tsx       # Cetak / Cetak Ulang Struk Thermal 58/80mm
│       ├── InventoryScreen.tsx    # Tabel Inventory Padat + Resep BOM + Restock/Waste
│       ├── ReportsScreen.tsx      # Laporan Lintas Database + Kartu Stok Lintas Bulan
│       ├── MonthEndClosingScreen.tsx # Tutup Bulan Atomik + Riwayat Backup
│       └── SettingsScreen.tsx     # Auto-Start Windows + AppData + Profil Struk
└── src-tauri/
    ├── Cargo.toml                 # Tauri v2, rusqlite (bundled), autostart, opener, LTO/strip
    ├── build.rs
    ├── tauri.conf.json            # Konfigurasi NSIS Installer Windows & WebView2
    ├── capabilities/
    │   └── default.json           # Izin autostart & opener folder AppData
    └── src/
        ├── main.rs                # Entrypoint Windows (windows_subsystem = "windows")
        ├── lib.rs                 # Registrasi plugin autostart, first-run init, commands
        ├── models.rs              # Struct serde sesuai skema SQLite
        ├── db_manager.rs          # AppData, master_index.db, RwLock hot-swap, Tutup Bulan
        ├── report_service.rs      # SQLITE_OPEN_READ_ONLY + ATTACH DATABASE lintas bulan
        └── commands.rs            # Seluruh Tauri commands POS, Inventory, Laporan, Settings
```

## 2. Prasyarat Build di Windows 10 / 11

1. **Rust Toolchain (MSVC)**: Instal melalui `rustup-init.exe` (`x86_64-pc-windows-msvc`).
2. **Visual Studio Build Tools 2022**: Centang workload **Desktop development with C++** dan **Windows 10/11 SDK**.
3. **Node.js LTS (v20+)**: Untuk mem-build bundle frontend Vite (`dist/`).
4. **Tauri CLI v2**:
   ```powershell
   cargo install tauri-cli --version "^2.0.0"
   ```
   *(Atau gunakan `npx @tauri-apps/cli@latest` tanpa instal global).*

## 3. Perintah Build Installer `.exe` (NSIS)

Jalankan perintah berikut di root folder proyek pada terminal PowerShell Windows:

```powershell
# 1. Instal dependensi frontend
npm install

# 2. Build aplikasi desktop + Windows NSIS Setup Installer (.exe)
cargo tauri build
```

Atau menggunakan npm script:
```powershell
npx @tauri-apps/cli build
```

> **Catatan Mode 100% Offline Tanpa Internet di PC Kasir:**
> Secara bawaan `tauri.conf.json` memakai `embedBootstrapper` untuk WebView2. Windows 10/11 modern umumnya sudah memiliki Microsoft Edge WebView2 bawaan. Jika menargetkan PC kasir Windows 10 lama yang benar-benar offline, ubah `webviewInstallMode` di `src-tauri/tauri.conf.json` menjadi `"type": "offlineInstaller"` atau `"type": "fixedRuntime"` lalu sertakan file WebView2 Evergreen Standalone Installer (`MicrosoftEdgeWebView2RuntimeInstallerX64.exe`).

## 4. Lokasi File Output Installer Siap Distribusi

Setelah build selesai, salin file tunggal berikut ke flashdisk atau jaringan lokal untuk diinstal di PC kasir:

```text
src-tauri\target\release\bundle\nsis\KasirFNB_1.0.0_x64-setup.exe
```

## 5. Lokasi Database & Backup di PC Kasir Setelah Instalasi

Aplikasi terinstal di `C:\Users\<User>\AppData\Local\KasirFNB\` (atau `Program Files` jika diubah ke `perMachine`), sedangkan seluruh database SQLite disimpan aman di:

```text
%LOCALAPPDATA%\com.kasirfnb.pos\
├── data\
│   ├── master_index.db
│   ├── pos_2026_11.db          # Arsip (Read-Only)
│   └── pos_2026_12.db          # Database Bulan Aktif
└── backups\
    └── pos_2026_11_closed_20261130_235901.db
```
