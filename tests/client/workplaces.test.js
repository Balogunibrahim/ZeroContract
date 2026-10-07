// ZC 150: saved workplaces, reuse on the shift form, and compatibility with
// the existing address storage and travel calculation.
import { describe, it, expect } from "vitest";
import { workplacesFrom, addWorkplace, removeWorkplace, workplaceForAddress, travelForAddress, applyWorkplace, MAX_WORKPLACES } from "../../src/lib/workplaces.js";
import { blankForm, initialNewShift } from "../../src/lib/shiftDefaults.js";
import { normaliseForSave, validateShift } from "../../src/lib/shiftValidation.js";
import { estimateTravelCost } from "../../src/utils/mapsUtils.js";

const TESCO = { name: "Tesco Glasgow", address: "Tesco Express, 12 Buchanan St, Glasgow, G1 1XX", postcode: "g11xx", lat: 55.861, lng: -4.251 };
const S = (o) => ({ start: "09:00", end: "17:00", rate: 12, travelCost: 0, workAddress: "", travelMode: null, distanceKm: null, ...o });

describe("9. saving a workplace", () => {
  it("adds it with an id, a tidy postcode and coordinates", () => {
    const { list, workplace, error } = addWorkplace([], TESCO);
    expect(error).toBeUndefined();
    expect(list).toHaveLength(1);
    expect(workplace).toMatchObject({ name: "Tesco Glasgow", address: TESCO.address, postcode: "G1 1XX", lat: 55.861, lng: -4.251 });
    expect(workplace.id).toBeTruthy();
  });

  it("works for a manually typed address with no postcode or coordinates", () => {
    const { workplace } = addWorkplace([], { name: "Restaurant ABC", address: "5 High St, Paisley" });
    expect(workplace).toMatchObject({ postcode: "", lat: null, lng: null });
  });

  it("needs a name and an address", () => {
    expect(addWorkplace([], { name: " ", address: "x" }).error).toMatch(/name/);
    expect(addWorkplace([], { name: "Care Home", address: "" }).error).toMatch(/address/);
  });

  it("refuses a duplicate name or a duplicate address", () => {
    const { list } = addWorkplace([], TESCO);
    expect(addWorkplace(list, { name: "tesco glasgow", address: "Somewhere else" }).error).toMatch(/already have a workplace with that name/);
    expect(addWorkplace(list, { name: "Tesco 2", address: ` ${TESCO.address.toUpperCase()} ` }).error).toMatch(/already saved as Tesco Glasgow/);
  });

  it("caps the list", () => {
    let list = [];
    for (let i = 0; i < MAX_WORKPLACES; i++) list = addWorkplace(list, { name: `W${i}`, address: `${i} High St` }).list;
    expect(addWorkplace(list, { name: "One more", address: "99 High St" }).error).toMatch(/up to/);
  });

  it("removing one leaves the rest", () => {
    let { list } = addWorkplace([], TESCO);
    const second = addWorkplace(list, { name: "Care Home Glasgow", address: "30 Buchanan St, Glasgow, G1 1XX" });
    list = removeWorkplace(second.list, second.list[0].id);
    expect(list.map((w) => w.name)).toEqual(["Care Home Glasgow"]);
  });
});

describe("10. selecting a saved workplace", () => {
  const { list } = addWorkplace([], TESCO);
  const shifts = [
    S({ date: "2026-09-01", workAddress: TESCO.address, travelCost: 4.2, travelMode: "driving", distanceKm: 7.5 }),
    S({ date: "2026-09-20", workAddress: TESCO.address, travelCost: 3.6, travelMode: "transit", distanceKm: 7.5 }),
  ];

  it("finds the workplace for an address, ignoring case and spacing", () => {
    expect(workplaceForAddress(list, `  ${TESCO.address.toLowerCase()} `)?.name).toBe("Tesco Glasgow");
    expect(workplaceForAddress(list, "Nowhere")).toBeNull();
  });

  it("fills the address and reuses travel from the latest shift there", () => {
    const next = applyWorkplace(blankForm("2026-10-07"), list[0], { shifts });
    expect(next).toMatchObject({ workAddress: TESCO.address, travelMode: "transit", travelCost: "3.6", distanceKm: 7.5 });
  });

  it("clears travel from a different address when the workplace has none on record", () => {
    const form = { ...blankForm("2026-10-07"), workAddress: "Old place", travelCost: "9.99", distanceKm: 20 };
    const next = applyWorkplace(form, list[0], { shifts: [] });
    expect(next).toMatchObject({ workAddress: TESCO.address, travelCost: "0", distanceKm: null });
  });

  it("keeps travel the user typed by hand", () => {
    const form = { ...blankForm("2026-10-07"), travelCost: "6.00" };
    const next = applyWorkplace(form, list[0], { shifts, touched: new Set(["travelCost"]) });
    expect(next.travelCost).toBe("6.00");
  });

  it("picking the same address again changes nothing else", () => {
    const form = { ...blankForm("2026-10-07"), workAddress: TESCO.address, travelCost: "5.00" };
    expect(applyWorkplace(form, list[0], { shifts })).toEqual(form);
  });

  it("travelForAddress is null when there's no shift at that address", () => {
    expect(travelForAddress(TESCO.address, [])).toBeNull();
    expect(travelForAddress("", shifts)).toBeNull();
  });
});

describe("11. existing travel calculation still works", () => {
  it("driving, transit and walking costs are unchanged", () => {
    expect(estimateTravelCost(10, "driving", null)).toBe(5.6);
    expect(estimateTravelCost(10, "transit", 2.5)).toBe(5);
    expect(estimateTravelCost(10, "transit", null)).toBeNull();
    expect(estimateTravelCost(10, "walking", null)).toBe(0);
  });
});

describe("12. existing address storage stays compatible", () => {
  it("settings without workplaces give an empty list", () => {
    expect(workplacesFrom({})).toEqual([]);
    expect(workplacesFrom(null)).toEqual([]);
    expect(workplacesFrom({ workplaces: "bad" })).toEqual([]);
  });

  it("malformed entries are skipped and coordinates are numbers or null", () => {
    const out = workplacesFrom({ workplaces: [null, { name: "", address: "x" }, { name: "A", address: "1 High St", lat: "55.1", lng: "" }, "junk"] });
    expect(out).toEqual([{ id: "a", name: "A", address: "1 High St", postcode: "", lat: 55.1, lng: null }]);
  });

  it("a workplace saves to the shift as the same text work_address as before", () => {
    const { list } = addWorkplace([], TESCO);
    const form = applyWorkplace({ ...blankForm("2026-10-07"), rate: "12" }, list[0], { shifts: [] });
    expect(normaliseForSave(form).workAddress).toBe(TESCO.address);
  });

  it("an old shift address with no saved workplace still prefills as before", () => {
    const shifts = [S({ date: "2026-09-01", employer: "Asda", workAddress: "Asda Greenock", travelCost: 3, travelMode: "driving" })];
    const f = initialNewShift({ shifts, employers: [{ name: "Asda", rate: 11 }], today: "2026-10-07" });
    expect(f.workAddress).toBe("Asda Greenock");
    expect(workplaceForAddress([], f.workAddress)).toBeNull();
  });
});

describe("13. shift creation without an address", () => {
  it("validates and saves with an empty workplace", () => {
    const form = { ...blankForm("2026-10-07"), rate: "12.50" };
    expect(validateShift(form).errors).toEqual({});
    expect(normaliseForSave(form).workAddress).toBe("");
  });
});
