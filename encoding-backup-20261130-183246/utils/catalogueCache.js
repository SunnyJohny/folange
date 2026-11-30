
// src/utils/catalogueCache.js

export const CATALOGUE_KEYS = Object.freeze({
  PRODUCTS: "folange:products",
  SPA: "folange:spa",
  SERVICES: "folange:services",
});

export const CATALOGUE_CACHE_TTL = 5 * 60 * 1000;

const catalogueCache = new Map();
const pendingRequests = new Map();
const revisions = new Map();

const getRevision = (key) => revisions.get(key) || 0;

const increaseRevision = (key) => {
  revisions.set(key, getRevision(key) + 1);
};

const matchesPrefix = (key, prefix) =>
  key === prefix || key.startsWith(`${prefix}:`);

export const getCatalogueCacheKey = (
  catalogue,
  isAdmin = false,
  uid = ""
) => {
  const prefix = String(catalogue || "").trim();

  return isAdmin && uid
    ? `${prefix}:admin:${uid}`
    : `${prefix}:public`;
};

export const getCachedCatalogue = (key) => {
  const entry = catalogueCache.get(key);

  if (!entry) return null;

  if (Date.now() - entry.savedAt >= CATALOGUE_CACHE_TTL) {
    catalogueCache.delete(key);
    return null;
  }

  return entry.records;
};

export const setCatalogueCache = (key, records = []) => {
  if (!key || !Array.isArray(records)) return null;

  increaseRevision(key);
  pendingRequests.delete(key);

  catalogueCache.set(key, {
    records: [...records],
    savedAt: Date.now(),
  });

  return records;
};

export const loadCatalogue = async (
  key,
  fetchRecords,
  force = false
) => {
  if (!key || typeof fetchRecords !== "function") {
    throw new Error("Invalid catalogue configuration.");
  }

  if (force) {
    invalidateCatalogue(key);
  }

  const cached = getCachedCatalogue(key);

  if (cached !== null) return cached;

  const pending = pendingRequests.get(key);

  if (pending) return pending;

  const revision = getRevision(key);

  const request = Promise.resolve()
    .then(() => {
      if (getRevision(key) !== revision) {
        throw new Error("Catalogue request invalidated.");
      }

      return fetchRecords();
    })
    .then((records) => {
      if (!Array.isArray(records)) {
        throw new Error("Invalid catalogue response.");
      }

      if (getRevision(key) !== revision) {
        throw new Error("Catalogue request invalidated.");
      }

      catalogueCache.set(key, {
        records: [...records],
        savedAt: Date.now(),
      });

      return records;
    })
    .finally(() => {
      if (pendingRequests.get(key) === request) {
        pendingRequests.delete(key);
      }
    });

  pendingRequests.set(key, request);

  return request;
};

export const invalidateCatalogue = (prefix) => {
  if (!prefix) return;

  const keys = new Set([
    ...catalogueCache.keys(),
    ...pendingRequests.keys(),
    ...revisions.keys(),
  ]);

  keys.forEach((key) => {
    if (!matchesPrefix(key, prefix)) return;

    increaseRevision(key);
    catalogueCache.delete(key);
    pendingRequests.delete(key);
  });
};

export const updateCatalogueCache = (key, updater) => {
  const records = getCachedCatalogue(key);

  if (records === null) return null;

  const updated =
    typeof updater === "function"
      ? updater([...records])
      : updater;

  if (!Array.isArray(updated)) return records;

  setCatalogueCache(key, updated);

  return updated;
};

export const upsertCatalogueRecord = (key, record) => {
  if (!record?.id) return null;

  return updateCatalogueCache(key, (records) => {
    const exists = records.some(
      (item) => item.id === record.id
    );

    if (!exists) {
      return [record, ...records];
    }

    return records.map((item) =>
      item.id === record.id
        ? { ...item, ...record }
        : item
    );
  });
};

export const removeCatalogueRecord = (key, id) => {
  if (!id) return null;

  return updateCatalogueCache(key, (records) =>
    records.filter((item) => item.id !== id)
  );
};

export const clearAdminCatalogueCache = (uid = "") => {
  const keys = new Set([
    ...catalogueCache.keys(),
    ...pendingRequests.keys(),
    ...revisions.keys(),
  ]);

  keys.forEach((key) => {
    const isAdminKey = key.includes(":admin:");

    const matchesUser =
      !uid || key.endsWith(`:admin:${uid}`);

    if (isAdminKey && matchesUser) {
      increaseRevision(key);
      catalogueCache.delete(key);
      pendingRequests.delete(key);
    }
  });
};

export const clearAllCatalogueCaches = () => {
  const keys = new Set([
    ...catalogueCache.keys(),
    ...pendingRequests.keys(),
    ...revisions.keys(),
  ]);

  keys.forEach(increaseRevision);

  catalogueCache.clear();
  pendingRequests.clear();
};
