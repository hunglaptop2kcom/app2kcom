import React, { useMemo, useState } from 'react';
import { BookOpen, Camera, Check, Cpu, Laptop, Monitor, Printer, Search, Sliders } from 'lucide-react';
import {
  CAMERA_SPEC_CHIPS,
  getEffectiveHardwarePresets,
  HardwareQuickPreset,
  PRINTER_SPEC_CHIPS,
  SPEC_BUILDER_CHIPS,
} from '../../data/hardwarePresets';
import { useErpStore } from '../../store/useErpStore';
import { DeviceKind } from '../../types/erp';
import { formatVnd } from '../../utils/format';

interface QuickSpecPickerProps {
  kind: DeviceKind;
  specs: string;
  selectedPresetId?: string;
  onApplyPreset: (preset: HardwareQuickPreset) => void;
  onChangeSpecs: (nextSpecs: string) => void;
}

const KIND_LABELS: Record<DeviceKind, string> = {
  laptop: 'Laptop',
  pc: 'Máy tính PC',
  printer: 'Máy in',
  camera: 'Camera an ninh',
};

export const QuickSpecPicker: React.FC<QuickSpecPickerProps> = ({
  kind,
  specs,
  selectedPresetId,
  onApplyPreset,
  onChangeSpecs,
}) => {
  const { state } = useErpStore();
  const [mode, setMode] = useState<'catalog' | 'custom'>('catalog');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [pickedId, setPickedId] = useState<string>(selectedPresetId || '');

  const [cpu, setCpu] = useState('');
  const [ram, setRam] = useState('');
  const [ssd, setSsd] = useState('');
  const [extra, setExtra] = useState('');
  const [psu, setPsu] = useState('');

  const kindPresets = useMemo(
    () => getEffectiveHardwarePresets(state.settings, kind),
    [state.settings, kind]
  );

  const categories = useMemo(
    () => ['ALL', ...Array.from(new Set(kindPresets.map((p) => p.category)))],
    [kindPresets]
  );

  const activeCategory = categories.includes(categoryFilter) ? categoryFilter : 'ALL';

  const visibleCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return kindPresets.filter((p) => {
      if (activeCategory !== 'ALL' && p.category !== activeCategory) return false;
      if (!q) return true;
      return `${p.brand} ${p.model} ${p.specs} ${p.category}`
        .toLowerCase()
        .includes(q);
    });
  }, [kindPresets, activeCategory, catalogSearch]);

  const applyParts = (
    nCpu: string,
    nRam: string,
    nSsd: string,
    nExtra: string,
    nPsu: string
  ) => {
    const parts = [nCpu, nRam, nSsd, nExtra, nPsu].filter(Boolean);
    if (parts.length > 0) {
      setPickedId('');
      onChangeSpecs(parts.join(' / '));
    }
  };

  const slotLabels =
    kind === 'printer'
      ? {
          s1: '1. Công nghệ in',
          s2: '2. Khổ giấy & Kết nối',
          s3: '3. Mã hộp mực / Vật tư',
          s4: '4. Tốc độ & Tính năng',
          card1: 'Loại:',
          card2: 'Kết nối:',
          card3: 'Mực:',
          card4: 'Tốc độ:',
          chips: PRINTER_SPEC_CHIPS,
        }
      : kind === 'camera'
      ? {
          s1: '1. Độ phân giải cảm biến',
          s2: '2. Kết nối & Vị trí lắp',
          s3: '3. Phương thức lưu trữ',
          s4: '4. Tính năng thông minh / Hồng ngoại',
          card1: 'Độ nét:',
          card2: 'Loại:',
          card3: 'Lưu trữ:',
          card4: 'Tính năng:',
          chips: CAMERA_SPEC_CHIPS,
        }
      : {
          s1: '1. Bộ vi xử lý (CPU)',
          s2: '2. Bộ nhớ RAM',
          s3: '3. Ổ cứng lưu trữ (SSD)',
          s4: '4. Màn hình / Card đồ hoạ (GPU)',
          card1: 'CPU:',
          card2: 'RAM:',
          card3: 'SSD:',
          card4: kind === 'laptop' ? 'Màn/GPU:' : 'GPU/Nguồn:',
          chips: {
            cpu: SPEC_BUILDER_CHIPS.cpu,
            ram: SPEC_BUILDER_CHIPS.ram,
            storage: SPEC_BUILDER_CHIPS.ssd,
            extra: SPEC_BUILDER_CHIPS.displayOrGpu,
          },
        };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0e1523] p-3.5 space-y-3 text-xs">
      {/* Top Bar of Catalog Configurator */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {kind === 'laptop' ? (
            <Laptop className="h-4 w-4 text-amber-400 shrink-0" />
          ) : kind === 'pc' ? (
            <Monitor className="h-4 w-4 text-sky-400 shrink-0" />
          ) : kind === 'printer' ? (
            <Printer className="h-4 w-4 text-emerald-400 shrink-0" />
          ) : (
            <Camera className="h-4 w-4 text-indigo-400 shrink-0" />
          )}
          <span className="font-semibold text-slate-900 dark:text-white">
            Catalog Cấu hình {KIND_LABELS[kind]}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-0.5">
            <button
              type="button"
              onClick={() => setMode('catalog')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                mode === 'catalog'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <BookOpen className="h-3 w-3" />
              <span>Catalog mẫu ({kindPresets.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('custom')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                mode === 'custom'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Sliders className="h-3 w-3" />
              <span>Ghép thông số</span>
            </button>
          </div>

          {specs && (
            <button
              type="button"
              onClick={() => {
                setPickedId('');
                setCpu('');
                setRam('');
                setSsd('');
                setExtra('');
                setPsu('');
                onChangeSpecs('');
              }}
              className="text-[11px] text-slate-400 hover:text-rose-400 whitespace-nowrap"
            >
              Xoá chọn
            </button>
          )}
        </div>
      </div>

      {mode === 'catalog' ? (
        <div className="space-y-2.5">
          {/* Category Tabs + Search */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    activeCategory === cat
                      ? 'bg-slate-800 dark:bg-sky-500/20 text-white dark:text-sky-300 border border-sky-500/40'
                      : 'border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:border-slate-500'
                  }`}
                >
                  {cat === 'ALL' ? 'Tất cả phân khúc' : cat}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="h-3 w-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="Tìm model, thông số..."
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] pl-7 pr-2.5 py-1 text-[11px] w-44 focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Structured Catalog Cards Grid */}
          {visibleCatalog.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-800 py-5 text-center text-[11px] text-slate-400">
              Không tìm thấy cấu hình phù hợp trong Catalog.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
              {visibleCatalog.map((item) => {
                const isSelected = pickedId === item.id || specs === item.specs;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setPickedId(item.id);
                      setCpu(item.cpu);
                      setRam(item.ram);
                      setSsd(item.storage);
                      setExtra(item.gpuOrScreen);
                      onApplyPreset(item);
                    }}
                    className={`text-left rounded-lg border p-2.5 transition-colors space-y-1.5 ${
                      isSelected
                        ? 'border-amber-500 bg-amber-500/10'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] hover:border-amber-500/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] text-slate-400 truncate">
                          {item.category} · {item.tier}
                        </div>
                        <div className="font-bold text-slate-900 dark:text-white truncate">
                          {item.brand} {item.model}
                        </div>
                      </div>
                      {isSelected && (
                        <Check className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] text-slate-500 dark:text-slate-300">
                      <div className="truncate">
                        <span className="text-slate-400">{slotLabels.card1}</span> {item.cpu}
                      </div>
                      <div className="truncate">
                        <span className="text-slate-400">{slotLabels.card2}</span> {item.ram}
                      </div>
                      <div className="truncate">
                        <span className="text-slate-400">{slotLabels.card3}</span> {item.storage}
                      </div>
                      <div className="truncate">
                        <span className="text-slate-400">{slotLabels.card4}</span>{' '}
                        {item.gpuOrScreen}
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1 border-t border-slate-200/70 dark:border-slate-800/70 text-[10px] font-mono tabular-nums">
                      <span className="text-slate-400">
                        Vốn: {formatVnd(item.costPrice)}
                      </span>
                      <span className="font-bold text-emerald-400">
                        Bán: {formatVnd(item.retailPrice)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Modular Slot Catalog Builder */
        <div className="space-y-2 pt-1">
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <Cpu className="h-3.5 w-3.5 text-sky-400" />
            <span>Chọn từng thông số Catalog để tự ghép cấu hình {KIND_LABELS[kind]}:</span>
          </div>

          <div className="grid grid-cols-1 gap-2">
            <div>
              <div className="text-[10px] font-semibold text-slate-400 mb-1">
                {slotLabels.s1}
              </div>
              <div className="flex flex-wrap gap-1">
                {slotLabels.chips.cpu.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => {
                      const next = cpu === item ? '' : item;
                      setCpu(next);
                      applyParts(next, ram, ssd, extra, psu);
                    }}
                    className={`rounded-md border px-2 py-1 text-[10px] transition-colors ${
                      cpu === item
                        ? 'border-sky-400 bg-sky-500/20 text-sky-200 font-semibold'
                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111927] text-slate-600 dark:text-slate-300 hover:border-sky-500'
                    }`}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <div className="text-[10px] font-semibold text-slate-400 mb-1">
                  {slotLabels.s2}
                </div>
                <div className="flex flex-wrap gap-1">
                  {slotLabels.chips.ram.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => {
                        const next = ram === item ? '' : item;
                        setRam(next);
                        applyParts(cpu, next, ssd, extra, psu);
                      }}
                      className={`rounded-md border px-2 py-1 text-[10px] transition-colors ${
                        ram === item
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200 font-semibold'
                          : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111927] text-slate-600 dark:text-slate-300 hover:border-emerald-500'
                      }`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[10px] font-semibold text-slate-400 mb-1">
                  {slotLabels.s3}
                </div>
                <div className="flex flex-wrap gap-1">
                  {slotLabels.chips.storage.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => {
                        const next = ssd === item ? '' : item;
                        setSsd(next);
                        applyParts(cpu, ram, next, extra, psu);
                      }}
                      className={`rounded-md border px-2 py-1 text-[10px] transition-colors ${
                        ssd === item
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200 font-semibold'
                          : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111927] text-slate-600 dark:text-slate-300 hover:border-amber-500'
                      }`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <div className="text-[10px] font-semibold text-slate-400 mb-1">
                {slotLabels.s4}
              </div>
              <div className="flex flex-wrap gap-1">
                {slotLabels.chips.extra.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => {
                      const next = extra === item ? '' : item;
                      setExtra(next);
                      applyParts(cpu, ram, ssd, next, psu);
                    }}
                    className={`rounded-md border px-2 py-1 text-[10px] transition-colors ${
                      extra === item
                        ? 'border-purple-400 bg-purple-500/20 text-purple-200 font-semibold'
                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111927] text-slate-600 dark:text-slate-300 hover:border-purple-500'
                    }`}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>

            {kind === 'pc' && (
              <div>
                <div className="text-[10px] font-semibold text-slate-400 mb-1">
                  5. Nguồn / Tản nhiệt / Bản quyền
                </div>
                <div className="flex flex-wrap gap-1">
                  {SPEC_BUILDER_CHIPS.psuOrExtra.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => {
                        const next = psu === item ? '' : item;
                        setPsu(next);
                        applyParts(cpu, ram, ssd, extra, next);
                      }}
                      className={`rounded-md border px-2 py-1 text-[10px] transition-colors ${
                        psu === item
                          ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200 font-semibold'
                          : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111927] text-slate-600 dark:text-slate-300 hover:border-cyan-500'
                      }`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
