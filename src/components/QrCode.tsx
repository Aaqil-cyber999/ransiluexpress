import { useMemo } from 'react';
import { createQrMatrix } from '../lib/qr';

interface QrCodeProps {
  value: string;
  size?: number;
  className?: string;
}

export function QrCode({ value, size = 120, className }: QrCodeProps) {
  const { total, path } = useMemo(() => {
    const matrix = createQrMatrix(value);
    const quiet = 2;
    const totalModules = matrix.size + quiet * 2;
    let d = '';
    for (let row = 0; row < matrix.size; row++) {
      for (let col = 0; col < matrix.size; col++) {
        if (matrix.data[row * matrix.size + col]) {
          d += `M${col + quiet} ${row + quiet}h1v1h-1z`;
        }
      }
    }
    return { total: totalModules, path: d };
  }, [value]);

  return (
    <svg
      viewBox={`0 0 ${total} ${total}`}
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label="Ticket QR code"
      shapeRendering="crispEdges"
      style={{ printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }}
    >
      <rect width={total} height={total} fill="#ffffff" />
      <path d={path} fill="#0F172A" />
    </svg>
  );
}
