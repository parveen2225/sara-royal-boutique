"use client";

// Customer order history (My Account > My Orders) and one order's details. Data comes from /api/customer/orders, which
// only ever returns the signed-in customer's own orders (scoped to the verified Firebase UID on the server).
import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useAuth } from "./AuthProvider";
import { BagIcon, CalendarIcon, CheckIcon, LockIcon } from "./icons";
import { AccountPage, LoadingCard, NotConfigured, Notice } from "./ui";
import { formatInrPaise } from "@/lib/money";
import {
  ORDER_STATUS_HINTS, PAYMENT_OPTIONS_TEXT, SHIPPING_PENDING_TEXT, type CustomerOrderStatus,
} from "@/lib/orderInquiryStatus";
import { getWhatsAppUrl } from "@/utils/whatsapp";
import "./orders.scss";

export type OrderItem = { suitId: string; variantId: string | null; name: string; sku: string; suitSku: string; image: string; unitPricePaise: number; quantity: number; lineTotalPaise: number };
export type CustomerOrder = {
  reference: string; status: CustomerOrderStatus; statusLabel: string; items: OrderItem[]; itemCount: number; subtotalPaise: number;
  shippingStatus: string; orderId?: string; deliveryChargePaise?: number; totalPaise?: number;
  courier?: { name: string; trackingNumber: string; trackingUrl: string }; source: string; createdAt: string; updatedAt: string;
};

const STEPS: CustomerOrderStatus[] = ["awaiting_confirmation", "confirmed", "processing", "shipped", "delivered"];
const STEP_LABEL: Record<string, string> = { awaiting_confirmation: "Requested", confirmed: "Confirmed", processing: "Processing", shipped: "Shipped", delivered: "Delivered" };
const orderDate = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const productHref = (i: OrderItem) => (i.variantId ? `/suits/${i.suitId}?v=${encodeURIComponent(i.variantId)}` : `/suits/${i.suitId}`);

export function OrderStatusPill({ status, label }: { status: CustomerOrderStatus; label: string }) {
  return <span className={`acct_status is_${status}`}>{status === "delivered" && <CheckIcon size={12} />}{label}</span>;
}

function Thumb({ src, alt, size = 64 }: { src: string; alt: string; size?: number }) {
  return (
    <span className="acct_order_thumb" style={{ width: size, height: Math.round(size * 1.25) }}>
      {src ? <Image src={src} alt={alt} fill sizes={`${size}px`} /> : <BagIcon size={20} />}
    </span>
  );
}

async function readJson<T>(r: Response, fallback: string): Promise<T> {
  const b = await r.json().catch(() => null);
  if (!r.ok) throw Object.assign(new Error(b?.message ?? fallback), { status: r.status });
  return b.data as T;
}

/** My Account panel: the customer's orders, newest first. */
export function MyOrdersPanel() {
  const { authFetch } = useAuth();
  const [orders, setOrders] = useState<CustomerOrder[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0); // "Try again" after an error
  useEffect(() => {
    let cancelled = false;
    authFetch("/api/customer/orders")
      .then((r) => readJson<{ items: CustomerOrder[] }>(r, "Could not load your orders."))
      .then((d) => { if (!cancelled) { setOrders(d.items); setError(""); } })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : "Could not load your orders."); });
    return () => { cancelled = true; };
  }, [authFetch, attempt]);

  return (
    <section className="acct_panel acct_orders" aria-labelledby="acct-orders-title" id="my-orders">
      <header className="acct_panel_head">
        <span className="acct_panel_icon"><BagIcon size={20} /></span>
        <div><h2 id="acct-orders-title">My Orders</h2><p>{orders && orders.length > 0 ? `${orders.length} ${orders.length === 1 ? "order" : "orders"} · tap one to see its status` : "Orders you started with WhatsApp Checkout"}</p></div>
      </header>
      {error && (
        <Notice tone="error">
          <p>{error}</p>
          <button type="button" className="acct_btn is_small" onClick={() => { setError(""); setOrders(null); setAttempt((n) => n + 1); }}>Try again</button>
        </Notice>
      )}
      {!orders && !error && (
        <ul className="acct_order_list acct_order_skeleton" aria-busy="true" aria-label="Loading your orders">
          {[0, 1, 2].map((n) => <li key={n} aria-hidden="true"><span className="acct_skel_thumb" /><span className="acct_skel_lines"><i /><i /><i /></span></li>)}
        </ul>
      )}
      {orders && orders.length === 0 && (
        <div className="acct_orders_empty">
          <span className="acct_orders_empty_icon" aria-hidden="true"><BagIcon size={26} /></span>
          <p><strong>No orders yet.</strong> When you check out on WhatsApp, your order appears here with its status.</p>
          <Link href="/collections" className="acct_btn is_solid is_small">Browse unstitched suits</Link>
        </div>
      )}
      {orders && orders.length > 0 && (
        <ul className="acct_order_list">
          {orders.map((o) => {
            const first = o.items[0];
            return (
              <li key={o.reference}>
                <Link href={`/my-account/orders/${o.reference}`} className="acct_order_row" aria-label={`Order ${o.reference}, ${o.statusLabel}`}>
                  <Thumb src={first?.image ?? ""} alt="" />
                  <span className="acct_order_main">
                    <span className="acct_order_top"><strong className="acct_order_ref">{o.reference}</strong><OrderStatusPill status={o.status} label={o.statusLabel} /></span>
                    <span className="acct_order_name">{first?.name}{o.items.length > 1 ? ` + ${o.items.length - 1} more` : ""}</span>
                    <span className="acct_order_meta">
                      {first && <span>Design {first.sku}</span>}
                      <span>Qty {o.itemCount}</span>
                      <span><CalendarIcon size={13} /> {orderDate(o.createdAt)}</span>
                    </span>
                  </span>
                  <span className="acct_order_side">
                    <strong>{formatInrPaise(o.totalPaise ?? o.subtotalPaise)}</strong>
                    <small>{o.totalPaise !== undefined ? "incl. shipping" : "Shipping pending"}</small>
                    <span className="acct_order_view" aria-hidden="true">View details ›</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** /my-account/orders/[reference] */
export function OrderDetailsView({ reference }: { reference: string }) {
  const { configured, loading, user, verified, authFetch } = useAuth();
  const [order, setOrder] = useState<CustomerOrder | null>(null);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);
  const [attempt, setAttempt] = useState(0); // "Try again" after an error

  useEffect(() => {
    if (!user || !verified) return;
    let cancelled = false;
    authFetch(`/api/customer/orders/${encodeURIComponent(reference)}`)
      .then((r) => readJson<CustomerOrder>(r, "Could not load this order."))
      .then((o) => { if (!cancelled) { setOrder(o); setError(null); } })
      .catch((e) => { if (!cancelled) setError({ status: (e as { status?: number }).status, message: e instanceof Error ? e.message : "Could not load this order." }); });
    return () => { cancelled = true; };
  }, [user, verified, authFetch, reference, attempt]);

  if (!configured) return <AccountPage><NotConfigured /></AccountPage>;
  if (loading) return <AccountPage><LoadingCard /></AccountPage>;
  if (!user || !verified) {
    return (
      <AccountPage>
        <div className="acct_locked">
          <span className="acct_locked_icon"><LockIcon size={26} /></span>
          <p className="acct_eyebrow">My Orders</p>
          <h1 className="acct_title">Please log in to see this order</h1>
          <p className="acct_lead">Your orders are private to your account.</p>
          <div className="acct_actions"><Link className="acct_btn is_solid is_block" href={`/login?next=${encodeURIComponent(`/my-account/orders/${reference}`)}`}>Log in</Link></div>
        </div>
      </AccountPage>
    );
  }
  if (error) {
    return (
      <AccountPage>
        <div className="acct_locked">
          <h1 className="acct_title">{error.status === 404 ? "Order not found" : "Something went wrong"}</h1>
          <p className="acct_lead">{error.status === 404 ? "We could not find this order in your account." : error.message}</p>
          <div className="acct_actions">
            {error.status !== 404 && <button type="button" className="acct_btn is_solid is_block" onClick={() => { setError(null); setOrder(null); setAttempt((n) => n + 1); }}>Try again</button>}
            <Link className="acct_btn is_block" href="/my-account#my-orders">Back to My Orders</Link>
          </div>
        </div>
      </AccountPage>
    );
  }
  if (!order) return <AccountPage><LoadingCard /></AccountPage>;

  const o = order;
  const at = STEPS.indexOf(o.status);
  return (
    <div className="acct_page acct_account acct_order_page">
      <div className="container">
        <Link href="/my-account#my-orders" className="acct_back">← My Orders</Link>
        <section className="acct_panel acct_order_head">
          <div>
            <p className="acct_eyebrow">Order reference</p>
            <h1 className="acct_order_title">{o.reference}</h1>
            <p className="acct_order_date"><CalendarIcon size={14} /> {orderDate(o.createdAt)}{o.orderId ? ` · Order no. ${o.orderId}` : ""}</p>
          </div>
          <div className="acct_order_status">
            <OrderStatusPill status={o.status} label={o.statusLabel} />
            <p>{ORDER_STATUS_HINTS[o.status]}</p>
          </div>
          {o.status !== "cancelled" && (
            <ol className="acct_steps_bar" aria-label="Order progress">
              {STEPS.map((s, i) => <li key={s} className={i <= at ? "is_done" : ""} aria-current={i === at ? "step" : undefined}><span />{STEP_LABEL[s]}</li>)}
            </ol>
          )}
        </section>

        <div className="acct_grid">
          <section className="acct_panel" aria-labelledby="acct-items-title">
            <header className="acct_panel_head"><span className="acct_panel_icon"><BagIcon size={20} /></span><div><h2 id="acct-items-title">Items</h2><p>{o.itemCount} {o.itemCount === 1 ? "piece" : "pieces"}</p></div></header>
            <ul className="acct_order_items">
              {o.items.map((i) => (
                <li key={`${i.suitId}:${i.variantId ?? ""}`}>
                  <Thumb src={i.image} alt={i.name} size={72} />
                  <div>
                    <Link href={productHref(i)} className="acct_order_item_name">{i.name}</Link>
                    <p className="acct_order_meta"><span>{i.variantId ? `Design ${i.sku}` : `SKU ${i.sku}`}</span><span>Qty {i.quantity}</span><span>{formatInrPaise(i.unitPricePaise)} each</span></p>
                  </div>
                  <strong>{formatInrPaise(i.lineTotalPaise)}</strong>
                </li>
              ))}
            </ul>
          </section>

          <section className="acct_panel" aria-labelledby="acct-summary-title">
            <header className="acct_panel_head"><div><h2 id="acct-summary-title">Summary</h2></div></header>
            <dl className="acct_summary_rows">
              <div><dt>Products subtotal</dt><dd>{formatInrPaise(o.subtotalPaise)}</dd></div>
              <div><dt>Shipping</dt><dd>{o.deliveryChargePaise !== undefined ? formatInrPaise(o.deliveryChargePaise) : "Pending confirmation"}</dd></div>
              {o.totalPaise !== undefined && <div className="is_total"><dt>Total</dt><dd>{formatInrPaise(o.totalPaise)}</dd></div>}
            </dl>
            {o.totalPaise === undefined && <p className="acct_hint_text is_left">{SHIPPING_PENDING_TEXT} for your PIN code.</p>}
            <p className="acct_hint_text is_left">Payment: {PAYMENT_OPTIONS_TEXT}. Opening WhatsApp does not place or pay for an order; we confirm everything with you in the chat.</p>
            <a className="acct_btn is_block acct_order_help" href={getWhatsAppUrl(`Hello Sara Royal Boutique, I have a question about my order ${o.reference}.`)} target="_blank" rel="noopener noreferrer">
              Questions about this order? Message us on WhatsApp
            </a>
            {o.courier && (
              <dl className="acct_rows">
                <div><dt>Courier</dt><dd>{o.courier.name}{o.courier.trackingNumber ? ` · ${o.courier.trackingNumber}` : ""}</dd></div>
                {o.courier.trackingUrl && <div><dt>Tracking</dt><dd><a href={o.courier.trackingUrl} target="_blank" rel="noopener noreferrer">Track your parcel</a></dd></div>}
              </dl>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
