import { jsonLdString } from "@/lib/seo";

/** One JSON-LD block. Server component: the data is in the HTML Google first reads. */
export default function JsonLd({ data }: { data: Record<string, unknown> }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(data) }} />;
}
