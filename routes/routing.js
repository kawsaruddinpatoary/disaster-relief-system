/* ==================================================================
   ReliefRoute - emergency routing engine (raw MySQL, ACID transactions)
   Mounted at: /api/routing
   ================================================================== */

const express = require('express');
const { pool } = require('../db');

const router = express.Router();

// ------------------------------------------------------------------
// POST /api/routing/dispatch
//   ACID transaction for emergency resource routing:
//   Step A: Lock resource row (FOR UPDATE), check stock >= dispatch_qty
//   Step B: Deduct dispatch_qty (status -> 'dispatched' if hits 0)
//   Step C: Insert into resource_dispatches
//   Step D: Update relief_requests status to 'dispatched'
//   Step E: Insert audit entry into routing_logs. Commit.
// ------------------------------------------------------------------
router.post('/dispatch', async (req, res, next) => {
  const { request_id, resource_id, volunteer_id, dispatch_qty } = req.body || {};

  if (!request_id || Number.isNaN(Number(request_id))) {
    return res.status(400).json({ message: 'Request id is required' });
  }
  if (!resource_id || Number.isNaN(Number(resource_id))) {
    return res.status(400).json({ message: 'Resource id is required' });
  }
  if (!volunteer_id || Number.isNaN(Number(volunteer_id))) {
    return res.status(400).json({ message: 'Volunteer id is required' });
  }
  if (dispatch_qty === undefined || dispatch_qty === '' || !Number.isInteger(Number(dispatch_qty)) || Number(dispatch_qty) <= 0) {
    return res.status(400).json({ message: 'dispatch_qty must be a positive integer' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Step A: Lock resource row and verify sufficient stock
    const [resources] = await conn.execute(
      'SELECT quantity, status FROM resources WHERE id = ? FOR UPDATE',
      [Number(resource_id)]
    );
    if (resources.length === 0) {
      await conn.rollback();
      return res.status(400).json({ message: 'Resource not found' });
    }
    const currentQty = Number(resources[0].quantity);
    const qty = Number(dispatch_qty);
    if (currentQty < qty) {
      await conn.rollback();
      return res.status(400).json({ message: 'Insufficient stock' });
    }

    // Step B: Deduct qty; if it hits 0, set status = 'dispatched'
    const newQty = currentQty - qty;
    const newStatus = newQty <= 0 ? 'dispatched' : 'available';
    await conn.execute(
      'UPDATE resources SET quantity = ?, status = ? WHERE id = ?',
      [newQty, newStatus, Number(resource_id)]
    );

    // Step C: Insert dispatch record
    const [result] = await conn.execute(
      `INSERT INTO resource_dispatches (request_id, resource_id, volunteer_id)
       VALUES (?, ?, ?)`,
      [Number(request_id), Number(resource_id), Number(volunteer_id)]
    );
    const dispatchId = result.insertId;

    // Step D: Mark the request as dispatched
    await conn.execute(
      `UPDATE relief_requests SET status = 'dispatched' WHERE id = ?`,
      [Number(request_id)]
    );

    // Step E: Audit log entry
    await conn.execute(
      `INSERT INTO routing_logs (dispatch_id, action_note) VALUES (?, ?)`,
      [dispatchId, `Dispatched ${qty} unit(s) of resource #${resource_id} for request #${request_id}`]
    );

    await conn.commit();

    // Return the created dispatch with joined names
    const [rows] = await conn.execute(`
      SELECT
        d.id, d.request_id, d.resource_id, d.volunteer_id, d.dispatch_date,
        rr.location      AS request_location,
        rr.priority      AS request_priority,
        r.name           AS resource_name,
        v.name           AS volunteer_name
      FROM resource_dispatches d
      LEFT JOIN relief_requests rr ON rr.id = d.request_id
      LEFT JOIN resources r        ON r.id  = d.resource_id
      LEFT JOIN users v            ON v.id  = d.volunteer_id
      WHERE d.id = ?
    `, [dispatchId]);

    return res.status(201).json({ message: 'Dispatch created', dispatch: rows[0] });
  } catch (err) {
    try { await conn.rollback(); } catch (_) { /* connection already broken - ignore */ }
    if (err.code === 'ER_NO_REFERENCED_ROW_2') {
      return res.status(400).json({ message: 'Selected request, resource or volunteer does not exist' });
    }
    return next(err);
  } finally {
    conn.release();
  }
});

// ------------------------------------------------------------------
// GET /api/routing/volunteer/:volunteerId
//   Multi-table JOIN fetching dispatches assigned to a volunteer:
//   request location, priority, item name, request status.
// ------------------------------------------------------------------
router.get('/volunteer/:volunteerId', async (req, res, next) => {
  const volunteerId = Number(req.params.volunteerId);
  if (!Number.isInteger(volunteerId) || volunteerId <= 0) {
    return res.status(400).json({ message: 'Invalid volunteer id' });
  }

  try {
    const [rows] = await pool.execute(`
      SELECT
        d.id,
        d.dispatch_date,
        rr.location      AS request_location,
        rr.priority,
        rr.status        AS request_status,
        r.name           AS resource_name,
        r.quantity       AS resource_quantity,
        r.location       AS resource_location
      FROM resource_dispatches d
      LEFT JOIN relief_requests rr ON rr.id = d.request_id
      LEFT JOIN resources r        ON r.id  = d.resource_id
      WHERE d.volunteer_id = ?
      ORDER BY d.dispatch_date DESC, d.id DESC
    `, [volunteerId]);
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

// ------------------------------------------------------------------
// PUT /api/routing/fulfill/:dispatchId
//   Transaction: set the linked relief_requests status to 'fulfilled'
//   and insert a completion log into routing_logs.
// ------------------------------------------------------------------
router.put('/fulfill/:dispatchId', async (req, res, next) => {
  const dispatchId = Number(req.params.dispatchId);
  if (!Number.isInteger(dispatchId) || dispatchId <= 0) {
    return res.status(400).json({ message: 'Invalid dispatch id' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Find the dispatch's linked request_id
    const [dispatches] = await conn.execute(
      'SELECT request_id FROM resource_dispatches WHERE id = ?',
      [dispatchId]
    );
    if (dispatches.length === 0) {
      await conn.rollback();
      return res.status(404).json({ message: 'Dispatch not found' });
    }
    const requestId = dispatches[0].request_id;

    // Update the linked request to 'fulfilled'
    await conn.execute(
      `UPDATE relief_requests SET status = 'fulfilled' WHERE id = ?`,
      [requestId]
    );

    // Insert completion audit log
    await conn.execute(
      `INSERT INTO routing_logs (dispatch_id, action_note) VALUES (?, ?)`,
      [dispatchId, `Delivery completed - request #${requestId} marked fulfilled`]
    );

    await conn.commit();
    return res.json({ message: 'Request fulfilled', dispatchId, requestId });
  } catch (err) {
    try { await conn.rollback(); } catch (_) { /* connection already broken - ignore */ }
    return next(err);
  } finally {
    conn.release();
  }
});

// ------------------------------------------------------------------
// GET /api/routing/reports
//   Calls GetCategorySummary() stored procedure + recent routing_logs.
// ------------------------------------------------------------------
router.get('/reports', async (req, res, next) => {
  try {
    // Call stored procedure for category supply vs demand
    const [callResult] = await pool.query('CALL GetCategorySummary()');
    // mysql2 may wrap CALL results in an extra array; unwrap safely
    const categorySummary = Array.isArray(callResult[0]) ? callResult[0] : callResult;

    // Recent routing audit logs
    const [logs] = await pool.query(`
      SELECT rl.id, rl.dispatch_id, rl.action_note, rl.logged_at
      FROM routing_logs rl
      ORDER BY rl.logged_at DESC, rl.id DESC
      LIMIT 20
    `);

    return res.json({
      category_summary: categorySummary,
      recent_logs: logs,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
