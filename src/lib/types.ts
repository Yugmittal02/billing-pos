/* ─── Core Types ─── */

export type GSTRate = 0 | 5 | 12 | 18 | 28;
export type BusinessDomain =
    | "cafe"
    | "grocery"
    | "retail"
    | "pharmacy"
    | "bookstore"
    | "service"
    | "electronics";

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
    store_type?: BusinessDomain; // Domain — set once at registration, immutable
    domain_locked?: boolean; // true once domain has been set
    name: string;
    slug: string;
    gstin: string;
    address: string;
    phone: string;
    currency?: string; // e.g. "INR"
    logo_url: string | null;
    created_at: string;
    tables?: string[];
    customDomain?: string;
    delivery_charge?: number;
    delivery_free_above?: number;
}

export interface Product {
    id: string;
    tenant_id: string;
    store_id: string;
    name: string;
    category: string;
    hsn_code: string;
    gst_rate: GSTRate;
    price: number;
    purchase_price?: number; // Cost price for margin calc
    stock: number;
    low_stock_threshold: number;
    is_available: boolean;
    image_url: string | null;
    barcode?: string | null;
    created_at: string;

    // Grocery / Retail
    mrp?: number;

    // Pharmacy
    expiry_date?: string | null;
    batch_number?: string | null;
    manufacturer?: string | null;

    // Bookstore
    isbn?: string | null;
    author?: string | null;
    publisher?: string | null;
    genre?: string | null;
    language?: string | null;

    // Electronics
    brand?: string | null;
    model?: string | null;
    warranty_months?: number | null;
}

export type OrderStatus = "pending" | "preparing" | "ready" | "served" | "paid" | "cancelled";
export type TableStatus = "available" | "occupied" | "bill_pending";

export interface TableState {
    tableId: string;
    status: TableStatus;
    orderId?: string;
    orderNumber?: number;
    total?: number;
    openedAt?: string;
}

export interface Order {
    id: string;
    store_id: string;
    table_id: string;
    order_number: number;
    status: OrderStatus;
    customer_name: string | null;
    customer_phone?: string | null;
    subtotal: number;
    total_gst: number;
    discount_amount?: number;
    grand_total: number;
    payment_method?: string;
    items?: OrderItem[]; // Embedded for Firestore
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
    // Pharmacy fields
    batch_number?: string;
    expiry_date?: string;
    // Electronics
    imei?: string;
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
    // Per-item overrides for pharmacy
    batchNumber?: string;
    expiryDate?: string;
    imei?: string;
}

export interface Customer {
    id: string;
    store_id: string;
    phone: string;
    name: string;
    email?: string;
    total_spent: number;
    total_orders: number;
    loyalty_points: number;
    membership_level?: "silver" | "gold" | "platinum";
    last_visit: string;
    created_at: string;
}

export interface DailyStats {
    date: string;
    revenue: number;
    orders: number;
    profit?: number;
}

export interface StaffMember {
    uid: string;
    email: string;
    name: string;
    role: UserRole;
    store_id: string;
    added_at: string;
}

/* ─── Appointment (Service domain) ─── */
export interface Appointment {
    id: string;
    store_id: string;
    customer_id: string;
    customer_name: string;
    service_name: string;
    staff_uid?: string;
    scheduled_at: string;
    duration_minutes: number;
    status: "scheduled" | "in_progress" | "completed" | "cancelled";
    notes?: string;
    created_at: string;
}
