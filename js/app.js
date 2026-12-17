(function (global) {
  "use strict";

  var State = global.PettyState;
  var Acc = global.PettyAccounting;

  var appState = State.loadState();
  var currentSession = State.loadSession();
  var currentView = "dashboard";
  var homeTabFilter = "all";
  var pendingReceiptUpload = { name: "", data: "" };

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
    }, 3200);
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
      $("signInName").value = appState.settings.custodianName || "Sadham G";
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
      prepareNewTransactionForm();
    }
    renderCurrentView();
  }

  /* ---------------- Chrome ---------------- */

  function renderChrome() {
    var metrics = Acc.computeSummaryMetrics(appState);
    var s = appState.settings;
    var r = appState.rules;

    var userName = (currentSession && currentSession.name) || s.custodianName || "Sadham G";
    var userRole = (currentSession && currentSession.role) || "Reviewer";
    $("userAvatar").textContent = userName.trim().charAt(0).toUpperCase() || "S";
    $("greetingTitle").textContent = "Hello, " + userName;
    $("greetingSub").textContent = (s.companyName || "My Organization") + " · " + userRole;
    $("adminBarText").textContent = "You are signed in as " + userRole + " (" + s.fundName + ")";

    $("navTxCount").textContent = String(appState.transactions.length);

    var pendingBadge = $("pendingCountBadge");
    if (metrics.pendingCount > 0) {
      pendingBadge.hidden = false;
      pendingBadge.textContent = String(metrics.pendingCount);
    } else {
      pendingBadge.hidden = true;
    }

    document.querySelectorAll(".currency-code").forEach(function (el) {
      el.textContent = s.currencyCode;
    });
    document.querySelectorAll(".brand-icon").forEach(function (el) {
      el.textContent = (s.currencySymbol || "₹").trim().charAt(0) || "₹";
    });

    var threshold = Number(s.approvalThreshold) || Number(r.autoApproveMax) || 0;
    $("homeRibbonText").textContent =
      "Approval threshold: " + Acc.formatMoney(threshold, s) +
      " · " + metrics.pendingReviewCount + " pending review" +
      " · " + metrics.pendingApprovalCount + " pending approval";

    $("globalAlertArea").innerHTML = "";
  }

  /* ---------------- CashPilot Home (Dashboard) ---------------- */

  function renderDashboard() {
    var metrics = Acc.computeSummaryMetrics(appState);
    var s = appState.settings;

    $("heroAvailableCash").textContent = Acc.formatMoney(metrics.currentBalance, s);
    $("heroFundMeta").textContent =
      "Fund Limit: " + Acc.formatMoney(s.imprestLimit, s) +
      " · Opening Float: " + Acc.formatMoney(s.openingFloat, s);

    var receivedTotal = Acc.round2((Number(s.openingFloat) || 0) + metrics.totalReplenishments);

    $("dashboardKpis").innerHTML = [
      '<div class="cp-metric-card">' +
        '<div class="cp-metric-icon blue">&#8601;</div>' +
        '<div class="cp-metric-label">Received</div>' +
        '<div class="cp-metric-value tabular">' + Acc.formatMoney(receivedTotal, s) + '</div>' +
        '<div class="cp-metric-sub">Float &amp; replenishments</div>' +
      '</div>',
      '<div class="cp-metric-card">' +
        '<div class="cp-metric-icon amber">&#8599;</div>' +
        '<div class="cp-metric-label">Spent</div>' +
        '<div class="cp-metric-value tabular">' + Acc.formatMoney(metrics.totalExpenses, s) + '</div>' +
        '<div class="cp-metric-sub">Approved expenses</div>' +
      '</div>',
      '<div class="cp-metric-card">' +
        '<div class="cp-metric-icon mint">&#8634;</div>' +
        '<div class="cp-metric-label">Pending</div>' +
        '<div class="cp-metric-value tabular">' + Acc.formatMoney(metrics.pendingAmount, s) + '</div>' +
        '<div class="cp-metric-sub">' + metrics.pendingCount + ' awaiting review</div>' +
      '</div>'
    ].join("");

    renderHomeRecentList(metrics.rows, s);
  }

  function renderHomeRecentList(rows, s) {
    var q = ($("globalSearchInput").value || "").trim().toLowerCase();
    var filtered = rows.filter(function (tx) {
      if (homeTabFilter !== "all" && tx.status !== homeTabFilter) return false;
      if (q) {
        var hay = (tx.voucher + " " + tx.payee + " " + tx.description + " " + (tx.rejectionReason || "")).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    }).slice().reverse().slice(0, 8);

    var wrap = $("homeRecentList");
    if (!filtered.length) {
      wrap.innerHTML = '<div class="empty-state">No recent expenses yet. Click <strong>+ New transaction</strong> to add one.</div>';
      return;
    }

    wrap.innerHTML = filtered.map(function (tx) {
      var cat = Acc.getCategory(appState, tx.categoryId);
      var title = tx.type === "replenishment"
        ? "Cash issued"
        : (tx.type === "adjustment" ? "Float adjustment" : (cat ? cat.name : "Expense"));
      var iconCls = tx.type === "replenishment" ? "replenish" : (tx.type === "adjustment" ? "adjust" : "expense");
      var iconSvg = tx.type === "replenishment"
        ? '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="7" y1="17" x2="17" y2="7"></line><polyline points="7 7 17 7 17 17"></polyline></svg>'
        : '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16l3-2 3 2 3-2 3 2 3-2 3 2V4a2 2 0 0 0-2-2z"></path><line x1="8" y1="8" x2="16" y2="8"></line><line x1="8" y1="12" x2="14" y2="12"></line></svg>';

      var sign = tx.type === "expense" ? "-" : (tx.type === "adjustment" && Number(tx.amount) < 0 ? "-" : "+");
      var amtCls = sign === "+" ? "plus" : "minus";
      var formattedDate = formatShortDate(tx.date);
      var extraNote = tx.status === "Rejected" && tx.rejectionReason
        ? " · Reason: " + tx.rejectionReason
        : (tx.description ? " · " + tx.description : "");

      return '<div class="cp-expense-row" data-view-voucher="' + esc(tx.id) + '">' +
        '<div class="cp-expense-left">' +
          '<div class="cp-row-icon ' + iconCls + '">' + iconSvg + '</div>' +
          '<div>' +
            '<div class="cp-row-title">' + esc(title) + '</div>' +
            '<div class="cp-row-sub">' + esc(formattedDate + " · " + tx.payee + extraNote) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="cp-row-right">' +
          '<span class="cp-row-amt ' + amtCls + '">' + sign + Acc.formatMoney(Math.abs(tx.amount), s) + '</span>' +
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

  function healthRow(title, sub, badgeCls, badgeText) {
    return '<div class="health-row"><div><div class="health-row-title">' + esc(title) + '</div><div class="health-row-sub">' + esc(sub) + '</div></div><span class="badge ' + badgeCls + '">' + esc(badgeText) + '</span></div>';
  }

  function renderStatusBadge(status) {
    if (status === "Approved") return '<span class="badge badge-success">Approved</span>';
    if (status === "Pending approval") return '<span class="badge badge-warn">Pending approval</span>';
    if (status === "Pending review" || status === "Pending") return '<span class="badge badge-info">Pending review</span>';
    return '<span class="badge badge-danger">Rejected</span>';
  }

  /* ---------------- New / Edit Transaction ---------------- */

  function populateCategorySelects() {
    var txCat = $("txCategory");
    var filterCat = $("txCategoryFilter");
    var optionsHtml = appState.categories.map(function (c) {
      return '<option value="' + esc(c.id) + '">' + esc(c.glCode + " — " + c.name) + '</option>';
    }).join("");
    txCat.innerHTML = optionsHtml;
    filterCat.innerHTML = '<option value="all">All Categories</option>' + optionsHtml;
  }

  function prepareNewTransactionForm(presetType) {
    $("txEditId").value = "";
    $("txFormTitle").textContent = "New transaction";
    $("txModeBadge").textContent = "New Entry";
    $("saveTxBtn").textContent = "Save transaction";

    var typeVal = presetType || "expense";
    var radio = document.querySelector('input[name="txType"][value="' + typeVal + '"]');
    if (radio) radio.checked = true;

    $("txVoucher").value = Acc.nextVoucherNumber(appState);
    $("txDate").value = new Date().toISOString().slice(0, 10);
    $("txPayee").value = typeVal === "replenishment"
      ? "HDFC Operating Bank"
      : ((currentSession && currentSession.name) || appState.settings.custodianName || "");
    $("txAmount").value = "";
    $("txDescription").value = typeVal === "replenishment" ? "Imprest petty cash replenishment" : "";
    $("txMethod").value = typeVal === "replenishment" ? "Bank Transfer" : "Cash Drawer";
    if (typeVal === "replenishment") {
      var metrics = Acc.computeSummaryMetrics(appState);
      if (metrics.replenishmentNeeded > 0) {
        $("txAmount").value = metrics.replenishmentNeeded.toFixed(2);
      }
    }

    pendingReceiptUpload = { name: "", data: "" };
    $("txReceipt").value = "";
    updateReceiptUi();
    syncTransactionTypeFields();
    refreshTransactionLivePreview();
  }

  function startEditTransaction(txId) {
    var tx = appState.transactions.find(function (t) { return t.id === txId; });
    if (!tx) return;

    if (appState.rules.lockDate && tx.date <= appState.rules.lockDate) {
      showToast("Cannot edit transactions on or before lock date " + appState.rules.lockDate, "error");
      return;
    }

    navigateTo("add-transaction");
    $("txEditId").value = tx.id;
    $("txFormTitle").textContent = "Edit " + tx.voucher;
    $("txModeBadge").textContent = "Editing";
    $("saveTxBtn").textContent = "Update transaction";

    var radio = document.querySelector('input[name="txType"][value="' + tx.type + '"]');
    if (radio) radio.checked = true;

    $("txVoucher").value = tx.voucher;
    $("txDate").value = tx.date;
    $("txPayee").value = tx.payee;
    if (tx.categoryId) $("txCategory").value = tx.categoryId;
    $("txAmount").value = Number(tx.amount).toFixed(2);
    $("txMethod").value = tx.method || "Cash Drawer";
    $("txDescription").value = tx.description || "";
    pendingReceiptUpload = { name: tx.receiptName || "", data: tx.receiptData || "" };
    updateReceiptUi();
    syncTransactionTypeFields();
    refreshTransactionLivePreview();
  }

  function getSelectedTxType() {
    var checked = document.querySelector('input[name="txType"]:checked');
    return checked ? checked.value : "expense";
  }

  function syncTransactionTypeFields() {
    var t = getSelectedTxType();
    var catField = $("txCategoryField");
    var payeeLabel = $("txPayeeLabel");
    if (t === "expense") {
      catField.style.display = "";
      payeeLabel.textContent = "Submitter";
      $("txAmount").min = "0.01";
    } else if (t === "replenishment") {
      catField.style.display = "none";
      payeeLabel.textContent = "Funding Source (Bank / Treasury)";
      $("txAmount").min = "0.01";
    } else {
      catField.style.display = "none";
      payeeLabel.textContent = "Adjustment Authority";
      $("txAmount").removeAttribute("min");
    }
    $("txVoucher").readOnly = Boolean(appState.rules.uniqueVouchers && !$("txEditId").value);
    $("txVoucherHint").textContent = appState.rules.uniqueVouchers
      ? "Sequential voucher locked by Accounting rules"
      : "Editable voucher reference";
  }

  function updateReceiptUi() {
    var statusEl = $("txReceiptStatus");
    var clearBtn = $("clearReceiptBtn");
    if (pendingReceiptUpload.name) {
      statusEl.textContent = "Attached: " + pendingReceiptUpload.name;
      clearBtn.hidden = false;
    } else {
      statusEl.textContent = "No receipt attached (threshold: " + Acc.formatMoney(appState.rules.receiptThreshold, appState.settings) + ")";
      clearBtn.hidden = true;
    }
  }

  function readDraftFromForm() {
    return {
      type: getSelectedTxType(),
      voucher: $("txVoucher").value.trim(),
      date: $("txDate").value,
      payee: $("txPayee").value.trim(),
      categoryId: $("txCategory").value,
      amount: parseFloat($("txAmount").value) || 0,
      method: $("txMethod").value,
      description: $("txDescription").value.trim(),
      receiptName: pendingReceiptUpload.name,
      receiptData: pendingReceiptUpload.data
    };
  }

  function refreshTransactionLivePreview() {
    var draft = readDraftFromForm();
    var editingId = $("txEditId").value || null;
    var evalRes = Acc.evaluateTransactionRules(draft, appState, editingId);
    var s = appState.settings;
    var r = appState.rules;
    var approvalThreshold = Number(s.approvalThreshold) || Number(r.autoApproveMax) || 0;

    if (draft.type === "expense" && draft.amount > 0 && r.taxMode === "inclusive" && Number(r.taxRate) > 0) {
      var split = Acc.splitTax(draft.amount, r);
      $("txAmountHint").textContent = "Net " + Acc.formatMoney(split.net, s) + " + " + r.taxRate + "% Tax " + Acc.formatMoney(split.tax, s);
    } else {
      $("txAmountHint").textContent = "";
    }

    if (draft.type === "expense") {
      $("txRoutingPreview").innerHTML =
        '<span>Save status routing (Limit: ' + Acc.formatMoney(approvalThreshold, s) + ')</span>' +
        renderStatusBadge(evalRes.suggestedStatus);
    } else {
      $("txRoutingPreview").innerHTML =
        '<span>Float update posts directly as</span>' +
        renderStatusBadge("Approved");
    }

    var fbHtml = [];
    evalRes.blocks.forEach(function (msg) {
      fbHtml.push('<div class="alert alert-danger"><span><strong>Blocked:</strong> ' + esc(msg) + '</span></div>');
    });
    evalRes.warnings.forEach(function (msg) {
      fbHtml.push('<div class="alert alert-warning"><span><strong>Notice:</strong> ' + esc(msg) + '</span></div>');
    });
    $("txRuleFeedback").innerHTML = fbHtml.join("");

    var jLines = Acc.buildJournalLines(draft, appState);
    if ((draft.type === "adjustment" && draft.amount !== 0) || draft.amount > 0) {
      $("journalPreview").innerHTML = jLines.map(function (l) {
        return '<div class="journal-line ' + (l.side === "CR" ? "credit" : "") + '">' +
          '<span><strong>' + l.side + '</strong> ' + esc(l.account) + '</span>' +
          '<span class="tabular">' + Acc.formatMoney(l.amount, s) + '</span>' +
        '</div>';
      }).join("");
    } else {
      $("journalPreview").innerHTML = '<div class="empty-state">Enter an amount to preview debit/credit postings.</div>';
    }

    var metrics = Acc.computeSummaryMetrics(appState);
    $("txGuardrailsList").innerHTML = [
      guardrailItem("Available Cash", Acc.formatMoney(metrics.currentBalance, s)),
      guardrailItem("Approval Threshold", Acc.formatMoney(approvalThreshold, s)),
      guardrailItem("Single Tx Limit", Acc.formatMoney(r.maxSingleTx, s)),
      guardrailItem("Receipt Required Above", Acc.formatMoney(r.receiptThreshold, s)),
      guardrailItem("Under Limit Route", "Pending review"),
      guardrailItem("Above Limit Route", "Pending approval")
    ].join("");
  }

  function guardrailItem(k, v) {
    return '<div class="guardrail-item"><span>' + esc(k) + '</span><strong class="tabular">' + esc(v) + '</strong></div>';
  }

  function handleTransactionSubmit(e) {
    e.preventDefault();
    var draft = readDraftFromForm();
    var editingId = $("txEditId").value || null;
    var invalidAmount = draft.type === "adjustment" ? draft.amount === 0 : draft.amount <= 0;

    if (!draft.voucher || !draft.date || !draft.payee || !draft.description || invalidAmount) {
      showToast("Please enter purpose, amount, date, submitter, and voucher #.", "error");
      return;
    }

    var evalRes = Acc.evaluateTransactionRules(draft, appState, editingId);
    if (evalRes.blocks.length) {
      showToast(evalRes.blocks[0], "error");
      refreshTransactionLivePreview();
      return;
    }

    if (editingId) {
      var idx = appState.transactions.findIndex(function (t) { return t.id === editingId; });
      if (idx !== -1) {
        var prev = appState.transactions[idx];
        appState.transactions[idx] = Object.assign({}, prev, draft, {
          status: evalRes.suggestedStatus,
          rejectionReason: "",
          flags: evalRes.flags
        });
        showToast("Updated " + draft.voucher + " (" + evalRes.suggestedStatus + ").");
      }
    } else {
      var newTx = Object.assign({}, draft, {
        id: "tx_" + Date.now(),
        status: evalRes.suggestedStatus,
        rejectionReason: "",
        flags: evalRes.flags,
        createdAt: new Date().toISOString()
      });
      appState.transactions.push(newTx);
      showToast("Saved " + newTx.voucher + " → " + newTx.status + ".");
    }

    persistAndRender();
    navigateTo("dashboard");
  }

  /* ---------------- Transactions Ledger ---------------- */

  function getFilteredLedgerRows() {
    var metrics = Acc.computeSummaryMetrics(appState);
    var q = $("txSearchInput").value.trim().toLowerCase();
    var typeFilter = $("txTypeFilter").value;
    var catFilter = $("txCategoryFilter").value;
    var statusFilter = $("txStatusFilter").value;
    var missingOnly = $("txMissingReceiptOnly").checked;

    return metrics.rows.filter(function (tx) {
      if (typeFilter !== "all" && tx.type !== typeFilter) return false;
      if (catFilter !== "all" && tx.categoryId !== catFilter) return false;
      if (statusFilter !== "all" && tx.status !== statusFilter) return false;
      if (missingOnly && (tx.type !== "expense" || tx.receiptName || Number(tx.amount) <= Number(appState.rules.receiptThreshold))) {
        return false;
      }
      if (q) {
        var hay = (tx.voucher + " " + tx.payee + " " + tx.description + " " + (tx.rejectionReason || "")).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    }).slice().reverse();
  }

  function renderTransactionsTable() {
    var rows = getFilteredLedgerRows();
    var s = appState.settings;

    var approvedOut = 0;
    var approvedIn = 0;
    rows.forEach(function (tx) {
      if (tx.status !== "Approved") return;
      if (tx.type === "expense") approvedOut += Number(tx.amount);
      else approvedIn += Number(tx.amount);
    });

    $("ledgerSummaryStrip").innerHTML =
      '<span>Showing <strong>' + rows.length + '</strong> entries</span>' +
      '<span>Approved Expenses: <strong class="amt-expense tabular">' + Acc.formatMoney(approvedOut, s) + '</strong></span>' +
      '<span>Approved Top-Ups: <strong class="amt-replenish tabular">' + Acc.formatMoney(approvedIn, s) + '</strong></span>';

    var tbody = $("transactionsTableBody");
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="10" class="empty-state">No transactions match your filters.</td></tr>';
      return;
    }

    tbody.innerHTML = rows.map(function (tx) {
      var cat = Acc.getCategory(appState, tx.categoryId);
      var catText = tx.type === "replenishment"
        ? appState.rules.bankGl
        : (tx.type === "adjustment" ? "Float Adjustment" : (cat ? cat.glCode + " · " + cat.name : "Uncategorized"));

      var typeLabel = tx.type === "expense" ? "Expense" : (tx.type === "replenishment" ? "Replenish" : "Adjustment");
      var amtCls = tx.type === "expense" ? "amt-expense" : (tx.type === "replenishment" ? "amt-replenish" : "amt-adjust");
      var sign = tx.type === "expense" ? "-" : (tx.type === "adjustment" && Number(tx.amount) < 0 ? "-" : "+");

      var receiptHtml = tx.receiptName
        ? '<span class="badge badge-success" title="' + esc(tx.receiptName) + '">Attached</span>'
        : (tx.type === "expense" && Number(tx.amount) > Number(appState.rules.receiptThreshold)
          ? '<span class="badge badge-warn">Missing</span>'
          : '<span class="badge badge-neutral">N/A</span>');

      var subNote = tx.status === "Rejected" && tx.rejectionReason
        ? '<div class="tx-sub" style="color:var(--rose-text)">Rejected: ' + esc(tx.rejectionReason) + '</div>'
        : ((tx.flags && tx.flags.length) ? '<div class="tx-sub" style="color:#b45309">⚑ ' + esc(tx.flags[0]) + '</div>' : '');

      var actions = [
        '<button class="action-chip" data-view-voucher="' + esc(tx.id) + '">' + (Acc.isPendingStatus(tx.status) ? "Review" : "Voucher") + '</button>',
        '<button class="action-chip" data-edit-tx="' + esc(tx.id) + '">Edit</button>',
        '<button class="action-chip danger" data-delete-tx="' + esc(tx.id) + '">Del</button>'
      ];

      return '<tr>' +
        '<td><strong>' + esc(tx.voucher) + '</strong></td>' +
        '<td class="tabular">' + esc(tx.date) + '</td>' +
        '<td>' + esc(typeLabel) + '</td>' +
        '<td><div class="tx-main">' + esc(tx.payee) + '</div><div class="tx-sub">' + esc(tx.description) + '</div>' + subNote + '</td>' +
        '<td>' + esc(catText) + '</td>' +
        '<td>' + receiptHtml + '</td>' +
        '<td>' + renderStatusBadge(tx.status) + '</td>' +
        '<td class="num ' + amtCls + '">' + sign + Acc.formatMoney(Math.abs(tx.amount), s) + '</td>' +
        '<td class="num tabular"><strong>' + Acc.formatMoney(tx.runningBalance, s) + '</strong></td>' +
        '<td class="actions-col"><div class="row-actions">' + actions.join("") + '</div></td>' +
      '</tr>';
    }).join("");
  }

  /* ---------------- Reports ---------------- */

  function ensureReportDatesInitialized() {
    if (!$("reportStartDate").value || !$("reportEndDate").value) {
      var now = new Date();
      var start = new Date(now.getFullYear(), now.getMonth() - 2, 1);
      $("reportStartDate").value = start.toISOString().slice(0, 10);
      $("reportEndDate").value = now.toISOString().slice(0, 10);
    }
  }

  function getReportTransactions() {
    ensureReportDatesInitialized();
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
    var r = appState.rules;
    var periodTx = getReportTransactions();
    var allMetrics = Acc.computeSummaryMetrics(appState);

    var periodExp = 0;
    var periodRep = 0;
    var periodAdj = 0;
    periodTx.forEach(function (t) {
      if (t.status !== "Approved") return;
      if (t.type === "expense") periodExp += Number(t.amount);
      else if (t.type === "replenishment") periodRep += Number(t.amount);
      else periodAdj += Number(t.amount);
    });

    $("imprestStatement").innerHTML = [
      stmtRow("Authorized Fund Limit", Acc.formatMoney(s.imprestLimit, s)),
      stmtRow("Opening Float", Acc.formatMoney(s.openingFloat, s)),
      stmtRow("(+) Approved Replenishments", Acc.formatMoney(periodRep, s)),
      stmtRow("(-) Approved Disbursements", "(" + Acc.formatMoney(periodExp, s) + ")"),
      stmtRow("(±) Approved Adjustments", Acc.formatMoney(periodAdj, s)),
      stmtRow("Current Approved Cash on Hand", Acc.formatMoney(allMetrics.currentBalance, s), true),
      stmtRow("Pending Review / Approval (Unposted)", Acc.formatMoney(allMetrics.pendingAmount, s)),
      stmtRow("Replenishment Due", Acc.formatMoney(allMetrics.replenishmentNeeded, s))
    ].join("");

    var catAgg = {};
    appState.categories.forEach(function (c) {
      catAgg[c.id] = { name: c.name, glCode: c.glCode, count: 0, net: 0, tax: 0, total: 0 };
    });

    periodTx.forEach(function (t) {
      if (t.type !== "expense" || t.status !== "Approved") return;
      var bucket = catAgg[t.categoryId] || { name: "Uncategorized", glCode: "6900", count: 0, net: 0, tax: 0, total: 0 };
      catAgg[t.categoryId || "_other"] = bucket;
      var split = Acc.splitTax(t.amount, r);
      bucket.count += 1;
      bucket.net = Acc.round2(bucket.net + split.net);
      bucket.tax = Acc.round2(bucket.tax + split.tax);
      bucket.total = Acc.round2(bucket.total + split.gross);
    });

    var catRows = Object.keys(catAgg).map(function (k) { return catAgg[k]; }).filter(function (c) { return c.count > 0; });
    $("reportCategoryBody").innerHTML = catRows.length
      ? catRows.map(function (c) {
          return '<tr><td>' + esc(c.name) + '</td><td><code>' + esc(c.glCode) + '</code></td><td class="num">' + c.count + '</td>' +
            '<td class="num">' + Acc.formatMoney(c.net, s) + '</td>' +
            '<td class="num">' + Acc.formatMoney(c.tax, s) + '</td>' +
            '<td class="num"><strong>' + Acc.formatMoney(c.total, s) + '</strong></td></tr>';
        }).join("")
      : '<tr><td colspan="6" class="empty-state">No approved expenses in selected date range.</td></tr>';
  }

  function stmtRow(label, val, isTotal) {
    return '<div class="statement-row' + (isTotal ? " total" : "") + '"><span>' + esc(label) + '</span><span class="tabular">' + esc(val) + '</span></div>';
  }

  /* ---------------- Accounting Rules ---------------- */

  function renderRulesForm() {
    var r = appState.rules;
    $("ruleStrictImprest").checked = Boolean(r.strictImprest);
    $("rulePreventNegative").checked = Boolean(r.preventNegative);
    $("ruleUniqueVouchers").checked = Boolean(r.uniqueVouchers);
    $("ruleDetectSplit").checked = Boolean(r.detectSplit);
    $("ruleMaxSingleTx").value = r.maxSingleTx;
    $("ruleLimitAction").value = r.limitAction;
    $("ruleReceiptThreshold").value = r.receiptThreshold;
    $("ruleReceiptAction").value = r.receiptAction;
    $("ruleAutoApproveMax").value = appState.settings.approvalThreshold || r.autoApproveMax || 0;
    $("ruleVoucherPrefix").value = r.voucherPrefix;
    $("ruleTaxRate").value = r.taxRate;
    $("ruleTaxMode").value = r.taxMode;
    $("rulePettyCashGl").value = r.pettyCashGl;
    $("ruleBankGl").value = r.bankGl;
    $("ruleTaxGl").value = r.taxGl;
    $("ruleLockDate").value = r.lockDate || "";

    renderRulesImpactAudit();
  }

  function renderRulesImpactAudit() {
    var r = appState.rules;
    var s = appState.settings;
    var overLimit = Number(r.maxSingleTx) > 0
      ? appState.transactions.filter(function (t) {
          return t.type === "expense" && t.status !== "Rejected" && Number(t.amount) > Number(r.maxSingleTx);
        }).length
      : 0;
    var missingReceipts = appState.transactions.filter(function (t) {
      return t.type === "expense" && t.status !== "Rejected" && !t.receiptName && Number(t.amount) > Number(r.receiptThreshold);
    }).length;

    $("rulesImpactAudit").innerHTML = [
      healthRow("Transactions exceeding single limit (" + Acc.formatMoney(r.maxSingleTx, s) + ")", "Historical disbursements above limit", overLimit ? "badge-warn" : "badge-success", overLimit + " Found"),
      healthRow("Missing receipts above " + Acc.formatMoney(r.receiptThreshold, s), "Expenses lacking receipt attachment", missingReceipts ? "badge-warn" : "badge-success", missingReceipts + " Found"),
      healthRow("Period Lock Status", r.lockDate ? "Edits blocked on or before " + r.lockDate : "No period lock set", r.lockDate ? "badge-info" : "badge-neutral", r.lockDate ? "Locked" : "Open")
    ].join("");
  }

  function handleRulesSubmit(e) {
    e.preventDefault();
    var approvalThreshold = Math.max(0, parseFloat($("ruleAutoApproveMax").value) || 0);
    appState.settings.approvalThreshold = approvalThreshold;
    appState.rules = {
      strictImprest: $("ruleStrictImprest").checked,
      preventNegative: $("rulePreventNegative").checked,
      uniqueVouchers: $("ruleUniqueVouchers").checked,
      detectSplit: $("ruleDetectSplit").checked,
      maxSingleTx: Math.max(0, parseFloat($("ruleMaxSingleTx").value) || 0),
      limitAction: $("ruleLimitAction").value,
      receiptThreshold: Math.max(0, parseFloat($("ruleReceiptThreshold").value) || 0),
      receiptAction: $("ruleReceiptAction").value,
      autoApproveMax: approvalThreshold,
      voucherPrefix: ($("ruleVoucherPrefix").value || "PCV").trim().toUpperCase(),
      taxRate: Math.max(0, parseFloat($("ruleTaxRate").value) || 0),
      taxMode: $("ruleTaxMode").value,
      pettyCashGl: $("rulePettyCashGl").value.trim() || "1010 - Petty Cash on Hand",
      bankGl: $("ruleBankGl").value.trim() || "1000 - HDFC Operating Bank",
      taxGl: $("ruleTaxGl").value.trim() || "2210 - Input GST",
      lockDate: $("ruleLockDate").value
    };
    persistAndRender();
    showToast("Accounting rules saved.");
  }

  /* ---------------- Settings ---------------- */

  function renderSettings() {
    var s = appState.settings;
    $("setImprestLimit").value = s.imprestLimit;
    $("setCurrency").value = s.currencyCode + "|" + s.currencySymbol;
    $("setApprovalThreshold").value = s.approvalThreshold || 0;
    $("setOpeningFloat").value = s.openingFloat;
    $("setCompanyName").value = s.companyName;
    $("setFundName").value = s.fundName;
    $("setCustodian").value = s.custodianName;
    $("setApprover").value = s.approverName;
    $("setLowBalancePct").value = s.lowBalancePct;

    $("categoriesTableBody").innerHTML = appState.categories.map(function (c) {
      return '<tr>' +
        '<td><strong>' + esc(c.name) + '</strong></td>' +
        '<td><code>' + esc(c.glCode) + '</code></td>' +
        '<td class="num">' + (Number(c.monthlyCap) > 0 ? Acc.formatMoney(c.monthlyCap, s) : "No cap") + '</td>' +
        '<td class="actions-col"><button class="action-chip danger" data-remove-cat="' + esc(c.id) + '">Remove</button></td>' +
      '</tr>';
    }).join("");
  }

  function handleSettingsSubmit(e) {
    e.preventDefault();
    var currParts = $("setCurrency").value.split("|");
    var threshold = Math.max(0, parseFloat($("setApprovalThreshold").value) || 0);
    appState.settings = {
      companyName: $("setCompanyName").value.trim() || "My Organization",
      fundName: $("setFundName").value.trim() || "Petty Cash Fund",
      custodianName: $("setCustodian").value.trim() || "Sadham G",
      approverName: $("setApprover").value.trim() || "Approver",
      currencyCode: currParts[0] || "INR",
      currencySymbol: currParts[1] || "₹",
      imprestLimit: Math.max(0, parseFloat($("setImprestLimit").value) || 0),
      approvalThreshold: threshold,
      lowBalancePct: Math.min(100, Math.max(0, parseInt($("setLowBalancePct").value, 10) || 0)),
      openingFloat: Math.max(0, parseFloat($("setOpeningFloat").value) || 0)
    };
    appState.rules.autoApproveMax = threshold;
    persistAndRender();
    showToast("Settings saved.");
  }

  function handleAddCategory(e) {
    e.preventDefault();
    var name = $("newCatName").value.trim();
    var glCode = $("newCatGl").value.trim();
    var monthlyCap = Math.max(0, parseFloat($("newCatCap").value) || 0);
    if (!name || !glCode) return;

    appState.categories.push({
      id: "cat_" + Date.now(),
      name: name,
      glCode: glCode,
      monthlyCap: monthlyCap
    });
    $("newCatName").value = "";
    $("newCatGl").value = "";
    $("newCatCap").value = "";
    populateCategorySelects();
    persistAndRender();
    showToast("Added category " + name + ".");
  }

  /* ---------------- Reviewer & Voucher Modal ---------------- */

  function openVoucherModal(txId) {
    var tx = appState.transactions.find(function (t) { return t.id === txId; });
    if (!tx) return;
    var s = appState.settings;
    var cat = Acc.getCategory(appState, tx.categoryId);
    var lines = Acc.buildJournalLines(tx, appState);

    var receiptImg = tx.receiptData && tx.receiptData.indexOf("data:image") === 0
      ? '<img src="' + tx.receiptData + '" alt="Receipt preview" class="receipt-preview-img" />'
      : (tx.receiptName ? '<div style="margin-top:8px;font-size:12.5px">Attached receipt: <code>' + esc(tx.receiptName) + '</code></div>' : '<div style="margin-top:8px;font-size:12.5px;color:#64748b">No receipt attached</div>');

    var rejectionBlock = tx.status === "Rejected" && tx.rejectionReason
      ? '<div class="alert alert-danger" style="margin-top:10px"><span><strong>Rejection Reason:</strong> ' + esc(tx.rejectionReason) + '</span></div>'
      : '';

    $("voucherModalBody").innerHTML =
      '<div class="voucher-head">' +
        '<div><div style="font-size:17px;font-weight:700">' + esc(s.companyName) + '</div><div style="font-size:12.5px;color:#64748b">' + esc(s.fundName) + '</div></div>' +
        '<div style="text-align:right"><div style="font-size:15px;font-weight:700">' + esc(tx.voucher) + '</div><div>' + renderStatusBadge(tx.status) + '</div></div>' +
      '</div>' +
      '<div class="voucher-grid">' +
        '<div><span style="color:#64748b;font-size:12px">Date</span><div><strong>' + esc(tx.date) + '</strong></div></div>' +
        '<div><span style="color:#64748b;font-size:12px">Type</span><div><strong style="text-transform:capitalize">' + esc(tx.type) + '</strong></div></div>' +
        '<div><span style="color:#64748b;font-size:12px">Submitter</span><div><strong>' + esc(tx.payee) + '</strong></div></div>' +
        '<div><span style="color:#64748b;font-size:12px">Category / GL</span><div><strong>' + esc(cat ? cat.glCode + " - " + cat.name : (tx.type === "replenishment" ? appState.rules.bankGl : "Float Adjustment")) + '</strong></div></div>' +
        '<div><span style="color:#64748b;font-size:12px">Amount</span><div class="tabular" style="font-size:17px;font-weight:700">' + Acc.formatMoney(tx.amount, s) + '</div></div>' +
        '<div><span style="color:#64748b;font-size:12px">Channel</span><div><strong>' + esc(tx.method || "Cash Drawer") + '</strong></div></div>' +
      '</div>' +
      '<div style="margin-bottom:14px"><span style="color:#64748b;font-size:12px">Purpose</span><div>' + esc(tx.description) + '</div>' + receiptImg + rejectionBlock + '</div>' +
      '<div style="border-top:1px solid #e5eaf2;padding-top:10px">' +
        '<div style="font-size:12px;font-weight:700;margin-bottom:6px">Double-Entry Journal</div>' +
        lines.map(function (l) {
          return '<div style="display:flex;justify-content:space-between;font-size:12.5px;padding:2px 0"><span><strong>' + l.side + '</strong> ' + esc(l.account) + '</span><span class="tabular">' + Acc.formatMoney(l.amount, s) + '</span></div>';
        }).join("") +
      '</div>' +
      '<div class="voucher-signatures">' +
        '<div class="sig-box">Submitter: ' + esc(tx.payee) + '</div>' +
        '<div class="sig-box">Reviewer: ' + esc((currentSession && currentSession.name) || s.approverName) + '</div>' +
        '<div class="sig-box">Custodian: ' + esc(s.custodianName) + '</div>' +
      '</div>';

    var reviewBar = $("voucherReviewBar");
    if (Acc.isPendingStatus(tx.status)) {
      reviewBar.hidden = false;
      reviewBar.innerHTML =
        '<div class="reject-reason-box">' +
          '<input type="text" id="modalRejectReason" placeholder="Rejection reason (required if rejecting)..." />' +
        '</div>' +
        '<div class="review-btn-row">' +
          '<button type="button" class="btn btn-danger btn-sm" data-modal-reject="' + esc(tx.id) + '">Reject with Reason</button>' +
          '<button type="button" class="btn btn-cp-primary btn-sm" data-modal-approve="' + esc(tx.id) + '">Approve &amp; Add to Totals</button>' +
        '</div>';
    } else {
      reviewBar.hidden = true;
      reviewBar.innerHTML = "";
    }

    $("voucherModal").hidden = false;
  }

  /* ---------------- Render Orchestration ---------------- */

  function renderCurrentView() {
    if (currentView === "dashboard") renderDashboard();
    else if (currentView === "add-transaction") refreshTransactionLivePreview();
    else if (currentView === "transactions") renderTransactionsTable();
    else if (currentView === "reports") renderReports();
    else if (currentView === "accounting-rules") renderRulesForm();
    else if (currentView === "settings") renderSettings();
  }

  function renderAll() {
    renderChrome();
    renderCurrentView();
  }

  /* ---------------- Event Wiring ---------------- */

  function bindEvents() {
    $("signInForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var name = $("signInName").value.trim();
      var role = $("signInRole").value;
      if (!name) return;
      currentSession = { name: name, role: role, signedInAt: new Date().toISOString() };
      State.saveSession(currentSession);
      syncAuthVisibility();
      navigateTo("dashboard");
      showToast("Signed in as " + name + " (" + role + ").");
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

      var voucherBtn = e.target.closest("[data-view-voucher]");
      if (voucherBtn) {
        openVoucherModal(voucherBtn.getAttribute("data-view-voucher"));
        return;
      }

      var modalApproveBtn = e.target.closest("[data-modal-approve]");
      if (modalApproveBtn) {
        var txA = appState.transactions.find(function (t) { return t.id === modalApproveBtn.getAttribute("data-modal-approve"); });
        if (txA) {
          txA.status = "Approved";
          txA.rejectionReason = "";
          $("voucherModal").hidden = true;
          persistAndRender();
          showToast("Approved " + txA.voucher + " — added to approved totals.");
        }
        return;
      }

      var modalRejectBtn = e.target.closest("[data-modal-reject]");
      if (modalRejectBtn) {
        var reason = ($("modalRejectReason") ? $("modalRejectReason").value : "").trim();
        if (!reason) {
          showToast("Please enter a rejection reason before rejecting.", "error");
          if ($("modalRejectReason")) $("modalRejectReason").focus();
          return;
        }
        var txR = appState.transactions.find(function (t) { return t.id === modalRejectBtn.getAttribute("data-modal-reject"); });
        if (txR) {
          txR.status = "Rejected";
          txR.rejectionReason = reason;
          $("voucherModal").hidden = true;
          persistAndRender();
          showToast("Rejected " + txR.voucher + " (" + reason + ").", "warn");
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
        var delId = delBtn.getAttribute("data-delete-tx");
        var txD = appState.transactions.find(function (t) { return t.id === delId; });
        if (txD && confirm("Delete transaction " + txD.voucher + " (" + Acc.formatMoney(txD.amount, appState.settings) + ")?")) {
          appState.transactions = appState.transactions.filter(function (t) { return t.id !== delId; });
          persistAndRender();
          showToast("Deleted " + txD.voucher + ".", "warn");
        }
        return;
      }

      var removeCatBtn = e.target.closest("[data-remove-cat]");
      if (removeCatBtn) {
        if (appState.categories.length <= 1) {
          showToast("Keep at least one expense category.", "error");
          return;
        }
        var catId = removeCatBtn.getAttribute("data-remove-cat");
        appState.categories = appState.categories.filter(function (c) { return c.id !== catId; });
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
    $("mobileAddBtn").addEventListener("click", function () {
      navigateTo("add-transaction");
      prepareNewTransactionForm("expense");
    });

    $("quickAddTransactionBtn").addEventListener("click", function () {
      navigateTo("add-transaction");
      prepareNewTransactionForm("expense");
    });
    $("quickReplenishBtn").addEventListener("click", function () {
      navigateTo("add-transaction");
      prepareNewTransactionForm("replenishment");
    });

    $("globalSearchInput").addEventListener("input", function () {
      if (currentView === "dashboard") renderDashboard();
      else if (currentView === "transactions") {
        $("txSearchInput").value = $("globalSearchInput").value;
        renderTransactionsTable();
      }
    });

    $("exportReportCsvBtn").addEventListener("click", function () {
      var periodTx = Acc.sortChronological(getReportTransactions()).reverse();
      Acc.downloadCsv(
        "petty_cash_period_report.csv",
        ["Voucher", "Date", "Type", "Purpose", "Submitter", "Amount", "Status", "Rejection Reason"],
        periodTx.map(function (tx) {
          return [tx.voucher, tx.date, tx.type, tx.description, tx.payee, tx.amount, tx.status, tx.rejectionReason || ""];
        })
      );
      showToast("Exported period report CSV.");
    });

    document.querySelectorAll('input[name="txType"]').forEach(function (radio) {
      radio.addEventListener("change", function () {
        syncTransactionTypeFields();
        refreshTransactionLivePreview();
      });
    });

    ["txVoucher", "txDate", "txPayee", "txCategory", "txAmount", "txMethod", "txDescription"].forEach(function (id) {
      $(id).addEventListener("input", refreshTransactionLivePreview);
      $(id).addEventListener("change", refreshTransactionLivePreview);
    });

    $("txReceipt").addEventListener("change", function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      pendingReceiptUpload = { name: file.name, data: "" };
      if (file.type && file.type.indexOf("image/") === 0 && file.size <= 500000) {
        var reader = new FileReader();
        reader.onload = function () {
          pendingReceiptUpload.data = reader.result || "";
          updateReceiptUi();
          refreshTransactionLivePreview();
        };
        reader.readAsDataURL(file);
      } else {
        updateReceiptUi();
        refreshTransactionLivePreview();
      }
    });

    $("clearReceiptBtn").addEventListener("click", function () {
      pendingReceiptUpload = { name: "", data: "" };
      $("txReceipt").value = "";
      updateReceiptUi();
      refreshTransactionLivePreview();
    });

    $("resetTxFormBtn").addEventListener("click", function () {
      prepareNewTransactionForm("expense");
    });

    $("transactionForm").addEventListener("submit", handleTransactionSubmit);

    ["txSearchInput", "txTypeFilter", "txCategoryFilter", "txStatusFilter", "txMissingReceiptOnly"].forEach(function (id) {
      $(id).addEventListener("input", renderTransactionsTable);
      $(id).addEventListener("change", renderTransactionsTable);
    });

    $("exportLedgerCsvBtn").addEventListener("click", function () {
      var rows = getFilteredLedgerRows();
      Acc.downloadCsv(
        "petty_cash_ledger.csv",
        ["Voucher", "Date", "Type", "Submitter", "Category", "Purpose", "Status", "Amount", "Approved Balance", "Receipt", "Rejection Reason"],
        rows.map(function (tx) {
          var cat = Acc.getCategory(appState, tx.categoryId);
          return [
            tx.voucher, tx.date, tx.type, tx.payee,
            cat ? cat.name : tx.type, tx.description, tx.status,
            tx.delta, tx.runningBalance, tx.receiptName || "", tx.rejectionReason || ""
          ];
        })
      );
      showToast("Exported ledger CSV.");
    });

    $("applyReportRangeBtn").addEventListener("click", renderReports);
    $("printReportBtn").addEventListener("click", function () { window.print(); });
    $("printVoucherBtn").addEventListener("click", function () { window.print(); });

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
      showToast("Downloaded JSON backup.");
    });

    $("importBackupInput").addEventListener("change", function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var parsed = JSON.parse(reader.result);
          if (!parsed || !parsed.settings || !Array.isArray(parsed.transactions)) {
            throw new Error("Invalid backup format");
          }
          appState = parsed;
          populateCategorySelects();
          persistAndRender();
          showToast("Backup restored successfully.");
        } catch (err) {
          showToast("Could not restore JSON backup: invalid file.", "error");
        }
      };
      reader.readAsText(file);
      e.target.value = "";
    });

    $("loadSampleDataBtn").addEventListener("click", function () {
      if (confirm("Load sample demo transactions and settings?")) {
        appState = State.createSampleState();
        populateCategorySelects();
        persistAndRender();
        showToast("Demo dataset loaded.");
      }
    });

    $("clearAllDataBtn").addEventListener("click", function () {
      if (confirm("Reset all balances, rules, and transactions back to 0?")) {
        appState = State.createZeroState();
        populateCategorySelects();
        persistAndRender();
        showToast("Everything reset to zero.", "warn");
      }
    });
  }

  function init() {
    populateCategorySelects();
    bindEvents();
    prepareNewTransactionForm("expense");
    syncAuthVisibility();
  }

  document.addEventListener("DOMContentLoaded", init);
})(window);
