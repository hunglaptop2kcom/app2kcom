import { DurableObject } from 'cloudflare:workers';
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
import {
  TELEGRAM_BOT_COMMANDS,
  handleTelegramCommandText,
  normalizeTelegramCommand,
} from '../src/utils/companyTelegramReports.ts';

export interface WorkerEnv {
  ASSETS: Fetcher;
  ERP_HUB: DurableObjectNamespace<ErpHub>;
  GEMINI_API_KEY?: string;
  APP_URL?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  ADMIN_BOOT_PASSCODE?: string;
}

interface StoredStaffAccount extends StaffAccountPublic {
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

interface DetectedChatRecord {
  id: string;
  title: string;
  type: string;
  updatedAt: string;
}

interface RuntimeTelegramConfig {
  botToken: string;
  chatId: string;
  botUsername: string;
  botName: string;
  pollingEnabled: boolean;
  commandsRegisteredToken: string;
  webhookUrl: string;
  webhookSecret?: string;
  lastWebhookUpdateAt?: string;
  lastCommandAt: string;
  lastCommandSummary: string;
  lastPollingError: string;
  recentChats: DetectedChatRecord[];
}

type AuthSessionRow = {
  token: string;
  account_id: string;
  device_id: string;
  device_name: string;
  device_type: 'desktop' | 'mobile' | 'tablet';
  ip_hint: string;
  created_at: number;
  expires_at: number;
};

type PairingCodeRow = {
  code: string;
  target_account_id: string;
  target_staff_name: string;
  target_username: string;
  expires_at: string;
  expires_at_ms: number;
  created_by: string;
};

type DeviceRow = {
  device_id: string;
  device_name: string;
  device_type: 'desktop' | 'mobile' | 'tablet';
  account_id: string;
  staff_name: string;
  username: string;
  role: string;
  active_tab: string;
  connected_at: string;
  last_seen_at: string;
  ip_hint: string;
};

type BackupMetaRow = {
  name: string;
  size_bytes: number;
  updated_at: string;
};

interface WsAttachment {
  authedDeviceId: string;
  authedSessionToken: string;
  ipHint: string;
}

type TelegramChatObj = {
  id: number;
  title?: string;
  username?: string;
  first_name?: string;
  type?: string;
};

type TelegramUpdateItem = {
  update_id: number;
  message?: { chat?: TelegramChatObj; text?: string };
  channel_post?: { chat?: TelegramChatObj; text?: string };
  my_chat_member?: { chat?: TelegramChatObj };
};

type TelegramWebhookInfo = {
  url?: string;
  pending_update_count?: number;
  last_error_message?: string;
};

const USERNAME_REGEX = /^[a-z0-9._-]{3,32}$/;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const PAIRING_TTL_MS = 5 * 60 * 1000;
const BOT_TOKEN_REGEX = /^\d{5,15}:[A-Za-z0-9_-]{20,100}$/;
const CHAT_ID_REGEX = /^(-?\d{4,20}|@[a-zA-Z0-9_]{5,32})$/;
const BACKUP_FILENAME_REGEX = /^2kcom-backup-[A-Za-z0-9_.-]{4,72}\.json$/;

function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function randomSixDigitCode(): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String(100000 + (buf[0] % 900000));
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!hex || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function safeCompareStrings(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [da, db] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  return constantTimeEqual(new Uint8Array(da), new Uint8Array(db));
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomHex(16);
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: enc.encode(salt),
      iterations: 100_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return `pbkdf2$${salt}$${bytesToHex(new Uint8Array(bits))}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'pbkdf2') return false;
  const [, salt, hexHash] = parts;
  const expected = hexToBytes(hexHash);
  if (!salt || !expected) return false;
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: enc.encode(salt),
      iterations: 100_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return constantTimeEqual(expected, new Uint8Array(bits));
}

function sanitizeDeviceType(raw?: string): 'desktop' | 'mobile' | 'tablet' {
  if (raw === 'mobile' || raw === 'tablet') return raw;
  return 'desktop';
}

function extractIpHint(request: Request): string {
  const cfIp = request.headers.get('cf-connecting-ip');
  const xff = request.headers.get('x-forwarded-for');
  const raw = cfIp || (xff ? xff.split(',')[0] : '') || '';
  return raw.trim().replace(/^::ffff:/, '').slice(0, 48) || 'Cloudflare Edge';
}

function maskToken(token: string): string {
  if (!token) return '';
  if (token.length <= 10) return '••••';
  return `${token.slice(0, 4)}••••${token.slice(-4)}`;
}

function buildBackupFilename(label?: string): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
    now.getHours()
  )}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const cleanLabel = (label || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);
  return cleanLabel
    ? `2kcom-backup-${stamp}-${cleanLabel}.json`
    : `2kcom-backup-${stamp}.json`;
}

function isValidErpStateShape(incoming: unknown): incoming is ErpState {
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
}

function toPublicAccount(acc: StoredStaffAccount): StaffAccountPublic {
  return {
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
  };
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

async function readJsonBody<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

export class ErpHub extends DurableObject<WorkerEnv> {
  constructor(ctx: DurableObjectState, env: WorkerEnv) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS kv_store (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sessions (
          token TEXT PRIMARY KEY,
          account_id TEXT NOT NULL,
          device_id TEXT NOT NULL,
          device_name TEXT NOT NULL,
          device_type TEXT NOT NULL,
          ip_hint TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          expires_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS pairing_codes (
          code TEXT PRIMARY KEY,
          target_account_id TEXT NOT NULL,
          target_staff_name TEXT NOT NULL,
          target_username TEXT NOT NULL,
          expires_at TEXT NOT NULL,
          expires_at_ms INTEGER NOT NULL,
          created_by TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS devices (
          device_id TEXT PRIMARY KEY,
          device_name TEXT NOT NULL,
          device_type TEXT NOT NULL,
          account_id TEXT NOT NULL,
          staff_name TEXT NOT NULL,
          username TEXT NOT NULL,
          role TEXT NOT NULL,
          active_tab TEXT NOT NULL,
          connected_at TEXT NOT NULL,
          last_seen_at TEXT NOT NULL,
          ip_hint TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS backups (
          name TEXT PRIMARY KEY,
          content TEXT NOT NULL,
          size_bytes INTEGER NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);

    });
  }

  private isLegacyStore(request: Request): boolean {
    return (request.headers.get('x-store-id') || 'default').trim().toLowerCase() === 'default';
  }

  private getKv<T>(key: string): T | null {
    const rows = this.ctx.storage.sql
      .exec<{ value: string }>('SELECT value FROM kv_store WHERE key = ?', key)
      .toArray();
    if (rows.length === 0) return null;
    try {
      return JSON.parse(rows[0].value) as T;
    } catch {
      return null;
    }
  }

  private setKv<T>(key: string, value: T): void {
    this.ctx.storage.sql.exec(
      'INSERT OR REPLACE INTO kv_store (key, value) VALUES (?, ?)',
      key,
      JSON.stringify(value)
    );
  }

  private getAuthStore(): AuthStoreData {
    return this.getKv<AuthStoreData>('auth_store') || { accounts: [] };
  }

  private saveAuthStore(store: AuthStoreData): void {
    this.setKv('auth_store', store);
  }

  private getSyncStore(): SyncStoreData {
    return (
      this.getKv<SyncStoreData>('sync_store') || {
        revision: 0,
        updatedAt: '',
        updatedBy: '',
        state: null,
      }
    );
  }

  private saveSyncStore(store: SyncStoreData): void {
    this.setKv('sync_store', store);
  }

  private getTelegramConfig(): RuntimeTelegramConfig {
    return (
      this.getKv<RuntimeTelegramConfig>('telegram_config') || {
        botToken: '',
        chatId: '',
        botUsername: '',
        botName: '',
        pollingEnabled: true,
        commandsRegisteredToken: '',
        webhookUrl: '',
        webhookSecret: '',
        lastWebhookUpdateAt: '',
        lastCommandAt: '',
        lastCommandSummary: '',
        lastPollingError: '',
        recentChats: [],
      }
    );
  }

  private saveTelegramConfig(cfg: RuntimeTelegramConfig): void {
    this.setKv('telegram_config', cfg);
  }

  private getEffectiveToken(cfg: RuntimeTelegramConfig): {
    token: string;
    source: 'env' | 'runtime' | 'none';
  } {
    const envToken = (this.env.TELEGRAM_BOT_TOKEN || '').trim();
    if (envToken) return { token: envToken, source: 'env' };
    if (cfg.botToken) return { token: cfg.botToken, source: 'runtime' };
    return { token: '', source: 'none' };
  }

  private getEffectiveChatId(cfg: RuntimeTelegramConfig, overrideChatId?: string): string {
    const cleaned = (overrideChatId || '').trim();
    if (cleaned && CHAT_ID_REGEX.test(cleaned)) return cleaned;
    if (cfg.chatId) return cfg.chatId;
    return (this.env.TELEGRAM_CHAT_ID || '').trim();
  }

  private async callTelegramApi<T = unknown>(
    token: string,
    method:
      | 'getMe'
      | 'getChat'
      | 'getWebhookInfo'
      | 'sendMessage'
      | 'getUpdates'
      | 'setMyCommands'
      | 'setWebhook'
      | 'deleteWebhook',
    body?: Record<string, unknown>,
    httpTimeoutMs = 10_000
  ): Promise<{ ok: boolean; result?: T; description?: string }> {
    if (!BOT_TOKEN_REGEX.test(token)) {
      return { ok: false, description: 'Định dạng Bot Token không hợp lệ' };
    }
    const url = `https://api.telegram.org/bot${token}/${method}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), httpTimeoutMs);
    try {
      const res = await fetch(url, {
        method: body ? 'POST' : 'GET',
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      return (await res.json()) as { ok: boolean; result?: T; description?: string };
    } catch (err) {
      return {
        ok: false,
        description: err instanceof Error ? err.message : 'Lỗi kết nối Telegram API',
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  private async ensureBotCommandsRegistered(
    token: string,
    cfg: RuntimeTelegramConfig
  ): Promise<boolean> {
    if (!token || !BOT_TOKEN_REGEX.test(token)) return false;
    const sig = `${token}:${TELEGRAM_BOT_COMMANDS.map((c) => c.command).join(',')}`;
    if (cfg.commandsRegisteredToken === sig) return true;
    const commandsPayload = [
      ...TELEGRAM_BOT_COMMANDS.map((c) => ({
        command: c.command,
        description: c.description.slice(0, 256),
      })),
      { command: 'id', description: 'Kiểm tra Chat ID hiện tại' },
    ];
    const res = await this.callTelegramApi(token, 'setMyCommands', {
      commands: commandsPayload,
    });
    if (res.ok) {
      cfg.commandsRegisteredToken = sig;
      this.saveTelegramConfig(cfg);
      return true;
    }
    return false;
  }

  private recordChatFromObj(cfg: RuntimeTelegramConfig, chat?: TelegramChatObj): string {
    if (!chat || chat.id === undefined) return '';
    const idStr = String(chat.id);
    const label =
      chat.title ||
      chat.first_name ||
      (chat.username ? `@${chat.username}` : `Chat ${idStr}`);
    const idx = cfg.recentChats.findIndex((c) => c.id === idStr);
    const rec: DetectedChatRecord = {
      id: idStr,
      title: label,
      type: chat.type || 'private',
      updatedAt: new Date().toISOString(),
    };
    if (idx >= 0) {
      cfg.recentChats[idx] = rec;
    } else {
      cfg.recentChats.unshift(rec);
      if (cfg.recentChats.length > 30) {
        cfg.recentChats.length = 30;
      }
    }
    return idStr;
  }

  private getSessionFromToken(
    token?: string
  ): { session: AuthSessionRow; account: StoredStaffAccount } | null {
    if (!token) return null;
    const rows = this.ctx.storage.sql
      .exec<AuthSessionRow>('SELECT * FROM sessions WHERE token = ?', token)
      .toArray();
    if (rows.length === 0) return null;
    const session = rows[0];
    if (Date.now() > session.expires_at) {
      this.ctx.storage.sql.exec('DELETE FROM sessions WHERE token = ?', token);
      return null;
    }
    const authStore = this.getAuthStore();
    const account = authStore.accounts.find((a) => a.id === session.account_id);
    if (!account || !account.active) {
      this.ctx.storage.sql.exec('DELETE FROM sessions WHERE token = ?', token);
      return null;
    }
    return { session, account };
  }

  private extractBearerToken(request: Request): string {
    const authHeader = request.headers.get('authorization');
    if (authHeader && authHeader.startsWith('Bearer ')) {
      return authHeader.slice(7).trim();
    }
    return '';
  }

  private requireAuth(
    request: Request
  ): { session: AuthSessionRow; account: StoredStaffAccount } | Response {
    const token = this.extractBearerToken(request);
    const resolved = this.getSessionFromToken(token);
    if (!resolved) {
      return jsonResponse(
        { ok: false, error: 'Phiên đăng nhập hết hạn hoặc chưa đăng nhập' },
        401
      );
    }
    return resolved;
  }

  private requirePermission(
    request: Request,
    perm: AppPermission
  ): { session: AuthSessionRow; account: StoredStaffAccount } | Response {
    const resolved = this.requireAuth(request);
    if (resolved instanceof Response) return resolved;
    if (!hasPermission(resolved.account, perm)) {
      return jsonResponse(
        { ok: false, error: 'Tài khoản không có quyền thực hiện thao tác này' },
        403
      );
    }
    return resolved;
  }

  private issueSession(
    account: StoredStaffAccount,
    deviceMeta: {
      deviceId?: string;
      deviceName?: string;
      deviceType?: string;
      ipHint?: string;
    }
  ): AuthSessionRow {
    const now = Date.now();
    const token = randomHex(32);
    const cleanDeviceId =
      typeof deviceMeta.deviceId === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(deviceMeta.deviceId)
        ? deviceMeta.deviceId
        : `dev_${randomHex(6)}`;
    const cleanDeviceName =
      typeof deviceMeta.deviceName === 'string' && deviceMeta.deviceName.trim()
        ? deviceMeta.deviceName.trim().slice(0, 64)
        : 'Trình duyệt 2KCom';
    const deviceType = sanitizeDeviceType(deviceMeta.deviceType);
    const ipHint = deviceMeta.ipHint || 'Cloudflare Edge';
    const expiresAt = now + SESSION_TTL_MS;

    this.ctx.storage.sql.exec(
      `INSERT OR REPLACE INTO sessions
       (token, account_id, device_id, device_name, device_type, ip_hint, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      token,
      account.id,
      cleanDeviceId,
      cleanDeviceName,
      deviceType,
      ipHint,
      now,
      expiresAt
    );

    const nowIso = new Date(now).toISOString();
    const existing = this.ctx.storage.sql
      .exec<DeviceRow>('SELECT * FROM devices WHERE device_id = ?', cleanDeviceId)
      .toArray();
    if (existing.length > 0) {
      this.ctx.storage.sql.exec(
        `UPDATE devices SET device_name = ?, device_type = ?, account_id = ?, staff_name = ?,
         username = ?, role = ?, last_seen_at = ?, ip_hint = ? WHERE device_id = ?`,
        cleanDeviceName,
        deviceType,
        account.id,
        account.staffName,
        account.username,
        account.role,
        nowIso,
        ipHint,
        cleanDeviceId
      );
    } else {
      this.ctx.storage.sql.exec(
        `INSERT INTO devices
         (device_id, device_name, device_type, account_id, staff_name, username, role, active_tab, connected_at, last_seen_at, ip_hint)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        cleanDeviceId,
        cleanDeviceName,
        deviceType,
        account.id,
        account.staffName,
        account.username,
        account.role,
        'overview',
        nowIso,
        nowIso,
        ipHint
      );
    }

    const authStore = this.getAuthStore();
    const acc = authStore.accounts.find((a) => a.id === account.id);
    if (acc) {
      acc.lastLoginAt = nowIso;
      this.saveAuthStore(authStore);
    }

    return {
      token,
      account_id: account.id,
      device_id: cleanDeviceId,
      device_name: cleanDeviceName,
      device_type: deviceType,
      ip_hint: ipHint,
      created_at: now,
      expires_at: expiresAt,
    };
  }

  private buildConnectedDeviceList(): ConnectedDeviceInfo[] {
    const openDeviceIds = new Set<string>();
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as WsAttachment | null;
      if (att?.authedDeviceId) {
        openDeviceIds.add(att.authedDeviceId);
      }
    }

    const nowMs = Date.now();
    const rows = this.ctx.storage.sql.exec<DeviceRow>('SELECT * FROM devices').toArray();
    const list: ConnectedDeviceInfo[] = rows.map((d) => {
      const hasOpenSocket = openDeviceIds.has(d.device_id);
      const recentSeen = nowMs - new Date(d.last_seen_at).getTime() < 90_000;
      return {
        deviceId: d.device_id,
        deviceName: d.device_name,
        deviceType: sanitizeDeviceType(d.device_type),
        staffName: d.staff_name,
        username: d.username,
        role: d.role,
        activeTab: d.active_tab,
        connectedAt: d.connected_at,
        lastSeenAt: d.last_seen_at,
        online: hasOpenSocket || recentSeen,
        ipHint: d.ip_hint,
      };
    });
    return list.sort(
      (a, b) => Number(b.online) - Number(a.online) || b.lastSeenAt.localeCompare(a.lastSeenAt)
    );
  }

  private broadcastToAllClients(payload: Record<string, unknown>, excludeDeviceId?: string): void {
    const serialized = JSON.stringify(payload);
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as WsAttachment | null;
      if (!att?.authedDeviceId) continue;
      if (excludeDeviceId && att.authedDeviceId === excludeDeviceId) continue;
      try {
        ws.send(serialized);
      } catch {
        // ignore closed socket
      }
    }
  }

  private broadcastDeviceList(): void {
    this.broadcastToAllClients({
      type: 'devices:update',
      devices: this.buildConnectedDeviceList(),
    });
  }

  private revokeDeviceSessions(deviceId: string): void {
    this.ctx.storage.sql.exec('DELETE FROM sessions WHERE device_id = ?', deviceId);
    this.ctx.storage.sql.exec('DELETE FROM devices WHERE device_id = ?', deviceId);
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as WsAttachment | null;
      if (att?.authedDeviceId === deviceId) {
        try {
          ws.send(
            JSON.stringify({
              type: 'session:revoked',
              reason: 'Quản trị viên đã ngắt kết nối thiết bị này',
            })
          );
          ws.close(4001, 'Session revoked');
        } catch {
          // ignore
        }
      }
    }
    this.broadcastDeviceList();
  }

  private revokeAccountSessions(accountId: string): void {
    const affected = this.ctx.storage.sql
      .exec<{ device_id: string }>('SELECT DISTINCT device_id FROM sessions WHERE account_id = ?', accountId)
      .toArray()
      .map((r) => r.device_id);
    this.ctx.storage.sql.exec('DELETE FROM sessions WHERE account_id = ?', accountId);
    for (const deviceId of affected) {
      this.ctx.storage.sql.exec('DELETE FROM devices WHERE device_id = ?', deviceId);
      for (const ws of this.ctx.getWebSockets()) {
        const att = ws.deserializeAttachment() as WsAttachment | null;
        if (att?.authedDeviceId === deviceId) {
          try {
            ws.send(
              JSON.stringify({
                type: 'session:revoked',
                reason: 'Tài khoản đã bị khoá hoặc cập nhật bảo mật',
              })
            );
            ws.close(4001, 'Account disabled');
          } catch {
            // ignore
          }
        }
      }
    }
    if (affected.length > 0) {
      this.broadcastDeviceList();
    }
  }

  private applySyncStateUpdate(
    incoming: ErpState,
    actorName: string,
    sourceDeviceId?: string
  ): SyncStoreData {
    const current = this.getSyncStore();
    const updated: SyncStoreData = {
      revision: current.revision + 1,
      updatedAt: new Date().toISOString(),
      updatedBy: actorName,
      state: incoming,
    };
    this.saveSyncStore(updated);
    this.broadcastToAllClients(
      {
        type: 'sync:state',
        revision: updated.revision,
        updatedAt: updated.updatedAt,
        updatedBy: updated.updatedBy,
        sourceDeviceId: sourceDeviceId || '',
        state: updated.state,
      },
      sourceDeviceId
    );
    return updated;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname;
    const method = request.method.toUpperCase();

    // WebSocket Upgrade for /ws/sync
    if (pathname === '/ws/sync') {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return new Response('Expected WebSocket upgrade', { status: 426 });
      }
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      const attachment: WsAttachment = {
        authedDeviceId: '',
        authedSessionToken: '',
        ipHint: extractIpHint(request),
      };
      server.serializeAttachment(attachment);
      return new Response(null, { status: 101, webSocket: client });
    }

    // --- Auth Routes ---
    if (method === 'GET' && pathname === '/api/auth/status') {
      const authStore = this.getAuthStore();
      const syncStore = this.getSyncStore();
      const envPass = (this.env.ADMIN_BOOT_PASSCODE || '').trim();
      const primaryAdmin = authStore.accounts.find(
        (a) => a.isPrimaryAdmin || a.username === 'admin'
      );
      return jsonResponse({
        hasAccounts: authStore.accounts.length > 0,
        needsBootstrap: authStore.accounts.length === 0,
        usingDefaultAdminPassword: Boolean(primaryAdmin?.isDefaultPassword),
        envPasscodeConfigured: this.isLegacyStore(request) && Boolean(envPass),
        syncRevision: syncStore.revision,
        hasSyncedState: Boolean(syncStore.state),
      });
    }

    if (method === 'POST' && pathname === '/api/auth/bootstrap') {
      const authStore = this.getAuthStore();
      if (authStore.accounts.length > 0) {
        return jsonResponse(
          {
            ok: false,
            error: 'Hệ thống đã có tài khoản Quản trị viên. Vui lòng đăng nhập bình thường.',
          },
          409
        );
      }
      const body = await readJsonBody<{
        staffName?: string;
        username?: string;
        password?: string;
        deviceId?: string;
        deviceName?: string;
        deviceType?: string;
      }>(request);
      const username =
        typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
      const password = typeof body?.password === 'string' ? body.password : '';
      const staffName =
        typeof body?.staffName === 'string' && body.staffName.trim()
          ? body.staffName.trim().slice(0, 60)
          : 'Quản trị hệ thống';

      if (!USERNAME_REGEX.test(username)) {
        return jsonResponse(
          {
            ok: false,
            error: 'Tên đăng nhập gồm 3–32 ký tự chữ thường, số hoặc dấu . _ -',
          },
          400
        );
      }
      if (password.length < 6 || password.length > 128) {
        return jsonResponse(
          { ok: false, error: 'Mật khẩu quản trị phải từ 6 ký tự trở lên' },
          400
        );
      }

      const adminAcc: StoredStaffAccount = {
        id: `acc_${randomHex(6)}`,
        staffId: 'st_1',
        staffName,
        role: 'Quản trị hệ thống',
        username,
        passwordHash: await hashPassword(password),
        permissions: [...ALL_PERMISSIONS],
        active: true,
        isPrimaryAdmin: true,
        createdAt: new Date().toISOString(),
      };
      authStore.accounts.push(adminAcc);
      this.saveAuthStore(authStore);

      const session = this.issueSession(adminAcc, {
        deviceId: body?.deviceId,
        deviceName: body?.deviceName,
        deviceType: body?.deviceType,
        ipHint: extractIpHint(request),
      });
      const syncStore = this.getSyncStore();
      return jsonResponse({
        ok: true,
        token: session.token,
        deviceId: session.device_id,
        account: toPublicAccount(adminAcc),
        syncRevision: syncStore.revision,
        syncState: syncStore.state,
      });
    }

    if (method === 'POST' && pathname === '/api/auth/login') {
      const body = await readJsonBody<{
        username?: string;
        password?: string;
        deviceId?: string;
        deviceName?: string;
        deviceType?: string;
      }>(request);
      const username =
        typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
      const password = typeof body?.password === 'string' ? body.password : '';
      const envPass = (this.env.ADMIN_BOOT_PASSCODE || '').trim();

      if (!username || !password) {
        return jsonResponse(
          { ok: false, error: 'Vui lòng nhập tên đăng nhập và mật khẩu' },
          400
        );
      }

      const authStore = this.getAuthStore();
      let matched = authStore.accounts.find((a) => a.username === username);

      if (
        this.isLegacyStore(request) &&
        envPass &&
        (username === 'admin' || matched?.isPrimaryAdmin) &&
        (await safeCompareStrings(password, envPass))
      ) {
        if (!matched) {
          matched = {
            id: `acc_${randomHex(6)}`,
            staffId: 'st_1',
            staffName: 'Quản trị hệ thống',
            role: 'Quản trị hệ thống',
            username,
            passwordHash: await hashPassword(envPass),
            permissions: [...ALL_PERMISSIONS],
            active: true,
            isPrimaryAdmin: true,
            createdAt: new Date().toISOString(),
          };
          authStore.accounts.push(matched);
          this.saveAuthStore(authStore);
        }
      } else if (!matched || !(await verifyPassword(password, matched.passwordHash))) {
        return jsonResponse({ ok: false, error: 'Sai tên đăng nhập hoặc mật khẩu' }, 401);
      }

      if (!matched.active) {
        return jsonResponse(
          { ok: false, error: 'Tài khoản nhân viên này đã bị Quản trị viên tạm khoá' },
          403
        );
      }

      const session = this.issueSession(matched, {
        deviceId: body?.deviceId,
        deviceName: body?.deviceName,
        deviceType: body?.deviceType,
        ipHint: extractIpHint(request),
      });
      this.broadcastDeviceList();
      const syncStore = this.getSyncStore();
      return jsonResponse({
        ok: true,
        token: session.token,
        deviceId: session.device_id,
        account: toPublicAccount(matched),
        syncRevision: syncStore.revision,
        syncState: syncStore.state,
      });
    }

    if (method === 'POST' && pathname === '/api/auth/pair-login') {
      const body = await readJsonBody<{
        code?: string;
        deviceId?: string;
        deviceName?: string;
        deviceType?: string;
      }>(request);
      const code = typeof body?.code === 'string' ? body.code.trim() : '';
      if (!/^\d{6}$/.test(code)) {
        return jsonResponse({ ok: false, error: 'Mã ghép nối phải gồm đúng 6 chữ số' }, 400);
      }

      const rows = this.ctx.storage.sql
        .exec<PairingCodeRow>('SELECT * FROM pairing_codes WHERE code = ?', code)
        .toArray();
      this.ctx.storage.sql.exec('DELETE FROM pairing_codes WHERE code = ?', code);

      if (rows.length === 0 || Date.now() > rows[0].expires_at_ms) {
        return jsonResponse(
          { ok: false, error: 'Mã ghép nối không hợp lệ hoặc đã hết hạn (5 phút)' },
          401
        );
      }

      const authStore = this.getAuthStore();
      const account = authStore.accounts.find((a) => a.id === rows[0].target_account_id);
      if (!account || !account.active) {
        return jsonResponse(
          { ok: false, error: 'Tài khoản được cấp mã đã bị khoá hoặc không tồn tại' },
          403
        );
      }

      const session = this.issueSession(account, {
        deviceId: body?.deviceId,
        deviceName: body?.deviceName,
        deviceType: body?.deviceType,
        ipHint: extractIpHint(request),
      });
      this.broadcastDeviceList();
      const syncStore = this.getSyncStore();
      return jsonResponse({
        ok: true,
        token: session.token,
        deviceId: session.device_id,
        account: toPublicAccount(account),
        syncRevision: syncStore.revision,
        syncState: syncStore.state,
      });
    }

    if (method === 'GET' && pathname === '/api/auth/me') {
      const resolved = this.requireAuth(request);
      if (resolved instanceof Response) return resolved;
      const syncStore = this.getSyncStore();
      return jsonResponse({
        ok: true,
        account: toPublicAccount(resolved.account),
        deviceId: resolved.session.device_id,
        syncRevision: syncStore.revision,
        updatedAt: syncStore.updatedAt,
      });
    }

    if (method === 'POST' && pathname === '/api/auth/logout') {
      const token = this.extractBearerToken(request);
      const resolved = this.getSessionFromToken(token);
      if (resolved) {
        this.ctx.storage.sql.exec('DELETE FROM sessions WHERE token = ?', token);
        this.revokeDeviceSessions(resolved.session.device_id);
      }
      return jsonResponse({ ok: true });
    }

    if (method === 'POST' && pathname === '/api/auth/change-password') {
      const resolved = this.requireAuth(request);
      if (resolved instanceof Response) return resolved;
      const body = await readJsonBody<{ currentPassword?: string; newPassword?: string }>(request);
      const currentPassword = typeof body?.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';

      const envPass = (this.env.ADMIN_BOOT_PASSCODE || '').trim();
      const matchesBackupPass =
        this.isLegacyStore(request) &&
        Boolean(envPass) &&
        Boolean(resolved.account.isPrimaryAdmin) &&
        (await safeCompareStrings(currentPassword, envPass));

      if (!(await verifyPassword(currentPassword, resolved.account.passwordHash)) && !matchesBackupPass) {
        return jsonResponse({ ok: false, error: 'Mật khẩu hiện tại không đúng' }, 400);
      }
      if (newPassword.length < 6 || newPassword.length > 128) {
        return jsonResponse({ ok: false, error: 'Mật khẩu mới phải từ 6 ký tự trở lên' }, 400);
      }

      const authStore = this.getAuthStore();
      const target = authStore.accounts.find((a) => a.id === resolved.account.id);
      if (target) {
        target.passwordHash = await hashPassword(newPassword);
        target.isDefaultPassword = false;
        this.saveAuthStore(authStore);
        return jsonResponse({ ok: true, account: toPublicAccount(target) });
      }
      return jsonResponse({ ok: false, error: 'Không tìm thấy tài khoản' }, 404);
    }

    // --- Staff Accounts CRUD ---
    if (method === 'GET' && pathname === '/api/auth/users') {
      const resolved = this.requireAuth(request);
      if (resolved instanceof Response) return resolved;
      if (
        !hasPermission(resolved.account, 'action:manage_staff_accounts') &&
        !hasPermission(resolved.account, 'action:manage_devices_sync') &&
        !hasPermission(resolved.account, 'tab:staff')
      ) {
        return jsonResponse({ ok: false, error: 'Không có quyền xem danh sách tài khoản' }, 403);
      }
      const authStore = this.getAuthStore();
      return jsonResponse({
        ok: true,
        accounts: authStore.accounts.map(toPublicAccount),
      });
    }

    if (method === 'POST' && pathname === '/api/auth/users') {
      const resolved = this.requirePermission(request, 'action:manage_staff_accounts');
      if (resolved instanceof Response) return resolved;
      const body = await readJsonBody<{
        staffId?: string;
        staffName?: string;
        role?: StaffMember['role'];
        username?: string;
        password?: string;
        permissions?: AppPermission[];
        active?: boolean;
      }>(request);

      const username =
        typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
      const password = typeof body?.password === 'string' ? body.password : '';
      const staffName =
        typeof body?.staffName === 'string' ? body.staffName.trim().slice(0, 64) : '';
      const staffId = typeof body?.staffId === 'string' ? body.staffId.trim() : '';
      const role: StaffMember['role'] =
        body?.role === 'Quản trị hệ thống' ||
        body?.role === 'Bán hàng' ||
        body?.role === 'Thủ kho'
          ? body.role
          : 'Kỹ thuật viên';

      if (!USERNAME_REGEX.test(username)) {
        return jsonResponse(
          { ok: false, error: 'Tên đăng nhập phải từ 3–32 ký tự chữ thường, số hoặc . _ -' },
          400
        );
      }
      const authStore = this.getAuthStore();
      if (authStore.accounts.some((a) => a.username === username)) {
        return jsonResponse(
          { ok: false, error: `Tên đăng nhập "${username}" đã tồn tại` },
          409
        );
      }
      if (!staffName) {
        return jsonResponse({ ok: false, error: 'Vui lòng chọn hoặc nhập tên nhân viên' }, 400);
      }
      if (password.length < 6 || password.length > 128) {
        return jsonResponse(
          { ok: false, error: 'Mật khẩu khởi tạo phải từ 6 ký tự trở lên' },
          400
        );
      }

      const validPermissions = Array.isArray(body?.permissions)
        ? Array.from(new Set(body.permissions.filter(isValidPermission)))
        : getDefaultPermissionsForRole(role);

      const newAccount: StoredStaffAccount = {
        id: `acc_${randomHex(6)}`,
        staffId: staffId || `st_${randomHex(4)}`,
        staffName,
        role,
        username,
        passwordHash: await hashPassword(password),
        permissions: validPermissions,
        active: body?.active !== false,
        isPrimaryAdmin: false,
        createdAt: new Date().toISOString(),
      };
      authStore.accounts.push(newAccount);
      this.saveAuthStore(authStore);
      return jsonResponse({ ok: true, account: toPublicAccount(newAccount) });
    }

    if (pathname.startsWith('/api/auth/users/')) {
      const targetId = decodeURIComponent(pathname.slice('/api/auth/users/'.length));
      if (method === 'PATCH') {
        const resolved = this.requirePermission(request, 'action:manage_staff_accounts');
        if (resolved instanceof Response) return resolved;
        const authStore = this.getAuthStore();
        const target = authStore.accounts.find((a) => a.id === targetId);
        if (!target) {
          return jsonResponse({ ok: false, error: 'Không tìm thấy tài khoản nhân viên' }, 404);
        }
        const body = await readJsonBody<{
          staffName?: string;
          role?: StaffMember['role'];
          permissions?: AppPermission[];
          active?: boolean;
          newPassword?: string;
        }>(request);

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
            return jsonResponse({ ok: false, error: 'Không thể khoá Quản trị viên gốc' }, 400);
          }
          target.active = body.active;
        }
        if (typeof body?.newPassword === 'string' && body.newPassword.length > 0) {
          if (body.newPassword.length < 6 || body.newPassword.length > 128) {
            return jsonResponse(
              { ok: false, error: 'Mật khẩu mới phải từ 6 ký tự trở lên' },
              400
            );
          }
          target.passwordHash = await hashPassword(body.newPassword);
          target.isDefaultPassword = false;
        }

        this.saveAuthStore(authStore);
        if (!target.active) {
          this.revokeAccountSessions(target.id);
        } else {
          this.ctx.storage.sql.exec(
            'UPDATE devices SET staff_name = ?, role = ? WHERE account_id = ?',
            target.staffName,
            target.role,
            target.id
          );
          const pub = toPublicAccount(target);
          for (const ws of this.ctx.getWebSockets()) {
            const att = ws.deserializeAttachment() as WsAttachment | null;
            if (!att?.authedDeviceId) continue;
            const sess = this.getSessionFromToken(att.authedSessionToken);
            if (sess && sess.account.id === target.id) {
              try {
                ws.send(JSON.stringify({ type: 'account:updated', account: pub }));
              } catch {
                // ignore
              }
            }
          }
        }
        return jsonResponse({ ok: true, account: toPublicAccount(target) });
      }

      if (method === 'DELETE') {
        const resolved = this.requirePermission(request, 'action:manage_staff_accounts');
        if (resolved instanceof Response) return resolved;
        const authStore = this.getAuthStore();
        const idx = authStore.accounts.findIndex((a) => a.id === targetId);
        if (idx === -1) {
          return jsonResponse({ ok: false, error: 'Không tìm thấy tài khoản' }, 404);
        }
        const target = authStore.accounts[idx];
        if (target.isPrimaryAdmin) {
          return jsonResponse({ ok: false, error: 'Không thể xoá Quản trị viên gốc' }, 400);
        }
        authStore.accounts.splice(idx, 1);
        this.saveAuthStore(authStore);
        this.revokeAccountSessions(target.id);
        return jsonResponse({ ok: true });
      }
    }

    // --- Sync Routes ---
    if (method === 'GET' && pathname === '/api/sync/state') {
      const resolved = this.requireAuth(request);
      if (resolved instanceof Response) return resolved;
      const syncStore = this.getSyncStore();
      return jsonResponse({
        ok: true,
        revision: syncStore.revision,
        updatedAt: syncStore.updatedAt,
        updatedBy: syncStore.updatedBy,
        state: syncStore.state,
      });
    }

    if (method === 'POST' && pathname === '/api/sync/push') {
      const resolved = this.requireAuth(request);
      if (resolved instanceof Response) return resolved;
      const body = await readJsonBody<{ state?: ErpState; deviceId?: string }>(request);
      if (!isValidErpStateShape(body?.state)) {
        return jsonResponse({ ok: false, error: 'Dữ liệu đồng bộ ERP không hợp lệ' }, 400);
      }
      const updated = this.applySyncStateUpdate(
        body.state,
        resolved.account.staffName,
        body.deviceId || resolved.session.device_id
      );
      return jsonResponse({
        ok: true,
        revision: updated.revision,
        updatedAt: updated.updatedAt,
        updatedBy: updated.updatedBy,
      });
    }

    // --- Devices & Pairing ---
    if (method === 'GET' && pathname === '/api/devices/list') {
      const resolved = this.requireAuth(request);
      if (resolved instanceof Response) return resolved;
      const nowMs = Date.now();
      this.ctx.storage.sql.exec('DELETE FROM pairing_codes WHERE expires_at_ms < ?', nowMs);

      const canManage =
        hasPermission(resolved.account, 'action:manage_devices_sync') ||
        hasPermission(resolved.account, 'action:manage_staff_accounts');

      const activeCodes: DevicePairingCodeInfo[] = canManage
        ? this.ctx.storage.sql
            .exec<PairingCodeRow>('SELECT * FROM pairing_codes')
            .toArray()
            .map((r) => ({
              code: r.code,
              targetAccountId: r.target_account_id,
              targetStaffName: r.target_staff_name,
              targetUsername: r.target_username,
              expiresAt: r.expires_at,
              createdBy: r.created_by,
            }))
        : [];

      const syncStore = this.getSyncStore();
      return jsonResponse({
        ok: true,
        currentDeviceId: resolved.session.device_id,
        devices: this.buildConnectedDeviceList(),
        pairingCodes: activeCodes,
        appUrl: (this.env.APP_URL || '').trim() || url.origin,
        syncRevision: syncStore.revision,
        lastSyncedAt: syncStore.updatedAt,
        lastSyncedBy: syncStore.updatedBy,
      });
    }

    if (method === 'POST' && pathname === '/api/devices/pairing-code') {
      const resolved = this.requireAuth(request);
      if (resolved instanceof Response) return resolved;
      if (
        !hasPermission(resolved.account, 'action:manage_devices_sync') &&
        !hasPermission(resolved.account, 'action:manage_staff_accounts')
      ) {
        return jsonResponse({ ok: false, error: 'Không có quyền tạo mã kết nối thiết bị' }, 403);
      }

      const body = await readJsonBody<{ accountId?: string }>(request);
      const targetAccountId =
        typeof body?.accountId === 'string' && body.accountId.trim()
          ? body.accountId.trim()
          : resolved.account.id;
      const authStore = this.getAuthStore();
      const target = authStore.accounts.find((a) => a.id === targetAccountId);
      if (!target || !target.active) {
        return jsonResponse(
          { ok: false, error: 'Tài khoản nhân viên không tồn tại hoặc đang bị khoá' },
          404
        );
      }

      let code = randomSixDigitCode();
      while (
        this.ctx.storage.sql
          .exec<{ code: string }>('SELECT code FROM pairing_codes WHERE code = ?', code)
          .toArray().length > 0
      ) {
        code = randomSixDigitCode();
      }

      const expiresAtMs = Date.now() + PAIRING_TTL_MS;
      const expiresAt = new Date(expiresAtMs).toISOString();
      this.ctx.storage.sql.exec(
        `INSERT INTO pairing_codes
         (code, target_account_id, target_staff_name, target_username, expires_at, expires_at_ms, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        code,
        target.id,
        target.staffName,
        target.username,
        expiresAt,
        expiresAtMs,
        resolved.account.staffName
      );

      return jsonResponse({
        ok: true,
        pairing: {
          code,
          targetAccountId: target.id,
          targetStaffName: target.staffName,
          targetUsername: target.username,
          expiresAt,
          createdBy: resolved.account.staffName,
        },
      });
    }

    if (method === 'POST' && pathname === '/api/devices/revoke') {
      const resolved = this.requireAuth(request);
      if (resolved instanceof Response) return resolved;
      const body = await readJsonBody<{ deviceId?: string }>(request);
      const targetDeviceId = typeof body?.deviceId === 'string' ? body.deviceId.trim() : '';
      if (!targetDeviceId) {
        return jsonResponse({ ok: false, error: 'Thiếu deviceId cần ngắt kết nối' }, 400);
      }
      const isSelf = targetDeviceId === resolved.session.device_id;
      if (
        !isSelf &&
        !hasPermission(resolved.account, 'action:manage_devices_sync') &&
        !hasPermission(resolved.account, 'action:manage_staff_accounts')
      ) {
        return jsonResponse({ ok: false, error: 'Không có quyền ngắt kết nối thiết bị khác' }, 403);
      }
      this.revokeDeviceSessions(targetDeviceId);
      return jsonResponse({ ok: true });
    }

    // --- Backup Routes (stored in Durable Object SQLite) ---
    if (method === 'GET' && pathname === '/api/backup/list') {
      const resolved = this.requirePermission(request, 'tab:admin');
      if (resolved instanceof Response) return resolved;
      const files = this.ctx.storage.sql
        .exec<BackupMetaRow>(
          'SELECT name, size_bytes, updated_at FROM backups ORDER BY updated_at DESC'
        )
        .toArray()
        .map((r) => ({
          name: r.name,
          sizeBytes: r.size_bytes,
          updatedAt: r.updated_at,
        }));
      return jsonResponse({ ok: true, files });
    }

    if (method === 'POST' && pathname === '/api/backup/save') {
      const resolved = this.requirePermission(request, 'tab:admin');
      if (resolved instanceof Response) return resolved;
      const body = await readJsonBody<{ data?: Record<string, unknown>; label?: string }>(request);
      const data = body?.data;
      if (
        !data ||
        typeof data !== 'object' ||
        Array.isArray(data) ||
        !Array.isArray(data.parts) ||
        !Array.isArray(data.repairs)
      ) {
        return jsonResponse({ ok: false, error: 'Dữ liệu sao lưu ERP không hợp lệ' }, 400);
      }
      const filename = buildBackupFilename(body?.label);
      if (!BACKUP_FILENAME_REGEX.test(filename)) {
        return jsonResponse({ ok: false, error: 'Tên tệp sao lưu không hợp lệ' }, 400);
      }
      const serialized = JSON.stringify(data, null, 2);
      const sizeBytes = new TextEncoder().encode(serialized).byteLength;
      const updatedAt = new Date().toISOString();
      this.ctx.storage.sql.exec(
        'INSERT OR REPLACE INTO backups (name, content, size_bytes, updated_at) VALUES (?, ?, ?, ?)',
        filename,
        serialized,
        sizeBytes,
        updatedAt
      );
      return jsonResponse({
        ok: true,
        file: { name: filename, sizeBytes, updatedAt },
      });
    }

    if (method === 'GET' && pathname.startsWith('/api/backup/read/')) {
      const resolved = this.requirePermission(request, 'action:delete_records');
      if (resolved instanceof Response) return resolved;
      const filename = decodeURIComponent(pathname.slice('/api/backup/read/'.length));
      if (!BACKUP_FILENAME_REGEX.test(filename)) {
        return jsonResponse({ ok: false, error: 'Tên tệp sao lưu không hợp lệ' }, 400);
      }
      const rows = this.ctx.storage.sql
        .exec<{ content: string }>('SELECT content FROM backups WHERE name = ?', filename)
        .toArray();
      if (rows.length === 0) {
        return jsonResponse({ ok: false, error: 'Không tìm thấy bản sao lưu trên máy chủ' }, 404);
      }
      return jsonResponse({ ok: true, filename, content: rows[0].content });
    }

    if (method === 'DELETE' && pathname.startsWith('/api/backup/')) {
      const resolved = this.requirePermission(request, 'action:delete_records');
      if (resolved instanceof Response) return resolved;
      const filename = decodeURIComponent(pathname.slice('/api/backup/'.length));
      if (!BACKUP_FILENAME_REGEX.test(filename)) {
        return jsonResponse({ ok: false, error: 'Tên tệp sao lưu không hợp lệ' }, 400);
      }
      this.ctx.storage.sql.exec('DELETE FROM backups WHERE name = ?', filename);
      return jsonResponse({ ok: true });
    }

    // --- Telegram Routes ---
    if (method === 'POST' && pathname === '/api/telegram/sync-state') {
      const resolved = this.requireAuth(request);
      if (resolved instanceof Response) return resolved;
      const body = await readJsonBody<{ state?: ErpState }>(request);
      const incoming = body?.state;
      if (
        !incoming ||
        typeof incoming !== 'object' ||
        Array.isArray(incoming) ||
        !Array.isArray(incoming.parts) ||
        !Array.isArray(incoming.repairs) ||
        !Array.isArray(incoming.staff) ||
        !incoming.settings ||
        typeof incoming.settings !== 'object'
      ) {
        return jsonResponse({ ok: false, error: 'Snapshot dữ liệu đồng bộ không hợp lệ' }, 400);
      }

      const syncStore = this.getSyncStore();
      const syncedAt = new Date().toISOString();
      this.saveSyncStore({
        revision: syncStore.revision,
        updatedAt: syncedAt,
        updatedBy: resolved.account.staffName,
        state: incoming,
      });

      const cfg = this.getTelegramConfig();
      if (
        typeof incoming.settings.telegramChatId === 'string' &&
        CHAT_ID_REGEX.test(incoming.settings.telegramChatId.trim()) &&
        !cfg.chatId
      ) {
        cfg.chatId = incoming.settings.telegramChatId.trim();
        this.saveTelegramConfig(cfg);
      }

      return jsonResponse({ ok: true, syncedAt });
    }

    if (method === 'POST' && pathname === '/api/telegram/preview-command') {
      const resolved = this.requireAuth(request);
      if (resolved instanceof Response) return resolved;
      const body = await readJsonBody<{ command?: string }>(request);
      const command = typeof body?.command === 'string' ? body.command.trim() : '/tongquan';
      const cfg = this.getTelegramConfig();
      const configuredChatId = this.getEffectiveChatId(cfg) || 'preview';
      const syncStore = this.getSyncStore();
      const reply = handleTelegramCommandText(
        command.startsWith('/') ? command : `/${command}`,
        syncStore.state,
        configuredChatId,
        configuredChatId
      );
      return jsonResponse({
        ok: true,
        command,
        hasSyncedSnapshot: Boolean(syncStore.state),
        reply: reply || '',
      });
    }

    if (method === 'POST' && pathname === '/api/telegram/polling') {
      const resolved = this.requirePermission(request, 'tab:staff');
      if (resolved instanceof Response) return resolved;
      const body = await readJsonBody<{ enabled?: boolean }>(request);
      const cfg = this.getTelegramConfig();
      cfg.pollingEnabled = Boolean(body?.enabled);
      this.saveTelegramConfig(cfg);
      return jsonResponse({ ok: true, pollingEnabled: cfg.pollingEnabled });
    }

    if (method === 'GET' && pathname === '/api/telegram/status') {
      const resolved = this.requireAuth(request);
      if (resolved instanceof Response) return resolved;
      const cfg = this.getTelegramConfig();
      const syncStore = this.getSyncStore();
      const { token, source } = this.getEffectiveToken(cfg);
      const chatId = this.getEffectiveChatId(cfg);

      if (!token) {
        return jsonResponse({
          connected: false,
          hasToken: false,
          source: 'none',
          chatId,
          botUsername: '',
          botName: '',
          maskedToken: '',
          pollingEnabled: cfg.pollingEnabled,
          commandsRegistered: false,
          commandsCount: TELEGRAM_BOT_COMMANDS.length,
          hasSyncedSnapshot: Boolean(syncStore.state),
          lastSnapshotAt: syncStore.updatedAt,
          lastCommandAt: cfg.lastCommandAt,
          lastCommandSummary: cfg.lastCommandSummary,
          lastPollingError: cfg.lastPollingError,
        });
      }

      const [me, webhookInfo] = await Promise.all([
        this.callTelegramApi<{ username?: string; first_name?: string }>(token, 'getMe'),
        this.callTelegramApi<TelegramWebhookInfo>(token, 'getWebhookInfo'),
      ]);
      const botVerified = Boolean(me.ok && me.result);
      if (botVerified && me.result) {
        const botUsername = me.result.username || '';
        const botName = me.result.first_name || '';
        if (cfg.botUsername !== botUsername || cfg.botName !== botName) {
          cfg.botUsername = botUsername;
          cfg.botName = botName;
          this.saveTelegramConfig(cfg);
        }
      }
      const chatCheck = botVerified && chatId
        ? await this.callTelegramApi(token, 'getChat', { chat_id: chatId })
        : null;
      const connectionError = !botVerified
        ? me.description || 'Không thể xác thực Bot Token với Telegram'
        : !chatId
          ? 'Thiếu Chat ID nhận tin nhắn'
          : !chatCheck?.ok
            ? chatCheck?.description || 'Bot không truy cập được Chat ID đã cấu hình'
            : '';
      const activeWebhookUrl = webhookInfo.result?.url || '';
      let webhookStoreId = '';
      if (activeWebhookUrl) {
        try {
          webhookStoreId = new URL(activeWebhookUrl).searchParams.get('storeId') || 'default';
        } catch {
          webhookStoreId = 'unknown';
        }
      }
      const expectedStoreId = (request.headers.get('x-store-id') || 'default')
        .trim()
        .toLowerCase();
      const webhookError = !webhookInfo.ok
        ? webhookInfo.description || 'Không đọc được trạng thái webhook Telegram'
        : !activeWebhookUrl
            ? 'Telegram chưa có webhook hoạt động'
            : webhookInfo.result?.last_error_message ||
              (webhookStoreId !== expectedStoreId
                ? `Webhook đang trỏ tới cửa hàng "${webhookStoreId}", hiện tại là "${expectedStoreId}"`
                : '');

      return jsonResponse({
        connected: Boolean(botVerified && chatCheck?.ok),
        hasToken: Boolean(token),
        source,
        chatId,
        botUsername: cfg.botUsername,
        botName: cfg.botName,
        maskedToken: maskToken(token),
        pollingEnabled: cfg.pollingEnabled,
        commandsRegistered:
          Boolean(cfg.commandsRegisteredToken) &&
          cfg.commandsRegisteredToken.startsWith(`${token}:`),
        commandsCount: TELEGRAM_BOT_COMMANDS.length,
        hasSyncedSnapshot: Boolean(syncStore.state),
        lastSnapshotAt: syncStore.updatedAt,
        lastCommandAt: cfg.lastCommandAt,
        lastCommandSummary: cfg.lastCommandSummary,
        lastPollingError: cfg.lastPollingError,
        webhookUrl: activeWebhookUrl,
        webhookStoreId,
        webhookPendingUpdates: webhookInfo.result?.pending_update_count ?? 0,
        webhookError,
        webhookSecretConfigured: Boolean(cfg.webhookSecret),
        lastWebhookUpdateAt: cfg.lastWebhookUpdateAt || '',
        connectionError,
      });
    }

    if (method === 'POST' && pathname === '/api/telegram/connect') {
      const resolved = this.requirePermission(request, 'tab:staff');
      if (resolved instanceof Response) return resolved;
      const body = await readJsonBody<{ botToken?: string; chatId?: string }>(request);
      const cfg = this.getTelegramConfig();
      const envToken = (this.env.TELEGRAM_BOT_TOKEN || '').trim();
      const incomingToken = typeof body?.botToken === 'string' ? body.botToken.trim() : '';
      const incomingChatId = typeof body?.chatId === 'string' ? body.chatId.trim() : '';

      if (envToken && incomingToken && incomingToken !== envToken) {
        return jsonResponse(
          {
            ok: false,
            error: 'Bot Token được quản lý bằng biến môi trường trên máy chủ',
          },
          400
        );
      }

      const tokenToVerify = envToken || incomingToken || cfg.botToken;
      if (!tokenToVerify) {
        return jsonResponse(
          { ok: false, error: 'Vui lòng nhập Telegram Bot Token từ @BotFather' },
          400
        );
      }
      if (!BOT_TOKEN_REGEX.test(tokenToVerify)) {
        return jsonResponse(
          {
            ok: false,
            error: 'Bot Token không đúng định dạng Telegram (VD: 123456789:ABCdef...)',
          },
          400
        );
      }
      if (incomingChatId && !CHAT_ID_REGEX.test(incomingChatId)) {
        return jsonResponse(
          { ok: false, error: 'Chat ID không hợp lệ (số dương/âm hoặc @username)' },
          400
        );
      }

      const me = await this.callTelegramApi<{ username?: string; first_name?: string }>(
        tokenToVerify,
        'getMe'
      );
      if (!me.ok || !me.result) {
        return jsonResponse(
          { ok: false, error: me.description || 'Không thể xác thực Bot Token với Telegram' },
          400
        );
      }

      const targetChatId = this.getEffectiveChatId(cfg, incomingChatId);
      if (targetChatId) {
        const chatCheck = await this.callTelegramApi(tokenToVerify, 'getChat', {
          chat_id: targetChatId,
        });
        if (!chatCheck.ok) {
          return jsonResponse(
            {
              ok: false,
              error: chatCheck.description || 'Bot không truy cập được Chat ID đã cấu hình',
            },
            400
          );
        }
      }

      if (incomingToken && incomingToken !== cfg.botToken) {
        cfg.botToken = incomingToken;
        cfg.recentChats = [];
        cfg.commandsRegisteredToken = '';
      } else if (incomingToken) {
        cfg.botToken = incomingToken;
      }
      if (incomingChatId) {
        cfg.chatId = incomingChatId;
      }
      cfg.botUsername = me.result.username || '';
      cfg.botName = me.result.first_name || '';
      cfg.lastPollingError = '';

      // Register Webhook when running on public HTTPS URL
      if (url.protocol === 'https:' && !url.hostname.includes('localhost')) {
        const storeId = (request.headers.get('x-store-id') || 'default').trim().toLowerCase();
        const webhookUrl = new URL('/api/telegram/webhook', url.origin);
        webhookUrl.searchParams.set('storeId', storeId);
        const webhookSecret = cfg.webhookSecret || randomHex(32);
        const wh = await this.callTelegramApi(tokenToVerify, 'setWebhook', {
          url: webhookUrl.toString(),
          secret_token: webhookSecret,
          allowed_updates: ['message', 'channel_post', 'my_chat_member'],
        });
        if (!wh.ok) {
          return jsonResponse(
            { ok: false, error: wh.description || 'Không thể cấu hình Telegram webhook' },
            502
          );
        }
        cfg.webhookUrl = webhookUrl.toString();
        cfg.webhookSecret = webhookSecret;
      }

      this.saveTelegramConfig(cfg);
      const registered = await this.ensureBotCommandsRegistered(tokenToVerify, cfg);
      const effectiveChatId = this.getEffectiveChatId(cfg, incomingChatId);
      const syncStore = this.getSyncStore();

      return jsonResponse({
        ok: true,
        connected: Boolean(effectiveChatId),
        hasToken: true,
        source: this.getEffectiveToken(cfg).source,
        chatId: effectiveChatId,
        botUsername: cfg.botUsername,
        botName: cfg.botName,
        maskedToken: maskToken(tokenToVerify),
        pollingEnabled: cfg.pollingEnabled,
        commandsRegistered: registered,
        commandsCount: TELEGRAM_BOT_COMMANDS.length,
        hasSyncedSnapshot: Boolean(syncStore.state),
        lastSnapshotAt: syncStore.updatedAt,
        lastCommandAt: cfg.lastCommandAt,
        lastCommandSummary: cfg.lastCommandSummary,
        lastPollingError: cfg.lastPollingError,
        webhookUrl: cfg.webhookUrl,
        webhookSecretConfigured: Boolean(cfg.webhookSecret),
        lastWebhookUpdateAt: cfg.lastWebhookUpdateAt || '',
      });
    }

    if (method === 'POST' && pathname === '/api/telegram/detect-chat') {
      const resolved = this.requirePermission(request, 'tab:staff');
      if (resolved instanceof Response) return resolved;
      const body = await readJsonBody<{ botToken?: string }>(request);
      const cfg = this.getTelegramConfig();
      const incomingToken = typeof body?.botToken === 'string' ? body.botToken.trim() : '';
      const { token } = this.getEffectiveToken(cfg);
      const effectiveToken = incomingToken || token;

      if (!effectiveToken) {
        return jsonResponse({ ok: false, error: 'Chưa có Bot Token để dò Chat ID' }, 400);
      }

      if (!cfg.webhookUrl) {
        const updates = await this.callTelegramApi<TelegramUpdateItem[]>(
          effectiveToken,
          'getUpdates',
          { limit: 15 }
        );
        if (updates.ok && Array.isArray(updates.result)) {
          for (const item of updates.result) {
            const chat =
              item.message?.chat || item.channel_post?.chat || item.my_chat_member?.chat;
            this.recordChatFromObj(cfg, chat);
          }
          this.saveTelegramConfig(cfg);
        } else if (cfg.recentChats.length === 0) {
          return jsonResponse(
            {
              ok: false,
              error: updates.description || 'Không thể lấy danh sách chat từ Telegram',
            },
            400
          );
        }
      }

      return jsonResponse({
        ok: true,
        chats: cfg.recentChats.map((c) => ({ id: c.id, title: c.title, type: c.type })),
      });
    }

    if (method === 'POST' && pathname === '/api/telegram/disconnect') {
      const resolved = this.requirePermission(request, 'tab:admin');
      if (resolved instanceof Response) return resolved;
      const cfg = this.getTelegramConfig();
      if (cfg.botToken && cfg.webhookUrl) {
        await this.callTelegramApi(cfg.botToken, 'deleteWebhook');
      }
      this.saveTelegramConfig({
        botToken: '',
        chatId: '',
        botUsername: '',
        botName: '',
        pollingEnabled: true,
        commandsRegisteredToken: '',
        webhookUrl: '',
        webhookSecret: '',
        lastWebhookUpdateAt: '',
        lastCommandAt: '',
        lastCommandSummary: '',
        lastPollingError: '',
        recentChats: [],
      });
      return jsonResponse({ ok: true });
    }

    if (method === 'POST' && pathname === '/api/telegram/send') {
      const resolved = this.requireAuth(request);
      if (resolved instanceof Response) return resolved;
      const body = await readJsonBody<{ text?: string; chatId?: string }>(request);
      const text = typeof body?.text === 'string' ? body.text.trim() : '';
      if (!text) {
        return jsonResponse({ ok: false, error: 'Nội dung báo cáo trống' }, 400);
      }
      const cfg = this.getTelegramConfig();
      const { token } = this.getEffectiveToken(cfg);
      const targetChatId = this.getEffectiveChatId(cfg, body?.chatId);
      if (!token || !targetChatId) {
        return jsonResponse(
          {
            ok: false,
            error: 'Bot Telegram chưa được kết nối đầy đủ (thiếu Bot Token hoặc Chat ID)',
          },
          400
        );
      }

      const result = await this.callTelegramApi<{ message_id?: number }>(token, 'sendMessage', {
        chat_id: targetChatId,
        text: text.slice(0, 4096),
        disable_web_page_preview: true,
      });
      if (!result.ok) {
        return jsonResponse(
          { ok: false, error: result.description || 'Telegram từ chối gửi tin nhắn' },
          400
        );
      }
      return jsonResponse({
        ok: true,
        messageId: result.result?.message_id,
        chatId: targetChatId,
      });
    }

    // Telegram Webhook endpoint for serverless Cloudflare Workers
    if (method === 'POST' && pathname === '/api/telegram/webhook') {
      const cfg = this.getTelegramConfig();
      const webhookSecret = request.headers.get('x-telegram-bot-api-secret-token');
      if (cfg.webhookSecret && webhookSecret !== cfg.webhookSecret) {
        return jsonResponse({ ok: false, error: 'Webhook không hợp lệ' }, 401);
      }
      const { token } = this.getEffectiveToken(cfg);
      if (!token) {
        return jsonResponse({ ok: false, error: 'Chưa cấu hình token Telegram cho cửa hàng này' }, 503);
      }
      const item = await readJsonBody<TelegramUpdateItem>(request);
      if (!item || typeof item.update_id !== 'number') {
        return jsonResponse({ ok: false, error: 'Telegram update không hợp lệ' }, 400);
      }

      cfg.lastWebhookUpdateAt = new Date().toISOString();
      const msgObj = item.message || item.channel_post;
      const chatObj = msgObj?.chat || item.my_chat_member?.chat;
      const chatIdStr = this.recordChatFromObj(cfg, chatObj);
      const text = typeof msgObj?.text === 'string' ? msgObj.text.trim() : '';
      const command = normalizeTelegramCommand(text);
      const isBootstrapCommand = command === '/start' || command === '/id';

      if (chatIdStr && command && (cfg.pollingEnabled || isBootstrapCommand)) {
        const syncStore = this.getSyncStore();
        const configuredChatId = this.getEffectiveChatId(cfg);
        const reply = handleTelegramCommandText(
          text,
          syncStore.state,
          chatIdStr,
          configuredChatId
        );
        if (reply) {
          const sendResult = await this.callTelegramApi(token, 'sendMessage', {
            chat_id: chatIdStr,
            text: reply.slice(0, 4096),
            disable_web_page_preview: true,
          });
          if (!sendResult.ok) {
            cfg.lastPollingError =
              sendResult.description || 'Telegram không gửi được câu trả lời cho lệnh';
            this.saveTelegramConfig(cfg);
            return jsonResponse({ ok: false, error: cfg.lastPollingError }, 502);
          }
          cfg.lastCommandAt = new Date().toISOString();
          cfg.lastCommandSummary = `${text.split(/\s+/)[0]} (${chatIdStr})`;
          cfg.lastPollingError = '';
        }
      }
      this.saveTelegramConfig(cfg);
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ ok: false, error: 'Endpoint không tồn tại' }, 404);
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    try {
      const raw = typeof message === 'string' ? message : new TextDecoder().decode(message);
      const msg = JSON.parse(raw) as {
        type?: string;
        token?: string;
        deviceId?: string;
        deviceName?: string;
        deviceType?: string;
        activeTab?: string;
        state?: ErpState;
      };
      const att = (ws.deserializeAttachment() as WsAttachment | null) || {
        authedDeviceId: '',
        authedSessionToken: '',
        ipHint: 'Cloudflare Edge',
      };

      if (msg.type === 'auth') {
        const token = typeof msg.token === 'string' ? msg.token.trim() : '';
        const resolved = this.getSessionFromToken(token);
        if (!resolved) {
          ws.send(JSON.stringify({ type: 'auth:error', error: 'Phiên không hợp lệ' }));
          ws.close(4001, 'Unauthorized');
          return;
        }

        const authedDeviceId =
          typeof msg.deviceId === 'string' && msg.deviceId.trim()
            ? msg.deviceId.trim().slice(0, 64)
            : resolved.session.device_id;

        ws.serializeAttachment({
          authedDeviceId,
          authedSessionToken: token,
          ipHint: att.ipHint,
        } satisfies WsAttachment);

        const nowIso = new Date().toISOString();
        const existing = this.ctx.storage.sql
          .exec<DeviceRow>('SELECT * FROM devices WHERE device_id = ?', authedDeviceId)
          .toArray();

        const cleanName =
          typeof msg.deviceName === 'string' && msg.deviceName.trim()
            ? msg.deviceName.trim().slice(0, 64)
            : resolved.session.device_name;
        const cleanTab =
          typeof msg.activeTab === 'string' ? msg.activeTab.slice(0, 40) : 'overview';

        if (existing.length > 0) {
          this.ctx.storage.sql.exec(
            `UPDATE devices SET last_seen_at = ?, ip_hint = ?, device_name = ?, active_tab = ?
             WHERE device_id = ?`,
            nowIso,
            att.ipHint || existing[0].ip_hint,
            cleanName,
            cleanTab,
            authedDeviceId
          );
        } else {
          this.ctx.storage.sql.exec(
            `INSERT INTO devices
             (device_id, device_name, device_type, account_id, staff_name, username, role, active_tab, connected_at, last_seen_at, ip_hint)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            authedDeviceId,
            cleanName,
            sanitizeDeviceType(msg.deviceType || resolved.session.device_type),
            resolved.account.id,
            resolved.account.staffName,
            resolved.account.username,
            resolved.account.role,
            cleanTab,
            nowIso,
            nowIso,
            att.ipHint
          );
        }

        const syncStore = this.getSyncStore();
        ws.send(
          JSON.stringify({
            type: 'auth:ok',
            deviceId: authedDeviceId,
            revision: syncStore.revision,
            updatedAt: syncStore.updatedAt,
            updatedBy: syncStore.updatedBy,
            state: syncStore.state,
            devices: this.buildConnectedDeviceList(),
          })
        );
        this.broadcastDeviceList();
        return;
      }

      if (!att.authedDeviceId || !this.getSessionFromToken(att.authedSessionToken)) {
        ws.close(4001, 'Unauthorized');
        return;
      }

      this.ctx.storage.sql.exec(
        'UPDATE devices SET last_seen_at = ? WHERE device_id = ?',
        new Date().toISOString(),
        att.authedDeviceId
      );

      if (msg.type === 'ping') {
        const syncStore = this.getSyncStore();
        ws.send(JSON.stringify({ type: 'pong', revision: syncStore.revision }));
        return;
      }

      if (msg.type === 'presence:tab' && typeof msg.activeTab === 'string') {
        this.ctx.storage.sql.exec(
          'UPDATE devices SET active_tab = ? WHERE device_id = ?',
          msg.activeTab.slice(0, 40),
          att.authedDeviceId
        );
        this.broadcastDeviceList();
        return;
      }

      if (msg.type === 'sync:push' && isValidErpStateShape(msg.state)) {
        const resolved = this.getSessionFromToken(att.authedSessionToken);
        if (!resolved) return;
        const updated = this.applySyncStateUpdate(
          msg.state,
          resolved.account.staffName,
          att.authedDeviceId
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
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    const att = ws.deserializeAttachment() as WsAttachment | null;
    if (att?.authedDeviceId) {
      this.ctx.storage.sql.exec(
        'UPDATE devices SET last_seen_at = ? WHERE device_id = ?',
        new Date().toISOString(),
        att.authedDeviceId
      );
      this.broadcastDeviceList();
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }
}
