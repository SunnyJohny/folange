// netlify/functions/folange-paystack-cancel-pending.js
// Explicit user-initiated cancellation. Does not blindly erase payment evidence.
const admin = require("firebase-admin");
const { createPrivateKey } = require("crypto");
const BASE = "https://api.paystack.co";
const ACTIVE = new Set([
  "pending",
  "assignment_pending",
  "assigned",
  "assignment_success",
]);
const reply = (statusCode, data) => ({
  statusCode,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  body: JSON.stringify(data),
});
const str = (value) => String(value ?? "").trim();
const stateOf = (obj) =>
  str(obj.status || obj.assignmentStatus || obj.state).toLowerCase();
const payStatusOf = (obj) =>
  str(obj.paymentStatus || obj.chargeStatus).toLowerCase();

function firestoreAdmin() {
  if (!admin.apps.length) {
    let privateKey = str(process.env.FIREBASE_PRIVATE_KEY);
    if (privateKey.startsWith('"') && privateKey.endsWith('"')) {
      try {
        privateKey = JSON.parse(privateKey);
      } catch {
        privateKey = privateKey.slice(1, -1);
      }
    }
    privateKey = privateKey.replace(/\\n/g, "\n");
    if (
      !privateKey ||
      !process.env.FIREBASE_CLIENT_EMAIL ||
      !process.env.FIREBASE_PROJECT_ID
    ) {
      throw new Error("Firebase Admin environment is incomplete");
    }
    createPrivateKey(privateKey); // validate without logging contents
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey,
      }),
    });
  }
  return admin;
}

async function paystack(path, secret, method = "GET") {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: { Authorization: `Bearer ${secret}` },
    signal: AbortSignal.timeout(14000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.status !== true) {
    const e = new Error(
      `Paystack ${method} ${path.split("?")[0]} failed: ${response.status}`,
    );
    e.status = response.status;
    throw e;
  }
  return body.data;
}

// Check all recent successful merchant transactions for the assigned Paystack customer.
// A successful transfer must always be reconciled, not quietly discarded.
async function checkCustomerTransactions(customerId, oldest, secret) {
  const since = new Date(Math.max(0, oldest - 60 * 60 * 1000)).toISOString();
  for (let page = 1; page <= 10; page++) {
    const query = new URLSearchParams({
      customer: String(customerId),
      status: "success",
      from: since,
      perPage: "100",
      page: String(page),
    });
    const rows = await paystack(`/transaction?${query.toString()}`, secret);
    if (!Array.isArray(rows))
      throw new Error("Invalid Paystack transactions result");
    if (rows.length) return true; // conservative: any successful transfer needs review first
    if (rows.length < 100) return false;
  }
  throw new Error(
    "Paystack transactions require manual review before cancellation",
  );
}

exports.handler = async (event) => {
  if (event.httpMethod !== "POST")
    return reply(405, { success: false, message: "POST required." });
  const key = str(process.env.FOLANGE_PAYSTACK_SECRET_KEY);
  if (!key.startsWith("sk_live_"))
    return reply(503, {
      success: false,
      message: "Folange LIVE Paystack key is missing.",
    });
  let sdk;
  try {
    sdk = firestoreAdmin();
  } catch (e) {
    console.error("Cancel setup failed:", e?.message);
    return reply(503, {
      success: false,
      message: "Payment service is unavailable.",
    });
  }
  const match = /^Bearer\s+(.+)$/i.exec(
    str(event.headers?.authorization || event.headers?.Authorization),
  );
  if (!match)
    return reply(401, {
      success: false,
      message: "Sign in again to cancel payment.",
    });
  let user;
  try {
    user = await sdk.auth().verifyIdToken(match[1]);
  } catch {
    return reply(401, {
      success: false,
      message: "Your session expired. Sign in again.",
    });
  }

  // The server determines the customer from the ID token; no client supplied email/userId.
  const db = sdk.firestore();
  const normalizedEmail = str(user.email).toLowerCase();
  if (!normalizedEmail)
    return reply(403, { success: false, message: "Account email is missing." });
  const collection = db
    .collection("folange")
    .doc("main")
    .collection("paystackDvaAssignments");
  let assignments;
  try {
    assignments = await collection
      .where("customer.email", "==", normalizedEmail)
      .get();
  } catch (e) {
    console.error("Cancel Firestore query:", e?.message);
    return reply(503, {
      success: false,
      message: "Unable to inspect pending payments.",
    });
  }

  const active = assignments.docs.filter((doc) => {
    const v = doc.data() || {};
    return (
      v.userId === user.uid &&
      ACTIVE.has(stateOf(v)) &&
      !["success", "paid"].includes(payStatusOf(v))
    );
  });
  if (!active.length)
    return reply(200, {
      success: true,
      message: "No active pending Paystack payment was found.",
      cancelled: 0,
    });

  // Never silently cancel when any assignment has payment evidence.
  const values = active.map((doc) => ({ doc, value: doc.data() || {} }));
  const accountIds = new Set();
  const customerIds = new Set();
  for (const { value: v } of values) {
    const orderPath = `folange/main/users/${user.uid}/orders/${str(v.orderId)}`;
    if (
      !v.orderId ||
      v.orderPath !== orderPath ||
      !["order", "shipment", "balance"].includes(str(v.paymentMode))
    ) {
      return reply(409, {
        success: false,
        message:
          "An old payment needs administrator review before cancellation.",
      });
    }
    if (
      v.paymentStatus === "paid" ||
      v.chargeStatus === "success" ||
      v.transactionReference ||
      v.chargeReference
    ) {
      return reply(409, {
        success: false,
        message:
          "A payment may have been received. Please reconcile before cancelling.",
      });
    }
    const order = await db.doc(orderPath).get();
    if (!order.exists)
      return reply(409, {
        success: false,
        message: "The pending payment order could not be verified.",
      });
    const data = order.data() || {};
    const mode = str(v.paymentMode);
    const payment =
      mode === "shipment"
        ? data.shipmentPayment?.payment
        : mode === "balance"
          ? data.balancePayment?.payment
          : data.payment;
    if (
      str(payment?.status).toLowerCase() === "paid" ||
      payment?.paidAt ||
      Number(payment?.amountPaid || 0) > 0 ||
      Number(payment?.inflow?.paidTotal || 0) > 0
    ) {
      return reply(409, {
        success: false,
        message:
          "This order has recorded payment activity. Review it before cancelling.",
      });
    }
    const customerId = Number(
      v.paystackCustomerId || v.customer?.paystackCustomerId || v.customer?.id,
    );
    const accountId = Number(v.dedicatedAccountId || v.paystackDvaId);
    if (
      !Number.isSafeInteger(customerId) ||
      customerId <= 0 ||
      !Number.isSafeInteger(accountId) ||
      accountId <= 0
    ) {
      return reply(409, {
        success: false,
        message:
          "The Paystack assignment is not fully confirmed. Wait for confirmation or contact support; cancellation cannot be verified.",
      });
    }
    customerIds.add(customerId);
    accountIds.add(accountId);
  }
  if (customerIds.size !== 1 || accountIds.size !== 1) {
    return reply(409, {
      success: false,
      message:
        "Multiple Paystack accounts require administrator reconciliation.",
    });
  }

  // Ensure no other unresolved assignment shares the same live DVA (even if different status).
  const accountId = [...accountIds][0];
  const accountNumber = str(values[0].value.accountNumber);
  if (!accountNumber)
    return reply(409, {
      success: false,
      message: "Missing assigned bank account; manual review required.",
    });
  for (const doc of assignments.docs) {
    const v = doc.data() || {};
    if (str(v.accountNumber) !== accountNumber || v.userId !== user.uid)
      continue;
    if (["paid", "success"].includes(payStatusOf(v))) continue;
    if (ACTIVE.has(stateOf(v)) && !active.some((a) => a.id === doc.id)) {
      return reply(409, {
        success: false,
        message:
          "Another payment is linked to the same account; review required.",
      });
    }
  }

  try {
    // Inspect any successful transactions since the earliest assignment's creation.
    // No proof of zero transfers can be absolute because bank/webhook events can be delayed.
    const timestamps = values.map(({ value: v }) => {
      const d =
        v.createdAt?.toDate?.() ||
        v.requestedAt?.toDate?.() ||
        new Date(Date.now() - 86400000);
      return d.getTime();
    });
    if (
      await checkCustomerTransactions(
        [...customerIds][0],
        Math.min(...timestamps),
        key,
      )
    ) {
      return reply(409, {
        success: false,
        message:
          "A Paystack transfer was detected. Payment reconciliation is required before cancelling.",
      });
    }
    // Deactivate on Paystack BEFORE releasing the local intent. This also prevents
    // an already assigned reusable account being re-used after local cancellation.
    const deactivated = await paystack(
      `/dedicated_account/${accountId}`,
      key,
      "DELETE",
    );
    if (deactivated?.assigned !== false) {
      return reply(409, {
        success: false,
        message: "Paystack did not confirm account deactivation.",
      });
    }
    await db.runTransaction(async (tx) => {
      const fresh = [];
      for (const entry of values) fresh.push(await tx.get(entry.doc.ref));
      fresh.forEach((snapshot, i) => {
        if (
          !snapshot.exists ||
          !ACTIVE.has(stateOf(snapshot.data() || {})) ||
          ["paid", "success"].includes(payStatusOf(snapshot.data() || {}))
        ) {
          throw new Error(
            "The payment status changed. Reconciliation is required.",
          );
        }
        tx.set(
          values[i].doc.ref,
          {
            status: "cancelled",
            assignmentStatus: "cancelled",
            accountActive: false,
            active: false,
            cancellationReason: "customer_requested_server_verified",
            cancelledBy: user.uid,
            cancelledAt: sdk.firestore.FieldValue.serverTimestamp(),
            updatedAt: sdk.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      });
    });
    return reply(200, {
      success: true,
      cancelled: values.length,
      message: "Pending Paystack payment cancelled.",
    });
  } catch (e) {
    console.error("Paystack cancellation verification failed:", e?.message);
    return reply(409, {
      success: false,
      message:
        "Cancellation could not be safely confirmed. The payment may still be active; contact support before transferring or retrying.",
    });
  }
};
