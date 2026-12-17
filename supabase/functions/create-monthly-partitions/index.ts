import 'jsr:@supabase/functions-js@2.120.1/edge-runtime.d.ts';

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { handleMaintenance } from './handler.ts';

Deno.serve((req) => handleMaintenance(req, (key) => Deno.env.get(key), createClient));
