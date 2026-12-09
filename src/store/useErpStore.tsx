import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createSeedState } from '../data/seedData';
import {
  ActivityLog,
  AttendanceRecord,
  Customer,
  CustomerTier,
  DeliveryStatus,
  DeviceItem,
  ErpState,
  JobLocationType,
  OrderLineItem,
  PartItem,
  RepairExpense,
  RepairPartUsed,
  RepairStep,
  RepairTicket,
  SalesQuote,
  SalesOrder,
  ServiceJobData,
  StaffMember,
  StaffWorkStatus,
  StoreSettings,
  TeamChatMessage,
  TelegramReportLog,
  WarrantyStep,
} from '../types/erp';
import { addMonthsIso, generateId, generateTicketCode } from '../utils/format';
import {
  buildAttendanceEodTelegramReport,
  buildJobLifecycleRealtimeDetail,
  buildRealtimeTelegramReport,
  buildRepairRealtimeDetail,
  buildWarrantyRealtimeDetail,
  computeDefaultFixedCommission,
  formatWorkStatusLabel,
} from '../utils/telegramReports';
import { sanitizeMapUrl } from '../utils/urlSafety';
import { getDriveAccessToken, uploadNewDriveBackup } from '../utils/googleDrive';
import {
  hasAppsScriptDriveConfig,
  uploadAppsScriptBackup,
} from '../utils/googleAppsScriptDrive';
import {
  findEligibleAutoAssignStaff,
  isCompanyLunchBreakActive,
} from '../utils/dispatchAndSchedule';
import { authFetch, getMemoryAuthToken } from '../utils/authSession';
import { useAuthStore } from './useAuthStore';

const STORAGE_KEY = '2kcom_erp_state_v1';

interface ToastMessage {
  id: string;
  type: 'success' | 'info' | 'error';
  message: string;
}

interface ErpContextValue {
  state: ErpState;
  activeActor: string;
  setActiveActor: (name: string) => void;
  toasts: ToastMessage[];
  notify: (message: string, type?: ToastMessage['type']) => void;
  dismissToast: (id: string) => void;

  // Parts
  addPart: (part: Omit<PartItem, 'id' | 'updatedAt'>) => void;
  updatePart: (id: string, patch: Partial<PartItem>) => void;
  deletePart: (id: string) => void;
  restockPart: (id: string, addedQty: number, newCostPrice?: number, supplier?: string) => void;
  importPartsBulk: (items: Omit<PartItem, 'id' | 'updatedAt'>[]) => void;

  // Devices (Laptop & PC)
  addDevice: (device: Omit<DeviceItem, 'id' | 'importedAt'>) => void;
  assemblePcFromParts: (payload: {
    brand: string;
    model: string;
    imeiOrSerial: string;
    condition: DeviceItem['condition'];
    branch: string;
    retailPrice: number;
    warrantyMonths: number;
    customSpecs?: string;
    note?: string;
    parts: { partId: string; qty: number }[];
  }) => DeviceItem | null;
  updateDevice: (id: string, patch: Partial<DeviceItem>) => void;
  deleteDevice: (id: string) => void;
  reserveDevice: (id: string, customerName: string, depositAmount: number) => void;
  sellDevice: (payload: {
    deviceId: string;
    customerId?: string;
    customerName: string;
    customerPhone: string;
    finalPrice: number;
    paidAmount: number;
    paymentMethod: SalesOrder['paymentMethod'];
    warrantyMonths: number;
    deliveryType?: 'pickup' | 'delivery';
    deliveryStatus?: DeliveryStatus;
    deliveryAddress?: string;
    deliveryMapUrl?: string;
    deliveryStaffName?: string;
    deliveryNote?: string;
  }) => SalesOrder | null;

  // POS Checkout & Order Delivery
  checkoutPos: (payload: {
    customerId?: string;
    customerName: string;
    customerPhone: string;
    cart: { partId: string; qty: number; unitPrice: number }[];
    discount: number;
    paidAmount: number;
    paymentMethod: SalesOrder['paymentMethod'];
    warrantyMonths?: number;
    deliveryType?: 'pickup' | 'delivery';
    deliveryStatus?: DeliveryStatus;
    deliveryAddress?: string;
    deliveryMapUrl?: string;
    deliveryStaffName?: string;
    deliveryNote?: string;
  }) => SalesOrder | null;
  updateOrderDelivery: (
    orderId: string,
    patch: {
      deliveryType?: 'pickup' | 'delivery';
      deliveryStatus?: DeliveryStatus;
      deliveryAddress?: string;
      deliveryMapUrl?: string;
      deliveryStaffName?: string;
      deliveryNote?: string;
    }
  ) => void;

  // Repairs
  createRepairTicket: (payload: {
    customerId?: string;
    customerName: string;
    customerPhone: string;
    deviceName: string;
    color: string;
    issue: string;
    imeiOrSn: string;
    technician: string;
    quotedPrice: number;
    promisedDate?: string;
    notes?: string;
    deviceCondition?: string;
    deviceImages?: string[];
    serviceType?: JobLocationType;
    repairMode?: 'workflow' | 'quick';
    customerAddress?: string;
    mapUrl?: string;
    linkedJobId?: string;
    linkedJobCode?: string;
  }) => RepairTicket;
  updateRepairTicket: (id: string, patch: Partial<RepairTicket>) => void;
  setRepairWaitingParts: (ticketId: string, waiting: boolean, partName?: string) => void;
  transferOnsiteToWorkflow: (ticketId: string) => void;
  attachPartToRepair: (ticketId: string, partId: string, qty: number) => boolean;
  attachCustomPartToRepair: (
    ticketId: string,
    payload: {
      name: string;
      sku?: string;
      qty: number;
      unitCost: number;
      icon?: string;
      category?: string;
      saveToCatalog?: boolean;
    }
  ) => void;
  removePartFromRepair: (ticketId: string, index: number) => void;
  advanceRepairStep: (ticketId: string, nextStep: RepairStep) => void;
  completeRepairHandover: (
    ticketId: string,
    paidAmount: number,
    warrantyMonths: number
  ) => void;
  markRepairReturnedUnrepaired: (ticketId: string, reason: string) => void;

  // Warranty Returns (Nhận máy đã sửa chữa & bảo hành khi lỗi lại)
  createWarrantyClaimTicket: (payload: {
    sourceTicketId?: string;
    parentTicketCode?: string;
    customerId?: string;
    customerName: string;
    customerPhone: string;
    deviceName: string;
    color?: string;
    imeiOrSn?: string;
    newIssue: string;
    technician: string;
    warrantyResolution: NonNullable<RepairTicket['warrantyResolution']>;
    quotedPrice: number;
    promisedDate?: string;
    notes?: string;
  }) => RepairTicket;
  advanceWarrantyStep: (
    ticketId: string,
    nextWarrantyStep: WarrantyStep,
    resolution?: RepairTicket['warrantyResolution']
  ) => void;
  completeWarrantyHandover: (
    ticketId: string,
    paidAmount: number,
    extraWarrantyMonths: number,
    resolution: NonNullable<RepairTicket['warrantyResolution']>
  ) => void;

  // Customers
  addCustomer: (customer: Omit<Customer, 'id' | 'createdAt' | 'totalSpent' | 'totalPaid' | 'devicesBought'>) => Customer;
  updateCustomer: (id: string, patch: Partial<Customer>) => void;
  recordCustomerPayment: (id: string, amount: number) => void;
  createSalesQuote: (quote: Omit<SalesQuote, 'id' | 'code' | 'staffName' | 'createdAt' | 'validUntil'>) => SalesQuote;

  // Expenses, Staff, Chat & Jobs, Telegram, Settings, Backup
  addExpense: (expense: Omit<RepairExpense, 'id' | 'createdAt'>) => void;
  deleteExpense: (id: string) => void;
  addStaff: (member: Omit<StaffMember, 'id'>) => void;
  updateStaff: (id: string, patch: Partial<StaffMember>) => void;
  deleteStaff: (id: string) => void;
  setStaffWorkStatus: (
    staffId: string,
    workStatus: StaffWorkStatus,
    workStatusNote?: string
  ) => void;
  setStaffIdleMinutes: (staffId: string, minutesAgo: number) => void;
  autoAssignOpenJobs: (silent?: boolean) => number;
  sendChatMessage: (content: string) => void;
  postServiceJobToChat: (payload: {
    title: string;
    deviceName: string;
    issue: string;
    rewardAmount: number;
    priority: ServiceJobData['priority'];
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
    manualCommission?: number;
    linkedTicketCode?: string;
    note?: string;
  }) => void;
  updateChatJobMeta: (
    messageId: string,
    patch: {
      scheduledAt?: string;
      scheduledGoAt?: string;
      scheduledFinishAt?: string;
      calledCustomerAt?: string;
      callNote?: string;
      customerName?: string;
      customerPhone?: string;
      customerAddress?: string;
      mapUrl?: string;
    }
  ) => void;
  receiveOnsiteJobToWorkflow: (messageId: string) => RepairTicket | null;
  claimChatJob: (messageId: string, targetStaffName?: string) => boolean;
  cancelQueuedJob: (messageId: string) => void;
  departJobNow: (messageId: string) => void;
  completeChatJob: (messageId: string) => void;
  releaseOrReopenChatJob: (messageId: string, reason?: string) => void;
  extendChatJobDeadline: (messageId: string, extraMinutes?: number) => void;
  updateJobCommission: (
    messageId: string,
    manualCommission: number | undefined,
    commissionNote?: string
  ) => void;

  // Attendance & Working Hours (Chấm công)
  checkInStaffAttendance: (staffNameOverride?: string, note?: string) => AttendanceRecord | null;
  checkOutStaffAttendance: (staffNameOverride?: string, note?: string) => Promise<AttendanceRecord | null>;
  updateAttendanceRecord: (id: string, patch: Partial<AttendanceRecord>) => void;

  sendTelegramReport: (payload: {
    type: TelegramReportLog['type'];
    title: string;
    text: string;
    chatIdOverride?: string;
    silent?: boolean;
  }) => Promise<boolean>;
  updateSettings: (patch: Partial<StoreSettings>) => void;
  saveBackupToServer: (label?: string, silent?: boolean) => Promise<boolean>;
  saveBackupToDrive: (label?: string, silent?: boolean) => Promise<boolean>;
  importFullBackup: (jsonText: string) => boolean;
  resetDemoData: () => void;
}

const ErpContext = createContext<ErpContextValue | null>(null);

export function getLocalTodayKey(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseHmToMinutes(hm?: string, fallbackMinutes = 480): number {
  if (!hm || !/^\d{1,2}:\d{2}$/.test(hm.trim())) return fallbackMinutes;
  const [h, m] = hm.trim().split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return fallbackMinutes;
  return h * 60 + m;
}

function recomputeCustomerTiers(
  customers: Customer[],
  repairs: RepairTicket[],
  orders: SalesOrder[],
  chatMessages: TeamChatMessage[]
): Customer[] {
  return customers.map((c) => {
    // Preserve special B2B / prospect roles
    if (c.tier === 'technician' || c.tier === 'agency' || c.tier === 'potential') {
      return c;
    }
    const repairCount = repairs.filter((r) => r.customerId === c.id).length;
    const orderCount = orders.filter((o) => o.customerId === c.id).length;
    const jobCount = chatMessages.filter(
      (m) => m.type === 'job' && m.job?.customerId === c.id
    ).length;
    const totalInteractions = repairCount + orderCount + jobCount;

    let nextTier: CustomerTier = c.tier;
    if (totalInteractions >= 5 || c.totalSpent >= 10_000_000) {
      nextTier = 'vip';
    } else if (
      (totalInteractions >= 2 || c.totalSpent >= 3_000_000) &&
      c.tier !== 'vip'
    ) {
      nextTier = 'loyal';
    }
    return nextTier !== c.tier ? { ...c, tier: nextTier } : c;
  });
}

function loadInitialState(storageKey: string): ErpState {
  if (!storageKey) return createSeedState();
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw) as ErpState;
      if (parsed && Array.isArray(parsed.parts) && Array.isArray(parsed.repairs)) {
        if (!Array.isArray(parsed.quotes)) {
          parsed.quotes = [];
        }
        if (!Array.isArray(parsed.chatMessages)) {
          parsed.chatMessages = createSeedState().chatMessages;
        }
        if (!Array.isArray(parsed.telegramReports)) {
          parsed.telegramReports = [];
        }
        if (!Array.isArray(parsed.attendanceRecords)) {
          parsed.attendanceRecords = createSeedState().attendanceRecords || [];
        }
        if (parsed.settings) {
          parsed.settings = {
            ...parsed.settings,
            workShiftStart: parsed.settings.workShiftStart || '08:00',
            workShiftEnd: parsed.settings.workShiftEnd || '17:30',
            requireCheckInForJobs:
              parsed.settings.requireCheckInForJobs !== undefined
                ? parsed.settings.requireCheckInForJobs
                : true,
          };
        }
        if (Array.isArray(parsed.staff)) {
          const fallbackIso = new Date(Date.now() - 16 * 60 * 1000).toISOString();
          parsed.staff = parsed.staff.map((s) =>
            (s.workStatus || 'idle') === 'idle' && !s.idleSince
              ? { ...s, idleSince: s.workStatusUpdatedAt || fallbackIso }
              : s
          );
        }
        return parsed;
      }
    }
  } catch {
    // ignore corrupted localStorage and fall back to seed
  }
  return createSeedState();
}

export const ErpProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    storeId,
    currentUser,
    pendingRemoteState,
    acknowledgeRemoteState,
    pushErpStateToSync,
    syncRevision,
  } = useAuthStore();
  const storageKey = storeId
    ? storeId === 'default'
      ? STORAGE_KEY
      : `${STORAGE_KEY}_${storeId}`
    : '';
  const [state, setState] = useState<ErpState>(() => loadInitialState(storageKey));
  const [activeActor, setActiveActor] = useState<string>('Quản trị hệ thống');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const lastSyncedJsonRef = useRef<string>('');
  const seenActivityLogIdsRef = useRef(new Set(state.logs.map((log) => log.id)));
  const explicitlyReportedLogIdsRef = useRef(new Set<string>());

  // Bind activeActor to the logged-in employee account
  useEffect(() => {
    if (currentUser?.staffName) {
      setActiveActor(currentUser.staffName);
    }
  }, [currentUser?.staffName]);

  useEffect(() => {
    if (!storageKey) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // storage quota fallback
    }
  }, [state, storageKey]);

  // Apply authoritative state received from WebSocket / Server sync without echo-pushing back
  useEffect(() => {
    if (!pendingRemoteState) return;
    const incoming = pendingRemoteState.state;
    if (incoming && Array.isArray(incoming.parts) && Array.isArray(incoming.repairs)) {
      const normalized: ErpState = {
        ...incoming,
        logs: Array.isArray(incoming.logs) ? incoming.logs : [],
        chatMessages: Array.isArray(incoming.chatMessages) ? incoming.chatMessages : [],
        quotes: Array.isArray(incoming.quotes) ? incoming.quotes : [],
        telegramReports: Array.isArray(incoming.telegramReports) ? incoming.telegramReports : [],
        attendanceRecords: Array.isArray(incoming.attendanceRecords)
          ? incoming.attendanceRecords
          : [],
      };
      normalized.logs.forEach((log) => seenActivityLogIdsRef.current.add(log.id));
      lastSyncedJsonRef.current = JSON.stringify(normalized);
      setState(normalized);
    }
    acknowledgeRemoteState(pendingRemoteState.revision);
  }, [pendingRemoteState, acknowledgeRemoteState]);

  // Keep server-side snapshot (for Telegram slash commands) and multi-device sync updated
  const syncTimerRef = useRef<number | null>(null);
  useEffect(() => {
    if (!currentUser || !getMemoryAuthToken()) return;
    if (pendingRemoteState) return;

    const serialized = JSON.stringify(state);
    if (serialized === lastSyncedJsonRef.current) {
      return;
    }

    const pushAll = () => {
      if (!getMemoryAuthToken()) return;
      lastSyncedJsonRef.current = serialized;
      void pushErpStateToSync(state);
      void authFetch('/api/telegram/sync-state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state }),
      }).catch(() => {
        // ignore transient network error
      });
    };

    if (syncTimerRef.current) {
      window.clearTimeout(syncTimerRef.current);
    }
    const delay = syncRevision === 0 ? 150 : 450;
    syncTimerRef.current = window.setTimeout(pushAll, delay);
    return () => {
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
      }
    };
  }, [state, currentUser, pendingRemoteState, pushErpStateToSync, syncRevision]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (storageKey && e.key === storageKey && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as ErpState;
          if (parsed && Array.isArray(parsed.parts)) {
            if (!Array.isArray(parsed.chatMessages)) {
              parsed.chatMessages = [];
            }
            if (!Array.isArray(parsed.quotes)) {
              parsed.quotes = [];
            }
            if (!Array.isArray(parsed.logs)) {
              parsed.logs = [];
            }
            parsed.logs?.forEach((log) => seenActivityLogIdsRef.current.add(log.id));
            setState(parsed);
          }
        } catch {
          // ignore invalid JSON
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [storageKey]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((message: string, type: ToastMessage['type'] = 'success') => {
    const id = generateId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  const appendLog = useCallback(
    (prev: ErpState, module: string, action: string, detail: string): ActivityLog[] => {
      const entry: ActivityLog = {
        id: generateId('log'),
        timestamp: new Date().toISOString(),
        actor: activeActor,
        module,
        action,
        detail,
      };
      return [entry, ...prev.logs].slice(0, 200);
    },
    [activeActor]
  );

  const ensureCustomerInState = (
    customers: Customer[],
    customerId: string | undefined,
    name: string,
    phone: string,
    extra?: { address?: string; mapUrl?: string; note?: string }
  ): { customers: Customer[]; customer: Customer } => {
    const cleanedName = name.trim();
    const cleanedPhone = phone.trim();
    const existing =
      (customerId && customers.find((c) => c.id === customerId)) ||
      (cleanedPhone && cleanedPhone !== '0' && customers.find((c) => c.phone === cleanedPhone)) ||
      (cleanedName && customers.find((c) => c.name.toLowerCase() === cleanedName.toLowerCase()));

    if (existing) {
      if (
        (extra?.address && !existing.address) ||
        (extra?.mapUrl && !existing.mapUrl) ||
        (extra?.note && !existing.note)
      ) {
        const updated: Customer = {
          ...existing,
          address: existing.address || extra.address?.trim() || '',
          mapUrl: existing.mapUrl || extra.mapUrl?.trim() || undefined,
          note: existing.note || extra.note?.trim() || '',
        };
        return {
          customers: customers.map((c) => (c.id === existing.id ? updated : c)),
          customer: updated,
        };
      }
      return { customers, customer: existing };
    }
    const created: Customer = {
      id: generateId('cust'),
      name: cleanedName || 'Khách lẻ',
      phone: cleanedPhone || '0',
      address: extra?.address?.trim() || '',
      mapUrl: extra?.mapUrl?.trim() || undefined,
      tier: 'new',
      note: extra?.note?.trim() || '',
      totalSpent: 0,
      totalPaid: 0,
      devicesBought: 0,
      createdAt: new Date().toISOString(),
    };
    return { customers: [created, ...customers], customer: created };
  };

  // --- Parts ---
  const addPart = useCallback(
    (part: Omit<PartItem, 'id' | 'updatedAt'>) => {
      setState((prev) => {
        const newPart: PartItem = {
          ...part,
          id: generateId('part'),
          updatedAt: new Date().toISOString(),
        };
        return {
          ...prev,
          parts: [newPart, ...prev.parts],
          logs: appendLog(prev, 'Kho linh kiện', 'Thêm mặt hàng', `${newPart.sku} - ${newPart.name}`),
        };
      });
      notify('Đã thêm linh kiện / phụ kiện mới');
    },
    [appendLog, notify]
  );

  const updatePart = useCallback(
    (id: string, patch: Partial<PartItem>) => {
      setState((prev) => ({
        ...prev,
        parts: prev.parts.map((p) => (p.id === id ? { ...p, ...patch, updatedAt: new Date().toISOString() } : p)),
        logs: appendLog(prev, 'Kho linh kiện', 'Cập nhật mặt hàng', `Cập nhật mã ${patch.sku || id}`),
      }));
      notify('Đã cập nhật thông tin linh kiện');
    },
    [appendLog, notify]
  );

  const deletePart = useCallback(
    (id: string) => {
      setState((prev) => {
        const target = prev.parts.find((p) => p.id === id);
        return {
          ...prev,
          parts: prev.parts.filter((p) => p.id !== id),
          logs: appendLog(prev, 'Kho linh kiện', 'Xoá mặt hàng', target ? target.name : id),
        };
      });
      notify('Đã xoá mặt hàng khỏi kho', 'info');
    },
    [appendLog, notify]
  );

  const restockPart = useCallback(
    (id: string, addedQty: number, newCostPrice?: number, supplier = 'Nhà cung cấp') => {
      if (addedQty <= 0) return;
      setState((prev) => {
        const target = prev.parts.find((p) => p.id === id);
        if (!target) return prev;
        const unitCost = newCostPrice !== undefined && newCostPrice >= 0 ? newCostPrice : target.costPrice;
        const nextParts = prev.parts.map((p) =>
          p.id === id
            ? {
                ...p,
                qty: p.qty + addedQty,
                costPrice: unitCost,
                updatedAt: new Date().toISOString(),
              }
            : p
        );
        const receipt = {
          id: generateId('inb'),
          code: generateTicketCode('PN'),
          receiptType: 'part' as const,
          supplier,
          summary: `Nhập +${addedQty} ${target.unit} ${target.name}`,
          totalQty: addedQty,
          totalCost: addedQty * unitCost,
          staffName: activeActor,
          createdAt: new Date().toISOString(),
        };
        return {
          ...prev,
          parts: nextParts,
          inboundReceipts: [receipt, ...prev.inboundReceipts],
          logs: appendLog(prev, 'Nhập hàng', 'Nhập bổ sung linh kiện', `${target.name} (+${addedQty})`),
        };
      });
      notify(`Đã nhập kho +${addedQty} sản phẩm`);
    },
    [activeActor, appendLog, notify]
  );

  const importPartsBulk = useCallback(
    (items: Omit<PartItem, 'id' | 'updatedAt'>[]) => {
      if (!items.length) return;
      setState((prev) => {
        const now = new Date().toISOString();
        const created: PartItem[] = items.map((item) => ({
          ...item,
          id: generateId('part'),
          updatedAt: now,
        }));
        return {
          ...prev,
          parts: [...created, ...prev.parts],
          logs: appendLog(prev, 'Kho linh kiện', 'Nhập từ CSV', `Đã nhập ${created.length} mặt hàng`),
        };
      });
      notify(`Đã nhập thành công ${items.length} mặt hàng từ CSV`);
    },
    [appendLog, notify]
  );

  // --- Devices ---
  const addDevice = useCallback(
    (device: Omit<DeviceItem, 'id' | 'importedAt'>) => {
      setState((prev) => {
        const now = new Date().toISOString();
        const created: DeviceItem = {
          ...device,
          id: generateId('dev'),
          importedAt: now,
        };
        const kindLabel =
          device.kind === 'laptop'
            ? 'Laptop'
            : device.kind === 'pc'
            ? 'PC'
            : device.kind === 'printer'
            ? 'Máy in'
            : 'Camera';
        const receipt = {
          id: generateId('inb'),
          code: generateTicketCode('PN'),
          receiptType: 'device' as const,
          supplier: device.supplier || 'Nhập lẻ',
          summary: `Nhập ${kindLabel} ${device.brand} ${device.model} (${device.imeiOrSerial})`,
          totalQty: 1,
          totalCost: device.costPrice,
          staffName: activeActor,
          createdAt: now,
        };
        return {
          ...prev,
          devices: [created, ...prev.devices],
          inboundReceipts: [receipt, ...prev.inboundReceipts],
          logs: appendLog(prev, 'Kho máy', 'Nhập máy mới', `${created.brand} ${created.model} · SN: ${created.imeiOrSerial}`),
        };
      });
      notify('Đã nhập thiết bị mới vào kho');
    },
    [activeActor, appendLog, notify]
  );

  const assemblePcFromParts = useCallback(
    (payload: {
      brand: string;
      model: string;
      imeiOrSerial: string;
      condition: DeviceItem['condition'];
      branch: string;
      retailPrice: number;
      warrantyMonths: number;
      customSpecs?: string;
      note?: string;
      parts: { partId: string; qty: number }[];
    }): DeviceItem | null => {
      if (!payload.model.trim() || !payload.imeiOrSerial.trim() || payload.parts.length === 0) {
        notify('Vui lòng nhập tên PC, Serial và chọn ít nhất 1 linh kiện kho', 'error');
        return null;
      }

      let createdDevice: DeviceItem | null = null;
      let stockError = '';

      setState((prev) => {
        const qtyNeeded = new Map<string, number>();
        for (const item of payload.parts) {
          if (item.qty <= 0) continue;
          qtyNeeded.set(item.partId, (qtyNeeded.get(item.partId) || 0) + item.qty);
        }

        if (qtyNeeded.size === 0) {
          stockError = 'Số lượng linh kiện lắp ráp phải lớn hơn 0';
          return prev;
        }

        const specPieces: string[] = [];
        let totalCost = 0;

        for (const [partId, needed] of qtyNeeded.entries()) {
          const part = prev.parts.find((p) => p.id === partId);
          if (!part) {
            stockError = 'Không tìm thấy linh kiện đã chọn trong kho';
            return prev;
          }
          if (part.qty < needed) {
            stockError = `Linh kiện "${part.name}" chỉ còn ${part.qty} (cần ${needed})`;
            return prev;
          }
          totalCost += part.costPrice * needed;
          specPieces.push(needed > 1 ? `${part.name} x${needed}` : part.name);
        }

        const now = new Date().toISOString();
        const nextParts = prev.parts.map((p) => {
          const used = qtyNeeded.get(p.id);
          if (!used) return p;
          return { ...p, qty: Math.max(0, p.qty - used), updatedAt: now };
        });

        const composedSpecs =
          payload.customSpecs?.trim() || specPieces.join(' / ');

        const created: DeviceItem = {
          id: generateId('dev'),
          kind: 'pc',
          brand: payload.brand.trim() || '2KCom Build',
          model: payload.model.trim(),
          specs: composedSpecs,
          color: 'Đen',
          imeiOrSerial: payload.imeiOrSerial.trim().toUpperCase(),
          condition: payload.condition,
          branch: payload.branch || prev.settings.defaultBranch,
          costPrice: totalCost,
          retailPrice: payload.retailPrice || Math.round(totalCost * 1.25),
          depositAmount: 0,
          status: 'available',
          supplier: 'Lắp ráp từ kho linh kiện',
          importedAt: now,
          warrantyMonths: payload.warrantyMonths,
          note:
            payload.note?.trim() ||
            `Lắp ráp từ ${payload.parts.length} mã linh kiện kho`,
        };
        createdDevice = created;

        const receipt = {
          id: generateId('inb'),
          code: generateTicketCode('LR'),
          receiptType: 'device' as const,
          supplier: 'Lắp ráp từ kho linh kiện',
          summary: `Lắp ráp PC ${created.brand} ${created.model} (${created.imeiOrSerial}) từ ${qtyNeeded.size} mã LK kho`,
          totalQty: 1,
          totalCost,
          staffName: activeActor,
          createdAt: now,
        };

        return {
          ...prev,
          parts: nextParts,
          devices: [created, ...prev.devices],
          inboundReceipts: [receipt, ...prev.inboundReceipts],
          logs: appendLog(
            prev,
            'Kho máy',
            'Lắp ráp PC từ kho',
            `${created.brand} ${created.model} · SN: ${created.imeiOrSerial} · Vốn LK: ${totalCost.toLocaleString('vi-VN')}đ`
          ),
        };
      });

      if (stockError) {
        notify(stockError, 'error');
        return null;
      }

      if (createdDevice) {
        notify('Đã lắp ráp PC từ linh kiện kho và trừ tồn kho tự động');
      }
      return createdDevice;
    },
    [activeActor, appendLog, notify]
  );

  const updateDevice = useCallback(
    (id: string, patch: Partial<DeviceItem>) => {
      setState((prev) => ({
        ...prev,
        devices: prev.devices.map((d) => (d.id === id ? { ...d, ...patch } : d)),
        logs: appendLog(prev, 'Kho máy', 'Cập nhật thiết bị', `Cập nhật máy ${patch.model || id}`),
      }));
      notify('Đã cập nhật thiết bị');
    },
    [appendLog, notify]
  );

  const deleteDevice = useCallback(
    (id: string) => {
      setState((prev) => {
        const target = prev.devices.find((d) => d.id === id);
        return {
          ...prev,
          devices: prev.devices.filter((d) => d.id !== id),
          logs: appendLog(prev, 'Kho máy', 'Xoá thiết bị', target ? `${target.brand} ${target.model}` : id),
        };
      });
      notify('Đã xoá thiết bị khỏi kho', 'info');
    },
    [appendLog, notify]
  );

  const reserveDevice = useCallback(
    (id: string, customerName: string, depositAmount: number) => {
      setState((prev) => ({
        ...prev,
        devices: prev.devices.map((d) =>
          d.id === id
            ? {
                ...d,
                status: 'reserved',
                reservedCustomerName: customerName,
                depositAmount,
              }
            : d
        ),
        logs: appendLog(prev, 'Kho máy', 'Giữ máy / Nhận cọc', `${customerName} cọc ${depositAmount.toLocaleString('vi-VN')}đ`),
      }));
      notify('Đã cập nhật giữ cọc thiết bị');
    },
    [appendLog, notify]
  );

  const sellDevice = useCallback(
    (payload: {
      deviceId: string;
      customerId?: string;
      customerName: string;
      customerPhone: string;
      finalPrice: number;
      paidAmount: number;
      paymentMethod: SalesOrder['paymentMethod'];
      warrantyMonths: number;
      deliveryType?: 'pickup' | 'delivery';
      deliveryStatus?: DeliveryStatus;
      deliveryAddress?: string;
      deliveryMapUrl?: string;
      deliveryStaffName?: string;
      deliveryNote?: string;
    }): SalesOrder | null => {
      let createdOrder: SalesOrder | null = null;
      setState((prev) => {
        const dev = prev.devices.find((d) => d.id === payload.deviceId);
        if (!dev) return prev;
        const { customers: nextCustomersRaw, customer } = ensureCustomerInState(
          prev.customers,
          payload.customerId,
          payload.customerName,
          payload.customerPhone,
          { address: payload.deliveryAddress }
        );
        const now = new Date().toISOString();
        const taxRate = prev.settings.taxRatePercent || 0;
        const taxAmount = Math.round((payload.finalPrice * taxRate) / 100);
        const total = payload.finalPrice + taxAmount;
        const isDelivery = payload.deliveryType === 'delivery';

        const order: SalesOrder = {
          id: generateId('ord'),
          code: generateTicketCode('HD'),
          orderType: 'device',
          customerId: customer.id,
          customerName: customer.name,
          customerPhone: customer.phone,
          items: [
            {
              id: generateId('li'),
              refType: 'device',
              refId: dev.id,
              skuOrImei: dev.imeiOrSerial,
              name: `${dev.brand} ${dev.model} (${dev.specs})`,
              qty: 1,
              unitPrice: payload.finalPrice,
              unitCost: dev.costPrice,
            },
          ],
          subtotal: payload.finalPrice,
          discount: 0,
          taxAmount,
          total,
          paidAmount: payload.paidAmount,
          paymentMethod: payload.paymentMethod,
          warrantyMonths: payload.warrantyMonths,
          deliveryType: payload.deliveryType || 'pickup',
          deliveryStatus: isDelivery ? payload.deliveryStatus || 'preparing' : undefined,
          deliveryAddress: isDelivery ? payload.deliveryAddress?.trim() || customer.address || undefined : undefined,
          deliveryMapUrl: isDelivery ? sanitizeMapUrl(payload.deliveryMapUrl, payload.deliveryAddress) : undefined,
          deliveryStaffName: isDelivery ? payload.deliveryStaffName?.trim() || activeActor : undefined,
          deliveryNote: isDelivery ? payload.deliveryNote?.trim() || undefined : undefined,
          deliveredAt: isDelivery && payload.deliveryStatus === 'delivered' ? now : undefined,
          staffName: activeActor,
          createdAt: now,
        };
        createdOrder = order;
        const nextOrders = [order, ...prev.orders];

        const updatedCustomers = nextCustomersRaw.map((c) =>
          c.id === customer.id
            ? {
                ...c,
                totalSpent: c.totalSpent + total,
                totalPaid: c.totalPaid + payload.paidAmount,
                devicesBought: c.devicesBought + 1,
              }
            : c
        );
        const nextCustomers = recomputeCustomerTiers(
          updatedCustomers,
          prev.repairs,
          nextOrders,
          prev.chatMessages
        );

        const nextDevices = prev.devices.map((d) =>
          d.id === dev.id
            ? {
                ...d,
                status: 'sold' as const,
                soldAt: now,
                warrantyMonths: payload.warrantyMonths,
                retailPrice: payload.finalPrice,
              }
            : d
        );

        return {
          ...prev,
          devices: nextDevices,
          customers: nextCustomers,
          orders: nextOrders,
          logs: appendLog(
            prev,
            'Bán máy & Xuất kho',
            isDelivery ? 'Xuất bán & Giao tận nơi' : 'Xuất bán máy',
            `${order.code} - ${dev.brand} ${dev.model} (${total.toLocaleString('vi-VN')}đ)`
          ),
        };
      });
      notify('Đã xuất kho và tạo hóa đơn bán máy');
      return createdOrder;
    },
    [activeActor, appendLog, notify]
  );

  // --- POS Checkout & Order Delivery ---
  const checkoutPos = useCallback(
    (payload: {
      customerId?: string;
      customerName: string;
      customerPhone: string;
      cart: { partId: string; qty: number; unitPrice: number }[];
      discount: number;
      paidAmount: number;
      paymentMethod: SalesOrder['paymentMethod'];
      warrantyMonths?: number;
      deliveryType?: 'pickup' | 'delivery';
      deliveryStatus?: DeliveryStatus;
      deliveryAddress?: string;
      deliveryMapUrl?: string;
      deliveryStaffName?: string;
      deliveryNote?: string;
    }): SalesOrder | null => {
      if (!payload.cart.length) return null;
      let createdOrder: SalesOrder | null = null;
      setState((prev) => {
        const { customers: nextCustomersRaw, customer } = ensureCustomerInState(
          prev.customers,
          payload.customerId,
          payload.customerName,
          payload.customerPhone,
          { address: payload.deliveryAddress }
        );
        const lineItems: OrderLineItem[] = [];
        const qtyMap = new Map<string, number>();

        for (const item of payload.cart) {
          const part = prev.parts.find((p) => p.id === item.partId);
          if (!part) continue;
          qtyMap.set(part.id, (qtyMap.get(part.id) || 0) + item.qty);
          lineItems.push({
            id: generateId('li'),
            refType: 'part',
            refId: part.id,
            skuOrImei: part.sku,
            name: part.name,
            qty: item.qty,
            unitPrice: item.unitPrice,
            unitCost: part.costPrice,
          });
        }

        const subtotal = lineItems.reduce((sum, l) => sum + l.qty * l.unitPrice, 0);
        const afterDiscount = Math.max(0, subtotal - (payload.discount || 0));
        const taxAmount = Math.round((afterDiscount * (prev.settings.taxRatePercent || 0)) / 100);
        const total = afterDiscount + taxAmount;
        const now = new Date().toISOString();
        const isDelivery = payload.deliveryType === 'delivery';

        const order: SalesOrder = {
          id: generateId('ord'),
          code: generateTicketCode('HD'),
          orderType: 'pos',
          customerId: customer.id,
          customerName: customer.name,
          customerPhone: customer.phone,
          items: lineItems,
          subtotal,
          discount: payload.discount || 0,
          taxAmount,
          total,
          paidAmount: payload.paidAmount,
          paymentMethod: payload.paymentMethod,
          warrantyMonths: payload.warrantyMonths ?? 3,
          deliveryType: payload.deliveryType || 'pickup',
          deliveryStatus: isDelivery ? payload.deliveryStatus || 'preparing' : undefined,
          deliveryAddress: isDelivery ? payload.deliveryAddress?.trim() || customer.address || undefined : undefined,
          deliveryMapUrl: isDelivery ? sanitizeMapUrl(payload.deliveryMapUrl, payload.deliveryAddress) : undefined,
          deliveryStaffName: isDelivery ? payload.deliveryStaffName?.trim() || activeActor : undefined,
          deliveryNote: isDelivery ? payload.deliveryNote?.trim() || undefined : undefined,
          deliveredAt: isDelivery && payload.deliveryStatus === 'delivered' ? now : undefined,
          staffName: activeActor,
          createdAt: now,
        };
        createdOrder = order;
        const nextOrders = [order, ...prev.orders];

        const nextParts = prev.parts.map((p) => {
          const used = qtyMap.get(p.id);
          if (!used) return p;
          return { ...p, qty: Math.max(0, p.qty - used), updatedAt: now };
        });

        const updatedCustomers = nextCustomersRaw.map((c) =>
          c.id === customer.id
            ? {
                ...c,
                totalSpent: c.totalSpent + total,
                totalPaid: c.totalPaid + payload.paidAmount,
              }
            : c
        );
        const nextCustomers = recomputeCustomerTiers(
          updatedCustomers,
          prev.repairs,
          nextOrders,
          prev.chatMessages
        );

        return {
          ...prev,
          parts: nextParts,
          customers: nextCustomers,
          orders: nextOrders,
          logs: appendLog(
            prev,
            'Bán Phụ Kiện (POS)',
            isDelivery ? 'Thanh toán POS & Giao tận nơi' : 'Thanh toán POS',
            `${order.code} - ${total.toLocaleString('vi-VN')}đ`
          ),
        };
      });
      notify('Thanh toán POS thành công');
      return createdOrder;
    },
    [activeActor, appendLog, notify]
  );

  const updateOrderDelivery = useCallback(
    (
      orderId: string,
      patch: {
        deliveryType?: 'pickup' | 'delivery';
        deliveryStatus?: DeliveryStatus;
        deliveryAddress?: string;
        deliveryMapUrl?: string;
        deliveryStaffName?: string;
        deliveryNote?: string;
      }
    ) => {
      setState((prev) => {
        const target = prev.orders.find((o) => o.id === orderId);
        if (!target) return prev;
        const now = new Date().toISOString();
        const nextStatus = patch.deliveryStatus ?? target.deliveryStatus;
        const nextAddr =
          patch.deliveryAddress !== undefined ? patch.deliveryAddress.trim() : target.deliveryAddress;
        const updated: SalesOrder = {
          ...target,
          deliveryType: patch.deliveryType ?? target.deliveryType ?? 'delivery',
          deliveryStatus: nextStatus,
          deliveryAddress: nextAddr,
          deliveryMapUrl:
            patch.deliveryMapUrl !== undefined
              ? sanitizeMapUrl(patch.deliveryMapUrl, nextAddr)
              : target.deliveryMapUrl,
          deliveryStaffName:
            patch.deliveryStaffName !== undefined
              ? patch.deliveryStaffName.trim()
              : target.deliveryStaffName,
          deliveryNote:
            patch.deliveryNote !== undefined ? patch.deliveryNote.trim() : target.deliveryNote,
          deliveredAt:
            nextStatus === 'delivered' ? target.deliveredAt || now : target.deliveredAt,
        };
        return {
          ...prev,
          orders: prev.orders.map((o) => (o.id === orderId ? updated : o)),
          logs: appendLog(
            prev,
            'Giao hàng tận nơi',
            'Cập nhật giao hàng',
            `${target.code} → ${nextStatus || 'cập nhật'}`
          ),
        };
      });
      notify('Đã cập nhật trạng thái giao hàng của đơn');
    },
    [appendLog, notify]
  );

  const triggerRealtimeTelegramPush = useCallback(
    (nextState: ErpState, headline: string, extraDetailLines?: string[]) => {
      if (nextState.settings.telegramRealtimeEnabled === false) return;
      for (const log of nextState.logs) {
        if (!seenActivityLogIdsRef.current.has(log.id)) {
          explicitlyReportedLogIdsRef.current.add(log.id);
        }
      }
      const text = buildRealtimeTelegramReport(nextState, headline, extraDetailLines);
      const targetChatId = (nextState.settings.telegramChatId || '').trim();

      useEffect(() => {
        const newLogs = state.logs.filter((log) => !seenActivityLogIdsRef.current.has(log.id));
        newLogs.forEach((log) => seenActivityLogIdsRef.current.add(log.id));

        for (const log of newLogs) {
          if (explicitlyReportedLogIdsRef.current.delete(log.id)) continue;
          if (state.settings.telegramRealtimeEnabled === false) continue;
          triggerRealtimeTelegramPush(state, `${log.module}: ${log.action}`, [
            `Thực hiện: ${log.actor}`,
            log.detail,
          ]);
        }

        const currentIds = new Set(state.logs.map((log) => log.id));
        for (const id of seenActivityLogIdsRef.current) {
          if (!currentIds.has(id)) seenActivityLogIdsRef.current.delete(id);
        }
        for (const id of explicitlyReportedLogIdsRef.current) {
          if (!currentIds.has(id)) explicitlyReportedLogIdsRef.current.delete(id);
        }
      }, [state, triggerRealtimeTelegramPush]);
      void (async () => {
        let delivered = false;
        let errMsg: string | undefined;
        try {
          const res = await authFetch('/api/telegram/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text,
              chatId: targetChatId || undefined,
            }),
          });
          const data = (await res.json()) as { ok?: boolean; error?: string };
          if (res.ok && data.ok) {
            delivered = true;
          } else {
            errMsg = data.error || 'Lỗi gửi realtime Telegram';
          }
        } catch {
          errMsg = 'Lỗi mạng Telegram';
        }
        const entry: TelegramReportLog = {
          id: generateId('tg'),
          type: 'realtime',
          title: `Realtime: ${headline}`,
          preview: text,
          chatId: targetChatId || 'Mặc định server',
          delivered,
          error: errMsg,
          createdAt: new Date().toISOString(),
        };
        setState((curr) => ({
          ...curr,
          telegramReports: [entry, ...(curr.telegramReports || [])].slice(0, 50),
        }));
      })();
    },
    []
  );

  // --- Repairs ---
  const createRepairTicket = useCallback(
    (payload: {
      customerId?: string;
      customerName: string;
      customerPhone: string;
      deviceName: string;
      color: string;
      issue: string;
      imeiOrSn: string;
      technician: string;
      quotedPrice: number;
      promisedDate?: string;
      notes?: string;
      deviceCondition?: string;
      deviceImages?: string[];
      serviceType?: JobLocationType;
      repairMode?: 'workflow' | 'quick';
      customerAddress?: string;
      mapUrl?: string;
      linkedJobId?: string;
      linkedJobCode?: string;
    }): RepairTicket => {
      let createdTicket!: RepairTicket;
      let nextSnapshot: ErpState | null = null;
      const resolvedServiceType: JobLocationType = payload.serviceType || 'shop';
      // Onsite customers always route automatically into Quick Repair first
      const resolvedMode: 'workflow' | 'quick' =
        resolvedServiceType === 'onsite' ? 'quick' : payload.repairMode || 'workflow';

      setState((prev) => {
        const { customers: ensuredCustomers, customer } = ensureCustomerInState(
          prev.customers,
          payload.customerId,
          payload.customerName,
          payload.customerPhone,
          { address: payload.customerAddress }
        );
        const now = new Date().toISOString();
        const ticket: RepairTicket = {
          id: generateId('rep'),
          code: generateTicketCode('SC'),
          customerId: customer.id,
          customerName: customer.name,
          customerPhone: customer.phone,
          deviceName: payload.deviceName.trim(),
          color: payload.color.trim() || 'Đen',
          issue: payload.issue.trim(),
          imeiOrSn: payload.imeiOrSn.trim() || 'Chưa rõ SN',
          technician: payload.technician || 'Chưa phân công',
          step: 1,
          outcome: 'active',
          quotedPrice: payload.quotedPrice || 0,
          paidAmount: 0,
          partsUsed: [],
          qcChecklist: {},
          warrantyMonths: 1,
          promisedDate: payload.promisedDate,
          cskhCalled: false,
          notes: payload.notes || '',
          deviceCondition: payload.deviceCondition?.trim() || undefined,
          deviceImages:
            Array.isArray(payload.deviceImages) && payload.deviceImages.length > 0
              ? payload.deviceImages.slice(0, 6)
              : undefined,
          serviceType: resolvedServiceType,
          repairMode: resolvedMode,
          customerAddress: payload.customerAddress?.trim() || undefined,
          mapUrl: sanitizeMapUrl(payload.mapUrl, payload.customerAddress),
          linkedJobId: payload.linkedJobId,
          linkedJobCode: payload.linkedJobCode,
          createdAt: now,
          updatedAt: now,
        };
        createdTicket = ticket;
        const nextRepairs = [ticket, ...prev.repairs];
        const nextCustomers = recomputeCustomerTiers(
          ensuredCustomers,
          nextRepairs,
          prev.orders,
          prev.chatMessages
        );
        const nextState: ErpState = {
          ...prev,
          customers: nextCustomers,
          repairs: nextRepairs,
          logs: appendLog(
            prev,
            resolvedMode === 'quick' ? 'Sửa chữa nhanh' : 'Dịch vụ sửa chữa',
            resolvedServiceType === 'onsite' ? 'Tiếp nhận tận nơi (Sửa nhanh)' : 'Tiếp nhận máy',
            `${ticket.code} - ${ticket.deviceName} (${ticket.customerName})`
          ),
        };
        nextSnapshot = nextState;
        return nextState;
      });
      notify(
        resolvedServiceType === 'onsite'
          ? 'Đã lập phiếu sửa tận nơi → Tự động đưa vào Sửa chữa nhanh'
          : 'Đã lập phiếu tiếp nhận sửa chữa mới'
      );
      if (nextSnapshot && createdTicket) {
        const meta = buildRepairRealtimeDetail(
          createdTicket,
          resolvedServiceType === 'onsite'
            ? '🛵 TIẾP NHẬN TẬN NƠI (SỬA NHANH)'
            : '🔧 TIẾP NHẬN SỬA CHỮA MỚI',
          activeActor
        );
        triggerRealtimeTelegramPush(nextSnapshot, meta.headline, meta.details);
      }
      return createdTicket;
    },
    [activeActor, appendLog, notify, triggerRealtimeTelegramPush]
  );

  const updateRepairTicket = useCallback(
    (id: string, patch: Partial<RepairTicket>) => {
      let nextSnapshot: ErpState | null = null;
      let updatedTicket: RepairTicket | null = null;
      let statusChangedLabel = '';
      setState((prev) => {
        const prevTicket = prev.repairs.find((r) => r.id === id);
        if (!prevTicket) return prev;
        const merged: RepairTicket = {
          ...prevTicket,
          ...patch,
          updatedAt: new Date().toISOString(),
        };
        updatedTicket = merged;
        if (patch.technician !== undefined && patch.technician !== prevTicket.technician) {
          statusChangedLabel = `👷 PHÂN CÔNG KTV (${merged.technician})`;
        } else if (patch.cskhCalled !== undefined && patch.cskhCalled !== prevTicket.cskhCalled) {
          statusChangedLabel = merged.cskhCalled ? '📞 ĐÃ GỌI CSKH' : '📞 MỞ LẠI CHỜ CSKH';
        }
        const nextState: ErpState = {
          ...prev,
          repairs: prev.repairs.map((r) => (r.id === id ? merged : r)),
          logs: appendLog(
            prev,
            'Dịch vụ sửa chữa',
            'Cập nhật phiếu sửa',
            `Cập nhật phiếu ${merged.code}`
          ),
        };
        nextSnapshot = nextState;
        return nextState;
      });
      if (nextSnapshot && updatedTicket && statusChangedLabel) {
        const meta = buildRepairRealtimeDetail(updatedTicket, statusChangedLabel, activeActor);
        triggerRealtimeTelegramPush(nextSnapshot, meta.headline, meta.details);
      }
    },
    [activeActor, appendLog, triggerRealtimeTelegramPush]
  );

  const setRepairWaitingParts = useCallback(
    (ticketId: string, waiting: boolean, partName?: string) => {
      let nextSnapshot: ErpState | null = null;
      let updatedTicket: RepairTicket | null = null;
      setState((prev) => {
        const target = prev.repairs.find((r) => r.id === ticketId);
        if (!target) return prev;
        const now = new Date().toISOString();
        const cleanedPart = partName?.trim();
        const updated: RepairTicket = {
          ...target,
          waitingForParts: waiting,
          waitingPartName: waiting ? cleanedPart || target.waitingPartName || 'Linh kiện đang đặt' : undefined,
          waitingPartSince: waiting ? target.waitingPartSince || now : undefined,
          outcome: waiting ? 'active' : target.outcome,
          step: waiting ? target.step : (Math.max(3, target.step) as RepairStep),
          updatedAt: now,
        };
        updatedTicket = updated;
        const nextState: ErpState = {
          ...prev,
          repairs: prev.repairs.map((r) => (r.id === ticketId ? updated : r)),
          logs: appendLog(
            prev,
            'Quy trình sửa chữa',
            waiting ? 'Chuyển sang Chờ linh kiện' : 'Đã có linh kiện - Tiếp tục sửa',
            `${target.code}${updated.waitingPartName ? ` (${updated.waitingPartName})` : ''}`
          ),
        };
        nextSnapshot = nextState;
        return nextState;
      });
      notify(
        waiting
          ? 'Đã chuyển phiếu sang trạng thái Chờ linh kiện'
          : 'Đã xác nhận có linh kiện & chuyển sang Đang sửa chữa'
      );
      if (nextSnapshot && updatedTicket) {
        const meta = buildRepairRealtimeDetail(
          updatedTicket,
          waiting ? '⏳ CHỜ LINH KIỆN' : '✅ ĐÃ CÓ LINH KIỆN — TIẾP TỤC SỬA',
          activeActor,
          waiting && (updatedTicket as RepairTicket).waitingPartName
            ? `Cần linh kiện: ${(updatedTicket as RepairTicket).waitingPartName}`
            : undefined
        );
        triggerRealtimeTelegramPush(nextSnapshot, meta.headline, meta.details);
      }
    },
    [activeActor, appendLog, notify, triggerRealtimeTelegramPush]
  );

  const transferOnsiteToWorkflow = useCallback(
    (ticketId: string) => {
      let nextSnapshot: ErpState | null = null;
      let updatedTicket: RepairTicket | null = null;
      setState((prev) => {
        const target = prev.repairs.find((r) => r.id === ticketId);
        if (!target) return prev;
        const now = new Date().toISOString();
        const transferNote = 'Đã nhận máy từ khách tận nơi về tiệm — chuyển sửa theo quy trình';
        const updated: RepairTicket = {
          ...target,
          repairMode: 'workflow',
          transferredToWorkflowAt: now,
          waitingForParts: false,
          step: (Math.max(1, target.step) as RepairStep),
          notes: target.notes.includes(transferNote)
            ? target.notes
            : target.notes
            ? `${target.notes} | ${transferNote}`
            : transferNote,
          updatedAt: now,
        };
        updatedTicket = updated;

        const actorStaff = prev.staff.find((s) => s.name === activeActor);
        const syncedMessages = prev.chatMessages.map((m) => {
          if (m.type !== 'job' || !m.job) return m;
          const matchesTicket =
            (target.linkedJobId && m.job.id === target.linkedJobId) ||
            (m.job.linkedTicketCode &&
              m.job.linkedTicketCode.toLowerCase() === target.code.toLowerCase());
          if (!matchesTicket) return m;
          return {
            ...m,
            job: {
              ...m.job,
              receivedToShopAt: m.job.receivedToShopAt || now,
              linkedTicketCode: target.code,
            },
          };
        });

        const systemMsg: TeamChatMessage = {
          id: generateId('msg'),
          senderName: activeActor,
          senderRole: actorStaff?.role || 'Kỹ thuật viên',
          type: 'system',
          content: `📦 Đã nhận máy ${target.deviceName} (${target.code}${
            target.linkedJobCode ? ` · ${target.linkedJobCode}` : ''
          }) từ khách tận nơi về tiệm và chuyển thẳng sang Quy trình sửa chữa.`,
          createdAt: now,
        };

        const nextState: ErpState = {
          ...prev,
          repairs: prev.repairs.map((r) => (r.id === ticketId ? updated : r)),
          chatMessages: [...syncedMessages, systemMsg],
          logs: appendLog(
            prev,
            'Quy trình sửa chữa',
            'Nhận máy tận nơi về sửa',
            `${target.code} (${target.deviceName}) chuyển từ Sửa nhanh sang Quy trình sửa chữa`
          ),
        };
        nextSnapshot = nextState;
        return nextState;
      });
      notify('Đã nhận máy về & chuyển trực tiếp sang Quy trình sửa chữa');
      if (nextSnapshot && updatedTicket) {
        const meta = buildRepairRealtimeDetail(
          updatedTicket,
          '📦 NHẬN MÁY TẬN NƠI VỀ QUY TRÌNH SỬA CHỮA',
          activeActor
        );
        triggerRealtimeTelegramPush(nextSnapshot, meta.headline, meta.details);
      }
    },
    [activeActor, appendLog, notify, triggerRealtimeTelegramPush]
  );

  const attachPartToRepair = useCallback(
    (ticketId: string, partId: string, qty: number): boolean => {
      if (qty <= 0) return false;
      let success = false;
      setState((prev) => {
        const part = prev.parts.find((p) => p.id === partId);
        const ticket = prev.repairs.find((r) => r.id === ticketId);
        if (!part || !ticket) return prev;
        if (part.qty < qty) return prev;
        success = true;
        const now = new Date().toISOString();
        const partEntry: RepairPartUsed = {
          partId: part.id,
          sku: part.sku,
          name: part.name,
          qty,
          unitCost: part.costPrice,
          icon: part.icon,
        };
        return {
          ...prev,
          parts: prev.parts.map((p) => (p.id === partId ? { ...p, qty: p.qty - qty, updatedAt: now } : p)),
          repairs: prev.repairs.map((r) =>
            r.id === ticketId
              ? { ...r, partsUsed: [...r.partsUsed, partEntry], updatedAt: now }
              : r
          ),
          logs: appendLog(prev, 'Dịch vụ sửa chữa', 'Xuất linh kiện sửa', `${ticket.code}: xuất ${qty} ${part.name}`),
        };
      });
      if (success) {
        notify('Đã xuất linh kiện vào phiếu sửa');
      } else {
        notify('Tồn kho linh kiện không đủ để xuất!', 'error');
      }
      return success;
    },
    [appendLog, notify]
  );

  const attachCustomPartToRepair = useCallback(
    (
      ticketId: string,
      payload: {
        name: string;
        sku?: string;
        qty: number;
        unitCost: number;
        icon?: string;
        category?: string;
        saveToCatalog?: boolean;
      }
    ) => {
      const cleanedName = payload.name.trim();
      if (!cleanedName || payload.qty <= 0) return;
      setState((prev) => {
        const ticket = prev.repairs.find((r) => r.id === ticketId);
        if (!ticket) return prev;
        const now = new Date().toISOString();
        const sku = payload.sku?.trim() || `LK-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
        const newCatalogId = generateId('part');

        const partEntry: RepairPartUsed = {
          partId: payload.saveToCatalog ? newCatalogId : `custom_${Date.now()}`,
          sku,
          name: cleanedName,
          qty: payload.qty,
          unitCost: Math.max(0, payload.unitCost),
          icon: payload.icon,
          isCustom: !payload.saveToCatalog,
        };

        const nextParts = payload.saveToCatalog
          ? [
              {
                id: newCatalogId,
                sku,
                barcode: sku,
                name: cleanedName,
                category: payload.category || 'Linh kiện',
                compatibleFolders: ['Dùng chung'],
                origin: 'Nhập nhanh khi sửa',
                qty: 0,
                minQty: 2,
                unit: 'Cái',
                location: 'Chưa xếp kệ',
                costPrice: Math.max(0, payload.unitCost),
                wholesalePrice: Math.round(Math.max(0, payload.unitCost) * 1.2),
                technicianPrice: Math.round(Math.max(0, payload.unitCost) * 1.15),
                retailPrice: Math.round(Math.max(0, payload.unitCost) * 1.4),
                icon: payload.icon,
                updatedAt: now,
              },
              ...prev.parts,
            ]
          : prev.parts;

        return {
          ...prev,
          parts: nextParts,
          repairs: prev.repairs.map((r) =>
            r.id === ticketId
              ? { ...r, partsUsed: [...r.partsUsed, partEntry], updatedAt: now }
              : r
          ),
          logs: appendLog(
            prev,
            'Dịch vụ sửa chữa',
            'Thêm linh kiện khác',
            `${ticket.code}: thêm ${payload.qty} ${cleanedName}${payload.saveToCatalog ? ' (đã lưu vào kho)' : ''}`
          ),
        };
      });
      notify(
        payload.saveToCatalog
          ? 'Đã thêm linh kiện vào phiếu & lưu vào Kho linh kiện'
          : 'Đã thêm linh kiện khác vào phiếu sửa'
      );
    },
    [appendLog, notify]
  );

  const removePartFromRepair = useCallback(
    (ticketId: string, index: number) => {
      setState((prev) => {
        const ticket = prev.repairs.find((r) => r.id === ticketId);
        if (!ticket || !ticket.partsUsed[index]) return prev;
        const removed = ticket.partsUsed[index];
        const now = new Date().toISOString();
        return {
          ...prev,
          parts: removed.isCustom
            ? prev.parts
            : prev.parts.map((p) =>
                p.id === removed.partId ? { ...p, qty: p.qty + removed.qty, updatedAt: now } : p
              ),
          repairs: prev.repairs.map((r) =>
            r.id === ticketId
              ? {
                  ...r,
                  partsUsed: r.partsUsed.filter((_, i) => i !== index),
                  updatedAt: now,
                }
              : r
          ),
          logs: appendLog(prev, 'Dịch vụ sửa chữa', 'Hoàn trả linh kiện', `${ticket.code}: xoá ${removed.qty} ${removed.name}`),
        };
      });
      notify('Đã xoá linh kiện khỏi phiếu sửa', 'info');
    },
    [appendLog, notify]
  );

  const advanceRepairStep = useCallback(
    (ticketId: string, nextStep: RepairStep) => {
      let nextSnapshot: ErpState | null = null;
      let updatedTicket: RepairTicket | null = null;
      setState((prev) => {
        const target = prev.repairs.find((r) => r.id === ticketId);
        if (!target) return prev;
        const now = new Date().toISOString();
        const updated: RepairTicket = {
          ...target,
          step: nextStep,
          waitingForParts: false,
          outcome: nextStep >= 5 ? 'completed' : 'active',
          cskhCalled: nextStep === 6 ? true : nextStep < 5 ? false : target.cskhCalled,
          warrantyUntil:
            nextStep >= 5 && !target.warrantyUntil
              ? addMonthsIso(now, target.warrantyMonths || 1)
              : target.warrantyUntil,
          updatedAt: now,
        };
        updatedTicket = updated;
        const nextState: ErpState = {
          ...prev,
          repairs: prev.repairs.map((r) => (r.id === ticketId ? updated : r)),
          logs: appendLog(
            prev,
            'Quy trình sửa chữa',
            `Chuyển bước ${nextStep}`,
            `${target.code} -> Bước ${nextStep}`
          ),
        };
        nextSnapshot = nextState;
        return nextState;
      });
      notify(`Đã chuyển phiếu sang Bước ${nextStep}`);
      if (nextSnapshot && updatedTicket) {
        const meta = buildRepairRealtimeDetail(
          updatedTicket,
          `🔄 SỬA CHỮA CHUYỂN BƯỚC ${nextStep}`,
          activeActor
        );
        triggerRealtimeTelegramPush(nextSnapshot, meta.headline, meta.details);
      }
    },
    [activeActor, appendLog, notify, triggerRealtimeTelegramPush]
  );

  const completeRepairHandover = useCallback(
    (ticketId: string, paidAmount: number, warrantyMonths: number) => {
      let nextSnapshot: ErpState | null = null;
      let updatedTicket: RepairTicket | null = null;
      setState((prev) => {
        const target = prev.repairs.find((r) => r.id === ticketId);
        if (!target) return prev;
        const now = new Date().toISOString();
        const warrantyUntil = addMonthsIso(now, warrantyMonths);
        const deltaSpend = Math.max(0, (target.quotedPrice || paidAmount) - target.paidAmount);
        const deltaPaid = Math.max(0, paidAmount - target.paidAmount);

        const updated: RepairTicket = {
          ...target,
          step: 5,
          waitingForParts: false,
          outcome: 'completed',
          paidAmount,
          warrantyMonths,
          warrantyUntil,
          updatedAt: now,
        };
        updatedTicket = updated;

        const nextRepairs = prev.repairs.map((r) => (r.id === ticketId ? updated : r));
        const updatedCustomers = prev.customers.map((c) =>
          c.id === target.customerId
            ? {
                ...c,
                totalSpent: c.totalSpent + deltaSpend,
                totalPaid: c.totalPaid + deltaPaid,
              }
            : c
        );
        const nextCustomers = recomputeCustomerTiers(
          updatedCustomers,
          nextRepairs,
          prev.orders,
          prev.chatMessages
        );

        const nextState: ErpState = {
          ...prev,
          repairs: nextRepairs,
          customers: nextCustomers,
          logs: appendLog(
            prev,
            'Quy trình sửa chữa',
            'Bàn giao & Bảo hành',
            `${target.code} - Thu ${paidAmount.toLocaleString('vi-VN')}đ (BH ${warrantyMonths} tháng)`
          ),
        };
        nextSnapshot = nextState;
        return nextState;
      });
      notify('Đã bàn giao máy & kích hoạt bảo hành');
      if (nextSnapshot && updatedTicket) {
        const meta = buildRepairRealtimeDetail(
          updatedTicket,
          '✅ BÀN GIAO MÁY & KÍCH HOẠT BẢO HÀNH',
          activeActor
        );
        triggerRealtimeTelegramPush(nextSnapshot, meta.headline, meta.details);
      }
    },
    [activeActor, appendLog, notify, triggerRealtimeTelegramPush]
  );

  const markRepairReturnedUnrepaired = useCallback(
    (ticketId: string, reason: string) => {
      let nextSnapshot: ErpState | null = null;
      let updatedTicket: RepairTicket | null = null;
      setState((prev) => {
        const target = prev.repairs.find((r) => r.id === ticketId);
        if (!target) return prev;
        const updated: RepairTicket = {
          ...target,
          waitingForParts: false,
          outcome: 'returned_unrepaired',
          notes: reason ? `${target.notes ? target.notes + ' | ' : ''}Trả máy không sửa: ${reason}` : target.notes,
          updatedAt: new Date().toISOString(),
        };
        updatedTicket = updated;
        const nextState: ErpState = {
          ...prev,
          repairs: prev.repairs.map((r) => (r.id === ticketId ? updated : r)),
          logs: appendLog(
            prev,
            'Quy trình sửa chữa',
            'Trả máy không sửa',
            `${target.code} - ${reason}`
          ),
        };
        nextSnapshot = nextState;
        return nextState;
      });
      notify('Đã cập nhật trạng thái trả máy không sửa', 'info');
      if (nextSnapshot && updatedTicket) {
        const meta = buildRepairRealtimeDetail(
          updatedTicket,
          '↩️ TRẢ MÁY KHÔNG SỬA',
          activeActor,
          reason
        );
        triggerRealtimeTelegramPush(nextSnapshot, meta.headline, meta.details);
      }
    },
    [activeActor, appendLog, notify, triggerRealtimeTelegramPush]
  );

  // --- Warranty Returns ---
  const createWarrantyClaimTicket = useCallback(
    (payload: {
      sourceTicketId?: string;
      parentTicketCode?: string;
      customerId?: string;
      customerName: string;
      customerPhone: string;
      deviceName: string;
      color?: string;
      imeiOrSn?: string;
      newIssue: string;
      technician: string;
      warrantyResolution: NonNullable<RepairTicket['warrantyResolution']>;
      quotedPrice: number;
      promisedDate?: string;
      notes?: string;
    }): RepairTicket => {
      let createdClaim!: RepairTicket;
      let nextSnapshot: ErpState | null = null;
      setState((prev) => {
        const source = payload.sourceTicketId
          ? prev.repairs.find((r) => r.id === payload.sourceTicketId)
          : prev.repairs.find(
              (r) =>
                payload.parentTicketCode &&
                r.code.toLowerCase() === payload.parentTicketCode.trim().toLowerCase()
            );

        const { customers, customer } = ensureCustomerInState(
          prev.customers,
          payload.customerId || source?.customerId,
          payload.customerName || source?.customerName || 'Khách bảo hành',
          payload.customerPhone || source?.customerPhone || '0'
        );
        const now = new Date().toISOString();
        const claimCode = generateTicketCode('BH');
        const parentCode = payload.parentTicketCode?.trim() || source?.code || 'Ngoài hệ thống';

        const ticket: RepairTicket = {
          id: generateId('rep'),
          code: claimCode,
          customerId: customer.id,
          customerName: customer.name,
          customerPhone: customer.phone,
          deviceName: (payload.deviceName || source?.deviceName || '').trim(),
          color: (payload.color || source?.color || 'Đen').trim(),
          issue: `Bảo hành lỗi lại: ${payload.newIssue.trim()}`,
          imeiOrSn: (payload.imeiOrSn || source?.imeiOrSn || 'Chưa rõ SN').trim(),
          technician: payload.technician || source?.technician || 'Chưa phân công',
          step: 2,
          outcome: 'active',
          quotedPrice: payload.warrantyResolution === 'paid_new_fault' ? payload.quotedPrice || 0 : 0,
          paidAmount: 0,
          partsUsed: [],
          qcChecklist: {},
          warrantyMonths: source?.warrantyMonths || 1,
          promisedDate: payload.promisedDate,
          cskhCalled: false,
          notes:
            payload.notes?.trim() ||
            `Tiếp nhận bảo hành từ phiếu ${parentCode}`,
          isWarrantyClaim: true,
          parentTicketCode: parentCode,
          warrantyStep: 1,
          warrantyClaimCount: (source?.warrantyClaimCount || 0) + 1,
          warrantyResolution: payload.warrantyResolution,
          createdAt: now,
          updatedAt: now,
        };
        createdClaim = ticket;

        const nextRepairs = prev.repairs.map((r) => {
          if (source && r.id === source.id) {
            const historyEntry = {
              id: generateId('wh'),
              date: now,
              claimTicketCode: claimCode,
              issue: payload.newIssue.trim(),
              resolution:
                payload.warrantyResolution === 'free_warranty'
                  ? 'Bảo hành miễn phí'
                  : payload.warrantyResolution === 'part_replaced'
                  ? 'Đổi linh kiện bảo hành'
                  : 'Phát sinh lỗi mới',
              extraCost: payload.warrantyResolution === 'paid_new_fault' ? payload.quotedPrice || 0 : 0,
            };
            return {
              ...r,
              warrantyClaimCount: (r.warrantyClaimCount || 0) + 1,
              warrantyHistory: [historyEntry, ...(r.warrantyHistory || [])],
              updatedAt: now,
            };
          }
          return r;
        });

        const nextState: ErpState = {
          ...prev,
          customers,
          repairs: [ticket, ...nextRepairs],
          logs: appendLog(
            prev,
            'Máy trả bảo hành',
            'Tiếp nhận BH lỗi lại',
            `${claimCode} (từ ${parentCode}) - ${ticket.deviceName} (${ticket.customerName})`
          ),
        };
        nextSnapshot = nextState;
        return nextState;
      });
      notify('Đã tiếp nhận phiếu bảo hành máy lỗi lại');
      if (nextSnapshot && createdClaim) {
        const meta = buildWarrantyRealtimeDetail(
          createdClaim,
          '🛡️ TIẾP NHẬN BẢO HÀNH LỖI LẠI',
          activeActor
        );
        triggerRealtimeTelegramPush(nextSnapshot, meta.headline, meta.details);
      }
      return createdClaim;
    },
    [activeActor, appendLog, notify, triggerRealtimeTelegramPush]
  );

  const advanceWarrantyStep = useCallback(
    (
      ticketId: string,
      nextWarrantyStep: WarrantyStep,
      resolution?: RepairTicket['warrantyResolution']
    ) => {
      let nextSnapshot: ErpState | null = null;
      let updatedTicket: RepairTicket | null = null;
      setState((prev) => {
        const target = prev.repairs.find((r) => r.id === ticketId);
        if (!target) return prev;
        const now = new Date().toISOString();
        const mappedRepairStep: RepairStep =
          nextWarrantyStep === 1
            ? 1
            : nextWarrantyStep === 2
            ? 2
            : nextWarrantyStep === 3
            ? 3
            : 5;
        const updated: RepairTicket = {
          ...target,
          warrantyStep: nextWarrantyStep,
          warrantyResolution: resolution || target.warrantyResolution || 'free_warranty',
          step: mappedRepairStep,
          outcome: nextWarrantyStep === 4 ? 'completed' : 'active',
          warrantyUntil:
            nextWarrantyStep === 4 && !target.warrantyUntil
              ? addMonthsIso(now, target.warrantyMonths || 1)
              : target.warrantyUntil,
          updatedAt: now,
        };
        updatedTicket = updated;
        const nextState: ErpState = {
          ...prev,
          repairs: prev.repairs.map((r) => (r.id === ticketId ? updated : r)),
          logs: appendLog(
            prev,
            'Máy trả bảo hành',
            `Chuyển bước BH ${nextWarrantyStep}`,
            `${target.code} -> Bước BH ${nextWarrantyStep}`
          ),
        };
        nextSnapshot = nextState;
        return nextState;
      });
      notify(`Đã chuyển phiếu bảo hành sang Bước ${nextWarrantyStep}`);
      if (nextSnapshot && updatedTicket) {
        const meta = buildWarrantyRealtimeDetail(
          updatedTicket,
          `🛡️ BẢO HÀNH CHUYỂN BƯỚC ${nextWarrantyStep}`,
          activeActor
        );
        triggerRealtimeTelegramPush(nextSnapshot, meta.headline, meta.details);
      }
    },
    [activeActor, appendLog, notify, triggerRealtimeTelegramPush]
  );

  const completeWarrantyHandover = useCallback(
    (
      ticketId: string,
      paidAmount: number,
      extraWarrantyMonths: number,
      resolution: NonNullable<RepairTicket['warrantyResolution']>
    ) => {
      let nextSnapshot: ErpState | null = null;
      let updatedTicket: RepairTicket | null = null;
      setState((prev) => {
        const target = prev.repairs.find((r) => r.id === ticketId);
        if (!target) return prev;
        const now = new Date().toISOString();
        const warrantyUntil = addMonthsIso(now, extraWarrantyMonths);
        const deltaSpend = Math.max(0, (target.quotedPrice || paidAmount) - target.paidAmount);
        const deltaPaid = Math.max(0, paidAmount - target.paidAmount);

        const updated: RepairTicket = {
          ...target,
          warrantyStep: 4,
          warrantyResolution: resolution,
          step: 5,
          outcome: 'completed',
          paidAmount,
          warrantyMonths: extraWarrantyMonths,
          warrantyUntil,
          updatedAt: now,
        };
        updatedTicket = updated;

        const nextState: ErpState = {
          ...prev,
          repairs: prev.repairs.map((r) => (r.id === ticketId ? updated : r)),
          customers: prev.customers.map((c) =>
            c.id === target.customerId
              ? {
                  ...c,
                  totalSpent: c.totalSpent + deltaSpend,
                  totalPaid: c.totalPaid + deltaPaid,
                }
              : c
          ),
          logs: appendLog(
            prev,
            'Máy trả bảo hành',
            'Hoàn tất & Giao lại máy BH',
            `${target.code} (${target.deviceName}) - Thu thêm ${paidAmount.toLocaleString('vi-VN')}đ`
          ),
        };
        nextSnapshot = nextState;
        return nextState;
      });
      notify('Đã hoàn tất bảo hành & bàn giao lại máy cho khách');
      if (nextSnapshot && updatedTicket) {
        const meta = buildWarrantyRealtimeDetail(
          updatedTicket,
          '✅ HOÀN TẤT BẢO HÀNH & TRẢ MÁY',
          activeActor
        );
        triggerRealtimeTelegramPush(nextSnapshot, meta.headline, meta.details);
      }
    },
    [activeActor, appendLog, notify, triggerRealtimeTelegramPush]
  );

  // --- Customers ---
  const addCustomer = useCallback(
    (customer: Omit<Customer, 'id' | 'createdAt' | 'totalSpent' | 'totalPaid' | 'devicesBought'>): Customer => {
      const created: Customer = {
        ...customer,
        id: generateId('cust'),
        totalSpent: 0,
        totalPaid: 0,
        devicesBought: 0,
        createdAt: new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        customers: [created, ...prev.customers],
        logs: appendLog(prev, 'Khách hàng', 'Thêm khách hàng', `${created.name} (${created.phone})`),
      }));
      notify('Đã thêm khách hàng mới');
      return created;
    },
    [appendLog, notify]
  );

  const updateCustomer = useCallback(
    (id: string, patch: Partial<Customer>) => {
      setState((prev) => ({
        ...prev,
        customers: prev.customers.map((c) => (c.id === id ? { ...c, ...patch } : c)),
        logs: appendLog(prev, 'Khách hàng', 'Cập nhật hồ sơ', patch.name || id),
      }));
      notify('Đã cập nhật thông tin khách hàng');
    },
    [appendLog, notify]
  );

  const createSalesQuote = useCallback(
    (
      quote: Omit<SalesQuote, 'id' | 'code' | 'staffName' | 'createdAt' | 'validUntil'>
    ): SalesQuote => {
      const createdAt = new Date();
      const validUntil = new Date(createdAt);
      validUntil.setDate(validUntil.getDate() + 7);
      const created: SalesQuote = {
        ...quote,
        id: generateId('quote'),
        code: generateTicketCode('BG'),
        staffName: activeActor,
        createdAt: createdAt.toISOString(),
        validUntil: validUntil.toISOString(),
      };
      setState((prev) => ({
        ...prev,
        quotes: [created, ...(prev.quotes || [])],
        logs: appendLog(
          prev,
          'Báo giá',
          'Tạo báo giá',
          `${created.code}: ${created.customerName} · ${created.total.toLocaleString('vi-VN')}đ`
        ),
      }));
      notify(`Đã tạo báo giá ${created.code}`);
      return created;
    },
    [activeActor, appendLog, notify]
  );

  const recordCustomerPayment = useCallback(
    (id: string, amount: number) => {
      if (amount <= 0) return;
      setState((prev) => {
        const cust = prev.customers.find((c) => c.id === id);
        if (!cust) return prev;
        return {
          ...prev,
          customers: prev.customers.map((c) =>
            c.id === id ? { ...c, totalPaid: Math.min(c.totalSpent, c.totalPaid + amount) } : c
          ),
          logs: appendLog(prev, 'Khách hàng', 'Thu công nợ', `${cust.name} trả thêm ${amount.toLocaleString('vi-VN')}đ`),
        };
      });
      notify('Đã ghi nhận thanh toán công nợ');
    },
    [appendLog, notify]
  );

  // --- Expenses / Staff / Settings / Backup ---
  const addExpense = useCallback(
    (expense: Omit<RepairExpense, 'id' | 'createdAt'>) => {
      setState((prev) => {
        const created: RepairExpense = {
          ...expense,
          id: generateId('exp'),
          createdAt: new Date().toISOString(),
        };
        return {
          ...prev,
          expenses: [created, ...prev.expenses],
          logs: appendLog(prev, 'Chi phí sửa chữa', 'Thêm khoản chi', `${created.title} (${created.amount.toLocaleString('vi-VN')}đ)`),
        };
      });
      notify('Đã ghi nhận khoản chi phí');
    },
    [appendLog, notify]
  );

  const deleteExpense = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        expenses: prev.expenses.filter((e) => e.id !== id),
      }));
      notify('Đã xoá khoản chi', 'info');
    },
    [notify]
  );

  const addStaff = useCallback(
    (member: Omit<StaffMember, 'id'>) => {
      setState((prev) => ({
        ...prev,
        staff: [...prev.staff, { ...member, id: generateId('st') }],
        logs: appendLog(prev, 'Nhân viên', 'Thêm nhân viên', `${member.name} (${member.role})`),
      }));
      notify('Đã thêm nhân viên mới');
    },
    [appendLog, notify]
  );

  const updateStaff = useCallback(
    (id: string, patch: Partial<StaffMember>) => {
      setState((prev) => ({
        ...prev,
        staff: prev.staff.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      }));
      notify('Đã cập nhật thông tin nhân viên');
    },
    [notify]
  );

  const deleteStaff = useCallback(
    (id: string) => {
      setState((prev) => {
        const target = prev.staff.find((s) => s.id === id);
        if (!target) return prev;
        return {
          ...prev,
          staff: prev.staff.filter((s) => s.id !== id),
          logs: appendLog(prev, 'Nhân viên', 'Xoá nhân viên', target.name),
        };
      });
      notify('Đã xoá nhân viên khỏi danh sách', 'info');
    },
    [appendLog, notify]
  );

  const sendTelegramReport = useCallback(
    async (payload: {
      type: TelegramReportLog['type'];
      title: string;
      text: string;
      chatIdOverride?: string;
      silent?: boolean;
    }): Promise<boolean> => {
      const targetChatId = (
        payload.chatIdOverride ||
        state.settings.telegramChatId ||
        ''
      ).trim();

      let delivered = false;
      let errMsg: string | undefined;

      try {
        const res = await authFetch('/api/telegram/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: payload.text,
            chatId: targetChatId || undefined,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          chatId?: string;
        };
        if (res.ok && data.ok) {
          delivered = true;
        } else {
          errMsg = data.error || 'Chưa kết nối được Bot Telegram';
        }
      } catch {
        errMsg = 'Không kết nối được máy chủ Telegram proxy';
      }

      const logEntry: TelegramReportLog = {
        id: generateId('tg'),
        type: payload.type,
        title: payload.title,
        preview: payload.text,
        chatId: targetChatId || 'Mặc định server',
        delivered,
        error: errMsg,
        createdAt: new Date().toISOString(),
      };

      setState((prev) => ({
        ...prev,
        telegramReports: [logEntry, ...(prev.telegramReports || [])].slice(0, 50),
        logs: delivered
          ? appendLog(prev, 'Telegram Bot', payload.title, `Đã gửi tới ${logEntry.chatId}`)
          : prev.logs,
      }));

      if (!payload.silent) {
        if (delivered) {
          notify(`Đã gửi "${payload.title}" lên Telegram`);
        } else {
          notify(errMsg || 'Không gửi được báo cáo Telegram', 'error');
        }
      }

      return delivered;
    },
    [appendLog, notify, state.settings.telegramChatId]
  );



  const setStaffWorkStatus = useCallback(
    (staffId: string, workStatus: StaffWorkStatus, workStatusNote?: string) => {
      let updatedSnapshot: ErpState | null = null;
      let staffName = '';
      setState((prev) => {
        const target = prev.staff.find((s) => s.id === staffId);
        if (!target) return prev;
        staffName = target.name;
        const now = new Date().toISOString();
        const nextState: ErpState = {
          ...prev,
          staff: prev.staff.map((s) =>
            s.id === staffId
              ? {
                  ...s,
                  workStatus,
                  workStatusNote:
                    workStatusNote !== undefined ? workStatusNote : s.workStatusNote,
                  workStatusUpdatedAt: now,
                  idleSince: workStatus === 'idle' ? now : undefined,
                }
              : s
          ),
          logs: appendLog(
            prev,
            'Quản lý nhân viên',
            'Cập nhật trạng thái',
            `${target.name} → ${formatWorkStatusLabel(workStatus)}`
          ),
        };
        updatedSnapshot = nextState;
        return nextState;
      });
      notify(
        `Đã chuyển ${staffName || 'nhân viên'} sang "${formatWorkStatusLabel(workStatus)}"`
      );
      if (updatedSnapshot && staffName) {
        triggerRealtimeTelegramPush(
          updatedSnapshot,
          `${staffName} chuyển sang ${formatWorkStatusLabel(workStatus)}`
        );
      }
    },
    [appendLog, notify, triggerRealtimeTelegramPush]
  );

  const setStaffIdleMinutes = useCallback(
    (staffId: string, minutesAgo: number) => {
      const clamped = Math.max(0, Math.round(minutesAgo));
      const iso = new Date(Date.now() - clamped * 60 * 1000).toISOString();
      setState((prev) => ({
        ...prev,
        staff: prev.staff.map((s) =>
          s.id === staffId
            ? {
                ...s,
                workStatus: 'idle',
                idleSince: iso,
                workStatusUpdatedAt: iso,
              }
            : s
        ),
      }));
      notify(`Đã cập nhật thời gian rảnh tay: ${clamped} phút`);
    },
    [notify]
  );

  const applyAutoAssignPass = useCallback(
    (prev: ErpState): { nextState: ErpState; assignedLabels: string[] } => {
      if (prev.settings.autoAssignEnabled === false) {
        return { nextState: prev, assignedLabels: [] };
      }
      if (isCompanyLunchBreakActive(prev.settings).active) {
        return { nextState: prev, assignedLabels: [] };
      }

      const openMessages = prev.chatMessages.filter(
        (m) => m.type === 'job' && m.job?.status === 'open' && !m.job?.queuedFor
      );
      if (openMessages.length === 0) {
        return { nextState: prev, assignedLabels: [] };
      }

      const todayKey = getLocalTodayKey();
      const requireCheckIn = prev.settings.requireCheckInForJobs !== false;
      const checkedInTodaySet = new Set(
        (prev.attendanceRecords || [])
          .filter((a) => a.date === todayKey && a.status === 'working')
          .map((a) => a.staffName)
      );

      let workingStaff = [...prev.staff];
      let workingMessages = [...prev.chatMessages];
      let workingRepairs = [...prev.repairs];
      let workingLogs = prev.logs;
      const assignedLabels: string[] = [];
      const thresholdMin = Math.max(1, prev.settings.autoAssignIdleMinutes ?? 15);
      const limitMin = Math.max(5, prev.settings.jobTimeLimitMinutes ?? 60);
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const deadlineAt = new Date(nowMs + limitMin * 60 * 1000).toISOString();

      const candidatePool = requireCheckIn
        ? workingStaff.filter((s) => checkedInTodaySet.has(s.name))
        : workingStaff;

      for (const openMsg of openMessages) {
        const candidate = findEligibleAutoAssignStaff(
          candidatePool.map(
            (p) => workingStaff.find((w) => w.id === p.id) || p
          ),
          prev.settings,
          nowMs
        );
        if (!candidate) break;

        const job = openMsg.job!;
        const chosen = candidate.staff;
        const loc: JobLocationType = job.locationType || 'shop';
        const resolvedFixed =
          job.fixedCommission !== undefined
            ? job.fixedCommission
            : computeDefaultFixedCommission(
                loc,
                job.rewardAmount,
                prev.settings,
                chosen
              );
        const reasonText = `Tự động chia (rảnh ${candidate.idleMinutes}p ≥ ${thresholdMin}p)`;

        workingMessages = workingMessages.map((m) =>
          m.id === openMsg.id && m.job
            ? {
                ...m,
                job: {
                  ...m.job,
                  status: 'claimed',
                  fixedCommission: resolvedFixed,
                  claimedBy: chosen.name,
                  claimedAt: nowIso,
                  deadlineAt,
                  autoAssigned: true,
                  autoAssignedReason: reasonText,
                },
              }
            : m
        );

        const nextWorkStatus: StaffWorkStatus =
          loc === 'onsite' ? 'onsite_job' : 'shop_job';

        workingStaff = workingStaff.map((s) =>
          s.id === chosen.id
            ? {
                ...s,
                workStatus: nextWorkStatus,
                workStatusNote: `${job.code}: ${job.title} (${reasonText})`,
                workStatusUpdatedAt: nowIso,
                idleSince: undefined,
              }
            : s
        );

        if (job.linkedTicketCode) {
          workingRepairs = workingRepairs.map((r) =>
            r.code.toLowerCase() === job.linkedTicketCode!.toLowerCase()
              ? { ...r, technician: chosen.name, updatedAt: nowIso }
              : r
          );
        }

        const systemNotice: TeamChatMessage = {
          id: generateId('msg'),
          senderName: 'Điều phối tự động',
          senderRole: 'Quản trị hệ thống',
          type: 'system',
          content: `🤖 Tự động chia kèo ${job.code} (${job.title}) cho ${chosen.name} — đang rảnh tay ${candidate.idleMinutes} phút (≥ ${thresholdMin} phút). Giới hạn hoàn thành: ${limitMin} phút.`,
          createdAt: nowIso,
        };
        workingMessages.push(systemNotice);

        workingLogs = [
          {
            id: generateId('log'),
            timestamp: nowIso,
            actor: 'Điều phối tự động',
            module: 'Kênh Chat & Nhận Kèo',
            action: 'Tự động chia kèo (>15p rảnh)',
            detail: `${job.code} → ${chosen.name} (rảnh ${candidate.idleMinutes} phút)`,
          },
          ...workingLogs,
        ].slice(0, 300);

        assignedLabels.push(`${job.code} → ${chosen.name}`);
      }

      if (assignedLabels.length === 0) {
        return { nextState: prev, assignedLabels: [] };
      }

      return {
        nextState: {
          ...prev,
          staff: workingStaff,
          chatMessages: workingMessages,
          repairs: workingRepairs,
          logs: workingLogs,
        },
        assignedLabels,
      };
    },
    []
  );

  const autoAssignOpenJobs = useCallback(
    (silent = false): number => {
      let assigned: string[] = [];
      let detailLines: string[] = [];
      let snapshot: ErpState | null = null;
      let blockedByLunch = false;

      setState((prev) => {
        if (isCompanyLunchBreakActive(prev.settings).active) {
          blockedByLunch = true;
          return prev;
        }
        const res = applyAutoAssignPass(prev);
        assigned = res.assignedLabels;
        if (assigned.length > 0) {
          snapshot = res.nextState;
          const assignedMsgs = res.nextState.chatMessages.filter(
            (m) =>
              m.type === 'job' &&
              m.job?.autoAssigned &&
              assigned.some((lbl) => lbl.startsWith(`${m.job!.code} →`))
          );
          detailLines = assignedMsgs.slice(-5).flatMap((m) => {
            const j = m.job!;
            const holder = res.nextState.staff.find((s) => s.name === j.claimedBy);
            return buildJobLifecycleRealtimeDetail(
              j,
              j.claimedBy || 'Nhân viên',
              'auto_assigned',
              res.nextState.settings,
              holder
            ).details;
          });
        }
        return res.nextState;
      });

      if (!silent) {
        if (blockedByLunch) {
          notify('Đang trong giờ nghỉ trưa (Cả công ty off) — tạm dừng chia kèo tự động', 'info');
        } else if (assigned.length > 0) {
          notify(`Đã tự động chia ${assigned.length} kèo: ${assigned.join(', ')}`);
        } else {
          notify('Chưa có kèo chờ hoặc chưa có nhân viên rảnh tay đủ điều kiện', 'info');
        }
      }

      if (snapshot && assigned.length > 0) {
        triggerRealtimeTelegramPush(
          snapshot,
          `🤖 TỰ ĐỘNG CHIA KÈO (${assigned.length}): ${assigned.join(', ')}`,
          detailLines
        );
      }

      return assigned.length;
    },
    [applyAutoAssignPass, notify, triggerRealtimeTelegramPush]
  );

  // --- Team Chat & 1-Hour Service Job Claims ---
  const sendChatMessage = useCallback(
    (content: string) => {
      const trimmed = content.trim();
      if (!trimmed) return;
      setState((prev) => {
        const actorStaff = prev.staff.find((s) => s.name === activeActor);
        const msg: TeamChatMessage = {
          id: generateId('msg'),
          senderName: activeActor,
          senderRole: actorStaff?.role || 'Kỹ thuật viên',
          type: 'text',
          content: trimmed,
          createdAt: new Date().toISOString(),
        };
        return {
          ...prev,
          chatMessages: [...prev.chatMessages, msg],
          logs: appendLog(prev, 'Kênh Chat', 'Gửi tin nhắn', trimmed),
        };
      });
    },
    [activeActor, appendLog]
  );

  const postServiceJobToChat = useCallback(
    (payload: {
      title: string;
      deviceName: string;
      issue: string;
      rewardAmount: number;
      priority: ServiceJobData['priority'];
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
      manualCommission?: number;
      linkedTicketCode?: string;
      note?: string;
    }) => {
      if (!payload.title.trim() || !payload.deviceName.trim()) return;
      let nextSnapshot: ErpState | null = null;
      let postedCode = '';
      let autoAssignedLabel = '';
      let autoCreatedQuickCode = '';
      const safeMapUrl = sanitizeMapUrl(payload.mapUrl, payload.customerAddress);
      setState((prev) => {
        const now = new Date().toISOString();
        const actorStaff = prev.staff.find((s) => s.name === activeActor);
        const existingJobsCount = prev.chatMessages.filter((m) => m.type === 'job').length;
        const jobCode = `KEO-${String(existingJobsCount + 1).padStart(3, '0')}`;
        postedCode = jobCode;
        const loc: JobLocationType = payload.locationType || 'shop';
        const fixedComm = computeDefaultFixedCommission(
          loc,
          Math.max(0, payload.rewardAmount || 0),
          prev.settings
        );

        const jobId = generateId('job');
        let resolvedLinkedTicketCode = payload.linkedTicketCode?.trim() || undefined;
        let nextCustomers = prev.customers;
        let nextRepairs = prev.repairs;

        // Always sync customer information to global customers directory
        let syncedCustomer: Customer | undefined;
        const hasCustomerInput = Boolean(
          payload.customerId ||
          payload.customerName?.trim() ||
            payload.customerPhone?.trim() ||
            payload.customerAddress?.trim() ||
          payload.mapUrl?.trim() ||
            loc === 'onsite'
        );
        if (hasCustomerInput) {
          const derivedCustName =
            payload.customerName?.trim() ||
            payload.deviceName.split('—')[1]?.trim() ||
            `Khách ${loc === 'onsite' ? 'tận nơi' : 'kèo'} (${jobCode})`;
          const derivedCustPhone = payload.customerPhone?.trim() || '0';
          const ensured = ensureCustomerInState(
            prev.customers,
            payload.customerId,
            derivedCustName,
            derivedCustPhone,
            { address: payload.customerAddress, mapUrl: safeMapUrl }
          );
          nextCustomers = ensured.customers;
          syncedCustomer = ensured.customer;
        }

        // Automatically create a Quick Repair ticket whenever a customer is onsite ("sửa tận nơi")
        if (loc === 'onsite' && !resolvedLinkedTicketCode && syncedCustomer) {
          const quickTicketCode = generateTicketCode('SC');
          autoCreatedQuickCode = quickTicketCode;
          resolvedLinkedTicketCode = quickTicketCode;
          const quickTicket: RepairTicket = {
            id: generateId('rep'),
            code: quickTicketCode,
            customerId: syncedCustomer.id,
            customerName: syncedCustomer.name,
            customerPhone: syncedCustomer.phone,
            deviceName: payload.deviceName.trim(),
            color: 'Đen',
            issue: payload.issue.trim() || payload.title.trim(),
            imeiOrSn: 'Tận nơi',
            technician: 'Chưa phân công',
            step: 1,
            outcome: 'active',
            quotedPrice: Math.max(0, payload.rewardAmount || 0),
            paidAmount: 0,
            partsUsed: [],
            qcChecklist: {},
            warrantyMonths: 1,
            promisedDate: payload.scheduledAt?.trim() || undefined,
            cskhCalled: false,
            notes: payload.note?.trim() || `Tự động tạo từ kèo tận nơi ${jobCode}`,
            deviceImages: payload.deviceImages || [],
            serviceType: 'onsite',
            repairMode: 'quick',
            customerAddress: syncedCustomer?.address || payload.customerAddress?.trim() || undefined,
            mapUrl: syncedCustomer?.mapUrl || safeMapUrl,
            linkedJobId: jobId,
            linkedJobCode: jobCode,
            createdAt: now,
            updatedAt: now,
          };
          nextRepairs = [quickTicket, ...prev.repairs];
        }

        const job: ServiceJobData = {
          id: jobId,
          code: jobCode,
          title: payload.title.trim(),
          deviceName: payload.deviceName.trim(),
          issue: payload.issue.trim() || 'Kiểm tra & xử lý theo yêu cầu',
          rewardAmount: Math.max(0, payload.rewardAmount || 0),
          priority: payload.priority,
          locationType: loc,
          customerId: syncedCustomer?.id,
          customerName: syncedCustomer?.name || payload.customerName?.trim() || undefined,
          customerPhone: syncedCustomer?.phone || payload.customerPhone?.trim() || undefined,
          customerAddress: syncedCustomer?.address || payload.customerAddress?.trim() || undefined,
          mapUrl: syncedCustomer?.mapUrl || safeMapUrl,
          deviceImages: payload.deviceImages || [],
          scheduledAt: payload.scheduledAt?.trim() || payload.scheduledGoAt?.trim() || undefined,
          scheduledGoAt: payload.scheduledGoAt?.trim() || payload.scheduledAt?.trim() || undefined,
          scheduledFinishAt: payload.scheduledFinishAt?.trim() || undefined,
          fixedCommission: fixedComm,
          manualCommission:
            (currentUser?.isPrimaryAdmin ||
              currentUser?.permissions?.includes('action:manage_commissions')) &&
            payload.manualCommission !== undefined &&
            payload.manualCommission >= 0
              ? payload.manualCommission
              : undefined,
          linkedTicketCode: resolvedLinkedTicketCode,
          status: 'open',
          postedBy: activeActor,
        };
        const msg: TeamChatMessage = {
          id: generateId('msg'),
          senderName: activeActor,
          senderRole: actorStaff?.role || 'Quản trị hệ thống',
          type: 'job',
          content:
            payload.note?.trim() ||
            `Kèo mới ${jobCode} (${loc === 'onsite' ? 'Kèo ngoài' : 'Tại tiệm'}) từ ${activeActor} — Nhân viên bấm nhận để giữ kèo (giới hạn 1 tiếng)!${
              autoCreatedQuickCode ? ` [Đã tự động tạo phiếu Sửa chữa nhanh: ${autoCreatedQuickCode}]` : ''
            }`,
          job,
          createdAt: now,
        };
        const nextMessages = [...prev.chatMessages, msg];
        nextCustomers = recomputeCustomerTiers(
          nextCustomers,
          nextRepairs,
          prev.orders,
          nextMessages
        );

        const baseState: ErpState = {
          ...prev,
          customers: nextCustomers,
          repairs: nextRepairs,
          chatMessages: nextMessages,
          logs: appendLog(
            prev,
            'Kênh Chat & Nhận Kèo',
            'Đăng kèo dịch vụ',
            `${jobCode}: ${job.title} (${job.deviceName})${
              autoCreatedQuickCode ? ` → Phiếu sửa nhanh ${autoCreatedQuickCode}` : ''
            }`
          ),
        };
        const pass = applyAutoAssignPass(baseState);
        if (pass.assignedLabels.length > 0) {
          autoAssignedLabel = pass.assignedLabels.join(', ');
        }
        nextSnapshot = pass.nextState;
        return pass.nextState;
      });
      if (autoAssignedLabel) {
        notify(`Đã đăng kèo & tự động chia: ${autoAssignedLabel}`);
      } else if (autoCreatedQuickCode) {
        notify(`Đã gửi kèo tận nơi & tự động tạo phiếu Sửa chữa nhanh (${autoCreatedQuickCode})`);
      } else {
        notify('Đã gửi kèo dịch vụ lên kênh chat');
      }
      if (nextSnapshot && postedCode) {
        triggerRealtimeTelegramPush(
          nextSnapshot,
          autoAssignedLabel
            ? `Kèo mới ${postedCode} (${autoAssignedLabel})`
            : `Kèo mới ${postedCode}: ${payload.title.trim()}`,
          autoCreatedQuickCode
            ? [`• Đã tự động đưa vào Sửa chữa nhanh: ${autoCreatedQuickCode}`]
            : undefined
        );
      }
    },
    [activeActor, appendLog, applyAutoAssignPass, currentUser, notify, triggerRealtimeTelegramPush]
  );

  const updateChatJobMeta = useCallback(
    (
      messageId: string,
      patch: {
        scheduledAt?: string;
        scheduledGoAt?: string;
        scheduledFinishAt?: string;
        calledCustomerAt?: string;
        callNote?: string;
        customerName?: string;
        customerPhone?: string;
        customerAddress?: string;
        mapUrl?: string;
      }
    ) => {
      setState((prev) => {
        const targetMsg = prev.chatMessages.find((m) => m.id === messageId && m.job);
        if (!targetMsg || !targetMsg.job) return prev;
        const job = targetMsg.job;
        const now = new Date().toISOString();

        let nextCustomers = prev.customers;
        let nextCustomerId = job.customerId;
        const nextCustName =
          patch.customerName !== undefined ? patch.customerName.trim() : job.customerName;
        const nextCustPhone =
          patch.customerPhone !== undefined ? patch.customerPhone.trim() : job.customerPhone;
        const nextAddr =
          patch.customerAddress !== undefined
            ? patch.customerAddress.trim()
            : job.customerAddress;

        if (nextCustName || nextCustPhone) {
          const ensured = ensureCustomerInState(
            prev.customers,
            job.customerId,
            nextCustName || `Khách kèo ${job.code}`,
            nextCustPhone || '0',
            { address: nextAddr }
          );
          nextCustomers = ensured.customers;
          nextCustomerId = ensured.customer.id;
        }

        const nextMapUrl =
          patch.mapUrl !== undefined
            ? sanitizeMapUrl(patch.mapUrl, nextAddr)
            : job.mapUrl;

        const updatedJob: ServiceJobData = {
          ...job,
          customerId: nextCustomerId,
          customerName: nextCustName || undefined,
          customerPhone: nextCustPhone || undefined,
          customerAddress: nextAddr || undefined,
          mapUrl: nextMapUrl,
          scheduledAt:
            patch.scheduledAt !== undefined
              ? patch.scheduledAt.trim() || undefined
              : patch.scheduledGoAt !== undefined
              ? patch.scheduledGoAt.trim() || undefined
              : job.scheduledAt,
          scheduledGoAt:
            patch.scheduledGoAt !== undefined
              ? patch.scheduledGoAt.trim() || undefined
              : job.scheduledGoAt,
          scheduledFinishAt:
            patch.scheduledFinishAt !== undefined
              ? patch.scheduledFinishAt.trim() || undefined
              : job.scheduledFinishAt,
          calledCustomerAt:
            patch.calledCustomerAt !== undefined
              ? patch.calledCustomerAt
              : job.calledCustomerAt,
          callNote:
            patch.callNote !== undefined
              ? patch.callNote.trim() || undefined
              : job.callNote,
        };

        const nextMessages = prev.chatMessages.map((m) =>
          m.id === messageId && m.job ? { ...m, job: updatedJob } : m
        );

        const nextRepairs = job.linkedTicketCode
          ? prev.repairs.map((r) =>
              r.code.toLowerCase() === job.linkedTicketCode!.toLowerCase()
                ? {
                    ...r,
                    customerName: updatedJob.customerName || r.customerName,
                    customerPhone: updatedJob.customerPhone || r.customerPhone,
                    customerAddress: updatedJob.customerAddress || r.customerAddress,
                    mapUrl: updatedJob.mapUrl || r.mapUrl,
                    promisedDate: updatedJob.scheduledAt || r.promisedDate,
                    cskhCalled: updatedJob.calledCustomerAt ? true : r.cskhCalled,
                    updatedAt: now,
                  }
                : r
            )
          : prev.repairs;

        nextCustomers = recomputeCustomerTiers(
          nextCustomers,
          nextRepairs,
          prev.orders,
          nextMessages
        );

        return {
          ...prev,
          customers: nextCustomers,
          repairs: nextRepairs,
          chatMessages: nextMessages,
          logs: appendLog(
            prev,
            'Kênh Chat & Nhận Kèo',
            patch.calledCustomerAt ? 'Gọi khách & Hẹn giờ' : 'Cập nhật lịch hẹn / khách',
            `${job.code}${updatedJob.scheduledAt ? ` · Hẹn ${updatedJob.scheduledAt}` : ''}${
              updatedJob.callNote ? ` · ${updatedJob.callNote}` : ''
            }`
          ),
        };
      });
      notify(
        patch.calledCustomerAt
          ? 'Đã ghi nhận lịch sử gọi khách & thời gian hẹn'
          : 'Đã cập nhật lịch hẹn & thông tin khách hàng'
      );
    },
    [appendLog, notify]
  );

  const receiveOnsiteJobToWorkflow = useCallback(
    (messageId: string): RepairTicket | null => {
      let resultTicket: RepairTicket | null = null;
      let nextSnapshot: ErpState | null = null;
      let jobCode = '';

      setState((prev) => {
        const targetMsg = prev.chatMessages.find((m) => m.id === messageId && m.job);
        if (!targetMsg || !targetMsg.job) return prev;
        const job = targetMsg.job;
        jobCode = job.code;
        const now = new Date().toISOString();
        const transferNote = `Đã nhận máy từ kèo tận nơi ${job.code} về tiệm — chuyển sửa theo quy trình`;

        const existingTicket = prev.repairs.find(
          (r) =>
            (job.linkedTicketCode &&
              r.code.toLowerCase() === job.linkedTicketCode.toLowerCase()) ||
            r.linkedJobId === job.id
        );

        let nextCustomers = prev.customers;
        let nextRepairs = prev.repairs;
        let resolvedTicketCode = existingTicket?.code;

        if (existingTicket) {
          const updated: RepairTicket = {
            ...existingTicket,
            repairMode: 'workflow',
            transferredToWorkflowAt: existingTicket.transferredToWorkflowAt || now,
            waitingForParts: false,
            step: Math.max(1, existingTicket.step) as RepairStep,
            technician:
              existingTicket.technician === 'Chưa phân công' && job.claimedBy
                ? job.claimedBy
                : existingTicket.technician,
            promisedDate: job.scheduledAt || existingTicket.promisedDate,
            notes: existingTicket.notes.includes(transferNote)
              ? existingTicket.notes
              : existingTicket.notes
              ? `${existingTicket.notes} | ${transferNote}`
              : transferNote,
            deviceImages: existingTicket.deviceImages || job.deviceImages || [],
            updatedAt: now,
          };
          resultTicket = updated;
          resolvedTicketCode = updated.code;
          nextRepairs = prev.repairs.map((r) =>
            r.id === existingTicket.id ? updated : r
          );
        } else {
          const ensured = ensureCustomerInState(
            prev.customers,
            job.customerId,
            job.customerName || `Khách kèo ${job.code}`,
            job.customerPhone || '0',
            { address: job.customerAddress }
          );
          nextCustomers = ensured.customers;
          resolvedTicketCode = generateTicketCode('SC');
          const created: RepairTicket = {
            id: generateId('rep'),
            code: resolvedTicketCode,
            customerId: ensured.customer.id,
            customerName: ensured.customer.name,
            customerPhone: ensured.customer.phone,
            deviceName: job.deviceName,
            color: 'Đen',
            issue: job.issue || job.title,
            imeiOrSn: 'Nhận về tiệm',
            technician: job.claimedBy || activeActor,
            step: 1,
            outcome: 'active',
            quotedPrice: job.rewardAmount || 0,
            paidAmount: 0,
            partsUsed: [],
            qcChecklist: {},
            warrantyMonths: 1,
            promisedDate: job.scheduledAt,
            cskhCalled: Boolean(job.calledCustomerAt),
            notes: transferNote,
            deviceImages: job.deviceImages || [],
            serviceType: 'onsite',
            repairMode: 'workflow',
            transferredToWorkflowAt: now,
            customerAddress: job.customerAddress,
            mapUrl: job.mapUrl,
            linkedJobId: job.id,
            linkedJobCode: job.code,
            createdAt: now,
            updatedAt: now,
          };
          resultTicket = created;
          nextRepairs = [created, ...prev.repairs];
        }

        const actorStaff = prev.staff.find((s) => s.name === activeActor);
        const updatedMessages: TeamChatMessage[] = prev.chatMessages.map((m) =>
          m.id === messageId && m.job
            ? {
                ...m,
                job: {
                  ...m.job,
                  linkedTicketCode: resolvedTicketCode,
                  receivedToShopAt: m.job.receivedToShopAt || now,
                },
              }
            : m
        );

        const systemNotice: TeamChatMessage = {
          id: generateId('msg'),
          senderName: activeActor,
          senderRole: actorStaff?.role || 'Kỹ thuật viên',
          type: 'system',
          content: `📦 Đã nhận máy ${job.deviceName} (${job.code}) từ khách tận nơi về tiệm và chuyển thẳng sang Quy trình sửa chữa (Mã phiếu: ${resolvedTicketCode}).`,
          createdAt: now,
        };
        const nextMessages = [...updatedMessages, systemNotice];
        nextCustomers = recomputeCustomerTiers(
          nextCustomers,
          nextRepairs,
          prev.orders,
          nextMessages
        );

        const nextState: ErpState = {
          ...prev,
          customers: nextCustomers,
          repairs: nextRepairs,
          chatMessages: nextMessages,
          logs: appendLog(
            prev,
            'Kênh Chat & Nhận Kèo',
            'Nhận máy tận nơi về tiệm',
            `${job.code} → Quy trình sửa chữa (${resolvedTicketCode})`
          ),
        };
        nextSnapshot = nextState;
        return nextState;
      });

      if (resultTicket && nextSnapshot) {
        notify(
          `Đã nhận máy kèo ${jobCode} về tiệm & chuyển sang Quy trình sửa chữa (${(resultTicket as RepairTicket).code})`
        );
        const meta = buildRepairRealtimeDetail(
          resultTicket,
          `📦 NHẬN MÁY TẬN NƠI VỀ TIỆM (${jobCode})`,
          activeActor
        );
        triggerRealtimeTelegramPush(nextSnapshot, meta.headline, meta.details);
      }
      return resultTicket;
    },
    [activeActor, appendLog, notify, triggerRealtimeTelegramPush]
  );

  const claimChatJob = useCallback(
    (messageId: string, targetStaffName?: string): boolean => {
      let claimed = false;
      let queued = false;
      let blockReason: 'not_checked_in' | 'already_checked_out' | null = null;
      let nextSnapshot: ErpState | null = null;
      let realtimeMeta: { headline: string; details: string[] } | null = null;
      const targetName = (targetStaffName || activeActor).trim();
      const isDelegated = Boolean(targetStaffName && targetStaffName.trim() !== activeActor);

      setState((prev) => {
        const targetMsg = prev.chatMessages.find((m) => m.id === messageId && m.job);
        if (!targetMsg || !targetMsg.job) return prev;
        const job = targetMsg.job;
        const isExpired =
          job.status === 'claimed' &&
          job.deadlineAt &&
          Date.now() > new Date(job.deadlineAt).getTime();

        if (job.status !== 'open' && job.status !== 'expired' && !isExpired) {
          return prev;
        }

        if (prev.settings.requireCheckInForJobs !== false) {
          const todayKey = getLocalTodayKey();
          const todayAttendance = (prev.attendanceRecords || []).find(
            (a) => a.date === todayKey && a.staffName === targetName
          );
          if (!todayAttendance || !todayAttendance.checkInAt) {
            blockReason = 'not_checked_in';
            return prev;
          }
          if (todayAttendance.status === 'checked_out') {
            blockReason = 'already_checked_out';
            return prev;
          }
        }

        // Check if target staff already has 1 active claimed job -> queue instead
        const hasActiveJob = prev.chatMessages.some(
          (m) =>
            m.id !== messageId &&
            m.type === 'job' &&
            m.job?.status === 'claimed' &&
            m.job.claimedBy === targetName
        );

        const nowMs = Date.now();
        const now = new Date(nowMs).toISOString();
        const targetStaff = prev.staff.find((s) => s.name === targetName);
        const actorStaff = prev.staff.find((s) => s.name === activeActor);

        if (hasActiveJob) {
          queued = true;
          const queuedJob: ServiceJobData = {
            ...job,
            status: 'open',
            queuedFor: targetName,
            queuedBy: activeActor,
            queuedAt: now,
          };
          const nextMessages = prev.chatMessages.map((m) =>
            m.id === messageId && m.job ? { ...m, job: queuedJob } : m
          );
          const systemNotice: TeamChatMessage = {
            id: generateId('msg'),
            senderName: activeActor,
            senderRole: actorStaff?.role || 'Kỹ thuật viên',
            type: 'system',
            content: isDelegated
              ? `⏳ ${activeActor} đã nhận chờ kèo ${job.code} giúp ${targetName} (đang giữ 1 kèo). Sẽ tự động kích hoạt ngay khi xong kèo hiện tại.`
              : `⏳ ${targetName} đang giữ 1 kèo nên đã nhận chờ kèo ${job.code}. Sẽ tự động kích hoạt ngay khi xong kèo hiện tại.`,
            createdAt: now,
          };
          const nextState: ErpState = {
            ...prev,
            chatMessages: [...nextMessages, systemNotice],
            logs: appendLog(
              prev,
              'Kênh Chat & Nhận Kèo',
              'Nhận chờ kèo',
              `${job.code} xếp hàng chờ cho ${targetName}${isDelegated ? ` (bởi ${activeActor})` : ''}`
            ),
          };
          nextSnapshot = nextState;
          return nextState;
        }

        claimed = true;
        const limitMin = Math.max(5, prev.settings.jobTimeLimitMinutes ?? 60);
        const deadlineAt = new Date(nowMs + limitMin * 60 * 1000).toISOString();
        const loc: JobLocationType = job.locationType || 'shop';
        const resolvedFixed =
          job.fixedCommission !== undefined
            ? job.fixedCommission
            : computeDefaultFixedCommission(
                loc,
                job.rewardAmount,
                prev.settings,
                targetStaff
              );

        const updatedJob: ServiceJobData = {
          ...job,
          status: 'claimed',
          fixedCommission: resolvedFixed,
          claimedBy: targetName,
          claimedAt: now,
          deadlineAt,
          queuedFor: undefined,
          queuedBy: undefined,
          queuedAt: undefined,
        };

        const nextMessages: TeamChatMessage[] = prev.chatMessages.map((m) =>
          m.id === messageId && m.job
            ? {
                ...m,
                job: updatedJob,
              }
            : m
        );

        const nextWorkStatus: StaffWorkStatus =
          loc === 'onsite' ? 'onsite_job' : 'shop_job';

        const nextStaff = prev.staff.map((s) =>
          s.name === targetName
            ? {
                ...s,
                workStatus: nextWorkStatus,
                workStatusNote: `${job.code}: ${job.title}`,
                workStatusUpdatedAt: now,
                idleSince: undefined,
              }
            : s
        );

        const systemNotice: TeamChatMessage = {
          id: generateId('msg'),
          senderName: activeActor,
          senderRole: actorStaff?.role || 'Kỹ thuật viên',
          type: 'system',
          content: isDelegated
            ? `${activeActor} đã nhận giúp kèo ${job.code} cho ${targetName} (${
                loc === 'onsite' ? 'Kèo ngoài' : 'Tại tiệm'
              } — ${job.title}). Thời hạn hoàn thành: ${limitMin} phút.`
            : `${targetName} đã nhận kèo ${job.code} (${
                loc === 'onsite' ? 'Kèo ngoài' : 'Tại tiệm'
              } — ${job.title}). Thời hạn hoàn thành: ${limitMin} phút.`,
          createdAt: now,
        };

        const nextRepairs = job.linkedTicketCode
          ? prev.repairs.map((r) =>
              r.code.toLowerCase() === job.linkedTicketCode!.toLowerCase()
                ? { ...r, technician: targetName, updatedAt: now }
                : r
            )
          : prev.repairs;

        const nextState: ErpState = {
          ...prev,
          staff: nextStaff,
          repairs: nextRepairs,
          chatMessages: [...nextMessages, systemNotice],
          logs: appendLog(
            prev,
            'Kênh Chat & Nhận Kèo',
            `Nhận kèo (${limitMin}p)`,
            `${targetName} nhận ${job.code} - hạn ${new Date(deadlineAt).toLocaleTimeString('vi-VN')}`
          ),
        };
        realtimeMeta = buildJobLifecycleRealtimeDetail(
          updatedJob,
          targetName,
          'claimed',
          prev.settings,
          targetStaff || actorStaff
        );
        nextSnapshot = nextState;
        return nextState;
      });
      if (queued) {
        notify(`Đã xếp kèo vào hàng chờ cho ${targetName} (sẽ tự động nhận khi xong kèo hiện tại)!`, 'info');
      } else if (claimed) {
        notify(`Đã nhận kèo thành công cho ${targetName}! Đồng hồ đếm ngược đã bắt đầu.`);
        if (nextSnapshot && realtimeMeta) {
          const meta: { headline: string; details: string[] } = realtimeMeta;
          triggerRealtimeTelegramPush(nextSnapshot, meta.headline, meta.details);
        }
      } else if (blockReason === 'not_checked_in') {
        notify(`${targetName} cần "Chấm công đầu ngày" mới được nhận kèo!`, 'error');
      } else if (blockReason === 'already_checked_out') {
        notify(`${targetName} đã chấm công cuối ngày hôm nay.`, 'error');
      } else {
        notify('Kèo này đã có nhân viên khác nhận hoặc đã hoàn thành', 'error');
      }
      return claimed || queued;
    },
    [activeActor, appendLog, notify, triggerRealtimeTelegramPush]
  );

  const cancelQueuedJob = useCallback(
    (messageId: string) => {
      setState((prev) => {
        const targetMsg = prev.chatMessages.find((m) => m.id === messageId && m.job);
        if (!targetMsg || !targetMsg.job || !targetMsg.job.queuedFor) return prev;
        const job = targetMsg.job;
        const prevQueued = job.queuedFor;
        const now = new Date().toISOString();
        const nextMessages = prev.chatMessages.map((m) =>
          m.id === messageId && m.job
            ? {
                ...m,
                job: {
                  ...m.job,
                  queuedFor: undefined,
                  queuedBy: undefined,
                  queuedAt: undefined,
                },
              }
            : m
        );
        return {
          ...prev,
          chatMessages: nextMessages,
          logs: appendLog(
            prev,
            'Kênh Chat & Nhận Kèo',
            'Huỷ nhận chờ',
            `${job.code} (trước đó chờ cho ${prevQueued}) bởi ${activeActor}`
          ),
        };
      });
      notify('Đã huỷ trạng thái nhận chờ cho kèo', 'info');
    },
    [activeActor, appendLog, notify]
  );

  const departJobNow = useCallback(
    (messageId: string) => {
      let departedCode = '';
      setState((prev) => {
        const targetMsg = prev.chatMessages.find((m) => m.id === messageId && m.job);
        if (!targetMsg || !targetMsg.job) return prev;
        const job = targetMsg.job;
        departedCode = job.code;
        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        const limitMin = Math.max(5, prev.settings.jobTimeLimitMinutes ?? 60);
        const deadlineAt = new Date(nowMs + limitMin * 60 * 1000).toISOString();
        const actorStaff = prev.staff.find((s) => s.name === activeActor);

        const nextMessages = prev.chatMessages.map((m) =>
          m.id === messageId && m.job
            ? {
                ...m,
                job: {
                  ...m.job,
                  departedAt: nowIso,
                  deadlineAt,
                },
              }
            : m
        );

        const systemNotice: TeamChatMessage = {
          id: generateId('msg'),
          senderName: activeActor,
          senderRole: actorStaff?.role || 'Kỹ thuật viên',
          type: 'system',
          content: `🚀 ${activeActor} đã bấm ĐI NGAY (xuất phát trước giờ hẹn) cho kèo ${job.code}. Bắt đầu tính giới hạn ${limitMin} phút.`,
          createdAt: nowIso,
        };

        return {
          ...prev,
          chatMessages: [...nextMessages, systemNotice],
          logs: appendLog(
            prev,
            'Kênh Chat & Nhận Kèo',
            'Đi ngay trước giờ hẹn',
            `${activeActor} xuất phát ngay kèo ${job.code}`
          ),
        };
      });
      if (departedCode) {
        notify(`Đã ghi nhận ĐI NGAY cho kèo ${departedCode}!`);
      }
    },
    [activeActor, appendLog, notify]
  );

  const completeChatJob = useCallback(
    (messageId: string) => {
      let nextSnapshot: ErpState | null = null;
      let realtimeMeta: { headline: string; details: string[] } | null = null;
      setState((prev) => {
        const targetMsg = prev.chatMessages.find((m) => m.id === messageId && m.job);
        if (!targetMsg || !targetMsg.job) return prev;
        const job = targetMsg.job;
        const now = new Date().toISOString();
        const actorStaff = prev.staff.find((s) => s.name === activeActor);

        const completedJob: ServiceJobData = {
          ...job,
          status: 'completed',
          completedAt: now,
        };

        const nextMessages = prev.chatMessages.map((m) =>
          m.id === messageId && m.job
            ? {
                ...m,
                job: completedJob,
              }
            : m
        );

        const holderName = job.claimedBy || activeActor;
        const holderStaff = prev.staff.find((s) => s.name === holderName);
        const stillHasOtherActiveJob = nextMessages.some(
          (m) =>
            m.type === 'job' &&
            m.job?.status === 'claimed' &&
            m.job.claimedBy === holderName
        );

        // Auto-activate queued job for holderName if no other active job remains
        const queuedMsg = !stillHasOtherActiveJob
          ? nextMessages.find(
              (m) =>
                m.type === 'job' &&
                m.job?.status === 'open' &&
                m.job.queuedFor === holderName
            )
          : undefined;

        let finalMessages = nextMessages;
        let nextStaff = prev.staff;
        const extraNotices: TeamChatMessage[] = [];

        if (queuedMsg && queuedMsg.job) {
          const qJob = queuedMsg.job;
          const limitMin = Math.max(5, prev.settings.jobTimeLimitMinutes ?? 60);
          const qDeadline = new Date(Date.now() + limitMin * 60 * 1000).toISOString();
          const qLoc: JobLocationType = qJob.locationType || 'shop';
          const qFixed =
            qJob.fixedCommission !== undefined
              ? qJob.fixedCommission
              : computeDefaultFixedCommission(qLoc, qJob.rewardAmount, prev.settings, holderStaff);

          finalMessages = nextMessages.map((m) =>
            m.id === queuedMsg.id && m.job
              ? {
                  ...m,
                  job: {
                    ...m.job,
                    status: 'claimed' as const,
                    fixedCommission: qFixed,
                    claimedBy: holderName,
                    claimedAt: now,
                    deadlineAt: qDeadline,
                    queuedFor: undefined,
                    queuedBy: undefined,
                    queuedAt: undefined,
                  },
                }
              : m
          );
          nextStaff = prev.staff.map((s) =>
            s.name === holderName
              ? {
                  ...s,
                  workStatus: qLoc === 'onsite' ? ('onsite_job' as const) : ('shop_job' as const),
                  workStatusNote: `${qJob.code}: ${qJob.title} (tự kích hoạt từ hàng chờ)`,
                  workStatusUpdatedAt: now,
                  idleSince: undefined,
                }
              : s
          );
          extraNotices.push({
            id: generateId('msg'),
            senderName: 'Điều phối tự động',
            senderRole: 'Quản trị hệ thống',
            type: 'system',
            content: `⚡ Kèo nhận chờ ${qJob.code} (${qJob.title}) đã tự động kích hoạt cho ${holderName} (giới hạn ${limitMin} phút).`,
            createdAt: now,
          });
        } else {
          nextStaff = prev.staff.map((s) =>
            s.name === holderName && !stillHasOtherActiveJob
              ? {
                  ...s,
                  workStatus: 'idle' as const,
                  workStatusNote: `Vừa hoàn thành ${job.code}`,
                  workStatusUpdatedAt: now,
                  idleSince: now,
                }
              : s
          );
        }

        const systemNotice: TeamChatMessage = {
          id: generateId('msg'),
          senderName: activeActor,
          senderRole: actorStaff?.role || 'Kỹ thuật viên',
          type: 'system',
          content: `${activeActor} đã hoàn thành kèo ${job.code} (${job.title}).`,
          createdAt: now,
        };

        const nextState: ErpState = {
          ...prev,
          staff: nextStaff,
          chatMessages: [...finalMessages, systemNotice, ...extraNotices],
          logs: appendLog(
            prev,
            'Kênh Chat & Nhận Kèo',
            'Hoàn thành kèo',
            `${job.code} hoàn tất bởi ${activeActor}`
          ),
        };
        realtimeMeta = buildJobLifecycleRealtimeDetail(
          completedJob,
          holderName,
          'completed',
          prev.settings,
          holderStaff || actorStaff
        );
        nextSnapshot = nextState;
        return nextState;
      });
      notify('Đã xác nhận hoàn thành kèo dịch vụ');
      if (nextSnapshot && realtimeMeta) {
        const meta: { headline: string; details: string[] } = realtimeMeta;
        triggerRealtimeTelegramPush(nextSnapshot, meta.headline, meta.details);
      }
    },
    [activeActor, appendLog, notify, triggerRealtimeTelegramPush]
  );

  const releaseOrReopenChatJob = useCallback(
    (messageId: string, reason?: string) => {
      let nextSnapshot: ErpState | null = null;
      let reopenedCode = '';
      setState((prev) => {
        const targetMsg = prev.chatMessages.find((m) => m.id === messageId && m.job);
        if (!targetMsg || !targetMsg.job) return prev;
        const job = targetMsg.job;
        reopenedCode = job.code;
        const prevHolder = job.claimedBy;
        const now = new Date().toISOString();
        const wasExpired =
          job.status === 'expired' ||
          (job.status === 'claimed' &&
            job.deadlineAt &&
            Date.now() > new Date(job.deadlineAt).getTime());

        const nextMessages = prev.chatMessages.map((m) =>
          m.id === messageId && m.job
            ? {
                ...m,
                job: {
                  ...m.job,
                  status: 'open' as const,
                  claimedBy: undefined,
                  claimedAt: undefined,
                  deadlineAt: undefined,
                  expiredCount: wasExpired
                    ? (m.job.expiredCount || 0) + 1
                    : m.job.expiredCount,
                },
              }
            : m
        );

        const stillHasOtherActiveJob = prevHolder
          ? nextMessages.some(
              (m) =>
                m.type === 'job' &&
                m.job?.status === 'claimed' &&
                m.job.claimedBy === prevHolder
            )
          : false;

        const nextStaff = prevHolder
          ? prev.staff.map((s) =>
              s.name === prevHolder && !stillHasOtherActiveJob
                ? {
                    ...s,
                    workStatus: 'idle' as const,
                    workStatusNote: `Đã trả kèo ${job.code} về kênh chat`,
                    workStatusUpdatedAt: now,
                    idleSince: now,
                  }
                : s
            )
          : prev.staff;

        const systemNotice: TeamChatMessage = {
          id: generateId('msg'),
          senderName: activeActor,
          senderRole: 'Quản trị hệ thống',
          type: 'system',
          content: reason
            ? `Kèo ${job.code} đã được mở lại lên kênh chat (${reason}).`
            : `Kèo ${job.code} đã được mở lại — nhân viên khác có thể bấm nhận kèo.`,
          createdAt: now,
        };

        const nextState: ErpState = {
          ...prev,
          staff: nextStaff,
          chatMessages: [...nextMessages, systemNotice],
          logs: appendLog(
            prev,
            'Kênh Chat & Nhận Kèo',
            'Mở lại / Thu hồi kèo',
            `${job.code} mở lại bởi ${activeActor}`
          ),
        };
        nextSnapshot = nextState;
        return nextState;
      });
      notify('Đã mở lại kèo lên kênh chat để nhân viên khác nhận', 'info');
      if (nextSnapshot && reopenedCode) {
        triggerRealtimeTelegramPush(
          nextSnapshot,
          `Mở lại kèo ${reopenedCode}${reason ? ` (${reason})` : ''}`
        );
      }
    },
    [activeActor, appendLog, notify, triggerRealtimeTelegramPush]
  );

  const extendChatJobDeadline = useCallback(
    (messageId: string, extraMinutes = 30) => {
      setState((prev) => {
        const targetMsg = prev.chatMessages.find((m) => m.id === messageId && m.job);
        if (!targetMsg || !targetMsg.job) return prev;
        const baseTime = Math.max(
          Date.now(),
          targetMsg.job.deadlineAt ? new Date(targetMsg.job.deadlineAt).getTime() : Date.now()
        );
        const nextDeadline = new Date(baseTime + extraMinutes * 60 * 1000).toISOString();
        return {
          ...prev,
          chatMessages: prev.chatMessages.map((m) =>
            m.id === messageId && m.job
              ? {
                  ...m,
                  job: {
                    ...m.job,
                    status: 'claimed',
                    deadlineAt: nextDeadline,
                  },
                }
              : m
          ),
          logs: appendLog(
            prev,
            'Quản lý nhân viên',
            'Gia hạn kèo',
            `${targetMsg.job.code} gia hạn thêm +${extraMinutes} phút`
          ),
        };
      });
      notify(`Đã gia hạn thêm ${extraMinutes} phút cho kèo`);
    },
    [appendLog, notify]
  );

  const updateJobCommission = useCallback(
    (
      messageId: string,
      manualCommission: number | undefined,
      commissionNote?: string
    ) => {
      setState((prev) => {
        const targetMsg = prev.chatMessages.find((m) => m.id === messageId && m.job);
        if (!targetMsg || !targetMsg.job) return prev;
        const job = targetMsg.job;
        return {
          ...prev,
          chatMessages: prev.chatMessages.map((m) =>
            m.id === messageId && m.job
              ? {
                  ...m,
                  job: {
                    ...m.job,
                    manualCommission:
                      manualCommission !== undefined
                        ? Math.max(0, Math.round(manualCommission))
                        : undefined,
                    commissionNote:
                      commissionNote !== undefined
                        ? commissionNote
                        : m.job.commissionNote,
                  },
                }
              : m
          ),
          logs: appendLog(
            prev,
            'Hoa hồng nhân viên',
            manualCommission !== undefined ? 'Sửa tay hoa hồng kèo' : 'Khôi phục hoa hồng cố định',
            `${job.code}: ${
              manualCommission !== undefined
                ? `${Math.max(0, Math.round(manualCommission)).toLocaleString('vi-VN')}đ (nhập tay)`
                : 'Áp dụng lại mức cố định'
            }`
          ),
        };
      });
      notify(
        manualCommission !== undefined
          ? 'Đã lưu mức hoa hồng nhập tay cho kèo'
          : 'Đã khôi phục hoa hồng theo mức cố định'
      );
    },
    [appendLog, notify]
  );

  // --- Staff Attendance & Working Hours (Chấm công) ---
  const checkInStaffAttendance = useCallback(
    (staffNameOverride?: string, note?: string): AttendanceRecord | null => {
      const targetName = (staffNameOverride || activeActor).trim();
      if (!targetName) return null;
      let createdOrUpdated: AttendanceRecord | null = null;
      let alreadyWorking = false;

      setState((prev) => {
        const todayKey = getLocalTodayKey();
        const nowDate = new Date();
        const nowIso = nowDate.toISOString();
        const nowMin = nowDate.getHours() * 60 + nowDate.getMinutes();
        const shiftStart = prev.settings.workShiftStart || '08:00';
        const shiftEnd = prev.settings.workShiftEnd || '17:30';
        const shiftStartMin = parseHmToMinutes(shiftStart, 480);
        const lateMinutes = Math.max(0, nowMin - shiftStartMin);
        const staffMember = prev.staff.find((s) => s.name === targetName);
        const existing = (prev.attendanceRecords || []).find(
          (a) => a.date === todayKey && a.staffName === targetName
        );

        if (existing && existing.status === 'working' && existing.checkInAt) {
          alreadyWorking = true;
          createdOrUpdated = existing;
          return prev;
        }

        const nextRecord: AttendanceRecord = existing
          ? {
              ...existing,
              checkOutAt: undefined,
              status: 'working',
              workMinutes: 0,
              overtimeMinutes: 0,
              note: note !== undefined ? note : existing.note,
            }
          : {
              id: generateId('att'),
              staffId: staffMember?.id || targetName,
              staffName: targetName,
              staffRole: staffMember?.role || 'Kỹ thuật viên',
              date: todayKey,
              checkInAt: nowIso,
              lateMinutes,
              overtimeMinutes: 0,
              workMinutes: 0,
              jobsCompletedCount: 0,
              shopJobsCount: 0,
              onsiteJobsCount: 0,
              commissionTotal: 0,
              status: 'working',
              note: note?.trim() || undefined,
              eodTelegramSent: false,
            };

        createdOrUpdated = nextRecord;
        const nextRecords = existing
          ? (prev.attendanceRecords || []).map((a) =>
              a.id === existing.id ? nextRecord : a
            )
          : [nextRecord, ...(prev.attendanceRecords || [])];

        const nextStaff = prev.staff.map((s) =>
          s.name === targetName
            ? {
                ...s,
                workStatus:
                  s.workStatus === 'shop_job' || s.workStatus === 'onsite_job'
                    ? s.workStatus
                    : ('idle' as const),
                idleSince:
                  s.workStatus === 'shop_job' || s.workStatus === 'onsite_job'
                    ? s.idleSince
                    : s.idleSince || nowIso,
                workStatusUpdatedAt: nowIso,
              }
            : s
        );

        return {
          ...prev,
          staff: nextStaff,
          attendanceRecords: nextRecords,
          logs: appendLog(
            prev,
            'Chấm công & Giờ làm',
            'Chấm công đầu ngày',
            `${targetName} vào ca lúc ${nowDate.toLocaleTimeString('vi-VN', {
              hour: '2-digit',
              minute: '2-digit',
            })}${lateMinutes > 0 ? ` (trễ ${lateMinutes} phút)` : ' (đúng giờ)'}`
          ),
        };
      });

      if (alreadyWorking) {
        notify(`${targetName} đã chấm công vào ca hôm nay rồi`, 'info');
      } else if (createdOrUpdated) {
        const rec = createdOrUpdated as AttendanceRecord;
        notify(
          (rec.lateMinutes || 0) > 0
            ? `Đã chấm công vào ca cho ${targetName} (đi trễ ${rec.lateMinutes || 0} phút)`
            : `Đã chấm công đầu ngày cho ${targetName} — sẵn sàng nhận kèo!`
        );
      }
      return createdOrUpdated;
    },
    [activeActor, appendLog, notify]
  );

  const checkOutStaffAttendance = useCallback(
    async (
      staffNameOverride?: string,
      note?: string
    ): Promise<AttendanceRecord | null> => {
      const targetName = (staffNameOverride || activeActor).trim();
      if (!targetName) return null;

      let finalizedRecord: AttendanceRecord | null = null;
      let nextSnapshot: ErpState | null = null;

      setState((prev) => {
        const todayKey = getLocalTodayKey();
        const nowDate = new Date();
        const nowMs = nowDate.getTime();
        const nowIso = nowDate.toISOString();
        const nowMin = nowDate.getHours() * 60 + nowDate.getMinutes();
        const shiftStart = prev.settings.workShiftStart || '08:00';
        const shiftEnd = prev.settings.workShiftEnd || '17:30';
        const shiftStartMin = parseHmToMinutes(shiftStart, 480);
        const shiftEndMin = parseHmToMinutes(shiftEnd, 17 * 60 + 30);

        const staffMember = prev.staff.find((s) => s.name === targetName);
        const existing = (prev.attendanceRecords || []).find(
          (a) => a.date === todayKey && a.staffName === targetName
        );

        const defaultCheckInIso = `${todayKey}T${shiftStart}:00`;
        const checkInIso = existing?.checkInAt || defaultCheckInIso;
        const checkInDate = new Date(checkInIso);
        const checkInMs = Number.isNaN(checkInDate.getTime())
          ? nowMs
          : checkInDate.getTime();
        const workMinutes = Math.max(0, Math.round((nowMs - checkInMs) / 60000));
        const overtimeMinutes = Math.max(0, nowMin - shiftEndMin);
        const lateMinutes =
          existing?.lateMinutes ??
          Math.max(
            0,
            checkInDate.getHours() * 60 + checkInDate.getMinutes() - shiftStartMin
          );

        const todayCompletedJobs = prev.chatMessages
          .filter(
            (m) =>
              m.type === 'job' &&
              m.job?.status === 'completed' &&
              m.job.claimedBy === targetName &&
              m.job.completedAt &&
              getLocalTodayKey(new Date(m.job.completedAt)) === todayKey
          )
          .map((m) => m.job!);

        const totalCommission = todayCompletedJobs.reduce(
          (sum, j) => sum + (j.manualCommission ?? j.fixedCommission ?? 0),
          0
        );

        const todayRepairs = prev.repairs.filter(
          (r) =>
            r.technician === targetName &&
            r.outcome === 'completed' &&
            getLocalTodayKey(new Date(r.updatedAt)) === todayKey
        ).length;

        const shopJobsCount = todayCompletedJobs.filter(
          (j) => (j.locationType || 'shop') === 'shop'
        ).length;
        const onsiteJobsCount = todayCompletedJobs.filter(
          (j) => j.locationType === 'onsite'
        ).length;

        const nextRecord: AttendanceRecord = {
          id: existing?.id || generateId('att'),
          staffId: existing?.staffId || staffMember?.id || targetName,
          staffName: targetName,
          staffRole: existing?.staffRole || staffMember?.role || 'Kỹ thuật viên',
          date: todayKey,
          checkInAt: checkInIso,
          checkOutAt: nowIso,
          lateMinutes,
          overtimeMinutes,
          workMinutes,
          jobsCompletedCount: todayCompletedJobs.length,
          shopJobsCount,
          onsiteJobsCount,
          commissionTotal: totalCommission,
          status: 'checked_out',
          note: note !== undefined ? note.trim() || undefined : existing?.note,
          eodTelegramSent: true,
        };
        finalizedRecord = nextRecord;

        const nextRecords = existing
          ? (prev.attendanceRecords || []).map((a) =>
              a.id === existing.id ? nextRecord : a
            )
          : [nextRecord, ...(prev.attendanceRecords || [])];

        const nextState: ErpState = {
          ...prev,
          attendanceRecords: nextRecords,
          logs: appendLog(
            prev,
            'Chấm công & Giờ làm',
            'Chấm công cuối ngày',
            `${targetName}: làm ${(workMinutes / 60).toFixed(1)}h · ${todayCompletedJobs.length} kèo · HH ${totalCommission.toLocaleString('vi-VN')}đ`
          ),
        };
        nextSnapshot = nextState;
        return nextState;
      });

      if (finalizedRecord && nextSnapshot) {
        const rec = finalizedRecord as AttendanceRecord;
        const reportText = buildAttendanceEodTelegramReport(nextSnapshot, rec);
        const sent = await sendTelegramReport({
          type: 'daily',
          title: `Tổng kết chấm công cuối ngày — ${rec.staffName}`,
          text: reportText,
          silent: true,
        });
        notify(
          sent
            ? `Đã chốt công cuối ngày (${((rec.workMinutes || 0) / 60).toFixed(1)} giờ) & gửi báo cáo về Telegram Sếp!`
            : `Đã chốt công cuối ngày cho ${rec.staffName} (${((rec.workMinutes || 0) / 60).toFixed(1)} giờ)`
        );
      }

      return finalizedRecord;
    },
    [activeActor, appendLog, notify, sendTelegramReport]
  );

  const updateAttendanceRecord = useCallback(
    (id: string, patch: Partial<AttendanceRecord>) => {
      setState((prev) => ({
        ...prev,
        attendanceRecords: (prev.attendanceRecords || []).map((a) =>
          a.id === id ? { ...a, ...patch } : a
        ),
        logs: appendLog(
          prev,
          'Chấm công & Giờ làm',
          'Điều chỉnh bảng công',
          `Cập nhật bản ghi chấm công ${id}`
        ),
      }));
      notify('Đã cập nhật dữ liệu chấm công');
    },
    [appendLog, notify]
  );

  const updateSettings = useCallback(
    (patch: Partial<StoreSettings>) => {
      setState((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...patch },
        logs: appendLog(prev, 'Hệ thống', 'Cập nhật cấu hình', 'Cập nhật thông số cửa hàng / danh mục'),
      }));
      notify('Đã lưu cài đặt hệ thống');
    },
    [appendLog, notify]
  );

  const saveBackupToServer = useCallback(
    async (label = 'manual', silent = false): Promise<boolean> => {
      try {
        const res = await authFetch('/api/backup/save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ data: state, label }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          file?: { name: string; updatedAt: string };
        };
        if (!res.ok || !data.ok || !data.file) {
          if (!silent) {
            notify(data.error || 'Không thể lưu bản sao lưu lên máy chủ', 'error');
          }
          return false;
        }
        setState((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            lastServerBackupAt: data.file!.updatedAt,
            lastServerBackupFile: data.file!.name,
          },
          logs: appendLog(
            prev,
            'Sao lưu hệ thống',
            'Sao lưu lên Máy chủ',
            `Tệp: ${data.file!.name}`
          ),
        }));
        if (!silent) {
          notify(`Đã sao lưu lên Máy chủ: ${data.file.name}`);
        }
        return true;
      } catch {
        if (!silent) {
          notify('Không kết nối được máy chủ sao lưu', 'error');
        }
        return false;
      }
    },
    [appendLog, notify, state]
  );

  const saveBackupToDrive = useCallback(
    async (label = 'manual', silent = false): Promise<boolean> => {
      const appsScriptConfig = {
        url: state.settings.googleDriveAppsScriptUrl,
        apiKey: state.settings.googleDriveAppsScriptApiKey,
      };
      const useAppsScript = hasAppsScriptDriveConfig(appsScriptConfig);
      const token = useAppsScript ? null : getDriveAccessToken();
      if (!useAppsScript && !token) {
        if (!silent) {
          notify(
            'Hãy kết nối Apps Script hoặc đăng nhập Google Drive trước khi sao lưu',
            'error'
          );
        }
        return false;
      }
      try {
        const now = new Date();
        const pad = (n: number) => String(n).padStart(2, '0');
        const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
          now.getHours()
        )}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
        const cleanLabel = label.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 20);
        const filename = cleanLabel
          ? `2kcom-backup-${stamp}-${cleanLabel}.json`
          : `2kcom-backup-${stamp}.json`;

        const content = JSON.stringify(state, null, 2);
        let uploaded: { name: string; modifiedTime: string };
        if (useAppsScript) {
          uploaded = await uploadAppsScriptBackup(appsScriptConfig, filename, content);
        } else if (token) {
          uploaded = await uploadNewDriveBackup(token, filename, content);
        } else {
          throw new Error('Không có quyền kết nối Google Drive.');
        }

        setState((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            lastDriveBackupAt: uploaded.modifiedTime || now.toISOString(),
            lastDriveBackupFileName: uploaded.name,
          },
          logs: appendLog(
            prev,
            'Sao lưu hệ thống',
            'Sao lưu lên Google Drive',
            `Tệp Drive: ${uploaded.name}`
          ),
        }));
        if (!silent) {
          notify(`Đã sao lưu lên Google Drive: ${uploaded.name}`);
        }
        return true;
      } catch (err) {
        if (!silent) {
          notify(
            err instanceof Error ? err.message : 'Sao lưu Google Drive thất bại',
            'error'
          );
        }
        return false;
      }
    },
    [appendLog, notify, state]
  );

  // Automatic Scheduled Backup Effect
  useEffect(() => {
    if (!state.settings.backupScheduleEnabled) return;

    const checkAndRunSchedule = () => {
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const freq = state.settings.backupFrequency || 'daily';
      const dest = state.settings.backupDestination || 'both';
      let dueSlot = '';

      if (freq === 'daily') {
        const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
        const currentHm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
        const targetHm = state.settings.backupTime || '22:00';
        if (currentHm >= targetHm) {
          dueSlot = `daily:${today}:${targetHm}`;
        }
      } else {
        const hours = Math.max(1, state.settings.backupIntervalHours || 6);
        const bucket = Math.floor(now.getTime() / (hours * 3600 * 1000));
        dueSlot = `hourly:${hours}:${bucket}`;
      }

      if (!dueSlot || state.settings.lastScheduledSlot === dueSlot) {
        return;
      }

      setState((prev) => ({
        ...prev,
        settings: { ...prev.settings, lastScheduledSlot: dueSlot },
      }));

      void (async () => {
        if (dest === 'server' || dest === 'both') {
          await saveBackupToServer('auto', true);
        }
        if ((dest === 'drive' || dest === 'both') && getDriveAccessToken()) {
          await saveBackupToDrive('auto', true);
        }
      })();
    };

    checkAndRunSchedule();
    const interval = window.setInterval(checkAndRunSchedule, 30000);
    return () => window.clearInterval(interval);
  }, [
    saveBackupToDrive,
    saveBackupToServer,
    state.settings.backupDestination,
    state.settings.backupFrequency,
    state.settings.backupIntervalHours,
    state.settings.backupScheduleEnabled,
    state.settings.backupTime,
    state.settings.lastScheduledSlot,
  ]);

  // Automatic 15-Minute Idle Job Distribution Effect (pauses during company lunch break)
  useEffect(() => {
    if (state.settings.autoAssignEnabled === false) return;
    const runPass = () => {
      void autoAssignOpenJobs(true);
    };
    const interval = window.setInterval(runPass, 15000);
    return () => window.clearInterval(interval);
  }, [autoAssignOpenJobs, state.settings.autoAssignEnabled]);

  const importFullBackup = useCallback(
    (jsonText: string): boolean => {
      try {
        const parsed = JSON.parse(jsonText) as ErpState;
        if (!parsed || !Array.isArray(parsed.parts) || !Array.isArray(parsed.repairs)) {
          notify('Tệp sao lưu không hợp lệ', 'error');
          return false;
        }
        if (!Array.isArray(parsed.chatMessages)) {
          parsed.chatMessages = [];
        }
        if (!Array.isArray(parsed.attendanceRecords)) {
          parsed.attendanceRecords = [];
        }
        if (!Array.isArray(parsed.logs)) {
          parsed.logs = [];
        }
        parsed.logs.forEach((log) => seenActivityLogIdsRef.current.add(log.id));
        parsed.logs = appendLog(
          parsed,
          'Sao lưu hệ thống',
          'Khôi phục dữ liệu',
          'Khôi phục trạng thái từ tệp JSON'
        );
        setState(parsed);
        notify('Đã khôi phục dữ liệu từ bản sao lưu');
        return true;
      } catch {
        notify('Không thể đọc tệp JSON sao lưu', 'error');
        return false;
      }
    },
    [appendLog, notify]
  );

  const resetDemoData = useCallback(() => {
    const fresh = createSeedState();
    fresh.logs.forEach((log) => seenActivityLogIdsRef.current.add(log.id));
    fresh.logs = appendLog(
      fresh,
      'Hệ thống',
      'Đặt lại dữ liệu mẫu',
      'Khởi tạo lại dữ liệu mẫu mặc định'
    );
    setState(fresh);
    notify('Đã đặt lại dữ liệu mẫu mặc định', 'info');
  }, [appendLog, notify]);

  return (
    <ErpContext.Provider
      value={{
        state,
        activeActor,
        setActiveActor,
        toasts,
        notify,
        dismissToast,
        addPart,
        updatePart,
        deletePart,
        restockPart,
        importPartsBulk,
        addDevice,
        assemblePcFromParts,
        updateDevice,
        deleteDevice,
        reserveDevice,
        sellDevice,
        checkoutPos,
        updateOrderDelivery,
        createRepairTicket,
        updateRepairTicket,
        setRepairWaitingParts,
        transferOnsiteToWorkflow,
        attachPartToRepair,
        attachCustomPartToRepair,
        removePartFromRepair,
        advanceRepairStep,
        completeRepairHandover,
        markRepairReturnedUnrepaired,
        createWarrantyClaimTicket,
        advanceWarrantyStep,
        completeWarrantyHandover,
        addCustomer,
        updateCustomer,
        recordCustomerPayment,
        createSalesQuote,
        addExpense,
        deleteExpense,
        addStaff,
        updateStaff,
        deleteStaff,
        setStaffWorkStatus,
        setStaffIdleMinutes,
        autoAssignOpenJobs,
        sendChatMessage,
        postServiceJobToChat,
        updateChatJobMeta,
        receiveOnsiteJobToWorkflow,
        claimChatJob,
        cancelQueuedJob,
        departJobNow,
        completeChatJob,
        releaseOrReopenChatJob,
        extendChatJobDeadline,
        updateJobCommission,
        checkInStaffAttendance,
        checkOutStaffAttendance,
        updateAttendanceRecord,
        sendTelegramReport,
        updateSettings,
        saveBackupToServer,
        saveBackupToDrive,
        importFullBackup,
        resetDemoData,
      }}
    >
      {children}
    </ErpContext.Provider>
  );
};

export function useErpStore(): ErpContextValue {
  const ctx = useContext(ErpContext);
  if (!ctx) throw new Error('useErpStore must be used inside ErpProvider');
  return ctx;
}
