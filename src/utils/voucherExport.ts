import * as XLSX from 'xlsx';
import { RepairTicket, SalesOrder, StoreSettings } from '../types/erp';
import { addMonthsIso, formatDate, formatDateTime } from './format';

function saveWorkbook(wb: XLSX.WorkBook, filename: string): void {
  XLSX.writeFile(wb, filename);
}

export function exportRepairIntakeXlsx(
  ticket: RepairTicket,
  settings: StoreSettings
): void {
  const partsCost = ticket.partsUsed.reduce((s, p) => s + p.qty * p.unitCost, 0);
  const rows: (string | number)[][] = [
    [settings.storeName.toUpperCase(), '', '', 'PHIẾU NHẬN SỬA CHỮA'],
    [`Hotline: ${settings.phone} · ${settings.address}`, '', '', `Mã phiếu: ${ticket.code}`],
    [],
    ['Thông tin khách hàng', '', 'Thông tin thiết bị', ''],
    ['Họ tên khách hàng', ticket.customerName, 'Thiết bị', ticket.deviceName],
    ['Số điện thoại', ticket.customerPhone, 'Màu sắc / SN', `${ticket.color} · ${ticket.imeiOrSn}`],
    ['Địa chỉ', ticket.customerAddress || 'Tại cửa hàng', 'Kỹ thuật phụ trách', ticket.technician],
    ['Ngày tiếp nhận', formatDateTime(ticket.createdAt), 'Ngày hẹn dự kiến', ticket.promisedDate ? formatDateTime(ticket.promisedDate) : 'Theo thông báo'],
    [],
    ['Tình trạng tiếp nhận / Lỗi báo', ticket.issue],
    ['Ghi chú kỹ thuật', ticket.notes || 'Không có'],
    [],
    ['CHI TIẾT LINH KIỆN & BÁO GIÁ', 'Số lượng', 'Đơn giá vốn', 'Thành tiền'],
    ...ticket.partsUsed.map((p) => [
      p.name,
      p.qty,
      p.unitCost,
      p.qty * p.unitCost,
    ]),
    ...(ticket.partsUsed.length === 0 ? [['Chưa xuất linh kiện thay thế', 0, 0, 0]] : []),
    [],
    ['Tổng giá vốn linh kiện', '', '', partsCost],
    ['Báo giá sửa chữa cho khách', '', '', ticket.quotedPrice],
    ['Khách đã thanh toán / Đặt cọc', '', '', ticket.paidAmount],
    ['Còn phải thu', '', '', Math.max(0, ticket.quotedPrice - ticket.paidAmount)],
    ['Thời hạn bảo hành sau sửa', '', '', `${ticket.warrantyMonths} tháng`],
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 30 }, { wch: 24 }, { wch: 24 }, { wch: 28 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'PhieuNhanSua');
  saveWorkbook(wb, `Phieu-Nhan-Sua-${ticket.code}.xlsx`);
}

export function exportWarrantyXlsx(
  source: { kind: 'repair'; ticket: RepairTicket } | { kind: 'order'; order: SalesOrder },
  settings: StoreSettings
): void {
  const wb = XLSX.utils.book_new();
  let code = '';
  let rows: (string | number)[][] = [];

  if (source.kind === 'repair') {
    const t = source.ticket;
    code = t.code;
    const until =
      t.warrantyUntil || addMonthsIso(t.updatedAt || t.createdAt, t.warrantyMonths || 1);
    rows = [
      [settings.storeName.toUpperCase(), '', '', 'PHIẾU BẢO HÀNH DỊCH VỤ'],
      [`Hotline: ${settings.phone} · ${settings.address}`, '', '', `Mã phiếu BH: ${t.code}`],
      [],
      ['Khách hàng', t.customerName, 'Số điện thoại', t.customerPhone],
      ['Thiết bị', t.deviceName, 'IMEI / Serial', t.imeiOrSn],
      ['Hạng mục đã xử lý', t.issue, 'KTV thực hiện', t.technician],
      ['Ngày bàn giao', formatDate(t.updatedAt), 'Hiệu lực bảo hành đến', formatDate(until)],
      ['Số tháng bảo hành', `${t.warrantyMonths} tháng`, 'Số tiền thanh toán', t.paidAmount],
      [],
      ['LINH KIỆN ĐÃ THAY THẾ ĐƯỢC BẢO HÀNH', 'SL', 'Mã SKU', 'Ghi chú'],
      ...t.partsUsed.map((p) => [p.name, p.qty, p.sku, 'Bảo hành theo tem & phiếu']),
      ...(t.partsUsed.length === 0 ? [['Sửa chữa phần cứng / phần mềm theo phiếu', 1, t.code, '']] : []),
      [],
      ['Điều kiện bảo hành', 'Tem bảo hành còn nguyên vẹn, không rơi vỡ, vào nước hoặc cháy nổ do nguồn điện.'],
    ];
  } else {
    const o = source.order;
    code = o.code;
    const wMonths = o.warrantyMonths ?? (o.orderType === 'device' ? 6 : 3);
    const until = addMonthsIso(o.createdAt, wMonths);
    rows = [
      [settings.storeName.toUpperCase(), '', '', 'PHIẾU BẢO HÀNH SẢN PHẨM'],
      [`Hotline: ${settings.phone} · ${settings.address}`, '', '', `Mã đơn BH: ${o.code}`],
      [],
      ['Khách hàng', o.customerName, 'Số điện thoại', o.customerPhone],
      ['Ngày mua hàng', formatDate(o.createdAt), 'Thời hạn bảo hành', `${wMonths} tháng`],
      ['Hiệu lực bảo hành đến', formatDate(until), 'Tổng giá trị đơn', o.total],
      [],
      ['DANH SÁCH SẢN PHẨM BẢO HÀNH', 'Mã SKU / Serial', 'Số lượng', 'Đơn giá'],
      ...o.items.map((item) => [item.name, item.skuOrImei, item.qty, item.unitPrice]),
      [],
      ['Điều kiện bảo hành', 'Bảo hành theo IMEI/Serial trên phiếu. Vui lòng giữ tem hoặc quét mã QR trên phiếu.'],
    ];
  }

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 32 }, { wch: 24 }, { wch: 22 }, { wch: 28 }];
  XLSX.utils.book_append_sheet(wb, ws, 'PhieuBaoHanh');
  saveWorkbook(wb, `Phieu-Bao-Hanh-${code}.xlsx`);
}

export function exportSalesOrderXlsx(
  order: SalesOrder,
  settings: StoreSettings
): void {
  const paymentLabel = order.paymentMethod || 'Tiền mặt';
  const rows: (string | number)[][] = [
    [settings.storeName.toUpperCase(), '', '', 'PHIẾU BÁN HÀNG / HÓA ĐƠN'],
    [`Hotline: ${settings.phone} · ${settings.address}`, '', '', `Số hóa đơn: ${order.code}`],
    [],
    ['Khách hàng', order.customerName, 'Số điện thoại', order.customerPhone],
    ['Ngày lập phiếu', formatDateTime(order.createdAt), 'Nhân viên bán', order.staffName],
    ['Hình thức thanh toán', paymentLabel, 'Bảo hành', `${order.warrantyMonths ?? (order.orderType === 'device' ? 6 : 3)} tháng`],
    ...(order.deliveryType === 'delivery'
      ? [
          [
            'Hình thức nhận hàng',
            'Giao hàng tận nơi',
            'Địa chỉ giao',
            order.deliveryAddress || 'Theo địa chỉ khách',
          ],
          [
            'Nhân viên giao hàng',
            order.deliveryStaffName || order.staffName,
            'Trạng thái giao',
            order.deliveryStatus === 'delivered'
              ? 'Đã giao thành công'
              : order.deliveryStatus === 'shipping'
              ? 'Đang giao tận nơi'
              : 'Đang chuẩn bị hàng',
          ],
        ]
      : []),
    [],
    ['STT', 'Tên hàng hoá / Thiết bị', 'SKU / IMEI', 'SL', 'Đơn giá', 'Thành tiền'],
    ...order.items.map((item, idx) => [
      idx + 1,
      item.name,
      item.skuOrImei,
      item.qty,
      item.unitPrice,
      item.qty * item.unitPrice,
    ]),
    [],
    ['', '', '', '', 'Tạm tính', order.subtotal],
    ['', '', '', '', 'Giảm giá', order.discount],
    ['', '', '', '', 'Thuế VAT', order.taxAmount],
    ['', '', '', '', 'TỔNG THANH TOÁN', order.total],
    ['', '', '', '', 'Khách đã trả', order.paidAmount],
    ['', '', '', '', 'Còn nợ', Math.max(0, order.total - order.paidAmount)],
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 16 },
    { wch: 36 },
    { wch: 20 },
    { wch: 8 },
    { wch: 16 },
    { wch: 18 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'PhieuBanHang');
  saveWorkbook(wb, `Phieu-Ban-Hang-${order.code}.xlsx`);
}

export interface QuoteExportPayload {
  code?: string;
  createdAt?: string;
  validUntil?: string;
  customerName: string;
  customerPhone: string;
  items: {
    name: string;
    skuOrImei: string;
    qty: number;
    unitPrice: number;
  }[];
  subtotal: number;
  discount: number;
  taxRatePercent?: number;
  taxAmount: number;
  total: number;
  staffName: string;
  warrantyMonths?: number;
  note?: string;
}

export function exportQuoteXlsx(
  quote: QuoteExportPayload,
  settings: StoreSettings
): void {
  const createdAt = quote.createdAt || new Date().toISOString();
  const defaultValidUntil = new Date(createdAt);
  defaultValidUntil.setDate(defaultValidUntil.getDate() + 7);
  const quoteCode =
    quote.code || `BG-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;
  const rows: (string | number)[][] = [
    [settings.storeName.toUpperCase(), '', '', 'BẢNG BÁO GIÁ BÁN HÀNG'],
    [`Hotline: ${settings.phone} · ${settings.address}`, '', '', `Mã báo giá: ${quoteCode}`],
    [],
    ['Khách hàng', quote.customerName || 'Khách lẻ', 'Số điện thoại', quote.customerPhone || '—'],
    ['Ngày báo giá', formatDateTime(createdAt), 'Nhân viên tư vấn', quote.staffName],
    ['Bảo hành dự kiến', `${quote.warrantyMonths ?? 6} tháng`, 'Hiệu lực báo giá', formatDate(quote.validUntil || defaultValidUntil.toISOString())],
    ...(quote.note ? [['Ghi chú báo giá', quote.note]] : []),
    [],
    ['STT', 'Tên thiết bị / Sản phẩm', 'SKU / IMEI', 'SL', 'Đơn giá', 'Thành tiền'],
    ...quote.items.map((item, idx) => [
      idx + 1,
      item.name,
      item.skuOrImei,
      item.qty,
      item.unitPrice,
      item.qty * item.unitPrice,
    ]),
    [],
    ['', '', '', '', 'Tạm tính', quote.subtotal],
    ['', '', '', '', 'Chiết khấu / Giảm giá', quote.discount],
    ['', '', '', '', `Thuế VAT (${quote.taxRatePercent ?? 0}%)`, quote.taxAmount],
    ['', '', '', '', 'TỔNG BÁO GIÁ', quote.total],
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 16 },
    { wch: 36 },
    { wch: 20 },
    { wch: 8 },
    { wch: 16 },
    { wch: 18 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'BaoGiaBanHang');
  saveWorkbook(wb, `Bao-Gia-${quoteCode}.xlsx`);
}

export interface MonthlyAttendanceExportRow {
  staffName: string;
  staffRole: string;
  daysWorked: number;
  lateDays: number;
  totalLateMinutes: number;
  totalHours: number;
  overtimeHours: number;
  jobsCompleted: number;
  repairsCompleted: number;
  totalCommission: number;
}

export function exportAttendanceMonthlyXlsx(
  monthLabel: string,
  rowsData: MonthlyAttendanceExportRow[],
  settings: StoreSettings
): void {
  const rows: (string | number)[][] = [
    [settings.storeName.toUpperCase(), '', '', `BẢNG TỔNG HỢP CHẤM CÔNG THÁNG ${monthLabel}`],
    [`Hotline: ${settings.phone}`, '', '', `Giờ quy định: ${settings.workShiftStart || '08:00'} - ${settings.workShiftEnd || '17:30'}`],
    [],
    [
      'Nhân viên',
      'Chức vụ',
      'Số ngày công',
      'Số buổi trễ',
      'Tổng phút trễ',
      'Tổng giờ làm',
      'Giờ tăng ca',
      'Số kèo xong',
      'Phiếu sửa xong',
      'Hoa hồng kèo (VNĐ)',
    ],
    ...rowsData.map((r) => [
      r.staffName,
      r.staffRole,
      r.daysWorked,
      r.lateDays,
      r.totalLateMinutes,
      Number(r.totalHours.toFixed(2)),
      Number(r.overtimeHours.toFixed(2)),
      r.jobsCompleted,
      r.repairsCompleted,
      r.totalCommission,
    ]),
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 22 },
    { wch: 18 },
    { wch: 14 },
    { wch: 12 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 20 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'ChamCongThang');
  saveWorkbook(wb, `Bang-Cham-Cong-${monthLabel}.xlsx`);
}
