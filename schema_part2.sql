-- =====================================================================
--  Disaster Relief & Emergency Resource Routing System
--  Schema Part 2 : relief_requests, resource_dispatches
--  Raw MySQL (no ORM) - MySQL 8.x compatible
--  Run AFTER schema_part1.sql (needs users / categories / resources)
-- =====================================================================

CREATE DATABASE IF NOT EXISTS disaster_relief
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE disaster_relief;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS resource_dispatches;
DROP TABLE IF EXISTS relief_requests;
SET FOREIGN_KEY_CHECKS = 1;

-- ---------------------------------------------------------------------
-- relief_requests : a beneficiary/volunteer asks for help in a location
-- ---------------------------------------------------------------------
CREATE TABLE relief_requests (
  id                  INT AUTO_INCREMENT PRIMARY KEY,
  requested_by_user_id INT          NOT NULL,
  category_id         INT           NOT NULL,
  location            VARCHAR(150)  NOT NULL,
  status              ENUM('pending','approved','dispatched','fulfilled') NOT NULL DEFAULT 'pending',
  priority            ENUM('low','medium','high') NOT NULL DEFAULT 'medium',
  created_at          TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_relief_requests_user
    FOREIGN KEY (requested_by_user_id) REFERENCES users (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_relief_requests_category
    FOREIGN KEY (category_id) REFERENCES categories (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- resource_dispatches : a resource physically sent against a request
-- ---------------------------------------------------------------------
CREATE TABLE resource_dispatches (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  request_id    INT NOT NULL,
  resource_id   INT NOT NULL,
  volunteer_id  INT NOT NULL,
  dispatch_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_dispatches_request
    FOREIGN KEY (request_id) REFERENCES relief_requests (id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_dispatches_resource
    FOREIGN KEY (resource_id) REFERENCES resources (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_dispatches_volunteer
    FOREIGN KEY (volunteer_id) REFERENCES users (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================================
--  SAMPLE DATA
-- =====================================================================

-- 30 relief requests across pending, approved, dispatched, and fulfilled states
INSERT INTO relief_requests
  (id, requested_by_user_id, category_id, location, status, priority, created_at) VALUES
(1, 2, 1, 'Charpia Village, Sylhet',        'pending',    'high',   '2026-11-01 08:15:00'),
(2, 3, 2, 'Kurigram Flood Shelter',         'dispatched', 'high',   '2026-11-02 10:40:00'),
(3, 1, 3, 'Barguna Cyclone Response Zone',  'dispatched', 'medium', '2026-11-03 14:05:00'),
(4, 2, 2, 'Noakhali Coastal Belt',          'approved',   'low',    '2026-11-04 09:20:00'),
(5, 4, 1, 'Jamalpur Riverside Shelter',     'pending',    'low',    '2026-11-05 08:10:00'),
(6, 7, 2, 'Sunamganj Flood Camp',           'approved',   'medium', '2026-11-06 09:25:00'),
(7, 7, 3, 'Bhola Island Clinic',            'dispatched', 'high',   '2026-11-07 10:40:00'),
(8, 9, 1, 'Gaibandha Community Center',     'fulfilled',  'medium', '2026-11-08 11:55:00'),
(9, 9, 2, 'Feni School Shelter',            'pending',    'high',   '2026-11-09 13:10:00'),
(10, 11, 2, 'Patuakhali Cyclone Shelter',   'dispatched', 'high',   '2026-11-10 14:25:00'),
(11, 11, 3, 'Lalmonirhat Health Post',      'approved',   'low',    '2026-11-11 08:35:00'),
(12, 13, 3, 'Shariatpur Field Clinic',      'fulfilled',  'medium', '2026-11-12 09:50:00'),
(13, 13, 1, 'Kurigram North Shelter',       'dispatched', 'high',   '2026-11-13 11:05:00'),
(14, 15, 2, 'Chandpur Riverside Camp',      'pending',    'medium', '2026-11-14 12:20:00'),
(15, 15, 3, 'Satkhira Medical Point',       'approved',   'high',   '2026-11-15 13:35:00'),
(16, 2, 2, 'Hatiya Island Relief Center',   'dispatched', 'medium', '2026-11-16 14:50:00'),
(17, 4, 1, 'Brahmanbaria Relief Camp',      'fulfilled',  'low',    '2026-11-17 08:05:00'),
(18, 7, 3, 'Cox\'s Bazar Coastal Clinic',   'dispatched', 'high',   '2026-11-18 09:20:00'),
(19, 7, 1, 'Moulvibazar Food Point',        'pending',    'low',    '2026-11-19 10:35:00'),
(20, 9, 2, 'Lakshmipur Water Station',      'dispatched', 'medium', '2026-11-20 11:50:00'),
(21, 9, 3, 'Rangpur District Clinic',       'approved',   'high',   '2026-11-21 13:05:00'),
(22, 11, 1, 'Netrakona Village Shelter',    'fulfilled',  'medium', '2026-11-22 14:20:00'),
(23, 11, 2, 'Bagerhat Coastal Camp',        'dispatched', 'high',   '2026-11-23 08:30:00'),
(24, 13, 3, 'Pirojpur Health Center',       'pending',    'low',    '2026-11-24 09:45:00'),
(25, 13, 1, 'Kurigram East Shelter',        'dispatched', 'medium', '2026-11-25 11:00:00'),
(26, 15, 2, 'Sandwip Emergency Camp',       'approved',   'low',    '2026-11-26 12:15:00'),
(27, 15, 3, 'Barguna Mobile Clinic',        'dispatched', 'high',   '2026-11-27 13:30:00'),
(28, 2, 2, 'Tungipara Community Shelter',   'fulfilled',  'medium', '2026-11-28 14:45:00'),
(29, 4, 1, 'Kishoreganj Relief Point',      'pending',    'high',   '2026-11-29 08:20:00'),
(30, 7, 3, 'Teknaf Health Post',            'dispatched', 'high',   '2026-11-30 09:35:00');

-- 17 dispatches; every dispatched or fulfilled request has a dispatch record
INSERT INTO resource_dispatches
  (id, request_id, resource_id, volunteer_id, dispatch_date) VALUES
(1, 2, 1, 2, '2026-11-02 16:30:00'),
(2, 3, 5, 2, '2026-11-03 18:10:00'),
(3, 7, 6, 4, '2026-11-07 15:10:00'),
(4, 8, 7, 7, '2026-11-08 16:20:00'),
(5, 10, 8, 9, '2026-11-10 17:30:00'),
(6, 12, 9, 11, '2026-11-12 14:40:00'),
(7, 13, 10, 13, '2026-11-13 15:50:00'),
(8, 16, 11, 15, '2026-11-16 17:00:00'),
(9, 17, 12, 4, '2026-11-17 13:15:00'),
(10, 18, 13, 7, '2026-11-18 14:25:00'),
(11, 20, 14, 9, '2026-11-20 15:35:00'),
(12, 22, 15, 11, '2026-11-22 16:45:00'),
(13, 23, 16, 13, '2026-11-23 17:55:00'),
(14, 25, 17, 15, '2026-11-25 14:05:00'),
(15, 27, 18, 4, '2026-11-27 15:15:00'),
(16, 28, 19, 7, '2026-11-28 16:25:00'),
(17, 30, 20, 9, '2026-11-30 17:35:00');

-- Keep inventory statuses consistent with the dispatches above
UPDATE resources SET status = 'dispatched' WHERE id IN (1, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20);
