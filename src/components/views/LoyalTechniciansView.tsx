import React, { useMemo, useState } from 'react';
import {
  Crown,
  Wrench,
  DollarSign,
  TrendingUp,
  Search,
  Plus,
  UserPlus,
  Compass,
  ShoppingCart,
  ArrowUpRight,
  Percent,
} from 'lucide-react';
import { Customer, CustomerTier, NavTab } from '../../types/erp';
import { useErpStore } from '../../store/useErpStore';
import { formatDate, formatVnd } from '../../utils/format';
import { Modal } from '../common/Modal';

interface LoyalTechniciansViewProps {
  onNavigate: (tab: NavTab) => void;
}

const LOYAL_TIERS: CustomerTier[] = ['vip', 'loyal', 'technician', 'agency', 'potential'];

const TIER_META: Record<CustomerTier, { label: string; tone: string }> = {
  vip: {
    label: 'Khách VIP',
    tone: 'text-amber-400 border-amber-500/40 bg-amber-500/15',
  },
  loyal: {
    label: 'Thân thiết',
    tone: 'text-rose-400 border-rose-500/40 bg-rose-500/15',
  },
  technician: {
    label: 'Thợ quen / Kỹ thuật',
    tone: 'text-sky-400 border-sky-500/40 bg-sky-500/15',
  },
  agency: {
    label: 'Đại lý / Cửa hàng',
    tone: 'text-purple-400 border-purple-500/40 bg-purple-500/15',
  },
  potential: {
    label: 'Thân thiết tiềm năng',
    tone: 'text-indigo-400 border-indigo-500/40 bg-indigo-500/15',
  },
  retail: {
    label: 'Khách lẻ',
    tone: 'text-emerald-400 border-emerald-500/40 bg-emerald-500/15',
  },
  new: {
    label: 'Khách mới',
    tone: 'text-teal-400 border-teal-500/40 bg-teal-500/15',
  },
};

export const LoyalTechniciansView: React.FC<LoyalTechniciansViewProps> = ({ onNavigate }) => {
  const { state, addCustomer, updateCustomer, recordCustomerPayment, notify } = useErpStore();

  const [segment, setSegment] = useState<'all' | 'technicians' | 'loyal'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [promoteOpen, setPromoteOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [debtPayInput, setDebtPayInput] = useState(0);

  // Form state
  const [fName, setFName] = useState('');
  const [fPhone, setFPhone] = useState('');
  const [fAddress, setFAddress] = useState('');
  const [fTier, setFTier] = useState<CustomerTier>('technician');
  const [fPartnerShop, setFPartnerShop] = useState('');
  const [fDiscount, setFDiscount] = useState(10);
  const [fNote, setFNote] = useState('');

  const loyalAndTechCustomers = useMemo(
    () => state.customers.filter((c) => LOYAL_TIERS.includes(c.tier)),
    [state.customers]
  );

  const regularCustomers = useMemo(
    () => state.customers.filter((c) => !LOYAL_TIERS.includes(c.tier)),
    [state.customers]
  );

  const vipList = loyalAndTechCustomers.filter(
    (c) => c.tier === 'vip' || c.tier === 'loyal' || c.tier === 'potential'
  );
  const techList = loyalAndTechCustomers.filter(
    (c) => c.tier === 'technician' || c.tier === 'agency'
  );

  const totalRevenue = loyalAndTechCustomers.reduce((s, c) => s + c.totalSpent, 0);
  const allCustomersRevenue = state.customers.reduce((s, c) => s + c.totalSpent, 0);
  const revenueSharePct =
    allCustomersRevenue > 0 ? Math.round((totalRevenue / allCustomersRevenue) * 100) : 0;
  const totalDebt = loyalAndTechCustomers.reduce(
    (s, c) => s + Math.max(0, c.totalSpent - c.totalPaid),
    0
  );
  const debtCount = loyalAndTechCustomers.filter((c) => c.totalSpent - c.totalPaid > 0).length;

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return loyalAndTechCustomers.filter((c) => {
      if (segment === 'technicians' && c.tier !== 'technician' && c.tier !== 'agency') {
        return false;
      }
      if (segment === 'loyal' && c.tier !== 'vip' && c.tier !== 'loyal' && c.tier !== 'potential') {
        return false;
      }
      if (q) {
        const hay = `${c.name} ${c.phone} ${c.address} ${c.partnerShop || ''} ${c.note}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [loyalAndTechCustomers, segment, searchQuery]);

  const selectedCustomer = useMemo(
    () => state.customers.find((c) => c.id === selectedId) || null,
    [state.customers, selectedId]
  );

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fName.trim()) return;
    addCustomer({
      name: fName.trim(),
      phone: fPhone.trim() || '0',
      address: fAddress.trim(),
      tier: fTier,
      partnerShop: fPartnerShop.trim() || undefined,
      discountPercent: Math.max(0, Math.min(50, fDiscount)),
      note: fNote.trim(),
    });
    setFName('');
    setFPhone('');
    setFAddress('');
    setFPartnerShop('');
    setFNote('');
    setAddOpen(false);
  };

  const getActivityStats = (c: Customer) => {
    const repairCount = state.repairs.filter(
      (r) => r.customerId === c.id || (c.phone !== '0' && r.customerPhone === c.phone)
    ).length;
    const orderCount = state.orders.filter((o) => o.customerId === c.id).length;
    return { repairCount, orderCount };
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Khách hàng thân thiết &amp; Đối tác Thợ
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Quản lý danh sách khách VIP thân thiết, anh em thợ sửa chữa / cửa hàng đối tác, chính sách giá thợ &amp; công nợ riêng
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPromoteOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131c2b] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-amber-500/50 whitespace-nowrap"
          >
            <UserPlus className="h-3.5 w-3.5 text-amber-400" />
            <span>Nâng hạng từ Khách thường ({regularCustomers.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Thêm Khách thân thiết / Thợ</span>
          </button>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="rounded-xl border border-amber-500/35 bg-white dark:bg-[#111927] p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Crown className="h-4 w-4 text-amber-400" />
            <span>Khách hàng thân thiết (VIP)</span>
          </div>
          <div className="mt-2.5 text-2xl font-bold tabular-nums">{vipList.length}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Chi tiêu: {formatVnd(vipList.reduce((s, c) => s + c.totalSpent, 0))}
          </div>
        </div>

        <div className="rounded-xl border border-sky-500/35 bg-white dark:bg-[#111927] p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Wrench className="h-4 w-4 text-sky-400" />
            <span>Thợ quen &amp; Cửa hàng đối tác</span>
          </div>
          <div className="mt-2.5 text-2xl font-bold tabular-nums">{techList.length}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Tự động áp dụng Giá thợ tại POS
          </div>
        </div>

        <div className="rounded-xl border border-emerald-500/35 bg-white dark:bg-[#111927] p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <DollarSign className="h-4 w-4 text-emerald-400" />
            <span>Doanh số nhóm ưu tiên</span>
          </div>
          <div className="mt-2.5 text-2xl font-bold font-mono tabular-nums text-emerald-400">
            {formatVnd(totalRevenue)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
            Chiếm {revenueSharePct}% tổng doanh số khách hàng
          </div>
        </div>

        <div className="rounded-xl border border-rose-500/35 bg-white dark:bg-[#111927] p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <TrendingUp className="h-4 w-4 text-rose-400" />
            <span>Công nợ Thợ &amp; VIP</span>
          </div>
          <div className="mt-2.5 text-2xl font-bold font-mono tabular-nums text-rose-400">
            {formatVnd(totalDebt)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {debtCount} đối tác / khách còn công nợ
          </div>
        </div>
      </div>

      {/* Segment Filter & Search */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#0d1420] p-1 text-xs gap-1">
            {[
              { id: 'all' as const, label: `Tất cả (${loyalAndTechCustomers.length})` },
              { id: 'technicians' as const, label: `Thợ quen & Đại lý (${techList.length})` },
              { id: 'loyal' as const, label: `Khách thân thiết VIP (${vipList.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSegment(t.id)}
                className={`rounded-md px-3 py-1.5 font-semibold transition-colors whitespace-nowrap ${
                  segment === t.id
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-500 dark:text-slate-300 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên khách, tên tiệm thợ, SĐT, ghi chú..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] pl-9 pr-3 py-2 text-xs focus:border-amber-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Directory Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold">
            Danh sách Khách thân thiết &amp; Thợ ({filteredList.length})
          </h2>
          <span className="text-[11px] text-slate-400">
            Bấm Hồ sơ 360° để chỉnh mức chiết khấu, thu công nợ hoặc xem máy đã gửi sửa
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-400 bg-slate-50/70 dark:bg-[#0e1523]">
                <th className="py-3 px-4">KHÁCH HÀNG / TIỆM THỢ</th>
                <th className="py-3 px-3">PHÂN NHÓM</th>
                <th className="py-3 px-3">CHÍNH SÁCH ƯU ĐÃI</th>
                <th className="py-3 px-3">LỊCH SỬ GIAO DỊCH</th>
                <th className="py-3 px-3 text-right">TỔNG CHI TIÊU</th>
                <th className="py-3 px-3 text-right">CÔNG NỢ</th>
                <th className="py-3 px-4 text-right">THAO TÁC NHANH</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 text-xs">
              {filteredList.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Chưa có khách thân thiết hoặc thợ nào khớp bộ lọc.
                  </td>
                </tr>
              ) : (
                filteredList.map((c) => {
                  const debt = Math.max(0, c.totalSpent - c.totalPaid);
                  const tierInfo = TIER_META[c.tier];
                  const stats = getActivityStats(c);
                  const isTech = c.tier === 'technician' || c.tier === 'agency';
                  return (
                    <tr
                      key={c.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/35 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                          {isTech ? (
                            <Wrench className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                          ) : (
                            <Crown className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                          )}
                          <span>{c.name}</span>
                        </div>
                        <div className="text-[11px] font-mono text-emerald-400 mt-0.5">
                          {c.phone}
                          {c.partnerShop && (
                            <span className="ml-2 font-sans text-sky-300">
                              · {c.partnerShop}
                            </span>
                          )}
                        </div>
                        {c.address && (
                          <div className="text-[11px] text-slate-400">{c.address}</div>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${tierInfo.tone}`}
                        >
                          {tierInfo.label}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <div className="inline-flex items-center gap-1 font-semibold text-amber-400 tabular-nums">
                          <Percent className="h-3 w-3" />
                          <span>
                            {isTech ? 'Áp dụng Giá Thợ' : 'Ưu đãi Thân thiết'}
                            {c.discountPercent ? ` (-${c.discountPercent}%)` : ''}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 truncate max-w-[200px]">
                          {c.note || 'Ưu tiên tiếp nhận & bảo hành'}
                        </div>
                      </td>
                      <td className="py-3 px-3 tabular-nums">
                        <div className="font-medium text-slate-700 dark:text-slate-200">
                          {stats.repairCount} phiếu sửa · {stats.orderCount} đơn POS
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Mua {c.devicesBought} máy · Tham gia {formatDate(c.createdAt)}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums">
                        {formatVnd(c.totalSpent)}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono font-semibold tabular-nums ${
                          debt > 0 ? 'text-rose-400' : 'text-emerald-400'
                        }`}
                      >
                        {formatVnd(debt)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onNavigate('pos')}
                            title="Mở quầy POS bán giá thợ / ưu đãi"
                            className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/20 whitespace-nowrap"
                          >
                            <ShoppingCart className="h-3.5 w-3.5" />
                            <span>Bán POS</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedId(c.id);
                              setDebtPayInput(debt);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1.5 text-[11px] font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap"
                          >
                            <Compass className="h-3.5 w-3.5" />
                            <span>Hồ sơ 360°</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add VIP / Technician Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Thêm Khách hàng thân thiết hoặc Thợ đối tác"
        maxWidth="lg"
      >
        <form onSubmit={handleAdd} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-400 mb-1">Họ tên / Tên liên hệ *</label>
              <input
                type="text"
                required
                value={fName}
                onChange={(e) => setFName(e.target.value)}
                placeholder="VD: Anh Bình / Chị Lan"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Số điện thoại *</label>
              <input
                type="text"
                required
                value={fPhone}
                onChange={(e) => setFPhone(e.target.value)}
                placeholder="0908 xxx xxx"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-400 mb-1">Phân nhóm *</label>
              <select
                value={fTier}
                onChange={(e) => setFTier(e.target.value as CustomerTier)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              >
                <option value="technician">Thợ quen / Kỹ thuật</option>
                <option value="loyal">Khách thân thiết</option>
                <option value="vip">Khách VIP</option>
                <option value="agency">Đại lý / Cửa hàng sỉ</option>
                <option value="potential">Khách tiềm năng</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Tên tiệm / Cửa hàng thợ</label>
              <input
                type="text"
                value={fPartnerShop}
                onChange={(e) => setFPartnerShop(e.target.value)}
                placeholder="VD: Laptop Minh Phát"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">% Chiết khấu ưu đãi</label>
              <input
                type="number"
                min={0}
                max={50}
                value={fDiscount}
                onChange={(e) => setFDiscount(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-400 mb-1">Địa chỉ</label>
              <input
                type="text"
                value={fAddress}
                onChange={(e) => setFAddress(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Ghi chú chuyên môn / thói quen</label>
              <input
                type="text"
                value={fNote}
                onChange={(e) => setFNote(e.target.value)}
                placeholder="VD: Hay lấy màn hình, pin ASUS, gửi sửa main..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium"
            >
              Huỷ
            </button>
            <button
              type="submit"
              className="rounded-lg bg-amber-500 px-5 py-2 font-semibold text-slate-950 hover:bg-amber-400"
            >
              Lưu hồ sơ ưu tiên
            </button>
          </div>
        </form>
      </Modal>

      {/* Promote Regular Customer Modal */}
      <Modal
        open={promoteOpen}
        onClose={() => setPromoteOpen(false)}
        title="Nâng hạng từ danh sách Khách thường"
        subtitle="Chuyển nhanh khách lẻ hoặc khách mới sang nhóm Thân thiết (VIP) hoặc Thợ quen"
        maxWidth="2xl"
      >
        <div className="space-y-2.5 text-xs max-h-[420px] overflow-y-auto">
          {regularCustomers.length === 0 ? (
            <p className="text-center text-slate-400 py-8">
              Tất cả khách hàng hiện đã thuộc nhóm thân thiết / thợ hoặc đối tác.
            </p>
          ) : (
            regularCustomers.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 p-3"
              >
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {c.name} · <span className="font-mono text-emerald-400">{c.phone}</span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Đã chi tiêu: {formatVnd(c.totalSpent)} · {c.note || 'Khách lẻ'}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      updateCustomer(c.id, { tier: 'vip', discountPercent: c.discountPercent || 5 });
                      notify(`Đã nâng hạng ${c.name} thành Khách thân thiết (VIP)`);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-amber-300 hover:bg-amber-500 hover:text-slate-950"
                  >
                    <Crown className="h-3 w-3" />
                    <span>Lên VIP Thân thiết</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      updateCustomer(c.id, {
                        tier: 'technician',
                        discountPercent: c.discountPercent || 10,
                      });
                      notify(`Đã chuyển ${c.name} sang nhóm Thợ quen`);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-sky-300 hover:bg-sky-500 hover:text-slate-950"
                  >
                    <Wrench className="h-3 w-3" />
                    <span>Chuyển sang Thợ quen</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </Modal>

      {/* Customer 360 Profile Modal */}
      <Modal
        open={!!selectedCustomer}
        onClose={() => setSelectedId(null)}
        title={selectedCustomer ? `Hồ sơ 360° — ${selectedCustomer.name}` : ''}
        subtitle={
          selectedCustomer
            ? `SĐT: ${selectedCustomer.phone} · ${selectedCustomer.partnerShop || selectedCustomer.address || 'Khách ưu tiên'}`
            : undefined
        }
        maxWidth="2xl"
      >
        {selectedCustomer && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-slate-400">Tổng chi tiêu</div>
                <div className="mt-1 text-base font-bold font-mono tabular-nums">
                  {formatVnd(selectedCustomer.totalSpent)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-slate-400">Đã thanh toán</div>
                <div className="mt-1 text-base font-bold font-mono tabular-nums text-emerald-400">
                  {formatVnd(selectedCustomer.totalPaid)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-slate-400">Công nợ còn lại</div>
                <div className="mt-1 text-base font-bold font-mono tabular-nums text-rose-400">
                  {formatVnd(
                    Math.max(0, selectedCustomer.totalSpent - selectedCustomer.totalPaid)
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-medium text-slate-400 mb-1">Nhóm ưu tiên</label>
                <select
                  value={selectedCustomer.tier}
                  onChange={(e) =>
                    updateCustomer(selectedCustomer.id, { tier: e.target.value as CustomerTier })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                >
                  {(Object.keys(TIER_META) as CustomerTier[]).map((t) => (
                    <option key={t} value={t}>
                      {TIER_META[t].label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-400 mb-1">Tên tiệm / Cơ sở thợ</label>
                <input
                  type="text"
                  value={selectedCustomer.partnerShop || ''}
                  onChange={(e) =>
                    updateCustomer(selectedCustomer.id, { partnerShop: e.target.value })
                  }
                  placeholder="Tuỳ chọn"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-400 mb-1">% Chiết khấu ưu đãi</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={selectedCustomer.discountPercent || 0}
                  onChange={(e) =>
                    updateCustomer(selectedCustomer.id, {
                      discountPercent: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block font-medium text-slate-400 mb-1">Thu thêm công nợ (đ)</label>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0}
                  step={50000}
                  value={debtPayInput}
                  onChange={(e) => setDebtPayInput(Number(e.target.value))}
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
                />
                <button
                  type="button"
                  onClick={() => recordCustomerPayment(selectedCustomer.id, debtPayInput)}
                  className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-500"
                >
                  Thu nợ
                </button>
              </div>
            </div>

            <div className="space-y-2 max-h-[240px] overflow-y-auto">
              <div className="font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-between">
                <span>Lịch sử sửa chữa &amp; lấy linh kiện</span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(null);
                    onNavigate('repair-workflow');
                  }}
                  className="inline-flex items-center gap-1 text-[11px] text-amber-400 hover:underline"
                >
                  <span>Đi tới Quy trình sửa chữa</span>
                  <ArrowUpRight className="h-3 w-3" />
                </button>
              </div>
              {state.repairs
                .filter(
                  (r) =>
                    r.customerId === selectedCustomer.id ||
                    (selectedCustomer.phone !== '0' && r.customerPhone === selectedCustomer.phone)
                )
                .map((r) => (
                  <div
                    key={r.id}
                    className="flex justify-between items-center rounded-lg border border-slate-200 dark:border-slate-800 p-2.5"
                  >
                    <div>
                      <span className="font-mono font-bold text-amber-400">{r.code}</span> ·{' '}
                      {r.deviceName} — {r.issue}
                    </div>
                    <span className="font-mono text-emerald-400">{formatVnd(r.quotedPrice)}</span>
                  </div>
                ))}
              {state.orders
                .filter((o) => o.customerId === selectedCustomer.id)
                .map((o) => (
                  <div
                    key={o.id}
                    className="flex justify-between items-center rounded-lg border border-slate-200 dark:border-slate-800 p-2.5"
                  >
                    <div>
                      <span className="font-mono font-bold text-sky-400">{o.code}</span> ·{' '}
                      {o.items.map((i) => `${i.qty}x ${i.name}`).join(', ')}
                    </div>
                    <span className="font-mono text-emerald-400">{formatVnd(o.total)}</span>
                  </div>
                ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
