import type maplibregl from 'maplibre-gl';

function drawAreaShield(borderColor: string, accentGlow: string): ImageData {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const cx = size / 2;
  const cy = size / 2;
  const r = 24;

  // Soft outer drop shadow
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;

  // Rotated diamond shield
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r, cy);
  ctx.closePath();

  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.restore();

  // Outer border
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r, cy);
  ctx.closePath();
  ctx.lineWidth = 4;
  ctx.strokeStyle = borderColor;
  ctx.stroke();

  // Thin crisp inner highlight
  const rIn = r - 4;
  ctx.beginPath();
  ctx.moveTo(cx, cy - rIn);
  ctx.lineTo(cx + rIn, cy);
  ctx.lineTo(cx, cy + rIn);
  ctx.lineTo(cx - rIn, cy);
  ctx.closePath();
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = accentGlow;
  ctx.stroke();

  // Crisp white mountain peak silhouette inside
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.moveTo(cx - 12, cy + 8);
  ctx.lineTo(cx - 3, cy - 9);
  ctx.lineTo(cx + 3, cy + 1);
  ctx.lineTo(cx + 7, cy - 5);
  ctx.lineTo(cx + 13, cy + 8);
  ctx.closePath();
  ctx.fill();

  return ctx.getImageData(0, 0, size, size);
}

function drawParkingBadge(): ImageData {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const pad = 10;
  const w = size - pad * 2;
  const rad = 11;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;

  ctx.beginPath();
  ctx.roundRect(pad, pad, w, w, rad);
  ctx.fillStyle = '#0284c7';
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.roundRect(pad, pad, w, w, rad);
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#e0f2fe';
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('P', size / 2, size / 2 + 2);

  return ctx.getImageData(0, 0, size, size);
}

/**
 * Synchronously registers high-DPI canvas icons onto the MapLibre instance.
 */
export function registerMapIcons(map: maplibregl.Map): void {
  if (!map.hasImage('area-shield')) {
    map.addImage(
      'area-shield',
      drawAreaShield('#f59e0b', 'rgba(254, 243, 199, 0.35)'),
      { pixelRatio: 2 }
    );
  }
  if (!map.hasImage('area-shield-3d')) {
    map.addImage(
      'area-shield-3d',
      drawAreaShield('#22d3ee', 'rgba(165, 243, 252, 0.45)'),
      { pixelRatio: 2 }
    );
  }
  if (!map.hasImage('parking-badge')) {
    map.addImage('parking-badge', drawParkingBadge(), { pixelRatio: 2 });
  }
}
