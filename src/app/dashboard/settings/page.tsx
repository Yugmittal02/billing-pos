"use client";

import { useEffect, useState, useRef } from "react";
import { auth, db } from "@/lib/firebase/config";
import { collection, query, where, getDocs, doc, updateDoc, arrayUnion, arrayRemove } from "firebase/firestore";
import type { Store, BusinessDomain } from "@/lib/types";
import {
    Settings,
    QrCode,
    Copy,
    Trash2,
    Plus,
    Check,
    Store as StoreIcon,
    Download,
} from "lucide-react";
import { toast } from "sonner";
import QRCode from "qrcode";

export default function SettingsPage() {
    const [store, setStore] = useState<Store & { tables?: string[], customDomain?: string } | null>(null);
    const [tables, setTables] = useState<string[]>([]);
    const [newTable, setNewTable] = useState("");
    const [customDomain, setCustomDomain] = useState("");
    const [domainType, setDomainType] = useState<BusinessDomain>("retail");
    const [isSavingDomain, setIsSavingDomain] = useState(false);
    const [isSavingDomainType, setIsSavingDomainType] = useState(false);
    const [loading, setLoading] = useState(true);
    const [copiedId, setCopiedId] = useState<string | null>(null);
    const [qrDataUrls, setQrDataUrls] = useState<Record<string, string>>({});
    const canvasRef = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        async function load() {
            const user = auth.currentUser;
            if (!user) return;

            try {
                const storeQ = query(collection(db, "stores"), where("owner_id", "==", user.uid));
                const storeSnap = await getDocs(storeQ);
                if (storeSnap.empty) return;

                const storeData = { id: storeSnap.docs[0].id, ...storeSnap.docs[0].data() } as Store & { tables?: string[], customDomain?: string };
                setStore(storeData);
                setTables(storeData.tables || []);
                if (storeData.customDomain) {
                    setCustomDomain(storeData.customDomain);
                }
                if (storeData.store_type) {
                    setDomainType(storeData.store_type);
                }
            } catch (err) {
                console.error("Failed to load settings", err);
            } finally {
                setLoading(false);
            }
        }
        load();
    }, []);

    function getMenuUrl(tableId: string) {
        let base = typeof window !== "undefined" ? window.location.origin : "";
        if (store?.customDomain) {
            base = store.customDomain.replace(/\/$/, ""); // Remove trailing slash
        }
        return `${base}/menu/${store?.slug}/${encodeURIComponent(tableId)}`;
    }

    async function handleSaveDomain() {
        if (!store) return;
        setIsSavingDomain(true);
        try {
            const storeRef = doc(db, "stores", store.id);
            await updateDoc(storeRef, { customDomain: customDomain.trim() });
            setStore({ ...store, customDomain: customDomain.trim() });
            toast.success("Web Domain updated!");
        } catch (err) {
            console.error(err);
            toast.error("Failed to update domain");
        } finally {
            setIsSavingDomain(false);
        }
    }

    async function handleSaveDomainType(newDomain: string) {
        if (!store) return;
        setIsSavingDomainType(true);
        try {
            const parsedDomain = newDomain as BusinessDomain;
            const storeRef = doc(db, "stores", store.id);
            await updateDoc(storeRef, { store_type: parsedDomain });
            setDomainType(parsedDomain);
            setStore({ ...store, store_type: parsedDomain });
            toast.success(`Business Type changed to ${newDomain.toUpperCase()}. Refreshing app...`);
            setTimeout(() => window.location.reload(), 1500);
        } catch (err) {
            console.error(err);
            toast.error("Failed to update business type");
        } finally {
            setIsSavingDomainType(false);
        }
    }

    async function handleAddTable() {
        if (!store || !newTable.trim()) return;
        const tableId = newTable.trim().toLowerCase().replace(/\s+/g, "-");

        if (tables.includes(tableId)) {
            toast.error("Table already exists!");
            return;
        }

        try {
            const storeRef = doc(db, "stores", store.id);
            await updateDoc(storeRef, { tables: arrayUnion(tableId) });
            setTables((prev) => [...prev, tableId]);
            setNewTable("");
            toast.success(`Table "${tableId}" added!`);
        } catch (err) {
            console.error(err);
            toast.error("Failed to add table");
        }
    }

    async function handleDeleteTable(tableId: string) {
        if (!store) return;
        try {
            const storeRef = doc(db, "stores", store.id);
            await updateDoc(storeRef, { tables: arrayRemove(tableId) });
            setTables((prev) => prev.filter((t) => t !== tableId));
            toast.success(`Table "${tableId}" deleted`);
        } catch (err) {
            console.error(err);
            toast.error("Failed to delete table");
        }
    }

    async function handleCopyLink(tableId: string) {
        const url = getMenuUrl(tableId);
        await navigator.clipboard.writeText(url);
        setCopiedId(tableId);
        toast.success("Link copied!");
        setTimeout(() => setCopiedId(null), 2000);
    }

    async function handleGenerateQR(tableId: string) {
        const url = getMenuUrl(tableId);
        try {
            const dataUrl = await QRCode.toDataURL(url, {
                width: 400,
                margin: 2,
                color: { dark: "#0f172a", light: "#ffffff" },
            });
            setQrDataUrls((prev) => ({ ...prev, [tableId]: dataUrl }));
        } catch (err) {
            console.error(err);
            toast.error("Failed to generate QR code");
        }
    }

    function handleDownloadQR(tableId: string) {
        const dataUrl = qrDataUrls[tableId];
        if (!dataUrl) return;
        const link = document.createElement("a");
        link.download = `qr-${tableId}.png`;
        link.href = dataUrl;
        link.click();
    }

    if (loading) {
        return (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "60vh" }}>
                <div className="animate-pulse-glow" style={{ padding: "16px 32px", borderRadius: 12 }}>
                    Loading settings...
                </div>
            </div>
        );
    }

    return (
        <div className="animate-fade-in">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Settings</h1>
                    <p style={{ color: "var(--text-muted)", fontSize: 14 }}>
                        Manage your store configuration and QR ordering
                    </p>
                </div>
            </div>

            {/* Store Profile */}
            <div className="glass-card" style={{ padding: 24, marginBottom: 24 }}>
                <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 20, display: "flex", alignItems: "center", gap: 8 }}>
                    <StoreIcon size={18} style={{ color: "var(--accent-primary)" }} />
                    Store Profile
                </h3>
                {store && (
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 16 }}>
                        <div>
                            <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 4 }}>Store Name</p>
                            <p style={{ fontWeight: 600 }}>{store.name}</p>
                        </div>
                        <div>
                            <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 4 }}>Slug</p>
                            <p style={{ fontWeight: 600 }}>{store.slug}</p>
                        </div>
                        <div>
                            <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 4 }}>Phone</p>
                            <p style={{ fontWeight: 600 }}>{store.phone || "—"}</p>
                        </div>
                        <div>
                            <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 4 }}>GSTIN</p>
                            <p style={{ fontWeight: 600 }}>{store.gstin || "—"}</p>
                        </div>
                    </div>
                )}
            </div>

            {/* Business Domain Settings */}
            <div className="glass-card" style={{ padding: 24, marginBottom: 24 }}>
                <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 12, display: "flex", alignItems: "center", gap: 8 }}>
                    <Settings size={18} style={{ color: "var(--accent-primary)" }} />
                    Business Type (Domain)
                </h3>
                <p style={{ color: "var(--text-muted)", fontSize: 13, marginBottom: 16 }}>
                    Select your business type. Universal POS will automatically adapt features, labels, and workflows for your industry.
                </p>
                <div style={{ display: "flex", gap: 8 }}>
                    <select
                        className="input-field"
                        value={domainType}
                        onChange={(e) => handleSaveDomainType(e.target.value)}
                        disabled={isSavingDomainType}
                        style={{ maxWidth: 300, cursor: isSavingDomainType ? "wait" : "pointer" }}
                    >
                        <option value="retail">General Retail</option>
                        <option value="cafe">Cafe / Restaurant</option>
                        <option value="grocery">Grocery / Supermarket</option>
                        <option value="pharmacy">Pharmacy / Medical Store</option>
                        <option value="bookstore">Bookstore</option>
                        <option value="service">Service Business</option>
                    </select>
                </div>
            </div>

            {/* Custom Domain Settings */}
            <div className="glass-card" style={{ padding: 24, marginBottom: 24 }}>
                <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 12, display: "flex", alignItems: "center", gap: 8 }}>
                    <Settings size={18} style={{ color: "var(--accent-secondary)" }} />
                    Menu Domain Override
                </h3>
                <p style={{ color: "var(--text-muted)", fontSize: 13, marginBottom: 16 }}>
                    If you are generating QR codes from localhost but want them to point to your live Vercel domain, enter it here.
                </p>
                <div style={{ display: "flex", gap: 8 }}>
                    <input
                        className="input-field"
                        placeholder="https://my-app.vercel.app"
                        value={customDomain}
                        onChange={(e) => setCustomDomain(e.target.value)}
                        style={{ maxWidth: 400 }}
                    />
                    <button className="btn-primary" onClick={handleSaveDomain} disabled={isSavingDomain}>
                        {isSavingDomain ? "Saving..." : "Save Domain"}
                    </button>
                </div>
            </div>

            {/* QR Table Management */}
            <div className="glass-card" style={{ padding: 24 }}>
                <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 20, display: "flex", alignItems: "center", gap: 8 }}>
                    <QrCode size={18} style={{ color: "var(--accent-secondary)" }} />
                    QR Table Management
                </h3>
                <p style={{ color: "var(--text-muted)", fontSize: 13, marginBottom: 20 }}>
                    Create table IDs and generate QR codes for your customer ordering pages.
                </p>

                {/* Add Table */}
                <div style={{ display: "flex", gap: 8, marginBottom: 24 }}>
                    <input
                        className="input-field"
                        placeholder="e.g. table-1, counter, takeaway"
                        value={newTable}
                        onChange={(e) => setNewTable(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && handleAddTable()}
                        style={{ flex: 1 }}
                    />
                    <button className="btn-primary" onClick={handleAddTable} style={{ flexShrink: 0 }}>
                        <Plus size={16} /> Add Table
                    </button>
                </div>

                {/* Tables List */}
                {tables.length === 0 ? (
                    <div style={{ textAlign: "center", padding: 40, color: "var(--text-muted)" }}>
                        <QrCode size={40} style={{ marginBottom: 8, opacity: 0.3 }} />
                        <p>No tables created yet. Add a table to get started!</p>
                    </div>
                ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                        {tables.map((tableId) => (
                            <div
                                key={tableId}
                                style={{
                                    padding: 16,
                                    borderRadius: "var(--radius-md)",
                                    border: "1px solid var(--border-glass)",
                                    background: "var(--bg-secondary)",
                                }}
                            >
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                                    <p style={{ fontWeight: 600, fontSize: 15 }}>{tableId}</p>
                                    <div style={{ display: "flex", gap: 6 }}>
                                        <button
                                            className="btn-secondary"
                                            style={{ padding: "6px 10px", fontSize: 12 }}
                                            onClick={() => handleCopyLink(tableId)}
                                            title="Copy Link"
                                        >
                                            {copiedId === tableId ? <Check size={14} /> : <Copy size={14} />}
                                        </button>
                                        <button
                                            className="btn-secondary"
                                            style={{ padding: "6px 10px", fontSize: 12 }}
                                            onClick={() => handleGenerateQR(tableId)}
                                            title="Generate QR"
                                        >
                                            <QrCode size={14} />
                                        </button>
                                        <button
                                            className="btn-danger"
                                            style={{ padding: "6px 10px", fontSize: 12 }}
                                            onClick={() => handleDeleteTable(tableId)}
                                            title="Delete"
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                    </div>
                                </div>
                                <p style={{ fontSize: 12, color: "var(--text-muted)", wordBreak: "break-all" }}>
                                    {getMenuUrl(tableId)}
                                </p>
                                {qrDataUrls[tableId] && (
                                    <div style={{ marginTop: 12, textAlign: "center" }}>
                                        <img
                                            src={qrDataUrls[tableId]}
                                            alt={`QR for ${tableId}`}
                                            style={{ width: 180, height: 180, borderRadius: 8, border: "1px solid var(--border-glass)" }}
                                        />
                                        <div style={{ marginTop: 8 }}>
                                            <button
                                                className="btn-secondary"
                                                style={{ padding: "6px 14px", fontSize: 12 }}
                                                onClick={() => handleDownloadQR(tableId)}
                                            >
                                                <Download size={14} /> Download QR
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                )}
            </div>
            <canvas ref={canvasRef} style={{ display: "none" }} />
        </div>
    );
}
