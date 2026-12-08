import {
  ErpState,
  JobLocationType,
  RepairTicket,
  ServiceJobData,
  StaffMember,
  StaffWorkStatus,
  StoreSettings,
} from '../types/erp';
import { formatVnd } from './format';
import {
  formatIdleDuration,
  getStaffIdleMinutes,
  isCompanyLunchBreakActive,
} from './dispatchAndSchedule';

export function formatWorkStatusLabel(status?: StaffWorkStatus): string {
  switch (status) {
    case 'shop_job':
      return 'Đang kèo tại tiệm';
    case 'onsite_job':
      return 'Đang kèo ngoài';
    case 'idle':
    default:
      return 'Đang rảnh tay';
  }
}

export function formatJobLocationLabel(loc?: JobLocationType): string {
  return loc === 'onsite' ? 'Kèo ngoài' : 'Tại tiệm';
}

export function computeDefaultFixedCommission(
  locationType: JobLocationType,
  rewardAmount: number,
  settings: StoreSettings,
  staffMember?: StaffMember
): number {
  if (settings.commissionMode === 'percent') {
    const pct = settings.commissionPercent ?? 30;
    return Math.max(0, Math.round((rewardAmount * pct) / 100));
  }
  if (locationType === 'onsite') {
    return (
      staffMember?.fixedCommissionOnsite ??
      settings.fixedOnsiteCommission ??
      100000
    );
  }
  return (
    staffMember?.fixedCommissionShop ??
    settings.fixedShopCommission ??
    50000
  );
}

export function getEffectiveJobCommission(
  job: ServiceJobData,
  settings: StoreSettings,
  staffMember?: StaffMember
): { amount: number; isManual: boolean; fixedRef: number } {
  const fixedRef =
    job.fixedCommission !== undefined
      ? job.fixedCommission
      : computeDefaultFixedCommission(
          job.locationType || 'shop',
          job.rewardAmount,
          settings,
          staffMember
        );
  if (job.manualCommission !== undefined) {
    return {
      amount: job.manualCommission,
      isManual: true,
      fixedRef,
    };
  }
  return {
    amount: fixedRef,
    isManual: false,
    fixedRef,
  };
}

function getLocalDateKey(isoStr?: string): string {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getLocalMonthKey(isoStr?: string): string {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${yyyy}-${mm}`;
}

export function buildJobLifecycleRealtimeDetail(
  job: ServiceJobData,
  staffName: string,
  kind: 'claimed' | 'auto_assigned' | 'completed',
  settings: StoreSettings,
  staffMember?: StaffMember
): { headline: string; details: string[] } {
  const locLabel = formatJobLocationLabel(job.locationType);
  const effComm = getEffectiveJobCommission(job, settings, staffMember);
  const commText = formatVnd(effComm.amount);

  if (kind === 'completed') {
    const completedAtMs = job.completedAt
      ? new Date(job.completedAt).getTime()
      : Date.now();
    const deadlineMs = job.deadlineAt ? new Date(job.deadlineAt).getTime() : 0;
    const timingStatus =
      deadlineMs > 0
        ? completedAtMs <= deadlineMs
          ? '✅ Đúng hạn 1 tiếng'
          : `⚠️ Quá hạn ${Math.max(1, Math.round((completedAtMs - deadlineMs) / 60000))} phút`
        : '✅ Đã hoàn tất';

    return {
      headline: `✅ HOÀN THÀNH KÈO ${job.code} — ${staffName}`,
      details: [
        `• Kèo: ${job.title} (${job.deviceName})`,
        `• Hình thức: ${locLabel} · ${timingStatus}`,
        `• Hoa hồng kèo: ${commText}${effComm.isManual ? ' (sửa tay)' : ' (cố định)'}`,
        `• Nhân viên ${staffName} đã trở về trạng thái Rảnh tay.`,
      ],
    };
  }

  const deadlineText = job.deadlineAt
    ? new Date(job.deadlineAt).toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '60 phút';

  const details: string[] = [
    `• Kèo: ${job.title} (${job.deviceName})`,
    `• Hình thức: ${locLabel} · Thời hạn 1h đến ${deadlineText}`,
    `• Công kèo: ${formatVnd(job.rewardAmount)} · Hoa hồng dự kiến: ${commText}`,
  ];
  if (job.customerAddress) {
    details.push(`• Địa chỉ khách: ${job.customerAddress}`);
  }
  if (job.mapUrl) {
    details.push(`• Bản đồ: ${job.mapUrl}`);
  }

  return {
    headline:
      kind === 'auto_assigned'
        ? `🤖 TỰ ĐỘNG CHIA KÈO ${job.code} → ${staffName}`
        : `⚡ NHẬN KÈO MỚI 1H: ${job.code} — ${staffName}`,
    details,
  };
}

const REPAIR_STEP_NAMES: Record<number, string> = {
  1: '1. Tiếp nhận máy',
  2: '2. Kiểm tra & Báo giá',
  3: '3. Đang sửa chữa',
  4: '4. Test lại máy (QC)',
  5: '5. Bàn giao & Bảo hành',
  6: '6. Chăm sóc sau bán',
};

const WARRANTY_STEP_NAMES: Record<number, string> = {
  1: '1. Tiếp nhận & Đối chiếu BH',
  2: '2. Kiểm tra lỗi lại',
  3: '3. Sửa / Đổi linh kiện BH',
  4: '4. QC & Bàn giao lại',
};

export function buildRepairRealtimeDetail(
  ticket: RepairTicket,
  eventLabel: string,
  actorName: string,
  extraNote?: string
): { headline: string; details: string[] } {
  const statusText =
    ticket.outcome === 'returned_unrepaired'
      ? 'Trả máy không sửa'
      : ticket.outcome === 'completed'
      ? `Đã bàn giao & Bảo hành (${ticket.warrantyMonths} tháng)`
      : ticket.waitingForParts
      ? `⏳ CHỜ LINH KIỆN${ticket.waitingPartName ? ` (${ticket.waitingPartName})` : ''}`
      : `Bước ${REPAIR_STEP_NAMES[ticket.step] || ticket.step}`;

  const modeText =
    ticket.serviceType === 'onsite'
      ? ticket.repairMode === 'workflow'
        ? '🛵 Tận nơi → Đã nhận về Quy trình'
        : '🛵 Sửa tận nơi (Sửa chữa nhanh)'
      : ticket.repairMode === 'quick'
      ? '⚡ Sửa chữa nhanh tại tiệm'
      : '🔧 Quy trình sửa chữa';

  const details: string[] = [
    `• Phiếu: ${ticket.code} — ${ticket.deviceName} (${ticket.color})`,
    `• Khách hàng: ${ticket.customerName} (${ticket.customerPhone})`,
    `• Phân luồng: ${modeText}`,
    `• Trạng thái mới: ${statusText}`,
    `• KTV phụ trách: ${ticket.technician} · Thao tác: ${actorName}`,
    `• Báo giá: ${formatVnd(ticket.quotedPrice)}${
      ticket.paidAmount > 0 ? ` · Đã thu: ${formatVnd(ticket.paidAmount)}` : ''
    }`,
  ];
  if (ticket.customerAddress) {
    details.push(`• Địa chỉ khách: ${ticket.customerAddress}`);
  }
  if (extraNote) {
    details.push(`• Ghi chú: ${extraNote}`);
  }

  return {
    headline: `${eventLabel}: ${ticket.code} — ${ticket.deviceName}`,
    details,
  };
}

export function buildWarrantyRealtimeDetail(
  ticket: RepairTicket,
  eventLabel: string,
  actorName: string
): { headline: string; details: string[] } {
  const stepText =
    ticket.outcome === 'completed'
      ? `✅ Hoàn tất & Giao lại máy BH (${ticket.warrantyMonths} tháng)`
      : `Bước ${WARRANTY_STEP_NAMES[ticket.warrantyStep || 1] || ticket.warrantyStep || 1}`;

  return {
    headline: `${eventLabel}: ${ticket.code} — ${ticket.deviceName}`,
    details: [
      `• Phiếu gốc: ${ticket.parentTicketCode || '—'} · Lỗi: ${ticket.issue}`,
      `• Khách hàng: ${ticket.customerName} (${ticket.customerPhone})`,
      `• Trạng thái BH: ${stepText}`,
      `• KTV: ${ticket.technician} · Người thao tác: ${actorName}`,
    ],
  };
}

export function buildRealtimeTelegramReport(
  state: ErpState,
  eventHeadline?: string,
  extraDetailLines?: string[]
): string {
  const now = new Date();
  const timeStr = now.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const dateStr = now.toLocaleDateString('vi-VN');

  const activeStaff = state.staff.filter((s) => s.active);
  const idleCount = activeStaff.filter(
    (s) => (s.workStatus || 'idle') === 'idle'
  ).length;
  const shopCount = activeStaff.filter((s) => s.workStatus === 'shop_job').length;
  const onsiteCount = activeStaff.filter(
    (s) => s.workStatus === 'onsite_job'
  ).length;

  const claimedJobs = state.chatMessages.filter(
    (m) => m.type === 'job' && m.job?.status === 'claimed'
  );
  const openJobs = state.chatMessages.filter(
    (m) => m.type === 'job' && m.job?.status === 'open'
  );

  const lunch = isCompanyLunchBreakActive(state.settings, now);

  const lines: string[] = [
    `📡 [${state.settings.storeName}] BÁO CÁO TRẠNG THÁI THỜI GIAN THỰC`,
    `🕒 ${timeStr} · ${dateStr}`,
  ];

  if (lunch.active) {
    lines.push(
      `☕ CẢ CÔNG TY ĐANG NGHỈ TRƯA (${lunch.startTime} - ${lunch.endTime}) — Tạm ngưng chia kèo tự động`
    );
  }

  if (eventHeadline) {
    lines.push(`🔔 Sự kiện: ${eventHeadline}`);
  }

  if (extraDetailLines && extraDetailLines.length > 0) {
    lines.push(...extraDetailLines);
  }

  lines.push('');
  lines.push(
    `👥 Nhân sự trực (${activeStaff.length}): 🟢 Rảnh tay: ${idleCount} | 🔧 Tại tiệm: ${shopCount} | 🛵 Kèo ngoài: ${onsiteCount}`
  );
  lines.push(
    `⚡ Kèo dịch vụ: ${claimedJobs.length} đang chạy 1h · ${openJobs.length} đang chờ nhận`
  );
  lines.push('');
  lines.push('📋 CHI TIẾT NHÂN VIÊN:');

  for (const s of activeStaff) {
    const status = s.workStatus || 'idle';
    const icon = lunch.active
      ? '☕'
      : status === 'onsite_job'
      ? '🛵'
      : status === 'shop_job'
      ? '🔧'
      : '🟢';
    const myActiveJobs = claimedJobs.filter((m) => m.job?.claimedBy === s.name);
    const jobHint = myActiveJobs
      .map((m) => {
        const j = m.job!;
        const remMin = j.deadlineAt
          ? Math.round((new Date(j.deadlineAt).getTime() - now.getTime()) / 60000)
          : 60;
        const timerText =
          remMin <= 0 ? 'QUÁ HẠN 1H' : `còn ${remMin}p`;
        return `${j.code} (${timerText})`;
      })
      .join(', ');

    const idleMin = status === 'idle' ? getStaffIdleMinutes(s, now.getTime()) : 0;
    const statusLabel = lunch.active
      ? 'Nghỉ trưa (Cty Off)'
      : status === 'idle'
      ? `${formatWorkStatusLabel(status)} (${formatIdleDuration(idleMin)})`
      : formatWorkStatusLabel(status);

    lines.push(
      `${icon} ${s.name} (${s.role}): ${statusLabel}${
        jobHint ? ` — ${jobHint}` : s.workStatusNote ? ` — ${s.workStatusNote}` : ''
      }`
    );
  }

  return lines.join('\n');
}

export function buildDailyTelegramReport(state: ErpState, dateStr: string): string {
  const includeCommission = state.settings.telegramIncludeCommission !== false;
  const jobs = state.chatMessages
    .filter((m) => m.type === 'job' && m.job)
    .map((m) => m.job!);

  const completedToday = jobs.filter(
    (j) =>
      j.status === 'completed' &&
      getLocalDateKey(j.completedAt || j.claimedAt) === dateStr
  );
  const shopJobsCount = completedToday.filter(
    (j) => (j.locationType || 'shop') === 'shop'
  ).length;
  const onsiteJobsCount = completedToday.filter(
    (j) => j.locationType === 'onsite'
  ).length;

  const repairsToday = state.repairs.filter(
    (r) =>
      r.outcome === 'completed' &&
      getLocalDateKey(r.updatedAt) === dateStr
  );
  const repairRevToday = repairsToday.reduce((s, r) => s + r.paidAmount, 0);

  const ordersToday = state.orders.filter(
    (o) => getLocalDateKey(o.createdAt) === dateStr
  );
  const salesRevToday = ordersToday.reduce((s, o) => s + o.total, 0);

  let totalCommissionToday = 0;
  const staffRows: string[] = [];

  for (const s of state.staff) {
    const myJobs = completedToday.filter((j) => j.claimedBy === s.name);
    if (myJobs.length === 0) continue;
    let myComm = 0;
    let manualCount = 0;
    for (const j of myJobs) {
      const eff = getEffectiveJobCommission(j, state.settings, s);
      myComm += eff.amount;
      if (eff.isManual) manualCount += 1;
    }
    totalCommissionToday += myComm;
    staffRows.push(
      `• ${s.name}: ${myJobs.length} kèo${
        includeCommission
          ? ` — Hoa hồng: ${formatVnd(myComm)}${
              manualCount > 0 ? ` (${manualCount} sửa tay)` : ''
            }`
          : ''
      }`
    );
  }

  const displayDate = dateStr.split('-').reverse().join('/');
  const lines: string[] = [
    `📊 [${state.settings.storeName}] TỔNG KẾT NGÀY ${displayDate}`,
    '',
    `✅ Kèo dịch vụ hoàn thành: ${completedToday.length} kèo (Tại tiệm: ${shopJobsCount} | Kèo ngoài: ${onsiteJobsCount})`,
    `🔧 Phiếu sửa bàn giao: ${repairsToday.length} máy · Doanh thu sửa: ${formatVnd(repairRevToday)}`,
    `🛒 Đơn bán lẻ / máy: ${ordersToday.length} đơn · Doanh thu bán: ${formatVnd(salesRevToday)}`,
    `💰 Tổng doanh thu ngày: ${formatVnd(repairRevToday + salesRevToday)}`,
  ];

  if (includeCommission) {
    lines.push(`💸 Tổng hoa hồng kèo ngày: ${formatVnd(totalCommissionToday)}`);
  }

  lines.push('');
  lines.push('👨‍🔧 CHI TIẾT THEO NHÂN VIÊN:');
  if (staffRows.length === 0) {
    lines.push('• Chưa có kèo hoàn thành trong ngày.');
  } else {
    lines.push(...staffRows);
  }

  return lines.join('\n');
}

export function buildMonthlyTelegramReport(state: ErpState, monthStr: string): string {
  const includeCommission = state.settings.telegramIncludeCommission !== false;
  const jobs = state.chatMessages
    .filter((m) => m.type === 'job' && m.job)
    .map((m) => m.job!);

  const completedMonth = jobs.filter(
    (j) =>
      j.status === 'completed' &&
      getLocalMonthKey(j.completedAt || j.claimedAt) === monthStr
  );
  const shopCount = completedMonth.filter(
    (j) => (j.locationType || 'shop') === 'shop'
  ).length;
  const onsiteCount = completedMonth.filter(
    (j) => j.locationType === 'onsite'
  ).length;

  const onTimeCount = completedMonth.filter((j) => {
    if (!j.deadlineAt || !j.completedAt) return true;
    return new Date(j.completedAt).getTime() <= new Date(j.deadlineAt).getTime();
  }).length;

  const repairsMonth = state.repairs.filter(
    (r) =>
      r.outcome === 'completed' &&
      getLocalMonthKey(r.updatedAt) === monthStr
  );
  const repairRevMonth = repairsMonth.reduce((s, r) => s + r.paidAmount, 0);

  const ordersMonth = state.orders.filter(
    (o) => getLocalMonthKey(o.createdAt) === monthStr
  );
  const salesRevMonth = ordersMonth.reduce((s, o) => s + o.total, 0);

  const expensesMonth = state.expenses
    .filter((e) => getLocalMonthKey(e.createdAt) === monthStr)
    .reduce((s, e) => s + e.amount, 0);

  let totalCommissionMonth = 0;
  const staffSummary: { name: string; count: number; comm: number; repairRev: number }[] = [];

  for (const s of state.staff) {
    const myJobs = completedMonth.filter((j) => j.claimedBy === s.name);
    let myComm = 0;
    for (const j of myJobs) {
      myComm += getEffectiveJobCommission(j, state.settings, s).amount;
    }
    const myRepairRev = repairsMonth
      .filter((r) => r.technician === s.name)
      .reduce((sum, r) => sum + r.paidAmount, 0);
    totalCommissionMonth += myComm;
    if (myJobs.length > 0 || myRepairRev > 0) {
      staffSummary.push({
        name: s.name,
        count: myJobs.length,
        comm: myComm,
        repairRev: myRepairRev,
      });
    }
  }

  staffSummary.sort((a, b) => b.comm - a.comm || b.repairRev - a.repairRev);

  const [yyyy, mm] = monthStr.split('-');
  const displayMonth = mm && yyyy ? `${mm}/${yyyy}` : monthStr;
  const onTimePct =
    completedMonth.length > 0
      ? Math.round((onTimeCount / completedMonth.length) * 100)
      : 100;

  const lines: string[] = [
    `📈 [${state.settings.storeName}] TỔNG KẾT THÁNG ${displayMonth}`,
    '',
    `✅ Kèo dịch vụ hoàn thành: ${completedMonth.length} kèo (Tại tiệm: ${shopCount} | Kèo ngoài: ${onsiteCount})`,
    `⏱ Tỷ lệ xong đúng hạn 1 tiếng: ${onTimePct}% (${onTimeCount}/${completedMonth.length})`,
    `🔧 Sửa chữa bàn giao: ${repairsMonth.length} máy · ${formatVnd(repairRevMonth)}`,
    `🛒 Bán lẻ / Máy: ${ordersMonth.length} đơn · ${formatVnd(salesRevMonth)}`,
    `🧾 Chi phí sửa chữa: ${formatVnd(expensesMonth)}`,
    `💰 Tổng doanh thu tháng: ${formatVnd(repairRevMonth + salesRevMonth)}`,
  ];

  if (includeCommission) {
    lines.push(`💸 Tổng hoa hồng kèo tháng: ${formatVnd(totalCommissionMonth)}`);
  }

  lines.push('');
  lines.push('🏆 BẢNG HOA HỒNG & HIỆU SUẤT NHÂN VIÊN:');
  if (staffSummary.length === 0) {
    lines.push('• Chưa có dữ liệu kèo hoặc sửa chữa trong tháng.');
  } else {
    staffSummary.forEach((row, idx) => {
      lines.push(
        `${idx + 1}. ${row.name}: ${row.count} kèo${
          includeCommission ? ` · Hoa hồng ${formatVnd(row.comm)}` : ''
        } · Doanh số sửa ${formatVnd(row.repairRev)}`
      );
    });
  }

  return lines.join('\n');
}

export function buildAttendanceEodTelegramReport(
  state: ErpState,
  record: {
    staffName: string;
    staffRole: string;
    date: string;
    checkInAt: string;
    checkOutAt?: string;
    workMinutes?: number;
    lateMinutes?: number;
    overtimeMinutes?: number;
    jobsCompletedCount?: number;
    shopJobsCount?: number;
    onsiteJobsCount?: number;
    commissionTotal?: number;
    note?: string;
  }
): string {
  const hrs = Math.floor((record.workMinutes || 0) / 60);
  const mins = (record.workMinutes || 0) % 60;
  const inTime = new Date(record.checkInAt).toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const outTime = record.checkOutAt
    ? new Date(record.checkOutAt).toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';

  const lines: string[] = [
    `🕘 [${state.settings.storeName}] CHẤM CÔNG CUỐI NGÀY (${record.date.split('-').reverse().join('/')})`,
    `👤 Nhân viên: ${record.staffName} (${record.staffRole})`,
    `⏰ Giờ vào: ${inTime} → Giờ ra: ${outTime} (Tổng ${hrs}g ${mins}p)`,
    `📌 Đi muộn: ${record.lateMinutes || 0} phút | Tăng ca: ${record.overtimeMinutes || 0} phút`,
    `🔧 Kèo xong hôm nay: ${record.jobsCompletedCount || 0} kèo (Tiệm ${record.shopJobsCount || 0} · Ngoài ${record.onsiteJobsCount || 0})`,
    `💸 Hoa hồng ngày: ${formatVnd(record.commissionTotal || 0)}`,
  ];

  if (record.note) {
    lines.push(`📝 Ghi chú: ${record.note}`);
  }

  return lines.join('\n');
}
