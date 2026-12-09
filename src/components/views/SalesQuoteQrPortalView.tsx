import React from 'react';
import { QrSalesQuoteSnapshot } from '../../utils/qrPayload';
import { formatDate, formatVnd } from '../../utils/format';

interface SalesQuoteQrPortalViewProps {
  snapshot: QrSalesQuoteSnapshot;
}

export const SalesQuoteQrPortalView: React.FC<SalesQuoteQrPortalViewProps> = ({ snapshot }) => {
  const expired = new Date(snapshot.validUntil).getTime() < Date.now();

  return (
    <div className="min-h-screen bg-slate-100 px-3 py-6 text-slate-900 sm:px-6">
      <article className="mx-auto max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <header className="border-b-4 border-emerald-500 px-5 py-5 sm:px-8">
          <div className="flex items-start gap-3">
            <img src="/icon.svg" alt="Logo 2KCom ERP" className="h-10 w-10 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold uppercase tracking-wide text-emerald-700">
                {snapshot.store}
              </div>
              <div className="mt-1 text-xs text-slate-500">{snapshot.address}</div>
              {snapshot.hotline && <div className="text-xs text-slate-500">Hotline: {snapshot.hotline}</div>}
            </div>
            <div className="text-right">
              <h1 className="text-lg font-extrabold">BÁO GIÁ</h1>
              <div className="font-mono text-sm font-bold text-emerald-700">{snapshot.code}</div>
            </div>
          </div>
          <div className={`mt-4 rounded-lg px-3 py-2 text-xs font-semibold ${expired ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}>
            {expired
              ? `Báo giá đã hết hiệu lực (${formatDate(snapshot.validUntil)})`
              : `Có hiệu lực đến hết ngày ${formatDate(snapshot.validUntil)}`}
          </div>
        </header>

        <section className="grid gap-2 border-b border-slate-200 px-5 py-4 text-xs sm:grid-cols-2 sm:px-8">
          <div><span className="text-slate-500">Khách hàng: </span><strong>{snapshot.customerName}</strong></div>
          <div><span className="text-slate-500">Điện thoại: </span><strong>{snapshot.customerPhone || '—'}</strong></div>
          <div><span className="text-slate-500">Ngày lập: </span>{formatDate(snapshot.createdAt)}</div>
          <div><span className="text-slate-500">Nhân viên tư vấn: </span>{snapshot.staffName}</div>
        </section>

        <div className="overflow-x-auto px-5 py-4 sm:px-8">
          <table className="w-full min-w-[560px] border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 text-left">
                <th className="border border-slate-200 px-2 py-2">STT</th>
                <th className="border border-slate-200 px-2 py-2">Sản phẩm / Dịch vụ</th>
                <th className="border border-slate-200 px-2 py-2">SKU / Ghi chú</th>
                <th className="border border-slate-200 px-2 py-2 text-right">SL</th>
                <th className="border border-slate-200 px-2 py-2 text-right">Đơn giá</th>
                <th className="border border-slate-200 px-2 py-2 text-right">Thành tiền</th>
              </tr>
            </thead>
            <tbody>
              {snapshot.items.map((item, index) => (
                <tr key={item.id}>
                  <td className="border border-slate-200 px-2 py-2">{index + 1}</td>
                  <td className="border border-slate-200 px-2 py-2 font-medium">{item.name}</td>
                  <td className="border border-slate-200 px-2 py-2">{item.skuOrImei || '—'}</td>
                  <td className="border border-slate-200 px-2 py-2 text-right">{item.qty}</td>
                  <td className="border border-slate-200 px-2 py-2 text-right">{formatVnd(item.unitPrice)}</td>
                  <td className="border border-slate-200 px-2 py-2 text-right font-semibold">{formatVnd(item.qty * item.unitPrice)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <section className="space-y-1 px-5 pb-4 text-right text-xs sm:px-8">
          <div className="flex justify-end gap-6"><span>Tạm tính</span><strong>{formatVnd(snapshot.subtotal)}</strong></div>
          <div className="flex justify-end gap-6"><span>Giảm giá</span><strong>-{formatVnd(snapshot.discount)}</strong></div>
          <div className="flex justify-end gap-6"><span>Thuế VAT ({snapshot.taxRatePercent}%)</span><strong>{formatVnd(snapshot.taxAmount)}</strong></div>
          <div className="flex justify-end gap-6 border-t border-slate-200 pt-2 text-base font-extrabold text-emerald-700">
            <span>Tổng cộng</span><span>{formatVnd(snapshot.total)}</span>
          </div>
        </section>

        {snapshot.note && (
          <section className="border-t border-slate-200 px-5 py-4 text-xs sm:px-8">
            <strong>Ghi chú / Điều khoản</strong>
            <p className="mt-1 whitespace-pre-wrap text-slate-600">{snapshot.note}</p>
          </section>
        )}
        <footer className="border-t border-slate-200 bg-slate-50 px-5 py-3 text-center text-[10px] text-slate-500 sm:px-8">
          Báo giá điện tử được tạo từ 2KCom ERP
        </footer>
      </article>
    </div>
  );
};
