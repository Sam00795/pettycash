(function (global) {
  "use strict";

  var STORAGE_KEY = "pettyflow_ledger_v5";
  var SESSION_KEY = "pettyflow_session_v1";

  function isoDaysAgo(daysAgo) {
    var d = new Date();
    d.setDate(d.getDate() - daysAgo);
    return d.toISOString().slice(0, 10);
  }

  function createZeroState() {
    return {
      settings: {
        companyName: "My Organization",
        fundName: "Petty Cash Fund",
        custodianName: "Sadham G",
        approverName: "Rajesh Menon",
        currencyCode: "INR",
        currencySymbol: "₹",
        imprestLimit: 0,
        openingFloat: 0,
        lowBalancePct: 0,
        approvalThreshold: 0
      },
      rules: {
        strictImprest: true,
        preventNegative: true,
        uniqueVouchers: true,
        detectSplit: true,
        maxSingleTx: 0,
        limitAction: "approval",
        receiptThreshold: 0,
        receiptAction: "flag",
        autoApproveMax: 0,
        voucherPrefix: "PCV",
        taxRate: 0,
        taxMode: "none",
        pettyCashGl: "1010 - Petty Cash on Hand",
        bankGl: "1000 - HDFC Operating Bank",
        taxGl: "2210 - Input GST",
        lockDate: ""
      },
      categories: [
        { id: "cat_office", name: "Office Supplies", glCode: "6110", monthlyCap: 0 },
        { id: "cat_travel", name: "Local Conveyance & Auto", glCode: "6210", monthlyCap: 0 },
        { id: "cat_courier", name: "Postage & Courier", glCode: "6140", monthlyCap: 0 },
        { id: "cat_meals", name: "Staff Tea & Refreshments", glCode: "6320", monthlyCap: 0 },
        { id: "cat_repairs", name: "Office Maintenance", glCode: "6410", monthlyCap: 0 },
        { id: "cat_misc", name: "Miscellaneous", glCode: "6900", monthlyCap: 0 }
      ],
      transactions: []
    };
  }

  function createSampleState() {
    return {
      settings: {
        companyName: "Northstar India Pvt. Ltd.",
        fundName: "HQ Petty Cash Imprest Fund",
        custodianName: "Sadham G",
        approverName: "Rajesh Menon",
        currencyCode: "INR",
        currencySymbol: "₹",
        imprestLimit: 50000,
        openingFloat: 50000,
        lowBalancePct: 25,
        approvalThreshold: 3000
      },
      rules: {
        strictImprest: true,
        preventNegative: true,
        uniqueVouchers: true,
        detectSplit: true,
        maxSingleTx: 5000,
        limitAction: "approval",
        receiptThreshold: 500,
        receiptAction: "flag",
        autoApproveMax: 3000,
        voucherPrefix: "PCV",
        taxRate: 18,
        taxMode: "inclusive",
        pettyCashGl: "1010 - Petty Cash on Hand",
        bankGl: "1000 - HDFC Operating Bank",
        taxGl: "2210 - Input GST",
        lockDate: ""
      },
      categories: [
        { id: "cat_office", name: "Office Supplies", glCode: "6110", monthlyCap: 15000 },
        { id: "cat_travel", name: "Local Conveyance & Auto", glCode: "6210", monthlyCap: 10000 },
        { id: "cat_courier", name: "Postage & Courier", glCode: "6140", monthlyCap: 8000 },
        { id: "cat_meals", name: "Staff Tea & Refreshments", glCode: "6320", monthlyCap: 12000 },
        { id: "cat_repairs", name: "Office Maintenance", glCode: "6410", monthlyCap: 10000 },
        { id: "cat_misc", name: "Miscellaneous", glCode: "6900", monthlyCap: 5000 }
      ],
      transactions: [
        {
          id: "tx_1001",
          voucher: "PCV-2026-0001",
          date: isoDaysAgo(14),
          type: "expense",
          payee: "Sadham G",
          categoryId: "cat_office",
          amount: 2450,
          method: "Cash Drawer",
          description: "A4 printer paper reams, files, and toner refill",
          receiptName: "stationery_bill_882.pdf",
          receiptData: "",
          status: "Approved",
          rejectionReason: "",
          flags: [],
          createdAt: isoDaysAgo(14) + "T10:15:00Z"
        },
        {
          id: "tx_1002",
          voucher: "PCV-2026-0002",
          date: isoDaysAgo(9),
          type: "expense",
          payee: "Arjun Verma",
          categoryId: "cat_courier",
          amount: 1180,
          method: "Cash Drawer",
          description: "Signed vendor agreement courier to Mumbai branch",
          receiptName: "dtdc_slip_441.jpg",
          receiptData: "",
          status: "Pending review",
          rejectionReason: "",
          flags: [],
          createdAt: isoDaysAgo(9) + "T14:20:00Z"
        },
        {
          id: "tx_1003",
          voucher: "PCV-2026-0003",
          date: isoDaysAgo(2),
          type: "expense",
          payee: "Sadham G",
          categoryId: "cat_repairs",
          amount: 5600,
          method: "Cash Drawer",
          description: "Reception LED panel & UPS battery replacement",
          receiptName: "lakshmi_elec_302.pdf",
          receiptData: "",
          status: "Pending approval",
          rejectionReason: "",
          flags: ["Above approval threshold (₹3,000.00)"],
          createdAt: isoDaysAgo(2) + "T15:05:00Z"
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
      var merged = {
        settings: Object.assign({}, def.settings, parsed.settings || {}),
        rules: Object.assign({}, def.rules, parsed.rules || {}),
        categories: Array.isArray(parsed.categories) && parsed.categories.length ? parsed.categories : def.categories,
        transactions: Array.isArray(parsed.transactions) ? parsed.transactions : def.transactions
      };
      if (typeof merged.settings.approvalThreshold === "undefined") {
        merged.settings.approvalThreshold = Number(merged.rules.autoApproveMax) || 0;
      }
      if (merged.settings.custodianName === "Sadhana K.") {
        merged.settings.custodianName = "Sadham G";
      }
      merged.transactions.forEach(function (tx) {
        if (tx.payee === "Sadhana K.") tx.payee = "Sadham G";
      });
      return merged;
    } catch (err) {
      return createZeroState();
    }
  }

  function saveState(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      // Ignore storage quota errors cleanly
    }
  }

  function loadSession() {
    try {
      var raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (parsed && parsed.name === "Sadhana K.") {
        parsed.name = "Sadham G";
        saveSession(parsed);
      }
      return parsed;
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
    createDefaultState: createZeroState,
    createSampleState: createSampleState,
    loadState: loadState,
    saveState: saveState,
    loadSession: loadSession,
    saveSession: saveSession
  };
})(window);
