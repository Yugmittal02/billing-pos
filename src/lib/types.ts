/* ─── Core Types ─── */

export type GSTRate = 5 | 12 | 18;
export type BusinessDomain = "cafe" | "grocery" | "retail" | "pharmacy" | "bookstore" | "service";

export interface Tenant {
    id: string;
    name: string;
    domain_type: BusinessDomain;
    owner_uid: string; // Master admin
    subscription_tier: "free" | "pro" | "enterprise";
    created_at: string;
}

export type UserRole = "owner" | "manager" | "cashier" | "staff";

export interface AppUser {
    uid: string;
    email: string;
    phone?: string;
    name: string;
    tenant_roles: Record<string, UserRole>; // tenant_id -> role
    store_roles: Record<string, UserRole>;  // store_id -> role
    created_at: string;
}

export interface Store {
    id: string;
    tenant_id: string; // Foreign key replacing owner_id
    owner_id?: string; // Legacy/Migration compatibility
    store_type?: BusinessDomain; // Optional override for multi-domain tenants
    name: string;
    slug: string;
    gstin: string;
    address: string;
    phone: string;
    logo_url: string | null;
    created_at: string;
    tables?: string[];
    customDomain?: string;
}

export interface Product {
    id: string;
    tenant_id: string; // Global inventory across stores (or specific if needed)
    store_id: string;
    name: string;
    category: string;
    hsn_code: string;
    gst_rate: GSTRate;
    price: number;
    stock: number;
    low_stock_threshold: number;
    is_available: boolean;
    image_url: string | null;
    created_at: string;
    // New fields for Domain Support (Grocery/Pharmacy)
    expiry_date?: string | null;
    batch_number?: string | null;
}

export type OrderStatus = "pending" | "preparing" | "done" | "paid" | "cancelled";

export interface Order {
    id: string;
    store_id: string;
    table_id: string;
    order_number: number;
    status: OrderStatus;
    customer_name: string | null;
    subtotal: number;
    total_gst: number;
    grand_total: number;
    created_at: string;
}

export interface OrderItem {
    id: string;
    order_id: string;
    product_id: string;
    product_name: string;
    quantity: number;
    unit_price: number;
    gst_rate: GSTRate;
    gst_amount: number;
    total: number;
}

export interface Invoice {
    id: string;
    store_id: string;
    order_id: string;
    invoice_no: string;
    subtotal: number;
    cgst: number;
    sgst: number;
    discount_amount?: number;
    grand_total: number;
    customer_name?: string | null;
    customer_phone?: string | null;
    payment_method?: string;
    created_at: string;
}

/* ─── Cart types (client-side) ─── */

export interface CartItem {
    product: Product;
    quantity: number;
}

export interface Customer {
    id: string;
    store_id: string;
    phone: string;
    name: string;
    total_spent: number;
    total_orders: number;
    last_visit: string;
    created_at: string;
}

export interface DailyStats {
    date: string;
    revenue: number;
    orders: number;
}
