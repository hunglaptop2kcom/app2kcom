import crypto from 'node:crypto';
import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import type express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import type {
  AppPermission,
  ConnectedDeviceInfo,
  DevicePairingCodeInfo,
  ErpState,
  StaffAccountPublic,
  StaffMember,
} from '../src/types/erp.ts';
import {
  ALL_PERMISSIONS,
  getDefaultPermissionsForRole,
  hasPermission,
  isValidPermission,
} from '../src/utils/permissions.ts';

export interface StoredStaffAccount extends StaffAccountPublic {
  passwordHash: string;
}

interface AuthStoreData {
  accounts: StoredStaffAccount[];
}

interface SyncStoreData {
  revision: number;
  updatedAt: string;
  updatedBy: string;
  state: ErpState | null;
}

export interface AuthSession {
  token: string;
  accountId: string;
  deviceId: string;
  deviceName: string;
  deviceType: 'desktop' | 'mobile' | 'tablet';
  ipHint: string;
  createdAt: number;
  expiresAt: number;
}

interface ActivePairingRecord extends DevicePairingCodeInfo {
  expiresAtMs: number;
}

interface DevicePresenceEntry {
  deviceId: string;
  deviceName: string;
  deviceType: 'desktop' | 'mobile' | 'tablet';
  accountId: string;
  staffName: string;
  username: string;
  role: string;
  activeTab: string;
  connectedAt: string;
  lastSeenAt: string;
  ipHint: string;
  sockets: Set<WebSocket>;
}

const USERNAME_REGEX = /^[a-z0-9._-]{3,32}$/;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const PAIRING_TTL_MS = 5 * 60 * 1000;

export function createAuthAndSyncService(
  rootDir: string,
  options: {
    onStateSynced?: (state: ErpState) => void;
  } = {}
) {
  const DATA_DIR = path.resolve(rootDir, 'data');
  const AUTH_FILE = path.resolve(DATA_DIR, 'auth-store.json');
  const SYNC_FILE = path.resolve(DATA_DIR, 'erp-sync-state.json');

  if (!AUTH_FILE.startsWith(DATA_DIR + path.sep) || !SYNC_FILE.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid data storage directory path');
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });

  const loadAuthStore = (): AuthStoreData => {
    try {
      if (fs.existsSync(AUTH_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8')) as AuthStoreData;
        if (parsed && Array.isArray(parsed.accounts)) {
          return parsed;
        }
      }
    } catch {
      // fall back to empty store
    }
    return { accounts: [] };
  };

  const saveAuthStore = (store: AuthStoreData) => {
    fs.writeFileSync(AUTH_FILE, JSON.stringify(store, null, 2), 'utf8');
  };

  const loadSyncStore = (): SyncStoreData => {
    try {
      if (fs.existsSync(SYNC_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(SYNC_FILE, 'utf8')) as SyncStoreData;
        if (parsed && typeof parsed.revision === 'number') {
          return parsed;
        }
      }
    } catch {
      // fall back to empty sync store
    }
    return {
      revision: 0,
      updatedAt: '',
      updatedBy: '',
      state: null,
    };
  };

  const saveSyncStore = (store: SyncStoreData) => {
    fs.writeFileSync(SYNC_FILE, JSON.stringify(store), 'utf8');
  };

  const authStore: AuthStoreData = loadAuthStore();
  const syncStore: SyncStoreData = loadSyncStore();
  const sessions = new Map<string, AuthSession>();
  const pairingCodes = new Map<string, ActivePairingRecord>();
  const devices = new Map<string, DevicePresenceEntry>();

  if (syncStore.state && options.onStateSynced) {
    options.onStateSynced(syncStore.state);
  }

  const hashPassword = (password: string): string => {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    return `scrypt$${salt}$${derived}`;
  };

  // Seed default first-run admin account (admin / admin123) if none exists.
  // Optional ADMIN_BOOT_PASSCODE in env remains supported as a backup recovery passcode at login.
  if (authStore.accounts.length === 0) {
    authStore.accounts.push({
      id: `acc_${crypto.randomBytes(6).toString('hex')}`,
      staffId: 'st_1',
      staffName: 'Quản trị hệ thống',
      role: 'Quản trị hệ thống',
      username: 'admin',
      passwordHash: hashPassword('admin123'),
      permissions: [...ALL_PERMISSIONS],
      active: true,
      isPrimaryAdmin: true,
      isDefaultPassword: true,
      createdAt: new Date().toISOString(),
    });
    saveAuthStore(authStore);
  }

  const verifyPassword = (password: string, stored: string): boolean => {
    const parts = stored.split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const [, salt, hexHash] = parts;
    if (!salt || !hexHash) return false;
    try {
      const expected = Buffer.from(hexHash, 'hex');
      const actual = crypto.scryptSync(password, salt, 64);
      if (expected.length !== actual.length) return false;
      return crypto.timingSafeEqual(expected, actual);
    } catch {
      return false;
    }
  };

  const safeCompareStrings = (a: string, b: string): boolean => {
    const da = crypto.createHash('sha256').update(a).digest();
    const db = crypto.createHash('sha256').update(b).digest();
    return crypto.timingSafeEqual(da, db);
  };

  const toPublicAccount = (acc: StoredStaffAccount): StaffAccountPublic => ({
    id: acc.id,
    staffId: acc.staffId,
    staffName: acc.staffName,
    role: acc.role,
    username: acc.username,
    permissions: acc.permissions,
    active: acc.active,
    isPrimaryAdmin: acc.isPrimaryAdmin,
    isDefaultPassword: Boolean(acc.isDefaultPassword),
    createdAt: acc.createdAt,
    lastLoginAt: acc.lastLoginAt,
  });

  const sanitizeDeviceType = (raw?: string): 'desktop' | 'mobile' | 'tablet' => {
    if (raw === 'mobile' || raw === 'tablet') return raw;
    return 'desktop';
  };

  const extractIpHint = (req: express.Request | http.IncomingMessage): string => {
    const xff = req.headers['x-forwarded-for'];
    const raw = Array.isArray(xff) ? xff[0] : typeof xff === 'string' ? xff.split(',')[0] : '';
    const candidate = (raw || req.socket?.remoteAddress || '').trim();
    return candidate.replace(/^::ffff:/, '').slice(0, 48) || 'Trực tuyến';
  };

  const issueSession = (
    account: StoredStaffAccount,
    deviceMeta: {
      deviceId?: string;
      deviceName?: string;
      deviceType?: string;
      ipHint?: string;
    }
  ): AuthSession => {
    const now = Date.now();
    const token = crypto.randomBytes(32).toString('hex');
    const cleanDeviceId =
      typeof deviceMeta.deviceId === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(deviceMeta.deviceId)
        ? deviceMeta.deviceId
        : `dev_${crypto.randomBytes(6).toString('hex')}`;
    const cleanDeviceName =
      typeof deviceMeta.deviceName === 'string' && deviceMeta.deviceName.trim()
        ? deviceMeta.deviceName.trim().slice(0, 64)
        : 'Trình duyệt 2KCom';
    const session: AuthSession = {
      token,
      accountId: account.id,
      deviceId: cleanDeviceId,
      deviceName: cleanDeviceName,
      deviceType: sanitizeDeviceType(deviceMeta.deviceType),
      ipHint: deviceMeta.ipHint || 'Trực tuyến',
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS,
    };
    sessions.set(token, session);

    const existingDev = devices.get(cleanDeviceId);
    const nowIso = new Date(now).toISOString();
    if (existingDev) {
      existingDev.deviceName = cleanDeviceName;
      existingDev.deviceType = session.deviceType;
      existingDev.accountId = account.id;
      existingDev.staffName = account.staffName;
      existingDev.username = account.username;
      existingDev.role = account.role;
      existingDev.lastSeenAt = nowIso;
      existingDev.ipHint = session.ipHint;
    } else {
      devices.set(cleanDeviceId, {
        deviceId: cleanDeviceId,
        deviceName: cleanDeviceName,
        deviceType: session.deviceType,
        accountId: account.id,
        staffName: account.staffName,
        username: account.username,
        role: account.role,
        activeTab: 'overview',
        connectedAt: nowIso,
        lastSeenAt: nowIso,
        ipHint: session.ipHint,
        sockets: new Set(),
      });
    }

    account.lastLoginAt = nowIso;
    saveAuthStore(authStore);
    return session;
  };

  const getSessionFromToken = (
    token?: string
  ): { session: AuthSession; account: StoredStaffAccount } | null => {
    if (!token) return null;
    const session = sessions.get(token);
    if (!session) return null;
    if (Date.now() > session.expiresAt) {
      sessions.delete(token);
      return null;
    }
    const account = authStore.accounts.find((a) => a.id === session.accountId);
    if (!account || !account.active) {
      sessions.delete(token);
      return null;
    }
    return { session, account };
  };

  const extractBearerToken = (req: express.Request): string => {
    const authHeader = req.headers.authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      return authHeader.slice(7).trim();
    }
    return '';
  };

  const buildConnectedDeviceList = (): ConnectedDeviceInfo[] => {
    const nowMs = Date.now();
    const list: ConnectedDeviceInfo[] = [];
    for (const d of devices.values()) {
      const hasOpenSocket = Array.from(d.sockets).some((s) => s.readyState === WebSocket.OPEN);
      const recentSeen = nowMs - new Date(d.lastSeenAt).getTime() < 90_000;
      list.push({
        deviceId: d.deviceId,
        deviceName: d.deviceName,
        deviceType: d.deviceType,
        staffName: d.staffName,
        username: d.username,
        role: d.role,
        activeTab: d.activeTab,
        connectedAt: d.connectedAt,
        lastSeenAt: d.lastSeenAt,
        online: hasOpenSocket || recentSeen,
        ipHint: d.ipHint,
      });
    }
    return list.sort((a, b) => Number(b.online) - Number(a.online) || b.lastSeenAt.localeCompare(a.lastSeenAt));
  };

  const broadcastToAllClients = (payload: Record<string, unknown>, excludeDeviceId?: string) => {
    const serialized = JSON.stringify(payload);
    for (const dev of devices.values()) {
      if (excludeDeviceId && dev.deviceId === excludeDeviceId) continue;
      for (const ws of dev.sockets) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(serialized);
        }
      }
    }
  };

  const broadcastDeviceList = () => {
    broadcastToAllClients({
      type: 'devices:update',
      devices: buildConnectedDeviceList(),
    });
  };

  const revokeDeviceSessions = (deviceId: string) => {
    for (const [token, s] of sessions.entries()) {
      if (s.deviceId === deviceId) {
        sessions.delete(token);
      }
    }
    const dev = devices.get(deviceId);
    if (dev) {
      for (const ws of dev.sockets) {
        try {
          ws.send(JSON.stringify({ type: 'session:revoked', reason: 'Quản trị viên đã ngắt kết nối thiết bị này' }));
          ws.close(4001, 'Session revoked');
        } catch {
          // ignore closed socket
        }
      }
      devices.delete(deviceId);
    }
    broadcastDeviceList();
  };

  const revokeAccountSessions = (accountId: string) => {
    const affectedDeviceIds = new Set<string>();
    for (const [token, s] of sessions.entries()) {
      if (s.accountId === accountId) {
        sessions.delete(token);
        affectedDeviceIds.add(s.deviceId);
      }
    }
    for (const deviceId of affectedDeviceIds) {
      const dev = devices.get(deviceId);
      if (dev) {
        for (const ws of dev.sockets) {
          try {
            ws.send(JSON.stringify({ type: 'session:revoked', reason: 'Tài khoản đã bị khoá hoặc cập nhật bảo mật' }));
            ws.close(4001, 'Account disabled');
          } catch {
            // ignore
          }
        }
        devices.delete(deviceId);
      }
    }
    if (affectedDeviceIds.size > 0) {
      broadcastDeviceList();
    }
  };

  const isValidErpStateShape = (incoming: unknown): incoming is ErpState => {
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) return false;
    const obj = incoming as Record<string, unknown>;
    return (
      Array.isArray(obj.parts) &&
      Array.isArray(obj.repairs) &&
      Array.isArray(obj.staff) &&
      Array.isArray(obj.devices) &&
      typeof obj.settings === 'object' &&
      obj.settings !== null
    );
  };

  const applySyncStateUpdate = (
    incoming: ErpState,
    actorName: string,
    sourceDeviceId?: string
  ): SyncStoreData => {
    syncStore.revision += 1;
    syncStore.updatedAt = new Date().toISOString();
    syncStore.updatedBy = actorName;
    syncStore.state = incoming;
    saveSyncStore(syncStore);
    if (options.onStateSynced) {
      options.onStateSynced(incoming);
    }
    broadcastToAllClients(
      {
        type: 'sync:state',
        revision: syncStore.revision,
        updatedAt: syncStore.updatedAt,
        updatedBy: syncStore.updatedBy,
        sourceDeviceId: sourceDeviceId || '',
        state: syncStore.state,
      },
      sourceDeviceId
    );
    return syncStore;
  };

  // Middleware helpers exported for server.ts route protection
  const requireAuth = (
    req: express.Request,
    res: express.Response
  ): { session: AuthSession; account: StoredStaffAccount } | null => {
    const token = extractBearerToken(req);
    const resolved = getSessionFromToken(token);
    if (!resolved) {
      res.status(401).json({ ok: false, error: 'Phiên đăng nhập hết hạn hoặc chưa đăng nhập' });
      return null;
    }
    return resolved;
  };

  const requirePermission = (
    req: express.Request,
    res: express.Response,
    perm: AppPermission
  ): { session: AuthSession; account: StoredStaffAccount } | null => {
    const resolved = requireAuth(req, res);
    if (!resolved) return null;
    if (!hasPermission(resolved.account, perm)) {
      res.status(403).json({ ok: false, error: 'Tài khoản không có quyền thực hiện thao tác này' });
      return null;
    }
    return resolved;
  };

  const mountRoutes = (app: express.Express) => {
    app.use('/api/sync/push', (req, res, next) => next());

    app.get('/api/auth/status', (_req, res) => {
      const envPass = (process.env.ADMIN_BOOT_PASSCODE || '').trim();
      const primaryAdmin = authStore.accounts.find((a) => a.isPrimaryAdmin || a.username === 'admin');
      res.json({
        hasAccounts: authStore.accounts.length > 0,
        needsBootstrap: authStore.accounts.length === 0,
        usingDefaultAdminPassword: Boolean(primaryAdmin?.isDefaultPassword),
        envPasscodeConfigured: Boolean(envPass),
        syncRevision: syncStore.revision,
        hasSyncedState: Boolean(syncStore.state),
      });
    });

    // One-time atomic first-run admin setup
    app.post('/api/auth/bootstrap', (req, res) => {
      if (authStore.accounts.length > 0) {
        res.status(409).json({
          ok: false,
          error: 'Hệ thống đã có tài khoản Quản trị viên. Vui lòng đăng nhập bình thường.',
        });
        return;
      }

      const body = req.body as {
        staffName?: string;
        username?: string;
        password?: string;
        deviceId?: string;
        deviceName?: string;
        deviceType?: string;
      };
      const username = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
      const password = typeof body?.password === 'string' ? body.password : '';
      const staffName =
        typeof body?.staffName === 'string' && body.staffName.trim()
          ? body.staffName.trim().slice(0, 60)
          : 'Quản trị hệ thống';

      if (!USERNAME_REGEX.test(username)) {
        res.status(400).json({
          ok: false,
          error: 'Tên đăng nhập gồm 3–32 ký tự chữ thường, số hoặc dấu . _ -',
        });
        return;
      }
      if (password.length < 6 || password.length > 128) {
        res.status(400).json({
          ok: false,
          error: 'Mật khẩu quản trị phải từ 6 ký tự trở lên',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const adminAcc: StoredStaffAccount = {
        id: `acc_${crypto.randomBytes(6).toString('hex')}`,
        staffId: 'st_1',
        staffName,
        role: 'Quản trị hệ thống',
        username,
        passwordHash: hashPassword(password),
        permissions: [...ALL_PERMISSIONS],
        active: true,
        isPrimaryAdmin: true,
        createdAt: nowIso,
      };
      authStore.accounts.push(adminAcc);
      saveAuthStore(authStore);

      const session = issueSession(adminAcc, {
        deviceId: body?.deviceId,
        deviceName: body?.deviceName,
        deviceType: body?.deviceType,
        ipHint: extractIpHint(req),
      });

      res.json({
        ok: true,
        token: session.token,
        deviceId: session.deviceId,
        account: toPublicAccount(adminAcc),
        syncRevision: syncStore.revision,
        syncState: syncStore.state,
      });
    });

    app.post('/api/auth/login', (req, res) => {
      const body = req.body as {
        username?: string;
        password?: string;
        deviceId?: string;
        deviceName?: string;
        deviceType?: string;
      };
      const username = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
      const password = typeof body?.password === 'string' ? body.password : '';
      const envPass = (process.env.ADMIN_BOOT_PASSCODE || '').trim();

      if (!username || !password) {
        res.status(400).json({ ok: false, error: 'Vui lòng nhập tên đăng nhập và mật khẩu' });
        return;
      }

      let matched = authStore.accounts.find((a) => a.username === username);

      // Optional ADMIN_BOOT_PASSCODE override for primary admin recovery/login
      if (
        envPass &&
        (username === 'admin' || matched?.isPrimaryAdmin) &&
        safeCompareStrings(password, envPass)
      ) {
        if (!matched) {
          matched = {
            id: `acc_${crypto.randomBytes(6).toString('hex')}`,
            staffId: 'st_1',
            staffName: 'Quản trị hệ thống',
            role: 'Quản trị hệ thống',
            username,
            passwordHash: hashPassword(envPass),
            permissions: [...ALL_PERMISSIONS],
            active: true,
            isPrimaryAdmin: true,
            createdAt: new Date().toISOString(),
          };
          authStore.accounts.push(matched);
          saveAuthStore(authStore);
        }
      } else if (!matched || !verifyPassword(password, matched.passwordHash)) {
        res.status(401).json({ ok: false, error: 'Sai tên đăng nhập hoặc mật khẩu' });
        return;
      }

      if (!matched.active) {
        res.status(403).json({
          ok: false,
          error: 'Tài khoản nhân viên này đã bị Quản trị viên tạm khoá',
        });
        return;
      }

      const session = issueSession(matched, {
        deviceId: body?.deviceId,
        deviceName: body?.deviceName,
        deviceType: body?.deviceType,
        ipHint: extractIpHint(req),
      });

      broadcastDeviceList();

      res.json({
        ok: true,
        token: session.token,
        deviceId: session.deviceId,
        account: toPublicAccount(matched),
        syncRevision: syncStore.revision,
        syncState: syncStore.state,
      });
    });

    app.post('/api/auth/pair-login', (req, res) => {
      const body = req.body as {
        code?: string;
        deviceId?: string;
        deviceName?: string;
        deviceType?: string;
      };
      const code = typeof body?.code === 'string' ? body.code.trim() : '';
      if (!/^\d{6}$/.test(code)) {
        res.status(400).json({ ok: false, error: 'Mã ghép nối phải gồm đúng 6 chữ số' });
        return;
      }

      const record = pairingCodes.get(code);
      if (!record || Date.now() > record.expiresAtMs) {
        pairingCodes.delete(code);
        res.status(401).json({ ok: false, error: 'Mã ghép nối không hợp lệ hoặc đã hết hạn (5 phút)' });
        return;
      }

      // Single-use pairing code
      pairingCodes.delete(code);

      const account = authStore.accounts.find((a) => a.id === record.targetAccountId);
      if (!account || !account.active) {
        res.status(403).json({ ok: false, error: 'Tài khoản được cấp mã đã bị khoá hoặc không tồn tại' });
        return;
      }

      const session = issueSession(account, {
        deviceId: body?.deviceId,
        deviceName: body?.deviceName,
        deviceType: body?.deviceType,
        ipHint: extractIpHint(req),
      });

      broadcastDeviceList();

      res.json({
        ok: true,
        token: session.token,
        deviceId: session.deviceId,
        account: toPublicAccount(account),
        syncRevision: syncStore.revision,
        syncState: syncStore.state,
      });
    });

    app.get('/api/auth/me', (req, res) => {
      const resolved = requireAuth(req, res);
      if (!resolved) return;
      res.json({
        ok: true,
        account: toPublicAccount(resolved.account),
        deviceId: resolved.session.deviceId,
        syncRevision: syncStore.revision,
        updatedAt: syncStore.updatedAt,
      });
    });

    app.post('/api/auth/logout', (req, res) => {
      const token = extractBearerToken(req);
      const resolved = getSessionFromToken(token);
      if (resolved) {
        sessions.delete(token);
        revokeDeviceSessions(resolved.session.deviceId);
      }
      res.json({ ok: true });
    });

    app.post('/api/auth/change-password', (req, res) => {
      const resolved = requireAuth(req, res);
      if (!resolved) return;
      const body = req.body as { currentPassword?: string; newPassword?: string };
      const currentPassword = typeof body?.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';

      const envPass = (process.env.ADMIN_BOOT_PASSCODE || '').trim();
      const matchesBackupPass =
        Boolean(envPass) &&
        Boolean(resolved.account.isPrimaryAdmin) &&
        safeCompareStrings(currentPassword, envPass);

      if (!verifyPassword(currentPassword, resolved.account.passwordHash) && !matchesBackupPass) {
        res.status(400).json({ ok: false, error: 'Mật khẩu hiện tại không đúng' });
        return;
      }
      if (newPassword.length < 6 || newPassword.length > 128) {
        res.status(400).json({ ok: false, error: 'Mật khẩu mới phải từ 6 ký tự trở lên' });
        return;
      }
      resolved.account.passwordHash = hashPassword(newPassword);
      resolved.account.isDefaultPassword = false;
      saveAuthStore(authStore);
      res.json({ ok: true, account: toPublicAccount(resolved.account) });
    });

    // Admin Staff Accounts & Permissions CRUD
    app.get('/api/auth/users', (req, res) => {
      const resolved = requireAuth(req, res);
      if (!resolved) return;
      if (
        !hasPermission(resolved.account, 'action:manage_staff_accounts') &&
        !hasPermission(resolved.account, 'action:manage_devices_sync') &&
        !hasPermission(resolved.account, 'tab:staff')
      ) {
        res.status(403).json({ ok: false, error: 'Không có quyền xem danh sách tài khoản' });
        return;
      }
      res.json({
        ok: true,
        accounts: authStore.accounts.map(toPublicAccount),
      });
    });

    app.post('/api/auth/users', (req, res) => {
      const resolved = requirePermission(req, res, 'action:manage_staff_accounts');
      if (!resolved) return;

      const body = req.body as {
        staffId?: string;
        staffName?: string;
        role?: StaffMember['role'];
        username?: string;
        password?: string;
        permissions?: AppPermission[];
        active?: boolean;
      };

      const username = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
      const password = typeof body?.password === 'string' ? body.password : '';
      const staffName = typeof body?.staffName === 'string' ? body.staffName.trim().slice(0, 64) : '';
      const staffId = typeof body?.staffId === 'string' ? body.staffId.trim() : '';
      const role: StaffMember['role'] =
        body?.role === 'Quản trị hệ thống' ||
        body?.role === 'Bán hàng' ||
        body?.role === 'Thủ kho'
          ? body.role
          : 'Kỹ thuật viên';

      if (!USERNAME_REGEX.test(username)) {
        res.status(400).json({
          ok: false,
          error: 'Tên đăng nhập phải từ 3–32 ký tự chữ thường, số hoặc . _ -',
        });
        return;
      }
      if (authStore.accounts.some((a) => a.username === username)) {
        res.status(409).json({ ok: false, error: `Tên đăng nhập "${username}" đã tồn tại` });
        return;
      }
      if (!staffName) {
        res.status(400).json({ ok: false, error: 'Vui lòng chọn hoặc nhập tên nhân viên' });
        return;
      }
      if (password.length < 6 || password.length > 128) {
        res.status(400).json({ ok: false, error: 'Mật khẩu khởi tạo phải từ 6 ký tự trở lên' });
        return;
      }

      const validPermissions = Array.isArray(body?.permissions)
        ? Array.from(new Set(body.permissions.filter(isValidPermission)))
        : getDefaultPermissionsForRole(role);

      const newAccount: StoredStaffAccount = {
        id: `acc_${crypto.randomBytes(6).toString('hex')}`,
        staffId: staffId || `st_${crypto.randomBytes(4).toString('hex')}`,
        staffName,
        role,
        username,
        passwordHash: hashPassword(password),
        permissions: validPermissions,
        active: body?.active !== false,
        isPrimaryAdmin: false,
        createdAt: new Date().toISOString(),
      };

      authStore.accounts.push(newAccount);
      saveAuthStore(authStore);

      res.json({
        ok: true,
        account: toPublicAccount(newAccount),
      });
    });

    app.patch('/api/auth/users/:id', (req, res) => {
      const resolved = requirePermission(req, res, 'action:manage_staff_accounts');
      if (!resolved) return;

      const target = authStore.accounts.find((a) => a.id === req.params.id);
      if (!target) {
        res.status(404).json({ ok: false, error: 'Không tìm thấy tài khoản nhân viên' });
        return;
      }

      const body = req.body as {
        staffName?: string;
        role?: StaffMember['role'];
        permissions?: AppPermission[];
        active?: boolean;
        newPassword?: string;
      };

      if (typeof body?.staffName === 'string' && body.staffName.trim()) {
        target.staffName = body.staffName.trim().slice(0, 64);
      }
      if (
        body?.role === 'Quản trị hệ thống' ||
        body?.role === 'Kỹ thuật viên' ||
        body?.role === 'Bán hàng' ||
        body?.role === 'Thủ kho'
      ) {
        target.role = body.role;
      }
      if (Array.isArray(body?.permissions)) {
        const cleaned = Array.from(new Set(body.permissions.filter(isValidPermission)));
        if (target.isPrimaryAdmin && !cleaned.includes('action:manage_staff_accounts')) {
          cleaned.push('action:manage_staff_accounts');
        }
        target.permissions = cleaned;
      }
      if (typeof body?.active === 'boolean') {
        if (target.isPrimaryAdmin && !body.active) {
          res.status(400).json({ ok: false, error: 'Không thể khoá Quản trị viên gốc' });
          return;
        }
        target.active = body.active;
      }
      if (typeof body?.newPassword === 'string' && body.newPassword.length > 0) {
        if (body.newPassword.length < 6 || body.newPassword.length > 128) {
          res.status(400).json({ ok: false, error: 'Mật khẩu mới phải từ 6 ký tự trở lên' });
          return;
        }
        target.passwordHash = hashPassword(body.newPassword);
        target.isDefaultPassword = false;
      }

      saveAuthStore(authStore);

      if (!target.active) {
        revokeAccountSessions(target.id);
      } else {
        // Push updated permissions to active sessions for that account
        const pub = toPublicAccount(target);
        for (const dev of devices.values()) {
          if (dev.accountId === target.id) {
            dev.staffName = target.staffName;
            dev.role = target.role;
            for (const ws of dev.sockets) {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'account:updated', account: pub }));
              }
            }
          }
        }
      }

      res.json({ ok: true, account: toPublicAccount(target) });
    });

    app.delete('/api/auth/users/:id', (req, res) => {
      const resolved = requirePermission(req, res, 'action:manage_staff_accounts');
      if (!resolved) return;

      const idx = authStore.accounts.findIndex((a) => a.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ ok: false, error: 'Không tìm thấy tài khoản' });
        return;
      }
      const target = authStore.accounts[idx];
      if (target.isPrimaryAdmin) {
        res.status(400).json({ ok: false, error: 'Không thể xoá Quản trị viên gốc' });
        return;
      }

      authStore.accounts.splice(idx, 1);
      saveAuthStore(authStore);
      revokeAccountSessions(target.id);
      res.json({ ok: true });
    });

    // Multi-Device Cloud Sync Routes
    app.get('/api/sync/state', (req, res) => {
      const resolved = requireAuth(req, res);
      if (!resolved) return;
      res.json({
        ok: true,
        revision: syncStore.revision,
        updatedAt: syncStore.updatedAt,
        updatedBy: syncStore.updatedBy,
        state: syncStore.state,
      });
    });

    app.post('/api/sync/push', (req, res) => {
      const resolved = requireAuth(req, res);
      if (!resolved) return;
      const body = req.body as { state?: ErpState; deviceId?: string };
      if (!isValidErpStateShape(body?.state)) {
        res.status(400).json({ ok: false, error: 'Dữ liệu đồng bộ ERP không hợp lệ' });
        return;
      }
      const updated = applySyncStateUpdate(
        body.state,
        resolved.account.staffName,
        body.deviceId || resolved.session.deviceId
      );
      res.json({
        ok: true,
        revision: updated.revision,
        updatedAt: updated.updatedAt,
        updatedBy: updated.updatedBy,
      });
    });

    // Connected Devices & Quick Pairing Codes
    app.get('/api/devices/list', (req, res) => {
      const resolved = requireAuth(req, res);
      if (!resolved) return;
      const nowMs = Date.now();
      for (const [code, rec] of pairingCodes.entries()) {
        if (nowMs > rec.expiresAtMs) pairingCodes.delete(code);
      }
      const canManage =
        hasPermission(resolved.account, 'action:manage_devices_sync') ||
        hasPermission(resolved.account, 'action:manage_staff_accounts');

      const activeCodes: DevicePairingCodeInfo[] = canManage
        ? Array.from(pairingCodes.values()).map(
            ({ code, targetAccountId, targetStaffName, targetUsername, expiresAt, createdBy }) => ({
              code,
              targetAccountId,
              targetStaffName,
              targetUsername,
              expiresAt,
              createdBy,
            })
          )
        : [];

      res.json({
        ok: true,
        currentDeviceId: resolved.session.deviceId,
        devices: buildConnectedDeviceList(),
        pairingCodes: activeCodes,
        appUrl: (process.env.APP_URL || '').trim(),
        syncRevision: syncStore.revision,
        lastSyncedAt: syncStore.updatedAt,
        lastSyncedBy: syncStore.updatedBy,
      });
    });

    app.post('/api/devices/pairing-code', (req, res) => {
      const resolved = requireAuth(req, res);
      if (!resolved) return;
      if (
        !hasPermission(resolved.account, 'action:manage_devices_sync') &&
        !hasPermission(resolved.account, 'action:manage_staff_accounts')
      ) {
        res.status(403).json({ ok: false, error: 'Không có quyền tạo mã kết nối thiết bị' });
        return;
      }

      const body = req.body as { accountId?: string };
      const targetAccountId =
        typeof body?.accountId === 'string' && body.accountId.trim()
          ? body.accountId.trim()
          : resolved.account.id;
      const target = authStore.accounts.find((a) => a.id === targetAccountId);
      if (!target || !target.active) {
        res.status(404).json({ ok: false, error: 'Tài khoản nhân viên không tồn tại hoặc đang bị khoá' });
        return;
      }

      if (pairingCodes.size >= 25) {
        const firstKey = pairingCodes.keys().next().value;
        if (firstKey) pairingCodes.delete(firstKey);
      }

      let code = String(crypto.randomInt(100000, 999999));
      while (pairingCodes.has(code)) {
        code = String(crypto.randomInt(100000, 999999));
      }

      const expiresAtMs = Date.now() + PAIRING_TTL_MS;
      const record: ActivePairingRecord = {
        code,
        targetAccountId: target.id,
        targetStaffName: target.staffName,
        targetUsername: target.username,
        expiresAt: new Date(expiresAtMs).toISOString(),
        expiresAtMs,
        createdBy: resolved.account.staffName,
      };
      pairingCodes.set(code, record);

      res.json({
        ok: true,
        pairing: {
          code: record.code,
          targetAccountId: record.targetAccountId,
          targetStaffName: record.targetStaffName,
          targetUsername: record.targetUsername,
          expiresAt: record.expiresAt,
          createdBy: record.createdBy,
        },
      });
    });

    app.post('/api/devices/revoke', (req, res) => {
      const resolved = requireAuth(req, res);
      if (!resolved) return;
      const body = req.body as { deviceId?: string };
      const targetDeviceId = typeof body?.deviceId === 'string' ? body.deviceId.trim() : '';
      if (!targetDeviceId) {
        res.status(400).json({ ok: false, error: 'Thiếu deviceId cần ngắt kết nối' });
        return;
      }

      const isSelf = targetDeviceId === resolved.session.deviceId;
      if (
        !isSelf &&
        !hasPermission(resolved.account, 'action:manage_devices_sync') &&
        !hasPermission(resolved.account, 'action:manage_staff_accounts')
      ) {
        res.status(403).json({ ok: false, error: 'Không có quyền ngắt kết nối thiết bị khác' });
        return;
      }

      revokeDeviceSessions(targetDeviceId);
      res.json({ ok: true });
    });
  };

  const attachWebSocketServer = (httpServer: http.Server) => {
    const wss = new WebSocketServer({ noServer: true, maxPayload: 6 * 1024 * 1024 });

    httpServer.on('upgrade', (req, socket, head) => {
      const urlPath = (req.url || '').split('?')[0];
      if (urlPath !== '/ws/sync') {
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    });

    wss.on('connection', (ws, req) => {
      let authedDeviceId = '';
      let authedSessionToken = '';
      const ipHint = extractIpHint(req);

      const authTimeout = setTimeout(() => {
        if (!authedDeviceId && ws.readyState === WebSocket.OPEN) {
          ws.close(4003, 'Auth timeout');
        }
      }, 10_000);

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString()) as {
            type?: string;
            token?: string;
            deviceId?: string;
            deviceName?: string;
            deviceType?: string;
            activeTab?: string;
            state?: ErpState;
          };

          if (msg.type === 'auth') {
            clearTimeout(authTimeout);
            const token = typeof msg.token === 'string' ? msg.token.trim() : '';
            const resolved = getSessionFromToken(token);
            if (!resolved) {
              ws.send(JSON.stringify({ type: 'auth:error', error: 'Phiên không hợp lệ' }));
              ws.close(4001, 'Unauthorized');
              return;
            }

            authedSessionToken = token;
            authedDeviceId =
              typeof msg.deviceId === 'string' && msg.deviceId.trim()
                ? msg.deviceId.trim().slice(0, 64)
                : resolved.session.deviceId;

            const nowIso = new Date().toISOString();
            const existing = devices.get(authedDeviceId);
            if (existing) {
              existing.sockets.add(ws);
              existing.lastSeenAt = nowIso;
              existing.ipHint = ipHint || existing.ipHint;
              if (typeof msg.deviceName === 'string' && msg.deviceName.trim()) {
                existing.deviceName = msg.deviceName.trim().slice(0, 64);
              }
              if (typeof msg.activeTab === 'string') {
                existing.activeTab = msg.activeTab.slice(0, 40);
              }
            } else {
              devices.set(authedDeviceId, {
                deviceId: authedDeviceId,
                deviceName:
                  typeof msg.deviceName === 'string' && msg.deviceName.trim()
                    ? msg.deviceName.trim().slice(0, 64)
                    : resolved.session.deviceName,
                deviceType: sanitizeDeviceType(msg.deviceType || resolved.session.deviceType),
                accountId: resolved.account.id,
                staffName: resolved.account.staffName,
                username: resolved.account.username,
                role: resolved.account.role,
                activeTab: typeof msg.activeTab === 'string' ? msg.activeTab.slice(0, 40) : 'overview',
                connectedAt: nowIso,
                lastSeenAt: nowIso,
                ipHint,
                sockets: new Set([ws]),
              });
            }

            ws.send(
              JSON.stringify({
                type: 'auth:ok',
                deviceId: authedDeviceId,
                revision: syncStore.revision,
                updatedAt: syncStore.updatedAt,
                updatedBy: syncStore.updatedBy,
                state: syncStore.state,
                devices: buildConnectedDeviceList(),
              })
            );
            broadcastDeviceList();
            return;
          }

          if (!authedDeviceId || !getSessionFromToken(authedSessionToken)) {
            ws.close(4001, 'Unauthorized');
            return;
          }

          const dev = devices.get(authedDeviceId);
          if (dev) {
            dev.lastSeenAt = new Date().toISOString();
          }

          if (msg.type === 'ping') {
            ws.send(JSON.stringify({ type: 'pong', revision: syncStore.revision }));
            return;
          }

          if (msg.type === 'presence:tab' && dev && typeof msg.activeTab === 'string') {
            dev.activeTab = msg.activeTab.slice(0, 40);
            broadcastDeviceList();
            return;
          }

          if (msg.type === 'sync:push' && isValidErpStateShape(msg.state)) {
            const resolved = getSessionFromToken(authedSessionToken);
            if (!resolved) return;
            const updated = applySyncStateUpdate(
              msg.state,
              resolved.account.staffName,
              authedDeviceId
            );
            ws.send(
              JSON.stringify({
                type: 'sync:ack',
                revision: updated.revision,
                updatedAt: updated.updatedAt,
              })
            );
          }
        } catch {
          // ignore malformed WS frames
        }
      });

      ws.on('close', () => {
        clearTimeout(authTimeout);
        if (authedDeviceId) {
          const dev = devices.get(authedDeviceId);
          if (dev) {
            dev.sockets.delete(ws);
            dev.lastSeenAt = new Date().toISOString();
          }
          broadcastDeviceList();
        }
      });
    });
  };

  return {
    mountRoutes,
    attachWebSocketServer,
    requireAuth,
    requirePermission,
    hasAccounts: () => authStore.accounts.length > 0,
    getSyncStore: () => syncStore,
  };
}
