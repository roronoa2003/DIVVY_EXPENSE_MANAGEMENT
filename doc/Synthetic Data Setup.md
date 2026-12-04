# Justin's synthetic data setup

This work starts from `stage3-local-mysql` at commit `44b9914` and fills all 11 existing tables. The schema is unchanged. The contribution is intended for the team branch `stage3-local-mysql`. The generated SQL and its manifest are included so teammates can load the same rows directly.

## Open the database

In Terminal:

```bash
cd /Users/justinlauinger/Documents/CS411/fa26-cs411-team114-114
python3 database/scripts/db.py shell
```

At the `mysql>` prompt, try:

```sql
SHOW TABLES;
SELECT * FROM Users LIMIT 15;
SELECT * FROM Expenses LIMIT 15;
```

To show all table counts from your Mac terminal:

```bash
python3 database/scripts/db.py counts
```

Type `exit` to leave MySQL. No separate MySQL client, Python package, or paid cloud account is needed: the MySQL client runs inside Docker. The helper connects without displaying a password.

## What is installed and running

- Docker and Colima were already installed. Docker Compose was installed and enabled.
- MySQL 8.4 runs in the container `divvy-synthetic-mysql`.
- Database: `divvy_synthetic`; user: `divvy_app`.
- Connection address for an optional database GUI: `127.0.0.1`, port `3306`.
- Passwords are generated locally in `.env.synthetic`, which is ignored by Git and readable only by your macOS user. Do not paste that file into chat, screenshots, or commits.
- The Compose project `divvy-synthetic` has its own database volume. Stopping the container preserves the rows.

The branch's original `.env` is already tracked upstream. These scripts do not use or change it. Keeping a repository private does not make tracked credentials a good place for new passwords; this setup keeps its own credentials out of Git.

## Start, stop, and verify

Run these commands from the repository folder:

```bash
# After a Mac restart, start Docker's existing virtual machine if needed:
colima start

# Start MySQL, or wait for it to become ready:
python3 database/scripts/db.py up

# Show running status:
python3 database/scripts/db.py status

# Check counts, foreign keys, and expense arithmetic:
python3 database/scripts/db.py verify

# Stop MySQL when you are done; this keeps the data:
python3 database/scripts/db.py stop
```

If port 3306 is already occupied, stop the other local database deliberately before starting this one. Do not delete another database or its volume. The container's schema initialization runs only when its database volume is empty; changing `schema.sql` later does not automatically change existing tables.

## Reproduce the rows on another machine

Install Python 3 and Docker with Compose, then run from this repository:

```bash
python3 database/scripts/db.py up
python3 database/scripts/db.py load
python3 database/scripts/db.py verify
```

The load command refuses to run if any of the 11 tables already contains rows. It never truncates or deletes data. All inserts run in one transaction, with foreign-key checks enabled. This makes accidental repeat loads safe: a second attempt stops without adding duplicates.

If you already loaded an earlier dataset, pulling this commit does not change your existing database. The loader will still refuse to overwrite it. That older dataset also satisfies the minimum row requirement; this connected seed is used for new empty databases. The verify command compares counts against the current seed, so it will report a mismatch for an older loaded dataset; use the counts command to inspect that dataset.

The generator defaults to 100 users, 40 groups, and 1,600 expenses. A new run chooses a fresh random seed and uses today's date in America/Chicago. Both are saved in the manifest, so a generated dataset can still be reproduced exactly. The checked-in seed does not change when someone pulls or loads it.

To reproduce the currently included rows:

```bash
python3 database/scripts/generate_synthetic.py --users 100 --groups 40 --expenses 1600 --seed 1166308884584881303 --as-of 2026-10-28
```

To create a new random example in a separate file without altering the database:

```bash
python3 database/scripts/generate_synthetic.py --users 20 --groups 5 --expenses 200 --output generated/small_example.sql
```

Only `generated/synthetic_seed.sql` is used by `db.py load`. Regenerating a file does not update rows already imported into MySQL. The loader needs empty tables and will refuse to overwrite an existing database. When the included snapshot gets old, active recurring dates can become past-due; regenerate with a current date in a fresh database if testing upcoming schedules.

Run the generator's regression checks with `python3 -m unittest discover -s tests`.

## Files to understand or share

| File | Purpose |
| --- | --- |
| `database/sql/schema.sql` | Existing DDL: defines columns, keys, and relationships. |
| `database/scripts/generate_synthetic.py` | Your repeatable synthetic row generator. Uses only Python's standard library. |
| `generated/synthetic_seed.sql` | Generated INSERT statements for all tables. Included in Git so teammates can load the exact same rows without regenerating them. |
| `generated/synthetic_seed.json` | Row counts, random seed, and SQL checksum. |
| `database/scripts/db.py` | Starts MySQL, loads rows, opens a SQL prompt, and checks data. |
| `database/compose.synthetic.yaml` | Names the isolated container and supplies a readiness check. |
| `database/sql/count_rows.sql` | The COUNT queries for coursework evidence. |
| `database/sql/explore_sample_data.sql` | Example queries that show connected user activity, budgets, and balances. |
| `doc/Database Design.md` | DDL, counts, generation method, verification, and remaining group deliverables. |
| `generated/verification.txt` | Actual local verification output; text evidence, not a screenshot. |

DDL means the `CREATE TABLE` commands that define the empty tables. The synthetic contribution is DML: the `INSERT INTO` commands that put fictional rows into those tables. Change the generator to change the synthetic data; keep the team's schema coordinated with your teammates.

## What the data represents

The included data has 100 users with unique first-and-last names. Eleven have not participated in expenses yet, including six with no groups. The other 89 pay between 1 and 80 expenses each. Some organize frequently; others participate occasionally or have only recently joined. The 40 groups have different sizes and activity levels. The 1,600 expenses have 1,385 distinct descriptions and cover multiple months, including October 2026 for the current snapshot.

Repayment habits differ too: some users repay quickly, some wait weeks, and some leave debts unpaid. The 2,204 payment attempts span 173 dates from May through October. Only completed payments change balances. Every payment is checked against the debt and credit that existed at its timestamp, so it cannot settle a future purchase or overpay an existing balance.

Receipts cover 1,234 expenses, leaving 366 without receipts. Their items determine the user shares, so receipt, item, and expense totals agree. Processing can take minutes or days; 32 receipts have manually entered items but are still awaiting OCR, with NULL text and parsed dates. The recurring schedules include 47 monthly, 10 weekly, and 4 yearly bills, with varied billing dates and matching posted expenses. Active next dates are after the snapshot. Budgets compare against spending in the snapshot's calendar month.

The names, merchants, receipt text, addresses, and coordinates are fictional. Receipt image URLs are NULL because no images are included. Payments are group settlements, not bill-specific reimbursements: the schema has no expense_id on Payments. These limitations are kept explicit rather than adding fake image links or changing the team's schema.

Use `python3 database/scripts/db.py examples` to explore spending and balances. Your teammate's queries in `doc/Queries.md` remain unchanged.

## Stage 3 scope

The supplied spec allows local MySQL 8+ and requires 1,000 rows in at least three tables. Six activity tables meet that minimum. Users now has 100 rows; all 11 tables remain populated. The spec prefers real datasets where suitable; this contribution is explicitly synthetic, consistent with Justin's assigned scope, and must be described that way in the submission.

The full team submission still needs connection/count screenshots, three advanced queries with the required concepts and top-15 result screenshots, and at least three added-index designs per advanced query with EXPLAIN ANALYZE screenshots and cost-based analysis. No experimental indexes were added here, leaving the existing schema as the team's baseline. The `Database Design` document records what is finished and what remains. The `stage.3` release and Canvas submission are also still team tasks.
