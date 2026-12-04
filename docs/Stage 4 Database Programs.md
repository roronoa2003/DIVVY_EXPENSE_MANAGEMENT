# Stage 4 Database Programs

This file documents the application's transaction, stored procedure, and
triggers for the Stage 4 submission. The SQL uses MySQL Connector/Python
`%s` parameters where the application binds values at runtime.

## 1. Repayment transaction

The application implements repayment creation in
[`backend/services/payments.py`](../backend/services/payments.py). Python
controls the transaction boundaries and conditional logic; the following are
the SQL statements it executes.

### Transaction setup

```sql
SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
```

The application then calls `connection.start_transaction()`.

### Group lock

```sql
SELECT group_id
FROM `Groups`
WHERE group_id=%s
FOR UPDATE;
```

The application binds `(gid,)` to this query. `FOR UPDATE` locks the matching
`Groups` row; it does not itself lock related rows in other tables.

### Payment balance-verification query

```sql
SELECT
    COALESCE(SUM(CASE WHEN user_id=%s THEN amount ELSE 0 END),0) AS payer_balance,
    COALESCE(SUM(CASE WHEN user_id=%s THEN amount ELSE 0 END),0) AS payee_balance
FROM (
    SELECT payer_id user_id,total_amount amount
    FROM Expenses
    WHERE group_id=%s

    UNION ALL

    SELECT s.user_id,-s.amount_owed
    FROM ExpenseSplits s
    JOIN Expenses e USING(expense_id)
    WHERE e.group_id=%s

    UNION ALL

    SELECT payer_id,amount
    FROM Payments
    WHERE group_id=%s AND status='completed'

    UNION ALL

    SELECT payee_id,-amount
    FROM Payments
    WHERE group_id=%s AND status='completed'
) activity;
```

The application binds
`(uid, payee, gid, gid, gid, gid)`. `uid` is the payer and `payee` is the
recipient. The query combines amounts paid, expense shares, and completed
payments. The returned payer and recipient balances are checked in Python; the
payment is rejected if the payer owes less than the attempted amount or the
recipient is owed less than that amount.

### Insert and transaction outcome

After the balance check succeeds, the application executes:

```sql
INSERT INTO Payments(group_id,payer_id,payee_id,amount,status)
VALUES(%s,%s,%s,%s,'completed');
```

The bound values are `(gid, uid, payee, amount)`. Python commits if the insert
succeeds. On an error, including a failed balance check, it rolls back and
re-raises the error.

The balance-verification query is an advanced query: it joins `ExpenseSplits`
to `Expenses` and uses `UNION ALL` to combine four kinds of ledger entries.
The transaction is useful because it checks the repayment against current
balances and records the payment atomically.

## 2. Group member balances query

This query is used separately by `group_balances` to display each member's
net balance in the group. **It is not the payment-verification query and is
not called by the repayment transaction.**

```sql
WITH activity AS (
    SELECT payer_id user_id,total_amount amount
    FROM Expenses
    WHERE group_id=%s

    UNION ALL

    SELECT s.user_id,-s.amount_owed
    FROM ExpenseSplits s
    JOIN Expenses e USING(expense_id)
    WHERE e.group_id=%s

    UNION ALL

    SELECT payer_id,amount
    FROM Payments
    WHERE group_id=%s AND status='completed'

    UNION ALL

    SELECT payee_id,-amount
    FROM Payments
    WHERE group_id=%s AND status='completed'
)
SELECT
    u.user_id AS id,
    u.full_name AS name,
    COALESCE(SUM(a.amount),0) AS balance
FROM GroupMembers m
JOIN Users u USING(user_id)
LEFT JOIN activity a ON a.user_id=u.user_id
WHERE m.group_id=%s
GROUP BY u.user_id,u.full_name
ORDER BY u.full_name;
```

The application binds `(gid, gid, gid, gid, gid)`. `UNION ALL` builds the
activity ledger, the joins connect the ledger to group members and their
names, and `GROUP BY` sums each member's entries. `LEFT JOIN` preserves
members with no activity; `COALESCE` gives them a zero balance.

## 3. Stored procedure

The application calls this procedure with the selected group ID. It returns
category spending and member net balances. The procedure contains a control
structure (`IF`) and two report queries.

```sql
DROP PROCEDURE IF EXISTS sp_group_report;

DELIMITER $$

CREATE PROCEDURE sp_group_report(IN p_group INT)
BEGIN
  DECLARE v_total DECIMAL(12,2);

  IF NOT EXISTS (SELECT 1 FROM `Groups` WHERE group_id = p_group) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Group not found';
  END IF;

  SELECT COALESCE(SUM(total_amount), 0)
    INTO v_total
    FROM Expenses
    WHERE group_id = p_group;

  SELECT JSON_OBJECT('kind', 'category', 'name', c.name, 'count', c.cnt, 'spent', c.spent,
                     'share', IF(v_total = 0, 0, ROUND(100 * c.spent / v_total, 1)),
                     'biggest', c.biggest)
  FROM (
    SELECT COALESCE(category_name, 'Other') AS name, COUNT(*) AS cnt,
           SUM(total_amount) AS spent, MAX(total_amount) AS biggest
    FROM Expenses
    WHERE group_id = p_group
    GROUP BY COALESCE(category_name, 'Other')
  ) c
  ORDER BY c.spent DESC;

  SELECT JSON_OBJECT('kind', 'member', 'name', u.full_name, 'balance', t.net)
  FROM (
    SELECT user_id, SUM(amount) AS net FROM (
      SELECT e.payer_id AS user_id, e.total_amount AS amount
        FROM Expenses e WHERE e.group_id = p_group AND e.payer_id IS NOT NULL
      UNION ALL
      SELECT s.user_id, -s.amount_owed
        FROM ExpenseSplits s JOIN Expenses e ON e.expense_id = s.expense_id WHERE e.group_id = p_group
      UNION ALL
      SELECT p.payer_id, p.amount FROM Payments p
        WHERE p.group_id = p_group AND p.status = 'completed' AND p.payer_id IS NOT NULL
      UNION ALL
      SELECT p.payee_id, -p.amount FROM Payments p
        WHERE p.group_id = p_group AND p.status = 'completed' AND p.payee_id IS NOT NULL
    ) moves
    GROUP BY user_id
  ) t
  JOIN Users u ON u.user_id = t.user_id
  ORDER BY t.net DESC;
END$$

DELIMITER ;
```

Application call:

```sql
CALL sp_group_report(%s);
```

The application binds `(gid,)`.

## 4. Triggers

These are the triggers from `database/sql/advanced.sql`. They run
automatically on their respective table events.

```sql
DROP TRIGGER IF EXISTS trg_expenses_before_insert;
DROP TRIGGER IF EXISTS trg_expenses_before_update;
DROP TRIGGER IF EXISTS trg_expenses_before_delete;
DROP TRIGGER IF EXISTS trg_splits_before_insert;
DROP TRIGGER IF EXISTS trg_payments_before_insert;

DELIMITER $$

CREATE TRIGGER trg_expenses_before_insert BEFORE INSERT ON Expenses
FOR EACH ROW
BEGIN
  IF NEW.total_amount <= 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Expense amount must be greater than zero';
  END IF;
  IF NEW.category_name IS NULL OR TRIM(NEW.category_name) = '' THEN
    SET NEW.category_name = 'Other';
  END IF;
END$$

CREATE TRIGGER trg_expenses_before_update BEFORE UPDATE ON Expenses
FOR EACH ROW
BEGIN
  IF NEW.total_amount <= 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Expense amount must be greater than zero';
  END IF;
  IF NEW.category_name IS NULL OR TRIM(NEW.category_name) = '' THEN
    SET NEW.category_name = 'Other';
  END IF;
END$$

CREATE TRIGGER trg_expenses_before_delete BEFORE DELETE ON Expenses
FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM Receipts WHERE expense_id = OLD.expense_id) THEN
    DELETE FROM Receipts WHERE expense_id = OLD.expense_id;
  END IF;
END$$

CREATE TRIGGER trg_splits_before_insert BEFORE INSERT ON ExpenseSplits
FOR EACH ROW
BEGIN
  IF NEW.amount_owed < 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A share cannot be negative';
  END IF;
END$$

CREATE TRIGGER trg_payments_before_insert BEFORE INSERT ON Payments
FOR EACH ROW
BEGIN
  IF NEW.amount <= 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payment must be greater than zero';
  END IF;
  IF NEW.payer_id = NEW.payee_id THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'You cannot pay yourself';
  END IF;
END$$

DELIMITER ;
```

The triggers validate expense and split values, remove associated receipts
when an expense is deleted, and reject invalid or self-directed payments.
