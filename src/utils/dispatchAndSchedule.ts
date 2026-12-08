import type { StaffMember, StoreSettings } from '../types/erp.ts';

export interface LunchBreakStatus {
  active: boolean;
  mode: 'manual' | 'scheduled' | 'none';
  startTime: string;
  endTime: string;
  minutesRemaining: number;
  note: string;
}

function parseHmToMinutes(hm: string | undefined, fallbackMinutes: number): number {
  if (!hm || !/^\d{1,2}:\d{2}$/.test(hm.trim())) return fallbackMinutes;
  const [hStr, mStr] = hm.trim().split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return fallbackMinutes;
  }
  return h * 60 + m;
}

export function isCompanyLunchBreakActive(
  settings: StoreSettings,
  now: Date = new Date()
): LunchBreakStatus {
  const startTime = settings.lunchBreakStart || '12:00';
  const endTime = settings.lunchBreakEnd || '13:30';
  const note =
    settings.lunchBreakNote?.trim() ||
    'Cả công ty đang nghỉ trưa — Tạm ngưng tự động chia kèo';

  if (settings.lunchBreakManualOff) {
    return {
      active: true,
      mode: 'manual',
      startTime,
      endTime,
      minutesRemaining: 0,
      note,
    };
  }

  if (!settings.lunchBreakEnabled) {
    return {
      active: false,
      mode: 'none',
      startTime,
      endTime,
      minutesRemaining: 0,
      note,
    };
  }

  const startMin = parseHmToMinutes(startTime, 12 * 60);
  const endMin = parseHmToMinutes(endTime, 13 * 60 + 30);
  const nowMin = now.getHours() * 60 + now.getMinutes();

  if (startMin === endMin) {
    return {
      active: false,
      mode: 'none',
      startTime,
      endTime,
      minutesRemaining: 0,
      note,
    };
  }

  let active = false;
  let minutesRemaining = 0;

  if (startMin < endMin) {
    active = nowMin >= startMin && nowMin < endMin;
    if (active) minutesRemaining = endMin - nowMin;
  } else {
    // Handles wrap-around time window cleanly if configured
    active = nowMin >= startMin || nowMin < endMin;
    if (active) {
      minutesRemaining =
        nowMin >= startMin ? 24 * 60 - nowMin + endMin : endMin - nowMin;
    }
  }

  return {
    active,
    mode: active ? 'scheduled' : 'none',
    startTime,
    endTime,
    minutesRemaining,
    note,
  };
}

export function getStaffIdleMinutes(
  staff: StaffMember,
  nowMs: number = Date.now()
): number {
  if (!staff.active) return 0;
  const status = staff.workStatus || 'idle';
  if (status !== 'idle') return 0;

  const refIso = staff.idleSince || staff.workStatusUpdatedAt;
  if (!refIso) return 0;
  const refMs = new Date(refIso).getTime();
  if (Number.isNaN(refMs)) return 0;
  return Math.max(0, Math.floor((nowMs - refMs) / 60000));
}

export function formatIdleDuration(minutes: number): string {
  if (minutes < 1) return 'Vừa xong';
  if (minutes < 60) return `${minutes} phút`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h}g ${m}p` : `${h} giờ`;
}

export function findEligibleAutoAssignStaff(
  staffList: StaffMember[],
  settings: StoreSettings,
  nowMs: number = Date.now()
): { staff: StaffMember; idleMinutes: number } | null {
  if (settings.autoAssignEnabled === false) return null;
  if (isCompanyLunchBreakActive(settings, new Date(nowMs)).active) return null;

  const thresholdMin = Math.max(1, settings.autoAssignIdleMinutes ?? 15);
  const includeAll = Boolean(settings.autoAssignIncludeAllRoles);

  const candidates = staffList
    .filter((s) => {
      if (!s.active) return false;
      if ((s.workStatus || 'idle') !== 'idle') return false;
      if (!includeAll && s.role !== 'Kỹ thuật viên') return false;
      return true;
    })
    .map((s) => ({
      staff: s,
      idleMinutes: getStaffIdleMinutes(s, nowMs),
    }))
    .filter((item) => item.idleMinutes >= thresholdMin);

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => b.idleMinutes - a.idleMinutes);
  return candidates[0];
}
