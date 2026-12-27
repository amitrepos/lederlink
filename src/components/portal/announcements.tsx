'use client';

import { createContext, type ReactNode, useRef, useState } from 'react';

/** Called by a form after success. Does nothing outside of Announcements. */
export const Announce = createContext<(text: string) => void>(() => undefined);

/** Shows the last success above a list, because the entry with the form disappears from it. */
export function Announcements({ children }: { children: ReactNode }) {
  const [text, setText] = useState('');
  const line = useRef<HTMLParagraphElement>(null);
  return (
    <Announce
      value={(done) => {
        setText(done);
        line.current!.focus();
      }}
    >
      <p ref={line} tabIndex={-1} role="status" className="done">
        {text}
      </p>
      {children}
    </Announce>
  );
}
