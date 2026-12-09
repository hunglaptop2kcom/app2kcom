import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { QrCode } from 'lucide-react';
import { isSafeHttpUrl } from '../../utils/urlSafety';
import { Modal } from './Modal';

interface DeviceImageGalleryProps {
  images: string[];
  altPrefix: string;
}

export const DeviceImageGallery: React.FC<DeviceImageGalleryProps> = ({
  images,
  altPrefix,
}) => {
  const [qrImageUrl, setQrImageUrl] = useState('');
  const [selectedImageUrl, setSelectedImageUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedImageUrl) {
      setQrImageUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(selectedImageUrl, {
      width: 280,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrImageUrl(url);
      })
      .catch(() => {
        if (active) setQrImageUrl('');
      });
    return () => {
      active = false;
    };
  }, [selectedImageUrl]);

  return (
    <>
      <div className="mt-2 flex flex-wrap gap-2">
        {images.map((image, index) => (
          <div
            key={`${altPrefix}-${index}`}
            className="w-16 overflow-hidden rounded-lg border border-slate-700"
          >
            <a href={image} target="_blank" rel="noopener noreferrer">
              <img
                src={image}
                alt={`${altPrefix} ${index + 1}`}
                className="h-16 w-16 object-cover"
              />
            </a>
            {isSafeHttpUrl(image) && (
              <button
                type="button"
                onClick={() => setSelectedImageUrl(image)}
                className="flex w-full items-center justify-center gap-1 bg-slate-900 px-1 py-1 text-[9px] font-semibold text-sky-300 hover:bg-slate-800"
              >
                <QrCode className="h-3 w-3" />
                QR ảnh
              </button>
            )}
          </div>
        ))}
      </div>
      <Modal
        open={Boolean(selectedImageUrl)}
        onClose={() => setSelectedImageUrl(null)}
        title="Mã QR xem ảnh thiết bị"
        subtitle="Bất kỳ ai quét mã đều có thể xem ảnh này."
        maxWidth="sm"
      >
        {selectedImageUrl && (
          <div className="flex flex-col items-center gap-3 text-center text-xs">
            {qrImageUrl ? (
              <img
                src={qrImageUrl}
                alt="Mã QR xem ảnh thiết bị"
                className="h-64 w-64 rounded-lg border border-slate-200 bg-white p-2"
              />
            ) : (
              <div className="flex h-64 w-64 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400">
                <QrCode className="h-8 w-8 animate-pulse" />
              </div>
            )}
            <a
              href={selectedImageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sky-400 hover:underline"
            >
              Mở ảnh
            </a>
          </div>
        )}
      </Modal>
    </>
  );
};
