import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import { auth, googleProvider, WORKSPACE_SCOPES } from '../lib/firebase';

export const DRIVE_SCOPES = WORKSPACE_SCOPES;

let isSigningIn = false;
// Keep OAuth access token strictly in memory (never in localStorage/sessionStorage)
let cachedAccessToken: string | null = null;

export interface DriveBackupFile {
  id: string;
  name: string;
  modifiedTime: string;
  size?: string;
  webViewLink?: string;
}

export function initDriveAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (user: User | null) => void
): () => void {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.(user);
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.(null);
    }
  });
}

export async function googleDriveSignIn(): Promise<{
  user: User;
  accessToken: string;
} | null> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Không lấy được quyền truy cập Google Workspace');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export const googleWorkspaceSignIn = googleDriveSignIn;

export function getDriveAccessToken(): string | null {
  return cachedAccessToken;
}

export const getWorkspaceAccessToken = getDriveAccessToken;

export function getCurrentDriveUser(): User | null {
  return auth.currentUser;
}

export async function driveLogout(): Promise<void> {
  cachedAccessToken = null;
  await auth.signOut();
}

export async function listDriveBackups(accessToken: string): Promise<DriveBackupFile[]> {
  const q = encodeURIComponent(
    "name contains '2kcom-backup-' and mimeType = 'application/json' and trashed = false"
  );
  const fields = encodeURIComponent('files(id,name,modifiedTime,size,webViewLink)');
  const orderBy = encodeURIComponent('modifiedTime desc');
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&orderBy=${orderBy}&pageSize=25`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google Drive trả về lỗi (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as { files?: DriveBackupFile[] };
  return data.files || [];
}

export async function listDriveSpreadsheets(
  accessToken: string
): Promise<DriveBackupFile[]> {
  const q = encodeURIComponent(
    "mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false"
  );
  const fields = encodeURIComponent('files(id,name,modifiedTime,webViewLink)');
  const orderBy = encodeURIComponent('modifiedTime desc');
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&orderBy=${orderBy}&pageSize=25`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Không tải được danh sách Google Sheets (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as { files?: DriveBackupFile[] };
  return data.files || [];
}

function buildMultipartBody(
  metadata: Record<string, string>,
  jsonContent: string,
  boundary: string
): string {
  return [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    jsonContent,
    `--${boundary}--`,
  ].join('\r\n');
}

export async function uploadNewDriveBackup(
  accessToken: string,
  filename: string,
  jsonContent: string
): Promise<DriveBackupFile> {
  const boundary = `2kcom_boundary_${Date.now()}`;
  const body = buildMultipartBody(
    { name: filename, mimeType: 'application/json' },
    jsonContent,
    boundary
  );

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,size,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Tải lên Google Drive thất bại (${res.status}): ${errText}`);
  }
  return (await res.json()) as DriveBackupFile;
}

export async function overwriteDriveBackup(
  accessToken: string,
  fileId: string,
  filename: string,
  jsonContent: string
): Promise<DriveBackupFile> {
  const boundary = `2kcom_boundary_${Date.now()}`;
  const body = buildMultipartBody(
    { name: filename, mimeType: 'application/json' },
    jsonContent,
    boundary
  );

  const res = await fetch(
    `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
      fileId
    )}?uploadType=multipart&fields=id,name,modifiedTime,size,webViewLink`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Cập nhật tệp Google Drive thất bại (${res.status}): ${errText}`);
  }
  return (await res.json()) as DriveBackupFile;
}

export async function downloadDriveBackup(
  accessToken: string,
  fileId: string
): Promise<string> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new Error(`Không thể tải tệp từ Google Drive (${res.status})`);
  }
  return await res.text();
}

export async function deleteDriveBackup(
  accessToken: string,
  fileId: string
): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new Error(`Không thể xoá tệp trên Google Drive (${res.status})`);
  }
}
