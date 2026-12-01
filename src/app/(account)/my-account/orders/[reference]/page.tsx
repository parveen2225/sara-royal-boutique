import type { Metadata } from "next";
import { OrderDetailsView } from "@/components/account/orders";

export const metadata: Metadata = { title: "Order details — Sara Royal Boutique" };

export default async function Page({ params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params;
  return <OrderDetailsView reference={reference} />;
}
