import { NextResponse } from "next/server";
import { getValidToken } from "../_auth.js";

export async function GET() {
  const { token, cookie } = await getValidToken();
  if (!token) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const url = new URL("https://www.googleapis.com/drive/v3/files");
  url.searchParams.set("q", "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false");
  url.searchParams.set("fields", "files(id,name)");
  url.searchParams.set("pageSize", "100");

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${token.access_token}` }
  });

  if (!res.ok) {
    const text = await res.text();
    return NextResponse.json({ error: "Failed to list spreadsheets", detail: text }, { status: 500 });
  }

  const data = await res.json();
  const response = NextResponse.json({ files: data.files || [] });
  if (cookie) response.cookies.set(cookie);
  return response;
}
