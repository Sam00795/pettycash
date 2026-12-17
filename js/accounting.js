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

  function isPendingStatus(status) {
    return status === "Pending review" || status === "Pending approval" || status === "Pending";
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

  /**
   * Computes running cash-on-hand balance.
   * Only Approved entries impact approved cash-on-hand totals.
   */
  function computeLedgerWithBalances(state) {
    var sorted = sortChronological(state.transactions);
    var balance = Number(state.settings.openingFloat) || 0;
    var rows = sorted.map(function (tx) {
      var delta = 0;
      if (tx.status === "Approved") {
        if (tx.type === "expense") delta = -Number(tx.amount);
        else if (tx.type === "replenishment" || tx.type === "adjustment") delta = Number(tx.amount);
      }
      balance = round2(balance + delta);
      return Object.assign({}, tx, {
        delta: round2(delta),
        runningBalance: balance
      });
    });
    return {
      rows: rows,
      currentBalance: balance
    };
  }

  function computeSummaryMetrics(state) {
    var ledger = computeLedgerWithBalances(state);
    var imprest = Number(state.settings.imprestLimit) || 0;
    var totalExpenses = 0;
    var totalReplenishments = 0;
    var pendingAmount = 0;
    var pendingCount = 0;
    var pendingReviewCount = 0;
    var pendingApprovalCount = 0;
    var missingReceipts = 0;

    ledger.rows.forEach(function (tx) {
      if (tx.status === "Approved") {
        if (tx.type === "expense") {
          totalExpenses = round2(totalExpenses + Number(tx.amount));
        } else if (tx.type === "replenishment") {
          totalReplenishments = round2(totalReplenishments + Number(tx.amount));
        }
      } else if (isPendingStatus(tx.status)) {
        pendingCount += 1;
        if (tx.status === "Pending review") pendingReviewCount += 1;
        else pendingApprovalCount += 1;
        if (tx.type === "expense") pendingAmount = round2(pendingAmount + Number(tx.amount));
      }

      if (tx.status !== "Rejected" && tx.type === "expense" && !tx.receiptName && Number(tx.amount) > Number(state.rules.receiptThreshold)) {
        missingReceipts += 1;
      }
    });

    var currentBalance = ledger.currentBalance;
    var replenishmentNeeded = Math.max(0, round2(imprest - currentBalance));
    var ratioPct = imprest > 0 ? Math.max(0, Math.min(100, Math.round((currentBalance / imprest) * 100))) : 0;
    var lowThresholdAmt = round2(imprest * ((Number(state.settings.lowBalancePct) || 0) / 100));

    var health = "healthy";
    if (imprest > 0) {
      if (currentBalance <= 0) health = "critical";
      else if (currentBalance <= lowThresholdAmt) health = "low";
    } else if (currentBalance < 0) {
      health = "critical";
    }

    return {
      rows: ledger.rows,
      currentBalance: currentBalance,
      imprestLimit: imprest,
      totalExpenses: totalExpenses,
      totalReplenishments: totalReplenishments,
      replenishmentNeeded: replenishmentNeeded,
      pendingCount: pendingCount,
      pendingReviewCount: pendingReviewCount,
      pendingApprovalCount: pendingApprovalCount,
      pendingAmount: pendingAmount,
      missingReceipts: missingReceipts,
      ratioPct: ratioPct,
      lowThresholdAmt: lowThresholdAmt,
      health: health
    };
  }

  function nextVoucherNumber(state) {
    var prefix = (state.rules.voucherPrefix || "PCV").trim().toUpperCase();
    var year = new Date().getFullYear();
    var pattern = new RegExp("^" + prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "-" + year + "-(\\d+)$", "i");
    var maxSeq = 0;
    state.transactions.forEach(function (tx) {
      var m = (tx.voucher || "").match(pattern);
      if (m) {
        var n = parseInt(m[1], 10);
        if (n > maxSeq) maxSeq = n;
      }
    });
    var next = String(maxSeq + 1).padStart(4, "0");
    return prefix + "-" + year + "-" + next;
  }

  function splitTax(grossAmount, rules) {
    var gross = round2(grossAmount);
    var rate = Number(rules.taxRate) || 0;
    if (rules.taxMode !== "inclusive" || rate <= 0) {
      return { net: gross, tax: 0, gross: gross };
    }
    var net = round2(gross / (1 + rate / 100));
    var tax = round2(gross - net);
    return { net: net, tax: tax, gross: gross };
  }

  function buildJournalLines(txData, state) {
    var rules = state.rules;
    var amount = Number(txData.amount) || 0;
    var lines = [];

    if (txData.type === "expense") {
      var cat = getCategory(state, txData.categoryId);
      var catLabel = cat ? (cat.glCode + " - " + cat.name) : "6900 - Expense";
      var split = splitTax(amount, rules);
      lines.push({ side: "DR", account: catLabel, amount: split.net });
      if (split.tax > 0) {
        lines.push({ side: "DR", account: rules.taxGl || "2210 - Input GST", amount: split.tax });
      }
      lines.push({ side: "CR", account: rules.pettyCashGl || "1010 - Petty Cash", amount: split.gross });
    } else if (txData.type === "replenishment") {
      lines.push({ side: "DR", account: rules.pettyCashGl || "1010 - Petty Cash", amount: round2(amount) });
      lines.push({ side: "CR", account: rules.bankGl || "1000 - Operating Bank", amount: round2(amount) });
    } else {
      if (amount >= 0) {
        lines.push({ side: "DR", account: rules.pettyCashGl || "1010 - Petty Cash", amount: round2(amount) });
        lines.push({ side: "CR", account: "3900 - Cash Over/Short & Float Adj.", amount: round2(amount) });
      } else {
        lines.push({ side: "DR", account: "6950 - Cash Short / Float Adj.", amount: round2(Math.abs(amount)) });
        lines.push({ side: "CR", account: rules.pettyCashGl || "1010 - Petty Cash", amount: round2(Math.abs(amount)) });
      }
    }
    return lines;
  }

  /**
   * Evaluates a draft transaction against Accounting Rules and Approval Threshold.
   * Under approval limit -> "Pending review"
   * Above approval limit -> "Pending approval"
   */
  function evaluateTransactionRules(draft, state, editingId) {
    var rules = state.rules;
    var metrics = computeSummaryMetrics(state);
    var blocks = [];
    var warnings = [];
    var flags = [];
    var suggestedStatus = draft.type === "expense" ? "Pending review" : "Approved";

    var amount = Number(draft.amount) || 0;
    var existingTx = editingId
      ? state.transactions.find(function (t) { return t.id === editingId; })
      : null;

    var availableCash = metrics.currentBalance;
    if (existingTx && existingTx.status === "Approved") {
      if (existingTx.type === "expense") availableCash = round2(availableCash + Number(existingTx.amount));
      else availableCash = round2(availableCash - Number(existingTx.amount));
    }

    if (rules.lockDate && draft.date && draft.date <= rules.lockDate) {
      blocks.push("Period locked on or before " + rules.lockDate + ". Choose a later date.");
    }

    if (rules.uniqueVouchers && draft.voucher) {
      var dup = state.transactions.some(function (t) {
        return t.id !== editingId && (t.voucher || "").trim().toLowerCase() === draft.voucher.trim().toLowerCase();
      });
      if (dup) {
        blocks.push("Duplicate voucher number '" + draft.voucher + "' is blocked by Accounting Rules.");
      }
    }

    if (draft.type !== "adjustment" && amount <= 0) {
      return { blocks: blocks, warnings: warnings, flags: flags, suggestedStatus: suggestedStatus };
    }
    if (draft.type === "adjustment" && amount === 0) {
      return { blocks: blocks, warnings: warnings, flags: flags, suggestedStatus: suggestedStatus };
    }

    if (draft.type === "expense") {
      var approvalThreshold = Number(state.settings.approvalThreshold) || Number(rules.autoApproveMax) || 0;

      if (rules.preventNegative && availableCash > 0 && amount > availableCash) {
        blocks.push(
          "Insufficient petty cash (" + formatMoney(availableCash, state.settings) +
          " available). Negative balance is disallowed."
        );
      }

      if (approvalThreshold > 0 && amount >= approvalThreshold) {
        suggestedStatus = "Pending approval";
        flags.push("Above approval threshold (" + formatMoney(approvalThreshold, state.settings) + ")");
        warnings.push("Above approval limit (" + formatMoney(approvalThreshold, state.settings) + ") → routed to Pending approval.");
      } else {
        suggestedStatus = "Pending review";
      }

      if (Number(rules.maxSingleTx) > 0 && amount > Number(rules.maxSingleTx)) {
        var limitMsg = "Exceeds single-transaction limit (" + formatMoney(rules.maxSingleTx, state.settings) + ")";
        flags.push(limitMsg);
        if (rules.limitAction === "block") {
          blocks.push(limitMsg + ". Transaction blocked.");
        } else {
          warnings.push(limitMsg + ".");
        }
      }

      if (!draft.receiptName && amount > Number(rules.receiptThreshold)) {
        var rcMsg = "Missing receipt above " + formatMoney(rules.receiptThreshold, state.settings);
        flags.push(rcMsg);
        if (rules.receiptAction === "block") {
          blocks.push(rcMsg + ". Attach a receipt to post.");
        } else {
          warnings.push(rcMsg + ".");
        }
      }

      if (rules.detectSplit && draft.payee && draft.date && Number(rules.maxSingleTx) > 0) {
        var sameDaySum = amount;
        state.transactions.forEach(function (t) {
          if (
            t.id !== editingId &&
            t.status !== "Rejected" &&
            t.type === "expense" &&
            t.date === draft.date &&
            t.payee.trim().toLowerCase() === draft.payee.trim().toLowerCase()
          ) {
            sameDaySum += Number(t.amount);
          }
        });
        if (sameDaySum > amount && sameDaySum > Number(rules.maxSingleTx)) {
          var splitMsg = "Potential split transaction: same-day total for " + draft.payee + " is " + formatMoney(sameDaySum, state.settings);
          flags.push(splitMsg);
          warnings.push(splitMsg);
        }
      }

      var cat = getCategory(state, draft.categoryId);
      if (cat && Number(cat.monthlyCap) > 0 && draft.date) {
        var ym = draft.date.slice(0, 7);
        var monthSpend = amount;
        state.transactions.forEach(function (t) {
          if (
            t.id !== editingId &&
            t.status !== "Rejected" &&
            t.type === "expense" &&
            t.categoryId === cat.id &&
            t.date.slice(0, 7) === ym
          ) {
            monthSpend += Number(t.amount);
          }
        });
        if (monthSpend > Number(cat.monthlyCap)) {
          var capMsg = cat.name + " monthly cap (" + formatMoney(cat.monthlyCap, state.settings) + ") exceeded (" + formatMoney(monthSpend, state.settings) + ")";
          flags.push(capMsg);
          warnings.push(capMsg);
        }
      }
    }

    if (draft.type === "replenishment" && rules.strictImprest && Number(state.settings.imprestLimit) > 0) {
      var maxAllowedTopUp = Math.max(0, round2(Number(state.settings.imprestLimit) - availableCash));
      if (amount > maxAllowedTopUp) {
        blocks.push(
          "Strict Imprest Mode: maximum replenishment allowed is " +
          formatMoney(maxAllowedTopUp, state.settings) +
          " to restore float to " + formatMoney(state.settings.imprestLimit, state.settings) + "."
        );
      }
    }

    return {
      blocks: blocks,
      warnings: warnings,
      flags: flags,
      suggestedStatus: suggestedStatus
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
    isPendingStatus: isPendingStatus,
    getCategory: getCategory,
    sortChronological: sortChronological,
    computeLedgerWithBalances: computeLedgerWithBalances,
    computeSummaryMetrics: computeSummaryMetrics,
    nextVoucherNumber: nextVoucherNumber,
    splitTax: splitTax,
    buildJournalLines: buildJournalLines,
    evaluateTransactionRules: evaluateTransactionRules,
    downloadCsv: downloadCsv
  };
})(window);
