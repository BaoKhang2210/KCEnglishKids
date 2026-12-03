import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Check,
  Droplets,
  LockKeyhole,
  Sparkles,
  Star,
  Trophy,
  Compass,
  ArrowRight,
  Gift,
  X
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useRewards } from '../../context/RewardContext';
import { api, topicsApi, lessonsApi, vocabularyApi, streakApi, vocabReviewApi } from '../../services/api';
import type { Topic, Vocabulary, RewardChest, ChildStreakData } from '../../types';
import { ChildHeader } from '../../components/child/ChildHeader';
import { ChildRecognitions } from '../../components/child/ChildRecognitions';
import { ChildBottomNav } from '../../components/child/ChildBottomNav';
import { KokoMascot } from '../../components/child/KokoMascot';
import { ChildArcadeSection } from '../../components/child/ChildArcadeSection';
import { ChildVocabNotebookSection } from '../../components/child/ChildVocabNotebookSection';
import { ChildVideoLibrarySection } from '../../components/child/video/ChildVideoLibrarySection';
import { ChildLearningDiarySection } from '../../components/child/ChildLearningDiarySection';
import { StarCollectionSection } from '../../components/child/StarCollectionSection';
import { ChestShelfModal, type ShelfUnit } from '../../components/child/ChestShelfModal';
import { ChestRevealModal } from '../../components/child/ChestRevealModal';
import { DailyStreakBanner } from '../../components/child/DailyStreakBanner';
import { DailyStreakModal } from '../../components/child/DailyStreakModal';
import { ALL_BADGES, evaluateBadge, getBadgeProgress } from '../../data/badges';
import { getReqUnitLabel } from '../../data/labels';
import { ALL_STICKERS } from '../../data/stickers';
import { sfx } from '../../utils/audio';
import { vocabMasteryService } from '../../services/vocabMasteryService';
import { BadgeShowcaseModal } from '../../components/child/BadgeShowcaseModal';
import { CuteRosetteMedal } from '../../components/child/CuteRosetteMedal';
import { CuteStickerCard } from '../../components/child/CuteStickerCard';
import { StickerShowcaseModal } from '../../components/child/StickerShowcaseModal';
import { topicArt } from '../../utils/learningArt';
import { JourneyRoadmap } from '../../components/child/JourneyRoadmap';
import { motion } from 'motion/react';


interface CurriculumLesson {
  _id: string;
  lessonNumber: number;
  title: string;
  vietnameseTitle?: string;
  vocabularyItems?: any[];
  activityCount?: number;
  completed: boolean;
  unlocked?: boolean;
  stars: number;
  stages?: {
    stage1: { completed: boolean; stars?: number; unlocked: boolean };
    stage2: { completed: boolean; stars?: number; unlocked: boolean };
    stage3: { completed: boolean; stars?: number; completedGames?: number; requiredGames?: number; unlocked: boolean };
  };
}

function hasLessonStageProgress(lesson?: CurriculumLesson | null): boolean {
  if (!lesson) return false;
  return Boolean(
    (lesson.stars || 0) > 0 ||
    lesson.stages?.stage1?.completed ||
    lesson.stages?.stage2?.completed ||
    lesson.stages?.stage3?.completed ||
    (lesson.stages?.stage3?.completedGames || 0) > 0
  );
}

interface CurriculumUnit {
  _id: string;
  unitNumber: number;
  bigQuestion?: string;
  storyTitle?: string;
  topic?: any;
  topicSlug?: string;
  topicName?: string;
  topicVietnameseName?: string;
  topicIcon?: string;
  topicColor?: string;
  lessons: CurriculumLesson[];
  totalLessons: number;
  completedLessons: number;
  isCompleted: boolean;
}

// Unit theme palettes shared by the roadmap modal and the unit cards.
const UNIT_THEMES = [
  {
    themeName: 'Đảo Đồ Chơi & Trường Học',
    tag: 'Trường Mầm Non',
    bgGradient: 'from-amber-50 via-white to-orange-50/50',
    border: 'border-amber-300',
    headerBadge: 'bg-amber-100 text-amber-900 border-amber-300',
    accentEmoji: '🎒'
  },
  {
    themeName: 'Vương Quốc Thú Cưng Đáng Yêu',
    tag: 'Khám Phá Muôn Loài',
    bgGradient: 'from-emerald-50 via-white to-teal-50/50',
    border: 'border-emerald-300',
    headerBadge: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    accentEmoji: '🐶'
  },
  {
    themeName: 'Khu Vườn Bánh Ngọt & Trái Cây',
    tag: 'Món Ngon Cho Bé',
    bgGradient: 'from-rose-50 via-white to-orange-50/50',
    border: 'border-rose-300',
    headerBadge: 'bg-rose-100 text-rose-900 border-rose-300',
    accentEmoji: '🍎'
  },
  {
    themeName: 'Xứ Sở Đồ Chơi Kỳ Diệu',
    tag: 'Thế Giới Tuổi Thơ',
    bgGradient: 'from-purple-50 via-white to-pink-50/50',
    border: 'border-purple-300',
    headerBadge: 'bg-purple-100 text-purple-900 border-purple-300',
    accentEmoji: '🧸'
  },
  {
    themeName: 'Thung Lũng Cỏ Cây Tự Nhiên',
    tag: 'Thiên Nhiên Xanh',
    bgGradient: 'from-teal-50 via-white to-cyan-50/50',
    border: 'border-teal-300',
    headerBadge: 'bg-teal-100 text-teal-900 border-teal-300',
    accentEmoji: '🌳'
  },
  {
    themeName: 'Tổ Ấm Ngôi Nhà Hạnh Phúc',
    tag: 'Gia Đình Yêu Thương',
    bgGradient: 'from-yellow-50 via-white to-amber-50/50',
    border: 'border-amber-300',
    headerBadge: 'bg-yellow-100 text-yellow-900 border-yellow-300',
    accentEmoji: '🏡'
  }
];

export const ChildHomePage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  // Active Tab
  const activeTab = params.get('tab') || 'path';
  const ageCode = user?.ageGroupCode || '3-4';

  // Data States
  const [units, setUnits] = useState<CurriculumUnit[]>([]);
  const [ageTopics, setAgeTopics] = useState<Topic[]>([]);
  const [vocabularyList, setVocabularyList] = useState<Vocabulary[]>([]);
  const [dueWordCount, setDueWordCount] = useState(0);
  const [loading, setLoading] = useState(true);

  // §1.2 — Reward chest flow (Màn 1: kệ rương, Màn 2: mở quà)
  const { rewards, loading: rewardsLoading, error: rewardsError, refresh: refreshRewards } = useRewards();
  const [showChestShelf, setShowChestShelf] = useState(false);
  const [revealingChest, setRevealingChest] = useState<RewardChest | null>(null);

  // Unit Journey Stepping Stones Modal State
  const [selectedUnitModal, setSelectedUnitModal] = useState<{
    unit: CurriculumUnit;
    unitIndex: number;
    theme: any;
    isUnitUnlocked: boolean;
  } | null>(null);

  // Badges Category filter state
  const [badgeCategory, setBadgeCategory] = useState<'all' | 'journey' | 'stars' | 'skills'>('all');
  const [rewardTab, setRewardTab] = useState<'badges' | 'stickers' | 'stars'>('stars');
  const [showcaseBadge, setShowcaseBadge] = useState<any>(null);
  const [selectedSticker, setSelectedSticker] = useState<any>(null);
  const [stickerRarityFilter, setStickerRarityFilter] = useState<'all' | 'common' | 'rare' | 'epic' | 'legendary'>('all');

  // Daily Streak Data & Modal
  const [streakData, setStreakData] = useState<ChildStreakData | null>(null);
  const [showStreakModal, setShowStreakModal] = useState(false);

  // 5-minute daily home review summary
  const [homeReviewSummary, setHomeReviewSummary] = useState<{
    lessonId?: string;
    lessonTitle?: string;
    lessonVietnameseTitle?: string;
    teacherName?: string;
    classroomName?: string;
    completedToday?: boolean;
  } | null>(null);

  // Friendly Sequential Gatekeeper Toast State

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = React.useRef<any>(null);

  const handleLockedClick = (msg: string) => {
    sfx.playPop();
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastMessage(msg);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 3500);
  };

  // Load all required data strictly scoped by the child's age group
  useEffect(() => {
    if (!user) {
      navigate('/login');
      return;
    }

    const loadAll = async () => {
      try {
        setLoading(true);
        const childId = (user as any).id || (user as any)._id;

        // Fetch curriculum path, topics, and vocabulary for this child's age group.
        const [pathRes, topicsRes, vocabRes] = await Promise.all([
          lessonsApi.getCurriculumPath(ageCode, childId),
          topicsApi.getTopics(ageCode), // Scoped strictly to child's age
          vocabularyApi.getVocabulary(ageCode), // Scoped strictly to child's age
        ]);

        if (pathRes.success && Array.isArray(pathRes.data)) {
          setUnits(pathRes.data);
          try {
            const journeyVocabs: any[] = [];
            pathRes.data.forEach((unit: CurriculumUnit, unitIdx: number) => {
              const isUnitAccessible = unitIdx === 0 || !!pathRes.data[unitIdx - 1]?.isCompleted;
              (unit.lessons || []).forEach((lesson: CurriculumLesson, lessonIdx: number) => {
                const isLessonAccessible = isUnitAccessible && (
                  lesson.completed ||
                  lesson.unlocked ||
                  hasLessonStageProgress(lesson) ||
                  lessonIdx === 0 ||
                  !!unit.lessons[lessonIdx - 1]?.completed
                );
                if ((lesson.completed || isLessonAccessible) && Array.isArray(lesson.vocabularyItems)) {
                  lesson.vocabularyItems.forEach(v => {
                    if (v && (v._id || v.word || v.english)) journeyVocabs.push(v);
                  });
                }
              });
            });
            if (journeyVocabs.length > 0) {
              vocabMasteryService.registerJourneyWords(childId, journeyVocabs);
            }
          } catch (e) {
            console.warn('Could not register journey words into mastery service:', e);
          }
        }
        if (topicsRes.success) setAgeTopics(topicsRes.data);
        if (vocabRes.success) setVocabularyList(vocabRes.data);
        // Fetch daily learning streak
        if (childId) {
          try {
            const streakRes = await streakApi.getStreak(childId);
            if (streakRes.success && streakRes.data) {
              setStreakData(streakRes.data);
            }
          } catch (stErr) {
            console.warn('Could not fetch daily streak:', stErr);
          }
          // Fetch 5-minute home review status (strictly for lessons taught on class)
          api.get(`/children/${childId}/home-practice`)
            .then((res: any) => {
              const rev = res.data?.homeReview;
              if (rev && rev.lessonId) {
                setHomeReviewSummary({
                  lessonId: rev.lessonId,
                  lessonTitle: rev.lessonTitle,
                  lessonVietnameseTitle: rev.lessonVietnameseTitle,
                  teacherName: rev.teacherName,
                  classroomName: rev.classroomName,
                  completedToday: Boolean(rev.completedToday || rev.isCompleted)
                });
              } else {
                setHomeReviewSummary(null);
              }
            })
            .catch(() => {
              setHomeReviewSummary(null);
            });

          try {
            const dueRes = await vocabReviewApi.getDue(childId, 1);
            setDueWordCount(Number(dueRes.data?.total) || 0);
          } catch {
            /* The notebook shows its own retry state. */
          }
        }
      } catch (err) {
        console.error('Failed to load child home data:', err);
      } finally {
        setLoading(false);
      }
    };

    loadAll();
  }, [ageCode, navigate, user]);


  // §1.2.11 — refresh reward state whenever the child returns to the home page
  useEffect(() => {
    refreshRewards();
  }, [refreshRewards]);

  // The star ledger is the source for journey stars; rewards.totalStars includes home practice & classroom stars.
  const ledger = rewards?.starLedger;
  const totalStars = rewards?.totalStars ?? (ledger?.totalStars ?? 0);
  const completedLessons = rewards?.completedLessons ?? ledger?.completedLessons ?? 0;
  const totalUnits = ledger?.units.length ?? units.length;
  const completedUnits = rewards?.completedUnits ?? ledger?.completedUnits ?? 0;
  const ledgerCompletedUnits = ledger?.completedUnits ?? 0;
  const ledgerUnitsById = new Map((ledger?.units || []).map(unit => [unit.id, unit]));
  const displayUnits = units.map(unit => {
    const starUnit = ledgerUnitsById.get(String(unit._id));
    if (!starUnit) return { ...unit, lessons: unit.lessons.map(lesson => ({ ...lesson, stars: lesson.stars || 0 })) };
    const lessonsById = new Map(starUnit.lessons.map(lesson => [lesson.id, lesson]));
    return {
      ...unit,
      isCompleted: starUnit.completed,
      lessons: unit.lessons.map(lesson => {
        const starLesson = lessonsById.get(String(lesson._id));
        return starLesson
          ? {
            ...lesson,
            completed: starLesson.completed,
            unlocked: starLesson.unlocked,
            stars: starLesson.stars,
            stages: starLesson.stages
          }
          : lesson;
      })
    };
  });

  // §1.2.16 — stickers are only granted by server chests (+ starter sticker)
  const unlockedStickers = React.useMemo(
    () => Array.from(new Set<string>(['st_star', ...(rewards?.grantedStickerIds || [])])),
    [rewards]
  );

  // Màn 1 — shelf data: every unit becomes a chest
  const shelfUnits: ShelfUnit[] = displayUnits.map(u => ({
    _id: u._id,
    unitNumber: u.unitNumber,
    topicName: u.topicName,
    completedLessons: u.lessons.filter(l => l.completed).length,
    totalLessons: u.lessons.length,
    isCompleted: u.isCompleted
  }));

  const goTab = (tab: string) => {
    navigate(tab === 'path' ? '/' : `/?tab=${tab}`);
  };

  const getBookBadgeText = (code: string) => {
    if (code === '5-6') return 'Book 3 • Lớp Lá (5–6 tuổi)';
    if (code === '4-5') return 'Book 2 • Lớp Chồi (4–5 tuổi)';
    return 'Book 1 • Lớp Mầm (3–4 tuổi)';
  };

  return (
    <div className="h-screen overflow-hidden bg-[#fffaf0] flex flex-col">
      {/* Daily Streak Banner shown upon login */}
      <DailyStreakBanner
        streakData={streakData}
        onOpenModal={() => setShowStreakModal(true)}
      />

      <div className="flex-shrink-0">
        <ChildHeader
          totalStars={totalStars}
          completedCount={completedLessons}
          activeTab={activeTab}
          streakData={streakData}
          onStreakUpdate={setStreakData}
        />
      </div>

      <main className={`flex-1 min-h-0 ${activeTab === 'vocab' ? 'overflow-hidden' : 'overflow-y-auto custom-scrollbar'}`}>
        <div className={activeTab === 'vocab' ? 'flex h-full min-h-0 w-full flex-col px-4 py-3 sm:px-8 lg:px-12' : 'w-full px-4 sm:px-8 lg:px-12 py-4 pb-28 xl:pb-12'}>
          {activeTab !== 'videos' && activeTab !== 'vocab' && activeTab !== 'diary' && activeTab !== 'history' && (
            <>
              {/* 5-MINUTE DAILY HOME PRACTICE HERO BANNER - CHỈ HIỂN THỊ KHI GIÁO VIÊN ĐÃ DẠY BÀI TRÊN LỚP */}
              {homeReviewSummary?.lessonId ? (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    sfx.playPop();
                    navigate(`/my-learning?lessonId=${homeReviewSummary.lessonId}`);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      sfx.playPop();
                      navigate(`/my-learning?lessonId=${homeReviewSummary.lessonId}`);
                    }
                  }}
                  className="relative mb-4 cursor-pointer overflow-hidden rounded-3xl border-2 border-amber-300 bg-gradient-to-r from-amber-400 via-orange-400 to-amber-500 p-4 sm:p-5 text-white shadow-md transition-all duration-300 hover:scale-[1.01] hover:shadow-lg active:scale-[0.99] group"
                >
                  <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 sm:gap-4">
                      <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center text-xl sm:text-2xl shadow-inner border border-white/30 shrink-0">
                        ⚡
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <span className="px-2 py-0.5 rounded-full text-[11px] sm:text-xs font-bold uppercase tracking-wider bg-white/25 backdrop-blur-md text-amber-50">
                            🌱 5 Phút Ôn Tập
                          </span>
                          {homeReviewSummary?.completedToday ? (
                            <span className="px-2 py-0.5 rounded-full text-[11px] sm:text-xs font-bold bg-emerald-500 text-white flex items-center gap-1 shadow-2xs">
                              <Check className="w-3.5 h-3.5 stroke-[3]" /> Đã nhận 3 sao
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[11px] sm:text-xs font-bold bg-yellow-300 text-amber-950 flex items-center gap-1 shadow-2xs">
                              <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-600" /> Thưởng +3 sao
                            </span>
                          )}
                        </div>
                        <h2 className="text-base sm:text-lg font-black text-white drop-shadow-xs">
                          {homeReviewSummary?.lessonVietnameseTitle || homeReviewSummary?.lessonTitle || 'Bài học vừa học trên lớp'}
                          {homeReviewSummary?.lessonVietnameseTitle && homeReviewSummary?.lessonTitle && (
                            <span className="text-amber-100 font-bold text-sm sm:text-base ml-1.5">
                              ({homeReviewSummary.lessonTitle})
                            </span>
                          )}
                        </h2>
                        <p className="text-xs sm:text-sm text-amber-100 font-medium">
                          {homeReviewSummary?.teacherName ? `Cô ${homeReviewSummary.teacherName} • ` : ''}
                          {homeReviewSummary?.classroomName || 'Lớp học'}
                        </p>
                      </div>
                    </div>

                    <div className="self-end sm:self-center shrink-0">
                      {homeReviewSummary?.completedToday ? (
                        <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-white text-emerald-800 font-bold text-xs sm:text-sm shadow-xs hover:bg-emerald-50 group-hover:scale-105 transition-transform">
                          Ôn lại bài <ArrowRight className="w-4 h-4" />
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-white text-orange-600 font-bold text-xs sm:text-sm shadow-xs hover:bg-yellow-50 group-hover:scale-105 transition-transform">
                          Bắt đầu ngay <ArrowRight className="w-4 h-4" />
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ) : null}
              <ChildRecognitions streakDays={streakData?.streak} />
            </>
          )}
          {/* COMPACT BANNER */}
          {activeTab !== 'vocab' && activeTab !== 'videos' && activeTab !== 'diary' && activeTab !== 'history' && <section className="relative mb-4 rounded-2xl bg-sky-700 px-5 py-5 text-white shadow-md overflow-hidden">
            <img src="/images/scenes/learning-garden-v1.png" alt="" className="absolute inset-0 w-full h-full object-cover object-[center_62%]" />
            <div className="absolute inset-0 bg-gradient-to-r from-teal-950/85 via-teal-950/55 to-teal-950/15" />
            <div className="relative z-10 flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-3">
                <div className="flex-shrink-0">
                  <KokoMascot state="waving" size="sm" interactive={false} />
                </div>
                <div>
                  <h1 className="text-lg sm:text-xl font-black tracking-tight leading-tight">
                    Chào bé {user?.name || 'yêu'}! Cùng học nào ✨
                  </h1>
                  <p className="text-amber-100 font-bold text-xs">{getBookBadgeText(ageCode)}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <div className="bg-amber-950/20 backdrop-blur-md px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 border border-white/25">
                  <Star className="w-4 h-4 text-yellow-300 fill-yellow-300" />
                  <span>{ledger ? `${totalStars} Sao` : rewardsLoading ? 'Đang tải sao…' : '— Sao'}</span>
                </div>
                <div className="bg-amber-950/20 backdrop-blur-md px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 border border-white/25">
                  <Check className="w-4 h-4 text-emerald-300 stroke-[3]" />
                  <span>{completedLessons} Lesson</span>
                </div>
                {dueWordCount > 0 && <button type="button" onClick={() => navigate('/?tab=vocab&review=1')} aria-label={`Ôn nhanh ${dueWordCount} từ đến hạn`} className="bg-sky-950/30 backdrop-blur-md px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 border border-white/25 active:scale-95">
                  <Droplets className="w-4 h-4 text-sky-200" />
                  <span>{dueWordCount} từ cần ôn</span>
                </button>}
              </div>
            </div>
          </section>}

          {loading ? (
            <div className="flex flex-col items-center justify-center py-24 gap-4">
              <div className="h-14 w-14 animate-spin rounded-full border-4 border-amber-400 border-t-transparent" />
              <p className="text-amber-800 font-black text-sm">Đang chuẩn bị hành trình học cho bé...</p>
            </div>
          ) : (
            <>
              {/* ==================== TAB 1: HÀNH TRÌNH HỌC (CURRICULUM PATH) ==================== */}
              {activeTab === 'path' && (
                <section className="space-y-10">
                  {/* Header */}
                  <div className="flex items-end justify-between flex-wrap gap-2">
                    <div>
                      <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-orange-600 bg-orange-100 px-3 py-1 rounded-full mb-1">
                        <Compass className="w-3.5 h-3.5" />
                        Hành trình khám phá theo Unit
                      </div>
                      <h2 className="text-2xl sm:text-3xl font-black text-slate-800">
                        Hành trình khám phá Unit
                      </h2>
                      <p className="text-sm font-bold text-slate-500">
                        {getBookBadgeText(ageCode)}
                      </p>
                    </div>
                    <div className="bg-amber-100 border-2 border-amber-300 px-4 py-2 rounded-2xl flex items-center gap-2 shadow-xs">
                      <Trophy className="w-5 h-5 text-amber-600" />
                      <span className="text-sm font-black text-amber-900">
                        Unit hoàn thành: {ledger ? ledgerCompletedUnits : '…'} trên {totalUnits}
                      </span>
                    </div>
                  </div>

                  {/* Board-game journey map (2026-11 redesign) */}
                  {displayUnits.length > 0 && (
                    <JourneyRoadmap
                      units={displayUnits.map((u, i) => ({
                        unitNumber: u.unitNumber,
                        topicName: u.topicName,
                        topicIcon: u.topicIcon,
                        isCompleted: !!u.isCompleted,
                        accessible: i === 0 || !!displayUnits[i - 1]?.isCompleted || !!u.isCompleted
                      }))}
                      onNodeClick={i => {
                        const roadmapUnits = displayUnits;
                        const u = roadmapUnits[i];
                        const unlocked = i === 0 || !!roadmapUnits[i - 1]?.isCompleted || !!u.isCompleted;
                        if (!unlocked) {
                          handleLockedClick(`Bé ơi, hãy hoàn thành Unit ${i} trước để mở khóa Unit ${u.unitNumber} nhé! 🎒✨`);
                          return;
                        }
                        sfx.playPop();
                        document.getElementById(`unit-card-${i}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        setSelectedUnitModal({ unit: u, unitIndex: i, theme: UNIT_THEMES[i % UNIT_THEMES.length], isUnitUnlocked: true });
                      }}
                    />
                  )}

                  {/* Units 1-9 Overview Cards */}
                  <div className="space-y-4 sm:space-y-5">
                    {displayUnits.map((unit, unitIdx) => {
                      const ledgerUnit = ledgerUnitsById.get(String(unit._id));
                      const isUnitUnlocked = !!ledgerUnit?.unlocked || !!ledgerUnit?.completed || (unitIdx === 0 || !!displayUnits[unitIdx - 1]?.isCompleted);
                      const completedLessonCount = unit.lessons.filter(l => l.completed).length;
                      const inProgressLessonCount = unit.lessons.filter(l => !l.completed && hasLessonStageProgress(l)).length;
                      const unitStarsCount = ledgerUnit?.stars ?? unit.lessons.reduce((sum, l) => sum + (l.stars || 0), 0);
                      const totalLessonCount = unit.lessons.length;

                      const theme = UNIT_THEMES[unitIdx % UNIT_THEMES.length];

                      return (
                        <motion.div
                          key={unit._id || unitIdx}
                          id={`unit-card-${unitIdx}`}
                          initial={{ opacity: 0, y: 26 }}
                          whileInView={{ opacity: 1, y: 0 }}
                          viewport={{ once: true, amount: 0.25 }}
                          transition={{ type: 'spring', stiffness: 210, damping: 24, delay: (unitIdx % 3) * 0.05 }}
                          onClick={() => {
                            if (!isUnitUnlocked) {
                              handleLockedClick(`Bé ơi, hãy hoàn thành Unit ${unitIdx} trước để mở khóa Unit ${unit.unitNumber} nhé! 🎒✨`);
                              return;
                            }
                            sfx.playPop();
                            setSelectedUnitModal({
                              unit,
                              unitIndex: unitIdx,
                              theme,
                              isUnitUnlocked
                            });
                          }}
                          className={`rounded-3xl sm:rounded-[32px] border-4 p-5 sm:p-7 shadow-md relative overflow-hidden transition-all cursor-pointer group ${!isUnitUnlocked
                            ? 'bg-slate-50/80 border-slate-200/90 opacity-75 hover:border-slate-300'
                            : `bg-gradient-to-r ${theme.bgGradient} ${theme.border} hover:shadow-xl hover:-translate-y-1`
                            }`}
                        >
                          {/* Decorative floating pastel bubbles */}
                          <div className="absolute -top-10 -right-10 w-36 h-36 bg-amber-200/20 rounded-full blur-2xl pointer-events-none" />
                          <div className="absolute -bottom-10 -left-10 w-36 h-36 bg-pink-200/20 rounded-full blur-2xl pointer-events-none" />

                          <div className="flex items-center justify-between flex-wrap gap-4 relative z-10">
                            {/* Left: Icon and details */}
                            <div className="flex items-center gap-4 sm:gap-5 min-w-0 flex-1">
                              <div
                                className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl sm:rounded-3xl flex items-center justify-center text-3xl sm:text-4xl shadow-md border-3 flex-shrink-0 transition-transform group-hover:scale-108 ${!isUnitUnlocked
                                  ? 'bg-slate-200 border-slate-300 text-slate-400 grayscale'
                                  : 'bg-white border-amber-300 shadow-amber-200/50'
                                  }`}
                              >
                                {topicArt(unit.topicSlug) ? <img src={topicArt(unit.topicSlug)} alt="" className="w-full h-full object-cover rounded-xl" /> : unit.topicIcon || theme.accentEmoji}
                              </div>
                              <div className="min-w-0 flex-1">
                                {/* Dòng 1: Status Badge (Đồng nhất Tiếng Anh, gọn gàng) */}
                                <div className="flex items-center gap-2 mb-1 flex-wrap">
                                  {!isUnitUnlocked ? (
                                    <span className="bg-slate-200 text-slate-600 text-xs font-bold px-3 py-0.5 rounded-full flex items-center gap-1.5 border border-slate-300">
                                      <LockKeyhole className="w-3.5 h-3.5" /> Locked
                                    </span>
                                  ) : unit.isCompleted ? (
                                    <span className="bg-emerald-100 text-emerald-800 text-xs font-bold px-3 py-0.5 rounded-full flex items-center gap-1.5 border border-emerald-300">
                                      <Check className="w-3.5 h-3.5 stroke-[3]" /> Completed
                                    </span>
                                  ) : (
                                    <span className="bg-amber-100 text-amber-900 text-xs font-bold px-3 py-0.5 rounded-full flex items-center gap-1.5 border border-amber-300">
                                      <Sparkles className="w-3.5 h-3.5 text-amber-600 fill-amber-500" /> Exploring
                                    </span>
                                  )}
                                </div>

                                {/* Dòng 2: Tiêu đề Unit duy nhất (Chữ to, rõ ràng chuẩn Cambridge) */}
                                <h3 className="text-xl sm:text-2xl font-black text-slate-800 font-display tracking-tight group-hover:text-amber-700 transition-colors truncate">
                                  Unit {unit.unitNumber}: {unit.topicName || unit.storyTitle || 'School'}
                                </h3>

                                {/* Dòng 3: Big Question / Subtitle đặc trưng giáo trình */}
                                <p className="text-xs sm:text-sm font-bold text-slate-600 mt-1 truncate">
                                  {unit.bigQuestion ? `💬 "${unit.bigQuestion}"` : unit.storyTitle || ''}
                                </p>
                              </div>
                            </div>

                            {/* Right: lesson completion and action (English consistent) */}
                            <div className="flex items-center gap-3 sm:gap-5 flex-shrink-0">
                              <div className="text-right">
                                <span className="text-xs sm:text-sm font-black text-slate-700 block" aria-label={ledger && totalLessonCount ? `${completedLessonCount} trên ${totalLessonCount} bài học hoàn thành` : undefined}>
                                  {ledger ? totalLessonCount ? `${completedLessonCount}/${totalLessonCount} Lessons` : '0 Lessons' : rewardsLoading ? 'Loading…' : `${completedLessonCount}/${totalLessonCount} Lessons`}
                                </span>
                                {isUnitUnlocked && (inProgressLessonCount > 0 || unitStarsCount > 0) && (
                                  <div className="mt-1 flex items-center justify-end gap-1.5 flex-wrap">
                                    {inProgressLessonCount > 0 && (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-300 px-2 py-0.5 text-[11px] font-black text-amber-900">
                                        🚀 {inProgressLessonCount} In Progress
                                      </span>
                                    )}
                                    {unitStarsCount > 0 && (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-yellow-100 border border-amber-300 px-2 py-0.5 text-[11px] font-black text-amber-900">
                                        ⭐ {unitStarsCount} Stars
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>

                              <button
                                type="button"
                                className={`btn-3d-amber py-2.5 sm:py-3 px-4 sm:px-5 rounded-2xl text-xs sm:text-sm font-black flex items-center gap-2 shadow-sm transition-transform ${!isUnitUnlocked ? 'opacity-60 grayscale' : 'group-hover:scale-105'
                                  }`}
                              >
                                <span>{isUnitUnlocked ? 'Explore Unit' : 'Locked'}</span>
                                <ArrowRight className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* ==================== TAB 2: CHỦ ĐỀ CỦA BÉ THEO LỚP ==================== */}
              {activeTab === 'topics' && (
                <section className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                    <div>
                      <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-emerald-700 bg-emerald-100 px-3 py-1 rounded-full mb-1">
                        <Sparkles className="w-3.5 h-3.5" />
                        Chủ đề theo lứa tuổi bé
                      </div>
                      <h2 className="text-2xl sm:text-3xl font-black text-slate-800">
                        Chủ đề học tập của bé ({ageTopics.length} chủ đề)
                      </h2>
                      <p className="text-sm font-bold text-slate-500">
                        Được thiết kế chuẩn riêng biệt cho lứa tuổi {ageCode} tuổi ({getBookBadgeText(ageCode)}).
                      </p>
                    </div>

                    <div className="bg-emerald-100 border-2 border-emerald-300 px-4 py-2 rounded-2xl flex items-center gap-2 shadow-xs">
                      <span className="text-xs font-black text-emerald-900">
                        {getBookBadgeText(ageCode)}
                      </span>
                    </div>
                  </div>

                  {/* Topics Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 sm:gap-6">
                    {ageTopics.map((topic, idx) => {
                      const TOPIC_PALETTES = [
                        { bg: 'from-amber-50 to-orange-50/70', border: 'border-amber-300 hover:border-amber-400', badge: 'bg-amber-100 text-amber-900', iconBg: 'bg-amber-100/90 text-amber-900', btn: 'text-amber-700 group-hover:text-amber-800' },
                        { bg: 'from-emerald-50 to-teal-50/70', border: 'border-emerald-300 hover:border-emerald-400', badge: 'bg-emerald-100 text-emerald-900', iconBg: 'bg-emerald-100/90 text-emerald-900', btn: 'text-emerald-700 group-hover:text-emerald-800' },
                        { bg: 'from-sky-50 to-blue-50/70', border: 'border-sky-300 hover:border-sky-400', badge: 'bg-sky-100 text-sky-900', iconBg: 'bg-sky-100/90 text-sky-900', btn: 'text-sky-700 group-hover:text-sky-800' },
                        { bg: 'from-purple-50 to-pink-50/70', border: 'border-purple-300 hover:border-purple-400', badge: 'bg-purple-100 text-purple-900', iconBg: 'bg-purple-100/90 text-purple-900', btn: 'text-purple-700 group-hover:text-purple-800' },
                        { bg: 'from-rose-50 to-orange-50/70', border: 'border-rose-300 hover:border-rose-400', badge: 'bg-rose-100 text-rose-900', iconBg: 'bg-rose-100/90 text-rose-900', btn: 'text-rose-700 group-hover:text-rose-800' },
                        { bg: 'from-teal-50 to-cyan-50/70', border: 'border-teal-300 hover:border-teal-400', badge: 'bg-teal-100 text-teal-900', iconBg: 'bg-teal-100/90 text-teal-900', btn: 'text-teal-700 group-hover:text-teal-800' },
                      ];
                      const pal = TOPIC_PALETTES[idx % TOPIC_PALETTES.length];

                      return (
                        <button
                          key={topic._id}
                          type="button"
                          onClick={() => {
                            sfx.playPop();
                            navigate(`/topics/${topic.slug}`);
                          }}
                          className={`card-kid bg-gradient-to-b ${pal.bg} rounded-[32px] border-4 ${pal.border} p-6 text-left shadow-md hover:shadow-2xl hover:-translate-y-1.5 transition-all cursor-pointer flex flex-col justify-between group min-h-[260px] sm:min-h-[280px] relative overflow-hidden`}
                        >
                          {/* Decorative floating highlight */}
                          <div className="absolute -top-10 -right-10 w-28 h-28 bg-white/60 rounded-full blur-xl pointer-events-none" />

                          {/* Top Badges */}
                          <div className="w-full flex items-center justify-between gap-2 mb-3 relative z-10">
                            <span className={`text-xs font-black uppercase px-3 py-1 rounded-full border border-black/5 shadow-2xs ${pal.badge}`}>
                              {ageCode} tuổi
                            </span>
                            <span className="text-xs font-black text-slate-500 bg-white/90 backdrop-blur-xs px-3 py-1 rounded-full border border-slate-200/80 shadow-2xs">
                              {topic.lessonCount || 0} Lesson
                            </span>
                          </div>

                          {/* Main Center Icon & Topic Info */}
                          <div className="my-2 flex flex-col items-center text-center w-full relative z-10">
                            <div className={`w-20 h-20 sm:w-24 sm:h-24 rounded-3xl ${pal.iconBg} border-2 border-white shadow-md flex items-center justify-center text-5xl sm:text-6xl group-hover:scale-115 transition-transform duration-300 mb-3`}>
                              <img src={topic.imageUrl || topicArt(topic.slug)} alt="" className="w-full h-full object-cover rounded-2xl" loading="lazy" />
                            </div>

                            <h3 className="font-black text-slate-800 text-xl sm:text-2xl font-display group-hover:text-amber-700 transition-colors line-clamp-1 w-full">
                              {topic.englishName}
                            </h3>
                            <p className="text-sm font-bold text-slate-600 mt-1 line-clamp-1 w-full">
                              {topic.vietnameseName}
                            </p>
                          </div>

                          {/* Bottom CTA Action Bar */}
                          <div className="mt-4 pt-3 border-t border-black/5 w-full flex items-center justify-between relative z-10">
                            <span className="text-xs font-black text-slate-400">Từ vựng tương tác</span>
                            <span className={`text-sm font-black flex items-center gap-1.5 ${pal.btn} group-hover:translate-x-1 transition-transform`}>
                              <span>Khám phá ngay</span>
                              <ArrowRight className="w-4 h-4 stroke-[3]" />
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* ==================== TAB: HỌC QUA VIDEO THEO NHÓM TUỔI ==================== */}
              {activeTab === 'videos' && (
                <section className="space-y-6">
                  <ChildVideoLibrarySection ageGroupCode={ageCode} />
                </section>
              )}

              {/* ==================== TAB: SỔ TỪ VỰNG CỦA BÉ ==================== */}
              {activeTab === 'vocab' && (
                <section className="h-full min-h-0">
                  <ChildVocabNotebookSection onNavigateTab={goTab} autoStartReview={params.get('review') === '1'} />
                </section>
              )}

              {/* ==================== TAB: KHU VƯỜN TRÒ CHƠI ÔN TẬP (STANDALONE VOCAB GAMES) ==================== */}
              {(activeTab === 'games' || activeTab === 'arcade') && (
                <section className="space-y-6">
                  <ChildArcadeSection
                    vocabularyList={vocabularyList}
                    ageGroupCode={ageCode}
                    onNavigateTab={goTab}
                  />
                </section>
              )}

              {/* ==================== TAB: NHẬT KÝ & TIẾN ĐỘ HỌC TẬP CỦA BÉ ==================== */}
              {(activeTab === 'diary' || activeTab === 'history') && (
                <ChildLearningDiarySection
                  units={displayUnits}
                  ageGroupCode={ageCode}
                  totalStars={totalStars}
                  completedLessons={completedLessons}
                  streakDays={streakData?.streak || 1}
                  onNavigateTab={goTab}
                />
              )}

              {/* ==================== TAB 4: HUY HIỆU CỦA BÉ ==================== */}
              {activeTab === 'badges' && (() => {
                const badgeProgress = {
                  totalStars: rewards?.badgeProgressStars ?? totalStars,
                  completedLessons,
                  completedUnits,
                  perfectLessons: rewards?.perfectLessons ?? 0,
                  openedChests: rewards?.openedChests ?? 0,
                  streakDays: Math.max(streakData?.streak ?? 0, streakData?.longestStreak ?? 0)
                };
                const evaluatedBadges = ALL_BADGES.map(badge => evaluateBadge(badge, badgeProgress));

                const filteredBadges = badgeCategory === 'all'
                  ? evaluatedBadges
                  : evaluatedBadges.filter(b => b.category === badgeCategory);

                const unlockedCount = evaluatedBadges.filter(b => b.unlocked).length;

                return (
                  <section className="space-y-6">
                    <div className="flex items-end justify-between flex-wrap gap-3">
                      <div>
                        <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-purple-700 bg-purple-100 px-3 py-1 rounded-full mb-1">
                          <Trophy className="w-3.5 h-3.5" />
                          Góc phần thưởng của bé
                        </div>
                        <h2 className="text-2xl sm:text-3xl font-black text-slate-800">
                          {rewardTab === 'badges'
                            ? `Huy hiệu của bé (${unlockedCount}/${evaluatedBadges.length} đã mở)`
                            : `Bộ sưu tập Sticker (${unlockedStickers.length}/${ALL_STICKERS.length} đã mở)`}
                        </h2>
                        <p className="text-sm font-bold text-slate-500">
                          {rewardTab === 'badges'
                            ? 'Mỗi huy hiệu có một mốc rõ ràng: sao, Lesson hoàn thành, Lesson 3 sao hoặc rương đã mở.'
                            : 'Hoàn thành mọi Lesson trong Unit để nhận rương và sticker. Sao thưởng được cộng ngay khi Unit hoàn tất.'}
                        </p>
                        {rewards && (
                          <p className="mt-1 text-xs font-bold text-slate-500">
                            Sao = Lesson {rewards.earnedStars} + thưởng Unit {rewards.bonusStars} + thưởng trên lớp {rewards.classroomStars}{rewards.homePracticeStars ? ` + ôn tập 5 phút ${rewards.homePracticeStars}` : ''}.
                            Sao Lesson tính trên tổng điểm tốt nhất của từng trò chơi trong Lesson: dưới 50% = 0, từ 50% = 1, từ 70% = 2, từ 90% = 3 sao. Mỗi Unit hoàn thành cộng 5 sao một lần.
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            sfx.playPop();
                            setShowChestShelf(true);
                          }}
                          className="bg-gradient-to-r from-amber-300 to-yellow-200 border-2 border-amber-400 px-4 py-2 rounded-2xl flex items-center gap-2 shadow-xs cursor-pointer hover:scale-105 active:scale-95 transition-transform"
                        >
                          <span className="text-lg">🎁</span>
                          <span className="text-base font-black text-amber-950">Kệ Rương Báu</span>
                        </button>
                      </div>
                    </div>

                    {/* Badges / Stickers Switcher */}
                    <div className="grid grid-cols-1 gap-2.5 p-1.5 bg-slate-100 rounded-2xl max-w-3xl sm:grid-cols-3">
                      <button
                        type="button"
                        onClick={() => {
                          sfx.playPop();
                          setRewardTab('badges');
                        }}
                        className={`py-2.5 px-4 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer ${rewardTab === 'badges'
                          ? 'bg-white text-purple-900 shadow-sm ring-2 ring-purple-300'
                          : 'text-slate-500 hover:text-slate-800'
                          }`}
                      >
                        <Trophy className="w-4 h-4 text-purple-600" />
                        <span>Huy hiệu ({unlockedCount}/{evaluatedBadges.length})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          sfx.playPop();
                          setRewardTab('stickers');
                        }}
                        className={`py-2.5 px-4 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer ${rewardTab === 'stickers'
                          ? 'bg-white text-rose-900 shadow-sm ring-2 ring-rose-300'
                          : 'text-slate-500 hover:text-slate-800'
                          }`}
                      >
                        <Gift className="w-4 h-4 text-rose-500" />
                        <span>Sticker ({unlockedStickers.length}/{ALL_STICKERS.length})</span>
                      </button>
                      <button type="button" onClick={() => { sfx.playPop(); setRewardTab('stars'); }} aria-pressed={rewardTab === 'stars'} className={`min-h-12 rounded-xl px-3 py-2.5 font-black text-xs sm:text-sm flex items-center justify-center gap-2 ${rewardTab === 'stars' ? 'bg-white text-amber-900 shadow-sm ring-2 ring-amber-300' : 'text-slate-500 hover:text-slate-800'}`}>
                        <Star className="h-4 w-4 text-amber-500" />Sao ({ledger ? totalStars : rewardsLoading ? '…' : '!'})
                      </button>
                    </div>

                    {rewardTab === 'badges' && <p className="text-sm font-bold text-slate-500">Mỗi huy hiệu có một mốc rõ ràng: sao, bài học hoàn thành hoặc rương đã mở.</p>}
                    {rewardTab === 'stickers' && <p className="text-sm font-bold text-slate-500">Hoàn thành mọi bài học trong Unit để nhận rương và sticker.</p>}
                    {rewardTab === 'stars' && rewards && <p className="text-sm font-bold text-slate-500">Tổng sao hành trình gồm sao bài học và thưởng Unit. Thưởng lớp và huy hiệu được tính riêng.</p>}

                    {rewardTab === 'stars' ? (
                      <StarCollectionSection
                        ledger={ledger}
                        totalStars={totalStars}
                        homePracticeStars={rewards?.homePracticeStars || 0}
                        loading={rewardsLoading}
                        error={rewardsError}
                        onRetry={refreshRewards}
                      />
                    ) : rewardTab === 'badges' ? (
                      <>
                        {/* Badges Category Pills */}
                        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
                          {[
                            { id: 'all', label: `Tất cả (${evaluatedBadges.length})` },
                            { id: 'journey', label: `🐾 Hành trình (${ALL_BADGES.filter(b => b.category === 'journey').length})` },
                            { id: 'stars', label: `⭐ Ngôi sao (${ALL_BADGES.filter(b => b.category === 'stars').length})` },
                            { id: 'skills', label: `🎯 Kỹ năng (${ALL_BADGES.filter(b => b.category === 'skills').length})` }
                          ].map(cat => (
                            <button
                              key={cat.id}
                              type="button"
                              onClick={() => {
                                sfx.playPop();
                                setBadgeCategory(cat.id as any);
                              }}
                              className={`px-4 py-2 rounded-2xl text-xs sm:text-sm font-black transition-all cursor-pointer flex-shrink-0 ${badgeCategory === cat.id
                                ? 'bg-purple-600 text-white shadow-sm ring-2 ring-purple-300 scale-105'
                                : 'bg-white hover:bg-slate-50 border border-slate-200 text-slate-700'
                                }`}
                            >
                              {cat.label}
                            </button>
                          ))}
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
                          {filteredBadges.map((badge) => {
                            const currentVal = getBadgeProgress(badge, badgeProgress);
                            const percent = Math.min(100, Math.round((currentVal / badge.requirement) * 100));

                            return (
                              <div
                                key={badge.id}
                                onClick={() => {
                                  sfx.playPop();
                                  setShowcaseBadge(badge);
                                }}
                                className={`rounded-[28px] border-3 p-4 text-center flex flex-col items-center justify-between transition-all cursor-pointer relative group badge-shimmer-effect ${badge.unlocked
                                  ? 'border-amber-300 bg-gradient-to-b from-white via-amber-50/40 to-orange-50/50 shadow-md hover:shadow-2xl hover:-translate-y-2 active:scale-95'
                                  : 'border-slate-200 bg-white/70 hover:border-amber-200 hover:-translate-y-0.5'
                                  }`}
                              >
                                {/* 3D Rosette Medal */}
                                <div className="my-1.5 pb-2">
                                  <CuteRosetteMedal
                                    badge={badge}
                                    unlocked={badge.unlocked}
                                    size="md"
                                    showRibbons={true}
                                    className="group-hover:scale-110 transition-transform"
                                  />
                                </div>

                                <div className="w-full">
                                  <h4 className="font-black text-slate-800 text-xs sm:text-sm mb-0.5 leading-snug group-hover:text-amber-800 transition-colors">
                                    {badge.name}
                                  </h4>
                                  <p className="text-[11px] font-bold text-slate-500 leading-tight mb-2 line-clamp-2">
                                    {badge.desc}
                                  </p>
                                </div>

                                {badge.unlocked ? (
                                  <span className="mt-auto inline-flex items-center gap-1 text-[10px] font-black px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 shadow-2xs">
                                    <span>{badge.tierName}</span>
                                    <span>⭐</span>
                                  </span>
                                ) : (
                                  <div className="w-full mt-auto space-y-1">
                                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden p-0.5 border border-slate-200">
                                      <div
                                        className="h-full bg-gradient-to-r from-amber-400 to-orange-400 rounded-full transition-all"
                                        style={{ width: `${percent}%` }}
                                      />
                                    </div>
                                    <span className="text-[9px] font-extrabold text-slate-400 block">
                                      {currentVal}/{badge.requirement} {getReqUnitLabel(badge.reqType)}
                                    </span>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </>
                    ) : (
                      /* Stickers Grid */
                      <div>
                        {/* Rarity filter pills */}
                        <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-4 scrollbar-none">
                          {[
                            { id: 'all', label: `Tất cả (${ALL_STICKERS.length})` },
                            { id: 'legendary', label: '👑 Huyền thoại' },
                            { id: 'epic', label: '🔮 Sử thi' },
                            { id: 'rare', label: '💎 Hiếm' },
                            { id: 'common', label: '🌱 Phổ thông' }
                          ].map(rf => (
                            <button
                              key={rf.id}
                              type="button"
                              onClick={() => {
                                sfx.playPop();
                                setStickerRarityFilter(rf.id as any);
                              }}
                              className={`px-4 py-2 rounded-2xl text-xs sm:text-sm font-black transition-all cursor-pointer flex-shrink-0 ${stickerRarityFilter === rf.id
                                ? 'bg-rose-500 text-white shadow-md ring-2 ring-rose-300 scale-105'
                                : 'bg-white hover:bg-slate-50 border border-slate-200 text-slate-700'
                                }`}
                            >
                              {rf.label}
                            </button>
                          ))}
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
                          {ALL_STICKERS.filter(st => stickerRarityFilter === 'all' || st.rarity === stickerRarityFilter).map((st) => {
                            const isUnlocked = unlockedStickers.includes(st.id);
                            return (
                              <CuteStickerCard
                                key={st.id}
                                sticker={st}
                                isUnlocked={isUnlocked}
                                size="md"
                                onClick={() => {
                                  sfx.playPop();
                                  setSelectedSticker({ sticker: st, isUnlocked });
                                }}
                              />
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </section>
                );
              })()}
            </>
          )}

          {/* §1.2 — Màn 1: Kệ Rương Báu (3 trạng thái: khóa / có quà / đã mở) */}
          <ChestShelfModal
            isOpen={showChestShelf}
            onClose={() => setShowChestShelf(false)}
            units={shelfUnits}
            rewards={rewards}
            onOpenChest={(chest) => {
              setShowChestShelf(false);
              setRevealingChest(chest);
            }}
          />

          {/* §1.2 — Màn 2: Mở rương (shake → bùng nổ → nhận thưởng) */}
          <ChestRevealModal
            chest={revealingChest}
            onClose={() => {
              setRevealingChest(null);
              refreshRewards();
            }}
          />

          {/* Unit Journey Stepping Stones Popup Modal */}
          {selectedUnitModal && (() => {
            const { unitIndex, theme, isUnitUnlocked } = selectedUnitModal;
            const unit = displayUnits[unitIndex] || selectedUnitModal.unit;
            const firstIncompleteIdx = unit.lessons.findIndex(l => !l.completed);

            // §1.2 — chest state for THIS unit (server truth)
            const unitChest = rewards?.chests.find(c => String(c.unitId) === String(unit._id)) || null;
            const chestGranted = !!unitChest && !unitChest.revealedAt;
            const chestOpened = !!unitChest?.revealedAt;

            return (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 sm:p-6 animate-pop-in">
                <div
                  className={`w-full max-w-3xl max-h-[90vh] flex flex-col bg-gradient-to-b ${theme.bgGradient} rounded-[36px] border-4 ${theme.border} shadow-2xl relative overflow-hidden`}
                >
                  {/* Modal Header */}
                  <div className="flex items-center justify-between p-5 sm:p-7 border-b-2 border-slate-200/80 bg-white/70 backdrop-blur-md relative z-10">
                    <div className="flex items-center gap-3 sm:gap-4">
                      <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white border-2 border-amber-300 shadow-md flex items-center justify-center text-3xl sm:text-4xl flex-shrink-0">
                        {topicArt(unit.topicSlug) ? <img src={topicArt(unit.topicSlug)} alt="" className="w-full h-full object-cover rounded-xl" /> : unit.topicIcon || theme.accentEmoji}
                      </div>
                      <div>
                        <h3 className="font-black text-xl sm:text-2xl text-slate-800 font-display">
                          Unit {unit.unitNumber}: {unit.topicName || unit.storyTitle || 'Lesson'}
                        </h3>
                        <p className="text-xs sm:text-sm font-bold text-slate-600 mt-0.5">
                          {unit.topicVietnameseName ? `${unit.topicVietnameseName} • ` : ''}
                          {unit.bigQuestion ? `💬 "${unit.bigQuestion}"` : ''}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        sfx.playPop();
                        setSelectedUnitModal(null);
                      }}
                      className="w-11 h-11 rounded-2xl bg-white hover:bg-slate-100 border-2 border-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center cursor-pointer transition-transform hover:scale-105 active:scale-95 shadow-xs flex-shrink-0"
                    >
                      <X className="w-5 h-5 stroke-[2.5]" />
                    </button>
                  </div>

                  {/* Modal Scrollable Body: Stepping Stones for 5 lessons + Treasure box */}
                  <div className="flex-1 overflow-y-auto p-5 sm:p-8 space-y-6 relative custom-scrollbar">
                    {/* Stepping Trail */}
                    <div className="relative flex flex-col items-center">
                      {/* Dashed connector line — cùng tông đường đi với JourneyRoadmap */}
                      <div className="absolute top-8 bottom-8 w-2 border-r-4 border-dashed border-amber-400/70 pointer-events-none" />

                      <div className="w-full max-w-xl flex flex-col gap-6 relative z-10">
                        {unit.lessons.map((lesson, idx) => {
                          const isAlternateRight = idx % 2 === 1;
                          const isStarted = hasLessonStageProgress(lesson);
                          const isInProgress = !lesson.completed && isStarted;
                          const isLessonUnlocked = isUnitUnlocked && (
                            lesson.completed ||
                            lesson.unlocked ||
                            isStarted ||
                            idx === 0 ||
                            !!unit.lessons[idx - 1]?.completed
                          );
                          const isCurrent = isUnitUnlocked && !lesson.completed && (firstIncompleteIdx === idx || firstIncompleteIdx === -1);
                          const stage1Done = Boolean(lesson.stages?.stage1?.completed || lesson.completed);
                          const stage2Done = Boolean(lesson.stages?.stage2?.completed || lesson.completed);
                          const stage3Done = Boolean(lesson.stages?.stage3?.completed || lesson.completed);
                          const stage3GamesCount = lesson.stages?.stage3?.completedGames ?? (stage3Done ? 2 : 0);
                          const stage3ReqCount = lesson.stages?.stage3?.requiredGames ?? 2;

                          return (
                            <motion.div
                              key={lesson._id || idx}
                              initial={{ opacity: 0, y: 18, scale: 0.94 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              transition={{ type: 'spring', stiffness: 260, damping: 20, delay: 0.08 + idx * 0.07 }}
                              className={`flex items-center w-full relative ${isAlternateRight ? 'justify-end pr-2 sm:pr-6' : 'justify-start pl-2 sm:pl-6'
                                }`}
                            >
                              {/* Marker on current active lesson */}
                              {isCurrent && (
                                <div className="absolute -top-5 left-1/2 -translate-x-1/2 bg-amber-400 text-amber-950 font-black text-[11px] px-3 py-1 rounded-full shadow-lg flex items-center gap-1 animate-bounce z-30 whitespace-nowrap border-2 border-white ring-2 ring-amber-300">
                                  <span>🚩</span>
                                  <span>Bé học tiếp tại đây!</span>
                                </div>
                              )}

                              <button
                                type="button"
                                onClick={() => {
                                  if (!isLessonUnlocked) {
                                    handleLockedClick(`Bé hãy hoàn thành Lesson ${idx} trước để mở khóa Lesson ${lesson.lessonNumber || idx + 1} nhé! 🌟`);
                                    return;
                                  }
                                  sfx.playPop();
                                  setSelectedUnitModal(null);
                                  navigate(`/lessons/${lesson._id}`);
                                }}
                                className={`group flex items-center gap-3.5 p-3.5 sm:p-4 rounded-[24px] border-3 text-left transition-all duration-300 cursor-pointer w-full max-w-[360px] sm:max-w-[430px] relative ${lesson.completed
                                  ? 'bg-white border-emerald-300 hover:border-emerald-400 hover:shadow-xl hover:scale-103 shadow-sm'
                                  : isCurrent || isInProgress
                                    ? 'bg-gradient-to-r from-amber-50 via-white to-orange-50 border-amber-400 ring-3 ring-amber-300/80 shadow-lg hover:scale-103'
                                    : isLessonUnlocked
                                      ? 'bg-white border-amber-200/90 hover:border-amber-400 hover:shadow-md hover:scale-102 shadow-xs'
                                      : 'bg-slate-100/90 border-slate-200 opacity-60'
                                  }`}
                              >
                                {/* Stepping-Stone Node Avatar */}
                                <div
                                  className={`w-14 h-14 rounded-2xl flex items-center justify-center text-xl font-black shadow-sm flex-shrink-0 transition-transform ${lesson.completed
                                    ? 'bg-gradient-to-tr from-emerald-400 to-teal-500 text-white'
                                    : isCurrent || isInProgress
                                      ? 'bg-gradient-to-tr from-amber-400 via-yellow-400 to-orange-500 text-amber-950 group-hover:scale-110'
                                      : isLessonUnlocked
                                        ? 'bg-gradient-to-br from-amber-100 to-yellow-200 text-amber-900 border border-amber-300'
                                        : 'bg-slate-200 text-slate-400'
                                    }`}
                                >
                                  {lesson.completed ? (
                                    <Check className="w-7 h-7 stroke-[3]" />
                                  ) : !isLessonUnlocked ? (
                                    <LockKeyhole className="w-6 h-6 stroke-[2.5]" />
                                  ) : (
                                    <span className="font-display font-black text-xl">{lesson.lessonNumber || idx + 1}</span>
                                  )}
                                </div>

                                {/* Lesson Info */}
                                <div className="min-w-0 pr-2 flex-1">
                                  <div className="flex items-center gap-1.5 mb-0.5 flex-wrap">
                                    <span className="text-[10px] font-black uppercase text-slate-400">
                                      Lesson {lesson.lessonNumber || idx + 1}
                                    </span>
                                    {(lesson.completed || (lesson.stars || 0) > 0) && (
                                      <span className="flex items-center gap-0.5 text-amber-500 text-xs">
                                        {[0, 1, 2].map((i) => (
                                          <Star
                                            key={i}
                                            className={`w-3.5 h-3.5 ${i < (lesson.stars || 0)
                                              ? 'fill-amber-400 text-amber-500'
                                              : 'fill-slate-100 text-slate-300'
                                              }`}
                                          />
                                        ))}
                                        <span className="ml-0.5 text-[10px] font-black text-amber-800">
                                          {lesson.stars || 0}/3
                                        </span>
                                      </span>
                                    )}
                                    {isInProgress ? (
                                      <span className="text-[10px] font-black text-amber-900 bg-amber-200 border border-amber-300 px-2 py-0.5 rounded-full">
                                        Đang học dở 🚀
                                      </span>
                                    ) : isCurrent ? (
                                      <span className="text-[10px] font-black text-amber-900 bg-amber-300 px-2 py-0.5 rounded-full animate-pulse">
                                        Chơi ngay! 🚀
                                      </span>
                                    ) : !isLessonUnlocked ? (
                                      <span className="text-[10px] font-bold text-slate-400 flex items-center gap-0.5">
                                        <LockKeyhole className="w-2.5 h-2.5" /> Khóa
                                      </span>
                                    ) : null}
                                  </div>
                                  <h4 className="text-sm sm:text-base font-black text-slate-800 truncate group-hover:text-amber-700 transition-colors">
                                    {lesson.title}
                                  </h4>
                                  <p className="text-xs font-bold text-slate-500 truncate">
                                    {lesson.vietnameseTitle ? `${lesson.vietnameseTitle} • ` : ''}
                                    {lesson.vocabularyItems?.length || 4} từ vựng
                                  </p>
                                  {isInProgress && (
                                    <div className="mt-1.5 flex items-center gap-1 flex-wrap text-[10px] font-black">
                                      <span className={`px-1.5 py-0.5 rounded-md border ${stage1Done ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
                                        Chặng 1 {stage1Done ? '✓' : '…'}
                                      </span>
                                      <span className={`px-1.5 py-0.5 rounded-md border ${stage2Done ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
                                        Chặng 2 {stage2Done ? '✓' : '…'}
                                      </span>
                                      <span className={`px-1.5 py-0.5 rounded-md border ${stage3Done ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-100 border-amber-300 text-amber-950'}`}>
                                        Chặng 3: {stage3GamesCount}/{stage3ReqCount} minigame
                                      </span>
                                    </div>
                                  )}
                                </div>
                              </button>
                            </motion.div>
                          );
                        })}

                        {/* End of Unit Treasure Dais (§1.2 — chest flow) */}
                        <div className="flex flex-col items-center justify-center pt-2">
                          <button
                            type="button"
                            onClick={() => {
                              sfx.playPop();
                              if (!isUnitUnlocked) {
                                handleLockedClick(`Bé ơi, hãy hoàn thành Unit ${unitIndex} trước để mở khoá Unit ${unit.unitNumber} nhé! 🎒✨`);
                                return;
                              }
                              setSelectedUnitModal(null);
                              if (chestGranted && unitChest) {
                                // Quà đã có sẵn → mở luôn (Màn 2)
                                setRevealingChest(unitChest);
                              } else {
                                // Chưa xong / đã mở → xem Kệ Rương (Màn 1)
                                setShowChestShelf(true);
                              }
                            }}
                            className={`w-full max-w-md p-4 rounded-[24px] border-3 flex items-center justify-between gap-3 shadow-md transition-all cursor-pointer group hover:scale-103 active:scale-95 ${!isUnitUnlocked
                              ? 'bg-slate-100 border-slate-200 text-slate-400 opacity-60'
                              : chestGranted
                                ? 'bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-300 border-amber-400 text-amber-950 shadow-amber-300/40 animate-pulse'
                                : chestOpened
                                  ? 'bg-gradient-to-r from-emerald-50 via-white to-teal-50 border-emerald-300 text-slate-700'
                                  : 'bg-white hover:bg-amber-50/80 border-amber-300 text-slate-700'
                              }`}
                          >
                            <div className="flex items-center gap-3">
                              <div
                                className={`w-12 h-12 rounded-xl flex items-center justify-center text-2xl shadow-xs transition-transform group-hover:rotate-12 ${!isUnitUnlocked
                                  ? 'bg-slate-200 text-slate-400'
                                  : chestGranted
                                    ? 'bg-amber-400 text-amber-950'
                                    : chestOpened
                                      ? 'bg-emerald-100 text-emerald-700'
                                      : 'bg-amber-100 text-amber-700'
                                  }`}
                              >
                                {chestOpened ? '🎉' : '🎁'}
                              </div>
                              <div className="text-left">
                                <div className="flex items-center gap-1 mb-0.5">
                                  <span className="text-[10px] font-black uppercase text-amber-800">
                                    Rương Báu Unit {unit.unitNumber}
                                  </span>
                                  {chestGranted && (
                                    <span className="bg-rose-500 text-white text-[9px] font-black px-1.5 py-0.5 rounded-full animate-pulse">
                                      Quà mới! ✨
                                    </span>
                                  )}
                                  {chestOpened && (
                                    <span className="bg-emerald-400 text-emerald-950 text-[9px] font-black px-1.5 py-0.5 rounded-full">
                                      Đã nhận ✓
                                    </span>
                                  )}
                                </div>
                                <h4 className="font-black text-xs sm:text-sm text-slate-800">
                                  {chestGranted
                                    ? 'Nhận Thưởng Rương Báu'
                                    : chestOpened
                                      ? 'Rương đã mở — xem Kệ Rương'
                                      : 'Hộp Quà Bí Mật Đang Chờ'}
                                </h4>
                              </div>
                            </div>

                            <div className="text-right">
                              <span className="btn-3d-amber py-1.5 px-3 rounded-xl text-xs font-black text-amber-950 inline-flex items-center gap-1">
                                <span>{chestGranted ? 'Mở quà ngay ➔' : 'Xem rương'}</span>
                              </span>
                            </div>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
          {showcaseBadge && (
            <BadgeShowcaseModal
              badge={showcaseBadge}
              currentProgress={getBadgeProgress(showcaseBadge, {
                totalStars: rewards?.badgeProgressStars ?? totalStars,
                completedLessons,
                completedUnits,
                perfectLessons: rewards?.perfectLessons ?? 0,
                openedChests: rewards?.openedChests ?? 0,
                streakDays: Math.max(streakData?.streak ?? 0, streakData?.longestStreak ?? 0)
              })}
              onClose={() => setShowcaseBadge(null)}
            />
          )}

          {/* 3D Puffy Sticker Showcase Modal */}
          {selectedSticker && (
            <StickerShowcaseModal
              sticker={selectedSticker.sticker}
              isUnlocked={selectedSticker.isUnlocked}
              onClose={() => setSelectedSticker(null)}
            />
          )}

          {/* Daily Streak Modal */}
          <DailyStreakModal
            isOpen={showStreakModal}
            onClose={() => setShowStreakModal(false)}
            streakData={streakData}
            onStreakUpdate={setStreakData}
          />


          {/* Friendly Gatekeeper Notification Toast */}
          {toastMessage && (
            <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 max-w-md w-[92%] bg-slate-900/95 backdrop-blur-md text-white px-5 py-4 rounded-3xl shadow-2xl border-2 border-amber-400 flex items-center gap-3.5 animate-bounce-short">
              <div className="w-11 h-11 rounded-2xl bg-amber-400 text-amber-950 flex items-center justify-center text-2xl flex-shrink-0 shadow-md">
                🎒
              </div>
              <div className="flex-1 text-xs sm:text-sm font-black text-amber-100 leading-snug">
                {toastMessage}
              </div>
              <button
                type="button"
                onClick={() => setToastMessage(null)}
                className="text-slate-400 hover:text-white text-sm font-black p-1.5 rounded-lg hover:bg-white/10 transition-colors"
              >
                ✕
              </button>
            </div>
          )}
        </div>
      </main>

      <div className="flex-shrink-0">
        <ChildBottomNav
          totalStars={totalStars}
          completedCount={completedLessons}
          activeTab={activeTab}
          onTabChange={goTab}
        />
      </div>
    </div>
  );
};
