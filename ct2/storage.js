/**
 * LabKit — Defensive localStorage Persistence Layer
 *
 * Handles initial seeding on first load, safe JSON parsing,
 * schema sanitization, and fallback if localStorage is unavailable or corrupted.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./logic.js'));
  } else {
    root.LabKitStorage = factory(root.LabKitLogic);
  }
})(typeof self !== 'undefined' ? self : this, function (Logic) {
  'use strict';

  const STORAGE_KEYS = Object.freeze({
    EQUIPMENT: 'labkit_equipment_v1',
    REQUESTS: 'labkit_requests_v1',
    SETTINGS: 'labkit_settings_v1',
    SEEDED: 'labkit_seeded_v1',
  });

  function safeGetItem(storage, key) {
    try {
      return storage.getItem(key);
    } catch (_err) {
      return null;
    }
  }

  function safeSetItem(storage, key, value) {
    try {
      storage.setItem(key, value);
      return true;
    } catch (_err) {
      return false;
    }
  }

  function sanitizeEquipmentList(raw) {
    if (!Array.isArray(raw) || raw.length === 0) return null;
    const cleaned = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      if (typeof item.id !== 'string' || typeof item.name !== 'string') continue;
      const total = Math.max(0, Math.floor(Number(item.totalUnits) || 0));
      const avail = Math.min(total, Math.max(0, Math.floor(Number(item.availableUnits) || 0)));
      cleaned.push({
        id: item.id,
        name: item.name,
        category: typeof item.category === 'string' && item.category.trim() ? item.category : 'General',
        totalUnits: total,
        availableUnits: avail,
      });
    }
    return cleaned.length > 0 ? cleaned : null;
  }

  function sanitizeRequestsList(raw) {
    if (!Array.isArray(raw)) return [];
    const cleaned = [];
    for (const r of raw) {
      if (!r || typeof r !== 'object') continue;
      if (typeof r.id !== 'string' || typeof r.itemId !== 'string') continue;
      const status = Logic.VALID_STATUSES.has(r.status) ? r.status : Logic.STATUS.PENDING;
      const quantity = Math.max(1, Math.floor(Number(r.quantity) || 1));
      const fine = Math.max(0, Number(r.fine) || 0);
      cleaned.push({
        id: r.id,
        studentName: typeof r.studentName === 'string' ? r.studentName : 'Unknown',
        rollNo: Logic.normalizeRollNo(r.rollNo),
        itemId: r.itemId,
        itemName: typeof r.itemName === 'string' ? r.itemName : '',
        quantity,
        borrowDate: Logic.isValidDateString(r.borrowDate) ? r.borrowDate : '',
        returnDate: Logic.isValidDateString(r.returnDate) ? r.returnDate : '',
        status,
        createdOn: Logic.isValidDateString(r.createdOn) ? r.createdOn : '',
        returnedOn: Logic.isValidDateString(r.returnedOn) ? r.returnedOn : null,
        fine,
      });
    }
    return cleaned;
  }

  function sanitizeSettings(raw) {
    const defaults = {
      simulatedToday: null,
      lastRollNo: '',
      darkMode: false,
    };
    if (!raw || typeof raw !== 'object') return defaults;
    return {
      simulatedToday: Logic.isValidDateString(raw.simulatedToday) ? raw.simulatedToday.trim() : null,
      lastRollNo: typeof raw.lastRollNo === 'string' ? Logic.normalizeRollNo(raw.lastRollNo) : '',
      darkMode: Boolean(raw.darkMode),
    };
  }

  /**
   * Load application state from storage. Seeds 12 sample items ONLY on first load
   * (or recovers gracefully if storage was corrupted).
   */
  function loadState(storageObj) {
    const storage = storageObj || (typeof window !== 'undefined' ? window.localStorage : null);
    const warnings = [];

    if (!storage) {
      return {
        state: {
          equipment: Logic.cloneSeedEquipment(),
          requests: [],
          settings: sanitizeSettings(null),
        },
        warnings: ['localStorage unavailable; running in memory for this session.'],
      };
    }

    const seededFlag = safeGetItem(storage, STORAGE_KEYS.SEEDED);
    const rawEq = safeGetItem(storage, STORAGE_KEYS.EQUIPMENT);
    const rawReq = safeGetItem(storage, STORAGE_KEYS.REQUESTS);
    const rawSet = safeGetItem(storage, STORAGE_KEYS.SETTINGS);

    let equipment = null;
    if (rawEq !== null) {
      try {
        equipment = sanitizeEquipmentList(JSON.parse(rawEq));
        if (!equipment) warnings.push('Stored equipment data was invalid and reset to defaults.');
      } catch (_err) {
        warnings.push('Corrupted equipment storage detected; restored default inventory.');
      }
    }

    let requests = [];
    if (rawReq !== null) {
      try {
        const parsedReq = JSON.parse(rawReq);
        if (Array.isArray(parsedReq)) {
          requests = sanitizeRequestsList(parsedReq);
        } else {
          warnings.push('Stored requests data was invalid; cleared corrupted entries.');
        }
      } catch (_err) {
        warnings.push('Corrupted request history detected; reset request list.');
      }
    }

    let settings = sanitizeSettings(null);
    if (rawSet !== null) {
      try {
        settings = sanitizeSettings(JSON.parse(rawSet));
      } catch (_err) {
        warnings.push('Corrupted settings detected; restored defaults.');
      }
    }

    // Seed 12 sample items only on first load (when storage is empty) or recovery
    if (!equipment) {
      equipment = Logic.cloneSeedEquipment();
      if (!seededFlag || warnings.length > 0) {
        safeSetItem(storage, STORAGE_KEYS.EQUIPMENT, JSON.stringify(equipment));
        safeSetItem(storage, STORAGE_KEYS.REQUESTS, JSON.stringify(requests));
        safeSetItem(storage, STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
        safeSetItem(storage, STORAGE_KEYS.SEEDED, '1');
      }
    } else if (!seededFlag) {
      safeSetItem(storage, STORAGE_KEYS.SEEDED, '1');
    }

    return {
      state: { equipment, requests, settings },
      warnings,
    };
  }

  function saveState(state, storageObj) {
    const storage = storageObj || (typeof window !== 'undefined' ? window.localStorage : null);
    if (!storage) return false;
    const ok1 = safeSetItem(storage, STORAGE_KEYS.EQUIPMENT, JSON.stringify(state.equipment));
    const ok2 = safeSetItem(storage, STORAGE_KEYS.REQUESTS, JSON.stringify(state.requests));
    const ok3 = safeSetItem(storage, STORAGE_KEYS.SETTINGS, JSON.stringify(state.settings));
    safeSetItem(storage, STORAGE_KEYS.SEEDED, '1');
    return ok1 && ok2 && ok3;
  }

  return {
    STORAGE_KEYS,
    loadState,
    saveState,
    sanitizeEquipmentList,
    sanitizeRequestsList,
    sanitizeSettings,
  };
});
