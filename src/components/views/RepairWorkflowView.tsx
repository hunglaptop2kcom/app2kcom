import React, { useMemo, useState } from 'react';
import {
  Inbox,
  FileSearch,
  Wrench,
  CheckCircle2,
  DollarSign,
  TrendingUp,
  PhoneCall,
  Plus,
  Search,
  Globe,
  History,
  Printer,
  Trash2,
  ClipboardCheck,
  ShieldCheck,
  Columns3,
  List,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  RotateCcw,
  QrCode,
  MessageSquare,
  Hourglass,
  MapPin,
  ExternalLink,
  PackageCheck,
  ArrowRight,
  Camera,
  X,
} from 'lucide-react';
import { compressImageFile } from '../../utils/imageCompression';
import { uploadDeviceImagesToDrive } from '../../utils/googleAppsScriptDrive';

const DEVICE_CONDITION_PICKS = [
  'Nguyên vẹn',
  'Trầy xước vỏ',
  'Móp góc',
  'Mất ốc đáy',
  'Hở màn hình',
  'Vào nước',
  'Không lên nguồn',
];
import { QC_CRITERIA } from '../../data/seedData';
import {
  REPAIR_DEVICE_QUICK_PICKS,
  REPAIR_ISSUE_QUICK_PICKS,
} from '../../data/hardwarePresets';
import { useErpStore } from '../../store/useErpStore';
import { JobLocationType, NavTab, RepairStep, RepairTicket } from '../../types/erp';
import { formatDate, formatDateTime, formatShortTrieu, formatVnd } from '../../utils/format';
import { isSafeHttpUrl, sanitizeMapUrl } from '../../utils/urlSafety';
import { Modal } from '../common/Modal';
import { PartIconBadge, PartIconPicker } from '../common/PartIcon';
import { TicketQrModal } from '../common/TicketQrModal';
import { VoucherKind, VoucherPrintModal } from '../common/VoucherPrintModal';

interface RepairWorkflowViewProps {
  mode?: 'workflow' | 'quick' | 'storage';
  onNavigate?: (tab: NavTab) => void;
  externalCreateOpen?: boolean;
  onCloseExternalCreate?: () => void;
  onPreviewCustomerQr?: (ticket: RepairTicket) => void;
}

const STEP_DEFINITIONS: { step: RepairStep; title: string; subtitle: string }[] = [
  { step: 1, title: '1. Tiếp nhận máy', subtitle: 'In biên nhận + QR' },
  { step: 2, title: '2. Kiểm tra & Báo giá', subtitle: 'Đồng ý / Từ chối' },
  { step: 3, title: '3. Sửa & Tiến độ', subtitle: 'Thay LK, tháo lắp' },
  { step: 4, title: '4. Test lại máy (QC)', subtitle: '11 tiêu chí kiểm tra' },
  { step: 5, title: '5. Bàn giao & Bảo hành', subtitle: 'Thu tiền, xuất phiếu' },
  { step: 6, title: '6. Chăm sóc sau bán', subtitle: 'Hỏi thăm, bảo dưỡng' },
];

export const RepairWorkflowView: React.FC<RepairWorkflowViewProps> = ({
  mode = 'workflow',
  onNavigate,
  externalCreateOpen = false,
  onCloseExternalCreate,
  onPreviewCustomerQr,
}) => {
  const {
    state,
    createRepairTicket,
    updateRepairTicket,
    setRepairWaitingParts,
    transferOnsiteToWorkflow,
    attachPartToRepair,
    attachCustomPartToRepair,
    removePartFromRepair,
    advanceRepairStep,
    completeRepairHandover,
    markRepairReturnedUnrepaired,
    createWarrantyClaimTicket,
    postServiceJobToChat,
    notify,
  } = useErpStore();

  const [viewMode, setViewMode] = useState<'table' | 'kanban'>('kanban');
  const [draggingTicketId, setDraggingTicketId] = useState<string | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<RepairStep | 'waiting_parts' | null>(null);
  const [filterMode, setFilterMode] = useState<string>(mode === 'storage' ? 'active' : 'ALL');
  const [techFilter, setTechFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [publicLookupOpen, setPublicLookupOpen] = useState(false);
  const [lookupQuery, setLookupQuery] = useState('');
  const [historyPhone, setHistoryPhone] = useState<string | null>(null);
  const [printTicket, setPrintTicket] = useState<RepairTicket | null>(null);
  const [printVoucherKind, setPrintVoucherKind] = useState<VoucherKind>('repair-intake');
  const [qrTicket, setQrTicket] = useState<RepairTicket | null>(null);

  // Create ticket form
  const [cName, setCName] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cDevice, setCDevice] = useState('');
  const [cColor, setCColor] = useState('Đen');
  const [cIssue, setCIssue] = useState('');
  const [cImei, setCImei] = useState('');
  const [cTech, setCTech] = useState('Chưa phân công');
  const [cQuote, setCQuote] = useState(0);
  const [cPromised, setCPromised] = useState('');
  const [cNotes, setCNotes] = useState('');
  const [cCondition, setCCondition] = useState('');
  const [cImages, setCImages] = useState<string[]>([]);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [cServiceType, setCServiceType] = useState<JobLocationType>(
    mode === 'quick' ? 'onsite' : 'shop'
  );
  const [cAddress, setCAddress] = useState('');
  const [cMapUrl, setCMapUrl] = useState('');
  const [waitingPartInput, setWaitingPartInput] = useState('');

  // Ticket detail local inputs
  const [attachPartId, setAttachPartId] = useState(state.parts[0]?.id || '');
  const [attachQty, setAttachQty] = useState(1);
  const [showCustomPartForm, setShowCustomPartForm] = useState(false);
  const [customPartName, setCustomPartName] = useState('');
  const [customPartQty, setCustomPartQty] = useState(1);
  const [customPartCost, setCustomPartCost] = useState(0);
  const [customPartIcon, setCustomPartIcon] = useState('wrench');
  const [customPartSaveCatalog, setCustomPartSaveCatalog] = useState(true);
  const [handoverPaid, setHandoverPaid] = useState<number>(0);
  const [handoverWarranty, setHandoverWarranty] = useState<number>(1);
  const [unrepairedReason, setUnrepairedReason] = useState('');
  const [warrantySourceTicket, setWarrantySourceTicket] = useState<RepairTicket | null>(null);
  const [warrantyFaultNote, setWarrantyFaultNote] = useState('');
  const [warrantyResolutionInput, setWarrantyResolutionInput] =
    useState<NonNullable<RepairTicket['warrantyResolution']>>('free_warranty');
  const [warrantyExtraQuote, setWarrantyExtraQuote] = useState(0);

  const isCreateVisible = createOpen || externalCreateOpen;
  const technicians = state.staff.filter((s) => s.role === 'Kỹ thuật viên');

  const selectedTicket = useMemo(
    () => state.repairs.find((r) => r.id === selectedTicketId) || null,
    [state.repairs, selectedTicketId]
  );

  // Scope tickets by view mode:
  // - quick: onsite ("sửa tận nơi") or repairMode === 'quick'
  // - workflow: standard repair workflow (and onsite tickets transferred via "Nhận máy về")
  // - storage: all tickets
  const modeTickets = useMemo(() => {
    if (mode === 'quick') {
      return state.repairs.filter(
        (r) => r.repairMode === 'quick' || r.serviceType === 'onsite'
      );
    }
    if (mode === 'workflow') {
      return state.repairs.filter((r) => r.repairMode !== 'quick');
    }
    return state.repairs;
  }, [state.repairs, mode]);

  // KPIs
  const waitingPartsCount = modeTickets.filter(
    (r) => r.outcome === 'active' && Boolean(r.waitingForParts)
  ).length;
  const step1Count = modeTickets.filter(
    (r) => r.outcome === 'active' && !r.waitingForParts && r.step === 1
  ).length;
  const step2Count = modeTickets.filter(
    (r) => r.outcome === 'active' && !r.waitingForParts && r.step === 2
  ).length;
  const step3Count = modeTickets.filter(
    (r) => r.outcome === 'active' && !r.waitingForParts && r.step === 3
  ).length;
  const step4Count = modeTickets.filter(
    (r) => r.outcome === 'active' && !r.waitingForParts && r.step === 4
  ).length;
  const activeCount = modeTickets.filter((r) => r.outcome === 'active').length;
  const completedRepairs = modeTickets.filter((r) => r.outcome === 'completed');
  const cskhPendingCount = completedRepairs.filter((r) => !r.cskhCalled).length;
  const returnedCount = modeTickets.filter((r) => r.outcome === 'returned_unrepaired').length;
  const quickPendingPickupCount = modeTickets.filter(
    (r) => r.outcome === 'active' && r.repairMode === 'quick'
  ).length;

  const repairRevenue = completedRepairs.reduce((s, r) => s + r.paidAmount, 0);
  const partsCostTotal = completedRepairs.reduce(
    (s, r) => s + r.partsUsed.reduce((ps, p) => ps + p.unitCost * p.qty, 0),
    0
  );
  const repairProfit = repairRevenue - partsCostTotal;

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return modeTickets.filter((r) => {
      if (techFilter !== 'ALL' && r.technician !== techFilter) return false;
      if (filterMode === 'active' && r.outcome !== 'active') return false;
      if (filterMode === 'waiting_parts' && !(r.outcome === 'active' && r.waitingForParts))
        return false;
      if (filterMode === 'step1' && !(r.outcome === 'active' && !r.waitingForParts && r.step === 1))
        return false;
      if (filterMode === 'step2' && !(r.outcome === 'active' && !r.waitingForParts && r.step === 2))
        return false;
      if (filterMode === 'step3' && !(r.outcome === 'active' && !r.waitingForParts && r.step === 3))
        return false;
      if (filterMode === 'step4' && !(r.outcome === 'active' && !r.waitingForParts && r.step === 4))
        return false;
      if (filterMode === 'completed' && r.outcome !== 'completed') return false;
      if (filterMode === 'cskh' && !(r.outcome === 'completed' && !r.cskhCalled)) return false;
      if (filterMode === 'returned' && r.outcome !== 'returned_unrepaired') return false;
      if (q) {
        const hay = `${r.code} ${r.customerName} ${r.customerPhone} ${r.deviceName} ${r.issue} ${r.imeiOrSn} ${r.customerAddress || ''} ${r.waitingPartName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [modeTickets, filterMode, techFilter, searchQuery]);

  const openTicketDetail = (ticket: RepairTicket) => {
    setSelectedTicketId(ticket.id);
    setHandoverPaid(ticket.paidAmount || ticket.quotedPrice || 0);
    setHandoverWarranty(ticket.warrantyMonths || 1);
    setWaitingPartInput(ticket.waitingPartName || '');
    setUnrepairedReason('');
  };

  const handleTransferToWorkflow = (ticket: RepairTicket) => {
    transferOnsiteToWorkflow(ticket.id);
    setSelectedTicketId(null);
    if (mode === 'quick' && onNavigate) {
      onNavigate('repair-workflow');
    }
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim() || !cDevice.trim() || !cIssue.trim()) return;
    const resolvedMode: 'workflow' | 'quick' =
      cServiceType === 'onsite' ? 'quick' : mode === 'quick' ? 'quick' : 'workflow';
    const created = createRepairTicket({
      customerName: cName,
      customerPhone: cPhone || '0',
      deviceName: cDevice,
      color: cColor,
      issue: cIssue,
      imeiOrSn: cImei,
      technician: cTech,
      quotedPrice: cQuote,
      promisedDate: cPromised || undefined,
      notes: cNotes,
      deviceCondition: cCondition || undefined,
      deviceImages: cImages.length > 0 ? cImages : undefined,
      serviceType: cServiceType,
      repairMode: resolvedMode,
      customerAddress: cAddress || undefined,
      mapUrl: cMapUrl || undefined,
    });
    setCName('');
    setCPhone('');
    setCDevice('');
    setCIssue('');
    setCImei('');
    setCQuote(0);
    setCNotes('');
    setCCondition('');
    setCImages([]);
    setCAddress('');
    setCMapUrl('');
    setCServiceType(mode === 'quick' ? 'onsite' : 'shop');
    setCreateOpen(false);
    onCloseExternalCreate?.();
    setPrintTicket(created);
  };

  const lookupResults = useMemo(() => {
    const q = lookupQuery.trim().toLowerCase();
    if (!q) return [];
    return state.repairs.filter(
      (r) =>
        r.code.toLowerCase().includes(q) ||
        r.customerPhone.toLowerCase().includes(q) ||
        r.imeiOrSn.toLowerCase().includes(q)
    );
  }, [state.repairs, lookupQuery]);

  const statusBadge = (r: RepairTicket) => {
    if (r.outcome === 'returned_unrepaired') {
      return (
        <span className="inline-flex items-center rounded-md border border-slate-500/40 bg-slate-500/15 px-2 py-0.5 text-[11px] font-medium text-slate-400">
          Trả máy không sửa
        </span>
      );
    }
    if (r.outcome === 'completed') {
      return (
        <div className="space-y-0.5">
          <span className="inline-flex items-center rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-400">
            5. Đã giao máy &amp; Bảo hành
          </span>
          <div className="text-[11px] text-emerald-400">
            &#10003; QC Đạt {r.cskhCalled ? '· Đã CSKH' : ''}
          </div>
        </div>
      );
    }
    const labelMap: Record<RepairStep, string> = {
      1: '1. Tiếp nhận máy',
      2: '2. Kiểm tra & Báo giá',
      3: '3. Đang sửa chữa',
      4: '4. Chờ test QC',
      5: '5. Bàn giao & BH',
      6: '6. Chăm sóc sau bán',
    };
    return (
      <div className="space-y-1">
        {r.serviceType === 'onsite' && (
          <span
            className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold mr-1 ${
              r.transferredToWorkflowAt
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-amber-500/50 bg-amber-500/15 text-amber-300'
            }`}
          >
            {r.transferredToWorkflowAt ? '📦 Đã nhận về quy trình' : '🛵 Tận nơi (Sửa nhanh)'}
          </span>
        )}
        {r.isWarrantyClaim && (
          <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/50 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300 mr-1">
            <RotateCcw className="h-3 w-3" />
            Bảo hành lỗi lại
          </span>
        )}
        <div>
          {r.waitingForParts ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/50 bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
              <Hourglass className="h-3 w-3" />
              Chờ linh kiện{r.waitingPartName ? `: ${r.waitingPartName}` : ''}
            </span>
          ) : (
            <span className="inline-flex items-center rounded-md border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[11px] font-semibold text-sky-400">
              {labelMap[r.step]}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            {mode === 'storage'
              ? 'Kho máy sửa chữa'
              : mode === 'quick'
              ? 'Sửa chữa nhanh & Khách tận nơi'
              : 'Quy trình sửa chữa'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {mode === 'quick'
              ? 'Tự động tiếp nhận khách sửa tận nơi · Bấm "Nhận máy về" để chuyển thẳng về Quy trình sửa chữa'
              : 'Tiếp nhận, báo giá, Chờ linh kiện, sửa chữa, test QC 11 tiêu chí, bàn giao bảo hành & tự động báo Telegram'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setCServiceType(mode === 'quick' ? 'onsite' : 'shop');
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>
              {mode === 'quick' ? 'Nhận sửa nhanh / Tận nơi' : 'Lập phiếu tiếp nhận mới'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setHistoryPhone(modeTickets[0]?.customerPhone || state.repairs[0]?.customerPhone || null)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131c2b] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <History className="h-3.5 w-3.5" />
            <span>Lịch sử khách hàng</span>
          </button>
          <button
            type="button"
            onClick={() => setPublicLookupOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131c2b] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Globe className="h-3.5 w-3.5" />
            <span>Tra cứu công khai</span>
          </button>
        </div>
      </div>

      {mode === 'quick' && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="space-y-0.5">
            <div className="font-bold text-amber-300">
              Luồng tự động Khách sửa tận nơi ({quickPendingPickupCount} máy đang ở mục Sửa nhanh)
            </div>
            <div className="text-slate-300">
              Mọi khách sửa tận nơi (tạo tại đây hoặc đăng từ Kênh Chat kèo ngoài) tự động vào mục này. Nếu cần mang về tiệm xử lý chuyên sâu, bấm <strong className="text-white">Nhận máy về</strong> để chuyển trực tiếp sang <strong className="text-amber-300">Quy trình sửa chữa</strong>.
            </div>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('repair-workflow')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/50 bg-[#111927] px-3 py-1.5 font-semibold text-amber-300 hover:bg-amber-500 hover:text-slate-950 whitespace-nowrap"
            >
              <span>Mở Quy trình sửa chữa</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* 7 Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        <div className="rounded-xl border border-cyan-500/35 bg-white dark:bg-[#111927] p-3.5">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Inbox className="h-4 w-4 text-cyan-400" />
            <span>Mới tiếp nhận</span>
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums">{step1Count}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Chờ KTV kiểm tra</div>
        </div>

        <div className="rounded-xl border border-sky-500/35 bg-white dark:bg-[#111927] p-3.5">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <FileSearch className="h-4 w-4 text-sky-400" />
            <span>Chờ báo giá</span>
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums">{step2Count}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Đợi khách duyệt giá</div>
        </div>

        <button
          type="button"
          onClick={() => setFilterMode(filterMode === 'waiting_parts' ? 'ALL' : 'waiting_parts')}
          className={`text-left rounded-xl border p-3.5 transition-colors ${
            filterMode === 'waiting_parts'
              ? 'border-amber-400 bg-amber-500/15'
              : 'border-amber-500/45 bg-white dark:bg-[#111927] hover:border-amber-400'
          }`}
        >
          <div className="flex items-center gap-2 text-xs text-amber-400 font-semibold">
            <Hourglass className="h-4 w-4 text-amber-400" />
            <span>Chờ linh kiện</span>
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-amber-300">{waitingPartsCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Đang đợi hàng / linh kiện</div>
        </button>

        <div className="rounded-xl border border-indigo-500/35 bg-white dark:bg-[#111927] p-3.5">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Wrench className="h-4 w-4 text-indigo-400" />
            <span>Đang sửa chữa</span>
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums">{step3Count}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Đang tháo lắp &amp; thay</div>
        </div>

        <div className="rounded-xl border border-pink-500/35 bg-white dark:bg-[#111927] p-3.5">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <CheckCircle2 className="h-4 w-4 text-pink-400" />
            <span>QC Đạt / Chờ giao</span>
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums">{step4Count}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Sẵn sàng bàn giao</div>
        </div>

        <div className="rounded-xl border border-emerald-500/35 bg-white dark:bg-[#111927] p-3.5">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <DollarSign className="h-4 w-4 text-emerald-400" />
            <span>Doanh thu sửa</span>
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums">
            {formatShortTrieu(repairRevenue)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
            {completedRepairs.length} máy đã giao
          </div>
        </div>

        <div className="rounded-xl border border-teal-500/35 bg-white dark:bg-[#111927] p-3.5">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <TrendingUp className="h-4 w-4 text-teal-400" />
            <span>Lợi nhuận sửa</span>
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-emerald-400">
            {formatShortTrieu(repairProfit)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
            Vốn LK: {formatShortTrieu(partsCostTotal)}
          </div>
        </div>
      </div>

      {/* CSKH callout card */}
      <button
        type="button"
        onClick={() => setFilterMode('cskh')}
        className="w-full sm:w-64 text-left rounded-xl border border-amber-500/35 bg-white dark:bg-[#111927] p-4 hover:border-amber-400 transition-colors"
      >
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <PhoneCall className="h-4 w-4 text-rose-400" />
          <span>CSKH cần gọi</span>
        </div>
        <div className="mt-2 text-2xl font-bold tabular-nums">{cskhPendingCount}</div>
        <div className="text-[11px] text-slate-400 mt-0.5">Hỏi thăm sau sửa chữa</div>
      </button>

      {/* 6-Step Standard Repair Pipeline + Waiting Parts Stage */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold tracking-wide text-slate-400">
            SƠ ĐỒ QUY TRÌNH SỬA CHỮA 6 BƯỚC &amp; CHỜ LINH KIỆN (TỰ ĐỘNG BÁO TELEGRAM)
          </span>
          <span className="text-[11px] font-semibold text-amber-400">
            BẤM VÀO KHÂU ĐỂ LỌC DANH SÁCH
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {[
            { key: 'step1', label: 'BƯỚC 1', title: '1. Tiếp nhận máy', subtitle: 'In biên nhận + QR', count: step1Count, isWait: false },
            { key: 'step2', label: 'BƯỚC 2', title: '2. Kiểm tra & Báo giá', subtitle: 'Đồng ý / Từ chối', count: step2Count, isWait: false },
            { key: 'waiting_parts', label: 'KHÂU ĐẶC BIỆT', title: 'Chờ linh kiện', subtitle: 'Đợi linh kiện về', count: waitingPartsCount, isWait: true },
            { key: 'step3', label: 'BƯỚC 3', title: '3. Sửa & Tiến độ', subtitle: 'Thay LK, tháo lắp', count: step3Count, isWait: false },
            { key: 'step4', label: 'BƯỚC 4', title: '4. Test lại máy (QC)', subtitle: '11 tiêu chí kiểm tra', count: step4Count, isWait: false },
            { key: 'completed', label: 'BƯỚC 5', title: '5. Bàn giao & Bảo hành', subtitle: 'Thu tiền, xuất phiếu', count: completedRepairs.length, isWait: false },
            { key: 'cskh', label: 'BƯỚC 6', title: '6. Chăm sóc sau bán', subtitle: 'Hỏi thăm, bảo dưỡng', count: cskhPendingCount, isWait: false },
          ].map((stage) => {
            const active = filterMode === stage.key;
            return (
              <button
                key={stage.key}
                type="button"
                onClick={() => setFilterMode(active ? 'ALL' : stage.key)}
                className={`text-left rounded-xl border p-2.5 transition-colors ${
                  active
                    ? 'border-amber-500 bg-amber-500/15'
                    : stage.isWait
                    ? 'border-amber-500/40 bg-amber-500/5 hover:border-amber-400'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] hover:border-slate-600'
                }`}
              >
                <div className={`text-[10px] font-semibold ${stage.isWait ? 'text-amber-400' : 'text-slate-400'}`}>
                  {stage.label}
                </div>
                <div className="mt-1 text-xs font-bold text-slate-900 dark:text-white truncate">
                  {stage.title}
                </div>
                <div className="mt-1 text-[11px] text-amber-400 tabular-nums">
                  {stage.subtitle} ({stage.count})
                </div>
              </button>
            );
          })}
        </div>

        {/* Filter Chips */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {[
            ['ALL', `Tất cả (${modeTickets.length})`],
            ['active', `Đang xử lý (${activeCount})`],
            ['step1', `1. Tiếp nhận (${step1Count})`],
            ['step2', `2. Báo giá (${step2Count})`],
            ['waiting_parts', `⏳ Chờ linh kiện (${waitingPartsCount})`],
            ['step3', `3. Đang sửa (${step3Count})`],
            ['step4', `4. Chờ QC (${step4Count})`],
            ['completed', `5. Đã giao (${completedRepairs.length})`],
            ['cskh', `6. Cần CSKH (${cskhPendingCount})`],
            ['returned', `Trả máy không sửa (${returnedCount})`],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilterMode(key)}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                filterMode === key
                  ? 'border-amber-500 bg-amber-500 text-slate-950 font-semibold'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] text-slate-600 dark:text-slate-300 hover:border-slate-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Search & Technician filter */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={techFilter}
            onChange={(e) => setTechFilter(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2 text-xs"
          >
            <option value="ALL">Tất cả KTV</option>
            <option value="Chưa phân công">Chưa phân công</option>
            {technicians.map((t) => (
              <option key={t.id} value={t.name}>
                {t.name}
              </option>
            ))}
          </select>

          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên khách, SĐT, máy, IMEI, mã phiếu..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] pl-9 pr-3 py-2 text-xs focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#0d1420] p-1 text-xs shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold transition-colors whitespace-nowrap ${
                viewMode === 'kanban'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Columns3 className="h-3.5 w-3.5" />
              <span>Bảng kéo thả (Kanban)</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold transition-colors whitespace-nowrap ${
                viewMode === 'table'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              <span>Danh sách bảng</span>
            </button>
          </div>
        </div>
      </div>

      {viewMode === 'kanban' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>
              Kéo thả thẻ khách hàng giữa các cột bước để cập nhật tiến độ sửa chữa tức thì (hoặc bấm mũi tên chuyển bước).
            </span>
            <span className="font-mono text-amber-400 tabular-nums">
              Hiển thị {filteredTickets.filter((r) => r.outcome !== 'returned_unrepaired').length} phiếu trên bảng
            </span>
          </div>

          <div className="overflow-x-auto pb-2">
            <div className="grid grid-cols-7 gap-2.5 min-w-[1470px]">
              {(
                [
                  { id: 1 as const, step: 1 as RepairStep, badge: 'BƯỚC 1', title: 'Tiếp nhận máy', isWaiting: false },
                  { id: 2 as const, step: 2 as RepairStep, badge: 'BƯỚC 2', title: 'Kiểm tra & Báo giá', isWaiting: false },
                  { id: 'waiting_parts' as const, step: null, badge: 'ĐỢI HÀNG', title: 'Chờ linh kiện', isWaiting: true },
                  { id: 3 as const, step: 3 as RepairStep, badge: 'BƯỚC 3', title: 'Sửa & Tiến độ', isWaiting: false },
                  { id: 4 as const, step: 4 as RepairStep, badge: 'BƯỚC 4', title: 'Test lại máy (QC)', isWaiting: false },
                  { id: 5 as const, step: 5 as RepairStep, badge: 'BƯỚC 5', title: 'Bàn giao & Bảo hành', isWaiting: false },
                  { id: 6 as const, step: 6 as RepairStep, badge: 'BƯỚC 6', title: 'Chăm sóc sau bán', isWaiting: false },
                ] as const
              ).map((col) => {
                const colTickets = filteredTickets.filter((r) => {
                  if (r.outcome === 'returned_unrepaired') return false;
                  if (col.isWaiting) return r.outcome === 'active' && Boolean(r.waitingForParts);
                  if (r.waitingForParts && r.outcome === 'active') return false;
                  if (col.step === 5) return r.step === 5 && !(r.outcome === 'completed' && r.cskhCalled);
                  if (col.step === 6) return r.step === 6 || (r.outcome === 'completed' && r.cskhCalled);
                  return r.step === col.step;
                });
                const isOver = dragOverTarget === col.id;

                return (
                  <div
                    key={String(col.id)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragOverTarget !== col.id) setDragOverTarget(col.id);
                    }}
                    onDragLeave={() => {
                      if (dragOverTarget === col.id) setDragOverTarget(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const ticketId = e.dataTransfer.getData('text/plain') || draggingTicketId;
                      setDragOverTarget(null);
                      setDraggingTicketId(null);
                      if (ticketId) {
                        if (col.isWaiting) {
                          setRepairWaitingParts(ticketId, true);
                        } else if (col.step) {
                          advanceRepairStep(ticketId, col.step);
                        }
                      }
                    }}
                    className={`flex flex-col rounded-xl border p-2.5 min-h-[420px] transition-colors ${
                      isOver
                        ? 'border-amber-500 bg-amber-500/10'
                        : col.isWaiting
                        ? 'border-amber-500/40 bg-amber-500/5'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-[#0e1523]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 px-1 pb-2.5 mb-2 border-b border-slate-200 dark:border-slate-800">
                      <div className="min-w-0">
                        <div className="text-[10px] font-semibold text-amber-400">
                          {col.badge}
                        </div>
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {col.title}
                        </div>
                      </div>
                      <span className="rounded-md bg-slate-200 dark:bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-slate-700 dark:text-slate-200">
                        {colTickets.length}
                      </span>
                    </div>

                    <div className="flex-1 space-y-2.5">
                      {colTickets.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-800 py-8 px-2 text-center text-[11px] text-slate-400">
                          Thả phiếu vào đây
                        </div>
                      ) : (
                        colTickets.map((t) => (
                          <div
                            key={t.id}
                            draggable
                            onDragStart={(e) => {
                              setDraggingTicketId(t.id);
                              e.dataTransfer.setData('text/plain', t.id);
                              e.dataTransfer.effectAllowed = 'move';
                            }}
                            onDragEnd={() => {
                              setDraggingTicketId(null);
                              setDragOverTarget(null);
                            }}
                            className={`group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131c2b] p-3 space-y-2 shadow-sm cursor-grab active:cursor-grabbing hover:border-amber-500/60 transition-colors ${
                              draggingTicketId === t.id ? 'opacity-50' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-amber-400">
                                <GripVertical className="h-3.5 w-3.5 text-slate-500" />
                                {t.code}
                              </span>
                              <div className="flex items-center gap-1">
                                {t.serviceType === 'onsite' && (
                                  <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-bold text-sky-300">
                                    Tận nơi
                                  </span>
                                )}
                                {t.isWarrantyClaim && (
                                  <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-bold text-rose-300">
                                    BH
                                  </span>
                                )}
                                <span className="font-mono text-[11px] font-semibold text-emerald-400 tabular-nums">
                                  {formatVnd(t.quotedPrice)}
                                </span>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => openTicketDetail(t)}
                              className="w-full text-left space-y-1"
                            >
                              <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                {t.customerName} ·{' '}
                                <span className="font-mono font-normal text-emerald-400">
                                  {t.customerPhone}
                                </span>
                              </div>
                              <div className="text-[11px] font-medium text-slate-700 dark:text-slate-200 truncate">
                                {t.deviceName}
                              </div>
                              <div className="text-[11px] text-rose-400 line-clamp-2">
                                {t.issue}
                              </div>
                            </button>

                            {t.waitingForParts && (
                              <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-300 space-y-1">
                                <div className="font-semibold truncate">
                                  ⏳ Chờ: {t.waitingPartName || 'Linh kiện về'}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setRepairWaitingParts(t.id, false)}
                                  className="w-full rounded bg-emerald-600/90 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-500"
                                >
                                  Đã có LK → Sửa tiếp
                                </button>
                              </div>
                            )}

                            {t.serviceType === 'onsite' && t.repairMode === 'quick' && (
                              <div className="space-y-1 pt-0.5">
                                {(t.customerAddress || isSafeHttpUrl(t.mapUrl)) && (
                                  <div className="flex items-center justify-between gap-1 text-[10px] text-sky-300">
                                    <span className="truncate">{t.customerAddress || 'Vị trí tận nơi'}</span>
                                    {isSafeHttpUrl(t.mapUrl) && (
                                      <a
                                        href={t.mapUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-0.5 shrink-0 font-semibold text-sky-400 hover:underline"
                                      >
                                        <MapPin className="h-3 w-3" />
                                        <span>Map</span>
                                      </a>
                                    )}
                                  </div>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleTransferToWorkflow(t)}
                                  className="w-full inline-flex items-center justify-center gap-1 rounded-md bg-emerald-600 px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500"
                                >
                                  <PackageCheck className="h-3.5 w-3.5" />
                                  <span>Nhận máy về (Quy trình)</span>
                                </button>
                              </div>
                            )}

                            {t.partsUsed.length > 0 && (
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {t.partsUsed.slice(0, 3).map((pu, idx) => (
                                  <span
                                    key={`${pu.partId}-${idx}`}
                                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] px-1.5 py-0.5 text-[10px] text-slate-300 max-w-full"
                                  >
                                    <PartIconBadge icon={pu.icon} size="sm" />
                                    <span className="truncate max-w-[110px]">{pu.name}</span>
                                  </span>
                                ))}
                                {t.partsUsed.length > 3 && (
                                  <span className="text-[10px] text-slate-400">
                                    +{t.partsUsed.length - 3}
                                  </span>
                                )}
                              </div>
                            )}

                            <div className="flex items-center justify-between gap-1 pt-1 border-t border-slate-200/70 dark:border-slate-800/70 text-[10px] text-slate-400">
                              <span className="truncate">{t.technician}</span>
                              <div className="flex items-center gap-1 shrink-0">
                                {!col.isWaiting && col.step && col.step > 1 && (
                                  <button
                                    type="button"
                                    title="Lùi 1 bước"
                                    onClick={() =>
                                      advanceRepairStep(t.id, ((col.step as number) - 1) as RepairStep)
                                    }
                                    className="rounded border border-slate-300 dark:border-slate-700 p-0.5 hover:border-amber-500 hover:text-amber-400"
                                  >
                                    <ChevronLeft className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                {!col.isWaiting && col.step && col.step < 6 && (
                                  <button
                                    type="button"
                                    title="Sang bước tiếp theo"
                                    onClick={() =>
                                      advanceRepairStep(t.id, ((col.step as number) + 1) as RepairStep)
                                    }
                                    className="rounded border border-slate-300 dark:border-slate-700 p-0.5 hover:border-amber-500 hover:text-amber-400"
                                  >
                                    <ChevronRight className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                {!col.isWaiting && t.outcome === 'active' && (
                                  <button
                                    type="button"
                                    title="Chuyển sang Chờ linh kiện"
                                    onClick={() => setRepairWaitingParts(t.id, true)}
                                    className="rounded border border-amber-500/40 bg-amber-500/10 p-0.5 text-amber-400 hover:bg-amber-500 hover:text-slate-950"
                                  >
                                    <Hourglass className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  title="Tạo mã QR theo dõi máy"
                                  onClick={() => setQrTicket(t)}
                                  className="rounded border border-sky-500/40 bg-sky-500/10 p-0.5 text-sky-400 hover:bg-sky-500 hover:text-slate-950"
                                >
                                  <QrCode className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openTicketDetail(t)}
                                  className="rounded bg-amber-500/15 px-1.5 py-0.5 font-semibold text-amber-400 hover:bg-amber-500 hover:text-slate-950"
                                >
                                  Mở
                                </button>
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        /* Repair Tickets Table */
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Danh sách phiếu sửa chữa ({filteredTickets.length})
            </h2>
            <span className="text-[11px] text-slate-400">
              Đồng bộ tự động với Kho linh kiện &amp; Khách hàng 360°
            </span>
          </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-400 bg-slate-50/70 dark:bg-[#0e1523]">
                <th className="py-3 px-4">MÃ PHIẾU</th>
                <th className="py-3 px-3">KHÁCH HÀNG</th>
                <th className="py-3 px-3">THIẾT BỊ &amp; LỖI BÁO</th>
                <th className="py-3 px-3">KTV PHỤ TRÁCH</th>
                <th className="py-3 px-3">TRẠNG THÁI</th>
                <th className="py-3 px-3 text-right">BÁO GIÁ &amp; CHI PHÍ</th>
                <th className="py-3 px-3">HẸN TRẢ / BẢO HÀNH</th>
                <th className="py-3 px-4 text-right">THAO TÁC</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 text-xs">
              {filteredTickets.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    Không có phiếu sửa chữa nào phù hợp.
                  </td>
                </tr>
              ) : (
                filteredTickets.map((r) => (
                  <tr
                    key={r.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/35 transition-colors"
                  >
                    <td className="py-3 px-4 align-top">
                      <div className="font-mono font-bold text-amber-400">{r.code}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                        {formatDateTime(r.createdAt)}
                      </div>
                    </td>
                    <td className="py-3 px-3 align-top">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {r.customerName}
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5 text-[11px]">
                        <span className="font-mono text-emerald-400">{r.customerPhone}</span>
                        <button
                          type="button"
                          onClick={() => setHistoryPhone(r.customerPhone)}
                          className="rounded border border-slate-300 dark:border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-400 hover:text-white"
                        >
                          Lịch sử
                        </button>
                      </div>
                    </td>
                    <td className="py-3 px-3 align-top">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {r.deviceName}{' '}
                        <span className="font-normal text-slate-400">({r.color})</span>
                      </div>
                      <div className="text-[11px] text-rose-400 mt-0.5">Lỗi: {r.issue}</div>
                      <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                        IMEI / SN: {r.imeiOrSn}
                      </div>
                    </td>
                    <td className="py-3 px-3 align-top text-slate-500 dark:text-slate-300">
                      {r.technician}
                    </td>
                    <td className="py-3 px-3 align-top">{statusBadge(r)}</td>
                    <td className="py-3 px-3 align-top text-right font-mono tabular-nums">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {formatVnd(r.quotedPrice)}
                      </div>
                      {r.paidAmount > 0 && (
                        <div className="text-[11px] text-emerald-400">
                          Đã trả: {formatVnd(r.paidAmount)}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 align-top text-[11px] tabular-nums">
                      {r.warrantyUntil ? (
                        <div className="text-emerald-400">
                          BH đến: {formatDate(r.warrantyUntil)}
                          <div className="text-slate-400">({r.warrantyMonths} tháng)</div>
                        </div>
                      ) : r.promisedDate ? (
                        <span className="text-amber-400">Hẹn: {formatDate(r.promisedDate)}</span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 align-top text-right">
                      <div className="inline-flex items-center gap-1 flex-wrap justify-end">
                        {r.serviceType === 'onsite' && r.repairMode === 'quick' && (
                          <button
                            type="button"
                            onClick={() => handleTransferToWorkflow(r)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500 whitespace-nowrap"
                          >
                            <PackageCheck className="h-3.5 w-3.5" />
                            <span>Nhận máy về</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openTicketDetail(r)}
                          className="rounded-lg bg-amber-500 px-2.5 py-1.5 text-[11px] font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap"
                        >
                          {r.outcome === 'active' ? 'Kiểm tra / Xử lý' : 'Chi tiết'}
                        </button>
                        {r.outcome === 'completed' && !r.isWarrantyClaim && (
                          <button
                            type="button"
                            title="Nhận máy quay lại bảo hành"
                            onClick={() => {
                              setWarrantySourceTicket(r);
                              setWarrantyFaultNote('');
                              setWarrantyResolutionInput('free_warranty');
                              setWarrantyExtraQuote(0);
                            }}
                            className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2 py-1.5 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/20 whitespace-nowrap"
                          >
                            BH lỗi lại
                          </button>
                        )}
                        <button
                          type="button"
                          title="Tạo mã QR dán máy"
                          onClick={() => setQrTicket(r)}
                          className="rounded-lg border border-sky-500/40 bg-sky-500/10 p-1.5 text-sky-400 hover:bg-sky-500/20"
                        >
                          <QrCode className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="In / Xuất Excel Phiếu nhận"
                          onClick={() => {
                            setPrintVoucherKind('repair-intake');
                            setPrintTicket(r);
                          }}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-400 hover:text-sky-400"
                        >
                          <Printer className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="In / Xuất Excel Phiếu bảo hành"
                          onClick={() => {
                            setPrintVoucherKind('warranty');
                            setPrintTicket(r);
                          }}
                          className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-1.5 text-emerald-400 hover:bg-emerald-500/20"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* Create Ticket Modal */}
      <Modal
        open={isCreateVisible}
        onClose={() => {
          setCreateOpen(false);
          onCloseExternalCreate?.();
        }}
        title={
          cServiceType === 'onsite'
            ? 'Tiếp nhận khách sửa tận nơi (Sửa chữa nhanh)'
            : 'Lập phiếu tiếp nhận sửa chữa mới'
        }
        subtitle="Khách sửa tận nơi tự động vào Sửa chữa nhanh; bấm Nhận máy về để chuyển thẳng sang Quy trình sửa chữa"
        maxWidth="xl"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-3">
            <div>
              <label className="block font-medium text-slate-400 mb-1">
                Hình thức sửa chữa
              </label>
              <select
                value={cServiceType}
                onChange={(e) => setCServiceType(e.target.value as JobLocationType)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-semibold"
              >
                <option value="shop">Tại cửa hàng (Quy trình chuẩn)</option>
                <option value="onsite">Sửa tận nơi → Tự động vào Sửa chữa nhanh</option>
              </select>
            </div>
            <div className="flex items-end text-[11px] text-slate-400">
              {cServiceType === 'onsite' ? (
                <span className="text-amber-300">
                  🛵 Phiếu tận nơi sẽ vào mục Sửa chữa nhanh. Khi lấy máy về tiệm, bấm &quot;Nhận máy về&quot; để chuyển sang Quy trình sửa chữa.
                </span>
              ) : (
                <span>🔧 Phiếu tại tiệm sẽ đi thẳng vào Quy trình sửa chữa 6 bước + Chờ linh kiện.</span>
              )}
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-400 mb-1">
              Chọn nhanh khách thân thiết / thợ / khách cũ (tuỳ chọn)
            </label>
            <select
              value=""
              onChange={(e) => {
                const picked = state.customers.find((c) => c.id === e.target.value);
                if (picked) {
                  setCName(picked.name);
                  setCPhone(picked.phone);
                }
              }}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
            >
              <option value="">— Nhập khách mới hoặc chọn khách có sẵn —</option>
              {state.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.phone})
                  {c.tier === 'technician'
                    ? ' [Thợ quen]'
                    : c.tier === 'vip'
                    ? ' [VIP Thân thiết]'
                    : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-400 mb-1">Tên khách hàng *</label>
              <input
                type="text"
                required
                value={cName}
                onChange={(e) => setCName(e.target.value)}
                placeholder="Nguyễn Văn A"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Số điện thoại</label>
              <input
                type="text"
                value={cPhone}
                onChange={(e) => setCPhone(e.target.value)}
                placeholder="0918 xxx xxx"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-sky-400">
              Chọn nhanh dòng máy hay sửa (Không cần gõ tay):
            </div>
            <div className="flex flex-wrap gap-1.5">
              {REPAIR_DEVICE_QUICK_PICKS.map((devLabel) => (
                <button
                  key={devLabel}
                  type="button"
                  onClick={() => setCDevice(devLabel)}
                  className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    cDevice === devLabel
                      ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                      : 'border-slate-300 dark:border-slate-700 text-slate-300 hover:border-sky-500'
                  }`}
                >
                  {devLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-400 mb-1">Tên thiết bị *</label>
              <input
                type="text"
                required
                value={cDevice}
                onChange={(e) => setCDevice(e.target.value)}
                placeholder="ASUS A510U / Dell 7420..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Màu sắc</label>
              <input
                type="text"
                value={cColor}
                onChange={(e) => setCColor(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">IMEI / Serial Number</label>
              <input
                type="text"
                value={cImei}
                onChange={(e) => setCImei(e.target.value)}
                placeholder="SN / Service Tag"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block font-medium text-slate-400">
                Chọn nhanh lỗi &amp; hạng mục sửa (Tự điền báo giá):
              </label>
              {cIssue && (
                <button
                  type="button"
                  onClick={() => {
                    setCIssue('');
                    setCQuote(0);
                  }}
                  className="text-[11px] text-slate-400 hover:text-rose-400"
                >
                  Xoá lỗi đã chọn
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {REPAIR_ISSUE_QUICK_PICKS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setCIssue((prev) =>
                      prev.trim()
                        ? prev.includes(item.issue)
                          ? prev
                          : `${prev} + ${item.issue}`
                        : item.issue
                    );
                    setCQuote((prev) => prev + item.suggestedQuote);
                  }}
                  className="rounded-lg border border-sky-500/35 bg-sky-500/10 px-2.5 py-1 text-[11px] font-medium text-sky-300 hover:bg-sky-500/20"
                >
                  + {item.label} ({formatVnd(item.suggestedQuote)})
                </button>
              ))}
            </div>
            <input
              type="text"
              required
              value={cIssue}
              onChange={(e) => setCIssue(e.target.value)}
              placeholder="Hoặc nhập thêm mô tả lỗi chi tiết..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-400 mb-1">Phân công KTV</label>
              <select
                value={cTech}
                onChange={(e) => setCTech(e.target.value)}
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
              <label className="block font-medium text-slate-400 mb-1">Báo giá dự kiến (đ)</label>
              <input
                type="number"
                min={0}
                step={50000}
                value={cQuote}
                onChange={(e) => setCQuote(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Ngày hẹn trả</label>
              <input
                type="date"
                value={cPromised}
                onChange={(e) => setCPromised(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              />
            </div>
          </div>

          {cServiceType === 'onsite' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-sky-500/35 bg-sky-500/5 p-3">
              <div>
                <label className="block font-medium text-slate-400 mb-1">
                  Địa chỉ khách hàng tận nơi
                </label>
                <input
                  type="text"
                  value={cAddress}
                  onChange={(e) => setCAddress(e.target.value)}
                  placeholder="VD: 123 Nguyễn An Ninh, Dĩ An..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium text-slate-400">Link Google Maps</label>
                  {cAddress.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        const gen = sanitizeMapUrl(undefined, cAddress);
                        if (gen) setCMapUrl(gen);
                      }}
                      className="text-[11px] font-semibold text-amber-400 hover:underline"
                    >
                      Tạo link từ địa chỉ
                    </button>
                  )}
                </div>
                <input
                  type="url"
                  value={cMapUrl}
                  onChange={(e) => setCMapUrl(e.target.value)}
                  placeholder="https://maps.app.goo.gl/..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                />
              </div>
            </div>
          )}

          <div className="space-y-2">
            <label className="block font-medium text-slate-400">
              Tình trạng máy khi nhận (Ngoại quan / Vỏ / Màn hình)
            </label>
            <input
              type="text"
              value={cCondition}
              onChange={(e) => setCCondition(e.target.value)}
              placeholder="VD: Trầy nhẹ mặt A, thiếu 2 ốc đáy, màn hình nguyên..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
            />
            <div className="flex flex-wrap gap-1.5">
              {DEVICE_CONDITION_PICKS.map((pick) => (
                <button
                  key={pick}
                  type="button"
                  onClick={() =>
                    setCCondition((prev) =>
                      prev.trim() ? `${prev.trim()}, ${pick}` : pick
                    )
                  }
                  className="rounded-md border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 px-2 py-0.5 text-[11px] hover:border-amber-400"
                >
                  + {pick}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-medium text-slate-400 flex items-center gap-1.5">
                <Camera className="h-3.5 w-3.5 text-amber-400" />
                <span>Hình ảnh máy khi tiếp nhận ({cImages.length}/6 ảnh)</span>
              </label>
              <label className="cursor-pointer rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20">
                <span>+ Chọn / Chụp ảnh</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={async (e) => {
                    const input = e.currentTarget;
                    const files = Array.from(e.target.files || []).slice(
                      0,
                      Math.max(0, 6 - cImages.length)
                    );
                    try {
                      const compressed = await Promise.all(files.map((file) => compressImageFile(file)));
                      const savedImages = await uploadDeviceImagesToDrive(compressed, {
                        url: state.settings.googleDriveAppsScriptUrl,
                        apiKey: state.settings.googleDriveAppsScriptApiKey,
                      });
                      if (savedImages.length > 0) {
                        setCImages((prev) => [...prev, ...savedImages].slice(0, 6));
                      }
                    } catch (error) {
                      notify(
                        error instanceof Error ? error.message : 'Không thể xử lý ảnh đã chọn',
                        'error'
                      );
                    } finally {
                      input.value = '';
                    }
                  }}
                />
              </label>
            </div>
            {cImages.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {cImages.map((src, idx) => (
                  <div
                    key={idx}
                    className="relative group rounded-lg overflow-hidden border border-slate-700 aspect-square bg-slate-900"
                  >
                    <img
                      src={src}
                      alt={`Ảnh máy ${idx + 1}`}
                      onClick={() => setPreviewImageUrl(src)}
                      className="w-full h-full object-cover cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setCImages((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="absolute top-1 right-1 rounded-full bg-rose-600/90 p-0.5 text-white opacity-90 hover:opacity-100"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block font-medium text-slate-400 mb-1">Ghi chú ngoại quan / phụ kiện kèm theo</label>
            <textarea
              rows={2}
              value={cNotes}
              onChange={(e) => setCNotes(e.target.value)}
              placeholder="Kèm sạc zin, máy trầy nhẹ góc trái, không mật khẩu..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setCreateOpen(false);
                onCloseExternalCreate?.();
              }}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium"
            >
              Huỷ
            </button>
            <button
              type="submit"
              className="rounded-lg bg-amber-500 px-5 py-2 font-semibold text-slate-950 hover:bg-amber-400"
            >
              Tạo phiếu &amp; Xem biên nhận
            </button>
          </div>
        </form>
      </Modal>

      {/* Ticket Full Processing Modal */}
      <Modal
        open={!!selectedTicket}
        onClose={() => setSelectedTicketId(null)}
        title={selectedTicket ? `Xử lý phiếu ${selectedTicket.code}` : ''}
        subtitle={
          selectedTicket
            ? `${selectedTicket.deviceName} · Khách: ${selectedTicket.customerName} (${selectedTicket.customerPhone})`
            : undefined
        }
        maxWidth="4xl"
      >
        {selectedTicket && (
          <div className="space-y-5 text-xs">
            {/* Onsite Pickup Transfer Banner */}
            {selectedTicket.serviceType === 'onsite' && selectedTicket.repairMode === 'quick' && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/45 bg-emerald-500/10 p-3.5">
                <div className="space-y-0.5">
                  <div className="font-bold text-emerald-300 flex items-center gap-1.5">
                    <MapPin className="h-4 w-4" />
                    <span>Khách sửa tận nơi (Đang ở mục Sửa chữa nhanh)</span>
                  </div>
                  <div className="text-[11px] text-slate-300">
                    {selectedTicket.customerAddress || 'Chưa ghi địa chỉ cụ thể'}
                    {isSafeHttpUrl(selectedTicket.mapUrl) && (
                      <a
                        href={selectedTicket.mapUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ml-2 inline-flex items-center gap-1 text-sky-400 font-semibold hover:underline"
                      >
                        <span>Mở Google Maps</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleTransferToWorkflow(selectedTicket)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-500"
                >
                  <PackageCheck className="h-4 w-4" />
                  <span>Nhận máy về (Chuyển Quy trình sửa chữa)</span>
                </button>
              </div>
            )}

            {/* Step switcher */}
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {STEP_DEFINITIONS.map((s) => {
                const active = selectedTicket.step === s.step && !selectedTicket.waitingForParts;
                return (
                  <button
                    key={s.step}
                    type="button"
                    onClick={() => advanceRepairStep(selectedTicket.id, s.step)}
                    className={`rounded-lg border p-2 text-left transition-colors ${
                      active
                        ? 'border-amber-500 bg-amber-500/20 text-amber-300 font-semibold'
                        : 'border-slate-200 dark:border-slate-800 text-slate-400 hover:border-slate-600'
                    }`}
                  >
                    <div className="text-[10px]">BƯỚC {s.step}</div>
                    <div className="truncate">{s.title.replace(/^\d+\.\s*/, '')}</div>
                  </button>
                );
              })}
            </div>

            {/* Waiting for Parts Control */}
            {selectedTicket.outcome === 'active' && (
              <div
                className={`rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3 ${
                  selectedTicket.waitingForParts
                    ? 'border-amber-500/60 bg-amber-500/15'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Hourglass className="h-4 w-4 text-amber-400 shrink-0" />
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {selectedTicket.waitingForParts
                        ? `Đang ở trạng thái: CHỜ LINH KIỆN${
                            selectedTicket.waitingPartName
                              ? ` (${selectedTicket.waitingPartName})`
                              : ''
                          }`
                        : 'Khâu Chờ linh kiện (Tạm giữ máy đợi đặt hàng/linh kiện về)'}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Mọi thay đổi trạng thái đều tự động báo ngay về Bot Telegram theo thời gian thực
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial justify-end">
                  <input
                    type="text"
                    value={waitingPartInput}
                    onChange={(e) => setWaitingPartInput(e.target.value)}
                    placeholder="Tên linh kiện đang chờ (VD: Màn hình 15.6 FHD)..."
                    className="min-w-[210px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5"
                  />
                  {selectedTicket.waitingForParts ? (
                    <button
                      type="button"
                      onClick={() => setRepairWaitingParts(selectedTicket.id, false)}
                      className="rounded-lg bg-emerald-600 px-3.5 py-1.5 font-semibold text-white hover:bg-emerald-500 whitespace-nowrap"
                    >
                      Đã có linh kiện → Tiếp tục sửa
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setRepairWaitingParts(selectedTicket.id, true, waitingPartInput)
                      }
                      className="rounded-lg bg-amber-500 px-3.5 py-1.5 font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap"
                    >
                      Chuyển sang Chờ linh kiện
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Diagnosis, Tech & Quote */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50 dark:bg-[#0e1523]">
              <div>
                <label className="block font-medium text-slate-400 mb-1">KTV phụ trách</label>
                <select
                  value={selectedTicket.technician}
                  onChange={(e) =>
                    updateRepairTicket(selectedTicket.id, { technician: e.target.value })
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
                <label className="block font-medium text-slate-400 mb-1">Báo giá khách (đ)</label>
                <input
                  type="number"
                  min={0}
                  step={50000}
                  value={selectedTicket.quotedPrice}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    updateRepairTicket(selectedTicket.id, { quotedPrice: val });
                    setHandoverPaid(val);
                  }}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-400 mb-1">Ghi chú kỹ thuật</label>
                <input
                  type="text"
                  value={selectedTicket.notes}
                  onChange={(e) =>
                    updateRepairTicket(selectedTicket.id, { notes: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                />
              </div>
              <div className="sm:col-span-2 space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-slate-400">
                    Tình trạng &amp; Hình ảnh máy khi nhận ({selectedTicket.deviceImages?.length || 0}/6)
                  </span>
                  <label className="cursor-pointer rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20">
                    <span>+ Thêm ảnh máy</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={async (e) => {
                        const input = e.currentTarget;
                        const existing = selectedTicket.deviceImages || [];
                        const files = Array.from(e.target.files || []).slice(
                          0,
                          Math.max(0, 6 - existing.length)
                        );
                        try {
                          const compressed = await Promise.all(files.map((file) => compressImageFile(file)));
                          const savedImages = await uploadDeviceImagesToDrive(compressed, {
                            url: state.settings.googleDriveAppsScriptUrl,
                            apiKey: state.settings.googleDriveAppsScriptApiKey,
                          });
                          if (savedImages.length > 0) {
                            updateRepairTicket(selectedTicket.id, {
                              deviceImages: [...existing, ...savedImages].slice(0, 6),
                            });
                          }
                        } catch (error) {
                          notify(
                            error instanceof Error ? error.message : 'Không thể xử lý ảnh đã chọn',
                            'error'
                          );
                        } finally {
                          input.value = '';
                        }
                      }}
                    />
                  </label>
                </div>
                <input
                  type="text"
                  value={selectedTicket.deviceCondition || ''}
                  onChange={(e) =>
                    updateRepairTicket(selectedTicket.id, {
                      deviceCondition: e.target.value,
                    })
                  }
                  placeholder="Tình trạng ngoại quan máy khi tiếp nhận..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                />
                {selectedTicket.deviceImages && selectedTicket.deviceImages.length > 0 && (
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                    {selectedTicket.deviceImages.map((src, idx) => (
                      <div
                        key={idx}
                        className="relative rounded-lg overflow-hidden border border-slate-700 aspect-square bg-slate-900"
                      >
                        <img
                          src={src}
                          alt={`Ảnh tiếp nhận ${idx + 1}`}
                          onClick={() => setPreviewImageUrl(src)}
                          className="w-full h-full object-cover cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next = (selectedTicket.deviceImages || []).filter(
                              (_, i) => i !== idx
                            );
                            updateRepairTicket(selectedTicket.id, { deviceImages: next });
                          }}
                          className="absolute top-1 right-1 rounded-full bg-rose-600/90 p-0.5 text-white"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Spare parts attached */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-semibold text-slate-900 dark:text-white">
                  Linh kiện xuất thay thế cho phiếu này
                </h4>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setShowCustomPartForm((v) => !v)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      showCustomPartForm
                        ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                        : 'border-sky-500/40 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20'
                    }`}
                  >
                    {showCustomPartForm ? 'Đóng nhập linh kiện khác' : '+ Thêm linh kiện khác (ngoài kho)'}
                  </button>
                  <span className="font-mono text-amber-400 tabular-nums">
                    Tổng vốn LK:{' '}
                    {formatVnd(
                      selectedTicket.partsUsed.reduce((s, p) => s + p.unitCost * p.qty, 0)
                    )}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <select
                  value={attachPartId}
                  onChange={(e) => setAttachPartId(e.target.value)}
                  className="flex-1 min-w-[200px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                >
                  {state.parts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} — {p.name} (Tồn: {p.qty} · Vốn: {formatVnd(p.costPrice)})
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
                  onClick={() => attachPartToRepair(selectedTicket.id, attachPartId, attachQty)}
                  className="rounded-lg bg-amber-500 px-3.5 py-2 font-semibold text-slate-950 hover:bg-amber-400"
                >
                  + Xuất từ kho
                </button>
              </div>

              {showCustomPartForm && (
                <div className="rounded-xl border border-sky-500/35 bg-slate-50 dark:bg-[#0e1523] p-3.5 space-y-3">
                  <div className="font-semibold text-sky-400">
                    Thêm linh kiện khác phát sinh trong quá trình sửa chữa
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {REPAIR_ISSUE_QUICK_PICKS.filter((p) => p.partName).map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setCustomPartName(preset.partName || preset.label);
                          setCustomPartCost(preset.partCost || 0);
                          setCustomPartIcon(preset.icon);
                        }}
                        className="rounded-md border border-amber-500/35 bg-amber-500/10 px-2 py-1 text-[11px] text-amber-300 hover:bg-amber-500/20"
                      >
                        {preset.partName} ({formatVnd(preset.partCost || 0)})
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Tên linh kiện / vật tư *
                      </label>
                      <input
                        type="text"
                        value={customPartName}
                        onChange={(e) => setCustomPartName(e.target.value)}
                        placeholder="VD: Cáp màn hình eDP 30P, IC nguồn BQ24780..."
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Số lượng</label>
                      <input
                        type="number"
                        min={1}
                        value={customPartQty}
                        onChange={(e) => setCustomPartQty(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono tabular-nums"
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
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono tabular-nums"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1.5">
                      Chọn biểu tượng (Icon) cho linh kiện này
                    </label>
                    <PartIconPicker value={customPartIcon} onChange={setCustomPartIcon} />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <label className="inline-flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={customPartSaveCatalog}
                        onChange={(e) => setCustomPartSaveCatalog(e.target.checked)}
                        className="accent-amber-500"
                      />
                      <span>Lưu linh kiện này vào Danh mục Kho linh kiện để dùng lại sau</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        if (!customPartName.trim()) {
                          notify('Vui lòng nhập tên linh kiện', 'error');
                          return;
                        }
                        attachCustomPartToRepair(selectedTicket.id, {
                          name: customPartName,
                          qty: customPartQty,
                          unitCost: customPartCost,
                          icon: customPartIcon,
                          saveToCatalog: customPartSaveCatalog,
                        });
                        setCustomPartName('');
                        setCustomPartQty(1);
                        setCustomPartCost(0);
                        setShowCustomPartForm(false);
                      }}
                      className="rounded-lg bg-sky-500 px-4 py-2 font-semibold text-slate-950 hover:bg-sky-400"
                    >
                      Thêm vào phiếu sửa
                    </button>
                  </div>
                </div>
              )}

              {selectedTicket.partsUsed.length > 0 && (
                <div className="space-y-1.5">
                  {selectedTicket.partsUsed.map((pu, idx) => (
                    <div
                      key={`${pu.partId}-${idx}`}
                      className="flex items-center justify-between rounded-lg bg-slate-100 dark:bg-slate-900 px-3 py-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <PartIconBadge icon={pu.icon} size="sm" />
                        <span className="truncate">
                          <strong className="font-mono text-amber-400">{pu.sku}</strong> · {pu.name} x{' '}
                          {pu.qty}
                          {pu.isCustom && (
                            <span className="ml-1.5 text-[10px] text-sky-400">(Ngoài kho)</span>
                          )}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono tabular-nums">
                          {formatVnd(pu.unitCost * pu.qty)}
                        </span>
                        <button
                          type="button"
                          onClick={() => removePartFromRepair(selectedTicket.id, idx)}
                          className="text-slate-400 hover:text-rose-400"
                          title="Xoá / Hoàn trả linh kiện"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Step 4: 11-point QC Checklist */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-semibold flex items-center gap-2">
                  <ClipboardCheck className="h-4 w-4 text-emerald-400" />
                  <span>
                    Bước 4: Kiểm tra QC 11 tiêu chí (
                    {Object.values(selectedTicket.qcChecklist).filter(Boolean).length}/11)
                  </span>
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    const all = QC_CRITERIA.reduce<Record<string, boolean>>((acc, c) => {
                      acc[c.key] = true;
                      return acc;
                    }, {});
                    updateRepairTicket(selectedTicket.id, { qcChecklist: all });
                    notify('Đã đánh dấu đạt cả 11 tiêu chí QC');
                  }}
                  className="text-[11px] font-semibold text-emerald-400 hover:underline"
                >
                  Đánh dấu đạt tất cả
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                {QC_CRITERIA.map((c) => {
                  const checked = !!selectedTicket.qcChecklist[c.key];
                  return (
                    <label
                      key={c.key}
                      className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 cursor-pointer transition-colors ${
                        checked
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                          : 'border-slate-200 dark:border-slate-800 text-slate-400'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          updateRepairTicket(selectedTicket.id, {
                            qcChecklist: {
                              ...selectedTicket.qcChecklist,
                              [c.key]: e.target.checked,
                            },
                          })
                        }
                        className="accent-emerald-500"
                      />
                      <span>{c.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Step 5 & 6 Actions */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/15 p-4 space-y-3">
                <h4 className="font-semibold text-emerald-400 flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4" />
                  <span>Bước 5 &amp; 6: Bàn giao, Bảo hành &amp; CSKH</span>
                </h4>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Số tiền thu (đ)</label>
                    <input
                      type="number"
                      min={0}
                      step={50000}
                      value={handoverPaid}
                      onChange={(e) => setHandoverPaid(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Bảo hành (tháng)</label>
                    <select
                      value={handoverWarranty}
                      onChange={(e) => setHandoverWarranty(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                    >
                      <option value={0}>Không bảo hành</option>
                      <option value={1}>1 tháng</option>
                      <option value={3}>3 tháng</option>
                      <option value={6}>6 tháng</option>
                      <option value={12}>12 tháng</option>
                    </select>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => completeRepairHandover(selectedTicket.id, handoverPaid, handoverWarranty)}
                    className="flex-1 rounded-lg bg-emerald-600 px-3 py-2 font-semibold text-white hover:bg-emerald-500"
                  >
                    Xác nhận bàn giao &amp; Thu tiền
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      updateRepairTicket(selectedTicket.id, {
                        cskhCalled: !selectedTicket.cskhCalled,
                      });
                      notify('Đã cập nhật trạng thái gọi CSKH');
                    }}
                    className="rounded-lg border border-emerald-500/40 px-3 py-2 font-medium text-emerald-300 hover:bg-emerald-500/15"
                  >
                    {selectedTicket.cskhCalled ? 'Đã gọi CSKH ✓' : 'Đánh dấu đã CSKH'}
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <h4 className="font-semibold text-rose-400">Trả máy không sửa / Huỷ sửa</h4>
                <input
                  type="text"
                  value={unrepairedReason}
                  onChange={(e) => setUnrepairedReason(e.target.value)}
                  placeholder="Lý do trả máy (VD: Khách không đồng ý giá, main chết CPU...)"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                />
                <div className="flex flex-wrap justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      markRepairReturnedUnrepaired(selectedTicket.id, unrepairedReason);
                      setSelectedTicketId(null);
                    }}
                    className="rounded-lg border border-rose-500/40 px-3 py-2 font-medium text-rose-400 hover:bg-rose-500/15"
                  >
                    Trả máy không sửa
                  </button>
                  {selectedTicket.outcome === 'completed' && !selectedTicket.isWarrantyClaim && (
                    <button
                      type="button"
                      onClick={() => {
                        setWarrantySourceTicket(selectedTicket);
                        setWarrantyFaultNote('');
                        setWarrantyResolutionInput('free_warranty');
                        setWarrantyExtraQuote(0);
                        setSelectedTicketId(null);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/50 bg-amber-500/15 px-3 py-2 font-semibold text-amber-300 hover:bg-amber-500/25"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Nhận BH lỗi lại</span>
                    </button>
                  )}
                  {selectedTicket.outcome === 'active' && (
                    <button
                      type="button"
                      onClick={() => {
                        const cust = state.customers.find(
                          (c) => c.id === selectedTicket.customerId
                        );
                        postServiceJobToChat({
                          title: selectedTicket.issue,
                          deviceName: selectedTicket.deviceName,
                          issue: selectedTicket.issue,
                          rewardAmount: selectedTicket.quotedPrice,
                          priority: selectedTicket.isWarrantyClaim ? 'Gấp' : 'Bình thường',
                          customerAddress: cust?.address || undefined,
                          linkedTicketCode: selectedTicket.code,
                          note: `Phiếu sửa ${selectedTicket.code} — Khách: ${selectedTicket.customerName}`,
                        });
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/50 bg-amber-500/15 px-3 py-2 font-semibold text-amber-300 hover:bg-amber-500/25"
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      <span>Gửi kèo lên Chat</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedTicket;
                      setSelectedTicketId(null);
                      setQrTicket(target);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-2 font-semibold text-sky-300 hover:bg-sky-500/20"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    <span>Mã QR tra cứu</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPrintVoucherKind('repair-intake');
                      setPrintTicket(selectedTicket);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 px-3 py-2 font-medium"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>Phiếu nhận (In / Excel)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPrintVoucherKind('warranty');
                      setPrintTicket(selectedTicket);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 font-semibold text-emerald-300 hover:bg-emerald-500/20"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>Phiếu BH (In / Excel)</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Quick Warranty Re-intake Modal */}
      <Modal
        open={!!warrantySourceTicket}
        onClose={() => setWarrantySourceTicket(null)}
        title={
          warrantySourceTicket
            ? `Nhận bảo hành lỗi lại — ${warrantySourceTicket.code}`
            : ''
        }
        subtitle={
          warrantySourceTicket
            ? `${warrantySourceTicket.deviceName} · Khách: ${warrantySourceTicket.customerName} (${warrantySourceTicket.customerPhone})`
            : undefined
        }
        maxWidth="lg"
      >
        {warrantySourceTicket && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!warrantyFaultNote.trim()) {
                notify('Vui lòng mô tả lỗi phát sinh lại', 'error');
                return;
              }
              const claim = createWarrantyClaimTicket({
                sourceTicketId: warrantySourceTicket.id,
                parentTicketCode: warrantySourceTicket.code,
                customerId: warrantySourceTicket.customerId,
                customerName: warrantySourceTicket.customerName,
                customerPhone: warrantySourceTicket.customerPhone,
                deviceName: warrantySourceTicket.deviceName,
                color: warrantySourceTicket.color,
                imeiOrSn: warrantySourceTicket.imeiOrSn,
                newIssue: warrantyFaultNote,
                technician: warrantySourceTicket.technician,
                warrantyResolution: warrantyResolutionInput,
                quotedPrice: warrantyExtraQuote,
              });
              setWarrantySourceTicket(null);
              setPrintTicket(claim);
            }}
            className="space-y-3.5 text-xs"
          >
            <div>
              <label className="block font-medium text-slate-400 mb-1">
                Mô tả lỗi tái phát / khách mang quay lại *
              </label>
              <input
                type="text"
                required
                value={warrantyFaultNote}
                onChange={(e) => setWarrantyFaultNote(e.target.value)}
                placeholder="VD: Màn hình chớp lại, bản lề bung nhẹ, không sạc được..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-400 mb-1">Hướng xử lý</label>
                <select
                  value={warrantyResolutionInput}
                  onChange={(e) =>
                    setWarrantyResolutionInput(
                      e.target.value as NonNullable<RepairTicket['warrantyResolution']>
                    )
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                >
                  <option value="free_warranty">Bảo hành miễn phí (Lỗi cũ)</option>
                  <option value="part_replaced">Đổi mới linh kiện BH</option>
                  <option value="paid_new_fault">Lỗi mới phát sinh (Tính phí)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-400 mb-1">Phí phát sinh (đ)</label>
                <input
                  type="number"
                  min={0}
                  step={50000}
                  disabled={warrantyResolutionInput !== 'paid_new_fault'}
                  value={warrantyResolutionInput === 'paid_new_fault' ? warrantyExtraQuote : 0}
                  onChange={(e) => setWarrantyExtraQuote(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono disabled:opacity-50"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setWarrantySourceTicket(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium"
              >
                Huỷ
              </button>
              <button
                type="submit"
                className="rounded-lg bg-amber-500 px-4 py-2 font-semibold text-slate-950 hover:bg-amber-400"
              >
                Tạo phiếu bảo hành &amp; In biên nhận
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Public Ticket Lookup Modal */}
      <Modal
        open={publicLookupOpen}
        onClose={() => setPublicLookupOpen(false)}
        title="Tra cứu tiến độ sửa chữa công khai"
        subtitle="Nhập mã phiếu (VD: SC-261204-001), SĐT hoặc IMEI/SN để kiểm tra tiến độ"
        maxWidth="lg"
      >
        <div className="space-y-4 text-xs">
          <input
            type="text"
            value={lookupQuery}
            onChange={(e) => setLookupQuery(e.target.value)}
            placeholder="Nhập mã phiếu SC-..., số điện thoại hoặc số Serial..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm font-mono focus:border-amber-500 focus:outline-none"
          />
          <div className="space-y-2.5 max-h-[360px] overflow-y-auto">
            {!lookupQuery.trim() ? (
              <p className="text-center text-slate-400 py-6">
                Thử nhập: <span className="font-mono text-amber-400">SC-261128-007</span> hoặc{' '}
                <span className="font-mono text-amber-400">0918715595</span>
              </p>
            ) : lookupResults.length === 0 ? (
              <p className="text-center text-slate-400 py-6">Không tìm thấy phiếu nào khớp.</p>
            ) : (
              lookupResults.map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2"
                >
                  <div className="flex justify-between items-center">
                    <span className="font-mono font-bold text-amber-400">{r.code}</span>
                    {statusBadge(r)}
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {r.deviceName} · {r.issue}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Khách: {r.customerName} · Báo giá: {formatVnd(r.quotedPrice)}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>

      {/* Customer Repair History Modal */}
      <Modal
        open={!!historyPhone}
        onClose={() => setHistoryPhone(null)}
        title="Lịch sử sửa chữa theo khách hàng"
        subtitle={historyPhone ? `SĐT: ${historyPhone}` : undefined}
        maxWidth="xl"
      >
        {historyPhone && (
          <div className="space-y-2.5 text-xs">
            {state.repairs
              .filter((r) => r.customerPhone === historyPhone)
              .map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 p-3"
                >
                  <div>
                    <div className="font-mono font-bold text-amber-400">
                      {r.code} · {r.deviceName}
                    </div>
                    <div className="text-slate-400 mt-0.5">{r.issue}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono font-semibold text-emerald-400">
                      {formatVnd(r.quotedPrice)}
                    </div>
                    <div className="text-[11px] text-slate-400">{formatDate(r.createdAt)}</div>
                  </div>
                </div>
              ))}
          </div>
        )}
      </Modal>

      {/* Print & Excel Export Voucher Modal */}
      <VoucherPrintModal
        open={!!printTicket}
        onClose={() => setPrintTicket(null)}
        voucherKind={printVoucherKind}
        ticket={printTicket}
      />

      <TicketQrModal
        ticket={qrTicket}
        onClose={() => setQrTicket(null)}
        onPreviewCustomerPage={(t) => onPreviewCustomerQr?.(t)}
      />

      <Modal
        open={!!previewImageUrl}
        onClose={() => setPreviewImageUrl(null)}
        title="Ảnh tình trạng máy"
        maxWidth="2xl"
      >
        {previewImageUrl && (
          <div className="flex justify-center bg-slate-950 rounded-xl p-2">
            <img
              src={previewImageUrl}
              alt="Ảnh máy phóng to"
              className="max-h-[75vh] w-auto rounded-lg object-contain"
            />
          </div>
        )}
      </Modal>
    </div>
  );
};
