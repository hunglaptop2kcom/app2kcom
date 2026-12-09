import React, { useMemo, useState } from 'react';
import {
  Users,
  DollarSign,
  TrendingUp,
  Smartphone,
  Search,
  Plus,
  Download,
  Compass,
  Settings2,
} from 'lucide-react';
import { Customer, CustomerTier } from '../../types/erp';
import { useErpStore } from '../../store/useErpStore';
import { downloadCsv, formatDateTime, formatVnd } from '../../utils/format';
import { useAuthStore } from '../../store/useAuthStore';
import { hasPermission } from '../../utils/permissions';
import { isSafeHttpUrl, sanitizeMapUrl } from '../../utils/urlSafety';
import { Modal } from '../common/Modal';
import { DeviceImageGallery } from '../common/DeviceImageGallery';

const TIER_LABELS: Record<CustomerTier, { label: string; tone: string }> = {
  potential: { label: 'Tiềm năng / Cố vấn', tone: 'text-indigo-400 border-indigo-500/40 bg-indigo-500/15' },
  vip: { label: 'Khách VIP', tone: 'text-amber-400 border-amber-500/40 bg-amber-500/15' },
  loyal: { label: 'Thân thiết', tone: 'text-rose-400 border-rose-500/40 bg-rose-500/15' },
  technician: { label: 'Thợ quen / Sỉ', tone: 'text-sky-400 border-sky-500/40 bg-sky-500/15' },
  agency: { label: 'Đại lý', tone: 'text-purple-400 border-purple-500/40 bg-purple-500/15' },
  retail: { label: 'Khách lẻ', tone: 'text-emerald-400 border-emerald-500/40 bg-emerald-500/15' },
  new: { label: 'Khách mới', tone: 'text-teal-400 border-teal-500/40 bg-teal-500/15' },
};

export const CustomersView: React.FC = () => {
  const { state, addCustomer, updateCustomer, recordCustomerPayment, notify } = useErpStore();
  const { currentUser } = useAuthStore();
  const canEditCustomerLocations = hasPermission(currentUser, 'tab:admin');

  const [period, setPeriod] = useState<'all' | 'today' | 'week' | 'month' | 'year'>('all');
  const [viewMode, setViewMode] = useState<'customers' | 'orders'>('customers');
  const [tierFilter, setTierFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [showAdd, setShowAdd] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [debtPayInput, setDebtPayInput] = useState(0);
  const [customerAddressDraft, setCustomerAddressDraft] = useState('');
  const [customerMapDraft, setCustomerMapDraft] = useState('');

  const openCustomerProfile = (customer: Customer) => {
    setSelectedCustomer(customer);
    setDebtPayInput(Math.max(0, customer.totalSpent - customer.totalPaid));
    setCustomerAddressDraft(customer.address);
    setCustomerMapDraft(customer.mapUrl || '');
  };

  // Add customer form
  const [fName, setFName] = useState('');
  const [fPhone, setFPhone] = useState('');
  const [fAddress, setFAddress] = useState('');
  const [fTier, setFTier] = useState<CustomerTier>('retail');
  const [fNote, setFNote] = useState('');

  const totalSales = state.customers.reduce((s, c) => s + c.totalSpent, 0);
  const totalPaid = state.customers.reduce((s, c) => s + c.totalPaid, 0);
  const totalDebt = Math.max(0, totalSales - totalPaid);
  const debtCustomersCount = state.customers.filter((c) => c.totalSpent - c.totalPaid > 0).length;
  const totalDevicesSold = state.customers.reduce((s, c) => s + c.devicesBought, 0);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const now = Date.now();
    return state.customers.filter((c) => {
      if (period !== 'all') {
        const created = new Date(c.createdAt).getTime();
        const diffDays = (now - created) / (1000 * 60 * 60 * 24);
        if (period === 'today' && diffDays > 1) return false;
        if (period === 'week' && diffDays > 7) return false;
        if (period === 'month' && diffDays > 30) return false;
        if (period === 'year' && diffDays > 365) return false;
      }
      if (tierFilter === 'DEBT' && c.totalSpent - c.totalPaid <= 0) return false;
      if (tierFilter !== 'ALL' && tierFilter !== 'DEBT' && c.tier !== tierFilter) return false;
      if (q) {
        const hay = `${c.name} ${c.phone} ${c.address} ${c.mapUrl || ''} ${c.note}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.customers, period, tierFilter, searchQuery]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fName.trim()) return;
    addCustomer({
      name: fName.trim(),
      phone: fPhone.trim() || '0',
      address: fAddress.trim(),
      tier: fTier,
      note: fNote.trim(),
    });
    setFName('');
    setFPhone('');
    setFAddress('');
    setFNote('');
    setShowAdd(false);
  };

  const handleExport = () => {
    downloadCsv(
      'danh-sach-khach-hang-2kcom.csv',
      ['Tên khách hàng', 'SĐT', 'Địa chỉ', 'Google Maps', 'Phân loại', 'Tổng mua', 'Đã trả', 'Còn nợ'],
      filteredCustomers.map((c) => [
        c.name,
        c.phone,
        c.address,
        c.mapUrl || '',
        TIER_LABELS[c.tier].label,
        c.totalSpent,
        c.totalPaid,
        Math.max(0, c.totalSpent - c.totalPaid),
      ])
    );
    notify('Đã xuất danh sách khách hàng ra CSV');
  };

  const liveSelected = selectedCustomer
    ? state.customers.find((c) => c.id === selectedCustomer.id) || selectedCustomer
    : null;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          Khách hàng
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Tự động đồng bộ từ Kèo Chat, Sửa chữa &amp; POS · Tự động nâng hạng thẻ Thân thiết (≥ 2 lần giao dịch/sửa) và VIP (≥ 4 lần hoặc chi tiêu ≥ 10 triệu).
        </p>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="rounded-xl border border-indigo-500/35 bg-white dark:bg-[#111927] p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Users className="h-4 w-4 text-indigo-400" />
            <span>Tổng khách hàng</span>
          </div>
          <div className="mt-2.5 text-2xl font-bold tabular-nums">{state.customers.length}</div>
          <div className="text-[11px] text-slate-400 mt-1">
            Từ {state.orders.length} đơn hàng &amp; {state.repairs.length} phiếu sửa
          </div>
        </div>

        <div className="rounded-xl border border-emerald-500/35 bg-white dark:bg-[#111927] p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <DollarSign className="h-4 w-4 text-emerald-400" />
            <span>Doanh số bán &amp; sửa</span>
          </div>
          <div className="mt-2.5 text-2xl font-bold font-mono tabular-nums">
            {formatVnd(totalSales)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
            Đã thanh toán: {formatVnd(totalPaid)}
          </div>
        </div>

        <div className="rounded-xl border border-rose-500/35 bg-white dark:bg-[#111927] p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <TrendingUp className="h-4 w-4 text-rose-400" />
            <span>Tổng công nợ</span>
          </div>
          <div className="mt-2.5 text-2xl font-bold font-mono tabular-nums text-rose-400">
            {formatVnd(totalDebt)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {debtCustomersCount} khách còn nợ
          </div>
        </div>

        <div className="rounded-xl border border-sky-500/35 bg-white dark:bg-[#111927] p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Smartphone className="h-4 w-4 text-sky-400" />
            <span>Thiết bị đã bán</span>
          </div>
          <div className="mt-2.5 text-2xl font-bold tabular-nums">{totalDevicesSold} máy</div>
          <div className="text-[11px] text-slate-400 mt-1">Toàn thời gian</div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-slate-400 font-semibold mr-1">KỲ THEO DÕI:</span>
            {(
              [
                ['all', 'Tất cả'],
                ['today', 'Hôm nay'],
                ['week', 'Tuần này'],
                ['month', 'Tháng này'],
                ['year', 'Năm nay'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setPeriod(k)}
                className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                  period === k
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'border border-slate-200 dark:border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setShowAdd(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#152033] px-3 py-2 font-medium hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Thêm khách hàng</span>
            </button>
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#152033] px-3 py-2 font-medium hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Xuất Excel</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm theo tên khách, SĐT, địa chỉ, ghi chú..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] pl-9 pr-3 py-2 text-xs focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#0d1420] p-1 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('customers')}
              className={`rounded-md px-3 py-1.5 font-semibold ${
                viewMode === 'customers' ? 'bg-amber-500 text-slate-950' : 'text-slate-400'
              }`}
            >
              Khách hàng ({state.customers.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('orders')}
              className={`rounded-md px-3 py-1.5 font-semibold ${
                viewMode === 'orders' ? 'bg-amber-500 text-slate-950' : 'text-slate-400'
              }`}
            >
              Đơn hàng ({state.orders.length})
            </button>
          </div>
        </div>

        {/* Tier Filters */}
        {viewMode === 'customers' && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setTierFilter('ALL')}
              className={`rounded-lg border px-2.5 py-1.5 font-medium ${
                tierFilter === 'ALL'
                  ? 'border-amber-500 bg-amber-500 text-slate-950 font-semibold'
                  : 'border-slate-200 dark:border-slate-800 text-slate-400'
              }`}
            >
              Tất cả ({state.customers.length})
            </button>
            {(Object.keys(TIER_LABELS) as CustomerTier[]).map((t) => {
              const cnt = state.customers.filter((c) => c.tier === t).length;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTierFilter(tierFilter === t ? 'ALL' : t)}
                  className={`rounded-lg border px-2.5 py-1.5 font-medium ${
                    tierFilter === t
                      ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                      : 'border-slate-200 dark:border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  {TIER_LABELS[t].label} ({cnt})
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setTierFilter(tierFilter === 'DEBT' ? 'ALL' : 'DEBT')}
              className={`rounded-lg border px-2.5 py-1.5 font-medium ${
                tierFilter === 'DEBT'
                  ? 'border-rose-500 bg-rose-500/20 text-rose-300'
                  : 'border-slate-200 dark:border-slate-800 text-amber-400'
              }`}
            >
              Đang nợ ({debtCustomersCount})
            </button>
          </div>
        )}
      </div>

      {/* Table */}
      {viewMode === 'customers' ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold">
              Danh sách khách hàng ({filteredCustomers.length})
            </h2>
            <span className="text-[11px] text-slate-400">
              Theo dõi chi tiêu, công nợ, phân loại nhóm &amp; tra cứu thiết bị đã mua
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-400 bg-slate-50/70 dark:bg-[#0e1523]">
                  <th className="py-3 px-4">KHÁCH HÀNG</th>
                  <th className="py-3 px-3">PHÂN LOẠI</th>
                  <th className="py-3 px-3">MÁY ĐÃ MUA</th>
                  <th className="py-3 px-3 text-right">TỔNG MUA</th>
                  <th className="py-3 px-3 text-right">ĐÃ TRẢ</th>
                  <th className="py-3 px-3 text-right">CÒN NỢ</th>
                  <th className="py-3 px-4 text-right">THAO TÁC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 text-xs">
                {filteredCustomers.map((c) => {
                  const debt = Math.max(0, c.totalSpent - c.totalPaid);
                  const tierInfo = TIER_LABELS[c.tier];
                  return (
                    <tr
                      key={c.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/35 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-white">{c.name}</div>
                        <div className="text-[11px] font-mono text-rose-400 mt-0.5">{c.phone}</div>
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
                      <td className="py-3 px-3 tabular-nums">
                        <div className="font-semibold">{c.devicesBought} máy</div>
                        <div className="text-[11px] text-slate-400">
                          {c.note || 'Khách hàng hệ thống'}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {formatVnd(c.totalSpent)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-400">
                        {formatVnd(c.totalPaid)}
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
                            onClick={() => {
                              openCustomerProfile(c);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-[11px] font-semibold text-slate-950 hover:bg-amber-400"
                          >
                            <Compass className="h-3.5 w-3.5" />
                            <span>Hồ sơ 360°</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              openCustomerProfile(c);
                            }}
                            className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-400 hover:text-white"
                            aria-label="Tuỳ chỉnh khách hàng"
                          >
                            <Settings2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-2 text-xs">
          {state.orders.map((ord) => (
            <div
              key={ord.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 p-3"
            >
              <div>
                <div className="font-mono font-bold text-amber-400">
                  {ord.code} · {ord.customerName}
                </div>
                <div className="text-slate-400 mt-0.5">
                  {ord.items.map((i) => `${i.qty}x ${i.name}`).join(', ')}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {formatDateTime(ord.createdAt)} · {ord.paymentMethod}
                </div>
              </div>
              <div className="text-right font-mono tabular-nums">
                <div className="font-bold text-emerald-400">{formatVnd(ord.total)}</div>
                <div className="text-[11px] text-slate-400">Đã trả: {formatVnd(ord.paidAmount)}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Customer Modal */}
      <Modal
        open={showAdd}
        onClose={() => setShowAdd(false)}
        title="Thêm khách hàng mới"
        maxWidth="md"
      >
        <form onSubmit={handleAdd} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-400 mb-1">Họ tên *</label>
              <input
                type="text"
                required
                value={fName}
                onChange={(e) => setFName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Số điện thoại</label>
              <input
                type="text"
                value={fPhone}
                onChange={(e) => setFPhone(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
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
              <label className="block font-medium text-slate-400 mb-1">Phân loại</label>
              <select
                value={fTier}
                onChange={(e) => setFTier(e.target.value as CustomerTier)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              >
                {(Object.keys(TIER_LABELS) as CustomerTier[]).map((t) => (
                  <option key={t} value={t}>
                    {TIER_LABELS[t].label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-400 mb-1">Ghi chú</label>
            <input
              type="text"
              value={fNote}
              onChange={(e) => setFNote(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium"
            >
              Huỷ
            </button>
            <button
              type="submit"
              className="rounded-lg bg-amber-500 px-4 py-2 font-semibold text-slate-950"
            >
              Lưu khách hàng
            </button>
          </div>
        </form>
      </Modal>

      {/* 360 Profile Modal */}
      <Modal
        open={!!liveSelected}
        onClose={() => setSelectedCustomer(null)}
        title={liveSelected ? `Hồ sơ 360° — ${liveSelected.name}` : ''}
        subtitle={
          liveSelected
            ? `SĐT: ${liveSelected.phone} · ${liveSelected.address || 'Chưa có địa chỉ'}`
            : undefined
        }
        maxWidth="2xl"
      >
        {liveSelected && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-slate-400">Tổng chi tiêu</div>
                <div className="mt-1 text-base font-bold font-mono tabular-nums">
                  {formatVnd(liveSelected.totalSpent)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-slate-400">Đã thanh toán</div>
                <div className="mt-1 text-base font-bold font-mono tabular-nums text-emerald-400">
                  {formatVnd(liveSelected.totalPaid)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-slate-400">Công nợ còn lại</div>
                <div className="mt-1 text-base font-bold font-mono tabular-nums text-rose-400">
                  {formatVnd(Math.max(0, liveSelected.totalSpent - liveSelected.totalPaid))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-400 mb-1">Nhóm khách hàng</label>
                <select
                  value={liveSelected.tier}
                  onChange={(e) =>
                    updateCustomer(liveSelected.id, { tier: e.target.value as CustomerTier })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                >
                  {(Object.keys(TIER_LABELS) as CustomerTier[]).map((t) => (
                    <option key={t} value={t}>
                      {TIER_LABELS[t].label}
                    </option>
                  ))}
                </select>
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
                    onClick={() => recordCustomerPayment(liveSelected.id, debtPayInput)}
                    className="rounded-lg bg-emerald-600 px-3 py-2 font-semibold text-white hover:bg-emerald-500"
                  >
                    Thu nợ
                  </button>
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-2.5">
              <div className="font-semibold text-slate-700 dark:text-slate-200">
                Địa chỉ &amp; vị trí Google Maps
              </div>
              {canEditCustomerLocations ? (
                <>
                  <input
                    type="text"
                    value={customerAddressDraft}
                    onChange={(e) => setCustomerAddressDraft(e.target.value)}
                    placeholder="Địa chỉ khách hàng"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                  />
                  <input
                    type="url"
                    value={customerMapDraft}
                    onChange={(e) => setCustomerMapDraft(e.target.value)}
                    placeholder="https://maps.app.goo.gl/..."
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        const mapUrl = customerMapDraft.trim()
                          ? sanitizeMapUrl(customerMapDraft)
                          : '';
                        if (customerMapDraft.trim() && !mapUrl) {
                          notify('Link Google Maps không hợp lệ', 'error');
                          return;
                        }
                        updateCustomer(liveSelected.id, {
                          address: customerAddressDraft.trim(),
                          mapUrl,
                        });
                      }}
                      className="rounded-lg bg-amber-500 px-3 py-2 font-semibold text-slate-950 hover:bg-amber-400"
                    >
                      Lưu vị trí khách
                    </button>
                  </div>
                </>
              ) : (
                <div className="space-y-1">
                  <div>{liveSelected.address || 'Chưa có địa chỉ'}</div>
                  {isSafeHttpUrl(liveSelected.mapUrl) ? (
                    <a
                      href={liveSelected.mapUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex text-sky-400 hover:underline"
                    >
                      Mở vị trí trên Google Maps
                    </a>
                  ) : (
                    <span className="text-slate-500">Chưa có link Google Maps</span>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="font-semibold text-slate-700 dark:text-slate-200">
                Lịch sử phiếu sửa chữa, kèo dịch vụ &amp; đơn hàng
              </div>
              {state.repairs
                .filter((r) => r.customerId === liveSelected.id || r.customerPhone === liveSelected.phone)
                .map((r) => (
                  <div
                    key={r.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-bold text-amber-400">{r.code}</span> ·{' '}
                        {r.deviceName} — {r.issue}
                      </div>
                      <span className="font-mono text-emerald-400">{formatVnd(r.quotedPrice)}</span>
                    </div>
                    {r.deviceImages && r.deviceImages.length > 0 && (
                      <DeviceImageGallery images={r.deviceImages} altPrefix={`Ảnh ${r.deviceName}`} />
                    )}
                  </div>
                ))}
              {state.chatMessages
                .filter(
                  (message) =>
                    message.job?.status === 'completed' &&
                    (message.job.customerId === liveSelected.id ||
                      message.job.customerPhone === liveSelected.phone)
                )
                .map((message) => {
                  const job = message.job!;
                  return (
                    <div
                      key={message.id}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-mono font-bold text-sky-400">{job.code}</span> ·{' '}
                          {job.deviceName} — {job.issue}
                          <div className="mt-0.5 text-[10px] text-slate-500">
                            Hoàn thành {job.completedAt ? formatDateTime(job.completedAt) : ''}
                          </div>
                        </div>
                        <span className="font-mono text-emerald-400">{formatVnd(job.rewardAmount)}</span>
                      </div>
                      {job.deviceImages && job.deviceImages.length > 0 && (
                        <DeviceImageGallery
                          images={job.deviceImages}
                          altPrefix={`Ảnh ${job.deviceName}`}
                        />
                      )}
                    </div>
                  );
                })}
              {state.orders
                .filter((o) => o.customerId === liveSelected.id)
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
