import { storeProduct, updateProduct, deleteProduct, getProductData, hideOrderedProducts } from "../src/products.js";
import { storeEvent, updateEvent, deleteEvent, getEventData } from "../src/events.js";
import { buildCategoryList, addCategory, updateCategoryTitle, updateCategoryDescription, updateDefaultProductDescription, updateCategoryLetter, updateCategoryOrder, deleteCategory, addSubcategory, updateSubcategoryTitle, updateSubcategoryLetter, moveSubcategory, deleteSubcategory, buildNextProductCode, findProductCodeOwner } from "../src/categories.js"; //prettier-ignore
import { submitContact } from "../src/contact.js";
import {
  storeSubscriber,
  getSubscribers,
  deleteSubscriber,
  dispatchNewsletter,
  sendTestNewsletter,
  notifyAdminOfSubscription,
  getNewsletters,
  deleteNewsletter,
  updateNewsletter,
  announceProduct,
  validateButton,
} from "../src/newsletter.js";
import { buildCart, getCartStats, addCartItem, updateCartItem, removeCartItem } from "../src/cart.js";
import { fetchShippingRates, getShippingFromSession, clearShippingFromSession, updateSelectedRate } from "../src/shipping.js";
import { placeNewOrder } from "../src/orders.js";
import path from "path";
import { deletePic, generateProductThumbnail, resizeNewsletterImage, uploadDir } from "../src/upload-back.js";
import {
  validateEmail,
  validateZip,
  validateString,
  validatePositiveInt,
  sanitizeMongoValue,
  whitelistFields,
  sanitizeFilename,
} from "../src/sanitize.js";

//returns data for all products
export const getProductDataControl = async (req, res) => {
  const data = await getProductData();
  return res.json(data);
};

export const getEventDataControl = async (req, res) => {
  const data = await getEventData();
  return res.json(data);
};

// Public, non-secret Square identifiers — lets the frontend pick sandbox vs production
// CDN/app config without hardcoding it into shipped JS.
export const getSquareConfigControl = async (req, res) => {
  const squareEnv = process.env.SQUARE_ENV || "production";

  // Never pair a sandbox env with the production fallback IDs below — the sandbox SDK
  // rejects non-sandbox app/location IDs, so a missing sandbox ID must fail loud, not
  // silently serve prod values.
  if (squareEnv === "sandbox" && (!process.env.SQUARE_APP_ID || !process.env.SQUARE_LOCATION_ID)) {
    return res.status(500).json({ error: "SQUARE_ENV=sandbox requires SQUARE_APP_ID and SQUARE_LOCATION_ID in .env.local" });
  }

  const data = {
    appId: process.env.SQUARE_APP_ID || "sq0idp-o7NHeVqwyzt-7c5suUVt9Q",
    locationId: process.env.SQUARE_LOCATION_ID || "0BVFD28S2J9AF",
    squareEnv,
  };
  return res.json(data);
};

export const uploadPicControl = async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "No file uploaded" });
  }

  if (req.path === "/upload-newsletter-pic-route") {
    await resizeNewsletterImage(req.file.path);
  }

  if (req.path === "/upload-product-pic-route") {
    await generateProductThumbnail(req.file.filename);
  }

  const mediaType = req.file.mimetype.startsWith("video/") ? "video" : "image";

  // Compute URL-relative path (e.g. /images/products/filename.jpg) so it works on any deployment
  const publicDir = path.join(uploadDir, "..");
  const relativePath = "/" + path.relative(publicDir, req.file.path).replace(/\\/g, "/");

  const data = {
    message: "Picture uploaded successfully",
    filename: req.file.filename,
    originalName: req.file.originalname,
    path: relativePath,
    mediaType: mediaType,
  };

  return res.json(data);
};

export const deletePicControl = async (req, res) => {
  const { filename, entityType } = req.body;
  if (!filename) return res.status(400).json({ error: "No filename provided" });

  const allowedTypes = ["products", "events", "newsletter"];
  if (!entityType || !allowedTypes.includes(entityType)) {
    return res.status(400).json({ error: "Invalid entity type" });
  }

  const safeName = sanitizeFilename(filename);
  if (!safeName || safeName !== filename) return res.status(400).json({ error: "Invalid filename" });

  try {
    const data = await deletePic(safeName, entityType);
    if (!data || !data.success) return res.status(500).json({ error: data.message });
    return res.json(data);
  } catch (error) {
    console.error("Error deleting file:", error);
    return res.status(500).json({ error: "Failed to delete file" });
  }
};

export const addNewProductControl = async (req, res) => {
  const inputParams = req.body;
  if (!inputParams) return res.status(500).json({ error: "No input parameters" });
  if (!isValidSubType(inputParams.productSubType)) return res.status(400).json({ error: "Invalid subcategory" });
  const shouldNotify = inputParams.notifySubscribers === true || inputParams.notifySubscribers === "true";
  const introText = typeof inputParams.emailIntroText === "string" ? inputParams.emailIntroText : undefined;

  const safeParams = whitelistFields(inputParams, [
    "productCode",
    "name",
    "urlName",
    "productType",
    "productSubType",
    "price",
    "canShip",
    "length",
    "width",
    "height",
    "weight",
    "description",
    "display",
    "sold",
    "picData",
    "dateCreated",
  ]);
  const data = await storeProduct(safeParams);
  if (!shouldNotify || !data?.success) return res.json(data);

  const emailData = await announceStoredProduct(data, introText);
  data.emailSent = emailData.success;
  data.emailMessage = emailData.message;
  data.subscriberCount = emailData.subscriberCount ?? 0;
  return res.json(data);
};

const announceStoredProduct = async (product, introText) => {
  try {
    return await announceProduct(product, introText);
  } catch (e) {
    console.error(`PRODUCT ANNOUNCEMENT ERROR for ${product.productId || product.name || "unknown product"}:`, e.message || e);
    return { success: false, message: "Failed to send newsletter", subscriberCount: 0 };
  }
};

export const editProductControl = async (req, res) => {
  const inputParams = req.body;
  if (!inputParams) return res.status(500).json({ error: "No input parameters" });
  if (!isValidSubType(inputParams.productSubType)) return res.status(400).json({ error: "Invalid subcategory" });

  const safeParams = whitelistFields(inputParams, [
    "productCode",
    "name",
    "urlName",
    "productType",
    "productSubType",
    "price",
    "canShip",
    "length",
    "width",
    "height",
    "weight",
    "description",
    "display",
    "sold",
    "picData",
    "productId",
  ]);
  const data = await updateProduct(safeParams);
  return res.json(data);
};

// Optional field; when sent it must be a subcategory key string (deleted keys are kept on purpose, so no membership check)
const isValidSubType = (subType) => {
  if (subType === undefined) return true;
  return typeof subType === "string" && subType.length <= 100;
};

export const deleteProductControl = async (req, res) => {
  const productId = req.body.productId;
  if (!productId) return res.status(500).json({ error: "No product ID" });
  if (typeof productId === "object") return res.status(400).json({ error: "Invalid product ID" });

  const data = await deleteProduct(productId);
  return res.json(data);
};

//CATEGORIES CONTROLLER

export const getCategoriesControl = async (req, res) => {
  const data = await buildCategoryList();
  return res.json(data || []);
};

export const addCategoryControl = async (req, res) => {
  const inputParams = req.body;
  if (!inputParams) return res.status(500).json({ error: "No input parameters" });

  const safeParams = whitelistFields(inputParams, ["title", "letter"]);
  const data = await addCategory(safeParams);
  return res.json(data);
};

export const updateCategoryTitleControl = async (req, res) => {
  const inputParams = req.body;
  if (!inputParams) return res.status(500).json({ error: "No input parameters" });

  const data = await updateCategoryTitle({ key: inputParams.key, title: inputParams.title });
  return res.json(data);
};

export const updateCategoryDescriptionControl = async (req, res) => {
  const inputParams = req.body;
  if (!inputParams) return res.status(500).json({ error: "No input parameters" });

  const data = await updateCategoryDescription({ key: inputParams.key, description: inputParams.description });
  return res.json(data);
};

export const updateDefaultProductDescriptionControl = async (req, res) => {
  const inputParams = req.body;
  if (!inputParams) return res.status(500).json({ error: "No input parameters" });

  const safeParams = whitelistFields(inputParams, ["categoryKey", "subcategoryKey", "defaultProductDescription"]);
  const data = await updateDefaultProductDescription(safeParams);
  return res.json(data);
};

export const updateCategoryLetterControl = async (req, res) => {
  const inputParams = req.body;
  if (!inputParams) return res.status(500).json({ error: "No input parameters" });

  const renumber = inputParams.renumber === true || inputParams.renumber === "true";
  const data = await updateCategoryLetter({ key: inputParams.key, letter: inputParams.letter, renumber });
  return res.json(data);
};

export const updateCategoryOrderControl = async (req, res) => {
  const inputParams = req.body;
  if (!inputParams) return res.status(500).json({ error: "No input parameters" });

  const safeParams = whitelistFields(inputParams, ["orderedKeys"]);
  const data = await updateCategoryOrder(safeParams.orderedKeys);
  return res.json(data);
};

export const deleteCategoryControl = async (req, res) => {
  const inputParams = req.body;
  if (!inputParams) return res.status(500).json({ error: "No input parameters" });

  const data = await deleteCategory(inputParams.key);
  return res.json(data);
};

export const addSubcategoryControl = async (req, res) => {
  const inputParams = req.body;
  if (!inputParams) return res.status(500).json({ error: "No input parameters" });

  const safeParams = whitelistFields(inputParams, ["categoryKey", "title", "letter"]);
  const data = await addSubcategory(safeParams);
  return res.json(data);
};

export const updateSubcategoryLetterControl = async (req, res) => {
  const inputParams = req.body;
  if (!inputParams) return res.status(500).json({ error: "No input parameters" });

  const renumber = inputParams.renumber === true || inputParams.renumber === "true";
  const safeParams = whitelistFields(inputParams, ["categoryKey", "subcategoryKey", "letter"]);
  const data = await updateSubcategoryLetter({ ...safeParams, renumber });
  return res.json(data);
};

export const updateSubcategoryTitleControl = async (req, res) => {
  const inputParams = req.body;
  if (!inputParams) return res.status(500).json({ error: "No input parameters" });

  const safeParams = whitelistFields(inputParams, ["categoryKey", "subcategoryKey", "title"]);
  const data = await updateSubcategoryTitle(safeParams);
  return res.json(data);
};

export const moveSubcategoryControl = async (req, res) => {
  const inputParams = req.body;
  if (!inputParams) return res.status(500).json({ error: "No input parameters" });

  const safeParams = whitelistFields(inputParams, ["categoryKey", "subcategoryKey", "direction"]);
  const data = await moveSubcategory(safeParams);
  return res.json(data);
};

export const deleteSubcategoryControl = async (req, res) => {
  const inputParams = req.body;
  if (!inputParams) return res.status(500).json({ error: "No input parameters" });

  const safeParams = whitelistFields(inputParams, ["categoryKey", "subcategoryKey"]);
  const data = await deleteSubcategory(safeParams);
  return res.json(data);
};

export const nextProductCodeControl = async (req, res) => {
  const inputParams = req.body;
  if (!inputParams) return res.status(500).json({ error: "No input parameters" });

  const productCode = await buildNextProductCode(inputParams.productType, inputParams.productSubType);
  return res.json({ productCode });
};

export const checkProductCodeControl = async (req, res) => {
  const inputParams = req.body;
  if (!inputParams) return res.status(500).json({ error: "No input parameters" });

  const owner = await findProductCodeOwner(inputParams.productCode, inputParams.productId);
  return res.json({ exists: !!owner, name: owner ? (owner.name ?? null) : null });
};

//---------------------

export const addNewEventControl = async (req, res) => {
  const inputParams = req.body;
  if (!inputParams) return res.status(500).json({ error: "No input parameters" });

  const safeParams = whitelistFields(inputParams, ["name", "eventDate", "eventLocation", "eventDescription", "picData", "dateCreated"]);
  const data = await storeEvent(safeParams);
  return res.json(data);
};

export const editEventControl = async (req, res) => {
  const inputParams = req.body;
  if (!inputParams) return res.status(500).json({ error: "No input parameters" });

  const safeParams = whitelistFields(inputParams, ["name", "eventDate", "eventLocation", "eventDescription", "picData", "eventId"]);
  const data = await updateEvent(safeParams);
  return res.json(data);
};

export const deleteEventControl = async (req, res) => {
  const eventId = req.body.eventId;
  if (!eventId) return res.status(500).json({ error: "No event ID" });
  if (typeof eventId === "object") return res.status(400).json({ error: "Invalid event ID" });

  const data = await deleteEvent(eventId);
  return res.json(data);
};

//---------------------

//CART CONTROLLER

export const getCartDataControl = async (req, res) => {
  await buildCart(req);
  res.json({ cart: req.session.cart });
};

export const getCartStatsControl = async (req, res) => {
  if (!req || !req.session) return res.status(500).json({ error: "No cart data" });

  const data = await getCartStats(req);
  if (!data || !data.success) return res.status(500).json({ error: "Failed to get cart stats" });

  res.json(data);
};

export const addToCartControl = async (req, res) => {
  if (!req || !req.body || !req.body.data) return res.status(500).json({ error: "No input parameters" });

  const { productId, quantity } = req.body.data;
  if (typeof productId === "object") return res.status(400).json({ error: "Invalid product ID" });
  if (!validatePositiveInt(quantity)) return res.status(400).json({ error: "Invalid quantity" });

  const data = await addCartItem(req);
  if (!data || !data.success) return res.status(500).json({ error: data?.message || "Failed to add item to cart" });

  res.json(data);
};

export const updateCartItemControl = async (req, res) => {
  if (!req || !req.body) return res.status(500).json({ error: "No input parameters" });

  const data = await updateCartItem(req);
  // console.log("UPDATE CART ITEM DATA:");
  // console.log(data);
  if (!data || !data.success) return res.status(500).json({ error: "Failed to update cart item" });

  res.json(data);
};

// REMOVE item from cart
export const removeFromCartControl = async (req, res) => {
  if (!req || !req.body) return res.status(500).json({ error: "No input parameters" });

  const data = await removeCartItem(req);
  if (!data || !data.success) return res.status(500).json({ error: "Failed to remove item from cart" });

  res.json(data);
};

// CLEAR entire cart
export const clearCartControl = async (req, res) => {
  req.session.cart = [];
  res.json({ success: true, cart: [] });
};

//-----------------------

//SHIPPING CONTROLLER

export const getShippingControl = async (req, res) => {
  const data = await getShippingFromSession(req);

  if (!data || !data.success) {
    return res.json({ success: false, shipping: null });
  }

  return res.json(data);
};

export const calculateShippingControl = async (req, res) => {
  if (!req || !req.body) return res.status(500).json({ error: "No input parameters" });
  if (!req.body.zip) return res.status(500).json({ error: "No ZIP code provided" });

  if (!validateZip(req.body.zip)) return res.status(400).json({ error: "Invalid ZIP code format" });

  const data = await fetchShippingRates(req);
  if (!data || !data.success) return res.status(500).json({ error: data?.message || "Failed to calculate shipping" });

  return res.json(data);
};

export const clearShippingControl = async (req, res) => {
  const data = await clearShippingFromSession(req);
  return res.json(data);
};

export const updateSelectedRateControl = async (req, res) => {
  if (!req || !req.body || !req.body.selectedRate) {
    return res.status(400).json({ error: "No selected rate provided" });
  }

  const data = await updateSelectedRate(req);
  if (!data || !data.success) return res.status(500).json({ error: "Failed to update selected rate" });

  return res.json(data);
};

//-----------------

//ORDERS CONTROLLER

export const placeOrderControl = async (req, res) => {
  if (!req || !req.body) return res.status(500).json({ error: "No input parameters" });
  if (!req.body.paymentToken) return res.status(500).json({ error: "No payment token" });

  // Validate customer fields
  const { firstName, lastName, email, address, city, state, zip } = req.body;
  if (!validateString(firstName, 100) || !validateString(lastName, 100)) return res.status(400).json({ error: "Invalid name" });
  if (!validateEmail(email)) return res.status(400).json({ error: "Invalid email" });
  if (!validateString(address, 200)) return res.status(400).json({ error: "Invalid address" });
  if (!validateString(city, 100)) return res.status(400).json({ error: "Invalid city" });
  if (!validateString(state, 50)) return res.status(400).json({ error: "Invalid state" });
  if (!validateZip(zip)) return res.status(400).json({ error: "Invalid ZIP code" });

  const data = await placeNewOrder(req);

  // After successful order, subscribe to newsletter if opted in
  if (data.success && req.body.newsletter && req.body.email) {
    storeSubscriber(req.body.email).catch((e) => console.error("NEWSLETTER SUBSCRIBE ERROR:", e));
  }

  // After successful order, mark ordered products as sold
  if (data.success && data.data && data.data.cartData) {
    hideOrderedProducts(data.data.cartData).catch((e) => console.error("HIDE PRODUCTS ERROR:", e));
  }

  //json throws error with "bigint" type, converting to numbers
  const jsonData = JSON.parse(JSON.stringify(data, (key, value) => (typeof value === "bigint" ? Number(value) : value)));

  return res.json(jsonData);
};

//-----------

//CONTACT CONTROLLER

export const contactSubmitControl = async (req, res) => {
  if (!req || !req.body) return res.status(500).json({ error: "No input parameters" });

  const { name, email, message } = req.body;
  if (!validateString(name, 100)) return res.status(400).json({ error: "Invalid name" });
  if (!validateEmail(email)) return res.status(400).json({ error: "Invalid email" });
  if (!validateString(message, 5000)) return res.status(400).json({ error: "Invalid message" });

  const data = await submitContact(req.body);
  if (!data || !data.success) return res.status(500).json({ error: data?.message || "Failed to submit contact form" });

  return res.json(data);
};

export const addSubscriberControl = async (req, res) => {
  if (!req || !req.body) return res.status(500).json({ error: "No input parameters" });
  if (!req.body.email) return res.status(500).json({ error: "No email provided" });
  if (!validateEmail(req.body.email)) return res.status(400).json({ error: "Invalid email format" });

  const data = await storeSubscriber(req.body.email);
  if (!data || !data.success) return res.status(500).json({ error: "Failed to add email to newsletter" });

  if (!data.duplicate) {
    notifyAdminOfSubscription(req.body.email).catch((e) => console.error("Admin newsletter notification failed:", e.message));
  }

  return res.json(data);
};

export const getSubscribersControl = async (req, res) => {
  const data = await getSubscribers();
  return res.json(data);
};

export const sendNewsletterControl = async (req, res) => {
  if (!req || !req.body) return res.status(500).json({ error: "No input parameters" });
  if (!req.body.message && !req.body.html) return res.status(500).json({ error: "No message provided" });
  const buttonValidation = validateButton(req.body.buttonText, req.body.buttonUrl);
  if (!buttonValidation.success) return res.status(400).json({ error: buttonValidation.message });

  // console.log("SEND NEWSLETTER CONTROLLER");
  // console.log(req.body);

  const data = await dispatchNewsletter(req.body);
  if (!data || !data.success) return res.status(500).json({ error: "Failed to send newsletter" });

  return res.json(data);
};

export const sendTestNewsletterControl = async (req, res) => {
  if (!req || !req.body) return res.status(500).json({ error: "No input parameters" });
  if (!req.body.message && !req.body.html) return res.status(500).json({ error: "No message provided" });
  const buttonValidation = validateButton(req.body.buttonText, req.body.buttonUrl);
  if (!buttonValidation.success) return res.status(400).json({ error: buttonValidation.message });
  const data = await sendTestNewsletter(req.body);
  if (!data || !data.success) return res.status(500).json({ error: data?.message || "Failed to send test newsletter" });
  return res.json(data);
};

export const removeSubscriberControl = async (req, res) => {
  if (!req || !req.body) return res.status(500).json({ error: "No input parameters" });

  const data = await deleteSubscriber(req.body.email);
  if (!data || !data.success) return res.status(500).json({ error: "Failed to remove subscriber" });

  return res.json(data);
};

export const getNewsletterArchiveControl = async (req, res) => {
  const data = await getNewsletters();
  return res.json(data);
};

export const getSiteUrlControl = async (req, res) => {
  const siteUrl = (process.env.SITE_URL || "").replace(/\/$/, "");
  return res.json({ siteUrl });
};

export const deleteNewsletterControl = async (req, res) => {
  if (!req || !req.body) return res.status(400).json({ error: "No input parameters" });
  const { id } = req.body;
  if (!id || typeof id !== "string") return res.status(400).json({ error: "Invalid newsletter ID" });
  const data = await deleteNewsletter(id);
  if (!data || !data.success) return res.status(500).json({ error: data?.message || "Failed to delete newsletter" });
  return res.json(data);
};

export const updateNewsletterControl = async (req, res) => {
  if (!req || !req.body) return res.status(400).json({ error: "No input parameters" });
  const { id, html } = req.body;
  if (!id || typeof id !== "string") return res.status(400).json({ error: "Invalid newsletter ID" });
  const safeHtml = validateString(html, 200000);
  if (!safeHtml) return res.status(400).json({ error: "No content provided" });
  const data = await updateNewsletter(id, safeHtml);
  if (!data || !data.success) return res.status(500).json({ error: data?.message || "Failed to update newsletter" });
  return res.json(data);
};
