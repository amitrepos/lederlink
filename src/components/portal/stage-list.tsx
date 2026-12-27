'use client';

import { useEffect, useRef, useState } from 'react';

type Row = { key: number; name: string; plannedDay: string };

/** Rename, move, add and remove stages. Nothing is saved until the form is sent [O2]. */
export function StageList({ stages }: { stages: { name: string; plannedDay: number }[] }) {
  const [rows, setRows] = useState<Row[]>(() =>
    stages.map(({ name, plannedDay }, key) => ({ key, name, plannedDay: String(plannedDay) })),
  );
  const list = useRef<HTMLOListElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const focusOn = useRef<number>(undefined);
  /** The pressed button may be gone or disabled afterwards, so the keyboard goes to this row. */
  const update = (changed: Row[], focus: number) => {
    focusOn.current = focus;
    setRows(changed);
  };
  useEffect(() => {
    if (focusOn.current === undefined) return;
    const names = list.current!.querySelectorAll<HTMLInputElement>('[name=name]');
    (names[focusOn.current] ?? addButton.current!).focus();
    focusOn.current = undefined;
  }, [rows]);
  const change = (key: number, values: Partial<Row>) =>
    setRows(rows.map((row) => (row.key === key ? { ...row, ...values } : row)));
  /** The days stay where they are, because they have to go up from stage to stage. */
  const moveUp = (index: number) => {
    const [above, row] = [rows[index - 1]!, rows[index]!];
    const changed = rows
      .with(index - 1, { ...row, plannedDay: above.plannedDay })
      .with(index, { ...above, plannedDay: row.plannedDay });
    update(changed, index - 1);
  };
  const add = () => {
    const key = Math.max(-1, ...rows.map((row) => row.key)) + 1;
    const row = { key, name: '', plannedDay: rows.at(-1)?.plannedDay ?? '0' };
    update([...rows, row], rows.length);
  };

  return (
    <fieldset className="stage-list">
      <legend>Stages, from first to last. The day counts from the start date of the order.</legend>
      <ol ref={list}>
        {rows.map((row, index) => {
          const name = row.name || `stage ${index + 1}`;
          return (
            <li key={row.key}>
              <label>
                Name
                <input
                  name="name"
                  required
                  maxLength={60}
                  value={row.name}
                  onChange={(event) => change(row.key, { name: event.target.value })}
                />
              </label>
              <label>
                Day
                <input
                  name="day"
                  required
                  type="number"
                  min={0}
                  max={1000}
                  value={row.plannedDay}
                  onChange={(event) => change(row.key, { plannedDay: event.target.value })}
                />
              </label>
              <button
                type="button"
                className="plain"
                aria-label={`Move up ${name}`}
                disabled={index === 0}
                onClick={() => moveUp(index)}
              >
                Move up
              </button>
              <button
                type="button"
                className="plain"
                aria-label={`Remove ${name}`}
                onClick={() => update(rows.toSpliced(index, 1), Math.min(index, rows.length - 2))}
              >
                Remove
              </button>
            </li>
          );
        })}
      </ol>
      <button type="button" className="plain" ref={addButton} onClick={add}>
        Add a stage
      </button>
    </fieldset>
  );
}
