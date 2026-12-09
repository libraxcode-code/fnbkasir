import type { NavTab, Period } from '../types/pos';

interface TopNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  activePeriod: Period;
  cartCount: number;
}

const NAV_ITEMS: { id: NavTab; label: string }[] = [
  { id: 'pos', label: 'Kasir' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'reports', label: 'Laporan' },
  { id: 'closing', label: 'Tutup Bulan' },
  { id: 'settings', label: 'Pengaturan' },
];

export function TopNav({ activeTab, onSelectTab, activePeriod, cartCount }: TopNavProps) {
  return (
    <header className="bg-white border-b-[1.5px] border-[#09090B] pt-[env(safe-area-inset-top)] shrink-0">
      <div className="px-3 md:px-5 h-12 md:h-14 flex items-center justify-between gap-3 md:gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('pos')}
          className="text-lg font-extrabold tracking-tight text-[#09090B] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#09090B]"
        >
          KasirFNB
        </button>

        {/* Zone 2 (Desktop): Clean Single-Line Navigation Links */}
        <nav aria-label="Navigasi utama" className="hidden md:flex items-center gap-6 h-full overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`h-full px-1 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors border-b-[3px] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#09090B] ${
                  isActive
                    ? 'border-[#09090B] text-[#09090B]'
                    : 'border-transparent text-slate-500 hover:text-[#09090B]'
                }`}
              >
                {item.label}
                {item.id === 'pos' && cartCount > 0 ? ` (${cartCount})` : ''}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Active Period Action */}
        <button
          type="button"
          onClick={() => onSelectTab('closing')}
          title={`Database aktif: ${activePeriod.dbFilename}`}
          className="px-2.5 md:px-3 py-1.5 border-[1.5px] border-[#09090B] rounded-[2px] text-[11px] md:text-xs font-mono-num font-semibold text-[#09090B] bg-[#F8FAFC] hover:bg-[#09090B] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {activePeriod.periodLabel}
          <span className="hidden md:inline"> · {activePeriod.dbFilename}</span>
        </button>
      </div>

      {/* Zone 2 (Mobile): Full-width touch-friendly tab row */}
      <nav
        aria-label="Navigasi utama mobile"
        className="md:hidden grid grid-cols-5 border-t border-[#CBD5E1] bg-[#F8FAFC]"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`min-h-[44px] px-1 text-[11px] font-bold flex items-center justify-center text-center leading-tight border-b-[3px] transition-colors cursor-pointer ${
                isActive
                  ? 'border-[#09090B] text-[#09090B] bg-white'
                  : 'border-transparent text-slate-600'
              }`}
            >
              <span>
                {item.label}
                {item.id === 'pos' && cartCount > 0 ? ` (${cartCount})` : ''}
              </span>
            </button>
          );
        })}
      </nav>
    </header>
  );
}
