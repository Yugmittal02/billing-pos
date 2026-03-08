"use client";

import { Suspense } from "react";
import { useTenant } from "@/components/TenantProvider";
import { useEffect, useState } from "react";
import { auth, db } from "@/lib/firebase/config";
import { collection, query, where, getDocs } from "firebase/firestore";
import type { Store } from "@/lib/types";
import { Loader2 } from "lucide-react";

// Lazy-ish domain-specific POS imports (all bundled, conditionally rendered)
import BookstorePOS from "./components/BookstorePOS";
import PharmacyPOS from "./components/PharmacyPOS";
import ServicePOS from "./components/ServicePOS";

// The existing full-featured POS for retail/cafe/grocery/electronics
import StandardPOS from "./components/StandardPOS";

export default function POSPage() {
    const { currentStore, domainConfig } = useTenant();
    const [store, setStore] = useState<Store | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        async function load() {
            if (currentStore) {
                setStore(currentStore);
                setLoading(false);
                return;
            }
            const user = auth.currentUser;
            if (!user) { setLoading(false); return; }
            try {
                const q = query(collection(db, "stores"), where("owner_id", "==", user.uid));
                const snap = await getDocs(q);
                if (!snap.empty) {
                    setStore({ id: snap.docs[0].id, ...snap.docs[0].data() } as Store);
                }
            } catch { /* silent */ }
            setLoading(false);
        }
        load();
    }, [currentStore]);

    if (loading || !store) {
        return (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "60vh" }}>
                <Loader2 size={28} className="animate-spin" style={{ color: "var(--accent-primary)" }} />
            </div>
        );
    }

    const domain = store.store_type || "retail";

    // Domain-Adaptive UI Engine
    switch (domain) {
        case "bookstore":
            return <BookstorePOS store={store} />;
        case "pharmacy":
            return <PharmacyPOS store={store} />;
        case "service":
            return <ServicePOS store={store} />;
        case "cafe":
        case "retail":
        case "grocery":
        case "electronics":
        default:
            return <StandardPOS store={store} domain={domain} />;
    }
}
