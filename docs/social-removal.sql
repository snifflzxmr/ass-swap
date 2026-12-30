-- Leprechaun Social and Leprechaun Bazaar tables.
-- Do not run this from the app deploy.
-- The owner's assistant wipes this data separately after deploy.
-- Child tables first so foreign keys do not block the drop.

-- Social
-- social_post_edits held 15-minute edit history and may still exist on older databases.

DROP TABLE IF EXISTS social_dm_blobs CASCADE;
DROP TABLE IF EXISTS social_dm_messages CASCADE;
DROP TABLE IF EXISTS social_dm_inbox_pass CASCADE;
DROP TABLE IF EXISTS social_dm_conversations CASCADE;
DROP TABLE IF EXISTS social_dm_blocks CASCADE;
DROP TABLE IF EXISTS social_tips CASCADE;
DROP TABLE IF EXISTS social_unlocks CASCADE;
DROP TABLE IF EXISTS social_secret_access CASCADE;
DROP TABLE IF EXISTS social_subscriptions CASCADE;
DROP TABLE IF EXISTS social_creator_tx CASCADE;
DROP TABLE IF EXISTS social_creator_orders CASCADE;
DROP TABLE IF EXISTS social_poll_votes CASCADE;
DROP TABLE IF EXISTS social_poll_options CASCADE;
DROP TABLE IF EXISTS social_polls CASCADE;
DROP TABLE IF EXISTS social_list_members CASCADE;
DROP TABLE IF EXISTS social_lists CASCADE;
DROP TABLE IF EXISTS social_bookmarks CASCADE;
DROP TABLE IF EXISTS social_post_tags CASCADE;
DROP TABLE IF EXISTS social_notifications CASCADE;
DROP TABLE IF EXISTS social_banners CASCADE;
DROP TABLE IF EXISTS social_avatars CASCADE;
DROP TABLE IF EXISTS social_verified_tx CASCADE;
DROP TABLE IF EXISTS social_verified_orders CASCADE;
DROP TABLE IF EXISTS social_upload_chunks CASCADE;
DROP TABLE IF EXISTS social_uploads CASCADE;
DROP TABLE IF EXISTS social_media_blobs CASCADE;
DROP TABLE IF EXISTS social_media CASCADE;
DROP TABLE IF EXISTS social_reports CASCADE;
DROP TABLE IF EXISTS social_follows CASCADE;
DROP TABLE IF EXISTS social_reposts CASCADE;
DROP TABLE IF EXISTS social_likes CASCADE;
DROP TABLE IF EXISTS social_post_edits CASCADE;
DROP TABLE IF EXISTS social_posts CASCADE;
DROP TABLE IF EXISTS social_sessions CASCADE;
DROP TABLE IF EXISTS social_pgp_challenges CASCADE;
DROP TABLE IF EXISTS social_users CASCADE;

-- Bazaar
-- bazaar_chat_messages was the retired members chat table and may still exist on older databases.
-- users, sessions, listings, orders, messages, reviews, escrow, and app_kv are Bazaar tables.

DROP TABLE IF EXISTS messages CASCADE;
DROP TABLE IF EXISTS reviews CASCADE;
DROP TABLE IF EXISTS escrow CASCADE;
DROP TABLE IF EXISTS bids CASCADE;
DROP TABLE IF EXISTS bazaar_reviews CASCADE;
DROP TABLE IF EXISTS bazaar_offers CASCADE;
DROP TABLE IF EXISTS bazaar_watchlist CASCADE;
DROP TABLE IF EXISTS bazaar_follows CASCADE;
DROP TABLE IF EXISTS bazaar_notifications CASCADE;
DROP TABLE IF EXISTS direct_messages CASCADE;
DROP TABLE IF EXISTS orders CASCADE;
DROP TABLE IF EXISTS listings CASCADE;
DROP TABLE IF EXISTS seller_pay CASCADE;
DROP TABLE IF EXISTS webhook_logs CASCADE;
DROP TABLE IF EXISTS mediators CASCADE;
DROP TABLE IF EXISTS sessions CASCADE;
DROP TABLE IF EXISTS pgp_challenges CASCADE;
DROP TABLE IF EXISTS bazaar_categories CASCADE;
DROP TABLE IF EXISTS bazaar_chat_messages CASCADE;
DROP TABLE IF EXISTS users CASCADE;
DROP TABLE IF EXISTS app_kv CASCADE;
