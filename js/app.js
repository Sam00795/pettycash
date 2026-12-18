(function (global) {
  "use strict";

  var State = global.PettyState;
  var Acc = global.PettyAccounting;

  var appState = State.loadState();
  var currentSession = State.loadSession();
  var currentView = "dashboard";
  var pendingReceipt = { name: "", data: "" };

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
    currentView = view;

    document.querySelectorAll(".tab-btn").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-view") === view);
    });
    document.querySelectorAll(".view").forEach(function (sec) {
      sec.classList.toggle("active", sec.id === "view-" + view);
    });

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

    $("utilityUserLabel").textContent = userName + " · " + userRole;
    $("businessSubtitle").textContent = s.businessName || "Business cashbook";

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
  }

  /* ---------------- Dashboard ---------------- */

  function renderDashboard() {
    var summary = Acc.computeSummary(appState);
    var s = appState.settings;

    $("dashTotalAvailable").textContent = Acc.formatMoney(summary.totalAvailable, s);
    $("dashCashBalance").textContent = Acc.formatMoney(summary.cashBalance, s);
    $("dashSliceBalance").textContent = Acc.formatMoney(summary.sliceBalance, s);
    $("dashTodayIncome").textContent = Acc.formatMoney(summary.todayIncome, s);
    $("dashTodayExpense").textContent = Acc.formatMoney(summary.todayExpense, s);

    var latest = summary.rows.slice().reverse().slice(0, 6);
    var listEl = $("latestTransactionsList");
    if (!latest.length) {
      listEl.innerHTML = '<div class="empty-state">No transactions yet. Add your first one.</div>';
      return;
    }

    listEl.innerHTML = latest.map(function (tx) {
      var cat = Acc.getCategory(appState, tx.categoryId);
      var catLabel = tx.type === "cash_in" ? "Income" : (cat ? cat.name : "Expense");
      var sign = tx.type === "expense" ? "-" : "+";
      var amtCls = tx.type === "expense" ? "expense-text" : "income-text";
      var note = tx.date + " · " + tx.channel + " · " + tx.person;
      if (tx.status === "Rejected" && tx.rejectionReason) {
        note += " · Rejected: " + tx.rejectionReason;
      }

      return '<div class="tx-row-card" data-view-detail="' + esc(tx.id) + '">' +
        '<div>' +
          '<div class="tx-row-title">' + esc(tx.purpose) + '</div>' +
          '<div class="tx-row-sub">' + esc(catLabel + " · " + note) + '</div>' +
        '</div>' +
        '<div class="tx-row-right">' +
          '<span class="tx-row-amt ' + amtCls + '">' + sign + Acc.formatMoney(tx.amount, s) + '</span>' +
          renderStatusBadge(tx.status) +
        '</div>' +
      '</div>';
    }).join("");
  }

  function renderStatusBadge(status) {
    if (status === "Approved") return '<span class="badge badge-success">Approved</span>';
    if (status === "Pending") return '<span class="badge badge-warn">Pending</span>';
    return '<span class="badge badge-danger">Rejected</span>';
  }

  /* ---------------- Add / Edit Transaction ---------------- */

  function populateCategorySelects() {
    var optionsHtml = appState.categories.map(function (c) {
      return '<option value="' + esc(c.id) + '">' + esc(c.name) + '</option>';
    }).join("");
    $("txCategory").innerHTML = optionsHtml;
    $("txCategoryFilter").innerHTML = '<option value="all">All Categories</option>' + optionsHtml;
  }

  function prepareNewForm(presetType) {
    $("txEditId").value = "";
    $("txFormTitle").textContent = "Add transaction";
    $("txModeBadge").textContent = "New";
    $("saveTxBtn").textContent = "Save transaction";

    var typeVal = presetType || "expense";
    var radio = document.querySelector('input[name="txType"][value="' + typeVal + '"]');
    if (radio) radio.checked = true;

    $("txChannel").value = "Cash";
    $("txAmount").value = "";
    $("txDescription").value = "";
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

    $("txChannel").value = tx.channel === "Slice" ? "Slice" : "Cash";
    $("txAmount").value = Number(tx.amount).toFixed(2);
    $("txDescription").value = tx.purpose || "";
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
    $("txPersonLabel").textContent = t === "expense" ? "Staff / Paid by" : "Added by";
  }

  function updateReceiptUi() {
    if (pendingReceipt.name) {
      $("txReceiptStatus").textContent = pendingReceipt.name;
      $("clearReceiptBtn").hidden = false;
    } else {
      $("txReceiptStatus").textContent = "No file";
      $("clearReceiptBtn").hidden = true;
    }
  }

  function readDraft() {
    return {
      type: getSelectedTxType(),
      channel: $("txChannel").value,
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
      showToast("Please enter purpose, amount, date, and name.", "error");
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
        showToast("Updated.");
      }
    } else {
      appState.transactions.push(Object.assign({}, draft, {
        id: "tx_" + Date.now(),
        status: evalRes.status,
        rejectionReason: "",
        createdAt: new Date().toISOString()
      }));
      showToast(evalRes.status === "Pending" ? "Saved as Pending approval." : "Transaction saved.");
    }

    persistAndRender();
    navigateTo("dashboard");
  }

  /* ---------------- Transactions Table ---------------- */

  function getFilteredRows() {
    var summary = Acc.computeSummary(appState);
    var q = $("txSearchInput").value.trim().toLowerCase();
    var chFilter = $("txChannelFilter").value;
    var typeFilter = $("txTypeFilter").value;
    var catFilter = $("txCategoryFilter").value;
    var statusFilter = $("txStatusFilter").value;

    return summary.rows.filter(function (tx) {
      if (chFilter !== "all" && tx.channel !== chFilter) return false;
      if (typeFilter !== "all" && tx.type !== typeFilter) return false;
      if (catFilter !== "all" && tx.categoryId !== catFilter) return false;
      if (statusFilter !== "all" && tx.status !== statusFilter) return false;
      if (q) {
        var cat = Acc.getCategory(appState, tx.categoryId);
        var hay = (tx.purpose + " " + tx.person + " " + tx.channel + " " + (cat ? cat.name : "") + " " + (tx.rejectionReason || "")).toLowerCase();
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
      '<span>Showing <strong>' + rows.length + '</strong></span>' +
      '<span>Income: <strong class="income-text">' + Acc.formatMoney(added, s) + '</strong></span>' +
      '<span>Expense: <strong class="expense-text">' + Acc.formatMoney(spent, s) + '</strong></span>';

    var tbody = $("transactionsTableBody");
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="8" class="empty-state">No transactions found.</td></tr>';
      return;
    }

    tbody.innerHTML = rows.map(function (tx) {
      var cat = Acc.getCategory(appState, tx.categoryId);
      var catName = tx.type === "cash_in" ? "Income" : (cat ? cat.name : "Other");
      var amtCls = tx.type === "expense" ? "expense-text" : "income-text";
      var sign = tx.type === "expense" ? "-" : "+";
      var reasonNote = tx.status === "Rejected" && tx.rejectionReason
        ? '<div class="tx-row-sub" style="color:var(--expense)">Reason: ' + esc(tx.rejectionReason) + '</div>'
        : '';

      return '<tr>' +
        '<td>' + esc(tx.date) + '</td>' +
        '<td>' + esc(tx.channel) + '</td>' +
        '<td><div>' + esc(tx.purpose) + '</div>' + reasonNote + '</td>' +
        '<td>' + esc(catName) + '</td>' +
        '<td>' + esc(tx.person) + '</td>' +
        '<td>' + renderStatusBadge(tx.status) + '</td>' +
        '<td class="num ' + amtCls + '">' + sign + Acc.formatMoney(tx.amount, s) + '</td>' +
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
      stmtRow("Cash Balance", Acc.formatMoney(summary.cashBalance, s)),
      stmtRow("Slice Balance", Acc.formatMoney(summary.sliceBalance, s)),
      stmtRow("Period Income", Acc.formatMoney(periodIn, s)),
      stmtRow("Period Expense", "(" + Acc.formatMoney(periodOut, s) + ")"),
      stmtRow("Total Available", Acc.formatMoney(summary.totalAvailable, s), true),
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
      : '<tr><td colspan="3" class="empty-state">No approved expenses in this range.</td></tr>';
  }

  function stmtRow(label, val, isTotal) {
    return '<div class="statement-row' + (isTotal ? " total" : "") + '"><span>' + esc(label) + '</span><span class="serif-num">' + esc(val) + '</span></div>';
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
    $("setApprovalThreshold").value = s.approvalThreshold;
    $("setOpeningCash").value = s.openingCash;
    $("setOpeningSlice").value = s.openingSlice;
    $("setFundLimit").value = s.fundLimit;

    $("categoriesTableBody").innerHTML = appState.categories.map(function (c) {
      return '<tr><td><strong>' + esc(c.name) + '</strong></td>' +
        '<td class="actions-col"><button class="action-chip danger" data-remove-cat="' + esc(c.id) + '">Remove</button></td></tr>';
    }).join("");
  }

  function handleSettingsSubmit(e) {
    e.preventDefault();
    var curr = $("setCurrency").value.split("|");
    appState.settings.businessName = $("setBusinessName").value.trim() || "Business cashbook";
    appState.settings.ownerName = $("setOwnerName").value.trim() || "Sadham G";
    appState.settings.currencyCode = curr[0] || "INR";
    appState.settings.currencySymbol = curr[1] || "₹";
    appState.settings.approvalThreshold = Math.max(0, parseFloat($("setApprovalThreshold").value) || 0);
    appState.settings.openingCash = Math.max(0, parseFloat($("setOpeningCash").value) || 0);
    appState.settings.openingSlice = Math.max(0, parseFloat($("setOpeningSlice").value) || 0);
    appState.settings.fundLimit = Math.max(0, parseFloat($("setFundLimit").value) || 0);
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
      : (tx.receiptName ? '<div style="margin-top:6px;font-size:12px;color:var(--text-muted)">Receipt: ' + esc(tx.receiptName) + '</div>' : '<div style="margin-top:6px;font-size:12px;color:var(--text-muted)">No receipt attached</div>');

    var rejectHtml = tx.status === "Rejected" && tx.rejectionReason
      ? '<div class="alert alert-danger" style="margin-top:10px"><span><strong>Reason:</strong> ' + esc(tx.rejectionReason) + '</span></div>'
      : '';

    $("detailModalBody").innerHTML =
      '<div class="detail-grid">' +
        '<div><div class="stat-label">Status</div><div>' + renderStatusBadge(tx.status) + '</div></div>' +
        '<div><div class="stat-label">Amount</div><div class="serif-num" style="font-size:18px">' + Acc.formatMoney(tx.amount, s) + '</div></div>' +
        '<div><div class="stat-label">Account</div><div><strong>' + esc(tx.channel || "Cash") + '</strong></div></div>' +
        '<div><div class="stat-label">Date</div><div><strong>' + esc(tx.date) + '</strong></div></div>' +
        '<div><div class="stat-label">Category</div><div><strong>' + esc(tx.type === "cash_in" ? "Income" : (cat ? cat.name : "Other")) + '</strong></div></div>' +
        '<div><div class="stat-label">Staff</div><div><strong>' + esc(tx.person) + '</strong></div></div>' +
      '</div>' +
      '<div><div class="stat-label">Purpose</div><div>' + esc(tx.purpose) + '</div>' + receiptHtml + rejectHtml + '</div>';

    var bar = $("detailReviewBar");
    if (tx.status === "Pending") {
      bar.hidden = false;
      bar.innerHTML =
        '<input type="text" id="modalRejectReason" placeholder="Reason for rejection (if rejecting)..." />' +
        '<div class="review-btn-row">' +
          '<button type="button" class="btn btn-danger btn-sm" data-modal-reject="' + esc(tx.id) + '">Reject</button>' +
          '<button type="button" class="btn btn-accent btn-sm" data-modal-approve="' + esc(tx.id) + '">Approve</button>' +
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

  function exportAllCsv() {
    var summary = Acc.computeSummary(appState);
    Acc.downloadCsv(
      "petty_cash_export.csv",
      ["Date", "Account", "Type", "Purpose", "Category", "Staff", "Status", "Amount", "Running Total", "Rejection Reason"],
      summary.rows.slice().reverse().map(function (tx) {
        var cat = Acc.getCategory(appState, tx.categoryId);
        return [tx.date, tx.channel, tx.type, tx.purpose, cat ? cat.name : "Income", tx.person, tx.status, tx.delta, tx.runningBalance, tx.rejectionReason || ""];
      })
    );
    showToast("Exported CSV.");
  }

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

    $("topExportBtn").addEventListener("click", exportAllCsv);

    document.querySelectorAll("[data-view]").forEach(function (btn) {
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
          showToast("Approved.");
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
          showToast("Rejected.", "warn");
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

    document.querySelectorAll('input[name="txType"]').forEach(function (radio) {
      radio.addEventListener("change", function () {
        syncFormType();
        refreshEntryFeedback();
      });
    });

    ["txChannel", "txAmount", "txCategory", "txDescription"].forEach(function (id) {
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

    ["txSearchInput", "txChannelFilter", "txTypeFilter", "txCategoryFilter", "txStatusFilter"].forEach(function (id) {
      $(id).addEventListener("input", renderTransactionsTable);
      $(id).addEventListener("change", renderTransactionsTable);
    });

    $("exportLedgerCsvBtn").addEventListener("click", function () {
      var rows = getFilteredRows();
      Acc.downloadCsv(
        "petty_cash_transactions.csv",
        ["Date", "Account", "Type", "Purpose", "Category", "Staff", "Status", "Amount", "Running Total", "Rejection Reason"],
        rows.map(function (tx) {
          var cat = Acc.getCategory(appState, tx.categoryId);
          return [tx.date, tx.channel, tx.type, tx.purpose, cat ? cat.name : "Income", tx.person, tx.status, tx.delta, tx.runningBalance, tx.rejectionReason || ""];
        })
      );
      showToast("Exported CSV.");
    });

    $("exportReportCsvBtn").addEventListener("click", function () {
      var periodTx = Acc.sortChronological(getReportTransactions()).reverse();
      Acc.downloadCsv(
        "petty_cash_report.csv",
        ["Date", "Account", "Type", "Purpose", "Category", "Staff", "Status", "Amount", "Rejection Reason"],
        periodTx.map(function (tx) {
          var cat = Acc.getCategory(appState, tx.categoryId);
          return [tx.date, tx.channel, tx.type, tx.purpose, cat ? cat.name : "Income", tx.person, tx.status, tx.amount, tx.rejectionReason || ""];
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
      a.download = "cashbook_backup_" + new Date().toISOString().slice(0, 10) + ".json";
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
