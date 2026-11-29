import { runModalTrigger, runModalClose, runChangeStatusCard, updateAdminStats } from "./helpers/admin-run.js"; //prettier-ignore
import { runAddNewProduct, runEditProduct, runDeleteProduct, changeAdminProductSelector, changeAdminProductFilter, changeAdminProductSubFilter, changeEditProductType, changeEditProductSubType, resetEditSubcategory, runAddPicSlot, runRemovePicSlot, toggleAdminPicSelector, closeAdminPicSelector, selectAdminProductByPic, moveAdminPicSelectorFocus } from "./helpers/admin-products.js";
import { runAddCategory, runDeleteCategory, runRenameCategory, runSaveCategoryDescription, toggleDescriptionRow, closeDescriptionRow, runDeleteCategoryDescription, runSaveDefaultDescription, toggleDefaultDescriptionRow, closeDefaultDescriptionRow, prefillDefaultDescription, runChangeCategoryLetter, loadCategories, prefillNextProductCode, populateSubcategorySelect, runAddSubcategory, toggleSubcategoryAddRow, closeSubcategoryAddRow, runChangeSubcategoryLetter, runRenameSubcategory, runMoveSubcategory, runDeleteSubcategory, startCategoryDrag, moveCategoryDrag, endCategoryDrag, cancelCategoryDrag } from "./helpers/admin-categories.js"; //prettier-ignore
import { runAddNewEvent, runEditEvent, runDeleteEvent, changeAdminEventSelector } from "./helpers/admin-events.js";
import { runSendNewsletter, runSendTestNewsletter, runAddSubscriber, runRemoveSubscriber, runRefreshSubscriberList, changeAdminNewsletterSelector, runDeleteNewsletter, runUpdateNewsletter, handleQuillImageClick, runNewsletterImageUpload } from "./helpers/admin-newsletter.js";
import { runSlotUploadClick, runSlotUploadPic, runDeleteSlotImage, runEditSlotImage } from "./helpers/upload-pic.js";
import { closeImageEditor, applyImageEditor, revertImageEditor, zoomIn, zoomOut, rotateLeft, rotateRight, flipH, flipV } from "./helpers/image-editor.js";
import { changeProductsFilterButton, changeSubcategoryFilterButton, openProductDetailModal, closeProductDetailModal, runProductCarouselDot, runCarouselPrev, runCarouselNext, advanceCarousel } from "./helpers/products-run.js";
import { runContactSubmit } from "./helpers/contact-run.js";
import { runEventsNewsletterToggle, runEventsNewsletterSubmit } from "./helpers/events-run.js";
import { runAddToCart, runIncreaseQuantity, runDecreaseQuantity, runRemoveFromCart } from "./helpers/cart-run.js";
import { runPlaceOrder } from "./helpers/buy-run.js";
import { runCalculateShipping, runShippingOptionSelect, runCheckoutShippingOptionSelect, runCalculateShippingCheckout } from "./helpers/shipping-calc.js"; //prettier-ignore
import { runToggleAudio } from "./helpers/about-run.js";
import { runNewsletterSelect, runNewsletterSignupToggle, runNewsletterSignupSubmit } from "./helpers/newsletter-run.js";
import { runToggleMenu } from "./util/collapse.js";
import { runAuthSubmit, runPwToggle } from "./auth.js";
import { closePopup, closeConfirmDialog } from "./util/popup.js";
import debounce from "./util/debounce.js";
import { rotateMainPic } from "./helpers/rotate-pics.js";

const generateSlug = (name) => {
  return (name || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
};

let touchStartX = null;
let swipeHandled = false;
let mouseStartX = null;
let mouseDragCarousel = null;
let recentTouchSwipe = false;
let mainPicTouchStartX = null;
let mainPicTouchPanel = null;
let mainPicMouseStartX = null;
let mainPicMousePanel = null;

const authElement = document.getElementById("auth-element");
const displayElement = document.getElementById("display-element");
const adminElement = document.getElementById("admin-element");
const productsElement = document.getElementById("products-element");
const eventsElement = document.getElementById("events-element");
const contactElement = document.getElementById("contact-element");
const newsletterElement = document.getElementById("newsletter-element");
const cartElement = document.getElementById("cart-element");
const aboutElement = document.getElementById("about-element");
const checkoutElement = document.getElementById("checkout-element");

export const clickHandler = async (e) => {
  if (swipeHandled) {
    swipeHandled = false;
    e.preventDefault();
    return;
  }
  const clickElement = e.target;
  const clickId = clickElement.id;
  const clickType = clickElement.getAttribute("data-label");
  const picSelectorControl = clickElement.closest?.("[data-label='product-pic-selector-trigger'], [data-label='product-pic-selector-option']");
  // const tabType = clickElement.getAttribute("data-tab");

  // console.log("CLICK HANDLER");
  // console.log(clickId);
  // console.log("CLICK TYPE");
  // console.log(clickType);

  if (e.target.tagName === 'IMG' && e.target.closest('.ql-editor')) { handleQuillImageClick(e.target); return; }

  if (clickType === "auth-submit") await runAuthSubmit();
  if (clickType === "pwToggle") await runPwToggle();

  if (clickType === "popup-close") await closePopup();
  if (clickType === "confirm-yes") await closeConfirmDialog(true);
  if (clickType === "confirm-no") await closeConfirmDialog(false);

  if (clickType?.includes("open-modal-")) await runModalTrigger(clickElement);
  if (clickType?.includes("close-modal-")) await runModalClose(clickElement);

  if (clickType === "slot-upload-click") await runSlotUploadClick(clickElement);
  if (clickType === "delete-slot-image") await runDeleteSlotImage(clickElement);
  if (clickType === "edit-slot-image") await runEditSlotImage(clickElement);
  if (clickType === "remove-pic-slot") await runRemovePicSlot(clickElement);

  if (clickType === 'image-editor-cancel')       closeImageEditor();
  if (clickType === 'image-editor-apply')        applyImageEditor();
  if (clickType === 'image-editor-revert')       revertImageEditor();
  if (clickType === 'image-editor-zoom-in')      zoomIn();
  if (clickType === 'image-editor-zoom-out')     zoomOut();
  if (clickType === 'image-editor-rotate-left')  rotateLeft();
  if (clickType === 'image-editor-rotate-right') rotateRight();
  if (clickType === 'image-editor-flip-h')       flipH();
  if (clickType === 'image-editor-flip-v')       flipV();
  if (clickType === "add-pic-slot") await runAddPicSlot();
  if (clickType === "product-carousel-dot") await runProductCarouselDot(clickElement);
  if (clickType === "carousel-prev") await runCarouselPrev(clickElement);
  if (clickType === "carousel-next") await runCarouselNext(clickElement);

  if (clickType === "main-pic-prev") {
    const panel = clickElement.closest(".split-image-frame")?.querySelector(".split-image-rotating");
    if (panel) await rotateMainPic(panel, "prev", true);
  }
  if (clickType === "main-pic-next") {
    const panel = clickElement.closest(".split-image-frame")?.querySelector(".split-image-rotating");
    if (panel) await rotateMainPic(panel, "next", true);
  }

  if (clickType === "category-filter-btn") await changeProductsFilterButton(clickElement);
  if (clickType === "subcategory-filter-btn") await changeSubcategoryFilterButton(clickElement);

  if (clickType === "product-card-click") await openProductDetailModal(clickElement);
  if (clickType === "close-product-modal") await closeProductDetailModal();

  if (clickType === "add-to-cart") {
    await runAddToCart(clickElement);
    if (clickElement.closest(".product-detail-overlay")) await closeProductDetailModal();
  }
  if (clickType === "increase-quantity") await runIncreaseQuantity(clickElement);
  if (clickType === "decrease-quantity") await runDecreaseQuantity(clickElement);
  if (clickType === "remove-from-cart") await runRemoveFromCart(clickElement);

  if (clickType === "shipping-option-select") await runShippingOptionSelect(clickElement);
  if (clickType === "checkout-shipping-option-select") await runCheckoutShippingOptionSelect(clickElement);

  if (clickType === "checkout-btn") window.location.href = "/checkout";
  if (clickType === "view-products-btn") window.location.href = "/products";
  if (clickType === "view-newsletters-btn") window.location.href = "/newsletter";
  if (clickType === "place-order") await runPlaceOrder();

  if (clickType === "events-newsletter-checkbox") await runEventsNewsletterToggle(clickElement);
  if (clickType === "events-newsletter-submit") await runEventsNewsletterSubmit();

  if (clickType === "newsletter-signup-checkbox") await runNewsletterSignupToggle(clickElement);
  if (clickType === "newsletter-signup-submit") await runNewsletterSignupSubmit();

  if (clickType === "toggle-audio") await runToggleAudio();

  if (clickType === "toggle-menu") await runToggleMenu();

  if (clickType === "contact-submit") await runContactSubmit();

  if (picSelectorControl?.getAttribute("data-label") === "product-pic-selector-trigger") toggleAdminPicSelector();
  if (picSelectorControl?.getAttribute("data-label") === "product-pic-selector-option") {
    await selectAdminProductByPic(picSelectorControl.getAttribute("data-product-id"));
  }
  if (!clickElement.closest?.(".product-pic-selector")) closeAdminPicSelector();

  if (clickType === "new-product-submit") await runAddNewProduct();
  if (clickType === "edit-product-submit") await runEditProduct();
  if (clickType === "delete-product-submit") await runDeleteProduct();

  if (clickType === "add-category") await runAddCategory();
  if (clickType === "remove-category") await runDeleteCategory(clickElement);
  if (clickType === "refresh-category-list") await loadCategories();
  if (clickType === "toggle-add-subcategory") toggleSubcategoryAddRow(clickElement);
  if (clickType === "toggle-category-description") toggleDescriptionRow(clickElement);
  if (clickType === "remove-category-description") await runDeleteCategoryDescription(clickElement);
  if (clickType === "toggle-default-description") toggleDefaultDescriptionRow(clickElement);
  if (clickType === "add-subcategory") await runAddSubcategory(clickElement);
  if (clickType === "move-subcategory") await runMoveSubcategory(clickElement);
  if (clickType === "remove-subcategory") await runDeleteSubcategory(clickElement);

  if (clickType === "new-event-submit") await runAddNewEvent();
  if (clickType === "edit-event-submit") await runEditEvent();
  if (clickType === "delete-event-submit") await runDeleteEvent();

  if (clickType === "send-newsletter-submit") await runSendNewsletter();
  if (clickType === "send-test-newsletter-submit") await runSendTestNewsletter();
  if (clickType === "add-subscriber-email") await runAddSubscriber();
  if (clickType === "remove-subscriber") await runRemoveSubscriber(clickElement);
  if (clickType === "refresh-subscriber-list") await runRefreshSubscriberList();
  if (clickType === "delete-newsletter-submit") await runDeleteNewsletter();
  if (clickType === "edit-newsletter-submit") await runUpdateNewsletter();
  if (clickType === "refresh-admin-stats") await updateAdminStats();
};

export const keyHandler = async (e) => {
  const keyType = e.target.getAttribute?.("data-label");
  if (keyType === "product-pic-selector-trigger" || keyType === "product-pic-selector-option") {
    const handled = await runAdminPicSelectorKey(e, keyType);
    if (handled) return true;
  }

  if (e.key === "Escape") {
    if (keyType === "new-subcategory-input") {
      closeSubcategoryAddRow(e.target);
      return;
    }
    if (keyType === "category-description-input") {
      closeDescriptionRow(e.target);
      return;
    }
    if (keyType === "default-description-input") {
      closeDefaultDescriptionRow(e.target);
      return;
    }
    if (document.getElementById('image-editor-overlay')?.classList.contains('visible')) {
      closeImageEditor();
      return;
    }
    await closeProductDetailModal();
    return;
  }

  if (e.key !== "Enter") return null;
  if (e.target.tagName === "TEXTAREA") return null; //textarea

  e.preventDefault();

  const keyElement = e.target;
  const keyId = keyElement.id;

  // console.log("KEY HANDLER");
  // console.log(keyId);

  if (keyId === "auth-pw-input") await runAuthSubmit();

  // Enter in a category name field: blur so the change event saves it (preventDefault above stops the native one)
  if (keyElement.getAttribute("data-label") === "category-title-input") keyElement.blur();
  if (keyElement.getAttribute("data-label") === "category-letter-select") keyElement.blur();
  if (keyElement.getAttribute("data-label") === "subcategory-title-input") keyElement.blur();
  if (keyElement.getAttribute("data-label") === "subcategory-letter-input") keyElement.blur();
  if (keyElement.getAttribute("data-label") === "new-subcategory-input") await runAddSubcategory(keyElement);

  return true;
};

const runAdminPicSelectorKey = async (event, keyType) => {
  if (event.key === "Escape") {
    event.preventDefault();
    closeAdminPicSelector();
    document.getElementById("product-pic-selector-trigger")?.focus();
    return true;
  }
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    if (keyType === "product-pic-selector-trigger") toggleAdminPicSelector();
    if (keyType === "product-pic-selector-option") moveAdminPicSelectorFocus(event.target, event.key === "ArrowDown" ? 1 : -1);
    return true;
  }
  if (event.key !== "Enter" && event.key !== " ") return false;
  event.preventDefault();
  if (keyType === "product-pic-selector-trigger") toggleAdminPicSelector();
  if (keyType === "product-pic-selector-option") await selectAdminProductByPic(event.target.getAttribute("data-product-id"));
  return true;
};

//FIX, standardize like others
export const changeHandler = async (e) => {
  const changeElement = e.target;
  const changeId = changeElement.id;
  const changeType = changeElement.getAttribute("data-label");

  // console.log("CHANGE HANDLER");
  // console.dir(changeElement);
  // console.log("CHANGE ID");
  // console.log(changeId);
  // console.log("CHANGE TYPE");
  // console.log(changeType);

  // Newsletter image file input
  if (changeId === "newsletter-image-file-input" || changeId === "edit-newsletter-image-file-input") {
    await runNewsletterImageUpload(changeElement);
    return true;
  }

  // Slot-based upload (multi-image products)
  if (changeElement.classList.contains("pic-file-input")) {
    const pic = e.target.files[0];
    if (!pic) return null;
    await runSlotUploadPic(changeElement);
    return true;
  }

  // Status select color change
  if (changeType === "display-card" || changeType === "sold-card" || changeType === "can-ship-card") await runChangeStatusCard(changeElement);

  //entity selector
  if (changeId === "entity-type-selector") await runEntityTypeChange(changeElement);

  //Product selector
  if (changeId === "product-selector") await changeAdminProductSelector(changeElement);
  if (changeId === "edit-product-filter") await changeAdminProductFilter(changeElement);
  if (changeId === "edit-product-sub-filter") await changeAdminProductSubFilter(changeElement);

  //Product type -> auto-fill next product code
  // Subcategory list first: the code prefill awaits a fetch, and the old category's list must not stay pickable meanwhile
  if (changeId === "product-type") populateSubcategorySelect("add", "");
  if (changeId === "product-type") prefillDefaultDescription();
  if (changeId === "product-type") await prefillNextProductCode("add");
  if (changeId === "edit-product-type") resetEditSubcategory(changeElement);
  if (changeId === "edit-product-type") await changeEditProductType(changeElement);
  // A lettered subcategory has its own code prefix, so picking one re-suggests the code
  if (changeId === "product-sub-type") prefillDefaultDescription();
  if (changeId === "product-sub-type") await prefillNextProductCode("add");
  if (changeId === "edit-product-sub-type") await changeEditProductSubType(changeElement);

  //Category name + letter picker in the Edit Categories modal
  if (changeType === "category-title-input") await runRenameCategory(changeElement);
  if (changeType === "category-description-input") await runSaveCategoryDescription(changeElement);
  if (changeType === "default-description-input") await runSaveDefaultDescription(changeElement);
  if (changeType === "category-letter-select") await runChangeCategoryLetter(changeElement);
  if (changeType === "subcategory-title-input") await runRenameSubcategory(changeElement);
  if (changeType === "subcategory-letter-input") await runChangeSubcategoryLetter(changeElement);

  if (changeId === "event-selector") await changeAdminEventSelector(changeElement);
  if (changeId === "newsletter-archive-selector") await changeAdminNewsletterSelector(changeElement);

  if (changeType === "newsletter-select") runNewsletterSelect(changeElement);
};

const debouncedCheckoutZipShipping = debounce(runCalculateShippingCheckout);
const debouncedCartZipShipping = debounce(runCalculateShipping);

export const inputHandler = async (e) => {
  const inputElement = e.target;
  const inputId = inputElement.id;
  const label = inputElement.getAttribute('data-label');

  // console.log("INPUT HANDLER");
  // console.log(inputId);

  // Debounced shipping calculation when typing in checkout zip field
  if (inputId === "zip") {
    await debouncedCheckoutZipShipping();
  }

  // Debounced shipping calculation when typing in cart zip field
  if (inputId === "cart-shipping-zip-input") {
    await debouncedCartZipShipping();
  }

  // Auto-generate URL slug from admin product name field
  if (label === 'admin-product-name-input') {
    const slugInput = document.getElementById('url-name');
    if (slugInput) slugInput.value = generateSlug(e.target.value);
  }
};

if (authElement) {
  authElement.addEventListener("click", clickHandler);
  authElement.addEventListener("keydown", keyHandler);
}

if (displayElement) {
  displayElement.addEventListener("click", clickHandler);
  displayElement.addEventListener("keydown", keyHandler);
  displayElement.addEventListener("touchstart", mainPicTouchStartHandler, { passive: true });
  displayElement.addEventListener("touchend", mainPicTouchEndHandler);
  displayElement.addEventListener("touchcancel", mainPicTouchCancelHandler);
  displayElement.addEventListener("mousedown", mainPicMouseDownHandler);
  document.addEventListener("mouseup", mainPicMouseUpHandler);
}

// Category row drag-to-reorder: mousedown/touchstart arm the drag on the handle,
// mousemove/touchmove reposition the row, mouseup/touchend drop + persist it.
const categoryDragMouseDownHandler = (e) => {
  if (e.button !== 0) return; // right/middle button mouseups can be eaten by native menus, stranding the drag state
  if (e.target.getAttribute("data-label") !== "category-drag-handle") return;

  e.preventDefault(); // suppress text selection while dragging the row
  startCategoryDrag(e.target);
};

const categoryDragMouseMoveHandler = (e) => {
  moveCategoryDrag(e.clientY); // no-op unless a drag is armed
};

const categoryDragMouseUpHandler = async () => {
  await endCategoryDrag(); // no-op unless a drag is armed
};

const categoryDragTouchStartHandler = (e) => {
  if (e.target.getAttribute("data-label") !== "category-drag-handle") return;
  startCategoryDrag(e.target);
};

const categoryDragTouchMoveHandler = (e) => {
  if (!document.querySelector(".category-item.dragging")) return; // not dragging: let the modal scroll normally
  e.preventDefault();
  moveCategoryDrag(e.changedTouches[0].clientY);
};

const categoryDragTouchEndHandler = async () => {
  await endCategoryDrag(); // no-op unless a drag is armed
};

const categoryDragTouchCancelHandler = () => {
  cancelCategoryDrag(); // no-op unless a drag is armed
};

if (adminElement) {
  adminElement.addEventListener("click", clickHandler);
  adminElement.addEventListener("keydown", keyHandler);
  adminElement.addEventListener("change", changeHandler);
  adminElement.addEventListener("input", inputHandler);
  adminElement.addEventListener("mousedown", categoryDragMouseDownHandler);
  adminElement.addEventListener("touchstart", categoryDragTouchStartHandler, { passive: true });
  adminElement.addEventListener("touchmove", categoryDragTouchMoveHandler, { passive: false });
  adminElement.addEventListener("touchend", categoryDragTouchEndHandler);
  adminElement.addEventListener("touchcancel", categoryDragTouchCancelHandler);
  document.addEventListener("mousemove", categoryDragMouseMoveHandler);
  document.addEventListener("mouseup", categoryDragMouseUpHandler);
  // adminElement.addEventListener("click", overlayClickHandler);
}

const touchStartHandler = (e) => {
  if (!e.target.closest(".product-carousel")) return;
  touchStartX = e.changedTouches[0].clientX;
};

function mainPicTouchStartHandler(e) {
  const panel = e.target.closest(".split-image-rotating");
  if (!panel) return;

  mainPicTouchStartX = e.changedTouches[0].clientX;
  mainPicTouchPanel = panel;
}

async function mainPicTouchEndHandler(e) {
  if (mainPicTouchStartX === null || !mainPicTouchPanel) return;

  const deltaX = e.changedTouches[0].clientX - mainPicTouchStartX;
  const panel = mainPicTouchPanel;
  mainPicTouchStartX = null;
  mainPicTouchPanel = null;
  if (Math.abs(deltaX) < 30) return;

  swipeHandled = true;
  recentTouchSwipe = true;
  setTimeout(() => { recentTouchSwipe = false; }, 500);
  await rotateMainPic(panel, deltaX < 0 ? "next" : "prev", true);
}

function mainPicTouchCancelHandler() {
  mainPicTouchStartX = null;
  mainPicTouchPanel = null;
}

function mainPicMouseDownHandler(e) {
  if (e.button !== 0) return; // right/middle button mouseups can be eaten by native menus, stranding the drag state
  if (recentTouchSwipe) return;
  const panel = e.target.closest(".split-image-rotating");
  if (!panel) return;

  e.preventDefault(); // panels are <a> elements; suppress native link drag + text selection during the gesture
  mainPicMouseStartX = e.clientX;
  mainPicMousePanel = panel;
}

async function mainPicMouseUpHandler(e) {
  if (mainPicMouseStartX === null || !mainPicMousePanel) return;

  const deltaX = e.clientX - mainPicMouseStartX;
  const panel = mainPicMousePanel;
  mainPicMouseStartX = null;
  mainPicMousePanel = null;
  if (Math.abs(deltaX) < 30) return;

  swipeHandled = true;
  await rotateMainPic(panel, deltaX < 0 ? "next" : "prev", true);
}

const touchEndHandler = (e) => {
  if (touchStartX === null) return;
  const carousel = e.target.closest(".product-carousel");
  if (!carousel) { touchStartX = null; return; }
  const deltaX = e.changedTouches[0].clientX - touchStartX;
  touchStartX = null;
  if (Math.abs(deltaX) < 30) return;
  swipeHandled = true;
  recentTouchSwipe = true;
  setTimeout(() => { recentTouchSwipe = false; }, 500);
  advanceCarousel(carousel, deltaX < 0 ? "next" : "prev");
};

const mouseDownHandler = (e) => {
  if (e.button !== 0) return; // right/middle button mouseups can be eaten by native menus, stranding the drag state
  if (recentTouchSwipe) return;
  const carousel = e.target.closest(".product-carousel");
  if (!carousel) return;
  if (e.target.closest(".carousel-arrow") || e.target.closest(".carousel-dot")) return;
  mouseStartX = e.clientX;
  mouseDragCarousel = carousel;
};

const mouseUpHandler = (e) => {
  if (mouseStartX === null) return;
  const startX = mouseStartX;
  const carousel = mouseDragCarousel;
  mouseStartX = null;
  mouseDragCarousel = null;
  if (!carousel) return;
  const deltaX = e.clientX - startX;
  if (Math.abs(deltaX) < 30) return;
  swipeHandled = true;
  advanceCarousel(carousel, deltaX < 0 ? "next" : "prev");
};

// A mousedown's matching mouseup is lost when focus is stolen mid-drag (tab switch, Alt+Tab, dialogs);
// clear the armed drag state so the next unrelated mouseup can't fire a bogus swipe and swallow a click
const mouseDragCancelHandler = () => {
  mainPicMouseStartX = null;
  mainPicMousePanel = null;
  mouseStartX = null;
  mouseDragCarousel = null;
  cancelCategoryDrag();
};

window.addEventListener("blur", mouseDragCancelHandler);
document.addEventListener("visibilitychange", mouseDragCancelHandler);

if (productsElement) {
  productsElement.addEventListener("click", clickHandler);
  productsElement.addEventListener("keydown", keyHandler);
  productsElement.addEventListener("change", changeHandler);
  productsElement.addEventListener("touchstart", touchStartHandler, { passive: true });
  productsElement.addEventListener("touchend", touchEndHandler);
  productsElement.addEventListener("mousedown", mouseDownHandler);
  document.addEventListener("mouseup", mouseUpHandler);
}

if (eventsElement) {
  eventsElement.addEventListener("click", clickHandler);
  eventsElement.addEventListener("touchstart", touchStartHandler, { passive: true });
  eventsElement.addEventListener("touchend", touchEndHandler);
  eventsElement.addEventListener("mousedown", mouseDownHandler);
  document.addEventListener("mouseup", mouseUpHandler);
}

if (newsletterElement) {
  newsletterElement.addEventListener("change", changeHandler);
  newsletterElement.addEventListener("click", clickHandler);
}

if (contactElement) {
  contactElement.addEventListener("click", clickHandler);
  contactElement.addEventListener("keydown", keyHandler);
  contactElement.addEventListener("change", changeHandler);
}

if (aboutElement) {
  aboutElement.addEventListener("click", clickHandler);
}

if (cartElement) {
  cartElement.addEventListener("click", clickHandler);
  cartElement.addEventListener("input", inputHandler);
}

if (checkoutElement) {
  checkoutElement.addEventListener("click", clickHandler);
  checkoutElement.addEventListener("input", inputHandler);
}

window.addEventListener('popstate', async () => {
  const modal = document.querySelector('.product-detail-overlay');
  if (modal) await closeProductDetailModal(false);
});
