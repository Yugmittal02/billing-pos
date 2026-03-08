"use client";

import { useEffect, useState, useRef } from "react";
import { db } from "@/lib/firebase/config";
import { collection, query, where, onSnapshot, doc, updateDoc } from "firebase/firestore";
import { useTenant } from "@/components/TenantProvider";
import type { Order, OrderStatus } from "@/lib/types";
import { formatCurrency } from "@/lib/utils";
import { Clock, ChefHat, Loader2, Bell, Utensils } from "lucide-react";
import { toast } from "sonner";

const COLUMNS: { status: OrderStatus; label: string; icon: string; color: string }[] = [
    { status: "pending", label: "Pending", icon: "🟡", color: "#f59e0b" },
    { status: "preparing", label: "Preparing", icon: "🔵", color: "#3b82f6" },
    { status: "ready", label: "Ready", icon: "🟢", color: "#22c55e" },
    { status: "served", label: "Served", icon: "✅", color: "#6b7280" },
];

const STATUS_NEXT: Partial<Record<OrderStatus, OrderStatus>> = {
    pending: "preparing",
    preparing: "ready",
    ready: "served",
};

function OrderTimer({ createdAt }: { createdAt: string }) {
    const [seconds, setSeconds] = useState(0);

    useEffect(() => {
        const startTime = new Date(createdAt).getTime();
        function tick() {
            setSeconds(Math.floor((Date.now() - startTime) / 1000));
        }
        tick();
        const interval = setInterval(tick, 1000);
        return () => clearInterval(interval);
    }, [createdAt]);

    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    const isLate = mins >= 15;
    const isWarning = mins >= 8;

    return (
        <div style={{
            fontSize: 12, fontWeight: 700, fontFamily: "monospace",
            color: isLate ? "#ef4444" : isWarning ? "#f59e0b" : "#22c55e",
            display: "flex", alignItems: "center", gap: 4,
        }}>
            <Clock size={11} />
            {mins.toString().padStart(2, "0")}:{secs.toString().padStart(2, "0")}
        </div>
    );
}

export default function KOTPage() {
    const { currentStore } = useTenant();
    const [orders, setOrders] = useState<Order[]>([]);
    const [loading, setLoading] = useState(true);
    const [newOrderAlert, setNewOrderAlert] = useState(false);
    const prevOrderCount = useRef(0);
    const audioContextRef = useRef<AudioContext | null>(null);

    function playAlert() {
        try {
            if (!audioContextRef.current) {
                audioContextRef.current = new AudioContext();
            }
            const ctx = audioContextRef.current;
            const oscillator = ctx.createOscillator();
            const gainNode = ctx.createGain();
            oscillator.connect(gainNode);
            gainNode.connect(ctx.destination);
            oscillator.type = "sine";
            oscillator.frequency.setValueAtTime(880, ctx.currentTime);
            gainNode.gain.setValueAtTime(0.3, ctx.currentTime);
            gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
            oscillator.start(ctx.currentTime);
            oscillator.stop(ctx.currentTime + 0.8);
        } catch { /* Audio not available */ }
    }

    useEffect(() => {
        if (!currentStore?.id) { setLoading(false); return; }

        const activeStatuses: OrderStatus[] = ["pending", "preparing", "ready"];
        const q = query(
            collection(db, "orders"),
            where("store_id", "==", currentStore.id),
            where("status", "in", activeStatuses)
        );

        const unsubscribe = onSnapshot(q, (snapshot) => {
            const data = snapshot.docs.map(d => ({ id: d.id, ...d.data() })) as Order[];
            data.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

            const newPending = data.filter(o => o.status === "pending").length;
            const prevPending = prevOrderCount.current;

            if (newPending > prevPending && prevPending !== 0) {
                playAlert();
                setNewOrderAlert(true);
                toast(`🔔 New order! #${data.find(o => o.status === "pending")?.order_number}`, {
                    duration: 5000, style: { background: "#f59e0b", color: "white", border: "none" }
                });
                setTimeout(() => setNewOrderAlert(false), 3000);
            }

            prevOrderCount.current = newPending;
            setOrders(data);
            setLoading(false);
        }, (error) => {
            console.error("KDS listener error:", error);
            setLoading(false);
        });

        return () => unsubscribe();
    }, [currentStore?.id]);

    async function advanceStatus(order: Order) {
        const nextStatus = STATUS_NEXT[order.status];
        if (!nextStatus) return;
        try {
            await updateDoc(doc(db, "orders", order.id), { status: nextStatus });
            toast.success(`Order #${order.order_number} → ${nextStatus.toUpperCase()}`);
        } catch { toast.error("Failed to update order"); }
    }

    if (loading) return (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "60vh" }}>
            <Loader2 size={28} className="animate-spin" style={{ color: "#f97316" }} />
        </div>
    );

    return (
        <div className="animate-fade-in">
            <div className="page-header">
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <ChefHat size={28} style={{ color: "#f97316" }} />
                    <div>
                        <h1 className="page-title">Kitchen Display</h1>
                        <p style={{ color: "var(--text-muted)", fontSize: 14 }}>
                            Real-time • Click order to advance status
                        </p>
                    </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    {newOrderAlert && (
                        <div style={{
                            display: "flex", alignItems: "center", gap: 8, padding: "8px 16px",
                            borderRadius: 20, background: "#f59e0b", color: "white", fontWeight: 700,
                        }}>
                            <Bell size={16} /> New Order!
                        </div>
                    )}
                    <div style={{
                        padding: "6px 14px", borderRadius: 20, background: "rgba(34,197,94,0.08)",
                        border: "1px solid rgba(34,197,94,0.2)", color: "#22c55e", fontSize: 13, fontWeight: 600,
                    }}>
                        🔴 Live
                    </div>
                </div>
            </div>

            {/* 4-Column Kanban */}
            <div className="kds-grid">
                {COLUMNS.map(({ status, label, icon, color }) => {
                    const colOrders = orders.filter(o => o.status === status);
                    return (
                        <div key={status} className="kds-column">
                            {/* Column header */}
                            <div style={{
                                padding: "10px 16px",
                                borderRadius: "10px 10px 0 0",
                                background: `${color}15`,
                                borderBottom: `2px solid ${color}40`,
                                display: "flex", alignItems: "center", justifyContent: "space-between",
                            }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                    <span style={{ fontSize: 18 }}>{icon}</span>
                                    <span style={{ fontWeight: 700, color }}>{label}</span>
                                </div>
                                <span style={{
                                    padding: "2px 10px", borderRadius: 20,
                                    background: `${color}25`, color, fontSize: 13, fontWeight: 700,
                                }}>
                                    {colOrders.length}
                                </span>
                            </div>

                            {/* Orders */}
                            <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: 12, minHeight: 300 }}>
                                {colOrders.length === 0 ? (
                                    <div style={{ textAlign: "center", padding: 40, color: "var(--text-muted)", fontSize: 13, opacity: 0.5 }}>
                                        <Utensils size={28} style={{ marginBottom: 8, display: "block", margin: "0 auto 8px" }} />
                                        No orders
                                    </div>
                                ) : colOrders.map(order => (
                                    <div
                                        key={order.id}
                                        onClick={() => advanceStatus(order)}
                                        style={{
                                            padding: 16,
                                            borderRadius: 10,
                                            background: "var(--bg-secondary)",
                                            border: `1px solid ${color}30`,
                                            cursor: STATUS_NEXT[order.status] ? "pointer" : "default",
                                            transition: "all 0.15s",
                                        }}
                                        title={STATUS_NEXT[order.status]
                                            ? `Click to mark as ${STATUS_NEXT[order.status]}`
                                            : "Served"}
                                    >
                                        {/* Order header */}
                                        <div style={{
                                            display: "flex", justifyContent: "space-between",
                                            alignItems: "center", marginBottom: 10,
                                        }}>
                                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                                <span style={{ fontWeight: 800, fontSize: 16, color }}>
                                                    #{order.order_number}
                                                </span>
                                                {order.table_id !== "POS" && (
                                                    <span style={{
                                                        padding: "2px 8px", borderRadius: 4,
                                                        background: `${color}15`, color, fontSize: 11, fontWeight: 600,
                                                    }}>
                                                        {order.table_id}
                                                    </span>
                                                )}
                                            </div>
                                            <OrderTimer createdAt={order.created_at} />
                                        </div>

                                        {/* Customer */}
                                        {order.customer_name && (
                                            <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 8 }}>
                                                👤 {order.customer_name}
                                            </p>
                                        )}

                                        {/* Items */}
                                        <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 10 }}>
                                            {(order.items || []).map((item, idx) => (
                                                <div key={idx} style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                                                    <span>×{item.quantity} {item.product_name}</span>
                                                    <span style={{ color: "var(--text-muted)" }}>{formatCurrency(item.total)}</span>
                                                </div>
                                            ))}
                                        </div>

                                        {/* Total + next action */}
                                        <div style={{
                                            display: "flex", justifyContent: "space-between", alignItems: "center",
                                            paddingTop: 8, borderTop: `1px solid ${color}20`,
                                        }}>
                                            <span style={{ fontWeight: 700, color }}>{formatCurrency(order.grand_total)}</span>
                                            {STATUS_NEXT[order.status] && (
                                                <span style={{ fontSize: 11, color, fontWeight: 600, textTransform: "uppercase" }}>
                                                    ▶ {STATUS_NEXT[order.status]}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
