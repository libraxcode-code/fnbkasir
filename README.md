# KasirFNB POS — Standalone Multi-Platform (Windows, macOS, Linux)

Aplikasi kasir (POS) & manajemen inventory F&B offline-first berbasis **Tauri v2 + React + Rust + SQLite (bundled)** dengan multi-database bulanan, resep BOM bahan baku, pelacakan konsumsi kasir (`STAFF_MEAL`), laporan lintas periode, tutup bulan atomik, dan auto-start sistem.

## Menjalankan Mode Pengembangan (Browser Preview)

**Prasyarat:** Node.js LTS (v20+)

```bash
npm install
npm run dev
```

Pengujian unit & pengecekan tipe:

```bash
npm run lint
npm test
npm run build
```

## Build Aplikasi Desktop Standalone (Lokal)

Untuk mem-build installer/executable langsung di perangkat masing-masing (membutuhkan **Rust stable** + dependensi OS sesuai platform):

```bash
npm install
npm run tauri build
```

- **Windows** (butuh Visual Studio Build Tools C++ & Windows 10/11 SDK — lihat [README_BUILD_WINDOWS.md](README_BUILD_WINDOWS.md)): menghasilkan `.exe` (NSIS) dan `.msi` di `src-tauri/target/release/bundle/`.
- **macOS** (butuh Xcode Command Line Tools): menghasilkan `.dmg` dan `.app` di `src-tauri/target/release/bundle/`.
- **Linux** (butuh `libwebkit2gtk-4.1-dev`, `libappindicator3-dev`, `librsvg2-dev`, `patchelf`, `xdg-utils`): menghasilkan `.AppImage`, `.deb`, dan `.rpm` di `src-tauri/target/release/bundle/`.

## Rilis Otomatis Multi-OS via GitHub Actions

Repositori ini sudah dilengkapi dua workflow di `.github/workflows/`:

1. **[ci.yml](.github/workflows/ci.yml)** — berjalan otomatis pada `push` ke `main`/`master` dan `pull_request` untuk memverifikasi `lint`, `test`, `build`, serta `cargo check` di Ubuntu, macOS, dan Windows.
2. **[release.yml](.github/workflows/release.yml)** — mem-build otomatis **4 target sekaligus** dan mengunggah seluruh installer ke halaman **GitHub Releases**:
   - Windows x64: `*-setup.exe` (NSIS) & `*.msi`
   - macOS Apple Silicon (`aarch64`): `*.dmg`
   - macOS Intel (`x86_64`): `*.dmg`
   - Linux x64 (`ubuntu-22.04`): `*.AppImage`, `*.deb`, `*.rpm`

### Cara Membuat Versi Rilis Baru

1. Samakan versi pada [package.json](package.json), [src-tauri/Cargo.toml](src-tauri/Cargo.toml), dan [src-tauri/tauri.conf.json](src-tauri/tauri.conf.json) (misalnya `1.0.0`).
2. Commit perubahan, lalu buat dan push tag versi:
   ```bash
   git tag v1.0.0
   git push origin v1.0.0
   ```
3. Atau jalankan secara manual dari tab **Actions → Release Multi-Platform (Windows, macOS, Linux) → Run workflow**.
