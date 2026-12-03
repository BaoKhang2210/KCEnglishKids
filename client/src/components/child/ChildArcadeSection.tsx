import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import { GameRunner } from '../../games/core/GameRunner';
import { GAME_REGISTRY, getAvailableLessonGames } from '../../games/registry';
import { getWordType, shuffleArray } from '../../games/core/targetSelector';
import { vocabularyMeaning } from '../../utils/vocabularySemantics';
import type { GameId } from '../../games/core/types';
import type { AgeGroupCode, Vocabulary } from '../../types';
import { KokoMascot } from './KokoMascot';

interface Props {
  vocabularyList?: Vocabulary[];
  ageGroupCode?: string;
  journeyLessons?: Array<{ _id: string; title: string; vietnameseTitle?: string; lessonNumber?: number }>;
  onNavigateTab?: (tab: string) => void;
}
interface ArcadeLibrary {
  ageGroupCode: AgeGroupCode;
  vocabulary: Array<Vocabulary & { masteryLevel: number }>;
  lessons: Array<{ _id: string; title: string; vietnameseTitle?: string; unitId: string; unitNumber?: number; unitTitle: string; unitVietnameseTitle?: string; lessonNumber?: number; vocabularyCount?: number; wordIds: string[] }>;
  gameIds: string[];
}

/** The arcade and lesson stage use the same games, assets and round lifecycle.
 * The API supplies real learned words and the admin catalog; no demo words or
 * fabricated mastery are introduced when a child is new. */
export function ChildArcadeSection({ journeyLessons = [], onNavigateTab }: Props) {
  const { user } = useAuth();
  const childId = user?._id || user?.id || '';
  const [library, setLibrary] = useState<ArcadeLibrary>();
  const [lessonId, setLessonId] = useState('');
  const [gameId, setGameId] = useState<GameId | null>(null);
  const [choosingGame, setChoosingGame] = useState<GameId | null>(null);
  const [gameWords, setGameWords] = useState<Vocabulary[] | null>(null);
  const [gameRunToken, setGameRunToken] = useState('');
  const [lessonUnitFilter, setLessonUnitFilter] = useState('all');
  const [lessonSearch, setLessonSearch] = useState('');
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!childId) return;
    const abort = new AbortController();
    setError(''); setLibrary(undefined); setGameId(null);
    api.get(`/children/${childId}/arcade`, abort.signal).then(result => {
      if (!abort.signal.aborted) setLibrary(result.data);
    }).catch(error => { if (!abort.signal.aborted) setError(error.message); });
    return () => abort.abort();
  }, [childId, reload]);
  const words = useMemo(() => {
    const selected = library?.lessons.find(lesson => lesson._id === lessonId);
    return (library?.vocabulary || []).filter(word =>
      !selected || selected.wordIds.includes(word._id)
    );
  }, [library, lessonId]);
  const games = useMemo(() => {
    if (!library) return [];
    const available = getAvailableLessonGames(library.vocabulary, 1, 1, library.gameIds || []);
    const balloon = GAME_REGISTRY['balloon-float'];
    if (library.gameIds.includes('balloon-float') && !available.some(game => game.id === 'balloon-float')) {
      available.push(balloon);
    }
    return available;
  }, [library]);
  const lessonUnits = useMemo(() => {
    if (!library) return [];
    return [...new Map(library.lessons.map(lesson => [lesson.unitId, {
      id: lesson.unitId,
      number: lesson.unitNumber,
      title: lesson.unitTitle,
      vietnameseTitle: lesson.unitVietnameseTitle,
    }])).values()];
  }, [library]);
  const journeyLessonById = useMemo(
    () => new Map(journeyLessons.map(lesson => [lesson._id, lesson])),
    [journeyLessons]
  );
  const filteredLessonChoices = useMemo(() => {
    if (!library) return [];
    const query = lessonSearch.trim().toLocaleLowerCase();
    return library.lessons.filter(lesson => {
      const matchesUnit = lessonUnitFilter === 'all' || lesson.unitId === lessonUnitFilter;
      const journeyLesson = journeyLessonById.get(lesson._id);
      const englishTitle = journeyLesson?.title || lesson.title;
      const vietnameseTitle = journeyLesson?.vietnameseTitle || lesson.vietnameseTitle || '';
      const haystack = `unit ${lesson.unitNumber || ''} lesson ${journeyLesson?.lessonNumber || lesson.lessonNumber || ''} ${englishTitle} ${vietnameseTitle} ${lesson.unitTitle}`.toLocaleLowerCase();
      return matchesUnit && (!query || haystack.includes(query));
    });
  }, [library, lessonSearch, lessonUnitFilter, journeyLessonById]);
  const startGameForLesson = (lesson: ArcadeLibrary['lessons'][number], selectedGameId: GameId) => {
    const selectedGame = GAME_REGISTRY[selectedGameId];
    const lessonWords = (library?.vocabulary || [])
      .filter(word => lesson.wordIds.includes(word._id) &&
        selectedGame.supportedWordTypes.includes(getWordType(word)) &&
        (!selectedGame.requiresImage || Boolean(word.imageUrl)));
    const eligible = selectedGameId === 'mystery-boxes'
      ? lessonWords
      : [...new Map(lessonWords.map(word => [vocabularyMeaning(word), word])).values()];
    if (eligible.length < selectedGame.minVocab) return;
    const selectedWords = selectedGameId === 'mystery-boxes'
      ? shuffleArray(eligible)
      : shuffleArray(eligible).slice(0, 5);
    setLessonId(lesson._id);
    setGameRunToken(`${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
    setGameWords(selectedWords);
    setChoosingGame(null);
    setDone(false);
    setGameId(selectedGameId);
  };
  return <section className="space-y-5">
    <header className="rounded-3xl border border-teal-100 bg-white p-5 sm:p-7 flex flex-wrap items-center justify-between gap-4">
      <div><p className="text-xs font-black tracking-widest text-teal-700">NGHE · CHỌN · CÙNG CHƠI</p><h2 className="mt-2 text-2xl sm:text-3xl font-black text-slate-800">Khu vườn trò chơi của bé</h2><p className="mt-2 text-slate-600">Chơi với những từ bé đã khám phá. Mình có thể dừng và nghỉ bất cứ lúc nào.</p></div>
      <KokoMascot state="waving" size="sm" interactive={false}/>
    </header>
    {error ? <div role="alert" className="rounded-2xl bg-amber-50 p-5"><p>{error}</p><button type="button" className="mt-3 rounded-xl border p-3 font-bold" onClick={() => setReload(value => value + 1)}>Thử tải lại</button></div>
      : !library ? <p role="status" className="p-5">Koko đang chuẩn bị trò chơi…</p>
      : <>
        {done && <p role="status" className="rounded-2xl bg-teal-50 p-4 font-bold text-teal-800">Bé đã cố gắng thật tốt! Mình cùng vươn vai và nghỉ một chút nhé.</p>}
        {games.length ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{games.map((game, idx) => {
          const CARD_THEMES = [
            { bg: 'from-amber-50 via-orange-50/80 to-yellow-50', border: 'border-amber-300 hover:border-amber-400', iconBg: 'bg-white border-amber-200', btn: 'bg-amber-400 hover:bg-amber-500 text-amber-950' },
            { bg: 'from-sky-50 via-blue-50/80 to-cyan-50', border: 'border-sky-300 hover:border-sky-400', iconBg: 'bg-white border-sky-200', btn: 'bg-sky-500 hover:bg-sky-600 text-white' },
            { bg: 'from-emerald-50 via-teal-50/80 to-green-50', border: 'border-emerald-300 hover:border-emerald-400', iconBg: 'bg-white border-emerald-200', btn: 'bg-emerald-500 hover:bg-emerald-600 text-white' },
            { bg: 'from-purple-50 via-fuchsia-50/80 to-pink-50', border: 'border-purple-300 hover:border-purple-400', iconBg: 'bg-white border-purple-200', btn: 'bg-purple-500 hover:bg-purple-600 text-white' },
            { bg: 'from-rose-50 via-pink-50/80 to-orange-50', border: 'border-rose-300 hover:border-rose-400', iconBg: 'bg-white border-rose-200', btn: 'bg-rose-500 hover:bg-rose-600 text-white' },
            { bg: 'from-teal-50 via-cyan-50/80 to-sky-50', border: 'border-teal-300 hover:border-teal-400', iconBg: 'bg-white border-teal-200', btn: 'bg-teal-500 hover:bg-teal-600 text-white' },
          ];
          const t = CARD_THEMES[idx % CARD_THEMES.length];
          return (
            <button
              type="button"
              key={game.id}
              onClick={() => {
                setDone(false);
                if (game.id === 'balloon-float' || game.id === 'memory-match' || game.id === 'picture-builder' || game.id === 'mystery-boxes') {
                  const latestUnit = lessonUnits[lessonUnits.length - 1];
                  setLessonUnitFilter(latestUnit?.id || 'all');
                  setLessonSearch('');
                  setChoosingGame(game.id);
                  return;
                }
                setGameRunToken(`${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
                setGameWords(null);
                setGameId(game.id);
              }}
              className={`group relative overflow-hidden rounded-[28px] border-3 bg-gradient-to-br ${t.bg} ${t.border} p-5 text-left shadow-sm transition-all hover:shadow-lg hover:-translate-y-1 active:scale-95 motion-reduce:transform-none flex flex-col justify-between gap-4 cursor-pointer`}
            >
              <div className="absolute -top-8 -right-8 w-24 h-24 rounded-full bg-white/50 blur-xl pointer-events-none" />
              <div className="flex items-center gap-4 relative z-10">
                <div className={`w-16 h-16 sm:w-18 sm:h-18 rounded-2xl border-2 ${t.iconBg} shadow-sm flex items-center justify-center text-4xl sm:text-5xl shrink-0 group-hover:scale-110 transition-transform`}>
                  <span aria-hidden>{game.icon}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-lg sm:text-xl font-black text-slate-800 leading-tight truncate">{game.title}</h3>
                  <p className="mt-1 text-xs sm:text-sm font-bold text-slate-600 line-clamp-2">{game.subtitle}</p>
                </div>
              </div>
              <span className={`relative z-10 w-full py-2.5 px-4 rounded-2xl font-black text-sm flex items-center justify-center gap-2 shadow-xs transition-colors ${t.btn}`}>
                <span>▶</span>
                <span>Cùng chơi</span>
              </span>
            </button>
          );
        })}</div>
          : <div className="rounded-3xl border border-amber-100 bg-amber-50 p-6 text-center"><KokoMascot state="encouraging" size="sm" interactive={false}/><p className="mt-3 font-bold text-slate-800">{words.length ? 'Nhóm từ này chưa đủ để mở trò phù hợp.' : 'Bé hãy hoàn thành một bài học để mở khu trò chơi nhé!'}</p><button type="button" className="mt-4 rounded-2xl bg-teal-700 px-5 py-3 font-bold text-white" onClick={() => onNavigateTab?.('path')}>Về hành trình</button></div>}
        <p className="text-sm text-slate-500">Trò ôn giúp bé nhớ từ; phần thưởng bài học và rương quà vẫn theo hành trình. <Link className="underline font-semibold text-teal-800" to="/my-learning">Xem bài cô giao ôn ở nhà</Link></p>
      </>}
    {choosingGame && <div className="fixed inset-0 z-[60] flex items-center justify-center bg-indigo-950/65 p-3 backdrop-blur-sm sm:p-5" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setChoosingGame(null); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="arcade-lesson-title" className="relative max-h-[96dvh] w-full max-w-5xl overflow-y-auto rounded-[32px] border-4 border-white bg-[#fffdf6] shadow-[0_24px_80px_rgba(15,23,42,0.38)]">
        <header className="relative overflow-hidden bg-gradient-to-br from-amber-300 via-orange-200 to-rose-200 px-5 py-5 sm:px-7 sm:py-6">
          <span className="pointer-events-none absolute -right-5 -top-9 text-8xl opacity-15" aria-hidden>🎈</span>
          <div className="relative flex items-center gap-4 pr-12">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border-2 border-white/80 bg-white/80 text-4xl shadow-sm sm:h-16 sm:w-16" aria-hidden>{GAME_REGISTRY[choosingGame].icon}</span>
            <div><h3 id="arcade-lesson-title" className="text-xl font-black leading-tight text-slate-900 sm:text-2xl">Chọn bài bé đã hoàn thành</h3><p className="mt-1.5 text-sm font-bold text-slate-700 sm:text-base">{choosingGame === 'mystery-boxes' ? 'Chọn một bài để Mystery Boxes dùng tất cả từ vựng phù hợp của bài đó.' : `Chọn một bài để ${GAME_REGISTRY[choosingGame].title} dùng tối đa 5 từ vựng của bài đó.`}</p></div>
          </div>
          <button type="button" aria-label="Đóng" className="absolute right-4 top-4 flex min-h-11 min-w-11 items-center justify-center rounded-2xl border-2 border-white/80 bg-white/80 text-2xl font-black text-slate-700 shadow-sm transition hover:rotate-3 hover:bg-white" onClick={() => setChoosingGame(null)}>×</button>
        </header>
        <div className="p-3 sm:p-5">
        {library?.lessons.length ? <div className="space-y-4">
          <label className="block"><span className="mb-1.5 block text-sm font-black text-slate-800 sm:text-base">🔎 Tìm bài học</span><input type="search" value={lessonSearch} onChange={event => setLessonSearch(event.target.value)} placeholder="Nhập tên bài, Unit hoặc Lesson…" className="min-h-12 w-full rounded-2xl border-2 border-amber-200 bg-white px-4 text-base font-semibold text-slate-900 shadow-inner outline-none placeholder:text-slate-400 focus:border-amber-400 focus:ring-4 focus:ring-amber-100" /></label>
          <div><p className="mb-2 text-sm font-black text-slate-800 sm:text-base">🗺️ Chọn Unit</p><div className="flex gap-2 overflow-x-auto pb-2" role="group" aria-label="Lọc bài theo Unit">
            <button type="button" aria-pressed={lessonUnitFilter === 'all'} onClick={() => setLessonUnitFilter('all')} className={`min-h-11 shrink-0 rounded-full border-2 px-4 text-sm font-black transition ${lessonUnitFilter === 'all' ? 'border-amber-500 bg-amber-400 text-amber-950 shadow-[0_3px_0_#d97706]' : 'border-amber-100 bg-white text-slate-700 hover:border-amber-300'}`}>Tất cả</button>
            {lessonUnits.map(unit => <button key={unit.id} type="button" aria-pressed={lessonUnitFilter === unit.id} onClick={() => setLessonUnitFilter(unit.id)} aria-label={`Lọc Unit ${unit.number}${unit.title ? ` · ${unit.title}` : ''}`} className={`min-h-11 shrink-0 rounded-full border-2 px-4 text-sm font-black transition ${lessonUnitFilter === unit.id ? 'border-amber-500 bg-amber-400 text-amber-950 shadow-[0_3px_0_#d97706]' : 'border-amber-100 bg-white text-slate-700 hover:border-amber-300'}`}><span className="block">Unit {unit.number}{unit.title ? ` · ${unit.title}` : ''}</span>{unit.vietnameseTitle && <span className="block text-[10px] font-semibold opacity-75">{unit.vietnameseTitle}</span>}</button>)}
          </div></div>
          <p className="rounded-xl bg-sky-50 px-3 py-2 text-sm font-black text-sky-900" aria-live="polite">📘 {filteredLessonChoices.length} / {library.lessons.length} bài đã hoàn thành</p>
          {filteredLessonChoices.length ? <div className="grid grid-cols-1 gap-3 px-1 py-1 min-[520px]:grid-cols-2">{filteredLessonChoices.map(lesson => {
            const selectedGame = GAME_REGISTRY[choosingGame];
            const eligibleWords = (library?.vocabulary || [])
              .filter(word => lesson.wordIds.includes(word._id) &&
                selectedGame.supportedWordTypes.includes(getWordType(word)) &&
                (!selectedGame.requiresImage || Boolean(word.imageUrl)));
            const wordCount = choosingGame === 'mystery-boxes'
              ? eligibleWords.length
              : new Set(eligibleWords.map(vocabularyMeaning)).size;
            const journeyLesson = journeyLessonById.get(lesson._id);
            const lessonNumber = journeyLesson?.lessonNumber || lesson.lessonNumber || library.lessons.filter(item => item.unitId === lesson.unitId).findIndex(item => item._id === lesson._id) + 1;
            const englishTitle = journeyLesson?.title || lesson.title;
            const vietnameseTitle = journeyLesson?.vietnameseTitle || lesson.vietnameseTitle;
            return <button key={lesson._id} type="button" disabled={wordCount < selectedGame.minVocab} onClick={() => startGameForLesson(lesson, choosingGame)} className="group flex min-h-24 w-full items-center justify-between gap-3 rounded-3xl border-2 border-amber-200 bg-white p-3.5 text-left shadow-[0_3px_0_#fde68a] transition-colors transition-shadow hover:border-amber-400 hover:bg-amber-50 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-50 sm:p-4"><span className="flex min-w-0 items-start gap-3"><span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-lg font-black text-sky-800">{lessonNumber}</span><span className="min-w-0"><span className="block text-[11px] font-black uppercase tracking-wide text-amber-700">Unit {lesson.unitNumber || '—'} · Lesson {lessonNumber}</span><span className="mt-1 block text-base font-black leading-snug text-slate-900 sm:text-lg">{englishTitle}</span>{vietnameseTitle && <span className="mt-0.5 block text-sm font-semibold text-slate-600 sm:text-base">{vietnameseTitle}</span>}</span></span><span className="shrink-0 rounded-2xl border-2 border-teal-100 bg-teal-50 px-2.5 py-2 text-center text-sm font-black text-teal-900 sm:min-w-24 sm:px-3"><span className="block text-lg leading-tight">{wordCount}</span><span className="text-[11px]">từ vựng</span></span></button>;
          })}</div> : <p className="rounded-2xl bg-slate-50 p-5 text-center font-bold text-slate-600">Không tìm thấy bài phù hợp. Bé thử đổi Unit hoặc từ khóa nhé.</p>}
        </div> : <div className="rounded-3xl border-2 border-amber-200 bg-gradient-to-b from-amber-50 to-white p-6 text-center"><span className="text-5xl" aria-hidden>🌱</span><p className="mt-3 text-lg font-black text-slate-900">Bé cần hoàn thành một bài học trước nhé!</p><p className="mt-2 text-slate-600">Hoàn thành bài đầu tiên để mở khóa {GAME_REGISTRY[choosingGame].title}.</p><button type="button" className="mt-4 min-h-12 rounded-2xl bg-teal-700 px-5 font-black text-white shadow-[0_4px_0_#115e59] transition active:translate-y-0.5" onClick={() => { setChoosingGame(null); onNavigateTab?.('path'); }}>🗺️ Về hành trình</button></div>}
        </div>
      </section>
    </div>}
    {gameId && library && <GameRunner key={childId+lessonId+gameId+gameRunToken} allowedGameIds={[gameId]} config={{ unitId:'arcade', lessonId:'arcade-'+(lessonId||'all')+'-'+gameRunToken, gameId, targetOrder: gameWords?.map(word => word._id), vocabularyList:gameWords || words, ageGroup:library.ageGroupCode, childId }} onExit={()=>{ setGameId(null); setGameWords(null); }} onGameComplete={()=>setDone(true)} onNextGame={next=>setGameId(next as GameId)}/>}
  </section>;
}
