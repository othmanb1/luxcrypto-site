const API = {
  marketsUsd:
    "https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=50&page=1&sparkline=false&price_change_percentage=24h",
  marketsEur:
    "https://api.coingecko.com/api/v3/coins/markets?vs_currency=eur&order=market_cap_desc&per_page=50&page=1&sparkline=false&price_change_percentage=24h",
  global: "https://api.coingecko.com/api/v3/global",
  chart: (id, days) =>
    `https://api.coingecko.com/api/v3/coins/${id}/market_chart?vs_currency=usd&days=${days}`,
  news: "https://min-api.cryptocompare.com/data/v2/news/?lang=EN",
};

const state = {
  coinsUsd: [],
  eurById: new Map(),
  filtered: [],
  sortBy: "rank",
  search: "",
  selectedCoinId: "",
  chartDays: 7,
  portfolio: loadPortfolio(),
};

const el = {
  marketCap: document.getElementById("marketCap"),
  volume24h: document.getElementById("volume24h"),
  btcDominance: document.getElementById("btcDominance"),
  activeCoins: document.getElementById("activeCoins"),
  marketTableBody: document.getElementById("marketTableBody"),
  searchInput: document.getElementById("searchInput"),
  sortSelect: document.getElementById("sortSelect"),
  refreshBtn: document.getElementById("refreshBtn"),
  lastUpdate: document.getElementById("lastUpdate"),
  chartCoin: document.getElementById("chartCoin"),
  chartCoinLabel: document.getElementById("chartCoinLabel"),
  chartRangeLabel: document.getElementById("chartRangeLabel"),
  chartLine: document.getElementById("chartLine"),
  chartFill: document.getElementById("chartFill"),
  chartGrid: document.getElementById("chartGrid"),
  rangeBtns: document.querySelectorAll(".range-btn"),
  gainersList: document.getElementById("gainersList"),
  losersList: document.getElementById("losersList"),
  convertCoin: document.getElementById("convertCoin"),
  convertAmount: document.getElementById("convertAmount"),
  usdResult: document.getElementById("usdResult"),
  eurResult: document.getElementById("eurResult"),
  portfolioCoin: document.getElementById("portfolioCoin"),
  portfolioQty: document.getElementById("portfolioQty"),
  portfolioEntry: document.getElementById("portfolioEntry"),
  portfolioCurrency: document.getElementById("portfolioCurrency"),
  portfolioForm: document.getElementById("portfolioForm"),
  portfolioBody: document.getElementById("portfolioBody"),
  portfolioSummary: document.getElementById("portfolioSummary"),
  newsGrid: document.getElementById("newsGrid"),
};

async function init() {
  bindEvents();
  await loadAllData();
}

function bindEvents() {
  el.searchInput.addEventListener("input", (event) => {
    state.search = event.target.value.trim().toLowerCase();
    applyFiltersAndRender();
  });

  el.sortSelect.addEventListener("change", (event) => {
    state.sortBy = event.target.value;
    applyFiltersAndRender();
  });

  el.refreshBtn.addEventListener("click", loadAllData);

  el.chartCoin.addEventListener("change", async (event) => {
    state.selectedCoinId = event.target.value;
    await renderChart();
  });

  el.rangeBtns.forEach((btn) => {
    btn.addEventListener("click", async () => {
      el.rangeBtns.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.chartDays = Number(btn.dataset.days);
      el.chartRangeLabel.textContent = `Periode: ${state.chartDays} jours`;
      await renderChart();
    });
  });

  el.convertCoin.addEventListener("change", renderConverter);
  el.convertAmount.addEventListener("input", renderConverter);

  el.portfolioForm.addEventListener("submit", (event) => {
    event.preventDefault();
    addPortfolioPosition();
  });
}

async function loadAllData() {
  el.refreshBtn.disabled = true;
  el.refreshBtn.textContent = "Chargement...";

  try {
    const [usdRes, eurRes, globalRes, newsRes] = await Promise.all([
      fetch(API.marketsUsd),
      fetch(API.marketsEur),
      fetch(API.global),
      fetch(API.news),
    ]);

    if (!usdRes.ok || !eurRes.ok || !globalRes.ok) {
      throw new Error("Impossible de recuperer les donnees marche.");
    }

    const [usdData, eurData, globalData, newsData] = await Promise.all([
      usdRes.json(),
      eurRes.json(),
      globalRes.json(),
      newsRes.ok ? newsRes.json() : Promise.resolve({ Data: [] }),
    ]);

    state.coinsUsd = usdData;
    state.eurById = new Map(eurData.map((coin) => [coin.id, coin.current_price]));
    state.selectedCoinId = state.selectedCoinId || state.coinsUsd[0]?.id || "";

    renderGlobal(globalData.data);
    renderCoinSelectors();
    applyFiltersAndRender();
    renderAlerts();
    renderConverter();
    renderPortfolio();
    await renderChart();
    renderNews(newsData.Data || []);
    updateTimestamp();
  } catch (error) {
    el.marketTableBody.innerHTML =
      '<tr><td colspan="7" class="empty">Erreur API. Reessaie dans quelques secondes.</td></tr>';
    el.newsGrid.innerHTML =
      '<article class="news-card"><p class="empty">Impossible de charger les news pour le moment.</p></article>';
    console.error(error);
  } finally {
    el.refreshBtn.disabled = false;
    el.refreshBtn.textContent = "Rafraichir";
  }
}

function renderGlobal(global) {
  el.marketCap.textContent = formatCompact(global.total_market_cap.usd, "USD");
  el.volume24h.textContent = formatCompact(global.total_volume.usd, "USD");
  el.btcDominance.textContent = `${Number(global.market_cap_percentage.btc).toFixed(2)}%`;
  el.activeCoins.textContent = Number(global.active_cryptocurrencies).toLocaleString("fr-FR");
}

function applyFiltersAndRender() {
  const filtered = state.coinsUsd.filter((coin) => {
    const txt = `${coin.name} ${coin.symbol}`.toLowerCase();
    return txt.includes(state.search);
  });

  filtered.sort((a, b) => {
    if (state.sortBy === "rank") return a.market_cap_rank - b.market_cap_rank;
    if (state.sortBy === "change_desc")
      return b.price_change_percentage_24h - a.price_change_percentage_24h;
    if (state.sortBy === "change_asc")
      return a.price_change_percentage_24h - b.price_change_percentage_24h;
    if (state.sortBy === "volume_desc") return b.total_volume - a.total_volume;
    return 0;
  });

  state.filtered = filtered;
  renderMarketTable();
}

function renderMarketTable() {
  if (!state.filtered.length) {
    el.marketTableBody.innerHTML =
      '<tr><td colspan="7" class="empty">Aucun resultat pour cette recherche.</td></tr>';
    return;
  }

  el.marketTableBody.innerHTML = state.filtered
    .map((coin) => {
      const change = Number(coin.price_change_percentage_24h || 0);
      const eur = state.eurById.get(coin.id);
      return `
        <tr>
          <td>${coin.market_cap_rank}</td>
          <td>
            <div class="token">
              <img src="${coin.image}" alt="${escapeHtml(coin.symbol)}" />
              <div>
                <strong>${escapeHtml(coin.name)}</strong>
                <p class="muted">${escapeHtml(coin.symbol.toUpperCase())}</p>
              </div>
            </div>
          </td>
          <td>${formatMoney(coin.current_price, "USD")}</td>
          <td>${formatMoney(eur, "EUR")}</td>
          <td><span class="chip ${change >= 0 ? "up" : "down"}">${formatPct(change)}</span></td>
          <td>${formatCompact(coin.total_volume, "USD")}</td>
          <td><button class="btn-outline watch-btn" data-coin="${coin.id}">Voir</button></td>
        </tr>
      `;
    })
    .join("");

  document.querySelectorAll(".watch-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      state.selectedCoinId = btn.dataset.coin;
      el.chartCoin.value = state.selectedCoinId;
      await renderChart();
      window.scrollTo({ top: el.chartCoin.getBoundingClientRect().top + window.scrollY - 130, behavior: "smooth" });
    });
  });
}

function renderCoinSelectors() {
  const prevConvert = el.convertCoin.value;
  const prevPortfolio = el.portfolioCoin.value;
  const options = state.coinsUsd
    .map(
      (coin) =>
        `<option value="${coin.id}" ${coin.id === state.selectedCoinId ? "selected" : ""}>${escapeHtml(
          coin.name
        )} (${escapeHtml(coin.symbol.toUpperCase())})</option>`
    )
    .join("");

  el.chartCoin.innerHTML = options;
  el.convertCoin.innerHTML = options;
  el.portfolioCoin.innerHTML = options;

  if (prevConvert && state.coinsUsd.some((coin) => coin.id === prevConvert)) {
    el.convertCoin.value = prevConvert;
  }
  if (prevPortfolio && state.coinsUsd.some((coin) => coin.id === prevPortfolio)) {
    el.portfolioCoin.value = prevPortfolio;
  }

  if (!el.convertCoin.value && state.coinsUsd[0]) {
    const firstId = state.coinsUsd[0].id;
    el.convertCoin.value = firstId;
    el.portfolioCoin.value = firstId;
  }
}

async function renderChart() {
  if (!state.selectedCoinId) return;
  try {
    const res = await fetch(API.chart(state.selectedCoinId, state.chartDays));
    if (!res.ok) throw new Error("Chart API failed");
    const data = await res.json();
    const prices = (data.prices || []).map((entry) => entry[1]);
    if (!prices.length) return;

    drawLineChart(prices);
    const coin = state.coinsUsd.find((c) => c.id === state.selectedCoinId);
    el.chartCoinLabel.textContent = `${coin?.name || state.selectedCoinId} - ${formatMoney(
      prices[prices.length - 1],
      "USD"
    )}`;
  } catch (error) {
    console.error(error);
  }
}

function drawLineChart(prices) {
  const width = 720;
  const height = 280;
  const padX = 18;
  const padY = 20;
  const usableW = width - padX * 2;
  const usableH = height - padY * 2;
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = max - min || 1;

  const points = prices.map((value, idx) => {
    const x = padX + (idx / (prices.length - 1 || 1)) * usableW;
    const y = padY + usableH - ((value - min) / span) * usableH;
    return [x, y];
  });

  const path = points
    .map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`)
    .join(" ");

  const fillPath = `${path} L${(width - padX).toFixed(2)},${(height - padY).toFixed(2)} L${padX.toFixed(2)},${(
    height - padY
  ).toFixed(2)} Z`;

  el.chartLine.setAttribute("d", path);
  el.chartFill.setAttribute("d", fillPath);
  el.chartGrid.innerHTML = Array.from({ length: 5 })
    .map((_, i) => {
      const y = padY + (usableH / 4) * i;
      return `<line class="chart-grid-line" x1="${padX}" y1="${y}" x2="${width - padX}" y2="${y}"></line>`;
    })
    .join("");
}

function renderAlerts() {
  const sorted = [...state.coinsUsd].sort(
    (a, b) => (b.price_change_percentage_24h || 0) - (a.price_change_percentage_24h || 0)
  );
  const gainers = sorted.slice(0, 5);
  const losers = sorted.slice(-5).reverse();

  el.gainersList.innerHTML = gainers
    .map(
      (coin) =>
        `<li><span>${escapeHtml(coin.symbol.toUpperCase())}</span><span class="chip up">${formatPct(
          coin.price_change_percentage_24h || 0
        )}</span></li>`
    )
    .join("");

  el.losersList.innerHTML = losers
    .map(
      (coin) =>
        `<li><span>${escapeHtml(coin.symbol.toUpperCase())}</span><span class="chip down">${formatPct(
          coin.price_change_percentage_24h || 0
        )}</span></li>`
    )
    .join("");
}

function renderConverter() {
  const coinId = el.convertCoin.value;
  const amount = Number(el.convertAmount.value || 0);
  const coin = state.coinsUsd.find((c) => c.id === coinId);
  if (!coin || Number.isNaN(amount)) {
    el.usdResult.textContent = "$--";
    el.eurResult.textContent = "EUR --";
    return;
  }
  const usd = amount * coin.current_price;
  const eur = amount * (state.eurById.get(coin.id) || 0);
  el.usdResult.textContent = formatMoney(usd, "USD");
  el.eurResult.textContent = formatMoney(eur, "EUR");
}

function addPortfolioPosition() {
  const coinId = el.portfolioCoin.value;
  const qty = Number(el.portfolioQty.value);
  const entry = Number(el.portfolioEntry.value);
  const currency = el.portfolioCurrency.value;

  if (!coinId || !qty || !entry || qty <= 0 || entry <= 0) return;

  state.portfolio.push({
    id: `${Date.now()}_${Math.random().toString(16).slice(2, 7)}`,
    coinId,
    qty,
    entry,
    currency,
  });
  persistPortfolio();
  renderPortfolio();
  const selectedCoin = coinId;
  const selectedCurrency = currency;
  el.portfolioForm.reset();
  el.portfolioCoin.value = selectedCoin;
  el.portfolioCurrency.value = selectedCurrency;
}

function renderPortfolio() {
  if (!state.portfolio.length) {
    el.portfolioBody.innerHTML =
      '<tr><td colspan="5" class="empty">Aucune position pour l\'instant.</td></tr>';
    el.portfolioSummary.textContent = "Total portfolio: USD -- | EUR --";
    return;
  }

  let totalUsd = 0;
  let totalEur = 0;

  el.portfolioBody.innerHTML = state.portfolio
    .map((position) => {
      const coin = state.coinsUsd.find((c) => c.id === position.coinId);
      const usdPrice = coin?.current_price || 0;
      const eurPrice = state.eurById.get(position.coinId) || 0;
      const currentInCurrency = position.currency === "usd" ? usdPrice : eurPrice;
      const valueInCurrency = currentInCurrency * position.qty;
      const cost = position.entry * position.qty;
      const pnl = valueInCurrency - cost;
      const pnlPct = cost ? (pnl / cost) * 100 : 0;
      const pnlClass = pnl >= 0 ? "up" : "down";

      totalUsd += position.qty * usdPrice;
      totalEur += position.qty * eurPrice;

      return `
        <tr>
          <td>${escapeHtml(coin?.symbol?.toUpperCase() || position.coinId)}</td>
          <td>${position.qty}</td>
          <td>${formatMoney(valueInCurrency, position.currency.toUpperCase())}</td>
          <td><span class="chip ${pnlClass}">${formatMoney(pnl, position.currency.toUpperCase())} (${formatPct(
            pnlPct
          )})</span></td>
          <td><button class="btn-outline delete-pos" data-id="${position.id}">Suppr.</button></td>
        </tr>
      `;
    })
    .join("");

  el.portfolioSummary.textContent = `Total portfolio: ${formatMoney(totalUsd, "USD")} | ${formatMoney(
    totalEur,
    "EUR"
  )}`;

  document.querySelectorAll(".delete-pos").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.id;
      state.portfolio = state.portfolio.filter((p) => p.id !== id);
      persistPortfolio();
      renderPortfolio();
    });
  });
}

function renderNews(items) {
  const list = items.slice(0, 6);
  if (!list.length) {
    el.newsGrid.innerHTML =
      '<article class="news-card"><p class="empty">Aucune news disponible actuellement.</p></article>';
    return;
  }

  el.newsGrid.innerHTML = list
    .map((item) => {
      const title = escapeHtml(item.title || "News crypto");
      const source = escapeHtml(item.source_info?.name || "Source");
      const date = new Date((item.published_on || 0) * 1000);
      return `
        <article class="news-card">
          ${
            item.imageurl
              ? `<img src="${item.imageurl}" alt="${title}" loading="lazy" />`
              : ""
          }
          <div class="news-content">
            <h4>${title}</h4>
            <p class="muted">${source} | ${date.toLocaleString("fr-FR")}</p>
            <a href="${item.url}" target="_blank" rel="noreferrer noopener">Lire l'article</a>
          </div>
        </article>
      `;
    })
    .join("");
}

function updateTimestamp() {
  el.lastUpdate.textContent = `MAJ: ${new Date().toLocaleTimeString("fr-FR")}`;
}

function loadPortfolio() {
  try {
    return JSON.parse(localStorage.getItem("luxcrypto_portfolio") || "[]");
  } catch {
    return [];
  }
}

function persistPortfolio() {
  localStorage.setItem("luxcrypto_portfolio", JSON.stringify(state.portfolio));
}

function formatMoney(value, currency) {
  if (value === undefined || value === null || Number.isNaN(Number(value))) return "--";
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency,
    maximumFractionDigits: value > 1 ? 2 : 6,
  }).format(value);
}

function formatCompact(value, currency) {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency,
    notation: "compact",
    maximumFractionDigits: 2,
  }).format(value || 0);
}

function formatPct(value) {
  const sign = value >= 0 ? "+" : "";
  return `${sign}${Number(value).toFixed(2)}%`;
}

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

init();
