"use client";

import { useEffect, useState, use } from "react";
import { db } from "@/lib/firebase/config";
import { collection, query, where, getDocs } from "firebase/firestore";
import { formatCurrency, calculateGST } from "@/lib/utils";
import type { Product, Store, CartItem } from "@/lib/types";
import {
    ShoppingCart,
    Plus,
    Minus,
    Trash2,
    Send,
    Loader2,
    ChefHat,
    X,
    Menu as MenuIcon,
} from "lucide-react";
import { toast } from "sonner";

export default function CustomerMenuPage({
    params,
}: {
    params: Promise<{ store_slug: string; table_id: string }>;
}) {
    const resolvedParams = use(params);
    const { store_slug, table_id } = resolvedParams;

    const [store, setStore] = useState<Store | null>(null);
    const [products, setProducts] = useState<Product[]>([]);
    const [cart, setCart] = useState<CartItem[]>([]);
    const [categories, setCategories] = useState<string[]>([]);
    const [activeCategory, setActiveCategory] = useState("All");
    const [loading, setLoading] = useState(true);
    const [ordering, setOrdering] = useState(false);
    const [orderPlaced, setOrderPlaced] = useState(false);
    const [showCart, setShowCart] = useState(false);
    const [customerName, setCustomerName] = useState("");

    useEffect(() => {
        async function load() {
            try {
                const storeQ = query(collection(db, "stores"), where("slug", "==", store_slug));
                const storeSnap = await getDocs(storeQ);
                if (storeSnap.empty) { setLoading(false); return; }

                const storeData = { id: storeSnap.docs[0].id, ...storeSnap.docs[0].data() } as Store;
                setStore(storeData);

                const productsQ = query(
                    collection(db, "products"),
                    where("store_id", "==", storeData.id),
                    where("is_available", "==", true)
                );
                const productsSnap = await getDocs(productsQ);
                const prods = productsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Product[];
                prods.sort((a, b) => a.category.localeCompare(b.category));
                setProducts(prods);
                setCategories(["All", ...new Set(prods.map((p) => p.category))]);
            } catch (error) {
                console.error("Failed to load menu", error);
            } finally {
                setLoading(false);
            }
        }
        load();
    }, [store_slug]);

    const filtered = activeCategory === "All" ? products : products.filter((p) => p.category === activeCategory);

    function addToCart(product: Product) {
        setCart((prev) => {
            const existing = prev.find((i) => i.product.id === product.id);
            if (existing) return prev.map((i) => i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i);
            return [...prev, { product, quantity: 1 }];
        });
    }

    function updateQty(productId: string, delta: number) {
        setCart((prev) => prev.map((i) => i.product.id === productId ? { ...i, quantity: Math.max(0, i.quantity + delta) } : i).filter((i) => i.quantity > 0));
    }

    function removeFromCart(productId: string) {
        setCart((prev) => prev.filter((i) => i.product.id !== productId));
    }

    const cartCount = cart.reduce((s, i) => s + i.quantity, 0);

    let subtotal = 0;
    let totalGST = 0;
    cart.forEach((item) => {
        const calc = calculateGST(item.product.price, item.quantity, item.product.gst_rate);
        subtotal += calc.taxable;
        totalGST += calc.gstAmount;
    });
    const grandTotal = subtotal + totalGST;

    async function handlePlaceOrder() {
        if (!store || cart.length === 0) return;
        setOrdering(true);

        try {
            const { writeBatch, doc: fbDoc, collection: fbCollection } = await import("firebase/firestore");
            const batch = writeBatch(db);
            const orderRef = fbDoc(fbCollection(db, "orders"));
            const order_number = Math.floor(1000 + Math.random() * 9000);

            const items = cart.map((item) => {
                const calc = calculateGST(item.product.price, item.quantity, item.product.gst_rate);
                return {
                    product_id: item.product.id, product_name: item.product.name,
                    quantity: item.quantity, unit_price: item.product.price,
                    gst_rate: item.product.gst_rate, gst_amount: calc.gstAmount, total: calc.total,
                };
            });

            batch.set(orderRef, {
                store_id: store.id, table_id: decodeURIComponent(table_id),
                status: "pending", order_number, customer_name: customerName || null,
                subtotal, total_gst: totalGST, grand_total: grandTotal,
                items, created_at: new Date().toISOString()
            });

            await batch.commit();
            setOrderPlaced(true); setCart([]); setShowCart(false);
            toast.success("Order placed! The kitchen has been notified.");
        } catch (err: unknown) {
            const errorMessage = err instanceof Error ? err.message : "Failed to place order";
            toast.error(errorMessage);
        }
        setOrdering(false);
    }

    // Loading
    if (loading) {
        return (
            <div className="qr-page" style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
                <div style={{ padding: "16px 32px", borderRadius: 12, color: "#8B4513" }}>Loading menu...</div>
            </div>
        );
    }

    // Not found
    if (!store) {
        return (
            <div className="qr-page" style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh", textAlign: "center" }}>
                <div>
                    <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 8, color: "#8B4513" }}>Store Not Found</h1>
                    <p style={{ color: "#94a3b8" }}>The store &ldquo;{store_slug}&ldquo; doesn&apos;t exist.</p>
                </div>
            </div>
        );
    }

    // Order placed
    if (orderPlaced) {
        return (
            <div className="qr-page" style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: "100vh", textAlign: "center", padding: 24 }}>
                <div style={{ width: 80, height: 80, borderRadius: "50%", background: "rgba(34,197,94,0.12)", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 24 }}>
                    <ChefHat size={40} style={{ color: "#059669" }} />
                </div>
                <h1 style={{ fontSize: 28, fontWeight: 700, marginBottom: 8, color: "#8B4513" }}>Order Placed! 🎉</h1>
                <p style={{ color: "#94a3b8", maxWidth: 320, marginBottom: 32 }}>The kitchen has been notified. Your food is being prepared!</p>
                <button onClick={() => setOrderPlaced(false)} style={{ background: "linear-gradient(135deg, #c0792a, #8B4513)", color: "white", border: "none", padding: "14px 32px", borderRadius: 12, fontWeight: 600, cursor: "pointer", fontSize: 15 }}>
                    Order More
                </button>
            </div>
        );
    }

    return (
        <div className="qr-page">
            {/* Top Nav Bar */}
            <div className="qr-header">
                <div style={{ width: 36 }} />
                <div style={{ textAlign: "center" }}>
                    <p style={{ fontSize: 11, color: "#94a3b8", letterSpacing: 1, textTransform: "uppercase" }}>Welcome to</p>
                    <h1 style={{ fontSize: 20, fontWeight: 700, color: "#8B4513" }}>{store.name}</h1>
                </div>
                <button
                    className="qr-cart-btn"
                    onClick={() => setShowCart(true)}
                    style={{ position: "relative" }}
                >
                    <ShoppingCart size={22} />
                    {cartCount > 0 && (
                        <span className="qr-cart-badge">{cartCount}</span>
                    )}
                </button>
            </div>

            {/* Hero Banner */}
            <div className="qr-hero">
                <div className="qr-hero-content">
                    <h2>Easy Order<br />From Your Table!</h2>
                    <p>Browse our menu and order delicious food directly from your table.</p>
                    <span className="qr-table-badge">📍 Table: {decodeURIComponent(table_id)}</span>
                </div>
            </div>

            {/* Categories */}
            <div className="qr-categories">
                {categories.map((cat) => (
                    <button
                        key={cat}
                        className={`qr-cat-btn ${activeCategory === cat ? "active" : ""}`}
                        onClick={() => setActiveCategory(cat)}
                    >
                        {cat}
                    </button>
                ))}
            </div>

            {/* Menu Title */}
            <div style={{ padding: "0 20px", marginBottom: 16 }}>
                <h2 style={{ fontSize: 22, fontWeight: 700, color: "#8B4513", fontStyle: "italic" }}>Menu</h2>
            </div>

            {/* Products */}
            <div className="qr-products">
                {filtered.map((product) => {
                    const inCart = cart.find((i) => i.product.id === product.id);
                    return (
                        <div key={product.id} className="qr-product-card">
                            {/* Product Image Placeholder */}
                            <div className="qr-product-img">
                                <span style={{ fontSize: 32 }}>🍽️</span>
                            </div>
                            <div className="qr-product-details">
                                <h3>{product.name}</h3>
                                <p className="qr-product-price">{formatCurrency(product.price)}</p>
                                <p className="qr-product-cat">{product.category} · GST {product.gst_rate}%</p>
                                {inCart ? (
                                    <div className="qr-qty-row">
                                        <button className="qr-qty-btn" onClick={() => updateQty(product.id, -1)}><Minus size={14} /></button>
                                        <span style={{ fontWeight: 700, minWidth: 20, textAlign: "center" }}>{inCart.quantity}</span>
                                        <button className="qr-qty-btn" onClick={() => updateQty(product.id, 1)}><Plus size={14} /></button>
                                    </div>
                                ) : (
                                    <button className="qr-add-btn" onClick={() => addToCart(product)}>
                                        <ShoppingCart size={14} /> Add to Cart
                                    </button>
                                )}
                            </div>
                        </div>
                    );
                })}
                {filtered.length === 0 && (
                    <p style={{ color: "#94a3b8", textAlign: "center", padding: 40 }}>No items in this category.</p>
                )}
            </div>

            {/* Sticky Cart Bar */}
            {cartCount > 0 && !showCart && (
                <div className="qr-sticky-cart" onClick={() => setShowCart(true)}>
                    <div>
                        <span style={{ fontWeight: 700, color: "white" }}>{cartCount} item{cartCount > 1 ? "s" : ""}</span>
                        <span style={{ fontSize: 12, color: "rgba(255,255,255,0.7)", marginLeft: 8 }}>{formatCurrency(grandTotal)}</span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, color: "white", fontWeight: 600, fontSize: 14 }}>
                        View Cart <ShoppingCart size={16} />
                    </div>
                </div>
            )}

            {/* Cart Modal */}
            {showCart && (
                <div className="qr-modal-overlay" onClick={() => setShowCart(false)}>
                    <div className="qr-modal" onClick={(e) => e.stopPropagation()}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
                            <h2 style={{ fontSize: 18, fontWeight: 700, color: "#8B4513" }}>Your Order</h2>
                            <button onClick={() => setShowCart(false)} style={{ background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer" }}>
                                <X size={20} />
                            </button>
                        </div>

                        {cart.map((item) => (
                            <div key={item.product.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 0", borderBottom: "1px solid #f1f5f9" }}>
                                <div>
                                    <p style={{ fontWeight: 600, fontSize: 14, color: "#1e293b" }}>{item.product.name}</p>
                                    <p style={{ fontSize: 12, color: "#94a3b8" }}>{formatCurrency(item.product.price)} × {item.quantity}</p>
                                </div>
                                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                    <button className="qr-qty-btn" onClick={() => updateQty(item.product.id, -1)}><Minus size={14} /></button>
                                    <span style={{ minWidth: 20, textAlign: "center", fontWeight: 600 }}>{item.quantity}</span>
                                    <button className="qr-qty-btn" onClick={() => updateQty(item.product.id, 1)}><Plus size={14} /></button>
                                    <button onClick={() => removeFromCart(item.product.id)} style={{ background: "none", border: "none", color: "#ef4444", cursor: "pointer", padding: 4 }}><Trash2 size={14} /></button>
                                </div>
                            </div>
                        ))}

                        <div style={{ margin: "20px 0" }}>
                            <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Your Name (optional)</label>
                            <input
                                placeholder="Enter your name"
                                value={customerName}
                                onChange={(e) => setCustomerName(e.target.value)}
                                style={{ width: "100%", padding: "10px 14px", border: "1px solid #e2e8f0", borderRadius: 10, fontSize: 14, outline: "none", color: "#1e293b" }}
                            />
                        </div>

                        <div style={{ borderTop: "1px solid #e2e8f0", paddingTop: 16 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6, fontSize: 14, color: "#64748b" }}>
                                <span>Subtotal</span><span>{formatCurrency(subtotal)}</span>
                            </div>
                            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6, fontSize: 14, color: "#64748b" }}>
                                <span>GST</span><span>{formatCurrency(totalGST)}</span>
                            </div>
                            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 18, fontWeight: 700, marginTop: 8, color: "#8B4513" }}>
                                <span>Total</span><span>{formatCurrency(grandTotal)}</span>
                            </div>
                        </div>

                        <button
                            onClick={handlePlaceOrder}
                            disabled={ordering}
                            style={{
                                width: "100%", padding: 14, marginTop: 20,
                                background: "linear-gradient(135deg, #c0792a, #8B4513)",
                                color: "white", border: "none", borderRadius: 12,
                                fontWeight: 600, fontSize: 15, cursor: "pointer",
                                display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
                                opacity: ordering ? 0.7 : 1,
                            }}
                        >
                            {ordering ? <Loader2 size={18} className="animate-spin" /> : <><Send size={18} /> Place Order — {formatCurrency(grandTotal)}</>}
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
