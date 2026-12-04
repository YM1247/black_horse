import React from 'react';
import { PublicPlayerSearch } from './PublicLayout';
import SeriesEventPoints from './SeriesEventPoints';

function CommonName({ standing }) {
  return standing.commonName && <p className="series-common-name">
    <span>常用打師名</span> {standing.commonName}
  </p>;
}

export default function PublicSeriesRanking({ standings, scoringEvents, query, onQueryChange }) {
  const term = query.trim().toLocaleLowerCase();
  const visible = standings.filter(player => [player.name, player.commonName].some(name =>
    name?.toLocaleLowerCase().includes(term)));

  return <>
    <p className="series-scoring-note">只有公開且已完賽場次計分</p>
    <PublicPlayerSearch id="series-player-search" label="搜尋比賽名或常用打師名" value={query} onChange={onQueryChange} />
    {visible.length === 0 ? <p className="public-empty" role="status">找不到符合的選手。</p> : <>
      <ol className="series-rank-list md:hidden" aria-label="手機版系列積分排名">
        {visible.map(standing => <li key={standing.id || standing.name}>
          <span className="series-place"><span className="sr-only">名次 </span>{standing.displayRank}</span>
          <h3 className="series-entry-name">{standing.name}</h3>
          <div className="series-total"><span>總積分</span><strong>{standing.totalPoints}</strong></div>
          <div className="series-entry-details">
            <CommonName standing={standing} />
            <dl className="series-station-scores" aria-label="單場積分">
              {scoringEvents.map(event => <div key={event.id}>
                <dt>{event.name}</dt><dd><SeriesEventPoints standing={standing} eventCode={event.eventCode} /></dd>
              </div>)}
            </dl>
          </div>
        </li>)}
      </ol>
      <div className="series-rank-table hidden md:block" aria-label="桌面版系列積分排名">
        <table>
          <thead><tr>
            <th scope="col">排名</th><th scope="col">比賽名</th><th scope="col">總積分</th>
            {scoringEvents.map(event => <th scope="col" key={event.id}>{event.name}</th>)}
          </tr></thead>
          <tbody>{visible.map(standing => <tr key={standing.id || standing.name}>
            <td className="series-place">{standing.displayRank}</td>
            <th scope="row"><strong className="series-entry-name">{standing.name}</strong><CommonName standing={standing} /></th>
            <td className="series-total"><strong>{standing.totalPoints}</strong></td>
            {scoringEvents.map(event => <td key={event.id}><SeriesEventPoints standing={standing} eventCode={event.eventCode} /></td>)}
          </tr>)}</tbody>
        </table>
      </div>
    </>}
  </>;
}
