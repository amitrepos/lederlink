'use client';

import { useState } from 'react';

/**
 * What the saved values were when the form was opened. After an error the page reads its data
 * again, but the typed fields stay, so this has to stay with them. Otherwise a second press on
 * Save would undo someone else's change.
 */
export function Seen({ value }: { value: string }) {
  const [first] = useState(value);
  return <input type="hidden" name="seen" value={first} />;
}
