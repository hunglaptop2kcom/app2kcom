import type { CatalogDevicePreset, DeviceKind, StoreSettings } from '../types/erp';

export interface HardwareQuickPreset extends CatalogDevicePreset {}

export const HARDWARE_QUICK_PRESETS: HardwareQuickPreset[] = [];

export function getEffectiveHardwarePresets(
  settings: StoreSettings,
  kind?: DeviceKind
): HardwareQuickPreset[] {
  const hiddenIds = new Set(settings.hiddenPresetIds || []);
  return [...HARDWARE_QUICK_PRESETS, ...(settings.customHardwarePresets || [])].filter(
    (preset) => !hiddenIds.has(preset.id) && (!kind || preset.kind === kind)
  );
}

export const SPEC_BUILDER_CHIPS = {
  cpu: ['Intel Core i3', 'Intel Core i5', 'Intel Core i7', 'AMD Ryzen 5', 'AMD Ryzen 7'],
  ram: ['8GB', '16GB', '32GB', '64GB'],
  ssd: ['256GB SSD', '512GB NVMe', '1TB NVMe', '2TB NVMe'],
  displayOrGpu: ['FHD', 'FHD IPS', '2K', 'Intel Graphics', 'NVIDIA GeForce'],
  psuOrExtra: ['Nguồn 450W', 'Nguồn 550W', 'Nguồn 650W', 'Tản nhiệt khí'],
};

export const PRINTER_SPEC_CHIPS = {
  cpu: ['Laser đơn sắc', 'Laser màu', 'In phun màu'],
  ram: ['USB', 'USB / Wi-Fi', 'USB / Ethernet'],
  storage: ['Hộp mực tiêu chuẩn', 'Hộp mực dung lượng cao'],
  extra: ['In hai mặt', 'In một mặt', 'ADF'],
};

export const CAMERA_SPEC_CHIPS = {
  cpu: ['2MP / Full HD', '4MP / 2K', '5MP / 3K', '8MP / 4K'],
  ram: ['Camera trong nhà', 'Camera ngoài trời', 'Camera PTZ'],
  storage: ['Thẻ nhớ microSD', 'Đầu ghi NVR', 'Lưu trữ đám mây'],
  extra: ['Hồng ngoại', 'Phát hiện chuyển động', 'Đàm thoại hai chiều'],
};

export const REPAIR_DEVICE_QUICK_PICKS = [
  'Laptop',
  'Máy tính để bàn',
  'Máy in',
  'Camera',
];

export interface RepairIssueQuickPick {
  id: string;
  label: string;
  issue: string;
  suggestedQuote: number;
  partName?: string;
  partCost?: number;
  icon: string;
}

export const REPAIR_ISSUE_QUICK_PICKS: RepairIssueQuickPick[] = [];
