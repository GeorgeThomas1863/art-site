// Add-product form: the chosen category's (or subcategory's) default product description fills the
// Description box, swaps when the pick changes, and never replaces text the admin typed.

import { beforeAll, describe, expect, test, vi } from "vitest";

vi.mock("../public/js/util/api-front.js", () => ({ sendToBack: vi.fn() }));
vi.mock("../public/js/util/popup.js", () => ({ displayPopup: vi.fn(), displayConfirmDialog: vi.fn() }));

import { sendToBack } from "../public/js/util/api-front.js";
import { loadCategories, prefillDefaultDescription } from "../public/js/helpers/admin-categories.js";

const CATEGORIES = [
  {
    key: "wearableArt",
    title: "Wearable Art",
    defaultProductDescription: "",
    subcategories: [
      { key: "earrings", title: "Earrings", defaultProductDescription: "Hand-felted earrings" },
      { key: "rings", title: "Rings" },
    ],
  },
  { key: "geodes", title: "Geodes", defaultProductDescription: "Felted geode", subcategories: [] },
  { key: "other", title: "Other", defaultProductDescription: "", subcategories: [] },
];

const mountAddForm = (productType, productSubType, description) => {
  const fields = {
    "product-type": { value: productType },
    "product-sub-type": { value: productSubType },
    description: { value: description },
  };
  global.document = { getElementById: (id) => fields[id] || null };
  return fields;
};

beforeAll(async () => {
  global.document = { getElementById: () => null };
  sendToBack.mockResolvedValue(CATEGORIES);
  await loadCategories();
});

describe("prefillDefaultDescription", () => {
  test("uses the category default when the category has no subcategories", () => {
    const fields = mountAddForm("geodes", "", "");
    prefillDefaultDescription();
    expect(fields.description.value).toBe("Felted geode");
  });

  test("uses the subcategory default, and none when the subcategory has no default or None is picked", () => {
    const fields = mountAddForm("wearableArt", "earrings", "");
    prefillDefaultDescription();
    expect(fields.description.value).toBe("Hand-felted earrings");

    fields["product-sub-type"].value = "rings";
    prefillDefaultDescription();
    expect(fields.description.value).toBe("");

    fields["product-sub-type"].value = "";
    prefillDefaultDescription();
    expect(fields.description.value).toBe("");
  });

  test("swaps a default it filled in when the category changes", () => {
    const fields = mountAddForm("geodes", "", "");
    prefillDefaultDescription();

    fields["product-type"].value = "other";
    prefillDefaultDescription();
    expect(fields.description.value).toBe("");
  });

  test("never replaces text the admin typed", () => {
    const fields = mountAddForm("geodes", "", "My own words");
    prefillDefaultDescription();
    expect(fields.description.value).toBe("My own words");
  });
});
