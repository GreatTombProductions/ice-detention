// ICE Detention Facility Check — Client-side search app
// Data from pipeline/build.py: letter-sharded search, MD5 detail shards, per-state files

const DATA = "data";
let meta = {};
let stateList = [];  // [{state, total_detentions, facility_count}]
let currentDetail = null;

// ── Init ───────────────────────────────────────────────────────────

async function init() {
  await loadMeta();
  await loadStateList();
  renderStateList();
  setupTabs();
  setupSearch();
  setupDetailClose();
}

async function loadMeta() {
  try {
    const r = await fetch(`${DATA}/meta.json`);
    meta = await r.json();
    document.getElementById("fac-count").textContent = meta.total_facilities.toLocaleString();
    document.getElementById("meta-detail").textContent =
      `${meta.total_detentions.toLocaleString()} detention records from ${meta.date_min} to ${meta.date_max}.`;
  } catch (e) {
    console.error("Failed to load meta:", e);
  }
}

async function loadStateList() {
  // Load all state files and extract summary
  const stateNames = [
    "alabama","alaska","arizona","arkansas","california","colorado","connecticut",
    "delaware","district-of-columbia","florida","georgia","hawaii","idaho","illinois",
    "indiana","iowa","kansas","kentucky","louisiana","maine","maryland",
    "massachusetts","michigan","minnesota","mississippi","missouri","montana",
    "nebraska","nevada","new-hampshire","new-jersey","new-mexico","new-york",
    "north-carolina","north-dakota","ohio","oklahoma","oregon","pennsylvania",
    "rhode-island","south-carolina","south-dakota","tennessee","texas","utah",
    "vermont","virginia","washington","west-virginia","wisconsin","wyoming",
    "guam","puerto-rico"
  ];

  stateList = [];
  for (const sn of stateNames) {
    try {
      const r = await fetch(`${DATA}/states/${sn}.json`);
      if (r.ok) {
        const d = await r.json();
        stateList.push({
          state: d.state,
          total: d.total_detentions,
          count: d.facility_count,
          file: sn,
        });
      }
    } catch (e) {
      // state file doesn't exist — skip
    }
  }
  stateList.sort((a, b) => b.total - a.total);
}

// ── Tabs ────────────────────────────────────────────────────────────

function setupTabs() {
  document.querySelectorAll(".tab").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach(b => b.classList.remove("active"));
      document.querySelectorAll(".tab-content").forEach(c => c.classList.remove("active"));
      btn.classList.add("active");
      const tabId = `tab-${btn.dataset.tab}`;
      document.getElementById(tabId).classList.add("active");
    });
  });
}

// ── Search ──────────────────────────────────────────────────────────

function setupSearch() {
  const input = document.getElementById("search-input");
  const results = document.getElementById("search-results");
  const help = document.getElementById("search-help");

  let timeout;
  input.addEventListener("input", () => {
    clearTimeout(timeout);
    const q = input.value.trim();
    if (q.length < 2) {
      results.innerHTML = "";
      results.classList.remove("active");
      help.style.display = "block";
      return;
    }
    timeout = setTimeout(() => doSearch(q, results, help), 150);
  });
}

async function doSearch(q, resultsEl, helpEl) {
  const first = q[0].toUpperCase();
  const shard = first >= "A" && first <= "Z" ? `search_${first.toLowerCase()}.json` : "search_other.json";

  let entries = [];
  try {
    const r = await fetch(`${DATA}/search/${shard}`);
    if (r.ok) {
      entries = await r.json();
    }
  } catch (e) {
    console.error("Search failed:", e);
  }

  // Client-side filter (fuzzy: case-insensitive substring match on name)
  const qLower = q.toLowerCase();
  const matches = entries.filter(e => e.n.toLowerCase().includes(qLower));

  if (matches.length === 0) {
    resultsEl.innerHTML = '<div class="no-results">No facilities match. Try a different search.</div>';
    resultsEl.classList.add("active");
    helpEl.style.display = "none";
    return;
  }

  helpEl.style.display = "none";
  resultsEl.innerHTML = matches.slice(0, 50).map(e => {
    const name = e.n;
    const code = e.c;
    const state = e.s || "";
    const total = e.t.toLocaleString();
    return `<button class="result-item" data-code="${code}">
      <span class="result-name">${escapeHtml(name)}</span>
      <span class="result-meta">${total} detention records${state ? ` &middot; ${escapeHtml(state)}` : ""}</span>
    </button>`;
  }).join("");

  resultsEl.classList.add("active");

  // Click handlers
  resultsEl.querySelectorAll(".result-item").forEach(btn => {
    btn.addEventListener("click", () => showDetail(btn.dataset.code));
  });
}

// ── State Browse ────────────────────────────────────────────────────

function renderStateList() {
  const el = document.getElementById("state-list");
  
  // Tier 1: large states (top 10)
  const tier1 = stateList.slice(0, 10);
  // Tier 2: medium
  const tier2 = stateList.slice(10, 25);
  // Tier 3: the rest
  const tier3 = stateList.slice(25);

  function stateBtn(s) {
    const total = s.total ? s.total.toLocaleString() : "—";
    return `<button class="state-btn" data-state="${s.file}">
      <span class="state-name">${s.state}</span>
      <span class="state-meta">${s.count} facilities &middot; ${total} records</span>
    </button>`;
  }

  let html = "";
  if (tier1.length) {
    html += '<div class="state-section"><h3>Largest Systems</h3><div class="state-btns">';
    html += tier1.map(stateBtn).join("");
    html += '</div></div>';
  }
  if (tier2.length) {
    html += '<div class="state-section"><h3>More States</h3><div class="state-btns">';
    html += tier2.map(stateBtn).join("");
    html += '</div></div>';
  }
  if (tier3.length) {
    html += '<details class="state-section"><summary><h3>All States &amp; Territories</h3></summary><div class="state-btns">';
    html += tier3.map(stateBtn).join("");
    html += '</div></details>';
  }

  el.innerHTML = html;

  // Click handlers
  el.querySelectorAll(".state-btn").forEach(btn => {
    btn.addEventListener("click", () => showStateDetail(btn.dataset.state));
  });
}

async function showStateDetail(stateFile) {
  try {
    const r = await fetch(`${DATA}/states/${stateFile}.json`);
    if (!r.ok) throw new Error("Not found");
    const d = await r.json();

    const panel = document.getElementById("detail-panel");
    const content = document.getElementById("detail-content");

    const facRows = d.facilities.slice(0, 100).map(f => {
      const dates = f.date_min ? `${f.date_min}–${f.date_max}` : "";
      return `<button class="result-item" data-code="${f.c}">
        <span class="result-name">${escapeHtml(f.n)}</span>
        <span class="result-meta">${f.t.toLocaleString()} records ${dates ? '&middot; ' + dates : ''}</span>
      </button>`;
    }).join("");

    content.innerHTML = `
      <h2>${escapeHtml(d.state)}</h2>
      <div class="detail-stats">
        <div class="stat"><span class="stat-value">${d.facility_count}</span> <span class="stat-label">facilities</span></div>
        <div class="stat"><span class="stat-value">${d.total_detentions.toLocaleString()}</span> <span class="stat-label">detention records</span></div>
      </div>
      <h3>Facilities</h3>
      <div class="state-facilities">${facRows || '<p>No facilities indexed.</p>'}</div>
    `;

    panel.classList.remove("hidden");
    currentDetail = { type: "state", data: d };

    // Click handlers for facility items
    content.querySelectorAll(".result-item").forEach(btn => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        showDetail(btn.dataset.code);
      });
    });

  } catch (e) {
    console.error("State detail failed:", e);
  }
}

// ── Facility Detail ─────────────────────────────────────────────────

async function showDetail(code) {
  // MD5 shard: int(hashlib.md5(code.encode()).hexdigest(), 16) % 256
  const shard = md5Mod256(code);

  try {
    const r = await fetch(`${DATA}/details/${String(shard).padStart(3, "0")}.json`);
    if (!r.ok) throw new Error("Not found");
    const entries = await r.json();
    const fac = entries.find(e => e.code === code);
    if (!fac) throw new Error("Facility not found");

    renderFacilityDetail(fac);
  } catch (e) {
    console.error("Detail failed:", e);
    document.getElementById("detail-content").innerHTML = "<p>Failed to load facility details.</p>";
    document.getElementById("detail-panel").classList.remove("hidden");
  }
}

function renderFacilityDetail(fac) {
  const panel = document.getElementById("detail-panel");
  const content = document.getElementById("detail-content");

  // Year trend sparkline data
  const years = fac.yearly ? Object.entries(fac.yearly).sort() : [];
  const yearlyHtml = years.length > 0
    ? `<div class="chart">
        <h4>Detentions by Year</h4>
        <div class="bar-chart">
          ${renderBarChart(years)}
        </div>
      </div>`
    : "";

  // Gender
  const genders = fac.genders || {};
  const genderTotal = Object.values(genders).reduce((a, b) => a + b, 0);

  // Release reasons
  const releases = fac.release_reasons || [];
  const releasesHtml = releases.length > 0
    ? `<div class="info-block">
        <h4>Release Reasons</h4>
        <table class="mini-table">
          ${releases.map(r => `<tr><td>${escapeHtml(r.name)}</td><td class="num">${r.count.toLocaleString()}</td></tr>`).join("")}
        </table>
      </div>`
    : "";

  // Countries
  const countries = fac.countries || [];
  const countriesHtml = countries.length > 0
    ? `<div class="info-block">
        <h4>Countries of Citizenship</h4>
        <table class="mini-table">
          ${countries.map(c => `<tr><td>${escapeHtml(c.name)}</td><td class="num">${c.count.toLocaleString()}</td></tr>`).join("")}
        </table>
      </div>`
    : "";

  // Case statuses
  const caseStatuses = fac.case_statuses || [];
  const caseHtml = caseStatuses.length > 0
    ? `<div class="info-block">
        <h4>Case Status at Booking</h4>
        <table class="mini-table">
          ${caseStatuses.map(s => `<tr><td>${escapeHtml(s.name)}</td><td class="num">${s.count.toLocaleString()}</td></tr>`).join("")}
        </table>
      </div>`
    : "";

  // Entry statuses
  const entryStatuses = fac.entry_statuses || [];
  const entryHtml = entryStatuses.length > 0
    ? `<div class="info-block">
        <h4>Entry Status</h4>
        <table class="mini-table">
          ${entryStatuses.map(s => `<tr><td>${escapeHtml(s.name)}</td><td class="num">${s.count.toLocaleString()}</td></tr>`).join("")}
        </table>
      </div>`
    : "";

  const loc = [fac.city, fac.state].filter(Boolean).join(", ");

  content.innerHTML = `
    <h2>${escapeHtml(fac.name)}</h2>
    <p class="fac-location">${escapeHtml(loc)}</p>

    <div class="detail-stats">
      <div class="stat">
        <span class="stat-value">${fac.total.toLocaleString()}</span>
        <span class="stat-label">detention records</span>
      </div>
      ${genderTotal > 0 ? `<div class="stat">
        <span class="stat-value">${fac.gender_pct_male}%</span>
        <span class="stat-label">male</span>
      </div>` : ""}
      ${fac.date_min ? `<div class="stat">
        <span class="stat-value">${fac.date_min.slice(0,4)}–${fac.date_max.slice(0,4)}</span>
        <span class="stat-label">date range</span>
      </div>` : ""}
    </div>

    ${genderTotal > 0 ? `
    <div class="info-block">
      <h4>Gender Breakdown</h4>
      <div class="gender-bars">
        ${Object.entries(genders).sort((a,b) => b[1] - a[1]).map(([g, n]) => {
          const pct = genderTotal > 0 ? (n / genderTotal * 100).toFixed(1) : 0;
          return `<div class="gender-row">
            <span class="gender-label">${g}</span>
            <div class="gender-bar-track"><div class="gender-bar" style="width:${pct}%"></div></div>
            <span class="gender-pct">${pct}%</span>
            <span class="gender-count">${n.toLocaleString()}</span>
          </div>`;
        }).join("")}
      </div>
    </div>` : ""}

    ${yearlyHtml}
    ${releasesHtml}
    ${countriesHtml}
    ${caseHtml}
    ${entryHtml}

    <p class="detail-source">Data: Deportation Data Project (UCLA). Records from ICE via FOIA litigation.</p>
  `;

  panel.classList.remove("hidden");
  currentDetail = { type: "facility", data: fac };
}

// ── Bar Chart ───────────────────────────────────────────────────────

function renderBarChart(years) {
  const values = years.map(([_, n]) => n);
  const maxVal = Math.max(...values);
  return years.map(([yr, n]) => {
    const pct = maxVal > 0 ? (n / maxVal * 100).toFixed(1) : 0;
    const h = maxVal > 0 ? Math.max((n / maxVal * 80), 2) : 2;
    return `<div class="bar-col" title="${yr}: ${n.toLocaleString()}">
      <span class="bar-val">${n.toLocaleString()}</span>
      <div class="bar" style="height:${h}px"></div>
      <span class="bar-label">${yr}</span>
    </div>`;
  }).join("");
}

// ── Detail Panel ────────────────────────────────────────────────────

function setupDetailClose() {
  document.getElementById("detail-close").addEventListener("click", () => {
    document.getElementById("detail-panel").classList.add("hidden");
    currentDetail = null;
  });

  // Close on backdrop click
  document.getElementById("detail-panel").addEventListener("click", (e) => {
    if (e.target === e.currentTarget) {
      document.getElementById("detail-panel").classList.add("hidden");
      currentDetail = null;
    }
  });

  // Escape key
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !document.getElementById("detail-panel").classList.contains("hidden")) {
      document.getElementById("detail-panel").classList.add("hidden");
      currentDetail = null;
    }
  });
}

// ── MD5 compatibility ───────────────────────────────────────────────

function md5Mod256(str) {
  // Pure JS MD5 (RFC 1321)
  function md5(str) {
    function rotateLeft(lValue, iShiftBits) {
      return (lValue << iShiftBits) | (lValue >>> (32 - iShiftBits));
    }
    function addUnsigned(lX, lY) {
      var lX4, lY4, lX8, lY8, lResult;
      lX8 = (lX & 0x80000000);
      lY8 = (lY & 0x80000000);
      lX4 = (lX & 0x40000000);
      lY4 = (lY & 0x40000000);
      lResult = (lX & 0x3FFFFFFF) + (lY & 0x3FFFFFFF);
      if (lX4 & lY4) return (lResult ^ 0x80000000 ^ lX8 ^ lY8);
      if (lX4 | lY4) {
        if (lResult & 0x40000000) return (lResult ^ 0xC0000000 ^ lX8 ^ lY8);
        else return (lResult ^ 0x40000000 ^ lX8 ^ lY8);
      } else return (lResult ^ lX8 ^ lY8);
    }
    function F(x, y, z) { return (x & y) | ((~x) & z); }
    function G(x, y, z) { return (x & z) | (y & (~z)); }
    function H(x, y, z) { return (x ^ y ^ z); }
    function I(x, y, z) { return (y ^ (x | (~z))); }
    function FF(a, b, c, d, x, s, ac) {
      a = addUnsigned(a, addUnsigned(addUnsigned(F(b, c, d), x), ac));
      return addUnsigned(rotateLeft(a, s), b);
    }
    function GG(a, b, c, d, x, s, ac) {
      a = addUnsigned(a, addUnsigned(addUnsigned(G(b, c, d), x), ac));
      return addUnsigned(rotateLeft(a, s), b);
    }
    function HH(a, b, c, d, x, s, ac) {
      a = addUnsigned(a, addUnsigned(addUnsigned(H(b, c, d), x), ac));
      return addUnsigned(rotateLeft(a, s), b);
    }
    function II(a, b, c, d, x, s, ac) {
      a = addUnsigned(a, addUnsigned(addUnsigned(I(b, c, d), x), ac));
      return addUnsigned(rotateLeft(a, s), b);
    }
    function convertToWordArray(str) {
      var lWordCount;
      var lMessageLength = str.length;
      var lNumberOfWords_temp1 = lMessageLength + 8;
      var lNumberOfWords_temp2 = (lNumberOfWords_temp1 - (lNumberOfWords_temp1 % 64)) / 64;
      var lNumberOfWords = (lNumberOfWords_temp2 + 1) * 16;
      var lWordArray = Array(lNumberOfWords - 1);
      var lBytePosition = 0;
      var lByteCount = 0;
      while (lByteCount < lMessageLength) {
        lWordCount = (lByteCount - (lByteCount % 4)) / 4;
        lBytePosition = (lByteCount % 4) * 8;
        lWordArray[lWordCount] = (lWordArray[lWordCount] | (str.charCodeAt(lByteCount) << lBytePosition));
        lByteCount++;
      }
      lWordCount = (lByteCount - (lByteCount % 4)) / 4;
      lBytePosition = (lByteCount % 4) * 8;
      lWordArray[lWordCount] = lWordArray[lWordCount] | (0x80 << lBytePosition);
      lWordArray[lNumberOfWords - 2] = lMessageLength << 3;
      lWordArray[lNumberOfWords - 1] = lMessageLength >>> 29;
      return lWordArray;
    }
    function wordToHex(lValue) {
      var wordToHexValue = "", wordToHexValue_temp = "", lByte, lCount;
      for (lCount = 0; lCount <= 3; lCount++) {
        lByte = (lValue >>> (lCount * 8)) & 255;
        wordToHexValue_temp = "0" + lByte.toString(16);
        wordToHexValue = wordToHexValue + wordToHexValue_temp.substr(wordToHexValue_temp.length - 2, 2);
      }
      return wordToHexValue;
    }

    var x = convertToWordArray(str);
    var a = 0x67452301, b = 0xEFCDAB89, c = 0x98BADCFE, d = 0x10325476;

    for (var k = 0; k < x.length; k += 16) {
      var AA = a, BB = b, CC = c, DD = d;
      a = FF(a, b, c, d, x[k+0],  7, 0xD76AA478);
      d = FF(d, a, b, c, x[k+1],  12, 0xE8C7B756);
      c = FF(c, d, a, b, x[k+2],  17, 0x242070DB);
      b = FF(b, c, d, a, x[k+3],  22, 0xC1BDCEEE);
      a = FF(a, b, c, d, x[k+4],  7, 0xF57C0FAF);
      d = FF(d, a, b, c, x[k+5],  12, 0x4787C62A);
      c = FF(c, d, a, b, x[k+6],  17, 0xA8304613);
      b = FF(b, c, d, a, x[k+7],  22, 0xFD469501);
      a = FF(a, b, c, d, x[k+8],  7, 0x698098D8);
      d = FF(d, a, b, c, x[k+9],  12, 0x8B44F7AF);
      c = FF(c, d, a, b, x[k+10], 17, 0xFFFF5BB1);
      b = FF(b, c, d, a, x[k+11], 22, 0x895CD7BE);
      a = FF(a, b, c, d, x[k+12], 7, 0x6B901122);
      d = FF(d, a, b, c, x[k+13], 12, 0xFD987193);
      c = FF(c, d, a, b, x[k+14], 17, 0xA679438E);
      b = FF(b, c, d, a, x[k+15], 22, 0x49B40821);
      a = GG(a, b, c, d, x[k+1],  5, 0xF61E2562);
      d = GG(d, a, b, c, x[k+6],  9, 0xC040B340);
      c = GG(c, d, a, b, x[k+11], 14, 0x265E5A51);
      b = GG(b, c, d, a, x[k+0],  20, 0xE9B6C7AA);
      a = GG(a, b, c, d, x[k+5],  5, 0xD62F105D);
      d = GG(d, a, b, c, x[k+10], 9, 0x2441453);
      c = GG(c, d, a, b, x[k+15], 14, 0xD8A1E681);
      b = GG(b, c, d, a, x[k+4],  20, 0xE7D3FBC8);
      a = GG(a, b, c, d, x[k+9],  5, 0x21E1CDE6);
      d = GG(d, a, b, c, x[k+14], 9, 0xC33707D6);
      c = GG(c, d, a, b, x[k+3],  14, 0xF4D50D87);
      b = GG(b, c, d, a, x[k+8],  20, 0x455A14ED);
      a = GG(a, b, c, d, x[k+13], 5, 0xA9E3E905);
      d = GG(d, a, b, c, x[k+2],  9, 0xFCEFA3F8);
      c = GG(c, d, a, b, x[k+7],  14, 0x676F02D9);
      b = GG(b, c, d, a, x[k+12], 20, 0x8D2A4C8A);
      a = HH(a, b, c, d, x[k+5],  4, 0xFFFA3942);
      d = HH(d, a, b, c, x[k+8],  11, 0x8771F681);
      c = HH(c, d, a, b, x[k+11], 16, 0x6D9D6122);
      b = HH(b, c, d, a, x[k+14], 23, 0xFDE5380C);
      a = HH(a, b, c, d, x[k+1],  4, 0xA4BEEA44);
      d = HH(d, a, b, c, x[k+4],  11, 0x4BDECFA9);
      c = HH(c, d, a, b, x[k+7],  16, 0xF6BB4B60);
      b = HH(b, c, d, a, x[k+10], 23, 0xBEBFBC70);
      a = HH(a, b, c, d, x[k+13], 4, 0x289B7EC6);
      d = HH(d, a, b, c, x[k+0],  11, 0xEAA127FA);
      c = HH(c, d, a, b, x[k+3],  16, 0xD4EF3085);
      b = HH(b, c, d, a, x[k+6],  23, 0x4881D05);
      a = HH(a, b, c, d, x[k+9],  4, 0xD9D4D039);
      d = HH(d, a, b, c, x[k+12], 11, 0xE6DB99E5);
      c = HH(c, d, a, b, x[k+15], 16, 0x1FA27CF8);
      b = HH(b, c, d, a, x[k+2],  23, 0xC4AC5665);
      a = II(a, b, c, d, x[k+0],  6, 0xF4292244);
      d = II(d, a, b, c, x[k+7],  10, 0x432AFF97);
      c = II(c, d, a, b, x[k+14], 15, 0xAB9423A7);
      b = II(b, c, d, a, x[k+5],  21, 0xFC93A039);
      a = II(a, b, c, d, x[k+12], 6, 0x655B59C3);
      d = II(d, a, b, c, x[k+3],  10, 0x8F0CCC92);
      c = II(c, d, a, b, x[k+10], 15, 0xFFEFF47D);
      b = II(b, c, d, a, x[k+1],  21, 0x85845DD1);
      a = II(a, b, c, d, x[k+8],  6, 0x6FA87E4F);
      d = II(d, a, b, c, x[k+15], 10, 0xFE2CE6E0);
      c = II(c, d, a, b, x[k+6],  15, 0xA3014314);
      b = II(b, c, d, a, x[k+13], 21, 0x4E0811A1);
      a = II(a, b, c, d, x[k+4],  6, 0xF7537E82);
      d = II(d, a, b, c, x[k+11], 10, 0xBD3AF235);
      c = II(c, d, a, b, x[k+2],  15, 0x2AD7D2BB);
      b = II(b, c, d, a, x[k+9],  21, 0xEB86D391);
      a = addUnsigned(a, AA); b = addUnsigned(b, BB);
      c = addUnsigned(c, CC); d = addUnsigned(d, DD);
    }
    return (wordToHex(a) + wordToHex(b) + wordToHex(c) + wordToHex(d)).toLowerCase();
  }

  const hash = md5(str);
  // Last byte of MD5 as hex → int mod 256
  const lastByte = parseInt(hash.slice(-2), 16);
  return lastByte % 256;
}

// ── Utilities ───────────────────────────────────────────────────────

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// ── Start ───────────────────────────────────────────────────────────

document.addEventListener("DOMContentLoaded", init);
