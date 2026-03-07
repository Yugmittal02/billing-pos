"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { auth, db } from "@/lib/firebase/config";
import { collection, query, where, getDocs, onSnapshot, doc, updateDoc, orderBy } from "firebase/firestore";
import { formatDate } from "@/lib/utils";
import type { Order, OrderItem } from "@/lib/types";
import {
    ChefHat,
    Clock,
    CheckCircle,
    XCircle,
    Bell,
    Volume2,
    AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";

type OrderWithItems = Order & { items: OrderItem[] };

export default function KOTPage() {
    const audioRef = useRef<HTMLAudioElement | null>(null);

    const [storeId, setStoreId] = useState("");
    const [orders, setOrders] = useState<OrderWithItems[]>([]);
    const [loading, setLoading] = useState(true);
    const [soundEnabled, setSoundEnabled] = useState(true);
    const [now, setNow] = useState(Date.now());

    // Update 'now' every second for real-time timers
    useEffect(() => {
        const interval = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(interval);
    }, []);

    const playNotification = useCallback(() => {
        if (!soundEnabled) return;
        try {
            if (!audioRef.current) {
                audioRef.current = new Audio("/sounds/notification.mp3");
            }
            audioRef.current.currentTime = 0;
            audioRef.current.play().catch(() => { });
        } catch {
            // Audio play failed silently
        }
    }, [soundEnabled]);

    useEffect(() => {
        let unsubscribe: () => void;

        async function init() {
            const user = auth.currentUser;
            if (!user) return;

            const storeQ = query(collection(db, "stores"), where("owner_id", "==", user.uid));
            const storeSnap = await getDocs(storeQ);

            if (storeSnap.empty) return;
            const sid = storeSnap.docs[0].id;
            setStoreId(sid);

            // Subscribe to new orders via Firestore
            const ordersQ = query(
                collection(db, "orders"),
                where("store_id", "==", sid),
                where("status", "in", ["pending", "preparing"])
            );

            unsubscribe = onSnapshot(ordersQ, (snapshot) => {
                const updatedOrders: OrderWithItems[] = [];

                snapshot.forEach((doc) => {
                    const data = doc.data();
                    updatedOrders.push({
                        id: doc.id,
                        order_number: data.order_number,
                        store_id: data.store_id,
                        table_id: data.table_id,
                        status: data.status,
                        subtotal: data.subtotal,
                        total_gst: data.total_gst,
                        grand_total: data.grand_total,
                        customer_name: data.customer_name,
                        created_at: data.created_at,
                        items: data.items || [],
                    });
                });

                // Sort ascending by created time
                updatedOrders.sort((a, b) => {
                    const dateA = a.created_at ? new Date(a.created_at).getTime() : 0;
                    const dateB = b.created_at ? new Date(b.created_at).getTime() : 0;
                    return dateA - dateB;
                });

                // Check if there are new pending orders to play sound
                const newPendings = updatedOrders.filter(o => o.status === "pending");
                const oldPendings = orders.filter(o => o.status === "pending");
                if (newPendings.length > oldPendings.length) {
                    playNotification();
                    const newOrder = newPendings[newPendings.length - 1];
                    toast.info(`🔔 New Order #${newOrder.order_number} from Table ${newOrder.table_id}!`, { duration: 8000 });
                }

                setOrders(updatedOrders);
                setLoading(false);
            }, (error) => {
                console.error("KOT Subscription Error:", error);
            });
        }

        init();

        return () => {
            if (unsubscribe) unsubscribe();
        };
    }, [orders.length, playNotification]);

    async function updateStatus(orderId: string, status: string) {
        try {
            await updateDoc(doc(db, "orders", orderId), { status });
            toast.success(`Order marked as ${status}`);
        } catch (error: any) {
            toast.error(error.message);
        }
    }

    const statusColor = (s: string) => {
        switch (s) {
            case "pending":
                return "var(--warning)";
            case "preparing":
                return "var(--info)";
            case "done":
                return "var(--success)";
            default:
                return "var(--text-muted)";
        }
    };

    if (loading) {
        return (
            <div
                style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    height: "60vh",
                }}
            >
                <div
                    className="animate-pulse-glow"
                    style={{ padding: "16px 32px", borderRadius: 12 }}
                >
                    Loading kitchen orders...
                </div>
            </div>
        );
    }

    return (
        <div className="animate-fade-in">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Kitchen Orders (KOT)</h1>
                    <p style={{ color: "var(--text-muted)", fontSize: 14 }}>
                        {orders.length} active orders • Real-time updates
                    </p>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                    <button
                        className={soundEnabled ? "btn-success" : "btn-secondary"}
                        onClick={() => setSoundEnabled(!soundEnabled)}
                    >
                        {soundEnabled ? <Volume2 size={16} /> : <Bell size={16} />}
                        {soundEnabled ? "Sound On" : "Sound Off"}
                    </button>
                </div>
            </div>

            {orders.length === 0 ? (
                <div
                    className="glass-card"
                    style={{
                        padding: 60,
                        textAlign: "center",
                        color: "var(--text-muted)",
                    }}
                >
                    <ChefHat
                        size={56}
                        style={{ marginBottom: 16, opacity: 0.3 }}
                    />
                    <p style={{ fontSize: 16 }}>No active orders</p>
                    <p style={{ fontSize: 13, marginTop: 4 }}>
                        New orders from QR menu or POS will appear here in real-time
                    </p>
                </div>
            ) : (
                <div className="kot-grid">
                    {orders.map((order) => {
                        const orderTime = new Date(order.created_at).getTime();
                        const elapsedMs = now - orderTime;
                        const elapsedMins = Math.floor(elapsedMs / 60000);
                        const elapsedSecs = Math.floor((elapsedMs % 60000) / 1000);
                        const timeString = `${elapsedMins}:${elapsedSecs.toString().padStart(2, '0')}`;

                        // Thresholds: Pending > 15m = warning, Preparing > 25m = warning
                        const isOverdue =
                            (order.status === "pending" && elapsedMins >= 15) ||
                            (order.status === "preparing" && elapsedMins >= 25);

                        return (
                            <div
                                key={order.id}
                                className="glass-card kot-card animate-slide-in"
                                style={{
                                    borderLeft: `4px solid ${isOverdue ? "var(--danger)" : statusColor(order.status)}`,
                                    background: isOverdue ? "rgba(239, 68, 68, 0.05)" : "var(--bg-card)",
                                    position: "relative"
                                }}
                            >
                                {isOverdue && (
                                    <div style={{ position: "absolute", top: -8, right: -8, background: "var(--danger)", color: "white", padding: "2px 8px", borderRadius: 12, fontSize: 10, fontWeight: 700, display: "flex", gap: 4, alignItems: "center", boxShadow: "0 2px 8px rgba(239, 68, 68, 0.4)" }}>
                                        <AlertTriangle size={10} /> OVERDUE
                                    </div>
                                )}
                                <div className="kot-card-header">
                                    <div>
                                        <span
                                            style={{
                                                fontSize: 18,
                                                fontWeight: 700,
                                                color: isOverdue ? "var(--danger)" : "var(--accent-secondary)",
                                            }}
                                        >
                                            #{order.order_number}
                                        </span>
                                        <span
                                            className={`badge ${order.status === "pending"
                                                ? "badge-warning"
                                                : "badge-info"
                                                }`}
                                            style={{ marginLeft: 8 }}
                                        >
                                            {order.status}
                                        </span>
                                    </div>
                                    <div
                                        style={{
                                            fontSize: 18,
                                            fontWeight: 700,
                                            color: isOverdue ? "var(--danger)" : "var(--text-primary)",
                                            display: "flex",
                                            alignItems: "center",
                                            gap: 6,
                                        }}
                                    >
                                        <Clock size={16} style={{ color: "var(--text-muted)" }} />
                                        <span style={{ fontVariantNumeric: "tabular-nums" }}>{timeString}</span>
                                    </div>
                                </div>

                                <div
                                    style={{
                                        fontSize: 13,
                                        color: "var(--text-secondary)",
                                        marginBottom: 12,
                                    }}
                                >
                                    Table: <strong>{order.table_id}</strong>
                                    {order.customer_name && ` • ${order.customer_name}`}
                                </div>

                                <div className="kot-card-items">
                                    {order.items.map((item) => (
                                        <div className="kot-card-item" key={item.id}>
                                            <span>
                                                {item.quantity}× {item.product_name}
                                            </span>
                                        </div>
                                    ))}
                                </div>

                                <div className="kot-card-actions">
                                    {order.status === "pending" && (
                                        <button
                                            className="btn-primary"
                                            style={{ flex: 1, padding: "10px" }}
                                            onClick={() => updateStatus(order.id, "preparing")}
                                        >
                                            <ChefHat size={16} />
                                            Start Preparing
                                        </button>
                                    )}
                                    {order.status === "preparing" && (
                                        <button
                                            className="btn-success"
                                            style={{ flex: 1, padding: "10px" }}
                                            onClick={() => updateStatus(order.id, "done")}
                                        >
                                            <CheckCircle size={16} />
                                            Mark Done
                                        </button>
                                    )}
                                    <button
                                        className="btn-danger"
                                        style={{ padding: "10px" }}
                                        onClick={() => updateStatus(order.id, "cancelled")}
                                    >
                                        <XCircle size={16} />
                                    </button>
                                </div>
                            </div>
                        )
                    })}
                </div>
            )}
        </div>
    );
}
