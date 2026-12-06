import { useCallback, useMemo, useState } from 'react';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Toast from '../../components/ui/Toast.jsx';
import Fold from '../../components/paper/Fold.jsx';
import Slip from '../../components/paper/Slip.jsx';
import OfficeHoursModal from '../../components/instructor/OfficeHoursModal.jsx';
import RemoveOfficeHoursModal from '../../components/instructor/RemoveOfficeHoursModal.jsx';
import { Loading, LoadFailed, NotReady } from '../../components/instructor/States.jsx';
import { useLoad } from '../../components/instructor/useLoad.js';
import { loadCurrentTerm } from '../../state/useCurrentTerm.js';
import { instructorApi, officeHoursApi } from '../../services/instructor.js';
import { dayIndex, plural, slotsIn, toMinutes } from '../../utils/instructor.js';
import './Instructor.css';
import './OfficeHoursPage.css';

const byTime = (a, b) => dayIndex(a.day) - dayIndex(b.day) || (toMinutes(a.startTime) ?? 0) - (toMinutes(b.startTime) ?? 0);

function Bookings({ hours }) {
  const list = [...(hours.bookings || [])].sort((a, b) => (toMinutes(a.startTime) ?? 0) - (toMinutes(b.startTime) ?? 0));
  return (
    <div className="col oh-body">
      {hours.note && <Slip head="Your note">{hours.note}</Slip>}
      {list.length === 0 ? (
        <p className="mut u-m-0">Nobody has booked a slot yet.</p>
      ) : (
        <div className="tbl oh-tbl" role="table" aria-label={`Bookings on ${hours.day}`}>
          <div className="th oh-row" role="row">
            <span role="columnheader">Time</span>
            <span role="columnheader">Student</span>
            <span role="columnheader">GUC ID</span>
          </div>
          {list.map((b) => (
            <div key={b.id} className="tr oh-row" role="row">
              <span role="cell" className="ins-num">
                {b.startTime}
              </span>
              <span role="cell" className="nm">
                {b.student?.name || 'Unknown student'}
              </span>
              <span role="cell">{b.student?.gucId || '—'}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function OfficeHoursPage() {
  const list = useLoad((signal) => officeHoursApi.mine({ signal }), []);
  const teaching = useLoad((signal) => loadCurrentTerm().then((t) => instructorApi.schedule(t?._id, { signal })), []);
  const [open, setOpen] = useState({});
  const [editing, setEditing] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);

  const hours = useMemo(() => [...(list.data || [])].sort(byTime), [list.data]);
  const booked = hours.reduce((n, h) => n + (h.bookings || []).length, 0);
  const teachingSlots = teaching.status === 'ready' ? teaching.data : [];
  const ready = list.status === 'ready';
  const why =
    list.status === 'notready'
      ? "Posting isn't available yet"
      : list.status === 'error'
        ? 'Load your office hours first'
        : list.status === 'loading'
          ? 'Loading your office hours'
          : '';

  const saved = (body) => {
    const wasEdit = editing !== 'new';
    setEditing(null);
    setToast(
      wasEdit ? `Office hours on ${body.day} saved.` : `Office hours posted for ${body.day}, ${body.startTime}–${body.endTime}. Students can book them now.`
    );
    list.reload();
  };

  const removed = (cancelled) => {
    const day = removing.day;
    setRemoving(null);
    setToast(
      cancelled > 0
        ? `Office hours on ${day} removed. ${plural(cancelled, 'booking was', 'bookings were')} cancelled and the students notified.`
        : `Office hours on ${day} removed.`
    );
    list.reload();
  };

  return (
    <Shell path={['INSTRUCTOR', 'OFFICE_HOURS']} help="Post the hours students can book you. Open a block to see who booked which slot.">
      <PageHead
        title="Office hours"
        subtitle={
          ready && hours.length > 0
            ? [plural(hours.length, 'block', 'blocks'), booked > 0 && plural(booked, 'booking', 'bookings')].filter(Boolean).join(' · ')
            : 'The hours students can book you'
        }
        actions={
          <button
            type="button"
            className="btn pri"
            aria-haspopup="dialog"
            aria-describedby={why ? 'oh-why' : undefined}
            disabled={Boolean(why)}
            onClick={() => setEditing('new')}
          >
            Post office hours…
          </button>
        }
        box={
          why ? (
            <span className="why" id="oh-why">
              {why}
            </span>
          ) : null
        }
      />

      <Window title={ready ? `Posted office hours · ${hours.length}` : 'Posted office hours'} icon="clock" bodyClassName="win-b col oh-wb">
        {list.status === 'loading' && <Loading what="your office hours" />}
        {list.status === 'notready' && <NotReady what="Office hours" />}
        {list.status === 'error' && <LoadFailed what="your office hours" error={list.error} onRetry={list.reload} />}
        {ready && hours.length === 0 && <EmptyState title="No office hours yet">Post office hours and students can book a slot with you.</EmptyState>}
        {ready &&
          hours.map((h) => {
            const total = slotsIn(h);
            const taken = (h.bookings || []).length;
            return (
              <Fold
                key={h.id}
                level="h3"
                title={`${h.day} · ${h.startTime}–${h.endTime}`}
                summary={[h.location, `${h.slotMinutes}-minute slots`, `${taken} / ${total} booked`].filter(Boolean).join(' · ')}
                open={Boolean(open[h.id])}
                onToggle={() => setOpen((o) => ({ ...o, [h.id]: !o[h.id] }))}
                right={
                  <span className="row oh-acts">
                    <button type="button" className="btn sm" aria-haspopup="dialog" onClick={() => setEditing(h)}>
                      Edit…
                    </button>
                    <button type="button" className="btn sm out-dan" aria-haspopup="dialog" onClick={() => setRemoving(h)}>
                      Remove…
                    </button>
                  </span>
                }
              >
                <Bookings hours={h} />
              </Fold>
            );
          })}
      </Window>

      {editing && (
        <OfficeHoursModal
          hours={editing === 'new' ? null : editing}
          teaching={teachingSlots}
          teachingKnown={teaching.status === 'ready'}
          others={hours.filter((h) => editing === 'new' || h.id !== editing.id)}
          onClose={() => setEditing(null)}
          onSaved={(_, body) => saved(body)}
        />
      )}
      {removing && <RemoveOfficeHoursModal hours={removing} onClose={() => setRemoving(null)} onDone={removed} />}
      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
