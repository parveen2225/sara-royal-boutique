import mongoose, { Schema } from "mongoose";
import { INQUIRY_STATUSES } from "@/lib/orderInquiryStatus";

// An order a logged-in customer started with "WhatsApp Checkout" (website or app). It is a REQUEST, not an order:
// nothing is confirmed, paid or deducted from stock when it is created (opening WhatsApp does not prove a message was
// sent). The boutique confirms it in Admin, which creates a real SuitOrder through the existing order rules (stock is
// deducted there) and links it here (`order`). Prices/names are frozen from the database at checkout time.
// Customer data kept to the minimum needed to identify the request: Firebase UID, plus the name/email shown in Admin.
const lineSchema = new Schema(
  {
    suitId: { type: Schema.Types.ObjectId, ref: "UnstitchedSuit", required: true },
    variantId: { type: Schema.Types.ObjectId },
    suitSku: { type: String, required: true },
    sku: { type: String, required: true }, // the design code for a variant (SR-0005-V2), else the suit SKU
    name: { type: String, required: true },
    image: { type: String, default: "" },
    unitPricePaise: { type: Number, required: true, min: 0, validate: Number.isInteger },
    quantity: { type: Number, required: true, min: 1, validate: Number.isInteger },
    lineTotalPaise: { type: Number, required: true, min: 0, validate: Number.isInteger },
  },
  { _id: false },
);

const historySchema = new Schema({ status: String, at: { type: Date, default: Date.now }, by: { type: String, default: "" }, note: { type: String, default: "" } }, { _id: false });

const schema = new Schema(
  {
    reference: { type: String, required: true, unique: true, immutable: true },
    customerUid: { type: String, required: true, maxlength: 128, immutable: true },
    customerEmail: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    customerName: { type: String, default: "", trim: true, maxlength: 60 },
    source: { type: String, enum: ["website", "app"], default: "website" },
    idempotencyKey: { type: String, maxlength: 80 },
    cartHash: { type: String, required: true, maxlength: 64 },
    items: { type: [lineSchema], validate: [(v: unknown[]) => v.length >= 1 && v.length <= 50, "An order needs 1 to 50 items"] },
    subtotalPaise: { type: Number, required: true, min: 0, validate: Number.isInteger },
    shippingStatus: { type: String, enum: ["pending_confirmation"], default: "pending_confirmation" }, // shipping is quoted on WhatsApp
    status: { type: String, enum: INQUIRY_STATUSES, default: "awaiting_confirmation" },
    order: { type: Schema.Types.ObjectId, ref: "SuitOrder" }, // set when the boutique confirms
    orderId: { type: String, default: "" }, // the confirmed order's number (SRO-…)
    cancelledAt: { type: Date },
    cancelReason: { type: String, default: "", maxlength: 500 },
    statusHistory: { type: [historySchema], default: [] },
  },
  { timestamps: true },
);

schema.pre("validate", function () {
  const sum = this.items.reduce((s: number, i: { lineTotalPaise: number }) => s + i.lineTotalPaise, 0);
  if (sum !== this.subtotalPaise) this.invalidate("subtotalPaise", "Subtotal does not match the line totals.");
});

// One inquiry per (customer, checkout attempt): a repeated / double-clicked checkout returns the first one.
schema.index({ customerUid: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } });
schema.index({ customerUid: 1, createdAt: -1 });
schema.index({ customerUid: 1, cartHash: 1, status: 1, createdAt: -1 });
schema.index({ status: 1, createdAt: -1 });
schema.index({ createdAt: -1 });

export default mongoose.models.OrderInquiry || mongoose.model("OrderInquiry", schema);
