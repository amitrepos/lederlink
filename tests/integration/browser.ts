/** Stands in for the visitor's browser: use it with vi.mock('next/headers'). */
export const browser = {
  cookies: new Map<string, string>(),
  options: {} as Record<string, unknown>,
  headers: {} as Record<string, string>,
};

export const nextHeaders = {
  cookies: async () => ({
    get: (name: string) =>
      browser.cookies.has(name) ? { value: browser.cookies.get(name) } : undefined,
    set: (name: string, value: string, options: Record<string, unknown>) => {
      browser.options = options;
      if (options.maxAge === 0) browser.cookies.delete(name);
      else browser.cookies.set(name, value);
    },
  }),
  headers: async () => new Headers(browser.headers),
};
