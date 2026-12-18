(function (global) {
  "use strict";

  var STORAGE_KEY = "dailywallet_ledger_v1";
  var SESSION_KEY = "dailywallet_session_v1";

  function todayIST() {
    // Asia/Kolkata local YYYY-MM-DD
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
      }).format(new Date());
    } catch (e) {
      return new Date().toISOString().slice(0, 10);
    }
  }

  function createZeroState() {
    return {
      settings: {
        businessName: "Business cashbook",
        ownerName: "Sadham G",
        currencyCode: "INR",
        currencySymbol: "₹",
        receiptThresholdPaise: 50000
      },
      accounts: [
        { id: "acc_cash", name: "Cash", type: "cash", isActive: true, allowNegative: false },
        { id: "acc_slice", name: "Slice", type: "bank", isActive: true, allowNegative: false }
      ],
      categories: [
        // Income
        { id: "cat_inc_order", name: "Order collection", kind: "income", isActive: true },
        { id: "cat_inc_razorpay", name: "Razorpay settlement", kind: "income", isActive: true },
        { id: "cat_inc_other", name: "Other income", kind: "income", isActive: true },
        // Expenses
        { id: "cat_exp_gemini", name: "Gemini / Frames", kind: "expense", isActive: true },
        { id: "cat_exp_books", name: "Books / Printing", kind: "expense", isActive: true },
        { id: "cat_exp_courier", name: "Courier / India Post", kind: "expense", isActive: true },
        { id: "cat_exp_travel", name: "Transport / Travel", kind: "expense", isActive: true },
        { id: "cat_exp_petrol", name: "Petrol", kind: "expense", isActive: true },
        { id: "cat_exp_office", name: "Office / DIY props", kind: "expense", isActive: true },
        { id: "cat_exp_rnd", name: "R&D / 3D printing", kind: "expense", isActive: true },
        { id: "cat_exp_food", name: "Food / Tea", kind: "expense", isActive: true },
        { id: "cat_exp_elec", name: "Electrical / Maintenance", kind: "expense", isActive: true },
        { id: "cat_exp_ads", name: "Advertising / Marketing", kind: "expense", isActive: true },
        { id: "cat_exp_sw", name: "Software / Subscriptions", kind: "expense", isActive: true },
        { id: "cat_exp_ro", name: "RO / Equipment", kind: "expense", isActive: true },
        { id: "cat_exp_other", name: "Other expense", kind: "expense", isActive: true }
      ],
      transactions: [],
      auditEvents: []
    };
  }

  function createSampleState() {
    var s = createZeroState();
    var today = todayIST();
    s.transactions = [
      {
        id: "tx_open_cash",
        type: "opening_balance",
        amountPaise: 1420000, // ₹14,200
        categoryId: null,
        fromAccountId: null,
        toAccountId: "acc_cash",
        description: "Owner-confirmed opening Cash balance",
        counterparty: "",
        reference: "OPEN-1",
        date: "2026-12-01",
        notes: "Ledger start",
        reversalOfId: null,
        createdBy: "Sadham G",
        createdAt: "2026-12-01T09:00:00+05:30"
      },
      {
        id: "tx_demo_1",
        type: "income",
        amountPaise: 69900, // ₹699
        categoryId: "cat_inc_order",
        fromAccountId: null,
        toAccountId: "acc_slice",
        description: "699 added for order",
        counterparty: "Customer",
        reference: "ORD-101",
        date: today,
        notes: "",
        reversalOfId: null,
        createdBy: "Sadham G",
        createdAt: today + "T10:15:00+05:30"
      },
      {
        id: "tx_demo_2",
        type: "expense",
        amountPaise: 50000, // ₹500
        categoryId: "cat_exp_gemini",
        fromAccountId: "acc_cash",
        toAccountId: null,
        description: "Gemini frames – restock",
        counterparty: "Vendor",
        reference: "",
        date: today,
        notes: "",
        reversalOfId: null,
        createdBy: "Sadham G",
        createdAt: today + "T11:30:00+05:30"
      },
      {
        id: "tx_demo_3",
        type: "expense",
        amountPaise: 53000, // ₹530
        categoryId: "cat_exp_courier",
        fromAccountId: "acc_cash",
        toAccountId: null,
        description: "Professional Couriers – 4 orders",
        counterparty: "Professional Couriers",
        reference: "4 orders",
        date: today,
        notes: "4 orders",
        reversalOfId: null,
        createdBy: "Sadham G",
        createdAt: today + "T14:00:00+05:30"
      },
      {
        id: "tx_demo_4",
        type: "transfer",
        amountPaise: 100000, // ₹1,000
        categoryId: null,
        fromAccountId: "acc_cash",
        toAccountId: "acc_slice",
        description: "1000 transferred from Cash to Slice",
        counterparty: "",
        reference: "TRF-01",
        date: today,
        notes: "",
        reversalOfId: null,
        createdBy: "Sadham G",
        createdAt: today + "T15:00:00+05:30"
      }
    ];
    return s;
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
        accounts: Array.isArray(parsed.accounts) && parsed.accounts.length ? parsed.accounts : def.accounts,
        categories: Array.isArray(parsed.categories) && parsed.categories.length ? parsed.categories : def.categories,
        transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
        auditEvents: Array.isArray(parsed.auditEvents) ? parsed.auditEvents : []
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
    todayIST: todayIST,
    createZeroState: createZeroState,
    createSampleState: createSampleState,
    loadState: loadState,
    saveState: saveState,
    loadSession: loadSession,
    saveSession: saveSession
  };
})(window);
