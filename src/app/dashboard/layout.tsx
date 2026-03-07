"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { auth, db } from "@/lib/firebase/config";
import { collection, query, where, getDocs } from "firebase/firestore";
import { signOut } from "firebase/auth";
import { useAuth } from "@/components/AuthProvider";
import type { Store } from "@/lib/types";
import {
    LayoutDashboard,
    Package,
    MonitorSmartphone,
    ChefHat,
    FileText,
    LogOut,
    Menu,
    X,
    Settings,
    Users,
} from "lucide-react";

const navItems = [
    { href: "/dashboard", icon: LayoutDashboard, label: "Overview" },
    { href: "/dashboard/inventory", icon: Package, label: "Inventory" },
    { href: "/dashboard/pos", icon: MonitorSmartphone, label: "POS" },
    { href: "/dashboard/kot", icon: ChefHat, label: "Kitchen" },
    { href: "/dashboard/invoices", icon: FileText, label: "Invoices" },
    { href: "/dashboard/customers", icon: Users, label: "Customers" },
    { href: "/dashboard/settings", icon: Settings, label: "Settings" },
];

export default function DashboardLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const router = useRouter();
    const pathname = usePathname();
    const { user, loading } = useAuth();

    const [store, setStore] = useState<Store | null>(null);
    const [sidebarOpen, setSidebarOpen] = useState(false);

    useEffect(() => {
        async function loadStore() {
            if (loading) return;

            if (!user) {
                router.push("/login");
                return;
            }

            try {
                const q = query(
                    collection(db, "stores"),
                    where("owner_id", "==", user.uid)
                );
                const snapshot = await getDocs(q);

                if (snapshot.empty) {
                    router.push("/onboarding");
                    return;
                }

                const storeDoc = snapshot.docs[0];
                setStore({ id: storeDoc.id, ...storeDoc.data() } as Store);
            } catch (err: unknown) {
                console.error("Failed to load store", err);
            }
        }
        loadStore();
    }, [user, loading, router]);

    async function handleLogout() {
        await signOut(auth);
        router.push("/login");
    }

    if (loading || (!store && user)) {
        return (
            <div style={{ display: "flex", height: "100vh", alignItems: "center", justifyContent: "center" }}>
                <div className="animate-pulse-glow" style={{ padding: "16px 32px", borderRadius: 12 }}>
                    Loading dashboard...
                </div>
            </div>
        );
    }

    return (
        <div>
            {/* Main content background grid */}
            <div
                style={{
                    position: "fixed",
                    inset: 0,
                    backgroundImage: "linear-gradient(rgba(255, 255, 255, 0.02) 1px, transparent 1px), linear-gradient(90deg, rgba(255, 255, 255, 0.02) 1px, transparent 1px)",
                    backgroundSize: "64px 64px",
                    pointerEvents: "none",
                    zIndex: -1,
                }}
            />

            {/* Main content */}
            <main className="main-content">{children}</main>

            {/* Global Bottom Navigation */}
            <nav className="mobile-bottom-nav">
                {navItems.map((item) => {
                    const isActive = pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(item.href));
                    return (
                        <Link
                            key={item.href}
                            href={item.href}
                            className={`mobile-bottom-nav-item ${isActive ? "active" : ""}`}
                            onClick={() => setSidebarOpen(false)}
                        >
                            <item.icon size={20} />
                            <span>{item.label}</span>
                        </Link>
                    );
                })}
            </nav>
        </div>
    );
}
