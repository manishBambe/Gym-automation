import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { configured, supabaseKey, supabaseUrl } from "./lib/supabase/env";

const PUBLIC = [/^\/login$/, /^\/pay\//, /^\/setup$/];

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (!configured) {
    if (path === "/setup") return NextResponse.next();
    return NextResponse.redirect(new URL("/setup", request.url));
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (all) => {
        all.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        all.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // getClaims() checks the token's signature here (no round trip to the auth server) and refreshes it when expired.
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims && !PUBLIC.some((re) => re.test(path))) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|icons/|manifest.webmanifest).*)"],
};
