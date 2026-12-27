'use client';

/** The browser's print window can also save as PDF [E2]. */
export const PrintButton = () => (
  <button type="button" className="button" onClick={() => window.print()}>
    Print or save as PDF
  </button>
);
