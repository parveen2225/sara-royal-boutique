// Visual brief for every existing Design Studio category cover and style (keys = slugs as stored in the database).
// Each entry says WHAT the picture must show, so the same brief can drive an image generator, a photographer or an illustrator,
// and so an image can be checked against its style by eye. Nothing here creates categories or styles: it only describes existing ones.
// Categories the boutique does not offer (kept in the database and in Admin, never public, no images needed). Keep in sync with
// src/data/designStudioHidden.ts.
export const EXCLUDED_CATEGORIES = ["handwork-designs"];
// Individual hand-embroidery styles hidden from the public catalogue ("<category>/<style>").
export const EXCLUDED_STYLES = ["sleeves-designs/handwork-sleeves", "bridal-designs/zardosi-work"];

export const FRAMING = {
  neck: "Front view of a kameez bodice from the collarbone to the waist on a dress form (no face), the neckline centred and sharp, the whole dress form top visible with at least 12% empty backdrop above it:",
  sleeve: "Upper body of a kameez on a dress form (no face), both sleeves fully visible, sleeve construction as the focus, at least 12% empty backdrop above the dress form:",
  pant: "Waist-to-ankle front view of the bottom wear on a dress form or standing model with face out of frame, full silhouette visible:",
  back: "Back view of a kameez bodice from the nape to the waist on a dress form (no face), the back neckline centred and sharp, the whole dress form top visible with at least 12% empty backdrop above it:",
  outfit: "Full-length studio photograph of the complete outfit on a model (face softly cropped or turned), front view, garment construction clearly visible:",
  detail: "Extreme close-up macro photograph of one piece of flat fabric filling the whole frame (not a draped dupatta, no garment shape), showing the exact stitching, material and pattern:",
  dupatta: "Dupatta draped over a dress form shoulder and falling in a long fold, border and body pattern clearly visible:",
};
export const STYLE = "Photorealistic luxury Indian ethnic fashion catalogue photograph, professional studio camera, soft diffused key light with gentle fill, seamless warm ivory backdrop, subtle floor shadow, rich realistic fabric texture and fine zari or embroidery detail, sharp focus, true-to-life colour, high-end boutique catalogue look. Vertical 2:3 portrait, the subject centred with generous empty margin above and below.";
export const AVOID = "No text, no letters, no logos, no watermark, no captions, no green background, no extra people, no hands holding the garment, no mannequin base visible, no distorted fabric or anatomy.";

export const CATEGORIES = {
  "neck-designs": { kind: "neck", cover: "Hero close-up of an exquisitely embroidered deep V neckline on a deep burgundy red silk kameez on a dress form (no face), gold zari and pearl border, the kameez must be burgundy red and not teal or green" , styles: {
    "round-neck": "classic round neckline sitting close to the base of the neck", "v-neck": "V-shaped neckline dipping to the upper chest", "square-neck": "square neckline with straight sides and sharp corners",
    "boat-neck": "wide shallow boat neckline running almost shoulder to shoulder", "collar-neck": "shirt-style collar with two collar points and a button placket", "high-neck": "high round neckline with a stand band close to the throat",
    "chinese-collar": "mandarin collar with a short stand and a diagonal frog-button closure", "pot-neck": "pot-shaped neckline: a narrow opening at the shoulders and top that swells into a wide, rounded bowl at the bottom like a clay pot, not a plain U and not a scoop", "sweetheart-neck": "sweetheart neckline with two curved cups and a centre dip",
    "deep-neck": "deep scooped round neckline reaching the chest", "keyhole-neck": "small round neck with a keyhole cut-out at the centre front", "princess-cut-neck": "round neck with princess seams running from the shoulder over the bust",
    "u-neck": "U-shaped neckline with straight sides and a rounded base", "halter-neck": "halter neckline with straps meeting behind the neck and bare shoulders", "jacket-neck": "open-front jacket with lapels over an inner blouse",
    "cape-neck": "cape-style layer over the shoulders with a round neckline", "mirror-work-neck": "round neckline edged with small round mirrors set in gold", "embroidery-neck": "round neckline with a gold floral embroidery band",
    "lace-neck": "neckline trimmed with a scalloped gold lace and a lace yoke", "bridal-heavy-neck": "heavily embellished bridal neckline with layered zari, stones and pearl tassels" } },
  "sleeves-designs": { kind: "sleeve", cover: "Hero shot of elegant juliet sleeves with a gathered cap and fitted forearm, in deep emerald silk with a gold border, on a dress form (no face), both sleeves fully visible", styles: {
    "puff-sleeves": "short sleeves gathered into a rounded puff at the shoulder", "bell-sleeves": "sleeves that flare out like a bell from the elbow", "net-sleeves": "sheer net sleeves with fine embroidery",
    "churidar-sleeves": "fitted full-length sleeves ruched in folds along the forearm like churidar", "cape-sleeves": "sleeves formed by a flowing cape panel from the shoulder", "layered-sleeves": "sleeves with two or three stacked fabric layers",
    "slit-sleeves": "sleeves with an open slit along the length", "ruffle-sleeves": "sleeves finished with tiered ruffles", "short-sleeves": "plain short sleeves ending above the elbow",
    "elbow-sleeves": "elbow-length sleeves, neatly hemmed", "full-sleeves": "full-length sleeves to the wrist", "umbrella-sleeves": "sleeves that open wide like an umbrella from the shoulder",
    "pearl-work-sleeves": "sleeves decorated with rows of pearls", "handwork-sleeves": "sleeves with hand-embroidered zari motifs", "bridal-sleeves": "heavily embellished bridal sleeves with zardosi and stones",
    "lace-border-sleeves": "sleeves finished with a gold lace border at the hem" } },
  "pant-designs": { kind: "pant", cover: "Hero waist-to-ankle shot of wide-leg sharara pants with a gold-bordered flare in royal navy silk on a standing model, face out of frame", styles: {
    "straight-pant": "straight pants falling evenly from hip to ankle", "cigarette-pant": "slim ankle-length cigarette pants", "palazzo": "very wide-leg palazzo with a flowing drape",
    "sharara": "sharara: fitted to the knee then flaring widely with a gathered flare", "garara": "garara: fitted to the knee with a heavily gathered, embellished flare below", "patiala": "patiala salwar with deep pleats and a gathered ankle",
    "tulip-pant": "tulip pants overlapping at the front and tapering at the ankle", "dhoti-pant": "dhoti-style pants draped and gathered with a tapered ankle", "afghani-pant": "afghani salwar loose through the legs and gathered at the ankle",
    "parallel-pant": "parallel pants with straight, wider parallel legs", "narrow-pant": "narrow fitted pants", "printed-pant": "straight pants in a bold floral print",
    "heavy-border-pant": "pants with a heavy gold embroidered border at the ankle", "ankle-pant": "ankle-length tapered pants showing the ankle" } },
  "back-neck-designs": { kind: "back", cover: "Hero back view of a deep teal silk kameez with a deep embroidered back neckline and dori tassels on a dress form (no face)", styles: {
    "deep-u-back": "deep U-shaped back neckline reaching the shoulder blades", "dori-back": "back neckline closed with a tie-up dori cord and tassels", "pearl-back": "back neckline edged with strings of pearls",
    "latkan-back": "back neckline with hanging latkan tassels", "bridal-back": "heavily embroidered bridal back with zari and stones", "net-back": "back neckline made in sheer net with embroidery",
    "button-back": "back opening closed with a row of fabric buttons", "tie-up-back": "back neckline with crossed straps tied behind", "keyhole-back": "back with a keyhole cut-out at the nape",
    "round-back": "simple round back neckline", "designer-back": "geometric designer back cut-out with gold piping", "heavy-embroidery-back": "back neckline densely embroidered with gold thread" } },
  "bridal-designs": { kind: "outfit", cover: "Hero full-length bridal lehenga in deep red with heavy gold embroidery on a model, face softly out of frame", styles: {
    "bridal-lehenga": "bridal lehenga with a heavily embroidered blouse, flared skirt and dupatta", "bridal-suit": "bridal salwar suit with heavy zari embroidery", "reception-dress": "elegant reception gown-style outfit in rich colour",
    "mehndi-outfit": "festive mehndi outfit in bright greens and yellows with light embroidery", "haldi-outfit": "haldi outfit in sunny yellow cotton-silk with gota patti", "sangeet-outfit": "sangeet outfit in a vivid colour with sequins and a flowing skirt",
    "heavy-dupatta": "heavily embroidered bridal dupatta draped over the shoulders", "zardosi-work": "bridal outfit with zardosi hand embroidery as the focus", "stone-work": "bridal outfit embellished with stonework", "bridal-anarkali": "floor-length bridal anarkali with heavy embroidery",
    "pakistani-bridal": "Pakistani-style bridal outfit with a long shirt, sharara and dupatta", "velvet-bridal": "velvet bridal outfit in deep jewel colour with gold embroidery" } },
  "punjabi-suit-designs": { kind: "outfit", cover: "Hero full-length patiala suit in vivid fuchsia with a bright phulkari dupatta on a model, face softly out of frame", styles: {
    "patiala-suit": "classic patiala suit with a short kurta, pleated patiala salwar and dupatta", "punjabi-salwar": "Punjabi salwar with a loose gathered fall", "heavy-punjabi-suit": "Punjabi suit with heavy embroidery on the yoke and dupatta",
    "cotton-punjabi-suit": "everyday cotton Punjabi suit in pastel", "printed-punjabi-suit": "Punjabi suit in a bold printed fabric", "phulkari-suit": "Punjabi suit with phulkari embroidery in bright threads",
    "wedding-punjabi-suit": "Punjabi wedding suit in rich silk with gold work", "simple-punjabi-suit": "plain Punjabi suit with a contrasting dupatta", "festive-punjabi-suit": "festive Punjabi suit with gota lace and bright colours" } },
  "anarkali-designs": { kind: "outfit", cover: "Hero full-length floor-length anarkali in deep emerald green with a wide flare on a model, face softly out of frame", styles: {
    "floor-length-anarkali": "floor-length anarkali with a fitted bodice and a full flare", "umbrella-cut": "umbrella-cut anarkali with many panels creating a circular flare", "jacket-style": "anarkali with a long open jacket over a fitted inner",
    "layered-anarkali": "anarkali with layered tiers", "simple-anarkali": "simple anarkali in a plain fabric with light trim", "bridal-anarkali": "bridal anarkali with heavy embroidery and a dupatta", "party-wear-anarkali": "party-wear anarkali with sequins and net sleeves",
    "printed-anarkali": "printed anarkali in a floral print", "cotton-anarkali": "everyday cotton anarkali", "designer-anarkali": "designer anarkali with an asymmetric panel and gold detail" } },
  "kurti-designs": { kind: "outfit", cover: "Hero full-length straight-cut kurti with palazzo pants in cream with an indigo block print on a model, face softly out of frame", styles: {
    "a-line-kurti": "knee-to-calf length A-line kurti flaring gently from the bust, worn with straight pants", "straight-kurti": "straight-cut kurti falling vertically", "printed-kurti": "kurti in an all-over print", "office-wear-kurti": "tailored office-wear kurti in solid colour with a neat collar",
    "cotton-kurti": "soft cotton kurti with light embroidery", "short-kurti": "short hip-length kurti with jeans or leggings", "long-kurti": "long calf-length kurti with side slits", "indo-western-kurti": "indo-western kurti with an asymmetric hem and a jacket",
    "designer-kurti": "designer kurti with embroidery and a contrast panel", "party-wear-kurti": "party-wear kurti in silk with gold work" } },
  "lace-border-designs": { kind: "detail", cover: "Hero flat-lay of several gold laces and embroidered borders laid across ivory silk, macro detail", styles: {
    "golden-lace": "plain golden lace trim on fabric", "mirror-lace": "lace with small round mirrors", "pearl-lace": "lace with a row of pearls", "gota-patti": "gota patti: flat gold ribbon appliqué in a scroll pattern",
    "fancy-border": "decorative multi-coloured border", "net-border": "net border with scalloped edge", "bridal-border": "wide heavy bridal border with zari and stones", "stone-border": "border set with coloured stones",
    "embroidery-border": "floral embroidered border", "dupatta-lace": "narrow lace finishing the edge of a dupatta" } },
  "dupatta-designs": { kind: "dupatta", cover: "Hero draped banarasi silk dupatta in rich maroon with woven gold brocade falling in a long fold over a dress form shoulder", styles: {
    "net-dupatta": "sheer net dupatta with an embroidered border", "phulkari-dupatta": "phulkari dupatta with dense bright geometric floral embroidery", "organza-dupatta": "crisp organza dupatta with a satin border",
    "heavy-dupatta": "heavily embroidered dupatta with zari and stones", "bridal-dupatta": "bridal dupatta in red with a wide gold border", "printed-dupatta": "dupatta in a printed pattern", "banarasi-dupatta": "banarasi silk dupatta with woven gold brocade",
    "lace-dupatta": "dupatta finished with a gold lace edge", "mirror-work-dupatta": "dupatta with mirror work scattered across the body" } },
  "handwork-designs": { kind: "detail", cover: "Hero macro of rich zardosi and zari hand embroidery with pearls on deep silk, shallow depth of field", styles: {
    "zari-work": "zari metallic-thread embroidery in floral motifs", "zardosi": "zardosi raised metal-thread embroidery with sequins", "mirror-work": "shisha mirror work with stitched borders", "pearl-work": "pearls hand-sewn in a pattern",
    "sequence-work": "sequin embroidery in rows", "stone-work": "stones set in a motif", "thread-work": "colourful thread embroidery in floral stitch", "aari-work": "aari chain-stitch embroidery in fine floral lines",
    "cutdana-work": "cutdana glass beads embroidered in clusters", "hand-embroidery": "traditional hand embroidery in fine detail" } },
  "simple-daily-wear-designs": { kind: "outfit", cover: "Hero full-length soft powder-blue cotton salwar suit, relaxed and elegant, on a model, face softly out of frame", styles: {
    "office-wear": "neat office-wear salwar suit in plain tones", "casual-wear": "casual cotton kurta with straight pants", "cotton-wear": "breathable cotton suit with a light print", "summer-wear": "light summer suit in pastel mulmul",
    "printed-wear": "suit in a small printed fabric", "simple-kurti": "plain simple kurti with a round neck", "basic-salwar-suit": "basic salwar kameez set", "comfortable-fit": "relaxed-fit loose suit in soft fabric" } },
  "party-wear-designs": { kind: "outfit", cover: "Hero full-length sequinned party-wear suit in deep wine on a model, face softly out of frame", styles: {
    "wedding-party-wear": "wedding-guest suit in silk with gold work", "festive-wear": "festive suit in bright silk with gota lace", "reception-wear": "reception outfit in rich velvet or satin", "designer-party-wear": "designer party suit with an asymmetric cut",
    "heavy-suit": "heavily embroidered party suit", "fancy-anarkali": "fancy anarkali with net sleeves and sequins", "indo-western-party-wear": "indo-western outfit with a cape or jacket", "sequence-work-dress": "sequin work dress", "velvet-party-wear": "velvet party suit in jewel tone" } },
};
export const briefFor = (catSlug, styleSlug) => { const c = CATEGORIES[catSlug]; const d = c?.styles?.[styleSlug]; return d ? `${FRAMING[c.kind]} ${d}. ${STYLE} ${AVOID}` : null; };
export const coverBriefFor = (catSlug) => { const c = CATEGORIES[catSlug]; return c ? `${c.cover.replace(/[.\s]*$/, "")}. ${STYLE} ${AVOID}` : null; };
