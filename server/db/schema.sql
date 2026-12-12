-- =====================================================================
--  Landlord–Tenant Maintenance Triage System — MySQL 8 schema
--  Follows SDD section 6.2 (table and column names in snake_case).
--  Columns and tables marked "ADDITION" go beyond the current SDD/SRS
--  (reviews, "Other" category, replacement, cancellation, visit times).
--  Run by `npm run setup`, or by hand:  mysql -u root -p < db/schema.sql
-- =====================================================================

CREATE DATABASE IF NOT EXISTS maintenance_triage
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE maintenance_triage;

-- Drop in reverse order of the foreign keys so the script can be re-run.
DROP TABLE IF EXISTS reviews;
DROP TABLE IF EXISTS notification_log;
DROP TABLE IF EXISTS status_history;
DROP TABLE IF EXISTS assignments;
DROP TABLE IF EXISTS maintenance_requests;
DROP TABLE IF EXISTS technician_profiles;
DROP TABLE IF EXISTS categories;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS system_config;

-- ---------------------------------------------------------------------
-- users — all three roles. Passwords are bcrypt hashes only (NFR-09).
-- ---------------------------------------------------------------------
CREATE TABLE users (
  user_id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username           VARCHAR(50)  NOT NULL,
  password_hash      VARCHAR(255) NOT NULL,
  email              VARCHAR(255) NOT NULL,
  role               ENUM('Tenant','Technician','Property Manager') NOT NULL,
  is_active          BOOLEAN      NOT NULL DEFAULT TRUE,
  failed_login_count TINYINT UNSIGNED NOT NULL DEFAULT 0,   -- consecutive failed logins
  locked_until       DATETIME     NULL,                     -- 15 minutes after 5 failures
  created_at         DATETIME     NOT NULL,
  full_name          VARCHAR(100) NOT NULL,                 -- ADDITION: shown on screens
  unit               VARCHAR(30)  NULL,                     -- ADDITION: tenant's apartment
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_users_username (username),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- categories — the single list of repair types.
-- ---------------------------------------------------------------------
CREATE TABLE categories (
  category_id      INT UNSIGNED NOT NULL AUTO_INCREMENT,
  category_name    VARCHAR(80)  NOT NULL,
  is_active        BOOLEAN      NOT NULL DEFAULT TRUE,
  icon             VARCHAR(30)  NOT NULL DEFAULT 'wrench',  -- ADDITION: icon name for the screen
  hint             VARCHAR(255) NULL,                       -- ADDITION: examples shown to tenants
  manager_assigns  BOOLEAN      NOT NULL DEFAULT FALSE,     -- ADDITION: "Other" — no automatic match
  PRIMARY KEY (category_id),
  UNIQUE KEY uq_categories_name (category_name)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- technician_profiles — one repair category per Technician.
-- ---------------------------------------------------------------------
CREATE TABLE technician_profiles (
  technician_id INT UNSIGNED NOT NULL,
  category_id   INT UNSIGNED NOT NULL,
  PRIMARY KEY (technician_id),
  KEY ix_tp_category (category_id),
  CONSTRAINT fk_tp_user     FOREIGN KEY (technician_id) REFERENCES users (user_id),
  CONSTRAINT fk_tp_category FOREIGN KEY (category_id)   REFERENCES categories (category_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- maintenance_requests
-- ---------------------------------------------------------------------
CREATE TABLE maintenance_requests (
  request_id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id              INT UNSIGNED NOT NULL,
  category_id            INT UNSIGNED NOT NULL,
  description            TEXT         NOT NULL,
  location               VARCHAR(255) NOT NULL,
  urgency                ENUM('High','Medium','Low') NOT NULL,
  safety_risk            BOOLEAN      NOT NULL,
  priority_level         ENUM('Emergency','High','Medium','Low') NOT NULL,
  status                 ENUM('Submitted','Assigned','In Progress','Resolved','Cancelled') NOT NULL DEFAULT 'Submitted',  -- 'Cancelled' is an ADDITION
  assigned_technician_id INT UNSIGNED NULL,                 -- NULL while unassigned
  photo_path             VARCHAR(500) NULL,                 -- file path, never the image itself
  submitted_at           DATETIME     NOT NULL,
  updated_at             DATETIME     NOT NULL,
  -- ADDITIONS ------------------------------------------------------------
  photo_name              VARCHAR(255) NULL,                -- original file name
  access_time             ENUM('Any time','Morning','Afternoon','Evening') NOT NULL DEFAULT 'Any time',
  entry_permission        BOOLEAN      NOT NULL DEFAULT FALSE,
  access_note             VARCHAR(300) NULL,
  outcome                 ENUM('Repaired','Replaced') NULL, -- set when Resolved
  replacement_item        VARCHAR(120) NULL,
  replacement_note        VARCHAR(500) NULL,
  replacement_reported_at DATETIME     NULL,
  replacement_reported_by INT UNSIGNED NULL,
  cancel_reason           VARCHAR(60)  NULL,
  cancel_note             VARCHAR(300) NULL,
  PRIMARY KEY (request_id),
  KEY ix_req_tenant   (tenant_id),
  KEY ix_req_status   (status),
  KEY ix_req_tech     (assigned_technician_id),
  KEY ix_req_category (category_id),
  CONSTRAINT fk_req_tenant   FOREIGN KEY (tenant_id)              REFERENCES users (user_id),
  CONSTRAINT fk_req_category FOREIGN KEY (category_id)            REFERENCES categories (category_id),
  CONSTRAINT fk_req_tech     FOREIGN KEY (assigned_technician_id) REFERENCES technician_profiles (technician_id),
  CONSTRAINT fk_req_repl_by  FOREIGN KEY (replacement_reported_by) REFERENCES users (user_id)
) ENGINE=InnoDB AUTO_INCREMENT=1001;

-- ---------------------------------------------------------------------
-- assignments — every assignment and reassignment.
-- ---------------------------------------------------------------------
CREATE TABLE assignments (
  assignment_id       INT UNSIGNED NOT NULL AUTO_INCREMENT,
  request_id          INT UNSIGNED NOT NULL,
  technician_id       INT UNSIGNED NOT NULL,
  assigned_by_user_id INT UNSIGNED NULL,      -- NULL when assigned automatically
  assigned_at         DATETIME     NOT NULL,
  ended_at            DATETIME     NULL,      -- set when reassigned / cancelled
  PRIMARY KEY (assignment_id),
  KEY ix_asg_request (request_id),
  KEY ix_asg_tech    (technician_id),
  CONSTRAINT fk_asg_request FOREIGN KEY (request_id)          REFERENCES maintenance_requests (request_id),
  CONSTRAINT fk_asg_tech    FOREIGN KEY (technician_id)       REFERENCES technician_profiles (technician_id),
  CONSTRAINT fk_asg_by      FOREIGN KEY (assigned_by_user_id) REFERENCES users (user_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- status_history — every accepted change (NFR-16).
-- ---------------------------------------------------------------------
CREATE TABLE status_history (
  history_id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  request_id         INT UNSIGNED NOT NULL,
  old_status         ENUM('Submitted','Assigned','In Progress','Resolved','Cancelled') NULL,  -- NULL for the first row
  new_status         ENUM('Submitted','Assigned','In Progress','Resolved','Cancelled') NOT NULL,
  changed_by_user_id INT UNSIGNED NULL,       -- NULL for a system action
  changed_at         DATETIME     NOT NULL,
  -- ADDITIONS: events that do not change the status are kept in the same timeline
  event_kind         ENUM('status','reassigned','replacement','cancelled') NOT NULL DEFAULT 'status',
  from_technician_id INT UNSIGNED NULL,
  to_technician_id   INT UNSIGNED NULL,
  detail_item        VARCHAR(120) NULL,
  detail_note        VARCHAR(500) NULL,
  outcome            ENUM('Repaired','Replaced') NULL,
  reason             VARCHAR(60)  NULL,
  PRIMARY KEY (history_id),
  KEY ix_hist_request (request_id),
  CONSTRAINT fk_hist_request FOREIGN KEY (request_id)         REFERENCES maintenance_requests (request_id),
  CONSTRAINT fk_hist_by      FOREIGN KEY (changed_by_user_id) REFERENCES users (user_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- notification_log — one row per message (in-app copy + email attempt).
-- ---------------------------------------------------------------------
CREATE TABLE notification_log (
  notification_id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  request_id        INT UNSIGNED NOT NULL,
  recipient_user_id INT UNSIGNED NOT NULL,
  event_type        VARCHAR(40)  NOT NULL,
  -- SDD: 'Sent','Failed'. ADDITION: 'Pending' while sending, 'Logged' when no SMTP server is set up.
  delivery_status   ENUM('Pending','Sent','Failed','Logged') NOT NULL DEFAULT 'Pending',
  attempt_count     TINYINT UNSIGNED NOT NULL DEFAULT 0,      -- first try + up to 3 retries (max 4)
  created_at        DATETIME     NOT NULL,
  title             VARCHAR(150) NOT NULL,                    -- ADDITION: in-app notification text
  message           TEXT         NOT NULL,                    -- ADDITION
  is_read           BOOLEAN      NOT NULL DEFAULT FALSE,      -- ADDITION
  PRIMARY KEY (notification_id),
  KEY ix_notif_recipient (recipient_user_id, created_at),
  CONSTRAINT fk_notif_request   FOREIGN KEY (request_id)        REFERENCES maintenance_requests (request_id),
  CONSTRAINT fk_notif_recipient FOREIGN KEY (recipient_user_id) REFERENCES users (user_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- system_config — configurable rules (NFR-18), read at start-up.
-- ---------------------------------------------------------------------
CREATE TABLE system_config (
  config_key   VARCHAR(100) NOT NULL,
  config_value VARCHAR(255) NOT NULL,
  updated_at   DATETIME     NOT NULL,
  PRIMARY KEY (config_key)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- reviews — ADDITION: a Tenant rates the Technician once per request.
-- ---------------------------------------------------------------------
CREATE TABLE reviews (
  review_id     INT UNSIGNED NOT NULL AUTO_INCREMENT,
  request_id    INT UNSIGNED NOT NULL,
  tenant_id     INT UNSIGNED NOT NULL,
  technician_id INT UNSIGNED NOT NULL,
  rating        TINYINT UNSIGNED NOT NULL,
  comment       VARCHAR(500) NULL,
  created_at    DATETIME     NOT NULL,
  PRIMARY KEY (review_id),
  UNIQUE KEY uq_reviews_request (request_id),
  KEY ix_reviews_tech (technician_id),
  CONSTRAINT ck_reviews_rating CHECK (rating BETWEEN 1 AND 5),
  CONSTRAINT fk_rev_request FOREIGN KEY (request_id)    REFERENCES maintenance_requests (request_id),
  CONSTRAINT fk_rev_tenant  FOREIGN KEY (tenant_id)     REFERENCES users (user_id),
  CONSTRAINT fk_rev_tech    FOREIGN KEY (technician_id) REFERENCES users (user_id)
) ENGINE=InnoDB;

-- Default rules. Change a value here (or in the table) and restart the server.
INSERT INTO system_config (config_key, config_value, updated_at) VALUES
  ('priority.safety_risk_priority', 'Emergency', UTC_TIMESTAMP()),
  ('priority.urgency_map', '{"High":"High","Medium":"Medium","Low":"Low"}', UTC_TIMESTAMP()),
  ('assignment.active_statuses', '["Assigned","In Progress"]', UTC_TIMESTAMP()),
  ('login.max_failed_attempts', '5', UTC_TIMESTAMP()),
  ('login.lock_minutes', '15', UTC_TIMESTAMP()),
  ('notification.max_attempts', '4', UTC_TIMESTAMP());
