# Divvy Queries

These queries target the MySQL schema in [`database/sql/schema.sql`](../database/sql/schema.sql).
Replace `1` with the desired `group_id`. The examples use half-open date
ranges (`>=` the start and `<` the day after the end), which is safe for the
`TIMESTAMP` column used by `Expenses.expense_date`.

Each query below uses at least two required advanced SQL concepts. The
justification under each query explains the concepts and the Divvy
functionality the query supports.

## 1. Group debts

This reports each non-payer's total share owed directly to the user who paid
the expense. It is a useful group-level debt view, but it is not a complete
debt simplification algorithm: it does not net reciprocal debts or account for
payments that have already been made.

**Justification**

- **Join multiple relations:** `Expenses` is joined to `ExpenseSplits`, and
  `Users` is joined twice so the query can identify both the debtor and the
  creditor.
- **Aggregation via `GROUP BY`:** `SUM(es.amount_owed)` combines all of a
  debtor's shares owed to the same payer into one actionable debt total.
- **Application relevance:** This is the core balance view for a group. It
  tells members who should repay whom and sorts the largest outstanding
  obligations first.

```sql
SELECT
    debtor.user_id AS debtor_id,
    debtor.full_name AS owes,
    creditor.user_id AS creditor_id,
    creditor.full_name AS owed_to,
    SUM(es.amount_owed) AS amount_owed
FROM Expenses AS e
JOIN ExpenseSplits AS es
    ON e.expense_id = es.expense_id
JOIN Users AS debtor
    ON es.user_id = debtor.user_id
JOIN Users AS creditor
    ON e.payer_id = creditor.user_id
WHERE e.group_id = 1
  AND es.user_id <> e.payer_id
GROUP BY
    debtor.user_id,
    debtor.full_name,
    creditor.user_id,
    creditor.full_name
ORDER BY amount_owed DESC;
```

Expenses whose `payer_id` is `NULL` are omitted because there is no creditor
to display. The synthetic data assigns payers, but this behavior is important
for general use.

## 2. Total spending within a date range

This calculates each user's allocated share of expenses in a group during
October 2026. It measures **spending responsibility**, using
`ExpenseSplits.amount_owed`; it does not measure how much cash each user
actually paid.

**Justification**

- **Join multiple relations:** `Users`, `ExpenseSplits`, and `Expenses` are
  joined to connect each member to their allocated shares and to restrict
  those shares to expenses in the selected group and date range.
- **Aggregation via `GROUP BY`:** `SUM(es.amount_owed)` produces one spending
  total per user rather than returning one row per split.
- **Application relevance:** A group can use this result for spending
  summaries, period-over-period comparisons, and identifying which members
  are responsible for the most shared spending.

```sql
SELECT
    u.user_id,
    u.full_name,
    SUM(es.amount_owed) AS total_spending
FROM Users AS u
JOIN ExpenseSplits AS es
    ON u.user_id = es.user_id
JOIN Expenses AS e
    ON es.expense_id = e.expense_id
WHERE e.group_id = 1
  AND e.expense_date >= '2026-02-01'
  AND e.expense_date < '2026-03-15'
GROUP BY
    u.user_id,
    u.full_name
ORDER BY total_spending DESC;
```

To include group members with no expenses in the range, start from
`GroupMembers` and use `LEFT JOIN` for the expenses and splits, then wrap the
sum with `COALESCE(..., 0)`.

## 3. Track a category budget

This compares each category budget with expenses in the same group and
category during the budget's inclusive date period. `COALESCE` makes a
category with no matching expenses show zero spending and its full remaining
budget.

**Justification**

- **Join multiple relations:** `Budgets` is left-joined to `Expenses` using
  the group, category, and budget date range, so every budget remains visible
  even when no expense matches it.
- **Aggregation via `GROUP BY`:** `SUM(e.total_amount)` calculates total
  category spending, which is then compared with the budget limit to compute
  the remaining amount.
- **Application relevance:** This directly supports Divvy's budget tracking
  feature by showing whether each category is under budget, fully used, or
  overspent. The left join and `COALESCE` make unused budgets visible instead
  of silently dropping them.

```sql
SELECT
    b.budget_id,
    b.category_name,
    b.limit_amount AS budget_limit,
    COALESCE(SUM(e.total_amount), 0) AS total_spent,
    b.limit_amount - COALESCE(SUM(e.total_amount), 0) AS remaining_budget
FROM Budgets AS b
LEFT JOIN Expenses AS e
    ON b.group_id = e.group_id
    AND b.category_name = e.category_name
    AND e.expense_date >= b.start_date
    AND e.expense_date < DATE_ADD(b.end_date, INTERVAL 1 DAY)
WHERE b.group_id = 1
GROUP BY
    b.budget_id,
    b.category_name,
    b.limit_amount
ORDER BY remaining_budget ASC;
```

This query uses the full expense amount (`Expenses.total_amount`) because a
category budget normally tracks group spending, not each participant's
allocated share. It assumes `start_date` and `end_date` are populated. If
open-ended budgets are allowed, the date predicates should explicitly handle
`NULL` endpoints.

## Running and viewing the results

Start the database and open the MySQL shell:

```bash
python3 database/scripts/db.py up
python3 database/scripts/db.py shell
```

For a wide result, append `\G` instead of `;` to display one row vertically:

```sql
SELECT * FROM Users LIMIT 1\G
```

Use the normal semicolon form for the queries in this document when you want
table output.
