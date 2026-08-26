import fs from 'fs';
import path from 'path';

export interface OrderItem {
  name: string;
  quantity: number;
  final_sale: boolean;
}

export interface SanitizedOrder {
  order_id: string;
  membership_tier: string;
  items: OrderItem[];
  placed_at: string;
  status: string;
  status_updated_at: string;
  shipped_at: string | null;
  delivered_at: string | null;
  carrier: string | null;
  tracking_number: string | null;
  estimated_delivery: string | null;
  customer_safe_message: string;
}

export interface OrderLookupResult {
  found: boolean;
  order?: SanitizedOrder;
  error?: string;
}

export class OrderTool {
  private ordersData: any;
  public snapshotAt: string = '';

  constructor(private ordersFilePath: string) {
    this.loadOrders();
  }

  private loadOrders() {
    const raw = fs.readFileSync(this.ordersFilePath, 'utf-8');
    const parsed = JSON.parse(raw);
    this.ordersData = parsed.orders;
    this.snapshotAt = parsed.snapshot_at;
  }

  /**
   * Normalizes the user input order ID.
   * e.g., "ord-1007", "ord 1007", "ORD1007", "  ord-1007  " -> "ORD-1007"
   */
  public normalizeOrderId(input: string): string {
    let clean = input.trim().toUpperCase();
    
    // Replace spaces or multiple symbols between ORD and numbers with a single hyphen
    // e.g. "ORD 1007" or "ORD1007" -> "ORD-1007"
    if (clean.startsWith('ORD')) {
      const rest = clean.substring(3).replace(/[^0-9]/g, '');
      if (rest.length > 0) {
        return `ORD-${rest}`;
      }
    }
    
    return clean;
  }

  public lookup(orderIdInput: string): OrderLookupResult {
    if (!orderIdInput) {
      return { found: false, error: "Missing order ID." };
    }

    const normalizedId = this.normalizeOrderId(orderIdInput);
    const order = this.ordersData.find((o: any) => o.order_id === normalizedId);

    if (!order) {
      return { found: false, error: `Order ${normalizedId} not found.` };
    }

    // Determine status
    const status = order.status;

    // Filter and sanitize order data.
    // Stale delivery fields for cancelled or returned orders must be cleaned up to prevent model hallucination.
    const isCancelledOrReturned = status === 'cancelled' || status === 'returned';

    const sanitizedItems: OrderItem[] = order.items.map((item: any) => ({
      name: item.name,
      quantity: item.quantity,
      final_sale: item.final_sale
    }));

    const sanitizedOrder: SanitizedOrder = {
      order_id: order.order_id,
      membership_tier: order.membership_tier,
      items: sanitizedItems,
      placed_at: order.placed_at,
      status: order.status,
      status_updated_at: order.status_updated_at,
      // Carrier details are stale for cancelled or returned orders.
      shipped_at: isCancelledOrReturned ? null : order.shipped_at,
      delivered_at: isCancelledOrReturned ? null : order.delivered_at,
      carrier: isCancelledOrReturned ? null : order.carrier,
      tracking_number: isCancelledOrReturned ? null : order.tracking_number,
      estimated_delivery: isCancelledOrReturned ? null : order.estimated_delivery,
      customer_safe_message: order.customer_safe_message
    };

    return { found: true, order: sanitizedOrder };
  }
}
