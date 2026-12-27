// Each mutation test worker gets its own database, so they can run at the same time.
const worker = process.env.STRYKER_MUTATOR_WORKER;
const name = worker ? `lederlink_worker_${worker}_test` : 'lederlink_test';

/** Tests use their own database, so they never touch the data you work with. */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? `postgres://lederlink@127.0.0.1:5433/${name}`;
