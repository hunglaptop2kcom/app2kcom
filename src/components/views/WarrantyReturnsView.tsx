import React, { useMemo, useState } from 'react';
import {
  RotateCcw,
  ShieldCheck,
  ShieldAlert,
  Wrench,
  CheckCircle2,
  Search,
  Plus,
  Columns3,
  List,
  GripVertical,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Trash2,
  Printer,
  History,
  QrCode,
} from 'lucide-react';
import { QC_CRITERIA } from '../../data/seedData';
import { useErpStore } from '../../store/useErpStore';
import { RepairTicket, WarrantyStep } from '../../types/erp';
import { formatDate, formatDateTime, formatVnd } from '../../utils/format';
import { Modal } from '../common/Modal';
import { PartIconBadge, PartIconPicker } from '../common/PartIcon';
import { TicketQrModal } from '../common/TicketQrModal';
import { VoucherPrintModal } from '../common/VoucherPrintModal';

interface WarrantyReturnsViewProps {
  onPreviewCustomerQr?: (ticket: RepairTicket) => void;
}

const WARRANTY_STEPS: { step: WarrantyStep; title: string; subtitle: string }[] = [
  { step: 1, title: '1. Tiếp nhận & Đối chiếu', subtitle: 'Kiểm tra tem / phiếu cũ' },
  { step: 2, title: '2. Kiểm tra lỗi lại', subtitle: 'Xác định nguyên nhân' },
  { step: 3, title: '3. Sửa / Đổi linh kiện', subtitle: 'Khắc phục & thay thế' },
  { step: 4, title: '4. QC & Bàn giao lại', subtitle: 'Test đạt & trả khách' },
];

const RESOLUTION_LABELS: Record<
  NonNullable<RepairTicket['warrantyResolution']>,
  { label: string; tone: string }
> = {
  pending: {
    label: 'Chờ phân loại',
    tone: 'border-slate-500/40 bg-slate-500/15 text-slate-300',
  },
  free_warranty: {
    label: 'BH miễn phí (Lỗi cũ)',
    tone: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400',
  },
  part_replaced: {
    label: 'Đổi mới linh kiện BH',
    tone: 'border-sky-500/40 bg-sky-500/15 text-sky-400',
  },
  paid_new_fault: {
    label: 'Lỗi mới (Có tính phí)',
    tone: 'border-amber-500/40 bg-amber-500/15 text-amber-400',
  },
  handed_back: {
    label: 'Đã giao lại khách',
    tone: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400',
  },
};

export const WarrantyReturnsView: React.FC<WarrantyReturnsViewProps> = ({
  onPreviewCustomerQr,
}) => {
  const {
    state,
    createWarrantyClaimTicket,
    updateRepairTicket,
    advanceWarrantyStep,
    completeWarrantyHandover,
    attachPartToRepair,
    attachCustomPartToRepair,
    removePartFromRepair,
    notify,
  } = useErpStore();

  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban');
  const [eligibleSearch, setEligibleSearch] = useState('');
  const [claimSearch, setClaimSearch] = useState('');
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverStep, setDragOverStep] = useState<WarrantyStep | null>(null);

  // Create Warranty Claim Modal
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [sourceTicket, setSourceTicket] = useState<RepairTicket | null>(null);
  const [fParentCode, setFParentCode] = useState('');
  const [fCustName, setFCustName] = useState('');
  const [fCustPhone, setFCustPhone] = useState('');
  const [fDeviceName, setFDeviceName] = useState('');
  const [fImei, setFImei] = useState('');
  const [fNewIssue, setFNewIssue] = useState('');
  const [fTech, setFTech] = useState('Chưa phân công');
  const [fResolution, setFResolution] =
    useState<NonNullable<RepairTicket['warrantyResolution']>>('free_warranty');
  const [fQuotedPrice, setFQuotedPrice] = useState(0);
  const [fPromised, setFPromised] = useState('');
  const [fNotes, setFNotes] = useState('');

  // Detail Modal
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [printClaim, setPrintClaim] = useState<RepairTicket | null>(null);
  const [qrClaim, setQrClaim] = useState<RepairTicket | null>(null);
  const [attachPartId, setAttachPartId] = useState(state.parts[0]?.id || '');
  const [attachQty, setAttachQty] = useState(1);
  const [showCustomPart, setShowCustomPart] = useState(false);
  const [customPartName, setCustomPartName] = useState('');
  const [customPartQty, setCustomPartQty] = useState(1);
  const [customPartCost, setCustomPartCost] = useState(0);
  const [customPartIcon, setCustomPartIcon] = useState('wrench');
  const [customPartSave, setCustomPartSave] = useState(true);
  const [handoverPaid, setHandoverPaid] = useState(0);
  const [handoverWarranty, setHandoverWarranty] = useState(1);

  const technicians = state.staff.filter((s) => s.role === 'Kỹ thuật viên');

  const warrantyClaims = useMemo(
    () => state.repairs.filter((r) => r.isWarrantyClaim),
    [state.repairs]
  );

  const eligibleRepairedDevices = useMemo(() => {
    const q = eligibleSearch.trim().toLowerCase();
    return state.repairs
      .filter((r) => r.outcome === 'completed' && !r.isWarrantyClaim)
      .filter((r) => {
        if (!q) return true;
        return `${r.code} ${r.customerName} ${r.customerPhone} ${r.deviceName} ${r.imeiOrSn} ${r.issue}`
          .toLowerCase()
          .includes(q);
      });
  }, [state.repairs, eligibleSearch]);

  const filteredClaims = useMemo(() => {
    const q = claimSearch.trim().toLowerCase();
    if (!q) return warrantyClaims;
    return warrantyClaims.filter((c) =>
      `${c.code} ${c.parentTicketCode || ''} ${c.customerName} ${c.customerPhone} ${c.deviceName} ${c.issue} ${c.imeiOrSn}`
        .toLowerCase()
        .includes(q)
    );
  }, [warrantyClaims, claimSearch]);

  const activeClaimsCount = warrantyClaims.filter((c) => c.outcome === 'active').length;
  const completedClaimsCount = warrantyClaims.filter((c) => c.outcome === 'completed').length;
  const nowMs = Date.now();
  const stillUnderWarrantyCount = state.repairs.filter(
    (r) =>
      r.outcome === 'completed' &&
      !r.isWarrantyClaim &&
      r.warrantyUntil &&
      new Date(r.warrantyUntil).getTime() >= nowMs
  ).length;
  const warrantyPartsCost = warrantyClaims.reduce(
    (sum, c) => sum + c.partsUsed.reduce((ps, p) => ps + p.unitCost * p.qty, 0),
    0
  );

  const selectedClaim = useMemo(
    () => warrantyClaims.find((c) => c.id === selectedId) || null,
    [warrantyClaims, selectedId]
  );

  const openIntakeFromTicket = (ticket?: RepairTicket) => {
    if (ticket) {
      setSourceTicket(ticket);
      setFParentCode(ticket.code);
      setFCustName(ticket.customerName);
      setFCustPhone(ticket.customerPhone);
      setFDeviceName(ticket.deviceName);
      setFImei(ticket.imeiOrSn);
      setFTech(ticket.technician);
      setFNewIssue('');
      setFResolution('free_warranty');
      setFQuotedPrice(0);
      setFNotes(
        `Khách quay lại bảo hành từ phiếu ${ticket.code} (${ticket.issue}). Hạn BH gốc: ${
          ticket.warrantyUntil ? formatDate(ticket.warrantyUntil) : 'Chưa ghi'
        }`
      );
    } else {
      setSourceTicket(null);
      setFParentCode('');
      setFCustName('');
      setFCustPhone('');
      setFDeviceName('');
      setFImei('');
      setFTech('Chưa phân công');
      setFNewIssue('');
      setFResolution('free_warranty');
      setFQuotedPrice(0);
      setFNotes('');
    }
    setIntakeOpen(true);
  };

  const handleSubmitIntake = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fCustName.trim() || !fDeviceName.trim() || !fNewIssue.trim()) {
      notify('Vui lòng điền đủ tên khách, thiết bị và tình trạng lỗi lại', 'error');
      return;
    }
    const created = createWarrantyClaimTicket({
      sourceTicketId: sourceTicket?.id,
      parentTicketCode: fParentCode,
      customerId: sourceTicket?.customerId,
      customerName: fCustName,
      customerPhone: fCustPhone || '0',
      deviceName: fDeviceName,
      color: sourceTicket?.color,
      imeiOrSn: fImei,
      newIssue: fNewIssue,
      technician: fTech,
      warrantyResolution: fResolution,
      quotedPrice: fResolution === 'paid_new_fault' ? fQuotedPrice : 0,
      promisedDate: fPromised || undefined,
      notes: fNotes,
    });
    setIntakeOpen(false);
    setPrintClaim(created);
  };

  const openClaimDetail = (c: RepairTicket) => {
    setSelectedId(c.id);
    setHandoverPaid(c.paidAmount || c.quotedPrice || 0);
    setHandoverWarranty(c.warrantyMonths || 1);
  };

  const isWarrantyValid = (warrantyUntil?: string) => {
    if (!warrantyUntil) return false;
    return new Date(warrantyUntil).getTime() >= nowMs;
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Nhận máy đã sửa &amp; Bảo hành khi lỗi lại
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Đối chiếu phiếu sửa cũ, theo dõi hạn bảo hành, phân loại lỗi tái phát và quy trình 4 bước xử lý máy bảo hành
          </p>
        </div>

        <button
          type="button"
          onClick={() => openIntakeFromTicket()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Tiếp nhận máy bảo hành (Nhập tay)</span>
        </button>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="rounded-xl border border-amber-500/35 bg-white dark:bg-[#111927] p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <RotateCcw className="h-4 w-4 text-amber-400" />
            <span>Đang xử lý bảo hành</span>
          </div>
          <div className="mt-2.5 text-2xl font-bold tabular-nums">{activeClaimsCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Máy lỗi lại đang tại quầy kỹ thuật</div>
        </div>

        <div className="rounded-xl border border-emerald-500/35 bg-white dark:bg-[#111927] p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span>Máy còn hạn bảo hành</span>
          </div>
          <div className="mt-2.5 text-2xl font-bold tabular-nums text-emerald-400">
            {stillUnderWarrantyCount}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Phiếu sửa đã giao còn thời hạn BH</div>
        </div>

        <div className="rounded-xl border border-sky-500/35 bg-white dark:bg-[#111927] p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <CheckCircle2 className="h-4 w-4 text-sky-400" />
            <span>Đã xử lý &amp; Giao lại</span>
          </div>
          <div className="mt-2.5 text-2xl font-bold tabular-nums">{completedClaimsCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Tổng {warrantyClaims.length} ca bảo hành</div>
        </div>

        <div className="rounded-xl border border-rose-500/35 bg-white dark:bg-[#111927] p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Wrench className="h-4 w-4 text-rose-400" />
            <span>Chi phí linh kiện BH</span>
          </div>
          <div className="mt-2.5 text-2xl font-bold font-mono tabular-nums text-rose-400">
            {formatVnd(warrantyPartsCost)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Giá vốn linh kiện đổi/bảo hành</div>
        </div>
      </div>

      {/* Warranty Workflow Kanban / Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Quy trình xử lý máy bảo hành 4 bước ({filteredClaims.length} phiếu)
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Kéo thả thẻ máy lỗi lại qua từng bước hoặc mở phiếu để đổi linh kiện, test QC và giao lại khách
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={claimSearch}
                onChange={(e) => setClaimSearch(e.target.value)}
                placeholder="Lọc mã BH, mã phiếu cũ, SĐT..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] pl-8 pr-3 py-1.5 text-xs focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#0d1420] p-1 text-xs">
              <button
                type="button"
                onClick={() => setViewMode('kanban')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-semibold whitespace-nowrap ${
                  viewMode === 'kanban'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Columns3 className="h-3.5 w-3.5" />
                <span>Bảng kéo thả</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-semibold whitespace-nowrap ${
                  viewMode === 'table'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                <span>Danh sách</span>
              </button>
            </div>
          </div>
        </div>

        {viewMode === 'kanban' ? (
          <div className="overflow-x-auto pb-1">
            <div className="grid grid-cols-4 gap-3 min-w-[960px]">
              {WARRANTY_STEPS.map((col) => {
                const colItems = filteredClaims.filter((c) => {
                  const ws: WarrantyStep =
                    c.outcome === 'completed' ? 4 : c.warrantyStep || 1;
                  return ws === col.step;
                });
                const isOver = dragOverStep === col.step;

                return (
                  <div
                    key={col.step}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragOverStep !== col.step) setDragOverStep(col.step);
                    }}
                    onDragLeave={() => {
                      if (dragOverStep === col.step) setDragOverStep(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const ticketId = e.dataTransfer.getData('text/plain') || draggingId;
                      setDragOverStep(null);
                      setDraggingId(null);
                      if (ticketId) advanceWarrantyStep(ticketId, col.step);
                    }}
                    className={`flex flex-col rounded-xl border p-2.5 min-h-[300px] transition-colors ${
                      isOver
                        ? 'border-amber-500 bg-amber-500/10'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 px-1 pb-2 mb-2 border-b border-slate-200 dark:border-slate-800">
                      <div className="min-w-0">
                        <div className="text-[10px] font-semibold text-amber-400">
                          BƯỚC BH {col.step}
                        </div>
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {col.title.replace(/^\d+\.\s*/, '')}
                        </div>
                      </div>
                      <span className="rounded-md bg-slate-200 dark:bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums">
                        {colItems.length}
                      </span>
                    </div>

                    <div className="flex-1 space-y-2.5">
                      {colItems.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-800 py-8 px-2 text-center text-[11px] text-slate-400">
                          Kéo thả phiếu BH vào đây
                        </div>
                      ) : (
                        colItems.map((c) => {
                          const resInfo =
                            RESOLUTION_LABELS[c.warrantyResolution || 'pending'];
                          return (
                            <div
                              key={c.id}
                              draggable
                              onDragStart={(e) => {
                                setDraggingId(c.id);
                                e.dataTransfer.setData('text/plain', c.id);
                                e.dataTransfer.effectAllowed = 'move';
                              }}
                              onDragEnd={() => {
                                setDraggingId(null);
                                setDragOverStep(null);
                              }}
                              className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131c2b] p-3 space-y-2 cursor-grab active:cursor-grabbing hover:border-amber-500/60 transition-colors ${
                                draggingId === c.id ? 'opacity-50' : ''
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-amber-400">
                                  <GripVertical className="h-3.5 w-3.5 text-slate-500" />
                                  {c.code}
                                </span>
                                {c.parentTicketCode && (
                                  <span className="font-mono text-[10px] text-sky-400">
                                    Từ: {c.parentTicketCode}
                                  </span>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() => openClaimDetail(c)}
                                className="w-full text-left space-y-1"
                              >
                                <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  {c.customerName} ·{' '}
                                  <span className="font-mono font-normal text-emerald-400">
                                    {c.customerPhone}
                                  </span>
                                </div>
                                <div className="text-[11px] font-medium text-slate-700 dark:text-slate-200 truncate">
                                  {c.deviceName}
                                </div>
                                <div className="text-[11px] text-rose-400 line-clamp-2">
                                  {c.issue}
                                </div>
                              </button>

                              <div className="flex flex-wrap items-center justify-between gap-1">
                                <span
                                  className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${resInfo.tone}`}
                                >
                                  {resInfo.label}
                                </span>
                                <span className="font-mono text-[11px] font-semibold text-emerald-400 tabular-nums">
                                  {c.quotedPrice > 0 ? formatVnd(c.quotedPrice) : '0đ (BH)'}
                                </span>
                              </div>

                              <div className="flex items-center justify-between gap-1 pt-1 border-t border-slate-200/70 dark:border-slate-800/70 text-[10px] text-slate-400">
                                <span className="truncate">{c.technician}</span>
                                <div className="flex items-center gap-1 shrink-0">
                                  {col.step > 1 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        advanceWarrantyStep(
                                          c.id,
                                          (col.step - 1) as WarrantyStep
                                        )
                                      }
                                      className="rounded border border-slate-300 dark:border-slate-700 p-0.5 hover:border-amber-500"
                                    >
                                      <ChevronLeft className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                  {col.step < 4 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        advanceWarrantyStep(
                                          c.id,
                                          (col.step + 1) as WarrantyStep
                                        )
                                      }
                                      className="rounded border border-slate-300 dark:border-slate-700 p-0.5 hover:border-amber-500"
                                    >
                                      <ChevronRight className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    title="Tạo mã QR bảo hành"
                                    onClick={() => setQrClaim(c)}
                                    className="rounded border border-sky-500/40 bg-sky-500/10 p-0.5 text-sky-400 hover:bg-sky-500 hover:text-slate-950"
                                  >
                                    <QrCode className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openClaimDetail(c)}
                                    className="rounded bg-amber-500/15 px-1.5 py-0.5 font-semibold text-amber-400 hover:bg-amber-500 hover:text-slate-950"
                                  >
                                    Xử lý
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-400 bg-slate-50/70 dark:bg-[#0e1523]">
                  <th className="py-2.5 px-3">MÃ BH / PHIẾU GỐC</th>
                  <th className="py-2.5 px-3">KHÁCH HÀNG</th>
                  <th className="py-2.5 px-3">THIẾT BỊ &amp; LỖI LẠI</th>
                  <th className="py-2.5 px-3">HƯỚNG XỬ LÝ</th>
                  <th className="py-2.5 px-3">BƯỚC BH</th>
                  <th className="py-2.5 px-3 text-right">THAO TÁC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {filteredClaims.map((c) => {
                  const resInfo = RESOLUTION_LABELS[c.warrantyResolution || 'pending'];
                  const ws = c.outcome === 'completed' ? 4 : c.warrantyStep || 1;
                  return (
                    <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/35">
                      <td className="py-2.5 px-3">
                        <div className="font-mono font-bold text-amber-400">{c.code}</div>
                        <div className="text-[11px] font-mono text-sky-400">
                          Gốc: {c.parentTicketCode || '—'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold">{c.customerName}</div>
                        <div className="text-[11px] font-mono text-emerald-400">
                          {c.customerPhone}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold">{c.deviceName}</div>
                        <div className="text-[11px] text-rose-400">{c.issue}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${resInfo.tone}`}
                        >
                          {resInfo.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-sky-400">
                        {WARRANTY_STEPS.find((s) => s.step === ws)?.title}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            title="Tạo mã QR bảo hành"
                            onClick={() => setQrClaim(c)}
                            className="rounded-lg border border-sky-500/40 bg-sky-500/10 p-1.5 text-sky-400 hover:bg-sky-500/20"
                          >
                            <QrCode className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openClaimDetail(c)}
                            className="rounded-lg bg-amber-500 px-3 py-1.5 text-[11px] font-semibold text-slate-950 hover:bg-amber-400"
                          >
                            Xử lý BH
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredClaims.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      Chưa có phiếu bảo hành lỗi lại nào.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Repaired Devices Eligible for Warranty Lookup */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <History className="h-4 w-4 text-emerald-400" />
              <span>
                Tra cứu máy đã sửa chữa &amp; nhận bảo hành nhanh ({eligibleRepairedDevices.length} máy đã giao)
              </span>
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Tìm nhanh theo Mã phiếu SC-..., Số điện thoại, Tên khách hoặc Serial để tiếp nhận máy quay lại bảo hành
            </p>
          </div>
          <div className="relative w-full sm:w-80">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={eligibleSearch}
              onChange={(e) => setEligibleSearch(e.target.value)}
              placeholder="Tìm SĐT, mã phiếu SC-..., tên máy, SN..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] pl-8 pr-3 py-2 text-xs focus:border-amber-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-400 bg-slate-50/70 dark:bg-[#0e1523]">
                <th className="py-2.5 px-3">MÃ PHIẾU GỐC</th>
                <th className="py-2.5 px-3">KHÁCH HÀNG</th>
                <th className="py-2.5 px-3">THIẾT BỊ &amp; HẠNG MỤC ĐÃ SỬA</th>
                <th className="py-2.5 px-3">HẠN BẢO HÀNH</th>
                <th className="py-2.5 px-3 text-center">LỊCH SỬ BH</th>
                <th className="py-2.5 px-3 text-right">TIẾP NHẬN BH</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
              {eligibleRepairedDevices.map((r) => {
                const valid = isWarrantyValid(r.warrantyUntil);
                return (
                  <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/35">
                    <td className="py-2.5 px-3">
                      <div className="font-mono font-bold text-amber-400">{r.code}</div>
                      <div className="text-[11px] text-slate-400 tabular-nums">
                        Giao: {formatDate(r.updatedAt)}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {r.customerName}
                      </div>
                      <div className="text-[11px] font-mono text-emerald-400">
                        {r.customerPhone}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold">
                        {r.deviceName}{' '}
                        <span className="font-mono text-[10px] text-slate-400">
                          ({r.imeiOrSn})
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400">Đã sửa: {r.issue}</div>
                      {r.partsUsed.length > 0 && (
                        <div className="text-[10px] text-sky-400 mt-0.5">
                          LK: {r.partsUsed.map((p) => p.name).join(', ')}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 tabular-nums">
                      {valid ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-400">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Còn BH đến {formatDate(r.warrantyUntil!)}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-400">
                          <ShieldAlert className="h-3.5 w-3.5" />
                          Hết hạn BH ({r.warrantyUntil ? formatDate(r.warrantyUntil) : 'Không BH'})
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono tabular-nums">
                      {r.warrantyClaimCount ? (
                        <span className="text-amber-400 font-semibold">
                          {r.warrantyClaimCount} lần
                        </span>
                      ) : (
                        <span className="text-slate-400">0</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => openIntakeFromTicket(r)}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-500/50 bg-amber-500/15 px-3 py-1.5 text-[11px] font-semibold text-amber-300 hover:bg-amber-500 hover:text-slate-950 whitespace-nowrap"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Nhận BH lỗi lại</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Intake Warranty Modal */}
      <Modal
        open={intakeOpen}
        onClose={() => setIntakeOpen(false)}
        title="Tiếp nhận máy đã sửa quay lại bảo hành"
        subtitle={
          sourceTicket
            ? `Đối chiếu phiếu gốc ${sourceTicket.code} — ${
                isWarrantyValid(sourceTicket.warrantyUntil)
                  ? `Còn bảo hành đến ${formatDate(sourceTicket.warrantyUntil!)}`
                  : 'Đã hết hạn bảo hành gốc'
              }`
            : 'Nhập thông tin máy bảo hành hoặc đối chiếu mã phiếu cũ'
        }
        maxWidth="xl"
      >
        <form onSubmit={handleSubmitIntake} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-400 mb-1">Mã phiếu sửa gốc</label>
              <input
                type="text"
                value={fParentCode}
                onChange={(e) => setFParentCode(e.target.value)}
                placeholder="SC-261204-001"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Tên khách hàng *</label>
              <input
                type="text"
                required
                value={fCustName}
                onChange={(e) => setFCustName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Số điện thoại</label>
              <input
                type="text"
                value={fCustPhone}
                onChange={(e) => setFCustPhone(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-400 mb-1">Tên máy / Model *</label>
              <input
                type="text"
                required
                value={fDeviceName}
                onChange={(e) => setFDeviceName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">IMEI / Serial Number</label>
              <input
                type="text"
                value={fImei}
                onChange={(e) => setFImei(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-400 mb-1">
              Tình trạng lỗi tái phát / lỗi khách báo lại *
            </label>
            <input
              type="text"
              required
              value={fNewIssue}
              onChange={(e) => setFNewIssue(e.target.value)}
              placeholder="VD: Màn hình vẫn bị chớp nhẹ, pin tụt nhanh, bản lề kêu..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-400 mb-1">Hướng xử lý bảo hành</label>
              <select
                value={fResolution}
                onChange={(e) =>
                  setFResolution(
                    e.target.value as NonNullable<RepairTicket['warrantyResolution']>
                  )
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              >
                <option value="free_warranty">Bảo hành miễn phí (Lỗi cũ)</option>
                <option value="part_replaced">Đổi mới linh kiện bảo hành</option>
                <option value="paid_new_fault">Lỗi mới phát sinh (Tính phí)</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">KTV kiểm tra lại</label>
              <select
                value={fTech}
                onChange={(e) => setFTech(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              >
                <option value="Chưa phân công">Chưa phân công</option>
                {technicians.map((t) => (
                  <option key={t.id} value={t.name}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">
                {fResolution === 'paid_new_fault' ? 'Phí phát sinh dự kiến (đ)' : 'Phí bảo hành (đ)'}
              </label>
              <input
                type="number"
                min={0}
                step={50000}
                disabled={fResolution !== 'paid_new_fault'}
                value={fResolution === 'paid_new_fault' ? fQuotedPrice : 0}
                onChange={(e) => setFQuotedPrice(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono tabular-nums disabled:opacity-50"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-400 mb-1">Ngày hẹn trả lại máy</label>
              <input
                type="date"
                value={fPromised}
                onChange={(e) => setFPromised(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Ghi chú tem / tình trạng tiếp nhận</label>
              <input
                type="text"
                value={fNotes}
                onChange={(e) => setFNotes(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIntakeOpen(false)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium"
            >
              Huỷ
            </button>
            <button
              type="submit"
              className="rounded-lg bg-amber-500 px-5 py-2 font-semibold text-slate-950 hover:bg-amber-400"
            >
              Lập phiếu nhận bảo hành
            </button>
          </div>
        </form>
      </Modal>

      {/* Warranty Claim Processing Modal */}
      <Modal
        open={!!selectedClaim}
        onClose={() => setSelectedId(null)}
        title={selectedClaim ? `Xử lý bảo hành ${selectedClaim.code}` : ''}
        subtitle={
          selectedClaim
            ? `${selectedClaim.deviceName} · Phiếu gốc: ${selectedClaim.parentTicketCode || 'Không rõ'} · ${selectedClaim.customerName}`
            : undefined
        }
        maxWidth="4xl"
      >
        {selectedClaim && (
          <div className="space-y-5 text-xs">
            {/* Step switcher */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {WARRANTY_STEPS.map((s) => {
                const currentStep =
                  selectedClaim.outcome === 'completed' ? 4 : selectedClaim.warrantyStep || 1;
                const active = currentStep === s.step;
                return (
                  <button
                    key={s.step}
                    type="button"
                    onClick={() => advanceWarrantyStep(selectedClaim.id, s.step)}
                    className={`rounded-lg border p-2.5 text-left transition-colors ${
                      active
                        ? 'border-amber-500 bg-amber-500/20 text-amber-300 font-semibold'
                        : 'border-slate-200 dark:border-slate-800 text-slate-400 hover:border-slate-600'
                    }`}
                  >
                    <div className="text-[10px]">BƯỚC BH {s.step}</div>
                    <div className="truncate">{s.title.replace(/^\d+\.\s*/, '')}</div>
                  </button>
                );
              })}
            </div>

            {/* Resolution & Tech */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50 dark:bg-[#0e1523]">
              <div>
                <label className="block font-medium text-slate-400 mb-1">Phân loại bảo hành</label>
                <select
                  value={selectedClaim.warrantyResolution || 'free_warranty'}
                  onChange={(e) => {
                    const nextRes = e.target.value as NonNullable<
                      RepairTicket['warrantyResolution']
                    >;
                    updateRepairTicket(selectedClaim.id, {
                      warrantyResolution: nextRes,
                      quotedPrice: nextRes === 'paid_new_fault' ? selectedClaim.quotedPrice : 0,
                    });
                  }}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                >
                  <option value="free_warranty">Bảo hành miễn phí (Lỗi cũ)</option>
                  <option value="part_replaced">Đổi mới linh kiện bảo hành</option>
                  <option value="paid_new_fault">Lỗi mới phát sinh (Tính phí)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-400 mb-1">KTV xử lý</label>
                <select
                  value={selectedClaim.technician}
                  onChange={(e) =>
                    updateRepairTicket(selectedClaim.id, { technician: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                >
                  <option value="Chưa phân công">Chưa phân công</option>
                  {technicians.map((t) => (
                    <option key={t.id} value={t.name}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-400 mb-1">Ghi chú kết luận lỗi</label>
                <input
                  type="text"
                  value={selectedClaim.notes}
                  onChange={(e) =>
                    updateRepairTicket(selectedClaim.id, { notes: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                />
              </div>
            </div>

            {/* Replacement Parts */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-semibold text-slate-900 dark:text-white">
                  Linh kiện đổi mới / bổ sung khi bảo hành
                </h4>
                <button
                  type="button"
                  onClick={() => setShowCustomPart((v) => !v)}
                  className="rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/20"
                >
                  {showCustomPart ? 'Đóng nhập linh kiện khác' : '+ Thêm linh kiện khác'}
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                <select
                  value={attachPartId}
                  onChange={(e) => setAttachPartId(e.target.value)}
                  className="flex-1 min-w-[200px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                >
                  {state.parts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} — {p.name} (Tồn: {p.qty})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  value={attachQty}
                  onChange={(e) => setAttachQty(Number(e.target.value))}
                  className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 font-mono text-center"
                />
                <button
                  type="button"
                  onClick={() => attachPartToRepair(selectedClaim.id, attachPartId, attachQty)}
                  className="rounded-lg bg-amber-500 px-3.5 py-2 font-semibold text-slate-950 hover:bg-amber-400"
                >
                  + Xuất đổi LK
                </button>
              </div>

              {showCustomPart && (
                <div className="rounded-xl border border-sky-500/35 bg-slate-50 dark:bg-[#0e1523] p-3.5 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] text-slate-400 mb-1">Tên linh kiện *</label>
                      <input
                        type="text"
                        value={customPartName}
                        onChange={(e) => setCustomPartName(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">SL</label>
                      <input
                        type="number"
                        min={1}
                        value={customPartQty}
                        onChange={(e) => setCustomPartQty(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Giá vốn (đ)</label>
                      <input
                        type="number"
                        min={0}
                        step={10000}
                        value={customPartCost}
                        onChange={(e) => setCustomPartCost(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
                      />
                    </div>
                  </div>
                  <PartIconPicker value={customPartIcon} onChange={setCustomPartIcon} />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-[11px] text-slate-300">
                      <input
                        type="checkbox"
                        checked={customPartSave}
                        onChange={(e) => setCustomPartSave(e.target.checked)}
                        className="accent-amber-500"
                      />
                      <span>Lưu vào Kho linh kiện</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        if (!customPartName.trim()) return;
                        attachCustomPartToRepair(selectedClaim.id, {
                          name: customPartName,
                          qty: customPartQty,
                          unitCost: customPartCost,
                          icon: customPartIcon,
                          saveToCatalog: customPartSave,
                        });
                        setCustomPartName('');
                        setCustomPartQty(1);
                        setCustomPartCost(0);
                        setShowCustomPart(false);
                      }}
                      className="rounded-lg bg-sky-500 px-3.5 py-1.5 font-semibold text-slate-950"
                    >
                      Thêm vào phiếu BH
                    </button>
                  </div>
                </div>
              )}

              {selectedClaim.partsUsed.length > 0 && (
                <div className="space-y-1.5">
                  {selectedClaim.partsUsed.map((pu, idx) => (
                    <div
                      key={`${pu.partId}-${idx}`}
                      className="flex items-center justify-between rounded-lg bg-slate-100 dark:bg-slate-900 px-3 py-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <PartIconBadge icon={pu.icon} size="sm" />
                        <span className="truncate">
                          <strong className="font-mono text-amber-400">{pu.sku}</strong> · {pu.name} x{' '}
                          {pu.qty}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono">{formatVnd(pu.unitCost * pu.qty)}</span>
                        <button
                          type="button"
                          onClick={() => removePartFromRepair(selectedClaim.id, idx)}
                          className="text-slate-400 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* QC Checklist */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="font-semibold flex items-center gap-2">
                  <ClipboardCheck className="h-4 w-4 text-emerald-400" />
                  <span>Test QC trước khi trả lại máy</span>
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    const all = QC_CRITERIA.reduce<Record<string, boolean>>((acc, c) => {
                      acc[c.key] = true;
                      return acc;
                    }, {});
                    updateRepairTicket(selectedClaim.id, { qcChecklist: all });
                    notify('Đã đánh dấu đạt 11 tiêu chí QC');
                  }}
                  className="text-[11px] font-semibold text-emerald-400 hover:underline"
                >
                  Đánh dấu đạt tất cả
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {QC_CRITERIA.map((c) => (
                  <label
                    key={c.key}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 cursor-pointer ${
                      selectedClaim.qcChecklist[c.key]
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                        : 'border-slate-200 dark:border-slate-800 text-slate-400'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={!!selectedClaim.qcChecklist[c.key]}
                      onChange={(e) =>
                        updateRepairTicket(selectedClaim.id, {
                          qcChecklist: {
                            ...selectedClaim.qcChecklist,
                            [c.key]: e.target.checked,
                          },
                        })
                      }
                      className="accent-emerald-500"
                    />
                    <span>{c.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Handover */}
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/15 p-4 flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap gap-3">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Thu thêm (đ)</label>
                  <input
                    type="number"
                    min={0}
                    step={50000}
                    value={handoverPaid}
                    onChange={(e) => setHandoverPaid(Number(e.target.value))}
                    className="w-36 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Gia hạn BH thêm</label>
                  <select
                    value={handoverWarranty}
                    onChange={(e) => setHandoverWarranty(Number(e.target.value))}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                  >
                    <option value={1}>1 tháng</option>
                    <option value={3}>3 tháng</option>
                    <option value={6}>6 tháng</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedClaim;
                    setSelectedId(null);
                    setQrClaim(target);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-2 font-semibold text-sky-300 hover:bg-sky-500/20"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  <span>Mã QR BH</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPrintClaim(selectedClaim)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 font-medium"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>In phiếu BH</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    completeWarrantyHandover(
                      selectedClaim.id,
                      handoverPaid,
                      handoverWarranty,
                      selectedClaim.warrantyResolution || 'free_warranty'
                    );
                    setSelectedId(null);
                  }}
                  className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-500"
                >
                  Hoàn tất &amp; Bàn giao lại máy
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Print & Excel Export Warranty Voucher Modal */}
      <VoucherPrintModal
        open={!!printClaim}
        onClose={() => setPrintClaim(null)}
        voucherKind="warranty"
        ticket={printClaim}
      />

      <TicketQrModal
        ticket={qrClaim}
        onClose={() => setQrClaim(null)}
        onPreviewCustomerPage={(t) => onPreviewCustomerQr?.(t)}
      />
    </div>
  );
};
