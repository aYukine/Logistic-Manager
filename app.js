const state = {
  apiBase:
    window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
      ? "http://localhost:8062"
      : "https://apilogistic.phayuk.com",
  token: sessionStorage.getItem("token") || "",
  user: JSON.parse(sessionStorage.getItem("user") || "null"),
  products: [],
  deliveryTypes: [],
  sales: [],
  salesCacheByDate: {},
  selectedSalesDate: getTodayIso(),
  editingProductId: null,
  editingSaleId: null,
};

const el = {
  loginView: document.getElementById("loginView"),
  appView: document.getElementById("appView"),
  loginForm: document.getElementById("loginForm"),
  username: document.getElementById("username"),
  password: document.getElementById("password"),
  loginError: document.getElementById("loginError"),
  userBadge: document.getElementById("userBadge"),
  logoutBtn: document.getElementById("logoutBtn"),
  editorWorkspace: document.getElementById("editorWorkspace"),
  salesDayRow: document.getElementById("salesDayRow"),
  salesDayHint: document.getElementById("salesDayHint"),
  buildReportBtn: document.getElementById("buildReportBtn"),
  downloadPdfBtn: document.getElementById("downloadPdfBtn"),
  reportWrap: document.getElementById("reportWrap"),

  productForm: document.getElementById("productForm"),
  productName: document.getElementById("productName"),
  productStock: document.getElementById("productStock"),
  productSubmit: document.getElementById("productSubmit"),
  cancelProductEdit: document.getElementById("cancelProductEdit"),
  productsList: document.getElementById("productsList"),

  saleForm: document.getElementById("saleForm"),
  saleDate: document.getElementById("saleDate"),
  saleDestination: document.getElementById("saleDestination"),
  saleType: document.getElementById("saleType"),
  saleStatus: document.getElementById("saleStatus"),
  saleTotal: document.getElementById("saleTotal"),
  saleDeliveryPrice: document.getElementById("saleDeliveryPrice"),
  saleProductOptions: document.getElementById("saleProductOptions"),
  saleSubmit: document.getElementById("saleSubmit"),
  cancelSaleEdit: document.getElementById("cancelSaleEdit"),
  salesList: document.getElementById("salesList"),
};

function getTodayIso() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function buildSalesDayOptions(count = 10) {
  const dates = [];
  const now = new Date();

  for (let i = 0; i < count; i += 1) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    dates.push(`${yyyy}-${mm}-${dd}`);
  }

  return dates;
}

function isEditor() {
  return state.user?.user_priv === "editor";
}

function flashSuccess(element) {
  if (!element) {
    return;
  }

  element.classList.remove("glow-success");
  void element.offsetWidth;
  element.classList.add("glow-success");
  setTimeout(() => element.classList.remove("glow-success"), 1000);
}

async function api(path, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };

  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }

  const response = await fetch(`${state.apiBase}${path}`, {
    ...options,
    headers,
  });

  if (response.status === 204) {
    return null;
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message = data?.detail || "Request failed";
    throw new Error(message);
  }

  return data;
}

function getProductItemsFromForm() {
  return Array.from(el.saleProductOptions.querySelectorAll("input[data-product-id]"))
    .map((input) => ({
      product_id: Number(input.dataset.productId),
      qty: Number(input.value || 0),
    }))
    .filter((item) => item.qty > 0);
}

function renderProducts() {
  el.productsList.innerHTML = "";
  const viewerProductsList = document.getElementById("viewerProductsList");
  if (viewerProductsList) {
    viewerProductsList.innerHTML = "";
  }

  if (state.products.length === 0) {
    el.productsList.innerHTML = `<div class="item"><small>No products yet.</small></div>`;
    if (viewerProductsList) {
      viewerProductsList.innerHTML = `<div class="item"><small>No products yet.</small></div>`;
    }
    return;
  }

  state.products.forEach((product) => {
    const item = document.createElement("div");
    item.className = "item";

    const actions = isEditor()
      ? `<div class="inline-form">
           <button data-action="edit" data-id="${product.product_id}" class="secondary">Edit</button>
           <button data-action="delete" data-id="${product.product_id}" class="danger">Delete</button>
         </div>`
      : "";

    const html = `
      <div>
        <strong>${escapeHtml(product.product_name)}</strong>
        <small>Stock: ${Number(product.stock_qty || 0)}</small>
      </div>
      ${actions}
    `;

    // Render to editor list
    const editorItem = document.createElement("div");
    editorItem.className = "item";
    editorItem.innerHTML = html;
    el.productsList.appendChild(editorItem);

    // Render to viewer list
    if (viewerProductsList) {
      const viewerItem = document.createElement("div");
      viewerItem.className = "item";
      viewerItem.innerHTML = html;
      viewerProductsList.appendChild(viewerItem);
    }
  });

  el.saleProductOptions.innerHTML = state.products
    .map(
      (p) => `
      <label class="qty-row">
        <span>${escapeHtml(p.product_name)}</span>
        <input type="number" min="0" step="1" value="0" data-product-id="${p.product_id}" />
      </label>
    `
    )
    .join("");
}

function renderSales() {
  el.salesList.innerHTML = "";
  el.salesDayHint.textContent = `Showing sales for ${state.selectedSalesDate}`;

  if (state.sales.length === 0) {
    el.salesList.innerHTML = `<div class="item"><small>No sales for this day.</small></div>`;
    return;
  }

  state.sales.forEach((sale, index) => {
    const item = document.createElement("div");
    item.className = "item";

    const productText = sale.product_items.length
      ? sale.product_items.map((entry) => `${escapeHtml(entry.product_name)} x${entry.qty}`).join(", ")
      : "-";

    const actions = isEditor()
      ? `<div class="inline-form">
           <select class="status-select" data-sale-action="status-select" data-id="${sale.sale_id}">
             <option ${sale.delivery_status === "Success" ? "selected" : ""}>Success</option>
             <option ${sale.delivery_status === "Not success" ? "selected" : ""}>Not success</option>
           </select>
           <button data-sale-action="status" data-id="${sale.sale_id}">Update Status</button>
           <button data-sale-action="edit" data-id="${sale.sale_id}" class="secondary">Edit</button>
           <button data-sale-action="delete" data-id="${sale.sale_id}" class="danger">Delete</button>
         </div>`
      : "";

    item.innerHTML = `
      <div>
        <strong>${index + 1}. ${escapeHtml(sale.delivery_destination)}</strong>
        <small>
          ${sale.delivery_type} | ${sale.delivery_status}<br/>
          Total: ${formatMoney(sale.total_price)} | Delivery: ${formatMoney(sale.delivery_price)}<br/>
          <strong>Products:</strong> ${productText}
        </small>
      </div>
      ${actions}
    `;

    el.salesList.appendChild(item);
  });
}

function renderSalesDayRow() {
  const options = buildSalesDayOptions(12);
  el.salesDayRow.innerHTML = options
    .map((dateStr, index) => {
      const label = index === 0 ? `Today (${dateStr})` : dateStr;
      const active = dateStr === state.selectedSalesDate ? "active" : "";
      return `<button class="day-chip ${active}" data-day="${dateStr}">${label}</button>`;
    })
    .join("");
}

function formatMoney(value) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(value || 0));
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function setEditorUiState() {
  const editor = isEditor();
  if (!editor) {
    return;
  }

  el.productForm.classList.toggle("muted", !editor);
  el.saleForm.classList.toggle("muted", !editor);

  for (const element of [
    ...el.productForm.querySelectorAll("input, button"),
    ...el.saleForm.querySelectorAll("input, button, select"),
  ]) {
    element.disabled = !editor;
  }
}

function resetProductForm() {
  state.editingProductId = null;
  el.productForm.reset();
  el.productStock.value = "0";
  el.productSubmit.textContent = "Add Product";
  el.cancelProductEdit.classList.add("hidden");
}

function resetSaleForm() {
  state.editingSaleId = null;
  el.saleForm.reset();
  el.saleDeliveryPrice.value = "2.5";
  el.saleSubmit.textContent = "Create Sale";
  el.cancelSaleEdit.classList.add("hidden");
  el.saleProductOptions.querySelectorAll("input[data-product-id]").forEach((input) => {
    input.value = "0";
  });
}

async function refreshData() {
  // Always load products for both editors and viewers
  state.products = await api("/products");
  renderProducts();

  // always refresh delivery types for the datalist
  try {
    state.deliveryTypes = await api("/delivery-types");
    const list = document.getElementById("saleTypeList");
    if (list) {
      list.innerHTML = state.deliveryTypes.map((t) => `<option value="${escapeHtml(t)}">`).join("");
    }
  } catch (e) {
    // ignore
  }

  await loadSalesForSelectedDate();
}

async function loadSalesForSelectedDate(force = false) {
  const day = state.selectedSalesDate;
  if (!force && state.salesCacheByDate[day]) {
    state.sales = state.salesCacheByDate[day];
    renderSales();
    return;
  }

  const encodedDate = encodeURIComponent(day);
  const filteredSales = await api(`/sales?delivery_date=${encodedDate}`);
  state.salesCacheByDate[day] = filteredSales;
  state.sales = filteredSales;
  renderSales();
}

async function tryAutoLogin() {
  if (!state.token) {
    showLogin();
    return;
  }

  try {
    state.user = await api("/auth/me");
    showApp();
    await refreshData();
  } catch {
    logout();
  }
}

function showLogin() {
  el.loginView.classList.remove("hidden");
  el.appView.classList.add("hidden");
}

function showApp() {
  el.loginView.classList.add("hidden");
  el.appView.classList.remove("hidden");
  el.userBadge.textContent = `Signed in as ${state.user.username} (${state.user.user_priv})`;
  el.editorWorkspace.classList.toggle("hidden", !isEditor());
  
  // Show viewer products section only for viewers
  const viewerProducts = document.getElementById("viewerProducts");
  if (viewerProducts) {
    viewerProducts.classList.toggle("hidden", isEditor());
  }
  
  renderSalesDayRow();
  setEditorUiState();
}

function logout() {
  state.token = "";
  state.user = null;
  state.salesCacheByDate = {};
  state.editingProductId = null;
  state.editingSaleId = null;
  sessionStorage.removeItem("token");
  sessionStorage.removeItem("user");
  showLogin();
}



el.loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  el.loginError.textContent = "";

  try {
    const result = await api("/auth/login", {
      method: "POST",
      body: JSON.stringify({
        username: el.username.value.trim(),
        password: el.password.value,
      }),
    });

    state.token = result.access_token;
    state.user = result.user;
    sessionStorage.setItem("token", state.token);
    sessionStorage.setItem("user", JSON.stringify(state.user));

    showApp();
    await refreshData();
    el.loginForm.reset();
  } catch (err) {
    el.loginError.textContent = err.message;
  }
});

el.logoutBtn.addEventListener("click", logout);

el.productForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const payload = {
      product_name: el.productName.value.trim(),
      stock_qty: Number(el.productStock.value || 0),
    };
    if (state.editingProductId) {
      await api(`/products/${state.editingProductId}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
    } else {
      await api("/products", { method: "POST", body: JSON.stringify(payload) });
    }
    flashSuccess(el.productSubmit);
    resetProductForm();
    await refreshData();
  } catch (err) {
    alert(err.message);
  }
});

el.cancelProductEdit.addEventListener("click", resetProductForm);

el.productsList.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) {
    return;
  }

  const id = Number(button.dataset.id);
  const action = button.dataset.action;
  const target = state.products.find((p) => p.product_id === id);
  if (!target) {
    return;
  }

  if (action === "edit") {
    state.editingProductId = id;
    el.productName.value = target.product_name;
    el.productStock.value = String(target.stock_qty ?? 0);
    el.productSubmit.textContent = "Save Product";
    el.cancelProductEdit.classList.remove("hidden");
  }

  if (action === "delete") {
    if (!confirm(`Delete product #${id}?`)) {
      return;
    }
    await api(`/products/${id}`, { method: "DELETE" })
      .then(() => flashSuccess(button))
      .catch((err) => alert(err.message));
    await refreshData();
  }
});

el.saleForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const payload = {
    delivery_date: el.saleDate.value || null,
    delivery_destination: el.saleDestination.value.trim(),
    delivery_type: el.saleType.value,
    delivery_status: el.saleStatus.value,
    total_price: Number(el.saleTotal.value),
    delivery_price: Number(el.saleDeliveryPrice.value),
    product_items: getProductItemsFromForm(),
  };

  try {
    if (state.editingSaleId) {
      await api(`/sales/${state.editingSaleId}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
    } else {
      await api("/sales", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    }

    flashSuccess(el.saleSubmit);
    resetSaleForm();
    state.salesCacheByDate = {};
    await loadSalesForSelectedDate(true);
  } catch (err) {
    alert(err.message);
  }
});

el.cancelSaleEdit.addEventListener("click", resetSaleForm);

el.salesList.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-sale-action]");
  if (!button) {
    return;
  }

  const id = Number(button.dataset.id);
  const action = button.dataset.saleAction;
  const target = state.sales.find((s) => s.sale_id === id);
  if (!target) {
    return;
  }

  if (action === "edit") {
    state.editingSaleId = id;
    el.saleDate.value = target.delivery_date;
    el.saleDestination.value = target.delivery_destination;
    el.saleType.value = target.delivery_type;
    el.saleStatus.value = target.delivery_status;
    el.saleTotal.value = target.total_price;
    el.saleDeliveryPrice.value = target.delivery_price;

    const qtyByProduct = new Map(target.product_items.map((entry) => [entry.product_id, entry.qty]));
    el.saleProductOptions.querySelectorAll("input[data-product-id]").forEach((input) => {
      const productId = Number(input.dataset.productId);
      input.value = String(qtyByProduct.get(productId) || 0);
    });

    el.saleSubmit.textContent = "Save Sale";
    el.cancelSaleEdit.classList.remove("hidden");
  }

  if (action === "status") {
    const row = button.closest(".item");
    const select = row?.querySelector('select[data-sale-action="status-select"]');
    const selectedStatus = select?.value;
    if (!selectedStatus) {
      return;
    }

    await api(`/sales/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ delivery_status: selectedStatus }),
    })
      .then(() => flashSuccess(button))
      .catch((err) => alert(err.message));

    state.salesCacheByDate = {};
    await loadSalesForSelectedDate(true);
  }

  if (action === "delete") {
    if (!confirm(`Delete sale #${id}?`)) {
      return;
    }
    await api(`/sales/${id}`, { method: "DELETE" })
      .then(() => flashSuccess(button))
      .catch((err) => alert(err.message));
    state.salesCacheByDate = {};
    await loadSalesForSelectedDate(true);
  }
});

el.salesDayRow.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-day]");
  if (!button) {
    return;
  }

  const selectedDay = button.dataset.day;
  if (!selectedDay || selectedDay === state.selectedSalesDate) {
    return;
  }

  state.selectedSalesDate = selectedDay;
  renderSalesDayRow();
  el.reportWrap.classList.add("hidden");
  el.reportWrap.innerHTML = "";
  await loadSalesForSelectedDate();
});

function renderReportTable() {
  const rows = state.sales;
  if (rows.length === 0) {
    el.reportWrap.innerHTML = `<div class="item"><small>No sales data for this day.</small></div>`;
    el.reportWrap.classList.remove("hidden");
    return;
  }

  const totals = getDayTotals(rows);

  const body = rows
    .map((sale, index) => {
      const items = sale.product_items.length
        ? sale.product_items.map((item) => `${escapeHtml(item.product_name)} x${item.qty}`).join(", ")
        : "-";

      const qtySum = sale.product_items.reduce((sum, item) => sum + Number(item.qty || 0), 0);

      const rowClass = sale.delivery_status !== "Success" ? "muted-row" : "";
      return `
      <tr class="${rowClass}">
        <td>${index + 1}</td>
        <td>${escapeHtml(sale.delivery_destination)}</td>
        <td>${sale.delivery_status}</td>
        <td>${formatMoney(sale.total_price)}</td>
        <td>${qtySum}</td>
        <td>${formatMoney(sale.delivery_price)}</td>
        <td>${sale.delivery_type}</td>
        <td>${items}</td>
      </tr>
      `;
    })
    .join("");

  el.reportWrap.innerHTML = `
    <table class="report-table">
      <thead>
        <tr>
          <th>N.O</th>
          <th>Destination</th>
          <th>Status</th>
          <th>Price (USD)</th>
          <th>QTY</th>
          <th>Delivery Fee</th>
          <th>Method</th>
          <th>Items</th>
        </tr>
      </thead>
      <tbody>
        ${body}
      </tbody>
      <tfoot>
        <tr>
          <td colspan="3">Totals</td>
          <td>${formatMoney(totals.totalPrice)}</td>
          <td>${totals.totalQty}</td>
          <td>${formatMoney(totals.totalDelivery)}</td>
          <td colspan="2">Grand: ${formatMoney(totals.grandTotal)}</td>
        </tr>
      </tfoot>
    </table>
  `;

  el.reportWrap.classList.remove("hidden");
}

function getDayTotals(sales) {
  // only include sales with delivery_status === 'Success'
  const successSales = sales.filter((s) => s.delivery_status === "Success");
  const totalPrice = successSales.reduce((sum, sale) => sum + Number(sale.total_price || 0), 0);
  const totalDelivery = successSales.reduce((sum, sale) => sum + Number(sale.delivery_price || 0), 0);
  const totalQty = successSales.reduce(
    (sum, sale) => sum + sale.product_items.reduce((qtySum, item) => qtySum + Number(item.qty || 0), 0),
    0
  );

  return {
    totalPrice,
    totalDelivery,
    totalQty,
    grandTotal: totalPrice - totalDelivery,
  };
}

async function downloadDayReportImage() {
  if (state.sales.length === 0) {
    alert("No sales data for selected day.");
    return;
  }

  const totals = getDayTotals(state.sales);
  const rows = state.sales;

  const columns = [
    { key: "no", label: "N.O", width: 70, align: "center" },
    { key: "destination", label: "Destination", width: 360, align: "left" },
    { key: "status", label: "Status", width: 170, align: "left" },
    { key: "price", label: "Price (USD)", width: 180, align: "right" },
    { key: "qty", label: "QTY", width: 90, align: "center" },
    { key: "delivery", label: "Delivery Fee", width: 180, align: "right" },
    { key: "method", label: "Method", width: 180, align: "left" },
    { key: "items", label: "Items", width: 620, align: "left" },
  ];

  const margin = 28;
  const tableWidth = columns.reduce((sum, col) => sum + col.width, 0);
  const baseFont = 20;
  const lineHeight = 28;
  const cellPadX = 10;
  const cellPadY = 8;
  const titleHeight = 52;
  const subtitleHeight = 38;
  const headerHeight = 42;
  const footerHeight = 44;

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    alert("Your browser does not support canvas export.");
    return;
  }

  const fontFamily = "'Noto Sans Khmer','Khmer OS','Segoe UI',Arial,sans-serif";
  ctx.font = `${baseFont}px ${fontFamily}`;

  function wrapText(text, maxWidth) {
    const source = String(text || "-");
    const words = source.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      return ["-"];
    }

    const lines = [];
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth || !current) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) {
      lines.push(current);
    }
    return lines;
  }

  const preparedRows = rows.map((sale, index) => {
    const qtySum = sale.product_items.reduce((sum, item) => sum + Number(item.qty || 0), 0);
    const itemsText = sale.product_items.length
      ? sale.product_items.map((item) => `${item.product_name} x${item.qty}`).join(", ")
      : "-";

    const values = {
      no: String(index + 1),
      destination: sale.delivery_destination || "-",
      status: sale.delivery_status || "-",
      price: formatMoney(sale.total_price),
      qty: String(qtySum),
      delivery: formatMoney(sale.delivery_price),
      method: sale.delivery_type || "-",
      items: itemsText,
    };

    const wrapped = {};
    let maxLines = 1;
    for (const col of columns) {
      const innerWidth = col.width - cellPadX * 2;
      wrapped[col.key] = wrapText(values[col.key], innerWidth);
      maxLines = Math.max(maxLines, wrapped[col.key].length);
    }

    return {
      wrapped,
      height: Math.max(40, maxLines * lineHeight + cellPadY * 2),
      muted: sale.delivery_status !== "Success",
    };
  });

  const rowsHeight = preparedRows.reduce((sum, row) => sum + row.height, 0);
  const canvasWidth = tableWidth + margin * 2;
  const canvasHeight = margin * 2 + titleHeight + subtitleHeight + headerHeight + rowsHeight + footerHeight;

  canvas.width = canvasWidth;
  canvas.height = canvasHeight;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  ctx.fillStyle = "#111111";
  ctx.font = `bold 36px ${fontFamily}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  let y = margin;
  const xStart = margin;
  ctx.fillText("Daily Sales Report", xStart, y);
  y += titleHeight;

  ctx.font = `bold 24px ${fontFamily}`;
  ctx.fillText(`Date: ${state.selectedSalesDate}`, xStart, y);
  y += subtitleHeight;

  ctx.fillStyle = "#0d6a5d";
  ctx.fillRect(xStart, y, tableWidth, headerHeight);

  ctx.font = `bold ${baseFont}px ${fontFamily}`;
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "middle";

  let x = xStart;
  for (const col of columns) {
    ctx.strokeStyle = "#d7dfdb";
    ctx.strokeRect(x, y, col.width, headerHeight);
    ctx.textAlign = col.align === "right" ? "right" : col.align === "center" ? "center" : "left";
    const tx = col.align === "right" ? x + col.width - cellPadX : col.align === "center" ? x + col.width / 2 : x + cellPadX;
    ctx.fillText(col.label, tx, y + headerHeight / 2);
    x += col.width;
  }

  y += headerHeight;
  ctx.font = `${baseFont}px ${fontFamily}`;

  for (const row of preparedRows) {
    x = xStart;
    const rowTextColor = row.muted ? "#8a8a8a" : "#111111";
    for (const col of columns) {
      ctx.strokeStyle = "#d9d9d9";
      ctx.strokeRect(x, y, col.width, row.height);
      ctx.fillStyle = rowTextColor;
      ctx.textAlign = col.align === "right" ? "right" : col.align === "center" ? "center" : "left";
      ctx.textBaseline = "top";
      const tx = col.align === "right" ? x + col.width - cellPadX : col.align === "center" ? x + col.width / 2 : x + cellPadX;
      const lines = row.wrapped[col.key];
      for (let i = 0; i < lines.length; i += 1) {
        const ty = y + cellPadY + i * lineHeight;
        ctx.fillText(lines[i], tx, ty);
      }
      x += col.width;
    }
    y += row.height;
  }

  ctx.fillStyle = "#f8fbfa";
  ctx.fillRect(xStart, y, tableWidth, footerHeight);
  ctx.strokeStyle = "#d9d9d9";
  ctx.strokeRect(xStart, y, tableWidth, footerHeight);

  const totalsText = `Totals | Price: ${formatMoney(totals.totalPrice)} | QTY: ${totals.totalQty} | Delivery: ${formatMoney(
    totals.totalDelivery
  )} | Grand: ${formatMoney(totals.grandTotal)}`;
  ctx.font = `bold ${baseFont}px ${fontFamily}`;
  ctx.fillStyle = "#1f2b22";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(totalsText, xStart + cellPadX, y + footerHeight / 2);

  canvas.toBlob((blob) => {
    if (!blob) {
      alert("Failed to generate image.");
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `daily-sales-${state.selectedSalesDate}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }, "image/png");
}

el.buildReportBtn.addEventListener("click", () => {
  renderReportTable();
  flashSuccess(el.buildReportBtn);
});

el.downloadPdfBtn.addEventListener("click", () => {
  downloadDayReportImage();
  flashSuccess(el.downloadPdfBtn);
});

tryAutoLogin();
