"use client";

import { useEffect, useState } from "react";
import { db } from "@/lib/firebase/config";
import { collection, query, where, getDocs, writeBatch, doc, deleteDoc } from "firebase/firestore";
import { useTenant } from "@/components/TenantProvider";
import type { StaffMember, UserRole } from "@/lib/types";
import { UserPlus, Trash2, Loader2, Users, Shield, Search } from "lucide-react";
import { toast } from "sonner";

const ROLE_COLORS: Record<UserRole, string> = {
    owner: "#6366f1",
    manager: "#f97316",
    cashier: "#22c55e",
    staff: "#64748b",
};

const ROLE_OPTIONS: UserRole[] = ["manager", "cashier", "staff"];

export default function StaffPage() {
    const { currentStore } = useTenant();
    const [staffList, setStaffList] = useState<StaffMember[]>([]);
    const [loading, setLoading] = useState(true);
    const [adding, setAdding] = useState(false);
    const [searchEmail, setSearchEmail] = useState("");
    const [newEmail, setNewEmail] = useState("");
    const [newName, setNewName] = useState("");
    const [newRole, setNewRole] = useState<UserRole>("cashier");

    async function loadStaff() {
        if (!currentStore?.id) { setLoading(false); return; }
        try {
            const q = query(
                collection(db, "staff"),
                where("store_id", "==", currentStore.id)
            );
            const snap = await getDocs(q);
            setStaffList(snap.docs.map(d => ({ ...d.data() })) as StaffMember[]);
        } catch { /* silent */ }
        setLoading(false);
    }

    useEffect(() => { loadStaff(); }, [currentStore?.id]);

    async function handleAddStaff(e: React.FormEvent) {
        e.preventDefault();
        if (!currentStore?.id) return;
        setAdding(true);
        try {
            const staffRef = doc(db, "staff", `${currentStore.id}_${newEmail.replace(/[.@]/g, "_")}`);
            const batch = writeBatch(db);
            const staffData: StaffMember = {
                uid: "", email: newEmail.trim().toLowerCase(),
                name: newName.trim(), role: newRole,
                store_id: currentStore.id,
                added_at: new Date().toISOString(),
            };
            batch.set(staffRef, staffData);
            await batch.commit();
            toast.success(`✅ ${newName} added as ${newRole}`);
            setNewEmail(""); setNewName(""); setNewRole("cashier");
            loadStaff();
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Failed to add staff");
        }
        setAdding(false);
    }

    async function handleRemoveStaff(email: string) {
        if (!currentStore?.id) return;
        if (!confirm(`Remove ${email} from this store?`)) return;
        try {
            const staffRef = doc(db, "staff", `${currentStore.id}_${email.replace(/[.@]/g, "_")}`);
            await deleteDoc(staffRef);
            toast.success("Staff member removed");
            loadStaff();
        } catch { toast.error("Failed to remove"); }
    }

    const filtered = staffList.filter(s =>
        s.name.toLowerCase().includes(searchEmail.toLowerCase()) ||
        s.email.toLowerCase().includes(searchEmail.toLowerCase())
    );

    if (loading) return (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "60vh" }}>
            <Loader2 size={28} className="animate-spin" style={{ color: "var(--accent-primary)" }} />
        </div>
    );

    return (
        <div className="animate-fade-in">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Staff Management</h1>
                    <p style={{ color: "var(--text-muted)", fontSize: 14 }}>Manage your team roles for this store</p>
                </div>
            </div>

            {/* Add Staff Form */}
            <div className="glass-card" style={{ padding: 28, marginBottom: 24 }}>
                <h2 style={{ fontWeight: 600, marginBottom: 18, display: "flex", alignItems: "center", gap: 8, fontSize: 16 }}>
                    <UserPlus size={18} style={{ color: "var(--accent-primary)" }} />
                    Add Staff Member
                </h2>
                <form onSubmit={handleAddStaff} style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-end" }}>
                    <div style={{ flex: "2 1 180px" }}>
                        <label style={{ display: "block", fontSize: 12, color: "var(--text-muted)", marginBottom: 6 }}>Full Name *</label>
                        <input className="input-field" placeholder="e.g. Priya Sharma" value={newName} onChange={e => setNewName(e.target.value)} required />
                    </div>
                    <div style={{ flex: "2 1 200px" }}>
                        <label style={{ display: "block", fontSize: 12, color: "var(--text-muted)", marginBottom: 6 }}>Email *</label>
                        <input type="email" className="input-field" placeholder="priya@example.com" value={newEmail} onChange={e => setNewEmail(e.target.value)} required />
                    </div>
                    <div style={{ flex: "1 1 120px" }}>
                        <label style={{ display: "block", fontSize: 12, color: "var(--text-muted)", marginBottom: 6 }}>Role *</label>
                        <select className="input-field" value={newRole} onChange={e => setNewRole(e.target.value as UserRole)}>
                            {ROLE_OPTIONS.map(r => (
                                <option key={r} value={r}>{r.charAt(0).toUpperCase() + r.slice(1)}</option>
                            ))}
                        </select>
                    </div>
                    <button type="submit" className="btn-primary" disabled={adding} style={{ padding: "10px 24px", height: 42, flexShrink: 0 }}>
                        {adding ? <Loader2 size={16} className="animate-spin" /> : <><UserPlus size={16} /> Add</>}
                    </button>
                </form>
            </div>

            {/* Staff List */}
            <div className="glass-card" style={{ padding: 24 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
                    <h2 style={{ fontWeight: 600, fontSize: 16, display: "flex", alignItems: "center", gap: 8 }}>
                        <Users size={18} style={{ color: "var(--accent-primary)" }} />
                        Team ({staffList.length})
                    </h2>
                    <div style={{ position: "relative" }}>
                        <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "#64748b" }} />
                        <input className="input-field" placeholder="Search..." style={{ paddingLeft: 30, fontSize: 13, width: 200 }} value={searchEmail} onChange={e => setSearchEmail(e.target.value)} />
                    </div>
                </div>

                {filtered.length === 0 ? (
                    <div style={{ textAlign: "center", padding: "40px 0", color: "var(--text-muted)" }}>
                        <Users size={40} style={{ opacity: 0.3, marginBottom: 8 }} />
                        <p>{staffList.length === 0 ? "No staff added yet" : "No results"}</p>
                    </div>
                ) : (
                    <table style={{ width: "100%", borderCollapse: "collapse" }}>
                        <thead>
                            <tr style={{ borderBottom: "1px solid var(--border-glass)" }}>
                                {["Name", "Email", "Role", "Added", "Action"].map(h => (
                                    <th key={h} style={{ textAlign: "left", padding: "8px 12px", fontSize: 12, color: "var(--text-muted)", fontWeight: 600 }}>{h}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {filtered.map((member) => (
                                <tr key={member.email} style={{ borderBottom: "1px solid var(--border-glass)" }}>
                                    <td style={{ padding: "12px", fontWeight: 600 }}>
                                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                            <div style={{ width: 32, height: 32, borderRadius: "50%", background: `${ROLE_COLORS[member.role]}20`, display: "flex", alignItems: "center", justifyContent: "center", color: ROLE_COLORS[member.role], fontWeight: 700, fontSize: 14 }}>
                                                {member.name.charAt(0).toUpperCase()}
                                            </div>
                                            {member.name}
                                        </div>
                                    </td>
                                    <td style={{ padding: "12px", color: "var(--text-muted)", fontSize: 13 }}>{member.email}</td>
                                    <td style={{ padding: "12px" }}>
                                        <span style={{ padding: "4px 12px", borderRadius: 20, fontSize: 12, fontWeight: 700, background: `${ROLE_COLORS[member.role]}15`, color: ROLE_COLORS[member.role] }}>
                                            <Shield size={11} style={{ display: "inline", marginRight: 4 }} />
                                            {member.role.charAt(0).toUpperCase() + member.role.slice(1)}
                                        </span>
                                    </td>
                                    <td style={{ padding: "12px", color: "var(--text-muted)", fontSize: 12 }}>
                                        {new Date(member.added_at).toLocaleDateString("en-IN")}
                                    </td>
                                    <td style={{ padding: "12px" }}>
                                        <button onClick={() => handleRemoveStaff(member.email)} style={{ background: "transparent", border: "none", color: "#ef4444", cursor: "pointer", padding: 6, borderRadius: 4 }}>
                                            <Trash2 size={16} />
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>
        </div>
    );
}
