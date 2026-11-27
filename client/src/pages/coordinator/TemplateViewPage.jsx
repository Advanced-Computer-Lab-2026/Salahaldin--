import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Toast from '../../components/ui/Toast.jsx';
import WeeklyCalendar from '../../components/ui/WeeklyCalendar.jsx';
import { templatesApi } from '../../services/templatesApi.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { termLabel } from '../../utils/offerings.js';
import { shortName } from './TemplatesPage.jsx';
import './NewTemplatePage.css';

const pad2 = (n) => String(n).padStart(2, '0');
const TAG = { lecture: (n) => `L-${n}`, tutorial: (n) => `T-${pad2(n)}`, lab: (n) => pad2(n) };

// One template as it is: the study group, its courses and their groups, and the week they make.
// "Edit template" opens the step-by-step editor.
export default function TemplateViewPage() {
  const { templateId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [view, setView] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState(location.state?.toast || '');

  useEffect(() => {
    const controller = new AbortController();
    setView((prev) => ({ ...prev, status: 'loading', error: '' }));
    templatesApi
      .detail(templateId, { signal: controller.signal })
      .then((data) => setView({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setView({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [templateId, reloadKey]);

  const t = view.data;
  const termId = t?.academicTerm?._id;
  const backTo = termId ? `/coordinator/templates?term=${termId}` : '/coordinator/templates';
  const sessions = (t?.courses || []).flatMap((c) =>
    (c.slots || []).map((slot) => ({ ...slot, key: String(slot.slotId), code: c.course?.courseCode || 'Course', name: c.course?.courseName }))
  );
  const assigned = t?.assignedStudents || 0;

  return (
    <Shell path={['COORDINATOR', 'SCHEDULE_TEMPLATES', t ? shortName(t).replace(/ · /g, '_') : 'TEMPLATE']} backTo={backTo}>
      <PageHead
        title={t ? shortName(t) : 'Template'}
        subtitle={
          t
            ? `${termLabel(t.academicTerm)} · ${t.major} · Semester ${t.semester} · ${t.courses.length} ${t.courses.length === 1 ? 'course' : 'courses'} · ${t.totalCreditHours} credit hours · ${assigned} ${assigned === 1 ? 'student' : 'students'} assigned`
            : undefined
        }
        actions={
          t ? (
            <>
              <Link className="btn" to={`/coordinator/templates/${templateId}/students`}>
                Assign students →
              </Link>
              <Link className="btn pri" to={`/coordinator/templates/${templateId}/edit`}>
                Edit template
              </Link>
            </>
          ) : undefined
        }
      />

      {view.status === 'loading' && (
        <p className="px" role="status">
          Loading the template
          <span className="cur" />
        </p>
      )}

      {view.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
            <b className="px">Could not load the template</b>
            <span>{cleanMessage(view.error)}</span>
            <div className="row u-gap-8">
              <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                Try again
              </button>
              <button type="button" className="btn sm" onClick={() => navigate(backTo)}>
                Back to templates
              </button>
            </div>
          </div>
        </div>
      )}

      {view.status === 'ready' && t && (
        <section className="win tpl-win" aria-label="Template">
          <div className="tpl-sect">
            <h2 className="tpl-h">Courses</h2>
            <div className="tbl tpl-tbl" role="table" aria-label="Courses in the template">
              <div className="th tpl-vcols" role="row">
                <span role="columnheader">Course</span>
                <span role="columnheader" className="num">
                  Hours
                </span>
                <span role="columnheader">Lecture</span>
                <span role="columnheader">Tutorial</span>
                <span role="columnheader">Lab</span>
              </div>
              {t.courses.map((c) => (
                <div key={String(c.offering || c.course?._id)} className="tr ro tpl-vcols" role="row">
                  <span role="cell">
                    <span className="nm">{c.course?.courseCode}</span>
                    <span className="sub">{c.course?.courseName}</span>
                  </span>
                  <span role="cell" className="num">
                    {c.course?.creditHours ?? '—'}
                  </span>
                  {['lecture', 'tutorial', 'lab'].map((type) => (
                    <span key={type} role="cell" className={c.groups?.[type] == null ? 'mut' : undefined}>
                      {c.groups?.[type] == null ? '—' : TAG[type](c.groups[type])}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
          <div className="tpl-sect">
            <h2 className="tpl-h">Weekly schedule</h2>
            <WeeklyCalendar compact label={`Weekly schedule of ${shortName(t)}`} sessions={sessions} />
          </div>
        </section>
      )}
      <Toast message={toast} onClose={() => setToast('')} />
    </Shell>
  );
}
