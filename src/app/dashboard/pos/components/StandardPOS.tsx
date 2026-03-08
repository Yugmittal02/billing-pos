"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { db } from "@/lib/firebase/config";
import {
    collection, query, where, getDocs, writeBatch, doc, onSnapshot
} from "firebase/firestore";
import { formatCurrency, calculateGST, generateInvoiceNo } from "@/lib/utils";
import type { Product, CartItem, Store, GSTRate } from "@/lib/types";
import type { BusinessDomain } from "@/lib/types";
import { getPrinterService } from "@/lib/bluetooth/BluetoothPrinterService";
import { formatInvoice } from "@/lib/bluetooth/PrinterUtility";
import { cacheProducts, getCachedProducts, queueOfflineOrder } from "@/lib/offline/db";
import { DOMAIN_MODULES } from "@/lib/domainConfig";
import {
    Search, Plus, Minus, Trash2, ShoppingCart, Bluetooth, Loader2, Zap,
    CreditCard, Banknote, SmartphoneNfc, CheckCircle, ReceiptText,
    PauseCircle, PlayCircle, LayoutGrid, List, X, Utensils, WifiOff, ScanLine,
} from "lucide-react";
import { toast } from "sonner";

interface StandardPOSProps {
    store: Store;
    domain: BusinessDomain;
}

export default function StandardPOS({ store, domain }: StandardPOSProps) {
    const domainConf = DOMAIN_MODULES[domain];
    const showTables = domainConf.features.includes("table_management");

    const [products, setProducts] = useState<Product[]>([]);
    const [categories, setCategories] = useState<string[]>([]);
    const [activeCategory, setActiveCategory] = useState("All");
    const [cart, setCart] = useState<CartItem[]>([]);
    const [search, setSearch] = useState("");
    const [loading, setLoading] = useState(true);
    const [charging, setCharging] = useState(false);
    const [printerConnected, setPrinterConnected] = useState(false);
    const [isOffline, setIsOffline] = useState(false);
    const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
    const [billingMode, setBillingMode] = useState<"inventory" | "quick">("inventory");
    const [selectedTable, setSelectedTable] = useState("POS");
    const [barcodeInput, setBarcodeInput] = useState("");
    const barcodeRef = useRef<HTMLInputElement>(null);

    // Quick bill
    const [quickItemName, setQuickItemName] = useState("");
    const [quickItemPrice, setQuickItemPrice] = useState("");
    const [quickItemQty, setQuickItemQty] = useState("1");
    const [quickItemTax, setQuickItemTax] = useState<GSTRate>(5);

    // CRM
    const [custPhone, setCustPhone] = useState("");
    const [custName, setCustName] = useState("");
    const [isExistingCust, setIsExistingCust] = useState(false);
    const [paymentMethod, setPaymentMethod] = useState<"cash" | "upi" | "card">("cash");
    const [discountAmount, setDiscountAmount] = useState(0);
    const [mobileCartOpen, setMobileCartOpen] = useState(false);

    // Hold/Recall
    interface HeldOrder { id: string; cart: CartItem[]; time: string; total: number; }
    const [heldOrders, setHeldOrders] = useState<HeldOrder[]>([]);
    const [showHeldDrawer, setShowHeldDrawer] = useState(false);

    const loadData = useCallback(async () => {
        try {
            setIsOffline(!navigator.onLine);
            if (!navigator.onLine) {
                const cached = await getCachedProducts();
                setProducts(cached);
                setCategories(["All", ...new Set(cached.map(p => p.category))]);
                setLoading(false);
                return;
            }

            const q = query(
                collection(db, "products"),
                where("store_id", "==", store.id),
                where("is_available", "==", true)
            );
            const snap = await getDocs(q);
            const loaded = snap.docs.map(d => ({ id: d.id, ...d.data() })) as Product[];
            loaded.sort((a, b) => a.category.localeCompare(b.category));
            setProducts(loaded);
            setCategories(["All", ...new Set(loaded.map(p => p.category))]);
            await cacheProducts(loaded);
        } catch {
            const cached = await getCachedProducts();
            if (cached.length > 0) { setProducts(cached); setCategories(["All", ...new Set(cached.map(p => p.category))]); }
        } finally { setLoading(false); }
    }, [store.id]);

    useEffect(() => {
        const go = () => setIsOffline(false);
        const gone = () => setIsOffline(true);
        window.addEventListener("online", go);
        window.addEventListener("offline", gone);
        loadData();
        return () => { window.removeEventListener("online", go); window.removeEventListener("offline", gone); };
    }, [loadData]);

    // Keyboard shortcuts
    useEffect(() => {
        function handleKeyDown(e: KeyboardEvent) {
            if ((e.target as HTMLElement).tagName === "INPUT") return;
            if (e.key === "F1") { e.preventDefault(); document.querySelector<HTMLInputElement>(".pos-search-input")?.focus(); }
            if (e.key === "F2") { e.preventDefault(); handleHoldOrder(); }
            if (e.key === "F3") { e.preventDefault(); setShowHeldDrawer(true); }
            if (e.key === "F4") { e.preventDefault(); handleCharge(); }
            if (e.key === "Escape") { setMobileCartOpen(false); setShowHeldDrawer(false); }
        }
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    });

    const filtered = products.filter(p => {
        const matchesSearch = p.name.toLowerCase().includes(search.toLowerCase()) || p.category.toLowerCase().includes(search.toLowerCase()) || (p.barcode && p.barcode.includes(search));
        const matchesCat = activeCategory === "All" || p.category === activeCategory;
        return matchesSearch && matchesCat;
    });

    function addToCart(product: Product) {
        setCart(prev => {
            if (product.id.startsWith("quick-")) return [...prev, { product, quantity: 1 }];
            const existing = prev.find(i => i.product.id === product.id);
            if (existing) return prev.map(i => i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i);
            return [...prev, { product, quantity: 1 }];
        });
    }

    function handleBarcodeKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
        if (e.key === "Enter" && barcodeInput.trim()) {
            const code = barcodeInput.trim();
            const product = products.find(p => p.barcode === code);
            if (product) { addToCart(product); toast.success(`✅ "${product.name}" scanned`); }
            else { toast.error(`No product for barcode: ${code}`); }
            setBarcodeInput("");
        }
    }

    function handleAddQuickItem(e: React.FormEvent) {
        e.preventDefault();
        const price = parseFloat(quickItemPrice);
        const qty = parseInt(quickItemQty);
        if (isNaN(price) || isNaN(qty) || price <= 0 || qty <= 0) { toast.error("Invalid price or qty"); return; }
        const mockProduct: Product = {
            id: `quick-${Date.now()}`, tenant_id: store.tenant_id, store_id: store.id,
            name: quickItemName.trim(), category: "Quick Bill", hsn_code: "",
            gst_rate: quickItemTax, price, stock: 999, low_stock_threshold: 0,
            is_available: true, image_url: null, created_at: new Date().toISOString()
        };
        setCart(prev => [...prev, { product: mockProduct, quantity: qty }]);
        setQuickItemName(""); setQuickItemPrice(""); setQuickItemQty("1");
        document.getElementById("quick-item-name")?.focus();
    }

    function updateQty(id: string, delta: number) {
        setCart(prev => prev.map(i => i.product.id === id ? { ...i, quantity: Math.max(0, i.quantity + delta) } : i).filter(i => i.quantity > 0));
    }

    function getCartQty(id: string) { return cart.find(i => i.product.id === id)?.quantity || 0; }

    let subtotal = 0, totalGST = 0;
    const itemDetails = cart.map(item => {
        const calc = calculateGST(item.product.price, item.quantity, item.product.gst_rate);
        subtotal += calc.taxable; totalGST += calc.gstAmount;
        return { ...item, calc };
    });
    const grandTotal = Math.max(0, subtotal + totalGST - discountAmount);
    const cartCount = cart.reduce((s, i) => s + i.quantity, 0);

    function handleHoldOrder() {
        if (cart.length === 0) { toast.error("Nothing to hold"); return; }
        const held: HeldOrder = { id: Date.now().toString(), cart: [...cart], time: new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }), total: grandTotal };
        setHeldOrders(prev => [...prev, held]);
        setCart([]); setDiscountAmount(0); setCustPhone(""); setCustName("");
        toast.success(`🔒 Order held (${heldOrders.length + 1} held)`);
    }

    function handleRecallOrder(id: string) {
        const order = heldOrders.find(o => o.id === id);
        if (!order) return;
        if (cart.length > 0) handleHoldOrder();
        setCart(order.cart);
        setHeldOrders(prev => prev.filter(o => o.id !== id));
        setShowHeldDrawer(false);
        toast.success("📋 Order recalled!");
    }

    async function handlePhoneInput(phone: string) {
        setCustPhone(phone);
        if (phone.length === 10) {
            try {
                const cQ = query(collection(db, "customers"), where("store_id", "==", store.id), where("phone", "==", phone));
                const cSnap = await getDocs(cQ);
                if (!cSnap.empty) {
                    setCustName(cSnap.docs[0].data().name || ""); setIsExistingCust(true);
                    toast.success(`Welcome back, ${cSnap.docs[0].data().name}!`);
                } else { setCustName(""); setIsExistingCust(false); }
            } catch { /* silent */ }
        } else { setIsExistingCust(false); }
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
                return { product_id: item.product.id, product_name: item.product.name, quantity: item.quantity, unit_price: item.product.price, gst_rate: item.product.gst_rate, gst_amount: calc.gstAmount, total: calc.total };
            });

            if (isOffline) {
                await queueOfflineOrder({ store_id: store.id, table_id: selectedTable || "POS", status: "paid", payment_method: paymentMethod, customer_phone: custPhone || null, customer_name: custName || null, order_number, subtotal, discount_amount: discountAmount || 0, total_gst: totalGST, grand_total: grandTotal, items: orderItems, created_at: new Date().toISOString() });
                toast.success(`⚡ Order #${order_number} queued offline`);
                setCart([]); setMobileCartOpen(false); setCustPhone(""); setCustName(""); setDiscountAmount(0); setCharging(false); return;
            }

            batch.set(orderRef, { store_id: store.id, table_id: selectedTable || "POS", status: showTables ? "pending" : "paid", payment_method: paymentMethod, customer_phone: custPhone || null, customer_name: custName || null, order_number, subtotal, discount_amount: discountAmount || 0, total_gst: totalGST, grand_total: grandTotal, items: orderItems, created_at: new Date().toISOString() });

            const invoiceNo = generateInvoiceNo();
            const invoiceRef = doc(collection(db, "invoices"));
            const invoiceData = { store_id: store.id, order_id: orderRef.id, invoice_no: invoiceNo, payment_method: paymentMethod, customer_phone: custPhone || null, customer_name: custName || null, subtotal, discount_amount: discountAmount || 0, cgst: totalGST / 2, sgst: totalGST / 2, grand_total: grandTotal, created_at: new Date().toISOString() };
            batch.set(invoiceRef, invoiceData);

            if (custPhone && custName) {
                const custRef = doc(collection(db, "customers"), `${store.id}_${custPhone}`);
                batch.set(custRef, { store_id: store.id, phone: custPhone, name: custName, loyalty_points: Math.floor(grandTotal / 10), total_spent: grandTotal, total_orders: 1, last_visit: new Date().toISOString() }, { merge: true });
            }

            await batch.commit();
            toast.success(`✅ #${order_number} — ${formatCurrency(grandTotal)} (${paymentMethod.toUpperCase()})`);

            if (printerConnected) {
                try {
                    await getPrinterService().print(formatInvoice({ store, invoice: { id: invoiceRef.id, ...invoiceData } as any, items: orderItems.map((oi, idx) => ({ ...oi, id: `t-${idx}`, order_id: orderRef.id })) as any, tableId: selectedTable || "POS" }));
                    toast.success("🖨️ Receipt printed!");
                } catch { toast.error("Print failed."); }
            }

            setCart([]); setMobileCartOpen(false); setCustPhone(""); setCustName(""); setIsExistingCust(false); setDiscountAmount(0);
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Charge failed");
        }
        setCharging(false);
    }

    if (loading) return (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "60vh" }}>
            <Loader2 size={28} className="animate-spin" style={{ color: domainConf.color }} />
        </div>
    );

    const CartPanel = ({ isMobile = false }: { isMobile?: boolean }) => (
        <>
            <div className="cart-items" style={isMobile ? { padding: "0 20px" } : {}}>
                {cart.length === 0 ? (
                    <div style={{ textAlign: "center", padding: "40px 0", color: "var(--text-muted)" }}>
                        <ShoppingCart size={40} style={{ marginBottom: 8, opacity: 0.3 }} />
                        <p>Tap items to add</p>
                    </div>
                ) : itemDetails.map(({ product, quantity }) => (
                    <div className="cart-item" key={product.id}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                            <p className="cart-item-name">{product.name}</p>
                            <p className="cart-item-price">{formatCurrency(product.price)} × {quantity}</p>
                        </div>
                        <div className="cart-qty-controls">
                            <button className="cart-qty-btn" onClick={() => updateQty(product.id, -1)}><Minus size={14} /></button>
                            <span style={{ minWidth: 20, textAlign: "center", fontWeight: 700 }}>{quantity}</span>
                            <button className="cart-qty-btn" onClick={() => updateQty(product.id, 1)}><Plus size={14} /></button>
                            <button className="cart-qty-btn" style={{ color: "var(--danger)" }} onClick={() => setCart(p => p.filter(i => i.product.id !== product.id))}><Trash2 size={14} /></button>
                        </div>
                    </div>
                ))}
            </div>
            {cart.length > 0 && (
                <div className="cart-summary" style={isMobile ? { padding: 20 } : {}}>
                    <div className="cart-summary-row"><span>Subtotal</span><span>{formatCurrency(subtotal)}</span></div>
                    <div className="cart-summary-row"><span>GST</span><span>{formatCurrency(totalGST)}</span></div>
                    <div className="cart-summary-row" style={{ alignItems: "center" }}>
                        <span>Discount</span>
                        <input type="number" min="0" style={{ width: 70, padding: "4px 8px", background: "var(--bg-primary)", border: "1px solid var(--border-glass)", borderRadius: "var(--radius-sm)", color: "var(--text-primary)", textAlign: "right", fontSize: 13 }} value={discountAmount || ""} onChange={e => setDiscountAmount(Number(e.target.value))} />
                    </div>
                    <div className="cart-summary-total">
                        <span>Total</span>
                        <span style={{ color: domainConf.color, fontSize: 20 }}>{formatCurrency(grandTotal)}</span>
                    </div>
                    <div style={{ marginTop: 12, display: "flex", gap: 6 }}>
                        <div style={{ position: "relative", flex: 1 }}>
                            <input type="tel" maxLength={10} placeholder="📱 Mobile" className="input-field" style={{ fontSize: 13, padding: "8px 10px" }} value={custPhone} onChange={e => handlePhoneInput(e.target.value.replace(/\D/g, ""))} />
                            {isExistingCust && <CheckCircle size={14} style={{ position: "absolute", right: 8, top: 10, color: "var(--success)" }} />}
                        </div>
                        {(custPhone.length === 10 || custName) && (
                            <input type="text" placeholder="Name" className="input-field" style={{ fontSize: 13, padding: "8px 10px", flex: 1 }} value={custName} onChange={e => setCustName(e.target.value)} disabled={isExistingCust} />
                        )}
                    </div>
                    {showTables && (
                        <div style={{ marginTop: 12 }}>
                            <input className="input-field" placeholder="Table / counter" value={selectedTable} onChange={e => setSelectedTable(e.target.value)} style={{ fontSize: 13 }} />
                        </div>
                    )}
                    <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
                        {(["cash", "upi", "card"] as const).map(m => (
                            <button key={m} onClick={() => setPaymentMethod(m)} style={{ flex: 1, padding: "8px 4px", borderRadius: 6, border: paymentMethod === m ? `2px solid ${domainConf.color}` : "1px solid var(--border-glass)", background: paymentMethod === m ? `${domainConf.color}15` : "transparent", color: "var(--text-primary)", cursor: "pointer", fontSize: 12, fontWeight: 600, display: "flex", alignItems: "center", justifyContent: "center", gap: 4, transition: "all 0.15s" }}>
                                {m === "cash" ? <Banknote size={14} /> : m === "upi" ? <SmartphoneNfc size={14} /> : <CreditCard size={14} />}
                                {m.toUpperCase()}
                            </button>
                        ))}
                    </div>
                    <button className="btn-primary" onClick={handleCharge} disabled={charging} style={{ width: "100%", marginTop: 12, padding: "14px", fontSize: 15, background: domainConf.color, borderColor: domainConf.color }}>
                        {charging ? <Loader2 size={18} className="animate-spin" /> : <><Zap size={16} /> Charge {formatCurrency(grandTotal)}</>}
                    </button>
                </div>
            )}
        </>
    );

    return (
        <div className="animate-fade-in">
            <div className="page-header">
                <div>
                    <h1 className="page-title">{domainConf.icon} {domainConf.displayName} POS</h1>
                    <p style={{ color: "var(--text-muted)", fontSize: 14 }}>
                        {isOffline ? <span style={{ color: "#f59e0b" }}><WifiOff size={12} style={{ display: "inline", marginRight: 4 }} />Offline mode — orders queued</span>
                            : "Tap items to add • F4 to charge"}
                    </p>
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    {heldOrders.length > 0 && (
                        <button className="btn-secondary" onClick={() => setShowHeldDrawer(true)} style={{ position: "relative" }}>
                            <PlayCircle size={16} /> Recall
                            <span style={{ position: "absolute", top: -6, right: -6, width: 20, height: 20, borderRadius: "50%", background: "#f59e0b", color: "white", fontSize: 11, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>{heldOrders.length}</span>
                        </button>
                    )}
                    {cart.length > 0 && <button className="btn-secondary" onClick={handleHoldOrder}><PauseCircle size={16} /> Hold</button>}
                    <button className={printerConnected ? "btn-success" : "btn-secondary"} onClick={async () => {
                        try { const c = await getPrinterService().connect(); setPrinterConnected(c); toast[c ? "success" : "error"](c ? "Printer connected" : "Failed"); } catch { toast.error("Bluetooth N/A"); }
                    }}>
                        <Bluetooth size={16} />{printerConnected ? " Connected" : " Printer"}
                    </button>
                </div>
            </div>

            {/* Billing Mode + Barcode */}
            <div style={{ display: "flex", gap: 12, marginBottom: 16, alignItems: "center", flexWrap: "wrap" }}>
                <div style={{ display: "flex", background: "var(--bg-secondary)", borderRadius: "var(--radius-md)", padding: 4, border: "1px solid var(--border-glass)" }}>
                    {(["inventory", "quick"] as const).map(mode => (
                        <button key={mode} onClick={() => setBillingMode(mode)} style={{ padding: "4px 14px", borderRadius: 6, border: "none", cursor: "pointer", fontSize: 12, fontWeight: 600, background: billingMode === mode ? "var(--bg-card)" : "transparent", color: billingMode === mode ? "var(--text-primary)" : "var(--text-muted)", boxShadow: billingMode === mode ? "0 1px 3px rgba(0,0,0,0.1)" : "none" }}>
                            {mode === "inventory" ? "Inventory" : "Quick Bill"}
                        </button>
                    ))}
                </div>
                {billingMode === "inventory" && (
                    <div style={{ position: "relative", flex: "0 0 260px" }}>
                        <ScanLine size={14} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#64748b" }} />
                        <input
                            ref={barcodeRef}
                            type="text"
                            className="input-field"
                            placeholder="Scan barcode → Enter"
                            value={barcodeInput}
                            onChange={e => setBarcodeInput(e.target.value)}
                            onKeyDown={handleBarcodeKeyDown}
                            style={{ paddingLeft: 34, fontSize: 13 }}
                        />
                    </div>
                )}
            </div>

            <div className="pos-container">
                {billingMode === "quick" ? (
                    <div className="pos-products" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                        <div className="glass-card" style={{ padding: 24 }}>
                            <h2 style={{ fontSize: 18, fontWeight: 600, marginBottom: 16 }}>⚡ Quick Bill Entry</h2>
                            <form onSubmit={handleAddQuickItem} style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-end" }}>
                                <div style={{ flex: "2 1 200px" }}>
                                    <label style={{ display: "block", fontSize: 12, color: "var(--text-muted)", marginBottom: 6 }}>Item Name</label>
                                    <input id="quick-item-name" className="input-field" placeholder="e.g. Tea" value={quickItemName} onChange={e => setQuickItemName(e.target.value)} autoFocus required />
                                </div>
                                <div style={{ flex: "1 1 100px" }}>
                                    <label style={{ display: "block", fontSize: 12, color: "var(--text-muted)", marginBottom: 6 }}>Price</label>
                                    <input type="number" step="0.01" className="input-field" placeholder="0.00" value={quickItemPrice} onChange={e => setQuickItemPrice(e.target.value)} required />
                                </div>
                                <div style={{ flex: "1 1 60px" }}>
                                    <label style={{ display: "block", fontSize: 12, color: "var(--text-muted)", marginBottom: 6 }}>Qty</label>
                                    <input type="number" min="1" className="input-field" value={quickItemQty} onChange={e => setQuickItemQty(e.target.value)} required />
                                </div>
                                <div style={{ flex: "1 1 90px" }}>
                                    <label style={{ display: "block", fontSize: 12, color: "var(--text-muted)", marginBottom: 6 }}>GST %</label>
                                    <select className="input-field" value={quickItemTax} onChange={e => setQuickItemTax(Number(e.target.value) as GSTRate)}>
                                        <option value={0}>0%</option><option value={5}>5%</option><option value={12}>12%</option><option value={18}>18%</option><option value={28}>28%</option>
                                    </select>
                                </div>
                                <button type="submit" className="btn-primary" style={{ padding: "10px 24px", height: 42 }}><Plus size={18} /> Add</button>
                            </form>
                        </div>
                    </div>
                ) : (
                    <>
                        <div className="pos-categories-sidebar">
                            {categories.map(cat => (
                                <button key={cat} onClick={() => setActiveCategory(cat)} style={{ padding: "10px 14px", borderRadius: "var(--radius-md)", fontSize: 13, fontWeight: 500, textAlign: "left", cursor: "pointer", transition: "all 0.15s", background: activeCategory === cat ? `${domainConf.color}15` : "transparent", color: activeCategory === cat ? domainConf.color : "var(--text-secondary)", border: activeCategory === cat ? `1px solid ${domainConf.color}40` : "1px solid transparent" }}>
                                    {cat}
                                </button>
                            ))}
                        </div>
                        <div className="pos-products">
                            <div style={{ marginBottom: 14, display: "flex", gap: 10, alignItems: "center" }}>
                                <div style={{ flex: 1, position: "relative" }}>
                                    <Search size={16} style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "#64748b" }} />
                                    <input className="input-field pos-search-input" placeholder="Search... (F1)" value={search} onChange={e => setSearch(e.target.value)} style={{ paddingLeft: 40 }} />
                                </div>
                                <div style={{ display: "flex", background: "var(--bg-secondary)", borderRadius: "var(--radius-md)", padding: 4, border: "1px solid var(--border-glass)" }}>
                                    <button onClick={() => setViewMode("grid")} style={{ padding: 6, borderRadius: 6, border: "none", cursor: "pointer", background: viewMode === "grid" ? "var(--bg-card)" : "transparent", color: viewMode === "grid" ? "var(--text-primary)" : "var(--text-muted)" }}><LayoutGrid size={18} /></button>
                                    <button onClick={() => setViewMode("list")} style={{ padding: 6, borderRadius: 6, border: "none", cursor: "pointer", background: viewMode === "list" ? "var(--bg-card)" : "transparent", color: viewMode === "list" ? "var(--text-primary)" : "var(--text-muted)" }}><List size={18} /></button>
                                </div>
                            </div>
                            <div className="pos-product-scroll">
                                <div className={viewMode === "grid" ? "pos-product-grid" : "pos-product-list"}>
                                    {filtered.map(product => {
                                        const qty = getCartQty(product.id);
                                        return (
                                            <div key={product.id} className="pos-fast-card" onClick={() => addToCart(product)} style={{ borderColor: qty > 0 ? domainConf.color : "var(--border-glass)" }}>
                                                {qty > 0 && <div className="pos-qty-badge" style={{ background: domainConf.color }}>{qty}</div>}
                                                <p className="pos-product-name">{product.name}</p>
                                                <p className="pos-product-price" style={{ color: domainConf.color }}>{formatCurrency(product.price)}</p>
                                                <p className="pos-product-gst">GST {product.gst_rate}%</p>
                                            </div>
                                        );
                                    })}
                                    {filtered.length === 0 && <p style={{ color: "var(--text-muted)", gridColumn: "1/-1", textAlign: "center", padding: "40px 0" }}>No products found.</p>}
                                </div>
                            </div>
                        </div>
                    </>
                )}

                <div className="glass-card pos-cart pos-cart-desktop">
                    <div style={{ padding: "14px 20px", borderBottom: "1px solid var(--border-glass)", display: "flex", alignItems: "center", gap: 8 }}>
                        <ReceiptText size={18} style={{ color: domainConf.color }} />
                        <span style={{ fontWeight: 600 }}>Bill ({cartCount})</span>
                    </div>
                    <CartPanel />
                </div>
            </div>

            {cartCount > 0 && !mobileCartOpen && (
                <div className="pos-floating-bar" onClick={() => setMobileCartOpen(true)}>
                    <div>
                        <p style={{ fontSize: 13, color: "var(--text-muted)" }}>{cartCount} items</p>
                        <p style={{ fontSize: 18, fontWeight: 700, color: domainConf.color }}>{formatCurrency(grandTotal)}</p>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600 }}>View Bill <ShoppingCart size={18} /></div>
                </div>
            )}

            {mobileCartOpen && (
                <div className="pos-bottom-sheet">
                    <div className="pos-bottom-sheet-header">
                        <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600, fontSize: 18 }}>
                            <ReceiptText size={20} /> Bill ({cartCount})
                        </div>
                        <button onClick={() => setMobileCartOpen(false)} style={{ background: "transparent", border: "none", color: "var(--text-muted)", cursor: "pointer" }}><X size={24} /></button>
                    </div>
                    <CartPanel isMobile />
                </div>
            )}

            {showHeldDrawer && (
                <div className="modal-overlay" onClick={() => setShowHeldDrawer(false)}>
                    <div className="glass-card modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 420 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
                            <h2 style={{ fontSize: 18, fontWeight: 700 }}><PauseCircle size={20} style={{ color: "#f59e0b", marginRight: 8 }} />Held Orders ({heldOrders.length})</h2>
                            <button onClick={() => setShowHeldDrawer(false)} style={{ background: "transparent", border: "none", color: "var(--text-muted)", cursor: "pointer" }}><X size={20} /></button>
                        </div>
                        {heldOrders.length === 0 ? <p style={{ textAlign: "center", color: "var(--text-muted)", padding: 40 }}>No held orders</p> : (
                            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                                {heldOrders.map(held => (
                                    <div key={held.id} style={{ padding: 16, borderRadius: "var(--radius-md)", border: "1px solid var(--border-glass)", background: "var(--bg-secondary)" }}>
                                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                                            <div><p style={{ fontWeight: 600 }}>{held.cart.length} items</p><p style={{ fontSize: 12, color: "var(--text-muted)" }}>Held at {held.time}</p></div>
                                            <p style={{ fontWeight: 700, color: domainConf.color, fontSize: 18 }}>{formatCurrency(held.total)}</p>
                                        </div>
                                        <div style={{ display: "flex", gap: 8 }}>
                                            <button className="btn-primary" onClick={() => handleRecallOrder(held.id)} style={{ flex: 1, padding: "10px" }}><PlayCircle size={14} /> Recall</button>
                                            <button className="btn-danger" onClick={() => setHeldOrders(p => p.filter(o => o.id !== held.id))} style={{ padding: "10px" }}><Trash2 size={14} /></button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
