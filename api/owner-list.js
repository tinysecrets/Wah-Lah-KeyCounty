import { db } from "hatchable";

// Owner direct listing — the site owner lists a house and it goes
// STRAIGHT to the live site. No admin queue, no pending review, no
// ownership-proof block. Only an authenticated Hatchable admin (the owner)
// can call this endpoint; the public submission flow still routes
// third parties through pending review.
export const access = "admin";

export const methods = ["POST"];

const clean = (v, n = 1200) => String(v ?? "").trim().slice(0, n);

const httpsUrl = value => {
  try { const u = new URL(String(value || "")); return u.protocol === "https:" ? u.href : ""; }
  catch { return ""; }
};

const slugify = v => clean(v, 120).toLowerCase().normalize("NFKD")
  .replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 90) || "home";

export default async function (req, res) {
  const b = req.body || {};

  const title = clean(b.title, 180);
  const city = clean(b.city, 100) || "Montgomery";
  const state = clean(b.state, 20) || "AL";
  const listingType = clean(b.listingType, 10).toLowerCase();
  const price = Number(b.listingPrice);
  const beds = Number(b.bedrooms);
  const baths = Number(b.bathrooms);
  const sqft = Number(b.sqft);
  const rawPhotoUrls = clean(b.photoUrls, 5000).split("\n").map(u => u.trim()).filter(Boolean);

  if (rawPhotoUrls.length > 12) {
    return res.status(400).json({ ok: false, message: "Please provide no more than 12 property photos." });
  }

  if (rawPhotoUrls.some(u => !httpsUrl(u))) {
    return res.status(400).json({ ok: false, message: "Each property photo must be a direct HTTPS URL, one per line." });
  }

  const photoUrls = [...new Set(rawPhotoUrls.map(httpsUrl))];

  if (!title || !["rent", "sale"].includes(listingType) || !Number.isFinite(price) || price <= 0) {
    return res.status(400).json({ ok: false, message: "Enter a property title, choose For Sale or For Rent / Lease, and add a price above zero." });
  }

  const cents = Math.round(price * 100);
  const rentCents = listingType === "rent" ? cents : 0;
  const saleCents = listingType === "sale" ? cents : null;
  const depositCents = listingType === "rent" ? cents : 0;
  const slug = slugify(title + " " + city + " " + state) + "-" + Date.now().toString(36);
  const imageUrl = photoUrls[0] || "";
  const description = clean(b.description, 2000) || title;

  const { rows } = await db.query(
    `INSERT INTO homes
    (slug,title,address,city,state,zip,rent_cents,deposit_cents,sale_price_cents,bedrooms,bathrooms,sqft,listing_type,property_type,description,image_url,image_urls,features,pets_allowed,available_from,is_available,featured,listing_status,status_updated_at,status_note,source_url,source_name,external_listing,owner_authorized)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,'[]'::jsonb,false,'Available now',true,false,'available',now(),'Listed directly by the owner.',NULL,'Owner',false,true)
    RETURNING id,slug,title`,
    [
      slug, title, clean(b.address, 250), city, state, clean(b.zip, 12),
      rentCents, depositCents, saleCents,
      Number.isFinite(beds) && b.bedrooms !== "" && b.bedrooms != null ? Math.max(0, Math.round(beds)) : 0,
      Number.isFinite(baths) && b.bathrooms !== "" && b.bathrooms != null ? Math.max(0, baths) : 0,
      Number.isFinite(sqft) && b.sqft !== "" && b.sqft != null ? Math.max(0, Math.round(sqft)) : 0,
      listingType,
      clean(b.propertyType, 100) || "House",
      description, imageUrl, JSON.stringify(photoUrls)
    ]
  );

  // Keep an audit row in the submissions table so the owner listing is traceable.
  await db.query(
    `INSERT INTO listing_submissions
    (owner_name,owner_email,owner_phone,property_title,address,city,state,zip,monthly_rent_cents,sale_price_cents,listing_type,submitter_attests_authorized,bedrooms,bathrooms,sqft,description,photo_data,source_url,source_name,status,owner_authorization)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,true,$12,$13,$14,$15,$16::jsonb,$17,$18,'approved',true)`,
    [
      clean(b.ownerName, 120) || "Owner", clean(b.ownerEmail, 180).toLowerCase() || "", clean(b.ownerPhone, 50),
      title, clean(b.address, 250), city, state, clean(b.zip, 12),
      listingType === "rent" ? cents : null, listingType === "sale" ? cents : null, listingType,
      Number.isFinite(beds) && b.bedrooms !== "" && b.bedrooms != null ? Math.max(0, Math.round(beds)) : null,
      Number.isFinite(baths) && b.bathrooms !== "" && b.bathrooms != null ? Math.max(0, baths) : null,
      Number.isFinite(sqft) && b.sqft !== "" && b.sqft != null ? Math.max(0, Math.round(sqft)) : null,
      description, JSON.stringify(photoUrls), "", "Owner"
    ]
  ).catch(() => {});

  return res.status(201).json({
    ok: true,
    home: rows[0],
    liveUrl: "https://wah-lah-keycounty.hatchable.site/listing/?id=" + rows[0].id,
    message: "Listed directly to the live site."
  });
}
