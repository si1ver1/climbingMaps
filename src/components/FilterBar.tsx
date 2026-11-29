import { Search, Star, X, Bookmark, Gauge } from 'lucide-react';
import type { ClimbType, FilterState, GradeBracket } from '../types/climbing';
import { ALL_CLIMB_TYPES, CLIMB_TYPE_META, GRADE_BRACKET_LABELS } from '../utils/grades';

interface FilterBarProps {
  filters: FilterState;
  onSearchChange: (value: string) => void;
  onToggleType: (type: ClimbType) => void;
  onGradeBracketChange: (bracket: GradeBracket) => void;
  onMinStarsChange: (stars: number) => void;
  onToggleOnlySaved: () => void;
  onReset: () => void;
}

const BRACKET_ORDER: GradeBracket[] = ['all', 'easy', 'moderate', 'hard'];

export function FilterBar({
  filters,
  onSearchChange,
  onToggleType,
  onGradeBracketChange,
  onMinStarsChange,
  onToggleOnlySaved,
  onReset,
}: FilterBarProps) {
  const hasFilters =
    filters.search.length > 0 ||
    filters.selectedTypes.length > 0 ||
    filters.gradeBracket !== 'all' ||
    filters.minStars > 0 ||
    filters.onlySaved;

  const cycleGradeBracket = () => {
    const idx = BRACKET_ORDER.indexOf(filters.gradeBracket);
    onGradeBracketChange(BRACKET_ORDER[(idx + 1) % BRACKET_ORDER.length]);
  };

  const cycleStars = () => {
    if (filters.minStars === 0) onMinStarsChange(2);
    else if (filters.minStars === 2) onMinStarsChange(3);
    else if (filters.minStars === 3) onMinStarsChange(4);
    else onMinStarsChange(0);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
        <input
          type="text"
          value={filters.search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search climbs, areas, grades (e.g. Robbins, V4, 5.10)..."
          className="w-full rounded-xl border border-white/10 bg-slate-900/80 py-2 pl-9 pr-8 text-sm text-slate-100 placeholder:text-slate-400 focus:border-amber-400/60 focus:outline-none focus:ring-1 focus:ring-amber-400/40"
        />
        {filters.search && (
          <button
            type="button"
            onClick={() => onSearchChange('')}
            aria-label="Clear search"
            className="absolute right-2.5 rounded-full p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {ALL_CLIMB_TYPES.map((type) => {
            const active = filters.selectedTypes.includes(type);
            const meta = CLIMB_TYPE_META[type];
            return (
              <button
                key={type}
                type="button"
                onClick={() => onToggleType(type)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? `${meta.bgClass} ${meta.textClass} ${meta.borderClass}`
                    : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/20 hover:text-white'
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: meta.color }}
                />
                {type}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={cycleGradeBracket}
            title="Cycle difficulty bracket"
            className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
              filters.gradeBracket !== 'all'
                ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/20'
            }`}
          >
            <Gauge className="h-3 w-3" />
            {GRADE_BRACKET_LABELS[filters.gradeBracket]}
          </button>

          <button
            type="button"
            onClick={cycleStars}
            title="Cycle minimum star rating"
            className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
              filters.minStars > 0
                ? 'border-amber-400/50 bg-amber-500/15 text-amber-300'
                : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/20'
            }`}
          >
            <Star className="h-3 w-3 fill-current" />
            {filters.minStars > 0 ? `${filters.minStars}★+` : 'All ★'}
          </button>

          <button
            type="button"
            onClick={onToggleOnlySaved}
            title="Show only favorites & ticks"
            className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
              filters.onlySaved
                ? 'border-sky-400/50 bg-sky-500/15 text-sky-300'
                : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/20'
            }`}
          >
            <Bookmark className="h-3 w-3" />
            Saved
          </button>

          {hasFilters && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-xs text-slate-300 hover:bg-white/10 hover:text-white"
            >
              Reset
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
