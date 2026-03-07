"use client";

import { useState } from "react";
import { createUserWithEmailAndPassword } from "firebase/auth";
import { auth } from "@/lib/firebase/config";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { UserPlus, Loader2, ArrowRight, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

export default function SignupPage() {
    const router = useRouter();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [loading, setLoading] = useState(false);

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();

        if (password !== confirmPassword) {
            toast.error("Passwords do not match");
            return;
        }

        if (password.length < 6) {
            toast.error("Password must be at least 6 characters");
            return;
        }

        setLoading(true);

        try {
            await createUserWithEmailAndPassword(auth, email, password);
            toast.success("Account created successfully!");
            // Send them to onboarding to setup their store profile
            router.push("/onboarding");
        } catch (err: unknown) {
            if (err instanceof Error) {
                toast.error(err.message);
            }
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="auth-container">
            <div className="auth-card animate-slide-in">
                {/* Decorative element */}
                <div
                    style={{
                        position: "absolute",
                        top: -50,
                        right: -50,
                        width: 120,
                        height: 120,
                        background: "var(--accent-secondary)",
                        filter: "blur(60px)",
                        opacity: 0.2,
                        borderRadius: "50%",
                        zIndex: 0,
                    }}
                />

                <div style={{ position: "relative", zIndex: 1 }}>
                    <div className="auth-header">
                        <div className="icon-wrapper">
                            <UserPlus size={28} style={{ color: "var(--accent-primary)" }} />
                        </div>
                        <h1>Create Account</h1>
                        <p>Start your business operating system today</p>
                    </div>

                    <form onSubmit={handleSubmit} style={{ marginTop: 32 }}>
                        <div style={{ marginBottom: 20 }}>
                            <label className="input-label" htmlFor="email">
                                Work Email
                            </label>
                            <input
                                id="email"
                                type="email"
                                required
                                className="input-field"
                                placeholder="name@company.com"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                            />
                        </div>

                        <div style={{ marginBottom: 20 }}>
                            <label className="input-label" htmlFor="password">
                                Password
                            </label>
                            <input
                                id="password"
                                type="password"
                                required
                                className="input-field"
                                placeholder="At least 6 characters"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                            />
                        </div>

                        <div style={{ marginBottom: 24 }}>
                            <label className="input-label" htmlFor="confirmPassword">
                                Confirm Password
                            </label>
                            <input
                                id="confirmPassword"
                                type="password"
                                required
                                className="input-field"
                                placeholder="Repeat password"
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                            />
                        </div>

                        <div
                            style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 8,
                                fontSize: 13,
                                color: "var(--text-muted)",
                                marginBottom: 24,
                                padding: "12px",
                                background: "rgba(255,255,255,0.03)",
                                borderRadius: 8,
                                border: "1px solid var(--border-glass)",
                            }}
                        >
                            <ShieldCheck
                                size={16}
                                style={{ color: "var(--accent-secondary)" }}
                            />
                            Your data is encrypted and securely stored
                        </div>

                        <button
                            type="submit"
                            className="btn-primary"
                            style={{ width: "100%", padding: "14px", fontSize: 16 }}
                            disabled={loading}
                        >
                            {loading ? (
                                <>
                                    <Loader2 size={18} className="animate-spin" />
                                    Creating Account...
                                </>
                            ) : (
                                <>
                                    Continue <ArrowRight size={18} />
                                </>
                            )}
                        </button>
                    </form>

                    <div
                        style={{
                            marginTop: 32,
                            textAlign: "center",
                            fontSize: 14,
                            color: "var(--text-muted)",
                        }}
                    >
                        Already have an account?{" "}
                        <Link
                            href="/login"
                            style={{
                                color: "var(--accent-primary)",
                                textDecoration: "none",
                                fontWeight: 500,
                            }}
                        >
                            Sign in
                        </Link>
                    </div>
                </div>
            </div>
        </div>
    );
}
