import { db } from "hatchable";

export const access = "scheduler";

export const methods = ["POST"];

export default async function(req,res){

  // Only feed-imported (external) listings auto-hide after 24 hours
  // without re-confirmation. Owner-authorized homes are the owner's own
  // properties — they stay live until the owner changes them, so they
  // are exempt from the 24-hour auto-hide.
  const result=await db.query("UPDATE homes SET is_available=false,listing_status='hidden',status_note='Auto-hidden because listing status was not re-confirmed within 24 hours.',status_updated_at=now() WHERE is_available=true AND listing_status='available' AND external_listing=true AND status_updated_at < now() - interval '24 hours' RETURNING id");

  return res.json({ok:true,hidden:result.rows.length,policy:"Feed-imported public listings must be re-confirmed every 24 hours or are hidden from public search. Owner-authorized homes stay live until the owner changes them."});

}
