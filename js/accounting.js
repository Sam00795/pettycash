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
    var abs = Math.abs(num);
    var hasDecimals = Math.abs(abs - Math.round(abs)) > 0.001;
    var formatted = abs.toLocaleString(locale, {
      minimumFractionDigits: hasDecimals ? 2 : 0,
      maximumFractionDigits: 2
    });
    return (neg ? "-" : "") + sym + " " + formatted;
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
    var cashBal = Number(state.settings.openingCash) || 0;
    var sliceBal = Number(state.settings.openingSlice) || 0;
    var totalBal = round2(cashBal + sliceBal);

    var todayStr = new Date().toISOString().slice(0, 10);
    var todayIncome = 0;
    var todayExpense = 0;
    var totalCashIn = round2(cashBal + sliceBal);
    var totalSpent = 0;
    var pendingAmount = 0;
    var pendingCount = 0;

    var rows = sorted.map(function (tx) {
      var amt = Number(tx.amount) || 0;
      var ch = tx.channel === "Slice" ? "Slice" : "Cash";
      var delta = 0;

      if (tx.status === "Approved") {
        if (tx.type === "expense") {
          delta = -amt;
          totalSpent = round2(totalSpent + amt);
          if (tx.date === todayStr) todayExpense = round2(todayExpense + amt);
          if (ch === "Slice") sliceBal = round2(sliceBal - amt);
          else cashBal = round2(cashBal - amt);
        } else {
          delta = amt;
          totalCashIn = round2(totalCashIn + amt);
          if (tx.date === todayStr) todayIncome = round2(todayIncome + amt);
          if (ch === "Slice") sliceBal = round2(sliceBal + amt);
          else cashBal = round2(cashBal + amt);
        }
      } else if (tx.status === "Pending") {
        pendingCount += 1;
        if (tx.type === "expense") pendingAmount = round2(pendingAmount + amt);
      }

      totalBal = round2(cashBal + sliceBal);
      return Object.assign({}, tx, {
        channel: ch,
        delta: round2(delta),
        runningBalance: totalBal
      });
    });

    return {
      rows: rows,
      totalAvailable: totalBal,
      cashBalance: cashBal,
      sliceBalance: sliceBal,
      todayIncome: todayIncome,
      todayExpense: todayExpense,
      totalCashIn: totalCashIn,
      totalSpent: totalSpent,
      pendingAmount: pendingAmount,
      pendingCount: pendingCount
    };
  }

  function evaluateEntry(draft, state) {
    var s = state.settings;
    var warnings = [];
    var status = "Approved";
    var amount = Number(draft.amount) || 0;

    if (draft.type === "expense" && amount > 0) {
      var summary = computeSummary(state);
      var chBal = draft.channel === "Slice" ? summary.sliceBalance : summary.cashBalance;
      if (chBal > 0 && amount > chBal) {
        warnings.push("Amount exceeds current " + draft.channel + " balance (" + formatMoney(chBal, s) + ").");
      }
      if (Number(s.receiptThreshold) > 0 && amount > Number(s.receiptThreshold) && !draft.receiptName) {
        warnings.push("Receipt recommended above " + formatMoney(s.receiptThreshold, s) + ".");
      }
      if (Number(s.approvalThreshold) > 0 && amount >= Number(s.approvalThreshold)) {
        status = "Pending";
        warnings.push("Above approval limit (" + formatMoney(s.approvalThreshold, s) + ") — marked Pending for approval.");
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
