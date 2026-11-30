-- =====================================================================
--  Disaster Relief & Emergency Resource Routing System
--  Schema Part 3 (Member A) : donations, trigger, low-stock view
--  Raw MySQL (no ORM) - MySQL 8.x/9.x compatible
--  Run AFTER schema_part1.sql (needs users / categories / resources)
--
--  NOTE: this file drops and recreates `donations`. The two sample
--  donations that end up 'received' are flipped from 'pledged' via
--  UPDATE, which is what fires after_donation_received and seeds the
--  inventory. Re-running the file re-applies that trigger on top of
--  the current stock levels.
-- =====================================================================

CREATE DATABASE IF NOT EXISTS disaster_relief
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE disaster_relief;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS donations;
SET FOREIGN_KEY_CHECKS = 1;
DROP VIEW IF EXISTS low_stock_alerts;
DROP TRIGGER IF EXISTS after_donation_received;

-- ---------------------------------------------------------------------
-- donations : a donor pledges supplies (later marked 'received')
-- ---------------------------------------------------------------------
CREATE TABLE donations (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  donor_id    INT          NOT NULL,
  category_id INT          NOT NULL,
  item_name   VARCHAR(100) NOT NULL,
  quantity    INT          NOT NULL DEFAULT 0,
  status      ENUM('pledged','received') NOT NULL DEFAULT 'pledged',
  donated_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_donations_donor
    FOREIGN KEY (donor_id) REFERENCES users (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_donations_category
    FOREIGN KEY (category_id) REFERENCES categories (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- TRIGGER after_donation_received
--   When a donation flips pledged -> received:
--     * if (category_id, item_name) already exists in resources,
--       add the donated quantity and force status back to 'available'
--     * otherwise insert a brand new available resource row
-- ---------------------------------------------------------------------
DELIMITER $$
CREATE TRIGGER after_donation_received
AFTER UPDATE ON donations
FOR EACH ROW
BEGIN
  IF NEW.status = 'received' AND OLD.status = 'pledged' THEN
    IF EXISTS (
      SELECT 1 FROM resources
      WHERE category_id = NEW.category_id
        AND name       = NEW.item_name
    ) THEN
      UPDATE resources
         SET quantity = quantity + NEW.quantity,
             status   = 'available'
       WHERE category_id = NEW.category_id
         AND name       = NEW.item_name;
    ELSE
      INSERT INTO resources (category_id, name, quantity, status, location)
      VALUES (NEW.category_id, NEW.item_name, NEW.quantity, 'available', 'Donation Intake Bay');
    END IF;
  END IF;
END$$
DELIMITER ;

-- ---------------------------------------------------------------------
-- VIEW low_stock_alerts : inventory items running out (quantity < 20)
-- ---------------------------------------------------------------------
CREATE VIEW low_stock_alerts AS
SELECT
  r.id,
  r.category_id,
  c.name AS category_name,
  r.name,
  r.quantity,
  r.status,
  r.location,
  r.created_at
FROM resources r
LEFT JOIN categories c ON c.id = r.category_id
WHERE r.quantity < 20;

-- =====================================================================
--  SAMPLE DATA : 4 donations (2 pledged, 2 received)
--  Inserted as 'pledged', then received via UPDATE so the trigger
--  above actually moves the goods into inventory.
-- =====================================================================
INSERT INTO donations (id, donor_id, category_id, item_name, quantity, status, donated_at) VALUES
(1, 3, 1, 'Rice Sacks 25kg',           50, 'pledged', '2026-11-20 09:00:00'),
(2, 6, 2, 'Collapsible Water Jerrycan', 40, 'pledged', '2026-11-21 11:30:00'),
(3, 5, 3, 'Trauma Bandage Roll',       60, 'pledged', '2026-11-22 14:15:00'),
(4, 3, 1, 'Baby Formula Tins',          25, 'pledged', '2026-11-23 16:45:00');

-- Receive donations #1 and #2 -> fires after_donation_received
--   #1 merges into the existing 'Rice Sacks 25kg' row
--   #2 creates a brand new 'Collapsible Water Jerrycan' row
UPDATE donations SET status = 'received' WHERE id IN (1, 2);
