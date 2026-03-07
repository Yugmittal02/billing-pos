"use client";

import { useEffect, useState } from "react";
import { auth, db } from "@/lib/firebase/config";
import { collection, query, where, getDocs } from "firebase/firestore";
import { formatCurrency } from "@/lib/utils";
import {
    DollarSign,
    ShoppingCart,
    Package,
    AlertTriangle,
    TrendingUp,
    Flame,
    Crown,
    X,
    ChevronRight,
    MonitorSmartphone,
    PackagePlus,
    Users,
    FileText,
    CalendarClock,
} from "lucide-react";
import Link from "next/link";
import { useTenant } from "@/components/TenantProvider";
import {
    AreaChart,
    Area,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
    BarChart,
    Bar
} from "recharts";

interface KPIData {
    todayRevenue: number;
    todayOrders: number;
    totalProducts: number;
    lowStockCount: number;
    expiringCount: number;
}

export default function DashboardOverview() {
    const { domainConfig } = useTenant();
    const showExpiry = domainConfig?.features.includes("expiry_tracking");

    const [kpi, setKpi] = useState<KPIData>({ todayRevenue: 0, todayOrders: 0, totalProducts: 0, lowStockCount: 0, expiringCount: 0 });
    const [chartData, setChartData] = useState<{ date: string; revenue: number; orders: number }[]>([]);
    const [recentOrders, setRecentOrders] = useState<{ id: string; order_number: number; grand_total: number; status: string; created_at: string; payment_method?: string; items?: any[] }[]>([]);
    const [topSellingItems, setTopSellingItems] = useState<{ name: string; qty: number; revenue: number }[]>([]);
    const [topRevenueItems, setTopRevenueItems] = useState<{ name: string; qty: number; revenue: number }[]>([]);
    const [loading, setLoading] = useState(true);

    // Detail modal state
    const [detailModal, setDetailModal] = useState<string | null>(null);
    const [todayOrdersList, setTodayOrdersList] = useState<any[]>([]);
    const [allProducts, setAllProducts] = useState<any[]>([]);
    const [lowStockProducts, setLowStockProducts] = useState<any[]>([]);
    const [expiringProducts, setExpiringProducts] = useState<any[]>([]);

    useEffect(() => {
        async function load() {
            const user = auth.currentUser;
            if (!user) return;

            try {
                const storeQ = query(collection(db, "stores"), where("owner_id", "==", user.uid));
                const storeSnap = await getDocs(storeQ);
                if (storeSnap.empty) return;
                const storeId = storeSnap.docs[0].id;

                const today = new Date();
                today.setHours(0, 0, 0, 0);
                const todayIso = today.toISOString();

                const ordersQ = query(collection(db, "orders"), where("store_id", "==", storeId));
                const allOrdersSnap = await getDocs(ordersQ);
                const allOrdersDesc = allOrdersSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as any));
                allOrdersDesc.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

                let todayOrdersCount = 0;
                let todayRevenue = 0;
                const todayOrders: any[] = [];

                allOrdersDesc.forEach((data: any) => {
                    if (data.created_at >= todayIso && data.status !== "cancelled") {
                        todayRevenue += Number(data.grand_total || 0);
                        todayOrdersCount++;
                        todayOrders.push(data);
                    }
                });

                setTodayOrdersList(todayOrders);

                // Chart data
                const sevenDaysAgo = new Date();
                sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
                sevenDaysAgo.setHours(0, 0, 0, 0);
                const sevenDaysIso = sevenDaysAgo.toISOString();

                const rawChartData = Array.from({ length: 7 }).map((_, i) => {
                    const d = new Date(); d.setDate(d.getDate() - (6 - i));
                    return { dateStr: d.toLocaleDateString("en-IN", { month: "short", day: "numeric" }), dateIsoPrefix: d.toISOString().split("T")[0], revenue: 0, orders: 0 };
                });

                allOrdersDesc.forEach((data: any) => {
                    if (data.created_at >= sevenDaysIso && data.status !== "cancelled") {
                        const orderDatePrefix = data.created_at.split("T")[0];
                        const targetDay = rawChartData.find(d => d.dateIsoPrefix === orderDatePrefix);
                        if (targetDay) { targetDay.revenue += Number(data.grand_total || 0); targetDay.orders += 1; }
                    }
                });

                setChartData(rawChartData.map(d => ({ date: d.dateStr, revenue: d.revenue, orders: d.orders })));

                // Products
                const productsQ = query(collection(db, "products"), where("store_id", "==", storeId));
                const productsSnap = await getDocs(productsQ);
                const totalProducts = productsSnap.size;
                const prodList: any[] = [];
                const lowStock: any[] = [];
                const expiring: any[] = [];
                let lowStockCount = 0;
                let expiringCount = 0;

                const todayDate = new Date();
                const thirtyDaysFromNow = new Date();
                thirtyDaysFromNow.setDate(thirtyDaysFromNow.getDate() + 30);

                productsSnap.forEach(doc => {
                    const p = { id: doc.id, ...doc.data() };
                    prodList.push(p);
                    if ((p as any).stock < 10) { lowStockCount++; lowStock.push(p); }

                    if ((p as any).expiry_date) {
                        const expDate = new Date((p as any).expiry_date);
                        if (expDate <= thirtyDaysFromNow) {
                            expiringCount++;
                            expiring.push(p);
                        }
                    }
                });

                expiring.sort((a, b) => new Date(a.expiry_date).getTime() - new Date(b.expiry_date).getTime());

                setAllProducts(prodList);
                setLowStockProducts(lowStock);
                setExpiringProducts(expiring);

                const recent = allOrdersDesc.slice(0, 5).map((data: any) => ({
                    id: data.id, order_number: data.order_number, grand_total: data.grand_total,
                    status: data.status, created_at: data.created_at, payment_method: data.payment_method, items: data.items,
                }));

                setKpi({ todayRevenue, todayOrders: todayOrdersCount, totalProducts, lowStockCount, expiringCount });
                setRecentOrders(recent);

                // Aggregate product-level sales
                const productMap = new Map<string, { name: string; qty: number; revenue: number }>();
                allOrdersDesc.forEach((order: any) => {
                    if (order.status === "cancelled" || !order.items) return;
                    order.items.forEach((item: any) => {
                        const key = item.product_name || item.product_id;
                        const existing = productMap.get(key);
                        if (existing) { existing.qty += item.quantity || 0; existing.revenue += item.total || 0; }
                        else { productMap.set(key, { name: item.product_name || key, qty: item.quantity || 0, revenue: item.total || 0 }); }
                    });
                });

                const allProds = Array.from(productMap.values());
                setTopSellingItems([...allProds].sort((a, b) => b.qty - a.qty).slice(0, 5));
                setTopRevenueItems([...allProds].sort((a, b) => b.revenue - a.revenue).slice(0, 5));
            } catch (error) {
                console.error("Error loading dashboard:", error);
            } finally {
                setLoading(false);
            }
        }
        load();
    }, []);

    const kpiCards = [
        { key: "revenue", label: "TODAY'S REVENUE", value: formatCurrency(kpi.todayRevenue), icon: DollarSign, color: "#22c55e" },
        { key: "orders", label: "TODAY'S ORDERS", value: String(kpi.todayOrders), icon: ShoppingCart, color: "#6366f1" },
        { key: "products", label: "TOTAL PRODUCTS", value: String(kpi.totalProducts), icon: Package, color: "#3b82f6" },
        { key: "lowstock", label: "LOW STOCK ITEMS", value: String(kpi.lowStockCount), icon: AlertTriangle, color: kpi.lowStockCount > 0 ? "#f59e0b" : "#22c55e" },
    ];

    if (showExpiry) {
        kpiCards.push({
            key: "expiring", label: "EXPIRING SOON", value: String(kpi.expiringCount), icon: CalendarClock, color: kpi.expiringCount > 0 ? "#ef4444" : "#22c55e"
        });
    }

    const statusBadge = (status: string) => {
        const map: Record<string, string> = { pending: "badge-warning", preparing: "badge-info", done: "badge-success", paid: "badge-success", cancelled: "badge-danger" };
        return map[status] || "badge-accent";
    };

    if (loading) {
        return (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "60vh" }}>
                <div className="animate-pulse-glow" style={{ padding: "16px 32px", borderRadius: 12 }}>Loading dashboard...</div>
            </div>
        );
    }

    return (
        <div className="animate-fade-in">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Dashboard</h1>
                    <p style={{ color: "var(--text-muted)", fontSize: 14 }}>Overview of your business today</p>
                </div>
                <div className="badge badge-accent"><TrendingUp size={14} style={{ marginRight: 4 }} /> Live</div>
            </div>

            {/* Quick Actions */}
            <div style={{ display: "flex", gap: 12, marginBottom: 24, overflowX: "auto", paddingBottom: 8, scrollbarWidth: "none" }}>
                <Link href="/dashboard/pos" className="btn-primary" style={{ display: "flex", alignItems: "center", gap: 8, whiteSpace: "nowrap" }}>
                    <MonitorSmartphone size={16} /> Open POS
                </Link>
                <Link href="/dashboard/inventory?action=add" className="btn-secondary" style={{ display: "flex", alignItems: "center", gap: 8, whiteSpace: "nowrap" }}>
                    <PackagePlus size={16} /> Add Product
                </Link>
                <Link href="/dashboard/customers" className="btn-secondary" style={{ display: "flex", alignItems: "center", gap: 8, whiteSpace: "nowrap" }}>
                    <Users size={16} /> Customers
                </Link>
                <Link href="/dashboard/invoices" className="btn-secondary" style={{ display: "flex", alignItems: "center", gap: 8, whiteSpace: "nowrap" }}>
                    <FileText size={16} /> View Invoices
                </Link>
            </div>

            {/* KPI Cards — Clickable */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16, marginBottom: 32 }}>
                {kpiCards.map((card, index) => (
                    <div
                        key={card.label}
                        className="glass-card kpi-card glass-card-hover"
                        onClick={() => setDetailModal(card.key)}
                        style={{ cursor: "pointer", animation: `slideInRight 0.4s ease-out forwards`, animationDelay: `${index * 0.1}s`, opacity: 0 }}
                    >
                        <div>
                            <p className="kpi-label">{card.label}</p>
                            <p className="kpi-value">{card.value}</p>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                            <card.icon size={22} style={{ color: card.color }} />
                            <ChevronRight size={14} style={{ color: "var(--text-muted)" }} />
                        </div>
                    </div>
                ))}
            </div>

            {/* Charts */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(400px, 1fr))", gap: 24, marginBottom: 32 }}>
                {/* Revenue Chart */}
                <div className="glass-card" style={{ padding: 24, animation: `slideInRight 0.6s ease-out forwards`, animationDelay: "0.1s", opacity: 0 }}>
                    <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 24, display: "flex", alignItems: "center", gap: 8 }}>
                        <TrendingUp size={18} style={{ color: "var(--success)" }} /> 7-Day Revenue Trend
                    </h3>
                    <div style={{ height: 300, width: "100%" }}>
                        <ResponsiveContainer width="100%" height="100%">
                            <AreaChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                                <defs><linearGradient id="colorRev" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="var(--success)" stopOpacity={0.3} /><stop offset="95%" stopColor="var(--success)" stopOpacity={0} /></linearGradient></defs>
                                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-glass-highlight)" vertical={false} />
                                <XAxis dataKey="date" stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} />
                                <YAxis stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(value: number) => `₹${value}`} />
                                <Tooltip contentStyle={{ background: "var(--bg-secondary)", borderRadius: 8, border: "1px solid var(--border-glass)" }} itemStyle={{ color: "var(--text-primary)" }} />
                                <Area type="monotone" dataKey="revenue" stroke="var(--success)" strokeWidth={3} fillOpacity={1} fill="url(#colorRev)" />
                            </AreaChart>
                        </ResponsiveContainer>
                    </div>
                </div>

                {/* Orders Chart */}
                <div className="glass-card" style={{ padding: 24, animation: `slideInRight 0.6s ease-out forwards`, animationDelay: "0.2s", opacity: 0 }}>
                    <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 24, display: "flex", alignItems: "center", gap: 8 }}>
                        <ShoppingCart size={18} style={{ color: "var(--accent-primary)" }} /> Daily Orders Volume
                    </h3>
                    <div style={{ height: 300, width: "100%" }}>
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                                <defs><linearGradient id="colorOrd" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="var(--accent-primary)" stopOpacity={0.8} /><stop offset="95%" stopColor="var(--accent-secondary)" stopOpacity={0.8} /></linearGradient></defs>
                                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-glass-highlight)" vertical={false} />
                                <XAxis dataKey="date" stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} />
                                <YAxis stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} />
                                <Tooltip cursor={{ fill: 'rgba(255,255,255,0.05)' }} contentStyle={{ background: "var(--bg-secondary)", borderRadius: 8, border: "1px solid var(--border-glass)" }} itemStyle={{ color: "var(--text-primary)" }} />
                                <Bar dataKey="orders" fill="url(#colorOrd)" radius={[4, 4, 0, 0]} barSize={32} />
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </div>
            </div>

            {/* Top Selling & Highest Revenue Items */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 24, marginBottom: 32 }}>
                <div className="glass-card" style={{ padding: 24, animation: `slideInRight 0.5s ease-out forwards`, animationDelay: "0.3s", opacity: 0 }}>
                    <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 20, display: "flex", alignItems: "center", gap: 8 }}>
                        <Flame size={18} style={{ color: "#ef4444" }} /> Top Selling Items
                    </h3>
                    {topSellingItems.length === 0 ? (
                        <p style={{ color: "var(--text-muted)", textAlign: "center", padding: 20 }}>No sales data yet</p>
                    ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                            {topSellingItems.map((item, i) => (
                                <div key={item.name} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", borderRadius: "var(--radius-md)", background: i === 0 ? "rgba(239,68,68,0.08)" : "transparent" }}>
                                    <span style={{ width: 28, height: 28, borderRadius: "50%", background: i === 0 ? "#ef4444" : i === 1 ? "#f97316" : "var(--border-glass)", color: i < 2 ? "white" : "var(--text-muted)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, flexShrink: 0 }}>{i + 1}</span>
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                        <p style={{ fontWeight: 600, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.name}</p>
                                        <p style={{ fontSize: 12, color: "var(--text-muted)" }}>{item.qty} sold · {formatCurrency(item.revenue)}</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <div className="glass-card" style={{ padding: 24, animation: `slideInRight 0.5s ease-out forwards`, animationDelay: "0.4s", opacity: 0 }}>
                    <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 20, display: "flex", alignItems: "center", gap: 8 }}>
                        <Crown size={18} style={{ color: "#f59e0b" }} /> Highest Revenue Items
                    </h3>
                    {topRevenueItems.length === 0 ? (
                        <p style={{ color: "var(--text-muted)", textAlign: "center", padding: 20 }}>No sales data yet</p>
                    ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                            {topRevenueItems.map((item, i) => (
                                <div key={item.name} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", borderRadius: "var(--radius-md)", background: i === 0 ? "rgba(245,158,11,0.08)" : "transparent" }}>
                                    <span style={{ width: 28, height: 28, borderRadius: "50%", background: i === 0 ? "#f59e0b" : i === 1 ? "#eab308" : "var(--border-glass)", color: i < 2 ? "white" : "var(--text-muted)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, flexShrink: 0 }}>{i + 1}</span>
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                        <p style={{ fontWeight: 600, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.name}</p>
                                        <p style={{ fontSize: 12, color: "var(--text-muted)" }}>{formatCurrency(item.revenue)} · {item.qty} sold</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* Recent Orders */}
            <div className="glass-card glass-card-hover" style={{ padding: 0, overflow: "hidden", animation: `slideInRight 0.4s ease-out forwards`, animationDelay: `0.4s`, opacity: 0 }}>
                <div style={{ padding: "20px 24px", borderBottom: "1px solid var(--border-glass)", display: "flex", alignItems: "center", justifyContent: "space-between", background: "linear-gradient(90deg, rgba(255,255,255,0.02), transparent)" }}>
                    <h2 style={{ fontSize: 16, fontWeight: 600, display: "flex", alignItems: "center", gap: 10 }}>
                        <ShoppingCart size={18} style={{ color: "var(--accent-secondary)" }} /> Recent Orders
                    </h2>
                </div>
                {recentOrders.length === 0 ? (
                    <div style={{ padding: 40, textAlign: "center", color: "var(--text-muted)" }}>No orders yet.</div>
                ) : (
                    <div style={{ padding: "16px 24px" }}>
                        <table className="data-table">
                            <thead><tr><th>Order #</th><th>Amount</th><th>Status</th><th>Time</th></tr></thead>
                            <tbody>
                                {recentOrders.map((order, index) => (
                                    <tr key={order.id} style={{ animationDelay: `${0.5 + (index * 0.05)}s` }}>
                                        <td style={{ fontWeight: 600 }}>#{order.order_number}</td>
                                        <td style={{ color: "var(--accent-primary)", fontWeight: 500 }}>{formatCurrency(order.grand_total)}</td>
                                        <td><span className={`badge ${statusBadge(order.status)}`}>{order.status}</span></td>
                                        <td style={{ color: "var(--text-muted)" }}>{new Date(order.created_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* KPI Detail Modal */}
            {detailModal && (
                <div className="modal-overlay" onClick={() => setDetailModal(null)}>
                    <div className="glass-card modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560, maxHeight: "80vh", overflow: "auto" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
                            <h2 style={{ fontSize: 18, fontWeight: 700 }}>
                                {detailModal === "revenue" && "💰 Today's Revenue Breakdown"}
                                {detailModal === "orders" && "📦 Today's Orders"}
                                {detailModal === "products" && "📋 All Products"}
                                {detailModal === "lowstock" && "⚠️ Low Stock Items"}
                                {detailModal === "expiring" && "⏱️ Expiring Soon (30 Days)"}
                            </h2>
                            <button onClick={() => setDetailModal(null)} style={{ background: "transparent", border: "none", color: "var(--text-muted)", cursor: "pointer" }}><X size={20} /></button>
                        </div>

                        {detailModal === "revenue" && (
                            <div>
                                <div style={{ textAlign: "center", padding: "16px 0 24px", borderBottom: "1px solid var(--border-glass)", marginBottom: 16 }}>
                                    <p style={{ color: "var(--text-muted)", fontSize: 13 }}>Total Revenue Today</p>
                                    <p style={{ fontSize: 36, fontWeight: 800, color: "#22c55e" }}>{formatCurrency(kpi.todayRevenue)}</p>
                                    <p style={{ color: "var(--text-muted)", fontSize: 13 }}>{kpi.todayOrders} orders</p>
                                </div>
                                {todayOrdersList.map((o: any) => (
                                    <div key={o.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderBottom: "1px solid var(--border-glass)" }}>
                                        <div>
                                            <p style={{ fontWeight: 600, fontSize: 14 }}>#{o.order_number}</p>
                                            <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
                                                {o.payment_method?.toUpperCase() || "—"} · {new Date(o.created_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                                            </p>
                                        </div>
                                        <p style={{ fontWeight: 700, color: "#22c55e" }}>{formatCurrency(o.grand_total)}</p>
                                    </div>
                                ))}
                                {todayOrdersList.length === 0 && <p style={{ textAlign: "center", color: "var(--text-muted)", padding: 20 }}>No revenue today yet.</p>}
                            </div>
                        )}

                        {detailModal === "orders" && (
                            <div>
                                {todayOrdersList.map((o: any) => (
                                    <div key={o.id} style={{ padding: "12px 0", borderBottom: "1px solid var(--border-glass)" }}>
                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                                            <p style={{ fontWeight: 600 }}>#{o.order_number} <span className={`badge ${statusBadge(o.status)}`}>{o.status}</span></p>
                                            <p style={{ fontWeight: 700, color: "var(--accent-primary)" }}>{formatCurrency(o.grand_total)}</p>
                                        </div>
                                        {o.items?.map((it: any, idx: number) => (
                                            <p key={idx} style={{ fontSize: 12, color: "var(--text-muted)", marginLeft: 8 }}>• {it.product_name} × {it.quantity} = {formatCurrency(it.total)}</p>
                                        ))}
                                    </div>
                                ))}
                                {todayOrdersList.length === 0 && <p style={{ textAlign: "center", color: "var(--text-muted)", padding: 20 }}>No orders today yet.</p>}
                            </div>
                        )}

                        {detailModal === "products" && (
                            <div>
                                <p style={{ fontSize: 13, color: "var(--text-muted)", marginBottom: 16 }}>{allProducts.length} products in inventory</p>
                                {allProducts.map((p: any) => (
                                    <div key={p.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderBottom: "1px solid var(--border-glass)" }}>
                                        <div>
                                            <p style={{ fontWeight: 600, fontSize: 14 }}>{p.name}</p>
                                            <p style={{ fontSize: 12, color: "var(--text-muted)" }}>{p.category} · GST {p.gst_rate}%</p>
                                        </div>
                                        <div style={{ textAlign: "right" }}>
                                            <p style={{ fontWeight: 700, color: "var(--accent-primary)" }}>{formatCurrency(p.price)}</p>
                                            <p style={{ fontSize: 12, color: p.stock < 10 ? "#f59e0b" : "var(--text-muted)" }}>Stock: {p.stock}</p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}

                        {detailModal === "lowstock" && (
                            <div>
                                {lowStockProducts.length === 0 ? (
                                    <div style={{ textAlign: "center", padding: 40 }}>
                                        <p style={{ fontSize: 40, marginBottom: 8 }}>✅</p>
                                        <p style={{ fontWeight: 600, color: "#22c55e" }}>All items are well stocked!</p>
                                    </div>
                                ) : (
                                    lowStockProducts.map((p: any) => (
                                        <div key={p.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderBottom: "1px solid var(--border-glass)" }}>
                                            <div>
                                                <p style={{ fontWeight: 600, fontSize: 14 }}>{p.name}</p>
                                                <p style={{ fontSize: 12, color: "var(--text-muted)" }}>{p.category}</p>
                                            </div>
                                            <div style={{ textAlign: "right" }}>
                                                <p style={{ fontWeight: 700, color: "#f59e0b", fontSize: 18 }}>{p.stock}</p>
                                                <p style={{ fontSize: 11, color: "var(--text-muted)" }}>remaining</p>
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        )}

                        {detailModal === "expiring" && (
                            <div>
                                {expiringProducts.length === 0 ? (
                                    <div style={{ textAlign: "center", padding: 40 }}>
                                        <p style={{ fontSize: 40, marginBottom: 8 }}>✅</p>
                                        <p style={{ fontWeight: 600, color: "#22c55e" }}>No items expiring soon!</p>
                                    </div>
                                ) : (
                                    expiringProducts.map((p: any) => {
                                        const now = new Date();
                                        const expDate = new Date(p.expiry_date);
                                        const isExpired = expDate < now;

                                        return (
                                            <div key={p.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderBottom: "1px solid var(--border-glass)" }}>
                                                <div>
                                                    <p style={{ fontWeight: 600, fontSize: 14 }}>{p.name}</p>
                                                    <p style={{ fontSize: 12, color: "var(--text-muted)" }}>{p.category} {p.batch_number ? `· B: ${p.batch_number}` : ''}</p>
                                                </div>
                                                <div style={{ textAlign: "right" }}>
                                                    <p style={{ fontWeight: 700, color: isExpired ? "var(--danger)" : "#f59e0b", fontSize: 13 }}>
                                                        {isExpired ? "EXPIRED" : expDate.toLocaleDateString()}
                                                    </p>
                                                    <p style={{ fontSize: 11, color: "var(--text-muted)" }}>Stock: {p.stock}</p>
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
