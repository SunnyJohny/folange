
// src/config/folangePaths.js

export const FOLANGE_STORE_ID = "folange";

export const FOLANGE_ROOT_PATH = Object.freeze([
  "folange",
  "main",
]);

// ============================================================
// CLOUDINARY MEDIA STORAGE
// ============================================================

// Preserve existing product image path.
export const FOLANGE_MEDIA_ROOT = "folange/cookingitems";

export const FOLANGE_SPA_MEDIA_ROOT =
  "folange/spa-treatments";

export const FOLANGE_SERVICES_MEDIA_ROOT =
  "folange/beauty-services";

// ============================================================
// SYNCHRONIZATION EVENTS
// ============================================================

export const FOLANGE_SHIPMENT_EVENT =
  "folange-shipment-sync";

export const FOLANGE_SPA_EVENT =
  "folange-spa-sync";

export const FOLANGE_SERVICES_EVENT =
  "folange-services-sync";

export const FOLANGE_BOOKING_EVENT =
  "folange-booking-sync";

// ============================================================
// BROWSER STORAGE
// ============================================================

export const FOLANGE_BROWSER_KEYS = Object.freeze({
  // Existing storage keys
  cart: "folange_cart",
  wishlist: "folange_local_wishlist_ids",
  visitor: "folange_visitor_id",

  productsCache: "folange_cookingitems_cache",
  productsCacheTime: "folange_cookingitems_cache_time",

  // Spa catalogue
  spaCache: "folange_spa_cache",
  spaCacheTime: "folange_spa_cache_time",

  // Beauty services catalogue
  servicesCache: "folange_services_cache",
  servicesCacheTime: "folange_services_cache_time",

  // Booking checkout
  bookingDraft: "folange_booking_draft",
  bookingCheckoutPayload: "folange_booking_checkout_payload",
});

// ============================================================
// CACHE CONFIGURATION
// ============================================================

// Five-minute catalogue cache.
// Payment and appointment availability must use verified
// server data rather than cached catalogue information.

export const FOLANGE_CATALOGUE_CACHE_TTL =
  5 * 60 * 1000;

// ============================================================
// COLLECTION NAMES
// ============================================================

export const FOLANGE_COLLECTIONS = Object.freeze({
  products: "cookingitems",
  users: "users",
  orders: "orders",

  spa: "spaTreatments",
  services: "beautyServices",

  bookings: "bookings",
  availability: "availability",

  gallery: "gallery",
  courses: "courses",
  notes: "notes",
  settings: "settings",

  paystackAssignments: "paystackDvaAssignments",
  paystackTransactions: "paystack_transactions",
});

// ============================================================
// CHECKOUT MODES
// ============================================================

export const FOLANGE_CHECKOUT_MODES = Object.freeze({
  ORDER: "order",
  SHIPMENT: "shipment",
  BALANCE: "balance",

  BOOKING: "booking",
  BOOKING_BALANCE: "booking-balance",
});

// ============================================================
// BOOKING TYPES
// ============================================================

export const FOLANGE_BOOKING_TYPES = Object.freeze({
  SPA: "spa",
  SERVICE: "service",
});

export const FOLANGE_BOOKING_STATUSES = Object.freeze({
  PENDING_PAYMENT: "Pending Payment",
  CONFIRMED: "Confirmed",
  RESCHEDULED: "Rescheduled",
  CHECKED_IN: "Checked In",
  IN_PROGRESS: "In Progress",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  NO_SHOW: "No Show",
  EXPIRED: "Expired",
});

export const FOLANGE_BOOKING_PAYMENT_STATUSES = Object.freeze({
  PENDING: "pending",
  PARTIAL: "partial",
  PAID: "paid",
  FAILED: "failed",
  REFUNDED: "refunded",
});

export const FOLANGE_BOOKING_TIMEZONE = "Africa/Lagos";

// ============================================================
// VALIDATE PATH SEGMENTS
// ============================================================

const validateSegment = (value, label) => {
  if (
    typeof value !== "string" ||
    !value ||
    value.trim() !== value ||
    value.includes("/")
  ) {
    throw new Error(`Invalid FOLANGE ${label}.`);
  }

  return value;
};

// ============================================================
// GENERAL FIRESTORE PATHS
// ============================================================

export const folangeCollectionPath = (name) => [
  ...FOLANGE_ROOT_PATH,
  validateSegment(name, "collection name"),
];

export const folangeDocumentPath = (name, id) => [
  ...folangeCollectionPath(name),
  validateSegment(id, "document ID"),
];

// ============================================================
// EXISTING BEAUTY STORE PRODUCTS
// ============================================================

export const folangeProductPath = (id) =>
  folangeDocumentPath("cookingitems", id);

// ============================================================
// EXISTING USER PROFILES
// ============================================================

export const folangeUserPath = (uid) =>
  folangeDocumentPath("users", uid);

// ============================================================
// EXISTING PRODUCT ORDERS
// ============================================================

// folange/main/users/{uid}/orders

export const folangeUserOrdersPath = (uid) => [
  ...folangeUserPath(uid),
  "orders",
];

// folange/main/users/{uid}/orders/{orderId}

export const folangeUserOrderPath = (uid, orderId) => [
  ...folangeUserOrdersPath(uid),
  validateSegment(orderId, "order ID"),
];

// ============================================================
// SPA TREATMENTS
// ============================================================

// folange/main/spaTreatments

export const folangeSpaCollectionPath = () =>
  folangeCollectionPath(FOLANGE_COLLECTIONS.spa);

// folange/main/spaTreatments/{treatmentId}

export const folangeSpaTreatmentPath = (id) =>
  folangeDocumentPath(FOLANGE_COLLECTIONS.spa, id);

// ============================================================
// BEAUTY SERVICES
// ============================================================

// folange/main/beautyServices

export const folangeServicesCollectionPath = () =>
  folangeCollectionPath(FOLANGE_COLLECTIONS.services);

// folange/main/beautyServices/{serviceId}

export const folangeServicePath = (id) =>
  folangeDocumentPath(FOLANGE_COLLECTIONS.services, id);

// ============================================================
// CUSTOMER BOOKINGS
// ============================================================

// folange/main/users/{uid}/bookings

export const folangeUserBookingsPath = (uid) => [
  ...folangeUserPath(uid),
  FOLANGE_COLLECTIONS.bookings,
];

// folange/main/users/{uid}/bookings/{bookingId}

export const folangeUserBookingPath = (uid, bookingId) => [
  ...folangeUserBookingsPath(uid),
  validateSegment(bookingId, "booking ID"),
];

// Booking helper aliases.
// A customer UID is mandatory because bookings belong to users.

export const folangeBookingsCollectionPath = (uid) =>
  folangeUserBookingsPath(uid);

export const folangeBookingPath = (uid, bookingId) =>
  folangeUserBookingPath(uid, bookingId);

// ============================================================
// BOOKING CATALOGUE RESOLUTION
// ============================================================

export const folangeBookableItemPath = (type, itemId) => {
  if (type === FOLANGE_BOOKING_TYPES.SPA) {
    return folangeSpaTreatmentPath(itemId);
  }

  if (type === FOLANGE_BOOKING_TYPES.SERVICE) {
    return folangeServicePath(itemId);
  }

  throw new Error("Invalid Folange booking type.");
};

// ============================================================
// APPOINTMENT AVAILABILITY
// ============================================================

export const folangeAvailabilityCollectionPath = () =>
  folangeCollectionPath(FOLANGE_COLLECTIONS.availability);

export const folangeAvailabilityPath = (slotId) =>
  folangeDocumentPath(
    FOLANGE_COLLECTIONS.availability,
    slotId
  );

// ============================================================
// EXISTING ORDER PATH VALIDATION
// ============================================================

// Preserve the original product order validator.

export const isFolangeOrderPath = (path) => {
  if (typeof path !== "string") {
    return false;
  }

  const parts = path.split("/");

  return (
    parts.length === 6 &&
    parts.every((part) => part && part.trim() === part) &&
    parts[0] === FOLANGE_STORE_ID &&
    parts[1] === "main" &&
    parts[2] === "users" &&
    parts[4] === "orders"
  );
};

// ============================================================
// BOOKING PATH VALIDATION
// ============================================================

// Only accept:
// folange/main/users/{uid}/bookings/{bookingId}

export const isFolangeBookingPath = (path) => {
  if (typeof path !== "string") {
    return false;
  }

  const parts = path.split("/");

  return (
    parts.length === 6 &&
    parts.every((part) => part && part.trim() === part) &&
    parts[0] === FOLANGE_STORE_ID &&
    parts[1] === "main" &&
    parts[2] === "users" &&
    parts[4] === FOLANGE_COLLECTIONS.bookings
  );
};

// ============================================================
// UNIFIED PAYMENT DOCUMENT RESOLUTION
// ============================================================

export const isFolangePaymentDocumentPath = (path) =>
  isFolangeOrderPath(path) ||
  isFolangeBookingPath(path);

export const getFolangeTransactionType = (path) => {
  if (isFolangeOrderPath(path)) {
    return "order";
  }

  if (isFolangeBookingPath(path)) {
    return "booking";
  }

  return null;
};

export const getFolangeTransactionDetails = (path) => {
  const type = getFolangeTransactionType(path);

  if (!type) {
    return null;
  }

  const parts = path.split("/");

  return {
    storeId: FOLANGE_STORE_ID,
    type,
    userId: parts[3],
    collection: parts[4],
    documentId: parts[5],
    path,
  };
};

// ============================================================
// UNIFIED CHECKOUT PATH
// ============================================================

export const folangeCheckoutDocumentPath = (
  uid,
  documentId,
  mode = FOLANGE_CHECKOUT_MODES.ORDER
) => {
  switch (mode) {
    case FOLANGE_CHECKOUT_MODES.BOOKING:
    case FOLANGE_CHECKOUT_MODES.BOOKING_BALANCE:
      return folangeUserBookingPath(uid, documentId);

    case FOLANGE_CHECKOUT_MODES.ORDER:
    case FOLANGE_CHECKOUT_MODES.SHIPMENT:
    case FOLANGE_CHECKOUT_MODES.BALANCE:
      return folangeUserOrderPath(uid, documentId);

    default:
      throw new Error("Invalid Folange checkout mode.");
  }
};
