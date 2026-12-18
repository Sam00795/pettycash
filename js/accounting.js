(function (global) {
  "use strict";

  function toPaise(rupees) {
    var num = Number(rupees);
    if (!isFinite(num)) return 0;
    return Math.round(num * 100);
  }

  function formatPaise(paise, settings) {
    var sym = (settings && settings.currencySymbol) || "₹";
    var code = (settings && settings.currencyCode) || "INR";
    var locale = code === "INR" ? "en-IN" : "en-US";
    var p = Math.round(Number(paise) || 0);
    var neg = p < 0;
    var absRupees = Math.abs(p) / 100;
    var hasPaise = (Math.abs(p) % 100) !== 0;
    var formatted = absRupees.toLocaleString(locale, {
      minimumFractionDigits: hasPaise ? 2 : 0,
      maximumFractionDigits: 2
    });
    return (neg ? "-" : "") + sym + " " + formatted;
  }

  function getAccount(state, accountId) {
    return state.accounts.find(function (a) { return a.id === accountId; }) || null;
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

  function computeLedger(state) {
    var balances = {};
    state.accounts.forEach(function (a) { balances[a.id] = 0; });

    var reversedIds = {};
    state.transactions.forEach(function (tx) {
      if (tx.type === "reversal" && tx.reversalOfId) {
        reversedIds[tx.reversalOfId] = tx.id;
      }
    });

    var today = global.PettyState.todayIST();
    var monthPrefix = today.slice(0, 7);

    var todayIncomePaise = 0;
    var todayExpensePaise = 0;
    var mtdIncomePaise = 0;
    var mtdExpensePaise = 0;

    var sorted = sortChronological(state.transactions);
    var rows = sorted.map(function (tx) {
      var amt = Math.round(Number(tx.amountPaise) || 0);
      var isReversed = Boolean(reversedIds[tx.id]);

      if (tx.type === "opening_balance" || tx.type === "income") {
        if (tx.toAccountId && balances.hasOwnProperty(tx.toAccountId)) {
          balances[tx.toAccountId] += amt;
        }
      } else if (tx.type === "expense") {
        if (tx.fromAccountId && balances.hasOwnProperty(tx.fromAccountId)) {
          balances[tx.fromAccountId] -= amt;
        }
      } else if (tx.type === "transfer") {
        if (tx.fromAccountId && balances.hasOwnProperty(tx.fromAccountId)) {
          balances[tx.fromAccountId] -= amt;
        }
        if (tx.toAccountId && balances.hasOwnProperty(tx.toAccountId)) {
          balances[tx.toAccountId] += amt;
        }
      } else if (tx.type === "reversal") {
        // Reversal swaps the original from/to effect
        if (tx.fromAccountId && balances.hasOwnProperty(tx.fromAccountId)) {
          balances[tx.fromAccountId] -= amt;
        }
        if (tx.toAccountId && balances.hasOwnProperty(tx.toAccountId)) {
          balances[tx.toAccountId] += amt;
        }
      }

      if (!isReversed && tx.type === "income") {
        if (tx.date === today) todayIncomePaise += amt;
        if (tx.date && tx.date.slice(0, 7) === monthPrefix) mtdIncomePaise += amt;
      } else if (!isReversed && tx.type === "expense") {
        if (tx.date === today) todayExpensePaise += amt;
        if (tx.date && tx.date.slice(0, 7) === monthPrefix) mtdExpensePaise += amt;
      }

      var totalAfter = 0;
      Object.keys(balances).forEach(function (k) { totalAfter += balances[k]; });

      return Object.assign({}, tx, {
        isReversed: isReversed,
        reversedById: reversedIds[tx.id] || null,
        runningTotalPaise: totalAfter
      });
    });

    var totalAvailablePaise = 0;
    Object.keys(balances).forEach(function (k) { totalAvailablePaise += balances[k]; });

    return {
      rows: rows,
      balances: balances,
      totalAvailablePaise: totalAvailablePaise,
      todayIncomePaise: todayIncomePaise,
      todayExpensePaise: todayExpensePaise,
      mtdIncomePaise: mtdIncomePaise,
      mtdExpensePaise: mtdExpensePaise,
      reversedIds: reversedIds
    };
  }

  function validateTransaction(draft, state) {
    var errors = [];
    var warnings = [];
    var amt = Math.round(Number(draft.amountPaise) || 0);

    if (amt <= 0) {
      errors.push("Amount must be greater than zero.");
      return { errors: errors, warnings: warnings };
    }
    if (!draft.date) errors.push("Date is required.");
    if (!draft.description) errors.push("Description is required.");

    var ledger = computeLedger(state);

    if (draft.type === "income") {
      if (!draft.toAccountId) errors.push("Destination account is required.");
      if (!draft.categoryId) errors.push("Income category is required.");
      var cat = getCategory(state, draft.categoryId);
      if (cat && cat.name.toLowerCase().indexOf("razorpay") !== -1) {
        warnings.push("Avoid double-counting Razorpay: only record if not already logged as an Order collection.");
      }
    } else if (draft.type === "expense") {
      if (!draft.fromAccountId) errors.push("Source account is required.");
      if (!draft.categoryId) errors.push("Expense category is required.");
      var srcAcc = getAccount(state, draft.fromAccountId);
      var currentBal = ledger.balances[draft.fromAccountId] || 0;
      if (srcAcc && currentBal - amt < 0) {
        if (!srcAcc.allowNegative) {
          errors.push("Insufficient balance in " + srcAcc.name + " (" + formatPaise(currentBal, state.settings) + " available).");
        } else {
          warnings.push("Overdraft warning: " + srcAcc.name + " will become negative (" + formatPaise(currentBal - amt, state.settings) + ").");
        }
      }
      if (Number(state.settings.receiptThresholdPaise) > 0 && amt > Number(state.settings.receiptThresholdPaise) && !draft.reference && !draft.attachmentUrl) {
        warnings.push("Receipt / reference recommended above " + formatPaise(state.settings.receiptThresholdPaise, state.settings) + ".");
      }
    } else if (draft.type === "transfer") {
      if (!draft.fromAccountId || !draft.toAccountId) {
        errors.push("Both source and destination accounts are required.");
      } else if (draft.fromAccountId === draft.toAccountId) {
        errors.push("Transfer source and destination accounts must be different.");
      } else {
        var fromAcc = getAccount(state, draft.fromAccountId);
        var fromBal = ledger.balances[draft.fromAccountId] || 0;
        if (fromAcc && fromBal - amt < 0) {
          if (!fromAcc.allowNegative) {
            errors.push("Insufficient balance in " + fromAcc.name + " (" + formatPaise(fromBal, state.settings) + " available).");
          } else {
            warnings.push("Overdraft warning: " + fromAcc.name + " will become negative.");
          }
        }
      }
    } else if (draft.type === "opening_balance") {
      if (!draft.toAccountId) errors.push("Account is required for opening balance.");
    }

    return { errors: errors, warnings: warnings };
  }

  function createReversalEntry(origTx, reason, actorName) {
    // Swap from/to so ledger math undoes the original entry cleanly
    var fromAcc = null;
    var toAcc = null;
    if (origTx.type === "income" || origTx.type === "opening_balance") {
      fromAcc = origTx.toAccountId;
    } else if (origTx.type === "expense") {
      toAcc = origTx.fromAccountId;
    } else if (origTx.type === "transfer") {
      fromAcc = origTx.toAccountId;
      toAcc = origTx.fromAccountId;
    }

    return {
      id: "tx_rev_" + Date.now(),
      type: "reversal",
      amountPaise: origTx.amountPaise,
      categoryId: origTx.categoryId || null,
      fromAccountId: fromAcc,
      toAccountId: toAcc,
      description: "Reversal of: " + origTx.description + " (" + reason + ")",
      counterparty: origTx.counterparty || "",
      reference: origTx.reference || "",
      date: global.PettyState.todayIST(),
      notes: "Reason: " + reason,
      attachmentUrl: "",
      reversalOfId: origTx.id,
      createdBy: actorName,
      createdAt: new Date().toISOString()
    };
  }

  function formatAccountNames(tx, state) {
    var fromAcc = tx.fromAccountId ? getAccount(state, tx.fromAccountId) : null;
    var toAcc = tx.toAccountId ? getAccount(state, tx.toAccountId) : null;
    if (tx.type === "transfer" || (tx.type === "reversal" && fromAcc && toAcc)) {
      return (fromAcc ? fromAcc.name : "?") + " → " + (toAcc ? toAcc.name : "?");
    }
    if (fromAcc) return fromAcc.name;
    if (toAcc) return toAcc.name;
    return "—";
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
    toPaise: toPaise,
    formatPaise: formatPaise,
    getAccount: getAccount,
    getCategory: getCategory,
    sortChronological: sortChronological,
    computeLedger: computeLedger,
    validateTransaction: validateTransaction,
    createReversalEntry: createReversalEntry,
    formatAccountNames: formatAccountNames,
    downloadCsv: downloadCsv
  };
})(window);
