import { DrizzleQueryError } from 'drizzle-orm/errors';
import { NodePgPreparedQuery } from 'drizzle-orm/node-postgres/session';

type Run = (this: unknown, ...query: unknown[]) => Promise<unknown>;

/**
 * A failed query normally lists its values and the whole row: names, emails, even scrambled
 * passwords. Errors end up in the server log, so they keep only the query and the reason [P6].
 */
function withoutValues({ query, cause }: DrizzleQueryError): Error {
  const { code, constraint, message } = Object(cause) as Record<string, string | undefined>;
  // These reasons repeat the value itself, such as: invalid input syntax for type date: "...".
  const reason = code?.startsWith('22') ? 'a value does not fit' : message;
  return Object.assign(new Error(`Failed query: ${query}\nReason: ${reason} (${code})`), {
    code,
    constraint,
  });
}

/** For every query of this server, also inside transactions. */
export function hideValuesInErrors(): void {
  const queries = NodePgPreparedQuery.prototype as unknown as { queryWithCache: Run };
  const run = queries.queryWithCache;
  queries.queryWithCache = async function (...query) {
    try {
      return await run.apply(this, query);
    } catch (error) {
      // Other errors stay as they are, also one that was made safe before: a reload runs this twice.
      throw error instanceof DrizzleQueryError ? withoutValues(error) : error;
    }
  };
}
