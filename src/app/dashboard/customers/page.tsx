"use client";

import { useEffect, useState } from "react";
import { auth, db } from "@/lib/firebase/config";
import { collection, query, where, getDocs } from "firebase/firestore";
import { formatCurrency } from "@/lib/utils";
import { Users, Search, Phone, Calendar, IndianRupee, ShoppingBag, ChevronDown, ChevronUp, X } from "lucide-react";

interface Customer {
    id: string;
    name: string;
    phone: string;
    total_spent: number;
    total_orders: number;
    last_visit: string;
}

export default function CustomersPage() {
    const [customers, setCustomers] = useState<Customer[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState("");
    const [sortBy, setSortBy] = useState<"name" | "total_spent" | "total_orders" | "last_visit">("total_spent");
    const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
    const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
    const [customerOrders, setCustomerOrders] = useState<any[]>([]);

    useEffect(() => {
        async function load() {
            const user = auth.currentUser;
            if (!user) return;
            try {
                const storeQ = query(collection(db, "stores"), where("owner_id", "==", user.uid));
                const storeSnap = await getDocs(storeQ);
                if (storeSnap.empty) return;
                const storeId = storeSnap.docs[0].id;

                const custQ = query(collection(db, "customers"), where("store_id", "==", storeId));
                const custSnap = await getDocs(custQ);
                const custs = custSnap.docs.map(d => ({ id: d.id, ...d.data() })) as Customer[];
                setCustomers(custs);
            } catch (err) {
                console.error("Failed to load customers", err);
            } finally {
                setLoading(false);
            }
        }
        load();
    }, []);

    async function loadCustomerOrders(customer: Customer) {
        setSelectedCustomer(customer);
        try {
            const user = auth.currentUser;
            if (!user) return;
            const storeQ = query(collection(db, "stores"), where("owner_id", "==", user.uid));
            const storeSnap = await getDocs(storeQ);
            if (storeSnap.empty) return;
            const storeId = storeSnap.docs[0].id;

            const ordersQ = query(collection(db, "orders"), where("store_id", "==", storeId));
            const ordersSnap = await getDocs(ordersQ);
            const orders = ordersSnap.docs.map(d => ({ id: d.id, ...d.data() } as any))
                .filter((o: any) => o.customer_phone === customer.phone)
                .sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
            setCustomerOrders(orders);
        } catch (err) {
            console.error("Failed to load orders", err);
        }
    }

    const filtered = customers.filter(c =>
        c.name?.toLowerCase().includes(search.toLowerCase()) || c.phone?.includes(search)
    ).sort((a, b) => {
        const aVal = a[sortBy] ?? 0;
        const bVal = b[sortBy] ?? 0;
        if (typeof aVal === "string") return sortDir === "asc" ? aVal.localeCompare(bVal as string) : (bVal as string).localeCompare(aVal);
        return sortDir === "asc" ? (aVal as number) - (bVal as number) : (bVal as number) - (aVal as number);
    });

    function toggleSort(field: typeof sortBy) {
        if (sortBy === field) setSortDir(d => d === "asc" ? "desc" : "asc");
        else { setSortBy(field); setSortDir("desc"); }
    }

    const SortIcon = ({ field }: { field: typeof sortBy }) => (
        sortBy === field ? (sortDir === "desc" ? <ChevronDown size={14} /> : <ChevronUp size={14} />) : null
    );

    // Stats
    const totalCustomers = customers.length;
    const totalRevenue = customers.reduce((s, c) => s + (c.total_spent || 0), 0);
    const avgSpend = totalCustomers > 0 ? totalRevenue / totalCustomers : 0;

    if (loading) {
        return (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "60vh" }}>
                <div className="animate-pulse-glow" style={{ padding: "16px 32px", borderRadius: 12 }}>Loading customers...</div>
            </div>
        );
    }

    return (
        <div className="animate-fade-in">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Customer CRM</h1>
                    <p style={{ color: "var(--text-muted)", fontSize: 14 }}>Track and manage your customers</p>
                </div>
            </div>

            {/* Stats Cards */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 16, marginBottom: 24 }}>
                <div className="glass-card" style={{ padding: 20 }}>
                    <p style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 500 }}>TOTAL CUSTOMERS</p>
                    <p style={{ fontSize: 28, fontWeight: 800 }}>{totalCustomers}</p>
                </div>
                <div className="glass-card" style={{ padding: 20 }}>
                    <p style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 500 }}>TOTAL REVENUE FROM CRM</p>
                    <p style={{ fontSize: 28, fontWeight: 800, color: "#22c55e" }}>{formatCurrency(totalRevenue)}</p>
                </div>
                <div className="glass-card" style={{ padding: 20 }}>
                    <p style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 500 }}>AVG SPEND / CUSTOMER</p>
                    <p style={{ fontSize: 28, fontWeight: 800, color: "var(--accent-primary)" }}>{formatCurrency(avgSpend)}</p>
                </div>
            </div>

            {/* Search */}
            <div style={{ position: "relative", marginBottom: 20 }}>
                <Search size={16} style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "#64748b" }} />
                <input className="input-field" placeholder="Search by name or phone..." value={search} onChange={(e) => setSearch(e.target.value)} style={{ paddingLeft: 40 }} />
            </div>

            {/* Customer Table */}
            <div className="glass-card" style={{ overflow: "hidden" }}>
                {filtered.length === 0 ? (
                    <div style={{ textAlign: "center", padding: 40, color: "var(--text-muted)" }}>
                        <Users size={48} style={{ opacity: 0.3, marginBottom: 12 }} />
                        <p>No customers found. Customers are added when you enter phone numbers at POS checkout.</p>
                    </div>
                ) : (
                    <div style={{ overflowX: "auto" }}>
                        <table className="data-table" style={{ width: "100%" }}>
                            <thead>
                                <tr>
                                    <th onClick={() => toggleSort("name")} style={{ cursor: "pointer" }}>
                                        <span style={{ display: "flex", alignItems: "center", gap: 4 }}>Name <SortIcon field="name" /></span>
                                    </th>
                                    <th>Phone</th>
                                    <th onClick={() => toggleSort("total_spent")} style={{ cursor: "pointer" }}>
                                        <span style={{ display: "flex", alignItems: "center", gap: 4 }}>Total Spent <SortIcon field="total_spent" /></span>
                                    </th>
                                    <th onClick={() => toggleSort("total_orders")} style={{ cursor: "pointer" }}>
                                        <span style={{ display: "flex", alignItems: "center", gap: 4 }}>Orders <SortIcon field="total_orders" /></span>
                                    </th>
                                    <th onClick={() => toggleSort("last_visit")} style={{ cursor: "pointer" }}>
                                        <span style={{ display: "flex", alignItems: "center", gap: 4 }}>Last Visit <SortIcon field="last_visit" /></span>
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {filtered.map((customer) => (
                                    <tr key={customer.id} onClick={() => loadCustomerOrders(customer)} style={{ cursor: "pointer" }}>
                                        <td style={{ fontWeight: 600 }}>{customer.name || "—"}</td>
                                        <td><span style={{ display: "flex", alignItems: "center", gap: 4 }}><Phone size={12} /> {customer.phone}</span></td>
                                        <td style={{ color: "#22c55e", fontWeight: 600 }}>{formatCurrency(customer.total_spent || 0)}</td>
                                        <td><span style={{ display: "flex", alignItems: "center", gap: 4 }}><ShoppingBag size={12} /> {customer.total_orders || 0}</span></td>
                                        <td style={{ color: "var(--text-muted)", fontSize: 13 }}>
                                            {customer.last_visit ? new Date(customer.last_visit).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "—"}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Customer Detail Modal */}
            {selectedCustomer && (
                <div className="modal-overlay" onClick={() => setSelectedCustomer(null)}>
                    <div className="glass-card modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 520, maxHeight: "80vh", overflow: "auto" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
                            <h2 style={{ fontSize: 18, fontWeight: 700 }}>👤 {selectedCustomer.name}</h2>
                            <button onClick={() => setSelectedCustomer(null)} style={{ background: "transparent", border: "none", color: "var(--text-muted)", cursor: "pointer" }}><X size={20} /></button>
                        </div>

                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 20 }}>
                            <div style={{ padding: 12, borderRadius: "var(--radius-md)", background: "var(--bg-secondary)", borderLeft: "3px solid var(--accent-primary)" }}>
                                <p style={{ fontSize: 11, color: "var(--text-muted)" }}>Total Spent</p>
                                <p style={{ fontWeight: 700, fontSize: 18, color: "#22c55e" }}>{formatCurrency(selectedCustomer.total_spent || 0)}</p>
                            </div>
                            <div style={{ padding: 12, borderRadius: "var(--radius-md)", background: "var(--bg-secondary)", borderLeft: "3px solid #f59e0b" }}>
                                <p style={{ fontSize: 11, color: "var(--text-muted)" }}>Total Orders</p>
                                <p style={{ fontWeight: 700, fontSize: 18 }}>{selectedCustomer.total_orders || 0}</p>
                            </div>
                        </div>

                        <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 12, color: "var(--text-muted)" }}>Order History</h3>
                        {customerOrders.length === 0 ? (
                            <p style={{ textAlign: "center", color: "var(--text-muted)", padding: 20 }}>No orders found</p>
                        ) : (
                            customerOrders.map((o: any) => (
                                <div key={o.id} style={{ padding: "10px 0", borderBottom: "1px solid var(--border-glass)" }}>
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                        <div>
                                            <p style={{ fontWeight: 600, fontSize: 14 }}>#{o.order_number}</p>
                                            <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
                                                {new Date(o.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })} · {o.payment_method?.toUpperCase()}
                                            </p>
                                        </div>
                                        <p style={{ fontWeight: 700, color: "var(--accent-primary)" }}>{formatCurrency(o.grand_total)}</p>
                                    </div>
                                    {o.items?.map((it: any, idx: number) => (
                                        <p key={idx} style={{ fontSize: 12, color: "var(--text-muted)", marginLeft: 8, marginTop: 2 }}>• {it.product_name} × {it.quantity}</p>
                                    ))}
                                </div>
                            ))
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
