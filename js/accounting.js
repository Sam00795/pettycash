(function (global) {
  "use strict";

  function round2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  }

  function formatMoney(amount, settings) {
    var sym = (settings && settings.currencySymbol) || "₹";
    var code = (settings && settings.currencyCode) || "INR";
    var locale = code === "INR" ? "en-IN" : "en-US";
    var num = Number(amount) || 0;
    var neg = num < 0;
    var formatted = Math.abs(num).toLocaleString(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
    return (neg ? "-" : "") + sym + formatted;
  }

  function getCategory(state, categoryId) {
    return state.categories.find(function (c) { return c.id === categoryId; }) || null;
  }

  function sortChronological(transactions) {
    return transactions.slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      return (a.createdAt || "") < (b.createdAt || "") ? -1 : 1;
    });
  }

  function computeSummary(state) {
    var sorted = sortChronological(state.transactions);
    var balance = Number(state.settings.openingCash) || 0;
    var totalCashIn = Number(state.settings.openingCash) || 0;
    var totalSpent = 0;
    var pendingAmount = 0;
    var pendingCount = 0;

    var rows = sorted.map(function (tx) {
      var amt = Number(tx.amount) || 0;
      var delta = 0;
      if (tx.status === "Approved") {
        if (tx.type === "expense") {
          delta = -amt;
          totalSpent = round2(totalSpent + amt);
        } else {
          delta = amt;
          totalCashIn = round2(totalCashIn + amt);
        }
      } else if (tx.status === "Pending") {
        pendingCount += 1;
        if (tx.type === "expense") pendingAmount = round2(pendingAmount + amt);
      }
      balance = round2(balance + delta);
      return Object.assign({}, tx, {
        delta: round2(delta),
        runningBalance: balance
      });
    });

    return {
      rows: rows,
      availableCash: balance,
      totalCashIn: totalCashIn,
      totalSpent: totalSpent,
      pendingAmount: pendingAmount,
      pendingCount: pendingCount
    };
  }

  /**
   * Simple v1 status routing:
   * - Cash In is always Approved.
   * - Expenses >= approvalThreshold (when > 0) go to Pending; otherwise Approved immediately.
   */
  function evaluateEntry(draft, state) {
    var s = state.settings;
    var warnings = [];
    var status = "Approved";
    var amount = Number(draft.amount) || 0;

    if (draft.type === "expense" && amount > 0) {
      var summary = computeSummary(state);
      if (summary.availableCash > 0 && amount > summary.availableCash) {
        warnings.push("Amount exceeds current available cash (" + formatMoney(summary.availableCash, s) + ").");
      }
      if (Number(s.receiptThreshold) > 0 && amount > Number(s.receiptThreshold) && !draft.receiptName) {
        warnings.push("Receipt recommended for expenses above " + formatMoney(s.receiptThreshold, s) + ".");
      }
      if (Number(s.approvalThreshold) > 0 && amount >= Number(s.approvalThreshold)) {
        status = "Pending";
        warnings.push("Above approval limit (" + formatMoney(s.approvalThreshold, s) + ") — marked Pending for owner approval.");
      }
    }

    return {
      status: status,
      warnings: warnings
    };
  }

  function escapeCsv(val) {
    var s = String(val == null ? "" : val);
    if (/[",\n]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function downloadCsv(filename, headers, rows) {
    var lines = [headers.map(escapeCsv).join(",")];
    rows.forEach(function (r) {
      lines.push(r.map(escapeCsv).join(","));
    });
    var blob = new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  global.PettyAccounting = {
    round2: round2,
    formatMoney: formatMoney,
    getCategory: getCategory,
    sortChronological: sortChronological,
    computeSummary: computeSummary,
    evaluateEntry: evaluateEntry,
    downloadCsv: downloadCsv
  };
})(window);
