import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { ErpState } from '../types/erp';
import type { SheetExportPreset } from './googleSheets';

const DEFAULT_WORKSPACE_ID = 'default';

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `doc_${Date.now()}`;
}

function clampStr(raw: string | undefined, maxLen: number, fallback = ''): string {
  const s = (raw || fallback).trim();
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

export interface FirestoreWorkspaceOverview {
  workspace: {
    storeName: string;
    repairCount: number;
    deviceCount: number;
    partCount: number;
    orderCount: number;
    customerCount: number;
    staffCount: number;
    updatedAt?: string;
  } | null;
  repairs: {
    id: string;
    code: string;
    deviceName: string;
    step: number;
    outcome: string;
    waitingForParts: boolean;
    quotedPrice: number;
  }[];
  calendarLinks: {
    id: string;
    calendarId: string;
    eventId: string;
    summary: string;
    startIso: string;
    endIso: string;
    repairCode?: string;
    status: string;
  }[];
  sheetExports: {
    id: string;
    spreadsheetId: string;
    spreadsheetUrl: string;
    title: string;
    sheetType: string;
    rowCount: number;
  }[];
}

function requireVerifiedUser() {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Vui lòng đăng nhập tài khoản Google trước khi đồng bộ Firestore.');
  }
  if (!user.emailVerified) {
    throw new Error('Tài khoản Google chưa xác minh email để ghi dữ liệu Firestore.');
  }
  return user;
}

async function ensureUserAndWorkspaceDocs(state: ErpState): Promise<string> {
  const user = requireVerifiedUser();
  const uid = sanitizeId(user.uid);
  const displayName = clampStr(user.displayName || user.email || 'Quản trị 2KCom', 80, '2KCom User');
  const email = clampStr(user.email || '', 160, 'unknown@example.com');
  const storeName = clampStr(state.settings.storeName, 100, '2KCom');

  // 1. Public non-PII user document
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  try {
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      await setDoc(userRef, {
        uid,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }

  // 2. Private PII document
  const privatePath = `users/${uid}/private/info`;
  const privateRef = doc(db, 'users', uid, 'private', 'info');
  try {
    const privSnap = await getDoc(privateRef);
    if (!privSnap.exists()) {
      await setDoc(privateRef, {
        uid,
        email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(privateRef, {
        email,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, privatePath);
  }

  // 3. Parent Workspace summary document
  const wsPath = `users/${uid}/workspaces/${DEFAULT_WORKSPACE_ID}`;
  const wsRef = doc(db, 'users', uid, 'workspaces', DEFAULT_WORKSPACE_ID);
  const counts = {
    storeName,
    repairCount: Math.max(0, Math.min(1000000, Math.floor(state.repairs.length))),
    deviceCount: Math.max(0, Math.min(1000000, Math.floor(state.devices.length))),
    partCount: Math.max(0, Math.min(1000000, Math.floor(state.parts.length))),
    orderCount: Math.max(0, Math.min(1000000, Math.floor(state.orders.length))),
    customerCount: Math.max(0, Math.min(1000000, Math.floor(state.customers.length))),
    staffCount: Math.max(0, Math.min(10000, Math.floor(state.staff.length))),
  };
  try {
    const wsSnap = await getDoc(wsRef);
    if (!wsSnap.exists()) {
      await setDoc(wsRef, {
        id: DEFAULT_WORKSPACE_ID,
        ownerId: uid,
        ...counts,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(wsRef, {
        ...counts,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, wsPath);
  }

  return uid;
}

export async function syncWorkspaceToFirestore(state: ErpState): Promise<{
  uid: string;
  syncedRepairs: number;
}> {
  const uid = await ensureUserAndWorkspaceDocs(state);
  const recentRepairs = state.repairs.slice(0, 15);
  let syncedRepairs = 0;

  for (const r of recentRepairs) {
    const repairId = sanitizeId(r.id || r.code);
    const path = `users/${uid}/workspaces/${DEFAULT_WORKSPACE_ID}/repairs/${repairId}`;
    const ref = doc(db, 'users', uid, 'workspaces', DEFAULT_WORKSPACE_ID, 'repairs', repairId);
    const payload = {
      deviceName: clampStr(r.deviceName, 140, 'Thiết bị sửa chữa'),
      step: Math.max(1, Math.min(6, Math.floor(r.step || 1))),
      outcome:
        r.outcome === 'completed' || r.outcome === 'returned_unrepaired'
          ? r.outcome
          : 'active',
      waitingForParts: Boolean(r.waitingForParts),
      quotedPrice: Math.max(0, Math.min(1000000000, Number(r.quotedPrice) || 0)),
    };

    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          id: repairId,
          ownerId: uid,
          workspaceId: DEFAULT_WORKSPACE_ID,
          code: clampStr(r.code, 40, repairId).padEnd(2, '0'),
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        syncedRepairs += 1;
      } else {
        const existingData = snap.data();
        if (existingData?.outcome === 'active') {
          await updateDoc(ref, {
            ...payload,
            updatedAt: serverTimestamp(),
          });
          syncedRepairs += 1;
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  return { uid, syncedRepairs };
}

export async function recordSheetExportInFirestore(
  state: ErpState,
  params: {
    spreadsheetId: string;
    spreadsheetUrl: string;
    title: string;
    sheetType: SheetExportPreset;
    rowCount: number;
  }
): Promise<void> {
  const uid = await ensureUserAndWorkspaceDocs(state);
  const exportId = sanitizeId(`sheet_${params.spreadsheetId}_${params.sheetType}`);
  const path = `users/${uid}/workspaces/${DEFAULT_WORKSPACE_ID}/sheetExports/${exportId}`;
  const ref = doc(
    db,
    'users',
    uid,
    'workspaces',
    DEFAULT_WORKSPACE_ID,
    'sheetExports',
    exportId
  );

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: exportId,
        ownerId: uid,
        workspaceId: DEFAULT_WORKSPACE_ID,
        spreadsheetId: clampStr(params.spreadsheetId, 160, 'sheet_id'),
        spreadsheetUrl: clampStr(params.spreadsheetUrl, 512, 'https://docs.google.com/spreadsheets'),
        title: clampStr(params.title, 160, '2KCom Sheet'),
        sheetType: params.sheetType,
        rowCount: Math.max(0, Math.min(500000, Math.floor(params.rowCount))),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        title: clampStr(params.title, 160, '2KCom Sheet'),
        rowCount: Math.max(0, Math.min(500000, Math.floor(params.rowCount))),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function recordCalendarLinkInFirestore(
  state: ErpState,
  params: {
    calendarId: string;
    eventId: string;
    summary: string;
    startIso: string;
    endIso: string;
    repairCode?: string;
    status?: 'scheduled' | 'completed' | 'cancelled';
  }
): Promise<void> {
  const uid = await ensureUserAndWorkspaceDocs(state);
  const linkId = sanitizeId(`cal_${params.eventId}`);
  const path = `users/${uid}/workspaces/${DEFAULT_WORKSPACE_ID}/calendarLinks/${linkId}`;
  const ref = doc(
    db,
    'users',
    uid,
    'workspaces',
    DEFAULT_WORKSPACE_ID,
    'calendarLinks',
    linkId
  );

  const safeStatus = params.status || 'scheduled';
  const baseFields: Record<string, unknown> = {
    summary: clampStr(params.summary, 200, 'Lịch hẹn 2KCom'),
    startIso: clampStr(params.startIso, 64, new Date().toISOString()),
    endIso: clampStr(params.endIso, 64, new Date().toISOString()),
    status: safeStatus,
  };
  if (params.repairCode) {
    baseFields.repairCode = clampStr(params.repairCode, 40);
  }

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: linkId,
        ownerId: uid,
        workspaceId: DEFAULT_WORKSPACE_ID,
        calendarId: clampStr(params.calendarId, 160, 'primary'),
        eventId: clampStr(params.eventId, 160, linkId),
        ...baseFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (snap.data()?.status === 'scheduled') {
      await updateDoc(ref, {
        ...baseFields,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchFirestoreWorkspaceOverview(): Promise<FirestoreWorkspaceOverview> {
  const user = requireVerifiedUser();
  const uid = sanitizeId(user.uid);

  const wsPath = `users/${uid}/workspaces/${DEFAULT_WORKSPACE_ID}`;
  let workspace: FirestoreWorkspaceOverview['workspace'] = null;
  try {
    const wsSnap = await getDoc(doc(db, 'users', uid, 'workspaces', DEFAULT_WORKSPACE_ID));
    if (wsSnap.exists()) {
      const d = wsSnap.data();
      workspace = {
        storeName: String(d.storeName || '2KCom'),
        repairCount: Number(d.repairCount || 0),
        deviceCount: Number(d.deviceCount || 0),
        partCount: Number(d.partCount || 0),
        orderCount: Number(d.orderCount || 0),
        customerCount: Number(d.customerCount || 0),
        staffCount: Number(d.staffCount || 0),
        updatedAt:
          d.updatedAt && typeof d.updatedAt.toDate === 'function'
            ? d.updatedAt.toDate().toISOString()
            : undefined,
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, wsPath);
  }

  const repairsPath = `users/${uid}/workspaces/${DEFAULT_WORKSPACE_ID}/repairs`;
  const repairs: FirestoreWorkspaceOverview['repairs'] = [];
  try {
    const q = query(
      collection(db, 'users', uid, 'workspaces', DEFAULT_WORKSPACE_ID, 'repairs'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(20)
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const data = d.data();
      repairs.push({
        id: d.id,
        code: String(data.code || ''),
        deviceName: String(data.deviceName || ''),
        step: Number(data.step || 1),
        outcome: String(data.outcome || 'active'),
        waitingForParts: Boolean(data.waitingForParts),
        quotedPrice: Number(data.quotedPrice || 0),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, repairsPath);
  }

  const calPath = `users/${uid}/workspaces/${DEFAULT_WORKSPACE_ID}/calendarLinks`;
  const calendarLinks: FirestoreWorkspaceOverview['calendarLinks'] = [];
  try {
    const q = query(
      collection(db, 'users', uid, 'workspaces', DEFAULT_WORKSPACE_ID, 'calendarLinks'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(20)
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const data = d.data();
      calendarLinks.push({
        id: d.id,
        calendarId: String(data.calendarId || 'primary'),
        eventId: String(data.eventId || ''),
        summary: String(data.summary || ''),
        startIso: String(data.startIso || ''),
        endIso: String(data.endIso || ''),
        repairCode: data.repairCode ? String(data.repairCode) : undefined,
        status: String(data.status || 'scheduled'),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, calPath);
  }

  const sheetPath = `users/${uid}/workspaces/${DEFAULT_WORKSPACE_ID}/sheetExports`;
  const sheetExports: FirestoreWorkspaceOverview['sheetExports'] = [];
  try {
    const q = query(
      collection(db, 'users', uid, 'workspaces', DEFAULT_WORKSPACE_ID, 'sheetExports'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(20)
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const data = d.data();
      sheetExports.push({
        id: d.id,
        spreadsheetId: String(data.spreadsheetId || ''),
        spreadsheetUrl: String(data.spreadsheetUrl || ''),
        title: String(data.title || ''),
        sheetType: String(data.sheetType || 'full'),
        rowCount: Number(data.rowCount || 0),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, sheetPath);
  }

  return { workspace, repairs, calendarLinks, sheetExports };
}
