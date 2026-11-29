
import React, { useEffect, useMemo, useState, useRef } from "react";

import {
  collection,
  query,
  where,
  getDocsFromServer,
  addDoc,
  updateDoc,
  doc,
  serverTimestamp,
} from "firebase/firestore";

import { db } from "../firebase";
import { useMyContext } from "../Context/MyContext";
import {
  FOLANGE_SPA_MEDIA_ROOT,
  FOLANGE_SERVICES_MEDIA_ROOT,
  folangeCollectionPath,
} from "../config/folangePaths";

import { useNavigate } from "react-router-dom";
import { CATALOGUE_KEYS, getCatalogueCacheKey, loadCatalogue, invalidateCatalogue } from "../utils/catalogueCache";

import { toast } from "react-toastify";
import { motion, AnimatePresence } from "framer-motion";

import {
  FaSpa,
  FaPlus,
  FaEdit,
  FaTrash,
  FaClock,
  FaCalendarAlt,
  FaTimes,
  FaSearch,
  FaCheckCircle,
  FaImage,
  FaEye,
  FaEyeSlash,
  FaArrowRight,
} from "react-icons/fa";

const CLOUDINARY_CLOUD_NAME =
  process.env.REACT_APP_CLOUDINARY_CLOUD_NAME;

const CLOUDINARY_UPLOAD_PRESET =
  process.env.REACT_APP_CLOUDINARY_UPLOAD_PRESET;

const SPA_CATEGORIES = [
  "Massage Therapy",
  "Facial Treatments",
  "Body Treatments",
  "Manicure & Pedicure",
  "Wellness & Relaxation",
  "Spa Packages",
  "Other Treatments",
];

const SERVICE_CATEGORIES = [
  "Makeup & Makeovers", "Hair Styling", "Nail Care",
  "Lash & Brow Services", "Bridal Beauty", "Other Services",
];

// Enable only after booking checkout and verified payment routing are deployed.
const BOOKING_CHECKOUT_READY = true;

const INITIAL_FORM = {
  name: "",
  description: "",
  category: "",
  priceOriginal: "",
  priceDiscounted: "",
  duration: "60",
  depositPercentage: "50",
  allowDeposit: false,
  available: true,
  image: "",
};

const formatMoney = (value) =>
  new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));

const getPrice = (item) =>
  Number(item.priceDiscounted ?? item.priceOriginal ?? 0);

const getToday = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
};

const inputClass =
  "w-full border border-[#E6D5A9] rounded-xl px-4 py-3 " +
  "outline-none focus:ring-2 focus:ring-[#D4B975] bg-white text-sm";

const primaryButton =
  "bg-[#8A6517] hover:bg-[#6F5012] text-white rounded-xl " +
  "px-5 py-3 font-semibold transition disabled:opacity-50";

export default function Spa({ onBookingRequest, bookingType = "spa" }) {
  const { currentUser, isAdmin: contextIsAdmin, setShowSignInModal } = useMyContext();
  const isAdmin = Boolean(contextIsAdmin && currentUser?.uid);
  const navigate = useNavigate();
  const isService = bookingType === "service";
  const CATEGORIES = isService ? SERVICE_CATEGORIES : SPA_CATEGORIES;
  const collectionName = isService ? "beautyServices" : "spaTreatments";
  const mediaFolder = isService ? FOLANGE_SERVICES_MEDIA_ROOT : FOLANGE_SPA_MEDIA_ROOT;
  const cataloguePrefix = isService ? CATALOGUE_KEYS.SERVICES : CATALOGUE_KEYS.SPA;
  const cacheKey = getCatalogueCacheKey(cataloguePrefix, isAdmin, currentUser?.uid);
  const [loadedKey, setLoadedKey] = useState("");
  const [reload, setReload] = useState(0);
  const activeKey = useRef(cacheKey);
  activeKey.current = cacheKey;
  const bookingEnabled = BOOKING_CHECKOUT_READY;
  const label = isService ? "Service" : "Treatment";
  const heading = isService ? "Beauty Services" : "Spa & Wellness";

  const [treatments, setTreatments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [category, setCategory] = useState("All Treatments");
  const [search, setSearch] = useState("");
  const [visibleCount, setVisibleCount] = useState(6);

  const [showForm, setShowForm] = useState(false);
  const [editingTreatment, setEditingTreatment] = useState(null);
  const [form, setForm] = useState({ ...INITIAL_FORM });

  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState("");
  const [saving, setSaving] = useState(false);

  const [selectedTreatment, setSelectedTreatment] = useState(null);
  const [appointmentDate, setAppointmentDate] = useState("");
  const [appointmentTime, setAppointmentTime] = useState("");
  const [paymentOption, setPaymentOption] = useState("full");

  const busyRef = useRef(false);

  // ============================================================
  // FIRESTORE COLLECTION
  // ============================================================

  const spaCollection = useMemo(
    () =>
      collection(
        db,
        ...folangeCollectionPath(collectionName)
      ),
    [collectionName]
  );

  // ============================================================
  // LOAD SPA TREATMENTS
  // ============================================================

  useEffect(() => {
    let disposed = false;
    setLoading(true);
    setLoadError("");
    setTreatments([]);
    const treatmentQuery = isAdmin ? spaCollection : query(spaCollection, where("available", "==", true));
    loadCatalogue(cacheKey, async () => {
      const snapshot = await getDocsFromServer(treatmentQuery);
      return snapshot.docs.map((entry) => ({ ...entry.data(), id: entry.id }))
        .filter((entry) => !entry.archived)
        .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    }).then((records) => {
      if (disposed) return;
      setTreatments(records);
      setLoadedKey(cacheKey);
      setLoading(false);
    }).catch((error) => {
      if (disposed) return;
      console.error("Catalogue error:", error);
      setLoadError("Unable to load the catalogue. Please try again.");
      setLoading(false);
    });
    return () => { disposed = true; };
  }, [spaCollection, isAdmin, cacheKey, reload]);

  useEffect(() => {
    setSelectedTreatment(null);
    setShowForm(false);
  }, [cacheKey]);

  const applyLocalChange = (id, patch, remove = false) => {
    invalidateCatalogue(cataloguePrefix);
    if (activeKey.current !== cacheKey) return;
    setTreatments((previous) => {
      if (remove) return previous.filter((item) => item.id !== id);
      if (previous.some((item) => item.id === id)) {
        return previous.map((item) => item.id === id ? { ...item, ...patch } : item);
      }
      return [{ ...patch, id }, ...previous];
    });
  };

  // ============================================================
  // IMAGE PREVIEW
  // ============================================================

  useEffect(() => {
    if (!imageFile) {
      setImagePreview("");
      return;
    }

    const url = URL.createObjectURL(imageFile);

    setImagePreview(url);

    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  // ============================================================
  // CATEGORY AND SEARCH FILTER
  // ============================================================

  const filteredTreatments = useMemo(() => {
    const searchValue = search.trim().toLowerCase();

    return (loadedKey === cacheKey ? treatments : []).filter((item) => {
      if (!isAdmin && item.available !== true) {
        return false;
      }

      const matchesCategory =
        category === "All Treatments" ||
        item.category === category;

      const matchesSearch =
        !searchValue ||
        [item.name, item.description, item.category]
          .join(" ")
          .toLowerCase()
          .includes(searchValue);

      return matchesCategory && matchesSearch;
    });
  }, [treatments, category, search, isAdmin, loadedKey, cacheKey]);

  useEffect(() => {
    setVisibleCount(6);
  }, [category, search]);

  // ============================================================
  // MODAL SCROLL AND ESCAPE HANDLING
  // ============================================================

  useEffect(() => {
    if (!showForm && !selectedTreatment) return;

    const previousOverflow = document.body.style.overflow;

    document.body.style.overflow = "hidden";

    const handleEscape = (event) => {
      if (event.key === "Escape" && !busyRef.current) {
        setShowForm(false);
        setSelectedTreatment(null);
      }
    };

    window.addEventListener("keydown", handleEscape);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleEscape);
    };
  }, [showForm, selectedTreatment]);

  // ============================================================
  // CLOUDINARY IMAGE UPLOAD
  // ============================================================

  const uploadImage = async (file) => {
    if (!(file instanceof File)) {
      throw new Error("Select a valid image.");
    }

    if (!file.type.startsWith("image/")) {
      throw new Error("Only image files are allowed.");
    }

    if (file.size > 10 * 1024 * 1024) {
      throw new Error("Image size must not exceed 10MB.");
    }

    if (
      !CLOUDINARY_CLOUD_NAME ||
      !CLOUDINARY_UPLOAD_PRESET
    ) {
      throw new Error("Cloudinary configuration is missing.");
    }

    const data = new FormData();

    data.append("file", file);
    data.append(
      "upload_preset",
      CLOUDINARY_UPLOAD_PRESET
    );

    data.append(
      "folder",
      mediaFolder
    );

    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`,
      {
        method: "POST",
        body: data,
      }
    );

    const result = await response.json();

    if (!response.ok || !result.secure_url) {
      throw new Error(
        result?.error?.message || "Image upload failed."
      );
    }

    return result.secure_url;
  };

  // ============================================================
  // ADMIN: ADD TREATMENT
  // ============================================================

  const openAddForm = () => {
    if (!isAdmin || !currentUser?.uid || loading || loadedKey !== cacheKey) return;

    setEditingTreatment(null);
    setForm({ ...INITIAL_FORM });
    setImageFile(null);
    setShowForm(true);
  };

  // ============================================================
  // ADMIN: EDIT TREATMENT
  // ============================================================

  const openEditForm = (item) => {
    if (!isAdmin || !currentUser?.uid || loading || loadedKey !== cacheKey) return;

    setEditingTreatment(item);

    setForm({
      name: item.name || "",
      description: item.description || "",
      category: item.category || "",
      priceOriginal: String(item.priceOriginal ?? ""),
      priceDiscounted: String(item.priceDiscounted ?? ""),
      duration: String(item.duration || 60),
      depositPercentage: String(
        item.depositPercentage ?? 50
      ),
      allowDeposit: Boolean(item.allowDeposit),
      available: item.available === true,
      image: item.image || "",
    });

    setImageFile(null);
    setShowForm(true);
  };

  const closeForm = () => {
    if (busyRef.current) return;

    setShowForm(false);
    setEditingTreatment(null);
    setImageFile(null);
    setForm({ ...INITIAL_FORM });
  };

  const handleInputChange = (event) => {
    const { name, value, type, checked } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: type === "checkbox" ? checked : value,
    }));
  };

  // ============================================================
  // ADMIN: SAVE TREATMENT
  // ============================================================

  const handleSave = async (event) => {
    event.preventDefault();

    if (!isAdmin || !currentUser?.uid) {
      toast.error("Administrator access is required.");
      return;
    }

    if (busyRef.current || loading || loadedKey !== cacheKey) return;

    const name = form.name.trim();
    const description = form.description.trim();

    const originalPrice = Number(form.priceOriginal);

    const discountedPrice =
      form.priceDiscounted === ""
        ? null
        : Number(form.priceDiscounted);

    const duration = Number(form.duration);
    const depositPercentage = Number(
      form.depositPercentage
    );

    if (!name || !description || !form.category) {
      toast.error("Complete all required fields.");
      return;
    }

    if (!CATEGORIES.includes(form.category)) {
      toast.error("Select a valid treatment category.");
      return;
    }

    if (
      !Number.isFinite(originalPrice) ||
      originalPrice <= 0
    ) {
      toast.error("Enter a valid treatment price.");
      return;
    }

    if (
      discountedPrice !== null &&
      (
        !Number.isFinite(discountedPrice) ||
        discountedPrice <= 0 ||
        discountedPrice > originalPrice
      )
    ) {
      toast.error("Enter a valid discounted price.");
      return;
    }

    if (
      !Number.isInteger(duration) ||
      duration < 15 ||
      duration > 480
    ) {
      toast.error(
        "Duration must be between 15 and 480 minutes."
      );
      return;
    }

    if (
      form.allowDeposit &&
      (
        !Number.isFinite(depositPercentage) ||
        depositPercentage <= 0 ||
        depositPercentage >= 100
      )
    ) {
      toast.error(
        "Deposit percentage must be between 1 and 99."
      );
      return;
    }

    busyRef.current = true;
    setSaving(true);

    try {
      let imageUrl = form.image || "";

      if (imageFile) {
        imageUrl = await uploadImage(imageFile);
      }

      if (!imageUrl) {
        throw new Error("Upload a treatment image.");
      }

      const payload = {
        name,
        description,
        category: form.category,
        priceOriginal:
          Math.round(originalPrice * 100) / 100,
        priceDiscounted:
          discountedPrice === null
            ? null
            : Math.round(discountedPrice * 100) / 100,

        duration,

        allowDeposit: Boolean(form.allowDeposit),

        depositPercentage: form.allowDeposit
          ? depositPercentage
          : 0,

        available: Boolean(form.available),
        status: form.available ? "Available" : "Unavailable",
        archived: false,
        image: imageUrl,

        type: bookingType,
        currency: "NGN",
        storeId: "folange",

        updatedAt: serverTimestamp(),
        updatedBy: currentUser.uid,
      };

      if (editingTreatment) {
        await updateDoc(
          doc(spaCollection, editingTreatment.id),
          payload
        );

        applyLocalChange(editingTreatment.id, { ...payload, updatedAt: new Date() });
        toast.success(`${label} updated successfully.`);
      } else {
        const createdRef = await addDoc(spaCollection, {
          ...payload,
          createdAt: serverTimestamp(),
          createdBy: currentUser.uid,
        });

        applyLocalChange(createdRef.id, { ...payload, createdAt: new Date(), updatedAt: new Date(), createdBy: currentUser.uid });
        toast.success(`${label} added successfully.`);
      }

      setShowForm(false);
      setEditingTreatment(null);
      setForm({ ...INITIAL_FORM });
      setImageFile(null);

    } catch (error) {
      console.error("Spa treatment save error:", error);

      toast.error(
        error.message || "Unable to save treatment."
      );

    } finally {
      busyRef.current = false;
      setSaving(false);
    }
  };

  // ============================================================
  // ADMIN: TOGGLE VISIBILITY
  // ============================================================

  const toggleAvailability = async (item) => {
    if (!isAdmin || !currentUser?.uid) return;

    if (busyRef.current || loading || loadedKey !== cacheKey) return;
    busyRef.current = true;
    try {
      await updateDoc(
        doc(spaCollection, item.id),
        {
          available: !item.available,
          status: item.available ? "Unavailable" : "Available",
          updatedAt: serverTimestamp(),
          updatedBy: currentUser.uid,
        }
      );

      applyLocalChange(item.id, { available: !item.available, status: item.available ? "Unavailable" : "Available" });
      toast.success(
        item.available
          ? "Treatment is now unavailable."
          : "Treatment is now available."
      );

    } catch (error) {
      toast.error("Unable to update treatment availability.");
    } finally { busyRef.current = false; }
  };

  // ============================================================
  // ADMIN: ARCHIVE TREATMENT
  // Preserve historical booking references.
  // ============================================================

  const removeTreatment = async (item) => {
    if (!isAdmin || !currentUser?.uid) return;

    const confirmed = window.confirm(
      `Remove "${item.name}" from the spa catalogue?`
    );

    if (!confirmed) return;

    if (busyRef.current || loading || loadedKey !== cacheKey) return;
    busyRef.current = true;
    try {
      await updateDoc(
        doc(spaCollection, item.id),
        {
          archived: true,
          available: false,
          status: "Archived",
          archivedAt: serverTimestamp(),
          archivedBy: currentUser.uid,
          updatedAt: serverTimestamp(),
        }
      );

      applyLocalChange(item.id, {}, true);
      toast.success(`${label} removed.`);

    } catch (error) {
      toast.error("Unable to remove treatment.");
    } finally { busyRef.current = false; }
  };

  // ============================================================
  // CUSTOMER: OPEN BOOKING MODAL
  // ============================================================

  const openBooking = (item) => {
    if (!item.available || item.archived) {
      toast.info("This treatment is currently unavailable.");
      return;
    }

    setSelectedTreatment(item);
    setAppointmentDate("");
    setAppointmentTime("");
    setPaymentOption("full");
  };

  const closeBooking = () => {
    setSelectedTreatment(null);
    setAppointmentDate("");
    setAppointmentTime("");
    setPaymentOption("full");
  };

  const selectedPrice = selectedTreatment
    ? getPrice(selectedTreatment)
    : 0;

  const payableAmount =
    paymentOption === "deposit" &&
    selectedTreatment?.allowDeposit
      ? Math.round(
          selectedPrice *
          Number(selectedTreatment.depositPercentage)
        ) / 100
      : selectedPrice;

  const outstandingBalance = Math.max(
    0,
    Math.round(
      (selectedPrice - payableAmount) * 100
    ) / 100
  );

  // ============================================================
  // CUSTOMER: PREPARE BOOKING REQUEST
  //
  // The booking backend must verify price, availability,
  // authentication and appointment capacity.
  // No payment or booking confirmation happens here.
  // ============================================================

  const handleContinueBooking = () => {
    if (!currentUser?.uid) {
      toast.info("Please sign in to book your appointment.");
      closeBooking();
      setShowSignInModal?.(true);
      return;
    }

    if (!selectedTreatment) return;

    const latestTreatment = treatments.find(
      (item) => item.id === selectedTreatment.id
    );

    if (!latestTreatment?.available || latestTreatment.archived) {
      toast.error("This treatment is no longer available.");
      closeBooking();
      return;
    }

    if (!appointmentDate || !appointmentTime) {
      toast.error("Select your preferred appointment date and time.");
      return;
    }

    if (appointmentDate < getToday()) {
      toast.error("Select a current or future appointment date.");
      return;
    }

    const appointmentTimestamp = Date.parse(
      `${appointmentDate}T${appointmentTime}:00+01:00`
    );

    if (
      !Number.isFinite(appointmentTimestamp) ||
      appointmentTimestamp <= Date.now()
    ) {
      toast.error("Select a future appointment time.");
      return;
    }

    if (
      paymentOption === "deposit" &&
      !latestTreatment.allowDeposit
    ) {
      toast.error("Deposit payment is no longer available.");
      setPaymentOption("full");
      return;
    }

    if (!bookingEnabled) {
      toast.info(
        "Online booking checkout is not yet connected."
      );
      return;
    }

    const draft = {
      treatmentId: latestTreatment.id,
      bookingType,
      appointmentDate,
      appointmentTime,
      timezone: "Africa/Lagos",
      paymentOption,
    };
    if (typeof onBookingRequest === "function") {
      onBookingRequest(draft);
    } else {
      // Draft is not a payment authorization or an appointment reservation.
      try { sessionStorage.setItem(`folange_booking_draft_${currentUser.uid}`, JSON.stringify(draft)); } catch {}
      navigate("/checkout?mode=booking", { state: { ...draft, mode: "booking" } });
    }
    closeBooking();
  };

  // ============================================================
  // RENDER
  // ============================================================

  return (
    <section
            className="bg-[#FFFCF7] py-16 sm:py-24"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

        {/* SECTION HEADING */}

        <div className="text-center mb-12">

          <div className="inline-flex items-center gap-2 text-[#8A6517] mb-4">
            <FaSpa />
            <span className="text-xs uppercase tracking-widest font-semibold">
              Folange Beauty Lounge
            </span>
          </div>

          <h2 className="text-4xl md:text-5xl font-serif text-[#3F3528] mb-4">
            {heading}
          </h2>

          <div className="h-1 w-16 bg-[#8A6517] mx-auto mb-6 rounded-full" />

          <p className="text-[#7D7262] max-w-2xl mx-auto leading-relaxed">
            {isService ? "Discover professional beauty services tailored to your personal style." : "Relax, rejuvenate and restore your natural confidence. Discover our carefully curated spa treatments and personal wellness experiences."}
          </p>

        </div>

        {/* SEARCH AND ADMIN ACTION */}

        <div className="flex flex-col sm:flex-row justify-between gap-4 mb-6">

          <div className="relative w-full sm:max-w-sm">

            <FaSearch className="absolute top-4 left-4 text-[#9C8F7D]" />

            <input
              type="search"
              aria-label="Search catalogue"
              placeholder="Search catalogue..."
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
              className={`${inputClass} pl-11`}
            />

          </div>

          {isAdmin && (
            <button
              type="button"
              onClick={openAddForm}
              className={`${primaryButton} flex items-center justify-center gap-2`}
            >
              <FaPlus />
              Add {label}
            </button>
          )}

        </div>

        <div className="flex justify-end mb-3">
          <button type="button" disabled={loading || saving} className="text-sm text-[#8A6517] underline disabled:opacity-50" onClick={() => { if (busyRef.current) return; invalidateCatalogue(cataloguePrefix); setReload((n) => n + 1); }}>Refresh catalogue</button>
        </div>

        {/* CATEGORY FILTER */}

        <div className="flex gap-2 overflow-x-auto pb-4 mb-8">

          {["All Treatments", ...CATEGORIES].map(
            (item) => (
              <button
                type="button"
                key={item}
                onClick={() => setCategory(item)}
                className={`px-5 py-2.5 rounded-full text-sm font-medium whitespace-nowrap transition ${
                  category === item
                    ? "bg-[#8A6517] text-white"
                    : "bg-white text-[#7D7262] border border-[#E6D5A9] hover:border-[#B08D45]"
                }`}
              >
                {item}
              </button>
            )
          )}

        </div>

        {/* LOADING */}

        {loading && (
          <div className="text-center py-20">
            <div className="w-10 h-10 border-4 border-[#F3E9D7] border-t-[#8A6517] rounded-full animate-spin mx-auto mb-4" />

            <p className="text-[#7D7262]">
              Loading catalogue...
            </p>
          </div>
        )}

        {/* ERROR */}

        {!loading && loadError && (
          <div className="bg-red-50 text-red-700 rounded-xl p-5 text-center">
            {loadError}
            <button type="button" className="ml-3 underline" onClick={() => { invalidateCatalogue(cataloguePrefix); setReload((n) => n + 1); }}>Retry</button>
          </div>
        )}

        {/* EMPTY STATE */}

        {!loading &&
          !loadError &&
          filteredTreatments.length === 0 && (
            <div className="text-center py-20 bg-white rounded-3xl border border-[#E7D8B8]">

              <FaSpa className="text-5xl text-[#D4B975] mx-auto mb-5" />

              <h3 className="text-xl font-serif text-[#3F3528]">
                No {isService ? "services" : "treatments"} found
              </h3>

              <p className="text-[#7D7262] mt-2">
                {isAdmin
                  ? `Add a ${label.toLowerCase()} to your catalogue.`
                  : "Please check back for more experiences."}
              </p>

              {isAdmin && (
                <button
                  type="button"
                  onClick={openAddForm}
                  className={`${primaryButton} mt-6`}
                >
                  Add Your First {label}
                </button>
              )}

            </div>
          )}

        {/* TREATMENT CARDS */}

        {!loading && !loadError && (

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">

            {filteredTreatments
              .slice(0, visibleCount)
              .map((item) => {

                const price = getPrice(item);

                const discount =
                  Number(item.priceOriginal) > price;

                return (
                  <motion.article
                    key={item.id}
                    initial={{ opacity: 0, y: 18 }}
                    animate={{ opacity: 1, y: 0 }}
                    whileHover={{ y: -4 }}
                    className="bg-white rounded-2xl border border-[#E7D8B8] shadow-sm hover:shadow-xl transition overflow-hidden flex flex-col"
                  >

                    {/* IMAGE */}

                    <div className="relative h-64 overflow-hidden bg-[#FFFCF7]">

                      {item.image ? (
                        <img
                          src={item.image}
                          alt={item.name}
                          loading="lazy"
                          className="w-full h-full object-cover transition duration-500 hover:scale-105"
                        />
                      ) : (
                        <div className="h-full flex items-center justify-center">
                          <FaSpa className="text-5xl text-[#E6D5A9]" />
                        </div>
                      )}

                      <span className={`absolute top-4 left-4 px-3 py-1.5 text-xs font-semibold rounded-full ${
                        item.available
                          ? "bg-white text-green-700"
                          : "bg-red-100 text-red-700"
                      }`}>
                        {item.available
                          ? "Available"
                          : "Unavailable"}
                      </span>

                      {discount && (
                        <span className="absolute bottom-4 left-4 bg-[#8A6517] text-white px-3 py-1 rounded-full text-xs">
                          {Math.round(
                            (
                              1 -
                              price / Number(item.priceOriginal)
                            ) * 100
                          )}% OFF
                        </span>
                      )}

                      {/* ADMIN CONTROLS */}

                      {isAdmin && (
                        <div className="absolute top-4 right-4 flex gap-2">

                          <button
                            type="button"
                            aria-label="Edit treatment"
                            title="Edit treatment"
                            onClick={() => openEditForm(item)}
                            className="bg-white text-[#3F3528] p-3 rounded-full shadow hover:text-[#8A6517]"
                          >
                            <FaEdit />
                          </button>

                          <button
                            type="button"
                            aria-label="Toggle availability"
                            title="Toggle availability"
                            onClick={() => toggleAvailability(item)}
                            className="bg-white text-[#3F3528] p-3 rounded-full shadow"
                          >
                            {item.available
                              ? <FaEye />
                              : <FaEyeSlash />}
                          </button>

                          <button
                            type="button"
                            aria-label="Remove treatment"
                            title="Remove treatment"
                            onClick={() => removeTreatment(item)}
                            className="bg-white text-red-600 p-3 rounded-full shadow"
                          >
                            <FaTrash />
                          </button>

                        </div>
                      )}

                    </div>

                    {/* CARD CONTENT */}

                    <div className="p-6 flex flex-col flex-grow">

                      <p className="text-xs uppercase tracking-wider text-[#8A6517] font-semibold mb-2">
                        {item.category}
                      </p>

                      <h3 className="font-serif text-2xl text-[#3F3528] mb-3">
                        {item.name}
                      </h3>

                      <p className="text-[#7D7262] text-sm leading-relaxed mb-5">
                        {String(item.description || "").length > 140
                          ? `${item.description.slice(0, 140)}...`
                          : item.description}
                      </p>

                      <div className="flex items-center gap-2 text-sm text-[#7D7262] mb-4">
                        <FaClock className="text-[#8A6517]" />
                        {item.duration} minutes
                      </div>

                      <div className="mt-auto">

                        <div className="flex items-center gap-3 mb-3">

                          <span className="text-2xl font-bold text-[#8A6517]">
                            {formatMoney(price)}
                          </span>

                          {discount && (
                            <span className="text-[#9C8F7D] line-through text-sm">
                              {formatMoney(item.priceOriginal)}
                            </span>
                          )}

                        </div>

                        {item.allowDeposit && (
                          <p className="text-xs text-green-700 mb-4">
                            {item.depositPercentage}% booking deposit available
                          </p>
                        )}

                        <button
                          type="button"
                          disabled={!item.available}
                          onClick={() => openBooking(item)}
                          className={`${primaryButton} w-full flex items-center justify-center gap-2`}
                        >
                          <FaCalendarAlt />

                          {item.available
                            ? "Book Appointment"
                            : "Currently Unavailable"}

                        </button>

                      </div>

                    </div>

                  </motion.article>
                );
              })}

          </div>
        )}

        {/* LOAD MORE */}

        {!loading &&
          visibleCount < filteredTreatments.length && (
            <div className="text-center mt-10">

              <button
                type="button"
                onClick={() =>
                  setVisibleCount((previous) => previous + 6)
                }
                className="border border-[#8A6517] text-[#8A6517] rounded-xl px-8 py-3 hover:bg-[#8A6517] hover:text-white transition"
              >
                Explore More {isService ? "Services" : "Treatments"}
              </button>

            </div>
          )}

      </div>

      {/* ======================================================
          ADMIN ADD / EDIT MODAL
      ====================================================== */}

      <AnimatePresence>

        {showForm && isAdmin && loadedKey === cacheKey && (

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={closeForm}
          >

            <motion.div
              initial={{ scale: 0.96, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.96, y: 20 }}
              role="dialog"
              aria-modal="true"
              aria-label="Manage spa treatment"
              onClick={(event) => event.stopPropagation()}
              className="bg-white w-full max-w-2xl rounded-2xl max-h-[92vh] overflow-y-auto shadow-2xl"
            >

              <div className="sticky top-0 bg-white z-10 flex justify-between items-center border-b p-6">

                <div>
                  <p className="text-xs text-[#8A6517] uppercase tracking-widest">
                    Folange Administration
                  </p>

                  <h3 className="text-2xl font-serif text-[#3F3528] mt-1">
                    {editingTreatment
                      ? `Edit ${label}`
                      : `Add ${label}`}
                  </h3>
                </div>

                <button
                  type="button"
                  aria-label="Close"
                  disabled={saving}
                  onClick={closeForm}
                  className="text-[#7D7262] hover:text-red-600 p-2"
                >
                  <FaTimes size={22} />
                </button>

              </div>

              <form onSubmit={handleSave} className="p-6 space-y-5">

                {/* TREATMENT NAME */}

                <div>
                  <label className="block text-sm font-semibold mb-2">
                    {label} Name
                  </label>

                  <input
                    required
                    name="name"
                    value={form.name}
                    onChange={handleInputChange}
                    placeholder="e.g. Swedish Massage"
                    className={inputClass}
                  />
                </div>

                {/* CATEGORY */}

                <div>
                  <label className="block text-sm font-semibold mb-2">
                    {label} Category
                  </label>

                  <select
                    required
                    name="category"
                    value={form.category}
                    onChange={handleInputChange}
                    className={inputClass}
                  >

                    <option value="">Select category</option>

                    {CATEGORIES.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}

                  </select>
                </div>

                {/* DESCRIPTION */}

                <div>
                  <label className="block text-sm font-semibold mb-2">
                    {label} Description
                  </label>

                  <textarea
                    required
                    rows={5}
                    name="description"
                    value={form.description}
                    onChange={handleInputChange}
                    placeholder="Describe this treatment..."
                    className={inputClass}
                  />
                </div>

                {/* PRICES */}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

                  <div>
                    <label className="block text-sm font-semibold mb-2">
                      Original Price (â‚¦)
                    </label>

                    <input
                      required
                      type="number"
                      min="0.01"
                      step="0.01"
                      name="priceOriginal"
                      value={form.priceOriginal}
                      onChange={handleInputChange}
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold mb-2">
                      Discounted Price (â‚¦)
                    </label>

                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      name="priceDiscounted"
                      value={form.priceDiscounted}
                      onChange={handleInputChange}
                      className={inputClass}
                      placeholder="Optional"
                    />
                  </div>

                </div>

                {/* DURATION */}

                <div>
                  <label className="block text-sm font-semibold mb-2">
                    Duration (Minutes)
                  </label>

                  <input
                    type="number"
                    required
                    name="duration"
                    min="15"
                    max="480"
                    step="1"
                    value={form.duration}
                    onChange={handleInputChange}
                    className={inputClass}
                  />
                </div>

                {/* IMAGE */}

                <div>
                  <label className="block text-sm font-semibold mb-2">
                    {label} Image
                  </label>

                  <div className="border-2 border-dashed border-[#E6D5A9] rounded-2xl p-4 bg-[#FFFCF7]">

                    {imagePreview || form.image ? (

                      <img
                        src={imagePreview || form.image}
                        alt="Treatment preview"
                        className="w-full h-48 object-cover rounded-xl mb-4"
                      />

                    ) : (

                      <div className="text-center py-8">
                        <FaImage className="mx-auto text-4xl text-[#D4B975] mb-3" />
                        <p className="text-sm text-[#7D7262]">
                          Upload a professional treatment image
                        </p>
                      </div>

                    )}

                    <input
                      type="file"
                      accept="image/*"
                      onChange={(event) =>
                        setImageFile(
                          event.target.files?.[0] || null
                        )
                      }
                      className="w-full text-sm"
                    />

                  </div>
                </div>

                {/* DEPOSIT CONFIGURATION */}

                <div className="bg-[#FFFCF7] rounded-xl p-5 space-y-4">

                  <label className="flex items-center gap-3">

                    <input
                      type="checkbox"
                      name="allowDeposit"
                      checked={form.allowDeposit}
                      onChange={handleInputChange}
                      className="w-5 h-5 accent-[#8A6517]"
                    />

                    <span className="font-medium text-sm">
                      Allow booking deposit
                    </span>

                  </label>

                  {form.allowDeposit && (

                    <div>
                      <label className="block text-sm font-semibold mb-2">
                        Required Deposit (%)
                      </label>

                      <input
                        type="number"
                        name="depositPercentage"
                        min="1"
                        max="99"
                        value={form.depositPercentage}
                        onChange={handleInputChange}
                        className={inputClass}
                      />
                    </div>

                  )}

                  <label className="flex items-center gap-3">

                    <input
                      type="checkbox"
                      name="available"
                      checked={form.available}
                      onChange={handleInputChange}
                      className="w-5 h-5 accent-[#8A6517]"
                    />

                    <span className="font-medium text-sm">
                      Available for booking
                    </span>

                  </label>

                </div>

                {/* SAVE */}

                <button
                  type="submit"
                  disabled={saving}
                  className={`${primaryButton} w-full`}
                >
                  {saving
                    ? `Saving ${label}...`
                    : editingTreatment
                      ? `Update ${label}`
                      : `Publish ${label}`}
                </button>

              </form>

            </motion.div>

          </motion.div>
        )}

      </AnimatePresence>

      {/* ======================================================
          CUSTOMER APPOINTMENT MODAL
      ====================================================== */}

      <AnimatePresence>

        {selectedTreatment && loadedKey === cacheKey && (

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeBooking}
            className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          >

            <motion.div
              initial={{ scale: 0.96, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.96, y: 20 }}
              role="dialog"
              aria-modal="true"
              aria-label="Spa appointment booking"
              onClick={(event) => event.stopPropagation()}
              className="bg-white w-full max-w-2xl rounded-2xl max-h-[92vh] overflow-y-auto shadow-2xl"
            >

              <div className="relative h-56 bg-[#FFFCF7]">

                {selectedTreatment.image && (
                  <img
                    src={selectedTreatment.image}
                    alt={selectedTreatment.name}
                    className="w-full h-full object-cover"
                  />
                )}

                <button
                  type="button"
                  aria-label="Close booking"
                  onClick={closeBooking}
                  className="absolute top-4 right-4 bg-white rounded-full p-3 shadow"
                >
                  <FaTimes />
                </button>

              </div>

              <div className="p-6 space-y-5">

                <div>
                  <p className="text-xs uppercase tracking-widest text-[#8A6517]">
                    Folange {isService ? "Beauty Experience" : "Spa Experience"}
                  </p>

                  <h3 className="font-serif text-3xl text-[#3F3528] mt-2">
                    {selectedTreatment.name}
                  </h3>

                  <p className="text-[#7D7262] mt-3 leading-relaxed">
                    {selectedTreatment.description}
                  </p>
                </div>

                <div className="flex justify-between items-center border-y py-4">

                  <span className="flex items-center gap-2 text-[#7D7262]">
                    <FaClock />
                    {selectedTreatment.duration} minutes
                  </span>

                  <span className="text-xl font-bold text-[#8A6517]">
                    {formatMoney(selectedPrice)}
                  </span>

                </div>

                {/* APPOINTMENT PREFERENCES */}

                <div>

                  <h4 className="text-lg font-semibold mb-3">
                    Select Your Preferred Appointment
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

                    <div>

                      <label className="block text-sm mb-2">
                        Preferred Date
                      </label>

                      <input
                        type="date"
                        min={getToday()}
                        value={appointmentDate}
                        onChange={(event) =>
                          setAppointmentDate(event.target.value)
                        }
                        className={inputClass}
                      />

                    </div>

                    <div>

                      <label className="block text-sm mb-2">
                        Preferred Time
                      </label>

                      <input
                        type="time"
                        value={appointmentTime}
                        onChange={(event) =>
                          setAppointmentTime(event.target.value)
                        }
                        className={inputClass}
                      />

                    </div>

                  </div>

                  <p className="text-xs text-[#7D7262] mt-3">
                    Appointment times are subject to availability.
                    Your preferred time is not yet reserved.
                  </p>

                </div>

                {/* PAYMENT OPTIONS */}

                <div>

                  <h4 className="text-lg font-semibold mb-3">
                    Payment Preference
                  </h4>

                  <label className={`flex items-center gap-3 border rounded-xl p-4 cursor-pointer mb-3 ${
                    paymentOption === "full"
                      ? "border-[#8A6517] bg-[#FFFCF7]"
                      : "border-[#E6D5A9]"
                  }`}>

                    <input
                      type="radio"
                      name="paymentOption"
                      value="full"
                      checked={paymentOption === "full"}
                      onChange={() => setPaymentOption("full")}
                      className="accent-[#8A6517]"
                    />

                    <div className="flex-grow">
                      <p className="font-semibold">
                        Full Payment
                      </p>

                      <p className="text-sm text-[#7D7262]">
                        Pay the complete treatment cost
                      </p>
                    </div>

                    <strong>
                      {formatMoney(selectedPrice)}
                    </strong>

                  </label>

                  {selectedTreatment.allowDeposit && (

                    <label className={`flex items-center gap-3 border rounded-xl p-4 cursor-pointer ${
                      paymentOption === "deposit"
                        ? "border-[#8A6517] bg-[#FFFCF7]"
                        : "border-[#E6D5A9]"
                    }`}>

                      <input
                        type="radio"
                        name="paymentOption"
                        value="deposit"
                        checked={paymentOption === "deposit"}
                        onChange={() =>
                          setPaymentOption("deposit")
                        }
                        className="accent-[#8A6517]"
                      />

                      <div className="flex-grow">

                        <p className="font-semibold">
                          Booking Deposit
                        </p>

                        <p className="text-sm text-[#7D7262]">
                          Pay {selectedTreatment.depositPercentage}% initially
                        </p>

                      </div>

                      <strong>
                        {formatMoney(
                          Math.round(
                            selectedPrice *
                            Number(selectedTreatment.depositPercentage)
                          ) / 100
                        )}
                      </strong>

                    </label>

                  )}

                </div>

                {/* BOOKING SUMMARY */}

                <div className="bg-[#FFFCF7] rounded-xl p-5 space-y-3">

                  <h4 className="font-semibold text-[#3F3528]">
                    Booking Summary
                  </h4>

                  <div className="flex justify-between text-sm">
                    <span>{label} Cost</span>
                    <span>{formatMoney(selectedPrice)}</span>
                  </div>

                  <div className="flex justify-between text-sm">
                    <span>Balance after selected payment</span>
                    <span>{formatMoney(outstandingBalance)}</span>
                  </div>

                  <div className="border-t pt-3 flex justify-between items-center">

                    <span className="font-semibold">
                      Estimated Amount Payable
                    </span>

                    <strong className="text-2xl text-[#8A6517]">
                      {formatMoney(payableAmount)}
                    </strong>

                  </div>

                </div>

                <button
                  type="button"
                  disabled={!bookingEnabled}
                  onClick={handleContinueBooking}
                  className={`${primaryButton} w-full flex justify-center items-center gap-3`}
                >
                  {bookingEnabled
                    ? "Continue to Checkout"
                    : "Online Booking Coming Soon"}

                  <FaArrowRight />
                </button>

                <p className="flex justify-center items-center gap-2 text-xs text-[#7D7262] text-center">
                  <FaCheckCircle className="text-green-700" />
                  No payment is collected at this stage.
                </p>

              </div>

            </motion.div>

          </motion.div>
        )}

      </AnimatePresence>

    </section>
  );
}


