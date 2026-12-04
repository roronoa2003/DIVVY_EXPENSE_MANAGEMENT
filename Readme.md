# TeamID-SampleProject
This is a template for CS411 project repository. Please make sure that your title follows the convention: [TeamID]-[YourTeamName]. All TeamID should have a three digit coding (i.e. if you are team 20, you should have `team020` as your ID.). You should also make sure that your url for this repository is [fa26-cs411-team000-teamname] so TAs can correctly clone your repository and keep them up-to-date.

Once you setup your project, please remember to submit your team formation to the team form.

## Permission
You should set the repository to private and add your team members as collaborators.

## Preparing for your release
Eash submission should be in it's own [release](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases). Release are specific freezes to your repository. You should submit your commit hash on canvas or google sheet. When tagging your stage, please use the tag `stage.x` where x is the number to represent the stage.

## Keeping things up-to-date
You should make sure you keep your project root files up-to-date. Information for each file/folders are explained.

## Code Contribution
Individual code contribution will be used to evaluate individual contribution to the project.

## Simple local demo

Run `python3 scripts/db.py up`, then `python3 scripts/server.py`, and open http://127.0.0.1:4110. Choose a sample user to browse their groups, expenses, balances, and budgets, create a group, add an equally split expense, or record a demo repayment with Pay back. Expenses start in All time so new entries do not hide older ones. The selected user is remembered in your browser; there is no authentication yet. The app uses the existing MySQL data and does not reset it. See [Frontend Setup and Usage](doc/Frontend%20Setup%20and%20Usage.md) for setup and API details.

## Synthetic data setup (Justin)

The sample contains 100 uniquely named users, including frequent organizers, occasional spenders, new members, and inactive accounts. Repayment habits and bill schedules vary, and payments follow the actual purchase timeline. It fills all 11 tables; six activity tables contain at least 1,000 rows. Receipts, splits, payments, budgets, and recurring bills are connected to the same expense history. For setup instructions, follow [Synthetic Data Setup](doc/Synthetic%20Data%20Setup.md). The DDL, verified row counts, and remaining team deliverables are recorded in [Database Design](doc/Database%20Design.md).

```bash
python3 scripts/db.py up
python3 scripts/db.py load
python3 scripts/db.py verify
python3 scripts/db.py examples
python3 scripts/db.py shell
```

The generated SQL is included, so teammates do not need to run the generator. Run the loader only for a fresh empty database. For an already populated setup, use `python3 scripts/db.py shell` or `python3 scripts/db.py counts`. Run `python3 scripts/db.py verify` after loading the current seed. This helper uses private `.env.synthetic` credentials and an isolated Compose project instead of the tracked credential file mentioned in the original setup below.

## Stage 3: Run MySQL locally

1. Install and start Docker Desktop.
2. Clone this repository and switch to the `stage3-local-mysql` branch.
3. From the repository folder, run `docker compose up -d`. Docker downloads MySQL 8.4 and loads the tables from `sql/schema.sql` on first start.
4. Connect to `127.0.0.1:3306`, database `divvy`, using the `divvy_app` user and the password in `.env`.

The `.env` file in this branch contains the credentials used by `compose.yaml`. Keep the repository private because it contains those passwords.


## Course requirements checklist

| Requirement | Where |
|---|---|
| CRUD on a non-user table | `Expenses`: add (`POST /api/groups/:id/expenses`), view (Expenses page), edit and delete (pencil / bin icons, payer only) |
| Keyword search | Expenses page search box → `GET /api/groups/:id/search?q=` (SQL `LIKE` on description, category, payer, receipt items; wildcards escaped) |
| Transaction | Repayments: `SET TRANSACTION ISOLATION LEVEL SERIALIZABLE`, group row lock, balance check (UNION + GROUP BY over expenses, splits, payments) and insert in one transaction. Expense add / edit / delete are transactions too |
| Stored procedure | `sp_group_report` (`sql/advanced.sql`): IF check, GROUP BY in a derived table, UNION ALL + JOIN for balances. Shown on the Balances page |
| Triggers | `sql/advanced.sql`: positive amounts and default category on Expenses (insert/update), receipt cleanup on Expense delete, non-negative splits, valid repayments |
| Constraints | Primary keys, foreign keys with ON DELETE rules, UNIQUE (email, budget per category, receipt per expense) from `schema.sql`, plus the trigger rules above (the table structure was left unchanged) |
| Raw SQL, no ORM | Data access is hand-written SQL in domain-focused `scripts/server_*.py` modules; `scripts/server.py` remains the HTTP entry point and compatibility facade |

`sql/advanced.sql` runs automatically on a fresh database. For an existing one:
`docker exec -i divvy-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$MYSQL_DATABASE"' < sql/advanced.sql`

Not done: hosting on GCP (extra credit) and a standalone creative feature beyond DIVPAL and the OCR receipt scanner.
