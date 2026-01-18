import { NextResponse } from "next/server";
import { getValidToken } from "../_auth.js";

export async function GET() {
  const { token, cookie } = await getValidToken();
  if (!token) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }
  const res = NextResponse.json({ accessToken: token.access_token });
  if (cookie) res.cookies.set(cookie);
  return res;
}
