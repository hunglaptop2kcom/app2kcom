import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import type {
  AppPermission,
  ConnectedDeviceInfo,
  DevicePairingCodeInfo,
  ErpState,
  NavTab,
  StaffAccountPublic,
  StaffMember,
} from '../types/erp';
import {
  authFetch,
  clearStoreId,
  detectDeviceMetadata,
  getStoreId,
  getInitialStoreId,
  getMemoryAuthToken,
  normalizeStoreId,
  savePreferredDeviceName,
  saveStoreId,
  setMemoryAuthToken,
} from '../utils/authSession';

interface AuthContextValue {
  storeId: string;
  selectStore: (storeId: string) => boolean;
  loadingAuth: boolean;
  needsBootstrap: boolean;
  hasAccounts: boolean;
  usingDefaultAdminPassword: boolean;
  envPasscodeConfigured: boolean;
  currentUser: StaffAccountPublic | null;
  currentDeviceId: string;
  authNotice: string;
  wsConnected: boolean;
  syncRevision: number;
  lastSyncedAt: string;
  lastSyncedBy: string;
  connectedDevices: ConnectedDeviceInfo[];
  pairingCodes: DevicePairingCodeInfo[];
  appUrlHint: string;
  pendingRemoteState: { state: ErpState; revision: number } | null;
  acknowledgeRemoteState: (revision: number) => void;
  pushErpStateToSync: (state: ErpState) => Promise<boolean>;
  pullErpStateFromServer: () => Promise<ErpState | null>;
  updatePresenceTab: (tab: NavTab) => void;
  refreshAuthStatus: () => Promise<void>;
  bootstrapAdmin: (payload: {
    staffName: string;
    username: string;
    password: string;
    deviceName?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  loginWithCredentials: (payload: {
    username: string;
    password: string;
    deviceName?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  loginWithPairingCode: (payload: {
    code: string;
    deviceName?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  changeOwnPassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ ok: boolean; error?: string }>;
  fetchStaffAccounts: () => Promise<StaffAccountPublic[]>;
  createStaffAccount: (payload: {
    staffId: string;
    staffName: string;
    role: StaffMember['role'];
    username: string;
    password: string;
    permissions: AppPermission[];
    active: boolean;
  }) => Promise<{ ok: boolean; account?: StaffAccountPublic; error?: string }>;
  updateStaffAccount: (
    id: string,
    patch: {
      staffName?: string;
      role?: StaffMember['role'];
      permissions?: AppPermission[];
      active?: boolean;
      newPassword?: string;
    }
  ) => Promise<{ ok: boolean; account?: StaffAccountPublic; error?: string }>;
  deleteStaffAccount: (id: string) => Promise<{ ok: boolean; error?: string }>;
  refreshConnectedDevices: () => Promise<void>;
  createDevicePairingCode: (
    accountId: string
  ) => Promise<{ ok: boolean; pairing?: DevicePairingCodeInfo; error?: string }>;
  revokeConnectedDevice: (deviceId: string) => Promise<boolean>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [storeId, setStoreId] = useState(getInitialStoreId);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [hasAccounts, setHasAccounts] = useState(false);
  const [usingDefaultAdminPassword, setUsingDefaultAdminPassword] = useState(false);
  const [envPasscodeConfigured, setEnvPasscodeConfigured] = useState(false);
  const [currentUser, setCurrentUser] = useState<StaffAccountPublic | null>(null);
  const [currentDeviceId, setCurrentDeviceId] = useState<string>(
    () => detectDeviceMetadata().deviceId
  );
  const [authNotice, setAuthNotice] = useState('');

  const [wsConnected, setWsConnected] = useState(false);
  const [syncRevision, setSyncRevision] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState('');
  const [lastSyncedBy, setLastSyncedBy] = useState('');
  const [connectedDevices, setConnectedDevices] = useState<ConnectedDeviceInfo[]>([]);
  const [pairingCodes, setPairingCodes] = useState<DevicePairingCodeInfo[]>([]);
  const [appUrlHint, setAppUrlHint] = useState('');
  const [pendingRemoteState, setPendingRemoteState] = useState<{
    state: ErpState;
    revision: number;
  } | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const activeTabRef = useRef<NavTab>('overview');

  const refreshAuthStatus = useCallback(async () => {
    if (!storeId) {
      setHasAccounts(false);
      setNeedsBootstrap(false);
      setLoadingAuth(false);
      return;
    }
    const requestedStoreId = storeId;
    setLoadingAuth(true);
    try {
      const res = await authFetch('/api/auth/status');
      if (getStoreId() !== requestedStoreId) return;
      if (res.ok) {
        const data = (await res.json()) as {
          hasAccounts: boolean;
          needsBootstrap: boolean;
          usingDefaultAdminPassword?: boolean;
          envPasscodeConfigured?: boolean;
          syncRevision?: number;
        };
        setHasAccounts(Boolean(data.hasAccounts));
        setNeedsBootstrap(Boolean(data.needsBootstrap));
        setUsingDefaultAdminPassword(Boolean(data.usingDefaultAdminPassword));
        setEnvPasscodeConfigured(Boolean(data.envPasscodeConfigured));
        if (typeof data.syncRevision === 'number') {
          setSyncRevision(data.syncRevision);
        }
      }
    } catch {
      // keep existing state on transient offline
    } finally {
      if (getStoreId() === requestedStoreId) setLoadingAuth(false);
    }
  }, [storeId]);

  useEffect(() => {
    void refreshAuthStatus();
  }, [storeId, refreshAuthStatus]);

  const selectStore = useCallback((value: string): boolean => {
    if (!value.trim()) {
      clearStoreId();
      setStoreId('');
    } else {
      const normalized = normalizeStoreId(value);
      if (!normalized || !saveStoreId(normalized)) return false;
      setStoreId(normalized);
    }

    setMemoryAuthToken('');
    setCurrentUser(null);
    setWsConnected(false);
    setHasAccounts(false);
    setNeedsBootstrap(false);
    setUsingDefaultAdminPassword(false);
    setEnvPasscodeConfigured(false);
    setPendingRemoteState(null);
    setSyncRevision(0);
    setLastSyncedAt('');
    setLastSyncedBy('');
    setConnectedDevices([]);
    setPairingCodes([]);
    setAppUrlHint('');
    setAuthNotice('');
    return true;
  }, []);

  const refreshConnectedDevices = useCallback(async () => {
    if (!getMemoryAuthToken()) return;
    try {
      const res = await authFetch('/api/devices/list');
      if (!res.ok) return;
      const data = (await res.json()) as {
        ok?: boolean;
        currentDeviceId?: string;
        devices?: ConnectedDeviceInfo[];
        pairingCodes?: DevicePairingCodeInfo[];
        appUrl?: string;
        syncRevision?: number;
        lastSyncedAt?: string;
        lastSyncedBy?: string;
      };
      if (data.ok) {
        if (data.currentDeviceId) setCurrentDeviceId(data.currentDeviceId);
        if (Array.isArray(data.devices)) setConnectedDevices(data.devices);
        if (Array.isArray(data.pairingCodes)) setPairingCodes(data.pairingCodes);
        if (typeof data.appUrl === 'string') setAppUrlHint(data.appUrl);
        if (typeof data.syncRevision === 'number') setSyncRevision(data.syncRevision);
        if (typeof data.lastSyncedAt === 'string') setLastSyncedAt(data.lastSyncedAt);
        if (typeof data.lastSyncedBy === 'string') setLastSyncedBy(data.lastSyncedBy);
      }
    } catch {
      // ignore offline
    }
  }, []);

  // WebSocket Multi-Device Live Sync Connection
  useEffect(() => {
    const token = getMemoryAuthToken();
    if (!storeId || !currentUser || !token) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      setWsConnected(false);
      return;
    }

    let disposed = false;

    const connectWs = () => {
      if (disposed || !getMemoryAuthToken()) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws/sync?storeId=${encodeURIComponent(storeId)}`;
      const socket = new WebSocket(wsUrl);
      wsRef.current = socket;

      socket.onopen = () => {
        const meta = detectDeviceMetadata();
        socket.send(
          JSON.stringify({
            type: 'auth',
            token: getMemoryAuthToken(),
            deviceId: meta.deviceId,
            deviceName: meta.deviceName,
            deviceType: meta.deviceType,
            activeTab: activeTabRef.current,
          })
        );
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            deviceId?: string;
            revision?: number;
            updatedAt?: string;
            updatedBy?: string;
            sourceDeviceId?: string;
            state?: ErpState | null;
            devices?: ConnectedDeviceInfo[];
            account?: StaffAccountPublic;
            reason?: string;
          };

          if (msg.type === 'auth:ok') {
            setWsConnected(true);
            if (msg.deviceId) setCurrentDeviceId(msg.deviceId);
            if (typeof msg.revision === 'number') setSyncRevision(msg.revision);
            if (msg.updatedAt) setLastSyncedAt(msg.updatedAt);
            if (msg.updatedBy) setLastSyncedBy(msg.updatedBy);
            if (Array.isArray(msg.devices)) setConnectedDevices(msg.devices);
            if (msg.state && typeof msg.revision === 'number' && msg.revision > 0) {
              setPendingRemoteState({ state: msg.state, revision: msg.revision });
            }
            void refreshConnectedDevices();
          } else if (msg.type === 'sync:state') {
            if (typeof msg.revision === 'number') setSyncRevision(msg.revision);
            if (msg.updatedAt) setLastSyncedAt(msg.updatedAt);
            if (msg.updatedBy) setLastSyncedBy(msg.updatedBy);
            if (msg.state && typeof msg.revision === 'number') {
              setPendingRemoteState({ state: msg.state, revision: msg.revision });
            }
          } else if (msg.type === 'sync:ack') {
            if (typeof msg.revision === 'number') setSyncRevision(msg.revision);
            if (msg.updatedAt) setLastSyncedAt(msg.updatedAt);
          } else if (msg.type === 'devices:update' && Array.isArray(msg.devices)) {
            setConnectedDevices(msg.devices);
          } else if (msg.type === 'account:updated' && msg.account) {
            setCurrentUser(msg.account);
          } else if (msg.type === 'session:revoked') {
            setMemoryAuthToken('');
            setCurrentUser(null);
            setWsConnected(false);
            setAuthNotice(msg.reason || 'Phiên thiết bị đã bị ngắt kết nối');
          }
        } catch {
          // ignore malformed payload
        }
      };

      socket.onclose = (ev) => {
        setWsConnected(false);
        wsRef.current = null;
        if (ev.code === 4001) {
          setMemoryAuthToken('');
          setCurrentUser(null);
          return;
        }
        if (!disposed && getMemoryAuthToken()) {
          reconnectTimerRef.current = window.setTimeout(connectWs, 2500);
        }
      };

      socket.onerror = () => {
        // handled via onclose reconnect
      };
    };

    connectWs();

    const heartbeat = window.setInterval(() => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'ping' }));
      }
    }, 25_000);

    return () => {
      disposed = true;
      window.clearInterval(heartbeat);
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsConnected(false);
    };
  }, [storeId, currentUser?.id, refreshConnectedDevices]);

  const acknowledgeRemoteState = useCallback((revision: number) => {
    setPendingRemoteState((curr) => (curr && curr.revision <= revision ? null : curr));
  }, []);

  const pushErpStateToSync = useCallback(
    async (state: ErpState): Promise<boolean> => {
      const token = getMemoryAuthToken();
      if (!token) return false;

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'sync:push',
            state,
          })
        );
        return true;
      }

      try {
        const res = await authFetch('/api/sync/push', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ state, deviceId: currentDeviceId }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          revision?: number;
          updatedAt?: string;
          updatedBy?: string;
        };
        if (res.ok && data.ok) {
          if (typeof data.revision === 'number') setSyncRevision(data.revision);
          if (data.updatedAt) setLastSyncedAt(data.updatedAt);
          if (data.updatedBy) setLastSyncedBy(data.updatedBy);
          return true;
        }
        return false;
      } catch {
        return false;
      }
    },
    [currentDeviceId]
  );

  const pullErpStateFromServer = useCallback(async (): Promise<ErpState | null> => {
    if (!getMemoryAuthToken()) return null;
    try {
      const res = await authFetch('/api/sync/state');
      if (!res.ok) return null;
      const data = (await res.json()) as {
        ok?: boolean;
        revision?: number;
        updatedAt?: string;
        updatedBy?: string;
        state?: ErpState | null;
      };
      if (data.ok) {
        if (typeof data.revision === 'number') setSyncRevision(data.revision);
        if (data.updatedAt) setLastSyncedAt(data.updatedAt);
        if (data.updatedBy) setLastSyncedBy(data.updatedBy);
        if (data.state && typeof data.revision === 'number') {
          setPendingRemoteState({ state: data.state, revision: data.revision });
          return data.state;
        }
      }
    } catch {
      // ignore offline
    }
    return null;
  }, []);

  const updatePresenceTab = useCallback((tab: NavTab) => {
    activeTabRef.current = tab;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'presence:tab', activeTab: tab }));
    }
  }, []);

  const handleAuthSuccessResponse = (data: {
    token?: string;
    deviceId?: string;
    account?: StaffAccountPublic;
    syncRevision?: number;
    syncState?: ErpState | null;
  }) => {
    if (data.token) {
      setMemoryAuthToken(data.token);
    }
    if (data.deviceId) {
      setCurrentDeviceId(data.deviceId);
    }
    if (data.account) {
      setCurrentUser(data.account);
      setHasAccounts(true);
      setNeedsBootstrap(false);
      setAuthNotice('');
    }
    if (typeof data.syncRevision === 'number') {
      setSyncRevision(data.syncRevision);
    }
    if (data.syncState && typeof data.syncRevision === 'number' && data.syncRevision > 0) {
      setPendingRemoteState({ state: data.syncState, revision: data.syncRevision });
    }
  };

  const bootstrapAdmin = useCallback(
    async (payload: {
      staffName: string;
      username: string;
      password: string;
      deviceName?: string;
    }) => {
      try {
        if (payload.deviceName) savePreferredDeviceName(payload.deviceName);
        const meta = detectDeviceMetadata();
        const res = await authFetch('/api/auth/bootstrap', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            staffName: payload.staffName,
            username: payload.username,
            password: payload.password,
            deviceId: meta.deviceId,
            deviceName: payload.deviceName?.trim() || meta.deviceName,
            deviceType: meta.deviceType,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          token?: string;
          deviceId?: string;
          account?: StaffAccountPublic;
          syncRevision?: number;
          syncState?: ErpState | null;
        };
        if (!res.ok || !data.ok) {
          return { ok: false, error: data.error || 'Không thể khởi tạo tài khoản quản trị' };
        }
        handleAuthSuccessResponse(data);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Lỗi kết nối tới máy chủ' };
      }
    },
    []
  );

  const loginWithCredentials = useCallback(
    async (payload: { username: string; password: string; deviceName?: string }) => {
      try {
        if (payload.deviceName) savePreferredDeviceName(payload.deviceName);
        const meta = detectDeviceMetadata();
        const res = await authFetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: payload.username,
            password: payload.password,
            deviceId: meta.deviceId,
            deviceName: payload.deviceName?.trim() || meta.deviceName,
            deviceType: meta.deviceType,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          token?: string;
          deviceId?: string;
          account?: StaffAccountPublic;
          syncRevision?: number;
          syncState?: ErpState | null;
        };
        if (!res.ok || !data.ok) {
          return { ok: false, error: data.error || 'Đăng nhập thất bại' };
        }
        handleAuthSuccessResponse(data);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Không kết nối được tới máy chủ' };
      }
    },
    []
  );

  const loginWithPairingCode = useCallback(
    async (payload: { code: string; deviceName?: string }) => {
      try {
        if (payload.deviceName) savePreferredDeviceName(payload.deviceName);
        const meta = detectDeviceMetadata();
        const res = await authFetch('/api/auth/pair-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: payload.code,
            deviceId: meta.deviceId,
            deviceName: payload.deviceName?.trim() || meta.deviceName,
            deviceType: meta.deviceType,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          token?: string;
          deviceId?: string;
          account?: StaffAccountPublic;
          syncRevision?: number;
          syncState?: ErpState | null;
        };
        if (!res.ok || !data.ok) {
          return { ok: false, error: data.error || 'Mã ghép nối không hợp lệ' };
        }
        handleAuthSuccessResponse(data);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Không kết nối được tới máy chủ' };
      }
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      if (getMemoryAuthToken()) {
        await authFetch('/api/auth/logout', { method: 'POST' });
      }
    } catch {
      // ignore
    } finally {
      setMemoryAuthToken('');
      setCurrentUser(null);
      setConnectedDevices([]);
      setPairingCodes([]);
      setWsConnected(false);
    }
  }, []);

  const changeOwnPassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      try {
        const res = await authFetch('/api/auth/change-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ currentPassword, newPassword }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          account?: StaffAccountPublic;
        };
        if (!res.ok || !data.ok) {
          return { ok: false, error: data.error || 'Đổi mật khẩu thất bại' };
        }
        if (data.account) {
          setCurrentUser(data.account);
        } else {
          setCurrentUser((prev) => (prev ? { ...prev, isDefaultPassword: false } : prev));
        }
        setUsingDefaultAdminPassword(false);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Lỗi kết nối máy chủ' };
      }
    },
    []
  );

  const fetchStaffAccounts = useCallback(async (): Promise<StaffAccountPublic[]> => {
    try {
      const res = await authFetch('/api/auth/users');
      if (!res.ok) return [];
      const data = (await res.json()) as { ok?: boolean; accounts?: StaffAccountPublic[] };
      return data.ok && Array.isArray(data.accounts) ? data.accounts : [];
    } catch {
      return [];
    }
  }, []);

  const createStaffAccount = useCallback(
    async (payload: {
      staffId: string;
      staffName: string;
      role: StaffMember['role'];
      username: string;
      password: string;
      permissions: AppPermission[];
      active: boolean;
    }) => {
      try {
        const res = await authFetch('/api/auth/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          account?: StaffAccountPublic;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.account) {
          return { ok: false, error: data.error || 'Không tạo được tài khoản' };
        }
        return { ok: true, account: data.account };
      } catch {
        return { ok: false, error: 'Lỗi kết nối máy chủ' };
      }
    },
    []
  );

  const updateStaffAccount = useCallback(
    async (
      id: string,
      patch: {
        staffName?: string;
        role?: StaffMember['role'];
        permissions?: AppPermission[];
        active?: boolean;
        newPassword?: string;
      }
    ) => {
      try {
        const res = await authFetch(`/api/auth/users/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          account?: StaffAccountPublic;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.account) {
          return { ok: false, error: data.error || 'Cập nhật thất bại' };
        }
        if (currentUser?.id === data.account.id) {
          setCurrentUser(data.account);
        }
        return { ok: true, account: data.account };
      } catch {
        return { ok: false, error: 'Lỗi kết nối máy chủ' };
      }
    },
    [currentUser?.id]
  );

  const deleteStaffAccount = useCallback(async (id: string) => {
    try {
      const res = await authFetch(`/api/auth/users/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        return { ok: false, error: data.error || 'Không thể xoá tài khoản' };
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Lỗi kết nối máy chủ' };
    }
  }, []);

  const createDevicePairingCode = useCallback(
    async (accountId: string) => {
      try {
        const res = await authFetch('/api/devices/pairing-code', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accountId }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          pairing?: DevicePairingCodeInfo;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.pairing) {
          return { ok: false, error: data.error || 'Không tạo được mã ghép nối' };
        }
        await refreshConnectedDevices();
        return { ok: true, pairing: data.pairing };
      } catch {
        return { ok: false, error: 'Lỗi kết nối máy chủ' };
      }
    },
    [refreshConnectedDevices]
  );

  const revokeConnectedDevice = useCallback(
    async (deviceId: string): Promise<boolean> => {
      try {
        const res = await authFetch('/api/devices/revoke', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ deviceId }),
        });
        if (res.ok) {
          if (deviceId === currentDeviceId) {
            setMemoryAuthToken('');
            setCurrentUser(null);
          } else {
            await refreshConnectedDevices();
          }
          return true;
        }
        return false;
      } catch {
        return false;
      }
    },
    [currentDeviceId, refreshConnectedDevices]
  );

  return (
    <AuthContext.Provider
      value={{
        storeId,
        selectStore,
        loadingAuth,
        needsBootstrap,
        hasAccounts,
        usingDefaultAdminPassword,
        envPasscodeConfigured,
        currentUser,
        currentDeviceId,
        authNotice,
        wsConnected,
        syncRevision,
        lastSyncedAt,
        lastSyncedBy,
        connectedDevices,
        pairingCodes,
        appUrlHint,
        pendingRemoteState,
        acknowledgeRemoteState,
        pushErpStateToSync,
        pullErpStateFromServer,
        updatePresenceTab,
        refreshAuthStatus,
        bootstrapAdmin,
        loginWithCredentials,
        loginWithPairingCode,
        logout,
        changeOwnPassword,
        fetchStaffAccounts,
        createStaffAccount,
        updateStaffAccount,
        deleteStaffAccount,
        refreshConnectedDevices,
        createDevicePairingCode,
        revokeConnectedDevice,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuthStore(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuthStore must be used inside AuthProvider');
  return ctx;
}
