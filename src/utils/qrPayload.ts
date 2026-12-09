import {
  DeviceItem,
  DeliveryStatus,
  PartItem,
  RepairTicket,
  SalesQuote,
  SalesOrder,
  StoreSettings,
} from '../types/erp';
import { addMonthsIso } from './format';

export interface QrTicketSnapshot {
  code: string;
  cust: string;
  phone: string;
  dev: string;
  color: string;
  sn: string;
  issue: string;
  tech: string;
  step: number;
  outcome: RepairTicket['outcome'];
  isW?: boolean;
  parent?: string;
  wStep?: number;
  wRes?: string;
  waitParts?: boolean;
  waitPartName?: string;
  quote: number;
  paid: number;
  wMonths: number;
  wUntil?: string;
  promised?: string;
  qc: number;
  parts: { name: string; qty: number; icon?: string }[];
  notes: string;
  created: string;
  updated: string;
  store: string;
  hotline: string;
  addr: string;
}

export interface QrOrderDeliverySnapshot {
  kind: 'order';
  code: string;
  orderType: SalesOrder['orderType'];
  cust: string;
  phone: string;
  items: { name: string; sku: string; qty: number; price: number }[];
  total: number;
  paid: number;
  wMonths: number;
  wUntil?: string;
  dType: 'pickup' | 'delivery';
  dStatus?: DeliveryStatus;
  dAddr?: string;
  dMap?: string;
  dStaff?: string;
  dNote?: string;
  dAt?: string;
  created: string;
  store: string;
  hotline: string;
  addr: string;
}

export interface QrInventorySnapshot {
  kind: 'device' | 'part';
  id: string;
  code: string;
  name: string;
  category: string;
  specs: string;
  qty: number;
  unit: string;
  location: string;
  statusLabel: string;
  costPrice: number;
  retailPrice: number;
  wholesalePrice?: number;
  technicianPrice?: number;
  wMonths?: number;
  updatedAt: string;
  store: string;
  hotline: string;
}

export interface QrSalesQuoteSnapshot {
  kind: 'quote';
  code: string;
  customerName: string;
  customerPhone: string;
  items: SalesQuote['items'];
  subtotal: number;
  discount: number;
  taxRatePercent: number;
  taxAmount: number;
  total: number;
  staffName: string;
  note: string;
  createdAt: string;
  validUntil: string;
  store: string;
  hotline: string;
  address: string;
}

export function ticketToSnapshot(
  ticket: RepairTicket,
  settings: StoreSettings
): QrTicketSnapshot {
  const qcPassed = Object.values(ticket.qcChecklist || {}).filter(Boolean).length;
  return {
    code: ticket.code,
    cust: ticket.customerName,
    phone: ticket.customerPhone,
    dev: ticket.deviceName,
    color: ticket.color,
    sn: ticket.imeiOrSn,
    issue: ticket.issue,
    tech: ticket.technician,
    step: ticket.step,
    outcome: ticket.outcome,
    isW: ticket.isWarrantyClaim,
    parent: ticket.parentTicketCode,
    wStep: ticket.warrantyStep,
    wRes: ticket.warrantyResolution,
    waitParts: ticket.waitingForParts,
    waitPartName: ticket.waitingPartName,
    quote: ticket.quotedPrice,
    paid: ticket.paidAmount,
    wMonths: ticket.warrantyMonths,
    wUntil: ticket.warrantyUntil,
    promised: ticket.promisedDate,
    qc: qcPassed,
    parts: ticket.partsUsed.map((p) => ({
      name: p.name,
      qty: p.qty,
      icon: p.icon,
    })),
    notes: ticket.notes,
    created: ticket.createdAt,
    updated: ticket.updatedAt,
    store: settings.storeName,
    hotline: settings.phone,
    addr: settings.address,
  };
}

export function orderToQrSnapshot(
  order: SalesOrder,
  settings: StoreSettings
): QrOrderDeliverySnapshot {
  const wMonths = order.warrantyMonths ?? (order.orderType === 'device' ? 6 : 3);
  const wUntil = wMonths > 0 ? addMonthsIso(order.createdAt, wMonths) : undefined;
  return {
    kind: 'order',
    code: order.code,
    orderType: order.orderType,
    cust: order.customerName,
    phone: order.customerPhone,
    items: order.items.map((i) => ({
      name: i.name,
      sku: i.skuOrImei,
      qty: i.qty,
      price: i.unitPrice,
    })),
    total: order.total,
    paid: order.paidAmount,
    wMonths,
    wUntil,
    dType: order.deliveryType || 'pickup',
    dStatus: order.deliveryStatus,
    dAddr: order.deliveryAddress,
    dMap: order.deliveryMapUrl,
    dStaff: order.deliveryStaffName,
    dNote: order.deliveryNote,
    dAt: order.deliveredAt,
    created: order.createdAt,
    store: settings.storeName,
    hotline: settings.phone,
    addr: settings.address,
  };
}

export function deviceToInventorySnapshot(
  device: DeviceItem,
  settings: StoreSettings
): QrInventorySnapshot {
  const kindLabel =
    device.kind === 'laptop'
      ? 'Laptop'
      : device.kind === 'pc'
      ? 'PC / Máy bộ'
      : device.kind === 'printer'
      ? 'Máy in'
      : 'Camera';
  const statusLabel =
    device.status === 'available'
      ? 'Sẵn sàng bán'
      : device.status === 'reserved'
      ? 'Đã nhận cọc giữ máy'
      : device.status === 'sold'
      ? 'Đã xuất bán'
      : 'Máy lỗi / Thanh lý';
  return {
    kind: 'device',
    id: device.id,
    code: device.imeiOrSerial,
    name: `${device.brand} ${device.model}`,
    category: `${kindLabel} · ${device.condition}`,
    specs: device.specs,
    qty: device.status === 'sold' ? 0 : 1,
    unit: 'Chiếc',
    location: device.branch || settings.defaultBranch,
    statusLabel,
    costPrice: device.costPrice,
    retailPrice: device.retailPrice,
    wMonths: device.warrantyMonths,
    updatedAt: device.importedAt,
    store: settings.storeName,
    hotline: settings.phone,
  };
}

export function partToInventorySnapshot(
  part: PartItem,
  settings: StoreSettings
): QrInventorySnapshot {
  const statusLabel =
    part.qty === 0
      ? 'Hết hàng'
      : part.qty <= part.minQty
      ? 'Sắp hết hàng'
      : 'Còn hàng sẵn';
  return {
    kind: 'part',
    id: part.id,
    code: part.sku,
    name: part.name,
    category: `${part.category} · ${part.origin}`,
    specs: `Dùng cho: ${part.compatibleFolders.join(', ')}${
      part.barcode ? ` · Barcode: ${part.barcode}` : ''
    }`,
    qty: part.qty,
    unit: part.unit,
    location: part.location,
    statusLabel,
    costPrice: part.costPrice,
    retailPrice: part.retailPrice,
    wholesalePrice: part.wholesalePrice,
    technicianPrice: part.technicianPrice,
    updatedAt: part.updatedAt,
    store: settings.storeName,
    hotline: settings.phone,
  };
}

function encodeBase64UrlUtf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeBase64UrlUtf8(encoded: string): string {
  const padded =
    encoded.replace(/-/g, '+').replace(/_/g, '/') +
    '==='.slice((encoded.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function buildTicketQrUrl(ticket: RepairTicket, settings: StoreSettings): string {
  const snapshot = ticketToSnapshot(ticket, settings);
  const encoded = encodeBase64UrlUtf8(JSON.stringify(snapshot));
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://2kcom.app';
  return `${origin}/?tra-cuu=${encodeURIComponent(ticket.code)}&d=${encoded}`;
}

export function decodeQrSnapshot(encoded: string | null): QrTicketSnapshot | null {
  if (!encoded) return null;
  try {
    const json = decodeBase64UrlUtf8(encoded);
    const parsed = JSON.parse(json) as QrTicketSnapshot;
    if (parsed && typeof parsed.code === 'string' && typeof parsed.dev === 'string') {
      return parsed;
    }
  } catch {
    // fallback if malformed
  }
  return null;
}

export function buildOrderDeliveryQrUrl(
  order: SalesOrder,
  settings: StoreSettings
): string {
  const snapshot = orderToQrSnapshot(order, settings);
  const encoded = encodeBase64UrlUtf8(JSON.stringify(snapshot));
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://2kcom.app';
  return `${origin}/?tra-cuu-don=${encodeURIComponent(order.code)}&d=${encoded}`;
}

export function decodeOrderQrSnapshot(
  encoded: string | null
): QrOrderDeliverySnapshot | null {
  if (!encoded) return null;
  try {
    const json = decodeBase64UrlUtf8(encoded);
    const parsed = JSON.parse(json) as QrOrderDeliverySnapshot;
    if (parsed && parsed.kind === 'order' && typeof parsed.code === 'string') {
      return parsed;
    }
  } catch {
    // ignore malformed
  }
  return null;
}

export function buildInventoryQrUrl(
  item: DeviceItem | PartItem,
  itemType: 'device' | 'part',
  settings: StoreSettings
): string {
  const snapshot =
    itemType === 'device'
      ? deviceToInventorySnapshot(item as DeviceItem, settings)
      : partToInventorySnapshot(item as PartItem, settings);
  const encoded = encodeBase64UrlUtf8(JSON.stringify(snapshot));
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://2kcom.app';
  return `${origin}/?tra-cuu-kho=${encodeURIComponent(snapshot.code)}&t=${itemType}&d=${encoded}`;
}

export function decodeInventoryQrSnapshot(
  encoded: string | null
): QrInventorySnapshot | null {
  if (!encoded) return null;
  try {
    const json = decodeBase64UrlUtf8(encoded);
    const parsed = JSON.parse(json) as QrInventorySnapshot;
    if (
      parsed &&
      (parsed.kind === 'device' || parsed.kind === 'part') &&
      typeof parsed.code === 'string'
    ) {
      return parsed;
    }
  } catch {
    // ignore malformed
  }
  return null;
}

export function buildSalesQuoteQrUrl(
  quote: SalesQuote,
  settings: StoreSettings
): string {
  const compactPayload = [
    1,
    quote.code,
    quote.customerName,
    quote.customerPhone,
    quote.items.map((item) => [item.name, item.skuOrImei, item.qty, item.unitPrice]),
    quote.subtotal,
    quote.discount,
    quote.taxRatePercent,
    quote.taxAmount,
    quote.total,
    quote.staffName,
    quote.note,
    quote.createdAt,
    quote.validUntil,
    settings.storeName,
    settings.phone,
    settings.address,
  ];
  const encoded = encodeBase64UrlUtf8(JSON.stringify(compactPayload));
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://2kcom.app';
  return `${origin}/?bao-gia=${encodeURIComponent(quote.code)}&d=${encoded}`;
}

export function decodeSalesQuoteQrSnapshot(
  encoded: string | null
): QrSalesQuoteSnapshot | null {
  if (!encoded) return null;
  try {
    const parsed = JSON.parse(decodeBase64UrlUtf8(encoded)) as unknown;
    if (
      !Array.isArray(parsed) ||
      parsed.length !== 17 ||
      parsed[0] !== 1 ||
      typeof parsed[1] !== 'string' ||
      typeof parsed[2] !== 'string' ||
      typeof parsed[3] !== 'string' ||
      !Array.isArray(parsed[4])
    ) {
      return null;
    }
    const items = parsed[4]
      .filter(
        (item): item is [string, string, number, number] =>
          Array.isArray(item) &&
          item.length === 4 &&
          typeof item[0] === 'string' &&
          typeof item[1] === 'string' &&
          typeof item[2] === 'number' &&
          typeof item[3] === 'number'
      )
      .map(([name, skuOrImei, qty, unitPrice], index) => ({
        id: `${index}`,
        name,
        skuOrImei,
        qty,
        unitPrice,
      }));
    if (items.length !== parsed[4].length) return null;
    const numericValues = parsed.slice(5, 10);
    if (numericValues.some((value) => typeof value !== 'number')) return null;
    if (parsed.slice(10).some((value) => typeof value !== 'string')) return null;
    return {
      kind: 'quote',
      code: parsed[1],
      customerName: parsed[2],
      customerPhone: parsed[3],
      items,
      subtotal: parsed[5],
      discount: parsed[6],
      taxRatePercent: parsed[7],
      taxAmount: parsed[8],
      total: parsed[9],
      staffName: parsed[10],
      note: parsed[11],
      createdAt: parsed[12],
      validUntil: parsed[13],
      store: parsed[14],
      hotline: parsed[15],
      address: parsed[16],
    };
  } catch {
    // ignore malformed snapshots
  }
  return null;
}
