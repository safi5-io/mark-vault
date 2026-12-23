// Connection to Supabase.
// Only the PUBLISHABLE (anon) key goes here. NEVER put a secret or service_role key in this file.

const SUPABASE_URL = "https://dkejejyyphtittdtpvfo.supabase.co";
const SUPABASE_KEY = "sb_publishable_hBSs4lAe2JzufM1pSecfWg_RNCpzNoP";

// "db" is the connection object the other files will use
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
