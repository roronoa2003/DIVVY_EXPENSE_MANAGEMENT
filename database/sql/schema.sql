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
