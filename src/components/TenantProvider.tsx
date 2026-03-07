"use client";

import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { auth, db } from "@/lib/firebase/config";
import { doc, getDoc, collection, query, where, getDocs } from "firebase/firestore";
import type { AppUser, Tenant, Store, BusinessDomain } from "@/lib/types";
import { getDomainConfig, DomainConfig } from "@/lib/domainConfig";

interface TenantContextType {
    appUser: AppUser | null;
    currentTenant: Tenant | null;
    currentStore: Store | null;
    domainConfig: DomainConfig | null;
    role: string | null;
    loading: boolean;
    setStore: (storeId: string) => Promise<void>;
}

const TenantContext = createContext<TenantContextType>({
    appUser: null,
    currentTenant: null,
    currentStore: null,
    domainConfig: null,
    role: null,
    loading: true,
    setStore: async () => { },
});

export function TenantProvider({ children }: { children: ReactNode }) {
    const [appUser, setAppUser] = useState<AppUser | null>(null);
    const [currentTenant, setCurrentTenant] = useState<Tenant | null>(null);
    const [currentStore, setCurrentStore] = useState<Store | null>(null);
    const [domainConfig, setDomainConfig] = useState<DomainConfig | null>(null);
    const [role, setRole] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const unsubscribe = auth.onAuthStateChanged(async (user) => {
            if (!user) {
                setAppUser(null);
                setCurrentTenant(null);
                setCurrentStore(null);
                setDomainConfig(null);
                setRole(null);
                setLoading(false);
                return;
            }

            try {
                // 1. Fetch AppUser Roles
                const userDoc = await getDoc(doc(db, "users", user.uid));
                let userData = null;

                if (userDoc.exists()) {
                    userData = { uid: user.uid, ...userDoc.data() } as AppUser;
                } else {
                    // Fallback for legacy users: Create an implicit AppUser object
                    userData = {
                        uid: user.uid,
                        email: user.email || "",
                        name: user.displayName || "User",
                        tenant_roles: {},
                        store_roles: {},
                        created_at: new Date().toISOString()
                    };
                }
                setAppUser(userData);

                // 2. Fetch Tenant & Store
                // For this phase, we look up the store first to maintain backwards compatibility 
                // while we migrate to the new multi-tenant structure
                const storeQ = query(collection(db, "stores"), where("owner_id", "==", user.uid));
                const storeSnap = await getDocs(storeQ);

                if (!storeSnap.empty) {
                    const storeData = { id: storeSnap.docs[0].id, ...storeSnap.docs[0].data() } as Store;
                    setCurrentStore(storeData);

                    // Determine domain (fallback to retail if not specified)
                    const domain: BusinessDomain = storeData.store_type || "retail";
                    setDomainConfig(getDomainConfig(domain));

                    // Legacy role fallback
                    setRole("owner");

                    // Try fetching tenant if it exists
                    if (storeData.tenant_id) {
                        const tenantDoc = await getDoc(doc(db, "tenants", storeData.tenant_id));
                        if (tenantDoc.exists()) {
                            setCurrentTenant({ id: tenantDoc.id, ...tenantDoc.data() } as Tenant);
                            // Override domain with Tenant domain if no store override
                            if (!storeData.store_type) {
                                setDomainConfig(getDomainConfig(tenantDoc.data().domain_type as BusinessDomain));
                            }
                        }
                    } else {
                        // Implicit Tenant for legacy stores
                        setCurrentTenant({
                            id: `implicit-${storeData.id}`,
                            name: storeData.name,
                            domain_type: domain,
                            owner_uid: user.uid,
                            subscription_tier: "free",
                            created_at: storeData.created_at
                        });
                    }
                }
            } catch (error) {
                console.error("Error fetching tenant context:", error);
            } finally {
                setLoading(false);
            }
        });

        return () => unsubscribe();
    }, []);

    const handleSetStore = async (storeId: string) => {
        setLoading(true);
        try {
            const storeDoc = await getDoc(doc(db, "stores", storeId));
            if (storeDoc.exists()) {
                const storeData = { id: storeDoc.id, ...storeDoc.data() } as Store;
                setCurrentStore(storeData);
                const domain: BusinessDomain = storeData.store_type || currentTenant?.domain_type || "retail";
                setDomainConfig(getDomainConfig(domain));
                // Update role logic here later
            }
        } catch (error) {
            console.error("Failed to switch store:", error);
        } finally {
            setLoading(false);
        }
    };

    return (
        <TenantContext.Provider value={{ appUser, currentTenant, currentStore, domainConfig, role, loading, setStore: handleSetStore }}>
            {children}
        </TenantContext.Provider>
    );
}

export const useTenant = () => useContext(TenantContext);
