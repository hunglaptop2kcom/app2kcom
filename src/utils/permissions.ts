import type {
  AppPermission,
  NavTab,
  StaffAccountPublic,
  StaffMember,
} from '../types/erp.ts';

export interface PermissionMeta {
  key: AppPermission;
  group: 'screen' | 'action';
  label: string;
  description: string;
}

export const ALL_PERMISSIONS: AppPermission[] = [
  'tab:overview',
  'tab:team-chat',
  'tab:sales-pos',
  'tab:inventory',
  'tab:customers',
  'tab:repairs',
  'tab:warranty',
  'tab:finance',
  'tab:staff',
  'tab:device-sync',
  'tab:admin',
  'action:view_cost_profit',
  'action:post_jobs',
  'action:manage_commissions',
  'action:manage_staff_accounts',
  'action:manage_devices_sync',
  'action:delete_records',
];

export const PERMISSION_CATALOG: PermissionMeta[] = [
  {
    key: 'tab:overview',
    group: 'screen',
    label: 'Tổng quan điều hành',
    description: 'Xem bảng điều khiển chính và thông báo toàn hệ thống',
  },
  {
    key: 'tab:team-chat',
    group: 'screen',
    label: 'Kênh Chat & Nhận Kèo 1h',
    description: 'Chat nội bộ, bấm nhận kèo 1 tiếng và báo hoàn thành kèo',
  },
  {
    key: 'tab:sales-pos',
    group: 'screen',
    label: 'Bán Phụ Kiện (POS) & Bán Máy',
    description: 'Tạo đơn bán hàng, xuất kho máy và thu tiền quầy',
  },
  {
    key: 'tab:inventory',
    group: 'screen',
    label: 'Nhập hàng, Kho Laptop/PC & Linh kiện',
    description: 'Xem và nhập kho máy, lắp ráp PC từ linh kiện, cập nhật tồn kho',
  },
  {
    key: 'tab:customers',
    group: 'screen',
    label: 'Khách hàng & Thợ thân thiết',
    description: 'Quản lý danh sách khách lẻ, thợ đối tác và công nợ',
  },
  {
    key: 'tab:repairs',
    group: 'screen',
    label: 'Sửa chữa 6 bước, Kho sửa & Kiểm tra USB',
    description: 'Tiếp nhận máy, gắn linh kiện sửa, test QC 11 mục, bàn giao QR',
  },
  {
    key: 'tab:warranty',
    group: 'screen',
    label: 'Bảo hành lỗi lại & Máy thanh lý',
    description: 'Xử lý máy bảo hành 4 bước và máy lỗi thanh lý',
  },
  {
    key: 'tab:finance',
    group: 'screen',
    label: 'Chi phí, Báo cáo & Mô hình kinh doanh',
    description: 'Xem báo cáo doanh thu, chi phí sửa chữa và cấu hình cửa hàng',
  },
  {
    key: 'tab:staff',
    group: 'screen',
    label: 'Quản lý Nhân viên & Telegram Bot',
    description: 'Theo dõi trạng thái rảnh/kèo, nghỉ trưa, hoa hồng và gửi Telegram',
  },
  {
    key: 'tab:device-sync',
    group: 'screen',
    label: 'Kết nối Nhiều thiết bị (Từ xa)',
    description: 'Xem thiết bị đang online, đồng bộ cloud và lấy mã kết nối nhanh',
  },
  {
    key: 'tab:admin',
    group: 'screen',
    label: 'Quản trị, Danh mục, Nhật ký & Sao lưu',
    description: 'Cấu hình danh mục, sao lưu máy chủ / Google Drive và nhật ký',
  },
  {
    key: 'action:view_cost_profit',
    group: 'action',
    label: 'Xem giá vốn nhập & Lợi nhuận',
    description: 'Hiển thị giá nhập gốc của máy/linh kiện và lãi ròng',
  },
  {
    key: 'action:post_jobs',
    group: 'action',
    label: 'Đăng kèo dịch vụ mới lên Chat',
    description: 'Tạo kèo mới có địa chỉ/Google Map và giao hoặc thu hồi kèo',
  },
  {
    key: 'action:manage_commissions',
    group: 'action',
    label: 'Chỉnh sửa tay hoa hồng kèo',
    description: 'Thay đổi mức hoa hồng cố định hoặc nhập tay hoa hồng từng kèo',
  },
  {
    key: 'action:manage_staff_accounts',
    group: 'action',
    label: 'Tạo tài khoản & Phân quyền nhân viên',
    description: 'Tạo/khoá tài khoản đăng nhập và tự chọn quyền hạn từng người',
  },
  {
    key: 'action:manage_devices_sync',
    group: 'action',
    label: 'Quản lý & Ngắt kết nối thiết bị từ xa',
    description: 'Tạo mã ghép nối 6 số cho nhân viên và thu hồi thiết bị mất/cũ',
  },
  {
    key: 'action:delete_records',
    group: 'action',
    label: 'Xoá dữ liệu & Khôi phục sao lưu',
    description: 'Xoá máy, linh kiện, chi phí hoặc khôi phục dữ liệu từ bản backup',
  },
];

export const ROLE_PERMISSION_PRESETS: Record<
  StaffMember['role'],
  AppPermission[]
> = {
  'Quản trị hệ thống': [...ALL_PERMISSIONS],
  'Kỹ thuật viên': [
    'tab:overview',
    'tab:team-chat',
    'tab:repairs',
    'tab:warranty',
    'tab:inventory',
    'tab:customers',
    'tab:device-sync',
  ],
  'Bán hàng': [
    'tab:overview',
    'tab:team-chat',
    'tab:sales-pos',
    'tab:customers',
    'tab:inventory',
    'tab:repairs',
    'tab:device-sync',
  ],
  'Thủ kho': [
    'tab:overview',
    'tab:team-chat',
    'tab:inventory',
    'tab:repairs',
    'tab:warranty',
    'tab:device-sync',
    'action:view_cost_profit',
  ],
};

export function getDefaultPermissionsForRole(
  role: StaffMember['role']
): AppPermission[] {
  return [...(ROLE_PERMISSION_PRESETS[role] || ROLE_PERMISSION_PRESETS['Kỹ thuật viên'])];
}

export function isValidPermission(value: unknown): value is AppPermission {
  return typeof value === 'string' && ALL_PERMISSIONS.includes(value as AppPermission);
}

export const NAV_TAB_REQUIRED_PERMISSION: Record<NavTab, AppPermission> = {
  overview: 'tab:overview',
  'team-chat': 'tab:team-chat',
  inbound: 'tab:inventory',
  'laptop-inventory': 'tab:inventory',
  'pc-inventory': 'tab:inventory',
  'printer-inventory': 'tab:inventory',
  'camera-inventory': 'tab:inventory',
  pos: 'tab:sales-pos',
  'parts-inventory': 'tab:inventory',
  'device-sales': 'tab:sales-pos',
  quotes: 'tab:sales-pos',
  customers: 'tab:customers',
  'loyal-technicians': 'tab:customers',
  'quick-repair': 'tab:repairs',
  'repair-workflow': 'tab:repairs',
  'repair-storage': 'tab:repairs',
  'repair-parts': 'tab:inventory',
  diagnostics: 'tab:repairs',
  'warranty-returns': 'tab:warranty',
  'defective-liquidation': 'tab:warranty',
  'repair-expenses': 'tab:finance',
  'catalog-admin': 'tab:admin',
  'business-model': 'tab:finance',
  reports: 'tab:finance',
  'qr-center': 'tab:repairs',
  'activity-log': 'tab:admin',
  staff: 'tab:staff',
  'device-sync': 'tab:device-sync',
  'workspace-hub': 'tab:overview',
  'system-admin': 'tab:admin',
};

export function hasPermission(
  account: Pick<StaffAccountPublic, 'permissions' | 'isPrimaryAdmin'> | null | undefined,
  perm: AppPermission
): boolean {
  if (!account) return false;
  if (account.isPrimaryAdmin) return true;
  return Array.isArray(account.permissions) && account.permissions.includes(perm);
}

export function canAccessNavTab(
  account: Pick<StaffAccountPublic, 'permissions' | 'isPrimaryAdmin'> | null | undefined,
  tab: NavTab
): boolean {
  if (!account) return false;
  if (account.isPrimaryAdmin) return true;
  const required = NAV_TAB_REQUIRED_PERMISSION[tab];
  return hasPermission(account, required);
}

export function getFirstAllowedTab(
  account: Pick<StaffAccountPublic, 'permissions' | 'isPrimaryAdmin'> | null | undefined
): NavTab {
  const orderedTabs: NavTab[] = [
    'overview',
    'team-chat',
    'repair-workflow',
    'pos',
    'parts-inventory',
    'customers',
    'warranty-returns',
    'reports',
    'staff',
    'device-sync',
    'system-admin',
  ];
  for (const t of orderedTabs) {
    if (canAccessNavTab(account, t)) return t;
  }
  return 'overview';
}
