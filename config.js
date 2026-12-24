// Voxemere multiplayer configuration.
//
// 1. Create a free project at https://supabase.com
// 2. In the Supabase dashboard, open SQL Editor and run supabase/schema.sql
// 3. Open Project Settings -> API and copy:
//      - Project URL        -> supabaseUrl
//      - anon / public key  -> supabaseAnonKey
// 4. Paste them below and commit.
//
// The anon/public key is designed to be used in browsers. It is only safe
// because Row Level Security is enabled by supabase/schema.sql.
// NEVER put the service_role key here — it bypasses security rules.
window.VOXEMERE_CONFIG = {
  supabaseUrl: "",
  supabaseAnonKey: ""
};
