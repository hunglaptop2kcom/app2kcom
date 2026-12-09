interface AppsScriptDriveConfig {
  url?: string;
  apiKey?: string;
}

interface AppsScriptRequestResult {
  ok: boolean;
  error?: string;
  file?: {
    id: string;
    name: string;
    modifiedTime: string;
    viewUrl?: string;
    imageUrl?: string;
  };
}

function getConfiguredEndpoint(config: AppsScriptDriveConfig): {
  url: string;
  apiKey: string;
} {
  const url = config.url?.trim() || '';
  const apiKey = config.apiKey?.trim() || '';
  if (!url || !apiKey) {
    throw new Error('Cần lưu URL Web App và mã API của Google Apps Script trước.');
  }
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec(?:\?.*)?$/.test(url)) {
    throw new Error('URL Apps Script không hợp lệ. Hãy dùng URL Web App kết thúc bằng /exec.');
  }
  return { url, apiKey };
}

function requestAppsScriptResult(
  url: string,
  requestId: string
): Promise<AppsScriptRequestResult> {
  return new Promise((resolve, reject) => {
    const callbackName = `__2kcomDrive_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const script = document.createElement('script');
    const timeoutId = window.setTimeout(() => {
      cleanup();
      reject(new Error('Hết thời gian chờ Google Apps Script phản hồi.'));
    }, 30000);

    const cleanup = () => {
      window.clearTimeout(timeoutId);
      Reflect.deleteProperty(window, callbackName);
      script.remove();
    };

    Reflect.set(window, callbackName, (result: AppsScriptRequestResult) => {
      cleanup();
      if (!result?.ok) {
        reject(new Error(result?.error || 'Google Apps Script xử lý yêu cầu thất bại.'));
        return;
      }
      resolve(result);
    });

    script.onerror = () => {
      cleanup();
      reject(new Error('Không thể kết nối Google Apps Script. Kiểm tra URL và quyền triển khai.'));
    };
    script.src = `${url}?action=result&requestId=${encodeURIComponent(
      requestId
    )}&callback=${encodeURIComponent(callbackName)}`;
    document.head.appendChild(script);
  });
}

async function sendAppsScriptRequest(
  config: AppsScriptDriveConfig,
  payload: Record<string, string>
): Promise<AppsScriptRequestResult> {
  const { url, apiKey } = getConfiguredEndpoint(config);
  const requestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  await fetch(url, {
    method: 'POST',
    mode: 'no-cors',
    headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
    body: JSON.stringify({ ...payload, apiKey, requestId }),
  });
  return requestAppsScriptResult(url, requestId);
}

export async function uploadAppsScriptBackup(
  config: AppsScriptDriveConfig,
  name: string,
  content: string
): Promise<NonNullable<AppsScriptRequestResult['file']>> {
  const result = await sendAppsScriptRequest(config, {
    action: 'backup',
    name,
    content,
  });
  if (!result.file) {
    throw new Error('Google Apps Script không trả về thông tin tệp sao lưu.');
  }
  return result.file;
}

export async function uploadAppsScriptImage(
  config: AppsScriptDriveConfig,
  imageDataUrl: string
): Promise<NonNullable<AppsScriptRequestResult['file']>> {
  const [metadata, base64] = imageDataUrl.split(',', 2);
  const mimeType = metadata.match(/^data:([^;]+)/)?.[1];
  if (!mimeType || !base64) {
    throw new Error('Dữ liệu ảnh không hợp lệ để tải lên Google Drive.');
  }
  const result = await sendAppsScriptRequest(config, {
    action: 'image',
    mimeType,
    base64,
  });
  if (!result.file?.imageUrl) {
    throw new Error('Google Apps Script không trả về liên kết ảnh.');
  }
  return result.file;
}

export async function uploadDeviceImagesToDrive(
  images: string[],
  config: AppsScriptDriveConfig
): Promise<string[]> {
  if (!hasAppsScriptDriveConfig(config)) return images;
  return Promise.all(
    images.map(async (image) => {
      if (!image.startsWith('data:image/')) return image;
      const uploaded = await uploadAppsScriptImage(config, image);
      return uploaded.imageUrl || image;
    })
  );
}

export function hasAppsScriptDriveConfig(config: AppsScriptDriveConfig): boolean {
  return Boolean(config.url?.trim() || config.apiKey?.trim());
}
