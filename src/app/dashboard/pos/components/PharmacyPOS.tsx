"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { auth, db } from "@/lib/firebase/config";
import { collection, query, where, getDocs, writeBatch, doc } from "firebase/firestore";
import { formatCurrency, calculateGST, generateInvoiceNo } from "@/lib/utils";
import type { Product, CartItem, Store, GSTRate } from "@/lib/types";
import { getPrinterService } from "@/lib/bluetooth/BluetoothPrinterService";
import { formatInvoice } from "@/lib/bluetooth/PrinterUtility";
import {
    Search, Plus, Minus, Trash2, ShoppingCart, Printer, Bluetooth,
    Loader2, Zap, CreditCard, Banknote, SmartphoneNfc, CheckCircle,
    ReceiptText, AlertTriangle, ScanLine, X, Pill,
} from "lucide-react";
import { toast } from "sonner";

interface PharmacyPOSProps {
    store: Store;
}

interface PharmacyCartItem extends CartItem {
    batchNumber?: string;
    expiryDate?: string;
    expiryWarning?: boolean;
}

export default function PharmacyPOS({ store }: PharmacyPOSProps) {
    const [medicines, setMedicines] = useState<Product[]>([]);
    const [cart, setCart] = useState<PharmacyCartItem[]>([]);
    const [search, setSearch] = useState("");
    const [barcodeInput, setBarcodeInput] = useState("");
    const [loading, setLoading] = useState(true);
    const [charging, setCharging] = useState(false);
    const [printerConnected, setPrinterConnected] = useState(false);
    const [activeCategory, setActiveCategory] = useState("All");
    const [categories, setCategories] = useState<string[]>([]);

    const [custPhone, setCustPhone] = useState("");
    const [custName, setCustName] = useState("");
    const [isExistingCust, setIsExistingCust] = useState(false);
    const [paymentMethod, setPaymentMethod] = useState<"cash" | "upi" | "card">("cash");
    const [discountAmount, setDiscountAmount] = useState(0);

    const scanRef = useRef<HTMLInputElement>(null);

    const today = new Date();
    const thirtyDaysFromNow = new Date();
    thirtyDaysFromNow.setDate(today.getDate() + 30);

    function isExpiring(expiryDate?: string | null): boolean {
        if (!expiryDate) return false;
        const d = new Date(expiryDate);
        return d <= thirtyDaysFromNow;
    }

    function isExpired(expiryDate?: string | null): boolean {
        if (!expiryDate) return false;
        return new Date(expiryDate) < today;
    }

    const loadMedicines = useCallback(async () => {
        try {
            const q = query(
                collection(db, "products"),
                where("store_id", "==", store.id),
                where("is_available", "==", true)
            );
            const snap = await getDocs(q);
            const data = snap.docs.map(d => ({ id: d.id, ...d.data() })) as Product[];
            setMedicines(data);
            setCategories(["All", ...new Set(data.map(m => m.category))]);
        } catch (err) {
            console.error("Failed to load medicines", err);
        } finally {
            setLoading(false);
        }
    }, [store.id]);

    useEffect(() => { loadMedicines(); }, [loadMedicines]);
    useEffect(() => { scanRef.current?.focus(); }, [loading]);

    const filtered = medicines.filter(m => {
        const matchesSearch =
            m.name.toLowerCase().includes(search.toLowerCase()) ||
            (m.barcode && m.barcode.includes(search)) ||
            (m.manufacturer && m.manufacturer.toLowerCase().includes(search.toLowerCase()));
        const matchesCat = activeCategory === "All" || m.category === activeCategory;
        return matchesSearch && matchesCat;
    });

    function handleBarcodeScan(e: React.KeyboardEvent<HTMLInputElement>) {
        if (e.key === "Enter" && barcodeInput.trim()) {
            const code = barcodeInput.trim();
            const med = medicines.find(m => m.barcode === code);
            if (med) {
                addToCart(med);
                toast.success(`💊 "${med.name}" scanned`);
            } else {
                toast.error(`No medicine for barcode: ${code}`);
            }
            setBarcodeInput("");
        }
    }

    function addToCart(med: Product) {
        const expiryWarning = isExpiring(med.expiry_date);
        const expired = isExpired(med.expiry_date);

        if (expired) {
            toast.error(`⛔ "${med.name}" is EXPIRED! (${med.expiry_date})`);
            return;
        }
        if (expiryWarning) {
            toast.warning(`⚠️ "${med.name}" expires on ${med.expiry_date}`);
        }

        setCart(prev => {
            const existing = prev.find(i => i.product.id === med.id);
            if (existing) return prev.map(i => i.product.id === med.id ? { ...i, quantity: i.quantity + 1 } : i);
            return [...prev, {
                product: med,
                quantity: 1,
                batchNumber: med.batch_number || "",
                expiryDate: med.expiry_date || "",
                expiryWarning,
            }];
        });
    }

    function updateQty(id: string, delta: number) {
        setCart(prev => prev.map(i => i.product.id === id ? { ...i, quantity: Math.max(0, i.quantity + delta) } : i).filter(i => i.quantity > 0));
    }

    function removeFromCart(id: string) {
        setCart(prev => prev.filter(i => i.product.id !== id));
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
                    setCustName(cSnap.docs[0].data().name || "");
                    setIsExistingCust(true);
                    toast.success(`Welcome back, ${cSnap.docs[0].data().name}!`);
                } else {
                    setCustName(""); setIsExistingCust(false);
                }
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
                return {
                    product_id: item.product.id, product_name: item.product.name,
                    quantity: item.quantity, unit_price: item.product.price,
                    gst_rate: item.product.gst_rate, gst_amount: calc.gstAmount, total: calc.total,
                    batch_number: item.batchNumber || item.product.batch_number || null,
                    expiry_date: item.expiryDate || item.product.expiry_date || null,
                };
            });

            batch.set(orderRef, {
                store_id: store.id, table_id: "POS", status: "paid",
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

            await batch.commit();
            toast.success(`✅ Bill #${order_number} — ${formatCurrency(grandTotal)}`);
            setCart([]); setCustPhone(""); setCustName(""); setIsExistingCust(false); setDiscountAmount(0);
            scanRef.current?.focus();
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Charge failed");
        }
        setCharging(false);
    }

    if (loading) return (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "60vh" }}>
            <Loader2 size={28} className="animate-spin" style={{ color: "#ef4444" }} />
        </div>
    );

    // Expiry alerts
    const expiringItems = medicines.filter(m => !isExpired(m.expiry_date) && isExpiring(m.expiry_date));
    const expiredItems = medicines.filter(m => isExpired(m.expiry_date));

    return (
        <div className="animate-fade-in">
            <div className="page-header">
                <div>
                    <h1 className="page-title">💊 Pharmacy POS</h1>
                    <p style={{ color: "var(--text-muted)", fontSize: 14 }}>Scan medicines • Batch & expiry tracking</p>
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    {(expiredItems.length > 0 || expiringItems.length > 0) && (
                        <div style={{ display: "flex", gap: 6 }}>
                            {expiredItems.length > 0 && (
                                <span style={{ padding: "6px 12px", borderRadius: 20, background: "rgba(239,68,68,0.15)", color: "#ef4444", fontSize: 12, fontWeight: 700, border: "1px solid #ef444430" }}>
                                    ⛔ {expiredItems.length} Expired
                                </span>
                            )}
                            {expiringItems.length > 0 && (
                                <span style={{ padding: "6px 12px", borderRadius: 20, background: "rgba(245,158,11,0.15)", color: "#f59e0b", fontSize: 12, fontWeight: 700, border: "1px solid #f59e0b30" }}>
                                    ⚠️ {expiringItems.length} Expiring
                                </span>
                            )}
                        </div>
                    )}
                    <button className={printerConnected ? "btn-success" : "btn-secondary"}
                        onClick={async () => {
                            try {
                                const c = await getPrinterService().connect();
                                setPrinterConnected(c);
                                toast[c ? "success" : "error"](c ? "Printer connected" : "Connection failed");
                            } catch { toast.error("Bluetooth not available."); }
                        }}>
                        <Bluetooth size={16} /> {printerConnected ? "Connected" : "Printer"}
                    </button>
                </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 380px", gap: 20, height: "calc(100vh - 180px)" }}>
                {/* LEFT */}
                <div style={{ display: "flex", flexDirection: "column", gap: 16, overflow: "hidden" }}>
                    {/* Barcode Scanner */}
                    <div className="glass-card" style={{ padding: 20 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, color: "#ef4444", fontWeight: 600, fontSize: 14 }}>
                            <ScanLine size={16} /> Medicine Barcode Scanner
                        </div>
                        <div style={{ position: "relative" }}>
                            <ScanLine size={16} style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "#ef4444" }} />
                            <input
                                ref={scanRef}
                                type="text"
                                className="input-field"
                                placeholder="Scan medicine barcode — press Enter"
                                value={barcodeInput}
                                onChange={e => setBarcodeInput(e.target.value)}
                                onKeyDown={handleBarcodeScan}
                                style={{ paddingLeft: 40, borderColor: "#ef444430", background: "#ef444408" }}
                            />
                        </div>
                    </div>

                    {/* Search + Category */}
                    <div className="glass-card" style={{ padding: 20, flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
                        <div style={{ position: "relative", marginBottom: 12 }}>
                            <Search size={14} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#64748b" }} />
                            <input className="input-field" placeholder="Search medicine name, manufacturer..." value={search} onChange={e => setSearch(e.target.value)} style={{ paddingLeft: 36, fontSize: 13 }} />
                        </div>

                        {/* Category tabs */}
                        <div style={{ display: "flex", gap: 6, overflowX: "auto", scrollbarWidth: "none", marginBottom: 14, paddingBottom: 4 }}>
                            {categories.map(cat => (
                                <button key={cat} onClick={() => setActiveCategory(cat)} style={{
                                    padding: "5px 14px", borderRadius: 20, fontSize: 12, fontWeight: 500, whiteSpace: "nowrap",
                                    background: activeCategory === cat ? "#ef4444" : "transparent",
                                    color: activeCategory === cat ? "white" : "var(--text-secondary)",
                                    border: activeCategory === cat ? "1px solid #ef4444" : "1px solid var(--border-glass)",
                                    cursor: "pointer",
                                }}>
                                    {cat}
                                </button>
                            ))}
                        </div>

                        {/* Medicine list */}
                        <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8 }}>
                            {filtered.map(med => {
                                const expired = isExpired(med.expiry_date);
                                const expiring = isExpiring(med.expiry_date);
                                const qtyInCart = cart.find(i => i.product.id === med.id)?.quantity || 0;
                                return (
                                    <div key={med.id} onClick={() => !expired && addToCart(med)} style={{
                                        padding: "12px 14px", borderRadius: 10, cursor: expired ? "not-allowed" : "pointer",
                                        border: expired ? "1px solid #ef444440" : expiring ? "1px solid #f59e0b40" : qtyInCart > 0 ? "1px solid #ef444460" : "1px solid var(--border-glass)",
                                        background: expired ? "rgba(239,68,68,0.04)" : expiring ? "rgba(245,158,11,0.04)" : qtyInCart > 0 ? "rgba(239,68,68,0.06)" : "var(--bg-secondary)",
                                        opacity: expired ? 0.6 : 1,
                                    }}>
                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start" }}>
                                            <div>
                                                <p style={{ fontWeight: 600, fontSize: 14 }}>{med.name}</p>
                                                <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
                                                    {med.manufacturer || med.category}
                                                    {med.batch_number && ` · Batch: ${med.batch_number}`}
                                                </p>
                                                {med.expiry_date && (
                                                    <p style={{ fontSize: 11, fontWeight: 600, color: expired ? "#ef4444" : expiring ? "#f59e0b" : "var(--text-muted)" }}>
                                                        {expired ? "⛔ EXPIRED" : expiring ? "⚠️ Exp:" : "Exp:"} {med.expiry_date}
                                                    </p>
                                                )}
                                            </div>
                                            <div style={{ textAlign: "right" }}>
                                                <p style={{ fontWeight: 700, color: "#ef4444", fontSize: 16 }}>{formatCurrency(med.price)}</p>
                                                <p style={{ fontSize: 11, color: "var(--text-muted)" }}>Stock: {med.stock}</p>
                                                {qtyInCart > 0 && <p style={{ fontSize: 11, color: "#ef4444", fontWeight: 700 }}>×{qtyInCart} added</p>}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>

                {/* RIGHT — Cart */}
                <div className="glass-card" style={{ display: "flex", flexDirection: "column", overflow: "hidden" }}>
                    <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--border-glass)", display: "flex", alignItems: "center", gap: 8 }}>
                        <Pill size={18} style={{ color: "#ef4444" }} />
                        <span style={{ fontWeight: 600 }}>Prescription Bill ({cartCount})</span>
                    </div>

                    <div style={{ flex: 1, overflowY: "auto", padding: 16 }}>
                        {cart.length === 0 ? (
                            <div style={{ textAlign: "center", padding: "40px 0", color: "var(--text-muted)" }}>
                                <ShoppingCart size={40} style={{ marginBottom: 8, opacity: 0.3 }} />
                                <p>Scan or click medicine to add</p>
                            </div>
                        ) : cart.map(({ product, quantity, batchNumber, expiryDate, expiryWarning }) => (
                            <div key={product.id} style={{
                                padding: "12px 14px", borderRadius: 10, marginBottom: 8,
                                border: expiryWarning ? "1px solid #f59e0b40" : "1px solid var(--border-glass)",
                                background: expiryWarning ? "rgba(245,158,11,0.04)" : "transparent",
                            }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", marginBottom: 8 }}>
                                    <div>
                                        <p style={{ fontWeight: 600, fontSize: 13 }}>{product.name}</p>
                                        {batchNumber && <p style={{ fontSize: 11, color: "var(--text-muted)" }}>Batch: {batchNumber}</p>}
                                        {expiryDate && (
                                            <p style={{ fontSize: 11, color: expiryWarning ? "#f59e0b" : "var(--text-muted)" }}>
                                                {expiryWarning ? "⚠️ Exp:" : "Exp:"} {expiryDate}
                                            </p>
                                        )}
                                    </div>
                                    <p style={{ fontWeight: 700, color: "#ef4444" }}>{formatCurrency(product.price * quantity)}</p>
                                </div>
                                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                    <button className="cart-qty-btn" onClick={() => updateQty(product.id, -1)}><Minus size={12} /></button>
                                    <span style={{ minWidth: 20, textAlign: "center", fontWeight: 700, fontSize: 13 }}>{quantity}</span>
                                    <button className="cart-qty-btn" onClick={() => updateQty(product.id, 1)}><Plus size={12} /></button>
                                    <button className="cart-qty-btn" style={{ color: "var(--danger)", marginLeft: "auto" }} onClick={() => removeFromCart(product.id)}><Trash2 size={12} /></button>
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
                                <span style={{ color: "#ef4444", fontSize: 20 }}>{formatCurrency(grandTotal)}</span>
                            </div>

                            <div style={{ marginTop: 12, display: "flex", gap: 6 }}>
                                <div style={{ position: "relative", flex: 1 }}>
                                    <input type="tel" maxLength={10} placeholder="📱 Patient Mobile" className="input-field" style={{ fontSize: 13, padding: "8px 10px" }} value={custPhone} onChange={e => handlePhoneInput(e.target.value.replace(/\D/g, ""))} />
                                    {isExistingCust && <CheckCircle size={14} style={{ position: "absolute", right: 8, top: 10, color: "var(--success)" }} />}
                                </div>
                                {(custPhone.length === 10 || custName) && (
                                    <input type="text" placeholder="Patient Name" className="input-field" style={{ fontSize: 13, padding: "8px 10px", flex: 1 }} value={custName} onChange={e => setCustName(e.target.value)} disabled={isExistingCust} />
                                )}
                            </div>

                            <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
                                {(["cash", "upi", "card"] as const).map(m => (
                                    <button key={m} onClick={() => setPaymentMethod(m)} style={{
                                        flex: 1, padding: "8px 4px", borderRadius: 6, border: paymentMethod === m ? "2px solid #ef4444" : "1px solid var(--border-glass)",
                                        background: paymentMethod === m ? "#ef444415" : "transparent",
                                        color: "var(--text-primary)", cursor: "pointer", fontSize: 12, fontWeight: 600,
                                        display: "flex", alignItems: "center", justifyContent: "center", gap: 4,
                                    }}>
                                        {m === "cash" ? <Banknote size={13} /> : m === "upi" ? <SmartphoneNfc size={13} /> : <CreditCard size={13} />}
                                        {m.toUpperCase()}
                                    </button>
                                ))}
                            </div>

                            <button className="btn-primary" onClick={handleCharge} disabled={charging} style={{ width: "100%", marginTop: 12, padding: "14px", fontSize: 15, background: "#ef4444", borderColor: "#ef4444" }}>
                                {charging ? <Loader2 size={18} className="animate-spin" /> : <><Zap size={16} /> Charge {formatCurrency(grandTotal)}</>}
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
