import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  UserCheck,
  KeyRound,
  Lock,
  Smartphone,
  Laptop,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Store,
} from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';
import {
  createStoreId,
  detectDeviceMetadata,
  normalizeStoreId,
} from '../../utils/authSession';

export const LoginGate: React.FC = () => {
  const {
    storeId,
    selectStore,
    loadingAuth,
    needsBootstrap,
    usingDefaultAdminPassword,
    envPasscodeConfigured,
    authNotice,
    bootstrapAdmin,
    loginWithCredentials,
    loginWithPairingCode,
  } = useAuthStore();

  const defaultMeta = detectDeviceMetadata();

  // First-run Admin bootstrap form
  const [adminName, setAdminName] = useState('Nguyễn Hưng');
  const [adminUser, setAdminUser] = useState('admin');
  const [adminPass, setAdminPass] = useState('');
  const [adminConfirm, setAdminConfirm] = useState('');

  // Employee credential or pairing login
  const [loginMode, setLoginMode] = useState<'credentials' | 'pairing'>('credentials');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [pairingCode, setPairingCode] = useState('');
  const [deviceName, setDeviceName] = useState(defaultMeta.deviceName);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [storeIdInput, setStoreIdInput] = useState('');
  const [copiedStoreId, setCopiedStoreId] = useState(false);

  useEffect(() => {
    setStoreIdInput(storeId);
  }, [storeId]);

  useEffect(() => {
    if (usingDefaultAdminPassword && !username) {
      setUsername('admin');
    }
  }, [usingDefaultAdminPassword, username]);

  const handleBootstrapSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (adminPass.length < 6) {
      setErrorMsg('Mật khẩu quản trị cần tối thiểu 6 ký tự.');
      return;
    }
    if (adminPass !== adminConfirm) {
      setErrorMsg('Mật khẩu xác nhận không khớp.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await bootstrapAdmin({
        staffName: adminName.trim(),
        username: adminUser.trim().toLowerCase(),
        password: adminPass,
        deviceName: deviceName.trim(),
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'Không thể khởi tạo tài khoản quản trị');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      if (loginMode === 'credentials') {
        const res = await loginWithCredentials({
          username: username.trim().toLowerCase(),
          password,
          deviceName: deviceName.trim(),
        });
        if (!res.ok) {
          setErrorMsg(res.error || 'Sai tên đăng nhập hoặc mật khẩu');
        }
      } else {
        const res = await loginWithPairingCode({
          code: pairingCode.trim(),
          deviceName: deviceName.trim(),
        });
        if (!res.ok) {
          setErrorMsg(res.error || 'Mã ghép nối không hợp lệ hoặc đã hết hạn');
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinStore = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const normalized = normalizeStoreId(storeIdInput);
    if (!normalized) {
      setErrorMsg('ID cửa hàng cần từ 6–64 ký tự chữ, số, dấu gạch ngang hoặc gạch dưới.');
      return;
    }
    if (!selectStore(normalized)) {
      setErrorMsg('Không thể lưu ID cửa hàng trên thiết bị này.');
    }
  };

  const handleCreateStore = () => {
    setErrorMsg('');
    try {
      const id = createStoreId();
      if (!selectStore(id)) {
        setErrorMsg('Không thể lưu ID cửa hàng trên thiết bị này.');
        return;
      }
      setStoreIdInput(id);
    } catch {
      setErrorMsg('Trình duyệt không hỗ trợ tạo ID cửa hàng an toàn.');
    }
  };

  const handleCopyStoreId = async () => {
    if (!storeId) return;
    try {
      await navigator.clipboard.writeText(storeId);
      setCopiedStoreId(true);
      window.setTimeout(() => setCopiedStoreId(false), 2000);
    } catch {
      setErrorMsg('Không thể sao chép tự động. Hãy chọn và sao chép ID cửa hàng.');
    }
  };

  const handleChangeStore = () => {
    setErrorMsg('');
    setStoreIdInput('');
    selectStore('');
  };

  if (!storeId) {
    return (
      <div className="min-h-screen bg-[#0a0e17] bg-grid-tech text-[#e8edf5] flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md space-y-5">
          <div className="text-center space-y-3">
            <img
              src="/logo-2kcom.png"
              alt="2KCom Laptop Repair Logo"
              className="mx-auto h-20 w-20 rounded-2xl object-cover ring-2 ring-cyan-400/50 shadow-[0_0_28px_rgba(0,212,255,0.28)]"
            />
            <div>
              <h1 className="text-2xl font-bold tracking-tight brand-gradient-text">2KCom ERP</h1>
              <p className="text-xs text-[#8b9dc3] mt-1">
                Mỗi ID là một cửa hàng riêng, dữ liệu và tài khoản không dùng chung.
              </p>
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200 flex items-start gap-2.5">
              <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form
            onSubmit={handleJoinStore}
            className="tech-card tech-stripe-top rounded-2xl border border-cyan-500/20 bg-[#0d1321] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start gap-3 border-b border-cyan-500/15 pb-4">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-400 ring-1 ring-cyan-400/30">
                <Store className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-white">Kết nối cửa hàng</h2>
                <p className="text-[11px] text-[#8b9dc3] mt-0.5">
                  Nhập ID cửa hàng đã được chia sẻ, hoặc tạo ID mới cho cửa hàng của bạn.
                </p>
              </div>
            </div>

            <div>
              <label className="block font-medium text-slate-300 mb-1 text-xs">
                ID cửa hàng
              </label>
              <input
                type="text"
                value={storeIdInput}
                onChange={(e) => setStoreIdInput(e.target.value)}
                maxLength={64}
                placeholder="Ví dụ: store_..."
                className="w-full rounded-lg border border-cyan-500/25 bg-[#060911] px-3.5 py-2.5 text-sm font-mono text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="btn-tech-primary w-full inline-flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold"
            >
              <ArrowRight className="h-4 w-4" />
              <span>Tiếp tục với ID này</span>
            </button>
            <button
              type="button"
              onClick={handleCreateStore}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-cyan-400/40 bg-cyan-500/10 py-3 text-sm font-semibold text-cyan-300 hover:bg-cyan-500/20 transition-colors"
            >
              <Store className="h-4 w-4" />
              <span>Tạo cửa hàng mới</span>
            </button>
          </form>

          <p className="text-center text-[11px] text-slate-500">
            Các chi nhánh cùng một cửa hàng dùng chung ID; cửa hàng độc lập cần tạo ID khác.
          </p>
        </div>
      </div>
    );
  }

  if (loadingAuth) {
    return (
      <div className="min-h-screen bg-[#0a0e17] bg-grid-tech text-[#e8edf5] flex items-center justify-center p-6">
        <div className="flex items-center gap-3 rounded-xl border border-cyan-500/25 bg-[#0d1321] px-5 py-4 text-sm shadow-2xl">
          <Loader2 className="h-5 w-5 animate-spin text-cyan-400" />
          <span>Đang kiểm tra trạng thái đăng nhập &amp; đồng bộ thiết bị...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0a0e17] bg-grid-tech text-[#e8edf5] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md space-y-5">
        {/* Brand Header */}
        <div className="text-center space-y-3">
          <img
            src="/logo-2kcom.png"
            alt="2KCom Laptop Repair Logo"
            className="mx-auto h-20 w-20 rounded-2xl object-cover ring-2 ring-cyan-400/50 shadow-[0_0_28px_rgba(0,212,255,0.28)]"
          />
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">
              <span className="brand-gradient-text">2KCom ERP</span> · Hệ thống Quản lý &amp; Kết nối Đa thiết bị
            </h1>
            <p className="text-xs text-[#8b9dc3] mt-1">
              Đăng nhập bằng tài khoản nhân viên do Quản trị viên cấp · Đồng bộ tức thì mọi nơi
            </p>
          </div>
        </div>

        {(authNotice || errorMsg) && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200 flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{errorMsg || authNotice}</span>
          </div>
        )}

        {needsBootstrap ? (
          <form
            onSubmit={handleBootstrapSubmit}
            className="rounded-2xl border border-amber-500/40 bg-[#111927] p-6 space-y-4 shadow-2xl"
          >
            <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2.5 text-[11px] text-sky-100 flex items-center justify-between gap-2">
              <span className="min-w-0">
                ID cửa hàng: <code className="font-mono break-all">{storeId}</code>
              </span>
              <button
                type="button"
                onClick={() => void handleCopyStoreId()}
                disabled={submitting}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-sky-500/40 px-2 py-1 font-semibold hover:bg-sky-500/20"
              >
                {copiedStoreId ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                <span>{copiedStoreId ? 'Đã chép' : 'Sao chép ID'}</span>
              </button>
              <button
                type="button"
                onClick={handleChangeStore}
                disabled={submitting}
                className="shrink-0 rounded-md border border-sky-500/40 px-2 py-1 font-semibold hover:bg-sky-500/20 disabled:opacity-50"
              >
                Đổi
              </button>
            </div>
            <div className="flex items-start gap-3 border-b border-slate-800 pb-4">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-white">
                  Thiết lập Quản trị viên đầu tiên
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Biểu mẫu này chỉ mở duy nhất lần đầu để bạn giữ quyền chủ cửa hàng và tạo tài khoản phân quyền cho nhân viên.
                </p>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-300 mb-1">
                  Họ tên Quản trị viên *
                </label>
                <input
                  type="text"
                  required
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  placeholder="VD: Nguyễn Hưng"
                  className="w-full rounded-lg border border-slate-700 bg-[#0e1523] px-3.5 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-300 mb-1">
                  Tên đăng nhập (không dấu) *
                </label>
                <input
                  type="text"
                  required
                  pattern="[a-zA-Z0-9._-]{3,32}"
                  value={adminUser}
                  onChange={(e) => setAdminUser(e.target.value)}
                  placeholder="admin"
                  className="w-full rounded-lg border border-slate-700 bg-[#0e1523] px-3.5 py-2.5 text-sm font-mono text-white focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-300 mb-1">
                    Mật khẩu (≥ 6 ký tự) *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={adminPass}
                    onChange={(e) => setAdminPass(e.target.value)}
                    placeholder="••••••"
                    className="w-full rounded-lg border border-slate-700 bg-[#0e1523] px-3.5 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-300 mb-1">
                    Nhập lại mật khẩu *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={adminConfirm}
                    onChange={(e) => setAdminConfirm(e.target.value)}
                    placeholder="••••••"
                    className="w-full rounded-lg border border-slate-700 bg-[#0e1523] px-3.5 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-300 mb-1">
                  Tên thiết bị hiện tại
                </label>
                <input
                  type="text"
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                  placeholder="Máy chủ Quầy thu ngân"
                  className="w-full rounded-lg border border-slate-700 bg-[#0e1523] px-3.5 py-2 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-60 transition-colors"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              <span>Khởi tạo Quản trị viên &amp; Vào hệ thống</span>
            </button>
          </form>
        ) : (
          <form
            onSubmit={handleLoginSubmit}
            className="rounded-2xl border border-slate-800 bg-[#111927] p-6 space-y-4 shadow-2xl"
          >
            <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2.5 text-[11px] text-sky-100 flex items-center justify-between gap-2">
              <span className="min-w-0">
                ID cửa hàng: <code className="font-mono break-all">{storeId}</code>
              </span>
              <button
                type="button"
                onClick={handleChangeStore}
                disabled={submitting}
                className="shrink-0 rounded-md border border-sky-500/40 px-2 py-1 font-semibold hover:bg-sky-500/20"
              >
                Đổi cửa hàng
              </button>
            </div>
            {/* Mode Switcher */}
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-800 bg-[#0e1523] p-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setLoginMode('credentials');
                  setErrorMsg('');
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 font-semibold transition-colors ${
                  loginMode === 'credentials'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <UserCheck className="h-3.5 w-3.5" />
                <span>Tài khoản Nhân viên</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoginMode('pairing');
                  setErrorMsg('');
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 font-semibold transition-colors ${
                  loginMode === 'pairing'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>Mã ghép nối 6 số</span>
              </button>
            </div>

            {loginMode === 'credentials' ? (
              <div className="space-y-3 text-xs">
                {usingDefaultAdminPassword && (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-[11px] text-amber-200 space-y-0.5">
                    <div className="font-semibold text-amber-300">
                      Tài khoản đăng nhập lần đầu (Quản trị viên)
                    </div>
                    <div>
                      Tên đăng nhập: <strong className="font-mono text-white">admin</strong> · Mật khẩu mặc định:{' '}
                      <strong className="font-mono text-white">admin123</strong>
                    </div>
                    <div className="text-amber-200/80">
                      Khuyến nghị đổi mật khẩu sau khi đăng nhập tại góc trên bên phải.
                    </div>
                  </div>
                )}

                <div>
                  <label className="block font-medium text-slate-300 mb-1">
                    Tên đăng nhập
                  </label>
                  <div className="relative">
                    <UserCheck className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      autoFocus
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="VD: admin hoặc ktv.tuan"
                      className="w-full rounded-lg border border-slate-700 bg-[#0e1523] pl-9 pr-3.5 py-2.5 text-sm font-mono text-white focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-slate-300 mb-1">
                    Mật khẩu
                  </label>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={usingDefaultAdminPassword ? 'Mặc định lần đầu: admin123' : 'Nhập mật khẩu được cấp'}
                      className="w-full rounded-lg border border-slate-700 bg-[#0e1523] pl-9 pr-3.5 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2.5 text-[11px] text-sky-200">
                  Nhập mã 6 số do Quản trị viên tạo trong mục <strong>Kết nối nhiều thiết bị</strong> (hiệu lực 5 phút, dùng 1 lần) để đăng nhập nhanh trên điện thoại hoặc laptop từ xa.
                </div>
                <div>
                  <label className="block font-medium text-slate-300 mb-1">
                    Mã ghép nối 6 chữ số
                  </label>
                  <div className="relative">
                    <KeyRound className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      maxLength={6}
                      inputMode="numeric"
                      value={pairingCode}
                      onChange={(e) => setPairingCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000"
                      className="w-full rounded-lg border border-slate-700 bg-[#0e1523] pl-9 pr-3.5 py-2.5 text-lg tracking-[0.35em] font-mono font-bold text-amber-400 focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="text-xs">
              <label className="block font-medium text-slate-400 mb-1">
                Tên nhận diện thiết bị này
              </label>
              <div className="relative">
                <Laptop className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                  placeholder="VD: iPhone Anh Tuấn / Laptop Quầy"
                  className="w-full rounded-lg border border-slate-700 bg-[#0e1523] pl-9 pr-3.5 py-2 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-60 transition-colors"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowRight className="h-4 w-4" />
              )}
              <span>
                {loginMode === 'credentials'
                  ? 'Đăng nhập & Đồng bộ thiết bị'
                  : 'Kết nối thiết bị bằng mã 6 số'}
              </span>
            </button>

            {envPasscodeConfigured && (
              <p className="text-[11px] text-center text-slate-500">
                Hỗ trợ mật khẩu quản trị dự phòng từ cấu hình máy chủ (ADMIN_BOOT_PASSCODE).
              </p>
            )}
          </form>
        )}

        <p className="text-center text-[11px] text-slate-500">
          Khách hàng quét mã QR trên phiếu máy vẫn tra cứu tình trạng sửa chữa &amp; bảo hành không cần đăng nhập.
        </p>
      </div>
    </div>
  );
};
