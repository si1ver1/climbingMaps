import { useEffect, useState } from 'react';
import {
  Box,
  CheckCircle2,
  Copy,
  ExternalLink,
  Heart,
  MapPin,
  Navigation,
  ArrowLeft,
  Check,
  StickyNote,
} from 'lucide-react';
import type { RouteWithDisplayCoords } from '../types/climbing';
import { ALL_CLIMB_TYPES, CLIMB_TYPE_META, formatStars } from '../utils/grades';

interface RouteDetailCardProps {
  route: RouteWithDisplayCoords;
  isFavorite: boolean;
  isTicked: boolean;
  note: string;
  has3dModel?: boolean;
  distanceLabel?: string | null;
  onOpen3dModel?: () => void;
  onToggleFavorite: (id: string) => void;
  onToggleTick: (id: string) => void;
  onNoteChange: (id: string, note: string) => void;
  onBack?: () => void;
  onFlyTo?: (route: RouteWithDisplayCoords) => void;
}

export function RouteDetailCard({
  route,
  isFavorite,
  isTicked,
  note,
  has3dModel = false,
  distanceLabel = null,
  onOpen3dModel,
  onToggleFavorite,
  onToggleTick,
  onNoteChange,
  onBack,
  onFlyTo,
}: RouteDetailCardProps) {
  const [copied, setCopied] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [route.id]);

  const handleCopyGps = async () => {
    try {
      await navigator.clipboard.writeText(`${route.lat.toFixed(6)}, ${route.lng.toFixed(6)}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${route.lat},${route.lng}`;

  return (
    <div className="flex flex-col gap-3">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to {route.areaName}
        </button>
      )}

      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold leading-snug text-white">{route.name}</h3>
          <p className="mt-0.5 text-xs text-slate-400">
            {route.areaName}
            {route.subArea && route.subArea !== route.areaName ? ` • ${route.subArea}` : ''}
          </p>
        </div>
        <span className="shrink-0 rounded-lg border border-amber-400/30 bg-amber-500/15 px-2.5 py-1 text-sm font-bold text-amber-300">
          {route.grade}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {[...route.types]
          .sort((a, b) => ALL_CLIMB_TYPES.indexOf(a) - ALL_CLIMB_TYPES.indexOf(b))
          .map((t) => {
            const meta = CLIMB_TYPE_META[t];
            return (
              <span
                key={t}
                className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${meta.bgClass} ${meta.textClass} ${meta.borderClass}`}
              >
                {meta.label}
              </span>
            );
          })}
        {route.stars > 0 && (
          <span className="rounded-md border border-amber-400/20 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
            {formatStars(route.stars)} ({route.stars.toFixed(1)})
          </span>
        )}
        {route.pitches > 1 && (
          <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-slate-300">
            {route.pitches} pitches
          </span>
        )}
        {route.lengthFt && (
          <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-slate-300">
            {route.lengthFt} ft
          </span>
        )}
      </div>

      {route.imageUrl && !imgFailed && (
        <div className="overflow-hidden rounded-xl border border-white/10 bg-slate-900">
          <img
            src={route.imageUrl}
            alt={route.name}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="max-h-48 w-full object-cover"
          />
        </div>
      )}

      <div className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-900/70 px-3 py-2 text-xs">
        <div className="flex items-center gap-2 text-slate-300">
          <MapPin className="h-3.5 w-3.5 text-emerald-400" />
          <span className="font-mono">
            {route.lat.toFixed(5)}, {route.lng.toFixed(5)}
          </span>
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] ${
              route.hasExactGps
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'bg-slate-700/70 text-slate-300'
            }`}
          >
            {route.hasExactGps ? 'Exact Pin' : 'Area Pin'}
          </span>
          {distanceLabel && (
            <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
              {distanceLabel}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handleCopyGps}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-slate-300 hover:bg-white/10 hover:text-white"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>

      {route.description && (
        <p className="rounded-xl border border-white/5 bg-white/[0.03] p-3 text-xs leading-relaxed text-slate-300 whitespace-pre-line">
          {route.description}
        </p>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onToggleFavorite(route.id)}
          className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
            isFavorite
              ? 'border-rose-500/50 bg-rose-500/20 text-rose-200'
              : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
          }`}
        >
          <Heart className={`h-3.5 w-3.5 ${isFavorite ? 'fill-current' : ''}`} />
          {isFavorite ? 'Saved To-Do' : 'Save To-Do'}
        </button>
        <button
          type="button"
          onClick={() => onToggleTick(route.id)}
          className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
            isTicked
              ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-200'
              : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
          }`}
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          {isTicked ? 'Ticked' : 'Mark Sent'}
        </button>
      </div>

      {/* Personal Local Beta Notes */}
      <div className="rounded-xl border border-white/10 bg-slate-900/55 p-2.5">
        <label className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
          <StickyNote className="h-3.5 w-3.5 text-amber-400" />
          Personal Beta & Gear Notes
        </label>
        <textarea
          rows={2}
          value={note}
          onChange={(e) => onNoteChange(route.id, e.target.value)}
          placeholder="Rack sizes, pad placement, landing notes (saved offline on this device)..."
          className="w-full resize-none rounded-lg border border-white/10 bg-slate-950/70 px-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:border-amber-400/50 focus:outline-none"
        />
      </div>

      <div className="flex flex-col gap-2">
        {has3dModel && onOpen3dModel && (
          <button
            type="button"
            onClick={onOpen3dModel}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-cyan-400/50 bg-gradient-to-r from-cyan-500/25 to-emerald-500/20 px-3 py-2.5 text-xs font-bold text-cyan-200 shadow-lg transition hover:border-cyan-300 hover:from-cyan-500/35 hover:to-emerald-500/30"
          >
            <Box className="h-4 w-4 text-cyan-300" />
            Open 3D Rock Model
          </button>
        )}
        <div className="flex flex-wrap gap-2">
          {onFlyTo && (
            <button
              type="button"
              onClick={() => onFlyTo(route)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500/20 border border-amber-400/40 px-3 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/30"
            >
              <Navigation className="h-3.5 w-3.5" />
              Focus in 3D
            </button>
          )}
          <a
            href={googleMapsUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
          >
            <MapPin className="h-3.5 w-3.5" />
            Navigate
          </a>
          <a
            href={route.mpUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Mtn Project
          </a>
        </div>
      </div>
    </div>
  );
}
