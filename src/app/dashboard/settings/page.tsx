"use client";

import { useEffect, useState } from "react";
import { db } from "@/lib/firebase/config";
import {
    doc, updateDoc, getDoc, collection, query, where, getDocs, addDoc, deleteDoc
} from "firebase/firestore";
import { useTenant } from "@/components/TenantProvider";
import { DOMAIN_MODULES } from "@/lib/domainConfig";
import type { Store } from "@/lib/types";
import QRCode from "qrcode";
import {
    Settings, Store as StoreIcon, Globe, QrCode, Plus, Trash2,
    Download, Copy, Lock, Loader2, CheckCircle, Save, TableProperties,
    Truck,
} from "lucide-react";
import { toast } from "sonner";

export default function SettingsPage() {
    const { currentStore } = useTenant();
    const [store, setStore] = useState<Store | null>(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    // Store profile fields
    const [name, setName] = useState("");
    const [phone, setPhone] = useState("");
    const [address, setAddress] = useState("");
    const [gstin, setGstin] = useState("");
    const [deliveryCharge, setDeliveryCharge] = useState(0);
    const [deliveryFreeAbove, setDeliveryFreeAbove] = useState(0);

    // Custom domain
    const [customDomain, setCustomDomain] = useState("");

    // Tables
    const [tables, setTables] = useState<string[]>([]);
    const [newTableId, setNewTableId] = useState("");
    const [qrDataUrls, setQrDataUrls] = useState<Map<string, string>>(new Map());
    const [generatingQr, setGeneratingQr] = useState(false);

    const storeId = currentStore?.id;

    useEffect(() => {
        async function load() {
            if (!storeId) { setLoading(false); return; }
            try {
                const snap = await getDoc(doc(db, "stores", storeId));
                if (snap.exists()) {
                    const data = { id: snap.id, ...snap.data() } as Store;
                    setStore(data);
                    setName(data.name || "");
                    setPhone(data.phone || "");
                    setAddress(data.address || "");
                    setGstin(data.gstin || "");
                    setCustomDomain(data.customDomain || "");
                    setTables(data.tables || []);
                    setDeliveryCharge(data.delivery_charge || 0);
                    setDeliveryFreeAbove(data.delivery_free_above || 0);
                }
            } catch { /* silent */ }
            setLoading(false);
        }
        load();
    }, [storeId]);

    async function handleSaveProfile(e: React.FormEvent) {
        e.preventDefault();
        if (!storeId) return;
        setSaving(true);
        try {
            await updateDoc(doc(db, "stores", storeId), { name, phone, address, gstin });
            toast.success("✅ Store profile saved");
        } catch { toast.error("Failed to save"); }
        setSaving(false);
    }

    async function handleSaveDelivery(e: React.FormEvent) {
        e.preventDefault();
        if (!storeId) return;
        setSaving(true);
        try {
            await updateDoc(doc(db, "stores", storeId), { delivery_charge: deliveryCharge, delivery_free_above: deliveryFreeAbove });
            toast.success("✅ Delivery settings saved");
        } catch { toast.error("Failed to save"); }
        setSaving(false);
    }

    async function handleSaveCustomDomain(e: React.FormEvent) {
        e.preventDefault();
        if (!storeId) return;
        setSaving(true);
        try {
            await updateDoc(doc(db, "stores", storeId), { customDomain: customDomain.trim() });
            toast.success("✅ Custom domain saved");
        } catch { toast.error("Failed to save"); }
        setSaving(false);
    }

    async function handleAddTable() {
        const tId = newTableId.trim();
        if (!tId || !storeId) return;
        if (tables.includes(tId)) { toast.error("Table already exists"); return; }
        const updated = [...tables, tId];
        try {
            await updateDoc(doc(db, "stores", storeId), { tables: updated });
            setTables(updated);
            setNewTableId("");
            toast.success(`Table "${tId}" added`);
        } catch { toast.error("Failed to add table"); }
    }

    async function handleDeleteTable(t: string) {
        if (!storeId) return;
        const updated = tables.filter(x => x !== t);
        try {
            await updateDoc(doc(db, "stores", storeId), { tables: updated });
            setTables(updated);
            const newMap = new Map(qrDataUrls);
            newMap.delete(t);
            setQrDataUrls(newMap);
            toast.success(`Table "${t}" removed`);
        } catch { toast.error("Failed to remove table"); }
    }

    async function generateAllQRs() {
        if (!store?.slug) return;
        setGeneratingQr(true);
        const map = new Map<string, string>();
        for (const tableId of tables) {
            const url = `${window.location.origin}/menu/${store.slug}/${tableId}`;
            try {
                const dataUrl = await QRCode.toDataURL(url, { margin: 1, width: 300, color: { dark: "#1e293b", light: "#ffffff" } });
                map.set(tableId, dataUrl);
            } catch { /* silent */ }
        }
        setQrDataUrls(map);
        setGeneratingQr(false);
        toast.success("QR codes generated!");
    }

    function downloadQR(tableId: string) {
        const url = qrDataUrls.get(tableId);
        if (!url) return;
        const a = document.createElement("a");
        a.href = url;
        a.download = `table-qr-${tableId}.png`;
        a.click();
    }

    function copyLink(tableId: string) {
        if (!store?.slug) return;
        const url = `${window.location.origin}/menu/${store.slug}/${tableId}`;
        navigator.clipboard.writeText(url);
        toast.success("Link copied!");
    }

    const domain = store?.store_type;
    const domainConf = domain ? DOMAIN_MODULES[domain] : null;
    const showQRTables = domainConf?.features.includes("table_management");

    if (loading) return (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "60vh" }}>
            <Loader2 size={28} className="animate-spin" style={{ color: "var(--accent-primary)" }} />
        </div>
    );

    return (
        <div className="animate-fade-in">
            <div className="page-header">
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <Settings size={24} style={{ color: "var(--accent-primary)" }} />
                    <h1 className="page-title">Settings</h1>
                </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20, alignItems: "start" }}>
                {/* LEFT COLUMN */}
                <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                    {/* Domain Lock Badge */}
                    <div className="glass-card" style={{ padding: 24 }}>
                        <h2 style={{ fontWeight: 600, fontSize: 16, marginBottom: 16, display: "flex", alignItems: "center", gap: 8 }}>
                            <Lock size={16} style={{ color: "var(--accent-primary)" }} />
                            Business Type
                        </h2>
                        {domainConf ? (
                            <div>
                                <div style={{
                                    display: "inline-flex", alignItems: "center", gap: 10, padding: "12px 20px",
                                    borderRadius: 12, marginBottom: 12,
                                    background: `${domainConf.color}15`,
                                    border: `2px solid ${domainConf.color}40`,
                                }}>
                                    <span style={{ fontSize: 24 }}>{domainConf.icon}</span>
                                    <div>
                                        <p style={{ fontWeight: 700, color: domainConf.color, fontSize: 16 }}>{domainConf.displayName}</p>
                                        <p style={{ fontSize: 12, color: "var(--text-muted)" }}>{domainConf.description}</p>
                                    </div>
                                </div>
                                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-muted)", padding: "8px 12px", borderRadius: 8, background: "rgba(239,68,68,0.05)", border: "1px solid rgba(239,68,68,0.15)" }}>
                                    <Lock size={12} style={{ color: "#ef4444", flexShrink: 0 }} />
                                    <span>Business type is <strong>permanent</strong> and cannot be changed after store creation.</span>
                                </div>
                            </div>
                        ) : (
                            <p style={{ color: "var(--text-muted)" }}>No domain set</p>
                        )}
                    </div>

                    {/* Store Profile */}
                    <div className="glass-card" style={{ padding: 24 }}>
                        <h2 style={{ fontWeight: 600, fontSize: 16, marginBottom: 16, display: "flex", alignItems: "center", gap: 8 }}>
                            <StoreIcon size={16} style={{ color: "var(--accent-primary)" }} />
                            Store Profile
                        </h2>
                        <form onSubmit={handleSaveProfile} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                            <div>
                                <label style={{ display: "block", fontSize: 12, color: "var(--text-muted)", marginBottom: 6 }}>Store Name *</label>
                                <input className="input-field" value={name} onChange={e => setName(e.target.value)} required />
                            </div>
                            <div>
                                <label style={{ display: "block", fontSize: 12, color: "var(--text-muted)", marginBottom: 6 }}>Phone</label>
                                <input className="input-field" value={phone} onChange={e => setPhone(e.target.value)} />
                            </div>
                            <div>
                                <label style={{ display: "block", fontSize: 12, color: "var(--text-muted)", marginBottom: 6 }}>GSTIN</label>
                                <input className="input-field" value={gstin} onChange={e => setGstin(e.target.value.toUpperCase())} maxLength={15} />
                            </div>
                            <div>
                                <label style={{ display: "block", fontSize: 12, color: "var(--text-muted)", marginBottom: 6 }}>Address</label>
                                <textarea className="input-field" value={address} onChange={e => setAddress(e.target.value)} rows={2} style={{ resize: "none" }} />
                            </div>
                            <button type="submit" className="btn-primary" disabled={saving} style={{ alignSelf: "flex-start", padding: "10px 24px" }}>
                                {saving ? <Loader2 size={16} className="animate-spin" /> : <><Save size={16} /> Save Profile</>}
                            </button>
                        </form>
                    </div>

                    {/* Delivery Settings */}
                    <div className="glass-card" style={{ padding: 24 }}>
                        <h2 style={{ fontWeight: 600, fontSize: 16, marginBottom: 16, display: "flex", alignItems: "center", gap: 8 }}>
                            <Truck size={16} style={{ color: "var(--accent-primary)" }} />
                            Delivery Settings
                        </h2>
                        <form onSubmit={handleSaveDelivery} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                                <div>
                                    <label style={{ display: "block", fontSize: 12, color: "var(--text-muted)", marginBottom: 6 }}>Delivery Charge (₹)</label>
                                    <input type="number" min="0" className="input-field" value={deliveryCharge} onChange={e => setDeliveryCharge(Number(e.target.value))} />
                                </div>
                                <div>
                                    <label style={{ display: "block", fontSize: 12, color: "var(--text-muted)", marginBottom: 6 }}>Free above (₹)</label>
                                    <input type="number" min="0" className="input-field" value={deliveryFreeAbove} onChange={e => setDeliveryFreeAbove(Number(e.target.value))} placeholder="0 = always charge" />
                                </div>
                            </div>
                            <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
                                {deliveryFreeAbove > 0 ? `Free delivery on orders above ₹${deliveryFreeAbove}, else ₹${deliveryCharge}` : `Flat delivery: ₹${deliveryCharge}`}
                            </p>
                            <button type="submit" className="btn-primary" disabled={saving} style={{ alignSelf: "flex-start", padding: "10px 24px" }}>
                                {saving ? <Loader2 size={16} className="animate-spin" /> : <><Save size={16} /> Save Delivery</>}
                            </button>
                        </form>
                    </div>
                </div>

                {/* RIGHT COLUMN */}
                <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                    {/* Custom Domain */}
                    <div className="glass-card" style={{ padding: 24 }}>
                        <h2 style={{ fontWeight: 600, fontSize: 16, marginBottom: 16, display: "flex", alignItems: "center", gap: 8 }}>
                            <Globe size={16} style={{ color: "var(--accent-primary)" }} />
                            Menu URL
                        </h2>
                        <p style={{ fontSize: 13, color: "var(--text-muted)", marginBottom: 14 }}>
                            Your menu is live at:
                            {store?.slug && (
                                <a href={`/menu/${store.slug}`} target="_blank" rel="noopener"
                                    style={{ color: "var(--accent-primary)", fontWeight: 600, marginLeft: 4 }}>
                                    /menu/{store.slug}
                                </a>
                            )}
                        </p>
                        <form onSubmit={handleSaveCustomDomain} style={{ display: "flex", gap: 10 }}>
                            <input className="input-field" placeholder="yourdomain.com" value={customDomain} onChange={e => setCustomDomain(e.target.value)} style={{ flex: 1 }} />
                            <button type="submit" className="btn-primary" disabled={saving} style={{ padding: "10px 20px" }}>
                                <Save size={16} /> Save
                            </button>
                        </form>
                    </div>

                    {/* Table Management — Only for cafe */}
                    {showQRTables && (
                        <div className="glass-card" style={{ padding: 24 }}>
                            <h2 style={{ fontWeight: 600, fontSize: 16, marginBottom: 4, display: "flex", alignItems: "center", gap: 8 }}>
                                <TableProperties size={16} style={{ color: "#f97316" }} />
                                Table Management
                            </h2>
                            <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 16 }}>Add tables, generate QR codes for QR ordering</p>

                            {/* Add table */}
                            <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
                                <input className="input-field" placeholder="e.g. T-1 or Table 5" value={newTableId} onChange={e => setNewTableId(e.target.value)} onKeyDown={e => e.key === "Enter" && (e.preventDefault(), handleAddTable())} style={{ flex: 1, fontSize: 13 }} />
                                <button className="btn-primary" onClick={handleAddTable} disabled={!newTableId.trim()} style={{ padding: "10px 16px" }}>
                                    <Plus size={16} /> Add
                                </button>
                            </div>

                            {tables.length > 0 && (
                                <>
                                    <button className="btn-secondary" onClick={generateAllQRs} disabled={generatingQr} style={{ marginBottom: 14, width: "100%" }}>
                                        {generatingQr ? <Loader2 size={16} className="animate-spin" /> : <><QrCode size={16} /> Generate All QR Codes</>}
                                    </button>
                                    <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 400, overflowY: "auto" }}>
                                        {tables.map(t => (
                                            <div key={t} style={{ padding: "10px 14px", borderRadius: 8, background: "var(--bg-secondary)", border: "1px solid var(--border-glass)", display: "flex", alignItems: "center", gap: 10 }}>
                                                {qrDataUrls.get(t) && (
                                                    <img src={qrDataUrls.get(t)} alt={`QR ${t}`} style={{ width: 48, height: 48, borderRadius: 4 }} />
                                                )}
                                                <span style={{ flex: 1, fontWeight: 600, fontSize: 14 }}>{t}</span>
                                                <div style={{ display: "flex", gap: 4 }}>
                                                    <button onClick={() => copyLink(t)} title="Copy link" style={{ background: "transparent", border: "none", cursor: "pointer", color: "var(--text-muted)", padding: 6, borderRadius: 4 }}>
                                                        <Copy size={14} />
                                                    </button>
                                                    {qrDataUrls.get(t) && (
                                                        <button onClick={() => downloadQR(t)} title="Download QR" style={{ background: "transparent", border: "none", cursor: "pointer", color: "var(--text-muted)", padding: 6, borderRadius: 4 }}>
                                                            <Download size={14} />
                                                        </button>
                                                    )}
                                                    <button onClick={() => handleDeleteTable(t)} title="Remove table" style={{ background: "transparent", border: "none", cursor: "pointer", color: "#ef4444", padding: 6, borderRadius: 4 }}>
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </>
                            )}

                            {tables.length === 0 && (
                                <p style={{ textAlign: "center", color: "var(--text-muted)", padding: 24, fontSize: 13 }}>No tables yet. Add your first table above.</p>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
