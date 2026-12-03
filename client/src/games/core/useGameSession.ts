import { useReducer, useEffect, useMemo, useRef, useState } from 'react';
import type { GameSessionState, GameCheckpoint, GameConfig, GameDefinition } from './types';
import { buildTargetSequence, getWordType, isTransparentImage } from './targetSelector';
import { vocabularyMeaning } from '../../utils/vocabularySemantics';

type GameSessionAction =
  | { type: 'START_PLAYING' }
  | { type: 'RECORD_ATTEMPT'; wordId: string; wrongVocabId?: string }
  | { type: 'SET_ASSISTED'; wordId: string }
  | { type: 'TARGET_COMPLETED'; wordId: string }
  | { type: 'RESTART_SESSION'; targetOrder: string[] }
  | { type: 'RESTORE_CHECKPOINT'; checkpoint: GameCheckpoint };

export const targetKey = (index: number, wordId: string) => `${index}:${wordId}`;
export function gameSessionReducer(state: GameSessionState, action: GameSessionAction): GameSessionState {
  if ('wordId' in action && (state.status !== 'playing' || state.targetOrder[state.targetIndex] !== action.wordId)) return state;
  const key = targetKey(state.targetIndex, state.targetOrder[state.targetIndex]);
  switch (action.type) {
    case 'START_PLAYING':
      return { ...state, status: 'playing' };

    case 'RECORD_ATTEMPT': {
      const curAttempts = state.attemptsPerTarget[key] || 0;
      const curWrongs = state.wrongVocabIdsPerTarget[key] || [];
      const updatedWrongs = action.wrongVocabId ? [...curWrongs, action.wrongVocabId] : curWrongs;

      return {
        ...state,
        attemptsPerTarget: {
          ...state.attemptsPerTarget,
          [key]: curAttempts + 1,
        },
        wrongVocabIdsPerTarget: {
          ...state.wrongVocabIdsPerTarget,
          [key]: updatedWrongs,
        },
      };
    }

    case 'SET_ASSISTED':
      return {
        ...state,
        assistedPerTarget: {
          ...state.assistedPerTarget,
          [key]: true,
        },
      };

    case 'TARGET_COMPLETED': {
      const nextIdx = state.targetIndex + 1;
      const isComplete = nextIdx >= state.targetOrder.length;
      return {
        ...state,
        targetIndex: nextIdx,
        stars: state.stars + 1,
        status: isComplete ? 'complete' : 'playing',
      };
    }

    case 'RESTART_SESSION':
      return {
        status: 'playing',
        targetOrder: action.targetOrder,
        targetIndex: 0,
        attemptsPerTarget: {},
        assistedPerTarget: {},
        wrongVocabIdsPerTarget: {},
        stars: 0,
      };

    case 'RESTORE_CHECKPOINT':
      return {
        status: 'playing',
        targetOrder: action.checkpoint.targetOrder,
        targetIndex: action.checkpoint.targetIndex,
        attemptsPerTarget: action.checkpoint.attemptsPerTarget,
        assistedPerTarget: action.checkpoint.assistedPerTarget,
        wrongVocabIdsPerTarget: action.checkpoint.wrongVocabIdsPerTarget,
        stars: action.checkpoint.stars,
      };

    default:
      return state;
  }
}

export function useGameSession(config: GameConfig, definition: GameDefinition) {
  const eligibleVocabulary = useMemo(() => config.vocabularyList.filter(v =>
    definition.supportedWordTypes.includes(getWordType(v)) &&
    (!definition.requiresImage || Boolean(v.imageUrl)) &&
    (!definition.requiresTransparentImage || isTransparentImage(v))
  ), [config.vocabularyList, definition]);
  // Memory Match creates two cards per distinct, playable lesson word. Keep
  // progress in sync with that board when a lesson contains only 3–4 words.
  const targetCount = config.gameId === 'memory-match'
    ? Math.min(5, new Set(eligibleVocabulary.map(vocabularyMeaning)).size)
    : definition.targetCountByAge[config.ageGroup] || 4;
  const [initialTargets] = useState(() =>
    config.targetOrder || buildTargetSequence(eligibleVocabulary, targetCount, definition.supportedWordTypes)
  );

  const [state, dispatch] = useReducer(gameSessionReducer, {
    status: 'playing',
    targetOrder: initialTargets,
    targetIndex: 0,
    attemptsPerTarget: {},
    assistedPerTarget: {},
    wrongVocabIdsPerTarget: {},
    stars: 0,
  });

  const cpKey = `kc_game_cp_v2_${config.childId || 'guest'}_${config.lessonId}_${config.gameId}`;
  const [hasCheckpoint, setHasCheckpoint] = useState(false);
  const skipNextSaveRef = useRef(false);

  // Kiểm tra checkpoint khi mount
  useEffect(() => {
    if (config.preview) return;
    try {
      const saved = localStorage.getItem(cpKey);
      if (saved) {
        const parsed: GameCheckpoint = JSON.parse(saved);
        if (
          parsed.lessonId === config.lessonId && parsed.attemptToken === config.attemptToken &&
          parsed.gameId === config.gameId &&
          parsed.childId === (config.childId || 'guest') &&
          Array.isArray(parsed.targetOrder) && Number.isInteger(parsed.targetIndex) && parsed.targetIndex >= 0 &&
          parsed.targetIndex < parsed.targetOrder.length &&
          parsed.targetOrder.length === initialTargets.length &&
          (!config.targetOrder || parsed.targetOrder.every((id, index) => id === config.targetOrder![index]))
        ) {
          // Lọc các từ bị xóa hoặc đã thay đổi
          const activeIds = new Set(eligibleVocabulary.map(v => v._id));
          const completedIds = parsed.targetOrder.slice(0, parsed.targetIndex).filter(id => activeIds.has(id));
          const remainingIds = parsed.targetOrder.slice(parsed.targetIndex).filter(id => activeIds.has(id));
          if (completedIds.length === parsed.targetIndex && remainingIds.length === parsed.targetOrder.length - parsed.targetIndex) {
            skipNextSaveRef.current = true;
            setHasCheckpoint(true);
            dispatch({
              type: 'RESTORE_CHECKPOINT',
              checkpoint: {
                ...parsed,
                targetOrder: parsed.targetOrder,
                targetIndex: completedIds.length,
                attemptsPerTarget: parsed.attemptsPerTarget || {},
                assistedPerTarget: parsed.assistedPerTarget || {},
                wrongVocabIdsPerTarget: parsed.wrongVocabIdsPerTarget || {},
                stars: completedIds.length,
              },
            });
            return;
          }
        }
      }
    } catch (e) {
      console.warn('Failed to parse game checkpoint:', e);
    }
  }, [cpKey, config.lessonId, config.gameId, config.preview, config.attemptToken, config.childId, config.targetOrder, eligibleVocabulary, initialTargets.length]);

  // Tự động lưu checkpoint khi chuyển targetIndex
  useEffect(() => {
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }
    if (config.preview) return;
    if (state.status === 'playing' && state.targetOrder.length > 0) {
      const cp: GameCheckpoint = {
        attemptToken: config.attemptToken,
        gameId: config.gameId,
        lessonId: config.lessonId,
        childId: config.childId || 'guest',
        targetOrder: state.targetOrder,
        targetIndex: state.targetIndex,
        attemptsPerTarget: state.attemptsPerTarget,
        assistedPerTarget: state.assistedPerTarget,
        wrongVocabIdsPerTarget: state.wrongVocabIdsPerTarget,
        stars: state.stars,
        timestamp: Date.now(),
      };
      try {
        localStorage.setItem(cpKey, JSON.stringify(cp));
      } catch {}
    } else if (state.status === 'complete') {
      try {
        localStorage.removeItem(cpKey);
      } catch {}
    }
  }, [state, cpKey, config]);

  const currentWordId = state.targetOrder[state.targetIndex];
  const targetVocab = config.vocabularyList.find(v => v._id === currentWordId);
  const key = targetKey(state.targetIndex, currentWordId);
  const attempts = currentWordId ? state.attemptsPerTarget[key] || 0 : 0;
  const isAssisted = currentWordId ? !!state.assistedPerTarget[key] : false;

  return {
    state,
    targetVocab,
    attempts,
    isAssisted,
    dispatch,
    hasCheckpoint,
    restart: () => {
      setHasCheckpoint(false);
      const newSeq = config.targetOrder || buildTargetSequence(eligibleVocabulary, targetCount, definition.supportedWordTypes);
      dispatch({ type: 'RESTART_SESSION', targetOrder: newSeq });
    },
  };
}
