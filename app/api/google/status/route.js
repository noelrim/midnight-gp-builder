import { NextResponse } from "next/server";
import { getValidToken, clearAuthCookie } from "../_auth.js";

export async function GET() {
  try {
    const { token, cookie } = await getValidToken();
    if (!token) {
      const res = NextResponse.json({ authenticated: false });
      res.cookies.set(clearAuthCookie());
      return res;
    }
    const res = NextResponse.json({ authenticated: true });
    if (cookie) res.cookies.set(cookie);
    return res;
  } catch (error) {
    return NextResponse.json({ authenticated: false, error: String(error) }, { status: 500 });
  }
}
