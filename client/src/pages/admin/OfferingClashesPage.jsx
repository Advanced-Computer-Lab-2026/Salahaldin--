import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import SortTable from '../../components/s3/SortTable.jsx';
import { S3State } from '../../components/s3/FloppyFace.jsx';
import ListPager, { usePagedRows } from '../../components/ui/ListPager.jsx';
import '../../components/s3/s3.css';
import { offeringsApi, termsApi } from '../../services/offeringsApi.js';
import { termLabel } from '../../utils/offerings.js';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Each clash names two offerings; fixing either one (another room, time or instructor) clears it.
const COLUMNS = [
  { key: 'type', header: 'Kind', width: '120px', render: (c) => (c.type === 'Room' ? 'Room' : 'Instructor') },
  { key: 'message', header: 'What clashes', width: 'minmax(0, 3fr)', render: (c) => c.message },
  {
    key: 'fix',
    header: 'Fix it in',
    width: 'minmax(0, 1fr)',
    render: (c) => (
      <span className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <Link className="btn sm" to={`/admin/offerings/${c.offering}/edit`}>
          {c.courseCode}
        </Link>
        <Link className="btn sm" to={`/admin/offerings/${c.withOffering}/edit`}>
          {c.withCourseCode}
        </Link>
      </span>
    )
  }
];

/* The room and instructor clashes between a term's offerings, with a way into each offering to fix them. */
export default function OfferingClashesPage() {
  const [searchParams] = useSearchParams();
  const termId = searchParams.get('term') || '';
  const [term, setTerm] = useState(null);
  const [clashes, setClashes] = useState({ status: 'loading', data: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setClashes((prev) => ({ ...prev, status: 'loading', error: '' }));
    Promise.all([termsApi.list({ signal: controller.signal }), offeringsApi.clashes(termId, { signal: controller.signal })])
      .then(([terms, data]) => {
        setTerm((terms || []).find((t) => t._id === termId) || null);
        setClashes({ status: 'ready', data: data || [], error: '' });
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setClashes({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [termId, reloadKey]);

  const { pageRows, pager } = usePagedRows(clashes.data, { id: 'offeringClashes', resetKey: termId });
  const rooms = clashes.data.filter((c) => c.type === 'Room').length;
  const people = clashes.data.length - rooms;
  const backTo = termId ? `/admin/offerings?term=${termId}` : '/admin/offerings';

  return (
    <Shell
      path={['ADMINISTRATOR', 'OFFERINGS', 'CLASHES']}
      backTo={backTo}
      help="Open either offering of a clash and give one session another room, time or instructor. The clash goes away once you save."
    >
      <div className="s3">
        <PageHead
          title="Clashes"
          subtitle={term ? `Rooms and instructors used twice at the same time in ${termLabel(term)}.` : 'Rooms and instructors used twice at the same time.'}
        />

        {clashes.status === 'error' && (
          <S3State
            mood="worried"
            action={
              <button type="button" className="btn" onClick={() => setReloadKey((k) => k + 1)}>
                Try again
              </button>
            }
          >
            The clashes could not load. {clashes.error}
          </S3State>
        )}

        {clashes.status === 'ready' && clashes.data.length === 0 && (
          <S3State
            mood="happy"
            action={
              <Link className="btn" to={backTo}>
                Back to offerings
              </Link>
            }
          >
            No clashes{term ? ` in ${termLabel(term)}` : ''}. Every room and instructor is used once at a time.
          </S3State>
        )}

        {clashes.status !== 'error' && (clashes.status === 'loading' || clashes.data.length > 0) && (
          <section className="win" aria-labelledby="cl-title">
            <div className="win-t wt">
              <span className="t" id="cl-title">
                {clashes.status === 'loading' ? 'Clashes' : `${plural(clashes.data.length, 'clash', 'clashes')} to fix`}
              </span>
            </div>
            {clashes.status === 'ready' && (
              <p className="cp-note">
                {[rooms && plural(rooms, 'room double-booked', 'rooms double-booked'), people && plural(people, 'instructor teaching twice at once', 'instructors teaching twice at once')]
                  .filter(Boolean)
                  .join(', ')}
                . Open either offering and change the room, the time or the instructor of that session.
              </p>
            )}
            <SortTable label="Clashes" columns={COLUMNS} rows={pageRows} getRowKey={(c) => `${c.type}-${c.offering}-${c.withOffering}`} loading={clashes.status === 'loading'} />
            <div className="lp-foot">
              <ListPager pager={pager} label="Clash pages" />
            </div>
          </section>
        )}
      </div>
    </Shell>
  );
}
