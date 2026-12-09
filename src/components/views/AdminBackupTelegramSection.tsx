import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Bot,
  CalendarClock,
  CheckCircle2,
  Cloud,
  Copy,
  Database,
  Download,
  ExternalLink,
  HardDrive,
  LogOut,
  RefreshCw,
  RotateCcw,
  Send,
  Server,
  ShieldCheck,
  Trash2,
  Unplug,
  Upload,
} from 'lucide-react';
import { useErpStore } from '../../store/useErpStore';
import { formatDateTime } from '../../utils/format';
import {
  deleteDriveBackup,
  downloadDriveBackup,
  DriveBackupFile,
  driveLogout,
  getCurrentDriveUser,
  getDriveAccessToken,
  googleDriveSignIn,
  initDriveAuth,
  listDriveBackups,
  overwriteDriveBackup,
} from '../../utils/googleDrive';
import { syncWorkspaceToFirestore } from '../../utils/firestoreSync';
import { isSafeHttpUrl } from '../../utils/urlSafety';
import {
  TELEGRAM_BOT_COMMANDS,
  buildFullCompanyTelegramReport,
} from '../../utils/companyTelegramReports';
import { authFetch } from '../../utils/authSession';
import { GOOGLE_DRIVE_APPS_SCRIPT_TEMPLATE } from '../../utils/googleAppsScriptTemplate';
import { useAuthStore } from '../../store/useAuthStore';
import { hasPermission } from '../../utils/permissions';
import { Modal } from '../common/Modal';

interface TelegramServerStatus {
  connected: boolean;
  hasToken?: boolean;
  source: 'env' | 'runtime' | 'none';
  chatId: string;
  botUsername: string;
  botName: string;
  maskedToken: string;
  pollingEnabled?: boolean;
  commandsRegistered?: boolean;
  commandsCount?: number;
  hasSyncedSnapshot?: boolean;
  lastCommandSummary?: string;
  lastPollingError?: string;
  connectionError?: string;
  webhookError?: string;
  webhookPendingUpdates?: number;
  lastWebhookUpdateAt?: string;
}

interface DetectedChat {
  id: string;
  title: string;
  type: string;
}

interface ServerBackupFile {
  name: string;
  sizeBytes: number;
  updatedAt: string;
}

type ConfirmAction =
  | { kind: 'restore-server'; filename: string }
  | { kind: 'delete-server'; filename: string }
  | { kind: 'overwrite-drive'; file: DriveBackupFile }
  | { kind: 'restore-drive'; file: DriveBackupFile }
  | { kind: 'delete-drive'; file: DriveBackupFile };

function formatFileSize(bytes?: number | string): string {
  const n = typeof bytes === 'string' ? Number(bytes) : bytes || 0;
  if (!n || Number.isNaN(n)) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export const AdminBackupTelegramSection: React.FC = () => {
  const {
    state,
    activeActor,
    updateSettings,
    sendTelegramReport,
    saveBackupToServer,
    saveBackupToDrive,
    importFullBackup,
    resetDemoData,
    notify,
  } = useErpStore();
  const { currentUser } = useAuthStore();
  const canDeleteOrRestore = hasPermission(currentUser, 'action:delete_records');
  const canConfigureDrive = hasPermission(currentUser, 'tab:admin');
  const appsScriptDriveConfigured = Boolean(
    state.settings.googleDriveAppsScriptUrl?.trim() &&
      state.settings.googleDriveAppsScriptApiKey?.trim()
  );

  const backupInputRef = useRef<HTMLInputElement | null>(null);

  // Telegram Bot Admin Config
  const [tgStatus, setTgStatus] = useState<TelegramServerStatus>({
    connected: false,
    hasToken: false,
    source: 'none',
    chatId: state.settings.telegramChatId || '',
    botUsername: '',
    botName: '',
    maskedToken: '',
  });
  const [tgTokenInput, setTgTokenInput] = useState('');
  const [tgChatIdInput, setTgChatIdInput] = useState(state.settings.telegramChatId || '');
  const [tgBusy, setTgBusy] = useState(false);
  const [detectedChats, setDetectedChats] = useState<DetectedChat[]>([]);

  // Backup Schedule Config
  const [schedEnabled, setSchedEnabled] = useState(
    Boolean(state.settings.backupScheduleEnabled)
  );
  const [schedFreq, setSchedFreq] = useState<'daily' | 'hourly'>(
    state.settings.backupFrequency || 'daily'
  );
  const [schedTime, setSchedTime] = useState(state.settings.backupTime || '22:00');
  const [schedHours, setSchedHours] = useState(state.settings.backupIntervalHours || 6);
  const [schedDest, setSchedDest] = useState<'server' | 'drive' | 'both'>(
    state.settings.backupDestination || 'both'
  );

  // Server Backups
  const [serverFiles, setServerFiles] = useState<ServerBackupFile[]>([]);
  const [serverBusy, setServerBusy] = useState(false);

  // Google Drive Auth & Files (token kept only in memory)
  const [driveUser, setDriveUser] = useState<User | null>(() => getCurrentDriveUser());
  const [driveToken, setDriveToken] = useState<string | null>(() => getDriveAccessToken());
  const [driveFiles, setDriveFiles] = useState<DriveBackupFile[]>([]);
  const [driveBusy, setDriveBusy] = useState(false);
  const [appsScriptUrlInput, setAppsScriptUrlInput] = useState(
    state.settings.googleDriveAppsScriptUrl || ''
  );
  const [appsScriptKeyInput, setAppsScriptKeyInput] = useState(
    state.settings.googleDriveAppsScriptApiKey || ''
  );
  const [appsScriptFolderIdInput, setAppsScriptFolderIdInput] = useState('');

  // Explicit Confirmation Modal for destructive / overwrite actions
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);

  const refreshTelegramStatus = useCallback(async () => {
    try {
      const res = await authFetch('/api/telegram/status');
      if (!res.ok) return;
      const data = (await res.json()) as TelegramServerStatus;
      setTgStatus(data);
      if (data.chatId && !state.settings.telegramChatId) {
        setTgChatIdInput(data.chatId);
      }
    } catch {
      // ignore offline
    }
  }, [state.settings.telegramChatId]);

  const refreshServerBackups = useCallback(async () => {
    try {
      const res = await authFetch('/api/backup/list');
      if (!res.ok) return;
      const data = (await res.json()) as { ok?: boolean; files?: ServerBackupFile[] };
      if (data.ok && Array.isArray(data.files)) {
        setServerFiles(data.files);
      }
    } catch {
      // ignore offline
    }
  }, []);

  const refreshDriveFiles = useCallback(
    async (tokenOverride?: string | null) => {
      const token = tokenOverride || driveToken || getDriveAccessToken();
      if (!token) return;
      setDriveBusy(true);
      try {
        const files = await listDriveBackups(token);
        setDriveFiles(files);
      } catch (err) {
        notify(
          err instanceof Error ? err.message : 'Không tải được danh sách Google Drive',
          'error'
        );
      } finally {
        setDriveBusy(false);
      }
    },
    [driveToken, notify]
  );

  useEffect(() => {
    void refreshTelegramStatus();
    void refreshServerBackups();
  }, [refreshServerBackups, refreshTelegramStatus]);

  useEffect(() => {
    const unsub = initDriveAuth(
      (user, token) => {
        setDriveUser(user);
        setDriveToken(token);
      },
      (user) => {
        setDriveUser(user);
        setDriveToken(null);
      }
    );
    return unsub;
  }, []);

  useEffect(() => {
    if (driveToken) {
      void refreshDriveFiles(driveToken);
    }
  }, [driveToken, refreshDriveFiles]);

  const handleSaveTelegram = async (e: React.FormEvent) => {
    e.preventDefault();
    setTgBusy(true);
    try {
      const res = await authFetch('/api/telegram/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          botToken: tgTokenInput.trim() || undefined,
          chatId: tgChatIdInput.trim() || undefined,
        }),
      });
      const data = (await res.json()) as TelegramServerStatus & {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        notify(data.error || 'Không kết nối được Bot Telegram', 'error');
        return;
      }
      setTgStatus(data);
      setTgTokenInput('');
      await refreshTelegramStatus();
      if (tgChatIdInput.trim() || data.chatId) {
        updateSettings({
          telegramChatId: (tgChatIdInput.trim() || data.chatId).trim(),
          telegramRealtimeEnabled:
            state.settings.telegramChatId ? state.settings.telegramRealtimeEnabled : true,
        });
      }
      notify(
        data.botUsername
          ? `Đã lưu & kết nối Bot @${data.botUsername}`
          : 'Đã lưu cấu hình Telegram Bot thành công'
      );
    } catch {
      notify('Lỗi kết nối tới server Telegram', 'error');
    } finally {
      setTgBusy(false);
    }
  };

  const handleDetectChats = async () => {
    setTgBusy(true);
    try {
      const res = await authFetch('/api/telegram/detect-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          botToken: tgTokenInput.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        chats?: DetectedChat[];
      };
      if (!res.ok || !data.ok) {
        notify(data.error || 'Không thể dò Chat ID', 'error');
        return;
      }
      const list = data.chats || [];
      setDetectedChats(list);
      if (list.length === 0) {
        notify('Hãy nhắn /start vào bot Telegram trước rồi bấm Dò lại!', 'info');
      } else {
        if (!tgChatIdInput.trim()) setTgChatIdInput(list[0].id);
        notify(`Tìm thấy ${list.length} Chat ID gần nhất`);
      }
    } catch {
      notify('Lỗi kết nối Telegram API', 'error');
    } finally {
      setTgBusy(false);
    }
  };

  const handleDisconnectTelegram = async () => {
    setTgBusy(true);
    try {
      await authFetch('/api/telegram/disconnect', { method: 'POST' });
      setTgTokenInput('');
      setDetectedChats([]);
      await refreshTelegramStatus();
      notify('Đã gỡ kết nối Bot Telegram khỏi phiên làm việc', 'info');
    } finally {
      setTgBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setDriveBusy(true);
    try {
      const res = await googleDriveSignIn();
      if (res) {
        setDriveUser(res.user);
        setDriveToken(res.accessToken);
        notify(`Đã kết nối Google Drive (${res.user.email || 'Google Account'})`);
        await refreshDriveFiles(res.accessToken);
      }
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Đăng nhập Google Drive thất bại',
        'error'
      );
    } finally {
      setDriveBusy(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await driveLogout();
    setDriveUser(null);
    setDriveToken(null);
    setDriveFiles([]);
    notify('Đã ngắt kết nối Google Drive', 'info');
  };

  const handleSaveSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings({
      backupScheduleEnabled: schedEnabled,
      backupFrequency: schedFreq,
      backupTime: schedTime,
      backupIntervalHours: Math.max(1, Number(schedHours) || 6),
      backupDestination: schedDest,
    });
  };

  const handleSaveAppsScriptConfig = (e: React.FormEvent) => {
    e.preventDefault();
    const url = appsScriptUrlInput.trim();
    const apiKey = appsScriptKeyInput.trim();
    if (Boolean(url) !== Boolean(apiKey)) {
      notify('Cần nhập cả URL Web App và mã API, hoặc xoá cả hai để ngắt kết nối.', 'error');
      return;
    }
    if (
      url &&
      !/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec(?:\?.*)?$/.test(url)
    ) {
      notify('URL phải là Google Apps Script Web App và kết thúc bằng /exec.', 'error');
      return;
    }
    if (apiKey && apiKey.length < 32) {
      notify('Mã API cần ít nhất 32 ký tự. Hãy tạo mã mới bằng nút bên cạnh.', 'error');
      return;
    }
    updateSettings({
      googleDriveAppsScriptUrl: url || undefined,
      googleDriveAppsScriptApiKey: apiKey || undefined,
    });
    notify(url ? 'Đã lưu kết nối Google Drive qua Apps Script.' : 'Đã ngắt kết nối Apps Script.');
  };

  const handleGenerateAppsScriptKey = () => {
    const bytes = new Uint8Array(32);
    window.crypto.getRandomValues(bytes);
    setAppsScriptKeyInput(Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(''));
  };

  const handleCopyAppsScript = async () => {
    const source = GOOGLE_DRIVE_APPS_SCRIPT_TEMPLATE
      .replace('REPLACE_WITH_A_LONG_RANDOM_SECRET', appsScriptKeyInput.trim() || 'REPLACE_WITH_A_LONG_RANDOM_SECRET')
      .replace('REPLACE_WITH_YOUR_DRIVE_FOLDER_ID', appsScriptFolderIdInput.trim() || 'REPLACE_WITH_YOUR_DRIVE_FOLDER_ID');
    try {
      await navigator.clipboard.writeText(source);
      notify('Đã sao chép mã Google Apps Script.');
    } catch {
      notify('Không thể sao chép mã. Hãy chọn và sao chép nội dung trong ô mã.', 'error');
    }
  };

  const handleRunServerBackup = async () => {
    setServerBusy(true);
    try {
      const ok = await saveBackupToServer('manual');
      if (ok) {
        await refreshServerBackups();
      }
    } finally {
      setServerBusy(false);
    }
  };

  const handleRunDriveBackup = async () => {
    setDriveBusy(true);
    try {
      const ok = await saveBackupToDrive('manual');
      if (ok) {
        await refreshDriveFiles();
      }
    } finally {
      setDriveBusy(false);
    }
  };

  const executeConfirmedAction = async () => {
    if (!confirmAction) return;
    const action = confirmAction;
    setConfirmAction(null);

    if (action.kind === 'restore-server') {
      setServerBusy(true);
      try {
        const res = await authFetch(
          `/api/backup/read/${encodeURIComponent(action.filename)}`
        );
        const data = (await res.json()) as { ok?: boolean; content?: string; error?: string };
        if (!res.ok || !data.ok || !data.content) {
          notify(data.error || 'Không đọc được bản sao lưu máy chủ', 'error');
          return;
        }
        importFullBackup(data.content);
      } finally {
        setServerBusy(false);
      }
      return;
    }

    if (action.kind === 'delete-server') {
      setServerBusy(true);
      try {
        const res = await authFetch(
          `/api/backup/${encodeURIComponent(action.filename)}`,
          { method: 'DELETE' }
        );
        if (res.ok) {
          notify(`Đã xoá tệp sao lưu máy chủ: ${action.filename}`, 'info');
          await refreshServerBackups();
        }
      } finally {
        setServerBusy(false);
      }
      return;
    }

    const token = driveToken || getDriveAccessToken();
    if (!token) {
      notify('Phiên Google Drive đã hết hạn, vui lòng đăng nhập lại', 'error');
      return;
    }

    setDriveBusy(true);
    try {
      if (action.kind === 'overwrite-drive') {
        const updated = await overwriteDriveBackup(
          token,
          action.file.id,
          action.file.name,
          JSON.stringify(state, null, 2)
        );
        updateSettings({
          lastDriveBackupAt: updated.modifiedTime || new Date().toISOString(),
          lastDriveBackupFileName: updated.name,
        });
        notify(`Đã ghi đè bản sao lưu Google Drive: ${updated.name}`);
        await refreshDriveFiles(token);
      } else if (action.kind === 'restore-drive') {
        const content = await downloadDriveBackup(token, action.file.id);
        importFullBackup(content);
      } else if (action.kind === 'delete-drive') {
        await deleteDriveBackup(token, action.file.id);
        notify(`Đã xoá tệp Google Drive: ${action.file.name}`, 'info');
        await refreshDriveFiles(token);
      }
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Thao tác Google Drive thất bại',
        'error'
      );
    } finally {
      setDriveBusy(false);
    }
  };

  const handleDownloadBackup = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `2kcom-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Đã tải xuống bản sao lưu JSON');
  };

  return (
    <div className="space-y-5 max-w-5xl">
      <div>
        <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-emerald-400" />
          <span>Quản trị hệ thống, Telegram Bot &amp; Sao lưu Tự động</span>
        </h1>
        <p className="text-xs text-slate-400 mt-0.5">
          Thêm Token &amp; Chat ID Bot Telegram, đặt lịch sao lưu tự động về Máy chủ và Google Drive
        </p>
      </div>

      {/* 1. ADMIN TELEGRAM BOT CONFIG */}
      <form
        onSubmit={handleSaveTelegram}
        className="rounded-xl border border-sky-500/35 bg-white dark:bg-[#111927] p-5 space-y-4 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Bot className="h-4 w-4 text-sky-400" />
              <span>Cấu hình Bot Telegram (Quản trị viên)</span>
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Dán Token từ @BotFather và Chat ID nhận báo cáo để dùng chung cho toàn hệ thống (báo cáo kèo &amp; tổng kết ngày/tháng).
            </p>
          </div>
          <span
            className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold ${
              tgStatus.connected
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
            }`}
          >
            {tgStatus.connected
              ? `Đã kết nối @${tgStatus.botUsername || 'Bot'}`
              : tgStatus.hasToken
              ? tgStatus.connectionError
                ? 'Chưa xác minh được kết nối'
                : 'Đã có Token · Thiếu Chat ID'
              : 'Chưa gắn Bot Token'}
          </span>
        </div>
        {tgStatus.connectionError && (
          <p className="text-[11px] text-rose-400">{tgStatus.connectionError}</p>
        )}
        {tgStatus.webhookError && (
          <p className="text-[11px] text-rose-400">Webhook: {tgStatus.webhookError}</p>
        )}
        {tgStatus.lastPollingError && (
          <p className="text-[11px] text-rose-400">Lỗi phản hồi bot: {tgStatus.lastPollingError}</p>
        )}
        {tgStatus.hasToken && (
          <p className="text-[11px] text-slate-400">
            Webhook nhận update gần nhất:{' '}
            {tgStatus.lastWebhookUpdateAt
              ? new Date(tgStatus.lastWebhookUpdateAt).toLocaleString()
              : 'chưa nhận được'}
            {' · '}Đang chờ: {tgStatus.webhookPendingUpdates ?? 0}
          </p>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div>
            <label className="block font-medium text-slate-400 mb-1">
              Telegram Bot Token (@BotFather)
            </label>
            <input
              type="password"
              value={tgTokenInput}
              onChange={(e) => setTgTokenInput(e.target.value)}
              placeholder={
                tgStatus.hasToken
                  ? `Token hiện tại: ${tgStatus.maskedToken} (nhập mới nếu muốn thay)`
                  : '123456789:ABCdefGHIjklMNO...'
              }
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2 font-mono focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-400 mb-1">
              Chat ID / Group ID nhận báo cáo
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={tgChatIdInput}
                onChange={(e) => setTgChatIdInput(e.target.value)}
                placeholder="VD: 512345678 hoặc -100..."
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2 font-mono focus:border-amber-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={tgBusy}
                onClick={handleDetectChats}
                className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-2 font-semibold text-sky-300 hover:bg-sky-500/20 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Dò Chat ID</span>
              </button>
            </div>
          </div>
        </div>

        {detectedChats.length > 0 && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-3 space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-400">
              Chọn nhanh Chat ID vừa nhắn với Bot:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {detectedChats.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setTgChatIdInput(c.id)}
                  className={`rounded-md border px-2.5 py-1 text-[11px] font-mono ${
                    tgChatIdInput === c.id
                      ? 'border-amber-500 bg-amber-500/15 text-amber-300 font-semibold'
                      : 'border-slate-300 dark:border-slate-700 text-slate-300 hover:border-sky-500'
                  }`}
                >
                  {c.title} ({c.id})
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
          <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] px-3 py-2.5 cursor-pointer">
            <span>Tự động báo nhận &amp; xong kèo (Realtime)</span>
            <input
              type="checkbox"
              checked={state.settings.telegramRealtimeEnabled !== false}
              onChange={(e) => updateSettings({ telegramRealtimeEnabled: e.target.checked })}
              className="h-4 w-4 accent-amber-500"
            />
          </label>
          <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] px-3 py-2.5 cursor-pointer">
            <span>Kèm chi tiết hoa hồng trong tổng kết</span>
            <input
              type="checkbox"
              checked={state.settings.telegramIncludeCommission !== false}
              onChange={(e) =>
                updateSettings({ telegramIncludeCommission: e.target.checked })
              }
              className="h-4 w-4 accent-amber-500"
            />
          </label>
          <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] px-3 py-2.5 cursor-pointer">
            <span>Lắng nghe lệnh /... trên Bot Telegram</span>
            <input
              type="checkbox"
              checked={tgStatus.pollingEnabled !== false}
              disabled={tgBusy}
              onChange={async (e) => {
                const enabled = e.target.checked;
                setTgBusy(true);
                try {
                  const res = await authFetch('/api/telegram/polling', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ enabled }),
                  });
                  if (res.ok) {
                    setTgStatus((prev) => ({ ...prev, pollingEnabled: enabled }));
                    notify(
                      enabled
                        ? 'Đã bật lắng nghe câu lệnh Bot Telegram'
                        : 'Đã tạm dừng lắng nghe câu lệnh Bot',
                      'info'
                    );
                  }
                } finally {
                  setTgBusy(false);
                }
              }}
              className="h-4 w-4 accent-amber-500"
            />
          </label>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-3 text-[11px] text-slate-400">
          <div className="font-semibold text-slate-200 mb-1">
            Lệnh gõ trực tiếp trên Bot Telegram ({TELEGRAM_BOT_COMMANDS.length} lệnh các khâu):
          </div>
          <div className="flex flex-wrap gap-1.5 font-mono text-sky-400">
            {TELEGRAM_BOT_COMMANDS.map((c) => (
              <span key={c.command}>/{c.command}</span>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="submit"
            disabled={tgBusy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Lưu Token &amp; Chat ID Telegram</span>
          </button>
          <button
            type="button"
            disabled={tgBusy}
            onClick={() =>
              void sendTelegramReport({
                type: 'company',
                title: 'Báo cáo Tình trạng Toàn bộ Công ty',
                text: buildFullCompanyTelegramReport(state),
                chatIdOverride: tgChatIdInput.trim() || undefined,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 font-semibold text-amber-300 hover:bg-amber-500/20 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>Gửi Tình trạng Toàn bộ Cty</span>
          </button>
          <button
            type="button"
            disabled={tgBusy}
            onClick={() =>
              void sendTelegramReport({
                type: 'test',
                title: 'Kiểm tra kết nối từ Quản trị',
                text: `✅ Kiểm tra thành công Bot Telegram của ${state.settings.storeName} (Người gửi: ${activeActor})\nGõ /help để xem các lệnh kiểm tra từng khâu công ty.`,
                chatIdOverride: tgChatIdInput.trim() || undefined,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 font-semibold text-emerald-400 hover:bg-emerald-500/20 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>Gửi tin Test</span>
          </button>
          {tgStatus.source === 'runtime' && (
            <button
              type="button"
              disabled={tgBusy}
              onClick={handleDisconnectTelegram}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 px-3 py-2 font-medium text-rose-300 hover:bg-rose-500/15"
            >
              <Unplug className="h-3.5 w-3.5" />
              <span>Xoá Token phiên</span>
            </button>
          )}
        </div>
      </form>

      {/* Google Drive Apps Script connector */}
      <section className="rounded-xl border border-sky-500/35 bg-white dark:bg-[#111927] p-5 space-y-4 text-xs">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Cloud className="h-4 w-4 text-sky-400" />
            <span>Kết nối Google Drive bằng Apps Script</span>
          </h2>
          <p className="mt-1 text-[11px] text-slate-400">
            Tạo Web App chạy bằng tài khoản Google Drive của bạn. Sau khi kết nối, sao lưu và ảnh
            tải lên Drive không cần nhân viên đăng nhập Google.
          </p>
        </div>

        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] leading-relaxed text-amber-200">
          Ảnh được chia sẻ ở chế độ “bất kỳ ai có liên kết” để QR mở được không cần đăng nhập;
          người có QR/liên kết có thể xem ảnh. Bản sao lưu JSON vẫn giữ riêng tư trong Drive.
          Mã API nằm trong cấu hình ứng dụng; chỉ dùng với tài khoản nhân viên đáng tin cậy.
          Nếu tài khoản Google Workspace chặn chia sẻ công khai, quản trị viên Google cần cho phép
          quyền “bất kỳ ai có liên kết”.
        </div>

        <ol className="list-decimal space-y-1.5 pl-5 text-[11px] text-slate-400">
          <li>Tạo một thư mục riêng trong Google Drive và sao chép ID thư mục từ URL.</li>
          <li>Mở <a href="https://script.google.com" target="_blank" rel="noopener noreferrer" className="text-sky-400 underline">script.google.com</a>, tạo dự án, dán mã bên dưới sau khi điền API key và ID thư mục.</li>
          <li>Chọn <strong className="text-slate-200">Triển khai → Tạo lần triển khai mới → Ứng dụng web</strong>; chạy dưới tài khoản của bạn, quyền truy cập chọn <strong className="text-slate-200">Bất kỳ ai</strong>, rồi cấp quyền Drive.</li>
          <li>Sao chép URL Web App kết thúc bằng <code>/exec</code>, nhập cùng API key ở đây và lưu. Chạy thử sao lưu thủ công để xác nhận.</li>
          <li>Khôi phục: tải tệp JSON từ thư mục Drive về máy, rồi dùng mục “Khôi phục từ tệp JSON cục bộ” bên dưới.</li>
        </ol>

        <form onSubmit={handleSaveAppsScriptConfig} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-slate-400">URL Web App (/exec)</label>
              <input
                type="url"
                value={appsScriptUrlInput}
                onChange={(event) => setAppsScriptUrlInput(event.target.value)}
                disabled={!canConfigureDrive}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono dark:border-slate-700 dark:bg-[#0e1523] disabled:opacity-50"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-400">Mã API bí mật (tối thiểu 32 ký tự)</label>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={appsScriptKeyInput}
                  onChange={(event) => setAppsScriptKeyInput(event.target.value)}
                  disabled={!canConfigureDrive}
                  placeholder="Tạo mã mới hoặc nhập mã trong Apps Script"
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono dark:border-slate-700 dark:bg-[#0e1523] disabled:opacity-50"
                />
                <button
                  type="button"
                  disabled={!canConfigureDrive}
                  onClick={handleGenerateAppsScriptKey}
                  className="rounded-lg border border-slate-300 px-3 py-2 font-semibold text-sky-300 hover:bg-sky-500/10 disabled:opacity-50"
                >
                  Tạo mã
                </button>
              </div>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-400">ID thư mục Drive (chỉ dùng để tạo mã)</label>
              <input
                type="text"
                value={appsScriptFolderIdInput}
                onChange={(event) => setAppsScriptFolderIdInput(event.target.value)}
                disabled={!canConfigureDrive}
                placeholder="ID nằm sau /folders/ trong URL Drive"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono dark:border-slate-700 dark:bg-[#0e1523] disabled:opacity-50"
              />
            </div>
          </div>
          {!canConfigureDrive && (
            <p className="text-[11px] text-rose-400">
              Chỉ quản trị viên có quyền cấu hình kết nối và xem mã triển khai.
            </p>
          )}
          {canConfigureDrive && (
            <>
              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 font-semibold text-slate-950 hover:bg-sky-400"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Lưu kết nối
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyAppsScript()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2 font-semibold hover:bg-slate-500/10"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Sao chép mã Apps Script
                </button>
              </div>
              <details className="rounded-lg border border-slate-200 dark:border-slate-800">
                <summary className="cursor-pointer px-3 py-2 font-semibold text-slate-300">
                  Xem mã Apps Script hoàn chỉnh
                </summary>
                <textarea
                  readOnly
                  rows={24}
                  value={GOOGLE_DRIVE_APPS_SCRIPT_TEMPLATE
                    .replace('REPLACE_WITH_A_LONG_RANDOM_SECRET', appsScriptKeyInput.trim() || 'REPLACE_WITH_A_LONG_RANDOM_SECRET')
                    .replace('REPLACE_WITH_YOUR_DRIVE_FOLDER_ID', appsScriptFolderIdInput.trim() || 'REPLACE_WITH_YOUR_DRIVE_FOLDER_ID')}
                  className="w-full resize-y border-t border-slate-200 bg-slate-50 p-3 font-mono text-[10px] text-slate-700 dark:border-slate-800 dark:bg-[#0e1523] dark:text-slate-300"
                />
              </details>
            </>
          )}
        </form>
      </section>

      {/* 2. SCHEDULED BACKUP SETTINGS */}
      <form
        onSubmit={handleSaveSchedule}
        className="rounded-xl border border-amber-500/35 bg-white dark:bg-[#111927] p-5 space-y-4 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-amber-400" />
              <span>Lịch Sao lưu Tự động (Máy chủ &amp; Google Drive)</span>
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Hệ thống tự động sao lưu định kỳ khi ứng dụng đang mở theo đúng khung giờ hoặc chu kỳ quản trị cài đặt.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] px-3 py-1.5 cursor-pointer font-semibold">
            <input
              type="checkbox"
              checked={schedEnabled}
              onChange={(e) => setSchedEnabled(e.target.checked)}
              className="h-4 w-4 accent-amber-500"
            />
            <span className={schedEnabled ? 'text-emerald-400' : 'text-slate-400'}>
              {schedEnabled ? 'Đang BẬT lịch tự động' : 'Đang TẮT lịch tự động'}
            </span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-medium text-slate-400 mb-1">Tần suất sao lưu</label>
            <select
              value={schedFreq}
              onChange={(e) => setSchedFreq(e.target.value as 'daily' | 'hourly')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2"
            >
              <option value="daily">Hàng ngày theo giờ cố định</option>
              <option value="hourly">Định kỳ mỗi N giờ</option>
            </select>
          </div>

          {schedFreq === 'daily' ? (
            <div>
              <label className="block font-medium text-slate-400 mb-1">
                Giờ sao lưu hàng ngày
              </label>
              <input
                type="time"
                value={schedTime}
                onChange={(e) => setSchedTime(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2 font-mono"
              />
            </div>
          ) : (
            <div>
              <label className="block font-medium text-slate-400 mb-1">
                Chu kỳ sao lưu (giờ)
              </label>
              <select
                value={schedHours}
                onChange={(e) => setSchedHours(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2 font-mono"
              >
                <option value={1}>Mỗi 1 giờ</option>
                <option value={2}>Mỗi 2 giờ</option>
                <option value={4}>Mỗi 4 giờ</option>
                <option value={6}>Mỗi 6 giờ</option>
                <option value={12}>Mỗi 12 giờ</option>
              </select>
            </div>
          )}

          <div>
            <label className="block font-medium text-slate-400 mb-1">Đích lưu dữ liệu</label>
            <select
              value={schedDest}
              onChange={(e) =>
                setSchedDest(e.target.value as 'server' | 'drive' | 'both')
              }
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2"
            >
              <option value="both">Cả Máy chủ &amp; Google Drive</option>
              <option value="server">Chỉ lưu trên Máy chủ</option>
              <option value="drive">Chỉ lưu lên Google Drive</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-[11px] text-slate-400 space-y-0.5">
            <div>
              Máy chủ lần cuối:{' '}
              <strong className="text-slate-200 font-mono">
                {state.settings.lastServerBackupAt
                  ? `${formatDateTime(state.settings.lastServerBackupAt)} (${state.settings.lastServerBackupFile || ''})`
                  : 'Chưa có'}
              </strong>
            </div>
            <div>
              Google Drive lần cuối:{' '}
              <strong className="text-slate-200 font-mono">
                {state.settings.lastDriveBackupAt
                  ? `${formatDateTime(state.settings.lastDriveBackupAt)} (${state.settings.lastDriveBackupFileName || ''})`
                  : 'Chưa có'}
              </strong>
            </div>
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 font-semibold text-slate-950 hover:bg-amber-400"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Lưu lịch sao lưu tự động</span>
          </button>
        </div>
      </form>

      {/* 3. SERVER BACKUP & GOOGLE DRIVE BACKUP SIDE-BY-SIDE */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {/* Server Backup Card */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Server className="h-4 w-4 text-emerald-400" />
                <span>Sao lưu về Máy chủ</span>
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Lưu bản chụp JSON an toàn trực tiếp trên máy chủ cục bộ (thư mục backups)
              </p>
            </div>
            <button
              type="button"
              disabled={serverBusy}
              onClick={handleRunServerBackup}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap"
            >
              <Database className="h-3.5 w-3.5" />
              <span>Sao lưu Máy chủ ngay</span>
            </button>
          </div>

          <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
            {serverFiles.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-800 py-8 text-center text-slate-400">
                Chưa có bản sao lưu nào trên máy chủ.
              </div>
            ) : (
              serverFiles.map((f) => (
                <div
                  key={f.name}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-2.5"
                >
                  <div className="min-w-0">
                    <div className="font-mono font-semibold text-slate-900 dark:text-white truncate">
                      {f.name}
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono tabular-nums mt-0.5">
                      {formatDateTime(f.updatedAt)} · {formatFileSize(f.sizeBytes)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {canDeleteOrRestore && (
                      <>
                        <button
                          type="button"
                          disabled={serverBusy}
                          onClick={() =>
                            setConfirmAction({ kind: 'restore-server', filename: f.name })
                          }
                          className="rounded-md border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/20"
                        >
                          Khôi phục
                        </button>
                        <button
                          type="button"
                          disabled={serverBusy}
                          onClick={() =>
                            setConfirmAction({ kind: 'delete-server', filename: f.name })
                          }
                          title="Xoá bản sao lưu"
                          className="rounded-md border border-rose-500/40 p-1 text-rose-400 hover:bg-rose-500/15"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Google Drive Backup Card */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Cloud className="h-4 w-4 text-sky-400" />
                <span>Sao lưu lên Google Drive</span>
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Đồng bộ tệp JSON lên tài khoản Google Drive cá nhân để khôi phục mọi lúc
              </p>
            </div>

            {driveToken || appsScriptDriveConfigured ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={driveBusy}
                  onClick={handleRunDriveBackup}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-2 font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50 whitespace-nowrap"
                >
                  <HardDrive className="h-3.5 w-3.5" />
                  <span>Sao lưu lên Drive</span>
                </button>
                {driveToken && (
                  <>
                    <button
                      type="button"
                      disabled={driveBusy}
                      onClick={async () => {
                        setDriveBusy(true);
                        try {
                          const res = await syncWorkspaceToFirestore(state);
                          notify(`Đã đồng bộ ${res.syncedRepairs} phiếu lên Firebase Firestore`);
                        } catch (err) {
                          notify(
                            err instanceof Error ? err.message : 'Đồng bộ Firestore thất bại',
                            'error'
                          );
                        } finally {
                          setDriveBusy(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 font-semibold text-amber-300 hover:bg-amber-500/20 disabled:opacity-50 whitespace-nowrap"
                    >
                      <Database className="h-3.5 w-3.5" />
                      <span>Lưu Firestore</span>
                    </button>
                    <button
                      type="button"
                      disabled={driveBusy}
                      onClick={() => void refreshDriveFiles()}
                      title="Tải lại danh sách Drive"
                      className="rounded-lg border border-slate-300 dark:border-slate-700 p-2 text-slate-300 hover:border-sky-500"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>
            ) : (
              <button
                type="button"
                disabled={driveBusy}
                onClick={handleGoogleSignIn}
                className="gsi-material-button inline-flex items-center gap-2.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 shadow-sm hover:bg-slate-50 transition-colors disabled:opacity-60"
              >
                <span className="h-4 w-4 shrink-0">
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    style={{ display: 'block', width: '100%', height: '100%' }}
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                </span>
                <span>Sign in with Google</span>
              </button>
            )}
          </div>

          {driveToken && driveUser && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-[11px]">
              <span className="text-emerald-300 truncate">
                Đã kết nối Google Drive: <strong>{driveUser.email || driveUser.displayName}</strong>
              </span>
              <button
                type="button"
                onClick={handleGoogleSignOut}
                className="inline-flex items-center gap-1 text-slate-300 hover:text-rose-400 shrink-0"
              >
                <LogOut className="h-3 w-3" />
                <span>Đăng xuất</span>
              </button>
            </div>
          )}

          <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
            {!driveToken ? (
              <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-800 py-8 text-center text-slate-400">
                Đăng nhập Google Drive để xem danh sách tệp sao lưu và bật tự đồng bộ theo lịch.
              </div>
            ) : driveFiles.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-800 py-8 text-center text-slate-400">
                Chưa có bản sao lưu nào trên Google Drive. Bấm &quot;Sao lưu lên Drive&quot; để tạo bản đầu tiên.
              </div>
            ) : (
              driveFiles.map((f) => (
                <div
                  key={f.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-2.5"
                >
                  <div className="min-w-0">
                    <div className="font-mono font-semibold text-slate-900 dark:text-white truncate">
                      {f.name}
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono tabular-nums mt-0.5">
                      {formatDateTime(f.modifiedTime)} · {formatFileSize(f.size)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isSafeHttpUrl(f.webViewLink) && (
                      <a
                        href={f.webViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Mở trên Google Drive"
                        className="rounded-md border border-slate-300 dark:border-slate-700 p-1 text-slate-300 hover:text-sky-400"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={driveBusy}
                      onClick={() => setConfirmAction({ kind: 'overwrite-drive', file: f })}
                      className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20"
                    >
                      Ghi đè
                    </button>
                    <button
                      type="button"
                      disabled={driveBusy}
                      onClick={() => setConfirmAction({ kind: 'restore-drive', file: f })}
                      className="rounded-md border border-sky-500/40 bg-sky-500/10 px-2 py-1 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/20"
                    >
                      Khôi phục
                    </button>
                    <button
                      type="button"
                      disabled={driveBusy}
                      onClick={() => setConfirmAction({ kind: 'delete-drive', file: f })}
                      title="Xoá khỏi Google Drive"
                      className="rounded-md border border-rose-500/40 p-1 text-rose-400 hover:bg-rose-500/15"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* 4. LOCAL JSON EXPORT / IMPORT / RESET */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-5 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <div className="font-semibold text-sm">Xuất bản sao lưu tải về máy (JSON)</div>
            <div className="text-slate-400 mt-0.5">
              Bao gồm kho máy, kho linh kiện, phiếu sửa chữa, hóa đơn và khách hàng
            </div>
          </div>
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 font-semibold text-slate-950"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Tải bản sao lưu</span>
          </button>
        </div>

        {canDeleteOrRestore && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <div className="font-semibold text-sm">Khôi phục từ tệp JSON cục bộ</div>
                <div className="text-slate-400 mt-0.5">
                  Nhập lại dữ liệu đã sao lưu trước đó từ thiết bị khác
                </div>
              </div>
              <input
                ref={backupInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const txt = await file.text();
                  importFullBackup(txt);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => backupInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Chọn tệp khôi phục</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-sm text-rose-400">Đặt lại dữ liệu mẫu ban đầu</div>
                <div className="text-slate-400 mt-0.5">
                  Khôi phục lại bộ dữ liệu mẫu mặc định của 2KCom
                </div>
              </div>
              <button
                type="button"
                onClick={resetDemoData}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 px-4 py-2 font-medium text-rose-400 hover:bg-rose-500/15"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Đặt lại dữ liệu</span>
              </button>
            </div>
          </>
        )}
      </div>

      {/* Explicit Confirmation Modal for Overwrite / Delete / Restore */}
      <Modal
        open={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        title="Xác nhận thao tác dữ liệu sao lưu"
        maxWidth="sm"
      >
        {confirmAction && (
          <div className="space-y-4 text-xs">
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              {confirmAction.kind === 'restore-server' && (
                <>
                  Bạn có chắc chắn muốn khôi phục toàn bộ dữ liệu cửa hàng từ bản sao lưu máy chủ{' '}
                  <strong className="font-mono text-amber-400">{confirmAction.filename}</strong>? Dữ liệu hiện tại trên trình duyệt sẽ được thay thế.
                </>
              )}
              {confirmAction.kind === 'delete-server' && (
                <>
                  Bạn có chắc chắn muốn xoá vĩnh viễn tệp sao lưu máy chủ{' '}
                  <strong className="font-mono text-rose-400">{confirmAction.filename}</strong>?
                </>
              )}
              {confirmAction.kind === 'overwrite-drive' && (
                <>
                  Bạn có chắc chắn muốn ghi đè dữ liệu hiện tại lên tệp Google Drive{' '}
                  <strong className="font-mono text-amber-400">{confirmAction.file.name}</strong>? Nội dung cũ trong tệp này sẽ bị thay thế.
                </>
              )}
              {confirmAction.kind === 'restore-drive' && (
                <>
                  Bạn có chắc chắn muốn tải về và khôi phục toàn bộ dữ liệu từ Google Drive{' '}
                  <strong className="font-mono text-sky-400">{confirmAction.file.name}</strong>?
                </>
              )}
              {confirmAction.kind === 'delete-drive' && (
                <>
                  Bạn có chắc chắn muốn xoá tệp{' '}
                  <strong className="font-mono text-rose-400">{confirmAction.file.name}</strong> khỏi Google Drive? Thao tác này không thể hoàn tác.
                </>
              )}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium"
              >
                Huỷ
              </button>
              <button
                type="button"
                onClick={() => void executeConfirmedAction()}
                className={`rounded-lg px-4 py-2 font-semibold ${
                  confirmAction.kind.startsWith('delete')
                    ? 'bg-rose-600 text-white hover:bg-rose-500'
                    : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                }`}
              >
                Xác nhận thực hiện
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
