import React, { useMemo } from 'react';
import { ArrowRight, Check, Star } from 'lucide-react';
import type { Vocabulary } from '../../types';
import { getAvailableLessonGames } from '../registry';
import { GameCard } from './GameCard';
import { KokoMascot } from '../../components/child/KokoMascot';

export const REQUIRED_GAMES_TO_COMPLETE = 2;
const EMPTY_VOCABULARY: Vocabulary[] = [];

interface GamesTabProps {
  vocabularyList: Vocabulary[];
  unitNumber?: number;
  lessonNumber?: number;
  allowedGameIds?: string[];
  completedGameIds: string[];
  isStage3Completed?: boolean;
  onSelectGame: (gameId: string) => void;
}

export const GamesTab: React.FC<GamesTabProps> = ({
  vocabularyList = EMPTY_VOCABULARY,
  unitNumber = 1,
  lessonNumber = 1,
  allowedGameIds,
  completedGameIds = [],
  isStage3Completed = false,
  onSelectGame,
}) => {
  // 4 games được chọn theo xoay vòng cho Lesson
  const games = useMemo(() => {
    return getAvailableLessonGames(vocabularyList || [], unitNumber, lessonNumber, allowedGameIds);
  }, [unitNumber, lessonNumber, vocabularyList, allowedGameIds]);

  const completedIds = new Set(completedGameIds);
  const completedCount = games.filter(game => completedIds.has(game.id)).length;
  const suggestedGameId = games.find(game => !completedIds.has(game.id))?.id;
  const progressCount = isStage3Completed
    ? REQUIRED_GAMES_TO_COMPLETE
    : Math.min(completedCount, REQUIRED_GAMES_TO_COMPLETE);
  const isFinished = progressCount >= REQUIRED_GAMES_TO_COMPLETE;
  const stageTitle = progressCount === 0
    ? 'Chặng 3 · Chơi 2 trò để nhận 1 sao!'
    : progressCount === 1
      ? 'Chặng 3 · Bé sắp nhận được sao rồi!'
      : 'Chặng 3 · Bé chơi giỏi quá!';
  const stageMessage = progressCount === 0
    ? 'Chọn một minigame để bắt đầu nhé!'
    : progressCount === 1
      ? 'Bé đã hoàn thành 1 minigame · Chơi thêm 1 trò để nhận sao nhé!'
      : 'Bé đã hoàn thành 2 minigame và nhận 1 sao!';

  return (
    <section className="w-full h-full min-h-0 flex flex-col gap-3 overflow-hidden rounded-[28px] border-2 border-amber-200 bg-[#FFFDF7] p-2.5 shadow-[0_8px_24px_rgba(15,23,42,0.06)] sm:gap-4 sm:p-5 select-none" aria-label="Chặng 3: khu vui chơi">
      <header className="shrink-0 rounded-[20px] border-2 border-blue-200 bg-blue-50 px-3 py-3 text-blue-950 sm:px-5 sm:py-3.5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-amber-400 bg-amber-100">
              <KokoMascot state={isFinished ? 'celebrating' : 'happy'} size="sm" interactive={false} />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold leading-tight text-blue-950 sm:text-xl">
                {stageTitle}
              </h2>
              <p className="text-xs font-extrabold text-blue-700 sm:text-sm">
                {stageMessage}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center justify-center gap-2 rounded-full border-2 border-blue-200 bg-white px-3 py-2 shadow-sm sm:gap-2.5 sm:px-4" aria-label={`Hoàn thành ${progressCount} trên ${REQUIRED_GAMES_TO_COMPLETE} trò chơi để nhận 1 sao`}>
            <div className="flex items-center gap-1.5">
              {[1, 2].map((step) => {
                const done = progressCount >= step;
                const current = !isFinished && !done && progressCount === step - 1;
                return (
                  <React.Fragment key={step}>
                    {step > 1 && <span className="h-0.5 w-3 rounded-full bg-slate-300" aria-hidden />}
                    <span className={`inline-flex h-8 w-8 items-center justify-center rounded-full text-sm font-black tabular-nums ${done ? 'bg-green-500 text-white shadow-sm' : current ? 'border-2 border-dashed border-blue-500 bg-blue-50 text-blue-700' : 'border-2 border-slate-200 bg-slate-100 text-slate-400'}`} title={done ? `Đã hoàn thành trò ${step}` : `Trò ${step}`}>
                      {done ? <Check className="h-5 w-5 stroke-[3.5]" /> : step}
                    </span>
                  </React.Fragment>
                );
              })}
            </div>
            <ArrowRight className="h-4 w-4 text-slate-400" aria-hidden />
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-black text-amber-800">
              <Star className="h-4 w-4 fill-amber-500 text-amber-600" aria-hidden />
              +1 Sao
            </span>
          </div>
        </div>
      </header>

      {games.length > 0 ? (
        <div
          className="grid min-h-0 flex-1 grid-cols-2 gap-2.5 sm:gap-4"
          style={{ gridTemplateRows: `repeat(${Math.max(1, Math.ceil(games.length / 2))}, minmax(0, 1fr))` }}
        >
          {games.map(game => (
            <GameCard
              key={game.id}
              game={game}
              isCompleted={completedIds.has(game.id)}
              isSuggested={game.id === suggestedGameId}
              onSelect={onSelectGame}
            />
          ))}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-amber-300 bg-amber-50 px-4 text-center text-slate-800">
          <KokoMascot state="thinking" size="md" interactive={false} />
          <p className="text-lg font-black sm:text-xl">Bài này chưa có trò chơi phù hợp</p>
        </div>
      )}
    </section>
  );
};
