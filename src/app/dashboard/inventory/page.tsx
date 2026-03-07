"use client";

import { useEffect, useState, useCallback } from "react";
import { auth, db } from "@/lib/firebase/config";
import { collection, query, where, getDocs, addDoc, updateDoc, deleteDoc, doc, orderBy } from "firebase/firestore";
import { formatCurrency } from "@/lib/utils";
import type { Product, GSTRate } from "@/lib/types";
import { useTenant } from "@/components/TenantProvider";
import {
    Plus,
    Search,
    Edit2,
    Trash2,
    X,
    Loader2,
    AlertTriangle,
    Package,
} from "lucide-react";
import { toast } from "sonner";

const GST_RATES: GSTRate[] = [5, 12, 18];

const emptyProduct = {
    name: "",
    category: "General",
    hsn_code: "",
    gst_rate: 5 as GSTRate,
    price: 0,
    stock: 0,
    low_stock_threshold: 10,
    is_available: true,
    batch_number: "",
    expiry_date: "",
};

export default function InventoryPage() {

    const [products, setProducts] = useState<Product[]>([]);
    const [search, setSearch] = useState("");
    const [loading, setLoading] = useState(true);
    const [storeId, setStoreId] = useState<string>("");
    const [showModal, setShowModal] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [form, setForm] = useState(emptyProduct);
    const [saving, setSaving] = useState(false);

    const { domainConfig } = useTenant();
    const showExpiry = domainConfig?.features.includes("expiry_tracking");

    const loadProducts = useCallback(async () => {
        const user = auth.currentUser;
        if (!user) return;

        try {
            const storeQ = query(collection(db, "stores"), where("owner_id", "==", user.uid));
            const storeSnap = await getDocs(storeQ);

            if (storeSnap.empty) return;
            const sId = storeSnap.docs[0].id;
            setStoreId(sId);

            const productsQ = query(
                collection(db, "products"),
                where("store_id", "==", sId)
            );
            const productsSnap = await getDocs(productsQ);

            const loadedProducts = productsSnap.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            })) as Product[];

            // Sort in memory (newest first)
            loadedProducts.sort((a, b) => {
                const dateA = a.created_at ? new Date(a.created_at).getTime() : 0;
                const dateB = b.created_at ? new Date(b.created_at).getTime() : 0;
                return dateB - dateA;
            });

            setProducts(loadedProducts);
        } catch (error) {
            console.error("Failed to load products", error);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadProducts();
    }, [loadProducts]);

    const filtered = products.filter(
        (p) =>
            p.name.toLowerCase().includes(search.toLowerCase()) ||
            p.hsn_code.includes(search) ||
            p.category.toLowerCase().includes(search.toLowerCase())
    );

    function openAdd() {
        setEditingId(null);
        setForm(emptyProduct);
        setShowModal(true);
    }

    function openEdit(product: Product) {
        setEditingId(product.id);
        setForm({
            name: product.name,
            category: product.category,
            hsn_code: product.hsn_code,
            gst_rate: product.gst_rate,
            price: product.price,
            stock: product.stock,
            low_stock_threshold: product.low_stock_threshold,
            is_available: product.is_available,
            batch_number: product.batch_number || "",
            expiry_date: product.expiry_date || "",
        });
        setShowModal(true);
    }

    async function handleSave(e: React.FormEvent) {
        e.preventDefault();
        setSaving(true);

        if (editingId) {
            try {
                const productRef = doc(db, "products", editingId);
                await updateDoc(productRef, form);
                toast.success("Product updated!");
            } catch (error: any) {
                toast.error(error.message);
            }
        } else {
            try {
                await addDoc(collection(db, "products"), {
                    ...form,
                    store_id: storeId,
                    created_at: new Date().toISOString()
                });
                toast.success("Product added!");
            } catch (error: any) {
                toast.error(error.message);
            }
        }

        setSaving(false);
        setShowModal(false);
        loadProducts();
    }

    async function handleDelete(id: string) {
        if (!confirm("Are you sure you want to delete this product?")) return;

        try {
            await deleteDoc(doc(db, "products", id));
            toast.success("Product deleted!");
            loadProducts();
        } catch (error: any) {
            toast.error(error.message);
        }
    }

    if (loading) {
        return (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "60vh" }}>
                <div className="animate-pulse-glow" style={{ padding: "16px 32px", borderRadius: 12 }}>
                    Loading inventory...
                </div>
            </div>
        );
    }

    return (
        <div className="animate-fade-in">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Inventory</h1>
                    <p style={{ color: "var(--text-muted)", fontSize: 14 }}>
                        {products.length} products
                    </p>
                </div>
                <button className="btn-primary" onClick={openAdd}>
                    <Plus size={18} />
                    Add Product
                </button>
            </div>

            {/* Search */}
            <div style={{ marginBottom: 20, position: "relative", maxWidth: 400 }}>
                <Search
                    size={16}
                    style={{
                        position: "absolute",
                        left: 14,
                        top: "50%",
                        transform: "translateY(-50%)",
                        color: "#64748b",
                    }}
                />
                <input
                    className="input-field"
                    placeholder="Search products, HSN, category..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    style={{ paddingLeft: 40 }}
                />
            </div>

            {/* Products Table */}
            <div className="glass-card" style={{ padding: 0, overflow: "auto" }}>
                {filtered.length === 0 ? (
                    <div
                        style={{
                            padding: 60,
                            textAlign: "center",
                            color: "var(--text-muted)",
                        }}
                    >
                        <Package size={48} style={{ marginBottom: 12, opacity: 0.5 }} />
                        <p>No products found. Add your first product!</p>
                    </div>
                ) : (
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>Product</th>
                                <th>Category</th>
                                <th>HSN</th>
                                <th>GST</th>
                                <th>Price</th>
                                <th>Stock</th>
                                {showExpiry && <th>Batch / Expiry</th>}
                                <th>Status</th>
                                <th style={{ textAlign: "right" }}>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filtered.map((product) => (
                                <tr key={product.id}>
                                    <td style={{ fontWeight: 600 }}>{product.name}</td>
                                    <td style={{ color: "var(--text-secondary)" }}>
                                        {product.category}
                                    </td>
                                    <td>
                                        <code
                                            style={{
                                                fontSize: 12,
                                                background: "var(--bg-glass)",
                                                padding: "2px 6px",
                                                borderRadius: 4,
                                            }}
                                        >
                                            {product.hsn_code || "—"}
                                        </code>
                                    </td>
                                    <td>
                                        <span className="badge badge-accent">{product.gst_rate}%</span>
                                    </td>
                                    <td style={{ fontWeight: 600, color: "var(--accent-secondary)" }}>
                                        {formatCurrency(product.price)}
                                    </td>
                                    <td>
                                        {product.stock <= product.low_stock_threshold ? (
                                            <span className="badge badge-warning">
                                                <AlertTriangle size={12} style={{ marginRight: 4 }} />
                                                {product.stock}
                                            </span>
                                        ) : (
                                            <span className="badge badge-success">{product.stock}</span>
                                        )}
                                    </td>
                                    {showExpiry && (
                                        <td>
                                            {(product.batch_number || product.expiry_date) ? (
                                                <div style={{ fontSize: 12 }}>
                                                    {product.batch_number && <div style={{ color: "var(--text-secondary)" }}>B: {product.batch_number}</div>}
                                                    {product.expiry_date && (
                                                        <div style={{ color: new Date(product.expiry_date) < new Date() ? "var(--danger)" : "var(--text-primary)", fontWeight: 500 }}>
                                                            Exp: {new Date(product.expiry_date).toLocaleDateString()}
                                                        </div>
                                                    )}
                                                </div>
                                            ) : (
                                                <span style={{ color: "var(--text-muted)", fontSize: 12 }}>—</span>
                                            )}
                                        </td>
                                    )}
                                    <td>
                                        <span
                                            className={`badge ${product.is_available ? "badge-success" : "badge-danger"
                                                }`}
                                        >
                                            {product.is_available ? "Active" : "Inactive"}
                                        </span>
                                    </td>
                                    <td style={{ textAlign: "right" }}>
                                        <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                                            <button
                                                className="btn-secondary"
                                                style={{ padding: "6px 10px" }}
                                                onClick={() => openEdit(product)}
                                            >
                                                <Edit2 size={14} />
                                            </button>
                                            <button
                                                className="btn-danger"
                                                style={{ padding: "6px 10px" }}
                                                onClick={() => handleDelete(product.id)}
                                            >
                                                <Trash2 size={14} />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>

            {/* Add/Edit Modal */}
            {showModal && (
                <div className="modal-overlay" onClick={() => setShowModal(false)}>
                    <div className="modal-content" onClick={(e) => e.stopPropagation()}>
                        <div
                            style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                marginBottom: 24,
                            }}
                        >
                            <h2 style={{ fontSize: 18, fontWeight: 600 }}>
                                {editingId ? "Edit Product" : "Add Product"}
                            </h2>
                            <button
                                onClick={() => setShowModal(false)}
                                style={{
                                    background: "transparent",
                                    border: "none",
                                    color: "var(--text-muted)",
                                    cursor: "pointer",
                                }}
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <form
                            onSubmit={handleSave}
                            style={{ display: "flex", flexDirection: "column", gap: 16 }}
                        >
                            <div>
                                <label className="input-label">Product Name *</label>
                                <input
                                    className="input-field"
                                    value={form.name}
                                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                                    placeholder="e.g. Chicken Biryani"
                                    required
                                />
                            </div>

                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                                <div>
                                    <label className="input-label">Category</label>
                                    <input
                                        className="input-field"
                                        value={form.category}
                                        onChange={(e) =>
                                            setForm({ ...form, category: e.target.value })
                                        }
                                        placeholder="General"
                                    />
                                </div>
                                <div>
                                    <label className="input-label">HSN Code</label>
                                    <input
                                        className="input-field"
                                        value={form.hsn_code}
                                        onChange={(e) =>
                                            setForm({ ...form, hsn_code: e.target.value })
                                        }
                                        placeholder="1006"
                                    />
                                </div>
                            </div>

                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                                <div>
                                    <label className="input-label">Price (₹) *</label>
                                    <input
                                        className="input-field"
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={form.price}
                                        onChange={(e) =>
                                            setForm({ ...form, price: parseFloat(e.target.value) || 0 })
                                        }
                                        required
                                    />
                                </div>
                                <div>
                                    <label className="input-label">GST Rate *</label>
                                    <select
                                        className="select-field"
                                        value={form.gst_rate}
                                        onChange={(e) =>
                                            setForm({
                                                ...form,
                                                gst_rate: parseInt(e.target.value) as GSTRate,
                                            })
                                        }
                                    >
                                        {GST_RATES.map((rate) => (
                                            <option key={rate} value={rate}>
                                                {rate}%
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                                <div>
                                    <label className="input-label">Stock</label>
                                    <input
                                        className="input-field"
                                        type="number"
                                        min="0"
                                        value={form.stock}
                                        onChange={(e) =>
                                            setForm({ ...form, stock: parseInt(e.target.value) || 0 })
                                        }
                                    />
                                </div>
                                <div>
                                    <label className="input-label">Low Stock Alert</label>
                                    <input
                                        className="input-field"
                                        type="number"
                                        min="0"
                                        value={form.low_stock_threshold}
                                        onChange={(e) =>
                                            setForm({
                                                ...form,
                                                low_stock_threshold: parseInt(e.target.value) || 0,
                                            })
                                        }
                                    />
                                </div>
                            </div>

                            {showExpiry && (
                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                                    <div>
                                        <label className="input-label">Batch Number</label>
                                        <input
                                            className="input-field"
                                            value={form.batch_number}
                                            onChange={(e) => setForm({ ...form, batch_number: e.target.value })}
                                            placeholder="e.g. BATCH-202X"
                                        />
                                    </div>
                                    <div>
                                        <label className="input-label">Expiry Date</label>
                                        <input
                                            className="input-field"
                                            type="date"
                                            value={form.expiry_date && form.expiry_date.length === 24 ? form.expiry_date.split('T')[0] : form.expiry_date}
                                            onChange={(e) => setForm({ ...form, expiry_date: e.target.value })}
                                        />
                                    </div>
                                </div>
                            )}

                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                <input
                                    type="checkbox"
                                    id="is_available"
                                    checked={form.is_available}
                                    onChange={(e) =>
                                        setForm({ ...form, is_available: e.target.checked })
                                    }
                                    style={{ accentColor: "var(--accent-primary)" }}
                                />
                                <label htmlFor="is_available" style={{ fontSize: 14 }}>
                                    Available for ordering
                                </label>
                            </div>

                            <button
                                type="submit"
                                className="btn-primary"
                                disabled={saving}
                                style={{ width: "100%", marginTop: 8 }}
                            >
                                {saving ? (
                                    <Loader2 size={18} className="animate-spin" />
                                ) : editingId ? (
                                    "Update Product"
                                ) : (
                                    "Add Product"
                                )}
                            </button>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
