import React from 'react';
import {
  Cpu,
  MemoryStick,
  HardDrive,
  Monitor,
  BatteryCharging,
  Keyboard,
  Mouse,
  Plug,
  Zap,
  Wrench,
  Shield,
  Smartphone,
  Laptop,
  Wifi,
  Speaker,
  Fan,
  Package,
} from 'lucide-react';

export interface PartIconOption {
  key: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: string;
}

export const PART_ICON_OPTIONS: PartIconOption[] = [
  { key: 'cpu', label: 'IC / Main', icon: Cpu, tone: 'text-indigo-400 bg-indigo-500/15 border-indigo-500/30' },
  { key: 'ram', label: 'RAM', icon: MemoryStick, tone: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30' },
  { key: 'storage', label: 'Ổ cứng SSD', icon: HardDrive, tone: 'text-sky-400 bg-sky-500/15 border-sky-500/30' },
  { key: 'screen', label: 'Màn hình', icon: Monitor, tone: 'text-cyan-400 bg-cyan-500/15 border-cyan-500/30' },
  { key: 'battery', label: 'Pin', icon: BatteryCharging, tone: 'text-lime-400 bg-lime-500/15 border-lime-500/30' },
  { key: 'keyboard', label: 'Bàn phím', icon: Keyboard, tone: 'text-amber-400 bg-amber-500/15 border-amber-500/30' },
  { key: 'mouse', label: 'Chuột', icon: Mouse, tone: 'text-orange-400 bg-orange-500/15 border-orange-500/30' },
  { key: 'charger', label: 'Củ sạc', icon: Plug, tone: 'text-yellow-400 bg-yellow-500/15 border-yellow-500/30' },
  { key: 'cable', label: 'Cáp sạc', icon: Zap, tone: 'text-amber-300 bg-amber-500/15 border-amber-500/30' },
  { key: 'wrench', label: 'Dịch vụ', icon: Wrench, tone: 'text-rose-400 bg-rose-500/15 border-rose-500/30' },
  { key: 'shield', label: 'Kính / Ốp', icon: Shield, tone: 'text-teal-400 bg-teal-500/15 border-teal-500/30' },
  { key: 'smartphone', label: 'Điện thoại', icon: Smartphone, tone: 'text-pink-400 bg-pink-500/15 border-pink-500/30' },
  { key: 'laptop', label: 'Laptop', icon: Laptop, tone: 'text-blue-400 bg-blue-500/15 border-blue-500/30' },
  { key: 'wifi', label: 'Card Wi-Fi', icon: Wifi, tone: 'text-violet-400 bg-violet-500/15 border-violet-500/30' },
  { key: 'speaker', label: 'Loa / Tai nghe', icon: Speaker, tone: 'text-fuchsia-400 bg-fuchsia-500/15 border-fuchsia-500/30' },
  { key: 'fan', label: 'Quạt / Tản nhiệt', icon: Fan, tone: 'text-slate-300 bg-slate-500/20 border-slate-500/30' },
  { key: 'package', label: 'Khác', icon: Package, tone: 'text-slate-300 bg-slate-500/15 border-slate-500/30' },
];

export function inferPartIconKey(icon?: string, category?: string): string {
  if (icon && PART_ICON_OPTIONS.some((o) => o.key === icon)) return icon;
  const cat = (category || '').toLowerCase();
  if (cat.includes('ram')) return 'ram';
  if (cat.includes('ổ cứng') || cat.includes('ssd') || cat.includes('hdd')) return 'storage';
  if (cat.includes('màn hình') || cat.includes('mặt kính')) return 'screen';
  if (cat.includes('pin')) return 'battery';
  if (cat.includes('bàn phím')) return 'keyboard';
  if (cat.includes('chuột')) return 'mouse';
  if (cat.includes('củ sạc')) return 'charger';
  if (cat.includes('cáp')) return 'cable';
  if (cat.includes('tai nghe') || cat.includes('loa')) return 'speaker';
  if (cat.includes('ốp') || cat.includes('cường lực')) return 'shield';
  if (cat.includes('dịch vụ')) return 'wrench';
  if (cat.includes('ic') || cat.includes('main')) return 'cpu';
  if (cat.includes('phụ kiện laptop')) return 'laptop';
  return 'package';
}

export const PartIconBadge: React.FC<{
  icon?: string;
  category?: string;
  size?: 'sm' | 'md';
}> = ({ icon, category, size = 'md' }) => {
  const key = inferPartIconKey(icon, category);
  const opt = PART_ICON_OPTIONS.find((o) => o.key === key) || PART_ICON_OPTIONS[PART_ICON_OPTIONS.length - 1];
  const Icon = opt.icon;
  return (
    <span
      title={opt.label}
      className={`inline-flex shrink-0 items-center justify-center rounded-lg border ${opt.tone} ${
        size === 'sm' ? 'h-6 w-6' : 'h-8 w-8'
      }`}
    >
      <Icon className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
    </span>
  );
};

export const PartIconPicker: React.FC<{
  value: string;
  onChange: (key: string) => void;
}> = ({ value, onChange }) => {
  return (
    <div className="grid grid-cols-6 sm:grid-cols-9 gap-1.5">
      {PART_ICON_OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const selected = value === opt.key;
        return (
          <button
            key={opt.key}
            type="button"
            title={opt.label}
            onClick={() => onChange(opt.key)}
            className={`flex flex-col items-center justify-center gap-1 rounded-lg border p-2 text-[10px] transition-colors ${
              selected
                ? 'border-amber-500 bg-amber-500/20 text-amber-300 font-semibold'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] text-slate-400 hover:border-slate-500 hover:text-slate-200'
            }`}
          >
            <Icon className="h-4 w-4" />
            <span className="truncate w-full text-center">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
};
