/**
 * LabKit — Pure Business Logic, Validation & Date Helpers
 *
 * Designed as pure functions with no DOM or localStorage dependencies
 * so rules can be tested deterministically in both browser and Node.js.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LabKitLogic = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const STATUS = Object.freeze({
    PENDING: 'Pending',
    APPROVED: 'Approved',
    REJECTED: 'Rejected',
    RETURNED: 'Returned',
    CANCELLED: 'Cancelled',
  });

  const VALID_STATUSES = new Set(Object.values(STATUS));

  const RULES = Object.freeze({
    MAX_QTY_PER_REQUEST: 2,
    MAX_BORROW_DAYS: 7,
    MAX_ACTIVE_REQUESTS: 3,
    FINE_PER_DAY_RS: 10,
  });

  /**
   * 12 initial lab equipment items across 5 categories.
   * Oscilloscope starts with availableUnits = 0 to demonstrate Out of Stock.
   */
  const SEED_EQUIPMENT = Object.freeze([
    { id: 'EQ-01', name: 'Arduino Uno', category: 'Microcontroller', totalUnits: 10, availableUnits: 10 },
    { id: 'EQ-02', name: 'Raspberry Pi 4', category: 'Microcontroller', totalUnits: 5, availableUnits: 5 },
    { id: 'EQ-03', name: 'ESP32 Dev Board', category: 'Microcontroller', totalUnits: 8, availableUnits: 8 },
    { id: 'EQ-04', name: 'Digital Multimeter', category: 'Instruments', totalUnits: 6, availableUnits: 6 },
    { id: 'EQ-05', name: 'Oscilloscope', category: 'Instruments', totalUnits: 2, availableUnits: 0 },
    { id: 'EQ-06', name: 'Function Generator', category: 'Instruments', totalUnits: 2, availableUnits: 2 },
    { id: 'EQ-07', name: 'Ultrasonic Sensor HC-SR04', category: 'Sensors', totalUnits: 15, availableUnits: 15 },
    { id: 'EQ-08', name: 'DHT11 Temp/Humidity Sensor', category: 'Sensors', totalUnits: 12, availableUnits: 12 },
    { id: 'EQ-09', name: 'IR Sensor Module', category: 'Sensors', totalUnits: 10, availableUnits: 10 },
    { id: 'EQ-10', name: 'Breadboard', category: 'Accessories', totalUnits: 20, availableUnits: 20 },
    { id: 'EQ-11', name: 'Jumper Wire Set', category: 'Accessories', totalUnits: 25, availableUnits: 25 },
    { id: 'EQ-12', name: 'Soldering Iron', category: 'Tools', totalUnits: 4, availableUnits: 4 },
  ]);

  function cloneSeedEquipment() {
    return SEED_EQUIPMENT.map((item) => ({ ...item }));
  }

  /**
   * Format a Date object into local YYYY-MM-DD without UTC timezone drift.
   */
  function formatLocalDate(dateObj) {
    const d = dateObj instanceof Date ? dateObj : new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  /**
   * Validate a strict YYYY-MM-DD calendar date string (rejects invalid dates like 2026-02-30).
   */
  function isValidDateString(str) {
    if (typeof str !== 'string') return false;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str.trim());
    if (!match) return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return false;
    const utc = new Date(Date.UTC(year, month - 1, day));
    return (
      utc.getUTCFullYear() === year &&
      utc.getUTCMonth() === month - 1 &&
      utc.getUTCDate() === day
    );
  }

  function parseDateUTC(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  }

  /**
   * Whole-day difference (toDate - fromDate) using UTC midnight to avoid DST bugs.
   */
  function diffDays(fromDateStr, toDateStr) {
    if (!isValidDateString(fromDateStr) || !isValidDateString(toDateStr)) {
      return NaN;
    }
    const msPerDay = 86400000;
    return Math.round((parseDateUTC(toDateStr) - parseDateUTC(fromDateStr)) / msPerDay);
  }

  /**
   * Add integer days to a YYYY-MM-DD date string.
   */
  function addDays(dateStr, days) {
    if (!isValidDateString(dateStr)) return '';
    const utc = new Date(parseDateUTC(dateStr) + days * 86400000);
    const y = utc.getUTCFullYear();
    const m = String(utc.getUTCMonth() + 1).padStart(2, '0');
    const d = String(utc.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  /**
   * Single source of truth for "Today" across the entire app.
   * Returns simulatedToday if valid, otherwise local current YYYY-MM-DD.
   */
  function getToday(settings, nowDate) {
    if (settings && isValidDateString(settings.simulatedToday)) {
      return settings.simulatedToday.trim();
    }
    return formatLocalDate(nowDate || new Date());
  }

  function normalizeRollNo(rollNo) {
    return typeof rollNo === 'string' ? rollNo.trim().toUpperCase() : '';
  }

  function isActiveStatus(status) {
    return status === STATUS.PENDING || status === STATUS.APPROVED;
  }

  /**
   * Overdue is a DERIVED flag on Approved requests when today > returnDate.
   */
  function isRequestOverdue(request, today) {
    if (!request || request.status !== STATUS.APPROVED) return false;
    if (!isValidDateString(today) || !isValidDateString(request.returnDate)) return false;
    return diffDays(request.returnDate, today) > 0;
  }

  function getOverdueDays(request, today) {
    if (!isRequestOverdue(request, today)) return 0;
    return Math.max(0, diffDays(request.returnDate, today));
  }

  /**
   * Live fine for currently overdue Approved requests, or frozen fine for Returned requests.
   */
  function getDisplayFine(request, today) {
    if (!request) return 0;
    if (request.status === STATUS.RETURNED) {
      const frozen = Number(request.fine);
      return Number.isFinite(frozen) && frozen >= 0 ? frozen : 0;
    }
    if (request.status === STATUS.APPROVED) {
      const lateDays = getOverdueDays(request, today);
      return lateDays * RULES.FINE_PER_DAY_RS;
    }
    return 0;
  }

  /**
   * Generate next auto-incremented request ID (e.g., REQ-0001).
   */
  function getNextRequestId(requests) {
    let maxNum = 0;
    if (Array.isArray(requests)) {
      for (const req of requests) {
        const match = /^REQ-(\d+)$/.exec(String(req && req.id ? req.id : ''));
        if (match) {
          const num = parseInt(match[1], 10);
          if (num > maxNum) maxNum = num;
        }
      }
    }
    const next = maxNum + 1;
    return `REQ-${String(next).padStart(4, '0')}`;
  }

  /**
   * Validate a borrow request strictly against all 7 business rules.
   * Returns { valid: boolean, errors: Record<string, string>, normalized: object }.
   */
  function validateBorrowRequest(input, equipmentList, requests, today) {
    const errors = {};

    const studentName = typeof input.studentName === 'string' ? input.studentName.trim() : '';
    const rollNo = normalizeRollNo(input.rollNo);
    const itemId = typeof input.itemId === 'string' ? input.itemId.trim() : '';
    const rawQty = input.quantity;
    const borrowDate = typeof input.borrowDate === 'string' ? input.borrowDate.trim() : '';
    const returnDate = typeof input.returnDate === 'string' ? input.returnDate.trim() : '';

    // Rule 1a: Student Name (no empty, letters + spaces/dots/hyphens only, min 2 chars, at least 2 letters)
    if (!studentName) {
      errors.studentName = 'Student name is required.';
    } else if (studentName.length < 2) {
      errors.studentName = 'Student name must be at least 2 characters.';
    } else if (!/^[A-Za-z .-]+$/.test(studentName)) {
      errors.studentName = 'Student name may contain letters, spaces, dots, and hyphens only.';
    } else if ((studentName.match(/[A-Za-z]/g) || []).length < 2) {
      errors.studentName = 'Student name must include at least 2 letters.';
    }

    // Rule 1b: Roll Number (no empty, alphanumeric, min 3 chars, uppercase)
    if (!rollNo) {
      errors.rollNo = 'Roll number is required.';
    } else if (!/^[A-Z0-9]{3,}$/.test(rollNo)) {
      errors.rollNo = 'Roll number must be at least 3 alphanumeric characters (A-Z, 0-9).';
    }

    // Rule 2: Item selected and NOT Out of Stock
    const selectedItem = Array.isArray(equipmentList)
      ? equipmentList.find((eq) => eq.id === itemId)
      : null;

    if (!itemId || !selectedItem) {
      errors.itemId = 'Please select a lab equipment item.';
    } else if (selectedItem.availableUnits <= 0) {
      errors.itemId = `${selectedItem.name} is currently Out of Stock.`;
    }

    // Rule 3: Quantity whole number >= 1, <= 2, <= availableUnits
    const qtyStr = rawQty === null || rawQty === undefined ? '' : String(rawQty).trim();
    if (!qtyStr) {
      errors.quantity = 'Quantity is required.';
    } else if (!/^-?\d+$/.test(qtyStr)) {
      errors.quantity = 'Quantity must be a whole number.';
    } else {
      const qtyNum = Number(qtyStr);
      if (qtyNum < 1) {
        errors.quantity = 'Quantity must be at least 1.';
      } else if (qtyNum > RULES.MAX_QTY_PER_REQUEST) {
        errors.quantity = `You can request at most ${RULES.MAX_QTY_PER_REQUEST} units per request.`;
      } else if (selectedItem && selectedItem.availableUnits > 0 && qtyNum > selectedItem.availableUnits) {
        errors.quantity = `Only ${selectedItem.availableUnits} unit(s) of ${selectedItem.name} available.`;
      }
    }

    // Rule 4: Borrow date >= today
    if (!borrowDate) {
      errors.borrowDate = 'Borrow date is required.';
    } else if (!isValidDateString(borrowDate)) {
      errors.borrowDate = 'Please enter a valid borrow date.';
    } else if (isValidDateString(today) && diffDays(today, borrowDate) < 0) {
      errors.borrowDate = `Borrow date cannot be earlier than today (${today}).`;
    }

    // Rule 5: Return date on or after borrow date and at most 7 days after it (0..7 days)
    if (!returnDate) {
      errors.returnDate = 'Return date is required.';
    } else if (!isValidDateString(returnDate)) {
      errors.returnDate = 'Please enter a valid return date.';
    } else if (isValidDateString(borrowDate)) {
      const span = diffDays(borrowDate, returnDate);
      if (span < 0) {
        errors.returnDate = 'Return date must be on or after the borrow date.';
      } else if (span > RULES.MAX_BORROW_DAYS) {
        errors.returnDate = `Return date cannot be more than ${RULES.MAX_BORROW_DAYS} days after borrow date.`;
      }
    }

    // Rules 6 & 7: Student active request limits (Pending or Approved)
    if (rollNo && /^[A-Z0-9]{3,}$/.test(rollNo) && Array.isArray(requests)) {
      const studentActive = requests.filter(
        (r) => normalizeRollNo(r.rollNo) === rollNo && isActiveStatus(r.status)
      );

      if (studentActive.length >= RULES.MAX_ACTIVE_REQUESTS) {
        errors.form = `Roll number ${rollNo} already has ${RULES.MAX_ACTIVE_REQUESTS} active requests (Pending or Approved).`;
      } else if (selectedItem && studentActive.some((r) => r.itemId === selectedItem.id)) {
        errors.itemId = errors.itemId || `You already have an active request for ${selectedItem.name}.`;
        errors.form = `Duplicate active request blocked: ${rollNo} already has a Pending or Approved request for ${selectedItem.name}.`;
      }
    }

    const quantity = /^\d+$/.test(qtyStr) ? Number(qtyStr) : NaN;

    return {
      valid: Object.keys(errors).length === 0,
      errors,
      normalized: {
        studentName,
        rollNo,
        itemId,
        itemName: selectedItem ? selectedItem.name : '',
        quantity,
        borrowDate,
        returnDate,
      },
    };
  }

  /**
   * Create a new Pending request (does NOT reduce availableUnits).
   */
  function createBorrowRequest(state, input, nowDate) {
    const today = getToday(state.settings, nowDate);
    const validation = validateBorrowRequest(input, state.equipment, state.requests, today);
    if (!validation.valid) {
      return { ok: false, errors: validation.errors };
    }

    const newRequest = {
      id: getNextRequestId(state.requests),
      studentName: validation.normalized.studentName,
      rollNo: validation.normalized.rollNo,
      itemId: validation.normalized.itemId,
      itemName: validation.normalized.itemName,
      quantity: validation.normalized.quantity,
      borrowDate: validation.normalized.borrowDate,
      returnDate: validation.normalized.returnDate,
      status: STATUS.PENDING,
      createdOn: today,
      returnedOn: null,
      fine: 0,
    };

    const nextState = {
      ...state,
      requests: [newRequest, ...state.requests],
      settings: {
        ...state.settings,
        lastRollNo: validation.normalized.rollNo,
      },
    };

    return { ok: true, request: newRequest, state: nextState };
  }

  /**
   * Student cancels a Pending request (no stock change).
   */
  function cancelRequest(state, requestId, rollNoFilter) {
    const idx = state.requests.findIndex((r) => r.id === requestId);
    if (idx === -1) {
      return { ok: false, error: 'Request not found.' };
    }
    const target = state.requests[idx];
    if (rollNoFilter && normalizeRollNo(target.rollNo) !== normalizeRollNo(rollNoFilter)) {
      return { ok: false, error: 'You can only cancel your own requests.' };
    }
    if (target.status !== STATUS.PENDING) {
      return { ok: false, error: 'Only Pending requests can be cancelled.' };
    }

    const updated = { ...target, status: STATUS.CANCELLED };
    const nextRequests = state.requests.slice();
    nextRequests[idx] = updated;

    return {
      ok: true,
      request: updated,
      state: { ...state, requests: nextRequests },
    };
  }

  /**
   * Staff approves a Pending request: re-checks stock and decrements availableUnits.
   */
  function approveRequest(state, requestId) {
    const reqIdx = state.requests.findIndex((r) => r.id === requestId);
    if (reqIdx === -1) {
      return { ok: false, error: 'Request not found.' };
    }
    const target = state.requests[reqIdx];
    if (target.status !== STATUS.PENDING) {
      return { ok: false, error: `Cannot approve a request with status "${target.status}".` };
    }

    const eqIdx = state.equipment.findIndex((eq) => eq.id === target.itemId);
    if (eqIdx === -1) {
      return { ok: false, error: 'Equipment item not found in inventory.' };
    }
    const item = state.equipment[eqIdx];

    if (item.availableUnits < target.quantity) {
      return {
        ok: false,
        error: `Only ${item.availableUnits} units available, cannot approve`,
      };
    }

    const nextAvailable = Math.max(0, item.availableUnits - target.quantity);
    const nextEquipment = state.equipment.slice();
    nextEquipment[eqIdx] = { ...item, availableUnits: nextAvailable };

    const updatedReq = { ...target, status: STATUS.APPROVED };
    const nextRequests = state.requests.slice();
    nextRequests[reqIdx] = updatedReq;

    return {
      ok: true,
      request: updatedReq,
      state: { ...state, equipment: nextEquipment, requests: nextRequests },
    };
  }

  /**
   * Staff rejects a Pending request (no stock change).
   */
  function rejectRequest(state, requestId) {
    const reqIdx = state.requests.findIndex((r) => r.id === requestId);
    if (reqIdx === -1) {
      return { ok: false, error: 'Request not found.' };
    }
    const target = state.requests[reqIdx];
    if (target.status !== STATUS.PENDING) {
      return { ok: false, error: `Cannot reject a request with status "${target.status}".` };
    }

    const updatedReq = { ...target, status: STATUS.REJECTED };
    const nextRequests = state.requests.slice();
    nextRequests[reqIdx] = updatedReq;

    return {
      ok: true,
      request: updatedReq,
      state: { ...state, requests: nextRequests },
    };
  }

  /**
   * Staff marks an Approved request as Returned:
   * restores stock (clamped to totalUnits), sets returnedOn = getToday(), freezes final fine.
   */
  function returnRequest(state, requestId, nowDate) {
    const reqIdx = state.requests.findIndex((r) => r.id === requestId);
    if (reqIdx === -1) {
      return { ok: false, error: 'Request not found.' };
    }
    const target = state.requests[reqIdx];
    if (target.status !== STATUS.APPROVED) {
      return { ok: false, error: `Cannot return a request with status "${target.status}".` };
    }

    const eqIdx = state.equipment.findIndex((eq) => eq.id === target.itemId);
    if (eqIdx === -1) {
      return { ok: false, error: 'Equipment item not found in inventory.' };
    }
    const item = state.equipment[eqIdx];

    const today = getToday(state.settings, nowDate);
    const daysLate = Math.max(0, diffDays(target.returnDate, today));
    const finalFine = daysLate * RULES.FINE_PER_DAY_RS;

    const restoredUnits = Math.min(item.totalUnits, item.availableUnits + target.quantity);
    const nextEquipment = state.equipment.slice();
    nextEquipment[eqIdx] = { ...item, availableUnits: restoredUnits };

    const updatedReq = {
      ...target,
      status: STATUS.RETURNED,
      returnedOn: today,
      fine: finalFine,
    };
    const nextRequests = state.requests.slice();
    nextRequests[reqIdx] = updatedReq;

    return {
      ok: true,
      request: updatedReq,
      state: { ...state, equipment: nextEquipment, requests: nextRequests },
    };
  }

  /**
   * Set or reset simulatedToday in settings.
   */
  function setSimulatedDate(state, dateStr) {
    if (!isValidDateString(dateStr)) {
      return { ok: false, error: 'Please select a valid date (YYYY-MM-DD).' };
    }
    return {
      ok: true,
      state: {
        ...state,
        settings: { ...state.settings, simulatedToday: dateStr.trim() },
      },
    };
  }

  function resetSimulatedDate(state) {
    return {
      ok: true,
      state: {
        ...state,
        settings: { ...state.settings, simulatedToday: null },
      },
    };
  }

  /**
   * Filter equipment by search text, category, and availability.
   */
  function filterEquipment(equipmentList, { search = '', category = 'All', availableOnly = false } = {}) {
    const query = String(search).trim().toLowerCase();
    return (equipmentList || []).filter((item) => {
      if (query && !item.name.toLowerCase().includes(query)) return false;
      if (category && category !== 'All' && item.category !== category) return false;
      if (availableOnly && item.availableUnits <= 0) return false;
      return true;
    });
  }

  /**
   * Compute live lab dashboard metrics (Optional Enhancement #1).
   */
  function getDashboardStats(state, nowDate) {
    const today = getToday(state.settings, nowDate);
    const requests = state.requests || [];

    let unitsIssued = 0;
    let overdueCount = 0;
    let totalFineCollected = 0;
    const borrowCounts = {};

    for (const req of requests) {
      if (req.status === STATUS.APPROVED) {
        unitsIssued += Number(req.quantity) || 0;
        if (isRequestOverdue(req, today)) {
          overdueCount += 1;
        }
      }
      if (req.status === STATUS.RETURNED) {
        totalFineCollected += Number(req.fine) || 0;
      }
      if (req.status === STATUS.APPROVED || req.status === STATUS.RETURNED) {
        borrowCounts[req.itemName] = (borrowCounts[req.itemName] || 0) + (Number(req.quantity) || 0);
      }
    }

    let mostBorrowedItem = '—';
    let topUnits = 0;
    for (const [name, count] of Object.entries(borrowCounts)) {
      if (count > topUnits) {
        topUnits = count;
        mostBorrowedItem = `${name} (${count})`;
      }
    }

    return {
      unitsIssued,
      overdueCount,
      mostBorrowedItem,
      totalFineCollected,
    };
  }

  function escapeCsvCell(val) {
    const str = val === null || val === undefined ? '' : String(val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function requestsToCsv(requests, today) {
    const headers = [
      'Request ID',
      'Student Name',
      'Roll Number',
      'Item',
      'Quantity',
      'Borrow Date',
      'Return Date',
      'Status',
      'Overdue',
      'Fine (Rs.)',
      'Created On',
      'Returned On',
    ];
    const rows = [headers.map(escapeCsvCell).join(',')];

    for (const r of requests || []) {
      const overdue = isRequestOverdue(r, today) ? `Yes (${getOverdueDays(r, today)}d)` : 'No';
      const fine = getDisplayFine(r, today);
      rows.push(
        [
          r.id,
          r.studentName,
          r.rollNo,
          r.itemName,
          r.quantity,
          r.borrowDate,
          r.returnDate,
          r.status,
          overdue,
          fine,
          r.createdOn,
          r.returnedOn || '',
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }

    return rows.join('\n');
  }

  return {
    STATUS,
    VALID_STATUSES,
    RULES,
    SEED_EQUIPMENT,
    cloneSeedEquipment,
    formatLocalDate,
    isValidDateString,
    diffDays,
    addDays,
    getToday,
    normalizeRollNo,
    isActiveStatus,
    isRequestOverdue,
    getOverdueDays,
    getDisplayFine,
    getNextRequestId,
    validateBorrowRequest,
    createBorrowRequest,
    cancelRequest,
    approveRequest,
    rejectRequest,
    returnRequest,
    setSimulatedDate,
    resetSimulatedDate,
    filterEquipment,
    getDashboardStats,
    requestsToCsv,
  };
});
