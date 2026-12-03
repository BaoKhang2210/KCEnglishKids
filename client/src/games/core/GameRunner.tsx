import React, { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import type { GameConfig, GameDefinition, GameId } from './types';
import { GAME_REGISTRY, getAvailableLessonGames } from '../registry';
import { useGameSession } from './useGameSession';
import { GameFullscreenShell } from '../shell/GameFullscreenShell';
import { GameCompleteScreen } from '../shell/GameCompleteScreen';
import { playInstruction, playPraiseAudio, playEncouragementAudio } from './audioPhrases';
import { getWordType, isTransparentImage, pickDistractors, shuffleArray } from './targetSelector';
import { vocabStatsService } from '../../services/vocabStatsService';
import type { Vocabulary } from '../../types';
import { vocabularyMeaning } from '../../utils/vocabularySemantics';
import { KokoMascot } from '../../components/child/KokoMascot';
import { useManagedTimeout } from '../shared/useManagedTimeout';
import { GameIcon } from '../hub/GameIcon';

interface GameRunnerProps {
  config: GameConfig;
  unitNumber?: number;
  lessonNumber?: number;
  allowedGameIds?: string[];
  onExit: () => void;
  onGameComplete: (gameId: string, stars: number, answers: Array<{wordId: string; selectedId: string | null}>) => void;
  onNextGame?: (nextGameId: string) => void;
}

export const GameRunner: React.FC<GameRunnerProps> = ({
  config,
  unitNumber = 1,
  lessonNumber = 1,
  allowedGameIds,
  onExit,
  onGameComplete,
  onNextGame,
}) => {
  const definition: GameDefinition = GAME_REGISTRY[config.gameId] || GAME_REGISTRY['bubble-pop'];
  const { state, targetVocab, attempts, isAssisted, dispatch, restart } = useGameSession(config, definition);
  const scheduleTimeout = useManagedTimeout();

  const [GameComponent, setGameComponent] = useState<React.ComponentType<any> | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const completedOnceRef = useRef(false);
  const completedTargetRef = useRef<number | null>(null);
  const currentRound = useRef(state.targetIndex);
  useLayoutEffect(() => { currentRound.current = state.targetIndex; }, [state.targetIndex]);

  useEffect(() => {
    let active = true;
    setGameComponent(null);
    setLoadFailed(false);
    definition.load().then((mod: any) => {
      if (active) setGameComponent(() => mod.default);
    }).catch((err: any) => {
      console.error('[GameRunner] Failed to load game:', err);
      if (active) setLoadFailed(true);
    });
    return () => {
      active = false;
    };
  }, [definition]);

  const compatibleVocabCount = config.gameId === 'memory-match'
    ? new Set(config.vocabularyList
      .filter(vocab => definition.supportedWordTypes.includes(getWordType(vocab)) &&
        (!definition.requiresImage || Boolean(vocab.imageUrl)) &&
        (!definition.requiresTransparentImage || isTransparentImage(vocab)))
      .map(vocabularyMeaning)).size
    : 0;
  const peekVocabCount = config.gameId === 'peek-a-boo'
    ? new Set([...config.vocabularyList, ...(config.distractorPool || [])]
      .filter(vocab => definition.supportedWordTypes.includes(getWordType(vocab)) &&
        (!definition.requiresImage || Boolean(vocab.imageUrl)) &&
        (!definition.requiresTransparentImage || isTransparentImage(vocab)))
      .map(vocabularyMeaning)).size
    : 0;
  const optionCount = config.gameId === 'memory-match'
    ? Math.min(5, compatibleVocabCount)
    : config.gameId === 'peek-a-boo'
      ? Math.min(5, peekVocabCount)
      : config.ageGroup === '3-4' ? 2 : config.ageGroup === '4-5' ? 3 : 4;
  const options = useMemo(() => {
    if (!targetVocab) return [];
    const compatible = (vocab: Vocabulary) =>
      definition.supportedWordTypes.includes(getWordType(vocab)) &&
      (!definition.requiresImage || Boolean(vocab.imageUrl)) &&
      (!definition.requiresTransparentImage || isTransparentImage(vocab));
    const lessonOptions = config.vocabularyList.filter(compatible);
    const unitOptions = (config.distractorPool || []).filter(compatible);
    if (config.gameId === 'peek-a-boo') {
      const targetMeaning = vocabularyMeaning(targetVocab);
      const peekDistractors = [...new Map([...lessonOptions, ...unitOptions]
        .filter(word => word._id !== targetVocab._id && vocabularyMeaning(word) !== targetMeaning)
        .map(word => [vocabularyMeaning(word), word])).values()];
      return shuffleArray([
        targetVocab,
        ...shuffleArray(peekDistractors).slice(0, Math.max(0, optionCount - 1)),
      ]);
    }
    const distractors = pickDistractors(
      targetVocab._id,
      lessonOptions,
      unitOptions,
      Math.max(1, optionCount - 1)
    );
    return shuffleArray([targetVocab, ...distractors]);
  }, [targetVocab, state.targetIndex, optionCount, config.vocabularyList, config.distractorPool, definition]);

  const phrase = definition.instructionPhrase
    || (definition.category === 'tap_pop' ? 'pop_the' : 'touch_the');

  useEffect(() => {
    if (config.gameId !== 'memory-match' && state.status === 'playing' && targetVocab) {
      void playInstruction(phrase, targetVocab.english, targetVocab.audioUrl);
    }
  }, [config.gameId, state.status, state.targetIndex, targetVocab, phrase]);

  const handleCorrect = useCallback((matchedWordId?: string) => {
    if (!targetVocab || state.status !== 'playing' || currentRound.current !== state.targetIndex || completedTargetRef.current === state.targetIndex) return;
    completedTargetRef.current = state.targetIndex;
    playPraiseAudio();
    const completedVocab = matchedWordId
      ? config.vocabularyList.find(word => word._id === matchedWordId) || targetVocab
      : targetVocab;
    if (config.childId && !config.preview) {
      vocabStatsService.recordAttempt(config.childId, completedVocab._id, {
        type: 'FS',
        ok: true,
        isFirstTry: attempts === 0 && !isAssisted,
        usedHint: isAssisted || attempts >= 2,
        vocab: completedVocab,
      });
    }
    dispatch({ type: 'TARGET_COMPLETED', wordId: targetVocab._id });
  }, [targetVocab, state.status, state.targetIndex, attempts, isAssisted, config.childId, config.preview, config.vocabularyList, dispatch]);

  const handleWrong = useCallback((chosenVocabId?: string) => {
    if (!targetVocab || state.status !== 'playing' || currentRound.current !== state.targetIndex || completedTargetRef.current === state.targetIndex) return;
    const nextAttemptCount = attempts + 1;
    const usesDelayedHint = config.gameId === 'balloon-float' || config.gameId === 'memory-match' || config.gameId === 'peek-a-boo';
    const hintAfterWrongAttempts = config.gameId === 'peek-a-boo' ? 3 : usesDelayedHint ? 4 : 2;
    const autoAssistAfterWrongAttempts = config.gameId === 'peek-a-boo' ? Number.POSITIVE_INFINITY : usesDelayedHint ? 4 : 3;
    dispatch({ type: 'RECORD_ATTEMPT', wordId: targetVocab._id, wrongVocabId: chosenVocabId });
    if (config.childId && !config.preview) {
      vocabStatsService.recordAttempt(config.childId, targetVocab._id, {
        type: 'FS',
        ok: false,
        isFirstTry: false,
        chosenDistractorId: chosenVocabId,
        vocab: targetVocab,
      });
    }

    if (config.gameId === 'picture-builder') {
      playEncouragementAudio();
    } else if (nextAttemptCount >= autoAssistAfterWrongAttempts) {
      dispatch({ type: 'SET_ASSISTED', wordId: targetVocab._id });
      scheduleTimeout(() => {
        handleCorrect();
      }, 900);
    } else {
      if (nextAttemptCount >= hintAfterWrongAttempts) dispatch({ type: 'SET_ASSISTED', wordId: targetVocab._id });
      playEncouragementAudio();
    }
  }, [targetVocab, state.status, state.targetIndex, config.childId, config.preview, config.gameId, attempts, dispatch, handleCorrect, scheduleTimeout]);

  const handleReplay = useCallback(() => {
    if (targetVocab) {
      void playInstruction(phrase, targetVocab.english, targetVocab.audioUrl);
    }
  }, [targetVocab, phrase]);

  const handleRestart = useCallback(() => {
    completedOnceRef.current = false;
    completedTargetRef.current = null;
    restart();
  }, [restart]);

  useEffect(() => {
    if (state.status === 'complete' && !completedOnceRef.current) {
      completedOnceRef.current = true;
      const answers = state.targetOrder.map((wordId: string) => ({
        wordId,
        selectedId: wordId as string | null,
      }));
      onGameComplete(config.gameId, state.stars, answers);
    }
    if (state.status !== 'complete') {
      completedOnceRef.current = false;
    }
  }, [state, config.gameId, onGameComplete]);

  const practicedWords = useMemo(() => {
    const words = state.targetOrder
      .map((id: string) => config.vocabularyList.find((v) => v._id === id))
      .filter(Boolean) as typeof config.vocabularyList;
    return words.filter((word, index) => words.findIndex(item => item._id === word._id) === index);
  }, [state.targetOrder, config.vocabularyList]);

  const nextGameId = useMemo(() => {
    const games = getAvailableLessonGames(config.vocabularyList, unitNumber, lessonNumber, allowedGameIds);
    const currentIndex = games.findIndex((g) => g.id === config.gameId);
    const next = games[(currentIndex + 1) % games.length];
    return next && next.id !== config.gameId ? next.id : games.find((g) => g.id !== config.gameId)?.id;
  }, [unitNumber, lessonNumber, config.gameId, config.vocabularyList, allowedGameIds]);

  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col w-full h-full overflow-hidden bg-slate-900">
      <GameFullscreenShell
        title={definition.title}
        categoryIcon={<GameIcon gameId={config.gameId} className="w-7 h-7 sm:w-8 sm:h-8" />}
        currentIndex={state.targetIndex}
        totalTargets={state.targetOrder.length}
        stars={state.stars}
        showProgress
        showStars={state.status !== 'complete'}
        onBack={onExit}
      >
        {state.status === 'complete' ? (
          <GameCompleteScreen
            practicedWords={practicedWords}
            onPlayAgain={handleRestart}
            onHome={onExit}
            onNextGame={onNextGame && nextGameId ? () => onNextGame(nextGameId as GameId) : undefined}
          />
        ) : loadFailed || state.targetOrder.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-5 px-6 text-center text-white">
            <KokoMascot state="thinking" size="lg" interactive={false} />
            <p className="text-2xl font-black">Let’s play another time!</p>
            <button type="button" onClick={onExit} className="min-h-16 min-w-44 rounded-3xl bg-amber-300 px-8 text-xl font-black text-slate-950 shadow-lg cursor-pointer">Back</button>
          </div>
        ) : GameComponent && targetVocab ? (
          <GameComponent
            config={config}
            targetVocab={targetVocab}
            options={options}
            attemptCount={attempts}
            isAssisted={isAssisted}
            onCorrect={handleCorrect}
            onWrong={handleWrong}
            onReplayAudio={handleReplay}
            showGhostHint={attempts >= (config.gameId === 'balloon-float' || config.gameId === 'memory-match' ? 4 : 2)}
          />
        ) : (
          <div className="flex flex-col items-center justify-center gap-3 text-white">
            <div className="w-12 h-12 rounded-full border-4 border-amber-300 border-t-transparent animate-spin" />
            <p className="text-sm font-bold">Getting ready…</p>
          </div>
        )}
      </GameFullscreenShell>
    </div>,
    document.body
  );
};
