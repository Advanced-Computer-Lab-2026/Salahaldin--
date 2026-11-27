import { useEffect, useState } from 'react';
import Fold from '../../components/paper/Fold.jsx';
import IndexCard from '../../components/paper/IndexCard.jsx';
import { studentsApi } from '../../services/studentsApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import './AdvisingSummary.css';

function allowanceText(allowance) {
  if (allowance.allowedHours == null) return 'Semester not recorded';
  const how = allowance.onProbation ? `${allowance.standardHours} standard − ${allowance.reductionHours} for probation` : 'standard';
  return `${allowance.allowedHours} h · ${how}`;
}

export function termSummary(data) {
  if (!data) return '';
  const { advisingReason, allowance, bachelorProject: bp } = data;
  return [
    advisingReason || 'No advising reason',
    allowance.allowedHours != null ? `${allowance.allowedHours} h allowed` : null,
    bp ? `bachelor project ${bp.eligible ? 'eligible' : 'not eligible'}` : null
  ]
    .filter(Boolean)
    .join(' · ');
}

<<<<<<< HEAD
export default function AdvisingSummary({ studentId, firstName = 'the student', mine = false, bare = false, hideSchedule = false }) {
=======
// bare: the card alone, without the "Advising this term" fold (the overview shows it next to the ID card).
export default function AdvisingSummary({ studentId, firstName = 'the student', mine = false, bare = false, showSchedule = !bare }) {
>>>>>>> origin/main
  const [view, setView] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setView({ status: 'loading', data: null, error: '' });
    studentsApi
      .advisingSummary(studentId, { signal: controller.signal })
      .then((data) => setView(data ? { status: 'ready', data, error: '' } : { status: 'error', data: null, error: 'The server sent no summary.' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', data: null, error: cleanMessage(err.message) });
      });
    return () => controller.abort();
  }, [studentId, reloadKey]);

  const summary = view.status === 'ready' ? termSummary(view.data) : view.status === 'loading' ? 'Loading…' : 'Not loaded';

  const body = (
    <>
      {view.status === 'loading' && (
        <p className="px asum-wait" role="status">
          Calculating the allowance and bachelor-project eligibility
          <span className="cur" />
        </p>
      )}
      {view.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col asum-gap">
            <b className="px">Could not load the advising summary</b>
            <span>{view.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}
<<<<<<< HEAD
      {view.status === 'ready' && <TermCard data={view.data} firstName={firstName} mine={mine} hideSchedule={hideSchedule} />}
    </>
  );
  if (bare) return body;
=======
      {view.status === 'ready' && <TermCard data={view.data} firstName={firstName} mine={mine} bare={bare} showSchedule={showSchedule} />}
    </>
  );

  if (bare) return <div className="col asum-bare">{body}</div>;
>>>>>>> origin/main
  return (
    <Fold id="overview.term" level="h2" title="Advising this term" summary={summary}>
      {body}
    </Fold>
  );
}

<<<<<<< HEAD
function TermCard({ data, firstName, mine, hideSchedule }) {
=======
function TermCard({ data, firstName, mine, bare, showSchedule = true }) {
>>>>>>> origin/main
  const { advisingReason, allowance, workflow, bachelorProject: bp } = data;
  const waiting = mine && /Draft|Not Started|Reopened/.test(workflow.status || '');

  return (
    <div className={`col asum-body ${hideSchedule ? 'ns' : ''}`.trim()}>
      <IndexCard
        title={`${workflow.academicTerm || 'This term'} advising`}
        number={!bare && allowance.semester != null ? `Semester ${allowance.semester}` : undefined}
        rows={[
          ['Advising reason', advisingReason || 'Not recorded'],
          [
            'Allowance',
            <b key="a" className="asum-n">
<<<<<<< HEAD
              {allowanceText(allowance)}
            </b>
          ],
          !hideSchedule && [
=======
              {bare && !allowance.onProbation && allowance.allowedHours != null ? `${allowance.allowedHours} h` : allowanceText(allowance)}
            </b>
          ],
          // Hidden only where the page header already shows the schedule status chip next to the name.
          showSchedule && [
>>>>>>> origin/main
            'Schedule',
            <span key="s">
              <span className={statusChipClass(workflow.status)}>{workflow.status}</span>
              {waiting ? ' waiting on you' : ''}
            </span>
          ],
          ['Bachelor project', bp ? (bp.eligible ? 'Eligible' : 'Not eligible') : 'Cannot check']
        ]}
        wide={[
<<<<<<< HEAD
          bp
            ? [bp.eligible ? 'Why eligible' : 'Why not eligible', bp.summary]
            : ['Why not', `${firstName} has no CS or DMET major yet, so there is no curriculum to check against.`]
=======
          // bare: only explain when the student is not eligible; "Eligible" needs no reason next to the ID card.
          bare && bp?.eligible
            ? null
            : bp
              ? [
                  bp.eligible ? 'Why eligible' : 'Why not eligible',
                  bare ? String(bp.summary || '').replace(/^(not )?eligible:\s*/i, '') : bp.summary
                ]
              : ['Why not', `${firstName} has no CS or DMET major yet, so there is no curriculum to check against.`]
>>>>>>> origin/main
        ]}
        stamp={!bare && bp?.eligible ? 'Eligible' : undefined}
        tail={false}
      />
    </div>
  );
}
