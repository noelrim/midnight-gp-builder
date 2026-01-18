import { NextResponse } from "next/server";
import { getValidToken } from "../_auth.js";

export async function POST(request) {
  const { token, cookie } = await getValidToken();
  if (!token) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const body = await request.json();
  const title = body?.title || "Golden Path Export";
  const folderId = body?.folderId;

  let res;
  if (folderId) {
    res = await fetch("https://www.googleapis.com/drive/v3/files", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token.access_token}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        name: title,
        mimeType: "application/vnd.google-apps.spreadsheet",
        parents: [folderId]
      })
    });
  } else {
    res = await fetch("https://sheets.googleapis.com/v4/spreadsheets", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token.access_token}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({ properties: { title } })
    });
  }

  if (!res.ok) {
    const text = await res.text();
    return NextResponse.json({ error: "Failed to create spreadsheet", detail: text }, { status: 500 });
  }

  const data = await res.json();
  const spreadsheetId = data.spreadsheetId || data.id;
  const response = NextResponse.json({ spreadsheetId, title: data.properties?.title || data.name || title });
  if (cookie) response.cookies.set(cookie);
  return response;
}
