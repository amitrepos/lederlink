# Lederlink Connect: test logins

Made-up accounts for trying out the portal. They exist only in the demo database on a computer that runs the project. Never use this password for a real account.

- **Login page:** http://localhost:3000/connect
- **Password for all accounts:** `demo-only-password`

| User type | Email | Sees |
| --- | --- | --- |
| Admin | `admin@demo.example` | All orders, users, companies and activity |
| Operations | `operations@demo.example` | All orders |
| Brand Nord | `nord@demo.example` | LL-2032 (shipped), LL-2038 and LL-2041, without factory names |
| Brand Sued | `sued@demo.example` | LL-2044, without factory names |
| Supplier Chennai | `chennai@demo.example` | LL-2032 (shipped), LL-2038 and LL-2044, without brand names |
| Supplier Hanoi | `hanoi@demo.example` | LL-2041, without brand names |

## What to try

1. Log in as Brand Nord and open http://localhost:3000/portal/orders/LL-2044. It should say "Not found".
2. Log in as Admin and invite a new user.
3. Disable that user. They should be logged out at once.
4. Log in as Supplier Hanoi, open LL-2041 and correct the update that was sent back.
5. Log in as Operations, open "Updates to check" and verify it. Brand Nord can now see it.

After 5 wrong passwords, an account is blocked for 15 minutes.

6. Log in as Operations and open "Import". Use a small Excel or CSV file with made-up orders, look at the preview and save it.
7. As Operations, add a document to LL-2041. Brand Nord cannot see it until you share it.
8. As Supplier Hanoi, send an update with a photo. Brand Nord sees it only after it is verified.
9. As Brand Nord, open "Status report" and export the orders to Excel.

To set it up on another computer, start the project with `npm run local`, then run `npm run demo` once.
