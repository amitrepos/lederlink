'use client';

import { unstable_rethrow } from 'next/navigation';
import {
  Fragment,
  type ReactNode,
  startTransition,
  useActionState,
  useContext,
  useState,
} from 'react';
import { MAX_FORM_MB, megabytes } from '@/domain/files';
import type { FormAction, FormState } from '@/domain/form';
import { Announce } from './announcements';

type Props = {
  action: FormAction;
  button: string;
  /** Empties the fields after success, for adding several entries. */
  clear?: boolean;
  outline?: boolean;
  children?: ReactNode;
};

type State = FormState & { round?: number };

const sizeOf = (data: FormData) =>
  [...data.values()].reduce((sum, value) => sum + (value instanceof File ? value.size : 0), 0);

export function ActionForm({ action, button, clear = false, outline = false, children }: Props) {
  const announce = useContext(Announce);
  const [withFiles, setWithFiles] = useState(false);
  const [state, send, sending] = useActionState<State, FormData>(async (previous, data) => {
    const { round = 0 } = previous;
    // A link is shown only once, so a failed next entry must not take it away.
    const kept = clear && previous.link ? previous : {};
    // The server cuts off larger forms, which would look like a lost connection.
    if (sizeOf(data) > megabytes(MAX_FORM_MB))
      return {
        ...kept,
        error: `The files are too large. Send at most ${MAX_FORM_MB} MB together.`,
        round,
      };
    try {
      const result = await action(previous, data);
      if (result.error) return { ...kept, ...result, round };
      if (result.done) announce(result.done);
      return { ...result, round: clear ? round + 1 : round };
    } catch (problem) {
      unstable_rethrow(problem); // Leading to another page also arrives here.
      return { ...kept, error: 'This did not work. Check your connection and try again.', round };
    }
  }, {});

  return (
    <form
      className="action-form"
      action={send}
      onSubmit={(event) => {
        // React would empty the form, also after an error. This way typed text stays.
        event.preventDefault();
        if (sending) return;
        const data = new FormData(event.currentTarget);
        setWithFiles(sizeOf(data) > 0);
        startTransition(() => send(data));
      }}
    >
      {/* A new key builds the fields again, so lists and what depends on them start together. */}
      <Fragment key={state.round ?? 0}>{children}</Fragment>
      <div>
        <button className={outline ? 'button outline' : 'button'} aria-disabled={sending}>
          {sending ? 'One moment' : button}
        </button>
      </div>
      <div role="status">
        {sending && withFiles && <p>Sending the files. Keep this page open.</p>}
        {state.error && <p className="problem">{state.error}</p>}
        {state.done && <p className="done">{state.done}</p>}
        {state.link && (
          <label>
            Copy this link now and send it personally. It is shown only once.
            <input readOnly value={state.link} onFocus={(event) => event.target.select()} />
          </label>
        )}
      </div>
    </form>
  );
}
