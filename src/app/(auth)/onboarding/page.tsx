"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { auth, db } from "@/lib/firebase/config";
import { collection, addDoc, query, where, getDocs } from "firebase/firestore";
import { slugify } from "@/lib/utils";
import { DOMAIN_MODULES, ALL_DOMAINS, type DomainConfig } from "@/lib/domainConfig";
import type { BusinessDomain } from "@/lib/types";
import { Store, MapPin, FileText, Hash, Phone, Loader2, CheckCircle, ChevronRight, Lock } from "lucide-react";
import { toast } from "sonner";

const STEPS = ["business", "store", "confirm"] as const;
type Step = typeof STEPS[number];

export default function OnboardingPage() {
    const router = useRouter();

    const [step, setStep] = useState<Step>("business");
    const [selectedDomain, setSelectedDomain] = useState<BusinessDomain | null>(null);
    const [name, setName] = useState("");
    const [slug, setSlug] = useState("");
    const [gstin, setGstin] = useState("");
    const [address, setAddress] = useState("");
    const [phone, setPhone] = useState("");
    const [currency, setCurrency] = useState("INR");
    const [loading, setLoading] = useState(false);

    function handleNameChange(val: string) {
        setName(val);
        setSlug(slugify(val));
    }

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        if (!selectedDomain) {
            toast.error("Please select a business domain first");
            return;
        }
        setLoading(true);

        const user = auth.currentUser;
        if (!user) {
            toast.error("You must be logged in.");
            setLoading(false);
            return;
        }

        try {
            const q = query(collection(db, "stores"), where("slug", "==", slug));
            const snapshot = await getDocs(q);

            if (!snapshot.empty) {
                toast.error("That slug is already taken. Try a different store name.");
                setLoading(false);
                return;
            }

            await addDoc(collection(db, "stores"), {
                owner_id: user.uid,
                tenant_id: user.uid,
                name,
                slug,
                gstin,
                address,
                phone,
                currency,
                store_type: selectedDomain,
                domain_locked: true, // PERMANENT — cannot change
                logo_url: null,
                created_at: new Date().toISOString()
            });

            toast.success("🎉 Store created! Welcome to UniversalPOS.");
            router.push("/dashboard");
        } catch (err: unknown) {
            if (err instanceof Error) {
                toast.error(err.message);
            }
        } finally {
            setLoading(false);
        }
    }

    const domainConf: DomainConfig | null = selectedDomain ? DOMAIN_MODULES[selectedDomain] : null;

    return (
        <div className="auth-container">
            <div
                className="glass-card animate-fade-in"
                style={{ width: "100%", maxWidth: step === "business" ? 680 : 520, padding: 40 }}
            >
                {/* Logo */}
                <div style={{ textAlign: "center", marginBottom: 24 }}>
                    <div
                        style={{
                            width: 56,
                            height: 56,
                            borderRadius: 16,
                            background: "linear-gradient(135deg, #6366f1, #818cf8)",
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            marginBottom: 12,
                            fontSize: 24,
                        }}
                    >
                        {step === "business" ? "🏢" : step === "store" ? "🏪" : "✅"}
                    </div>
                    <h1 className="auth-title" style={{ marginBottom: 4 }}>
                        {step === "business" ? "Choose Your Business Type" : step === "store" ? "Set Up Your Store" : "Confirm & Launch"}
                    </h1>
                    <p className="auth-subtitle" style={{ marginBottom: 0 }}>
                        {step === "business"
                            ? "This determines your POS layout, features, and workflows. Choose carefully — it cannot be changed later."
                            : step === "store"
                                ? "Tell us about your business location"
                                : "Review your setup before going live"}
                    </p>
                </div>

                {/* Step Indicator */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, marginBottom: 32 }}>
                    {STEPS.map((s, i) => (
                        <div key={s} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <div style={{
                                width: 28, height: 28, borderRadius: "50%", display: "flex",
                                alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700,
                                background: step === s ? "var(--accent-primary)" :
                                    STEPS.indexOf(step) > i ? "var(--success)" : "var(--bg-secondary)",
                                color: STEPS.indexOf(step) >= i ? "white" : "var(--text-muted)",
                                border: "2px solid",
                                borderColor: step === s ? "var(--accent-primary)" :
                                    STEPS.indexOf(step) > i ? "var(--success)" : "var(--border-glass)",
                            }}>
                                {STEPS.indexOf(step) > i ? "✓" : i + 1}
                            </div>
                            {i < STEPS.length - 1 && (
                                <div style={{ width: 40, height: 2, background: STEPS.indexOf(step) > i ? "var(--success)" : "var(--border-glass)", borderRadius: 1 }} />
                            )}
                        </div>
                    ))}
                </div>

                {/* STEP 1: Domain Picker */}
                {step === "business" && (
                    <div>
                        <div
                            style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 8,
                                padding: "10px 16px",
                                borderRadius: 8,
                                background: "rgba(239,68,68,0.08)",
                                border: "1px solid rgba(239,68,68,0.2)",
                                marginBottom: 24,
                                fontSize: 13,
                                color: "#ef4444",
                            }}
                        >
                            <Lock size={14} />
                            <span><strong>Important:</strong> Your business type is permanent and cannot be changed after store creation.</span>
                        </div>

                        <div style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
                            gap: 12,
                            marginBottom: 28,
                        }}>
                            {ALL_DOMAINS.map((domain) => {
                                const conf = DOMAIN_MODULES[domain];
                                const isSelected = selectedDomain === domain;
                                return (
                                    <div
                                        key={domain}
                                        onClick={() => setSelectedDomain(domain)}
                                        style={{
                                            padding: 16,
                                            borderRadius: 12,
                                            border: `2px solid ${isSelected ? conf.color : "var(--border-glass)"}`,
                                            background: isSelected ? `${conf.color}15` : "var(--bg-secondary)",
                                            cursor: "pointer",
                                            transition: "all 0.2s ease",
                                            position: "relative",
                                            transform: isSelected ? "scale(1.02)" : "scale(1)",
                                        }}
                                    >
                                        {isSelected && (
                                            <CheckCircle
                                                size={16}
                                                style={{ position: "absolute", top: 10, right: 10, color: conf.color }}
                                            />
                                        )}
                                        <div style={{ fontSize: 28, marginBottom: 8 }}>{conf.icon}</div>
                                        <p style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>{conf.displayName}</p>
                                        <p style={{ fontSize: 11, color: "var(--text-muted)", lineHeight: 1.4 }}>{conf.description}</p>
                                    </div>
                                );
                            })}
                        </div>

                        <button
                            className="btn-primary"
                            disabled={!selectedDomain}
                            onClick={() => setStep("store")}
                            style={{ width: "100%", padding: "14px 24px", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}
                        >
                            Continue with {selectedDomain ? DOMAIN_MODULES[selectedDomain].displayName : "..."} <ChevronRight size={18} />
                        </button>
                    </div>
                )}

                {/* STEP 2: Store Details */}
                {step === "store" && (
                    <div>
                        {/* Selected domain badge */}
                        {domainConf && (
                            <div style={{
                                display: "inline-flex", alignItems: "center", gap: 8, padding: "6px 14px",
                                borderRadius: 20, marginBottom: 20,
                                background: `${domainConf.color}18`,
                                border: `1px solid ${domainConf.color}40`,
                                color: domainConf.color, fontSize: 13, fontWeight: 600
                            }}>
                                {domainConf.icon} {domainConf.displayName}
                                <Lock size={12} style={{ marginLeft: 4, opacity: 0.7 }} />
                            </div>
                        )}

                        <form className="auth-form" onSubmit={(e) => { e.preventDefault(); setStep("confirm"); }}>
                            <div>
                                <label className="input-label" htmlFor="storeName">Store Name *</label>
                                <div style={{ position: "relative" }}>
                                    <Store size={16} style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "#64748b" }} />
                                    <input
                                        id="storeName"
                                        type="text"
                                        className="input-field"
                                        placeholder={`e.g. ${domainConf?.displayName || "My Store"}`}
                                        value={name}
                                        onChange={(e) => handleNameChange(e.target.value)}
                                        required
                                        style={{ paddingLeft: 40 }}
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="input-label" htmlFor="slug">Store Slug (URL)</label>
                                <div style={{ position: "relative" }}>
                                    <Hash size={16} style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "#64748b" }} />
                                    <input
                                        id="slug"
                                        type="text"
                                        className="input-field"
                                        placeholder="my-store"
                                        value={slug}
                                        onChange={(e) => setSlug(e.target.value)}
                                        required
                                        style={{ paddingLeft: 40 }}
                                    />
                                </div>
                                <p style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>
                                    QR menu: /menu/{slug || "your-store"}/table-1
                                </p>
                            </div>

                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                                <div>
                                    <label className="input-label" htmlFor="phone">Phone</label>
                                    <div style={{ position: "relative" }}>
                                        <Phone size={16} style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "#64748b" }} />
                                        <input id="phone" type="tel" className="input-field" placeholder="+91 98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} style={{ paddingLeft: 40 }} />
                                    </div>
                                </div>
                                <div>
                                    <label className="input-label" htmlFor="currency">Currency</label>
                                    <select className="input-field" value={currency} onChange={(e) => setCurrency(e.target.value)}>
                                        <option value="INR">₹ INR</option>
                                        <option value="USD">$ USD</option>
                                        <option value="EUR">€ EUR</option>
                                        <option value="GBP">£ GBP</option>
                                    </select>
                                </div>
                            </div>

                            <div>
                                <label className="input-label" htmlFor="gstin">GSTIN</label>
                                <div style={{ position: "relative" }}>
                                    <FileText size={16} style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "#64748b" }} />
                                    <input
                                        id="gstin"
                                        type="text"
                                        className="input-field"
                                        placeholder="22AAAAA0000A1Z5"
                                        value={gstin}
                                        onChange={(e) => setGstin(e.target.value.toUpperCase())}
                                        maxLength={15}
                                        style={{ paddingLeft: 40 }}
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="input-label" htmlFor="address">Address</label>
                                <div style={{ position: "relative" }}>
                                    <MapPin size={16} style={{ position: "absolute", left: 14, top: 14, color: "#64748b" }} />
                                    <textarea
                                        id="address"
                                        className="input-field"
                                        placeholder="Shop No 5, Main Market, City"
                                        value={address}
                                        onChange={(e) => setAddress(e.target.value)}
                                        rows={2}
                                        style={{ paddingLeft: 40, resize: "none" }}
                                    />
                                </div>
                            </div>

                            <div style={{ display: "flex", gap: 10 }}>
                                <button type="button" className="btn-secondary" onClick={() => setStep("business")} style={{ flex: 1, padding: "14px 24px" }}>
                                    ← Back
                                </button>
                                <button type="submit" className="btn-primary" disabled={!name || !slug} style={{ flex: 2, padding: "14px 24px" }}>
                                    Review →
                                </button>
                            </div>
                        </form>
                    </div>
                )}

                {/* STEP 3: Confirm */}
                {step === "confirm" && domainConf && (
                    <div>
                        <div className="glass-card" style={{ padding: 24, marginBottom: 20, background: "var(--bg-secondary)" }}>
                            <div style={{
                                display: "inline-flex", alignItems: "center", gap: 8, padding: "6px 14px",
                                borderRadius: 20, marginBottom: 16,
                                background: `${domainConf.color}18`,
                                border: `1px solid ${domainConf.color}40`,
                                color: domainConf.color, fontSize: 13, fontWeight: 700
                            }}>
                                {domainConf.icon} {domainConf.displayName}
                            </div>
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                                {[
                                    { label: "Store Name", value: name },
                                    { label: "Slug", value: slug },
                                    { label: "Phone", value: phone || "—" },
                                    { label: "Currency", value: currency },
                                    { label: "GSTIN", value: gstin || "—" },
                                    { label: "Address", value: address || "—" },
                                ].map(({ label, value }) => (
                                    <div key={label}>
                                        <p style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 2 }}>{label}</p>
                                        <p style={{ fontWeight: 600, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{value}</p>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Domain lock warning */}
                        <div style={{
                            display: "flex", gap: 10, padding: "12px 16px",
                            borderRadius: 8, background: "rgba(239,68,68,0.06)",
                            border: "1px solid rgba(239,68,68,0.15)", marginBottom: 20, fontSize: 13, color: "var(--text-secondary)"
                        }}>
                            <Lock size={16} style={{ flexShrink: 0, color: "#f59e0b", marginTop: 1 }} />
                            <span>Your business type (<strong style={{ color: domainConf.color }}>{domainConf.displayName}</strong>) is permanent. Features, POS layout, and workflows will be permanently set for this store.</span>
                        </div>

                        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                            <button type="button" className="btn-secondary" onClick={() => setStep("store")} style={{ padding: "14px 24px" }}>
                                ← Edit Details
                            </button>
                            <button type="submit" className="btn-primary" disabled={loading} style={{ padding: "14px 24px", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                                {loading ? <Loader2 size={18} className="animate-spin" /> : <><CheckCircle size={18} /> Create Store & Launch</>}
                            </button>
                        </form>
                    </div>
                )}
            </div>
        </div>
    );
}
