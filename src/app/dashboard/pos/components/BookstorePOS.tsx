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
    ReceiptText, BookOpen, Filter, X, ScanLine, User, Camera,
} from "lucide-react";
import { toast } from "sonner";

interface BookstorePOSProps {
    store: Store;
}

export default function BookstorePOS({ store }: BookstorePOSProps) {
    const [books, setBooks] = useState<Product[]>([]);
    const [cart, setCart] = useState<CartItem[]>([]);
    const [search, setSearch] = useState("");
    const [isbnInput, setIsbnInput] = useState("");
    const [loading, setLoading] = useState(true);
    const [charging, setCharging] = useState(false);
    const [printerConnected, setPrinterConnected] = useState(false);

    // Filters
    const [authorFilter, setAuthorFilter] = useState("All");
    const [genreFilter, setGenreFilter] = useState("All");
    const [publisherFilter, setPublisherFilter] = useState("All");
    const [showFilters, setShowFilters] = useState(false);

    // CRM
    const [custPhone, setCustPhone] = useState("");
    const [custName, setCustName] = useState("");
    const [isExistingCust, setIsExistingCust] = useState(false);
    const [paymentMethod, setPaymentMethod] = useState<"cash" | "upi" | "card">("cash");
    const [discountAmount, setDiscountAmount] = useState(0);

    const isbnRef = useRef<HTMLInputElement>(null);

    // Camera scanner state
    const [cameraOpen, setCameraOpen] = useState(false);
    const [cameraError, setCameraError] = useState("");
    const [lastScanned, setLastScanned] = useState("");
    const videoRef = useRef<HTMLVideoElement>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const scanningRef = useRef(false);
    const animFrameRef = useRef<number>(0);

    const loadBooks = useCallback(async () => {
        try {
            const q = query(
                collection(db, "products"),
                where("store_id", "==", store.id),
                where("is_available", "==", true)
            );
            const snap = await getDocs(q);
            const data = snap.docs.map(d => ({ id: d.id, ...d.data() })) as Product[];
            setBooks(data);
        } catch (err) {
            console.error("Failed to load books", err);
        } finally {
            setLoading(false);
        }
    }, [store.id]);

    useEffect(() => { loadBooks(); }, [loadBooks]);
    useEffect(() => { isbnRef.current?.focus(); }, [loading]);

    // ─── Camera Barcode Scanner ─────────────────────────────
    async function openCamera() {
        setCameraError("");
        setLastScanned("");
        setCameraOpen(true);

        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } }
            });
            streamRef.current = stream;

            // Wait a tick for the video element to mount
            setTimeout(() => {
                if (videoRef.current) {
                    videoRef.current.srcObject = stream;
                    videoRef.current.play();
                    scanningRef.current = true;
                    startBarcodeDetection();
                }
            }, 100);
        } catch (err) {
            setCameraError("Camera access denied. Please allow camera permission in your browser settings.");
            console.error("Camera error:", err);
        }
    }

    function closeCamera() {
        scanningRef.current = false;
        if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
        if (streamRef.current) {
            streamRef.current.getTracks().forEach(t => t.stop());
            streamRef.current = null;
        }
        setCameraOpen(false);
        setCameraError("");
    }

    function startBarcodeDetection() {
        if (!("BarcodeDetector" in window)) {
            setCameraError("BarcodeDetector API not supported. Use Chrome or Edge (Android recommended). You can still type the ISBN manually.");
            return;
        }

        const detector = new (window as any).BarcodeDetector({
            formats: ["ean_13", "ean_8", "code_128", "code_39", "qr_code", "upc_a", "upc_e"]
        });

        const detect = async () => {
            if (!scanningRef.current || !videoRef.current) return;
            try {
                const barcodes = await detector.detect(videoRef.current);
                if (barcodes.length > 0) {
                    const code = barcodes[0].rawValue;
                    setLastScanned(code);
                    handleScannedCode(code);
                    return;
                }
            } catch { /* keep scanning */ }
            if (scanningRef.current) {
                animFrameRef.current = requestAnimationFrame(detect);
            }
        };

        if (videoRef.current && videoRef.current.readyState >= 2) {
            detect();
        } else if (videoRef.current) {
            videoRef.current.onloadeddata = () => detect();
        }
    }

    function handleScannedCode(code: string) {
        const book = books.find(b => b.isbn === code || b.barcode === code);
        if (book) {
            addToCart(book);
            toast.success(`📚 "${book.name}" scanned via camera!`);
        } else {
            toast.error(`No book found for scanned code: ${code}`);
        }
        closeCamera();
    }

    // Cleanup camera on unmount
    useEffect(() => {
        return () => {
            scanningRef.current = false;
            if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
            if (streamRef.current) {
                streamRef.current.getTracks().forEach(t => t.stop());
            }
        };
    }, []);

    // Derived filter lists
    const authors = ["All", ...new Set(books.map(b => b.author || "Unknown"))];
    const genres = ["All", ...new Set(books.map(b => b.genre || b.category))];
    const publishers = ["All", ...new Set(books.map(b => b.publisher || "Unknown"))];

    const filtered = books.filter(b => {
        const matchesSearch =
            b.name.toLowerCase().includes(search.toLowerCase()) ||
            (b.isbn && b.isbn.includes(search)) ||
            (b.author && b.author.toLowerCase().includes(search.toLowerCase()));
        const matchesAuthor = authorFilter === "All" || b.author === authorFilter;
        const matchesGenre = genreFilter === "All" || b.genre === genreFilter || b.category === genreFilter;
        const matchesPublisher = publisherFilter === "All" || b.publisher === publisherFilter;
        return matchesSearch && matchesAuthor && matchesGenre && matchesPublisher;
    });

    function handleIsbnScan(e: React.KeyboardEvent<HTMLInputElement>) {
        if (e.key === "Enter" && isbnInput.trim()) {
            const isbn = isbnInput.trim();
            const book = books.find(b => b.isbn === isbn || b.barcode === isbn);
            if (book) {
                addToCart(book);
                toast.success(`📚 "${book.name}" added`);
            } else {
                toast.error(`No book found for ISBN: ${isbn}`);
            }
            setIsbnInput("");
        }
    }

    function addToCart(book: Product) {
        setCart(prev => {
            const existing = prev.find(i => i.product.id === book.id);
            if (existing) return prev.map(i => i.product.id === book.id ? { ...i, quantity: i.quantity + 1 } : i);
            return [...prev, { product: book, quantity: 1 }];
        });
    }

    function updateQty(id: string, delta: number) {
        setCart(prev => prev.map(i => i.product.id === id ? { ...i, quantity: Math.max(0, i.quantity + delta) } : i).filter(i => i.quantity > 0));
    }

    function removeFromCart(id: string) {
        setCart(prev => prev.filter(i => i.product.id !== id));
    }

    // Totals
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
        if (phone.length === 10 && store) {
            try {
                const cQ = query(collection(db, "customers"), where("store_id", "==", store.id), where("phone", "==", phone));
                const cSnap = await getDocs(cQ);
                if (!cSnap.empty) {
                    const cData = cSnap.docs[0].data();
                    setCustName(cData.name || "");
                    setIsExistingCust(true);
                    toast.success(`Welcome back, ${cData.name}! 📚`);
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

            if (custPhone && custName) {
                const custRef = doc(collection(db, "customers"), `${store.id}_${custPhone}`);
                batch.set(custRef, {
                    store_id: store.id, phone: custPhone, name: custName,
                    loyalty_points: Math.floor(grandTotal / 10),
                    total_spent: grandTotal, total_orders: 1,
                    last_visit: new Date().toISOString()
                }, { merge: true });
            }

            await batch.commit();
            toast.success(`✅ Bill #${order_number} — ${formatCurrency(grandTotal)}`);

            if (printerConnected) {
                try {
                    const printData = formatInvoice({
                        store, invoice: { id: invoiceRef.id, ...invoiceData } as any,
                        items: orderItems.map((oi, idx) => ({ ...oi, id: `temp-${idx}`, order_id: orderRef.id })) as any,
                        tableId: "POS",
                    });
                    await getPrinterService().print(printData);
                    toast.success("🖨️ Receipt printed!");
                } catch { toast.error("Print failed."); }
            }

            setCart([]); setCustPhone(""); setCustName(""); setIsExistingCust(false); setDiscountAmount(0);
            isbnRef.current?.focus();
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Charge failed");
        }
        setCharging(false);
    }

    if (loading) return (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "60vh" }}>
            <Loader2 size={28} className="animate-spin" style={{ color: "var(--accent-primary)" }} />
        </div>
    );

    return (
        <div className="animate-fade-in">
            <div className="page-header">
                <div>
                    <h1 className="page-title">📚 Bookstore POS</h1>
                    <p style={{ color: "var(--text-muted)", fontSize: 14 }}>Scan ISBN or search books • Press Enter to scan</p>
                </div>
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

            {/* Camera Scanner Modal */}
            {cameraOpen && (
                <div style={{
                    position: "fixed", inset: 0, zIndex: 100,
                    background: "rgba(0,0,0,0.9)",
                    display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
                }}>
                    <div style={{ position: "relative", width: "100%", maxWidth: 500 }}>
                        {/* Close button */}
                        <button onClick={closeCamera} style={{
                            position: "absolute", top: -50, right: 16, zIndex: 101,
                            background: "rgba(255,255,255,0.15)", border: "none",
                            borderRadius: "50%", width: 40, height: 40,
                            color: "white", cursor: "pointer",
                            display: "flex", alignItems: "center", justifyContent: "center",
                        }}>
                            <X size={24} />
                        </button>

                        {/* Video feed */}
                        <div style={{ position: "relative", borderRadius: 16, overflow: "hidden", border: "2px solid #8b5cf6" }}>
                            <video
                                ref={videoRef}
                                playsInline
                                muted
                                style={{ width: "100%", height: "auto", display: "block" }}
                            />
                            {/* Scan overlay lines */}
                            <div style={{
                                position: "absolute", inset: 0,
                                display: "flex", alignItems: "center", justifyContent: "center",
                                pointerEvents: "none",
                            }}>
                                <div style={{
                                    width: "70%", height: 3, background: "#8b5cf6",
                                    borderRadius: 2, opacity: 0.8,
                                    animation: "scanLine 2s ease-in-out infinite",
                                }} />
                            </div>
                            {/* Corner markers */}
                            <div style={{ position: "absolute", top: 20, left: 20, width: 30, height: 30, borderTop: "3px solid #8b5cf6", borderLeft: "3px solid #8b5cf6", borderRadius: "4px 0 0 0" }} />
                            <div style={{ position: "absolute", top: 20, right: 20, width: 30, height: 30, borderTop: "3px solid #8b5cf6", borderRight: "3px solid #8b5cf6", borderRadius: "0 4px 0 0" }} />
                            <div style={{ position: "absolute", bottom: 20, left: 20, width: 30, height: 30, borderBottom: "3px solid #8b5cf6", borderLeft: "3px solid #8b5cf6", borderRadius: "0 0 0 4px" }} />
                            <div style={{ position: "absolute", bottom: 20, right: 20, width: 30, height: 30, borderBottom: "3px solid #8b5cf6", borderRight: "3px solid #8b5cf6", borderRadius: "0 0 4px 0" }} />
                        </div>

                        <p style={{ textAlign: "center", color: "white", fontSize: 14, marginTop: 16, fontWeight: 500 }}>
                            📷 Point camera at the barcode
                        </p>

                        {cameraError && (
                            <div style={{
                                marginTop: 14, padding: "12px 16px", borderRadius: 10,
                                background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.3)",
                                color: "#fca5a5", fontSize: 13, textAlign: "center",
                            }}>
                                ⚠️ {cameraError}
                            </div>
                        )}

                        {lastScanned && (
                            <div style={{
                                marginTop: 10, padding: "8px 14px", borderRadius: 8,
                                background: "rgba(34,197,94,0.15)", border: "1px solid rgba(34,197,94,0.3)",
                                color: "#86efac", fontSize: 13, textAlign: "center",
                            }}>
                                ✅ Scanned: {lastScanned}
                            </div>
                        )}
                    </div>

                    <style>{`
                        @keyframes scanLine {
                            0%, 100% { transform: translateY(-60px); opacity: 0.4; }
                            50% { transform: translateY(60px); opacity: 1; }
                        }
                    `}</style>
                </div>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "1fr 380px", gap: 20, height: "calc(100vh - 180px)" }}>
                {/* LEFT PANEL */}
                <div style={{ display: "flex", flexDirection: "column", gap: 16, overflow: "hidden" }}>
                    {/* ISBN Scanner Input + Camera Button */}
                    <div className="glass-card" style={{ padding: 20 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, color: "#8b5cf6", fontWeight: 600, fontSize: 14 }}>
                            <ScanLine size={16} /> ISBN / Barcode Scanner
                        </div>
                        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                            <div style={{ position: "relative", flex: 1 }}>
                                <ScanLine size={16} style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "#8b5cf6" }} />
                                <input
                                    ref={isbnRef}
                                    type="text"
                                    className="input-field"
                                    placeholder="Scan barcode or type ISBN → Enter"
                                    value={isbnInput}
                                    onChange={e => setIsbnInput(e.target.value)}
                                    onKeyDown={handleIsbnScan}
                                    style={{ paddingLeft: 40, borderColor: "#8b5cf640", background: "#8b5cf608" }}
                                />
                            </div>
                            {/* Camera Scanner Button */}
                            <button
                                onClick={openCamera}
                                title="Open camera to scan barcode"
                                style={{
                                    padding: "10px 16px", borderRadius: 10,
                                    background: "linear-gradient(135deg, #8b5cf6, #7c3aed)",
                                    border: "none", color: "white", cursor: "pointer",
                                    display: "flex", alignItems: "center", gap: 6,
                                    fontWeight: 600, fontSize: 13, whiteSpace: "nowrap",
                                    boxShadow: "0 2px 8px rgba(139,92,246,0.3)",
                                    transition: "all 0.15s",
                                }}
                            >
                                <Camera size={18} /> Scan
                            </button>
                        </div>
                    </div>

                    {/* Search & Filters */}
                    <div className="glass-card" style={{ padding: 20, flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
                        <div style={{ display: "flex", gap: 10, marginBottom: 14, alignItems: "center" }}>
                            <div style={{ flex: 1, position: "relative" }}>
                                <Search size={14} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#64748b" }} />
                                <input
                                    className="input-field"
                                    placeholder="Search books, author, title..."
                                    value={search}
                                    onChange={e => setSearch(e.target.value)}
                                    style={{ paddingLeft: 36, fontSize: 13 }}
                                />
                            </div>
                            <button className="btn-secondary" onClick={() => setShowFilters(!showFilters)} style={{ padding: "8px 14px", fontSize: 13 }}>
                                <Filter size={14} /> Filters
                            </button>
                        </div>

                        {/* Filter dropdowns */}
                        {showFilters && (
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 14 }}>
                                <div>
                                    <label style={{ fontSize: 11, color: "var(--text-muted)", display: "block", marginBottom: 4 }}>Author</label>
                                    <select className="input-field" value={authorFilter} onChange={e => setAuthorFilter(e.target.value)} style={{ fontSize: 12 }}>
                                        {authors.map(a => <option key={a}>{a}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label style={{ fontSize: 11, color: "var(--text-muted)", display: "block", marginBottom: 4 }}>Genre</label>
                                    <select className="input-field" value={genreFilter} onChange={e => setGenreFilter(e.target.value)} style={{ fontSize: 12 }}>
                                        {genres.map(g => <option key={g}>{g}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label style={{ fontSize: 11, color: "var(--text-muted)", display: "block", marginBottom: 4 }}>Publisher</label>
                                    <select className="input-field" value={publisherFilter} onChange={e => setPublisherFilter(e.target.value)} style={{ fontSize: 12 }}>
                                        {publishers.map(p => <option key={p}>{p}</option>)}
                                    </select>
                                </div>
                            </div>
                        )}

                        {/* Book list */}
                        <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8 }}>
                            {filtered.length === 0 ? (
                                <div style={{ textAlign: "center", padding: 40, color: "var(--text-muted)" }}>
                                    <BookOpen size={40} style={{ marginBottom: 8, opacity: 0.3 }} />
                                    <p>No books found</p>
                                </div>
                            ) : filtered.map(book => {
                                const qtyInCart = cart.find(i => i.product.id === book.id)?.quantity || 0;
                                return (
                                    <div
                                        key={book.id}
                                        onClick={() => { addToCart(book); }}
                                        style={{
                                            display: "grid", gridTemplateColumns: "1fr auto", gap: 12,
                                            alignItems: "center", padding: "12px 14px",
                                            borderRadius: 10, cursor: "pointer",
                                            border: qtyInCart > 0 ? "1px solid #8b5cf660" : "1px solid var(--border-glass)",
                                            background: qtyInCart > 0 ? "#8b5cf608" : "var(--bg-secondary)",
                                            transition: "all 0.15s",
                                        }}
                                    >
                                        <div>
                                            <p style={{ fontWeight: 600, fontSize: 14 }}>{book.name}</p>
                                            <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
                                                {book.author || "Unknown Author"} · {book.genre || book.category}
                                                {book.isbn && <span> · ISBN: {book.isbn}</span>}
                                            </p>
                                            <p style={{ fontSize: 11, color: "var(--text-muted)" }}>Stock: {book.stock}</p>
                                        </div>
                                        <div style={{ textAlign: "right" }}>
                                            <p style={{ fontWeight: 700, color: "#8b5cf6", fontSize: 16 }}>{formatCurrency(book.price)}</p>
                                            {qtyInCart > 0 && (
                                                <span style={{ fontSize: 11, color: "#8b5cf6", fontWeight: 700 }}>×{qtyInCart} in cart</span>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>

                {/* RIGHT PANEL — Cart */}
                <div className="glass-card" style={{ display: "flex", flexDirection: "column", overflow: "hidden" }}>
                    <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--border-glass)", display: "flex", alignItems: "center", gap: 8 }}>
                        <ReceiptText size={18} style={{ color: "#8b5cf6" }} />
                        <span style={{ fontWeight: 600 }}>Bill ({cartCount} books)</span>
                    </div>

                    {/* Cart Items */}
                    <div style={{ flex: 1, overflowY: "auto", padding: 16 }}>
                        {cart.length === 0 ? (
                            <div style={{ textAlign: "center", padding: "40px 0", color: "var(--text-muted)" }}>
                                <ShoppingCart size={40} style={{ marginBottom: 8, opacity: 0.3 }} />
                                <p>Scan or click a book to add</p>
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
                                    <button className="cart-qty-btn" style={{ color: "var(--danger)" }} onClick={() => removeFromCart(product.id)}><Trash2 size={12} /></button>
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* Cart Summary */}
                    {cart.length > 0 && (
                        <div className="cart-summary">
                            <div className="cart-summary-row"><span>Subtotal</span><span>{formatCurrency(subtotal)}</span></div>
                            <div className="cart-summary-row"><span>GST</span><span>{formatCurrency(totalGST)}</span></div>
                            <div className="cart-summary-row" style={{ alignItems: "center" }}>
                                <span>Discount</span>
                                <input type="number" min="0" style={{ width: 70, padding: "4px 8px", background: "var(--bg-primary)", border: "1px solid var(--border-glass)", borderRadius: 4, color: "var(--text-primary)", textAlign: "right", fontSize: 13 }} value={discountAmount || ''} onChange={e => setDiscountAmount(Number(e.target.value))} placeholder="0" />
                            </div>
                            <div className="cart-summary-total">
                                <span>Total</span>
                                <span style={{ color: "#8b5cf6", fontSize: 20 }}>{formatCurrency(grandTotal)}</span>
                            </div>

                            {/* CRM */}
                            <div style={{ marginTop: 12, display: "flex", gap: 6 }}>
                                <div style={{ position: "relative", flex: 1 }}>
                                    <input type="tel" maxLength={10} placeholder="📱 Mobile" className="input-field" style={{ fontSize: 13, padding: "8px 10px" }} value={custPhone} onChange={e => handlePhoneInput(e.target.value.replace(/\D/g, ''))} />
                                    {isExistingCust && <CheckCircle size={14} style={{ position: "absolute", right: 8, top: 10, color: "var(--success)" }} />}
                                </div>
                                {(custPhone.length === 10 || custName) && (
                                    <input type="text" placeholder="Name" className="input-field" style={{ fontSize: 13, padding: "8px 10px", flex: 1 }} value={custName} onChange={e => setCustName(e.target.value)} disabled={isExistingCust} />
                                )}
                            </div>

                            {/* Payment */}
                            <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
                                {(["cash", "upi", "card"] as const).map(m => (
                                    <button key={m} onClick={() => setPaymentMethod(m)} style={{
                                        flex: 1, padding: "8px 4px", borderRadius: 6, border: paymentMethod === m ? "2px solid #8b5cf6" : "1px solid var(--border-glass)",
                                        background: paymentMethod === m ? "#8b5cf615" : "transparent",
                                        color: "var(--text-primary)", cursor: "pointer", fontSize: 12, fontWeight: 600,
                                        display: "flex", alignItems: "center", justifyContent: "center", gap: 4,
                                    }}>
                                        {m === "cash" ? <Banknote size={13} /> : m === "upi" ? <SmartphoneNfc size={13} /> : <CreditCard size={13} />}
                                        {m.toUpperCase()}
                                    </button>
                                ))}
                            </div>

                            <button className="btn-primary" onClick={handleCharge} disabled={charging} style={{ width: "100%", marginTop: 12, padding: "14px", fontSize: 15, background: "#8b5cf6", borderColor: "#8b5cf6" }}>
                                {charging ? <Loader2 size={18} className="animate-spin" /> : <><Zap size={16} /> Charge {formatCurrency(grandTotal)}</>}
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
