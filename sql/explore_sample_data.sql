-- Sample query ideas, not the completed Stage 3 indexing analysis.
-- 1. Repeat activity: users have different expense counts and group memberships.
SELECT u.user_id,u.full_name,COUNT(e.expense_id) AS expenses_paid,
       COUNT(DISTINCT e.group_id) AS groups_paid_in,COALESCE(SUM(e.total_amount),0) AS total_paid
FROM Users u LEFT JOIN Expenses e ON e.payer_id=u.user_id
GROUP BY u.user_id,u.full_name
ORDER BY total_paid DESC,u.user_id LIMIT 15;

-- 2. Category spending vs budgets. Aggregate first to avoid multiplying rows.
SELECT g.group_id,g.group_name,b.category_name,b.limit_amount,
       COALESCE(SUM(e.total_amount),0) AS actual_spending,
       COALESCE(SUM(e.total_amount),0)-b.limit_amount AS over_budget_by
FROM Budgets b JOIN `Groups` g USING(group_id)
LEFT JOIN Expenses e ON e.group_id=b.group_id AND e.category_name=b.category_name
    AND e.expense_date>=b.start_date AND e.expense_date<DATE_ADD(b.end_date,INTERVAL 1 DAY)
GROUP BY g.group_id,g.group_name,b.budget_id,b.category_name,b.limit_amount
ORDER BY over_budget_by DESC,g.group_id,b.category_name LIMIT 15;

-- 3. Group balances after completed payments. Positive = owed money;
-- negative = owes money. Pending/rejected payments do not settle debts.
WITH activity AS (
    SELECT group_id,payer_id user_id,total_amount amount FROM Expenses
    UNION ALL SELECT e.group_id,s.user_id,-s.amount_owed
      FROM ExpenseSplits s JOIN Expenses e USING(expense_id)
    UNION ALL SELECT group_id,payer_id,amount FROM Payments WHERE status='completed'
    UNION ALL SELECT group_id,payee_id,-amount FROM Payments WHERE status='completed'
)
SELECT a.group_id,g.group_name,u.user_id,u.full_name,SUM(a.amount) AS balance
FROM activity a JOIN `Groups` g USING(group_id) JOIN Users u USING(user_id)
GROUP BY a.group_id,g.group_name,u.user_id,u.full_name
HAVING SUM(a.amount)<>0
ORDER BY ABS(balance) DESC,a.group_id,u.user_id LIMIT 15;

-- 4. Trace one person's paid expenses, groups, and receipt presence.
SELECT e.expense_id,g.group_name,e.description,e.total_amount,e.expense_date,
       r.receipt_id,r.merchant_name
FROM Expenses e JOIN `Groups` g USING(group_id)
LEFT JOIN Receipts r USING(expense_id)
WHERE e.payer_id=1
ORDER BY e.expense_date,e.expense_id;

-- 5. Accounts without expense activity, including accepted group invitations.
SELECT u.user_id,u.full_name,u.created_at,COUNT(m.group_id) AS groups_joined
FROM Users u LEFT JOIN GroupMembers m USING(user_id)
WHERE NOT EXISTS (SELECT 1 FROM Expenses e WHERE e.payer_id=u.user_id)
  AND NOT EXISTS (SELECT 1 FROM ExpenseSplits s WHERE s.user_id=u.user_id)
GROUP BY u.user_id,u.full_name,u.created_at
ORDER BY u.created_at DESC,u.user_id;

-- 6. Repayment activity over time, keeping unfinished attempts separate.
SELECT DATE_FORMAT(created_at,'%Y-%m') AS month,status,COUNT(*) AS attempts,SUM(amount) AS total
FROM Payments
GROUP BY DATE_FORMAT(created_at,'%Y-%m'),status
ORDER BY month,status;
