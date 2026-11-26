import { useState } from 'react';
import './FolderTree.css';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function folderMeta(folder, hours) {
  const n = folder.courses.length;
  if (n === 0) return 'empty';
  if (folder.kind === 'missing') return `${hours} h · place before you submit`;
  if (folder.kind === 'exit') return [folder.meta, `${hours} h`].filter(Boolean).join(' · ');
  const over = folder.limit != null && hours > folder.limit;
  return [folder.limit != null ? `${hours} of ${folder.limit} h` : `${hours} h`, plural(n, 'course', 'courses'), over ? 'over the limit' : null]
    .filter(Boolean)
    .join(' · ');
}

// An exit folder is a move target only when it says so (`target`), and its course can be moved out again only when it
// is `movable`; `canMoveTo(course, folder)` can rule a target out for one course (only one course may take the exit exam).
export default function FolderTree({ path, label = 'Graduation plan', folders = [], editable = false, onMove, totalText, fieldId, errorOf, canMoveTo }) {
  const [shut, setShut] = useState({});
  const shown = folders.filter((f) => f.courses.length > 0);
  const targets = folders.filter((f) => f.kind !== 'exit' || f.target);
  const planned = folders.filter((f) => f.kind !== 'missing').reduce((sum, f) => sum + f.courses.reduce((a, c) => a + (Number(c.hours) || 0), 0), 0);

  return (
    <div className={`ftree ${editable ? 'ed' : ''}`.trim()} role="tree" aria-label={label}>
      <div className="ft-path">
        <span>{path}</span>
        <span className="sp" />
        <span>{totalText ?? `${planned} hours planned`}</span>
      </div>
      {shown.map((folder) => {
        const hours = folder.courses.reduce((a, c) => a + (Number(c.hours) || 0), 0);
        const open = !shut[folder.key];
        const over = folder.kind === 'term' && folder.limit != null && hours > folder.limit;
        const cls = [
          'ft-f',
          folder.kind === 'missing' ? 'bad' : '',
          folder.kind === 'exit' ? 'ex' : '',
          over ? 'over' : '',
          folder.courses.length === 0 ? 'empty' : ''
        ]
          .filter(Boolean)
          .join(' ');
        return (
          <div key={folder.key} className={cls} role="treeitem" aria-expanded={open} aria-selected={false}>
            <button type="button" className="ft-h" onClick={() => setShut((s) => ({ ...s, [folder.key]: open }))}>
              <span className="ft-ic" aria-hidden="true">
                {open ? '▾' : '▸'}
              </span>
              <b>{folder.name}</b>
              <span className="ft-m">{folderMeta(folder, hours)}</span>
            </button>
            {open && (
              <div className="ft-files" role="group">
                {folder.courses.map((course) => {
                  const id = fieldId?.(course);
                  const error = errorOf?.(course);
                  return (
                    <div key={course.id || course.code} className={`ft-c ${error ? 'err' : ''}`.trim()} role="treeitem" aria-selected={false}>
                      <span className="ft-doc" aria-hidden="true" />
                      <b>{course.code}</b>
                      <span>{course.name}</span>
                      <span className="off">{course.offered}</span>
                      <span className="ft-h2">{course.hours} h</span>
                      {editable && (folder.kind !== 'exit' || folder.movable) && (
                        <select
                          id={id}
                          className="gsel"
                          aria-label={`Move ${course.code} to another term`}
                          aria-invalid={Boolean(error)}
                          aria-describedby={error && id ? `${id}-err` : undefined}
                          value=""
                          onChange={(event) => event.target.value && onMove?.(course, event.target.value)}
                        >
                          <option value="">Move to…</option>
                          {targets
                            .filter((t) => t.key !== folder.key && canMoveTo?.(course, t) !== false)
                            .map((t) => (
                              <option key={t.key} value={t.key}>
                                {t.name}
                              </option>
                            ))}
                        </select>
                      )}
                      {error && (
                        <span id={id ? `${id}-err` : undefined} className="msg-err ft-err">
                          <i className="ic ic-warn" aria-hidden="true" />
                          {error}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
