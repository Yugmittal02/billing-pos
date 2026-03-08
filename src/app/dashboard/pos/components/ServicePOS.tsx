"use client";

import { useEffect, useState, useCallback } from "react";
import { auth, db } from "@/lib/firebase/config";
import { collection, query, where, getDocs, writeBatch, doc, orderBy } from "firebase/firestore";
import { formatCurrency, calculateGST, generateInvoiceNo } from "@/lib/utils";
import type { Product, CartItem, Store, Customer } from "@/lib/types";
import {
    Search, Plus, Minus, Trash2, ShoppingCart, Loader2, Zap, CreditCard,
    Banknote, SmartphoneNfc, CheckCircle, ReceiptText, User, Scissors, X,
} from "lucide-react";
import { toast } from "sonner";

interface ServicePOSProps {
    store: Store;
}

export default function ServicePOS({ store }: ServicePOSProps) {
    const [services, setServices] = useState<Product[]>([]);
    const [cart, setCart] = useState<CartItem[]>([]);
    const [search, setSearch] = useState("");
    const [loading, setLoading] = useState(true);
    const [charging, setCharging] = useState(false);
    const [activeCategory, setActiveCategory] = useState("All");
    const [categories, setCategories] = useState<string[]>([]);

    // Customer
    const [custPhone, setCustPhone] = useState("");
    const [custName, setCustName] = useState("");
    const [isExistingCust, setIsExistingCust] = useState(false);
    const [custHistory, setCustHistory] = useState<{ date: string; service: string; amount: number }[]>([]);
    const [showHistory, setShowHistory] = useState(false);
    const [paymentMethod, setPaymentMethod] = useState<"cash" | "upi" | "card">("cash");
    const [discountAmount, setDiscountAmount] = useState(0);
    const [notes, setNotes] = useState("");

    const loadServices = useCallback(async () => {
        try {
            const q = query(
                collection(db, "products"),
                where("store_id", "==", store.id),
                where("is_available", "==", true)
            );
            const snap = await getDocs(q);
            const data = snap.docs.map(d => ({ id: d.id, ...d.data() })) as Product[];
            setServices(data);
            setCategories(["All", ...new Set(data.map(s => s.category))]);
        } catch { setLoading(false); }
        finally { setLoading(false); }
    }, [store.id]);

    useEffect(() => { loadServices(); }, [loadServices]);

    const filtered = services.filter(s => {
        const matchesSearch = s.name.toLowerCase().includes(search.toLowerCase());
        const matchesCat = activeCategory === "All" || s.category === activeCategory;
        return matchesSearch && matchesCat;
    });

    function addToCart(svc: Product) {
        setCart(prev => {
            const existing = prev.find(i => i.product.id === svc.id);
            if (existing) return prev.map(i => i.product.id === svc.id ? { ...i, quantity: i.quantity + 1 } : i);
            return [...prev, { product: svc, quantity: 1 }];
        });
    }

    function updateQty(id: string, delta: number) {
        setCart(prev => prev.map(i => i.product.id === id ? { ...i, quantity: Math.max(0, i.quantity + delta) } : i).filter(i => i.quantity > 0));
    }

    let subtotal = 0, totalGST = 0;
    const itemDetails = cart.map(item => {
        const calc = calculateGST(item.product.price, item.quantity, item.product.gst_rate);
        subtotal += calc.taxable;
        totalGST += calc.gstAmount;
        return { ...item, calc };
    });
    const grandTotal = Math.max(0, subtotal + totalGST - discountAmount);
    const cartCount = cart.reduce((s, i) => s + i.quantity, 0);

    async function handlePhoneInput(phone: string) {
        setCustPhone(phone);
        if (phone.length === 10) {
            try {
                const cQ = query(collection(db, "customers"), where("store_id", "==", store.id), where("phone", "==", phone));
                const cSnap = await getDocs(cQ);
                if (!cSnap.empty) {
                    const cData = cSnap.docs[0].data() as Customer;
                    setCustName(cData.name || "");
                    setIsExistingCust(true);
                    toast.success(`Welcome back, ${cData.name}! ✂️`);

                    // Load recent order history
                    const ordersQ = query(
                        collection(db, "orders"),
                        where("store_id", "==", store.id),
                        where("customer_phone", "==", phone)
                    );
                    const ordersSnap = await getDocs(ordersQ);
                    const history = ordersSnap.docs
                        .map(d => d.data())
                        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
                        .slice(0, 5)
                        .map(o => ({
                            date: new Date(o.created_at).toLocaleDateString("en-IN"),
                            service: o.items?.[0]?.product_name || "Service",
                            amount: o.grand_total,
                        }));
                    setCustHistory(history);
                } else {
                    setCustName(""); setIsExistingCust(false); setCustHistory([]);
                }
            } catch { /* silent */ }
        } else { setIsExistingCust(false); setCustHistory([]); }
    }

    async function handleCharge() {
        if (!store || cart.length === 0) return;
        setCharging(true);
        try {
            const batch = writeBatch(db);
            const orderRef = doc(collection(db, "orders"));
            const order_number = Math.floor(1000 + Math.random() * 9000);

            const orderItems = cart.map(item => {
                const calc = calculateGST(item.product.price, item.quantity, item.product.gst_rate);
                return {
                    product_id: item.product.id, product_name: item.product.name,
                    quantity: item.quantity, unit_price: item.product.price,
                    gst_rate: item.product.gst_rate, gst_amount: calc.gstAmount, total: calc.total,
                };
            });

            batch.set(orderRef, {
                store_id: store.id, table_id: "POS", status: "paid",
                payment_method: paymentMethod, customer_phone: custPhone || null,
                customer_name: custName || null, order_number, subtotal,
                discount_amount: discountAmount || 0, total_gst: totalGST,
                grand_total: grandTotal, items: orderItems, notes: notes || null,
                created_at: new Date().toISOString()
            });

            const invoiceNo = generateInvoiceNo();
            const invoiceRef = doc(collection(db, "invoices"));
            batch.set(invoiceRef, {
                store_id: store.id, order_id: orderRef.id, invoice_no: invoiceNo,
                payment_method: paymentMethod, customer_phone: custPhone || null,
                customer_name: custName || null, subtotal,
                discount_amount: discountAmount || 0, cgst: totalGST / 2, sgst: totalGST / 2,
                grand_total: grandTotal, created_at: new Date().toISOString()
            });

            if (custPhone && custName) {
                const custRef = doc(collection(db, "customers"), `${store.id}_${custPhone}`);
                batch.set(custRef, {
                    store_id: store.id, phone: custPhone, name: custName,
                    total_spent: grandTotal, total_orders: 1,
                    loyalty_points: Math.floor(grandTotal / 10),
                    last_visit: new Date().toISOString()
                }, { merge: true });
            }

            await batch.commit();
            toast.success(`✅ Invoice #${order_number} — ${formatCurrency(grandTotal)}`);
            setCart([]); setCustPhone(""); setCustName(""); setIsExistingCust(false);
            setDiscountAmount(0); setNotes(""); setCustHistory([]);
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Charge failed");
        }
        setCharging(false);
    }

    if (loading) return (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "60vh" }}>
            <Loader2 size={28} className="animate-spin" style={{ color: "#ec4899" }} />
        </div>
    );

    return (
        <div className="animate-fade-in">
            <div className="page-header">
                <div>
                    <h1 className="page-title">✂️ Service POS</h1>
                    <p style={{ color: "var(--text-muted)", fontSize: 14 }}>Select services • Customer history • Generate invoice</p>
                </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 380px", gap: 20, height: "calc(100vh - 180px)" }}>
                {/* LEFT — Service Catalog */}
                <div style={{ display: "flex", flexDirection: "column", gap: 16, overflow: "hidden" }}>
                    {/* Customer Panel */}
                    <div className="glass-card" style={{ padding: 20 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, color: "#ec4899", fontWeight: 600, fontSize: 14 }}>
                            <User size={16} /> Client Lookup
                        </div>
                        <div style={{ display: "flex", gap: 8 }}>
                            <div style={{ position: "relative", flex: 1 }}>
                                <input type="tel" maxLength={10} placeholder="📱 Client Mobile Number" className="input-field" value={custPhone} onChange={e => handlePhoneInput(e.target.value.replace(/\D/g, ""))} />
                                {isExistingCust && <CheckCircle size={14} style={{ position: "absolute", right: 10, top: 12, color: "var(--success)" }} />}
                            </div>
                            {(custPhone.length === 10 || custName) && (
                                <input type="text" placeholder="Client Name" className="input-field" style={{ flex: 1 }} value={custName} onChange={e => setCustName(e.target.value)} disabled={isExistingCust} />
                            )}
                        </div>

                        {/* Visit history */}
                        {isExistingCust && custHistory.length > 0 && (
                            <div style={{ marginTop: 12 }}>
                                <button onClick={() => setShowHistory(!showHistory)} style={{ background: "transparent", border: "none", color: "#ec4899", fontSize: 12, cursor: "pointer", fontWeight: 600 }}>
                                    {showHistory ? "▲" : "▼"} Past {custHistory.length} visits
                                </button>
                                {showHistory && (
                                    <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 4 }}>
                                        {custHistory.map((h, i) => (
                                            <div key={i} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--text-muted)", padding: "4px 0", borderBottom: "1px solid var(--border-glass)" }}>
                                                <span>{h.date} — {h.service}</span>
                                                <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{formatCurrency(h.amount)}</span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Service Catalog */}
                    <div className="glass-card" style={{ padding: 20, flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
                        <div style={{ position: "relative", marginBottom: 12 }}>
                            <Search size={14} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#64748b" }} />
                            <input className="input-field" placeholder="Search services..." value={search} onChange={e => setSearch(e.target.value)} style={{ paddingLeft: 36, fontSize: 13 }} />
                        </div>

                        <div style={{ display: "flex", gap: 6, overflowX: "auto", scrollbarWidth: "none", marginBottom: 14, paddingBottom: 4 }}>
                            {categories.map(cat => (
                                <button key={cat} onClick={() => setActiveCategory(cat)} style={{
                                    padding: "5px 14px", borderRadius: 20, fontSize: 12, fontWeight: 500, whiteSpace: "nowrap",
                                    background: activeCategory === cat ? "#ec4899" : "transparent",
                                    color: activeCategory === cat ? "white" : "var(--text-secondary)",
                                    border: activeCategory === cat ? "1px solid #ec4899" : "1px solid var(--border-glass)",
                                    cursor: "pointer",
                                }}>
                                    {cat}
                                </button>
                            ))}
                        </div>

                        <div style={{ flex: 1, overflowY: "auto", display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: 10, alignContent: "start" }}>
                            {filtered.map(svc => {
                                const qty = cart.find(i => i.product.id === svc.id)?.quantity || 0;
                                return (
                                    <div key={svc.id} onClick={() => addToCart(svc)} style={{
                                        padding: 16, borderRadius: 10, cursor: "pointer", textAlign: "center",
                                        border: qty > 0 ? "2px solid #ec4899" : "1px solid var(--border-glass)",
                                        background: qty > 0 ? "#ec489908" : "var(--bg-secondary)",
                                        transition: "all 0.15s",
                                        position: "relative",
                                    }}>
                                        {qty > 0 && <div style={{ position: "absolute", top: -8, right: -8, width: 20, height: 20, borderRadius: "50%", background: "#ec4899", color: "white", fontSize: 11, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>{qty}</div>}
                                        <Scissors size={24} style={{ color: "#ec4899", marginBottom: 8 }} />
                                        <p style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>{svc.name}</p>
                                        <p style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 6 }}>{svc.category}</p>
                                        <p style={{ fontWeight: 700, color: "#ec4899" }}>{formatCurrency(svc.price)}</p>
                                    </div>
                                );
                            })}
                            {filtered.length === 0 && (
                                <div style={{ gridColumn: "1/-1", textAlign: "center", padding: 40, color: "var(--text-muted)" }}>
                                    <Scissors size={40} style={{ opacity: 0.3, marginBottom: 8 }} />
                                    <p>No services found</p>
                                    <p style={{ fontSize: 12, marginTop: 4 }}>Add services in Inventory</p>
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* RIGHT — Invoice */}
                <div className="glass-card" style={{ display: "flex", flexDirection: "column", overflow: "hidden" }}>
                    <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--border-glass)", display: "flex", alignItems: "center", gap: 8 }}>
                        <ReceiptText size={18} style={{ color: "#ec4899" }} />
                        <span style={{ fontWeight: 600 }}>Invoice ({cartCount} services)</span>
                    </div>

                    <div style={{ flex: 1, overflowY: "auto", padding: 16 }}>
                        {cart.length === 0 ? (
                            <div style={{ textAlign: "center", padding: "40px 0", color: "var(--text-muted)" }}>
                                <ShoppingCart size={40} style={{ marginBottom: 8, opacity: 0.3 }} />
                                <p>Click a service to add</p>
                            </div>
                        ) : cart.map(({ product, quantity }) => (
                            <div key={product.id} className="cart-item">
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <p className="cart-item-name" style={{ fontSize: 13 }}>{product.name}</p>
                                    <p className="cart-item-price">{formatCurrency(product.price)} × {quantity}</p>
                                </div>
                                <div className="cart-qty-controls">
                                    <button className="cart-qty-btn" onClick={() => updateQty(product.id, -1)}><Minus size={12} /></button>
                                    <span style={{ minWidth: 20, textAlign: "center", fontWeight: 700, fontSize: 13 }}>{quantity}</span>
                                    <button className="cart-qty-btn" onClick={() => updateQty(product.id, 1)}><Plus size={12} /></button>
                                    <button className="cart-qty-btn" style={{ color: "var(--danger)" }} onClick={() => setCart(prev => prev.filter(i => i.product.id !== product.id))}><Trash2 size={12} /></button>
                                </div>
                            </div>
                        ))}
                    </div>

                    {cart.length > 0 && (
                        <div className="cart-summary">
                            <div className="cart-summary-row"><span>Subtotal</span><span>{formatCurrency(subtotal)}</span></div>
                            <div className="cart-summary-row"><span>GST</span><span>{formatCurrency(totalGST)}</span></div>
                            <div className="cart-summary-row" style={{ alignItems: "center" }}>
                                <span>Discount</span>
                                <input type="number" min="0" style={{ width: 70, padding: "4px 8px", background: "var(--bg-primary)", border: "1px solid var(--border-glass)", borderRadius: 4, color: "var(--text-primary)", textAlign: "right", fontSize: 13 }} value={discountAmount || ""} onChange={e => setDiscountAmount(Number(e.target.value))} placeholder="0" />
                            </div>
                            <div className="cart-summary-total">
                                <span>Total</span>
                                <span style={{ color: "#ec4899", fontSize: 20 }}>{formatCurrency(grandTotal)}</span>
                            </div>

                            {/* Notes */}
                            <textarea
                                className="input-field"
                                placeholder="Service notes (optional)"
                                value={notes}
                                onChange={e => setNotes(e.target.value)}
                                rows={2}
                                style={{ marginTop: 10, resize: "none", fontSize: 13 }}
                            />

                            <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
                                {(["cash", "upi", "card"] as const).map(m => (
                                    <button key={m} onClick={() => setPaymentMethod(m)} style={{
                                        flex: 1, padding: "8px 4px", borderRadius: 6, border: paymentMethod === m ? "2px solid #ec4899" : "1px solid var(--border-glass)",
                                        background: paymentMethod === m ? "#ec489915" : "transparent",
                                        color: "var(--text-primary)", cursor: "pointer", fontSize: 12, fontWeight: 600,
                                        display: "flex", alignItems: "center", justifyContent: "center", gap: 4,
                                    }}>
                                        {m === "cash" ? <Banknote size={13} /> : m === "upi" ? <SmartphoneNfc size={13} /> : <CreditCard size={13} />}
                                        {m.toUpperCase()}
                                    </button>
                                ))}
                            </div>

                            <button className="btn-primary" onClick={handleCharge} disabled={charging} style={{ width: "100%", marginTop: 12, padding: "14px", fontSize: 15, background: "#ec4899", borderColor: "#ec4899" }}>
                                {charging ? <Loader2 size={18} className="animate-spin" /> : <><Zap size={16} /> Charge {formatCurrency(grandTotal)}</>}
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
