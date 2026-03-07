import { type GSTRate, type CartItem } from "./types";

/** Format number as Indian currency */
export function formatCurrency(amount: number): string {
    return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        minimumFractionDigits: 2,
    }).format(amount);
}

/** Calculate GST breakdown for a single line */
export function calculateGST(price: number, qty: number, rate: GSTRate) {
    const taxable = price * qty;
    const gstAmount = (taxable * rate) / 100;
    const cgst = gstAmount / 2;
    const sgst = gstAmount / 2;
    return { taxable, gstAmount, cgst, sgst, total: taxable + gstAmount };
}

/** Calculate cart totals */
export function calculateCartTotals(items: CartItem[]) {
    let subtotal = 0;
    let totalGST = 0;
    for (const item of items) {
        const { taxable, gstAmount } = calculateGST(
            item.product.price,
            item.quantity,
            item.product.gst_rate
        );
        subtotal += taxable;
        totalGST += gstAmount;
    }
    return { subtotal, totalGST, grandTotal: subtotal + totalGST };
}

/** Generate a slug from text */
export function slugify(text: string): string {
    return text
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
}

/** Generate random invoice number */
export function generateInvoiceNo(): string {
    const d = new Date();
    const prefix = `INV-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}`;
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `${prefix}-${rand}`;
}

/** Truncate text to fit on thermal receipt */
export function truncate(str: string, len: number): string {
    return str.length > len ? str.substring(0, len - 2) + ".." : str;
}

/** Format date for display */
export function formatDate(dateStr: string): string {
    return new Date(dateStr).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
}

/** cn helper for className merging */
export function cn(...classes: (string | boolean | undefined | null)[]): string {
    return classes.filter(Boolean).join(" ");
}
