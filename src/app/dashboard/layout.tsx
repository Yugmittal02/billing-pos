"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { auth, db } from "@/lib/firebase/config";
import { collection, query, where, getDocs } from "firebase/firestore";
import { signOut } from "firebase/auth";
import { useAuth } from "@/components/AuthProvider";
import { useTenant } from "@/components/TenantProvider";
import type { Store } from "@/lib/types";
import { DOMAIN_MODULES } from "@/lib/domainConfig";
import {
    LayoutDashboard,
    Package,
    MonitorSmartphone,
    ChefHat,
    FileText,
    LogOut,
    Settings,
    Users,
    TableProperties,
    Upload,
    UserPlus,
    Calendar,
    Menu,
    X,
} from "lucide-react";

interface NavItem {
    href: string;
    icon: React.ElementType;
    label: string;
    domainFeature?: string;
}

const ALL_NAV_ITEMS: NavItem[] = [
    { href: "/dashboard", icon: LayoutDashboard, label: "Overview" },
    { href: "/dashboard/pos", icon: MonitorSmartphone, label: "POS" },
    { href: "/dashboard/inventory", icon: Package, label: "Inventory" },
    { href: "/dashboard/inventory/import", icon: Upload, label: "Import", domainFeature: "bulk_import" },
    { href: "/dashboard/tables", icon: TableProperties, label: "Tables", domainFeature: "table_management" },
    { href: "/dashboard/kot", icon: ChefHat, label: "Kitchen", domainFeature: "kds" },
    { href: "/dashboard/appointments", icon: Calendar, label: "Appts", domainFeature: "appointment_booking" },
    { href: "/dashboard/invoices", icon: FileText, label: "Invoices" },
    { href: "/dashboard/customers", icon: Users, label: "Customers" },
    { href: "/dashboard/staff", icon: UserPlus, label: "Staff" },
    { href: "/dashboard/settings", icon: Settings, label: "Settings" },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
    const router = useRouter();
    const pathname = usePathname();
    const { user, loading: authLoading } = useAuth();
    const { currentStore, domainConfig, loading: tenantLoading } = useTenant();

    const [store, setStore] = useState<Store | null>(null);
    const [moreOpen, setMoreOpen] = useState(false);

    useEffect(() => {
        async function loadStore() {
            if (authLoading) return;
            if (!user) { router.push("/login"); return; }

            try {
                const q = query(collection(db, "stores"), where("owner_id", "==", user.uid));
                const snapshot = await getDocs(q);
                if (snapshot.empty) { router.push("/onboarding"); return; }
                const storeDoc = snapshot.docs[0];
                setStore({ id: storeDoc.id, ...storeDoc.data() } as Store);
            } catch (err) {
                console.error("Failed to load store", err);
            }
        }
        loadStore();
    }, [user, authLoading, router]);

    async function handleLogout() {
        await signOut(auth);
        router.push("/login");
    }

    // Filter nav items based on domain features
    const visibleNav = ALL_NAV_ITEMS.filter((item) => {
        if (item.domainFeature) {
            return domainConfig?.features.includes(item.domainFeature as any) ?? false;
        }
        return true;
    });

    const activeStore = store || currentStore;
    const domain = activeStore?.store_type || "retail";
    const domainConf = DOMAIN_MODULES[domain];

    // Bottom tabs: show first 4 + "More" for the rest
    const mainTabs = visibleNav.slice(0, 4);
    const moreTabs = visibleNav.slice(4);

    if (authLoading || tenantLoading) {
        return (
            <div style={{ display: "flex", height: "100vh", alignItems: "center", justifyContent: "center" }}>
                <div className="animate-pulse-glow" style={{ padding: "16px 32px", borderRadius: 12 }}>
                    Loading UniversalPOS...
                </div>
            </div>
        );
    }

    return (
        <div>
            {/* Background grid */}
            <div style={{
                position: "fixed", inset: 0,
                backgroundImage: "linear-gradient(rgba(255, 255, 255, 0.015) 1px, transparent 1px), linear-gradient(90deg, rgba(255, 255, 255, 0.015) 1px, transparent 1px)",
                backgroundSize: "64px 64px",
                pointerEvents: "none", zIndex: -1,
            }} />

            {/* Main content — full width, no sidebar */}
            <main style={{ padding: "16px 20px 100px", maxWidth: 1400, margin: "0 auto" }}>
                {children}
            </main>

            {/* Bottom Tab Bar — always visible */}
            <nav style={{
                position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 45,
                background: "rgba(15, 15, 20, 0.95)",
                backdropFilter: "blur(20px)", WebkitBackdropFilter: "blur(20px)",
                borderTop: "1px solid var(--border-glass-highlight)",
                padding: "6px 0 env(safe-area-inset-bottom, 6px)",
                boxShadow: "0 -4px 20px rgba(0, 0, 0, 0.3)",
                display: "grid",
                gridTemplateColumns: `repeat(${mainTabs.length + (moreTabs.length > 0 ? 1 : 0)}, 1fr)`,
            }}>
                {mainTabs.map((item) => {
                    const isActive = pathname === item.href ||
                        (item.href !== "/dashboard" && pathname.startsWith(item.href));
                    return (
                        <Link
                            key={item.href}
                            href={item.href}
                            style={{
                                display: "flex", flexDirection: "column", alignItems: "center",
                                gap: 2, textDecoration: "none", padding: "6px 0",
                                color: isActive ? (domainConf?.color || "var(--accent-primary)") : "var(--text-muted)",
                                fontSize: 10, fontWeight: isActive ? 700 : 500,
                                position: "relative", transition: "all 0.15s",
                            }}
                        >
                            {isActive && (
                                <span style={{
                                    position: "absolute", top: -2, left: "50%", transform: "translateX(-50%)",
                                    width: 20, height: 3, borderRadius: "0 0 4px 4px",
                                    background: domainConf?.color || "var(--accent-primary)",
                                }} />
                            )}
                            <item.icon size={20} />
                            <span>{item.label}</span>
                        </Link>
                    );
                })}

                {/* More button */}
                {moreTabs.length > 0 && (
                    <button
                        onClick={() => setMoreOpen(!moreOpen)}
                        style={{
                            display: "flex", flexDirection: "column", alignItems: "center",
                            gap: 2, background: "transparent", border: "none", cursor: "pointer",
                            padding: "6px 0",
                            color: moreOpen ? (domainConf?.color || "var(--accent-primary)") : "var(--text-muted)",
                            fontSize: 10, fontWeight: 500,
                        }}
                    >
                        {moreOpen ? <X size={20} /> : <Menu size={20} />}
                        <span>More</span>
                    </button>
                )}
            </nav>

            {/* More menu overlay */}
            {moreOpen && (
                <>
                    <div
                        style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 44 }}
                        onClick={() => setMoreOpen(false)}
                    />
                    <div style={{
                        position: "fixed", bottom: 70, left: 12, right: 12, zIndex: 46,
                        background: "var(--bg-card)",
                        border: "1px solid var(--border-glass)",
                        borderRadius: 16, padding: 12,
                        boxShadow: "0 -8px 30px rgba(0,0,0,0.3)",
                        animation: "slideUp 0.2s ease-out",
                    }}>
                        {/* Store badge at top */}
                        {domainConf && (
                            <div style={{
                                display: "flex", alignItems: "center", gap: 8, padding: "10px 12px",
                                marginBottom: 8, borderRadius: 10,
                                background: `${domainConf.color}10`, border: `1px solid ${domainConf.color}20`,
                            }}>
                                <span style={{ fontSize: 18 }}>{domainConf.icon}</span>
                                <div>
                                    <p style={{ fontWeight: 700, fontSize: 13, color: domainConf.color }}>
                                        {activeStore?.name || domainConf.displayName}
                                    </p>
                                    <p style={{ fontSize: 10, color: "var(--text-muted)" }}>{domainConf.displayName}</p>
                                </div>
                            </div>
                        )}

                        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 4 }}>
                            {moreTabs.map((item) => {
                                const isActive = pathname === item.href ||
                                    (item.href !== "/dashboard" && pathname.startsWith(item.href));
                                return (
                                    <Link
                                        key={item.href}
                                        href={item.href}
                                        onClick={() => setMoreOpen(false)}
                                        style={{
                                            display: "flex", flexDirection: "column", alignItems: "center",
                                            gap: 4, textDecoration: "none", padding: "12px 4px",
                                            borderRadius: 10,
                                            color: isActive ? (domainConf?.color || "var(--accent-primary)") : "var(--text-secondary)",
                                            background: isActive ? `${domainConf?.color || "var(--accent-primary)"}15` : "transparent",
                                            fontSize: 11, fontWeight: isActive ? 700 : 500,
                                            transition: "all 0.15s",
                                        }}
                                    >
                                        <item.icon size={20} />
                                        <span>{item.label}</span>
                                    </Link>
                                );
                            })}
                        </div>

                        {/* Logout */}
                        <button
                            onClick={() => { setMoreOpen(false); handleLogout(); }}
                            style={{
                                display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
                                width: "100%", padding: "10px", marginTop: 8,
                                borderRadius: 10, border: "1px solid rgba(239,68,68,0.2)",
                                background: "rgba(239,68,68,0.05)", color: "#ef4444",
                                cursor: "pointer", fontSize: 13, fontWeight: 600,
                            }}
                        >
                            <LogOut size={16} /> Sign Out
                        </button>
                    </div>
                </>
            )}
        </div>
    );
}
