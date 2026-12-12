import React, { useState } from 'react';
import {
  Box,
  DollarSign,
  TrendingUp,
  Landmark,
  Wrench,
  Bookmark,
  Hourglass,
  Settings,
  CheckSquare,
  ShieldCheck,
  AlertTriangle,
  Plus,
  ArrowRight,
  PackagePlus,
  Zap,
  Clock,
  MessageSquare,
  UserCheck,
} from 'lucide-react';
import { NavTab, PartItem } from '../../types/erp';
import { getLocalTodayKey, useErpStore } from '../../store/useErpStore';
import { formatDateTime, formatShortTrieu, formatVnd } from '../../utils/format';
import { formatJobLocationLabel } from '../../utils/telegramReports';
import { Modal } from '../common/Modal';
import { PartIconBadge } from '../common/PartIcon';

interface OverviewViewProps {
  onNavigate: (tab: NavTab) => void;
  onOpenNewRepair: () => void;
  onOpenNewPart: () => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  onNavigate,
  onOpenNewRepair,
  onOpenNewPart,
}) => {
  const { state, restockPart } = useErpStore();
  const [restockTarget, setRestockTarget] = useState<PartItem | null>(null);
  const [restockQty, setRestockQty] = useState(5);
  const [restockCost, setRestockCost] = useState(0);

  // Device metrics
  const availableDevices = state.devices.filter((d) => d.status === 'available');
  const reservedDevices = state.devices.filter((d) => d.status === 'reserved');
  const soldDevices = state.devices.filter((d) => d.status === 'sold');
  const retailInventoryValue = availableDevices.reduce((sum, d) => sum + d.costPrice, 0);

  // Order revenue & profit
  const retailRevenue = state.orders.reduce((s, o) => s + o.total, 0);
  const retailTax = state.orders.reduce((s, o) => s + o.taxAmount, 0);
  const retailCost = state.orders.reduce(
    (s, o) => s + o.items.reduce((isum, i) => isum + i.unitCost * i.qty, 0),
    0
  );

  // Repair revenue & profit
  const completedRepairs = state.repairs.filter((r) => r.outcome === 'completed');
  const repairRevenue = completedRepairs.reduce((s, r) => s + r.paidAmount, 0);
  const repairPartsCost = completedRepairs.reduce(
    (s, r) => s + r.partsUsed.reduce((ps, p) => ps + p.unitCost * p.qty, 0),
    0
  );
  const totalExpenses = state.expenses.reduce((s, e) => s + e.amount, 0);
  const repairProfit = repairRevenue - repairPartsCost;

  const totalMonthRevenue = retailRevenue + repairRevenue;
  const profitBeforeTax = retailRevenue - retailCost + repairProfit - totalExpenses;
  const profitAfterTax = profitBeforeTax - retailTax;

  // Repair queue statuses
  const pendingInspection = state.repairs.filter(
    (r) => r.outcome === 'active' && (r.step === 1 || r.step === 2)
  );
  const waitingPartsRepairs = state.repairs.filter(
    (r) => r.outcome === 'active' && Boolean(r.waitingForParts)
  );
  const inProgressRepairs = state.repairs.filter(
    (r) => r.outcome === 'active' && r.step === 3 && !r.waitingForParts
  );
  const readyForHandover = state.repairs.filter(
    (r) => r.outcome === 'active' && r.step === 4 && !r.waitingForParts
  );
  const totalActiveAtShop = state.repairs.filter((r) => r.outcome === 'active').length;

  // Parts inventory health
  const totalPartsQty = state.parts.reduce((s, p) => s + p.qty, 0);
  const totalPartsValue = state.parts.reduce((s, p) => s + p.qty * p.costPrice, 0);
  const lowStockParts = state.parts.filter((p) => p.qty <= p.minQty);

  // Chat jobs & attendance status
  const jobMessages = state.chatMessages.filter((m) => m.type === 'job' && m.job);
  const openJobs = jobMessages.filter((m) => m.job?.status === 'open');
  const claimedJobs = jobMessages.filter((m) => m.job?.status === 'claimed');
  const onsiteActiveJobs = jobMessages.filter(
    (m) => m.job?.status !== 'completed' && m.job?.locationType === 'onsite'
  );
  const nowMs = Date.now();
  const overdueClaimedJobs = claimedJobs.filter(
    (m) => m.job?.deadlineAt && new Date(m.job.deadlineAt).getTime() <= nowMs
  );
  const completedJobs = jobMessages.filter((m) => m.job?.status === 'completed');
  const todayKey = getLocalTodayKey();
  const workingStaffToday = (state.attendanceRecords || []).filter(
    (a) => a.date === todayKey && a.status === 'working'
  );

  const openRestock = (part: PartItem) => {
    setRestockTarget(part);
    setRestockQty(Math.max(2, part.minQty * 2 - part.qty));
    setRestockCost(part.costPrice);
  };

  const handleConfirmRestock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockTarget || restockQty <= 0) return;
    restockPart(restockTarget.id, restockQty, restockCost);
    setRestockTarget(null);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-sky-500/35 dark:border-cyan-500/30 bg-sky-500/12 dark:bg-cyan-500/10 px-3 py-0.5 text-[10px] font-mono font-semibold uppercase tracking-wider text-sky-700 dark:text-cyan-400 mb-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 dark:bg-[#00ff88] animate-pulse" />
            <span>2KCOM · SYSTEM OVERVIEW</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Tổng quan vận hành
          </h1>
          <p className="text-xs text-slate-600 dark:text-[#8b9dc3] mt-0.5">
            Báo cáo tổng thể tình hình kinh doanh, sửa chữa &amp; tồn kho linh kiện theo thời gian thực
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenNewRepair}
            className="btn-tech-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Nhận máy sửa</span>
          </button>
          <button
            type="button"
            onClick={onOpenNewPart}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/35 dark:border-cyan-500/30 bg-[#f4f7fc] dark:bg-[#0d1321] px-3.5 py-2 text-xs font-semibold text-sky-800 dark:text-cyan-300 hover:border-sky-500/60 dark:hover:border-cyan-400/60 transition-colors whitespace-nowrap"
          >
            <PackagePlus className="h-3.5 w-3.5" />
            <span>Thêm linh kiện</span>
          </button>
        </div>
      </div>

      {/* 6 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <button
          type="button"
          onClick={() => onNavigate('laptop-inventory')}
          className="tech-card tech-stripe-top text-left rounded-xl border border-slate-300/80 dark:border-cyan-500/20 bg-[#f4f7fc] dark:bg-[#0d1321] p-4 hover:-translate-y-0.5"
        >
          <div className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-[#8b9dc3]">
            <div className="rounded-lg bg-sky-500/15 dark:bg-cyan-500/15 p-2 text-sky-600 dark:text-cyan-400 ring-1 ring-sky-500/25 dark:ring-cyan-400/25">
              <Box className="h-4 w-4" />
            </div>
            <span>Tồn kho bán lẻ</span>
          </div>
          <div className="mt-3 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {availableDevices.length}
          </div>
          <div className="mt-1 text-[11px] font-mono text-slate-600 dark:text-[#8b9dc3] tabular-nums">
            Giá trị {formatVnd(retailInventoryValue)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="tech-card tech-stripe-top text-left rounded-xl border border-slate-300/80 dark:border-cyan-500/20 bg-[#f4f7fc] dark:bg-[#0d1321] p-4 hover:-translate-y-0.5"
        >
          <div className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-[#8b9dc3]">
            <div className="rounded-lg bg-emerald-500/15 p-2 text-emerald-700 dark:text-[#00ff88] ring-1 ring-emerald-500/25 dark:ring-emerald-400/25">
              <DollarSign className="h-4 w-4" />
            </div>
            <span>Tổng doanh thu tháng</span>
          </div>
          <div className="mt-3 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatShortTrieu(totalMonthRevenue)}
          </div>
          <div className="mt-1 text-[11px] font-mono text-slate-600 dark:text-[#8b9dc3] tabular-nums">
            Bán: {formatShortTrieu(retailRevenue)} · Sửa: {formatShortTrieu(repairRevenue)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="tech-card tech-stripe-top text-left rounded-xl border border-slate-300/80 dark:border-violet-500/25 bg-[#f4f7fc] dark:bg-[#0d1321] p-4 hover:-translate-y-0.5"
        >
          <div className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-[#8b9dc3]">
            <div className="rounded-lg bg-violet-500/15 p-2 text-violet-700 dark:text-violet-400 ring-1 ring-violet-500/25 dark:ring-violet-400/25">
              <TrendingUp className="h-4 w-4" />
            </div>
            <span>Lợi nhuận sau thuế</span>
          </div>
          <div className="mt-3 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatShortTrieu(profitAfterTax)}
          </div>
          <div className="mt-1 text-[11px] font-mono text-slate-600 dark:text-[#8b9dc3] tabular-nums">
            Trước thuế: {formatShortTrieu(profitBeforeTax)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('business-model')}
          className="tech-card tech-stripe-top text-left rounded-xl border border-slate-300/80 dark:border-pink-500/25 bg-[#f4f7fc] dark:bg-[#0d1321] p-4 hover:-translate-y-0.5"
        >
          <div className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-[#8b9dc3]">
            <div className="rounded-lg bg-pink-500/15 p-2 text-pink-700 dark:text-pink-400 ring-1 ring-pink-500/25 dark:ring-pink-400/25">
              <Landmark className="h-4 w-4" />
            </div>
            <span>Thuế bán hàng tháng</span>
          </div>
          <div className="mt-3 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatVnd(retailTax)}
          </div>
          <div className="mt-1 text-[11px] font-mono text-slate-600 dark:text-[#8b9dc3] tabular-nums">
            {soldDevices.length} máy bán · {state.orders.length} đơn POS
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('repair-workflow')}
          className="tech-card tech-stripe-top text-left rounded-xl border border-slate-300/80 dark:border-cyan-500/20 bg-[#f4f7fc] dark:bg-[#0d1321] p-4 hover:-translate-y-0.5"
        >
          <div className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-[#8b9dc3]">
            <div className="rounded-lg bg-sky-500/15 p-2 text-sky-600 dark:text-cyan-400 ring-1 ring-sky-500/25 dark:ring-cyan-400/25">
              <Wrench className="h-4 w-4" />
            </div>
            <span>Doanh thu sửa chữa</span>
          </div>
          <div className="mt-3 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatShortTrieu(repairRevenue)}
          </div>
          <div className="mt-1 text-[11px] font-mono text-slate-600 dark:text-[#8b9dc3] tabular-nums">
            {completedRepairs.length} máy giao · Lãi {formatShortTrieu(repairProfit)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('laptop-inventory')}
          className="tech-card tech-stripe-top text-left rounded-xl border border-slate-300/80 dark:border-pink-500/25 bg-[#f4f7fc] dark:bg-[#0d1321] p-4 hover:-translate-y-0.5"
        >
          <div className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-[#8b9dc3]">
            <div className="rounded-lg bg-pink-500/15 p-2 text-pink-700 dark:text-pink-400 ring-1 ring-pink-500/25 dark:ring-pink-400/25">
              <Bookmark className="h-4 w-4" />
            </div>
            <span>Đang giữ / cọc</span>
          </div>
          <div className="mt-3 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {reservedDevices.length}
          </div>
          <div className="mt-1 text-[11px] font-mono text-slate-600 dark:text-[#8b9dc3] tabular-nums">
            Tổng {state.devices.filter((d) => d.status !== 'sold').length} máy tại kho
          </div>
        </button>
      </div>

      {/* Live Service Jobs & Attendance Status */}
      <section className="tech-card rounded-xl border border-slate-300/80 dark:border-cyan-500/20 bg-[#f4f7fc] dark:bg-[#0d1321] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Zap className="h-4 w-4 text-sky-600 dark:text-cyan-400" />
              <span>Trạng thái Kèo Dịch Vụ &amp; Nhân sự trực ca</span>
            </h2>
            <p className="text-xs text-slate-600 dark:text-[#8b9dc3] mt-0.5">
              Theo dõi kèo chờ nhận, kèo 1 tiếng đang xử lý, kèo ngoài tận nơi và nhân sự đã chấm công hôm nay
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('staff')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-cyan-500/25 bg-[#e8eef7] dark:bg-[#131a2b] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-sky-500/45 whitespace-nowrap"
            >
              <UserCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-[#00ff88]" />
              <span>Chấm công ({workingStaffToday.length} đang làm)</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('team-chat')}
              className="btn-tech-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>Mở Kênh Chat &amp; Kèo</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <button
            type="button"
            onClick={() => onNavigate('team-chat')}
            className="text-left rounded-xl border border-amber-500/40 bg-amber-500/5 p-3.5 hover:border-amber-400"
          >
            <div className="text-[11px] font-medium text-amber-400">Kèo chờ nhận</div>
            <div className="mt-1.5 text-2xl font-bold tabular-nums">{openJobs.length}</div>
            <div className="text-[10px] text-slate-400 mt-0.5">Đang phát trên chat</div>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('team-chat')}
            className="text-left rounded-xl border border-sky-500/40 bg-sky-500/5 p-3.5 hover:border-sky-400"
          >
            <div className="text-[11px] font-medium text-sky-400">Đang chạy 1h</div>
            <div className="mt-1.5 text-2xl font-bold tabular-nums">{claimedJobs.length}</div>
            <div className="text-[10px] text-slate-400 mt-0.5">Nhân viên đang xử lý</div>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('quick-repair')}
            className="text-left rounded-xl border border-indigo-500/40 bg-indigo-500/5 p-3.5 hover:border-indigo-400"
          >
            <div className="text-[11px] font-medium text-indigo-400">Kèo ngoài tận nơi</div>
            <div className="mt-1.5 text-2xl font-bold tabular-nums">{onsiteActiveJobs.length}</div>
            <div className="text-[10px] text-slate-400 mt-0.5">Đồng bộ Sửa nhanh</div>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('team-chat')}
            className="text-left rounded-xl border border-rose-500/40 bg-rose-500/5 p-3.5 hover:border-rose-400"
          >
            <div className="text-[11px] font-medium text-rose-400">Quá hạn 1 tiếng</div>
            <div className="mt-1.5 text-2xl font-bold tabular-nums">{overdueClaimedJobs.length}</div>
            <div className="text-[10px] text-slate-400 mt-0.5">Cần thu hồi / gia hạn</div>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('staff')}
            className="text-left rounded-xl border border-emerald-500/40 bg-emerald-500/5 p-3.5 hover:border-emerald-400"
          >
            <div className="text-[11px] font-medium text-emerald-400">Kèo hoàn thành</div>
            <div className="mt-1.5 text-2xl font-bold tabular-nums">{completedJobs.length}</div>
            <div className="text-[10px] text-slate-400 mt-0.5">Đã chốt xong</div>
          </button>
        </div>

        {(claimedJobs.length > 0 || openJobs.length > 0) && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {[...claimedJobs, ...openJobs].slice(0, 6).map((m) => {
              const job = m.job!;
              const remMs = job.deadlineAt ? new Date(job.deadlineAt).getTime() - nowMs : 0;
              const overdue = job.status === 'claimed' && remMs <= 0;
              return (
                <button
                  key={`ov-job-${m.id}`}
                  type="button"
                  onClick={() => onNavigate('team-chat')}
                  className={`text-left rounded-lg border p-3 text-xs space-y-1 transition-colors ${
                    job.status === 'open'
                      ? 'border-amber-500/40 bg-amber-500/5 hover:border-amber-400'
                      : overdue
                      ? 'border-rose-500/45 bg-rose-500/10 hover:border-rose-400'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] hover:border-sky-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-amber-400">{job.code}</span>
                    <span className="text-[10px] font-semibold">
                      {job.status === 'open' ? (
                        <span className="text-amber-300">Chờ nhận</span>
                      ) : overdue ? (
                        <span className="text-rose-400">Quá hạn 1h</span>
                      ) : (
                        <span className="text-sky-400 inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {Math.max(1, Math.ceil(remMs / 60000))}p
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-white truncate">
                    {job.title}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span className="truncate">
                      {job.claimedBy ? `NV: ${job.claimedBy}` : formatJobLocationLabel(job.locationType)}
                    </span>
                    {job.receivedToShopAt && (
                      <span className="text-emerald-400 font-semibold shrink-0">Đã nhận về tiệm</span>
                    )}
                    {!job.receivedToShopAt && job.scheduledAt && (
                      <span className="text-indigo-300 shrink-0">Hẹn {formatDateTime(job.scheduledAt)}</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Repair Status & Devices at Shop */}
      <section className="tech-card rounded-xl border border-slate-300/80 dark:border-cyan-500/20 bg-[#f4f7fc] dark:bg-[#0d1321] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Wrench className="h-4 w-4 text-sky-600 dark:text-cyan-400" />
              <span>Trạng thái Sửa chữa &amp; Máy khách gửi ({totalActiveAtShop} máy tại quán)</span>
            </h2>
            <p className="text-xs text-slate-600 dark:text-[#8b9dc3] mt-0.5">
              Theo dõi toàn bộ hàng chờ kỹ thuật · Bấm vào từng mục để mở danh sách chi tiết
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('repair-storage')}
              className="rounded-lg border border-slate-300 dark:border-cyan-500/25 bg-[#e8eef7] dark:bg-[#131a2b] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-sky-500/45 transition-colors whitespace-nowrap"
            >
              Mở kho máy sửa
            </button>
            <button
              type="button"
              onClick={onOpenNewRepair}
              className="btn-tech-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Nhận máy mới</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <button
            type="button"
            onClick={() => onNavigate('repair-workflow')}
            className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] p-4 hover:border-amber-500/50 transition-colors"
          >
            <div className="flex items-center justify-between">
              <Hourglass className="h-4 w-4 text-amber-400" />
              <span className="text-xs font-medium text-slate-500 dark:text-slate-300">Chờ xử lý</span>
            </div>
            <div className="mt-3 flex items-baseline gap-1.5">
              <span className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {pendingInspection.length}
              </span>
              <span className="text-xs text-slate-400">máy</span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Mới tiếp nhận / Chờ thợ kiểm tra &amp; báo giá
            </div>
            <div className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-amber-500">
              <span>Xem chi tiết</span>
              <ArrowRight className="h-3 w-3" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('repair-workflow')}
            className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] p-4 hover:border-sky-500/50 transition-colors"
          >
            <div className="flex items-center justify-between">
              <Settings className="h-4 w-4 text-indigo-400" />
              <span className="text-xs font-medium text-slate-500 dark:text-slate-300">Đang sửa chữa</span>
            </div>
            <div className="mt-3 flex items-baseline gap-1.5">
              <span className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {inProgressRepairs.length + waitingPartsRepairs.length}
              </span>
              <span className="text-xs text-slate-400">máy</span>
              {waitingPartsRepairs.length > 0 && (
                <span className="ml-auto rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400 tabular-nums">
                  Chờ LK: {waitingPartsRepairs.length}
                </span>
              )}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Đang sửa: {inProgressRepairs.length} · Chờ linh kiện về: {waitingPartsRepairs.length}
            </div>
            <div className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-amber-500">
              <span>Xem chi tiết</span>
              <ArrowRight className="h-3 w-3" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('repair-workflow')}
            className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] p-4 hover:border-emerald-500/50 transition-colors"
          >
            <div className="flex items-center justify-between">
              <CheckSquare className="h-4 w-4 text-emerald-400" />
              <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-400">
                Đã xong / Chờ giao
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-1.5">
              <span className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {readyForHandover.length}
              </span>
              <span className="text-xs text-slate-400">máy</span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              QC đạt 100% / Đang hẹn khách qua nhận máy
            </div>
            <div className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-amber-500">
              <span>Xem chi tiết</span>
              <ArrowRight className="h-3 w-3" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('laptop-inventory')}
            className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] p-4 hover:border-teal-500/50 transition-colors"
          >
            <div className="flex items-center justify-between">
              <ShieldCheck className="h-4 w-4 text-sky-400" />
              <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-400">
                Tồn kho tốt
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-1.5">
              <span className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {availableDevices.length}
              </span>
              <span className="text-xs text-slate-400">máy bán</span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Sẵn sàng xuất bán · Giá trị {formatShortTrieu(retailInventoryValue)}
            </div>
            <div className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-amber-500">
              <span>Kiểm tra kho</span>
              <ArrowRight className="h-3 w-3" />
            </div>
          </button>
        </div>
      </section>

      {/* Parts & Materials Inventory Status */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Tình trạng Kho Linh Kiện &amp; Vật tư
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              Tồn: <strong className="text-slate-800 dark:text-slate-200">{totalPartsQty}</strong> món ({state.parts.length} mã linh kiện) · Giá trị kho:{' '}
              <strong className="text-slate-800 dark:text-slate-200">{formatVnd(totalPartsValue)}</strong>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('parts-inventory')}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              Mở kho linh kiện
            </button>
            <button
              type="button"
              onClick={onOpenNewPart}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Thêm linh kiện mới</span>
            </button>
          </div>
        </div>

        {lowStockParts.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/35 bg-rose-950/35 px-4 py-3 text-rose-100">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-semibold text-rose-200">
                  Cảnh báo: Có {lowStockParts.length} mã linh kiện chạm hoặc dưới định mức tối thiểu!
                </div>
                <div className="text-[11px] text-rose-300/80 mt-0.5">
                  Cần nhập bổ sung ngay để không làm gián đoạn tiến độ sửa chữa máy cho khách hàng.
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('repair-parts')}
              className="rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap"
            >
              Xem tất cả mã thiếu
            </button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-400">
                <th className="py-2.5 pr-4">MÃ &amp; TÊN LINH KIỆN</th>
                <th className="py-2.5 px-3">PHÂN LOẠI</th>
                <th className="py-2.5 px-3">DÒNG MÁY</th>
                <th className="py-2.5 px-3">TỒN KHO</th>
                <th className="py-2.5 px-3">ĐỊNH MỨC</th>
                <th className="py-2.5 px-3">VỊ TRÍ TỦ</th>
                <th className="py-2.5 pl-3 text-right">THAO TÁC NHANH</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 text-xs">
              {(lowStockParts.length > 0 ? lowStockParts : state.parts).slice(0, 8).map((part) => (
                <tr
                  key={part.id}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors"
                >
                  <td className="py-3 pr-4">
                    <div className="flex items-start gap-2.5">
                      <PartIconBadge icon={part.icon} category={part.category} />
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">{part.name}</div>
                        <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                          SKU: {part.sku}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-3 text-slate-600 dark:text-slate-300">{part.category}</td>
                  <td className="py-3 px-3 text-slate-600 dark:text-slate-300">
                    {part.compatibleFolders.join(', ')}
                  </td>
                  <td
                    className={`py-3 px-3 font-mono font-semibold tabular-nums ${
                      part.qty <= part.minQty ? 'text-rose-400' : 'text-emerald-400'
                    }`}
                  >
                    {part.qty} {part.unit}
                  </td>
                  <td className="py-3 px-3 text-slate-400 tabular-nums">
                    Tối thiểu: {part.minQty}
                  </td>
                  <td className="py-3 px-3 text-slate-500 dark:text-slate-300">{part.location}</td>
                  <td className="py-3 pl-3 text-right">
                    <button
                      type="button"
                      onClick={() => openRestock(part)}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap"
                    >
                      <PackagePlus className="h-3.5 w-3.5" />
                      <span>Nhập hàng ngay</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Instant Restock Modal */}
      <Modal
        open={!!restockTarget}
        onClose={() => setRestockTarget(null)}
        title="Nhập bổ sung linh kiện nhanh"
        subtitle={restockTarget ? `${restockTarget.sku} · ${restockTarget.name}` : undefined}
        maxWidth="md"
      >
        {restockTarget && (
          <form onSubmit={handleConfirmRestock} className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-400 mb-1">
                  Số lượng nhập thêm ({restockTarget.unit})
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={restockQty}
                  onChange={(e) => setRestockQty(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm tabular-nums focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-400 mb-1">Giá vốn nhập (đ)</label>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  required
                  value={restockCost}
                  onChange={(e) => setRestockCost(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm tabular-nums focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-slate-100 dark:bg-slate-900 px-3.5 py-2.5 text-xs">
              <span className="text-slate-500 dark:text-slate-400">Tổng tiền phiếu nhập:</span>
              <span className="font-mono font-bold text-amber-500 tabular-nums">
                {formatVnd(restockQty * restockCost)}
              </span>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Huỷ
              </button>
              <button
                type="submit"
                className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
              >
                Xác nhận nhập kho
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
