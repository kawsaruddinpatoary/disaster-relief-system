/* ==================================================================
   ReliefRoute - donation routes (raw MySQL via mysql2/promise)
   Mounted at: /api/donations

   Receiving a donation is a single raw UPDATE - MySQL trigger
   `after_donation_received` then moves the goods into inventory.
   ================================================================== */

const express = require('express');
const { pool } = require('../db');

const router = express.Router();

// Shared SELECT: donation row + donor name/role + readable category name
const DONATION_SELECT = `
  SELECT
    d.id,
    d.donor_id,
    d.category_id,
    d.item_name,
    d.quantity,
    d.status,
    d.donated_at,
    u.name AS donor_name,
    u.role AS donor_role,
    c.name AS category_name
  FROM donations d
  LEFT JOIN users u      ON u.id = d.donor_id
  LEFT JOIN categories c ON c.id = d.category_id
`;

// ------------------------------------------------------------------
// GET /api/donations - all donations (donors + categories joined)
// ------------------------------------------------------------------
router.get('/', async (req, res, next) => {
  try {
    const [rows] = await pool.query(`${DONATION_SELECT} ORDER BY d.donated_at DESC, d.id DESC`);
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

// ------------------------------------------------------------------
// POST /api/donations - insert a new pledge (status defaults to 'pledged')
// ------------------------------------------------------------------
router.post('/', async (req, res, next) => {
  try {
    const { donor_id, category_id, item_name, quantity } = req.body || {};

    if (!donor_id || Number.isNaN(Number(donor_id))) {
      return res.status(400).json({ message: 'Donor is required' });
    }
    if (!category_id || Number.isNaN(Number(category_id))) {
      return res.status(400).json({ message: 'Category is required' });
    }
    if (!item_name || !String(item_name).trim()) {
      return res.status(400).json({ message: 'Item name is required' });
    }
    if (String(item_name).trim().length > 100) {
      return res.status(400).json({ message: 'Item name must be 100 characters or fewer' });
    }
    if (quantity === undefined || quantity === '' || !Number.isInteger(Number(quantity)) || Number(quantity) <= 0) {
      return res.status(400).json({ message: 'Quantity must be a positive integer' });
    }

    const [result] = await pool.execute(
      `INSERT INTO donations (donor_id, category_id, item_name, quantity)
       VALUES (?, ?, ?, ?)`,
      [Number(donor_id), Number(category_id), String(item_name).trim(), Number(quantity)]
    );

    const [rows] = await pool.execute(`${DONATION_SELECT} WHERE d.id = ? LIMIT 1`, [result.insertId]);
    return res.status(201).json({ message: 'Donation pledged', donation: rows[0] });
  } catch (err) {
    if (err.code === 'ER_NO_REFERENCED_ROW_2') {
      return res.status(400).json({ message: 'Selected donor or category does not exist' });
    }
    return next(err);
  }
});

// ------------------------------------------------------------------
// PUT /api/donations/:id/receive - pledged -> received.
// The UPDATE fires trigger after_donation_received, which inserts or
// tops up the matching row in `resources` with status 'available'.
// ------------------------------------------------------------------
router.put('/:id/receive', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ message: 'Invalid donation id' });
    }

    const [existing] = await pool.execute(`${DONATION_SELECT} WHERE d.id = ? LIMIT 1`, [id]);
    if (existing.length === 0) {
      return res.status(404).json({ message: 'Donation not found' });
    }
    if (existing[0].status === 'received') {
      return res.status(409).json({ message: 'Donation has already been received' });
    }

    const [result] = await pool.execute(
      `UPDATE donations
          SET status = 'received'
        WHERE id = ?
          AND status = 'pledged'`,
      [id]
    );
    if (result.affectedRows === 0) {
      return res.status(409).json({ message: 'Donation is no longer pledged' });
    }

    const [updated] = await pool.execute(`${DONATION_SELECT} WHERE d.id = ? LIMIT 1`, [id]);
    return res.json({ message: 'Donation received - inventory updated by trigger', donation: updated[0] });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
