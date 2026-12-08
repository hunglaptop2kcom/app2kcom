export function isSafeHttpUrl(raw?: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function sanitizeMapUrl(rawUrl?: string, fallbackAddress?: string): string | undefined {
  const trimmedUrl = (rawUrl || '').trim();
  if (trimmedUrl) {
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmedUrl)) {
      try {
        const parsed = new URL(trimmedUrl);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          return parsed.toString();
        }
        return undefined;
      } catch {
        return undefined;
      }
    }
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(trimmedUrl)}`;
  }

  const trimmedAddr = (fallbackAddress || '').trim();
  if (trimmedAddr) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(trimmedAddr)}`;
  }
  return undefined;
}
