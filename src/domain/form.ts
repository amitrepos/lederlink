/** What a form shows after it was sent. */
export type FormState = {
  error?: string;
  done?: string;
  /** A one-time link to send personally. Shown once, because we do not keep it. */
  link?: string;
};
export type FormAction = (previous: FormState, form: FormData) => Promise<FormState>;

export const MIN_PASSWORD = 12;
export const MAX_PASSWORD = 200;
