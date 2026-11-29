//import mongo
import { dbGet } from "../middleware/db-config.js";
// import { ObjectId } from "mongodb";
import { sanitizeMongoValue } from "../src/sanitize.js";

class dbModel {
  constructor(dataObject, collection) {
    this.dataObject = dataObject;
    this.collection = collection;
  }

  //STORE STUFF

  async storeAny() {
    // await db.dbConnect();
    const storeData = await dbGet().collection(this.collection).insertOne(this.dataObject);
    return storeData;
  }

  async updateObjItem() {
    const { keyToLookup, itemValue, updateObj } = this.dataObject;
    const safeValue = sanitizeMongoValue(itemValue);
    // Strip any $-prefixed keys from the update object
    const safeUpdateObj = {};
    for (const key of Object.keys(updateObj)) {
      if (!key.startsWith("$")) safeUpdateObj[key] = updateObj[key];
    }
    const updateData = await dbGet().collection(this.collection).updateOne({ [keyToLookup]: safeValue }, { $set: { ...safeUpdateObj } }); //prettier-ignore
    return updateData;
  }

  async updateItemWhereNot() {
    const { keyToLookup, itemValue, guardObj, updateObj } = this.dataObject;
    const safeValue = sanitizeMongoValue(itemValue);
    // Atomic check-and-set: only matches when every guard field differs from its guard value
    const filterObj = { [keyToLookup]: safeValue };
    for (const key of Object.keys(guardObj)) {
      if (!key.startsWith("$")) filterObj[key] = { $ne: sanitizeMongoValue(guardObj[key]) };
    }
    // Strip any $-prefixed keys from the update object
    const safeUpdateObj = {};
    for (const key of Object.keys(updateObj)) {
      if (!key.startsWith("$")) safeUpdateObj[key] = updateObj[key];
    }
    const updateData = await dbGet().collection(this.collection).updateOne(filterObj, { $set: { ...safeUpdateObj } }); //prettier-ignore
    return updateData;
  }

  //ARRAY ENTRY STUFF
  // Each method changes one entry of an array of objects inside one doc (e.g. a category's
  // subcategories) in a single atomic write, so concurrent edits to other entries survive.

  async pushArrayEntry() {
    const { keyToLookup, itemValue, arrayField, entryKey, entryObj } = this.dataObject;
    const safeEntryValue = sanitizeMongoValue(entryObj[entryKey]);
    // Matches only while no entry with the same key exists, so two concurrent adds can't duplicate it
    const filterObj = { [keyToLookup]: sanitizeMongoValue(itemValue), [`${arrayField}.${entryKey}`]: { $ne: safeEntryValue } };
    const updateData = await dbGet().collection(this.collection).updateOne(filterObj, { $push: { [arrayField]: entryObj } }); //prettier-ignore
    return updateData;
  }

  async updateArrayEntry() {
    const { keyToLookup, itemValue, arrayField, entryKey, entryValue, setObj, unsetFields } = this.dataObject;
    const filterObj = { [keyToLookup]: sanitizeMongoValue(itemValue), [`${arrayField}.${entryKey}`]: sanitizeMongoValue(entryValue) };
    const updateObj = buildArrayEntryUpdate(arrayField, setObj, unsetFields);
    const updateData = await dbGet().collection(this.collection).updateOne(filterObj, updateObj);
    return updateData;
  }

  async pullArrayEntry() {
    const { keyToLookup, itemValue, arrayField, entryKey, entryValue } = this.dataObject;
    const filterObj = { [keyToLookup]: sanitizeMongoValue(itemValue) };
    const updateObj = { $pull: { [arrayField]: { [entryKey]: sanitizeMongoValue(entryValue) } } };
    const updateData = await dbGet().collection(this.collection).updateOne(filterObj, updateObj);
    return updateData;
  }

  // Swaps two entries in place. The filter only matches while both entries still sit at the given
  // positions, and the pipeline swaps the stored entries, so neither entry's other fields go stale.
  async swapArrayEntries() {
    const { keyToLookup, itemValue, arrayField, entryKey, firstIndex, firstValue, secondIndex, secondValue } = this.dataObject;
    const filterObj = {
      [keyToLookup]: sanitizeMongoValue(itemValue),
      [`${arrayField}.${firstIndex}.${entryKey}`]: sanitizeMongoValue(firstValue),
      [`${arrayField}.${secondIndex}.${entryKey}`]: sanitizeMongoValue(secondValue),
    };
    const swappedIndex = { $switch: { branches: [{ case: { $eq: ["$$i", firstIndex] }, then: secondIndex }, { case: { $eq: ["$$i", secondIndex] }, then: firstIndex }], default: "$$i" } }; //prettier-ignore
    const swappedArray = { $map: { input: { $range: [0, { $size: `$${arrayField}` }] }, as: "i", in: { $arrayElemAt: [`$${arrayField}`, swappedIndex] } } }; //prettier-ignore
    const updateData = await dbGet().collection(this.collection).updateOne(filterObj, [{ $set: { [arrayField]: swappedArray } }]); //prettier-ignore
    return updateData;
  }

  //---------------

  async matchMultiItems() {
    const { keyToLookup1, keyToLookup2, keyToLookup3, itemValue1, itemValue2, itemValue3 } = this.dataObject;
    const safe1 = sanitizeMongoValue(itemValue1);
    const safe2 = sanitizeMongoValue(itemValue2);
    const safe3 = sanitizeMongoValue(itemValue3);
    const matchData = await dbGet().collection(this.collection).findOne({ [keyToLookup1]: safe1, [keyToLookup2]: safe2, [keyToLookup3]: safe3 }); //prettier-ignore
    return matchData;
  }

  //----------------

  async getAll() {
    const arrayData = await dbGet().collection(this.collection).find().toArray();
    return arrayData;
  }

  async getUniqueItem() {
    const { keyToLookup, itemValue } = this.dataObject;
    const safeValue = sanitizeMongoValue(itemValue);
    const dataArray = await dbGet().collection(this.collection).findOne({ [keyToLookup]: safeValue }); //prettier-ignore
    return dataArray;
  }

  async getMaxId() {
    const keyToLookup = this.dataObject.keyToLookup;
    if (typeof keyToLookup !== "string") return null;
    const dataObj = await dbGet().collection(this.collection).find().sort({ [keyToLookup]: -1 }).limit(1).toArray(); //prettier-ignore

    if (!dataObj || !dataObj[0]) return null;

    return +dataObj[0][keyToLookup];
  }

  //--------------

  async deleteItem() {
    const { keyToLookup, itemValue } = this.dataObject;
    const safeValue = sanitizeMongoValue(itemValue);
    const deleteData = await dbGet().collection(this.collection).deleteOne({ [keyToLookup]: safeValue }); //prettier-ignore
    return deleteData;
  }
}

// Builds { $set, $unset } against the entry the filter matched ("$" positional), skipping $-prefixed field names
const buildArrayEntryUpdate = (arrayField, setObj, unsetFields) => {
  const setPaths = {};
  for (const field of Object.keys(setObj || {})) {
    if (!field.startsWith("$")) setPaths[`${arrayField}.$.${field}`] = setObj[field];
  }

  const unsetPaths = {};
  for (const field of unsetFields || []) {
    if (!field.startsWith("$")) unsetPaths[`${arrayField}.$.${field}`] = "";
  }

  const updateObj = {};
  if (Object.keys(setPaths).length) updateObj.$set = setPaths;
  if (Object.keys(unsetPaths).length) updateObj.$unset = unsetPaths;
  return updateObj;
};

export default dbModel;
