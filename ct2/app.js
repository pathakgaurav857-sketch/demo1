/**
 * LabKit — UI Controller, Hash Routing, DOM Rendering & Event Handling
 */
(function () {
  'use strict';

  const Logic = window.LabKitLogic;
  const Storage = window.LabKitStorage;

  const VALID_VIEWS = ['equipment', 'request', 'my-requests', 'lab-desk'];

  let state = null;
  let currentView = 'equipment';
  let currentDeskTab = 'Pending';
  let pendingConfirmCallback = null;
  let lastFocusedBeforeModal = null;

  // ---------- Utilities ----------

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function statusBadgeClass(status) {
    switch (status) {
      case Logic.STATUS.PENDING:
        return 'badge-pending';
      case Logic.STATUS.APPROVED:
        return 'badge-approved';
      case Logic.STATUS.REJECTED:
        return 'badge-rejected';
      case Logic.STATUS.RETURNED:
        return 'badge-returned';
      case Logic.STATUS.CANCELLED:
        return 'badge-cancelled';
      default:
        return 'badge-cancelled';
    }
  }

  function showToast(message, type = 'info') {
    const container = $('toast-container');
    if (!container) return;

    // Avoid stacking duplicate active toasts with the same text
    for (const existing of Array.from(container.children)) {
      if (existing.firstChild && existing.firstChild.textContent === message) {
        existing.remove();
      }
    }
    while (container.children.length >= 3) {
      container.firstElementChild.remove();
    }

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');

    const msgSpan = document.createElement('span');
    msgSpan.textContent = message;

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toast-close';
    closeBtn.setAttribute('aria-label', 'Dismiss notification');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => toast.remove());

    toast.appendChild(msgSpan);
    toast.appendChild(closeBtn);
    container.appendChild(toast);

    setTimeout(() => {
      if (toast.parentNode) toast.remove();
    }, 4500);
  }

  // ---------- Confirmation Modal ----------

  function openConfirmModal({ title, message, confirmLabel = 'Confirm', onConfirm }) {
    const modal = $('confirm-modal');
    if (!modal) return;
    lastFocusedBeforeModal = document.activeElement;
    $('confirm-modal-title').textContent = title;
    $('confirm-modal-message').textContent = message;
    $('confirm-ok-btn').textContent = confirmLabel;
    pendingConfirmCallback = onConfirm;
    modal.hidden = false;
    $('confirm-cancel-btn').focus();
  }

  function closeConfirmModal() {
    const modal = $('confirm-modal');
    if (!modal) return;
    modal.hidden = true;
    pendingConfirmCallback = null;
    if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
      lastFocusedBeforeModal.focus();
    }
  }

  // ---------- Theme (Dark Mode) ----------

  function applyTheme(darkMode) {
    const root = document.documentElement;
    if (darkMode) {
      root.setAttribute('data-theme', 'dark');
    } else {
      root.removeAttribute('data-theme');
    }
    const btn = $('theme-toggle');
    const icon = $('theme-icon');
    if (btn) btn.setAttribute('aria-pressed', String(Boolean(darkMode)));
    if (icon) icon.textContent = darkMode ? '☀' : '☾';
  }

  // ---------- Header & Routing ----------

  function renderHeaderToday() {
    const today = Logic.getToday(state.settings);
    const isSimulated = Logic.isValidDateString(state.settings.simulatedToday);
    $('today-badge-date').textContent = today;
    $('today-sim-tag').hidden = !isSimulated;
    $('today-badge').classList.toggle('is-simulated', isSimulated);
  }

  function getViewFromHash() {
    const raw = (window.location.hash || '').replace(/^#/, '').trim();
    return VALID_VIEWS.includes(raw) ? raw : 'equipment';
  }

  function navigateTo(view) {
    const targetView = VALID_VIEWS.includes(view) ? view : 'equipment';
    if (window.location.hash !== `#${targetView}`) {
      window.location.hash = `#${targetView}`;
    } else {
      activateView(targetView);
    }
  }

  function activateView(view) {
    currentView = VALID_VIEWS.includes(view) ? view : 'equipment';

    for (const v of VALID_VIEWS) {
      const sec = $(`view-${v}`);
      if (sec) sec.hidden = v !== currentView;
    }

    document.querySelectorAll('[data-view]').forEach((link) => {
      const active = link.getAttribute('data-view') === currentView;
      link.classList.toggle('active', active);
      if (active) {
        link.setAttribute('aria-current', 'page');
      } else {
        link.removeAttribute('aria-current');
      }
    });

    if (currentView === 'my-requests') {
      const myRollInput = $('my-roll-input');
      if (myRollInput && !myRollInput.value.trim() && state.settings.lastRollNo) {
        myRollInput.value = state.settings.lastRollNo;
      }
      renderMyRequests();
    } else if (currentView === 'request') {
      syncBorrowFormConstraints();
    } else if (currentView === 'lab-desk') {
      renderLabDesk();
    } else if (currentView === 'equipment') {
      renderEquipmentView();
    }
  }

  // ---------- View A: Equipment List ----------

  function populateCategoryFilter() {
    const select = $('eq-category');
    if (!select) return;
    const prev = select.value || 'All';
    const categories = Array.from(new Set(state.equipment.map((item) => item.category))).sort();

    select.innerHTML = '<option value="All">All Categories</option>';
    for (const cat of categories) {
      const opt = document.createElement('option');
      opt.value = cat;
      opt.textContent = cat;
      select.appendChild(opt);
    }
    select.value = categories.includes(prev) ? prev : 'All';
  }

  function renderEquipmentView() {
    populateCategoryFilter();

    const search = $('eq-search').value;
    const category = $('eq-category').value;
    const availableOnly = $('eq-available-only').checked;

    const filtered = Logic.filterEquipment(state.equipment, { search, category, availableOnly });
    const grid = $('equipment-grid');
    const empty = $('equipment-empty');

    $('equipment-count-label').textContent = `Showing ${filtered.length} of ${state.equipment.length} items`;

    if (filtered.length === 0) {
      grid.innerHTML = '';
      empty.hidden = false;
      return;
    }

    empty.hidden = true;
    grid.innerHTML = filtered
      .map((item) => {
        const isOut = item.availableUnits <= 0;
        const badgeHtml = isOut
          ? '<span class="badge badge-out">Out of Stock</span>'
          : '<span class="badge badge-instock">Available</span>';

        return `
          <article class="card eq-card ${isOut ? 'is-out' : ''}">
            <div>
              <div class="eq-card-top">
                <h2 class="eq-title">${escapeHtml(item.name)}</h2>
                ${badgeHtml}
              </div>
              <div class="eq-meta">
                <span class="badge badge-category">${escapeHtml(item.category)}</span>
                <span class="sub-meta">Total: ${item.totalUnits} units</span>
              </div>
            </div>

            <div class="eq-units">
              <span>Available Units</span>
              <span class="eq-units-avail ${isOut ? 'zero' : ''}">
                ${item.availableUnits} / ${item.totalUnits}
              </span>
            </div>

            <div class="eq-card-footer">
              <button
                type="button"
                class="btn btn-primary btn-request-item"
                data-item-id="${escapeHtml(item.id)}"
                ${isOut ? 'disabled aria-disabled="true"' : ''}
              >
                ${isOut ? 'Out of Stock' : 'Request'}
              </button>
            </div>
          </article>
        `;
      })
      .join('');
  }

  // ---------- View B: Borrow Request Form ----------

  function populateRequestItemDropdown() {
    const select = $('req-item-id');
    if (!select) return;
    const prev = select.value;

    select.innerHTML = '<option value="">-- Select equipment --</option>';
    for (const item of state.equipment) {
      const opt = document.createElement('option');
      opt.value = item.id;
      const stockText =
        item.availableUnits > 0 ? `${item.availableUnits} available` : 'Out of Stock';
      opt.textContent = `${item.name} (${stockText})`;
      select.appendChild(opt);
    }

    if (prev && state.equipment.some((eq) => eq.id === prev)) {
      select.value = prev;
    }
    updateSelectedItemHint();
  }

  function updateSelectedItemHint() {
    const select = $('req-item-id');
    const hint = $('req-item-stock-hint');
    const qtyInput = $('req-quantity');
    if (!select || !hint) return;

    const item = state.equipment.find((eq) => eq.id === select.value);
    if (!item) {
      hint.textContent = 'Select an item to check availability.';
      hint.style.color = '';
      if (qtyInput) qtyInput.max = String(Logic.RULES.MAX_QTY_PER_REQUEST);
      return;
    }

    if (item.availableUnits <= 0) {
      hint.textContent = `${item.name} has 0 units available (Out of Stock).`;
      hint.style.color = 'var(--danger)';
      if (qtyInput) qtyInput.max = '0';
    } else {
      const maxAllowed = Math.min(Logic.RULES.MAX_QTY_PER_REQUEST, item.availableUnits);
      hint.textContent = `${item.availableUnits} of ${item.totalUnits} units available (max ${maxAllowed} for this request).`;
      hint.style.color = '';
      if (qtyInput) qtyInput.max = String(maxAllowed);
    }
  }

  function syncBorrowFormConstraints() {
    const today = Logic.getToday(state.settings);
    const borrowInput = $('req-borrow-date');
    const returnInput = $('req-return-date');

    if (borrowInput) {
      borrowInput.min = today;
    }

    if (returnInput) {
      const bVal = borrowInput ? borrowInput.value : '';
      if (Logic.isValidDateString(bVal)) {
        returnInput.min = bVal;
        returnInput.max = Logic.addDays(bVal, Logic.RULES.MAX_BORROW_DAYS);
      } else {
        returnInput.min = today;
        returnInput.removeAttribute('max');
      }
    }

    populateRequestItemDropdown();
  }

  function clearFormErrors() {
    const fieldMap = {
      studentName: 'req-student-name',
      rollNo: 'req-roll-no',
      itemId: 'req-item-id',
      quantity: 'req-quantity',
      borrowDate: 'req-borrow-date',
      returnDate: 'req-return-date',
    };

    Object.entries(fieldMap).forEach(([errKey, inputId]) => {
      const errEl = $(`err-${errKey}`);
      const inputEl = $(inputId);
      if (errEl) errEl.textContent = '';
      if (inputEl) {
        inputEl.classList.remove('input-invalid');
        inputEl.removeAttribute('aria-invalid');
      }
    });

    const formErr = $('err-form');
    if (formErr) {
      formErr.textContent = '';
      formErr.hidden = true;
    }
  }

  function showFormErrors(errors) {
    clearFormErrors();
    const fieldMap = {
      studentName: 'req-student-name',
      rollNo: 'req-roll-no',
      itemId: 'req-item-id',
      quantity: 'req-quantity',
      borrowDate: 'req-borrow-date',
      returnDate: 'req-return-date',
    };

    let firstInvalidEl = null;

    Object.entries(fieldMap).forEach(([errKey, inputId]) => {
      if (errors[errKey]) {
        const errEl = $(`err-${errKey}`);
        const inputEl = $(inputId);
        if (errEl) errEl.textContent = errors[errKey];
        if (inputEl) {
          inputEl.classList.add('input-invalid');
          inputEl.setAttribute('aria-invalid', 'true');
          if (!firstInvalidEl) firstInvalidEl = inputEl;
        }
      }
    });

    if (errors.form) {
      const formErr = $('err-form');
      formErr.textContent = errors.form;
      formErr.hidden = false;
    }

    if (firstInvalidEl) {
      firstInvalidEl.focus();
    } else if (errors.form) {
      const formErr = $('err-form');
      if (formErr && typeof formErr.scrollIntoView === 'function') {
        formErr.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }
  }

  function handleBorrowSubmit(e) {
    e.preventDefault();
    $('request-success-banner').hidden = true;

    const input = {
      studentName: $('req-student-name').value,
      rollNo: $('req-roll-no').value,
      itemId: $('req-item-id').value,
      quantity: $('req-quantity').value,
      borrowDate: $('req-borrow-date').value,
      returnDate: $('req-return-date').value,
    };

    const result = Logic.createBorrowRequest(state, input);
    if (!result.ok) {
      showFormErrors(result.errors);
      const toastMsg =
        result.errors.form && Object.keys(result.errors).length === 1
          ? result.errors.form
          : result.errors.form || 'Please fix the highlighted errors in the request form.';
      showToast(toastMsg, 'error');
      return;
    }

    state = result.state;
    Storage.saveState(state);

    clearFormErrors();
    $('borrow-form').reset();
    $('req-quantity').value = '1';
    syncBorrowFormConstraints();

    const req = result.request;
    $('request-success-title').textContent = `Request ${req.id} submitted!`;
    $('request-success-msg').textContent = `${req.quantity} × ${req.itemName} for ${req.rollNo} (${req.borrowDate} to ${req.returnDate}) is now Pending approval.`;
    $('request-success-banner').hidden = false;

    const myRollInput = $('my-roll-input');
    if (myRollInput) {
      myRollInput.value = req.rollNo;
    }

    showToast(`Request ${req.id} created (Pending approval).`, 'success');
    renderAll();
  }

  // ---------- View C: My Requests ----------

  function updateKnownRollDatalist() {
    const datalist = $('known-roll-list');
    if (!datalist) return;
    const rolls = Array.from(
      new Set(state.requests.map((r) => Logic.normalizeRollNo(r.rollNo)).filter(Boolean))
    ).sort();
    datalist.innerHTML = rolls.map((r) => `<option value="${escapeHtml(r)}"></option>`).join('');
  }

  function renderMyRequests() {
    updateKnownRollDatalist();

    const rollInput = $('my-roll-input');
    const rollNo = Logic.normalizeRollNo(rollInput ? rollInput.value : '');
    const tbody = $('my-requests-tbody');
    const tableWrap = $('my-requests-table-wrap');
    const empty = $('my-requests-empty');
    const emptyTitle = $('my-requests-empty-title');
    const emptyDesc = $('my-requests-empty-desc');
    const activePill = $('my-active-pill');

    if (!rollNo) {
      tbody.innerHTML = '';
      tableWrap.hidden = true;
      empty.hidden = false;
      activePill.hidden = true;
      emptyTitle.textContent = 'Enter your roll number';
      emptyDesc.textContent =
        'Type your student roll number above to view your borrowing history and active requests.';
      return;
    }

    const today = Logic.getToday(state.settings);
    const matching = state.requests.filter((r) => Logic.normalizeRollNo(r.rollNo) === rollNo);
    const activeCount = matching.filter((r) => Logic.isActiveStatus(r.status)).length;

    activePill.textContent = `Active: ${activeCount} / ${Logic.RULES.MAX_ACTIVE_REQUESTS}`;
    activePill.hidden = false;

    if (matching.length === 0) {
      tbody.innerHTML = '';
      tableWrap.hidden = true;
      empty.hidden = false;
      emptyTitle.textContent = `No requests found for ${rollNo}`;
      emptyDesc.textContent = 'Submit a new borrow request or check the roll number spelling.';
      return;
    }

    empty.hidden = true;
    tableWrap.hidden = false;

    tbody.innerHTML = matching
      .map((req) => {
        const overdue = Logic.isRequestOverdue(req, today);
        const overdueDays = overdue ? Logic.getOverdueDays(req, today) : 0;
        const fine = Logic.getDisplayFine(req, today);
        const isPending = req.status === Logic.STATUS.PENDING;

        const overdueBadge = overdue
          ? `<span class="badge badge-overdue">Overdue (${overdueDays} ${overdueDays === 1 ? 'day' : 'days'})</span>`
          : '';

        const returnedNote =
          req.status === Logic.STATUS.RETURNED && req.returnedOn
            ? `<span class="sub-meta">Returned: ${escapeHtml(req.returnedOn)}</span>`
            : '';

        const actionHtml = isPending
          ? `<button type="button" class="btn btn-sm btn-outline-danger btn-cancel-req" data-req-id="${escapeHtml(req.id)}">Cancel</button>`
          : '<span class="sub-meta">—</span>';

        return `
          <tr class="${overdue ? 'row-overdue' : ''}">
            <td data-label="Request ID"><strong>${escapeHtml(req.id)}</strong></td>
            <td data-label="Item">${escapeHtml(req.itemName)}</td>
            <td data-label="Qty">${req.quantity}</td>
            <td data-label="Borrow Date">${escapeHtml(req.borrowDate)}</td>
            <td data-label="Return Date">
              ${escapeHtml(req.returnDate)}
              ${returnedNote}
            </td>
            <td data-label="Status">
              <div class="status-stack">
                <span class="badge ${statusBadgeClass(req.status)}">${escapeHtml(req.status)}</span>
                ${overdueBadge}
              </div>
            </td>
            <td data-label="Fine">
              <span class="fine-amount ${fine > 0 ? 'has-fine' : ''}">Rs. ${fine}</span>
            </td>
            <td data-label="Action">${actionHtml}</td>
          </tr>
        `;
      })
      .join('');
  }

  // ---------- View D: Lab Desk (Staff View) ----------

  function renderLabDesk() {
    const today = Logic.getToday(state.settings);

    // Sync simulated date input
    const simInput = $('sim-date-input');
    if (simInput) {
      simInput.value = state.settings.simulatedToday || today;
    }

    // Dashboard summary stats
    const stats = Logic.getDashboardStats(state);
    $('stat-issued').textContent = String(stats.unitsIssued);
    $('stat-overdue').textContent = String(stats.overdueCount);
    $('stat-top-item').textContent = stats.mostBorrowedItem;
    $('stat-fines').textContent = `Rs. ${stats.totalFineCollected}`;

    // Tab counts
    const pendingCount = state.requests.filter((r) => r.status === Logic.STATUS.PENDING).length;
    const approvedCount = state.requests.filter((r) => r.status === Logic.STATUS.APPROVED).length;
    $('tab-count-pending').textContent = String(pendingCount);
    $('tab-count-approved').textContent = String(approvedCount);
    $('tab-count-all').textContent = String(state.requests.length);

    document.querySelectorAll('[data-desk-tab]').forEach((btn) => {
      const active = btn.getAttribute('data-desk-tab') === currentDeskTab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    const query = ($('desk-search').value || '').trim().toUpperCase();
    const filtered = state.requests.filter((r) => {
      if (currentDeskTab === 'Pending' && r.status !== Logic.STATUS.PENDING) return false;
      if (currentDeskTab === 'Approved' && r.status !== Logic.STATUS.APPROVED) return false;
      if (query) {
        const hay = `${r.id} ${r.rollNo} ${r.studentName}`.toUpperCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    const tbody = $('lab-desk-tbody');
    const tableWrap = $('lab-desk-table-wrap');
    const empty = $('lab-desk-empty');

    if (filtered.length === 0) {
      tbody.innerHTML = '';
      tableWrap.hidden = true;
      empty.hidden = false;
      return;
    }

    empty.hidden = true;
    tableWrap.hidden = false;

    tbody.innerHTML = filtered
      .map((req) => {
        const overdue = Logic.isRequestOverdue(req, today);
        const overdueDays = overdue ? Logic.getOverdueDays(req, today) : 0;
        const fine = Logic.getDisplayFine(req, today);
        const item = state.equipment.find((eq) => eq.id === req.itemId);
        const stockNote = item ? `${item.availableUnits} avail` : '';

        const overdueBadge = overdue
          ? `<span class="badge badge-overdue">Overdue (${overdueDays} ${overdueDays === 1 ? 'day' : 'days'})</span>`
          : '';

        const returnedNote =
          req.status === Logic.STATUS.RETURNED && req.returnedOn
            ? `<span class="sub-meta">Returned: ${escapeHtml(req.returnedOn)}</span>`
            : '';

        let actionsHtml = '<span class="sub-meta">—</span>';
        if (req.status === Logic.STATUS.PENDING) {
          actionsHtml = `
            <div class="action-group">
              <button type="button" class="btn btn-sm btn-success btn-approve-req" data-req-id="${escapeHtml(req.id)}">Approve</button>
              <button type="button" class="btn btn-sm btn-danger btn-reject-req" data-req-id="${escapeHtml(req.id)}">Reject</button>
            </div>
          `;
        } else if (req.status === Logic.STATUS.APPROVED) {
          actionsHtml = `
            <div class="action-group">
              <button type="button" class="btn btn-sm btn-primary btn-return-req" data-req-id="${escapeHtml(req.id)}">Mark as Returned</button>
            </div>
          `;
        }

        return `
          <tr class="${overdue ? 'row-overdue' : ''}">
            <td data-label="Request ID"><strong>${escapeHtml(req.id)}</strong></td>
            <td data-label="Student">
              <div>${escapeHtml(req.studentName)}</div>
              <span class="sub-meta">${escapeHtml(req.rollNo)}</span>
            </td>
            <td data-label="Item">
              <div>${escapeHtml(req.itemName)}</div>
              ${stockNote ? `<span class="sub-meta">${escapeHtml(stockNote)}</span>` : ''}
            </td>
            <td data-label="Qty">${req.quantity}</td>
            <td data-label="Dates" class="cell-dates">
              <div class="date-range">${escapeHtml(req.borrowDate)} &rarr; ${escapeHtml(req.returnDate)}</div>
              ${returnedNote}
            </td>
            <td data-label="Status">
              <div class="status-stack">
                <span class="badge ${statusBadgeClass(req.status)}">${escapeHtml(req.status)}</span>
                ${overdueBadge}
              </div>
            </td>
            <td data-label="Fine">
              <span class="fine-amount ${fine > 0 ? 'has-fine' : ''}">Rs. ${fine}</span>
            </td>
            <td data-label="Actions">${actionsHtml}</td>
          </tr>
        `;
      })
      .join('');
  }

  // ---------- Render All ----------

  function renderAll() {
    renderHeaderToday();
    renderEquipmentView();
    syncBorrowFormConstraints();
    renderMyRequests();
    renderLabDesk();
  }

  // ---------- Event Wiring ----------

  function bindEvents() {
    // Hash navigation
    window.addEventListener('hashchange', () => {
      activateView(getViewFromHash());
    });

    // Dark mode toggle
    $('theme-toggle').addEventListener('click', () => {
      state = {
        ...state,
        settings: { ...state.settings, darkMode: !state.settings.darkMode },
      };
      Storage.saveState(state);
      applyTheme(state.settings.darkMode);
    });

    // Equipment filters (live)
    $('eq-search').addEventListener('input', renderEquipmentView);
    $('eq-category').addEventListener('change', renderEquipmentView);
    $('eq-available-only').addEventListener('change', renderEquipmentView);
    $('eq-clear-filters').addEventListener('click', () => {
      $('eq-search').value = '';
      $('eq-category').value = 'All';
      $('eq-available-only').checked = false;
      renderEquipmentView();
    });

    // Equipment -> Request preselect (event delegation)
    $('equipment-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('.btn-request-item');
      if (!btn || btn.disabled) return;
      const itemId = btn.getAttribute('data-item-id');
      if (!itemId) return;

      clearFormErrors();
      $('request-success-banner').hidden = true;
      populateRequestItemDropdown();
      $('req-item-id').value = itemId;
      updateSelectedItemHint();
      navigateTo('request');
      $('req-student-name').focus();
    });

    // Borrow Request form listeners
    $('req-item-id').addEventListener('change', updateSelectedItemHint);
    $('req-borrow-date').addEventListener('change', syncBorrowFormConstraints);
    $('borrow-form').addEventListener('submit', handleBorrowSubmit);
    $('borrow-form').addEventListener('input', () => {
      $('request-success-banner').hidden = true;
    });
    $('req-reset-btn').addEventListener('click', () => {
      $('borrow-form').reset();
      $('req-quantity').value = '1';
      $('request-success-banner').hidden = true;
      clearFormErrors();
      syncBorrowFormConstraints();
    });
    $('goto-my-requests-btn').addEventListener('click', () => {
      navigateTo('my-requests');
    });

    // My Requests lookup & cancel
    $('my-requests-lookup-form').addEventListener('submit', (e) => {
      e.preventDefault();
      renderMyRequests();
    });
    $('my-roll-input').addEventListener('input', renderMyRequests);

    $('my-requests-tbody').addEventListener('click', (e) => {
      const btn = e.target.closest('.btn-cancel-req');
      if (!btn) return;
      const reqId = btn.getAttribute('data-req-id');
      const rollFilter = $('my-roll-input').value;

      openConfirmModal({
        title: `Cancel Request ${reqId}?`,
        message: `Are you sure you want to cancel pending request ${reqId}? This action cannot be undone.`,
        confirmLabel: 'Yes, Cancel Request',
        onConfirm: () => {
          const res = Logic.cancelRequest(state, reqId, rollFilter);
          if (!res.ok) {
            showToast(res.error, 'error');
            return;
          }
          state = res.state;
          Storage.saveState(state);
          renderAll();
          showToast(`Request ${reqId} has been cancelled.`, 'info');
        },
      });
    });

    // Confirmation modal buttons & Esc key
    $('confirm-cancel-btn').addEventListener('click', closeConfirmModal);
    $('confirm-ok-btn').addEventListener('click', () => {
      const cb = pendingConfirmCallback;
      closeConfirmModal();
      if (typeof cb === 'function') cb();
    });
    $('confirm-modal').addEventListener('click', (e) => {
      if (e.target === $('confirm-modal')) closeConfirmModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !$('confirm-modal').hidden) {
        closeConfirmModal();
      }
    });

    // Lab Desk: Today's Date controls
    $('sim-date-set').addEventListener('click', () => {
      const dateStr = $('sim-date-input').value;
      const res = Logic.setSimulatedDate(state, dateStr);
      if (!res.ok) {
        showToast(res.error, 'error');
        return;
      }
      state = res.state;
      Storage.saveState(state);
      renderAll();
      showToast(`Simulated today set to ${dateStr}.`, 'info');
    });

    $('sim-date-reset').addEventListener('click', () => {
      const wasSimulated = Boolean(state.settings.simulatedToday);
      const res = Logic.resetSimulatedDate(state);
      state = res.state;
      Storage.saveState(state);
      renderAll();
      const realToday = Logic.getToday(state.settings);
      showToast(
        wasSimulated
          ? `Reset to real date (${realToday}).`
          : `Already using real date (${realToday}).`,
        'info'
      );
    });

    // Lab Desk tabs & search
    document.querySelectorAll('[data-desk-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentDeskTab = btn.getAttribute('data-desk-tab');
        renderLabDesk();
      });
    });

    $('desk-search').addEventListener('input', renderLabDesk);

    // Lab Desk actions (Approve, Reject, Return)
    $('lab-desk-tbody').addEventListener('click', (e) => {
      const approveBtn = e.target.closest('.btn-approve-req');
      if (approveBtn) {
        const reqId = approveBtn.getAttribute('data-req-id');
        const res = Logic.approveRequest(state, reqId);
        if (!res.ok) {
          showToast(res.error, 'error');
          return;
        }
        state = res.state;
        Storage.saveState(state);
        renderAll();
        showToast(`Request ${reqId} approved. Stock updated.`, 'success');
        return;
      }

      const rejectBtn = e.target.closest('.btn-reject-req');
      if (rejectBtn) {
        const reqId = rejectBtn.getAttribute('data-req-id');
        const res = Logic.rejectRequest(state, reqId);
        if (!res.ok) {
          showToast(res.error, 'error');
          return;
        }
        state = res.state;
        Storage.saveState(state);
        renderAll();
        showToast(`Request ${reqId} rejected.`, 'info');
        return;
      }

      const returnBtn = e.target.closest('.btn-return-req');
      if (returnBtn) {
        const reqId = returnBtn.getAttribute('data-req-id');
        const res = Logic.returnRequest(state, reqId);
        if (!res.ok) {
          showToast(res.error, 'error');
          return;
        }
        state = res.state;
        Storage.saveState(state);
        renderAll();
        const fineMsg = res.request.fine > 0 ? ` Final fine frozen at Rs. ${res.request.fine}.` : '';
        showToast(`Request ${reqId} marked as Returned. Stock restored.${fineMsg}`, 'success');
      }
    });

    // Export CSV (Optional Enhancement #2)
    $('export-csv-btn').addEventListener('click', () => {
      if (state.requests.length === 0) {
        showToast('No requests to export yet.', 'info');
        return;
      }
      const today = Logic.getToday(state.settings);
      const csv = Logic.requestsToCsv(state.requests, today);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `labkit-requests-${today}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(`Exported ${state.requests.length} request(s) to CSV.`, 'success');
    });
  }

  // ---------- Bootstrap ----------

  function init() {
    const loaded = Storage.loadState();
    state = loaded.state;
    applyTheme(state.settings.darkMode);

    bindEvents();
    renderAll();
    activateView(getViewFromHash());

    for (const warning of loaded.warnings) {
      showToast(warning, 'error');
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
