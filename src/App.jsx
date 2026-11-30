
// src/App.js

import React, {
  useEffect,
  useRef,
  useState,
} from "react";

import {
  BrowserRouter as Router,
  Routes,
  Route,
  useLocation,
} from "react-router-dom";

import "./App.css";

// ============================================================
// MAIN COMPONENTS
// ============================================================

import AboutUs from "./components/About";
import Contact from "./components/Contact";
import Footer from "./components/Footer";
import Hero from "./components/Hero";
import Navbar from "./components/Navbar";
import Dishes from "./components/FoodDisplay";

// Dedicated Folange Spa
import Spa from "./components/Spa";

// Dedicated Folange Beauty Services
import BeautyServices from "./components/BeautyServices";

// Academy temporarily disabled
// import Academy from "./components/Academy";

import CookingItemDetail from "./components/CookingItemDetail";
import BottomNav from "./components/BottomNav";
import HomeCategorySlider from "./components/HomeCategorySlider";
import CheckoutPage from "./components/CheckoutPage";
import PaymentPage from "./components/PaymentPage";
import PaymentCallback from "./components/PaymentCallback";
import CredentialsModal from "./components/CredentialsModal";
import FAQ from "./components/FAQ";

import { useMyContext } from "./Context/MyContext";

// ============================================================
// ADMIN / INVENTORY PAGES
// ============================================================

import InventoryPage from "./components/InventoryPage";
import EditProduct from "./components/EditProduct";

// Public shareable product detail page
import PublicItemDetail from "./components/PublicItemDetail";

// Public gallery and gallery management
import Gallery from "./components/Gallery";
import GalleryManager from "./components/GalleryManager";

// ============================================================
// SECTION NAVIGATION ALIASES
// ============================================================

const SECTION_ALIASES = {
  home: [
    "home",
    "hero",
  ],

  store: [
    "store",
    "products",
    "shop",
    "cookingitems",
    "cooking-items",
    "cookingItems",
  ],

  about: [
    "about",
    "about-us",
    "aboutUs",
  ],

  spa: [
    "spa",
    "spa-treatments",
    "wellness",
  ],

  services: [
    "services",
    "beauty-services",
    "beautyServices",
    "our-services",
  ],

  gallery: [
    "gallery",
    "galary",
    "galery",
  ],

  faq: [
    "faq",
    "faqs",
  ],

  contact: [
    "contact",
    "contact-us",
  ],

  orders: [
    "orders",
  ],

  testimonials: [
    "testimonials",
  ],
};

// ============================================================
// RESOLVE NAVIGATION SECTION
// ============================================================

function resolveSectionId(value) {
  const sectionId = String(value || "")
    .replace(/^#/, "")
    .trim();

  if (!sectionId) {
    return "";
  }

  const matchedSection = Object.entries(
    SECTION_ALIASES
  ).find(([key, aliases]) => {
    return (
      key === sectionId ||
      aliases.includes(sectionId)
    );
  });

  return matchedSection
    ? matchedSection[0]
    : sectionId;
}

// ============================================================
// FIND SECTION ELEMENT
// ============================================================

function findSectionElement(sectionId) {
  const resolvedId = resolveSectionId(sectionId);

  const possibleIds =
    SECTION_ALIASES[resolvedId] ||
    [resolvedId];

  return possibleIds
    .map((id) => document.getElementById(id))
    .find(Boolean);
}

// ============================================================
// SCROLL TO SECTION
// ============================================================

function scrollToSection(sectionId) {
  const resolvedId = resolveSectionId(sectionId);

  const target = findSectionElement(resolvedId);

  if (!target && resolvedId !== "home") {
    return false;
  }

  const header = document.querySelector("header");

  const headerHeight =
    header?.getBoundingClientRect().height || 80;

  const top = target
    ? target.getBoundingClientRect().top +
      window.scrollY -
      headerHeight -
      12
    : 0;

  window.scrollTo({
    top: Math.max(top, 0),
    behavior: "smooth",
  });

  return true;
}

// ============================================================
// DEFERRED CATALOGUE LOADING
// ============================================================
//
// Shared by:
// - Spa
// - Beauty Services
//
// Each catalogue is mounted only when:
//
// 1. The visitor approaches the section.
// 2. The visitor navigates directly to its URL hash.
// 3. The visitor selects the section from navigation.
//
// Once mounted, the catalogue remains mounted until the
// visitor leaves the homepage.
//
// This prevents unnecessary Firestore reads when visitors
// are only interested in Beauty Store products.
//
// ============================================================

function DeferredCatalogue({
  sectionId,
  title,
  description,
  children,
}) {
  const sectionRef = useRef(null);

  const { hash } = useLocation();

  const [hasLoaded, setHasLoaded] = useState(
    () => resolveSectionId(hash) === sectionId
  );

  // ==========================================================
  // LOAD ON DIRECT HASH NAVIGATION
  // ==========================================================

  useEffect(() => {
    if (
      resolveSectionId(hash) === sectionId
    ) {
      setHasLoaded(true);
    }
  }, [hash, sectionId]);

  // ==========================================================
  // LOAD WHEN VISITOR APPROACHES THE SECTION
  // ==========================================================

  useEffect(() => {
    if (hasLoaded) {
      return;
    }

    const element = sectionRef.current;

    if (!element) {
      return;
    }

    // Browser fallback
    if (
      typeof IntersectionObserver ===
      "undefined"
    ) {
      setHasLoaded(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const isVisible = entries.some(
          (entry) => entry.isIntersecting
        );

        if (isVisible) {
          setHasLoaded(true);
          observer.disconnect();
        }
      },
      {
        rootMargin: "300px 0px",
        threshold: 0,
      }
    );

    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [hasLoaded]);

  // ==========================================================
  // RENDER CATALOGUE OR PLACEHOLDER
  // ==========================================================

  return (
    <div
      id={sectionId}
      ref={sectionRef}
      className="scroll-mt-40"
    >
      {hasLoaded ? (
        children
      ) : (
        <div className="bg-[#FFFCF7] py-16 px-4 text-center">

          <p className="text-xs uppercase tracking-widest text-[#8A6517]">
            Folange Beauty Lounge
          </p>

          <h2 className="text-3xl font-serif text-[#3F3528] mt-3">
            {title}
          </h2>

          <div className="h-1 w-12 rounded-full bg-[#8A6517] mx-auto mt-4" />

          <p className="text-[#7D7262] mt-3">
            {description}
          </p>

        </div>
      )}
    </div>
  );
}

// ============================================================
// DEFERRED SPA SECTION
// ============================================================

function DeferredSpa() {
  return (
    <DeferredCatalogue
      sectionId="spa"
      title="Spa & Beauty Services"
      description="Relax. Rejuvenate. Restore."
    >
      <Spa />
    </DeferredCatalogue>
  );
}

// ============================================================
// DEFERRED BEAUTY SERVICES SECTION
// ============================================================

function DeferredBeautyServices() {
  return (
    <DeferredCatalogue
      sectionId="services"
      title="Beauty Services"
      description="Professional beauty services tailored to your personal style."
    >
      <BeautyServices />
    </DeferredCatalogue>
  );
}

// ============================================================
// HANDLE HOME SECTION NAVIGATION FROM OTHER ROUTES
// ============================================================

function SectionNavigation() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (pathname !== "/" || !hash) {
      return;
    }

    const sectionId = resolveSectionId(hash);

    if (!sectionId) {
      return;
    }

    const frame = window.requestAnimationFrame(
      () => {
        scrollToSection(sectionId);
      }
    );

    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [pathname, hash]);

  return null;
}

// ============================================================
// MAIN APPLICATION
// ============================================================

function App() {
  const {
    showCredentialsModal,
    newAccount,
    closeCredentialsModal,
  } = useMyContext();

  // ==========================================================
  // BOTTOM NAVIGATION
  // ==========================================================

  const handleBottomNavClick = (tab) => {
    console.log("Navigating to:", tab);

    const sectionMap = {
      category: "cookingitems",
      preorder: "orders",
      available: "spa",
      wishlist: "testimonials",
      faq: "faq",

      // Dedicated Folange sections
      spa: "spa",
      services: "spa",
      beautyServices: "spa",
      store: "store",
      home: "home",
      gallery: "gallery",
      about: "about",
      contact: "contact",
    };

    const sectionId = sectionMap[tab];

    if (!sectionId) {
      return;
    }

    // Navigate back to homepage if the customer is
    // currently on another route.

    if (window.location.pathname !== "/") {
      window.location.assign(
        `/#${resolveSectionId(sectionId)}`
      );

      return;
    }

    const found = scrollToSection(sectionId);

    if (found) {
      window.history.replaceState(
        window.history.state,
        "",
        `#${resolveSectionId(sectionId)}`
      );
    } else {
      console.warn(
        `Bottom navigation target with id "${sectionId}" was not found.`
      );
    }
  };

  // ==========================================================
  // APPLICATION ROUTES
  // ==========================================================

  return (
    <Router>

      {/* Persistent navigation */}
      <Navbar />

      {/* Cross-route section navigation */}
      <SectionNavigation />

      <Routes>

        {/* ==================================================
            HOME PAGE
        ================================================== */}

        <Route
          path="/"
          element={
            <div className="bg-[#FFFCF7] pt-28 pb-20">

              {/* Hero section */}
              <Hero />

              {/* Homepage categories */}
              <HomeCategorySlider />

              {/* Folange Beauty Store */}
              <Dishes />

              {/* Dedicated Folange Spa & Wellness */}
              <DeferredSpa />

              {/* Dedicated Folange Beauty Services */}
              {/* Beauty Services merged into Spa */}

              {/* Folange Beauty Academy temporarily disabled */}
              {/* <Academy /> */}

              {/* Public Folange Gallery */}
              {/* <DeferredGallery /> */}

              {/* About Folange */}
              <AboutUs />

              {/* FAQ Section */}
              <section
                id="faq"
                className="scroll-mt-24"
              >
                <FAQ />
              </section>

              {/* Contact section */}
              <Contact />

              {/* Footer */}
              <Footer />

            </div>
          }
        />

        {/* ==================================================
            PRODUCT DETAILS
        ================================================== */}

        {/* Public shareable product page */}
        <Route
          path="/item/:id"
          element={<PublicItemDetail />}
        />

        {/* Internal product details */}
        <Route
          path="/product/:itemId"
          element={<CookingItemDetail />}
        />

        {/* ==================================================
            CHECKOUT
        ================================================== */}

        {/*
          Existing unified checkout.

          Current supported transactions:
          - Product orders
          - Shipment payments
          - Product balance payments

          Upcoming booking transactions:
          - Spa appointments
          - Beauty Services appointments
          - Booking deposit payments
          - Booking balance payments

          Booking functionality will be integrated into
          CheckoutPage.jsx without creating another route.
        */}

        <Route
          path="/checkout"
          element={<CheckoutPage />}
        />

        {/* ==================================================
            PAYMENT
        ================================================== */}

        <Route
          path="/payment"
          element={<PaymentPage />}
        />

        {/* Payment callback */}
        <Route
          path="/payment/callback"
          element={<PaymentCallback />}
        />

        {/* Temporary payment callback test route */}
        <Route
          path="/payment/callback/test"
          element={<PaymentCallback />}
        />

        {/* ==================================================
            INVENTORY & ADMIN
        ================================================== */}

        <Route
          path="/inventory"
          element={<InventoryPage />}
        />

        <Route
          path="/admin/edit-product/:id"
          element={<EditProduct />}
        />

        {/* ==================================================
            GALLERY MANAGEMENT
        ================================================== */}

        {/* Retain existing gallery upload/manage page */}
        {/* Gallery management temporarily disabled */}

      </Routes>

      {/* ====================================================
          BOTTOM NAVIGATION
      ==================================================== */}

      <BottomNav
        onNavigate={handleBottomNavClick}
      />

      {/* ====================================================
          CREDENTIALS MODAL
      ==================================================== */}

      <CredentialsModal
        show={showCredentialsModal}
        email={newAccount?.email}
        password={newAccount?.password}
        onClose={closeCredentialsModal}
        onContinue={() => {
          closeCredentialsModal();

          window.location.href = "/checkout";
        }}
      />

    </Router>
  );
}

export default App;


const DeferredGallery = () => {
  const ref = React.useRef(null);
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    if (ready || !ref.current) return;

    if (!("IntersectionObserver" in window)) {
      setReady(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setReady(true);
          observer.disconnect();
        }
      },
      { rootMargin: "300px" }
    );

    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ready]);

  return (
    <div ref={ref}>
      {ready ? <Gallery /> : (
        <section id="gallery" className="min-h-[180px] bg-[#FFFCF7]" />
      )}
    </div>
  );
};



