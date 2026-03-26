// content.js — injected into when2meet pages
// Reads the page's JS globals and returns structured availability data

browser.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type !== "GET_DATA") return;

  try {
    const raw = extractData();
    sendResponse({ ok: true, data: raw });
  } catch (e) {
    sendResponse({ ok: false, error: e.message });
  }

  return true; // keep channel open for async
});

function extractData() {
  // All the data lives in the page's global scope.
  // Firefox content scripts use Xray vision and can't directly see page-defined
  // JS globals via window — use wrappedJSObject to access the real page scope.
  const win = window.wrappedJSObject || window;
  const timeOfSlot   = win.TimeOfSlot;
  const availAtSlot  = win.AvailableAtSlot;
  const peopleIDs    = win.PeopleIDs;
  const peopleNames  = win.PeopleNames;
  const availableIDs = win.AvailableIDs;

  if (!timeOfSlot || !availAtSlot || !peopleIDs || !peopleNames) {
    throw new Error(
      "when2meet data not found. Make sure you're on a specific event page (URL looks like when2meet.com/?12345-Name), and that the page has fully loaded. Try refreshing and reopening the extension."
    );
  }

  const people = {};

  for (let i = 0; i < peopleIDs.length; i++) {
    const id = peopleIDs[i];
    const name = peopleNames[i];

    // Only include people who are in AvailableIDs (have submitted availability)
    if (availableIDs && availableIDs.indexOf(id) === -1) continue;

    people[id] = { id, name, slots: [] };
  }

  // Walk every slot and see who's available
  for (let s = 0; s < timeOfSlot.length; s++) {
    const ts = timeOfSlot[s];
    const who = availAtSlot[s];
    if (!who || who.length === 0) continue;

    const date = new Date(ts * 1000);

    // When2Meet appears to use two timestamp styles:
    // 1) recurring / non-dated events -> fake old years, should preserve clock time via UTC formatting
    // 2) real dated events -> actual timestamps, should use normal local formatting
    const isRealDatedEvent = date.getUTCFullYear() >= 2000;

    let dayName, dateStr, timeStr;

    if (isRealDatedEvent) {
      dayName = date.toLocaleDateString("en-US", {
        weekday: "long"
      });

      dateStr = date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric"
      });

      timeStr = date.toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit"
      });
    } else {
      dayName = date.toLocaleDateString("en-US", {
        weekday: "long",
        timeZone: "UTC"
      });

      dateStr = "";

      timeStr = date.toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
        timeZone: "UTC"
      });
    }

    for (const personID of who) {
      if (people[personID]) {
        people[personID].slots.push({
          timestamp: ts,
          day: dayName,
          date: dateStr,
          time: timeStr,
          label: dateStr ? `${dayName}, ${dateStr} ${timeStr}` : `${dayName} ${timeStr}`
        });
      }
    }
  }

  // Collect unique days across all slots
  const daySet = new Set();
  for (let s = 0; s < timeOfSlot.length; s++) {
    const ts = timeOfSlot[s];
    const date = new Date(ts * 1000);
    const isRealDatedEvent = date.getUTCFullYear() >= 2000;

    daySet.add(
      isRealDatedEvent
        ? date.toLocaleDateString("en-US", { weekday: "long" })
        : date.toLocaleDateString("en-US", {
            weekday: "long",
            timeZone: "UTC"
          })
    );
  }

  return {
    people: Object.values(people).filter(p => p.slots.length > 0),
    days: [...daySet]
  };
}
