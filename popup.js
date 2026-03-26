// popup.js

let allData      = null;
let currentSort  = "name";
let currentTab   = "slots";
let selectedPeople = {}; // name -> 'required' | 'optional'

const statusEl         = document.getElementById("status");
const resultsEl        = document.getElementById("results");
const controlsEl       = document.getElementById("controls");
const tabsEl           = document.getElementById("tabs");
const sortRowEl        = document.getElementById("sort-row");
const slotsFilterEl    = document.getElementById("slots-filter");
const filterName       = document.getElementById("filter-name");
const filterDay        = document.getElementById("filter-day");
const dlBtn            = document.getElementById("btn-download");
const sortBtns         = document.querySelectorAll(".sort-btn");
const tabBtns          = document.querySelectorAll(".tab-btn");
const slotsPersonInput = document.getElementById("slots-person-input");
const personSuggestEl  = document.getElementById("person-suggestions");
const personPillsEl    = document.getElementById("slots-person-pills");

// ── Boot ─────────────────────────────────────────────────────────────────────

async function init() {
  const tabs = await browser.tabs.query({ active: true, currentWindow: true });
  const tab  = tabs[0];

  if (!tab.url || !tab.url.includes("when2meet.com")) {
    showError("Open a when2meet event page first, then click this extension.");
    return;
  }

  const urlObj = new URL(tab.url);
  if (!urlObj.search) {
    showError("Navigate to a specific when2meet event page (the URL should contain a '?' followed by the event ID), then click this extension.");
    return;
  }

  try {
    const resp = await browser.tabs.sendMessage(tab.id, { type: "GET_DATA" });
    if (!resp || !resp.ok) {
      showError(resp?.error || "Could not read page data.");
      return;
    }

    allData = resp.data;
    console.clear();
    //console.log("allData:", allData);
    //console.log("allData JSON:", JSON.stringify(allData, null, 2));

    if (!allData.people.length) {
      showError("No availability data found on this page yet.");
      return;
    }

    const dayOpts = makeFilterOpts(allData);

    dayOpts.forEach(day => {
      const opt = document.createElement("option");
      opt.value = day;
      opt.textContent = day;
      filterDay.appendChild(opt);
    });

    tabsEl.classList.remove("hidden");
    controlsEl.classList.remove("hidden");
    statusEl.classList.add("hidden");
    resultsEl.classList.remove("hidden");
    dlBtn.disabled = false;

    render();
  } catch (e) {
    showError("Could not connect to the page.\n\nTry refreshing the when2meet tab, then reopening this popup.");
  }
}

function makeFilterOpts(allData) {
  const seen = new Set();

  for (const person of allData.people) {
    for (const slot of person.slots) {
        if(`${slot.date}` == "") seen.add(`${slot.day}`);
        else seen.add(`${slot.day} (${slot.date})`);
    }
  }

  return [...seen];
}

function showError(msg) {
  statusEl.textContent = msg;
  statusEl.classList.add("error");
}

// ── Render dispatcher ─────────────────────────────────────────────────────────

function render() {
  // Show/hide controls per tab
  filterName.classList.toggle("hidden", currentTab === "slots");
  slotsFilterEl.classList.toggle("hidden", currentTab !== "slots");
  sortRowEl.classList.toggle("hidden", currentTab !== "people");

  if (currentTab === "slots") {
    filterName.placeholder = "Filter by name…";
    renderSlots();
  } else if (currentTab === "people") {
    filterName.placeholder = "Filter by name…";
    renderPeople();
  } else {
    filterName.placeholder = "Filter by person…";
    renderDays();
  }
}

// ── Slots tab ─────────────────────────────────────────────────────────────────

// Flatten all day blocks into a single list sorted by people count desc.
function buildSlotsData(people) {
  const days = buildDayData(people);
  days.sort((a, b) => b.totalPersonSlots - a.totalPersonSlots);
  const blocks = [];
  for (const day of days) {
    for (const block of day.blocks) {
      blocks.push({ ...block, day: day.day, date: day.date });
    }
  }
  blocks.sort((a, b) => b.people.length - a.people.length || a.startTimestamp - b.startTimestamp);
  return blocks;
}

function renderSlots() {
  const str = filterDay.value;
  const dayFilter = str.split(" ")[0];
  const required  = Object.entries(selectedPeople).filter(([, t]) => t === "required").map(([n]) => n);
  const optional  = Object.entries(selectedPeople).filter(([, t]) => t === "optional").map(([n]) => n);

  let blocks = buildSlotsData(allData.people);

  if (dayFilter) {
    blocks = blocks.filter(b => b.day === dayFilter);
  }

  // Only show blocks where ALL required people are present
  if (required.length) {
    blocks = blocks.filter(b => required.every(r => b.people.includes(r)));
  }

  resultsEl.innerHTML = "";

  if (!blocks.length) {
    resultsEl.innerHTML = `<div class="empty">No slots match your filters.</div>`;
    return;
  }

  blocks.forEach(block => resultsEl.appendChild(buildSlotCard(block, required, optional)));
}

function buildSlotCard(block, required, optional) {
  const card = document.createElement("div");
  card.className = "slot-block-card";

  const timeRange = `${block.startTime} – ${block.endTime}`;
  const dayLabel  = block.date ? `${block.day}, ${block.date}` : block.day;

  const header = document.createElement("div");
  header.className = "slot-block-header";
  
  // left container
  const left = document.createElement("div");
  left.className = "slot-block-header-left";
  
  // time
  const timeSpan = document.createElement("span");
  timeSpan.className = "slot-block-time";
  timeSpan.textContent = timeRange;
  
  // day
  const daySpan = document.createElement("span");
  daySpan.className = "slot-block-day";
  daySpan.textContent = dayLabel;
  
  // append left side
  left.appendChild(timeSpan);
  left.appendChild(daySpan);
  
  // person count
  const countSpan = document.createElement("span");
  countSpan.className = "person-count";
  countSpan.textContent = `${block.people.length} ${block.people.length === 1 ? "person" : "people"}`;
  
  // assemble header
  header.appendChild(left);
  header.appendChild(countSpan);
  
  card.appendChild(header);
  const peopleEl = document.createElement("div");
  peopleEl.className = "block-people";

  for (const name of block.people) {
    const pill = document.createElement("span");
    if (required.includes(name)) {
      pill.className = "person-pill required-match";
    } else if (optional.includes(name)) {
      pill.className = "person-pill optional-match";
    } else {
      pill.className = "person-pill";
    }
    pill.textContent = name;
    peopleEl.appendChild(pill);
  }

  card.appendChild(peopleEl);
  return card;
}

// ── Person picker (Slots tab) ─────────────────────────────────────────────────

function setupPersonPicker() {
  slotsPersonInput.addEventListener("input", () => {
    const val = slotsPersonInput.value.trim().toLowerCase();
    if (!val) { personSuggestEl.classList.add("hidden"); return; }

    const matches = allData.people
      .map(p => p.name)
      .filter(n => n.toLowerCase().includes(val) && !selectedPeople[n])
      .slice(0, 8);

    if (!matches.length) { personSuggestEl.classList.add("hidden"); return; }

    personSuggestEl.innerHTML = "";
    matches.forEach(name => {
      const item = document.createElement("div");
      item.className = "suggestion-item";
      item.textContent = name;
      item.addEventListener("mousedown", e => {
        e.preventDefault();
        addFilterPerson(name);
        slotsPersonInput.value = "";
        personSuggestEl.classList.add("hidden");
      });
      personSuggestEl.appendChild(item);
    });
    personSuggestEl.classList.remove("hidden");
  });

  slotsPersonInput.addEventListener("keydown", e => {
    if (e.key === "Enter") {
      const first = personSuggestEl.querySelector(".suggestion-item");
      if (first) first.dispatchEvent(new MouseEvent("mousedown"));
    } else if (e.key === "Escape") {
      personSuggestEl.classList.add("hidden");
    }
  });

  slotsPersonInput.addEventListener("blur", () => {
    setTimeout(() => personSuggestEl.classList.add("hidden"), 150);
  });
}

function addFilterPerson(name) {
  if (selectedPeople[name]) return;
  selectedPeople[name] = "required";
  renderFilterPills();
  render();
}

function renderFilterPills() {
  personPillsEl.innerHTML = "";
  for (const [name, type] of Object.entries(selectedPeople)) {
    const pill = document.createElement("div");
    pill.className = `filter-pill ${type}`;

    const typeBtn = document.createElement("span");
    typeBtn.className = "filter-pill-type";
    typeBtn.title = "Click to toggle Required / Optional";
    typeBtn.textContent = type === "required" ? "R" : "O";
    typeBtn.addEventListener("click", e => {
      e.stopPropagation();
      selectedPeople[name] = selectedPeople[name] === "required" ? "optional" : "required";
      renderFilterPills();
      render();
    });

    const nameSpan = document.createElement("span");
    nameSpan.className = "filter-pill-name";
    nameSpan.textContent = name;

    const removeBtn = document.createElement("span");
    removeBtn.className = "filter-pill-remove";
    removeBtn.textContent = "×";
    removeBtn.title = "Remove";
    removeBtn.addEventListener("click", e => {
      e.stopPropagation();
      delete selectedPeople[name];
      renderFilterPills();
      render();
    });

    pill.appendChild(typeBtn);
    pill.appendChild(nameSpan);
    pill.appendChild(removeBtn);
    personPillsEl.appendChild(pill);
  }
}

// ── People tab ────────────────────────────────────────────────────────────────

function renderPeople() {
  const nameFilter = filterName.value.trim().toLowerCase();
  const str = filterDay.value;
  const dayFilter = str.split(" ")[0];

  let people = allData.people.filter(p => {
    if (nameFilter && !p.name.toLowerCase().includes(nameFilter)) return false;
    if (dayFilter) return p.slots.some(s => s.day === dayFilter);
    return true;
  });

  if (dayFilter) {
    people = people.map(p => ({ ...p, slots: p.slots.filter(s => s.day === dayFilter) }));
  }

  if (currentSort === "name") {
    people.sort((a, b) => a.name.localeCompare(b.name));
  } else if (currentSort === "slots-desc") {
    people.sort((a, b) => b.slots.length - a.slots.length || a.name.localeCompare(b.name));
  } else if (currentSort === "slots-asc") {
    people.sort((a, b) => a.slots.length - b.slots.length || a.name.localeCompare(b.name));
  }

  resultsEl.innerHTML = "";

  if (!people.length) {
    resultsEl.innerHTML = `<div class="empty">No people match your filters.</div>`;
    return;
  }

  people.forEach(person => resultsEl.appendChild(buildPersonCard(person)));
}

function buildPersonCard(person) {
  const card = document.createElement("div");
  card.className = "person-card";

  const byDay = {};
  for (const slot of person.slots) {
    if (!byDay[slot.day]) byDay[slot.day] = [];
    byDay[slot.day].push(slot);

  }

  const dayRanges = {};
  for (const [day, slots] of Object.entries(byDay)) {
    slots.sort((a, b) => a.timestamp - b.timestamp);
    dayRanges[day] = mergeIntoRanges(slots);
    console.log(JSON.stringify(dayRanges[day]));
  }

  const firstDay = Object.keys(dayRanges)[0];
  const preview  = firstDay
    ? `${firstDay}: ${dayRanges[firstDay][0]}${Object.keys(dayRanges).length > 1 ? ` +${Object.keys(dayRanges).length - 1} more day(s)` : ""}`
    : "";

  // clear card safely
  card.replaceChildren();
  
  // header container
  const header = document.createElement("div");
  header.className = "person-header";
  
  // name
  const nameSpan = document.createElement("span");
  nameSpan.className = "person-name";
  nameSpan.textContent = person.name;
  
  // slot count
  const countSpan = document.createElement("span");
  countSpan.className = "person-count";
  countSpan.textContent = `${person.slots.length} slot${person.slots.length !== 1 ? "s" : ""}`;
  
  // assemble header
  header.appendChild(nameSpan);
  header.appendChild(countSpan);
  
  // preview
  const previewDiv = document.createElement("div");
  previewDiv.className = "person-preview";
  previewDiv.textContent = preview;
  
  const slotList = card.querySelector(".slot-list");

  // slot list container
  slotList.className = "slot-list";
  
  // assemble card
  card.appendChild(header);
  card.appendChild(previewDiv);
  card.appendChild(slotList);


  for (const [day, ranges] of Object.entries(dayRanges)) {
    const label = document.createElement("div");
    label.className = "slot-group-label";
    label.textContent = day;
    slotList.appendChild(label);

    ranges.forEach(range => {
      const row = document.createElement("div");
      row.className = "slot-range";
      row.textContent = range;
      slotList.appendChild(row);
    });
  }

  card.addEventListener("click", () => slotList.classList.toggle("open"));
  return card;
}

function mergeIntoRanges(slots) {
  if (!slots.length) return [];
  const ranges = [];
  let start = slots[0];
  let prev = slots[0];

  for (let i = 1; i < slots.length; i++) {
    const gap = slots[i].timestamp - prev.timestamp;
    if (gap <= 900) {
      prev = slots[i];
    } else {
      ranges.push(formatRange(start, prev));
      start = slots[i];
      prev = slots[i];
    }
  }

  ranges.push(formatRange(start, prev));
  return ranges;
}

function formatRange(start, end) {
  const endStr = addMinutesTo12HourTime(end.time, 15);
  return `${start.time} – ${endStr}`;
}

// ── Days tab ──────────────────────────────────────────────────────────────────

function buildDayData(people) {
  const slotMap = {};
  for (const person of people) {
    for (const slot of person.slots) {
      if (!slotMap[slot.timestamp]) {
        slotMap[slot.timestamp] = { timestamp: slot.timestamp, day: slot.day, date: slot.date, time: slot.time, people: [] };
      }
      slotMap[slot.timestamp].people.push(person.name);
    }
  }

  const dayMap = {};
  for (const slot of Object.values(slotMap)) {
    if (!dayMap[slot.day]) {
      dayMap[slot.day] = { day: slot.day, date: slot.date, slots: [], totalPersonSlots: 0 };
    }
    dayMap[slot.day].slots.push(slot);
    dayMap[slot.day].totalPersonSlots += slot.people.length;
  }

  for (const day of Object.values(dayMap)) {
    day.slots.sort((a, b) => a.timestamp - b.timestamp);
    day.blocks = groupSlotsByPeople(day.slots);
  }

  const result = Object.values(dayMap);
  return result;
}

function groupSlotsByPeople(sortedSlots) {
  if (!sortedSlots.length) return [];

  const peopleKey = slot => [...slot.people].sort().join("\x00");
  const blocks    = [];
  let blockStart  = sortedSlots[0];
  let blockKey    = peopleKey(sortedSlots[0]);
  let blockEnd    = sortedSlots[0];

  for (let i = 1; i < sortedSlots.length; i++) {
    const slot = sortedSlots[i];
    const gap  = slot.timestamp - blockEnd.timestamp;
    const key  = peopleKey(slot);

    if (gap <= 900 && key === blockKey) {
      blockEnd = slot;
    } else {
      blocks.push(makeBlock(blockStart, blockEnd));
      blockStart = slot;
      blockKey   = key;
      blockEnd   = slot;
    }
  }
  blocks.push(makeBlock(blockStart, blockEnd));
  return blocks;
}

function addMinutesTo12HourTime(timeStr, minutesToAdd) {
  const match = timeStr.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return timeStr;

  let [, h, m, ampm] = match;
  let hours = parseInt(h, 10);
  let minutes = parseInt(m, 10);

  ampm = ampm.toUpperCase();

  if (ampm === "PM" && hours !== 12) hours += 12;
  if (ampm === "AM" && hours === 12) hours = 0;

  let totalMinutes = hours * 60 + minutes + minutesToAdd;
  totalMinutes = ((totalMinutes % (24 * 60)) + (24 * 60)) % (24 * 60);

  let outHours = Math.floor(totalMinutes / 60);
  const outMinutes = totalMinutes % 60;

  const outAmpm = outHours >= 12 ? "PM" : "AM";
  outHours = outHours % 12;
  if (outHours === 0) outHours = 12;

  return `${outHours}:${String(outMinutes).padStart(2, "0")} ${outAmpm}`;
}

function makeBlock(startSlot, endSlot) {
  const endTime = addMinutesTo12HourTime(endSlot.time, 15);

  return {
    startTimestamp: startSlot.timestamp,
    startTime: startSlot.time,
    endTime,
    people: [...startSlot.people].sort()
  };
}

function renderDays() {
  const nameFilter = filterName.value.trim().toLowerCase();
  const str = filterDay.value;
  const dayFilter = str.split(" ")[0];

  let days = buildDayData(allData.people);

  if (dayFilter) {
    days = days.filter(d => d.day === dayFilter);
  }

  if (nameFilter) {
    days = days
      .map(d => ({ ...d, blocks: d.blocks.filter(b => b.people.some(p => p.toLowerCase().includes(nameFilter))) }))
      .filter(d => d.blocks.length > 0);
  }

  resultsEl.innerHTML = "";

  if (!days.length) {
    resultsEl.innerHTML = `<div class="empty">No days match your filters.</div>`;
    return;
  }

  days.forEach(day => resultsEl.appendChild(buildDayCard(day)));
}

function buildDayCard(dayData) {
  const card = document.createElement("div");
  card.className = "day-card";

  const header = document.createElement("div");
  header.className = "day-header";

  // left container
  const left = document.createElement("div");
  left.className = "day-header-left";
  
  // day name
  const nameSpan = document.createElement("span");
  nameSpan.className = "day-name";
  nameSpan.textContent = dayData.day;
  left.appendChild(nameSpan);
  
  // optional date
  if (dayData.date) {
    const dateSpan = document.createElement("span");
    dateSpan.className = "day-date";
    dateSpan.textContent = dayData.date;
    left.appendChild(dateSpan);
  }
  
  // group count
  const countSpan = document.createElement("span");
  countSpan.className = "person-count";
  countSpan.textContent = `${dayData.blocks.length} group${dayData.blocks.length !== 1 ? "s" : ""}`;
  
  // assemble
  header.appendChild(left);
  header.appendChild(countSpan);
  
  card.appendChild(header);
  const blockList = document.createElement("div");
  blockList.className = "day-block-list";

  for (const block of dayData.blocks) {
    const timeRange = `${block.startTime} – ${block.endTime}`;
    const blockEl = document.createElement("div");
    blockEl.className = "day-block";
    
    // time
    const timeDiv = document.createElement("div");
    timeDiv.className = "block-time";
    timeDiv.textContent = timeRange;
    
    // people container
    const peopleDiv = document.createElement("div");
    peopleDiv.className = "block-people";
    
    for (const p of block.people) {
      const pill = document.createElement("span");
      pill.className = "person-pill";
      pill.textContent = p;
      peopleDiv.appendChild(pill);
    }
    
    // assemble
    blockEl.appendChild(timeDiv);
    blockEl.appendChild(peopleDiv);
    
    blockList.appendChild(blockEl);
  }

  card.appendChild(blockList);
  return card;
}

// ── Excel export ──────────────────────────────────────────────────────────────

function downloadExcel() {
  const str = filterDay.value;
  const dayFilter = str.split(" ")[0];
  const required  = Object.entries(selectedPeople).filter(([, t]) => t === "required").map(([n]) => n);

  // Always export in slot-block format (most useful for spreadsheet analysis)
  let blocks = buildSlotsData(allData.people);

  if (dayFilter) {
    blocks = blocks.filter(b => b.day === dayFilter);
  }
  if (required.length) {
    blocks = blocks.filter(b => required.every(r => b.people.includes(r)));
  }

  const headers = ["Day", "Date", "Start Time", "End Time", "People Count", "People"];
  const rows    = blocks.map(b => [
    b.day,
    b.date || "",
    b.startTime,
    b.endTime,
    b.people.length,
    b.people.join(", ")
  ]);

  const xml  = buildSpreadsheetML("Availability", headers, rows);
  const blob = new Blob([xml], { type: "text/html;charset=utf-8" });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement("a");
  a.href     = url;
  a.download = "when2meet.xls";
  a.click();
  URL.revokeObjectURL(url);
}

function buildSpreadsheetML(sheetName, headers, rows) {
  const esc = s => String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  const th  = v => `<th style="background:#222;color:#fff;padding:4px 8px;border:1px solid #555">${esc(v)}</th>`;
  const td  = v => `<td style="padding:4px 8px;border:1px solid #ccc">${esc(v)}</td>`;

  return `<html>
<head><meta charset="UTF-8"><title>${esc(sheetName)}</title></head>
<body>
<table border="1" cellspacing="0" cellpadding="0">
<tr>${headers.map(th).join("")}</tr>
${rows.map(r => `<tr>${r.map(td).join("")}</tr>`).join("\n")}
</table>
</body>
</html>`;
}

// ── Events ────────────────────────────────────────────────────────────────────

filterName.addEventListener("input", render);
filterDay.addEventListener("change", render);
dlBtn.addEventListener("click", downloadExcel);

sortBtns.forEach(btn => {
  btn.addEventListener("click", () => {
    sortBtns.forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    currentSort = btn.dataset.sort;
    render();
  });
});

tabBtns.forEach(btn => {
  btn.addEventListener("click", () => {
    tabBtns.forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    currentTab = btn.dataset.tab;
    render();
  });
});

// ── Helpers ───────────────────────────────────────────────────────────────────

function escHtml(str) {
  return str.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}

// Go!
setupPersonPicker();
init();
