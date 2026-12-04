# Database Design

## Implementation status

This document covers the local database and synthetic-data contribution for Team 114, Divvy, Stage 3. It is a partial team submission: the advanced-query and indexing sections must be completed by the team before release.

The existing schema from `stage3-local-mysql` (commit `44b9914`) was loaded unchanged into local MySQL **8.4.13**, using Docker and Compose. The database is `divvy_synthetic`, the container is `divvy-synthetic-mysql`, and its connection is bound to `127.0.0.1:3306`. The database meets the specification's MySQL 8+ requirement and supports EXPLAIN ANALYZE. Local hosting is allowed by the specification. No cloud service is needed for this contribution.

## DDL

These are the exact table definitions from `database/sql/schema.sql`, which Docker executes on first initialization of an empty database volume. They implement the 11 Stage 2 entities with primary keys, foreign keys, required fields, and unique constraints. Foreign-key actions preserve the team's existing deletion rules. No schema changes or additional indexes were made for this synthetic-data contribution.

```sql
CREATE TABLE Users (
  user_id INT PRIMARY KEY AUTO_INCREMENT,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(100) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE `Groups` (
  group_id INT PRIMARY KEY AUTO_INCREMENT,
  group_name VARCHAR(100) NOT NULL,
  group_type VARCHAR(30),
  created_by_user_id INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by_user_id) REFERENCES Users(user_id) ON DELETE SET NULL
);

CREATE TABLE GroupMembers (
  group_id INT NOT NULL,
  user_id INT NOT NULL,
  role VARCHAR(20) NOT NULL,
  joined_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (group_id, user_id),
  FOREIGN KEY (group_id) REFERENCES `Groups`(group_id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES Users(user_id) ON DELETE CASCADE
);

CREATE TABLE Expenses (
  expense_id INT PRIMARY KEY AUTO_INCREMENT,
  group_id INT NOT NULL,
  payer_id INT NULL,
  description VARCHAR(255),
  total_amount DECIMAL(10,2) NOT NULL,
  category_name VARCHAR(50),
  expense_date TIMESTAMP NOT NULL,
  location_address VARCHAR(255),
  latitude DECIMAL(9,6),
  longitude DECIMAL(9,6),
  FOREIGN KEY (group_id) REFERENCES `Groups`(group_id) ON DELETE CASCADE,
  FOREIGN KEY (payer_id) REFERENCES Users(user_id) ON DELETE SET NULL
);

CREATE TABLE ExpenseSplits (
  split_id INT PRIMARY KEY AUTO_INCREMENT,
  expense_id INT NOT NULL,
  user_id INT NOT NULL,
  amount_owed DECIMAL(10,2) NOT NULL,
  FOREIGN KEY (expense_id) REFERENCES Expenses(expense_id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES Users(user_id) ON DELETE CASCADE
);

CREATE TABLE Receipts (
  receipt_id INT PRIMARY KEY AUTO_INCREMENT,
  expense_id INT UNIQUE,
  merchant_name VARCHAR(100),
  image_url VARCHAR(512),
  layout_hash VARCHAR(64),
  ocr_raw_text TEXT,
  parsed_at TIMESTAMP NULL,
  FOREIGN KEY (expense_id) REFERENCES Expenses(expense_id) ON DELETE SET NULL
);

CREATE TABLE ReceiptItems (
  item_id INT PRIMARY KEY AUTO_INCREMENT,
  receipt_id INT NOT NULL,
  item_name VARCHAR(100) NOT NULL,
  quantity INT,
  unit_price DECIMAL(10,2),
  category_name VARCHAR(50),
  FOREIGN KEY (receipt_id) REFERENCES Receipts(receipt_id) ON DELETE CASCADE
);

CREATE TABLE ItemAssignments (
  item_id INT NOT NULL,
  user_id INT NOT NULL,
  amount_assigned DECIMAL(10,2) NOT NULL,
  PRIMARY KEY (item_id, user_id),
  FOREIGN KEY (item_id) REFERENCES ReceiptItems(item_id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES Users(user_id) ON DELETE CASCADE
);

CREATE TABLE Payments (
  payment_id INT PRIMARY KEY AUTO_INCREMENT,
  group_id INT NOT NULL,
  payer_id INT NULL,
  payee_id INT NULL,
  amount DECIMAL(10,2) NOT NULL,
  status VARCHAR(20) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (group_id) REFERENCES `Groups`(group_id) ON DELETE CASCADE,
  FOREIGN KEY (payer_id) REFERENCES Users(user_id) ON DELETE SET NULL,
  FOREIGN KEY (payee_id) REFERENCES Users(user_id) ON DELETE SET NULL
);

CREATE TABLE Budgets (
  budget_id INT PRIMARY KEY AUTO_INCREMENT,
  group_id INT NOT NULL,
  category_name VARCHAR(50) NOT NULL,
  limit_amount DECIMAL(10,2) NOT NULL,
  start_date DATE,
  end_date DATE,
  UNIQUE (group_id, category_name),
  FOREIGN KEY (group_id) REFERENCES `Groups`(group_id) ON DELETE CASCADE
);

CREATE TABLE RecurringExpenses (
  recurring_expense_id INT PRIMARY KEY AUTO_INCREMENT,
  group_id INT NOT NULL,
  created_by_user_id INT NULL,
  description VARCHAR(255),
  amount DECIMAL(10,2) NOT NULL,
  category_name VARCHAR(50),
  frequency VARCHAR(20) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE,
  next_occurrence DATE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  FOREIGN KEY (group_id) REFERENCES `Groups`(group_id) ON DELETE CASCADE,
  FOREIGN KEY (created_by_user_id) REFERENCES Users(user_id) ON DELETE SET NULL
);

```

## Synthetic population method

The generator uses Python's standard library and defaults to 100 users, 40 groups, and 1,600 expenses. Running it without `--seed` gets a fresh seed from the operating system. That seed, the snapshot date, and the input counts are saved in `generated/synthetic_seed.json`. Reusing those inputs recreates the same SQL exactly. Teammates can load the included SQL directly without regenerating anything. Inserts run in dependency order in one transaction, and the loader refuses to overwrite populated tables.

All names are unique first-and-last-name combinations without number suffixes. The 100 users include 11 inactive accounts, six of which have no group memberships. Active users pay between 1 and 80 expenses. Users have zero to seven memberships, and groups have 13-76 expenses. Organizers pay more often, occasional participants pay less often, and newer members only take part after joining. Group names use familiar descriptions such as a person's household, study group, or dinner crew.

The sample has 1,385 distinct expense descriptions, composed from the purpose, purchased item, fictional merchant, and purchase date. It covers the six months before the snapshot, with more recent purchases weighted more heavily. Each group has recent activity, so the teammate's October 2026 spending query returns results for this snapshot. Category preferences and purchase hours differ across activities. Some expenses have one participant; most are shared.

Receipt items determine each participant's expense share, and totals add up in integer cents. Receipt processing can take minutes or days. There are 32 receipts awaiting OCR with manually entered items; both their OCR text and parsed dates are NULL. The synthetic data describes this state without claiming that a real OCR service processed the receipts.

Payments follow the purchase timeline and individual repayment habits. Some people repay promptly, others wait weeks, and some leave balances unpaid. The 2,204 attempts span 173 dates from May through October: 2,101 completed, 88 rejected, and 15 pending. Only completed payments change balances. A payment can never exceed the payer's debt or recipient's credit at the time it happens. Payments remain group settlements; the existing schema has no payment-to-expense foreign key, so a payment cannot be uniquely attributed to one bill.

Budgets use the current calendar month's spending with varied limits, including unused categories. Recurring schedules include 47 monthly, 10 weekly, and 4 yearly bills, spread across 24 different start days of the month. Each schedule has matching posted bills through the snapshot or its cancellation date. Active next dates are after the snapshot; the verifier also flags them if they become past-due as calendar time advances. The snapshot represents the end of its named day.

This is still entirely synthetic data, not a real-world dataset. The current sample has 366 expenses without receipts and 292 without location data. Digital recurring bills intentionally have no physical location, and a small random fraction of other expenses omit it. Receipt image URLs stay NULL because no actual image files are supplied; available receipt text is labeled synthetic. Emails use example.invalid, password fields are disabled markers, and locations are fictional. Different habits make the sample more useful for queries, but they are simplified assumptions about people.

The existing teammate queries are preserved in `doc/Queries.md`. Additional examples in `database/sql/explore_sample_data.sql` show user spending, category budgets, outstanding balances, and one user's history. These examples do not replace the required screenshots or indexing experiments.

## Verified row counts

The included seed contains **31,366 rows**. Users has 100 rows, as requested. Expenses, ExpenseSplits, Receipts, ReceiptItems, ItemAssignments, and Payments each have at least 1,000 rows, meeting the course minimum in more than three tables. All 11 tables are populated.

| Table | Rows |
| --- | ---: |
| Users | 100 |
| Groups | 40 |
| GroupMembers | 260 |
| Expenses | 1,600 |
| ExpenseSplits | 6,732 |
| Receipts | 1,234 |
| ReceiptItems | 5,013 |
| ItemAssignments | 14,008 |
| Payments | 2,204 |
| Budgets | 114 |
| RecurringExpenses | 61 |

Run `python3 database/scripts/db.py counts`, or execute these queries in a MySQL client:

```sql
SELECT 'Users' AS table_name, COUNT(*) AS row_count FROM `Users`
UNION ALL
SELECT 'Groups' AS table_name, COUNT(*) AS row_count FROM `Groups`
UNION ALL
SELECT 'GroupMembers' AS table_name, COUNT(*) AS row_count FROM `GroupMembers`
UNION ALL
SELECT 'Expenses' AS table_name, COUNT(*) AS row_count FROM `Expenses`
UNION ALL
SELECT 'ExpenseSplits' AS table_name, COUNT(*) AS row_count FROM `ExpenseSplits`
UNION ALL
SELECT 'Receipts' AS table_name, COUNT(*) AS row_count FROM `Receipts`
UNION ALL
SELECT 'ReceiptItems' AS table_name, COUNT(*) AS row_count FROM `ReceiptItems`
UNION ALL
SELECT 'ItemAssignments' AS table_name, COUNT(*) AS row_count FROM `ItemAssignments`
UNION ALL
SELECT 'Payments' AS table_name, COUNT(*) AS row_count FROM `Payments`
UNION ALL
SELECT 'Budgets' AS table_name, COUNT(*) AS row_count FROM `Budgets`
UNION ALL
SELECT 'RecurringExpenses' AS table_name, COUNT(*) AS row_count FROM `RecurringExpenses`;
```

## Verification and evidence

`python3 database/scripts/db.py verify` reports the MySQL version, selected database, connected user, and all table counts. It checks all 17 foreign-key relationships for missing parents, checks group membership for creators and transaction participants, verifies positive amounts and valid date ranges, rejects duplicate expense participants, and checks the arithmetic between items, assignments, receipts, and splits. Additional checks verify unique names, varied activity, inactive accounts, membership before participation, and payment balances at each transaction's timestamp. Weekly, monthly, and yearly schedules are compared against posted bills and their next dates. Six Python tests cover variety, money and payment history, account and membership dates, reproducibility, recurring history, and calendar edge cases. The generator checks run on three different random seeds. All checks passed with zero violations on the loaded default dataset. The actual output is saved locally in `generated/verification.txt`; regenerate it when the data changes. A repeat load still refuses existing rows without modifying them.

For the connection screenshot required by the rubric, run `python3 database/scripts/db.py shell` and then `SELECT VERSION(), DATABASE(), CURRENT_USER();`. For row-count evidence, run `python3 database/scripts/db.py counts`. Capture actual terminal screenshots and add them to the team's submission. The saved text output is useful evidence but is not a substitute for the requested screenshots. Do not include credentials in screenshots.

## Remaining team deliverables

- Add the connection and row-count screenshots to this document.
- Develop three application-relevant advanced queries, each using at least two of the specified SQL concepts; include top-15 result screenshots and state when fewer than 15 results exist.
- For each advanced query, record baseline EXPLAIN ANALYZE output and try at least three additional indexing designs. Compare optimizer cost as instructed, capture the required screenshots, explain gains or regressions, and justify the final choice. The baseline already includes primary, unique, and foreign-key-supporting indexes created by MySQL; do not describe it as having no indexes.
- Provide the required paragraph-length justifications and final indexing design. If Stage 2 revisions are being submitted, include the revised documents and `stage2_revisions.md`.
- Create the team's `stage.3` release and submit its link on Canvas after the team has reviewed the complete deliverables.

See [Synthetic Data Setup](Synthetic%20Data%20Setup.md) for operating instructions and the files to share. This document does not claim that the full Stage 3 submission is complete.
