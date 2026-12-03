import React, { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { topicsApi, vocabularyApi } from '../../services/api';
import type { Topic, Vocabulary } from '../../types';
import { sfx, stopWordAudio } from '../../utils/audio';
import { ScreenShell } from '../../components/layout/ScreenShell';
import { topicArt } from '../../utils/learningArt';
import { ExploreSceneStage } from '../../components/child/lesson/ExploreSceneStage';
import { Stage2PracticeFlow } from '../../components/child/lesson/Stage2PracticeFlow';
import { GamesTab, REQUIRED_GAMES_TO_COMPLETE } from '../../games/hub/GamesTab';
import { GameRunner } from '../../games/core/GameRunner';
import type { GameId } from '../../games/core/types';
import { LockedStageDialog } from '../../components/child/lesson/LockedStageDialog';
import { ParentInfoDrawer } from '../../components/child/lesson/ParentInfoDrawer';

const cache = {
  getItem(key: string) { try { return localStorage.getItem(key); } catch { return null; } },
  setItem(key: string, value: string) { try { localStorage.setItem(key, value); } catch { /* UI cache only */ } },
};

export const TopicDetailPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();

  const childId = (user as any)?.id || (user as any)?._id || 'guest';
  const childAge = user?.ageGroupCode || '3-4';

  const [topic, setTopic] = useState<Topic | null>(null);
  const [topicVocabs, setTopicVocabs] = useState<Vocabulary[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeStage, setActiveStage] = useState<1 | 2 | 3>(1);
  const [stage1Completed, setStage1Completed] = useState(false);
  const [stage2Completed, setStage2Completed] = useState(false);
  const [completedGames, setCompletedGames] = useState<string[]>([]);
  const [activeGameId, setActiveGameId] = useState<GameId | null>(null);
  const [lockedStage, setLockedStage] = useState<1 | 2 | 3 | null>(null);
  const [showParentDrawer, setShowParentDrawer] = useState(false);

  const lockedStageTriggerRef = useRef<HTMLElement | null>(null);
  const stageButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!user) {
      navigate('/login');
      return;
    }

    const loadTopicData = async () => {
      try {
        if (!slug) return;
        setLoading(true);

        const res = await topicsApi.getTopicById(slug);
        let currentTopic: Topic | null = null;
        if (res.success && res.data) {
          currentTopic = res.data;
          setTopic(currentTopic);
        }

        if (currentTopic?._id) {
          const tid = currentTopic._id;
          const s1 = cache.getItem(`kc_topic_stage1_${childId}_${tid}`) === 'true';
          const s2 = cache.getItem(`kc_topic_stage2_${childId}_${tid}`) === 'true';
          const gamesRaw = cache.getItem(`kc_topic_stage3_games_${childId}_${tid}`);
          const games = gamesRaw ? JSON.parse(gamesRaw) : [];

          setStage1Completed(s1);
          setStage2Completed(s2);
          setCompletedGames(Array.isArray(games) ? games : []);

          if (s2) setActiveStage(3);
          else if (s1) setActiveStage(2);
          else setActiveStage(1);

          const vRes = await vocabularyApi.getVocabulary(childAge, undefined, tid);
          if (vRes.success && Array.isArray(vRes.data) && vRes.data.length > 0) {
            setTopicVocabs(vRes.data.slice(0, 10));
          } else {
            const searchRes = await vocabularyApi.getVocabulary(childAge, currentTopic.englishName);
            if (searchRes.success && Array.isArray(searchRes.data) && searchRes.data.length > 0) {
              setTopicVocabs(searchRes.data.slice(0, 10));
            }
          }
        }
      } catch (err) {
        console.error('Failed to load topic flashcards:', err);
      } finally {
        setLoading(false);
      }
    };

    loadTopicData();
  }, [slug, user, navigate, childAge, childId]);

  const getBookTitle = (code?: string) => {
    if (code === '5-6') return 'Sách Book 3 (5–6 tuổi)';
    if (code === '4-5') return 'Sách Book 2 (4–5 tuổi)';
    return 'Sách Book 1 (3–4 tuổi)';
  };

  const isStage3Completed = completedGames.length >= REQUIRED_GAMES_TO_COMPLETE;
  const stageCompletedMap = [stage1Completed, stage2Completed, isStage3Completed];
  const stageLockedMap = [false, !stage1Completed, !stage2Completed];

  const stageInfo: Record<number, { active: string; icon: string; name: string }> = {
    1: { active: 'bg-emerald-500 ring-emerald-300', icon: '🔍', name: 'Khám phá' },
    2: { active: 'bg-sky-500 ring-sky-300', icon: '📖', name: 'Luyện tập' },
    3: { active: 'bg-purple-500 ring-purple-300', icon: '🎮', name: 'Vui chơi' },
  };

  const handleSelectStage = (stage: 1 | 2 | 3) => {
    if (stage >= 2 && !stage1Completed) {
      lockedStageTriggerRef.current = stageButtonRefs.current[stage - 1];
      setLockedStage(stage);
      return;
    }
    if (stage >= 3 && !stage2Completed) {
      lockedStageTriggerRef.current = stageButtonRefs.current[stage - 1];
      setLockedStage(stage);
      return;
    }
    sfx.playPop();
    stopWordAudio();
    setActiveGameId(null);
    setLockedStage(null);
    setActiveStage(stage);
  };

  const handleCompleteStage1 = () => {
    sfx.playSuccess();
    setStage1Completed(true);
    if (topic?._id) {
      cache.setItem(`kc_topic_stage1_${childId}_${topic._id}`, 'true');
    }
    setActiveStage(2);
  };

  const handleCompleteStage2 = async () => {
    sfx.playSuccess();
    setStage2Completed(true);
    if (topic?._id) {
      cache.setItem(`kc_topic_stage2_${childId}_${topic._id}`, 'true');
    }
    setActiveStage(3);
    return null;
  };

  const handleGameCompleted = (gameId: string) => {
    const nextCompleted = Array.from(new Set([...completedGames, gameId]));
    setCompletedGames(nextCompleted);
    if (topic?._id) {
      cache.setItem(`kc_topic_stage3_games_${childId}_${topic._id}`, JSON.stringify(nextCompleted));
    }
  };

  const titleBarElement = (
    <div className="w-full flex items-center justify-between gap-2 bg-white/95 backdrop-blur-md px-2.5 sm:px-4 py-1.5 rounded-2xl border-2 border-amber-200/80 shadow-2xs">
      {/* LEFT: Back button + Topic title */}
      <div className="flex items-center gap-2 min-w-0 max-w-[150px] sm:max-w-[200px] md:max-w-[240px]">
        <button
          onClick={() => {
            sfx.playPop();
            navigate('/?tab=topics');
          }}
          aria-label="Quay lại danh sách chủ đề"
          className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-slate-50 hover:bg-amber-100 border-2 border-slate-200 flex items-center justify-center text-slate-700 cursor-pointer shadow-2xs active:scale-95 transition-all shrink-0"
        >
          <ArrowLeft className="w-5 h-5 stroke-[2.5]" />
        </button>

        <img
          src={topic?.imageUrl || topicArt(topic?.slug)}
          alt=""
          className="w-9 h-9 sm:w-10 sm:h-10 object-cover rounded-xl shrink-0 hidden xs:block border border-amber-200"
        />
        <div className="min-w-0 truncate">
          <h1 className="text-xs sm:text-sm font-black text-slate-800 truncate leading-tight">
            {topic?.englishName || 'Chủ đề từ vựng'}
          </h1>
          <p className="truncate text-[10px] font-bold leading-tight text-indigo-700 sm:text-xs">
            {topic?.vietnameseName || getBookTitle(childAge)}
          </p>
        </div>
      </div>

      {/* CENTER: 3 Stages */}
      <div className="flex-1 flex items-center justify-center gap-1 sm:gap-2 px-1 max-w-xl">
        {[1, 2, 3].map((stage) => {
          const done = stageCompletedMap[stage - 1];
          const locked = stageLockedMap[stage - 1];
          const isActive = activeStage === stage;
          const info = stageInfo[stage];

          return (
            <button
              key={stage}
              ref={(element) => { stageButtonRefs.current[stage - 1] = element; }}
              onClick={() => handleSelectStage(stage as 1 | 2 | 3)}
              aria-label={`Chặng ${stage}: ${info.name}${done ? ' — Đã xong' : locked ? ' — Đang khóa' : isActive ? ' — Đang học' : ''}`}
              title={`Chặng ${stage}: ${info.name}`}
              className={`
                min-w-0 h-14 px-1 sm:px-3 rounded-xl flex flex-1 sm:flex-none flex-col sm:flex-row items-center justify-center gap-0 sm:gap-1.5
                cursor-pointer transition-all active:scale-95 border-2 relative select-none
                ${isActive
                  ? `${info.active} border-white text-white shadow-md ring-3 animate-soft-bounce z-10 scale-105`
                  : done
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100 shadow-2xs'
                  : locked
                  ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed opacity-65'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100 shadow-2xs'
                }
              `}
            >
              <span className="text-xl sm:text-2xl leading-none shrink-0">
                {locked ? '🔒' : info.icon}
              </span>
              <div className="flex flex-col items-center sm:items-start text-center sm:text-left leading-tight min-w-0">
                <span className={`text-xs sm:text-sm font-black uppercase tracking-wide ${isActive ? 'text-white/90' : 'text-slate-600'}`}>
                  Chặng {stage}
                </span>
                <span className={`text-[13px] sm:text-base font-black truncate ${isActive ? 'text-white' : ''}`}>
                  {info.name}
                </span>
              </div>

              {done && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 border-2 border-white text-white flex items-center justify-center text-[9px] font-black shadow-xs">
                  ✓
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* RIGHT: Parent button */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={() => { sfx.playPop(); setShowParentDrawer(true); }}
          aria-label="Thông tin phụ huynh"
          title="Góc phụ huynh"
          className="h-10 sm:h-11 min-w-10 sm:min-w-11 px-2 rounded-xl bg-indigo-100 hover:bg-indigo-200 border-2 border-indigo-300 flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs active:scale-95 transition-all shrink-0 text-base"
        >
          👨‍👩‍👧
          <span className="text-[11px] sm:text-xs font-black text-indigo-950 whitespace-nowrap">Phụ huynh</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <ScreenShell titleBar={titleBarElement}>
        {loading ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-3">
            <div className="w-12 h-12 border-4 border-amber-400 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm font-bold text-slate-600">Đang chuẩn bị phòng học chủ đề...</p>
          </div>
        ) : topicVocabs.length === 0 ? (
          <div className="w-full h-full flex items-center justify-center">
            <div className="bg-white rounded-3xl p-8 text-center border-4 border-dashed border-amber-200 max-w-sm">
              <p className="font-black text-slate-600 text-base">
                Chủ đề này chưa có từ vựng cho lứa tuổi {childAge}.
              </p>
            </div>
          </div>
        ) : (
          <div className="w-full h-full min-h-0 flex flex-col gap-2 overflow-hidden">
            <div className="flex-1 min-h-0 w-full overflow-hidden flex flex-col">
              {/* STAGE 1: KHÁM PHÁ */}
              {activeStage === 1 && (
                <ExploreSceneStage
                  key={`topic-s1-${topic?._id}`}
                  vocabulary={topicVocabs}
                  bigQuestion={`What do we learn in ${topic?.englishName || 'this topic'}?`}
                  storyTitle={topic?.englishName}
                  onComplete={handleCompleteStage1}
                />
              )}

              {/* STAGE 2: LUYỆN TẬP */}
              {activeStage === 2 && (
                <div className="w-full h-full min-h-0 flex flex-col overflow-hidden">
                  <Stage2PracticeFlow
                    key={`topic-s2-${topic?._id}`}
                    vocabulary={topicVocabs}
                    distractorVocabulary={[]}
                    lessonId={`topic_${topic?._id || slug}`}
                    stage2Completed={stage2Completed}
                    ageGroup={user?.ageGroupCode}
                    onBackToStage1={() => setActiveStage(1)}
                    onComplete={handleCompleteStage2}
                  />
                </div>
              )}

              {/* STAGE 3: VUI CHƠI */}
              {activeStage === 3 && (
                <div className="relative flex flex-col flex-1 min-h-0 w-full h-full overflow-hidden">
                  {activeGameId ? (
                    <GameRunner
                      key={activeGameId}
                      config={{
                        unitId: topic?._id || 'topic',
                        lessonId: `topic_${topic?._id || slug}`,
                        gameId: activeGameId,
                        vocabularyList: topicVocabs,
                        distractorPool: [],
                        ageGroup: childAge,
                        childId,
                      }}
                      onExit={() => setActiveGameId(null)}
                      onGameComplete={(gameId) => handleGameCompleted(gameId)}
                      onNextGame={(nextId) => setActiveGameId(nextId as GameId)}
                    />
                  ) : (
                    <GamesTab
                      vocabularyList={topicVocabs}
                      completedGameIds={completedGames}
                      isStage3Completed={isStage3Completed}
                      onSelectGame={(gameId) => {
                        sfx.playPop();
                        setActiveGameId(gameId as GameId);
                      }}
                    />
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </ScreenShell>

      <ParentInfoDrawer
        isOpen={showParentDrawer}
        onClose={() => setShowParentDrawer(false)}
        lessonTitle={topic?.englishName}
        vocabulary={topicVocabs}
      />

      {lockedStage && (
        <LockedStageDialog
          currentStage={activeStage}
          onContinue={() => {
            setLockedStage(null);
            window.setTimeout(() => lockedStageTriggerRef.current?.focus(), 0);
          }}
          onClose={() => {
            setLockedStage(null);
            window.setTimeout(() => lockedStageTriggerRef.current?.focus(), 0);
          }}
        />
      )}
    </>
  );
};
