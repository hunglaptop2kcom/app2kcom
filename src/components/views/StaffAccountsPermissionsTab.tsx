import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldCheck,
  UserPlus,
  KeyRound,
  Lock,
  Unlock,
  Trash2,
  Edit3,
  Check,
  RefreshCw,
} from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';
import { useErpStore } from '../../store/useErpStore';
import { AppPermission, StaffAccountPublic, StaffMember } from '../../types/erp';
import {
  PERMISSION_CATALOG,
  getDefaultPermissionsForRole,
} from '../../utils/permissions';
import { formatDateTime } from '../../utils/format';
import { Modal } from '../common/Modal';

export const StaffAccountsPermissionsTab: React.FC = () => {
  const {
    currentUser,
    fetchStaffAccounts,
    createStaffAccount,
    updateStaffAccount,
    deleteStaffAccount,
  } = useAuthStore();
  const { state, addStaff, notify } = useErpStore();

  const [accounts, setAccounts] = useState<StaffAccountPublic[]>([]);
  const [loading, setLoading] = useState(false);

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<StaffAccountPublic | null>(null);
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [staffNameInput, setStaffNameInput] = useState('');
  const [roleInput, setRoleInput] = useState<StaffMember['role']>('Kỹ thuật viên');
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [activeInput, setActiveInput] = useState(true);
  const [permissionsInput, setPermissionsInput] = useState<AppPermission[]>(
    getDefaultPermissionsForRole('Kỹ thuật viên')
  );
  const [saving, setSaving] = useState(false);

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchStaffAccounts();
      setAccounts(list);
    } finally {
      setLoading(false);
    }
  }, [fetchStaffAccounts]);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  const openCreateModal = () => {
    setEditingAccount(null);
    const staffWithoutAcc = state.staff.find(
      (s) => !accounts.some((a) => a.staffId === s.id || a.staffName === s.name)
    );
    const chosen = staffWithoutAcc || state.staff[0];
    setSelectedStaffId(chosen?.id || 'NEW');
    setStaffNameInput(chosen?.name || '');
    const r: StaffMember['role'] = chosen?.role || 'Kỹ thuật viên';
    setRoleInput(r);
    setUsernameInput(
      chosen
        ? chosen.name
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/đ/g, 'd')
            .replace(/Đ/g, 'D')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '.')
            .replace(/^\.+|\.+$/g, '')
            .slice(0, 24)
        : ''
    );
    setPasswordInput('');
    setActiveInput(true);
    setPermissionsInput(getDefaultPermissionsForRole(r));
    setModalOpen(true);
  };

  const openEditModal = (acc: StaffAccountPublic) => {
    setEditingAccount(acc);
    setSelectedStaffId(acc.staffId);
    setStaffNameInput(acc.staffName);
    setRoleInput(acc.role);
    setUsernameInput(acc.username);
    setPasswordInput('');
    setActiveInput(acc.active);
    setPermissionsInput([...acc.permissions]);
    setModalOpen(true);
  };

  const handleStaffPickerChange = (staffId: string) => {
    setSelectedStaffId(staffId);
    if (staffId === 'NEW') {
      setStaffNameInput('');
      return;
    }
    const found = state.staff.find((s) => s.id === staffId);
    if (found) {
      setStaffNameInput(found.name);
      setRoleInput(found.role);
      setPermissionsInput(getDefaultPermissionsForRole(found.role));
      if (!editingAccount) {
        setUsernameInput(
          found.name
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/đ/g, 'd')
            .replace(/Đ/g, 'D')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '.')
            .replace(/^\.+|\.+$/g, '')
            .slice(0, 24)
        );
      }
    }
  };

  const togglePermission = (perm: AppPermission) => {
    setPermissionsInput((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const applyRolePreset = (role: StaffMember['role']) => {
    setRoleInput(role);
    setPermissionsInput(getDefaultPermissionsForRole(role));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffNameInput.trim()) return;
    setSaving(true);
    try {
      if (editingAccount) {
        const res = await updateStaffAccount(editingAccount.id, {
          staffName: staffNameInput.trim(),
          role: roleInput,
          permissions: permissionsInput,
          active: activeInput,
          newPassword: passwordInput.trim() || undefined,
        });
        if (!res.ok) {
          notify(res.error || 'Không thể cập nhật tài khoản', 'error');
          return;
        }
        notify(`Đã cập nhật tài khoản & phân quyền cho ${staffNameInput.trim()}`);
      } else {
        let resolvedStaffId = selectedStaffId;
        if (selectedStaffId === 'NEW' || !state.staff.some((s) => s.id === selectedStaffId)) {
          resolvedStaffId = `st_${Date.now()}`;
          addStaff({
            name: staffNameInput.trim(),
            role: roleInput,
            phone: '',
            active: activeInput,
            specialty: 'Theo phân quyền',
            workStatus: 'idle',
            workStatusUpdatedAt: new Date().toISOString(),
            idleSince: new Date().toISOString(),
          });
        }
        const res = await createStaffAccount({
          staffId: resolvedStaffId,
          staffName: staffNameInput.trim(),
          role: roleInput,
          username: usernameInput.trim().toLowerCase(),
          password: passwordInput,
          permissions: permissionsInput,
          active: activeInput,
        });
        if (!res.ok) {
          notify(res.error || 'Không thể tạo tài khoản nhân viên', 'error');
          return;
        }
        notify(`Đã tạo tài khoản @${usernameInput.trim().toLowerCase()} cho ${staffNameInput.trim()}`);
      }
      setModalOpen(false);
      await loadAccounts();
    } finally {
      setSaving(false);
    }
  };

  const screenPerms = PERMISSION_CATALOG.filter((p) => p.group === 'screen');
  const actionPerms = PERMISSION_CATALOG.filter((p) => p.group === 'action');

  return (
    <div className="space-y-5">
      {/* Header card */}
      <div className="rounded-xl border border-emerald-500/35 bg-white dark:bg-[#111927] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span>Tài khoản Đăng nhập &amp; Tự chọn Phân quyền theo Nhân viên ({accounts.length})</span>
          </h2>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Quản trị viên tạo tài khoản riêng cho từng nhân viên và tự tick chọn từng màn hình / thao tác được phép truy cập
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadAccounts()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 font-medium hover:border-amber-500"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Tải lại</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 font-semibold text-slate-950 hover:bg-amber-400"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Tạo tài khoản Nhân viên</span>
          </button>
        </div>
      </div>

      {/* Accounts Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] overflow-hidden text-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-400 bg-slate-50/70 dark:bg-[#0e1523]">
                <th className="py-2.5 px-3">NHÂN VIÊN</th>
                <th className="py-2.5 px-3">TÊN ĐĂNG NHẬP</th>
                <th className="py-2.5 px-3">VAI TRÒ</th>
                <th className="py-2.5 px-3">PHÂN QUYỀN TỰ CHỌN</th>
                <th className="py-2.5 px-3">TRẠNG THÁI</th>
                <th className="py-2.5 px-3">ĐĂNG NHẬP CUỐI</th>
                <th className="py-2.5 px-3 text-right">THAO TÁC</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
              {accounts.map((acc) => (
                <tr key={acc.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/35">
                  <td className="py-3 px-3">
                    <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <span>{acc.staffName}</span>
                      {acc.isPrimaryAdmin && (
                        <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                          Quản trị gốc
                        </span>
                      )}
                      {currentUser?.id === acc.id && (
                        <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-400">
                          Bạn
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-3 font-mono font-semibold text-sky-400">
                    @{acc.username}
                  </td>
                  <td className="py-3 px-3 text-amber-400 font-medium">{acc.role}</td>
                  <td className="py-3 px-3">
                    <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                      {acc.isPrimaryAdmin
                        ? `${PERMISSION_CATALOG.length}/${PERMISSION_CATALOG.length} (Toàn quyền)`
                        : `${acc.permissions.length}/${PERMISSION_CATALOG.length} quyền`}
                    </span>
                    <div className="text-[10px] text-slate-400 truncate max-w-[260px]">
                      {acc.permissions
                        .slice(0, 4)
                        .map((k) => PERMISSION_CATALOG.find((p) => p.key === k)?.label || k)
                        .join(', ')}
                      {acc.permissions.length > 4 ? ` (+${acc.permissions.length - 4})` : ''}
                    </div>
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                        acc.active
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                          : 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {acc.active ? 'Đang hoạt động' : 'Đang khoá'}
                    </span>
                  </td>
                  <td className="py-3 px-3 font-mono text-[11px] text-slate-400">
                    {acc.lastLoginAt ? formatDateTime(acc.lastLoginAt) : 'Chưa đăng nhập'}
                  </td>
                  <td className="py-3 px-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(acc)}
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/20"
                      >
                        <Edit3 className="h-3 w-3" />
                        <span>Sửa quyền &amp; MK</span>
                      </button>
                      {!acc.isPrimaryAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await updateStaffAccount(acc.id, { active: !acc.active });
                              if (res.ok) {
                                notify(
                                  acc.active
                                    ? `Đã khoá tài khoản @${acc.username}`
                                    : `Đã mở khoá tài khoản @${acc.username}`,
                                  'info'
                                );
                                await loadAccounts();
                              }
                            }}
                            title={acc.active ? 'Khoá tài khoản' : 'Mở khoá'}
                            className="rounded-lg border border-slate-300 dark:border-slate-700 p-1.5 text-slate-400 hover:text-amber-400"
                          >
                            {acc.active ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await deleteStaffAccount(acc.id);
                              if (res.ok) {
                                notify(`Đã xoá tài khoản @${acc.username}`, 'info');
                                await loadAccounts();
                              } else {
                                notify(res.error || 'Không xoá được tài khoản', 'error');
                              }
                            }}
                            title="Xoá tài khoản"
                            className="rounded-lg border border-rose-500/40 p-1.5 text-rose-400 hover:bg-rose-500/15"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Account + Custom Permission Picker Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingAccount
            ? `Phân quyền & Tài khoản: ${editingAccount.staffName}`
            : 'Tạo Tài khoản Đăng nhập & Phân quyền Nhân viên'
        }
        subtitle="Chọn mẫu vai trò nhanh hoặc tự tick chọn từng màn hình và chức năng chi tiết"
        maxWidth="2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {!editingAccount && (
              <div>
                <label className="block font-medium text-slate-400 mb-1">
                  Chọn từ danh sách nhân sự
                </label>
                <select
                  value={selectedStaffId}
                  onChange={(e) => handleStaffPickerChange(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                >
                  {state.staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.role})
                    </option>
                  ))}
                  <option value="NEW">+ Tạo nhân sự mới đồng thời</option>
                </select>
              </div>
            )}

            <div>
              <label className="block font-medium text-slate-400 mb-1">
                Họ tên hiển thị *
              </label>
              <input
                type="text"
                required
                value={staffNameInput}
                onChange={(e) => setStaffNameInput(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-400 mb-1">
                Tên đăng nhập *
              </label>
              <input
                type="text"
                required
                disabled={Boolean(editingAccount)}
                pattern="[a-zA-Z0-9._-]{3,32}"
                value={usernameInput}
                onChange={(e) => setUsernameInput(e.target.value)}
                placeholder="VD: ktv.tuan"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-400 mb-1">
                {editingAccount ? 'Đổi mật khẩu mới (để trống nếu giữ nguyên)' : 'Mật khẩu đăng nhập (≥ 6 ký tự) *'}
              </label>
              <div className="relative">
                <KeyRound className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required={!editingAccount}
                  minLength={editingAccount ? undefined : 6}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder={editingAccount ? 'Nhập mật khẩu mới nếu muốn cấp lại' : '••••••'}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-8 pr-3 py-2"
                />
              </div>
            </div>
          </div>

          {/* Role Preset Quick Select */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-300">
                Mẫu vai trò &amp; bộ quyền gợi ý (bấm để điền nhanh, sau đó có thể tự chỉnh từng ô):
              </span>
              <span className="font-mono text-emerald-400 font-semibold">
                Đã chọn {permissionsInput.length}/{PERMISSION_CATALOG.length} quyền
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                ['Kỹ thuật viên', 'Bán hàng', 'Thủ kho', 'Quản trị hệ thống'] as StaffMember['role'][]
              ).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => applyRolePreset(r)}
                  className={`rounded-lg border px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                    roleInput === r
                      ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                      : 'border-slate-300 dark:border-slate-700 text-slate-400 hover:border-amber-500/40'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          {/* Granular Screen & Action Permissions */}
          {editingAccount?.isPrimaryAdmin ? (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-amber-200">
              Tài khoản Quản trị gốc luôn giữ toàn bộ 17/17 quyền để đảm bảo không bị khoá quyền điều hành.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[340px] overflow-y-auto pr-1">
              <div className="space-y-2">
                <div className="font-bold text-sky-400 uppercase tracking-wide text-[11px]">
                  1. Màn hình &amp; Khu vực được mở
                </div>
                {screenPerms.map((p) => {
                  const checked = permissionsInput.includes(p.key);
                  return (
                    <label
                      key={p.key}
                      className={`flex items-start gap-2.5 rounded-lg border p-2.5 cursor-pointer transition-colors ${
                        checked
                          ? 'border-emerald-500/40 bg-emerald-500/10'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0e1523]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => togglePermission(p.key)}
                        className="mt-0.5 accent-amber-500"
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {p.label}
                        </div>
                        <div className="text-[10px] text-slate-400">{p.description}</div>
                      </div>
                    </label>
                  );
                })}
              </div>

              <div className="space-y-2">
                <div className="font-bold text-amber-400 uppercase tracking-wide text-[11px]">
                  2. Thao tác nhạy cảm &amp; Quản trị
                </div>
                {actionPerms.map((p) => {
                  const checked = permissionsInput.includes(p.key);
                  return (
                    <label
                      key={p.key}
                      className={`flex items-start gap-2.5 rounded-lg border p-2.5 cursor-pointer transition-colors ${
                        checked
                          ? 'border-amber-500/40 bg-amber-500/10'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0e1523]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => togglePermission(p.key)}
                        className="mt-0.5 accent-amber-500"
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {p.label}
                        </div>
                        <div className="text-[10px] text-slate-400">{p.description}</div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {!editingAccount?.isPrimaryAdmin && (
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 cursor-pointer">
              <input
                type="checkbox"
                checked={activeInput}
                onChange={(e) => setActiveInput(e.target.checked)}
                className="accent-amber-500"
              />
              <span className="font-medium">Cho phép tài khoản này đăng nhập (Active)</span>
            </label>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium"
            >
              Huỷ
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-5 py-2 font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{editingAccount ? 'Lưu phân quyền & Tài khoản' : 'Tạo tài khoản nhân viên'}</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
