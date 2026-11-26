import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Field from '../../components/ui/Field.jsx';
import { useFold } from '../../components/paper/Fold.jsx';
import { useUnsavedChanges } from '../../state/useUnsavedChanges.jsx';
import WeeklyCalendar from '../../components/ui/WeeklyCalendar.jsx';
import { offeringsApi, termsApi } from '../../services/offeringsApi.js';
import { templatesApi } from '../../services/templatesApi.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { MAJORS, PERIODS, defaultTerm, sortTerms, termLabel } from '../../utils/offerings.js';
import {
  SEMESTERS,
  chosenSessions,
  effectivePicks,
  findClashes,
  isOpenTo,
  numbersOf,
  pickWarnings,
  sessionName,
  sessionsOf,
  typesOf
} from '../../utils/templates.js';
import './NewTemplatePage.css';

const MAX_GROUP = 99;
const PICK_LABEL = { Lecture: 'Group (lectures)', Tutorial: 'Tutorial', Lab: 'Lab' };
const BODY_FIELD = { Lecture: 'lectureGroup', Tutorial: 'tutorialGroup', Lab: 'labGroup' };
const pickId = (offeringId, type) => `tpl-${offeringId}-${type}`;
const isWholeNumber = (value) => /^\d+$/.test(String(value).trim());

const pad2 = (n) => String(n).padStart(2, '0');
const groupTag = (type, n) => (type === 'Lecture' ? `L-${n}` : type === 'Tutorial' ? `T-${pad2(n)}` : pad2(n));
const periodOf = (slot) => PERIODS.find((p) => p.startTime === slot.startTime)?.label || slot.startTime;
const whenOf = (slot) => `${String(slot.day).slice(0, 3)} ${periodOf(slot)}`;
const shortName = (major, semester, group) => `${major} ${semester} · T-${pad2(group)}`;

function optionText(offering, type, number) {
  return `${groupTag(type, number)} · ${sessionsOf(offering, type, number).map(whenOf).join(', ')}`;
}

function clashText([a, b]) {
  return `${b.code} ${b.slot.type.toLowerCase()} ${groupTag(b.slot.type, b.slot.groupNumber)} clashes with ${a.code} ${groupTag(a.slot.type, a.slot.groupNumber)} (${whenOf(a.slot)})`;
}

const coursesKey = (courses) =>
  JSON.stringify(
    [...courses]
      .map((c) => [String(c.offering), c.lectureGroup ?? null, c.tutorialGroup ?? null, c.labGroup ?? null])
      .sort((a, b) => a[0].localeCompare(b[0]))
  );

const savedCourses = (template) =>
  (template?.courses || [])
    .filter((c) => c.offering)
    .map((c) => ({ offering: String(c.offering), lectureGroup: c.groups?.lecture, tutorialGroup: c.groups?.tutorial, labGroup: c.groups?.lab }));

function validate({ termId, form, ctx, ready, chosenCourses, clashes, duplicate, term }) {
  const errors = {};
  if (!termId) errors['tpl-term'] = 'Choose the term this template is for.';
  if (!form.major) errors['tpl-major'] = 'Choose the major.';
  if (!form.semester) errors['tpl-semester'] = 'Choose the semester.';
  if (!String(form.groupNumber).trim()) errors['tpl-group'] = 'Enter the study group number.';
  else if (!isWholeNumber(form.groupNumber) || ctx.groupNumber < 1 || ctx.groupNumber > MAX_GROUP) {
    errors['tpl-group'] = `The study group number must be a whole number from 1 to ${MAX_GROUP}.`;
  } else if (duplicate) {
    errors['tpl-group'] =
      `${termLabel(term)} already has a template for ${form.major} semester ${form.semester} group ${ctx.groupNumber}. Choose another group number.`;
  }
  if (!ready) return errors;

  if (chosenCourses.length === 0) errors['tpl-courses'] = 'Choose at least one course for this study group.';
  for (const { offering, picks } of chosenCourses) {
    const code = offering.course?.courseCode || 'this course';
    for (const type of typesOf(offering)) {
      if (picks[type] === '') {
        errors[pickId(offering._id, type)] =
          type === 'Lecture' ? `Choose the ${code} group whose lectures they attend.` : `Choose the ${code} ${type.toLowerCase()}.`;
      }
    }
  }
  for (const [a, b] of clashes) {
    const id = pickId(b.offeringId, b.slot.type);
    if (errors[id]) continue;
    errors[id] =
      `Timetable clash on ${a.slot.day}: ${sessionName(a.code, a.slot)} (${a.slot.startTime}–${a.slot.endTime}) ` +
      `overlaps ${sessionName(b.code, b.slot)} (${b.slot.startTime}–${b.slot.endTime}).`;
  }
  return errors;
}

export default function NewTemplatePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { templateId } = useParams();
  const isEdit = Boolean(templateId);

  const [terms, setTerms] = useState({ status: 'loading', data: [], error: '' });
  const [termId, setTermId] = useState('');
  const [offerings, setOfferings] = useState({ status: 'idle', data: [], error: '' });
  const [existing, setExisting] = useState({ status: 'idle', data: [], error: '' });
  const [saved, setSaved] = useState({ status: isEdit ? 'loading' : 'idle', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);

  const [form, setForm] = useState({ major: '', semester: '', groupNumber: '' });
  const [selected, setSelected] = useState(null);
  const [chosen, setChosen] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setTerms((prev) => ({ ...prev, status: 'loading', error: '' }));
    termsApi
      .list({ signal: controller.signal })
      .then((data) => {
        const sorted = sortTerms(data || []);
        setTerms({ status: 'ready', data: sorted, error: '' });
        if (isEdit) return;
        setTermId((prev) => {
          if (prev) return prev;
          const fromUrl = sorted.find((t) => t._id === searchParams.get('term'));
          return (fromUrl || defaultTerm(sorted))?._id || '';
        });
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setTerms({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [reloadKey]);

  useEffect(() => {
    if (!isEdit) return undefined;
    const controller = new AbortController();
    setSaved((prev) => ({ ...prev, status: 'loading', error: '' }));
    templatesApi
      .detail(templateId, { signal: controller.signal })
      .then((data) => {
        setSaved({ status: 'ready', data, error: '' });
        setTermId(data.academicTerm?._id || '');
        setForm({ major: data.major || '', semester: String(data.semester ?? ''), groupNumber: String(data.groupNumber ?? '') });
        const courses = savedCourses(data);
        setSelected(courses.map((c) => c.offering));
        setChosen(
          Object.fromEntries(
            courses.map((c) => [
              c.offering,
              Object.fromEntries(
                [
                  ['Lecture', c.lectureGroup],
                  ['Tutorial', c.tutorialGroup],
                  ['Lab', c.labGroup]
                ]
                  .filter(([, n]) => n !== null && n !== undefined)
                  .map(([type, n]) => [type, String(n)])
              )
            ])
          )
        );
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setSaved({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [isEdit, templateId, reloadKey]);

  useEffect(() => {
    if (!termId) return undefined;
    const controller = new AbortController();
    setOfferings({ status: 'loading', data: [], error: '' });
    setExisting({ status: 'loading', data: [], error: '' });
    offeringsApi
      .list(termId, { signal: controller.signal })
      .then((data) => setOfferings({ status: 'ready', data: (data || []).filter((o) => o.publicationStatus === 'Published'), error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setOfferings({ status: 'error', data: [], error: err.message });
      });
    templatesApi
      .list(termId, { signal: controller.signal })
      .then((data) => setExisting({ status: 'ready', data: data?.templates || [], error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setExisting({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [termId, reloadKey]);

  const term = terms.data.find((t) => t._id === termId);
  const ctx = { major: form.major, semester: Number(form.semester), groupNumber: Number(form.groupNumber) };
  const ready = Boolean(form.major && form.semester);

  const open = useMemo(
    () =>
      ready
        ? offerings.data
            .filter((o) => isOpenTo(o, form.major, Number(form.semester)))
            .sort((a, b) => String(a.course?.courseCode).localeCompare(String(b.course?.courseCode)))
        : [],
    [offerings.data, form.major, form.semester, ready]
  );
  const closedCount = ready ? offerings.data.length - open.length : 0;
  const selectedIds = (selected ?? open.map((o) => o._id)).filter((id) => open.some((o) => o._id === id));

  const chosenCourses = open
    .filter((o) => selectedIds.includes(o._id))
    .map((offering) => {
      const picks = effectivePicks(offering, chosen[offering._id], ctx);
      return { offering, picks, sessions: chosenSessions(offering, picks), warnings: pickWarnings(offering, picks, ctx) };
    });
  const items = chosenCourses.flatMap(({ offering, sessions }) =>
      sessions.map((slot) => ({ slot, code: offering.course?.courseCode || 'Course', name: offering.course?.courseName, offeringId: offering._id }))
  );
  const clashes = findClashes(items);
  const clashing = new Set(clashes.flatMap(([a, b]) => [String(a.slot._id), String(b.slot._id)]));
  const warnings = chosenCourses.flatMap((c) => c.warnings);
  const totalHours = chosenCourses.reduce((sum, c) => sum + (c.offering.course?.creditHours || 0), 0);
  const duplicate =
    isWholeNumber(form.groupNumber) &&
    existing.data.some(
      (t) => t._id !== templateId && t.major === form.major && t.semester === Number(form.semester) && t.groupNumber === Number(form.groupNumber)
    );

  const courseBody = chosenCourses.map(({ offering, picks }) => ({
    offering: offering._id,
    ...Object.fromEntries(Object.entries(picks).map(([type, number]) => [BODY_FIELD[type], number]))
  }));
  const assigned = saved.data?.assignedStudents || 0;
  const groupLocked = isEdit && assigned > 0;
  const changes = {};
  if (isEdit && saved.data) {
    if (termId !== saved.data.academicTerm?._id) changes.academicTerm = termId;
    if (form.major !== saved.data.major) changes.major = form.major;
    if (ctx.semester !== saved.data.semester) changes.semester = ctx.semester;
    if (String(form.groupNumber).trim() !== String(saved.data.groupNumber)) changes.groupNumber = ctx.groupNumber;
    if (coursesKey(courseBody) !== coursesKey(savedCourses(saved.data))) {
      changes.courses = courseBody;
    }
  }
  const unchanged = isEdit && Object.keys(changes).length === 0;
  const dropped =
    isEdit && saved.data && offerings.status === 'ready'
      ? (saved.data.courses || []).filter((c) => !open.some((o) => o._id === String(c.offering)))
      : [];

  const errors = validate({ termId, form, ctx, ready, chosenCourses, clashes, duplicate, term });
  const [previewOpen, togglePreview] = useFold('tpl.preview', true);

  const setField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    if (name === 'major' || name === 'semester') {
      setSelected(null);
      setChosen({});
    }
  };
  const chooseTerm = (id) => {
    setTermId(id);
    setSelected(null);
    setChosen({});
  };
  const toggleCourse = (id) =>
    setSelected((prev) => {
      const current = (prev ?? open.map((o) => o._id)).filter((k) => open.some((o) => o._id === k));
      return current.includes(id) ? current.filter((k) => k !== id) : [...current, id];
    });
  const pick = (offeringId, type, value) => setChosen((prev) => ({ ...prev, [offeringId]: { ...prev[offeringId], [type]: value } }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting || (isEdit && unchanged)) return;
    if (Object.keys(errors).length > 0) return;
    setServerError('');
    const name = shortName(form.major, form.semester, ctx.groupNumber);
    if (isEdit) {
      setSubmitting(true);
      try {
        const updated = await templatesApi.update(templateId, changes);
        const notes = updated?.warnings?.length ? ` Check: ${updated.warnings.join(' ')}` : '';
        const keep =
          changes.courses && assigned > 0
            ? ` Its ${assigned} assigned ${assigned === 1 ? 'student keeps' : 'students keep'} their current schedule until you reassign them.`
            : '';
        navigate(`/coordinator/templates?term=${termId}`, {
          replace: true,
          state: { createdId: templateId, toast: `${name} was saved.${keep}${notes}` }
        });
      } catch (err) {
        setServerError(`The changes were not saved. ${cleanMessage(err.message)}`);
        setSubmitting(false);
      }
      return;
    }

    const body = { academicTerm: termId, major: form.major, semester: ctx.semester, groupNumber: ctx.groupNumber, courses: courseBody };

    setSubmitting(true);
    try {
      const created = await templatesApi.create(body);
      const notes = created?.warnings?.length ? ` Check: ${created.warnings.join(' ')}` : '';
      navigate(`/coordinator/templates?term=${termId}`, {
        replace: true,
        state: {
          createdId: created?._id,
          toast: `${name} was saved with ${chosenCourses.length} ${chosenCourses.length === 1 ? 'course' : 'courses'}.${notes}`
        }
      });
    } catch (err) {
      setServerError(`The template was not created. ${cleanMessage(err.message)}`);
      setSubmitting(false);
    }
  };

  const loadError = terms.status === 'error' || offerings.status === 'error' || existing.status === 'error' || saved.status === 'error';
  const blocked = terms.status !== 'ready' || offerings.status !== 'ready' || existing.status !== 'ready' || (isEdit && saved.status !== 'ready');
  const lockHelp = groupLocked
    ? `${assigned} ${assigned === 1 ? 'student is' : 'students are'} assigned to this group, so it can't move. Its courses can still change.`
    : undefined;
  const backTo = termId ? `/coordinator/templates?term=${termId}` : '/coordinator/templates';
  const groupReady = ready && isWholeNumber(form.groupNumber) && ctx.groupNumber >= 1;
  const unsaved = useUnsavedChanges({ termId, form, selected, chosen }, 'this template');
  const laterClash = new Set(clashes.map(([, b]) => String(b.slot._id)));
  const firstError = Object.values(errors)[0];
  const why = blocked
    ? loadError
      ? null
      : isEdit
        ? 'Loading the template'
        : 'Loading the term'
    : unchanged
      ? 'Nothing has changed yet'
      : clashes.length
        ? clashText(clashes[0])
        : firstError
          ? firstError.replace(/\.$/, '')
          : null;
  const canSave = !blocked && !submitting && !unchanged && !why;
  const groupHint = groupLocked ? lockHelp : groupReady ? `Becomes group T-${pad2(ctx.groupNumber)}` : 'The study group’s tutorial number';

  return (
    <Shell
      onBack={unsaved.guard}
      path={['COORDINATOR', 'SCHEDULE_TEMPLATES', isEdit ? 'EDIT_TEMPLATE' : 'NEW_TEMPLATE']}
      backTo={backTo}
      help="Pick the study group first. Its tutorials and labs with the same number are chosen for you, and you can change any of them."
    >
      <PageHead
        title={isEdit ? 'Edit template' : 'New template'}
        chip={isEdit && saved.data && <span className="chip blue">{shortName(saved.data.major, saved.data.semester, saved.data.groupNumber)}</span>}
        subtitle={`${term ? `${termLabel(term)} · ` : ''}courses come from the published offerings for the chosen major and semester`}
        actions={
          isEdit && saved.status === 'ready' ? (
            <Link
              className="btn"
              to={`/coordinator/templates/${templateId}/students`}
              onClick={unsaved.guardLink(() => navigate(`/coordinator/templates/${templateId}/students`))}
            >
              Assign students →
            </Link>
          ) : undefined
        }
      />

      {loadError && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
            <b className="px">{saved.status === 'error' ? 'Could not load the template' : 'Could not load the term'}</b>
            <span>{cleanMessage(saved.error || terms.error || offerings.error || existing.error)}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {isEdit && saved.status === 'error' ? (
        <div>
          <Link className="btn" to={backTo}>
            Back to templates
          </Link>
        </div>
      ) : (
        <form className="win tpl-win" onSubmit={handleSubmit} {...unsaved.formProps} noValidate aria-label={isEdit ? 'Edit template' : 'New template'}>
          <div className="tpl-sect">
            <h2 className="tpl-h">Study group</h2>
            <div className="tpl-grid">
              <Field
                id="tpl-term"
                label="Term"
                as="select"
                className="tpl-f"
                value={termId}
                onChange={(event) => chooseTerm(event.target.value)}
                disabled={terms.status !== 'ready' || groupLocked}
              >
                {terms.status === 'loading' && <option value="">Loading terms…</option>}
                {terms.data.map((t) => (
                  <option key={t._id} value={t._id}>
                    {termLabel(t)}
                  </option>
                ))}
              </Field>
              <Field
                id="tpl-major"
                label="Major"
                as="select"
                className="tpl-f"
                value={form.major}
                onChange={(event) => setField('major', event.target.value)}
                disabled={groupLocked}
              >
                <option value="">Choose…</option>
                {MAJORS.map((major) => (
                  <option key={major} value={major}>
                    {major}
                  </option>
                ))}
              </Field>
              <Field
                id="tpl-semester"
                label="Semester"
                as="select"
                className="tpl-f"
                value={form.semester}
                onChange={(event) => setField('semester', event.target.value)}
                disabled={groupLocked}
              >
                <option value="">Choose…</option>
                {SEMESTERS.map((semester) => (
                  <option key={semester} value={semester}>
                    {semester}
                  </option>
                ))}
              </Field>
              <Field
                id="tpl-group"
                label="Tutorial number"
                className="tpl-f"
                inputMode="numeric"
                value={form.groupNumber}
                onChange={(event) => setField('groupNumber', event.target.value)}
                placeholder="e.g. 7"
                autoComplete="off"
                disabled={groupLocked}
                help={groupHint}
                error={form.groupNumber !== '' && errors['tpl-group'] ? errors['tpl-group'] : undefined}
              />
            </div>
          </div>

          <div className="tpl-sect">
            <h2 className="tpl-h">
              Courses · {chosenCourses.length} chosen · {totalHours} credit hours
            </h2>
            {dropped.length > 0 && (
              <div className="alert warn" role="status">
                <i className="ic ic-warn" aria-hidden="true" />
                <span>
                  {dropped.map((c) => c.course?.courseCode || 'A course').join(', ')} {dropped.length === 1 ? 'is' : 'are'} no longer published or open to{' '}
                  {form.major} {form.semester}, so saving removes {dropped.length === 1 ? 'it' : 'them'}.
                </span>
              </div>
            )}
            {!ready ? (
              <p className="mut u-m-0">Choose the major and semester to see the courses offered to them.</p>
            ) : offerings.status === 'loading' ? (
              <p className="mut u-m-0" role="status">
                Loading offerings…
              </p>
            ) : open.length === 0 ? (
              <p className="mut u-m-0">
                No published offering in {termLabel(term)} is open to {form.major} {form.semester}. Ask the Administrator to publish the term’s offerings first.
              </p>
            ) : (
              <>
                <div className="tbl tpl-tbl" role="table" aria-label="Courses">
                  <div className="th tpl-cols" role="row">
                    <span role="columnheader">Course</span>
                    <span role="columnheader" className="num">
                      Hours
                    </span>
                    <span role="columnheader">Lecture</span>
                    <span role="columnheader">Tutorial</span>
                    <span role="columnheader">Lab</span>
                  </div>
                  {open.map((offering) => {
                    const course = chosenCourses.find((c) => c.offering._id === offering._id);
                    const code = offering.course?.courseCode || 'Course';
                    const types = typesOf(offering);
                    return (
                      <div key={offering._id} className={`tr tpl-cols ${course ? '' : 'tpl-out'}`.trim()} role="row">
                        <label className="tpl-ck" role="cell">
                          <input type="checkbox" id={`tpl-course-${offering._id}`} checked={Boolean(course)} onChange={() => toggleCourse(offering._id)} />
                          <span>
                            <span className="nm">{code}</span>
                            <span className="sub">{offering.course?.courseName}</span>
                          </span>
                        </label>
                        <span role="cell" className="num">
                          {offering.course?.creditHours ?? '—'}
                        </span>
                        {['Lecture', 'Tutorial', 'Lab'].map((type) => {
                          if (!types.includes(type))
                            return (
                              <span key={type} role="cell" className="mut">
                                No {type.toLowerCase()}
                              </span>
                            );
                          if (!course)
                            return (
                              <span key={type} role="cell" className="mut">
                                —
                              </span>
                            );
                          const value = course.picks[type] === '' ? '' : String(course.picks[type]);
                          const bad = course.sessions.some((slot) => slot.type === type && laterClash.has(String(slot._id)));
                          return (
                            <span key={type} role="cell">
                              <select
                                id={pickId(offering._id, type)}
                                className={`inp tpl-sel ${bad ? 'bad' : ''}`.trim()}
                                aria-label={`${code} ${type.toLowerCase()}`}
                                aria-invalid={bad}
                                value={value}
                                onChange={(event) => pick(offering._id, type, event.target.value)}
                              >
                                <option value="">Choose…</option>
                                {numbersOf(offering, type).map((number) => (
                                  <option key={number} value={number}>
                                    {optionText(offering, type, number)}
                                    {bad && String(number) === value ? ' · clash' : ''}
                                  </option>
                                ))}
                              </select>
                            </span>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
                {warnings.length > 0 && (
                  <div className="alert warn">
                    <i className="ic ic-warn" aria-hidden="true" />
                    <span>{warnings.join(' ')} This is allowed, but check that this is what you meant.</span>
                  </div>
                )}
                {closedCount > 0 && (
                  <p className="mut u-m-0">
                    {closedCount} other published {closedCount === 1 ? 'offering is' : 'offerings are'} not open to {form.major} {form.semester}, so{' '}
                    {closedCount === 1 ? 'it is' : 'they are'} not listed.
                  </p>
                )}
              </>
            )}
            <div>
              <button type="button" className="disc" aria-expanded={previewOpen} onClick={togglePreview}>
                <span className="bx" aria-hidden="true">
                  {previewOpen ? '−' : '+'}
                </span>
                Weekly preview
              </button>
            </div>
            {previewOpen && (
              <div className="tpl-wkp">
                <div className="tpl-leg" aria-hidden="true">
                  <span>
                    <i className="c" />
                    Lecture
                  </span>
                  <span>
                    <i className="t" />
                    Tutorial
                  </span>
                  <span>
                    <i className="l" />
                    Lab
                  </span>
                  <span>
                    <i className="x" />
                    Clash
                  </span>
                </div>
                <WeeklyCalendar
                  compact
                  label="Weekly preview of the template"
                  sessions={items.map(({ slot, code, name }) => ({ ...slot, key: String(slot._id), code, name, clash: clashing.has(String(slot._id)) }))}
                />
              </div>
            )}
          </div>

          {serverError && (
            <div className="alert tpl-err" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <span>{serverError}</span>
            </div>
          )}

          <div className="tpl-foot">
            {why && (
              <span className="why">
                <i className="ic ic-warn" aria-hidden="true" />
                {why}
              </span>
            )}
            <span className="sp" />
            <Link className="btn" to={backTo} onClick={unsaved.guardLink(() => navigate(backTo))}>
              Cancel
            </Link>
            <button type="submit" className="btn pri" disabled={!canSave}>
              {submitting ? 'Saving…' : 'Save template'}
            </button>
          </div>
        </form>
      )}
      {unsaved.dialog}
    </Shell>
  );
}
