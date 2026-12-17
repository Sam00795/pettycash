(function (global) {
  "use strict";

  var PALETTE = ["#0f766e", "#2563eb", "#d97706", "#7c3aed", "#dc2626", "#0891b2", "#475569"];

  function renderCategoryDonut(container, state) {
    if (!container) return;
    var expenses = state.transactions.filter(function (t) {
      return t.type === "expense" && t.status !== "Rejected";
    });

    if (!expenses.length) {
      container.innerHTML = '<div class="empty-state">No expenses recorded yet.</div>';
      return;
    }

    var totals = {};
    var grandTotal = 0;
    expenses.forEach(function (t) {
      var amt = Number(t.amount) || 0;
      grandTotal += amt;
      var cat = global.PettyAccounting.getCategory(state, t.categoryId);
      var key = cat ? cat.name : "Uncategorized";
      totals[key] = (totals[key] || 0) + amt;
    });

    var entries = Object.keys(totals)
      .map(function (name, idx) {
        return { name: name, amount: totals[name], color: PALETTE[idx % PALETTE.length] };
      })
      .sort(function (a, b) { return b.amount - a.amount; });

    var r = 64;
    var c = 2 * Math.PI * r;
    var offset = 0;
    var circles = entries.map(function (e) {
      var frac = grandTotal > 0 ? e.amount / grandTotal : 0;
      var dash = frac * c;
      var seg = '<circle cx="85" cy="85" r="' + r + '" fill="transparent" stroke="' + e.color + '" stroke-width="22" stroke-dasharray="' + dash.toFixed(2) + ' ' + c.toFixed(2) + '" stroke-dashoffset="' + (-offset).toFixed(2) + '"><title>' + e.name + ': ' + global.PettyAccounting.formatMoney(e.amount, state.settings) + '</title></circle>';
      offset += dash;
      return seg;
    }).join("");

    var svg =
      '<svg width="170" height="170" viewBox="0 0 170 170" style="flex-shrink:0">' +
      '<g transform="rotate(-90 85 85)">' + circles + '</g>' +
      '<text x="85" y="80" text-anchor="middle" font-size="11" fill="#64748b">Total Spend</text>' +
      '<text x="85" y="99" text-anchor="middle" font-size="14" font-weight="700" fill="#0f172a">' +
      global.PettyAccounting.formatMoney(grandTotal, state.settings) + '</text>' +
      '</svg>';

    var legend = '<div class="donut-legend">' + entries.map(function (e) {
      var pct = grandTotal > 0 ? Math.round((e.amount / grandTotal) * 100) : 0;
      return '<div class="donut-legend-row">' +
        '<span class="donut-legend-name"><i class="swatch" style="background:' + e.color + '"></i>' + escapeHtml(e.name) + '</span>' +
        '<span class="tabular"><strong>' + global.PettyAccounting.formatMoney(e.amount, state.settings) + '</strong> (' + pct + '%)</span>' +
        '</div>';
    }).join("") + '</div>';

    container.innerHTML = svg + legend;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch];
    });
  }

  global.PettyCharts = {
    renderCategoryDonut: renderCategoryDonut
  };
})(window);
