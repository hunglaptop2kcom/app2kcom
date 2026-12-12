import React from 'react';
import {
  LayoutDashboard,
  PackagePlus,
  Laptop,
  Monitor,
  ShoppingCart,
  Boxes,
  ArrowUpRight,
  Users,
  Zap,
  Wrench,
  HardDrive,
  Cpu,
  Usb,
  RotateCcw,
  AlertTriangle,
  Receipt,
  FolderCog,
  Building2,
  BarChart3,
  History,
  UserCheck,
  ShieldCheck,
  HelpCircle,
  X,
  Crown,
  MessageSquare,
  Wifi,
  Calendar,
  Printer,
  Camera,
  QrCode,
  FileText,
} from 'lucide-react';
import { NavTab } from '../../types/erp';
import { useErpStore } from '../../store/useErpStore';
import { useAuthStore } from '../../store/useAuthStore';
import { canAccessNavTab } from '../../utils/permissions';
import { PWAInstallButton } from '../pwa/PWAInstallButton';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenHelp: () => void;
}

interface NavItem {
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  badgeTone?: 'cyan' | 'rose' | 'amber';
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  mobileOpen,
  onCloseMobile,
  onOpenHelp,
}) => {
  const { state } = useErpStore();
  const { currentUser, connectedDevices } = useAuthStore();
  const onlineDevicesCount = connectedDevices.filter((d) => d.online).length;

  const totalPartsCount = state.parts.length;
  const lowStockCount = state.parts.filter((p) => p.qty <= p.minQty).length;
  const activeRepairsCount = state.repairs.filter(
    (r) => r.outcome === 'active'
  ).length;
  const activeWarrantyCount = state.repairs.filter(
    (r) => r.isWarrantyClaim && r.outcome === 'active'
  ).length;
  const loyalTechCount = state.customers.filter((c) =>
    ['vip', 'loyal', 'technician', 'agency', 'potential'].includes(c.tier)
  ).length;
  const openChatJobsCount = state.chatMessages.filter(
    (m) => m.type === 'job' && m.job?.status === 'open'
  ).length;
  const activeClaimedJobsCount = state.chatMessages.filter(
    (m) => m.type === 'job' && m.job?.status === 'claimed'
  ).length;

  const groups: { title: string; items: NavItem[] }[] = [
    {
      title: 'Chính',
      items: [
        { id: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
        {
          id: 'team-chat',
          label: 'Kênh Chat & Nhận Kèo',
          icon: MessageSquare,
          badge: openChatJobsCount || undefined,
          badgeTone: 'amber',
        },
      ],
    },
    {
      title: 'Kho & Bán hàng',
      items: [
        { id: 'inbound', label: 'Nhập hàng', icon: PackagePlus },
        { id: 'laptop-inventory', label: 'Kho Laptop', icon: Laptop },
        { id: 'pc-inventory', label: 'Kho Máy tính PC', icon: Monitor },
        { id: 'printer-inventory', label: 'Kho Máy in', icon: Printer },
        { id: 'camera-inventory', label: 'Kho Camera', icon: Camera },
        { id: 'pos', label: 'Bán Phụ Kiện (POS)', icon: ShoppingCart },
        {
          id: 'parts-inventory',
          label: 'Kho Phụ kiện & Linh kiện',
          icon: Boxes,
          badge: totalPartsCount,
          badgeTone: 'cyan',
        },
        { id: 'device-sales', label: 'Bán máy & Xuất kho', icon: ArrowUpRight },
        { id: 'quotes', label: 'Báo giá khách hàng', icon: FileText },
        { id: 'customers', label: 'Khách hàng', icon: Users },
        {
          id: 'loyal-technicians',
          label: 'Khách thân thiết & Thợ',
          icon: Crown,
          badge: loyalTechCount || undefined,
          badgeTone: 'amber',
        },
      ],
    },
    {
      title: 'Dịch vụ sửa chữa',
      items: [
        { id: 'quick-repair', label: 'Sửa chữa nhanh', icon: Zap },
        {
          id: 'repair-workflow',
          label: 'Quy trình sửa chữa',
          icon: Wrench,
          badge: activeRepairsCount || undefined,
          badgeTone: 'cyan',
        },
        {
          id: 'repair-storage',
          label: 'Kho máy sửa chữa',
          icon: HardDrive,
          badge: activeRepairsCount || undefined,
          badgeTone: 'rose',
        },
        {
          id: 'repair-parts',
          label: 'Kho linh kiện',
          icon: Cpu,
          badge: lowStockCount || undefined,
          badgeTone: 'amber',
        },
        { id: 'diagnostics', label: 'Kiểm tra máy & USB', icon: Usb },
        {
          id: 'warranty-returns',
          label: 'Nhận máy BH & Lỗi lại',
          icon: RotateCcw,
          badge: activeWarrantyCount || undefined,
          badgeTone: 'rose',
        },
        { id: 'defective-liquidation', label: 'Máy lỗi & Thanh lý', icon: AlertTriangle },
        { id: 'repair-expenses', label: 'Chi phí sửa chữa', icon: Receipt },
        { id: 'qr-center', label: 'Trung tâm Mã QR', icon: QrCode },
      ],
    },
    {
      title: 'Hệ thống',
      items: [
        { id: 'catalog-admin', label: 'Quản trị danh mục', icon: FolderCog },
        { id: 'business-model', label: 'Mô hình kinh doanh', icon: Building2 },
        { id: 'reports', label: 'Báo cáo', icon: BarChart3 },
        { id: 'activity-log', label: 'Nhật ký', icon: History },
        {
          id: 'staff',
          label: 'Quản lý Nhân viên',
          icon: UserCheck,
          badge: activeClaimedJobsCount || undefined,
          badgeTone: 'cyan',
        },
        {
          id: 'device-sync',
          label: 'Kết nối nhiều thiết bị',
          icon: Wifi,
          badge: onlineDevicesCount || undefined,
          badgeTone: 'cyan',
        },
        { id: 'workspace-hub', label: 'Google Sheets & Lịch', icon: Calendar },
        { id: 'system-admin', label: 'Quản trị & Sao lưu', icon: ShieldCheck },
      ],
    },
  ];

  const visibleGroups = groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => canAccessNavTab(currentUser, item.id)),
    }))
    .filter((group) => group.items.length > 0);

  const badgeClass = (tone: NavItem['badgeTone']) => {
    if (tone === 'rose') return 'bg-pink-500/15 text-pink-700 dark:text-pink-400 border-pink-500/35';
    if (tone === 'amber') return 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/35';
    return 'bg-sky-500/15 text-sky-700 dark:text-cyan-300 border-sky-500/35 dark:border-cyan-500/35';
  };

  const navContent = (
    <div className="flex h-full flex-col bg-[#e2e9f4] dark:bg-[#060911] border-r border-slate-300/80 dark:border-cyan-500/15 text-slate-700 dark:text-[#8b9dc3]">
      {/* Brand header */}
      <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-slate-300/80 dark:border-cyan-500/15 bg-gradient-to-r from-[#eaeff7] via-[#e2e9f4] to-[#eaeff7] dark:from-[#0d1321] dark:via-[#0a0e17] dark:to-[#0d1321]">
        <button
          type="button"
          onClick={() => {
            onSelectTab('overview');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-lg"
        >
          <img
            src="/logo-2kcom.png"
            alt="2KCom Logo"
            className="h-9 w-9 shrink-0 rounded-xl object-cover ring-1 ring-cyan-400/45 shadow-[0_0_16px_rgba(0,212,255,0.25)]"
          />
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-tight text-slate-900 dark:text-white leading-tight truncate">
              {state.settings.storeName}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-[#8b9dc3] truncate">
              <span className="font-semibold brand-gradient-text">2KCom ERP</span> ·{' '}
              {state.settings.subtitle}
            </div>
          </div>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          aria-label="Đóng menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5">
        {visibleGroups.map((group) => (
          <div key={group.title}>
            <div className="px-2.5 mb-1.5 text-[11px] font-semibold tracking-wide text-slate-400 dark:text-slate-500">
              {group.title}
            </div>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectTab(item.id);
                        onCloseMobile();
                      }}
                      className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-medium transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 ${
                        active
                          ? 'bg-gradient-to-r from-sky-500/18 via-violet-500/12 to-pink-500/12 text-sky-900 dark:text-cyan-300 border border-sky-500/40 dark:border-cyan-400/40 shadow-[0_2px_12px_rgba(2,132,199,0.12)] dark:shadow-[0_0_16px_rgba(0,212,255,0.12)]'
                          : 'border border-transparent text-slate-700 dark:text-[#8b9dc3] hover:bg-slate-300/50 dark:hover:bg-[#131a2b] hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            active ? 'text-sky-600 dark:text-cyan-400' : 'text-slate-500 dark:text-[#5a6a8a]'
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.badge !== undefined && item.badge > 0 && (
                        <span
                          className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-mono font-semibold tabular-nums ${badgeClass(
                            item.badgeTone
                          )}`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Footer actions */}
      <div className="border-t border-slate-300/80 dark:border-cyan-500/15 p-3 space-y-2">
        <PWAInstallButton />
        <button
          type="button"
          onClick={() => {
            onOpenHelp();
            onCloseMobile();
          }}
          className="w-full flex items-center gap-2.5 rounded-lg border border-slate-300/80 dark:border-cyan-500/20 bg-[#edf2f9] dark:bg-[#0d1321] px-3 py-2 text-left hover:border-sky-500/45 dark:hover:border-cyan-400/45 transition-colors"
        >
          <HelpCircle className="h-4 w-4 text-sky-600 dark:text-cyan-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
              Hỗ trợ Kỹ thuật
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Hướng dẫn sử dụng nhanh
            </div>
          </div>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop fixed sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0 no-print">
        {navContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 w-68 max-w-[85vw] h-full">{navContent}</aside>
        </div>
      )}
    </>
  );
};
