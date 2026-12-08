import React, { useEffect, useState } from 'react';
import { Keyboard, Monitor, Volume2, ClipboardCheck, RotateCcw } from 'lucide-react';
import { QC_CRITERIA } from '../../data/seedData';
import { useErpStore } from '../../store/useErpStore';

const TEST_KEYS = [
  ['Esc', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12', 'Delete'],
  ['`', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', 'Backspace'],
  ['Tab', 'Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', '[', ']', '\\'],
  ['CapsLock', 'A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ';', "'", 'Enter'],
  ['Shift', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', ',', '.', '/'],
  ['Control', 'Alt', 'Meta', 'Space', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowRight'],
];

const SCREEN_COLORS = [
  { name: 'Đỏ (Kiểm tra điểm chết)', hex: '#ef4444' },
  { name: 'Xanh lá (Kiểm tra sub-pixel)', hex: '#22c55e' },
  { name: 'Xanh dương (Kiểm tra ám màu)', hex: '#3b82f6' },
  { name: 'Trắng tinh (Kiểm tra đốm sáng / bụi)', hex: '#ffffff' },
  { name: 'Đen tuyền (Kiểm tra hở sáng)', hex: '#000000' },
  { name: 'Xám 50% (Kiểm tra đồng đều)', hex: '#808080' },
];

export const DiagnosticsView: React.FC = () => {
  const { notify } = useErpStore();
  const [activeTool, setActiveTool] = useState<'keyboard' | 'screen' | 'audio' | 'checklist'>('keyboard');
  const [pressedKeys, setPressedKeys] = useState<Set<string>>(new Set());
  const [lastKey, setLastKey] = useState<string>('');
  const [screenColorIdx, setScreenColorIdx] = useState<number | null>(null);
  const [checks, setChecks] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (activeTool !== 'keyboard') return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      const k = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
      setLastKey(k);
      setPressedKeys((prev) => {
        const next = new Set(prev);
        next.add(k);
        return next;
      });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTool]);

  const playTone = (pan: number) => {
    try {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const panner = ctx.createStereoPanner();
      osc.type = 'sine';
      osc.frequency.value = pan < 0 ? 440 : pan > 0 ? 554.37 : 523.25;
      panner.pan.value = pan;
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
      osc.connect(panner).connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.8);
    } catch {
      notify('Trình duyệt chặn phát âm thanh tự động', 'info');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          Kiểm tra máy &amp; USB Test Phần cứng
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Bộ công cụ test nhanh bàn phím, điểm ảnh màn hình, loa trái/phải và checklist QC trước khi thu mua hoặc giao máy
        </p>
      </div>

      {/* Tool Tabs */}
      <div className="inline-flex flex-wrap rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-1 text-xs gap-1">
        {[
          { id: 'keyboard' as const, label: 'Test Bàn phím', icon: Keyboard },
          { id: 'screen' as const, label: 'Test Màn hình / Điểm chết', icon: Monitor },
          { id: 'audio' as const, label: 'Test Loa Trái / Phải', icon: Volume2 },
          { id: 'checklist' as const, label: 'Phiếu Kiểm tra 11 tiêu chí', icon: ClipboardCheck },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTool(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 font-semibold transition-colors ${
                activeTool === item.id
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {activeTool === 'keyboard' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              Nhấn bất kỳ phím nào trên laptop/bàn phím để kiểm tra tín hiệu. Đã nhận:{' '}
              <strong className="font-mono text-emerald-400">{pressedKeys.size} phím</strong>
              {lastKey && (
                <span className="ml-2 text-amber-400 font-mono">
                  (Phím vừa bấm: {lastKey})
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setPressedKeys(new Set());
                setLastKey('');
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-medium"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Đặt lại</span>
            </button>
          </div>

          <div className="space-y-1.5 overflow-x-auto pb-2">
            {TEST_KEYS.map((row, idx) => (
              <div key={idx} className="flex gap-1.5 min-w-[680px]">
                {row.map((k) => {
                  const tested = pressedKeys.has(k);
                  return (
                    <div
                      key={k}
                      className={`flex-1 rounded-lg border py-2.5 px-1.5 text-center font-mono text-[11px] font-semibold transition-colors ${
                        tested
                          ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {k}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTool === 'screen' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-5 space-y-4 text-xs">
          <p className="text-slate-400">
            Bấm vào từng màu bên dưới để hiển thị toàn màn hình, kiểm tra điểm chết, bầm đốm sáng hoặc hở sáng viền. Bấm vào màn hình để chuyển màu tiếp theo.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {SCREEN_COLORS.map((c, idx) => (
              <button
                key={c.hex}
                type="button"
                onClick={() => setScreenColorIdx(idx)}
                className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 p-3 hover:border-amber-500 text-left"
              >
                <span
                  className="h-8 w-8 rounded-lg border border-slate-400/40 shrink-0"
                  style={{ backgroundColor: c.hex }}
                />
                <span className="font-medium">{c.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {activeTool === 'audio' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-5 space-y-4 text-xs">
          <p className="text-slate-400">
            Kiểm tra độ cân bằng, rè màng loa hoặc mất kênh trái/phải bằng sóng âm thanh chuẩn.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => playTone(-1)}
              className="rounded-xl bg-sky-500/20 border border-sky-500/40 px-5 py-3 font-semibold text-sky-300 hover:bg-sky-500/30"
            >
              Phát Loa Trái (Left)
            </button>
            <button
              type="button"
              onClick={() => playTone(0)}
              className="rounded-xl bg-emerald-500/20 border border-emerald-500/40 px-5 py-3 font-semibold text-emerald-300 hover:bg-emerald-500/30"
            >
              Phát Cả Hai Loa (Stereo)
            </button>
            <button
              type="button"
              onClick={() => playTone(1)}
              className="rounded-xl bg-amber-500/20 border border-amber-500/40 px-5 py-3 font-semibold text-amber-300 hover:bg-amber-500/30"
            >
              Phát Loa Phải (Right)
            </button>
          </div>
        </div>
      )}

      {activeTool === 'checklist' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-5 space-y-4 text-xs">
          <div className="flex justify-between items-center">
            <span className="font-semibold">
              Kết quả kiểm tra nhanh ({Object.values(checks).filter(Boolean).length}/11 đạt)
            </span>
            <button
              type="button"
              onClick={() => {
                const passed = QC_CRITERIA.filter((c) => checks[c.key]).map((c) => c.label);
                navigator.clipboard?.writeText(`Kết quả test máy 2KCom (${passed.length}/11): ${passed.join(', ')}`);
                notify('Đã sao chép kết quả kiểm tra máy');
              }}
              className="rounded-lg bg-amber-500 px-3.5 py-1.5 font-semibold text-slate-950"
            >
              Sao chép kết quả
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {QC_CRITERIA.map((c) => (
              <label
                key={c.key}
                className={`flex items-center gap-2.5 rounded-lg border p-3 cursor-pointer ${
                  checks[c.key]
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                    : 'border-slate-200 dark:border-slate-800 text-slate-400'
                }`}
              >
                <input
                  type="checkbox"
                  checked={!!checks[c.key]}
                  onChange={(e) => setChecks((p) => ({ ...p, [c.key]: e.target.checked }))}
                  className="accent-emerald-500"
                />
                <span>{c.label}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Fullscreen Dead Pixel Overlay */}
      {screenColorIdx !== null && (
        <div
          onClick={() =>
            setScreenColorIdx((prev) =>
              prev === null || prev + 1 >= SCREEN_COLORS.length ? null : prev + 1
            )
          }
          className="fixed inset-0 z-50 cursor-pointer flex items-end justify-center p-6"
          style={{ backgroundColor: SCREEN_COLORS[screenColorIdx].hex }}
        >
          <div className="rounded-lg bg-black/70 px-4 py-2 text-xs text-white backdrop-blur-sm">
            {SCREEN_COLORS[screenColorIdx].name} — Bấm chuột để đổi màu tiếp theo hoặc thoát
          </div>
        </div>
      )}
    </div>
  );
};
