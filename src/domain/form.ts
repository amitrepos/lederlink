/** What a form shows after it was sent. */
export type FormState = {
  error?: string;
  done?: string;
  /** A one-time link to send personally. Shown once, because we do not keep it. */
  link?: string;
};
export type FormAction = (previous: FormState, form: FormData) => Promise<FormState>;

/** Someone else saved after this form was opened. Saving now would undo their change. */
export const OUTDATED = {
  error: 'Someone changed this in the meantime. Reload the page and try again',
};

export const MIN_PASSWORD = 12;
export const MAX_PASSWORD = 200;
