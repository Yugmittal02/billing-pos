"use client";

import { useState, useRef } from "react";
import { db } from "@/lib/firebase/config";
import { collection, writeBatch, doc } from "firebase/firestore";
import { useTenant } from "@/components/TenantProvider";
import type { GSTRate } from "@/lib/types";
import { Upload, FileSpreadsheet, CheckCircle, AlertTriangle, Loader2, Download, X } from "lucide-react";
import { toast } from "sonner";

interface ParsedRow {
    name: string;
    barcode?: string;
    category: string;
    purchase_price: number;
    price: number;
    stock: number;
    gst_rate: GSTRate;
    row: number;
    valid: boolean;
    error?: string;
}

const TEMPLATE_CSV = `Name,Barcode,Category,Purchase Price,Selling Price,Stock,GST Rate
Tata Salt 1kg,8901058000083,Salt & Sugar,18,24,100,5
Amul Butter 500g,8901057000012,Dairy,220,260,50,12
Parle-G Biscuits,8901719112013,Snacks,10,12,200,18`;

function parseCSV(text: string): { rows: ParsedRow[]; errors: number } {
    const lines = text.trim().split("\n");
    if (lines.length < 2) return { rows: [], errors: 0 };

    const validGST = new Set([0, 5, 12, 18, 28]);
    const headers = lines[0].split(",").map(h => h.trim().toLowerCase());

    const nameIdx = headers.findIndex(h => h === "name");
    const barcodeIdx = headers.findIndex(h => h === "barcode");
    const categoryIdx = headers.findIndex(h => h === "category");
    const purchasePriceIdx = headers.findIndex(h => h.includes("purchase"));
    const sellingPriceIdx = headers.findIndex(h => h.includes("selling") || h === "price");
    const stockIdx = headers.findIndex(h => h === "stock");
    const gstIdx = headers.findIndex(h => h.includes("gst"));

    const rows: ParsedRow[] = [];
    let errors = 0;

    for (let i = 1; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;

        const cols = line.split(",").map(c => c.trim());
        const name = nameIdx >= 0 ? cols[nameIdx] || "" : "";
        const category = categoryIdx >= 0 ? cols[categoryIdx] || "General" : "General";
        const purchasePrice = purchasePriceIdx >= 0 ? parseFloat(cols[purchasePriceIdx]) : 0;
        const sellingPrice = sellingPriceIdx >= 0 ? parseFloat(cols[sellingPriceIdx]) : 0;
        const stock = stockIdx >= 0 ? parseInt(cols[stockIdx]) : 0;
        const gstRaw = gstIdx >= 0 ? parseInt(cols[gstIdx]) : 0;

        let error: string | undefined;
        if (!name) error = "Name is required";
        else if (isNaN(sellingPrice) || sellingPrice <= 0) error = "Invalid selling price";
        else if (!validGST.has(gstRaw)) error = `Invalid GST: ${gstRaw}%`;

        rows.push({
            name,
            barcode: barcodeIdx >= 0 ? cols[barcodeIdx] || undefined : undefined,
            category,
            purchase_price: isNaN(purchasePrice) ? 0 : purchasePrice,
            price: isNaN(sellingPrice) ? 0 : sellingPrice,
            stock: isNaN(stock) ? 0 : stock,
            gst_rate: (validGST.has(gstRaw) ? gstRaw : 0) as GSTRate,
            row: i + 1,
            valid: !error,
            error,
        });

        if (error) errors++;
    }

    return { rows, errors };
}

export default function BulkImportPage() {
    const { currentStore } = useTenant();
    const fileRef = useRef<HTMLInputElement>(null);
    const [rows, setRows] = useState<ParsedRow[]>([]);
    const [fileName, setFileName] = useState("");
    const [importing, setImporting] = useState(false);
    const [progress, setProgress] = useState(0);
    const [done, setDone] = useState(false);
    const [imported, setImported] = useState(0);

    function handleFile(file: File) {
        setDone(false);
        setProgress(0);
        setFileName(file.name);
        const reader = new FileReader();
        reader.onload = e => {
            const text = e.target?.result as string;
            const { rows: parsed } = parseCSV(text);
            setRows(parsed);
        };
        reader.readAsText(file);
    }

    async function handleImport() {
        if (!currentStore?.id) return;
        const validRows = rows.filter(r => r.valid);
        if (validRows.length === 0) { toast.error("No valid rows to import"); return; }

        setImporting(true);
        setProgress(0);
        let count = 0;
        const BATCH_SIZE = 400;

        for (let i = 0; i < validRows.length; i += BATCH_SIZE) {
            const chunk = validRows.slice(i, i + BATCH_SIZE);
            const batch = writeBatch(db);

            for (const row of chunk) {
                const ref = doc(collection(db, "products"));
                batch.set(ref, {
                    tenant_id: currentStore.tenant_id || currentStore.owner_id,
                    store_id: currentStore.id,
                    name: row.name,
                    category: row.category,
                    barcode: row.barcode || null,
                    purchase_price: row.purchase_price,
                    price: row.price,
                    stock: row.stock,
                    gst_rate: row.gst_rate,
                    hsn_code: "",
                    low_stock_threshold: 5,
                    is_available: true,
                    image_url: null,
                    created_at: new Date().toISOString(),
                });
                count++;
            }

            await batch.commit();
            const pct = Math.round(((i + chunk.length) / validRows.length) * 100);
            setProgress(pct);
        }

        setImported(count);
        setDone(true);
        setImporting(false);
        setRows([]);
        setFileName("");
        toast.success(`✅ ${count} products imported successfully!`);
    }

    function downloadTemplate() {
        const blob = new Blob([TEMPLATE_CSV], { type: "text/csv" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "product_import_template.csv";
        a.click();
    }

    const validRows = rows.filter(r => r.valid);
    const errorRows = rows.filter(r => !r.valid);

    return (
        <div className="animate-fade-in">
            <div className="page-header">
                <div>
                    <h1 className="page-title">📥 Bulk Import Products</h1>
                    <p style={{ color: "var(--text-muted)", fontSize: 14 }}>Import up to 10,000+ products from a CSV file</p>
                </div>
                <button className="btn-secondary" onClick={downloadTemplate}>
                    <Download size={16} /> Download Template
                </button>
            </div>

            {/* Drop Zone */}
            {rows.length === 0 && !done && (
                <div
                    className="glass-card"
                    style={{
                        padding: 60, textAlign: "center", cursor: "pointer",
                        border: "2px dashed var(--border-glass)",
                        transition: "all 0.2s",
                    }}
                    onClick={() => fileRef.current?.click()}
                    onDragOver={e => { e.preventDefault(); }}
                    onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) handleFile(f); }}
                >
                    <FileSpreadsheet size={56} style={{ color: "#22c55e", marginBottom: 16 }} />
                    <h2 style={{ fontWeight: 700, marginBottom: 8 }}>Drop your CSV file here</h2>
                    <p style={{ color: "var(--text-muted)", marginBottom: 20 }}>
                        Supports .csv files • columns: Name, Barcode, Category, Purchase Price, Selling Price, Stock, GST Rate
                    </p>
                    <button className="btn-secondary">
                        <Upload size={16} /> Choose CSV File
                    </button>
                    <input ref={fileRef} type="file" accept=".csv,text/csv" style={{ display: "none" }} onChange={e => { if (e.target.files?.[0]) handleFile(e.target.files[0]); }} />
                </div>
            )}

            {/* Preview */}
            {rows.length > 0 && (
                <div>
                    {/* Status cards */}
                    <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
                        <div style={{ padding: "14px 20px", background: "rgba(34,197,94,0.1)", borderRadius: 10, border: "1px solid #22c55e30", display: "flex", alignItems: "center", gap: 10 }}>
                            <CheckCircle size={20} style={{ color: "#22c55e" }} />
                            <div>
                                <p style={{ fontSize: 20, fontWeight: 800, color: "#22c55e", lineHeight: 1 }}>{validRows.length}</p>
                                <p style={{ fontSize: 12, color: "var(--text-muted)" }}>Valid rows</p>
                            </div>
                        </div>
                        {errorRows.length > 0 && (
                            <div style={{ padding: "14px 20px", background: "rgba(239,68,68,0.1)", borderRadius: 10, border: "1px solid #ef444430", display: "flex", alignItems: "center", gap: 10 }}>
                                <AlertTriangle size={20} style={{ color: "#ef4444" }} />
                                <div>
                                    <p style={{ fontSize: 20, fontWeight: 800, color: "#ef4444", lineHeight: 1 }}>{errorRows.length}</p>
                                    <p style={{ fontSize: 12, color: "var(--text-muted)" }}>Error rows</p>
                                </div>
                            </div>
                        )}
                        <div style={{ padding: "14px 20px", background: "var(--bg-secondary)", borderRadius: 10, border: "1px solid var(--border-glass)" }}>
                            <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 2 }}>File</p>
                            <p style={{ fontSize: 14, fontWeight: 600 }}>{fileName}</p>
                        </div>
                    </div>

                    {/* Actions */}
                    <div style={{ display: "flex", gap: 10, marginBottom: 20 }}>
                        <button className="btn-primary" onClick={handleImport} disabled={importing || validRows.length === 0} style={{ flex: 1, padding: "14px" }}>
                            {importing ? <><Loader2 size={18} className="animate-spin" /> Importing...</> : <><Upload size={18} /> Import {validRows.length} Products</>}
                        </button>
                        <button className="btn-secondary" onClick={() => { setRows([]); setFileName(""); }} disabled={importing}>
                            <X size={16} /> Clear
                        </button>
                    </div>

                    {/* Progress */}
                    {importing && (
                        <div style={{ marginBottom: 20 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--text-muted)", marginBottom: 6 }}>
                                <span>Importing...</span>
                                <span>{progress}%</span>
                            </div>
                            <div style={{ height: 8, background: "var(--bg-secondary)", borderRadius: 4, overflow: "hidden" }}>
                                <div style={{ height: "100%", width: `${progress}%`, background: "linear-gradient(90deg, #22c55e, #16a34a)", borderRadius: 4, transition: "width 0.3s ease" }} />
                            </div>
                        </div>
                    )}

                    {/* Preview table */}
                    <div className="glass-card" style={{ padding: 20, overflow: "auto" }}>
                        <h3 style={{ fontWeight: 600, marginBottom: 14, fontSize: 14 }}>Preview (first 20 rows)</h3>
                        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                            <thead>
                                <tr style={{ borderBottom: "1px solid var(--border-glass)" }}>
                                    {["Row", "Name", "Category", "Barcode", "Cost", "Sell Price", "Stock", "GST", "Status"].map(h => (
                                        <th key={h} style={{ textAlign: "left", padding: "8px 12px", fontSize: 11, color: "var(--text-muted)", fontWeight: 600, whiteSpace: "nowrap" }}>{h}</th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {rows.slice(0, 20).map(row => (
                                    <tr key={row.row} style={{ borderBottom: "1px solid var(--border-glass)", background: row.valid ? "transparent" : "rgba(239,68,68,0.04)" }}>
                                        <td style={{ padding: "8px 12px", color: "var(--text-muted)" }}>{row.row}</td>
                                        <td style={{ padding: "8px 12px", fontWeight: 600 }}>{row.name}</td>
                                        <td style={{ padding: "8px 12px", color: "var(--text-muted)" }}>{row.category}</td>
                                        <td style={{ padding: "8px 12px", color: "var(--text-muted)", fontSize: 11 }}>{row.barcode || "—"}</td>
                                        <td style={{ padding: "8px 12px" }}>₹{row.purchase_price}</td>
                                        <td style={{ padding: "8px 12px", fontWeight: 600, color: "#22c55e" }}>₹{row.price}</td>
                                        <td style={{ padding: "8px 12px" }}>{row.stock}</td>
                                        <td style={{ padding: "8px 12px" }}>{row.gst_rate}%</td>
                                        <td style={{ padding: "8px 12px" }}>
                                            {row.valid ? (
                                                <span style={{ color: "#22c55e", fontWeight: 700 }}>✓ Valid</span>
                                            ) : (
                                                <span style={{ color: "#ef4444", fontSize: 11 }}>⛔ {row.error}</span>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        {rows.length > 20 && (
                            <p style={{ textAlign: "center", color: "var(--text-muted)", fontSize: 13, marginTop: 12 }}>
                                … and {rows.length - 20} more rows
                            </p>
                        )}
                    </div>
                </div>
            )}

            {/* Done state */}
            {done && (
                <div style={{ textAlign: "center", padding: 60 }}>
                    <CheckCircle size={64} style={{ color: "#22c55e", marginBottom: 16, display: "block", margin: "0 auto 16px" }} />
                    <h2 style={{ fontWeight: 700, marginBottom: 8 }}>Import Complete!</h2>
                    <p style={{ color: "var(--text-muted)", marginBottom: 24 }}>{imported} products added to your inventory</p>
                    <button className="btn-primary" onClick={() => { setDone(false); setImported(0); }}>
                        <Upload size={16} /> Import More
                    </button>
                </div>
            )}
        </div>
    );
}
