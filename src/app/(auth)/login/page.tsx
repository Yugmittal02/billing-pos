"use client";

import { useState } from "react";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "@/lib/firebase/config";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { LogIn, Loader2, ArrowRight } from "lucide-react";
import { toast } from "sonner";

export default function LoginPage() {
    const router = useRouter();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [loading, setLoading] = useState(false);

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        setLoading(true);

        try {
            await signInWithEmailAndPassword(auth, email, password);
            router.push("/dashboard");
        } catch (err: unknown) {
            if (err instanceof Error) {
                toast.error("Invalid email or password");
            }
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="auth-container">
            <div className="auth-card animate-scale-up">
                {/* Decorative element */}
                <div
                    style={{
                        position: "absolute",
                        top: -50,
                        left: -50,
                        width: 100,
                        height: 100,
                        background: "var(--accent-primary)",
                        filter: "blur(60px)",
                        opacity: 0.3,
                        borderRadius: "50%",
                        zIndex: 0,
                    }}
                />

                <div style={{ position: "relative", zIndex: 1 }}>
                    <div className="auth-header">
                        <div className="icon-wrapper">
                            <LogIn size={28} style={{ color: "var(--accent-primary)" }} />
                        </div>
                        <h1>Welcome Back</h1>
                        <p>Enter your credentials to access your store</p>
                    </div>

                    <form onSubmit={handleSubmit} style={{ marginTop: 32 }}>
                        <div style={{ marginBottom: 20 }}>
                            <label className="input-label" htmlFor="email">
                                Email Address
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

                        <div style={{ marginBottom: 32 }}>
                            <label className="input-label" htmlFor="password">
                                Password
                            </label>
                            <input
                                id="password"
                                type="password"
                                required
                                className="input-field"
                                placeholder="••••••••"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                            />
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
                                    Authenticating...
                                </>
                            ) : (
                                <>
                                    Sign In <ArrowRight size={18} />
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
                        Don&apos;t have a store account?{" "}
                        <Link
                            href="/signup"
                            style={{
                                color: "var(--accent-primary)",
                                textDecoration: "none",
                                fontWeight: 500,
                            }}
                        >
                            Sign up here
                        </Link>
                    </div>
                </div>
            </div>
        </div>
    );
}
