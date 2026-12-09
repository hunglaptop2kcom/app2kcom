import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { Download, FileSpreadsheet, Plus, QrCode, Trash2 } from 'lucide-react';
import { Customer, SalesQuote } from '../../types/erp';
import { useErpStore } from '../../store/useErpStore';
import { formatDate, formatVnd, generateId } from '../../utils/format';
import { buildSalesQuoteQrUrl } from '../../utils/qrPayload';
import { exportQuoteXlsx } from '../../utils/voucherExport';
import { Modal } from '../common/Modal';

interface QuoteItemDraft {
  id: string;
  name: string;
  skuOrImei: string;
  qty: number;
  unitPrice: number;
}

function createEmptyItem(): QuoteItemDraft {
  return {
    id: generateId('quote-line'),
    name: '',
    skuOrImei: '',
    qty: 1,
    unitPrice: 0,
  };
}

export const SalesQuotesView: React.FC = () => {
  const { state, createSalesQuote, notify } = useErpStore();
  const [customerId, setCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [items, setItems] = useState<QuoteItemDraft[]>([createEmptyItem()]);
  const [discount, setDiscount] = useState(0);
  const [taxRatePercent, setTaxRatePercent] = useState(state.settings.taxRatePercent || 0);
  const [warrantyMonths, setWarrantyMonths] = useState(6);
  const [note, setNote] = useState('');
  const [activeQuote, setActiveQuote] = useState<SalesQuote | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');

  const subtotal = useMemo(
    () =>
      items.reduce(
        (total, item) =>
          total +
          (item.name.trim() ? Math.max(0, item.qty) * Math.max(0, item.unitPrice) : 0),
        0
      ),
    [items]
  );
  const taxableAmount = Math.max(0, subtotal - Math.max(0, discount));
  const taxAmount = Math.round((taxableAmount * Math.min(100, Math.max(0, taxRatePercent))) / 100);
  const total = taxableAmount + taxAmount;
  const quotes = state.quotes || [];

  useEffect(() => {
    if (!activeQuote) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(buildSalesQuoteQrUrl(activeQuote, state.settings), {
      width: 240,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) {
          setQrDataUrl('');
          notify('Không thể tạo mã QR báo giá', 'error');
        }
      });
    return () => {
      active = false;
    };
  }, [activeQuote, state.settings, notify]);

  const handlePickCustomer = (id: string) => {
    setCustomerId(id);
    const customer = state.customers.find((item) => item.id === id);
    if (customer) {
      setCustomerName(customer.name);
      setCustomerPhone(customer.phone);
    }
  };

  const updateItem = (id: string, patch: Partial<QuoteItemDraft>) => {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const handleCreateQuote = (event: React.FormEvent) => {
    event.preventDefault();
    const validItems = items.filter((item) => item.name.trim() && item.qty > 0);
    if (!customerName.trim() || validItems.length === 0) {
      notify('Vui lòng nhập tên khách hàng và ít nhất một sản phẩm', 'error');
      return;
    }
    const safeDiscount = Math.min(subtotal, Math.max(0, discount));
    const taxable = Math.max(0, subtotal - safeDiscount);
    const safeTaxRate = Math.min(100, Math.max(0, taxRatePercent));
    const quote = createSalesQuote({
      customerId: customerId || undefined,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      items: validItems.map(({ id, ...item }) => ({
        ...item,
        id,
        name: item.name.trim(),
        skuOrImei: item.skuOrImei.trim(),
      })),
      subtotal,
      discount: safeDiscount,
      taxRatePercent: safeTaxRate,
      taxAmount: Math.round((taxable * safeTaxRate) / 100),
      total: taxable + Math.round((taxable * safeTaxRate) / 100),
      warrantyMonths: Math.max(0, warrantyMonths),
      note: note.trim(),
    });
    setActiveQuote(quote);
    setCustomerId('');
    setCustomerName('');
    setCustomerPhone('');
    setItems([createEmptyItem()]);
    setDiscount(0);
    setTaxRatePercent(state.settings.taxRatePercent || 0);
    setWarrantyMonths(6);
    setNote('');
  };

  const handleExport = (quote: SalesQuote) => {
    exportQuoteXlsx(quote, state.settings);
    notify(`Đã xuất báo giá ${quote.code} ra Excel`);
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          Báo giá khách hàng
        </h1>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Lập báo giá theo mẫu, tự tính thuế, xuất Excel hoặc gửi khách mã QR điện tử có hiệu lực 7 ngày.
        </p>
      </div>

      <form
        onSubmit={handleCreateQuote}
        className="space-y-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-400">Chọn khách hàng đồng bộ</label>
            <select
              value={customerId}
              onChange={(event) => handlePickCustomer(event.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
            >
              <option value="">Nhập khách hàng mới</option>
              {state.customers.map((customer: Customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name} · {customer.phone}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-400">Tên khách hàng *</label>
              <input
                required
                value={customerName}
                onChange={(event) => setCustomerName(event.target.value)}
                placeholder="Tên cá nhân / công ty"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-400">Số điện thoại</label>
              <input
                value={customerPhone}
                onChange={(event) => setCustomerPhone(event.target.value)}
                placeholder="09xx xxx xxx"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
          <table className="w-full min-w-[700px] text-xs">
            <thead className="bg-slate-50 dark:bg-[#0e1523] text-left text-slate-400">
              <tr>
                <th className="px-3 py-2">Sản phẩm / Dịch vụ</th>
                <th className="px-3 py-2">SKU / Ghi chú</th>
                <th className="w-24 px-3 py-2 text-right">Số lượng</th>
                <th className="w-40 px-3 py-2 text-right">Đơn giá</th>
                <th className="w-40 px-3 py-2 text-right">Thành tiền</th>
                <th className="w-10 px-2 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="px-2 py-2">
                    <input
                      required
                      value={item.name}
                      onChange={(event) => updateItem(item.id, { name: event.target.value })}
                      placeholder="Tên sản phẩm / công việc"
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      value={item.skuOrImei}
                      onChange={(event) => updateItem(item.id, { skuOrImei: event.target.value })}
                      placeholder="SKU / mô tả"
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      required
                      type="number"
                      min={1}
                      value={item.qty}
                      onChange={(event) => updateItem(item.id, { qty: Number(event.target.value) })}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-right"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      required
                      type="number"
                      min={0}
                      value={item.unitPrice}
                      onChange={(event) => updateItem(item.id, { unitPrice: Number(event.target.value) })}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-right"
                    />
                  </td>
                  <td className="px-3 py-2 text-right font-mono">{formatVnd(item.qty * item.unitPrice)}</td>
                  <td className="px-2 py-2">
                    <button
                      type="button"
                      disabled={items.length === 1}
                      onClick={() => setItems((current) => current.filter((entry) => entry.id !== item.id))}
                      className="rounded p-1.5 text-rose-400 hover:bg-rose-500/10 disabled:opacity-30"
                      aria-label="Xóa dòng báo giá"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button
          type="button"
          onClick={() => setItems((current) => [...current, createEmptyItem()])}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium hover:border-amber-500"
        >
          <Plus className="h-3.5 w-3.5" /> Thêm dòng báo giá
        </button>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label className="text-xs text-slate-400">
            Giảm giá (VNĐ)
            <input
              type="number"
              min={0}
              max={subtotal}
              value={discount}
              onChange={(event) => setDiscount(Number(event.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-slate-900 dark:text-white"
            />
          </label>
          <label className="text-xs text-slate-400">
            Thuế VAT (%)
            <input
              type="number"
              min={0}
              max={100}
              step={0.1}
              value={taxRatePercent}
              onChange={(event) => setTaxRatePercent(Number(event.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-slate-900 dark:text-white"
            />
          </label>
          <label className="text-xs text-slate-400">
            Bảo hành dự kiến (tháng)
            <input
              type="number"
              min={0}
              value={warrantyMonths}
              onChange={(event) => setWarrantyMonths(Number(event.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-slate-900 dark:text-white"
            />
          </label>
          <div className="space-y-1 rounded-lg bg-slate-50 dark:bg-[#0e1523] p-3 text-right text-xs">
            <div className="flex justify-between"><span>Tạm tính</span><span>{formatVnd(subtotal)}</span></div>
            <div className="flex justify-between"><span>Giảm giá</span><span>-{formatVnd(Math.min(subtotal, Math.max(0, discount)))}</span></div>
            <div className="flex justify-between"><span>Thuế ({taxRatePercent || 0}%)</span><span>{formatVnd(taxAmount)}</span></div>
            <div className="flex justify-between border-t border-slate-300 dark:border-slate-700 pt-1 font-bold text-emerald-400">
              <span>Tổng cộng</span><span>{formatVnd(total)}</span>
            </div>
          </div>
        </div>
        <label className="block text-xs text-slate-400">
          Ghi chú / Điều khoản
          <textarea
            rows={2}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Thời gian giao hàng, điều khoản thanh toán..."
            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-slate-900 dark:text-white"
          />
        </label>
        <div className="flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
          >
            <Plus className="h-4 w-4" /> Tạo báo giá
          </button>
        </div>
      </form>

      <section className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927]">
        <div className="border-b border-slate-200 dark:border-slate-800 px-4 py-3">
          <h2 className="text-sm font-bold">Lịch sử báo giá ({quotes.length})</h2>
        </div>
        {quotes.length === 0 ? (
          <p className="p-6 text-center text-xs text-slate-400">Chưa có báo giá nào được tạo.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-xs">
              <thead className="bg-slate-50 dark:bg-[#0e1523] text-left text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Mã báo giá</th>
                  <th className="px-4 py-2.5">Khách hàng</th>
                  <th className="px-4 py-2.5">Ngày lập</th>
                  <th className="px-4 py-2.5 text-right">Thuế</th>
                  <th className="px-4 py-2.5 text-right">Tổng cộng</th>
                  <th className="px-4 py-2.5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {quotes.map((quote) => (
                  <tr key={quote.id}>
                    <td className="px-4 py-3 font-mono font-bold text-amber-400">{quote.code}</td>
                    <td className="px-4 py-3">{quote.customerName}<div className="text-[10px] text-slate-500">{quote.customerPhone}</div></td>
                    <td className="px-4 py-3">{formatDate(quote.createdAt)}</td>
                    <td className="px-4 py-3 text-right">{quote.taxRatePercent}% · {formatVnd(quote.taxAmount)}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold">{formatVnd(quote.total)}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleExport(quote)}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 px-2.5 py-1.5 text-emerald-400 hover:bg-emerald-500/10"
                        >
                          <FileSpreadsheet className="h-3.5 w-3.5" /> Excel
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveQuote(quote)}
                          className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 px-2.5 py-1.5 text-sky-400 hover:bg-sky-500/10"
                        >
                          <QrCode className="h-3.5 w-3.5" /> QR
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal
        open={!!activeQuote}
        onClose={() => setActiveQuote(null)}
        title={activeQuote ? `Báo giá điện tử · ${activeQuote.code}` : ''}
        subtitle="Khách quét mã để xem chi tiết báo giá trên điện thoại"
        maxWidth="sm"
      >
        {activeQuote && (
          <div className="space-y-4 text-center">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt={`QR báo giá ${activeQuote.code}`} className="mx-auto h-60 w-60 rounded-lg border border-slate-200 bg-white p-2" />
            ) : (
              <div className="mx-auto flex h-60 w-60 items-center justify-center rounded-lg border border-slate-200 text-xs text-slate-400">
                Đang tạo mã QR...
              </div>
            )}
            <div className="text-xs text-slate-400">
              <div className="font-semibold text-slate-900 dark:text-white">{activeQuote.customerName}</div>
              <div>{formatVnd(activeQuote.total)} · Hạn đến {formatDate(activeQuote.validUntil)}</div>
            </div>
            <div className="flex justify-center gap-2">
              <button
                type="button"
                onClick={() => handleExport(activeQuote)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 px-3 py-2 text-xs font-semibold text-emerald-400"
              >
                <Download className="h-3.5 w-3.5" /> Xuất Excel
              </button>
              <a
                href={buildSalesQuoteQrUrl(activeQuote, state.settings)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 px-3 py-2 text-xs font-semibold text-sky-400"
              >
                Mở báo giá điện tử
              </a>
            </div>
            <div className="text-[10px] text-slate-500">Tư vấn: {activeQuote.staffName}</div>
          </div>
        )}
      </Modal>
    </div>
  );
};
