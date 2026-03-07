"use client";

import { useEffect, useState, useCallback } from "react";
import { auth, db } from "@/lib/firebase/config";
import { collection, query, where, getDocs, orderBy, limit } from "firebase/firestore";
import { formatCurrency, formatDate } from "@/lib/utils";
import type { Invoice } from "@/lib/types";
import { FileText, Search, Calendar, Printer, X, ShoppingBag } from "lucide-react";
import { getPrinterService } from "@/lib/bluetooth/BluetoothPrinterService";
import { formatInvoice } from "@/lib/bluetooth/PrinterUtility";
import { toast } from "sonner";

export default function InvoicesPage() {

    const [invoices, setInvoices] = useState<Invoice[]>([]);
    const [search, setSearch] = useState("");
    const [loading, setLoading] = useState(true);
    const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
    const [store, setStore] = useState<any>(null);

    const loadInvoices = useCallback(async () => {
        const user = auth.currentUser;
        if (!user) return;

        try {
            const storeQ = query(collection(db, "stores"), where("owner_id", "==", user.uid));
            const storeSnap = await getDocs(storeQ);

            if (storeSnap.empty) return;
            const sid = storeSnap.docs[0].id;
            setStore({ id: sid, ...storeSnap.docs[0].data() });

            const invoicesQ = query(
                collection(db, "invoices"),
                where("store_id", "==", sid)
            );

            const invSnap = await getDocs(invoicesQ);
            let loaded = invSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Invoice[];

            // Sort by descending created and slice for top 100
            loaded.sort((a, b) => {
                const dateA = a.created_at ? new Date(a.created_at).getTime() : 0;
                const dateB = b.created_at ? new Date(b.created_at).getTime() : 0;
                return dateB - dateA;
            });
            loaded = loaded.slice(0, 100);

            setInvoices(loaded);
        } catch (error) {
            console.error("Failed to load invoices", error);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadInvoices();
    }, [loadInvoices]);

    const filtered = invoices.filter(
        (inv) =>
            inv.invoice_no.toLowerCase().includes(search.toLowerCase()) ||
            formatDate(inv.created_at).toLowerCase().includes(search.toLowerCase())
    );

    if (loading) {
        return (
            <div
                style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    height: "60vh",
                }}
            >
                <div
                    className="animate-pulse-glow"
                    style={{ padding: "16px 32px", borderRadius: 12 }}
                >
                    Loading invoices...
                </div>
            </div>
        );
    }

    return (
        <div className="animate-fade-in">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Invoices</h1>
                    <p style={{ color: "var(--text-muted)", fontSize: 14 }}>
                        {invoices.length} invoices
                    </p>
                </div>
            </div>

            {/* Search */}
            <div style={{ marginBottom: 20, position: "relative", maxWidth: 400 }}>
                <Search
                    size={16}
                    style={{
                        position: "absolute",
                        left: 14,
                        top: "50%",
                        transform: "translateY(-50%)",
                        color: "#64748b",
                    }}
                />
                <input
                    className="input-field"
                    placeholder="Search by invoice number or date..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    style={{ paddingLeft: 40 }}
                />
            </div>

            <div className="glass-card" style={{ padding: 0, overflow: "auto" }}>
                {filtered.length === 0 ? (
                    <div
                        style={{
                            padding: 60,
                            textAlign: "center",
                            color: "var(--text-muted)",
                        }}
                    >
                        <FileText size={48} style={{ marginBottom: 12, opacity: 0.5 }} />
                        <p>No invoices found</p>
                    </div>
                ) : (
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>Invoice No</th>
                                <th>Subtotal</th>
                                <th>CGST</th>
                                <th>SGST</th>
                                <th>Grand Total</th>
                                <th>Date</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filtered.map((invoice) => (
                                <tr key={invoice.id} onClick={() => setSelectedInvoice(invoice)} style={{ cursor: "pointer" }}>
                                    <td>
                                        <span
                                            style={{
                                                fontWeight: 600,
                                                color: "var(--accent-secondary)",
                                            }}
                                        >
                                            {invoice.invoice_no}
                                        </span>
                                    </td>
                                    <td>{formatCurrency(invoice.subtotal)}</td>
                                    <td>{formatCurrency(invoice.cgst)}</td>
                                    <td>{formatCurrency(invoice.sgst)}</td>
                                    <td style={{ fontWeight: 700 }}>
                                        {formatCurrency(invoice.grand_total)}
                                    </td>
                                    <td>
                                        <span
                                            style={{
                                                display: "inline-flex",
                                                alignItems: "center",
                                                gap: 4,
                                                color: "var(--text-muted)",
                                                fontSize: 13,
                                            }}
                                        >
                                            <Calendar size={12} />
                                            {formatDate(invoice.created_at)}
                                        </span>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>

            {/* Invoice Detail / Reprint Modal */}
            {selectedInvoice && (
                <div className="modal-overlay" onClick={() => setSelectedInvoice(null)}>
                    <div className="glass-card modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
                            <h2 style={{ fontSize: 18, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}>
                                <FileText size={20} style={{ color: "var(--accent-primary)" }} /> Invoice {selectedInvoice.invoice_no}
                            </h2>
                            <button onClick={() => setSelectedInvoice(null)} style={{ background: "transparent", border: "none", color: "var(--text-muted)", cursor: "pointer" }}><X size={20} /></button>
                        </div>

                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px", background: "var(--bg-secondary)", borderRadius: "var(--radius-md)", marginBottom: 16 }}>
                            <div>
                                <p style={{ fontSize: 12, color: "var(--text-muted)" }}>Date</p>
                                <p style={{ fontWeight: 600, fontSize: 13 }}>{formatDate(selectedInvoice.created_at)}</p>
                            </div>
                            <div style={{ textAlign: "right" }}>
                                <p style={{ fontSize: 12, color: "var(--text-muted)" }}>Total Paid</p>
                                <p style={{ fontWeight: 700, fontSize: 18, color: "#22c55e" }}>{formatCurrency(selectedInvoice.grand_total)}</p>
                            </div>
                        </div>

                        <div style={{ padding: "0 4px" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--text-muted)", marginBottom: 8, paddingBottom: 8, borderBottom: "1px dashed var(--border-glass)" }}>
                                <span>Item</span>
                                <div style={{ display: "flex", gap: 32 }}>
                                    <span>Qty</span>
                                    <span>Total</span>
                                </div>
                            </div>

                            {/* Assuming the items might be attached to an order later. For now, since invoices don't embed items in the schema directly yet, we show a simplified view or a placeholder */}
                            <div style={{ textAlign: "center", padding: "20px 0", color: "var(--text-muted)" }}>
                                <ShoppingBag size={32} style={{ opacity: 0.3, margin: "0 auto 8px" }} />
                                <p style={{ fontSize: 13 }}>Tied to Order ID: {selectedInvoice.order_id}</p>
                            </div>

                            <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px dashed var(--border-glass)" }}>
                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 4 }}>
                                    <span style={{ color: "var(--text-muted)" }}>Subtotal</span>
                                    <span>{formatCurrency(selectedInvoice.subtotal)}</span>
                                </div>
                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 4 }}>
                                    <span style={{ color: "var(--text-muted)" }}>CGST</span>
                                    <span>{formatCurrency(selectedInvoice.cgst)}</span>
                                </div>
                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 4 }}>
                                    <span style={{ color: "var(--text-muted)" }}>SGST</span>
                                    <span>{formatCurrency(selectedInvoice.sgst)}</span>
                                </div>
                                {(selectedInvoice.discount_amount || 0) > 0 && (
                                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: "var(--danger)", marginBottom: 4 }}>
                                        <span>Discount</span>
                                        <span>-{formatCurrency(selectedInvoice.discount_amount || 0)}</span>
                                    </div>
                                )}
                            </div>
                        </div>

                        <div style={{ display: "flex", gap: 12, marginTop: 24 }}>
                            <button className="btn-secondary" style={{ flex: 1 }} onClick={async () => {
                                try {
                                    const service = getPrinterService();
                                    const connected = await service.connect();
                                    if (!connected) throw new Error("Could not connect to printer");
                                    // Mock items for reprint since invoice doesn't store them directly in schema (would need inner join, but simplified here)
                                    const printData = formatInvoice({ store, invoice: selectedInvoice, items: [], tableId: "COPY" });
                                    await service.print(printData);
                                    toast.success("Reprinting Invoice...");
                                } catch (e) {
                                    toast.error("Printer error");
                                }
                            }}>
                                <Printer size={16} /> Reprint Invoice
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
