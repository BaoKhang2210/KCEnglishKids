import { useCallback, useEffect, useState } from 'react';
import { Award, Bell, Flame, Star, Target, Clock3 } from 'lucide-react';
import confetti from 'canvas-confetti';
import { recognitionApi, recognitionDate } from '../../services/recognitionApi';
import type { ChildRecognition } from '../../services/recognitionApi';
import { useAuth } from '../../context/AuthContext';
import { useRewards } from '../../context/RewardContext';
import { sfx } from '../../utils/audio';
import { ChildBadgesModal } from './ChildBadgesModal';
import { CertificateModal } from './CertificateModal';

export function ChildRecognitions({ streakDays }: { streakDays?: number } = {}) {
  const { user } = useAuth();
  const { rewards } = useRewards();
  const [items, setItems] = useState<ChildRecognition[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(false);
  const [showBadgesModal, setShowBadgesModal] = useState(false);
  const [selectedCertificate, setSelectedCertificate] = useState<ChildRecognition | null>(null);

  const load = useCallback(() => setRetry(value => value + 1), []);

  useEffect(() => {
    if (user?.role !== 'CHILD') return;
    let active = true;
    const refresh = () => {
      if (document.hidden) return;
      setLoading(true);
      recognitionApi.mine().then(response => {
        if (active) {
          setItems(response.data || []);
          setLoadError(false);
        }
      }).catch(() => {
        if (active) setLoadError(true);
      }).finally(() => {
        if (active) setLoading(false);
      });
    };
    refresh();
    const interval = window.setInterval(refresh, 60000);
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', refresh);
    };
  }, [user?._id, user?.role, retry]);

  const markRead = async (item: ChildRecognition) => {
    setBusy(item._id);
    setError('');
    try {
      await recognitionApi.read(item._id);
      setItems(current => current.map(row => row._id === item._id ? { ...row, readAt: new Date().toISOString() } : row));
      sfx.playStarFanfare();
      try {
        confetti({
          particleCount: 120,
          spread: 80,
          origin: { y: 0.6 }
        });
      } catch (_) {}
    } catch {
      setError('Chưa lưu được lời khen. Bé thử lại nhé!');
    } finally {
      setBusy('');
    }
  };

  if (user?.role !== 'CHILD') return null;

  const unread = items.filter(item => !item.readAt);
  const visible = expanded ? items : items.filter((item, index) => !item.readAt || index < 2);

  // Accurate real data directly from system rewards state
  const totalStars = rewards?.totalStars ?? 0;
  const explorerLevel = rewards?.explorerLevel || {
    level: 1,
    title: 'Mầm Nhí Khám Phá',
    titleEn: 'Sprout Explorer',
    icon: '🌱',
    progressPercent: 20
  };
  const streak = streakDays ?? (user as any)?.streak ?? 1;
  const completedLessons = rewards?.completedLessons ?? 0;

  return (
    <section
      className="relative w-full my-6 overflow-hidden rounded-[22px] border-2 border-amber-200 bg-gradient-to-br from-[#FFFDF7] to-[#FEF9E7] p-4 text-slate-900 shadow-[0_6px_18px_rgba(245,158,11,0.08)] sm:p-5"
      aria-label="Góc vinh danh và bảng vàng thành tích của bé"
    >
      <header className="relative z-10 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-300 bg-gradient-to-br from-amber-300 to-amber-500 text-2xl shadow-sm" aria-hidden="true">
            🏆
          </div>
          <h2 className="text-2xl font-black leading-tight text-amber-950 sm:text-3xl">
            Góc Vinh Danh Của Bé
          </h2>
          <span className="inline-flex max-w-44 items-center truncate rounded-full border border-amber-200 bg-amber-100 px-3 py-1.5 text-base font-extrabold text-amber-900" title={user.name}>
            {user.name}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {unread.length > 0 && (
            <span
              role="status"
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-100/80 px-3 py-1.5 text-base font-bold text-amber-900"
            >
              <Bell className="h-4 w-4 fill-amber-700 text-amber-700" /> {unread.length} lời khen mới
            </span>
          )}
          {unread.length === 0 && (
            <span role="status" className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-100/80 px-3 py-1.5 text-base font-bold text-amber-900">
              <Clock3 className="h-4 w-4 text-amber-700" aria-hidden />
              {loading ? 'Đang cập nhật bảng vàng' : loadError ? 'Chưa tải được bảng vinh danh' : items.length === 0 ? 'Chờ Thầy Cô công bố Bảng Vàng tuần này' : 'Cúp vinh danh từ Thầy Cô & Nhà Trường'}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              sfx.playPop();
              setShowBadgesModal(true);
            }}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border-2 border-amber-300 bg-white px-3.5 py-1.5 text-base font-extrabold text-amber-900 shadow-sm transition-colors hover:bg-amber-50 active:scale-95"
          >
            <Award className="h-4 w-4 text-amber-600" />
            <span>Bộ Sưu Tập</span>
          </button>
        </div>
      </header>

      {loadError && (
        <div className="relative z-10 mt-4 rounded-2xl bg-amber-100/90 p-4 text-sm sm:text-base font-bold text-amber-900 flex items-center justify-between gap-3 shadow-inner">
          <span>Chưa tải được bảng vinh danh từ thầy cô.</span>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="rounded-xl bg-amber-500 px-4 py-1.5 font-black text-white hover:bg-amber-600 transition-colors cursor-pointer"
          >
            Thử lại
          </button>
        </div>
      )}
      {error && <p role="alert" className="relative z-10 mt-3 text-sm sm:text-base font-bold text-rose-700">{error}</p>}

      {/* SECTION 1: OFFICIAL AWARDS PUBLISHED BY TEACHER / SCHOOL (IF ANY) */}
      {items.length > 0 && (
        <div className="relative z-10 mt-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs sm:text-sm font-black uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
              🎖️ Cúp Vinh Danh Từ Thầy Cô & Nhà Trường
            </span>
          </div>

          <div className={visible.length === 1 ? 'grid gap-4' : 'grid gap-4 md:grid-cols-2'}>
            {visible.map(item => {
              const isUnread = !item.readAt;
              return (
                <article
                  key={item._id}
                  className={`relative overflow-hidden rounded-3xl border-3 p-5 sm:p-6 transition-all ${
                    isUnread
                      ? 'border-amber-400 bg-gradient-to-br from-amber-100 via-yellow-50 to-white shadow-xl'
                      : 'border-amber-200 bg-white shadow-md'
                  }`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-3.5 sm:gap-4">
                      <span className="flex h-14 w-14 sm:h-16 sm:w-16 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-3xl sm:text-4xl shadow-inner border-2 border-amber-300">
                        {item.reward?.symbol || '⭐'}
                      </span>
                      <div>
                        <span className="inline-block px-3 py-1 rounded-full text-[11px] sm:text-xs font-black uppercase tracking-wide bg-amber-200 text-amber-950 mb-1">
                          {item.kind === 'WEEK' ? 'Tuần Này' : 'Tháng Này'} · {item.className}
                        </span>
                        <h3 className="text-lg sm:text-xl md:text-2xl font-black text-amber-950 leading-tight">
                          {item.reward?.title || 'Ngôi sao chăm chỉ'}
                        </h3>
                      </div>
                    </div>
                    {isUnread && (
                      <span className="h-3.5 w-3.5 rounded-full bg-orange-500 animate-ping shrink-0" title="Chưa đọc" />
                    )}
                  </div>

                  <p className="mt-3.5 text-sm sm:text-base md:text-lg font-bold text-slate-800 leading-relaxed">
                    🎉 Hoan hô <span className="text-amber-950 font-black">{item.name}</span>! Bé đạt thành tích xuất sắc với{' '}
                    <span className="text-amber-900 font-black inline-flex items-center gap-1 bg-amber-200/80 px-2.5 py-0.5 rounded-xl">
                      ⭐ {item.stars} sao
                    </span>{' '}
                    trong kỳ học tập vừa qua!
                  </p>

                  {item.reward?.suggestion && (
                    <p className="mt-3 text-xs sm:text-sm text-amber-900 bg-amber-50/80 rounded-2xl p-3 border border-amber-200 font-semibold">
                      💡 {item.reward.suggestion}
                    </p>
                  )}

                  <div className="mt-4 flex items-center justify-between gap-3 border-t border-amber-100 pt-3 text-xs sm:text-sm font-bold text-slate-500">
                    <span>
                      {recognitionDate(item.periodStart)} – {recognitionDate(new Date(new Date(item.periodEnd).getTime() - 1).toISOString())}
                    </span>
                    <div className="flex items-center gap-2">
                      {!item.readAt ? (
                        <button
                          type="button"
                          disabled={busy === item._id}
                          onClick={() => {
                            markRead(item);
                            setSelectedCertificate(item);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 px-4 py-2 sm:px-5 sm:py-2.5 text-xs sm:text-sm font-black text-amber-950 shadow-md active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                        >
                          <Award className="h-4 w-4" />
                          <span>{busy === item._id ? 'Đang mở…' : '🎈 Nhận & Xem Giấy Khen'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setSelectedCertificate(item)}
                          className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-400 hover:bg-amber-500 text-amber-950 px-4 py-2 sm:px-5 sm:py-2.5 text-xs sm:text-sm font-black shadow-xs active:scale-95 transition-all cursor-pointer"
                        >
                          <Award className="h-4 w-4 text-amber-900" />
                          <span>Xem Giấy Khen</span>
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {items.length > 2 && (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => {
                sfx.playPop();
                setExpanded(value => !value);
              }}
              className="mt-2 text-xs sm:text-sm font-black text-amber-900 underline hover:text-amber-950 cursor-pointer"
            >
              {expanded ? 'Thu gọn vinh danh' : `Xem thêm ${items.length - 2} vinh danh trước đây`}
            </button>
          )}
        </div>
      )}

      {/* Child's own learning milestones; the teacher/school cup cards above stay unchanged. */}
      <div className="relative z-10 mt-3 grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 md:grid-cols-4">
        <article className="flex h-full items-start gap-3 rounded-2xl border-2 border-amber-200 bg-white p-3">
          <span className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-xl text-green-700" aria-hidden="true">
            {explorerLevel.icon}
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-base font-extrabold uppercase tracking-wide text-amber-900">Level {explorerLevel.level}</span>
              <span className="truncate text-base font-bold text-slate-600">{explorerLevel.titleEn}</span>
            </div>
            <h3 className="text-xl font-black leading-tight text-slate-800" title={explorerLevel.title}>{explorerLevel.title}</h3>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-amber-100" role="progressbar" aria-label={`Tiến độ ${explorerLevel.title}`} aria-valuenow={explorerLevel.progressPercent || 0} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-gradient-to-r from-amber-500 to-yellow-400 transition-all duration-500" style={{ width: `${Math.max(0, Math.min(100, explorerLevel.progressPercent || 0))}%` }} />
            </div>
          </div>
        </article>

        <article className="flex h-full items-center gap-3 rounded-2xl border-2 border-orange-200 bg-white p-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-orange-600" aria-hidden="true">
            <Flame className="h-6 w-6 fill-orange-500 text-orange-600" />
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-base font-extrabold uppercase tracking-wide text-orange-900">Chuyên cần</span>
            <p className="text-3xl font-black leading-tight tabular-nums text-orange-600">{streak} ngày</p>
          </div>
        </article>

        <article className="flex h-full items-center gap-3 rounded-2xl border-2 border-yellow-300 bg-white p-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-yellow-100 text-amber-600" aria-hidden="true">
            <Star className="h-6 w-6 fill-yellow-400 text-yellow-500" />
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-base font-extrabold uppercase tracking-wide text-amber-900">Kho sao</span>
            <div className="flex items-center gap-1">
              <span className="text-3xl font-black leading-tight tabular-nums text-amber-900">{totalStars}</span>
              <Star className="h-4 w-4 fill-amber-500 text-amber-600" aria-hidden="true" />
            </div>
          </div>
        </article>

        <article className="flex h-full items-center gap-3 rounded-2xl border-2 border-emerald-200 bg-white p-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600" aria-hidden="true">
            <Target className="h-6 w-6 text-emerald-600" />
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-base font-extrabold uppercase tracking-wide text-emerald-900">Bài học</span>
            <p className="text-3xl font-black leading-tight tabular-nums text-emerald-700">{completedLessons} bài</p>
          </div>
        </article>
      </div>

      {/* BADGES & STICKERS MODAL */}
      <ChildBadgesModal
        isOpen={showBadgesModal}
        onClose={() => setShowBadgesModal(false)}
        totalStars={totalStars}
        completedCount={completedLessons}
        childName={user?.name || 'Bé'}
      />

      {/* CERTIFICATE OF HONOR MODAL */}
      {selectedCertificate && (
        <CertificateModal
          recognition={selectedCertificate}
          userAvatar={user?.avatar}
          userAvatarUrl={user?.avatarUrl}
          onClose={() => setSelectedCertificate(null)}
        />
      )}
    </section>
  );
}
