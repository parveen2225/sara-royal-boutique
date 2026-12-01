"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Form } from "react-bootstrap";
import CommonTable from "@/components/common/ui/CommonTable/CommonTable";
import CommonButton from "@/components/common/ui/commonButton/CommonButton";
import PageHeader from "@/components/admin/ui/PageHeader";
import EmptyState from "@/components/admin/ui/EmptyState";
import AdminIcon from "@/components/admin/ui/AdminIcon";
import { errorMessage } from "@/lib/api/suitsApi";
import { onlineOrdersApi, type OnlineOrderList } from "@/lib/api/onlineOrdersApi";
import { CUSTOMER_ORDER_STATUSES, ORDER_STATUS_LABELS } from "@/lib/orderInquiryStatus";
import { formatInrPaise } from "@/lib/money";
import "@/components/admin/suits/suits.scss";

// Online orders = customer WhatsApp checkouts (website + app). Each starts as "Awaiting Confirmation"; confirming one
// creates the real Suit Order (stock is deducted there).
const FIELDS = [
  { label: "Reference", key: "ref" },
  { label: "Customer", key: "customer" },
  { label: "Items", key: "items" },
  { label: "Subtotal", key: "subtotal" },
  { label: "Status", key: "status" },
  { label: "Actions", key: "actions" },
];

function OnlineOrdersInner() {
  const sp = useSearchParams();
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [status, setStatus] = useState(sp?.get("status") ?? "");
  const [limit, setLimit] = useState(20);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<OnlineOrderList | null>(null);
  const [error, setError] = useState("");
  const filtersActive = Boolean(q || status);

  useEffect(() => { const t = setTimeout(() => setDebouncedQ(q), 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => {
    let cancelled = false;
    onlineOrdersApi.list({ q: debouncedQ, status, page, limit })
      .then((r) => { if (!cancelled) { setResult(r); setError(""); } })
      .catch((e) => !cancelled && setError(errorMessage(e, "Could not load online orders.")));
    return () => { cancelled = true; };
  }, [debouncedQ, status, page, limit]);

  const clear = () => { setPage(1); setQ(""); setDebouncedQ(""); setStatus(""); };

  return (
    <section>
      <PageHeader title="Online Orders" count={result?.total ?? null}
        subtitle="Orders customers started with WhatsApp Checkout on the website or app. Opening WhatsApp proves nothing was sent or paid: confirm an order here only after agreeing it with the customer. Confirming creates the Suit Order and deducts stock." />
      {error && <div className="admin_error_banner" role="alert"><AdminIcon name="alert" size={16} />{error}</div>}
      <div className="ad_toolbar" role="search">
        <label className="ad_search">
          <AdminIcon name="search" size={16} />
          <Form.Control aria-label="Search online orders" placeholder="Reference, customer name / email or SKU" value={q} onChange={(e) => { setPage(1); setQ(e.target.value); }} />
        </label>
        <Form.Select aria-label="Status" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }}>
          <option value="">All statuses</option>
          {CUSTOMER_ORDER_STATUSES.map((s) => <option key={s} value={s}>{ORDER_STATUS_LABELS[s]}</option>)}
        </Form.Select>
        <Form.Select aria-label="Items per page" value={limit} onChange={(e) => { setPage(1); setLimit(Number(e.target.value)); }}>
          <option value={10}>10 per page</option><option value={20}>20 per page</option><option value={50}>50 per page</option>
        </Form.Select>
        {filtersActive && <button type="button" className="admin_outline_btn admin_sm_btn ad_toolbar_btn" onClick={clear}><AdminIcon name="x" size={14} />Clear</button>}
      </div>
      <CommonTable
        key={JSON.stringify({ debouncedQ, status, limit })}
        fields={FIELDS} loader={!result && !error} mobileCards
        pagination={(result?.pages ?? 1) > 1} totalPages={result?.pages ?? 1} totalDocs={result?.total ?? 0}
        onPageChange={({ selected }) => setPage(selected + 1)}
        empty={filtersActive
          ? <EmptyState icon="search" title="No Matching Online Orders" text="Nothing fits that search or status." action={<button type="button" className="admin_outline_btn" onClick={clear}>Clear filters</button>} />
          : <EmptyState icon="bag" title="No Online Orders Yet" text="When a logged-in customer taps WhatsApp Checkout on the website or app, the order appears here as Awaiting Confirmation." />}
      >
        {(result?.items ?? []).map((o) => (
          <tr key={o.id} className={o.status === "awaiting_confirmation" ? "is_attention" : ""}>
            <td><strong>{o.reference}</strong><small className="d-block">{new Date(o.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })} · {o.source}</small></td>
            <td><strong>{o.customer.name || "—"}</strong><small className="d-block">{o.customer.email}</small></td>
            <td><span className="ad_num">{o.itemCount}</span> <small>{o.items.length === 1 ? o.items[0].sku : `${o.items.length} designs`}</small></td>
            <td><span className="ad_num">{formatInrPaise(o.subtotalPaise)}</span></td>
            <td><span className={`admin_pill ${o.status}`}>{o.statusLabel}</span>{o.order && <small className="d-block">{o.order.orderId}</small>}</td>
            <td className="ad_actions_cell"><CommonButton role="link" to={`/admin/online-orders/${o.id}`} className="admin_outline_btn admin_sm_btn">Open</CommonButton></td>
          </tr>
        ))}
      </CommonTable>
    </section>
  );
}

export default function OnlineOrdersPage() {
  return <Suspense fallback={null}><OnlineOrdersInner /></Suspense>;
}
