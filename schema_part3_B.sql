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

-- Logs for all 17 dispatches from schema_part2.sql
INSERT INTO routing_logs (dispatch_id, action_note) VALUES
(1, 'Dispatched Rice Sacks 25kg to Kurigram Flood Shelter'),
(2, 'Dispatched Paracetamol Box x100 to Barguna Cyclone Response Zone'),
(3, 'Dispatched Lentil Bags 10kg to Bhola Island Clinic'),
(4, 'Completed delivery of Water Purification Tablets to Gaibandha Community Center'),
(5, 'Dispatched Oral Rehydration Salts to Patuakhali Cyclone Shelter'),
(6, 'Completed delivery of Flattened Rice Packs to Shariatpur Field Clinic'),
(7, 'Dispatched Water Jerrycans 20L to Kurigram North Shelter'),
(8, 'Dispatched Trauma Bandage Rolls to Hatiya Island Relief Center'),
(9, 'Completed delivery of Baby Food Packages to Brahmanbaria Relief Camp'),
(10, 'Dispatched Water Filters Portable to Cox\'s Bazar Coastal Clinic'),
(11, 'Dispatched Protective Gloves Box to Lakshmipur Water Station'),
(12, 'Completed delivery of Dry Food Boxes to Netrakona Village Shelter'),
(13, 'Dispatched Water Storage Drums 200L to Bagerhat Coastal Camp'),
(14, 'Dispatched Mosquito Nets to Kurigram East Shelter'),
(15, 'Dispatched Cooking Oil Cans 5L to Barguna Mobile Clinic'),
(16, 'Completed delivery of Water Bottles 500ml x24 to Tungipara Community Shelter'),
(17, 'Dispatched Antiseptic Solution 1L to Teknaf Health Post');

-- System audit logs
INSERT INTO routing_logs (dispatch_id, action_note) VALUES
(NULL, 'Routing engine initialized - awaiting approved requests'),
(NULL, 'Low stock alert: Water Tank 1000L reserved at Sylhet Field Camp');
