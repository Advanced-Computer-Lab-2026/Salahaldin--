import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Fold, { FoldAll } from '../../components/paper/Fold.jsx';
import NextBox from '../../components/paper/NextBox.jsx';
import { cleanMessage } from '../../utils/cleanMessage.js';
import Field from '../../components/ui/Field.jsx';
import Toast from '../../components/ui/Toast.jsx';
import RankedList from '../../components/RankedList.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { academicTermsApi } from '../../services/academicTermsApi.js';
import { offeringsApi } from '../../services/offeringsApi.js';
import { preferencesApi } from '../../services/preferencesApi.js';
import { termName } from '../../utils/academicTerms.js';
import { formatDate, formatDateTime } from '../../utils/formatDate.js';
import {
  DAYS,
  DAYS_OFF,
  PERIODS,
  daysOffText,
  deadlineState,
  emptyForm,
  groupText,
  lectureGroupsFor,
  listText,
  moveItem,
  overlaps,
  pickAdvisingTerm,
  rangeText,
  removeAt,
  sameForm,
  toBody,
  toForm
} from '../../utils/preferences.js';
import './PreferencesPage.css';

const MARKS = [
  { value: 'prefer', label: 'Prefer' },
  { value: 'any', label: 'No preference' },
  { value: 'avoid', label: 'Avoid' }
];

const RANGE_LISTS = {
  preferredTimeRanges: { word: 'preferred times', other: 'avoidedTimeRanges', otherWord: 'times to avoid' },
  avoidedTimeRanges: { word: 'times to avoid', other: 'preferredTimeRanges', otherWord: 'preferred times' }
};

const markOf = (form, day) => (form.preferredDays.includes(day) ? 'prefer' : form.avoidedDays.includes(day) ? 'avoid' : 'any');

function Summary({ form }) {
  return (
    <dl className="dl">
      <dt>Preferred days</dt>
      <dd>{listText(form.preferredDays)}</dd>
      <dt>Days to avoid</dt>
      <dd>{listText(form.avoidedDays)}</dd>
      <dt>Preferred times</dt>
      <dd>{listText(form.preferredTimeRanges, rangeText)}</dd>
      <dt>Times to avoid</dt>
      <dd>{listText(form.avoidedTimeRanges, rangeText)}</dd>
      <dt>Preferred groups</dt>
      <dd>{listText(form.preferredGroups, groupText)}</dd>
      <dt>Days off</dt>
      <dd>{daysOffText(form.desiredDaysOff)}</dd>
      <dt>Note</dt>
      <dd className="prefs-note">{form.note.trim() || 'None'}</dd>
    </dl>
  );
}

export default function PreferencesPage() {
  const { user } = useAuth();
  const location = useLocation();
  const [openedDirectly] = useState(location.key === 'default');
  const studentId = user?.id ?? user?._id;

  const [page, setPage] = useState({ status: 'loading', term: null, saved: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [form, setForm] = useState(emptyForm);
  const [groups, setGroups] = useState({ status: 'loading', list: [] });
  const [range, setRange] = useState({ start: PERIODS[1].startTime, end: PERIODS[2].endTime });
  const [rangeError, setRangeError] = useState('');
  const [groupPick, setGroupPick] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [lockedByServer, setLockedByServer] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    if (!studentId) return undefined;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    setPage({ status: 'loading', term: null, saved: null, error: '' });
    setSaveError('');
    setLockedByServer(false);

    const load = async () => {
      const term = pickAdvisingTerm(await academicTermsApi.list(options));
      if (!term) {
        setPage({ status: 'noTerm', term: null, saved: null, error: '' });
        return;
      }
      const data = await preferencesApi.get(studentId, term._id, options);
      const saved = data?.preferences || null;
      setForm(toForm(saved));
      setPage({ status: 'ready', term, saved, error: '' });

      setGroups({ status: 'loading', list: [] });
      offeringsApi
        .list(term._id, options)
        .then((offerings) => setGroups({ status: 'ready', list: lectureGroupsFor(offerings, user?.major, user?.currentSemester) }))
        .catch((err) => {
          if (err.name !== 'AbortError') setGroups({ status: 'error', list: [] });
        });
    };

    load().catch((err) => {
      if (err.name !== 'AbortError') setPage({ status: 'error', term: null, saved: null, error: err.message });
    });
    return () => controller.abort();
  }, [studentId, user?.major, user?.currentSemester, reloadKey]);

  const { term, saved } = page;
  const isReady = page.status === 'ready';
  const deadline = isReady ? deadlineState(term) : 'open';
  const locked = isReady && (deadline !== 'open' || lockedByServer);
  const savedForm = useMemo(() => toForm(saved), [saved]);
  const dirty = isReady && !sameForm(form, savedForm);
  const canSave = isReady && !locked && !saving && (dirty || !saved);
  const offPick = form.desiredDaysOff === '' ? null : Number(form.desiredDaysOff);
  const offOptions = offPick !== null && !DAYS_OFF.includes(offPick) ? [...DAYS_OFF, offPick] : DAYS_OFF;
  const groupChoices = groups.list.filter((group) => !form.preferredGroups.includes(group));
  const tightWeek = offPick !== null && form.preferredDays.length > DAYS.length - offPick;

  const update = (changes) => {
    setForm((prev) => ({ ...prev, ...changes }));
    setSaveError('');
  };

  const setDay = (day, mark) => {
    setSaveError('');
    setForm((prev) => {
      const without = (list) => list.filter((item) => item !== day);
      return {
        ...prev,
        preferredDays: mark === 'prefer' ? [...without(prev.preferredDays), day] : without(prev.preferredDays),
        avoidedDays: mark === 'avoid' ? [...without(prev.avoidedDays), day] : without(prev.avoidedDays)
      };
    });
  };

  const move = (key) => (index, step) => {
    setSaveError('');
    setForm((prev) => ({ ...prev, [key]: moveItem(prev[key], index, step) }));
  };

  const remove = (key) => (index) => {
    setSaveError('');
    setForm((prev) => ({ ...prev, [key]: removeAt(prev[key], index) }));
  };

  const addRange = (key) => {
    const { word, other, otherWord } = RANGE_LISTS[key];
    if (range.start >= range.end) {
      setRangeError('The range must end after it starts. Pick a later To time.');
      return;
    }
    const text = rangeText(range);
    const same = form[key].find((item) => overlaps(item, range));
    if (same) {
      setRangeError(rangeText(same) === text ? `${text} is already in your ${word}.` : `${text} overlaps ${rangeText(same)}, already in your ${word}.`);
      return;
    }
    const clash = form[other].find((item) => overlaps(item, range));
    if (clash) {
      setRangeError(`${text} overlaps ${rangeText(clash)} in your ${otherWord}. Remove that one first.`);
      return;
    }
    setRangeError('');
    update({ [key]: [...form[key], { start: range.start, end: range.end }] });
  };

  const addGroup = () => {
    if (!groupPick) return;
    update({ preferredGroups: [...form.preferredGroups, Number(groupPick)] });
    setGroupPick('');
  };

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    setSaveError('');
    try {
      const data = await preferencesApi.save(studentId, term._id, toBody(form));
      const next = data?.preferences || { ...toBody(form), updatedAt: new Date().toISOString() };
      setPage((prev) => ({ ...prev, saved: next }));
      setForm(toForm(next));
      setToast('Your preferences were saved. Your advisor sees this version.');
    } catch (err) {
      if (err.status === 409 && /deadline/i.test(err.message)) setLockedByServer(true);
      setSaveError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const closeToast = useCallback(() => setToast(''), []);

  const deadlineText = term?.advisingDeadline ? formatDate(term.advisingDeadline) : '';
  const status = !isReady ? '–' : locked ? (saved ? 'Locked' : 'Not submitted') : saved ? (dirty ? 'Unsaved changes' : 'Submitted') : 'Not submitted';

  return (
    <Shell
      path={['ADVISING_STUDENT', 'PREFERENCES']}
      backTo={openedDirectly ? '/advising/schedule' : undefined}
      help="Order matters: put what you care about most at the top of each list."
    >
      <PageHead
        title="My preferences"
        chip={
          isReady ? (
            <span className={saved ? (dirty && !locked ? 'chip amber' : 'chip green') : 'chip'}>
              {saved ? (dirty && !locked ? 'Unsaved changes' : `Submitted ${formatDate(saved.updatedAt)}`) : 'Not submitted'}
            </span>
          ) : null
        }
        subtitle={
          isReady
            ? [termName(term), locked ? 'read-only now' : deadlineText ? `you can change them until the advising deadline, ${deadlineText}` : null]
                .filter(Boolean)
                .join(' · ')
            : 'Tell your advisor how you would like your week to look'
        }
        box={
          isReady && !locked ? (
            <NextBox turn={false}>
              {saved
                ? 'Order matters: put what you care about most at the top. Preferences can’t override rules or seats.'
                : 'Preferences are optional: your advisor can build your schedule without them. Order matters: put what you care about most at the top.'}
            </NextBox>
          ) : null
        }
      />

      {page.status === 'loading' && (
        <p className="px" role="status">
          Loading your preferences
          <span className="cur u-ml-8" />
        </p>
      )}

      {page.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
            <b className="px">Could not load your preferences</b>
            <span>{page.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((key) => key + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {page.status === 'noTerm' && (
        <div className="alert info" role="status">
          <i className="ic ic-cal lg" aria-hidden="true" />
          <div className="col u-gap-6">
            <b className="px">No academic term yet</b>
            <span>Preferences open once the administrator sets up the term. Check again later.</span>
          </div>
        </div>
      )}

      {isReady && locked && (
        <div className="alert warn" role="status">
          <i className="ic ic-lock lg" aria-hidden="true" />
          <div className="col u-gap-6">
            <b className="px">
              {deadline === 'missing'
                ? 'No advising deadline is set for this term'
                : deadline === 'passed'
                  ? `The advising deadline has passed · ${deadlineText}`
                  : 'The advising deadline has passed'}
            </b>
            <span>
              {deadline === 'missing'
                ? 'Preferences open once the administrator sets the advising deadline.'
                : saved
                  ? 'Your preferences can no longer change. Your advisor sees the version below.'
                  : 'You did not submit preferences for this term. Your advisor can still build your schedule.'}
            </span>
          </div>
        </div>
      )}

      {isReady && (
        <>
          {!locked && <FoldAll />}
          <div className={`prefs-layout ${locked ? 'one' : ''}`.trim()}>
            {!locked && (
              <section className="win prefs-form" aria-label="Your preferences">
                <div className="sect">
                  <Fold id="prefs.days" level="h2" title="Days" right={<span className="mut">Click Prefer or Avoid; click it again to clear it.</span>}>
                    <div className="col prefs-section">
                      <span className="help">
                        The GUC week runs Saturday to Thursday. Mark the days you would like classes on, and the days you would rather keep free.
                      </span>
                      <div className="prefs-days">
                        {DAYS.map((day) => {
                          const mark = markOf(form, day);
                          return (
                            <div key={day} className="prefs-day">
                              <span className="prefs-day-name" id={`day-${day}`}>
                                {day}
                              </span>
                              <div className="seg prefs-seg" role="group" aria-labelledby={`day-${day}`}>
                                {MARKS.map((option) => (
                                  <button
                                    key={option.value}
                                    type="button"
                                    className={mark === option.value ? `on ${option.value}` : ''}
                                    aria-pressed={mark === option.value}
                                    onClick={() => setDay(day, option.value)}
                                  >
                                    {option.label}
                                  </button>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <div className="prefs-pair">
                        <div className="col prefs-list">
                          <span className="lbl">Preferred days, most important first</span>
                          <RankedList
                            label="Preferred days"
                            items={form.preferredDays}
                            onMove={move('preferredDays')}
                            emptyText="No preferred days yet. Pick Prefer next to a day."
                          />
                        </div>
                        <div className="col prefs-list">
                          <span className="lbl">Days to avoid, most important first</span>
                          <RankedList
                            label="Days to avoid"
                            tone="avoid"
                            items={form.avoidedDays}
                            onMove={move('avoidedDays')}
                            emptyText="No days to avoid yet. Pick Avoid next to a day."
                          />
                        </div>
                      </div>
                    </div>
                  </Fold>
                </div>

                <div className="sect">
                  <Fold id="prefs.times" level="h2" title="Times · most important first">
                    <div className="col prefs-section">
                      <span className="help">Times follow the GUC periods: 1st 08:15 to 5th 17:15. A range can cover several periods.</span>
                      <div className="prefs-pair">
                        <div className="col prefs-list">
                          <span className="lbl">Preferred times, most important first</span>
                          <RankedList
                            label="Preferred times"
                            items={form.preferredTimeRanges}
                            getKey={rangeText}
                            render={rangeText}
                            onMove={move('preferredTimeRanges')}
                            onRemove={remove('preferredTimeRanges')}
                            emptyText="No preferred times yet. Add a range below."
                          />
                        </div>
                        <div className="col prefs-list">
                          <span className="lbl">Times to avoid, most important first</span>
                          <RankedList
                            label="Times to avoid"
                            tone="avoid"
                            items={form.avoidedTimeRanges}
                            getKey={rangeText}
                            render={rangeText}
                            onMove={move('avoidedTimeRanges')}
                            onRemove={remove('avoidedTimeRanges')}
                            emptyText="No times to avoid yet. Add a range below."
                          />
                        </div>
                      </div>
                      <div className="prefs-add">
                        <Field
                          id="prefs-from"
                          label="From"
                          as="select"
                          value={range.start}
                          onChange={(event) => {
                            setRange((prev) => ({ ...prev, start: event.target.value }));
                            setRangeError('');
                          }}
                        >
                          {PERIODS.map((period) => (
                            <option key={period.label} value={period.startTime}>
                              {period.label} · {period.startTime}
                            </option>
                          ))}
                        </Field>
                        <Field
                          id="prefs-to"
                          label="To"
                          as="select"
                          value={range.end}
                          onChange={(event) => {
                            setRange((prev) => ({ ...prev, end: event.target.value }));
                            setRangeError('');
                          }}
                        >
                          {PERIODS.map((period) => (
                            <option key={period.label} value={period.endTime}>
                              {period.label} · {period.endTime}
                            </option>
                          ))}
                        </Field>
                        <div className="row prefs-add-buttons">
                          <button type="button" className="btn" onClick={() => addRange('preferredTimeRanges')}>
                            <i className="ic ic-plus" aria-hidden="true" />
                            Prefer
                          </button>
                          <button type="button" className="btn" onClick={() => addRange('avoidedTimeRanges')}>
                            <i className="ic ic-plus" aria-hidden="true" />
                            Avoid
                          </button>
                        </div>
                      </div>
                      {rangeError && (
                        <span className="msg-err" role="alert">
                          <i className="ic ic-warn" aria-hidden="true" />
                          {rangeError}
                        </span>
                      )}
                    </div>
                  </Fold>
                </div>

                <div className="sect">
                  <Fold id="prefs.groups" level="h2" title="Groups and days off">
                    <div className="prefs-pair">
                      <div className="col prefs-list">
                        <span className="lbl">Preferred groups, most important first</span>
                        <RankedList
                          label="Preferred groups"
                          items={form.preferredGroups}
                          render={groupText}
                          onMove={move('preferredGroups')}
                          onRemove={remove('preferredGroups')}
                          emptyText="No preferred groups yet."
                        />
                        {groups.status === 'loading' && <span className="help">Loading the groups…</span>}
                        {groups.status === 'error' && <span className="help">The group list could not be loaded. You can still submit everything else.</span>}
                        {groups.status === 'ready' && groups.list.length === 0 && (
                          <span className="help">Groups appear here once this term's courses are published. You can still submit everything else.</span>
                        )}
                        {groups.status === 'ready' && groups.list.length > 0 && (
                          <>
                            <div className="row prefs-group-add">
                              <Field
                                id="prefs-group"
                                label="Group"
                                as="select"
                                value={groupPick}
                                onChange={(event) => setGroupPick(event.target.value)}
                                className="prefs-grow"
                                disabled={groupChoices.length === 0}
                              >
                                <option value="">{groupChoices.length === 0 ? 'Every group is in your list' : 'Choose a group'}</option>
                                {groupChoices.map((group) => (
                                  <option key={group} value={group}>
                                    {groupText(group)}
                                  </option>
                                ))}
                              </Field>
                              <button type="button" className="btn" onClick={addGroup} disabled={!groupPick}>
                                <i className="ic ic-plus" aria-hidden="true" />
                                Add
                              </button>
                            </div>
                            <span className="help">
                              Lecture groups in the published {termName(term)} courses for{' '}
                              {[user?.major, user?.currentSemester && `semester ${user.currentSemester}`].filter(Boolean).join(' ')}.
                            </span>
                          </>
                        )}
                      </div>
                      <Field
                        id="prefs-off"
                        label="Days off you would like"
                        as="select"
                        value={form.desiredDaysOff}
                        onChange={(event) => update({ desiredDaysOff: event.target.value })}
                        help="Days in the week with no classes at all."
                      >
                        <option value="">No preference</option>
                        {offOptions.map((count) => (
                          <option key={count} value={String(count)}>
                            {daysOffText(count)}
                          </option>
                        ))}
                      </Field>
                    </div>
                  </Fold>
                </div>

                <div className="sect">
                  <Fold id="prefs.note" level="h2" title="Note for your advisor (optional)" defaultOpen={false}>
                    <div className="prefs-section">
                      <Field
                        id="prefs-note"
                        label="Note"
                        as="textarea"
                        value={form.note}
                        onChange={(event) => update({ note: event.target.value })}
                        help="Anything your advisor should know, for example work hours or a long commute."
                      />
                    </div>
                  </Fold>
                </div>
                <div className="prefs-foot">
                  <span className="mut" aria-live="polite">
                    {saved
                      ? dirty
                        ? 'You have unsaved changes'
                        : `Last saved ${formatDateTime(saved.updatedAt)}`
                      : dirty
                        ? 'Not submitted yet'
                        : 'No changes yet'}
                  </span>
                  <span className="sp" />
                  {saved && !dirty && (
                    <span className="why" id="preferences-why-1">
                      Nothing has changed since you last saved
                    </span>
                  )}
                  <Link className="btn" to="/advising/schedule">
                    Cancel
                  </Link>
                  <button type="button" className="btn pri" onClick={save} aria-describedby="preferences-why-1" disabled={!canSave}>
                    {saving ? 'Saving…' : 'Save preferences'}
                  </button>
                </div>
              </section>
            )}

            <section className="win prefs-pane" aria-label="What your advisor sees">
              <div className="sect">
                <Fold id="prefs.sees" level="h2" title="What your advisor sees" summary="How your week looks on your advisor’s screen">
                  <div className="col prefs-summary">
                    {locked && !saved ? (
                      <span className="mut">
                        You did not submit preferences for {termName(term)}. Preferences are optional: your advisor builds your schedule from your courses and
                        the published offerings.
                      </span>
                    ) : (
                      <Summary form={form} />
                    )}
                    {tightWeek && !locked && (
                      <div className="alert warn" role="status">
                        <i className="ic ic-warn lg" aria-hidden="true" />
                        <span>
                          {daysOffText(offPick)} off leaves {DAYS.length - offPick} days with classes, but you prefer {form.preferredDays.length} days.
                        </span>
                      </div>
                    )}
                    <div className="alert warn" role="note">
                      <i className="ic ic-warn lg" aria-hidden="true" />
                      <div className="col u-gap-6">
                        <b className="px">Not guaranteed</b>
                        <span>
                          Your advisor follows your preferences when they can. They cannot override mandatory courses, prerequisites, published offerings,
                          capacity, timetable clashes, credit-hour limits or approved extra-hour rules.
                        </span>
                      </div>
                    </div>
                    {saveError && !lockedByServer && (
                      <div className="alert" role="alert">
                        <i className="ic ic-warn lg" aria-hidden="true" />
                        <div className="col u-gap-6">
                          <b className="px">Your preferences were not saved</b>
                          <span>{cleanMessage(saveError)}</span>
                        </div>
                      </div>
                    )}
                    <span className="mut">
                      {locked
                        ? saved
                          ? `Submitted ${formatDateTime(saved.updatedAt)} · read-only`
                          : 'Nothing submitted'
                        : 'Numbers show priority: 1 matters most'}
                    </span>
                  </div>
                </Fold>
              </div>
            </section>
          </div>
        </>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
