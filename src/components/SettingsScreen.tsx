import { useEffect, useState } from 'react';
import { FolderOpen, Power, Save, Check } from 'lucide-react';
import type { StoreSettings, SystemPathsInfo } from '../types/pos';
import { posApi } from '../services/posApi';

interface SettingsScreenProps {
  storeSettings: StoreSettings;
  systemPaths: SystemPathsInfo;
  autostartEnabled: boolean;
  onUpdateStoreSettings: (settings: StoreSettings) => Promise<void>;
  onToggleAutostart: (enabled: boolean) => Promise<void>;
}

interface DesktopPlatformInfo {
  isMobile: boolean;
  osLabel: string;
  fileManager: string;
  autostartBackend: string;
  dataLocationLabel: string;
  appInstallLocation: string;
}

function detectDesktopPlatform(appLocalDataDir: string): DesktopPlatformInfo {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent.toLowerCase() : '';
  const pathLower = appLocalDataDir.toLowerCase();

  if (ua.includes('android') || pathLower.includes('/data/user/') || pathLower.includes('/data/data/')) {
    return {
      isMobile: true,
      osLabel: 'Android',
      fileManager: 'Penyimpanan Internal Aplikasi',
      autostartBackend: 'Tidak berlaku di Android',
      dataLocationLabel: 'App Private Storage (Android)',
      appInstallLocation: 'APK Terpasang',
    };
  }
  if (pathLower.includes('/library/application support') || ua.includes('mac os')) {
    return {
      isMobile: false,
      osLabel: 'macOS',
      fileManager: 'Finder',
      autostartBackend: 'macOS LaunchAgent (Login Items)',
      dataLocationLabel: '~/Library/Application Support',
      appInstallLocation: '/Applications/',
    };
  }
  if (pathLower.includes('/.local/share') || (ua.includes('linux') && !ua.includes('android'))) {
    return {
      isMobile: false,
      osLabel: 'Linux',
      fileManager: 'File Manager',
      autostartBackend: 'XDG Autostart (~/.config/autostart)',
      dataLocationLabel: '~/.local/share (XDG_DATA_HOME)',
      appInstallLocation: '/usr/ atau AppImage',
    };
  }
  return {
    isMobile: false,
    osLabel: 'Windows',
    fileManager: 'Windows Explorer',
    autostartBackend: 'Windows Registry HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
    dataLocationLabel: '%LOCALAPPDATA%',
    appInstallLocation: 'C:\\Program Files\\',
  };
}

export function SettingsScreen({
  storeSettings,
  systemPaths,
  autostartEnabled,
  onUpdateStoreSettings,
  onToggleAutostart,
}: SettingsScreenProps) {
  const platformInfo = detectDesktopPlatform(systemPaths.appLocalDataDir);
  const [storeName, setStoreName] = useState(storeSettings.storeName);
  const [address, setAddress] = useState(storeSettings.address);
  const [phone, setPhone] = useState(storeSettings.phone);
  const [receiptFooter, setReceiptFooter] = useState(storeSettings.receiptFooter);
  const [savingStore, setSavingStore] = useState(false);
  const [storeSavedNotice, setStoreSavedNotice] = useState(false);

  const [togglingAutostart, setTogglingAutostart] = useState(false);
  const [folderNotice, setFolderNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setStoreName(storeSettings.storeName);
    setAddress(storeSettings.address);
    setPhone(storeSettings.phone);
    setReceiptFooter(storeSettings.receiptFooter);
  }, [storeSettings]);

  const handleSaveStore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeName.trim()) {
      setError('Nama toko tidak boleh kosong.');
      return;
    }
    setSavingStore(true);
    setError(null);
    setStoreSavedNotice(false);
    try {
      await onUpdateStoreSettings({
        id: 1,
        storeName: storeName.trim(),
        address: address.trim(),
        phone: phone.trim(),
        receiptFooter: receiptFooter.trim(),
      });
      setStoreSavedNotice(true);
      setTimeout(() => setStoreSavedNotice(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingStore(false);
    }
  };

  const handleAutostartSwitch = async () => {
    setTogglingAutostart(true);
    setError(null);
    try {
      await onToggleAutostart(!autostartEnabled);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setTogglingAutostart(false);
    }
  };

  const handleOpenFolder = async () => {
    setError(null);
    try {
      const result = await posApi.openDataFolder();
      if (result.openedInOs) {
        setFolderNotice(`Folder dibuka di ${platformInfo.fileManager}: ${result.path}`);
      } else {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(result.path).catch(() => {});
        }
        setFolderNotice(
          `Path data lokal disalin: ${result.path} (Di aplikasi desktop standalone, tombol ini langsung membuka ${platformInfo.fileManager}).`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#F8FAFC] p-5 space-y-5">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-[#09090B]">
          Pengaturan Sistem &amp; Terminal Kasir
        </h1>
        <p className="text-xs text-slate-600 mt-0.5">
          Konfigurasi auto-start {platformInfo.osLabel}, direktori penyimpanan data SQLite lokal, dan identitas struk toko.
        </p>
      </div>

      {error && (
        <div role="alert" className="p-3 bg-red-50 border-[1.5px] border-[#DC2626] rounded-[2px] text-xs font-semibold text-[#DC2626]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Left Column: System Auto-Start (Desktop) & Local Data Directory */}
        <div className="space-y-5">
          {!platformInfo.isMobile && (
          <section className="bg-white border-[1.5px] border-[#09090B] rounded-[2px] p-5 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Power className="w-4 h-4 text-[#09090B]" aria-hidden="true" />
                  <h2 className="text-sm font-extrabold text-[#09090B]">
                    Auto-Start {platformInfo.osLabel}
                  </h2>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Aktifkan agar KasirFNB langsung terbuka otomatis setiap kali komputer kasir dinyalakan (<span className="font-mono-num text-[#09090B]">{platformInfo.autostartBackend}</span>).
                </p>
              </div>
            </div>

            <div className="p-3.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-[2px] flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-bold text-[#09090B]">
                  Jalankan Otomatis Saat {platformInfo.osLabel} Menyala
                </p>
                <p
                  data-testid="autostart-status-text"
                  className={`text-[11px] font-mono-num font-bold mt-0.5 ${
                    autostartEnabled ? 'text-[#059669]' : 'text-slate-500'
                  }`}
                >
                  Status: {autostartEnabled ? 'AKTIF (Auto-Start Nyala)' : 'NONAKTIF (Manual)'}
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={autostartEnabled}
                aria-label={`Jalankan Otomatis Saat ${platformInfo.osLabel} Menyala`}
                disabled={togglingAutostart}
                onClick={handleAutostartSwitch}
                className={`inline-flex items-center w-14 h-7 px-[3px] rounded-[2px] border-[1.5px] border-[#09090B] transition-colors shrink-0 cursor-pointer ${
                  autostartEnabled ? 'bg-[#059669]' : 'bg-slate-200'
                }`}
              >
                <span
                  className={`block w-5 h-5 bg-white border border-[#09090B] rounded-[1px] transition-transform ${
                    autostartEnabled ? 'translate-x-[27px]' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </section>
          )}

          {/* Local Storage & Backup Directory Card */}
          <section className="bg-white border-[1.5px] border-[#09090B] rounded-[2px] p-5 space-y-4">
            <div className="space-y-1">
              <h2 className="text-sm font-extrabold text-[#09090B]">
                Lokasi Penyimpanan Database &amp; Backup ({platformInfo.dataLocationLabel})
              </h2>
              <p className="text-xs text-slate-600">
                Seluruh file SQLite disimpan terpisah dari folder instalasi (<span className="font-mono-num">{platformInfo.appInstallLocation}</span>) agar aman dari batasan hak akses OS dan mudah disalin manual.
              </p>
            </div>

            <div className="bg-[#F8FAFC] border border-[#CBD5E1] rounded-[2px] divide-y divide-[#CBD5E1] text-xs font-mono-num">
              <div className="p-2.5">
                <span className="block text-[10px] font-sans font-bold text-slate-500">
                  FOLDER UTAMA DATA LOKAL
                </span>
                <span className="text-[#09090B] break-all">{systemPaths.appLocalDataDir}</span>
              </div>
              <div className="p-2.5">
                <span className="block text-[10px] font-sans font-bold text-slate-500">
                  MASTER INDEX
                </span>
                <span className="text-[#09090B] break-all">{systemPaths.masterIndexPath}</span>
              </div>
              <div className="p-2.5">
                <span className="block text-[10px] font-sans font-bold text-slate-500">
                  DATABASE BULAN AKTIF
                </span>
                <span className="text-[#059669] font-bold break-all">{systemPaths.activeDbPath}</span>
              </div>
              <div className="p-2.5">
                <span className="block text-[10px] font-sans font-bold text-slate-500">
                  DIREKTORI BACKUP
                </span>
                <span className="text-[#09090B] break-all">{systemPaths.backupsDir}</span>
              </div>
            </div>

            {!platformInfo.isMobile && (
              <button
                type="button"
                onClick={handleOpenFolder}
                className="w-full h-10 px-4 bg-[#09090B] hover:bg-slate-800 text-white rounded-[2px] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <FolderOpen className="w-4 h-4" aria-hidden="true" />
                Buka Folder Database &amp; Backup
              </button>
            )}

            {folderNotice && (
              <div
                role="status"
                className="p-2.5 bg-[#F8FAFC] border border-[#09090B] rounded-[2px] text-[11px] font-mono-num text-[#09090B]"
              >
                {folderNotice}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Store Profile & Thermal Receipt Settings */}
        <section className="bg-white border-[1.5px] border-[#09090B] rounded-[2px] p-5">
          <form onSubmit={handleSaveStore} className="space-y-4 text-xs">
            <div>
              <h2 className="text-sm font-extrabold text-[#09090B]">
                Identitas Outlet &amp; Pengaturan Struk
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Informasi ini dicetak pada header dan footer struk thermal serta otomatis ikut terbawa saat Tutup Bulan.
              </p>
            </div>

            <div>
              <label htmlFor="store-name" className="block font-bold text-[#09090B] mb-1">
                Nama Outlet / Kedai
              </label>
              <input
                id="store-name"
                type="text"
                required
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                className="w-full h-10 px-3 border-[1.5px] border-[#09090B] rounded-[2px] text-sm font-semibold"
              />
            </div>

            <div>
              <label htmlFor="store-address" className="block font-bold text-[#09090B] mb-1">
                Alamat Lengkap
              </label>
              <input
                id="store-address"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full h-10 px-3 border border-[#CBD5E1] focus:border-[#09090B] rounded-[2px] text-sm"
              />
            </div>

            <div>
              <label htmlFor="store-phone" className="block font-bold text-[#09090B] mb-1">
                Nomor Telepon / WhatsApp
              </label>
              <input
                id="store-phone"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full h-10 px-3 font-mono-num border border-[#CBD5E1] focus:border-[#09090B] rounded-[2px] text-sm"
              />
            </div>

            <div>
              <label htmlFor="store-footer" className="block font-bold text-[#09090B] mb-1">
                Catatan Footer Struk
              </label>
              <textarea
                id="store-footer"
                rows={3}
                value={receiptFooter}
                onChange={(e) => setReceiptFooter(e.target.value)}
                className="w-full p-3 border border-[#CBD5E1] focus:border-[#09090B] rounded-[2px] text-sm resize-none"
              />
            </div>

            <div className="pt-2 flex items-center justify-between gap-3">
              <div>
                {storeSavedNotice && (
                  <span
                    role="status"
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#059669]"
                  >
                    <Check className="w-4 h-4" aria-hidden="true" />
                    Pengaturan toko tersimpan
                  </span>
                )}
              </div>
              <button
                type="submit"
                disabled={savingStore}
                className="h-10 px-5 bg-[#059669] hover:bg-[#047857] text-white rounded-[2px] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" aria-hidden="true" />
                {savingStore ? 'Menyimpan...' : 'Simpan Pengaturan Struk'}
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
