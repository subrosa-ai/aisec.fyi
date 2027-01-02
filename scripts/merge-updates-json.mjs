#!/usr/bin/env node
// Git merge driver for src/data/updates.json.
//
// Data PRs each append a new entry to the end of the array, so a normal
// line-based merge reports a conflict whenever two of them touch the same
// spot. This driver merges the file as data instead:
//
//   - entries are matched by "id"; an entry added on one side is kept
//   - an entry changed on both sides is merged field by field; list fields
//     such as "related" and "sources" combine additions from both sides
//   - the result is sorted by numeric id and written in the file's usual
//     format (2-space JSON with a trailing newline)
//
// When it can't decide (both sides added the same id with different content,
// both changed the same field differently, one side edited an entry the other
// deleted, or a file isn't valid JSON in the usual format), it prints why and
// falls back to git's normal line merge, leaving conflict markers to resolve
// by hand.
//
// Enable it once per clone with `bun run setup:git`. Git then runs
//   node scripts/merge-updates-json.mjs %O %A %B %L %P
// with the ancestor (%O), ours (%A, where the result must be written),
// theirs (%B), the conflict marker size (%L) and the path (%P).

import { readFileSync, writeFileSync } from "node:fs"
import { spawnSync } from "node:child_process"

const [basePath, oursPath, theirsPath, markerSize = "7", name = "src/data/updates.json"] = process.argv.slice(2)

class Conflict extends Error {}

const same = (x, y) => JSON.stringify(x) === JSON.stringify(y)
const format = (entries) => JSON.stringify(entries, null, 2) + "\n"
const idNumber = (entry) => Number(entry.id.slice("aisec-".length))

function load(path, label, { checkFormat = true } = {}) {
  const raw = readFileSync(path, "utf8")
  if (label === "the common ancestor" && raw.trim() === "") return new Map() // both sides created the file
  let data
  try {
    data = JSON.parse(raw)
  } catch (err) {
    throw new Conflict(`${label} is not valid JSON (${err.message})`)
  }
  if (!Array.isArray(data)) throw new Conflict(`${label} is not a JSON array`)
  if (checkFormat && raw !== format(data)) throw new Conflict(`${label} is not in the usual 2-space JSON format`)
  const byId = new Map()
  for (const entry of data) {
    if (typeof entry?.id !== "string" || !/^aisec-\d+$/.test(entry.id)) throw new Conflict(`${label} has an entry without a valid id`)
    if (byId.has(entry.id)) throw new Conflict(`${label} has ${entry.id} twice`)
    byId.set(entry.id, entry)
  }
  return byId
}

// A list of plain values, or a missing field.
const isList = (v) => v === undefined || (Array.isArray(v) && v.every((x) => x === null || typeof x !== "object"))

// Keep everything either side added; drop anything either side removed.
function mergeList(base = [], ours = [], theirs = []) {
  const removed = new Set(base.filter((x) => !ours.includes(x) || !theirs.includes(x)))
  const merged = [...ours, ...theirs.filter((x) => !ours.includes(x))].filter((x) => !removed.has(x))
  return merged.length ? merged : undefined
}

function mergeField(base, ours, theirs, where) {
  if (same(ours, theirs)) return ours
  if (same(base, ours)) return theirs
  if (same(base, theirs)) return ours
  if (isList(base) && isList(ours) && isList(theirs)) return mergeList(base, ours, theirs)
  throw new Conflict(`${where} was changed differently on both sides`)
}

function mergeEntry(base, ours, theirs) {
  if (same(ours, theirs)) return ours
  if (!base) throw new Conflict(`both sides added ${ours.id} with different content (give one of them a new id)`)
  if (same(base, ours)) return theirs
  if (same(base, theirs)) return ours
  const merged = {}
  for (const key of new Set([...Object.keys(ours), ...Object.keys(theirs)])) {
    const value = mergeField(base[key], ours[key], theirs[key], `${ours.id} "${key}"`)
    if (value !== undefined) merged[key] = value
  }
  return merged
}

function merge() {
  const base = load(basePath, "the common ancestor", { checkFormat: false })
  const ours = load(oursPath, "our side")
  const theirs = load(theirsPath, "their side")
  const merged = []
  for (const id of new Set([...base.keys(), ...ours.keys(), ...theirs.keys()])) {
    const o = base.get(id)
    const a = ours.get(id)
    const b = theirs.get(id)
    if (a && b) {
      merged.push(mergeEntry(o, a, b))
    } else if (a || b) {
      const kept = a ?? b
      if (!o) merged.push(kept) // added on one side
      else if (!same(o, kept)) throw new Conflict(`${id} was edited on one side and deleted on the other`)
      // otherwise deleted on one side and untouched on the other: drop it
    }
    // only in the ancestor: deleted on both sides
  }
  return merged.sort((x, y) => idNumber(x) - idNumber(y))
}

try {
  writeFileSync(oursPath, format(merge()))
} catch (err) {
  console.error(`${name}: can't merge by entry id: ${err.message}. Falling back to a line merge.`)
  const args = ["merge-file", `--marker-size=${markerSize}`, "-L", "ours", "-L", "base", "-L", "theirs", oursPath, basePath, theirsPath]
  const result = spawnSync("git", args, { stdio: "inherit" })
  process.exit(result.status === 0 ? 0 : 1)
}
