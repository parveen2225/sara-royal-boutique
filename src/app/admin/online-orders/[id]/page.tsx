"use client";

import { use, useEffect, useState } from "react";
import { Form } from "react-bootstrap";
import CommonButton from "@/components/common/ui/commonButton/CommonButton";
import CommonModal from "@/components/common/Modal/CommonModal";
import PageHeader from "@/components/admin/ui/PageHeader";
import { errorMessage } from "@/lib/api/suitsApi";
import { ordersApi } from "@/lib/api/ordersApi";
import { onlineOrdersApi, type OnlineOrderDetail } from "@/lib/api/onlineOrdersApi";
import { ORDER_STATUS_LABELS, isCustomerOrderStatus } from "@/lib/orderInquiryStatus";
import { formatInrPaise } from "@/lib/money";
import "@/components/admin/suits/suits.scss";

type Dialog = null | "confirm" | "cancel";
const when = (d?: string) => (d ? new Date(d).toLocaleString("en-IN") : "—");
const EMPTY = { name: "", phone: "", address: "", pincode: "", paymentMethod: "cod", paid: false, deliveryCharge: "", notes: "", acceptPrice: false, reason: "" };

export default function OnlineOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [o, setO] = useState<OnlineOrderDetail | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [dialogError, setDialogError] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    onlineOrdersApi.get(id).then((d) => !cancelled && setO(d)).catch((e) => !cancelled && setError(errorMessage(e, "Could not load the online order.")));
    return () => { cancelled = true; };
  }, [id, tick]);

  if (error && !o) return <div className="admin_error_banner" role="alert">{error}</div>;
  if (!o) return null;

  const awaiting = o.inquiryStatus === "awaiting_confirmation";
  const priceChanged = Boolean(o.current?.items.some((c, k) => c.unitPricePaise !== undefined && c.unitPricePaise !== o.items[k].unitPricePaise));
  const stockIssue = Boolean(o.current && !o.current.canCheckout);
  const openDialog = (d: Dialog) => { setDialogError(""); setForm({ ...EMPTY, name: o.customer.name }); setDialog(d); };
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true); setDialogError(""); setError(""); setNotice("");
    try { await fn(); setNotice(ok); setDialog(null); setTick((t) => t + 1); }
    catch (e) { const m = errorMessage(e); if (dialog) setDialogError(m); else setError(m); }
    finally { setBusy(false); }
  };
  const confirm = () => run(() => onlineOrdersApi.confirm(o.id, {
    customer: { name: form.name, phone: form.phone, address: form.address, pincode: form.pincode },
    paymentMethod: form.paymentMethod, paymentStatus: form.paid ? "paid" : "pending", deliveryCharge: form.deliveryCharge || undefined,
    notes: form.notes, acceptPriceChange: form.acceptPrice,
  }), "Order confirmed: the Suit Order was created and the stock deducted.");
  const orderLabel = o.order && isCustomerOrderStatus(o.status) ? ORDER_STATUS_LABELS[o.status] : "";

  return (
    <section>
      <PageHeader title={o.reference}
        subtitle={<span className="ad_pill_row"><span className={`admin_pill ${o.status}`}>{o.statusLabel}</span><span className="admin_pill cod">{o.source}</span></span>}
        actions={<CommonButton role="link" to="/admin/online-orders" className="admin_outline_btn">All online orders</CommonButton>} />
      {error && <div className="admin_error_banner mb-3" role="alert">{error}</div>}
      {notice && <div className="admin_success_banner" role="status">{notice}</div>}

      <div className="admin_card admin_card_pad mb-3">
        {awaiting && (<>
          <p className="small text-muted mb-2">The customer opened WhatsApp with this order. Nothing is confirmed, paid or deducted yet. Confirm it once you have agreed availability, shipping and payment in the chat.</p>
          {(priceChanged || stockIssue) && <div className="admin_error_banner mb-2" role="alert">{stockIssue ? "Some items are no longer in stock in this quantity (see Current below)." : ""} {priceChanged ? "A price changed since checkout: confirming uses the current price." : ""}</div>}
          <div className="admin_row_actions">
            <CommonButton className="admin_primary_btn admin_sm_btn" onClick={() => openDialog("confirm")}>Confirm order…</CommonButton>
            <CommonButton className="admin_danger_btn admin_sm_btn" onClick={() => openDialog("cancel")}>Cancel…</CommonButton>
          </div>
        </>)}
        {o.order && (<>
          <p className="mb-2">Confirmed as order <strong>{o.order.orderId}</strong> · <span className={`admin_pill ${o.order.status}`}>{o.order.status}</span> · customer sees <strong>{orderLabel}</strong> · {o.order.paymentMethod.toUpperCase()} {o.order.paymentStatus} · {formatInrPaise(o.order.totalPaise)}</p>
          <div className="admin_row_actions">
            {o.order.status === "confirmed" && <CommonButton className="admin_primary_btn admin_sm_btn" disabled={busy} onClick={() => run(() => ordersApi.setStatus(o.order!.id, { status: "packed" }), "Marked as Processing (packed).")}>Mark processing</CommonButton>}
            <CommonButton role="link" to={`/admin/orders/${o.order.id}`} className="admin_outline_btn admin_sm_btn">Open order {o.order.orderId} (ship, deliver, cancel, payment, invoice)</CommonButton>
          </div>
        </>)}
        {o.inquiryStatus === "cancelled" && <p className="mb-0">Cancelled {when(o.cancelledAt)} — {o.cancelReason}</p>}
      </div>

      <div className="admin_two_col mb-3">
        <div className="admin_card admin_card_pad">
          <h6>Customer</h6>
          <dl className="admin_kv">
            <dt>Name</dt><dd>{o.customer.name || "—"}</dd>
            <dt>Email</dt><dd><a href={`mailto:${o.customer.email}`}>{o.customer.email}</a></dd>
            <dt>Phone / address</dt><dd>Shared by the customer on WhatsApp (entered when you confirm)</dd>
            <dt>Started</dt><dd>{when(o.createdAt)} ({o.source})</dd>
          </dl>
        </div>
        <div className="admin_card admin_card_pad">
          <h6>History</h6>
          <ul className="admin_timeline">{o.statusHistory.map((h, i) => <li key={i}><strong>{h.status.replace(/_/g, " ")}</strong> · {when(h.at)} · {h.by}{h.note ? ` — ${h.note}` : ""}</li>)}</ul>
        </div>
      </div>

      <div className="admin_card admin_card_pad">
        <h6>Items (prices at checkout)</h6>
        <table className="admin_history_table">
          <thead><tr><th>Suit</th><th>Design / SKU</th><th>Unit price</th><th>Qty</th><th>Line total</th>{o.current && <th>Current</th>}</tr></thead>
          <tbody>
            {o.items.map((i, k) => {
              const c = o.current?.items[k];
              return (
                <tr key={`${i.suitId}:${i.variantId ?? ""}`}>
                  <td>{i.name}</td><td>{i.sku}</td><td>{formatInrPaise(i.unitPricePaise)}</td><td>{i.quantity}</td><td>{formatInrPaise(i.lineTotalPaise)}</td>
                  {o.current && <td>{c?.ok ? `${c.maxQuantity} in stock` : <span className="admin_pill out_of_stock">{(c?.issue ?? "unavailable").replace(/_/g, " ")}</span>}{c?.unitPricePaise !== undefined && c.unitPricePaise !== i.unitPricePaise ? ` · now ${formatInrPaise(c.unitPricePaise)}` : ""}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
        <dl className="admin_kv mt-3"><dt><strong>Subtotal</strong></dt><dd><strong>{formatInrPaise(o.subtotalPaise)}</strong> (shipping agreed on WhatsApp)</dd></dl>
      </div>

      {dialog && (
        <CommonModal show handleClose={() => !busy && setDialog(null)} backdrop="static" className="admin_delete_confirm_modal" heading={dialog === "confirm" ? `Confirm ${o.reference}` : `Cancel ${o.reference}`}>
          {dialogError && <div className="admin_error_banner mb-2" role="alert">{dialogError}</div>}
          <Form className="admin_form" onSubmit={(e) => e.preventDefault()}>
            {dialog === "confirm" ? (<>
              <p className="small text-muted">Creates Suit Order with these items and deducts the stock now. Enter the details the customer gave you on WhatsApp.</p>
              <Form.Label htmlFor="c-name">Customer name *</Form.Label>
              <Form.Control id="c-name" value={form.name} maxLength={120} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mb-2" />
              <Form.Label htmlFor="c-phone">WhatsApp / phone *</Form.Label>
              <Form.Control id="c-phone" value={form.phone} inputMode="tel" onChange={(e) => setForm({ ...form, phone: e.target.value })} className="mb-2" />
              <Form.Label htmlFor="c-address">Delivery address *</Form.Label>
              <Form.Control id="c-address" as="textarea" rows={2} value={form.address} maxLength={500} onChange={(e) => setForm({ ...form, address: e.target.value })} className="mb-2" />
              <Form.Label htmlFor="c-pin">PIN code *</Form.Label>
              <Form.Control id="c-pin" value={form.pincode} inputMode="numeric" maxLength={6} onChange={(e) => setForm({ ...form, pincode: e.target.value })} className="mb-2" />
              <Form.Label htmlFor="c-pay">Payment method *</Form.Label>
              <Form.Select id="c-pay" value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })} className="mb-2"><option value="cod">Cash on Delivery</option><option value="upi">Prepaid UPI</option></Form.Select>
              <Form.Check id="c-paid" type="checkbox" label="Payment already received" checked={form.paid} onChange={(e) => setForm({ ...form, paid: e.target.checked })} className="mb-2" />
              <Form.Label htmlFor="c-ship">Delivery charge (₹)</Form.Label>
              <Form.Control id="c-ship" value={form.deliveryCharge} inputMode="decimal" onChange={(e) => setForm({ ...form, deliveryCharge: e.target.value })} className="mb-2" />
              <Form.Label htmlFor="c-notes">Notes</Form.Label>
              <Form.Control id="c-notes" value={form.notes} maxLength={800} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="mb-2" />
              {priceChanged && <Form.Check id="c-accept" type="checkbox" label="A price changed since checkout: use the current prices" checked={form.acceptPrice} onChange={(e) => setForm({ ...form, acceptPrice: e.target.checked })} className="mb-2" />}
            </>) : (<>
              <p className="small text-muted">For an order the customer did not go ahead with. No stock is involved.</p>
              <Form.Label htmlFor="x-reason">Reason *</Form.Label>
              <Form.Control id="x-reason" value={form.reason} maxLength={500} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="mb-2" />
            </>)}
            <div className="admin_delete_confirm_actions">
              <CommonButton className="admin_outline_btn admin_sm_btn" onClick={() => setDialog(null)} disabled={busy}>Close</CommonButton>
              {dialog === "confirm"
                ? <CommonButton className="admin_primary_btn admin_sm_btn" onClick={confirm} disabled={busy}>{busy ? "Confirming…" : "Confirm & deduct stock"}</CommonButton>
                : <CommonButton className="admin_danger_btn admin_sm_btn" onClick={() => run(() => onlineOrdersApi.cancel(o.id, form.reason), "Online order cancelled.")} disabled={busy}>Cancel online order</CommonButton>}
            </div>
          </Form>
        </CommonModal>
      )}
    </section>
  );
}
