'use client';

import { type ReactNode, type RefObject, useRef } from 'react';

type Props = {
  label: string;
  className: string;
  dialog: RefObject<HTMLDialogElement | null>;
  children: ReactNode;
};

/** Closes with Escape, the close button, a click outside, or any link inside. */
export function Dialog({ label, className, dialog, children }: Props) {
  return (
    <dialog
      ref={dialog}
      className={className}
      aria-label={label}
      onClick={(event) => {
        const target = event.target as Element;
        if (target === event.currentTarget || target.closest('a')) event.currentTarget.close();
      }}
    >
      <button className="close" aria-label="Close" onClick={() => dialog.current?.close()}>
        &times;
      </button>
      {children}
    </dialog>
  );
}

export const useDialog = () => useRef<HTMLDialogElement>(null);
