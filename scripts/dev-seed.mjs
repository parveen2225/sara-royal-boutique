// Sample unstitched suits for the LOCAL development database only (used by scripts/dev-backend.mjs).
// Covers every card / gallery case: plain suits with 1, 2, 4 and 6 photos; suits with 1, 2, 4 and 6 designs (one design
// sold out); and one suit whose 5 designs have 1, 2, 4, 1 and 2 photos with 1 piece each. Photos are the website's own
// /images files (site-relative, like uploaded data would be absolute Cloudinary URLs). No real customer or order data.
import { ObjectId } from "mongodb";

const photo = (file) => ({ url: `/images/${file}`, publicId: "" });

export async function seedDevDatabase(db) {
  const now = new Date();
  const at = (s) => new Date(now.getTime() + s * 1000);

  const [festive, daily] = [new ObjectId(), new ObjectId()];
  await db.collection("suitcategories").insertMany([
    { _id: festive, name: "Festive", slug: "festive", description: "", active: true, displayOrder: 1, createdAt: now, updatedAt: now },
    { _id: daily, name: "Daily Wear", slug: "daily-wear", description: "", active: true, displayOrder: 2, createdAt: now, updatedAt: now },
  ]);

  const base = (sku, name, extra) => ({
    _id: new ObjectId(), sku, name, description: "Soft unstitched fabric set (development sample).", details: "", fabric: "Chanderi", color: "",
    originalPricePaise: 199900, salePricePaise: 175000, categoryIds: [daily], referenceImages: [], featured: false, status: "published",
    createdAt: now, updatedAt: now, __v: 0, ...extra,
  });

  // Plain suits (no designs): 6, 2, 4 (out of stock) and 1 photos
  const plain = [
    ["SR-0001", "Rose Pink Chanderi Suit", ["Designer_Suits1.jpg", "punjabi_2.jpg", "kurti_2.jpg", "plazzo_3.jpg", "punjabi_4.jpg", "kurti_4.jpg"], 6],
    ["SR-0002", "Olive Bloom Palazzo Suit", ["Olive_Bloom_Palazzo_Suit.png", "plazzo_4.jpg"], 6],
    ["SR-0003", "Mohey Floral Anarkali Suit", ["Mohey_Floral_Embroidered_Anarkali_Suit_4.png", "Flowing_Anarkali_Suit_3.png", "Royal_Musta_d_Silk_Salwar_Suit_3.png", "Rose_Gold_Ethnic_Set1.png"], 0],
    ["SR-0004", "Ivory Kurta Set", ["floral_kurta.png"], 6],
  ].map(([sku, name, files, stock], i) => base(sku, name, {
    fabricImages: files.map(photo), stock, originalPricePaise: 399900, salePricePaise: 199900, createdAt: at(60 + i),
    referenceImages: i === 0 ? [photo("Designer_Suits4.jpg")] : [],
  }));

  // One design in five colours, 1 piece each; design 3 has 4 photos (several photos of the same design)
  const five = [["punjabi_1.jpg"], ["plazzo_1.jpg", "plazzo_2.jpg"], ["kurti_1.jpg", "kurti_2.jpg", "kurti_3.jpg", "kurti_4.jpg"], ["Designer_Suits2.jpg"], ["punjabi_6.jpg", "punjabi_5.jpg"]];
  const fiveColour = base("SR-0005", "Chanderi Silk Five-Colour Suit", {
    fabric: "Chanderi silk", originalPricePaise: 300000, salePricePaise: 250000, categoryIds: [festive], createdAt: at(1),
    fabricImages: [photo("punjabi_3.jpg")],
    variants: five.map((files, k) => ({ _id: new ObjectId(), code: `SR-0005-V${k + 1}`, images: files.map(photo), stock: 1 })), variantSeq: 5, stock: 5,
  });

  // Featured suits with 1, 2, 4 (design 2 sold out) and 6 designs, two photos per design
  const P = ["punjabi_1.jpg", "plazzo_1.jpg", "kurti_1.jpg", "Designer_Suits2.jpg", "punjabi_5.jpg", "kurti_3.jpg", "plazzo_2.jpg", "punjabi_3.jpg"];
  const designs = (n, sku, name, count, ownCover, soldOut = -1) => {
    const variants = Array.from({ length: count }, (_, k) => ({ _id: new ObjectId(), code: `${sku}-V${k + 1}`, images: [photo(P[(n + k) % P.length]), photo(P[(n + k + 3) % P.length])], stock: k === soldOut ? 0 : 2 }));
    return base(sku, name, {
      featured: true, categoryIds: [festive], createdAt: at(-(10 - n)), variants, variantSeq: count, stock: variants.reduce((a, v) => a + v.stock, 0),
      fabricImages: [ownCover ? photo("Designer_Suits1.jpg") : variants[0].images[0]],
    });
  };
  const featured = [
    designs(1, "SR-0006", "One Design Lawn Suit", 1, false),
    designs(2, "SR-0007", "Two Colour Cotton Suit", 2, true),
    designs(3, "SR-0008", "Royal Purple Golden Embroidered Suit", 4, false, 1),
    designs(4, "SR-0009", "Six Colour Georgette Suit", 6, false),
  ];

  await db.collection("unstitchedsuits").insertMany([...plain, fiveColour, ...featured]);
  await db.collection("counters").updateOne({ _id: "suit-sku" }, { $set: { seq: 9 } }, { upsert: true });
  // A placeholder WhatsApp number (not the boutique's) so checkout can be tried without messaging the shop.
  await db.collection("sitesettings").updateOne({ key: "main" }, { $set: { whatsappNumber: "919999999999", boutiqueName: "Sara Royal Boutique", updatedAt: now }, $setOnInsert: { createdAt: now } }, { upsert: true });
  return { suits: plain.length + 1 + featured.length };
}
