-- =====================================================================
--  Disaster Relief & Emergency Resource Routing System
--  Schema Part 3 (Member B) : Emergency Routing Engine
--  Raw MySQL (no ORM) - MySQL 8.x compatible
--  Run AFTER schema_part1.sql, schema_part2.sql, schema_part3_A.sql
-- =====================================================================

CREATE DATABASE IF NOT EXISTS disaster_relief
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE disaster_relief;

-- ---------------------------------------------------------------------
-- Add quantity_needed column to relief_requests (if not exists)
--   Every existing request defaults to 10 units needed.
--   MySQL 8.0 does not support ADD COLUMN IF NOT EXISTS, so we use
--   a prepared-statement guard against information_schema.
-- ---------------------------------------------------------------------
SET @col_exists := (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = 'disaster_relief'
    AND table_name   = 'relief_requests'
    AND column_name  = 'quantity_needed'
);
SET @sql := IF(@col_exists = 0,
  'ALTER TABLE relief_requests ADD COLUMN quantity_needed INT DEFAULT 10 AFTER priority',
  'SELECT "quantity_needed already exists" AS message'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ---------------------------------------------------------------------
-- routing_logs : audit trail for dispatch / fulfillment actions
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS routing_logs;

CREATE TABLE routing_logs (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  dispatch_id INT           NULL,
  action_note VARCHAR(255)  NOT NULL,
  logged_at   TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_routing_logs_dispatch
    FOREIGN KEY (dispatch_id) REFERENCES resource_dispatches (id)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Stored procedure: GetCategorySummary()
--   Returns per-category: name, total available resource qty,
--   total pending request qty. Uses LEFT JOINs with subquery
--   aggregates + GROUP BY (avoids Cartesian product from double join).
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS GetCategorySummary;

DELIMITER $$

CREATE PROCEDURE GetCategorySummary()
BEGIN
  SELECT
    c.id,
    c.name       AS category_name,
    COALESCE(avail.total_available, 0) AS total_available_quantity,
    COALESCE(pend.total_pending, 0)    AS total_pending_quantity
  FROM categories c
  LEFT JOIN (
    SELECT category_id, SUM(quantity) AS total_available
    FROM resources
    WHERE status = 'available'
    GROUP BY category_id
  ) avail ON avail.category_id = c.id
  LEFT JOIN (
    SELECT category_id, SUM(quantity_needed) AS total_pending
    FROM relief_requests
    WHERE status = 'pending'
    GROUP BY category_id
  ) pend ON pend.category_id = c.id
  ORDER BY c.id;
END$$

DELIMITER ;

-- =====================================================================
--  SAMPLE ROUTING LOGS
-- =====================================================================

-- Logs for existing dispatches (ids 1 and 2 from schema_part2.sql)
INSERT INTO routing_logs (dispatch_id, action_note) VALUES
(1, 'Dispatched Rice Sacks 25kg to Kurigram Flood Shelter'),
(2, 'Dispatched Paracetamol Box x100 to Barguna Cyclone Response Zone');

-- System audit logs
INSERT INTO routing_logs (dispatch_id, action_note) VALUES
(NULL, 'Routing engine initialized - awaiting approved requests'),
(NULL, 'Low stock alert: Water Tank 1000L reserved at Sylhet Field Camp');
