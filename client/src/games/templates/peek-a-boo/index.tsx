import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { GameComponentProps } from '../../core/types';
import { sfx, playWordAudio, stopWordAudio } from '../../../utils/audio';
import { VocabImage } from '../../shared/VocabImage';
import { GamePrompt } from '../../shared/GamePrompt';
import { GameSpeedControl, SPEED_OPTIONS, type SpeedTier } from '../../shared/GameSpeedControl';
import { shuffleArray } from '../../core/targetSelector';
import type { Vocabulary } from '../../../types';
import { useManagedTimeout } from '../../shared/useManagedTimeout';

interface HolePop {
  vocab: Vocabulary;
  key: string;
  leaving: boolean;
  caught: boolean;
  feedback?: 'correct' | 'wrong';
}

/**
 * Peek-a-Boo chuẩn kidscards.vercel.app (Yg):
 * 9 hố cỏ xanh (peek-hole) nơi các bạn nhỏ nhô lên (peek-pop) rồi thụt xuống ngẫu nhiên.
 * Bé quan sát và chạm nhanh khi từ mục tiêu nhô lên khỏi bụi cỏ!
 */
export const PeekABooGame: React.FC<GameComponentProps> = ({
  config,
  targetVocab,
  options,
  attemptCount,
  isAssisted,
  onCorrect,
  onWrong,
}) => {
  const scheduleTimeout = useManagedTimeout();
  const [speed, setSpeed] = useState<SpeedTier>(config.ageGroup === '3-4' ? 0 : 1);
  const [holes, setHoles] = useState<Record<number, HolePop | null>>({});
  const holesRef = useRef<Record<number, HolePop | null>>({});
  const applyHolesRef = useRef<(update: Record<number, HolePop | null> | ((current: Record<number, HolePop | null>) => Record<number, HolePop | null>)) => void>(() => {});
  applyHolesRef.current = (update) => {
    const next = typeof update === 'function' ? update(holesRef.current) : update;
    holesRef.current = next;
    setHoles(next);
  };
  const [locked, setLocked] = useState(false);
  const lockedRef = useRef(false);
  lockedRef.current = locked;
  const spawnBagRef = useRef<Vocabulary[]>([]);
  const lastSpawnVocabIdRef = useRef<string | null>(null);
  const lastHoleByVocabRef = useRef<Map<string, number>>(new Map());

  const speedMul = SPEED_OPTIONS[speed].mul;
  const pool = useMemo(() => {
    const available = options.length > 0 ? options : [targetVocab];
    return [...new Map(available.map(word => [word._id, word])).values()];
  }, [options, targetVocab]);

  useEffect(() => {
    setLocked(false);
    lockedRef.current = false;
    const firstHole = Math.floor(Math.random() * 4);
    const initialHoles = {
      [firstHole]: { vocab: targetVocab, key: `init_${targetVocab._id}`, leaving: false, caught: false },
    };
    holesRef.current = initialHoles;
    setHoles(initialHoles);
    spawnBagRef.current = shuffleArray(pool);
    lastSpawnVocabIdRef.current = targetVocab._id;
    lastHoleByVocabRef.current = new Map([[targetVocab._id, firstHole]]);
    const pendingTimeouts = new Set<number>();
    const scheduleTracked = (callback: () => void, delay: number) => {
      const timer = window.setTimeout(() => {
        pendingTimeouts.delete(timer);
        callback();
      }, delay);
      pendingTimeouts.add(timer);
    };
    const schedulePopLifecycle = (holeIdx: number, popKey: string) => {
      scheduleTracked(() => {
        applyHolesRef.current(cur =>
          cur[holeIdx]?.key === popKey && !cur[holeIdx]?.caught
            ? { ...cur, [holeIdx]: { ...cur[holeIdx]!, leaving: true } }
            : cur
        );
      }, Math.round(1250 / speedMul));

      scheduleTracked(() => {
        const currentHoles = holesRef.current;
        const current = currentHoles[holeIdx];
        if (!current || current.key !== popKey || current.caught) return;
        if (current.vocab._id !== targetVocab._id) {
          applyHolesRef.current({ ...currentHoles, [holeIdx]: null });
          return;
        }

        const otherHoles = Array.from({ length: 4 }, (_, idx) => idx).filter(idx => idx !== holeIdx);
        const emptyHoles = otherHoles.filter(idx => !currentHoles[idx]);
        const destinations = emptyHoles.length > 0 ? emptyHoles : otherHoles;
        const destination = destinations[Math.floor(Math.random() * destinations.length)];
        const nextKey = `${Date.now()}_${destination}_target-hop`;
        const displaced = currentHoles[destination];
        const next = { ...currentHoles };
        next[destination] = { ...current, key: nextKey, leaving: false, caught: false, feedback: undefined };

        if (displaced) {
          const displacedKey = `${Date.now()}_${holeIdx}_displaced`;
          next[holeIdx] = { ...displaced, key: displacedKey, leaving: true, feedback: undefined };
          scheduleTracked(() => {
            const latest = holesRef.current;
            if (latest[holeIdx]?.key === displacedKey) {
              applyHolesRef.current({ ...latest, [holeIdx]: null });
            }
          }, 360);
        } else {
          next[holeIdx] = null;
        }

        lastHoleByVocabRef.current.set(targetVocab._id, destination);
        applyHolesRef.current(next);
        schedulePopLifecycle(destination, nextKey);
      }, Math.round(1550 / speedMul));
    };

    const spawnInterval = window.setInterval(() => {
      if (lockedRef.current) return;
      const prev = holesRef.current;
      const freeHoles = Array.from({ length: 4 }, (_, idx) => idx).filter((idx) => !prev[idx]);
      if (freeHoles.length === 0) return;
      const occupiedWords = new Set(Object.values(prev).filter(Boolean).map(hole => hole!.vocab._id));
      let bag = spawnBagRef.current;
      if (bag.length === 0) {
        // Recycle the complete shuffled pool until the target is tapped.
        bag = shuffleArray(pool);
        if (bag.length > 1 && bag[0]._id === lastSpawnVocabIdRef.current) {
          const alternateIndex = bag.findIndex(word => word._id !== lastSpawnVocabIdRef.current);
          if (alternateIndex > 0) [bag[0], bag[alternateIndex]] = [bag[alternateIndex], bag[0]];
        }
      }
      const pickIndex = bag.findIndex(word => !occupiedWords.has(word._id));
      if (pickIndex < 0) {
        spawnBagRef.current = bag;
        return;
      }
      const [pick] = bag.splice(pickIndex, 1);
      spawnBagRef.current = bag;
      lastSpawnVocabIdRef.current = pick._id;
      const alternateHoles = freeHoles.filter(holeIdx => holeIdx !== lastHoleByVocabRef.current.get(pick._id));
      const holeChoices = alternateHoles.length > 0 ? alternateHoles : freeHoles;
      const holeIdx = holeChoices[Math.floor(Math.random() * holeChoices.length)];
      lastHoleByVocabRef.current.set(pick._id, holeIdx);
      const popKey = `${Date.now()}_${holeIdx}`;
      schedulePopLifecycle(holeIdx, popKey);

      const next = { ...prev, [holeIdx]: { vocab: pick, key: popKey, leaving: false, caught: false } };
      holesRef.current = next;
      setHoles(next);
    }, Math.round(700 / speedMul));

    return () => {
      window.clearInterval(spawnInterval);
      pendingTimeouts.forEach(timer => window.clearTimeout(timer));
    };
  }, [targetVocab, pool, speedMul]);

  const handleTapHole = (holeIdx: number) => {
    const pop = holesRef.current[holeIdx];
    if (!pop || pop.leaving || pop.caught || locked) return;

    if (pop.vocab._id === targetVocab._id) {
      sfx.playPop();
      stopWordAudio();
      void playWordAudio(targetVocab.english, targetVocab.audioUrl);
      setLocked(true);
      applyHolesRef.current((prev) => ({
        ...prev,
        [holeIdx]: { ...pop, caught: true, leaving: false, feedback: 'correct' },
      }));
      scheduleTimeout(onCorrect, 900);
      return;
    }

    stopWordAudio();
    void playWordAudio(pop.vocab.english, pop.vocab.audioUrl);
    applyHolesRef.current((prev) => ({
      ...prev,
      [holeIdx]: { ...pop, leaving: false, feedback: 'wrong' },
    }));
    scheduleTimeout(() => {
      applyHolesRef.current((prev) => ({ ...prev, [holeIdx]: null }));
    }, 720);
    onWrong(pop.vocab._id);
  };

  return (
    <div className="w-full h-full relative flex flex-col items-center justify-center pt-10 select-none">
      <GamePrompt
        onSpeak={() => void playWordAudio(targetVocab.english, targetVocab.audioUrl)}
        text={
          <span className="shrink-0 whitespace-nowrap text-xs sm:text-sm">
            Peek-a-Boo! Tap the <span className="text-amber-300 capitalize">{targetVocab.english}</span>! 👀
          </span>
        }
        subtext={
          targetVocab.vietnamese
            ? `Chạm nhanh khi "${targetVocab.vietnamese}" nhô lên khỏi bụi cỏ!`
            : 'Chạm nhanh khi bạn nhỏ nhô lên nhé!'
        }
        rightSlot={<GameSpeedControl value={speed} onChange={setSpeed} />}
      />

      {/* Bốn hố tròn kiểu đập chuột, đặt thấp hơn thanh hướng dẫn để tránh chèn chữ. */}
      <div className="grid w-full max-w-lg translate-y-16 grid-cols-2 place-items-center gap-4 p-3 sm:gap-7 sm:p-5">
        {Array.from({ length: 4 }, (_, holeIdx) => {
          const pop = holes[holeIdx];
          const isTarget = pop?.vocab._id === targetVocab._id;
          const glow = (attemptCount >= 3 || isAssisted) && isTarget;

          return (
            <div
              key={holeIdx}
              className="relative flex aspect-square w-[clamp(112px,min(34vw,30vh),216px)] items-end justify-center rounded-full border-[8px] border-emerald-500 bg-gradient-to-b from-emerald-800 via-emerald-950 to-slate-950 shadow-[inset_0_8px_18px_rgba(0,0,0,0.65),0_8px_0_#047857,0_16px_24px_rgba(0,0,0,0.28)]"
            >
              {/* Hố tối phía sau nhân vật */}
              <div
                aria-hidden="true"
                className="absolute bottom-[12%] h-[30%] w-[78%] rounded-[50%] border-2 border-emerald-950 bg-slate-950 shadow-[inset_0_8px_12px_rgba(0,0,0,0.8)]"
              />

              {/* Từ vựng bật lên khỏi hố */}
              {pop && (
                <button
                  type="button"
                  aria-label={pop.vocab.english}
                  onClick={() => handleTapHole(holeIdx)}
                  className={`relative z-10 mb-[27%] h-[76%] w-[76%] rounded-full border-4 bg-white p-2 shadow-xl cursor-pointer transition-colors ${pop.feedback === 'correct'
                    ? 'peek-pop-success border-emerald-400'
                    : pop.feedback === 'wrong'
                      ? 'peek-pop-wrong border-rose-300'
                      : pop.leaving
                        ? 'peek-pop-exit border-emerald-300'
                        : 'peek-pop-enter border-emerald-300 hover:scale-105 active:scale-95'
                    } ${glow && !pop.feedback ? 'ring-8 ring-amber-300 border-amber-300 animate-pulse' : ''}`}
                >
                  <VocabImage vocab={pop.vocab} className="h-[68%] w-[76%] object-contain" />
                  <span className="max-w-full break-words text-center text-[11px] font-black capitalize leading-tight text-slate-800 sm:text-sm">
                    {pop.vocab.english}
                  </span>
                  {pop.feedback && <span className={`absolute -right-1 -top-1 flex h-7 min-w-7 items-center justify-center rounded-full px-1 text-sm font-black text-white shadow-md ${pop.feedback === 'correct' ? 'bg-emerald-500' : 'bg-rose-500'}`}>{pop.feedback === 'correct' ? '✓' : '×'}</span>}
                  {pop.feedback === 'correct' && <span className="absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-black text-white shadow-md sm:text-xs">Đúng rồi! 🎉</span>}
                  {pop.feedback === 'wrong' && <span className="absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-black text-white shadow-md sm:text-xs">Thử lại nhé!</span>}
                  {glow && !pop.feedback && <span className="absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-amber-300 px-2 py-0.5 text-[10px] font-black text-amber-950 shadow-md sm:text-xs">Từ cần tìm ✨</span>}
                </button>
              )}

            </div>
          );
        })}
      </div>
    </div>
  );
};

export default PeekABooGame;
