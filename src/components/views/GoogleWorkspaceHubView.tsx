import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Cloud,
  Database,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  LogOut,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Table2,
  Trash2,
} from 'lucide-react';
import { useErpStore } from '../../store/useErpStore';
import {
  DriveBackupFile,
  driveLogout,
  getCurrentDriveUser,
  getWorkspaceAccessToken,
  googleWorkspaceSignIn,
  initDriveAuth,
  listDriveSpreadsheets,
} from '../../utils/googleDrive';
import {
  createErpSpreadsheet,
  getSpreadsheetMeta,
  readSheetValues,
  SheetExportPreset,
  SpreadsheetMeta,
  syncErpToExistingSpreadsheet,
} from '../../utils/googleSheets';
import {
  createCalendarEvent,
  deleteCalendarEvent,
  GoogleCalendarEventItem,
  GoogleCalendarSummary,
  listCalendarEvents,
  listUserCalendars,
  updateCalendarEvent,
} from '../../utils/googleCalendar';
import {
  fetchFirestoreWorkspaceOverview,
  FirestoreWorkspaceOverview,
  recordCalendarLinkInFirestore,
  recordSheetExportInFirestore,
  syncWorkspaceToFirestore,
} from '../../utils/firestoreSync';
import { isSafeHttpUrl } from '../../utils/urlSafety';
import { formatDateTime, formatVnd } from '../../utils/format';
import { Modal } from '../common/Modal';

type WorkspaceConfirmAction =
  | {
      kind: 'overwrite-sheet';
      spreadsheet: DriveBackupFile;
      preset: SheetExportPreset;
    }
  | {
      kind: 'update-event';
      calendarId: string;
      eventId: string;
      summary: string;
      description: string;
      location: string;
      startIso: string;
      endIso: string;
      repairCode?: string;
    }
  | {
      kind: 'delete-event';
      calendarId: string;
      event: GoogleCalendarEventItem;
    };

function toLocalDateTimeInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export const GoogleWorkspaceHubView: React.FC = () => {
  const { state, notify } = useErpStore();

  const [googleUser, setGoogleUser] = useState<User | null>(() => getCurrentDriveUser());
  const [accessToken, setAccessToken] = useState<string | null>(() =>
    getWorkspaceAccessToken()
  );
  const [authBusy, setAuthBusy] = useState(false);

  // Google Sheets state
  const [sheetsList, setSheetsList] = useState<DriveBackupFile[]>([]);
  const [newSheetTitle, setNewSheetTitle] = useState(
    `2KCom Báo Cáo Tổng Hợp (${new Date().toLocaleDateString('vi-VN')})`
  );
  const [sheetPreset, setSheetPreset] = useState<SheetExportPreset>('full');
  const [selectedSheetMeta, setSelectedSheetMeta] = useState<SpreadsheetMeta | null>(null);
  const [selectedTabTitle, setSelectedTabTitle] = useState('');
  const [sheetPreviewRows, setSheetPreviewRows] = useState<string[][]>([]);
  const [sheetsBusy, setSheetsBusy] = useState(false);

  // Google Calendar state
  const [calendars, setCalendars] = useState<GoogleCalendarSummary[]>([]);
  const [selectedCalendarId, setSelectedCalendarId] = useState('primary');
  const [events, setEvents] = useState<GoogleCalendarEventItem[]>([]);
  const [calendarBusy, setCalendarBusy] = useState(false);

  // Event form (create or edit)
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [linkedRepairCode, setLinkedRepairCode] = useState('');
  const [eventSummary, setEventSummary] = useState('');
  const [eventLocation, setEventLocation] = useState('');
  const [eventDescription, setEventDescription] = useState('');
  const [eventStartLocal, setEventStartLocal] = useState(() => {
    const start = new Date(Date.now() + 60 * 60 * 1000);
    start.setMinutes(0, 0, 0);
    return toLocalDateTimeInput(start);
  });
  const [eventEndLocal, setEventEndLocal] = useState(() => {
    const end = new Date(Date.now() + 2 * 60 * 60 * 1000);
    end.setMinutes(0, 0, 0);
    return toLocalDateTimeInput(end);
  });

  // Firestore Cloud Sync state
  const [fsOverview, setFsOverview] = useState<FirestoreWorkspaceOverview | null>(null);
  const [fsBusy, setFsBusy] = useState(false);

  // Explicit Confirmation Modal
  const [confirmAction, setConfirmAction] = useState<WorkspaceConfirmAction | null>(null);

  useEffect(() => {
    const unsub = initDriveAuth(
      (user, token) => {
        setGoogleUser(user);
        setAccessToken(token);
      },
      (user) => {
        setGoogleUser(user);
        setAccessToken(null);
      }
    );
    return unsub;
  }, []);

  const refreshFirestore = useCallback(async () => {
    if (!googleUser) return;
    setFsBusy(true);
    try {
      const overview = await fetchFirestoreWorkspaceOverview();
      setFsOverview(overview);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Không tải được dữ liệu Firestore',
        'error'
      );
    } finally {
      setFsBusy(false);
    }
  }, [googleUser, notify]);

  const refreshSpreadsheets = useCallback(
    async (tokenOverride?: string | null) => {
      const token = tokenOverride || accessToken || getWorkspaceAccessToken();
      if (!token) return;
      setSheetsBusy(true);
      try {
        const files = await listDriveSpreadsheets(token);
        setSheetsList(files);
      } catch (err) {
        notify(
          err instanceof Error ? err.message : 'Không tải được danh sách Google Sheets',
          'error'
        );
      } finally {
        setSheetsBusy(false);
      }
    },
    [accessToken, notify]
  );

  const refreshCalendarData = useCallback(
    async (tokenOverride?: string | null, calIdOverride?: string) => {
      const token = tokenOverride || accessToken || getWorkspaceAccessToken();
      if (!token) return;
      setCalendarBusy(true);
      try {
        const cals = await listUserCalendars(token);
        setCalendars(cals);
        const targetId =
          calIdOverride ||
          selectedCalendarId ||
          cals.find((c) => c.primary)?.id ||
          'primary';
        if (targetId !== selectedCalendarId) setSelectedCalendarId(targetId);
        const evts = await listCalendarEvents(token, targetId, 30);
        setEvents(evts);
      } catch (err) {
        notify(
          err instanceof Error ? err.message : 'Không tải được lịch Google Calendar',
          'error'
        );
      } finally {
        setCalendarBusy(false);
      }
    },
    [accessToken, notify, selectedCalendarId]
  );

  useEffect(() => {
    if (accessToken) {
      void refreshSpreadsheets(accessToken);
      void refreshCalendarData(accessToken);
    }
  }, [accessToken, refreshSpreadsheets, refreshCalendarData]);

  useEffect(() => {
    if (googleUser) {
      void refreshFirestore();
    } else {
      setFsOverview(null);
    }
  }, [googleUser, refreshFirestore]);

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    try {
      const res = await googleWorkspaceSignIn();
      if (res) {
        setGoogleUser(res.user);
        setAccessToken(res.accessToken);
        notify(`Đã kết nối Google (${res.user.email || 'Google Account'})`);
      }
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Đăng nhập Google thất bại',
        'error'
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await driveLogout();
    setGoogleUser(null);
    setAccessToken(null);
    setSheetsList([]);
    setEvents([]);
    setCalendars([]);
    setSelectedSheetMeta(null);
    setSheetPreviewRows([]);
    setFsOverview(null);
    notify('Đã đăng xuất Google Workspace', 'info');
  };

  const handleInspectSpreadsheet = async (spreadsheetId: string) => {
    const token = accessToken || getWorkspaceAccessToken();
    if (!token) {
      notify('Vui lòng đăng nhập lại Google để đọc bảng tính', 'error');
      return;
    }
    setSheetsBusy(true);
    try {
      const meta = await getSpreadsheetMeta(token, spreadsheetId);
      setSelectedSheetMeta(meta);
      const firstTab = meta.sheets[0]?.title || '';
      setSelectedTabTitle(firstTab);
      if (firstTab) {
        const rows = await readSheetValues(token, spreadsheetId, firstTab, 'A1:L40');
        setSheetPreviewRows(rows);
      } else {
        setSheetPreviewRows([]);
      }
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Không đọc được nội dung Google Sheet',
        'error'
      );
    } finally {
      setSheetsBusy(false);
    }
  };

  const handleSwitchSheetTab = async (tabTitle: string) => {
    if (!selectedSheetMeta) return;
    const token = accessToken || getWorkspaceAccessToken();
    if (!token) return;
    setSelectedTabTitle(tabTitle);
    setSheetsBusy(true);
    try {
      const rows = await readSheetValues(
        token,
        selectedSheetMeta.spreadsheetId,
        tabTitle,
        'A1:L40'
      );
      setSheetPreviewRows(rows);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Không đọc được trang tính',
        'error'
      );
    } finally {
      setSheetsBusy(false);
    }
  };

  const handleCreateNewSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = accessToken || getWorkspaceAccessToken();
    if (!token) {
      notify('Vui lòng bấm Sign in with Google trước khi tạo Google Sheet', 'error');
      return;
    }
    setSheetsBusy(true);
    try {
      const { meta, totalRowsWritten } = await createErpSpreadsheet(
        token,
        newSheetTitle,
        state,
        sheetPreset
      );
      setSelectedSheetMeta(meta);
      const firstTab = meta.sheets[0]?.title || '';
      setSelectedTabTitle(firstTab);
      if (firstTab) {
        const rows = await readSheetValues(token, meta.spreadsheetId, firstTab, 'A1:L40');
        setSheetPreviewRows(rows);
      }
      if (googleUser?.emailVerified) {
        await recordSheetExportInFirestore(state, {
          spreadsheetId: meta.spreadsheetId,
          spreadsheetUrl: meta.spreadsheetUrl,
          title: meta.title,
          sheetType: sheetPreset,
          rowCount: totalRowsWritten,
        });
        await refreshFirestore();
      }
      await refreshSpreadsheets(token);
      notify(`Đã tạo & xuất ${totalRowsWritten} dòng lên Google Sheets`);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Tạo Google Sheets thất bại',
        'error'
      );
    } finally {
      setSheetsBusy(false);
    }
  };

  const activeRepairsList = useMemo(
    () => state.repairs.filter((r) => r.outcome === 'active').slice(0, 20),
    [state.repairs]
  );

  const handlePickRepairForCalendar = (code: string) => {
    setLinkedRepairCode(code);
    const ticket = state.repairs.find((r) => r.code === code);
    if (!ticket) return;
    setEventSummary(
      `[${ticket.code}] ${ticket.serviceType === 'onsite' ? 'Sửa tận nơi' : 'Hẹn giao/sửa'}: ${ticket.deviceName}`
    );
    setEventLocation(
      ticket.mapUrl || ticket.customerAddress || state.settings.address || '2KCom'
    );
    setEventDescription(
      `Khách: ${ticket.customerName} (${ticket.customerPhone})\nLỗi: ${ticket.issue}\nKTV: ${ticket.technician}\nBáo giá: ${formatVnd(
        ticket.quotedPrice
      )}`
    );
  };

  const resetEventForm = () => {
    setEditingEventId(null);
    setLinkedRepairCode('');
    setEventSummary('');
    setEventLocation('');
    setEventDescription('');
  };

  const handleSubmitCalendarForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = accessToken || getWorkspaceAccessToken();
    if (!token) {
      notify('Vui lòng đăng nhập Google trước khi tạo/sửa lịch hẹn', 'error');
      return;
    }
    if (!eventSummary.trim()) {
      notify('Vui lòng nhập tiêu đề lịch hẹn', 'error');
      return;
    }
    const startDate = new Date(eventStartLocal);
    const endDate = new Date(eventEndLocal);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
      notify('Thời gian kết thúc phải sau thời gian bắt đầu', 'error');
      return;
    }

    if (editingEventId) {
      setConfirmAction({
        kind: 'update-event',
        calendarId: selectedCalendarId,
        eventId: editingEventId,
        summary: eventSummary.trim(),
        description: eventDescription.trim(),
        location: eventLocation.trim(),
        startIso: startDate.toISOString(),
        endIso: endDate.toISOString(),
        repairCode: linkedRepairCode || undefined,
      });
      return;
    }

    setCalendarBusy(true);
    try {
      const created = await createCalendarEvent(token, selectedCalendarId, {
        summary: eventSummary.trim(),
        description: eventDescription.trim(),
        location: eventLocation.trim(),
        startIso: startDate.toISOString(),
        endIso: endDate.toISOString(),
        repairCode: linkedRepairCode || undefined,
      });
      if (googleUser?.emailVerified) {
        await recordCalendarLinkInFirestore(state, {
          calendarId: selectedCalendarId,
          eventId: created.id,
          summary: created.summary || eventSummary.trim(),
          startIso: created.start?.dateTime || startDate.toISOString(),
          endIso: created.end?.dateTime || endDate.toISOString(),
          repairCode: linkedRepairCode || undefined,
          status: 'scheduled',
        });
        await refreshFirestore();
      }
      resetEventForm();
      await refreshCalendarData(token, selectedCalendarId);
      notify('Đã tạo lịch hẹn trên Google Calendar');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Tạo lịch hẹn Google Calendar thất bại',
        'error'
      );
    } finally {
      setCalendarBusy(false);
    }
  };

  const handleSyncFirestoreNow = async () => {
    if (!googleUser) {
      notify('Vui lòng bấm Sign in with Google trước khi đồng bộ Firestore', 'error');
      return;
    }
    setFsBusy(true);
    try {
      const res = await syncWorkspaceToFirestore(state);
      await refreshFirestore();
      notify(`Đã đồng bộ ${res.syncedRepairs} phiếu sửa và tổng quan lên Firebase Firestore`);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Đồng bộ Firestore thất bại',
        'error'
      );
    } finally {
      setFsBusy(false);
    }
  };

  const executeConfirmedWorkspaceAction = async () => {
    if (!confirmAction) return;
    const action = confirmAction;
    setConfirmAction(null);

    const token = accessToken || getWorkspaceAccessToken();
    if (!token) {
      notify('Phiên Google Workspace đã hết hạn, vui lòng đăng nhập lại', 'error');
      return;
    }

    if (action.kind === 'overwrite-sheet') {
      setSheetsBusy(true);
      try {
        const { meta, totalRowsWritten } = await syncErpToExistingSpreadsheet(
          token,
          action.spreadsheet.id,
          state,
          action.preset
        );
        setSelectedSheetMeta(meta);
        const firstTab = meta.sheets[0]?.title || '';
        setSelectedTabTitle(firstTab);
        if (firstTab) {
          const rows = await readSheetValues(token, meta.spreadsheetId, firstTab, 'A1:L40');
          setSheetPreviewRows(rows);
        }
        if (googleUser?.emailVerified) {
          await recordSheetExportInFirestore(state, {
            spreadsheetId: meta.spreadsheetId,
            spreadsheetUrl: meta.spreadsheetUrl,
            title: meta.title,
            sheetType: action.preset,
            rowCount: totalRowsWritten,
          });
          await refreshFirestore();
        }
        notify(`Đã cập nhật ${totalRowsWritten} dòng lên "${meta.title}"`);
      } catch (err) {
        notify(
          err instanceof Error ? err.message : 'Cập nhật Google Sheet thất bại',
          'error'
        );
      } finally {
        setSheetsBusy(false);
      }
      return;
    }

    if (action.kind === 'update-event') {
      setCalendarBusy(true);
      try {
        const updated = await updateCalendarEvent(token, action.calendarId, action.eventId, {
          summary: action.summary,
          description: action.description,
          location: action.location,
          startIso: action.startIso,
          endIso: action.endIso,
          repairCode: action.repairCode,
        });
        if (googleUser?.emailVerified) {
          await recordCalendarLinkInFirestore(state, {
            calendarId: action.calendarId,
            eventId: updated.id,
            summary: updated.summary || action.summary,
            startIso: updated.start?.dateTime || action.startIso,
            endIso: updated.end?.dateTime || action.endIso,
            repairCode: action.repairCode,
            status: 'scheduled',
          });
          await refreshFirestore();
        }
        resetEventForm();
        await refreshCalendarData(token, action.calendarId);
        notify('Đã cập nhật sự kiện trên Google Calendar');
      } catch (err) {
        notify(
          err instanceof Error ? err.message : 'Cập nhật Google Calendar thất bại',
          'error'
        );
      } finally {
        setCalendarBusy(false);
      }
      return;
    }

    if (action.kind === 'delete-event') {
      setCalendarBusy(true);
      try {
        await deleteCalendarEvent(token, action.calendarId, action.event.id);
        if (googleUser?.emailVerified) {
          await recordCalendarLinkInFirestore(state, {
            calendarId: action.calendarId,
            eventId: action.event.id,
            summary: action.event.summary || 'Sự kiện đã xoá',
            startIso:
              action.event.start?.dateTime ||
              action.event.start?.date ||
              new Date().toISOString(),
            endIso:
              action.event.end?.dateTime ||
              action.event.end?.date ||
              new Date().toISOString(),
            status: 'cancelled',
          });
          await refreshFirestore();
        }
        if (editingEventId === action.event.id) resetEventForm();
        await refreshCalendarData(token, action.calendarId);
        notify('Đã xoá sự kiện khỏi Google Calendar', 'info');
      } catch (err) {
        notify(
          err instanceof Error ? err.message : 'Xoá sự kiện Google Calendar thất bại',
          'error'
        );
      } finally {
        setCalendarBusy(false);
      }
    }
  };

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header + Google Sign-In Gate */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight flex items-center gap-2 text-slate-900 dark:text-white">
            <Cloud className="h-5 w-5 text-sky-400" />
            <span>Google Sheets, Google Calendar &amp; Cloud Firestore</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Xuất &amp; đồng bộ báo cáo lên Google Sheets, đặt lịch sửa máy / kèo tận nơi trên Google Calendar và lưu đám mây Firebase Firestore.
          </p>
        </div>

        {accessToken && googleUser ? (
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-emerald-300">
              Đã kết nối: <strong>{googleUser.email || googleUser.displayName}</strong>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 font-medium text-slate-300 hover:text-rose-400 hover:border-rose-500/40"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Đăng xuất Google</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={authBusy}
            onClick={handleGoogleSignIn}
            className="gsi-material-button inline-flex items-center gap-2.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 shadow-sm hover:bg-slate-50 transition-colors disabled:opacity-60"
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

      {!accessToken && (
        <div className="rounded-xl border border-dashed border-amber-500/40 bg-amber-500/8 p-6 text-center text-xs text-amber-200 space-y-2">
          <div className="font-semibold text-sm text-amber-300">
            Kết nối Google để sử dụng Google Sheets, Google Calendar &amp; Cloud Firestore
          </div>
          <p className="text-slate-400 max-w-xl mx-auto">
            Bấm nút <strong>Sign in with Google</strong> ở trên để cấp quyền truy cập bảng tính, lịch hẹn và đồng bộ đám mây (token chỉ giữ an toàn trong bộ nhớ phiên hiện tại).
          </p>
        </div>
      )}

      {/* 1. GOOGLE SHEETS & GOOGLE CALENDAR */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
        {/* Google Sheets Card */}
        <div className="rounded-xl border border-emerald-500/35 bg-white dark:bg-[#111927] p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-emerald-400" />
                <span>Google Sheets · Báo cáo &amp; Bảng tính</span>
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Tạo mới hoặc đồng bộ dữ liệu Sửa chữa, Kho máy, Đơn hàng và Hoa hồng lên Google Sheets
              </p>
            </div>
            <button
              type="button"
              disabled={!accessToken || sheetsBusy}
              onClick={() => void refreshSpreadsheets()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-medium text-slate-300 hover:border-emerald-500 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${sheetsBusy ? 'animate-spin' : ''}`} />
              <span>Tải danh sách</span>
            </button>
          </div>

          <form onSubmit={handleCreateNewSheet} className="space-y-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-400 mb-1">
                  Tên bảng tính mới
                </label>
                <input
                  type="text"
                  required
                  value={newSheetTitle}
                  onChange={(e) => setNewSheetTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111927] px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-400 mb-1">
                  Bộ dữ liệu xuất
                </label>
                <select
                  value={sheetPreset}
                  onChange={(e) => setSheetPreset(e.target.value as SheetExportPreset)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111927] px-2.5 py-2 text-xs"
                >
                  <option value="full">Toàn bộ (5 tab)</option>
                  <option value="repairs">Phiếu sửa chữa</option>
                  <option value="inventory">Kho Laptop/PC/LK</option>
                  <option value="sales">Đơn hàng &amp; POS</option>
                  <option value="commissions">Hoa hồng kèo</option>
                  <option value="overview">Tổng quan chỉ số</option>
                </select>
              </div>
            </div>
            <button
              type="submit"
              disabled={!accessToken || sheetsBusy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Tạo Google Sheet mới từ dữ liệu hiện tại</span>
            </button>
          </form>

          {/* Existing Spreadsheets */}
          <div className="space-y-2 max-h-[210px] overflow-y-auto pr-1">
            {sheetsList.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-800 py-5 text-center text-slate-400">
                {accessToken
                  ? 'Chưa có bảng tính nào hoặc bấm "Tải danh sách".'
                  : 'Đăng nhập Google để liệt kê bảng tính Google Sheets.'}
              </div>
            ) : (
              sheetsList.map((f) => (
                <div
                  key={f.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-2.5"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white truncate">
                      {f.name}
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                      Cập nhật: {formatDateTime(f.modifiedTime)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={sheetsBusy}
                      onClick={() => void handleInspectSpreadsheet(f.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-sky-500/40 bg-sky-500/10 px-2 py-1 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/20"
                    >
                      <FolderOpen className="h-3 w-3" />
                      <span>Xem</span>
                    </button>
                    <button
                      type="button"
                      disabled={sheetsBusy}
                      onClick={() =>
                        setConfirmAction({
                          kind: 'overwrite-sheet',
                          spreadsheet: f,
                          preset: sheetPreset,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20"
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span>Cập nhật</span>
                    </button>
                    {isSafeHttpUrl(f.webViewLink) && (
                      <a
                        href={f.webViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-md border border-slate-300 dark:border-slate-700 p-1 text-slate-300 hover:text-emerald-400"
                        title="Mở trên Google Sheets"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Selected Sheet Metadata & Live Table Preview */}
          {selectedSheetMeta && (
            <div className="rounded-lg border border-emerald-500/30 bg-[#0e1523] p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-emerald-300 flex items-center gap-1.5 truncate">
                  <Table2 className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{selectedSheetMeta.title}</span>
                </div>
                {isSafeHttpUrl(selectedSheetMeta.spreadsheetUrl) && (
                  <a
                    href={selectedSheetMeta.spreadsheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:underline shrink-0"
                  >
                    <span>Mở Google Sheets</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {selectedSheetMeta.sheets.map((tab) => (
                  <button
                    key={tab.sheetId}
                    type="button"
                    onClick={() => void handleSwitchSheetTab(tab.title)}
                    className={`rounded-md border px-2 py-1 text-[11px] font-mono ${
                      selectedTabTitle === tab.title
                        ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300 font-semibold'
                        : 'border-slate-700 text-slate-400 hover:text-white'
                    }`}
                  >
                    {tab.title}
                  </button>
                ))}
              </div>

              <div className="overflow-x-auto max-h-[200px] border border-slate-800 rounded-md">
                {sheetPreviewRows.length === 0 ? (
                  <div className="p-4 text-center text-slate-400">Trang tính này đang trống.</div>
                ) : (
                  <table className="w-full text-left border-collapse text-[11px]">
                    <tbody>
                      {sheetPreviewRows.slice(0, 15).map((row, rIdx) => (
                        <tr
                          key={rIdx}
                          className={
                            rIdx === 0
                              ? 'bg-slate-800/80 font-semibold text-amber-300'
                              : 'border-t border-slate-800/80 text-slate-300'
                          }
                        >
                          {row.slice(0, 8).map((cell, cIdx) => (
                            <td key={cIdx} className="px-2 py-1.5 whitespace-nowrap max-w-[160px] truncate">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Google Calendar Card */}
        <div className="rounded-xl border border-sky-500/35 bg-white dark:bg-[#111927] p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Calendar className="h-4 w-4 text-sky-400" />
                <span>Google Calendar · Lịch hẹn &amp; Giao nhận</span>
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Đặt lịch sửa tận nơi, hẹn khách nhận máy, lịch bảo hành và đồng bộ trực tiếp lên Google Calendar
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {calendars.length > 0 && (
                <select
                  value={selectedCalendarId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedCalendarId(nextId);
                    void refreshCalendarData(accessToken, nextId);
                  }}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-2.5 py-1.5 text-[11px] max-w-[180px]"
                >
                  {calendars.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.primary ? `★ ${c.summary}` : c.summary}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                disabled={!accessToken || calendarBusy}
                onClick={() => void refreshCalendarData()}
                className="rounded-lg border border-slate-300 dark:border-slate-700 p-1.5 text-slate-300 hover:border-sky-500 disabled:opacity-50"
                title="Làm mới lịch hẹn"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${calendarBusy ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <form
            onSubmit={handleSubmitCalendarForm}
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-3.5 space-y-2.5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-medium text-slate-400 mb-1">
                  Gắn nhanh từ Phiếu sửa (tuỳ chọn)
                </label>
                <select
                  value={linkedRepairCode}
                  onChange={(e) => handlePickRepairForCalendar(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111927] px-2.5 py-2 text-xs"
                >
                  <option value="">-- Tự nhập lịch hẹn mới --</option>
                  {activeRepairsList.map((r) => (
                    <option key={r.id} value={r.code}>
                      {r.code} · {r.deviceName} ({r.customerName})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-400 mb-1">
                  Tiêu đề lịch hẹn *
                </label>
                <input
                  type="text"
                  required
                  value={eventSummary}
                  onChange={(e) => setEventSummary(e.target.value)}
                  placeholder="VD: Giao máy Dell XPS - Anh Nam"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111927] px-3 py-2 text-xs focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-medium text-slate-400 mb-1">Bắt đầu</label>
                <input
                  type="datetime-local"
                  required
                  value={eventStartLocal}
                  onChange={(e) => setEventStartLocal(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111927] px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-400 mb-1">Kết thúc</label>
                <input
                  type="datetime-local"
                  required
                  value={eventEndLocal}
                  onChange={(e) => setEventEndLocal(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111927] px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-medium text-slate-400 mb-1">
                  Địa điểm / Link Google Maps
                </label>
                <input
                  type="text"
                  value={eventLocation}
                  onChange={(e) => setEventLocation(e.target.value)}
                  placeholder="Địa chỉ khách hoặc link Google Maps"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111927] px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-400 mb-1">Ghi chú lịch hẹn</label>
                <input
                  type="text"
                  value={eventDescription}
                  onChange={(e) => setEventDescription(e.target.value)}
                  placeholder="SĐT khách, KTV phụ trách, báo giá..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111927] px-3 py-1.5 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={!accessToken || calendarBusy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
              >
                <CalendarPlus className="h-3.5 w-3.5" />
                <span>
                  {editingEventId ? 'Cập nhật lịch hẹn này' : 'Thêm lên Google Calendar'}
                </span>
              </button>
              {editingEventId && (
                <button
                  type="button"
                  onClick={resetEventForm}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 font-medium text-slate-300"
                >
                  Huỷ sửa
                </button>
              )}
            </div>
          </form>

          {/* Upcoming Events */}
          <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
            {events.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-800 py-6 text-center text-slate-400">
                {accessToken
                  ? 'Không có sự kiện nào trong 30 ngày tới.'
                  : 'Đăng nhập Google để xem & tạo lịch hẹn trên Google Calendar.'}
              </div>
            ) : (
              events.map((ev) => {
                const startText = ev.start?.dateTime
                  ? formatDateTime(ev.start.dateTime)
                  : ev.start?.date || 'Cả ngày';
                const repairCodeTag = ev.extendedProperties?.private?.erpRepairCode;
                return (
                  <div
                    key={ev.id}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-2.5"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                        <span>{ev.summary || '(Không tiêu đề)'}</span>
                        {repairCodeTag && (
                          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                            {repairCodeTag}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-sky-400">{startText}</div>
                      {ev.location && (
                        <div className="text-[11px] text-slate-400 flex items-center gap-1 truncate">
                          <MapPin className="h-3 w-3 shrink-0 text-emerald-400" />
                          <span className="truncate">{ev.location}</span>
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {isSafeHttpUrl(ev.htmlLink) && (
                        <a
                          href={ev.htmlLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-md border border-slate-300 dark:border-slate-700 p-1 text-slate-300 hover:text-sky-400"
                          title="Mở trên Google Calendar"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        disabled={calendarBusy}
                        onClick={() => {
                          setEditingEventId(ev.id);
                          setEventSummary(ev.summary || '');
                          setEventLocation(ev.location || '');
                          setEventDescription(ev.description || '');
                          setLinkedRepairCode(repairCodeTag || '');
                          if (ev.start?.dateTime) {
                            setEventStartLocal(toLocalDateTimeInput(new Date(ev.start.dateTime)));
                          }
                          if (ev.end?.dateTime) {
                            setEventEndLocal(toLocalDateTimeInput(new Date(ev.end.dateTime)));
                          }
                        }}
                        title="Sửa sự kiện"
                        className="rounded-md border border-amber-500/40 p-1 text-amber-300 hover:bg-amber-500/15"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={calendarBusy}
                        onClick={() =>
                          setConfirmAction({
                            kind: 'delete-event',
                            calendarId: selectedCalendarId,
                            event: ev,
                          })
                        }
                        title="Xoá sự kiện"
                        className="rounded-md border border-rose-500/40 p-1 text-rose-400 hover:bg-rose-500/15"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* 2. CLOUD FIRESTORE WORKSPACE SYNC */}
      <div className="rounded-xl border border-amber-500/35 bg-white dark:bg-[#111927] p-5 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Database className="h-4 w-4 text-amber-400" />
              <span>Firebase Firestore · Lưu trữ Đám mây &amp; Lịch sử Đồng bộ</span>
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Lưu các chỉ số cửa hàng, phiếu sửa chữa, lịch sử xuất Google Sheets và lịch hẹn Calendar trực tiếp lên Cloud Firestore.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!googleUser || fsBusy}
              onClick={() => void refreshFirestore()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 font-medium text-slate-300 hover:border-amber-500 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${fsBusy ? 'animate-spin' : ''}`} />
              <span>Tải từ Firestore</span>
            </button>
            <button
              type="button"
              disabled={!googleUser || fsBusy}
              onClick={() => void handleSyncFirestoreNow()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Đồng bộ lên Firestore ngay</span>
            </button>
          </div>
        </div>

        {!googleUser ? (
          <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-800 py-6 text-center text-slate-400">
            Đăng nhập bằng Google để xem và đồng bộ dữ liệu lên Cloud Firestore.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-3.5 space-y-2">
              <div className="font-semibold text-amber-300">Tóm tắt Workspace Firestore</div>
              {fsOverview?.workspace ? (
                <div className="space-y-1 text-[11px] text-slate-300">
                  <div>Cửa hàng: <strong>{fsOverview.workspace.storeName}</strong></div>
                  <div>Phiếu sửa: <strong className="font-mono">{fsOverview.workspace.repairCount}</strong> · Kho máy: <strong className="font-mono">{fsOverview.workspace.deviceCount}</strong></div>
                  <div>Linh kiện: <strong className="font-mono">{fsOverview.workspace.partCount}</strong> · Đơn hàng: <strong className="font-mono">{fsOverview.workspace.orderCount}</strong></div>
                  <div>Khách hàng: <strong className="font-mono">{fsOverview.workspace.customerCount}</strong> · Nhân sự: <strong className="font-mono">{fsOverview.workspace.staffCount}</strong></div>
                  {fsOverview.workspace.updatedAt && (
                    <div className="text-slate-400 pt-1">
                      Cập nhật: {formatDateTime(fsOverview.workspace.updatedAt)}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-slate-400">Chưa có bản ghi Firestore. Bấm &quot;Đồng bộ lên Firestore ngay&quot; để khởi tạo.</div>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-3.5 space-y-2">
              <div className="font-semibold text-emerald-300">
                Google Sheets đã xuất ({fsOverview?.sheetExports.length || 0})
              </div>
              <div className="space-y-1.5 max-h-[150px] overflow-y-auto">
                {(fsOverview?.sheetExports || []).length === 0 ? (
                  <div className="text-slate-400">Chưa ghi nhận lần xuất Sheet nào.</div>
                ) : (
                  fsOverview!.sheetExports.map((s) => (
                    <div key={s.id} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate text-slate-200">{s.title} ({s.rowCount} dòng)</span>
                      {isSafeHttpUrl(s.spreadsheetUrl) && (
                        <a
                          href={s.spreadsheetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-emerald-400 hover:underline shrink-0"
                        >
                          Mở
                        </a>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-3.5 space-y-2">
              <div className="font-semibold text-sky-300">
                Lịch Calendar đã liên kết ({fsOverview?.calendarLinks.length || 0})
              </div>
              <div className="space-y-1.5 max-h-[150px] overflow-y-auto">
                {(fsOverview?.calendarLinks || []).length === 0 ? (
                  <div className="text-slate-400">Chưa có lịch hẹn nào được đồng bộ.</div>
                ) : (
                  fsOverview!.calendarLinks.map((c) => (
                    <div key={c.id} className="text-[11px] flex items-center justify-between gap-2">
                      <span className="truncate text-slate-200">{c.summary}</span>
                      <span className="font-mono text-[10px] text-slate-400 shrink-0">
                        {c.status}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Explicit Confirmation Modal for Mutating / Deleting Google Sheets or Calendar Data */}
      <Modal
        open={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        title="Xác nhận thay đổi dữ liệu Google Workspace"
        maxWidth="sm"
      >
        {confirmAction && (
          <div className="space-y-4 text-xs">
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              {confirmAction.kind === 'overwrite-sheet' && (
                <>
                  Bạn có chắc chắn muốn cập nhật và ghi đè các tab dữ liệu 2KCom lên bảng tính Google Sheets{' '}
                  <strong className="text-amber-400">{confirmAction.spreadsheet.name}</strong>? Dữ liệu cũ trong các tab trùng tên sẽ được thay thế bằng dữ liệu mới nhất.
                </>
              )}
              {confirmAction.kind === 'update-event' && (
                <>
                  Bạn có chắc chắn muốn cập nhật sự kiện{' '}
                  <strong className="text-sky-400">{confirmAction.summary}</strong> trên Google Calendar?
                </>
              )}
              {confirmAction.kind === 'delete-event' && (
                <>
                  Bạn có chắc chắn muốn xoá sự kiện{' '}
                  <strong className="text-rose-400">
                    {confirmAction.event.summary || '(Không tiêu đề)'}
                  </strong>{' '}
                  khỏi Google Calendar? Thao tác này không thể hoàn tác.
                </>
              )}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 font-medium"
              >
                Huỷ bỏ
              </button>
              <button
                type="button"
                onClick={() => void executeConfirmedWorkspaceAction()}
                className={`rounded-lg px-4 py-2 font-semibold ${
                  confirmAction.kind === 'delete-event'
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
