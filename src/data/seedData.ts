import type { ErpState } from '../types/erp';

export const QC_CRITERIA = [
  { key: 'screen', label: 'Màn hình và điểm ảnh' },
  { key: 'keyboard', label: 'Bàn phím' },
  { key: 'touchpad', label: 'Touchpad / chuột' },
  { key: 'audio', label: 'Loa và micro' },
  { key: 'camera', label: 'Camera' },
  { key: 'network', label: 'Wi-Fi và Bluetooth' },
  { key: 'usb', label: 'Cổng USB' },
  { key: 'ports', label: 'Cổng kết nối khác' },
  { key: 'battery', label: 'Pin và sạc' },
  { key: 'storage', label: 'Ổ cứng' },
  { key: 'condition', label: 'Ngoại hình và bản lề' },
] as const;

export function createSeedState(): ErpState {
  return {
    devices: [],
    parts: [],
    repairs: [],
    customers: [],
    orders: [],
    quotes: [],
    inboundReceipts: [],
    expenses: [],
    staff: [],
    attendanceRecords: [],
    logs: [],
    chatMessages: [],
    telegramReports: [],
    settings: {
      storeName: '2KCom',
      companyConfigured: false,
      subtitle: 'Quản lý bán lẻ và sửa chữa',
      phone: '',
      address: '',
      taxRatePercent: 0,
      defaultBranch: 'Cửa hàng chính',
      branches: ['Cửa hàng chính'],
      deviceFolders: ['Laptop', 'PC', 'Máy in', 'Camera'],
      partCategories: ['Linh kiện', 'Phụ kiện', 'Khác'],
      cabinetLocations: ['Kệ A1'],
    },
  };
}
