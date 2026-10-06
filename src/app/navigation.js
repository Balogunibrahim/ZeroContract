// V2 primary navigation (ZC 033). Navigation is plain React state in
// App.jsx: no router needed. This module defines the destinations, the
// old ids they replace, and which tab a secondary page belongs to.

/** Primary destinations, in order (UI spec). */
export const PRIMARY = ["home", "work", "money", "zero", "profile"];

export const TITLES = {
  home: "Home",
  work: "Work",
  money: "Money",
  zero: "Zero",
  profile: "Profile",
  travel: "Travel",
};

// Old ids still used by existing code and stored links.
const ALIASES = { planner: "work", shifts: "work" };

// Secondary pages and the primary tab they sit under (stays highlighted).
const PARENT = { travel: "money" };

/** Normalise any target ("planner", "travel", ...) to a known screen id. */
export function resolveScreen(target) {
  const id = ALIASES[target] || target;
  return PRIMARY.includes(id) || id in PARENT ? id : "home";
}

/** The primary tab to highlight for a screen. */
export function navParent(screen) {
  return PARENT[screen] || screen;
}

/** Browser tab title for a screen. */
export function documentTitle(screen) {
  return `${TITLES[screen] || "Home"} · Zero Contract`;
}
