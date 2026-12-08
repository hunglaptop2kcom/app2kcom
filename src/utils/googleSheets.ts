import type { ErpState } from '../types/erp';
import { getEffectiveJobCommission } from './telegramReports';

export interface SheetTabMeta {
  sheetId: number;
  title: string;
  rowCount?: number;
  columnCount?: number;
}

export interface SpreadsheetMeta {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  sheets: SheetTabMeta[];
}

export type SheetExportPreset =
  | 'overview'
  | 'repairs'
  | 'inventory'
  | 'sales'
  | 'commissions'
  | 'full';

export const ERP_SHEET_TABS: { key: Exclude<SheetExportPreset, 'full'>; title: string }[] = [
  { key: 'overview', title: 'Tong_Quan' },
  { key: 'repairs', title: 'Sua_Chua' },
  { key: 'inventory', title: 'Kho_May_Linh_Kien' },
  { key: 'sales', title: 'Don_Hang_Doanh_Thu' },
  { key: 'commissions', title: 'Hoa_Hong_Keo' },
];

export async function getSpreadsheetMeta(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetMeta> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Không đọc được Google Sheet (${res.status}): ${errText}`);
  }
  const json = (await res.json()) as {
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
    sheets?: {
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }[];
  };

  return {
    spreadsheetId: json.spreadsheetId,
    spreadsheetUrl: json.spreadsheetUrl,
    title: json.properties?.title || 'Bảng tính Google Sheets',
    sheets: (json.sheets || []).map((s) => ({
      sheetId: s.properties?.sheetId ?? 0,
      title: s.properties?.title || 'Trang tính',
      rowCount: s.properties?.gridProperties?.rowCount,
      columnCount: s.properties?.gridProperties?.columnCount,
    })),
  };
}

export async function readSheetValues(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  cellRange = 'A1:L100'
): Promise<string[][]> {
  const fullRange = `'${sheetTitle.replace(/'/g, "''")}'!${cellRange}`;
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}/values/${encodeURIComponent(fullRange)}`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Không đọc được dữ liệu trang tính (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as { values?: string[][] };
  return data.values || [];
}

function buildRowsForPreset(
  state: ErpState,
  preset: Exclude<SheetExportPreset, 'full'>
): (string | number)[][] {
  const nowStr = new Date().toLocaleString('vi-VN');

  if (preset === 'overview') {
    const activeRepairs = state.repairs.filter((r) => r.outcome === 'active');
    const waitingParts = activeRepairs.filter((r) => r.waitingForParts);
    const onsiteQuick = activeRepairs.filter((r) => r.repairMode === 'quick');
    const availLaptop = state.devices.filter(
      (d) => d.kind === 'laptop' && d.status === 'available'
    );
    const availPc = state.devices.filter(
      (d) => d.kind === 'pc' && d.status === 'available'
    );
    const totalSales = state.orders.reduce((s, o) => s + (o.total || 0), 0);
    const totalRepairRev = state.repairs
      .filter((r) => r.outcome === 'completed')
      .reduce((s, r) => s + (r.paidAmount || 0), 0);
    const totalExpenses = state.expenses.reduce((s, e) => s + (e.amount || 0), 0);

    return [
      ['CHỈ SỐ HỆ THỐNG 2KCOM', 'GIÁ TRỊ', 'GHI CHÚ', 'CẬP NHẬT LÚC'],
      ['Tên cửa hàng', state.settings.storeName, state.settings.subtitle, nowStr],
      ['Đang sửa chữa (Active)', activeRepairs.length, `Chờ LK: ${waitingParts.length} | Sửa nhanh: ${onsiteQuick.length}`, nowStr],
      ['Laptop sẵn bán', availLaptop.length, 'Tồn kho sẵn sàng giao', nowStr],
      ['PC lắp ráp sẵn bán', availPc.length, 'Tồn kho sẵn sàng giao', nowStr],
      ['Số mã linh kiện kho', state.parts.length, `Tổng SL: ${state.parts.reduce((s, p) => s + p.qty, 0)}`, nowStr],
      ['Khách hàng & Thợ', state.customers.length, 'Bao gồm khách VIP & thợ đối tác', nowStr],
      ['Doanh thu bán hàng (VNĐ)', totalSales, `${state.orders.length} đơn hàng`, nowStr],
      ['Doanh thu sửa chữa (VNĐ)', totalRepairRev, `${state.repairs.filter((r) => r.outcome === 'completed').length} phiếu đã giao`, nowStr],
      ['Tổng chi phí (VNĐ)', totalExpenses, `${state.expenses.length} phiếu chi`, nowStr],
    ];
  }

  if (preset === 'repairs') {
    const rows: (string | number)[][] = [
      [
        'Mã phiếu',
        'Chế độ',
        'Bước',
        'Trạng thái',
        'Chờ linh kiện',
        'Khách hàng',
        'SĐT',
        'Thiết bị',
        'Serial/IMEI',
        'Lỗi tiếp nhận',
        'KTV phụ trách',
        'Báo giá (VNĐ)',
        'Đã thu (VNĐ)',
        'Ngày nhận',
      ],
    ];
    for (const r of state.repairs) {
      const statusText =
        r.outcome === 'completed'
          ? 'Đã bàn giao'
          : r.outcome === 'returned_unrepaired'
          ? 'Trả không sửa'
          : r.waitingForParts
          ? 'Chờ linh kiện'
          : `Đang sửa (B${r.step})`;
      rows.push([
        r.code,
        r.repairMode === 'quick' ? 'Sửa nhanh / Tận nơi' : 'Quy trình 6 bước',
        `B${r.step}`,
        statusText,
        r.waitingForParts ? r.waitingPartName || 'Đang chờ LK' : '',
        r.customerName,
        r.customerPhone,
        r.deviceName,
        r.imeiOrSn,
        r.issue,
        r.technician,
        r.quotedPrice,
        r.paidAmount,
        r.createdAt.slice(0, 16).replace('T', ' '),
      ]);
    }
    return rows;
  }

  if (preset === 'inventory') {
    const rows: (string | number)[][] = [
      ['Loại', 'Mã / SN / SKU', 'Tên sản phẩm / Cấu hình', 'Phân loại / Hãng', 'Tình trạng', 'Tồn / SL', 'Giá nhập (VNĐ)', 'Giá bán (VNĐ)'],
    ];
    for (const d of state.devices) {
      rows.push([
        d.kind === 'laptop' ? 'Laptop' : 'PC Lắp ráp',
        d.imeiOrSerial,
        `${d.brand} ${d.model} (${d.specs})`,
        d.branch,
        d.status,
        1,
        d.costPrice,
        d.retailPrice,
      ]);
    }
    for (const p of state.parts) {
      rows.push([
        'Linh kiện',
        p.sku,
        p.name,
        p.category,
        p.qty <= p.minQty ? 'Sắp hết hàng' : 'Đủ hàng',
        p.qty,
        p.costPrice,
        p.retailPrice,
      ]);
    }
    return rows;
  }

  if (preset === 'sales') {
    const rows: (string | number)[][] = [
      ['Mã đơn', 'Loại đơn', 'Khách hàng', 'SĐT', 'Thanh toán', 'Tổng tiền (VNĐ)', 'Đã thu (VNĐ)', 'Nhân viên bán', 'Thời gian'],
    ];
    for (const o of state.orders) {
      rows.push([
        o.code,
        o.orderType === 'pos' ? 'POS Phụ kiện' : 'Bán máy',
        o.customerName,
        o.customerPhone,
        o.paymentMethod,
        o.total,
        o.paidAmount,
        o.staffName || '',
        o.createdAt.slice(0, 16).replace('T', ' '),
      ]);
    }
    return rows;
  }

  // commissions
  const staffMap = new Map(state.staff.map((s) => [s.name, s]));
  const rows: (string | number)[][] = [
    ['Mã kèo / ID', 'Tiêu đề kèo', 'Hình thức', 'KTV nhận kèo', 'Trạng thái', 'Hoa hồng (VNĐ)', 'Địa chỉ / Phiếu liên kết', 'Thời gian xong'],
  ];
  for (const m of state.chatMessages) {
    if (m.type !== 'job' || !m.job) continue;
    const j = m.job;
    const staffObj = j.claimedBy ? staffMap.get(j.claimedBy) : undefined;
    const comm = getEffectiveJobCommission(j, state.settings, staffObj);
    rows.push([
      j.code || j.id,
      j.title,
      j.locationType === 'onsite' ? 'Tận nơi' : 'Tại tiệm',
      j.claimedBy || 'Chưa nhận',
      j.status,
      comm.amount,
      j.linkedTicketCode || j.customerAddress || '',
      (j.completedAt || j.claimedAt || '').slice(0, 16).replace('T', ' '),
    ]);
  }
  return rows;
}

export async function createErpSpreadsheet(
  accessToken: string,
  title: string,
  state: ErpState,
  preset: SheetExportPreset = 'full'
): Promise<{ meta: SpreadsheetMeta; totalRowsWritten: number }> {
  const tabsToInclude =
    preset === 'full'
      ? ERP_SHEET_TABS
      : ERP_SHEET_TABS.filter((t) => t.key === preset);

  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {
        title: title.trim() || `2KCom Báo Cáo (${new Date().toLocaleDateString('vi-VN')})`,
        locale: 'vi_VN',
      },
      sheets: tabsToInclude.map((t, index) => ({
        properties: {
          title: t.title,
          index,
          gridProperties: { frozenRowCount: 1 },
        },
      })),
    }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Tạo Google Sheet thất bại (${createRes.status}): ${errText}`);
  }

  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
    sheets?: { properties?: { sheetId?: number; title?: string } }[];
  };

  let totalRowsWritten = 0;
  const valueData = tabsToInclude.map((t) => {
    const values = buildRowsForPreset(state, t.key);
    totalRowsWritten += values.length;
    return {
      range: `'${t.title}'!A1`,
      majorDimension: 'ROWS',
      values,
    };
  });

  const batchRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      created.spreadsheetId
    )}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: valueData,
      }),
    }
  );

  if (!batchRes.ok) {
    const errText = await batchRes.text();
    throw new Error(`Ghi dữ liệu vào Google Sheet thất bại (${batchRes.status}): ${errText}`);
  }

  return {
    meta: {
      spreadsheetId: created.spreadsheetId,
      spreadsheetUrl: created.spreadsheetUrl,
      title: created.properties?.title || title,
      sheets: (created.sheets || []).map((s) => ({
        sheetId: s.properties?.sheetId ?? 0,
        title: s.properties?.title || 'Trang tính',
      })),
    },
    totalRowsWritten,
  };
}

export async function syncErpToExistingSpreadsheet(
  accessToken: string,
  spreadsheetId: string,
  state: ErpState,
  preset: SheetExportPreset = 'full'
): Promise<{ meta: SpreadsheetMeta; totalRowsWritten: number }> {
  // Always inspect spreadsheet metadata first instead of assuming tab names
  let meta = await getSpreadsheetMeta(accessToken, spreadsheetId);
  const existingTitles = new Set(meta.sheets.map((s) => s.title));
  const tabsToWrite =
    preset === 'full'
      ? ERP_SHEET_TABS
      : ERP_SHEET_TABS.filter((t) => t.key === preset);

  const missingTabs = tabsToWrite.filter((t) => !existingTitles.has(t.title));
  if (missingTabs.length > 0) {
    const addRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          requests: missingTabs.map((t) => ({
            addSheet: {
              properties: {
                title: t.title,
                gridProperties: { frozenRowCount: 1 },
              },
            },
          })),
        }),
      }
    );
    if (!addRes.ok) {
      const errText = await addRes.text();
      throw new Error(`Không tạo được tab mới trên Google Sheet (${addRes.status}): ${errText}`);
    }
    meta = await getSpreadsheetMeta(accessToken, spreadsheetId);
  }

  // Clear target tabs first so stale trailing rows are removed
  await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchClear`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ranges: tabsToWrite.map((t) => `'${t.title}'!A1:Z5000`),
      }),
    }
  );

  let totalRowsWritten = 0;
  const valueData = tabsToWrite.map((t) => {
    const values = buildRowsForPreset(state, t.key);
    totalRowsWritten += values.length;
    return {
      range: `'${t.title}'!A1`,
      majorDimension: 'ROWS',
      values,
    };
  });

  const writeRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: valueData,
      }),
    }
  );

  if (!writeRes.ok) {
    const errText = await writeRes.text();
    throw new Error(`Đồng bộ Google Sheet thất bại (${writeRes.status}): ${errText}`);
  }

  return { meta, totalRowsWritten };
}
