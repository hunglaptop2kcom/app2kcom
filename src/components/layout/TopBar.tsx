import React, { useState } from 'react';
import {
  Menu,
  Search,
  Sun,
  Moon,
  UserCheck,
  Wifi,
  WifiOff,
  KeyRound,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { NavTab } from '../../types/erp';
import { useErpStore } from '../../store/useErpStore';
import { useAuthStore } from '../../store/useAuthStore';
import { canAccessNavTab } from '../../utils/permissions';
import { PWAInstallButton } from '../pwa/PWAInstallButton';
import { Modal } from '../common/Modal';

interface TopBarProps {
  activeTab: NavTab;
  onOpenMobileMenu: () => void;
  onNavigate: (tab: NavTab) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenQuickLookup: () => void;
}

const TAB_TITLES: Record<NavTab, string> = {
  overview: 'Tổng quan',
  'team-chat': 'Kênh Chat & Nhận Kèo',
  inbound: 'Nhập hàng',
  'laptop-inventory': 'Kho Laptop',
  'pc-inventory': 'Kho Máy tính PC',
  'printer-inventory': 'Kho Máy in',
  'camera-inventory': 'Kho Camera',
  pos: 'Bán Phụ Kiện (POS)',
  'parts-inventory': 'Kho Phụ kiện & Linh kiện',
  'device-sales': 'Bán máy & Xuất kho',
  quotes: 'Báo giá khách hàng',
  customers: 'Khách hàng',
  'loyal-technicians': 'Khách thân thiết & Thợ',
  'quick-repair': 'Sửa chữa nhanh',
  'repair-workflow': 'Quy trình sửa chữa',
  'repair-storage': 'Kho máy sửa chữa',
  'repair-parts': 'Kho linh kiện',
  diagnostics: 'Kiểm tra máy & USB',
  'warranty-returns': 'Nhận máy BH & Lỗi lại',
  'defective-liquidation': 'Máy lỗi & Thanh lý',
  'repair-expenses': 'Chi phí sửa chữa',
  'qr-center': 'Trung tâm Mã QR Tra cứu & Kiểm kho',
  'catalog-admin': 'Quản trị danh mục',
  'business-model': 'Mô hình kinh doanh',
  reports: 'Báo cáo',
  'activity-log': 'Nhật ký',
  staff: 'Quản lý Nhân viên',
  'device-sync': 'Kết nối nhiều thiết bị',
  'workspace-hub': 'Google Sheets, Lịch & Firestore',
  'system-admin': 'Quản trị & Sao lưu',
};

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onOpenMobileMenu,
  onNavigate,
  isDark,
  onToggleTheme,
  onOpenQuickLookup,
}) => {
  const { state, notify } = useErpStore();
  const {
    currentUser,
    wsConnected,
    connectedDevices,
    logout,
    changeOwnPassword,
  } = useAuthStore();

  const [showActorMenu, setShowActorMenu] = useState(false);
  const [pwdModalOpen, setPwdModalOpen] = useState(false);
  const [currPwd, setCurrPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);

  const onlineDevicesCount = connectedDevices.filter((d) => d.online).length;
  const canOpenSync = canAccessNavTab(currentUser, 'device-sync');
  const canOpenPos = canAccessNavTab(currentUser, 'pos');

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPwd.length < 6) {
      notify('Mật khẩu mới cần tối thiểu 6 ký tự', 'error');
      return;
    }
    if (newPwd !== confirmPwd) {
      notify('Xác nhận mật khẩu mới chưa khớp', 'error');
      return;
    }
    setSavingPwd(true);
    try {
      const res = await changeOwnPassword(currPwd, newPwd);
      if (res.ok) {
        notify('Đã đổi mật khẩu đăng nhập thành công');
        setCurrPwd('');
        setNewPwd('');
        setConfirmPwd('');
        setPwdModalOpen(false);
      } else {
        notify(res.error || 'Đổi mật khẩu thất bại', 'error');
      }
    } finally {
      setSavingPwd(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-300/80 dark:border-cyan-500/20 bg-[#eef2f8]/90 dark:bg-[#0a0e17]/90 px-4 lg:px-6 py-2.5 backdrop-blur-xl no-print">
      {/* Zone 1: Menu toggle + breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden rounded-lg border border-slate-300 dark:border-cyan-500/20 p-2 text-slate-700 dark:text-[#8b9dc3] hover:bg-slate-200/70 dark:hover:bg-[#131a2b]"
          aria-label="Mở menu điều hướng"
        >
          <Menu className="h-4 w-4" />
        </button>
        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="font-semibold text-slate-900 dark:text-white whitespace-nowrap">
            {state.settings.storeName}
          </span>
          <span className="text-sky-600/60 dark:text-cyan-400/60" aria-hidden="true">/</span>
          <span className="text-slate-600 dark:text-[#8b9dc3] truncate">
            {TAB_TITLES[activeTab]}
          </span>
        </div>
      </div>

      {/* Zone 2: Quick lookup trigger */}
      <button
        type="button"
        onClick={onOpenQuickLookup}
        className="hidden sm:flex items-center gap-2 rounded-full border border-slate-300/90 dark:border-cyan-500/25 bg-[#f4f7fc] dark:bg-[#0d1321]/90 px-4 py-1.5 text-xs text-slate-600 dark:text-[#8b9dc3] hover:border-sky-500/50 dark:hover:border-cyan-400/50 hover:text-slate-900 dark:hover:text-white transition-all whitespace-nowrap shrink-0"
      >
        <Search className="h-3.5 w-3.5 text-sky-600 dark:text-cyan-400" />
        <span>Tra cứu nhanh IMEI / Phiếu sửa / SKU</span>
      </button>

      {/* Zone 3: Multi-device Sync + PWA Install + Theme + Authenticated Employee */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            if (canOpenSync) onNavigate('device-sync');
          }}
          title={
            wsConnected
              ? `Đang đồng bộ trực tuyến (${onlineDevicesCount} thiết bị online)`
              : 'Đang kết nối lại đồng bộ nhiều thiết bị'
          }
          className={`hidden md:inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-mono font-medium transition-colors whitespace-nowrap ${
            wsConnected
              ? 'border-emerald-600/35 dark:border-emerald-400/35 bg-emerald-500/12 text-emerald-700 dark:text-[#00ff88] hover:bg-emerald-500/20'
              : 'border-pink-500/40 bg-pink-500/12 text-pink-700 dark:text-pink-300'
          } ${!canOpenSync ? 'cursor-default' : ''}`}
        >
          {wsConnected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
          <span className="tabular-nums">{onlineDevicesCount || 1} LIVE</span>
        </button>

        <div className="hidden lg:block">
          <PWAInstallButton compact />
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          title={isDark ? 'Chuyển giao diện sáng dịu mắt' : 'Chuyển giao diện tối'}
          aria-label="Đổi giao diện sáng tối"
          className="rounded-lg border border-slate-300/90 dark:border-cyan-500/20 bg-[#f4f7fc] dark:bg-[#0d1321] p-2 text-slate-700 dark:text-[#8b9dc3] hover:border-sky-500/45 dark:hover:bg-[#131a2b] transition-colors"
        >
          {isDark ? <Sun className="h-4 w-4 text-cyan-400" /> : <Moon className="h-4 w-4 text-indigo-600" />}
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setShowActorMenu((v) => !v)}
            className="flex items-center gap-2 rounded-full border border-slate-300/90 dark:border-cyan-500/25 bg-[#f4f7fc] dark:bg-[#0d1321] px-3 py-1.5 text-xs hover:border-pink-500/50 transition-colors whitespace-nowrap shrink-0"
          >
            <UserCheck className="h-3.5 w-3.5 text-sky-600 dark:text-cyan-400 shrink-0" />
            <span className="font-medium text-slate-800 dark:text-slate-100 max-w-[130px] truncate">
              {currentUser?.staffName || 'Nhân viên'}
            </span>
            {currentUser?.isDefaultPassword && (
              <span className="rounded bg-pink-500/15 border border-pink-500/40 px-1.5 py-0.5 text-[10px] font-semibold text-pink-700 dark:text-pink-300">
                Đổi MK
              </span>
            )}
          </button>

          {showActorMenu && (
            <div className="absolute right-0 mt-1.5 w-64 rounded-xl border border-slate-300 dark:border-cyan-500/25 bg-[#f4f7fc] dark:bg-[#0d1321] p-2 shadow-2xl z-40 space-y-1 text-xs">
              <div className="px-2.5 py-1.5 rounded-lg bg-[#e6ecf5] dark:bg-[#060911] border border-slate-300/60 dark:border-cyan-500/15">
                <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-[#00ff88] shrink-0" />
                  <span className="truncate">{currentUser?.staffName}</span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  @{currentUser?.username} · <span className="text-sky-700 dark:text-cyan-400 font-medium">{currentUser?.role}</span>
                </div>
                <div className="text-[10px] text-emerald-700 dark:text-[#00ff88] font-mono mt-0.5">
                  {currentUser?.isPrimaryAdmin
                    ? 'Toàn quyền Quản trị viên'
                    : `${currentUser?.permissions.length || 0} quyền được cấp`}
                </div>
              </div>

              {canOpenSync && (
                <button
                  type="button"
                  onClick={() => {
                    setShowActorMenu(false);
                    onNavigate('device-sync');
                  }}
                  className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
                >
                  <Wifi className="h-3.5 w-3.5" />
                  <span>Kết nối nhiều thiết bị ({onlineDevicesCount || 1})</span>
                </button>
              )}

              {canOpenPos && (
                <button
                  type="button"
                  onClick={() => {
                    setShowActorMenu(false);
                    onNavigate('pos');
                  }}
                  className="w-full rounded-lg px-2.5 py-2 text-left text-emerald-600 dark:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
                >
                  Mở quầy thu ngân (POS)
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setShowActorMenu(false);
                  setPwdModalOpen(true);
                }}
                className="w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <span className="flex items-center gap-2">
                  <KeyRound className="h-3.5 w-3.5 text-amber-400" />
                  <span>Đổi mật khẩu cá nhân</span>
                </span>
                {currentUser?.isDefaultPassword && (
                  <span className="text-[10px] font-semibold text-amber-400">Mặc định</span>
                )}
              </button>

              <div className="my-1 border-t border-slate-200 dark:border-slate-800" />

              <button
                type="button"
                onClick={() => {
                  setShowActorMenu(false);
                  void logout();
                }}
                className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-rose-400 hover:bg-rose-500/10 font-medium"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Đăng xuất khỏi thiết bị này</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Change Own Password Modal */}
      <Modal
        open={pwdModalOpen}
        onClose={() => setPwdModalOpen(false)}
        title="Đổi mật khẩu tài khoản"
        subtitle={`Tài khoản: @${currentUser?.username || ''}`}
        maxWidth="sm"
      >
        <form onSubmit={handleChangePassword} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-slate-400 mb-1">Mật khẩu hiện tại</label>
            <input
              type="password"
              required
              value={currPwd}
              onChange={(e) => setCurrPwd(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-400 mb-1">Mật khẩu mới (≥ 6 ký tự)</label>
            <input
              type="password"
              required
              minLength={6}
              value={newPwd}
              onChange={(e) => setNewPwd(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-400 mb-1">Nhập lại mật khẩu mới</label>
            <input
              type="password"
              required
              minLength={6}
              value={confirmPwd}
              onChange={(e) => setConfirmPwd(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPwdModalOpen(false)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium"
            >
              Huỷ
            </button>
            <button
              type="submit"
              disabled={savingPwd}
              className="rounded-lg bg-amber-500 px-4 py-2 font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
            >
              Lưu mật khẩu mới
            </button>
          </div>
        </form>
      </Modal>
    </header>
  );
};

