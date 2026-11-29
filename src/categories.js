import dbModel from "../models/db-model.js";

const CATEGORIES_COLLECTION = () => process.env.CATEGORIES_COLLECTION || "categories";

// A category is any title the admin chose plus a 1-3 letter admin-chosen prefix that prefixes
// auto-assigned product codes. Letters are NOT unique across categories — two categories may share
// one (and therefore share a running number sequence). `key` is the camelCase productType.
// The descriptions are the texts the products page used to hardcode; getCategories() copies them
// onto existing docs that have never had a description saved.
export const DEFAULT_CATEGORIES = [
  {
    key: "acorns",
    title: "Acorns",
    letter: "A",
    description: `The Acorn, from ancient times the acorn has represented strength, resilience, and endurance.

A symbol of new beginnings, growth and hope.

It is a talisman of good luck and renewal of life.

An acorn is a special gift of endless potential, prosperity, and a token of good fortune.`,
  },
  {
    key: "animals",
    title: "Animals", // "Funky Fun Animals"
    letter: "F",
    description: `These whimsical creatures are designed to bring joy to all who see them.

The animals are created with natural fleece, wool roving, wool locks and twists along with other embelishments.`,
  },
  {
    key: "geodes",
    title: "Geodes",
    letter: "G",
    description: `Revered by many as a connection with the earth's energy. Representing strength, hidden potential, and positive energy flow.

We create our geodes with both wet felting and dry needle felting. Our geodes emerge from multiple layers created by these two methods. Once the exterior is complete the interior beauty emerges by using crystals carefully placed and enhanced with complimentary gemstones, vintage beads and more.`,
  },
  {
    key: "wallPieces",
    title: "Wall Pieces",
    letter: "W",
    description: `For those who like to use their frames we have available 5 by 7 inch needle felted scenes. These are matted to 8 by 10 inches.

These one of a kind scenes are created using wool, sari silk, throwsters waste, and other assorted fibers.

We select antique and vintage frames to complete each piece making them truly on of a kind. Many of our antique frames have history, nicks, paint loss, etc adding integrity and interest to the work.

We are unable to ship some of these pieces due to size, fragility of aged glass, and delicate design. That will be noted in each item's description.`,
  },
  {
    key: "mountainTreasureBaskets",
    title: "Mountain Treasure Baskets",
    letter: "M",
    description: `Created in the South Toe Valley of the Black Mountains of North Carolina using wool and natural fibers, these baskets are a beautiful way to display your treasures.

I select colors representing what I have found on the forest floor, along the rivers, and in the meadows.

Rich greens from the Rhododendrons, pine trees and moss. Sprinkle in wildflowers of yellow, blue, and pink. Browns from the earth, tree bark and mushrooms. Shades of gray from the rocks. Sparkles of the rainbow from the Mica and gemstones.

In each basket you will find the treasure of written words, strung together invoking a message of beauty and inspiration.`,
  },
  { key: "gnomeHouses", title: "Gnome Houses", letter: "H" },
  {
    key: "other",
    title: "Other",
    letter: "O",
    description: `If you don't see what you are looking for, please contact us and we will see if we can create something special for you.`,
  },
];

//---------- key + letter building ----------

export const buildCategoryKey = (title) => {
  if (!title) return null;

  const cleaned = String(title).replace(/[^a-zA-Z0-9\s]/g, "");
  const rawWords = cleaned.trim().split(/\s+/);
  const words = [];
  for (let i = 0; i < rawWords.length; i++) {
    if (rawWords[i].length > 0) words.push(rawWords[i]);
  }
  if (!words.length) return null;

  let key = "";
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (i === 0) {
      key += word.toLowerCase();
    } else {
      key += word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    }
  }

  return key || null;
};

export const normalizeLetter = (letter) => {
  const upperLetter = String(letter ?? "").trim().toUpperCase();
  if (!/^[A-Z]{1,3}$/.test(upperLetter)) return null;

  return upperLetter;
};

const MAX_DESCRIPTION_LENGTH = 3000;

const findTitleError = (trimmedTitle) => {
  if (!trimmedTitle) return "Title is required";
  if (trimmedTitle.length > 60) return "Title must be 60 characters or fewer";

  return null;
};

const findDescriptionError = (description) => {
  if (typeof description !== "string") return "Description must be text";
  if (description.trim().length > MAX_DESCRIPTION_LENGTH) return `Description must be ${MAX_DESCRIPTION_LENGTH} characters or fewer`;

  return null;
};

//---------- read ----------

// Docs missing sortOrder (pre-existing data) sort after every doc that has one, keeping
// their relative order — a stable sort with a MAX_SAFE_INTEGER fallback achieves that.
const sortCategoriesByOrder = (categories) => {
  return [...categories].sort((a, b) => (a.sortOrder ?? Number.MAX_SAFE_INTEGER) - (b.sortOrder ?? Number.MAX_SAFE_INTEGER));
};

export const getCategories = async () => {
  try {
    const dataModel = new dbModel("", CATEGORIES_COLLECTION());
    const existing = await dataModel.getAll();
    if (!existing) return null;
    if (existing.length > 0) {
      await backfillDefaultDescriptions(existing);
      return sortCategoriesByOrder(existing);
    }

    for (let i = 0; i < DEFAULT_CATEGORIES.length; i++) {
      const seedParams = { ...DEFAULT_CATEGORIES[i], sortOrder: i, dateCreated: new Date().toISOString() };
      const seedModel = new dbModel(seedParams, CATEGORIES_COLLECTION());
      await seedModel.storeAny();
    }

    const seededModel = new dbModel("", CATEGORIES_COLLECTION());
    const seeded = await seededModel.getAll();
    return seeded ? sortCategoriesByOrder(seeded) : null;
  } catch (error) {
    console.error("getCategories error:", error);
    return null;
  }
};

// Only a missing field is backfilled — an admin-cleared description is stored as "" and stays empty.
// A failed write is logged and skipped so it never blocks reading the categories.
const backfillDefaultDescriptions = async (categories) => {
  for (let i = 0; i < categories.length; i++) {
    if (categories[i].description !== undefined) continue;

    const defaultDescription = findDefaultDescription(categories[i].key);
    if (!defaultDescription) continue;

    const storeData = await storeDefaultDescription(categories[i].key, defaultDescription);
    if (!storeData.success) continue;

    categories[i].description = defaultDescription;
  }
};

const storeDefaultDescription = async (key, description) => {
  try {
    const backfillParams = { keyToLookup: "key", itemValue: key, updateObj: { description } };
    const backfillModel = new dbModel(backfillParams, CATEGORIES_COLLECTION());
    const backfillData = await backfillModel.updateObjItem();
    if (!backfillData?.matchedCount) return { success: false, message: `No category matched key ${key}` };

    return { success: true, message: `Default description stored for ${key}` };
  } catch (error) {
    console.error("storeDefaultDescription error for key", key, error);
    return { success: false, message: "Failed to store default description" };
  }
};

const findDefaultDescription = (key) => {
  for (let i = 0; i < DEFAULT_CATEGORIES.length; i++) {
    if (DEFAULT_CATEGORIES[i].key === key) return DEFAULT_CATEGORIES[i].description || null;
  }

  return null;
};

export const buildCategoryList = async () => {
  try {
    const categories = await getCategories();
    if (!categories) return null;

    const productModel = new dbModel("", process.env.PRODUCTS_COLLECTION);
    let products = await productModel.getAll();
    if (!products) products = [];

    const countsByType = {};
    const countsBySubType = {};
    for (let i = 0; i < products.length; i++) {
      const productType = products[i].productType;
      countsByType[productType] = (countsByType[productType] || 0) + 1;
      if (!products[i].productSubType) continue;
      const subTypeKey = productType + "/" + products[i].productSubType;
      countsBySubType[subTypeKey] = (countsBySubType[subTypeKey] || 0) + 1;
    }

    const list = [];
    for (let i = 0; i < categories.length; i++) {
      const category = categories[i];
      const productCount = countsByType[category.key] || 0;
      const subcategories = [];
      const savedSubcategories = category.subcategories || [];
      for (let j = 0; j < savedSubcategories.length; j++) {
        const subcategoryCount = countsBySubType[category.key + "/" + savedSubcategories[j].key] || 0;
        subcategories.push({ ...savedSubcategories[j], productCount: subcategoryCount });
      }
      const description = category.description || "";
      const defaultProductDescription = category.defaultProductDescription || "";
      list.push({ key: category.key, title: category.title, letter: category.letter, description, defaultProductDescription, productCount, subcategories });
    }

    return list;
  } catch (error) {
    console.error("buildCategoryList error:", error);
    return null;
  }
};

export const findCategory = async (productType) => {
  try {
    if (!productType) return null;

    const categories = await getCategories();
    if (!categories) return null;

    for (let i = 0; i < categories.length; i++) {
      if (categories[i].key === productType) return categories[i];
    }

    return null;
  } catch (error) {
    console.error("findCategory error:", error);
    return null;
  }
};

//---------- write ----------

export const addCategory = async (inputParams) => {
  try {
    const { title, letter } = inputParams || {};

    const trimmedTitle = String(title ?? "").trim();
    const titleError = findTitleError(trimmedTitle);
    if (titleError) return { success: false, message: titleError };

    const key = buildCategoryKey(trimmedTitle);
    if (!key) return { success: false, message: "Title must contain at least one letter or number" };
    if (key === "all") return { success: false, message: 'Category name "all" is reserved' };

    const upperLetter = normalizeLetter(letter);
    if (!upperLetter) return { success: false, message: "Letter must be 1-3 letters A-Z" };

    const categories = await getCategories();
    if (!categories) return { success: false, message: "Failed to load categories" };

    for (let i = 0; i < categories.length; i++) {
      if (categories[i].key === key) return { success: false, message: "Category already exists" };
    }

    // Legacy docs seeded before sortOrder existed have none; getCategories() already sorts them
    // to the end, so backfilling sortOrder = index there preserves their current order and stops
    // the new category (computed below) from jumping ahead of them.
    for (let i = 0; i < categories.length; i++) {
      if (typeof categories[i].sortOrder === "number") continue;

      const backfillParams = { keyToLookup: "key", itemValue: categories[i].key, updateObj: { sortOrder: i } };
      const backfillModel = new dbModel(backfillParams, CATEGORIES_COLLECTION());
      const backfillData = await backfillModel.updateObjItem();
      if (!backfillData?.matchedCount) return { success: false, message: "Failed to backfill category order" }; // key vanished since the snapshot — updateOne resolves truthy even on no match

      categories[i].sortOrder = i;
    }

    let maxSortOrder = -1;
    for (let i = 0; i < categories.length; i++) {
      if (categories[i].sortOrder > maxSortOrder) maxSortOrder = categories[i].sortOrder;
    }
    const nextSortOrder = maxSortOrder + 1;

    const newCategory = { key, title: trimmedTitle, letter: upperLetter, sortOrder: nextSortOrder, dateCreated: new Date().toISOString() };
    const storeModel = new dbModel(newCategory, CATEGORIES_COLLECTION());
    const storeData = await storeModel.storeAny();
    if (!storeData) return { success: false, message: "Failed to store category" };

    return { success: true, message: "Category added successfully", category: newCategory };
  } catch (error) {
    console.error("addCategory error:", error);
    return { success: false, message: "Failed to add category" };
  }
};

// Renames a category's display title only. The key (what products store as productType)
// never changes, so existing products keep pointing at the same category.
export const updateCategoryTitle = async (inputParams) => {
  try {
    const { key, title } = inputParams || {};
    if (!key) return { success: false, message: "No category key provided" };

    const trimmedTitle = String(title ?? "").trim();
    const titleError = findTitleError(trimmedTitle);
    if (titleError) return { success: false, message: titleError };

    const lookupParams = { keyToLookup: "key", itemValue: key };
    const checkModel = new dbModel(lookupParams, CATEGORIES_COLLECTION());
    const category = await checkModel.getUniqueItem();
    if (!category) return { success: false, message: "Category not found" };

    if (category.title === trimmedTitle) return { success: true, message: "Title unchanged", title: trimmedTitle };

    const updateParams = { ...lookupParams, updateObj: { title: trimmedTitle } };
    const updateModel = new dbModel(updateParams, CATEGORIES_COLLECTION());
    const updateData = await updateModel.updateObjItem();
    if (!updateData) return { success: false, message: "Failed to update category title" };

    return { success: true, message: `Category renamed to "${trimmedTitle}"`, title: trimmedTitle };
  } catch (error) {
    console.error("updateCategoryTitle error:", error);
    return { success: false, message: "Failed to update category title" };
  }
};

// Sets the text shown under the category heading on the products page. An empty
// description is allowed and clears it.
export const updateCategoryDescription = async (inputParams) => {
  try {
    const { key, description } = inputParams || {};
    if (!key) return { success: false, message: "No category key provided" };

    const descriptionError = findDescriptionError(description);
    if (descriptionError) return { success: false, message: descriptionError };
    const trimmedDescription = description.trim();

    const lookupParams = { keyToLookup: "key", itemValue: key };
    const checkModel = new dbModel(lookupParams, CATEGORIES_COLLECTION());
    const category = await checkModel.getUniqueItem();
    if (!category) return { success: false, message: "Category not found" };

    if ((category.description || "") === trimmedDescription) {
      return { success: true, message: "Description unchanged", description: trimmedDescription };
    }

    const updateParams = { ...lookupParams, updateObj: { description: trimmedDescription } };
    const updateModel = new dbModel(updateParams, CATEGORIES_COLLECTION());
    const updateData = await updateModel.updateObjItem();
    if (!updateData?.matchedCount) return { success: false, message: "Failed to update category description" }; // deleted since the lookup — updateOne resolves truthy even on no match

    return { success: true, message: `Description saved for "${category.title}"`, description: trimmedDescription };
  } catch (error) {
    console.error("updateCategoryDescription error:", error);
    return { success: false, message: "Failed to update category description" };
  }
};

// Persists a new display order for all categories. orderedKeys must be a permutation of every
// existing category key — each key's index in the array becomes its sortOrder.
export const updateCategoryOrder = async (orderedKeys) => {
  try {
    if (!Array.isArray(orderedKeys) || orderedKeys.length === 0) {
      return { success: false, message: "orderedKeys must be a non-empty array" };
    }
    for (let i = 0; i < orderedKeys.length; i++) {
      if (typeof orderedKeys[i] !== "string") return { success: false, message: "orderedKeys must contain only strings" };
    }

    const categories = await getCategories();
    if (!categories) return { success: false, message: "Failed to load categories" };
    if (orderedKeys.length !== categories.length) return { success: false, message: "orderedKeys must match existing categories" };

    const seenKeys = Object.create(null);
    for (let i = 0; i < orderedKeys.length; i++) {
      if (seenKeys[orderedKeys[i]]) return { success: false, message: "orderedKeys must not contain duplicate keys" };
      seenKeys[orderedKeys[i]] = true;

      let found = false;
      for (let j = 0; j < categories.length; j++) {
        if (categories[j].key === orderedKeys[i]) {
          found = true;
          break;
        }
      }
      if (!found) return { success: false, message: "orderedKeys must match existing categories" };
    }

    for (let index = 0; index < orderedKeys.length; index++) {
      const updateParams = { keyToLookup: "key", itemValue: orderedKeys[index], updateObj: { sortOrder: index } };
      const updateModel = new dbModel(updateParams, CATEGORIES_COLLECTION());
      const updateData = await updateModel.updateObjItem();
      if (!updateData?.matchedCount) return { success: false, message: "Failed to update category order" }; // key vanished since the snapshot — updateOne resolves truthy even on no match
    }

    return { success: true, message: "Category order updated" };
  } catch (error) {
    console.error("updateCategoryOrder error:", error);
    return { success: false, message: "Failed to update category order" };
  }
};

// Changes a category's letter. With `renumber`, every product in that category whose product code
// is <OLD><digits> becomes <NEW><digits> (number kept); custom product codes are left alone, and so
// are products in a subcategory whose own letter is <OLD> (those codes follow the subcategory).
export const updateCategoryLetter = async (inputParams) => {
  try {
    const { key, letter, renumber } = inputParams || {};
    if (!key) return { success: false, message: "No category key provided" };

    const newLetter = normalizeLetter(letter);
    if (!newLetter) return { success: false, message: "Letter must be 1-3 letters A-Z" };

    const lookupParams = { keyToLookup: "key", itemValue: key };
    const checkModel = new dbModel(lookupParams, CATEGORIES_COLLECTION());
    const category = await checkModel.getUniqueItem();
    if (!category) return { success: false, message: "Category not found" };

    const oldLetter = normalizeLetter(category.letter);
    if (oldLetter === newLetter) return { success: true, message: "Letter unchanged", letter: newLetter, renamedCount: 0 };

    // Rename product codes BEFORE persisting the new letter: a failed rename leaves the category
    // on the old letter, so retrying the same change resumes instead of hitting "Letter unchanged".
    let renamedCount = 0;
    if (renumber) {
      const skippedSubTypes = findSubcategoryKeysWithLetter(category, oldLetter);
      renamedCount = await renameCategoryProductCodes(key, oldLetter, newLetter, null, skippedSubTypes);
      if (renamedCount === null) {
        return { success: false, message: "Failed to rename product codes; letter not changed" };
      }
    }

    const updateParams = { ...lookupParams, updateObj: { letter: newLetter } };
    const updateModel = new dbModel(updateParams, CATEGORIES_COLLECTION());
    const updateData = await updateModel.updateObjItem();
    if (!updateData) {
      if (renamedCount > 0) {
        return { success: false, message: `${renamedCount} product code${renamedCount === 1 ? "" : "s"} renamed, but failed to update category letter` };
      }
      return { success: false, message: "Failed to update category letter" };
    }

    if (!renumber) return { success: true, message: `Letter changed to ${newLetter}`, letter: newLetter, renamedCount: 0 };

    const message = `Letter changed to ${newLetter}; ${renamedCount} product code${renamedCount === 1 ? "" : "s"} renamed`;
    return { success: true, message, letter: newLetter, renamedCount };
  } catch (error) {
    console.error("updateCategoryLetter error:", error);
    return { success: false, message: "Failed to update category letter" };
  }
};

const findSubcategoryKeysWithLetter = (category, letter) => {
  const keys = new Set();
  const subcategories = category.subcategories || [];
  for (let i = 0; i < subcategories.length; i++) {
    if (normalizeLetter(subcategories[i].letter) === letter) keys.add(subcategories[i].key);
  }

  return keys;
};

// With productSubType, only that subcategory's products are renamed (a subcategory letter change);
// products in any skippedSubTypes subcategory are never renamed
const renameCategoryProductCodes = async (productType, oldLetter, newLetter, productSubType, skippedSubTypes) => {
  try {
    if (!oldLetter) return 0;

    const productModel = new dbModel("", process.env.PRODUCTS_COLLECTION);
    const products = await productModel.getAll();
    if (!products) return null;

    const existingProductCodes = new Set();
    for (let i = 0; i < products.length; i++) {
      if (typeof products[i].productCode !== "string") continue;
      existingProductCodes.add(products[i].productCode.toUpperCase());
    }

    const pattern = new RegExp(`^${oldLetter}(\\d+)$`, "i");
    let renamedCount = 0;
    for (let i = 0; i < products.length; i++) {
      const product = products[i];
      if (product.productType !== productType) continue;
      if (productSubType && product.productSubType !== productSubType) continue;
      if (skippedSubTypes && skippedSubTypes.has(product.productSubType)) continue;
      if (typeof product.productCode !== "string") continue;
      const match = product.productCode.match(pattern);
      if (!match) continue;

      let nextNumber = parseInt(match[1], 10);
      let nextProductCode = newLetter + match[1];
      while (existingProductCodes.has(nextProductCode.toUpperCase()) && nextProductCode.toUpperCase() !== product.productCode.toUpperCase()) {
        nextNumber++;
        nextProductCode = newLetter + String(nextNumber).padStart(3, "0");
      }
      existingProductCodes.add(nextProductCode.toUpperCase());

      const renameParams = {
        keyToLookup: "productId",
        itemValue: product.productId,
        updateObj: { productCode: nextProductCode },
      };
      const renameModel = new dbModel(renameParams, process.env.PRODUCTS_COLLECTION);
      const renameData = await renameModel.updateObjItem();
      if (!renameData?.matchedCount) continue; // product vanished mid-loop — nothing renamed, don't count it
      renamedCount++;
    }

    return renamedCount;
  } catch (error) {
    console.error("renameCategoryProductCodes error:", error);
    return null;
  }
};

export const deleteCategory = async (key) => {
  try {
    if (!key) return { success: false, message: "No category key provided" };

    const params = { keyToLookup: "key", itemValue: key };
    const checkModel = new dbModel(params, CATEGORIES_COLLECTION());
    const checkData = await checkModel.getUniqueItem();
    if (!checkData) return { success: false, message: "Category not found" };

    const deleteModel = new dbModel(params, CATEGORIES_COLLECTION());
    const deleteData = await deleteModel.deleteItem();
    if (!deleteData) return { success: false, message: "Failed to delete category" };

    return { success: true, message: "Category deleted successfully" };
  } catch (error) {
    console.error("deleteCategory error:", error);
    return { success: false, message: "Failed to delete category" };
  }
};

//---------- subcategories ----------

// Subcategories live on their parent category doc as an ordered array of { key, title, letter?, defaultProductDescription? };
// array position is display order. A product points at one through productSubType (the key). A
// subcategory with a letter gives its products that product-code prefix instead of the category's;
// without one they use the category's. Deleting a subcategory leaves its products untouched.

export const addSubcategory = async (inputParams) => {
  try {
    const { categoryKey, title, letter } = inputParams || {};
    if (!categoryKey) return { success: false, message: "No category key provided" };

    // Letter is optional: blank means the subcategory's products use the category's prefix
    const hasLetter = String(letter ?? "").trim() !== "";
    const upperLetter = normalizeLetter(letter);
    if (hasLetter && !upperLetter) return { success: false, message: "Letter must be 1-3 letters A-Z" };

    const trimmedTitle = String(title ?? "").trim();
    const titleError = findTitleError(trimmedTitle);
    if (titleError) return { success: false, message: titleError };

    const key = buildCategoryKey(trimmedTitle);
    if (!key) return { success: false, message: "Title must contain at least one letter or number" };
    if (key === "all") return { success: false, message: 'Subcategory name "all" is reserved' };

    const subcategories = await getSubcategories(categoryKey);
    if (!subcategories) return { success: false, message: "Category not found" };
    if (findSubcategoryIndex(subcategories, key) !== -1) return { success: false, message: "Subcategory already exists" };

    const newSubcategory = upperLetter ? { key, title: trimmedTitle, letter: upperLetter } : { key, title: trimmedTitle };
    const pushModel = new dbModel(buildSubcategoryParams(categoryKey, { entryObj: newSubcategory }), CATEGORIES_COLLECTION());
    const updateData = await pushModel.pushArrayEntry();
    if (!updateData?.matchedCount) return { success: false, message: "Subcategory already exists" };

    return { success: true, message: "Subcategory added successfully", subcategory: newSubcategory };
  } catch (error) {
    console.error("addSubcategory error:", error);
    return { success: false, message: "Failed to add subcategory" };
  }
};

export const updateSubcategoryTitle = async (inputParams) => {
  try {
    const { categoryKey, subcategoryKey, title } = inputParams || {};
    if (!categoryKey || !subcategoryKey) return { success: false, message: "No subcategory key provided" };

    const trimmedTitle = String(title ?? "").trim();
    const titleError = findTitleError(trimmedTitle);
    if (titleError) return { success: false, message: titleError };

    const subcategories = await getSubcategories(categoryKey);
    if (!subcategories) return { success: false, message: "Category not found" };

    const index = findSubcategoryIndex(subcategories, subcategoryKey);
    if (index === -1) return { success: false, message: "Subcategory not found" };
    if (subcategories[index].title === trimmedTitle) return { success: true, message: "Title unchanged", title: trimmedTitle };

    const saveData = await updateSubcategoryFields(categoryKey, subcategoryKey, { title: trimmedTitle });
    if (!saveData.success) return saveData;

    return { success: true, message: `Subcategory renamed to "${trimmedTitle}"`, title: trimmedTitle };
  } catch (error) {
    console.error("updateSubcategoryTitle error:", error);
    return { success: false, message: "Failed to update subcategory title" };
  }
};

// Sets or clears (blank letter) a subcategory's own prefix. With `renumber`, that subcategory's
// products whose code is <OLD PREFIX><digits> become <NEW PREFIX><digits>, where no letter means
// the category's prefix. Renames before saving the letter, same as updateCategoryLetter.
export const updateSubcategoryLetter = async (inputParams) => {
  try {
    const { categoryKey, subcategoryKey, letter, renumber } = inputParams || {};
    if (!categoryKey || !subcategoryKey) return { success: false, message: "No subcategory key provided" };

    const hasLetter = String(letter ?? "").trim() !== "";
    const newLetter = normalizeLetter(letter);
    if (hasLetter && !newLetter) return { success: false, message: "Letter must be 1-3 letters A-Z" };

    const category = await findCategory(categoryKey);
    if (!category) return { success: false, message: "Category not found" };

    const subcategories = [...(category.subcategories || [])];
    const index = findSubcategoryIndex(subcategories, subcategoryKey);
    if (index === -1) return { success: false, message: "Subcategory not found" };

    const oldLetter = normalizeLetter(subcategories[index].letter);
    if (oldLetter === newLetter) return { success: true, message: "Letter unchanged", letter: newLetter || "", renamedCount: 0 };

    const categoryLetter = normalizeLetter(category.letter);
    const oldPrefix = oldLetter || categoryLetter;
    const newPrefix = newLetter || categoryLetter;

    let renamedCount = 0;
    if (renumber && newPrefix && oldPrefix !== newPrefix) {
      renamedCount = await renameCategoryProductCodes(categoryKey, oldPrefix, newPrefix, subcategoryKey);
      if (renamedCount === null) return { success: false, message: "Failed to rename product codes; letter not changed" };
    }

    const saveData = newLetter
      ? await updateSubcategoryFields(categoryKey, subcategoryKey, { letter: newLetter })
      : await updateSubcategoryFields(categoryKey, subcategoryKey, {}, ["letter"]);
    if (!saveData.success) {
      if (renamedCount > 0) {
        return { success: false, message: `${renamedCount} product code${renamedCount === 1 ? "" : "s"} renamed, but failed to update subcategory letter` };
      }
      return saveData;
    }

    const letterMessage = newLetter ? `Letter changed to ${newLetter}` : `Letter cleared; products now use the category prefix ${categoryLetter || ""}`.trim();
    if (!renumber) return { success: true, message: letterMessage, letter: newLetter || "", renamedCount: 0 };

    const message = `${letterMessage}; ${renamedCount} product code${renamedCount === 1 ? "" : "s"} renamed`;
    return { success: true, message, letter: newLetter || "", renamedCount };
  } catch (error) {
    console.error("updateSubcategoryLetter error:", error);
    return { success: false, message: "Failed to update subcategory letter" };
  }
};

export const moveSubcategory = async (inputParams) => {
  try {
    const { categoryKey, subcategoryKey, direction } = inputParams || {};
    if (!categoryKey || !subcategoryKey) return { success: false, message: "No subcategory key provided" };
    if (direction !== "up" && direction !== "down") return { success: false, message: "Direction must be up or down" };

    const subcategories = await getSubcategories(categoryKey);
    if (!subcategories) return { success: false, message: "Category not found" };

    const index = findSubcategoryIndex(subcategories, subcategoryKey);
    if (index === -1) return { success: false, message: "Subcategory not found" };

    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= subcategories.length) return { success: false, message: "Subcategory cannot move further" };

    const swapParams = { firstIndex: index, firstValue: subcategoryKey, secondIndex: targetIndex, secondValue: subcategories[targetIndex].key };
    const swapModel = new dbModel(buildSubcategoryParams(categoryKey, swapParams), CATEGORIES_COLLECTION());
    const updateData = await swapModel.swapArrayEntries();
    if (!updateData?.matchedCount) return { success: false, message: "Subcategories changed while moving; reload and try again" };

    return { success: true, message: "Subcategory order updated" };
  } catch (error) {
    console.error("moveSubcategory error:", error);
    return { success: false, message: "Failed to move subcategory" };
  }
};

export const deleteSubcategory = async (inputParams) => {
  try {
    const { categoryKey, subcategoryKey } = inputParams || {};
    if (!categoryKey || !subcategoryKey) return { success: false, message: "No subcategory key provided" };

    const pullModel = new dbModel(buildSubcategoryParams(categoryKey, { entryValue: subcategoryKey }), CATEGORIES_COLLECTION());
    const updateData = await pullModel.pullArrayEntry();
    if (!updateData?.matchedCount) return { success: false, message: "Category not found" };
    if (!updateData.modifiedCount) return { success: false, message: "Subcategory not found" };

    return { success: true, message: "Subcategory deleted successfully" };
  } catch (error) {
    console.error("deleteSubcategory error:", error);
    return { success: false, message: "Failed to delete subcategory" };
  }
};

//---------- default product descriptions ----------

// Optional text that pre-fills the Description box of a new product. A category with subcategories
// keeps one per subcategory; a category without any keeps one on the category doc. Empty text clears it.
export const updateDefaultProductDescription = async (inputParams) => {
  try {
    const { categoryKey, subcategoryKey, defaultProductDescription } = inputParams || {};
    if (!categoryKey) return { success: false, message: "No category key provided" };

    const descriptionError = findDescriptionError(defaultProductDescription);
    if (descriptionError) return { success: false, message: descriptionError };
    const trimmedDescription = defaultProductDescription.trim();

    const lookupParams = { keyToLookup: "key", itemValue: categoryKey };
    const checkModel = new dbModel(lookupParams, CATEGORIES_COLLECTION());
    const category = await checkModel.getUniqueItem();
    if (!category) return { success: false, message: "Category not found" };

    const subcategories = category.subcategories || [];
    if (subcategoryKey) return await saveSubcategoryDefaultDescription(categoryKey, subcategories, subcategoryKey, trimmedDescription);
    if (subcategories.length) return { success: false, message: "This category has subcategories; set the default on a subcategory" };

    return await saveCategoryDefaultDescription(category, trimmedDescription);
  } catch (error) {
    console.error("updateDefaultProductDescription error:", error);
    return { success: false, message: "Failed to save default product description" };
  }
};

const saveSubcategoryDefaultDescription = async (categoryKey, subcategories, subcategoryKey, description) => {
  const index = findSubcategoryIndex(subcategories, subcategoryKey);
  if (index === -1) return { success: false, message: "Subcategory not found" };

  const saveData = await updateSubcategoryFields(categoryKey, subcategoryKey, { defaultProductDescription: description });
  if (!saveData.success) return saveData;

  return buildDefaultDescriptionResult(subcategories[index].title, description);
};

const saveCategoryDefaultDescription = async (category, description) => {
  const updateParams = { keyToLookup: "key", itemValue: category.key, updateObj: { defaultProductDescription: description } };
  const updateModel = new dbModel(updateParams, CATEGORIES_COLLECTION());
  const updateData = await updateModel.updateObjItem();
  if (!updateData?.matchedCount) return { success: false, message: "Failed to save default product description" };

  return buildDefaultDescriptionResult(category.title, description);
};

const buildDefaultDescriptionResult = (title, description) => {
  const action = description ? "saved" : "cleared";
  return { success: true, message: `Default product description ${action} for "${title}"`, defaultProductDescription: description };
};

const getSubcategories = async (categoryKey) => {
  const lookupParams = { keyToLookup: "key", itemValue: categoryKey };
  const checkModel = new dbModel(lookupParams, CATEGORIES_COLLECTION());
  const category = await checkModel.getUniqueItem();
  if (!category) return null;

  return [...(category.subcategories || [])];
};

const findSubcategoryIndex = (subcategories, key) => {
  for (let i = 0; i < subcategories.length; i++) {
    if (subcategories[i].key === key) return i;
  }

  return -1;
};

// Writes only the named fields of one subcategory; matchedCount is 0 when it was deleted meanwhile
const updateSubcategoryFields = async (categoryKey, subcategoryKey, setObj, unsetFields = []) => {
  const entryParams = { entryValue: subcategoryKey, setObj, unsetFields };
  const updateModel = new dbModel(buildSubcategoryParams(categoryKey, entryParams), CATEGORIES_COLLECTION());
  const updateData = await updateModel.updateArrayEntry();
  if (!updateData?.matchedCount) return { success: false, message: "Subcategory not found" };

  return { success: true, message: "Subcategory saved" };
};

const buildSubcategoryParams = (categoryKey, entryParams) => {
  return { keyToLookup: "key", itemValue: categoryKey, arrayField: "subcategories", entryKey: "key", ...entryParams };
};

//---------- product code generation ----------

export const buildNextProductCode = async (productType, productSubType) => {
  try {
    const category = await findCategory(productType);
    if (!category) return null;

    const productModel = new dbModel("", process.env.PRODUCTS_COLLECTION);
    const products = await productModel.getAll();
    if (!products) return null;

    return buildNextProductCodeFromProducts(productType, [category], products, productSubType);
  } catch (error) {
    console.error("buildNextProductCode error:", error);
    return null;
  }
};

export const buildNextProductCodeFromProducts = (productType, categories, products, productSubType) => {
  const category = findCategoryInList(productType, categories);
  if (!category) return null;

  const prefix = findCodePrefix(category, productSubType);
  if (!prefix) return null;

  const pattern = new RegExp(`^${prefix}(\\d+)$`, "i");
  let maxNumber = 0;
  for (let i = 0; i < products.length; i++) {
    const productCode = products[i].productCode;
    if (typeof productCode !== "string") continue;
    const match = productCode.match(pattern);
    if (!match) continue;
    const numeric = parseInt(match[1], 10);
    if (numeric > maxNumber) maxNumber = numeric;
  }

  const nextNumber = maxNumber + 1;
  return prefix + String(nextNumber).padStart(3, "0");
};

// A lettered subcategory's prefix wins; no subcategory, an unlettered one, or a deleted one falls back to the category's
const findCodePrefix = (category, productSubType) => {
  const subcategories = category.subcategories || [];
  const index = productSubType ? findSubcategoryIndex(subcategories, productSubType) : -1;
  const subcategoryLetter = index === -1 ? null : normalizeLetter(subcategories[index].letter);

  return subcategoryLetter || normalizeLetter(category.letter);
};

const findCategoryInList = (productType, categories) => {
  if (!productType || !Array.isArray(categories)) return null;

  for (let index = 0; index < categories.length; index++) {
    if (categories[index].key === productType) return categories[index];
  }

  return null;
};

export const findProductCodeOwner = async (productCode, excludeProductId) => {
  try {
    const trimmedProductCode = String(productCode ?? "").trim();
    if (!trimmedProductCode) return null;

    const productModel = new dbModel("", process.env.PRODUCTS_COLLECTION);
    const products = await productModel.getAll();
    if (!products) return null;

    const upperProductCode = trimmedProductCode.toUpperCase();
    for (let i = 0; i < products.length; i++) {
      const product = products[i];
      if (product.productId === excludeProductId) continue;
      const productProductCode = String(product.productCode ?? "").trim().toUpperCase();
      if (productProductCode !== upperProductCode) continue;
      return product;
    }

    return null;
  } catch (error) {
    console.error("findProductCodeOwner error:", error);
    return null;
  }
};
