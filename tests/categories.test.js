// src/categories.js is the admin categories layer: category CRUD (with lazy default seed),
// an admin-chosen 1-3 letter prefix per category (NOT unique — two categories may share a
// letter and therefore a running sequence), letter changes with optional product-code renaming,
// and the <LETTER><NNN> next-product-code generator that scans the products collection.

import { describe, it, expect, vi } from "vitest";
import {
  buildCategoryKey,
  normalizeLetter,
  getCategories,
  buildCategoryList,
  addCategory,
  updateCategoryTitle,
  updateCategoryDescription,
  updateDefaultProductDescription,
  updateCategoryLetter,
  deleteCategory,
  findCategory,
  buildNextProductCode,
  findProductCodeOwner,
  DEFAULT_CATEGORIES,
} from "../src/categories.js";
import { seedCollection, readCollection, FakeDbModel } from "./helpers/fake-db.js";
import { buildProductDoc } from "./helpers/mock-req.js";

const CATEGORIES = process.env.CATEGORIES_COLLECTION;
const PRODUCTS = process.env.PRODUCTS_COLLECTION;

//---------- buildCategoryKey ----------

describe("buildCategoryKey", () => {
  it("builds a camelCase key from a two-word title", () => {
    expect(buildCategoryKey("Wall Pieces")).toBe("wallPieces");
  });

  it("builds a camelCase key from a three-word title", () => {
    expect(buildCategoryKey("Mountain Treasure Baskets")).toBe("mountainTreasureBaskets");
  });

  it("strips punctuation before building the key", () => {
    expect(buildCategoryKey("Acorn Caps!")).toBe("acornCaps");
  });

  it("keeps digits and lowercases a single-word title", () => {
    expect(buildCategoryKey("BALLFUCKER1535")).toBe("ballfucker1535");
    expect(buildCategoryKey("SamAltman")).toBe("samaltman");
  });

  it("returns null when the title has no alphanumeric content", () => {
    expect(buildCategoryKey("!!!")).toBeNull();
  });

  it("returns null for a blank or missing title", () => {
    expect(buildCategoryKey("")).toBeNull();
    expect(buildCategoryKey(undefined)).toBeNull();
  });
});

//---------- normalizeLetter ----------

describe("normalizeLetter", () => {
  it("uppercases and trims a single letter", () => {
    expect(normalizeLetter(" g ")).toBe("G");
    expect(normalizeLetter("Z")).toBe("Z");
  });

  it("uppercases and trims 2-3 letter prefixes", () => {
    expect(normalizeLetter("ab")).toBe("AB");
    expect(normalizeLetter(" abc ")).toBe("ABC");
  });

  it("returns null for anything that is not 1-3 A-Z letters", () => {
    expect(normalizeLetter("ABCD")).toBeNull();
    expect(normalizeLetter("A1")).toBeNull();
    expect(normalizeLetter("1")).toBeNull();
    expect(normalizeLetter("")).toBeNull();
    expect(normalizeLetter(undefined)).toBeNull();
  });
});

//---------- getCategories (lazy seed) ----------

describe("getCategories", () => {
  it("lazily seeds the default categories when the collection is empty", async () => {
    const result = await getCategories();

    expect(result).toHaveLength(DEFAULT_CATEGORIES.length);
    expect(readCollection(CATEGORIES)).toHaveLength(DEFAULT_CATEGORIES.length);

    const seededKeys = [];
    for (const category of result) seededKeys.push(category.key);

    const expectedKeys = [];
    for (const category of DEFAULT_CATEGORIES) expectedKeys.push(category.key);

    expect(seededKeys).toEqual(expectedKeys);
  });

  it("seeds every default with a 1-3 letter prefix", async () => {
    const result = await getCategories();
    for (const category of result) expect(category.letter).toMatch(/^[A-Z]{1,3}$/);
  });

  it("does not reseed when categories already exist", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A" }]);
    const result = await getCategories();
    expect(result).toHaveLength(1);
    expect(result[0].key).toBe("acorns");
  });

  it("seeds the former hardcoded descriptions with the defaults", async () => {
    const result = await getCategories();

    let acorns = null;
    for (const category of result) {
      if (category.key === "acorns") acorns = category;
    }
    expect(acorns.description).toMatch(/^The Acorn, from ancient times/);
  });

  it("backfills and stores a default description on an existing doc that never had one", async () => {
    seedCollection(CATEGORIES, [{ key: "geodes", title: "Geodes", letter: "G" }]);

    const result = await getCategories();

    expect(result[0].description).toMatch(/^Revered by many/);
    expect(readCollection(CATEGORIES)[0].description).toMatch(/^Revered by many/);
  });

  it("keeps an admin-cleared or admin-written description and skips keys with no default", async () => {
    seedCollection(CATEGORIES, [
      { key: "acorns", title: "Acorns", letter: "A", description: "" },
      { key: "geodes", title: "Geodes", letter: "G", description: "My own text" },
      { key: "gnomeHouses", title: "Gnome Houses", letter: "H" },
      { key: "hats", title: "Hats", letter: "T" },
    ]);

    await getCategories();

    const saved = readCollection(CATEGORIES);
    expect(saved[0].description).toBe("");
    expect(saved[1].description).toBe("My own text");
    expect(saved[2].description).toBeUndefined();
    expect(saved[3].description).toBeUndefined();
  });

  it("still returns the categories when a backfill write throws", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A" }]);
    const updateSpy = vi.spyOn(FakeDbModel.prototype, "updateObjItem").mockRejectedValue(new Error("write failed"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await getCategories();
    updateSpy.mockRestore();
    errorSpy.mockRestore();

    expect(result).toHaveLength(1);
    expect(result[0].description).toBeUndefined();
  });
});

//---------- buildCategoryList ----------

describe("buildCategoryList", () => {
  it("counts products per category by productType and includes the letter", async () => {
    seedCollection(CATEGORIES, [
      { key: "acorns", title: "Acorns", letter: "A", description: "" },
      { key: "geodes", title: "Geodes", letter: "G", description: "" },
    ]);
    seedCollection(PRODUCTS, [
      buildProductDoc({ productId: "prod-1", productType: "acorns" }),
      buildProductDoc({ productId: "prod-2", productType: "acorns" }),
      buildProductDoc({ productId: "prod-3", productType: "geodes" }),
    ]);

    const list = await buildCategoryList();

    expect(list).toEqual([
      { key: "acorns", title: "Acorns", letter: "A", description: "", defaultProductDescription: "", productCount: 2, subcategories: [] },
      { key: "geodes", title: "Geodes", letter: "G", description: "", defaultProductDescription: "", productCount: 1, subcategories: [] },
    ]);
  });

  it("reports zero products for a category nothing uses", async () => {
    seedCollection(CATEGORIES, [{ key: "other", title: "Other", letter: "O", description: "" }]);
    const list = await buildCategoryList();
    expect(list).toEqual([{ key: "other", title: "Other", letter: "O", description: "", defaultProductDescription: "", productCount: 0, subcategories: [] }]);
  });
});

//---------- addCategory ----------

describe("addCategory", () => {
  it("adds a new category with an uppercased letter and returns it", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A" }]);
    const result = await addCategory({ title: "Geodes", letter: "g" });

    expect(result.success).toBe(true);
    expect(result.category).toMatchObject({ key: "geodes", title: "Geodes", letter: "G" });
    expect(readCollection(CATEGORIES)).toHaveLength(2);
  });

  it("uppercases a 2-3 letter prefix", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A" }]);
    const result = await addCategory({ title: "Trinkets", letter: "ab" });
    expect(result.success).toBe(true);
    expect(result.category.letter).toBe("AB");

    const result2 = await addCategory({ title: "Charms", letter: "aBc" });
    expect(result2.success).toBe(true);
    expect(result2.category.letter).toBe("ABC");
  });

  it("accepts arbitrary alphanumeric titles", async () => {
    const titles = ["BALLFUCKER1535", "SamAltman", "The Golden Gate Bridge"];
    for (const title of titles) {
      const result = await addCategory({ title, letter: "X" });
      expect(result.success).toBe(true);
      expect(result.category.title).toBe(title);
    }
    expect(readCollection(CATEGORIES)).toHaveLength(DEFAULT_CATEGORIES.length + titles.length);
  });

  it("allows a letter that another category already uses", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A" }]);
    const result = await addCategory({ title: "Animals", letter: "A" });
    expect(result.success).toBe(true);
    expect(result.category.letter).toBe("A");
    expect(readCollection(CATEGORIES)).toHaveLength(2);
  });

  it("rejects a missing title", async () => {
    const result = await addCategory({ letter: "A" });
    expect(result.success).toBe(false);
    expect(readCollection(CATEGORIES)).toHaveLength(0);
  });

  it("rejects a blank title", async () => {
    const result = await addCategory({ title: "   ", letter: "A" });
    expect(result.success).toBe(false);
  });

  it("rejects a title longer than 60 characters", async () => {
    const longTitle = "A".repeat(61);
    const result = await addCategory({ title: longTitle, letter: "A" });
    expect(result.success).toBe(false);
  });

  it("rejects a title that produces no usable key", async () => {
    const result = await addCategory({ title: "!!!", letter: "A" });
    expect(result.success).toBe(false);
  });

  it('rejects "all" as a reserved category name', async () => {
    const result = await addCategory({ title: "All", letter: "A" });
    expect(result).toEqual({ success: false, message: 'Category name "all" is reserved' });
  });

  it("rejects a title whose key already exists", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A" }]);
    const result = await addCategory({ title: "Acorns", letter: "B" });
    expect(result).toEqual({ success: false, message: "Category already exists" });
  });

  it("rejects a letter that isn't 1-3 A-Z characters", async () => {
    expect((await addCategory({ title: "Geodes", letter: "ABCD" })).success).toBe(false);
    expect((await addCategory({ title: "Baskets", letter: "1" })).success).toBe(false);
    expect((await addCategory({ title: "Other Stuff", letter: "" })).success).toBe(false);
    expect((await addCategory({ title: "No Letter" })).success).toBe(false);
    expect(readCollection(CATEGORIES)).toHaveLength(0);
  });
});

//---------- updateCategoryLetter ----------

describe("updateCategoryLetter", () => {
  it("changes the letter without touching products when renumber is false", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A" }]);
    seedCollection(PRODUCTS, [buildProductDoc({ productId: "prod-1", productType: "acorns", productCode: "A001" })]);

    const result = await updateCategoryLetter({ key: "acorns", letter: "z", renumber: false });

    expect(result).toEqual({ success: true, message: "Letter changed to Z", letter: "Z", renamedCount: 0 });
    expect(readCollection(CATEGORIES)[0].letter).toBe("Z");
    expect(readCollection(PRODUCTS)[0].productCode).toBe("A001");
  });

  it("renames <OLD><digits> product codes of that category only, keeping the number", async () => {
    seedCollection(CATEGORIES, [
      { key: "acorns", title: "Acorns", letter: "A" },
      { key: "animals", title: "Animals", letter: "A" },
    ]);
    seedCollection(PRODUCTS, [
      buildProductDoc({ productId: "prod-1", productType: "acorns", productCode: "A001" }),
      buildProductDoc({ productId: "prod-2", productType: "acorns", productCode: "a012" }),
      buildProductDoc({ productId: "prod-3", productType: "acorns", productCode: "CUSTOM-7" }),
      buildProductDoc({ productId: "prod-4", productType: "animals", productCode: "A002" }),
      buildProductDoc({ productId: "prod-5", productType: "acorns", productCode: undefined }),
    ]);

    const result = await updateCategoryLetter({ key: "acorns", letter: "Z", renumber: true });

    expect(result).toEqual({ success: true, message: "Letter changed to Z; 2 product codes renamed", letter: "Z", renamedCount: 2 });
    const products = readCollection(PRODUCTS);
    expect(products[0].productCode).toBe("Z001");
    expect(products[1].productCode).toBe("Z012");
    expect(products[2].productCode).toBe("CUSTOM-7");
    expect(products[3].productCode).toBe("A002");
    expect(products[4].productCode).toBeUndefined();
  });

  it("renumbers to a 2-character letter", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A" }]);
    seedCollection(PRODUCTS, [
      buildProductDoc({ productId: "prod-1", productType: "acorns", productCode: "A001" }),
      buildProductDoc({ productId: "prod-2", productType: "acorns", productCode: "A002" }),
    ]);

    const result = await updateCategoryLetter({ key: "acorns", letter: "AB", renumber: true });

    expect(result).toEqual({ success: true, message: "Letter changed to AB; 2 product codes renamed", letter: "AB", renamedCount: 2 });
    const products = readCollection(PRODUCTS);
    expect(products[0].productCode).toBe("AB001");
    expect(products[1].productCode).toBe("AB002");
  });

  it("renames only the matching 2-character prefix, not a shorter prefix that's a substring", async () => {
    seedCollection(CATEGORIES, [
      { key: "acorns", title: "Acorns", letter: "AB" },
      { key: "animals", title: "Animals", letter: "A" },
    ]);
    seedCollection(PRODUCTS, [
      buildProductDoc({ productId: "prod-1", productType: "acorns", productCode: "AB001" }),
      buildProductDoc({ productId: "prod-2", productType: "animals", productCode: "A001" }),
    ]);

    const result = await updateCategoryLetter({ key: "acorns", letter: "C", renumber: true });

    expect(result).toEqual({ success: true, message: "Letter changed to C; 1 product code renamed", letter: "C", renamedCount: 1 });
    const products = readCollection(PRODUCTS);
    expect(products[0].productCode).toBe("C001");
    expect(products[1].productCode).toBe("A001");
  });

  it("avoids product code collisions across categories when renumbering", async () => {
    seedCollection(CATEGORIES, [
      { key: "acorns", title: "Acorns", letter: "A" },
      { key: "geodes", title: "Geodes", letter: "G" },
    ]);
    seedCollection(PRODUCTS, [
      buildProductDoc({ productId: "prod-1", productType: "acorns", productCode: "A001" }),
      buildProductDoc({ productId: "prod-2", productType: "geodes", productCode: "G001" }),
    ]);

    await updateCategoryLetter({ key: "acorns", letter: "G", renumber: true });

    const products = readCollection(PRODUCTS);
    expect(products[0].productCode).toBe("G002");
    expect(products[1].productCode).toBe("G001");
  });

  it("keeps existing numbers when the new letter has no conflicts", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A" }]);
    seedCollection(PRODUCTS, [
      buildProductDoc({ productId: "prod-1", productType: "acorns", productCode: "A001" }),
      buildProductDoc({ productId: "prod-2", productType: "acorns", productCode: "A002" }),
    ]);

    await updateCategoryLetter({ key: "acorns", letter: "G", renumber: true });

    const products = readCollection(PRODUCTS);
    expect(products[0].productCode).toBe("G001");
    expect(products[1].productCode).toBe("G002");
  });

  it("uses singular wording when exactly one product code is renamed", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A" }]);
    seedCollection(PRODUCTS, [buildProductDoc({ productId: "prod-1", productType: "acorns", productCode: "A001" })]);

    const result = await updateCategoryLetter({ key: "acorns", letter: "B", renumber: true });
    expect(result.message).toBe("Letter changed to B; 1 product code renamed");
  });

  it("leaves the category letter unchanged when renaming product codes fails", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A" }]);
    seedCollection(PRODUCTS, [buildProductDoc({ productId: "prod-1", productType: "acorns", productCode: "A001" })]);

    const updateSpy = vi.spyOn(FakeDbModel.prototype, "updateObjItem").mockImplementation(async () => {
      throw new Error("write failed");
    });
    const result = await updateCategoryLetter({ key: "acorns", letter: "B", renumber: true });
    updateSpy.mockRestore();

    expect(result).toEqual({ success: false, message: "Failed to rename product codes; letter not changed" });
    expect(readCollection(CATEGORIES)[0].letter).toBe("A");
    expect(readCollection(PRODUCTS)[0].productCode).toBe("A001");
  });

  it("reports the letter unchanged when the same letter is submitted", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A" }]);
    seedCollection(PRODUCTS, [buildProductDoc({ productId: "prod-1", productType: "acorns", productCode: "A001" })]);

    const result = await updateCategoryLetter({ key: "acorns", letter: "a", renumber: true });

    expect(result).toEqual({ success: true, message: "Letter unchanged", letter: "A", renamedCount: 0 });
    expect(readCollection(PRODUCTS)[0].productCode).toBe("A001");
  });

  it("rejects an unknown category", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A" }]);
    const result = await updateCategoryLetter({ key: "nope", letter: "B" });
    expect(result).toEqual({ success: false, message: "Category not found" });
  });

  it("rejects a missing key or an invalid letter", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A" }]);
    expect((await updateCategoryLetter({ letter: "B" })).success).toBe(false);
    expect((await updateCategoryLetter({ key: "acorns", letter: "BBBB" })).success).toBe(false);
    expect((await updateCategoryLetter({ key: "acorns", letter: "" })).success).toBe(false);
    expect(readCollection(CATEGORIES)[0].letter).toBe("A");
  });
});

//---------- updateCategoryTitle ----------

describe("updateCategoryTitle", () => {
  it("renames the title and leaves the key and letter alone", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A" }]);

    const result = await updateCategoryTitle({ key: "acorns", title: "  Oak Acorns  " });

    expect(result).toEqual({ success: true, message: 'Category renamed to "Oak Acorns"', title: "Oak Acorns" });
    const saved = readCollection(CATEGORIES)[0];
    expect(saved.key).toBe("acorns");
    expect(saved.title).toBe("Oak Acorns");
    expect(saved.letter).toBe("A");
  });

  it("reports the title unchanged when the same title is submitted", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A" }]);
    const result = await updateCategoryTitle({ key: "acorns", title: "Acorns" });
    expect(result).toEqual({ success: true, message: "Title unchanged", title: "Acorns" });
  });

  it("rejects an unknown category", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A" }]);
    const result = await updateCategoryTitle({ key: "nope", title: "Anything" });
    expect(result).toEqual({ success: false, message: "Category not found" });
  });

  it("rejects a missing key, an empty title, or a title over 60 characters", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A" }]);
    expect((await updateCategoryTitle({ title: "X" })).success).toBe(false);
    expect((await updateCategoryTitle({ key: "acorns", title: "   " })).success).toBe(false);
    expect((await updateCategoryTitle({ key: "acorns", title: "x".repeat(61) })).success).toBe(false);
    expect(readCollection(CATEGORIES)[0].title).toBe("Acorns");
  });
});

//---------- buildCategoryList description ----------

describe("buildCategoryList description", () => {
  it("includes the saved description", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A", description: "Strength and growth" }]);
    const list = await buildCategoryList();
    expect(list[0].description).toBe("Strength and growth");
  });
});

//---------- updateCategoryDescription ----------

describe("updateCategoryDescription", () => {
  it("saves a trimmed description and keeps its line breaks", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A" }]);

    const result = await updateCategoryDescription({ key: "acorns", description: "  Line one\n\nLine two  " });

    expect(result).toEqual({ success: true, message: 'Description saved for "Acorns"', description: "Line one\n\nLine two" });
    const saved = readCollection(CATEGORIES)[0];
    expect(saved.description).toBe("Line one\n\nLine two");
    expect(saved.title).toBe("Acorns");
  });

  it("clears the description when given empty text", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A", description: "Old text" }]);
    const result = await updateCategoryDescription({ key: "acorns", description: "   " });
    expect(result.success).toBe(true);
    expect(readCollection(CATEGORIES)[0].description).toBe("");
  });

  it("reports unchanged when the same description is submitted", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A", description: "Same" }]);
    const result = await updateCategoryDescription({ key: "acorns", description: "Same" });
    expect(result).toEqual({ success: true, message: "Description unchanged", description: "Same" });
  });

  it("rejects an unknown category", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A" }]);
    const result = await updateCategoryDescription({ key: "nope", description: "Anything" });
    expect(result).toEqual({ success: false, message: "Category not found" });
  });

  it("fails instead of reporting saved when the category vanished after the lookup", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A", description: "Old" }]);
    const updateSpy = vi.spyOn(FakeDbModel.prototype, "updateObjItem").mockResolvedValue({ acknowledged: true, matchedCount: 0, modifiedCount: 0 });

    const result = await updateCategoryDescription({ key: "acorns", description: "New" });
    updateSpy.mockRestore();

    expect(result).toEqual({ success: false, message: "Failed to update category description" });
  });

  it("rejects a missing key, non-text input, or a description over 3000 characters", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A", description: "Keep" }]);
    expect((await updateCategoryDescription({ description: "X" })).success).toBe(false);
    expect((await updateCategoryDescription({ key: "acorns", description: { $set: "x" } })).success).toBe(false);
    expect((await updateCategoryDescription({ key: "acorns", description: "x".repeat(3001) })).success).toBe(false);
    expect(readCollection(CATEGORIES)[0].description).toBe("Keep");
  });
});

describe("updateDefaultProductDescription", () => {
  const WEARABLE = { key: "wearableArt", title: "Wearable Art", letter: "W", subcategories: [{ key: "earrings", title: "Earrings" }, { key: "rings", title: "Rings", letter: "R" }] };

  it("saves a trimmed default on one subcategory and leaves the others alone", async () => {
    seedCollection(CATEGORIES, [WEARABLE]);

    const result = await updateDefaultProductDescription({ categoryKey: "wearableArt", subcategoryKey: "rings", defaultProductDescription: "  Sterling silver band  " });

    expect(result).toEqual({ success: true, message: 'Default product description saved for "Rings"', defaultProductDescription: "Sterling silver band" });
    const saved = readCollection(CATEGORIES)[0];
    expect(saved.subcategories).toEqual([
      { key: "earrings", title: "Earrings" },
      { key: "rings", title: "Rings", letter: "R", defaultProductDescription: "Sterling silver band" },
    ]);
    expect(saved.defaultProductDescription).toBeUndefined();
  });

  it("saves the default on the category itself when it has no subcategories", async () => {
    seedCollection(CATEGORIES, [{ key: "geodes", title: "Geodes", letter: "G" }]);

    const result = await updateDefaultProductDescription({ categoryKey: "geodes", subcategoryKey: "", defaultProductDescription: "Felted geode" });

    expect(result.success).toBe(true);
    expect(readCollection(CATEGORIES)[0].defaultProductDescription).toBe("Felted geode");
  });

  it("clears a default when given empty text", async () => {
    seedCollection(CATEGORIES, [{ key: "geodes", title: "Geodes", letter: "G", defaultProductDescription: "Old" }]);

    const result = await updateDefaultProductDescription({ categoryKey: "geodes", defaultProductDescription: "   " });

    expect(result.message).toBe('Default product description cleared for "Geodes"');
    expect(readCollection(CATEGORIES)[0].defaultProductDescription).toBe("");
  });

  it("refuses a category-level default when the category has subcategories", async () => {
    seedCollection(CATEGORIES, [WEARABLE]);

    const result = await updateDefaultProductDescription({ categoryKey: "wearableArt", defaultProductDescription: "Anything" });

    expect(result.success).toBe(false);
    expect(readCollection(CATEGORIES)[0].defaultProductDescription).toBeUndefined();
  });

  it("rejects an unknown category or subcategory, non-text input, or text over 3000 characters", async () => {
    seedCollection(CATEGORIES, [WEARABLE]);
    expect(await updateDefaultProductDescription({ categoryKey: "nope", defaultProductDescription: "X" })).toEqual({ success: false, message: "Category not found" });
    expect(await updateDefaultProductDescription({ categoryKey: "wearableArt", subcategoryKey: "nope", defaultProductDescription: "X" })).toEqual({ success: false, message: "Subcategory not found" });
    expect((await updateDefaultProductDescription({ categoryKey: "wearableArt", subcategoryKey: "rings", defaultProductDescription: { $set: "x" } })).success).toBe(false);
    expect((await updateDefaultProductDescription({ categoryKey: "wearableArt", subcategoryKey: "rings", defaultProductDescription: "x".repeat(3001) })).success).toBe(false);
    expect(readCollection(CATEGORIES)[0].subcategories[1].defaultProductDescription).toBeUndefined();
  });

  it("is returned by buildCategoryList on the category and on each subcategory", async () => {
    seedCollection(CATEGORIES, [{ ...WEARABLE, subcategories: [{ key: "rings", title: "Rings", defaultProductDescription: "Band" }] }]);

    const list = await buildCategoryList();

    expect(list[0].defaultProductDescription).toBe("");
    expect(list[0].subcategories[0].defaultProductDescription).toBe("Band");
  });
});

//---------- deleteCategory ----------

describe("deleteCategory", () => {
  it("deletes an existing category", async () => {
    seedCollection(CATEGORIES, [
      { key: "acorns", title: "Acorns", letter: "A" },
      { key: "geodes", title: "Geodes", letter: "G" },
    ]);
    const result = await deleteCategory("acorns");
    expect(result.success).toBe(true);

    const remaining = readCollection(CATEGORIES);
    expect(remaining).toHaveLength(1);
    expect(remaining[0].key).toBe("geodes");
  });

  it("returns failure for an unknown key", async () => {
    const result = await deleteCategory("nope");
    expect(result.success).toBe(false);
  });

  it("does not modify products that used the deleted category", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A" }]);
    seedCollection(PRODUCTS, [buildProductDoc({ productId: "prod-1", productType: "acorns" })]);

    await deleteCategory("acorns");

    expect(readCollection(PRODUCTS)[0].productType).toBe("acorns");
  });
});

//---------- findCategory ----------

describe("findCategory", () => {
  it("returns the category for a known productType", async () => {
    seedCollection(CATEGORIES, [{ key: "wallPieces", title: "Wall Pieces", letter: "W" }]);
    const category = await findCategory("wallPieces");
    expect(category).toMatchObject({ key: "wallPieces", title: "Wall Pieces", letter: "W" });
  });

  it("returns null for an unknown productType", async () => {
    seedCollection(CATEGORIES, [{ key: "wallPieces", title: "Wall Pieces", letter: "W" }]);
    expect(await findCategory("nope")).toBeNull();
  });

  it("returns null for a blank productType", async () => {
    expect(await findCategory("")).toBeNull();
    expect(await findCategory(undefined)).toBeNull();
  });
});

//---------- buildNextProductCode ----------

describe("buildNextProductCode", () => {
  it("returns <LETTER>001 when no product uses that letter yet", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A" }]);
    expect(await buildNextProductCode("acorns")).toBe("A001");
  });

  it("uses the category's stored letter, not its title", async () => {
    seedCollection(CATEGORIES, [{ key: "samaltman", title: "SamAltman", letter: "Q" }]);
    expect(await buildNextProductCode("samaltman")).toBe("Q001");
  });

  it("returns the next number after the highest existing one", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A" }]);
    seedCollection(PRODUCTS, [
      buildProductDoc({ productId: "prod-1", productCode: "A001" }),
      buildProductDoc({ productId: "prod-2", productCode: "A007" }),
    ]);
    expect(await buildNextProductCode("acorns")).toBe("A008");
  });

  it("returns <LETTER>001 for a 2-3 letter prefix when no product uses it yet", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "AB" }]);
    expect(await buildNextProductCode("acorns")).toBe("AB001");
  });

  it("returns the next number for a 2-3 letter prefix, matching case-insensitively", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "AB" }]);
    seedCollection(PRODUCTS, [
      buildProductDoc({ productId: "prod-1", productCode: "AB001" }),
      buildProductDoc({ productId: "prod-2", productCode: "ab007" }),
    ]);
    expect(await buildNextProductCode("acorns")).toBe("AB008");
  });

  it("shares one running sequence between categories with the same letter", async () => {
    seedCollection(CATEGORIES, [
      { key: "acorns", title: "Acorns", letter: "A" },
      { key: "animals", title: "Animals", letter: "A" },
    ]);
    seedCollection(PRODUCTS, [buildProductDoc({ productId: "prod-1", productCode: "A003", productType: "acorns" })]);
    expect(await buildNextProductCode("animals")).toBe("A004");
  });

  it("ignores productCodes that don't match the letter pattern, other letters, or missing productCode", async () => {
    seedCollection(CATEGORIES, [
      { key: "acorns", title: "Acorns", letter: "A" },
      { key: "geodes", title: "Geodes", letter: "B" },
    ]);
    seedCollection(PRODUCTS, [
      buildProductDoc({ productId: "prod-1", productCode: "a-1" }),
      buildProductDoc({ productId: "prod-2", productCode: "B003" }),
      buildProductDoc({ productId: "prod-3", productCode: undefined }),
    ]);
    expect(await buildNextProductCode("acorns")).toBe("A001");
  });

  it("does not let a single-letter prefix match a longer prefix's codes", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A" }]);
    seedCollection(PRODUCTS, [buildProductDoc({ productId: "prod-1", productCode: "AB001" })]);
    expect(await buildNextProductCode("acorns")).toBe("A001");
  });

  it("matches the letter case-insensitively when scanning existing productCodes", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A" }]);
    seedCollection(PRODUCTS, [buildProductDoc({ productId: "prod-1", productCode: "a005" })]);
    expect(await buildNextProductCode("acorns")).toBe("A006");
  });

  it("grows past 3 digits naturally once the max reaches 999", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns", letter: "A" }]);
    seedCollection(PRODUCTS, [buildProductDoc({ productId: "prod-1", productCode: "A999" })]);
    expect(await buildNextProductCode("acorns")).toBe("A1000");
  });

  it("returns null for an unknown category", async () => {
    expect(await buildNextProductCode("nope")).toBeNull();
  });

  it("returns null when the category has no valid letter", async () => {
    seedCollection(CATEGORIES, [{ key: "acorns", title: "Acorns" }]);
    expect(await buildNextProductCode("acorns")).toBeNull();
  });
});

//---------- findProductCodeOwner ----------

describe("findProductCodeOwner", () => {
  it("finds the owning product case-insensitively and with surrounding whitespace trimmed", async () => {
    seedCollection(PRODUCTS, [buildProductDoc({ productId: "prod-1", productCode: "A001" })]);
    const owner = await findProductCodeOwner("  a001  ");
    expect(owner.productId).toBe("prod-1");
  });

  it("excludes the product identified by excludeProductId", async () => {
    seedCollection(PRODUCTS, [buildProductDoc({ productId: "prod-1", productCode: "A001" })]);
    const owner = await findProductCodeOwner("A001", "prod-1");
    expect(owner).toBeNull();
  });

  it("still finds a different product's matching productCode when excluding another id", async () => {
    seedCollection(PRODUCTS, [
      buildProductDoc({ productId: "prod-1", productCode: "A001" }),
      buildProductDoc({ productId: "prod-2", productCode: "A001" }),
    ]);
    const owner = await findProductCodeOwner("A001", "prod-2");
    expect(owner.productId).toBe("prod-1");
  });

  it("returns null for a blank productCode", async () => {
    seedCollection(PRODUCTS, [buildProductDoc({ productId: "prod-1", productCode: "A001" })]);
    expect(await findProductCodeOwner("")).toBeNull();
    expect(await findProductCodeOwner("   ")).toBeNull();
  });

  it("returns null when nothing matches", async () => {
    seedCollection(PRODUCTS, [buildProductDoc({ productId: "prod-1", productCode: "A001" })]);
    expect(await findProductCodeOwner("Z999")).toBeNull();
  });
});
