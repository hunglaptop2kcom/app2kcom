import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  MessageSquare,
  Send,
  Zap,
  Clock,
  CheckCircle2,
  RotateCcw,
  UserCheck,
  AlertTriangle,
  Plus,
  Users,
  Shield,
  MapPin,
  ExternalLink,
  Bot,
  Coffee,
  CalendarClock,
  PhoneCall,
  PackageCheck,
  Camera,
} from 'lucide-react';
import { JobLocationType, NavTab, ServiceJobData } from '../../types/erp';
import { getLocalTodayKey, useErpStore } from '../../store/useErpStore';
import { formatDateTime, formatVnd } from '../../utils/format';
import {
  computeDefaultFixedCommission,
  formatJobLocationLabel,
  formatWorkStatusLabel,
  getEffectiveJobCommission,
} from '../../utils/telegramReports';
import {
  formatIdleDuration,
  getStaffIdleMinutes,
  isCompanyLunchBreakActive,
} from '../../utils/dispatchAndSchedule';
import { isSafeHttpUrl, sanitizeMapUrl } from '../../utils/urlSafety';
import { compressImageFile } from '../../utils/imageCompression';
import { uploadDeviceImagesToDrive } from '../../utils/googleAppsScriptDrive';
import { useAuthStore } from '../../store/useAuthStore';
import { hasPermission } from '../../utils/permissions';
import { Modal } from '../common/Modal';
import { DeviceImageGallery } from '../common/DeviceImageGallery';

interface TeamChatViewProps {
  onNavigate: (tab: NavTab) => void;
}

export function formatCountdownMs(ms: number): string {
  if (ms <= 0) return '00:00';
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const TeamChatView: React.FC<TeamChatViewProps> = ({ onNavigate }) => {
  const {
    state,
    activeActor,
    sendChatMessage,
    postServiceJobToChat,
    claimChatJob,
    cancelQueuedJob,
    departJobNow,
    completeChatJob,
    releaseOrReopenChatJob,
    extendChatJobDeadline,
    updateChatJobMeta,
    receiveOnsiteJobToWorkflow,
    checkInStaffAttendance,
    autoAssignOpenJobs,
    updateSettings,
    notify,
  } = useErpStore();
  const { currentUser } = useAuthStore();

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [filterMode, setFilterMode] = useState<'all' | 'open' | 'claimed' | 'completed'>('all');
  const [messageText, setMessageText] = useState('');
  const [postJobOpen, setPostJobOpen] = useState(false);

  // Inline Call & Appointment Edit State
  const [editingScheduleMsgId, setEditingScheduleMsgId] = useState<string | null>(null);
  const [scheduleGoDraft, setScheduleGoDraft] = useState('');
  const [scheduleFinishDraft, setScheduleFinishDraft] = useState('');
  const [delegateStaffName, setDelegateStaffName] = useState('');
  const [loggingCallMsgId, setLoggingCallMsgId] = useState<string | null>(null);
  const [callNoteDraft, setCallNoteDraft] = useState('');

  // Post Job Form
  const [selectedRepairId, setSelectedRepairId] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [jobDevice, setJobDevice] = useState('');
  const [jobIssue, setJobIssue] = useState('');
  const [jobReward, setJobReward] = useState(250000);
  const [jobPriority, setJobPriority] = useState<ServiceJobData['priority']>('Gấp');
  const [jobLocationType, setJobLocationType] = useState<JobLocationType>('shop');
  const [jobCustomerName, setJobCustomerName] = useState('');
  const [jobCustomerPhone, setJobCustomerPhone] = useState('');
  const [jobCustomerAddress, setJobCustomerAddress] = useState('');
  const [jobMapUrl, setJobMapUrl] = useState('');
  const [jobScheduledAt, setJobScheduledAt] = useState('');
  const [jobManualCommInput, setJobManualCommInput] = useState<string>('');
  const [jobLinkedCode, setJobLinkedCode] = useState('');
  const [jobNote, setJobNote] = useState('');
  const [jobDeviceImages, setJobDeviceImages] = useState<string[]>([]);

  const feedEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const currentActorStaff = state.staff.find((s) => s.name === activeActor);
  const isAdmin =
    hasPermission(currentUser, 'action:post_jobs') ||
    currentActorStaff?.role === 'Quản trị hệ thống';
  const canManageCommissions = hasPermission(currentUser, 'action:manage_commissions');
  const canPostJob = Boolean(currentUser);

  const jobMessages = useMemo(
    () => state.chatMessages.filter((m) => m.type === 'job' && m.job),
    [state.chatMessages]
  );

  const openJobsCount = jobMessages.filter((m) => m.job?.status === 'open').length;
  const claimedJobs = jobMessages.filter((m) => m.job?.status === 'claimed');
  const completedJobsCount = jobMessages.filter((m) => m.job?.status === 'completed').length;

  const filteredMessages = useMemo(() => {
    if (filterMode === 'all') return state.chatMessages;
    return state.chatMessages.filter((m) => m.type === 'job' && m.job?.status === filterMode);
  }, [state.chatMessages, filterMode]);

  const activeRepairs = useMemo(
    () => state.repairs.filter((r) => r.outcome === 'active'),
    [state.repairs]
  );

  const handleSendText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageText.trim()) return;
    sendChatMessage(messageText);
    setMessageText('');
    setTimeout(() => feedEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
  };

  const handlePickRepairTicket = (repairId: string) => {
    setSelectedRepairId(repairId);
    const ticket = state.repairs.find((r) => r.id === repairId);
    if (ticket) {
      setSelectedCustomerId(ticket.customerId);
      setJobTitle(`Xử lý máy ${ticket.deviceName} (${ticket.customerName})`);
      setJobDevice(ticket.deviceName);
      setJobIssue(ticket.issue);
      setJobDeviceImages(ticket.deviceImages || []);
      setJobLinkedCode(ticket.code);
      setJobCustomerName(ticket.customerName);
      setJobCustomerPhone(ticket.customerPhone);
      setJobReward(ticket.quotedPrice > 0 ? Math.round(ticket.quotedPrice * 0.25) : 200000);
      const cust = state.customers.find((c) => c.id === ticket.customerId);
      if (cust?.address) {
        setJobCustomerAddress(cust.address);
      }
      setJobMapUrl(cust?.mapUrl || ticket.mapUrl || '');
      if (ticket.serviceType) {
        setJobLocationType(ticket.serviceType);
      }
      if (ticket.mapUrl) {
        setJobMapUrl(ticket.mapUrl);
      }
    }
  };

  const todayKey = getLocalTodayKey(new Date(nowMs));
  const actorAttendance = (state.attendanceRecords || []).find(
    (a) => a.date === todayKey && a.staffName === activeActor
  );
  const isActorCheckedIn = actorAttendance?.status === 'working';
  const requireCheckIn = state.settings.requireCheckInForJobs !== false;

  const handlePickExistingCustomer = (customerId: string) => {
    setSelectedCustomerId(customerId);
    const cust = state.customers.find((c) => c.id === customerId);
    if (cust) {
      setJobCustomerName(cust.name);
      setJobCustomerPhone(cust.phone);
      if (cust.address) setJobCustomerAddress(cust.address);
      setJobMapUrl(cust.mapUrl || '');
    }
  };

  const handleSubmitJob = (e: React.FormEvent) => {
    e.preventDefault();
    if (!jobTitle.trim() || !jobDevice.trim()) return;
    const parsedManual =
      jobManualCommInput.trim() !== '' && !Number.isNaN(Number(jobManualCommInput))
        ? Math.max(0, Number(jobManualCommInput))
        : undefined;
    postServiceJobToChat({
      title: jobTitle,
      deviceName: jobDevice,
      issue: jobIssue,
      rewardAmount: jobReward,
      priority: jobPriority,
      locationType: jobLocationType,
      customerId: selectedCustomerId || undefined,
      customerName: jobCustomerName,
      customerPhone: jobCustomerPhone,
      customerAddress: jobCustomerAddress,
      mapUrl: jobMapUrl,
      deviceImages: jobDeviceImages,
      scheduledAt: jobScheduledAt ? new Date(jobScheduledAt).toISOString() : undefined,
      manualCommission: parsedManual,
      linkedTicketCode: jobLinkedCode,
      note: jobNote,
    });
    setSelectedRepairId('');
    setSelectedCustomerId('');
    setJobTitle('');
    setJobDevice('');
    setJobIssue('');
    setJobLocationType('shop');
    setJobCustomerName('');
    setJobCustomerPhone('');
    setJobCustomerAddress('');
    setJobMapUrl('');
    setJobScheduledAt('');
    setJobManualCommInput('');
    setJobLinkedCode('');
    setJobNote('');
    setJobDeviceImages([]);
    setPostJobOpen(false);
    setTimeout(() => feedEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-amber-400" />
            <span>Kênh Chat &amp; Nhận Kèo Dịch Vụ</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Mọi nhân viên đều có thể đăng kèo dịch vụ để cả đội tự nhận · Mỗi kèo có giới hạn xử lý trong vòng 1 tiếng (60 phút)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131c2b] px-3 py-1.5 text-xs">
            <UserCheck className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            <span className="text-slate-400 hidden sm:inline">Đang đăng nhập:</span>
            <span className="font-semibold text-slate-900 dark:text-white">
              {currentUser?.staffName || activeActor}
            </span>
          </div>

          {canPostJob && (
            <button
              type="button"
              onClick={() => setPostJobOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Gửi Kèo Dịch Vụ lên Chat</span>
            </button>
          )}
        </div>
      </div>

      {/* Attendance Check-in Gate Banner */}
      {requireCheckIn && (
        <div
          className={`rounded-xl border px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
            isActorCheckedIn
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
              : actorAttendance?.status === 'checked_out'
              ? 'border-slate-500/40 bg-slate-500/10 text-slate-300'
              : 'border-rose-500/45 bg-rose-500/10 text-rose-200'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <Clock className="h-4 w-4 shrink-0" />
            {isActorCheckedIn ? (
              <span>
                <strong>{activeActor}</strong> đã chấm công đầu ngày lúc{' '}
                <strong className="font-mono">
                  {new Date(actorAttendance!.checkInAt).toLocaleTimeString('vi-VN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </strong>{' '}
                · Đủ điều kiện nhận kèo!
                {(actorAttendance?.lateMinutes ?? 0) > 0 && (
                  <span className="ml-1.5 text-amber-300">
                    (Trễ {actorAttendance?.lateMinutes} phút)
                  </span>
                )}
              </span>
            ) : actorAttendance?.status === 'checked_out' ? (
              <span>
                <strong>{activeActor}</strong> đã chốt ca cuối ngày hôm nay. Bấm chấm công lại nếu tăng ca hoặc cần nhận thêm kèo.
              </span>
            ) : (
              <span>
                <strong>{activeActor} chưa chấm công ngày mới</strong> — Quy định công ty yêu cầu bấm chấm công đầu ngày trước khi nhận kèo!
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {!isActorCheckedIn && (
              <button
                type="button"
                onClick={() => checkInStaffAttendance(activeActor)}
                className="rounded-lg bg-amber-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 hover:bg-amber-400 whitespace-nowrap"
              >
                Chấm công ngày mới ngay
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('staff')}
              className="rounded-lg border border-slate-500/40 px-2.5 py-1.5 text-[11px] font-medium hover:border-amber-400 whitespace-nowrap"
            >
              Mở Bảng chấm công
            </button>
          </div>
        </div>
      )}

      {/* Auto-Dispatch & Company Lunch Break Bar */}
      {(() => {
        const lunch = isCompanyLunchBreakActive(state.settings, new Date(nowMs));
        const threshold = Math.max(1, state.settings.autoAssignIdleMinutes ?? 15);
        return (
          <div
            className={`rounded-xl border px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
              lunch.active
                ? 'border-amber-500/45 bg-amber-500/10 text-amber-200'
                : 'border-emerald-500/30 bg-emerald-500/5 text-slate-200'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2">
              {lunch.active ? (
                <>
                  <Coffee className="h-4 w-4 text-amber-400 shrink-0" />
                  <span className="font-semibold text-amber-300">
                    Cả công ty đang nghỉ trưa ({lunch.startTime} – {lunch.endTime})
                  </span>
                  <span className="text-slate-400">
                    · Tạm dừng tự động chia kèo cho tới khi làm lại
                  </span>
                </>
              ) : (
                <>
                  <Bot className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>
                    Tự động chia kèo cho nhân viên rảnh tay{' '}
                    <strong className="text-emerald-400">&ge; {threshold} phút</strong>:{' '}
                    <strong>{state.settings.autoAssignEnabled !== false ? 'Đang bật' : 'Đang tắt'}</strong>
                  </span>
                  <span className="text-slate-400">
                    · Giờ nghỉ trưa cả Cty: {state.settings.lunchBreakStart || '12:00'} – {state.settings.lunchBreakEnd || '13:30'}
                  </span>
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              {!lunch.active && openJobsCount > 0 && (
                <button
                  type="button"
                  onClick={() => void autoAssignOpenJobs(false)}
                  className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25 whitespace-nowrap"
                >
                  Chia kèo rảnh &ge;{threshold}p ngay
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  updateSettings({
                    lunchBreakManualOff: !state.settings.lunchBreakManualOff,
                  })
                }
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${
                  state.settings.lunchBreakManualOff
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                }`}
              >
                {state.settings.lunchBreakManualOff
                  ? 'Mở lại làm việc'
                  : 'Nghỉ trưa (Cả Cty Off)'}
              </button>
            </div>
          </div>
        );
      })()}

      {/* Main 12-Col Chat & Active 1h Timer Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Chat Stream */}
        <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] flex flex-col overflow-hidden">
          {/* Filter Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0e1523]">
            <div className="flex flex-wrap gap-1.5 text-xs">
              {[
                { id: 'all' as const, label: `Tất cả (${state.chatMessages.length})` },
                { id: 'open' as const, label: `Kèo chờ nhận (${openJobsCount})` },
                { id: 'claimed' as const, label: `Đang làm 1h (${claimedJobs.length})` },
                { id: 'completed' as const, label: `Đã xong (${completedJobsCount})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFilterMode(t.id)}
                  className={`rounded-lg px-2.5 py-1.5 font-semibold transition-colors whitespace-nowrap ${
                    filterMode === t.id
                      ? 'bg-amber-500 text-slate-950'
                      : 'border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-300 hover:border-slate-600'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 text-[11px]">
              <span className="font-mono text-emerald-400">
                Giới hạn kèo:
              </span>
              {isAdmin ? (
                <select
                  value={state.settings.jobTimeLimitMinutes ?? 60}
                  onChange={(e) =>
                    updateSettings({ jobTimeLimitMinutes: Number(e.target.value) || 60 })
                  }
                  className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-emerald-400"
                >
                  {[30, 45, 60, 90, 120, 180].map((m) => (
                    <option key={m} value={m}>
                      {m} phút
                    </option>
                  ))}
                </select>
              ) : (
                <span className="font-mono text-emerald-400 font-semibold">
                  {state.settings.jobTimeLimitMinutes ?? 60} phút
                </span>
              )}
            </div>
          </div>

          {/* Messages List */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3.5 max-h-[560px] min-h-[420px]">
            {filteredMessages.length === 0 ? (
              <div className="py-16 text-center text-xs text-slate-400">
                Chưa có tin nhắn hoặc kèo nào trong mục này.
              </div>
            ) : (
              filteredMessages.map((msg) => {
                if (msg.type === 'system') {
                  return (
                    <div key={msg.id} className="flex justify-center">
                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#0e1523] px-3 py-1.5 text-[11px] text-slate-500 dark:text-slate-300 text-center max-w-xl">
                        {msg.content}{' '}
                        <span className="text-[10px] font-mono text-slate-400 ml-1">
                          ({new Date(msg.createdAt).toLocaleTimeString('vi-VN', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })})
                        </span>
                      </div>
                    </div>
                  );
                }

                if (msg.type === 'job' && msg.job) {
                  const job = msg.job;
                  const limitMinutes = Math.max(5, state.settings.jobTimeLimitMinutes ?? 60);
                  const deadlineMs = job.deadlineAt ? new Date(job.deadlineAt).getTime() : 0;
                  const remainingMs = deadlineMs - nowMs;
                  const isOverdue = job.status === 'claimed' && remainingMs <= 0;
                  const pctRemaining =
                    job.status === 'claimed'
                      ? Math.max(
                          0,
                          Math.min(100, Math.round((remainingMs / (limitMinutes * 60 * 1000)) * 100))
                        )
                      : 0;
                  const canClaim = job.status === 'open' || job.status === 'expired' || isOverdue;
                  const isClaimedByMe = job.claimedBy === activeActor;
                  const actorHasActiveJob = claimedJobs.some(
                    (cm) => cm.job?.claimedBy === activeActor && cm.id !== msg.id
                  );

                  return (
                    <div
                      key={msg.id}
                      className={`rounded-xl border p-4 space-y-3 transition-colors ${
                        job.status === 'open'
                          ? 'border-amber-500/50 bg-amber-500/5'
                          : job.status === 'completed'
                          ? 'border-emerald-500/35 bg-emerald-500/5'
                          : isOverdue
                          ? 'border-rose-500/50 bg-rose-500/10'
                          : 'border-sky-500/40 bg-sky-500/5'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 rounded-md bg-amber-500 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-950">
                            <Zap className="h-3 w-3" />
                            {job.code}
                          </span>
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                              job.priority === 'VIP'
                                ? 'border-purple-500/40 bg-purple-500/15 text-purple-300'
                                : job.priority === 'Gấp'
                                ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                                : 'border-slate-500/40 bg-slate-500/15 text-slate-300'
                            }`}
                          >
                            Ưu tiên: {job.priority}
                          </span>
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                              job.locationType === 'onsite'
                                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                                : 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                            }`}
                          >
                            {formatJobLocationLabel(job.locationType)}
                          </span>
                          {job.linkedTicketCode && (
                            <button
                              type="button"
                              onClick={() =>
                                onNavigate(
                                  job.locationType === 'onsite' && !job.receivedToShopAt
                                    ? 'quick-repair'
                                    : 'repair-workflow'
                                )
                              }
                              className="font-mono text-[11px] text-sky-400 hover:underline"
                            >
                              {job.locationType === 'onsite' && !job.receivedToShopAt
                                ? 'Sửa nhanh: '
                                : 'Phiếu: '}
                              {job.linkedTicketCode}
                            </button>
                          )}
                          {job.receivedToShopAt && (
                            <button
                              type="button"
                              onClick={() => onNavigate('repair-workflow')}
                              className="inline-flex items-center gap-1 rounded-md border border-emerald-500/45 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
                            >
                              <PackageCheck className="h-3 w-3" />
                              <span>Đã nhận máy về tiệm ({formatDateTime(job.receivedToShopAt)})</span>
                            </button>
                          )}
                          {job.scheduledAt && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-indigo-500/40 bg-indigo-500/15 px-2 py-0.5 text-[10px] font-semibold text-indigo-300">
                              <CalendarClock className="h-3 w-3" />
                              <span>Hẹn: {formatDateTime(job.scheduledAt)}</span>
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-400">
                          Đăng bởi <strong className="text-slate-200">{job.postedBy}</strong> ·{' '}
                          {formatDateTime(msg.createdAt)}
                        </span>
                      </div>

                      <div>
                        <div className="text-sm font-bold text-slate-900 dark:text-white">
                          {job.title}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                          Thiết bị: <strong>{job.deviceName}</strong> · Lỗi:{' '}
                          <span className="text-rose-400">{job.issue}</span>
                        </div>
                        {(job.customerName || job.customerPhone) && (
                          <div className="text-[11px] text-slate-300 mt-1 flex flex-wrap items-center gap-2">
                            <span>
                              Khách hàng: <strong className="text-amber-300">{job.customerName || 'Khách'}</strong>
                            </span>
                            {job.customerPhone && (
                              <span className="font-mono text-emerald-400">{job.customerPhone}</span>
                            )}
                            {job.calledCustomerAt && (
                              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                                ✓ Đã gọi lúc{' '}
                                {new Date(job.calledCustomerAt).toLocaleTimeString('vi-VN', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                                {job.callNote ? ` · ${job.callNote}` : ''}
                              </span>
                            )}
                          </div>
                        )}
                        {msg.content && (
                          <div className="text-[11px] text-slate-400 mt-1">{msg.content}</div>
                        )}
                        {job.deviceImages && job.deviceImages.length > 0 && (
                          <DeviceImageGallery
                            images={job.deviceImages}
                            altPrefix={`Ảnh ${job.deviceName}`}
                          />
                        )}
                        {(job.customerAddress || isSafeHttpUrl(job.mapUrl)) && (
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs">
                            <div className="flex items-center gap-1.5 text-slate-200 min-w-0">
                              <MapPin className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                              <span className="truncate">
                                {job.customerAddress || 'Vị trí khách hàng đã gắn bản đồ'}
                              </span>
                            </div>
                            {isSafeHttpUrl(job.mapUrl) && (
                              <a
                                href={job.mapUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-md bg-sky-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-sky-400 shrink-0"
                              >
                                <MapPin className="h-3 w-3" />
                                <span>Xem vị trí GG Map</span>
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                        )}

                        {/* Inline Call Logger */}
                        {loggingCallMsgId === msg.id && (
                          <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-2 text-xs">
                            <input
                              type="text"
                              value={callNoteDraft}
                              onChange={(e) => setCallNoteDraft(e.target.value)}
                              placeholder="Ghi chú cuộc gọi (VD: Khách hẹn 15h có nhà, đã báo giá)..."
                              className="flex-1 min-w-[180px] rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                updateChatJobMeta(msg.id, {
                                  calledCustomerAt: new Date().toISOString(),
                                  callNote: callNoteDraft.trim() || 'Đã liên hệ xác nhận khách',
                                });
                                setLoggingCallMsgId(null);
                                setCallNoteDraft('');
                              }}
                              className="rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                            >
                              Lưu đã gọi
                            </button>
                            <button
                              type="button"
                              onClick={() => setLoggingCallMsgId(null)}
                              className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-300"
                            >
                              Huỷ
                            </button>
                          </div>
                        )}

                        {/* Inline Appointment Time Editor (Thời gian đi & Thời gian xong) */}
                        {editingScheduleMsgId === msg.id && (
                          <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-indigo-500/35 bg-indigo-500/10 p-2.5 text-xs">
                            <label className="text-[11px] text-indigo-300 font-medium flex items-center gap-1">
                              <span>Đi lúc:</span>
                              <input
                                type="datetime-local"
                                value={scheduleGoDraft}
                                onChange={(e) => setScheduleGoDraft(e.target.value)}
                                className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-mono"
                              />
                            </label>
                            <label className="text-[11px] text-emerald-300 font-medium flex items-center gap-1">
                              <span>Xong lúc:</span>
                              <input
                                type="datetime-local"
                                value={scheduleFinishDraft}
                                onChange={(e) => setScheduleFinishDraft(e.target.value)}
                                className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-mono"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => {
                                updateChatJobMeta(msg.id, {
                                  scheduledAt: scheduleGoDraft
                                    ? new Date(scheduleGoDraft).toISOString()
                                    : '',
                                  scheduledGoAt: scheduleGoDraft
                                    ? new Date(scheduleGoDraft).toISOString()
                                    : '',
                                  scheduledFinishAt: scheduleFinishDraft
                                    ? new Date(scheduleFinishDraft).toISOString()
                                    : '',
                                });
                                setEditingScheduleMsgId(null);
                              }}
                              className="rounded bg-indigo-500 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-400"
                            >
                              Lưu lịch hẹn
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingScheduleMsgId(null)}
                              className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-300"
                            >
                              Huỷ
                            </button>
                          </div>
                        )}
                        {(job.scheduledGoAt || job.scheduledFinishAt || job.departedAt || job.queuedFor) && (
                          <div className="mt-1.5 flex flex-wrap gap-2 text-[11px]">
                            {job.scheduledGoAt && (
                              <span className="rounded bg-indigo-500/15 border border-indigo-500/30 px-2 py-0.5 text-indigo-300">
                                Hẹn đi: {formatDateTime(job.scheduledGoAt)}
                              </span>
                            )}
                            {job.scheduledFinishAt && (
                              <span className="rounded bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-emerald-300">
                                Hẹn xong: {formatDateTime(job.scheduledFinishAt)}
                              </span>
                            )}
                            {job.departedAt && (
                              <span className="rounded bg-sky-500/15 border border-sky-500/30 px-2 py-0.5 text-sky-300 font-semibold">
                                🚀 Đã đi ngay lúc {formatDateTime(job.departedAt)}
                              </span>
                            )}
                            {job.queuedFor && job.status === 'open' && (
                              <span className="rounded bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-amber-300 font-semibold">
                                ⏳ Đang nhận chờ cho: {job.queuedFor}
                                {job.queuedBy && job.queuedBy !== job.queuedFor
                                  ? ` (nhận giúp bởi ${job.queuedBy})`
                                  : ''}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* 1-Hour Countdown Bar when Claimed */}
                      {job.status === 'claimed' && (
                        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0e1523] p-3 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-1.5">
                              <Clock
                                className={`h-4 w-4 ${
                                  isOverdue ? 'text-rose-400' : 'text-sky-400'
                                }`}
                              />
                              <span>
                                Nhân viên nhận kèo:{' '}
                                <strong className="text-amber-400">{job.claimedBy}</strong>
                                {job.autoAssigned && job.autoAssignedReason && (
                                  <span className="ml-2 text-[11px] text-emerald-400">
                                    · {job.autoAssignedReason}
                                  </span>
                                )}
                              </span>
                            </div>
                            <span
                              className={`font-mono font-bold tabular-nums ${
                                isOverdue
                                  ? 'text-rose-400'
                                  : remainingMs < 15 * 60 * 1000
                                  ? 'text-amber-400'
                                  : 'text-emerald-400'
                              }`}
                            >
                              {isOverdue
                                ? 'QUÁ HẠN 1 TIẾNG (00:00)'
                                : `Còn lại: ${formatCountdownMs(remainingMs)}`}
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                isOverdue
                                  ? 'bg-rose-500'
                                  : remainingMs < 15 * 60 * 1000
                                  ? 'bg-amber-500'
                                  : 'bg-sky-500'
                              }`}
                              style={{ width: `${isOverdue ? 100 : pctRemaining}%` }}
                            />
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/70 dark:border-slate-800/70">
                        <div className="text-xs flex flex-wrap items-center gap-3">
                          <span>
                            Công kèo:{' '}
                            <strong className="font-mono text-emerald-400 tabular-nums">
                              {formatVnd(job.rewardAmount)}
                            </strong>
                          </span>
                          <span className="text-slate-400">
                            Hoa hồng NV:{' '}
                            <strong className="font-mono text-amber-400 tabular-nums">
                              {formatVnd(getEffectiveJobCommission(job, state.settings).amount)}
                            </strong>
                            {job.manualCommission !== undefined ? ' (Nhập tay)' : ' (Cố định)'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {job.customerPhone && (
                            <a
                              href={`tel:${job.customerPhone.replace(/[^0-9+]/g, '')}`}
                              onClick={() => {
                                setLoggingCallMsgId(msg.id);
                                setCallNoteDraft(job.callNote || '');
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20"
                            >
                              <PhoneCall className="h-3 w-3" />
                              <span>Gọi khách</span>
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setLoggingCallMsgId(loggingCallMsgId === msg.id ? null : msg.id);
                              setCallNoteDraft(job.callNote || '');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:border-emerald-400"
                          >
                            <PhoneCall className="h-3 w-3 text-emerald-400" />
                            <span>Log gọi</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingScheduleMsgId(
                                editingScheduleMsgId === msg.id ? null : msg.id
                              );
                              const toLocalInput = (iso?: string) => {
                                if (!iso) return '';
                                const d = new Date(iso);
                                const pad = (n: number) => String(n).padStart(2, '0');
                                return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
                              };
                              setScheduleGoDraft(toLocalInput(job.scheduledGoAt || job.scheduledAt));
                              setScheduleFinishDraft(toLocalInput(job.scheduledFinishAt));
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-300 hover:bg-indigo-500/20"
                          >
                            <CalendarClock className="h-3 w-3" />
                            <span>Hẹn giờ</span>
                          </button>
                          {job.locationType === 'onsite' &&
                            !job.receivedToShopAt &&
                            job.status !== 'completed' && (
                              <button
                                type="button"
                                onClick={() => receiveOnsiteJobToWorkflow(msg.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-amber-500/50 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-amber-300 hover:bg-amber-500 hover:text-slate-950"
                              >
                                <PackageCheck className="h-3.5 w-3.5" />
                                <span>Nhận máy về tiệm</span>
                              </button>
                            )}
                          {canClaim && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => claimChatJob(msg.id)}
                                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold ${
                                  actorHasActiveJob
                                    ? 'bg-indigo-500 text-white hover:bg-indigo-400'
                                    : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                                }`}
                              >
                                <Zap className="h-3.5 w-3.5" />
                                <span>
                                  {isOverdue
                                    ? `Nhận lại kèo quá hạn (${limitMinutes}p)`
                                    : actorHasActiveJob
                                    ? 'Nhận chờ (đang có 1 kèo)'
                                    : `Nhận kèo ngay (${limitMinutes}p)`}
                                </span>
                              </button>
                              {job.queuedFor && (isAdmin || job.queuedFor === activeActor) && (
                                <button
                                  type="button"
                                  onClick={() => cancelQueuedJob(msg.id)}
                                  className="rounded-lg border border-slate-500/40 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:bg-slate-800"
                                >
                                  Huỷ chờ
                                </button>
                              )}
                              {isAdmin && (
                                <div className="flex items-center gap-1">
                                  <select
                                    value={delegateStaffName}
                                    onChange={(e) => setDelegateStaffName(e.target.value)}
                                    className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] text-slate-200"
                                  >
                                    <option value="">Nhận giúp NV...</option>
                                    {state.staff
                                      .filter((s) => s.active)
                                      .map((s) => {
                                        const busy = claimedJobs.some(
                                          (cm) => cm.job?.claimedBy === s.name
                                        );
                                        return (
                                          <option key={s.id} value={s.name}>
                                            {s.name} {busy ? '(Đang giữ 1 kèo → Chờ)' : '(Rảnh)'}
                                          </option>
                                        );
                                      })}
                                  </select>
                                  {delegateStaffName && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        claimChatJob(msg.id, delegateStaffName);
                                        setDelegateStaffName('');
                                      }}
                                      className="rounded-lg bg-sky-500 px-2.5 py-1.5 text-[11px] font-semibold text-slate-950 hover:bg-sky-400"
                                    >
                                      Giao / Chờ
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          )}

                          {job.status === 'claimed' && (isClaimedByMe || isAdmin) && (
                            <>
                              {!job.departedAt && (
                                <button
                                  type="button"
                                  onClick={() => departJobNow(msg.id)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
                                >
                                  <Zap className="h-3.5 w-3.5" />
                                  <span>Đi ngay</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => completeChatJob(msg.id)}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Hoàn thành kèo</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  releaseOrReopenChatJob(
                                    msg.id,
                                    isOverdue ? 'Quá hạn 1 tiếng' : `${activeActor} nhả kèo`
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/15"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                <span>{isOverdue ? 'Thu hồi về Chat' : 'Nhả kèo'}</span>
                              </button>
                            </>
                          )}

                          {job.status === 'completed' && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-400">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Hoàn thành bởi {job.claimedBy}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                }

                const isMine = msg.senderName === activeActor;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                  >
                    <div className="text-[10px] text-slate-400 mb-0.5 px-1">
                      <strong className="text-slate-300">{msg.senderName}</strong> · {msg.senderRole} ·{' '}
                      {new Date(msg.createdAt).toLocaleTimeString('vi-VN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                    <div
                      className={`rounded-xl px-3.5 py-2 text-xs max-w-[82%] ${
                        isMine
                          ? 'bg-amber-500 text-slate-950 font-medium'
                          : 'border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#152033] text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      {msg.content}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={feedEndRef} />
          </div>

          {/* Chat Composer */}
          <form
            onSubmit={handleSendText}
            className="flex flex-wrap items-center gap-2 p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0e1523]"
          >
            <input
              type="text"
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              placeholder={`Nhắn tin trên kênh với tư cách ${activeActor}...`}
              className="flex-1 min-w-[200px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs focus:border-amber-500 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Gửi tin</span>
            </button>
          </form>

          {/* Claimed Jobs Staff List directly below Chat Box */}
          <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0b111b] p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-sky-400" />
                <span>Danh sách Nhân viên đang nhận kèo ({claimedJobs.length})</span>
              </h3>
              <span className="text-[11px] text-slate-400">
                Đồng bộ tự động với Tổng quan &amp; Bảng chấm công
              </span>
            </div>

            {claimedJobs.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-800 py-4 text-center text-[11px] text-slate-400">
                Chưa có nhân viên nào đang giữ kèo. Khi có kèo được nhận, danh sách sẽ hiển thị ngay tại đây.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {claimedJobs.map((m) => {
                  const job = m.job!;
                  const rem = job.deadlineAt ? new Date(job.deadlineAt).getTime() - nowMs : 0;
                  const overdue = rem <= 0;
                  return (
                    <div
                      key={`claimed-row-${m.id}`}
                      className={`rounded-lg border p-2.5 text-xs space-y-1.5 ${
                        overdue
                          ? 'border-rose-500/45 bg-rose-500/10'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-bold text-amber-400 truncate">{job.claimedBy}</span>
                          <span className="font-mono text-[10px] text-slate-400">({job.code})</span>
                        </div>
                        <span
                          className={`font-mono text-[11px] font-bold tabular-nums shrink-0 ${
                            overdue ? 'text-rose-400' : 'text-emerald-400'
                          }`}
                        >
                          {overdue ? 'QUÁ HẠN 1H' : formatCountdownMs(rem)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-700 dark:text-slate-200 truncate">
                        {job.title} · <span className="text-slate-400">{formatJobLocationLabel(job.locationType)}</span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
                        <span>
                          Khách: <strong className="text-slate-200">{job.customerName || '—'}</strong>
                          {job.customerPhone ? ` (${job.customerPhone})` : ''}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {job.receivedToShopAt && (
                            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300 font-semibold">
                              📦 Đã nhận về tiệm
                            </span>
                          )}
                          {job.scheduledAt && (
                            <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-indigo-300">
                              Hẹn {new Date(job.scheduledAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Panel: Active 1-Hour Timers & Quick Staff Switcher */}
        <div className="lg:col-span-4 space-y-4">
          {/* Active 1h Countdown Watchlist */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold flex items-center gap-2">
                <Clock className="h-4 w-4 text-amber-400" />
                <span>Kèo đang giới hạn 1 tiếng ({claimedJobs.length})</span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('staff')}
                className="text-[11px] font-semibold text-sky-400 hover:underline"
              >
                Khu Quản lý NV &rarr;
              </button>
            </div>

            {claimedJobs.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-800 py-6 text-center text-xs text-slate-400">
                Hiện chưa có kèo nào đang chạy đồng hồ 1 tiếng.
              </div>
            ) : (
              <div className="space-y-2.5">
                {claimedJobs.map((m) => {
                  const job = m.job!;
                  const rem = job.deadlineAt ? new Date(job.deadlineAt).getTime() - nowMs : 0;
                  const overdue = rem <= 0;
                  return (
                    <div
                      key={m.id}
                      className={`rounded-lg border p-3 space-y-2 text-xs ${
                        overdue
                          ? 'border-rose-500/50 bg-rose-500/10'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-amber-400">{job.code}</span>
                        <span
                          className={`font-mono font-bold tabular-nums ${
                            overdue ? 'text-rose-400' : 'text-emerald-400'
                          }`}
                        >
                          {overdue ? 'HẾT HẠN 1H' : formatCountdownMs(rem)}
                        </span>
                      </div>
                      <div className="font-semibold text-slate-900 dark:text-white truncate">
                        {job.title}
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span>Nhận bởi: <strong className="text-sky-300">{job.claimedBy}</strong></span>
                        {overdue && (
                          <AlertTriangle className="h-3.5 w-3.5 text-rose-400" />
                        )}
                      </div>
                      {isAdmin && (
                        <div className="flex gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => extendChatJobDeadline(m.id, 30)}
                            className="flex-1 rounded border border-slate-300 dark:border-slate-700 py-1 text-[10px] font-medium hover:border-amber-500"
                          >
                            +30 phút
                          </button>
                          <button
                            type="button"
                            onClick={() => releaseOrReopenChatJob(m.id, 'Admin thu hồi kèo')}
                            className="flex-1 rounded border border-rose-500/40 py-1 text-[10px] font-medium text-rose-300 hover:bg-rose-500/15"
                          >
                            Thu hồi kèo
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Live Team Availability Overview */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Users className="h-4 w-4 text-emerald-400" />
              <span>Trạng thái Đội ngũ Trực ca</span>
            </h2>
            <p className="text-[11px] text-slate-400">
              Bạn đang nhận kèo với tài khoản <strong className="text-amber-400">{currentUser?.staffName || activeActor}</strong>. Theo dõi ai đang rảnh tay hoặc đang giữ kèo bên dưới.
            </p>
            <div className="space-y-1.5">
              {state.staff
                .filter((s) => s.active)
                .map((s) => {
                  const activeCount = claimedJobs.filter((m) => m.job?.claimedBy === s.name).length;
                  const selected = activeActor === s.name;
                  return (
                    <div
                      key={s.id}
                      className={`w-full flex items-center justify-between rounded-lg border px-3 py-2 text-xs text-left ${
                        selected
                          ? 'border-amber-500 bg-amber-500/15 text-amber-300 font-semibold'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate flex items-center gap-1.5">
                          {s.role === 'Quản trị hệ thống' && (
                            <Shield className="h-3 w-3 text-amber-400 shrink-0" />
                          )}
                          <span>{s.name}</span>
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {s.role} ·{' '}
                          <span
                            className={
                              isCompanyLunchBreakActive(state.settings, new Date(nowMs)).active
                                ? 'text-amber-300'
                                : s.workStatus === 'onsite_job'
                                ? 'text-amber-400'
                                : s.workStatus === 'shop_job'
                                ? 'text-sky-400'
                                : 'text-emerald-400'
                            }
                          >
                            {isCompanyLunchBreakActive(state.settings, new Date(nowMs)).active
                              ? 'Nghỉ trưa (Cty Off)'
                              : (s.workStatus || 'idle') === 'idle'
                              ? `Rảnh ${formatIdleDuration(getStaffIdleMinutes(s, nowMs))}`
                              : formatWorkStatusLabel(s.workStatus)}
                          </span>
                        </div>
                      </div>
                      <span className="font-mono text-[11px] text-sky-400 shrink-0">
                        {activeCount} kèo
                      </span>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      </div>

      {/* Post Service Job Modal */}
      <Modal
        open={postJobOpen}
        onClose={() => setPostJobOpen(false)}
        title="Gửi Kèo Dịch Vụ lên Kênh Chat"
        subtitle="Nhân viên sẽ bấm tự nhận kèo · Mỗi kèo giới hạn xử lý trong vòng 1 tiếng"
        maxWidth="lg"
      >
        <form onSubmit={handleSubmitJob} className="space-y-3.5 text-xs">
          {/* Customer details are shared across jobs and the company directory. */}
          <div className="rounded-xl border border-emerald-500/30 bg-slate-50 dark:bg-[#0e1523] p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-emerald-400">
                Khách hàng đồng bộ toàn hệ thống
              </span>
              <select
                value={selectedCustomerId}
                onChange={(e) => handlePickExistingCustomer(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px]"
              >
                <option value="">— Chọn khách hàng ({state.customers.length}) —</option>
                {state.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {c.phone}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-medium text-slate-300 mb-1">Tên khách hàng</label>
                <input
                  type="text"
                  value={jobCustomerName}
                  onChange={(e) => setJobCustomerName(e.target.value)}
                  placeholder="VD: Anh Minh Dĩ An"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-300 mb-1">SĐT khách hàng</label>
                <input
                  type="text"
                  value={jobCustomerPhone}
                  onChange={(e) => setJobCustomerPhone(e.target.value)}
                  placeholder="09xx xxx xxx"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-300 mb-1">Địa chỉ khách hàng</label>
                <input
                  type="text"
                  value={jobCustomerAddress}
                  onChange={(e) => setJobCustomerAddress(e.target.value)}
                  placeholder="VD: 123 Nguyễn An Ninh, Dĩ An, Bình Dương"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block font-medium text-slate-300">Link Google Maps</label>
                  {jobCustomerAddress.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        const generated = sanitizeMapUrl(undefined, jobCustomerAddress);
                        if (generated) setJobMapUrl(generated);
                      }}
                      className="text-[10px] font-semibold text-amber-400 hover:underline"
                    >
                      Tạo từ địa chỉ
                    </button>
                  )}
                </div>
                <input
                  type="url"
                  value={jobMapUrl}
                  onChange={(e) => setJobMapUrl(e.target.value)}
                  placeholder="https://maps.app.goo.gl/..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                />
                <p className="mt-1 text-[10px] text-slate-500">
                  Link được lưu trong hồ sơ khách hàng, không bị thay đổi khi đăng kèo sau.
                </p>
              </div>
              <div>
                <label className="block font-medium text-slate-300 mb-1">
                  Thời gian hẹn khách
                </label>
                <input
                  type="datetime-local"
                  value={jobScheduledAt}
                  onChange={(e) => setJobScheduledAt(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-400 mb-1">
              Lấy nhanh từ phiếu sửa chữa đang xử lý (tuỳ chọn)
            </label>
            <select
              value={selectedRepairId}
              onChange={(e) => handlePickRepairTicket(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
            >
              <option value="">— Nhập kèo mới thủ công hoặc chọn phiếu sửa có sẵn —</option>
              {activeRepairs.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.code} · {r.deviceName} — {r.issue} ({r.customerName})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-400 mb-1">Tên kèo dịch vụ *</label>
            <input
              type="text"
              required
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="VD: Thay màn hình Asus Vivobook / Kiểm tra nguồn Dell..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-400 mb-1">Thiết bị *</label>
              <input
                type="text"
                required
                value={jobDevice}
                onChange={(e) => setJobDevice(e.target.value)}
                placeholder="VD: Dell Latitude 7420"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Mã phiếu liên kết (nếu có)</label>
              <input
                type="text"
                value={jobLinkedCode}
                onChange={(e) => setJobLinkedCode(e.target.value)}
                placeholder="SC-261204-002"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-400 mb-1">Mô tả tình trạng / Yêu cầu xử lý *</label>
            <input
              type="text"
              required
              value={jobIssue}
              onChange={(e) => setJobIssue(e.target.value)}
              placeholder="VD: Kiểm tra IC sạc, báo giá trong 30 phút..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
            />
          </div>

          <div className="space-y-2">
            <label className="flex items-center gap-1.5 font-medium text-slate-400">
              <Camera className="h-3.5 w-3.5 text-amber-400" />
              Ảnh thiết bị ({jobDeviceImages.length}/6)
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20">
              <Camera className="h-3.5 w-3.5" />
              Chọn / chụp ảnh
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={async (event) => {
                  const input = event.currentTarget;
                  const files = Array.from(input.files || []).slice(
                    0,
                    Math.max(0, 6 - jobDeviceImages.length)
                  );
                  try {
                    const compressed = await Promise.all(
                      files.map((file) => compressImageFile(file))
                    );
                    const savedImages = await uploadDeviceImagesToDrive(compressed, {
                      url: state.settings.googleDriveAppsScriptUrl,
                      apiKey: state.settings.googleDriveAppsScriptApiKey,
                    });
                    if (savedImages.length > 0) {
                      setJobDeviceImages((current) => [...current, ...savedImages].slice(0, 6));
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
            {jobDeviceImages.length > 0 && (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {jobDeviceImages.map((image, index) => (
                  <div
                    key={`job-image-${index}`}
                    className="group relative aspect-square overflow-hidden rounded-lg border border-slate-700"
                  >
                    <img
                      src={image}
                      alt={`Ảnh thiết bị ${index + 1}`}
                      className="h-full w-full cursor-pointer object-cover"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setJobDeviceImages((current) => current.filter((_, itemIndex) => itemIndex !== index))
                      }
                      className="absolute right-1 top-1 rounded-full bg-rose-600/90 px-1.5 text-sm font-bold text-white"
                      aria-label={`Xóa ảnh thiết bị ${index + 1}`}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-400 mb-1">Loại kèo (Cập nhật trạng thái NV)</label>
              <select
                value={jobLocationType}
                onChange={(e) => setJobLocationType(e.target.value as JobLocationType)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              >
                <option value="shop">Kèo tại tiệm</option>
                <option value="onsite">Kèo ngoài (tận nơi → tự vào Sửa nhanh)</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Mức độ ưu tiên</label>
              <select
                value={jobPriority}
                onChange={(e) =>
                  setJobPriority(e.target.value as ServiceJobData['priority'])
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              >
                <option value="Gấp">Gấp (Khách chờ lấy)</option>
                <option value="VIP">VIP (Khách thân thiết / Thợ)</option>
                <option value="Bình thường">Bình thường</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-400 mb-1">Công kèo / Thưởng dự kiến (đ)</label>
              <input
                type="number"
                min={0}
                step={50000}
                value={jobReward}
                onChange={(e) => setJobReward(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">
                Hoa hồng NV (Mặc định cố định:{' '}
                {formatVnd(
                  computeDefaultFixedCommission(jobLocationType, jobReward, state.settings)
                )}
                )
              </label>
              {canManageCommissions ? (
                <input
                  type="number"
                  min={0}
                  step={10000}
                  value={jobManualCommInput}
                  onChange={(e) => setJobManualCommInput(e.target.value)}
                  placeholder="Để trống = lấy mức cố định"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono tabular-nums"
                />
              ) : (
                <p className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-slate-400">
                  Áp dụng mức hoa hồng cố định
                </p>
              )}
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-400 mb-1">Ghi chú gửi lên chat</label>
            <input
              type="text"
              value={jobNote}
              onChange={(e) => setJobNote(e.target.value)}
              placeholder="Nhắn kèm cho anh em kỹ thuật..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPostJobOpen(false)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium"
            >
              Huỷ
            </button>
            <button
              type="submit"
              className="rounded-lg bg-amber-500 px-5 py-2 font-semibold text-slate-950 hover:bg-amber-400"
            >
              Đăng kèo lên Kênh Chat
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
