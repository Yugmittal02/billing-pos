import type { BusinessDomain } from "./types";

export type DomainFeature =
    | "qr_ordering"
    | "kds"                 // Kitchen Display System
    | "table_management"
    | "quick_bill"          // Bill without inventory lookup
    | "inventory_billing"   // standard Add-to-cart -> deduct stock
    | "bulk_import"
    | "expiry_tracking"
    | "barcode_billing"
    | "isbn_support"
    | "author_genre_filters"
    | "batch_tracking"
    | "service_scheduling"
    | "imei_tracking"
    | "appointment_booking";

export interface DomainConfig {
    features: DomainFeature[];
    color: string;        // accent color for this domain
    icon: string;         // emoji icon
    displayName: string;
    description: string;
    labels: {
        product: string;
        category: string;
        customer: string;
        staff: string;
        order: string;
    };
}

export const DOMAIN_MODULES: Record<BusinessDomain, DomainConfig> = {
    cafe: {
        features: ["qr_ordering", "kds", "table_management", "quick_bill", "inventory_billing"],
        color: "#f97316",
        icon: "☕",
        displayName: "Cafe / Restaurant",
        description: "Table management, kitchen display, QR ordering",
        labels: {
            product: "Menu Item",
            category: "Category",
            customer: "Diner",
            staff: "Waiter/Chef",
            order: "KOT",
        },
    },
    grocery: {
        features: ["bulk_import", "expiry_tracking", "barcode_billing", "inventory_billing", "quick_bill"],
        color: "#22c55e",
        icon: "🛒",
        displayName: "Grocery/Supermarket",
        description: "Large catalog, bulk import, expiry tracking",
        labels: {
            product: "Product",
            category: "Aisle/Category",
            customer: "Customer",
            staff: "Cashier",
            order: "Invoice",
        },
    },
    retail: {
        features: ["barcode_billing", "inventory_billing", "quick_bill"],
        color: "#6366f1",
        icon: "🏪",
        displayName: "Retail Shop",
        description: "Fast barcode billing, discounts, category browsing",
        labels: {
            product: "Item",
            category: "Department",
            customer: "Customer",
            staff: "Associate",
            order: "Receipt",
        },
    },
    pharmacy: {
        features: ["batch_tracking", "expiry_tracking", "barcode_billing", "inventory_billing"],
        color: "#ef4444",
        icon: "💊",
        displayName: "Pharmacy/Medical Store",
        description: "Batch tracking, expiry alerts, medicine management",
        labels: {
            product: "Medicine",
            category: "Drug Class",
            customer: "Patient",
            staff: "Pharmacist",
            order: "Prescription Bill",
        },
    },
    bookstore: {
        features: ["isbn_support", "author_genre_filters", "barcode_billing", "inventory_billing"],
        color: "#8b5cf6",
        icon: "📚",
        displayName: "Bookstore",
        description: "ISBN scanning, author/genre filters",
        labels: {
            product: "Book",
            category: "Genre",
            customer: "Reader",
            staff: "Bookseller",
            order: "Bill",
        },
    },
    service: {
        features: ["service_scheduling", "quick_bill", "appointment_booking"],
        color: "#ec4899",
        icon: "✂️",
        displayName: "Service Business",
        description: "Service catalog, appointments, customer history",
        labels: {
            product: "Service",
            category: "Service Type",
            customer: "Client",
            staff: "Professional",
            order: "Invoice",
        },
    },
    electronics: {
        features: ["imei_tracking", "barcode_billing", "inventory_billing", "quick_bill"],
        color: "#0ea5e9",
        icon: "📱",
        displayName: "Electronics Store",
        description: "IMEI tracking, warranty management, barcode billing",
        labels: {
            product: "Product",
            category: "Category",
            customer: "Customer",
            staff: "Sales Executive",
            order: "Tax Invoice",
        },
    },
};

export function getDomainConfig(domain: BusinessDomain): DomainConfig {
    return DOMAIN_MODULES[domain] || DOMAIN_MODULES["retail"];
}

export const ALL_DOMAINS: BusinessDomain[] = [
    "cafe",
    "retail",
    "grocery",
    "pharmacy",
    "bookstore",
    "service",
    "electronics",
];
