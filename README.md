# KasirFNB — Aplikasi Kasir & Inventory F&B

Aplikasi kasir (POS) dan manajemen stok F&B yang berjalan **100% offline** di komputer kasir (**Windows**, **macOS**, dan **Linux**). Seluruh data transaksi, resep bahan baku, laporan laba-rugi bulanan, hingga backup tersimpan langsung di perangkat Anda tanpa perlu koneksi internet.

---

## Cara Install

Unduh file installer sesuai sistem operasi Anda melalui halaman **[GitHub Releases](https://github.com/libraxcode-code/fnbkasir/releases)**.

### Windows
1. Unduh file **`*-setup.exe`** (atau **`.msi`**) dari rilis terbaru.
2. Klik dua kali file installer tersebut, lalu ikuti langkah pemasangan hingga selesai.
3. Buka **KasirFNB** dari **Start Menu** atau shortcut **Desktop**.

### macOS
1. Unduh file **`.dmg`** sesuai tipe prosesor Mac Anda:
   - **`aarch64`**: untuk Mac Apple Silicon (seri **M1 / M2 / M3 / M4**).
   - **`x64`**: untuk Mac berbasis **Intel**.
2. Buka file `.dmg`, lalu seret ikon **KasirFNB** ke folder **Applications**.
3. Jika saat pertama kali dibuka muncul peringatan keamanan macOS, klik kanan aplikasi **KasirFNB** di folder *Applications* → pilih **Open** (atau izinkan melalui **System Settings → Privacy & Security → Open Anyway**).

### Linux
Pilih format paket sesuai distro Linux yang digunakan:
- **AppImage (Universal — Ubuntu, Linux Mint, Pop!_OS, Fedora, Arch, dll.):**
  1. Unduh file **`.AppImage`**.
  2. Aktifkan izin eksekusi melalui klik kanan file → **Properties → Permissions → Allow executing file as program** (atau lewat terminal: `chmod +x KasirFNB*.AppImage`).
  3. Klik dua kali file `.AppImage` untuk langsung menjalankan aplikasi.
- **Ubuntu / Debian (`.deb`):**
  - Klik dua kali file **`.deb`** untuk memasang melalui Software Center, atau jalankan `sudo apt install ./KasirFNB*.deb`.
- **Fedora / RHEL (`.rpm`):**
  - Jalankan `sudo dnf install ./KasirFNB*.rpm`.

---

## Cara Pakai

### 1. Layar Kasir (Penjualan & Makan Kasir)

![Layar Kasir KasirFNB](docs/screenshots/pos-kasir.png)

- **Menambah Item:** Klik kartu menu di sebelah kiri untuk memasukkannya ke keranjang. Gunakan tombol **`+`** dan **`-`** di panel kanan untuk mengubah jumlah, atau isi **Diskon Transaksi (Rp)** jika ada potongan harga.
- **Cari Cepat & Filter:** Tekan **`F2`** pada keyboard untuk langsung mengetik nama menu/SKU, atau klik tombol kategori di atas daftar menu.
- **Pembayaran & Cetak Struk:** Klik **BAYAR SEKARANG** (atau tekan **`F8`**), pilih metode pembayaran (**TUNAI**, **QRIS**, **TRANSFER**, atau **DEBIT**), masukkan uang diterima bila tunai, lalu konfirmasi. Setelah selesai, jendela struk akan terbuka dan dapat dicetak ke printer thermal lewat tombol **Cetak Struk**.
- **Mode Makan Kasir (`STAFF_MEAL`):** Tekan **`F4`** atau klik **`[F4] MAKAN KASIR`** untuk mencatat konsumsi internal staf. Tagihan otomatis menjadi **Rp 0**, kolom **Catatan Konsumsi Kasir** wajib diisi, dan stok menu beserta bahan bakunya tetap terpotong secara tercatat.

![Mode Makan Kasir](docs/screenshots/pos-staff-meal.png)

---

### 2. Manajemen Inventory & Resep (BOM)

![Manajemen Inventory dan Resep](docs/screenshots/inventory-bom.png)

- Buka tab **Inventory** di navigasi atas untuk memantau seluruh menu jual, bahan baku, nilai aset stok, dan peringatan stok menipis.
- **Tambah Menu / Bahan Baku:** Klik **+ Tambah Produk / Bahan**, pilih tipe (**Menu** atau **Bahan Baku**), lalu isi SKU, nama, harga beli/modal, harga jual, stok awal, batas stok minimum, dan satuan.
- **Atur Resep (BOM):** Klik tombol **Resep** pada baris menu untuk menghubungkan bahan baku yang dibutuhkan per porsi. Setiap kali menu terjual, stok bahan baku otomatis terpotong dan HPP menu dihitung dari total resepnya.
- **Restock & Catat Waste:** Klik **Stok / Waste** untuk menambah stok pembelian masuk (**IN**), penyesuaian hitung ulang (**ADJUSTMENT**), atau mencatat bahan rusak/terbuang (**WASTE** dengan alasan wajib).

---

### 3. Laporan Lintas Bulan & Cetak Ulang Struk

![Laporan Lintas Database](docs/screenshots/laporan-lintas-bulan.png)

- Buka tab **Laporan**, lalu pilih **Periode Database** di pojok kanan atas untuk melihat laporan satu bulan tertentu atau **Semua Periode / Gabungan**.
- Gunakan 4 sub-tab yang tersedia:
  - **Ringkasan per Periode:** Omzet penjualan, HPP, laba kotor, beban konsumsi kasir, beban waste, dan laba operasional bersih.
  - **Riwayat Transaksi & Struk:** Cari nomor invoice atau catatan transaksi, lalu klik untuk melihat detail dan **cetak ulang struk** lama.
  - **Audit Konsumsi Kasir & Waste:** Rincian transaksi internal dan barang rusak/terbuang.
  - **Kartu Stok Lintas Bulan:** Riwayat keluar-masuk stok tiap SKU secara berkesinambungan.

---

### 4. Tutup Bulan

![Tutup Bulan](docs/screenshots/tutup-bulan.png)

- Buka tab **Tutup Bulan** saat pergantian bulan dan pastikan keranjang kasir dalam keadaan kosong.
- Periksa pratinjau rekap akhir bulan (omzet, HPP, laba, dan nilai stok akhir yang akan dibawa ke bulan baru).
- Ketik **`TUTUP BULAN`** di kolom konfirmasi, lalu klik tombol eksekusi tutup bulan. Aplikasi akan otomatis membuat backup database bulan lama, mengarsipkannya sebagai riwayat, membawa sisa stok seluruh produk ke bulan baru, dan mereset nomor invoice mulai dari `0001`.

---

### 5. Pengaturan Outlet, Struk & Auto-Start

![Pengaturan KasirFNB](docs/screenshots/pengaturan.png)

- **Auto-Start:** Aktifkan sakelar **Jalankan Otomatis** jika ingin **KasirFNB** langsung terbuka saat komputer kasir dinyalakan.
- **Folder Database & Backup:** Klik **Buka Folder Database & Backup** untuk langsung membuka folder penyimpanan file database dan hasil backup di perangkat Anda (memudahkan salin cadangan manual ke flashdisk).
- **Identitas Outlet & Struk:** Ubah **Nama Outlet / Kedai**, **Alamat Lengkap**, **Nomor Telepon / WhatsApp**, dan **Catatan Footer Struk**, lalu klik **Simpan Pengaturan Struk**.
