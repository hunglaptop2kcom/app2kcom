import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, RefreshCw, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';

interface GitHubRelease {
  tag_name: string;
  html_url: string;
  name?: string;
}

type ReleaseCheckState =
  | { status: 'checking' | 'current' | 'error' }
  | { status: 'available'; release: GitHubRelease };

const RELEASES_API = 'https://api.github.com/repos/hunglaptop2kcom/app2kcom/releases/latest';
const RELEASE_CHECK_INTERVAL = 6 * 60 * 60 * 1000;
const RELEASE_CHECK_STORAGE_KEY = '2kcom-last-github-release-check';

function compareVersions(left: string, right: string): number {
  const parse = (value: string) => {
    const match = value.trim().replace(/^v/i, '').match(/^(\d+)\.(\d+)\.(\d+)/);
    return match ? match.slice(1).map(Number) : null;
  };
  const leftParts = parse(left);
  const rightParts = parse(right);
  if (!leftParts || !rightParts) return 0;
  for (let index = 0; index < 3; index += 1) {
    if (leftParts[index] !== rightParts[index]) {
      return leftParts[index] > rightParts[index] ? 1 : -1;
    }
  }
  return 0;
}

export const UpdateCenter: React.FC = () => {
  const electronApp = typeof window !== 'undefined' ? window.electronApp : undefined;
  const isElectron = Boolean(electronApp?.isElectron);
  const [panelOpen, setPanelOpen] = useState(false);
  const [releaseState, setReleaseState] = useState<ReleaseCheckState>({
    status: 'checking',
  });
  const [electronStatus, setElectronStatus] = useState<ElectronUpdateStatus | null>(null);
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({ immediate: !isElectron });

  const checkGitHubRelease = useCallback(async (manual = false) => {
    setReleaseState({ status: 'checking' });
    try {
      const lastCheck = Number(localStorage.getItem(RELEASE_CHECK_STORAGE_KEY) || 0);
      if (!manual && Date.now() - lastCheck < RELEASE_CHECK_INTERVAL) {
        setReleaseState({ status: 'current' });
        return;
      }
      const response = await fetch(RELEASES_API, {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store',
      });
      if (!response.ok) {
        throw new Error(`GitHub trả về lỗi ${response.status}`);
      }
      const release = (await response.json()) as GitHubRelease;
      if (!release.tag_name || !release.html_url) {
        throw new Error('Dữ liệu bản phát hành từ GitHub không hợp lệ.');
      }
      localStorage.setItem(RELEASE_CHECK_STORAGE_KEY, String(Date.now()));
      if (compareVersions(release.tag_name, __APP_VERSION__) > 0) {
        setReleaseState({ status: 'available', release });
        setPanelOpen(true);
      } else {
        setReleaseState({ status: 'current' });
      }
    } catch {
      setReleaseState({ status: 'error' });
    }
  }, []);

  useEffect(() => {
    if (isElectron) return;
    void checkGitHubRelease();
    const intervalId = window.setInterval(
      () => void checkGitHubRelease(),
      RELEASE_CHECK_INTERVAL
    );
    return () => window.clearInterval(intervalId);
  }, [checkGitHubRelease, isElectron]);

  useEffect(() => {
    if (isElectron || !('serviceWorker' in navigator)) return;
    const checkWebBuild = async () => {
      try {
        const registration = await navigator.serviceWorker.ready;
        await registration.update();
      } catch {
        // The GitHub release check still works if service-worker updates are unavailable.
      }
    };
    void checkWebBuild();
    const intervalId = window.setInterval(() => void checkWebBuild(), 60 * 60 * 1000);
    return () => window.clearInterval(intervalId);
  }, [isElectron]);

  useEffect(() => {
    if (!electronApp) return;
    let active = true;
    const unsubscribe = electronApp.onUpdateStatus(setElectronStatus);
    void electronApp.getUpdateStatus().then((status) => {
      if (active) setElectronStatus(status);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [electronApp]);

  useEffect(() => {
    if (needRefresh) setPanelOpen(true);
  }, [needRefresh]);

  const checkUpdatesNow = async () => {
    if (electronApp) {
      const status = await electronApp.checkForUpdates();
      setElectronStatus(status);
      return;
    }
    await checkGitHubRelease(true);
    try {
      const registration = await navigator.serviceWorker?.getRegistration();
      await registration?.update();
    } catch {
      // GitHub release status remains available even if the PWA update check fails.
    }
  };

  const electronMessage = (() => {
    if (!electronStatus) return 'Đang lấy trạng thái cập nhật...';
    switch (electronStatus.state) {
      case 'checking':
        return 'Đang kiểm tra GitHub Releases...';
      case 'up-to-date':
        return `Bạn đang dùng bản mới nhất (${electronStatus.currentVersion}).`;
      case 'available':
        return `Đã có bản ${electronStatus.version}; đang tải xuống tự động.`;
      case 'downloading':
        return `Đang tải bản ${electronStatus.version || ''}: ${electronStatus.percent || 0}%.`;
      case 'downloaded':
        return `Bản ${electronStatus.version} đã tải xong, sẵn sàng cài đặt.`;
      case 'unsupported':
        return 'Tự cập nhật chỉ hoạt động trong bản Electron đã cài đặt.';
      case 'error':
        return electronStatus.message || 'Không kiểm tra được cập nhật.';
      default:
        return `Phiên bản hiện tại: ${electronStatus.currentVersion}.`;
    }
  })();

  const showAttention =
    needRefresh ||
    releaseState.status === 'available' ||
    electronStatus?.state === 'available' ||
    electronStatus?.state === 'downloading' ||
    electronStatus?.state === 'downloaded';

  return (
    <div className="fixed bottom-4 left-4 z-[80] no-print">
      {panelOpen && (
        <section
          aria-label="Cập nhật ứng dụng"
          className="mb-2 w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-sky-500/40 bg-slate-950/95 p-4 text-xs text-slate-200 shadow-2xl backdrop-blur"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="font-bold text-white">Cập nhật 2KCom ERP</div>
            <button
              type="button"
              onClick={() => setPanelOpen(false)}
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              aria-label="Đóng thông tin cập nhật"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {isElectron ? (
            <p className="leading-relaxed">{electronMessage}</p>
          ) : (
            <div className="space-y-2 leading-relaxed">
              <p>
                Phiên bản web hiện tại: <strong>{__APP_VERSION__}</strong>
                {releaseState.status === 'checking' && ' · Đang kiểm tra GitHub...'}
                {releaseState.status === 'current' && ' · Đã cập nhật'}
                {releaseState.status === 'error' && ' · Chưa thể kiểm tra GitHub'}
              </p>
              {releaseState.status === 'available' && (
                <a
                  href={releaseState.release.html_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-sky-300 hover:underline"
                >
                  <Download className="h-3.5 w-3.5" />
                  Có bản {releaseState.release.tag_name} trên GitHub
                </a>
              )}
              {needRefresh && (
                <p className="text-emerald-300">
                  Bản web mới đã tải xuống và sẵn sàng áp dụng.
                </p>
              )}
            </div>
          )}

          <div className="mt-3 flex flex-wrap gap-2">
            {isElectron && electronStatus?.state === 'downloaded' ? (
              <button
                type="button"
                onClick={() => void electronApp?.installUpdate()}
                className="rounded-lg bg-emerald-500 px-3 py-2 font-semibold text-slate-950 hover:bg-emerald-400"
              >
                Khởi động lại &amp; cài đặt
              </button>
            ) : null}
            {!isElectron && needRefresh ? (
              <button
                type="button"
                onClick={() => void updateServiceWorker(true)}
                className="rounded-lg bg-emerald-500 px-3 py-2 font-semibold text-slate-950 hover:bg-emerald-400"
              >
                Tải &amp; làm mới web
              </button>
            ) : null}
            {releaseState.status === 'available' && !isElectron ? (
              <a
                href={releaseState.release.html_url}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border border-sky-500/40 px-3 py-2 font-semibold text-sky-300 hover:bg-sky-500/10"
              >
                Xem Release
              </a>
            ) : null}
            <button
              type="button"
              onClick={() => void checkUpdatesNow()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-3 py-2 font-semibold text-slate-300 hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Kiểm tra ngay
            </button>
          </div>
        </section>
      )}

      <button
        type="button"
        onClick={() => setPanelOpen((open) => !open)}
        className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold shadow-lg backdrop-blur ${
          showAttention
            ? 'border-sky-400/60 bg-sky-950/95 text-sky-100'
            : 'border-slate-700 bg-slate-950/90 text-slate-300 hover:text-white'
        }`}
        aria-label="Kiểm tra cập nhật ứng dụng"
      >
        {showAttention ? (
          <Download className="h-4 w-4" />
        ) : (
          <CheckCircle2 className="h-4 w-4" />
        )}
        {isElectron ? 'Cập nhật ứng dụng' : 'Cập nhật web'}
        {electronStatus?.state === 'error' && isElectron && (
          <AlertCircle className="h-3.5 w-3.5 text-amber-300" />
        )}
      </button>
    </div>
  );
};
