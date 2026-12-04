-- Divvy: stored procedure and triggers.
-- Nothing here changes a table, column or key from schema.sql; it only adds logic around them.
-- Safe to run more than once.

DROP PROCEDURE IF EXISTS sp_group_report;
DROP TRIGGER IF EXISTS trg_expenses_before_insert;
DROP TRIGGER IF EXISTS trg_expenses_before_update;
DROP TRIGGER IF EXISTS trg_expenses_before_delete;
DROP TRIGGER IF EXISTS trg_splits_before_insert;
DROP TRIGGER IF EXISTS trg_payments_before_insert;

DELIMITER $$

-- Stored procedure: a spending report for one group.
--   query 1: spend per category (GROUP BY in a derived table, each category's share of a total read into a variable)
--   query 2: net balance per member (UNION of "paid" and "owes" rows, then GROUP BY)
-- Rows come back as JSON so the API can read them the same way as every other query.
CREATE PROCEDURE sp_group_report(IN p_group INT)
BEGIN
  DECLARE v_total DECIMAL(12,2);

  IF NOT EXISTS (SELECT 1 FROM `Groups` WHERE group_id = p_group) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Group not found';
  END IF;

  SELECT COALESCE(SUM(total_amount), 0) INTO v_total FROM Expenses WHERE group_id = p_group;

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

-- Trigger: a new expense must be a positive amount; a missing category becomes "Other".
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

-- Trigger: the same rule when an expense is edited.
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

-- Trigger: when an expense is deleted, its scanned receipt goes with it
-- (the foreign key alone would only blank the link and leave an orphan receipt behind).
CREATE TRIGGER trg_expenses_before_delete BEFORE DELETE ON Expenses
FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM Receipts WHERE expense_id = OLD.expense_id) THEN
    DELETE FROM Receipts WHERE expense_id = OLD.expense_id;
  END IF;
END$$

-- Trigger: nobody's share of an expense can be negative.
CREATE TRIGGER trg_splits_before_insert BEFORE INSERT ON ExpenseSplits
FOR EACH ROW
BEGIN
  IF NEW.amount_owed < 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A share cannot be negative';
  END IF;
END$$

-- Trigger: a repayment must be positive and go to somebody else.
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
