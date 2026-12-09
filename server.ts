import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ErpState } from './src/types/erp.ts';
import {
  TELEGRAM_BOT_COMMANDS,
  handleTelegramCommandText,
} from './src/utils/companyTelegramReports.ts';
import { createAuthAndSyncService } from './server/authAndSync.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Server-memory runtime configuration (used if env vars are not set yet)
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
  updateOffset: number;
  commandsRegisteredToken: string;
  lastCommandAt: string;
  lastCommandSummary: string;
  lastPollingError: string;
  recentChats: Map<string, DetectedChatRecord>;
}

const runtimeTelegram: RuntimeTelegramConfig = {
  botToken: '',
  chatId: '',
  botUsername: '',
  botName: '',
  pollingEnabled: true,
  updateOffset: 0,
  commandsRegisteredToken: '',
  lastCommandAt: '',
  lastCommandSummary: '',
  lastPollingError: '',
  recentChats: new Map(),
};

let latestCompanySnapshot: ErpState | null = null;
let latestSnapshotUpdatedAt = '';
let pollingTimer: ReturnType<typeof setTimeout> | null = null;
let isPollingInFlight = false;

const BOT_TOKEN_REGEX = /^\d{5,15}:[A-Za-z0-9_-]{20,100}$/;
const CHAT_ID_REGEX = /^(-?\d{4,20}|@[a-zA-Z0-9_]{5,32})$/;
const BACKUPS_DIR = path.resolve(__dirname, 'backups');
const BACKUP_FILENAME_REGEX = /^2kcom-backup-[A-Za-z0-9_.-]{4,72}\.json$/;

function resolveSafeBackupPath(filename: string): string | null {
  if (!filename || !BACKUP_FILENAME_REGEX.test(filename)) {
    return null;
  }
  const resolved = path.resolve(BACKUPS_DIR, filename);
  if (!resolved.startsWith(BACKUPS_DIR + path.sep)) {
    return null;
  }
  return resolved;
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

function getEffectiveToken(): { token: string; source: 'env' | 'runtime' | 'none' } {
  const envToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (envToken) {
    return { token: envToken, source: 'env' };
  }
  if (runtimeTelegram.botToken) {
    return { token: runtimeTelegram.botToken, source: 'runtime' };
  }
  return { token: '', source: 'none' };
}

function getEffectiveChatId(overrideChatId?: string): string {
  const cleanedOverride = (overrideChatId || '').trim();
  if (cleanedOverride && CHAT_ID_REGEX.test(cleanedOverride)) {
    return cleanedOverride;
  }
  if (runtimeTelegram.chatId) {
    return runtimeTelegram.chatId;
  }
  return (process.env.TELEGRAM_CHAT_ID || '').trim();
}

function maskToken(token: string): string {
  if (!token) return '';
  if (token.length <= 10) return '••••';
  return `${token.slice(0, 4)}••••${token.slice(-4)}`;
}

async function callTelegramApi<T = unknown>(
  token: string,
  method: 'getMe' | 'getChat' | 'sendMessage' | 'getUpdates' | 'setMyCommands',
  body?: Record<string, unknown>,
  httpTimeoutMs = 10000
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
    const data = (await res.json()) as {
      ok: boolean;
      result?: T;
      description?: string;
    };
    return data;
  } catch (err) {
    return {
      ok: false,
      description: err instanceof Error ? err.message : 'Lỗi kết nối Telegram API',
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function ensureBotCommandsRegistered(token: string): Promise<boolean> {
  if (!token || !BOT_TOKEN_REGEX.test(token)) return false;
  const sig = `${token}:${TELEGRAM_BOT_COMMANDS.map((c) => c.command).join(',')}`;
  if (runtimeTelegram.commandsRegisteredToken === sig) return true;
  const commandsPayload = [
    ...TELEGRAM_BOT_COMMANDS.map((c) => ({
      command: c.command,
      description: c.description.slice(0, 256),
    })),
    { command: 'id', description: 'Kiểm tra Chat ID hiện tại' },
  ];
  const res = await callTelegramApi(token, 'setMyCommands', {
    commands: commandsPayload,
  });
  if (res.ok) {
    runtimeTelegram.commandsRegisteredToken = sig;
    return true;
  }
  return false;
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

function recordChatFromObj(chat?: TelegramChatObj): string {
  if (!chat || chat.id === undefined) return '';
  const idStr = String(chat.id);
  const label =
    chat.title ||
    chat.first_name ||
    (chat.username ? `@${chat.username}` : `Chat ${idStr}`);
  runtimeTelegram.recentChats.set(idStr, {
    id: idStr,
    title: label,
    type: chat.type || 'private',
    updatedAt: new Date().toISOString(),
  });
  return idStr;
}

function stopTelegramPolling() {
  if (pollingTimer) {
    clearTimeout(pollingTimer);
    pollingTimer = null;
  }
}

function scheduleTelegramPolling(delayMs = 1200) {
  stopTelegramPolling();
  const { token } = getEffectiveToken();
  if (!runtimeTelegram.pollingEnabled || !token || !BOT_TOKEN_REGEX.test(token)) {
    return;
  }
  pollingTimer = setTimeout(() => {
    void pollTelegramOnce();
  }, delayMs);
}

async function pollTelegramOnce() {
  if (isPollingInFlight) {
    scheduleTelegramPolling(1500);
    return;
  }
  const { token } = getEffectiveToken();
  if (!runtimeTelegram.pollingEnabled || !token || !BOT_TOKEN_REGEX.test(token)) {
    return;
  }

  isPollingInFlight = true;
  let nextDelay = 1200;
  try {
    await ensureBotCommandsRegistered(token);

    const updates = await callTelegramApi<TelegramUpdateItem[]>(
      token,
      'getUpdates',
      {
        offset: runtimeTelegram.updateOffset || undefined,
        limit: 20,
        timeout: 8,
        allowed_updates: ['message', 'channel_post', 'my_chat_member'],
      },
      16000
    );

    if (!updates.ok) {
      runtimeTelegram.lastPollingError = updates.description || 'Lỗi getUpdates';
      nextDelay = updates.description?.includes('409') || updates.description?.toLowerCase().includes('conflict')
        ? 6000
        : 4000;
    } else if (Array.isArray(updates.result)) {
      runtimeTelegram.lastPollingError = '';
      for (const item of updates.result) {
        if (typeof item.update_id === 'number') {
          runtimeTelegram.updateOffset = Math.max(
            runtimeTelegram.updateOffset,
            item.update_id + 1
          );
        }
        const msgObj = item.message || item.channel_post;
        const chatObj = msgObj?.chat || item.my_chat_member?.chat;
        const chatIdStr = recordChatFromObj(chatObj);
        const text = typeof msgObj?.text === 'string' ? msgObj.text.trim() : '';
        if (chatIdStr && text.startsWith('/')) {
          const configuredChatId = getEffectiveChatId();
          const reply = handleTelegramCommandText(
            text,
            latestCompanySnapshot,
            chatIdStr,
            configuredChatId
          );
          if (reply) {
            await callTelegramApi(token, 'sendMessage', {
              chat_id: chatIdStr,
              text: reply.slice(0, 4096),
              disable_web_page_preview: true,
            });
            runtimeTelegram.lastCommandAt = new Date().toISOString();
            runtimeTelegram.lastCommandSummary = `${text.split(/\s+/)[0]} (${chatIdStr})`;
          }
        }
      }
    }
  } catch (err) {
    runtimeTelegram.lastPollingError =
      err instanceof Error ? err.message : 'Lỗi polling Telegram';
    nextDelay = 5000;
  } finally {
    isPollingInFlight = false;
    scheduleTelegramPolling(nextDelay);
  }
}

async function startServer() {
  const app = express();
  app.use('/api/backup/save', express.json({ limit: '5mb' }));
  app.use('/api/telegram/sync-state', express.json({ limit: '5mb' }));
  app.use('/api/sync/push', express.json({ limit: '5mb' }));
  app.use(express.json({ limit: '256kb' }));

  const authSync = createAuthAndSyncService(__dirname, {
    onStateSynced: (synced) => {
      latestCompanySnapshot = synced;
      latestSnapshotUpdatedAt = new Date().toISOString();
    },
  });
  authSync.mountRoutes(app);

  // --- Server-Side Backup Endpoints (strictly confined to ./backups) ---
  app.get('/api/backup/list', (req, res) => {
    if (authSync.hasAccounts() && !authSync.requirePermission(req, res, 'tab:admin')) return;
    try {
      fs.mkdirSync(BACKUPS_DIR, { recursive: true });
      const entries = fs.readdirSync(BACKUPS_DIR, { withFileTypes: true });
      const files = entries
        .filter((e) => e.isFile() && BACKUP_FILENAME_REGEX.test(e.name))
        .map((e) => {
          const safePath = resolveSafeBackupPath(e.name);
          if (!safePath) return null;
          const stat = fs.statSync(safePath);
          return {
            name: e.name,
            sizeBytes: stat.size,
            updatedAt: stat.mtime.toISOString(),
          };
        })
        .filter((item): item is { name: string; sizeBytes: number; updatedAt: string } =>
          Boolean(item)
        )
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

      res.json({ ok: true, files });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Không thể đọc thư mục sao lưu',
      });
    }
  });

  app.post('/api/backup/save', (req, res) => {
    if (authSync.hasAccounts() && !authSync.requirePermission(req, res, 'tab:admin')) return;
    try {
      const body = req.body as { data?: Record<string, unknown>; label?: string };
      const data = body?.data;
      if (
        !data ||
        typeof data !== 'object' ||
        Array.isArray(data) ||
        !Array.isArray(data.parts) ||
        !Array.isArray(data.repairs)
      ) {
        res.status(400).json({ ok: false, error: 'Dữ liệu sao lưu ERP không hợp lệ' });
        return;
      }

      fs.mkdirSync(BACKUPS_DIR, { recursive: true });
      const filename = buildBackupFilename(body?.label);
      const safePath = resolveSafeBackupPath(filename);
      if (!safePath) {
        res.status(400).json({ ok: false, error: 'Tên tệp sao lưu không hợp lệ' });
        return;
      }

      const serialized = JSON.stringify(data, null, 2);
      fs.writeFileSync(safePath, serialized, 'utf8');
      const stat = fs.statSync(safePath);

      res.json({
        ok: true,
        file: {
          name: filename,
          sizeBytes: stat.size,
          updatedAt: stat.mtime.toISOString(),
        },
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Không thể ghi bản sao lưu lên máy chủ',
      });
    }
  });

  app.get('/api/backup/read/:filename', (req, res) => {
    if (authSync.hasAccounts() && !authSync.requirePermission(req, res, 'action:delete_records')) return;
    try {
      const safePath = resolveSafeBackupPath(req.params.filename);
      if (!safePath) {
        res.status(400).json({ ok: false, error: 'Tên tệp sao lưu không hợp lệ' });
        return;
      }
      if (!fs.existsSync(safePath)) {
        res.status(404).json({ ok: false, error: 'Không tìm thấy bản sao lưu trên máy chủ' });
        return;
      }
      const content = fs.readFileSync(safePath, 'utf8');
      res.json({ ok: true, filename: req.params.filename, content });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Không thể đọc tệp sao lưu',
      });
    }
  });

  app.delete('/api/backup/:filename', (req, res) => {
    if (authSync.hasAccounts() && !authSync.requirePermission(req, res, 'action:delete_records')) return;
    try {
      const safePath = resolveSafeBackupPath(req.params.filename);
      if (!safePath) {
        res.status(400).json({ ok: false, error: 'Tên tệp sao lưu không hợp lệ' });
        return;
      }
      if (fs.existsSync(safePath)) {
        fs.unlinkSync(safePath);
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Không thể xoá bản sao lưu',
      });
    }
  });

  // Sync live ERP state snapshot to server so Telegram slash commands answer with live data
  app.post('/api/telegram/sync-state', (req, res) => {
    if (authSync.hasAccounts() && !authSync.requireAuth(req, res)) return;
    const body = req.body as { state?: ErpState };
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
      res.status(400).json({ ok: false, error: 'Snapshot dữ liệu đồng bộ không hợp lệ' });
      return;
    }

    latestCompanySnapshot = incoming;
    latestSnapshotUpdatedAt = new Date().toISOString();

    if (
      typeof incoming.settings.telegramChatId === 'string' &&
      CHAT_ID_REGEX.test(incoming.settings.telegramChatId.trim()) &&
      !runtimeTelegram.chatId
    ) {
      runtimeTelegram.chatId = incoming.settings.telegramChatId.trim();
    }

    res.json({
      ok: true,
      syncedAt: latestSnapshotUpdatedAt,
    });
  });

  // Preview any Telegram bot slash command directly from server snapshot
  app.post('/api/telegram/preview-command', (req, res) => {
    if (authSync.hasAccounts() && !authSync.requireAuth(req, res)) return;
    const body = req.body as { command?: string };
    const command = typeof body?.command === 'string' ? body.command.trim() : '/tongquan';
    const configuredChatId = getEffectiveChatId() || 'preview';
    const reply = handleTelegramCommandText(
      command.startsWith('/') ? command : `/${command}`,
      latestCompanySnapshot,
      configuredChatId,
      configuredChatId
    );
    res.json({
      ok: true,
      command,
      hasSyncedSnapshot: Boolean(latestCompanySnapshot),
      reply: reply || '',
    });
  });

  // Toggle interactive bot command polling on/off
  app.post('/api/telegram/polling', (req, res) => {
    if (authSync.hasAccounts() && !authSync.requirePermission(req, res, 'tab:staff')) return;
    const body = req.body as { enabled?: boolean };
    runtimeTelegram.pollingEnabled = Boolean(body?.enabled);
    if (runtimeTelegram.pollingEnabled) {
      scheduleTelegramPolling(300);
    } else {
      stopTelegramPolling();
    }
    res.json({
      ok: true,
      pollingEnabled: runtimeTelegram.pollingEnabled,
    });
  });

  // Check Telegram connection status (never returns raw token)
  app.get('/api/telegram/status', async (req, res) => {
    if (authSync.hasAccounts() && !authSync.requireAuth(req, res)) return;
    const { token, source } = getEffectiveToken();
    const chatId = getEffectiveChatId();

    if (!token) {
      res.json({
        connected: false,
        hasToken: false,
        source: 'none',
        chatId,
        botUsername: '',
        botName: '',
        maskedToken: '',
        pollingEnabled: runtimeTelegram.pollingEnabled,
        commandsRegistered: false,
        commandsCount: TELEGRAM_BOT_COMMANDS.length,
        hasSyncedSnapshot: Boolean(latestCompanySnapshot),
        lastSnapshotAt: latestSnapshotUpdatedAt,
        lastCommandAt: runtimeTelegram.lastCommandAt,
        lastCommandSummary: runtimeTelegram.lastCommandSummary,
        lastPollingError: runtimeTelegram.lastPollingError,
      });
      return;
    }

    const me = await callTelegramApi<{ username?: string; first_name?: string }>(
      token,
      'getMe'
    );
    const botVerified = Boolean(me.ok && me.result);
    if (botVerified && me.result) {
      runtimeTelegram.botUsername = me.result.username || '';
      runtimeTelegram.botName = me.result.first_name || '';
    }
    const chatCheck = botVerified && chatId
      ? await callTelegramApi(token, 'getChat', { chat_id: chatId })
      : null;
    const connectionError = !botVerified
      ? me.description || 'Không thể xác thực Bot Token với Telegram'
      : !chatId
        ? 'Thiếu Chat ID nhận tin nhắn'
        : !chatCheck?.ok
          ? chatCheck?.description || 'Bot không truy cập được Chat ID đã cấu hình'
          : '';

    res.json({
      connected: Boolean(botVerified && chatCheck?.ok),
      hasToken: Boolean(token),
      source,
      chatId,
      botUsername: runtimeTelegram.botUsername,
      botName: runtimeTelegram.botName,
      maskedToken: maskToken(token),
      pollingEnabled: runtimeTelegram.pollingEnabled,
      commandsRegistered:
        Boolean(runtimeTelegram.commandsRegisteredToken) &&
        runtimeTelegram.commandsRegisteredToken.startsWith(`${token}:`),
      commandsCount: TELEGRAM_BOT_COMMANDS.length,
      hasSyncedSnapshot: Boolean(latestCompanySnapshot),
      lastSnapshotAt: latestSnapshotUpdatedAt,
      lastCommandAt: runtimeTelegram.lastCommandAt,
      lastCommandSummary: runtimeTelegram.lastCommandSummary,
      lastPollingError: runtimeTelegram.lastPollingError,
      connectionError,
    });
  });

  // Connect / verify Telegram bot token & chat ID in server memory
  app.post('/api/telegram/connect', async (req, res) => {
    if (authSync.hasAccounts() && !authSync.requirePermission(req, res, 'tab:staff')) return;
    const body = req.body as { botToken?: string; chatId?: string };
    const envToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    const incomingToken = typeof body?.botToken === 'string' ? body.botToken.trim() : '';
    const incomingChatId = typeof body?.chatId === 'string' ? body.chatId.trim() : '';

    if (envToken && incomingToken && incomingToken !== envToken) {
      res.status(400).json({
        ok: false,
        error: 'Bot Token được quản lý bằng biến môi trường trên máy chủ',
      });
      return;
    }

    const tokenToVerify = envToken || incomingToken || runtimeTelegram.botToken;
    if (!tokenToVerify) {
      res.status(400).json({ ok: false, error: 'Vui lòng nhập Telegram Bot Token từ @BotFather' });
      return;
    }

    if (!BOT_TOKEN_REGEX.test(tokenToVerify)) {
      res.status(400).json({
        ok: false,
        error: 'Bot Token không đúng định dạng Telegram (VD: 123456789:ABCdef...)',
      });
      return;
    }

    if (incomingChatId && !CHAT_ID_REGEX.test(incomingChatId)) {
      res.status(400).json({
        ok: false,
        error: 'Chat ID không hợp lệ (số dương/âm hoặc @username)',
      });
      return;
    }

    const me = await callTelegramApi<{ username?: string; first_name?: string }>(
      tokenToVerify,
      'getMe'
    );
    if (!me.ok || !me.result) {
      res.status(400).json({
        ok: false,
        error: me.description || 'Không thể xác thực Bot Token với Telegram',
      });
      return;
    }

    const targetChatId = getEffectiveChatId(incomingChatId);
    if (targetChatId) {
      const chatCheck = await callTelegramApi(tokenToVerify, 'getChat', {
        chat_id: targetChatId,
      });
      if (!chatCheck.ok) {
        res.status(400).json({
          ok: false,
          error: chatCheck.description || 'Bot không truy cập được Chat ID đã cấu hình',
        });
        return;
      }
    }

    const tokenChanged = incomingToken && incomingToken !== runtimeTelegram.botToken;
    if (incomingToken) {
      runtimeTelegram.botToken = incomingToken;
    }
    if (tokenChanged) {
      runtimeTelegram.updateOffset = 0;
      runtimeTelegram.recentChats.clear();
      runtimeTelegram.commandsRegisteredToken = '';
    }
    if (incomingChatId) {
      runtimeTelegram.chatId = incomingChatId;
    }
    runtimeTelegram.botUsername = me.result.username || '';
    runtimeTelegram.botName = me.result.first_name || '';
    runtimeTelegram.lastPollingError = '';

    const registered = await ensureBotCommandsRegistered(tokenToVerify);
    if (runtimeTelegram.pollingEnabled) {
      scheduleTelegramPolling(400);
    }

    const effectiveChatId = getEffectiveChatId(incomingChatId);

    res.json({
      ok: true,
      connected: Boolean(effectiveChatId),
      hasToken: true,
      source: getEffectiveToken().source,
      chatId: effectiveChatId,
      botUsername: runtimeTelegram.botUsername,
      botName: runtimeTelegram.botName,
      maskedToken: maskToken(tokenToVerify),
      pollingEnabled: runtimeTelegram.pollingEnabled,
      commandsRegistered: registered,
      commandsCount: TELEGRAM_BOT_COMMANDS.length,
      hasSyncedSnapshot: Boolean(latestCompanySnapshot),
      lastSnapshotAt: latestSnapshotUpdatedAt,
      lastCommandAt: runtimeTelegram.lastCommandAt,
      lastCommandSummary: runtimeTelegram.lastCommandSummary,
      lastPollingError: runtimeTelegram.lastPollingError,
    });
  });

  // Detect recent Chat IDs from bot updates or cached polling updates
  app.post('/api/telegram/detect-chat', async (req, res) => {
    if (authSync.hasAccounts() && !authSync.requirePermission(req, res, 'tab:staff')) return;
    const body = req.body as { botToken?: string };
    const incomingToken = typeof body?.botToken === 'string' ? body.botToken.trim() : '';
    const { token } = getEffectiveToken();
    const effectiveToken = incomingToken || token;

    if (!effectiveToken) {
      res.status(400).json({ ok: false, error: 'Chưa có Bot Token để dò Chat ID' });
      return;
    }

    const isSameAsActivePolling =
      effectiveToken === token && runtimeTelegram.pollingEnabled && isPollingInFlight;

    if (!isSameAsActivePolling) {
      const updates = await callTelegramApi<TelegramUpdateItem[]>(
        effectiveToken,
        'getUpdates',
        {
          offset: effectiveToken === token && runtimeTelegram.updateOffset
            ? runtimeTelegram.updateOffset
            : undefined,
          limit: 15,
        }
      );

      if (updates.ok && Array.isArray(updates.result)) {
        for (const item of updates.result) {
          const chat =
            item.message?.chat || item.channel_post?.chat || item.my_chat_member?.chat;
          recordChatFromObj(chat);
        }
      } else if (runtimeTelegram.recentChats.size === 0) {
        res.status(400).json({
          ok: false,
          error: updates.description || 'Không thể lấy danh sách chat từ Telegram',
        });
        return;
      }
    }

    res.json({
      ok: true,
      chats: Array.from(runtimeTelegram.recentChats.values()).map((c) => ({
        id: c.id,
        title: c.title,
        type: c.type,
      })),
    });
  });

  // Disconnect runtime Telegram credentials
  app.post('/api/telegram/disconnect', (req, res) => {
    if (authSync.hasAccounts() && !authSync.requirePermission(req, res, 'tab:admin')) return;
    runtimeTelegram.botToken = '';
    runtimeTelegram.chatId = '';
    runtimeTelegram.botUsername = '';
    runtimeTelegram.botName = '';
    runtimeTelegram.updateOffset = 0;
    runtimeTelegram.commandsRegisteredToken = '';
    runtimeTelegram.lastCommandAt = '';
    runtimeTelegram.lastCommandSummary = '';
    runtimeTelegram.lastPollingError = '';
    runtimeTelegram.recentChats.clear();
    if (!getEffectiveToken().token) {
      stopTelegramPolling();
    }
    res.json({ ok: true });
  });

  // Send message to connected Telegram chat
  app.post('/api/telegram/send', async (req, res) => {
    if (authSync.hasAccounts() && !authSync.requireAuth(req, res)) return;
    const body = req.body as { text?: string; chatId?: string };
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    if (!text) {
      res.status(400).json({ ok: false, error: 'Nội dung báo cáo trống' });
      return;
    }

    const { token } = getEffectiveToken();
    const targetChatId = getEffectiveChatId(body?.chatId);

    if (!token || !targetChatId) {
      res.status(400).json({
        ok: false,
        error: 'Bot Telegram chưa được kết nối đầy đủ (thiếu Bot Token hoặc Chat ID)',
      });
      return;
    }

    const safeText = text.slice(0, 4096);
    const result = await callTelegramApi<{ message_id?: number }>(
      token,
      'sendMessage',
      {
        chat_id: targetChatId,
        text: safeText,
        disable_web_page_preview: true,
      }
    );

    if (!result.ok) {
      res.status(400).json({
        ok: false,
        error: result.description || 'Telegram từ chối gửi tin nhắn',
      });
      return;
    }

    res.json({
      ok: true,
      messageId: result.result?.message_id,
      chatId: targetChatId,
    });
  });

  const httpServer = http.createServer(app);
  authSync.attachWebSocketServer(httpServer);

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: {
          server: httpServer,
        },
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Not built');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
    if (getEffectiveToken().token && runtimeTelegram.pollingEnabled) {
      scheduleTelegramPolling(800);
    }
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
