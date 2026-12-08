import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Wifi,
  WifiOff,
  Smartphone,
  Laptop,
  Tablet,
  Globe,
  Copy,
  Check,
  RefreshCw,
  UploadCloud,
  DownloadCloud,
  KeyRound,
  Unplug,
  ShieldCheck,
  Clock,
} from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';
import { useErpStore } from '../../store/useErpStore';
import { StaffAccountPublic } from '../../types/erp';
import { hasPermission } from '../../utils/permissions';
import { formatDateTime } from '../../utils/format';

export const MultiDeviceSyncView: React.FC = () => {
  const {
    storeId,
    currentUser,
    currentDeviceId,
    wsConnected,
    syncRevision,
    lastSyncedAt,
    lastSyncedBy,
    connectedDevices,
    pairingCodes,
    appUrlHint,
    pushErpStateToSync,
    pullErpStateFromServer,
    refreshConnectedDevices,
    fetchStaffAccounts,
    createDevicePairingCode,
    revokeConnectedDevice,
  } = useAuthStore();
  const { state, notify } = useErpStore();

  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedCode, setCopiedCode] = useState('');
  const [busySync, setBusySync] = useState(false);

  const [accounts, setAccounts] = useState<StaffAccountPublic[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [creatingPair, setCreatingPair] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const canManageDevices = hasPermission(currentUser, 'action:manage_devices_sync');
  const canManageAccounts = hasPermission(currentUser, 'action:manage_staff_accounts');

  const remoteUrl = useMemo(() => {
    const origin =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : appUrlHint || '';
    if (!origin || !storeId) return '';
    const url = new URL(origin);
    url.searchParams.set('storeId', storeId);
    return url.toString();
  }, [appUrlHint, storeId]);

  useEffect(() => {
    if (!remoteUrl) return;
    let active = true;
    QRCode.toDataURL(remoteUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#0b111b', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        // ignore QR error
      });
    return () => {
      active = false;
    };
  }, [remoteUrl]);

  useEffect(() => {
    void refreshConnectedDevices();
    const timer = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, [refreshConnectedDevices]);

  useEffect(() => {
    if (!canManageAccounts && !canManageDevices) return;
    void fetchStaffAccounts().then((list) => {
      setAccounts(list);
      if (list.length > 0 && !selectedAccountId) {
        setSelectedAccountId(list[0].id);
      }
    });
  }, [canManageAccounts, canManageDevices, fetchStaffAccounts, selectedAccountId]);

  const handleCopyUrl = async () => {
    if (!remoteUrl) return;
    try {
      await navigator.clipboard.writeText(remoteUrl);
      setCopiedUrl(true);
      notify('Đã sao chép đường link kết nối từ xa');
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      notify('Không thể sao chép tự động, hãy bôi đen link bên trên', 'error');
    }
  };

  const handleManualPush = async () => {
    setBusySync(true);
    try {
      const ok = await pushErpStateToSync(state);
      if (ok) {
        notify('Đã đẩy toàn bộ dữ liệu hiện tại lên máy chủ & các thiết bị khác');
        await refreshConnectedDevices();
      } else {
        notify('Không thể đẩy dữ liệu lên máy chủ', 'error');
      }
    } finally {
      setBusySync(false);
    }
  };

  const handleManualPull = async () => {
    setBusySync(true);
    try {
      const pulled = await pullErpStateFromServer();
      if (pulled) {
        notify('Đã tải bản dữ liệu mới nhất từ máy chủ về thiết bị này');
      } else {
        notify('Máy chủ chưa có dữ liệu đồng bộ mới hơn', 'info');
      }
      await refreshConnectedDevices();
    } finally {
      setBusySync(false);
    }
  };

  const handleCreatePairCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetAccId = selectedAccountId || currentUser?.id;
    if (!targetAccId) return;
    setCreatingPair(true);
    try {
      const res = await createDevicePairingCode(targetAccId);
      if (res.ok && res.pairing) {
        notify(`Đã tạo mã ghép nối 6 số: ${res.pairing.code} (hiệu lực 5 phút)`);
      } else {
        notify(res.error || 'Không tạo được mã ghép nối', 'error');
      }
    } finally {
      setCreatingPair(false);
    }
  };

  const deviceIcon = (type: 'desktop' | 'mobile' | 'tablet') => {
    if (type === 'mobile') return <Smartphone className="h-4 w-4 text-sky-400" />;
    if (type === 'tablet') return <Tablet className="h-4 w-4 text-amber-400" />;
    return <Laptop className="h-4 w-4 text-emerald-400" />;
  };

  const onlineCount = connectedDevices.filter((d) => d.online).length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <Globe className="h-5 w-5 text-emerald-400" />
            <span>Kết nối Nhiều thiết bị · Làm việc Mọi nơi</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Đồng bộ trực tuyến Real-time qua WebSocket trên điện thoại, laptop, máy tính quầy dù ở cửa hàng, đi kèo ngoài hay ở nhà
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              wsConnected
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
            }`}
          >
            {wsConnected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            <span>{wsConnected ? 'Đang kết nối Real-time' : 'Đang kết nối lại...'}</span>
          </span>
          <button
            type="button"
            onClick={() => void refreshConnectedDevices()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:border-amber-500"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {/* Top Grid: Sync Status + Remote QR Link + Pairing Code Generator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Column 1: Remote Access URL + QR Code */}
        <div className="lg:col-span-5 rounded-xl border border-emerald-500/35 bg-white dark:bg-[#111927] p-5 space-y-4 text-xs">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-emerald-400" />
              <span>Quét QR hoặc mở Link từ bất kỳ đâu</span>
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Dùng camera điện thoại quét mã QR hoặc gửi đường link dưới đây để mở ứng dụng qua Wi-Fi hoặc 4G/5G ở mọi nơi.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-4">
            <div className="rounded-xl bg-white p-2.5 border border-slate-200 shrink-0">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="QR kết nối thiết bị 2KCom"
                  className="h-32 w-32 object-contain"
                />
              ) : (
                <div className="h-32 w-32 flex items-center justify-center text-[11px] text-slate-400">
                  Đang tạo QR...
                </div>
              )}
            </div>

            <div className="flex-1 min-w-0 space-y-2.5 w-full">
              <div className="text-[11px] font-semibold text-slate-400">
                Địa chỉ truy cập (ID cửa hàng:{' '}
                <code className="font-mono text-sky-300">{storeId}</code>):
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] px-3 py-2 font-mono text-[11px] text-sky-400 break-all">
                {remoteUrl}
              </div>
              <button
                type="button"
                onClick={handleCopyUrl}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 font-semibold text-slate-950 hover:bg-amber-400"
              >
                {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedUrl ? 'Đã sao chép đường link' : 'Sao chép Link kết nối từ xa'}</span>
              </button>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Mẹo: Trên điện thoại có thể bấm <strong>Thêm vào màn hình chính (PWA)</strong> để dùng như ứng dụng độc lập.
              </p>
            </div>
          </div>
        </div>

        {/* Column 2: Cloud Real-time Sync Status */}
        <div className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-5 space-y-4 text-xs">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-sky-400" />
              <span>Trạng thái Đồng bộ</span>
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Mọi phiếu sửa, đơn POS, kèo chat và tồn kho tự đồng bộ ngay giữa các máy
            </p>
          </div>

          <div className="space-y-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-3">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Phiên bản dữ liệu:</span>
              <span className="font-mono font-bold text-amber-400 tabular-nums">
                #{syncRevision}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Thiết bị đang online:</span>
              <span className="font-mono font-bold text-emerald-400 tabular-nums">
                {onlineCount} / {connectedDevices.length}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400 shrink-0">Đồng bộ gần nhất:</span>
              <span className="font-mono text-[11px] text-slate-200 truncate">
                {lastSyncedAt ? formatDateTime(lastSyncedAt) : 'Chưa đồng bộ'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400 shrink-0">Cập nhật bởi:</span>
              <span className="font-semibold text-sky-300 truncate">
                {lastSyncedBy || currentUser?.staffName || '—'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2">
            <button
              type="button"
              disabled={busySync}
              onClick={handleManualPush}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <UploadCloud className="h-3.5 w-3.5" />
              <span>Đẩy dữ liệu lên Server ngay</span>
            </button>
            <button
              type="button"
              disabled={busySync}
              onClick={handleManualPull}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-2 font-semibold text-sky-300 hover:bg-sky-500/20 disabled:opacity-50"
            >
              <DownloadCloud className="h-3.5 w-3.5" />
              <span>Tải dữ liệu mới nhất về máy</span>
            </button>
          </div>
        </div>

        {/* Column 3: Quick 6-digit Device Pairing Code Generator */}
        <div className="lg:col-span-4 rounded-xl border border-amber-500/35 bg-white dark:bg-[#111927] p-5 space-y-4 text-xs">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-amber-400" />
              <span>Cấp Mã ghép nối 6 số (1 lần)</span>
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Tạo mã 6 số để nhân viên đăng nhập nhanh trên điện thoại hoặc laptop mới mà không cần đọc mật khẩu qua tin nhắn.
            </p>
          </div>

          {canManageDevices ? (
            <form onSubmit={handleCreatePairCode} className="space-y-3">
              <div>
                <label className="block font-medium text-slate-400 mb-1">
                  Chọn tài khoản nhân viên cần ghép thiết bị
                </label>
                <select
                  value={selectedAccountId}
                  onChange={(e) => setSelectedAccountId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2"
                >
                  {accounts.length > 0 ? (
                    accounts
                      .filter((a) => a.active)
                      .map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.staffName} (@{acc.username} · {acc.role})
                        </option>
                      ))
                  ) : (
                    <option value={currentUser?.id || ''}>
                      {currentUser?.staffName} (@{currentUser?.username})
                    </option>
                  )}
                </select>
              </div>
              <button
                type="submit"
                disabled={creatingPair}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Tạo mã ghép nối 6 số (5 phút)</span>
              </button>
            </form>
          ) : (
            <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-800 p-4 text-slate-400 text-center">
              Tài khoản của bạn không có quyền tạo mã ghép nối cho thiết bị khác. Hãy liên hệ Quản trị viên để được cấp mã.
            </div>
          )}

          {pairingCodes.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="text-[11px] font-semibold text-slate-400">
                Mã đang chờ sử dụng:
              </div>
              {pairingCodes.map((p) => {
                const remainSec = Math.max(
                  0,
                  Math.floor((new Date(p.expiresAt).getTime() - nowMs) / 1000)
                );
                const mins = Math.floor(remainSec / 60);
                const secs = remainSec % 60;
                return (
                  <div
                    key={p.code}
                    className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-base font-bold tracking-[0.25em] text-amber-300">
                        {p.code}
                      </div>
                      <div className="text-[11px] text-slate-300 truncate">
                        {p.targetStaffName} (@{p.targetUsername}) · còn{' '}
                        <span className="font-mono">
                          {mins}:{String(secs).padStart(2, '0')}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(p.code);
                        setCopiedCode(p.code);
                        window.setTimeout(() => setCopiedCode(''), 1500);
                      }}
                      className="rounded-md border border-amber-500/40 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20 shrink-0"
                    >
                      {copiedCode === p.code ? 'Đã chép' : 'Sao chép'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Connected Devices Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-5 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Danh sách Thiết bị đã kết nối ({connectedDevices.length})
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Theo dõi thời gian thực từng máy tính quầy, laptop và điện thoại nhân viên đang đăng nhập
            </p>
          </div>
        </div>

        {connectedDevices.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-800 py-8 text-center text-slate-400">
            Chưa ghi nhận thiết bị nào đang kết nối.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-400 bg-slate-50/70 dark:bg-[#0e1523]">
                  <th className="py-2.5 px-3">THIẾT BỊ</th>
                  <th className="py-2.5 px-3">NHÂN VIÊN ĐĂNG NHẬP</th>
                  <th className="py-2.5 px-3">MÀN HÌNH ĐANG MỞ</th>
                  <th className="py-2.5 px-3">TRẠNG THÁI</th>
                  <th className="py-2.5 px-3">HOẠT ĐỘNG CUỐI</th>
                  <th className="py-2.5 px-3 text-right">QUẢN LÝ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {connectedDevices.map((dev) => {
                  const isMe = dev.deviceId === currentDeviceId;
                  return (
                    <tr
                      key={dev.deviceId}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/35"
                    >
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] shrink-0">
                            {deviceIcon(dev.deviceType)}
                          </div>
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                              <span>{dev.deviceName}</span>
                              {isMe && (
                                <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-400">
                                  Thiết bị này
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400">
                              ID: {dev.deviceId} · IP: {dev.ipHint || 'Trực tuyến'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-amber-400">{dev.staffName}</div>
                        <div className="text-[11px] text-slate-400">
                          @{dev.username} · {dev.role}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] text-sky-400">
                        {dev.activeTab || 'overview'}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                            dev.online
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                              : 'border-slate-500/40 bg-slate-500/15 text-slate-400'
                          }`}
                        >
                          {dev.online ? 'Đang Online' : 'Tạm ẩn / Ngoại tuyến'}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {formatDateTime(dev.lastSeenAt)}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right">
                        {canManageDevices && !isMe && (
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await revokeConnectedDevice(dev.deviceId);
                              if (ok) {
                                notify(`Đã ngắt kết nối thiết bị ${dev.deviceName}`, 'info');
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/15"
                          >
                            <Unplug className="h-3 w-3" />
                            <span>Ngắt kết nối</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
