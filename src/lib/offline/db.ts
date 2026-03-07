import { get, set, del } from "idb-keyval";
import type { Product, Order } from "@/lib/types";

// Keys used in IndexedDB
const PRODUCTS_KEY = "pos_cached_products";
const PENDING_ORDERS_KEY = "pos_pending_orders";
const LAST_SYNC_KEY = "pos_last_sync_time";

/**
 * Cache complete product list for offline POS use
 */
export async function cacheProducts(products: Product[]): Promise<void> {
    await set(PRODUCTS_KEY, products);
    await set(LAST_SYNC_KEY, new Date().toISOString());
}

/**
 * Retrieve cached products
 */
export async function getCachedProducts(): Promise<Product[]> {
    const products = await get(PRODUCTS_KEY);
    return products || [];
}

/**
 * Queue an order while offline to be sent to Firebase later
 */
export async function queueOfflineOrder(orderData: any): Promise<void> {
    const pendingOrders = await getPendingOrders();
    // Generate a temporary ID for local tracking
    const offlineId = `offline_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    const newOrder = { ...orderData, _offlineId: offlineId, _queuedAt: new Date().toISOString() };

    pendingOrders.push(newOrder);
    await set(PENDING_ORDERS_KEY, pendingOrders);
}

/**
 * Get all queued offline orders
 */
export async function getPendingOrders(): Promise<any[]> {
    const orders = await get(PENDING_ORDERS_KEY);
    return orders || [];
}

/**
 * Remove an order from the offline queue (usually after successful sync)
 */
export async function removePendingOrder(offlineId: string): Promise<void> {
    const pendingOrders = await getPendingOrders();
    const updated = pendingOrders.filter(o => o._offlineId !== offlineId);
    await set(PENDING_ORDERS_KEY, updated);
}

/**
 * Get the time of the last successful product sync
 */
export async function getLastSyncTime(): Promise<string | null> {
    const time = await get(LAST_SYNC_KEY);
    return time || null;
}
