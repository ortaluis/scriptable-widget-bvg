// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: yellow; icon-glyph: bus;
// Departures at the BVG stop closest to you. Without a location, it shows the last stop, or S+U Berlin Hauptbahnhof.
// Looks like an amber LED departure board. Use as a medium or large widget.
// Location in a widget: set Settings › Privacy › Location Services › Scriptable to "While Using the App or Widgets".
// Fixed stop: type a BVG stop ID (for example 900011104) as the widget's Parameter. Empty: the closest stop.
const API = "https://v6.bvg.transport.rest"
const DEFAULT_STOP = { id: "900003201", name: "S+U Berlin Hauptbahnhof" }
const MOVE_M = 200 // look for a new stop only after you move more than this distance
const MAX_ACCURACY_M = 500 // a less exact location can point to a stop that is not near you
// Medium: 5 rows and the button fit only on the largest iPhones (170 pt high).
// Large: 12 rows fit also on the smallest iPhones (311 pt high).
const ROWS = config.widgetFamily === "large" ? 12 : 4
const AMBER = new Color("#FFB000")
const FONT = Font.boldMonospacedSystemFont(13)

// The parameter goes into the API URL, so accept digits only.
const PINNED_ID = String(args.widgetParameter ?? "").trim()
if (PINNED_ID && !/^\d+$/.test(PINNED_ID)) {
  throw new Error(`Widget parameter "${PINNED_ID}" is not a BVG stop ID. Use digits only, for example 900011104.`)
}

const fm = FileManager.local()
// Library, not cache: iOS can delete the cache folder at any time, and then the widget forgets the last stop.
// Each fixed stop has its own file, so a fixed-stop widget does not change the stop of a closest-stop widget.
const cachePath = fm.joinPath(fm.libraryDirectory(),
  PINNED_ID ? `bvg-stop-${PINNED_ID}.json` : "bvg-nearby-board.json") // { fetchedAt, stop, where, deps }
const hhmm = new DateFormatter()
hhmm.dateFormat = "HH:mm"

function toDeps(departures) {
  if (!Array.isArray(departures)) throw new Error("Bad response from the BVG API")
  return departures.map(d => ({
    line: d.line.name,
    dest: shortName((d.direction ?? "").split(",")[0]), // "Märkisches Viertel, Wilhelmsruher Damm" → "Märkisches Viertel"
    when: d.when ?? d.plannedWhen, // "when" is null for cancelled buses
    cancelled: !!d.cancelled,
  }))
}

// Drop buses that left more than 2 minutes ago (matters for cached data), earliest first.
function upcoming(deps, now) {
  return deps
    .filter(d => new Date(d.when) >= now - 2 * 60 * 1000)
    .sort((a, b) => new Date(a.when) - new Date(b.when))
    .slice(0, ROWS)
}

function countdown(d, now) {
  if (d.cancelled) return "fällt aus"
  const ms = new Date(d.when) - now
  if (ms < 0) return `vor ${Math.max(1, Math.floor(-ms / 60000))} min` // the bus left already
  const mins = Math.floor(ms / 60000)
  return mins < 1 ? "< 1 min" : `in ${mins} min`
}

// "U Alexanderplatz (Berlin) [Tram]" → "U Alexanderplatz"
function shortName(name) {
  return name.replace(/\s*\(Berlin\)/g, "").replace(/\s*\[[^\]]*\]/g, "").trim()
}

// Distance in meters between 2 points.
// shortcut: flat-earth formula, correct to less than 1% below 10 km. Enough for the 200 m check.
function distanceM(a, b) {
  const rad = Math.PI / 180
  const x = (b.longitude - a.longitude) * rad * Math.cos(((a.latitude + b.latitude) / 2) * rad)
  const y = (b.latitude - a.latitude) * rad
  return Math.hypot(x, y) * 6371000
}

// Location.current() has no timeout, and in a widget it can wait for a long time.
function within(ms, promise) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = Timer.schedule(ms, false, () => reject(new Error(`No answer after ${ms} ms`)))
  })
  return Promise.race([promise, timeout]).finally(() => timer.invalidate()) // stop the timer when the location arrives
}

async function nearestStop(loc) {
  const req = new Request(`${API}/locations/nearby?latitude=${loc.latitude}&longitude=${loc.longitude}` +
    "&results=1&distance=1000&poi=false&addresses=false")
  req.timeoutInterval = 8
  const list = await req.loadJSON()
  const s = Array.isArray(list) ? list[0] : null
  if (!s?.id) throw new Error("No stop within 1000 m")
  return { id: s.id, name: shortName(s.name) }
}

async function stopById(id) {
  const req = new Request(`${API}/stops/${id}`)
  req.timeoutInterval = 8
  const s = await req.loadJSON()
  if (!s?.name) throw new Error(`No stop with the ID ${id}`) // the API answers 404 with an error object
  return { id, name: shortName(s.name) }
}

async function fetchDeps(stopId) {
  const req = new Request(`${API}/stops/${stopId}/departures?duration=90&results=${ROWS + 2}`)
  req.timeoutInterval = 10
  return toDeps((await req.loadJSON()).departures)
}

// The free BVG API is sometimes slow. Try 2 times: 2 × 10 s stays inside the time limit of a widget.
async function load(stopId) {
  try {
    return await fetchDeps(stopId)
  } catch (e) {
    console.log(`First attempt failed, trying again: ${e}`)
    return await fetchDeps(stopId)
  }
}

const cached = fm.fileExists(cachePath) ? JSON.parse(fm.readString(cachePath)) : null
let stop = cached?.stop ?? DEFAULT_STOP
let where = cached?.where ?? null // the place where we last looked for the closest stop

if (PINNED_ID) {
  // Fixed stop: get its name one time, then read it from the file. Without a name, show the ID.
  stop = cached?.stop ?? { id: PINNED_ID, name: PINNED_ID }
  if (stop.name === PINNED_ID) {
    try {
      stop = await stopById(PINNED_ID)
    } catch (e) {
      console.log(`No name for the stop ${PINNED_ID}: ${e}`)
    }
  }
} else {
  // Look for the closest stop only after a move of more than MOVE_M, to save one API call on most refreshes.
  try {
    Location.setAccuracyToHundredMeters()
    const loc = await within(5000, Location.current())
    if (loc.horizontalAccuracy > MAX_ACCURACY_M) {
      throw new Error(`Location not exact enough: ${Math.round(loc.horizontalAccuracy)} m`)
    }
    if (!where || distanceM(where, loc) > MOVE_M) {
      stop = await nearestStop(loc)
      where = { latitude: loc.latitude, longitude: loc.longitude }
      console.log(`Closest stop: ${stop.name} (${stop.id})`)
    }
  } catch (e) {
    console.log(`Keep the stop ${stop.name}: ${e}`)
  }
}

let data
let offline = false
try {
  data = { fetchedAt: Date.now(), stop, where, deps: await load(stop.id) }
  fm.writeString(cachePath, JSON.stringify(data))
} catch (e) {
  console.error(e)
  offline = true
  data = cached // can be for an older stop: the header then shows the name of that stop
}

function addLed(stack, text) {
  const t = stack.addText(text)
  t.font = FONT
  t.textColor = AMBER
  t.lineLimit = 1
  return t
}

function buildWidget() {
  const w = new ListWidget()
  w.backgroundColor = Color.black()
  w.setPadding(10, 14, 10, 14)
  w.refreshAfterDate = new Date(Date.now() + 60 * 1000) // iOS decides the real interval
  // A tap outside the button opens the BVG journey planner, not the empty script in Scriptable.
  w.url = "https://www.bvg.de/de/verbindungen/verbindungssuche"

  // Header: stop name on the left, time of the data on the right ("⚠" = offline cache).
  const time = data ? `${offline ? "⚠ " : ""}Stand ${hhmm.string(new Date(data.fetchedAt))}` : "--:--"
  const head = w.addStack()
  head.centerAlignContent()
  addLed(head, data?.stop.name ?? stop.name).font = Font.boldMonospacedSystemFont(15)
  head.addSpacer()
  addLed(head, time)
  w.addSpacer(8)

  if (!data) addLed(w, "Keine Daten")
  const now = Date.now()
  const deps = data ? upcoming(data.deps, now) : []
  if (data && deps.length === 0) addLed(w, "Keine Abfahrten") // the stop can also be for trams or trains
  for (const d of deps) {
    const row = w.addStack()
    row.centerAlignContent()
    addLed(row, d.line.padEnd(4))
    // No minimumScaleFactor here: next to a flexible spacer, iOS shrinks the text even when it fits.
    addLed(row, d.dest)
    row.addSpacer()
    // Static text: correct at the time of the refresh only. iOS cannot run code between refreshes.
    addLed(row, countdown(d, now))
    w.addSpacer(2)
  }
  // Fixed spacer, not flexible: iOS then centers the full board vertically in the widget.
  w.addSpacer(6)

  // Refresh button at the bottom right. A tap runs the script again, and each run loads new data.
  // 9 pt vertical padding makes the button approximately 32 pt high: Apple's minimum is 28 pt.
  const footer = w.addStack()
  footer.addSpacer()
  const button = footer.addStack()
  button.centerAlignContent()
  button.spacing = 4
  button.setPadding(9, 12, 9, 12)
  button.cornerRadius = 15
  button.backgroundColor = AMBER
  const symbol = SFSymbol.named("arrow.clockwise")
  symbol.applyFont(Font.systemFont(11))
  const icon = button.addImage(symbol.image)
  icon.imageSize = new Size(11, 11)
  icon.tintColor = Color.black()
  const label = addLed(button, "Aktualisieren")
  label.font = Font.boldMonospacedSystemFont(12)
  label.textColor = Color.black()
  button.setAction("Aktualisieren", { id: "refresh" })
  return w
}

// Widget only: when you run the script in the app, nothing shows.
if (config.runsInWidget) Script.setWidget(buildWidget())
Script.complete()
