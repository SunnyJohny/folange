import React, { useState, useEffect } from "react";
import { doc, setDoc, getDoc, updateDoc } from "firebase/firestore";
import { db } from "../firebase";
import { folangeUserPath } from "../config/folangePaths";
import {
  getAuth,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
} from "firebase/auth";
import { toast } from "react-toastify";
import CredentialsModal from "./CredentialsModal"; // <- reusable modal
import { useNavigate } from "react-router-dom";
import { useMyContext } from "../Context/MyContext";

// ✅ FOLANGE FIRESTORE PATH
// All shipping profile reads and writes are stored under:
// folange/main/users/{uid}
const folangeUserRef = (uid) =>
  doc(db, ...folangeUserPath(uid));

// Keep saved checkout phone numbers in Nigerian local format: 08030611606.
// Pasted +234 / 234 / 00234 values are converted to a leading zero.
const normalizeNgPhoneToLocal = (input = "") => {
  let digits = String(input ?? "").replace(/\D/g, "");
  if (digits.startsWith("00234")) digits = digits.slice(5);
  else if (digits.startsWith("234")) digits = digits.slice(3);
  // Handle +234 (0) 803... entered with an optional trunk zero.
  if (digits.startsWith("00") && digits.length > 10) digits = digits.slice(1);
  // Don't interfere with incremental typing. Prefix 0 once all 10 digits exist.
  if (!digits.startsWith("0") && digits.length >= 10) digits = `0${digits}`;
  return digits.slice(0, 11);
};

const isValidLocalPhone = (phone) => /^0\d{10}$/.test(String(phone || ""));

const ShippingAddress = ({ user, onClose, onSuccess }) => {
  const {
    showCredentialsModal,
    newAccount,
    openCredentialsModal,
    closeCredentialsModal,
  } = useMyContext();

  // ✅ ZIP REMOVED COMPLETELY
  const [formData, setFormData] = useState({
    title: "",
    firstName: "",
    lastName: "",
    phone: "",
    email: user?.email || "",
    fullAddress: "",
  });

  // Only new customers choose a password. It is sent solely to Firebase Auth.
  const [accountPassword, setAccountPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [authReady, setAuthReady] = useState(false);

  const [currentUser, setCurrentUser] = useState(null);
  const [saving, setSaving] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(false);

  const auth = getAuth(db.app);
  const navigate = useNavigate();

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (u) => { setCurrentUser(u); setAuthReady(true); },
      (error) => { console.error("Authentication status error:", error); setAuthReady(true); }
    );
    return () => unsubscribe();
  }, [auth]);

  // ✅ If user is logged in, load saved shippingAddress
  // Backward compatible: old users had address/city/state (and maybe zip/country)
  useEffect(() => {
    if (!currentUser?.uid) return;

    (async () => {
      setLoadingProfile(true);
      try {
        const userRef = folangeUserRef(currentUser.uid);
        const snap = await getDoc(userRef);

        if (snap.exists()) {
          const data = snap.data() || {};
          const saved = data.shippingAddress || {};

          // ✅ Prefer new fullAddress, otherwise build from old fields.
          // ✅ ZIP is ignored/removed from display (even if it exists in old records)
          const derivedFullAddress =
            String(saved.fullAddress || "").trim() ||
            [saved.address, saved.city, saved.state, saved.country]
              .filter(Boolean)
              .join(", ")
              .trim();

          if (Object.keys(saved).length > 0) {
            setFormData((prev) => ({
              ...prev,
              // ✅ Only bring in fields we still support:
              title: saved.title ?? prev.title,
              firstName: saved.firstName ?? prev.firstName,
              lastName: saved.lastName ?? prev.lastName,

              // Display existing 234... records as 080... without writing on read.
              phone: normalizeNgPhoneToLocal(saved.phone ?? prev.phone),

              email: saved.email || prev.email || currentUser.email || "",
              fullAddress: derivedFullAddress || prev.fullAddress || "",
            }));
          }

          // ✅ OPTIONAL: one-time migration to store fullAddress for old users
          // (helps future reads; does not store zip)
          if (!saved.fullAddress && derivedFullAddress) {
            try {
              await updateDoc(userRef, {
                "shippingAddress.fullAddress": derivedFullAddress,
              });
            } catch (e) {
              // silent migration failure is ok
            }
          }
        }
      } catch (e) {
        // silent
      } finally {
        setLoadingProfile(false);
      }
    })();
  }, [currentUser]);

  const handleChange = (e) => {
    let value = e.target.value;

    if (e.target.name === "phone") {
      value = normalizeNgPhoneToLocal(value);
    }

    setFormData((prev) => ({ ...prev, [e.target.name]: value }));
  };

  const handleClose = async () => {
    if (onClose) onClose();
    navigate("/");
  };

  // ✅ Build a clean payload WITHOUT undefined fields (Firestore disallows undefined)
  // ✅ ZIP removed completely
  // ✅ Supports old users: if they still have city/state in DB, we DO NOT need to keep them;
  // we only keep fullAddress going forward.
  const buildPayload = () => ({
    title: (formData.title || "").trim(),
    firstName: (formData.firstName || "").trim(),
    lastName: (formData.lastName || "").trim(),

    // The same local 11-digit value is stored in the customer profile.
    phone: normalizeNgPhoneToLocal(formData.phone),

    email: (formData.email || "").trim(),
    fullAddress: (formData.fullAddress || "").trim(),
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving || !authReady) return;

    const payload = buildPayload();
    if (!payload.title || !payload.firstName || !payload.lastName || !payload.email) {
      toast.error("Complete your name, title and email address.");
      return;
    }
    if (!isValidLocalPhone(payload.phone)) {
      toast.error("Enter exactly 11 digits starting with 0, e.g. 08030611606.");
      return;
    }
    if (!payload.fullAddress) {
      toast.error("Full address is required.");
      return;
    }
    if (!currentUser) {
      if (accountPassword.length < 8) {
        toast.error("Choose a password with at least 8 characters.");
        return;
      }
      if (accountPassword !== confirmPassword) {
        toast.error("Your passwords do not match.");
        return;
      }
    }

    setSaving(true);
    try {
      if (!currentUser) {
        // Never derive passwords from a phone number or save them in Firestore.
        const name = `${payload.firstName} ${payload.lastName}`.trim();
        const userCredential = await createUserWithEmailAndPassword(
          auth, payload.email, accountPassword
        );
        const userId = userCredential.user.uid;
        // Auth account exists from this point. If a profile save fails, keep it
        // and ask the customer to retry while signed in; don't create duplicates.
        await setDoc(
          folangeUserRef(userId),
          { shippingAddress: payload, email: payload.email, name },
          { merge: true }
        );
        setAccountPassword("");
        setConfirmPassword("");
        // Keep the existing success/continue-to-checkout experience, but
        // never pass a password to the credentials display modal.
        openCredentialsModal(payload.email, "");
        toast.success("Account created and shipping address saved!");
      } else {
        await setDoc(
          folangeUserRef(currentUser.uid),
          { shippingAddress: payload },
          { merge: true }
        );
        toast.success("Shipping address saved!");
        await onSuccess?.();
        onClose?.();
      }
    } catch (error) {
      console.error("Shipping address save error:", error);
      if (error?.code === "auth/email-already-in-use") {
        toast.error("Email already registered. Please sign in instead.");
      } else if (error?.code === "auth/invalid-email") {
        toast.error("Please enter a valid email address.");
      } else if (error?.code === "auth/weak-password") {
        toast.error("Choose a stronger password.");
      } else {
        toast.error("Unable to save your details. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleContinueToCheckout = () => {
    closeCredentialsModal();
    navigate("/checkout");
  };

  return (
    <>
      {/* Shipping Address Modal */}
      <div className="fixed inset-0 bg-black/50 flex justify-center items-center z-50 px-4">
        <div className="bg-[#FFFCF7] text-[#3F3528] p-6 sm:p-8 rounded-2xl w-full max-w-md sm:max-w-lg md:max-w-2xl shadow-lg relative overflow-y-auto max-h-[90vh]">
          <button
            onClick={handleClose}
            className="absolute top-4 right-4 text-[#7D7262] hover:text-[#8A6517] text-2xl font-bold"
            type="button"
            aria-label="Close shipping address"
          >
            {"\u00D7"}
          </button>

          <h2 className="text-2xl sm:text-3xl font-semibold mb-2 text-center text-[#3F3528]">
            Shipping Address
          </h2>

          <form
            onSubmit={handleSubmit}
            className="grid grid-cols-1 sm:grid-cols-2 gap-4"
          >
            <input
              name="title"
              placeholder="Title"
              value={formData.title}
              onChange={handleChange}
              required
              className="border border-[#E7D8B8] bg-white p-3 rounded-lg outline-none focus:ring-2 focus:ring-[#D4AF37] focus:border-[#D4AF37] transition"
            />

            <input
              name="firstName"
              placeholder="First Name"
              value={formData.firstName}
              onChange={handleChange}
              required
              className="border border-[#E7D8B8] bg-white p-3 rounded-lg outline-none focus:ring-2 focus:ring-[#D4AF37] focus:border-[#D4AF37] transition"
            />

            <input
              name="lastName"
              placeholder="Last Name"
              value={formData.lastName}
              onChange={handleChange}
              required
              className="border border-[#E7D8B8] bg-white p-3 rounded-lg outline-none focus:ring-2 focus:ring-[#D4AF37] focus:border-[#D4AF37] transition"
            />

            <input
              name="phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              placeholder="Phone (e.g. 08030611606)"
              value={formData.phone}
              onChange={handleChange}
              maxLength={11}
              pattern="0[0-9]{10}"
              title="Enter 11 digits starting with 0 (08030611606)"
              required
              className="border border-[#E7D8B8] bg-white p-3 rounded-lg outline-none focus:ring-2 focus:ring-[#D4AF37] focus:border-[#D4AF37] transition"
            />

            <input
              name="email"
              type="email"
              placeholder="Email"
              value={formData.email}
              onChange={handleChange}
              required
              className="border border-[#E7D8B8] bg-white p-3 rounded-lg sm:col-span-2 outline-none focus:ring-2 focus:ring-[#D4AF37] focus:border-[#D4AF37] transition"
            />

            {/* ✅ FULL ADDRESS (replaces City + State) */}
            <textarea
              name="fullAddress"
              placeholder="Full Address (Street / City / State / Landmark)"
              value={formData.fullAddress}
              onChange={handleChange}
              required
              rows={3}
              className="border border-[#E7D8B8] bg-white p-3 rounded-lg sm:col-span-2 outline-none focus:ring-2 focus:ring-[#D4AF37] focus:border-[#D4AF37] transition"
            />

            {authReady && !currentUser && (
              <div className="sm:col-span-2 rounded-xl border border-[#E7D8B8] bg-[#F3E9D7] p-4 space-y-3">
                <h3 className="font-semibold text-[#3F3528]">Create your account password</h3>
                <p className="text-sm text-[#756653]">
                  Choose a password you can remember. You'll use it to sign in and view your orders.
                </p>
                <div>
                  <label htmlFor="folange-checkout-password" className="block text-sm font-medium mb-1">
                    Password (minimum 8 characters)
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="folange-checkout-password"
                      type={showPassword ? "text" : "password"}
                      value={accountPassword}
                      onChange={(e) => setAccountPassword(e.target.value)}
                      autoComplete="new-password"
                      minLength={8}
                      required
                      className="min-w-0 flex-1 border border-[#E7D8B8] bg-white p-3 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="border border-[#E7D8B8] px-3 rounded-lg text-sm text-[#8A6517]"
                    >
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                </div>
                <div>
                  <label htmlFor="folange-checkout-confirm-password" className="block text-sm font-medium mb-1">
                    Confirm password
                  </label>
                  <input
                    id="folange-checkout-confirm-password"
                    type={showPassword ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    minLength={8}
                    required
                    className="w-full border border-[#E7D8B8] bg-white p-3 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                  />
                  {confirmPassword && accountPassword !== confirmPassword && (
                    <p role="alert" className="text-red-600 text-sm mt-1">Passwords do not match.</p>
                  )}
                </div>
              </div>
            )}

            <div className="sm:col-span-2 mt-6">
              <button
                type="submit"
                className="w-full bg-[#8A6517] hover:bg-[#6F5012] text-white py-3 rounded-lg font-semibold transition"
                disabled={saving || loadingProfile || !authReady}
              >
                {saving ? "Saving..." : "Save Shipping Address"}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Global reusable credentials modal */}
      <CredentialsModal
        show={showCredentialsModal}
        email={newAccount?.email}
        password=""
        onClose={closeCredentialsModal}
        onContinue={handleContinueToCheckout}
      />
    </>
  );
};

export default ShippingAddress;