import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  UserCheck,
  Users,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Plus,
  MessageSquare,
  RotateCcw,
  Trash2,
  TimerReset,
  Shield,
  Coins,
  Send,
  Bot,
  Save,
  MapPin,
  Store,
  Coffee,
  RefreshCw,
  Calendar,
  CalendarRange,
  Check,
  Edit3,
  Unplug,
  ExternalLink,
  KeyRound,
  CalendarCheck,
  LogIn,
  LogOut,
  FileSpreadsheet,
} from 'lucide-react';
import {
  AttendanceRecord,
  JobLocationType,
  NavTab,
  StaffMember,
  StaffWorkStatus,
} from '../../types/erp';
import { getLocalTodayKey, useErpStore } from '../../store/useErpStore';
import { useAuthStore } from '../../store/useAuthStore';
import { authFetch } from '../../utils/authSession';
import { hasPermission } from '../../utils/permissions';
import { StaffAccountsPermissionsTab } from './StaffAccountsPermissionsTab';
import { MonthlySalaryCalendarSection } from './MonthlySalaryCalendarSection';
import { formatDateTime, formatVnd } from '../../utils/format';
import {
  exportAttendanceMonthlyXlsx,
  MonthlyAttendanceExportRow,
} from '../../utils/voucherExport';
import { formatCountdownMs } from './TeamChatView';
import {
  buildDailyTelegramReport,
  buildMonthlyTelegramReport,
  buildRealtimeTelegramReport,
  formatJobLocationLabel,
  formatWorkStatusLabel,
  getEffectiveJobCommission,
} from '../../utils/telegramReports';
import {
  TELEGRAM_BOT_COMMANDS,
  buildFullCompanyTelegramReport,
  renderAuthorizedTelegramCommand,
} from '../../utils/companyTelegramReports';
import { isSafeHttpUrl } from '../../utils/urlSafety';
import {
  formatIdleDuration,
  getStaffIdleMinutes,
  isCompanyLunchBreakActive,
} from '../../utils/dispatchAndSchedule';
import { Modal } from '../common/Modal';

interface StaffManagementViewProps {
  onNavigate: (tab: NavTab) => void;
}

type StaffTab = 'status' | 'attendance' | 'commission' | 'telegram' | 'accounts';

interface TelegramServerStatus {
  connected: boolean;
  hasToken?: boolean;
  source: 'env' | 'runtime' | 'none';
  chatId: string;
  botUsername: string;
  botName: string;
  maskedToken: string;
  pollingEnabled?: boolean;
  commandsRegistered?: boolean;
  commandsCount?: number;
  hasSyncedSnapshot?: boolean;
  lastSnapshotAt?: string;
  lastCommandAt?: string;
  lastCommandSummary?: string;
  lastPollingError?: string;
  connectionError?: string;
  webhookError?: string;
  webhookPendingUpdates?: number;
  lastWebhookUpdateAt?: string;
}

interface DetectedChat {
  id: string;
  title: string;
  type: string;
}

function getTodayDateInput(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getCurrentMonthInput(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${yyyy}-${mm}`;
}

export const StaffManagementView: React.FC<StaffManagementViewProps> = ({
  onNavigate,
}) => {
  const {
    state,
    activeActor,
    addStaff,
    updateStaff,
    deleteStaff,
    setStaffWorkStatus,
    setStaffIdleMinutes,
    autoAssignOpenJobs,
    completeChatJob,
    releaseOrReopenChatJob,
    extendChatJobDeadline,
    updateJobCommission,
    checkInStaffAttendance,
    checkOutStaffAttendance,
    updateAttendanceRecord,
    sendTelegramReport,
    updateSettings,
    notify,
  } = useErpStore();
  const { currentUser } = useAuthStore();
  const canManageAccounts = hasPermission(currentUser, 'action:manage_staff_accounts');
  const canManageCommissions = hasPermission(currentUser, 'action:manage_commissions');

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [activeTab, setActiveTab] = useState<StaffTab>('status');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [workStatusFilter, setWorkStatusFilter] = useState<'ALL' | StaffWorkStatus>('ALL');
  const [addOpen, setAddOpen] = useState(false);

  // Attendance & Working Hours State
  const [attendanceMonth, setAttendanceMonth] = useState<string>(getCurrentMonthInput());
  const [shiftStartInput, setShiftStartInput] = useState<string>(
    state.settings.workShiftStart || '08:00'
  );
  const [shiftEndInput, setShiftEndInput] = useState<string>(
    state.settings.workShiftEnd || '17:30'
  );
  const [requireCheckInInput, setRequireCheckInInput] = useState<boolean>(
    state.settings.requireCheckInForJobs !== false
  );
  const [editingAttendance, setEditingAttendance] = useState<AttendanceRecord | null>(null);
  const [editAttNote, setEditAttNote] = useState('');
  const [editAttHours, setEditAttHours] = useState(8);
  const [editAttOvertime, setEditAttOvertime] = useState(0);
  const [editAttLateMin, setEditAttLateMin] = useState(0);

  // Quick note edits per staff card
  const [statusNotesDraft, setStatusNotesDraft] = useState<Record<string, string>>({});

  // New staff form
  const [stName, setStName] = useState('');
  const [stRole, setStRole] = useState<StaffMember['role']>('Kỹ thuật viên');
  const [stPhone, setStPhone] = useState('');
  const [stSpec, setStSpec] = useState('');
  const [stWorkStatus, setStWorkStatus] = useState<StaffWorkStatus>('idle');

  // Commission configuration & inline manual edit state
  const [commMode, setCommMode] = useState<'fixed_vnd' | 'percent'>(
    state.settings.commissionMode || 'fixed_vnd'
  );
  const [fixedShopComm, setFixedShopComm] = useState<number>(
    state.settings.fixedShopCommission ?? 50000
  );
  const [fixedOnsiteComm, setFixedOnsiteComm] = useState<number>(
    state.settings.fixedOnsiteCommission ?? 100000
  );
  const [commPercent, setCommPercent] = useState<number>(
    state.settings.commissionPercent ?? 30
  );
  const [commStaffFilter, setCommStaffFilter] = useState<string>('ALL');
  const [commLocationFilter, setCommLocationFilter] = useState<'ALL' | JobLocationType>('ALL');
  const [commStatusFilter, setCommStatusFilter] = useState<'ALL' | 'completed' | 'claimed' | 'open'>('ALL');
  const [commMonthFilter, setCommMonthFilter] = useState<string>(getCurrentMonthInput());
  const [manualCommDrafts, setManualCommDrafts] = useState<Record<string, string>>({});
  const [manualNoteDrafts, setManualNoteDrafts] = useState<Record<string, string>>({});

  // Telegram Bot State
  const [tgStatus, setTgStatus] = useState<TelegramServerStatus>({
    connected: false,
    hasToken: false,
    source: 'none',
    chatId: state.settings.telegramChatId || '',
    botUsername: '',
    botName: '',
    maskedToken: '',
  });
  const [tgTokenInput, setTgTokenInput] = useState('');
  const [tgChatIdInput, setTgChatIdInput] = useState(
    state.settings.telegramChatId || ''
  );
  const [tgBusy, setTgBusy] = useState(false);
  const [detectedChats, setDetectedChats] = useState<DetectedChat[]>([]);
  const [selectedBotCmd, setSelectedBotCmd] = useState<string>('tongquan');
  const [botCmdQuery, setBotCmdQuery] = useState<string>('');
  const [dailyReportDate, setDailyReportDate] = useState<string>(getTodayDateInput());
  const [monthlyReportMonth, setMonthlyReportMonth] = useState<string>(
    getCurrentMonthInput()
  );

  // Auto-dispatch & Company Lunch Break Settings
  const [autoAssignEnabled, setAutoAssignEnabled] = useState<boolean>(
    state.settings.autoAssignEnabled !== false
  );
  const [autoAssignMinutes, setAutoAssignMinutes] = useState<number>(
    state.settings.autoAssignIdleMinutes ?? 15
  );
  const [autoAssignAllRoles, setAutoAssignAllRoles] = useState<boolean>(
    Boolean(state.settings.autoAssignIncludeAllRoles)
  );
  const [lunchEnabled, setLunchEnabled] = useState<boolean>(
    state.settings.lunchBreakEnabled !== false
  );
  const [lunchStart, setLunchStart] = useState<string>(
    state.settings.lunchBreakStart || '12:00'
  );
  const [lunchEnd, setLunchEnd] = useState<string>(
    state.settings.lunchBreakEnd || '13:30'
  );
  const [lunchNote, setLunchNote] = useState<string>(
    state.settings.lunchBreakNote || 'Nghỉ trưa toàn công ty — Tạm ngưng tự động chia kèo'
  );

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const refreshTelegramStatus = useCallback(async () => {
    try {
      const res = await authFetch('/api/telegram/status');
      if (!res.ok) return;
      const data = (await res.json()) as TelegramServerStatus;
      setTgStatus(data);
      if (data.chatId && !state.settings.telegramChatId) {
        setTgChatIdInput(data.chatId);
      }
    } catch {
      // ignore offline status check
    }
  }, [state.settings.telegramChatId]);

  useEffect(() => {
    void refreshTelegramStatus();
  }, [refreshTelegramStatus]);

  const jobMessages = useMemo(
    () => state.chatMessages.filter((m) => m.type === 'job' && m.job),
    [state.chatMessages]
  );

  const claimedJobMessages = jobMessages.filter((m) => m.job?.status === 'claimed');
  const overdueJobMessages = claimedJobMessages.filter(
    (m) => m.job?.deadlineAt && new Date(m.job.deadlineAt).getTime() <= nowMs
  );
  const completedJobMessages = jobMessages.filter((m) => m.job?.status === 'completed');
  const openJobMessages = jobMessages.filter((m) => m.job?.status === 'open');

  const activeStaff = useMemo(() => state.staff.filter((s) => s.active), [state.staff]);
  const idleStaffCount = activeStaff.filter(
    (s) => (s.workStatus || 'idle') === 'idle'
  ).length;
  const shopStaffCount = activeStaff.filter((s) => s.workStatus === 'shop_job').length;
  const onsiteStaffCount = activeStaff.filter((s) => s.workStatus === 'onsite_job').length;

  const staffMap = useMemo(() => {
    const map = new Map<string, StaffMember>();
    for (const s of state.staff) map.set(s.name, s);
    return map;
  }, [state.staff]);

  const lunchStatus = useMemo(
    () => isCompanyLunchBreakActive(state.settings, new Date(nowMs)),
    [state.settings, nowMs]
  );

  const idleThresholdMin = Math.max(1, state.settings.autoAssignIdleMinutes ?? 15);
  const eligibleIdleStaffCount = useMemo(() => {
    return activeStaff.filter((s) => {
      if ((s.workStatus || 'idle') !== 'idle') return false;
      if (!state.settings.autoAssignIncludeAllRoles && s.role !== 'Kỹ thuật viên') {
        return false;
      }
      return getStaffIdleMinutes(s, nowMs) >= idleThresholdMin;
    }).length;
  }, [activeStaff, state.settings.autoAssignIncludeAllRoles, nowMs, idleThresholdMin]);

  const currentMonthKey = getCurrentMonthInput();
  const monthCompletedCommission = useMemo(() => {
    let total = 0;
    let count = 0;
    for (const m of completedJobMessages) {
      const j = m.job!;
      const iso = j.completedAt || j.claimedAt || m.createdAt;
      const d = new Date(iso);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (key === currentMonthKey) {
        total += getEffectiveJobCommission(
          j,
          state.settings,
          j.claimedBy ? staffMap.get(j.claimedBy) : undefined
        ).amount;
        count += 1;
      }
    }
    return { total, count };
  }, [completedJobMessages, currentMonthKey, staffMap, state.settings]);

  const filteredStaff = useMemo(() => {
    return state.staff.filter((s) => {
      if (roleFilter !== 'ALL' && s.role !== roleFilter) return false;
      const st: StaffWorkStatus = s.workStatus || 'idle';
      if (workStatusFilter !== 'ALL' && st !== workStatusFilter) return false;
      return true;
    });
  }, [state.staff, roleFilter, workStatusFilter]);

  // Filtered jobs for Commission Tab
  const filteredCommissionJobs = useMemo(() => {
    return jobMessages.filter((m) => {
      const j = m.job!;
      if (commStaffFilter !== 'ALL' && (j.claimedBy || 'Chưa nhận') !== commStaffFilter) {
        return false;
      }
      const loc: JobLocationType = j.locationType || 'shop';
      if (commLocationFilter !== 'ALL' && loc !== commLocationFilter) return false;
      if (commStatusFilter !== 'ALL' && j.status !== commStatusFilter) return false;
      if (commMonthFilter) {
        const refIso = j.completedAt || j.claimedAt || m.createdAt;
        const d = new Date(refIso);
        const mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        if (mk !== commMonthFilter) return false;
      }
      return true;
    });
  }, [jobMessages, commStaffFilter, commLocationFilter, commStatusFilter, commMonthFilter]);

  const staffCommissionSummary = useMemo(() => {
    return state.staff.map((s) => {
      const myJobs = jobMessages
        .map((m) => ({ msg: m, job: m.job! }))
        .filter(({ msg, job }) => {
          if (job.claimedBy !== s.name || job.status !== 'completed') return false;
          if (!commMonthFilter) return true;
          const d = new Date(job.completedAt || job.claimedAt || msg.createdAt);
          const mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
          return mk === commMonthFilter;
        });

      let shopCount = 0;
      let onsiteCount = 0;
      let rewardTotal = 0;
      let fixedCount = 0;
      let manualCount = 0;
      let totalCommission = 0;

      for (const { job } of myJobs) {
        if ((job.locationType || 'shop') === 'onsite') onsiteCount += 1;
        else shopCount += 1;
        rewardTotal += job.rewardAmount;
        const eff = getEffectiveJobCommission(job, state.settings, s);
        totalCommission += eff.amount;
        if (eff.isManual) manualCount += 1;
        else fixedCount += 1;
      }

      return {
        staff: s,
        totalJobs: myJobs.length,
        shopCount,
        onsiteCount,
        rewardTotal,
        fixedCount,
        manualCount,
        totalCommission,
      };
    });
  }, [state.staff, jobMessages, commMonthFilter, state.settings]);

  // Telegram live previews
  const realtimePreview = useMemo(
    () => buildRealtimeTelegramReport(state),
    [state]
  );
  const fullCompanyPreview = useMemo(
    () => buildFullCompanyTelegramReport(state),
    [state]
  );
  const dailyPreview = useMemo(
    () => buildDailyTelegramReport(state, dailyReportDate),
    [state, dailyReportDate]
  );
  const monthlyPreview = useMemo(
    () => buildMonthlyTelegramReport(state, monthlyReportMonth),
    [state, monthlyReportMonth]
  );

  const selectedCmdPreview = useMemo(() => {
    const fullCmd =
      selectedBotCmd === 'tracuu' && botCmdQuery.trim()
        ? `/tracuu ${botCmdQuery.trim()}`
        : `/${selectedBotCmd}`;
    return renderAuthorizedTelegramCommand(
      fullCmd,
      state,
      tgChatIdInput.trim() || tgStatus.chatId
    );
  }, [
    botCmdQuery,
    selectedBotCmd,
    state,
    tgChatIdInput,
    tgStatus.chatId,
  ]);

  const handleToggleBotPolling = async (enabled: boolean) => {
    setTgBusy(true);
    try {
      const res = await authFetch('/api/telegram/polling', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled }),
      });
      if (res.ok) {
        setTgStatus((prev) => ({ ...prev, pollingEnabled: enabled }));
        notify(
          enabled
            ? 'Đã bật lắng nghe câu lệnh trực tiếp trên Bot Telegram'
            : 'Đã tạm dừng lắng nghe câu lệnh Telegram',
          'info'
        );
      }
    } catch {
      notify('Không thể cập nhật trạng thái lắng nghe Telegram', 'error');
    } finally {
      setTgBusy(false);
    }
  };

  const handleAddStaff = (e: React.FormEvent) => {
    e.preventDefault();
    if (!stName.trim()) return;
    addStaff({
      name: stName.trim(),
      role: stRole,
      phone: stPhone.trim(),
      active: true,
      specialty: stSpec.trim() || 'Đa năng',
      workStatus: stWorkStatus,
      workStatusNote:
        stWorkStatus === 'idle' ? 'Sẵn sàng nhận kèo' : formatWorkStatusLabel(stWorkStatus),
      workStatusUpdatedAt: new Date().toISOString(),
    });
    setStName('');
    setStPhone('');
    setStSpec('');
    setStWorkStatus('idle');
    setAddOpen(false);
  };

  const handleSaveCommissionSettings = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings({
      commissionMode: commMode,
      fixedShopCommission: Math.max(0, Math.round(fixedShopComm)),
      fixedOnsiteCommission: Math.max(0, Math.round(fixedOnsiteComm)),
      commissionPercent: Math.max(0, Math.min(100, Math.round(commPercent))),
    });
  };

  const handleConnectTelegram = async (e: React.FormEvent) => {
    e.preventDefault();
    setTgBusy(true);
    try {
      const res = await authFetch('/api/telegram/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          botToken: tgTokenInput.trim() || undefined,
          chatId: tgChatIdInput.trim() || undefined,
        }),
      });
      const data = (await res.json()) as TelegramServerStatus & {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        notify(data.error || 'Không kết nối được Bot Telegram', 'error');
        return;
      }
      setTgStatus(data);
      setTgTokenInput('');
      await refreshTelegramStatus();
      if (tgChatIdInput.trim() || data.chatId) {
        updateSettings({
          telegramChatId: (tgChatIdInput.trim() || data.chatId).trim(),
          telegramRealtimeEnabled:
            state.settings.telegramChatId ? state.settings.telegramRealtimeEnabled : true,
        });
      }
      notify(
        data.botUsername
          ? `Đã kết nối Bot @${data.botUsername} & đồng bộ menu lệnh`
          : 'Đã kết nối Bot Telegram thành công'
      );
    } catch {
      notify('Lỗi kết nối tới server Telegram', 'error');
    } finally {
      setTgBusy(false);
    }
  };

  const handleDetectTelegramChats = async () => {
    setTgBusy(true);
    try {
      const res = await authFetch('/api/telegram/detect-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          botToken: tgTokenInput.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        chats?: DetectedChat[];
      };
      if (!res.ok || !data.ok) {
        notify(data.error || 'Không lấy được danh sách chat', 'error');
        return;
      }
      const list = data.chats || [];
      setDetectedChats(list);
      if (list.length === 0) {
        notify(
          'Chưa thấy tin nhắn mới. Hãy nhắn /start vào bot Telegram rồi bấm dò lại!',
          'info'
        );
      } else {
        if (!tgChatIdInput.trim()) {
          setTgChatIdInput(list[0].id);
        }
        notify(`Tìm thấy ${list.length} Chat ID gần nhất`);
      }
    } catch {
      notify('Lỗi khi dò Chat ID từ Telegram', 'error');
    } finally {
      setTgBusy(false);
    }
  };

  const handleDisconnectTelegram = async () => {
    setTgBusy(true);
    try {
      await authFetch('/api/telegram/disconnect', { method: 'POST' });
      setTgTokenInput('');
      setDetectedChats([]);
      await refreshTelegramStatus();
      notify('Đã ngắt kết nối Bot Telegram khỏi phiên làm việc', 'info');
    } finally {
      setTgBusy(false);
    }
  };

  const statusPillStyle = (st: StaffWorkStatus) => {
    if (st === 'onsite_job') {
      return 'border-amber-500/50 bg-amber-500/15 text-amber-300';
    }
    if (st === 'shop_job') {
      return 'border-sky-500/50 bg-sky-500/15 text-sky-300';
    }
    return 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300';
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <UserCheck className="h-5 w-5 text-emerald-400" />
            <span>Quản lý Nhân viên, Hoa hồng &amp; Telegram</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Theo dõi trạng thái rảnh tay / kèo tại tiệm / kèo ngoài, tính hoa hồng cố định &amp; nhập tay từng kèo, kết nối bot Telegram báo cáo realtime, ngày và tháng
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('telegram')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-300 hover:bg-sky-500/20 whitespace-nowrap shrink-0"
          >
            <Bot className="h-3.5 w-3.5" />
            <span>
              {tgStatus.connected
                ? `Telegram: @${tgStatus.botUsername || 'Đã kết nối'}`
                : 'Kết nối Telegram'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('team-chat')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131c2b] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-amber-500 whitespace-nowrap shrink-0"
          >
            <MessageSquare className="h-3.5 w-3.5 text-amber-400" />
            <span>Mở Kênh Chat ({openJobMessages.length} kèo chờ)</span>
          </button>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Thêm nhân viên</span>
          </button>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="rounded-xl border border-emerald-500/35 bg-white dark:bg-[#111927] p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Coffee className="h-4 w-4 text-emerald-400" />
            <span>Nhân viên đang rảnh tay</span>
          </div>
          <div className="mt-2.5 text-2xl font-bold tabular-nums text-emerald-400">
            {idleStaffCount} / {activeStaff.length}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Đang đăng nhập: <strong className="text-amber-400">{activeActor}</strong>
          </div>
        </div>

        <div className="rounded-xl border border-sky-500/35 bg-white dark:bg-[#111927] p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <MapPin className="h-4 w-4 text-sky-400" />
            <span>Đang chạy kèo (Tiệm / Ngoài)</span>
          </div>
          <div className="mt-2.5 text-2xl font-bold tabular-nums">
            <span className="text-sky-400">{shopStaffCount}</span>
            <span className="text-slate-500 mx-1.5 text-base font-normal">/</span>
            <span className="text-amber-400">{onsiteStaffCount}</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {shopStaffCount} kèo tại tiệm · {onsiteStaffCount} kèo ngoài
          </div>
        </div>

        <div className="rounded-xl border border-rose-500/35 bg-white dark:bg-[#111927] p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Clock className="h-4 w-4 text-rose-400" />
            <span>Kèo giới hạn 1 tiếng</span>
          </div>
          <div className="mt-2.5 text-2xl font-bold tabular-nums">
            {claimedJobMessages.length}{' '}
            <span className="text-sm font-semibold text-rose-400">
              ({overdueJobMessages.length} quá hạn)
            </span>
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {openJobMessages.length} kèo đang chờ nhận trên kênh chat
          </div>
        </div>

        <div className="rounded-xl border border-amber-500/35 bg-white dark:bg-[#111927] p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Coins className="h-4 w-4 text-amber-400" />
            <span>Hoa hồng kèo tháng này</span>
          </div>
          <div className="mt-2.5 text-2xl font-bold tabular-nums text-amber-400">
            {formatVnd(monthCompletedCommission.total)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
            Từ {monthCompletedCommission.count} kèo hoàn thành (cố định + sửa tay)
          </div>
        </div>
      </div>

      {/* Section Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('status')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'status'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>Trạng thái NV &amp; Giám sát Kèo 1h</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('attendance')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'attendance'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <CalendarCheck className="h-3.5 w-3.5" />
            <span>Chấm công &amp; Bảng tháng</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('commission')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'commission'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Coins className="h-3.5 w-3.5" />
            <span>Hoa hồng từng kèo (Cố định &amp; Nhập tay)</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('telegram')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'telegram'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Bot className="h-3.5 w-3.5" />
            <span>Bot Telegram (Realtime · Ngày · Tháng)</span>
          </button>
          {canManageAccounts && (
            <button
              type="button"
              onClick={() => setActiveTab('accounts')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'accounts'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>Tài khoản &amp; Phân quyền</span>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() =>
            void sendTelegramReport({
              type: 'realtime',
              title: 'Báo cáo trạng thái nhân viên Realtime',
              text: realtimePreview,
            })
          }
          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-400 hover:bg-emerald-500/20 whitespace-nowrap shrink-0"
        >
          <Send className="h-3.5 w-3.5" />
          <span>Gửi Trạng thái Realtime lên Telegram</span>
        </button>
      </div>

      {/* TAB 1: LIVE WORK STATUS & 1-HOUR JOBS SUPERVISION */}
      {activeTab === 'status' && (
        <div className="space-y-5">
          {/* Auto-Dispatch (>15m idle) & Manual Company Lunch Break Panel */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Auto-Dispatch Card */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <TimerReset className="h-4 w-4 text-emerald-400" />
                    <span>Tự động chia kèo (Rảnh tay &gt; {idleThresholdMin} phút)</span>
                  </h2>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Kèo mới hoặc kèo chờ trên chat tự chia cho nhân viên đang rảnh tay lâu nhất đủ ngưỡng phút quy định
                  </p>
                </div>
                <span
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                    lunchStatus.active
                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                      : state.settings.autoAssignEnabled !== false
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                      : 'border-slate-500/40 bg-slate-500/15 text-slate-400'
                  }`}
                >
                  {lunchStatus.active
                    ? 'Tạm dừng (Nghỉ trưa)'
                    : state.settings.autoAssignEnabled !== false
                    ? 'Đang bật tự động'
                    : 'Đang tắt'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] px-3 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoAssignEnabled}
                    onChange={(e) => setAutoAssignEnabled(e.target.checked)}
                    className="accent-amber-500"
                  />
                  <span className="font-medium">Bật tự động chia kèo</span>
                </label>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Ngưỡng rảnh tối thiểu (phút)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={240}
                    value={autoAssignMinutes}
                    onChange={(e) => setAutoAssignMinutes(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] px-3 py-1.5 font-mono tabular-nums"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoAssignAllRoles}
                  onChange={(e) => setAutoAssignAllRoles(e.target.checked)}
                  className="accent-amber-500"
                />
                <span>Áp dụng cho tất cả nhân viên trực (bỏ chọn = chỉ Kỹ thuật viên)</span>
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <span className="text-[11px] text-slate-400 tabular-nums">
                  Đủ điều kiện ngay: <strong className="text-emerald-400">{eligibleIdleStaffCount}</strong> NV · Kèo chờ:{' '}
                  <strong className="text-amber-400">{openJobMessages.length}</strong>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void autoAssignOpenJobs(false)}
                    className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 font-semibold text-emerald-300 hover:bg-emerald-500/25 whitespace-nowrap"
                  >
                    Chia kèo ngay
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateSettings({
                        autoAssignEnabled,
                        autoAssignIdleMinutes: Math.max(1, Math.round(autoAssignMinutes || 15)),
                        autoAssignIncludeAllRoles: autoAssignAllRoles,
                      })
                    }
                    className="rounded-lg bg-amber-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap"
                  >
                    Lưu chia kèo
                  </button>
                </div>
              </div>
            </div>

            {/* Company Lunch Break Card */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Coffee className="h-4 w-4 text-amber-400" />
                    <span>Thời gian Nghỉ trưa tự tạo tay (Cả Cty Off)</span>
                  </h2>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Cả công ty tạm nghỉ theo khung giờ đặt tay hoặc bấm bật/tắt nghỉ trưa khẩn cấp ngay lập tức
                  </p>
                </div>
                <span
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                    lunchStatus.active
                      ? 'border-amber-500/50 bg-amber-500/20 text-amber-300'
                      : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                  }`}
                >
                  {lunchStatus.active ? 'Cả Cty đang Off' : 'Đang làm việc'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 items-end">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Bắt đầu nghỉ</label>
                  <input
                    type="time"
                    value={lunchStart}
                    onChange={(e) => setLunchStart(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] px-2.5 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Giờ làm lại</label>
                  <input
                    type="time"
                    value={lunchEnd}
                    onChange={(e) => setLunchEnd(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] px-2.5 py-1.5 font-mono"
                  />
                </div>
                <label className="col-span-2 sm:col-span-1 flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] px-2.5 py-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={lunchEnabled}
                    onChange={(e) => setLunchEnabled(e.target.checked)}
                    className="accent-amber-500"
                  />
                  <span className="font-medium whitespace-nowrap">Theo khung giờ</span>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-400">Mẫu nhanh:</span>
                {[
                  { s: '11:30', e: '13:00' },
                  { s: '12:00', e: '13:30' },
                  { s: '12:00', e: '14:00' },
                ].map((slot) => (
                  <button
                    key={`${slot.s}-${slot.e}`}
                    type="button"
                    onClick={() => {
                      setLunchStart(slot.s);
                      setLunchEnd(slot.e);
                    }}
                    className="rounded border border-slate-300 dark:border-slate-700 px-2 py-0.5 text-[10px] font-mono hover:border-amber-500"
                  >
                    {slot.s} – {slot.e}
                  </button>
                ))}
              </div>

              <input
                type="text"
                value={lunchNote}
                onChange={(e) => setLunchNote(e.target.value)}
                placeholder="Thông báo khi cả công ty nghỉ trưa..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] px-3 py-1.5 text-[11px]"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() =>
                    updateSettings({
                      lunchBreakManualOff: !state.settings.lunchBreakManualOff,
                    })
                  }
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-semibold whitespace-nowrap ${
                    state.settings.lunchBreakManualOff
                      ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                      : 'border-amber-500/50 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                  }`}
                >
                  <Coffee className="h-3.5 w-3.5" />
                  <span>
                    {state.settings.lunchBreakManualOff
                      ? 'Kết thúc Nghỉ trưa (Mở lại Cty)'
                      : 'Bật Cả Cty Off ngay'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    updateSettings({
                      lunchBreakEnabled: lunchEnabled,
                      lunchBreakStart: lunchStart,
                      lunchBreakEnd: lunchEnd,
                      lunchBreakNote: lunchNote.trim(),
                    })
                  }
                  className="rounded-lg bg-amber-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap"
                >
                  Lưu giờ nghỉ trưa
                </button>
              </div>
            </div>
          </div>

          {/* Staff Live Status Directory */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Bảng Trạng thái Nhân sự cho Sếp ({filteredStaff.length} nhân sự)
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Tự động đồng bộ khi nhận/xong kèo từ chat hoặc bấm chuyển nhanh giữa Rảnh tay, Kèo tại tiệm và Kèo ngoài
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {[
                  { id: 'ALL' as const, label: `Tất cả (${state.staff.length})` },
                  {
                    id: 'idle' as const,
                    label: `Rảnh tay (${idleStaffCount})`,
                  },
                  {
                    id: 'shop_job' as const,
                    label: `Kèo tại tiệm (${shopStaffCount})`,
                  },
                  {
                    id: 'onsite_job' as const,
                    label: `Kèo ngoài (${onsiteStaffCount})`,
                  },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setWorkStatusFilter(f.id)}
                    className={`rounded-lg px-2.5 py-1.5 font-medium transition-colors whitespace-nowrap shrink-0 ${
                      workStatusFilter === f.id
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 text-xs">
              {['ALL', 'Kỹ thuật viên', 'Bán hàng', 'Thủ kho', 'Quản trị hệ thống'].map(
                (r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRoleFilter(r)}
                    className={`rounded-md px-2.5 py-1 font-medium transition-colors whitespace-nowrap shrink-0 ${
                      roleFilter === r
                        ? 'bg-slate-800 dark:bg-slate-700 text-white'
                        : 'text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {r === 'ALL' ? 'Tất cả vai trò' : r}
                  </button>
                )
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredStaff.map((s) => {
                const st: StaffWorkStatus = s.workStatus || 'idle';
                const myActiveJobs = claimedJobMessages.filter(
                  (m) => m.job?.claimedBy === s.name
                );
                const myCompletedJobs = completedJobMessages.filter(
                  (m) => m.job?.claimedBy === s.name
                );
                const myMonthComm = myCompletedJobs.reduce((sum, m) => {
                  const j = m.job!;
                  const d = new Date(j.completedAt || j.claimedAt || m.createdAt);
                  const mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
                    2,
                    '0'
                  )}`;
                  if (mk !== currentMonthKey) return sum;
                  return sum + getEffectiveJobCommission(j, state.settings, s).amount;
                }, 0);
                const isCurrentActor = activeActor === s.name;
                const noteValue =
                  statusNotesDraft[s.id] !== undefined
                    ? statusNotesDraft[s.id]
                    : s.workStatusNote || '';

                return (
                  <div
                    key={s.id}
                    className={`rounded-xl border p-4 space-y-3 text-xs ${
                      isCurrentActor
                        ? 'border-amber-500/60 bg-amber-500/5'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0e1523]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                          {s.role === 'Quản trị hệ thống' && (
                            <Shield className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                          )}
                          <span>{s.name}</span>
                          {isCurrentActor && (
                            <span className="text-[11px] font-semibold text-amber-400">
                              · Đang thao tác
                            </span>
                          )}
                        </div>
                        <div className="text-slate-400 mt-0.5">
                          <span className="text-amber-400 font-medium">{s.role}</span> ·{' '}
                          {s.specialty} ·{' '}
                          <span className="font-mono">{s.phone || '—'}</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => updateStaff(s.id, { active: !s.active })}
                        className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold shrink-0 whitespace-nowrap ${
                          s.active
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                            : 'border-slate-500/40 bg-slate-500/15 text-slate-400'
                        }`}
                      >
                        {s.active ? 'Đang trực ca' : 'Tạm nghỉ'}
                      </button>
                    </div>

                    {/* 3-State Availability Selector for Boss */}
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                        <span>Trạng thái hiện tại:</span>
                        <div className="flex items-center gap-1.5">
                          {lunchStatus.active ? (
                            <span className="rounded border border-amber-500/50 bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-300">
                              Nghỉ trưa (Cty Off)
                            </span>
                          ) : (
                            <span
                              className={`rounded border px-2 py-0.5 font-semibold ${statusPillStyle(
                                st
                              )}`}
                            >
                              {formatWorkStatusLabel(st)}
                            </span>
                          )}
                        </div>
                      </div>

                      {!lunchStatus.active && st === 'idle' && s.active && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px]">
                          {(() => {
                            const idleMin = getStaffIdleMinutes(s, nowMs);
                            const ready = idleMin >= idleThresholdMin;
                            return (
                              <>
                                <span className={ready ? 'text-emerald-300 font-semibold' : 'text-slate-300'}>
                                  Rảnh tay: <strong className="font-mono">{formatIdleDuration(idleMin)}</strong>{' '}
                                  {ready
                                    ? `(Đủ điều kiện nhận kèo tự động ≥ ${idleThresholdMin}p)`
                                    : `(Còn ${Math.max(1, idleThresholdMin - idleMin)}p đạt ngưỡng)`}
                                </span>
                                {!ready && (
                                  <button
                                    type="button"
                                    onClick={() => setStaffIdleMinutes(s.id, idleThresholdMin)}
                                    className="rounded border border-emerald-500/40 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 hover:bg-emerald-500/20"
                                  >
                                    Đặt rảnh {idleThresholdMin}p+
                                  </button>
                                )}
                              </>
                            );
                          })()}
                        </div>
                      )}

                      <div className="grid grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setStaffWorkStatus(s.id, 'idle')}
                          className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                            st === 'idle'
                              ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                              : 'border-slate-200 dark:border-slate-800 text-slate-400 hover:border-emerald-500/40'
                          }`}
                        >
                          <Coffee className="h-3 w-3 shrink-0" />
                          <span>Rảnh tay</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setStaffWorkStatus(s.id, 'shop_job')}
                          className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                            st === 'shop_job'
                              ? 'border-sky-500 bg-sky-500/20 text-sky-300'
                              : 'border-slate-200 dark:border-slate-800 text-slate-400 hover:border-sky-500/40'
                          }`}
                        >
                          <Store className="h-3 w-3 shrink-0" />
                          <span>Kèo tại tiệm</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setStaffWorkStatus(s.id, 'onsite_job')}
                          className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                            st === 'onsite_job'
                              ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                              : 'border-slate-200 dark:border-slate-800 text-slate-400 hover:border-amber-500/40'
                          }`}
                        >
                          <MapPin className="h-3 w-3 shrink-0" />
                          <span>Kèo ngoài</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={noteValue}
                          onChange={(e) =>
                            setStatusNotesDraft((prev) => ({
                              ...prev,
                              [s.id]: e.target.value,
                            }))
                          }
                          placeholder="Ghi chú việc đang làm / địa điểm kèo ngoài..."
                          className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] px-2.5 py-1.5 text-[11px] focus:border-amber-500 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setStaffWorkStatus(s.id, st, noteValue)}
                          title="Lưu ghi chú trạng thái"
                          className="rounded-lg border border-slate-300 dark:border-slate-700 p-1.5 text-slate-400 hover:border-amber-500 hover:text-amber-400"
                        >
                          <Save className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-2.5 text-center">
                      <div>
                        <div className="text-[10px] text-slate-400">Kèo đang giữ</div>
                        <div className="font-mono font-bold text-sky-400 tabular-nums mt-0.5">
                          {myActiveJobs.length}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-400">Kèo hoàn thành</div>
                        <div className="font-mono font-bold text-emerald-400 tabular-nums mt-0.5">
                          {myCompletedJobs.length}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-400">Hoa hồng tháng</div>
                        <div className="font-mono font-bold text-amber-400 tabular-nums mt-0.5">
                          {formatVnd(myMonthComm)}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      {canManageAccounts ? (
                        <button
                          type="button"
                          onClick={() => setActiveTab('accounts')}
                          className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-medium hover:border-amber-500 whitespace-nowrap"
                        >
                          Tài khoản &amp; Phân quyền
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          {isCurrentActor ? 'Tài khoản của bạn' : s.specialty}
                        </span>
                      )}

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setCommStaffFilter(s.name);
                            setActiveTab('commission');
                          }}
                          className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 font-semibold text-amber-300 hover:bg-amber-500/20 whitespace-nowrap"
                        >
                          Xem hoa hồng
                        </button>
                        {s.role !== 'Quản trị hệ thống' && !isCurrentActor && (
                          <button
                            type="button"
                            onClick={() => deleteStaff(s.id)}
                            title="Xoá nhân viên"
                            className="rounded-lg border border-slate-300 dark:border-slate-700 p-1.5 text-slate-400 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Live 1-Hour Active Jobs Supervision Table */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Clock className="h-4 w-4 text-amber-400" />
                <span>
                  Giám sát kèo nhân viên đã nhận — Giới hạn 1 tiếng ({claimedJobMessages.length})
                </span>
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Khi quá 60 phút chưa xong, quản trị viên có thể thu hồi kèo về kênh chat hoặc gia hạn thêm thời gian
              </p>
            </div>

            {claimedJobMessages.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-800 py-8 text-center text-xs text-slate-400">
                Hiện không có kèo dịch vụ nào đang chạy đồng hồ 1 tiếng.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-400 bg-slate-50/70 dark:bg-[#0e1523]">
                      <th className="py-2.5 px-3">MÃ KÈO</th>
                      <th className="py-2.5 px-3">NỘI DUNG &amp; LOẠI KÈO</th>
                      <th className="py-2.5 px-3">NHÂN VIÊN</th>
                      <th className="py-2.5 px-3">THỜI GIAN CÒN LẠI (1H)</th>
                      <th className="py-2.5 px-3 text-right">HOA HỒNG DỰ KIẾN</th>
                      <th className="py-2.5 px-3 text-right">QUẢN TRỊ XỬ LÝ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                    {claimedJobMessages.map((m) => {
                      const job = m.job!;
                      const deadlineMs = job.deadlineAt
                        ? new Date(job.deadlineAt).getTime()
                        : 0;
                      const remainingMs = deadlineMs - nowMs;
                      const overdue = remainingMs <= 0;
                      const pct = Math.max(
                        0,
                        Math.min(100, Math.round((remainingMs / (60 * 60 * 1000)) * 100))
                      );
                      const eff = getEffectiveJobCommission(
                        job,
                        state.settings,
                        job.claimedBy ? staffMap.get(job.claimedBy) : undefined
                      );

                      return (
                        <tr
                          key={m.id}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/35"
                        >
                          <td className="py-3 px-3 font-mono font-bold text-amber-400">
                            {job.code}
                            {job.linkedTicketCode && (
                              <div className="text-[10px] text-sky-400 font-normal">
                                {job.linkedTicketCode}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {job.title}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {job.deviceName} ·{' '}
                              <span
                                className={
                                  job.locationType === 'onsite'
                                    ? 'text-amber-400 font-medium'
                                    : 'text-sky-400 font-medium'
                                }
                              >
                                {formatJobLocationLabel(job.locationType)}
                              </span>
                            </div>
                            {(job.customerAddress || isSafeHttpUrl(job.mapUrl)) && (
                              <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                                {job.customerAddress && (
                                  <span className="text-slate-300">{job.customerAddress}</span>
                                )}
                                {isSafeHttpUrl(job.mapUrl) && (
                                  <a
                                    href={job.mapUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-sky-400 hover:underline font-medium"
                                  >
                                    <MapPin className="h-3 w-3" />
                                    <span>Xem GG Map</span>
                                    <ExternalLink className="h-3 w-3" />
                                  </a>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 font-semibold text-sky-300">
                            {job.claimedBy}
                          </td>
                          <td className="py-3 px-3 min-w-[180px]">
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span
                                className={`font-mono font-bold tabular-nums ${
                                  overdue
                                    ? 'text-rose-400'
                                    : remainingMs < 15 * 60 * 1000
                                    ? 'text-amber-400'
                                    : 'text-emerald-400'
                                }`}
                              >
                                {overdue
                                  ? 'QUÁ HẠN 1 TIẾNG'
                                  : formatCountdownMs(remainingMs)}
                              </span>
                              <span className="text-[10px] text-slate-400 tabular-nums">
                                {overdue ? '0%' : `${pct}%`}
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  overdue
                                    ? 'bg-rose-500'
                                    : remainingMs < 15 * 60 * 1000
                                    ? 'bg-amber-500'
                                    : 'bg-emerald-500'
                                }`}
                                style={{ width: `${overdue ? 100 : pct}%` }}
                              />
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">
                            <div className="font-semibold text-emerald-400">
                              {formatVnd(eff.amount)}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {eff.isManual ? 'Đã sửa tay' : 'Cố định'}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => completeChatJob(m.id)}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500 whitespace-nowrap"
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                <span>Xong</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => extendChatJobDeadline(m.id, 30)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-medium hover:border-amber-500 whitespace-nowrap"
                              >
                                <TimerReset className="h-3 w-3" />
                                <span>+30p</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  releaseOrReopenChatJob(
                                    m.id,
                                    overdue
                                      ? 'Quá hạn 1 tiếng - Thu hồi về Chat'
                                      : 'Admin thu hồi'
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2 py-1 text-[11px] font-medium text-rose-300 hover:bg-rose-500/15 whitespace-nowrap"
                              >
                                <RotateCcw className="h-3 w-3" />
                                <span>Thu hồi</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: COMMISSION CALCULATION (FIXED + MANUAL OVERRIDE) */}
      {activeTab === 'commission' && (
        <div className="space-y-5">
          <MonthlySalaryCalendarSection
            state={state}
            monthKey={commMonthFilter || getCurrentMonthInput()}
            onMonthChange={(m) => setCommMonthFilter(m)}
            staffFilter={commStaffFilter}
            onStaffChange={(s) => setCommStaffFilter(s)}
          />

          {/* Fixed Commission Rules Card */}
          <form
            onSubmit={handleSaveCommissionSettings}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-4 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Coins className="h-4 w-4 text-amber-400" />
                  <span>Cấu hình Hoa hồng Cố định Mặc định theo Kèo</span>
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Hệ thống tự tính hoa hồng cố định cho mỗi kèo mới, và cho phép sếp sửa nhập tay trực tiếp ở bảng bên dưới
                </p>
              </div>
              {canManageCommissions && (
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap shrink-0"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Lưu mức cố định</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div>
                <label className="block text-slate-400 mb-1">Kiểu tính mặc định</label>
                <select
                  value={commMode}
                  onChange={(e) =>
                    setCommMode(e.target.value as 'fixed_vnd' | 'percent')
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                >
                  <option value="fixed_vnd">Cố định số tiền VNĐ / kèo</option>
                  <option value="percent">Phần trăm (%) theo công kèo</option>
                </select>
              </div>

              {commMode === 'fixed_vnd' ? (
                <>
                  <div>
                    <label className="block text-slate-400 mb-1">
                      Hoa hồng cố định — Kèo tại tiệm (đ)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={10000}
                      value={fixedShopComm}
                      onChange={(e) => setFixedShopComm(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">
                      Hoa hồng cố định — Kèo ngoài (đ)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={10000}
                      value={fixedOnsiteComm}
                      onChange={(e) => setFixedOnsiteComm(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono tabular-nums"
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label className="block text-slate-400 mb-1">
                    Tỷ lệ hoa hồng cố định (% công kèo)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={commPercent}
                    onChange={(e) => setCommPercent(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono tabular-nums"
                  />
                </div>
              )}

              <div>
                <label className="block text-slate-400 mb-1">Tháng thống kê</label>
                <input
                  type="month"
                  value={commMonthFilter}
                  onChange={(e) => setCommMonthFilter(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
                />
              </div>
            </div>
          </form>

          {/* Per-Staff Monthly Commission Summary */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Tổng hợp Hoa hồng theo Nhân viên ({commMonthFilter || 'Tất cả thời gian'})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-400 bg-slate-50/70 dark:bg-[#0e1523]">
                    <th className="py-2.5 px-3">NHÂN VIÊN</th>
                    <th className="py-2.5 px-3 text-right">KÈO TẠI TIỆM</th>
                    <th className="py-2.5 px-3 text-right">KÈO NGOÀI</th>
                    <th className="py-2.5 px-3 text-right">TỔNG KÈO XONG</th>
                    <th className="py-2.5 px-3 text-right">CỐ ĐỊNH / SỬA TAY</th>
                    <th className="py-2.5 px-3 text-right">TỔNG CÔNG KÈO</th>
                    <th className="py-2.5 px-3 text-right">HOA HỒNG THỰC NHẬN</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {staffCommissionSummary.map((row) => (
                    <tr
                      key={row.staff.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/35"
                    >
                      <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">
                        {row.staff.name}{' '}
                        <span className="text-[11px] font-normal text-slate-400">
                          · {row.staff.role}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-sky-400">
                        {row.shopCount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-400">
                        {row.onsiteCount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums">
                        {row.totalJobs}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-400">
                        {row.fixedCount} cố định · {row.manualCount} sửa tay
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatVnd(row.rewardTotal)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-400 tabular-nums">
                        {formatVnd(row.totalCommission)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Per-Job Commission Table with Inline Manual Edit */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Edit3 className="h-4 w-4 text-sky-400" />
                  <span>
                    Bảng Hoa hồng Từng Kèo — Tự tính Cố định &amp; Cho phép Sửa Nhập Tay ({filteredCommissionJobs.length})
                  </span>
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Nhập trực tiếp số tiền hoa hồng mới vào ô &quot;Nhập tay (đ)&quot; rồi bấm Lưu, hoặc bấm &quot;Theo cố định&quot; để khôi phục
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={commStaffFilter}
                  onChange={(e) => setCommStaffFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                >
                  <option value="ALL">Tất cả nhân viên</option>
                  {state.staff.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>

                <select
                  value={commLocationFilter}
                  onChange={(e) =>
                    setCommLocationFilter(e.target.value as 'ALL' | JobLocationType)
                  }
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                >
                  <option value="ALL">Tại tiệm &amp; Kèo ngoài</option>
                  <option value="shop">Kèo tại tiệm</option>
                  <option value="onsite">Kèo ngoài</option>
                </select>

                <select
                  value={commStatusFilter}
                  onChange={(e) =>
                    setCommStatusFilter(
                      e.target.value as 'ALL' | 'completed' | 'claimed' | 'open'
                    )
                  }
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                >
                  <option value="ALL">Mọi trạng thái kèo</option>
                  <option value="completed">Đã hoàn thành</option>
                  <option value="claimed">Đang làm (1h)</option>
                  <option value="open">Chờ nhận</option>
                </select>
              </div>
            </div>

            {filteredCommissionJobs.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-800 py-8 text-center text-xs text-slate-400">
                Không có kèo nào phù hợp bộ lọc trong tháng đã chọn.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-400 bg-slate-50/70 dark:bg-[#0e1523]">
                      <th className="py-2.5 px-3">MÃ KÈO</th>
                      <th className="py-2.5 px-3">NỘI DUNG &amp; LOẠI KÈO</th>
                      <th className="py-2.5 px-3">NHÂN VIÊN</th>
                      <th className="py-2.5 px-3 text-right">CÔNG KÈO</th>
                      <th className="py-2.5 px-3 text-right">MỨC CỐ ĐỊNH</th>
                      <th className="py-2.5 px-3">HOA HỒNG THỰC NHẬN (SỬA TAY)</th>
                      <th className="py-2.5 px-3 text-right">THAO TÁC</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                    {filteredCommissionJobs.map((m) => {
                      const job = m.job!;
                      const holder = job.claimedBy
                        ? staffMap.get(job.claimedBy)
                        : undefined;
                      const eff = getEffectiveJobCommission(
                        job,
                        state.settings,
                        holder
                      );
                      const draftAmt =
                        manualCommDrafts[m.id] !== undefined
                          ? manualCommDrafts[m.id]
                          : String(eff.amount);
                      const draftNote =
                        manualNoteDrafts[m.id] !== undefined
                          ? manualNoteDrafts[m.id]
                          : job.commissionNote || '';

                      return (
                        <tr
                          key={m.id}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/35"
                        >
                          <td className="py-3 px-3 align-top">
                            <div className="font-mono font-bold text-amber-400">
                              {job.code}
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {job.status === 'completed'
                                ? 'Đã xong'
                                : job.status === 'claimed'
                                ? 'Đang làm 1h'
                                : 'Chờ nhận'}
                            </div>
                          </td>
                          <td className="py-3 px-3 align-top max-w-[260px]">
                            <div className="font-semibold text-slate-900 dark:text-white truncate">
                              {job.title}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              <span
                                className={
                                  job.locationType === 'onsite'
                                    ? 'text-amber-400 font-medium'
                                    : 'text-sky-400 font-medium'
                                }
                              >
                                {formatJobLocationLabel(job.locationType)}
                              </span>{' '}
                              · {job.deviceName}
                            </div>
                          </td>
                          <td className="py-3 px-3 align-top">
                            {job.claimedBy ? (
                              <span className="font-semibold text-slate-800 dark:text-slate-100">
                                {job.claimedBy}
                              </span>
                            ) : (
                              <span className="text-slate-400">Chưa có người nhận</span>
                            )}
                          </td>
                          <td className="py-3 px-3 align-top text-right font-mono tabular-nums">
                            {formatVnd(job.rewardAmount)}
                          </td>
                          <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-400">
                            {formatVnd(eff.fixedRef)}
                          </td>
                          <td className="py-3 px-3 align-top min-w-[230px]">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min={0}
                                step={10000}
                                value={draftAmt}
                                onChange={(e) =>
                                  setManualCommDrafts((prev) => ({
                                    ...prev,
                                    [m.id]: e.target.value,
                                  }))
                                }
                                className="w-32 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono font-bold text-emerald-400 tabular-nums focus:border-amber-500 focus:outline-none"
                              />
                              <span
                                className={`text-[10px] font-semibold whitespace-nowrap ${
                                  eff.isManual ? 'text-amber-400' : 'text-sky-400'
                                }`}
                              >
                                {eff.isManual ? 'Sửa tay' : 'Cố định'}
                              </span>
                            </div>
                            <input
                              type="text"
                              value={draftNote}
                              onChange={(e) =>
                                setManualNoteDrafts((prev) => ({
                                  ...prev,
                                  [m.id]: e.target.value,
                                }))
                              }
                              placeholder="Ghi chú lý do chỉnh tay (nếu có)..."
                              className="mt-1.5 w-full rounded border border-slate-200 dark:border-slate-800 bg-transparent px-2 py-1 text-[11px] text-slate-400 focus:border-amber-500 focus:outline-none"
                            />
                          </td>
                          <td className="py-3 px-3 align-top text-right">
                            {canManageCommissions ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const num = Number(draftAmt);
                                    if (Number.isNaN(num) || num < 0) {
                                      notify('Số tiền hoa hồng không hợp lệ', 'error');
                                      return;
                                    }
                                    updateJobCommission(m.id, num, draftNote);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500 whitespace-nowrap"
                                >
                                  <Check className="h-3 w-3" />
                                  <span>Lưu tay</span>
                                </button>
                                {eff.isManual && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      updateJobCommission(m.id, undefined, '');
                                      setManualCommDrafts((prev) => {
                                        const next = { ...prev };
                                        delete next[m.id];
                                        return next;
                                      });
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-1.5 text-[11px] font-medium text-slate-400 hover:border-amber-500 hover:text-amber-300 whitespace-nowrap"
                                  >
                                    <RotateCcw className="h-3 w-3" />
                                    <span>Về cố định</span>
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-500">Chỉ xem</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: TELEGRAM BOT INTEGRATION & REALTIME / DAILY / MONTHLY REPORTS */}
      {activeTab === 'telegram' && (
        <div className="space-y-5">
          {/* Bot Connection & Preferences */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <form
              onSubmit={handleConnectTelegram}
              className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-4 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Bot className="h-4 w-4 text-sky-400" />
                    <span>Kết nối Bot Telegram Báo cáo cho Sếp</span>
                  </h2>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Token được giữ an toàn trên server proxy (/api/telegram/*). Nhắn /start với Bot rồi bấm Tự dò Chat ID để kết nối nhanh.
                  </p>
                </div>

                <span
                  className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold ${
                    tgStatus.connected
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                      : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  }`}
                >
                  {tgStatus.connected
                    ? `Đã kết nối @${tgStatus.botUsername || 'Bot'}`
                    : tgStatus.hasToken
                    ? tgStatus.connectionError
                      ? 'Chưa xác minh được kết nối'
                      : 'Thiếu Chat ID'
                    : 'Chưa kết nối Bot'}
                </span>
              </div>
              {tgStatus.connectionError && (
                <p className="text-[11px] text-rose-400">{tgStatus.connectionError}</p>
              )}
              {tgStatus.webhookError && (
                <p className="text-[11px] text-rose-400">Webhook: {tgStatus.webhookError}</p>
              )}
              {tgStatus.lastPollingError && (
                <p className="text-[11px] text-rose-400">
                  Lỗi phản hồi bot: {tgStatus.lastPollingError}
                </p>
              )}
              {tgStatus.hasToken && (
                <p className="text-[11px] text-slate-400">
                  Webhook nhận update gần nhất:{' '}
                  {tgStatus.lastWebhookUpdateAt
                    ? new Date(tgStatus.lastWebhookUpdateAt).toLocaleString()
                    : 'chưa nhận được'}
                  {' · '}Đang chờ: {tgStatus.webhookPendingUpdates ?? 0}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-400 mb-1">
                    Telegram Bot Token (@BotFather)
                  </label>
                  <input
                    type="password"
                    value={tgTokenInput}
                    onChange={(e) => setTgTokenInput(e.target.value)}
                    placeholder={
                      tgStatus.hasToken
                        ? `Đang dùng token (${tgStatus.maskedToken}) — nhập mới nếu đổi`
                        : '123456789:ABCdefGHIjklMNO...'
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-400 mb-1">
                    Chat ID / Group ID nhận báo cáo
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={tgChatIdInput}
                      onChange={(e) => setTgChatIdInput(e.target.value)}
                      placeholder="VD: 512345678 hoặc -100..."
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono focus:border-amber-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={tgBusy}
                      onClick={handleDetectTelegramChats}
                      className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-2 font-semibold text-sky-300 hover:bg-sky-500/20 whitespace-nowrap shrink-0 disabled:opacity-50"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Dò Chat ID</span>
                    </button>
                  </div>
                </div>
              </div>

              {detectedChats.length > 0 && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-2.5 space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-400">
                    Chọn nhanh Chat ID vừa nhắn với Bot:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {detectedChats.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setTgChatIdInput(c.id)}
                        className={`rounded-md border px-2.5 py-1 text-[11px] font-mono ${
                          tgChatIdInput === c.id
                            ? 'border-amber-500 bg-amber-500/15 text-amber-300 font-semibold'
                            : 'border-slate-300 dark:border-slate-700 text-slate-300 hover:border-sky-500'
                        }`}
                      >
                        {c.title} ({c.id})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Automation toggles */}
              <div className="space-y-2 pt-1 border-t border-slate-200 dark:border-slate-800">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      Tự động báo Telegram theo thời gian thực (Realtime)
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Báo ngay lên Telegram khi nhân viên nhận kèo 1h, được tự động chia kèo, hoàn thành kèo hoặc đổi trạng thái làm việc
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={state.settings.telegramRealtimeEnabled !== false}
                    onChange={(e) =>
                      updateSettings({ telegramRealtimeEnabled: e.target.checked })
                    }
                    className="h-4 w-4 accent-amber-500"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      Bật lắng nghe câu lệnh gõ trực tiếp trên Bot Telegram (/tongquan, /suachua, /kho...)
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Khi Sếp gõ lệnh vào khung chat Bot Telegram, server tự trả về số liệu từng khâu của công ty
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={tgStatus.pollingEnabled !== false}
                    disabled={tgBusy}
                    onChange={(e) => void handleToggleBotPolling(e.target.checked)}
                    className="h-4 w-4 accent-amber-500"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      Kèm bảng chi tiết hoa hồng trong Tổng kết Ngày &amp; Tháng
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Hiển thị số kèo, hoa hồng cố định/nhập tay của từng nhân viên
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={state.settings.telegramIncludeCommission !== false}
                    onChange={(e) =>
                      updateSettings({ telegramIncludeCommission: e.target.checked })
                    }
                    className="h-4 w-4 accent-amber-500"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={tgBusy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Kiểm tra &amp; Lưu kết nối</span>
                </button>
                <button
                  type="button"
                  disabled={tgBusy}
                  onClick={() =>
                    void sendTelegramReport({
                      type: 'test',
                      title: 'Tin nhắn kiểm tra kết nối Bot',
                      text: `✅ Kết nối thành công Bot Telegram với hệ thống ${state.settings.storeName}!\nNgười thao tác: ${activeActor}\nGõ /help để xem tất cả lệnh từng khâu công ty.`,
                      chatIdOverride: tgChatIdInput.trim() || undefined,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 font-semibold text-emerald-400 hover:bg-emerald-500/20 whitespace-nowrap disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Gửi tin Test</span>
                </button>
                {tgStatus.source === 'runtime' && (
                  <button
                    type="button"
                    disabled={tgBusy}
                    onClick={handleDisconnectTelegram}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 px-3 py-2 font-medium text-rose-300 hover:bg-rose-500/15 whitespace-nowrap"
                  >
                    <Unplug className="h-3.5 w-3.5" />
                    <span>Ngắt kết nối</span>
                  </button>
                )}
              </div>
            </form>

            {/* Recent Telegram Delivery History */}
            <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Lịch sử gửi báo cáo Telegram
                </h2>
                <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                  {(state.telegramReports || []).length} bản ghi
                </span>
              </div>

              {!(state.telegramReports && state.telegramReports.length > 0) ? (
                <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-800 py-10 text-center text-slate-400">
                  Chưa có báo cáo Telegram nào được gửi trong phiên này.
                </div>
              ) : (
                <div className="space-y-2 max-h-[290px] overflow-y-auto pr-1">
                  {state.telegramReports.slice(0, 12).map((log) => (
                    <div
                      key={log.id}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-2.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white truncate">
                          {log.title}
                        </span>
                        <span
                          className={`text-[10px] font-semibold shrink-0 ${
                            log.delivered ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {log.delivered ? 'Đã gửi' : 'Chưa gửi'}
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-slate-400">
                        {formatDateTime(log.createdAt)} · Chat: {log.chatId}
                      </div>
                      {log.error && (
                        <div className="text-[11px] text-rose-400">{log.error}</div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* FULL COMPANY STATUS REPORT & BOT SLASH COMMANDS */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* Full Company Status Snapshot Card */}
            <div className="lg:col-span-5 rounded-xl border border-amber-500/40 bg-white dark:bg-[#111927] p-4 flex flex-col justify-between space-y-3 text-xs">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Shield className="h-4 w-4 text-amber-400" />
                    <span>Báo cáo Tình trạng Toàn bộ Công ty</span>
                  </h3>
                  <span className="text-[10px] font-mono text-amber-400">/tongquan</span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Tổng hợp 1 bản báo cáo toàn diện gồm: Nhân sự &amp; Nghỉ trưa, Kèo chat 1h, Sửa chữa 6 bước, Bảo hành, Kho Laptop/PC/Linh kiện và Tài chính hôm nay &amp; tháng.
                </p>
                <pre className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b111b] p-3 text-[11px] font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap max-h-[300px] overflow-y-auto leading-relaxed">
                  {fullCompanyPreview}
                </pre>
              </div>
              <button
                type="button"
                onClick={() =>
                  void sendTelegramReport({
                    type: 'company',
                    title: 'Báo cáo Tình trạng Toàn bộ Công ty',
                    text: fullCompanyPreview,
                    chatIdOverride: tgChatIdInput.trim() || undefined,
                  })
                }
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 font-semibold text-slate-950 hover:bg-amber-400"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Gửi Tình trạng Toàn bộ Cty lên Telegram</span>
              </button>
            </div>

            {/* Interactive Telegram Bot Slash Commands Directory */}
            <div className="lg:col-span-7 rounded-xl border border-sky-500/35 bg-white dark:bg-[#111927] p-4 flex flex-col justify-between space-y-3 text-xs">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Bot className="h-4 w-4 text-sky-400" />
                      <span>Câu lệnh gõ trực tiếp trên Bot Telegram (Theo từng khâu)</span>
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Gõ trực tiếp các lệnh dưới đây trong đoạn chat Telegram với Bot để xem tức thời tình trạng từng bộ phận.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span
                      className={`font-semibold ${
                        tgStatus.pollingEnabled !== false
                          ? 'text-emerald-400'
                          : 'text-slate-400'
                      }`}
                    >
                      {tgStatus.pollingEnabled !== false
                        ? '● Đang lắng nghe lệnh'
                        : '○ Tạm dừng lệnh'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void refreshTelegramStatus()}
                      className="rounded border border-slate-300 dark:border-slate-700 p-1 text-slate-400 hover:text-sky-400"
                      title="Làm mới trạng thái Bot"
                    >
                      <RefreshCw className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-[340px] overflow-y-auto pr-1">
                  {TELEGRAM_BOT_COMMANDS.map((cmd) => {
                    const isSelected = selectedBotCmd === cmd.command;
                    return (
                      <div
                        key={cmd.command}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 transition-colors ${
                          isSelected
                            ? 'border-sky-500 bg-sky-500/10'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedBotCmd(cmd.command)}
                          className="min-w-0 text-left flex-1"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-bold text-sky-400">
                              /{cmd.command}
                            </span>
                            <span className="font-semibold text-slate-900 dark:text-white truncate">
                              {cmd.stageLabel}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 truncate mt-0.5">
                            {cmd.usageHint}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedBotCmd(cmd.command);
                            const fullCmd =
                              cmd.command === 'tracuu' && botCmdQuery.trim()
                                ? `/tracuu ${botCmdQuery.trim()}`
                                : `/${cmd.command}`;
                            const reportText = renderAuthorizedTelegramCommand(
                              fullCmd,
                              state,
                              tgChatIdInput.trim() || tgStatus.chatId
                            );
                            void sendTelegramReport({
                              type: 'company',
                              title: `Lệnh /${cmd.command} (${cmd.stageLabel})`,
                              text: reportText,
                              chatIdOverride: tgChatIdInput.trim() || undefined,
                            });
                          }}
                          title={`Gửi kết quả /${cmd.command} lên Telegram`}
                          className="shrink-0 rounded-md border border-sky-500/40 bg-sky-500/15 px-2 py-1 text-[10px] font-semibold text-sky-300 hover:bg-sky-500/25 whitespace-nowrap"
                        >
                          Gửi thử
                        </button>
                      </div>
                    );
                  })}
                </div>

                {selectedBotCmd === 'tracuu' && (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={botCmdQuery}
                      onChange={(e) => setBotCmdQuery(e.target.value)}
                      placeholder="Nhập từ khoá thử cho /tracuu (VD: SC-, 0918, Dell, RAM...)"
                      className="flex-1 rounded-lg border border-sky-500/40 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                    <span>
                      Xem trước phản hồi của Bot cho lệnh{' '}
                      <strong className="font-mono text-sky-400">
                        /{selectedBotCmd}
                        {selectedBotCmd === 'tracuu' && botCmdQuery.trim()
                          ? ` ${botCmdQuery.trim()}`
                          : ''}
                      </strong>
                      :
                    </span>
                    {tgStatus.lastCommandSummary && (
                      <span className="font-mono text-[10px] text-emerald-400">
                        Lệnh gần nhất: {tgStatus.lastCommandSummary}
                      </span>
                    )}
                  </div>
                  <pre className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b111b] p-3 text-[11px] font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap max-h-[180px] overflow-y-auto leading-relaxed">
                    {selectedCmdPreview}
                  </pre>
                </div>
              </div>
            </div>
          </div>

          {/* 3 Live Report Dispatchers: Realtime, Daily, Monthly */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* 1. Realtime Status Report */}
            <div className="rounded-xl border border-emerald-500/35 bg-white dark:bg-[#111927] p-4 flex flex-col justify-between space-y-3 text-xs">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Clock className="h-4 w-4 text-emerald-400" />
                    <span>Trạng thái Thời gian thực</span>
                  </h3>
                  <span className="text-[10px] font-mono text-emerald-400">Realtime</span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Báo cáo tức thời ai đang rảnh tay, đang kèo tại tiệm, đang kèo ngoài và thời gian còn lại 1h.
                </p>
                <pre className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b111b] p-3 text-[11px] font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap max-h-[240px] overflow-y-auto leading-relaxed">
                  {realtimePreview}
                </pre>
              </div>
              <button
                type="button"
                onClick={() =>
                  void sendTelegramReport({
                    type: 'realtime',
                    title: 'Báo cáo Trạng thái Realtime',
                    text: realtimePreview,
                    chatIdOverride: tgChatIdInput.trim() || undefined,
                  })
                }
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 font-semibold text-white hover:bg-emerald-500"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Gửi Báo cáo Trạng thái ngay</span>
              </button>
            </div>

            {/* 2. Daily Summary Report */}
            <div className="rounded-xl border border-sky-500/35 bg-white dark:bg-[#111927] p-4 flex flex-col justify-between space-y-3 text-xs">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Calendar className="h-4 w-4 text-sky-400" />
                    <span>Tổng kết theo Ngày</span>
                  </h3>
                  <input
                    type="date"
                    value={dailyReportDate}
                    onChange={(e) => setDailyReportDate(e.target.value)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] font-mono"
                  />
                </div>
                <p className="text-[11px] text-slate-400">
                  Tổng số kèo hoàn thành (tiệm/ngoài), doanh thu sửa &amp; bán hàng, hoa hồng từng nhân viên trong ngày.
                </p>
                <pre className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b111b] p-3 text-[11px] font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap max-h-[240px] overflow-y-auto leading-relaxed">
                  {dailyPreview}
                </pre>
              </div>
              <button
                type="button"
                onClick={() =>
                  void sendTelegramReport({
                    type: 'daily',
                    title: `Tổng kết Ngày ${dailyReportDate.split('-').reverse().join('/')}`,
                    text: dailyPreview,
                    chatIdOverride: tgChatIdInput.trim() || undefined,
                  })
                }
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 font-semibold text-slate-950 hover:bg-sky-400"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Gửi Tổng kết Ngày lên Telegram</span>
              </button>
            </div>

            {/* 3. Monthly Summary Report */}
            <div className="rounded-xl border border-amber-500/35 bg-white dark:bg-[#111927] p-4 flex flex-col justify-between space-y-3 text-xs">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <CalendarRange className="h-4 w-4 text-amber-400" />
                    <span>Tổng kết theo Tháng</span>
                  </h3>
                  <input
                    type="month"
                    value={monthlyReportMonth}
                    onChange={(e) => setMonthlyReportMonth(e.target.value)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] font-mono"
                  />
                </div>
                <p className="text-[11px] text-slate-400">
                  Tổng hợp hiệu suất tháng, tỷ lệ kèo đúng hạn 1 tiếng, doanh thu, chi phí và bảng hoa hồng từng người.
                </p>
                <pre className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b111b] p-3 text-[11px] font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap max-h-[240px] overflow-y-auto leading-relaxed">
                  {monthlyPreview}
                </pre>
              </div>
              <button
                type="button"
                onClick={() =>
                  void sendTelegramReport({
                    type: 'monthly',
                    title: `Tổng kết Tháng ${monthlyReportMonth}`,
                    text: monthlyPreview,
                    chatIdOverride: tgChatIdInput.trim() || undefined,
                  })
                }
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 font-semibold text-slate-950 hover:bg-amber-400"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Gửi Tổng kết Tháng lên Telegram</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ATTENDANCE & WORKING HOURS (CHECK-IN / CHECK-OUT EOD + MONTHLY PAYROLL TABLE) */}
      {activeTab === 'attendance' && (() => {
        const todayKey = getLocalTodayKey(new Date(nowMs));
        const allRecords = state.attendanceRecords || [];
        const todayRecords = allRecords.filter((r) => r.date === todayKey);
        const actorTodayRecord = todayRecords.find((r) => r.staffName === activeActor);

        const monthRecords = allRecords.filter((r) =>
          attendanceMonth ? r.date.startsWith(attendanceMonth) : true
        );

        const monthlyRows: MonthlyAttendanceExportRow[] = state.staff.map((s) => {
          const staffRecs = monthRecords.filter((r) => r.staffName === s.name);
          const monthJobs = completedJobMessages.filter((m) => {
            const j = m.job!;
            if (j.claimedBy !== s.name) return false;
            const d = new Date(j.completedAt || j.claimedAt || m.createdAt);
            const mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            return !attendanceMonth || mk === attendanceMonth;
          });
          const monthRepairs = state.repairs.filter((rep) => {
            if (rep.outcome !== 'completed' || rep.technician !== s.name) return false;
            const d = new Date(rep.updatedAt || rep.createdAt);
            const mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            return !attendanceMonth || mk === attendanceMonth;
          });
          const monthComm = monthJobs.reduce(
            (sum, m) => sum + getEffectiveJobCommission(m.job!, state.settings, s).amount,
            0
          );

          return {
            staffName: s.name,
            staffRole: s.role,
            daysWorked: staffRecs.length,
            lateDays: staffRecs.filter((r) => (r.lateMinutes || 0) > 0).length,
            totalLateMinutes: staffRecs.reduce((sum, r) => sum + (r.lateMinutes || 0), 0),
            totalHours: staffRecs.reduce((sum, r) => sum + (r.workMinutes || 0) / 60, 0),
            overtimeHours: staffRecs.reduce((sum, r) => sum + (r.overtimeMinutes || 0) / 60, 0),
            jobsCompleted: monthJobs.length,
            repairsCompleted: monthRepairs.length,
            totalCommission: monthComm,
          };
        });

        return (
          <div className="space-y-5">
            {/* Personal Check-In / Check-Out & Shift Rules */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <CalendarCheck className="h-4 w-4 text-emerald-400" />
                      <span>Chấm công ngày mới &amp; Chốt ca cuối ngày ({todayKey})</span>
                    </h2>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Nhân viên phải bấm Chấm công ngày mới mới được nhận kèo; cuối ngày bấm Chốt ca để tổng kết gửi Telegram cho Sếp
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] text-slate-400">Tài khoản hiện tại</div>
                      <div className="text-sm font-bold text-amber-400">{activeActor}</div>
                    </div>
                    <span
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold ${
                        actorTodayRecord?.status === 'working'
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                          : actorTodayRecord?.status === 'checked_out'
                          ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                          : 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {actorTodayRecord?.status === 'working'
                        ? `Đang làm việc (Vào ${new Date(actorTodayRecord.checkInAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })})`
                        : actorTodayRecord?.status === 'checked_out'
                        ? `Đã chốt ca (${((actorTodayRecord.workMinutes || 0) / 60).toFixed(1)}h)`
                        : 'Chưa chấm công hôm nay'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => checkInStaffAttendance(activeActor)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 font-semibold text-white hover:bg-emerald-500"
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      <span>
                        {actorTodayRecord?.status === 'working'
                          ? 'Đã chấm công đầu ngày ✓'
                          : 'Bấm Chấm công Ngày Mới'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => checkOutStaffAttendance(activeActor)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 font-semibold text-slate-950 hover:bg-amber-400"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Chấm công Cuối ngày &amp; Gửi Telegram Sếp</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Working Shift Config */}
              <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Clock className="h-4 w-4 text-sky-400" />
                      <span>Cấu hình Giờ làm việc &amp; Điều kiện nhận kèo</span>
                    </h2>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Dùng để tính số phút đi trễ, giờ công chuẩn và giờ tăng ca cuối ngày
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Giờ bắt đầu ca (Check-in chuẩn)
                    </label>
                    <input
                      type="time"
                      value={shiftStartInput}
                      onChange={(e) => setShiftStartInput(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] px-3 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Giờ tan ca (Check-out chuẩn)
                    </label>
                    <input
                      type="time"
                      value={shiftEndInput}
                      onChange={(e) => setShiftEndInput(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] px-3 py-2 font-mono"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] px-3 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requireCheckInInput}
                    onChange={(e) => setRequireCheckInInput(e.target.checked)}
                    className="accent-amber-500"
                  />
                  <span className="font-medium">
                    Bắt buộc nhân viên bấm Chấm công ngày mới trước khi nhận kèo
                  </span>
                </label>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      updateSettings({
                        workShiftStart: shiftStartInput,
                        workShiftEnd: shiftEndInput,
                        requireCheckInForJobs: requireCheckInInput,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 font-semibold text-slate-950 hover:bg-amber-400"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>Lưu giờ làm việc</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Today's Attendance Board for All Active Staff */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Điểm danh Hôm nay ({todayKey}) — {todayRecords.length} / {activeStaff.length} nhân sự đã chấm công
                </h3>
                <span className="text-[11px] text-slate-400">
                  Ca làm việc quy định: {state.settings.workShiftStart || '08:00'} – {state.settings.workShiftEnd || '17:30'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {activeStaff.map((s) => {
                  const rec = todayRecords.find((r) => r.staffName === s.name);
                  return (
                    <div
                      key={`today-att-${s.id}`}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-slate-900 dark:text-white">{s.name}</div>
                          <div className="text-[10px] text-slate-400">{s.role}</div>
                        </div>
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                            rec?.status === 'working'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : rec?.status === 'checked_out'
                              ? 'bg-sky-500/15 text-sky-300'
                              : 'bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          {rec?.status === 'working'
                            ? 'Đang làm việc'
                            : rec?.status === 'checked_out'
                            ? 'Đã chốt ca'
                            : 'Chưa vào ca'}
                        </span>
                      </div>

                      {rec ? (
                        <div className="text-[11px] text-slate-300 space-y-0.5 font-mono">
                          <div>
                            Vào ca:{' '}
                            <strong>
                              {new Date(rec.checkInAt).toLocaleTimeString('vi-VN', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </strong>
                            {(rec.lateMinutes || 0) > 0 && (
                              <span className="ml-1.5 text-amber-400">(Trễ {rec.lateMinutes}p)</span>
                            )}
                          </div>
                          {rec.checkOutAt && (
                            <div>
                              Tan ca:{' '}
                              <strong>
                                {new Date(rec.checkOutAt).toLocaleTimeString('vi-VN', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </strong>{' '}
                              · {((rec.workMinutes || 0) / 60).toFixed(1)}h (TC{' '}
                              {((rec.overtimeMinutes || 0) / 60).toFixed(1)}h)
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="text-[11px] text-slate-500 italic">
                          Chưa có dữ liệu vào ca hôm nay
                        </div>
                      )}

                      <div className="flex items-center gap-1.5 pt-1">
                        {rec?.status !== 'working' && (
                          <button
                            type="button"
                            onClick={() => checkInStaffAttendance(s.name)}
                            className="flex-1 rounded-lg bg-emerald-600/90 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500"
                          >
                            Chấm công vào
                          </button>
                        )}
                        {rec?.status === 'working' && (
                          <button
                            type="button"
                            onClick={() => checkOutStaffAttendance(s.name)}
                            className="flex-1 rounded-lg bg-amber-500 px-2.5 py-1.5 text-[11px] font-semibold text-slate-950 hover:bg-amber-400"
                          >
                            Chốt ca &amp; Báo Tele
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Boss Monthly Payroll & Attendance Summary Table */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Bảng Tổng hợp Tính Công theo Tháng cho Sếp ({attendanceMonth})
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Tổng hợp ngày công, buổi đi trễ, tổng giờ làm, giờ tăng ca, số kèo &amp; hoa hồng cả tháng
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="month"
                    value={attendanceMonth}
                    onChange={(e) => setAttendanceMonth(e.target.value)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      exportAttendanceMonthlyXlsx(attendanceMonth, monthlyRows, state.settings);
                      notify(`Đã xuất Excel Bảng công tháng ${attendanceMonth}`);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-1.5 font-semibold text-emerald-400 hover:bg-emerald-500/20"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    <span>Xuất Excel Bảng công</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-400 bg-slate-50/70 dark:bg-[#0e1523]">
                      <th className="py-2.5 px-3">NHÂN VIÊN</th>
                      <th className="py-2.5 px-3 text-right">NGÀY CÔNG</th>
                      <th className="py-2.5 px-3 text-right">BUỔI TRỄ</th>
                      <th className="py-2.5 px-3 text-right">PHÚT TRỄ</th>
                      <th className="py-2.5 px-3 text-right">TỔNG GIỜ LÀM</th>
                      <th className="py-2.5 px-3 text-right">TĂNG CA</th>
                      <th className="py-2.5 px-3 text-right">KÈO XONG</th>
                      <th className="py-2.5 px-3 text-right">PHIẾU SỬA</th>
                      <th className="py-2.5 px-3 text-right">HOA HỒNG THÁNG</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                    {monthlyRows.map((row) => (
                      <tr key={row.staffName} className="hover:bg-slate-50 dark:hover:bg-slate-800/35">
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {row.staffName}
                          </div>
                          <div className="text-[10px] text-slate-400">{row.staffRole}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-400 tabular-nums">
                          {row.daysWorked}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-400">
                          {row.lateDays}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-400">
                          {row.totalLateMinutes}p
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums">
                          {row.totalHours.toFixed(1)}h
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-sky-400">
                          {row.overtimeHours.toFixed(1)}h
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {row.jobsCompleted}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {row.repairsCompleted}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-amber-400 tabular-nums">
                          {formatVnd(row.totalCommission)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Daily Attendance Log */}
              {monthRecords.length > 0 && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="font-bold text-slate-300">
                    Chi tiết Nhật ký Chấm công tháng {attendanceMonth} ({monthRecords.length} lượt)
                  </div>
                  <div className="overflow-x-auto max-h-[280px]">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400">
                          <th className="py-2 px-2.5">NGÀY</th>
                          <th className="py-2 px-2.5">NHÂN VIÊN</th>
                          <th className="py-2 px-2.5">VÀO CA</th>
                          <th className="py-2 px-2.5">TAN CA</th>
                          <th className="py-2 px-2.5 text-right">GIỜ LÀM</th>
                          <th className="py-2 px-2.5 text-right">TĂNG CA</th>
                          <th className="py-2 px-2.5 text-right">TRỄ</th>
                          <th className="py-2 px-2.5">GHI CHÚ</th>
                          <th className="py-2 px-2.5 text-right">SỬA</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60">
                        {monthRecords.map((rec) => (
                          <tr key={rec.id}>
                            <td className="py-2 px-2.5 font-mono">{rec.date}</td>
                            <td className="py-2 px-2.5 font-semibold">{rec.staffName}</td>
                            <td className="py-2 px-2.5 font-mono">
                              {new Date(rec.checkInAt).toLocaleTimeString('vi-VN', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </td>
                            <td className="py-2 px-2.5 font-mono">
                              {rec.checkOutAt
                                ? new Date(rec.checkOutAt).toLocaleTimeString('vi-VN', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })
                                : 'Đang làm'}
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono">
                              {((rec.workMinutes || 0) / 60).toFixed(1)}h
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono text-sky-400">
                              {((rec.overtimeMinutes || 0) / 60).toFixed(1)}h
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono text-amber-400">
                              {(rec.lateMinutes || 0) > 0 ? `${rec.lateMinutes}p` : '—'}
                            </td>
                            <td className="py-2 px-2.5 text-slate-400 max-w-[180px] truncate">
                              {rec.note || '—'}
                            </td>
                            <td className="py-2 px-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingAttendance(rec);
                                  setEditAttHours(
                                    Math.round(((rec.workMinutes || 0) / 60) * 10) / 10
                                  );
                                  setEditAttOvertime(
                                    Math.round(((rec.overtimeMinutes || 0) / 60) * 10) / 10
                                  );
                                  setEditAttLateMin(rec.lateMinutes || 0);
                                  setEditAttNote(rec.note || '');
                                }}
                                className="rounded border border-slate-700 px-2 py-0.5 text-[10px] hover:border-amber-400"
                              >
                                Sửa công
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            {/* Edit Attendance Modal */}
            <Modal
              open={!!editingAttendance}
              onClose={() => setEditingAttendance(null)}
              title={
                editingAttendance
                  ? `Điều chỉnh công — ${editingAttendance.staffName} (${editingAttendance.date})`
                  : ''
              }
              maxWidth="md"
            >
              {editingAttendance && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    updateAttendanceRecord(editingAttendance.id, {
                      workMinutes: Math.max(0, Math.round(editAttHours * 60)),
                      overtimeMinutes: Math.max(0, Math.round(editAttOvertime * 60)),
                      lateMinutes: Math.max(0, Math.round(editAttLateMin)),
                      note: editAttNote,
                    });
                    setEditingAttendance(null);
                  }}
                  className="space-y-3 text-xs"
                >
                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-slate-400 mb-1">Tổng giờ làm</label>
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        value={editAttHours}
                        onChange={(e) => setEditAttHours(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Giờ tăng ca</label>
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        value={editAttOvertime}
                        onChange={(e) => setEditAttOvertime(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Phút đi trễ</label>
                      <input
                        type="number"
                        min={0}
                        value={editAttLateMin}
                        onChange={(e) => setEditAttLateMin(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 font-mono"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Ghi chú của Sếp</label>
                    <input
                      type="text"
                      value={editAttNote}
                      onChange={(e) => setEditAttNote(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2"
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setEditingAttendance(null)}
                      className="rounded-lg border border-slate-700 px-3.5 py-2"
                    >
                      Huỷ
                    </button>
                    <button
                      type="submit"
                      className="rounded-lg bg-amber-500 px-4 py-2 font-semibold text-slate-950"
                    >
                      Lưu điều chỉnh
                    </button>
                  </div>
                </form>
              )}
            </Modal>
          </div>
        );
      })()}

      {/* TAB 4: EMPLOYEE LOGIN ACCOUNTS & CUSTOM PERMISSIONS */}
      {activeTab === 'accounts' && canManageAccounts && (
        <StaffAccountsPermissionsTab />
      )}

      {/* Add Staff Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Thêm nhân viên / Kỹ thuật viên mới"
        maxWidth="md"
      >
        <form onSubmit={handleAddStaff} className="space-y-3 text-xs">
          <div>
            <label className="block text-slate-400 mb-1">Họ tên *</label>
            <input
              type="text"
              required
              value={stName}
              onChange={(e) => setStName(e.target.value)}
              placeholder="VD: Lê Hoàng Nam"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-400 mb-1">Vai trò</label>
              <select
                value={stRole}
                onChange={(e) => setStRole(e.target.value as StaffMember['role'])}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              >
                <option value="Kỹ thuật viên">Kỹ thuật viên</option>
                <option value="Bán hàng">Bán hàng</option>
                <option value="Thủ kho">Thủ kho</option>
                <option value="Quản trị hệ thống">Quản trị hệ thống</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Số điện thoại</label>
              <input
                type="text"
                value={stPhone}
                onChange={(e) => setStPhone(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-400 mb-1">Chuyên môn</label>
              <input
                type="text"
                value={stSpec}
                onChange={(e) => setStSpec(e.target.value)}
                placeholder="Mainboard, Màn hình, POS..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Trạng thái ban đầu</label>
              <select
                value={stWorkStatus}
                onChange={(e) => setStWorkStatus(e.target.value as StaffWorkStatus)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              >
                <option value="idle">Đang rảnh tay</option>
                <option value="shop_job">Đang kèo tại tiệm</option>
                <option value="onsite_job">Đang kèo ngoài</option>
              </select>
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
              className="rounded-lg bg-amber-500 px-4 py-2 font-semibold text-slate-950 hover:bg-amber-400"
            >
              Lưu nhân viên
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
