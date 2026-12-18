(function (global) {
  "use strict";

  var State = global.PettyState;
  var Acc = global.PettyAccounting;

  var appState = State.loadState();
  var currentSession = State.loadSession();
  var currentView = "dashboard";
  var txPage = 1;
  var PAGE_SIZE = 15;
  var reportPreset = "today";

  function $(id) {
    return document.getElementById(id);
  }

  function esc(str) {
    return String(str == null ? "" : str).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }

  function isOwner() {
    return !currentSession || currentSession.role === "Owner";
  }

  function currentActor() {
    return (currentSession && currentSession.name) || appState.settings.ownerName || "Sadham G";
  }

  function showToast(message, type) {
    var container = $("toastContainer");
    var el = document.createElement("div");
    el.className = "toast" + (type ? " " + type : "");
    el.textContent = message;
    container.appendChild(el);
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 3400);
  }

  function logAudit(eventType, reason, txId) {
    appState.auditEvents.push({
      id: "aud_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      transactionId: txId || null,
      eventType: eventType,
      reason: reason || "",
      actor: currentActor(),
      createdAt: new Date().toISOString()
    });
  }

  function persistAndRender() {
    State.saveState(appState);
    renderAll();
  }

  /* ---------------- Auth & Role Guard ---------------- */

  function syncAuthVisibility() {
    var signedIn = Boolean(currentSession && currentSession.name);
    $("authScreen").hidden = signedIn;
    $("appShell").hidden = !signedIn;
    if (signedIn) {
      renderAll();
    } else {
      $("signInName").value = appState.settings.ownerName || "Sadham G";
    }
  }

  /* ---------------- Navigation ---------------- */

  function navigateTo(view) {
    currentView = view;

    document.querySelectorAll(".tab-btn").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-view") === view);
    });
    document.querySelectorAll(".view").forEach(function (sec) {
      sec.classList.toggle("active", sec.id === "view-" + view);
    });

    if (view === "add-transaction") {
      prepareAddForm();
    } else if (view === "reports") {
      applyReportPreset(reportPreset);
    }
    renderCurrentView();
  }

  /* ---------------- Chrome ---------------- */

  function renderChrome() {
    var s = appState.settings;
    var role = (currentSession && currentSession.role) || "Owner";

    $("utilityUserLabel").textContent = currentActor() + " · " + role;
    $("businessSubtitle").textContent = s.businessName || "Business cashbook";

    document.querySelectorAll(".currency-code").forEach(function (el) {
      el.textContent = s.currencyCode;
    });
  }

  /* ---------------- Dashboard ---------------- */

  function renderDashboard() {
    var ledger = Acc.computeLedger(appState);
    var s = appState.settings;

    $("dashTotalAvailable").textContent = Acc.formatPaise(ledger.totalAvailablePaise, s);

    var activeAccounts = appState.accounts.filter(function (a) { return a.isActive; });
    $("dashAccountsGrid").innerHTML = activeAccounts.map(function (acc) {
      var bal = ledger.balances[acc.id] || 0;
      return '<div class="stat-card">' +
        '<div class="stat-label">' + esc(acc.name) + '</div>' +
        '<div class="stat-value serif-num">' + Acc.formatPaise(bal, s) + '</div>' +
      '</div>';
    }).join("");

    $("dashTodayIncome").textContent = Acc.formatPaise(ledger.todayIncomePaise, s);
    $("dashTodayExpense").textContent = Acc.formatPaise(ledger.todayExpensePaise, s);

    var mtdNet = ledger.mtdIncomePaise - ledger.mtdExpensePaise;
    $("dashMtdStrip").innerHTML =
      '<span>Month-to-date income: <strong class="income-text">' + Acc.formatPaise(ledger.mtdIncomePaise, s) + '</strong></span>' +
      '<span>Month-to-date expense: <strong class="expense-text">' + Acc.formatPaise(ledger.mtdExpensePaise, s) + '</strong></span>' +
      '<span>Net operating: <strong>' + Acc.formatPaise(mtdNet, s) + '</strong></span>';

    var latest = ledger.rows.slice().reverse().slice(0, 10);
    var listEl = $("latestTransactionsList");
    if (!latest.length) {
      listEl.innerHTML = '<div class="empty-state">No transactions yet. Add your first one.</div>';
      return;
    }

    listEl.innerHTML = latest.map(function (tx) {
      var cat = tx.categoryId ? Acc.getCategory(appState, tx.categoryId) : null;
      var accText = Acc.formatAccountNames(tx, appState);
      var amtClass = tx.type === "income" || tx.type === "opening_balance"
        ? "income-text"
        : (tx.type === "expense" ? "expense-text" : "");
      var sign = tx.type === "income" || tx.type === "opening_balance" ? "+" : (tx.type === "expense" ? "-" : "");
      var badge = tx.isReversed
        ? '<span class="badge badge-warn">Reversed</span>'
        : (tx.type === "reversal" ? '<span class="badge badge-danger">Reversal</span>'
        : (tx.type === "transfer" ? '<span class="badge badge-neutral">Transfer</span>' : ""));

      return '<div class="tx-row-card" data-view-detail="' + esc(tx.id) + '">' +
        '<div>' +
          '<div class="tx-row-title">' + esc(tx.description) + '</div>' +
          '<div class="tx-row-sub">' + esc(tx.date + " · " + accText + (cat ? " · " + cat.name : "") + " · " + tx.createdBy) + '</div>' +
        '</div>' +
        '<div class="tx-row-right">' +
          '<span class="tx-row-amt ' + amtClass + '">' + sign + Acc.formatPaise(tx.amountPaise, s) + '</span>' +
          badge +
        '</div>' +
      '</div>';
    }).join("");
  }

  /* ---------------- Add Transaction ---------------- */

  function populateAccountAndCategorySelects() {
    var activeAccs = appState.accounts.filter(function (a) { return a.isActive; });
    var accOptions = activeAccs.map(function (a) {
      return '<option value="' + esc(a.id) + '">' + esc(a.name) + '</option>';
    }).join("");

    $("txFromAccount").innerHTML = accOptions;
    $("txToAccount").innerHTML = accOptions;
    if (activeAccs.length > 1) {
      $("txToAccount").value = activeAccs[1].id;
    }
    $("openAccount").innerHTML = accOptions;
    $("txAccountFilter").innerHTML = '<option value="all">All Accounts</option>' + accOptions;

    var allCats = appState.categories.filter(function (c) { return c.isActive; });
    $("txCategoryFilter").innerHTML = '<option value="all">All Categories</option>' + allCats.map(function (c) {
      return '<option value="' + esc(c.id) + '">' + esc(c.name) + '</option>';
    }).join("");

    syncAddCategoryDropdown();
  }

  function getSelectedTxType() {
    var checked = document.querySelector('input[name="txType"]:checked');
    return checked ? checked.value : "expense";
  }

  function syncAddCategoryDropdown() {
    var type = getSelectedTxType();
    if (type === "transfer") {
      $("txCategoryField").style.display = "none";
      $("txFromAccountField").style.display = "";
      $("txToAccountField").style.display = "";
      $("txFromAccountLabel").textContent = "From Account";
      $("txToAccountLabel").textContent = "To Account";
      return;
    }

    $("txCategoryField").style.display = "";
    if (type === "income") {
      $("txFromAccountField").style.display = "none";
      $("txToAccountField").style.display = "";
      $("txToAccountLabel").textContent = "Destination Account";
    } else {
      $("txFromAccountField").style.display = "";
      $("txToAccountField").style.display = "none";
      $("txFromAccountLabel").textContent = "Source Account";
    }

    var filtered = appState.categories.filter(function (c) {
      return c.isActive && c.kind === type;
    });
    $("txCategory").innerHTML = filtered.map(function (c) {
      return '<option value="' + esc(c.id) + '">' + esc(c.name) + '</option>';
    }).join("");
  }

  function prepareAddForm() {
    $("txAmount").value = "";
    $("txDescription").value = "";
    $("txCounterparty").value = "";
    $("txReference").value = "";
    $("txNotes").value = "";
    $("txDate").value = State.todayIST();
    syncAddCategoryDropdown();
    refreshAddFeedback();
  }

  function buildDraftFromForm() {
    var type = getSelectedTxType();
    return {
      type: type,
      amountPaise: Acc.toPaise($("txAmount").value),
      fromAccountId: (type === "expense" || type === "transfer") ? $("txFromAccount").value : null,
      toAccountId: (type === "income" || type === "transfer") ? $("txToAccount").value : null,
      categoryId: type === "transfer" ? null : $("txCategory").value,
      date: $("txDate").value,
      description: $("txDescription").value.trim(),
      counterparty: $("txCounterparty").value.trim(),
      reference: $("txReference").value.trim(),
      notes: $("txNotes").value.trim()
    };
  }

  function refreshAddFeedback() {
    var draft = buildDraftFromForm();
    if (draft.amountPaise <= 0 && !draft.description) {
      $("txRuleFeedback").innerHTML = "";
      return;
    }
    var res = Acc.validateTransaction(draft, appState);
    var html = [];
    res.errors.forEach(function (err) {
      html.push('<div class="alert alert-danger"><span>' + esc(err) + '</span></div>');
    });
    res.warnings.forEach(function (w) {
      html.push('<div class="alert alert-warning"><span>' + esc(w) + '</span></div>');
    });
    $("txRuleFeedback").innerHTML = html.join("");
  }

  function handleTransactionSubmit(e) {
    e.preventDefault();
    var draft = buildDraftFromForm();
    var res = Acc.validateTransaction(draft, appState);

    if (res.errors.length) {
      showToast(res.errors[0], "error");
      refreshAddFeedback();
      return;
    }

    if (draft.type === "transfer") {
      var fromAcc = Acc.getAccount(appState, draft.fromAccountId);
      var toAcc = Acc.getAccount(appState, draft.toAccountId);
      var msg = "Confirm transfer of " + Acc.formatPaise(draft.amountPaise, appState.settings) +
        " from " + (fromAcc ? fromAcc.name : "?") + " to " + (toAcc ? toAcc.name : "?") + "?";
      if (!confirm(msg)) return;
    }

    var newTx = Object.assign({}, draft, {
      id: "tx_" + Date.now(),
      reversalOfId: null,
      createdBy: currentActor(),
      createdAt: new Date().toISOString()
    });
    appState.transactions.push(newTx);
    logAudit("transaction_created", draft.type + ": " + draft.description, newTx.id);
    persistAndRender();

    var ledger = Acc.computeLedger(appState);
    var targetAccId = draft.toAccountId || draft.fromAccountId;
    var targetAcc = Acc.getAccount(appState, targetAccId);
    var balText = targetAcc
      ? targetAcc.name + " balance: " + Acc.formatPaise(ledger.balances[targetAccId] || 0, appState.settings)
      : "Total: " + Acc.formatPaise(ledger.totalAvailablePaise, appState.settings);

    showToast("Saved! " + balText);
    navigateTo("dashboard");
  }

  /* ---------------- Transactions History & Pagination ---------------- */

  function getFilteredRows() {
    var ledger = Acc.computeLedger(appState);
    var q = $("txSearchInput").value.trim().toLowerCase();
    var start = $("txStartFilter").value;
    var end = $("txEndFilter").value;
    var accFilter = $("txAccountFilter").value;
    var typeFilter = $("txTypeFilter").value;
    var catFilter = $("txCategoryFilter").value;

    return ledger.rows.filter(function (tx) {
      if (start && tx.date < start) return false;
      if (end && tx.date > end) return false;
      if (typeFilter !== "all" && tx.type !== typeFilter) return false;
      if (catFilter !== "all" && tx.categoryId !== catFilter) return false;
      if (accFilter !== "all" && tx.fromAccountId !== accFilter && tx.toAccountId !== accFilter) return false;
      if (q) {
        var cat = tx.categoryId ? Acc.getCategory(appState, tx.categoryId) : null;
        var hay = (tx.description + " " + (tx.reference || "") + " " + (tx.counterparty || "") + " " + (tx.notes || "") + " " + (cat ? cat.name : "")).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    }).slice().reverse();
  }

  function renderTransactionsTable() {
    var allRows = getFilteredRows();
    var s = appState.settings;
    var totalPages = Math.max(1, Math.ceil(allRows.length / PAGE_SIZE));
    if (txPage > totalPages) txPage = totalPages;

    var startIdx = (txPage - 1) * PAGE_SIZE;
    var pageRows = allRows.slice(startIdx, startIdx + PAGE_SIZE);

    var incTotal = 0;
    var expTotal = 0;
    allRows.forEach(function (tx) {
      if (tx.isReversed) return;
      if (tx.type === "income") incTotal += tx.amountPaise;
      else if (tx.type === "expense") expTotal += tx.amountPaise;
    });

    $("ledgerSummaryStrip").innerHTML =
      '<span>Matching: <strong>' + allRows.length + '</strong></span>' +
      '<span>Income: <strong class="income-text">' + Acc.formatPaise(incTotal, s) + '</strong></span>' +
      '<span>Expenses: <strong class="expense-text">' + Acc.formatPaise(expTotal, s) + '</strong></span>';

    var tbody = $("transactionsTableBody");
    if (!pageRows.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No transactions match your filters.</td></tr>';
    } else {
      tbody.innerHTML = pageRows.map(function (tx) {
        var cat = tx.categoryId ? Acc.getCategory(appState, tx.categoryId) : null;
        var accText = Acc.formatAccountNames(tx, appState);
        var amtCls = tx.type === "income" || tx.type === "opening_balance"
          ? "income-text"
          : (tx.type === "expense" ? "expense-text" : "");
        var sign = tx.type === "income" || tx.type === "opening_balance" ? "+" : (tx.type === "expense" ? "-" : "");
        var revTag = tx.isReversed ? ' <span class="badge badge-warn">Reversed</span>' : '';

        return '<tr>' +
          '<td>' + esc(tx.date) + '</td>' +
          '<td>' + esc(tx.type.replace("_", " ")) + revTag + '</td>' +
          '<td>' + esc(accText) + '</td>' +
          '<td><div>' + esc(tx.description) + '</div>' +
            (tx.reference ? '<div class="tx-row-sub">Ref: ' + esc(tx.reference) + '</div>' : '') + '</td>' +
          '<td>' + esc(cat ? cat.name : "—") + '</td>' +
          '<td class="num ' + amtCls + '">' + sign + Acc.formatPaise(tx.amountPaise, s) + '</td>' +
          '<td class="actions-col"><button class="action-chip" data-view-detail="' + esc(tx.id) + '">View</button></td>' +
        '</tr>';
      }).join("");
    }

    $("txPaginationBar").innerHTML =
      '<span>Page ' + txPage + ' of ' + totalPages + '</span>' +
      '<div class="filter-group">' +
        '<button type="button" class="btn btn-outline btn-sm" id="prevPageBtn"' + (txPage <= 1 ? ' disabled' : '') + '>Prev</button>' +
        '<button type="button" class="btn btn-outline btn-sm" id="nextPageBtn"' + (txPage >= totalPages ? ' disabled' : '') + '>Next</button>' +
      '</div>';
  }

  /* ---------------- Reports ---------------- */

  function applyReportPreset(preset) {
    reportPreset = preset;
    document.querySelectorAll("[data-report-preset]").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-report-preset") === preset);
    });

    var today = State.todayIST();
    if (preset === "today") {
      $("reportStartDate").value = today;
      $("reportEndDate").value = today;
    } else if (preset === "week") {
      var d = new Date(today + "T00:00:00+05:30");
      var day = d.getDay(); // 0=Sun
      var diff = day === 0 ? 6 : day - 1;
      d.setDate(d.getDate() - diff);
      $("reportStartDate").value = d.toISOString().slice(0, 10);
      $("reportEndDate").value = today;
    } else if (preset === "month") {
      $("reportStartDate").value = today.slice(0, 7) + "-01";
      $("reportEndDate").value = today;
    }
  }

  function getReportRows() {
    var ledger = Acc.computeLedger(appState);
    var start = $("reportStartDate").value;
    var end = $("reportEndDate").value;
    var onlyExpenses = $("reportOnlyExpenses").checked;

    return ledger.rows.filter(function (tx) {
      if (start && tx.date < start) return false;
      if (end && tx.date > end) return false;
      if (onlyExpenses && tx.type !== "expense") return false;
      return true;
    });
  }

  function renderReports() {
    var s = appState.settings;
    var ledger = Acc.computeLedger(appState);
    var rows = getReportRows();
    var onlyExpenses = $("reportOnlyExpenses").checked;

    // Income & Expense reports exclude transfers, opening balances, reversals, and reversed originals
    var incPaise = 0;
    var expPaise = 0;
    var frameSpendPaise = 0;
    var courierSpendPaise = 0;
    var orderCollPaise = 0;

    var catAgg = {};
    rows.forEach(function (tx) {
      if (tx.isReversed || tx.type === "transfer" || tx.type === "reversal" || tx.type === "opening_balance") return;
      if (tx.type === "income") {
        incPaise += tx.amountPaise;
      } else if (tx.type === "expense") {
        expPaise += tx.amountPaise;
      }

      var cat = tx.categoryId ? Acc.getCategory(appState, tx.categoryId) : null;
      var catName = cat ? cat.name : "Other";
      var key = tx.categoryId || "_other";
      if (!catAgg[key]) catAgg[key] = { name: catName, kind: tx.type, count: 0, totalPaise: 0 };
      catAgg[key].count += 1;
      catAgg[key].totalPaise += tx.amountPaise;

      if (tx.type === "expense" && catName.toLowerCase().indexOf("gemini") !== -1) frameSpendPaise += tx.amountPaise;
      if (tx.type === "expense" && (catName.toLowerCase().indexOf("courier") !== -1 || catName.toLowerCase().indexOf("india post") !== -1)) {
        courierSpendPaise += tx.amountPaise;
      }
      if (tx.type === "income" && catName.toLowerCase().indexOf("order") !== -1) orderCollPaise += tx.amountPaise;
    });

    var netOperating = incPaise - expPaise;
    $("cashSummaryList").innerHTML = [
      onlyExpenses ? "" : stmtRow("Income (excl. transfers & reversals)", Acc.formatPaise(incPaise, s)),
      stmtRow("Expenses (excl. transfers & reversals)", Acc.formatPaise(expPaise, s)),
      onlyExpenses ? "" : stmtRow("Net Operating Movement", Acc.formatPaise(netOperating, s), true)
    ].join("");

    var quickRows = [
      stmtRow("Gemini / Frames Spend", Acc.formatPaise(frameSpendPaise, s)),
      stmtRow("Courier / India Post Spend", Acc.formatPaise(courierSpendPaise, s)),
      onlyExpenses ? "" : stmtRow("Order Collections", Acc.formatPaise(orderCollPaise, s))
    ];
    appState.accounts.filter(function (a) { return a.isActive; }).forEach(function (acc) {
      quickRows.push(stmtRow("Current " + acc.name + " Balance", Acc.formatPaise(ledger.balances[acc.id] || 0, s)));
    });
    quickRows.push(stmtRow("Total Available Balance", Acc.formatPaise(ledger.totalAvailablePaise, s), true));
    $("quickTotalsList").innerHTML = quickRows.join("");

    var catList = Object.keys(catAgg).map(function (k) { return catAgg[k]; })
      .sort(function (a, b) { return b.totalPaise - a.totalPaise; });
    $("reportCategoryBody").innerHTML = catList.length
      ? catList.map(function (c) {
          return '<tr><td>' + esc(c.name) + '</td><td>' + esc(c.kind) + '</td><td class="num">' + c.count + '</td><td class="num"><strong>' + Acc.formatPaise(c.totalPaise, s) + '</strong></td></tr>';
        }).join("")
      : '<tr><td colspan="4" class="empty-state">No income/expense entries in this range.</td></tr>';

    // Monthly Comparison across all non-reversed income/expense
    var monthly = {};
    ledger.rows.forEach(function (tx) {
      if (tx.isReversed || (tx.type !== "income" && tx.type !== "expense")) return;
      var m = (tx.date || "").slice(0, 7);
      if (!m) return;
      if (!monthly[m]) monthly[m] = { month: m, inc: 0, exp: 0 };
      if (tx.type === "income") monthly[m].inc += tx.amountPaise;
      else monthly[m].exp += tx.amountPaise;
    });
    var months = Object.keys(monthly).sort().reverse();
    $("reportMonthlyBody").innerHTML = months.length
      ? months.map(function (m) {
          var row = monthly[m];
          var net = row.inc - row.exp;
          return '<tr><td>' + esc(m) + '</td>' +
            '<td class="num income-text">' + Acc.formatPaise(row.inc, s) + '</td>' +
            '<td class="num expense-text">' + Acc.formatPaise(row.exp, s) + '</td>' +
            '<td class="num"><strong>' + Acc.formatPaise(net, s) + '</strong></td></tr>';
        }).join("")
      : '<tr><td colspan="4" class="empty-state">No monthly data yet.</td></tr>';
  }

  function stmtRow(label, val, isTotal) {
    return '<div class="statement-row' + (isTotal ? " total" : "") + '"><span>' + esc(label) + '</span><span class="serif-num">' + esc(val) + '</span></div>';
  }

  /* ---------------- Accounting Rules & Audit ---------------- */

  function renderAuditTrail() {
    var el = $("auditEventsList");
    var events = appState.auditEvents.slice().reverse().slice(0, 25);
    if (!events.length) {
      el.innerHTML = '<div class="empty-state">No audit events recorded yet.</div>';
      return;
    }
    el.innerHTML = events.map(function (ev) {
      return '<div class="tx-row-card">' +
        '<div>' +
          '<div class="tx-row-title">' + esc(ev.eventType) + '</div>' +
          '<div class="tx-row-sub">' + esc(ev.reason || "—") + '</div>' +
        '</div>' +
        '<div class="tx-row-right">' +
          '<span class="badge badge-neutral">' + esc(ev.actor) + '</span>' +
          '<span class="tx-row-sub">' + esc((ev.createdAt || "").slice(0, 16).replace("T", " ")) + '</span>' +
        '</div>' +
      '</div>';
    }).join("");
  }

  /* ---------------- Settings (Owner Only for Mutations) ---------------- */

  function renderSettings() {
    var owner = isOwner();
    $("staffSettingsNotice").hidden = owner;

    var ledger = Acc.computeLedger(appState);
    var s = appState.settings;
    $("openDate").value = $("openDate").value || State.todayIST();

    $("accountsTableBody").innerHTML = appState.accounts.map(function (acc) {
      var bal = ledger.balances[acc.id] || 0;
      return '<tr>' +
        '<td><strong>' + esc(acc.name) + '</strong></td>' +
        '<td>' + esc(acc.type) + '</td>' +
        '<td><input type="checkbox" data-toggle-overdraft="' + esc(acc.id) + '"' + (acc.allowNegative ? ' checked' : '') + (!owner ? ' disabled' : '') + ' /></td>' +
        '<td class="num serif-num">' + Acc.formatPaise(bal, s) + '</td>' +
      '</tr>';
    }).join("");

    $("categoriesTableBody").innerHTML = appState.categories.map(function (c) {
      return '<tr>' +
        '<td><strong>' + esc(c.name) + '</strong></td>' +
        '<td>' + esc(c.kind) + '</td>' +
        '<td class="actions-col">' +
          (owner ? '<button class="action-chip danger" data-remove-cat="' + esc(c.id) + '">Remove</button>' : '—') +
        '</td>' +
      '</tr>';
    }).join("");

    $("setBusinessName").value = s.businessName;
    $("setOwnerName").value = s.ownerName;
    $("setCurrency").value = s.currencyCode + "|" + s.currencySymbol;
    $("setReceiptThreshold").value = (Number(s.receiptThresholdPaise) || 0) / 100;

    // Disable owner-only forms for Staff
    ["openingBalanceForm", "addAccountForm", "addCategoryForm", "settingsForm"].forEach(function (fid) {
      var form = $(fid);
      Array.prototype.forEach.call(form.elements, function (el) {
        el.disabled = !owner;
      });
    });
    $("loadSampleDataBtn").disabled = !owner;
    $("clearAllDataBtn").disabled = !owner;
  }

  /* ---------------- Detail & Reversal Modal ---------------- */

  function openDetailModal(txId) {
    var ledger = Acc.computeLedger(appState);
    var tx = ledger.rows.find(function (t) { return t.id === txId; });
    if (!tx) return;
    var s = appState.settings;
    var cat = tx.categoryId ? Acc.getCategory(appState, tx.categoryId) : null;

    $("detailModalBody").innerHTML =
      '<div class="detail-grid">' +
        '<div><div class="stat-label">Type</div><div><strong>' + esc(tx.type.replace("_", " ")) + '</strong>' + (tx.isReversed ? ' <span class="badge badge-warn">Reversed</span>' : '') + '</div></div>' +
        '<div><div class="stat-label">Amount</div><div class="serif-num" style="font-size:18px">' + Acc.formatPaise(tx.amountPaise, s) + '</div></div>' +
        '<div><div class="stat-label">Account(s)</div><div><strong>' + esc(Acc.formatAccountNames(tx, appState)) + '</strong></div></div>' +
        '<div><div class="stat-label">Date</div><div><strong>' + esc(tx.date) + '</strong></div></div>' +
        '<div><div class="stat-label">Category</div><div><strong>' + esc(cat ? cat.name : "—") + '</strong></div></div>' +
        '<div><div class="stat-label">Created by</div><div><strong>' + esc(tx.createdBy || "—") + '</strong></div></div>' +
      '</div>' +
      '<div><div class="stat-label">Description</div><div>' + esc(tx.description) + '</div></div>' +
      (tx.counterparty ? '<div style="margin-top:8px"><div class="stat-label">Counterparty</div><div>' + esc(tx.counterparty) + '</div></div>' : '') +
      (tx.reference ? '<div style="margin-top:8px"><div class="stat-label">Reference</div><div>' + esc(tx.reference) + '</div></div>' : '') +
      (tx.notes ? '<div style="margin-top:8px"><div class="stat-label">Notes</div><div>' + esc(tx.notes) + '</div></div>' : '');

    var bar = $("detailReviewBar");
    var canReverse = isOwner() && tx.type !== "reversal" && !tx.isReversed;
    if (canReverse) {
      bar.hidden = false;
      bar.innerHTML =
        '<input type="text" id="modalReverseReason" placeholder="Reason for reversing this entry (required)..." />' +
        '<div class="review-btn-row">' +
          '<button type="button" class="btn btn-danger btn-sm" data-reverse-tx="' + esc(tx.id) + '">Reverse Entry</button>' +
        '</div>';
    } else {
      bar.hidden = true;
      bar.innerHTML = "";
    }

    $("detailModal").hidden = false;
  }

  /* ---------------- Render Orchestration ---------------- */

  function renderCurrentView() {
    if (currentView === "dashboard") renderDashboard();
    else if (currentView === "add-transaction") refreshAddFeedback();
    else if (currentView === "transactions") renderTransactionsTable();
    else if (currentView === "reports") renderReports();
    else if (currentView === "accounting-rules") renderAuditTrail();
    else if (currentView === "settings") renderSettings();
  }

  function renderAll() {
    renderChrome();
    populateAccountAndCategorySelects();
    renderCurrentView();
  }

  /* ---------------- CSV Export (Exact PDF Columns) ---------------- */

  function exportCsvRows(filename, rows) {
    var s = appState.settings;
    Acc.downloadCsv(
      filename,
      ["date", "type", "amount", "account(s)", "category", "description", "reference", "created by"],
      rows.map(function (tx) {
        var cat = tx.categoryId ? Acc.getCategory(appState, tx.categoryId) : null;
        return [
          tx.date,
          tx.type,
          (tx.amountPaise / 100).toFixed(2) + " " + s.currencyCode,
          Acc.formatAccountNames(tx, appState),
          cat ? cat.name : "",
          tx.description,
          tx.reference || "",
          tx.createdBy || ""
        ];
      })
    );
    showToast("Exported CSV.");
  }

  /* ---------------- Events ---------------- */

  function bindEvents() {
    $("signInForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var name = $("signInName").value.trim();
      var role = $("signInRole").value;
      if (!name) return;
      currentSession = { name: name, role: role };
      State.saveSession(currentSession);
      syncAuthVisibility();
      navigateTo("dashboard");
    });

    $("signOutBtn").addEventListener("click", function () {
      currentSession = null;
      State.saveSession(null);
      syncAuthVisibility();
    });

    $("topExportBtn").addEventListener("click", function () {
      exportCsvRows("daily_wallet_ledger.csv", Acc.computeLedger(appState).rows.slice().reverse());
    });

    document.querySelectorAll(".tab-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        navigateTo(btn.getAttribute("data-view"));
      });
    });

    document.body.addEventListener("click", function (e) {
      var jump = e.target.closest("[data-view-jump]");
      if (jump) {
        navigateTo(jump.getAttribute("data-view-jump"));
        return;
      }

      var presetBtn = e.target.closest("[data-report-preset]");
      if (presetBtn) {
        applyReportPreset(presetBtn.getAttribute("data-report-preset"));
        renderReports();
        return;
      }

      var detailBtn = e.target.closest("[data-view-detail]");
      if (detailBtn) {
        openDetailModal(detailBtn.getAttribute("data-view-detail"));
        return;
      }

      var revBtn = e.target.closest("[data-reverse-tx]");
      if (revBtn) {
        if (!isOwner()) {
          showToast("Only Owner can reverse transactions.", "error");
          return;
        }
        var reason = ($("modalReverseReason") ? $("modalReverseReason").value : "").trim();
        if (!reason) {
          showToast("Please enter a reversal reason.", "error");
          if ($("modalReverseReason")) $("modalReverseReason").focus();
          return;
        }
        var orig = appState.transactions.find(function (t) { return t.id === revBtn.getAttribute("data-reverse-tx"); });
        if (!orig) return;
        if (!confirm("Reverse this " + orig.type + " entry (" + Acc.formatPaise(orig.amountPaise, appState.settings) + ")?")) return;

        var revEntry = Acc.createReversalEntry(orig, reason, currentActor());
        appState.transactions.push(revEntry);
        logAudit("reversal", "Reversed " + orig.id + ": " + reason, revEntry.id);
        $("detailModal").hidden = true;
        persistAndRender();
        showToast("Entry reversed. Original remains visible in history.", "warn");
        return;
      }

      if (e.target && e.target.id === "prevPageBtn") {
        if (txPage > 1) { txPage -= 1; renderTransactionsTable(); }
        return;
      }
      if (e.target && e.target.id === "nextPageBtn") {
        txPage += 1;
        renderTransactionsTable();
        return;
      }

      var removeCatBtn = e.target.closest("[data-remove-cat]");
      if (removeCatBtn) {
        if (!isOwner()) { showToast("Only Owner can manage categories.", "error"); return; }
        var cid = removeCatBtn.getAttribute("data-remove-cat");
        appState.categories = appState.categories.filter(function (c) { return c.id !== cid; });
        logAudit("category_removed", cid);
        persistAndRender();
        showToast("Category removed.");
        return;
      }

      var closeModalEl = e.target.closest("[data-close-modal]");
      if (closeModalEl) {
        $(closeModalEl.getAttribute("data-close-modal")).hidden = true;
      }
    });

    document.body.addEventListener("change", function (e) {
      var overdraftId = e.target && e.target.getAttribute("data-toggle-overdraft");
      if (overdraftId) {
        if (!isOwner()) return;
        var acc = Acc.getAccount(appState, overdraftId);
        if (acc) {
          acc.allowNegative = e.target.checked;
          logAudit("account_overdraft_toggle", acc.name + " allowNegative=" + acc.allowNegative);
          persistAndRender();
          showToast(acc.name + " overdraft " + (acc.allowNegative ? "enabled" : "disabled") + ".");
        }
      }
    });

    document.querySelectorAll('input[name="txType"]').forEach(function (radio) {
      radio.addEventListener("change", function () {
        syncAddCategoryDropdown();
        refreshAddFeedback();
      });
    });

    ["txAmount", "txFromAccount", "txToAccount", "txCategory", "txDescription", "txReference"].forEach(function (id) {
      $(id).addEventListener("input", refreshAddFeedback);
      $(id).addEventListener("change", refreshAddFeedback);
    });

    $("resetTxFormBtn").addEventListener("click", prepareAddForm);
    $("transactionForm").addEventListener("submit", handleTransactionSubmit);

    ["txSearchInput", "txStartFilter", "txEndFilter", "txAccountFilter", "txTypeFilter", "txCategoryFilter"].forEach(function (id) {
      $(id).addEventListener("input", function () { txPage = 1; renderTransactionsTable(); });
      $(id).addEventListener("change", function () { txPage = 1; renderTransactionsTable(); });
    });

    $("exportLedgerCsvBtn").addEventListener("click", function () {
      exportCsvRows("daily_wallet_filtered.csv", getFilteredRows());
    });

    $("exportReportCsvBtn").addEventListener("click", function () {
      exportCsvRows("daily_wallet_report.csv", getReportRows());
    });

    ["reportStartDate", "reportEndDate", "reportOnlyExpenses"].forEach(function (id) {
      $(id).addEventListener("change", function () {
        if (id !== "reportOnlyExpenses") applyReportPreset("custom");
        renderReports();
      });
    });
    $("printReportBtn").addEventListener("click", function () { window.print(); });

    $("openingBalanceForm").addEventListener("submit", function (e) {
      e.preventDefault();
      if (!isOwner()) { showToast("Only Owner can post opening balances.", "error"); return; }
      var draft = {
        type: "opening_balance",
        amountPaise: Acc.toPaise($("openAmount").value),
        fromAccountId: null,
        toAccountId: $("openAccount").value,
        categoryId: null,
        date: $("openDate").value,
        description: $("openNotes").value.trim() || "Owner-confirmed opening balance",
        counterparty: "",
        reference: "OPENING",
        notes: $("openNotes").value.trim()
      };
      var res = Acc.validateTransaction(draft, appState);
      if (res.errors.length) { showToast(res.errors[0], "error"); return; }
      var entry = Object.assign({}, draft, {
        id: "tx_open_" + Date.now(),
        reversalOfId: null,
        createdBy: currentActor(),
        createdAt: new Date().toISOString()
      });
      appState.transactions.push(entry);
      logAudit("opening_balance", draft.description + " (" + Acc.formatPaise(draft.amountPaise, appState.settings) + ")", entry.id);
      $("openAmount").value = "";
      $("openNotes").value = "";
      persistAndRender();
      showToast("Opening balance posted to ledger.");
    });

    $("addAccountForm").addEventListener("submit", function (e) {
      e.preventDefault();
      if (!isOwner()) return;
      var name = $("newAccName").value.trim();
      var type = $("newAccType").value;
      if (!name) return;
      appState.accounts.push({ id: "acc_" + Date.now(), name: name, type: type, isActive: true, allowNegative: false });
      logAudit("account_added", name + " (" + type + ")");
      $("newAccName").value = "";
      persistAndRender();
      showToast("Added account " + name + ".");
    });

    $("addCategoryForm").addEventListener("submit", function (e) {
      e.preventDefault();
      if (!isOwner()) return;
      var name = $("newCatName").value.trim();
      var kind = $("newCatKind").value;
      if (!name) return;
      appState.categories.push({ id: "cat_" + Date.now(), name: name, kind: kind, isActive: true });
      logAudit("category_added", name + " (" + kind + ")");
      $("newCatName").value = "";
      persistAndRender();
      showToast("Added category " + name + ".");
    });

    $("settingsForm").addEventListener("submit", function (e) {
      e.preventDefault();
      if (!isOwner()) return;
      var curr = $("setCurrency").value.split("|");
      appState.settings.businessName = $("setBusinessName").value.trim() || "Business cashbook";
      appState.settings.ownerName = $("setOwnerName").value.trim() || "Sadham G";
      appState.settings.currencyCode = curr[0] || "INR";
      appState.settings.currencySymbol = curr[1] || "₹";
      appState.settings.receiptThresholdPaise = Acc.toPaise($("setReceiptThreshold").value);
      logAudit("settings_updated", appState.settings.businessName);
      persistAndRender();
      showToast("Settings saved.");
    });

    $("exportBackupBtn").addEventListener("click", function () {
      var blob = new Blob([JSON.stringify(appState, null, 2)], { type: "application/json" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "dailywallet_backup_" + State.todayIST() + ".json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast("Downloaded JSON backup.");
    });

    $("importBackupInput").addEventListener("change", function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var parsed = JSON.parse(reader.result);
          if (!parsed || !parsed.settings || !Array.isArray(parsed.transactions)) throw new Error("Invalid");
          appState = parsed;
          persistAndRender();
          showToast("Backup restored.");
        } catch (err) {
          showToast("Invalid backup file.", "error");
        }
      };
      reader.readAsText(file);
      e.target.value = "";
    });

    $("loadSampleDataBtn").addEventListener("click", function () {
      if (!isOwner()) return;
      if (confirm("Load PDF sample workflow data (₹14,200 opening Cash + sample entries)?")) {
        appState = State.createSampleState();
        persistAndRender();
        showToast("Demo data loaded.");
      }
    });

    $("clearAllDataBtn").addEventListener("click", function () {
      if (!isOwner()) return;
      if (confirm("Reset everything back to zero?")) {
        appState = State.createZeroState();
        persistAndRender();
        showToast("Reset to zero.", "warn");
      }
    });
  }

  function init() {
    bindEvents();
    prepareAddForm();
    syncAuthVisibility();
  }

  document.addEventListener("DOMContentLoaded", init);
})(window);
