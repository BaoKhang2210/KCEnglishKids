import React, { useEffect, useState } from 'react';
import type { GameComponentProps } from '../../core/types';
import { sfx, playWordAudio, stopWordAudio } from '../../../utils/audio';
import { VocabImage } from '../../shared/VocabImage';
import { GamePrompt } from '../../shared/GamePrompt';
import { GameSpeedControl, SPEED_OPTIONS, type SpeedTier } from '../../shared/GameSpeedControl';
import { useManagedTimeout } from '../../shared/useManagedTimeout';

/**
 * Mystery Boxes chuẩn kidscards.vercel.app (Jg):
 * Trò chơi 3 chiếc rương kho báu (Shell Game):
 * - Pha 'show' ("Watch closely…"): Mở nắp cho bé thấy rương nào chứa targetVocab
 * - Pha 'shuffle' ("Watch them dance!"): Đóng nắp và trượt đổi vị trí ngang mượt mà bằng translateX
 * - Pha 'guess' ("Where is the <word>?"): Bé chạm mở rương đang giấu từ mục tiêu!
 */
export const MysteryBoxesGame: React.FC<GameComponentProps> = ({
  config,
  targetVocab,
  attemptCount,
  isAssisted,
  onCorrect,
  onWrong,
}) => {
  const scheduleTimeout = useManagedTimeout();
  const [speed, setSpeed] = useState<SpeedTier>(config.ageGroup === '3-4' ? 0 : 1);
  const [phase, setPhase] = useState<'show' | 'shuffle' | 'guess' | 'reveal'>('show');
  const [winningBoxIdx, setWinningBoxIdx] = useState<number>(1);
  // positions[boxIdx] là cột hiện tại (0, 1, 2) của chiếc rương thứ boxIdx
  const [positions, setPositions] = useState<number[]>([0, 1, 2]);
  const [openBoxes, setOpenBoxes] = useState<boolean[]>([true, true, true]);
  const [locked, setLocked] = useState(false);
  const [pickedBoxIdx, setPickedBoxIdx] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<'correct' | 'wrong' | null>(null);

  const speedMul = SPEED_OPTIONS[speed].mul;
  const moveDurationMs = 660 / speedMul;

  useEffect(() => {
    const startBox = Math.floor(Math.random() * 3);
    setWinningBoxIdx(startBox);
    setPositions([0, 1, 2]);
    setPhase('show');
    setOpenBoxes([true, true, true]);
    setLocked(false);
    setPickedBoxIdx(null);
    setFeedback(null);

    const timers: number[] = [];
    const swapCount = config.ageGroup === '3-4' ? 2 : config.ageGroup === '4-5' ? 3 : 4;
    const firstAdjacentPair = Math.floor(Math.random() * 2);
    const swapIntervalMs = 800;

    // Sau 1.7s: Đóng nắp bắt đầu tráo rương
    timers.push(
      scheduleTimeout(() => {
        setOpenBoxes([false, false, false]);
        setPhase('shuffle');
      }, Math.round(1700 / speedMul))
    );

    // Swap only neighboring boxes and leave a short settling beat after each move.
    for (let step = 0; step < swapCount; step++) {
      timers.push(
        scheduleTimeout(() => {
          sfx.playPop();
          setPositions((prev) => {
            const next = [...prev];
            const firstSlot = (firstAdjacentPair + step) % 2;
            const a = prev.indexOf(firstSlot);
            const b = prev.indexOf(firstSlot + 1);
            if (a < 0 || b < 0) return prev;
            [next[a], next[b]] = [next[b], next[a]];
            return next;
          });
        }, Math.round((2200 + step * swapIntervalMs) / speedMul))
      );
    }

    // Kết thúc tráo: chuyển sang pha đoán
    timers.push(
      scheduleTimeout(() => {
        setPhase('guess');
      }, Math.round((2300 + swapCount * swapIntervalMs) / speedMul))
    );

    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [targetVocab._id, config.ageGroup, speedMul]);

  const handlePickBox = (boxIdx: number) => {
    if (phase !== 'guess' || locked) return;
    sfx.playPop();
    setPickedBoxIdx(boxIdx);
    setOpenBoxes((prev) => prev.map((open, i) => (i === boxIdx ? true : open)));

    if (boxIdx === winningBoxIdx) {
      setLocked(true);
      setPhase('reveal');
      setFeedback('correct');
      stopWordAudio();
      void playWordAudio(targetVocab.english, targetVocab.audioUrl);
      scheduleTimeout(onCorrect, 1400);
      return;
    }

    setLocked(true);
    setFeedback('wrong');
    scheduleTimeout(() => {
      setOpenBoxes((prev) => prev.map((open, i) => (i === boxIdx ? false : open)));
      setFeedback(null);
      setPickedBoxIdx(null);
      setLocked(false);
    }, 900);
    onWrong();
  };

  return (
    <div className="w-full h-full relative flex flex-col items-center justify-center pt-10 select-none">
      <GamePrompt
        onSpeak={() => void playWordAudio(targetVocab.english, targetVocab.audioUrl)}
        text={
          <span className="shrink-0 whitespace-nowrap">
            Where is the <span className="text-amber-300 capitalize">{targetVocab.english}</span>? 🎁
          </span>
        }
        subtext={
          phase === 'show'
            ? 'Watch closely… (Nhìn kỹ xem bạn nhỏ ở rương nào nhé!)'
            : phase === 'shuffle'
              ? 'Watch them dance! (Theo dõi các chiếc rương đổi chỗ!)'
              : `Chạm mở chiếc rương có "${targetVocab.vietnamese || targetVocab.english}"!`
        }
        rightSlot={<GameSpeedControl value={speed} onChange={setSpeed} disabled={phase === 'shuffle'} />}
      />

      {/* Sân khấu 3 chiếc rương trượt đổi vị trí chuẩn boxes-stage trên kidscards */}
      <div className="relative w-full max-w-2xl h-[22rem] translate-y-6 flex items-center justify-center">
        {[0, 1, 2].map((boxIdx) => {
          const isOpen =
            openBoxes[boxIdx] || (phase === 'guess' && isAssisted && boxIdx === winningBoxIdx);
          const isWinner = boxIdx === winningBoxIdx;
          const glow =
            phase === 'guess' && (attemptCount >= 2 || isAssisted) && isWinner;
          const slotOffset = positions[boxIdx] - 1;
          const offset = slotOffset < 0
            ? 'calc(-100% - clamp(14px, 3vw, 20px))'
            : slotOffset > 0
              ? 'calc(100% + clamp(14px, 3vw, 20px))'
              : '0px';
          const isPicked = pickedBoxIdx === boxIdx;
          const correctReveal = isPicked && feedback === 'correct';
          const wrongReveal = isPicked && feedback === 'wrong';
          return (
            <button
              key={boxIdx}
              type="button"
              disabled={phase !== 'guess'}
              aria-label={`Rương số ${boxIdx + 1}`}
              onClick={() => handlePickBox(boxIdx)}
              style={{
                transform: `translate3d(${offset}, 0, 0) scale(${correctReveal ? 1.1 : 1})`,
                transition: `transform ${moveDurationMs.toFixed(0)}ms cubic-bezier(0.22, 0.61, 0.36, 1)`,
                willChange: 'transform',
                backfaceVisibility: 'hidden',
                zIndex: positions[boxIdx] + 1,
              }}
              className={`absolute w-[clamp(96px,30vw,156px)] flex flex-col items-center cursor-pointer disabled:cursor-default ${
                correctReveal ? 'z-20 drop-shadow-[0_0_28px_rgba(251,191,36,0.75)]' : ''
              } ${
                glow && !correctReveal && !wrongReveal ? 'ring-4 ring-amber-300 ring-offset-2 ring-offset-indigo-950' : ''
              }`}
            >
              {/* Phần thưởng bên trong rương */}
              <div
                className={`relative z-30 h-44 w-full flex flex-col items-center justify-end pb-10 transition-all duration-500 ${
                  isOpen ? 'opacity-100 -translate-y-2 scale-105' : 'opacity-0 translate-y-8 scale-75'
                }`}
              >
                {isWinner ? (
                  <div className="relative flex min-h-[8rem] w-[92%] flex-col items-center justify-center gap-1 rounded-3xl border-4 border-amber-300 bg-white px-2 py-2 shadow-[0_8px_24px_rgba(15,23,42,0.35)]">
                    {correctReveal && <span className="absolute -right-2 -top-3 animate-soft-bounce text-3xl" aria-hidden="true">✨🎉</span>}
                    <VocabImage vocab={targetVocab} className="h-[72px] w-[72px] shrink-0 object-contain" />
                    <span className="block w-full break-words text-center text-sm font-black capitalize leading-tight text-slate-900 sm:text-base">{targetVocab.english}</span>
                  </div>
                ) : (
                  <span className="text-3xl font-black text-slate-400">💨</span>
                )}
              </div>

              {/* Nắp rương (mbox-lid) */}
              <div
                className={`relative z-20 w-full h-10 overflow-hidden rounded-t-3xl bg-gradient-to-b from-amber-200 via-amber-500 to-amber-700 border-4 border-amber-100 shadow-lg transition-transform duration-500 origin-bottom ${
                  isOpen ? '-translate-y-5 -rotate-[24deg]' : 'translate-y-0 rotate-0'
                }`}
              >
                <span className="absolute inset-x-3 top-1.5 h-1.5 rounded-full bg-amber-100/80 shadow-sm" />
                <span className="absolute inset-x-5 bottom-1 h-1 rounded-full bg-amber-950/20" />
              </div>

              {/* Thân rương (mbox-base) */}
              <div className={`relative z-10 w-full h-28 overflow-hidden rounded-b-3xl bg-gradient-to-b from-rose-400 via-rose-600 to-rose-900 border-4 border-amber-100 flex items-center justify-center shadow-[0_12px_20px_rgba(0,0,0,0.3)] ${wrongReveal ? 'chest-shake' : ''}`}>
                <span className="absolute inset-y-2 left-3 w-2 rounded-full bg-gradient-to-b from-amber-100/70 via-amber-400/50 to-amber-950/30" />
                <span className="absolute inset-y-2 right-3 w-2 rounded-full bg-gradient-to-b from-amber-100/70 via-amber-400/50 to-amber-950/30" />
                <div className="relative z-10 flex h-10 w-9 items-center justify-center rounded-xl border-2 border-amber-700 bg-gradient-to-b from-yellow-100 to-amber-400 shadow-[0_3px_0_#92400e]">
                  <span className="h-5 w-2.5 rounded-full border border-amber-950/50 bg-amber-900" />
                </div>
              </div>
            </button>
          );
        })}
      </div>

    </div>
  );
};

export default MysteryBoxesGame;
