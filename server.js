require('dotenv').config();

const path = require('path');
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');

const { pool, testConnection } = require('./db');
const { issueToken } = require('./auth');
const { requestsRouter, dashboardRouter } = require('./routes/requests');
const dispatchesRouter = require('./routes/dispatches');
const donationsRouter = require('./routes/donations');
const routingRouter = require('./routes/routing');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROLES = ['volunteer', 'donor'];
const RESOURCE_STATUSES = ['available', 'reserved', 'dispatched'];
const SCRYPT = { N: 16384, r: 8, p: 1 };

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ------------------------------------------------------------------
// Password helpers (Node crypto - scrypt, no extra dependency)
// ------------------------------------------------------------------
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64, SCRYPT).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 64, SCRYPT);
  const expected = Buffer.from(hash, 'hex');
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
}

function publicUser(row) {
  return { id: row.id, name: row.name, email: row.email, role: row.role };
}

// ==================================================================
// AUTH
// ==================================================================
app.post('/api/auth/register', async (req, res, next) => {
  try {
    const { name, email, password, role } = req.body || {};

    if (!name || !String(name).trim()) return res.status(400).json({ message: 'Name is required' });
    if (!email || !EMAIL_REGEX.test(String(email))) return res.status(400).json({ message: 'A valid email is required' });
    if (!password || String(password).length < 6) return res.status(400).json({ message: 'Password must be at least 6 characters' });
    if (!role || !ROLES.includes(role)) return res.status(400).json({ message: `Role must be one of: ${ROLES.join(', ')}` });

    const [result] = await pool.execute(
      'INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)',
      [String(name).trim(), String(email).trim().toLowerCase(), hashPassword(String(password)), role]
    );

    return res.status(201).json({
      message: 'Account created successfully',
      user: { id: result.insertId, name: String(name).trim(), email: String(email).trim().toLowerCase(), role },
      token: issueToken(result.insertId),
    });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'An account with this email already exists' });
    }
    return next(err);
  }
});

app.post('/api/auth/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) return res.status(400).json({ message: 'Email and password are required' });

    const [rows] = await pool.execute(
      'SELECT id, name, email, password, role FROM users WHERE email = ? LIMIT 1',
      [String(email).trim().toLowerCase()]
    );

    if (rows.length === 0 || !verifyPassword(String(password), rows[0].password)) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    return res.json({
      message: 'Login successful',
      user: publicUser(rows[0]),
      token: issueToken(rows[0].id),
    });
  } catch (err) {
    return next(err);
  }
});

// ==================================================================
// CATEGORIES (populates the "add resource" dropdown)
// ==================================================================
app.get('/api/categories', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, name, description FROM categories ORDER BY id ASC'
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

// ==================================================================
// RESOURCES
// ==================================================================
const RESOURCE_SELECT = `
  SELECT
    r.id,
    r.category_id,
    r.name,
    r.quantity,
    r.status,
    r.location,
    r.created_at,
    c.name AS category_name
  FROM resources r
  LEFT JOIN categories c ON c.id = r.category_id
`;

app.get('/api/resources', async (req, res, next) => {
  try {
    const [rows] = await pool.query(`${RESOURCE_SELECT} ORDER BY r.id DESC`);
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

// ------------------------------------------------------------------
// GET /api/resources/low-stock - MySQL VIEW (quantity < 20)
// Registered before any /api/resources/:id route.
// ------------------------------------------------------------------
app.get('/api/resources/low-stock', async (req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT * FROM low_stock_alerts ORDER BY quantity ASC');
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

// ------------------------------------------------------------------
// DELETE /api/resources/:id - remove one inventory row
// ------------------------------------------------------------------
app.delete('/api/resources/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ message: 'Invalid resource id' });
    }

    const [result] = await pool.execute('DELETE FROM resources WHERE id = ?', [id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Resource not found' });
    }
    return res.json({ message: 'Resource deleted', id });
  } catch (err) {
    if (err.code === 'ER_ROW_IS_REFERENCED_2') {
      return res.status(409).json({
        message: 'Cannot delete: this resource is linked to an existing dispatch',
      });
    }
    return next(err);
  }
});

app.post('/api/resources', async (req, res, next) => {
  try {
    const { category_id, name, quantity, status, location } = req.body || {};

    if (!category_id || Number.isNaN(Number(category_id))) {
      return res.status(400).json({ message: 'Category is required' });
    }
    if (!name || !String(name).trim()) return res.status(400).json({ message: 'Resource name is required' });
    if (quantity === undefined || quantity === '' || Number(quantity) < 0 || !Number.isInteger(Number(quantity))) {
      return res.status(400).json({ message: 'Quantity must be a non-negative integer' });
    }
    const finalStatus = status || 'available';
    if (!RESOURCE_STATUSES.includes(finalStatus)) {
      return res.status(400).json({ message: `Status must be one of: ${RESOURCE_STATUSES.join(', ')}` });
    }
    if (!location || !String(location).trim()) return res.status(400).json({ message: 'Location is required' });

    const [result] = await pool.execute(
      'INSERT INTO resources (category_id, name, quantity, status, location) VALUES (?, ?, ?, ?, ?)',
      [Number(category_id), String(name).trim(), Number(quantity), finalStatus, String(location).trim()]
    );

    const [rows] = await pool.execute(`${RESOURCE_SELECT} WHERE r.id = ? LIMIT 1`, [result.insertId]);
    return res.status(201).json({ message: 'Resource added', resource: rows[0] });
  } catch (err) {
    if (err.code === 'ER_NO_REFERENCED_ROW_2') {
      return res.status(400).json({ message: 'Selected category does not exist' });
    }
    return next(err);
  }
});

// ==================================================================
// USERS (lightweight list for request dropdowns - passwords excluded)
// ==================================================================
app.get('/api/users', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, name, email, role FROM users ORDER BY name ASC'
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

// ==================================================================
// RELIEF REQUESTS & RESOURCE DISPATCHES (Day 1)
// ==================================================================
app.use('/api/requests', requestsRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/dispatches', dispatchesRouter);
app.use('/api/donations', donationsRouter);
app.use('/api/routing', routingRouter);

// ==================================================================
// Errors / 404
// ==================================================================
app.use('/api', (req, res) => {
  res.status(404).json({ message: 'API endpoint not found' });
});

app.use((err, req, res, next) => {
  console.error('[error]', err);
  res.status(500).json({ message: 'Internal server error' });
});

app.listen(PORT, async () => {
  console.log(`Disaster Relief API running on http://localhost:${PORT}`);
  try {
    await testConnection();
  } catch (err) {
    console.error('[db] connection failed ->', err.message);
    console.error('[db] check your .env (DB_HOST / DB_USER / DB_PASSWORD / DB_NAME)');
  }
});
