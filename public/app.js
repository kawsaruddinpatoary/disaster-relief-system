/* ==================================================================
   ReliefRoute - frontend logic (vanilla JS, fetch API)
   ================================================================== */

const API = '';

const USER_KEY = 'reliefroute_user';

// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------
function formData(form) {
  return Object.fromEntries(new FormData(form).entries());
}

function showAlert(el, message, type = 'error') {
  if (!el) return;
  el.hidden = false;
  el.className = `alert alert-${type}`;
  el.textContent = message;
}

function hideAlert(el) {
  if (!el) return;
  el.hidden = true;
  el.textContent = '';
}

async function api(path, options = {}) {
  const session = getSession();
  const res = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(session?.token ? { Authorization: `Bearer ${session.token}` } : {}),
      ...(options.headers || {}),
    },
  });

  let data = null;
  try {
    data = await res.json();
  } catch (_) {
    data = { message: 'Unexpected server response' };
  }

  if (!res.ok) {
    const err = new Error(data.message || 'Request failed');
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatDate(value) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value ?? '') : d.toLocaleString();
}

// ------------------------------------------------------------------
// Session (localStorage holds { id, name, role, email })
// ------------------------------------------------------------------
function getSession() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY));
  } catch (_) {
    return null;
  }
}

function setSession(user, token) {
  localStorage.setItem(
    USER_KEY,
    JSON.stringify({ id: user.id, name: user.name, role: user.role, email: user.email, token })
  );
}

function clearSession() {
  localStorage.removeItem(USER_KEY);
}

function roleTag(role) {
  return `<span class="role-tag role-${escapeHtml(role)}">${escapeHtml(role)}</span>`;
}

// ------------------------------------------------------------------
// Navbar: role-based link visibility + logged-in user chip
//   data-roles="admin,volunteer" -> only those signed-in roles
//   data-roles="guest"           -> only when signed out
//   no data-roles                -> everybody
// ------------------------------------------------------------------
function parseRoles(el) {
  return String(el.dataset.roles || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function renderNav() {
  const user = getSession();
  const role = user ? user.role : null;

  document.querySelectorAll('.nav-links a[data-roles]').forEach((link) => {
    const roles = parseRoles(link);
    link.hidden = roles.includes('guest')
      ? Boolean(user)
      : !(user && roles.includes(role));
  });

  const loginLink = document.getElementById('login-link');
  if (loginLink) loginLink.hidden = Boolean(user);

  const navUser = document.getElementById('nav-user');
  if (navUser) navUser.hidden = !user;

  if (user) {
    const nameEl = document.getElementById('user-name');
    const avatarEl = document.getElementById('user-avatar');
    const roleEl = document.getElementById('user-role');
    if (nameEl) nameEl.textContent = user.name;
    if (avatarEl) avatarEl.textContent = (user.name || '?').charAt(0).toUpperCase();
    if (roleEl) {
      roleEl.textContent = user.role;
      roleEl.className = `role-tag role-${user.role}`;
    }
  }
}

// ------------------------------------------------------------------
// Generic <select> filler (raw API fetch -> options)
// ------------------------------------------------------------------
async function fillSelect(selectId, path, labelFn) {
  const select = document.getElementById(selectId);
  if (!select) return;
  try {
    const rows = await api(path);
    select.innerHTML = rows.length
      ? rows
          .map(
            (row) =>
              `<option value="${escapeHtml(row.id)}">${escapeHtml(labelFn(row))}</option>`
          )
          .join('')
      : '<option value="">No options found</option>';
  } catch (err) {
    select.innerHTML = '<option value="">Failed to load</option>';
    console.error(err);
  }
}

// ------------------------------------------------------------------
// Auth page: register + login
// ------------------------------------------------------------------
function initAuthPage() {
  const loginForm = document.getElementById('login-form');
  const registerForm = document.getElementById('register-form');
  if (!loginForm || !registerForm) return;

  const loginAlert = document.getElementById('login-alert');
  const registerAlert = document.getElementById('register-alert');

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAlert(loginAlert);
    try {
      const data = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(formData(loginForm)),
      });
      setSession(data.user, data.token);
      showAlert(loginAlert, 'Login successful, redirecting…', 'success');
      window.location.href = 'resources.html';
    } catch (err) {
      showAlert(loginAlert, err.message);
    }
  });

  registerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAlert(registerAlert);
    try {
      const data = await api('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(formData(registerForm)),
      });
      setSession(data.user, data.token);
      showAlert(registerAlert, 'Account created, redirecting…', 'success');
      window.location.href = 'resources.html';
    } catch (err) {
      showAlert(registerAlert, err.message);
    }
  });
}

// ------------------------------------------------------------------
// Inventory page: low-stock banner, add, list, delete
// ------------------------------------------------------------------
function statusBadge(status) {
  return `<span class="badge badge-${escapeHtml(status)}">${escapeHtml(status)}</span>`;
}

function renderResources(rows) {
  const body = document.getElementById('resources-body');
  if (!body) return;

  if (!rows.length) {
    body.innerHTML = '<tr><td colspan="7" class="empty">No resources yet — add the first one above.</td></tr>';
  } else {
    body.innerHTML = rows
      .map(
        (r) => `
      <tr>
        <td class="mono">${escapeHtml(r.id)}</td>
        <td>${escapeHtml(r.category_name || 'Uncategorised')}</td>
        <td class="strong">${escapeHtml(r.name)}</td>
        <td class="num">${escapeHtml(r.quantity)}</td>
        <td>${statusBadge(r.status)}</td>
        <td>${escapeHtml(r.location)}</td>
        <td class="num actions">
          <button type="button" class="btn btn-sm btn-danger-soft" data-action="delete" data-id="${escapeHtml(r.id)}">Delete</button>
        </td>
      </tr>`
      )
      .join('');
  }

  const totalUnits = rows.reduce((sum, r) => sum + Number(r.quantity || 0), 0);
  const available = rows.filter((r) => r.status === 'available').length;
  const statTotal = document.getElementById('stat-total');
  const statAvailable = document.getElementById('stat-available');
  const statUnits = document.getElementById('stat-units');
  if (statTotal) statTotal.textContent = rows.length;
  if (statAvailable) statAvailable.textContent = available;
  if (statUnits) statUnits.textContent = totalUnits;
}

async function loadResources() {
  const body = document.getElementById('resources-body');
  try {
    const rows = await api('/api/resources');
    renderResources(rows);
  } catch (err) {
    if (body) body.innerHTML = `<tr><td colspan="7" class="empty">${escapeHtml(err.message)}</td></tr>`;
  }
}

async function loadLowStock() {
  const banner = document.getElementById('low-stock-banner');
  const list = document.getElementById('low-stock-list');
  if (!banner || !list) return;
  try {
    const rows = await api('/api/resources/low-stock');
    if (!rows.length) {
      banner.hidden = true;
      list.innerHTML = '';
      return;
    }
    list.innerHTML = rows
      .map(
        (r) =>
          `<li><strong>${escapeHtml(r.name)}</strong> — ${escapeHtml(r.quantity)} left ` +
          `<span class="banner-sub">(${escapeHtml(r.category_name || 'Uncategorised')}, ${escapeHtml(r.location)})</span></li>`
      )
      .join('');
    banner.hidden = false;
  } catch (err) {
    banner.hidden = true;
    console.error(err);
  }
}

function initInventoryPage() {
  const form = document.getElementById('resource-form');
  if (!form) return;

  const alertBox = document.getElementById('resource-alert');

  fillSelect('category-select', '/api/categories', (c) => c.name);
  loadResources();
  loadLowStock();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAlert(alertBox);
    try {
      const payload = formData(form);
      payload.quantity = Number(payload.quantity);
      payload.category_id = Number(payload.category_id);

      await api('/api/resources', { method: 'POST', body: JSON.stringify(payload) });
      showAlert(alertBox, 'Resource added to inventory.', 'success');
      form.reset();
      form.querySelector('[name="quantity"]').value = 1;
      await Promise.all([loadResources(), loadLowStock()]);
    } catch (err) {
      showAlert(alertBox, err.message);
    }
  });

  // Delete buttons via event delegation
  document.getElementById('resources-body')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action="delete"]');
    if (!btn) return;
    const id = btn.dataset.id;
    if (!window.confirm(`Delete resource #${id}? This cannot be undone.`)) return;
    try {
      await api(`/api/resources/${id}`, { method: 'DELETE' });
      showAlert(alertBox, `Resource #${id} deleted.`, 'success');
      await Promise.all([loadResources(), loadLowStock()]);
    } catch (err) {
      showAlert(alertBox, err.message);
    }
  });

  document.getElementById('refresh-btn')?.addEventListener('click', () =>
    Promise.all([loadResources(), loadLowStock()])
  );
}

// ------------------------------------------------------------------
// Requests page: submit form + list + approve actions
// ------------------------------------------------------------------
function requestBadge(status) {
  return `<span class="badge badge-${escapeHtml(status)}">${escapeHtml(status)}</span>`;
}

function renderRequests(rows) {
  const body = document.getElementById('requests-body');
  if (!body) return;
  const isAdmin = getSession()?.role === 'admin';

  if (!rows.length) {
    body.innerHTML = '<tr><td colspan="9" class="empty">No relief requests yet.</td></tr>';
  } else {
    body.innerHTML = rows
      .map(
        (r) => `
      <tr>
        <td class="num mono">${escapeHtml(r.id)}</td>
        <td>${escapeHtml(r.user_name || '—')}</td>
        <td class="num">${escapeHtml(r.user_role || '—')}</td>
        <td>${escapeHtml(r.category_name || 'Uncategorised')}</td>
        <td>${escapeHtml(r.location)}</td>
        <td class="num">${requestBadge(r.status)}</td>
        <td class="num">${escapeHtml(r.priority)}</td>
        <td>${escapeHtml(r.created_at)}</td>
        <td class="num actions">
          ${r.status === 'pending'
            ? isAdmin
              ? `<button type="button" class="btn btn-sm btn-outline" data-action="approve" data-id="${escapeHtml(r.id)}">Approve</button>`
              : '<span class="muted">Awaiting admin</span>'
            : `<span class="badge badge-${escapeHtml(r.status)}">${escapeHtml(r.status)}</span>`}
        </td>
      </tr>`
      )
      .join('');
  }
}

async function loadRequests(params = {}) {
  const body = document.getElementById('requests-body');
  if (!body) return;
  const qs = new URLSearchParams(params).toString();
  const path = qs ? `/api/requests/search?${qs}` : '/api/requests/search';
  try {
    const rows = await api(path);
    renderRequests(rows);
  } catch (err) {
    if (body) body.innerHTML = `<tr><td colspan="9" class="empty">${escapeHtml(err.message)}</td></tr>`;
  }
}

function initRequestsPage() {
  const form = document.getElementById('request-form');
  if (!form) return;

  const alertBox = document.getElementById('request-alert');

  fillSelect('request-user', '/api/users', (u) => `${u.name} (${u.role})`);
  fillSelect('request-category', '/api/categories', (c) => c.name);

  // Filter dropdowns
  const filterPriority = document.getElementById('filter-priority');
  const filterStatus = document.getElementById('filter-status');
  const applyFiltersBtn = document.getElementById('apply-filters-btn');
  const clearFiltersBtn = document.getElementById('clear-filters-btn');

  async function applyFilters() {
    const params = {};
    if (filterPriority && filterPriority.value) params.priority = filterPriority.value;
    if (filterStatus && filterStatus.value) params.status = filterStatus.value;
    await loadRequests(params);
  }

  loadRequests();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAlert(alertBox);
    try {
      const payload = {
        requested_by_user_id: Number(form.elements.user_id.value),
        category_id: Number(form.elements.category_id.value),
        location: String(form.elements.location.value).trim(),
        priority: String(form.elements.priority.value),
      };
      await api('/api/requests', { method: 'POST', body: JSON.stringify(payload) });
      showAlert(alertBox, 'Relief request submitted — awaiting approval.', 'success');
      form.reset();
      await loadRequests();
    } catch (err) {
      showAlert(alertBox, err.message);
    }
  });

  // Approve buttons via event delegation
  document.getElementById('requests-body')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action="approve"]');
    if (!btn) return;
    const id = btn.dataset.id;
    try {
      await api(`/api/requests/${id}/approve`, { method: 'PUT' });
      await loadRequests();
    } catch (err) {
      showAlert(alertBox, err.message);
    }
  });

  document.getElementById('refresh-requests-btn')?.addEventListener('click', () => loadRequests());

  if (applyFiltersBtn) applyFiltersBtn.addEventListener('click', applyFilters);
  if (clearFiltersBtn) {
    clearFiltersBtn.addEventListener('click', () => {
      if (filterPriority) filterPriority.value = '';
      if (filterStatus) filterStatus.value = '';
      loadRequests();
    });
  }
}

// ------------------------------------------------------------------
// Dashboard page: aggregate metric cards
// ------------------------------------------------------------------
async function loadDashboardStats() {
  const statTotal = document.getElementById('stat-total-requests');
  const statInventory = document.getElementById('stat-inventory');
  const statDispatches = document.getElementById('stat-dispatches');
  const updated = document.getElementById('dashboard-updated');
  if (!statTotal) return;

  try {
    const stats = await api('/api/dashboard/stats');
    statTotal.textContent = Number(stats.total_requests || 0);
    statInventory.textContent = Number(stats.total_resources || 0);
    statDispatches.textContent = Number(stats.total_dispatched || 0);
    if (updated) updated.textContent = `Last refreshed: ${new Date().toLocaleTimeString()}`;
  } catch (err) {
    if (updated) updated.textContent = `Failed to load stats: ${escapeHtml(err.message)}`;
    console.error(err);
  }
}

function initDashboardPage() {
  if (!document.getElementById('stat-total-requests')) return;

  loadDashboardStats();
  loadCategorySummary();
  loadRoutingLogs();
  document.getElementById('refresh-dashboard-btn')?.addEventListener('click', () =>
    Promise.all([loadDashboardStats(), loadCategorySummary(), loadRoutingLogs()])
  );
}

// ------------------------------------------------------------------
// Dashboard: Category Supply vs Demand report (from GetCategorySummary)
// ------------------------------------------------------------------
async function loadCategorySummary() {
  const body = document.getElementById('category-summary-body');
  if (!body) return;
  try {
    const data = await api('/api/routing/reports');
    const rows = data.category_summary || [];
    if (!rows.length) {
      body.innerHTML = '<tr><td colspan="4" class="empty">No category data available.</td></tr>';
    } else {
      body.innerHTML = rows
        .map(
          (c) => `
        <tr>
          <td>${escapeHtml(c.category_name)}</td>
          <td class="num">${escapeHtml(c.total_available_quantity)}</td>
          <td class="num">${escapeHtml(c.total_pending_quantity)}</td>
          <td class="num">${escapeHtml(c.total_available_quantity - c.total_pending_quantity)}</td>
        </tr>`
        )
        .join('');
    }
  } catch (err) {
    body.innerHTML = `<tr><td colspan="4" class="empty">${escapeHtml(err.message)}</td></tr>`;
  }
}

// ------------------------------------------------------------------
// Dashboard: Live Routing Audit Logs feed
// ------------------------------------------------------------------
async function loadRoutingLogs() {
  const body = document.getElementById('routing-logs-body');
  if (!body) return;
  try {
    const data = await api('/api/routing/reports');
    const logs = data.recent_logs || [];
    if (!logs.length) {
      body.innerHTML = '<tr><td colspan="3" class="empty">No routing activity yet.</td></tr>';
    } else {
      body.innerHTML = logs
        .map(
          (l) => `
        <tr>
          <td class="mono">#${escapeHtml(l.dispatch_id || '—')}</td>
          <td>${escapeHtml(l.action_note)}</td>
          <td class="num">${formatDate(l.logged_at)}</td>
        </tr>`
        )
        .join('');
    }
  } catch (err) {
    body.innerHTML = `<tr><td colspan="3" class="empty">${escapeHtml(err.message)}</td></tr>`;
  }
}

// ------------------------------------------------------------------
// Donations page: pledge form + list + admin "Mark Received"
// ------------------------------------------------------------------
function renderDonations(rows) {
  const body = document.getElementById('donations-body');
  if (!body) return;

  const user = getSession();
  const isAdmin = Boolean(user && user.role === 'admin');

  if (!rows.length) {
    body.innerHTML = '<tr><td colspan="8" class="empty">No donations yet — pledge the first one above.</td></tr>';
    return;
  }

  body.innerHTML = rows
    .map(
      (d) => `
      <tr>
        <td class="num mono">${escapeHtml(d.id)}</td>
        <td>${escapeHtml(d.donor_name || '—')} ${roleTag(d.donor_role || 'donor')}</td>
        <td>${escapeHtml(d.category_name || 'Uncategorised')}</td>
        <td class="strong">${escapeHtml(d.item_name)}</td>
        <td class="num">${escapeHtml(d.quantity)}</td>
        <td class="num">${statusBadge(d.status)}</td>
        <td>${escapeHtml(formatDate(d.donated_at))}</td>
        <td class="num actions">
          ${d.status === 'pledged'
            ? isAdmin
              ? `<button type="button" class="btn btn-sm btn-success" data-action="receive" data-id="${escapeHtml(d.id)}" title="Marks received — trigger moves stock into inventory">Mark Received</button>`
              : '<span class="muted">Awaiting admin</span>'
            : '<span class="muted">—</span>'}
        </td>
      </tr>`
    )
    .join('');
}

async function loadDonations() {
  const body = document.getElementById('donations-body');
  try {
    const rows = await api('/api/donations');
    renderDonations(rows);
  } catch (err) {
    if (body) body.innerHTML = `<tr><td colspan="8" class="empty">${escapeHtml(err.message)}</td></tr>`;
  }
}

function initDonatePage() {
  const form = document.getElementById('donation-form');
  if (!form) return;

  const alertBox = document.getElementById('donation-alert');
  const pledgeAs = document.getElementById('pledge-as');
  const user = getSession();

  fillSelect('donation-category', '/api/categories', (c) => c.name);
  loadDonations();

  if (!user) {
    showAlert(alertBox, 'Log in with a donor or admin account to pledge supplies.');
    form.querySelector('button[type="submit"]').disabled = true;
    if (pledgeAs) pledgeAs.textContent = 'Log in to pledge supplies.';
  } else {
    if (pledgeAs) pledgeAs.textContent = `Pledging as ${user.name} (${user.role}).`;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAlert(alertBox);
    if (!user) return;
    try {
      const payload = formData(form);
      payload.donor_id = Number(user.id);
      payload.category_id = Number(payload.category_id);
      payload.quantity = Number(payload.quantity);

      await api('/api/donations', { method: 'POST', body: JSON.stringify(payload) });
      showAlert(alertBox, 'Donation pledged — an admin must approve it to reach inventory.', 'success');
      form.reset();
      form.querySelector('[name="quantity"]').value = 1;
      await loadDonations();
    } catch (err) {
      showAlert(alertBox, err.message);
    }
  });

  // Admin: Mark Received (fires the MySQL trigger server-side)
  document.getElementById('donations-body')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action="receive"]');
    if (!btn) return;
    try {
      const data = await api(`/api/donations/${btn.dataset.id}/receive`, { method: 'PUT' });
      showAlert(alertBox, data.message, 'success');
      await loadDonations();
    } catch (err) {
      showAlert(alertBox, err.message);
    }
  });

  document.getElementById('refresh-donations-btn')?.addEventListener('click', loadDonations);
}

// ------------------------------------------------------------------
// Routing page: Admin Emergency Routing Command Center
// ------------------------------------------------------------------
async function loadRoutingApprovedRequests() {
  const body = document.getElementById('routing-approved-body');
  if (!body) return;
  const select = document.querySelector('#routing-dispatch-form [name="request_id"]');
  try {
    const rows = await api('/api/requests/search?status=approved');
    if (select) {
      select.innerHTML = rows.length
        ? `<option value="">Select an approved request…</option>${rows
            .map(
              (r) =>
                `<option value="${escapeHtml(r.id)}">Request #${escapeHtml(r.id)} — ${escapeHtml(r.category_name || 'Uncategorised')} — ${escapeHtml(r.location)}</option>`
            )
            .join('')}`
        : '<option value="">No approved requests found</option>';
    }
    if (!rows.length) {
      body.innerHTML = '<tr><td colspan="6" class="empty">No approved requests awaiting dispatch.</td></tr>';
    } else {
      body.innerHTML = rows
        .map(
          (r) => `
        <tr>
          <td class="num mono">${escapeHtml(r.id)}</td>
          <td>${escapeHtml(r.user_name || '—')}</td>
          <td>${escapeHtml(r.category_name || 'Uncategorised')}</td>
          <td>${escapeHtml(r.location)}</td>
          <td class="num">${escapeHtml(r.quantity_needed || 10)}</td>
          <td class="num">${requestBadge(r.priority)}</td>
        </tr>`
        )
        .join('');
    }
  } catch (err) {
    if (select) select.innerHTML = '<option value="">Failed to load requests</option>';
    if (body) body.innerHTML = `<tr><td colspan="6" class="empty">${escapeHtml(err.message)}</td></tr>`;
  }
}

async function loadRoutingAvailableResources() {
  const body = document.getElementById('routing-resources-body');
  if (!body) return;
  const select = document.querySelector('#routing-dispatch-form [name="resource_id"]');
  try {
    const rows = await api('/api/resources');
    const available = rows.filter((r) => r.status === 'available' && Number(r.quantity) > 0);
    if (select) {
      select.innerHTML = available.length
        ? `<option value="">Select an available resource…</option>${available
            .map(
              (r) =>
                `<option value="${escapeHtml(r.id)}">${escapeHtml(r.name)} (${escapeHtml(r.quantity)} available)</option>`
            )
            .join('')}`
        : '<option value="">No available resources found</option>';
    }
    if (!available.length) {
      body.innerHTML = '<tr><td colspan="5" class="empty">No available resources with stock.</td></tr>';
    } else {
      body.innerHTML = available
        .map(
          (r) => `
        <tr>
          <td class="num mono">${escapeHtml(r.id)}</td>
          <td>${escapeHtml(r.category_name || 'Uncategorised')}</td>
          <td class="strong">${escapeHtml(r.name)}</td>
          <td class="num">${escapeHtml(r.quantity)}</td>
          <td>${escapeHtml(r.location)}</td>
        </tr>`
        )
        .join('');
    }
  } catch (err) {
    if (select) select.innerHTML = '<option value="">Failed to load resources</option>';
    if (body) body.innerHTML = `<tr><td colspan="5" class="empty">${escapeHtml(err.message)}</td></tr>`;
  }
}

async function loadRoutingVolunteers() {
  const select = document.getElementById('routing-volunteer');
  if (!select) return;
  try {
    const users = await api('/api/users');
    const volunteers = users.filter((u) => u.role === 'volunteer');
    select.innerHTML = volunteers.length
      ? `<option value="">Select a volunteer…</option>${volunteers
          .map(
            (u) =>
              `<option value="${escapeHtml(u.id)}">${escapeHtml(u.name)}</option>`
          )
          .join('')}`
      : '<option value="">No volunteers found</option>';
  } catch (err) {
    select.innerHTML = '<option value="">Failed to load</option>';
    console.error(err);
  }
}

function initRoutingPage() {
  const form = document.getElementById('routing-dispatch-form');
  if (!form) return;

  const alertBox = document.getElementById('routing-alert');

  loadRoutingApprovedRequests();
  loadRoutingAvailableResources();
  loadRoutingVolunteers();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAlert(alertBox);
    try {
      const payload = {
        request_id: Number(form.elements.request_id.value),
        resource_id: Number(form.elements.resource_id.value),
        volunteer_id: Number(form.elements.volunteer_id.value),
        dispatch_qty: Number(form.elements.dispatch_qty.value),
      };
      await api('/api/routing/dispatch', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      showAlert(alertBox, 'Resource dispatched successfully.', 'success');
      form.reset();
      form.querySelector('[name="dispatch_qty"]').value = 1;
      await Promise.all([
        loadRoutingApprovedRequests(),
        loadRoutingAvailableResources(),
      ]);
    } catch (err) {
      showAlert(alertBox, err.message);
    }
  });

  document.getElementById('refresh-routing-btn')?.addEventListener('click', () =>
    Promise.all([
      loadRoutingApprovedRequests(),
      loadRoutingAvailableResources(),
      loadRoutingVolunteers(),
    ])
  );
}

// ------------------------------------------------------------------
// Volunteer page: Volunteer Delivery Portal
// ------------------------------------------------------------------
async function loadVolunteerDeliveries() {
  const body = document.getElementById('volunteer-deliveries-body');
  const user = getSession();
  if (!body || !user) return;
  try {
    const rows = await api(`/api/routing/volunteer/${user.id}`);
    if (!rows.length) {
      body.innerHTML = '<tr><td colspan="7" class="empty">No deliveries assigned to you.</td></tr>';
    } else {
      body.innerHTML = rows
        .map(
          (d) => `
        <tr>
          <td class="num mono">${escapeHtml(d.id)}</td>
          <td>${escapeHtml(d.request_location || '—')}</td>
          <td class="num">${escapeHtml(d.priority || '—')}</td>
          <td>${escapeHtml(d.resource_name || '—')}</td>
          <td class="num">${escapeHtml(d.resource_quantity || '—')}</td>
          <td class="num">${requestBadge(d.request_status || '—')}</td>
          <td class="num actions">
            ${
              d.request_status !== 'fulfilled'
                ? `<button type="button" class="btn btn-sm btn-success" data-action="fulfill" data-id="${escapeHtml(d.id)}">Mark Delivered</button>`
                : '<span class="badge badge-fulfilled">Fulfilled</span>'
            }
          </td>
        </tr>`
        )
        .join('');
    }
  } catch (err) {
    if (body) body.innerHTML = `<tr><td colspan="7" class="empty">${escapeHtml(err.message)}</td></tr>`;
  }
}

function initVolunteerPage() {
  const body = document.getElementById('volunteer-deliveries-body');
  if (!body) return;

  const alertBox = document.getElementById('volunteer-alert');
  const user = getSession();

  if (!user) {
    showAlert(alertBox, 'Please log in as a volunteer to view your deliveries.');
    return;
  }

  document.getElementById('volunteer-name')?.textContent?.replace?.(user.name);
  const nameEl = document.getElementById('volunteer-name');
  if (nameEl) nameEl.textContent = user.name;

  loadVolunteerDeliveries();

  document.getElementById('refresh-volunteer-btn')?.addEventListener('click', loadVolunteerDeliveries);

  // Fulfill buttons via event delegation
  document.getElementById('volunteer-deliveries-body')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action="fulfill"]');
    if (!btn) return;
    const dispatchId = btn.dataset.id;
    if (!window.confirm('Mark this delivery as fulfilled?')) return;
    try {
      await api(`/api/routing/fulfill/${dispatchId}`, { method: 'PUT' });
      showAlert(alertBox, 'Delivery marked as fulfilled.', 'success');
      await loadVolunteerDeliveries();
    } catch (err) {
      showAlert(alertBox, err.message);
    }
  });
}

// ------------------------------------------------------------------
// Boot - runs on every page
// ------------------------------------------------------------------
document.addEventListener('DOMContentLoaded', () => {
  renderNav();
  initAuthPage();
  initInventoryPage();
  initRequestsPage();
  initDashboardPage();
  initDonatePage();
  initRoutingPage();
  initVolunteerPage();

  // Single delegated logout handler for every page
  document.addEventListener('click', (e) => {
    if (e.target && e.target.id === 'logout-btn') {
      clearSession();
      window.location.href = 'index.html';
    }
  });
});
