import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useParams, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import Field from '../../components/ui/Field.jsx';
import Floppy from '../../components/ui/Floppy.jsx';
import Toast from '../../components/ui/Toast.jsx';
import RankedList from '../../components/RankedList.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { ROLE_LABELS, getRoleKey } from '../../config/navigation.js';
import { studentsApi } from '../../services/studentsApi.js';
import { academicTermsApi } from '../../services/academicTermsApi.js';
import { preferencesApi } from '../../services/preferencesApi.js';
import { termName } from '../../utils/academicTerms.js';
import { formatDateTime } from '../../utils/formatDate.js';
import { daysOffText, groupText, pickAdvisingTerm, rangeText, toForm } from '../../utils/preferences.js';
import StudentRecordTabs from '../../components/StudentRecordTabs.jsx';
import './StudentPreferencesPage.css';

const VIEWERS = {
  advisor: {
    path: ['ADVISOR', 'ADVISING_STUDENTS', 'PREFERENCES'],
    backTo: (id) => `/advisor/students/${id}`
  },
  coordinator: {
    path: ['COORDINATOR', 'PEOPLE', 'PREFERENCES'],
    backTo: (id) => `/coordinator/people/${id}`
  }
};

const byNewest = (a, b) => new Date(b.termStart).getTime() - new Date(a.termStart).getTime();

function describeError(error) {
  if (error.status === 404 || error.status === 400) {
    return {
      title: 'Student not found',
      text: 'This student does not exist. Go back and pick a student from the list.',
      canRetry: false
    };
  }
  if (error.status === 403) return { title: 'You cannot open this student', text: error.message, canRetry: false };
  return { title: 'Could not load this student', text: error.message, canRetry: true };
}

function RankedPair({ label, preferred, avoided, getKey, render }) {
  return (
    <div className="spv-pair">
      <div className="col spv-list">
        <span className="lbl">Preferred</span>
        <RankedList label={`Preferred ${label}`} items={preferred} getKey={getKey} render={render} emptyText="None" />
      </div>
      <div className="col spv-list">
        <span className="lbl">Avoid</span>
        <RankedList label={`${label} to avoid`} tone="avoid" items={avoided} getKey={getKey} render={render} emptyText="None" />
      </div>
    </div>
  );
}

export default function StudentPreferencesPage() {
  const { user } = useAuth();
  const { studentId } = useParams();
  const location = useLocation();
  const [openedDirectly] = useState(location.key === 'default');
  const [searchParams, setSearchParams] = useSearchParams();
  const roleKey = getRoleKey(user);
  const viewer = VIEWERS[roleKey] || VIEWERS.advisor;

  const [base, setBase] = useState({ status: 'loading', student: null, terms: [], error: null });
  const [baseKey, setBaseKey] = useState(0);
  const [prefs, setPrefs] = useState({ status: 'loading', data: null, error: '' });
  const [prefsKey, setPrefsKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    setBase({ status: 'loading', student: null, terms: [], error: null });
    Promise.all([studentsApi.detail(studentId, options), academicTermsApi.list(options)])
      .then(([student, terms]) =>
        setBase({ status: 'ready', student, terms: Array.isArray(terms) ? [...terms].sort(byNewest) : [], error: null })
      )
      .catch((err) => {
        if (err.name !== 'AbortError') setBase({ status: 'error', student: null, terms: [], error: describeError(err) });
      });
    return () => controller.abort();
  }, [studentId, baseKey]);

  const { student, terms } = base;
  const isAdvising = student?.role === 'AdvisingStudent';
  const isReady = base.status === 'ready' && isAdvising;
  const termParam = searchParams.get('term');
  const term = useMemo(
    () => terms.find((item) => item._id === termParam) || pickAdvisingTerm(terms),
    [terms, termParam]
  );
  const termId = term?._id;

  useEffect(() => {
    if (!isReady || !termId) return undefined;
    const controller = new AbortController();
    setPrefs({ status: 'loading', data: null, error: '' });
    preferencesApi
      .get(studentId, termId, { signal: controller.signal })
      .then((data) => setPrefs({ status: 'ready', data: data?.preferences || null, error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setPrefs({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [isReady, studentId, termId, prefsKey]);

  const refresh = async () => {
    if (!termId || refreshing) return;
    setRefreshing(true);
    const before = prefs.data?.updatedAt || null;
    try {
      const data = await preferencesApi.get(studentId, termId);
      const next = data?.preferences || null;
      setPrefs({ status: 'ready', data: next, error: '' });
      if (!next) {
        setToast(`Checked just now. ${student.fullName} has still not submitted preferences for ${termName(term)}.`);
      } else if (next.updatedAt === before) {
        setToast(`Up to date. Showing the latest version, submitted ${formatDateTime(next.updatedAt)}.`);
      } else {
        setToast(`Updated. New version submitted ${formatDateTime(next.updatedAt)}.`);
      }
    } catch (err) {
      setPrefs({ status: 'error', data: null, error: err.message });
    } finally {
      setRefreshing(false);
    }
  };

  const pickTerm = (id) => {
    setToast('');
    setSearchParams({ term: id }, { replace: true });
  };

  const closeToast = useCallback(() => setToast(''), []);

  const saved = prefs.status === 'ready' ? prefs.data : null;
  const form = saved ? toForm(saved) : null;
  const studentLine = isReady ? [student.fullName, student.studentId].filter(Boolean).join(' · ') : '–';
  const updated = prefs.status !== 'ready' ? '–' : saved ? formatDateTime(saved.updatedAt) : 'Nothing submitted';

  return (
    <Shell
      path={viewer.path}
      backTo={openedDirectly ? viewer.backTo(studentId) : undefined}
      tip="Number 1 matters most to the student. Follow what you can; the rules always come first."
      keybar={[
        { label: 'ROLE', value: ROLE_LABELS[roleKey] },
        { label: 'STUDENT', value: studentLine },
        { label: 'UPDATED', value: isReady && term ? updated : '–' }
      ]}
    >
      <PageHead
        title={isReady ? `Preferences · ${student.fullName}` : 'Scheduling preferences'}
        subtitle={
          isReady
            ? [student.studentId, student.major, student.currentSemester && `Semester ${student.currentSemester}`, 'scheduling preferences for one term']
                .filter(Boolean)
                .join(' · ')
            : "An advising student's scheduling preferences for one term."
        }
        actions={
          isReady &&
          term && (
            <div className="row spv-actions">
              <button type="button" className="btn" onClick={refresh} disabled={refreshing || prefs.status === 'loading'}>
                <i className="ic ic-clock" aria-hidden="true" />
                {refreshing ? 'Checking…' : 'Refresh'}
              </button>
              <Field id="spv-term" label="Term" as="select" className="spv-term" value={termId} onChange={(event) => pickTerm(event.target.value)}>
                {terms.map((item) => (
                  <option key={item._id} value={item._id}>
                    {termName(item)}
                  </option>
                ))}
              </Field>
            </div>
          )
        }
      />
      <StudentRecordTabs studentId={studentId} current="preferences" isAdvising />

      {base.status === 'loading' && (
        <Window title="PREFERENCES.DB" icon="list">
          <div className="col spv-state" role="status">
            <p className="px" style={{ margin: 0, fontSize: 13 }}>
              Loading the preferences
              <span className="cur" style={{ marginLeft: 8 }} />
            </p>
          </div>
        </Window>
      )}

      {base.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">{base.error.title}</b>
            <span>{base.error.text}</span>
            {base.error.canRetry && (
              <div>
                <button type="button" className="btn sm" onClick={() => setBaseKey((key) => key + 1)}>
                  <i className="ic ic-clock" aria-hidden="true" />
                  Try again
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {base.status === 'ready' && !isAdvising && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Not an advising student</b>
            <span>{student.fullName} is a normal student. Scheduling preferences exist for advising students only.</span>
          </div>
        </div>
      )}

      {isReady && !term && (
        <div className="alert info" role="status">
          <i className="ic ic-cal lg" aria-hidden="true" />
          <div className="col" style={{ gap: 6 }}>
            <b className="px">No academic term yet</b>
            <span>Preferences are submitted for a term. They appear here once the administrator sets up a term.</span>
          </div>
        </div>
      )}

      {isReady && term && prefs.status === 'loading' && (
        <Window title="PREFERENCES.DB" icon="list">
          <div className="col spv-state" role="status">
            <p className="px" style={{ margin: 0, fontSize: 13 }}>
              Loading {termName(term)} preferences
              <span className="cur" style={{ marginLeft: 8 }} />
            </p>
          </div>
        </Window>
      )}

      {isReady && term && prefs.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not load the preferences</b>
            <span>{prefs.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setPrefsKey((key) => key + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {isReady && term && prefs.status === 'ready' && !saved && (
        <Window title="PREFERENCES.DB" icon="list">
          <div className="col spv-state">
            <Floppy size={96} />
            <b className="px" style={{ fontSize: 13 }}>
              No preferences for {termName(term)}
            </b>
            <span className="spv-state-text">
              {student.fullName} did not submit preferences for this term. Preferences are optional, so you can still build the schedule.
            </span>
          </div>
        </Window>
      )}

      {isReady && term && form && (
        <>
          <div className="alert info" role="status">
            <i className="ic ic-clock lg" aria-hidden="true" />
            <div className="col" style={{ gap: 6 }}>
              <b className="px">Latest version · submitted {formatDateTime(saved.updatedAt)}</b>
              <span>
                Follow these preferences when you can. Mandatory courses, prerequisites, published offerings, capacity, timetable clashes,
                credit-hour limits and approved extra-hour rules always come first.
              </span>
            </div>
          </div>

          <div className="spv-grid">
            <Window title="DAYS" icon="cal">
              <RankedPair label="days" preferred={form.preferredDays} avoided={form.avoidedDays} />
            </Window>

            <Window title="TIMES" icon="clock">
              <RankedPair
                label="times"
                preferred={form.preferredTimeRanges}
                avoided={form.avoidedTimeRanges}
                getKey={rangeText}
                render={rangeText}
              />
            </Window>

            <Window title="GROUPS_AND_DAYS_OFF" icon="user">
              <div className="spv-pair">
                <div className="col spv-list">
                  <span className="lbl">Preferred groups</span>
                  <RankedList label="Preferred groups" items={form.preferredGroups} render={groupText} emptyText="None" />
                </div>
                <div className="col spv-list">
                  <span className="lbl">Days off wanted</span>
                  <span className="big spv-off">{daysOffText(form.desiredDaysOff)}</span>
                </div>
              </div>
            </Window>

            <Window title="NOTE" icon="file">
              {form.note.trim() ? <p className="spv-note">{form.note}</p> : <span className="mut">No note</span>}
            </Window>
          </div>
        </>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}