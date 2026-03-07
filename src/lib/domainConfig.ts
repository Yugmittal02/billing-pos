import type { BusinessDomain } from "./types";

export type DomainFeature =
    | "qr_ordering"
    | "kds" // Kitchen Display System
    | "table_management"
    | "quick_bill" // Bill without inventory lookup
    | "inventory_billing" // standard Add-to-cart -> deduct stock
    | "bulk_import"
    | "expiry_tracking"
    | "barcode_billing"
    | "isbn_support"
    | "author_genre_filters"
    | "batch_tracking"
    | "service_scheduling";

export interface DomainConfig {
    features: DomainFeature[];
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
        labels: {
            product: "Book",
            category: "Genre",
            customer: "Reader",
            staff: "Bookseller",
            order: "Bill",
        },
    },
    service: {
        features: ["service_scheduling", "quick_bill"],
        labels: {
            product: "Service",
            category: "Service Type",
            customer: "Client",
            staff: "Professional",
            order: "Invoice",
        },
    },
};

export function getDomainConfig(domain: BusinessDomain): DomainConfig {
    return DOMAIN_MODULES[domain] || DOMAIN_MODULES["retail"];
}
