import { db } from "../../firebase";

// Student lists are sheets (gid) of a Google Sheet shared with anyone who has the link.
// They are read as a CSV export, which allows requests from our sites, and drawn by the app
// itself, so the list is exactly as tall as it needs to be.
// The export, not the query API (gviz): gviz gives every column one type and drops cells of
// another type (e.g. "RB" and a "1." typed as text in a column of numbers, as in 1B and 2B).
// The export gives every cell as it is shown in the sheet.
const FIRST_ROW = 12;
const ORDINAL = /^\d+\.?$/;

// RFC 4180 CSV: quoted fields may hold commas, line breaks and doubled quotes ("")
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

// Returns { headerRows, rows } from row 12 down, without empty columns and empty rows.
// Header rows are the ones before the first row numbered in its first column (1., 2., ...);
// they are merged into one.
// Always asks Google for fresh data; throws when offline or when the link is not a Google Sheet
export async function fetchStudentList(link) {
  const id = /docs\.google\.com\/spreadsheets\/d\/([\w-]+)/.exec(link || "");
  if (!id) throw new Error(`Not a Google Sheets link: ${link}`);
  const gid = /[#?&]gid=(\d+)/.exec(link);

  const params = new URLSearchParams({ format: "csv", range: `A${FIRST_ROW}:Z500` });
  if (gid) params.set("gid", gid[1]);
  const response = await fetch(`https://docs.google.com/spreadsheets/d/${id[1]}/export?${params}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`Student list request failed: ${response.status}`);

  // Completely empty rows (e.g. between the students and the totals at the bottom) are left out
  let rows = parseCsv(await response.text())
    .map((row) => row.map((value) => value.trim()))
    .filter((row) => row.some((value) => value !== ""));

  const columnCount = Math.max(0, ...rows.map((row) => row.length));
  const usedColumns = Array.from({ length: columnCount }, (_, i) => rows.some((row) => (row[i] ?? "") !== ""));
  rows = rows.map((row) => usedColumns.map((_, i) => row[i] ?? "").filter((_, i) => usedColumns[i]));

  const firstStudent = rows.findIndex((row) => ORDINAL.test(row[0]));
  const headerCount = firstStudent > 0 ? firstStudent : 0;

  // One header row: where a later header row (row 13) has a value it replaces the one above it (row 12)
  const headerRows = rows.slice(0, headerCount);
  if (!headerRows.length) return { headerRows: [], rows };
  const header = headerRows.reduce((merged, row) => merged.map((value, i) => row[i] || value));
  return { headerRows: [header], rows: rows.slice(headerCount) };
}

// All classes' lists are kept in localStorage, so they show at once and offline.
// They hold student names: cleared when the app leaves teacher view (TeacherAccess.jsx)
const CACHE_KEY = "studentLists";
// { [spreadsheet id]: Drive modifiedTime } of the spreadsheet the saved lists were taken from
const MODIFIED_KEY = "studentListsModified";
const CONCURRENCY = 4;
export const STUDENT_LISTS_EVENT = "studentlists";

function readStored(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) || {};
  } catch {
    return {};
  }
}

function writeStored(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.error("StudentList > Could not save student lists:", error);
  }
}

export function getCachedStudentList(link) {
  return (link && readStored(CACHE_KEY)[link]?.list) || null;
}

export function clearStudentLists() {
  try {
    localStorage.removeItem(CACHE_KEY);
    localStorage.removeItem(MODIFIED_KEY);
  } catch {
    // Storage unavailable, so nothing was saved either
  }
}

function spreadsheetId(link) {
  return /docs\.google\.com\/spreadsheets\/d\/([\w-]+)/.exec(link || "")?.[1] ?? null;
}

// When the spreadsheet was last changed, from the Google Drive API (one small request).
// Uses the app's Firebase web API key; the Drive API must be enabled for it.
// Throws a TypeError when offline, an Error with the HTTP status when Google refuses
async function getSpreadsheetModifiedTime(id) {
  const params = new URLSearchParams({ fields: "modifiedTime", key: db.app.options.apiKey });
  const response = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?${params}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`Drive modifiedTime request failed: ${response.status}`);
  const { modifiedTime } = await response.json();
  if (!modifiedTime) throw new Error("Drive modifiedTime missing");
  return modifiedTime;
}

// Downloads the given lists, a few at a time, saving each one as it arrives.
// Returns the links that failed (e.g. offline); those keep their saved copy
async function downloadLists(links) {
  const failed = [];
  let next = 0;
  const worker = async () => {
    while (next < links.length) {
      const link = links[next++];
      try {
        const list = await fetchStudentList(link);
        const cache = readStored(CACHE_KEY);
        cache[link] = { list, at: Date.now() };
        writeStored(CACHE_KEY, cache);
      } catch (error) {
        failed.push(link);
        console.log("StudentList > Could not load a student list:", error.message);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, links.length) }, worker));
  return failed;
}

// Downloads the lists only when they changed: for each spreadsheet the Drive API tells when it
// was last changed, and its lists are downloaded again only if that differs from the saved time
// or a class has no saved list. Offline nothing is downloaded. If Google refuses the check
// (Drive API not enabled for the key) the lists are downloaded every time, as a fallback.
// Lists of links no longer in the timetable are dropped. While a refresh runs, further calls share it
let running = null;
export function refreshStudentListsIfChanged(links) {
  if (running) return running;
  const unique = [...new Set((links || []).filter(Boolean))];
  if (!unique.length) return Promise.resolve();

  running = (async () => {
    const bySpreadsheet = new Map();
    unique.forEach((link) => {
      const id = spreadsheetId(link);
      bySpreadsheet.set(id, [...(bySpreadsheet.get(id) || []), link]);
    });

    const cache = readStored(CACHE_KEY);
    const modified = readStored(MODIFIED_KEY);
    for (const [id, sheetLinks] of bySpreadsheet) {
      let modifiedTime = null;
      if (id) {
        try {
          modifiedTime = await getSpreadsheetModifiedTime(id);
        } catch (error) {
          if (error instanceof TypeError) return; // offline: keep the saved lists
          console.warn("StudentList > Could not check for changes, downloading all lists:", error.message);
        }
      }
      const missing = sheetLinks.some((link) => !cache[link]?.list);
      if (modifiedTime && modifiedTime === modified[id] && !missing) continue;

      const failed = await downloadLists(sheetLinks);
      // The time from before the download: a change made meanwhile is picked up next time
      if (modifiedTime && !failed.length) {
        const stored = readStored(MODIFIED_KEY);
        stored[id] = modifiedTime;
        writeStored(MODIFIED_KEY, stored);
      }
    }

    const wanted = new Set(unique);
    const latest = readStored(CACHE_KEY);
    Object.keys(latest).forEach((link) => wanted.has(link) || delete latest[link]);
    writeStored(CACHE_KEY, latest);
  })().finally(() => {
    running = null;
    window.dispatchEvent(new Event(STUDENT_LISTS_EVENT));
  });
  return running;
}
