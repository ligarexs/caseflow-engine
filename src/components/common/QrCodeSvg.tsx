import React, { useMemo } from 'react';
import QRCode from 'qrcode';

export interface QrCodeSvgProps {
  value: string;
  size?: number;
  label?: string;
}

export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({ value, size = 168, label }) => {
  const matrix = useMemo(() => {
    const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    const rects: Array<{ x: number; y: number }> = [];
    for (let row = 0; row < count; row += 1) {
      for (let col = 0; col < count; col += 1) {
        if (qr.modules.get(row, col)) {
          rects.push({ x: col, y: row });
        }
      }
    }
    return { count, rects };
  }, [value]);

  const margin = 3;
  const total = matrix.count + margin * 2;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${total} ${total}`}
      role="img"
      aria-label={label ?? `QR-код: ${value}`}
      style={{
        background: '#ffffff',
        borderRadius: 'var(--radius-sm)',
        border: '1px solid var(--border-subtle)',
        display: 'block'
      }}
    >
      <rect width={total} height={total} fill="#ffffff" />
      {matrix.rects.map((pt) => (
        <rect
          key={`${pt.x}-${pt.y}`}
          x={pt.x + margin}
          y={pt.y + margin}
          width={1}
          height={1}
          fill="#181411"
        />
      ))}
    </svg>
  );
};
