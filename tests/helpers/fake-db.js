// In-memory stand-in for models/db-model.js.
// Wired in globally by tests/setup.js so importing any src/ module never touches Mongo.
// Tests seed collections with seedCollection() and inspect them with readCollection().

const collectionMap = new Map();
let nextInsertId = 1;

//---------- test-facing helpers ----------

export const seedCollection = (collection, docArray) => {
  const copyArray = [];
  for (const doc of docArray) copyArray.push({ ...doc });
  collectionMap.set(collection, copyArray);
};

export const readCollection = (collection) => {
  return collectionMap.get(collection) ?? [];
};

export const resetFakeDb = () => {
  collectionMap.clear();
  nextInsertId = 1;
};

//---------- the fake model ----------

export class FakeDbModel {
  constructor(dataObject, collection) {
    this.dataObject = dataObject;
    this.collection = collection;
  }

  async storeAny() {
    const insertedId = `fake-id-${nextInsertId++}`;
    const doc = { ...this.dataObject, _id: insertedId };
    getOrCreateDocArray(this.collection).push(doc);
    return { acknowledged: true, insertedId };
  }

  async updateObjItem() {
    const { keyToLookup, itemValue, updateObj } = this.dataObject;
    const doc = findFirstDoc(this.collection, { [keyToLookup]: itemValue });
    if (!doc) return { acknowledged: true, matchedCount: 0, modifiedCount: 0 };
    Object.assign(doc, stripDollarKeys(updateObj));
    return { acknowledged: true, matchedCount: 1, modifiedCount: 1 };
  }

  async updateItemWhereNot() {
    const { keyToLookup, itemValue, guardObj, updateObj } = this.dataObject;
    const doc = findFirstDoc(this.collection, { [keyToLookup]: itemValue });
    if (!doc) return { acknowledged: true, matchedCount: 0, modifiedCount: 0 };
    for (const key of Object.keys(guardObj)) {
      if (doc[key] === guardObj[key]) return { acknowledged: true, matchedCount: 0, modifiedCount: 0 };
    }
    Object.assign(doc, stripDollarKeys(updateObj));
    return { acknowledged: true, matchedCount: 1, modifiedCount: 1 };
  }

  // The array methods below always build new arrays and entries, so seeded test constants stay untouched

  async pushArrayEntry() {
    const { keyToLookup, itemValue, arrayField, entryKey, entryObj } = this.dataObject;
    const doc = findFirstDoc(this.collection, { [keyToLookup]: itemValue });
    const entryArray = doc?.[arrayField] || [];
    if (!doc || findEntryIndex(entryArray, entryKey, entryObj[entryKey]) !== -1) return { acknowledged: true, matchedCount: 0, modifiedCount: 0 };
    doc[arrayField] = [...entryArray, { ...entryObj }];
    return { acknowledged: true, matchedCount: 1, modifiedCount: 1 };
  }

  async updateArrayEntry() {
    const { keyToLookup, itemValue, arrayField, entryKey, entryValue, setObj, unsetFields } = this.dataObject;
    const doc = findFirstDoc(this.collection, { [keyToLookup]: itemValue });
    const index = doc ? findEntryIndex(doc[arrayField] || [], entryKey, entryValue) : -1;
    if (index === -1) return { acknowledged: true, matchedCount: 0, modifiedCount: 0 };

    const updatedEntry = { ...doc[arrayField][index], ...stripDollarKeys(setObj || {}) };
    for (const field of unsetFields || []) delete updatedEntry[field];
    doc[arrayField] = [...doc[arrayField]];
    doc[arrayField][index] = updatedEntry;
    return { acknowledged: true, matchedCount: 1, modifiedCount: 1 };
  }

  async pullArrayEntry() {
    const { keyToLookup, itemValue, arrayField, entryKey, entryValue } = this.dataObject;
    const doc = findFirstDoc(this.collection, { [keyToLookup]: itemValue });
    if (!doc) return { acknowledged: true, matchedCount: 0, modifiedCount: 0 };
    const index = findEntryIndex(doc[arrayField] || [], entryKey, entryValue);
    if (index === -1) return { acknowledged: true, matchedCount: 1, modifiedCount: 0 };

    doc[arrayField] = [...doc[arrayField]];
    doc[arrayField].splice(index, 1);
    return { acknowledged: true, matchedCount: 1, modifiedCount: 1 };
  }

  async swapArrayEntries() {
    const { keyToLookup, itemValue, arrayField, entryKey, firstIndex, firstValue, secondIndex, secondValue } = this.dataObject;
    const doc = findFirstDoc(this.collection, { [keyToLookup]: itemValue });
    const entryArray = doc?.[arrayField] || [];
    const positionsMatch = entryArray[firstIndex]?.[entryKey] === firstValue && entryArray[secondIndex]?.[entryKey] === secondValue;
    if (!positionsMatch) return { acknowledged: true, matchedCount: 0, modifiedCount: 0 };

    const swappedArray = [...entryArray];
    swappedArray[firstIndex] = entryArray[secondIndex];
    swappedArray[secondIndex] = entryArray[firstIndex];
    doc[arrayField] = swappedArray;
    return { acknowledged: true, matchedCount: 1, modifiedCount: 1 };
  }

  async matchMultiItems() {
    const { keyToLookup1, keyToLookup2, keyToLookup3, itemValue1, itemValue2, itemValue3 } = this.dataObject;
    const doc = findFirstDoc(this.collection, {
      [keyToLookup1]: itemValue1,
      [keyToLookup2]: itemValue2,
      [keyToLookup3]: itemValue3,
    });
    return doc ? { ...doc } : null;
  }

  async getAll() {
    const copyArray = [];
    for (const doc of readCollection(this.collection)) copyArray.push({ ...doc });
    return copyArray;
  }

  async getUniqueItem() {
    const { keyToLookup, itemValue } = this.dataObject;
    const doc = findFirstDoc(this.collection, { [keyToLookup]: itemValue });
    return doc ? { ...doc } : null;
  }

  async getMaxId() {
    const keyToLookup = this.dataObject.keyToLookup;
    if (typeof keyToLookup !== "string") return null;
    let maxValue = null;
    for (const doc of readCollection(this.collection)) {
      if (doc[keyToLookup] === undefined) continue;
      const numeric = +doc[keyToLookup];
      if (maxValue === null || numeric > maxValue) maxValue = numeric;
    }
    return maxValue;
  }

  async deleteItem() {
    const { keyToLookup, itemValue } = this.dataObject;
    const docArray = getOrCreateDocArray(this.collection);
    const index = docArray.findIndex((doc) => doc[keyToLookup] === itemValue);
    if (index === -1) return { acknowledged: true, deletedCount: 0 };
    docArray.splice(index, 1);
    return { acknowledged: true, deletedCount: 1 };
  }
}

//---------- internal helpers ----------

const getOrCreateDocArray = (collection) => {
  if (!collectionMap.has(collection)) collectionMap.set(collection, []);
  return collectionMap.get(collection);
};

const findFirstDoc = (collection, matchObj) => {
  for (const doc of readCollection(collection)) {
    if (docMatches(doc, matchObj)) return doc;
  }
  return null;
};

const docMatches = (doc, matchObj) => {
  for (const key of Object.keys(matchObj)) {
    if (doc[key] !== matchObj[key]) return false;
  }
  return true;
};

const findEntryIndex = (entryArray, entryKey, entryValue) => {
  for (let i = 0; i < entryArray.length; i++) {
    if (entryArray[i][entryKey] === entryValue) return i;
  }
  return -1;
};

const stripDollarKeys = (updateObj) => {
  const safeObj = {};
  for (const key of Object.keys(updateObj)) {
    if (!key.startsWith("$")) safeObj[key] = updateObj[key];
  }
  return safeObj;
};
