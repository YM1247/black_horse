import PublicSeriesRanking from './PublicSeriesRanking';
import { PublicBrand, PublicBottomNav, PublicNotice, publicSeriesName } from './PublicLayout';
import { FINAL } from './seasonTournament';
import React, { useEffect, useMemo, useState } from 'react';
import { isFirebaseConfigured } from './firebase';
import { buildSeriesStandings } from './series';
import {
  normalizeEventCode,
  subscribePublicSeries,
  subscribeTournament,
  validateEventCode
} from './services/tournamentRepository';

const PHASE_LABELS = {
  registration: '報名中',
  playing: '進行中',
  finished: '已完賽'
};

const formatUpdateTime = (value) => {
  if (!value) return '尚未取得';
  const date = value?.toDate?.() || new Date(value);
  if (Number.isNaN(date.getTime())) return '尚未取得';
  return new Intl.DateTimeFormat('zh-TW', {
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
  }).format(date);
};

function readSeriesView() {
  const view = new URLSearchParams(window.location.search).get('view');
  if (view === 'events' || view === 'ranking') return view;
  return window.location.hash === '#series-events' ? 'events' : 'ranking';
}

export default function PublicSeriesPage({ initialCode = '' }) {
  const normalizedInitialCode = normalizeEventCode(initialCode);
  const [input, setInput] = useState(normalizedInitialCode);
  const [publicCode, setPublicCode] = useState(validateEventCode(normalizedInitialCode) ? normalizedInitialCode : '');
  const [series, setSeries] = useState(null);
  const [failedEvents, setFailedEvents] = useState({});
  const [tournamentsByCode, setTournamentsByCode] = useState({});
  const [status, setStatus] = useState(publicCode ? 'loading' : 'idle');
  const [error, setError] = useState('');
  const [retryKey, setRetryKey] = useState(0);
  const [activeView, setActiveView] = useState(readSeriesView);
  const [playerQuery, setPlayerQuery] = useState('');
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);

  useEffect(() => { setPlayerQuery(''); }, [publicCode]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const handlePopState = () => {
      const code = normalizeEventCode(new URLSearchParams(window.location.search).get('series') || '');
      setActiveView(readSeriesView());
      if (code === publicCode) return;
      setSeries(null);
      setTournamentsByCode({});
      setInput(code);
      setPublicCode(validateEventCode(code) ? code : '');
      setStatus(validateEventCode(code) ? 'loading' : 'idle');
      setError('');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('popstate', handlePopState);
    };
  }, [publicCode]);

  useEffect(() => {
    document.title = series?.name ? `${publicSeriesName(series)}｜${activeView === 'events' ? '單場賽事' : '系列賽排名'}` : '黑馬記念｜公開系列賽';
  }, [series?.name, series?.publicCode, activeView]);

  useEffect(() => {
    setSeries(null);
    setTournamentsByCode({});
    if (!isFirebaseConfigured || !publicCode) return undefined;
    setStatus('loading');
    setError('');
    return subscribePublicSeries(publicCode, data => {
      setSeries(data);
      setStatus(data ? 'ready' : 'not-found');
    }, firebaseError => {
      setSeries(null);
      setStatus('error');
      setError(firebaseError.code === 'permission-denied'
        ? '此系列賽不存在或尚未公開。'
        : '讀取系列賽失敗，請稍後再試。');
    });
  }, [publicCode, retryKey]);

  const eventCodesKey = JSON.stringify((series?.events || []).map(event => event.eventCode));
  useEffect(() => {
    const events = JSON.parse(eventCodesKey).map(eventCode => ({ eventCode }));
    setTournamentsByCode({});
    setFailedEvents({});
    if (!events.length) return undefined;
    const unsubscribers = events.map(event => subscribeTournament(event.eventCode, tournament => {
      setTournamentsByCode(current => ({ ...current, [event.eventCode]: tournament }));
    }, firebaseError => {
      setFailedEvents(current => ({ ...current, [event.eventCode]: firebaseError.code === 'permission-denied' ? '尚未公開' : '讀取失敗' }));
      if (firebaseError.code === 'permission-denied') {
        setTournamentsByCode(current => {
          return { ...current, [event.eventCode]: null };
        });
      }
      setError(firebaseError.code === 'permission-denied'
        ? `場次 ${event.eventCode} 已取消公開。`
        : `場次 ${event.eventCode} 暫時無法更新。`);
    }));
    return () => unsubscribers.forEach(unsubscribe => unsubscribe());
  }, [eventCodesKey, retryKey]);

  const tournaments = useMemo(() => Object.values(tournamentsByCode).filter(Boolean), [tournamentsByCode]);
  const standings = useMemo(() => buildSeriesStandings(series, tournaments), [series, tournaments]);
  const scoringEvents = (series?.events || [])
    .filter(event => event.rulesVersion !== FINAL)
    .map(event => event.eventCode === 'BH2627S1' && event.name === '積分賽第一場'
      ? { ...event, name: '第一場' }
      : event);
  const loaded = scoringEvents.filter(e => tournamentsByCode[e.eventCode] && !failedEvents[e.eventCode]).length;
  const partial = loaded < scoringEvents.length;
  const hasRanking = standings.length > 0 && Boolean(series?.events?.some(event => event.rulesVersion !== FINAL && tournamentsByCode[event.eventCode]?.phase === 'finished'));
  const isUsingCache = Boolean(series?.sync?.fromCache || tournaments.some(tournament => tournament.sync?.fromCache));
  const lastUpdatedAt = tournaments.reduce((latest, tournament) => {
    const value = tournament.clientUpdatedAt || '';
    return value > latest ? value : latest;
  }, series?.clientUpdatedAt || '');

  const handleLookup = (event) => {
    event.preventDefault();
    const code = normalizeEventCode(input);
    if (!validateEventCode(code)) {
      setError('系列代碼需為 4–10 位英文字母或數字。');
      return;
    }
    if (code === publicCode) {
      setRetryKey(value => value + 1);
      return;
    }
    setSeries(null);
    setTournamentsByCode({});
    setStatus('loading');
    window.history.pushState({}, '', `${window.location.pathname}?series=${code}`);
    setPublicCode(code);
    setActiveView('ranking');
  };

  const changeView = (view, href) => {
    window.history.pushState({}, '', href);
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  return (
    <main className={`spectator-page public-ink${series ? '' : ' public-ink--no-nav'}`}>
      <div className="public-container">
        <PublicBrand title={publicSeriesName(series) || '公開系列賽查詢'} />
        <div className="public-content">
        <details hidden={Boolean(series)} id="public-lookup" className="public-code-lookup" open={!series}>
          <summary>{series ? '切換系列' : '查詢系列'}</summary>
          <form onSubmit={handleLookup} className="public-code-form">
            <label htmlFor="public-series-code">系列代碼</label>
            <div><input id="public-series-code" value={input} onChange={event => setInput(event.target.value.toUpperCase())}
              placeholder="輸入系列代碼" autoCapitalize="characters" autoComplete="off" spellCheck={false} />
            {isFirebaseConfigured && input.trim() && <button>查詢</button>}</div>
          </form>
        </details>
        {!isFirebaseConfigured && <p className="public-empty" role="status">此部署尚未設定 Firebase，暫時無法查詢雲端系列賽。</p>}

        {series && (!isOnline || isUsingCache) && <PublicNotice tone="offline" onRetry={isOnline ? () => setRetryKey(value => value + 1) : undefined}>
          {isOnline ? '正在連線，暫時顯示快取資料。' : '目前離線，顯示快取資料。'}{lastUpdatedAt && `最後更新：${formatUpdateTime(lastUpdatedAt)}`}
        </PublicNotice>}
        {error && <PublicNotice tone="error" onRetry={isOnline ? () => setRetryKey(value => value + 1) : undefined}>{error}</PublicNotice>}
        {status === 'loading' && isFirebaseConfigured && <div role="status" className="public-empty">正在載入系列賽…</div>}
        {status === 'not-found' && <div className="public-empty">找不到此公開系列賽。</div>}
        {status === 'idle' && <div className="public-empty">請輸入系列代碼。</div>}

        {series && (
          <>
            {isOnline && !isUsingCache && !partial && <div className="public-sync" role="status">
              即時更新中{lastUpdatedAt && `・更新 ${formatUpdateTime(lastUpdatedAt)}`}
            </div>}
            {activeView === 'events' ? <section id="series-events" className="mb-8">
              <h2 className="text-2xl font-black text-[#b6d2d4] mb-4">單場賽事</h2>
              <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
                {series.events.map(event => {
                  const tournament = tournamentsByCode[event.eventCode];
                  return (
                    <article key={event.id} className="public-series-event">
                      <h3>{event.name}</h3>
                      <div className="public-series-event-meta">
                        <span>#{event.eventCode}</span>
                        <span>{failedEvents[event.eventCode] || (tournament ? PHASE_LABELS[tournament.phase] || tournament.phase : Object.hasOwn(tournamentsByCode, event.eventCode) ? '尚未公開' : '載入中')}</span>
                      </div>
                      <p className="public-series-event-rules">
                        {event.judgeCount} 位評審・{event.doubleElimination ? '兩敗淘汰' : '不淘汰'}
                      </p>
                      <a href={`${window.location.pathname}?event=${event.eventCode}`} className="public-series-event-link">
                        查看單場賽況
                      </a>
                    </article>
                  );
                })}
                {series.events.length === 0 && <div className="public-empty">目前沒有公開場次。</div>}
              </div>
            </section> : <section id="series-ranking">
              <h2>系列積分排名</h2>
              {hasRanking
                ? <PublicSeriesRanking standings={standings} scoringEvents={scoringEvents} query={playerQuery} onQueryChange={setPlayerQuery} />
                : <p className="public-empty">{partial ? '等待場次資料以確認積分排名。' : '積分排名將在首場完賽後公布。'}</p>}
            </section>}
          </>
        )}
        </div>
      </div>
      {series && <PublicBottomNav series seriesCode={publicCode} activeView={activeView} onViewChange={changeView} />}
    </main>
  );
}
