import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { CalendarDays, Download, Coins, CheckCircle2, Briefcase } from 'lucide-react';
import { ErpState, StaffMember } from '../../types/erp';
import { formatVnd } from '../../utils/format';
import { getEffectiveJobCommission } from '../../utils/telegramReports';

interface MonthlySalaryCalendarSectionProps {
  state: ErpState;
  monthKey: string; // YYYY-MM
  onMonthChange: (nextMonth: string) => void;
  staffFilter: string; // 'ALL' or staff.name
  onStaffChange: (nextStaff: string) => void;
}

interface DaySummary {
  dateKey: string; // YYYY-MM-DD
  dayNumber: number;
  attendanceCount: number;
  shopJobs: number;
  onsiteJobs: number;
  totalCommission: number;
  totalReward: number;
  jobs: {
    code: string;
    title: string;
    staffName: string;
    locationType: 'shop' | 'onsite';
    rewardAmount: number;
    commissionAmount: number;
    isManual: boolean;
    completedAt: string;
  }[];
}

function toLocalDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const MonthlySalaryCalendarSection: React.FC<MonthlySalaryCalendarSectionProps> = ({
  state,
  monthKey,
  onMonthChange,
  staffFilter,
  onStaffChange,
}) => {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr) || new Date().getFullYear();
  const month = Number(monthStr) || new Date().getMonth() + 1;
  const daysInMonth = new Date(year, month, 0).getDate();

  const [selectedDayKey, setSelectedDayKey] = useState<string>('');

  const staffMap = useMemo(() => {
    const map = new Map<string, StaffMember>();
    for (const s of state.staff) map.set(s.name, s);
    return map;
  }, [state.staff]);

  const dailyMap = useMemo(() => {
    const map = new Map<string, DaySummary>();
    const pad = (n: number) => String(n).padStart(2, '0');
    for (let day = 1; day <= daysInMonth; day++) {
      const dateKey = `${year}-${pad(month)}-${pad(day)}`;
      map.set(dateKey, {
        dateKey,
        dayNumber: day,
        attendanceCount: 0,
        shopJobs: 0,
        onsiteJobs: 0,
        totalCommission: 0,
        totalReward: 0,
        jobs: [],
      });
    }

    for (const att of state.attendanceRecords || []) {
      if (!att.date.startsWith(monthKey)) continue;
      if (staffFilter !== 'ALL' && att.staffName !== staffFilter) continue;
      const entry = map.get(att.date);
      if (entry) entry.attendanceCount += 1;
    }

    for (const msg of state.chatMessages) {
      if (msg.type !== 'job' || !msg.job || msg.job.status !== 'completed') continue;
      const job = msg.job;
      const actor = job.claimedBy || 'Chưa rõ';
      if (staffFilter !== 'ALL' && actor !== staffFilter) continue;
      const refIso = job.completedAt || job.claimedAt || msg.createdAt;
      const dateKey = toLocalDateKey(refIso);
      const entry = map.get(dateKey);
      if (!entry) continue;

      const loc = job.locationType === 'onsite' ? 'onsite' : 'shop';
      const eff = getEffectiveJobCommission(job, state.settings, staffMap.get(actor));
      if (loc === 'onsite') entry.onsiteJobs += 1;
      else entry.shopJobs += 1;
      entry.totalCommission += eff.amount;
      entry.totalReward += job.rewardAmount;
      entry.jobs.push({
        code: job.code,
        title: job.title,
        staffName: actor,
        locationType: loc,
        rewardAmount: job.rewardAmount,
        commissionAmount: eff.amount,
        isManual: eff.isManual,
        completedAt: refIso,
      });
    }

    return map;
  }, [daysInMonth, month, monthKey, staffFilter, staffMap, state.attendanceRecords, state.chatMessages, state.settings, year]);

  const calendarCells = useMemo(() => {
    // Monday-first grid (0 = Mon ... 6 = Sun)
    const firstDow = new Date(year, month - 1, 1).getDay();
    const leadingBlanks = (firstDow + 6) % 7;
    const cells: (DaySummary | null)[] = [];
    for (let i = 0; i < leadingBlanks; i++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day++) {
      const pad = (n: number) => String(n).padStart(2, '0');
      const key = `${year}-${pad(month)}-${pad(day)}`;
      cells.push(dailyMap.get(key) || null);
    }
    return cells;
  }, [dailyMap, daysInMonth, month, year]);

  const activeDaysWithActivity = useMemo(
    () =>
      Array.from(dailyMap.values()).filter(
        (d) => d.jobs.length > 0 || d.attendanceCount > 0
      ),
    [dailyMap]
  );

  const monthTotals = useMemo(() => {
    let totalJobs = 0;
    let totalCommission = 0;
    let totalReward = 0;
    let totalAttendance = 0;
    for (const d of dailyMap.values()) {
      totalJobs += d.jobs.length;
      totalCommission += d.totalCommission;
      totalReward += d.totalReward;
      totalAttendance += d.attendanceCount;
    }
    return { totalJobs, totalCommission, totalReward, totalAttendance };
  }, [dailyMap]);

  const selectedDay = selectedDayKey ? dailyMap.get(selectedDayKey) : undefined;

  const handleExportMonthlyExcel = () => {
    const wb = XLSX.utils.book_new();
    const dailyRows: (string | number)[][] = [
      [
        `${state.settings.storeName.toUpperCase()} - TỔNG KẾT LƯƠNG & HOA HỒNG THÁNG ${monthKey}`,
      ],
      [`Nhân viên: ${staffFilter === 'ALL' ? 'Tất cả nhân viên' : staffFilter}`],
      [],
      [
        'Ngày',
        'Số lượt chấm công',
        'Kèo tại tiệm',
        'Kèo ngoài',
        'Tổng số kèo',
        'Tổng doanh thu kèo (đ)',
        'Tổng hoa hồng ngày (đ)',
      ],
      ...Array.from(dailyMap.values()).map((d) => [
        d.dateKey,
        d.attendanceCount,
        d.shopJobs,
        d.onsiteJobs,
        d.jobs.length,
        d.totalReward,
        d.totalCommission,
      ]),
      [],
      [
        'TỔNG CỘNG THÁNG',
        monthTotals.totalAttendance,
        '',
        '',
        monthTotals.totalJobs,
        monthTotals.totalReward,
        monthTotals.totalCommission,
      ],
    ];
    const wsDaily = XLSX.utils.aoa_to_sheet(dailyRows);
    wsDaily['!cols'] = [
      { wch: 16 },
      { wch: 18 },
      { wch: 14 },
      { wch: 14 },
      { wch: 14 },
      { wch: 22 },
      { wch: 22 },
    ];
    XLSX.utils.book_append_sheet(wb, wsDaily, 'HoaHongTheoNgay');

    const jobRows: (string | number)[][] = [
      ['Ngày', 'Mã kèo', 'Nội dung kèo', 'Nhân viên', 'Loại kèo', 'Công kèo (đ)', 'Hoa hồng (đ)', 'Kiểu tính'],
    ];
    for (const d of dailyMap.values()) {
      for (const j of d.jobs) {
        jobRows.push([
          d.dateKey,
          j.code,
          j.title,
          j.staffName,
          j.locationType === 'onsite' ? 'Kèo ngoài' : 'Tại tiệm',
          j.rewardAmount,
          j.commissionAmount,
          j.isManual ? 'Nhập tay' : 'Cố định',
        ]);
      }
    }
    const wsJobs = XLSX.utils.aoa_to_sheet(jobRows);
    wsJobs['!cols'] = [
      { wch: 14 },
      { wch: 14 },
      { wch: 32 },
      { wch: 20 },
      { wch: 14 },
      { wch: 16 },
      { wch: 16 },
      { wch: 14 },
    ];
    XLSX.utils.book_append_sheet(wb, wsJobs, 'DanhSachKeoThang');
    XLSX.writeFile(wb, `Bang-Luong-Hoa-Hong-${monthKey}.xlsx`);
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-amber-400" />
            <span>Tổng kết Lương &amp; Hoa hồng Tháng theo Lịch &amp; Từng ngày</span>
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Bấm vào từng ngày trên lịch để xem danh sách kèo và hoa hồng chi tiết của ngày đó
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={monthKey}
            onChange={(e) => {
              onMonthChange(e.target.value);
              setSelectedDayKey('');
            }}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono text-xs"
          />
          <select
            value={staffFilter}
            onChange={(e) => onStaffChange(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
          >
            <option value="ALL">Tất cả nhân viên</option>
            {state.staff.map((s) => (
              <option key={s.id} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleExportMonthlyExcel}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Xuất Excel Tháng</span>
          </button>
        </div>
      </div>

      {/* Month KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-3">
          <div className="text-[11px] text-slate-400">Tổng kèo hoàn thành</div>
          <div className="text-base font-bold font-mono text-slate-900 dark:text-white mt-0.5">
            {monthTotals.totalJobs} kèo
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-3">
          <div className="text-[11px] text-slate-400">Lượt chấm công tháng</div>
          <div className="text-base font-bold font-mono text-sky-400 mt-0.5">
            {monthTotals.totalAttendance} ngày công
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-3">
          <div className="text-[11px] text-slate-400">Doanh thu kèo tháng</div>
          <div className="text-base font-bold font-mono text-emerald-400 mt-0.5">
            {formatVnd(monthTotals.totalReward)}
          </div>
        </div>
        <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3">
          <div className="text-[11px] text-amber-300">Tổng hoa hồng tháng</div>
          <div className="text-base font-bold font-mono text-amber-400 mt-0.5">
            {formatVnd(monthTotals.totalCommission)}
          </div>
        </div>
      </div>

      {/* Calendar Grid (Mon -> Sun) */}
      <div>
        <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-slate-400 mb-1.5">
          {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((dow) => (
            <div key={dow} className="py-1">
              {dow}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1.5">
          {calendarCells.map((cell, idx) => {
            if (!cell) {
              return (
                <div
                  key={`blank-${idx}`}
                  className="min-h-[72px] rounded-lg border border-dashed border-slate-200/40 dark:border-slate-800/40 bg-slate-50/30 dark:bg-[#0b111b]/30"
                />
              );
            }
            const isSelected = selectedDayKey === cell.dateKey;
            const hasData = cell.jobs.length > 0 || cell.attendanceCount > 0;
            return (
              <button
                key={cell.dateKey}
                type="button"
                onClick={() =>
                  setSelectedDayKey(isSelected ? '' : cell.dateKey)
                }
                className={`min-h-[72px] rounded-lg border p-1.5 text-left transition-all flex flex-col justify-between ${
                  isSelected
                    ? 'border-amber-400 bg-amber-500/15 ring-1 ring-amber-400/50'
                    : hasData
                    ? 'border-emerald-500/35 bg-emerald-500/5 hover:border-emerald-400'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0e1523]/70 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    {cell.dayNumber}
                  </span>
                  {cell.attendanceCount > 0 && (
                    <span className="rounded bg-sky-500/20 px-1 text-[9px] font-semibold text-sky-300">
                      {cell.attendanceCount}c
                    </span>
                  )}
                </div>
                {cell.jobs.length > 0 ? (
                  <div className="space-y-0.5">
                    <div className="text-[10px] font-semibold text-emerald-400">
                      {cell.jobs.length} kèo
                    </div>
                    <div className="font-mono text-[10px] font-bold text-amber-400 truncate">
                      +{formatVnd(cell.totalCommission)}
                    </div>
                  </div>
                ) : (
                  <div className="text-[10px] text-slate-500">—</div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Day Job List OR Daily Breakdown Table */}
      {selectedDay ? (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-bold text-amber-300 flex items-center gap-1.5">
              <Coins className="h-4 w-4" />
              <span>
                Chi tiết ngày {selectedDay.dateKey} ({selectedDay.jobs.length} kèo · Hoa hồng:{' '}
                {formatVnd(selectedDay.totalCommission)})
              </span>
            </h4>
            <button
              type="button"
              onClick={() => setSelectedDayKey('')}
              className="text-[11px] text-slate-400 hover:text-white"
            >
              Xem toàn bộ các ngày
            </button>
          </div>
          {selectedDay.jobs.length === 0 ? (
            <div className="text-slate-400 py-2">
              Không có kèo hoàn thành trong ngày {selectedDay.dateKey}.
            </div>
          ) : (
            <div className="space-y-1.5">
              {selectedDay.jobs.map((j, i) => (
                <div
                  key={`${j.code}-${i}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0e1523] px-3 py-2"
                >
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                    <span className="font-mono font-bold text-amber-400">{j.code}</span>
                    <span className="font-medium text-slate-800 dark:text-slate-100">
                      {j.title}
                    </span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                      {j.staffName}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      ({j.locationType === 'onsite' ? 'Kèo ngoài' : 'Tại tiệm'})
                    </span>
                  </div>
                  <div className="font-mono font-bold text-emerald-400">
                    +{formatVnd(j.commissionAmount)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <h4 className="font-semibold text-slate-300 flex items-center gap-1.5">
            <Briefcase className="h-3.5 w-3.5 text-emerald-400" />
            <span>Bảng tính hoa hồng từng ngày trong tháng {monthKey}</span>
          </h4>
          {activeDaysWithActivity.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-700 py-6 text-center text-slate-400">
              Chưa có dữ liệu kèo hoàn thành hoặc chấm công trong tháng {monthKey}.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-[#0e1523] text-[11px] text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2 px-3">Ngày</th>
                    <th className="py-2 px-3">Chấm công</th>
                    <th className="py-2 px-3">Kèo tại tiệm</th>
                    <th className="py-2 px-3">Kèo ngoài</th>
                    <th className="py-2 px-3">Danh sách kèo</th>
                    <th className="py-2 px-3 text-right">Hoa hồng ngày</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {activeDaysWithActivity.map((d) => (
                    <tr
                      key={d.dateKey}
                      onClick={() => setSelectedDayKey(d.dateKey)}
                      className="cursor-pointer hover:bg-slate-50 dark:hover:bg-[#152033]"
                    >
                      <td className="py-2 px-3 font-mono font-semibold">{d.dateKey}</td>
                      <td className="py-2 px-3 font-mono text-sky-400">
                        {d.attendanceCount} công
                      </td>
                      <td className="py-2 px-3 font-mono">{d.shopJobs}</td>
                      <td className="py-2 px-3 font-mono">{d.onsiteJobs}</td>
                      <td className="py-2 px-3 text-[11px] text-slate-300 max-w-xs truncate">
                        {d.jobs.length > 0
                          ? d.jobs.map((j) => `${j.code} (${j.staffName})`).join(', ')
                          : 'Chấm công không phát sinh kèo'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-amber-400">
                        {formatVnd(d.totalCommission)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
