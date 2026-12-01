// Customer WhatsApp checkout -> order inquiry -> admin confirmation, against an in-memory MongoDB.
// Firebase is never contacted: ID-token verification is replaced by a stub (test-only hook, refused outside NODE_ENV=test).
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { startTestEnv, makeReq, json } from "./helpers/testEnv.mjs";

let env, V, RL, Suit, Inquiry, Order, Settings, Admin, signAdminToken, R = {};
const TOKENS = {
  "tok-alice-0000000000000000": { uid: "uid-alice", email: "Alice@Example.com", email_verified: true, name: "Alice Kaur", firebase: { sign_in_provider: "password" } },
  "tok-bob-00000000000000000000": { uid: "uid-bob", email: "bob@example.com", email_verified: true, name: "Bob", firebase: { sign_in_provider: "password" } },
  "tok-unverified-000000000000": { uid: "uid-new", email: "new@example.com", email_verified: false, firebase: { sign_in_provider: "password" } },
};
const ALICE = "tok-alice-0000000000000000", BOB = "tok-bob-00000000000000000000";
const ctx = (k, v) => ({ params: Promise.resolve({ [k]: v }) });
let ipN = 0; const ip = () => `10.66.${Math.floor(++ipN / 250)}.${ipN % 250}`;

before(async () => {
  env = await startTestEnv();
  V = await import("../src/lib/customerAuth/verifyToken.ts");
  RL = await import("../src/lib/rateLimit.ts");
  V.setCustomerTokenVerifierForTests(async (t) => { const d = TOKENS[t]; if (!d) throw new Error("bad token"); return d; });
  ({ default: Suit } = await import("../src/models/UnstitchedSuit.ts"));
  ({ default: Inquiry } = await import("../src/models/OrderInquiry.ts"));
  ({ default: Order } = await import("../src/models/SuitOrder.ts"));
  ({ default: Settings } = await import("../src/models/SiteSettings.ts"));
  ({ default: Admin } = await import("../src/models/Admin.js"));
  ({ signAdminToken } = await import("../src/lib/auth/session.ts"));
  R.mine = await import("../src/app/api/customer/orders/route.ts");
  R.mineOne = await import("../src/app/api/customer/orders/[reference]/route.ts");
  R.list = await import("../src/app/api/admin/order-inquiries/route.ts");
  R.one = await import("../src/app/api/admin/order-inquiries/[id]/route.ts");
  R.confirm = await import("../src/app/api/admin/order-inquiries/[id]/confirm/route.ts");
  R.cancel = await import("../src/app/api/admin/order-inquiries/[id]/cancel/route.ts");
  R.status = await import("../src/app/api/admin/orders/[id]/status/route.ts");
  R.validate = await import("../src/app/api/suit-cart/validate/route.ts");
});
after(async () => { V?.setCustomerTokenVerifierForTests(null); await env?.stop(); });
beforeEach(async () => { for (const u of ["uid-alice", "uid-bob"]) RL.resetRateLimit(`checkout-uid:${u}`); await env.reset(); await Settings.create({ key: "main", whatsappNumber: "919999999999", boutiqueName: "Sara Royal Boutique" }); });

const auth = (token) => (token ? { authorization: `Bearer ${token}` } : {});
const checkout = async (token, body) => json(await R.mine.POST(await makeReq("/api/customer/orders", { method: "POST", body, headers: auth(token), ip: ip() })));
const myOrders = async (token) => json(await R.mine.GET(await makeReq("/api/customer/orders", { headers: auth(token), ip: ip() })));
const myOrder = async (token, ref) => json(await R.mineOne.GET(await makeReq(`/api/customer/orders/${ref}`, { headers: auth(token), ip: ip() }), ctx("reference", ref)));
const admin = async (role = "owner", permissions = {}) => {
  const a = await Admin.create({ name: role, email: `${role}${Math.random().toString(36).slice(2, 7)}@t.local`, password: await bcrypt.hash("x-not-used-1234", 4), role, permissions });
  return signAdminToken({ id: String(a._id), email: a.email, role: role === "staff" ? "staff" : "owner" });
};
const aList = async (tok, qs = "") => json(await R.list.GET(await makeReq(`/api/admin/order-inquiries${qs}`, { token: tok })));
const aGet = async (tok, id) => json(await R.one.GET(await makeReq(`/api/admin/order-inquiries/${id}`, { token: tok }), ctx("id", id)));
const aConfirm = async (tok, id, body) => json(await R.confirm.POST(await makeReq(`/api/admin/order-inquiries/${id}/confirm`, { method: "POST", token: tok, body, ip: ip() }), ctx("id", id)));
const aCancel = async (tok, id, reason) => json(await R.cancel.POST(await makeReq(`/api/admin/order-inquiries/${id}/cancel`, { method: "POST", token: tok, body: { reason } }), ctx("id", id)));
const confirmBody = (o = {}) => ({ customer: { name: "Alice Kaur", phone: "98765 43210", address: "House 12, Sector 5, Kharar", pincode: "140301" }, paymentMethod: "cod", deliveryCharge: 80, ...o });

const img = (f) => ({ url: `https://res.cloudinary.com/demo/image/upload/v1/sara-royal/${f}.jpg`, publicId: `sara-royal/${f}` });
let skuN = 0;
const mkPlain = (over = {}) => Suit.create({ sku: `SR-${String(++skuN).padStart(4, "0")}`, name: `Plain ${skuN}`, originalPricePaise: 200000, salePricePaise: 150000, stock: 5, fabricImages: [img("p")], status: "published", ...over });
const mkVariants = async () => {
  const sku = `SR-${String(++skuN).padStart(4, "0")}`;
  return Suit.create({ sku, name: "Five Colour", originalPricePaise: 300000, salePricePaise: 250000, stock: 3, fabricImages: [img("c")], status: "published", variantSeq: 3,
    variants: [{ code: `${sku}-V1`, images: [img("v1")], stock: 1 }, { code: `${sku}-V2`, images: [img("v2")], stock: 0 }, { code: `${sku}-V3`, images: [img("v3")], stock: 2 }] });
};
const vline = (s, k, quantity = 1) => ({ id: String(s._id), variantId: String(s.variants[k]._id), quantity });

test("checkout needs a verified customer: 401 without / with a bad token, 403 unverified; nothing is created", async () => {
  const s = await mkPlain();
  assert.equal((await checkout(null, { items: [{ id: String(s._id), quantity: 1 }] })).status, 401);
  assert.equal((await checkout("tok-forged-000000000000000000", { items: [{ id: String(s._id), quantity: 1 }] })).status, 401);
  assert.equal((await checkout("tok-unverified-000000000000", { items: [{ id: String(s._id), quantity: 1 }] })).status, 403);
  assert.equal((await myOrders(null)).status, 401);
  assert.equal(await Inquiry.countDocuments(), 0);
});

test("checkout: prices/SKUs from the database (client prices and UIDs ignored), reference + WhatsApp link, stock untouched", async () => {
  const p = await mkPlain(), v = await mkVariants();
  const r = await checkout(ALICE, { items: [{ id: String(p._id), quantity: 2, unitPricePaise: 1, name: "hacked" }, vline(v, 2, 2)], customerUid: "uid-bob", subtotalPaise: 1, idempotencyKey: "cart-aaaaaaaa1" });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const o = r.body.data.order;
  assert.match(o.reference, /^SRW-\d{4}-0001$/);
  assert.equal(o.status, "awaiting_confirmation"); assert.equal(o.statusLabel, "Awaiting Confirmation");
  assert.deepEqual(o.items.map((i) => [i.sku, i.quantity, i.unitPricePaise, i.lineTotalPaise, i.name]), [[p.sku, 2, 150000, 300000, p.name], [`${v.sku}-V3`, 2, 250000, 500000, "Five Colour"]]);
  assert.equal(o.subtotalPaise, 800000); assert.equal(o.shippingStatus, "pending_confirmation");
  const doc = await Inquiry.findOne({ reference: o.reference }).lean();
  assert.equal(doc.customerUid, "uid-alice", "UID from the verified token, never the body");
  assert.equal(doc.customerEmail, "alice@example.com");
  const text = decodeURIComponent(r.body.data.whatsappUrl.split("text=")[1]);
  assert.match(r.body.data.whatsappUrl, /^https:\/\/wa\.me\/919999999999\?text=/);
  for (const s of [`Order reference: ${o.reference}`, `Design: ${v.sku}-V3`, "Quantity: 2", "Products total: ₹8,000", `/suits/${v._id}?v=${v.variants[2]._id}`, "Cash on Delivery or Prepaid UPI", "shipping charges"]) assert.ok(text.includes(s), s);
  assert.equal((await Suit.findById(p._id).lean()).stock, 5, "opening WhatsApp deducts nothing");
  assert.equal((await Suit.findById(v._id).lean()).variants[2].stock, 2);
  assert.equal(await Order.countDocuments(), 0, "no confirmed order is created");
});

test("no duplicates: same key, double click, or the same cart again return the first inquiry; a different cart is a new one", async () => {
  const p = await mkPlain();
  const body = { items: [{ id: String(p._id), quantity: 1 }], idempotencyKey: "cart-bbbbbbbb1" };
  const results = await Promise.all([checkout(ALICE, body), checkout(ALICE, body), checkout(ALICE, body)]); // concurrent clicks
  assert.equal(new Set(results.map((r) => r.body.data.order.reference)).size, 1);
  assert.equal(results.filter((r) => r.status === 201).length, 1);
  const again = await checkout(ALICE, { items: [{ id: String(p._id), quantity: 1 }], idempotencyKey: "cart-cccccccc1" }); // new key, same cart
  assert.equal(again.status, 200); assert.equal(again.body.data.duplicate, true);
  const other = await checkout(ALICE, { items: [{ id: String(p._id), quantity: 2 }] });
  assert.equal(other.status, 201);
  assert.equal(await Inquiry.countDocuments(), 2);
});

test("sold-out designs and quantities above stock are rejected with per-line issues; nothing is created", async () => {
  const v = await mkVariants(), p = await mkPlain({ stock: 1 });
  const sold = await checkout(ALICE, { items: [vline(v, 1)] });
  assert.equal(sold.status, 409);
  assert.equal(sold.body.data.items[0].issue, "out_of_stock");
  const tooMany = await checkout(ALICE, { items: [{ id: String(p._id), quantity: 2 }] });
  assert.equal(tooMany.status, 409);
  assert.equal(tooMany.body.data.items[0].issue, "insufficient_stock");
  const noDesign = await checkout(ALICE, { items: [{ id: String(v._id), quantity: 1 }] }); // a variant suit needs a design
  assert.equal(noDesign.status, 409);
  await Suit.updateOne({ _id: p._id }, { $set: { status: "draft" } });
  assert.equal((await checkout(ALICE, { items: [{ id: String(p._id), quantity: 1 }] })).status, 409);
  assert.equal((await checkout(ALICE, { items: [{ id: "not-an-id", quantity: 1 }] })).status, 400);
  assert.equal(await Inquiry.countDocuments(), 0);
});

test("My Orders: a customer sees only their own orders; another customer's reference is a 404", async () => {
  const p = await mkPlain();
  const a = (await checkout(ALICE, { items: [{ id: String(p._id), quantity: 1 }] })).body.data.order;
  const b = (await checkout(BOB, { items: [{ id: String(p._id), quantity: 2 }] })).body.data.order;
  const mine = await myOrders(ALICE);
  assert.deepEqual(mine.body.data.items.map((o) => o.reference), [a.reference]);
  assert.equal(JSON.stringify(mine.body).includes("uid-alice"), false, "no UID in responses");
  assert.equal((await myOrder(ALICE, a.reference)).status, 200);
  assert.equal((await myOrder(ALICE, b.reference)).status, 404, "Bob's order is invisible to Alice");
  assert.equal((await myOrder(BOB, a.reference)).status, 404);
  assert.equal((await myOrder(ALICE, "../../etc")).status, 404);
  assert.equal(mine.res.headers.get("cache-control"), "private, no-store");
});

test("admin: list/search, confirm creates the real order (stock deducted by the order rules), customer sees status changes", async () => {
  const v = await mkVariants();
  const ref = (await checkout(ALICE, { items: [vline(v, 0), vline(v, 2, 2)] })).body.data.order.reference;
  const owner = await admin();
  assert.equal((await aList(null)).status, 401, "admin endpoints need the admin session");
  assert.equal((await aList(await admin("staff", { products: true }))).status, 403, "and the orders permission");
  const list = await aList(owner, `?q=${encodeURIComponent("alice@")}`);
  assert.equal(list.body.data.total, 1);
  const row = list.body.data.items[0];
  assert.deepEqual([row.reference, row.customer.email, row.customer.name, row.status], [ref, "alice@example.com", "Alice Kaur", "awaiting_confirmation"]);
  assert.equal((await aList(owner, "?status=confirmed")).body.data.total, 0);
  assert.equal((await aList(owner, `?q=${v.sku}-V3`)).body.data.total, 1, "search by design SKU");

  assert.equal((await aConfirm(owner, row.id, { paymentMethod: "cod" })).status, 400, "delivery details are required to confirm");
  const c = await aConfirm(owner, row.id, confirmBody());
  assert.equal(c.status, 200, JSON.stringify(c.body));
  assert.equal(c.body.data.status, "confirmed");
  assert.match(c.body.data.order.orderId, /^SRO-\d{4}-0001$/);
  const after = await Suit.findById(v._id).lean();
  assert.deepEqual([after.variants[0].stock, after.variants[2].stock, after.stock], [0, 0, 0], "deducted once, per design");
  const order = await Order.findById(c.body.data.order.id).lean();
  assert.match(order.notes, new RegExp(`Online order ${ref}`));
  assert.equal(order.totalPaise, 750000 + 8000);
  // confirming again is a no-op (same order, no second deduction)
  const again = await aConfirm(owner, row.id, confirmBody());
  assert.equal(again.body.data.order.id, c.body.data.order.id);
  assert.equal(await Order.countDocuments(), 1);

  let mine = (await myOrder(ALICE, ref)).body.data;
  assert.deepEqual([mine.status, mine.statusLabel, mine.orderId, mine.totalPaise], ["confirmed", "Confirmed", order.orderId, 758000]);
  await json(await R.status.POST(await makeReq(`/api/admin/orders/${order._id}/status`, { method: "POST", token: owner, body: { status: "packed" } }), ctx("id", String(order._id))));
  mine = (await myOrder(ALICE, ref)).body.data;
  assert.deepEqual([mine.status, mine.statusLabel], ["processing", "Processing"]);
  assert.equal((await aList(owner, "?status=processing")).body.data.total, 1);
  await json(await R.status.POST(await makeReq(`/api/admin/orders/${order._id}/status`, { method: "POST", token: owner, body: { status: "shipped", courierName: "Delhivery", trackingNumber: "AWB123" } }), ctx("id", String(order._id))));
  mine = (await myOrder(ALICE, ref)).body.data;
  assert.deepEqual([mine.status, mine.courier.name, mine.courier.trackingNumber], ["shipped", "Delhivery", "AWB123"]);
  assert.equal((await aCancel(owner, row.id, "changed mind")).status, 409, "a confirmed inquiry is cancelled on its order");
});

test("admin: confirming refuses a silently changed price; cancel works only before confirmation and never touches stock", async () => {
  const p = await mkPlain({ stock: 4 });
  const ref = (await checkout(ALICE, { items: [{ id: String(p._id), quantity: 1 }] })).body.data.order.reference;
  const owner = await admin();
  const id = String((await Inquiry.findOne({ reference: ref }).lean())._id);
  await Suit.updateOne({ _id: p._id }, { $set: { salePricePaise: 160000 } });
  const blocked = await aConfirm(owner, id, confirmBody());
  assert.equal(blocked.status, 409);
  assert.match(blocked.body.message, /price changed/i);
  assert.equal(await Order.countDocuments(), 0);
  const detail = (await aGet(owner, id)).body.data;
  assert.equal(detail.current.items[0].unitPricePaise, 160000, "admin sees the current price");
  assert.equal((await aCancel(owner, id, "x")).status, 400, "a reason is required");
  const c = await aCancel(owner, id, "Customer did not reply");
  assert.equal(c.status, 200);
  assert.equal(c.body.data.status, "cancelled");
  assert.equal((await Suit.findById(p._id).lean()).stock, 4);
  assert.equal((await myOrder(ALICE, ref)).body.data.statusLabel, "Cancelled");
  assert.equal((await aConfirm(owner, id, confirmBody())).status, 409, "a cancelled inquiry cannot be confirmed");
  // the same checkout key after cancellation is refused (the client then retries with a new key), never the old inquiry
  const doc = await Inquiry.findOne({ reference: ref }).lean();
  await Inquiry.updateOne({ _id: doc._id }, { $set: { idempotencyKey: "cart-dddddddd1" } });
  const used = await checkout(ALICE, { items: [{ id: String(p._id), quantity: 1 }], idempotencyKey: "cart-dddddddd1" });
  assert.deepEqual([used.status, used.body.data.code], [409, "checkout_used"]);
  const fresh = await checkout(ALICE, { items: [{ id: String(p._id), quantity: 1 }], idempotencyKey: "cart-eeeeeeee1" });
  assert.equal(fresh.status, 201, "a new checkout after cancellation creates a new inquiry");
});

test("the public cart re-check is unchanged by the refactor", async () => {
  const v = await mkVariants();
  const r = await json(await R.validate.POST(await makeReq("/api/suit-cart/validate", { method: "POST", body: { items: [vline(v, 0), vline(v, 1)] }, ip: ip() })));
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.data.items.map((i) => [i.ok, i.issue ?? null, i.variantCode]), [[true, null, `${v.sku}-V1`], [false, "out_of_stock", `${v.sku}-V2`]]);
  assert.equal(r.body.data.canCheckout, false);
});
