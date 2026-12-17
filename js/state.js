(function (global) {
  "use strict";

  var STORAGE_KEY = "cashpilot_v1_data";
  var SESSION_KEY = "cashpilot_v1_session";

  function isoDaysAgo(daysAgo) {
    var d = new Date();
    d.setDate(d.getDate() - daysAgo);
    return d.toISOString().slice(0, 10);
  }

  function createZeroState() {
    return {
      settings: {
        businessName: "My Business",
        ownerName: "Sadham G",
        currencyCode: "INR",
        currencySymbol: "₹",
        openingCash: 0,
        fundLimit: 0,
        approvalThreshold: 0,
        receiptThreshold: 0
      },
      categories: [
        { id: "cat_office", name: "Office Supplies" },
        { id: "cat_travel", name: "Local Travel" },
        { id: "cat_meals", name: "Tea & Snacks" },
        { id: "cat_courier", name: "Courier & Postage" },
        { id: "cat_repairs", name: "Repairs & Maintenance" },
        { id: "cat_other", name: "Other" }
      ],
      transactions: []
    };
  }

  function createSampleState() {
    return {
      settings: {
        businessName: "Northstar Traders",
        ownerName: "Sadham G",
        currencyCode: "INR",
        currencySymbol: "₹",
        openingCash: 10000,
        fundLimit: 25000,
        approvalThreshold: 2000,
        receiptThreshold: 500
      },
      categories: [
        { id: "cat_office", name: "Office Supplies" },
        { id: "cat_travel", name: "Local Travel" },
        { id: "cat_meals", name: "Tea & Snacks" },
        { id: "cat_courier", name: "Courier & Postage" },
        { id: "cat_repairs", name: "Repairs & Maintenance" },
        { id: "cat_other", name: "Other" }
      ],
      transactions: [
        {
          id: "tx_101",
          date: isoDaysAgo(6),
          type: "cash_in",
          person: "Sadham G",
          categoryId: "",
          amount: 15000,
          purpose: "Cash box top-up from bank",
          receiptName: "",
          receiptData: "",
          status: "Approved",
          rejectionReason: "",
          createdAt: isoDaysAgo(6) + "T10:00:00Z"
        },
        {
          id: "tx_102",
          date: isoDaysAgo(4),
          type: "expense",
          person: "Sadham G",
          categoryId: "cat_office",
          amount: 1250,
          purpose: "Printer paper and pens",
          receiptName: "stationery_bill.jpg",
          receiptData: "",
          status: "Approved",
          rejectionReason: "",
          createdAt: isoDaysAgo(4) + "T11:30:00Z"
        },
        {
          id: "tx_103",
          date: isoDaysAgo(2),
          type: "expense",
          person: "Arjun",
          categoryId: "cat_meals",
          amount: 420,
          purpose: "Evening tea & snacks for staff",
          receiptName: "",
          receiptData: "",
          status: "Approved",
          rejectionReason: "",
          createdAt: isoDaysAgo(2) + "T17:15:00Z"
        },
        {
          id: "tx_104",
          date: isoDaysAgo(0),
          type: "expense",
          person: "Arjun",
          categoryId: "cat_repairs",
          amount: 3200,
          purpose: "Shop shutter lock repair",
          receiptName: "locksmith_receipt.pdf",
          receiptData: "",
          status: "Pending",
          rejectionReason: "",
          createdAt: isoDaysAgo(0) + "T12:10:00Z"
        }
      ]
    };
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        var initial = createZeroState();
        saveState(initial);
        return initial;
      }
      var parsed = JSON.parse(raw);
      var def = createZeroState();
      return {
        settings: Object.assign({}, def.settings, parsed.settings || {}),
        categories: Array.isArray(parsed.categories) && parsed.categories.length ? parsed.categories : def.categories,
        transactions: Array.isArray(parsed.transactions) ? parsed.transactions : def.transactions
      };
    } catch (err) {
      return createZeroState();
    }
  }

  function saveState(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      // Ignore storage quota errors
    }
  }

  function loadSession() {
    try {
      var raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (err) {
      return null;
    }
  }

  function saveSession(session) {
    try {
      if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      else localStorage.removeItem(SESSION_KEY);
    } catch (err) {
      // Ignore
    }
  }

  global.PettyState = {
    createZeroState: createZeroState,
    createSampleState: createSampleState,
    loadState: loadState,
    saveState: saveState,
    loadSession: loadSession,
    saveSession: saveSession
  };
})(window);
