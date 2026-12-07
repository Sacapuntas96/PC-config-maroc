"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import "./globals.css";

/* ───────────── Types ───────────── */

const CATEGORY_NAMES = [
  "Processeur",
  "Carte mère",
  "Carte graphique",
  "Mémoire RAM",
  "Stockage (SSD & HDD)",
  "Alimentation",
  "Refroidissement",
  "Boîtier",
  "Carte son",
] as const;

type Category = (typeof CATEGORY_NAMES)[number];
type Specs = Record<string, string | null>;

interface RawProduct {
  ID?: string | number;
  id?: string | number;
  Name?: string;
  name?: string;
  Price?: number | string;
  price?: number | string;
  URL?: string;
  url?: string;
  specs?: string | Specs;
  [key: string]: unknown;
}

interface Product {
  id?: string | number;
  name: string;
  price: number;
  url?: string;
  specs: Specs;
}

interface Issue {
  categories: Category[];
  message: string;
}

type Selection = Record<Category, Product | null>;
type SortOrder = "ASC" | "DESC";
type SortValue = string | number | null;

interface Field {
  label: string;
  key: string;
}

/* ───────────── Constants ───────────── */

const CATEGORY_TO_API: Record<Category, string> = {
  Processeur: "Processor",
  "Carte mère": "Motherboard",
  "Carte graphique": "GPU",
  "Mémoire RAM": "RAM",
  "Stockage (SSD & HDD)": "SSD_&_HDD",
  Alimentation: "PSU",
  Refroidissement: "Watercooling",
  Boîtier: "Case",
  "Carte son": "Sound_Card",
};

const FIELDS_BY_CATEGORY: Record<Category, Field[]> = {
  Processeur: [
    { label: "Coeurs", key: "Nombre de coeurs" },
    { label: "Threads", key: "Nombre de threads" },
    { label: "Fréquence", key: "Fréquence CPU" },
    { label: "Socket", key: "Socket" },
  ],
  "Carte mère": [
    { label: "Socket", key: "Socket" },
    { label: "Slots", key: "Nombre de slots RAM" },
    { label: "Format", key: "Format" },
    { label: "Mémoire", key: "Type de mémoire" },
  ],
  "Carte graphique": [
    { label: "Marque", key: "Marque" },
    { label: "VRAM", key: "Quantité mémoire" },
    { label: "Fréq. mém.", key: "Fréquence mémoire" },
    { label: "Cœurs", key: "Unités de calcul" },
  ],
  "Mémoire RAM": [
    { label: "Type", key: "Type de mémoire" },
    { label: "Capacité", key: "Capacité totale" },
    { label: "Fréquence", key: "Fréquence(s) Mémoire" },
    { label: "Latence", key: "CAS Latency" },
  ],
  "Stockage (SSD & HDD)": [
    { label: "Capacité", key: "Capacité de disque" },
    { label: "Format", key: "Format de Disque" },
    { label: "Interface", key: "Interface" },
    { label: "Lecture", key: "Vitesse en lecture" },
  ],
  Alimentation: [
    { label: "Puissance", key: "Puissance" },
    { label: "Certification", key: "Certification" },
    { label: "Modulaire", key: "Modulaire" },
    { label: "Marque", key: "Marque" },
  ],
  Refroidissement: [
    { label: "Socket", key: "Support du processeur" },
    { label: "Ventilateurs", key: "Ventilateur(s)" },
    { label: "Matériau", key: "Matériau" },
    { label: "Marque", key: "Marque" },
  ],
  Boîtier: [
    { label: "Format", key: "Format du boitier" },
    { label: "Carte mère", key: "Format de carte mère" },
    { label: "Dimensions", key: "Dimensions (L x H x P)" },
    { label: "Ventilateurs", key: "Nombre de ventilateurs fournis" },
  ],
  "Carte son": [],
};

const INITIAL_SELECTION = Object.fromEntries(
  CATEGORY_NAMES.map((name) => [name, null]),
) as Selection;

const PAGE_SIZE = 20;

/* ───────────── Helpers ───────────── */

const formatMAD = (n: number) => Math.round(n).toLocaleString("fr-FR");

const formatPlain = (n: number) => formatMAD(n).replace(/[\u202f\u00a0]/g, " ");

const formatDate = (date: Date) =>
  date.toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

function parseSpecs(raw: string | Specs | null | undefined): Specs {
  if (!raw) return {};
  if (typeof raw !== "string") return raw;
  try {
    return JSON.parse(raw) as Specs;
  } catch {
    return {};
  }
}

function normalizeProduct(raw: Record<string, unknown>): Product {
  const { ID, id, Name, name, Price, price, URL, url, specs, ...rest } = raw;

  const normalizedSpecs: Specs = specs
    ? parseSpecs(specs as string | Specs)
    : Object.fromEntries(
        Object.entries(rest).map(([k, v]) => [k, v == null ? null : String(v)]),
      );

  return {
    id: (ID ?? id) as string | number | undefined,
    name: String(Name ?? name ?? ""),
    price: Number(Price ?? price) || 0,
    url: (URL ?? url) as string | undefined,
    specs: normalizedSpecs,
  };
}

function getTotal(selection: Selection) {
  let total = 0;
  for (const category of CATEGORY_NAMES) {
    const part = selection[category];
    if (part) total += part.price;
  }
  return total;
}

function countSelected(selection: Selection) {
  return CATEGORY_NAMES.filter((c) => selection[c]).length;
}

function hasConflict(issues: Issue[], category: Category) {
  return issues.some((issue) => issue.categories.includes(category));
}

function getSortValue(value: string | number | null | undefined): SortValue {
  if (value === null || value === undefined || value === "") return null;
  const number = parseFloat(String(value));
  if (isNaN(number)) return String(value).toLowerCase();
  return number;
}

function getProductValue(item: Product, key: string) {
  return key === "Price" ? item.price : item.specs[key];
}

function sortItems(items: Product[], key: string, order: SortOrder) {
  const direction = order === "ASC" ? 1 : -1;

  return [...items].sort((a, b) => {
    const valueA = getSortValue(getProductValue(a, key));
    const valueB = getSortValue(getProductValue(b, key));

    if (valueA === null && valueB === null) return 0;
    if (valueA === null) return 1;
    if (valueB === null) return -1;

    if (typeof valueA === "number" && typeof valueB === "number") {
      return (valueA - valueB) * direction;
    }
    return String(valueA).localeCompare(String(valueB)) * direction;
  });
}

function coolerSupportsSocket(coolerText: string, cpuSocket: string) {
  const words = cpuSocket.trim().split(" ");
  const socketName = words[words.length - 1].toUpperCase();
  const cleanCoolerText = coolerText.replace(/\s/g, "").toUpperCase();
  return cleanCoolerText.includes(socketName);
}

function cleanFormat(text: string) {
  const clean = text.toUpperCase().replace(/[^A-Z]/g, "");
  if (clean === "MATX") return "MICROATX";
  if (clean === "ITX") return "MINIITX";
  return clean;
}

function caseSupportsFormat(caseFormats: string, motherboardFormat: string) {
  const supportedFormats = caseFormats.split(/[,/]| et /i).map(cleanFormat);
  return supportedFormats.includes(cleanFormat(motherboardFormat));
}

function getIncompatibilities(selection: Selection): Issue[] {
  const issues: Issue[] = [];

  const cpu = selection["Processeur"];
  const motherboard = selection["Carte mère"];
  const ram = selection["Mémoire RAM"];
  const cooler = selection["Refroidissement"];
  const pcCase = selection["Boîtier"];

  const cpuSocket = cpu?.specs["Socket"];
  const mbSocket = motherboard?.specs["Socket"];

  if (cpuSocket && mbSocket && cpuSocket !== mbSocket) {
    issues.push({
      categories: ["Processeur", "Carte mère"],
      message: `Le socket du processeur (${cpuSocket}) ne correspond pas à celui de la carte mère (${mbSocket})`,
    });
  }

  const ramType = ram?.specs["Type de mémoire"];
  const mbRamType = motherboard?.specs["Type de mémoire"];
  if (ramType && mbRamType && ramType !== mbRamType) {
    issues.push({
      categories: ["Mémoire RAM", "Carte mère"],
      message: `Le type de mémoire RAM (${ramType}) n'est pas compatible avec la carte mère (${mbRamType})`,
    });
  }

  const coolerSupport = cooler?.specs["Support du processeur"];
  if (
    coolerSupport &&
    cpuSocket &&
    !coolerSupportsSocket(coolerSupport, cpuSocket)
  ) {
    issues.push({
      categories: ["Refroidissement", "Processeur"],
      message: `Le refroidisseur ne supporte pas le socket du processeur (${cpuSocket})`,
    });
  }

  const caseFormats = pcCase?.specs["Format de carte mère"];
  const mbFormat = motherboard?.specs["Format"];
  if (caseFormats && mbFormat && !caseSupportsFormat(caseFormats, mbFormat)) {
    issues.push({
      categories: ["Boîtier", "Carte mère"],
      message: `Le format de la carte mère (${mbFormat}) n'est pas compatible avec le boîtier`,
    });
  }

  return issues;
}

function buildRecapText(
  selection: Selection,
  issues: Issue[],
  total: number,
  date: Date,
) {
  const rule = "-".repeat(48);
  const lines = [
    "CONFIGURATION PC",
    rule,
    `Date : ${formatDate(date)}`,
    `Composants choisis : ${countSelected(selection)} sur ${CATEGORY_NAMES.length}`,
    "",
  ];

  for (const category of CATEGORY_NAMES) {
    const part = selection[category];
    lines.push(category);
    if (part) {
      lines.push(`  ${part.name}`);
      lines.push(`  Prix : ${formatPlain(part.price)} MAD`);
      if (part.url) lines.push(`  Lien : ${part.url}`);
    } else {
      lines.push("  Non choisi");
    }
    lines.push("");
  }

  lines.push(rule, `TOTAL : ${formatPlain(total)} MAD`);

  if (issues.length > 0) {
    lines.push("", "Incompatibilités détectées :");
    for (const issue of issues) lines.push(`- ${issue.message}`);
  }

  return lines.join("\r\n") + "\r\n";
}

function downloadTextFile(text: string, filename: string) {
  const blob = new Blob(["\uFEFF" + text], {
    type: "text/plain;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/* ───────────── Page ───────────── */

function PageContent() {
  const [activeCategory, setActiveCategory] = useState<Category>("Processeur");
  const [selectedByCategory, setSelectedByCategory] =
    useState<Selection>(INITIAL_SELECTION);
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [order, setOrder] = useState<SortOrder>("ASC");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [showIssues, setShowIssues] = useState(false);
  const [showRecap, setShowRecap] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);

  const [loading, setLoading] = useState(true);

  const fields = FIELDS_BY_CATEGORY[activeCategory];
  const sortOptions: Field[] = [...fields, { label: "Prix", key: "Price" }];
  const incompatibilities = getIncompatibilities(selectedByCategory);
  const total = getTotal(selectedByCategory);
  const selectedCount = countSelected(selectedByCategory);
  const activeSelection = selectedByCategory[activeCategory];

  useEffect(() => {
    setLoading(true);
    setProducts([]);
    let cancelled = false;
    fetch(
      `/api/products?category=${encodeURIComponent(CATEGORY_TO_API[activeCategory])}`,
    )
      .then((res) => res.json() as Promise<RawProduct[]>)
      .then((data) => {
        setLoading(false);

        if (!cancelled) setProducts(data.map(normalizeProduct));
      })
      .catch((err) => {
        if (!cancelled) setProducts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [activeCategory]);

  const results = useMemo(() => {
    let list = products;
    const search = query.trim().toLowerCase();
    if (search) {
      list = list.filter((item) => item.name.toLowerCase().includes(search));
    }
    if (sortKey) list = sortItems(list, sortKey, order);
    return list;
  }, [products, query, sortKey, order]);

  const pageCount = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
  const pageItems = results.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [page, activeCategory]);

  function handleSelectCategory(name: Category) {
    setActiveCategory(name);
    setSortKey(null);
    setOrder("ASC");
    setQuery("");
    setPage(0);
  }

  function handleSortClick(key: string) {
    if (sortKey === key) {
      setOrder(order === "ASC" ? "DESC" : "ASC");
    } else {
      setSortKey(key);
      setOrder("ASC");
    }
    setPage(0);
  }

  function handleQuery(value: string) {
    setQuery(value);
    setPage(0);
  }

  function handleSelectItem(item: Product) {
    const current = selectedByCategory[activeCategory];
    const isAlreadySelected = current !== null && current.id === item.id;
    setSelectedByCategory({
      ...selectedByCategory,
      [activeCategory]: isAlreadySelected ? null : item,
    });
  }

  function removeItem(category: Category) {
    setSelectedByCategory({ ...selectedByCategory, [category]: null });
  }

  function resetBuild() {
    setSelectedByCategory(INITIAL_SELECTION);
    setShowIssues(false);
  }

  return (
    <div className="app">
      <nav className="rail" aria-label="Catégories">
        <div className="brand">
          <span className="brand-name">PC Config Maroc</span>
        </div>
        <ul className="rail-list">
          {CATEGORY_NAMES.map((name) => {
            const chosen = selectedByCategory[name];
            const conflict = hasConflict(incompatibilities, name);
            return (
              <li key={name}>
                <button
                  className={
                    "rail-item" + (name === activeCategory ? " is-active" : "")
                  }
                  aria-current={name === activeCategory ? "true" : undefined}
                  onClick={() => handleSelectCategory(name)}
                >
                  <span className="rail-name">{name}</span>
                  {conflict ? (
                    <span
                      className="rail-flag is-conflict"
                      title="Incompatibilité"
                    >
                      !
                    </span>
                  ) : (
                    chosen && (
                      <span className="rail-flag is-done" title="Choisi">
                        <CheckIcon />
                      </span>
                    )
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="catalog">
        <header className="catalog-head">
          <h1>{activeCategory}</h1>
          <p className="count">
            {results.length} produit{results.length > 1 ? "s" : ""}
          </p>
        </header>

        <div className="toolbar">
          <label className="search">
            <SearchIcon />
            <input
              type="search"
              value={query}
              placeholder={"Rechercher dans « " + activeCategory + " »"}
              onChange={(e) => handleQuery(e.target.value)}
            />
          </label>

          <div className="sort" role="group" aria-label="Trier par">
            <span className="sort-label">Trier par</span>
            {sortOptions.map((option) => {
              const on = sortKey === option.key;
              return (
                <button
                  key={option.key}
                  className={"chip" + (on ? " is-on" : "")}
                  aria-pressed={on}
                  onClick={() => handleSortClick(option.key)}
                >
                  {option.label}
                  {on && (
                    <span
                      className="chip-dir"
                      aria-label={order === "ASC" ? "croissant" : "décroissant"}
                    >
                      {order === "ASC" ? "↑" : "↓"}
                    </span>
                  )}
                </button>
              );
            })}
            <button className="chip" onClick={() => setSortKey(null)}>
              Clear
            </button>
          </div>
        </div>
        {loading ? (
          <div className="loading-background">
            <div className="loading-thumb"></div>
          </div>
        ) : pageItems.length === 0 ? (
          <div className="empty">
            {query !== "" ? (
              <>
                <p>Aucun produit ne correspond à « {query} ».</p>
                <button className="btn-ghost" onClick={() => handleQuery("")}>
                  Effacer la recherche
                </button>
              </>
            ) : (
              <p>Aucun produit disponible.</p>
            )}
          </div>
        ) : (
          <div className="card-grid">
            {pageItems.map((item, i) => (
              <ItemCard
                key={(item.id ?? item.name) + "-" + i}
                item={item}
                fields={fields}
                isSelected={
                  activeSelection !== null && activeSelection.id === item.id
                }
                onClick={() => handleSelectItem(item)}
              />
            ))}
          </div>
        )}

        {results.length > PAGE_SIZE && (
          <nav className="pager" aria-label="Pagination">
            <button
              className="btn-ghost"
              disabled={page === 0}
              onClick={() => setPage(page - 1)}
            >
              ← Précédent
            </button>
            <span className="pager-info">
              Page {page + 1} sur {pageCount}
            </span>
            <button
              className="btn-ghost"
              disabled={page >= pageCount - 1}
              onClick={() => setPage(page + 1)}
            >
              Suivant →
            </button>
          </nav>
        )}
      </div>

      <aside className="build" id="configuration" aria-label="Configuration">
        <header className="build-head">
          <h2>Ma configuration</h2>
          <p>
            {selectedCount} sur {CATEGORY_NAMES.length} composants
          </p>
        </header>

        <div
          className={
            "status" + (incompatibilities.length > 0 ? " is-bad" : " is-ok")
          }
        >
          {incompatibilities.length === 0 ? (
            <p className="status-text">Aucune incompatibilité détectée</p>
          ) : (
            <>
              <button
                className="status-toggle"
                aria-expanded={showIssues}
                onClick={() => setShowIssues(!showIssues)}
              >
                <span>
                  {incompatibilities.length} incompatibilité
                  {incompatibilities.length > 1 ? "s" : ""} détectée
                  {incompatibilities.length > 1 ? "s" : ""}
                </span>
                <span className="status-caret">
                  {showIssues ? "Masquer" : "Voir"}
                </span>
              </button>
              {showIssues && (
                <ul className="status-issues">
                  {incompatibilities.map((issue, i) => (
                    <li key={i}>{issue.message}</li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>

        <ul className="build-list">
          {CATEGORY_NAMES.map((category) => {
            const part = selectedByCategory[category];
            const conflict = hasConflict(incompatibilities, category);
            return (
              <li
                key={category}
                className={
                  "line" +
                  (part ? "" : " is-empty") +
                  (conflict ? " is-conflict" : "")
                }
              >
                <button
                  className="line-main"
                  onClick={() => handleSelectCategory(category)}
                >
                  <span className="line-slot">{category}</span>
                  <span className="line-part">
                    {part ? part.name : "Aucun(e)"}
                  </span>
                </button>
                {part && (
                  <div className="line-side">
                    {part.url && (
                      <a
                        className="link-redirect"
                        target="_blank"
                        rel="noreferrer"
                        href={part.url}
                      >
                        Lien
                      </a>
                    )}
                    <span className="line-price">
                      {formatMAD(part.price)}MAD
                    </span>
                    <button
                      className="line-remove"
                      aria-label={"Retirer " + category}
                      onClick={() => removeItem(category)}
                    >
                      <CloseIcon />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        <footer className="build-total">
          <div className="total-row">
            <div>
              <span className="total-label">Total</span>
              <span className="total-value">
                {formatMAD(total)} <span className="total-cur">MAD</span>
              </span>
            </div>
            {selectedCount > 0 && (
              <button className="btn-reset" onClick={resetBuild}>
                Tout retirer
              </button>
            )}
          </div>
          <button
            className="btn-finish"
            disabled={selectedCount === 0}
            onClick={() => setShowRecap(true)}
          >
            Terminer la configuration
          </button>
        </footer>
      </aside>

      <a className="mobile-total" href="#configuration">
        <span>
          {selectedCount}/{CATEGORY_NAMES.length} composants
        </span>
        <strong>{formatMAD(total)} MAD</strong>
      </a>

      <RecapDialog
        open={showRecap}
        onClose={() => setShowRecap(false)}
        selection={selectedByCategory}
        incompatibilities={incompatibilities}
        total={total}
        selectedCount={selectedCount}
      />
    </div>
  );
}

/* ───────────── Components ───────────── */

interface RecapDialogProps {
  open: boolean;
  onClose: () => void;
  selection: Selection;
  incompatibilities: Issue[];
  total: number;
  selectedCount: number;
}

function RecapDialog({
  open,
  onClose,
  selection,
  incompatibilities,
  total,
  selectedCount,
}: RecapDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const today = new Date();

  function handleSave() {
    const text = buildRecapText(selection, incompatibilities, total, today);
    const filename =
      "configuration-pc-" + today.toLocaleDateString("sv-SE") + ".txt";
    downloadTextFile(text, filename);
  }

  return (
    <dialog
      ref={dialogRef}
      className="recap"
      aria-labelledby="recap-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      <header className="recap-head">
        <div>
          <h2 id="recap-title">Récapitulatif de ma configuration</h2>
          <p>
            {formatDate(today)} · {selectedCount} sur {CATEGORY_NAMES.length}{" "}
            composants
          </p>
        </div>
        <button className="recap-close" aria-label="Fermer" onClick={onClose}>
          <CloseIcon />
        </button>
      </header>

      <div className="recap-body">
        {incompatibilities.length > 0 && (
          <div className="recap-warning" role="alert">
            <strong>
              {incompatibilities.length} incompatibilité
              {incompatibilities.length > 1 ? "s" : ""} à corriger
            </strong>
            <ul>
              {incompatibilities.map((issue, i) => (
                <li key={i}>{issue.message}</li>
              ))}
            </ul>
          </div>
        )}

        <ul className="recap-list">
          {CATEGORY_NAMES.map((category) => {
            const part = selection[category];
            const conflict = hasConflict(incompatibilities, category);
            return (
              <li
                key={category}
                className={
                  "recap-line" +
                  (part ? "" : " is-empty") +
                  (conflict ? " is-conflict" : "")
                }
              >
                <span className="recap-slot">{category}</span>
                <span className="recap-part">
                  {part ? part.name : "Non choisi"}
                </span>
                <span className="recap-price">
                  {part ? formatMAD(part.price) + " MAD" : ""}
                </span>
              </li>
            );
          })}
        </ul>

        <div className="recap-total">
          <span>Total</span>
          <strong>
            {formatMAD(total)} <small>MAD</small>
          </strong>
        </div>
      </div>

      <footer className="recap-actions">
        <button className="btn-ghost" onClick={onClose}>
          Modifier
        </button>
        <button className="btn-save" onClick={handleSave}>
          <DownloadIcon /> Enregistrer en .txt
        </button>
      </footer>
    </dialog>
  );
}

interface ItemCardProps {
  item: Product;
  fields: Field[];
  isSelected: boolean;
  onClick: () => void;
}

function ItemCard({ item, fields, isSelected, onClick }: ItemCardProps) {
  return (
    <button
      className={"card" + (isSelected ? " is-selected" : "")}
      aria-pressed={isSelected}
      onClick={onClick}
    >
      <h2 className="card-name">{item.name}</h2>

      <dl className="card-specs">
        {fields.map(({ label, key }) => {
          const value = item.specs[key];
          return (
            <div className="spec" key={key}>
              <dt>{label}</dt>
              <dd className={value ? "" : "is-missing"}>
                {value || "Non spécifié"}
              </dd>
            </div>
          );
        })}
      </dl>

      <div className="card-foot">
        <span className="card-price">
          {formatMAD(item.price)} <span className="card-cur">MAD</span>
        </span>
        <span className="card-action">
          {isSelected ? (
            <>
              <CheckIcon /> Choisi
            </>
          ) : (
            "Ajouter"
          )}
        </span>
      </div>
    </button>
  );
}

/* ───────────── Icons ───────────── */

function CheckIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M3 8.5l3.2 3L13 4.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M4 4l8 8M12 4l-8 8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M8 2v8M4.5 7L8 10.5 11.5 7M3 13.5h10"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M10.5 10.5L14 14"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<p>Loading...</p>}>
      <PageContent />
    </Suspense>
  );
}
