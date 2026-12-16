import React from 'react';
import { Check, Play } from 'lucide-react';
import type { GameDefinition } from '../core/types';
import { sfx } from '../../utils/audio';
import { GameIcon } from './GameIcon';

interface GameCardProps {
  game: GameDefinition;
  isCompleted?: boolean;
  isSuggested?: boolean;
  onSelect: (gameId: string) => void;
}

export const GameCard: React.FC<GameCardProps> = ({
  game,
  isCompleted = false,
  isSuggested = false,
  onSelect,
}) => {
  const gameColors: Record<string, string> = {
    'bubble-pop': 'bg-sky-600 hover:bg-sky-700',
    'balloon-float': 'bg-rose-600 hover:bg-rose-700',
    'tunnel-runner': 'bg-cyan-700 hover:bg-cyan-800',
    'prize-wheel': 'bg-orange-600 hover:bg-orange-700',
    'koko-says': 'bg-amber-600 hover:bg-amber-700',
    'memory-match': 'bg-violet-600 hover:bg-violet-700',
    'shadow-puzzle': 'bg-indigo-600 hover:bg-indigo-700',
    'peek-a-boo': 'bg-orange-700 hover:bg-orange-800',
    'feed-the-monsters': 'bg-teal-700 hover:bg-teal-800',
    'mystery-boxes': 'bg-fuchsia-700 hover:bg-fuchsia-800',
    'picture-builder': 'bg-blue-600 hover:bg-blue-700',
    'kokos-delivery': 'bg-orange-700 hover:bg-orange-800',
  };

  const color = gameColors[game.id] || 'bg-indigo-600 hover:bg-indigo-700';

  return (
    <button
      onClick={() => {
        sfx.playPop();
        onSelect(game.id);
      }}
      type="button"
      aria-label={`Chơi trò chơi ${game.title}: ${game.subtitle}`}
      className={`group relative flex h-full min-h-0 w-full min-w-0 flex-col items-stretch justify-center gap-1.5 overflow-hidden rounded-[22px] border-2 p-2.5 text-left text-white shadow-[0_5px_0_rgba(15,23,42,0.3)] transition-all duration-200 active:translate-y-0.5 active:shadow-none focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-amber-400 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:p-4 ${color} ${
        isSuggested
          ? 'border-yellow-200 ring-4 ring-yellow-300/70'
          : 'border-white/75'
      }`}
    >
      <div className="flex min-w-0 items-center gap-2 sm:gap-4">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/40 bg-white/20 p-1.5 sm:h-[72px] sm:w-[72px] sm:p-2.5" aria-hidden>
          <GameIcon gameId={game.id} className="h-full w-full" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block break-words text-[clamp(18px,2.4vw,26px)] font-black leading-tight drop-shadow-sm">{game.title}</span>
          <span className="mt-1 block line-clamp-2 text-[13px] font-bold leading-snug text-white/95 sm:text-base">{game.subtitle}</span>
        </span>
      </div>

      {isCompleted ? (
        <span className="inline-flex shrink-0 items-center gap-1.5 self-end rounded-full border-2 border-green-200 bg-green-100 px-3 py-1.5 text-xs font-black text-green-900 shadow-sm sm:self-auto sm:px-4 sm:py-2 sm:text-sm">
          <Check className="h-5 w-5 text-green-700" aria-hidden />
          Đã xong
        </span>
      ) : isSuggested ? (
        <span className="inline-flex shrink-0 items-center gap-1 self-end rounded-xl border border-sky-100 bg-sky-500 px-2 py-1.5 text-[10px] font-black text-white shadow-[0_3px_0_#0369a1] sm:self-auto sm:gap-1.5 sm:px-3.5 sm:py-2 sm:text-sm">
          <Play className="h-4 w-4 fill-current" aria-hidden />
          Chơi ngay
        </span>
      ) : (
        <span className="hidden h-9 w-9 shrink-0 items-center justify-center self-end rounded-full bg-white/20 text-2xl font-black text-white sm:flex sm:self-auto" aria-hidden>›</span>
      )}
    </button>
  );
};
