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
