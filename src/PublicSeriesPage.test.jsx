import { fireEvent, render, screen, within } from '@testing-library/react';
import { vi } from 'vitest';
import PublicSeriesPage from './PublicSeriesPage';
import { act } from '@testing-library/react';
import { BLACK_HORSE } from './series';
import { subscribePublicSeries, subscribeTournament } from './services/tournamentRepository';

vi.mock('./firebase', () => ({ isFirebaseConfigured: true }));

vi.mock('./services/tournamentRepository', () => ({
  normalizeEventCode: value => String(value || '').trim().toUpperCase(),
  validateEventCode: value => /^[A-Z0-9]{4,10}$/.test(String(value || '').trim().toUpperCase()),
  subscribePublicSeries: vi.fn((code, onSeries) => {
    onSeries({
      id: code,
      publicCode: code,
      name: '模擬賽',
      description: '系列說明',
      clientUpdatedAt: '2026-08-13T10:00:00.000Z',
      sync: { fromCache: false },
      events: [
        { id: 'one', name: '8/19', eventCode: code === 'REGSER' ? 'REG819' : code === 'MISSING' ? 'GONE819' : 'MOCK819', judgeCount: 3, doubleElimination: true },
        { id: 'two', name: '8/21', eventCode: 'MOCK821', judgeCount: 3, doubleElimination: true },
        { id: 'three', name: '8/26', eventCode: 'MOCK826', judgeCount: 3, doubleElimination: true },
        ...(code === 'WITHFINAL' ? [{ id: 'final', name: '最終戰', eventCode: 'FINAL1', rulesVersion: 'final-26-27' }] : [])
      ]
    });
    return vi.fn();
  }),
  subscribeTournament: vi.fn((code, onTournament) => {
    if (code === 'GONE819') { onTournament(null); return vi.fn(); }
    onTournament({
      id: code,
      phase: code === 'REG819' ? 'registration' : code === 'MOCK819' ? 'finished' : 'playing',
      players: ['MOCK819', 'REG819'].includes(code) ? [{ id: 'alice', name: 'Alice', wins: 1, votes: 3 }] : [],
      rounds: code === 'MOCK819' ? [[{
        id: 'm1', p1: { id: 'alice', name: 'Alice' }, p2: { id: 'bob', name: 'Bob' }, p1Votes: 3, p2Votes: 0
      }]] : [],
      clientUpdatedAt: '2026-08-13T10:01:00.000Z',
      sync: { fromCache: false }
    });
    return vi.fn();
  })
}));

beforeEach(() => {
  window.history.replaceState({}, '', '/');
  window.scrollTo = vi.fn();
});

const openEvents = () => fireEvent.click(screen.getByRole('link', { name: '單場賽事' }));

test('預設排名，切換至單場頁仍使用原本訂閱，上一頁回到排名', async () => {
  window.history.replaceState({}, '', '/?series=SIM2026');
  subscribeTournament.mockClear();
  render(<PublicSeriesPage initialCode="SIM2026" />);
  const mobile = await screen.findByLabelText('手機版系列積分排名');
  expect(mobile).toHaveTextContent('總積分100');
  expect(mobile).toHaveTextContent('8/19100');
  expect(screen.getByRole('link', { name: '排名' })).toHaveAttribute('aria-current', 'page');
  expect(screen.queryByRole('link', { name: '查看單場賽況' })).toBeNull();
  openEvents();
  expect(window.location.search).toBe('?series=SIM2026&view=events');
  expect(screen.queryByRole('searchbox')).toBeNull();
  expect(screen.getByRole('link', { name: '單場賽事' })).toHaveAttribute('aria-current', 'page');
  expect(screen.getAllByRole('link', { name: '查看單場賽況' })[0]).toHaveAttribute('href', '/?event=MOCK819');
  expect(screen.getByText('已完賽')).toBeInTheDocument();
  expect(screen.getAllByText('進行中')).toHaveLength(2);
  act(() => window.history.back());
  expect(await screen.findByRole('rowheader', { name: 'Alice' })).toBeInTheDocument();
  expect(subscribeTournament).toHaveBeenCalledTimes(3);
});

test('黑馬排名顯示雙名，可用任一名稱搜尋並保留原名次與積分', async () => {
  subscribePublicSeries.mockImplementationOnce((_code, publish) => {
    publish({ ...BLACK_HORSE, events: BLACK_HORSE.events.slice(0, 1) });
    return vi.fn();
  });
  subscribeTournament.mockImplementationOnce((code, publish) => {
    publish({ id: code, phase: 'finished', rounds: [], players: [
      { id: '5fe98947-a005-4011-832a-f3c64a2bb845', name: '六月就要碩士畢業' },
      { id: 'unknown', name: '其他選手' }
    ] });
    return vi.fn();
  });
  render(<PublicSeriesPage initialCode="BH2627" />);
  const mobile = await screen.findByLabelText('手機版系列積分排名');
  const desktop = screen.getByLabelText('桌面版系列積分排名');
  const input = screen.getByRole('searchbox', { name: '搜尋選手' });
  const row = within(mobile).getByText('六月就要碩士畢業').closest('li');
  expect(within(row).getByText('第一場')).toBeInTheDocument();
  expect(within(desktop).getByRole('columnheader', { name: '第一場' })).toBeInTheDocument();
  const unfiltered = row.textContent;
  for (const term of [' 比利 ', '碩士']) {
    fireEvent.change(input, { target: { value: term } });
    expect(within(mobile).getAllByRole('listitem')).toHaveLength(1);
    expect(row.textContent).toBe(unfiltered);
    expect(within(desktop).getByText('比利')).toBeInTheDocument();
    expect(row).not.toHaveTextContent('常用打師名');
  }
  fireEvent.change(input, { target: { value: 'nobody' } });
  expect(screen.getByText('找不到符合的選手。')).toBeInTheDocument();
  openEvents();
  expect(screen.getByRole('heading', { name: '積分賽第一場' })).toBeInTheDocument();
});

test('尚未完賽仍先顯示排名公布提示，可前往單場頁', async () => {
  render(<PublicSeriesPage initialCode="REGSER" />);
  expect(await screen.findByText('積分排名將在首場完賽後公布。')).toBeInTheDocument();
  expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  openEvents();
  expect(screen.getByText('報名中')).toBeInTheDocument();
});

test.each(['&view=events', '#series-events'])('直接開啟單場列表 %s，保留尚未公開提示', async suffix => {
  window.history.replaceState({}, '', '/?series=MISSING' + suffix);
  render(<PublicSeriesPage initialCode="MISSING" />);
  expect(await screen.findByText('尚未公開')).toBeInTheDocument();
  expect(screen.queryByText('載入中')).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: '系列積分排名' })).toBeNull();
});

test('最終戰只出現在單場頁', async () => {
  render(<PublicSeriesPage initialCode="WITHFINAL" />);
  await screen.findByLabelText('手機版系列積分排名');
  expect(screen.queryByText('最終戰')).toBeNull();
  openEvents();
  expect(screen.getByRole('heading', { name: '最終戰' })).toBeInTheDocument();
});

test('系列 metadata 與名稱更新保留場次資料及訂閱，新增場次仍會載入', async () => {
  subscribePublicSeries.mockClear();
  subscribeTournament.mockClear();
  render(<PublicSeriesPage initialCode="SIM2026" />);
  expect(await screen.findByRole('rowheader', { name: 'Alice' })).toBeInTheDocument();
  const [, publishSeries] = subscribePublicSeries.mock.calls[0];
  const events = [
    { id: 'one', name: '新場名', eventCode: 'MOCK819', judgeCount: 3 },
    { id: 'two', name: '8/21', eventCode: 'MOCK821', judgeCount: 3 },
    { id: 'three', name: '8/26', eventCode: 'MOCK826', judgeCount: 3 }
  ];
  act(() => publishSeries({ id: 'SIM2026', name: '更新名稱', events, sync: { fromCache: false } }));
  expect(subscribeTournament).toHaveBeenCalledTimes(3);
  expect(screen.getByRole('rowheader', { name: 'Alice' })).toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: '新場名' })).toBeInTheDocument();
  act(() => publishSeries({ id: 'SIM2026', name: '更新名稱', events: [...events, { id: 'four', name: '新場次', eventCode: 'NEW123' }] }));
  expect(subscribeTournament).toHaveBeenCalledWith('NEW123', expect.any(Function), expect.any(Function));
});

test('排名省略積分提示，場次讀取失敗仍可查看個別狀態', async () => {
  let rejectStation;
  subscribeTournament.mockImplementationOnce((_code, _onData, onError) => {
    rejectStation = onError;
    return () => {};
  });
  render(<PublicSeriesPage initialCode="SIM2026" />);
  expect(await screen.findByText('等待場次資料以確認積分排名。')).toBeInTheDocument();
  expect(screen.queryByText(/積分暫列|只有公開且已完賽場次計分/)).not.toBeInTheDocument();
  act(() => rejectStation({ code: 'unavailable' }));
  openEvents();
  expect(screen.getByText('讀取失敗')).toBeInTheDocument();
  expect(screen.queryByText('載入中')).not.toBeInTheDocument();
});
