/**
 * PrinterUtility — ESC/POS invoice formatter
 * for 48mm (2-inch) thermal paper.
 *
 * Formatted for ~32 character width (monospaced font).
 */

import { type OrderItem, type Store, type Invoice } from "@/lib/types";
import { formatCurrency } from "@/lib/utils";

/* ─── ESC/POS Command Constants ─── */
const ESC = 0x1b;
const GS = 0x1d;

const CMD = {
    INIT: new Uint8Array([ESC, 0x40]),                     // Initialize printer
    CENTER: new Uint8Array([ESC, 0x61, 0x01]),             // Center alignment
    LEFT: new Uint8Array([ESC, 0x61, 0x00]),               // Left alignment
    RIGHT: new Uint8Array([ESC, 0x61, 0x02]),              // Right alignment
    BOLD_ON: new Uint8Array([ESC, 0x45, 0x01]),            // Bold on
    BOLD_OFF: new Uint8Array([ESC, 0x45, 0x00]),           // Bold off
    DOUBLE_HEIGHT: new Uint8Array([ESC, 0x21, 0x10]),      // Double height
    NORMAL_SIZE: new Uint8Array([ESC, 0x21, 0x00]),        // Normal size
    LINE_FEED: new Uint8Array([0x0a]),                     // Line feed
    CUT: new Uint8Array([GS, 0x56, 0x00]),                 // Full cut
    PARTIAL_CUT: new Uint8Array([GS, 0x56, 0x01]),         // Partial cut
    FEED_AND_CUT: new Uint8Array([0x0a, 0x0a, 0x0a, GS, 0x56, 0x01]),
};

const LINE_WIDTH = 32;
const SEPARATOR = "-".repeat(LINE_WIDTH);
const DOUBLE_SEP = "=".repeat(LINE_WIDTH);

/** Encode a string to bytes */
function encode(text: string): Uint8Array {
    return new TextEncoder().encode(text);
}

/** Right-pad / left-pad for column alignment */
function padRight(str: string, len: number): string {
    return str.substring(0, len).padEnd(len);
}

function padLeft(str: string, len: number): string {
    return str.substring(0, len).padStart(len);
}

/** Format a line with left and right columns */
function columnLine(left: string, right: string): string {
    const rightLen = right.length;
    const leftLen = LINE_WIDTH - rightLen - 1;
    return padRight(left, leftLen) + " " + padLeft(right, rightLen);
}

/** Concatenate multiple Uint8Arrays */
function concat(...arrays: Uint8Array[]): Uint8Array {
    const totalLength = arrays.reduce((sum, arr) => sum + arr.length, 0);
    const result = new Uint8Array(totalLength);
    let offset = 0;
    for (const arr of arrays) {
        result.set(arr, offset);
        offset += arr.length;
    }
    return result;
}

interface InvoicePrintData {
    store: Store;
    invoice: Invoice;
    items: OrderItem[];
    tableId?: string;
}

/**
 * Format a complete invoice for 48mm thermal printing.
 * Returns a Uint8Array ready to send to the printer.
 */
export function formatInvoice(data: InvoicePrintData): Uint8Array {
    const { store, invoice, items, tableId } = data;
    const parts: Uint8Array[] = [];

    // Initialize printer
    parts.push(CMD.INIT);

    // ─── Store Header ───
    parts.push(CMD.CENTER);
    parts.push(CMD.BOLD_ON);
    parts.push(CMD.DOUBLE_HEIGHT);
    parts.push(encode(store.name.toUpperCase() + "\n"));
    parts.push(CMD.NORMAL_SIZE);
    parts.push(CMD.BOLD_OFF);

    if (store.address) {
        parts.push(encode(store.address + "\n"));
    }
    if (store.phone) {
        parts.push(encode("Ph: " + store.phone + "\n"));
    }
    if (store.gstin) {
        parts.push(encode("GSTIN: " + store.gstin + "\n"));
    }

    parts.push(encode(DOUBLE_SEP + "\n"));

    // ─── Invoice Info ───
    parts.push(CMD.LEFT);
    parts.push(
        encode(
            columnLine("Bill: " + invoice.invoice_no, new Date(invoice.created_at).toLocaleDateString("en-IN")) +
            "\n"
        )
    );
    if (tableId) {
        parts.push(encode("Table: " + tableId + "\n"));
    }

    // CRM
    if (invoice.customer_name || invoice.customer_phone) {
        const custStr = `Cust: ${invoice.customer_name || ''} ${invoice.customer_phone || ''}`.trim();
        parts.push(encode(custStr + "\n"));
    }

    parts.push(encode(SEPARATOR + "\n"));

    // ─── Column Headers ───
    parts.push(CMD.BOLD_ON);
    const header = padRight("Item", 16) + padLeft("Qty", 4) + padLeft("Amt", 10);
    parts.push(encode(header + "\n"));
    parts.push(CMD.BOLD_OFF);
    parts.push(encode(SEPARATOR + "\n"));

    // ─── Items ───
    for (const item of items) {
        const name = item.product_name.substring(0, 16);
        const qty = String(item.quantity);
        const amt = formatCurrency(item.total).replace("₹", "");
        const line = padRight(name, 16) + padLeft(qty, 4) + padLeft(amt, 10);
        parts.push(encode(line + "\n"));

        // GST detail for each item
        const gstLine = `  GST@${item.gst_rate}%: ${formatCurrency(item.gst_amount).replace("₹", "")}`;
        parts.push(encode(padRight(gstLine, LINE_WIDTH) + "\n"));
    }

    parts.push(encode(SEPARATOR + "\n"));

    // ─── Totals ───
    parts.push(encode(columnLine("Subtotal:", formatCurrency(invoice.subtotal).replace("₹", "Rs.")) + "\n"));
    parts.push(encode(columnLine("CGST:", formatCurrency(invoice.cgst).replace("₹", "Rs.")) + "\n"));
    parts.push(encode(columnLine("SGST:", formatCurrency(invoice.sgst).replace("₹", "Rs.")) + "\n"));

    // Discount row
    // ts-ignore due to optional property logic in NoSQL migration phase
    if ((invoice as any).discount_amount && (invoice as any).discount_amount > 0) {
        parts.push(encode(columnLine("Discount:", `-${formatCurrency((invoice as any).discount_amount).replace("₹", "Rs.")}`) + "\n"));
    }

    parts.push(encode(DOUBLE_SEP + "\n"));

    parts.push(CMD.BOLD_ON);
    parts.push(CMD.DOUBLE_HEIGHT);
    parts.push(
        encode(columnLine("TOTAL:", formatCurrency(invoice.grand_total).replace("₹", "Rs.")) + "\n")
    );
    parts.push(CMD.NORMAL_SIZE);
    parts.push(CMD.BOLD_OFF);

    parts.push(encode(DOUBLE_SEP + "\n"));

    // ─── Footer ───
    parts.push(CMD.CENTER);
    parts.push(encode("Thank you for your visit!\n"));
    parts.push(CMD.LINE_FEED);
    parts.push(CMD.BOLD_ON);
    parts.push(encode("Powered by Agile Tech Startup\n"));
    parts.push(CMD.BOLD_OFF);
    parts.push(CMD.LINE_FEED);

    // Feed and cut
    parts.push(CMD.FEED_AND_CUT);

    return concat(...parts);
}
