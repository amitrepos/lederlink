# Lederlink: database design

Status: draft for approval. Date: 27 December 2026.
Details section 4 of the [design](2-design.md). Rules in brackets come from the [requirements](1-requirements.md).

"Vendor" and "supplier" mean the same thing. The tables use "supplier".
"Transaction" means an order and everything that happens to it. Payments and invoices are not in the first version.

## 1. The main tables

```mermaid
erDiagram
  BRANDS ||--o{ USERS : "has logins"
  SUPPLIERS ||--o{ USERS : "has logins"
  SUPPLIERS ||--o{ FACTORIES : "runs"
  BRANDS ||--o{ ORDERS : "places"
  FACTORIES ||--o{ ORDERS : "makes"
  ORDERS ||--|{ ORDER_STAGES : "goes through"
  ORDERS ||--o{ UPDATES : "receives"
  ORDER_STAGES ||--o{ UPDATES : "is reported in"
  ORDERS ||--o{ FILES : "has"
  UPDATES ||--o{ FILES : "has photos"
```

## 2. All 19 tables by purpose

| Group | Tables | Changes |
|---|---|---|
| Who | `brands`, `suppliers`, `factories`, `users` | Rarely |
| Setup | `product_types`, `stage_templates` | Sometimes, by admin |
| **Transactions** | `orders`, `order_stages`, `updates`, `files` | **Every day** |
| Import | `imports`, `import_mappings` | With each import |
| History | `audit_log` | Added to on every important action, never edited |
| Login | `sessions`, `one_time_links`, `login_attempts` | Automatically |
| Simulator | `sim_products`, `duty_rates`, `page_texts` | Sometimes, by admin |

## 3. Who

**`users`**: every login, for all four user types

| Column | Meaning |
|---|---|
| `id` | Unique number |
| `name`, `email` | Email is unique |
| `password_hash` | Scrambled password, never the real one |
| `user_type` | `admin`, `operations`, `supplier` or `brand` |
| `brand_id` | Filled only for brand users |
| `supplier_id` | Filled only for supplier users |
| `disabled_at` | Set when access is removed |

The database refuses a brand user without a brand, a supplier user without a supplier, or a user linked to both. Admin and operations users are Lederlink staff and are linked to neither.

**`brands`**: `id`, `name`, `country`, `contact_name`, `contact_email`, `active`

**`suppliers`**: `id`, `company_name`, `country`, `contact_name`, `contact_phone`, `active`

**`factories`**: `id`, `supplier_id`, `name`, `city`, `country`, `active`

One supplier can have several factories. A brand sees only the city and country. [P2]

## 4. Setup

**`product_types`**: `id`, `name` (bags, shoes, garments and so on)

**`stage_templates`**: `id`, `product_type_id`, `name`, `position`, `planned_day`

These are the lists admins edit. [O2, O3]

## 5. Transactions

**`orders`**: one row per order

| Column | Meaning |
|---|---|
| `id`, `order_number` | For example LL-3001. Counted by the database |
| `brand_id` | Who ordered |
| `factory_id` | Who makes it |
| `product_type_id` | Decides the starting stages |
| `brand_po_number` | The brand's own purchase order number. Several orders can share it |
| `item`, `quantity` | For example Card holder, black, 3,000 |
| `start_date` | Planned dates count from here |
| `state` | `active` or `cancelled` |
| `import_id` | Which import it came from. Empty if typed in |
| `created_by`, `created_at` | Who and when |

**`order_stages`**: the order's own copy of its stages [O4]

| Column | Meaning |
|---|---|
| `id`, `order_id` | Which order |
| `name`, `position` | For example Stitching, 5 |
| `planned_date` | Fixed when the order is created. Moves only with the start date |
| `completed_on` | Empty until verified |

**`updates`**: everything a supplier reports

| Column | Meaning |
|---|---|
| `id`, `order_id`, `order_stage_id` | Which order and stage |
| `note` | What the supplier wrote |
| `completes_stage` | Yes or no |
| `happened_on` | The date the work happened |
| `state` | `pending`, `verified` or `returned` |
| `submitted_by`, `submitted_at` | Supplier user and time |
| `reviewed_by`, `reviewed_at` | Lederlink user and time |
| `return_reason` | Required when sent back |
| `replaces_update_id` | Links a correction to the original |

**`files`**: photos and reports

| Column | Meaning |
|---|---|
| `id`, `order_id` | Which order |
| `update_id` | Only for photos in an update |
| `kind` | Photo, sample report, inline report, final report, purchase order, shipping document or other |
| `name`, `type` | Original file name of a document, for staff only. The type comes from the content |
| `storage_name` | Where the file is stored. The file itself is not in the database |
| `shared_with_brand`, `shared_with_supplier` | Both off until staff switch them on |
| `uploaded_by`, `uploaded_at` | Who and when |

A photo in an update becomes visible to the brand only when that update is verified. The supplier always sees its own photos. [P3]

**`imports`**: one row per import

| Column | Meaning |
|---|---|
| `id`, `brand_id` | Whose data it is |
| `source` | `excel`, `csv` or `google_sheet` |
| `source_name` | File name or sheet title |
| `stored_copy` | Where the original copy is kept |
| `state` | `preview`, `confirmed` or `cancelled` |
| `rows_new`, `rows_changed`, `rows_failed` | Result |
| `created_by`, `created_at`, `confirmed_by`, `confirmed_at` | Who and when |

**`import_mappings`**: `id`, `brand_id`, `their_column`, `our_field`. Remembers, for example, that this brand's "Style" column is our `item`.

## 6. Example: what is saved, step by step

| Step | What happens | Saved in |
|---|---|---|
| 1 | Admin creates order LL-2044 | 1 row in `orders`, 8 rows in `order_stages` |
| 2 | Supplier reports "All 3,000 pieces stitched", with a photo | 1 row in `updates` (`pending`), 1 row in `files` |
| 3 | The brand looks at the order | Nothing new is shown yet |
| 4 | Admin verifies it | `updates` becomes `verified`, and `completed_on` is set in `order_stages` |
| 5 | The brand looks again | Stitching is done, and the expected shipping date is recalculated |

Steps 1, 2 and 4 also add a row to `audit_log`.

In step 4, all changes are saved together or none are. An order can never be half updated.

## 7. Who sees which orders

`orders` is the central table. Every request is filtered by the logged-in user:

| User type | Sees orders where |
|---|---|
| Admin, operations | All orders |
| Brand | `orders.brand_id` is the user's own `brand_id` |
| Supplier | the order's factory belongs to the user's own `supplier_id` |

`order_stages`, `updates` and `files` always belong to an order, so they follow the same filter. Brands also see only verified updates and never the factory name. [P2, P3]

Example: Brand Nord opens the address of a Brand Sued order. The answer is "not found". Tests try this for every user type and every page, and a failure blocks the release.

What each user type may do is listed under "Access by user type" in the [requirements](1-requirements.md).

## 8. History

**`audit_log`**: `id`, `user_id`, `action`, `table_name`, `row_id`, `before`, `after`, `created_at`

It covers orders, updates, users, companies, stages and duty rates. The database refuses to change or delete an entry. `user_id` is empty when the server itself did it. Passwords and links never appear in it. If there is ever a dispute, it shows who changed what and when.

## 9. Login and simulator

- **`sessions`**: `id_hash`, `user_id`, `expires_at`
- **`one_time_links`**: `token_hash`, `user_id`, `purpose`, `expires_at`, `used_at`
- **`login_attempts`**: `email_hash`, `address_hash`, `attempted_at`, `successful`
- **`sim_products`**: `id`, `name`, `customs_code`, `default_price`, `default_freight`
- **`page_texts`**: `id`, `name`, `text`. Short website texts that admins can change
- **`duty_rates`**: `id`, `sim_product_id`, `country`, `rate_today`, `rate_with_deal`, `reason`, `sources` (list of name and link), `checked_on` (empty when a rate was changed and not checked yet)

## 10. Rules the database enforces

- An update's stage must belong to the same order.
- A stage position appears only once per order.
- Quantity is above zero. Duty is from 0 to 100.
- A returned update must have a reason, and can be corrected once.
- A photo belongs to an update of the same order. A document belongs to no update.
- Only one report that a stage is complete can wait for a check.
- Orders, updates and companies are cancelled or deactivated, not deleted, so history stays complete.
- Order status (on track, at risk, late) is calculated, not saved, so it is never out of date.

Who may see which rows is checked in the permission layer described in the design. [P1]

## 11. Confirmed by the owner on 27 December 2026

1. **One product per order.** A purchase order with three styles becomes three orders sharing one `brand_po_number`, because each style can be at a different stage. Recommended for the first version.
2. **No prices on orders.** Order value, commission, invoices and payments stay out for now. They can be added later as separate tables.
3. **One factory per order.** If work is split between factories, each part is its own order.
