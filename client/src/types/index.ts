export type Role = 'ADMIN' | 'TEACHER' | 'CHILD' | 'PARENT';
export type AgeGroupCode = '3-4' | '4-5' | '5-6';

export interface ParentNoteRequest {
  childId: string;
  resultId?: string;
}

export interface ParentNoteOption {
  id: string;
  type: 'praise' | 'encouragement' | 'practice_hint';
  badge: string;
  title: string;
  content: string;
  suggestedStars: number;
}

export interface ParentNoteSuggestions {
  options: ParentNoteOption[];
  source: 'template' | 'gemini';
  generative: boolean;
  fallback: boolean;
  metrics: {
    scope: 'all_time';
    ageGroup: AgeGroupCode | null;
    averageAccuracy: number | null;
    completedLessons: number;
    totalStars: number;
    streak: number | null;
    recentLesson: string | null;
  };
}

export interface SpeakingRequest {
  targetWord: string;
  spokenTranscript: string;
  ageGroup?: AgeGroupCode;
}

export interface SpeakingFeedback {
  evaluationType: 'transcript_match' | 'audio_coaching';
  source: 'rules' | 'gemini';
  evaluated: boolean;
  score: number | null;
  displayStars: number;
  isAccepted: boolean;
  mascotState: 'celebrating' | 'happy' | 'encouraging';
  kokoSpeech: string;
  kokoEnglishCheer: string;
  practiceTip: string;
}

export interface LessonPlanRequest {
  teacherRequest?: string;
  lessonId?: string;
  classroomId?: string;
  durationMinutes?: number;
  teachingStyle?: 'active_tpr' | 'story_song' | 'interactive_drills';
  ageGroup?: AgeGroupCode;
  lessonTitle?: string;
  targetTopic?: string;
  vocabularyList?: Array<{ english: string; vietnamese?: string; pronunciation?: string }>;
  sentencePatterns?: Array<{ english: string; vietnamese?: string }>;
  reviewMode?: boolean;
  reviewVocabularyIds?: string[];
  gapWords?: string;
}

export interface LessonPlanActivity {
  name: string;
  durationMin: number;
  type: string;
  teacherTalk: string;
  tprAction: string;
  description: string;
}

export interface LessonPlanPhase {
  phaseId: 'warmup' | 'presentation' | 'practice' | 'wrapup';
  name: string;
  durationMin: number;
  badge: string;
  icon: string;
  colorTheme: 'amber' | 'teal' | 'indigo' | 'emerald';
  goals: string[];
  activities: LessonPlanActivity[];
}

export interface LessonPlan {
  isGapReview?: boolean;
  reviewFocus?: Array<{ vocabularyId?: string; english: string; vietnamese?: string; reasons?: string[] }>;
  meta: {
    lessonTitle: string;
    targetTopic: string;
    ageGroup: AgeGroupCode;
    bookLevel: string;
    durationMinutes: number;
    teachingStyle: 'active_tpr' | 'story_song' | 'interactive_drills';
    wordCount: number;
  };
  targetVocabulary: Array<{
    english: string;
    vietnamese?: string;
    pronunciation?: string;
    tprGesture?: string;
    teacherPrompt?: string;
  }>;
  targetSentences: Array<{ english: string; vietnamese?: string }>;
  objectives: {
    knowledge: string[];
    skills: string[];
    attitudes: string[];
  };
  materialsNeeded: string[];
  teacherPrepTips: string[];
  phases: LessonPlanPhase[];
  homeConnectPrompt: string;
  source: 'pedagogical_engine' | 'gemini';
  generative: boolean;
  fallback?: boolean;
}

export interface User {
  id: string;
  _id?: string;
  name: string;
  email?: string;
  role: Role;
  avatar?: string;
  avatarUrl?: string;
  ageGroupCode?: AgeGroupCode;
  assignedClass?: any;
  parentContact?: string;
}

export interface Topic {
  _id: string;
  englishName: string;
  vietnameseName: string;
  slug: string;
  description?: string;
  icon?: string;
  imageUrl?: string;
  colorCode: string;
  lessonCount?: number;
  featured?: boolean;
}

// ─── Video learning (library + watch step) ──────────────────────────────────
export type VideoLevel = 'L1' | 'L2' | 'L3' | 'L4' | 'L5';
export type VideoSource = 'youtube' | 'stored';
export type VideoSkillKey = 'listen' | 'read' | 'speak' | 'quiz' | 'dub';

export interface VideoLevelMeta {
  label: string;
  title?: string;
  subtitleEn?: string;
  ageLabel: string;
  ageMin: number;
  ageMax: number;
  blurb: string;
}

export interface VideoSkill {
  key: VideoSkillKey;
  label: string;
  done: boolean;
}

export type VideoActivityKey = 'listen' | 'read' | 'speak' | 'dub';

export interface VideoActivity {
  key: VideoActivityKey;
  label: string;
  done: boolean;
}

export interface VideoEpisodeProgress {
  episodeId: string;
  availableSkills: VideoSkillKey[];
  skills: VideoSkill[];
  completed: boolean;
  percent: number;
  /** The four-part lesson counter shown in the source lesson sidebar. */
  activities?: VideoActivity[];
  activityDone?: number;
  activityTotal?: number;
  activityPercent?: number;
  watchedPercent: number;
  lastPositionSec: number;
  readIdx?: number[];
  speakIdx?: number[];
  quiz: { answers: Array<{ idx: number; firstTryCorrect: boolean }>; score: number; total: number; done: boolean };
  dubDone: boolean;
}

export interface VideoCue {
  idx: number;
  start: number;
  end: number;
  text: string;
  translationVi?: string;
}

export interface SpeakingWordAssessment {
  word: string;
  score: number;
  errorType: string;
  status: 'good' | 'fair' | 'needs_work';
}

export interface SpeakingAssessmentResult {
  referenceText: string;
  recognizedText: string;
  overallScore: number;
  stars: 1 | 2 | 3;
  feedbackLevel: 'great' | 'good' | 'try_again';
  scores: {
    accuracy: number;
    fluency: number;
    completeness: number;
  };
  words: SpeakingWordAssessment[];
}

export interface VideoVocabulary {
  word: string;
  meaningVi?: string;
  audioUrl?: string;
}

export interface VideoEpisodeSummary {
  _id: string;
  number: number;
  slug: string;
  lessonCode?: string;
  title: string;
  subtitle?: string;
  source: VideoSource;
  videoUrl?: string;
  youtubeId?: string;
  duration: number;
  videoStartMs?: number;
  videoEndMs?: number;
  clipStart: number;
  clipEnd: number;
  dialogueStartSec: number;
  thumbnail?: string;
  captionCueCount?: number;
  canReading?: boolean;
  canDubbing?: boolean;
  dubbingVideoUrl?: string;
  audioUrl?: string;
  cueUrl?: string;
  cueProxyAvailable?: boolean;
  sourceChannelName?: string;
  learningMode?: string;
  contentFormat?: string;
  difficultyLabel?: string;
  vocabulary?: VideoVocabulary[];
  cueCount?: number;
  availableSkills: VideoSkillKey[];
  progress: VideoEpisodeProgress;
  cues?: VideoCue[];
}

export interface VideoContinueTarget {
  episodeId: string;
  number: number;
  slug: string;
  title: string;
  thumbnail?: string;
  lastPositionSec: number;
  watchedPercent: number;
  percent: number;
}

export interface VideoSeriesSummary {
  _id: string;
  slug: string;
  title: string;
  titleEn?: string;
  subtitle?: string;
  description?: string;
  thumbnail?: string;
  level: VideoLevel;
  levelLabel: string;
  levelTitle?: string;
  targetAge?: string;
  ageMin: number | null;
  ageMax: number | null;
  ageLabel: string;
  ageGroups: AgeGroupCode[];
  topicCode?: string;
  difficultyLabel?: string;
  source: VideoSource;
  sourceLabel: string;
  hasDubbing: boolean;
  dubbingCount?: number;
  order: number;
  /** Declared catalogue count; the exact seed publishes every lesson. */
  episodeCount: number;
  availableEpisodeCount: number;
  completedEpisodes: number;
  isFavorite: boolean;
  availableSkills: VideoSkillKey[];
  firstEpisode?: { episodeId: string; number: number; slug: string; title: string } | null;
  progress: {
    percent: number;
    completed: boolean;
    continue: VideoContinueTarget | null;
  };
}

export interface VideoSeriesDetail extends VideoSeriesSummary {
  attribution?: string;
  episodes: VideoEpisodeSummary[];
}

export interface VideoSeriesListMeta {
  ageGroup: AgeGroupCode | null;
  childAge: AgeGroupCode | null;
  accessibleAgeGroups: AgeGroupCode[];
  levels: VideoLevel[];
  accessibleLevels: VideoLevel[];
  levelOrder: VideoLevel[];
  levelMeta: Record<VideoLevel, VideoLevelMeta>;
  levelAgeGroups: Record<VideoLevel, AgeGroupCode[]>;
  sourceMeta: Record<VideoSource, { label: string; short: string }>;
  ageOrder: AgeGroupCode[];
  catalogue: {
    total: number;
    totalEpisodes: number;
    byLevel: Record<VideoLevel, number>;
    bySource: Record<VideoSource, number>;
  };
  facets: {
    total: number;
    totalEpisodes: number;
    availableEpisodes: number;
    byAgeGroup: Record<AgeGroupCode, number>;
    byLevel: Record<VideoLevel, number>;
    bySource: Record<VideoSource, number>;
    dubbing: { yes: number; no: number };
  };
}

export interface VideoContinueItem {
  episodeId: string;
  episodeNumber: number;
  episodeTitle: string;
  seriesId: string;
  seriesSlug: string;
  seriesTitle: string;
  thumbnail?: string;
  level: VideoLevel;
  levelLabel: string;
  ageLabel: string;
  source: VideoSource;
  lastPositionSec: number;
  watchedPercent: number;
  percent: number;
  availableSkills: VideoSkillKey[];
  updatedAt?: string;
}

export type VideoProgressEvent =
  | { type: 'listen'; watchedPercent: number }
  | { type: 'heartbeat'; watchedPercent: number; lastPositionSec?: number }
  | { type: 'position'; lastPositionSec: number }
  | { type: 'read'; idx: number }
  | { type: 'speak'; idx: number }
  | { type: 'quiz_answer'; idx: number; firstTryCorrect: boolean }
  | { type: 'dub'; done: boolean };

export type VocabWordType = 'noun' | 'verb' | 'number' | 'color' | 'adjective';

export interface Vocabulary {
  _id: string;
  english: string;
  vietnamese: string;
  pronunciation?: string;
  imageUrl?: string;
  audioUrl?: string;
  animationUrl?: string;
  exampleSentence?: string;
  exampleSentenceVietnamese?: string;
  category?: string;
  /** Optional hint for words that cannot be represented by a unique picture. */
  visualType?: 'concrete' | 'abstract';
  /** Optional classification for Stage 3 minigames. Inferred from english/category when missing. */
  wordType?: VocabWordType;
  /** Transparent PNG/SVG/WebP assets work best for silhouette games. */
  isTransparent?: boolean;
  countable?: boolean;
}

export interface ActivityOption {
  id: string;
  text?: string;
  vietnameseText?: string;
  imageUrl?: string;
  audioUrl?: string;
  isCorrect: boolean;
}

export interface ActivityQuestion {
  id?: string;
  promptText: string;
  promptAudioUrl?: string;
  promptImageUrl?: string;
  correctAnswer: string;
  options: ActivityOption[];
  vocabulary?: any;
  explanation?: string;
  metadata?: any;
}

export interface Activity {
  _id: string;
  title: string;
  vietnameseTitle?: string;
  instructions: string;
  instructionAudioUrl?: string;
  activityType: string;
  difficulty: number;
  questionCount: number;
  pointsPerQuestion: number;
  starConfig: {
    threeStarsMin: number;
    twoStarsMin: number;
    oneStarMin: number;
  };
  questions: ActivityQuestion[];
}

export interface Lesson {
  _id: string;
  title: string;
  vietnameseTitle?: string;
  description?: string;
  learningObjectives?: string[];
  estimatedDuration?: number;
  difficulty: number;
  thumbnailUrl?: string;
  topic?: Topic | string;
  vocabularyItems?: Vocabulary[];
  activities?: Activity[];
  progress?: {
    stars: number;
    completed: boolean;
    highestScore: number;
  } | null;
}

export interface ProgressSummary {
  child: {
    name: string;
    avatar: string;
    avatarUrl?: string;
    ageGroupCode: string;
  };
  totalStars: number;
  completedLessonsCount: number;
  progressList: Array<{
    _id: string;
    topic: Topic;
    lesson: Lesson;
    completed: boolean;
    stars: number;
    highestScore: number;
  }>;
  weakVocabulary: Array<{
    vocabulary: Vocabulary;
    mistakeCount: number;
  }>;
}

// ─── Rewards (§1.2) ───────────────────────────────────────────────────────────

export interface RewardChest {
  id: string;
  unitId: string | null;
  unitCode: string;
  unitNumber: number | null;
  bookNumber: number | null;
  title: string | null;
  completedAt: string;
  revealedAt: string | null;
  rewards: {
    stars: number;
    stickerId: string | null;
  };
}

export interface ExplorerLevel {
  level: number;
  title: string;
  titleEn: string;
  icon: string;
  minStars: number;
  maxStars: number;
  currentStars: number;
  progressPercent: number;
}

export interface VocabularyCompetency {
  totalEncountered: number;
  masteredCount: number;
  practicingCount: number;
  learningCount: number;
  masteredWords: Array<{ english: string; vietnamese?: string; imageUrl?: string }>;
  needsReviewWords: Array<{ english: string; vietnamese?: string; imageUrl?: string; wrongCount: number }>;
}

export interface ListeningCompetency {
  accuracyRate: number | null;
  totalResponses: number;
  correctResponses: number;
  reactionSpeed: string;
  status: 'EXCELLENT' | 'GOOD' | 'PRACTICE_NEEDED' | 'NOT_ASSESSED';
}

export interface PronunciationCompetency {
  averageScore: number | null;
  confidence: string;
  starsEarned: number;
}

export interface StudentCompetencyReport {
  explorerLevel: ExplorerLevel;
  vocabularyCompetency: VocabularyCompetency;
  listeningCompetency: ListeningCompetency;
  pronunciationCompetency: PronunciationCompetency;
  recommendedAction: string;
}

export interface RewardSummary {
  totalStars: number;
  maxStars?: number;
  badgeProgressStars?: number;
  starLedger?: StarLedger;
  teacherStars?: number;
  earnedStars: number;
  bonusStars: number;
  classroomStars: number;
  homePracticeStars?: number;
  homeStars?: number;
  classStars?: number;
  completedUnits: number;
  completedLessons: number;
  perfectLessons: number;
  openedChests: number;
  totalLessonsAttempted: number;
  grantedStickerIds: string[];
  chests: RewardChest[];
  explorerLevel?: ExplorerLevel;
}

export interface StarLedgerStage {
  completed: boolean;
  unlocked: boolean;
  stars?: number;
  completedGames?: number;
  requiredGames?: number;
}

export interface StarLedgerLesson {
  id: string;
  lessonNumber: number;
  title: string;
  stars: number;
  maxStars: number;
  completed: boolean;
  unlocked: boolean;
  source: 'STAGE2' | 'ACTIVITIES';
  stages: { stage1: StarLedgerStage; stage2: StarLedgerStage; stage3: StarLedgerStage };
}

export interface StarLedgerUnit {
  id: string;
  bookNumber: number;
  unitNumber: number;
  title: string;
  icon?: string | null;
  unlocked: boolean;
  completed: boolean;
  stars: number;
  lessonStars: number;
  bonusStars: number;
  bonusReceived: boolean;
  maxStars: number;
  completedLessons: number;
  totalLessons: number;
  lessons: StarLedgerLesson[];
}

export interface StarLedger {
  totalStars: number;
  maxStars: number;
  completedUnits: number;
  completedLessons: number;
  units: StarLedgerUnit[];
}

export interface RevealedChest {
  chestId: string;
  unitId: string;
  unitCode: string;
  revealedAt: string;
  rewards: {
    stars: number;
    stickerId: string | null;
  };
}

// ─── Classroom Session (Phase 2) ──────────────────────────────────────────────

export type SessionStatus = 'SCHEDULED' | 'LIVE' | 'COMPLETED' | 'CANCELLED';
export type StudentAnswerResult = 'CORRECT' | 'INCORRECT' | 'NOT_ANSWERED';
export type StudentSessionStatus = 'ACTIVE' | 'NEEDS_PRACTICE' | 'COMPLETED';

export interface StudentSessionScore {
  student: User | string;
  points: number;
  stars: number;
  correctCount: number;
  incorrectCount: number;
  notAnswered: number;
  status: StudentSessionStatus;
  attendance?: 'PRESENT' | 'ABSENT' | 'EXCUSED' | 'LATE';
}

export interface QuestionStudentAnswer {
  student: string | User;
  result: StudentAnswerResult;
}

export interface SessionQuestionResult {
  activityId?: string;
  questionIndex: number;
  promptText?: string;
  promptImageUrl?: string;
  studentAnswers: QuestionStudentAnswer[];
}

export interface SessionSummary {
  participationCount: number;
  averageAccuracy: number;
  totalStars: number;
  totalPoints: number;
  studentsNeedingPractice: Array<User | string>;
  topPerformers: Array<User | string>;
}

export interface ClassroomSession {
  isGapReview?: boolean;
  teachingGuide?: import('../components/teacher/TeachingGuidePanel').TeachingGuide;
  teachingGoals?: {key:string;label:string}[];
  teachingOutcome?: {coverage:'COMPLETE'|'CONTINUE'|'REVIEW';goalsCovered:string[];reflection?:string};
  _id: string;
  classroom: any;
  teacher: User | string;
  lesson?: Lesson | null;
  lessonPlan?: LessonPlan | null;
  title: string;
  ageGroup: AgeGroupCode;
  status: SessionStatus;
  cancellationReason?: string;
  cancellationNote?: string;
  cancelledBy?: any;
  cancelledAt?: string;
  startedAt?: string;
  endedAt?: string;
  plannedDuration: number;
  sessionNumber?: number;
  includeWarmup?: boolean;
  activities: Activity[];
  currentActivityIndex: number;
  studentScores: StudentSessionScore[];
  questionResults: SessionQuestionResult[];
  summary?: SessionSummary;
  createdAt?: string;
}

// ─── Vocabulary Mastery (Phase 2) ─────────────────────────────────────────────

export type MasteryLevel = 0 | 1 | 2 | 3;
// 0=Not Started, 1=Learning, 2=Practicing, 3=Mastered

export interface VocabularyMasteryRecord {
  _id: string;
  student: string;
  vocabulary: Vocabulary | string;
  correctCount: number;
  wrongCount: number;
  attemptCount: number;
  streak: number;
  masteryLevel: MasteryLevel;
  lastReviewedAt?: string;
}

export interface MasterySummary {
  total: number;
  mastered: number;
  practicing: number;
  learning: number;
  notStarted: number;
}

// ─── Vocabulary review schedule (Leitner, server-owned) ──────────────────────

export type VocabReviewOutcome = 'SECURE' | 'PRACTICE' | 'REVIEW';
export type VocabReviewStatus = 'LEARNING' | 'PRACTICE' | 'REVIEW' | 'MASTERED';

export interface VocabRoundMark {
  code?: number | null;
  key?: string | null;
  name?: string;
  rating?: VocabReviewOutcome | null;
  isCorrect?: boolean;
  wrongAttemptCount?: number | null;
  usedHint?: boolean | null;
}

export interface VocabReviewSnapshot {
  level: number;
  maxLevel: number;
  dueOn: string | null;
  dueAt: string | null;
  status: VocabReviewStatus;
  mastered: boolean;
  lastOutcome: VocabReviewOutcome | null;
  lastPromotionOn?: string | null;
  demotionCount?: number;
}

export interface VocabReviewWord extends VocabReviewSnapshot {
  vocabId: string;
  english: string;
  vietnamese: string;
  pronunciation?: string;
  imageUrl?: string;
  audioUrl?: string;
  category?: string;
  exampleSentence?: string;
  exampleSentenceVietnamese?: string;
  lastRounds: VocabRoundMark[];
  lastPracticedOn?: string | null;
}

export interface VocabNotebookLesson {
  _id: string;
  title: string;
  vietnameseTitle?: string;
  displayOrder: number;
  totalWords: number;
  learnedWords: number;
  masteredWords: number;
  dueWords: number;
  words: VocabReviewWord[];
}

export interface VocabNotebookUnit {
  _id: string;
  unitNumber: number;
  title: string;
  subtitle?: string;
  icon?: string;
  color?: string;
  locked: boolean;
  totalWords: number;
  learnedWords: number;
  masteredWords: number;
  dueWords: number;
  lessons: VocabNotebookLesson[];
}

export interface VocabNotebook {
  ageGroup: AgeGroupCode;
  today: string;
  summary: { total: number; mastered: number; learning: number; dueToday: number };
  dueToday: VocabReviewWord[];
  limits: { dailyDueLimit: number; sessionLimit: number };
  units: VocabNotebookUnit[];
}

export interface VocabDueList {
  ageGroup: AgeGroupCode;
  today: string;
  total: number;
  limit: number;
  data: VocabReviewWord[];
}

// ─── Parent Notifications (Phase 2) ───────────────────────────────────────────

export type NotificationTemplateType = 'SESSION_REPORT' | 'PROGRESS_UPDATE' | 'GENERAL';

export interface ParentNotification {
  _id: string;
  teacher: User | string;
  child: User | string;
  session?: ClassroomSession | string | null;
  recipientContact?: string;
  childName: string;
  className: string;
  sessionDate?: string;
  subject: string;
  content: string;
  teacherNote?: string;
  score: number;
  vocabMastered: number;
  vocabTotal: number;
  stars: number;
  accuracy: number;
  templateType: NotificationTemplateType;
  status: 'DRAFT' | 'SENT';
  sentAt: string;
  readAt?: string | null;
}

// ─── Daily Streak (Chuỗi ngày học) ───────────────────────────────────────────

export interface StreakLevelInfo {
  level: number;
  title: string;
  englishTitle: string;
  badge: string;
  theme: 'warm' | 'blazing' | 'phoenix' | 'cosmic';
  description: string;
  color: string;
  glowColor: string;
}

export interface StreakWeekDay {
  dayIndex: number;
  label: string;
  date: string;
  isToday: boolean;
  isPast: boolean;
  isActive: boolean;
}

export interface StreakNextMilestone {
  target: number;
  rewardStars: number;
  label: string;
}

export interface ChildStreakData {
  childId: string;
  childName: string;
  streak: number;
  longestStreak: number;
  lastActiveDate: string;
  isNewDayIncrement?: boolean;
  levelInfo: StreakLevelInfo;
  nextMilestone: StreakNextMilestone;
  weekDays: StreakWeekDay[];
  activeDates: string[];
}

// ─── Timetable / Schedule Management ──────────────────────────────────────────

export interface ScheduleWeeklySlot {
  _id?: string;
  dayOfWeek: number; // 0=Chủ nhật, 1=Thứ 2, ..., 6=Thứ 7
  startTime: string; // "08:00"
  endTime: string;   // "08:45"
  subjectNote?: string;
  room?: string;
  lesson?: {
    _id: string;
    title: string;
    vietnameseTitle?: string;
    displayOrder?: number;
    lessonNumber?: number;
  } | string | null;
  lessonNumber?: number | null;
  lessonTitle?: string;
}

export interface ClassSchedule {
  _id: string;
  classroom: {
    _id: string;
    name: string;
    ageGroupCode?: string;
    academicYear?: string;
    studentCount?: number;
    status?: string;
    isActive?: boolean;
  } | string;
  teacher: {
    _id: string;
    name: string;
    email?: string;
    avatar?: string;
    avatarUrl?: string;
    username?: string;
  } | string;
  academicYear: string;
  weeklySlots: ScheduleWeeklySlot[];
  colorTag: 'indigo' | 'emerald' | 'amber' | 'rose' | 'purple' | 'sky' | 'teal' | 'orange';
  effectiveFrom: string;
  effectiveTo?: string | null;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}
