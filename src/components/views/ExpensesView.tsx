import React, { useState } from 'react';
import { Receipt, Plus, Trash2 } from 'lucide-react';
import { RepairExpense } from '../../types/erp';
import { useErpStore } from '../../store/useErpStore';
import { formatDateTime, formatVnd } from '../../utils/format';

export const ExpensesView: React.FC = () => {
  const { state, addExpense, deleteExpense } = useErpStore();

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<RepairExpense['category']>('Vật tư tiêu hao');
  const [amount, setAmount] = useState(100000);
  const [ticketCode, setTicketCode] = useState('');
  const [note, setNote] = useState('');

  const totalExpense = state.expenses.reduce((s, e) => s + e.amount, 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || amount <= 0) return;
    addExpense({
      title: title.trim(),
      category,
      amount,
      ticketCode: ticketCode.trim() || undefined,
      note: note.trim(),
    });
    setTitle('');
    setTicketCode('');
    setNote('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Chi phí sửa chữa &amp; Vận hành
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Ghi nhận vật tư tiêu hao, cước vận chuyển và chi phí phát sinh được khấu trừ vào lợi nhuận ròng
          </p>
        </div>
        <div className="rounded-xl border border-rose-500/35 bg-white dark:bg-[#111927] px-4 py-2.5 text-xs">
          <span className="text-slate-400">Tổng chi phí: </span>
          <strong className="font-mono text-rose-400 tabular-nums">{formatVnd(totalExpense)}</strong>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-5 space-y-3 text-xs"
        >
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <Plus className="h-4 w-4 text-amber-400" />
            <span>Thêm khoản chi mới</span>
          </h2>
          <div>
            <label className="block font-medium text-slate-400 mb-1">Nội dung chi *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Keo tản nhiệt MX4, ship Grab..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-medium text-slate-400 mb-1">Nhóm chi phí</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as RepairExpense['category'])}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-2.5 py-2"
              >
                <option value="Vật tư tiêu hao">Vật tư tiêu hao</option>
                <option value="Linh kiện ngoài">Linh kiện ngoài</option>
                <option value="Vận chuyển">Vận chuyển</option>
                <option value="Bảo hành">Bảo hành</option>
                <option value="Khác">Khác</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Số tiền (đ)</label>
              <input
                type="number"
                min={1000}
                step={5000}
                required
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2 font-mono tabular-nums"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-400 mb-1">Mã phiếu liên quan (tuỳ chọn)</label>
            <input
              type="text"
              value={ticketCode}
              onChange={(e) => setTicketCode(e.target.value)}
              placeholder="SC-261204-001"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-400 mb-1">Ghi chú</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2"
            />
          </div>
          <button
            type="submit"
            className="w-full rounded-lg bg-amber-500 py-2.5 font-semibold text-slate-950 hover:bg-amber-400"
          >
            Lưu khoản chi
          </button>
        </form>

        <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-5 space-y-3">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <Receipt className="h-4 w-4 text-rose-400" />
            <span>Danh sách chi phí ({state.expenses.length})</span>
          </h2>
          <div className="space-y-2">
            {state.expenses.map((exp) => (
              <div
                key={exp.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] p-3 text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">{exp.title}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {exp.category}
                    {exp.ticketCode ? ` · Phiếu ${exp.ticketCode}` : ''}
                    {exp.note ? ` · ${exp.note}` : ''} · {formatDateTime(exp.createdAt)}
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono font-bold text-rose-400 tabular-nums">
                    -{formatVnd(exp.amount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => deleteExpense(exp.id)}
                    className="rounded p-1 text-slate-400 hover:text-rose-400"
                    aria-label="Xoá khoản chi"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
