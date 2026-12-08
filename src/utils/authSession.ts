// Session Bearer token kept strictly in JS/React memory (never persisted in localStorage/sessionStorage)
let memoryAuthToken = '';

const DEVICE_ID_KEY = '2kcom_device_id_v1';
const DEVICE_NAME_KEY = '2kcom_device_name_v1';

export function getMemoryAuthToken(): string {
  return memoryAuthToken;
}

export function setMemoryAuthToken(token: string): void {
  memoryAuthToken = token;
}

export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'dev_server';
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing && /^[A-Za-z0-9_-]{6,64}$/.test(existing)) {
      return existing;
    }
    const generated = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(DEVICE_ID_KEY, generated);
    return generated;
  } catch {
    return `dev_${Date.now().toString(36)}`;
  }
}

export function detectDeviceMetadata(): {
  deviceId: string;
  deviceName: string;
  deviceType: 'desktop' | 'mobile' | 'tablet';
} {
  const deviceId = getOrCreateDeviceId();
  if (typeof navigator === 'undefined') {
    return { deviceId, deviceName: 'Thiết bị 2KCom', deviceType: 'desktop' };
  }

  let savedName = '';
  try {
    savedName = localStorage.getItem(DEVICE_NAME_KEY) || '';
  } catch {
    savedName = '';
  }

  const ua = navigator.userAgent || '';
  let deviceType: 'desktop' | 'mobile' | 'tablet' = 'desktop';
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua)) {
    deviceType = 'tablet';
  } else if (/Mobile|Android|iPhone|iPod/i.test(ua)) {
    deviceType = 'mobile';
  }

  let defaultName = 'Máy tính';
  if (/iPhone/i.test(ua)) defaultName = 'iPhone';
  else if (/iPad/i.test(ua)) defaultName = 'iPad';
  else if (/Android/i.test(ua)) defaultName = deviceType === 'tablet' ? 'Android Tablet' : 'Điện thoại Android';
  else if (/Macintosh|Mac OS/i.test(ua)) defaultName = 'MacBook / iMac';
  else if (/Windows/i.test(ua)) defaultName = 'PC / Laptop Windows';

  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /Chrome\//i.test(ua)
    ? 'Chrome'
    : /Safari\//i.test(ua)
    ? 'Safari'
    : /Firefox\//i.test(ua)
    ? 'Firefox'
    : 'Web';

  return {
    deviceId,
    deviceName: savedName.trim() || `${defaultName} (${browser})`,
    deviceType,
  };
}

export function savePreferredDeviceName(name: string): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = name.trim().slice(0, 64);
    if (clean) {
      localStorage.setItem(DEVICE_NAME_KEY, clean);
    }
  } catch {
    // ignore storage errors
  }
}

export async function authFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers || {});
  if (memoryAuthToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${memoryAuthToken}`);
  }
  return fetch(input, { ...init, headers });
}
