







// netlify/functions/paystack-create-dva.js
const crypto = require("crypto");
 
const PAYSTACK_BASE_URL = "https://api.paystack.co";
 
let admin = null;
 
// ============================================================
 
// RESPONSE HELPER
 
// ============================================================
 
const jsonResponse = (statusCode, body) => ({
 
  statusCode,
 
  headers: {
 
    "Content-Type": "application/json",
 
    "Access-Control-Allow-Origin": "*",
 
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
 
    "Access-Control-Allow-Methods": "POST, OPTIONS",
 
  },
 
  body: JSON.stringify(body),
 
});
 
// ============================================================
 
// GENERAL HELPERS
 
// ============================================================
 
const cleanString = (value) => {
 
  if (value === undefined || value === null) return "";
 
  return String(value).trim();
 
};
 
const normalizeEmail = (value) => {
 
  return cleanString(value).toLowerCase();
 
};
 
const normalizeNigerianPhone = (value) => {
 
  let phone = cleanString(value).replace(/\s+/g, "");
 
  phone = phone.replace(/[-()]/g, "");
 
  // 08012345678 -> +2348012345678
 
  if (/^0\d{10}$/.test(phone)) {
 
    return `+234${phone.slice(1)}`;
 
  }
 
  // 2348012345678 -> +2348012345678
 
  if (/^234\d{10}$/.test(phone)) {
 
    return `+${phone}`;
 
  }
 
  // Already international
 
  if (/^\+234\d{10}$/.test(phone)) {
 
    return phone;
 
  }
 
  return phone;
 
};
 
const isValidEmail = (email) => {
 
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
 
};
 
const isValidNigerianPhone = (phone) => {
 
  return /^\+234\d{10}$/.test(phone);
 
};
 
const toNumberAmount = (value) => {
 
  if (value === undefined || value === null) return 0;
 
  if (typeof value === "number") {
 
    return Number.isFinite(value) ? value : 0;
 
  }
 
  const parsed = Number(
 
    String(value)
 
      .replace(/,/g, "")
 
      .trim()
 
  );
 
  return Number.isFinite(parsed) ? parsed : 0;
 
};
 
const roundAmount = (value) => {
 
  const amount = toNumberAmount(value);
 
  return Math.round(amount * 100) / 100;
 
};
 
const safeDocId = (value) => {
 
  return crypto
 
    .createHash("sha256")
 
    .update(String(value || ""))
 
    .digest("hex");
 
};
 
// ============================================================
 
// FIREBASE ADMIN
 
//
 
// Same environment variable structure already used by
 
// query-inflow\\\\.js.
 
//
 
// FIREBASE_PROJECT_ID
 
// FIREBASE_CLIENT_EMAIL
 
// FIREBASE_PRIVATE_KEY
 
// ============================================================
 
function initFirebaseAdminIfAvailable() {
 
  try {
 
    const projectId = process.env.FIREBASE_PROJECT_ID;
 
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
 
    let privateKey = process.env.FIREBASE_PRIVATE_KEY;
 
    if (!projectId || !clientEmail || !privateKey) {
 
      return null;
 
    }
 
    if (!admin) {
 
      admin = require("firebase-admin");
 
    }
 
    if (admin.apps?.length) {
 
      return admin;
 
    }
 
    // Normalize the Netlify environment value without changing the key material.
 
    // Values may be raw PEM, quoted PEM, or JSON-escaped PEM containing \\\n.
 
    privateKey = String(privateKey).trim();
    if (privateKey.startsWith('"') && privateKey.endsWith('"')) {
      try {
        privateKey = JSON.parse(privateKey);
      } catch {
        privateKey = privateKey.slice(1, -1);
      }
    } else if (privateKey.startsWith("'") && privateKey.endsWith("'")) {
      privateKey = privateKey.slice(1, -1);
    }
    privateKey = String(privateKey)
      .replace(/\\r\\n/g, "\n")
      .replace(/\\n/g, "\n")
      .replace(/\r\n?/g, "\n")
      .trim();
 
 
 
    // A presence check is not sufficient: validate the actual key offline
 
    // before passing it to firebase-admin. Never log key contents.
 
    if (
 
      !privateKey.startsWith("-----BEGIN PRIVATE KEY-----") ||
 
      !privateKey.endsWith("-----END PRIVATE KEY-----")
 
    ) {
 
      console.warn("Firebase Admin init failed: private key has invalid PEM delimiters.");
 
      return null;
 
    }
 
    try {
 
      crypto.createPrivateKey({ key: privateKey, format: "pem" });
 
    } catch {
 
      console.warn("Firebase Admin init failed: private key PEM could not be decoded. Recopy the matching service-account private_key value into Netlify.");
 
      return null;
 
    }
 
 
 
    admin.initializeApp({
 
      credential: admin.credential.cert({
 
        projectId,
 
        clientEmail,
 
        privateKey,
 
      }),
 
    });
 
    return admin;
 
  } catch (error) {
 
    console.warn(
 
      "Firebase Admin init failed:",
 
      error?.message || error
 
    );
 
    return null;
 
  }
 
}
 
// ============================================================
 
// PAYMENT SECTION HELPERS
 
//
 
// Existing Folange Beauty Spa structure:
 
//
 
// order
 
//   -> payment
 
//
 
// shipment
 
//   -> shipmentPayment.payment
 
//
 
// balance
 
//   -> balancePayment.payment
 
// ============================================================
 
function getPaymentForMode(order, mode) {
 
  if (mode === "shipment") {
 
    return order?.shipmentPayment?.payment || {};
 
  }
 
  if (mode === "balance") {
 
    return order?.balancePayment?.payment || {};
 
  }
 
  return order?.payment || {};
 
}
 
function getSectionForMode(order, mode) {
 
  if (mode === "shipment") {
 
    return order?.shipmentPayment || {};
 
  }
 
  if (mode === "balance") {
 
    return order?.balancePayment || {};
 
  }
 
  return order || {};
 
}
 
function getPaidTotalForMode(order, mode) {
 
  const payment = getPaymentForMode(order, mode);
 
  const section = getSectionForMode(order, mode);
 
  const values = [section?.amountPaid, payment?.amountPaid, payment?.inflow?.paidTotal, payment?.inflow?.amount, payment?.inflow?.amountPaid, payment?.inflow?.["amount paid"]].map(toNumberAmount).filter((v) => Number.isFinite(v) && v >= 0);
 
  return values.length ? Math.max(...values) : 0;
 
}
 
function getObligationTotalForMode(order, mode) {
  const payment = getPaymentForMode(order, mode);
  const section = getSectionForMode(order, mode);
  const candidates = mode === "order"
    ? [order?.payableTotal, payment?.payableTotal, payment?.amount, payment?.inflow?.expected]
    : [section?.payableTotal, section?.amount, payment?.payableTotal,
       payment?.amount, payment?.inflow?.expected];
  const values = candidates.map(toNumberAmount).filter((value) =>
    Number.isFinite(value) && value > 0
  );
  if (values.length) return Math.max(...values);
 
  if (mode !== "balance") return 0;
 
  // Legacy Folange orders can have a verified PART payment but no balancePayment
  // section: an older OrdersTable wrote that section to root users/... while
  // the real order lives at folange/main/users/{uid}/orders/{orderId}.
  // Reconstruct the cumulative balance obligation from the REAL order only.
  const mainPayment = order?.payment || {};
  const goodsTotal = Math.max(0, ...[
    order?.payableTotal, mainPayment?.payableTotal,
    mainPayment?.amount, mainPayment?.inflow?.expected,
  ].map(toNumberAmount));
  const mainPaid = Math.max(0, ...[
    mainPayment?.amountPaid, mainPayment?.inflow?.paidTotal,
    mainPayment?.inflow?.amountNormalized, mainPayment?.inflow?.amount,
    mainPayment?.inflow?.amountPaid, mainPayment?.inflow?.["amount paid"],
  ].map(toNumberAmount));
  // A balance payment requires a genuine previously recorded goods payment.
  // Never manufacture an obligation for a zero-paid or already-paid order.
  if (goodsTotal <= 0 || mainPaid <= 0 || mainPaid >= goodsTotal) return 0;
  return Math.max(0, goodsTotal - mainPaid);
}
 
// BUILD FIRESTORE PATCH
 
// ============================================================
 
function buildPendingPaymentPatch({
 
  order,
 
  mode,
 
  paymentReference,
 
  amount,
 
  obligationTotal,
 
  outstandingBefore,
 
  email,
 
  phone,
 
  preferredBank,
 
  assignmentKey,
 
  serverTimestamp,
 
}) {
 
  const existingPayment = getPaymentForMode(order, mode);
 
  const existingSection = getSectionForMode(order, mode);
 
  const paystackPayment = {
 
    ...existingPayment,
 
    provider: "PAYSTACK_DVA",
 
              environment: "live",
 
    paymentReference:
 
      paymentReference ||
 
      existingPayment?.paymentReference ||
 
      existingPayment?.reference ||
 
      null,
 
    reference:
 
      paymentReference ||
 
      existingPayment?.reference ||
 
      existingPayment?.paymentReference ||
 
      null,
 
    amount: obligationTotal,
 
    expectedAmount: obligationTotal,
 
    state: "assignment_pending",
 
    status: "assignment_pending",
 
    paystack: {
 
      ...(existingPayment?.paystack || {}),
 
      assignmentKey,
 
      paymentIntentAmount: amount,
 
      obligationTotal,
 
      outstandingBefore,
 
      assignmentStatus: "pending",
 
      email,
 
      phone,
 
      preferredBank,
 
      customerId: null,
 
      customerCode: null,
 
      dedicatedAccountId: null,
 
      accountNumber: null,
 
      accountName: null,
 
      bankName: null,
 
      bankSlug: null,
 
      currency: "NGN",
 
      assigned: false,
 
      active: false,
 
      requestedAt: serverTimestamp,
 
      assignedAt: null,
 
      lastWebhookEvent: null,
 
    },
 
  };
 
  if (mode === "shipment") {
 
    return {
 
      shipmentPayment: {
 
        ...existingSection,
 
        enabled: true,
 
        state: "assignment_pending",
 
        payment: paystackPayment,
 
      },
 
    };
 
  }
 
  if (mode === "balance") {
 
    return {
 
      balancePayment: {
 
        ...existingSection,
 
        enabled: true,
 
        state: "assignment_pending",
 
        payment: paystackPayment,
 
      },
 
    };
 
  }
 
  return {
 
    payment: paystackPayment,
 
  };
 
}
 
// ============================================================
 
// NETLIFY FUNCTION
 
// ============================================================
 
exports.handler = async (event) => {
 
  // ==========================================================
 
  // CORS PREFLIGHT
 
  // ==========================================================
 
  if (event.httpMethod === "OPTIONS") {
 
    return {
 
      statusCode: 204,
 
      headers: {
 
        "Access-Control-Allow-Origin": "*",
 
        "Access-Control-Allow-Headers":
 
          "Content-Type, Authorization",
 
        "Access-Control-Allow-Methods":
 
          "POST, OPTIONS",
 
      },
 
      body: "",
 
    };
 
  }
 
  // ==========================================================
 
  // METHOD GUARD
 
  // ==========================================================
 
  if (event.httpMethod !== "POST") {
 
    return jsonResponse(405, {
 
      success: false,
 
      message: "Method not allowed. Use POST.",
 
    });
 
  }
 
  // ==========================================================
 
  // PAYSTACK SECRET KEY
 
  // ==========================================================
 
  // Netlify Functions read runtime values from the Netlify UI/CLI/API,
 
  // not from React .env or environment entries in netlify.toml.
 
  // Use ONLY Folange's key: never fall back to another store's Paystack key.
 
  const secretKey = cleanString(process.env.FOLANGE_PAYSTACK_SECRET_KEY);
 
  const secretKeyPresent = secretKey.length > 0;
 
  const secretKeyIsLive = secretKey.startsWith("sk_live_");
 
  const secretKeyIsTest = secretKey.startsWith("sk_test_");
 
 
 
  // Safe diagnostics: do NOT log any part of the secret key.
 
  console.info("FOLANGE_PAYSTACK_CONFIG", {
 
    keyPresent: secretKeyPresent,
 
    livePrefix: secretKeyIsLive,
 
    testPrefix: secretKeyIsTest,
 
    firebaseProjectPresent: Boolean(process.env.FIREBASE_PROJECT_ID),
 
    firebaseEmailPresent: Boolean(process.env.FIREBASE_CLIENT_EMAIL),
 
    firebasePrivateKeyPresent: Boolean(process.env.FIREBASE_PRIVATE_KEY),
 
  });
 
 
 
  if (!secretKeyPresent) {
 
    return jsonResponse(503, {
 
      success: false,
 
      code: "FOLANGE_PAYSTACK_SECRET_MISSING",
 
      message: "Folange Paystack live key is missing from Netlify Functions runtime. Set FOLANGE_PAYSTACK_SECRET_KEY in the production Functions scope and redeploy.",
 
    });
 
  }
 
  if (!secretKeyIsLive) {
 
    return jsonResponse(503, {
 
      success: false,
 
      code: "FOLANGE_PAYSTACK_LIVE_KEY_REQUIRED",
 
      message: secretKeyIsTest
 
        ? "Folange checkout is in LIVE mode, but Netlify has a Paystack TEST key. Configure a real sk_live_ key and redeploy."
 
        : "Netlify has a malformed Folange Paystack key. Check for quotes, spaces or an incorrect value, then redeploy.",
 
    });
 
  }
 
  // ==========================================================
 
  // PARSE REQUEST BODY
 
  // ==========================================================
 
  let body;
 
  try {
 
    body = JSON.parse(event.body || "{}");
 
  } catch (error) {
 
    return jsonResponse(400, {
 
      success: false,
 
      message: "Invalid request body.",
 
    });
 
  }
 
  // ==========================================================
 
  // CUSTOMER DETAILS
 
  // ==========================================================
 
  const email = normalizeEmail(body?.email);
 
  const firstName = cleanString(
 
    body?.firstName ||
 
      body?.first_name
 
  );
 
  const middleName = cleanString(
 
    body?.middleName ||
 
      body?.middle_name
 
  );
 
  const lastName = cleanString(
 
    body?.lastName ||
 
      body?.last_name
 
  );
 
  const phone = normalizeNigerianPhone(
 
    body?.phone ||
 
      body?.phoneNumber ||
 
      body?.phone_number
 
  );
 
  // ==========================================================
 
  // PAYSTACK PROVIDER
 
  // ==========================================================
 
  // Bank slug must be a value actually available to this Paystack merchant.
 
  // Checkout currently requests titan-paystack in live mode. Confirm it with
 
  // GET /.netlify/functions/paystack-fetch-providers before accepting payments.
 
  const preferredBank = cleanString(body?.preferredBank || "titan-paystack");
 
  // ==========================================================
 
  // FOLANGE BEAUTY SPA PAYMENT IDENTITY
 
  // ==========================================================
 
  const userId = cleanString(body?.userId);
 
  const orderId = cleanString(body?.orderId);
 
  const suppliedOrderPath = cleanString(
 
    body?.orderPath
 
  );
 
  const paymentMode = cleanString(
 
    body?.paymentMode ||
 
      body?.mode ||
 
      "order"
 
  ).toLowerCase();
 
  const paymentReference = cleanString(
 
    body?.paymentReference ||
 
      body?.reference
 
  );
 
  const amount = roundAmount(body?.amount);
 
  // ==========================================================
 
  // BASIC CUSTOMER VALIDATION
 
  // ==========================================================
 
  if (!email) {
 
    return jsonResponse(400, {
 
      success: false,
 
      message: "Customer email is required.",
 
    });
 
  }
 
  if (!isValidEmail(email)) {
 
    return jsonResponse(400, {
 
      success: false,
 
      message: "Customer email is invalid.",
 
    });
 
  }
 
  if (!firstName) {
 
    return jsonResponse(400, {
 
      success: false,
 
      message:
 
        "Customer first name is required.",
 
    });
 
  }
 
  if (!lastName) {
 
    return jsonResponse(400, {
 
      success: false,
 
      message:
 
        "Customer last name is required.",
 
    });
 
  }
 
  if (!phone) {
 
    return jsonResponse(400, {
 
      success: false,
 
      message:
 
        "Customer phone number is required.",
 
    });
 
  }
 
  if (!isValidNigerianPhone(phone)) {
 
    return jsonResponse(400, {
 
      success: false,
 
      message:
 
        "Please provide a valid Nigerian phone number.",
 
    });
 
  }
 
  if (!preferredBank) {
 
    return jsonResponse(400, {
 
      success: false,
 
      message:
 
        "A Paystack preferred bank/provider is required.",
 
    });
 
  }
 
  // ==========================================================
 
  // PAYMENT MODE VALIDATION
 
  // ==========================================================
 
  const allowedPaymentModes = [
 
    "order",
 
    "shipment",
 
    "balance",
 
  ];
 
  if (!allowedPaymentModes.includes(paymentMode)) {
 
    return jsonResponse(400, {
 
      success: false,
 
      message: "Invalid payment mode.",
 
    });
 
  }
 
  // ==========================================================
 
  // ORDER VALIDATION
 
  //
 
  // From this point onward Paystack assignment requests must
 
  // belong to a real Folange Beauty Spa order.
 
  // ==========================================================
 
  if (
 
    !userId ||
 
    !orderId ||
 
    userId.includes("/") ||
 
    orderId.includes("/")
 
  ) {
 
    return jsonResponse(400, {
 
      success: false,
 
      message:
 
        "A valid userId and orderId are required for Paystack payment.",
 
    });
 
  }
 
  const canonicalOrderPath =
 
    `folange/main/users/${userId}/orders/${orderId}`;
 
  if (
 
    suppliedOrderPath &&
 
    suppliedOrderPath !== canonicalOrderPath
 
  ) {
 
    return jsonResponse(400, {
 
      success: false,
 
      message:
 
        "The supplied order path does not match the user and order.",
 
    });
 
  }
 
  if (!paymentReference) {
 
    return jsonResponse(400, {
 
      success: false,
 
      message:
 
        "A payment reference is required for Paystack payment.",
 
    });
 
  }
 
  if (!Number.isFinite(amount) || amount <= 0) {
 
    return jsonResponse(400, {
 
      success: false,
 
      message:
 
        "A valid payment amount is required for Paystack payment.",
 
    });
 
  }
 
  // ==========================================================
 
  // FIREBASE ADMIN
 
  // ==========================================================
 
  const adminSdk =
 
    initFirebaseAdminIfAvailable();
 
  if (!adminSdk) {
 
    return jsonResponse(503, {
 
      success: false,
 
      message:
 
        "Paystack payment preparation is temporarily unavailable.",
 
    });
 
  }
 
  // Authorize the customer before accessing the order with Admin SDK.
 
  // Checkout sends Authorization: Bearer \<Firebase ID token>.
 
  const bearer = String(event.headers?.authorization || event.headers?.Authorization || "");
 
  const tokenMatch = /^Bearer\s+(.+)$/i.exec(bearer);
 
  if (!tokenMatch) {
 
    return jsonResponse(401, { success: false, message: "Firebase sign-in is required." });
 
  }
 
  let decodedToken;
 
  try {
 
    decodedToken = await adminSdk.auth().verifyIdToken(tokenMatch[1]);
 
  } catch (error) {
 
    return jsonResponse(401, { success: false, message: "Invalid or expired Firebase session." });
 
  }
 
  if (decodedToken.uid !== userId) {
 
    return jsonResponse(403, { success: false, message: "This order belongs to a different customer." });
 
  }
 
  // Bind the Paystack customer identity to the authenticated Firebase account.
  if (normalizeEmail(decodedToken.email) !== email) {
    return jsonResponse(403, { success: false, message: "Use the email address of your signed-in account for Paystack." });
  }

  if (String(body?.store || "folange") !== "folange" ||
 
      String(body?.rootPath || "folange/main") !== "folange/main" ||
 
      String(body?.environment || "live") !== "live" || body?.testMode === true) {
 
    return jsonResponse(400, { success: false, message: "Invalid Folange Beauty Spa live payment configuration." });
 
  }
 
  const db = adminSdk.firestore();
 
  const orderRef = db.doc(
 
    canonicalOrderPath
 
  );
 
  // ==========================================================
 
  // CONFIRM ORDER EXISTS
 
  // ==========================================================
 
  let orderSnapshot;
 
  try {
 
    orderSnapshot =
 
      await orderRef.get();
 
  } catch (error) {
 
    console.error(
 
      "Could not read order before Paystack assignment:",
 
      error
 
    );
 
    return jsonResponse(500, {
 
      success: false,
 
      message:
 
        "Unable to prepare the order for Paystack payment.",
 
    });
 
  }
 
  if (!orderSnapshot.exists) {
 
    return jsonResponse(404, {
 
      success: false,
 
      message:
 
        "Order not found. Paystack account assignment was not started.",
 
    });
 
  }
 
  const orderData =
 
    orderSnapshot.data() || {};
 
  if (orderData.userId && String(orderData.userId) !== userId) {
 
    return jsonResponse(403, { success: false, message: "Order owner does not match the signed-in customer." });
 
  }
 
  if (orderData.orderPath && String(orderData.orderPath) !== canonicalOrderPath) {
 
    return jsonResponse(409, { success: false, message: "Stored order path is inconsistent." });
 
  }
 
  // Validate the chosen Paystack amount against Firestore, not the browser.
 
  const obligationTotal = roundAmount(getObligationTotalForMode(orderData, paymentMode));
 
  const paidTotalBefore = roundAmount(getPaidTotalForMode(orderData, paymentMode));
 
  const outstandingBefore = roundAmount(Math.max(0, obligationTotal - paidTotalBefore));
 
  if (obligationTotal <= 0) return jsonResponse(400, { success: false, message: "Unable to determine the payment obligation for this order." });
 
  if (outstandingBefore <= 0) return jsonResponse(409, { success: false, message: "This payment obligation has already been fully paid." });
 
  if (amount > outstandingBefore) return jsonResponse(400, { success: false, message: `Payment amount cannot exceed the outstanding balance of ₦${outstandingBefore.toLocaleString("en-NG")}.`, outstanding: outstandingBefore });
 
  // ==========================================================
 
  // ASSIGNMENT KEY
 
  //
 
  // This is OUR internal correlation identity.
 
  //
 
  // It is NOT sent to Paystack.
 
  //
 
  // The Paystack assignment webhook gives us customer
 
  // information such as email/customer_code. We maintain
 
  // our own pending assignment record so that the webhook
 
  // can safely resolve the correct Folange Beauty Spa order.
 
  // ==========================================================
 
  const assignmentIdentity = [
 
    userId,
 
    orderId,
 
    paymentMode,
 
    paymentReference,
 
    email,
 
    preferredBank,
 
  ].join("|");
 
  const assignmentKey =
 
    safeDocId(assignmentIdentity);
 
  const serverTimestamp =
 
    adminSdk.firestore.FieldValue.serverTimestamp();
 
  // ==========================================================
 
  // CORRELATION INDEX
 
  //
 
  // DVA belongs to the Paystack CUSTOMER, not the order.
 
  //
 
  // We therefore keep:
 
  //
 
  // 1. Payment state inside the existing order structure.
 
  //
 
  // 2. A small server-side assignment index that allows the
 
  //    asynchronous Paystack webhook to find that order.
 
  //
 
  // No customer/order information is added to Paystack's
 
  // documented request payload.
 
  // ==========================================================
 
  const assignmentRef = db
 
    .collection("folange").doc("main").collection("paystackDvaAssignments")
 
    .doc(assignmentKey);
 
  // ==========================================================
 
  // REUSE AN EXISTING ASSIGNED DVA FOR THIS CUSTOMER
 
  // A Paystack DVA belongs to the customer and is reusable.
 
  let reusableDva = null;
 
  try {
 
    const reusableSnapshot = await db
 
      .collection("folange").doc("main").collection("paystackDvaAssignments")
 
      .where("customer.email", "==", email)
 
      .get();
 
    reusableSnapshot.forEach((docSnapshot) => {
 
      if (reusableDva) return;
 
      const value = docSnapshot.data() || {};
      if (value.userId !== userId || value.active !== true || value.assigned !== true) return;

 
      const state = cleanString(
 
        value.assignmentStatus || value.status || value.state
 
      ).toLowerCase();
 
      const accountNumber = cleanString(value.accountNumber);
 
      // Old test-mode accounts or historical untagged records must never be
 
      // reused during live checkout.
 
      if (cleanString(value.environment).toLowerCase() !== "live") return;
 
      const recordedPreferredBank = cleanString(
 
        value.preferredBank
 
      ).toLowerCase();
 
      const recordedBankSlug = cleanString(value.bankSlug).toLowerCase();
 
      const wantedBank = cleanString(preferredBank).toLowerCase();
 
      // Never reuse a DVA created for a different Paystack provider/environment.
 
      // In live mode this prevents an old test-bank DVA from being reused.
 
      if (
 
        wantedBank &&
 
        recordedPreferredBank !== wantedBank &&
 
        recordedBankSlug !== wantedBank
 
      ) {
 
        return;
 
      }
 
      const wasAssigned =
 
        accountNumber &&
 
        (value.assigned === true ||
 
          state === "assigned" ||
 
          state === "assignment_success" ||
 
          cleanString(value.paystackCustomerCode));
 
      if (!wasAssigned) return;
 
      reusableDva = {
 
        sourceAssignmentKey: docSnapshot.id,
 
        accountNumber,
 
        accountName: cleanString(value.accountName),
 
        bankName: cleanString(value.bankName),
 
        bankSlug: cleanString(value.bankSlug),
 
        currency: cleanString(value.currency || "NGN") || "NGN",
 
        paystackCustomerId: value.paystackCustomerId ?? null,
 
        paystackCustomerCode: cleanString(value.paystackCustomerCode) || null,
 
        dedicatedAccountId: value.dedicatedAccountId ?? null,
 
        active: value.active !== false,
 
      };
 
    });
 
  } catch (error) {
 
    console.error("Could not search for reusable Paystack DVA:", error);
 
    return jsonResponse(500, {
 
      success: false,
 
      message: "Unable to check the customer's existing Paystack account.",
 
    });
 
  }
 
  // Recover an existing live DVA when the assignment webhook was missed.
  // Only a verified Firebase email can authorize direct account recovery.
  if (!reusableDva && decodedToken.email_verified === true) {
    try {
      const lookup = await fetch(
        `${PAYSTACK_BASE_URL}/customer/${encodeURIComponent(email)}`,
        { headers: { Authorization: `Bearer ${secretKey}` }, signal: AbortSignal.timeout(8000) }
      );
      if (lookup.status !== 404) {
        const result = await lookup.json();
        if (!lookup.ok || result?.status !== true) {
          throw new Error("Paystack customer lookup failed.");
        }
        const customer = result.data || {};
        if (normalizeEmail(customer.email) !== email ||
            (customer.domain && customer.domain !== "live")) {
          return jsonResponse(409, { success: false, message: "Paystack customer identity does not match." });
        }
        const account = customer.dedicated_account;
        if (account && account.active === true && account.assigned === true) {
          if (account.currency !== "NGN" ||
              cleanString(account.bank?.slug).toLowerCase() !== preferredBank.toLowerCase() ||
              !/^\d{10}$/.test(cleanString(account.account_number)) ||
              !cleanString(customer.customer_code) || !account.id ||
              !cleanString(account.account_name) || !cleanString(account.bank?.name)) {
            return jsonResponse(409, { success: false, message: "Existing Paystack account details require review." });
          }
          reusableDva = {
            sourceAssignmentKey: null,
            accountNumber: cleanString(account.account_number),
            accountName: cleanString(account.account_name),
            bankName: cleanString(account.bank.name),
            bankSlug: cleanString(account.bank.slug),
            currency: account.currency,
            paystackCustomerId: customer.id ?? account.assignment?.assignee_id ?? null,
            paystackCustomerCode: cleanString(customer.customer_code),
            dedicatedAccountId: account.id,
            active: true,
          };
          console.info("FOLANGE_DVA_RECOVERED_FROM_PAYSTACK", { orderId, assignmentKey });
        }
      }
    } catch (error) {
      console.warn("Folange Paystack recovery lookup failed:", error?.message);
      return jsonResponse(502, { success: false, message: "Unable to verify the existing Paystack account. Please retry." });
    }
  }
  if (!reusableDva && decodedToken.email_verified !== true) {
    return jsonResponse(403, { success: false, message: "Verify your Firebase account email before requesting or recovering a Paystack virtual account." });
  }

  if (reusableDva) {
 
    try {
 
      const existingIntentSnapshot = await db
 
        .collection("folange").doc("main").collection("paystackDvaAssignments")
 
        .where("customer.email", "==", email)
 
        .get();
 
      const batch = db.batch();
 
      let supersededCount = 0;
 
      existingIntentSnapshot.forEach((docSnapshot) => {
 
        if (docSnapshot.id === assignmentKey) return;
 
        const value = docSnapshot.data() || {};
 
        const state = cleanString(
 
          value.status || value.assignmentStatus || value.state
 
        ).toLowerCase();
 
        const paymentStatus = cleanString(
 
          value.paymentStatus || value.chargeStatus
 
        ).toLowerCase();
 
        const activeUnpaid =
 
          ["pending", "assignment_pending", "assigned", "assignment_success"].includes(state) &&
 
          paymentStatus !== "paid" &&
 
          paymentStatus !== "success";
 
        if (!activeUnpaid) return;
        if (value.userId !== userId || value.orderId !== orderId || value.paymentMode !== paymentMode) {
          const error = new Error("Another Paystack payment intent is still open. Resolve it before starting a different order or payment mode.");
          error.statusCode = 409;
          throw error;
        }
 
        batch.set(
 
          docSnapshot.ref,
 
          {
 
            status: "superseded",
 
            assignmentStatus: "superseded",
 
            supersededBy: assignmentKey,
 
            supersededAt: serverTimestamp,
 
            updatedAt: serverTimestamp,
 
          },
 
          { merge: true }
 
        );
 
        supersededCount += 1;
 
      });
 
      if (supersededCount > 0) await batch.commit();
 
      await db.runTransaction(async (transaction) => {
 
        const freshOrderSnapshot = await transaction.get(orderRef);
 
        if (!freshOrderSnapshot.exists) {
 
          const error = new Error("Order not found.");
 
          error.statusCode = 404;
 
          throw error;
 
        }
 
        const freshOrder = freshOrderSnapshot.data() || {};
        if (roundAmount(getPaidTotalForMode(freshOrder, paymentMode)) !== paidTotalBefore ||
            roundAmount(getObligationTotalForMode(freshOrder, paymentMode)) !== obligationTotal) {
          const error = new Error("Order payment changed. Reload checkout before retrying.");
          error.statusCode = 409;
          throw error;
        }
 
        const existingPayment = getPaymentForMode(freshOrder, paymentMode);
 
        const existingSection = getSectionForMode(freshOrder, paymentMode);
 
        const reusedPayment = {
 
          ...existingPayment,
 
          provider: "PAYSTACK_DVA",
 
              environment: "live",
 
          paymentReference,
 
          reference: paymentReference,
 
          amount: obligationTotal,
 
          expectedAmount: obligationTotal,
 
          state: "awaiting_payment",
 
          status: "Awaiting Payment",
 
          assignmentStatus: "assigned",
 
          assignmentKey,
 
          accountNumber: reusableDva.accountNumber,
 
          accountName: reusableDva.accountName || "Folange Beauty Spa Customer",
 
          bankName: reusableDva.bankName || "Paystack",
 
          bankSlug: reusableDva.bankSlug || "",
 
          currency: reusableDva.currency,
 
          paystackCustomerId: reusableDva.paystackCustomerId,
 
          paystackCustomerCode: reusableDva.paystackCustomerCode,
 
          paystackDvaId: reusableDva.dedicatedAccountId,
 
          assigned: true,
 
          active: reusableDva.active,
 
          assignedAt: serverTimestamp,
 
          updatedAt: serverTimestamp,
 
          paystack: {
 
            ...(existingPayment?.paystack || {}),
 
            assignmentKey,
 
            sourceAssignmentKey: reusableDva.sourceAssignmentKey,
 
            paymentIntentAmount: amount,
 
            obligationTotal,
 
            outstandingBefore,
 
            assignmentStatus: "assigned",
 
            email,
 
            phone,
 
            preferredBank,
 
            customerId: reusableDva.paystackCustomerId,
 
            customerCode: reusableDva.paystackCustomerCode,
 
            dedicatedAccountId: reusableDva.dedicatedAccountId,
 
            accountNumber: reusableDva.accountNumber,
 
            accountName: reusableDva.accountName || "Folange Beauty Spa Customer",
 
            bankName: reusableDva.bankName || "Paystack",
 
            bankSlug: reusableDva.bankSlug || "",
 
            currency: reusableDva.currency,
 
            assigned: true,
 
            active: reusableDva.active,
 
            assignedAt: serverTimestamp,
 
            lastWebhookEvent: "reused_existing_dva",
 
            updatedAt: serverTimestamp,
 
          },
 
        };
 
        let paymentPatch;
 
        if (paymentMode === "shipment") {
 
          paymentPatch = {
 
            shipmentPayment: {
 
              ...existingSection,
 
              enabled: true,
 
              state: "awaiting_payment",
 
              payment: reusedPayment,
 
            },
 
          };
 
        } else if (paymentMode === "balance") {
 
          paymentPatch = {
 
            balancePayment: {
 
              ...existingSection,
 
              enabled: true,
 
              state: "awaiting_payment",
 
              payment: reusedPayment,
 
            },
 
          };
 
        } else {
 
          paymentPatch = { payment: reusedPayment };
 
        }
 
        transaction.set(
 
          orderRef,
 
          { ...paymentPatch, updatedAt: serverTimestamp },
 
          { merge: true }
 
        );
 
        transaction.set(
 
          assignmentRef,
 
          {
 
            assignmentKey,
 
            provider: "PAYSTACK_DVA",
 
              environment: "live",
 
            status: "assigned",
 
            assignmentStatus: "assigned",
 
            userId,
 
            orderId,
 
            orderPath: canonicalOrderPath,
 
            paymentMode,
 
            paymentReference,
 
            expectedAmount: amount,
 
            paymentIntentAmount: amount,
 
            obligationTotal,
 
            paidTotalBefore,
 
            outstandingBefore,
 
            customer: {
 
              email,
 
              firstName,
 
              middleName: middleName || null,
 
              lastName,
 
              phone,
 
            },
 
            preferredBank,
 
            paystackCustomerId: reusableDva.paystackCustomerId,
 
            paystackCustomerCode: reusableDva.paystackCustomerCode,
 
            dedicatedAccountId: reusableDva.dedicatedAccountId,
 
            accountNumber: reusableDva.accountNumber,
 
            accountName: reusableDva.accountName || null,
 
            bankName: reusableDva.bankName || null,
 
            bankSlug: reusableDva.bankSlug || null,
 
            currency: reusableDva.currency,
 
            assigned: true,
 
            active: reusableDva.active,
 
            sourceAssignmentKey: reusableDva.sourceAssignmentKey,
 
            createdAt: serverTimestamp,
 
            assignedAt: serverTimestamp,
 
            completedAt: serverTimestamp,
 
            updatedAt: serverTimestamp,
 
            lastWebhookEvent: "reused_existing_dva",
 
          },
 
          { merge: true }
 
        );
 
      });
 
      console.log("Reused existing Paystack DVA for new payment intent:", {
 
        userId,
 
        orderId,
 
        orderPath: canonicalOrderPath,
 
        paymentMode,
 
        paymentReference,
 
        amount,
 
        obligationTotal,
 
        outstandingBefore,
 
        assignmentKey,
 
        sourceAssignmentKey: reusableDva.sourceAssignmentKey,
 
        accountNumber: reusableDva.accountNumber,
 
      });
 
      return jsonResponse(200, {
        environment: "live",
 
        success: true,
 
        provider: "paystack",
 
        status: "assigned",
 
        message: "Existing Paystack dedicated account reused.",
 
        reused: true,
 
        data: {
 
          account_number: reusableDva.accountNumber,
 
          account_name: reusableDva.accountName || "Folange Beauty Spa Customer",
 
          bank: {
 
            name: reusableDva.bankName || "Paystack",
 
            slug: reusableDva.bankSlug || "",
 
          },
 
          currency: reusableDva.currency,
 
        },
 
        checkout: {
 
          userId,
 
          orderId,
 
          orderPath: canonicalOrderPath,
 
          paymentMode,
 
          paymentReference,
 
          amount,
 
          paymentIntentAmount: amount,
 
          obligationTotal,
 
          paidTotalBefore,
 
          outstandingBefore,
 
          assignmentKey,
 
        },
 
      });
 
    } catch (error) {
 
      console.error("Could not reuse existing Paystack DVA:", error);
 
      return jsonResponse(error?.statusCode || 500, {
 
        success: false,
 
        provider: "paystack",
 
        message: error?.message || "Unable to reuse the existing Paystack account.",
 
      });
 
    }
 
  }
 
  // ==========================================================
 
  // PREPARE PAYSTACK REQUEST
 
  //
 
  // Official single-step DVA assignment fields:
 
  //
 
  // email
 
  // first_name
 
  // middle_name (optional)
 
  // last_name
 
  // phone
 
  // preferred_bank
 
  // country
 
  //
 
  // Folange Beauty Spa order fields are NOT sent to Paystack.
 
  // ==========================================================
 
  const paystackPayload = {
 
    email,
 
    first_name: firstName,
 
    last_name: lastName,
 
    phone,
 
    preferred_bank: preferredBank,
 
    country: "NG",
 
  };
 
  if (middleName) {
 
    paystackPayload.middle_name =
 
      middleName;
 
  }
 
  // Keep exactly one active unpaid Paystack intent per customer.
 
  // Old intents remain in Firestore for audit, but cannot receive a new charge.
 
  try {
 
    const existingIntentSnapshot = await db.collection("folange").doc("main").collection("paystackDvaAssignments").where("customer.email", "==", email).get();
 
    const batch = db.batch();
 
    let count = 0;
 
    existingIntentSnapshot.forEach((doc) => {
 
      if (doc.id === assignmentKey) return;
 
      const value = doc.data() || {};
 
      const state = cleanString(value.status || value.assignmentStatus || value.state).toLowerCase();
 
      const paymentStatus = cleanString(value.paymentStatus || value.chargeStatus).toLowerCase();
 
      const activeUnpaid = ["pending", "assignment_pending", "assigned", "assignment_success"].includes(state) && paymentStatus !== "paid" && paymentStatus !== "success";
 
      if (!activeUnpaid) return;
      if (value.userId !== userId || value.orderId !== orderId || value.paymentMode !== paymentMode) {
        const error = new Error("Another Paystack payment intent is still open. Resolve it before starting a different order or payment mode.");
        error.statusCode = 409;
        throw error;
      }
 
      batch.set(doc.ref, { status: "superseded", assignmentStatus: "superseded", supersededBy: assignmentKey, supersededAt: serverTimestamp, updatedAt: serverTimestamp }, { merge: true });
 
      count += 1;
 
    });
 
    if (count > 0) await batch.commit();
 
  } catch (error) {
 
    console.error("Could not supersede older Paystack payment intents:", error);
 
    return jsonResponse(error?.statusCode || 500, { success: false, message: error?.statusCode === 409 ? error.message : "Unable to prepare a safe Paystack payment intent." });
 
  }
 
  // ==========================================================
 
  // SAVE PENDING STATE BEFORE CALLING PAYSTACK
 
  //
 
  // This must happen BEFORE the API call because Paystack may
 
  // deliver the webhook very quickly.
 
  // ==========================================================
 
  try {
 
    await db.runTransaction(
 
      async (transaction) => {
 
        const freshOrderSnapshot =
 
          await transaction.get(orderRef);
 
        if (!freshOrderSnapshot.exists) {
 
          const error = new Error(
 
            "Order not found."
 
          );
 
          error.statusCode = 404;
 
          throw error;
 
        }
 
        const freshOrder =
 
          freshOrderSnapshot.data() || {};
        if (roundAmount(getPaidTotalForMode(freshOrder, paymentMode)) !== paidTotalBefore ||
            roundAmount(getObligationTotalForMode(freshOrder, paymentMode)) !== obligationTotal) {
          const error = new Error("Order payment changed. Reload checkout before retrying.");
          error.statusCode = 409;
          throw error;
        }
 
        const paymentPatch =
 
          buildPendingPaymentPatch({
 
            order: freshOrder,
 
            mode: paymentMode,
 
            paymentReference,
 
            amount,
 
            obligationTotal,
 
            outstandingBefore,
 
            email,
 
            phone,
 
            preferredBank,
 
            assignmentKey,
 
            serverTimestamp,
 
          });
 
        transaction.set(
 
          orderRef,
 
          {
 
            ...paymentPatch,
 
            updatedAt:
 
              serverTimestamp,
 
          },
 
          {
 
            merge: true,
 
          }
 
        );
 
        transaction.set(
 
          assignmentRef,
 
          {
 
            assignmentKey,
 
            provider: "PAYSTACK_DVA",
 
              environment: "live",
 
            status: "pending",
 
            userId,
 
            orderId,
 
            orderPath:
 
              canonicalOrderPath,
 
            paymentMode,
 
            paymentReference,
 
            expectedAmount: amount,
 
            paymentIntentAmount: amount,
 
            obligationTotal,
 
            paidTotalBefore,
 
            outstandingBefore,
 
            customer: {
 
              email,
 
              firstName,
 
              middleName:
 
                middleName || null,
 
              lastName,
 
              phone,
 
            },
 
            preferredBank,
 
            paystackCustomerId: null,
 
            paystackCustomerCode: null,
 
            dedicatedAccountId: null,
 
            accountNumber: null,
 
            accountName: null,
 
            bankName: null,
 
            bankSlug: null,
 
            currency: "NGN",
 
            assigned: false,
 
            active: false,
 
            createdAt:
 
              serverTimestamp,
 
            updatedAt:
 
              serverTimestamp,
 
            assignedAt: null,
 
            lastWebhookEvent: null,
 
          },
 
          {
 
            merge: true,
 
          }
 
        );
 
      }
 
    );
 
  } catch (error) {
 
    console.error(
 
      "Could not save pending Paystack assignment:",
 
      error
 
    );
 
    return jsonResponse(
 
      error?.statusCode || 500,
 
      {
 
        success: false,
 
        provider: "paystack",
 
        message:
 
          error?.message ||
 
          "Unable to prepare Paystack payment.",
 
      }
 
    );
 
  }
 
  // ==========================================================
 
  // CALL PAYSTACK
 
  // ==========================================================
 
  try {
 
    console.log(
 
      "Creating Paystack DVA assignment:",
 
      {
 
        email,
 
        firstName,
 
        lastName,
 
        phone,
 
        preferredBank,
 
        userId,
 
        orderId,
 
        orderPath:
 
          canonicalOrderPath,
 
        paymentMode,
 
        paymentReference,
 
        amount,
 
        assignmentKey,
 
      }
 
    );
 
    const response = await fetch(
 
      `${PAYSTACK_BASE_URL}/dedicated_account/assign`,
 
      {
 
        method: "POST",
 
        headers: {
 
          Authorization:
 
            `Bearer ${secretKey}`,
 
          "Content-Type":
 
            "application/json",
 
        },
 
        body: JSON.stringify(
 
          paystackPayload
 
        ),
 
      }
 
    );
 
    let paystackResponse;
 
    try {
 
      paystackResponse =
 
        await response.json();
 
    } catch (error) {
 
      console.error(
 
        "Could not parse Paystack response:",
 
        error
 
      );
 
      // Mark the local assignment as failed/unreadable.
 
      await assignmentRef.set(
 
        {
 
          status: "request_failed",
 
          failureReason:
 
            "Paystack returned an unreadable response.",
 
          updatedAt:
 
            adminSdk.firestore.FieldValue.serverTimestamp(),
 
        },
 
        {
 
          merge: true,
 
        }
 
      );
 
      return jsonResponse(502, {
 
        success: false,
 
        provider: "paystack",
 
        message:
 
          "Paystack returned an unreadable response.",
 
      });
 
    }
 
    // ========================================================
 
    // PAYSTACK ERROR
 
    // ========================================================
 
    if (
 
      !response.ok ||
 
      paystackResponse?.status !== true
 
    ) {
 
      console.error(
 
        "Paystack DVA assignment failed:",
 
        paystackResponse
 
      );
 
      const failureMessage =
 
        paystackResponse?.message ||
 
        "Paystack could not start the virtual account assignment.";
 
      // ------------------------------------------------------
 
      // Mark correlation record as failed.
 
      // ------------------------------------------------------
 
      await assignmentRef.set(
 
        {
 
          status: "request_failed",
 
          failureReason:
 
            failureMessage,
 
          paystackResponse:
 
            paystackResponse || null,
 
          updatedAt:
 
            adminSdk.firestore.FieldValue.serverTimestamp(),
 
        },
 
        {
 
          merge: true,
 
        }
 
      );
 
      // ------------------------------------------------------
 
      // Mark the appropriate order payment section failed.
 
      // ------------------------------------------------------
 
      const failedAt =
 
        adminSdk.firestore.FieldValue.serverTimestamp();
 
      if (paymentMode === "shipment") {
 
        await orderRef.set(
 
          {
 
            shipmentPayment: {
 
              ...(orderData?.shipmentPayment || {}),
 
              state:
 
                "assignment_failed",
 
              payment: {
 
                ...(orderData
 
                  ?.shipmentPayment
 
                  ?.payment || {}),
 
                provider:
 
                  "PAYSTACK_DVA",
 
                state:
 
                  "assignment_failed",
 
                status:
 
                  "assignment_failed",
 
                paystack: {
 
                  ...(orderData
 
                    ?.shipmentPayment
 
                    ?.payment
 
                    ?.paystack || {}),
 
                  assignmentKey,
 
                  assignmentStatus:
 
                    "failed",
 
                  failureReason:
 
                    failureMessage,
 
                  failedAt,
 
                },
 
              },
 
            },
 
            updatedAt:
 
              failedAt,
 
          },
 
          {
 
            merge: true,
 
          }
 
        );
 
      } else if (
 
        paymentMode === "balance"
 
      ) {
 
        await orderRef.set(
 
          {
 
            balancePayment: {
 
              ...(orderData?.balancePayment || {}),
 
              state:
 
                "assignment_failed",
 
              payment: {
 
                ...(orderData
 
                  ?.balancePayment
 
                  ?.payment || {}),
 
                provider:
 
                  "PAYSTACK_DVA",
 
                state:
 
                  "assignment_failed",
 
                status:
 
                  "assignment_failed",
 
                paystack: {
 
                  ...(orderData
 
                    ?.balancePayment
 
                    ?.payment
 
                    ?.paystack || {}),
 
                  assignmentKey,
 
                  assignmentStatus:
 
                    "failed",
 
                  failureReason:
 
                    failureMessage,
 
                  failedAt,
 
                },
 
              },
 
            },
 
            updatedAt:
 
              failedAt,
 
          },
 
          {
 
            merge: true,
 
          }
 
        );
 
      } else {
 
        await orderRef.set(
 
          {
 
            payment: {
 
              ...(orderData?.payment || {}),
 
              provider:
 
                "PAYSTACK_DVA",
 
              state:
 
                "assignment_failed",
 
              status:
 
                "assignment_failed",
 
              paystack: {
 
                ...(orderData
 
                  ?.payment
 
                  ?.paystack || {}),
 
                assignmentKey,
 
                assignmentStatus:
 
                  "failed",
 
                failureReason:
 
                  failureMessage,
 
                failedAt,
 
              },
 
            },
 
            updatedAt:
 
              failedAt,
 
          },
 
          {
 
            merge: true,
 
          }
 
        );
 
      }
 
      return jsonResponse(
 
        response.status >= 400
 
          ? response.status
 
          : 502,
 
        {
 
          success: false,
 
          provider: "paystack",
 
          message:
 
            failureMessage,
 
        }
 
      );
 
    }
 
    // ========================================================
 
    // ASSIGNMENT REQUEST ACCEPTED
 
    //
 
    // IMPORTANT:
 
    //
 
    // This DOES NOT mean the DVA has been assigned yet.
 
    //
 
    // Paystack will later send:
 
    //
 
    // dedicatedaccount.assign.success
 
    //
 
    // or
 
    //
 
    // dedicatedaccount.assign.failed
 
    //
 
    // to our webhook.
 
    // ========================================================
 
    const finalAssignmentStatus = await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(assignmentRef);
      const current = snapshot.data() || {};
      const state = cleanString(current.status || current.assignmentStatus).toLowerCase();
      if (!["pending", "assignment_pending"].includes(state)) return state;
      transaction.set(assignmentRef, {
        status: "assignment_pending",
        paystackMessage: paystackResponse?.message || "Assign dedicated account in progress",
        updatedAt: adminSdk.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
      return "assignment_pending";
    });

    return jsonResponse(200, {
      environment: "live",
 
      success: true,
 
      provider: "paystack",
 
      status: finalAssignmentStatus,
 
      message:
 
        paystackResponse?.message ||
 
        "Paystack dedicated account assignment is in progress.",
 
      data:
 
        paystackResponse?.data ||
 
        null,
 
      checkout: {
 
        userId,
 
        orderId,
 
        orderPath:
 
          canonicalOrderPath,
 
        paymentMode,
 
        paymentReference,
 
        amount,
 
        paymentIntentAmount: amount,
 
        obligationTotal,
 
        paidTotalBefore,
 
        outstandingBefore,
 
        assignmentKey,
 
      },
 
    });
 
  } catch (error) {
 
    console.error(
 
      "Paystack DVA network/server error:",
 
      error
 
    );
 
    // ========================================================
 
    // NETWORK / SERVER FAILURE
 
    // ========================================================
 
    try {
 
      await assignmentRef.set(
 
        {
 
          status:
 
            "request_error",
 
          failureReason:
 
            error?.message ||
 
            "Unable to communicate with Paystack.",
 
          updatedAt:
 
            adminSdk.firestore.FieldValue.serverTimestamp(),
 
        },
 
        {
 
          merge: true,
 
        }
 
      );
 
    } catch (firestoreError) {
 
      console.error(
 
        "Could not record Paystack request error:",
 
        firestoreError
 
      );
 
    }
 
    return jsonResponse(500, {
 
      success: false,
 
      provider: "paystack",
 
      message:
 
        "Unable to communicate with Paystack right now. Please try again.",
 
    });
 
  }
 
};
 
 
