-- SecureBank schema (MySQL 8). Executed automatically on first container start
-- via /docker-entrypoint-initdb.d. The database itself is created by the
-- MYSQL_DATABASE environment variable.

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS users (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  full_name     VARCHAR(120)    NOT NULL,
  email         VARCHAR(190)    NOT NULL,
  password_hash VARCHAR(100)    NOT NULL,
  phone         VARCHAR(20)     NULL,
  created_at    TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS accounts (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id        BIGINT UNSIGNED NOT NULL,
  account_number CHAR(12)        NOT NULL,
  account_type   ENUM('CHECKING','SAVINGS') NOT NULL DEFAULT 'CHECKING',
  balance        DECIMAL(18,2)   NOT NULL DEFAULT 0.00,
  currency       CHAR(3)         NOT NULL DEFAULT 'USD',
  status         ENUM('ACTIVE','FROZEN','CLOSED') NOT NULL DEFAULT 'ACTIVE',
  created_at     TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_accounts_number (account_number),
  KEY idx_accounts_user (user_id),
  CONSTRAINT fk_accounts_user FOREIGN KEY (user_id) REFERENCES users (id),
  -- Defence in depth: the database itself refuses negative balances.
  CONSTRAINT chk_accounts_balance_nonneg CHECK (balance >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS transactions (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  reference_id     CHAR(36)        NOT NULL,
  transaction_type ENUM('DEPOSIT','WITHDRAWAL','TRANSFER') NOT NULL,
  from_account_id  BIGINT UNSIGNED NULL,
  to_account_id    BIGINT UNSIGNED NULL,
  amount           DECIMAL(18,2)   NOT NULL,
  status           ENUM('COMPLETED','FAILED') NOT NULL DEFAULT 'COMPLETED',
  description      VARCHAR(255)    NULL,
  created_at       TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_transactions_reference (reference_id),
  KEY idx_tx_from (from_account_id, created_at),
  KEY idx_tx_to (to_account_id, created_at),
  CONSTRAINT fk_tx_from FOREIGN KEY (from_account_id) REFERENCES accounts (id),
  CONSTRAINT fk_tx_to   FOREIGN KEY (to_account_id)   REFERENCES accounts (id),
  CONSTRAINT chk_tx_amount_pos CHECK (amount > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ledger_entries (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  transaction_id BIGINT UNSIGNED NOT NULL,
  account_id     BIGINT UNSIGNED NOT NULL,
  entry_type     ENUM('DEBIT','CREDIT') NOT NULL,
  amount         DECIMAL(18,2)   NOT NULL,
  created_at     TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_ledger_tx (transaction_id),
  KEY idx_ledger_account (account_id, created_at),
  CONSTRAINT fk_ledger_tx      FOREIGN KEY (transaction_id) REFERENCES transactions (id),
  CONSTRAINT fk_ledger_account FOREIGN KEY (account_id)     REFERENCES accounts (id),
  CONSTRAINT chk_ledger_amount_pos CHECK (amount > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS idempotency_keys (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id          BIGINT UNSIGNED NOT NULL,
  idempotency_key  VARCHAR(100)    NOT NULL,
  request_hash     CHAR(64)        NOT NULL,
  response_data    JSON            NULL,
  created_at       TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_idem_user_key (user_id, idempotency_key),
  CONSTRAINT fk_idem_user FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS audit_logs (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id    BIGINT UNSIGNED NULL,
  action     VARCHAR(60)     NOT NULL,
  details    JSON            NULL,
  ip_address VARCHAR(64)     NULL,
  created_at TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_audit_user (user_id, created_at),
  KEY idx_audit_action (action, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- Immutability: the transaction table and ledger are append-only.
-- ---------------------------------------------------------------------------
DELIMITER $$

CREATE TRIGGER trg_transactions_no_update BEFORE UPDATE ON transactions
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'transactions are immutable';
END$$

CREATE TRIGGER trg_transactions_no_delete BEFORE DELETE ON transactions
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'transactions are immutable';
END$$

CREATE TRIGGER trg_ledger_no_update BEFORE UPDATE ON ledger_entries
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'ledger entries are immutable';
END$$

CREATE TRIGGER trg_ledger_no_delete BEFORE DELETE ON ledger_entries
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'ledger entries are immutable';
END$$

CREATE TRIGGER trg_audit_no_update BEFORE UPDATE ON audit_logs
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit logs are immutable';
END$$

CREATE TRIGGER trg_audit_no_delete BEFORE DELETE ON audit_logs
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit logs are immutable';
END$$

DELIMITER ;
