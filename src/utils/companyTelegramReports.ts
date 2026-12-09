import type {
  ErpState,
  JobLocationType,
  RepairTicket,
  ServiceJobData,
  StaffMember,
  StoreSettings,
} from '../types/erp.ts';
import { formatVnd } from './format.ts';
import {
  formatIdleDuration,
  getStaffIdleMinutes,
  isCompanyLunchBreakActive,
} from './dispatchAndSchedule.ts';

export interface TelegramBotCommandMeta {
  command: string;
  description: string;
  stageLabel: string;
  usageHint: string;
}

export const TELEGRAM_BOT_COMMANDS: TelegramBotCommandMeta[] = [
  {
    command: 'tongquan',
    description: 'Báo cáo tình trạng toàn bộ công ty',
    stageLabel: 'Toàn bộ Công ty',
    usageHint: 'Nhân sự, Kèo 1h, Sửa chữa, Chờ LK, Bảo hành, Kho & Doanh thu',
  },
  {
    command: 'nhansu',
    description: 'Trạng thái nhân viên rảnh tay, kèo tiệm/ngoài & nghỉ trưa',
    stageLabel: 'Nhân sự & Ca trực',
    usageHint: 'Ai đang rảnh >15p, đang kèo tại tiệm hay đi kèo ngoài',
  },
  {
    command: 'keo',
    description: 'Kèo dịch vụ chat 1 tiếng & tự động chia kèo',
    stageLabel: 'Kèo Chat 1h',
    usageHint: 'Kèo đang chờ, kèo đang chạy 1h (còn bao nhiêu phút/quá hạn)',
  },
  {
    command: 'suachua',
    description: 'Tình trạng sửa chữa 6 bước, Chờ linh kiện & lưu kho',
    stageLabel: 'Sửa chữa 6 bước',
    usageHint: 'Số lượng từng bước B1–B6, Chờ LK, phiếu đang sửa & lưu lâu',
  },
  {
    command: 'cholk',
    description: 'Danh sách máy đang Chờ linh kiện & mã linh kiện thiếu',
    stageLabel: 'Khâu Chờ linh kiện',
    usageHint: 'Phiếu đang đợi hàng, tên linh kiện cần đặt & tồn kho thấp',
  },
  {
    command: 'suanhanh',
    description: 'Sửa chữa nhanh & khách sửa tận nơi chờ nhận máy về',
    stageLabel: 'Sửa nhanh / Tận nơi',
    usageHint: 'Khách tận nơi đang xử lý & phiếu đã nhận về quy trình',
  },
  {
    command: 'baohanh',
    description: 'Quy trình bảo hành lỗi lại (4 bước)',
    stageLabel: 'Bảo hành lỗi lại',
    usageHint: 'Phiếu bảo hành đang xử lý theo từng bước & tỷ lệ hoàn tất',
  },
  {
    command: 'kho',
    description: 'Kho Laptop, PC lắp ráp & Linh kiện sắp hết',
    stageLabel: 'Kho Máy & Linh kiện',
    usageHint: 'Tồn Laptop, PC, máy lỗi thanh lý & cảnh báo hết linh kiện',
  },
  {
    command: 'laptop',
    description: 'Chi tiết kho Laptop sẵn bán, giữ cọc & máy lỗi',
    stageLabel: 'Kho Laptop',
    usageHint: 'Danh sách Laptop theo dòng máy, giá vốn & giá niêm yết',
  },
  {
    command: 'pc',
    description: 'Chi tiết kho PC lắp ráp & linh kiện cấu hình',
    stageLabel: 'Kho PC Lắp ráp',
    usageHint: 'Danh sách bộ PC lắp sẵn, giữ cọc & cấu hình nổi bật',
  },
  {
    command: 'mayin',
    description: 'Chi tiết kho Máy in sẵn bán & giá niêm yết',
    stageLabel: 'Kho Máy in',
    usageHint: 'Danh sách Máy in Canon, Brother, HP, Epson trong kho',
  },
  {
    command: 'camera',
    description: 'Chi tiết kho Camera an ninh WiFi / PoE trong kho',
    stageLabel: 'Kho Camera',
    usageHint: 'Danh sách Camera Ezviz, Imou, Hikvision, Dahua trong kho',
  },
  {
    command: 'chamcong',
    description: 'Bảng chấm công hôm nay & tổng hợp giờ làm tháng',
    stageLabel: 'Chấm công & Giờ làm',
    usageHint: 'Ai đã check-in, giờ vào/ra, đi muộn & tổng ngày công tháng',
  },
  {
    command: 'doanhthu',
    description: 'Doanh thu, chi phí & hoa hồng hôm nay và tháng này',
    stageLabel: 'Doanh thu & Tài chính',
    usageHint: 'Thu sửa chữa, bán máy/POS, chi phí & hoa hồng nhân viên',
  },
  {
    command: 'hoahong',
    description: 'Bảng chi tiết hoa hồng từng nhân viên (cố định & nhập tay)',
    stageLabel: 'Hoa hồng Nhân viên',
    usageHint: 'Tổng hợp số kèo tại tiệm/ngoài và tiền hoa hồng tháng này',
  },
  {
    command: 'khachhang',
    description: 'Khách hàng VIP, thợ thân thiết & công nợ chưa thu',
    stageLabel: 'Khách hàng & Công nợ',
    usageHint: 'Tổng khách, công nợ phải thu & top khách còn dư nợ',
  },
  {
    command: 'donhang',
    description: 'Đơn bán hàng POS / Máy & phiếu nhập kho gần đây',
    stageLabel: 'Đơn hàng & Nhập kho',
    usageHint: 'Đơn bán mới nhất hôm nay/tháng và lịch sử nhập hàng',
  },
  {
    command: 'nhatky',
    description: 'Xem 10 thao tác gần nhất trên toàn hệ thống',
    stageLabel: 'Nhật ký Hoạt động',
    usageHint: 'Ai vừa thao tác nhận máy, đổi bước, thanh toán, nhận kèo',
  },
  {
    command: 'nghitrua',
    description: 'Kiểm tra trạng thái nghỉ trưa cả công ty off',
    stageLabel: 'Nghỉ trưa Công ty',
    usageHint: 'Lịch nghỉ trưa, trạng thái khóa tự động chia kèo',
  },
  {
    command: 'tracuu',
    description: 'Tra cứu nhanh mã phiếu, SĐT, IMEI hoặc tên khách/máy',
    stageLabel: 'Tra cứu Nhanh',
    usageHint: 'Gõ: /tracuu <mã phiếu / SĐT / Serial / tên máy hoặc LK>',
  },
  {
    command: 'help',
    description: 'Xem danh sách tất cả câu lệnh theo từng khâu',
    stageLabel: 'Trợ giúp lệnh',
    usageHint: 'Hiển thị menu các lệnh nhanh trên Bot Telegram',
  },
];

const REPAIR_STEP_LABELS: Record<number, string> = {
  1: 'B1. Tiếp nhận',
  2: 'B2. KT & Báo giá',
  3: 'B3. Đang sửa',
  4: 'B4. QC Test 11 mục',
  5: 'B5. Bàn giao & BH',
  6: 'B6. CSKH sau bán',
};

const WARRANTY_STEP_LABELS: Record<number, string> = {
  1: 'B1. Tiếp nhận BH',
  2: 'B2. Kiểm tra lỗi lại',
  3: 'B3. Xử lý / Thay LK',
  4: 'B4. QC & Bàn giao BH',
};

function getLocalDateKeyFromDate(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getLocalMonthKeyFromDate(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${yyyy}-${mm}`;
}

function getLocalDateKey(isoStr?: string): string {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  return getLocalDateKeyFromDate(d);
}

function getLocalMonthKey(isoStr?: string): string {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  return getLocalMonthKeyFromDate(d);
}

function computeCommissionLocal(
  job: ServiceJobData,
  settings: StoreSettings,
  staffMember?: StaffMember
): number {
  if (job.manualCommission !== undefined) return job.manualCommission;
  if (job.fixedCommission !== undefined) return job.fixedCommission;
  if (settings.commissionMode === 'percent') {
    const pct = settings.commissionPercent ?? 30;
    return Math.max(0, Math.round((job.rewardAmount * pct) / 100));
  }
  const loc: JobLocationType = job.locationType || 'shop';
  if (loc === 'onsite') {
    return staffMember?.fixedCommissionOnsite ?? settings.fixedOnsiteCommission ?? 100000;
  }
  return staffMember?.fixedCommissionShop ?? settings.fixedShopCommission ?? 50000;
}

function formatClockTime(d: Date): string {
  return d.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function getJobRemainingText(job: ServiceJobData, nowMs: number): string {
  if (!job.deadlineAt) return '60p';
  const remMin = Math.round((new Date(job.deadlineAt).getTime() - nowMs) / 60000);
  if (remMin <= 0) return `QUÁ HẠN ${Math.abs(remMin)}p`;
  return `còn ${remMin}p`;
}

function countDaysOld(iso: string, nowMs: number): number {
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return 0;
  return Math.max(0, Math.floor((nowMs - ms) / 86400000));
}

export function buildFullCompanyTelegramReport(
  state: ErpState,
  now: Date = new Date()
): string {
  const nowMs = now.getTime();
  const todayKey = getLocalDateKeyFromDate(now);
  const monthKey = getLocalMonthKeyFromDate(now);
  const storeName = state.settings?.storeName || '2KCom';
  const lunch = isCompanyLunchBreakActive(state.settings, now);

  // 1. Staff
  const activeStaff = (state.staff || []).filter((s) => s.active);
  const idleStaff = activeStaff.filter((s) => (s.workStatus || 'idle') === 'idle');
  const shopStaff = activeStaff.filter((s) => s.workStatus === 'shop_job');
  const onsiteStaff = activeStaff.filter((s) => s.workStatus === 'onsite_job');
  const thresholdMin = Math.max(1, state.settings?.autoAssignIdleMinutes ?? 15);
  const eligibleIdle = idleStaff.filter(
    (s) => getStaffIdleMinutes(s, nowMs) >= thresholdMin
  );

  // 2. Chat Jobs
  const allJobs = (state.chatMessages || [])
    .filter((m) => m.type === 'job' && m.job)
    .map((m) => m.job!);
  const openJobs = allJobs.filter((j) => j.status === 'open');
  const claimedJobs = allJobs.filter((j) => j.status === 'claimed');
  const overdueJobs = claimedJobs.filter(
    (j) => j.deadlineAt && new Date(j.deadlineAt).getTime() <= nowMs
  );
  const completedJobsToday = allJobs.filter(
    (j) => j.status === 'completed' && getLocalDateKey(j.completedAt || j.claimedAt) === todayKey
  );

  // 3. Repairs & Storage (exclude active warranty claims from standard count if separated, or show clearly)
  const repairs = state.repairs || [];
  const standardActiveRepairs = repairs.filter(
    (r) => r.outcome === 'active' && !r.isWarrantyClaim
  );
  const waitingPartsRepairs = standardActiveRepairs.filter((r) => Boolean(r.waitingForParts));
  const onsiteQuickRepairs = standardActiveRepairs.filter(
    (r) => r.repairMode === 'quick' || r.serviceType === 'onsite'
  );
  const storageLongRepairs = standardActiveRepairs.filter(
    (r) => countDaysOld(r.createdAt, nowMs) >= 7
  );
  const repairsCompletedToday = repairs.filter(
    (r) => r.outcome === 'completed' && getLocalDateKey(r.updatedAt) === todayKey
  );

  // 4. Warranty Returns
  const warrantyTickets = repairs.filter((r) => r.isWarrantyClaim);
  const activeWarranty = warrantyTickets.filter((r) => r.outcome === 'active');

  // 5. Devices & Parts Inventory
  const devices = state.devices || [];
  const laptopAvail = devices.filter((d) => d.kind === 'laptop' && d.status === 'available');
  const laptopReserved = devices.filter((d) => d.kind === 'laptop' && d.status === 'reserved');
  const pcAvail = devices.filter((d) => d.kind === 'pc' && d.status === 'available');
  const pcReserved = devices.filter((d) => d.kind === 'pc' && d.status === 'reserved');
  const printerAvail = devices.filter((d) => d.kind === 'printer' && d.status === 'available');
  const cameraAvail = devices.filter((d) => d.kind === 'camera' && d.status === 'available');
  const defectiveDevices = devices.filter((d) => d.status === 'defective');
  const totalDeviceCost = [...laptopAvail, ...laptopReserved, ...pcAvail, ...pcReserved, ...printerAvail, ...cameraAvail].reduce(
    (sum, d) => sum + (d.costPrice || 0),
    0
  );

  const parts = state.parts || [];
  const lowStockParts = parts.filter((p) => p.qty <= p.minQty);

  // 6. Financials (Today & Month)
  const repairRevToday = repairsCompletedToday.reduce((s, r) => s + (r.paidAmount || 0), 0);
  const ordersToday = (state.orders || []).filter(
    (o) => getLocalDateKey(o.createdAt) === todayKey
  );
  const salesRevToday = ordersToday.reduce((s, o) => s + (o.total || 0), 0);
  const expensesToday = (state.expenses || [])
    .filter((e) => getLocalDateKey(e.createdAt) === todayKey)
    .reduce((s, e) => s + (e.amount || 0), 0);

  const repairsMonth = repairs.filter(
    (r) => r.outcome === 'completed' && getLocalMonthKey(r.updatedAt) === monthKey
  );
  const repairRevMonth = repairsMonth.reduce((s, r) => s + (r.paidAmount || 0), 0);
  const salesRevMonth = (state.orders || [])
    .filter((o) => getLocalMonthKey(o.createdAt) === monthKey)
    .reduce((s, o) => s + (o.total || 0), 0);
  const expensesMonth = (state.expenses || [])
    .filter((e) => getLocalMonthKey(e.createdAt) === monthKey)
    .reduce((s, e) => s + (e.amount || 0), 0);

  const staffByName = new Map(activeStaff.map((s) => [s.name, s]));
  const commToday = completedJobsToday.reduce(
    (sum, j) =>
      sum + computeCommissionLocal(j, state.settings, j.claimedBy ? staffByName.get(j.claimedBy) : undefined),
    0
  );

  const stepSummary = ([1, 2, 3, 4, 5, 6] as const)
    .map((step) => {
      const cnt = standardActiveRepairs.filter((r) => !r.waitingForParts && r.step === step).length;
      return cnt > 0 ? `B${step}:${cnt}` : '';
    })
    .filter(Boolean)
    .join(' · ');

  const lines: string[] = [
    `🏢 [${storeName}] TÌNH TRẠNG TOÀN BỘ CÔNG TY`,
    `🕒 ${formatClockTime(now)} · ${now.toLocaleDateString('vi-VN')}`,
    lunch.active
      ? `☕ Trạng thái Cty: NGHỈ TRƯA (${lunch.startTime}–${lunch.endTime}) · Tạm dừng chia kèo`
      : `⚡ Trạng thái Cty: ĐANG HOẠT ĐỘNG · Tự động chia kèo ${
          state.settings?.autoAssignEnabled !== false ? `BẬT (≥${thresholdMin}p)` : 'TẮT'
        }`,
    '',
    `1️⃣ NHÂN SỰ (${activeStaff.length} trực):`,
    `• 🟢 Rảnh: ${idleStaff.length} (${eligibleIdle.length} rảnh ≥${thresholdMin}p) | 🔧 Tiệm: ${shopStaff.length} | 🛵 Ngoài: ${onsiteStaff.length}`,
    '',
    `2️⃣ KÈO DỊCH VỤ (1 TIẾNG):`,
    `• Chờ nhận: ${openJobs.length} | Đang làm: ${claimedJobs.length}${
      overdueJobs.length > 0 ? ` (⚠️ Quá hạn: ${overdueJobs.length})` : ''
    } | Xong hôm nay: ${completedJobsToday.length}`,
    '',
    `3️⃣ SỬA CHỮA 6 BƯỚC, CHỜ LINH KIỆN & TẬN NƠI:`,
    `• Đang xử lý: ${standardActiveRepairs.length} máy${
      stepSummary ? ` (${stepSummary})` : ''
    } | ⏳ Chờ LK: ${waitingPartsRepairs.length} | 🛵 Sửa nhanh/tận nơi: ${onsiteQuickRepairs.length}`,
    `• Lưu kho ≥7 ngày: ${storageLongRepairs.length} máy | Bàn giao hôm nay: ${repairsCompletedToday.length} máy`,
    '',
    `4️⃣ BẢO HÀNH LỖI LẠI:`,
    `• Đang xử lý BH: ${activeWarranty.length} phiếu | Tổng hồ sơ BH: ${warrantyTickets.length}`,
    '',
    `5️⃣ KHO MÁY & LINH KIỆN:`,
    `• 💻 Laptop: ${laptopAvail.length} sẵn bán${
      laptopReserved.length ? ` (${laptopReserved.length} giữ cọc)` : ''
    } | 🖥 PC: ${pcAvail.length} sẵn bán${
      pcReserved.length ? ` (${pcReserved.length} giữ cọc)` : ''
    }`,
    `• 🖨 Máy in: ${printerAvail.length} sẵn bán | 📷 Camera: ${cameraAvail.length} sẵn bán`,
    `• Giá trị tồn máy: ${formatVnd(totalDeviceCost)} | Máy lỗi/thanh lý: ${defectiveDevices.length}`,
    `• 🧩 Linh kiện: ${parts.length} mã | ⚠️ Sắp hết/Hết hàng: ${lowStockParts.length} mã`,
  ];

  if (lowStockParts.length > 0) {
    const topLow = lowStockParts
      .slice(0, 3)
      .map((p) => `${p.name} (${p.qty})`)
      .join(', ');
    lines.push(`   ↳ Cần nhập: ${topLow}${lowStockParts.length > 3 ? '...' : ''}`);
  }

  lines.push('');
  lines.push(`6️⃣ TÀI CHÍNH HÔM NAY & THÁNG ${now.getMonth() + 1}/${now.getFullYear()}:`);
  lines.push(
    `• Hôm nay: Thu ${formatVnd(repairRevToday + salesRevToday)} (Sửa ${formatVnd(
      repairRevToday
    )} + Bán ${formatVnd(salesRevToday)}) · Chi ${formatVnd(expensesToday)} · HH kèo ${formatVnd(
      commToday
    )}`
  );
  lines.push(
    `• Tháng này: Thu ${formatVnd(repairRevMonth + salesRevMonth)} · Chi phí ${formatVnd(
      expensesMonth
    )} · Lãi gộp ước tính ${formatVnd(repairRevMonth + salesRevMonth - expensesMonth)}`
  );
  lines.push('');
  lines.push(
    '💡 Lệnh chi tiết: /nhansu /keo /suachua /cholk /suanhanh /baohanh /kho /laptop /pc /doanhthu /hoahong /khachhang /donhang /nhatky /nghitrua /tracuu /help'
  );

  return lines.join('\n').slice(0, 4096);
}

export function buildStaffStageReport(state: ErpState, now: Date = new Date()): string {
  const nowMs = now.getTime();
  const storeName = state.settings?.storeName || '2KCom';
  const lunch = isCompanyLunchBreakActive(state.settings, now);
  const activeStaff = (state.staff || []).filter((s) => s.active);
  const claimedJobs = (state.chatMessages || []).filter(
    (m) => m.type === 'job' && m.job?.status === 'claimed'
  );
  const thresholdMin = Math.max(1, state.settings?.autoAssignIdleMinutes ?? 15);

  const idleCount = activeStaff.filter((s) => (s.workStatus || 'idle') === 'idle').length;
  const shopCount = activeStaff.filter((s) => s.workStatus === 'shop_job').length;
  const onsiteCount = activeStaff.filter((s) => s.workStatus === 'onsite_job').length;

  const lines: string[] = [
    `👥 [${storeName}] TRẠNG THÁI NHÂN SỰ (${activeStaff.length} người)`,
    `🕒 ${formatClockTime(now)} · ${now.toLocaleDateString('vi-VN')}`,
    lunch.active
      ? `☕ CẢ CÔNG TY ĐANG NGHỈ TRƯA (${lunch.startTime}–${lunch.endTime})`
      : `🟢 Rảnh: ${idleCount} | 🔧 Tại tiệm: ${shopCount} | 🛵 Kèo ngoài: ${onsiteCount}`,
    '',
  ];

  for (const s of activeStaff) {
    const st = s.workStatus || 'idle';
    const icon = lunch.active
      ? '☕'
      : st === 'onsite_job'
      ? '🛵'
      : st === 'shop_job'
      ? '🔧'
      : '🟢';
    const myJobs = claimedJobs
      .map((m) => m.job!)
      .filter((j) => j.claimedBy === s.name)
      .map((j) => `${j.code} (${getJobRemainingText(j, nowMs)})`)
      .join(', ');

    if (lunch.active) {
      lines.push(`${icon} ${s.name} (${s.role}): Nghỉ trưa cả Cty Off`);
    } else if (st === 'idle') {
      const idleMin = getStaffIdleMinutes(s, nowMs);
      const readyFlag =
        idleMin >= thresholdMin &&
        (state.settings?.autoAssignIncludeAllRoles || s.role === 'Kỹ thuật viên')
          ? ' ⚡Sẵn sàng chia kèo'
          : '';
      lines.push(
        `${icon} ${s.name} (${s.role}): Rảnh ${formatIdleDuration(idleMin)}${readyFlag}`
      );
    } else {
      const label = st === 'onsite_job' ? 'Đang kèo ngoài' : 'Đang kèo tại tiệm';
      lines.push(
        `${icon} ${s.name} (${s.role}): ${label}${
          myJobs ? ` — ${myJobs}` : s.workStatusNote ? ` — ${s.workStatusNote}` : ''
        }`
      );
    }
  }

  return lines.join('\n').slice(0, 4096);
}

export function buildJobsStageReport(state: ErpState, now: Date = new Date()): string {
  const nowMs = now.getTime();
  const todayKey = getLocalDateKeyFromDate(now);
  const storeName = state.settings?.storeName || '2KCom';
  const lunch = isCompanyLunchBreakActive(state.settings, now);
  const jobs = (state.chatMessages || [])
    .filter((m) => m.type === 'job' && m.job)
    .map((m) => m.job!);

  const openJobs = jobs.filter((j) => j.status === 'open');
  const claimedJobs = jobs.filter((j) => j.status === 'claimed');
  const completedToday = jobs.filter(
    (j) => j.status === 'completed' && getLocalDateKey(j.completedAt || j.claimedAt) === todayKey
  );
  const thresholdMin = Math.max(1, state.settings?.autoAssignIdleMinutes ?? 15);

  const lines: string[] = [
    `⚡ [${storeName}] TÌNH TRẠNG KÈO CHAT (GIỚI HẠN 1 TIẾNG)`,
    `🕒 ${formatClockTime(now)} · Tự động chia: ${
      lunch.active
        ? 'Tạm dừng (Nghỉ trưa)'
        : state.settings?.autoAssignEnabled !== false
        ? `BẬT (rảnh ≥${thresholdMin}p)`
        : 'TẮT'
    }`,
    `📌 Chờ nhận: ${openJobs.length} | Đang chạy 1h: ${claimedJobs.length} | Xong hôm nay: ${completedToday.length}`,
  ];

  lines.push('');
  lines.push('🟡 KÈO ĐANG CHỜ NHẬN:');
  if (openJobs.length === 0) {
    lines.push('• Không có kèo nào đang chờ.');
  } else {
    for (const j of openJobs.slice(0, 8)) {
      const loc = j.locationType === 'onsite' ? '🛵 Kèo ngoài' : '🏪 Tại tiệm';
      lines.push(
        `• ${j.code} [${loc}] ${j.title} — Công ${formatVnd(j.rewardAmount)}${
          j.customerAddress ? ` (${j.customerAddress})` : ''
        }`
      );
    }
  }

  lines.push('');
  lines.push('⏱ KÈO ĐANG THỰC HIỆN (1H):');
  if (claimedJobs.length === 0) {
    lines.push('• Chưa có kèo nào đang chạy.');
  } else {
    for (const j of claimedJobs.slice(0, 10)) {
      const loc = j.locationType === 'onsite' ? 'Ngoài' : 'Tiệm';
      lines.push(
        `• ${j.code} (${j.claimedBy || '—'} · ${loc}): ${j.title} — ${getJobRemainingText(
          j,
          nowMs
        )}`
      );
    }
  }

  if (completedToday.length > 0) {
    lines.push('');
    lines.push(`✅ ĐÃ XONG HÔM NAY (${completedToday.length}):`);
    for (const j of completedToday.slice(0, 6)) {
      lines.push(`• ${j.code} — ${j.claimedBy || '—'} (${j.title})`);
    }
  }

  return lines.join('\n').slice(0, 4096);
}

export function buildRepairsStageReport(state: ErpState, now: Date = new Date()): string {
  const nowMs = now.getTime();
  const todayKey = getLocalDateKeyFromDate(now);
  const storeName = state.settings?.storeName || '2KCom';
  const repairs = (state.repairs || []).filter((r) => !r.isWarrantyClaim);
  const active = repairs.filter((r) => r.outcome === 'active');
  const waitingParts = active.filter((r) => Boolean(r.waitingForParts));
  const completedToday = repairs.filter(
    (r) => r.outcome === 'completed' && getLocalDateKey(r.updatedAt) === todayKey
  );
  const longStorage = active.filter((r) => countDaysOld(r.createdAt, nowMs) >= 7);

  const lines: string[] = [
    `🔧 [${storeName}] KHÂU SỬA CHỮA 6 BƯỚC & CHỜ LINH KIỆN`,
    `🕒 ${formatClockTime(now)} · Đang xử lý: ${active.length} máy | ⏳ Chờ LK: ${waitingParts.length} | Lưu kho ≥7 ngày: ${longStorage.length} | Giao hôm nay: ${completedToday.length}`,
    '',
    '📊 PHÂN BỔ THEO TỪNG KHÂU:',
    `• ⏳ Chờ linh kiện: ${waitingParts.length} máy`,
  ];

  for (const step of [1, 2, 3, 4, 5, 6] as const) {
    const count = active.filter((r) => !r.waitingForParts && r.step === step).length;
    lines.push(`• ${REPAIR_STEP_LABELS[step]}: ${count} máy`);
  }

  if (active.length > 0) {
    lines.push('');
    lines.push('📋 TOP PHIẾU ĐANG SỬA:');
    for (const r of active.slice(0, 8)) {
      const days = countDaysOld(r.createdAt, nowMs);
      const stageTag = r.waitingForParts
        ? `⏳Chờ LK${r.waitingPartName ? `: ${r.waitingPartName}` : ''}`
        : `B${r.step}`;
      lines.push(
        `• ${r.code} [${stageTag}] ${r.deviceName} — Khách: ${r.customerName} (KTV: ${
          r.technician || 'Chưa gán'
        }${days >= 5 ? ` · Lưu ${days} ngày` : ''})`
      );
    }
  }

  return lines.join('\n').slice(0, 4096);
}

export function buildWarrantyStageReport(state: ErpState, now: Date = new Date()): string {
  const storeName = state.settings?.storeName || '2KCom';
  const allWarranty = (state.repairs || []).filter((r) => r.isWarrantyClaim);
  const active = allWarranty.filter((r) => r.outcome === 'active');
  const completed = allWarranty.filter((r) => r.outcome === 'completed');

  const lines: string[] = [
    `🛡️ [${storeName}] KHÂU BẢO HÀNH LỖI LẠI (4 BƯỚC)`,
    `🕒 ${formatClockTime(now)} · Đang bảo hành: ${active.length} | Đã trả máy: ${completed.length}`,
    '',
  ];

  for (const step of [1, 2, 3, 4] as const) {
    const count = active.filter((r) => (r.warrantyStep || 1) === step).length;
    lines.push(`• ${WARRANTY_STEP_LABELS[step]}: ${count} phiếu`);
  }

  if (active.length > 0) {
    lines.push('');
    lines.push('📋 PHIẾU BẢO HÀNH ĐANG XỬ LÝ:');
    for (const r of active.slice(0, 8)) {
      lines.push(
        `• ${r.code} (Gốc: ${r.parentTicketCode || '—'}) [B${r.warrantyStep || 1}] ${
          r.deviceName
        } — ${r.customerName} | Lỗi: ${r.issue}`
      );
    }
  } else {
    lines.push('');
    lines.push('✅ Hiện không có máy bảo hành lỗi lại tồn đọng.');
  }

  return lines.join('\n').slice(0, 4096);
}

export function buildInventoryStageReport(state: ErpState, now: Date = new Date()): string {
  const storeName = state.settings?.storeName || '2KCom';
  const devices = state.devices || [];
  const laptopAvail = devices.filter((d) => d.kind === 'laptop' && d.status === 'available');
  const laptopReserved = devices.filter((d) => d.kind === 'laptop' && d.status === 'reserved');
  const pcAvail = devices.filter((d) => d.kind === 'pc' && d.status === 'available');
  const pcReserved = devices.filter((d) => d.kind === 'pc' && d.status === 'reserved');
  const defective = devices.filter((d) => d.status === 'defective');
  const soldCount = devices.filter((d) => d.status === 'sold').length;

  const laptopCost = [...laptopAvail, ...laptopReserved].reduce(
    (s, d) => s + (d.costPrice || 0),
    0
  );
  const pcCost = [...pcAvail, ...pcReserved].reduce((s, d) => s + (d.costPrice || 0), 0);

  const parts = state.parts || [];
  const totalPartsQty = parts.reduce((s, p) => s + (p.qty || 0), 0);
  const partsCost = parts.reduce((s, p) => s + (p.qty || 0) * (p.costPrice || 0), 0);
  const outOfStock = parts.filter((p) => p.qty <= 0);
  const lowStock = parts.filter((p) => p.qty > 0 && p.qty <= p.minQty);

  const lines: string[] = [
    `📦 [${storeName}] KHO MÁY & LINH KIỆN`,
    `🕒 ${formatClockTime(now)}`,
    '',
    '💻 KHO LAPTOP & PC:',
    `• Laptop sẵn bán: ${laptopAvail.length} (Giữ cọc: ${laptopReserved.length}) · Vốn: ${formatVnd(laptopCost)}`,
    `• PC lắp ráp sẵn bán: ${pcAvail.length} (Giữ cọc: ${pcReserved.length}) · Vốn: ${formatVnd(pcCost)}`,
    `• Máy lỗi/thanh lý: ${defective.length} | Đã bán tổng: ${soldCount}`,
    '',
    '🧩 KHO LINH KIỆN & PHỤ KIỆN:',
    `• Tổng mã hàng: ${parts.length} | Tổng SL tồn: ${totalPartsQty} | Giá trị vốn: ${formatVnd(partsCost)}`,
    `• Hết hàng (=0): ${outOfStock.length} mã | Sắp hết (≤ định mức): ${lowStock.length} mã`,
  ];

  const needRestock = [...outOfStock, ...lowStock];
  if (needRestock.length > 0) {
    lines.push('');
    lines.push('⚠️ DANH SÁCH CẦN NHẬP THÊM:');
    for (const p of needRestock.slice(0, 10)) {
      lines.push(`• [${p.sku}] ${p.name}: còn ${p.qty} ${p.unit} (tối thiểu ${p.minQty})`);
    }
    if (needRestock.length > 10) {
      lines.push(`• ... và ${needRestock.length - 10} mã khác.`);
    }
  }

  return lines.join('\n').slice(0, 4096);
}

export function buildRevenueStageReport(state: ErpState, now: Date = new Date()): string {
  const todayKey = getLocalDateKeyFromDate(now);
  const monthKey = getLocalMonthKeyFromDate(now);
  const storeName = state.settings?.storeName || '2KCom';
  const staffMap = new Map((state.staff || []).map((s) => [s.name, s]));

  const repairs = state.repairs || [];
  const orders = state.orders || [];
  const expenses = state.expenses || [];
  const jobs = (state.chatMessages || [])
    .filter((m) => m.type === 'job' && m.job)
    .map((m) => m.job!);

  const repairsToday = repairs.filter(
    (r) => r.outcome === 'completed' && getLocalDateKey(r.updatedAt) === todayKey
  );
  const repairRevToday = repairsToday.reduce((s, r) => s + (r.paidAmount || 0), 0);
  const ordersToday = orders.filter((o) => getLocalDateKey(o.createdAt) === todayKey);
  const salesRevToday = ordersToday.reduce((s, o) => s + (o.total || 0), 0);
  const expensesToday = expenses
    .filter((e) => getLocalDateKey(e.createdAt) === todayKey)
    .reduce((s, e) => s + (e.amount || 0), 0);
  const jobsToday = jobs.filter(
    (j) => j.status === 'completed' && getLocalDateKey(j.completedAt || j.claimedAt) === todayKey
  );
  const commToday = jobsToday.reduce(
    (sum, j) =>
      sum +
      computeCommissionLocal(
        j,
        state.settings,
        j.claimedBy ? staffMap.get(j.claimedBy) : undefined
      ),
    0
  );

  const repairsMonth = repairs.filter(
    (r) => r.outcome === 'completed' && getLocalMonthKey(r.updatedAt) === monthKey
  );
  const repairRevMonth = repairsMonth.reduce((s, r) => s + (r.paidAmount || 0), 0);
  const ordersMonth = orders.filter((o) => getLocalMonthKey(o.createdAt) === monthKey);
  const salesRevMonth = ordersMonth.reduce((s, o) => s + (o.total || 0), 0);
  const expensesMonth = expenses
    .filter((e) => getLocalMonthKey(e.createdAt) === monthKey)
    .reduce((s, e) => s + (e.amount || 0), 0);
  const jobsMonth = jobs.filter(
    (j) =>
      j.status === 'completed' && getLocalMonthKey(j.completedAt || j.claimedAt) === monthKey
  );
  const commMonth = jobsMonth.reduce(
    (sum, j) =>
      sum +
      computeCommissionLocal(
        j,
        state.settings,
        j.claimedBy ? staffMap.get(j.claimedBy) : undefined
      ),
    0
  );

  const totalDebtReceivable = (state.customers || []).reduce(
    (s, c) => s + Math.max(0, (c.totalSpent || 0) - (c.totalPaid || 0)),
    0
  );

  const lines: string[] = [
    `💰 [${storeName}] DOANH THU, CHI PHÍ & HOA HỒNG`,
    `🕒 ${formatClockTime(now)} · ${now.toLocaleDateString('vi-VN')}`,
    '',
    `📅 HÔM NAY (${now.toLocaleDateString('vi-VN')}):`,
    `• Thu sửa chữa (${repairsToday.length} máy): ${formatVnd(repairRevToday)}`,
    `• Thu bán máy / POS (${ordersToday.length} đơn): ${formatVnd(salesRevToday)}`,
    `• Tổng doanh thu ngày: ${formatVnd(repairRevToday + salesRevToday)}`,
    `• Chi phí ngày: ${formatVnd(expensesToday)} | Hoa hồng kèo (${jobsToday.length}): ${formatVnd(commToday)}`,
    '',
    `📈 THÁNG ${now.getMonth() + 1}/${now.getFullYear()}:`,
    `• Thu sửa chữa (${repairsMonth.length} máy): ${formatVnd(repairRevMonth)}`,
    `• Thu bán máy / POS (${ordersMonth.length} đơn): ${formatVnd(salesRevMonth)}`,
    `• Tổng doanh thu tháng: ${formatVnd(repairRevMonth + salesRevMonth)}`,
    `• Tổng chi phí tháng: ${formatVnd(expensesMonth)}`,
    `• Tổng hoa hồng kèo tháng (${jobsMonth.length} kèo): ${formatVnd(commMonth)}`,
    `• Ước tính sau chi phí & hoa hồng: ${formatVnd(
      repairRevMonth + salesRevMonth - expensesMonth - commMonth
    )}`,
    `• Công nợ khách chưa thu: ${formatVnd(totalDebtReceivable)}`,
  ];

  return lines.join('\n').slice(0, 4096);
}

export function buildLunchStageReport(state: ErpState, now: Date = new Date()): string {
  const storeName = state.settings?.storeName || '2KCom';
  const lunch = isCompanyLunchBreakActive(state.settings, now);

  const lines: string[] = [
    `☕ [${storeName}] TRẠNG THÁI GIỜ NGHỈ TRƯA CÔNG TY`,
    `🕒 ${formatClockTime(now)}`,
    '',
    `• Trạng thái hiện tại: ${
      lunch.active
        ? lunch.mode === 'manual'
          ? '🔴 ĐANG OFF TOÀN CÔNG TY (Bật tay)'
          : `🔴 ĐANG NGHỈ TRƯA THEO LỊCH (${lunch.startTime}–${lunch.endTime}, còn ${lunch.minutesRemaining}p)`
        : '🟢 ĐANG LÀM VIỆC BÌNH THƯỜNG'
    }`,
    `• Lịch nghỉ trưa tự động: ${
      state.settings?.lunchBreakEnabled ? `BẬT (${lunch.startTime} – ${lunch.endTime})` : 'TẮT'
    }`,
    `• Chế độ chia kèo tự động (>15p rảnh): ${
      lunch.active
        ? 'Tạm ngưng trong giờ nghỉ trưa'
        : state.settings?.autoAssignEnabled !== false
        ? 'Đang hoạt động'
        : 'Đang tắt'
    }`,
    `• Ghi chú: ${lunch.note}`,
  ];

  return lines.join('\n').slice(0, 4096);
}

export function buildWaitingPartsStageReport(state: ErpState, now: Date = new Date()): string {
  const nowMs = now.getTime();
  const storeName = state.settings?.storeName || '2KCom';
  const waiting = (state.repairs || []).filter(
    (r) => r.outcome === 'active' && Boolean(r.waitingForParts)
  );
  const lowParts = (state.parts || []).filter((p) => p.qty <= p.minQty);

  const lines: string[] = [
    `⏳ [${storeName}] KHÂU CHỜ LINH KIỆN (${waiting.length} máy)`,
    `🕒 ${formatClockTime(now)}`,
    '',
  ];

  if (waiting.length === 0) {
    lines.push('✅ Hiện không có máy nào bị tạm dừng chờ linh kiện.');
  } else {
    lines.push('📋 DANH SÁCH MÁY ĐANG ĐỢI LINH KIỆN:');
    for (const r of waiting.slice(0, 12)) {
      const waitDays = r.waitingPartSince ? countDaysOld(r.waitingPartSince, nowMs) : 0;
      lines.push(
        `• ${r.code} | ${r.deviceName} — Cần: ${
          r.waitingPartName || 'Linh kiện đang đặt'
        } (Khách: ${r.customerName} · KTV: ${r.technician}${waitDays > 0 ? ` · Đợi ${waitDays} ngày` : ''})`
      );
    }
  }

  if (lowParts.length > 0) {
    lines.push('');
    lines.push(`⚠️ KHO LINH KIỆN THIẾU / HẾT (${lowParts.length} mã):`);
    for (const p of lowParts.slice(0, 8)) {
      lines.push(`• [${p.sku}] ${p.name}: còn ${p.qty} ${p.unit} (định mức ${p.minQty})`);
    }
  }

  return lines.join('\n').slice(0, 4096);
}

export function buildQuickOnsiteStageReport(state: ErpState, now: Date = new Date()): string {
  const storeName = state.settings?.storeName || '2KCom';
  const quickAndOnsite = (state.repairs || []).filter(
    (r) => r.repairMode === 'quick' || r.serviceType === 'onsite'
  );
  const pendingPickup = quickAndOnsite.filter(
    (r) => r.outcome === 'active' && r.repairMode === 'quick'
  );
  const transferred = quickAndOnsite.filter((r) => Boolean(r.transferredToWorkflowAt));

  const lines: string[] = [
    `🛵 [${storeName}] SỬA CHỮA NHANH & KHÁCH TẬN NƠI`,
    `🕒 ${formatClockTime(now)} · Chờ nhận máy về / xử lý nhanh: ${pendingPickup.length} | Đã chuyển về quy trình: ${transferred.length}`,
    '',
  ];

  if (pendingPickup.length === 0) {
    lines.push('✅ Hiện không có máy sửa tận nơi nào đang chờ nhận về.');
  } else {
    lines.push('📌 ĐANG Ở MỤC SỬA CHỮA NHANH:');
    for (const r of pendingPickup.slice(0, 10)) {
      lines.push(
        `• ${r.code} | ${r.deviceName} — ${r.customerName} (${r.customerPhone})${
          r.customerAddress ? ` · ĐC: ${r.customerAddress}` : ''
        }`
      );
    }
  }

  if (transferred.length > 0) {
    lines.push('');
    lines.push('📦 ĐÃ NHẬN MÁY VỀ QUY TRÌNH SỬA CHỮA:');
    for (const r of transferred.slice(0, 6)) {
      lines.push(
        `• ${r.code} [${r.waitingForParts ? '⏳Chờ LK' : `B${r.step}`}] ${r.deviceName} — ${r.customerName}`
      );
    }
  }

  return lines.join('\n').slice(0, 4096);
}

export function buildLaptopStageReport(state: ErpState, now: Date = new Date()): string {
  const storeName = state.settings?.storeName || '2KCom';
  const laptops = (state.devices || []).filter((d) => d.kind === 'laptop');
  const avail = laptops.filter((d) => d.status === 'available');
  const reserved = laptops.filter((d) => d.status === 'reserved');
  const defective = laptops.filter((d) => d.status === 'defective');
  const sold = laptops.filter((d) => d.status === 'sold');
  const totalCost = [...avail, ...reserved].reduce((s, d) => s + (d.costPrice || 0), 0);

  const lines: string[] = [
    `💻 [${storeName}] CHI TIẾT KHO LAPTOP`,
    `🕒 ${formatClockTime(now)}`,
    `• Sẵn bán: ${avail.length} | Giữ cọc: ${reserved.length} | Lỗi/Thanh lý: ${defective.length} | Đã bán: ${sold.length}`,
    `• Tổng vốn tồn kho Laptop: ${formatVnd(totalCost)}`,
    '',
    '📋 LAPTOP SẴN BÁN & GIỮ CỌC:',
  ];

  const stockList = [...avail, ...reserved];
  if (stockList.length === 0) {
    lines.push('• Hiện chưa có Laptop sẵn bán trong kho.');
  } else {
    for (const d of stockList.slice(0, 12)) {
      lines.push(
        `• ${d.brand} ${d.model} [${d.status === 'reserved' ? 'Giữ cọc' : 'Sẵn bán'}] — ${
          d.specs
        } | Bán: ${formatVnd(d.retailPrice)}`
      );
    }
    if (stockList.length > 12) {
      lines.push(`• ... và ${stockList.length - 12} máy khác.`);
    }
  }

  return lines.join('\n').slice(0, 4096);
}

export function buildPcStageReport(state: ErpState, now: Date = new Date()): string {
  const storeName = state.settings?.storeName || '2KCom';
  const pcs = (state.devices || []).filter((d) => d.kind === 'pc');
  const avail = pcs.filter((d) => d.status === 'available');
  const reserved = pcs.filter((d) => d.status === 'reserved');
  const defective = pcs.filter((d) => d.status === 'defective');
  const sold = pcs.filter((d) => d.status === 'sold');
  const totalCost = [...avail, ...reserved].reduce((s, d) => s + (d.costPrice || 0), 0);

  const lines: string[] = [
    `🖥️ [${storeName}] CHI TIẾT KHO PC LẮP RÁP`,
    `🕒 ${formatClockTime(now)}`,
    `• Sẵn bán: ${avail.length} | Giữ cọc: ${reserved.length} | Lỗi/Thanh lý: ${defective.length} | Đã bán: ${sold.length}`,
    `• Tổng vốn tồn kho PC: ${formatVnd(totalCost)}`,
    '',
    '📋 PC LẮP RÁP TRONG KHO:',
  ];

  const stockList = [...avail, ...reserved];
  if (stockList.length === 0) {
    lines.push('• Hiện chưa có PC lắp ráp nào trong kho.');
  } else {
    for (const d of stockList.slice(0, 12)) {
      lines.push(
        `• ${d.brand} ${d.model} [${d.status === 'reserved' ? 'Giữ cọc' : 'Sẵn bán'}] — ${
          d.specs
        } | Bán: ${formatVnd(d.retailPrice)}`
      );
    }
    if (stockList.length > 12) {
      lines.push(`• ... và ${stockList.length - 12} bộ PC khác.`);
    }
  }

  return lines.join('\n').slice(0, 4096);
}

export function buildDeviceKindStageReport(
  state: ErpState,
  kind: 'printer' | 'camera',
  now: Date = new Date()
): string {
  const storeName = state.settings?.storeName || '2KCom';
  const items = (state.devices || []).filter((d) => d.kind === kind);
  const avail = items.filter((d) => d.status === 'available');
  const reserved = items.filter((d) => d.status === 'reserved');
  const sold = items.filter((d) => d.status === 'sold');
  const totalCost = [...avail, ...reserved].reduce((s, d) => s + (d.costPrice || 0), 0);
  const icon = kind === 'printer' ? '🖨️' : '📷';
  const title = kind === 'printer' ? 'KHO MÁY IN' : 'KHO CAMERA AN NINH';

  const lines: string[] = [
    `${icon} [${storeName}] CHI TIẾT ${title}`,
    `🕒 ${formatClockTime(now)}`,
    `• Sẵn bán: ${avail.length} | Giữ cọc: ${reserved.length} | Đã bán: ${sold.length}`,
    `• Tổng vốn tồn kho: ${formatVnd(totalCost)}`,
    '',
    `📋 DANH SÁCH ${kind === 'printer' ? 'MÁY IN' : 'CAMERA'} SẴN BÁN:`,
  ];

  const stockList = [...avail, ...reserved];
  if (stockList.length === 0) {
    lines.push(`• Hiện chưa có ${kind === 'printer' ? 'máy in' : 'camera'} nào sẵn bán trong kho.`);
  } else {
    for (const d of stockList.slice(0, 12)) {
      lines.push(
        `• ${d.brand} ${d.model} [${d.status === 'reserved' ? 'Giữ cọc' : 'Sẵn bán'}] — ${d.specs} | Bán: ${formatVnd(d.retailPrice)}`
      );
    }
  }
  return lines.join('\n').slice(0, 4096);
}

export function buildAttendanceStageReport(state: ErpState, now: Date = new Date()): string {
  const todayKey = getLocalDateKeyFromDate(now);
  const monthKey = getLocalMonthKeyFromDate(now);
  const storeName = state.settings?.storeName || '2KCom';
  const records = state.attendanceRecords || [];
  const todayRecs = records.filter((r) => r.date === todayKey);
  const monthRecs = records.filter((r) => r.date.startsWith(monthKey));

  const lines: string[] = [
    `🕘 [${storeName}] CHẤM CÔNG HÔM NAY & THÁNG ${now.getMonth() + 1}/${now.getFullYear()}`,
    `🕒 Giờ làm chuẩn: ${state.settings?.workShiftStart || '08:00'} – ${state.settings?.workShiftEnd || '17:30'}`,
    '',
    `📅 HÔM NAY (${todayKey.split('-').reverse().join('/')}): ${todayRecs.length} nhân viên đã chấm công`,
  ];

  if (todayRecs.length === 0) {
    lines.push('• Chưa có nhân viên nào bấm chấm công đầu ngày hôm nay.');
  } else {
    for (const r of todayRecs) {
      const inStr = new Date(r.checkInAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
      const outStr = r.checkOutAt
        ? new Date(r.checkOutAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
        : 'Đang làm việc';
      lines.push(
        `• ${r.staffName}: Vào ${inStr} → ${outStr}${r.lateMinutes ? ` (Muộn ${r.lateMinutes}p)` : ''}`
      );
    }
  }

  lines.push('');
  lines.push(`📊 TỔNG HỢP CÔNG THÁNG ${now.getMonth() + 1}/${now.getFullYear()}:`);
  for (const s of (state.staff || []).filter((x) => x.active)) {
    const mine = monthRecs.filter((r) => r.staffName === s.name);
    const totalHours = Math.round((mine.reduce((sum, r) => sum + (r.workMinutes || 0), 0) / 60) * 10) / 10;
    const totalComm = mine.reduce((sum, r) => sum + (r.commissionTotal || 0), 0);
    lines.push(`• ${s.name}: ${mine.length} ngày công · ${totalHours} giờ · HH ${formatVnd(totalComm)}`);
  }

  return lines.join('\n').slice(0, 4096);
}

export function buildCommissionStageReport(state: ErpState, now: Date = new Date()): string {
  const todayKey = getLocalDateKeyFromDate(now);
  const monthKey = getLocalMonthKeyFromDate(now);
  const storeName = state.settings?.storeName || '2KCom';
  const jobs = (state.chatMessages || [])
    .filter((m) => m.type === 'job' && m.job?.status === 'completed')
    .map((m) => m.job!);

  const activeStaff = (state.staff || []).filter((s) => s.active);
  const staffMap = new Map(activeStaff.map((s) => [s.name, s]));

  const monthJobs = jobs.filter((j) => getLocalMonthKey(j.completedAt || j.claimedAt) === monthKey);
  const todayJobs = jobs.filter((j) => getLocalDateKey(j.completedAt || j.claimedAt) === todayKey);

  const totalCommMonth = monthJobs.reduce(
    (s, j) => s + computeCommissionLocal(j, state.settings, j.claimedBy ? staffMap.get(j.claimedBy) : undefined),
    0
  );
  const totalCommToday = todayJobs.reduce(
    (s, j) => s + computeCommissionLocal(j, state.settings, j.claimedBy ? staffMap.get(j.claimedBy) : undefined),
    0
  );

  const lines: string[] = [
    `💸 [${storeName}] HOA HỒNG KÈO NHÂN VIÊN`,
    `🕒 ${formatClockTime(now)} · Hôm nay (${todayJobs.length} kèo): ${formatVnd(totalCommToday)} | Tháng ${now.getMonth() + 1} (${monthJobs.length} kèo): ${formatVnd(totalCommMonth)}`,
    '',
    `📊 CHI TIẾT THÁNG ${now.getMonth() + 1}/${now.getFullYear()}:`,
  ];

  for (const s of activeStaff) {
    const mine = monthJobs.filter((j) => j.claimedBy === s.name);
    const shopCnt = mine.filter((j) => (j.locationType || 'shop') === 'shop').length;
    const onsiteCnt = mine.filter((j) => j.locationType === 'onsite').length;
    const commSum = mine.reduce((sum, j) => sum + computeCommissionLocal(j, state.settings, s), 0);
    const manualCnt = mine.filter((j) => j.manualCommission !== undefined).length;
    lines.push(
      `• ${s.name}: ${mine.length} kèo (Tiệm ${shopCnt} · Ngoài ${onsiteCnt}${
        manualCnt > 0 ? ` · ${manualCnt} nhập tay` : ''
      }) → ${formatVnd(commSum)}`
    );
  }

  return lines.join('\n').slice(0, 4096);
}

export function buildCustomersStageReport(state: ErpState, now: Date = new Date()): string {
  const storeName = state.settings?.storeName || '2KCom';
  const customers = state.customers || [];
  const vipCount = customers.filter((c) => c.tier === 'vip').length;
  const techCount = customers.filter((c) => c.tier === 'technician').length;
  const debtors = customers
    .map((c) => ({ c, debt: Math.max(0, (c.totalSpent || 0) - (c.totalPaid || 0)) }))
    .filter((x) => x.debt > 0)
    .sort((a, b) => b.debt - a.debt);
  const totalDebt = debtors.reduce((s, x) => s + x.debt, 0);

  const lines: string[] = [
    `🤝 [${storeName}] KHÁCH HÀNG, THỢ THÂN THIẾT & CÔNG NỢ`,
    `🕒 ${formatClockTime(now)}`,
    `• Tổng khách hàng: ${customers.length} (VIP: ${vipCount} | Thợ quen: ${techCount})`,
    `• Tổng công nợ chưa thu: ${formatVnd(totalDebt)} (${debtors.length} khách)`,
    '',
  ];

  if (debtors.length === 0) {
    lines.push('✅ Không có khách hàng nào đang nợ công nợ.');
  } else {
    lines.push('💳 DANH SÁCH KHÁCH CÒN CÔNG NỢ:');
    for (const { c, debt } of debtors.slice(0, 10)) {
      lines.push(`• ${c.name} (${c.phone}): Nợ ${formatVnd(debt)}`);
    }
  }

  return lines.join('\n').slice(0, 4096);
}

export function buildOrdersStageReport(state: ErpState, now: Date = new Date()): string {
  const todayKey = getLocalDateKeyFromDate(now);
  const monthKey = getLocalMonthKeyFromDate(now);
  const storeName = state.settings?.storeName || '2KCom';
  const orders = state.orders || [];
  const inbound = state.inboundReceipts || [];

  const ordersToday = orders.filter((o) => getLocalDateKey(o.createdAt) === todayKey);
  const ordersMonth = orders.filter((o) => getLocalMonthKey(o.createdAt) === monthKey);

  const lines: string[] = [
    `🧾 [${storeName}] ĐƠN BÁN HÀNG & NHẬP KHO`,
    `🕒 ${formatClockTime(now)}`,
    `• Đơn bán hôm nay: ${ordersToday.length} (${formatVnd(
      ordersToday.reduce((s, o) => s + (o.total || 0), 0)
    )}) | Tháng ${now.getMonth() + 1}: ${ordersMonth.length} đơn`,
    `• Tổng phiếu nhập kho: ${inbound.length} phiếu`,
    '',
    '🛒 ĐƠN BÁN GẦN NHẤT:',
  ];

  if (orders.length === 0) {
    lines.push('• Chưa có đơn bán hàng nào.');
  } else {
    for (const o of orders.slice(0, 6)) {
      lines.push(
        `• ${o.code} [${o.orderType === 'pos' ? 'POS' : 'Bán máy'}] ${o.customerName} — ${formatVnd(
          o.total
        )} (${o.paymentMethod})`
      );
    }
  }

  if (inbound.length > 0) {
    lines.push('');
    lines.push('📥 PHIẾU NHẬP KHO GẦN NHẤT:');
    for (const r of inbound.slice(0, 4)) {
      lines.push(`• ${r.code} (${r.supplier}) — ${r.summary} (${r.totalQty} SL) · ${formatVnd(r.totalCost)}`);
    }
  }

  return lines.join('\n').slice(0, 4096);
}

export function buildLogsStageReport(state: ErpState, now: Date = new Date()): string {
  const storeName = state.settings?.storeName || '2KCom';
  const logs = state.logs || [];

  const lines: string[] = [
    `📜 [${storeName}] 10 THAO TÁC HỆ THỐNG MỚI NHẤT`,
    `🕒 ${formatClockTime(now)}`,
    '',
  ];

  if (logs.length === 0) {
    lines.push('• Chưa có nhật ký thao tác nào.');
  } else {
    for (const log of logs.slice(0, 10)) {
      const t = new Date(log.timestamp);
      const timeStr = Number.isNaN(t.getTime())
        ? ''
        : t.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
      lines.push(`• [${timeStr}] ${log.actor} · ${log.action}: ${log.detail}`);
    }
  }

  return lines.join('\n').slice(0, 4096);
}

export function buildLookupCommandReport(
  state: ErpState,
  rawQuery: string,
  now: Date = new Date()
): string {
  const storeName = state.settings?.storeName || '2KCom';
  const q = rawQuery.trim().toLowerCase();
  if (!q) {
    return [
      `🔎 [${storeName}] CÁCH DÙNG LỆNH TRA CỨU NHANH:`,
      'Gõ: /tracuu <Mã phiếu SC / Kèo / SĐT / IMEI / Tên máy / Tên linh kiện>',
      'Ví dụ:',
      '• /tracuu SC-261204',
      '• /tracuu 0918',
      '• /tracuu Latitude',
    ].join('\n');
  }

  const matchedRepairs = (state.repairs || [])
    .filter((r) =>
      `${r.code} ${r.customerName} ${r.customerPhone} ${r.deviceName} ${r.imeiOrSn} ${r.issue} ${
        r.waitingPartName || ''
      }`
        .toLowerCase()
        .includes(q)
    )
    .slice(0, 5);

  const matchedDevices = (state.devices || [])
    .filter((d) =>
      `${d.brand} ${d.model} ${d.imeiOrSerial} ${d.specs}`.toLowerCase().includes(q)
    )
    .slice(0, 5);

  const matchedParts = (state.parts || [])
    .filter((p) => `${p.sku} ${p.barcode} ${p.name} ${p.category}`.toLowerCase().includes(q))
    .slice(0, 5);

  const lines: string[] = [
    `🔎 [${storeName}] KẾT QUẢ TRA CỨU: "${rawQuery.trim()}"`,
    `🕒 ${formatClockTime(now)}`,
    '',
  ];

  if (matchedRepairs.length > 0) {
    lines.push(`🔧 PHIẾU SỬA CHỮA (${matchedRepairs.length}):`);
    for (const r of matchedRepairs) {
      const st =
        r.outcome === 'completed'
          ? 'Đã giao'
          : r.outcome === 'returned_unrepaired'
          ? 'Trả không sửa'
          : r.waitingForParts
          ? `⏳Chờ LK${r.waitingPartName ? `: ${r.waitingPartName}` : ''}`
          : `B${r.step}`;
      lines.push(
        `• ${r.code} [${st}] ${r.deviceName} — ${r.customerName} (${r.customerPhone}) · ${formatVnd(
          r.quotedPrice
        )}`
      );
    }
    lines.push('');
  }

  if (matchedDevices.length > 0) {
    lines.push(`💻 KHO LAPTOP & PC (${matchedDevices.length}):`);
    for (const d of matchedDevices) {
      lines.push(
        `• ${d.brand} ${d.model} [${d.status}] SN: ${d.imeiOrSerial} — Bán ${formatVnd(
          d.retailPrice
        )}`
      );
    }
    lines.push('');
  }

  if (matchedParts.length > 0) {
    lines.push(`🧩 KHO LINH KIỆN (${matchedParts.length}):`);
    for (const p of matchedParts) {
      lines.push(`• [${p.sku}] ${p.name} — Tồn: ${p.qty} ${p.unit} · Bán ${formatVnd(p.retailPrice)}`);
    }
  }

  if (
    matchedRepairs.length === 0 &&
    matchedDevices.length === 0 &&
    matchedParts.length === 0
  ) {
    lines.push('❌ Không tìm thấy phiếu sửa, thiết bị hay linh kiện nào khớp từ khoá.');
  }

  return lines.join('\n').slice(0, 4096);
}

export function buildTelegramCommandHelp(
  storeName = '2KCom',
  chatId?: string,
  isAuthorized = true
): string {
  const lines: string[] = [
    `🤖 [${storeName}] DANH SÁCH CÂU LỆNH BOT TELEGRAM`,
    'Gõ trực tiếp các lệnh sau vào khung chat Bot để xem từng khâu:',
    '',
    ...TELEGRAM_BOT_COMMANDS.map((c) => `/${c.command} — ${c.description}`),
    '/id — Kiểm tra Chat ID hiện tại',
  ];

  if (chatId) {
    lines.push('');
    lines.push(`🆔 Chat ID của bạn: ${chatId}`);
    if (!isAuthorized) {
      lines.push(
        '⚠️ Chat ID này chưa được gắn làm kênh quản trị trên 2KCom. Hãy dán vào mục Admin / Quản lý nhân viên để mở khoá dữ liệu.'
      );
    }
  }

  return lines.join('\n').slice(0, 4096);
}

export function normalizeTelegramCommand(rawText: string): string {
  const firstToken = (rawText || '').trim().split(/\s+/)[0] || '';
  if (!firstToken.startsWith('/')) return '';
  return firstToken.split('@')[0].toLowerCase();
}

export function renderAuthorizedTelegramCommand(
  rawText: string,
  stateSnapshot: ErpState,
  chatId?: string,
  now: Date = new Date()
): string {
  const trimmed = (rawText || '').trim();
  const normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  const firstToken = normalized.split(/\s+/)[0] || '';
  const cmd = firstToken.split('@')[0].toLowerCase();
  const args = normalized.slice(firstToken.length).trim();
  const storeName = stateSnapshot?.settings?.storeName || '2KCom';

  switch (cmd) {
    case '/tongquan':
    case '/all':
    case '/cty':
      return buildFullCompanyTelegramReport(stateSnapshot, now);
    case '/nhansu':
    case '/nv':
      return buildStaffStageReport(stateSnapshot, now);
    case '/keo':
    case '/jobs':
      return buildJobsStageReport(stateSnapshot, now);
    case '/suachua':
    case '/sua':
      return buildRepairsStageReport(stateSnapshot, now);
    case '/cholk':
    case '/cholinhkien':
      return buildWaitingPartsStageReport(stateSnapshot, now);
    case '/suanhanh':
    case '/tannoi':
    case '/onsite':
      return buildQuickOnsiteStageReport(stateSnapshot, now);
    case '/baohanh':
    case '/bh':
      return buildWarrantyStageReport(stateSnapshot, now);
    case '/kho':
    case '/tonkho':
      return buildInventoryStageReport(stateSnapshot, now);
    case '/laptop':
      return buildLaptopStageReport(stateSnapshot, now);
    case '/pc':
      return buildPcStageReport(stateSnapshot, now);
    case '/mayin':
    case '/printer':
      return buildDeviceKindStageReport(stateSnapshot, 'printer', now);
    case '/camera':
    case '/cam':
      return buildDeviceKindStageReport(stateSnapshot, 'camera', now);
    case '/chamcong':
    case '/attendance':
      return buildAttendanceStageReport(stateSnapshot, now);
    case '/doanhthu':
    case '/taichinh':
      return buildRevenueStageReport(stateSnapshot, now);
    case '/hoahong':
    case '/commission':
      return buildCommissionStageReport(stateSnapshot, now);
    case '/khachhang':
    case '/congno':
    case '/khach':
      return buildCustomersStageReport(stateSnapshot, now);
    case '/donhang':
    case '/nhaphang':
      return buildOrdersStageReport(stateSnapshot, now);
    case '/nhatky':
    case '/log':
      return buildLogsStageReport(stateSnapshot, now);
    case '/nghitrua':
    case '/off':
      return buildLunchStageReport(stateSnapshot, now);
    case '/tracuu':
    case '/tim':
    case '/find':
      return buildLookupCommandReport(stateSnapshot, args, now);
    case '/help':
    case '/menu':
      return buildTelegramCommandHelp(storeName, chatId, true);
    default:
      return `❓ Lệnh "${cmd}" chưa được hỗ trợ.\nGõ /help để xem danh sách lệnh từng khâu của ${storeName}.`;
  }
}

export function handleTelegramCommandText(
  rawText: string,
  stateSnapshot: ErpState | null,
  incomingChatId: string,
  configuredChatId: string,
  now: Date = new Date()
): string | null {
  const cmd = normalizeTelegramCommand(rawText);
  if (!cmd) return null;

  const storeName = stateSnapshot?.settings?.storeName || '2KCom';
  const normalizedIncoming = String(incomingChatId || '').trim();
  const normalizedConfigured = String(configuredChatId || '').trim();
  const isAuthorized =
    Boolean(normalizedConfigured) && normalizedIncoming === normalizedConfigured;

  if (cmd === '/id') {
    return [
      `🆔 Chat ID của đoạn chat này là: ${normalizedIncoming}`,
      isAuthorized
        ? `✅ Chat ID đã được xác thực quản trị cho ${storeName}.`
        : '👉 Copy số này dán vào mục Chat ID trong trang Admin hoặc Quản lý nhân viên (2KCom).',
    ].join('\n');
  }

  if (cmd === '/start') {
    return [
      `👋 Bot Telegram ${storeName} đã sẵn sàng.`,
      `🆔 Chat ID của bạn: ${normalizedIncoming}`,
      isAuthorized
        ? `✅ Chat ID đã được xác thực quản trị cho ${storeName}.`
        : '👉 Sao chép Chat ID này vào cấu hình Telegram trong ứng dụng 2KCom.',
      'Gõ /help để xem danh sách lệnh.',
    ].join('\n');
  }

  if (!isAuthorized) {
    return [
      `🔒 Chat ID (${normalizedIncoming}) chưa được cấp quyền xem báo cáo nội bộ của ${storeName}.`,
      'Vui lòng mở 2KCom → Quản trị / Nhân viên → tab Bot Telegram, nhập Chat ID này hoặc bấm "Dò Chat ID" rồi Lưu kết nối.',
    ].join('\n');
  }

  if (cmd === '/help' || cmd === '/menu') {
    return buildTelegramCommandHelp(storeName, normalizedIncoming, true);
  }

  if (!stateSnapshot) {
    return [
      `⏳ Hệ thống ${storeName} chưa nhận được dữ liệu đồng bộ từ trình duyệt.`,
      'Hãy mở ứng dụng web 2KCom đang hoạt động (dữ liệu sẽ tự đồng bộ trong 1–2 giây) rồi gõ lại lệnh.',
    ].join('\n');
  }

  return renderAuthorizedTelegramCommand(rawText, stateSnapshot, normalizedIncoming, now);
}
