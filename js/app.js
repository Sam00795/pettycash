(function (global) {
  "use strict";

  var State = global.PettyState;
  var Acc = global.PettyAccounting;

  var appState = State.loadState();
  var currentSession = State.loadSession();
  var currentView = "dashboard";
  var homeTabFilter = "all";
  var pendingReceipt = { name: "", data: "" };

  var VIEW_META = {
    "dashboard": "Dashboard",
    "add-transaction": "New transaction",
    "transactions": "Transactions",
    "reports": "Reports",
    "accounting-rules": "Accounting rules",
    "settings": "Settings"
  };

  function $(id) {
    return document.getElementById(id);
  }

  function esc(str) {
    return String(str == null ? "" : str).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }

  function showToast(message, type) {
    var container = $("toastContainer");
    var el = document.createElement("div");
    el.className = "toast" + (type ? " " + type : "");
    el.textContent = message;
    container.appendChild(el);
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 3000);
  }

  function persistAndRender() {
    State.saveState(appState);
    renderAll();
  }

  /* ---------------- Sign In / Session ---------------- */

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
    if (!VIEW_META[view]) return;
    currentView = view;

    document.querySelectorAll(".nav-item").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-view") === view);
    });
    document.querySelectorAll(".view").forEach(function (sec) {
      sec.classList.toggle("active", sec.id === "view-" + view);
    });

    $("pageTitle").textContent = VIEW_META[view];
    $("subpageHeader").hidden = (view === "dashboard");
    $("sidebar").classList.remove("open");

    if (view === "add-transaction" && !$("txEditId").value) {
      prepareNewForm();
    }
    renderCurrentView();
  }

  /* ---------------- Chrome ---------------- */

  function renderChrome() {
    var summary = Acc.computeSummary(appState);
    var s = appState.settings;

    var userName = (currentSession && currentSession.name) || s.ownerName || "Sadham G";
    var userRole = (currentSession && currentSession.role) || "Owner";
    $("userAvatar").textContent = userName.trim().charAt(0).toUpperCase() || "S";
    $("greetingTitle").textContent = "Hello, " + userName;
    $("greetingSub").textContent = (s.businessName || "My Business") + " · " + userRole;
    $("adminBarText").textContent = "Signed in as " + userName + " (" + userRole + ")";

    $("navTxCount").textContent = String(appState.transactions.length);

    var pendingBadge = $("pendingCountBadge");
    if (summary.pendingCount > 0) {
      pendingBadge.hidden = false;
      pendingBadge.textContent = String(summary.pendingCount);
    } else {
      pendingBadge.hidden = true;
    }

    document.querySelectorAll(".currency-code").forEach(function (el) {
      el.textContent = s.currencyCode;
    });
    document.querySelectorAll(".brand-icon").forEach(function (el) {
      el.textContent = (s.currencySymbol || "₹").trim().charAt(0) || "₹";
    });

    $("homeRibbonText").textContent =
      "Approval threshold: " + Acc.formatMoney(s.approvalThreshold, s) +
      " · " + summary.pendingCount + " pending";
  }

  /* ---------------- Dashboard ---------------- */

  function renderDashboard() {
    var summary = Acc.computeSummary(appState);
    var s = appState.settings;

    $("heroAvailableCash").textContent = Acc.formatMoney(summary.availableCash, s);
    $("heroFundMeta").textContent =
      "Fund Limit: " + Acc.formatMoney(s.fundLimit, s) +
      " · Starting Cash: " + Acc.formatMoney(s.openingCash, s);

    $("dashboardKpis").innerHTML = [
      '<div class="cp-metric-card">' +
        '<div class="cp-metric-icon blue">&#8601;</div>' +
        '<div class="cp-metric-label">Received</div>' +
        '<div class="cp-metric-value tabular">' + Acc.formatMoney(summary.totalCashIn, s) + '</div>' +
        '<div class="cp-metric-sub">Starting cash &amp; top-ups</div>' +
      '</div>',
      '<div class="cp-metric-card">' +
        '<div class="cp-metric-icon amber">&#8599;</div>' +
        '<div class="cp-metric-label">Spent</div>' +
        '<div class="cp-metric-value tabular">' + Acc.formatMoney(summary.totalSpent, s) + '</div>' +
        '<div class="cp-metric-sub">Approved expenses</div>' +
      '</div>',
      '<div class="cp-metric-card">' +
        '<div class="cp-metric-icon mint">&#8634;</div>' +
        '<div class="cp-metric-label">Pending</div>' +
        '<div class="cp-metric-value tabular">' + Acc.formatMoney(summary.pendingAmount, s) + '</div>' +
        '<div class="cp-metric-sub">' + summary.pendingCount + ' awaiting approval</div>' +
      '</div>'
    ].join("");

    renderHomeRecentList(summary.rows, s);
  }

  function renderHomeRecentList(rows, s) {
    var q = ($("globalSearchInput").value || "").trim().toLowerCase();
    var filtered = rows.filter(function (tx) {
      if (homeTabFilter !== "all" && tx.status !== homeTabFilter) return false;
      if (q) {
        var hay = (tx.purpose + " " + tx.person + " " + (tx.rejectionReason || "")).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    }).slice().reverse().slice(0, 8);

    var wrap = $("homeRecentList");
    if (!filtered.length) {
      wrap.innerHTML = '<div class="empty-state">No expenses yet. Click <strong>+ Add expense</strong> to record one.</div>';
      return;
    }

    wrap.innerHTML = filtered.map(function (tx) {
      var cat = Acc.getCategory(appState, tx.categoryId);
      var title = tx.type === "cash_in" ? "Cash added" : (cat ? cat.name : "Expense");
      var iconCls = tx.type === "cash_in" ? "replenish" : "expense";
      var iconSvg = tx.type === "cash_in"
        ? '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="7" y1="17" x2="17" y2="7"></line><polyline points="7 7 17 7 17 17"></polyline></svg>'
        : '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16l3-2 3 2 3-2 3 2 3-2 3 2V4a2 2 0 0 0-2-2z"></path><line x1="8" y1="8" x2="16" y2="8"></line><line x1="8" y1="12" x2="14" y2="12"></line></svg>';

      var sign = tx.type === "expense" ? "-" : "+";
      var amtCls = sign === "+" ? "plus" : "minus";
      var subLine = formatShortDate(tx.date) + " · " + tx.person + (tx.purpose ? " · " + tx.purpose : "");
      if (tx.status === "Rejected" && tx.rejectionReason) {
        subLine += " · Rejected: " + tx.rejectionReason;
      }

      return '<div class="cp-expense-row" data-view-detail="' + esc(tx.id) + '">' +
        '<div class="cp-expense-left">' +
          '<div class="cp-row-icon ' + iconCls + '">' + iconSvg + '</div>' +
          '<div>' +
            '<div class="cp-row-title">' + esc(title) + '</div>' +
            '<div class="cp-row-sub">' + esc(subLine) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="cp-row-right">' +
          '<span class="cp-row-amt ' + amtCls + '">' + sign + Acc.formatMoney(tx.amount, s) + '</span>' +
          renderStatusBadge(tx.status) +
        '</div>' +
      '</div>';
    }).join("");
  }

  function formatShortDate(isoDate) {
    if (!isoDate) return "";
    var d = new Date(isoDate + "T00:00:00");
    if (isNaN(d.getTime())) return isoDate;
    return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  }

  function renderStatusBadge(status) {
    if (status === "Approved") return '<span class="badge badge-success">Approved</span>';
    if (status === "Pending") return '<span class="badge badge-warn">Pending</span>';
    return '<span class="badge badge-danger">Rejected</span>';
  }

  /* ---------------- New / Edit Transaction ---------------- */

  function populateCategorySelects() {
    var optionsHtml = appState.categories.map(function (c) {
      return '<option value="' + esc(c.id) + '">' + esc(c.name) + '</option>';
    }).join("");
    $("txCategory").innerHTML = optionsHtml;
    $("txCategoryFilter").innerHTML = '<option value="all">All Categories</option>' + optionsHtml;
  }

  function prepareNewForm(presetType) {
    $("txEditId").value = "";
    $("txFormTitle").textContent = "New transaction";
    $("txModeBadge").textContent = "New";
    $("saveTxBtn").textContent = "Save transaction";

    var typeVal = presetType || "expense";
    var radio = document.querySelector('input[name="txType"][value="' + typeVal + '"]');
    if (radio) radio.checked = true;

    $("txDescription").value = typeVal === "cash_in" ? "Cash box top-up" : "";
    $("txAmount").value = "";
    $("txDate").value = new Date().toISOString().slice(0, 10);
    $("txPerson").value = (currentSession && currentSession.name) || appState.settings.ownerName || "";

    pendingReceipt = { name: "", data: "" };
    $("txReceipt").value = "";
    updateReceiptUi();
    syncFormType();
    refreshEntryFeedback();
  }

  function startEditTransaction(txId) {
    var tx = appState.transactions.find(function (t) { return t.id === txId; });
    if (!tx) return;

    navigateTo("add-transaction");
    $("txEditId").value = tx.id;
    $("txFormTitle").textContent = "Edit transaction";
    $("txModeBadge").textContent = "Editing";
    $("saveTxBtn").textContent = "Update transaction";

    var radio = document.querySelector('input[name="txType"][value="' + tx.type + '"]');
    if (radio) radio.checked = true;

    $("txDescription").value = tx.purpose || "";
    $("txAmount").value = Number(tx.amount).toFixed(2);
    if (tx.categoryId) $("txCategory").value = tx.categoryId;
    $("txDate").value = tx.date;
    $("txPerson").value = tx.person || "";
    pendingReceipt = { name: tx.receiptName || "", data: tx.receiptData || "" };
    updateReceiptUi();
    syncFormType();
    refreshEntryFeedback();
  }

  function getSelectedTxType() {
    var checked = document.querySelector('input[name="txType"]:checked');
    return checked ? checked.value : "expense";
  }

  function syncFormType() {
    var t = getSelectedTxType();
    $("txCategoryField").style.display = t === "expense" ? "" : "none";
    $("txPersonLabel").textContent = t === "expense" ? "Paid by / Staff" : "Added by";
  }

  function updateReceiptUi() {
    if (pendingReceipt.name) {
      $("txReceiptStatus").textContent = "Attached: " + pendingReceipt.name;
      $("clearReceiptBtn").hidden = false;
    } else {
      $("txReceiptStatus").textContent = "No receipt attached";
      $("clearReceiptBtn").hidden = true;
    }
  }

  function readDraft() {
    return {
      type: getSelectedTxType(),
      purpose: $("txDescription").value.trim(),
      amount: parseFloat($("txAmount").value) || 0,
      categoryId: $("txCategory").value,
      date: $("txDate").value,
      person: $("txPerson").value.trim(),
      receiptName: pendingReceipt.name,
      receiptData: pendingReceipt.data
    };
  }

  function refreshEntryFeedback() {
    var draft = readDraft();
    var res = Acc.evaluateEntry(draft, appState);
    $("txRuleFeedback").innerHTML = res.warnings.map(function (msg) {
      return '<div class="alert alert-warning"><span>' + esc(msg) + '</span></div>';
    }).join("");
  }

  function handleTransactionSubmit(e) {
    e.preventDefault();
    var draft = readDraft();
    var editId = $("txEditId").value || null;

    if (!draft.purpose || draft.amount <= 0 || !draft.date || !draft.person) {
      showToast("Please fill in purpose, amount, date, and name.", "error");
      return;
    }

    var evalRes = Acc.evaluateEntry(draft, appState);

    if (editId) {
      var idx = appState.transactions.findIndex(function (t) { return t.id === editId; });
      if (idx !== -1) {
        appState.transactions[idx] = Object.assign({}, appState.transactions[idx], draft, {
          status: evalRes.status,
          rejectionReason: ""
        });
        showToast("Transaction updated.");
      }
    } else {
      appState.transactions.push(Object.assign({}, draft, {
        id: "tx_" + Date.now(),
        status: evalRes.status,
        rejectionReason: "",
        createdAt: new Date().toISOString()
      }));
      showToast(evalRes.status === "Pending" ? "Saved as Pending approval." : "Saved!");
    }

    persistAndRender();
    navigateTo("dashboard");
  }

  /* ---------------- Transactions Table ---------------- */

  function getFilteredRows() {
    var summary = Acc.computeSummary(appState);
    var q = $("txSearchInput").value.trim().toLowerCase();
    var typeFilter = $("txTypeFilter").value;
    var catFilter = $("txCategoryFilter").value;
    var statusFilter = $("txStatusFilter").value;

    return summary.rows.filter(function (tx) {
      if (typeFilter !== "all" && tx.type !== typeFilter) return false;
      if (catFilter !== "all" && tx.categoryId !== catFilter) return false;
      if (statusFilter !== "all" && tx.status !== statusFilter) return false;
      if (q) {
        var cat = Acc.getCategory(appState, tx.categoryId);
        var hay = (tx.purpose + " " + tx.person + " " + (cat ? cat.name : "") + " " + (tx.rejectionReason || "")).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    }).slice().reverse();
  }

  function renderTransactionsTable() {
    var rows = getFilteredRows();
    var s = appState.settings;

    var spent = 0;
    var added = 0;
    rows.forEach(function (tx) {
      if (tx.status !== "Approved") return;
      if (tx.type === "expense") spent += Number(tx.amount);
      else added += Number(tx.amount);
    });

    $("ledgerSummaryStrip").innerHTML =
      '<span>Showing <strong>' + rows.length + '</strong> entries</span>' +
      '<span>Approved Spent: <strong class="amt-expense tabular">' + Acc.formatMoney(spent, s) + '</strong></span>' +
      '<span>Cash Added: <strong class="amt-replenish tabular">' + Acc.formatMoney(added, s) + '</strong></span>';

    var tbody = $("transactionsTableBody");
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="10" class="empty-state">No transactions found.</td></tr>';
      return;
    }

    tbody.innerHTML = rows.map(function (tx) {
      var cat = Acc.getCategory(appState, tx.categoryId);
      var catName = tx.type === "cash_in" ? "Cash Added" : (cat ? cat.name : "Other");
      var typeLabel = tx.type === "expense" ? "Expense" : "Cash In";
      var amtCls = tx.type === "expense" ? "amt-expense" : "amt-replenish";
      var sign = tx.type === "expense" ? "-" : "+";
      var receiptBadge = tx.receiptName
        ? '<span class="badge badge-success" title="' + esc(tx.receiptName) + '">Yes</span>'
        : '<span class="badge badge-neutral">No</span>';
      var reasonNote = tx.status === "Rejected" && tx.rejectionReason
        ? '<div class="tx-sub" style="color:var(--rose-text)">Reason: ' + esc(tx.rejectionReason) + '</div>'
        : '';

      return '<tr>' +
        '<td class="tabular">' + esc(tx.date) + '</td>' +
        '<td>' + esc(typeLabel) + '</td>' +
        '<td><div class="tx-main">' + esc(tx.purpose) + '</div>' + reasonNote + '</td>' +
        '<td>' + esc(catName) + '</td>' +
        '<td>' + esc(tx.person) + '</td>' +
        '<td>' + receiptBadge + '</td>' +
        '<td>' + renderStatusBadge(tx.status) + '</td>' +
        '<td class="num ' + amtCls + '">' + sign + Acc.formatMoney(tx.amount, s) + '</td>' +
        '<td class="num tabular"><strong>' + Acc.formatMoney(tx.runningBalance, s) + '</strong></td>' +
        '<td class="actions-col"><div class="row-actions">' +
          '<button class="action-chip" data-view-detail="' + esc(tx.id) + '">' + (tx.status === "Pending" ? "Review" : "View") + '</button>' +
          '<button class="action-chip" data-edit-tx="' + esc(tx.id) + '">Edit</button>' +
          '<button class="action-chip danger" data-delete-tx="' + esc(tx.id) + '">Del</button>' +
        '</div></td>' +
      '</tr>';
    }).join("");
  }

  /* ---------------- Reports ---------------- */

  function ensureReportDates() {
    if (!$("reportStartDate").value || !$("reportEndDate").value) {
      var now = new Date();
      var start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      $("reportStartDate").value = start.toISOString().slice(0, 10);
      $("reportEndDate").value = now.toISOString().slice(0, 10);
    }
  }

  function getReportTransactions() {
    ensureReportDates();
    var start = $("reportStartDate").value;
    var end = $("reportEndDate").value;
    return appState.transactions.filter(function (t) {
      if (start && t.date < start) return false;
      if (end && t.date > end) return false;
      return true;
    });
  }

  function renderReports() {
    var s = appState.settings;
    var periodTx = getReportTransactions();
    var summary = Acc.computeSummary(appState);

    var periodIn = 0;
    var periodOut = 0;
    periodTx.forEach(function (t) {
      if (t.status !== "Approved") return;
      if (t.type === "expense") periodOut += Number(t.amount);
      else periodIn += Number(t.amount);
    });

    $("cashSummaryList").innerHTML = [
      stmtRow("Starting Cash", Acc.formatMoney(s.openingCash, s)),
      stmtRow("(+) Cash Added in Period", Acc.formatMoney(periodIn, s)),
      stmtRow("(-) Approved Expenses in Period", "(" + Acc.formatMoney(periodOut, s) + ")"),
      stmtRow("Current Available Cash", Acc.formatMoney(summary.availableCash, s), true),
      stmtRow("Pending Approval", Acc.formatMoney(summary.pendingAmount, s))
    ].join("");

    var catAgg = {};
    appState.categories.forEach(function (c) {
      catAgg[c.id] = { name: c.name, count: 0, total: 0 };
    });

    periodTx.forEach(function (t) {
      if (t.type !== "expense" || t.status !== "Approved") return;
      var bucket = catAgg[t.categoryId] || { name: "Other", count: 0, total: 0 };
      catAgg[t.categoryId || "_other"] = bucket;
      bucket.count += 1;
      bucket.total = Acc.round2(bucket.total + Number(t.amount));
    });

    var catRows = Object.keys(catAgg).map(function (k) { return catAgg[k]; }).filter(function (c) { return c.count > 0; });
    $("reportCategoryBody").innerHTML = catRows.length
      ? catRows.map(function (c) {
          return '<tr><td>' + esc(c.name) + '</td><td class="num">' + c.count + '</td><td class="num"><strong>' + Acc.formatMoney(c.total, s) + '</strong></td></tr>';
        }).join("")
      : '<tr><td colspan="3" class="empty-state">No approved expenses in this date range.</td></tr>';
  }

  function stmtRow(label, val, isTotal) {
    return '<div class="statement-row' + (isTotal ? " total" : "") + '"><span>' + esc(label) + '</span><span class="tabular">' + esc(val) + '</span></div>';
  }

  /* ---------------- Accounting Rules & Settings ---------------- */

  function renderRules() {
    var s = appState.settings;
    $("ruleApprovalThreshold").value = s.approvalThreshold;
    $("ruleReceiptThreshold").value = s.receiptThreshold;
    $("ruleFundLimit").value = s.fundLimit;
  }

  function handleRulesSubmit(e) {
    e.preventDefault();
    appState.settings.approvalThreshold = Math.max(0, parseFloat($("ruleApprovalThreshold").value) || 0);
    appState.settings.receiptThreshold = Math.max(0, parseFloat($("ruleReceiptThreshold").value) || 0);
    appState.settings.fundLimit = Math.max(0, parseFloat($("ruleFundLimit").value) || 0);
    persistAndRender();
    showToast("Rules saved.");
  }

  function renderSettings() {
    var s = appState.settings;
    $("setBusinessName").value = s.businessName;
    $("setOwnerName").value = s.ownerName;
    $("setCurrency").value = s.currencyCode + "|" + s.currencySymbol;
    $("setOpeningCash").value = s.openingCash;
    $("setFundLimit").value = s.fundLimit;
    $("setApprovalThreshold").value = s.approvalThreshold;

    $("categoriesTableBody").innerHTML = appState.categories.map(function (c) {
      return '<tr><td><strong>' + esc(c.name) + '</strong></td>' +
        '<td class="actions-col"><button class="action-chip danger" data-remove-cat="' + esc(c.id) + '">Remove</button></td></tr>';
    }).join("");
  }

  function handleSettingsSubmit(e) {
    e.preventDefault();
    var curr = $("setCurrency").value.split("|");
    appState.settings.businessName = $("setBusinessName").value.trim() || "My Business";
    appState.settings.ownerName = $("setOwnerName").value.trim() || "Sadham G";
    appState.settings.currencyCode = curr[0] || "INR";
    appState.settings.currencySymbol = curr[1] || "₹";
    appState.settings.openingCash = Math.max(0, parseFloat($("setOpeningCash").value) || 0);
    appState.settings.fundLimit = Math.max(0, parseFloat($("setFundLimit").value) || 0);
    appState.settings.approvalThreshold = Math.max(0, parseFloat($("setApprovalThreshold").value) || 0);
    persistAndRender();
    showToast("Settings saved.");
  }

  function handleAddCategory(e) {
    e.preventDefault();
    var name = $("newCatName").value.trim();
    if (!name) return;
    appState.categories.push({ id: "cat_" + Date.now(), name: name });
    $("newCatName").value = "";
    populateCategorySelects();
    persistAndRender();
    showToast("Added category " + name + ".");
  }

  /* ---------------- Detail & Review Modal ---------------- */

  function openDetailModal(txId) {
    var tx = appState.transactions.find(function (t) { return t.id === txId; });
    if (!tx) return;
    var s = appState.settings;
    var cat = Acc.getCategory(appState, tx.categoryId);

    var receiptHtml = tx.receiptData && tx.receiptData.indexOf("data:image") === 0
      ? '<img src="' + tx.receiptData + '" alt="Receipt" class="receipt-preview-img" />'
      : (tx.receiptName ? '<div style="margin-top:6px;font-size:12.5px">Receipt: <code>' + esc(tx.receiptName) + '</code></div>' : '<div style="margin-top:6px;font-size:12.5px;color:#64748b">No receipt attached</div>');

    var rejectHtml = tx.status === "Rejected" && tx.rejectionReason
      ? '<div class="alert alert-danger" style="margin-top:10px"><span><strong>Rejection Reason:</strong> ' + esc(tx.rejectionReason) + '</span></div>'
      : '';

    $("detailModalBody").innerHTML =
      '<div class="detail-grid">' +
        '<div><span class="cp-metric-label">Status</span><div>' + renderStatusBadge(tx.status) + '</div></div>' +
        '<div><span class="cp-metric-label">Amount</span><div class="tabular" style="font-size:18px;font-weight:700">' + Acc.formatMoney(tx.amount, s) + '</div></div>' +
        '<div><span class="cp-metric-label">Category</span><div><strong>' + esc(tx.type === "cash_in" ? "Cash Added" : (cat ? cat.name : "Other")) + '</strong></div></div>' +
        '<div><span class="cp-metric-label">Date</span><div><strong>' + esc(tx.date) + '</strong></div></div>' +
        '<div><span class="cp-metric-label">Staff / Paid by</span><div><strong>' + esc(tx.person) + '</strong></div></div>' +
        '<div><span class="cp-metric-label">Type</span><div><strong>' + esc(tx.type === "cash_in" ? "Cash Added" : "Expense") + '</strong></div></div>' +
      '</div>' +
      '<div><span class="cp-metric-label">Purpose</span><div style="font-weight:500">' + esc(tx.purpose) + '</div>' + receiptHtml + rejectHtml + '</div>';

    var bar = $("detailReviewBar");
    if (tx.status === "Pending") {
      bar.hidden = false;
      bar.innerHTML =
        '<div class="reject-reason-box"><input type="text" id="modalRejectReason" placeholder="Reason for rejection (if rejecting)..." /></div>' +
        '<div class="review-btn-row">' +
          '<button type="button" class="btn btn-danger btn-sm" data-modal-reject="' + esc(tx.id) + '">Reject</button>' +
          '<button type="button" class="btn btn-cp-primary btn-sm" data-modal-approve="' + esc(tx.id) + '">Approve</button>' +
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
    else if (currentView === "add-transaction") refreshEntryFeedback();
    else if (currentView === "transactions") renderTransactionsTable();
    else if (currentView === "reports") renderReports();
    else if (currentView === "accounting-rules") renderRules();
    else if (currentView === "settings") renderSettings();
  }

  function renderAll() {
    renderChrome();
    renderCurrentView();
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
      showToast("Signed in as " + name);
    });

    $("signOutBtn").addEventListener("click", function () {
      currentSession = null;
      State.saveSession(null);
      syncAuthVisibility();
    });

    document.querySelectorAll("[data-view]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        navigateTo(btn.getAttribute("data-view"));
      });
    });

    document.body.addEventListener("click", function (e) {
      var navTarget = e.target.closest("[data-nav]");
      if (navTarget) {
        navigateTo(navTarget.getAttribute("data-nav"));
        return;
      }

      var tabBtn = e.target.closest("[data-home-tab]");
      if (tabBtn) {
        homeTabFilter = tabBtn.getAttribute("data-home-tab");
        document.querySelectorAll("[data-home-tab]").forEach(function (b) {
          b.classList.toggle("active", b === tabBtn);
        });
        renderDashboard();
        return;
      }

      var detailBtn = e.target.closest("[data-view-detail]");
      if (detailBtn) {
        openDetailModal(detailBtn.getAttribute("data-view-detail"));
        return;
      }

      var approveBtn = e.target.closest("[data-modal-approve]");
      if (approveBtn) {
        var txA = appState.transactions.find(function (t) { return t.id === approveBtn.getAttribute("data-modal-approve"); });
        if (txA) {
          txA.status = "Approved";
          txA.rejectionReason = "";
          $("detailModal").hidden = true;
          persistAndRender();
          showToast("Approved expense.");
        }
        return;
      }

      var rejectBtn = e.target.closest("[data-modal-reject]");
      if (rejectBtn) {
        var reason = ($("modalRejectReason") ? $("modalRejectReason").value : "").trim();
        if (!reason) {
          showToast("Please enter a rejection reason.", "error");
          if ($("modalRejectReason")) $("modalRejectReason").focus();
          return;
        }
        var txR = appState.transactions.find(function (t) { return t.id === rejectBtn.getAttribute("data-modal-reject"); });
        if (txR) {
          txR.status = "Rejected";
          txR.rejectionReason = reason;
          $("detailModal").hidden = true;
          persistAndRender();
          showToast("Rejected expense.", "warn");
        }
        return;
      }

      var editBtn = e.target.closest("[data-edit-tx]");
      if (editBtn) {
        startEditTransaction(editBtn.getAttribute("data-edit-tx"));
        return;
      }

      var delBtn = e.target.closest("[data-delete-tx]");
      if (delBtn) {
        var id = delBtn.getAttribute("data-delete-tx");
        if (confirm("Delete this transaction?")) {
          appState.transactions = appState.transactions.filter(function (t) { return t.id !== id; });
          persistAndRender();
          showToast("Deleted.", "warn");
        }
        return;
      }

      var removeCatBtn = e.target.closest("[data-remove-cat]");
      if (removeCatBtn) {
        if (appState.categories.length <= 1) {
          showToast("Keep at least one category.", "error");
          return;
        }
        var cid = removeCatBtn.getAttribute("data-remove-cat");
        appState.categories = appState.categories.filter(function (c) { return c.id !== cid; });
        populateCategorySelects();
        persistAndRender();
        showToast("Category removed.");
        return;
      }

      var closeModalEl = e.target.closest("[data-close-modal]");
      if (closeModalEl) {
        $(closeModalEl.getAttribute("data-close-modal")).hidden = true;
      }
    });

    $("mobileMenuBtn").addEventListener("click", function () { $("sidebar").classList.add("open"); });
    $("closeSidebarBtn").addEventListener("click", function () { $("sidebar").classList.remove("open"); });
    $("mobileAddBtn").addEventListener("click", function () { navigateTo("add-transaction"); prepareNewForm("expense"); });
    $("quickAddTransactionBtn").addEventListener("click", function () { navigateTo("add-transaction"); prepareNewForm("expense"); });
    $("quickAddCashBtn").addEventListener("click", function () { navigateTo("add-transaction"); prepareNewForm("cash_in"); });

    $("globalSearchInput").addEventListener("input", function () {
      if (currentView === "dashboard") renderDashboard();
      else if (currentView === "transactions") {
        $("txSearchInput").value = $("globalSearchInput").value;
        renderTransactionsTable();
      }
    });

    document.querySelectorAll('input[name="txType"]').forEach(function (radio) {
      radio.addEventListener("change", function () {
        syncFormType();
        refreshEntryFeedback();
      });
    });

    ["txAmount", "txCategory", "txDescription"].forEach(function (id) {
      $(id).addEventListener("input", refreshEntryFeedback);
      $(id).addEventListener("change", refreshEntryFeedback);
    });

    $("txReceipt").addEventListener("change", function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      pendingReceipt = { name: file.name, data: "" };
      if (file.type && file.type.indexOf("image/") === 0 && file.size <= 500000) {
        var reader = new FileReader();
        reader.onload = function () {
          pendingReceipt.data = reader.result || "";
          updateReceiptUi();
          refreshEntryFeedback();
        };
        reader.readAsDataURL(file);
      } else {
        updateReceiptUi();
        refreshEntryFeedback();
      }
    });

    $("clearReceiptBtn").addEventListener("click", function () {
      pendingReceipt = { name: "", data: "" };
      $("txReceipt").value = "";
      updateReceiptUi();
      refreshEntryFeedback();
    });

    $("resetTxFormBtn").addEventListener("click", function () { prepareNewForm("expense"); });
    $("transactionForm").addEventListener("submit", handleTransactionSubmit);

    ["txSearchInput", "txTypeFilter", "txCategoryFilter", "txStatusFilter"].forEach(function (id) {
      $(id).addEventListener("input", renderTransactionsTable);
      $(id).addEventListener("change", renderTransactionsTable);
    });

    $("exportLedgerCsvBtn").addEventListener("click", function () {
      var rows = getFilteredRows();
      Acc.downloadCsv(
        "petty_cash_transactions.csv",
        ["Date", "Type", "Purpose", "Category", "Staff", "Status", "Amount", "Balance", "Receipt", "Rejection Reason"],
        rows.map(function (tx) {
          var cat = Acc.getCategory(appState, tx.categoryId);
          return [tx.date, tx.type, tx.purpose, cat ? cat.name : "Cash Added", tx.person, tx.status, tx.delta, tx.runningBalance, tx.receiptName || "", tx.rejectionReason || ""];
        })
      );
      showToast("Exported CSV.");
    });

    $("exportReportCsvBtn").addEventListener("click", function () {
      var periodTx = Acc.sortChronological(getReportTransactions()).reverse();
      Acc.downloadCsv(
        "petty_cash_report.csv",
        ["Date", "Type", "Purpose", "Category", "Staff", "Status", "Amount", "Rejection Reason"],
        periodTx.map(function (tx) {
          var cat = Acc.getCategory(appState, tx.categoryId);
          return [tx.date, tx.type, tx.purpose, cat ? cat.name : "Cash Added", tx.person, tx.status, tx.amount, tx.rejectionReason || ""];
        })
      );
      showToast("Exported report CSV.");
    });

    $("applyReportRangeBtn").addEventListener("click", renderReports);
    $("printReportBtn").addEventListener("click", function () { window.print(); });
    $("rulesForm").addEventListener("submit", handleRulesSubmit);
    $("settingsForm").addEventListener("submit", handleSettingsSubmit);
    $("addCategoryForm").addEventListener("submit", handleAddCategory);

    $("exportBackupBtn").addEventListener("click", function () {
      var blob = new Blob([JSON.stringify(appState, null, 2)], { type: "application/json" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "cashpilot_backup_" + new Date().toISOString().slice(0, 10) + ".json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast("Downloaded backup.");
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
          populateCategorySelects();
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
      if (confirm("Load demo data?")) {
        appState = State.createSampleState();
        populateCategorySelects();
        persistAndRender();
        showToast("Demo data loaded.");
      }
    });

    $("clearAllDataBtn").addEventListener("click", function () {
      if (confirm("Reset everything back to zero?")) {
        appState = State.createZeroState();
        populateCategorySelects();
        persistAndRender();
        showToast("Reset to zero.", "warn");
      }
    });
  }

  function init() {
    populateCategorySelects();
    bindEvents();
    prepareNewForm("expense");
    syncAuthVisibility();
  }

  document.addEventListener("DOMContentLoaded", init);
})(window);
