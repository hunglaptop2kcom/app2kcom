export type NavTab =
  | 'overview'
  | 'inbound'
  | 'laptop-inventory'
  | 'pc-inventory'
  | 'printer-inventory'
  | 'camera-inventory'
  | 'pos'
  | 'parts-inventory'
  | 'device-sales'
  | 'quotes'
  | 'customers'
  | 'loyal-technicians'
  | 'quick-repair'
  | 'repair-workflow'
  | 'repair-storage'
  | 'repair-parts'
  | 'diagnostics'
  | 'warranty-returns'
  | 'defective-liquidation'
  | 'repair-expenses'
  | 'catalog-admin'
  | 'business-model'
  | 'reports'
  | 'activity-log'
  | 'staff'
  | 'team-chat'
  | 'qr-center'
  | 'device-sync'
  | 'workspace-hub'
  | 'system-admin';

export type DeviceKind = 'laptop' | 'pc' | 'printer' | 'camera';
export type DeviceStatus = 'available' | 'reserved' | 'warranty' | 'defective' | 'sold';

export interface DeviceItem {
  id: string;
  kind: DeviceKind;
  brand: string;
  model: string;
  specs: string;
  color: string;
  imeiOrSerial: string;
  condition: 'Mới 100%' | 'Like New 99%' | 'Đã qua sử dụng';
  branch: string;
  costPrice: number;
  retailPrice: number;
  depositAmount: number;
  reservedCustomerName?: string;
  status: DeviceStatus;
  supplier: string;
  importedAt: string; // ISO date
  soldAt?: string;
  warrantyMonths: number;
  note?: string;
}

export interface PartItem {
  id: string;
  sku: string;
  barcode: string;
  name: string;
  category: string;
  compatibleFolders: string[];
  origin: string;
  qty: number;
  minQty: number;
  unit: string;
  location: string;
  costPrice: number;
  wholesalePrice: number;
  technicianPrice: number;
  retailPrice: number;
  icon?: string;
  updatedAt: string;
}

export type RepairStep = 1 | 2 | 3 | 4 | 5 | 6;
export type WarrantyStep = 1 | 2 | 3 | 4;

export interface RepairPartUsed {
  partId: string;
  sku: string;
  name: string;
  qty: number;
  unitCost: number;
  icon?: string;
  isCustom?: boolean;
}

export interface WarrantyClaimHistoryEntry {
  id: string;
  date: string;
  claimTicketCode: string;
  issue: string;
  resolution: string;
  extraCost: number;
}

export interface RepairTicket {
  id: string;
  code: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  deviceName: string;
  color: string;
  issue: string;
  imeiOrSn: string;
  technician: string;
  step: RepairStep;
  outcome: 'active' | 'completed' | 'returned_unrepaired';
  quotedPrice: number;
  paidAmount: number;
  partsUsed: RepairPartUsed[];
  qcChecklist: Record<string, boolean>;
  warrantyMonths: number;
  warrantyUntil?: string;
  promisedDate?: string;
  cskhCalled: boolean;
  notes: string;
  deviceCondition?: string;
  deviceImages?: string[];
  isWarrantyClaim?: boolean;
  parentTicketCode?: string;
  warrantyStep?: WarrantyStep;
  warrantyClaimCount?: number;
  warrantyResolution?: 'pending' | 'free_warranty' | 'part_replaced' | 'paid_new_fault' | 'handed_back';
  warrantyHistory?: WarrantyClaimHistoryEntry[];
  waitingForParts?: boolean;
  waitingPartName?: string;
  waitingPartSince?: string;
  serviceType?: JobLocationType;
  repairMode?: 'workflow' | 'quick';
  customerAddress?: string;
  mapUrl?: string;
  linkedJobId?: string;
  linkedJobCode?: string;
  transferredToWorkflowAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type CustomerTier =
  | 'potential'
  | 'vip'
  | 'loyal'
  | 'technician'
  | 'agency'
  | 'retail'
  | 'new';

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address: string;
  tier: CustomerTier;
  discountPercent?: number;
  partnerShop?: string;
  mapUrl?: string;
  note: string;
  totalSpent: number;
  totalPaid: number;
  devicesBought: number;
  createdAt: string;
}

export interface OrderLineItem {
  id: string;
  refType: 'part' | 'device';
  refId: string;
  skuOrImei: string;
  name: string;
  qty: number;
  unitPrice: number;
  unitCost: number;
}

export type DeliveryStatus = 'preparing' | 'shipping' | 'delivered';

export interface SalesOrder {
  id: string;
  code: string;
  orderType: 'pos' | 'device';
  customerId: string;
  customerName: string;
  customerPhone: string;
  items: OrderLineItem[];
  subtotal: number;
  discount: number;
  taxAmount: number;
  total: number;
  paidAmount: number;
  paymentMethod: 'Tiền mặt' | 'Chuyển khoản' | 'Quẹt thẻ' | 'Ghi nợ';
  staffName: string;
  warrantyMonths?: number;
  deliveryType?: 'pickup' | 'delivery';
  deliveryStatus?: DeliveryStatus;
  deliveryAddress?: string;
  deliveryMapUrl?: string;
  deliveryStaffName?: string;
  deliveryNote?: string;
  deliveredAt?: string;
  createdAt: string;
}

export interface SalesQuote {
  id: string;
  code: string;
  customerId?: string;
  customerName: string;
  customerPhone: string;
  items: {
    id: string;
    name: string;
    skuOrImei: string;
    qty: number;
    unitPrice: number;
  }[];
  subtotal: number;
  discount: number;
  taxRatePercent: number;
  taxAmount: number;
  total: number;
  staffName: string;
  warrantyMonths: number;
  note: string;
  createdAt: string;
  validUntil: string;
}

export interface InboundReceipt {
  id: string;
  code: string;
  receiptType: 'device' | 'part';
  supplier: string;
  summary: string;
  totalQty: number;
  totalCost: number;
  staffName: string;
  createdAt: string;
}

export interface RepairExpense {
  id: string;
  title: string;
  category: 'Linh kiện ngoài' | 'Vật tư tiêu hao' | 'Vận chuyển' | 'Bảo hành' | 'Khác';
  amount: number;
  ticketCode?: string;
  note: string;
  createdAt: string;
}

export type StaffWorkStatus = 'idle' | 'shop_job' | 'onsite_job';
export type JobLocationType = 'shop' | 'onsite';

export interface StaffMember {
  id: string;
  name: string;
  role: 'Quản trị hệ thống' | 'Kỹ thuật viên' | 'Bán hàng' | 'Thủ kho';
  phone: string;
  active: boolean;
  specialty: string;
  workStatus?: StaffWorkStatus;
  workStatusNote?: string;
  workStatusUpdatedAt?: string;
  idleSince?: string;
  fixedCommissionShop?: number;
  fixedCommissionOnsite?: number;
}

export interface ActivityLog {
  id: string;
  timestamp: string;
  actor: string;
  module: string;
  action: string;
  detail: string;
}

export interface StoreSettings {
  storeName: string;
  companyConfigured?: boolean;
  subtitle: string;
  phone: string;
  address: string;
  taxRatePercent: number;
  defaultBranch: string;
  branches: string[];
  deviceFolders: string[];
  partCategories: string[];
  cabinetLocations: string[];
  commissionMode?: 'fixed_vnd' | 'percent';
  fixedShopCommission?: number;
  fixedOnsiteCommission?: number;
  commissionPercent?: number;
  jobTimeLimitMinutes?: number;
  autoAssignEnabled?: boolean;
  autoAssignIdleMinutes?: number;
  autoAssignIncludeAllRoles?: boolean;
  lunchBreakEnabled?: boolean;
  lunchBreakStart?: string;
  lunchBreakEnd?: string;
  lunchBreakManualOff?: boolean;
  lunchBreakNote?: string;
  workShiftStart?: string; // e.g. '08:00'
  workShiftEnd?: string; // e.g. '17:30'
  requireCheckInForJobs?: boolean;
  telegramChatId?: string;
  telegramRealtimeEnabled?: boolean;
  telegramIncludeCommission?: boolean;
  backupScheduleEnabled?: boolean;
  backupFrequency?: 'daily' | 'hourly';
  backupTime?: string;
  backupIntervalHours?: number;
  backupDestination?: 'server' | 'drive' | 'both';
  googleDriveAppsScriptUrl?: string;
  googleDriveAppsScriptApiKey?: string;
  lastServerBackupAt?: string;
  lastServerBackupFile?: string;
  lastDriveBackupAt?: string;
  lastDriveBackupFileName?: string;
  lastScheduledSlot?: string;
  customHardwarePresets?: CatalogDevicePreset[];
  hiddenPresetIds?: string[];
}

export interface CatalogDevicePreset {
  id: string;
  kind: DeviceKind;
  category: string;
  tier: string;
  label: string;
  brand: string;
  model: string;
  cpu: string;
  ram: string;
  storage: string;
  gpuOrScreen: string;
  specs: string;
  costPrice: number;
  retailPrice: number;
  warrantyMonths: number;
}

export type ChatJobStatus = 'open' | 'claimed' | 'completed' | 'expired';

export interface ServiceJobData {
  id: string;
  code: string;
  title: string;
  deviceName: string;
  issue: string;
  rewardAmount: number;
  priority: 'Bình thường' | 'Gấp' | 'VIP';
  locationType?: JobLocationType;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
  mapUrl?: string;
  deviceImages?: string[];
  scheduledAt?: string;
  scheduledGoAt?: string;
  scheduledFinishAt?: string;
  departedAt?: string;
  calledCustomerAt?: string;
  callNote?: string;
  receivedToShopAt?: string;
  fixedCommission?: number;
  manualCommission?: number;
  commissionNote?: string;
  linkedTicketCode?: string;
  status: ChatJobStatus;
  postedBy: string;
  claimedBy?: string;
  claimedAt?: string;
  deadlineAt?: string;
  completedAt?: string;
  expiredCount?: number;
  autoAssigned?: boolean;
  autoAssignedReason?: string;
  queuedFor?: string;
  queuedBy?: string;
  queuedAt?: string;
}

export interface TeamChatMessage {
  id: string;
  senderName: string;
  senderRole: StaffMember['role'];
  type: 'text' | 'job' | 'system';
  content: string;
  job?: ServiceJobData;
  createdAt: string;
}

export interface AttendanceRecord {
  id: string;
  staffId: string;
  staffName: string;
  staffRole: StaffMember['role'];
  date: string; // YYYY-MM-DD local
  checkInAt: string;
  checkOutAt?: string;
  workMinutes?: number;
  lateMinutes?: number;
  overtimeMinutes?: number;
  jobsCompletedCount?: number;
  shopJobsCount?: number;
  onsiteJobsCount?: number;
  commissionTotal?: number;
  status: 'working' | 'checked_out';
  note?: string;
  eodTelegramSent?: boolean;
}

export interface TelegramReportLog {
  id: string;
  type: 'realtime' | 'daily' | 'monthly' | 'company' | 'test';
  title: string;
  preview: string;
  chatId: string;
  delivered: boolean;
  error?: string;
  createdAt: string;
}

export interface ErpState {
  devices: DeviceItem[];
  parts: PartItem[];
  repairs: RepairTicket[];
  customers: Customer[];
  orders: SalesOrder[];
  quotes: SalesQuote[];
  inboundReceipts: InboundReceipt[];
  expenses: RepairExpense[];
  staff: StaffMember[];
  attendanceRecords?: AttendanceRecord[];
  logs: ActivityLog[];
  chatMessages: TeamChatMessage[];
  telegramReports?: TelegramReportLog[];
  settings: StoreSettings;
}

export type AppPermission =
  | 'tab:overview'
  | 'tab:team-chat'
  | 'tab:sales-pos'
  | 'tab:inventory'
  | 'tab:customers'
  | 'tab:repairs'
  | 'tab:warranty'
  | 'tab:finance'
  | 'tab:staff'
  | 'tab:device-sync'
  | 'tab:admin'
  | 'action:view_cost_profit'
  | 'action:post_jobs'
  | 'action:manage_commissions'
  | 'action:manage_staff_accounts'
  | 'action:manage_devices_sync'
  | 'action:delete_records';

export interface StaffAccountPublic {
  id: string;
  staffId: string;
  staffName: string;
  role: StaffMember['role'];
  username: string;
  permissions: AppPermission[];
  active: boolean;
  isPrimaryAdmin?: boolean;
  isDefaultPassword?: boolean;
  createdAt: string;
  lastLoginAt?: string;
}

export interface ConnectedDeviceInfo {
  deviceId: string;
  deviceName: string;
  deviceType: 'desktop' | 'mobile' | 'tablet';
  staffName: string;
  username: string;
  role: string;
  activeTab: string;
  connectedAt: string;
  lastSeenAt: string;
  online: boolean;
  ipHint?: string;
}

export interface DevicePairingCodeInfo {
  code: string;
  targetAccountId: string;
  targetStaffName: string;
  targetUsername: string;
  expiresAt: string;
  createdBy: string;
}

