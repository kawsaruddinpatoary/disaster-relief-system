-- =====================================================================
--  Disaster Relief & Emergency Resource Routing System
--  Schema Part 3 (Member A) : donations, trigger, low-stock view
--  Raw MySQL (no ORM) - MySQL 8.x/9.x compatible
--  Run AFTER schema_part1.sql (needs users / categories / resources)
--
--  NOTE: this file drops and recreates `donations`. The twelve sample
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
--  SAMPLE DATA : 24 donations (12 pledged, 12 received)
--  Inserted as 'pledged', then received via UPDATE so the trigger
--  above actually moves the goods into inventory.
-- =====================================================================
INSERT INTO donations (id, donor_id, category_id, item_name, quantity, status, donated_at) VALUES
(1, 3, 1, 'Rice Sacks 25kg',           50, 'pledged', '2026-11-20 09:00:00'),
(2, 6, 2, 'Collapsible Water Jerrycan', 40, 'pledged', '2026-11-21 11:30:00'),
(3, 5, 3, 'Trauma Bandage Roll',       60, 'pledged', '2026-11-22 14:15:00'),
(4, 3, 1, 'Baby Formula Tins',          25, 'pledged', '2026-11-23 16:45:00'),
(5, 5, 1, 'Lentil Bags 10kg',           30, 'pledged', '2026-11-24 08:20:00'),
(6, 6, 2, 'Water Purification Tablets', 50, 'pledged', '2026-11-24 09:35:00'),
(7, 8, 3, 'Oral Rehydration Salts',     40, 'pledged', '2026-11-24 10:50:00'),
(8, 10, 1, 'Flattened Rice Packs',      60, 'pledged', '2026-11-24 12:05:00'),
(9, 12, 2, 'Water Jerrycans 20L',       25, 'pledged', '2026-11-24 13:20:00'),
(10, 14, 3, 'Trauma Bandage Rolls',     35, 'pledged', '2026-11-24 14:35:00'),
(11, 3, 1, 'Baby Food Packages',        20, 'pledged', '2026-11-24 15:50:00'),
(12, 5, 2, 'Reusable Water Bottles 2L', 80, 'pledged', '2026-11-25 08:15:00'),
(13, 6, 3, 'Protective Gloves Box',     25, 'pledged', '2026-11-25 09:30:00'),
(14, 8, 1, 'Dry Food Boxes',            45, 'pledged', '2026-11-25 10:45:00'),
(15, 10, 2, 'Emergency Water Filters',  18, 'pledged', '2026-11-25 12:00:00'),
(16, 12, 3, 'Insect Repellent Bottles', 32, 'pledged', '2026-11-25 13:15:00'),
(17, 14, 1, 'Cooking Oil Cans 5L',      24, 'pledged', '2026-11-25 14:30:00'),
(18, 3, 2, 'Water Storage Containers',  40, 'pledged', '2026-11-25 15:45:00'),
(19, 5, 3, 'Antiseptic Wipes Packs',    55, 'pledged', '2026-11-26 08:10:00'),
(20, 6, 1, 'High Energy Biscuits',      65, 'pledged', '2026-11-26 09:25:00'),
(21, 8, 2, 'Gravity Water Filters',     14, 'pledged', '2026-11-26 10:40:00'),
(22, 10, 3, 'Infant Care Kits',         28, 'pledged', '2026-11-26 11:55:00'),
(23, 12, 1, 'Fortified Cereal Packs',   36, 'pledged', '2026-11-26 13:10:00'),
(24, 14, 2, 'Solar Water Disinfection Kits', 16, 'pledged', '2026-11-26 14:25:00');

-- Receive donations #1, #2, and #5 through #14 -> fires after_donation_received
--   #1 merges into the existing 'Rice Sacks 25kg' row
--   #2 creates a brand new 'Collapsible Water Jerrycan' row
UPDATE donations SET status = 'received' WHERE id IN (1, 2, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14);
