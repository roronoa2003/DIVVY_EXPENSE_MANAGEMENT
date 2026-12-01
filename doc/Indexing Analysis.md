# Part 2: Indexing analysis

This document records the `EXPLAIN ANALYZE` experiments for the three
advanced queries in [Queries.md](Queries.md). The experiments used MySQL
8.4.13 and the existing synthetic database. The query text, `group_id`, and
date range were kept constant for every configuration.

The baseline was **not** an index-free database. It already contained indexes
created for primary keys, unique constraints, and foreign keys, including:

- `Expenses(group_id)`
- `Expenses(payer_id)`
- `ExpenseSplits(expense_id)`
- `ExpenseSplits(user_id)`
- Primary-key indexes used by the `Users` joins
- The unique index on `Budgets(group_id, category_name)`

The comparisons below use the top-level estimated cost reported by
`EXPLAIN ANALYZE`. Runtime was recorded by MySQL but was not used as the
primary comparison because it varies with caching and machine load.

## How the measurements were performed

For each query:

1. The query was run with the existing indexes only.
2. One experimental index design was added.
3. The same query was run with `EXPLAIN ANALYZE`.
4. The estimated cost was recorded.
5. The experimental index was dropped before testing the next design.

The temporary indexes were removed after the experiments. The database was
left with its original indexes.

Cost improvement is calculated as:

```text
(baseline cost - experimental cost) / baseline cost * 100
```

A positive percentage is an improvement. A negative percentage is a
degradation.

## Query 1: Group debts

This query joins `Expenses` to `ExpenseSplits`, removes the payer's own share,
looks up debtor and creditor names in `Users`, groups by debtor and creditor,
and sums the amounts owed.

### Designs tested

| Configuration | Added indexes |
|---|---|
| Baseline | None |
| A | `Expenses(group_id, expense_id)` |
| B | `ExpenseSplits(expense_id, user_id)` |
| C | Both indexes above |

### Results

| Configuration | Top-level estimated cost | Actual rows from join | Change from baseline |
|---|---:|---:|---:|
| Baseline | 64.3 | 30 | — |
| A | 64.3 | 30 | 0.00% |
| B | 64.3 | 30 | 0.00% |
| C | 64.3 | 30 | 0.00% |

The baseline plan used the existing indexes:

```text
Expenses using group_id
ExpenseSplits using expense_id
Users using PRIMARY
```

In the current data, group `1` contains only 10 expenses. The existing
`Expenses(group_id)` index therefore already reduces the 10,000-row
`Expenses` table to 10 rows before the joins. The existing
`ExpenseSplits(expense_id)` index then finds the related responsibility rows.

The added indexes were not selected in the repeated controlled run, and the
optimizer cost remained 64.3. This means there was no measured cost benefit
from retaining either experimental index for this query and dataset. The
additional indexes would still require storage and maintenance on inserts and
updates, so they were not selected.

### Final design for Query 1

No additional index was selected. The existing indexes already support the
group filter, expense-to-split join, and user lookups. The experiment is also
an example of why an index should not be added only because a column appears
in a query: the optimizer must have enough additional work to eliminate for
the new index to improve the plan.

## Query 2: Total spending within a date range

This query joins users, expense responsibility rows, and expenses. It filters
expenses by `group_id` and the date range from `2026-02-01` through the
exclusive upper bound `2026-03-15`, then groups spending by user.

### Designs tested

| Configuration | Added indexes |
|---|---|
| Baseline | None |
| A | `Expenses(group_id, expense_date)` |
| B | `Expenses(expense_date, group_id)` |
| C | `Expenses(group_id, expense_date, expense_id)` |

### Results

| Configuration | Top-level estimated cost | Actual rows from join | Change from baseline |
|---|---:|---:|---:|
| Baseline | 8.7 | 40 | — |
| A | 57.7 | 40 | 563.22% degradation |
| B | 46.5 | 40 | 434.48% degradation |
| C | 57.7 | 40 | 563.22% degradation |

The baseline used the existing `Expenses(group_id)` index and then applied the
date filter to the 10 expenses in group `1`. All 10 of those expenses fell
within the selected date range. Therefore, the date condition did not reduce
the 10 rows any further.

Configuration A did use a covering range scan on
`Expenses(group_id, expense_date)`, but the optimizer estimated a higher
overall cost of 57.7. Configuration C also used a covering range scan and had
the same estimated cost. Configuration B was not chosen as a useful
date-first range plan; MySQL continued to use the existing group index and
estimated a cost of 46.5.

These results show a degradation, not an improvement. For this particular
group and date range, the existing group index is more effective than the
tested composite alternatives according to the optimizer's cost model. The
date range is not selective in this sample because every selected group-1
expense is inside the range.

### Final design for Query 2

No additional index was selected. The baseline cost of 8.7 was lower than
all three experimental configurations. A composite index may become useful
for a different workload where one group contains many expenses spanning a
large date range, but the measured workload does not justify its storage and
write-maintenance cost.

## Query 3: Track a category budget

This query starts with budgets for group `1`, left joins expenses by group and
category, limits matching expenses to each budget's date period, groups the
rows by budget, and calculates total and remaining spending.

The `Budgets` table already has the unique index
`(group_id, category_name)`. The experiments therefore focused on the
`Expenses` side of the join.

### Designs tested

| Configuration | Added indexes |
|---|---|
| Baseline | None |
| A | `Expenses(group_id, category_name)` |
| B | `Expenses(group_id, category_name, expense_date)` |
| C | `Expenses(category_name, group_id, expense_date)` |

### Results

| Configuration | Top-level estimated cost | Actual rows from left join | Change from baseline |
|---|---:|---:|---:|
| Baseline | 13.8 | 7 | — |
| A | 5.73 | 7 | 58.48% improvement |
| B | 5.73 | 7 | 58.48% improvement |
| C | 5.73 | 7 | 58.48% improvement |

The baseline used `Expenses(group_id)` to find the 10 expenses for group `1`.
For each of the three budgets, it then checked those rows for matching
categories and dates.

Configuration A changed the expense lookup to use both join attributes:

```text
Expenses(group_id, category_name)
```

The plan used the index with `group_id = 1` and the budget's
`category_name`, reducing the estimated cost from 13.8 to 5.73. This is a
58.48% improvement.

Configuration B also had `expense_date` available in the index. It produced
the same estimated cost as Configuration A. Configuration C reversed the
first two columns and also produced the same cost for this small dataset.
Because the costs were equal, the shorter index in Configuration A is the
more economical choice: it provides the measured benefit without storing the
additional date column.

### Final design for Query 3

The selected design is:

```sql
CREATE INDEX idx_expenses_group_category
ON Expenses(group_id, category_name);
```

It reduced the estimated cost by 58.48%, from 13.8 to 5.73. It directly
supports the two equality conditions connecting `Expenses` to each budget:

```sql
e.group_id = b.group_id
e.category_name = b.category_name
```

Adding `expense_date` did not lower the estimated cost further, so the shorter
two-column index is preferable. It has less storage and lower write
maintenance than the three-column alternatives while achieving the same
measured cost.

## Final selection summary

| Query | Selected additional design | Reason |
|---|---|---|
| Group debts | None | Existing indexes already produced the lowest measured cost; experimental designs were not selected. |
| Total spending | None | Existing `Expenses(group_id)` had lower cost than every tested composite date index. |
| Category budget | `Expenses(group_id, category_name)` | Reduced cost from 13.8 to 5.73; longer alternatives provided no further cost reduction. |

Indexes improve lookup strategies, not query correctness. Every experiment
returned the same logical result rows for its query; only the execution plan
and estimated work changed. The final choices balance measured read cost
against index storage and insert/update maintenance overhead.
