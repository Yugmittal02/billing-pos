"use client";

import { useEffect, useState, useCallback } from "react";
import { db } from "@/lib/firebase/config";
import {
    collection, query, where, getDocs, onSnapshot, doc, updateDoc, setDoc
} from "firebase/firestore";
import { useTenant } from "@/components/TenantProvider";
import type { TableState, Order, OrderStatus } from "@/lib/types";
import { formatCurrency } from "@/lib/utils";
import { TableProperties, Plus, RefreshCcw, Loader2, Users } from "lucide-react";
import { toast } from "sonner";
import Link from "next/link";

const TABLE_COLORS = {
    available: { bg: "rgba(34,197,94,0.12)", border: "#22c55e40", label: "#22c55e", text: "Available" },
    occupied: { bg: "rgba(239,68,68,0.1)", border: "#ef444430", label: "#ef4444", text: "Occupied" },
    bill_pending: { bg: "rgba(245,158,11,0.1)", border: "#f59e0b30", label: "#f59e0b", text: "Bill Pending" },
};

export default function TablesPage() {
    const { currentStore } = useTenant();
    const [tableStates, setTableStates] = useState<Map<string, TableState>>(new Map());
    const [loading, setLoading] = useState(true);
    const [tables, setTables] = useState<string[]>([]);

    const loadTables = useCallback(async () => {
        if (!currentStore?.id) { setLoading(false); return; }

        const storeDoc = currentStore;
        const tableList: string[] = storeDoc.tables || [];
        setTables(tableList);

        // Listen to active orders
        const q = query(
            collection(db, "orders"),
            where("store_id", "==", currentStore.id),
            where("status", "in", ["pending", "preparing", "ready"])
        );

        const unsubscribe = onSnapshot(q, (snapshot) => {
            const orders = snapshot.docs.map(d => ({ id: d.id, ...d.data() })) as Order[];
            const stateMap = new Map<string, TableState>();

            // Initialize all tables as available
            for (const tableId of tableList) {
                stateMap.set(tableId, { tableId, status: "available" });
            }

            // Overlay with active orders
            for (const order of orders) {
                if (order.table_id && order.table_id !== "POS" && stateMap.has(order.table_id)) {
                    const isReady = order.status === "ready";
                    stateMap.set(order.table_id, {
                        tableId: order.table_id,
                        status: isReady ? "bill_pending" : "occupied",
                        orderId: order.id,
                        orderNumber: order.order_number,
                        total: order.grand_total,
                        openedAt: order.created_at,
                    });
                }
            }

            setTableStates(stateMap);
            setLoading(false);
        });

        return () => unsubscribe();
    }, [currentStore]);

    useEffect(() => { loadTables(); }, [loadTables]);

    function getTimeElapsed(iso?: string) {
        if (!iso) return "";
        const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
        return mins < 1 ? "Just now" : `${mins} min ago`;
    }

    if (loading) return (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "60vh" }}>
            <Loader2 size={28} className="animate-spin" style={{ color: "#f97316" }} />
        </div>
    );

    const available = [...tableStates.values()].filter(t => t.status === "available").length;
    const occupied = [...tableStates.values()].filter(t => t.status === "occupied").length;
    const billPending = [...tableStates.values()].filter(t => t.status === "bill_pending").length;

    return (
        <div className="animate-fade-in">
            <div className="page-header">
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <TableProperties size={28} style={{ color: "#f97316" }} />
                    <div>
                        <h1 className="page-title">Table Management</h1>
                        <p style={{ color: "var(--text-muted)", fontSize: 14 }}>Live floor plan • Click table to go to POS</p>
                    </div>
                </div>
                <Link href="/dashboard/settings" className="btn-secondary" style={{ fontSize: 13 }}>
                    Manage Tables →
                </Link>
            </div>

            {/* Summary row */}
            <div style={{ display: "flex", gap: 12, marginBottom: 24, flexWrap: "wrap" }}>
                {[
                    { label: "Available", count: available, color: "#22c55e", icon: "🟢" },
                    { label: "Occupied", count: occupied, color: "#ef4444", icon: "🔴" },
                    { label: "Bill Pending", count: billPending, color: "#f59e0b", icon: "🟡" },
                ].map(({ label, count, color, icon }) => (
                    <div key={label} style={{ padding: "14px 20px", background: "var(--bg-secondary)", borderRadius: 12, border: "1px solid var(--border-glass)", display: "flex", alignItems: "center", gap: 10 }}>
                        <span style={{ fontSize: 20 }}>{icon}</span>
                        <div>
                            <p style={{ fontSize: 22, fontWeight: 800, color, lineHeight: 1 }}>{count}</p>
                            <p style={{ fontSize: 12, color: "var(--text-muted)" }}>{label}</p>
                        </div>
                    </div>
                ))}
            </div>

            {tables.length === 0 ? (
                <div className="glass-card" style={{ padding: 64, textAlign: "center" }}>
                    <TableProperties size={56} style={{ color: "var(--text-muted)", marginBottom: 16, opacity: 0.3, display: "block", margin: "0 auto 16px" }} />
                    <h2 style={{ marginBottom: 8 }}>No tables configured</h2>
                    <p style={{ color: "var(--text-muted)", marginBottom: 20 }}>Add tables in Settings → Table Management</p>
                    <Link href="/dashboard/settings" className="btn-primary">Go to Settings</Link>
                </div>
            ) : (
                <div style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
                    gap: 16,
                }}>
                    {tables.map(tableId => {
                        const state = tableStates.get(tableId) || { tableId, status: "available" as const };
                        const colors = TABLE_COLORS[state.status];

                        return (
                            <Link
                                key={tableId}
                                href={`/dashboard/pos?table=${tableId}`}
                                style={{
                                    display: "block",
                                    padding: 20,
                                    borderRadius: 14,
                                    background: colors.bg,
                                    border: `2px solid ${colors.border}`,
                                    textDecoration: "none",
                                    transition: "all 0.2s ease",
                                    cursor: "pointer",
                                }}
                            >
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", marginBottom: 12 }}>
                                    <div style={{
                                        width: 36, height: 36, borderRadius: 8,
                                        background: `${colors.label}15`,
                                        display: "flex", alignItems: "center", justifyContent: "center",
                                    }}>
                                        <Users size={18} style={{ color: colors.label }} />
                                    </div>
                                    <span style={{
                                        padding: "3px 10px", borderRadius: 20, fontSize: 11, fontWeight: 700,
                                        background: `${colors.label}15`, color: colors.label,
                                    }}>
                                        {colors.text}
                                    </span>
                                </div>

                                <p style={{ fontWeight: 800, fontSize: 18, color: "var(--text-primary)", marginBottom: 4 }}>
                                    {tableId}
                                </p>

                                {state.status !== "available" ? (
                                    <div>
                                        <p style={{ fontSize: 13, color: colors.label, fontWeight: 600 }}>
                                            #{state.orderNumber}
                                        </p>
                                        <p style={{ fontSize: 13, fontWeight: 700, color: "var(--text-primary)" }}>
                                            {formatCurrency(state.total || 0)}
                                        </p>
                                        <p style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4 }}>
                                            {getTimeElapsed(state.openedAt)}
                                        </p>
                                    </div>
                                ) : (
                                    <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 8 }}>
                                        Tap to start order
                                    </p>
                                )}
                            </Link>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
