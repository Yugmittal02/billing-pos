"use client";

import { useEffect, useState, useCallback } from "react";
import { auth, db } from "@/lib/firebase/config";
import { collection, query, where, getDocs, writeBatch, doc, setDoc } from "firebase/firestore";
import { formatCurrency, calculateGST, generateInvoiceNo } from "@/lib/utils";
import type { Product, CartItem, Store, GSTRate } from "@/lib/types";
import { getPrinterService } from "@/lib/bluetooth/BluetoothPrinterService";
import { formatInvoice } from "@/lib/bluetooth/PrinterUtility";
import {
    Search,
    Plus,
    Minus,
    Trash2,
    ShoppingCart,
    Printer,
    Bluetooth,
    Loader2,
    Zap,
    CreditCard,
    Banknote,
    SmartphoneNfc,
    User,
    CheckCircle,
    ReceiptText,
    PauseCircle,
    PlayCircle,
    Keyboard,
    LayoutGrid,
    List,
    X,
    Mail,
    Phone,
    UserCircle,
    Copy,
    Utensils,
    WifiOff,
} from "lucide-react";
import { useTenant } from "@/components/TenantProvider";
import { toast } from "sonner";
import { cacheProducts, getCachedProducts, queueOfflineOrder } from "@/lib/offline/db";

export default function POSPage() {
    const [store, setStore] = useState<Store | null>(null);
    const [products, setProducts] = useState<Product[]>([]);
    const [recentCustomers, setRecentCustomers] = useState<{ id: string, name: string, phone: string }[]>([]);

    const { domainConfig } = useTenant();
    const showTables = domainConfig?.features.includes("table_management");
    const [selectedTable, setSelectedTable] = useState("POS");
    const [categories, setCategories] = useState<string[]>([]);
    const [activeCategory, setActiveCategory] = useState("All");
    const [cart, setCart] = useState<CartItem[]>([]);
    const [search, setSearch] = useState("");
    const [loading, setLoading] = useState(true);
    const [charging, setCharging] = useState(false);
    const [printerConnected, setPrinterConnected] = useState(false);
    const [isOffline, setIsOffline] = useState(false);

    // CRM States
    const [custPhone, setCustPhone] = useState("");
    const [custName, setCustName] = useState("");
    const [isExistingCust, setIsExistingCust] = useState(false);
    const [searchingCust, setSearchingCust] = useState(false);

    // Payment
    const [paymentMethod, setPaymentMethod] = useState<"cash" | "upi" | "card">("cash");
    const [discountAmount, setDiscountAmount] = useState<number>(0);

    // Mobile
    const [mobileCartOpen, setMobileCartOpen] = useState(false);

    // Hold/Recall
    interface HeldOrder { id: string; cart: CartItem[]; time: string; total: number; }
    const [heldOrders, setHeldOrders] = useState<HeldOrder[]>([]);
    const [showHeldDrawer, setShowHeldDrawer] = useState(false);

    // View Mode
    const [viewMode, setViewMode] = useState<"grid" | "list">("grid");

    // Billing Mode (Hybrid)
    const [billingMode, setBillingMode] = useState<"inventory" | "quick">("inventory");
    const [quickItemName, setQuickItemName] = useState("");
    const [quickItemPrice, setQuickItemPrice] = useState("");
    const [quickItemQty, setQuickItemQty] = useState("1");
    const [quickItemTax, setQuickItemTax] = useState<GSTRate>(5);

    const loadData = useCallback(async () => {
        const user = auth.currentUser;
        if (!user) return;
        try {
            const storeQ = query(collection(db, "stores"), where("owner_id", "==", user.uid));
            const storeSnap = await getDocs(storeQ);
            if (storeSnap.empty) return;
            const storeData = { id: storeSnap.docs[0].id, ...storeSnap.docs[0].data() } as Store;
            setStore(storeData);

            if (!navigator.onLine) {
                const cached = await getCachedProducts();
                setProducts(cached);
                setCategories(["All", ...new Set(cached.map(p => p.category))]);
                setLoading(false);
                return;
            }

            const productsQ = query(collection(db, "products"), where("store_id", "==", storeData.id), where("is_available", "==", true));
            const productsSnap = await getDocs(productsQ);
            const loadedProducts = productsSnap.docs.map(d => ({ id: d.id, ...d.data() })) as Product[];
            loadedProducts.sort((a, b) => a.category.localeCompare(b.category));
            setProducts(loadedProducts);
            setCategories(["All", ...new Set(loadedProducts.map(p => p.category))]);
            await cacheProducts(loadedProducts);
        } catch (error) {
            console.error("Failed to load POS data", error);
            const cached = await getCachedProducts();
            if (cached.length > 0) {
                setProducts(cached);
                setCategories(["All", ...new Set(cached.map(p => p.category))]);
            }
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        setIsOffline(!navigator.onLine);
        const go = () => setIsOffline(false);
        const gone = () => setIsOffline(true);
        window.addEventListener('online', go);
        window.addEventListener('offline', gone);
        loadData();
        return () => {
            window.removeEventListener('online', go);
            window.removeEventListener('offline', gone);
        };
    }, [loadData]);

    // Keyboard shortcuts
    useEffect(() => {
        function handleKeyDown(e: KeyboardEvent) {
            if ((e.target as HTMLElement).tagName === "INPUT") return; // don't capture when typing
            if (e.key === "F1") { e.preventDefault(); document.querySelector<HTMLInputElement>(".pos-search-input")?.focus(); }
            if (e.key === "F2") { e.preventDefault(); handleHoldOrder(); }
            if (e.key === "F3") { e.preventDefault(); setShowHeldDrawer(true); }
            if (e.key === "F4") { e.preventDefault(); handleCharge(); }
            if (e.key === "F5") { e.preventDefault(); setViewMode(prev => prev === "grid" ? "list" : "grid"); }
            if (e.key === "Escape") { setMobileCartOpen(false); setShowHeldDrawer(false); }
        }
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    });

    function handleHoldOrder() {
        if (cart.length === 0) { toast.error("Nothing to hold"); return; }
        const held: HeldOrder = {
            id: Date.now().toString(),
            cart: [...cart],
            time: new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
            total: grandTotal,
        };
        setHeldOrders(prev => [...prev, held]);
        setCart([]); setDiscountAmount(0); setCustPhone(""); setCustName("");
        toast.success(`🔒 Order held! (${heldOrders.length + 1} held)`);
    }

    function handleRecallOrder(id: string) {
        const order = heldOrders.find(o => o.id === id);
        if (!order) return;
        if (cart.length > 0) {
            handleHoldOrder(); // auto-hold current cart before recalling
        }
        setCart(order.cart);
        setHeldOrders(prev => prev.filter(o => o.id !== id));
        setShowHeldDrawer(false);
        toast.success("📋 Order recalled!");
    }

    function handleDeleteHeld(id: string) {
        setHeldOrders(prev => prev.filter(o => o.id !== id));
        toast.success("Held order deleted");
    }

    const filtered = products.filter((p) => {
        const matchesSearch = p.name.toLowerCase().includes(search.toLowerCase()) || p.category.toLowerCase().includes(search.toLowerCase());
        const matchesCategory = activeCategory === "All" || p.category === activeCategory;
        return matchesSearch && matchesCategory;
    });

    function addToCart(product: Product) {
        setCart((prev) => {
            // For quick items, we don't aggregate by ID because they might have different names/prices
            if (product.id.startsWith("quick-")) {
                return [...prev, { product, quantity: 1 }];
            }
            const existing = prev.find((i) => i.product.id === product.id);
            if (existing) return prev.map((i) => i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i);
            return [...prev, { product, quantity: 1 }];
        });
    }

    function handleAddQuickItem(e: React.FormEvent) {
        e.preventDefault();
        if (!quickItemName || !quickItemPrice || !quickItemQty) {
            toast.error("Please fill name, price, and quantity");
            return;
        }

        const price = parseFloat(quickItemPrice);
        const qty = parseInt(quickItemQty);

        if (isNaN(price) || isNaN(qty) || price <= 0 || qty <= 0) {
            toast.error("Invalid price or quantity");
            return;
        }

        const mockProduct: Product = {
            id: `quick-${Date.now()}`,
            tenant_id: store?.tenant_id || "",
            store_id: store?.id || "",
            name: quickItemName.trim(),
            category: "Quick Bill",
            hsn_code: "",
            gst_rate: quickItemTax,
            price: price,
            stock: 999,
            low_stock_threshold: 0,
            is_available: true,
            image_url: null,
            created_at: new Date().toISOString()
        };

        // Add to cart directly with the specified quantity
        setCart(prev => [...prev, { product: mockProduct, quantity: qty }]);

        // Reset form but keep tax rate
        setQuickItemName("");
        setQuickItemPrice("");
        setQuickItemQty("1");

        // Focus back on name input
        document.getElementById("quick-item-name")?.focus();
    }

    function updateQty(productId: string, delta: number) {
        setCart((prev) => prev.map((i) => i.product.id === productId ? { ...i, quantity: Math.max(0, i.quantity + delta) } : i).filter((i) => i.quantity > 0));
    }

    function removeFromCart(productId: string) {
        setCart((prev) => prev.filter((i) => i.product.id !== productId));
    }

    function getCartQty(productId: string): number {
        return cart.find(i => i.product.id === productId)?.quantity || 0;
    }

    // Calculate totals
    let subtotal = 0;
    let totalGST = 0;
    const itemDetails = cart.map((item) => {
        const calc = calculateGST(item.product.price, item.quantity, item.product.gst_rate);
        subtotal += calc.taxable;
        totalGST += calc.gstAmount;
        return { ...item, calc };
    });
    const grandTotal = Math.max(0, subtotal + totalGST - discountAmount);

    // CRM Function
    async function handlePhoneInput(phone: string) {
        setCustPhone(phone);
        if (phone.length === 10 && store) {
            setSearchingCust(true);
            try {
                const cQ = query(collection(db, "customers"), where("store_id", "==", store.id), where("phone", "==", phone));
                const cSnap = await getDocs(cQ);
                if (!cSnap.empty) {
                    const cData = cSnap.docs[0].data();
                    setCustName(cData.name || "");
                    setIsExistingCust(true);
                    toast.success(`Welcome back, ${cData.name}!`);
                } else {
                    setCustName("");
                    setIsExistingCust(false);
                }
            } catch (err) { console.error("Failed to fetch customer", err); }
            finally { setSearchingCust(false); }
        } else { setIsExistingCust(false); }
    }

    // DIRECT CHARGE — no extra modal step
    async function handleCharge() {
        if (!store || cart.length === 0) return;
        if (custPhone && custPhone.length !== 10) {
            toast.error("Please enter a valid 10-digit mobile number, or leave it blank.");
            return;
        }
        setCharging(true);
        try {
            const batch = writeBatch(db);
            const orderRef = doc(collection(db, "orders"));
            const order_number = Math.floor(1000 + Math.random() * 9000); // This will be replaced by generateInvoiceNumber if available

            const orderItems = cart.map((item) => {
                const calc = calculateGST(item.product.price, item.quantity, item.product.gst_rate);
                return {
                    product_id: item.product.id, product_name: item.product.name,
                    quantity: item.quantity, unit_price: item.product.price,
                    gst_rate: item.product.gst_rate, gst_amount: calc.gstAmount, total: calc.total,
                };
            });

            // --- OFFLINE PATH ---
            if (isOffline) {
                const order_number_offline = Math.floor(1000 + Math.random() * 9000);
                const offlinePayload = {
                    store_id: store.id, table_id: selectedTable || "POS", status: "paid",
                    payment_method: paymentMethod, customer_phone: custPhone || null,
                    customer_name: custName || null, order_number: order_number_offline, subtotal,
                    discount_amount: discountAmount || 0, total_gst: totalGST,
                    grand_total: grandTotal, items: orderItems,
                    created_at: new Date().toISOString()
                };
                await queueOfflineOrder(offlinePayload);
                toast.success(`⚡ Order #${order_number_offline} queued offline (will sync on reconnect)`);

                if (printerConnected) {
                    try {
                        const printData = formatInvoice({
                            store,
                            invoice: { id: "OFFLINE", store_id: store.id, order_id: "OFFLINE", invoice_no: `OFF-${order_number_offline}`, subtotal, cgst: totalGST / 2, sgst: totalGST / 2, grand_total: grandTotal, created_at: new Date().toISOString() } as any,
                            items: orderItems.map((oi, idx) => ({ ...oi, order_id: "OFFLINE", id: `temp-${idx}` })),
                            tableId: selectedTable || "POS",
                        });
                        await getPrinterService().print(printData);
                        toast.success("🖨️ Offline receipt printed!");
                    } catch { toast.error("Print failed — check printer."); }
                }

                setCart([]); setMobileCartOpen(false);
                setCustPhone(""); setCustName(""); setIsExistingCust(false); setDiscountAmount(0);
                setCharging(false);
                return;
            }
            // --- END OFFLINE PATH ---

            batch.set(orderRef, {
                store_id: store.id, table_id: selectedTable || "POS", status: "paid",
                payment_method: paymentMethod, customer_phone: custPhone || null,
                customer_name: custName || null, order_number, subtotal,
                discount_amount: discountAmount || 0, total_gst: totalGST,
                grand_total: grandTotal, items: orderItems,
                created_at: new Date().toISOString()
            });

            const invoiceNo = generateInvoiceNo();
            const invoiceRef = doc(collection(db, "invoices"));
            const invoiceData = {
                store_id: store.id, order_id: orderRef.id, invoice_no: invoiceNo,
                payment_method: paymentMethod, customer_phone: custPhone || null,
                customer_name: custName || null, subtotal,
                discount_amount: discountAmount || 0, cgst: totalGST / 2, sgst: totalGST / 2,
                grand_total: grandTotal, created_at: new Date().toISOString()
            };
            batch.set(invoiceRef, invoiceData);

            if (custPhone && custName) {
                const custRef = doc(collection(db, "customers"), `${store.id}_${custPhone}`);
                batch.set(custRef, {
                    store_id: store.id, phone: custPhone, name: custName,
                    total_spent: isExistingCust ? undefined : grandTotal,
                    total_orders: isExistingCust ? undefined : 1,
                    last_visit: new Date().toISOString()
                }, { merge: true });
            }

            await batch.commit();
            toast.success(`✅ Order #${order_number} — ${formatCurrency(grandTotal)} (${paymentMethod.toUpperCase()})`);

            // Auto-print
            if (printerConnected) {
                try {
                    const printData = formatInvoice({
                        store, invoice: { id: invoiceRef.id, ...invoiceData } as any,
                        items: orderItems.map((oi, idx) => ({ ...oi, order_id: orderRef.id, id: `temp-${idx}` })),
                        tableId: selectedTable || "POS",
                    });
                    await getPrinterService().print(printData);
                    toast.success("🖨️ Receipt printed!");
                } catch { toast.error("Print failed — check printer."); }
            }

            setCart([]); setMobileCartOpen(false);
            setCustPhone(""); setCustName(""); setIsExistingCust(false); setDiscountAmount(0);
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Charge failed");
        }
        setCharging(false);
    }

    async function handleConnectPrinter() {
        try {
            const connected = await getPrinterService().connect();
            setPrinterConnected(connected);
            toast[connected ? "success" : "error"](connected ? `Connected: ${getPrinterService().deviceName}` : "Connection failed");
        } catch { toast.error("Bluetooth not available."); }
    }

    async function handlePrintKOT() {
        if (!printerConnected || cart.length === 0) {
            toast.error("Connect printer & add items first.");
            return;
        }
        const items = cart.map(c => ({
            id: "", order_id: "", product_id: c.product.id, product_name: c.product.name,
            quantity: c.quantity, unit_price: c.product.price,
            gst_rate: c.product.gst_rate, gst_amount: 0, total: c.product.price * c.quantity
        }));
        try {
            const kotData = formatInvoice({
                store: store!, invoice: {
                    id: "", store_id: "", order_id: "", invoice_no: "KOT",
                    subtotal, cgst: 0, sgst: 0, grand_total: grandTotal,
                    created_at: new Date().toISOString()
                },
                items, tableId: selectedTable || "POS"
            });
            await getPrinterService().print(kotData);
            toast.success("🖨️ KOT Printed!");
        } catch { toast.error("Print KOT failed"); }
    }

    if (loading) {
        return (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "60vh" }}>
                <div className="animate-pulse-glow" style={{ padding: "16px 32px", borderRadius: 12 }}>Loading POS...</div>
            </div>
        );
    }

    const cartCount = cart.reduce((s, i) => s + i.quantity, 0);

    // ─── CART PANEL (shared between desktop sidebar + mobile sheet) ───
    const CartPanel = ({ isMobile = false }: { isMobile?: boolean }) => (
        <>
            <div className="cart-items" style={isMobile ? { padding: "0 20px" } : {}}>
                {cart.length === 0 ? (
                    <div style={{ textAlign: "center", padding: "40px 0", color: "var(--text-muted)" }}>
                        <ShoppingCart size={40} style={{ marginBottom: 8, opacity: 0.3 }} />
                        <p>Tap products to add</p>
                    </div>
                ) : (
                    itemDetails.map(({ product, quantity, calc }) => (
                        <div className="cart-item" key={product.id}>
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <p className="cart-item-name">{product.name}</p>
                                <p className="cart-item-price">{formatCurrency(product.price)} × {quantity}</p>
                            </div>
                            <div className="cart-qty-controls">
                                <button className="cart-qty-btn" onClick={() => updateQty(product.id, -1)}><Minus size={14} /></button>
                                <span style={{ minWidth: 20, textAlign: "center", fontWeight: 700 }}>{quantity}</span>
                                <button className="cart-qty-btn" onClick={() => updateQty(product.id, 1)}><Plus size={14} /></button>
                                <button className="cart-qty-btn" style={{ color: "var(--danger)" }} onClick={() => removeFromCart(product.id)}><Trash2 size={14} /></button>
                            </div>
                        </div>
                    ))
                )}
            </div>

            {cart.length > 0 && (
                <div className="cart-summary" style={isMobile ? { padding: 20 } : {}}>
                    {/* Summary rows */}
                    <div className="cart-summary-row"><span>Subtotal</span><span>{formatCurrency(subtotal)}</span></div>
                    <div className="cart-summary-row"><span>GST</span><span>{formatCurrency(totalGST)}</span></div>
                    <div className="cart-summary-row" style={{ alignItems: "center" }}>
                        <span>Discount</span>
                        <input type="number" min="0" style={{ width: 70, padding: "4px 8px", background: "var(--bg-primary)", border: "1px solid var(--border-glass-highlight)", borderRadius: "var(--radius-sm)", color: "var(--text-primary)", textAlign: "right", fontSize: 13 }} value={discountAmount || ''} onChange={(e) => setDiscountAmount(Number(e.target.value))} placeholder="0" />
                    </div>
                    <div className="cart-summary-total">
                        <span>Total</span>
                        <span style={{ color: "var(--accent-secondary)", fontSize: 20 }}>{formatCurrency(grandTotal)}</span>
                    </div>

                    {/* CRM - Compact inline */}
                    <div style={{ marginTop: 12, display: "flex", gap: 6 }}>
                        <div style={{ position: "relative", flex: 1 }}>
                            <input type="tel" maxLength={10} placeholder="📱 Mobile" className="input-field" style={{ fontSize: 13, padding: "8px 10px" }} value={custPhone} onChange={(e) => handlePhoneInput(e.target.value.replace(/\D/g, ''))} />
                            {searchingCust && <Loader2 size={14} className="animate-spin" style={{ position: "absolute", right: 8, top: 10, color: "var(--text-muted)" }} />}
                            {isExistingCust && <CheckCircle size={14} style={{ position: "absolute", right: 8, top: 10, color: "var(--success)" }} />}
                        </div>
                        {(custPhone.length === 10 || custName) && (
                            <input type="text" placeholder="Name" className="input-field" style={{ fontSize: 13, padding: "8px 10px", flex: 1 }} value={custName} onChange={(e) => setCustName(e.target.value)} disabled={isExistingCust} />
                        )}
                    </div>

                    {showTables && (
                        <div style={{ marginTop: 12 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, color: "var(--text-secondary)", fontSize: 13 }}>
                                <Utensils size={14} />
                                <span>Dine-In Table / Order Type</span>
                            </div>
                            <input
                                className="input-field"
                                placeholder="e.g. Table 4, POS, Takeaway"
                                value={selectedTable}
                                onChange={(e) => setSelectedTable(e.target.value)}
                            />
                        </div>
                    )}

                    {/* Payment Quick-Select */}
                    <div style={{ display: "flex", gap: 6, marginTop: 12 }}>
                        {(["cash", "upi", "card"] as const).map(m => (
                            <button key={m} onClick={() => setPaymentMethod(m)}
                                style={{
                                    flex: 1, padding: "8px 4px", borderRadius: "var(--radius-sm)",
                                    border: paymentMethod === m ? "2px solid var(--accent-primary)" : "1px solid var(--border-glass)",
                                    background: paymentMethod === m ? "var(--accent-glow)" : "transparent",
                                    color: "var(--text-primary)", cursor: "pointer", fontSize: 12, fontWeight: 600,
                                    display: "flex", alignItems: "center", justifyContent: "center", gap: 4,
                                    transition: "all 0.15s ease"
                                }}>
                                {m === "cash" ? <Banknote size={14} /> : m === "upi" ? <SmartphoneNfc size={14} /> : <CreditCard size={14} />}
                                {m.toUpperCase()}
                            </button>
                        ))}
                    </div>

                    {/* Action Buttons */}
                    <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
                        <button className="btn-primary" onClick={handleCharge} disabled={charging} style={{ flex: 1, padding: "14px", fontSize: 15 }}>
                            {charging ? <Loader2 size={18} className="animate-spin" /> : <><Zap size={16} /> Charge {formatCurrency(grandTotal)}</>}
                        </button>
                        <button className="btn-secondary" style={{ padding: "14px", flexShrink: 0 }} title="Print KOT" onClick={handlePrintKOT} disabled={!printerConnected}>
                            <Printer size={18} />
                        </button>
                    </div>
                </div>
            )}
        </>
    );

    return (
        <div className="animate-fade-in">
            <div className="page-header">
                <div>
                    <h1 className="page-title">POS Terminal</h1>
                    <p style={{ color: "var(--text-muted)", fontSize: 14 }}>Tap items to add • Charge instantly</p>
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    {heldOrders.length > 0 && (
                        <button className="btn-secondary" onClick={() => setShowHeldDrawer(true)} style={{ position: "relative" }}>
                            <PlayCircle size={16} /> Recall
                            <span style={{ position: "absolute", top: -6, right: -6, width: 20, height: 20, borderRadius: "50%", background: "#f59e0b", color: "white", fontSize: 11, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>{heldOrders.length}</span>
                        </button>
                    )}
                    {cart.length > 0 && (
                        <button className="btn-secondary" onClick={handleHoldOrder}>
                            <PauseCircle size={16} /> Hold
                        </button>
                    )}
                    <button className={printerConnected ? "btn-success" : "btn-secondary"} onClick={handleConnectPrinter}>
                        <Bluetooth size={16} />
                        {printerConnected ? "Connected" : "Printer"}
                    </button>
                </div>
            </div>

            {/* Keyboard Shortcuts Strip */}
            <div style={{ display: "flex", gap: 16, padding: "8px 0 16px", overflowX: "auto", scrollbarWidth: "none", fontSize: 11, color: "var(--text-muted)", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ display: "flex", gap: 16 }}>
                    {[{ k: "F1", l: "Search" }, { k: "F2", l: "Hold" }, { k: "F3", l: "Recall" }, { k: "F4", l: "Charge" }, { k: "F5", l: "View" }, { k: "Esc", l: "Close" }].map(s => (
                        <span key={s.k} style={{ display: "flex", gap: 4, alignItems: "center", whiteSpace: "nowrap" }}>
                            <kbd style={{ padding: "2px 6px", borderRadius: 4, border: "1px solid var(--border-glass)", background: "var(--bg-secondary)", fontFamily: "monospace", fontSize: 10, fontWeight: 600 }}>{s.k}</kbd> {s.l}
                        </span>
                    ))}
                </div>

                {/* Billing Mode Toggle */}
                <div style={{ display: "flex", background: "var(--bg-secondary)", borderRadius: "var(--radius-md)", padding: 4, border: "1px solid var(--border-glass)" }}>
                    <button
                        onClick={() => setBillingMode("inventory")}
                        style={{ padding: "4px 12px", borderRadius: 6, border: "none", cursor: "pointer", fontSize: 12, fontWeight: 600, background: billingMode === "inventory" ? "var(--bg-card)" : "transparent", color: billingMode === "inventory" ? "var(--text-primary)" : "var(--text-muted)", boxShadow: billingMode === "inventory" ? "0 1px 3px rgba(0,0,0,0.1)" : "none" }}>
                        Inventory
                    </button>
                    <button
                        onClick={() => setBillingMode("quick")}
                        style={{ padding: "4px 12px", borderRadius: 6, border: "none", cursor: "pointer", fontSize: 12, fontWeight: 600, background: billingMode === "quick" ? "var(--bg-card)" : "transparent", color: billingMode === "quick" ? "var(--text-primary)" : "var(--text-muted)", boxShadow: billingMode === "quick" ? "0 1px 3px rgba(0,0,0,0.1)" : "none" }}>
                        Quick Bill
                    </button>
                </div>
            </div>

            <div className="pos-container">
                {billingMode === "quick" ? (
                    <div className="pos-products" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                        <div className="glass-card" style={{ padding: 24 }}>
                            <h2 style={{ fontSize: 18, fontWeight: 600, marginBottom: 16 }}>⚡ Quick Bill Entry</h2>
                            <p style={{ color: "var(--text-muted)", fontSize: 13, marginBottom: 20 }}>
                                Manually add items to the bill without looking them up in the inventory.
                            </p>
                            <form onSubmit={handleAddQuickItem} style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-end" }}>
                                <div style={{ flex: "2 1 200px" }}>
                                    <label style={{ display: "block", fontSize: 12, color: "var(--text-muted)", marginBottom: 6 }}>Item Name</label>
                                    <input id="quick-item-name" className="input-field" placeholder="e.g. Tea" value={quickItemName} onChange={e => setQuickItemName(e.target.value)} autoFocus required />
                                </div>
                                <div style={{ flex: "1 1 100px" }}>
                                    <label style={{ display: "block", fontSize: 12, color: "var(--text-muted)", marginBottom: 6 }}>Price</label>
                                    <input type="number" step="0.01" className="input-field" placeholder="0.00" value={quickItemPrice} onChange={e => setQuickItemPrice(e.target.value)} required />
                                </div>
                                <div style={{ flex: "1 1 80px" }}>
                                    <label style={{ display: "block", fontSize: 12, color: "var(--text-muted)", marginBottom: 6 }}>Qty</label>
                                    <input type="number" min="1" className="input-field" value={quickItemQty} onChange={e => setQuickItemQty(e.target.value)} required />
                                </div>
                                <div style={{ flex: "1 1 100px" }}>
                                    <label style={{ display: "block", fontSize: 12, color: "var(--text-muted)", marginBottom: 6 }}>GST %</label>
                                    <select className="input-field" value={quickItemTax} onChange={e => setQuickItemTax(Number(e.target.value) as GSTRate)}>
                                        <option value={5}>5%</option>
                                        <option value={12}>12%</option>
                                        <option value={18}>18%</option>
                                    </select>
                                </div>
                                <button type="submit" className="btn-primary" style={{ padding: "10px 24px", height: 42 }}>
                                    <Plus size={18} /> Add
                                </button>
                            </form>
                        </div>
                    </div>
                ) : (
                    <>
                        {/* Desktop Category Sidebar */}
                        <div className="pos-categories-sidebar">
                            {categories.map((cat) => (
                                <button key={`side-${cat}`} onClick={() => setActiveCategory(cat)}
                                    style={{
                                        padding: "12px 16px", borderRadius: "var(--radius-md)", fontSize: 14, fontWeight: 500,
                                        textAlign: "left", cursor: "pointer", transition: "all 0.15s ease",
                                        background: activeCategory === cat ? "var(--accent-glow)" : "transparent",
                                        color: activeCategory === cat ? "var(--accent-secondary)" : "var(--text-secondary)",
                                        border: activeCategory === cat ? "1px solid var(--accent-primary)" : "1px solid transparent",
                                        display: "flex", alignItems: "center", justifyContent: "space-between"
                                    }}>
                                    {cat}
                                    {activeCategory === cat && <div style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--accent-primary)" }} />}
                                </button>
                            ))}
                        </div>

                        {/* Products Area */}
                        <div className="pos-products">
                            <div style={{ marginBottom: 16, display: "flex", gap: 12, alignItems: "center", position: "relative" }}>
                                <div style={{ flex: 1, position: "relative" }}>
                                    <Search size={16} style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "#64748b" }} />
                                    <input className="input-field pos-search-input" placeholder="Search products... (F1)" value={search} onChange={(e) => setSearch(e.target.value)} style={{ paddingLeft: 40 }} />
                                </div>
                                {/* View Toggle */}
                                <div style={{ display: "flex", background: "var(--bg-secondary)", borderRadius: "var(--radius-md)", padding: 4, border: "1px solid var(--border-glass)" }}>
                                    <button onClick={() => setViewMode("grid")} style={{ padding: 6, borderRadius: 6, border: "none", cursor: "pointer", background: viewMode === "grid" ? "var(--bg-card)" : "transparent", color: viewMode === "grid" ? "var(--text-primary)" : "var(--text-muted)", boxShadow: viewMode === "grid" ? "0 1px 3px rgba(0,0,0,0.1)" : "none" }}>
                                        <LayoutGrid size={18} />
                                    </button>
                                    <button onClick={() => setViewMode("list")} style={{ padding: 6, borderRadius: 6, border: "none", cursor: "pointer", background: viewMode === "list" ? "var(--bg-card)" : "transparent", color: viewMode === "list" ? "var(--text-primary)" : "var(--text-muted)", boxShadow: viewMode === "list" ? "0 1px 3px rgba(0,0,0,0.1)" : "none" }}>
                                        <List size={18} />
                                    </button>
                                </div>
                            </div>

                            {/* Mobile Categories (Hidden on Desktop via CSS) */}
                            <div className="pos-mobile-categories" style={{ display: "none", gap: 8, overflowX: "auto", scrollbarWidth: "none", paddingBottom: 12 }}>
                                {categories.map((cat) => (
                                    <button key={cat} onClick={() => setActiveCategory(cat)}
                                        style={{
                                            padding: "6px 16px", borderRadius: 20, fontSize: 13, fontWeight: 500,
                                            whiteSpace: "nowrap", cursor: "pointer", transition: "all 0.15s ease",
                                            background: activeCategory === cat ? "var(--accent-primary)" : "transparent",
                                            color: activeCategory === cat ? "white" : "var(--text-secondary)",
                                            border: activeCategory === cat ? "1px solid var(--accent-primary)" : "1px solid var(--border-glass)",
                                        }}>
                                        {cat}
                                    </button>
                                ))}
                            </div>

                            {/* Product Grid / List */}
                            <div className="pos-product-scroll">
                                <div className={viewMode === "grid" ? "pos-product-grid" : "pos-product-list"}>
                                    {filtered.map((product) => {
                                        const qty = getCartQty(product.id);

                                        if (viewMode === "list") {
                                            return (
                                                <div key={product.id} className="pos-list-card" onClick={() => addToCart(product)} style={{ borderColor: qty > 0 ? "var(--accent-primary)" : "var(--border-glass)" }}>
                                                    <div>
                                                        <p style={{ fontWeight: 600, fontSize: 14 }}>{product.name}</p>
                                                        <p style={{ fontSize: 12, color: "var(--text-muted)" }}>{product.category}</p>
                                                    </div>
                                                    <p style={{ fontWeight: 700, color: "var(--accent-secondary)", textAlign: "right" }}>{formatCurrency(product.price)}</p>
                                                    <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 12 }} onClick={e => e.stopPropagation()}>
                                                        {qty > 0 ? (
                                                            <div style={{ display: "flex", alignItems: "center", gap: 8, background: "var(--bg-secondary)", borderRadius: 20, padding: 2, border: "1px solid var(--border-glass)" }}>
                                                                <button onClick={() => updateQty(product.id, -1)} style={{ width: 24, height: 24, borderRadius: "50%", border: "none", background: "white", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: "var(--text-primary)" }}><Minus size={12} /></button>
                                                                <span style={{ fontSize: 13, fontWeight: 700, minWidth: 16, textAlign: "center" }}>{qty}</span>
                                                                <button onClick={() => updateQty(product.id, 1)} style={{ width: 24, height: 24, borderRadius: "50%", border: "none", background: "var(--accent-primary)", color: "white", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}><Plus size={12} /></button>
                                                            </div>
                                                        ) : (
                                                            <button onClick={() => addToCart(product)} style={{ padding: "6px 12px", borderRadius: 20, border: "none", background: "var(--accent-glow)", color: "var(--accent-secondary)", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>Add</button>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        }

                                        return (
                                            <div key={product.id} className="pos-fast-card" onClick={() => addToCart(product)} style={{ borderColor: qty > 0 ? "var(--accent-primary)" : "var(--border-glass)" }}>
                                                {qty > 0 && <div className="pos-qty-badge">{qty}</div>}
                                                <p className="pos-product-name">{product.name}</p>
                                                <p className="pos-product-price">{formatCurrency(product.price)}</p>
                                                <p className="pos-product-gst">GST {product.gst_rate}%</p>
                                            </div>
                                        );
                                    })}
                                    {filtered.length === 0 && (
                                        <p style={{ color: "var(--text-muted)", gridColumn: "1/-1", textAlign: "center", padding: "40px 0" }}>No products found.</p>
                                    )}
                                </div>
                            </div>
                        </div>
                    </>
                )}

                {/* Desktop Cart Sidebar */}
                <div className="glass-card pos-cart pos-cart-desktop">
                    <div style={{ padding: "14px 20px", borderBottom: "1px solid var(--border-glass)", display: "flex", alignItems: "center", gap: 8 }}>
                        <ReceiptText size={18} />
                        <span style={{ fontWeight: 600 }}>Bill ({cartCount} items)</span>
                    </div>
                    <CartPanel />
                </div>
            </div>

            {/* Mobile Floating Bar */}
            {cartCount > 0 && !mobileCartOpen && (
                <div className="pos-floating-bar" onClick={() => setMobileCartOpen(true)}>
                    <div>
                        <p style={{ fontSize: 13, color: "var(--text-muted)" }}>{cartCount} items</p>
                        <p style={{ fontSize: 18, fontWeight: 700, color: "var(--accent-secondary)" }}>{formatCurrency(grandTotal)}</p>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
                        View Bill <ShoppingCart size={18} />
                    </div>
                </div>
            )}

            {/* Mobile Bottom Sheet */}
            {mobileCartOpen && (
                <div className="pos-bottom-sheet">
                    <div className="pos-bottom-sheet-header">
                        <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600, fontSize: 18 }}>
                            <ReceiptText size={20} /> Bill ({cartCount})
                        </div>
                        <button onClick={() => setMobileCartOpen(false)} style={{ background: "transparent", border: "none", color: "var(--text-muted)", cursor: "pointer" }}>
                            <X size={24} />
                        </button>
                    </div>
                    <CartPanel isMobile />
                </div>
            )}

            {/* Held Orders Drawer */}
            {showHeldDrawer && (
                <div className="modal-overlay" onClick={() => setShowHeldDrawer(false)}>
                    <div className="glass-card modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 420 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
                            <h2 style={{ fontSize: 18, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}>
                                <PauseCircle size={20} style={{ color: "#f59e0b" }} /> Held Orders ({heldOrders.length})
                            </h2>
                            <button onClick={() => setShowHeldDrawer(false)} style={{ background: "transparent", border: "none", color: "var(--text-muted)", cursor: "pointer" }}><X size={20} /></button>
                        </div>
                        {heldOrders.length === 0 ? (
                            <p style={{ textAlign: "center", color: "var(--text-muted)", padding: 40 }}>No held orders</p>
                        ) : (
                            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                                {heldOrders.map((held) => (
                                    <div key={held.id} style={{ padding: 16, borderRadius: "var(--radius-md)", border: "1px solid var(--border-glass)", background: "var(--bg-secondary)" }}>
                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                                            <div>
                                                <p style={{ fontWeight: 600 }}>{held.cart.length} item{held.cart.length > 1 ? "s" : ""}</p>
                                                <p style={{ fontSize: 12, color: "var(--text-muted)" }}>Held at {held.time}</p>
                                            </div>
                                            <p style={{ fontWeight: 700, color: "var(--accent-secondary)", fontSize: 18 }}>{formatCurrency(held.total)}</p>
                                        </div>
                                        <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 10 }}>
                                            {held.cart.map(i => `${i.product.name} ×${i.quantity}`).join(", ")}
                                        </p>
                                        <div style={{ display: "flex", gap: 8 }}>
                                            <button className="btn-primary" onClick={() => handleRecallOrder(held.id)} style={{ flex: 1, padding: "10px" }}>
                                                <PlayCircle size={14} /> Recall
                                            </button>
                                            <button className="btn-danger" onClick={() => handleDeleteHeld(held.id)} style={{ padding: "10px", flexShrink: 0 }}>
                                                <Trash2 size={14} />
                                            </button>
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
