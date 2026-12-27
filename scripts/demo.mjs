// Fills a database on this computer with made-up companies, users and orders: npm run demo
// With --fresh it first empties the database, which works only for a test database.
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { hashPassword } from '../src/server/passwords.ts';

// Everyone can read this, so these accounts may exist only on your own computer.
const PASSWORD = 'demo-only-password';

if (!process.env.DATABASE_URL) process.loadEnvFile('.env');
const url = new URL(process.env.DATABASE_URL);
const name = url.pathname.slice(1);
const stop = (reason) => {
  console.error(reason);
  process.exit(1);
};
const local = (address) => ['127.0.0.1', 'localhost'].includes(address.hostname);
// The live database may also be on "localhost" of its own server, so the site address counts too.
// Extra parameters could lead to another computer: ?host=other.example
const siteIsLocal = local(new URL(process.env.SITE_URL ?? 'https://unknown.example'));
const isTest = /^[a-z0-9_]+_test$/.test(name);
if (
  !local(url) ||
  url.search ||
  process.env.NODE_ENV === 'production' ||
  !(siteIsLocal || (isTest && !process.env.SITE_URL))
)
  stop('Demo data is only for a database on your own computer.');

if (process.argv.includes('--fresh')) {
  if (!isTest) stop(`Refusing to empty "${name}": not a test database`);
  const admin = new pg.Client({ connectionString: new URL('/postgres', url).href });
  await admin.connect();
  await admin.query(`drop database if exists ${name} with (force)`);
  await admin.query(`create database ${name}`);
  await admin.end();
}

const pool = new pg.Pool({ connectionString: url.href, max: 1 });
try {
  await migrate(drizzle(pool), { migrationsFolder: 'db/migrations' });
  const { rows } = await pool.query('select 1 from brands limit 1');
  if (rows.length) stop('This database already has brands, so no demo data was added.');

  const password = await hashPassword(PASSWORD);
  await pool.query('begin');
  await pool.query(`
    insert into product_types (name) values ('Bags'), ('Shoes'), ('Garments') on conflict do nothing;
    insert into brands (name, country) values ('Brand Nord', 'Germany'), ('Brand Sued', 'Austria');
    insert into suppliers (company_name, country)
      values ('Supplier Chennai', 'India'), ('Supplier Hanoi', 'Vietnam');
    insert into factories (supplier_id, name, city, country)
      select id, 'Factory Chennai 1', 'Chennai', 'India' from suppliers where company_name = 'Supplier Chennai'
      union all
      select id, 'Factory Hanoi 1', 'Hanoi', 'Vietnam' from suppliers where company_name = 'Supplier Hanoi';
  `);
  await pool.query(
    `insert into users (name, email, user_type, brand_id, supplier_id, password_hash)
     select person, email, kind,
       (select id from brands where name = company),
       (select id from suppliers where company_name = company), $1
     from (values
       ('Demo Admin', 'admin@demo.example', 'admin', null),
       ('Demo Operations', 'operations@demo.example', 'operations', null),
       ('Demo Nord', 'nord@demo.example', 'brand', 'Brand Nord'),
       ('Demo Sued', 'sued@demo.example', 'brand', 'Brand Sued'),
       ('Demo Chennai', 'chennai@demo.example', 'supplier', 'Supplier Chennai'),
       ('Demo Hanoi', 'hanoi@demo.example', 'supplier', 'Supplier Hanoi')
     ) as people (person, email, kind, company)`,
    [password],
  );
  await pool.query(`
    insert into orders (order_number, brand_id, factory_id, product_type_id, brand_po_number,
      item, quantity, start_date, created_by)
    select number, b.id, f.id, p.id, po, item, quantity, current_date - days_ago,
      (select id from users where email = 'admin@demo.example')
    from (values
      ('LL-2032', 'Brand Nord', 'Factory Chennai 1', 'Bags', 'N-0990', 'Weekender bag, tan', 650, 95),
      ('LL-2038', 'Brand Nord', 'Factory Chennai 1', 'Bags', 'N-1001', 'City tote, cognac', 900, 70),
      ('LL-2041', 'Brand Nord', 'Factory Hanoi 1', 'Shoes', 'N-1002', 'Loafer, dark brown', 1200, 30),
      ('LL-2044', 'Brand Sued', 'Factory Chennai 1', 'Bags', 'S-77', 'Card holder, black', 3000, 48)
    ) as made (number, brand, factory, type, po, item, quantity, days_ago)
    join brands b on b.name = brand
    join factories f on f.name = factory
    join product_types p on p.name = type
  `);
  // One order is shipped, one late, one on track and one at risk.
  await pool.query(`
    insert into order_stages (order_id, name, position, planned_date, completed_on)
    select o.id, s.name, s.position, o.start_date + s.planned_day,
      case when s.position <= stages_done then o.start_date + s.planned_day + days_late end
    from orders o
    join stage_templates s on s.product_type_id = o.product_type_id
    join (values ('LL-2032', 8, 1), ('LL-2038', 4, 2), ('LL-2041', 2, 0), ('LL-2044', 3, 0))
      as made (number, stages_done, days_late) on number = o.order_number;

    insert into updates (order_id, order_stage_id, note, completes_stage, happened_on, state,
      submitted_by, reviewed_by, reviewed_at, return_reason)
    select o.id, s.id, made.note, completes, current_date - days_ago, made.state, u.id,
      case when made.state <> 'pending' then a.id end,
      case when made.state <> 'pending' then now() end, reason
    from (values
      ('LL-2038', 4, 'All 900 pieces cut', true, 23, 'verified', 'chennai', null),
      ('LL-2038', 5, 'Stitching started, 300 of 900 pieces done', false, 2, 'verified', 'chennai', null),
      ('LL-2044', 4, 'All 3,000 pieces cut', true, 1, 'pending', 'chennai', null),
      ('LL-2041', 3, 'Leather is here', false, 1, 'returned', 'hanoi', 'How much of the leather has arrived?')
    ) as made (number, position, note, completes, days_ago, state, sender, reason)
    join orders o on o.order_number = number
    join order_stages s on s.order_id = o.id and s.position = made.position
    join users u on u.email = sender || '@demo.example'
    join users a on a.email = 'admin@demo.example'
    order by days_ago desc;
  `);
  await pool.query('commit');
  console.log('Demo data is ready. Emails and password are in scripts/demo.mjs.');
} finally {
  await pool.end();
}
