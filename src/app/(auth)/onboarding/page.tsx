"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { auth, db } from "@/lib/firebase/config";
import { collection, addDoc, query, where, getDocs } from "firebase/firestore";
import { slugify } from "@/lib/utils";
import { Store, MapPin, FileText, Hash, Phone, Loader2 } from "lucide-react";
import { toast } from "sonner";

export default function OnboardingPage() {
    const router = useRouter();

    const [name, setName] = useState("");
    const [slug, setSlug] = useState("");
    const [gstin, setGstin] = useState("");
    const [address, setAddress] = useState("");
    const [phone, setPhone] = useState("");
    const [loading, setLoading] = useState(false);

    function handleNameChange(val: string) {
        setName(val);
        setSlug(slugify(val));
    }

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        setLoading(true);

        const user = auth.currentUser;

        if (!user) {
            toast.error("You must be logged in.");
            setLoading(false);
            return;
        }

        try {
            // Check if slug is taken
            const q = query(collection(db, "stores"), where("slug", "==", slug));
            const snapshot = await getDocs(q);

            if (!snapshot.empty) {
                toast.error("That slug is already taken. Try a different store name.");
                setLoading(false);
                return;
            }

            await addDoc(collection(db, "stores"), {
                owner_id: user.uid,
                name,
                slug,
                gstin,
                address,
                phone,
                created_at: new Date().toISOString()
            });

            toast.success("Store created! Welcome to your dashboard.");
            router.push("/dashboard");
        } catch (err: unknown) {
            if (err instanceof Error) {
                toast.error(err.message);
            }
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="auth-container">
            <div
                className="glass-card animate-fade-in"
                style={{ width: "100%", maxWidth: 520, padding: 40 }}
            >
                <div style={{ textAlign: "center", marginBottom: 8 }}>
                    <div
                        style={{
                            width: 56,
                            height: 56,
                            borderRadius: 16,
                            background: "linear-gradient(135deg, #6366f1, #818cf8)",
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            marginBottom: 16,
                        }}
                    >
                        <Store size={28} color="white" />
                    </div>
                </div>
                <h1 className="auth-title">Set Up Your Store</h1>
                <p className="auth-subtitle">
                    Tell us about your business to get started
                </p>

                <form className="auth-form" onSubmit={handleSubmit}>
                    <div>
                        <label className="input-label" htmlFor="storeName">
                            Store Name *
                        </label>
                        <div style={{ position: "relative" }}>
                            <Store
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
                                id="storeName"
                                type="text"
                                className="input-field"
                                placeholder="e.g. Wow Cafe"
                                value={name}
                                onChange={(e) => handleNameChange(e.target.value)}
                                required
                                style={{ paddingLeft: 40 }}
                            />
                        </div>
                    </div>

                    <div>
                        <label className="input-label" htmlFor="slug">
                            Store Slug (URL)
                        </label>
                        <div style={{ position: "relative" }}>
                            <Hash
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
                                id="slug"
                                type="text"
                                className="input-field"
                                placeholder="wow-cafe"
                                value={slug}
                                onChange={(e) => setSlug(e.target.value)}
                                required
                                style={{ paddingLeft: 40 }}
                            />
                        </div>
                        <p
                            style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}
                        >
                            Your QR menu will be at: /menu/{slug || "your-store"}/table-1
                        </p>
                    </div>

                    <div>
                        <label className="input-label" htmlFor="gstin">
                            GSTIN
                        </label>
                        <div style={{ position: "relative" }}>
                            <FileText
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
                        <label className="input-label" htmlFor="phone">
                            Phone Number
                        </label>
                        <div style={{ position: "relative" }}>
                            <Phone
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
                                id="phone"
                                type="tel"
                                className="input-field"
                                placeholder="+91 98765 43210"
                                value={phone}
                                onChange={(e) => setPhone(e.target.value)}
                                style={{ paddingLeft: 40 }}
                            />
                        </div>
                    </div>

                    <div>
                        <label className="input-label" htmlFor="address">
                            Address
                        </label>
                        <div style={{ position: "relative" }}>
                            <MapPin
                                size={16}
                                style={{
                                    position: "absolute",
                                    left: 14,
                                    top: 14,
                                    color: "#64748b",
                                }}
                            />
                            <textarea
                                id="address"
                                className="input-field"
                                placeholder="Shop No 5, Main Market, City"
                                value={address}
                                onChange={(e) => setAddress(e.target.value)}
                                rows={3}
                                style={{ paddingLeft: 40, resize: "none" }}
                            />
                        </div>
                    </div>

                    <button
                        type="submit"
                        className="btn-primary"
                        disabled={loading}
                        style={{ width: "100%", padding: "14px 24px" }}
                    >
                        {loading ? (
                            <Loader2 size={18} className="animate-spin" />
                        ) : (
                            "Create Store & Continue"
                        )}
                    </button>
                </form>
            </div>
        </div>
    );
}
